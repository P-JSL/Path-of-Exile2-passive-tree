#!/usr/bin/env bash
set -euo pipefail
# Pin the browser bridge and its PoB git submodule as a single compatible pair.
PIN=ee33ce63920f23e634cc30e37d8ad339244dbf34
POB_PIN=3d6df1a6600976d50131baa5698e606f31e51db5
ROOT="$(pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git init -q "$TMP"
git -C "$TMP" remote add origin https://github.com/krauthaufen/pob-web.git
git -C "$TMP" fetch --depth=1 origin "$PIN"
git -C "$TMP" checkout --detach FETCH_HEAD
test "$(git -C "$TMP" rev-parse HEAD)" = "$PIN"
git -C "$TMP" submodule update --init --depth 1 vendor/PathOfBuilding-PoE2
git -C "$TMP/vendor/PathOfBuilding-PoE2" fetch --depth=1 origin "$POB_PIN"
git -C "$TMP/vendor/PathOfBuilding-PoE2" checkout --detach FETCH_HEAD
test "$(git -C "$TMP/vendor/PathOfBuilding-PoE2" rev-parse HEAD)" = "$POB_PIN"
cd "$TMP"
node packages/lua-wasm/scripts/download-lua.mjs
# PoB 0.26 uses LuaJIT 2.1 syntax extensions that the browser's Lua 5.2 VM
# cannot parse. Apply exact, pinned source adaptations before bundling.
# Preserve whole RHS precedence, nil-only navigation and loop control.
node --input-type=module - <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
const root='vendor/PathOfBuilding-PoE2/src/';
function patch(file, pairs, lineEdits=[]) {
  const path=root+file+'.lua';
  let s=readFileSync(path,'utf8');
  // Pinned line edits first: labels are at the end of their own loop scopes.
  const lines=s.split('\n');
  for(const [n,old,next] of lineEdits) {
    if(lines[n-1]?.trim()!==old)throw Error(path+': unexpected source at line '+n);
    const indent=lines[n-1].match(/^\s*/)[0];
    lines[n-1]=indent+next;
  }
  s=lines.join('\n');
  for(const [old,next] of pairs) {
    if(s.split(old).length!==2)throw Error(path+': expected exactly one occurrence of '+old);
    s=s.replace(old,()=>next);
  }
  writeFileSync(path,s);
  console.log('[Lua 5.2 compatibility] '+file+': '+(pairs.length+lineEdits.length)+' verified edits');
}
patch('Modules/Main', [['count += 1','count = count + 1']]);
patch('Classes/Tooltip', [
  ['depth += 1','depth = depth + 1'],
  ['depth -= 1','depth = depth - 1'],
  ['closeBrace += 1','closeBrace = closeBrace + 1'],
  ['do line += 1 end','do line = line + 1 end'],
  ['do lastLine += 1 end','do lastLine = lastLine + 1 end'],
  ['\n\t\tline += 1','\n\t\tline = line + 1'],
]);
patch('Modules/ItemTools', [['implicitIndex += 1','implicitIndex = implicitIndex + 1']]);
patch('Modules/CalcTriggers', [
  ['events += chance * (keepExcessEnergy and eventsToMax or m_ceil(eventsToMax - 1e-9))','events = events + (chance * (keepExcessEnergy and eventsToMax or m_ceil(eventsToMax - 1e-9)))'],
  ['averageCost += chance * (maxEnergy - refund)','averageCost = averageCost + (chance * (maxEnergy - refund))'],
]);
// Lua 5.2 string.format("%d", math.huge) raises a runtime error.
// Both shared and damage-specific 100% MoM use infinity as a display sentinel.
// Preserve native arithmetic and finite formatting; only format this sentinel safely.
patch('Modules/CalcDefence', [], [
  [2949, 's_format("= %d", poolProtected),', 'poolProtected == m_huge and "= ∞" or s_format("= %d", poolProtected),'],
  [2996, 's_format("= %d", poolProtected),', 'poolProtected == m_huge and "= ∞" or s_format("= %d", poolProtected),'],
]);
patch('Modules/CalcSetup', [['limit.count += count','limit.count = limit.count + count']]);
patch('Classes/ItemsTab', [
  ['rows += 1','rows = rows + 1'],
  ['y += self.controls.displayItemBaseVariant:IsShown() and 24 or 0','y = y + (self.controls.displayItemBaseVariant:IsShown() and 24 or 0)'],
  ['y += self.controls.displayItemVersion:IsShown() and 24 or 0','y = y + (self.controls.displayItemVersion:IsShown() and 24 or 0)'],
]);
patch('Classes/CompareBuySimilar', [
  ['url ..= "/" .. encodedLeague','url = url .. ("/" .. encodedLeague)'],
  ['url ..= "/" .. tradeHelpers.B64GzipEncode(queryJson)','url = url .. ("/" .. tradeHelpers.B64GzipEncode(queryJson))'],
]);
// Evaluate receiver once and return nil only for a nil receiver (not false).
const safe=(receiver,suffix)=>'(function(__pob_v) if __pob_v ~= nil then return __pob_v'+suffix+' end end)('+receiver+')';
// Translate the pinned LuaJIT expression lambda into an ordinary closure.
patch('Modules/CalcOffence', [
  ['|_, key| -> skillCfg.skillCond[key] or cfg.skillCond[key]',
   'function(_, key) return skillCfg.skillCond[key] or cfg.skillCond[key] end'],
]);
patch('Modules/ModParser', [
  ['SkillType?.[skillTypeMap[skillTypeMaybe]]',safe('SkillType','[skillTypeMap[skillTypeMaybe]]')],
]);
patch('Classes/PassiveTreeView', [
  ['connectorHandleQueue.n += 1','connectorHandleQueue.n = connectorHandleQueue.n + 1'],
  ['hoverNode?.name',safe('hoverNode','.name')],
  ['build.spec.nodes[nodeId]?.alloc',safe('build.spec.nodes[nodeId]','.alloc')],
  // Historic jewel atlas entries may not exist in the headless browser bundle.
  ["\t\t\tself:DrawImageRotated(circle1.handle, scrX, scrY, outerSize * 2, outerSize * 2, -0.7, circle1)\n\t\t\tself:DrawImageRotated(circle2.handle, scrX, scrY, outerSize * 2, outerSize * 2, 0.7, circle2)","\t\t\t-- The browser bundles calculation data, not all desktop texture assets.\n\t\t\t-- Fall back to the existing generic rings if either atlas entry is absent.\n\t\t\tif circle1 and circle1.handle and circle2 and circle2.handle then\n\t\t\t\tself:DrawImageRotated(circle1.handle, scrX, scrY, outerSize * 2, outerSize * 2, -0.7, circle1)\n\t\t\t\tself:DrawImageRotated(circle2.handle, scrX, scrY, outerSize * 2, outerSize * 2, 0.7, circle2)\n\t\t\telse\n\t\t\t\tself:DrawImageRotated(self.jewelShadedOuterRing, scrX, scrY, outerSize * 2, outerSize * 2, -0.7)\n\t\t\t\tself:DrawImageRotated(self.jewelShadedOuterRingFlipped, scrX, scrY, outerSize * 2, outerSize * 2, 0.7)\n\t\t\tend"],
]);
patch('Classes/GemTooltip', [
  ['displayInstance.gemData?.gemType',safe('displayInstance.gemData','.gemType')],
]);
patch('Classes/Item', [
  ['disabledRuneLines[strippedModLine] -= 1','disabledRuneLines[strippedModLine] = disabledRuneLines[strippedModLine] - 1'],
  ['score += implicitKeys[implicitMatchKey(line)] and 1 or -1','score = score + (implicitKeys[implicitMatchKey(line)] and 1 or -1)'],
  ['score += 1','score = score + 1'],
  ['score -= 1','score = score - 1'],
  ['score += value == (base.req[attribute] or 0) and 1 or -1','score = score + (value == (base.req[attribute] or 0) and 1 or -1)'],
  ['score += m_abs((weaponData[stat] or 0) - value) < 0.01 and 1 or -1','score = score + (m_abs((weaponData[stat] or 0) - value) < 0.01 and 1 or -1)'],
  ['self.baseTypeIds?.[index]',safe('self.baseTypeIds','[index]')],
  ['data.itemBases[baseTypeId]?.name',safe('data.itemBases[baseTypeId]','.name')],
], [
  [770,'continue','goto __pob_affix_continue'],
  [788,'end','::__pob_affix_continue:: end'],
  [1728,'continue','goto __pob_magnitude_continue'],
  [1740,'continue','goto __pob_mod_continue'],
  [1790,'end','::__pob_mod_continue:: end'],
  [1792,'end','::__pob_magnitude_continue:: end'],
]);
patch('Modules/BuildExportPoE2', [
  ['if not activeGem then continue end','if not activeGem then goto __pob_group_continue end'],
  ['activeGem.gemData?.gameId',safe('activeGem.gemData','.gameId')],
  ['gem.gemData?.grantedEffect.support',safe('gem.gemData','.grantedEffect.support')],
  ['gem.gemData?.gameId',safe('gem.gemData','.gameId')],
  ['loadout?.specId',safe('loadout','.specId')],
  ['loadout?.skillSetId',safe('loadout','.skillSetId')],
  ['loadout?.itemSetId',safe('loadout','.itemSetId')],
], [[176,'end','::__pob_group_continue:: end']]);
JS
node --input-type=module - <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
const path='packages/pob-data/bundle-lua.mjs';
const text=readFileSync(path,'utf8');
const old='["0_1", "0_2", "0_3", "0_4", "0_5"]';
if(!text.includes(old))throw Error('Unexpected upstream tree bundle');
writeFileSync(path,text.replace(old,'["0_1", "0_2", "0_3", "0_4", "0_5", "1_0"]'));
JS
node packages/pob-data/bundle-lua.mjs
# Compile every bundled game Lua source with the exact native counterpart
# of the WASM VM. Report all syntax failures before browser tests; do not
# execute game modules or compile unused runtime-specific SHA variants.
make -C packages/lua-wasm/lua-5.2.4 generic CC=cc
node --input-type=module - <<'JS'
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const {files}=JSON.parse(readFileSync('packages/web/public/data/pob-lua.json','utf8'));
const luac='./packages/lua-wasm/lua-5.2.4/src/luac';
const paths=Object.keys(files).filter(p=>p.startsWith('src/')&&p.endsWith('.lua'));
if(!paths.includes('src/Modules/Main.lua')||!paths.includes('src/TreeData/1_0/tree.lua'))throw Error('Missing required PoB 1.0 sources');
let failures=0;
for(const path of paths) {
  const check=spawnSync(luac,['-p','vendor/PathOfBuilding-PoE2/'+path],{encoding:'utf8'});
  if(check.error||check.status!==0){
    failures++;
    console.error('[Lua syntax] '+path+': '+(check.error?.message||check.stderr||'exit '+check.status));
  }
}
console.log('[Lua syntax] '+(paths.length-failures)+'/'+paths.length+' game source files passed');
if(failures)throw Error(failures+' Lua 5.2 syntax failures');
JS
node packages/lua-wasm/scripts/build.mjs
OUT="$ROOT/pob-engine/$PIN-$POB_PIN"
mkdir -p "$OUT/wasm" "$OUT/data"
cp packages/lua-wasm/dist/lua.{mjs,wasm} "$OUT/wasm/"
cp packages/web/public/data/pob-lua.json "$OUT/data/"
# Keep URLs relative to the deployed worker (GitHub Pages project subpath).
node --input-type=module - <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
const path='packages/web/src/worker/calc-worker.ts';
let s=readFileSync(path,'utf8');
function replaceOnce(before,after) {
  if(s.split(before).length !== 2) throw Error('Upstream bridge changed: '+before);
  s=s.replace(before,()=>after);
}
replaceOnce('fetch("/data/pob-lua.json")','fetch(new URL("./data/pob-lua.json", import.meta.url))');
replaceOnce('import("../../wasm/lua.mjs")','import("./wasm/lua.mjs")');
replaceOnce('return "/wasm/lua.wasm";','return new URL("./wasm/lua.wasm", import.meta.url).href;');
// Build:Init calculates MAIN before its first OnFrame. Native OnFrame wipes
// GlobalCache only when buildFlag is set; the skill UUID omits build/config
// identity. Clear the old build's MAIN/CALCS/CALCULATOR caches before SetMode.
replaceOnce('    mainObject.main:SetMode("BUILD", false, args.name or "Imported Build", args.xml)','    wipeGlobalCache()\n    mainObject.main:SetMode("BUILD", false, args.name or "Imported Build", args.xml)');
replaceOnce('local frameOk, frameErr = pcall(runCallback, "OnFrame")','local frameOk, frameErr = pcall(runCallback, "OnFrame")\n  if not frameOk then return dkjson.encode({ error = tostring(frameErr) }) end');
replaceOnce('print("BuildModList after config change (non-fatal): " .. tostring(modErr))','return dkjson.encode({ error = tostring(modErr) })');
replaceOnce('print("OnFrame after config change (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after skill switch (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after alloc (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after dealloc (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('"Life", "LifeRegen", "LifeLeechRate",','"Str", "Dex", "Int", "Spirit", "SpiritUnreserved", "Life", "LifeRegen", "LifeLeechRate",');
// Explicit source search path and LuaJIT replacement compatibility.
const shimPath='packages/web/src/worker/lua-shims.ts';
const shim=readFileSync(shimPath,'utf8');
const shimOld="string.find(repl, \"%%\", 1, true)";
if(shim.split(shimOld).length!==2)throw Error('Unexpected Lua replacement shim');
writeFileSync(shimPath,shim.replace(shimOld,()=>"string.find(repl, \"%\", 1, true)"));
replaceOnce("package.path = \"/pob/runtime/lua/?.lua;/pob/runtime/lua/?/init.lua;\" .. package.path","package.path = \"/pob/src/?.lua;/pob/src/?/init.lua;/pob/runtime/lua/?.lua;/pob/runtime/lua/?/init.lua;\" .. package.path");
replaceOnce("let initialized = false;","let initialized = false;\nlet initError = \"\";");
replaceOnce("log(`Init error: ${msg}`);","initError = msg; log(`Init error: ${msg}`);");
replaceOnce("respond(_id, { type: \"init\", success });","respond(_id, { type: \"init\", success, error: success ? undefined : initError });");
replaceOnce("runCallback(\"OnInit\")\n\n-- OnFrame","runCallback(\"OnInit\")\nif mainObject.promptMsg then error(tostring(mainObject.promptMsg)) end\n\n-- OnFrame");
replaceOnce("print(\"PoB startup warning: \" .. tostring(mainObject.promptMsg))\n  mainObject.promptMsg = nil  -- Clear so it doesn't block","error(tostring(mainObject.promptMsg))");
replaceOnce("print(\"PoB warning: \" .. tostring(mainObject.promptMsg))\n    mainObject.promptMsg = nil","local msg = tostring(mainObject.promptMsg)\n    mainObject.promptMsg = nil\n    return dkjson.encode({ error = msg })");
replaceOnce("function imageHandleClass:IsValid() return self.valid end","function imageHandleClass:IsValid() return self.valid end\nfunction imageHandleClass:IsLoading() return false end");
// Raw engine outputs and original CALCS breakdown, without JS formula guesses.
replaceOnce('function pobWebGetStats(jsonArg)',"function pobWebGetRawOutputs(jsonArg)\n  if not build or not build.calcsTab or not build.calcsTab.mainOutput then\n    return dkjson.encode({ error = \"no calc output\" })\n  end\n  local result = { values = {}, nonFinite = {} }\n  local mainEnv = build.calcsTab.mainEnv\n  local skill = mainEnv and mainEnv.player and mainEnv.player.mainSkill\n  local effect = skill and skill.activeEffect and skill.activeEffect.grantedEffect\n  result.skill = {\n    name = effect and effect.name or \"\",\n    triggered = skill and skill.skillData and not not skill.skillData.triggered or false,\n    info = skill and skill.infoMessage or \"\",\n    info2 = skill and skill.infoMessage2 or \"\"\n  }\n  -- Actual evaluated native rates, not inferred from item text.\n  result.damageTransform = {}\n  local damageTypes = {\"Physical\", \"Lightning\", \"Cold\", \"Fire\", \"Chaos\"}\n  if skill and skill.gainTable and skill.conversionTable then\n    for _, fromType in ipairs(damageTypes) do\n      local gains = skill.gainTable[fromType] or {}\n      local conversions = skill.conversionTable[fromType] or {}\n      for _, toType in ipairs(damageTypes) do\n        local gain = gains[toType] or 0\n        local converted = conversions[toType] or 0\n        if gain > 0 or converted > 0 then\n          result.damageTransform[#result.damageTransform+1] = {\n            fromType = fromType, toType = toType,\n            gainPercent = gain * 100, conversionPercent = converted * 100\n          }\n        end\n      end\n    end\n  end\n  -- Same cached source used by native CalcTriggers and TestTriggers.\n  -- Keep these values separate from the triggered skill's MAIN output.\n  local sourceUUID = skill and skill.skillData and skill.skillData.triggerSourceUUID\n  local cache = sourceUUID and mainEnv and GlobalCache and GlobalCache.cachedData and GlobalCache.cachedData[mainEnv.mode]\n  local cached = cache and cache[sourceUUID]\n  local sourceOutput = cached and cached.Env and cached.Env.player and cached.Env.player.output\n  if sourceOutput then\n    local source = {}\n    local function put(key, value)\n      if type(value) == \"number\" and value == value and value ~= math.huge and value ~= -math.huge then source[key] = value end\n    end\n    put(\"HitSpeed\", cached.HitSpeed or cached.Speed)\n    for _, key in ipairs({\"DpsMultiplier\", \"HitChance\", \"ShockChance\", \"IgniteChancePerHit\", \"FreezeBuildupAvg\", \"FreezeDurationMod\", \"CritChance\"}) do\n      put(key, sourceOutput[key])\n    end\n    result.triggerSource = source\n  end\n  -- Report native item-granted allocations separately from paid passive nodes.\n  -- Radius membership is taken from the actual MAIN calculation environment.\n  local radiusSockets = {}\n  for _, entry in pairs(mainEnv and mainEnv.radiusJewelList or {}) do\n    if entry.nodeId then\n      local members = radiusSockets[entry.nodeId] or {}\n      radiusSockets[entry.nodeId] = members\n      -- A jewel can have several native radius functions. Union their nodes\n      -- rather than counting the same nearby passive once per function.\n      for id, node in pairs(entry.nodes or {}) do members[id] = node end\n    end\n  end\n  result.radiusSockets = {}\n  for nodeId, members in pairs(radiusSockets) do\n    local row = {nodeId = nodeId, itemId = build.spec.jewels[nodeId] or 0,\n      smallNodes = {}, notableNodes = {}, attributeNodes = {},\n      allocatedSmall = {}, allocatedNotable = {}, allocatedAttribute = {},\n      smallBaseInt = 0}\n    for id, node in pairs(members) do\n      local allocated = mainEnv.allocNodes and mainEnv.allocNodes[id]\n      local kind\n      if node.type == \"Normal\" and node.isAttribute then kind = \"Attribute\"\n      elseif node.type == \"Normal\" and not node.ascendancyName then kind = \"Small\"\n      elseif node.type == \"Notable\" and not node.ascendancyName then kind = \"Notable\" end\n      if kind then\n        local key = kind:sub(1,1):lower() .. kind:sub(2) .. \"Nodes\"\n        row[key][#row[key]+1] = id\n        if allocated then\n          local list = row[\"allocated\" .. kind]\n          list[#list+1] = id\n          if kind == \"Small\" and allocated.modList then\n            row.smallBaseInt = row.smallBaseInt + allocated.modList:Sum(\"BASE\", nil, \"Int\")\n          end\n        end\n      end\n    end\n    for _, key in ipairs({\"smallNodes\",\"notableNodes\",\"attributeNodes\",\"allocatedSmall\",\"allocatedNotable\",\"allocatedAttribute\"}) do\n      table.sort(row[key])\n    end\n    result.radiusSockets[#result.radiusSockets + 1] = row\n  end\n  table.sort(result.radiusSockets, function(a,b) return a.nodeId < b.nodeId end)\n  -- Native conquest replacement (PassiveSpec:BuildAllDependsAndPaths).\n  -- Pinned upstream has not implemented seed-dependent normal/notable LUTs.\n  -- Report that gap rather than presenting incomplete historic jewels as exact.\n  result.historicSockets = {}\n  local historicRadii = {}\n  for socketId, itemId in pairs(build.spec.jewels or {}) do\n    local item = build.itemsTab.items[itemId]\n    local socket = build.spec.nodes[socketId]\n    if socket and build.spec.allocNodes[socketId] and item and item.jewelRadiusIndex and item.jewelData and item.jewelData.conqueredBy then\n      local index = item.jewelRadiusIndex\n      local ids = {}\n      for id, member in pairs(socket.nodesInRadius and socket.nodesInRadius[index] or {}) do\n        if member.type == \"Keystone\" and not member.ascendancyName then ids[#ids+1] = id end\n      end\n      table.sort(ids)\n      result.historicSockets[#result.historicSockets+1] = {nodeId = socketId, itemId = itemId, radiusIndex = index, keystoneIds = ids}\n      historicRadii[index] = true\n    end\n  end\n  table.sort(result.historicSockets, function(a,b) return a.nodeId < b.nodeId end)\n  result.historicSocketCandidates = {}\n  -- Enumerate native topology only for equipped historic jewel radius tiers.\n  for index in pairs(historicRadii) do\n    for id in pairs(build.spec.tree.sockets or {}) do\n      local socket = build.spec.nodes[id]\n      if socket and socket.path and not socket.sinister and not socket.noRadius and socket.type == \"Socket\" and socket.isJewelSocket and not socket.containJewelSocket and not socket.ascendancyName then\n        local keys = {}\n        for keyId, member in pairs(socket.nodesInRadius and socket.nodesInRadius[index] or {}) do\n          local key = build.spec.nodes[keyId]\n          if member.type == \"Keystone\" and not member.ascendancyName and key and key.path then keys[#keys+1] = keyId end\n        end\n        if #keys > 0 then\n          table.sort(keys)\n          result.historicSocketCandidates[#result.historicSocketCandidates+1] = {nodeId=id, radiusIndex=index, keystoneIds=keys, distance=socket.pathDist or #socket.path}\n        end\n      end\n    end\n  end\n  table.sort(result.historicSocketCandidates, function(a,b)\n    if a.distance ~= b.distance then return a.distance < b.distance end\n    if a.nodeId ~= b.nodeId then return a.nodeId < b.nodeId end\n    return a.radiusIndex < b.radiusIndex\n  end)\n  result.conqueredKeystones = {}\n  result.conquestCoverage = { normal = 0, notable = 0, allocatedNormal = 0, allocatedNotable = 0 }\n  for id, node in pairs(build.spec.nodes or {}) do\n    if node.conqueredBy and node.conqueredBy.conqueror then\n      local original = build.spec.tree.nodes[id]\n      local allocated = not not build.spec.allocNodes[id]\n      if original and original.type == \"Keystone\" then\n        local stats = {}\n        for _, line in ipairs(node.sd or {}) do stats[#stats+1] = line end\n        result.conqueredKeystones[#result.conqueredKeystones+1] = {\n          nodeId = id, originalName = original.dn or \"\", currentName = node.dn or \"\",\n          stats = stats, allocated = allocated, seed = node.conqueredBy.id,\n          faction = node.conqueredBy.conqueror.type, variant = node.conqueredBy.conqueror.id\n        }\n      elseif original and (original.type == \"Normal\" or original.type == \"Notable\") then\n        local key = original.type == \"Normal\" and \"normal\" or \"notable\"\n        local countKey = \"allocated\" .. original.type\n        result.conquestCoverage[key] = result.conquestCoverage[key] + 1\n        if allocated then result.conquestCoverage[countKey] = result.conquestCoverage[countKey] + 1 end\n      end\n    end\n  end\n  table.sort(result.conqueredKeystones, function(a,b) return a.nodeId < b.nodeId end)\n  result.weaponSetContexts = {}\n  for set, context in pairs(mainEnv and mainEnv.weaponSetEnvs or {}) do\n    result.weaponSetContexts[#result.weaponSetContexts + 1] = {set = set, weaponSet = context.weaponSet}\n  end\n  table.sort(result.weaponSetContexts, function(a,b) return a.set < b.set end)\n  result.grantedSockets = {}\n  for nodeId, node in pairs(build.spec.allocNodes or {}) do\n    if node.isJewelSocket and node.isGrantedPassive then\n      local itemId = build.spec.jewels[nodeId] or 0\n      result.grantedSockets[#result.grantedSockets + 1] = {\n        nodeId = nodeId, name = node.name or \"\", itemId = itemId,\n        free = not not node.isFreeAllocate, sinister = not not node.sinister,\n        radiusActive = not not radiusSockets[nodeId]\n      }\n    end\n  end\n  table.sort(result.grantedSockets, function(a,b) return a.nodeId < b.nodeId end)\n  local function collect(output, prefix)\n    for key, value in pairs(output or {}) do\n      if type(key) == \"string\" and type(value) == \"number\" then\n        local name = prefix .. key\n        if value ~= value then result.nonFinite[name] = \"NaN\"\n        elseif value == math.huge then result.nonFinite[name] = \"Infinity\"\n        elseif value == -math.huge then result.nonFinite[name] = \"-Infinity\"\n        else result.values[name] = value end\n      end\n    end\n  end\n  local output = build.calcsTab.mainOutput\n  collect(output, \"\")\n  for _, key in ipairs({\"MainHand\",\"OffHand\",\"Minion\"}) do\n    if type(output[key]) == \"table\" then collect(output[key], key .. \".\") end\n  end\n  return dkjson.encode(result)\nend\n\nfunction pobWebGetCalculationDetails(jsonArg)\n  if not build or not build.calcsTab then return dkjson.encode({ error = \"no build loaded\" }) end\n  local tab = build.calcsTab\n  local env = tab.calcsEnv\n  if not env or not env.player or not env.player.breakdown then\n    return dkjson.encode({ error = \"CALCS breakdown unavailable\" })\n  end\n  local args = dkjson.decode(jsonArg) or {}\n  local actor\n  if args.actor == \"minion\" then\n    actor = env.minion\n    if not actor then return dkjson.encode({error = \"minion not available\"}) end\n  else\n    actor = env.player\n  end\n  if not actor or not actor.breakdown then return dkjson.encode({error = \"actor breakdown unavailable\"}) end\n  local result = { actor = args.actor == \"minion\" and \"minion\" or \"player\", mainSocketGroup = build.mainSocketGroup, calcSocketGroup = tab.input.skill_number, buffMode = tab.input.misc_buffMode, entries = {}, values = {}, hasMinion = env.minion ~= nil }\n  -- The Calcs tab can select a different skill/mode from the MAIN sidebar.\n  -- Report that context, never combine values across the two modes.\n  for key, value in pairs(actor.output or {}) do\n    if type(key) == \"string\" and type(value) == \"number\" then\n      if value ~= value then result.values[key] = \"NaN\"\n      elseif value == math.huge then result.values[key] = \"Infinity\"\n      elseif value == -math.huge then result.values[key] = \"-Infinity\"\n      else result.values[key] = value end\n    end\n  end\n  -- Preserve engine-authored breakdown text and structured rows; exclude\n  -- functions/userdata and mark any non-serializable or truncated entries.\n  local remaining, omitted, helpers = 60000, 0, 0\n  local active = {}\n  local function copy(value, depth)\n    if remaining <= 0 or depth > 12 then omitted = omitted + 1; return \"[not serialized: limit]\" end\n    remaining = remaining - 1\n    local kind = type(value)\n    if kind == \"number\" then\n      if value ~= value then return \"NaN\" end\n      if value == math.huge then return \"Infinity\" end\n      if value == -math.huge then return \"-Infinity\" end\n      return value\n    end\n    if kind == \"string\" or kind == \"boolean\" then return value end\n    if kind ~= \"table\" then omitted = omitted + 1; return \"[not serialized: \" .. kind .. \"]\" end\n    if active[value] then omitted = omitted + 1; return \"[not serialized: cycle]\" end\n    active[value] = true\n    local out = {}\n    for k,v in pairs(value) do\n      if remaining <= 0 then omitted = omitted + 1; out._truncated = true; break end\n      if type(k) == \"string\" or type(k) == \"number\" then out[tostring(k)] = copy(v, depth+1)\n      else omitted = omitted + 1 end\n    end\n    active[value] = nil\n    return out\n  end\n  local keys = {}\n  for key, value in pairs(actor.breakdown) do\n    if type(key) == \"string\" then\n      if type(value) == \"function\" then helpers = helpers + 1\n      else keys[#keys+1] = key end\n    else omitted = omitted + 1 end\n  end\n  table.sort(keys)\n  for _, key in ipairs(keys) do\n    result.entries[key] = copy(actor.breakdown[key], 0)\n  end\n  result.omitted = omitted\n  result.helperFunctions = helpers\n  return dkjson.encode(result)\nend\n\nfunction pobWebGetStats(jsonArg)");
replaceOnce('    case "getStats": {',"    case \"getRawOutputs\":\n    case \"getCalculationDetails\": {\n      const type = msg.type === \"getRawOutputs\" ? \"rawOutputs\" : \"calculationDetails\";\n      if (!initialized) { respond(_id, { type, error: \"Engine not initialized\" } as any); break; }\n      try {\n        const fn = msg.type === \"getRawOutputs\" ? \"pobWebGetRawOutputs\" : \"pobWebGetCalculationDetails\";\n        const data = JSON.parse(bridge_call_json(fn, JSON.stringify({actor: (msg as any).actor})));\n        respond(_id, {type, data, error: data.error} as any);\n      } catch (e) { respond(_id, {type, error: String(e)} as any); }\n      break;\n    }\n    case \"getStats\": {");
writeFileSync(path,s);
JS
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"

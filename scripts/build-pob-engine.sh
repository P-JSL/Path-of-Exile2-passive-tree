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
node packages/lua-wasm/scripts/build.mjs
node --input-type=module - <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
const path='packages/pob-data/bundle-lua.mjs';
const text=readFileSync(path,'utf8');
const old='["0_1", "0_2", "0_3", "0_4", "0_5"]';
if(!text.includes(old))throw Error('Unexpected upstream tree bundle');
writeFileSync(path,text.replace(old,'["0_1", "0_2", "0_3", "0_4", "0_5", "1_0"]'));
JS
node packages/pob-data/bundle-lua.mjs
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
  s=s.replace(before,after);
}
replaceOnce('fetch("/data/pob-lua.json")','fetch(new URL("./data/pob-lua.json", import.meta.url))');
replaceOnce('import("../../wasm/lua.mjs")','import("./wasm/lua.mjs")');
replaceOnce('return "/wasm/lua.wasm";','return new URL("./wasm/lua.wasm", import.meta.url).href;');
replaceOnce('local frameOk, frameErr = pcall(runCallback, "OnFrame")','local frameOk, frameErr = pcall(runCallback, "OnFrame")\n  if not frameOk then return dkjson.encode({ error = tostring(frameErr) }) end');
replaceOnce('print("BuildModList after config change (non-fatal): " .. tostring(modErr))','return dkjson.encode({ error = tostring(modErr) })');
replaceOnce('print("OnFrame after config change (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after skill switch (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after alloc (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('print("OnFrame after dealloc (non-fatal): " .. tostring(err))','return dkjson.encode({ error = tostring(err) })');
replaceOnce('"Life", "LifeRegen", "LifeLeechRate",','"Str", "Dex", "Int", "Spirit", "SpiritUnreserved", "Life", "LifeRegen", "LifeLeechRate",');
// LuaJIT accepts a lone percent in replacement strings; the pinned shim's
// plain search accidentally tests for TWO percent characters.
const shimPath='packages/web/src/worker/lua-shims.ts';
const shim=readFileSync(shimPath,'utf8');
const shimOld='string.find(repl, "%%", 1, true)';
if(shim.split(shimOld).length!==2)throw Error('Unexpected Lua replacement shim');
writeFileSync(shimPath,shim.replace(shimOld,'string.find(repl, "%", 1, true)'));
// New PoB data uses require("Data.VerisiumCrafts") from the source directory.
replaceOnce('package.path = "/pob/runtime/lua/?.lua;/pob/runtime/lua/?/init.lua;" .. package.path','package.path = "/pob/src/?.lua;/pob/src/?/init.lua;/pob/runtime/lua/?.lua;/pob/runtime/lua/?/init.lua;" .. package.path');
replaceOnce('let initialized = false;','let initialized = false;\nlet initError = "";');
replaceOnce('log(\x60Init error: \${msg}\x60);'.replace('\\
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"
, '
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"
),'initError = msg; log(\x60Init error: \${msg}\x60);'.replace('\\
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"
, '
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"
));
replaceOnce('respond(_id, { type: "init", success });','respond(_id, { type: "init", success, error: success ? undefined : initError });');
// Launch catches errors internally and stores them in promptMsg; pcall alone
// cannot detect these. Never publish partial output after a build load error.
replaceOnce('runCallback("OnInit")\n\n-- OnFrame','runCallback("OnInit")\nif mainObject.promptMsg then error(tostring(mainObject.promptMsg)) end\n\n-- OnFrame');
replaceOnce('print("PoB startup warning: " .. tostring(mainObject.promptMsg))\n  mainObject.promptMsg = nil  -- Clear so it doesn\'t block','error(tostring(mainObject.promptMsg))');
replaceOnce('print("PoB warning: " .. tostring(mainObject.promptMsg))\n    mainObject.promptMsg = nil','local msg = tostring(mainObject.promptMsg)\n    mainObject.promptMsg = nil\n    return dkjson.encode({ error = msg })');
replaceOnce('function imageHandleClass:IsValid() return self.valid end','function imageHandleClass:IsValid() return self.valid end\nfunction imageHandleClass:IsLoading() return false end');
writeFileSync(path,s);
JS
npm exec --yes --package=esbuild@0.25.12 -- esbuild packages/web/src/worker/calc-worker.ts --bundle --format=esm --target=es2020 --external:./wasm/lua.mjs --outfile="$OUT/worker.js"
cp LICENSE "$OUT/LICENSE-pob-web"
find vendor/PathOfBuilding-PoE2 -maxdepth 1 -iname 'license*' -type f -exec cp {} "$OUT/" \;
cp packages/lua-wasm/lua-5.2.4/doc/readme.html "$OUT/LICENSE-lua.html"
POB="$(git -C vendor/PathOfBuilding-PoE2 rev-parse HEAD)"
printf '{"bridge":"%s","pob":"%s"}\n' "$PIN" "$POB" > "$OUT/version.json"
test -s "$OUT/worker.js" && test -s "$OUT/wasm/lua.wasm" && test -s "$OUT/data/pob-lua.json"

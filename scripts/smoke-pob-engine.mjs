import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {basename,dirname} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {deflateSync,inflateSync} from 'node:zlib';

const {chromium,webkit}=createRequire(process.env.POB_PLAYWRIGHT_PACKAGE)('playwright');
// A deterministic minimal PoE2 build, following the pinned Build, TreeTab,
// PassiveSpec and SkillsTab XML loaders. No upstream example or live build API.
// A Spec without nodes uses PassiveSpec's default Dexterity class.
const fixtureXml=`<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build targetVersion="0_1" level="40" className="Ranger" characterLevelAutoMode="false" mainSocketGroup="1" viewMode="TREE"/>
  <Tree activeSpec="1">
    <Spec treeVersion="1_0" classInternalId="2" ascendancyInternalId="" nodes="50459,56651"/>
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" includeInFullDPS="true" mainActiveSkill="1" mainActiveSkillCalcs="1">
        <Gem nameSpec="Fireball" level="10" quality="0" enabled="true" count="1"/>
      </Skill>
    </SkillSet>
  </Skills>
</PathOfBuilding2>`;
const compressed=deflateSync(Buffer.from(fixtureXml,'utf8'));
const source=compressed.toString('base64url');
assert.equal(inflateSync(Buffer.from(source,'base64url')).toString('utf8'),fixtureXml);
const truncatedSource=compressed.subarray(0,compressed.length-8).toString('base64url');
assert.throws(()=>inflateSync(Buffer.from(truncatedSource,'base64url')), {code:'Z_BUF_ERROR'});
const url='http://127.0.0.1:8765/'+encodeURIComponent(basename(process.cwd()))+'/pob.html';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory',dirname(process.cwd())],{stdio:'ignore'});
try{
  let available=false;
  for(let i=0;i<50;i++){try{if((await fetch(url)).ok){available=true;break;}}catch{}await sleep(200);}
  assert(available,'Local static server did not start');
  const browserFailures=[];
  for(const [name,launcher,opts] of [['Chromium',chromium,{}],['WebKit',webkit,{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
    const browser=await launcher.launch({headless:true});
    try{
      const matrixFailures=[];

      // Exercise the actual planner with node sprite requests explicitly forbidden.
      let comparedBeforeEvasion;
      const treePage=await browser.newPage(opts);
      treePage.on('console',msg=>{if(msg.type()==='error'||msg.text().includes('[Lua]'))console.log(name+' tree: '+msg.text());});
      try{
        const nodeImages=[],treeErrors=[];
        treePage.on('request',req=>{if(/\/data\/visual\/(skills|frame)\.(json|webp)(\?|$)/.test(req.url()))nodeImages.push(req.url());});
        treePage.on('pageerror',error=>treeErrors.push(error.message));
        const treeUrl=url.replace(/pob\.html$/,'index.html?perf=1');
        await treePage.goto(treeUrl);
        await treePage.locator('#loading-overlay').waitFor({state:'hidden',timeout:45000});
        assert(await treePage.locator('#tree-canvas').isVisible());
        await treePage.locator('#fit-all').click();
        const box=await treePage.locator('#tree-canvas').boundingBox();
        assert(box&&box.width>100&&box.height>100);
        const x=box.x+box.width*.5,y=box.y+box.height*.45;
        await treePage.mouse.move(x,y);
        if(!opts.isMobile)await treePage.mouse.wheel(0,-800);
        else await treePage.locator('#zoom-in').click();
        await treePage.mouse.down();
        await treePage.mouse.move(x-65,y+45,{steps:16});
        await treePage.mouse.up();
        await treePage.locator('#zoom-in').click();
        await treePage.locator('#zoom-out').click();
        await treePage.locator('#fit-all').click();
        await treePage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.deepEqual(nodeImages,[],name+': passive sprite request');
        assert.deepEqual(treeErrors,[],name+': tree rendering error');
        console.log('Vector passive tree '+name+': no sprite requests; pan/zoom passed; '+await treePage.locator('.perf-hud').innerText());
        // Same runner/browser/viewport comparison. The diagnostic switch changes
        // only native path size, not graph, camera, allocation or PoB engine.
        async function sampleOverview(target){
          const hud=target.locator('.perf-hud');
          let count=Number(await hud.getAttribute('data-draw-count')||0);
          for(let i=0;i<12;i++){
            await target.locator(i%2===0?'#zoom-in':'#fit-all').click();
            await target.waitForFunction(previous=>Number(document.querySelector('.perf-hud').dataset.drawCount)>previous,count);
            count=Number(await hud.getAttribute('data-draw-count'));
          }
          const p95=Number(await hud.getAttribute('data-draw-p95'));
          assert(Number.isFinite(p95)&&p95>=0,'Invalid draw performance sample');
          return p95;
        }
        const boundedP95=await sampleOverview(treePage);
        const baselinePage=await browser.newPage(opts);
        let unboundedP95;
        try{
          await baselinePage.goto(treeUrl+'&batch=unbounded');
          await baselinePage.locator('#loading-overlay').waitFor({state:'hidden',timeout:45000});
          await baselinePage.locator('#fit-all').click();
          unboundedP95=await sampleOverview(baselinePage);
        }finally{await baselinePage.close();}
        console.log(name+': overview vector path A/B: bounded P95 '+boundedP95.toFixed(1)+' ms; unbounded P95 '+unboundedP95.toFixed(1)+' ms; change '+(unboundedP95>0?((1-boundedP95/unboundedP95)*100).toFixed(1)+'%':'N/A'));
        const compared=await treePage.evaluate(async xml=>{
          const {LiveComparison}=await import('./assets/pob-live.js');
          return new Promise((resolve,reject)=>{
            let step=0,initial;
            const timer=setTimeout(()=>{calculator.stop();reject(Error('Live passive calculation timed out'));},180000);
            const calculator=new LiveComparison(result=>{
              if(result.status==='error'){clearTimeout(timer);calculator.stop();reject(Error(result.error));return;}
              if(result.status!=='ready')return;
              if(step===0){
                initial=result;
                step=1;
                calculator.update({ids:[50459,56651,13828],attributes:{},attributeIds:[]});
              }else{
                clearTimeout(timer);
                const output={before:result.before,after:result.after,initial:initial.after};
                calculator.stop();resolve(output);
              }
            });
            void calculator.start(xml,0,[50459],{ids:[50459,56651],attributes:{},attributeIds:[]});
          });
        },fixtureXml);
        comparedBeforeEvasion=compared.before.Evasion;
        assert.equal(compared.before.Evasion,compared.initial.Evasion,name+': baseline not equal to original plan');
        assert(compared.after.Evasion>compared.before.Evasion,name+': real +16 evasion node did not increase evasion');
        console.log('Live 1.0 passive comparison '+name+': Evasion '+compared.before.Evasion+' -> '+compared.after.Evasion+'; baseline retained');

      }finally{await treePage.close();}
      const page=await browser.newPage(opts);
      page.on('console',msg=>{if(msg.type()==='error'||msg.text().includes('[Lua]'))console.log(name+' workspace: '+msg.text());});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(url);
      await page.evaluate(()=>sessionStorage.setItem('exile-tree-pob2-source-v1',JSON.stringify({source:'preserve me',selectedIndex:0})));
      await page.locator('#source').fill('<PathOfBuilding/>');
      await page.locator('#load').click();
      await page.waitForFunction(()=>!document.querySelector('#load').disabled&&document.querySelector('#status').dataset.error==='true');
      assert.match(await page.locator('#status').innerText(),/PoE1용 PoB 코드/);
      assert.equal(await page.locator('#workspace').isVisible(),false);
      // A truncated stream must be rejected, never partially imported.
      await page.locator('#source').fill(truncatedSource);
      await page.locator('#load').click();
      await page.waitForFunction(()=>!document.querySelector('#load').disabled&&document.querySelector('#status').dataset.error==='true');
      assert.match(await page.locator('#status').innerText(),/압축 데이터를 해제할 수 없습니다/);
      assert.equal(await page.locator('#workspace').isVisible(),false);
      await page.locator('#source').fill(source);
      await page.locator('#load').click();
      await page.waitForFunction(()=>!document.querySelector('#load').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:300000});
      const status=await page.locator('#status').innerText();
      assert.match(status,/^PoB2 계산 완료/,name+': '+status);
      assert(await page.locator('#workspace').isVisible());
      assert(await page.locator('#metrics .metric').count()>0,'No computed metrics');
      assert(await page.locator('#metrics [title="Life"]').count()>0,'Missing real Life output');
      assert(await page.locator('#calc-raw-values th[title="Life"]').count()>0,'Missing raw MAIN Life');
      assert(await page.locator('#calc-raw-values th').count()>50,'Raw output is unexpectedly limited');
      const auditCounts=async scope=>JSON.parse(await page.locator('#calc-audit-'+scope).getAttribute('data-audit-counts'));
      const mainAudit=await auditCounts('main');
      assert(mainAudit.total>=await page.locator('#calc-raw-values th').count(),name+': MAIN audit lost original keys');
      assert.equal(mainAudit.targets,mainAudit.translated+mainAudit.partial+mainAudit.untranslated);
      assert.equal(mainAudit.total,mainAudit.targets+mainAudit.neutral);
      assert.equal(await page.locator('#calc-audit-calcs').getAttribute('data-audit-counts'),null);
      console.log(name+': MAIN localization audit '+JSON.stringify(mainAudit));
      await page.locator('#calc-detail-load').click();
      await page.waitForFunction(()=>!document.querySelector('#calc-detail-load').disabled,null,{timeout:90000});
      const detailStatus=await page.locator('#calc-detail-status').innerText();
      assert.match(detailStatus,/^CALCS /,name+': '+detailStatus);
      assert(await page.locator('#calc-detail-entries details').count()>0,'No actual CALCS breakdown');
      const calcsAudit=await auditCounts('calcs');
      assert(calcsAudit.total>=await page.locator('#calc-detail-entries details').count(),name+': CALCS audit lost original keys');
      assert.equal(calcsAudit.targets,calcsAudit.translated+calcsAudit.partial+calcsAudit.untranslated);
      assert.equal(calcsAudit.total,calcsAudit.targets+calcsAudit.neutral);
      assert.equal(await page.locator('#calc-detail-entries pre').count(),0,name+': audit forced eager breakdown rendering');
      console.log(name+': CALCS localization audit '+JSON.stringify(calcsAudit));
      // Emit the complete missing inventory once, not just coverage counts.
      // Both browser audits retain identical checks; avoid duplicate log volume.
      if(name==='Chromium')for(const scope of ['main','calcs']){
        const missing=await page.locator('#calc-audit-'+scope+'-missing').textContent();
        console.log('[Localization missing '+scope.toUpperCase()+']\n'+missing);
      }
      assert.equal(mainAudit.coverage,100,name+': MAIN fixture localization regression');
      assert.equal(calcsAudit.coverage,100,name+': CALCS fixture localization regression');
      // Native details toggle is asynchronous. Wait for the actual lazy-rendered
      // breakdown rather than counting DOM nodes immediately after clicking.
      // Life is a concrete original PoB CALCS breakdown with a slots table.
      const lifeBreakdown=page.locator('#calc-detail-entries details[data-breakdown-key="Life"]');
      await lifeBreakdown.waitFor({state:'visible',timeout:10000});
      await lifeBreakdown.locator('summary').click();
      const originalBreakdown=lifeBreakdown.locator('pre');
      await originalBreakdown.waitFor({state:'visible',timeout:10000});
      const originalText=await originalBreakdown.innerText();
      const originalData=JSON.parse(originalText);
      assert(originalData&&typeof originalData==='object'&&Object.hasOwn(originalData,'slots'),name+': Life CALCS breakdown missing original slots data');
      assert.equal(await lifeBreakdown.locator('pre').count(),1,name+': duplicate breakdown rendering');
      await lifeBreakdown.locator('summary').click();
      await originalBreakdown.waitFor({state:'hidden',timeout:10000});
      await lifeBreakdown.locator('summary').click();
      await originalBreakdown.waitFor({state:'visible',timeout:10000});
      assert.equal(await originalBreakdown.innerText(),originalText,name+': breakdown changed after reopening');
      assert.equal(await lifeBreakdown.locator('pre').count(),1,name+': duplicate breakdown after reopening');
      assert(await lifeBreakdown.locator('.calc-readable').count()===1,name+': missing readable calculation view');
      // Life.slots is optional/possibly empty: the native PoB defence code
      // initializes it even when no source rows are contributed. Test both
      // the empty state and a concrete nonempty table from the real engine.
      const lifeSlots=Object.values(originalData.slots||{});
      if(!lifeSlots.length){
        assert.equal(await lifeBreakdown.locator('.calc-empty-slots').count(),1,name+': missing empty Life slots message');
      }
      await lifeBreakdown.locator('summary').click();
      await originalBreakdown.waitFor({state:'hidden',timeout:10000});
      const evasionBreakdown=page.locator('#calc-detail-entries details[data-breakdown-key="Evasion"]');
      await evasionBreakdown.locator('summary').click();
      const evasionRaw=evasionBreakdown.locator('pre');
      await evasionRaw.waitFor({state:'visible',timeout:10000});
      const evasionData=JSON.parse(await evasionRaw.innerText());
      const slotRows=Array.isArray(evasionData.slots)?evasionData.slots:Object.entries(evasionData.slots||{}).filter(([k])=>/^[1-9]\d*$/.test(k)).sort(([a],[b])=>Number(a)-Number(b)).map(([,v])=>v);
      assert(slotRows.length>0,name+': fixture did not produce original Evasion slot rows: '+JSON.stringify(evasionData.slots));
      const slotTable=evasionBreakdown.locator('table').filter({has:page.locator('th[title="Base"]')}).last();
      await slotTable.waitFor({state:'visible',timeout:10000});
      assert.equal(await slotTable.locator('th[title="Base"]').innerText(),'기본값',name+': missing localized calculation table');
      assert.equal(await slotTable.locator('tbody tr').count(),slotRows.length,name+': rendered Evasion row count differs from engine');
      const actualBase=await slotTable.locator('tbody tr td:first-child').evaluateAll(cells=>cells.map(cell=>cell.title));
      assert.deepEqual(actualBase,slotRows.map(row=>String(row.base)),name+': rendered Evasion values differ from engine');
      console.log(name+': localized Evasion table '+slotRows.length+' real rows; Life slots '+lifeSlots.length);
      const workspaceBaseline=await page.locator('#calc-raw-values').evaluate(el=>Object.fromEntries([...el.querySelectorAll('tr')].map(row=>[row.children[0].title,row.children[2].dataset.rawValue])));
      assert.equal(Number(workspaceBaseline.Evasion.replaceAll(',','')),comparedBeforeEvasion,name+': live and workspace Evasion differ');
      assert.match(detailStatus,/계산 근거/,name+': missing breakdown status');
      console.log(name+': raw MAIN and original CALCS breakdown passed; '+detailStatus);
      // Explicit minion selection must never return player calculation data.
      await page.locator('#calc-detail-actor').selectOption('minion');
      await page.locator('#calc-detail-load').click();
      await page.waitForFunction(()=>!document.querySelector('#calc-detail-load').disabled,null,{timeout:90000});
      assert.match(await page.locator('#calc-detail-status').innerText(),/현재 계산 환경에 소환수가 없습니다/);
      assert.equal(await page.locator('#calc-detail-entries details').count(),0);
      const exported=await page.locator('#xml').inputValue();
      assert.match(exported,/<PathOfBuilding2[\s>]/);
      const buildInfo=await page.evaluate(xml=>{
        const doc=new DOMParser().parseFromString(xml,'application/xml');
        const build=doc.querySelector('Build');
        return {level:build?.getAttribute('level'),fireball:[...doc.querySelectorAll('Skills Gem')].some(g=>g.getAttribute('nameSpec')==='Fireball')};
      },exported);
      assert.equal(buildInfo.level,'40','Engine must load the requested character level');
      assert.equal(buildInfo.fireball,true,'Engine must load the requested Fireball gem');
      // The new workspace must never overwrite the original tree import.
      assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('exile-tree-pob2-source-v1')).source),'preserve me');
      // Direct XML changes must mark existing metrics stale until recalculated.
      await page.locator('#xml').fill(exported+'\n');
      assert(await page.locator('#workspace').evaluate(el=>el.classList.contains('dirty')));
      assert(await page.locator('#copy').isDisabled());
      await page.locator('#xml-apply').click();
      await page.waitForFunction(()=>!document.querySelector('#xml-apply').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      const roundTripValues=await page.locator('#calc-raw-values').evaluate(el=>Object.fromEntries([...el.querySelectorAll('tr')].map(row=>[row.children[0].title,row.children[2].dataset.rawValue])));
      for(const key of ['Life','Evasion','TotalDPS','CritChance','TotalEHP'])if(Object.hasOwn(workspaceBaseline,key))assert.equal(roundTripValues[key],workspaceBaseline[key],name+': XML round-trip changed '+key);
      await page.locator('#reset').click();
      assert.equal(await page.locator('#workspace').isVisible(),false);
      assert.equal(await page.locator('#source').inputValue(),'');
      assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('exile-tree-pob2-source-v1')).source),'preserve me');
      // Regression values independently specified by upstream PoB2 0.26 tests:
      // spec/System/TestTriggers_spec.lua, Cast on Dodge (Spark, level 20).
      const triggerXml=fixtureXml.replace('mainActiveSkill="1" mainActiveSkillCalcs="1"','mainActiveSkill="2" mainActiveSkillCalcs="2"')
        .replace('<Gem nameSpec="Fireball" level="10" quality="0" enabled="true" count="1"/>',
          '<Gem nameSpec="Cast on Dodge" level="20" quality="0" enabled="true" count="1"/><Gem nameSpec="Spark" level="20" quality="0" enabled="true" count="1"/>');
      async function loadRegression(xml){
        await page.locator('#source').fill(xml);
        await page.locator('#load').click();
        await page.waitForFunction(()=>!document.querySelector('#load').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
        assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
        return await page.locator('#calc-raw-values').evaluate(el=>Object.fromEntries([...el.querySelectorAll('tr')].map(row=>[row.children[0].title,Number(row.children[2].dataset.rawValue)])));
      }
      const near=(key,actual,expected)=>assert(Number.isFinite(actual)&&Math.abs(actual-expected)<=Math.max(1e-9,Math.abs(expected)*1e-9),name+': '+key+' expected '+expected+' got '+actual);
      const trigger=await loadRegression(triggerXml);
      near('MaxEnergy',trigger.MaxEnergy,70);
      near('EnergyPerSecond',trigger.EnergyPerSecond,2*1.57*4);
      near('SkillTriggerRate',trigger.SkillTriggerRate,4/23);
      near('Speed',trigger.Speed,trigger.SkillTriggerRate);
      assert.match(await page.locator('#calc-skill-info').innerText(),/발동형/);
      console.log(name+': upstream Cast on Dodge regression passed: '+JSON.stringify({MaxEnergy:trigger.MaxEnergy,EnergyPerSecond:trigger.EnergyPerSecond,SkillTriggerRate:trigger.SkillTriggerRate,Speed:trigger.Speed}));
      // spec/System/TestDefence_spec.lua: redirected increased ES applies to Ward.
      const wardXml=fixtureXml.replace('</PathOfBuilding2>', '<Config activeConfigSet="1"><ConfigSet id="1"><CustomModifierBlock enabled="true">+100 to maximum Runic Ward\n100% increased maximum Runic Ward\n100% increased maximum Energy Shield\nIncreases and Reductions to maximum Energy Shield instead apply to Ward</CustomModifierBlock></ConfigSet></Config></PathOfBuilding2>');
      // Native TestTriggers_spec.lua, Energy Retention: probability-weighted
      // discrete metre counts, not a continuous 17.5% energy discount.
      const retentionXml=triggerXml.replace('</Skill>','<Gem nameSpec="Energy Retention" level="1" quality="0" enabled="true" count="1"/></Skill>');
      const retention=await loadRegression(retentionXml);
      const retentionExpected=4/(0.65*Math.ceil(70/3.14)+0.35*Math.ceil(35/3.14));
      near('Energy Retention trigger rate',retention.SkillTriggerRate,retentionExpected);
      near('Energy Retention maximum energy',retention.MaxEnergy,70);
      near('Energy Retention speed',retention.Speed,retention.SkillTriggerRate);
      assert(retention.SkillTriggerRate>trigger.SkillTriggerRate,name+': energy refund not applied');
      console.log(name+': upstream Energy Retention regression passed: '+retention.SkillTriggerRate);
      const guaranteedXml=retentionXml.replace('</PathOfBuilding2>','<Config activeConfigSet="1"><ConfigSet id="1"><CustomModifierBlock enabled="true">Trigger skills refund half of Energy spent</CustomModifierBlock></ConfigSet></Config></PathOfBuilding2>');
      const guaranteed=await loadRegression(guaranteedXml);
      near('Energy refund cap',guaranteed.SkillTriggerRate,4/Math.ceil(35/3.14));
      console.log(name+': upstream guaranteed Energy refund cap passed: '+guaranteed.SkillTriggerRate);
      // Native TestTriggers_spec.lua: multiple socketed skills share the
      // same trigger frequency and roll refunds independently.
      // Pinned act_int.lua: CometPlayer.castTime = 2.4; Spark = 0.7.
      const cometCost=240,sparkCost=70,totalEnergy=cometCost+sparkCost;
      const multiXml=retentionXml.replace('<Gem nameSpec="Spark"', '<Gem nameSpec="Comet" level="20" quality="0" enabled="true" count="1"/><Gem nameSpec="Spark"');
      const outcomes=[[0,.65*.65],[sparkCost/2,.65*.35],[cometCost/2,.65*.35],[(cometCost+sparkCost)/2,.35*.35]];
      const multiExpected=4/outcomes.reduce((sum,[refund,p])=>sum+p*Math.ceil((totalEnergy-refund)/3.14),0);
      const multiComet=await loadRegression(multiXml);
      near('multi Comet MaxEnergy',multiComet.MaxEnergy,totalEnergy);
      near('multi Comet refund rate',multiComet.SkillTriggerRate,multiExpected);
      const multiSpark=await loadRegression(multiXml.replace('mainActiveSkill="2" mainActiveSkillCalcs="2"','mainActiveSkill="3" mainActiveSkillCalcs="3"'));
      near('multi Spark MaxEnergy',multiSpark.MaxEnergy,totalEnergy);
      near('multi Spark refund rate',multiSpark.SkillTriggerRate,multiExpected);
      console.log(name+': upstream independent multi-skill Energy refunds passed: '+multiComet.SkillTriggerRate+' / '+multiSpark.SkillTriggerRate);
      // Native TestTriggers_spec.lua: CoA Spark -> Comet. Compare the native
      // cached triggering skill's shock events to the resulting meta energy.
      const gem=(name,level=20)=>'<Gem nameSpec="'+name+'" level="'+level+'" quality="0" enabled="true" count="1"/>';
      const group=(gems,index)=>'<Skill enabled="true" includeInFullDPS="true" mainActiveSkill="'+index+'" mainActiveSkillCalcs="'+index+'">'+gems+'</Skill>';
      const coaXml=fixtureXml.replace('mainSocketGroup="1"','mainSocketGroup="2"').replace(/<Skill enabled="true"[\s\S]*?<\/Skill>/,group(gem('Spark'),1)+group(gem('Cast on Elemental Ailment')+gem('Comet'),2))
        .replace('</PathOfBuilding2>','<Config activeConfigSet="1"><ConfigSet id="1"><Input name="monsterPower" number="20"/></ConfigSet></Config></PathOfBuilding2>');
      const coa=await loadRegression(coaXml);
      const sourceStats=await page.locator('#calc-skill-info [data-source-metric]').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.sourceMetric,Number(n.dataset.rawValue)])));
      const shocksPerSecond=sourceStats.HitSpeed*sourceStats.DpsMultiplier*sourceStats.HitChance/100*sourceStats.ShockChance/100;
      assert(Number.isFinite(shocksPerSecond)&&shocksPerSecond>0,name+': missing real Shock source metrics '+JSON.stringify(sourceStats));
      assert.match(await page.locator('#calc-skill-info').innerText(),/Cast on Elemental Ailment's Trigger: Spark/);
      near('CoA maximum energy',coa.MaxEnergy,cometCost);
      near('CoA shock energy rate',coa.EnergyPerSecond,31.4*shocksPerSecond);
      near('CoA shock trigger rate',coa.SkillTriggerRate,shocksPerSecond/Math.ceil(cometCost/31.4-1e-9));
      console.log(name+': upstream CoA Shock regression passed: '+JSON.stringify({shocksPerSecond,energy:coa.EnergyPerSecond,rate:coa.SkillTriggerRate}));
      // Native TestTriggers_spec.lua: independently simulate each hit, including
      // no buildup during Freeze and stacked +500% threshold penalties for 14s.
      // The engine uses batched hit intervals; this reference uses individual hits.
      const frostCoaXml=coaXml.replace('<Gem nameSpec="Spark"','<Gem nameSpec="Frostbolt"');
      const freezeFixture=mod=>frostCoaXml.replace('</ConfigSet>','<Input name="enemyLevel" number="1"/><CustomModifierBlock enabled="true">'+mod+'</CustomModifierBlock></ConfigSet>');
      const readSource=()=>page.locator('#calc-skill-info [data-source-metric]').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.sourceMetric,Number(n.dataset.rawValue)])));
      function freezeInputs(source){
        const rate=source.HitSpeed*source.DpsMultiplier*source.HitChance/100;
        const buildup=source.FreezeBuildupAvg,duration=4*source.FreezeDurationMod;
        assert([rate,buildup,duration].every(n=>Number.isFinite(n)&&n>0),name+': invalid Frostbolt source '+JSON.stringify(source));
        assert.equal(source.ShockChance||0,0,name+': reference requires a pure cold source');
        assert.equal(source.IgniteChancePerHit||0,0,name+': reference requires no Ignite');
        return {rate,buildup,duration};
      }
      const freeze=await loadRegression(freezeFixture('300% increased Freeze Buildup'));
      const cold=freezeInputs(await readSource());
      const freezes=[0],penalties=[14];let total=0,frozenUntil=cold.duration,hit=0;
      while(freezes.length<65){
        assert(++hit<=1000000,name+': freeze reference exceeded simulation limit');
        const time=hit/cold.rate;
        if(time<frozenUntil-1e-9)continue;
        const active=penalties.filter(expiry=>expiry>time+1e-9).length;
        total+=cold.buildup/(1+5*active);
        if(total>=100-1e-9){
          total=0;frozenUntil=time+cold.duration;freezes.push(hit);penalties.push(time+14);
        }
      }
      const freezeRate=32*cold.rate/(freezes[64]-freezes[32]);
      assert(1/freezeRate<14,name+': repeated freeze fixture must stack threshold penalties');
      near('stacked Freeze energy',freeze.EnergyPerSecond,314*freezeRate);
      near('stacked Freeze maximum energy',freeze.MaxEnergy,cometCost);
      near('stacked Freeze trigger rate',freeze.SkillTriggerRate,freezeRate/Math.ceil(cometCost/314-1e-9));
      console.log(name+': upstream stacked Freeze regression passed: '+JSON.stringify({hitRate:cold.rate,buildup:cold.buildup,freezeDuration:cold.duration,freezeRate,energy:freeze.EnergyPerSecond,triggerRate:freeze.SkillTriggerRate}));
      // A sufficiently long Freeze outlasts the threshold penalty.
      const longFreeze=await loadRegression(freezeFixture('300% increased Freeze Duration'));
      const longCold=freezeInputs(await readSource());
      console.log(name+': long Freeze source inputs '+JSON.stringify(longCold));
      near('long Freeze duration',longCold.duration,16);
      assert(longCold.duration>=14,name+': long Freeze must outlast penalty');
      const cycleHits=Math.ceil(longCold.duration*longCold.rate-1e-9)+Math.ceil(100/longCold.buildup-1e-9)-1;
      near('long Freeze energy',longFreeze.EnergyPerSecond,314*longCold.rate/cycleHits);
      console.log(name+': upstream long Freeze regression passed: '+JSON.stringify({duration:longCold.duration,cycleHits,energy:longFreeze.EnergyPerSecond}));
      // Re-import the original build into the SAME worker: the source UUID is
      // identical, so this catches stale results in either direction.
      const restoredFreeze=await loadRegression(freezeFixture('300% increased Freeze Buildup'));
      const restoredCold=freezeInputs(await readSource());
      near('restored Freeze duration',restoredCold.duration,cold.duration);
      near('restored Freeze buildup',restoredCold.buildup,cold.buildup);
      near('restored Freeze energy',restoredFreeze.EnergyPerSecond,freeze.EnergyPerSecond);
      near('restored Freeze trigger rate',restoredFreeze.SkillTriggerRate,freeze.SkillTriggerRate);
      console.log(name+': same-worker Freeze cache isolation passed: '+cold.duration+' -> '+longCold.duration+' -> '+restoredCold.duration);
      // No trigger source: report native self-cast warning, not false proc DPS.
      const noSourceXml=fixtureXml.replace(/<Skill enabled="true"[\s\S]*?<\/Skill>/,group(gem('Cast on Critical')+gem('Comet'),2));
      await loadRegression(noSourceXml);
      const noSourceInfo=await page.locator('#calc-skill-info').innerText();
      assert.match(noSourceInfo,/치명타 시 발동을 유발할 스킬이 없습니다/);
      assert.match(noSourceInfo,/직접 시전하는 것으로 가정한 DPS/);
      assert(!noSourceInfo.includes('· 발동형'),name+': unsupported source labeled triggered');
      console.log(name+': upstream no-source self-cast warning passed');
      const ward=await loadRegression(wardXml);
      near('Ward',ward.Ward,300);
      console.log(name+': upstream redirected Runic Ward regression passed: '+ward.Ward);
      // XML mixed content regression: editing raw item text must not erase
      // ModRange or item variant metadata (native ItemsTab:Load/Save contract).
      const mixed=await page.evaluate(async()=>{
        const {getItemRaw,setItemRaw}=await import('./assets/pob-item-xml.js');
        const doc=new DOMParser().parseFromString('<Item id="5" variant="2">Original<ModRange id="1" range="0.75"/></Item>','application/xml');
        const item=doc.documentElement,range=item.querySelector('ModRange');
        setItemRaw(item,'Edited');
        return {raw:getItemRaw(item),variant:item.getAttribute('variant'),range:range.getAttribute('range'),same:item.querySelector('ModRange')===range};
      });
      assert.deepEqual(mixed,{raw:'Edited',variant:'2',range:'0.75',same:true});
      const itemXml=(items,slots,config='')=>fixtureXml.replace('</PathOfBuilding2>',
        '<Items activeItemSet="1">'+items.map(([id,raw])=>'<Item id="'+id+'">'+raw.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Item>').join('')+
        '<ItemSet id="1" weaponSet="1">'+slots.map(([slot,id])=>'<Slot name="'+slot+'" itemId="'+id+'"/>').join('')+'</ItemSet></Items>'+config+'</PathOfBuilding2>');
      const customMods=text=>'<Config activeConfigSet="1"><ConfigSet id="1"><CustomModifierBlock enabled="true">'+text+'</CustomModifierBlock></ConfigSet></Config>';
      // Native TestOffence_spec.lua: physical-to-cold conversion retains fractions.
      const wand='Rarity: RARE\nConversion Test\nAttuned Wand\nImplicits: 0\nAdds 2 to 2 Physical Damage to Spells';
      const converted=await loadRegression(itemXml([[1,wand]],[['Weapon 1',1]],customMods('25% of Physical Damage Converted to Cold Damage')));
      near('PhysicalMinBase',converted.PhysicalMinBase,2);
      near('ColdSummedMinBase',converted.ColdSummedMinBase,0.5);
      console.log(name+': upstream fractional damage conversion passed');
      // Synthetic parser fixture, not a claim about legal rare item rolls.
      const gainMod='Gain 6% of Elemental Damage as Extra Lightning Damage';
      const conditionalWand='Rarity: RARE\nConditional Gain Test\nAttuned Wand\nImplicits: 0\n'+gainMod+" if you've Killed Recently";
      const conditionalXml=itemXml([[1,conditionalWand]],[['Weapon 1',1]],'<Config activeConfigSet="1"><ConfigSet id="1"><Input name="conditionKilledRecently" boolean="false"/></ConfigSet></Config>');
      const conditionalOff=await loadRegression(conditionalXml);
      const gainRate=async(from,to)=>page.locator('#calc-skill-info [data-damage-from="'+from+'"][data-damage-to="'+to+'"]').evaluateAll(nodes=>nodes.reduce((sum,n)=>sum+Number(n.dataset.gainPercent),0));
      const offGain=await gainRate('Fire','Lightning');
      const toggleKill=async checked=>{
        await page.locator('#config-search').fill('conditionKilledRecently');
        if(!await page.locator('#config input[data-config-var="conditionKilledRecently"]').count())await page.locator('#config-show-conditional').check();
        await page.locator('#config input[data-config-var="conditionKilledRecently"]').setChecked(checked);
        await page.waitForFunction(()=>!document.querySelector('#load').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
        assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
        return page.locator('#calc-raw-values').evaluate(el=>Object.fromEntries([...el.querySelectorAll('tr')].map(row=>[row.children[0].title,Number(row.children[2].dataset.rawValue)])));
      };
      const conditionalOn=await toggleKill(true);
      near('conditional item gain table',await gainRate('Fire','Lightning'),offGain+6);
      near('conditional item source damage retained',conditionalOn.FireSummedMinBase,conditionalOff.FireSummedMinBase);
      near('conditional item gained lightning minimum',conditionalOn.LightningSummedMinBase,conditionalOff.LightningSummedMinBase+.06*(conditionalOff.FireSummedMinBase+conditionalOff.ColdSummedMinBase+conditionalOff.LightningSummedMinBase));
      const restoredConditional=await toggleKill(false);
      near('conditional item restored',restoredConditional.LightningSummedMinBase,conditionalOff.LightningSummedMinBase);
      near('conditional gain removed',await gainRate('Fire','Lightning'),offGain);
      console.log(name+': conditional equipment gain 6% OFF/ON/OFF passed '+JSON.stringify({off:conditionalOff.LightningSummedMinBase,on:conditionalOn.LightningSummedMinBase,restored:restoredConditional.LightningSummedMinBase}));
      // Combine two already verified native modifiers in the same build.
      // Synthetic fixture: isolate elemental gain from physical conversion.
      const combinedWand=wand+'\n'+gainMod+" if you've Killed Recently";
      const combinedConfig=checked=>'<Config activeConfigSet="1"><ConfigSet id="1"><Input name="conditionKilledRecently" boolean="'+checked+'"/><CustomModifierBlock enabled="true">25% of Physical Damage Converted to Cold Damage</CustomModifierBlock></ConfigSet></Config>';
      const combinedXml=checked=>itemXml([[1,combinedWand]],[['Weapon 1',1]],combinedConfig(checked));
      const combinedOff=await loadRegression(combinedXml(false));
      const combinedOffRate=await gainRate('Fire','Lightning');
      near('combined conversion cold minimum',combinedOff.ColdSummedMinBase,.5);
      const combinedOn=await toggleKill(true);
      near('combined gain rate',await gainRate('Fire','Lightning'),combinedOffRate+6);
      near('combined retained fire minimum',combinedOn.FireSummedMinBase,combinedOff.FireSummedMinBase);
      near('combined retained cold minimum',combinedOn.ColdSummedMinBase,combinedOff.ColdSummedMinBase);
      near('combined retained physical minimum',combinedOn.PhysicalSummedMinBase,combinedOff.PhysicalSummedMinBase);
      // CalcOffence.lua calcGainedDamage: source is unconverted base plus
      // converted-in damage, before damage multipliers and before other gains.
      for(const end of ['Min','Max']){
        const key=type=>type+'Summed'+end+'Base';
        const eligible=['Fire','Cold','Lightning'].reduce((sum,type)=>sum+combinedOff[key(type)],0);
        near('combined elemental gain '+end,combinedOn[key('Lightning')],combinedOff[key('Lightning')]+.06*eligible);
      }
      const combinedRestored=await toggleKill(false);
      for(const key of ['PhysicalSummedMinBase','ColdSummedMinBase','FireSummedMinBase','LightningSummedMinBase'])near('combined restored '+key,combinedRestored[key],combinedOff[key]);
      near('combined restored gain rate',await gainRate('Fire','Lightning'),combinedOffRate);
      console.log(name+': combined conversion and conditional gain OFF/ON/OFF '+JSON.stringify({off:combinedOff.LightningSummedMinBase,on:combinedOn.LightningSummedMinBase,restored:combinedRestored.LightningSummedMinBase,cold:combinedOn.ColdSummedMinBase}));
      // Pinned native CalcOffence.lua / CalcTools.lua / Item.lua regression matrix.
      // Synthetic modifiers deliberately isolate each arithmetic rule, not legal rolls.
      const spellFixture=(mods='',inputs='')=>itemXml([],[], '<Config activeConfigSet="1"><ConfigSet id="1">'+inputs+'<CustomModifierBlock enabled="true">'+mods+'</CustomModifierBlock></ConfigSet></Config>');
      const scaledSpell=async(mods='',inputs='')=>loadRegression(spellFixture('Adds 34 to 34 Fire Damage to Spells'+(mods?'\n'+mods:''),inputs));
      const spellBase=await scaledSpell();
      near('fixed spell minimum before scaling',spellBase.FireSummedMinBase,100);
      // Fireball fixture has no variable damage multipliers. A 100-point base
      // makes the existing integer-percent INC bucket directly observable.
      const baseHit=spellBase.FireStoredHitMin;
      assert(Number.isFinite(baseHit)&&baseHit>0,name+': missing spell hit baseline');
      const addSpell=await scaledSpell('50% increased Fire Damage\n30% increased Spell Damage\n10% reduced Damage');
      near('global additive INC minus RED',addSpell.FireStoredHitMin,baseHit+70);
      const multSpell=await scaledSpell('50% increased Fire Damage\n30% increased Spell Damage\n10% reduced Damage\n20% more Fire Damage\n40% more Spell Damage\n10% less Damage');
      near('independent MORE/LESS with final rounding',multSpell.FireStoredHitMin,Math.round((baseHit+70)*1.2*1.4*.9));
      near('scaling does not change summed base',multSpell.FireSummedMinBase,100);
      const attackOnly=await scaledSpell('100% increased Attack Damage\n100% increased Damage with Bows\n100% increased Melee Damage');
      near('attack, bow and melee excluded from spell',attackOnly.FireStoredHitMin,baseHit);
      const projectileSpell=await scaledSpell('100% increased Projectile Damage');
      near('projectile applies to Fireball spell',projectileSpell.FireStoredHitMin,baseHit+100);
      // 120% requested conversion is normalized and each final destination
      // is rounded to 33% (native TestOffence_spec.lua), leaving 1%.
      const normalizedWand=wand.replace('Adds 2 to 2','Adds 100 to 100');
      const normalized=await loadRegression(itemXml([[1,normalizedWand]],[['Weapon 1',1]],customMods('40% of Physical Damage Converted to Lightning Damage\n40% of Physical Damage Converted to Cold Damage\n40% of Physical Damage Converted to Fire Damage')));
      near('normalized physical remainder',normalized.PhysicalSummedMinBase,1);
      near('normalized cold destination',normalized.ColdSummedMinBase,33);
      near('normalized lightning destination',normalized.LightningSummedMinBase,33);
      near('normalized fire destination',normalized.FireSummedMinBase,normalized.FireMinBase+33);
      const convertedSourceScale=await loadRegression(itemXml([[1,wand]],[['Weapon 1',1]],customMods('25% of Physical Damage Converted to Cold Damage\n1000% increased Physical Damage')));
      near('converted destination excludes old type scaling',convertedSourceScale.ColdStoredHitMin,converted.ColdStoredHitMin);
      // Local weapon mods are consumed by Item.lua before the skill is built.
      // Crude Bow base 6-9 physical, 1.2 APS, 5% base crit; Lightning Arrow L1 80%.
      const bow='Rarity: RARE\nScope Test\nCrude Bow\nQuality: +0%\nImplicits: 0';
      const localBow=bow+'\n100% increased Physical Damage\n20% increased Attack Speed\n100% increased Critical Hit Chance';
      const bowSkill=xml=>xml.replace(/<Gem nameSpec="Fireball" level="10"/,'<Gem nameSpec="Lightning Arrow" level="1"');
      const bowBuild=(raw,mods='')=>itemXml([[1,raw]],[['Weapon 1',1]],mods?customMods(mods):'');
      const bowBase=await loadRegression(bowSkill(bowBuild(bow)));
      const bowLocal=await loadRegression(bowSkill(bowBuild(localBow)));
      const attackStat=(stats,key)=>stats['MainHand.'+key]??stats[key];
      near('bow original physical base',attackStat(bowBase,'PhysicalMinBase'),6*.8);
      near('local bow physical base',attackStat(bowLocal,'PhysicalMinBase'),12*.8);
      const bowGlobal=await loadRegression(bowSkill(bowBuild(bow,'100% increased Physical Damage')));
      near('global physical modifier is not weapon base',attackStat(bowGlobal,'PhysicalMinBase'),attackStat(bowBase,'PhysicalMinBase'));
      near('local bow crit chance',attackStat(bowLocal,'PreEffectiveCritChance'),2*attackStat(bowBase,'PreEffectiveCritChance'));
      assert(bowLocal.Speed>bowBase.Speed,name+': local bow attack speed not applied');
      const spellWithBow=await loadRegression(bowBuild(bow));
      const spellWithLocalBow=await loadRegression(bowBuild(localBow));
      for(const key of ['FireStoredHitMin','CritChance','Speed'])near('local weapon excluded from spell '+key,spellWithLocalBow[key],spellWithBow[key]);
      const spellBowAttack=await loadRegression(bowBuild(bow,'100% increased Damage with Bows'));
      near('with bows excludes spell',spellBowAttack.FireStoredHitMin,spellWithBow.FireStoredHitMin);
      const spellBowEquipped=await loadRegression(bowBuild(bow,'100% increased Damage while wielding a Bow'));
      near('while wielding bow includes spell',spellBowEquipped.FireStoredHitMin,spellWithBow.FireStoredHitMin+spellWithBow.FireSummedMinBase);
      // Crit and enemy resistance: compare pre-mitigation and effective outputs.
      const crit=await scaledSpell('100% increased Critical Hit Chance\n+50% to Critical Damage Bonus');
      near('global crit chance',crit.PreEffectiveCritChance,Math.min(100,2*spellBase.PreEffectiveCritChance));
      near('critical damage bonus',crit.CritMultiplier,spellBase.CritMultiplier+.5);
      near('critical expectation',crit.CritEffect,1+(crit.CritChance/100)*(crit.CritMultiplier-1));
      // ConfigOptions.lua: base exposure is 20%; Boss, Pinnacle and Uber
      // have 50% less exposure effect, and Uber additionally takes 70% less
      // damage. CalcPerform.lua floors each scaled exposure before applying
      // the strongest source. Explicit enemy types avoid hidden defaults.
      const enemyRes='<Input name="enemyFireResist" number="40"/>';
      const exposureMod='100% chance to inflict Fire Exposure on Hit';
      const penetrationMod='Penetrates 10% Fire Resistance';
      const enemyType=type=>'<Input name="enemyIsBoss" string="'+type+'"/>';
      const exposureInput=checked=>'<Input name="conditionEnemyFireExposure" boolean="'+checked+'"/>';
      const exposureResults=[];
      for(const [type,exposureEffect,damageTakenMore] of [['None',1,1],['Boss',.5,1],['Pinnacle',.5,1],['Uber',.5,.3]]){
        const inputs=enemyRes+enemyType(type);
        const expected=(exposure,penetration)=>(1-(40-exposure-penetration)/100)*damageTakenMore;
        const resisted=await scaledSpell('',inputs);
        near(type+' resistance only',resisted.FireEffMult,expected(0,0));
        const penetrated=await scaledSpell(penetrationMod,inputs);
        near(type+' penetration only',penetrated.FireEffMult,expected(0,10));
        const exposedOnly=await scaledSpell(exposureMod,inputs+exposureInput(true));
        const exposure=Math.floor(20*exposureEffect);
        near(type+' exposure only',exposedOnly.FireEffMult,expected(exposure,0));
        const exposed=await scaledSpell(exposureMod+'\n'+penetrationMod,inputs+exposureInput(true));
        near(type+' exposure and penetration',exposed.FireEffMult,expected(exposure,10));
        const inactive=await scaledSpell(exposureMod+'\n'+penetrationMod,inputs+exposureInput(false));
        near(type+' exposure disabled',inactive.FireEffMult,expected(0,10));
        for(const result of [penetrated,exposedOnly,exposed,inactive]){
          near(type+' pre-mitigation damage unchanged',result.FireStoredHitMin,resisted.FireStoredHitMin);
        }
        exposureResults.push({type,exposure,resisted:resisted.FireEffMult,penetrated:penetrated.FireEffMult,exposedOnly:exposedOnly.FireEffMult,combined:exposed.FireEffMult,disabled:inactive.FireEffMult});
      }
      console.log(name+': enemy exposure matrix passed '+JSON.stringify(exposureResults));
      // CalcOffence.lua: penetration stops at the default zero resistance
      // floor, but existing negative resistance is not raised to that floor.
      const resistanceCases=[];
      for(const [resistance,pen,expected] of [[40,60,1],[0,10,1],[-20,0,1.2],[-20,10,1.2]]){
        const result=await scaledSpell(pen?'Penetrates '+pen+'% Fire Resistance':'',enemyType('None')+'<Input name="enemyFireResist" number="'+resistance+'"/>');
        near('penetration floor '+resistance+'/'+pen,result.FireEffMult,expected);
        resistanceCases.push({resistance,pen,mult:result.FireEffMult});
      }
      // CalcPerform.lua: exposure is floored after additive effect scaling
      // and the enemy's multiplicative exposure reduction.
      const exposureScaling=[];
      for(const [type,enemyMultiplier] of [['None',1],['Pinnacle',.5]]){
        const result=await scaledSpell(exposureMod+'\n25% increased Fire Exposure Effect\n10% reduced Fire Exposure Effect\n'+penetrationMod,enemyRes+enemyType(type)+exposureInput(true));
        const magnitude=Math.floor(20*(1+.25-.1)*enemyMultiplier);
        near(type+' scaled exposure and penetration',result.FireEffMult,1-(40-magnitude-10)/100);
        exposureScaling.push({type,magnitude,mult:result.FireEffMult});
      }
      console.log(name+': penetration floor and exposure scaling passed '+JSON.stringify({resistanceCases,exposureScaling}));
      // EHP is not one universal life/(1-resist) equation. Compare the same
      // native defensive configuration before/after changing only resistance.
      const defenceBase=await loadRegression(spellFixture('+100 to maximum Life'));
      const defenceRes=await loadRegression(spellFixture('+100 to maximum Life\n+25% to Fire Resistance'));
      assert(defenceRes.FireMaximumHitTaken>defenceBase.FireMaximumHitTaken,name+': fire max hit did not improve');
      near('fire resistance does not alter physical max hit',defenceRes.PhysicalMaximumHitTaken,defenceBase.PhysicalMaximumHitTaken);
      near('fire resistance does not alter life',defenceRes.Life,defenceBase.Life);
      assert(Number.isFinite(defenceRes.TotalEHP)&&defenceRes.TotalEHP>=defenceBase.TotalEHP,name+': EHP regression');
      // For the restricted no-armour, no-shift fixture only, independently
      // reverse the single-hit fire mitigation chain from CalcDefence.lua.
      for(const [label,stats] of [['base',defenceBase],['resistance',defenceRes]]){
        near(label+' no fire armour',stats.FireEffectiveAppliedArmour,0);
        const dr=stats.FireResistTakenHitMulti*(1-stats.FireDamageReduction/100);
        const taken=stats.FireAfterReductionTakenHitMulti*(1-stats.VaalArcticArmourMitigation);
        const expected=Math.round(Math.max(stats.FireTotalHitPool/dr-stats.FiretakenFlat,0)/taken/stats.FireEnemyDamageMult);
        near(label+' exact fire maximum hit',stats.FireMaximumHitTaken,expected);
      }
      console.log(name+': formula matrix passed '+JSON.stringify({baseHit,add: addSpell.FireStoredHitMin,mult:multSpell.FireStoredHitMin,bowBase:attackStat(bowBase,'PhysicalMinBase'),bowLocal:attackStat(bowLocal,'PhysicalMinBase'),crit:crit.CritChance,exposureResults,maxHit:[defenceBase.FireMaximumHitTaken,defenceRes.FireMaximumHitTaken],ehp:[defenceBase.TotalEHP,defenceRes.TotalEHP]}));
      // Run independent source-backed defensive/DPS groups in one batch.
      // Collect errors by group; never convert a failure into a successful build.
      const auditCase=async(label,run)=>{
        try{
          const details=await run();
          console.log(name+': formula audit PASS '+label+' '+JSON.stringify(details??{}));
        }catch(error){
          matrixFailures.push(new Error(label+': '+error.message,{cause:error}));
          console.error(name+': formula audit FAIL '+label+' '+(error.stack||error.message));
        }
      };
      const defensiveInputs=enemyType('None')+'<Input name="enemyCritChance" number="0"/>';
      const defensiveFixture=(mods,inputs='')=>loadRegression(spellFixture(mods,defensiveInputs+inputs));
      const damageTypes=['Physical','Fire','Cold','Lightning','Chaos'];
      const roundNative=n=>Math.floor(n+.5);
      // CalcOffence.lua: average hit already includes critical expectation;
      // accuracy is applied exactly once before hit rate and quantity scaling.
      await auditCase('final DPS and critical expectation',async()=>{
        for(const stats of [spellBase,addSpell,multSpell,crit,projectileSpell]){
          near('average damage',stats.AverageDamage,stats.AverageHit*stats.HitChance/100);
          near('total hit DPS',stats.TotalDPS,stats.AverageDamage*(stats.HitSpeed??stats.Speed)*stats.DpsMultiplier*Math.max(stats.QuantityMultiplier??1,1));
          near('crit expectation',stats.CritEffect,1+stats.CritChance/100*(stats.CritMultiplier-1));
        }
        return {dps:multSpell.TotalDPS,averageHit:multSpell.AverageHit,hitChance:multSpell.HitChance};
      });
      // Data.lua ArmourRatio=10; CalcDefence.lua rounds the armour-derived
      // reduction before applying flat PDR, cap and overwhelm.
      for(const raw of [100,500,1000]){
        await auditCase('armour nonlinear raw '+raw,async()=>{
          const stats=await defensiveFixture('+10000 to Armour','<Input name="enemyPhysicalDamage" number="'+raw+'"/>');
          near('armour base',stats.Armour,10000);
          near('effective physical armour',stats.PhysicalEffectiveAppliedArmour,10000);
          const damage=stats.PhysicalTakenDamage;
          assert(damage>0&&Number.isFinite(damage),'missing incoming physical damage');
          const cap=stats.PhysicalDamageReductionMax;
          const fromArmour=Math.min(cap,roundNative(100*10000/(10000+10*damage)));
          const flat=stats.BasePhysicalDamageReductionWhenHit??stats.BasePhysicalDamageReduction??0;
          const expected=Math.max(0,Math.min(cap,Math.min(cap,fromArmour+flat)-(stats.PhysicalEnemyOverwhelm??0)));
          near('armour DR',stats.PhysicalDamageReduction,expected);
          return {raw:damage,armour:stats.Armour,reduction:expected};
        });
      }
      // The no-shift fixture isolates the same mitigation layers for all types.
      await auditCase('defensive INC/RED and MORE/LESS',async()=>{
        const base=await defensiveFixture('+100 to maximum Life');
        const changed=await defensiveFixture('+100 to maximum Life\n20% increased Damage Taken\n50% reduced Damage Taken\n20% less Damage Taken\n25% less Damage Taken');
        const ratio=(1+.2-.5)*.8*.75;
        for(const type of damageTypes){
          const key=type+'AfterReductionTakenHitMulti';
          near(type+' damage taken multiplier',changed[key],base[key]*ratio);
        }
        return {ratio,fire:changed.FireAfterReductionTakenHitMulti};
      });
      // Native TestDefence_spec.lua: redirection moves only INC/RED, not MORE.
      await auditCase('Runic Ward redirection INC vs MORE',async()=>{
        const inc=await defensiveFixture('+100 to maximum Runic Ward\n100% increased maximum Runic Ward\n100% increased maximum Energy Shield\nIncreases and Reductions to maximum Energy Shield instead apply to Ward');
        near('redirected Ward INC',inc.Ward,300);
        const more=await defensiveFixture('+100 to maximum Runic Ward\n100% more maximum Energy Shield\nIncreases and Reductions to maximum Energy Shield instead apply to Ward');
        near('ES MORE not redirected to Ward',more.Ward,100);
        return {inc:inc.Ward,more:more.Ward};
      });
      await auditCase('Runic Ward hit pool and bypass',async()=>{
        const base=await defensiveFixture('');
        const ward=await defensiveFixture('+100 to maximum Runic Ward');
        const bypass=await defensiveFixture('+100 to maximum Runic Ward\nAll damage taken bypasses Runic Ward');
        near('ward base',ward.Ward,100);
        near('bypassed ward still exists',bypass.Ward,100);
        for(const type of damageTypes){
          near(type+' ward hit pool',ward[type+'TotalHitPool'],base[type+'TotalHitPool']+100);
          near(type+' bypassed ward hit pool',bypass[type+'TotalHitPool'],base[type+'TotalHitPool']);
          near(type+' ward general pool',ward[type+'TotalPool'],base[type+'TotalPool']+100);
          near(type+' bypassed ward general pool',bypass[type+'TotalPool'],base[type+'TotalPool']);
        }
        return {fire:[base.FireTotalHitPool,ward.FireTotalHitPool,bypass.FireTotalHitPool]};
      });
      // No other defensive resources. Chaos has a 2x ES consumption factor
      // by default, not an unconditional bypass as in PoE1.
      for(const bypass of [0,50,100]){
        await auditCase('ES bypass '+bypass,async()=>{
          const stats=await defensiveFixture('+300 to Energy Shield'+(bypass===100?'\nAll damage taken bypasses Energy Shield':bypass?'\n'+bypass+'% of damage taken bypasses Energy Shield':''));
          assert(stats.EnergyShieldRecoveryCap>0,'ES fixture did not grant shield');
          for(const type of damageTypes){
            const life=stats[type+'MoMHitPool'];
            const shield=stats.EnergyShieldRecoveryCap/(type==='Chaos'?2:1);
            const f=bypass/100;
            near(type+' bypass percent',stats[type+'EnergyShieldBypass'],bypass);
            const expected=f===1?life:f===0?life+shield:life+Math.min(shield,life*(1-f)/f);
            near(type+' hit pool with bypass',stats[type+'TotalHitPool'],expected);
          }
          return {es:stats.EnergyShieldRecoveryCap,fire:stats.FireTotalHitPool,chaos:stats.ChaosTotalHitPool};
        });
      }
      // Native shared MoM formula: only available unreserved mana can absorb
      // damage, and life may be exhausted before the entire mana pool is used.
      for(const percent of [25,50,100]){
        await auditCase('MoM allocation '+percent,async()=>{
          const mod=percent===100?'All damage is taken from Mana before Life':percent+'% of Damage is taken from Mana before Life';
          const stats=await defensiveFixture('+300 to maximum Mana\n'+mod);
          near('shared MoM percent',stats.sharedMindOverMatter,percent);
          const life=stats.LifeHitPool,mana=Math.max(stats.ManaUnreserved,0),f=percent/100;
          assert(life>0&&mana>0,'invalid life or mana pool');
          const expected=f===1?life+mana:life+Math.min(mana,life*f/(1-f));
          near('shared MoM hit pool',stats.sharedMoMHitPool,expected);
          for(const type of damageTypes)near(type+' MoM hit pool',stats[type+'MoMHitPool'],expected);
          return {life,mana,percent,pool:expected};
        });
      }
      // The pinned native CALCS breakdown uses the same infinity sentinel
      // in the damage-specific 100% MoM path as in the shared path.
      await auditCase('damage-specific MoM allocation 100',async()=>{
        const stats=await defensiveFixture('+300 to maximum Mana\n100% of Lightning Damage is taken from Mana before Life');
        near('no shared MoM',stats.sharedMindOverMatter,0);
        near('lightning MoM percent',stats.LightningMindOverMatter,100);
        const life=stats.LifeHitPool,mana=Math.max(stats.ManaUnreserved,0);
        near('lightning MoM pool',stats.LightningMoMHitPool,life+mana);
        for(const type of ['Physical','Fire','Cold','Chaos'])near(type+' unaffected MoM pool',stats[type+'MoMHitPool'],life);
        return {life,mana,lightning:stats.LightningMoMHitPool,fire:stats.FireMoMHitPool};
      });
      // CalcDefence.lua resource conversion puts flat ES in ExtraMana
      // BEFORE the destination mana INC/MORE bucket. The fixture already
      // scales 100 flat mana to 105; assert an independent direct-mana control
      // and the exact observed fixture delta, not an unscaled 100 assumption.
      await auditCase('EB converts flat ES and combines with MoM',async()=>{
        const baseMods='All damage is taken from Mana before Life\nConverts all Energy Shield to Mana';
        const before=await defensiveFixture(baseMods);
        const direct=await defensiveFixture(baseMods+'\n+100 to maximum Mana');
        const converted=await defensiveFixture(baseMods+'\n+100 to Energy Shield');
        const sourceScaled=await defensiveFixture(baseMods+'\n+100 to Energy Shield\n100% increased maximum Energy Shield');
        const expectedDelta=105;
        near('direct flat mana destination scaling',direct.Mana-before.Mana,expectedDelta);
        for(const [label,stats] of [['before',before],['direct',direct],['converted',converted],['source scaled',sourceScaled]]){
          near(label+' converted ES is zero',stats.EnergyShield,0);
          near(label+' shared MoM pool',stats.sharedMoMHitPool,stats.LifeHitPool+Math.max(stats.ManaUnreserved,0));
          for(const type of damageTypes)near(label+' '+type+' MoM pool',stats[type+'MoMHitPool'],stats.sharedMoMHitPool);
        }
        near('converted flat ES increases mana',converted.Mana-before.Mana,expectedDelta);
        near('conversion equivalent to direct flat mana',converted.Mana,direct.Mana);
        near('source ES INC does not scale converted mana',sourceScaled.Mana,converted.Mana);
        near('converted available mana increases MoM pool',converted.sharedMoMHitPool-before.sharedMoMHitPool,expectedDelta);
        near('direct and converted MoM pools match',converted.sharedMoMHitPool,direct.sharedMoMHitPool);
        return {mana:[before.Mana,direct.Mana,converted.Mana,sourceScaled.Mana],delta:expectedDelta,pool:[before.sharedMoMHitPool,converted.sharedMoMHitPool]};
      });
      // The same conversion is scaled by explicit destination MORE as well.
      // Compare independent baselines under the identical mana modifier.
      await auditCase('EB destination mana MORE scaling',async()=>{
        const mods='All damage is taken from Mana before Life\nConverts all Energy Shield to Mana\n100% more maximum Mana';
        const base=await defensiveFixture(mods);
        const direct=await defensiveFixture(mods+'\n+100 to maximum Mana');
        const converted=await defensiveFixture(mods+'\n+100 to Energy Shield');
        const expectedDelta=105*2;
        near('direct flat mana with MORE',direct.Mana-base.Mana,expectedDelta);
        near('converted flat ES with destination MORE',converted.Mana-base.Mana,expectedDelta);
        near('converted ES is zero',converted.EnergyShield,0);
        near('converted mana available to MoM',converted.sharedMoMHitPool-base.sharedMoMHitPool,expectedDelta);
        near('direct and converted MoM pools with MORE',direct.sharedMoMHitPool,converted.sharedMoMHitPool);
        return {mana:[base.Mana,direct.Mana,converted.Mana],delta:expectedDelta,pool:[base.sharedMoMHitPool,converted.sharedMoMHitPool]};
      });
      // A full one-way shift avoids the upstream approximate mixed-pool solver.
      // The target resistance is used, not the original damage type.
      await auditCase('100% fire damage taken as lightning',async()=>{
        const mods='+100 to maximum Life\n+60% to Lightning Resistance';
        const base=await defensiveFixture(mods);
        const shifted=await defensiveFixture(mods+'\n100% of Fire Damage taken as Lightning');
        near('fire maximum hit uses lightning destination',shifted.FireMaximumHitTaken,shifted.LightningMaximumHitTaken);
        near('unrelated cold maximum hit',shifted.ColdMaximumHitTaken,base.ColdMaximumHitTaken);
        assert(shifted.FireMaximumHitTaken>base.FireMaximumHitTaken,'full incoming damage shift did not improve maximum hit');
        return {before:base.FireMaximumHitTaken,after:shifted.FireMaximumHitTaken,lightning:shifted.LightningMaximumHitTaken};
      });
      // Local attack speed scales the weapon base rate, not the spell rate.
      await auditCase('exact local attack speed',async()=>{
        near('local attack speed ratio',bowLocal.Speed,bowBase.Speed*1.2);
        near('local attack speed not cast speed',spellWithLocalBow.Speed,spellWithBow.Speed);
        return {attack:[bowBase.Speed,bowLocal.Speed],cast:[spellWithBow.Speed,spellWithLocalBow.Speed]};
      });
      // act_int.lua: Elemental Weakness L21 applies -60 elemental resistance
      // without the low-level curse target cap. CalcPerform.lua scales curses
      // by CurseEffect and by the enemy's CurseEffectOnSelf MORE modifier.
      await auditCase('curse magnitude, boss reduction and conditional removal',async()=>{
        const results=[];
        for(const [type,bossScale,takenScale] of [['None',1,1],['Boss',.5,1],['Pinnacle',.5,1],['Uber',.5,.3]]){
          const inputs=enemyRes+enemyType(type);
          const baseline=await scaledSpell('',inputs);
          const curseXml=(mods,enabled)=>spellFixture(mods,inputs).replace('</SkillSet>',group(gem('Elemental Weakness',21),1).replace('enabled="true"','enabled="'+enabled+'"')+'</SkillSet>');
          const active=await loadRegression(curseXml('',true));
          const scaled=await loadRegression(curseXml('50% increased Effect of your Curses',true));
          const disabled=await loadRegression(curseXml('50% increased Effect of your Curses',false));
          near(type+' baseline resistance',baseline.FireEffMult,.6*takenScale);
          near(type+' curse magnitude',active.FireEffMult,(1-(40-60*bossScale)/100)*takenScale);
          near(type+' scaled curse magnitude',scaled.FireEffMult,(1-(40-90*bossScale)/100)*takenScale);
          near(type+' disabled curse',disabled.FireEffMult,baseline.FireEffMult);
          near(type+' curse does not change base damage',active.FireStoredHitMin,disabled.FireStoredHitMin);
          results.push({type,base:baseline.FireEffMult,curse:active.FireEffMult,scaled:scaled.FireEffMult,disabled:disabled.FireEffMult});
        }
        return results;
      });
      // CalcSetup.lua uses separate weapon slot contexts. Equal Fireball
      // groups isolate the equipped wand modifier from every other variable.
      await auditCase('weapon set global modifier isolation and round trip',async()=>{
        const plain='Rarity: RARE\nWeapon Set Control\nAttuned Wand\nImplicits: 0';
        const bonus=plain+'\n100% increased Spell Damage';
        const xml=itemXml([[1,plain],[2,bonus]],[['Weapon 1',1],['Weapon 1 Swap',2]])
          .replace(/<Skill enabled="true"[\s\S]*?<\/Skill>/,
            group(gem('Fireball',10),1).replace('<Skill ','<Skill set1="true" set2="false" ')+
            group(gem('Fireball',10),1).replace('<Skill ','<Skill set1="false" set2="true" '));
        const first=await loadRegression(xml);
        const second=await loadRegression(xml.replace('mainSocketGroup="1"','mainSocketGroup="2"'));
        near('weapon set 2 spell damage',second.FireStoredHitMin,first.FireStoredHitMin+first.FireSummedMinBase);
        near('weapon set base damage unchanged',second.FireSummedMinBase,first.FireSummedMinBase);
        const saved=await page.locator('#xml').inputValue();
        const reopened=await loadRegression(saved);
        near('weapon set XML persisted',reopened.FireStoredHitMin,second.FireStoredHitMin);
        const restored=await loadRegression(xml);
        near('weapon set 1 restored',restored.FireStoredHitMin,first.FireStoredHitMin);
        return {first:first.FireStoredHitMin,second:second.FireStoredHitMin,restored:restored.FireStoredHitMin};
      });
      // At 50% bypass, an oversized ES pool cannot all be consumed before
      // life runs out. The previous 300 ES fixture did not reach this branch.
      await auditCase('oversized ES with partial bypass',async()=>{
        const stats=await defensiveFixture('+3000 to Energy Shield\n50% of Damage taken bypasses Energy Shield');
        const life=stats.FireMoMHitPool;
        assert(stats.EnergyShieldRecoveryCap>2*life,'fixture must have surplus ES even against chaos');
        near('fire bypass',stats.FireEnergyShieldBypass,50);
        near('chaos bypass',stats.ChaosEnergyShieldBypass,50);
        near('fire pool limited by life',stats.FireTotalHitPool,2*life);
        near('chaos pool limited by life',stats.ChaosTotalHitPool,2*stats.ChaosMoMHitPool);
        return {life,es:stats.EnergyShieldRecoveryCap,fire:stats.FireTotalHitPool,chaos:stats.ChaosTotalHitPool};
      });
      // For identical life pools with no armour, the exact mixed-hit
      // reference is the weighted sum of the two independently measured
      // mitigation coefficients. Upstream uses an approximate inverse solver;
      // the bounded 10% tolerance follows TestDefence_spec.lua mixed hit tests.
      await auditCase('50% fire damage taken as lightning',async()=>{
        const mods='+100 to maximum Life\n+60% to Lightning Resistance';
        const base=await defensiveFixture(mods);
        const mixed=await defensiveFixture(mods+'\n50% of Fire Damage taken as Lightning');
        near('common life pool',base.FireTotalHitPool,base.LightningTotalHitPool);
        near('no fire armour',base.FireEffectiveAppliedArmour,0);
        near('no lightning armour',base.LightningEffectiveAppliedArmour,0);
        const expected=1/(.5/base.FireMaximumHitTaken+.5/base.LightningMaximumHitTaken);
        assert(Math.abs(mixed.FireMaximumHitTaken-expected)<=expected*.10,'mixed max hit expected within 10% of '+expected+' got '+mixed.FireMaximumHitTaken);
        assert(mixed.FireMaximumHitTaken>base.FireMaximumHitTaken&&mixed.FireMaximumHitTaken<base.LightningMaximumHitTaken,'mixed hit outside endpoint bounds');
        return {fire:base.FireMaximumHitTaken,lightning:base.LightningMaximumHitTaken,expected,actual:mixed.FireMaximumHitTaken};
      });
      // CalcSetup.lua creates a conditional ShockBase (20 in the pinned
      // game constants). CalcPerform.lua scales that base, chooses the
      // strongest source versus configured ShockVal, then caps and floors.
      // A configured magnitude is already the applied magnitude: do not
      // multiply that value by the player's shock magnitude modifiers again.
      const shockCases=[
        {label:'disabled',enabled:false,magnitude:30},
        {label:'zero input',enabled:true,magnitude:0},
        {label:'below base',enabled:true,magnitude:10},
        {label:'base boundary',enabled:true,magnitude:20},
        {label:'above base',enabled:true,magnitude:30},
        {label:'default cap',enabled:true,magnitude:100},
        {label:'above default cap',enabled:true,magnitude:150},
        {label:'scaled base wins',enabled:true,magnitude:10,inc:50},
        {label:'configured source wins',enabled:true,magnitude:40,inc:50},
        {label:'custom cap',enabled:true,magnitude:90,cap:40},
        {label:'scaled base capped',enabled:true,magnitude:10,inc:200,cap:40},
        {label:'disabled restored',enabled:false,magnitude:90,inc:50}
      ];
      for(const {label,enabled,magnitude,inc=0,cap=100} of shockCases){
        await auditCase('configured shock '+label,async()=>{
          const inputs=enemyRes+enemyType('None')+'<Input name="conditionEnemyShocked" boolean="'+enabled+'"/><Input name="conditionShockEffect" number="'+magnitude+'"/>';
          const mods=[inc?inc+'% increased Magnitude of Shock':'',cap!==100?'Maximum effect of Shock is '+cap+'% increased Damage Taken':''].filter(Boolean).join('\n');
          const stats=await scaledSpell(mods,inputs);
          const expected=enabled?Math.floor(Math.min(Math.max(20*(1+inc/100),magnitude),cap)):0;
          near('configured shock current magnitude',stats.CurrentShock??0,expected);
          near('configured shock damage taken',stats.FireEffMult,.6*(1+expected/100));
          near('shock leaves pre-mitigation damage unchanged',stats.FireStoredHitMin,spellBase.FireStoredHitMin);
          return {enabled,magnitude,inc,cap,current:stats.CurrentShock??0,mult:stats.FireEffMult};
        });
      }
      // ActorCondition tags must evaluate the enemy, not the player's state.
      // Toggle chilled/frozen independently; both INC modifiers share a bucket.
      await auditCase('chilled and frozen enemy condition matrix',async()=>{
        const mods='50% increased Damage against Chilled Enemies\n30% increased Damage against Frozen Enemies';
        const results=[];
        for(const [chilled,frozen] of [[false,false],[true,false],[false,true],[true,true],[false,false]]){
          const inputs='<Input name="conditionEnemyChilled" boolean="'+chilled+'"/><Input name="conditionEnemyFrozen" boolean="'+frozen+'"/>';
          const stats=await scaledSpell(mods,inputs);
          near('conditional damage INC',stats.FireStoredHitMin,baseHit+(chilled?50:0)+(frozen?30:0));
          results.push({chilled,frozen,hit:stats.FireStoredHitMin});
        }
        return results;
      });
      // Crit probability is evaluated before the expected extra damage.
      // Lucky uses two independent rolls, and NeverCrit overrides the chance.
      await auditCase('lucky crit, chance cap and attack-only crit prevention',async()=>{
        const base=await scaledSpell('');
        const lucky=await scaledSpell('Your Critical Hit Chance is Lucky');
        near('lucky effective crit',lucky.CritChance,100*(1-(1-base.CritChance/100)**2));
        near('lucky does not change pre-effective crit',lucky.PreEffectiveCritChance,base.PreEffectiveCritChance);
        const capped=await scaledSpell('10000% increased Critical Hit Chance');
        near('crit chance cap',capped.PreEffectiveCritChance,100);
        const none=await scaledSpell('Never deal Critical Hits');
        near('never crit chance',none.CritChance,0);
        const attackOnly=await scaledSpell('Never deal Critical Hits with Attacks');
        near('attack-only restriction not applied to spell',attackOnly.CritChance,base.CritChance);
        const noBonus=await scaledSpell('You have no Critical Damage Bonus');
        near('no crit damage bonus',noBonus.CritMultiplier,1);
        near('no crit bonus expectation',noBonus.CritEffect,1);
        near('no crit bonus retains chance',noBonus.CritChance,base.CritChance);
        return {base:base.CritChance,lucky:lucky.CritChance,capped:capped.CritChance,never:none.CritChance,noBonus:noBonus.CritMultiplier};
      });
      // Use the already proven native CoA/Frostbolt source fixture, changing
      // freeze duration only. Buildup and hit rate must remain independent.
      await auditCase('freeze duration vs buildup independence',async()=>{
        await loadRegression(freezeFixture('300% increased Freeze Buildup'));
        const base=freezeInputs(await readSource());
        await loadRegression(freezeFixture('300% increased Freeze Buildup\n50% increased Freeze Duration\n20% reduced Freeze Duration'));
        const longer=freezeInputs(await readSource());
        near('freeze duration additive scaling',longer.duration,base.duration+4*.3);
        near('duration does not change buildup',longer.buildup,base.buildup);
        near('duration does not change hit rate',longer.rate,base.rate);
        await loadRegression(freezeFixture('700% increased Freeze Buildup'));
        const moreBuildup=freezeInputs(await readSource());
        near('buildup does not change duration',moreBuildup.duration,base.duration);
        near('buildup does not change hit rate',moreBuildup.rate,base.rate);
        assert(moreBuildup.buildup>base.buildup,'additional freeze buildup not applied');
        return {base,longer,moreBuildup};
      });
      // CalcOffence.lua: destination resistance mitigates ailments, but hit
      // penetration does not. AilmentMagnitude scales the source independently.
      const dotOf=(stats,type)=>stats['Total'+type+'DPS']??stats[type+'DPS']??0;
      const dotSum=stats=>Math.min(35791394,(stats.TotalDot??0)+dotOf(stats,'Poison')+(stats.CausticGroundDPS??0)+dotOf(stats,'Ignite')+(stats.BurningGroundDPS??0)+dotOf(stats,'Bleed')+(stats.CorruptingBloodDPS??0)+(stats.DecayDPS??0));
      const assertCombined=(stats,label)=>{
        near(label+' total DoT',stats.TotalDotDPS,dotSum(stats));
        near(label+' combined DPS',(stats.CombinedDPS),(stats.TotalDPS+(stats.ImpaleDPS??0)+stats.TotalDotDPS)*Math.max(1,stats.CullMultiplier??1)*(stats.ReservationDpsMultiplier??1));
      };
      await auditCase('Ignite magnitude, resistance and hit penetration',async()=>{
        const mods='Never deal Critical Hits\n100% chance to Ignite';
        const inputs=res=>enemyType('None')+'<Input name="enemyFireResist" number="'+res+'"/>';
        const base=await scaledSpell(mods,inputs(0));
        const resist=await scaledSpell(mods,inputs(40));
        const pen=await scaledSpell(mods+'\nPenetrates 20% Fire Resistance',inputs(40));
        const increased=await scaledSpell(mods+'\n100% increased Magnitude of Ignite',inputs(0));
        assert(dotOf(base,'Ignite')>0,'fixture must ignite');
        near('ignite resistance',dotOf(resist,'Ignite'),dotOf(base,'Ignite')*.6);
        near('penetration does not change ignite DPS',dotOf(pen,'Ignite'),dotOf(resist,'Ignite'));
        near('ignite magnitude scales DPS',dotOf(increased,'Ignite'),dotOf(base,'Ignite')*increased.IgniteMagnitudeEffect/base.IgniteMagnitudeEffect);
        assert(dotOf(increased,'Ignite')>dotOf(base,'Ignite'),'ignite magnitude modifier missing');
        assert(pen.FireEffMult>resist.FireEffMult,'hit penetration modifier missing');
        for(const [label,stats] of [['base',base],['resist',resist],['pen',pen],['magnitude',increased]])assertCombined(stats,label);
        return {base:dotOf(base,'Ignite'),resist:dotOf(resist,'Ignite'),pen:dotOf(pen,'Ignite'),magnitude:dotOf(increased,'Ignite')};
      });
      // Physical damage can contribute to poison and bleed; poison uses chaos
      // resistance, while bleed does not. Isolate using a fixed physical spell roll.
      for(const [type,chance,modifier] of [['Poison','100% chance to Poison on Hit','100% increased Magnitude of Poison'],['Bleed','100% chance to cause Bleeding on Hit','100% increased Magnitude of Bleeding']]){
        await auditCase(type+' source scope, magnitude and combined DPS',async()=>{
          const physWand=wand.replace('Adds 2 to 2','Adds 100 to 100');
          const dotFixture=(extra='',chaos=0)=>itemXml([[1,physWand]],[['Weapon 1',1]],'<Config activeConfigSet="1"><ConfigSet id="1">'+enemyType('None')+'<Input name="enemyChaosResist" number="'+chaos+'"/><CustomModifierBlock enabled="true">Never deal Critical Hits\n'+chance+'\n'+extra+'</CustomModifierBlock></ConfigSet></Config>');
          const base=await loadRegression(dotFixture());
          const magnitude=await loadRegression(dotFixture(modifier));
          const resisted=await loadRegression(dotFixture('',40));
          assert(dotOf(base,type)>0,type+' fixture did not inflict ailment');
          assert(magnitude[type+'MagnitudeEffect']>base[type+'MagnitudeEffect'],type+' magnitude modifier missing');
          near(type+' magnitude scaling',dotOf(magnitude,type),dotOf(base,type)*magnitude[type+'MagnitudeEffect']/base[type+'MagnitudeEffect']);
          near(type+' chaos resistance scope',dotOf(resisted,type),dotOf(base,type)*(type==='Poison'?.6:1));
          for(const [label,stats] of [['base',base],['magnitude',magnitude],['resisted',resisted]])assertCombined(stats,type+' '+label);
          return {base:dotOf(base,type),magnitude:dotOf(magnitude,type),resisted:dotOf(resisted,type)};
        });
      }
      // Native Full DPS selects only explicitly included groups and sums hit
      // DPS; disable ailments to isolate aggregation from strongest DoT rules.
      await auditCase('Full DPS included groups, selection and restore',async()=>{
        const noAilments='Never deal Critical Hits\nCannot inflict Elemental Ailments';
        const base=spellFixture(noAilments,enemyType('None'));
        const fireGroup=group(gem('Fireball',10),1);
        const sparkGroup=group(gem('Spark',10),1);
        const build=groups=>base.replace(/<Skill enabled="true"[\s\S]*?<\/Skill>/,groups);
        const fire=await loadRegression(build(fireGroup));
        const spark=await loadRegression(build(sparkGroup));
        const bothXml=build(fireGroup+sparkGroup);
        const both=await loadRegression(bothXml);
        const second=await loadRegression(bothXml.replace('mainSocketGroup="1"','mainSocketGroup="2"'));
        const excluded=await loadRegression(build(fireGroup+sparkGroup.replace('includeInFullDPS="true"','includeInFullDPS="false"')));
        const restored=await loadRegression(bothXml);
        assert(fire.FullDPS>0&&spark.FullDPS>0,'single skill Full DPS must be positive');
        near('fire single full DPS',fire.FullDPS,fire.TotalDPS);
        near('spark single full DPS',spark.FullDPS,spark.TotalDPS);
        near('sum of included skills',both.FullDPS,fire.FullDPS+spark.FullDPS);
        near('selected skill does not change Full DPS',second.FullDPS,both.FullDPS);
        near('excluded skill not counted',excluded.FullDPS,fire.FullDPS);
        near('restored full DPS',restored.FullDPS,both.FullDPS);
        return {fire:fire.FullDPS,spark:spark.FullDPS,both:both.FullDPS,excluded:excluded.FullDPS};
      });
      // Compare charge-bound modifiers to equivalent unconditional ones
      // rather than assuming charges have PoE1 inherent bonuses.
      for(const charge of ['Power','Frenzy','Endurance']){
        await auditCase(charge+' charge multiplier and configuration restore',async()=>{
          const mods='10% increased Damage per '+charge+' Charge';
          const inputs=(enabled,count)=>'<Input name="use'+charge+'Charges" boolean="'+enabled+'"/><Input name="override'+charge+'Charges" number="'+count+'"/>';
          const off=await scaledSpell(mods,inputs(false,2));
          const on=await scaledSpell(mods,inputs(true,2));
          const direct=await scaledSpell('20% increased Damage',inputs(true,2));
          const restored=await scaledSpell(mods,inputs(false,2));
          near(charge+' disabled count',off[charge+'Charges'],0);
          near(charge+' enabled count',on[charge+'Charges'],2);
          near(charge+' per-charge damage equals direct INC',on.FireStoredHitMin,direct.FireStoredHitMin);
          near(charge+' charge damage delta',on.FireStoredHitMin,off.FireStoredHitMin+20);
          near(charge+' restore',restored.FireStoredHitMin,off.FireStoredHitMin);
          return {off:off.FireStoredHitMin,on:on.FireStoredHitMin,count:on[charge+'Charges']};
        });
      }
      await auditCase('maximum charge threshold',async()=>{
        const mods='50% increased Damage while at maximum Power Charges';
        const off=await scaledSpell(mods,'<Input name="usePowerCharges" boolean="false"/>');
        const on=await scaledSpell(mods,'<Input name="usePowerCharges" boolean="true"/>');
        assert(on.PowerChargesMax>0,'missing maximum power charges');
        near('maximum charge count',on.PowerCharges,on.PowerChargesMax);
        near('maximum charge condition',on.FireStoredHitMin,off.FireStoredHitMin+50);
        return {max:on.PowerChargesMax,off:off.FireStoredHitMin,on:on.FireStoredHitMin};
      });
      // CalcOffence.lua rounds each reduction stage before dividing by cost
      // efficiency. Compare raw 35-mana level-10 Fireball fixture to exact
      // stage-by-stage expectations; the unchanged skill has no support cost.
      await auditCase('mana cost INC RED MORE LESS and efficiency',async()=>{
        const base=await loadRegression(spellFixture(''));
        assert(Number.isFinite(base.ManaCost)&&base.ManaCost>0,'missing baseline mana cost');
        const reduced=await loadRegression(spellFixture('20% increased Mana Cost\n50% reduced Mana Cost'));
        const less=await loadRegression(spellFixture('20% increased Mana Cost\n50% reduced Mana Cost\n20% less Mana Cost'));
        const efficient=await loadRegression(spellFixture('20% increased Mana Cost\n50% reduced Mana Cost\n20% less Mana Cost\n25% increased Mana Cost Efficiency'));
        const afterInc=Math.ceil(base.ManaCost*.7),afterLess=Math.ceil(afterInc*.8);
        near('mana additive cost reduction',reduced.ManaCost,afterInc);
        near('mana multiplicative cost reduction',less.ManaCost,afterLess);
        near('mana cost efficiency divisor',efficient.ManaCost,roundNative(afterLess/1.25));
        near('cost modifiers do not change hit damage',efficient.FireStoredHitMin,base.FireStoredHitMin);
        return {base:base.ManaCost,reduced:reduced.ManaCost,less:less.ManaCost,efficient:efficient.ManaCost};
      });
      // CoA has a fixed 100 Spirit reservation at quality zero. Use an
      // explicit available pool and verify the rounded efficiency divisor.
      await auditCase('Spirit reservation efficiency and disabled restoration',async()=>{
        const spiritFixture=(mods,enabled=true)=>coaXml.replace('</ConfigSet>','<CustomModifierBlock enabled="true">+200 to Spirit\n'+mods+'</CustomModifierBlock></ConfigSet>')
          .replace('mainSocketGroup="2"','mainSocketGroup="1"')
          .replace(group(gem('Cast on Elemental Ailment')+gem('Comet'),2),group(gem('Cast on Elemental Ailment')+gem('Comet'),2).replace('enabled="true"','enabled="'+enabled+'"'));
        const base=await loadRegression(spiritFixture(''));
        const efficient=await loadRegression(spiritFixture('25% increased Spirit Reservation Efficiency'));
        const disabled=await loadRegression(spiritFixture('25% increased Spirit Reservation Efficiency',false));
        near('CoA reserves base spirit',base.SpiritReserved,100);
        near('CoA reservation efficiency',efficient.SpiritReserved,80);
        near('disabled CoA reservation',disabled.SpiritReserved,0);
        for(const stats of [base,efficient,disabled])near('Spirit pool balance',stats.SpiritUnreserved,stats.Spirit-stats.SpiritReserved);
        return {total:base.Spirit,reservation:[base.SpiritReserved,efficient.SpiritReserved,disabled.SpiritReserved]};
      });
      // Upstream TestTriggers_spec.lua checks that combining a cold source
      // with gained lightning adds Shock energy to Freeze energy. Use the
      // existing source selection and actual native source rates.
      await auditCase('CoA combined Freeze and Shock source',async()=>{
        const base=await loadRegression(freezeFixture('300% increased Freeze Buildup'));
        const mixed=await loadRegression(freezeFixture('300% increased Freeze Buildup\nGain 100% of Damage as Extra Lightning Damage'));
        const source=await readSource();
        assert(source.ShockChance>0&&source.FreezeBuildupAvg>0,'mixed source must inflict both ailments');
        assert(mixed.EnergyPerSecond>base.EnergyPerSecond,'mixed ailment energy must exceed cold-only energy');
        near('mixed meta maximum energy unchanged',mixed.MaxEnergy,base.MaxEnergy);
        const restored=await loadRegression(freezeFixture('300% increased Freeze Buildup'));
        near('mixed source cache restored',restored.EnergyPerSecond,base.EnergyPerSecond);
        return {cold:base.EnergyPerSecond,mixed:mixed.EnergyPerSecond,restored:restored.EnergyPerSecond,shockChance:source.ShockChance};
      });
      console.log(name+': comprehensive formula audit '+JSON.stringify({failed:matrixFailures.length,errors:matrixFailures.map(e=>e.message)}));
      // Real 1.0 passive ID from the repository tree: Electric Amplification.
      await loadRegression(fixtureXml);
      const beforePassiveGain=await gainRate('Fire','Lightning');
      await page.locator('#node-id').fill('55708');await page.locator('#node-add').click();
      await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      assert((await page.locator('#node-list').textContent()).split(',').map(id=>id.trim()).includes('55708'),name+': Electric Amplification not allocated; nodes='+await page.locator('#node-list').textContent());
      assert(await gainRate('Fire','Lightning')>=beforePassiveGain+6-1e-9,name+': native Electric Amplification missing');
      console.log(name+': real passive Electric Amplification gain applied');
      await loadRegression(fixtureXml);
      await page.locator('#node-id').fill('40341');await page.locator('#node-add').click();
      await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      assert((await page.locator('#node-list').textContent()).split(',').map(id=>id.trim()).includes('40341'),name+': conditional movement passive not allocated; nodes='+await page.locator('#node-list').textContent());
      const passiveOn=await toggleKill(true),passiveOff=await toggleKill(false);
      assert(passiveOn.MovementSpeedMod>=passiveOff.MovementSpeedMod+.03-1e-9,name+': conditional passive movement bonus missing');
      const passiveAgain=await toggleKill(true);
      near('conditional passive repeat',passiveAgain.MovementSpeedMod,passiveOn.MovementSpeedMod);
      console.log(name+': real conditional passive OFF/ON verified '+JSON.stringify({off:passiveOff.MovementSpeedMod,on:passiveOn.MovementSpeedMod}));
      // Apply a real conditional passive and a synthetic conditional item
      // in the same build. Both must respond to the same native config flag.
      await loadRegression(conditionalXml);
      await page.locator('#node-id').fill('40341');await page.locator('#node-add').click();
      await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      assert((await page.locator('#node-list').textContent()).split(',').map(id=>id.trim()).includes('40341'),name+': combined conditional passive not allocated');
      const bothOff=await toggleKill(false);
      const bothOffGain=await gainRate('Fire','Lightning');
      const bothOn=await toggleKill(true);
      near('combined passive movement',bothOn.MovementSpeedMod,bothOff.MovementSpeedMod+(passiveOn.MovementSpeedMod-passiveOff.MovementSpeedMod));
      near('combined conditional item gain rate',await gainRate('Fire','Lightning'),bothOffGain+6);
      for(const bound of ['Min','Max']){
        const key=type=>type+'Summed'+bound+'Base';
        near('combined conditional gained lightning '+bound,bothOn[key('Lightning')],bothOff[key('Lightning')]+.06*['Fire','Cold','Lightning'].reduce((sum,type)=>sum+bothOff[key(type)],0));
      }
      const bothRestored=await toggleKill(false);
      for(const key of ['MovementSpeedMod','FireSummedMinBase','LightningSummedMinBase','LightningSummedMaxBase'])near('combined conditional restored '+key,bothRestored[key],bothOff[key]);
      near('combined conditional gain restored',await gainRate('Fire','Lightning'),bothOffGain);
      console.log(name+': combined real conditional passive and item passed '+JSON.stringify({movement:[bothOff.MovementSpeedMod,bothOn.MovementSpeedMod,bothRestored.MovementSpeedMod],lightning:[bothOff.LightningSummedMinBase,bothOn.LightningSummedMinBase,bothRestored.LightningSummedMinBase]}));
      await page.locator('#config-search').fill('');
      // Native TestDefence_spec.lua: Geofri's Sanctuary fixes ES to Strength.
      // Use the explicit 250% midpoint rather than relying on a mod range default.
      const unique="Rarity: UNIQUE\nGeofri's Sanctuary\nRevered Vestments\nLeague: Runes of Aldur\nImplicits: 1\n+1% to all Maximum Elemental Resistances\n175% increased Armour\n+15% to all Elemental Resistances\nYour maximum Energy Shield is equal to 250% of your Strength\nMaximum Energy Shield cannot be Converted\nRegenerate 2 Life per second for every 10 Intelligence\nZealot's Oath";
      const uniqueBase=await loadRegression(itemXml([[1,unique]],[['Body Armour',1]]));
      near('Geofri ES',uniqueBase.EnergyShield,Math.floor(uniqueBase.Str*2.5+0.5));
      assert(uniqueBase.EnergyShield>0,name+': unique armour not applied');
      const uniqueConvert=await loadRegression(itemXml([[1,unique]],[['Body Armour',1]],customMods('Converts all Energy Shield to Mana')));
      near('Geofri non-convertible ES',uniqueConvert.EnergyShield,uniqueBase.EnergyShield);
      near('Geofri unchanged Mana',uniqueConvert.Mana,uniqueBase.Mana);
      console.log(name+': upstream unique armour protection passed: ES '+uniqueBase.EnergyShield);
      // Source-backed equipment jewel slot from TestCompareItemJewels_spec.lua.
      const garment='Rarity: Rare\nSix Socket Body\nGarment\nSockets: J J\nImplicits: 0';
      const jewel='Rarity: Rare\nSocketed Gleam\nSapphire\nImplicits: 0\n+10 to Intelligence';
      const noJewel=await loadRegression(itemXml([[1,garment],[2,jewel]],[['Body Armour',1]]));
      const withJewel=await loadRegression(itemXml([[1,garment],[2,jewel]],[['Body Armour',1],['Body Armour Jewel Socket 1',2]]));
      near('socketed jewel Intelligence',withJewel.Int,noJewel.Int+10);
      const jewelInput=page.locator('#items textarea[data-item-id="2"]');
      await jewelInput.locator('..').locator('summary').click();
      const rawJewel=await jewelInput.inputValue();
      assert.match(rawJewel,/\+10 to Intelligence/);
      await jewelInput.fill(rawJewel.replace('+10 to Intelligence','+15 to Intelligence'));
      assert(await page.locator('#workspace').evaluate(el=>el.classList.contains('dirty')));
      await page.locator('#recalc').click();
      await page.waitForFunction(()=>!document.querySelector('#recalc').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      const editedInt=Number(await page.locator('#calc-raw-values tr').filter({has:page.locator('th[title="Int"]')}).locator('td[data-raw-value]').getAttribute('data-raw-value'));
      near('edited socketed jewel Intelligence',editedInt,noJewel.Int+15);
      const jewelSaved=await page.locator('#xml').inputValue();
      const jewelInfo=await page.evaluate(xml=>{
        const d=new DOMParser().parseFromString(xml,'application/xml');
        return {slot:d.querySelector('ItemSet Slot[name="Body Armour Jewel Socket 1"]')?.getAttribute('itemId'),raw:d.querySelector('Items Item[id="2"]')?.textContent};
      },jewelSaved);
      assert.equal(jewelInfo.slot,'2',name+': jewel slot lost on export');
      assert.match(jewelInfo.raw,/\+15 to Intelligence/);
      console.log(name+': socketed jewel calculation/edit/export passed: '+noJewel.Int+' -> '+withJewel.Int+' -> '+editedInt);
      // Native TestPassiveSpec_spec.lua: an amulet-granted Zarokh's Gift
      // is a free sinister socket. Discover its ID from the engine itself,
      // then import a Time-Lost Sapphire in the actual Spec/Sockets format.
      const amulet="Rarity: RARE\nTest Locket\nGold Amulet\n--------\nItem Level: 80\n--------\nAllocates Zarokh's Gift";
      const timeLost="Rarity: RARE\nTest Mind\nTime-Lost Sapphire\n--------\nItem Level: 80\n--------\n+10 to Intelligence";
      const grantedXml=itemXml([[1,amulet],[2,timeLost]],[['Amulet',1]]);
      const grantedBase=await loadRegression(grantedXml);
      const grant=page.locator('#calc-skill-info [data-granted-node-id]').filter({hasText:'#'});
      const grantedNodes=await grant.evaluateAll(nodes=>nodes.map(n=>({...n.dataset})));
      assert.equal(grantedNodes.length,1,name+': unexpected granted sockets '+JSON.stringify(grantedNodes));
      const node=grantedNodes[0];
      assert.match(node.grantedNodeId,/^\d+$/);
      assert.equal(node.free,'true',name+': granted socket consumes a passive point');
      assert.equal(node.sinister,'true',name+': socket is not sinister');
      const socketXml='<Sockets><Socket nodeId="'+node.grantedNodeId+'" itemId="2"/></Sockets>';
      const grantedSaved=await page.locator('#xml').inputValue();
      const savedNodes=await page.evaluate(xml=>new DOMParser().parseFromString(xml,'application/xml').querySelector('Tree Spec').getAttribute('nodes').split(','),grantedSaved);
      assert(!savedNodes.includes(node.grantedNodeId),name+': item-granted passive persisted as paid allocation');
      const withSocket=grantedXml.replace('nodes="50459,56651"/>','nodes="50459,56651">'+socketXml+'</Spec>');
      const applied=await loadRegression(withSocket);
      near('granted Time-Lost Sapphire Intelligence',applied.Int,grantedBase.Int+10);
      const activeGrant=page.locator('#calc-skill-info [data-granted-node-id="'+node.grantedNodeId+'"]');
      assert.equal(await activeGrant.getAttribute('data-item-id'),'2');
      assert.equal(await activeGrant.getAttribute('data-radius-active'),'false',name+': radius effects incorrectly applied in sinister socket');
      assert.match(await page.locator('#items textarea[data-item-id="2"]').locator('..').locator('summary').innerText(),new RegExp(node.grantedNodeId));
      const removed=await loadRegression(withSocket.replace('<Slot name="Amulet" itemId="1"/>','<Slot name="Amulet" itemId="0"/>'));
      assert.equal(await page.locator('#calc-skill-info [data-granted-node-id]').count(),0,name+': stale granted socket remains active');
      near('removed granted jewel Intelligence',removed.Int,grantedBase.Int);
      console.log(name+': upstream granted sinister socket / radius exclusion / removal passed: '+grantedBase.Int+' -> '+applied.Int+' -> '+removed.Int);
      // Live XML edits must not delete item-granted sockets that native PoB
      // intentionally excludes from paid allocations. Also filter set 3 nodes.
      const planEdit=await page.evaluate(async({xml,grantedId})=>{
        const {editPlanXml}=await import('./assets/pob-live.js');
        const d=new DOMParser().parseFromString(xml,'application/xml'),spec=d.querySelector('Tree Spec');
        const socket=d.createElement('Socket');socket.setAttribute('nodeId','56651');socket.setAttribute('itemId','99');spec.querySelector('Sockets').append(socket);
        const set=d.createElement('WeaponSet3');set.setAttribute('nodes','50459,56651');spec.append(set);
        const original=new XMLSerializer().serializeToString(d);
        const edited=new DOMParser().parseFromString(editPlanXml(original,0,{ids:[50459],attributeIds:[],attributes:{}}),'application/xml');
        const result=edited.querySelector('Tree Spec');
        return {granted:result.querySelector('Sockets Socket[nodeId="'+grantedId+'"]')?.getAttribute('itemId'),removed:!!result.querySelector('Sockets Socket[nodeId="56651"]'),set3:result.querySelector('WeaponSet3').getAttribute('nodes')};
      },{xml:withSocket,grantedId:node.grantedNodeId});
      assert.deepEqual(planEdit,{granted:'2',removed:false,set3:'50459'});
      console.log(name+': live plan preserves granted sockets and filters weapon set 3 passed');
      // Native TestPassiveSpec_spec.lua: allocated normal socket 60735 and
      // a Time-Lost Sapphire with Large radius, plus opposite-set skill contexts.
      const radiusJewel=timeLost.replace('Item Level: 80','Radius: Large\n--------\nItem Level: 80');
      const radiusFixture=itemXml([[1,radiusJewel]],[]).replace(/<Skill enabled="true"[\s\S]*?<\/Skill>/,
        group(gem('Spark'),1).replace('<Skill ','<Skill set1="true" set2="false" ')+group(gem('Elemental Weakness'),1).replace('<Skill ','<Skill set1="false" set2="true" '));
      await loadRegression(radiusFixture);
      await page.locator('#node-id').fill('60735');
      await page.locator('#node-add').click();
      await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
      assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      const allocatedXml=await page.locator('#xml').inputValue();
      const radiusXml=await page.evaluate(xml=>{
        const d=new DOMParser().parseFromString(xml,'application/xml'),spec=d.querySelector('Tree Spec');
        if(!spec.getAttribute('nodes').split(',').includes('60735'))throw Error('Native socket allocation missing');
        let sockets=spec.querySelector('Sockets');
        if(!sockets){sockets=d.createElement('Sockets');spec.append(sockets);}
        const socket=d.createElement('Socket');socket.setAttribute('nodeId','60735');socket.setAttribute('itemId','1');sockets.append(socket);
        return new XMLSerializer().serializeToString(d);
      },allocatedXml);
      const radiusBase=await loadRegression(allocatedXml);
      const radiusApplied=await loadRegression(radiusXml);
      near('normal radius jewel Intelligence',radiusApplied.Int,radiusBase.Int+10);
      assert.equal(await page.locator('#calc-skill-info [data-radius-node-id="60735"]').getAttribute('data-item-id'),'1');
      assert.equal(await page.locator('#calc-skill-info [data-weapon-set-context="2"]').getAttribute('data-weapon-set'),'2');
      const radiusExport=await page.locator('#xml').inputValue();
      const radiusReload=await loadRegression(radiusExport);
      near('radius jewel XML round trip',radiusReload.Int,radiusApplied.Int);
      assert.equal(await page.locator('#calc-skill-info [data-radius-node-id="60735"]').count(),1);
      const radiusRemoved=await loadRegression(allocatedXml);
      near('radius jewel removed',radiusRemoved.Int,radiusBase.Int);
      assert.equal(await page.locator('#calc-skill-info [data-radius-node-id="60735"]').count(),0);
      console.log(name+': upstream normal radius jewel and opposite weapon-set context passed: '+radiusBase.Int+' -> '+radiusApplied.Int+' -> '+radiusRemoved.Int);
      // A synthetic parser fixture, not a claim about legal in-game rolls.
      // ModParser's Time-Lost jewel functions add stats only to normal,
      // non-attribute nodes; separate radius functions must not double-count.
      const radiusInfo=async()=>JSON.parse(await page.locator('#calc-skill-info [data-radius-node-id="60735"]').getAttribute('data-radius-members'));
      await loadRegression(radiusXml);
      let memberInfo=await radiusInfo(),membershipXml=radiusXml;
      const memberList=(info,key)=>Array.isArray(info[key])?info[key]:[];
      if(!memberList(memberInfo,'allocatedSmall').length){
        const candidate=memberList(memberInfo,'smallNodes')[0];
        assert(Number.isSafeInteger(candidate),name+': no eligible small node in radius');
        await page.locator('#node-id').fill(String(candidate));
        await page.locator('#node-add').click();
        await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
        assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
        memberInfo=await radiusInfo();
        membershipXml=await page.locator('#xml').inputValue();
      }
      const smallIds=memberList(memberInfo,'allocatedSmall'),allSmallIds=memberList(memberInfo,'smallNodes');
      assert(smallIds.length>0,name+': radius fixture has no allocated eligible small nodes');
      assert.equal(new Set(allSmallIds).size,allSmallIds.length,name+': duplicate radius members');
      assert(smallIds.every(id=>allSmallIds.includes(id)),name+': invalid allocated radius members');
      assert(smallIds.every(id=>!memberList(memberInfo,'attributeNodes').includes(id)),name+': attribute nodes counted as small nodes');
      const appendJewelMod=(xml,mod)=>page.evaluate(({xml,mod})=>{
        const d=new DOMParser().parseFromString(xml,'application/xml'),item=d.querySelector('Items Item[id="1"]');
        const raw=Array.from(item.childNodes).filter(n=>n.nodeType===3||n.nodeType===4).map(n=>n.nodeValue||'').join('');
        const textNode=d.createTextNode(raw.trimEnd()+'\n'+mod+'\n');
        for(const n of Array.from(item.childNodes))if(n.nodeType===3||n.nodeType===4)n.remove();
        item.insertBefore(textNode,item.firstChild);
        return new XMLSerializer().serializeToString(d);
      },{xml,mod});
      const memberBase=await loadRegression(membershipXml);
      const bonusXml=await appendJewelMod(membershipXml,'Small Passive Skills in Radius also grant +10 to Intelligence');
      const bonus=await loadRegression(bonusXml);
      const bonusInfo=await radiusInfo();
      assert.deepEqual(memberList(bonusInfo,'allocatedSmall'),smallIds,name+': bonus changed radius geometry');
      near('small passive radius bonus',bonus.Int,memberBase.Int+10*smallIds.length);
      console.log(name+': native small-passive radius bonus passed: '+JSON.stringify({allocated:smallIds.length,all:allSmallIds.length,before:memberBase.Int,after:bonus.Int}));
      const scaledXml=await appendJewelMod(bonusXml,'100% increased Effect of Small Passive Skills in Radius');
      const scaled=await loadRegression(scaledXml);
      const scaledInfo=await radiusInfo();
      assert.deepEqual(memberList(scaledInfo,'allocatedSmall'),smallIds);
      near('native small passive radius scaling',scaled.Int,memberBase.Int+20*smallIds.length+memberInfo.smallBaseInt);
      console.log(name+': native small-passive radius scaling passed: '+JSON.stringify({allocated:smallIds.length,baseInt:memberInfo.smallBaseInt,unscaled:bonus.Int,scaled:scaled.Int}));
      const restoredRadius=await loadRegression(membershipXml);
      near('restored radius effects',restoredRadius.Int,memberBase.Int);
      // Historic jewels: pinned ModParser and LegionPassives provide the
      // conqueror-specific keystone replacement, but seed LUTs are incomplete.
      const heroicRaw=conqueror=>'Rarity: UNIQUE\nHeroic Tragedy\nTimeless Jewel\n--------\nLimited to: 1 Historic\nRadius: Very Large\n--------\nRemembrancing 1000 songworthy deeds by the line of '+conqueror+'\nPassives in radius are Conquered by the Kalguur\nHistoric';
      const historicXml=(xml,raw)=>page.evaluate(({xml,raw})=>{
        const d=new DOMParser().parseFromString(xml,'application/xml'),item=d.querySelector('Items Item[id="1"]');
        const replacement=d.createElement('Item');replacement.setAttribute('id','1');replacement.textContent=raw;item.replaceWith(replacement);
        return new XMLSerializer().serializeToString(d);
      },{xml,raw});
      let voranaXml=await historicXml(radiusXml,heroicRaw('Vorana'));
      await loadRegression(voranaXml);
      console.log(name+': historic jewel OnFrame completed without optional conquest textures');
      const historic=page.locator('#calc-skill-info [data-historic-socket="60735"]');
      assert.equal(await historic.count(),1,name+': historic jewel parser or socket missing');
      const initialHistoric=JSON.parse(await historic.getAttribute('data-historic-info'));
      const expectedKeys=info=>Array.isArray(info.keystoneIds)?info.keystoneIds:[];
      let expectedKeystoneIds=expectedKeys(initialHistoric);
      let historicNodeId=60735;
      if(!expectedKeystoneIds.length){
        // A normal radius fixture need not contain any keystone. Select a
        // reachable socket using the native precomputed radius, not a guess.
        const candidates=JSON.parse(await historic.getAttribute('data-historic-candidates'));
        const chosen=candidates.find(c=>c.radiusIndex===initialHistoric.radiusIndex&&c.keystoneIds.length);
        assert(chosen,name+': no reachable historic socket with a keystone: '+JSON.stringify({initialHistoric,candidates}));
        historicNodeId=chosen.nodeId;
        await page.locator('#node-id').fill(String(historicNodeId));
        await page.locator('#node-add').click();
        await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
        assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
        voranaXml=await page.evaluate(({xml,target})=>{
          const d=new DOMParser().parseFromString(xml,'application/xml'),spec=d.querySelector('Tree Spec');
          if(!spec.getAttribute('nodes').split(',').includes(String(target)))throw Error('Historic socket allocation missing: '+target);
          const socket=spec.querySelector('Sockets Socket[itemId="1"]');
          if(!socket)throw Error('Original historic jewel missing');
          socket.setAttribute('nodeId',String(target));
          return new XMLSerializer().serializeToString(d);
        },{xml:await page.locator('#xml').inputValue(),target:historicNodeId});
        await loadRegression(voranaXml);
        const moved=JSON.parse(await page.locator('#calc-skill-info [data-historic-socket="'+historicNodeId+'"]').getAttribute('data-historic-info'));
        expectedKeystoneIds=expectedKeys(moved);
        assert(expectedKeystoneIds.length>0,name+': selected historic socket has no native keystones');
        assert(chosen.keystoneIds.every(id=>expectedKeystoneIds.includes(id)),name+': native candidate geometry changed');
      }
      console.log(name+': historic radius fixture '+JSON.stringify({initial:initialHistoric,nodeId:historicNodeId,expectedKeystoneIds}));
      const conquered=async()=>page.locator('#calc-skill-info [data-conquered-node-id]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.dataset.conqueredKeystone)));
      const vorana=await conquered();
      assert.deepEqual(vorana.map(k=>k.nodeId),expectedKeystoneIds,name+': native conquest differs from radius geometry');
      assert(vorana.every(k=>k.currentName==='Black Scythe Training'&&k.faction==='kalguur'&&k.variant===1),name+': unexpected Vorana replacement '+JSON.stringify(vorana));
      assert(vorana.every(k=>k.stats.includes('Gain no inherent bonus from Strength')&&k.stats.includes('1% increased Energy Shield per 2 Strength')));
      assert.equal(await page.locator('#calc-skill-info [data-conquest-warning="true"]').count(),1);
      // Same socket and seed, different conqueror. Preserve all node IDs.
      const medvedXml=await historicXml(voranaXml,heroicRaw('Medved'));
      await loadRegression(medvedXml);
      const medved=await conquered();
      assert.deepEqual(medved.map(k=>k.nodeId),vorana.map(k=>k.nodeId));
      assert(medved.every(k=>k.currentName==='Circular Teachings'&&k.variant===2&&k.stats.includes('Gain no inherent bonus from Dexterity')&&k.stats.includes('1% increased Armour per 2 Dexterity')),name+': unexpected Medved replacement '+JSON.stringify(medved));
      const candidate=medved.find(k=>!k.allocated)||medved[0];
      if(!candidate.allocated){
        await page.locator('#node-id').fill(String(candidate.nodeId));
        await page.locator('#node-add').click();
        await page.waitForFunction(()=>!document.querySelector('#node-add').disabled&&(document.querySelector('#status').dataset.error==='true'||document.querySelector('#status').textContent.startsWith('PoB2 계산 완료')),null,{timeout:180000});
        assert.match(await page.locator('#status').innerText(),/^PoB2 계산 완료/);
      }
      assert((await conquered()).some(k=>k.nodeId===candidate.nodeId&&k.allocated),name+': converted keystone not allocated');
      const historicSaved=await page.locator('#xml').inputValue();
      await loadRegression(historicSaved);
      assert((await conquered()).some(k=>k.nodeId===candidate.nodeId&&k.allocated&&k.currentName==='Circular Teachings'),name+': historic keystone XML round trip failed');
      await loadRegression(radiusXml);
      assert.equal((await conquered()).length,0,name+': stale historic replacement after restoring normal jewel');
      console.log(name+': native historic keystone replacement / variant / allocation / round trip passed: '+JSON.stringify({count:vorana.length,nodeId:candidate.nodeId,from:vorana[0].currentName,to:medved[0].currentName}));
      await page.locator('#reset').click();
      assert.deepEqual(errors,[]);
      if(matrixFailures.length)throw new AggregateError(matrixFailures,name+': '+matrixFailures.length+' independent formula groups failed: '+matrixFailures.map(e=>e.message).join(' | '));
      console.log(name+': PoB WASM calculation, XML round-trip and reset passed');
    }catch(error){
      browserFailures.push(new Error(name+': '+error.message,{cause:error}));
      console.error(name+': smoke failure '+(error.stack||error.message));
    }finally{await browser.close();}
  }
  if(browserFailures.length)throw new AggregateError(browserFailures,'Browser smoke failed: '+browserFailures.map(e=>e.message).join(' | '));
}finally{server.kill();}

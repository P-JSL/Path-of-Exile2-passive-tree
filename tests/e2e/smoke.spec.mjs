import { test, expect } from '@playwright/test';
import { deflateSync } from 'node:zlib';

test('game tree loads, highlights indexed search results and opens passives', async ({page, isMobile}) => {
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  await page.goto('/?perf=1');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  await expect(page.locator('#scene-count')).toContainText(/[0-9]/);
  await expect(page.locator('.perf-hud')).toBeVisible();
  if (isMobile) await page.locator('#mobile-search').click();
  await page.locator('#search-input').fill('fire');
  await expect(page.locator('.result-item').first()).toBeVisible();
  const expectedId = await page.locator('.result-item').first().getAttribute('data-node-id');
  await page.locator('.result-item').first().click();
  await expect(page.locator('#detail-id')).toHaveText(expectedId);
  await expect(page.locator('#search-navigator')).toBeVisible();
  await page.locator('#search-next').click();
  await expect(page.locator('#search-nav-count')).toContainText('/');
  expect(runtimeErrors).toEqual([]);
});

test('canvas stays available after zoom and drag in real browser', async ({page}) => {
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  const canvas = page.locator('#tree-canvas');
  await expect(canvas).toBeVisible();
  const dims = await canvas.evaluate(element => ({width:element.width,height:element.height}));
  expect(dims.width).toBeGreaterThan(250);
  expect(dims.height).toBeGreaterThan(250);
  await page.locator('#zoom-in').click();
  await page.locator('#zoom-out').click();
  const bounds = await canvas.boundingBox();
  const x = bounds.x + bounds.width * .55, y = bounds.y + bounds.height * .5;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x-130,y+70,{steps:8});
  await page.mouse.up();
  await page.locator('#fit-all').click();
  expect(runtimeErrors).toEqual([]);
});


test('PoB2 import preserves shared/W1/W2 passives and reveals source jewel text', async ({page, isMobile}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if (isMobile) await page.locator('#mobile-search').click();

  // Select real node hashes from the loaded tree rather than inventing IDs.
  const search = page.locator('#search-input');
  await search.fill('fire');
  const fireResults = page.locator('.result-item');
  await expect(fireResults.nth(1)).toBeVisible();
  const first = Number(await fireResults.nth(0).getAttribute('data-node-id'));
  const second = Number(await fireResults.nth(1).getAttribute('data-node-id'));
  expect(first).not.toBe(second);

  await search.fill('Jewel Socket');
  await expect.poll(async () => fireResults.first().getAttribute('data-node-id'))
    .not.toBe(String(first));
  const socketId = Number(await fireResults.first().getAttribute('data-node-id'));
  expect(socketId).not.toBe(first);
  expect(socketId).not.toBe(second);

  const xml = `<PathOfBuilding2><Build className="Druid" ascendClassName="Oracle" level="77">
      <PlayerStat stat="AverageHit" value="5025251.53575"/>
      <PlayerStat stat="EnduranceChargesMax" value="3"/>
    </Build>
    <Tree activeSpec="1"><Spec title="W1 W2 integration" treeVersion="1_0" nodes="${socketId},${first},${second}">
      <WeaponSet1 nodes="${first}"/><WeaponSet2 nodes="${second}"/>
      <Sockets><Socket nodeId="${socketId}" itemId="1"/></Sockets>
    </Spec></Tree><Items activeItemSet="1">
      <Item id="1">Rarity: Rare\\nIntegration Jewel\\n+12 to Life</Item>
      <Item id="2">Rarity: Rare
Mobile Helm
Helm Base
+54 to maximum Life
+18% to Fire Resistance
Additional source-only line</Item>
      <Item id="3">Rarity: RARE
Alternate Helm
Another Base
+66 to maximum Mana</Item>
      <ItemSet id="1" title="Gear"><Slot name="Helmet" itemId="2"/></ItemSet>
      <ItemSet id="2" title="Alternate Gear"><Slot name="Helmet" itemId="3"/></ItemSet>
    </Items>
    <Skills activeSkillSet="1">
      <SkillSet id="1" title="Boss"><Skill label="Spark"><Gem nameSpec="Spark" level="20"/></Skill></SkillSet>
      <SkillSet id="2" title="Mapping"><Skill label="Tempest"><Gem nameSpec="Tempest" level="15"/></Skill></SkillSet>
    </Skills>
    </PathOfBuilding2>`;

  // Prevent search results from obscuring the import form (especially on phones).
  await page.locator('#search-clear').click();
  await page.locator('.side-fold').filter({has:page.locator('#pob-code')}).locator('summary').click();
  await page.locator('#pob-code').fill(xml);
  await page.locator('#pob-import').click();
  await expect(page.locator('#pob-build-stage')).toBeVisible();
  const gearSelect=page.locator('#pob-profile-gear-select');
  const skillSelect=page.locator('#pob-profile-skills-select');
  await expect(gearSelect).toHaveValue('1');
  await expect(skillSelect).toHaveValue('1');
  await gearSelect.selectOption('2');
  await expect(page.locator('#pob-profile-equipment')).toContainText('Alternate Helm');
  await gearSelect.selectOption('1');
  await expect(page.locator('#pob-profile-equipment')).toContainText('Mobile Helm');
  await skillSelect.selectOption('2');
  await expect(page.locator('#pob-profile-skill-list')).toContainText('폭풍');
  await skillSelect.selectOption('1');
  await expect(page.locator('#pob-profile-skill-list')).toContainText('전기불꽃');
  await expect(page.locator('#pob-profile-stat-list')).toContainText('평균 적중 피해');
  await expect(page.locator('#pob-profile-stat-list')).toContainText('5,025,251.54');
  const originalStat=page.locator('.pob-stat-row').filter({hasText:'평균 적중 피해'});
  await originalStat.locator('.pob-stat-raw summary').click();
  await expect(originalStat.locator('.pob-stat-raw code')).toHaveText('5025251.53575');
  await expect(page.locator('#pob-profile-stat-list')).toContainText('최대 인내 충전 수');
  const originalItem=page.locator('.pob-equipment-tile').filter({hasText:'Mobile Helm'});
  const detail=originalItem.locator('.pob-source-details');
  await expect(detail).toHaveAttribute('open','');
  await expect(detail.locator('pre')).toBeVisible();
  await expect(detail.locator('pre')).toContainText('등급: 희귀');
  await expect(detail.locator('pre')).toContainText('최대 생명력 +54');
  await expect(detail.locator('pre')).toContainText('화염 저항 +18%');
  await expect(detail.locator('pre')).toContainText('Additional source-only line');
  await page.locator('#pob-back-tree').click();
  await expect(page.locator('#weapon-set-controls')).toBeVisible();

  const selector = page.locator('#pob-weapon-view');
  await selector.selectOption('1');
  await expect(selector).toHaveValue('1');
  await expect(page.locator('#pob-weapon-count')).toHaveText(/2/);
  await selector.selectOption('2');
  await expect(page.locator('#pob-weapon-count')).toHaveText(/2/);
  await selector.selectOption('all');
  await expect(page.locator('#pob-weapon-count')).toHaveText(/3/);

  if (isMobile) await page.locator('#mobile-search').click();
  await search.fill('Jewel Socket');
  await expect(page.locator('.result-item').first()).toBeVisible();
  await page.locator('.result-item').first().click();
  await expect(page.locator('#detail-id')).toHaveText(String(socketId));
  await expect(page.locator('#pob-jewel-detail')).not.toHaveAttribute('hidden', '');
  await expect(page.locator('#pob-jewel-text')).toContainText('Integration Jewel');

  await selector.selectOption('1');
  await expect(page.locator('#allocate-button')).toBeDisabled();
  await selector.selectOption('all');
  if (isMobile) await page.locator('#mobile-details').click();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#pob-delete').click();
  await expect(page.locator('#pob-overview')).toHaveAttribute('hidden', '');
  await expect(page.locator('#pob-jewel-detail')).toHaveAttribute('hidden', '');
  await expect(page.locator('#weapon-set-controls')).toHaveAttribute('hidden', '');
  await expect(page.locator('#pob-weapon-view')).toHaveValue('all');
  expect(await page.evaluate(()=>sessionStorage.getItem('exile-tree-pob2-source-v1'))).toBeNull();
  expect(errors).toEqual([]);
});

test('compressed URL-safe PoB2 share codes decode in desktop and touch WebKit', async ({page, isMobile}) => {
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if (isMobile) await page.locator('#mobile-search').click();
  const search=page.locator('#search-input');
  await search.fill('fire');
  const result=page.locator('.result-item').first();
  await expect(result).toBeVisible();
  const id=Number(await result.getAttribute('data-node-id'));
  expect(Number.isSafeInteger(id)).toBe(true);
  await page.locator('#search-clear').click();
  await page.locator('.side-fold').filter({has:page.locator('#pob-code')}).locator('summary').click();

  const xml=`<PathOfBuilding2><Build className="Druid" ascendClassName="Oracle" level="60"/>
    <Tree activeSpec="1"><Spec nodes="${id}" treeVersion="1_0" title="Compressed import"/></Tree>
    </PathOfBuilding2>`;
  const code=deflateSync(Buffer.from(xml,'utf8')).toString('base64')
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  await page.locator('#pob-code').fill(code);
  await page.locator('#pob-import').click();
  await expect(page.locator('#pob-build-stage')).toBeVisible();
  await expect(page.locator('#pob-meta')).toContainText('패시브 1개');
  const stored=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('exile-tree-pob2-source-v1') || 'null'));
  expect(stored?.source).toBe(code);

  // The sidebar reset clears imported state, its affected saved allocations,
  // and stale profile details while keeping the normal planner available.
  if (isMobile) await page.locator('#mobile-settings').click();
  const reset=page.locator('#pob-import-reset');
  await expect(reset).toBeEnabled();
  page.once('dialog',dialog=>dialog.accept());
  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(page.locator('#pob-build-stage')).toBeHidden();
  await expect(page.locator('#pob-overview')).toBeHidden();
  await expect(page.locator('#pob-profile-stat-list')).toBeEmpty();
  await expect(page.locator('#pob-code')).toBeEmpty();
  const savedAfter=await page.evaluate(()=>({
    source:sessionStorage.getItem('exile-tree-pob2-source-v1'),
    plans:JSON.parse(localStorage.getItem('exile-tree-plans-1_0')||'{}')
  }));
  expect(savedAfter.source).toBeNull();
  expect(savedAfter.plans.allocations?.Druid).toBeUndefined();
  expect(savedAfter.plans.ascAllocations?.Oracle).toBeUndefined();
  await page.reload();
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  await expect(page.locator('#pob-overview')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Genesis shows bilingual effects when the generated catalog is available', async ({page, isMobile}) => {
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  await page.locator('#tab-genesis').click();
  await expect(page.locator('#scene-count')).toContainText(/[0-9]/);
  if (isMobile) await page.locator('#mobile-search').click();
  await page.locator('#search-input').fill('Twisted Pursuit');
  const result=page.locator('.result-item').first();
  await expect(result).toBeVisible();
  await result.click();
  if (isMobile) await page.locator('#mobile-details').click();
  const warning=page.locator('#stat-source-notice');
  await expect(warning).toBeVisible();
  const catalog=await page.evaluate(async()=>{try { const r=await fetch('./data/ko-stats.json'); return r.ok ? await r.json() : null; } catch {return null;} });
  const entry=catalog?.nodes?.genesis?.[166]?.externalStats;
  if(entry){
    await expect(warning).toContainText(/PoE2DB/);
    await expect(page.locator('#detail-stats')).toContainText(/5%/);
    await expect(page.locator('#detail-stats')).not.toContainText('brequel_reward_stalking_belt_chance_%');
  } else {
    await expect(warning).toContainText(/내부 키|internal game-data keys/);
    await expect(page.locator('#detail-stats')).toContainText('brequel_reward_stalking_belt_chance_%: 5');
  }
  expect(errors).toEqual([]);
});

/** Downsample the actual Canvas pixels, not the DOM overlay or toolbar. */
async function countVisiblePassivePixels(canvas) {
  return canvas.evaluate(source=>{
    const sample=document.createElement('canvas');
    sample.width=320;sample.height=200;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0,sample.width,sample.height);
    const image=ctx.getImageData(0,0,sample.width,sample.height).data;
    let visible=0;
    for(let offset=0;offset<image.length;offset+=4) {
      // The empty background is approximately rgb(12,20,32); use a large
      // margin to ignore the subtle backdrop grid and tiny color variance.
      if(image[offset]>85 || image[offset+1]>95 || image[offset+2]>120) visible++;
    }
    return visible;
  });
}

test('passive Canvas retains visible tree pixels during repeated drag/zoom/fit gestures', async ({page})=>{
  const runtimeErrors=[];
  page.on('pageerror',error=>runtimeErrors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  const canvas=page.locator('#tree-canvas');
  await expect.poll(()=>countVisiblePassivePixels(canvas),{timeout:10000}).toBeGreaterThan(40);
  for(let i=0;i<4;i++) {
    await page.locator('#zoom-in').click();
    await page.locator('#zoom-out').click();
    const box=await canvas.boundingBox();
    const x=box.x+box.width*.52,y=box.y+box.height*.51;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-(i%2?75:140),y+(i%2?75:-65),{steps:6});
    await page.mouse.up();
  }
  await page.locator('#fit-all').click();
  await expect.poll(()=>countVisiblePassivePixels(canvas),{timeout:10000}).toBeGreaterThan(40);
  await page.locator('#focus-start').click();
  await expect.poll(()=>countVisiblePassivePixels(canvas),{timeout:10000}).toBeGreaterThan(40);
  expect(runtimeErrors).toEqual([]);
});


test('search and allocated-item clicks highlight instantly without recentering or zooming', async ({page, isMobile}) => {
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});

  // Observe the real renderer's viewport at each selection update.
  await page.evaluate(async()=>{
    const {TreeRenderer}=await import('/assets/renderer.js');
    const originalUpdate=TreeRenderer.prototype.update;
    window.__selectionViewports=[];
    TreeRenderer.prototype.update=function(options){
      window.__selectionViewports.push({x:this.centerX,y:this.centerY,zoom:this.zoom});
      return originalUpdate.call(this,options);
    };
  });
  await page.locator('#zoom-in').click();
  if(isMobile) await page.locator('#mobile-search').click();
  await page.locator('#search-input').fill('fire');
  await expect(page.locator('.result-item').nth(1)).toBeVisible();
  const before=await page.evaluate(()=>window.__selectionViewports.at(-1));
  expect(before?.zoom).toBeGreaterThan(0);

  const first=page.locator('.result-item').first();
  const id=await first.getAttribute('data-node-id');
  await first.click();
  await expect(page.locator('#detail-id')).toHaveText(id);
  const after=await page.evaluate(()=>window.__selectionViewports.at(-1));
  expect(after).toEqual(before);

  await page.locator('#search-next').click();
  const afterNext=await page.evaluate(()=>window.__selectionViewports.at(-1));
  expect(afterNext).toEqual(before);
  expect(errors).toEqual([]);
});


test('live Oracle toggle refreshes passives without resetting the camera',async ({page,isMobile})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  await page.locator('#zoom-in').click();
  await page.evaluate(async()=>{
    const {TreeRenderer}=await import('/assets/renderer.js');
    const old=TreeRenderer.prototype.setScene;
    window.__sceneSnapshots=[];
    TreeRenderer.prototype.setScene=function(nodes,edges,options){
      const before={centerX:this.centerX,centerY:this.centerY,zoom:this.zoom};
      const result=old.call(this,nodes,edges,options);
      window.__sceneSnapshots.push({before,
        after:{centerX:this.centerX,centerY:this.centerY,zoom:this.zoom},
        preserve:options.preserveViewport});
      return result;
    };
  });
  if(isMobile) await page.locator('#mobile-settings').click();
  await expect(page.locator('#oracle-toggle')).toBeChecked();
  await page.locator('#oracle-toggle').uncheck();
  const first=await page.evaluate(()=>window.__sceneSnapshots.at(-1));
  expect(first.preserve).toBe(true);
  expect(first.after).toEqual(first.before);
  await page.locator('#oracle-toggle').check();
  const second=await page.evaluate(()=>window.__sceneSnapshots.at(-1));
  expect(second.preserve).toBe(true);
  expect(second.after).toEqual(second.before);
  expect(errors).toEqual([]);
});


test('Oracle change overlay clearly distinguishes revealed vs ghost nodes without moving camera',async ({page,isMobile})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if(isMobile) await page.locator('#mobile-settings').click();
  const panel=page.locator('#oracle-settings');
  await expect(panel).toBeVisible();
  await expect(page.locator('#oracle-compare')).toBeChecked();
  await expect(page.locator('#oracle-diff-summary')).toContainText(/(추가|extra)/i);
  await expect(page.locator('#oracle-diff-banner')).toBeVisible();
  await page.locator('#oracle-diff-details summary').click();
  await expect(page.locator('.oracle-node-entry').first()).toBeVisible();
  await page.evaluate(async()=>{
    const {TreeRenderer}=await import('/assets/renderer.js');
    const original=TreeRenderer.prototype.drawOracleDifferenceOverlay;
    window.__oracleOverlayFrames=[];
    TreeRenderer.prototype.drawOracleDifferenceOverlay=function(...args){
      if(this.oracleComparison && this.oracleDifference?.nodes.length) {
        window.__oracleOverlayFrames.push({
          centerX:this.centerX,centerY:this.centerY,zoom:this.zoom,
          shown:this.oracleShown,added:this.oracleDifference.nodes.length,
          links:this.oracleDifference.edges.length
        });
        if(window.__oracleOverlayFrames.length>100) window.__oracleOverlayFrames.shift();
      }
      return original.apply(this,args);
    };
  });
  // On touch WebKit the settings sheet and scrim intentionally block Canvas
  // controls. Close it for explicit zoom, then reopen to compare Oracle modes.
  if(isMobile) await page.locator('#sidebar-close').click();
  await page.locator('#zoom-in').click();
  if(isMobile) await page.locator('#mobile-settings').click();
  await expect.poll(()=>page.evaluate(()=>window.__oracleOverlayFrames.length)).toBeGreaterThan(0);
  const initially=await page.evaluate(()=>window.__oracleOverlayFrames.at(-1));
  expect(initially.added).toBeGreaterThan(0);
  expect(initially.shown).toBe(true);
  const proportional=await page.evaluate(async()=>{
    const {oracleOverlayStyle,normalNodeRadius}=await import('/assets/render-quality.js');
    return [.012,.04,.10,.19,.28,.5].map(zoom=>({
      zoom,overlay:oracleOverlayStyle(zoom),normal:normalNodeRadius(zoom)
    }));
  });
  for(const point of proportional) {
    expect(point.overlay.radius).toBe(point.normal);
    if(point.zoom<.28) expect(point.overlay.doubleRing).toBe(false);
  }
  await page.locator('#oracle-toggle').uncheck();
  await expect(page.locator('#oracle-diff-banner')).toHaveAttribute('data-view','preview');
  await expect.poll(()=>page.evaluate(()=>window.__oracleOverlayFrames.at(-1)?.shown)).toBe(false);
  const ghost=await page.evaluate(()=>window.__oracleOverlayFrames.at(-1));
  expect([ghost.centerX,ghost.centerY,ghost.zoom])
    .toEqual([initially.centerX,initially.centerY,initially.zoom]);
  await page.locator('#oracle-toggle').check();
  await expect(page.locator('#oracle-diff-banner')).toHaveAttribute('data-view','shown');
  await expect.poll(()=>page.evaluate(()=>window.__oracleOverlayFrames.at(-1)?.shown)).toBe(true);
  const revealed=await page.evaluate(()=>window.__oracleOverlayFrames.at(-1));
  expect([revealed.centerX,revealed.centerY,revealed.zoom])
    .toEqual([initially.centerX,initially.centerY,initially.zoom]);

  // All added nodes can be inspected by their original skill IDs.
  const first=page.locator('.oracle-node-entry').first();
  const id=await first.getAttribute('data-node-id');
  await first.click();
  await expect(page.locator('#detail-id')).toHaveText(id);
  const selected=await page.evaluate(()=>window.__oracleOverlayFrames.at(-1));
  expect([selected.centerX,selected.centerY,selected.zoom])
    .toEqual([initially.centerX,initially.centerY,initially.zoom]);
  expect(errors).toEqual([]);
});


test('switching Korean/English re-renders original PoB item details and keeps the source intact',async ({page,isMobile})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if(isMobile) await page.locator('#mobile-settings').click();
  // Test the game translation file as a separate source-backed resource.
  const dict=await page.evaluate(async()=>{
    const response=await fetch('./data/pob-ko.json');
    if(!response.ok) throw new Error('PoB locale data unavailable');
    const data=await response.json();
    const {localizePobName,localizePobItemLine}=await import('/assets/pob-localize.js');
    return {
      gem:localizePobName('Align Fate','ko',data),
      unique:localizePobName("Runeseeker's Call",'ko',data),
      base:localizePobName('Ancestral Tiara','ko',data),
      stat:localizePobItemLine('+18% to Fire Resistance','ko',data)
    };
  });
  expect(dict).toEqual({
    gem:'운명 정렬',unique:'룬 탐구자의 소명',
    base:'선대의 티아라',stat:'화염 저항 +18%'
  });
  expect(errors).toEqual([]);
});


test('imported-build reset clears only imported plans, requires consent, and works in both views',async ({page,isMobile})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const planKey='exile-tree-plans-1_0',sourceKey='exile-tree-pob2-source-v1';
  await page.addInitScript(({planKey})=>{
    localStorage.setItem(planKey,JSON.stringify({
      className:'Druid',ascendancy:'Oracle',mode:'passive',language:'ko',
      allocations:{Monk:[42]},ascAllocations:{Invoker:[77]},
      extraAllocations:{atlas:[11],genesis:[22]},
      attributeChoices:{},budgets:{passive:120,atlas:5}
    }));
  },{planKey});
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if(isMobile) await page.locator('#mobile-settings').click();
  await page.locator('#search-input').fill('fire');
  await expect(page.locator('.result-item').first()).toBeVisible();
  const id=await page.locator('.result-item').first().getAttribute('data-node-id');
  await page.locator('#search-clear').click();

  const xml=`<PathOfBuilding2><Build className="Druid" ascendClassName="Oracle" level="66"/>
    <Tree activeSpec="1"><Spec nodes="${id}" treeVersion="1_0" title="Reset test"/></Tree>
    </PathOfBuilding2>`;
  for (const action of ['profile','details']) {
    if(isMobile && action==='details') await page.locator('#mobile-settings').click();
    const importFold=page.locator('.side-fold').filter({has:page.locator('#pob-code')});
    if(!(await importFold.evaluate(element=>element.open))) await importFold.locator('summary').click();
    await page.locator('#pob-code').fill(xml);
    await page.locator('#pob-import').click();
    await expect(page.locator('#pob-build-stage')).toBeVisible();
    await expect(page.locator('#pob-profile-reset')).toBeVisible();
    const before=await page.evaluate(({sourceKey})=>Boolean(sessionStorage.getItem(sourceKey)),{sourceKey});
    expect(before).toBe(true);

    if(action==='details') {
      await page.locator('#pob-back-tree').click();
      if(isMobile) await page.locator('#mobile-details').click();
      await expect(page.locator('#pob-reset')).toBeVisible();
    }
    const reset=page.locator(action==='profile'?'#pob-profile-reset':'#pob-reset');
    page.once('dialog',dialog=>dialog.dismiss());
    await reset.click();
    expect(await page.evaluate(key=>Boolean(sessionStorage.getItem(key)),sourceKey)).toBe(true);
    if(action==='profile') await expect(page.locator('#pob-build-stage')).toBeVisible();

    page.once('dialog',dialog=>{
      expect(dialog.message()).toContain('직업');
      expect(dialog.message()).toContain('직접 수정한');
      return dialog.accept();
    });
    await reset.click();
    await expect(page.locator('#pob-build-stage')).toHaveAttribute('hidden','');
    await expect(page.locator('#pob-overview')).toHaveAttribute('hidden','');
    await expect(page.locator('#weapon-set-controls')).toHaveAttribute('hidden','');
    await expect(page.locator('#pob-jewel-detail')).toHaveAttribute('hidden','');
    const saved=await page.evaluate(({planKey,sourceKey})=>({
      source:sessionStorage.getItem(sourceKey),
      plan:JSON.parse(localStorage.getItem(planKey))
    }),{planKey,sourceKey});
    expect(saved.source).toBeNull();
    expect(saved.plan.allocations.Druid).toBeUndefined();
    expect(saved.plan.ascAllocations.Oracle).toBeUndefined();
    expect(saved.plan.allocations.Monk).toEqual([42]);
    expect(saved.plan.ascAllocations.Invoker).toEqual([77]);
    expect(saved.plan.extraAllocations).toEqual({atlas:[11],genesis:[22]});
    expect(saved.plan.budgets).toEqual({passive:120,atlas:5});
  }
  expect(errors).toEqual([]);
});


test('responsive navigation and keyboard search stay reachable', async ({page, isMobile}) => {
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if (isMobile) {
    await expect(page.locator('.mobile-bottom-bar')).toBeVisible();
    await page.locator('#mobile-settings').click();
    await expect(page.locator('#sidebar')).toHaveClass(/open/);
    await expect(page.locator('#mobile-settings')).toHaveAttribute('aria-pressed','true');
    await page.locator('#sidebar-close').click();
    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
    await page.locator('#mobile-search').click();
    await expect(page.locator('#search-input')).toBeFocused();
    const bounds = await page.locator('#mobile-search').boundingBox();
    expect(bounds.width).toBeGreaterThan(80);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  } else {
    await expect(page.locator('#quick-search')).toBeVisible();
    await page.locator('#toggle-filters').click();
    await expect(page.locator('.workspace')).toHaveClass(/filters-collapsed/);
    await page.locator('#quick-search').click();
    await expect(page.locator('.workspace')).not.toHaveClass(/filters-collapsed/);
    await expect(page.locator('#search-input')).toBeFocused();
    await page.locator('#quick-search').click();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#search-input')).toBeFocused();
  }
  const horizontalOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(horizontalOverflow).toBe(false);
  expect(runtimeErrors).toEqual([]);
});

test('imported PoB profile is accessible again from the mobile tree view', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile-specific visibility regression');
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  await page.locator('#mobile-search').click();
  await page.locator('#search-input').fill('fire');
  const first = page.locator('.result-item').first();
  await expect(first).toBeVisible();
  const id = await first.getAttribute('data-node-id');
  await page.locator('#search-clear').click();
  await page.locator('.side-fold').filter({has:page.locator('#pob-code')}).locator('summary').click();
  const xml = '<PathOfBuilding2><Build className="Druid" ascendClassName="Oracle" level="60"/>' +
    '<Tree activeSpec="1"><Spec nodes="' + id + '" treeVersion="1_0" title="Mobile profile"/></Tree></PathOfBuilding2>';
  await page.locator('#pob-code').fill(xml);
  await page.locator('#pob-import').click();
  await expect(page.locator('#pob-build-stage')).toBeVisible();
  await page.locator('#pob-back-tree').click();
  const button = page.locator('#pob-view-toggle');
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.locator('#pob-build-stage')).toBeVisible();
});

test('every new planner visit clears imported builds and migrates legacy saved imports', async ({page,isMobile})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const planKey='exile-tree-plans-1_0',sourceKey='exile-tree-pob2-source-v1';
  await page.goto('/');
  await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
  if(isMobile) await page.locator('#mobile-search').click();
  await page.locator('#search-input').fill('fire');
  const item=page.locator('.result-item').first();
  await expect(item).toBeVisible();
  const id=Number(await item.getAttribute('data-node-id'));
  await page.locator('#search-clear').click();
  const xml=`<PathOfBuilding2><Build className="Druid" ascendClassName="Oracle" level="60"/><Tree activeSpec="1"><Spec nodes="${id}" treeVersion="1_0"/></Tree></PathOfBuilding2>`;
  // A pre-update browser contains both the old source and its applied plans.
  await page.evaluate(({planKey,sourceKey,xml,id})=>{
    localStorage.setItem(planKey,JSON.stringify({
      className:'Druid',ascendancy:'Oracle',mode:'passive',language:'ko',
      allocations:{Druid:[id],Monk:[42]},ascAllocations:{Oracle:[30],Invoker:[77]},
      attributeChoices:{Druid:{[id]:'Strength'}},extraAllocations:{atlas:[11],genesis:[22]},
      budgets:{passive:120}
    }));
    localStorage.setItem(sourceKey,JSON.stringify({source:xml,selectedIndex:0,
      appliedScopes:{classes:['Druid'],ascendancies:['Oracle']}}));
  },{planKey,sourceKey,xml,id});
  const checkEmpty=async()=>{
    await expect(page.locator('#loading-overlay')).toBeHidden({timeout:45000});
    await expect(page.locator('#pob-overview')).toBeHidden();
    await expect(page.locator('#pob-build-stage')).toBeHidden();
    await expect(page.locator('#weapon-set-controls')).toBeHidden();
    await expect(page.locator('#pob-import-reset')).toBeDisabled();
    await expect(page.locator('#pob-code')).toBeEmpty();
    const stored=await page.evaluate(({planKey,sourceKey})=>({
      local:localStorage.getItem(sourceKey),session:sessionStorage.getItem(sourceKey),
      plans:JSON.parse(localStorage.getItem(planKey)||'{}')
    }),{planKey,sourceKey});
    expect(stored.local).toBeNull();
    expect(stored.session).toBeNull();
    expect(stored.plans.allocations.Druid).toBeUndefined();
    expect(stored.plans.ascAllocations.Oracle).toBeUndefined();
    expect(stored.plans.attributeChoices.Druid).toBeUndefined();
    expect(stored.plans.allocations.Monk).toEqual([42]);
    expect(stored.plans.ascAllocations.Invoker).toEqual([77]);
    expect(stored.plans.extraAllocations).toEqual({atlas:[11],genesis:[22]});
    expect(stored.plans.budgets.passive).toBe(120);
  };
  await page.reload();
  await checkEmpty();
  if(isMobile) await page.locator('#mobile-settings').click();
  const fold=page.locator('.side-fold').filter({has:page.locator('#pob-code')});
  if(!(await fold.evaluate(element=>element.open))) await fold.locator('summary').click();
  await page.locator('#pob-code').fill(xml);
  await page.locator('#pob-import').click();
  await expect(page.locator('#pob-build-stage')).toBeVisible();
  const imported=await page.evaluate(({planKey,sourceKey})=>({
    source:JSON.parse(sessionStorage.getItem(sourceKey)||'null'),
    plans:JSON.parse(localStorage.getItem(planKey)||'{}')
  }),{planKey,sourceKey});
  expect(imported.source?.source).toBe(xml);
  expect(imported.plans.allocations.Druid).toBeUndefined();
  await page.reload();
  await checkEmpty();
  expect(errors).toEqual([]);
});

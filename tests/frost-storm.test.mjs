import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {freezeEstimate,resistEstimate,initStorm} from '../assets/frost-storm.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const base={damage:10000,buildup:5,hitMultiplier:1,buildupMultiplier:2,thresholdLess:0,hitRate:2.5,targetTime:2,firstHitDelay:0.4};
test('freeze estimate handles first-hit latency, target damage and invalid input',()=>{
  const r=freezeEstimate(base);
  assert.equal(r.perHit,10);assert.equal(r.hits,10);assert.equal(r.available,5);assert.equal(r.time,4);assert.equal(r.required,20000);
  assert.equal(freezeEstimate({...base,targetTime:0.2}).required,null);
  assert.equal(freezeEstimate({...base,hitMultiplier:100}).hits,1);
  assert.equal(freezeEstimate({...base,hitRate:0}),null);
  assert.equal(freezeEstimate({...base,thresholdLess:100}),null);
});
test('resistance model and break-even',()=>{
  const r=resistEstimate({resistance:50,frozenShare:35,exposure:30,rareBonus:20});
  assert.ok(Math.abs(r.rare-.96)<1e-10);assert.ok(Math.abs(r.pand-.85)<1e-10);assert.ok(Math.abs(r.breakEven-46)<1e-10);
  assert.equal(resistEstimate({resistance:0,frozenShare:50,exposure:30,rareBonus:0}).breakEven,Infinity);
});
test('independent route and DOM wiring',()=>{
  for(const p of ['index.html','guides.html','frostbolt.html'])assert.match(read(p),/href="\.\/frost-storm\.html"/);
  const html=read('frost-storm.html');
  assert.match(html,/미검증/);assert.match(html,/시온의 성미/);assert.match(html,/대혼란/);assert.match(html,/결투 마법봉/);
  assert.match(read('scripts/version-assets.mjs'),/frost-storm\.html/);
  const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  const elements=Object.fromEntries(ids.map(id=>[id,{value:((html.match(new RegExp('id="'+id+'"[^>]*value="([^"]+)"'))||[])[1]||''),addEventListener(event,fn){this[event]=fn;}}]));
  const boxes=[...html.matchAll(/data-storm-check="([^"]+)"/g)].map(m=>({checked:false,dataset:{stormCheck:m[1]},addEventListener(event,fn){this[event]=fn;}}));
  const map=new Map([['exile-tree:frost-storm:checks:v1','["0"]']]);
  const doc={getElementById:id=>elements[id],querySelectorAll:()=>boxes};
  initStorm(doc,()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}));
  assert.equal(elements['storm-progress'].value,1);
  assert.notEqual(elements['result-build'].textContent,'—');
  elements['hit-rate'].value='0';elements['hit-rate'].input();
  assert.equal(elements['result-build'].textContent,'—');
  boxes[1].checked=true;boxes[1].change();assert.equal(elements['storm-progress'].value,2);
  elements['storm-reset'].click();assert.equal(elements['storm-progress'].value,0);
  assert.equal(map.get('exile-tree:frost-storm:checks:v1'),'[]');
  initStorm(doc,()=>{throw Error('blocked')});assert.match(elements['storm-storage'].textContent,/저장소/);
});

test('guide visible text uses Korean game terminology',()=>{
  const visible=read('frost-storm.html').replace(/<style>[\s\S]*?<\/style>/g,'').replace(/<script[\s\S]*?<\/script>/g,'').replace(/<[^>]*>/g,'');
  const english=visible.match(/[A-Za-z]+/g)||[];
  assert.deepEqual(english.filter(word=>!['I','II','III'].includes(word)),[]);
});

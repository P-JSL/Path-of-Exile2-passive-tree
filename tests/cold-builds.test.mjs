import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareCold,initCold} from '../assets/cold-builds.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pages=['cold-builds.html','ice-nova.html','frostbolt-infusion.html','archmage-frostbolt.html','archmage-ice-nova.html'];
const base={mana:3000,speed:60,directInf:25,autoInf:75,autoRate:.25,opportunity:100,common:1,cost:150,regen:550,other:0,gen:.45,preserve:20,quality:false};
test('four build models match report baseline and handle missing inputs',()=>{
 const r=compareCold(base);
 [420.2,475.21875,1045.48125,924.44].forEach((x,i)=>assert.ok(Math.abs(r.rows[i].dps-x)<1e-8));
 [177.6,204.75,822.375,616.8].forEach((x,i)=>assert.ok(Math.abs(r.rows[i].mana-x)<1e-8));
 assert.ok(Math.abs(r.rows[0].demand-1.28)<1e-9);
 assert.ok(Math.abs(r.rows[1].demand-.2)<1e-9);
 assert.equal(compareCold({...base,autoRate:0}).rows[1].share,null);
 assert.equal(compareCold({...base,preserve:100}),null);
 assert.equal(compareCold({...base,mana:NaN}),null);
 assert.equal(compareCold({...base,gen:0}).warning,true);
 assert.ok(compareCold({...base,quality:true}).rows[2].mana>r.rows[2].mana);
 assert.ok(compareCold({...base,quality:true}).rows[2].dps>r.rows[2].dps);
});
test('five independent Korean routes, navigable from old pages, with deployment assets',()=>{
 for(const p of ['index.html','guides.html','frostbolt.html','frost-storm.html'])assert.match(read(p),/href="\.\/cold-builds\.html"/);
 for(const p of pages){
  const html=read(p);assert.match(html,/lang="ko"/);assert.match(html,/미검증/);
  for(const q of pages)assert.ok(html.includes('href="./'+q+'"'),p+' -> '+q);
  assert.ok(html.includes('href="./'+p+'" aria-current="page"'));
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  assert.match(html,/assets\/cold-builds\.js/);
  assert.ok(read('scripts/version-assets.mjs').includes(p));
 }
});
test('checklists are isolated by build and survive storage denial',()=>{
 const map=new Map();
 const run=(page,blocked=false)=>{
  const el=()=>({textContent:'',addEventListener(e,f){this[e]=f;}});
  const boxes=[0,1].map(i=>({...el(),checked:false,dataset:{check:String(i)}}));
  const nodes=Object.fromEntries(['[data-count]','[data-progress]','[data-storage]','[data-reset]'].map(k=>[k,el()]));
  initCold({body:{dataset:{buildPage:page}},querySelectorAll:k=>k==='[data-check]'?boxes:[],querySelector:k=>nodes[k]||null,getElementById:()=>null},()=>{if(blocked)throw Error('blocked');return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};});
  return {boxes,nodes};
 };
 const a=run(pages[1]);a.boxes[0].checked=true;a.boxes[0].change();
 assert.equal(run(pages[1]).nodes['[data-progress]'].value,1);
 assert.equal(run(pages[2]).nodes['[data-progress]'].value,0);
 a.nodes['[data-reset]'].click();assert.equal(run(pages[1]).nodes['[data-progress]'].value,0);
 assert.match(run(pages[1],true).nodes['[data-storage]'].textContent,/저장소/);
});

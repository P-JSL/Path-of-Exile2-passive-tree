import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const html = read('frostbolt.html');
test('independent frostbolt guide route and progression', () => {
  for (const path of ['index.html','guides.html']) assert.match(read(path), /href="\.\/frostbolt\.html"/);
  assert.deepEqual([...html.matchAll(/id="stage-(\d+)"/g)].map(m=>m[1]),['1','2','3','4','5','6','7']);
  const checks = [...html.matchAll(/data-check="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(checks.length,24);
  assert.equal(new Set(checks).size,checks.length);
  assert.match(html,/미검증/);
  assert.match(html,/템포랄리스/);
});
test('checklist restores, persists, resets, and survives blocked storage', () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const storage = new Map([['exile-tree:frostbolt-1.0:checks:v1','["1-0"]']]);
  const run = blocked => {
    const boxes = [...html.matchAll(/data-check="([^"]+)"/g)].map(m=>({dataset:{check:m[1]},checked:false,addEventListener(_,fn){this.change=fn;}}));
    const elements = Object.fromEntries(['frost-count','frost-progress','frost-storage','frost-reset'].map(id=>[id,{addEventListener(_,fn){this.click=fn;}}]));
    vm.runInNewContext(script,{document:{querySelectorAll:()=>boxes,getElementById:id=>elements[id]},localStorage:{getItem:key=>{if(blocked)throw Error();return storage.get(key);},setItem:(key,value)=>{if(blocked)throw Error();storage.set(key,value);}}});
    return {boxes,elements};
  };
  const {boxes,elements}=run(false);
  assert.equal(elements['frost-progress'].value,1);
  boxes[1].checked=true;boxes[1].change();
  assert.equal(elements['frost-progress'].value,2);
  assert.equal(run(false).elements['frost-progress'].value,2);
  elements['frost-reset'].click();
  assert.equal(run(false).elements['frost-progress'].value,0);
  const blocked=run(true);blocked.boxes[0].checked=true;blocked.boxes[0].change();
  assert.equal(blocked.elements['frost-progress'].value,1);
  assert.match(blocked.elements['frost-storage'].textContent,/저장소/);
});

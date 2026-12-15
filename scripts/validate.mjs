import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildTree } from '../assets/tree-model.js';
const read = path => JSON.parse(readFileSync(path,'utf8'));
const raw=read('data/tree.json'), manifest=read('data/manifest.json');
assert.equal(raw.version,'1_0');
assert.equal(raw.sourceCommit,manifest.sourceCommit);
assert.equal(manifest.characterTreeVersion,raw.version);
const tree=buildTree(raw), nodes=Object.values(raw.nodes);
assert.equal(nodes.length,5592,'Missing official preview skill IDs');
assert.equal(tree.nodes.size,nodes.length);
assert.equal(tree.classes.length,10);
assert.equal(tree.ascendancies.length,26);
assert.equal(nodes.filter(n=>n.unlockConstraint?.ascendancy==='Oracle').length,197);
assert.equal(tree.nodes.get(5571)?.name,'The Unseen Path');
assert.equal(tree.nodes.get(5571)?.ascendancyName,'Oracle');
for(const n of nodes){
  assert.ok(Number.isFinite(n.x)&&Number.isFinite(n.y),'Invalid node coordinates: '+n.skill);
  assert.ok(raw.groups[n.group]?.nodes?.map(Number).includes(n.skill),'Group mismatch: '+n.skill);
  for(const c of n.connections)assert.ok(tree.nodes.has(c.id),'Broken edge: '+n.skill+' -> '+c.id);
  for(const opt of Object.values(n.options||{}))assert.ok(raw.skillOverrides[opt.id],'Missing class override: '+opt.id);
}
for(const c of tree.classes)assert.ok(tree.classStarts.has(c),'Missing class root: '+c);
for(const a of tree.ascendancies)assert.ok(tree.ascStarts.has(a.name),'Missing ascendancy root: '+a.name);
for(const [name,file,min] of [['Atlas','atlas.json',281],['Genesis','genesis.json',248]]){
  const x=read('data/'+file);
  assert.equal(Object.keys(x.passives).length,min,name+' unexpected 1.0 node count');
  assert.equal(manifest[name.toLowerCase()+'NodeCount'],min);
  const ids=new Set(Object.values(x.passives).map(n=>n.hash));
  const positioned=new Set(Object.values(x.groups).flatMap(g=>g.passives||[]).map(n=>n.hash));
  assert.ok([...ids].every(id=>positioned.has(id)),name+' missing node position');
  assert.ok(x.roots.every(id=>ids.has(id)),name+' missing root');
  assert.ok(Object.keys(x.groups).length>100&&x.roots.length>0,name+' incomplete geometry');
}
for(const file of ['index.html','assets/app.js','assets/tree-model.js','assets/renderer.js','assets/styles.css','assets/extra-model.js','assets/i18n.js','data/ko.json'])assert.ok(existsSync(file),'Required file missing: '+file);
assert.ok(Object.keys(read('data/ko.json').names).length>=900);
console.log('PASS: '+nodes.length+' official preview skill IDs, '+tree.classes.length+' classes, '+tree.ascendancies.length+' named ascendancies, 197 Oracle nodes.');

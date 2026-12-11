import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTree, applyClassOptions} from '../assets/tree-model.js';
import {choiceGroups, pointCost, validateAllocationRoute} from '../assets/allocation-rules.js';

const raw=JSON.parse(readFileSync(new URL('../data/tree.json',import.meta.url),'utf8'));
const tree=buildTree(raw);

test('1.0 preview culture choice retains its exact official options',()=>{
  const group=choiceGroups(tree).find(g=>g.parent===34566);
  assert.ok(group);
  assert.deepEqual(group.options.slice().sort((a,b)=>a-b),[37,1718,49874]);
  const ctx={mode:'ascendancy',ascendancy:'Master at Arms',visibleIds:new Set(tree.nodes.keys())};
  assert.equal(validateAllocationRoute(tree,new Set([37]),[1718],ctx).reason,'exclusiveChoice');
});
test('class-specific official override preserves graph ID and coordinates',()=>{
  const original=tree.nodes.get(1755);
  applyClassOptions(tree,'Witch');
  const changed=tree.nodes.get(1755);
  assert.equal(changed.overrideSkillId,31707);
  assert.equal(changed.name,'Spell and Minion Damage');
  assert.deepEqual([changed.id,changed.x,changed.y],[original.id,original.x,original.y]);
  applyClassOptions(tree,'Druid');
  assert.equal(tree.nodes.get(1755).name,original.name);
});

test('Sacred Unity is free only after all three real prerequisites',()=>{
  const sacred=tree.nodes.get(28254);
  assert.equal(sacred.isFreeAllocate,true);
  assert.deepEqual(sacred.unlockConstraint.nodes,[41401,62743,46070]);
  assert.equal(pointCost(sacred),0);
  const context={mode:'ascendancy',ascendancy:'Spirit Walker',visibleIds:new Set(tree.nodes.keys())};
  const missing=validateAllocationRoute(tree,new Set([41401,62743]),[28254],context);
  assert.equal(missing.reason,'prerequisite');
  assert.equal(missing.requiredId,46070);
  const ready=validateAllocationRoute(tree,new Set([41401,62743,46070]),[28254],context);
  assert.equal(ready.ok,true);
});

test('game Oracle nodes retain their exact The Unseen Path unlock prerequisite',()=>{
  const node=tree.nodes.get(479);
  assert.equal(node.unlockConstraint.ascendancy,'Oracle');
  assert.deepEqual(node.unlockConstraint.nodes,[5571]);
  const ctx={mode:'passive',ascendancy:'Oracle',visibleIds:new Set(tree.nodes.keys()),ascendancyAllocated:{Oracle:[5571]}};
  assert.equal(validateAllocationRoute(tree,new Set(),[479],ctx).ok,true);
  const denied=validateAllocationRoute(tree,new Set(),[479],{...ctx,ascendancyAllocated:{}});
  assert.equal(denied.reason,'prerequisite');
});

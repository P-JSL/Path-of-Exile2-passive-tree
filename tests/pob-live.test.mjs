import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonRows,numericMetrics,makePlanContext,makePlan} from '../assets/pob-live.js';
test('before and after preserve zero and missing values',()=>{
  assert.deepEqual(comparisonRows({Life:100,FullDPS:0,Armour:10},{Life:125,FullDPS:20}) ,[
    {key:'Life',before:100,after:125,delta:25,percent:25},
    {key:'FullDPS',before:0,after:20,delta:20,percent:null},
    {key:'Armour',before:10,after:null,delta:null,percent:null}]);
});
test('calculated metrics are finite numeric outputs only',()=>{
  assert.deepEqual(numericMetrics({Life:10,_internal:22,notNumber:'1'},{TotalEHP:20},{fullDps:0,mainSkillStats:{CritChance:25}}),{Life:10,TotalEHP:20,CritChance:25,FullDPS:0});
});
test('original override hashes and structural nodes are kept',()=>{
  const tree={classOptions:new Map([[1,{options:{Ranger:{id:9}}}]]),classStarts:new Map([['Ranger',100]]),ascStarts:new Map(),nodes:new Map([[1,{stats:['+5 to any Attribute']}],[2,{stats:[]}]])};
  const ctx=makePlanContext(tree,{className:'Ranger',ascendancy:'',ordinary:[1],specialized:[],spec:{nodeIds:[9,100]}});
  assert.deepEqual(makePlan(tree,ctx,[1,2],[],{1:'int'}),{ids:[2,9,100],attributes:{9:'int'},attributeIds:[9]});
});

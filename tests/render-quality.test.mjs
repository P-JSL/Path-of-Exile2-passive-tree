import test from 'node:test';
import assert from 'node:assert/strict';
import {useNormalNodeBatching,normalNodePaint,normalNodeRadius,oracleOverlayStyle,vectorNodeRadius,vectorNodePaint,canvasPixelRatio,VECTOR_PATH_LIMIT,nextVectorBatch} from '../assets/render-quality.js';

test('all positive zoom levels batch vector nodes when Path2D is supported',()=>{
  assert.equal(useNormalNodeBatching(0.04,false,true),true);
  assert.equal(useNormalNodeBatching(0.2,true,true),true);
  assert.equal(useNormalNodeBatching(0.2,false,true),true);
  assert.equal(useNormalNodeBatching(0.9,true,true),true);
  assert.equal(useNormalNodeBatching(0.02,true,false),false);
});
test('drawing style preserves selected allocation and oracle visual semantics',()=>{
  assert.deepEqual(normalNodePaint({hiddenOracle:false},false,false,false),{
    fill:'#111c2a',stroke:'#8194a3',alpha:1
  });
  assert.equal(normalNodePaint({hiddenOracle:false},true,true,false).alpha,0.3);
  assert.equal(normalNodePaint({hiddenOracle:true},false,true,true).alpha,0.55);
  assert.equal(normalNodePaint({hiddenOracle:false},true,false,false).fill,'#54d9b6');
});

test('Oracle overlay markers match ordinary passives at every zoom',()=>{
  for(const zoom of [.012,.02,.04,.065,.10,.19,.27,.28,.5,1.8]){
    const ordinary=normalNodeRadius(zoom), overlay=oracleOverlayStyle(zoom);
    assert.equal(overlay.radius,ordinary,'zoom='+zoom);
    assert.ok(overlay.lineWidth<=1.6);
    assert.ok(overlay.connectorWidth<=2.8);
    assert.equal(overlay.doubleRing,zoom>=.28 && ordinary>=5);
  }
  assert.equal(oracleOverlayStyle(.012).radius,1.2);
  assert.equal(oracleOverlayStyle(.04).radius,1.2);
  assert.equal(oracleOverlayStyle(.19).radius,3.99);
  assert.equal(oracleOverlayStyle(.012).doubleRing,false);
  assert.equal(oracleOverlayStyle(.7).doubleRing,true);
});


test('vector nodes retain category color, size, allocation and opacity',()=>{
  assert.equal(vectorNodePaint({category:'socket'},false,false,false).stroke,'#809df2');
  assert.equal(vectorNodePaint({category:'keystone'},false,false,false).stroke,'#edbb75');
  assert.equal(vectorNodePaint({category:'notable',hiddenOracle:true},true,false,true).alpha,.55);
  assert.equal(vectorNodePaint({category:'start'},true,false,false).stroke,'#6be0be');
  assert.equal(vectorNodeRadius('normal',.2),4.2);
  assert.equal(vectorNodeRadius('notable',.2),7.2);
  assert.ok(canvasPixelRatio(3,false,1920,1080)<1.3);
  assert.equal(canvasPixelRatio(3,true,390,844),1.5);
});

test('vector paths split without dropping geometry or allocating empty paths',()=>{
  const batches=[], make=()=>({items:[]});
  for(let i=0;i<5421;i++){
    const batch=nextVectorBatch(batches,make,true);
    batch.path.items.push(i);
    batch.inner.items.push(i);
  }
  assert.equal(batches.length,Math.ceil(5421/VECTOR_PATH_LIMIT));
  assert.ok(batches.every(b=>b.count<=VECTOR_PATH_LIMIT&&b.count===b.path.items.length));
  assert.deepEqual(batches.flatMap(b=>b.path.items),Array.from({length:5421},(_,i)=>i));
  assert.deepEqual(batches.flatMap(b=>b.inner.items),Array.from({length:5421},(_,i)=>i));
  const edges=[];
  for(let i=0;i<200;i++)nextVectorBatch(edges,make,false);
  assert.ok(edges.every(b=>b.inner===null));
  assert.equal(edges.reduce((sum,b)=>sum+b.count,0),200);
});

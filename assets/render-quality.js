/** Conservative low-detail mode for large PoE2 passive trees.
 * Retains every node and connection; reduces draw calls without hiding passives.
 */
export function useNormalNodeBatching(zoom, interacting, supportsPath2D) {
  return !!supportsPath2D && Number.isFinite(zoom) && zoom > 0;
}

/** Normal nodes share just a few combinations of colors and opacity. */
export function normalNodePaint(node, allocated, searchDimmed, oracleLocked) {
  return {
    fill: allocated ? '#54d9b6' : '#111c2a',
    stroke: allocated ? '#6be0be' : node.hiddenOracle ? '#a99bea' : '#8194a3',
    alpha: oracleLocked && node.hiddenOracle ? 0.55 : searchDimmed ? 0.3 : 1
  };
}


/**
 * Screen-space radius of a standard passive. Oracle comparison markers must
 * use the same radius, including at full-tree zoom, or hundreds of rings
 * overwhelm the actual node topology on mobile.
 */
export function normalNodeRadius(zoom) {
  return Math.max(1.2, Math.min(9, zoom * 21));
}

/** Scale emphasis with the tree rather than imposing fixed 7–17 px halos. */
export function oracleOverlayStyle(zoom) {
  const radius = normalNodeRadius(zoom);
  return {
    radius,
    lineWidth: Math.max(.8, Math.min(1.6, .75 + zoom * 2)),
    connectorWidth: Math.max(.65, Math.min(2.8, .9 + zoom * 2)),
    doubleRing: zoom >= .28 && radius >= 5
  };
}

/** Screen-space vector styles; no sprite loading or decoded image dependency. */
export function vectorNodeRadius(category,zoom){
  return category==='normal'?normalNodeRadius(zoom):Math.max(2.3,Math.min(15,zoom*36));
}
export function vectorNodePaint(node,allocated,dimmed,oracleLocked){
  const normal=normalNodePaint(node,allocated,dimmed,oracleLocked);
  const color=allocated?'#6be0be':node.hiddenOracle?'#a99bea':({
    keystone:'#edbb75',notable:'#d4b16a',start:'#fff0b6',socket:'#809df2'
  }[node.category]||'#8194a3');
  return {...normal,stroke:color,lineWidth:node.category==='normal'?.9:1.8,inner:allocated?'#10241c':color+'b0'};
}
/** Cap backing-store pixels on large/high-DPI screens while retaining CSS coordinates. */
export function canvasPixelRatio(deviceRatio,touch,width,height){
  const limit=Math.sqrt(3000000/Math.max(1,width*height));
  return Math.max(.5,Math.min(deviceRatio||1,touch?1.5:2,limit));
}

/** Limit the complexity of each native vector path; giant paths can make
 * canvas stroke tessellation disproportionately expensive at overview zoom.
 * All geometry is retained, including curved connections and node interiors.
 */
export const VECTOR_PATH_LIMIT=96;
export function nextVectorBatch(batches, createPath, withInner=false, limit=VECTOR_PATH_LIMIT){
  let batch=batches[batches.length-1];
  if(!batch||batch.count>=limit){
    batch={path:createPath(),inner:withInner?createPath():null,count:0};
    batches.push(batch);
  }
  batch.count++;
  return batch;
}

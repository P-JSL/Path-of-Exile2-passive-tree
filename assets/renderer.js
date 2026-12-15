import { getBounds } from './tree-model.js';
import { clampTreeViewport } from './viewport-limits.js';
import { ViewportIndex } from './spatial-index.js';
import { useNormalNodeBatching, vectorNodePaint, vectorNodeRadius, oracleOverlayStyle, canvasPixelRatio, VECTOR_PATH_LIMIT, nextVectorBatch } from './render-quality.js';
import { percentile95, pushFrameSample } from './perf-diagnostics.js';
import { drawAtlasFrame, loadClassArt } from './visual-assets.js';

export class TreeRenderer {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!this.ctx) throw new Error('Canvas 2D를 지원하지 않는 브라우저입니다.');
    this.callbacks = callbacks;
    this.nodes = [];
    this.edges = [];
    this.nodeMap = new Map();
    this.viewportIndex = null;
    this.isInteracting = false;
    this.allocated = new Set();
    this.zoom = .03; this.centerX = 0; this.centerY = 0;
    this.width = 0; this.height = 0; this.selectedId = null; this.searchMatches = new Set(); this.searchActive = false; this.previewPath = new Set();
    this.pointerMap = new Map(); this.pointerStart = null; this.pinchStart = null;
    this.isTouch = window.matchMedia('(pointer:coarse)').matches;
    this.pendingDraw = false;
    this.perfDebug = new URLSearchParams(window.location.search).get('perf') === '1';
    // A/B mode is restricted to the existing diagnostic URL, never normal use.
    this.vectorPathLimit = this.perfDebug && new URLSearchParams(window.location.search).get('batch') === 'unbounded' ? Number.MAX_SAFE_INTEGER : VECTOR_PATH_LIMIT;
    this.perfDurations = [];
    this.perfDrawCount = 0;
    this.perfIntervals = [];
    this.perfLastTimestamp = 0;
    this.perfLastReport = 0;
    this.perfHud = null;
    if (this.perfDebug) {
      this.perfHud = document.createElement('div');
      this.perfHud.className = 'perf-hud';
      this.perfHud.setAttribute('role','status');
      this.perfHud.textContent = 'Measuring visible canvas redraws…';
      canvas.parentElement.append(this.perfHud);
    }
    this.classArt = null;
    this.className = null;
    this.classStart = null;
    this.mode = 'passive';
    this.backgroundCache = new Map();
    // Passive nodes are always vector shapes. Never fetch or decode node icon/frame atlases.
    this.attachEvents();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
  }
  setScene(nodes, allEdges, options = {}) {
    this.nodes = nodes;
    this.nodeMap = new Map(nodes.map(n => [n.id, n]));
    // Keep the same world bounds for Oracle ON/OFF. Otherwise hiding nodes
    // near an outer boundary can clamp the camera and move the user's view.
    const comparisonNodes = options.oracleDifference?.nodes || [];
    this.worldBounds = getBounds(comparisonNodes.length ? [...nodes, ...comparisonNodes] : nodes, 400);
    // Long-distance logical links (class → separate ascendancy tree, Pathfinder portals)
    // are not visible map connectors. Keep them in the model for path logic.
    this.edges = allEdges.filter(e => {
      const a = this.nodeMap.get(e.a), b = this.nodeMap.get(e.b);
      return a && b && Math.hypot(a.x - b.x, a.y - b.y) <= 3000;
    });
    this.orbitRadii = options.orbitRadii ?? [];
    this.edgeGeometry = new Map(this.edges.map(edge => {
      const a=this.nodeMap.get(edge.a), b=this.nodeMap.get(edge.b);
      const radius=this.orbitRadii[a.orbit] || 0;
      const curved=!!(edge.orbit && a.group === b.group && a.orbit === b.orbit &&
        Number.isFinite(a.groupX) && Number.isFinite(a.groupY) && radius > 0);
      let start=0, sweep=0;
      if (curved) {
        start=Math.atan2(a.y-a.groupY,a.x-a.groupX);
        sweep=Math.atan2(b.y-a.groupY,b.x-a.groupX)-start;
        if(sweep>Math.PI) sweep-=Math.PI*2;
        if(sweep< -Math.PI) sweep+=Math.PI*2;
      }
      return [edge,{a,b,curved,radius,start,sweep}];
    }));
    this.viewportIndex = new ViewportIndex(this.nodes, this.edges, this.nodeMap, this.orbitRadii);
    this.mode = options.mode || 'passive';
    this.classStart = options.classStart ?? null;
    this.loadBackground(options.className);
    this.allocated = options.allocated ?? new Set();
    this.rootIds = new Set(Array.isArray(options.rootId) ? options.rootId : [options.rootId]);
    this.weaponSet1 = options.weaponSet1 ?? new Set();
    this.weaponSet2 = options.weaponSet2 ?? new Set();
    this.socketedJewelIds = options.socketedJewelIds ?? new Set();
    this.lockedOracle = !!options.lockedOracle;
    this.selectedId = options.selectedId ?? null;
    this.localizeName = options.localizeName ?? (n => n.name);
    this.searchMatches = options.searchMatches ?? new Set();
    this.searchActive = !!options.searchActive;
    this.previewPath = options.previewPath ?? new Set();
    // These positions are derived from the full original GGG graph, including
    // hidden Oracle nodes currently omitted from the interactive scene.
    this.oracleDifference = options.oracleDifference ?? null;
    this.oracleShown = !!options.oracleShown;
    this.oracleComparison = !!options.oracleComparison;
    if (options.preserveViewport) {
      this.constrainView();
      this.schedule();
    } else this.fitAll();
  }
  loadBackground(className) {
    if (!className || className === this.className) return;
    this.className = className;
    this.classArt = null;
    if (!this.backgroundCache.has(className)) {
      this.backgroundCache.set(className, loadClassArt(className)
        .catch(error => { console.warn('Class artwork unavailable:', error); return null; }));
    }
    void this.backgroundCache.get(className).then(art => {
      if (this.className === className) { this.classArt = art; this.schedule(); }
    });
  }
  drawClassBackground() {
    if (this.mode !== 'passive' || !this.classArt || !this.classStart) return;
    const root = this.nodeMap.get(this.classStart);
    if (!root) return;
    const center = this.toScreen(root.x, root.y);
    const size = 2100 * this.zoom;
    if (size < 22) return;
    const name = 'class' + this.className + ':Class0';
    this.ctx.save();
    this.ctx.globalAlpha = .84;
    drawAtlasFrame(this.ctx, this.classArt, name, center.x, center.y, size);
    this.ctx.restore();
  }
  update(options = {}) {
    if (options.allocated) this.allocated = options.allocated;
    if ('selectedId' in options) this.selectedId = options.selectedId;
    if ('lockedOracle' in options) this.lockedOracle = options.lockedOracle;
    if ('searchMatches' in options) this.searchMatches = options.searchMatches;
    if ('searchActive' in options) this.searchActive = !!options.searchActive;
    if ('previewPath' in options) this.previewPath = options.previewPath;
    if ('weaponSet1' in options) this.weaponSet1 = options.weaponSet1 ?? new Set();
    if ('weaponSet2' in options) this.weaponSet2 = options.weaponSet2 ?? new Set();
    if ('socketedJewelIds' in options) this.socketedJewelIds = options.socketedJewelIds ?? new Set();
    if ('oracleComparison' in options) this.oracleComparison = !!options.oracleComparison;
    if ('oracleShown' in options) this.oracleShown = !!options.oracleShown;
    if (options.localizeName) this.localizeName = options.localizeName;
    this.schedule();
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || (this.width === rect.width && this.height === rect.height)) return;
    const prevWidth = this.width;
    this.width = rect.width; this.height = rect.height;
    this.constrainView();
    const dpr = canvasPixelRatio(window.devicePixelRatio || 1, this.isTouch, rect.width, rect.height);
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!prevWidth && this.nodes.length) this.fitAll(); else this.schedule();
  }
  fitAll() {
    // An explicitly requested overview also includes ghost Oracle positions.
    const nodes = this.oracleComparison && this.oracleDifference?.nodes?.length
      ? [...this.nodes, ...this.oracleDifference.nodes] : this.nodes;
    const box = getBounds(nodes, 600);
    this.centerX = (box.minX + box.maxX) / 2;
    this.centerY = (box.minY + box.maxY) / 2;
    if (this.width && this.height) {
      this.zoom = Math.max(.012, Math.min(1.8, Math.min((this.width - 35) / Math.max(box.maxX - box.minX, 1), (this.height - 35) / Math.max(box.maxY - box.minY, 1))));
    }
    this.constrainView();
    this.schedule();
  }
  constrainView() {
    const p = clampTreeViewport(this.worldBounds, this.centerX, this.centerY,
      this.width, this.height, this.zoom);
    this.centerX = p.x; this.centerY = p.y;
  }
  focus(x, y, zoom = null) {
    this.centerX = x; this.centerY = y;
    if (zoom !== null) this.zoom = Math.max(.012, Math.min(3, zoom));
    this.constrainView();
    this.schedule();
  }
  zoomBy(factor, px = this.width / 2, py = this.height / 2) {
    const point = this.toWorld(px, py);
    this.zoom = Math.max(.012, Math.min(3, this.zoom * factor));
    this.centerX = point.x - (px - this.width / 2) / this.zoom;
    this.centerY = point.y - (py - this.height / 2) / this.zoom;
    this.constrainView();
    this.schedule();
  }
  toWorld(px, py) { return { x: this.centerX + (px - this.width / 2) / this.zoom, y: this.centerY + (py - this.height / 2) / this.zoom }; }
  toScreen(x, y) { return { x: (x - this.centerX) * this.zoom + this.width / 2, y: (y - this.centerY) * this.zoom + this.height / 2 }; }
  nearest(px, py) {
    const target = this.toWorld(px, py);
    const limit = (this.isTouch ? 20 : 13) / this.zoom;
    return this.viewportIndex?.nearest(target.x, target.y, limit) ?? null;
  }
  schedule() {
    if (this.pendingDraw) return;
    this.pendingDraw = true;
    requestAnimationFrame(timestamp => {
      this.pendingDraw = false;
      if (!this.perfDebug) { this.draw(); return; }
      const started = performance.now();
      this.draw();
      this.recordFrame(timestamp, performance.now() - started);
    });
  }
  recordFrame(timestamp, drawMs) {
    pushFrameSample(this.perfDurations, drawMs);
    this.perfDrawCount++;
    if(this.perfHud){
      this.perfHud.dataset.drawCount=String(this.perfDrawCount);
      this.perfHud.dataset.drawP95=String(percentile95(this.perfDurations));
    }
    const delta = timestamp - this.perfLastTimestamp;
    if (this.perfLastTimestamp && delta > 0 && delta < 250)
      pushFrameSample(this.perfIntervals, delta);
    this.perfLastTimestamp = timestamp;
    if (timestamp - this.perfLastReport < 1000 || !this.perfHud) return;
    this.perfLastReport = timestamp;
    const drawP95 = percentile95(this.perfDurations);
    const intervalP95 = percentile95(this.perfIntervals);
    const fps = intervalP95 === null ? '—' : String(Math.round(1000 / intervalP95));
    this.perfHud.textContent = 'Draw P95 ' + (drawP95 === null ? '—' : drawP95.toFixed(1)) +
      ' ms · interval P95 ' + (intervalP95 === null ? '—' : intervalP95.toFixed(1)) +
      ' ms · approx ' + fps + ' FPS';
  }
  draw() {
    const { ctx, width: w, height: h } = this;
    if (!w || !h || !this.viewportIndex) return;
    ctx.fillStyle = '#0c1420'; ctx.fillRect(0, 0, w, h);
    const left = this.centerX - w / (2 * this.zoom), right = this.centerX + w / (2 * this.zoom);
    const top = this.centerY - h / (2 * this.zoom), bottom = this.centerY + h / (2 * this.zoom);
    // Subtle grid follows world coordinates, without expensive DOM elements.
    const step = Math.pow(2, Math.ceil(Math.log2(80 / this.zoom)));
    if (step < 20000) {
      ctx.lineWidth = 1; ctx.strokeStyle = '#2231414a'; ctx.beginPath();
      for (let x = Math.ceil(left / step) * step; x < right; x += step) { let v = this.toScreen(x, 0).x; ctx.moveTo(v, 0); ctx.lineTo(v, h); }
      for (let y = Math.ceil(top / step) * step; y < bottom; y += step) { let v = this.toScreen(0, y).y; ctx.moveTo(0, v); ctx.lineTo(w, v); }
      ctx.stroke();
    }
    this.drawClassBackground();
    // Each connection uses actual source and target skill IDs; nonzero orbit edges curve.
    const d = this.zoom;
    const margin = 36 / d;
    const offsetX = w / 2 - this.centerX * d, offsetY = h / 2 - this.centerY * d;
    ctx.lineWidth = Math.max(.65, Math.min(2.8, .9 + d * 2));
    // Combine same-color connectors into a few strokes per frame instead of
    // issuing thousands of expensive Canvas stroke() calls on every pan.
    const edgePaths = typeof Path2D === 'undefined' ? null : new Map();
    for (const edge of this.viewportIndex.visibleEdges(left, top, right, bottom, margin)) {
      const {a,b,curved,radius,start,sweep}=this.edgeGeometry.get(edge);
      if (!curved && ((a.x < left - margin && b.x < left - margin) ||
        (a.x > right + margin && b.x > right + margin) ||
        (a.y < top - margin && b.y < top - margin) ||
        (a.y > bottom + margin && b.y > bottom + margin))) continue;
      const px=a.x*d+offsetX, py=a.y*d+offsetY, qx=b.x*d+offsetX, qy=b.y*d+offsetY;
      const activated = (this.allocated.has(a.id) || this.rootIds.has(a.id)) && (this.allocated.has(b.id) || this.rootIds.has(b.id));
      const selected = a.id === this.selectedId || b.id === this.selectedId;
      // Unallocated edges stay understated at full-tree zoom; active/selected paths stand out.
      const route = (this.previewPath.has(a.id) && this.previewPath.has(b.id));
      const style = route ? '#e2b868' : activated ? '#69baa9' : selected ? '#b8a174bb' : this.searchActive ? '#465b6f2a' : a.hiddenOracle || b.hiddenOracle ? '#69618a55' : '#66788e54';
      let path;
      if (edgePaths) {
        let batches=edgePaths.get(style);
        if(!batches){batches=[];edgePaths.set(style,batches);}
        path=nextVectorBatch(batches,()=>new Path2D(),false,this.vectorPathLimit).path;
      } else { path = ctx; ctx.strokeStyle = style; ctx.beginPath(); }
      path.moveTo(px,py);
      if (curved) path.arc(a.groupX*d+offsetX,a.groupY*d+offsetY,radius*d,start,start+sweep,sweep<0);
      else path.lineTo(qx,qy);
      if (!edgePaths) ctx.stroke();
    }
    if (edgePaths) for (const [style, batches] of edgePaths) {
      ctx.strokeStyle = style;
      for(const {path} of batches)ctx.stroke(path);
    }
    const visible = [];
    for (const n of this.viewportIndex.visibleNodes(left, top, right, bottom, margin)) {
      if (n.x < left - margin || n.x > right + margin || n.y < top - margin || n.y > bottom + margin) continue;
      visible.push(n);
    }
    if (useNormalNodeBatching(d, this.isInteracting, typeof Path2D !== 'undefined'))
      this.drawVectorNodesBatched(visible,offsetX,offsetY);
    else for (const n of visible) this.drawNode(n);
    this.drawOracleDifferenceOverlay(left,top,right,bottom);
  }
  /**
   * Source-exact Oracle differences: highlighted real nodes when enabled,
   * dashed, non-interactive ghost positions when hidden.
   * No camera changes, fake graph links, or allocation side effects.
   */
  drawOracleDifferenceOverlay(left,top,right,bottom) {
    const diff = this.oracleDifference;
    if (!this.oracleComparison || this.mode !== 'passive' || !diff?.nodes.length) return;
    const ctx = this.ctx, showing = this.oracleShown;
    const marker = oracleOverlayStyle(this.zoom);
    ctx.save();
    ctx.globalAlpha = showing ? .9 : .64;
    // Match the ordinary passive connector at the current zoom. Fixed
    // 2.6px purple edges used to dominate the full-tree overview.
    ctx.lineWidth = marker.connectorWidth;
    ctx.strokeStyle = showing ? '#de83ff' : '#a68bcc';
    if (!showing) ctx.setLineDash([5,5]);
    ctx.beginPath();
    for (const edge of diff.edges) {
      const a = edge.from, b = edge.to;
      if (!a || !b) continue;
      if ((a.x < left - 450 && b.x < left - 450) ||
          (a.x > right + 450 && b.x > right + 450) ||
          (a.y < top - 450 && b.y < top - 450) ||
          (a.y > bottom + 450 && b.y > bottom + 450)) continue;
      const p = this.toScreen(a.x,a.y), q = this.toScreen(b.x,b.y);
      const radius = (this.orbitRadii[a.orbit] || 0) * this.zoom;
      const orbit = edge.orbit && a.group === b.group && a.orbit === b.orbit &&
        Number.isFinite(a.groupX) && Number.isFinite(a.groupY) && radius > 0;
      if (orbit) {
        const center = this.toScreen(a.groupX,a.groupY);
        const start = Math.atan2(p.y-center.y,p.x-center.x);
        const end = Math.atan2(q.y-center.y,q.x-center.x);
        let sweep = end-start;
        if (sweep > Math.PI) sweep -= Math.PI*2;
        if (sweep < -Math.PI) sweep += Math.PI*2;
        ctx.moveTo(p.x,p.y);
        ctx.arc(center.x,center.y,radius,start,start+sweep,sweep<0);
      } else { ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y); }
    }
    ctx.stroke();
    for (const node of diff.nodes) {
      if (node.x < left-120 || node.x > right+120 || node.y < top-120 || node.y > bottom+120) continue;
      const p = this.toScreen(node.x,node.y);
      const radius = marker.radius;
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);
      ctx.lineWidth = marker.lineWidth;
      ctx.strokeStyle = showing ? '#e5a2ff' : '#c6a6dd';
      ctx.stroke();
      // Close zoom may show an inner accent; overview zoom draws exactly
      // one ordinary-size node ring, never an oversized double halo.
      if (showing && marker.doubleRing) {
        ctx.beginPath();ctx.arc(p.x,p.y,radius * .52,0,Math.PI*2);
        ctx.lineWidth = marker.lineWidth * .8;
        ctx.strokeStyle = '#b651f3';ctx.stroke();
      }
    }
    ctx.restore();
  }
  /** Batch ordinary and special vector nodes by paint. Draw interactive rings last. */
  drawVectorNodesBatched(nodes,offsetX,offsetY) {
    const groups = new Map(), paints=new Map(), individual = [], labels = [];
    const zoom=this.zoom, ctx=this.ctx;
    const radii={normal:vectorNodeRadius('normal',zoom),special:vectorNodeRadius('notable',zoom)};
    for (const node of nodes) {
      const allocated=this.allocated.has(node.id);
      // Preserve exact selection, search, route, weapon and socket marker behavior.
      if (node.id===this.selectedId || this.searchMatches.has(node.id) || this.previewPath.has(node.id) ||
          (allocated && zoom>=.09 && (this.weaponSet1.has(node.id)||this.weaponSet2.has(node.id))) ||
          (zoom>=.065 && this.socketedJewelIds.has(node.id))) {
        individual.push(node); continue;
      }
      const radius=node.category==='normal'?radii.normal:radii.special;
      const flags=(allocated?1:0)|(node.hiddenOracle?2:0);
      const styleKey=node.category+':'+flags;
      let group=paints.get(styleKey);
      if(!group){
        const paint=vectorNodePaint(node,allocated,this.searchActive&&!allocated,this.lockedOracle);
        const key=[paint.fill,paint.stroke,paint.alpha,paint.lineWidth,radius,node.category==='socket',paint.inner].join(':');
        group=groups.get(key);
        if(!group){group={batches:[],paint};groups.set(key,group);}
        paints.set(styleKey,group);
      }
      const batch=nextVectorBatch(group.batches,()=>new Path2D(),node.category!=='normal'&&radius>=4.5,this.vectorPathLimit);
      const x=node.x*zoom+offsetX,y=node.y*zoom+offsetY;
      if(node.category==='socket')batch.path.rect(x-radius,y-radius,radius*2,radius*2);
      else{batch.path.moveTo(x+radius,y);batch.path.arc(x,y,radius,0,Math.PI*2);}
      if(batch.inner){batch.inner.moveTo(x+radius*.44,y);batch.inner.arc(x,y,radius*.44,0,Math.PI*2);}
      if(zoom>=.2 && !this.isInteracting && (node.category==='keystone'||node.category==='start'))labels.push({node,x,y,radius,alpha:group.paint.alpha});
    }
    ctx.save();
    for(const {batches,paint} of groups.values()){
      ctx.globalAlpha=paint.alpha;ctx.lineWidth=paint.lineWidth;ctx.fillStyle=paint.fill;ctx.strokeStyle=paint.stroke;
      for(const {path} of batches)ctx.fill(path);
      for(const {path} of batches)ctx.stroke(path);
      if(batches[0]?.inner){ctx.fillStyle=paint.inner;for(const {inner} of batches)ctx.fill(inner);}
    }
    if(labels.length){
      ctx.font='11px sans-serif';ctx.textAlign='center';ctx.fillStyle='#e9dbbb';
      for(const {node,x,y,radius,alpha} of labels){ctx.globalAlpha=alpha;ctx.fillText(this.localizeName(node),x,y-radius-10);}
    }
    ctx.restore();
    for(const node of individual)this.drawNode(node);
  }
  drawNode(n) {
    const ctx = this.ctx, p = this.toScreen(n.x, n.y);
    const noteworthy = n.category !== 'normal';
    const radius = vectorNodeRadius(n.category,this.zoom);
    const allocated = this.allocated.has(n.id), highlighted = n.id === this.selectedId;
    const activeSearch = this.searchMatches.has(n.id), previewed = this.previewPath.has(n.id);
    const locked = this.lockedOracle && n.hiddenOracle;
    const color = allocated ? '#6be0be' : n.hiddenOracle ? '#a99bea' : n.category === 'keystone' ? '#edbb75' : n.category === 'notable' ? '#d4b16a' : n.category === 'start' ? '#fff0b6' : n.category === 'socket' ? '#809df2' : '#8194a3';
    if (highlighted || activeSearch) {
      ctx.beginPath(); ctx.arc(p.x, p.y, radius + (highlighted ? 7 : 4), 0, Math.PI * 2);
      ctx.fillStyle = highlighted ? '#ead19750' : '#7fbdd12d'; ctx.fill();
      ctx.strokeStyle = highlighted ? '#f7d78f' : '#96d1f1'; ctx.lineWidth = highlighted ? 2 : 1.2; ctx.stroke();
    }
    const dimmed = this.searchActive && !activeSearch && !highlighted && !allocated && !previewed;
    ctx.globalAlpha = locked ? .55 : dimmed ? .30 : 1;
    ctx.fillStyle = allocated ? '#54d9b6' : '#111c2a';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(.8, noteworthy ? 1.8 : .9);
    ctx.beginPath();
    if (n.category === 'socket') ctx.rect(p.x - radius, p.y - radius, radius * 2, radius * 2);
    else ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (noteworthy && radius >= 4.5) { ctx.beginPath(); ctx.arc(p.x, p.y, radius * .44, 0, Math.PI * 2); ctx.fillStyle = allocated ? '#10241c' : color + 'b0'; ctx.fill(); }
    if (this.zoom >= .2 && !this.isInteracting && (n.category === 'keystone' || n.category === 'start')) {
      ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#e9dbbb'; ctx.fillText(this.localizeName(n), p.x, p.y - radius - 10);
    }
    ctx.globalAlpha = 1;
    this.drawWeaponSetRing(n, p, radius, allocated);
    this.drawSocketedJewelRing(n, p, radius);
    if (activeSearch || highlighted || previewed) this.drawSearchOutline(p, radius, highlighted, previewed);
  }
  drawSearchOutline(position, radius, selected, previewed = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(position.x, position.y, radius + (selected ? 9 : 7), 0, Math.PI * 2);
    ctx.lineWidth = selected ? 3 : 2.2;
    ctx.strokeStyle = selected ? '#ffe3a0' : previewed ? '#62e4c5' : '#ffd567';
    // Solid rings are readable without expensive per-node shadow rasterization.
    ctx.stroke();
    ctx.restore();
  }
  drawSocketedJewelRing(n, position, radius) {
    if (!this.socketedJewelIds.has(n.id) || this.zoom < .065) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(position.x, position.y, radius + 10, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#bf9af2';
    ctx.stroke();
    ctx.restore();
  }
  drawWeaponSetRing(n, position, radius, allocated) {
    if (!allocated || this.zoom < .09) return;
    const first = this.weaponSet1.has(n.id), second = this.weaponSet2.has(n.id);
    if (!first && !second) return;
    const ctx = this.ctx;
    const ringRadius = radius + 5;
    ctx.save();
    ctx.lineWidth = 2.3;
    if (first && second) {
      ctx.strokeStyle = '#e2bb78';
      ctx.beginPath(); ctx.arc(position.x, position.y, ringRadius, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.strokeStyle = '#b6a0ff';
      ctx.beginPath(); ctx.arc(position.x, position.y, ringRadius, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    } else {
      ctx.strokeStyle = first ? '#e2bb78' : '#b6a0ff';
      ctx.beginPath(); ctx.arc(position.x, position.y, ringRadius, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  eventPosition(event) { const b = this.canvas.getBoundingClientRect(); return { x: event.clientX - b.left, y: event.clientY - b.top }; }
  attachEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      e.preventDefault(); c.setPointerCapture(e.pointerId);
      this.isInteracting = true;
      const p = this.eventPosition(e); this.pointerMap.set(e.pointerId, p);
      if (this.pointerMap.size === 1) this.pointerStart = { ...p, centerX: this.centerX, centerY: this.centerY, moved: false };
      if (this.pointerMap.size === 2) {
        const [a, b] = [...this.pointerMap.values()];
        this.pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom, point: this.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
        this.pointerStart = null;
      }
    });
    c.addEventListener('pointermove', e => {
      if (!this.pointerMap.has(e.pointerId)) return;
      e.preventDefault(); const p = this.eventPosition(e);
      this.pointerMap.set(e.pointerId, p);
      if (this.pointerMap.size === 2 && this.pinchStart) {
        const [a, b] = [...this.pointerMap.values()];
        const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        this.zoom = Math.min(3, Math.max(.012, this.pinchStart.zoom * dist / Math.max(1, this.pinchStart.dist)));
        const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
        this.centerX = this.pinchStart.point.x - (midX - this.width / 2) / this.zoom;
        this.centerY = this.pinchStart.point.y - (midY - this.height / 2) / this.zoom;
        this.constrainView();
        this.schedule();
      } else if (this.pointerMap.size === 1 && this.pointerStart) {
        const dx = p.x - this.pointerStart.x, dy = p.y - this.pointerStart.y;
        if (Math.hypot(dx, dy) > 7) this.pointerStart.moved = true;
        this.centerX = this.pointerStart.centerX - dx / this.zoom;
        this.centerY = this.pointerStart.centerY - dy / this.zoom;
        this.constrainView();
        this.schedule();
      }
    });
    const end = e => {
      if (!this.pointerMap.has(e.pointerId)) return;
      const position = this.eventPosition(e), clicked = this.pointerMap.size === 1 && this.pointerStart && !this.pointerStart.moved;
      this.pointerMap.delete(e.pointerId);
      if (!this.pointerMap.size) {
        this.pinchStart = null; this.pointerStart = null; this.isInteracting = false;
        this.schedule();
      } else {
        // After a two-finger pinch, the remaining finger can keep panning.
        const remaining = [...this.pointerMap.values()][0];
        this.pinchStart = null;
        this.pointerStart = { ...remaining, centerX: this.centerX, centerY: this.centerY, moved: true };
      }
      if (clicked && e.type === 'pointerup') this.callbacks.onSelect(this.nearest(position.x, position.y), e);
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', e => {
      e.preventDefault(); const p = this.eventPosition(e); this.zoomBy(Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * .002), p.x, p.y);
    }, { passive: false });
    c.addEventListener('dblclick', e => { e.preventDefault(); const p = this.eventPosition(e); this.zoomBy(1.8, p.x, p.y); });
    c.addEventListener('contextmenu', e => e.preventDefault());
  }
}

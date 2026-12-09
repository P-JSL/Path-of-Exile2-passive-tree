// Standalone guide: no tree-planner state or dependencies.
export function freezeEstimate({damage, buildup, hitMultiplier, buildupMultiplier, thresholdLess, hitRate, targetTime, firstHitDelay}) {
  const values = [damage,buildup,hitMultiplier,buildupMultiplier,thresholdLess,hitRate,targetTime,firstHitDelay];
  if (!values.every(Number.isFinite) || damage <= 0 || buildup <= 0 || buildup > 100 || hitMultiplier <= 0 || buildupMultiplier <= 0 || thresholdLess < 0 || thresholdLess >= 100 || hitRate <= 0 || targetTime <= 0 || firstHitDelay < 0) return null;
  const factor = buildupMultiplier / (1-thresholdLess/100);
  const perHit = Math.min(100, buildup*hitMultiplier*factor);
  if (!Number.isFinite(perHit) || perHit <= 0) return null;
  const hits = Math.ceil(100/perHit);
  const time = firstHitDelay+(hits-1)/hitRate;
  const available = targetTime < firstHitDelay ? 0 : 1+Math.floor((targetTime-firstHitDelay)*hitRate+1e-9);
  const required = available ? damage*100/(available*buildup*factor) : null;
  if (![hits,time,available].every(Number.isFinite) || (required!==null && !Number.isFinite(required))) return null;
  return {perHit,hits,time,available,required};
}
export function resistEstimate({resistance,frozenShare,exposure,rareBonus}) {
  if (![resistance,frozenShare,exposure,rareBonus].every(Number.isFinite) || resistance<0 || resistance>75 || frozenShare<0 || frozenShare>100 || exposure<0 || exposure>60 || rareBonus<0 || rareBonus>100) return null;
  const normal=1-resistance/100;
  const rare=(normal+exposure/100)*(1+rareBonus/100);
  const pand=normal+2*resistance/100*frozenShare/100;
  const breakEven=rare<=normal?0:resistance>0?(rare-normal)/(2*resistance/100)*100:Infinity;
  return {rare,pand,breakEven};
}
export function initStorm(doc,storage) {
  const $=id=>doc.getElementById(id);
  const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
  const value=id=>{const el=$(id); return el.value.trim()===''?NaN:Number(el.value);};
  const freezeIds=['base-hit','base-build','hit-mult','build-mult','threshold-less','hit-rate','target-time','travel-time'];
  const resIds=['resist','frozen-share','exposure','rare-bonus'];
  function updateFreeze(){
    const [damage,buildup,hitMultiplier,buildupMultiplier,thresholdLess,hitRate,targetTime,firstHitDelay]=freezeIds.map(value);
    const r=freezeEstimate({damage,buildup,hitMultiplier,buildupMultiplier,thresholdLess,hitRate,targetTime,firstHitDelay});
    $('result-build').textContent=r?fmt(r.perHit)+'%':'—';
    $('result-hits').textContent=r?fmt(r.hits)+'회':'—';
    $('result-time').textContent=r?fmt(r.time)+'초':'—';
    $('result-damage').textContent=r?(r.required===null?'시간 내 명중 불가':Math.ceil(r.required).toLocaleString('ko-KR')):'—';
    $('freeze-status').textContent=!r?'입력 범위를 확인하세요.':r.required===null?'목표 시간이 첫 명중 도달보다 짧습니다.':r.time<=targetTime?'현재 가정에서 목표 동결 시간 충족':'현재 가정에서 목표 동결 시간 미충족';
  }
  function updateResist(){
    const [resistance,frozenShare,exposure,rareBonus]=resIds.map(value);
    const r=resistEstimate({resistance,frozenShare,exposure,rareBonus});
    $('rare-result').textContent=r?fmt(r.rare*100)+'%':'—';
    $('pand-result').textContent=r?fmt(r.pand*100)+'%':'—';
    $('break-even').textContent=r?(r.breakEven>100?'도달 불가':fmt(r.breakEven)+'%'):'—';
  }
  freezeIds.forEach(id=>$(id).addEventListener('input',updateFreeze));
  resIds.forEach(id=>$(id).addEventListener('input',updateResist));
  updateFreeze();updateResist();
  const key='exile-tree:frost-storm:checks:v1';
  const boxes=Array.from(doc.querySelectorAll('[data-storm-check]'));
  const unavailable=()=>$('storm-storage').textContent='브라우저 저장소를 사용할 수 없어 현재 화면에서만 체크 상태가 유지됩니다.';
  function render(){
    const done=boxes.filter(b=>b.checked).map(b=>b.dataset.stormCheck);
    $('storm-count').textContent=done.length+' / '+boxes.length;
    $('storm-progress').max=boxes.length;$('storm-progress').value=done.length;
    return done;
  }
  function save(){const done=render();try{storage().setItem(key,JSON.stringify(done));}catch{unavailable();}}
  try{const saved=JSON.parse(storage().getItem(key)||'[]');if(Array.isArray(saved))boxes.forEach(b=>{b.checked=saved.includes(b.dataset.stormCheck);});}catch{unavailable();}
  render();
  boxes.forEach(b=>b.addEventListener('change',save));
  $('storm-reset').addEventListener('click',()=>{boxes.forEach(b=>{b.checked=false;});save();});
}
if(typeof document!=='undefined')initStorm(document,()=>localStorage);

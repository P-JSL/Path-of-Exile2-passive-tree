// Independent comparison model; values are assumptions, not live game measurements.
export function compareCold(v) {
  const ranges={mana:[1,50000],speed:[0,500],directInf:[0,100],autoInf:[0,100],autoRate:[0,10],opportunity:[1,100],common:[.01,10000],cost:[1,500],regen:[0,50000],other:[0,50000],gen:[0,50],preserve:[0,99]};
  if(!Object.entries(ranges).every(([k,[min,max]])=>Number.isFinite(v[k])&&v[k]>=min&&v[k]<=max))return null;
  const s=1+v.speed/100, direct=s, bolt=s/.8, auto=v.autoRate;
  const a=(163.5+396.5*v.directInf/100)*direct;
  const b=180*bolt+(163.5+396.5*v.autoInf/100)*auto;
  const arch=1+v.mana*(v.quality?.0005:.0004);
  const extra=v.mana*(v.quality?.081:.061), cost=v.cost/100;
  const dps=[a,b,b*arch*v.opportunity/100,a*arch*v.opportunity/100];
  const mana=[74*direct,(59*bolt+74*auto),((59+extra)*bolt+(74+extra)*auto),(74+extra)*direct].map(x=>x*cost+v.other);
  const demands=[direct,auto,auto,direct].map(n=>n*(1-v.preserve/100));
  const rows=dps.map((d,i)=>({dps:d*v.common,mana:mana[i],seconds:mana[i]>v.regen?v.mana/(mana[i]-v.regen):Infinity,demand:demands[i],share:demands[i]>0?Math.min(1,v.gen/demands[i]):null}));
  return {rows,warning:rows[0].share<v.directInf/100||(rows[1].share!==null&&rows[1].share<v.autoInf/100)};
}
export function initCold(doc,storage){
  const fields=Array.from(doc.querySelectorAll('[data-value]'));
  const quality=doc.querySelector('[data-quality]');
  const status=doc.getElementById('calc-status');
  if(fields.length&&quality&&status){
    const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
    const update=()=>{
      const v=Object.fromEntries(fields.map(x=>[x.dataset.value,x.value.trim()===''?NaN:Number(x.value)]));v.quality=quality.checked;
      const result=compareCold(v);
      status.textContent=!result?'입력 범위를 확인하세요.':result.warning?'주의: 입력 주입 비율이 공급 기준 상한보다 높습니다.':'입력한 주입 비율은 공급량 모델 범위 내입니다.';
      for(let i=0;i<4;i++){
        const r=result?.rows[i];
        const values=r?[fmt(r.dps),fmt(r.mana),Number.isFinite(r.seconds)?fmt(r.seconds)+'초 후 고갈':'이론상 유지',fmt(r.demand),r.share===null?'발동 없음':fmt(r.share*100)+'%']:Array(5).fill('—');
        ['dps','mana','sustain','demand','share'].forEach((k,j)=>{doc.querySelector('[data-result="'+i+'-'+k+'"]').textContent=values[j];});
      }
    };
    fields.forEach(el=>el.addEventListener('input',update));quality.addEventListener('change',update);update();
  }
  const boxes=Array.from(doc.querySelectorAll('[data-check]'));if(!boxes.length)return;
  const key='exile-tree:cold-builds:'+doc.body.dataset.buildPage+':checks:v1';
  const count=doc.querySelector('[data-count]'),progress=doc.querySelector('[data-progress]'),message=doc.querySelector('[data-storage]');
  const unavailable=()=>{message.textContent='브라우저 저장소를 사용할 수 없어 현재 화면에서만 유지됩니다.';};
  function render(){const done=boxes.filter(b=>b.checked).map(b=>b.dataset.check);count.textContent=done.length+' / '+boxes.length;progress.max=boxes.length;progress.value=done.length;return done;}
  function save(){const done=render();try{storage().setItem(key,JSON.stringify(done));}catch{unavailable();}}
  try{const saved=JSON.parse(storage().getItem(key)||'[]');if(Array.isArray(saved))boxes.forEach(b=>{b.checked=saved.includes(b.dataset.check);});}catch{unavailable();}
  render();boxes.forEach(b=>b.addEventListener('change',save));doc.querySelector('[data-reset]').addEventListener('click',()=>{boxes.forEach(b=>{b.checked=false;});save();});
}
if(typeof document!=='undefined')initCold(document,()=>localStorage);

import {decodePobCode,parsePobXml} from './pob-import.js';
export const BRIDGE='ee33ce63920f23e634cc30e37d8ad339244dbf34';
export const POB='3d6df1a6600976d50131baa5698e606f31e51db5';
export const ENGINE_BASE=new URL('../pob-engine/'+BRIDGE+'-'+POB+'/',import.meta.url);
const child=(node,tag)=>Array.from(node?.children||[]).find(el=>el.tagName===tag);
const children=(node,tag)=>Array.from(node?.children||[]).filter(el=>el.tagName===tag);
const csv=s=>String(s||'').split(',').map(Number).filter(id=>Number.isSafeInteger(id)&&id>0);
const unique=ids=>[...new Set(ids)].sort((a,b)=>a-b);
const parse=xml=>{parsePobXml(xml);return new DOMParser().parseFromString(xml,'application/xml');};
const xmlText=doc=>new XMLSerializer().serializeToString(doc);
function specAt(doc,index){
  const tree=child(doc.documentElement,'Tree'),spec=children(tree,'Spec')[index];
  if(!spec||spec.getAttribute('treeVersion')!=='1_0')throw Error('PoB2 1.0 패시브 구성만 실시간 비교할 수 있습니다.');
  if(!spec.hasAttribute('nodes')||(!spec.hasAttribute('classInternalId')&&!spec.hasAttribute('classId'))||
    (!spec.hasAttribute('ascendancyInternalId')&&!spec.hasAttribute('ascendClassId')))
    throw Error('PoB2 원본에 직업 또는 배분 식별자가 없습니다. 최신 PoB2에서 다시 내보내세요.');
  return {tree,spec};
}
export function comparisonRows(before={},after={}){
  return [...new Set([...Object.keys(before),...Object.keys(after)])].map(key=>{
    const a=Number.isFinite(before[key])?before[key]:null,b=Number.isFinite(after[key])?after[key]:null;
    const delta=a===null||b===null?null:b-a;
    return {key,before:a,after:b,delta,percent:delta===null||a===0?null:delta/Math.abs(a)*100};
  });
}
export function numericMetrics(stats,defence,skills){
  const result={};
  for(const group of [stats,defence,skills?.mainSkillStats,{FullDPS:skills?.fullDps}])
    for(const [key,v] of Object.entries(group||{}))
      if(!key.startsWith('_')&&typeof v==='number'&&Number.isFinite(v))result[key]=v;
  if(!Object.keys(result).length)throw Error('PoB2 계산 결과가 없습니다.');
  return result;
}
/** Keep the original source immutable; edit only selected spec and preserve unrelated XML. */
export function editPlanXml(xml,index,plan){
  const doc=parse(xml),{tree,spec}=specAt(doc,index),ids=new Set(unique(plan.ids));
  const originalIds=new Set(csv(spec.getAttribute('nodes')));
  tree.setAttribute('activeSpec',String(index+1));spec.setAttribute('nodes',[...ids].join(','));
  for(const e of Array.from(spec.children).filter(e=>/^WeaponSet[1-9]\d*$/.test(e.tagName)))
    e.setAttribute('nodes',csv(e.getAttribute('nodes')).filter(id=>ids.has(id)).join(','));
  // Native PoB saves item-granted sockets outside the paid nodes attribute.
  // Remove only explicitly deallocated paid nodes; let the engine resolve grants.
  for(const socket of children(child(spec,'Sockets'),'Socket')){
    const nodeId=Number(socket.getAttribute('nodeId'));
    if(originalIds.has(nodeId)&&!ids.has(nodeId))socket.remove();
  }
  if(spec.hasAttribute('masteryEffects')){
    const pairs=String(spec.getAttribute('masteryEffects')).match(/\{\d+,\d+\}/g)||[];
    spec.setAttribute('masteryEffects',pairs.filter(p=>ids.has(Number(p.slice(1,p.indexOf(','))))).join(','));
  }
  let overrides=child(spec,'Overrides');
  if(!overrides){overrides=doc.createElement('Overrides');spec.append(overrides);}
  for(const node of children(overrides,'VariantOverride'))if(!ids.has(Number(node.getAttribute('nodeId'))))node.remove();
  let attrs=child(overrides,'AttributeOverride');
  if(!attrs){attrs=doc.createElement('AttributeOverride');overrides.append(attrs);}
  const editable=new Set(plan.attributeIds);
  for(const [key,tag] of [['str','strNodes'],['dex','dexNodes'],['int','intNodes']]){
    const preserved=csv(attrs.getAttribute(tag)).filter(id=>ids.has(id)&&!editable.has(id));
    const chosen=Object.entries(plan.attributes).filter(([id,v])=>v===key&&ids.has(Number(id))&&editable.has(Number(id))).map(([id])=>Number(id));
    attrs.setAttribute(tag,unique([...preserved,...chosen]).join(','));
  }
  for(const node of children(attrs,'other'))if(!ids.has(Number(node.getAttribute('id')))||editable.has(Number(node.getAttribute('id'))))node.remove();
  return xmlText(doc);
}
export function makePlanContext(tree,target){
  const map=new Map();
  for(const [id,base] of tree.classOptions||[]){const option=base.options?.[target.className];if(option)map.set(option.id,id);}
  const editable=new Set([...target.ordinary,...target.specialized]),originals=new Map(),retained=[];
  for(const hash of target.spec.nodeIds){
    const id=map.get(hash)??hash;
    if(editable.has(id))originals.set(id,hash);else retained.push(hash);
  }
  const roots=[tree.classStarts.get(target.className),tree.ascStarts.get(target.ascendancy)].filter(Number.isSafeInteger);
  return {originals,retained,roots};
}
export function makePlan(tree,ctx,ordinary,asc,choices){
  const ids=new Set(ctx.retained),attributes={},attributeIds=[];
  for(const id of [...ordinary,...asc]){
    const hash=ctx.originals.get(id)??id;ids.add(hash);
    if(Object.hasOwn(choices||{},id))attributes[hash]=choices[id];
    if(tree.nodes.get(id)?.stats?.some(s=>/\+?\d+ to any Attribute/i.test(String(s).replace(/\[([^\]|]+)(?:\|([^\]]+))?\]/g,(_,k,l)=>l||k))))attributeIds.push(hash);
  }
  return {ids:unique([...ids]),attributes,attributeIds:unique(attributeIds)};
}
const signature=p=>JSON.stringify([p.ids,Object.entries(p.attributes).sort(([a],[b])=>Number(a)-Number(b)),p.attributeIds]);
const responses={init:'init',loadBuild:'loadBuild',getStats:'stats',getDefence:'defence',getSkills:'skills',getRawOutputs:'rawOutputs',exportBuild:'exportBuild'};
class Engine {
  constructor(){this.worker=null;this.pending=null;this.id=0;this.closed=false;this.lastLog='';}
  close(reason='계산 요청 취소'){
    this.closed=true;this.worker?.terminate();this.worker=null;
    if(this.pending){const p=this.pending;this.pending=null;clearTimeout(p.timer);p.reject(Error(reason));}
  }
  async boot(){
    if(this.worker)return;
    const res=await fetch(new URL('version.json',ENGINE_BASE));
    if(!res.ok)throw Error('PoB2 1.0 계산 엔진이 배포되지 않았습니다.');
    const v=await res.json();
    if(this.closed)throw Error('계산 요청 취소');
    if(v.bridge!==BRIDGE||v.pob!==POB)throw Error('PoB2 1.0 엔진 버전 불일치');
    this.worker=new Worker(new URL('worker.js',ENGINE_BASE),{type:'module'});
    this.worker.onmessage=({data})=>{
      if(data?.type==='log'){this.lastLog=String(data.message||'');return;}
      if(!this.pending||data?._id!==this.pending.id)return;
      const p=this.pending;this.pending=null;clearTimeout(p.timer);
      if(data.type!==responses[p.type]||data.error||data.success===false||data.data?.error||data.data?.success===false)
        p.reject(Error(`${p.type}: ${data.error||data.data?.error||this.lastLog||'PoB2 계산 실패'} (응답: ${data.type})`));
      else p.resolve(data);
    };
    this.worker.onerror=e=>this.close('PoB2 Worker 오류: '+(e.message||this.lastLog||'알 수 없는 오류'));this.worker.onmessageerror=()=>this.close('PoB2 Worker 응답 역직렬화 실패');
    await this.request('init');
  }
  request(type,args={}){
    if(!this.worker||this.pending||this.closed)throw Error('PoB2 계산 요청 상태 오류');
    const id=String(++this.id);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.close('PoB2 '+type+' 응답 시간 초과: '+this.lastLog),type==='init'?180000:90000);
      this.pending={id,type,resolve,reject,timer};
      try{this.worker.postMessage({type,...args,_id:id});}catch(e){this.close('PoB2 '+type+': '+e.message);}
    });
  }
  async calculate(xml,index,roots){
    await this.boot();
    const expected=specAt(parse(xml),index).spec;
    await this.request('loadBuild',{xml});
    const raw=(await this.request('getRawOutputs')).data;
    const values=numericMetrics(raw?.values);
    const exported=(await this.request('exportBuild')).data?.code;
    if(!exported)throw Error('PoB2 계산 결과를 검증할 수 없습니다.');
    const {tree,spec}=specAt(parse(exported),index);
    if(Number(tree.getAttribute('activeSpec')||1)!==index+1)throw Error('PoB2 패시브 구성 불일치');
    const actual=new Set(csv(spec.getAttribute('nodes'))),wanted=new Set(csv(expected.getAttribute('nodes'))),ignored=new Set(roots);
    const missing=[...wanted].filter(id=>!actual.has(id)&&!ignored.has(id)),extra=[...actual].filter(id=>!wanted.has(id)&&!ignored.has(id));
    if(missing.length||extra.length)throw Error('PoB2 배분 불일치: '+missing.concat(extra).slice(0,8).join(', '));
    const setKey=(el,tag)=>unique(csv(el?.getAttribute(tag))).join(',');
    const weaponTags=new Set([...expected.children,...spec.children].map(e=>e.tagName).filter(tag=>/^WeaponSet[1-9]\d*$/.test(tag)));
    for(const tag of weaponTags)if(setKey(child(spec,tag),'nodes')!==setKey(child(expected,tag),'nodes'))throw Error('PoB2 무기 세트 배분 불일치: '+tag);
    const want=child(child(expected,'Overrides'),'AttributeOverride'),got=child(child(spec,'Overrides'),'AttributeOverride');
    for(const tag of ['strNodes','dexNodes','intNodes'])if(csv(want?.getAttribute(tag)).some(id=>!csv(got?.getAttribute(tag)).includes(id)))throw Error('PoB2 능력치 선택 불일치');
    return values;
  }
}
/** Keep one worker and one calculation in flight. Discard superseded results. */
export class LiveComparison{
  constructor(notify){this.notify=notify;this.job=null;}
  stop(){
    const j=this.job;this.job=null;
    if(j){clearTimeout(j.timer);j.engine.close();}
    this.notify({status:'idle'});
  }
  async start(source,index,roots,plan){
    this.stop();
    const j={engine:new Engine(),index,roots,queued:plan,busy:false,before:null,key:null,timer:null};
    this.job=j;this.notify({status:'loading'});
    try{
      const doc=parse(await decodePobCode(source)),{tree}=specAt(doc,index);
      if(this.job!==j)return;
      tree.setAttribute('activeSpec',String(index+1));j.xml=xmlText(doc);
      void this.drain(j);
    }catch(e){if(this.job===j){j.engine.close();this.job=null;this.notify({status:'error',error:e.message});}}
  }
  update(plan){
    const j=this.job;if(!j)return;
    const key=signature(plan);
    if(j.queued&&signature(j.queued)===key)return;
    if(!j.busy&&!j.queued&&key===j.key)return;
    if(j.busy&&key===j.inFlightKey){j.queued=null;clearTimeout(j.timer);j.timer=null;return;}
    j.queued=plan;clearTimeout(j.timer);
    this.notify({status:j.before?'calculating':'loading',before:j.before});
    j.timer=setTimeout(()=>{j.timer=null;void this.drain(j);},180);
  }
  async drain(j){
    if(this.job!==j||j.busy||!j.xml||!j.queued)return;
    const plan=j.queued;j.queued=null;j.busy=true;j.inFlightKey=signature(plan);
    try{
      if(!j.before)j.before=await j.engine.calculate(j.xml,j.index,j.roots);
      if(this.job!==j)return;
      const after=await j.engine.calculate(editPlanXml(j.xml,j.index,plan),j.index,j.roots);
      if(this.job!==j)return;
      j.key=signature(plan);
      if(!j.queued)this.notify({status:'ready',before:j.before,after});
    }catch(e){
      if(this.job===j){j.engine.close();this.job=null;this.notify({status:'error',error:e.message});}
    }finally{
      j.busy=false;j.inFlightKey=null;if(this.job===j&&j.queued&&!j.timer)void this.drain(j);
    }
  }
}

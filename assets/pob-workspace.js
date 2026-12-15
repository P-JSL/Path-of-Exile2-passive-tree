import {decodePobCode,parsePobXml} from './pob-import.js';
import {getItemRaw,setItemRaw} from './pob-item-xml.js';
import {localizePobMetric,localizeCalculatedMetric,localizePobName,formatPobValue,localizeBreakdownText,breakdownArray,breakdownTables,auditCalculationLocalization,localizeConfigLabel} from './pob-localize.js';
import {BRIDGE as PIN,POB,ENGINE_BASE as base} from './pob-live.js';

const $=id=>document.getElementById(id);
const savedKey='exile-tree-pob2-source-v1';
const child=(node,name)=>Array.from(node?.children||[]).find(el=>el.tagName===name);
const children=(node,name)=>Array.from(node?.children||[]).filter(el=>el.tagName===name);
let worker=null, pending=null, requestId=0, ready=false, busy=false, dirty=false;
let doc=null, engineXml='', dictionary={}, lastLog='', rawOutput=null, calculationDetails=null, lastConfig=null;
const responseTypes={init:'init',loadBuild:'loadBuild',getStats:'stats',getSkills:'skills',getDefence:'defence',getRawOutputs:'rawOutputs',getCalculationDetails:'calculationDetails',getConfigOptions:'configOptions',switchMainSkill:'switchMainSkill',setConfig:'setConfig',exportBuild:'exportBuild',allocNode:'allocNode',deallocNode:'deallocNode'};
const status=(message,error=false)=>{$('status').textContent=message;$('status').dataset.error=String(error);};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const labelFor=(caption,control)=>{const l=el('label',caption);l.append(control);return l;};
const name=s=>localizePobName(s,'ko',dictionary);
const metric=s=>localizePobMetric(s,'ko',dictionary);
function closeEngine(reason='계산 엔진 종료'){
  worker?.terminate();worker=null;ready=false;
  if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(new Error(reason));}
}
function request(type,args={}){
  if(!worker||pending)throw Error('계산 엔진 요청 상태가 올바르지 않습니다.');
  const id=String(++requestId);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{closeEngine('PoB2 '+type+' 응답 시간 초과: '+lastLog);},type==='init'?180000:90000);
    pending={id,type,timer,resolve,reject};
    try{worker.postMessage({type,...args,_id:id});}catch(e){closeEngine('PoB2 '+type+': '+e.message);}
  });
}
async function boot(){
  if(ready)return;
  status('PoB2 엔진 초기화 중… 첫 실행은 게임 데이터 다운로드가 필요합니다.');
  const res=await fetch(new URL('version.json',base));
  if(!res.ok)throw Error('이 배포본에 PoB2 엔진이 없습니다. GitHub Actions 빌드를 확인하세요.');
  const version=await res.json();
  if(version.bridge!==PIN||version.pob!==POB)throw Error('PoB2 엔진 버전 불일치');
  $('engine-version').textContent='PoB2 '+version.pob.slice(0,12);
  lastLog='';
  worker=new Worker(new URL('worker.js',base),{type:'module'});
  worker.onmessage=e=>{
    const data=e.data;
    if(data.type==='log'){lastLog=String(data.message||'');if(!ready)status('PoB2 초기화: '+lastLog.slice(0,300));return;}
    if(!pending||data._id!==pending.id)return;
    const p=pending;pending=null;clearTimeout(p.timer);
    if(data.type!==responseTypes[p.type]||data.error||data.success===false||data.data?.error||data.data?.success===false)
      p.reject(Error(`${p.type}: ${data.error||data.data?.error||lastLog||'PoB2 엔진 요청 실패'} (응답: ${data.type})`));
    else p.resolve(data);
  };
  worker.onerror=e=>closeEngine('PoB2 Worker 오류: '+(e.message||lastLog||'알 수 없는 오류'));
  worker.onmessageerror=()=>closeEngine('PoB2 Worker 응답 역직렬화 실패');
  await request('init');ready=true;
}
function parse(xml){
  parsePobXml(xml);
  return new DOMParser().parseFromString(xml,'application/xml');
}
function serialize(d){return new XMLSerializer().serializeToString(d);}
function setDirty(value){
  dirty=value;
  $('workspace').classList.toggle('dirty',value);
  $('copy').disabled=busy||dirty;
  $('main-skill').disabled=busy||dirty;
  $('config').inert=busy||dirty;
  $('calc-detail-load').disabled=busy||dirty;
  for(const id of ['node-id','node-add','node-remove'])$(id).disabled=busy||dirty;
  if(value)status('편집한 내용이 아직 계산되지 않았습니다. 변경 적용 및 재계산을 누르세요.');
}
function setBusy(value){
  busy=value;
  for(const id of ['load','saved','recalc','xml-apply','source','spec','item-set','skill-set','level','xml'])$(id).disabled=value;
  for(const id of ['items','gems'])$(id).inert=value;
  if(!value)for(const id of ['spec','item-set','skill-set'])$(id).disabled=!$(id).options.length;
  $('copy').disabled=value||dirty;$('main-skill').disabled=value||dirty;$('config').inert=value||dirty;$('calc-detail-load').disabled=value||dirty;
  for(const id of ['node-id','node-add','node-remove'])$(id).disabled=value||dirty;
}
async function action(fn){
  if(busy)return;setBusy(true);
  // Clear the preceding result before decoding or sending an asynchronous request.
  status('PoB2 요청 처리 중…');
  try{await fn();}catch(e){
    closeEngine();doc=null;engineXml='';clearCalculationDetails();$('workspace').hidden=true;
    status(e.message||String(e),true);
  }finally{setBusy(false);}
}
function fillMetrics(target,values){
  const rows=[];
  for(const [key,value] of Object.entries(values||{})){
    if(key.startsWith('_')||typeof value!=='number'||!Number.isFinite(value))continue;
    const card=el('div',undefined,'metric');
    const caption=el('span',localizeCalculatedMetric(key,'ko',dictionary));caption.title=key;
    card.append(caption,el('strong',formatPobValue(String(value),'ko')));rows.push(card);
  }
  $(target).replaceChildren(...rows);
}
function selectSets(id,container,tag,attribute,ordinal=false){
  const select=$(id), sets=children(container,tag);
  select.replaceChildren();
  for(let i=0;i<sets.length;i++){
    const set=sets[i],value=ordinal?String(i+1):set.getAttribute('id');
    if(!value)continue;
    const o=el('option',name(set.getAttribute('title')||value));o.value=value;select.append(o);
  }
  select.value=container?.getAttribute(attribute)||select.options[0]?.value||'';
  if(!select.value&&select.options.length)select.selectedIndex=0;
  select.disabled=!sets.length||busy;
  select.onchange=()=>{container.setAttribute(attribute,select.value);setDirty(true);renderEditors();};
}
function renderEditors(){
  const root=doc.documentElement, build=child(root,'Build'), tree=child(root,'Tree'), items=child(root,'Items'), skills=child(root,'Skills');
  selectSets('spec',tree,'Spec','activeSpec',true);
  selectSets('item-set',items,'ItemSet','activeItemSet');
  selectSets('skill-set',skills,'SkillSet','activeSkillSet');
  const spec=children(tree,'Spec')[Number($('spec').value)-1];
  $('node-list').textContent=(spec?.getAttribute('nodes')||'').replaceAll(',',', ');
  $('level').value=build.getAttribute('level')||'';
  $('level').onchange=()=>{
    const v=Number($('level').value);
    if(!Number.isInteger(v)||v<1||v>100){$('level').value=build.getAttribute('level')||'';return;}
    build.setAttribute('level',String(v));setDirty(true);
  };
  const itemSet=children(items,'ItemSet').find(s=>s.getAttribute('id')===$('item-set').value);
  const slots=new Map();
  for(const slot of children(itemSet,'Slot')){
    const id=slot.getAttribute('itemId');if(!slots.has(id))slots.set(id,[]);
    slots.get(id).push(slot.getAttribute('name'));
  }
  // Tree jewel sockets are stored in Spec/Sockets, not equipment ItemSet/Slot.
  for(const socket of children(child(spec,'Sockets'),'Socket')){
    const id=socket.getAttribute('itemId'),nodeId=socket.getAttribute('nodeId');
    if(!id||id==='0'||!nodeId)continue;
    if(!slots.has(id))slots.set(id,[]);
    slots.get(id).push('패시브 주얼 소켓 #'+nodeId);
  }
  const itemRows=[];
  for(const item of children(items,'Item')){
    const raw=getItemRaw(item), id=item.getAttribute('id');
    const details=el('details',undefined,'editor');
    const first=raw.trim().split(/\r?\n/).filter(s=>s&&!s.startsWith('Rarity:'))[0]||id;
    const title=[...(slots.get(id)||[]),name(first)].filter(Boolean).join(' · ');
    details.append(el('summary',title));
    const input=el('textarea');input.rows=6;input.value=raw;input.dataset.itemId=id;
    input.setAttribute('aria-label','장비 '+title);
    input.oninput=()=>{setItemRaw(item,input.value);setDirty(true);};
    details.append(input);itemRows.push(details);
  }
  $('items').replaceChildren(...itemRows);
  const set=children(skills,'SkillSet').find(s=>s.getAttribute('id')===$('skill-set').value)||skills;
  const groups=[];
  for(const [i,group] of children(set,'Skill').entries()){
    const block=el('details',undefined,'editor');block.open=true;
    block.append(el('summary',name(group.getAttribute('label')||'스킬 그룹 '+(i+1))));
    for(const gem of children(group,'Gem')){
      const row=el('div',undefined,'gem'), title=name(gem.getAttribute('nameSpec')||gem.getAttribute('gemId')||gem.getAttribute('skillId')||'젬');
      row.append(el('strong',title));
      for(const [attr,caption] of [['level','레벨'],['quality','퀄리티']]){
        const input=el('input');input.type='number';input.min=attr==='level'?'1':'0';input.step='1';input.value=gem.getAttribute(attr)||'';
        input.onchange=()=>{if(input.value!==''&&input.validity.valid){gem.setAttribute(attr,input.value);setDirty(true);}};
        row.append(labelFor(caption,input));
      }
      const enabled=el('input');enabled.type='checkbox';enabled.checked=gem.getAttribute('enabled')!=='false';
      enabled.onchange=()=>{gem.setAttribute('enabled',String(enabled.checked));setDirty(true);};
      row.append(labelFor('사용',enabled));block.append(row);
    }
    groups.push(block);
  }
  $('gems').replaceChildren(...groups);
}
function renderConfig(config){
  lastConfig=config;
  const sections=[];
  const all=$('config-show-conditional').checked;
  const query=$('config-search').value.trim().toLowerCase();
  for(const section of Array.isArray(config?.sections)?config.sections:[]){
    const details=el('details',undefined,'editor');details.append(el('summary',name(section.name)));details.open=!!query;
    for(const opt of Array.isArray(section.options)?section.options:[]){
      if(!opt.var)continue;
      const conditional=/^(condition|multiplier)/.test(opt.var);
      if(!opt.visible&&!(all&&conditional)&&opt.value==null)continue;
      const translated=localizeConfigLabel(opt.var,opt.label||opt.var);
      if(query&&![opt.var,opt.label,translated].some(s=>String(s||'').toLowerCase().includes(query)))continue;
      if(!['check','list','text','count','integer','int','float','number'].includes(opt.type))continue;
      const row=el('div',undefined,'config-row');
      row.dataset.configVar=opt.var;row.dataset.nativeVisible=String(!!opt.visible);
      let input;
      if(opt.type==='list'&&Array.isArray(opt.list)){
        input=el('select');
        const defaultOption=el('option','기본값');defaultOption.value='';input.append(defaultOption);
        opt.list.forEach((entry,i)=>{const o=el('option',name(entry.label));o.value=String(i);input.append(o);});
        const i=opt.list.findIndex(entry=>entry.val===opt.value);
        input.value=i<0?'':String(i);
      }else{
        input=el('input');input.type=opt.type==='check'?'checkbox':opt.type==='text'?'text':'number';
        if(input.type==='checkbox')input.checked=opt.value===true;
        else{input.value=opt.value??'';input.step=opt.type==='float'?'any':'1';}
      }
      input.dataset.configVar=opt.var;
      if(input.type==='number'&&opt.placeholder!=null)input.placeholder=String(opt.placeholder);
      const label=el('label',translated+(opt.visible?'':' (원본 조건부 숨김)'));label.title=opt.var+(opt.tooltip?'\n'+opt.tooltip:'');
      label.append(input);row.append(label);
      input.onchange=()=>action(async()=>{
        let value=input.type==='checkbox'?input.checked:input.value===''?null:input.type==='number'?Number(input.value):opt.type==='list'?opt.list[Number(input.value)].val:input.value;
        if(typeof value==='number'&&!Number.isFinite(value))throw Error('전투 조건 수치가 유효하지 않습니다.');
        await request('setConfig',{var:opt.var,value});await refresh();
      });
      details.append(row);
    }
    if(details.children.length>1)sections.push(details);
  }
  $('config').replaceChildren(...sections);
}
$('config-show-conditional').onchange=()=>renderConfig(lastConfig);
$('config-search').oninput=()=>renderConfig(lastConfig);
async function refresh(){
  clearCalculationDetails();
  const stats=(await request('getStats')).data;
  const defence=(await request('getDefence')).data;
  const skills=(await request('getSkills',{skipAutoSelect:true})).data;
  if(!stats||!defence||!skills||!Object.values(stats).some(v=>typeof v==='number'&&Number.isFinite(v)))throw Error('PoB2 계산 결과가 없습니다.');
  rawOutput=(await request('getRawOutputs')).data;
  if(!rawOutput?.values||!Object.keys(rawOutput.values).length)throw Error('PoB2 원본 계산값 없음');
  const exported=(await request('exportBuild')).data?.code;
  if(typeof exported!=='string'||!exported.trim())throw Error('PoB2 빌드 내보내기 실패');
  const next=parse(exported);
  let config=null,configError='';
  try{config=(await request('getConfigOptions')).data;}catch(e){configError=' · 설정 조회 실패: '+e.message;}
  engineXml=exported;doc=next;
  $('xml').value=engineXml;
  fillMetrics('metrics',{...stats,...defence});
  fillMetrics('skill-stats',{...(skills.mainSkillStats||{}),FullDPS:skills.fullDps});
  const options=[];
  for(const g of Array.isArray(skills.groups)?skills.groups:[]){
    const o=el('option',name(g.label||g.activeSkillNames?.join(' / ')||'스킬 '+g.index));
    o.value=String(g.index);o.disabled=g.enabled===false;options.push(o);
  }
  $('main-skill').replaceChildren(...options);
  $('main-skill').value=String(skills.mainSocketGroup);
  $('full-dps').replaceChildren(...(Array.isArray(skills.skills)?skills.skills:[]).map(s=>el('p',name(s.name)+' · '+formatPobValue(String(s.dps),'ko')+' DPS × '+s.count)));
  renderEditors();renderConfig(config);$('workspace').hidden=false;setDirty(false);
  renderRawOutput();renderLocalizationAudit();
  status('PoB2 계산 완료'+configError);
}

function clearCalculationDetails(){
  rawOutput=null;calculationDetails=null;
  $('calc-skill-info').replaceChildren();
  $('calc-raw-values').replaceChildren();$('calc-detail-entries').replaceChildren();
  $('calc-detail-status').textContent='상세 계산 근거를 조회하세요.';
  $('calc-detail-actor').value='player';
  renderLocalizationAudit();
}
function renderLocalizationAudit(){
  const report=auditCalculationLocalization(rawOutput,calculationDetails,dictionary);
  for(const [scope,data] of Object.entries(report)){
    const summary=$('calc-audit-'+scope),missing=$('calc-audit-'+scope+'-missing');
    if(!data){
      summary.textContent=scope==='main'?'MAIN 계산 후 집계':'CALCS 상세 조회 후 집계';
      delete summary.dataset.auditCounts;missing.textContent='';continue;
    }
    summary.dataset.auditCounts=JSON.stringify({total:data.total,targets:data.targets,translated:data.translated,partial:data.partial,untranslated:data.untranslated,neutral:data.neutral,coverage:data.coverage});
    summary.textContent=scope.toUpperCase()+' · '+(data.coverage===null?'번역 대상 없음':data.coverage.toFixed(2)+'%')+' · 번역 '+data.translated+' / 대상 '+data.targets+' · 부분 '+data.partial+' · 미번역 '+data.untranslated+' · 중립 '+data.neutral;
    missing.textContent=data.missing.length?data.missing.map(row=>'['+(row.state==='partial'?'부분':'미번역')+' / '+row.kind+' / '+row.context+'] '+row.source+' → '+row.label+' (출현 '+row.occurrences+'회)').join('\n'):'검출된 누락 없음';
  }
}
function renderRawOutput(){
  const target=$('calc-raw-values');
  if(!rawOutput){target.replaceChildren();return;}
  const skill=rawOutput.skill;
  $('calc-skill-info').replaceChildren();
  if(skill?.name){
    $('calc-skill-info').append(el('p','실제 계산 스킬: '+name(skill.name)+(skill.triggered?' · 발동형':'')));
    for(const message of [skill.info,skill.info2])if(typeof message==='string'&&message){
      const line=el('p',localizeBreakdownText(message,dictionary));line.title=message;$('calc-skill-info').append(line);
    }
  }
  if(rawOutput.triggerSource){
    const labels={HitSpeed:'적중 속도',DpsMultiplier:'DPS 배율',HitChance:'명중 확률 (%)',ShockChance:'감전 확률 (%)',IgniteChancePerHit:'명중당 점화 확률 (%)',FreezeBuildupAvg:'평균 동결 축적',FreezeDurationMod:'동결 지속시간 배율',CritChance:'치명타 확률 (%)'};
    const source=el('div',undefined,'calc-trigger-source');
    source.append(el('strong','발동 원인 스킬의 원본 계산값 (MAIN)'));
    for(const [key,value] of Object.entries(rawOutput.triggerSource)){
      if(typeof value!=='number'||!Number.isFinite(value))continue;
      const line=el('p',(labels[key]||key)+': '+formatPobValue(String(value),'ko'));
      line.dataset.sourceMetric=key;line.dataset.rawValue=String(value);line.title=String(value);source.append(line);
    }
    $('calc-skill-info').append(source);
  }
  for(const socket of Array.isArray(rawOutput.grantedSockets)?rawOutput.grantedSockets:[]){
    const line=el('p','부여된 주얼 소켓: '+name(socket.name)+' (#'+socket.nodeId+') · '+(socket.free?'포인트 미소모':'포인트 소모')+' · '+(socket.itemId?'주얼 #'+socket.itemId:'미장착')+' · '+(socket.radiusActive?'반경 효과 적용 중':'반경 효과 미적용'));
    line.dataset.grantedNodeId=String(socket.nodeId);
    line.dataset.itemId=String(socket.itemId);
    line.dataset.free=String(socket.free);
    line.dataset.sinister=String(socket.sinister);
    line.dataset.radiusActive=String(socket.radiusActive);
    $('calc-skill-info').append(line);
  }
  for(const socket of Array.isArray(rawOutput.radiusSockets)?rawOutput.radiusSockets:[]){
    const line=el('p','반경 효과 계산 대상: 패시브 주얼 소켓 #'+socket.nodeId+' · 주얼 #'+socket.itemId);
    line.dataset.radiusNodeId=String(socket.nodeId);line.dataset.itemId=String(socket.itemId);
    const list=key=>Array.isArray(socket[key])?socket[key]:[];
    line.dataset.radiusMembers=JSON.stringify(socket);
    line.append(document.createTextNode(' · 소형 '+list('allocatedSmall').length+'/'+list('smallNodes').length+' · 주요 '+list('allocatedNotable').length+'/'+list('notableNodes').length+' · 능력치 '+list('allocatedAttribute').length+'/'+list('attributeNodes').length+' (배분/반경 내)'));
    line.title='실제 엔진의 반경 함수 대상 노드 합집합입니다. 개별 옵션 적용 여부와는 구분됩니다.';
    $('calc-skill-info').append(line);
  }
  for(const context of Array.isArray(rawOutput.weaponSetContexts)?rawOutput.weaponSetContexts:[]){
    const line=el('p','보조 스킬 계산 무기 세트: '+context.weaponSet);
    line.dataset.weaponSetContext=String(context.set);line.dataset.weaponSet=String(context.weaponSet);
    $('calc-skill-info').append(line);
  }
  for(const socket of Array.isArray(rawOutput.historicSockets)?rawOutput.historicSockets:[]){
    const ids=Array.isArray(socket.keystoneIds)?socket.keystoneIds:[];
    const line=el('p','역사 주얼 소켓 #'+socket.nodeId+' · 반경 내 키스톤 '+ids.length+'개');
    line.dataset.historicSocket=String(socket.nodeId);
    line.dataset.historicInfo=JSON.stringify(socket);
    line.dataset.historicCandidates=JSON.stringify(Array.isArray(rawOutput.historicSocketCandidates)?rawOutput.historicSocketCandidates:[]);
    $('calc-skill-info').append(line);
  }
  const conquest=rawOutput.conquestCoverage;
  if(conquest&&(conquest.normal||conquest.notable)){
    const line=el('p','역사 주얼 계산 제한: 원본 PoB2의 시드별 소형·주요 패시브 변환은 미완성입니다. 배분된 영향권 노드: 소형/능력치 '+conquest.allocatedNormal+'개, 주요 '+conquest.allocatedNotable+'개. 키스톤 변환은 아래 원본 계산 결과를 확인하세요.');
    line.dataset.conquestWarning='true';$('calc-skill-info').append(line);
  }
  for(const keystone of Array.isArray(rawOutput.conqueredKeystones)?rawOutput.conqueredKeystones:[]){
    const line=el('div',undefined,'calc-conquered-keystone');
    line.dataset.conqueredNodeId=String(keystone.nodeId);
    line.dataset.conqueredKeystone=JSON.stringify(keystone);
    line.append(el('p','키스톤 교체 #'+keystone.nodeId+': '+name(keystone.originalName)+' → '+name(keystone.currentName)+' · '+(keystone.allocated?'배분':'미배분')));
    for(const stat of Array.isArray(keystone.stats)?keystone.stats:[]){
      const detail=el('p',localizeBreakdownText(stat,dictionary));detail.title=stat;line.append(detail);
    }
    $('calc-skill-info').append(line);
  }
  const transforms=Array.isArray(rawOutput.damageTransform)?rawOutput.damageTransform:[];
  if(transforms.length){
    const block=el('div',undefined,'calc-damage-transform');
    block.append(el('strong','주력 스킬: 적용된 추가 피해 획득 / 전환 비율'));
    block.append(el('p','원본 엔진의 계산 비율입니다. 해당 유형의 기본 피해가 없더라도 비율이 표시될 수 있으며 최종 DPS 증가율과 다릅니다.'));
    for(const entry of transforms){
      const line=el('p',localizeBreakdownText(entry.fromType,dictionary)+' → '+localizeBreakdownText(entry.toType,dictionary)+' · 추가 획득 '+formatPobValue(String(entry.gainPercent),'ko')+'% · 전환 '+formatPobValue(String(entry.conversionPercent),'ko')+'%');
      line.dataset.damageFrom=entry.fromType;line.dataset.damageTo=entry.toType;line.dataset.gainPercent=String(entry.gainPercent);line.dataset.conversionPercent=String(entry.conversionPercent);
      block.append(line);
    }
    $('calc-skill-info').append(block);
  }
  const all={...rawOutput.values,...rawOutput.nonFinite};
  const query=$('calc-raw-search').value.trim().toLowerCase(), frag=document.createDocumentFragment();
  for(const key of Object.keys(all).sort()){
    const label=localizeCalculatedMetric(key,'ko',dictionary);
    if(query&&!key.toLowerCase().includes(query)&&!label.toLowerCase().includes(query))continue;
    const row=el('tr');const title=el('th',label);title.scope='row';title.title=key;
    const v=all[key];const cell=el('td',typeof v==='number'?formatPobValue(String(v),'ko'):String(v));cell.dataset.rawValue=String(v);cell.title=String(v);row.append(title,el('td',key),cell);frag.append(row);
  }
  target.replaceChildren(frag);
}

function renderBreakdownContent(entry){
  const block=el('div',undefined,'calc-readable');
  const translate=value=>{
    if(value===false||value===undefined||value===null)return '—';
    if(typeof value==='number')return formatPobValue(String(value),'ko');
    if(typeof value==='object')return JSON.stringify(value);
    return localizeBreakdownText(value,dictionary);
  };
  const lines=breakdownArray(entry).filter(v=>typeof v==='string'||typeof v==='number');
  if(lines.length){
    const steps=el('div',undefined,'calc-steps');
    for(const line of lines){
      const row=el('div',translate(line));row.title=String(line);steps.append(row);
    }
    block.append(steps);
  }
  for(const spec of breakdownTables(entry)){
    const wrap=el('div',undefined,'calc-table-wrap');
    const table=el('table',undefined,'calc-raw-table'),head=el('thead'),heading=el('tr'),body=el('tbody');
    for(const c of spec.columns){const th=el('th',translate(c.label||c.key));th.title=String(c.label||c.key);heading.append(th);}
    head.append(heading);table.append(head,body);
    for(const row of spec.rows){
      const tr=el('tr');
      for(const col of spec.columns){
        const v=row?.[col.key]??(col.key==='sourceName'?row?.item?.name:undefined);
        const td=el('td',translate(v));if(v!==undefined&&v!==null)td.title=String(v);tr.append(td);
      }
      body.append(tr);
    }
    wrap.append(table);block.append(el('h4',translate(spec.label)),wrap);
  }
  if(entry&&typeof entry==='object'&&Object.hasOwn(entry,'slots')&&!breakdownArray(entry.slots).length){
    block.append(el('p','PoB2 원본에 출처별 계산 행이 없습니다.','calc-empty-slots'));
  }
  if(!block.children.length)block.append(el('p','이 항목은 원본 구조화 데이터로 확인하세요.'));
  if(typeof entry?.footer==='string')block.append(el('p',translate(entry.footer)));
  block.append(el('p','아래는 번역·표시 가공 전 PoB2 원본 데이터입니다.'));
  block.append(el('pre',JSON.stringify(entry,null,2),'calc-detail-pre'));
  return block;
}

function renderCalculationDetails(){
  const result=calculationDetails;if(!result)return;
  const query=$('calc-detail-search').value.trim().toLowerCase(), frag=document.createDocumentFragment();
  for(const key of Object.keys(result.entries||{}).sort()){
    const label=localizeCalculatedMetric(key,'ko',dictionary);
    if(query&&!key.toLowerCase().includes(query)&&!label.toLowerCase().includes(query))continue;
    const d=el('details',undefined,'editor');d.dataset.breakdownKey=key;
    const value=result.values?.[key];const summary=el('summary',label+' ('+key+')'+(value===undefined?'':' · '+formatPobValue(String(value),'ko')));
    d.append(summary);
    // Only render the potentially long engine-authored data when expanded.
    d.addEventListener('toggle',()=>{if(d.open&&d.children.length===1)d.append(renderBreakdownContent(result.entries[key]));});
    frag.append(d);
  }
  $('calc-detail-entries').replaceChildren(frag);
  $('calc-detail-status').textContent='CALCS · 스킬 그룹 '+result.calcSocketGroup+' / MAIN '+result.mainSocketGroup+' · '+result.buffMode+' · '+Object.keys(result.entries||{}).length+'개 계산 근거'+(result.helperFunctions?' · 실행용 함수 '+result.helperFunctions+'개 제외':'')+(result.omitted?' · 데이터 직렬화 제외/제한 '+result.omitted+'건':'');
}
$('calc-raw-search').oninput=renderRawOutput;
$('calc-detail-search').oninput=renderCalculationDetails;
$('calc-detail-load').onclick=async()=>{
  if(busy||dirty||!ready)return;
  setBusy(true);
  $('calc-detail-entries').replaceChildren();calculationDetails=null;renderLocalizationAudit();
  $('calc-detail-status').textContent='원본 계산 근거 조회 중…';
  try{
    const result=(await request('getCalculationDetails',{actor:$('calc-detail-actor').value})).data;
    if(!result?.entries||!Object.keys(result.entries).length)throw Error('상세 계산 근거 없음');
    calculationDetails=result;renderCalculationDetails();renderLocalizationAudit();
  }catch(e){$('calc-detail-status').textContent='상세 계산 조회 실패: '+(e.message.includes('minion not available')?'현재 계산 환경에 소환수가 없습니다.':e.message);}
  finally{setBusy(false);}
};

async function loadXml(xml){
  parse(xml);await boot();await dictionaryReady;status('PoB2 빌드 계산 중…');
  await request('loadBuild',{xml});await refresh();
}
$('load').onclick=()=>action(async()=>loadXml(await decodePobCode($('source').value)));
$('recalc').onclick=()=>action(async()=>loadXml(serialize(doc)));
$('xml-apply').onclick=()=>action(async()=>loadXml(await decodePobCode($('xml').value)));
$('xml').oninput=()=>{if($('xml').value!==engineXml){setDirty(true);}};
$('main-skill').onchange=()=>action(async()=>{
  await request('switchMainSkill',{index:Number($('main-skill').value)});await refresh();
});
$('saved').onclick=()=>action(async()=>{
  const saved=JSON.parse(sessionStorage.getItem(savedKey)||'null');
  if(!saved?.source)throw Error('패시브 트리에 불러온 PoB2 원본이 없습니다.');
  $('source').value=saved.source;
  const sourceDoc=parse(await decodePobCode(saved.source));
  const tree=child(sourceDoc.documentElement,'Tree');
  if(Number.isInteger(saved.selectedIndex)&&children(tree,'Spec')[saved.selectedIndex])tree.setAttribute('activeSpec',String(saved.selectedIndex+1));
  await loadXml(serialize(sourceDoc));
});
for(const [id,type] of [['node-add','allocNode'],['node-remove','deallocNode']]){
  $(id).onclick=()=>{
    const nodeId=Number($('node-id').value);
    if(!Number.isSafeInteger(nodeId)||nodeId<=0){status('유효한 노드 ID를 입력하세요.',true);return;}
    action(async()=>{await request(type,{nodeId});await refresh();});
  };
}
$('copy').onclick=async()=>{
  if(dirty||!engineXml)return;
  try{await navigator.clipboard.writeText(engineXml);status('계산된 XML 복사 완료');}
  catch{status('자동 복사가 차단되었습니다. XML을 직접 선택하여 복사하세요.',true);$('xml').focus();$('xml').select();}
};
$('reset').onclick=()=>{
  if(busy)return;
  closeEngine();doc=null;engineXml='';clearCalculationDetails();$('source').value='';$('xml').value='';
  for(const id of ['metrics','skill-stats','full-dps','items','gems','config','main-skill','spec','item-set','skill-set'])$(id).replaceChildren();
  lastConfig=null;$('config-search').value='';$('config-show-conditional').checked=false;
  $('workspace').hidden=true;setDirty(false);status('작업 빌드를 초기화했습니다. 기존 패시브 트리 원본은 유지됩니다.');
};
const dictionaryReady=fetch(new URL('../data/pob-ko.json',import.meta.url)).then(r=>r.ok?r.json():{}).then(d=>{dictionary=d;}).catch(()=>{});
window.addEventListener('pagehide',closeEngine);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});

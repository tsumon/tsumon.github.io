(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.AgentDurable=api;const mount=()=>api.mount(document);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();}})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const NODES=Object.freeze([
 {id:'rules',label:'读取规则',duration:1,deps:[]},{id:'ci',label:'读取 CI',duration:2,deps:[]},
 {id:'join',label:'合并证据',duration:1,deps:['rules','ci']},{id:'approval',label:'等待批准',duration:1,deps:['join']},
 {id:'write',label:'保存草案',duration:1,deps:['approval']},{id:'readback',label:'读取验收',duration:1,deps:['write']}
].map(n=>Object.freeze({...n,deps:Object.freeze(n.deps)})));
const ACTION_ID='release-draft:task-001';
const VALUE='CI green; release rule checked; approved draft';
function normalize(input={}){
 const eventAt=x=>Number.isInteger(x)&&x>=1&&x<=30?x:null;
 return {checkpointEvery:Math.max(1,Math.min(6,Math.trunc(Number(input.checkpointEvery)||2))),crashAt:eventAt(input.crashAt),cancelAt:eventAt(input.cancelAt),approved:input.approved!==false,ciGreen:input.ciGreen!==false,idempotency:input.idempotency!==false};
}
function simulate(input){
 const config=normalize(input),events=[],checkpoints=[],ledger=[];
 let seq=0,t=0,completed=new Set(),running=new Map(),attempts={},verified=false,status='running',lastCheckpointCount=0;
 let crashed=false;
 const emit=(node,type,detail={})=>{const event={seq:++seq,t,node,type,attempt:attempts[node]||0,...detail};events.push(event);return event;};
 function checkpoint(){
  const e=emit('runtime','checkpoint',{completedNodes:[...completed]});
  checkpoints.push({seq:e.seq,t,completedNodes:[...completed],verified});
  lastCheckpointCount=completed.size;
 }
 checkpoint();
 for(t=1;t<=40&&status==='running';t++){
  if(config.cancelAt===t){status='cancelled';emit('runtime','cancel',{completedNodes:[...completed],businessWrites:ledger.length});running.clear();break;}
  if(!crashed&&config.crashAt===t){
   crashed=true;emit('runtime','crash',{completedNodes:[...completed],runningNodes:[...running.keys()]});
   const saved=checkpoints.at(-1);completed=new Set(saved.completedNodes);verified=saved.verified;running.clear();lastCheckpointCount=completed.size;
   emit('runtime','restore',{checkpointSeq:saved.seq,completedNodes:[...completed],businessWrites:ledger.length});
  }
  for(const [id,end] of [...running]){
   if(end!==t)continue;
   running.delete(id);
   if(id==='ci'&&!config.ciGreen){emit(id,'complete',{result:'red'});completed.add(id);if(completed.size-lastCheckpointCount>=config.checkpointEvery)checkpoint();continue;}
   if(id==='join'&&!config.ciGreen){status='blocked';emit(id,'blocked',{reason:'CI red'});break;}
   if(id==='approval'&&!config.approved){status='blocked';emit(id,'blocked',{reason:'approval denied'});break;}
   if(id==='write'){
    const record=ledger.find(x=>x.id===ACTION_ID);
    if(record&&config.idempotency)emit(id,'deduplicate',{actionId:ACTION_ID,result:'existing ledger record',value:record.value});
    else {ledger.push({id:ACTION_ID,value:VALUE,writes:1});emit(id,'commit',{actionId:ACTION_ID,value:VALUE});}
   }
   if(id==='readback'){
    verified=ledger.length===1&&ledger[0].id===ACTION_ID&&ledger[0].value===VALUE&&ledger[0].writes===1;
    if(!verified){status='blocked';emit(id,'blocked',{reason:'readback mismatch'});break;}
   }
   completed.add(id);emit(id,'complete',{result:id==='ci'?'green':id==='readback'?'verified':'ok'});
   if(completed.size-lastCheckpointCount>=config.checkpointEvery)checkpoint();
  }
  if(status!=='running')break;
  if(completed.has('readback')&&verified){
   if(checkpoints.at(-1).completedNodes.length!==completed.size)checkpoint();
   status='done';emit('runtime','done',{businessWrites:ledger.length,verified:true});break;
  }
  for(const node of NODES){
   if(completed.has(node.id)||running.has(node.id)||!node.deps.every(dep=>completed.has(dep)))continue;
   attempts[node.id]=(attempts[node.id]||0)+1;running.set(node.id,t+node.duration);emit(node.id,'start');
  }
 }
 return {config,events,checkpoints,ledger,actualEndState:{status,completedNodes:[...completed],verified,businessWrites:ledger.length,attempts:{...attempts},replayed:Object.values(attempts).reduce((a,n)=>a+Math.max(0,n-1),0),endTick:events.at(-1).t}};
}
function mount(doc){
 const el=doc.getElementById('durable-lab');if(!el)return;
 const $=id=>el.querySelector('#durable-'+id);
 const labels=Object.fromEntries(NODES.map(n=>[n.id,n.label]));
 const types={start:'启动',complete:'完成',checkpoint:'持久化',crash:'进程崩溃',restore:'恢复检查点',commit:'业务提交',deduplicate:'按ID去重',cancel:'取消',blocked:'阻断',done:'验收完成'};
 const cfg=()=>({checkpointEvery:Number($('period').value),crashAt:Number($('crash').value)||null,cancelAt:Number($('cancel').value)||null,approved:$('approved').checked,ciGreen:$('green').checked,idempotency:$('idempotency').checked});
 function draw(){
  const r=simulate(cfg()),s=r.actualEndState;
  $('period-value').textContent=String(r.config.checkpointEvery);
  $('crash-value').textContent=r.config.crashAt?'t='+r.config.crashAt:'无故障';
  $('cancel-value').textContent=r.config.cancelAt?'t='+r.config.cancelAt:'不取消';
  $('status').textContent=({done:'已读回验收',blocked:'流程阻断',cancelled:'已取消'})[s.status]||s.status;
  $('writes').textContent=String(s.businessWrites);
  $('replayed').textContent=String(s.replayed);
  $('checkpoints').textContent=String(r.checkpoints.length);
  $('conclusion').textContent=s.status==='done'?'验收成功；独立业务账本只有一笔记录。':s.businessWrites?'流程未完成，但业务写入已经发生；取消不是回滚。':'流程未完成，未产生业务写入。';
  if(s.businessWrites>1)$('conclusion').textContent='同一操作 ID 重复登记：读回验收已阻断。仅生成稳定 ID 不够，业务侧必须按 ID 去重。';
  // Render actual event positions, no invented timings. SVG accessible labels and responsive viewBox.
  const svg=$('timeline');svg.replaceChildren();
  const NS='http://www.w3.org/2000/svg';
  function part(tag,attrs,text){const e=doc.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(text!==undefined)e.textContent=text;svg.append(e);return e;}
  const rows=['rules','ci','join','approval','write','readback','runtime'];
  const narrow=doc.defaultView.matchMedia('(max-width:560px)').matches,chartWidth=narrow?380:560,x0=narrow?84:95,w=chartWidth-x0-12;
  svg.setAttribute('viewBox',`0 0 ${chartWidth} 250`);
  const span=Math.max(8,s.endTick),x=t=>x0+w*t/span,y=n=>27+rows.indexOf(n)*32,tickStep=Math.max(1,Math.ceil(span/(narrow?10:20)));
  for(let i=0;i<=span;i++){part('line',{x1:x(i),x2:x(i),y1:17,y2:245,class:'durable-gridline'});if(i===0||i===span||i%tickStep===0&&i<=span-Math.ceil(tickStep/2))part('text',{x:x(i),y:11,'text-anchor':'middle',class:'durable-tick'},String(i));}
  for(const n of rows){part('text',{x:4,y:y(n)+4,class:'durable-label'},labels[n]||'运行时');part('line',{x1:x0,x2:x(span),y1:y(n),y2:y(n),class:'durable-gridline'});}
  const pending={};
  for(const e of r.events){
   if(e.type==='start'){pending[e.node]=e;continue;}
   if(e.type==='crash'||e.type==='cancel'){
    Object.entries(pending).forEach(([node,start])=>{part('rect',{x:x(start.t),y:y(node)-6,width:Math.max(2,x(e.t)-x(start.t)),height:12,rx:3,class:'durable-bar-interrupted'});delete pending[node]});
   }
   if((e.type==='complete'||e.type==='blocked')&&pending[e.node]){
    const start=pending[e.node];part('rect',{x:x(start.t),y:y(e.node)-6,width:Math.max(2,x(e.t)-x(start.t)),height:12,rx:3,class:e.type==='blocked'?'durable-bar-interrupted':'durable-bar'});delete pending[e.node];
   }
   if(['checkpoint','crash','restore','cancel','commit','deduplicate','blocked','done'].includes(e.type)){
    const marker=part('circle',{cx:x(e.t),cy:y(e.node)+(e.type==='restore'?8:e.type==='crash'?-8:0),r:4.5,class:'durable-marker durable-'+e.type});
    const title=doc.createElementNS(NS,'title');title.textContent=types[e.type]+' #'+e.seq;marker.append(title);
    if(e.type==='crash'||e.type==='cancel')part('line',{x1:x(e.t),x2:x(e.t),y1:18,y2:245,class:'durable-fault-line'});
   }
  }
  const restored=r.events.find(e=>e.type==='restore'),saved=restored&&r.checkpoints.find(c=>c.seq===restored.checkpointSeq);
  const points=['检查点 '+r.checkpoints.map(c=>'t'+c.t).join(' / ')];
  if(restored&&saved)points.push('t'+restored.t+' 故障后恢复 t'+saved.t+' 的进度');
  for(const e of r.events.filter(e=>['commit','deduplicate','cancel'].includes(e.type)))points.push('t'+e.t+' '+types[e.type]);
  $('key-events').textContent=points.join(' · ');
  $('summary-log').replaceChildren();
  for(const e of r.events.filter(e=>['checkpoint','crash','restore','commit','deduplicate','cancel','blocked','done'].includes(e.type))){
   const li=doc.createElement('li');li.textContent='t'+e.t+' · '+types[e.type]+(e.checkpointSeq?' #'+e.checkpointSeq:e.actionId?' · '+e.actionId:e.reason?' · '+e.reason:'');$('summary-log').append(li);
  }
  $('raw').textContent=JSON.stringify(r.events,null,2);
 }
 ['period','crash','cancel','approved','green','idempotency'].forEach(id=>$(id).addEventListener('input',draw));
 doc.defaultView.addEventListener('resize',draw);
 $('reset').addEventListener('click',()=>{$('period').value='4';$('crash').value='7';$('cancel').value='0';$('approved').checked=true;$('green').checked=true;$('idempotency').checked=true;draw();});
 draw();
}
return {NODES,ACTION_ID,normalize,simulate,mount};
});

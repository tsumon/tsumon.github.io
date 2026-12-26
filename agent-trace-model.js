/* Read-only projection of captured events. No execution, timing estimation or model invocation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AgentTraceModel=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const ref=(source,seq)=>({source,seq});
const resultStatus={passed:'ok',failed:'error',blocked:'blocked',denied:'denied',unknown:'unknown',cancelled:'cancelled'};
const nodeLabels={rules:'读取规则',ci:'读取 CI',join:'合并证据',approval:'操作审批',write:'业务写入',readback:'读回验收',runtime:'运行时'};
const typeLabels={start:'启动',complete:'完成',checkpoint:'检查点',crash:'进程崩溃',restore:'恢复',commit:'业务提交',deduplicate:'幂等复用',cancel:'取消',blocked:'阻断',done:'验收完成'};
function buildTrace(source){
 if(!source||!['project','durable'].includes(source.engine))throw new TypeError('Expected captured project or durable trace source');
 const s=source,tracks=[],highlights=[];
 const highlight=(label,detail,status,refs)=>highlights.push({label,detail,status,refs});
 const track=(id,label,axis,spans)=>tracks.push({id,label,axis,unit:axis==='tick'?'模拟 tick':'事件序号',spans});
 const span=(id,label,start,end,status,kind,refs,details)=>({id,label,start,end,status,kind,refs,details:details||''});
 if(s.engine==='project'){
  const outer=(s.outerEvents||[]).map((e,i)=>({...e,seq:e.seq??i+1}));
  const runtime=s.runtimeEvents||[],messages=s.messages||[],ledger=s.ledger||[];
  const terminalStatus=resultStatus[s.resultKind]||'info';
  track('outer','业务编排','seq',outer.map(e=>{
   let status='info';
   if(e.stage==='验收')status=terminalStatus;
   else if(e.stage==='安全')status='blocked';
   else if(e.stage==='Harness'&&e.text.includes('回执丢失'))status='unknown';
   else if(e.stage==='CI'&&e.text.includes('失败'))status='blocked';
   return span('outer-'+e.seq,e.stage,e.seq,e.seq,status,'outer',[ref('outerEvents',e.seq)],e.text);
  }));
  const runtimeSpans=[];
  let active=null;
  const finishCall=()=>{
   if(!active)return;
   const children=active.events, end=children.at(-1), execution=children.find(e=>e.stage==='execute'), feedback=children.find(e=>e.stage==='feedback');
   const validation=children.find(e=>e.stage==='validate'), approval=children.find(e=>e.stage==='approval'), r=execution?.payload?.result||{};
   let status='pending',label=active.name;
   if(validation?.payload?.result?.ok===false)status='blocked';
   else if(approval?.payload?.code==='approval_denied')status='denied';
   else if(r.code==='ack_lost'){status='unknown';label+=' · 回执未知';}
   else if(r.ok===false)status='error';
   else if(r.run?.status==='failed')status='blocked';
   else if(execution&&feedback){status='ok';if(r.deduplicated)label+=' · 复用业务登记';}
   if(!execution&&status==='pending'&&s.resultKind==='blocked'&&active.name==='write_report'){
    status='blocked';label+=' · 安全门禁拦截';
   }
   const refs=children.map(e=>ref('runtimeEvents',e.seq));
   if(!execution&&status==='blocked'&&s.resultKind==='blocked'){
    const final=outer.filter(e=>e.stage==='验收').at(-1);if(final)refs.push(ref('outerEvents',final.seq));
   }
   const stageNames={model:'模型',validate:'校验',approval:'审批',execute:'执行',feedback:'回填'};
   const details=children.map(e=>(stageNames[e.stage]||e.stage)+' #'+e.seq+' '+(e.stage==='execute'&&e.payload?.result?.code==='ack_lost'?'写入回执丢失，不等于没有写入':e.title)).join(' → ')+(execution?'':'；未观察到工具执行')+(feedback?'':'；未观察到结果回填')+(r.ok===true&&active.name==='read_report'&&s.resultKind==='failed'?'；工具返回成功不代表外层业务验收通过':'');
   runtimeSpans.push({...span('runtime-call-'+active.id,label,children[0].seq,end.seq,status,'call',refs,details),pendingLabel:active.name||'工具请求'});active=null;
  };
  for(const e of runtime){
   const p=e.payload||{};
   if(e.stage==='model'&&p.output&&typeof p.output==='object'&&p.output.id){
    finishCall();active={id:p.output.id,name:p.output.name,events:[e]};continue;
   }
   if(active){
    const callId=p.call?.id||p.id||p.tool_call_id;
    if(['validate','approval','execute','feedback'].includes(e.stage)&&(!callId||callId===active.id)){
     active.events.push(e);if(e.stage==='feedback')finishCall();continue;
    }
    finishCall();
   }
   // Final model output and other distinct events do not assert business completion.
   runtimeSpans.push(span('runtime-'+e.seq,e.title||e.stage,e.seq,e.seq,e.stage==='budget'?'blocked':'info',e.stage,[ref('runtimeEvents',e.seq)],typeof p.output==='string'?p.output:''));
  }
  finishCall();
  track('runtime','运行框架内部','seq',runtimeSpans);
  const responses=new Map();
  messages.forEach((m,i)=>{if(!m.method&&m.id!==undefined)responses.set(m.id,{m,seq:i+1});});
  const wire=[];
  messages.forEach((m,i)=>{
   const seq=i+1;
   if(!m.method)return;
   if(m.id===undefined){wire.push(span('wire-'+seq,m.method,seq,seq,'info','notification',[ref('messages',seq)],'单向通知，没有请求 ID'));return;}
   const found=responses.get(m.id),name=m.params?.name,label=name||m.method;
   const refs=[ref('messages',seq)];
   if(found)refs.push(ref('messages',found.seq));
   const status=found?(found.m.error||found.m.result?.isError?'error':'ok'):'unknown';
   wire.push(span('wire-'+seq,label,seq,found?.seq??seq,status,'rpc',refs,found?'请求 ID '+m.id+' 收到配对响应':'请求 ID '+m.id+' 未见配对响应'));
  });
  track('wire','MCP 协议消息','seq',wire);
  const ack=runtime.find(e=>e.stage==='execute'&&e.payload?.result?.code==='ack_lost');
  const ackOuter=outer.find(e=>e.stage==='Harness'&&e.text.includes('回执丢失'));
  const missingSave=wire.find(w=>w.label==='save_draft'&&w.status==='unknown');
  if(ack&&ackOuter&&ledger.length>0){
   highlight('回执未知不等于没写入','运行框架出现 ack_lost，外层记录写入成功但回执丢失；最终业务账本实际 '+ledger.length+' 份。首次提交已经发生。','unknown',[ref('runtimeEvents',ack.seq),ref('outerEvents',ackOuter.seq),...(missingSave?.refs||[])]);
  }
  const dedup=runtime.find(e=>e.stage==='execute'&&e.payload?.result?.deduplicated);
  if(dedup)highlight('重试复用业务登记','执行回执明确标记 deduplicated；没有将重试当成新的业务提交。','ok',[ref('runtimeEvents',dedup.seq)]);
  const final=outer.filter(e=>e.stage==='验收').at(-1);
  const readback=wire.find(w=>w.label==='verify_draft');
  if(s.resultKind==='failed'&&final){
   highlight('业务验收失败','工具返回不代表草案正确；实际验收结果是：'+final.text,'error',[ref('outerEvents',final.seq),...(readback?.refs||[])]);
  }
  if(s.resultKind==='blocked'&&final){
   const refs=[ref('outerEvents',final.seq)];
   if(!s.state?.runtimePhase&&runtime.length===0&&wire.length===0)
    highlight('在启动运行框架之前阻断','上下文/证据门禁已阻断，未调用业务工具，不能伪造模型或 MCP span。'+final.text,'blocked',refs);
   else if(!wire.some(w=>w.label==='save_draft'))
    highlight('未发送保存请求','阻断发生在保存调用之前。'+final.text,'blocked',refs);
   else highlight('流程阻断',final.text,'blocked',refs);
  }
  if(s.resultKind==='denied'&&final)highlight('用户拒绝审批',final.text,'denied',[ref('outerEvents',final.seq)]);
 }else{
  const e=s.events||[],ledger=s.ledger||[],byNode=new Map(),pending=new Map();
  const list=id=>{if(!byNode.has(id))byNode.set(id,[]);return byNode.get(id)};
  const point=(ev,status,label)=>list(ev.node).push(span('event-'+ev.seq,label||typeLabels[ev.type]||ev.type,ev.t,ev.t,status,ev.type,[ref('events',ev.seq)],ev.reason||ev.actionId||(ev.checkpointSeq?'检查点 #'+ev.checkpointSeq:'')));
  function close(start,end,status){
   list(start.node).push(span('attempt-'+start.seq,(nodeLabels[start.node]||start.node)+' · 第 '+start.attempt+' 次',start.t,end.t,status,'attempt',[ref('events',start.seq),ref('events',end.seq)],end.reason||end.result||typeLabels[end.type]||end.type));
  }
  for(const ev of e){
   if(ev.type==='start'){pending.set(ev.node,ev);continue;}
   if(ev.type==='complete'||ev.type==='blocked'){
    const start=pending.get(ev.node);
    const status=ev.type==='blocked'?(ev.node==='readback'?'error':ev.node==='approval'?'denied':'blocked'):ev.result==='red'?'blocked':'ok';
    if(start){close(start,ev,status);pending.delete(ev.node)}else point(ev,status);
    continue;
   }
   if(ev.type==='crash'||ev.type==='cancel'){
    const status=ev.type==='cancel'?'cancelled':'unknown';
    for(const start of pending.values())close(start,ev,status);
    pending.clear();point(ev,status);continue;
   }
   const status=ev.type==='done'||ev.type==='commit'||ev.type==='deduplicate'?'ok':'info';
   point(ev,status);
  }
  for(const start of pending.values())list(start.node).push(span('attempt-'+start.seq,nodeLabels[start.node]||start.node,start.t,start.t,'pending','attempt',[ref('events',start.seq)],'未观察到完成事件'));
  for(const [node,spans] of byNode)track(node,nodeLabels[node]||node,'tick',spans.sort((a,b)=>a.start-b.start||a.refs[0].seq-b.refs[0].seq));
  const crash=e.find(x=>x.type==='crash'),restore=e.find(x=>x.type==='restore'),firstCommit=e.find(x=>x.type==='commit'),dedup=e.find(x=>x.type==='deduplicate'),cancel=e.find(x=>x.type==='cancel'),badRead=e.find(x=>x.node==='readback'&&x.type==='blocked');
  if(crash&&restore){
   const saved=(s.checkpoints||[]).find(c=>c.seq===restore.checkpointSeq);
   highlight('恢复到真实检查点','恢复检查点 #'+restore.checkpointSeq+'；已持久化 '+(saved?.completedNodes?.length??restore.completedNodes?.length??0)+' 个节点，未持久节点可能重跑。','info',[ref('events',crash.seq),ref('events',restore.seq),...(saved?[ref('events',saved.seq)]:[])]);
  }
  if(crash&&firstCommit&&firstCommit.seq<crash.seq)highlight('外部账本不会随进程状态回退','崩溃之前已有真实 commit；恢复的是工作流状态，不是撤回业务操作。','unknown',[ref('events',firstCommit.seq),ref('events',crash.seq)]);
  if(dedup)highlight('稳定操作 ID 去重','恢复后观察到 deduplicate 事件。','ok',[ref('events',dedup.seq)]);
  if(cancel)highlight('取消停止后续执行','取消时真实业务账本 '+cancel.businessWrites+' 份，最终读回 '+(s.endState?.verified?'已通过':'未完成')+'。取消不是撤销。','cancelled',[ref('events',cancel.seq),...(firstCommit&&firstCommit.seq<cancel.seq?[ref('events',firstCommit.seq)]:[])]);
  if(badRead)highlight('读回验收未通过','真实读回阻断：'+badRead.reason+'；账本实际 '+ledger.length+' 份，不是模型执行失败。','error',[ref('events',badRead.seq),...e.filter(x=>x.type==='commit').map(x=>ref('events',x.seq))]);
 }
 const summary='实际终态：'+({passed:'读回通过',failed:'验收失败',blocked:'阻断',denied:'拒绝',unknown:'未知',cancelled:'已取消'}[s.resultKind]||'未提供')+'；业务登记 '+s.records+' 份；写入尝试 '+s.attempts+' 次。'+(s.gatePassed===true?'符合本案例预期。':s.gatePassed===false?'未符合本案例预期。':'未提供门禁结果。');
 return {engine:s.engine,caseId:s.caseId,name:s.name,gatePassed:s.gatePassed,resultKind:s.resultKind,records:s.records,attempts:s.attempts,verdict:copy(s.verdict),tracks,highlights,summary};
}
return {buildTrace};
});

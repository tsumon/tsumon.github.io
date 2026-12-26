/* An observation-driven guided task using the same real simulated Harness runtime. */
(function (root) {
  'use strict';
  const runtime = typeof module !== 'undefined' && module.exports ? require('./agent-engine.js') : root.AgentHarnessLab;
  const clone = o=>JSON.parse(JSON.stringify(o));
  const cases = ['normal','ci-failed','ack-lost','ack-lost-unsafe'];
  const strategies=['react','plan','workflow'];
  const order = ['search_docs','check_ci'];
  const names = {search_docs:'查发布规则',check_ci:'检查 CI',write_report:'写入清单',read_report:'读回验收',read_failed_log:'诊断失败',stop:'停止发布',finish:'完成核验'};
  function start(caseName='normal',first='search_docs',beat='ready',strategy='react',comparison={}) {
    if(!cases.includes(caseName)||!order.includes(first)||!strategies.includes(strategy))throw Error('Invalid journey setup');
    if(strategy==='workflow')first='search_docs';
    return {scene:'journey',caseName,first,beat,strategy,comparison:clone(comparison),
      runtime:runtime.makeState(caseName.startsWith('ack-lost')?'ack-lost':'normal',
      8,caseName!=='ack-lost-unsafe','workflow',{first,ci:caseName==='ci-failed'?'red':'green',strategy})};
  }
  function lastBack(r){ return r.messages.findLast(m=>m.role==='tool'); }
  function evidence(r) { return runtime.workflowEvidence(r.messages); }
  function facts(s) {
    const r=s.runtime,{docs,ci,diagnosis}=evidence(r);
    const returned=r.messages.filter(m=>m.role==='tool');
    const last=lastBack(r);
    const active=r.pending?.name;
    const slots=s.strategy==='plan'?r.plan.steps:[s.first,s.first==='search_docs'?'check_ci':'search_docs',
      ...(ci?.status==='failed'?['read_failed_log','stop']:['write_report','read_report'])];
    return {docs,ci,diagnosis,last,active,round:r.messages.filter(m=>m.tool_call).length,returned:returned.length,
      slots:slots.map(name=>{
        const result=returned.findLast(m=>m.name===name&&m.content.ok);
        const failedCI=name==='check_ci'&&result?.content.run.status==='failed';
        return {name,label:names[name],status:failedCI?'failed':result||name==='stop'&&runtime.terminal(r.phase)?'complete':active===name?'current':'waiting'};
      }),writes:r.deliveries.length,attempts:r.writeAttempts,
      both:Boolean(docs?.length&&ci),missing:!docs?.length?'search_docs':!ci?'check_ci':null,
      readback:returned.findLast(m=>m.name==='read_report'&&m.content.ok)?.content};
  }
  function request(s,action='step') {
    s.runtime=runtime.next(s.runtime,action);
    s.beat=runtime.terminal(s.runtime.phase)?'done':'request';
    if(s.beat==='done') {
      const key=s.caseName;
      s.comparison[key] ||= {};
      s.comparison[key][s.strategy]={caseName:key,first:s.first,phase:s.runtime.phase,attempts:s.runtime.modelCalls,
        writes:s.runtime.writes,toolResults:s.runtime.messages.filter(m=>m.role==='tool').length,
        trace:s.runtime.strategyTrace.map(e=>e.kind+':'+(e.target||e.to||e.version)),
        planRevision:s.runtime.plan?.version||0,diagnosticAttempts:s.runtime.diagnosticAttempts};
    }
  }
  function next(input,action='step') {
    let s=clone(input);
    if(s.beat==='done')return s;
    const r=s.runtime;
    switch(s.beat){
      case 'ready': if(action==='step')s.beat='chooseOrder'; break;
      case 'chooseCase':
        if(cases.includes(action)) s=start(action,s.first,'chooseOrder',s.strategy,s.comparison);
        else if(action==='back')s.beat='chooseOrder';
        break;
      case 'chooseOrder':
        if(action==='case')s.beat='chooseCase';
        else if(order.includes(action)){
          s=start(s.caseName,action,'request',s.strategy,s.comparison);request(s);
        }
        break;
      case 'request': {
        if(action!=='step')break;
        s.runtime=runtime.next(r);
        if(s.runtime.phase==='approval')s.beat='approval';
        else if(s.runtime.phase==='feedback')s.beat='rejected';
        else if(s.runtime.phase==='execute'){
          s.runtime=runtime.next(s.runtime);
          s.beat=s.runtime.receipt?.code==='ack_lost'?'lost':'tool';
        }
        break;
      }
      case 'approval':
        if(action==='approve'){
          s.runtime=runtime.next(runtime.next(r,'approve'));
          s.beat=s.runtime.receipt?.code==='ack_lost'?'lost':'tool';
        }else if(action==='deny'){
          s.runtime=runtime.next(r,'deny');s.beat='refused';
        }
        break;
      case 'tool':
        if(action==='step'){s.runtime=runtime.next(r);s.beat='returned';}
        break;
      case 'rejected':
      case 'lost':
      case 'refused':
        if(action==='step'){s.runtime=runtime.next(r);request(s);}
        break;
      case 'returned':
        if(action==='step')request(s);
        else if(action==='early'&&((facts(s).missing&&facts(s).returned===1)||
          (facts(s).ci?.status==='failed'&&!facts(s).diagnosis)))request(s,'propose_early');
        break;
    }
    return s;
  }
  function restore(raw){
    try{
      const s=JSON.parse(raw);
      if(!s||s.scene!=='journey'||!cases.includes(s.caseName)||!order.includes(s.first)||!strategies.includes(s.strategy)||!s.comparison||typeof s.comparison!=='object')return null;
      const r=runtime.restore(JSON.stringify(s.runtime));
      if(!r||r.mission!=='workflow'||r.workflowFirst!==s.first||r.idempotency!==(s.caseName!=='ack-lost-unsafe')||r.strategy!==s.strategy||
        r.scenario!==(s.caseName.startsWith('ack-lost')?'ack-lost':'normal')||
        r.ciMode!==(s.caseName==='ci-failed'?'red':'green'))return null;
      const phases={ready:['model'],chooseOrder:['model'],chooseCase:['model'],request:['validate'],approval:['approval'],
        tool:['feedback'],returned:['model'],rejected:['feedback'],lost:['feedback'],refused:['feedback'],done:['done','blocked','budget']};
      if(!phases[s.beat]?.includes(r.phase))return null;
      if(['ready','chooseOrder','chooseCase'].includes(s.beat)&&r.modelCalls!==0)return null;
      s.runtime=r;return s;
    }catch{return null;}
  }
  const api={start,next,restore,facts,names,cases,strategies};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.AgentJourneyEngine=api;
})(globalThis);

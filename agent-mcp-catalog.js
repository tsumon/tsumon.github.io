// Deterministic teaching model of two already initialized MCP sessions.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);
  else api.mount();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const servers=['docs','repo'];
  const label={docs:'文档服务器',repo:'代码服务器'};
  function args(version){return version===1?{keyword:'发布规则'}:{query:'发布规则',limit:2};}
  function session(){return {live:1,snapshot:1,plan:1,stale:false,fail:false,notices:0,lists:0,requests:0,executions:0,result:'ready'};}
  function create(){return {selected:'docs',sessions:{docs:session(),repo:session()}};}
  function transition(state,action,value){
    if(action==='reset')return create();
    if(action==='select')return servers.includes(value)?{...state,selected:value}:state;
    const key=state.selected,old=state.sessions[key],s={...old};
    if(action==='fail'){s.fail=Boolean(value);}
    else if(action==='upgrade'){
      if(s.live!==1)return state;
      s.live=2;s.result='changed';
    }else if(action==='notice'){
      if(s.live===1)return state;
      // list_changed has no generation or new schema. Invalidate only.
      s.stale=true;s.notices++;s.result='noticed';
    }else if(action==='refresh'){
      s.lists++;
      if(s.fail){s.stale=true;s.result='refreshFailed';}
      else {s.snapshot=s.live;s.stale=false;s.result='refreshed';}
    }else if(action==='replan'){
      if(s.stale){s.result='notFresh';}
      else {s.plan=s.snapshot;s.result='replanned';}
    }else if(action==='call'){
      if(s.stale){s.result='notFresh';}
      else if(s.plan!==s.snapshot){s.result='oldPlan';}
      else{
        s.requests++;
        if(s.plan!==s.live)s.result='rejected';
        else{s.executions++;s.result='success';}
      }
    }else return state;
    return {...state,sessions:{...state.sessions,[key]:s}};
  }
  const result={
    ready:'已初始化并发现工具。当前三份契约都是 v1。',
    changed:'服务端已更新，客户端和计划还不知道。现在试着直接调用。',
    noticed:'收到目录变更通知：只标记本连接的快照过期，没有新参数，也没有执行工具。',
    refreshFailed:'tools/list 未返回有效新目录；保留最后一次成功的快照，但标为过期。',
    refreshed:'tools/list 已返回新目录并覆盖旧快照。注意：原先准备好的调用不会自动改写。',
    replanned:'按客户端当前快照构造调用参数，发送前做本地校验；服务器仍会独立校验。',
    notFresh:'本地拦截：目录已标记过期，先成功刷新，不执行工具。',
    oldPlan:'本地拦截：待执行参数仍是旧契约，必须重新规划并校验。',
    rejected:'服务器拒绝：旧参数未满足最新 schema。虽然请求发出了，但没有执行搜索。',
    success:'服务器按最新契约校验并执行。这次读到了虚拟搜索结果。'
  };
  function mount(){
    const lab=document.getElementById('mcp-catalog-lab');
    if(!lab||lab.dataset.ready)return;lab.dataset.ready='1';
    let state=create();
    const el=id=>lab.querySelector('#catalog-'+id);
    const contract=v=>v===1?'keyword':'query + limit';
    function paint(){
      const s=state.sessions[state.selected],other=state.sessions[state.selected==='docs'?'repo':'docs'];
      el('selected').value=state.selected;el('fail').checked=s.fail;
      el('server-name').textContent=label[state.selected];
      for(const [id,v] of [['live',s.live],['snapshot',s.snapshot],['plan',s.plan]]){
        el(id).textContent='v'+v;el(id+'-card').dataset.version=v;
        el(id+'-params').textContent=id==='plan'?JSON.stringify(args(v)):contract(v);
      }
      el('snapshot-card').dataset.stale=String(s.stale);
      el('fresh').textContent=s.stale?'已知过期':'未标过期';
      el('plan-state').textContent=s.plan===s.snapshot?'匹配快照':'不匹配快照';
      el('other').textContent=(state.selected==='docs'?label.repo:label.docs)+' · 真值 v'+other.live+' · 快照 v'+other.snapshot+' · 执行 '+other.executions+' 次';
      el('counts').textContent='通知 '+s.notices+' · 刷新请求 '+s.lists+' · 调用请求 '+s.requests+' · 实际执行 '+s.executions;
      el('result').textContent=result[s.result];
      el('result').dataset.result=s.result;
      el('receipt').textContent=s.result==='success'?(state.selected==='docs'?'返回：发布规则.pdf · 第 3 页':'返回：release.yml · 第 8 行'):'没有新搜索结果';
      el('upgrade').disabled=s.live===2;el('notice').disabled=s.live===1;
      el('wire').textContent=s.result==='noticed'?'← notifications/tools/list_changed':s.result==='refreshFailed'||s.result==='refreshed'?'→ tools/list':s.result==='success'||s.result==='rejected'?'→ tools/call':'宿主本地状态';
    }
    for(const id of ['upgrade','notice','refresh','replan','call','reset'])el(id).addEventListener('click',()=>{state=transition(state,id);paint();});
    el('selected').addEventListener('change',e=>{state=transition(state,'select',e.target.value);paint();});
    el('fail').addEventListener('change',e=>{state=transition(state,'fail',e.target.checked);paint();});
    const reveal=()=>{if(location.hash==='#mcp-catalog-lab')lab.open=true;};
    window.addEventListener('hashchange',reveal);reveal();paint();
  }
  return {create,transition,args,mount};
});

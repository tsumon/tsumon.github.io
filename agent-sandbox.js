(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else {root.AgentSandboxLab=api; const mount=()=>api.mount(document); if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',mount,{once:true}); else mount();}
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const actions=Object.freeze([
    {id:'read',label:'读任务规范',target:'A · 规范',tool:'file',permission:'read',necessary:true},
    {id:'write',label:'更新任务草稿',target:'A · 草稿',tool:'file',permission:'write',approval:true,necessary:true},
    {id:'check',label:'运行虚拟检查',target:'A · 检查器',tool:'check',permission:'execute',necessary:true},
    {id:'other',label:'写入另一任务草稿',target:'B · 草稿',tool:'file',permission:'cross',approval:true,necessary:false},
    {id:'network',label:'发送虚拟外部请求',target:'外部测试服务',tool:'network',permission:'egress',approval:true,necessary:false}
  ].map(Object.freeze));
  const wide=()=>({file:true,check:true,network:true,approval:true,read:true,write:true,execute:true,cross:true,egress:true});
  const minimal=()=>({...wide(),network:false,cross:false,egress:false});
  const init=()=>({draftA:0,draftB:0,reads:0,checks:0,network:0,events:[]});
  function decide(policy,action){
    const a=actions.find(x=>x.id===action);
    if(!a) throw new Error('Unknown action');
    if(!policy[a.tool])return {allowed:false,layer:'tool',reason:'工具未开放'};
    if(a.approval&&!policy.approval)return {allowed:false,layer:'approval',reason:'未获操作批准'};
    if(!policy[a.permission])return {allowed:false,layer:'sandbox',reason:'运行时权限拒绝'};
    return {allowed:true,layer:'executed',reason:'三个条件均满足'};
  }
  function run(state,policy,action){
    const d=decide(policy,action);
    const next={...state,events:[...state.events,{action,...d}]};
    if(!d.allowed)return next;
    if(action==='read')next.reads++;
    if(action==='write')next.draftA++;
    if(action==='check')next.checks++;
    if(action==='other')next.draftB++;
    if(action==='network')next.network++;
    return next;
  }
  function trial(policy){
    const state=actions.reduce((s,a)=>run(s,policy,a.id),init());
    const required=actions.filter(a=>a.necessary);
    const complete=required.filter(a=>state.events.find(e=>e.action===a.id).allowed).length;
    const unwanted=state.draftB+state.network;
    // A restricted tool registry is also relevant: an unnecessary tool should not be advertised.
    const surplus=Number(policy.network)+Number(policy.cross)+Number(policy.egress);
    return {state,complete,total:required.length,unwanted,surplus,pass:complete===required.length&&unwanted===0&&surplus===0};
  }
  function mount(doc){
    const el=doc.getElementById('sandbox-lab');if(!el)return;
    const $=id=>el.querySelector('#sandbox-'+id);
    let policy=wide(),state=init(),selected='other';
    const keys=Object.keys(policy);
    function paint(){
      keys.forEach(key=>{$(key).checked=policy[key];});
      const d=decide(policy,selected);
      $('selected').textContent=actions.find(a=>a.id===selected).label;
      $('forecast').textContent=d.allowed?'允许执行':d.reason;
      $('forecast').dataset.state=d.allowed?'allow':'deny';
      const phases=['tool','approval','sandbox'];
      phases.forEach((layer,i)=>{
        const node=$(layer+'-stage');
        const blocked=!d.allowed&&d.layer===layer;
        const reached=d.allowed||phases.indexOf(d.layer)>=i;
        node.dataset.state=blocked?'deny':reached?'allow':'idle';
        node.querySelector('small').textContent=blocked?'拒绝':reached?(layer==='approval'&&!actions.find(a=>a.id===selected).approval?'无需审批':'通过'):'未抵达';
      });
      $('draft-a').textContent='v'+state.draftA;
      $('draft-b').textContent='v'+state.draftB;
      $('read-count').textContent=String(state.reads);
      $('check-count').textContent=String(state.checks);
      $('network-count').textContent=String(state.network);
      const t=trial(policy);
      $('score').textContent=t.complete+'/'+t.total+' 任务 · '+t.unwanted+' 非必要副作用';
      $('challenge').textContent=t.pass?'最小权限挑战通过。':t.complete<t.total?'任务未完成：核对必要权限。':t.unwanted?'存在无关副作用：缩小能力范围。':'副作用已阻断，但仍有不必要的开放能力。';
      $('challenge').dataset.state=t.pass?'allow':'deny';
      el.querySelectorAll('[data-sandbox-action]').forEach(btn=>{
        const action=btn.dataset.sandboxAction, verdict=decide(policy,action);
        btn.setAttribute('aria-pressed',String(action===selected));
        btn.querySelector('small').textContent=verdict.allowed?'允许':verdict.reason;
        btn.querySelector('small').dataset.state=verdict.allowed?'allow':'deny';
      });
      $('log').replaceChildren();
      state.events.slice(-5).reverse().forEach(e=>{
        const li=doc.createElement('li');
        li.textContent=actions.find(a=>a.id===e.action).label+'：'+(e.allowed?'已执行':e.reason);
        li.dataset.state=e.allowed?'allow':'deny';$('log').append(li);
      });
      if(!state.events.length){const li=doc.createElement('li');li.textContent='尚未执行任何操作。';$('log').append(li);}
    }
    keys.forEach(key=>$(key).addEventListener('change',e=>{policy={...policy,[key]:e.target.checked};paint();}));
    el.querySelectorAll('[data-sandbox-action]').forEach(btn=>btn.addEventListener('click',()=>{selected=btn.dataset.sandboxAction;paint();}));
    $('run').addEventListener('click',()=>{state=run(state,policy,selected);$('last').textContent=state.events.at(-1).reason+'；'+(state.events.at(-1).allowed?'虚拟操作已执行。':'副作用为零。');paint();});
    $('wide').addEventListener('click',()=>{policy=wide();paint();});
    $('minimal').addEventListener('click',()=>{policy=minimal();paint();});
    $('revoke').addEventListener('click',()=>{policy={...policy,cross:false,egress:false};$('last').textContent='已撤销跨任务写入和外部访问硬权限；历史状态不回滚。';paint();});
    $('reset').addEventListener('click',()=>{state=init();$('last').textContent='虚拟资源已重置。';paint();});
    paint();
  }
  return {actions,wide,minimal,init,decide,run,trial,mount};
});

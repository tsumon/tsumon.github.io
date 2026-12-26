(function(root,factory){
  const api=factory(); if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.AgentMemory=api; if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  // Educational token estimate: CJK characters plus whitespace-separated words.
  // Deliberately not a model tokenizer or embedding API.
  function units(text){return (text.match(/[\u3400-\u9fff]|[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*|[^\s\u3400-\u9fffA-Za-z0-9]/g)||[]).length;}
  function entry(id,label,source,text,facts=[],tags=[]){return {id,label,source,text,facts,tags,cost:units(text)};}
  const system=entry('system','系统约束','fixed','只根据装入的证据回答，不知道时明确缺失。');
  const query=entry('query','当前提问','fixed','发布采购服务需要哪些检查？还需要谁批准？',[],['发布','采购','审批']);
  const history=[
    entry('rule','发布规则','history','采购服务发布前需要通过单元测试及集成测试；必须由维护者批准后才能发布，缺一不可。',['tests','approval'],['发布','采购','审批']),
    entry('region','部署约束','history','该服务目前部署在两个地区。更新先灰度一个地区，检查错误率后再继续。',['canary'],['部署','灰度']),
    entry('meeting','会议纪要','history','明天会议改为上午九点，议题包括任务分配、文档整理、演示顺序和会后反馈。',[],['会议']),
    entry('ui','页面讨论','history','控制台页面新增了深色主题与帮助入口，设计人员正在检查手机端文字的换行。',[],['页面']),
    entry('ci','最新工具回执','history','当前 CI 单元与集成测试均通过，等待人工批准。',['green'],['发布','审批'])];
  const summary=entry('summary','旧历史摘要','summary','采购发布需单元及集成测试，维护者批准。',['tests','approval'],['发布','采购','审批']);
  const savedRule=entry('stored-rule','已保存：发布规则','store','采购服务发布必须通过单元和集成测试，并由维护者批准。',['tests','approval'],['发布','采购','审批']);
  const distractor=entry('stored-ui','已保存：页面偏好','store','控制台默认深色主题。',[],['页面']);
  const labels={tests:'单元与集成测试',approval:'维护者批准',green:'当前测试状态：已通过',canary:'先灰度一个地区'};
  function overlap(a,b){return a.filter(x=>b.includes(x)).length;}
  function packCorpus({budget,fixed,history=[],store=[],summary=null,strategy='retrieve',queryTags=[],scope=null,requiredFacts=[]}={}){
    // Cost comes from the actual text, never from a caller's cached estimate.
    const copyEntry=e=>{const result=JSON.parse(JSON.stringify(e));result.cost=units(result.text);result.facts=Array.isArray(result.facts)?result.facts:[];result.tags=Array.isArray(result.tags)?result.tags:[];return result;};
    const limit=Number.isFinite(budget)&&budget>=0?budget:0;
    const required=[...new Set(requiredFacts)], mandatory=(fixed||[]).map(copyEntry), rejected=[];
    function scoped(e){
      if(!scope)return true;
      if(e.tenant!==scope.tenant){rejected.push({id:e.id,reason:'tenant_mismatch'});return false;}
      if(e.version!==scope.version){rejected.push({id:e.id,reason:'version_mismatch'});return false;}
      return true;
    }
    const available=history.filter(scoped).map(copyEntry), records=store.filter(scoped).map(copyEntry);
    const packedSummary=summary&&scoped(summary)?copyEntry(summary):null;
    const fixedCost=mandatory.reduce((n,e)=>n+e.cost,0);
    if(fixedCost>limit)return {groups:[],used:0,budget:limit,excluded:[],facts:[],missing:required,retained:0,rejected,blocked:true,reason:'fixed_budget_exceeded',fixedCost};
    const groups=[...mandatory],excluded=[];let used=fixedCost;
    const add=e=>{if(used+e.cost<=limit){groups.push(e);used+=e.cost;return true;}excluded.push(e);return false;};
    if(strategy==='retrieve'){
      const matching=records.filter(e=>overlap(e.tags,queryTags)>0).sort((a,b)=>overlap(b.tags,queryTags)-overlap(a.tags,queryTags));
      matching.forEach(add);[...available].reverse().forEach(add);
    }else if(strategy==='summary'){
      if(packedSummary)add(packedSummary);
      if(available.length)add(available.at(-1));
    }else{
      for(const e of [...available].reverse()){
        if(!add(e)){for(const older of available.slice(0,available.indexOf(e)).reverse())excluded.push(older);break;}
      }
    }
    const facts=[...new Set(groups.flatMap(e=>e.facts))];
    return {groups,used,budget:limit,excluded,facts,missing:required.filter(f=>!facts.includes(f)),retained:available.filter(e=>groups.some(g=>g.id===e.id)).length,rejected,blocked:false,reason:null,fixedCost};
  }
  function pack({budget=100,strategy='tail',session='thread',saved=true}={}){
    const available=session==='new'?[history[4]]:history;
    const result=packCorpus({budget,fixed:[system,query],history:available,store:saved?[savedRule,distractor]:[distractor],summary:session==='new'?null:summary,strategy,queryTags:query.tags,requiredFacts:['tests','approval']});
    const {facts}=result;
    return {...result,answer:(facts.includes('tests')?'先通过单元及集成测试。':'缺少测试规则。')+(facts.includes('approval')?'发布前由维护者批准。':'批准人无法确认。')+(facts.includes('green')?' 当前 CI 已通过，尚未获批。':' 当前 CI 状态不明。')};
  }
  function mount(){
    const $=id=>document.getElementById('mem-'+id);if(!$('budget'))return;
    let session='thread',saved=true;
    const create=(tag,cls,content)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(content!=null)e.textContent=content;return e;};
    const read=()=>document.querySelector('input[name="mem-strategy"]:checked').value;
    function update(){
      const model=pack({budget:Number($('budget').value),strategy:read(),session,saved});
      $('budget-value').textContent=String(model.budget);$('total').textContent=`${model.used} / ${model.budget}`;
      $('session-label').textContent=session==='new'?'新会话 · 原线程历史不可见':'原线程 · 历史已恢复';
      $('stored').textContent=saved?'发布规则已保存':'发布规则未保存';
      $('store-toggle').textContent=saved?'撤回长期记忆':'保存发布规则';
      $('new').disabled=session==='new';$('restore').disabled=session==='thread';
      const bar=$('bar');bar.replaceChildren();
      const chunks=$('chunks');chunks.replaceChildren();
      for(const e of model.groups){const block=create('span','mem-segment mem-'+e.source);block.style.flexBasis=`${(e.cost/model.budget)*100}%`;block.textContent=e.label+' '+e.cost;block.title=e.text;bar.append(block);
        const card=create('div','mem-packet mem-'+e.source);const title=create('div','mem-packet-title',e.label);title.append(create('small','',`${e.cost} 单位`));card.append(title,create('p','',e.text));chunks.append(card);}
      const spare=create('span','mem-segment mem-spare',`空余 ${model.budget-model.used}`);spare.style.flexBasis=`${(model.budget-model.used)*100}%`;bar.append(spare);
      const facts=$('facts');facts.replaceChildren();['tests','approval','green','canary'].forEach(f=>facts.append(create('li',model.facts.includes(f)?'mem-hit':'mem-miss',`${model.facts.includes(f)?'✓':'○'} ${labels[f]}`)));
      $('answer').textContent=model.answer;
      $('why').textContent=model.missing.length?'必要依据不全：模型不能从未装入的内容中直接读取它。':'必要的两项规则均进入了上下文，本次回答有据可依。';
      const omitted=$('omitted');omitted.replaceChildren();const ids=new Set(model.groups.map(e=>e.id));
      history.forEach(e=>{if(!ids.has(e.id))omitted.append(create('li','',`${e.label}（${e.cost} 单位）`));});
      if(!omitted.children.length)omitted.append(create('li','','无完整历史段被排除。'));
    }
    $('budget').addEventListener('input',update);document.querySelectorAll('input[name="mem-strategy"]').forEach(e=>e.addEventListener('change',update));
    $('new').addEventListener('click',()=>{session='new';update();});$('restore').addEventListener('click',()=>{session='thread';update();});
    $('store-toggle').addEventListener('click',()=>{saved=!saved;update();});
    update();
  }
  return {units,pack,packCorpus,mount,history,system,query};
});

(function(root,factory){const api=factory(typeof module==='object'&&module.exports?null:root.AgentRoute);if(typeof module==='object'&&module.exports)module.exports=api;else{root.AgentQueue=api;const mount=()=>api.mount(document);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();}})(typeof globalThis!=='undefined'?globalThis:this,function(Route){'use strict';
function integer(v,d,min,max){return Math.max(min,Math.min(max,Number.isFinite(Number(v))?Math.floor(Number(v)):d));}
function quantile(values,p){if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)];}
function simulate({jobs=[],workers=2,arrivalInterval=2,maxQueue=4,waitLimit=8}={}){
 workers=integer(workers,2,1,16);arrivalInterval=integer(arrivalInterval,2,1,50);maxQueue=integer(maxQueue,4,0,100);waitLimit=integer(waitLimit,8,0,200);
 const rows=jobs.map((j,i)=>{if(!Number.isFinite(j.duration)||j.duration<0||!Number.isInteger(j.duration)||!Number.isFinite(j.cost)||j.cost<0)throw TypeError('Expected finite routed job duration and cost');return {id:j.id??i+1,arrival:i*arrivalInterval,duration:j.duration,cost:j.cost,correct:Boolean(j.correct),outcome:j.status,start:null,end:null,worker:null,state:'pending',wait:null,charged:0};});
 const busy=Array(workers).fill(null),waiting=[],events=[],depth=[];let i=0,t=0;
 const emit=(type,j,extra={})=>events.push({seq:events.length+1,t,type,id:j.id,...extra});
 function start(j,k){j.start=t;j.end=t+j.duration;j.wait=t-j.arrival;j.worker=k+1;j.state='running';j.charged=j.cost;busy[k]=j;emit('start',j,{worker:k+1,charged:j.cost});}
 function drain(){while(waiting.length&&busy.includes(null))start(waiting.shift(),busy.indexOf(null));}
 while(i<rows.length||waiting.length||busy.some(Boolean)){
  for(let k=0;k<workers;k++){const j=busy[k];if(j&&j.end===t){j.state=j.outcome==='budget_blocked'?'budget_stopped':j.correct?'verified':'failed';emit('complete',j,{status:j.state,worker:k+1});busy[k]=null;}}
  // A job can start at exactly its waiting limit. It expires only after crossing it.
  for(let k=0;k<waiting.length;){const j=waiting[k];if(t-j.arrival>waitLimit){waiting.splice(k,1);j.state='expired';j.end=t;emit('expire',j,{wait:t-j.arrival});}else k++;}
  drain();
  while(i<rows.length&&rows[i].arrival===t){const j=rows[i++];emit('arrival',j);
   if(j.duration===0){j.state='preblocked';j.end=t;emit('preblock',j);}
   else if(busy.includes(null))start(j,busy.indexOf(null));
   else if(waiting.length<maxQueue){waiting.push(j);j.state='queued';emit('enqueue',j,{depth:waiting.length});}
   else {j.state='rejected';j.end=t;emit('reject',j);}
  }
  depth.push({t,waiting:waiting.length,running:busy.filter(Boolean).length});
  t++;
 }
 const elapsed=depth.at(-1)?.t??0,completed=rows.filter(j=>['verified','failed','budget_stopped'].includes(j.state)),started=rows.filter(j=>j.start!==null),waits=started.map(j=>j.wait);
 const summary={total:rows.length,completed:completed.length,verified:rows.filter(j=>j.state==='verified').length,failed:rows.filter(j=>j.state==='failed').length,budgetStopped:rows.filter(j=>j.state==='budget_stopped').length,preblocked:rows.filter(j=>j.state==='preblocked').length,rejected:rows.filter(j=>j.state==='rejected').length,expired:rows.filter(j=>j.state==='expired').length,spent:started.reduce((a,j)=>a+j.charged,0),elapsed,throughput:elapsed?completed.length/elapsed:0,waitP50:quantile(waits,.5),waitP95:quantile(waits,.95),peakQueue:Math.max(0,...depth.map(p=>p.waiting)),utilization:elapsed?started.reduce((a,j)=>a+j.duration,0)/(workers*elapsed):0};
 return {config:{workers,arrivalInterval,maxQueue,waitLimit},rows,events,depth,summary};
}
const states={verified:'质量验证通过',failed:'执行完但质量失败',budget_stopped:'执行中预算耗尽',preblocked:'预算预阻断（未执行）',rejected:'队列满拒绝',expired:'等待超时'};
function mount(doc){const root=doc.getElementById('queue-lab');if(!root||root.dataset.queueMounted)return;root.dataset.queueMounted='1';const $=id=>doc.getElementById('queue-'+id),mk=(tag,cl,text)=>{const e=doc.createElement(tag);if(cl)e.className=cl;if(text!=null)e.textContent=text;return e;};const svg=(tag,attrs={})=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};let batch=null;
 function draw(){if(!batch){$('message').textContent='等待上方路由实验的真实任务计划。';return;}const config={jobs:batch.jobs};for(const id of ['workers','arrivalInterval','maxQueue','waitLimit']){config[id]=Number($(id).value);$(id+'-value').textContent=config[id];}const r=simulate(config),s=r.summary;$('message').textContent=`同一批 ${s.total} 个任务 · 路由阈值 ${batch.config?.threshold??'—'} / 每任务预算 ${batch.config?.budget??'—'} · 全批模拟费用 ${batch.summary?.cost??'—'} credits。队列只计已开始的任务。${s.preblocked?` 预算预阻断 ${s.preblocked} 个。`:``}`;
 for(const [id,v] of [['passed',s.verified],['rejected',s.rejected+s.expired],['cost',s.spent],['p95',s.waitP95===null?'—':s.waitP95],['throughput',s.throughput.toFixed(2)],['completion',s.completed]])$(id).textContent=v;
 $('explain').textContent=`完成执行 ${s.completed} 个（通过 ${s.verified}、质量失败 ${s.failed}、执行中预算不足 ${s.budgetStopped}）；队满拒绝 ${s.rejected}、等待超时 ${s.expired}、预算预阻断 ${s.preblocked}。执行槽忙碌率 ${Math.round(s.utilization*100)}%。`;
 const graph=$('curve');graph.replaceChildren();const narrow=doc.defaultView.matchMedia('(max-width:620px)').matches,w=narrow?360:560,h=narrow?182:195,pad={l:34,r:14,t:20,b:36};graph.setAttribute('viewBox',`0 0 ${w} ${h}`);const end=Math.max(1,s.elapsed),peak=Math.max(1,s.peakQueue,r.config.maxQueue,r.config.workers),x=n=>pad.l+n/end*(w-pad.l-pad.r),y=n=>pad.t+(peak-n)/peak*(h-pad.t-pad.b);const txt=(text,a)=>{const t=svg('text',a);t.textContent=text;graph.append(t);};for(const n of [...new Set([0,Math.floor(peak/2),peak])]){graph.append(svg('line',{x1:x(0),x2:x(end),y1:y(n),y2:y(n),class:'queue-grid'}));txt(n,{x:x(0)-7,y:y(n)+4,'text-anchor':'end'});}
 for(const n of [...new Set([0,Math.round(end/2),end])])txt(n,{x:x(n),y:h-19,'text-anchor':'middle'});
 const pts=(key)=>r.depth.map((p,i)=>i?`H${x(p.t)}V${y(p[key])}`:`M${x(p.t)} ${y(p[key])}`).join(' ');
 if(r.depth.length){for(const [key,cl] of [['running','queue-running'],['waiting','queue-waiting']])graph.append(svg('path',{d:pts(key),class:cl}));}
 graph.append(svg('line',{x1:x(0),x2:x(end),y1:y(config.maxQueue),y2:y(config.maxQueue),class:'queue-limit'}));txt('任务数',{x:pad.l,y:12});txt('合成 tick',{x:w/2,y:h-3,'text-anchor':'middle'});
 graph.setAttribute('aria-label',`队列实际峰值 ${s.peakQueue}，队列上限 ${config.maxQueue}，总模拟时长 ${s.elapsed} tick，峰值并行 ${Math.max(0,...r.depth.map(p=>p.running))}`);
 const rows=$('rows');rows.replaceChildren();for(const j of r.rows){const row=mk('li','queue-job');row.dataset.state=j.state;row.append(mk('b','',String(j.id)),mk('span','',states[j.state]||j.state),mk('small','',j.start===null?`未运行 · 0 credits`:`等待 ${j.wait} tick · ${j.charged} credits`));rows.append(row);}
 }
 function load(r){if(!r||!Array.isArray(r.jobs))return;batch=r;draw();}
 for(const id of ['workers','arrivalInterval','maxQueue','waitLimit'])$(id).addEventListener('input',draw);
 $('reset').addEventListener('click',()=>{for(const [id,v] of Object.entries({workers:2,arrivalInterval:2,maxQueue:4,waitLimit:8}))$(id).value=v;draw();});
 doc.defaultView.addEventListener('resize',draw);
 doc.addEventListener('agent-resource:route',e=>load(e.detail));
 if(Route)load(Route.simulate());else draw();
}
return {simulate,quantile,mount};});

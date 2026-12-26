(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.AgentRoute=api;const mount=()=>api.mount(document);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
// Fixed educational dataset; the oracle below is not a benchmark or real API.
const corpus=Object.freeze([
 {id:'T01',difficulty:12,inputUnits:4},{id:'T02',difficulty:19,inputUnits:6},
 {id:'T03',difficulty:28,inputUnits:7},{id:'T04',difficulty:35,inputUnits:9},
 {id:'T05',difficulty:43,inputUnits:10},{id:'T06',difficulty:49,inputUnits:6},
 {id:'T07',difficulty:55,inputUnits:12},{id:'T08',difficulty:62,inputUnits:8},
 {id:'T09',difficulty:70,inputUnits:14},{id:'T10',difficulty:78,inputUnits:11},
 {id:'T11',difficulty:86,inputUnits:15},{id:'T12',difficulty:94,inputUnits:16}
].map(Object.freeze));
const tiers=Object.freeze({light:Object.freeze({costPerUnit:1,timePerUnit:1,maxDifficulty:45}),strong:Object.freeze({costPerUnit:4,timePerUnit:2,maxDifficulty:86})});
const bounded=(x,defaultValue)=>Number.isFinite(Number(x))?Math.min(100,Math.max(0,Math.round(Number(x)))):defaultValue;
function normalize(config={}){return {threshold:bounded(config.threshold,62),budget:bounded(config.budget,64),fallback:config.fallback!==false};}
function simulate(config){
 const c=normalize(config),jobs=corpus.map(job=>{
  const attempts=[];let cost=0,duration=0,correct=false,status='failed';
  const first=job.difficulty<=c.threshold?'light':'strong';
  const candidates=first==='light'&&c.fallback?['light','strong']:[first];
  for(const tier of candidates){
   const model=tiers[tier],charge=job.inputUnits*model.costPerUnit,time=job.inputUnits*model.timePerUnit;
   if(cost+charge>c.budget){status='budget_blocked';break;}
   const pass=job.difficulty<=model.maxDifficulty;
   attempts.push({tier,cost:charge,duration:time,correct:pass});
   cost+=charge;duration+=time;correct=pass;
   if(pass){status='verified';break;}
   status='failed';
  }
  return {...job,attempts,cost,duration,correct,status};
 });
 const total=jobs.length,verified=jobs.filter(j=>j.correct).length,failed=jobs.filter(j=>j.status==='failed').length,budgetBlocked=jobs.filter(j=>j.status==='budget_blocked').length;
 const cost=jobs.reduce((n,j)=>n+j.cost,0),duration=jobs.reduce((n,j)=>n+j.duration,0);
 const summary={total,verified,failed,budgetBlocked,cost,duration,completionRate:verified/total,meanCost:cost/total,attemptCount:jobs.reduce((n,j)=>n+j.attempts.length,0)};
 return {config:c,jobs,summary};
}
function curve(config){return Array.from({length:101},(_,threshold)=>{const {summary}=simulate({...config,threshold});return {threshold,completionRate:summary.completionRate,cost:summary.cost};});}
function mount(doc){
 const el=doc.getElementById('route-lab');if(!el)return;
 const $=id=>el.querySelector('#route-'+id),ns='http://www.w3.org/2000/svg';
 const cfg=()=>({threshold:Number($('threshold').value),budget:Number($('budget').value),fallback:$('fallback').checked});
 const name=t=>t==='light'?'轻量档':'高能力档';
 const statuses={verified:'已验证',failed:'验证失败',budget_blocked:'预算阻断'};
 let selected='T06',lastPolicy=null;
 function renderChart(id,data,value,max,fmt,threshold){
  const svg=$(id);svg.replaceChildren();const l=35,r=310,t=12,b=121;
  const x=v=>l+(r-l)*v/100,y=v=>b-(b-t)*v/max;
  function add(tag,attrs,text){const n=doc.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!==undefined)n.textContent=text;svg.append(n);return n;}
  for(let i=0;i<=4;i++){const p=i*max/4;add('line',{x1:l,x2:r,y1:y(p),y2:y(p),class:'route-grid'});add('text',{x:l-4,y:y(p)+3,'text-anchor':'end',class:'route-tick'},fmt(p))}
  for(let i=0;i<=100;i+=25){add('text',{x:x(i),y:137,'text-anchor':'middle',class:'route-tick'},String(i))}
  const path=data.map((p,i)=>(i?'L':'M')+x(p.threshold)+','+y(value(p))).join(' ');
  add('path',{d:path,class:'route-line',fill:'none'});
  const here=data[threshold];add('line',{x1:x(threshold),x2:x(threshold),y1:t,y2:b,class:'route-cursor'});add('circle',{cx:x(threshold),cy:y(value(here)),r:4,class:'route-dot'});
 }
 function draw(){
  const result=simulate(cfg()),s=result.summary,c=result.config;
  $('threshold-value').textContent=String(c.threshold);$('budget-value').textContent=String(c.budget);
  $('verified').textContent=s.verified+'/'+s.total;$('cost').textContent=String(s.cost);$('blocked').textContent=String(s.budgetBlocked);$('attempt-count').textContent=String(s.attemptCount);
  const d=curve(c);renderChart('quality-chart',d,p=>p.completionRate,1,v=>Math.round(v*100)+'%',c.threshold);
  const max=Math.max(100,Math.ceil(Math.max(...d.map(p=>p.cost))/100)*100);renderChart('cost-chart',d,p=>p.cost,max,v=>String(Math.round(v)),c.threshold);
  $('tasks').replaceChildren();
  for(const j of result.jobs){const button=doc.createElement('button');button.type='button';button.className='lab-button route-task';button.dataset.state=j.status;button.setAttribute('aria-pressed',String(j.id===selected));
   const strong=doc.createElement('strong');strong.textContent=j.id+' · '+j.difficulty;
   const small=doc.createElement('small');small.textContent=(j.attempts.map(a=>a.tier==='light'?'轻':'强').join('→')||'未执行')+' · '+statuses[j.status];button.append(strong,small);button.addEventListener('click',()=>{selected=j.id;draw();$('tasks').querySelector('[aria-pressed=true]')?.focus();});$('tasks').append(button)}
  const job=result.jobs.find(j=>j.id===selected);
  $('detail-title').textContent=job.id+' · 难度 '+job.difficulty+' · 长度 '+job.inputUnits+' 单位';
  $('detail-status').textContent=statuses[job.status]+' · '+job.cost+' 费用单位 · '+job.duration+' tick';
  $('attempts').replaceChildren();
  for(const a of job.attempts){const li=doc.createElement('li');li.textContent=name(a.tier)+'：'+a.cost+' 费用 / '+a.duration+' tick · '+(a.correct?'验证通过':'验证失败');$('attempts').append(li)}
  if(job.status==='budget_blocked'){const li=doc.createElement('li');li.textContent='预算不足，停止后续尝试。'+(!job.attempts.length?'尚未调用任何档位。':'已执行的尝试仍计费。');$('attempts').append(li)}
  const policyKey=JSON.stringify(c);if(policyKey!==lastPolicy){lastPolicy=policyKey;doc.dispatchEvent(new CustomEvent('agent-resource:route',{detail:result}));}
 }
 ['threshold','budget','fallback'].forEach(id=>$(id).addEventListener('input',draw));
 $('reset').addEventListener('click',()=>{$('threshold').value='62';$('budget').value='64';$('fallback').checked=true;selected='T06';draw()});draw();
}
return {corpus,tiers,normalize,simulate,curve,mount};
});

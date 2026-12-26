(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./agent-memory.js'):root.AgentMemory);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else {root.AgentRetrieval=api;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis!=='undefined'?globalThis:this,function(memory){
 'use strict';
 const angles={rule:29,ci:-40,ui:3,region:102,meeting:-132};
 const short={rule:'发布规则',ci:'CI 回执',ui:'页面讨论',region:'部署约束',meeting:'会议纪要'};
 const factNames={tests:'测试要求',approval:'批准人',green:'当前 CI'};
 const required=Object.keys(factNames),rad=a=>a*Math.PI/180;
 function unitVector(angle){return [Math.cos(rad(angle)),Math.sin(rad(angle))];}
 function cosine(a,b){const d=Math.hypot(...a)*Math.hypot(...b);return d?Math.max(-1,Math.min(1,(a[0]*b[0]+a[1]*b[1])/d)):0;}
 function lexical(doc){return memory.query.tags.filter(t=>doc.tags.includes(t)).length/memory.query.tags.length;}
 function calculate({angle=0,topK=3,threshold=.3,budget=105,rerank=false}={}){
  const q=unitVector(angle);
  const ranked=memory.history.map(doc=>({...doc,angle:angles[doc.id],similarity:cosine(q,unitVector(angles[doc.id])),lexical:lexical(doc)})).sort((a,b)=>b.similarity-a.similarity||a.id.localeCompare(b.id));
  const thresholdPassed=ranked.filter(d=>d.similarity+1e-12>=threshold);
  const recalled=thresholdPassed.slice(0,Math.max(0,topK));
  const reranked=recalled.map(d=>({...d,score:rerank?.6*d.similarity+.4*d.lexical:d.similarity})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  // packCorpus reverses history in its retrieve mode. Reverse ranked candidates to preserve actual rank priority.
  const pack=memory.packCorpus({budget,fixed:[memory.system,memory.query],history:[...reranked].reverse(),store:[],strategy:'retrieve',queryTags:memory.query.tags,requiredFacts:required});
  const selected=new Set(recalled.map(d=>d.id)),passed=new Set(thresholdPassed.map(d=>d.id)),packed=new Set(pack.groups.map(d=>d.id));
  const candidates=ranked.map(d=>({...d,status:packed.has(d.id)?'packed':selected.has(d.id)?'budget':passed.has(d.id)?'topk':'threshold',rank:reranked.findIndex(x=>x.id===d.id)+1}));
  return {angle,topK,threshold,budget,rerank,q,candidates,reranked,pack,coverage:required.length-pack.missing.length,totalFacts:required.length,
   answer:required.map(f=>({fact:f,label:factNames[f],found:pack.facts.includes(f)}))};
 }
 function mount(){
  const $=id=>document.getElementById('ret-'+id);if(!memory||!$('angle'))return;
  const controls=['angle','topk','threshold','budget','rerank'];
  const node=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
  const svg=(tag,attrs={},txt)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!=null)e.textContent=txt;return e;};
  const cx=150,cy=139,r=94,point=(a,len=r)=>[cx+Math.cos(rad(a))*len,cy-Math.sin(rad(a))*len],fmt=n=>(n<-.0005?'−':'')+Math.abs(n).toFixed(2);
  function update(){
   const m=calculate({angle:+$('angle').value,topK:+$('topk').value,threshold:+$('threshold').value,budget:+$('budget').value,rerank:$('rerank').checked});
   for(const [id,value] of Object.entries({angle:m.angle+'°',topk:m.topK,threshold:fmt(m.threshold),budget:m.budget+' 单位'}))$(id+'-value').textContent=value;
   const plot=$('plot');plot.replaceChildren(svg('title',{},'查询向量与五个候选的合成二维余弦图'));
   const cone=Math.acos(m.threshold)*180/Math.PI,points=[[cx,cy]];
   for(let t=0;t<=60;t++)points.push(point(m.angle-cone+2*cone*t/60));
   plot.append(svg('polygon',{points:points.map(p=>p.join(',')).join(' '),class:'ret-sector'}),svg('circle',{cx,cy,r,class:'ret-ring'}),svg('line',{x1:cx-r,y1:cy,x2:cx+r,y2:cy,class:'ret-axis'}),svg('line',{x1:cx,y1:cy-r,x2:cx,y2:cy+r,class:'ret-axis'}));
   const q=point(m.angle,r+11),tip1=point(m.angle-3,r-2),tip2=point(m.angle+3,r-2);
   plot.append(svg('line',{x1:cx,y1:cy,x2:q[0],y2:q[1],class:'ret-query-line'}),svg('polygon',{points:[q,tip1,tip2].map(p=>p.join(',')).join(' '),class:'ret-query-tip'}),svg('circle',{cx,cy,r:3,class:'ret-center'}));
   for(const d of m.candidates){
    const [x,y]=point(d.angle);let lx=x,ly=y-11,anchor='middle';
    if(d.id==='ui'){lx=x+8;ly=y+4;anchor='start';}if(d.id==='meeting')ly=y+18;
    plot.append(svg('circle',{cx:x,cy:y,r:d.status==='packed'?7:5,class:'ret-point ret-'+d.status}),svg('text',{x:lx,y:ly,'text-anchor':anchor,class:'ret-plot-label'},short[d.id]));
   }
   plot.append(svg('text',{x:cx,y:16,'text-anchor':'middle',class:'ret-plot-caption'},'阴影：超过阈值的方向'));
   const list=$('candidates');list.replaceChildren();
   const labels={packed:'已装入',budget:'预算未装入',topk:'Top-K 未选',threshold:'低于阈值'},rerankIdx=new Map(m.reranked.map((d,i)=>[d.id,i]));
   const sorted=[...m.candidates].sort((a,b)=>(rerankIdx.get(a.id)??99)-(rerankIdx.get(b.id)??99)||(b.similarity-a.similarity));
   for(const d of sorted){
    const row=node('li','ret-candidate ret-row-'+d.status),top=node('div','ret-candidate-head');
    top.append(node('b','',short[d.id]),node('small','ret-score',fmt(d.similarity)));
    const track=node('div','ret-score-track'),fill=node('span','ret-score-fill');track.setAttribute('aria-hidden','true');fill.style.left=(d.similarity<0?50+50*d.similarity:50)+'%';fill.style.width=(Math.abs(d.similarity)*50)+'%';track.append(fill);
    const state=node('small','ret-state',labels[d.status]+(d.rank?' · 候选 '+d.rank:''));
    if(m.rerank&&d.rank)state.textContent+=' · 重排 '+fmt(m.reranked[d.rank-1].score);
    row.append(top,track,state);list.append(row);
   }
   $('summary').textContent='召回 '+m.reranked.length+' 篇 · 装入 '+m.pack.groups.filter(e=>e.source!=='fixed').length+' 篇';
   $('coverage').textContent=m.coverage+' / '+m.totalFacts;$('used').textContent=m.pack.used+' / '+m.budget;$('contextbar').style.width=m.pack.used/m.budget*100+'%';
   const facts=$('facts');facts.replaceChildren();for(const f of m.answer)facts.append(node('li',f.found?'ret-fact-hit':'ret-fact-miss',(f.found?'✓':'○')+' '+f.label));
   $('explanation').textContent=!m.coverage?'这次没有足够的发布证据，不能凭相似度直接猜答案。':m.coverage===3?'三项必要依据已全部装入上下文；当前可以回答发布条件、批准人与 CI 状态。':'仍缺少部分必要依据：'+m.answer.filter(f=>!f.found).map(f=>f.label).join('、')+'。';
  }
  controls.forEach(id=>$(id).addEventListener(id==='rerank'?'change':'input',update));
  $('reset').addEventListener('click',()=>{for(const [id,val] of Object.entries({angle:0,topk:3,threshold:.3,budget:105}))$(id).value=val;$('rerank').checked=false;update();});update();
 }
 return {unitVector,cosine,calculate,mount};
});

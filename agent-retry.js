/* Offline numerical experiment: independent ACK loss after successful writes.
 * No real service, model, network or clock measurements. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else{root.AgentRetryLab=api;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const TRIALS=100, SEED=0x6526b23;
  function normalize(p,n){
    if(!Number.isFinite(p)||p<0||p>1||!Number.isInteger(n)||n<1||n>10)
      throw new RangeError('p in [0,1], 1 <= N <= 10');
  }
  function theory(p,n,idempotent){
    normalize(p,n);
    const unknown=Math.pow(p,n);
    let attempts=0;for(let i=0;i<n;i++)attempts+=Math.pow(p,i);
    const effects=idempotent?1:attempts;
    return {received:1-unknown,unknown,attempts,effects,duplicates:effects-1};
  }
  function seedRandom(seed=SEED){
    let x=seed>>>0||1;
    return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
  }
  function makeSamples(trials=TRIALS,seed=SEED){
    if(!Number.isInteger(trials)||trials<1||trials>100000)throw RangeError('invalid trials');
    const rnd=seedRandom(seed);
    return Array.from({length:trials},()=>Array.from({length:10},rnd));
  }
  const fixture=makeSamples();
  function run(p,n,idempotent,samples=fixture){
    normalize(p,n);
    const rows=samples.map(draws=>{
      let received=false,attempts=0;
      for(let j=0;j<n;j++){
        attempts++;
        if(draws[j]>=p){received=true;break;}
      }
      const effects=idempotent?1:attempts;
      return {received,attempts,effects,duplicates:effects-1};
    });
    const total=key=>rows.reduce((sum,row)=>sum+row[key],0);
    const acknowledged=rows.filter(row=>row.received).length;
    return {total:rows.length,acknowledged,unknown:rows.length-acknowledged,attempts:total('attempts'),effects:total('effects'),duplicates:total('duplicates'),duplicateRuns:rows.filter(row=>row.duplicates>0).length,rows};
  }
  function curve(n,idempotent){
    return Array.from({length:101},(_,i)=>({p:i/100,...theory(i/100,n,idempotent)}));
  }
  function mount(){
    const root=document.getElementById('retry-lab');
    if(!root||root.dataset.retryMounted)return;
    root.dataset.retryMounted='true';
    const $=id=>document.getElementById('retry-'+id);
    const round=x=>Number(x).toFixed(2),percent=x=>(100*x).toFixed(1)+'%';
    const NS='http://www.w3.org/2000/svg';
    function node(tag,a={},txt=''){
      const el=document.createElementNS(NS,tag);
      for(const [k,v] of Object.entries(a))el.setAttribute(k,String(v));
      if(txt)el.textContent=txt;return el;
    }
    function chart(svg,points,p,n,primary,secondary,ymax,obs,otherObs){
      const w=330,h=210,l=37,r=12,t=13,b=33;
      const x=v=>l+v*(w-l-r),y=v=>h-b-v/ymax*(h-t-b);
      const line=(x1,y1,x2,y2,cls)=>node('line',{x1,y1,x2,y2,class:cls});
      svg.replaceChildren();
      for(let i=0;i<=4;i++){
        const q=i/4, v=q*ymax,py=y(v);
        svg.append(line(l,py,w-r,py,'retry-gridline'),node('text',{x:l-6,y:py+3,'text-anchor':'end',class:'retry-tick'},primary==='received'?Math.round(v*100)+'%':String(Math.round(v*100)/100)));
      }
      for(let i=0;i<=4;i++){
        const q=i/4,px=x(q);svg.append(node('text',{x:px,y:h-16,'text-anchor':'middle',class:'retry-tick'},String(i*25)+'%'));
      }
      svg.append(node('text',{x:(w+l-r)/2,y:h-2,'text-anchor':'middle',class:'retry-axis-label'},'单次回执丢失概率'));
      const sx=x(p);
      svg.append(line(sx,t,sx,h-b,'retry-cursor'));
      function path(key,cls){
        svg.append(node('polyline',{points:points.map(a=>x(a.p).toFixed(2)+','+y(a[key]).toFixed(2)).join(' '),class:cls,fill:'none'}));
      }
      path(primary,'retry-curve-main');if(secondary)path(secondary,'retry-curve-other');
      const current=points[Math.round(p*100)];
      svg.append(node('circle',{cx:sx,cy:y(current[primary]),r:4.5,class:'retry-dot-main'}));
      if(secondary)svg.append(node('circle',{cx:sx,cy:y(current[secondary]),r:4.5,class:'retry-dot-other'}));
      if(Number.isFinite(obs))svg.append(node('rect',{x:sx-3.5,y:y(obs)-3.5,width:7,height:7,class:'retry-observed'}));
      if(Number.isFinite(otherObs))svg.append(node('rect',{x:sx-3.5,y:y(otherObs)-3.5,width:7,height:7,class:'retry-observed retry-observed-other'}));
    }
    function refresh(){
      const p=Number($('prob').value)/100,n=Number($('max').value),idempotent=$('idempotent').checked;
      const exact=theory(p,n,idempotent),sim=run(p,n,idempotent),c=curve(n,idempotent);
      $('prob-val').textContent=Math.round(p*100)+'%';$('max-val').textContent=String(n);
      $('ack').textContent=percent(exact.received);$('mean').textContent=round(exact.effects);
      $('observed').textContent=sim.acknowledged+'/'+sim.total+' 次收到回执';
      $('observed-effects').textContent=sim.effects+' 次实际登记 / '+sim.total+' 个任务';
      $('unknown').textContent=sim.unknown+' 个任务的回执未知';
      $('duplicates').textContent=sim.duplicates+' 次额外登记';
      chart($('prob-chart'),c,p,n,'received',null,1,sim.acknowledged/sim.total,null);
      chart($('count-chart'),c,p,n,'attempts','effects',Math.max(2,n),sim.attempts/sim.total,sim.effects/sim.total);
      $('prob-chart').setAttribute('aria-label','收到回执概率曲线，当前理论 '+percent(exact.received)+'，模拟 '+percent(sim.acknowledged/sim.total));
      $('count-chart').setAttribute('aria-label','平均尝试次数和平均实际写入曲线，当前理论尝试 '+round(exact.attempts)+'，写入 '+round(exact.effects));
      const grid=$('grid');grid.replaceChildren();
      for(const row of sim.rows){
        const s=document.createElement('span');
        s.className='retry-trial '+(row.received?'retry-seen':'retry-unknown')+(row.duplicates?' retry-duplicate':'');
        s.textContent=row.duplicates?'＋':row.received?'·':'?';
        s.title=(row.received?'已收到回执':'回执未知')+'；尝试 '+row.attempts+' 次，实际写入 '+row.effects+' 次';
        s.setAttribute('aria-hidden','true');grid.append(s);
      }
      $('summary').textContent=idempotent
        ?'这 100 个任务每个只登记一次。即使 '+sim.unknown+' 个任务在预算内都没有收到回执，服务端状态仍有 1 份登记；客户端不能仅凭超时证明它。'
        :'本实验每次重试都会真实追加一份登记，因此 '+sim.duplicateRuns+' 个任务产生重复。回执成功也不等于副作用恰好一次。';
    }
    ['prob','max','idempotent'].forEach(id=>$(id).addEventListener('input',refresh));
    $('reset').addEventListener('click',()=>{$('prob').value='35';$('max').value='3';$('idempotent').checked=true;refresh();});
    refresh();
  }
  return {theory,seedRandom,makeSamples,run,curve,mount};
});

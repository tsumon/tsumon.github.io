/* Versioned checkpoints: deterministic, in-browser rollout teaching model. */
(function(factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',api.mount);
  else api.mount();
})(function build(){
  'use strict';
  const captions = ['A 等审批','发布 v2','A 获批','回退 v1','B 获批','补发回执'];
  const events = [
    'A 在 v1 保存草稿，暂停等待审批。',
    '新单改发 v2。B 写下 v2 格式的草稿，也开始等待审批。',
    'A 的审批回来了。由谁读出它暂停时保存的草稿？',
    '暂停 v2 的新流量，入口切回 v1。B 的草稿仍然是 v2 格式。',
    'B 的审批回来了。入口已经回退，这张在途单该交给谁？',
    '补救：恢复原版本执行器，向它们重送原回执；按原清单编号登记。'
  ];
  function replay({step = 1, route = 'entry', retire = 'drain'} = {}) {
    if (!Number.isInteger(step) || step < 0 || step >= events.length ||
        !['entry','pinned'].includes(route) || !['drain','cut'].includes(retire)) {
      throw new RangeError('invalid rollout configuration');
    }
    let entry = 'v1', duplicateReceipts = 0;
    const online = new Set([entry]), ledger = new Set(), runs = [];
    function pause(id, at) {
      const checkpoint = entry === 'v1' ? {listId: id} : {list: {id}};
      runs.push({id, at, build: entry, checkpoint, status: 'waiting', attempts: []});
    }
    function retireWorkers() {
      for (const worker of online) {
        const pending = runs.some(r => r.build === worker && r.status !== 'saved');
        if (worker !== entry && (retire === 'cut' || !pending)) online.delete(worker);
      }
    }
    function switchEntry(version) {
      entry = version;
      online.add(version);
      retireWorkers();
    }
    function deliver(r, at, repair = false) {
      const worker = repair || route === 'pinned' ? r.build : entry;
      const id = worker === 'v1' ? r.checkpoint.listId : r.checkpoint.list?.id;
      let outcome;
      if (!online.has(worker)) outcome = 'offline';
      else if (id !== r.id) outcome = 'incompatible';
      else if (ledger.has(id)) { outcome = 'duplicate'; duplicateReceipts++; }
      else { ledger.add(id); outcome = 'saved'; }
      r.status = outcome === 'duplicate' ? 'saved' : outcome;
      r.attempts.push({at, worker, outcome});
    }
    pause('A',0);
    if (step >= 1) { switchEntry('v2'); pause('B',1); }
    if (step >= 2) { deliver(runs[0],2); retireWorkers(); }
    if (step >= 3) switchEntry('v1');
    if (step >= 4) { deliver(runs[1],4); retireWorkers(); }
    if (step >= 5) {
      for (const r of runs) online.add(r.build);
      for (const r of runs) deliver(r,5,true);
      retireWorkers();
    }
    return {entry, online: [...online].sort(), writes: [...ledger], duplicateReceipts, runs};
  }

  const statusText = r => {
    const attempt = r.attempts.at(-1);
    if (!attempt) return `${r.id} 在 ${r.build} 等审批`;
    if (attempt.outcome === 'duplicate') return `${r.id} 已登记，重复回执不再写入`;
    if (r.status === 'saved') return `${r.id} 由 ${attempt.worker} 读回并登记`;
    if (r.status === 'offline') return `${r.id} 投往 ${attempt.worker}，执行器已下线`;
    return `${r.id} 投往 ${attempt.worker}，读不懂 ${r.build} 草稿，未登记`;
  };
  const failed = a => a.outcome === 'offline' || a.outcome === 'incompatible';
  function diagram(svg, result, step) {
    const doc = svg.ownerDocument, width = Math.max(270, Math.min(800, svg.clientWidth));
    svg.setAttribute('viewBox',`0 0 ${width} 155`);
    svg.setAttribute('aria-label',`${events[step]} ${result.runs.map(statusText).join('；')}。`);
    svg.replaceChildren();
    const put = (tag, attrs, label) => {
      const item = doc.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [k,v] of Object.entries(attrs)) item.setAttribute(k,String(v));
      if (label !== undefined) item.textContent = label;
      svg.append(item);
    };
    const x = t => 40 + (width-65)*t/5, y = v => v === 'v1' ? 38 : 95;
    for (const worker of ['v1','v2']) {
      put('line',{x1:29,y1:y(worker),x2:width-8,y2:y(worker),class:'roll-rail'});
      put('text',{x:3,y:y(worker)+4,class:'roll-label'},worker);
    }
    put('line',{x1:x(step),y1:9,x2:x(step),y2:118,class:'roll-clock'});
    captions.forEach((s,t) => put('text',{x:x(t),y:142,'text-anchor':'middle',class:t===step?'roll-now':'roll-tick'},s));
    for (const r of result.runs) {
      const off = r.id === 'A' ? -7 : 7, sy = v => y(v)+off;
      let points = `M ${x(r.at)} ${sy(r.build)}`;
      for (const a of r.attempts) {
        const to = x(a.at);
        points += ` H ${to-14} L ${to} ${sy(a.worker)}`;
      }
      if (r.status !== 'saved' && (r.attempts.at(-1)?.at ?? r.at)<step) {
        points += ` H ${x(step)}`;
      }
      put('path',{d:points,class:`roll-path roll-${r.id}`});
      put('circle',{cx:x(r.at),cy:sy(r.build),r:8,class:`roll-origin roll-${r.id}`});
      put('text',{x:x(r.at),y:sy(r.build)+3.3,'text-anchor':'middle',class:'roll-letter'},r.id);
      for (const a of r.attempts) {
        const px=x(a.at),py=sy(a.worker);
        put('circle',{cx:px,cy:py,r:7.5,class:failed(a)?'roll-bad':'roll-good'});
        put('path',{d:failed(a)?`M ${px-3} ${py-3} l 6 6 m 0 -6 l -6 6`:`M ${px-4} ${py} l 3 3 l 5 -6`,class:'roll-symbol'});
      }
    }
  }
  function mount() {
    const lab = document.getElementById('rollout-lab');
    if (!lab || lab.dataset.ready) return;
    lab.dataset.ready = 'true';
    const get = name => lab.querySelector('#roll-'+name);
    function draw() {
      const t = Number(get('time').value);
      const s = replay({step:t, route:get('route').value, retire:get('retire').value});
      get('moment').textContent = `${t+1}/6 · ${captions[t]}`;
      get('time').setAttribute('aria-valuetext',get('moment').textContent);
      get('event').textContent = events[t];
      get('entry').textContent = s.entry;
      get('online').textContent = s.online.join('、');
      get('writes').textContent = `${s.writes.length} / ${s.runs.length}`;
      get('outcomes').textContent = s.runs.map(statusText).join('；')+'。';
      get('back').disabled = t===0; get('next').disabled = t===5;
      diagram(get('diagram'),s,t);
    }
    for (const name of ['route','retire']) get(name).addEventListener('change',draw);
    get('time').addEventListener('input',draw);
    for (const [name,delta] of [['back',-1],['next',1]]) get(name).addEventListener('click',() => {
      get('time').value = Number(get('time').value)+delta; draw();
    });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(draw).observe(get('diagram').parentElement);
    draw();
  }
  return {replay,mount};
});

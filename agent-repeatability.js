/* Fixed teaching observations, not real model runs. Count subsets within a task. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', api.mount);
  else api.mount();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const tasks = ['CI 红灯应阻断', '审批被拒不写入', '正常保存后读回', '丢回执不重复写'];
  function preset(name) {
    if (!['sticky', 'scattered'].includes(name)) throw new RangeError('unknown pattern');
    return tasks.map((_, i) => tasks.map((__, j) => name === 'sticky' ? i !== 3 : i !== j));
  }
  function summarize(rows, k) {
    const n = rows[0]?.length;
    if (!Number.isInteger(k) || !n || k < 1 || k > n) throw new RangeError('invalid sample size');
    let passed = 0, any = 0, all = 0, groups = 0;
    for (const row of rows) {
      if (row.length !== n || row.some(v => typeof v !== 'boolean')) throw new TypeError('invalid observations');
      passed += row.filter(Boolean).length;
      function count(start, left, hits) {
        if (!left) { groups++; if (hits) any++; if (hits === k) all++; return; }
        for (let j = start; j <= n-left; j++) count(j+1, left-1, hits+Number(row[j]));
      }
      count(0, k, 0);
    }
    return {passed, runs: rows.length*n, any, all, groups};
  }
  function mount() {
    const lab = document.getElementById('repeatability');
    if (!lab || lab.dataset.ready) return;
    lab.dataset.ready = 'true';
    const el = key => lab.querySelector('#repeat-' + key);
    const presets = [...lab.querySelectorAll('[data-repeat-pattern]')];
    let pattern = 'sticky', rows = preset(pattern);
    const cells = [];
    const make = tag => document.createElement(tag);
    tasks.forEach((task, i) => {
      const tr = make('tr'), title = make('th'); title.scope = 'row'; title.textContent = task; tr.append(title);
      rows[i].forEach((_, j) => {
        const td = make('td'), b = make('button');
        b.type = 'button';
        b.setAttribute('aria-label', task + '，第 ' + (j+1) + ' 次是否通过');
        b.addEventListener('click', () => {rows[i][j] = !rows[i][j]; pattern = ''; draw();});
        cells.push({b, i, j}); td.append(b); tr.append(td);
      });
      el('rows').append(tr);
    });
    const percent = (a,b) => Number((100*a/b).toFixed(1)) + '%';
    function draw() {
      const k = Number(el('k').value), s = summarize(rows, k);
      for (const {b,i,j} of cells) {b.setAttribute('aria-pressed', String(rows[i][j])); b.textContent = rows[i][j] ? '✓' : '×';}
      for (const b of presets) b.setAttribute('aria-pressed', String(pattern === b.dataset.repeatPattern));
      el('k-value').textContent = k + ' 次';
      el('single').textContent = s.passed + ' / ' + s.runs + '（' + percent(s.passed,s.runs) + '）';
      for (const key of ['any','all']) {
        const p = percent(s[key],s.groups);
        el(key).textContent = p;
        el(key+'-bar').style.width = p;
      }
      el('detail').textContent = '每个任务选 ' + k + ' 次，共 ' + s.groups + ' 种同任务组合。至少一次过：' + s.any + ' 组；每次都过：' + s.all + ' 组。';
    }
    for (const b of presets) b.addEventListener('click', () => {pattern = b.dataset.repeatPattern; rows = preset(pattern); draw();});
    el('k').addEventListener('input', draw);
    draw();
  }
  return {preset, summarize, mount};
});

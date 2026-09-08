/* 第八章：组内相对优势 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var rows = [
    { name: "轨迹 A", r: 3 },
    { name: "轨迹 B", r: 5 },
    { name: "轨迹 C", r: 8 },
    { name: "轨迹 D", r: 12 }
  ];
  var sel = 2;

  function stats() {
    var n = rows.length;
    var mu = rows.reduce(function (s, x) { return s + x.r; }, 0) / n;
    var v = rows.reduce(function (s, x) { return s + Math.pow(x.r - mu, 2); }, 0) / n;
    var sig = Math.sqrt(v) || 1e-6;
    return { mu: mu, sig: sig };
  }

  function render() {
    var box = $("grpList");
    if (!box) return;
    var st = stats();
    var maxR = 16;
    box.innerHTML = "";
    rows.forEach(function (row, i) {
      var A = (row.r - st.mu) / st.sig;
      var div = document.createElement("div");
      div.className = "group-row" + (A === Math.max.apply(null, rows.map(function (x) { return (x.r - st.mu) / st.sig; })) ? " is-best" : "") + (i === sel ? "" : "");
      if (A < 0) div.classList.add("is-worst");
      if (A > 0) div.classList.add("is-best");
      div.innerHTML =
        '<button type="button" data-i="' + i + '" class="btn btn-ghost btn-sm" style="justify-self:start;padding:4px 8px">' + row.name + "</button>" +
        '<div class="track"><div class="fill" style="width:' + (row.r / maxR * 100) + '%"></div></div>' +
        '<span class="mono">A=' + A.toFixed(2) + "</span>";
      box.appendChild(div);
    });
    $("grpMeta").textContent = "μ = " + st.mu.toFixed(2) + "，σ = " + st.sig.toFixed(2) + "。点一条看人话，再用下面的按钮改它的回报。";
    var A = (rows[sel].r - st.mu) / st.sig;
    $("grpSay").textContent =
      rows[sel].name + " 回报 " + rows[sel].r + "，组内优势 " + A.toFixed(2) +
      (A > 0 ? "：比平均好，这条上的动作概率往上拧。" : A < 0 ? "：比平均差，整条往下压。" : "：刚好在平均上，几乎不更新。");
    Array.prototype.forEach.call(box.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () {
        sel = parseInt(b.getAttribute("data-i"), 10);
        render();
      });
    });
  }

  /* extra: click row to select — also allow changing r with buttons after first paint */
  function mount() {
    var host = $("grpList");
    if (!host) return;
    var wrap = document.createElement("div");
    wrap.className = "ctl-row";
    wrap.style.marginTop = "12px";
    wrap.innerHTML = '<button type="button" class="btn btn-sm" id="grpMinus">选中 −1 分</button><button type="button" class="btn btn-sm" id="grpPlus">选中 +1 分</button>';
    host.parentNode.appendChild(wrap);
    wrap.addEventListener("click", function (e) {
      var t = e.target;
      if (t.id === "grpMinus") rows[sel].r = Math.max(1, rows[sel].r - 1);
      if (t.id === "grpPlus") rows[sel].r = Math.min(16, rows[sel].r + 1);
      render();
    });
    render();
  }

  mount();
})();

/* 第十八章：条件类别、CFG 箭头 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var cls = {
    "0": "条件 = 数字 0 的嵌入。U-Net 每一块都能看见「现在要画 0」。",
    "1": "条件 = 数字 1。同一张网，换一个嵌入，采样轨迹就会偏向 1。",
    "2": "条件 = 数字 2。",
    none: "丢掉条件：走无条件分支。CFG 训练时会随机走到这里。"
  };
  var seg = $("clsSeg");
  if (seg) {
    $("clsSay").textContent = cls["0"];
    seg.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("clsSay").textContent = cls[b.getAttribute("data-k")];
    });
  }

  function initCfg() {
    var sl = $("cfgG"), svg = $("cfgSvg");
    if (!sl) return;
    var un = 80, cond = 200;
    function render() {
      var g = parseFloat(sl.value);
      $("cfgGo").textContent = g.toFixed(1);
      var mix = un + g * (cond - un);
      mix = Math.max(20, Math.min(300, mix));
      svg.innerHTML =
        '<line x1="20" y1="70" x2="300" y2="70" stroke="#9bb59d"/>' +
        '<circle cx="' + un + '" cy="70" r="6" fill="#6e8273"/>' +
        '<text x="' + un + '" y="100" text-anchor="middle" font-size="11" fill="#6e8273">无条件</text>' +
        '<circle cx="' + cond + '" cy="70" r="6" fill="#1f6b45"/>' +
        '<text x="' + cond + '" y="28" text-anchor="middle" font-size="11" fill="#1f6b45">有条件</text>' +
        '<circle cx="' + mix + '" cy="70" r="8" fill="#b1321f"/>' +
        '<text x="' + mix + '" y="50" text-anchor="middle" font-size="11" fill="#b1321f">合成 γ=' + g.toFixed(1) + "</text>";
      if (g === 0) $("cfgSay").textContent = "γ=0：合成点就在无条件上。完全不听类别。";
      else if (g > 5) $("cfgSay").textContent = "γ 很大：冲到有条件的另一侧。更像指定类，也更容易怪、过饱和。";
      else $("cfgSay").textContent = "从无条件走向有条件，走了 γ 倍差值。图 18.11 就是这个意思。";
    }
    sl.addEventListener("input", render);
    render();
  }
  initCfg();
})();

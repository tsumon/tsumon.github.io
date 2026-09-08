/* 第七章：KL、重要性采样 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function kl2(p, q) {
    function t(a, b) { return a * Math.log(a / b); }
    return t(p, q) + t(1 - p, 1 - q);
  }

  function initKl() {
    var sl = $("klQ");
    if (!sl) return;
    function render() {
      var q = parseFloat(sl.value);
      $("klQo").textContent = q.toFixed(2);
      var v = kl2(0.5, q);
      $("klV").textContent = v.toFixed(3);
      if (Math.abs(q - 0.5) < 0.02) $("klSay").textContent = "q 等于真的 0.5，KL 接近 0。两个分布一样。";
      else if (q > 0.8 || q < 0.2) $("klSay").textContent = "你把正面估得很偏。用这个 q 描述公平硬币，会经常「吃惊」。";
      else $("klSay").textContent = "q 离 0.5 越远，KL 越大。注意 KL(p∥q) 和把 p、q 对调不是一回事。";
    }
    sl.addEventListener("input", render);
    render();
  }

  function initIs() {
    var pi = $("isPi"), b = $("isB");
    if (!pi) return;
    function render() {
      var p = parseFloat(pi.value), bb = parseFloat(b.value);
      $("isPio").textContent = p.toFixed(2);
      $("isBo").textContent = bb.toFixed(2);
      var w = p / bb;
      $("isW").textContent = w.toFixed(2);
      if (w > 5) $("isSay").textContent = "权重已经很大。少数从 b 里抽到的点会主宰平均值——方差爆炸。";
      else if (w < 0.3) $("isSay").textContent = "π 比 b 小很多：这个样本几乎被忽略。";
      else $("isSay").textContent = "权重尚温和。PPO 希望 r 大概停在 0.8～1.2。";
    }
    pi.addEventListener("input", render);
    b.addEventListener("input", render);
    render();
  }

  initKl();
  initIs();
})();

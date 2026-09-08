/* 第四章：策略概率、REINFORCE、基线、GAE */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initPi() {
    var sl = $("piL");
    if (!sl) return;
    function render() {
      var p = parseFloat(sl.value);
      $("piLo").textContent = p.toFixed(2);
      $("barL").style.width = (p * 100) + "%";
      $("barR").style.width = ((1 - p) * 100) + "%";
      $("barLt").textContent = p.toFixed(2);
      $("barRt").textContent = (1 - p).toFixed(2);
    }
    sl.addEventListener("input", render);
    $("piSamp").addEventListener("click", function () {
      var p = parseFloat(sl.value);
      var left = Math.random() < p;
      $("piSay").textContent = left
        ? "抽到向左。概率 " + p.toFixed(2) + "，不是每次都向左。"
        : "抽到向右。小概率事件也会发生，这就是探索。";
    });
    render();
  }

  function initRf() {
    var rewards = [1, 1, 0, 2];
    var step = 0;
    var box = $("rfTraj");
    var say = $("rfSay");
    if (!box) return;
    function Gfrom(t) {
      var s = 0;
      for (var i = t; i < rewards.length; i++) s += rewards[i];
      return s;
    }
    function render() {
      box.innerHTML = "";
      rewards.forEach(function (r, i) {
        var el = document.createElement("span");
        el.textContent = "t=" + i + " R=" + r;
        if (i === step) el.className = "is-on";
        box.appendChild(el);
      });
      var total = Gfrom(0);
      var gt = Gfrom(step);
      say.textContent =
        "整条 G(τ) = " + total + "（四拍全加）。从 t=" + step + " 起的 Gₜ = " + gt +
        "。REINFORCE 用 " + gt + " 当这一步的权重，不用 " + total + "。";
    }
    $("rfNext").addEventListener("click", function () {
      step = Math.min(rewards.length - 1, step + 1);
      render();
    });
    $("rfReset").addEventListener("click", function () { step = 0; render(); });
    render();
  }

  function initBase() {
    var on = false;
    function render() {
      var w = on ? 0 : 3;
      $("baseEq").textContent = on ? "权重 = G − V(s) = 3 − 3" : "权重 = G = 3";
      $("baseW").textContent = String(w);
      $("baseSay").textContent = on
        ? "基线把「本来就值 3」减掉。权重 0：两个动作都不强化。"
        : "不用基线时，三步后必倒的两个动作都会被 +3 推高概率。无意义。";
      $("baseOff").className = on ? "btn btn-ghost btn-sm" : "btn btn-sm";
      $("baseOn").className = on ? "btn btn-sm" : "btn btn-ghost btn-sm";
    }
    $("baseOff").addEventListener("click", function () { on = false; render(); });
    $("baseOn").addEventListener("click", function () { on = true; render(); });
    render();
  }

  function initGae() {
    var sl = $("gaeL");
    if (!sl) return;
    var d = [1, 0.5, -0.2];
    var g = 0.99;
    function render() {
      var l = parseFloat(sl.value);
      $("gaeLo").textContent = l.toFixed(2);
      var gl = g * l;
      var a = 0, w = 1;
      for (var i = 0; i < d.length; i++) {
        a += w * d[i];
        w *= gl;
      }
      $("gaeA").textContent = a.toFixed(2);
      if (l < 0.05) $("gaeSay").textContent = "λ≈0：几乎只留第一步 δ=1。短视，但方差小。";
      else if (l > 0.95) $("gaeSay").textContent = "λ≈1：后面的 δ 几乎全额掺进来，更像蒙特卡洛。";
      else $("gaeSay").textContent = "λ=" + l.toFixed(2) + "：第 2、3 步的 δ 分别乘 " + (gl).toFixed(2) + " 和 " + (gl * gl).toFixed(2) + "。";
    }
    sl.addEventListener("input", render);
    render();
  }

  initPi();
  initRf();
  initBase();
  initGae();
})();

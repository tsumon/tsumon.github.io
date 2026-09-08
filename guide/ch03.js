/* 第三章：循环、倒立摆、γ、MDP、贝尔曼 */
(function () {
  "use strict";

  function $(id) {
    return document.getElementById(id);
  }

  function initLoop() {
    var say = $("loopSay");
    var box = document.querySelector("#loopDemo .cycle");
    if (!box || !say) return;
    var text = {
      agent: "智能体是会做决定的那一方。倒立摆里就是推车：看见四个数字，决定往哪推。",
      state: "状态 Sₜ 是这一拍世界的样子。倒立摆：位置、速度、角度、角速度。",
      action: "动作 Aₜ 是智能体的选择。这里只有两个：向左推、向右推。",
      env: "环境掌管规则。你拧不了物理，只能拧自己的策略。",
      reward: "奖励 Rₜ 是这一拍的分数。杆还在，就是 1。倒了，回合结束。",
      next: "动作执行完，环境吐出 Sₜ₊₁。下一拍从这里再开始。"
    };
    box.addEventListener("click", function (e) {
      var btn = e.target.closest("button");
      if (!btn) return;
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (b) {
        b.classList.toggle("is-on", b === btn);
      });
      say.textContent = text[btn.getAttribute("data-k")] || "";
    });
    say.textContent = text.agent;
  }

  function initPole() {
    var stick = $("poleStick");
    var cart = $("poleCart");
    var meta = $("poleMeta");
    var scoreEl = $("poleScore");
    if (!stick) return;
    var x = 50;
    var ang = 0;
    var steps = 0;
    var dead = false;

    function render() {
      cart.style.left = x + "%";
      stick.style.left = x + "%";
      stick.style.transform = "rotate(" + ang + "deg)";
      scoreEl.textContent = "已撑 " + steps + " 步";
      if (dead) {
        meta.textContent = "杆倒了（或车冲出画面）。这一回合结束。扶起来再试。";
      } else if (steps === 0) {
        meta.textContent = "还没推。杆是直的。";
      } else {
        meta.textContent = "角度 " + ang.toFixed(0) + "°。往杆倒的那边追，比较容易扶住。";
      }
    }

    function push(dir) {
      if (dead) return;
      x = Math.max(8, Math.min(92, x + dir * 8));
      ang = ang + dir * 14 + ang * 0.18;
      steps += 1;
      if (Math.abs(ang) > 42 || x <= 8 || x >= 92) dead = true;
      render();
    }

    $("poleL").addEventListener("click", function () { push(-1); });
    $("poleR").addEventListener("click", function () { push(1); });
    $("poleReset").addEventListener("click", function () {
      x = 50; ang = 0; steps = 0; dead = false; render();
    });
    render();
  }

  function initGamma() {
    var sl = $("gamma");
    var out = $("gammaO");
    var gEl = $("gammaG");
    var say = $("gammaSay");
    var traj = $("gammaTraj");
    if (!sl) return;

    function render() {
      var g = parseFloat(sl.value);
      out.textContent = g.toFixed(2);
      var sum = 0;
      var html = "";
      for (var t = 0; t < 5; t++) {
        var w = Math.pow(g, t);
        sum += w;
        html += "<span>R" + t + "×" + w.toFixed(2) + "</span>";
      }
      traj.innerHTML = html;
      gEl.textContent = sum.toFixed(2);
      if (g < 0.05) say.textContent = "γ 接近 0：以后的分全被削没，只认眼前。";
      else if (g > 0.95) say.textContent = "γ 接近 1：五拍几乎等权。连续任务里总和可能发散，所以通常略小于 1。";
      else say.textContent = "γ = " + g.toFixed(2) + " 时，第 5 拍的 1 分只值 " + Math.pow(g, 4).toFixed(2) + "。";
    }
    sl.addEventListener("input", render);
    render();
  }

  function initMdp() {
    var say = $("mdpSay");
    var box = $("mdpFlow");
    if (!box) return;
    var text = {
      p: "转移 p(s′|s,a)。倒立摆里，给定状态再往左推，下一状态由物理算出来，常常是确定的。一般 MDP 允许掷骰子。",
      r: "奖励。倒立摆：杆没倒就是 1。大语言模型那一章，奖励会变成「整段话好不好」，复杂得多。",
      pi: "策略 π(a|s)。唯一稍后能训练的东西。输入状态，输出每个动作的概率，比如向左 0.7、向右 0.3。"
    };
    box.addEventListener("click", function (e) {
      var btn = e.target.closest("button");
      if (!btn) return;
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (b) {
        b.classList.toggle("is-on", b === btn);
      });
      say.textContent = text[btn.getAttribute("data-k")] || "";
    });
    say.textContent = text.p;
  }

  function initBell() {
    var r = $("bellR"), v = $("bellV"), g = $("bellG");
    if (!r) return;
    function render() {
      var R = parseFloat(r.value), V = parseFloat(v.value), G = parseFloat(g.value);
      $("bellRo").textContent = R.toFixed(1);
      $("bellVo").textContent = V.toFixed(1);
      $("bellGo").textContent = G.toFixed(2);
      var s = R + G * V;
      $("bellSum").textContent = s.toFixed(2);
      $("bellSay").textContent =
        "眼前 " + R.toFixed(1) + "，以后值 " + V.toFixed(1) + " 再打 " + G.toFixed(2) + " 折，加起来 " + s.toFixed(2) + "。";
    }
    r.addEventListener("input", render);
    v.addEventListener("input", render);
    g.addEventListener("input", render);
    render();
  }

  initLoop();
  initPole();
  initGamma();
  initMdp();
  initBell();
})();

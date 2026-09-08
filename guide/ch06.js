/* 第六章：网络可点、PPO 循环步进 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initNet() {
    var box = $("netFlow");
    var say = $("netSay");
    if (!box) return;
    var t = {
      in: "四个浮点数进网。和第三章的状态是同一组。",
      hid: "共享骨干：先把「杆在哪、车多快」编成内部表示。",
      pi: "策略头：两个 logit → softmax。采样向左或向右。",
      v: "价值头：一个数，给 GAE 当 V(s)。"
    };
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      say.textContent = t[b.getAttribute("data-k")] || "";
    });
    say.textContent = t.in;
  }

  function initLoop() {
    var cards = document.querySelectorAll("#ppoCards button");
    var say = $("ppoSay");
    var rEl = $("ppoR"), nEl = $("ppoN");
    if (!cards.length) return;
    var st = -1;
    var rounds = 0;
    var rew = 12;
    var lines = [
      "采集：用当前策略在倒立摆上滚一段，记下每一步的动作和旧概率。",
      "GAE：从回合末尾往回扫 δ，得到每一步的优势 A。",
      "clip 更新：打乱这批数据，重复 K 轮。比值冲出 [1−ε,1+ε] 就被裁。",
      "换旧策略：这一轮的 π 存成 π_old。示意回报往上走了一点。"
    ];
    function paint() {
      Array.prototype.forEach.call(cards, function (c, i) {
        c.classList.toggle("is-on", i === st);
      });
      nEl.textContent = String(rounds);
      rEl.textContent = String(rew);
      say.textContent = st < 0 ? "还没走。点「下一步」从采集开始。" : lines[st];
    }
    $("ppoGo").addEventListener("click", function () {
      st += 1;
      if (st > 3) {
        st = 0;
        rounds += 1;
        rew = Math.min(200, rew + 8 + Math.floor(Math.random() * 6));
      } else if (st === 3) {
        rounds += 1;
        rew = Math.min(200, rew + 8 + Math.floor(Math.random() * 6));
      }
      paint();
    });
    $("ppoReset").addEventListener("click", function () {
      st = -1; rounds = 0; rew = 12; paint();
    });
    paint();
  }

  initNet();
  initLoop();
})();

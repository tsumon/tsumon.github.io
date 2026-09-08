/* 第十一章：三步、逐步 Rt */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var three = {
    sft: "SFT：提示词配人工回复。比普通标注更像写作。产出一个会按指令说话的 gpt2-sft。",
    rm: "奖励模型：同一提示词生成 4–9 个回复，人排序，两两训练。学会「哪段更好」。",
    ppo: "PPO：策略生成，RM 打分，clip 更新，同时用 KL 把每个 token 拉向 SFT 参考模型。"
  };
  var box = $("threeFlow");
  if (box) {
    $("threeSay").textContent = three.sft;
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("threeSay").textContent = three[b.getAttribute("data-k")];
    });
  }

  var toks = [
    { ch: "真", kl: 0.10 },
    { ch: "好", kl: 0.04 },
    { ch: "看", kl: 0.20 },
    { ch: "<eos>", kl: 0.08, eos: true }
  ];

  function initRt() {
    var bSl = $("rtB"), rmSl = $("rtRm");
    if (!bSl) return;
    function render() {
      var beta = parseFloat(bSl.value), rm = parseFloat(rmSl.value);
      $("rtBo").textContent = beta.toFixed(2);
      $("rtRmo").textContent = rm.toFixed(1);
      var box = $("rtTraj");
      box.innerHTML = "";
      toks.forEach(function (t) {
        var r = -beta * t.kl;
        if (t.eos) r += rm;
        var el = document.createElement("span");
        el.textContent = t.ch + " " + r.toFixed(2);
        if (t.eos) el.className = "is-on";
        box.appendChild(el);
      });
      $("rtSay").textContent =
        "β=" + beta.toFixed(2) + " 时，中间几步是负数 KL 惩罚；最后一步加上 RM=" + rm.toFixed(1) + "。β=0 则中间全是 0，只剩结尾那个分。";
    }
    bSl.addEventListener("input", render);
    rmSl.addEventListener("input", render);
    render();
  }
  initRt();
})();

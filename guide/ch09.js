/* 第九章：三阶段、三算法 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function bindFlow(id, map, sayId) {
    var box = $(id);
    var say = $(sayId);
    if (!box) return;
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      var k = b.getAttribute("data-k");
      if (typeof map[k] === "function") map[k]();
      else if (say) say.textContent = map[k] || "";
    });
  }

  bindFlow("pipeFlow", {
    pt: "预训练：还是 abcd 那种文本。式 (9.1) 希望下一个字的概率连乘尽量大。没有人写标签。",
    sft: "SFT：数据是指令加人工回答。模型要学会「被问了就按格式答」。提示词那一段常常不进损失。",
    rlhf: "RLHF：人类说哪段更好。这个信号去拧已经 SFT 过的模型，让它更听话、更有用、少胡来。"
  }, "pipeSay");
  if ($("pipeSay")) $("pipeSay").textContent = "预训练：还是 abcd 那种文本。式 (9.1) 希望下一个字的概率连乘尽量大。没有人写标签。";

  var algs = {
    ppo: {
      title: "PPO",
      rows: [
        ["奖励模型", "要。先对人排序过的回复打分。"],
        ["价值网络", "通常要 Critic，算优势。"],
        ["数据", "提示词；在线生成补全。"],
        ["稳住的办法", "clip + 对 SFT 参考模型的 KL。"]
      ]
    },
    dpo: {
      title: "DPO",
      rows: [
        ["奖励模型", "不要。偏好对直接进损失。"],
        ["价值网络", "不要。"],
        ["数据", "prompt / chosen / rejected。"],
        ["稳住的办法", "β 拉住参考模型 π_ref。"]
      ]
    },
    grpo: {
      title: "GRPO",
      rows: [
        ["奖励模型", "可用规则奖励，不必学一个 RM。"],
        ["价值网络", "不要。组内均值当基线。"],
        ["数据", "同一提示采 G 条回答。"],
        ["稳住的办法", "clip；可选 KL(π∥π_ref)。"]
      ]
    }
  };

  function showAlg(k) {
    var a = algs[k];
    $("algH").textContent = a.title;
    $("algBody").innerHTML = a.rows.map(function (r) {
      return "<tr><td>" + r[0] + "</td><td>" + r[1] + "</td></tr>";
    }).join("");
  }
  bindFlow("algFlow", {
    ppo: function () { showAlg("ppo"); },
    dpo: function () { showAlg("dpo"); },
    grpo: function () { showAlg("grpo"); }
  }, null);
  showAlg("ppo");
})();

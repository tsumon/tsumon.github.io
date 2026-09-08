/* 第二十章：全书地图 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var text = {
    i: "第一部分：模型每次猜下一个 token。数据自己切开，损失是交叉熵，结构是 Decoder-Only。",
    ii: "第二部分：智能体和环境按拍交互。能拧的只有策略。PPO 裁剪比值，GRPO 用一组轨迹当基线。",
    iii: "第三部分：预训练 → SFT → RLHF。DPO 吃偏好对，PPO 吃奖励模型，GRPO/DAPO 吃规则分。",
    iv: "第四部分：ViT 把图切成字，CLIP 把图和字放进同一空间，ClipCap 看图写字，扩散从噪声出图。"
  };
  var map = $("bmap");
  var say = $("mapSay");
  if (map && say) {
    say.textContent = "点上面一块。人话出现在这里；再点一次链接就跳走。";
    map.addEventListener("mouseover", function (e) {
      var a = e.target.closest("a");
      if (!a) return;
      say.textContent = text[a.getAttribute("data-k")] || "";
    });
  }
})();

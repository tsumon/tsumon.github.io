/* 第十五章：ClipCap 流水线与吐字 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  var stages = {
    img: "输入是一张图。训练时它配有一句或多句标题。",
    clip: "冻结的 CLIP 图像编码器吐出一个向量。",
    mlp: "MLP 把向量变成约 10 个 GPT 嵌入。维度对上了。",
    gpt: "GPT 把这 10 个向量当成已经写好的「前几个字」，继续猜下一个。"
  };
  var flow = $("capFlow");
  if (flow) {
    $("capStage").textContent = stages.img;
    flow.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(flow.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("capStage").textContent = stages[b.getAttribute("data-k")];
    });
  }

  var prefix = ["图0","图1","图2","图3"];
  var title = "一只橘猫坐在窗台上".split("");
  var n = 0;
  function paint() {
    var box = $("capLine");
    box.innerHTML = "";
    prefix.forEach(function (t) {
      var el = document.createElement("span");
      el.className = "chip is-mask";
      el.textContent = t;
      box.appendChild(el);
    });
    title.slice(0, n).forEach(function (ch) {
      var el = document.createElement("span");
      el.className = "chip is-next";
      el.textContent = ch;
      box.appendChild(el);
    });
  }
  $("capNext").addEventListener("click", function () {
    if (n < title.length) n += 1;
    paint();
  });
  $("capRst").addEventListener("click", function () { n = 0; paint(); });
  paint();
})();

/* 第十九章：DALL-E2 流水线与示意生成 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var say = {
    txt: "句子进 CLIP 文本编码器，得到文本嵌入。和真图的图像嵌入在训练时是对齐过的。",
    prior: "先验只看见文本嵌入，要吐出一张「假的」CLIP 图像嵌入。训练目标是真图那边的嵌入。",
    img: "这个图像嵌入当条件，告诉解码器「要长成这种图」，还不是像素。",
    dec: "条件 U-Net 从噪声一步步去噪。上一章的 CFG 也可以加在这里。"
  };
  var flow = $("d2Flow");
  if (flow) {
    $("d2Say").textContent = say.txt;
    flow.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(flow.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("d2Say").textContent = say[b.getAttribute("data-k")];
    });
  }

  var T = [
    0,0,0,1,1,0,0,0,
    0,0,1,0,0,1,0,0,
    0,1,0,0,0,0,1,0,
    1,0,0,0,0,0,0,1,
    1,1,1,1,1,1,1,1,
    1,0,0,0,0,0,0,1,
    1,0,0,0,0,0,0,1,
    1,0,0,0,0,0,0,1
  ];
  function nse(i, t) {
    var x = Math.sin((i + 3) * 9.1 + t * 4.2) * 23347.1;
    return x - Math.floor(x);
  }
  function mix(step) {
    var a = step / 5;
    return T.map(function (v, i) { return (1 - a) * nse(i, step) + a * v; });
  }
  var step = 0;
  function draw() {
    var el = $("d2pix");
    if (!el) return;
    el.innerHTML = "";
    mix(step).forEach(function (v) {
      var i = document.createElement("i");
      var g = Math.round(30 + v * 200);
      i.style.background = "rgb(" + g + "," + Math.round(g * 0.95) + "," + Math.round(g * 0.85) + ")";
      el.appendChild(i);
    });
  }
  $("d2Go").addEventListener("click", function () {
    step = Math.min(5, step + 1);
    draw();
  });
  $("d2Rst").addEventListener("click", function () { step = 0; draw(); });
  draw();
})();

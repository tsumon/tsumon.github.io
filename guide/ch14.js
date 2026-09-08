/* 第十四章：对比矩阵、零样本 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var imgs = ["图·猫", "图·车", "图·狗"];
  var txts = ["「猫」", "「公共汽车」", "「狗」"];
  var sim = [
    [0.82, 0.11, 0.31],
    [0.09, 0.77, 0.14],
    [0.28, 0.12, 0.80]
  ];

  function initMat() {
    var box = $("cmat");
    if (!box) return;
    function paint(sel) {
      box.innerHTML = "";
      var head = document.createElement("div");
      head.className = "matrix-row";
      head.innerHTML = "<span class='lab'></span>" + txts.map(function (t) { return "<span class='lab'>" + t + "</span>"; }).join("");
      box.appendChild(head);
      imgs.forEach(function (im, i) {
        var row = document.createElement("div");
        row.className = "matrix-row";
        var lab = document.createElement("span");
        lab.className = "lab";
        lab.textContent = im;
        row.appendChild(lab);
        txts.forEach(function (t, j) {
          var b = document.createElement("button");
          b.type = "button";
          b.textContent = sim[i][j].toFixed(2);
          if (i === j) b.classList.add("is-diag");
          if (sel && sel[0] === i && sel[1] === j) b.classList.add("is-on");
          b.addEventListener("click", function () {
            paint([i, j]);
            $("cmatSay").textContent = i === j
              ? "对角：这张图和这句是一对，相似度应当最高。"
              : "非对角：不是一对。训练时要把这里压低。";
          });
          row.appendChild(b);
        });
        box.appendChild(row);
      });
    }
    paint(null);
    $("cmatSay").textContent = "点一格。对角是配对。";
  }

  function initZero() {
    var bars = $("zeroBars"), say = $("zeroSay"), seg = $("zeroSeg");
    if (!seg) return;
    var labels = ["「一只猫」", "「一辆公共汽车」", "「一只狗」"];
    function show(i) {
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b, j) {
        b.classList.toggle("is-on", j === i);
      });
      bars.innerHTML = "";
      sim[i].forEach(function (v, j) {
        var row = document.createElement("div");
        row.className = "bar-row" + (j === i ? " is-true" : "");
        row.innerHTML = '<span class="lab">' + labels[j] + '</span><div class="bar-track"><div class="bar-fill" style="width:' + (v * 100) + '%"></div></div><span class="mono">' + v.toFixed(2) + "</span>";
        bars.appendChild(row);
      });
      say.textContent = "这张图和「" + labels[i] + "」最像。没有为这个类单独训分类头。";
    }
    seg.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      show(parseInt(b.getAttribute("data-i"), 10));
    });
    show(0);
  }

  initMat();
  initZero();
})();

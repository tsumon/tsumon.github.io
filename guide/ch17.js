/* 第十七章：ᾱ 权重、训练目标切换 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initAb() {
    var sl = $("abT");
    if (!sl) return;
    function render() {
      var u = parseInt(sl.value, 10) / 100;
      $("abTo").textContent = u.toFixed(2);
      var abar = Math.pow(1 - u, 2);
      var wx = Math.sqrt(abar);
      var we = Math.sqrt(1 - abar);
      $("abX").style.width = (wx * 100) + "%";
      $("abE").style.width = (we * 100) + "%";
      $("abXt").textContent = wx.toFixed(2);
      $("abEt").textContent = we.toFixed(2);
      $("abSay").textContent = u < 0.05
        ? "t 很小：几乎全是原图。"
        : u > 0.9
          ? "t 接近 T：几乎全是噪声。√ᾱ → 0。"
          : "原图权重 " + wx.toFixed(2) + "，噪声权重 " + we.toFixed(2) + "。";
    }
    sl.addEventListener("input", render);
    render();
  }

  var say = {
    eps: "网络输出和 ε 一样大的张量。损失是 MSE。由公式可反推 x₀。",
    x0: "网络直接猜清晰图。再代入公式得到该减的噪声。和猜 ε 可互换。"
  };
  var seg = $("tgtSeg");
  if (seg) {
    $("tgtSay").textContent = say.eps;
    seg.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("tgtSay").textContent = say[b.getAttribute("data-k")];
    });
  }

  initAb();
})();

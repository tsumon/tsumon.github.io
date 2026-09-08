/* 第十六章：加噪滑块、U-Net、反向步进 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var PLUS = [
    0,0,0,1,1,0,0,0,
    0,0,0,1,1,0,0,0,
    0,0,0,1,1,0,0,0,
    1,1,1,1,1,1,1,1,
    1,1,1,1,1,1,1,1,
    0,0,0,1,1,0,0,0,
    0,0,0,1,1,0,0,0,
    0,0,0,1,1,0,0,0
  ];

  function noiseAt(i, t) {
    var x = Math.sin((i + 1) * 12.9898 + t * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function mix(t, T) {
    var a = 1 - t / T;
    return PLUS.map(function (v, i) {
      return a * v + (1 - a) * noiseAt(i, t);
    });
  }

  function draw(el, vals) {
    el.innerHTML = "";
    vals.forEach(function (v) {
      var i = document.createElement("i");
      var g = Math.round(26 + v * 200);
      i.style.background = "rgb(" + g + "," + Math.round(g * 1.05) + "," + Math.round(g * 0.9) + ")";
      el.appendChild(i);
    });
  }

  function initFwd() {
    var sl = $("tFwd"), pix = $("pixFwd");
    if (!sl) return;
    function render() {
      var t = parseInt(sl.value, 10);
      $("tFwdo").textContent = String(t);
      draw(pix, mix(t, 20));
      $("fwdSay").textContent = t === 0 ? "原图：一个加号。" : t > 16 ? "几乎是噪声。正向走到头。" : "t=" + t + "：原图还剩一点轮廓。";
    }
    sl.addEventListener("input", render);
    render();
  }

  var u = {
    down: "下采样：分辨率变小，通道变多，抓住大结构。",
    mid: "瓶颈：最粗的特征。时间步编码也加在这一带。",
    up: "上采样：分辨率拉回来，并把下采样途中拷贝的特征接上，细节才不丢。"
  };
  var uf = $("uFlow");
  if (uf) {
    $("uSay").textContent = u.down;
    uf.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(uf.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("uSay").textContent = u[b.getAttribute("data-k")];
    });
  }

  function initRev() {
    var pix = $("pixRev");
    if (!pix) return;
    var t = 20;
    function render() {
      draw(pix, mix(t, 20));
      $("revT").textContent = "t = " + t;
      $("revSay").textContent = t === 0 ? "到了 t=0。加号在。生成结束。" : "还在去噪。再点一步，t 减 4。";
    }
    $("revGo").addEventListener("click", function () {
      t = Math.max(0, t - 4);
      render();
    });
    $("revRst").addEventListener("click", function () { t = 20; render(); });
    render();
  }

  initFwd();
  initRev();
})();

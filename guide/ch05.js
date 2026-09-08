/* 第五章：悬崖、PPO clip */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initCliff() {
    var svg = $("cliffSvg");
    var say = $("cliffSay");
    if (!svg) return;
    var x = 110;
    function hill(t) {
      return 30 + 70 * Math.exp(-Math.pow((t - 110) / 50, 2)) - 0.0009 * Math.pow(t - 40, 2);
    }
    function draw() {
      var d = "M0 " + (160 - hill(0));
      for (var i = 1; i <= 320; i += 4) d += " L" + i + " " + (160 - hill(i));
      var y = 160 - hill(x);
      svg.innerHTML =
        '<path d="' + d + '" fill="none" stroke="#9bb59d" stroke-width="2"/>' +
        '<circle cx="' + x + '" cy="' + y + '" r="7" fill="#b1321f"/>';
    }
    function setX(nx, msg) {
      x = nx;
      draw();
      say.textContent = msg;
    }
    $("cliffSmall").addEventListener("click", function () {
      setX(Math.min(150, x + 18), "小步：还在坡上。策略略改，轨迹还像样。");
    });
    $("cliffBig").addEventListener("click", function () {
      setX(292, "一大步冲出信任区，掉下悬崖。之后采到的轨迹很差，要很久才爬得回来。");
    });
    $("cliffReset").addEventListener("click", function () {
      setX(110, "球放回坡上。还没走。");
    });
    draw();
  }

  function initClip() {
    var rSl = $("clipR"), aSl = $("clipA");
    if (!rSl) return;
    var eps = 0.2;
    function clip(r) { return Math.max(1 - eps, Math.min(1 + eps, r)); }
    function render() {
      var r = parseFloat(rSl.value), a = parseFloat(aSl.value);
      $("clipRo").textContent = r.toFixed(2);
      $("clipAo").textContent = a.toFixed(1);
      var raw = r * a;
      var cl = clip(r) * a;
      $("clipRaw").textContent = raw.toFixed(2);
      $("clipCl").textContent = cl.toFixed(2);
      var band = r < 1 - eps || r > 1 + eps;
      if (!band) {
        $("clipSay").textContent = "r 还在 [0.8, 1.2] 里，裁剪没动手。两边相等。";
      } else if (a > 0) {
        $("clipSay").textContent = "优势为正，本想把这个动作的概率抬高，但不许 r 超过 1.2。右边被削平。";
      } else if (a < 0) {
        $("clipSay").textContent = "优势为负，本想压低这个动作，但不许 r 低于 0.8。防止一次改太狠。";
      } else {
        $("clipSay").textContent = "优势为 0，乘什么都是 0。";
      }
    }
    rSl.addEventListener("input", render);
    aSl.addEventListener("input", render);
    render();
  }

  initCliff();
  initClip();
})();

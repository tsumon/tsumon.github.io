/* 第十三章：补丁、CLS、全图注意力 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initPatch() {
    var sl = $("ps"), grid = $("pgrid"), meta = $("pmeta");
    if (!sl) return;
    function render() {
      var raw = parseInt(sl.value, 10);
      var s = raw <= 1 ? 1 : raw === 2 ? 2 : raw <= 4 ? 4 : 8;
      sl.value = String(s);
      $("pso").textContent = String(s);
      var n = (8 / s) * (8 / s);
      var cells = 8 / s;
      grid.style.gridTemplateColumns = "repeat(" + cells + ", 1fr)";
      grid.innerHTML = "";
      for (var i = 0; i < n; i++) {
        var el = document.createElement("span");
        el.textContent = String(i);
        grid.appendChild(el);
      }
      meta.textContent = "8×8 的图，patch " + s + "×" + s + " → " + n + " 个图像 token。";
    }
    sl.addEventListener("input", render);
    render();
  }

  function initCls() {
    var box = $("clsChips"), say = $("clsSay");
    if (!box) return;
    function show(on) {
      box.innerHTML = "";
      if (on) {
        var cls = document.createElement("span");
        cls.className = "chip is-next";
        cls.textContent = "CLS";
        box.appendChild(cls);
      }
      for (var i = 0; i < 4; i++) {
        var el = document.createElement("span");
        el.className = "chip";
        el.textContent = on ? ("P" + i + " + pos" + i) : ("P" + i);
        box.appendChild(el);
      }
      say.textContent = on
        ? "最前是 CLS。每个补丁带了位置。打乱顺序会和位置对不上。"
        : "还没加。现在只是一袋补丁，模型不知道谁在左上角。";
    }
    $("clsAdd").addEventListener("click", function () { show(true); });
    $("clsRst").addEventListener("click", function () { show(false); });
    show(false);
  }

  function initAtt() {
    var grid = $("agrid"), say = $("asay");
    if (!grid) return;
    var causal = false;
    var q = 0;
    function paint() {
      grid.innerHTML = "";
      for (var i = 0; i < 16; i++) {
        var el = document.createElement("span");
        el.textContent = String(i);
        el.setAttribute("data-i", String(i));
        if (i === q) el.classList.add("is-on");
        else if (causal && i > q) el.style.opacity = "0.25";
        else el.style.background = "#e7f0e6";
        grid.appendChild(el);
      }
      say.textContent = causal
        ? "提问者是 " + q + "。误加因果掩码后，编号更大的补丁被挡住——分类不该这样。"
        : "提问者是 " + q + "。分类时每个补丁（和 CLS）都可以看全图。";
    }
    grid.addEventListener("click", function (e) {
      var s = e.target.closest("span");
      if (!s) return;
      q = parseInt(s.getAttribute("data-i"), 10);
      paint();
    });
    $("attFull").addEventListener("click", function () { causal = false; paint(); });
    $("attCausal").addEventListener("click", function () { causal = true; paint(); });
    paint();
  }

  initPatch();
  initCls();
  initAtt();
})();

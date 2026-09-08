/* 第十章：偏好对、DPO sigmoid、SFT 掩码 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function initPref() {
    var say = $("prefSay");
    var box = $("prefPair");
    if (!box) return;
    say.textContent = "人类更喜欢左边：正面、具体。DPO 会抬高 chosen 的相对对数几率。";
    box.addEventListener("click", function (e) {
      var col = e.target.closest("[data-k]");
      if (!col) return;
      say.textContent = col.getAttribute("data-k") === "w"
        ? "chosen：这句是偏好里的赢家。训练时希望 π_θ(y_w|x) 相对变大。"
        : "rejected：不是「绝对胡说」，只是这一对里更不喜欢。相对概率要被压下去。";
    });
  }

  function sig(z) { return 1 / (1 + Math.exp(-z)); }

  function initDpo() {
    var m = $("dpoM"), r = $("dpoR"), b = $("dpoB");
    if (!m) return;
    function render() {
      var dm = parseFloat(m.value), dr = parseFloat(r.value), beta = parseFloat(b.value);
      $("dpoMo").textContent = dm.toFixed(1);
      $("dpoRo").textContent = dr.toFixed(1);
      $("dpoBo").textContent = beta.toFixed(1);
      var z = beta * (dm - dr);
      var s = sig(z);
      $("dpoS").textContent = s.toFixed(3);
      if (s > 0.8) $("dpoSay").textContent = "已经比较坚定地站在 chosen 一边。损失 −log(σ) 较小。";
      else if (s < 0.3) $("dpoSay").textContent = "模型还没把 chosen 和 rejected 拉开，或甚至站反了。损失较大。";
      else $("dpoSay").textContent = "β(Δθ−Δref) = " + z.toFixed(2) + "。β 变大，同样的差距会被放大。";
    }
    m.addEventListener("input", render);
    r.addEventListener("input", render);
    b.addEventListener("input", render);
    render();
  }

  function initMask() {
    var chips = $("maskChips");
    var say = $("maskSay");
    if (!chips) return;
    var toks = ["这部", "电影", "怎么样", "？", "很", "好", "看", "。"];
    var cut = 4;
    var only = true;
    function render() {
      chips.innerHTML = "";
      toks.forEach(function (t, i) {
        var el = document.createElement("span");
        el.className = "chip" + (only && i < cut ? " is-mask" : " is-next");
        el.textContent = t;
        chips.appendChild(el);
      });
      say.textContent = only
        ? "前四格是提示词，灰色，不进损失。朱砂四格是回答。"
        : "整句都算交叉熵——连题目也在「学习复读」。SFT 通常不这么干。";
    }
    $("maskTog").addEventListener("click", function () { only = !only; render(); });
    render();
  }

  initPref();
  initDpo();
  initMask();
})();

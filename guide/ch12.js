/* 第十二章：GRPO/DAPO、格式+答案奖励 */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var cmp = {
    g: "GRPO：clip + 可选 KL(π∥π_ref)。优势仍是整条回答一个数，再赋给这条上的 token。",
    d: "DAPO：去掉 KL，不再存参考模型。每个 token 同等权重，优势仍等于该条的组相对优势。"
  };
  var cf = $("cmpFlow");
  if (cf) {
    $("cmpSay").textContent = cmp.g;
    cf.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(cf.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x === b);
      });
      $("cmpSay").textContent = cmp[b.getAttribute("data-k")];
    });
  }

  var fmt = true, ans = true;
  var others = [0, 0.1, 0.1];

  function reward() { return (fmt ? 0.1 : 0) + (ans ? 1 : 0); }

  function render() {
    var r = reward();
    $("rwN").textContent = r.toFixed(1);
    $("fmtBtn").textContent = "格式：" + (fmt ? "开" : "关");
    $("ansBtn").textContent = "答案：" + (ans ? "开" : "关");
    if (r === 1.1) $("rwSay").textContent = "满分：标签齐全，算式干净且等于 34。";
    else if (r === 0.1) $("rwSay").textContent = "只有格式。书上的反例：answer 里多写了 = 34。";
    else if (r === 1.0) $("rwSay").textContent = "答案对但没按 think/answer 包起来。按书上的规则拿不到那 0.1。";
    else $("rwSay").textContent = "格式和答案都不对，奖励 0。";

    var rs = others.concat([r]);
    var names = ["回答 1", "回答 2", "回答 3", "你这条"];
    var mu = rs.reduce(function (s, x) { return s + x; }, 0) / rs.length;
    var sig = Math.sqrt(rs.reduce(function (s, x) { return s + Math.pow(x - mu, 2); }, 0) / rs.length) || 1e-6;
    var box = $("rwGroup");
    box.innerHTML = "";
    rs.forEach(function (val, i) {
      var A = (val - mu) / sig;
      var row = document.createElement("div");
      row.className = "group-row" + (A >= 0 ? " is-best" : " is-worst");
      row.innerHTML =
        "<span>" + names[i] + "</span><div class=\"track\"><div class=\"fill\" style=\"width:" + (val / 1.1 * 100) + '%"></div></div>' +
        '<span class="mono">r=' + val.toFixed(1) + " A=" + A.toFixed(2) + "</span>";
      box.appendChild(row);
    });
  }

  $("fmtBtn").addEventListener("click", function () { fmt = !fmt; render(); });
  $("ansBtn").addEventListener("click", function () { ans = !ans; render(); });
  render();
})();

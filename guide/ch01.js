/* 第一章互动：NTP、token 近似、下山、自监督、结构、极大似然、交叉熵 */
(function () {
  "use strict";

  var POEM = "君不见黄河之水天上来".split("");
  var PROMPT0 = 5; /* 君不见黄河 */

  function $(id) {
    return document.getElementById(id);
  }

  function cell(ch, cls) {
    var el = document.createElement("span");
    el.className = "cell" + (cls ? " " + cls : "");
    el.textContent = ch || "";
    return el;
  }

  function initChrome() {
    var bar = $("progressBar");
    var links = Array.prototype.slice.call(document.querySelectorAll(".rail a"));
    var ids = links.map(function (a) {
      return a.getAttribute("href").slice(1);
    });
    function onScroll() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var t = max > 0 ? window.scrollY / max : 0;
      if (bar) bar.style.width = Math.min(1, Math.max(0, t)) * 100 + "%";
      var current = ids[0];
      ids.forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 120) current = id;
      });
      links.forEach(function (a) {
        a.classList.toggle("is-on", a.getAttribute("href") === "#" + current);
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- 1.1 NTP ---------- */
  function initNtp() {
    var promptBox = $("ntpPrompt");
    var lineBox = $("ntpLine");
    var out = $("ntpOut");
    var status = $("ntpStatus");
    var stepEl = $("ntpStep");
    var nextBtn = $("ntpNext");
    var resetBtn = $("ntpReset");
    if (!promptBox || !nextBtn) return;

    var step = 0;
    var maxStep = POEM.length - PROMPT0;

    function render(pop) {
      var seen = PROMPT0 + step;
      promptBox.innerHTML = "";
      POEM.slice(0, seen).forEach(function (ch) {
        promptBox.appendChild(cell(ch, "is-prompt"));
      });

      var just = step === 0 ? "" : POEM[seen - 1];
      out.textContent = step === 0 ? "?" : just;
      out.style.color = step === 0 ? "var(--faint)" : "var(--cinnabar)";

      lineBox.innerHTML = "";
      var until = Math.min(POEM.length, Math.max(seen + 1, PROMPT0 + 1));
      for (var i = 0; i < until; i++) {
        var cls = "is-empty";
        if (i < PROMPT0) cls = "is-prompt";
        else if (i < seen) cls = "is-next" + (pop && i === seen - 1 ? " is-pop" : "");
        else cls = "is-wait";
        lineBox.appendChild(cell(i < seen ? POEM[i] : "", cls));
      }

      if (step === 0) {
        status.textContent = "提示词已写好。模型还没吐字。一次只猜一个，不是整段。";
      } else if (step < maxStep) {
        status.textContent =
          "刚吐出「" + just + "」。它已经接到提示词后面——自回归：输出变成下一步的输入。";
      } else {
        status.textContent =
          "整句写完。模型没有一次构思全文，只是把「下一个字」重复了 " + maxStep + " 次。";
      }
      stepEl.textContent = step + " / " + maxStep;
      nextBtn.disabled = step >= maxStep;
      nextBtn.textContent = step >= maxStep ? "写完了" : "下一步";
    }

    nextBtn.addEventListener("click", function () {
      if (step >= maxStep) return;
      step += 1;
      render(true);
    });
    resetBtn.addEventListener("click", function () {
      step = 0;
      render(false);
    });
    render(false);
  }

  /* ---------- token ≈ 字 ---------- */
  var TOK_EX = [
    {
      label: "君不见黄河之水天上来",
      text: "君不见黄河之水天上来",
      tokens: "君不见黄河之水天上来".split(""),
      note: "这句诗按字切，10 个字 ≈ 10 个 token。本章的近似在这里成立。"
    },
    {
      label: "Hello, I am",
      text: "Hello, I am",
      tokens: ["Hello", ",", " I", " am"],
      note: "11 个字符（含空格），大约 4 个 token。空格常常粘在下一个英文词前面。这就是 GPT-2 风格。"
    },
    {
      label: "unhappiness",
      text: "unhappiness",
      tokens: ["un", "happiness"],
      note: "一个英文词被切成词缀 + 词干。token 不是「单词」，更不是「字母」。"
    }
  ];

  function initTokApprox() {
    var presets = $("tokPresets");
    var chars = $("tokChars");
    var chips = $("tokChips");
    var meta = $("tokMeta");
    if (!presets) return;
    var cur = 0;

    function show(i) {
      cur = i;
      var ex = TOK_EX[i];
      Array.prototype.forEach.call(presets.querySelectorAll("button"), function (b, j) {
        b.classList.toggle("is-on", j === i);
      });
      chars.innerHTML = "";
      ex.text.split("").forEach(function (ch) {
        chars.appendChild(cell(ch === " " ? "·" : ch, "is-prompt"));
      });
      chips.innerHTML = "";
      ex.tokens.forEach(function (t, k) {
        var el = document.createElement("span");
        el.className = "chip";
        el.innerHTML =
          (t === " " ? "␣" : t.replace(/^ /, "␣")) +
          '<span class="id">#' + (k + 1) + "</span>";
        chips.appendChild(el);
      });
      meta.textContent =
        "字符 " + ex.text.length + " · token " + ex.tokens.length + "。" + ex.note;
    }

    TOK_EX.forEach(function (ex, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = ex.label;
      if (i === 0) b.className = "is-on";
      b.addEventListener("click", function () {
        show(i);
      });
      presets.appendChild(b);
    });
    show(0);
  }

  /* ---------- 下山 ---------- */
  function initOpt() {
    var svg = $("hillSvg");
    var go = $("hillGo");
    var reset = $("hillReset");
    var lossEl = $("hillLoss");
    var stepEl = $("hillStep");
    if (!svg || !go) return;

    var xmin = 0.08,
      xmax = 0.92;
    var x = xmin;
    var step = 0;
    var target = 0.72;
    var lr = 0.18;

    function yOf(t) {
      var d = t - target;
      return 18 + d * d * 420;
    }

    function pathD() {
      var pts = [];
      for (var i = 0; i <= 60; i++) {
        var t = i / 60;
        var px = 16 + t * 288;
        var py = yOf(xmin + t * (xmax - xmin));
        pts.push((i ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1));
      }
      return pts.join(" ");
    }

    svg.innerHTML =
      '<path d="' +
      pathD() +
      '" fill="none" stroke="#9bb59d" stroke-width="1.6"/>' +
      '<circle id="hillDot" r="7" fill="#b1321f"/>' +
      '<text x="24" y="18" font-size="11" fill="#6e8273">损失</text>' +
      '<text x="286" y="154" font-size="11" fill="#6e8273">参数</text>';

    function render() {
      var px = 16 + ((x - xmin) / (xmax - xmin)) * 288;
      var py = yOf(x);
      var dot = svg.querySelector("#hillDot");
      dot.setAttribute("cx", px);
      dot.setAttribute("cy", py);
      var loss = (x - target) * (x - target) * 8 + 0.05;
      lossEl.textContent = loss.toFixed(2);
      stepEl.textContent = String(step);
      go.disabled = Math.abs(x - target) < 0.02;
      go.textContent = go.disabled ? "到谷底了" : "走一步";
    }

    go.addEventListener("click", function () {
      var g = x - target;
      x = x - lr * g;
      step += 1;
      render();
    });
    reset.addEventListener("click", function () {
      x = xmin;
      step = 0;
      render();
    });
    render();
  }

  /* ---------- 自监督 ---------- */
  function initSelfsup() {
    var slider = $("ssLen");
    var out = $("ssLenOut");
    var inBox = $("ssIn");
    var shiftBox = $("ssShift");
    var table = $("ssTable");
    var foot = $("ssFoot");
    var winBox = $("ssWindow");
    var lenRow = $("ssLenRow");
    var growBtn = $("ssGrow");
    var winBtn = $("ssWin");
    if (!slider) return;

    var mode = "grow";

    function setMode(m) {
      mode = m;
      growBtn.classList.toggle("is-on", m === "grow");
      winBtn.classList.toggle("is-on", m === "win");
      winBox.style.display = m === "win" ? "" : "none";
      lenRow.style.display = m === "win" ? "" : "none";
      render();
    }

    function render() {
      var L = parseInt(slider.value, 10);
      out.textContent = String(L);
      var n = POEM.length;
      table.innerHTML = "";
      var count = 0;

      if (mode === "grow") {
        var start = 5;
        for (var i = start; i < n; i++) {
          var tr = document.createElement("tr");
          var a = document.createElement("td");
          var b = document.createElement("td");
          var c = document.createElement("td");
          a.textContent = POEM.slice(0, i).join("");
          b.className = "arrow";
          b.textContent = "→";
          c.className = "tgt";
          c.textContent = POEM[i];
          tr.appendChild(a);
          tr.appendChild(b);
          tr.appendChild(c);
          table.appendChild(tr);
          count += 1;
        }
        foot.textContent =
          "表 1.1：从「君不见黄河」起，前缀越写越长，后面那个字当答案。共 " +
          count +
          " 对。没有人标注。";
        return;
      }

      inBox.innerHTML = "";
      shiftBox.innerHTML = "";
      POEM.slice(0, L).forEach(function (ch) {
        inBox.appendChild(cell(ch, "is-prompt"));
      });
      POEM.slice(1, L + 1).forEach(function (ch, i) {
        shiftBox.appendChild(cell(ch, i === L - 1 ? "is-target" : "is-prompt"));
      });

      for (var j = 0; j + L < n; j++) {
        var tr2 = document.createElement("tr");
        var a2 = document.createElement("td");
        var b2 = document.createElement("td");
        var c2 = document.createElement("td");
        a2.textContent = POEM.slice(j, j + L).join("");
        b2.className = "arrow";
        b2.textContent = "→";
        c2.className = "tgt";
        c2.textContent = POEM[j + L];
        tr2.appendChild(a2);
        tr2.appendChild(b2);
        tr2.appendChild(c2);
        table.appendChild(tr2);
        count += 1;
      }
      foot.textContent =
        "图 1.2：窗口 L = " +
        L +
        "，从左往右滑。这句 10 个字切出 " +
        count +
        " 对。上一行输入、下一行错开一位，一次可以算窗口里每一个位置。";
    }

    growBtn.addEventListener("click", function () {
      setMode("grow");
    });
    winBtn.addEventListener("click", function () {
      setMode("win");
    });
    slider.addEventListener("input", render);
    setMode("grow");
  }

  /* ---------- 结构 ---------- */
  var ARCH = {
    tokemb: {
      title: "Token 嵌入",
      body:
        "<p>模型不认汉字。词表里每一个 token 先换成一串固定长度的数字，叫向量。GPT-2 里这一串有 768 个数。</p><p>这一层就是一本「编号 → 向量」的对照表。表里的数字会在训练中被改；训完之后，同一个编号永远查出同一串数。</p>"
    },
    posemb: {
      title: "位置嵌入",
      body:
        "<p>光知道是哪个字还不够，还得知道它排第几。不然「黄河」和「河黄」看起来一样。</p><p>GPT-2 给每个位置也准备了一串 768 个数，和 token 向量直接相加。两个不太相关的高维向量几乎正交，所以身份和位置可以叠在一起，还不至于搅成浆糊。</p>"
    },
    drop: {
      title: "Dropout",
      body:
        "<p>训练时随机把一部分数字变成 0，逼模型别死记某一条通路。生成（推理）时关掉它，让输出稳定。</p><p>嵌入后面有一次；每个 Block 里，注意力和前馈的出口也各有一次。图 1.3 里那些 Dropout，干的是同一件事。</p>"
    },
    ln: {
      title: "LayerNorm",
      body:
        "<p>每一层算完，数字可能变得很大或很小。LayerNorm 在 768 维上把它们拉回合适的尺度：减均值、除标准差，再乘 γ、加 β。</p><p>γ 和 β 是可训练的。输入什么形状，输出还是什么形状。每个 Block 里注意力前、前馈前各做一次。</p>"
    },
    mha: {
      title: "多头注意力",
      body:
        "<p>已经看见的字互相看一眼。每个位置发出一个问题（Q），别人拿出名牌（K）来匹配，再按匹配程度把别人口袋里的内容（V）加权拿走。</p><p>多头 = 好几组这样的目光同时看不同关系。写到第 k 个字时，不能看 k 后面的字——否则考试带着答案进场。第二章可以把 QKV 拖着玩。</p>"
    },
    ffn: {
      title: "前馈网络",
      body:
        "<p>听完别人之后，每个位置自己消化。先把 768 维升到大约 4 倍，过一个非线性（GELU），再压回 768。</p><p>注意力负责交流，前馈负责思考。没有它，模型就只是在反复混合上下文。书里的比喻：开会时先听大家，再自己想。</p>"
    },
    residual: {
      title: "残差连接",
      body:
        "<p>每一小段算完，把进门时的原样再加回来。信息有一条高速公路，不会在 12 层里走丢。</p><p>位置信息也靠这条路往下传。所以注意力、前馈的输入输出形状必须能对得上，才能和捷径相加。</p>"
    },
    stack: {
      title: "堆叠 ×12",
      body:
        "<p>归一化、注意力、前馈、残差，这一套原样重复。GPT-2 small 是 12 次。所以每一层的输入输出形状必须一致，否则叠不起来。</p><p>层数可以更多（medium 24、large 36），形状不变：还是「嵌入 → 积木 × N → 输出层」。</p>"
    },
    finaln: {
      title: "Final LayerNorm",
      body:
        "<p>积木全部走完，再做一次 LayerNorm，给输出层一个干净、尺度合适的输入。</p><p>和 Block 里的 LN 公式相同，只是放在最外面。图 1.3 顶上那一块。</p>"
    },
    linear: {
      title: "Linear 输出层",
      body:
        "<p>把每个位置的 768 个数，变成词表上约 5 万个打分（logits）。打分再变成概率。</p><p>概率最大的那个，就是此刻想吐的下一个 token。生成时把这个字接回去，再走一遍——回到 1.1 的稿纸。</p>"
    }
  };

  function initArch() {
    var say = $("archSay");
    var btns = Array.prototype.slice.call(
      document.querySelectorAll("#archDemo .layer[data-layer]")
    );
    if (!say || !btns.length) return;

    function show(key) {
      var d = ARCH[key];
      say.innerHTML = "<h4>" + d.title + "</h4>" + d.body;
      btns.forEach(function (b) {
        var on = b.getAttribute("data-layer") === key;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
    }

    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        show(b.getAttribute("data-layer"));
      });
    });
    show("tokemb");
  }

  /* ---------- 极大似然 ---------- */
  function initMle() {
    var a = $("p1"),
      b = $("p2"),
      c = $("p3");
    if (!a) return;
    var ao = $("p1o"),
      bo = $("p2o"),
      co = $("p3o");
    var prod = $("mleProd"),
      logEl = $("mleLog"),
      neg = $("mleNeg"),
      foot = $("mleFoot");

    function render() {
      var p1 = parseFloat(a.value);
      var p2 = parseFloat(b.value);
      var p3 = parseFloat(c.value);
      ao.textContent = p1.toFixed(2);
      bo.textContent = p2.toFixed(2);
      co.textContent = p3.toFixed(2);
      var mul = p1 * p2 * p3;
      var lg = Math.log(p1) + Math.log(p2) + Math.log(p3);
      var n = -lg;
      prod.textContent = mul.toFixed(4);
      logEl.textContent = lg.toFixed(2);
      neg.textContent = n.toFixed(2);
      if (Math.min(p1, p2, p3) < 0.15) {
        foot.textContent = "有一项很小，连乘会被拖塌。这就是为什么训练时用 log 加和，而不是直接乘。";
      } else if (Math.min(p1, p2, p3) > 0.7) {
        foot.textContent = "三项都比较大，连乘也站得住。取负之后的损失已经比较小。";
      } else {
        foot.textContent = "最大化连乘 ⇔ 最大化 log 加和 ⇔ 最小化 −log 加和。三行是同一件事。";
      }
    }
    [a, b, c].forEach(function (el) {
      el.addEventListener("input", render);
    });
    render();
  }

  /* ---------- 交叉熵 ---------- */
  function initXent() {
    var slider = $("xp");
    var out = $("xpOut");
    var bars = $("xBars");
    var lossEl = $("xLoss");
    var say = $("xSay");
    var svg = $("xCurve");
    var ohTrue = $("ohTrue");
    var ohPred = $("ohPred");
    if (!slider || !svg) return;

    function pathD() {
      var w = 320,
        h = 148,
        pad = 18;
      var pts = [];
      for (var i = 0; i <= 80; i++) {
        var p = 0.02 + (0.98 - 0.02) * (i / 80);
        var x = pad + (w - pad * 2) * ((p - 0.02) / 0.96);
        var yv = -Math.log(p);
        var y = h - pad - (h - pad * 2) * (yv / 4.0);
        pts.push((i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1));
      }
      return pts.join(" ");
    }

    function marker(p) {
      var w = 320,
        h = 148,
        pad = 18;
      var x = pad + (w - pad * 2) * ((p - 0.02) / 0.96);
      var yv = -Math.log(p);
      var y = h - pad - (h - pad * 2) * (yv / 4.0);
      return { x: x, y: y };
    }

    svg.innerHTML =
      '<line x1="18" y1="130" x2="302" y2="130" stroke="#9bb59d" stroke-width="1"/>' +
      '<line x1="18" y1="18" x2="18" y2="130" stroke="#9bb59d" stroke-width="1"/>' +
      '<text x="292" y="144" font-size="10" fill="#6e8273">p</text>' +
      '<text x="22" y="16" font-size="10" fill="#6e8273">−log</text>' +
      '<path id="xPath" fill="none" stroke="#b1321f" stroke-width="1.6"/>' +
      '<circle id="xDot" r="5" fill="#b1321f"/>';
    svg.querySelector("#xPath").setAttribute("d", pathD());

    function vec(box, vals, highlight) {
      box.innerHTML = "";
      ["a", "b", "c"].forEach(function (lab, i) {
        var s = document.createElement("span");
        s.textContent = lab + " " + vals[i];
        if (highlight && i === 2) s.className = "is-1";
        box.appendChild(s);
      });
    }

    function render() {
      var p = parseFloat(slider.value);
      var rest = 1 - p;
      var pa = rest * 0.8;
      var pb = rest * 0.2;
      var loss = -Math.log(p);
      out.textContent = p.toFixed(2);
      lossEl.textContent = loss.toFixed(2);

      vec(ohTrue, ["0", "0", "1"], true);
      vec(
        ohPred,
        [pa.toFixed(2), pb.toFixed(2), p.toFixed(2)],
        true
      );

      var rows = [
        { lab: "a", v: pa, trueC: false },
        { lab: "b", v: pb, trueC: false },
        { lab: "c", v: p, trueC: true }
      ];
      bars.innerHTML = "";
      rows.forEach(function (r) {
        var row = document.createElement("div");
        row.className = "bar-row" + (r.trueC ? " is-true" : "");
        row.innerHTML =
          '<span class="lab">' +
          r.lab +
          "</span>" +
          '<span class="bar-track"><span class="bar-fill" style="width:' +
          (r.v * 100).toFixed(1) +
          '%"></span></span>' +
          '<span class="mono">' +
          r.v.toFixed(2) +
          "</span>";
        bars.appendChild(row);
      });

      var m = marker(p);
      var dot = svg.querySelector("#xDot");
      dot.setAttribute("cx", m.x);
      dot.setAttribute("cy", m.y);

      if (p <= 0.15) {
        say.textContent = "损失很大。标准答案在 c，答题卡却把票投给了 a。−log 只看正确那一格。";
      } else if (p < 0.5) {
        say.textContent = "比瞎猜好一点，但还经常会写成别的字。";
      } else if (p < 0.85) {
        say.textContent = "正确类已经领先。再把 p 往 1 推，损失继续掉。";
      } else {
        say.textContent = "模型比较有把握。p 靠近 1，损失靠近 0。独热和答题卡开始重合。";
      }
    }

    slider.addEventListener("input", render);
    render();
  }

  initChrome();
  initNtp();
  initTokApprox();
  initOpt();
  initSelfsup();
  initArch();
  initMle();
  initXent();
})();

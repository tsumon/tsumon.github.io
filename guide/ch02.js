/* 第二章互动：分词、Dataset、注意力、FFN、训练循环、预训练权重 */
(function () {
  "use strict";

  function $(id) {
    return document.getElementById(id);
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

  function hashId(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
    return 100 + (h % 890);
  }

  function isCjk(ch) {
    return /[\u3400-\u9fff]/.test(ch);
  }

  /* 教学用最长匹配，不是完整 tiktoken */
  var VOCAB = [
    "unhappiness",
    "happiness",
    "Hello",
    "hello",
    "Every",
    " effort",
    " moves",
    " you",
    " bank",
    " river",
    " near",
    " the",
    "The",
    " is",
    " am",
    " I",
    "un",
    "ing",
    "tion",
    "ness",
    "happy",
    "lower",
    "er",
    "ed",
    "ly",
    "ll",
    ",",
    ".",
    "!",
    "?",
    "'",
    ":"
  ].sort(function (a, b) {
    return b.length - a.length;
  });

  function encodeApprox(text) {
    var out = [];
    var i = 0;
    while (i < text.length) {
      var ch = text[i];
      if (isCjk(ch)) {
        out.push(ch);
        i += 1;
        continue;
      }
      var hit = null;
      for (var v = 0; v < VOCAB.length; v++) {
        var w = VOCAB[v];
        if (text.slice(i, i + w.length) === w) {
          hit = w;
          break;
        }
      }
      if (hit) {
        out.push(hit);
        i += hit.length;
      } else {
        out.push(text[i]);
        i += 1;
      }
    }
    return out;
  }

  function showChip(t) {
    var vis = t.replace(/ /g, "␣");
    if (t === " ") vis = "␣";
    return vis;
  }

  /* ---------- 分词 ---------- */
  var TOK_PRESETS = [
    "Hello, I am",
    "Every effort moves you",
    "unhappiness",
    "君不见黄河之水天上来",
    "The bank is near the river."
  ];

  function initTok() {
    var input = $("tokText");
    var chips = $("tokChips");
    var meta = $("tokMeta");
    var presets = $("tokPresets");
    if (!input) return;

    function render() {
      var text = input.value;
      var toks = encodeApprox(text);
      chips.innerHTML = "";
      toks.forEach(function (t) {
        var el = document.createElement("span");
        el.className = "chip";
        el.innerHTML = showChip(t) + '<span class="id">' + hashId(t) + "</span>";
        chips.appendChild(el);
      });
      var cjk = /[\u3400-\u9fff]/.test(text);
      meta.textContent =
        "字符 " +
        text.length +
        " · token " +
        toks.length +
        "。" +
        (cjk
          ? "中文按字切开，是教学近似。真正的 gpt2 tiktoken 按字节 BPE，一个汉字常常不止一个 token。"
          : "英文按最长词片段匹配。空格常粘在下一个词上（␣I）。假 id 只为说明模型看见的是编号。");
    }

    TOK_PRESETS.forEach(function (s, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = s;
      if (i === 0) b.className = "is-on";
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(presets.querySelectorAll("button"), function (x) {
          x.classList.remove("is-on");
        });
        b.classList.add("is-on");
        input.value = s;
        render();
      });
      presets.appendChild(b);
    });
    input.addEventListener("input", function () {
      Array.prototype.forEach.call(presets.querySelectorAll("button"), function (x) {
        x.classList.toggle("is-on", x.textContent === input.value);
      });
      render();
    });
    render();
  }

  /* ---------- BPE merges ---------- */
  var BPE_STEPS = [
    { parts: ["l", "o", "w", "e", "r"], say: "五个字母，各算一个符号。" },
    { parts: ["lo", "w", "e", "r"], say: "l + o 经常一起出现，合成 lo。" },
    { parts: ["low", "e", "r"], say: "lo + w 再合成 low。" },
    { parts: ["low", "er"], say: "e + r 合成常见词缀 er。" },
    { parts: ["lower"], say: "low + er 合成单词 lower。词表里从此多了一项。" }
  ];

  function initBpe() {
    var box = $("bpeRows");
    var next = $("bpeNext");
    var reset = $("bpeReset");
    var stepEl = $("bpeStep");
    var foot = $("bpeFoot");
    if (!box) return;
    var step = 0;

    function row(label, parts, hl) {
      var wrap = document.createElement("div");
      wrap.className = "merge-row";
      var k = document.createElement("span");
      k.className = "merge-k";
      k.textContent = label;
      wrap.appendChild(k);
      parts.forEach(function (p, i) {
        var c = document.createElement("span");
        c.className = "chip" + (hl && i === hl ? " is-next" : "");
        c.textContent = p;
        wrap.appendChild(c);
      });
      return wrap;
    }

    function render() {
      box.innerHTML = "";
      for (var i = 0; i <= step; i++) {
        var hl = i > 0 ? 0 : -1;
        box.appendChild(row("第 " + i + " 步", BPE_STEPS[i].parts, i === step && i > 0 ? 0 : -1));
      }
      stepEl.textContent = step + " / " + (BPE_STEPS.length - 1);
      foot.textContent = BPE_STEPS[step].say;
      next.disabled = step >= BPE_STEPS.length - 1;
      next.textContent = next.disabled ? "合完了" : "下一步合并";
    }
    next.addEventListener("click", function () {
      if (step < BPE_STEPS.length - 1) step += 1;
      render();
    });
    reset.addEventListener("click", function () {
      step = 0;
      render();
    });
    render();
  }

  /* ---------- Dataset ---------- */
  var DL_TEXT = "君不见黄河之水天上来".split("");

  function initDl() {
    var lEl = $("dlL");
    var sEl = $("dlS");
    var lo = $("dlLo");
    var so = $("dlSo");
    var wins = $("dlWins");
    var meta = $("dlMeta");
    var batch = $("dlBatch");
    if (!lEl) return;

    function chunks(L, S) {
      var n = DL_TEXT.length;
      var out = [];
      for (var i = 0; i + L < n; i += S) {
        out.push({
          i: i,
          inp: DL_TEXT.slice(i, i + L),
          tgt: DL_TEXT.slice(i + 1, i + L + 1)
        });
      }
      return out;
    }

    function render() {
      var L = parseInt(lEl.value, 10);
      var S = parseInt(sEl.value, 10);
      if (S > L) {
        S = L;
        sEl.value = String(S);
      }
      lo.textContent = String(L);
      so.textContent = String(S);
      var cs = chunks(L, S);
      wins.innerHTML = "";
      cs.forEach(function (c, k) {
        var row = document.createElement("div");
        row.className = "win-bar";
        var lab = document.createElement("span");
        lab.className = "k";
        lab.textContent = "样本 " + k;
        var track = document.createElement("div");
        track.className = "win-track";
        DL_TEXT.forEach(function (ch, idx) {
          var sp = document.createElement("span");
          sp.textContent = ch;
          if (idx >= c.i && idx < c.i + L) sp.className = "in";
          if (idx === c.i + L) sp.className = "tgt";
          track.appendChild(sp);
        });
        row.appendChild(lab);
        row.appendChild(track);
        wins.appendChild(row);
      });
      meta.textContent =
        "切出 " +
        cs.length +
        " 条。" +
        (S < L ? "窗口重叠，同一段话被反复看见。" : "stride = 窗口长，窗口不重叠。") +
        " 朱砂格是这条样本要猜的下一个字。";

      batch.innerHTML = "";
      var take = cs.slice(0, Math.min(2, cs.length));
      take.forEach(function (c, k) {
        var col = document.createElement("div");
        col.className = "col";
        col.innerHTML =
          '<span class="k">batch[' +
          k +
          "]</span>" +
          "input　" +
          c.inp.join("") +
          "<br>target　" +
          c.tgt.join("");
        batch.appendChild(col);
      });
      if (take.length) {
        var note = document.createElement("p");
        note.className = "tok-meta";
        note.style.gridColumn = "1 / -1";
        note.textContent = "DataLoader(batch_size=2) 一次把上面两页订成一摞递给模型。";
        batch.appendChild(note);
      }
    }
    lEl.addEventListener("input", render);
    sEl.addEventListener("input", render);
    render();
  }

  /* ---------- 注意力 QKV ---------- */
  var ATTN_TOKS = ["岸", "边", "有", "银", "行"];
  /* 行=query, 列=key。教学用分数 */
  var ATTN_RAW = [
    [3.0, 1.2, 0.4, 0.3, 0.2],
    [2.2, 2.8, 0.6, 0.3, 0.3],
    [0.5, 0.8, 2.4, 0.6, 0.5],
    [0.3, 0.3, 0.5, 2.6, 2.2],
    [0.4, 0.5, 0.6, 2.8, 2.4]
  ];

  function softmax(arr) {
    var m = Math.max.apply(null, arr);
    var ex = arr.map(function (v) {
      return Math.exp(v - m);
    });
    var s = ex.reduce(function (a, b) {
      return a + b;
    }, 0);
    return ex.map(function (v) {
      return v / s;
    });
  }

  function initAttn() {
    var tokBox = $("attnToks");
    var bars = $("attnBars");
    var say = $("attnSay");
    var cards = $("qkvCards");
    if (!tokBox) return;
    var q = 4;
    var role = "q";

    function roleText() {
      if (role === "q")
        return "现在「" + ATTN_TOKS[q] + "」在提问。下面是它分给每个人的注意力。";
      if (role === "k")
        return "名牌那一列：每个人都挂着自己的 K。提问者拿 Q 来对名牌。";
      return "口袋里的 V 才是被拿走的内容。权重大，拿走的就多。";
    }

    function render() {
      tokBox.innerHTML = "";
      ATTN_TOKS.forEach(function (t, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = t;
        if (i === q) b.classList.add("is-q");
        else if (i <= q) b.classList.add("is-see");
        else b.classList.add("is-hid");
        b.addEventListener("click", function () {
          q = i;
          render();
        });
        tokBox.appendChild(b);
      });

      var raw = ATTN_RAW[q].slice();
      for (var i = q + 1; i < raw.length; i++) raw[i] = -99;
      var w = softmax(raw);
      bars.innerHTML = "";
      ATTN_TOKS.forEach(function (t, i) {
        var hid = i > q;
        var row = document.createElement("div");
        row.className = "bar-row" + (i === q ? " is-true" : "");
        var pct = hid ? 0 : w[i] * 100;
        row.innerHTML =
          '<span class="lab">' +
          t +
          "</span>" +
          '<span class="bar-track"><span class="bar-fill" style="width:' +
          pct.toFixed(1) +
          '%"></span></span>' +
          '<span class="mono">' +
          (hid ? "掩" : w[i].toFixed(2)) +
          "</span>";
        bars.appendChild(row);
      });
      say.textContent = roleText() + (q < 4 ? " 右边虚线字是未来，因果掩码不让看。" : "");
    }

    Array.prototype.forEach.call(cards.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () {
        role = b.getAttribute("data-role");
        Array.prototype.forEach.call(cards.querySelectorAll("button"), function (x) {
          x.classList.toggle("is-on", x === b);
        });
        render();
      });
    });
    render();
  }

  /* ---------- 两个「我」 ---------- */
  function initWo() {
    var aBox = $("woA");
    var bBox = $("woB");
    var aMeta = $("woAmeta");
    var bMeta = $("woBmeta");
    var run = $("woRun");
    var reset = $("woReset");
    if (!aBox) return;
    var on = false;
    var A = ["我", "是", ""];
    var B = ["我", "是", "莎士比亚"];

    function chips(box, toks, seen) {
      box.innerHTML = "";
      toks.forEach(function (t, i) {
        var el = document.createElement("span");
        el.className = "chip" + (i === 0 && seen ? " is-next" : "");
        el.textContent = t;
        box.appendChild(el);
      });
    }

    function render() {
      chips(aBox, A, on);
      chips(bBox, B, on);
      if (!on) {
        aMeta.textContent = "「我」的嵌入 = 编号查表 + 位置 0。两句完全一样。";
        bMeta.textContent = "「我」的嵌入同样是那一串数。";
        run.textContent = "看一眼后面";
      } else {
        aMeta.textContent = "「我」把票投给了「小明」。表示被拉向说话人。";
        bMeta.textContent = "「我」把票投给了「莎士比亚」。同一起点，不同终点。";
        run.textContent = "已经看过";
      }
      run.disabled = on;
    }
    run.addEventListener("click", function () {
      on = true;
      render();
    });
    reset.addEventListener("click", function () {
      on = false;
      render();
    });
    render();
  }

  /* ---------- 因果掩码 ---------- */
  function initMask() {
    var grid = $("maskGrid");
    var say = $("maskSay");
    var onBtn = $("maskOn");
    var offBtn = $("maskOff");
    if (!grid) return;
    var toks = ["君", "不", "见", "黄", "河"];
    var q = 3;
    var masked = true;

    function render() {
      grid.innerHTML = "";
      var head = document.createElement("div");
      head.className = "mask-row";
      head.appendChild(document.createElement("span")).className = "lab";
      toks.forEach(function (t) {
        var s = document.createElement("span");
        s.className = "lab";
        s.textContent = t;
        head.appendChild(s);
      });
      head.firstChild.textContent = "Q\\K";
      grid.appendChild(head);

      toks.forEach(function (t, r) {
        var row = document.createElement("div");
        row.className = "mask-row";
        var lab = document.createElement("span");
        lab.className = "lab";
        lab.textContent = t;
        row.appendChild(lab);
        toks.forEach(function (_, c) {
          var s = document.createElement("span");
          var hide = masked && c > r;
          s.textContent = hide ? "×" : "·";
          s.className = hide ? "hide" : "see";
          if (r === q && !hide) s.classList.add("focus");
          if (r === q && hide) s.classList.add("focus");
          row.appendChild(s);
        });
        row.style.cursor = "pointer";
        row.addEventListener("click", function () {
          q = r;
          render();
        });
        grid.appendChild(row);
      });

      onBtn.className = masked ? "btn btn-sm" : "btn btn-ghost btn-sm";
      offBtn.className = masked ? "btn btn-ghost btn-sm" : "btn btn-sm";
      if (masked) {
        say.textContent =
          "「" +
          toks[q] +
          "」提问时，只能看见它自己和左边。" +
          (q < 4 ? "右边斜纹是还没写出来的字。" : "最后一个位置能看见全句。");
      } else {
        say.textContent =
          "掩码关了。「" + toks[q] + "」也能看见未来。训练若这样，等于考试带着答案。";
      }
    }
    onBtn.addEventListener("click", function () {
      masked = true;
      render();
    });
    offBtn.addEventListener("click", function () {
      masked = false;
      render();
    });
    render();
  }

  /* ---------- FFN ---------- */
  function initFfn() {
    var seg = $("ffnSeg");
    var before = $("ffnBefore");
    var after = $("ffnAfter");
    var run = $("ffnRun");
    var reset = $("ffnReset");
    if (!seg) return;
    var ex = 0;
    var done = false;
    var copy = [
      {
        before: "注意力让「行」看见了「岸」和「银」。还停在「既像河岸、又像机构」的含混处。",
        after: "FFN 把它推向「河岸边的那家店」。听完再想：岸边 → 河岸义。"
      },
      {
        before: "注意力让「行」看见了「钱」和「存」。上下文已经偏向机构。",
        after: "FFN 把它推向「金融机构」。同一套升维–GELU–压回，加工的是不同的聚合结果。"
      }
    ];

    function render() {
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b, i) {
        b.classList.toggle("is-on", i === ex);
      });
      before.textContent = copy[ex].before;
      after.textContent = copy[ex].after;
      after.style.display = done ? "" : "none";
      run.disabled = done;
      run.textContent = done ? "加工过了" : "加工一次";
    }
    Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b, i) {
      b.addEventListener("click", function () {
        ex = i;
        done = false;
        render();
      });
    });
    run.addEventListener("click", function () {
      done = true;
      render();
    });
    reset.addEventListener("click", function () {
      done = false;
      render();
    });
    render();
  }

  /* ---------- 训练循环 ---------- */
  function initLoop() {
    var cards = $("loopCards");
    var code = $("loopCode");
    var go = $("loopGo");
    var reset = $("loopReset");
    var lossEl = $("loopLoss");
    var nEl = $("loopN");
    var say = $("loopSay");
    var k1 = $("knob1");
    var k2 = $("knob2");
    if (!go) return;

    var phase = -1;
    var steps = 0;
    var loss = 3.21;
    var notes = [
      "前向：input 进 GPTModel.forward，得到每个位置的 logits。",
      "损失：cross_entropy(logits 拉平, target 拉平)。还是第一章的 −log。",
      "backward：从损失往回传，每个可训练数字得到一个梯度。",
      "更新：AdamW 按梯度拧一小步。清掉的梯度不会带到下一批。"
    ];

    function paint() {
      var btns = cards.querySelectorAll("button");
      Array.prototype.forEach.call(btns, function (b, i) {
        b.classList.toggle("is-on", i === phase);
      });
      var lis = code.querySelectorAll("li");
      Array.prototype.forEach.call(lis, function (li, i) {
        li.classList.toggle("is-on", i === phase);
      });
      lossEl.textContent = loss.toFixed(2);
      nEl.textContent = String(steps);
      if (phase < 0) say.textContent = "还没走。点「跑一步」，从清梯度开始。";
      else say.textContent = notes[phase];
      if (k1) k1.style.left = 18 + steps * 6 + "%";
      if (k2) k2.style.left = 62 - steps * 4 + "%";
    }

    go.addEventListener("click", function () {
      phase += 1;
      if (phase > 3) {
        phase = 0;
      }
      if (phase === 3) {
        steps += 1;
        loss = Math.max(0.35, loss * 0.86);
      }
      paint();
    });
    reset.addEventListener("click", function () {
      phase = -1;
      steps = 0;
      loss = 3.21;
      paint();
    });
    paint();
  }

  /* ---------- 预训练权重 ---------- */
  var SIZES = [
    { name: "small", params: "124M", emb: 768, layers: 12, heads: 12 },
    { name: "medium", params: "355M", emb: 1024, layers: 24, heads: 16 },
    { name: "large", params: "774M", emb: 1280, layers: 36, heads: 20 },
    { name: "xl", params: "1558M", emb: 1600, layers: 48, heads: 25 }
  ];

  function initCkpt() {
    var box = $("ckptSizes");
    var body = $("ckptBody");
    var say = $("ckptSay");
    if (!box) return;
    var cur = 0;

    function show(i) {
      cur = i;
      var m = SIZES[i];
      Array.prototype.forEach.call(box.querySelectorAll("button"), function (b, j) {
        b.classList.toggle("is-on", j === i);
      });
      body.innerHTML =
        "<tr><td>参数量</td><td class='mono'>" +
        m.params +
        "</td></tr>" +
        "<tr><td>嵌入维度</td><td class='mono'>" +
        m.emb +
        "</td></tr>" +
        "<tr><td>层数 n_layers</td><td class='mono'>" +
        m.layers +
        "</td></tr>" +
        "<tr><td>头数 n_heads</td><td class='mono'>" +
        m.heads +
        "</td></tr>" +
        "<tr><td>词表 / 上下文</td><td class='mono'>50257 / 1024</td></tr>";
      say.textContent =
        "gpt2-" +
        m.name +
        "：房子还是 Decoder-Only，只是积木叠得更高、每层更宽。加载的是同一套键名，填上不同大小的数字。";
    }

    SIZES.forEach(function (m, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = "<b>gpt2-" + m.name + "</b><small>" + m.params + "</small>";
      if (i === 0) b.className = "is-on";
      b.addEventListener("click", function () {
        show(i);
      });
      box.appendChild(b);
    });
    show(0);
  }

  initChrome();
  initTok();
  initBpe();
  initDl();
  initAttn();
  initWo();
  initMask();
  initFfn();
  initLoop();
  initCkpt();
})();

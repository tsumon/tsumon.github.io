/* 教材讲解：滚动进度、目录已读标记。章末自测见 quiz.js。 */
(function () {
  "use strict";

  var KEY = "jiaocai-guide-progress";

  var CHAPTERS = [
    { id: "ch01", file: "ch01.html", no: "1", title: "LLM 简介", page: "17" },
    { id: "ch02", file: "ch02.html", no: "2", title: "GPT-2", page: "21" },
    { id: "ch03", file: "ch03.html", no: "3", title: "强化学习简介", page: "47" },
    { id: "ch04", file: "ch04.html", no: "4", title: "策略梯度法", page: "61" },
    { id: "ch05", file: "ch05.html", no: "5", title: "近端策略优化（PPO）", page: "91" },
    { id: "ch06", file: "ch06.html", no: "6", title: "PPO 实战", page: "99" },
    { id: "ch07", file: "ch07.html", no: "7", title: "PPO 背后的数学", page: "105" },
    { id: "ch08", file: "ch08.html", no: "8", title: "组相对策略优化（GRPO）", page: "119" },
    { id: "ch09", file: "ch09.html", no: "9", title: "大语言模型训练概述", page: "127" },
    { id: "ch10", file: "ch10.html", no: "10", title: "使用 DPO 微调大语言模型", page: "133" },
    { id: "ch11", file: "ch11.html", no: "11", title: "使用 PPO 微调大语言模型", page: "159" },
    { id: "ch12", file: "ch12.html", no: "12", title: "使用 GRPO 微调大语言模型", page: "181" },
    { id: "ch13", file: "ch13.html", no: "13", title: "Vision Transformer", page: "219" },
    { id: "ch14", file: "ch14.html", no: "14", title: "CLIP", page: "233" },
    { id: "ch15", file: "ch15.html", no: "15", title: "ClipCap（图生文）", page: "251" },
    { id: "ch16", file: "ch16.html", no: "16", title: "扩散模型", page: "265" },
    { id: "ch17", file: "ch17.html", no: "17", title: "扩散模型背后的数学理论", page: "297" },
    { id: "ch18", file: "ch18.html", no: "18", title: "条件扩散模型", page: "311" },
    { id: "ch19", file: "ch19.html", no: "19", title: "DALL-E2（文生图）", page: "337" },
    { id: "ch20", file: "ch20.html", no: "20", title: "总结", page: "379" }
  ];

  function $(id) {
    return document.getElementById(id);
  }

  function loadAll() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function saveAll(obj) {
    try {
      localStorage.setItem(KEY, JSON.stringify(obj));
    } catch (e) {
      /* ignore quota / private mode */
    }
  }

  function mark(ch, pct) {
    if (!ch) return;
    var all = loadAll();
    var prev = all[ch] || { pct: 0 };
    all[ch] = {
      t: Date.now(),
      pct: Math.max(prev.pct || 0, Math.min(1, Math.max(0, pct)))
    };
    saveAll(all);
  }

  function initChrome() {
    var bar = $("progressBar");
    var links = Array.prototype.slice.call(document.querySelectorAll(".rail a"));
    var ids = links.map(function (a) {
      var href = a.getAttribute("href") || "";
      return href.charAt(0) === "#" ? href.slice(1) : "";
    }).filter(Boolean);
    var ch = document.body.getAttribute("data-ch");
    var lastPct = 0;

    function onScroll() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var t = max > 0 ? window.scrollY / max : 0;
      t = Math.min(1, Math.max(0, t));
      if (bar) bar.style.width = t * 100 + "%";
      if (ch && t - lastPct > 0.04) {
        lastPct = t;
        mark(ch, t);
      }
      if (!ids.length) return;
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
    if (ch) mark(ch, Math.max(0.02, lastPct));
  }

  function paintIndex() {
    var all = loadAll();
    var states = document.querySelectorAll(".toc-list a.live .ch-state");
    var nRead = 0;
    Array.prototype.forEach.call(states, function (el) {
      var a = el.parentNode;
      var href = a.getAttribute("href") || "";
      var id = href.replace(".html", "");
      var rec = all[id];
      if (!rec) {
        el.textContent = "可学";
        el.classList.remove("is-mid", "is-done");
        return;
      }
      var pct = rec.pct || 0;
      if (pct >= 0.85) {
        el.textContent = "读过";
        el.classList.add("is-done");
        el.classList.remove("is-mid");
        nRead += 1;
      } else {
        el.textContent = "读到 " + Math.round(pct * 100) + "%";
        el.classList.add("is-mid");
        el.classList.remove("is-done");
        nRead += 0.5;
      }
    });
    var note = document.getElementById("coverProgress");
    var opened = Object.keys(all).length;
    if (note) {
      if (opened === 0) {
        note.textContent = "进度记在这台浏览器里。滚动即算读过。章末可自测，不锁关。";
      } else {
        note.textContent =
          "这台浏览器打开过 " + opened + " 章。滚动越深，目录上的「读到」越高。章末自测另记分数，不锁关。";
      }
    }
    var cont = document.getElementById("continueRead");
    if (cont) {
      var best = null;
      CHAPTERS.forEach(function (c) {
        var rec = all[c.id];
        if (!rec) return;
        if (!best || rec.t > best.t) best = { t: rec.t, c: c, pct: rec.pct || 0 };
      });
      if (best) {
        cont.hidden = false;
        cont.href = best.c.file;
        cont.textContent =
          "继续阅读 第" + best.c.no + "章 · " + best.c.title;
      }
    }
  }

  window.Guide = {
    $: $,
    CHAPTERS: CHAPTERS,
    mark: mark,
    loadAll: loadAll
  };

  if (document.body.classList.contains("page-ch")) initChrome();
  if (document.body.classList.contains("page-index")) paintIndex();
})();

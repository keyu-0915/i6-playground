/* 月下签筒 —— 五只答案转盘 + 24 支今日签 + 签册 + 今晚借一句诗 */
(function () {
  "use strict";

  var PP = window.PP, DATA = window.ORACLE_DATA;
  if (!PP || !DATA) return;

  var $ = PP.$, $$ = PP.$$, clamp = PP.clamp;
  var CATS = DATA.wheel, SLIPS = DATA.slips;
  var TAU = Math.PI * 2;
  var DEBUG = new URLSearchParams(location.search).get("debug") === "1";
  var STORE_KEY = "pp_oracle_v1";
  var FONT = getComputedStyle(document.body).fontFamily || "sans-serif";
  var PALETTE = [
    "#a64d38", "#b27432", "#847d3a", "#4d8063", "#3b7a86", "#42649e",
    "#6555a3", "#8a4c8e", "#a24d6b", "#b55d43", "#8c6c4b", "#58735a"
  ];
  var QUOTE_APIS = [
    "https://v1.jinrishici.com/tianqi/yueliang.json",
    "https://v1.jinrishici.com/tianqi/xingxing.json",
    "https://v1.jinrishici.com/tianqi/xiefeng.json",
    "https://v1.jinrishici.com/tianqi/xieyun.json",
    "https://v1.jinrishici.com/shanshui/jianghe.json"
  ];
  var QUOTE_KEY = "pp_oracle_quote_v1";
  var QUOTE_FALLBACK = [
    { content: "松风吹解带，山月照弹琴。", author: "王维", origin: "酬张少府" },
    { content: "明月松间照，清泉石上流。", author: "王维", origin: "山居秋暝" },
    { content: "何当共剪西窗烛，却话巴山夜雨时。", author: "李商隐", origin: "夜雨寄北" },
    { content: "明月别枝惊鹊，清风半夜鸣蝉。", author: "辛弃疾", origin: "西江月·夜行黄沙道中" },
    { content: "晚来天欲雪，能饮一杯无？", author: "白居易", origin: "问刘十九" },
    { content: "行到水穷处，坐看云起时。", author: "王维", origin: "终南别业" },
    { content: "但愿人长久，千里共婵娟。", author: "苏轼", origin: "水调歌头" }
  ];
  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  var ui = {
    sky: $("#oracleSky"),
    tabs: $("#catTabs"),
    wheelCanvas: $("#wheelCanvas"),
    spinBtn: $("#spinBtn"),
    spinLabel: $("#spinLabel"),
    wheelHint: $("#wheelHint"),
    resultEmpty: $("#resultEmpty"),
    resultBody: $("#resultBody"),
    resultCat: $("#resultCat"),
    resultTitle: $("#resultTitle"),
    resultLine: $("#resultLine"),
    resultTags: $("#resultTags"),
    resultNote: $("#resultNote"),
    resultLink: $("#resultLink"),
    resultLinkText: $("#resultLinkText"),
    resultMeta: $("#resultMeta"),
    lotCard: $("#lotCard"),
    lotTagline: $("#lotTagline"),
    shakeBtn: $("#shakeBtn"),
    lotBadge: $("#lotBadge"),
    recentList: $("#recentList"),
    slipModal: $("#slipModal"),
    slipPaper: $("#slipPaper"),
    slipClose: $("#slipClose"),
    slipRank: $("#slipRank"),
    slipNo: $("#slipNo"),
    slipTitle: $("#slipTitle"),
    slipVerse: $("#slipVerse"),
    slipRead: $("#slipRead"),
    slipYi: $("#slipYi"),
    slipJi: $("#slipJi"),
    slipTodo: $("#slipTodo"),
    slipDate: $("#slipDate"),
    keptNote: $("#keptNote"),
    redrawLotBtn: $("#redrawLotBtn"),
    slipDoneBtn: $("#slipDoneBtn"),
    quoteBox: $("#quoteBox"),
    quoteText: $("#quoteText"),
    quoteCite: $("#quoteCite"),
    quoteBtn: $("#quoteBtn"),
    bookModal: $("#bookModal"),
    bookBtn: $("#lotBookBtn"),
    bookClose: $("#bookClose"),
    bookGrid: $("#bookGrid"),
    bookEmpty: $("#bookEmpty"),
    bookSummary: $("#bookSummary"),
    bookCount: $("#bookCount"),
    soundBtn: $("#soundBtn"),
    soundLabel: $("#soundLabel")
  };

  var bySlip = {}, catById = {};
  SLIPS.forEach(function (s) { bySlip[s.id] = s; });
  CATS.forEach(function (c) { catById[c.id] = c; });

  var state = {
    catIndex: 0,
    rot: -(Math.PI / 12),
    spin: null,
    result: null,
    currentSlipId: null,
    lotBusy: false,
    slipFromBook: false,
    returnFocus: null,
    quote: null,
    quoteBusy: false,
    quoteDay: "",
    quoteIndex: -1,
    quoteApiIndex: -1
  };

  var store = { history: [], collected: [], daily: null };

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o.history)) {
        store.history = o.history.filter(function (h) {
          return h && catById[h.cat] && typeof h.idx === "number" && h.idx >= 0 && h.idx < 12;
        }).slice(0, 8);
      }
      if (Array.isArray(o.collected)) {
        store.collected = o.collected.filter(function (id) { return !!bySlip[id]; });
      }
      if (o.daily && typeof o.daily === "object" && bySlip[o.daily.slipId]) {
        store.daily = { date: String(o.daily.date || ""), slipId: o.daily.slipId };
      }
    } catch (e) {}
  }

  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
  }

  function dateKey(d) {
    return PP.fmtYMD(d || new Date(), "-");
  }

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* ---------------- audio ---------------- */

  var soundEnabled = true, soundUnsupported = false;
  var ac = null, master = null;

  function ensureAudio() {
    if (soundUnsupported) return null;
    if (ac) {
      if (ac.state === "suspended" && soundEnabled) {
        try { ac.resume().catch(function () {}); } catch (e) {}
      }
      return ac;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error("no audio context");
      ac = new AC();
      master = ac.createGain();
      master.gain.value = soundEnabled ? 0.56 : 0;
      var comp = ac.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      master.connect(comp);
      comp.connect(ac.destination);
      if (ac.state === "suspended") {
        try { ac.resume().catch(function () {}); } catch (e) {}
      }
      return ac;
    } catch (e) {
      soundUnsupported = true;
      syncSoundUI();
      return null;
    }
  }

  function tone(freq, dur, opt) {
    if (!ac || !soundEnabled) return;
    opt = opt || {};
    var t0 = ac.currentTime + (opt.delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = opt.type || "sine";
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + dur);
    var vol = Math.max(0.0002, opt.gain || 0.05);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.04);
  }

  function playTick(progress, strong) {
    if (!ac || !soundEnabled) return;
    var f = 1220 + progress * 240 + (strong ? 180 : 0);
    tone(f, strong ? 0.05 : 0.026, { type: "triangle", gain: strong ? 0.03 : 0.015, to: f * 0.84 });
  }
  function playClick() { tone(520, 0.055, { type: "triangle", gain: 0.03, to: 620 }); }
  function playRattle() {
    if (!soundEnabled) return;
    for (var i = 0; i < 8; i++) {
      var f = 360 + Math.random() * 520;
      tone(f, 0.05, { type: "triangle", gain: 0.034 + Math.random() * 0.018, delay: i * 0.095 + Math.random() * 0.025, to: f * 0.74 });
      tone(f * 1.6, 0.03, { type: "sine", gain: 0.012, delay: i * 0.095 + 0.012 });
    }
  }
  function playReveal() {
    if (!soundEnabled) return;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], 0.55, { type: "triangle", gain: 0.039, delay: i * 0.06 });
      tone(notes[i] * 2, 0.28, { type: "sine", gain: 0.015, delay: i * 0.06 });
    }
  }
  function playPageChime() {
    if (!soundEnabled) return;
    tone(659.25, 0.38, { type: "sine", gain: 0.032 });
    tone(987.77, 0.48, { type: "sine", gain: 0.022, delay: 0.055 });
  }

  function syncSoundUI() {
    if (soundUnsupported) {
      ui.soundBtn.disabled = true;
      ui.soundBtn.setAttribute("aria-pressed", "false");
      ui.soundBtn.setAttribute("aria-label", "此浏览器不支持网页声音");
      ui.soundLabel.textContent = "无声音";
      return;
    }
    ui.soundBtn.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
    ui.soundBtn.setAttribute("aria-label", soundEnabled ? "关闭声音" : "开启声音");
    ui.soundLabel.textContent = soundEnabled ? "声音 开" : "声音 关";
  }

  function toggleSound() {
    if (soundUnsupported) return;
    soundEnabled = !soundEnabled;
    if (soundEnabled) ensureAudio();
    if (ac && master) {
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setTargetAtTime(soundEnabled ? 0.56 : 0, ac.currentTime, 0.05);
      if (soundEnabled && ac.state === "suspended") {
        try { ac.resume().catch(function () {}); } catch (e) {}
      }
    }
    syncSoundUI();
  }

  /* ---------------- sky ---------------- */

  var sky = { canvas: ui.sky, ctx: null, w: 0, h: 0, stars: [], motes: [] };

  function initSky() {
    var g = PP.fitCanvas(sky.canvas, 1.25);
    sky.ctx = g.ctx;
    sky.w = g.w;
    sky.h = g.h;
    var rnd = PP.rng(20261218);
    sky.stars = [];
    var n = Math.round(clamp((g.w * g.h) / 18000, 60, 150));
    for (var i = 0; i < n; i++) {
      sky.stars.push({
        x: rnd() * g.w, y: rnd() * g.h, r: 0.45 + rnd() * 1.5,
        a: 0.16 + rnd() * 0.5, tw: 0.22 + rnd() * 0.7, ph: rnd() * 6.28,
        warm: rnd() < 0.45
      });
    }
    sky.motes = [];
    for (var m = 0; m < 18; m++) {
      sky.motes.push({
        x: rnd(), y: rnd(), r: 1.2 + rnd() * 2.4, speed: 0.008 + rnd() * 0.017,
        amp: 0.008 + rnd() * 0.028, sw: 0.18 + rnd() * 0.42, ph: rnd() * 6.28,
        a: 0.18 + rnd() * 0.5, tw: 0.3 + rnd() * 0.8
      });
    }
  }

  function drawSky(t) {
    var c = sky.ctx;
    if (!c) return;
    var W = sky.w, H = sky.h;
    var light = PP.isLight();
    var bg = c.createLinearGradient(0, 0, W, H);
    if (light) {
      bg.addColorStop(0, "#fbf3e6");
      bg.addColorStop(0.45, "#f6ecdc");
      bg.addColorStop(1, "#efe2cf");
    } else {
      bg.addColorStop(0, "#0f0b14");
      bg.addColorStop(0.45, "#0c0910");
      bg.addColorStop(1, "#070609");
    }
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);

    c.save();
    c.globalCompositeOperation = light ? "source-over" : "lighter";
    var warm = c.createRadialGradient(W * 0.86, H * 0.04, 0, W * 0.86, H * 0.04, H * 1.1);
    warm.addColorStop(0, light ? "rgba(255,190,120,.36)" : "rgba(255,172,94,.23)");
    warm.addColorStop(0.46, light ? "rgba(240,160,95,.12)" : "rgba(230,132,75,.075)");
    warm.addColorStop(1, light ? "rgba(240,160,95,0)" : "rgba(230,132,75,0)");
    c.fillStyle = warm;
    c.fillRect(0, 0, W, H);
    var cool = c.createRadialGradient(W * 0.04, H * 0.92, 0, W * 0.04, H * 0.92, H * 0.92);
    cool.addColorStop(0, light ? "rgba(150,145,200,.22)" : "rgba(86,77,150,.17)");
    cool.addColorStop(0.55, light ? "rgba(150,145,200,.06)" : "rgba(74,65,127,.045)");
    cool.addColorStop(1, light ? "rgba(150,145,200,0)" : "rgba(74,65,127,0)");
    c.fillStyle = cool;
    c.fillRect(0, 0, W, H);
    c.restore();

    for (var i = 0; i < sky.stars.length; i++) {
      var s = sky.stars[i];
      var a = s.a * (0.64 + 0.36 * Math.sin(t * s.tw + s.ph));
      c.fillStyle = light
        ? (s.warm ? "rgba(160,125,80," + (a * 0.45).toFixed(3) + ")" : "rgba(100,100,150," + (a * 0.4).toFixed(3) + ")")
        : (s.warm ? "rgba(255,225,190," + a.toFixed(3) + ")" : "rgba(205,209,255," + a.toFixed(3) + ")");
      c.beginPath();
      c.arc(s.x, s.y, s.r, 0, TAU);
      c.fill();
    }
    c.save();
    c.globalCompositeOperation = light ? "source-over" : "lighter";
    for (var m = 0; m < sky.motes.length; m++) {
      var mo = sky.motes[m];
      var mx = mo.x * W + Math.sin(t * mo.sw + mo.ph) * W * mo.amp;
      var my = (((mo.y * H - t * mo.speed * H) % H) + H) % H;
      var ma = mo.a * (0.5 + 0.5 * Math.sin(t * mo.tw + mo.ph));
      c.fillStyle = light
        ? "rgba(210,150,80," + (ma * 0.12).toFixed(3) + ")"
        : "rgba(255,190,110," + (ma * 0.1).toFixed(3) + ")";
      c.beginPath();
      c.arc(mx, my, mo.r * 3.4, 0, TAU);
      c.fill();
      c.fillStyle = light
        ? "rgba(190,135,65," + (ma * 0.55).toFixed(3) + ")"
        : "rgba(255,220,160," + (ma * 0.72).toFixed(3) + ")";
      c.beginPath();
      c.arc(mx, my, mo.r, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  function skyLoop(now) {
    drawSky(now / 1000);
    requestAnimationFrame(skyLoop);
  }

  /* ---------------- wheel ---------------- */

  function currentCat() { return CATS[state.catIndex]; }
  function currentSeg() { return TAU / currentCat().options.length; }
  function mod(v, m) { return ((v % m) + m) % m; }

  function drawWheel() {
    var g = PP.fitCanvas(ui.wheelCanvas, 2);
    var c = g.ctx, w = g.w, h = g.h;
    var light = PP.isLight();
    var cx = w / 2, cy = h / 2, side = Math.min(w, h);
    var R = side * 0.5 - side * 0.036;
    var cat = currentCat(), opts = cat.options, n = opts.length, seg = TAU / n, rot = state.rot;
    c.clearRect(0, 0, w, h);

    // soft outer halo + rim ticks
    c.save();
    c.shadowColor = light ? "rgba(120,85,45,.22)" : "rgba(255,176,96,.3)";
    c.shadowBlur = side * 0.055;
    c.beginPath();
    c.arc(cx, cy, R + side * 0.005, 0, TAU);
    c.fillStyle = light ? "#f1e3cd" : "#130c10";
    c.fill();
    c.restore();

    c.save();
    for (var k = 0; k < 72; k++) {
      var ta = (k / 72) * TAU - Math.PI / 2;
      var major = k % 6 === 0;
      var r0 = R + side * 0.012;
      var r1 = R + side * (major ? 0.026 : 0.019);
      c.strokeStyle = light
        ? (major ? "rgba(126,82,38,.62)" : "rgba(126,82,38,.28)")
        : (major ? "rgba(255,219,162,.58)" : "rgba(255,217,159,.23)");
      c.lineWidth = major ? Math.max(1.3, side * 0.004) : Math.max(1, side * 0.0018);
      c.beginPath();
      c.moveTo(cx + Math.cos(ta) * r0, cy + Math.sin(ta) * r0);
      c.lineTo(cx + Math.cos(ta) * r1, cy + Math.sin(ta) * r1);
      c.stroke();
    }
    c.restore();

    // wedges
    for (var i = 0; i < n; i++) {
      var a0 = rot - Math.PI / 2 + i * seg;
      var a1 = a0 + seg;
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, R, a0, a1);
      c.closePath();
      c.fillStyle = PALETTE[i % PALETTE.length];
      c.fill();
      c.lineWidth = Math.max(1, R * 0.006);
      c.strokeStyle = light ? "rgba(70,45,28,.34)" : "rgba(26,15,18,.25)";
      c.stroke();
    }

    // depth shading and glassy top-left sheen
    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, TAU);
    c.clip();
    var rg = c.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    if (light) {
      rg.addColorStop(0, "rgba(90,60,30,.10)");
      rg.addColorStop(0.33, "rgba(90,60,30,0)");
      rg.addColorStop(0.84, "rgba(90,60,30,.04)");
      rg.addColorStop(1, "rgba(90,60,30,.26)");
    } else {
      rg.addColorStop(0, "rgba(9,6,10,.33)");
      rg.addColorStop(0.33, "rgba(9,6,10,0)");
      rg.addColorStop(0.84, "rgba(9,6,10,.07)");
      rg.addColorStop(1, "rgba(9,6,10,.43)");
    }
    c.fillStyle = rg;
    c.fillRect(cx - R, cy - R, R * 2, R * 2);
    var sh = c.createLinearGradient(cx - R, cy - R, cx + R * 0.25, cy + R * 0.2);
    sh.addColorStop(0, light ? "rgba(255,252,244,.34)" : "rgba(255,248,231,.2)");
    sh.addColorStop(0.45, light ? "rgba(255,252,244,.05)" : "rgba(255,248,231,.02)");
    sh.addColorStop(1, light ? "rgba(255,252,244,0)" : "rgba(255,248,231,0)");
    c.fillStyle = sh;
    c.fillRect(cx - R, cy - R, R * 2, R * 2);
    c.restore();

    // landed wedge highlight
    if (!state.spin && state.result && state.result.catIndex === state.catIndex) {
      var hi = state.result.optionIndex;
      var h0 = rot - Math.PI / 2 + hi * seg;
      var h1 = h0 + seg;
      c.save();
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, R, h0, h1);
      c.closePath();
      c.fillStyle = light ? "rgba(255,255,255,.24)" : "rgba(255,246,219,.16)";
      c.fill();
      c.strokeStyle = light ? "rgba(255,252,232,.98)" : "rgba(255,236,190,.92)";
      c.lineWidth = Math.max(2, R * 0.011);
      c.shadowColor = light ? "rgba(255,238,180,.8)" : "rgba(255,204,133,.6)";
      c.shadowBlur = R * 0.045;
      c.stroke();
      c.restore();
    }

    // upright labels
    var fs = Math.max(14, R * 0.095);
    c.save();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "600 " + fs.toFixed(1) + "px " + FONT;
    c.fillStyle = "rgba(255,246,232,.97)";
    c.shadowColor = light ? "rgba(50,30,15,.58)" : "rgba(0,0,0,.52)";
    c.shadowBlur = Math.max(3, fs * 0.24);
    for (var j = 0; j < n; j++) {
      var mid = rot - Math.PI / 2 + (j + 0.5) * seg;
      c.fillText(opts[j].name, cx + Math.cos(mid) * R * 0.655, cy + Math.sin(mid) * R * 0.655);
    }
    c.restore();

    // rim
    c.save();
    c.lineWidth = Math.max(2.2, R * 0.018);
    c.strokeStyle = light ? "rgba(122,80,40,.55)" : "rgba(255,224,172,.6)";
    c.beginPath();
    c.arc(cx, cy, R + 0.5, 0, TAU);
    c.stroke();
    c.lineWidth = Math.max(1, R * 0.006);
    c.strokeStyle = light ? "rgba(110,75,40,.45)" : "rgba(23,13,16,.55)";
    c.beginPath();
    c.arc(cx, cy, R - Math.max(1.5, R * 0.014), 0, TAU);
    c.stroke();
    c.fillStyle = light ? "#f5e8d2" : "#160e11";
    c.beginPath();
    c.arc(cx, cy, R * 0.252, 0, TAU);
    c.fill();
    c.lineWidth = Math.max(1, R * 0.01);
    c.strokeStyle = light ? "rgba(140,95,50,.55)" : "rgba(255,219,162,.4)";
    c.stroke();
    c.restore();

    // pointer
    c.save();
    var tipY = cy - R + R * 0.07;
    var baseY = cy - R - R * 0.05;
    var half = R * 0.057;
    c.beginPath();
    c.moveTo(cx, tipY);
    c.lineTo(cx - half, baseY);
    c.lineTo(cx + half, baseY);
    c.closePath();
    c.fillStyle = light ? "#b7752d" : "#ffe1a8";
    c.shadowColor = light ? "rgba(150,95,35,.45)" : "rgba(255,193,111,.8)";
    c.shadowBlur = R * 0.075;
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = light ? "rgba(90,55,25,.55)" : "rgba(85,47,24,.45)";
    c.lineWidth = Math.max(1, R * 0.007);
    c.stroke();
    c.restore();
  }

  function renderTabs() {
    var restoreFocus = ui.tabs.contains(document.activeElement);
    ui.tabs.innerHTML = "";
    CATS.forEach(function (cat, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "cat-tab" + (i === state.catIndex ? " is-active" : "");
      b.setAttribute("role", "tab");
      b.tabIndex = i === state.catIndex ? 0 : -1;
      b.setAttribute("aria-selected", i === state.catIndex ? "true" : "false");
      b.textContent = cat.tab;
      b.addEventListener("click", function () { selectCategory(i); });
      ui.tabs.appendChild(b);
      if (restoreFocus && i === state.catIndex) b.focus({ preventScroll:true });
    });
  }

  function selectCategory(i) {
    if (state.spin || i === state.catIndex || !CATS[i]) return;
    state.catIndex = i;
    state.result = null;
    state.rot = -(currentSeg() / 2);
    renderTabs();
    renderResult(false);
    drawWheel();
    ui.wheelHint.textContent = currentCat().prompt + " 点中间的「转」。";
    PP.feedback(ui.wheelHint);
    playClick();
  }

  function spinWheel() {
    if (state.spin) return;
    ensureAudio();
    playClick();
    var cat = currentCat(), n = cat.options.length, seg = TAU / n;
    var prev = state.result && state.result.catIndex === state.catIndex ? state.result.optionIndex : -1;
    var idx = Math.floor(Math.random() * n);
    if (idx === prev && n > 1) idx = (idx + 1 + Math.floor(Math.random() * (n - 1))) % n;
    var desired = -(idx + 0.5) * seg;
    var from = state.rot;
    var to = from + mod(desired - from, TAU) + (4 + Math.floor(Math.random() * 3)) * TAU;
    var dur = 3300 + Math.random() * 900;
    state.spin = { from: from, to: to, start: performance.now(), dur: dur, idx: idx, lastTick: -1, lastTickTime: 0, lastStrong: -1 };
    document.body.classList.add("is-spinning");
    ui.spinBtn.disabled = true;
    ui.spinBtn.setAttribute("aria-busy", "true");
    ui.spinLabel.textContent = "…";
    ui.wheelHint.textContent = "星尘正在替你挑……";
    ui.resultMeta.textContent = "星尘挑选中…";
    requestAnimationFrame(spinFrame);
  }

  function spinFrame(now) {
    var s = state.spin;
    if (!s) return;
    var t = clamp((now - s.start) / s.dur, 0, 1);
    var ease = 1 - Math.pow(1 - t, 4.3);
    state.rot = s.from + (s.to - s.from) * ease;
    drawWheel();

    var seg = currentSeg();
    var step = Math.floor(state.rot / seg);
    var strong = Math.floor(state.rot / (seg * 3));
    if (strong !== s.lastStrong) {
      s.lastStrong = strong;
      playTick(t, true);
    } else if (step !== s.lastTick && now - s.lastTickTime > 46) {
      s.lastTick = step;
      s.lastTickTime = now;
      playTick(t, false);
    }
    if (t < 1) requestAnimationFrame(spinFrame);
    else finishSpin();
  }

  function finishSpin() {
    var s = state.spin;
    if (!s) return;
    state.spin = null;
    state.rot = mod(s.to, TAU);
    state.result = { catIndex: state.catIndex, optionIndex: s.idx };
    document.body.classList.remove("is-spinning");
    ui.spinBtn.disabled = false;
    ui.spinBtn.removeAttribute("aria-busy");
    ui.spinLabel.textContent = "转";
    var cat = currentCat(), opt = cat.options[s.idx];
    ui.wheelHint.textContent = "停在了「" + opt.name + "」。不想听它的？那就再转一次。";
    pushHistory(cat.id, s.idx);
    renderResult(true);
    drawWheel();
    playReveal();
  }

  function renderResult(animate) {
    var r = state.result;
    if (!r || !CATS[r.catIndex] || !CATS[r.catIndex].options[r.optionIndex]) {
      ui.resultEmpty.hidden = false;
      ui.resultBody.hidden = true;
      ui.resultMeta.textContent = state.spin ? "星尘挑选中…" : "等待转动";
      return;
    }
    var cat = CATS[r.catIndex], opt = cat.options[r.optionIndex];
    ui.resultEmpty.hidden = true;
    ui.resultBody.hidden = false;
    ui.resultCat.textContent = cat.title + " · " + cat.kicker;
    ui.resultTitle.textContent = opt.name;
    ui.resultLine.textContent = opt.line;
    ui.resultMeta.textContent = cat.tab + " · 第 " + PP.pad2(r.optionIndex + 1) + " 格";
    ui.resultTags.innerHTML = "";
    (opt.tags || []).forEach(function (tag) {
      var sp = document.createElement("span");
      sp.className = "tag";
      sp.textContent = tag;
      ui.resultTags.appendChild(sp);
    });
    ui.resultNote.textContent = cat.note || "";
    ui.resultNote.hidden = !cat.note;
    if (opt.link) {
      ui.resultLink.href = opt.link.href;
      ui.resultLinkText.textContent = opt.link.label;
      ui.resultLink.hidden = false;
    } else {
      ui.resultLink.hidden = true;
      ui.resultLink.removeAttribute("href");
    }
    if (animate) {
      ui.resultBody.classList.remove("reveal");
      void ui.resultBody.offsetWidth;
      ui.resultBody.classList.add("reveal");
    }
  }

  function pushHistory(catId, idx) {
    store.history.unshift({ cat: catId, idx: idx, ts: Date.now() });
    if (store.history.length > 8) store.history.length = 8;
    saveStore();
    renderRecent();
  }

  function renderRecent() {
    ui.recentList.innerHTML = "";
    var shown = 0;
    store.history.forEach(function (h) {
      var cat = catById[h.cat];
      if (!cat || !cat.options[h.idx]) return;
      var opt = cat.options[h.idx];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "recent-chip";
      b.textContent = opt.name;
      b.title = cat.title + " · " + opt.name;
      b.addEventListener("click", function () {
        if (state.spin) return;
        restoreResult(h.cat, h.idx);
      });
      ui.recentList.appendChild(b);
      shown++;
    });
    if (!shown) {
      var sp = document.createElement("span");
      sp.className = "recent-empty";
      sp.textContent = "还没有答案落下";
      ui.recentList.appendChild(sp);
    }
  }

  function restoreResult(catId, idx) {
    var ci = CATS.findIndex(function (c) { return c.id === catId; });
    if (ci < 0) return;
    state.catIndex = ci;
    state.result = { catIndex: ci, optionIndex: idx };
    state.rot = mod(-(idx + 0.5) * currentSeg(), TAU);
    renderTabs();
    renderResult(true);
    drawWheel();
    ui.wheelHint.textContent = "又把「" + currentCat().options[idx].name + "」翻了回来。不满意的话，再转一次。";
    playPageChime();
  }

  /* ---------------- daily lots ---------------- */

  function todaysRecord() {
    var today = dateKey();
    if (store.daily && store.daily.date === today && bySlip[store.daily.slipId]) {
      return store.daily;
    }
    return null;
  }

  function slipForDate(key) {
    return SLIPS[hashStr("yue-xia-qian-tong:" + key) % SLIPS.length];
  }

  function collectSlip(id) {
    if (!bySlip[id]) return;
    if (store.collected.indexOf(id) === -1) {
      store.collected.push(id);
      saveStore();
    }
    syncBookUI();
  }

  function syncBookUI() {
    ui.bookCount.textContent = store.collected.length;
    ui.bookBtn.setAttribute("aria-label", "打开签册，已收 " + store.collected.length + " 支签");
  }

  function syncLotCard() {
    ui.slipDate.textContent = PP.fmtYMD(new Date(), ".");
    syncBookUI();
    if (state.lotBusy) {
      ui.lotBadge.hidden = true;
      ui.lotBadge.textContent = "";
      ui.shakeBtn.disabled = true;
      ui.shakeBtn.textContent = "摇签中…";
      ui.lotTagline.textContent = "星尘正落在签筒里……";
      return;
    }
    ui.shakeBtn.disabled = false;
    var rec = todaysRecord();
    if (rec) {
      var slip = bySlip[rec.slipId];
      ui.lotBadge.hidden = false;
      ui.lotBadge.textContent = "今日 · 第 " + PP.pad2(slip.id) + " 签 · " + slip.title;
      ui.shakeBtn.textContent = "查看今日签文";
      ui.lotTagline.textContent = "今日的签已经落在签筒里，点开再看一眼。";
    } else {
      ui.lotBadge.hidden = true;
      ui.lotBadge.textContent = "";
      ui.shakeBtn.textContent = "轻摇签筒";
      ui.lotTagline.textContent = "诚心不必太重，摇一支今晚的注脚。";
    }
  }

  function shakeLot() {
    if (state.lotBusy) return;
    ensureAudio();
    var rec = todaysRecord();
    if (rec) {
      openSlip(rec.slipId, false);
      return;
    }
    var slip = slipForDate(dateKey());
    store.daily = { date: dateKey(), slipId: slip.id };
    state.lotBusy = true;
    collectSlip(slip.id);
    saveStore();
    syncLotCard();
    ui.lotCard.classList.remove("drawing");
    ui.lotCard.setAttribute("aria-busy", "true");
    void ui.lotCard.offsetWidth;
    ui.lotCard.classList.add("drawing");
    playRattle();
    setTimeout(function () {
      ui.lotCard.classList.remove("drawing");
      ui.lotCard.removeAttribute("aria-busy");
      state.lotBusy = false;
      syncLotCard();
      openSlip(slip.id, false);
      playReveal();
    }, reduceMotion ? 120 : 930);
  }

  function setSlipText(slip) {
    ui.slipRank.textContent = slip.rank;
    ui.slipNo.textContent = "第 " + PP.pad2(slip.id) + " 签";
    ui.slipTitle.textContent = slip.title;
    ui.slipVerse.innerHTML = slip.verse.join("<br>");
    ui.slipRead.textContent = slip.read;
    ui.slipYi.textContent = slip.yi.join(" · ");
    ui.slipJi.textContent = slip.ji.join(" · ");
    ui.slipTodo.textContent = slip.todo;
    ui.slipDate.textContent = PP.fmtYMD(new Date(), ".");
    ui.keptNote.textContent = "已收进签册 · 现在有 " + store.collected.length + " 支签";
  }

  function replayPaper() {
    ui.slipPaper.style.animation = "none";
    void ui.slipPaper.offsetWidth;
    ui.slipPaper.style.animation = "";
  }

  function openSlip(id, fromBook) {
    var slip = bySlip[id];
    if (!slip) return;
    state.currentSlipId = id;
    state.slipFromBook = !!fromBook;
    if (!state.returnFocus) state.returnFocus = document.activeElement;
    collectSlip(id);
    setSlipText(slip);
    ensureQuote();
    replayPaper();
    ui.slipModal.hidden = false;
    try { ui.slipClose.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeSlip() {
    if (ui.slipModal.hidden) return;
    ui.slipModal.hidden = true;
    state.currentSlipId = null;
    var fromBook = state.slipFromBook;
    state.slipFromBook = false;
    if (fromBook) {
      openBook();
      return;
    }
    var back = state.returnFocus;
    state.returnFocus = null;
    if (back && typeof back.focus === "function" && document.body.contains(back)) {
      try { back.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function redrawLot() {
    if (!state.currentSlipId) return;
    ensureAudio();
    var oldId = state.currentSlipId;
    var pool = SLIPS.filter(function (s) {
      return s.id !== oldId && store.collected.indexOf(s.id) === -1;
    });
    if (!pool.length) {
      pool = SLIPS.filter(function (s) { return s.id !== oldId; });
    }
    var slip = pool[Math.floor(Math.random() * pool.length)];
    store.daily = { date: dateKey(), slipId: slip.id };
    collectSlip(slip.id);
    saveStore();
    syncLotCard();
    state.currentSlipId = slip.id;
    setSlipText(slip);
    requestQuote(false);
    replayPaper();
    playReveal();
    try { ui.slipClose.focus({ preventScroll: true }); } catch (e) {}
  }

  function renderBook() {
    var ids = store.collected.filter(function (id) { return !!bySlip[id]; });
    ui.bookSummary.textContent = "已收 " + ids.length + " / " + SLIPS.length + " 支签";
    ui.bookEmpty.hidden = ids.length !== 0;
    ui.bookGrid.innerHTML = "";
    ids.forEach(function (id) {
      var slip = bySlip[id];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "book-card";
      b.setAttribute("aria-label", "打开第 " + PP.pad2(slip.id) + " 签：" + slip.title);
      var top = document.createElement("span");
      top.className = "bc-top";
      var l = document.createElement("span"); l.textContent = slip.rank;
      var r = document.createElement("span"); r.textContent = "第 " + PP.pad2(slip.id) + " 签";
      top.appendChild(l); top.appendChild(r);
      var t = document.createElement("b"); t.className = "bc-title"; t.textContent = slip.title;
      var v = document.createElement("span"); v.className = "bc-verse"; v.innerHTML = slip.verse.join("<br>");
      var m = document.createElement("span"); m.className = "bc-more"; m.textContent = "再读一遍 →";
      b.appendChild(top); b.appendChild(t); b.appendChild(v); b.appendChild(m);
      b.addEventListener("click", function () {
        ui.bookModal.hidden = true;
        state.returnFocus = ui.bookBtn;
        openSlip(id, true);
      });
      ui.bookGrid.appendChild(b);
    });
  }

  function openBook() {
    renderBook();
    state.returnFocus = null;
    ui.bookModal.hidden = false;
    try { ui.bookClose.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeBook() {
    if (ui.bookModal.hidden) return;
    ui.bookModal.hidden = true;
    if (state.slipFromBook) { state.slipFromBook = false; state.returnFocus = null; }
    try { ui.bookBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ---------------- a borrowed line (optional network) ---------------- */

  function normalizeQuote(raw) {
    if (!raw || typeof raw.content !== "string") return null;
    var content = raw.content.replace(/\s+/g, " ").trim();
    if (!content) return null;
    if (content.length > 48) content = content.slice(0, 46) + "…";
    var author = typeof raw.author === "string" ? raw.author.replace(/\s+/g, " ").trim().slice(0, 24) : "";
    var origin = typeof raw.origin === "string" ? raw.origin.replace(/\s+/g, " ").trim().replace(/^《/, "").replace(/》$/, "").slice(0, 40) : "";
    return { content: content, author: author, origin: origin };
  }

  function citeText(q) {
    var a = q.author || "", o = q.origin || "";
    if (a && o) return a + "《" + o + "》";
    if (a) return a;
    if (o) return "《" + o + "》";
    return "旧诗一则";
  }

  function readQuoteCache() {
    try {
      var raw = localStorage.getItem(QUOTE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || o.date !== dateKey()) return null;
      var q = normalizeQuote(o);
      if (!q) return null;
      q.source = "network";
      return q;
    } catch (e) { return null; }
  }

  function writeQuoteCache(q) {
    try {
      localStorage.setItem(QUOTE_KEY, JSON.stringify({
        date: dateKey(), content: q.content, author: q.author, origin: q.origin
      }));
    } catch (e) {}
  }

  function fallbackQuoteAt(index) {
    var item = QUOTE_FALLBACK[((index % QUOTE_FALLBACK.length) + QUOTE_FALLBACK.length) % QUOTE_FALLBACK.length];
    return { content: item.content, author: item.author, origin: item.origin, source: "fallback" };
  }

  function renderQuote(q) {
    if (!q) return;
    ui.quoteText.textContent = q.content;
    ui.quoteCite.textContent = citeText(q);
    ui.quoteBox.classList.remove("swap");
    void ui.quoteBox.offsetWidth;
    ui.quoteBox.classList.add("swap");
  }

  function nextFallbackQuote() {
    state.quoteIndex = (state.quoteIndex + 1) % QUOTE_FALLBACK.length;
    state.quote = fallbackQuoteAt(state.quoteIndex);
    state.quoteDay = dateKey();
    renderQuote(state.quote);
    return state.quote;
  }

  function ensureQuote() {
    var today = dateKey();
    if (state.quote && state.quoteDay === today) return;
    if (state.quoteDay !== today) state.quoteApiIndex = -1;
    state.quoteDay = today;
    var cached = readQuoteCache();
    if (cached) {
      state.quote = cached;
      state.quoteIndex = -1;
      renderQuote(cached);
      return;
    }
    state.quoteIndex = hashStr("borrow-line:" + today) % QUOTE_FALLBACK.length;
    state.quote = fallbackQuoteAt(state.quoteIndex);
    renderQuote(state.quote);
    requestQuote(false);
  }

  function requestQuote(manual) {
    if (state.quoteBusy) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") {
      if (manual) {
        nextFallbackQuote();
        PP.toast("本地打开时，先借一句旧诗。");
      }
      return;
    }
    if (typeof window.fetch !== "function") {
      nextFallbackQuote();
      if (manual) PP.toast("没借到今晚的诗句，先换一句旧诗。");
      return;
    }
    state.quoteBusy = true;
    ui.quoteBtn.disabled = true;
    ui.quoteBox.classList.add("is-loading");
    ui.quoteBtn.textContent = "借诗中…";
    var ctrl = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 6000);
    function finish() {
      clearTimeout(timer);
      state.quoteBusy = false;
      ui.quoteBtn.disabled = false;
      ui.quoteBox.classList.remove("is-loading");
      ui.quoteBtn.textContent = "换一句 ↻";
    }
    var opts = { cache: "no-store", headers: { Accept: "application/json" } };
    if (ctrl) opts.signal = ctrl.signal;
    state.quoteApiIndex = (state.quoteApiIndex + 1) % QUOTE_APIS.length;
    var apiUrl = QUOTE_APIS[state.quoteApiIndex];
    window.fetch(apiUrl + "?t=" + Date.now(), opts)
      .then(function (res) {
        if (!res.ok) throw new Error("quote http " + res.status);
        return res.json();
      })
      .then(function (data) {
        var q = normalizeQuote(data);
        if (!q) throw new Error("quote shape");
        q.source = "network";
        state.quote = q;
        state.quoteDay = dateKey();
        state.quoteIndex = -1;
        writeQuoteCache(q);
        renderQuote(q);
      })
      .catch(function () {
        nextFallbackQuote();
        if (manual) PP.toast("没借到今晚的诗句，先换一句旧诗。");
      })
      .then(finish, finish);
  }

  /* ---------------- wire up ---------------- */

  ui.tabs.addEventListener("keydown", function (event) {
    if (state.spin) return;
    var next;
    if (event.key === "ArrowLeft") next = (state.catIndex + CATS.length - 1) % CATS.length;
    else if (event.key === "ArrowRight") next = (state.catIndex + 1) % CATS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = CATS.length - 1;
    else return;
    event.preventDefault();
    selectCategory(next);
  });

  ui.spinBtn.addEventListener("click", spinWheel);
  ui.shakeBtn.addEventListener("click", shakeLot);
  ui.soundBtn.addEventListener("click", toggleSound);
  ui.slipClose.addEventListener("click", closeSlip);
  ui.slipDoneBtn.addEventListener("click", closeSlip);
  ui.redrawLotBtn.addEventListener("click", redrawLot);
  ui.quoteBtn.addEventListener("click", function () {
    ensureQuote();
    if (state.quoteBusy) return;
    if (ac) playClick();
    requestQuote(true);
  });
  ui.bookBtn.addEventListener("click", openBook);
  ui.bookClose.addEventListener("click", closeBook);
  ui.slipModal.addEventListener("click", function (e) { if (e.target === ui.slipModal) closeSlip(); });
  ui.bookModal.addEventListener("click", function (e) { if (e.target === ui.bookModal) closeBook(); });
  ui.resultLink.addEventListener("click", function () { if (ac) playClick(); });
  window.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!ui.slipModal.hidden) { closeSlip(); e.preventDefault(); }
    else if (!ui.bookModal.hidden) { closeBook(); e.preventDefault(); }
  });
  window.addEventListener("resize", function () {
    initSky();
    drawWheel();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
      syncLotCard();
      drawWheel();
    }
  });
  window.addEventListener("focus", syncLotCard);
  PP.onThemeChange(function () {
    initSky();
    drawWheel();
  });

  loadStore();
  renderTabs();
  renderResult(false);
  renderRecent();
  syncLotCard();
  syncSoundUI();
  initSky();
  drawWheel();
  requestAnimationFrame(skyLoop);

  if (DEBUG) {
    window.__oracle = {
      state: function () {
        return {
          catId: currentCat().id, rot: state.rot, spinning: !!state.spin,
          spin: state.spin ? { idx: state.spin.idx, start: state.spin.start, dur: state.spin.dur } : null,
          result: state.result, currentSlipId: state.currentSlipId,
          modal: !ui.slipModal.hidden, bookOpen: !ui.bookModal.hidden,
          lotBusy: state.lotBusy,
          quote: state.quote ? {
            content: state.quote.content, author: state.quote.author,
            origin: state.quote.origin, source: state.quote.source
          } : null,
          quoteBusy: !!state.quoteBusy,
          audio: { enabled: soundEnabled, state: ac ? ac.state : "none", unsupported: soundUnsupported }
        };
      },
      store: function () { return JSON.parse(JSON.stringify(store)); },
      spin: spinWheel,
      selectCategory: selectCategory,
      restoreResult: restoreResult,
      shakeLot: shakeLot,
      openSlip: openSlip,
      closeSlip: closeSlip,
      openBook: openBook,
      closeBook: closeBook,
      redrawLot: redrawLot,
      refreshQuote: function () { ensureQuote(); requestQuote(true); },
      slotAtPointer: function () {
        var n = currentCat().options.length, seg = TAU / n;
        var k = Math.round((mod(-state.rot, TAU)) / seg - 0.5);
        return ((k % n) + n) % n;
      }
    };
  }
})();

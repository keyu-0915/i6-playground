/* 拼图阁 · 宽幅名画拼图
 * 纯 Canvas 2D + DOM HUD；无第三方库、无构建。
 * 进度自动保存在 localStorage 的 pp_puzzle_v1 中。
 */
(function () {
  "use strict";

  var DATA = window.PUZZLE_DATA;
  if (!DATA || !window.PP) return;

  var $ = PP.$;
  var STORE_KEY = "pp_puzzle_v1";
  var SOUND_KEY = "pp_puzzle_sound";
  var DEBUG = new URLSearchParams(location.search).get("debug") === "1";

  var canvas = $("#puzzleCanvas");
  var ctx = canvas.getContext("2d");

  var els = {
    boardSlot: $("#boardSlot"),
    traySlot: $("#traySlot"),
    gameView: $("#gameView"),
    menuOverlay: $("#menuOverlay"),
    peekOverlay: $("#peekOverlay"),
    completeOverlay: $("#completeOverlay"),
    artviewOverlay: $("#artviewOverlay"),
    soundBtn: $("#soundBtn"),
    soundLabel: $("#soundLabel"),
    gallery: $("#gallery"),
    diffRow: $("#diffRow"),
    selectedInfo: $("#selectedInfo"),
    menuArt: $("#menuArt"),
    menuArtImage: $("#menuArtImage"),
    menuArtName: $("#menuArtName"),
    menuArtCredit: $("#menuArtCredit"),
    startBtn: $("#startBtn"),
    continueCard: $("#continueCard"),
    continueThumb: $("#continueThumb"),
    continueTitle: $("#continueTitle"),
    continueMeta: $("#continueMeta"),
    continueBtn: $("#continueBtn"),
    artTitle: $("#artTitle"),
    artPart: $("#artPart"),
    artArtist: $("#artArtist"),
    artEra: $("#artEra"),
    artCaption: $("#artCaption"),
    artCredit: $("#artCredit"),
    progressValue: $("#progressValue"),
    progressTotal: $("#progressTotal"),
    timeValue: $("#timeValue"),
    trayLabel: $("#trayLabel"),
    peekImg: $("#peekImg"),
    peekTitle: $("#peekTitle"),
    peekMeta: $("#peekMeta"),
    peekClose: $("#peekClose"),
    completeImg: $("#completeImg"),
    completeTitle: $("#completeTitle"),
    completeCaption: $("#completeCaption"),
    completeTime: $("#completeTime"),
    completePieces: $("#completePieces"),
    completeLevel: $("#completeLevel"),
    lingerBtn: $("#lingerBtn"),
    againBtn: $("#againBtn"),
    completeMenuBtn: $("#completeMenuBtn"),
    artviewImg: $("#artviewImg"),
    artviewTitle: $("#artviewTitle"),
    artviewSub: $("#artviewSub"),
    peekBtn: $("#peekBtn"),
    hintBtn: $("#hintBtn"),
    tidyBtn: $("#tidyBtn"),
    toolMore: $("#toolMore"),
    toolSummary: $("#toolSummary"),
    restartBtn: $("#restartBtn"),
    toMenuBtn: $("#toMenuBtn")
  };

  var state = {
    phase: "menu",
    artId: null,
    art: null,
    difficulty: 72,
    cols: 0,
    rows: 0,
    seed: 1,
    pieces: [],
    pieceById: {},
    placed: new Set(),
    trayOrder: [],
    img: null,
    geom: null,
    board: null,
    tray: null,
    trayLayout: { pos: {}, scale: 0.4, cols: 0, rows: 0 },
    drags: {},
    returning: {},
    hint: null,
    hintTimer: 0,
    elapsedMs: 0,
    timerStart: 0,
    timerRunning: false,
    sound: true,
    ghost: true,
    layoutKey: "",
    edgeKey: "",
    edges: null,
    complete: null,
    selectedArt: null,
    selectedDiff: 72,
    resizeRaf: 0
  };

  var imageCache = {};
  var audioCtx = null;
  var returnRaf = 0;

  function getArt(id) {
    for (var i = 0; i < DATA.paintings.length; i++) {
      if (DATA.paintings[i].id === id) return DATA.paintings[i];
    }
    return null;
  }

  function getDiff(pieces) {
    for (var i = 0; i < DATA.difficulties.length; i++) {
      if (DATA.difficulties[i].pieces === pieces) return DATA.difficulties[i];
    }
    return null;
  }

  function fmt(ms) {
    var sec = Math.max(0, Math.floor((ms || 0) / 1000));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    if (m >= 60) {
      var h = Math.floor(m / 60);
      m = m % 60;
      return h + ":" + PP.pad2(m) + ":" + PP.pad2(s);
    }
    return PP.pad2(m) + ":" + PP.pad2(s);
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function allIds() {
    var a = [];
    for (var i = 0; i < state.pieces.length; i++) a.push(state.pieces[i].id);
    return a;
  }

  function todayArtId() {
    var d = new Date();
    var n = DATA.paintings.length;
    var i = (d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate()) % n;
    return DATA.paintings[Math.abs(i) % n].id;
  }

  /* ---------------- 声音：只有短音效，无持续音频 ---------------- */

  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === "suspended" && audioCtx.resume) {
        try { audioCtx.resume(); } catch (e) {}
      }
      return audioCtx;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      return audioCtx;
    } catch (e) {
      return null;
    }
  }

  function tone(ac, freq, dur, vol, type, delay) {
    try {
      var t = ac.currentTime + (delay || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol || 0.045, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    } catch (e) {}
  }

  function playSound(kind) {
    if (!state.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    if (kind === "pick") {
      tone(ac, 520, 0.08, 0.035, "triangle");
    } else if (kind === "drop") {
      tone(ac, 280, 0.1, 0.03, "sine");
    } else if (kind === "snap") {
      tone(ac, 660, 0.09, 0.045, "sine");
      tone(ac, 880, 0.13, 0.035, "sine", 0.055);
    } else if (kind === "hint") {
      tone(ac, 760, 0.08, 0.03, "triangle");
      tone(ac, 1010, 0.12, 0.025, "triangle", 0.07);
    } else if (kind === "complete") {
      tone(ac, 523.25, 0.24, 0.05, "sine");
      tone(ac, 659.25, 0.24, 0.045, "sine", 0.13);
      tone(ac, 783.99, 0.3, 0.045, "sine", 0.26);
      tone(ac, 1046.5, 0.55, 0.04, "sine", 0.4);
    }
  }

  function updateSoundButton() {
    if (!els.soundBtn) return;
    els.soundBtn.setAttribute("aria-pressed", state.sound ? "true" : "false");
    els.soundBtn.setAttribute("aria-label", state.sound ? "关闭声音" : "打开声音");
    if (els.soundLabel) els.soundLabel.textContent = state.sound ? "声音" : "静音";
  }

  /* ---------------- 自动存档 ---------------- */

  function readRawSave() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function removeSave() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  function loadSave() {
    var s = readRawSave();
    if (!s || s.v !== 1) return null;
    var art = getArt(s.art);
    var diff = getDiff(Number(s.difficulty));
    if (!art || !diff) return null;
    var total = diff.pieces;
    var all = [];
    for (var i = 0; i < total; i++) all.push(i);
    var placed = [];
    var tray = [];
    var seen = {};
    if (Array.isArray(s.placed)) {
      for (var a = 0; a < s.placed.length; a++) {
        var id = Number(s.placed[a]);
        if (id >= 0 && id < total && !seen[id]) {
          seen[id] = true;
          placed.push(id);
        }
      }
    }
    if (Array.isArray(s.trayOrder)) {
      for (var b = 0; b < s.trayOrder.length; b++) {
        var tid = Number(s.trayOrder[b]);
        if (tid >= 0 && tid < total && !seen[tid]) {
          seen[tid] = true;
          tray.push(tid);
        }
      }
    }
    if (placed.length >= total) {
      removeSave();
      return null;
    }
    if (placed.length + tray.length !== total) {
      tray = [];
      for (var k = 0; k < total; k++) {
        if (!seen[k]) tray.push(k);
      }
    }
    return {
      art: s.art,
      difficulty: diff.pieces,
      placed: placed,
      trayOrder: tray,
      elapsed: Math.max(0, Number(s.elapsed) || 0),
      seed: (Number(s.seed) >>> 0) || 1,
      ghost: s.ghost !== false,
      updatedAt: Number(s.updatedAt) || 0
    };
  }

  function saveState() {
    if (state.phase !== "playing" || !state.artId || !state.difficulty) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1,
        art: state.artId,
        difficulty: state.difficulty,
        placed: Array.from(state.placed),
        trayOrder: state.trayOrder,
        elapsed: Math.round(getElapsed()),
        seed: state.seed,
        ghost: state.ghost,
        updatedAt: Date.now()
      }));
    } catch (e) {}
  }

  /* ---------------- 计时 ---------------- */

  function getElapsed() {
    return state.elapsedMs + (state.timerRunning ? performance.now() - state.timerStart : 0);
  }

  function pauseTimer() {
    if (!state.timerRunning) return;
    state.elapsedMs += performance.now() - state.timerStart;
    state.timerRunning = false;
  }

  function resumeTimer() {
    if (state.phase !== "playing" || document.hidden || state.timerRunning) return;
    state.timerStart = performance.now();
    state.timerRunning = true;
  }

  function updateTimer() {
    if (!els.timeValue) return;
    if (state.phase === "playing") {
      els.timeValue.textContent = fmt(getElapsed());
    }
  }

  /* ---------------- 图片加载 ---------------- */

  function loadImage(art) {
    if (imageCache[art.id]) {
      return Promise.resolve(imageCache[art.id]);
    }
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = "async";
      img.onload = function () {
        imageCache[art.id] = img;
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error("image load failed: " + art.file));
      };
      img.src = art.file;
    });
  }

  /* ---------------- 拼图块几何 ---------------- */

  function makeEdges(seed, cols, rows) {
    var rng = PP.rng(seed);
    var h = [];
    var v = [];
    for (var r = 0; r <= rows; r++) {
      h[r] = [];
      for (var c = 0; c < cols; c++) {
        h[r][c] = r > 0 && r < rows ? (rng() < 0.5 ? -1 : 1) : 0;
      }
    }
    for (var rr = 0; rr < rows; rr++) {
      v[rr] = [];
      for (var cc = 0; cc <= cols; cc++) {
        v[rr][cc] = cc > 0 && cc < cols ? (rng() < 0.5 ? -1 : 1) : 0;
      }
    }
    return { h: h, v: v };
  }

  function addEdgeH(p, x0, y0, x1, y1, sign, tab) {
    if (!sign) {
      p.lineTo(x1, y1);
      return;
    }
    var dx = x1 - x0;
    var dir = dx >= 0 ? 1 : -1;
    var mid = (x0 + x1) / 2;
    var half = Math.abs(dx) * 0.17;
    var lift = sign * tab;
    p.lineTo(mid - half * dir, y0);
    p.bezierCurveTo(
      mid - half * 0.55 * dir, y0 + lift,
      mid + half * 0.55 * dir, y0 + lift,
      mid + half * dir, y0
    );
    p.lineTo(x1, y1);
  }

  function addEdgeV(p, x0, y0, x1, y1, sign, tab) {
    if (!sign) {
      p.lineTo(x1, y1);
      return;
    }
    var dy = y1 - y0;
    var dir = dy >= 0 ? 1 : -1;
    var mid = (y0 + y1) / 2;
    var half = Math.abs(dy) * 0.17;
    var lift = sign * tab;
    p.lineTo(x0, mid - half * dir);
    p.bezierCurveTo(
      x0 + lift, mid - half * 0.55 * dir,
      x0 + lift, mid + half * 0.55 * dir,
      x0, mid + half * dir
    );
    p.lineTo(x1, y1);
  }

  function buildPiecePath(row, col, cw, ch, tab, edges, cols, rows) {
    var p = new Path2D();
    p.moveTo(0, 0);
    var top = row === 0 ? 0 : edges.h[row][col];
    var bottom = row === rows - 1 ? 0 : edges.h[row + 1][col];
    var left = col === 0 ? 0 : edges.v[row][col];
    var right = col === cols - 1 ? 0 : edges.v[row][col + 1];
    addEdgeH(p, 0, 0, cw, 0, top, tab);
    addEdgeV(p, cw, 0, cw, ch, right, tab);
    addEdgeH(p, cw, ch, 0, ch, bottom, tab);
    addEdgeV(p, 0, ch, 0, 0, left, tab);
    p.closePath();
    return p;
  }

  function renderPieceCanvas(piece) {
    if (!state.img || !state.geom || !state.board) return;
    var b = piece.bbox;
    var s = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(b.w * s));
    c.height = Math.max(1, Math.ceil(b.h * s));
    var g = c.getContext("2d");
    g.scale(s, s);
    g.translate(-b.x, -b.y);
    g.save();
    g.clip(piece.path);
    g.drawImage(
      state.img,
      -piece.col * state.geom.cellW,
      -piece.row * state.geom.cellH,
      state.board.w,
      state.board.h
    );
    g.restore();
    piece.canvas = c;
    piece.canvasScale = s;
  }

  function buildPieces() {
    if (!state.geom || !state.cols || !state.rows) return;
    var key = state.seed + ":" + state.cols + ":" + state.rows;
    if (state.edgeKey !== key) {
      state.edgeKey = key;
      state.edges = makeEdges(state.seed, state.cols, state.rows);
    }
    var cw = state.geom.cellW;
    var ch = state.geom.cellH;
    var tab = state.geom.tab;
    var pieces = [];
    var byId = {};
    for (var r = 0; r < state.rows; r++) {
      for (var c = 0; c < state.cols; c++) {
        var id = r * state.cols + c;
        var piece = {
          id: id,
          row: r,
          col: c,
          path: buildPiecePath(r, c, cw, ch, tab, state.edges, state.cols, state.rows),
          bbox: { x: -tab, y: -tab, w: cw + tab * 2, h: ch + tab * 2 },
          canvas: null
        };
        pieces.push(piece);
        byId[id] = piece;
      }
    }
    state.pieces = pieces;
    state.pieceById = byId;
    if (state.img) {
      for (var i = 0; i < pieces.length; i++) renderPieceCanvas(pieces[i]);
    }
  }

  /* ---------------- 布局与坐标 ---------------- */

  function measureLayout() {
    if (els.gameView.hidden) return false;
    var br = els.boardSlot.getBoundingClientRect();
    var tr = els.traySlot.getBoundingClientRect();
    if (br.width < 20 || br.height < 20 || tr.width < 20 || tr.height < 20) return false;
    state.board = { x: br.left, y: br.top, w: br.width, h: br.height };
    state.tray = { x: tr.left, y: tr.top, w: tr.width, h: tr.height };
    var key = [
      state.artId, state.cols, state.rows,
      Math.round(br.width), Math.round(br.height),
      Math.round(tr.width), Math.round(tr.height)
    ].join(":");
    if (key !== state.layoutKey || !state.pieces.length) {
      state.layoutKey = key;
      var cw = br.width / state.cols;
      var ch = br.height / state.rows;
      state.geom = {
        cellW: cw,
        cellH: ch,
        tab: Math.min(cw, ch) * 0.23
      };
      buildPieces();
    }
    layoutTray();
    return true;
  }

  function layoutTray() {
    if (!state.tray || !state.geom) return;
    var ids = state.trayOrder;
    var n = ids.length;
    var bboxW = state.geom.cellW + state.geom.tab * 2;
    var bboxH = state.geom.cellH + state.geom.tab * 2;
    var tray = state.tray;
    var padX = Math.max(8, tray.w * 0.012);
    var padY = Math.max(5, tray.h * 0.07);
    var gap = Math.max(2, Math.min(6, tray.h * 0.035));
    var availW = Math.max(1, tray.w - padX * 2);
    var availH = Math.max(1, tray.h - padY * 2);
    var best = { scale: 0, cols: 1, rows: n || 1 };
    for (var cols = 1; cols <= Math.max(1, n); cols++) {
      var rows = Math.ceil(n / cols);
      var sx = (availW - (cols - 1) * gap) / (cols * bboxW);
      var sy = (availH - (rows - 1) * gap) / (rows * bboxH);
      var sc = Math.min(sx, sy);
      if (sc > best.scale + 1e-6) {
        best = { scale: sc, cols: cols, rows: rows };
      } else if (Math.abs(sc - best.scale) < 1e-6 && rows < best.rows) {
        best = { scale: sc, cols: cols, rows: rows };
      }
    }
    if (best.scale <= 0) best.scale = 0.1;
    var scale = best.scale;
    var totalW = best.cols * bboxW * scale + (best.cols - 1) * gap;
    var totalH = best.rows * bboxH * scale + (best.rows - 1) * gap;
    var startX = tray.x + (tray.w - totalW) / 2;
    var startY = tray.y + (tray.h - totalH) / 2;
    var pos = {};
    for (var i = 0; i < n; i++) {
      var id = ids[i];
      var col = i % best.cols;
      var row = Math.floor(i / best.cols);
      pos[id] = {
        cx: startX + col * (bboxW * scale + gap) + (bboxW * scale) / 2,
        cy: startY + row * (bboxH * scale + gap) + (bboxH * scale) / 2,
        scale: scale
      };
    }
    state.trayLayout = { pos: pos, scale: scale, cols: best.cols, rows: best.rows, bboxW: bboxW, bboxH: bboxH };
  }

  function findTrayPieceAt(x, y) {
    for (var i = state.trayOrder.length - 1; i >= 0; i--) {
      var id = state.trayOrder[i];
      if (state.drags[id]) continue;
      if (state.returning[id]) continue;
      var p = state.trayLayout.pos[id];
      if (!p) continue;
      var piece = state.pieceById[id];
      if (!piece) continue;
      if (
        Math.abs(x - p.cx) <= (piece.bbox.w * p.scale) / 2 &&
        Math.abs(y - p.cy) <= (piece.bbox.h * p.scale) / 2
      ) {
        return id;
      }
    }
    return null;
  }

  /* ---------------- 绘制 ---------------- */

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    if (c.roundRect) {
      c.roundRect(x, y, w, h, r);
    } else {
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }
  }

  function drawPieceAt(piece, cx, cy, scale, shadow) {
    if (!piece || !piece.canvas) return;
    var b = piece.bbox;
    var w = b.w * scale;
    var h = b.h * scale;
    ctx.save();
    if (shadow) {
      ctx.shadowColor = PP.isLight() ? "rgba(55, 40, 18, 0.32)" : "rgba(0, 0, 0, 0.62)";
      ctx.shadowBlur = 18 * scale;
      ctx.shadowOffsetY = 8 * scale;
    }
    ctx.drawImage(piece.canvas, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }

  function drawBoard() {
    var b = state.board;
    var light = PP.isLight();
    ctx.save();
    ctx.shadowColor = light ? "rgba(70, 55, 30, 0.22)" : "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    rr(ctx, b.x, b.y, b.w, b.h, 11);
    ctx.fillStyle = light ? "#fbf5ea" : "#0f151e";
    ctx.fill();
    ctx.restore();

    rr(ctx, b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 11);
    ctx.strokeStyle = light ? "rgba(29, 40, 54, 0.24)" : "rgba(233, 189, 120, 0.38)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    var inner = 5;
    var ix = b.x + inner;
    var iy = b.y + inner;
    var iw = b.w - inner * 2;
    var ih = b.h - inner * 2;

    if (state.img) {
      ctx.save();
      rr(ctx, ix, iy, iw, ih, 7);
      ctx.clip();
      ctx.globalAlpha = light ? 0.2 : 0.13;
      ctx.drawImage(state.img, ix, iy, iw, ih);
      ctx.restore();
    }

    if (state.cols && state.rows) {
      ctx.save();
      rr(ctx, ix, iy, iw, ih, 7);
      ctx.clip();
      ctx.beginPath();
      ctx.strokeStyle = light ? "rgba(29, 40, 54, 0.08)" : "rgba(255, 255, 255, 0.075)";
      ctx.lineWidth = 1;
      for (var c = 1; c < state.cols; c++) {
        var x = ix + (iw / state.cols) * c;
        ctx.moveTo(x, iy);
        ctx.lineTo(x, iy + ih);
      }
      for (var r = 1; r < state.rows; r++) {
        var y = iy + (ih / state.rows) * r;
        ctx.moveTo(ix, y);
        ctx.lineTo(ix + iw, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (state.geom) {
      var cw = state.geom.cellW;
      var ch = state.geom.cellH;
      for (var i = 0; i < state.pieces.length; i++) {
        var piece = state.pieces[i];
        if (!state.placed.has(piece.id)) continue;
        drawPieceAt(piece, b.x + (piece.col + 0.5) * cw, b.y + (piece.row + 0.5) * ch, 1, false);
      }
    }
  }

  function drawTray() {
    var t = state.tray;
    var light = PP.isLight();
    rr(ctx, t.x, t.y, t.w, t.h, 14);
    ctx.fillStyle = light ? "rgba(255, 252, 246, 0.72)" : "rgba(9, 14, 21, 0.74)";
    ctx.fill();
    rr(ctx, t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1, 14);
    ctx.strokeStyle = light ? "rgba(29, 40, 54, 0.14)" : "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1;
    ctx.stroke();

    for (var i = 0; i < state.trayOrder.length; i++) {
      var id = state.trayOrder[i];
      var p = state.trayLayout.pos[id];
      if (!p) continue;
      if (state.drags[id]) continue;
      if (state.returning[id]) continue;
      drawPieceAt(state.pieceById[id], p.cx, p.cy, p.scale, true);
    }
  }

  function drawDrags() {
    var keys = Object.keys(state.drags);
    for (var i = 0; i < keys.length; i++) {
      var d = state.drags[keys[i]];
      var piece = state.pieceById[d.id];
      if (piece) drawPieceAt(piece, d.cx, d.cy, 1, true);
    }
  }

  function drawReturning() {
    var keys = Object.keys(state.returning);
    if (!keys.length) return false;
    var now = performance.now();
    var active = false;
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var r = state.returning[id];
      var piece = state.pieceById[id];
      var p = state.trayLayout.pos[id];
      if (!piece || !p) {
        delete state.returning[id];
        continue;
      }
      var t = PP.clamp((now - r.start) / r.dur, 0, 1);
      var e = 1 - Math.pow(1 - t, 3);
      drawPieceAt(
        piece,
        PP.lerp(r.fromX, p.cx, e),
        PP.lerp(r.fromY, p.cy, e),
        PP.lerp(1, p.scale, e),
        true
      );
      if (t >= 1) delete state.returning[id];
      else active = true;
    }
    return active;
  }

  function scheduleReturnFrame() {
    if (returnRaf) return;
    returnRaf = requestAnimationFrame(function () {
      returnRaf = 0;
      if (state.phase === "playing") render();
    });
  }

  function drawHint() {
    if (!state.hint || !state.hint.id && state.hint.id !== 0) return;
    if (Date.now() > state.hint.until) {
      state.hint = null;
      return;
    }
    var id = state.hint.id;
    if (state.placed.has(id)) return;
    var piece = state.pieceById[id];
    if (!piece || !state.board || !state.geom) return;
    var light = PP.isLight();
    var gold = light ? "#a06b2c" : "#f0c988";
    var b = state.board;
    var cw = state.geom.cellW;
    var ch = state.geom.cellH;
    var tx = b.x + (piece.col + 0.5) * cw;
    var ty = b.y + (piece.row + 0.5) * ch;

    ctx.save();
    ctx.fillStyle = light ? "rgba(160, 107, 44, 0.12)" : "rgba(240, 201, 136, 0.12)";
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    rr(ctx, tx - cw / 2 + 2, ty - ch / 2 + 2, cw - 4, ch - 4, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.45;
    drawPieceAt(piece, tx, ty, 1, false);
    ctx.restore();

    var p = state.trayLayout.pos[id];
    if (p) {
      var w = piece.bbox.w * p.scale;
      var h = piece.bbox.h * p.scale;
      ctx.save();
      ctx.strokeStyle = gold;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      rr(ctx, p.cx - w / 2 - 3, p.cy - h / 2 - 3, w + 6, h + 6, 8);
      ctx.stroke();
      ctx.restore();
    }
  }

  function render() {
    var fc = PP.fitCanvas(canvas, 1.5);
    ctx = fc.ctx;
    ctx.clearRect(0, 0, fc.w, fc.h);
    if (state.phase !== "playing") return;
    if (!state.board || !state.tray) return;
    drawBoard();
    drawTray();
    drawDrags();
    if (drawReturning()) scheduleReturnFrame();
    drawHint();
  }

  function layoutAndRender() {
    if (!measureLayout()) return false;
    render();
    updateTimer();
    return true;
  }

  /* ---------------- 状态 / 界面 ---------------- */

  function updateArchive() {
    if (!state.art) return;
    var art = state.art;
    els.artTitle.textContent = art.title;
    els.artPart.textContent = art.part;
    els.artArtist.textContent = art.artist;
    els.artEra.textContent = art.era;
    els.artCaption.textContent = art.caption;
    els.artCredit.textContent = art.credit + " · " + art.museum;
  }

  function updateProgress() {
    var total = state.cols * state.rows;
    var done = state.placed.size;
    if (els.progressValue.textContent !== String(done)) {
      els.progressValue.textContent = String(done);
      if (done) PP.feedback(els.progressValue);
    }
    els.progressTotal.textContent = String(total);
    if (els.trayLabel) {
      els.trayLabel.textContent = "散片区 · " + state.trayOrder.length + " 片等待归位";
    }
  }

  function showGame() {
    els.gameView.hidden = false;
    els.menuOverlay.hidden = true;
    els.completeOverlay.hidden = true;
    els.peekOverlay.hidden = true;
    els.peekBtn.setAttribute("aria-expanded", "false");
    els.artviewOverlay.hidden = true;
  }

  function showMenu() {
    state.phase = "menu";
    state.hint = null;
    state.drags = {};
    state.returning = {};
    if (state.hintTimer) {
      clearTimeout(state.hintTimer);
      state.hintTimer = 0;
    }
    els.gameView.hidden = true;
    els.toolMore.open = false;
    els.completeOverlay.hidden = true;
    els.peekOverlay.hidden = true;
    els.peekBtn.setAttribute("aria-expanded", "false");
    els.artviewOverlay.hidden = true;
    els.menuOverlay.hidden = false;
    updateContinueCard();
    render();
  }

  function updateContinueCard() {
    var saved = loadSave();
    if (!saved) {
      els.continueCard.hidden = true;
      return;
    }
    var art = getArt(saved.art);
    var diff = getDiff(saved.difficulty);
    if (!art || !diff) {
      els.continueCard.hidden = true;
      return;
    }
    els.continueCard.hidden = false;
    els.continueThumb.src = art.thumb;
    els.continueThumb.alt = art.title;
    els.continueTitle.textContent = "《" + art.title + "》" + (art.part ? " · " + art.part : "");
    els.continueMeta.textContent = "已拼 " + saved.placed.length + " / " + diff.pieces + " 片 · 用时 " + fmt(saved.elapsed) + " · " + diff.label;
  }

  function selectArt(id) {
    var art = getArt(id);
    if (!art) return;
    state.selectedArt = id;
    var tiles = PP.$$(".art-tile", els.gallery);
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].setAttribute("aria-pressed", tiles[i].dataset.art === id ? "true" : "false");
    }
    updateSelectedInfo();
  }

  function selectDiff(pieces) {
    var d = getDiff(Number(pieces));
    if (!d) return;
    state.selectedDiff = d.pieces;
    var btns = PP.$$(".diff-btn", els.diffRow);
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-pressed", Number(btns[i].dataset.pieces) === d.pieces ? "true" : "false");
    }
    updateSelectedInfo();
  }

  function updateSelectedInfo() {
    var art = getArt(state.selectedArt);
    var diff = getDiff(state.selectedDiff);
    if (!art || !diff || !els.selectedInfo) return;
    els.selectedInfo.textContent = diff.label + " · " + diff.sub;
    if (!els.menuArt) return;
    if (els.menuArtImage.getAttribute("src") !== art.thumb) {
      els.menuArtImage.src = art.thumb;
      els.menuArtName.textContent = art.title;
      els.menuArtCredit.textContent = art.artist + " · " + art.era;
      els.menuArt.hidden = false;
      PP.feedback(els.menuArt);
    }
  }

  function buildMenu() {
    if (els.diffRow) {
      DATA.difficulties.forEach(function (d) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "diff-btn";
        b.dataset.pieces = String(d.pieces);
        b.setAttribute("aria-pressed", d.pieces === state.selectedDiff ? "true" : "false");
        b.innerHTML = "<span>" + d.label + "</span><small>" + d.sub + "</small>";
        b.addEventListener("click", function () {
          ensureAudio();
          selectDiff(d.pieces);
          playSound("pick");
        });
        els.diffRow.appendChild(b);
      });
    }
    if (els.gallery) {
      DATA.paintings.forEach(function (art) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "art-tile";
        b.dataset.art = art.id;
        b.setAttribute("aria-pressed", art.id === state.selectedArt ? "true" : "false");
        b.setAttribute("aria-label", "选择《" + art.title + "》");
        b.innerHTML =
          '<img src="' + art.thumb + '" alt="" loading="lazy" draggable="false">' +
          '<span class="tile-copy"><b>' + art.title + '</b><small>' + art.artist + " · " + art.era + "</small></span>";
        b.addEventListener("click", function () {
          ensureAudio();
          selectArt(art.id);
          playSound("pick");
        });
        els.gallery.appendChild(b);
      });
    }
  }

  /* ---------------- 开始 / 继续 / 完成 ---------------- */

  function resetRun(art, diff, seed, trayOrder) {
    var ids = [];
    for (var i = 0; i < diff.pieces; i++) ids.push(i);
    state.art = art;
    state.artId = art.id;
    state.difficulty = diff.pieces;
    state.cols = diff.cols;
    state.rows = diff.rows;
    state.seed = seed || 1;
    state.placed = new Set();
    state.trayOrder = trayOrder || shuffle(ids);
    state.img = null;
    state.geom = null;
    state.pieces = [];
    state.pieceById = {};
    state.edges = null;
    state.edgeKey = "";
    state.layoutKey = "";
    state.board = null;
    state.tray = null;
    state.drags = {};
    state.hint = null;
    state.elapsedMs = 0;
    state.timerRunning = false;
    state.timerStart = 0;
    state.complete = null;
  }

  function startNew(artId, pieces, opts) {
    opts = opts || {};
    var art = getArt(artId);
    var diff = getDiff(Number(pieces));
    if (!art || !diff) return Promise.resolve(false);
    if (!opts.force && loadSave()) {
      var ok = false;
      try {
        ok = window.confirm("拼图阁里还有一幅没拼完的拼图。开始新的会替换它，继续吗？");
      } catch (e) {
        ok = false;
      }
      if (!ok) return Promise.resolve(false);
    }
    resetRun(art, diff, (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0, null);
    state.phase = "playing";
    state.selectedArt = art.id;
    state.selectedDiff = diff.pieces;
    showGame();
    updateArchive();
    updateProgress();
    if (els.timeValue) els.timeValue.textContent = "00:00";
    render();
    return loadImage(art).then(function (img) {
      if (state.artId !== art.id || state.phase !== "playing") return false;
      state.img = img;
      return new Promise(function (resolve) {
        requestAnimationFrame(function () {
          if (state.artId !== art.id || state.phase !== "playing") {
            resolve(false);
            return;
          }
          var okLayout = layoutAndRender();
          if (!okLayout) {
            requestAnimationFrame(function () {
              if (state.artId === art.id && state.phase === "playing") {
                layoutAndRender();
                resumeTimer();
                saveState();
              }
              resolve(state.artId === art.id && state.phase === "playing");
            });
          } else {
            resumeTimer();
            saveState();
            resolve(true);
          }
        });
      });
    }).catch(function () {
      PP.toast("画作加载失败，请稍后再试");
      if (state.artId === art.id) showMenu();
      return false;
    });
  }

  function resumeSaved() {
    var saved = loadSave();
    if (!saved) return Promise.resolve(false);
    var art = getArt(saved.art);
    var diff = getDiff(saved.difficulty);
    if (!art || !diff) {
      removeSave();
      return Promise.resolve(false);
    }
    resetRun(art, diff, saved.seed, saved.trayOrder);
    state.placed = new Set(saved.placed);
    state.elapsedMs = saved.elapsed;
    state.ghost = saved.ghost;
    state.phase = "playing";
    state.selectedArt = art.id;
    state.selectedDiff = diff.pieces;
    showGame();
    updateArchive();
    updateProgress();
    if (els.timeValue) els.timeValue.textContent = fmt(saved.elapsed);
    return loadImage(art).then(function (img) {
      if (state.artId !== art.id || state.phase !== "playing") return false;
      state.img = img;
      return new Promise(function (resolve) {
        requestAnimationFrame(function () {
          if (state.artId !== art.id || state.phase !== "playing") {
            resolve(false);
            return;
          }
          var okLayout = layoutAndRender();
          if (!okLayout) {
            requestAnimationFrame(function () {
              if (state.artId === art.id && state.phase === "playing") {
                layoutAndRender();
                resumeTimer();
                saveState();
              }
              resolve(state.artId === art.id && state.phase === "playing");
            });
          } else {
            resumeTimer();
            saveState();
            resolve(true);
          }
        });
      });
    }).catch(function () {
      PP.toast("画作加载失败，请稍后再试");
      if (state.artId === art.id) showMenu();
      return false;
    });
  }

  function finish() {
    if (state.phase !== "playing") return;
    pauseTimer();
    var elapsed = state.elapsedMs;
    state.phase = "complete";
    state.hint = null;
    state.drags = {};
    state.returning = {};
    removeSave();
    var art = state.art;
    var diff = getDiff(state.difficulty);
    state.complete = { artId: state.artId, difficulty: state.difficulty, elapsed: elapsed, pieces: state.placed.size };
    els.completeImg.src = art.file;
    els.completeImg.alt = art.title;
    els.completeTitle.textContent = "拼好了";
    els.completeCaption.textContent = "《" + art.title + "》" + (art.part ? " · " + art.part : "") + " — " + art.caption;
    els.completeTime.textContent = fmt(elapsed);
    els.completePieces.textContent = String(diff.pieces);
    els.completeLevel.textContent = diff.sub + " · " + diff.label;
    els.completeOverlay.hidden = false;
    els.gameView.hidden = true;
    els.artviewOverlay.hidden = true;
    playSound("complete");
    if (DEBUG) window.dispatchEvent(new CustomEvent("puzzlecomplete"));
  }

  function completeAgain() {
    var idx = 0;
    for (var i = 0; i < DATA.paintings.length; i++) {
      if (DATA.paintings[i].id === state.artId) { idx = i; break; }
    }
    var next = DATA.paintings[(idx + 1) % DATA.paintings.length];
    els.completeOverlay.hidden = true;
    startNew(next.id, state.difficulty, { force: true });
  }

  /* ---------------- 提示 / 整理 / 重新开始 ---------------- */

  function clearHint() {
    state.hint = null;
    if (state.hintTimer) {
      clearTimeout(state.hintTimer);
      state.hintTimer = 0;
    }
  }

  function showHint() {
    if (state.phase !== "playing") return;
    var candidates = state.trayOrder;
    if (!candidates.length) return;
    var id = candidates[Math.floor(Math.random() * candidates.length)];
    clearHint();
    state.hint = { id: id, until: Date.now() + 4000 };
    playSound("hint");
    render();
    state.hintTimer = setTimeout(function () {
      if (state.hint && state.hint.id === id) {
        state.hint = null;
        render();
      }
      state.hintTimer = 0;
    }, 4000);
  }

  function tidyTray() {
    if (state.phase !== "playing" || !state.trayOrder.length) return;
    clearHint();
    state.trayOrder = shuffle(state.trayOrder);
    layoutTray();
    render();
    saveState();
    playSound("drop");
  }

  function restartCurrent() {
    if (state.phase !== "playing") return;
    var ok = false;
    try {
      ok = window.confirm("重新开始这幅拼图？已拼好的部分会回到散片区。");
    } catch (e) {
      ok = false;
    }
    if (!ok) return;
    var art = state.art;
    var diff = getDiff(state.difficulty);
    resetRun(art, diff, (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0, null);
    state.phase = "playing";
    state.img = state.img || null;
    state.selectedArt = art.id;
    state.selectedDiff = diff.pieces;
    updateProgress();
    if (els.timeValue) els.timeValue.textContent = "00:00";
    render();
    loadImage(art).then(function (img) {
      if (state.phase !== "playing" || state.artId !== art.id) return;
      state.img = img;
      requestAnimationFrame(function () {
        layoutAndRender();
        resumeTimer();
        saveState();
      });
    }).catch(function () {
      PP.toast("画作加载失败，请稍后再试");
    });
  }

  function backToMenu() {
    if (state.phase === "playing") {
      pauseTimer();
      saveState();
    }
    showMenu();
  }

  /* ---------------- 放置 / 拖拽 ---------------- */

  function snapPiece(id) {
    if (state.placed.has(id)) return;
    var piece = state.pieceById[id];
    if (!piece) return;
    state.placed.add(id);
    state.trayOrder = state.trayOrder.filter(function (x) { return x !== id; });
    clearHint();
    layoutTray();
    updateProgress();
    render();
    saveState();
    if (state.placed.size >= state.cols * state.rows) {
      finish();
    }
  }

  function targetFor(piece) {
    if (!state.board || !state.geom) return null;
    return {
      x: state.board.x + (piece.col + 0.5) * state.geom.cellW,
      y: state.board.y + (piece.row + 0.5) * state.geom.cellH
    };
  }

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (state.phase !== "playing") return;
    if (state.drags[e.pointerId]) return;
    var x = e.clientX;
    var y = e.clientY;
    var id = findTrayPieceAt(x, y);
    if (id === null || id === undefined) return;
    e.preventDefault();
    ensureAudio();
    var p = state.trayLayout.pos[id];
    var lift = Math.min(26, state.geom.cellH * 0.22);
    state.drags[e.pointerId] = {
      id: id,
      pointerId: e.pointerId,
      offsetX: p.cx - x,
      offsetY: p.cy - y,
      cx: p.cx,
      cy: p.cy,
      lift: lift,
      moved: false
    };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    playSound("pick");
    render();
  }

  function onPointerMove(e) {
    var d = state.drags[e.pointerId];
    if (!d) return;
    if (e.cancelable) e.preventDefault();
    var x = e.clientX;
    var y = e.clientY;
    d.cx = x + d.offsetX;
    d.cy = y + d.offsetY - d.lift;
    d.moved = true;
    render();
  }

  function onPointerUp(e) {
    var d = state.drags[e.pointerId];
    if (!d) return;
    delete state.drags[e.pointerId];
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    var piece = state.pieceById[d.id];
    if (!piece) {
      render();
      return;
    }
    var target = targetFor(piece);
    var snap = false;
    if (target) {
      var cw = state.geom.cellW;
      var ch = state.geom.cellH;
      snap = Math.abs(d.cx - target.x) <= cw * 0.58 && Math.abs(d.cy - target.y) <= ch * 0.58;
    }
    if (snap) {
      playSound("snap");
      snapPiece(d.id);
    } else {
      playSound("drop");
      var p = state.trayLayout.pos[d.id];
      if (p) {
        state.returning[d.id] = {
          id: d.id,
          fromX: d.cx,
          fromY: d.cy,
          start: performance.now(),
          dur: 260
        };
      }
      render();
    }
  }

  function onPointerCancel(e) {
    if (!state.drags[e.pointerId]) return;
    delete state.drags[e.pointerId];
    render();
  }

  /* ---------------- 事件绑定 ---------------- */

  function closePeek() {
    els.peekOverlay.hidden = true;
    els.peekBtn.setAttribute("aria-expanded", "false");
    els.peekBtn.focus({ preventScroll: true });
  }

  function closeTools() {
    els.toolMore.open = false;
    els.toolSummary.focus({ preventScroll: true });
  }

  function bind() {
    if (els.startBtn) {
      els.startBtn.addEventListener("click", function () {
        ensureAudio();
        startNew(state.selectedArt, state.selectedDiff);
      });
    }
    if (els.continueBtn) {
      els.continueBtn.addEventListener("click", function () {
        ensureAudio();
        resumeSaved();
      });
    }
    if (els.soundBtn) {
      els.soundBtn.addEventListener("click", function () {
        ensureAudio();
        state.sound = !state.sound;
        try { localStorage.setItem(SOUND_KEY, state.sound ? "1" : "0"); } catch (e) {}
        updateSoundButton();
        if (state.sound) playSound("pick");
      });
    }
    var peekPressStarted = false;
    PP.bindTap(els.peekBtn, function () {
      ensureAudio();
      if (!state.art) return;
      els.peekImg.src = state.art.file;
      els.peekImg.alt = state.art.title;
      els.peekTitle.textContent = "《" + state.art.title + "》" + (state.art.part ? " · " + state.art.part : "");
      els.peekMeta.textContent = state.art.artist + " · " + state.art.era + " · " + state.art.museum;
      peekPressStarted = false;
      els.peekOverlay.hidden = false;
      els.peekBtn.setAttribute("aria-expanded", "true");
      els.peekClose.focus({ preventScroll: true });
      playSound("pick");
    });
    els.peekOverlay.addEventListener("pointerdown", function () { peekPressStarted = true; });
    els.peekOverlay.addEventListener("pointercancel", function () { peekPressStarted = false; });
    els.peekOverlay.addEventListener("click", function (event) {
      // The tap that opens the preview can still dispatch a click.
      if (event.detail !== 0 && !peekPressStarted) return;
      peekPressStarted = false;
      closePeek();
    });
    PP.bindTap(els.peekClose, function (event) {
      event.stopPropagation();
      closePeek();
    });
    PP.bindTap(els.hintBtn, function () {
      ensureAudio();
      showHint();
    });
    PP.bindTap(els.tidyBtn, function () {
      ensureAudio();
      tidyTray();
    });
    PP.bindTap(els.toolSummary, function (event) {
      if (event.type === "pointerup") els.toolSummary.click();
    });
    PP.bindTap(els.restartBtn, function () {
      closeTools();
      ensureAudio();
      restartCurrent();
    });
    PP.bindTap(els.toMenuBtn, function () {
      closeTools();
      ensureAudio();
      backToMenu();
    });
    document.addEventListener("pointerdown", function (event) {
      if (els.toolMore.open && !els.toolMore.contains(event.target)) els.toolMore.open = false;
    }, { passive: true });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      if (!els.peekOverlay.hidden) closePeek();
      else if (els.toolMore.open) closeTools();
    });
    if (els.lingerBtn) {
      els.lingerBtn.addEventListener("click", function () {
        if (!state.art) return;
        els.completeOverlay.hidden = true;
        els.artviewImg.src = state.art.file;
        els.artviewImg.alt = state.art.title;
        els.artviewTitle.textContent = "《" + state.art.title + "》";
        els.artviewSub.textContent = state.art.artist + " · " + state.art.era + " · " + state.art.caption;
        els.artviewOverlay.hidden = false;
        playSound("pick");
      });
    }
    if (els.artviewOverlay) {
      els.artviewOverlay.addEventListener("click", function () {
        els.artviewOverlay.hidden = true;
        els.completeOverlay.hidden = false;
      });
    }
    if (els.againBtn) {
      els.againBtn.addEventListener("click", function () {
        ensureAudio();
        completeAgain();
      });
    }
    if (els.completeMenuBtn) {
      els.completeMenuBtn.addEventListener("click", function () {
        ensureAudio();
        showMenu();
      });
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("resize", function () {
      if (state.resizeRaf) cancelAnimationFrame(state.resizeRaf);
      state.resizeRaf = requestAnimationFrame(function () {
        state.resizeRaf = 0;
        if (state.phase === "playing") {
          if (layoutAndRender()) updateTimer();
        } else {
          render();
        }
      });
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (state.phase === "playing") {
          pauseTimer();
          saveState();
        }
      } else if (state.phase === "playing") {
        resumeTimer();
        updateTimer();
      }
    });
    window.addEventListener("pagehide", function () {
      if (state.phase === "playing") {
        pauseTimer();
        saveState();
      }
    });
    window.addEventListener("beforeunload", function () {
      if (state.phase === "playing") {
        pauseTimer();
        saveState();
      }
    });
    PP.onThemeChange(function () {
      if (state.phase === "playing") render();
    });
  }

  /* ---------------- 调试接口 ---------------- */

  function debugState() {
    return {
      phase: state.phase,
      artId: state.artId,
      difficulty: state.difficulty,
      cols: state.cols,
      rows: state.rows,
      total: state.cols * state.rows,
      placed: state.placed.size,
      tray: state.trayOrder.length,
      elapsed: getElapsed(),
      timerRunning: state.timerRunning,
      sound: state.sound,
      hint: state.hint ? state.hint.id : null,
      drags: Object.keys(state.drags).length,
      board: state.board,
      trayRect: state.tray,
      trayScale: state.trayLayout.scale,
      trayCols: state.trayLayout.cols,
      theme: PP.theme,
      complete: state.complete
    };
  }

  if (DEBUG) {
    window.__puzzle = {
      state: debugState,
      start: function (artId, pieces) { return startNew(artId || state.selectedArt, pieces || state.selectedDiff); },
      resume: function () { return resumeSaved(); },
      saved: function () { return loadSave(); },
      clearSave: removeSave,
      autoSave: saveState,
      render: render,
      place: function (id) { snapPiece(Number(id)); return debugState(); },
      placeMany: function (n) {
        var count = Number(n) || 0;
        for (var i = 0; i < count; i++) {
          if (!state.trayOrder.length) break;
          snapPiece(state.trayOrder[0]);
        }
        return debugState();
      },
      pieceCenter: function (id) {
        var p = state.trayLayout.pos[id];
        return p ? { x: p.cx, y: p.cy, scale: p.scale } : null;
      },
      target: function (id) {
        var piece = state.pieceById[id];
        return piece ? targetFor(piece) : null;
      },
      finish: function () { finish(); return debugState(); }
    };
  }

  /* ---------------- 启动 ---------------- */

  function init() {
    try {
      state.sound = localStorage.getItem(SOUND_KEY) !== "0";
    } catch (e) {
      state.sound = true;
    }
    state.selectedArt = todayArtId();
    state.selectedDiff = 72;
    updateSoundButton();
    buildMenu();
    selectArt(state.selectedArt);
    selectDiff(state.selectedDiff);
    updateContinueCard();
    bind();
    render();
    setInterval(updateTimer, 250);
  }

  init();
})();

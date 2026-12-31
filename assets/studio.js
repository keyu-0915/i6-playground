/* 涂鸦星球 —— 多指同时落笔的星书画布（Canvas 2D，矢量历史可撤销） */
(function () {
  "use strict";

  var PP = window.PP;
  var $ = PP.$;
  var TAU = Math.PI * 2;
  var WIDTHS = [0.28, 0.44, 0.68];
  var SIZE_NAMES = ["细", "中", "粗"];

  var PROMPTS = [
    "画一只住在月亮上的猫",
    "画你车窗外此刻的风景",
    "画一个只属于你的星座",
    "画我们家的周末",
    "画一棵会发光的树",
    "画一只戴墨镜的企鹅",
    "画一个不用排队的服务区",
    "画一个外星人第一次坐车",
    "画一只正在开车的水母",
    "画今晚的月亮（凭记忆）",
    "画一个能装下云朵的杯子",
    "画一只会唱歌的鲸鱼",
    "画你理想中的小岛",
    "画一只穿雨靴的恐龙",
  ];

  var artBg = $("#art-bg");
  var artCanvas = $("#art");
  var mirrorAxis = $("#mirrorAxis");
  var promptBtn = $("#promptBtn");
  var promptText = $("#promptText");
  var sizeBtn = $("#sizeBtn");
  var sizeLabel = $("#sizeLabel");
  var mirrorBtn = $("#mirrorBtn");
  var undoBtn = $("#undoBtn");
  var clearBtn = $("#clearBtn");
  var swatches = PP.$$(".swatch");
  var toolBtns = PP.$$(".tool");
  swatches.forEach(function (sw) {
    sw.dataset.name = sw.getAttribute("aria-label") || "";
  });

  var W = 0, H = 0, DPR = 1;
  var ctx = null;
  var bgCtx = null;
  var history = [];
  var active = new Map();
  var state = {
    color: "#fff6e8",
    tool: "neon",
    lastPaint: "neon",
    size: 1,
    mirror: false,
  };
  var promptIndex = 0;
  var clearArmed = false;
  var clearTimer = null;

  /* 浅色模式下换成纸上墨色；历史里保存的仍是原始色号，重绘时按当前主题映射 */
  var LIGHT_BRUSH = {
    "#fff6e8": "#2b3442",
    "#ffce6a": "#a9681a",
    "#ff8277": "#c4483e",
    "#ff7ab6": "#b83a79",
    "#b58cff": "#7052bd",
    "#75b8ff": "#2f74c4",
    "#68e6c2": "#178f76",
    "#c9f27a": "#6d941b",
  };
  var LIGHT_NAMES = {
    "#fff6e8": "墨蓝",
    "#ffce6a": "赭黄",
    "#ff8277": "朱砂",
    "#ff7ab6": "玫红",
    "#b58cff": "紫藤",
    "#75b8ff": "靛蓝",
    "#68e6c2": "松绿",
    "#c9f27a": "橄榄",
  };

  function paintColor(hex) {
    return PP.isLight() ? LIGHT_BRUSH[hex] || hex : hex;
  }

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  /* ============================================================
     背景：星图、点阵与很淡的轨道线
     ============================================================ */
  function paintBackground(g, w, h) {
    g.save();
    var light = PP.isLight();
    var base = g.createLinearGradient(0, 0, w * 0.35, h);
    if (light) {
      base.addColorStop(0, "#fbf7ee");
      base.addColorStop(0.48, "#f2ecdf");
      base.addColorStop(1, "#e8dfce");
    } else {
      base.addColorStop(0, "#0b1627");
      base.addColorStop(0.48, "#070e18");
      base.addColorStop(1, "#04070d");
    }
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    function blob(cx, cy, r, inner, outer) {
      var grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grd.addColorStop(0, inner);
      grd.addColorStop(1, outer);
      g.fillStyle = grd;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    blob(w * 0.14, h * 0.12, Math.max(w, h) * 0.55,
      light ? "rgba(111,168,205,.18)" : "rgba(46,96,132,.17)",
      light ? "rgba(111,168,205,0)" : "rgba(46,96,132,0)");
    blob(w * 0.86, h * 0.2, Math.max(w, h) * 0.5,
      light ? "rgba(198,150,210,.14)" : "rgba(110,64,148,.13)",
      light ? "rgba(198,150,210,0)" : "rgba(110,64,148,0)");
    blob(w * 0.56, h * 0.96, Math.max(w, h) * 0.42,
      light ? "rgba(123,184,160,.12)" : "rgba(38,104,92,.10)",
      light ? "rgba(123,184,160,0)" : "rgba(38,104,92,0)");

    var rem = PP.rem();
    g.save();
    g.strokeStyle = light ? "rgba(80,90,110,.10)" : "rgba(155,195,255,.055)";
    g.lineWidth = 1;
    var orbits = [
      { cx: w * 0.8, cy: h * 0.24, rx: h * 0.46, ry: h * 0.46 },
      { cx: w * 0.8, cy: h * 0.24, rx: h * 0.72, ry: h * 0.72 },
      { cx: w * 0.16, cy: h * 0.84, rx: h * 0.38, ry: h * 0.38 },
    ];
    for (var o = 0; o < orbits.length; o++) {
      g.beginPath();
      g.ellipse(orbits[o].cx, orbits[o].cy, orbits[o].rx, orbits[o].ry, 0, 0, TAU);
      g.stroke();
    }
    g.restore();

    var step = rem * 2.35;
    var dotR = Math.max(0.85, rem * 0.052);
    g.fillStyle = light ? "rgba(80,90,110,.10)" : "rgba(186,214,255,.10)";
    for (var y = step * 0.5; y < h; y += step) {
      for (var x = step * 0.5; x < w; x += step) {
        g.beginPath();
        g.arc(x, y, dotR, 0, TAU);
        g.fill();
      }
    }

    var starCount = clamp(Math.round((w * h) / 13500), 60, 230);
    for (var s = 0; s < starCount; s++) {
      var sx = Math.random() * w;
      var sy = Math.random() * h;
      var sr = 0.5 + Math.random() * 1.5;
      var sa = 0.22 + Math.random() * 0.55;
      g.fillStyle = light
        ? (Math.random() < 0.16
            ? "rgba(120,95,60," + (sa * 0.55).toFixed(3) + ")"
            : "rgba(70,85,110," + (sa * 0.55).toFixed(3) + ")")
        : (Math.random() < 0.16 ? "rgba(255,224,184," + sa + ")" : "rgba(206,226,255," + sa + ")");
      g.beginPath();
      g.arc(sx, sy, sr, 0, TAU);
      g.fill();
    }

    var bottom = g.createLinearGradient(0, h * 0.66, 0, h);
    if (light) {
      bottom.addColorStop(0, "rgba(90,70,40,0)");
      bottom.addColorStop(1, "rgba(90,70,40,.10)");
    } else {
      bottom.addColorStop(0, "rgba(2,5,9,0)");
      bottom.addColorStop(1, "rgba(2,5,9,.62)");
    }
    g.fillStyle = bottom;
    g.fillRect(0, h * 0.66, w, h * 0.34);
    g.restore();
  }

  /* ============================================================
     画笔纹理（种子化，可完整重绘）
     ============================================================ */
  function hash01(seed, a, b) {
    var h =
      Math.imul(seed | 0, 374761393) ^
      Math.imul(a | 0, 668265263) ^
      Math.imul(b | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function strokeWidth(stroke) {
    return PP.rem() * WIDTHS[stroke.size];
  }

  function withMirror(stroke, fn) {
    if (stroke.mirror) {
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      fn();
      ctx.restore();
    } else {
      fn();
    }
  }

  function dustDotPass(stroke, x, y, w, color) {
    ctx.save();
    ctx.globalCompositeOperation = PP.isLight() ? "source-over" : "lighter";
    ctx.fillStyle = PP.rgba(color, 0.18);
    ctx.beginPath();
    ctx.arc(x, y, w * 1.25, 0, TAU);
    ctx.fill();
    for (var i = 0; i < 9; i++) {
      var ang = hash01(stroke.seed, i, 11) * TAU;
      var rad = w * (0.5 + hash01(stroke.seed, i, 17) * 2.4);
      var px = x + Math.cos(ang) * rad;
      var py = y + Math.sin(ang) * rad;
      var pr = w * (0.1 + hash01(stroke.seed, i, 23) * 0.36);
      var pa = 0.35 + hash01(stroke.seed, i, 29) * 0.55;
      ctx.fillStyle = PP.rgba(color, pa);
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function dustSegmentPass(stroke, ax, ay, bx, by, seg) {
    var w = strokeWidth(stroke);
    var color = paintColor(stroke.color);
    var dx = bx - ax, dy = by - ay;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    ctx.save();
    ctx.globalCompositeOperation = PP.isLight() ? "source-over" : "lighter";
    ctx.lineCap = "round";
    ctx.strokeStyle = PP.rgba(color, 0.24);
    ctx.lineWidth = Math.max(1, w * 0.5);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    var count = clamp(Math.round(len / (w * 1.8)), 1, 9);
    for (var i = 0; i < count; i++) {
      var t = hash01(stroke.seed, seg, i * 7 + 1);
      var px = ax + dx * t + (hash01(stroke.seed, seg, i * 7 + 2) - 0.5) * w * 3.4;
      var py = ay + dy * t + (hash01(stroke.seed, seg, i * 7 + 3) - 0.5) * w * 3.4;
      var pr = w * (0.1 + hash01(stroke.seed, seg, i * 7 + 4) * 0.36);
      var pa = 0.32 + hash01(stroke.seed, seg, i * 7 + 5) * 0.58;
      ctx.fillStyle = PP.rgba(i % 4 === 0 ? "#ffffff" : color, pa);
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, TAU);
      ctx.fill();
      if (hash01(stroke.seed, seg, i * 7 + 6) > 0.76) {
        var s2 = w * (0.55 + hash01(stroke.seed, seg, i * 7 + 7) * 0.6);
        ctx.strokeStyle = PP.rgba(color, 0.55);
        ctx.lineWidth = Math.max(0.7, w * 0.06);
        ctx.beginPath();
        ctx.moveTo(px - s2, py);
        ctx.lineTo(px + s2, py);
        ctx.moveTo(px, py - s2);
        ctx.lineTo(px, py + s2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function neonDotPass(w, color, x, y) {
    ctx.save();
    ctx.globalCompositeOperation = PP.isLight() ? "source-over" : "lighter";
    ctx.shadowColor = color;
    ctx.shadowBlur = w * 2.2;
    ctx.fillStyle = PP.rgba(color, 0.36);
    ctx.beginPath();
    ctx.arc(x, y, w * 1.05, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = w * 0.8;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.62, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function neonSegmentPass(w, color, ax, ay, bx, by) {
    ctx.save();
    ctx.globalCompositeOperation = PP.isLight() ? "source-over" : "lighter";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = w * 2;
    ctx.strokeStyle = PP.rgba(color, 0.30);
    ctx.lineWidth = w * 2.15;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.shadowBlur = w * 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  }

  function chalkDotPass(stroke, w, color, x, y) {
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.62, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.4;
    for (var i = 0; i < 9; i++) {
      var ang = hash01(stroke.seed, i, 41) * TAU;
      var rad = w * (0.3 + hash01(stroke.seed, i, 43) * 1.5);
      ctx.beginPath();
      ctx.arc(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad, w * 0.12, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function chalkSegmentPass(stroke, w, color, ax, ay, bx, by, seg) {
    var dx = bx - ax, dy = by - ay;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    for (var pass = 0; pass < 3; pass++) {
      var off = (hash01(stroke.seed, seg, pass + 11) - 0.5) * w * 0.6;
      var j1 = (hash01(stroke.seed, seg, pass + 21) - 0.5) * w * 0.4;
      var j2 = (hash01(stroke.seed, seg, pass + 31) - 0.5) * w * 0.4;
      ctx.globalAlpha = pass === 0 ? 0.82 : 0.3;
      ctx.lineWidth = w * (pass === 0 ? 0.72 : 0.38);
      ctx.beginPath();
      ctx.moveTo(ax + nx * off + j1, ay + ny * off + j1 * 0.4);
      ctx.lineTo(bx + nx * off + j2, by + ny * off + j2 * 0.4);
      ctx.stroke();
    }
    var grains = clamp(Math.round(len / (w * 0.8)), 1, 10);
    for (var g = 0; g < grains; g++) {
      var t = hash01(stroke.seed, seg, g * 5 + 3);
      var px = ax + dx * t + (hash01(stroke.seed, seg, g * 5 + 4) - 0.5) * w * 2.6;
      var py = ay + dy * t + (hash01(stroke.seed, seg, g * 5 + 5) - 0.5) * w * 2.6;
      ctx.globalAlpha = 0.22 + hash01(stroke.seed, seg, g * 5 + 6) * 0.35;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, w * (0.06 + hash01(stroke.seed, seg, g * 5 + 7) * 0.1), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function eraserDotPass(w, x, y) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,1)";
    ctx.beginPath();
    ctx.arc(x, y, w * 1.25, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function eraserSegmentPass(w, ax, ay, bx, by) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.lineWidth = w * 2.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  }

  function drawDot(stroke, x, y) {
    withMirror(stroke, function () {
      var w = strokeWidth(stroke);
      if (stroke.tool === "eraser") return eraserDotPass(w, x, y);
      var col = paintColor(stroke.color);
      if (stroke.tool === "dust") return dustDotPass(stroke, x, y, w, col);
      if (stroke.tool === "chalk") return chalkDotPass(stroke, w, col, x, y);
      neonDotPass(w, col, x, y);
    });
  }

  function drawSegment(stroke, ax, ay, bx, by, seg) {
    withMirror(stroke, function () {
      var w = strokeWidth(stroke);
      if (stroke.tool === "eraser") return eraserSegmentPass(w, ax, ay, bx, by);
      if (stroke.tool === "dust") return dustSegmentPass(stroke, ax, ay, bx, by, seg);
      var col = paintColor(stroke.color);
      if (stroke.tool === "chalk") return chalkSegmentPass(stroke, w, col, ax, ay, bx, by, seg);
      neonSegmentPass(w, col, ax, ay, bx, by);
    });
  }

  function renderDot(stroke, pt) {
    drawDot(stroke, pt[0] * W, pt[1] * H);
  }
  function renderSegment(stroke, seg) {
    var a = stroke.points[seg];
    var b = stroke.points[seg + 1];
    if (!b) return;
    drawSegment(stroke, a[0] * W, a[1] * H, b[0] * W, b[1] * H, seg);
  }
  function renderStrokeFull(stroke) {
    var pts = stroke.points;
    if (!pts.length) return;
    renderDot(stroke, pts[0]);
    for (var i = 1; i < pts.length; i++) renderSegment(stroke, i - 1);
  }

  function clearCanvas() {
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, artCanvas.width, artCanvas.height);
    ctx.restore();
  }
  function redrawAll() {
    clearCanvas();
    for (var i = 0; i < history.length; i++) renderStrokeFull(history[i]);
  }

  /* ============================================================
     画布尺寸
     ============================================================ */
  function resizeCanvases() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var cap = Math.min(1.4, Math.sqrt(4000000 / Math.max(1, w * h)));
    var a = PP.fitCanvas(artCanvas, cap);
    var b = PP.fitCanvas(artBg, cap);
    W = a.w;
    H = a.h;
    DPR = a.dpr;
    ctx = a.ctx;
    bgCtx = b.ctx;
    active.clear();
    paintBackground(bgCtx, W, H);
    redrawAll();
    syncActions();
  }

  /* ============================================================
     绘制输入
     ============================================================ */
  function addPoint(stroke, clientX, clientY) {
    var nx = clamp(clientX / W, 0, 1);
    var ny = clamp(clientY / H, 0, 1);
    var last = stroke.points[stroke.points.length - 1];
    var dx = (nx - last[0]) * W;
    var dy = (ny - last[1]) * H;
    var minStep = Math.max(1.1, PP.rem() * 0.055);
    if (dx * dx + dy * dy < minStep * minStep) return;
    stroke.points.push([nx, ny]);
    renderSegment(stroke, stroke.points.length - 2);
  }

  function beginStroke(e) {
    var nx = clamp(e.clientX / W, 0, 1);
    var ny = clamp(e.clientY / H, 0, 1);
    var stroke = {
      tool: state.tool,
      color: state.color,
      size: state.size,
      seed: (Math.random() * 0x7fffffff) | 0,
      mirror: state.mirror,
      points: [[nx, ny]],
    };
    history.push(stroke);
    active.set(e.pointerId, stroke);
    renderDot(stroke, stroke.points[0]);
    disarmClear();
    syncActions();
  }

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target !== artCanvas) return;
    e.preventDefault();
    try {
      artCanvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    beginStroke(e);
  }

  function onPointerMove(e) {
    var stroke = active.get(e.pointerId);
    if (!stroke) return;
    var list = null;
    if (typeof e.getCoalescedEvents === "function") {
      try {
        list = e.getCoalescedEvents();
      } catch (err) {
        list = null;
      }
    }
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) addPoint(stroke, list[i].clientX, list[i].clientY);
    } else {
      addPoint(stroke, e.clientX, e.clientY);
    }
  }

  function onPointerUp(e) {
    var stroke = active.get(e.pointerId);
    if (!stroke) return;
    if (e.type === "pointerup") addPoint(stroke, e.clientX, e.clientY);
    active.delete(e.pointerId);
    syncActions();
  }

  /* ============================================================
     工具栏
     ============================================================ */
  function syncTools() {
    toolBtns.forEach(function (btn) {
      var on = btn.dataset.tool === state.tool;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    swatches.forEach(function (sw) {
      var on = sw.dataset.color === state.color;
      sw.classList.toggle("on", on);
      sw.setAttribute("aria-pressed", on ? "true" : "false");
      sw.style.setProperty("--sw", paintColor(sw.dataset.color));
      sw.setAttribute("aria-label", PP.isLight()
        ? (LIGHT_NAMES[sw.dataset.color] || sw.dataset.name)
        : sw.dataset.name);
    });
    artCanvas.style.cursor = state.tool === "eraser" ? "cell" : "crosshair";
  }

  function syncActions() {
    undoBtn.disabled = history.length === 0 || active.size > 0;
    clearBtn.disabled = history.length === 0 || active.size > 0;
    mirrorBtn.classList.toggle("is-on", state.mirror);
    mirrorBtn.setAttribute("aria-pressed", state.mirror ? "true" : "false");
    mirrorAxis.hidden = !state.mirror;
    sizeLabel.textContent = SIZE_NAMES[state.size];
  }

  function selectColor(hex) {
    state.color = hex;
    if (state.tool === "eraser") {
      state.tool = state.lastPaint;
    }
    syncTools();
  }

  function disarmClear() {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
    if (!clearArmed) return;
    clearArmed = false;
    clearBtn.textContent = "清空";
    clearBtn.classList.remove("danger");
  }

  function bind() {
    artCanvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", function () {
      active.clear();
      syncActions();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        active.clear();
        syncActions();
      }
    });
    artCanvas.addEventListener("contextmenu", function (e) {
      e.preventDefault();
    });

    swatches.forEach(function (sw) {
      sw.addEventListener("click", function () {
        selectColor(sw.dataset.color);
      });
    });

    toolBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tool = btn.dataset.tool;
        if (state.tool !== "eraser") state.lastPaint = state.tool;
        syncTools();
      });
    });

    sizeBtn.addEventListener("click", function () {
      state.size = (state.size + 1) % 3;
      syncActions();
      PP.toast("线宽 · " + SIZE_NAMES[state.size], 1100);
    });

    mirrorBtn.addEventListener("click", function () {
      state.mirror = !state.mirror;
      syncActions();
      PP.toast(state.mirror ? "镜像已开启 · 左右对称" : "镜像已关闭", 1400);
    });

    undoBtn.addEventListener("click", function () {
      if (active.size > 0) {
        PP.toast("先松手，再撤销");
        return;
      }
      if (!history.length) return;
      history.pop();
      disarmClear();
      redrawAll();
      syncActions();
    });

    clearBtn.addEventListener("click", function () {
      if (active.size > 0) {
        PP.toast("先松手，再清空");
        return;
      }
      if (!history.length) {
        PP.toast("画布已经空了");
        return;
      }
      if (!clearArmed) {
        clearArmed = true;
        clearBtn.textContent = "再点清空";
        clearBtn.classList.add("danger");
        clearTimer = setTimeout(disarmClear, 2600);
        return;
      }
      disarmClear();
      history = [];
      redrawAll();
      syncActions();
      PP.toast("画布已清空");
    });

    promptBtn.addEventListener("click", function () {
      var next = promptIndex;
      while (next === promptIndex) next = Math.floor(Math.random() * PROMPTS.length);
      promptIndex = next;
      promptText.textContent = PROMPTS[promptIndex];
      promptBtn.classList.remove("bump");
      void promptBtn.offsetWidth;
      promptBtn.classList.add("bump");
      promptBtn.setAttribute("aria-label", "换一个画题，当前：" + PROMPTS[promptIndex]);
    });

    var resizeRaf = 0;
    window.addEventListener("resize", function () {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        resizeCanvases();
      });
    });
  }

  function init() {
    resizeCanvases();
    bind();
    syncTools();
    syncActions();
    promptText.textContent = PROMPTS[promptIndex];
    promptBtn.setAttribute("aria-label", "换一个画题，当前：" + PROMPTS[promptIndex]);
    PP.onThemeChange(function () {
      resizeCanvases();
      syncTools();
      syncActions();
    });
    if (/[?&]debug=1/.test(location.search)) {
      window.__studio = {
        state: function () {
          return {
            strokes: history.length,
            active: active.size,
            tool: state.tool,
            color: state.color,
            size: state.size,
            mirror: state.mirror,
            armed: clearArmed,
            undoDisabled: undoBtn.disabled,
            W: W,
            H: H,
            dpr: DPR,
          };
        },
      };
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

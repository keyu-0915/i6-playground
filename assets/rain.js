/* 雨夜收音机 —— Canvas 天气画面 + Web Audio 实时合成声景 */
(function () {
  "use strict";

  var PP = window.PP;
  var $ = PP.$;
  var TAU = Math.PI * 2;

  var SCENE_META = {
    rain: { no: "NO. 01 · RAIN", title: "雨夜", line: "把雨声调大，把今天调小。", en: "RAIN" },
    waves: { no: "NO. 02 · TIDE", title: "潮汐", line: "潮水一来一回，把念头也带走。", en: "TIDE" },
    fire: { no: "NO. 03 · EMBER", title: "篝火", line: "火很慢，夜很长，不用急着想什么。", en: "EMBER" },
    forest: { no: "NO. 04 · PINES", title: "松风", line: "风穿过松林，虫鸣像远处的星。", en: "PINES" },
  };

  var canvas = $("#scene");
  var veil = $("#veil");
  var caption = $("#caption");
  var sceneNo = $("#sceneNo");
  var sceneTitle = $("#sceneTitle");
  var sceneLine = $("#sceneLine");
  var soundBtn = $("#soundBtn");
  var soundLabel = $("#soundLabel");
  var soundInvite = $("#soundInvite");
  var volumeEl = $("#volume");
  var timerLeft = $("#timerLeft");
  var sceneTabs = PP.$$(".scene-tab");
  var timerChips = PP.$$(".tchip");

  var state = {
    scene: "rain",
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    sceneObj: null,
    switching: false,
  };

  /* ============================================================
     scene helpers
     ============================================================ */

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  function C(dark, light) {
    return PP.isLight() ? light : dark;
  }

  function makeGlowSprite(stops, size) {
    size = size || 128;
    var c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    var g = c.getContext("2d");
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (var i = 0; i < stops.length; i++) grd.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function createStars(w, count, maxY) {
    var arr = [];
    var rnd = Math.random;
    for (var i = 0; i < count; i++) {
      arr.push({
        x: rnd() * w,
        y: rnd() * maxY,
        r: 0.45 + rnd() * 1.2,
        a: 0.2 + rnd() * 0.6,
        ph: rnd() * TAU,
        sp: 0.4 + rnd() * 1.1,
        warm: rnd() < 0.14,
      });
    }
    return arr;
  }

  function drawStars(ctx, stars, t) {
    var light = PP.isLight();
    ctx.save();
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.6 + 0.4 * Math.sin(t * s.sp + s.ph);
      var a = s.a * tw * (light ? 0.5 : 1);
      ctx.fillStyle = light
        ? (s.warm ? "#9a7a55" : "#74829b")
        : (s.warm ? "#ffe1b6" : "#d8e7ff");
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.r > 1.25) {
        ctx.globalAlpha = a * 0.13;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 2.8, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPine(ctx, x, baseY, height, width, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x - width * 0.035, baseY - height * 0.24, width * 0.07, height * 0.24);
    var top = baseY - height;
    for (var i = 0; i < 4; i++) {
      var ty = top + height * 0.16 * i;
      var hw = width * (0.2 + 0.17 * i);
      ctx.beginPath();
      ctx.moveTo(x, ty);
      ctx.lineTo(x + hw, ty + height * 0.3);
      ctx.lineTo(x - hw, ty + height * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawMoon(ctx, x, y, r, crescent, coverColor) {
    var light = PP.isLight();
    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    var glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 5);
    if (light) {
      glow.addColorStop(0, "rgba(255,248,225,.7)");
      glow.addColorStop(0.35, "rgba(255,240,205,.3)");
      glow.addColorStop(1, "rgba(255,240,205,0)");
    } else {
      glow.addColorStop(0, "rgba(205,228,255,.24)");
      glow.addColorStop(0.35, "rgba(160,200,255,.10)");
      glow.addColorStop(1, "rgba(120,170,255,0)");
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 5, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = light ? "rgba(255,251,235,.98)" : "rgba(242,240,228,.94)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = light ? "rgba(130,130,115,.18)" : "rgba(166,178,194,.18)";
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.18, r * 0.24, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.22, y + r * 0.26, r * 0.17, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.28, y - r * 0.3, r * 0.1, 0, TAU);
    ctx.fill();

    if (crescent) {
      ctx.fillStyle = light ? "#dfe9ec" : (coverColor || "#08131d");
      ctx.beginPath();
      ctx.arc(x + r * 0.42, y - r * 0.12, r * 0.94, 0, TAU);
      ctx.fill();
    }
  }

  function drawRipples(ctx, ripples, t, w, h, ellipse) {
    var light = PP.isLight();
    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    ctx.lineCap = "round";
    for (var i = ripples.length - 1; i >= 0; i--) {
      var rp = ripples[i];
      /* rAF 的时间戳可能比刚刚发生的 pointerdown 略早，先钳到 0，避免负半径 */
      var age = Math.max(0, t - rp.start);
      if (age > rp.life) {
        ripples.splice(i, 1);
        continue;
      }
      var p = age / rp.life;
      for (var k = 0; k < 3; k++) {
        var rr = (p + k * 0.16) * rp.maxR;
        var a = (1 - p) * (0.34 - k * 0.085);
        if (a <= 0.01) continue;
        ctx.strokeStyle = light
          ? "rgba(70,100,120," + Math.min(0.8, a * 1.8).toFixed(3) + ")"
          : "rgba(188,224,255," + a.toFixed(3) + ")";
        ctx.lineWidth = 1.5 - k * 0.3;
        ctx.beginPath();
        if (ellipse) {
          ctx.save();
          ctx.translate(rp.x, rp.y);
          ctx.scale(1, 0.3);
          ctx.arc(0, 0, rr, 0, TAU);
          ctx.restore();
        } else {
          ctx.arc(rp.x, rp.y, rr, 0, TAU);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ============================================================
     NO. 01 雨夜
     ============================================================ */
  function makeRainScene(ctx, w, h) {
    var rnd = Math.random;
    var light = PP.isLight();
    var skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, C("#0c1c27", "#d7e3e9"));
    skyGrad.addColorStop(0.5, C("#07131b", "#e8eff1"));
    skyGrad.addColorStop(1, C("#02070a", "#f6f2e9"));
    var warmHaze = ctx.createRadialGradient(w * 0.69, h * 0.69, 0, w * 0.69, h * 0.69, h * 0.55);
    warmHaze.addColorStop(0, C("rgba(255,167,94,.13)", "rgba(255,183,128,.30)"));
    warmHaze.addColorStop(0.45, C("rgba(255,140,84,.05)", "rgba(255,170,120,.12)"));
    warmHaze.addColorStop(1, C("rgba(255,140,84,0)", "rgba(255,170,120,0)"));
    var bottomFog = ctx.createLinearGradient(0, h * 0.62, 0, h);
    bottomFog.addColorStop(0, C("rgba(5,15,21,0)", "rgba(110,130,140,0)"));
    bottomFog.addColorStop(1, C("rgba(5,15,21,.45)", "rgba(110,130,140,.28)"));

    var warmSprite = makeGlowSprite([
      [0, C("rgba(255,197,136,.9)", "rgba(255,182,120,.62)")],
      [0.32, C("rgba(255,176,110,.38)", "rgba(255,170,110,.24)")],
      [1, C("rgba(255,160,95,0)", "rgba(255,160,95,0)")],
    ]);
    var coolSprite = makeGlowSprite([
      [0, C("rgba(160,203,255,.8)", "rgba(120,160,190,.45)")],
      [0.32, C("rgba(130,180,250,.28)", "rgba(120,160,190,.16)")],
      [1, C("rgba(110,160,240,0)", "rgba(110,160,190,0)")],
    ]);
    var beadSprite = makeGlowSprite([
      [0, C("rgba(228,244,255,.82)", "rgba(95,120,135,.62)")],
      [0.24, C("rgba(184,220,245,.45)", "rgba(95,120,135,.3)")],
      [0.7, C("rgba(100,155,185,.13)", "rgba(95,120,135,.1)")],
      [1, C("rgba(80,130,160,0)", "rgba(95,120,135,0)")],
    ], 96);

    var dropsBack = [];
    var dropsFront = [];
    var total = clamp(Math.round((w * h) / 3900), 150, 620);
    for (var i = 0; i < total; i++) {
      var front = i % 4 === 0;
      var len = front ? 16 + rnd() * 36 : 7 + rnd() * 25;
      var vy = len * (front ? 23 : 17) * (0.85 + rnd() * 0.35);
      var d = {
        x: rnd() * (w + 240) - 80,
        y: rnd() * (h + 120) - 60,
        len: len,
        vy: vy,
        vx: -vy * 0.2,
        w: front ? 1.4 + rnd() * 1.3 : 0.6 + rnd() * 1.0,
        a: front ? 0.13 + rnd() * 0.22 : 0.07 + rnd() * 0.17,
      };
      (front ? dropsFront : dropsBack).push(d);
    }

    var bokeh = [];
    for (i = 0; i < 16; i++) {
      bokeh.push({
        x: rnd(),
        y: 0.1 + rnd() * 0.7,
        r: h * (0.03 + rnd() * 0.11),
        a: 0.10 + rnd() * 0.22,
        warm: rnd() < 0.58,
        ph: rnd() * TAU,
        sp: 0.1 + rnd() * 0.3,
      });
    }

    var beads = [];
    for (i = 0; i < 18; i++) {
      beads.push({
        x: rnd() * w,
        y: rnd() * h,
        r: h * (0.004 + rnd() * 0.0075),
        vy: h * (0.004 + rnd() * 0.016),
        ph: rnd() * TAU,
      });
    }

    var ripples = [];

    function updateDrops(list, dt) {
      for (var j = 0; j < list.length; j++) {
        var d = list[j];
        d.y += d.vy * dt;
        d.x += d.vx * dt;
        if (d.y > h + 30 || d.x < -80) {
          d.x = rnd() * (w + 240) - 30;
          d.y = -d.len - rnd() * 100;
        }
      }
    }

    function draw(t, dt) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = warmHaze;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      for (var b = 0; b < bokeh.length; b++) {
        var bk = bokeh[b];
        var bx = (bk.x + Math.sin(t * bk.sp + bk.ph) * 0.012) * w;
        var by = bk.y * h;
        var br = bk.r * (0.86 + 0.14 * Math.sin(t * bk.sp * 0.7 + bk.ph));
        ctx.globalAlpha = bk.a * (0.72 + 0.28 * Math.sin(t * 0.33 + bk.ph));
        ctx.drawImage(bk.warm ? warmSprite : coolSprite, bx - br, by - br, br * 2, br * 2);
      }
      ctx.restore();

      updateDrops(dropsBack, dt);
      updateDrops(dropsFront, dt);

      ctx.save();
      ctx.strokeStyle = C("#cfe7ff", "#5f7688");
      ctx.lineCap = "round";
      for (var pass = 0; pass < 2; pass++) {
        var list = pass === 0 ? dropsBack : dropsFront;
        for (var j = 0; j < list.length; j++) {
          var d = list[j];
          ctx.globalAlpha = d.a;
          ctx.lineWidth = d.w;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - d.len * 0.2, d.y + d.len);
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.save();
      for (var k = 0; k < beads.length; k++) {
        var bd = beads[k];
        var slide = 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.32 + bd.ph));
        bd.y += bd.vy * slide * dt;
        bd.x += Math.sin(t * 0.6 + bd.ph) * 1.6 * dt;
        if (bd.y > h + 24) {
          bd.y = -20;
          bd.x = rnd() * w;
        }
        ctx.globalAlpha = 0.82;
        ctx.drawImage(beadSprite, bd.x - bd.r * 0.86, bd.y - bd.r, bd.r * 1.72, bd.r * 2);
      }
      ctx.restore();

      drawRipples(ctx, ripples, t, w, h, false);

      ctx.fillStyle = bottomFog;
      ctx.fillRect(0, h * 0.62, w, h * 0.38);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function tap(x, y) {
      ripples.push({
        x: x,
        y: y,
        start: performance.now() / 1000,
        life: 2.3,
        maxR: Math.min(w, h) * 0.11,
      });
      if (ripples.length > 6) ripples.shift();
    }

    return { draw: draw, tap: tap };
  }

  /* ============================================================
     NO. 02 潮汐
     ============================================================ */
  function makeWavesScene(ctx, w, h) {
    var light = PP.isLight();
    var horizon = Math.round(h * 0.56);
    var skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
    skyGrad.addColorStop(0, C("#030a14", "#c8dbe6"));
    skyGrad.addColorStop(0.5, C("#09192c", "#dfeaf0"));
    skyGrad.addColorStop(1, C("#15283b", "#f4efe3"));
    var seaGrad = ctx.createLinearGradient(0, horizon, 0, h);
    seaGrad.addColorStop(0, C("#0b202b", "#a9c9d2"));
    seaGrad.addColorStop(0.4, C("#071721", "#7fa9b4"));
    seaGrad.addColorStop(1, C("#02070b", "#5d8793"));
    var hazeGrad = ctx.createLinearGradient(0, horizon - h * 0.07, 0, horizon + h * 0.05);
    hazeGrad.addColorStop(0, C("rgba(170,205,235,0)", "rgba(255,255,255,0)"));
    hazeGrad.addColorStop(0.55, C("rgba(175,210,238,.12)", "rgba(255,255,255,.35)"));
    hazeGrad.addColorStop(1, C("rgba(150,190,220,0)", "rgba(255,255,255,0)"));

    var starCount = clamp(Math.round((w * h) / 11000), 70, 250);
    var stars = createStars(w, starCount, horizon * 0.92);
    var moon = { x: w * 0.76, y: h * 0.23, r: Math.min(w, h) * 0.05 };

    var bands = light
      ? [
          { f: 0.14, amp: 0.010, cyc: 1.65, spd: 0.42, ph: 0.3, top: "rgba(214,235,240,.78)", bot: "rgba(130,175,186,.78)" },
          { f: 0.29, amp: 0.015, cyc: 1.4, spd: 0.52, ph: 1.7, top: "rgba(190,222,229,.82)", bot: "rgba(104,152,165,.82)" },
          { f: 0.47, amp: 0.019, cyc: 1.15, spd: 0.62, ph: 2.8, top: "rgba(164,205,215,.86)", bot: "rgba(82,130,144,.86)" },
          { f: 0.67, amp: 0.023, cyc: 0.95, spd: 0.55, ph: 0.9, top: "rgba(138,186,198,.9)", bot: "rgba(64,110,124,.9)" },
          { f: 0.88, amp: 0.028, cyc: 0.78, spd: 0.45, ph: 2.2, top: "rgba(112,163,177,.94)", bot: "rgba(46,90,104,.94)" },
        ]
      : [
          { f: 0.14, amp: 0.010, cyc: 1.65, spd: 0.42, ph: 0.3, top: "rgba(50,106,128,.60)", bot: "rgba(8,25,35,.74)" },
          { f: 0.29, amp: 0.015, cyc: 1.4, spd: 0.52, ph: 1.7, top: "rgba(42,94,116,.64)", bot: "rgba(7,22,32,.78)" },
          { f: 0.47, amp: 0.019, cyc: 1.15, spd: 0.62, ph: 2.8, top: "rgba(35,82,104,.70)", bot: "rgba(5,18,27,.82)" },
          { f: 0.67, amp: 0.023, cyc: 0.95, spd: 0.55, ph: 0.9, top: "rgba(28,71,92,.76)", bot: "rgba(4,14,21,.86)" },
          { f: 0.88, amp: 0.028, cyc: 0.78, spd: 0.45, ph: 2.2, top: "rgba(22,59,78,.84)", bot: "rgba(2,8,12,.92)" },
        ];
    for (var bi = 0; bi < bands.length; bi++) {
      var b = bands[bi];
      b.baseY = horizon + (h - horizon) * b.f;
      var g = ctx.createLinearGradient(0, b.baseY, 0, h);
      g.addColorStop(0, b.top);
      g.addColorStop(1, b.bot);
      b.grad = g;
    }

    var ripples = [];

    function waveY(band, x, t) {
      return (
        band.baseY +
        Math.sin((x / w) * TAU * band.cyc + t * band.spd + band.ph) * h * band.amp +
        Math.sin((x / w) * TAU * band.cyc * 2.2 - t * band.spd * 0.55 + band.ph * 1.6) * h * band.amp * 0.34
      );
    }

    function draw(t, dt) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizon);

      drawStars(ctx, stars, t);
      drawMoon(ctx, moon.x, moon.y, moon.r, false);

      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizon, w, h - horizon);

      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, horizon - h * 0.07, w, h * 0.12);

      /* 月光在水面上的光路：从地平线向近处展开 */
      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      var moonPath = ctx.createLinearGradient(0, horizon, 0, h);
      moonPath.addColorStop(0, C("rgba(182,214,246,.14)", "rgba(255,252,235,.45)"));
      moonPath.addColorStop(0.45, C("rgba(138,178,226,.06)", "rgba(255,252,235,.22)"));
      moonPath.addColorStop(1, C("rgba(120,160,220,0)", "rgba(255,252,235,0)"));
      ctx.fillStyle = moonPath;
      ctx.beginPath();
      ctx.moveTo(moon.x - moon.r * 0.72, horizon);
      ctx.lineTo(moon.x + moon.r * 0.72, horizon);
      ctx.lineTo(moon.x + moon.r * 2.5, h);
      ctx.lineTo(moon.x - moon.r * 2.5, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      for (var i = 0; i < 36; i++) {
        var f = i / 35;
        var gy = horizon + Math.pow(f, 1.28) * (h - horizon) * 0.8;
        var width = moon.r * (1.55 - f * 1.0) * (0.55 + 0.45 * Math.sin(t * 1.1 + i * 2.1));
        var a = 0.09 + 0.09 * Math.sin(t * 1.4 + i * 1.8);
        if (a < 0) a = 0;
        ctx.globalAlpha = a;
        ctx.fillStyle = C("#bcdcf8", "#fff7da");
        ctx.beginPath();
        ctx.ellipse(
          moon.x + Math.sin(t * 0.6 + i * 1.9) * moon.r * 0.85,
          gy,
          Math.abs(width) * 0.95,
          1.2 + f * 2,
          0,
          0,
          TAU
        );
        ctx.fill();
      }
      ctx.restore();

      var step = Math.max(8, w / 170);
      for (var k = 0; k < bands.length; k++) {
        var band = bands[k];
        ctx.beginPath();
        ctx.moveTo(0, waveY(band, 0, t));
        for (var x = step; x <= w + step; x += step) {
          ctx.lineTo(x, waveY(band, Math.min(x, w), t));
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fillStyle = band.grad;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, waveY(band, 0, t));
        for (x = step; x <= w + step; x += step) {
          ctx.lineTo(x, waveY(band, Math.min(x, w), t));
        }
        ctx.strokeStyle = C("rgba(186,228,245,.15)", "rgba(255,255,255,.4)");
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      drawRipples(ctx, ripples, t, w, h, true);
    }

    function tap(x, y) {
      ripples.push({
        x: clamp(x, 20, w - 20),
        y: Math.max(y, horizon + h * 0.05),
        start: performance.now() / 1000,
        life: 2.8,
        maxR: Math.min(w, h) * 0.15,
      });
      if (ripples.length > 6) ripples.shift();
    }

    return { draw: draw, tap: tap };
  }

  /* ============================================================
     NO. 03 篝火
     ============================================================ */
  function makeFireScene(ctx, w, h) {
    var rnd = Math.random;
    var light = PP.isLight();
    var horizon = h * 0.72;
    var fire = { x: w * 0.5, baseY: h * 0.8, size: h * 0.3, kick: 0 };

    var skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
    skyGrad.addColorStop(0, C("#03060f", "#ecd6ba"));
    skyGrad.addColorStop(0.55, C("#081120", "#f0ddc2"));
    skyGrad.addColorStop(0.86, C("#171627", "#f6e6cd"));
    skyGrad.addColorStop(1, C("#2a1b26", "#fbf0dd"));
    var groundGrad = ctx.createLinearGradient(0, horizon, 0, h);
    groundGrad.addColorStop(0, C("#0c1118", "#8a7560"));
    groundGrad.addColorStop(0.35, C("#081012", "#6b5a4a"));
    groundGrad.addColorStop(1, C("#020506", "#463c33"));

    var starCount = clamp(Math.round((w * h) / 9000), 70, 240);
    var stars = createStars(w, starCount, horizon * 0.95);

    function makeRidge(seed, baseY, amp, points, color) {
      var r = PP.rng(seed);
      var p = new Path2D();
      p.moveTo(-20, h);
      p.lineTo(-20, baseY + amp * 0.2);
      var step = (w + 40) / (points - 1);
      for (var i = 0; i < points; i++) {
        var x = -20 + i * step;
        var y = baseY - Math.pow(r(), 1.7) * amp - Math.sin(i * 1.71) * amp * 0.12;
        p.lineTo(x, y);
      }
      p.lineTo(w + 20, baseY + amp * 0.2);
      p.lineTo(w + 20, h);
      p.closePath();
      return { path: p, color: color };
    }
    var ridges = [
      makeRidge(101, horizon - h * 0.025, h * 0.1, 26, C("#131e2b", "#a08a72")),
      makeRidge(202, horizon + h * 0.006, h * 0.055, 34, C("#0b131c", "#7b6a58")),
    ];

    var bgTrees = [];
    var bet = PP.rng(7719);
    var bgCount = clamp(Math.round(w / 150), 12, 30);
    for (var ti = 0; ti < bgCount; ti++) {
      var bh = h * (0.16 + bet() * 0.15);
      bgTrees.push({
        x: bet() * w,
        baseY: horizon + h * 0.03,
        height: bh,
        width: bh * (0.4 + bet() * 0.14),
        color: C("#071412", "#5f6f5e"),
      });
    }

    var fgTrees = [];
    var fet = PP.rng(4421);
    for (ti = 0; ti < 9; ti++) {
      var left = ti % 2 === 0;
      var fh = h * (0.38 + fet() * 0.23);
      var fx = left ? fet() * w * 0.22 + h * 0.01 : w - fet() * w * 0.22 - h * 0.01;
      fgTrees.push({
        x: fx,
        baseY: h * 0.97,
        height: fh,
        width: fh * (0.38 + fet() * 0.14),
        color: C("#020706", "#35473c"),
      });
    }

    var embers = [];
    function spawnEmbers(n, ox, oy, burst) {
      for (var j = 0; j < n; j++) {
        var life = 1.3 + rnd() * 2.5;
        embers.push({
          x: (ox === undefined ? fire.x : ox) + (rnd() - 0.5) * fire.size * (burst ? 0.55 : 0.36),
          y: (oy === undefined ? fire.baseY - fire.size * 0.24 : oy) - rnd() * fire.size * 0.2,
          vx: (rnd() - 0.5) * fire.size * (burst ? 1.0 : 0.32),
          vy: -fire.size * (burst ? 0.25 + rnd() * 0.9 : 0.12 + rnd() * 0.42),
          life: life,
          maxLife: life,
          r: 0.7 + rnd() * 1.8,
          ph: rnd() * TAU,
        });
      }
      if (embers.length > 130) embers.splice(0, embers.length - 130);
    }
    for (var ei = 0; ei < 36; ei++) {
      var elife = 0.3 + rnd() * 2.7;
      embers.push({
        x: fire.x + (rnd() - 0.5) * fire.size * 0.5,
        y: fire.baseY - fire.size * (0.1 + rnd() * 0.85),
        vx: (rnd() - 0.5) * fire.size * 0.25,
        vy: -fire.size * (0.12 + rnd() * 0.4),
        life: elife,
        maxLife: elife,
        r: 0.7 + rnd() * 1.7,
        ph: rnd() * TAU,
      });
    }

    function drawFlame(baseY, fw, fh, t, phase, c0, c1, c2, alpha) {
      var sway = Math.sin(t * 3.2 + phase) * fw * 0.16 + Math.sin(t * 5.2 + phase * 2.1) * fw * 0.075;
      var tipX = fire.x + sway;
      var tipY = baseY - fh * (0.84 + 0.14 * Math.sin(t * 4.4 + phase) + fire.kick * 0.12);
      var g = ctx.createLinearGradient(0, baseY, 0, baseY - fh);
      g.addColorStop(0, c0);
      g.addColorStop(0.55, c1);
      g.addColorStop(1, c2);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(fire.x - fw * 0.5, baseY);
      ctx.bezierCurveTo(fire.x - fw * 0.64, baseY - fh * 0.24, fire.x - fw * 0.34, baseY - fh * 0.42, fire.x - fw * 0.23 + sway * 0.35, baseY - fh * 0.62);
      ctx.bezierCurveTo(fire.x - fw * 0.16 + sway * 0.7, baseY - fh * 0.8, tipX, tipY, tipX, tipY);
      ctx.bezierCurveTo(fire.x + fw * 0.1 + sway * 0.62, baseY - fh * 0.78, fire.x + fw * 0.21 + sway * 0.3, baseY - fh * 0.57, fire.x + fw * 0.31 + sway * 0.25, baseY - fh * 0.41);
      ctx.bezierCurveTo(fire.x + fw * 0.53, baseY - fh * 0.25, fire.x + fw * 0.55, baseY - fh * 0.1, fire.x + fw * 0.5, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function draw(t, dt) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      fire.kick *= Math.exp(-dt * 2.4);

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);
      drawStars(ctx, stars, t);

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      var hg = ctx.createRadialGradient(fire.x, horizon, 0, fire.x, horizon, Math.max(w * 0.34, h * 0.75));
      hg.addColorStop(0, "rgba(255,132,58,.14)");
      hg.addColorStop(0.5, "rgba(220,90,45,.05)");
      hg.addColorStop(1, "rgba(180,70,40,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      for (var r = 0; r < ridges.length; r++) {
        ctx.fillStyle = ridges[r].color;
        ctx.fill(ridges[r].path);
      }
      for (var bt = 0; bt < bgTrees.length; bt++) {
        var btree = bgTrees[bt];
        drawPine(ctx, btree.x, btree.baseY, btree.height, btree.width, btree.color);
      }

      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizon, w, h - horizon);

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      ctx.save();
      ctx.translate(fire.x, fire.baseY + fire.size * 0.08);
      ctx.scale(1, 0.32);
      var gg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, fire.size * 2.9);
      gg2.addColorStop(0, "rgba(255,150,63,.28)");
      gg2.addColorStop(0.45, "rgba(255,110,45,.10)");
      gg2.addColorStop(1, "rgba(255,90,35,0)");
      ctx.fillStyle = gg2;
      ctx.beginPath();
      ctx.arc(0, 0, fire.size * 2.9, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      for (var ft = 0; ft < fgTrees.length; ft++) {
        var ftree = fgTrees[ft];
        drawPine(ctx, ftree.x, ftree.baseY, ftree.height, ftree.width, ftree.color);
      }

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      var flicker = 0.84 + 0.12 * Math.sin(t * 6.8) + 0.06 * Math.sin(t * 12.3 + 1.7) + fire.kick * 0.2;
      var glow = ctx.createRadialGradient(fire.x, fire.baseY - fire.size * 0.25, 0, fire.x, fire.baseY - fire.size * 0.25, fire.size * 2.5);
      glow.addColorStop(0, "rgba(255,173,76," + (0.34 * flicker).toFixed(3) + ")");
      glow.addColorStop(0.3, "rgba(255,120,45," + (0.13 * flicker).toFixed(3) + ")");
      glow.addColorStop(1, "rgba(255,90,30,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fire.x, fire.baseY - fire.size * 0.25, fire.size * 2.5, 0, TAU);
      ctx.fill();
      ctx.restore();

      var flameBase = fire.baseY - fire.size * 0.12;
      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      drawFlame(flameBase, fire.size * 0.6, fire.size * 0.86, t, 0.3, "rgba(255,133,36,.62)", "rgba(255,96,24,.34)", "rgba(255,70,12,0)", 1);
      drawFlame(flameBase, fire.size * 0.4, fire.size * 0.64, t, 1.8, "rgba(255,198,82,.78)", "rgba(255,152,48,.42)", "rgba(255,116,30,0)", 1);
      drawFlame(flameBase, fire.size * 0.22, fire.size * 0.42, t, 3.1, "rgba(255,247,206,.9)", "rgba(255,218,124,.5)", "rgba(255,180,70,0)", 1);
      ctx.restore();

      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "#2b170e";
      ctx.lineWidth = fire.size * 0.125;
      ctx.beginPath();
      ctx.moveTo(fire.x - fire.size * 0.36, fire.baseY + fire.size * 0.03);
      ctx.lineTo(fire.x + fire.size * 0.1, fire.baseY - fire.size * 0.07);
      ctx.stroke();
      ctx.strokeStyle = "#3a2012";
      ctx.beginPath();
      ctx.moveTo(fire.x + fire.size * 0.34, fire.baseY + fire.size * 0.02);
      ctx.lineTo(fire.x - fire.size * 0.08, fire.baseY - fire.size * 0.08);
      ctx.stroke();
      ctx.strokeStyle = "#1d0f09";
      ctx.lineWidth = fire.size * 0.095;
      ctx.beginPath();
      ctx.moveTo(fire.x - fire.size * 0.18, fire.baseY + fire.size * 0.12);
      ctx.lineTo(fire.x + fire.size * 0.22, fire.baseY + fire.size * 0.08);
      ctx.stroke();
      ctx.restore();

      if (rnd() < dt * 26) spawnEmbers(1);
      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      for (var e = embers.length - 1; e >= 0; e--) {
        var em = embers[e];
        em.life -= dt;
        if (em.life <= 0) {
          embers.splice(e, 1);
          continue;
        }
        em.x += (em.vx + Math.sin(t * 2.1 + em.ph) * em.r * 7) * dt;
        em.y += em.vy * dt;
        em.vy += fire.size * 0.07 * dt;
        em.vx *= 0.996;
        var p = em.life / em.maxLife;
        var ea = Math.min(1, p * 1.7);
        ctx.fillStyle = "rgba(255," + Math.round(130 + 100 * p) + ",58," + (ea * 0.9).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(em.x, em.y, Math.max(0.5, em.r * (0.4 + p * 0.6)), 0, TAU);
        ctx.fill();
        if (em.r > 1.35) {
          ctx.fillStyle = "rgba(255,125,38," + (ea * 0.11).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(em.x, em.y, em.r * 4.2, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function tap(x, y) {
      fire.kick = 1;
      spawnEmbers(26);
      var dx = x - fire.x;
      if (Math.abs(dx) > fire.size) {
        spawnEmbers(6, x, y + h * 0.02, true);
      }
    }

    return { draw: draw, tap: tap };
  }

  /* ============================================================
     NO. 04 松风
     ============================================================ */
  function makeForestScene(ctx, w, h) {
    var rnd = Math.random;
    var light = PP.isLight();
    var skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, C("#04101a", "#cbdde4"));
    skyGrad.addColorStop(0.5, C("#0a1d29", "#dfeaec"));
    skyGrad.addColorStop(0.82, C("#112a33", "#edf1e8"));
    skyGrad.addColorStop(1, C("#071516", "#e4e8da"));
    var groundGrad = ctx.createLinearGradient(0, h * 0.7, 0, h);
    groundGrad.addColorStop(0, C("rgba(5,18,18,0)", "rgba(90,112,95,0)"));
    groundGrad.addColorStop(0.4, C("rgba(5,18,18,.72)", "rgba(90,112,95,.36)"));
    groundGrad.addColorStop(1, C("#020808", "#5d725e"));

    var starCount = clamp(Math.round((w * h) / 10000), 70, 230);
    var stars = createStars(w, starCount, h * 0.6);
    var moon = { x: w * 0.8, y: h * 0.18, r: h * 0.045 };

    function layer(seed, count, baseMin, baseMax, hMin, hMax, widthK, color) {
      var r = PP.rng(seed);
      var arr = [];
      for (var i = 0; i < count; i++) {
        var height = h * (hMin + r() * (hMax - hMin));
        arr.push({
          x: r() * w,
          baseY: h * (baseMin + r() * (baseMax - baseMin)),
          height: height,
          width: height * (widthK + r() * 0.12),
          color: color,
        });
      }
      return arr;
    }
    var backTrees = layer(311, clamp(Math.round(w / 130), 16, 34), 0.72, 0.77, 0.18, 0.3, 0.4, C("#0b2628", "#a7bda8"));
    var midTrees = layer(522, clamp(Math.round(w / 185), 12, 26), 0.84, 0.89, 0.32, 0.46, 0.4, C("#071a1b", "#78927f"));
    var frontTrees = layer(733, clamp(Math.round(w / 290), 7, 15), 0.97, 1.01, 0.4, 0.62, 0.4, C("#030d0d", "#3d584a"));

    var mists = [
      { y: h * 0.62, w: w * 0.72, h: h * 0.12, speed: 7, off: 0, alpha: light ? 0.2 : 0.055 },
      { y: h * 0.76, w: w * 0.56, h: h * 0.11, speed: -10, off: w * 0.3, alpha: light ? 0.24 : 0.07 },
      { y: h * 0.89, w: w * 0.82, h: h * 0.12, speed: 5, off: w * 0.55, alpha: light ? 0.18 : 0.05 },
    ];
    var fireflySprite = makeGlowSprite([
      [0, "rgba(226,255,190,.95)"],
      [0.22, "rgba(184,255,164,.45)"],
      [1, "rgba(140,235,150,0)"],
    ], 64);
    var sparkSprite = makeGlowSprite([
      [0, "rgba(210,255,235,.95)"],
      [0.25, "rgba(165,245,220,.4)"],
      [1, "rgba(120,220,200,0)"],
    ], 64);

    var fireflies = [];
    for (var i = 0; i < 44; i++) {
      fireflies.push({
        x: rnd() * w,
        y: h * (0.4 + rnd() * 0.52),
        ph: rnd() * TAU,
        sp: 0.25 + rnd() * 0.55,
        amp: h * (0.012 + rnd() * 0.035),
        r: 1.0 + rnd() * 1.6,
        warm: rnd() < 0.2,
      });
    }
    var sparks = [];

    function drawMist(m, t) {
      var x = ((m.off + t * m.speed) % (w + m.w) + (w + m.w)) % (w + m.w) - m.w * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      ctx.translate(x, m.y);
      ctx.scale(1, m.h / m.w);
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, m.w * 0.5);
      g.addColorStop(0, light ? "rgba(255,255,250," + m.alpha + ")" : "rgba(166,213,213," + m.alpha + ")");
      g.addColorStop(0.55, light ? "rgba(250,252,244," + (m.alpha * 0.45).toFixed(3) + ")" : "rgba(145,195,200," + (m.alpha * 0.45).toFixed(3) + ")");
      g.addColorStop(1, light ? "rgba(250,252,244,0)" : "rgba(120,170,180,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, m.w * 0.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw(t, dt) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);
      drawStars(ctx, stars, t);
      drawMoon(ctx, moon.x, moon.y, moon.r, true, C("#081522", "#d9e6e8"));

      for (var b = 0; b < backTrees.length; b++) {
        var bt = backTrees[b];
        drawPine(ctx, bt.x, bt.baseY, bt.height, bt.width, bt.color);
      }
      drawMist(mists[0], t);
      for (var m = 0; m < midTrees.length; m++) {
        var mt = midTrees[m];
        drawPine(ctx, mt.x, mt.baseY, mt.height, mt.width, mt.color);
      }

      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
      drawMist(mists[1], t);
      for (var f = 0; f < frontTrees.length; f++) {
        var ft = frontTrees[f];
        drawPine(ctx, ft.x, ft.baseY, ft.height, ft.width, ft.color);
      }
      drawMist(mists[2], t);

      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      for (var i = 0; i < fireflies.length; i++) {
        var ff = fireflies[i];
        var pulse = Math.max(0, Math.sin(t * (0.55 + ff.sp) + ff.ph));
        var a = 0.2 + 0.8 * pulse * pulse;
        var fx = ff.x + Math.sin(t * ff.sp + ff.ph) * ff.amp;
        var fy = ff.y + Math.cos(t * ff.sp * 0.7 + ff.ph * 1.3) * ff.amp * 0.45;
        var size = ff.r * (10 + pulse * 5);
        ctx.globalAlpha = a;
        ctx.drawImage(ff.warm ? sparkSprite : fireflySprite, fx - size / 2, fy - size / 2, size, size);
        ctx.fillStyle = ff.warm ? "rgba(255,246,205,.85)" : "rgba(236,255,222,.9)";
        ctx.beginPath();
        ctx.arc(fx, fy, ff.r * 0.7, 0, TAU);
        ctx.fill();
      }

      for (var s = sparks.length - 1; s >= 0; s--) {
        var sp = sparks[s];
        sp.life -= dt;
        if (sp.life <= 0) {
          sparks.splice(s, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.975;
        sp.vy *= 0.975;
        var p = sp.life / sp.maxLife;
        var sz = sp.r * (18 + (1 - p) * 14);
        ctx.globalAlpha = Math.min(1, p * 1.7);
        ctx.drawImage(sparkSprite, sp.x - sz / 2, sp.y - sz / 2, sz, sz);
        ctx.fillStyle = "rgba(238,255,246,.85)";
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function tap(x, y) {
      for (var i = 0; i < 14; i++) {
        var ang = rnd() * TAU;
        var speed = h * (0.025 + rnd() * 0.1);
        var life = 1.1 + rnd() * 1.9;
        sparks.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - h * 0.015,
          life: life,
          maxLife: life,
          r: 0.8 + rnd() * 1.8,
        });
      }
      if (sparks.length > 90) sparks.splice(0, sparks.length - 90);
    }

    return { draw: draw, tap: tap };
  }

  /* ============================================================
     scene dispatch / canvas
     ============================================================ */
  function makeScene(id, ctx, w, h) {
    if (id === "waves") return makeWavesScene(ctx, w, h);
    if (id === "fire") return makeFireScene(ctx, w, h);
    if (id === "forest") return makeForestScene(ctx, w, h);
    return makeRainScene(ctx, w, h);
  }

  function resizeCanvas() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var cap = Math.min(1.3, Math.sqrt(3600000 / Math.max(1, w * h)));
    var fit = PP.fitCanvas(canvas, cap);
    state.ctx = fit.ctx;
    state.w = fit.w;
    state.h = fit.h;
    state.dpr = fit.dpr;
    state.sceneObj = makeScene(state.scene, fit.ctx, fit.w, fit.h);
    state.sceneObj.draw(performance.now() / 1000, 0);
  }

  /* ============================================================
     audio engine
     ============================================================ */
  function createAudioEngine() {
    var ctx = null;
    var master = null;
    var comp = null;
    var analyser = null;
    var buffers = {};
    var voice = null;
    var mediaBridge = null;
    var started = false;
    var muted = false;
    var userMuted = false;
    var unsupported = false;
    var currentId = "rain";
    var volume = 0.7;
    var onChange = function () {};

    function ensure() {
      if (ctx || unsupported) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        unsupported = true;
        return null;
      }
      try {
        try {
          ctx = new AC({ latencyHint: "playback" });
        } catch (e) {
          ctx = new AC();
        }
        master = ctx.createGain();
        master.gain.value = 0;
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 22;
        comp.ratio.value = 4;
        comp.attack.value = 0.012;
        comp.release.value = 0.35;
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        master.connect(comp);
        comp.connect(analyser);
        mediaBridge = PP.createMediaBridge(ctx, analyser, { id: "rain-ambient" });
        buffers.white = makeNoise("white", 3.5);
        buffers.pink = makeNoise("pink", 5);
        buffers.brown = makeNoise("brown", 6.5);
        return ctx;
      } catch (e) {
        console.warn(e);
        unsupported = true;
        ctx = null;
        return null;
      }
    }

    function makeNoise(kind, seconds) {
      var sr = ctx.sampleRate;
      var len = Math.floor(sr * seconds);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var data = buf.getChannelData(ch);
        var b0 = 0, b1 = 0, b2 = 0, b3 = 0, last = 0;
        for (var i = 0; i < len; i++) {
          var white = Math.random() * 2 - 1;
          var v;
          if (kind === "white") {
            v = white;
          } else if (kind === "pink") {
            b0 = 0.99765 * b0 + white * 0.099046;
            b1 = 0.963 * b1 + white * 0.2965164;
            b2 = 0.57 * b2 + white * 1.0526913;
            v = b0 + b1 + b2 + white * 0.1848;
          } else {
            last = (last + 0.02 * white) / 1.02;
            v = last * 3.5;
          }
          data[i] = v;
        }
        var sum = 0;
        for (i = 0; i < len; i++) sum += data[i];
        var mean = sum / len;
        var peak = 0;
        for (i = 0; i < len; i++) {
          data[i] -= mean;
          var abs = Math.abs(data[i]);
          if (abs > peak) peak = abs;
        }
        var norm = 0.86 / (peak || 1);
        for (i = 0; i < len; i++) data[i] *= norm;
      }
      return buf;
    }

    function rampMaster(target, sec) {
      if (!ctx) return;
      var t = ctx.currentTime;
      var p = master.gain;
      try {
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
        else {
          p.cancelScheduledValues(t);
          p.setValueAtTime(p.value, t);
        }
      } catch (e) {
        p.cancelScheduledValues(t);
        p.setValueAtTime(p.value, t);
      }
      p.linearRampToValueAtTime(target, t + Math.max(0.01, sec));
    }

    function notify() {
      try {
        onChange();
      } catch (e) {}
    }

    function addLfo(v, param, rate, depth) {
      var osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = rate;
      var g = ctx.createGain();
      g.gain.value = depth;
      osc.connect(g);
      g.connect(param);
      osc.start();
      v.nodes.push(osc, g);
    }

    function filt(type, freq, q) {
      var f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q === undefined ? 0.7 : q;
      return f;
    }

    function addNoise(v, kind, o) {
      var src = ctx.createBufferSource();
      src.buffer = buffers[kind];
      src.loop = true;
      var cur = src;
      var filters = [];
      if (o.hp) {
        var hp = filt("highpass", o.hp, o.q);
        cur.connect(hp);
        cur = hp;
        filters.push(hp);
      }
      if (o.bp) {
        var bp = filt("bandpass", o.bp, o.q || 0.8);
        cur.connect(bp);
        cur = bp;
        filters.push(bp);
      }
      if (o.lp) {
        var lp = filt("lowpass", o.lp, o.q);
        cur.connect(lp);
        cur = lp;
        filters.push(lp);
      }
      var g = ctx.createGain();
      g.gain.value = o.gain;
      cur.connect(g);
      g.connect(v.gain);
      src.start();
      v.nodes.push(src, g);
      for (var i = 0; i < filters.length; i++) v.nodes.push(filters[i]);
      if (o.gainLfo) addLfo(v, g.gain, o.gainLfo.rate, o.gainLfo.depth);
      if (o.lfoFreq && filters.length) addLfo(v, filters[0].frequency, o.lfoFreq.rate, o.lfoFreq.depth);
      return { src: src, gain: g, filters: filters };
    }

    function noiseHit(v, o) {
      if (!v || v.dead) return;
      var kind = o.kind || "white";
      var buf = buffers[kind];
      if (!buf) return;
      var now = ctx.currentTime + 0.002;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var filter = filt(o.type || "bandpass", o.freq || 1500, o.q === undefined ? 1 : o.q);
      var env = ctx.createGain();
      var attack = o.attack || 0.005;
      var decay = o.decay || 0.08;
      var level = Math.max(0.0003, o.level || 0.05);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(level, now + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay);
      src.connect(filter);
      filter.connect(env);
      var tail = env;
      var panner = null;
      if (o.pan && ctx.createStereoPanner) {
        panner = ctx.createStereoPanner();
        panner.pan.value = clamp(o.pan, -1, 1);
        env.connect(panner);
        panner.connect(v.gain);
        tail = panner;
      } else {
        env.connect(v.gain);
      }
      var need = attack + decay + 0.06;
      var offset = Math.random() * Math.max(0, buf.duration - need - 0.05);
      src.start(now, offset, need);
      src.onended = function () {
        try {
          src.disconnect();
          filter.disconnect();
          env.disconnect();
          if (panner) panner.disconnect();
        } catch (e) {}
      };
    }

    function toneHit(v, o) {
      if (!v || v.dead) return;
      var now = ctx.currentTime + (o.delay || 0.004);
      var osc = ctx.createOscillator();
      osc.type = o.type || "sine";
      osc.frequency.setValueAtTime(o.freq, now);
      if (o.toFreq) osc.frequency.exponentialRampToValueAtTime(o.toFreq, now + o.dur);
      var env = ctx.createGain();
      var level = Math.max(0.0003, o.level || 0.02);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(level, now + (o.attack || 0.01));
      env.gain.exponentialRampToValueAtTime(0.0001, now + (o.dur || 1));
      osc.connect(env);
      var panner = null;
      if (o.pan && ctx.createStereoPanner) {
        panner = ctx.createStereoPanner();
        panner.pan.value = clamp(o.pan, -1, 1);
        env.connect(panner);
        panner.connect(v.gain);
      } else {
        env.connect(v.gain);
      }
      osc.start(now);
      osc.stop(now + (o.dur || 1) + 0.08);
      osc.onended = function () {
        try {
          osc.disconnect();
          env.disconnect();
          if (panner) panner.disconnect();
        } catch (e) {}
      };
    }

    function cricket(v, pan, level) {
      if (!v || v.dead) return;
      var now = ctx.currentTime + 0.015;
      var osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 3700 + Math.random() * 900;
      var env = ctx.createGain();
      env.gain.value = 0.0001;
      var panner = null;
      osc.connect(env);
      if (ctx.createStereoPanner) {
        panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        env.connect(panner);
        panner.connect(v.gain);
      } else {
        env.connect(v.gain);
      }
      var pulses = 2 + Math.floor(Math.random() * 3);
      for (var i = 0; i < pulses; i++) {
        var s = now + i * 0.075;
        env.gain.setValueAtTime(0.0001, s);
        env.gain.exponentialRampToValueAtTime(level, s + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, s + 0.04);
      }
      osc.start(now);
      osc.stop(now + pulses * 0.075 + 0.1);
      osc.onended = function () {
        try {
          osc.disconnect();
          env.disconnect();
          if (panner) panner.disconnect();
        } catch (e) {}
      };
    }

    function loop(v, ms, fn) {
      var id = setInterval(function () {
        if (v.dead) return;
        try {
          fn();
        } catch (e) {
          console.warn(e);
        }
      }, ms);
      v.intervals.push(id);
    }

    function later(v, ms, fn) {
      var id = setTimeout(function () {
        if (v.dead) return;
        try {
          fn();
        } catch (e) {
          console.warn(e);
        }
      }, ms);
      v.timeouts.push(id);
    }

    function buildRain(v) {
      addNoise(v, "pink", { hp: 600, lp: 6200, gain: 0.42, gainLfo: { rate: 0.13, depth: 0.06 } });
      addNoise(v, "white", { hp: 4200, gain: 0.055, gainLfo: { rate: 0.1, depth: 0.018 } });
      addNoise(v, "brown", { lp: 220, gain: 0.15, gainLfo: { rate: 0.08, depth: 0.03 } });
      loop(v, 120, function () {
        if (Math.random() < 0.42) {
          noiseHit(v, {
            kind: "white",
            type: "bandpass",
            freq: 900 + Math.random() * 4200,
            q: 2 + Math.random() * 4.5,
            level: 0.025 + Math.random() * 0.05,
            attack: 0.004,
            decay: 0.03 + Math.random() * 0.07,
            pan: Math.random() * 1.6 - 0.8,
          });
        }
      });
      loop(v, 650, function () {
        if (Math.random() < 0.22) {
          noiseHit(v, {
            kind: "pink",
            type: "bandpass",
            freq: 280 + Math.random() * 420,
            q: 4,
            level: 0.028 + Math.random() * 0.03,
            attack: 0.008,
            decay: 0.1 + Math.random() * 0.08,
            pan: Math.random() * 1.2 - 0.6,
          });
        }
      });
      var thunder = function () {
        later(v, 26000 + Math.random() * 45000, function () {
          noiseHit(v, {
            kind: "brown",
            type: "lowpass",
            freq: 88 + Math.random() * 40,
            q: 0.7,
            level: 0.22 + Math.random() * 0.08,
            attack: 0.6 + Math.random() * 0.5,
            decay: 2.2 + Math.random() * 0.9,
            pan: (Math.random() - 0.5) * 0.5,
          });
          thunder();
        });
      };
      thunder();
    }

    function buildWaves(v) {
      addNoise(v, "brown", {
        lp: 520, q: 0.6, gain: 0.22,
        gainLfo: { rate: 0.1, depth: 0.065 },
        lfoFreq: { rate: 0.1, depth: 160 },
      });
      addNoise(v, "brown", { lp: 320, q: 0.6, gain: 0.1, gainLfo: { rate: 0.13, depth: 0.038 } });
      addNoise(v, "pink", { bp: 1200, q: 0.6, gain: 0.06, gainLfo: { rate: 0.08, depth: 0.048 } });
      addNoise(v, "white", { hp: 2600, gain: 0.02, gainLfo: { rate: 0.1, depth: 0.016 } });
    }

    function buildFire(v) {
      addNoise(v, "brown", { lp: 260, gain: 0.27, gainLfo: { rate: 0.19, depth: 0.07 } });
      addNoise(v, "pink", { bp: 1700, q: 0.8, gain: 0.04 });
      addNoise(v, "white", { hp: 4500, gain: 0.008, gainLfo: { rate: 0.3, depth: 0.006 } });
      loop(v, 100, function () {
        if (Math.random() < 0.55) {
          var big = Math.random() < 0.08;
          noiseHit(v, {
            kind: "white",
            type: "bandpass",
            freq: 1100 + Math.random() * 3800,
            q: 1.2 + Math.random() * 2.8,
            level: big ? 0.13 : 0.025 + Math.random() * 0.055,
            attack: 0.003,
            decay: big ? 0.16 : 0.03 + Math.random() * 0.07,
            pan: Math.random() * 1.4 - 0.7,
          });
        }
      });
      loop(v, 3200, function () {
        if (Math.random() < 0.4) {
          noiseHit(v, {
            kind: "brown",
            type: "lowpass",
            freq: 230 + Math.random() * 140,
            q: 0.7,
            level: 0.1,
            attack: 0.12,
            decay: 0.8,
            pan: (Math.random() - 0.5) * 0.6,
          });
        }
      });
    }

    function buildForest(v) {
      addNoise(v, "pink", {
        lp: 700, q: 0.55, gain: 0.3,
        gainLfo: { rate: 0.08, depth: 0.1 },
        lfoFreq: { rate: 0.07, depth: 240 },
      });
      addNoise(v, "white", { bp: 2300, q: 0.8, gain: 0.014, gainLfo: { rate: 0.13, depth: 0.013 } });
      loop(v, 1700, function () {
        if (Math.random() < 0.45) cricket(v, Math.random() * 1.6 - 0.8, 0.009 + Math.random() * 0.011);
      });
      loop(v, 4300, function () {
        if (Math.random() < 0.25) {
          noiseHit(v, {
            kind: "pink",
            type: "bandpass",
            freq: 500 + Math.random() * 900,
            q: 1.4,
            level: 0.018,
            attack: 0.2,
            decay: 0.7,
            pan: Math.random() * 1.4 - 0.7,
          });
        }
      });
    }

    var builders = { rain: buildRain, waves: buildWaves, fire: buildFire, forest: buildForest };

    function retireVoice(v, fade) {
      if (!v || v.dead) return;
      v.dead = true;
      for (var i = 0; i < v.intervals.length; i++) clearInterval(v.intervals[i]);
      for (i = 0; i < v.timeouts.length; i++) clearTimeout(v.timeouts[i]);
      var t = ctx.currentTime;
      try {
        var p = v.gain.gain;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
        else {
          p.cancelScheduledValues(t);
          p.setValueAtTime(p.value, t);
        }
        p.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
      } catch (e) {}
      setTimeout(function () {
        for (var j = 0; j < v.nodes.length; j++) {
          var n = v.nodes[j];
          try {
            if (n.stop) n.stop();
          } catch (e) {}
          try {
            n.disconnect();
          } catch (e) {}
        }
        try {
          v.gain.disconnect();
        } catch (e) {}
      }, Math.max(0.02, fade) * 1000 + 140);
    }

    function makeVoice(id) {
      if (voice) {
        retireVoice(voice, 1.0);
        voice = null;
      }
      var v = {
        id: id,
        dead: false,
        gain: ctx.createGain(),
        nodes: [],
        intervals: [],
        timeouts: [],
      };
      v.gain.gain.value = 0;
      v.gain.connect(master);
      var t = ctx.currentTime;
      v.gain.gain.setValueAtTime(0, t);
      v.gain.gain.linearRampToValueAtTime(1, t + 1.4);
      try {
        (builders[id] || builders.rain)(v);
      } catch (e) {
        console.warn(e);
        retireVoice(v, 0.05);
        return null;
      }
      voice = v;
      return v;
    }

    function start() {
      if (unsupported) return false;
      var ac = ensure();
      if (!ac) {
        notify();
        return false;
      }
      try {
        if (ac.state === "suspended") {
          var rp = ac.resume();
          if (rp && rp.catch) rp.catch(function () {});
        }
        started = true;
        muted = false;
        userMuted = false;
        if (!voice || voice.dead || voice.id !== currentId) makeVoice(currentId);
        rampMaster(volume, 1.1);
        if (mediaBridge) mediaBridge.play();
        notify();
        return true;
      } catch (e) {
        console.warn(e);
        started = false;
        notify();
        return false;
      }
    }

    function mute() {
      if (!started) return;
      muted = true;
      userMuted = true;
      rampMaster(0, 0.25);
      notify();
    }

    function unmute() {
      if (!started) {
        start();
        return;
      }
      muted = false;
      userMuted = false;
      if (ctx && ctx.state === "suspended") {
        try {
          ctx.resume();
        } catch (e) {}
      }
      rampMaster(volume, 0.35);
      if (mediaBridge) mediaBridge.play();
      notify();
    }

    function toggle() {
      if (!started) return start();
      if (muted) {
        unmute();
        return true;
      }
      mute();
      return true;
    }

    function resumeIfNeeded() {
      if (!ctx || ctx.state !== "suspended") return;
      try {
        var rp = ctx.resume();
        if (rp && rp.catch) rp.catch(function () {});
      } catch (e) {}
    }

    function setVolume(v) {
      volume = clamp(v, 0, 1);
      if (started && !muted) rampMaster(volume, 0.08);
    }

    function setScene(id) {
      if (id === currentId) return;
      currentId = id;
      if (ctx && started) {
        resumeIfNeeded();
        makeVoice(id);
      }
    }

    function stopFade(sec) {
      if (!started && !voice) return;
      started = false;
      muted = false;
      userMuted = false;
      if (voice) {
        retireVoice(voice, sec);
        voice = null;
      }
      if (ctx) rampMaster(0, sec);
      notify();
    }

    function chime(v, pan) {
      var notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
      var count = 1 + Math.floor(Math.random() * 2);
      for (var i = 0; i < count; i++) {
        var f = notes[Math.floor(Math.random() * notes.length)];
        toneHit(v, {
          freq: f, type: "sine", level: 0.022, attack: 0.008, dur: 1.8 + i * 0.4,
          pan: pan + i * 0.08, delay: i * 0.035,
        });
        toneHit(v, {
          freq: f * 2.01, type: "sine", level: 0.006, attack: 0.008, dur: 1.2 + i * 0.3,
          pan: pan - i * 0.05, delay: i * 0.035,
        });
      }
    }

    function spot(scene) {
      if (!started || muted || !voice || voice.dead) return;
      try {
        resumeIfNeeded();
        if (scene === "rain") {
          noiseHit(voice, { kind: "white", type: "bandpass", freq: 1200 + Math.random() * 2000, q: 3.5, level: 0.09, attack: 0.004, decay: 0.13, pan: Math.random() * 1.2 - 0.6 });
          noiseHit(voice, { kind: "pink", type: "bandpass", freq: 320 + Math.random() * 260, q: 5, level: 0.055, attack: 0.004, decay: 0.2, pan: Math.random() * 0.8 - 0.4 });
        } else if (scene === "waves") {
          noiseHit(voice, { kind: "pink", type: "bandpass", freq: 650 + Math.random() * 500, q: 0.8, level: 0.075, attack: 0.06, decay: 0.65, pan: Math.random() * 1.2 - 0.6 });
          noiseHit(voice, { kind: "white", type: "highpass", freq: 2800, q: 0.7, level: 0.02, attack: 0.08, decay: 0.45, pan: Math.random() * 1.2 - 0.6 });
        } else if (scene === "fire") {
          noiseHit(voice, { kind: "white", type: "bandpass", freq: 1500 + Math.random() * 2200, q: 1.8, level: 0.11, attack: 0.003, decay: 0.14, pan: 0 });
          noiseHit(voice, { kind: "white", type: "bandpass", freq: 1200 + Math.random() * 2800, q: 3, level: 0.07, attack: 0.003, decay: 0.06, pan: (Math.random() - 0.5) * 0.6, delay: 0.09 });
        } else {
          chime(voice, Math.random() * 1.0 - 0.5);
        }
      } catch (e) {
        console.warn(e);
      }
    }

    function canvasTap() {
      if (unsupported) return;
      if (!started && !userMuted) {
        start();
        return;
      }
      resumeIfNeeded();
    }

    function getState() {
      return {
        started: started,
        muted: muted,
        userMuted: userMuted,
        unsupported: unsupported,
        volume: volume,
      };
    }

    function getContextState() {
      return ctx ? ctx.state : "none";
    }

    function getLevel() {
      if (!analyser) return 0;
      var arr = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(arr);
      var sum = 0;
      for (var i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
      return Math.sqrt(sum / arr.length);
    }

    return {
      setOnChange: function (fn) { onChange = fn; },
      toggle: toggle,
      start: start,
      stopFade: stopFade,
      setScene: setScene,
      setVolume: setVolume,
      spot: spot,
      canvasTap: canvasTap,
      getState: getState,
      getContextState: getContextState,
      getLevel: getLevel,
    };
  }

  var audio = createAudioEngine();

  /* ============================================================
     UI
     ============================================================ */
  function syncSoundUI() {
    var s = audio.getState();
    if (s.unsupported) {
      soundBtn.disabled = true;
      soundBtn.classList.remove("is-on");
      soundBtn.setAttribute("aria-pressed", "false");
      soundBtn.setAttribute("aria-label", "当前浏览器不支持实时音频合成");
      soundLabel.textContent = "声音不可用";
      soundInvite.classList.add("is-hidden");
      return;
    }
    var on = s.started && !s.muted;
    soundBtn.disabled = false;
    soundBtn.classList.toggle("is-on", on);
    soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    soundBtn.setAttribute("aria-label", on ? "静音" : "开启声音");
    soundLabel.textContent = on ? "声音 开" : "声音 关";
    soundInvite.classList.toggle("is-hidden", s.started || s.userMuted);
  }

  function setTabs(id) {
    sceneTabs.forEach(function (tab) {
      var on = tab.dataset.scene === id;
      tab.classList.toggle("on", on);
      tab.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function updateCaption(id, animate) {
    var m = SCENE_META[id];
    sceneNo.textContent = m.no;
    sceneTitle.textContent = m.title;
    sceneLine.textContent = m.line;
    if (animate && !PP.reduceMotion) {
      caption.classList.remove("swap");
      void caption.offsetWidth;
      caption.classList.add("swap");
    }
  }

  function finishSwitch(id) {
    state.scene = id;
    updateCaption(id, true);
    setTabs(id);
    state.sceneObj = makeScene(id, state.ctx, state.w, state.h);
    audio.setScene(id);
  }

  function switchScene(id) {
    if (state.switching || id === state.scene) return;
    state.switching = true;
    if (PP.reduceMotion) {
      finishSwitch(id);
      state.switching = false;
      return;
    }
    veil.classList.add("on");
    setTimeout(function () {
      finishSwitch(id);
      setTimeout(function () {
        veil.classList.remove("on");
        state.switching = false;
      }, 70);
    }, 410);
  }

  /* ---------- sleep timer ---------- */
  var timer = { minutes: 0, endsAt: 0, id: null };

  function fmtRemain(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return PP.pad2(m) + ":" + PP.pad2(s);
  }

  function syncTimerUI() {
    var active = timer.minutes > 0;
    timerChips.forEach(function (chip) {
      var on = active && Number(chip.dataset.timer) === timer.minutes;
      chip.classList.toggle("on", on);
      chip.setAttribute("aria-pressed", on ? "true" : "false");
    });
    timerLeft.hidden = !active;
    if (!active) timerLeft.textContent = "--:--";
  }

  function clearTimer() {
    if (timer.id) {
      clearInterval(timer.id);
      timer.id = null;
    }
    timer.minutes = 0;
    timer.endsAt = 0;
    syncTimerUI();
  }

  function tickTimer() {
    if (!timer.minutes) return;
    var remain = timer.endsAt - Date.now();
    if (remain <= 0) {
      clearTimer();
      audio.stopFade(5);
      PP.toast("时间到了，声音正慢慢退场");
      return;
    }
    timerLeft.textContent = fmtRemain(remain);
  }

  function startTimer(minutes) {
    if (!minutes) {
      clearTimer();
      return;
    }
    clearTimer();
    timer.minutes = minutes;
    timer.endsAt = Date.now() + minutes * 60000;
    timerLeft.hidden = false;
    tickTimer();
    timer.id = setInterval(tickTimer, 500);
    syncTimerUI();
    PP.toast(minutes + " 分钟后，声音会慢慢停下");
  }

  /* ---------- events ---------- */
  var resizeRaf = 0;
  function bind() {
    soundBtn.addEventListener("click", function () {
      var ok = audio.toggle();
      if (!ok) syncSoundUI();
    });

    sceneTabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        switchScene(tab.dataset.scene);
      });
    });

    timerChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        startTimer(Number(chip.dataset.timer) || 0);
      });
    });

    volumeEl.addEventListener("input", function () {
      var v = Number(volumeEl.value);
      volumeEl.style.setProperty("--val", v + "%");
      audio.setVolume(v / 100);
    });

    canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (state.switching) return;
      audio.canvasTap();
      var s = audio.getState();
      if (s.started && !s.muted) audio.spot(state.scene);
      if (state.sceneObj) state.sceneObj.tap(e.clientX, e.clientY);
    });

    window.addEventListener("resize", function () {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        resizeCanvas();
      });
    });

    PP.onThemeChange(function () {
      if (!state.ctx) return;
      state.sceneObj = makeScene(state.scene, state.ctx, state.w, state.h);
    });
  }

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (state.sceneObj) state.sceneObj.draw(now / 1000, dt);
    requestAnimationFrame(frame);
  }

  function init() {
    resizeCanvas();
    syncTimerUI();
    syncSoundUI();
    updateCaption("rain", false);
    audio.setOnChange(syncSoundUI);
    var vol = Number(volumeEl.value);
    volumeEl.style.setProperty("--val", vol + "%");
    audio.setVolume(vol / 100);
    bind();
    if (/[?&]debug=1/.test(location.search)) window.__rainAudio = audio;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

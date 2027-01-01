/* 指尖星琴 —— 两个八度 × 五声音阶的多指触控星琴（Web Audio 实时合成） */
(function () {
  "use strict";

  var PP = window.PP;
  var $ = PP.$;
  var TAU = Math.PI * 2;

  var PENTA = [
    { cn: "宫", letter: "C", rgb: "111,227,192" },
    { cn: "商", letter: "D", rgb: "148,229,128" },
    { cn: "角", letter: "E", rgb: "255,209,112" },
    { cn: "徵", letter: "G", rgb: "255,145,167" },
    { cn: "羽", letter: "A", rgb: "184,150,255" },
  ];
  var OCTAVES = [3, 4, 5, 6];
  var FREQ = {
    C: { 3: 130.81, 4: 261.63, 5: 523.25, 6: 1046.5 },
    D: { 3: 146.83, 4: 293.66, 5: 587.33, 6: 1174.66 },
    E: { 3: 164.81, 4: 329.63, 5: 659.25, 6: 1318.51 },
    G: { 3: 196.0, 4: 392.0, 5: 783.99, 6: 1567.98 },
    A: { 3: 220.0, 4: 440.0, 5: 880.0, 6: 1760.0 },
  };
  var ROW_ALPHA = { 3: 0.2, 4: 0.25, 5: 0.31, 6: 0.38 };
  var STEP = 60 / 70 / 2; // 70 BPM 八分音符

  var NOTES = [];
  for (var oi = 0; oi < OCTAVES.length; oi++) {
    var oct = OCTAVES[oi];
    for (var ci = 0; ci < PENTA.length; ci++) {
      var penta = PENTA[ci];
      NOTES.push({
        index: NOTES.length,
        cn: penta.cn,
        letter: penta.letter,
        oct: oct,
        name: penta.letter + oct,
        freq: FREQ[penta.letter][oct],
        col: ci,
        rgb: penta.rgb,
      });
    }
  }
  var keyByIndex = [];

  var keyboardEl = $("#keyboard");
  var canvas = $("#aurora");
  var backingBtn = $("#backingBtn");
  var timbreBtn = $("#timbreBtn");
  var heldNotes = $("#heldNotes");

  /* ============================================================
     键盘
     ============================================================ */
  function buildKeyboard() {
    var frag = document.createDocumentFragment();
    for (var oi = OCTAVES.length - 1; oi >= 0; oi--) {
      var oct = OCTAVES[oi];
      for (var c = 0; c < PENTA.length; c++) {
        var idx = (oct - 3) * 5 + c;
        var note = NOTES[idx];
        var key = document.createElement("button");
        key.type = "button";
        key.className = "key";
        key.dataset.index = String(idx);
        key.style.setProperty("--rgb", note.rgb);
        key.style.setProperty("--a", String(ROW_ALPHA[oct]));
        key.setAttribute("aria-label", note.cn + "音 " + note.name);
        key.title = note.cn + "音 · " + note.name + " · " + Math.round(note.freq) + " Hz";
        key.innerHTML =
          '<span class="key-glyph">' + note.cn + "</span>" +
          '<span class="key-meta"><span class="key-name">' + note.name + "</span>" +
          "<i></i><span class=\"key-freq\">" + Math.round(note.freq) + " Hz</span></span>";
        key.addEventListener("click", function (ev) {
          /* 只处理键盘/读屏触发（detail === 0）；触控由 pointer 事件负责 */
          if (ev.detail !== 0) return;
          var n = NOTES[Number(this.dataset.index)];
          var ac = ensureAudio();
          if (ac) {
            createVoice({
              freq: n.freq, velocity: 0.9, pan: panForCol(n.col),
              def: TIMBRES[timbreIndex], duration: 1.25,
            });
          }
          flashPad(this, 420);
          addRippleFor(this, n.rgb, 0);
        });
        keyByIndex[idx] = key;
        frag.appendChild(key);
      }
    }
    keyboardEl.appendChild(frag);
  }

  /* ============================================================
     背景光尘与回响
     ============================================================ */
  var bg = { ctx: null, w: 0, h: 0, parts: [], ripples: [] };

  function resizeBg() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var cap = Math.min(1.25, Math.sqrt(3000000 / Math.max(1, w * h)));
    var fit = PP.fitCanvas(canvas, cap);
    bg.ctx = fit.ctx;
    bg.w = fit.w;
    bg.h = fit.h;
    var rnd = Math.random;
    bg.parts = [];
    var count = Math.min(90, Math.max(30, Math.round((w * h) / 30000)));
    for (var i = 0; i < count; i++) {
      bg.parts.push({
        x: rnd() * w,
        y: rnd() * h,
        r: 0.5 + rnd() * 1.6,
        a: 0.14 + rnd() * 0.42,
        ph: rnd() * TAU,
        sp: 0.3 + rnd() * 0.9,
        vx: (rnd() - 0.5) * 5,
        vy: -(2 + rnd() * 7),
        warm: rnd() < 0.2,
      });
    }
    bg.ripples = [];
  }

  function drawBg(now) {
    if (!bg.ctx) return;
    var ctx = bg.ctx;
    var w = bg.w, h = bg.h;
    var t = now / 1000;
    var light = PP.isLight();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    for (var i = 0; i < bg.parts.length; i++) {
      var p = bg.parts[i];
      var x = ((p.x + t * p.vx) % w + w) % w;
      var y = ((p.y + t * p.vy) % h + h) % h;
      var tw = 0.55 + 0.45 * Math.sin(t * p.sp + p.ph);
      ctx.globalAlpha = (light ? p.a * 0.72 : p.a) * tw;
      ctx.fillStyle = light
        ? (p.warm ? "#a66d52" : "#5f7fa8")
        : (p.warm ? "#ffe3ba" : "#c9dcff");
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (var j = bg.ripples.length - 1; j >= 0; j--) {
      var rp = bg.ripples[j];
      var age = Math.max(0, t - rp.start);
      if (age > rp.life) {
        bg.ripples.splice(j, 1);
        continue;
      }
      var p2 = age / rp.life;
      var rgb = rp.rgb;
      if (light) {
        rgb = rgb.split(",").map(function (v) {
          return Math.max(0, Math.round(Number(v) * 0.56));
        }).join(",");
      }
      for (var k = 0; k < 3; k++) {
        var rr = (p2 + k * 0.16) * rp.maxR;
        var a = (1 - p2) * (0.3 - k * 0.08);
        if (a <= 0.01) continue;
        ctx.strokeStyle = "rgba(" + rgb + "," + (light ? a * 1.35 : a).toFixed(3) + ")";
        ctx.lineWidth = 2 - k * 0.45;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rr, 0, TAU);
        ctx.stroke();
      }
      if (p2 < 0.35) {
        var rg = ctx.createRadialGradient(rp.x, rp.y, 0, rp.x, rp.y, rp.maxR * 0.55);
        rg.addColorStop(0, "rgba(" + rgb + "," + (0.24 * (1 - p2 * 2.4) * (light ? 1.5 : 1)).toFixed(3) + ")");
        rg.addColorStop(1, "rgba(" + rgb + ",0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.maxR * 0.55, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function addRippleFor(key, rgb, delay) {
    var run = function () {
      if (!bg.ctx) return;
      var r = key.getBoundingClientRect();
      bg.ripples.push({
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        start: performance.now() / 1000,
        rgb: rgb,
        life: 1.7,
        maxR: Math.max(r.width, r.height) * 1.18,
      });
      if (bg.ripples.length > 28) bg.ripples.shift();
    };
    if (delay > 0) setTimeout(run, delay);
    else run();
  }

  /* ============================================================
     音频合成引擎
     ============================================================ */
  var audioCtx = null;
  var master = null;
  var convolver = null;
  var analyser = null;
  var mediaBridge = null;
  var audioUnsupported = false;
  var timbreIndex = 0;

  var TIMBRES = [
    { id: "stardust", label: "星尘", amp: 0.165, dry: 0.82, wet: 0.4, release: 0.9, maxLife: 5.8, env: "bell" },
    { id: "wood", label: "木琴", amp: 0.2, dry: 0.86, wet: 0.24, release: 0.24, maxLife: 2.3, env: "pluck" },
    { id: "glass", label: "玻璃", amp: 0.125, dry: 0.82, wet: 0.48, release: 1.2, maxLife: 8, env: "pad" },
  ];

  function panForCol(col) {
    return (col - 2) * 0.28;
  }

  function makeImpulse(seconds, decay) {
    var sr = audioCtx.sampleRate;
    var len = Math.floor(sr * seconds);
    var buf = audioCtx.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var data = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
      for (i = 0; i < Math.min(400, len); i++) data[i] *= i / 400;
    }
    return buf;
  }

  function ensureAudio() {
    if (audioUnsupported) return null;
    if (audioCtx) {
      if (mediaBridge) mediaBridge.play();
      if (audioCtx.state === "suspended") {
        try {
          var pr = audioCtx.resume();
          if (pr && pr.catch) pr.catch(function () {});
        } catch (e) {}
      }
      return audioCtx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      audioUnsupported = true;
      PP.toast("当前浏览器不支持实时音频合成，星琴只保留画面");
      return null;
    }
    try {
      try {
        audioCtx = new AC({ latencyHint: "interactive" });
      } catch (e) {
        audioCtx = new AC();
      }
      master = audioCtx.createGain();
      master.gain.value = 0.95;
      var comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -17;
      comp.knee.value = 18;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.006;
      comp.release.value = 0.25;
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      master.connect(comp);
      comp.connect(analyser);
      mediaBridge = PP.createMediaBridge(audioCtx, analyser, { id: "synth-ambient" });
      if (mediaBridge) mediaBridge.play();
      convolver = audioCtx.createConvolver();
      convolver.buffer = makeImpulse(2.8, 3.2);
      convolver.connect(master);
      try {
        var rp = audioCtx.resume();
        if (rp && rp.catch) rp.catch(function () {});
      } catch (e) {}
      return audioCtx;
    } catch (e) {
      console.warn(e);
      audioUnsupported = true;
      PP.toast("当前浏览器不支持实时音频合成，星琴只保留画面");
      return null;
    }
  }

  function createVoice(o) {
    if (!audioCtx) return null;
    var ac = audioCtx;
    var def = o.def || TIMBRES[timbreIndex];
    var t0 = o.when === undefined ? ac.currentTime + 0.006 : o.when;
    var peak = Math.max(0.0005, (o.velocity === undefined ? 1 : o.velocity) * def.amp);

    var out = ac.createGain();
    out.gain.value = 0.0001;
    var dry = ac.createGain();
    dry.gain.value = def.dry;
    var wet = ac.createGain();
    wet.gain.value = def.wet;
    var panner = null;
    if (ac.createStereoPanner) {
      panner = ac.createStereoPanner();
      panner.pan.value = PP.clamp(o.pan || 0, -1, 1);
      out.connect(panner);
      panner.connect(dry);
      panner.connect(wet);
    } else {
      out.connect(dry);
      out.connect(wet);
    }
    dry.connect(master);
    wet.connect(convolver);

    var oscs = [];
    var nodes = [out, dry, wet];
    if (panner) nodes.push(panner);

    function partial(type, freq, level, opts) {
      opts = opts || {};
      var osc = ac.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (opts.detune) osc.detune.value = opts.detune;
      if (opts.toFreq) osc.frequency.exponentialRampToValueAtTime(opts.toFreq, t0 + (opts.glide || 0.25));
      var pg = ac.createGain();
      pg.gain.setValueAtTime(Math.max(0.0001, level), t0);
      if (opts.decay) pg.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.decay);
      osc.connect(pg);
      var tail = pg;
      if (opts.lp) {
        var lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(opts.lp, t0);
        if (opts.lpTo) lp.frequency.exponentialRampToValueAtTime(opts.lpTo, t0 + (opts.lpTime || 1));
        lp.Q.value = 0.5;
        pg.connect(lp);
        tail = lp;
        nodes.push(lp);
      }
      tail.connect(out);
      osc.start(t0);
      oscs.push(osc);
      nodes.push(pg);
    }

    var f = o.freq;
    if (def.id === "wood") {
      partial("sine", f, 0.82);
      partial("sine", f * 4.02, 0.13, { decay: 0.28 });
      partial("sine", f * 2.0, 0.07, { decay: 0.55 });
    } else if (def.id === "glass") {
      partial("triangle", f, 0.5);
      partial("sawtooth", f * 1.004, 0.16, { lp: 1200, lpTo: 700, lpTime: 1.4, detune: 3 });
      partial("sine", f * 2, 0.055);
      partial("triangle", f * 0.5, 0.1);
      partial("sine", f * 3.0, 0.02);
    } else {
      partial("sine", f, 0.58);
      partial("sine", f * 2.004, 0.2, { decay: 1.1 });
      partial("sine", f * 3.008, 0.07, { decay: 0.6 });
      partial("sine", f * 4.16, 0.03, { decay: 0.28 });
    }

    var g = out.gain;
    g.setValueAtTime(0.0001, t0);
    if (def.env === "pad") {
      g.linearRampToValueAtTime(peak, t0 + 0.09);
      g.linearRampToValueAtTime(peak * 0.82, t0 + 0.46);
    } else if (def.env === "pluck") {
      g.linearRampToValueAtTime(peak, t0 + 0.006);
      g.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.26), t0 + 0.17);
      g.exponentialRampToValueAtTime(0.0001, t0 + def.maxLife);
    } else {
      g.linearRampToValueAtTime(peak, t0 + 0.018);
      g.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.62), t0 + 0.55);
      g.linearRampToValueAtTime(Math.max(0.0002, peak * 0.48), t0 + def.maxLife);
    }

    var released = false;
    var maxTimer = null;
    var autoTimer = null;
    function release() {
      if (released) return;
      released = true;
      if (maxTimer) clearTimeout(maxTimer);
      if (autoTimer) clearTimeout(autoTimer);
      var now = ac.currentTime;
      var rel = def.release;
      var gp = out.gain;
      try {
        if (gp.cancelAndHoldAtTime) gp.cancelAndHoldAtTime(now);
        else {
          gp.cancelScheduledValues(now);
          gp.setValueAtTime(gp.value, now);
        }
        gp.exponentialRampToValueAtTime(0.0001, now + rel);
      } catch (e) {}
      var stopAt = now + rel + 0.06;
      for (var i = 0; i < oscs.length; i++) {
        try {
          oscs[i].stop(stopAt);
        } catch (e) {}
      }
      setTimeout(function () {
        for (var j = 0; j < nodes.length; j++) {
          try {
            nodes[j].disconnect();
          } catch (e) {}
        }
      }, (rel + 0.28) * 1000);
    }

    var startDelay = Math.max(0, (t0 - ac.currentTime) * 1000);
    maxTimer = setTimeout(release, startDelay + def.maxLife * 1000 + 20);
    if (o.duration) autoTimer = setTimeout(release, startDelay + o.duration * 1000);

    return { release: release };
  }

  /* ---------- 恒温铺底与自动星轨 ---------- */
  var backing = { on: false, timer: null, nextTime: 0, step: 0, idx: 10, rest: 0, drone: null };

  function startDrone() {
    if (!audioCtx || backing.drone) return;
    var ac = audioCtx;
    var fade = ac.createGain();
    fade.gain.value = 0;
    fade.connect(master);
    var env = ac.createGain();
    env.gain.value = 0.13;
    var lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 560;
    lp.Q.value = 0.4;
    env.connect(lp);
    lp.connect(fade);
    var send = ac.createGain();
    send.gain.value = 0.5;
    fade.connect(send);
    send.connect(convolver);
    var lfo = ac.createOscillator();
    lfo.frequency.value = 0.06;
    var lfoGain = ac.createGain();
    lfoGain.gain.value = 0.022;
    lfo.connect(lfoGain);
    lfoGain.connect(env.gain);
    lfo.start();
    var notes = [
      { f: 130.81, g: 0.2, t: "triangle" },
      { f: 196.0, g: 0.16, t: "triangle" },
      { f: 293.66, g: 0.12, t: "sine" },
      { f: 329.63, g: 0.1, t: "sine" },
    ];
    var nodes = [env, lp, send, lfoGain];
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var osc = ac.createOscillator();
      osc.type = n.t;
      osc.frequency.value = n.f;
      var og = ac.createGain();
      og.gain.value = n.g;
      osc.connect(og);
      og.connect(env);
      osc.start();
      nodes.push(osc, og);
    }
    var now = ac.currentTime;
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + 1.6);
    backing.drone = { fade: fade, nodes: nodes, lfo: lfo, dead: false };
  }

  function stopDrone() {
    var d = backing.drone;
    if (!d) return;
    backing.drone = null;
    if (d.dead) return;
    d.dead = true;
    var now = audioCtx.currentTime;
    var f = d.fade.gain;
    try {
      if (f.cancelAndHoldAtTime) f.cancelAndHoldAtTime(now);
      else {
        f.cancelScheduledValues(now);
        f.setValueAtTime(f.value, now);
      }
      f.linearRampToValueAtTime(0, now + 1.5);
    } catch (e) {}
    setTimeout(function () {
      try {
        d.lfo.stop();
      } catch (e) {}
      for (var i = 0; i < d.nodes.length; i++) {
        var n = d.nodes[i];
        try {
          if (n.stop) n.stop();
        } catch (e) {}
        try {
          n.disconnect();
        } catch (e) {}
      }
      try {
        d.fade.disconnect();
      } catch (e) {}
    }, 1700);
  }

  function scheduleStep(when, step) {
    if (!backing.on) return;
    var noteIndex = null;
    if (backing.rest > 0) {
      backing.rest--;
    } else if (step > 0 && step % 32 === 0) {
      backing.rest = 1;
    } else if (Math.random() < 0.24) {
      backing.rest = Math.random() < 0.55 ? 1 : 2;
    } else {
      var moves = [-2, -1, -1, 0, 1, 1, 2, 3, -3];
      backing.idx = PP.clamp(backing.idx + moves[Math.floor(Math.random() * moves.length)], 5, 19);
      noteIndex = backing.idx;
    }
    if (noteIndex !== null) {
      var info = NOTES[noteIndex];
      createVoice({
        freq: info.freq,
        velocity: 0.27 + Math.random() * 0.08,
        pan: panForCol(info.col),
        def: TIMBRES[timbreIndex],
        when: when,
        duration: 2.2 + Math.random() * 1.2,
      });
      var delay = Math.max(0, (when - audioCtx.currentTime) * 1000);
      var pad = keyByIndex[noteIndex];
      setTimeout(function () {
        if (!backing.on) return;
        flashPad(pad, 360);
        addRippleFor(pad, info.rgb, 0);
      }, delay);
    }
    if (step > 0 && step % 16 === 0 && Math.random() < 0.7) {
      var lowList = [0, 0, 3, 5];
      var low = NOTES[lowList[Math.floor(Math.random() * lowList.length)]];
      createVoice({
        freq: low.freq, velocity: 0.24, pan: 0,
        def: TIMBRES[1], when: when, duration: 2.0,
      });
    }
  }

  function startBacking() {
    var ac = ensureAudio();
    if (!ac) return false;
    if (backing.on) return true;
    backing.on = true;
    backing.idx = 10;
    backing.step = 0;
    backing.rest = 0;
    startDrone();
    backing.nextTime = ac.currentTime + 0.2;
    var tick = function () {
      if (!backing.on) return;
      try {
        while (backing.nextTime < ac.currentTime + 0.4) {
          scheduleStep(backing.nextTime, backing.step);
          backing.nextTime += STEP;
          backing.step++;
        }
      } catch (e) {
        console.warn(e);
      }
    };
    tick();
    backing.timer = setInterval(tick, 55);
    return true;
  }

  function stopBacking() {
    backing.on = false;
    if (backing.timer) {
      clearInterval(backing.timer);
      backing.timer = null;
    }
    stopDrone();
  }

  /* ============================================================
     指针与多指和弦 / 滑奏
     ============================================================ */
  var pointers = new Map();
  var activeCounts = new Map();
  var litTimers = new WeakMap();

  function keyAt(x, y) {
    var el = document.elementFromPoint(x, y);
    return el && el.closest ? el.closest(".key") : null;
  }

  function syncHeldNotes() {
    if (!heldNotes) return;
    var notes = Array.from(activeCounts.keys(), function (key) {
      return NOTES[Number(key.dataset.index)].name;
    });
    var played = notes.slice(0, 5).join(" · ");
    if (notes.length > 5) played += " · +" + (notes.length - 5);
    heldNotes.textContent = played || "滑过连音 · 多指和弦";
    heldNotes.classList.toggle("is-playing", notes.length > 0);
  }

  function incActive(key) {
    var n = (activeCounts.get(key) || 0) + 1;
    activeCounts.set(key, n);
    key.classList.add("active");
    if (n === 1) syncHeldNotes();
  }
  function decActive(key) {
    if (!key) return;
    var n = (activeCounts.get(key) || 0) - 1;
    if (n > 0) {
      activeCounts.set(key, n);
    } else {
      activeCounts.delete(key);
      key.classList.remove("active");
      syncHeldNotes();
    }
  }

  function flashPad(pad, ms) {
    if (!pad) return;
    pad.classList.add("lit");
    var prev = litTimers.get(pad);
    if (prev) clearTimeout(prev);
    var timer = setTimeout(function () {
      pad.classList.remove("lit");
      litTimers.delete(pad);
    }, ms || 360);
    litTimers.set(pad, timer);
  }

  function beginPad(pointerId, key) {
    var rec = pointers.get(pointerId);
    if (!rec) {
      rec = {};
      pointers.set(pointerId, rec);
    }
    var note = NOTES[Number(key.dataset.index)];
    ensureAudio();
    var voice = null;
    if (audioCtx) {
      voice = createVoice({
        freq: note.freq,
        velocity: 1.05,
        pan: panForCol(note.col),
        def: TIMBRES[timbreIndex],
      });
    }
    rec.key = key;
    rec.voice = voice;
    incActive(key);
    addRippleFor(key, note.rgb, 0);
  }

  function releasePointer(pointerId) {
    var rec = pointers.get(pointerId);
    if (!rec) return;
    if (rec.voice) rec.voice.release();
    if (rec.key) decActive(rec.key);
    pointers.delete(pointerId);
  }

  function releaseAll() {
    pointers.forEach(function (rec) {
      if (rec.voice) rec.voice.release();
      if (rec.key) decActive(rec.key);
    });
    pointers.clear();
  }

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var key = e.target && e.target.closest ? e.target.closest(".key") : null;
    if (!key) return;
    e.preventDefault();
    if (pointers.has(e.pointerId)) releasePointer(e.pointerId);
    pointers.set(e.pointerId, {});
    beginPad(e.pointerId, key);
  }

  function onPointerMove(e) {
    var rec = pointers.get(e.pointerId);
    if (!rec) return;
    var next = keyAt(e.clientX, e.clientY);
    if (next === rec.key) return;
    if (rec.voice) rec.voice.release();
    if (rec.key) decActive(rec.key);
    rec.key = null;
    rec.voice = null;
    if (next) beginPad(e.pointerId, next);
  }

  function onPointerUp(e) {
    releasePointer(e.pointerId);
  }

  /* ============================================================
     UI 状态
     ============================================================ */
  function syncBackingUI() {
    backingBtn.classList.toggle("is-on", backing.on);
    backingBtn.setAttribute("aria-pressed", backing.on ? "true" : "false");
    backingBtn.textContent = backing.on ? "伴奏 开" : "伴奏 关";
  }

  function syncTimbreUI() {
    timbreBtn.textContent = "音色 · " + TIMBRES[timbreIndex].label;
  }

  function bind() {
    keyboardEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) releaseAll();
    });
    keyboardEl.addEventListener("contextmenu", function (e) {
      e.preventDefault();
    });

    backingBtn.addEventListener("click", function () {
      if (backing.on) {
        stopBacking();
      } else {
        if (!startBacking()) {
          syncBackingUI();
          return;
        }
      }
      syncBackingUI();
    });

    timbreBtn.addEventListener("click", function () {
      timbreIndex = (timbreIndex + 1) % TIMBRES.length;
      syncTimbreUI();
    });

    var resizeRaf = 0;
    window.addEventListener("resize", function () {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        resizeBg();
      });
    });
  }

  function frame(now) {
    drawBg(now);
    requestAnimationFrame(frame);
  }

  function init() {
    buildKeyboard();
    resizeBg();
    syncBackingUI();
    syncTimbreUI();
    bind();
    if (/[?&]debug=1/.test(location.search)) {
      window.__synth = {
        state: function () {
          return {
            ctx: audioCtx ? audioCtx.state : "none",
            backing: backing.on,
            timbre: TIMBRES[timbreIndex].label,
            unsupported: audioUnsupported,
            pointers: pointers.size,
            ripples: bg.ripples.length,
          };
        },
        level: function () {
          if (!analyser) return 0;
          var arr = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(arr);
          var sum = 0;
          for (var i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
          return Math.sqrt(sum / arr.length);
        },
      };
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

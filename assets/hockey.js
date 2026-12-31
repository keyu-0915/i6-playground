/* 星环冰球 —— 双人对战 / 单人挑战的宽屏空气球桌 */
(function () {
  "use strict";

  var PP = window.PP;
  var $ = PP.$, $$ = PP.$$, clamp = PP.clamp;
  var canvas = $("#rinkCanvas");
  var DEBUG = new URLSearchParams(location.search).get("debug") === "1";

  var ui = {
    menu: $("#menuOverlay"),
    pause: $("#pauseOverlay"),
    end: $("#endOverlay"),
    dock: $("#gameDock"),
    countLayer: $("#countLayer"),
    countText: $("#countText"),
    callout: $("#callout"),
    live: $("#liveMsg"),
    dockTip: $("#dockTip"),
    pauseLabel: $("#pauseLabel"),
    soundBtn: $("#soundBtn"),
    soundLabel: $("#soundLabel"),
    teamL: $("#teamNameL"),
    teamR: $("#teamNameR"),
    matchChip: $("#matchChip"),
    scoreL: $("#scoreL"),
    scoreR: $("#scoreR"),
    endEyebrow: $("#endEyebrow"),
    endTitle: $("#endTitle"),
    endScore: $("#endScore"),
    endNote: $("#endNote"),
    againBtn: $("#againBtn"),
    resumeBtn: $("#resumeBtn")
  };

  var TARGET = 5;
  var MASTER_GAIN = 0.7;
  var LEVELS = {
    easy: { label: "休闲", speed: 1.42, react: 0.22, err: 0.075 },
    normal: { label: "标准", speed: 2.08, react: 0.12, err: 0.035 },
    hard: { label: "硬核", speed: 2.8, react: 0.055, err: 0.013 }
  };

  var state = {
    phase: "menu",
    mode: "duo",
    level: "normal",
    score: [0, 0],
    matchTime: 0,
    winner: -1,
    pausedFrom: null,
    pausedRemain: 0
  };
  var timing = { countdownEnd: 0, goalUntil: 0, countShown: -1 };
  var W = 0, H = 0, REM = 16, DPR = 1;
  var ctx = null;
  var FIELD = null;
  var stars = [];
  var particles = [];
  var trail = [];
  var flash = [0, 0];
  var shake = 0;
  var lastWallSound = 0;
  var pointerMap = new Map();
  var keys = Object.create(null);
  var calloutTimer = 0;
  var lastTs = 0;

  var puck = { x: 0, y: 0, vx: 0, vy: 0, r: 20 };
  var pads = [
    { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, r: 52, pulse: 0 },
    { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, r: 52, pulse: 0 }
  ];
  var ai = { tx: 0, ty: 0, next: 0 };

  /* ---------------- audio ---------------- */
  var soundEnabled = true;
  var soundUnsupported = false;
  var ac = null, master = null, ambientGain = null;
  var mediaBridge = null;

  function ensureAudio() {
    if (soundUnsupported) return null;
    if (ac) {
      if (mediaBridge) mediaBridge.play();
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
      master.gain.value = soundEnabled ? MASTER_GAIN : 0;
      var comp = ac.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.003;
      comp.release.value = 0.2;
      master.connect(comp);
      mediaBridge = PP.createMediaBridge(ac, comp, { id: "hockey-ambient" });
      buildAmbient();
      if (mediaBridge) mediaBridge.play();
      if (ac.state === "suspended") {
        try { ac.resume().catch(function () {}); } catch (e) {}
      }
      return ac;
    } catch (err) {
      soundUnsupported = true;
      syncSoundUI();
      return null;
    }
  }

  function buildAmbient() {
    ambientGain = ac.createGain();
    ambientGain.gain.value = 0;
    ambientGain.connect(master);
    var low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 260;
    low.Q.value = 0.35;
    var sum = ac.createGain();
    sum.gain.value = 0.38;
    low.connect(sum);
    sum.connect(ambientGain);
    var freqs = [65.41, 98, 130.81, 196];
    var gains = [0.17, 0.09, 0.04, 0.018];
    for (var i = 0; i < freqs.length; i++) {
      var o = ac.createOscillator();
      o.type = "sine";
      o.frequency.value = freqs[i];
      var g = ac.createGain();
      g.gain.value = gains[i];
      o.connect(g);
      g.connect(low);
      o.start();
    }
    var lfo = ac.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.09;
    var lg = ac.createGain();
    lg.gain.value = 85;
    lfo.connect(lg);
    lg.connect(low.frequency);
    lfo.start();
  }

  function ambientOn(on) {
    if (!ac || !ambientGain) return;
    var target = on && soundEnabled ? 0.72 : 0;
    var now = ac.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setTargetAtTime(target, now, 0.5);
  }

  function tone(freq, dur, opt) {
    if (!ac || !soundEnabled) return;
    opt = opt || {};
    var t0 = ac.currentTime + (opt.delay || 0);
    var o = ac.createOscillator();
    var g = ac.createGain();
    o.type = opt.type || "sine";
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opt.to) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + dur);
    }
    var vol = Math.max(0.0002, opt.gain || 0.08);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.03, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.045);
  }

  function playCount(n) {
    tone(n > 1 ? 620 : 780, 0.11, { type: "triangle", gain: 0.055 });
  }
  function playGo() {
    tone(880, 0.18, { type: "triangle", gain: 0.07, to: 990 });
    tone(1320, 0.22, { type: "sine", gain: 0.035, delay: 0.06 });
  }
  function playPaddle(power) {
    var f = 450 + power * 290;
    tone(f, 0.13, { type: "triangle", gain: 0.085, to: f * 1.3 });
    tone(f * 2, 0.09, { type: "sine", gain: 0.035 });
  }
  function playWall(power) {
    tone(140 + power * 35, 0.09, { type: "sine", gain: 0.05, to: 68 + power * 22 });
  }
  function playGoal(scorer) {
    var notes = scorer === 0 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25, 880];
    tone(110, 0.32, { type: "sine", gain: 0.08, to: 65 });
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], 0.38, { type: "triangle", gain: 0.062, delay: i * 0.075 });
      tone(notes[i] * 2, 0.2, { type: "sine", gain: 0.02, delay: i * 0.075 });
    }
  }
  function playWin() {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], i === notes.length - 1 ? 1.1 : 0.5, {
        type: i > 3 ? "sine" : "triangle",
        gain: i > 3 ? 0.04 : 0.06,
        delay: i * 0.105
      });
    }
  }

  function syncSoundUI() {
    if (!ui.soundBtn) return;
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
    if (soundEnabled && mediaBridge) mediaBridge.play();
    if (ac && master) {
      var now = ac.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(soundEnabled ? MASTER_GAIN : 0, now, 0.06);
      if (soundEnabled && ac.state === "suspended") {
        try { ac.resume().catch(function () {}); } catch (e) {}
      }
    }
    syncSoundUI();
  }

  /* ---------------- layout ---------------- */

  function computeField() {
    var wide = W / H >= 2.1;
    document.body.dataset.layout = wide ? "wide" : "stacked";
    var bar = document.querySelector(".topbar").getBoundingClientRect();
    var topbarBottom = bar.bottom || REM * 3.8;
    var top = topbarBottom + (wide ? REM * 0.8 : REM * 3.9);
    var bottomPad = Math.max(36, REM * 2.85);
    var h = Math.max(200, H - top - bottomPad);
    var x, w;
    if (wide) {
      var wing = W * 0.17;
      w = Math.min(W - 2 * wing - 2 * REM * 1.2, h * 2.72);
      x = (W - w) / 2;
    } else {
      // Leave room for the goal pocket at both ends; it juts outside the rink wall.
      var goalDepth = Math.max(22, h * 0.072);
      x = Math.max(REM * 0.95, goalDepth + REM * 0.22);
      w = W - x * 2;
    }
    return {
      x: x, y: top, w: w, h: h, cx: x + w / 2, cy: top + h / 2,
      mouthHalf: h * 0.202, goalDepth: Math.max(22, h * 0.072),
      ringR: Math.min(h * 0.265, w * 0.18)
    };
  }

  function applySizes() {
    var pr = Math.max(20, Math.min(62, FIELD.h * 0.082));
    pads[0].r = pr;
    pads[1].r = pr;
    puck.r = Math.max(10, Math.min(27, FIELD.h * 0.033));
  }

  function padBounds(i) {
    var f = FIELD, pr = pads[i].r;
    var pad = Math.max(6, f.h * 0.018);
    var gap = Math.max(8, f.w * 0.006);
    if (i === 0) {
      return {
        minX: f.x + pr + pad, maxX: f.cx - pr - gap,
        minY: f.y + pr + pad, maxY: f.y + f.h - pr - pad
      };
    }
    return {
      minX: f.cx + pr + gap, maxX: f.x + f.w - pr - pad,
      minY: f.y + pr + pad, maxY: f.y + f.h - pr - pad
    };
  }

  function clampTarget(i) {
    var b = padBounds(i), p = pads[i];
    p.tx = clamp(p.tx, b.minX, b.maxX);
    p.ty = clamp(p.ty, b.minY, b.maxY);
  }

  function resetPositions() {
    if (!FIELD) return;
    var f = FIELD;
    pads[0].x = pads[0].tx = f.x + f.w * 0.17;
    pads[0].y = pads[0].ty = f.cy;
    pads[1].x = pads[1].tx = f.x + f.w * 0.83;
    pads[1].y = pads[1].ty = f.cy;
    pads[0].vx = pads[0].vy = pads[1].vx = pads[1].vy = 0;
    pads[0].pulse = pads[1].pulse = 0;
    clampTarget(0);
    clampTarget(1);
    puck.x = f.cx;
    puck.y = f.cy;
    puck.vx = puck.vy = 0;
    trail = [];
    ai.tx = pads[1].x;
    ai.ty = pads[1].y;
    ai.next = 0;
  }

  function buildStars() {
    stars = [];
    var rnd = PP.rng(20261218);
    var count = Math.round(clamp((W * H) / 15000, 70, 190));
    for (var i = 0; i < count; i++) {
      stars.push({
        x: rnd() * W, y: rnd() * H, r: 0.45 + rnd() * 1.55,
        a: 0.18 + rnd() * 0.55, tw: 0.25 + rnd() * 0.8, ph: rnd() * 6.28,
        warm: rnd() < 0.2
      });
    }
  }

  function layout() {
    var old = FIELD;
    var oldPos = old ? {
      x: old.x, y: old.y, w: old.w, h: old.h, cx: old.cx, cy: old.cy,
      pads: pads.map(function (p) { return { x: p.x, y: p.y, tx: p.tx, ty: p.ty, r: p.r }; }),
      puck: { x: puck.x, y: puck.y, vx: puck.vx, vy: puck.vy }
    } : null;

    var g = PP.fitCanvas(canvas, 1.35);
    ctx = g.ctx;
    W = g.w;
    H = g.h;
    DPR = g.dpr;
    REM = PP.rem();

    FIELD = computeField();
    applySizes();
    buildStars();

    if (!oldPos || state.phase === "menu" || state.phase === "over") {
      resetPositions();
    } else {
      var f = FIELD;
      for (var i = 0; i < 2; i++) {
        var op = oldPos.pads[i], p = pads[i];
        p.x = f.x + ((op.x - oldPos.x) / oldPos.w) * f.w;
        p.y = f.y + ((op.y - oldPos.y) / oldPos.h) * f.h;
        p.tx = f.x + ((op.tx - oldPos.x) / oldPos.w) * f.w;
        p.ty = f.y + ((op.ty - oldPos.y) / oldPos.h) * f.h;
        p.vx = p.vy = 0;
        clampTarget(i);
      }
      puck.x = f.x + ((oldPos.puck.x - oldPos.x) / oldPos.w) * f.w;
      puck.y = f.y + ((oldPos.puck.y - oldPos.y) / oldPos.h) * f.h;
      if (state.phase === "playing") {
        puck.vx = oldPos.puck.vx * (f.w / oldPos.w);
        puck.vy = oldPos.puck.vy * (f.h / oldPos.h);
      } else {
        puck.vx = 0;
        puck.vy = 0;
      }
      trail = [];
      ai.tx = pads[1].tx;
      ai.ty = pads[1].ty;
      ai.next = 0;
    }
  }

  /* ---------------- score & UI sync ---------------- */

  function syncScore(animate) {
    ui.scoreL.textContent = state.score[0];
    ui.scoreR.textContent = state.score[1];
    if (animate) {
      [ui.scoreL, ui.scoreR].forEach(function (n) {
        if (n.animate) {
          n.animate(
            [{ transform: "scale(1.22)", opacity: 0.72 }, { transform: "scale(1)", opacity: 1 }],
            { duration: 420, easing: "cubic-bezier(.22,1,.36,1)" }
          );
        }
      });
    }
  }

  function updateTeamNames() {
    if (state.mode === "solo") {
      ui.teamL.textContent = "你 · 冰蓝";
      ui.teamR.textContent = "星环守门员";
      ui.matchChip.textContent = "单人挑战 · " + LEVELS[state.level].label + " · 先到 5 球";
      ui.dockTip.textContent = "难度 " + LEVELS[state.level].label + " · 先到 5 球";
    } else {
      ui.teamL.textContent = "左舷 · 冰蓝";
      ui.teamR.textContent = "右舷 · 暖橙";
      ui.matchChip.textContent = "双人对战 · 先到 5 球";
      ui.dockTip.textContent = "左右各守半边 · 先到 5 球";
    }
  }

  function syncPhaseUI() {
    document.body.dataset.phase = state.phase;
    ui.menu.hidden = state.phase !== "menu";
    ui.pause.hidden = state.phase !== "paused";
    ui.end.hidden = state.phase !== "over";
    ui.dock.hidden = !(state.phase === "countdown" || state.phase === "playing" || state.phase === "goal");
    ui.countLayer.hidden = state.phase !== "countdown";
    ui.pauseLabel.textContent = state.phase === "paused" ? "继续" : "暂停";
  }

  function hideCallout() {
    clearTimeout(calloutTimer);
    ui.callout.classList.remove("show", "tone-left", "tone-right", "tone-gold");
  }

  function showCallout(text, tone, ms) {
    clearTimeout(calloutTimer);
    ui.callout.textContent = text;
    ui.callout.classList.remove("tone-left", "tone-right", "tone-gold");
    ui.callout.classList.add("tone-" + (tone || "gold"), "show");
    calloutTimer = setTimeout(function () {
      ui.callout.classList.remove("show");
    }, ms || 1100);
  }

  function showCount(n) {
    ui.countText.textContent = n;
    ui.countText.style.animation = "none";
    void ui.countText.offsetWidth;
    ui.countText.style.animation = "";
  }

  function formatTime(sec) {
    var s = Math.max(0, Math.round(sec));
    return PP.pad2(Math.floor(s / 60)) + ":" + PP.pad2(s % 60);
  }

  /* ---------------- menu ---------------- */

  function selectMode(mode) {
    state.mode = mode === "solo" ? "solo" : "duo";
    $$(".mode-card").forEach(function (b) {
      var on = b.dataset.mode === state.mode;
      b.classList.toggle("is-selected", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("#levelRow").hidden = state.mode !== "solo";
    updateTeamNames();
  }

  function selectLevel(level) {
    if (!LEVELS[level]) return;
    state.level = level;
    $$(".level-chip").forEach(function (b) {
      var on = b.dataset.level === level;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    updateTeamNames();
  }

  function goMenu() {
    state.phase = "menu";
    state.pausedFrom = null;
    hideCallout();
    particles = [];
    trail = [];
    flash = [0, 0];
    shake = 0;
    resetPositions();
    syncScore(false);
    updateTeamNames();
    syncPhaseUI();
    ambientOn(false);
    ui.live.textContent = "已回到模式选择。";
  }

  function startGame() {
    ensureAudio();
    hideCallout();
    particles = [];
    trail = [];
    flash = [0, 0];
    shake = 0;
    state.score = [0, 0];
    state.matchTime = 0;
    state.winner = -1;
    state.pausedFrom = null;
    timing.countShown = -1;
    timing.countdownEnd = performance.now() + 3000;
    state.phase = "countdown";
    pointerMap.clear();
    resetPositions();
    syncScore(false);
    updateTeamNames();
    syncPhaseUI();
    ambientOn(true);
    ui.countLayer.hidden = false;
    ui.live.textContent = state.mode === "solo"
      ? "单人挑战开始，难度" + LEVELS[state.level].label + "，先到 5 球。"
      : "双人对战开始，先到 5 球。";
  }

  function pauseGame() {
    if (!(state.phase === "countdown" || state.phase === "playing" || state.phase === "goal")) return;
    var now = performance.now();
    state.pausedFrom = state.phase;
    state.pausedRemain = state.phase === "countdown"
      ? Math.max(0, timing.countdownEnd - now)
      : state.phase === "goal" ? Math.max(0, timing.goalUntil - now) : 0;
    state.phase = "paused";
    hideCallout();
    syncPhaseUI();
    ambientOn(false);
    ui.live.textContent = "比赛已暂停。";
    try { ui.resumeBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  function resumeGame() {
    if (state.phase !== "paused") return;
    var now = performance.now();
    state.phase = state.pausedFrom || "playing";
    state.pausedFrom = null;
    if (state.phase === "countdown") {
      timing.countdownEnd = now + state.pausedRemain;
      timing.countShown = -1;
    } else if (state.phase === "goal") {
      timing.goalUntil = now + state.pausedRemain;
    }
    ambientOn(true);
    syncPhaseUI();
    syncScore(false);
    ui.live.textContent = "继续比赛。";
  }

  function togglePause() {
    if (state.phase === "paused") resumeGame();
    else pauseGame();
  }

  function finishGame(winner) {
    state.phase = "over";
    state.winner = winner;
    state.pausedFrom = null;
    hideCallout();
    syncPhaseUI();
    ambientOn(false);
    ui.endScore.textContent = state.score[0] + " : " + state.score[1];
    if (state.mode === "solo") {
      if (winner === 0) {
        ui.endEyebrow.textContent = "YOU WIN · 挑战成功";
        ui.endTitle.textContent = "你守住了星环！";
        ui.endNote.textContent = "难度：" + LEVELS[state.level].label + " · 用时 " + formatTime(state.matchTime) + " · 守门员今天也服气。";
      } else {
        ui.endEyebrow.textContent = "ORBITAL KEEPER WINS · 守门员赢了";
        ui.endTitle.textContent = "星环守门员赢了这一局";
        ui.endNote.textContent = "难度：" + LEVELS[state.level].label + " · 用时 " + formatTime(state.matchTime) + " · 再来一次，说不定就翻盘。";
      }
    } else {
      ui.endEyebrow.textContent = "FINAL WHISTLE · 终场";
      ui.endTitle.textContent = winner === 0 ? "冰蓝赢下这一局" : "暖橙赢下这一局";
      ui.endNote.textContent = "用时 " + formatTime(state.matchTime) + " · " + (winner === 0 ? "好球，把这份高兴带回副驾驶。" : "漂亮的回击，下一局换你领先。");
    }
    ui.live.textContent = "比赛结束。" + ui.endTitle.textContent + "，比分 " + state.score[0] + " 比 " + state.score[1] + "。";
    playWin();
    try { ui.againBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ---------------- input ---------------- */

  function activePhase() {
    return state.phase === "countdown" || state.phase === "playing" || state.phase === "goal";
  }

  function playerForX(x) {
    if (state.mode === "solo") return 0;
    return x < W / 2 ? 0 : 1;
  }

  function setTargetFromPointer(side, x, y) {
    pads[side].tx = x;
    pads[side].ty = y;
    clampTarget(side);
  }

  function onPointerDown(e) {
    if (!activePhase()) return;
    var side = playerForX(e.clientX);
    pointerMap.set(e.pointerId, side);
    setTargetFromPointer(side, e.clientX, e.clientY);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!activePhase()) return;
    var side = pointerMap.get(e.pointerId);
    if (side === undefined) {
      if (e.pointerType !== "mouse") return;
      side = playerForX(e.clientX);
    }
    setTargetFromPointer(side, e.clientX, e.clientY);
  }

  function onPointerEnd(e) {
    pointerMap.delete(e.pointerId);
  }

  var KEY_NAMES = {
    w: 1, a: 1, s: 1, d: 1, arrowup: 1, arrowdown: 1, arrowleft: 1, arrowright: 1
  };

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.toLowerCase();
    if (k === "p") {
      if (state.phase === "paused") resumeGame();
      else if (activePhase()) pauseGame();
      if (state.phase === "paused" || activePhase()) e.preventDefault();
      return;
    }
    if (k === "escape" && state.phase === "paused") {
      resumeGame();
      e.preventDefault();
      return;
    }
    if (!activePhase() || !KEY_NAMES[k]) return;
    keys[k] = true;
    e.preventDefault();
  }

  function onKeyUp(e) {
    var k = e.key.toLowerCase();
    if (KEY_NAMES[k]) keys[k] = false;
  }

  function clearKeys() {
    for (var k in keys) keys[k] = false;
  }

  function applyKeyboardTargets(dt) {
    var speed = FIELD.h * 1.55 * dt;
    var leftX = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    var leftY = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
    if (state.mode === "solo") {
      leftX += (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0);
      leftY += (keys.arrowdown ? 1 : 0) - (keys.arrowup ? 1 : 0);
      leftX = clamp(leftX, -1, 1);
      leftY = clamp(leftY, -1, 1);
      if (leftX || leftY) {
        pads[0].tx += leftX * speed;
        pads[0].ty += leftY * speed;
        clampTarget(0);
      }
      return;
    }
    if (leftX || leftY) {
      var len = Math.hypot(leftX, leftY) || 1;
      pads[0].tx += (leftX / len) * speed;
      pads[0].ty += (leftY / len) * speed;
      clampTarget(0);
    }
    var rightX = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0);
    var rightY = (keys.arrowdown ? 1 : 0) - (keys.arrowup ? 1 : 0);
    if (rightX || rightY) {
      var rlen = Math.hypot(rightX, rightY) || 1;
      pads[1].tx += (rightX / rlen) * speed;
      pads[1].ty += (rightY / rlen) * speed;
      clampTarget(1);
    }
  }

  function humanSpeed() {
    return FIELD.h * 2.9;
  }

  function movePad(i, maxSpeed, dt) {
    var p = pads[i];
    var dx = p.tx - p.x, dy = p.ty - p.y;
    var dist = Math.hypot(dx, dy);
    var ox = p.x, oy = p.y;
    if (dist > 0.001) {
      var step = Math.min(dist, maxSpeed * dt);
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
    if (dt > 0.0001) {
      p.vx = (p.x - ox) / dt;
      p.vy = (p.y - oy) / dt;
    }
    p.pulse *= Math.max(0, 1 - dt * 6.5);
  }

  function predictYAt(xTarget) {
    var f = FIELD, p = puck;
    if (p.vx <= 8) return p.y;
    var t = (xTarget - p.x) / p.vx;
    if (t <= 0) return p.y;
    var yTop = f.y + p.r, yBot = f.y + f.h - p.r;
    var len = yBot - yTop;
    if (len <= 1) return f.cy;
    var off = (p.y - yTop) + p.vy * t;
    var m = ((off % (2 * len)) + 2 * len) % (2 * len);
    return yTop + (m <= len ? m : 2 * len - m);
  }

  function aiThink(nowSec) {
    var lv = LEVELS[state.level];
    var f = FIELD, p = puck, a = pads[1], b = padBounds(1);
    var ppr = a.r + p.r;
    var defenseX = f.x + f.w - f.h * 0.30;
    defenseX = clamp(defenseX, b.minX, b.maxX);
    var tx = defenseX, ty = f.cy;

    if (p.x > defenseX && p.vx > -25) {
      tx = Math.min(b.maxX, p.x + ppr * 0.78);
      ty = p.y + p.vy * 0.06;
    } else if (p.vx > 12) {
      tx = defenseX;
      ty = predictYAt(defenseX);
    } else {
      ty = f.cy + (p.y - f.cy) * 0.35;
    }
    if (state.level === "hard" && p.x > f.cx + f.w * 0.06 && Math.abs(p.vx) < 70) {
      tx = Math.min(b.maxX, p.x + ppr * 0.86);
    }
    var err = lv.err * f.h;
    tx += (Math.random() * 2 - 1) * err * 0.3;
    ty += (Math.random() * 2 - 1) * err;
    ai.tx = clamp(tx, b.minX, b.maxX);
    ai.ty = clamp(ty, b.minY, b.maxY);
    ai.next = nowSec + lv.react;
  }

  function updatePaddles(dt, nowSec) {
    applyKeyboardTargets(dt);
    movePad(0, humanSpeed(), dt);
    if (state.mode === "duo") {
      movePad(1, humanSpeed(), dt);
    } else {
      if (nowSec >= ai.next) aiThink(nowSec);
      pads[1].tx = ai.tx;
      pads[1].ty = ai.ty;
      movePad(1, LEVELS[state.level].speed * FIELD.h, dt);
    }
  }

  /* ---------------- physics ---------------- */

  function baseSpeed() {
    return FIELD.h * 1.27;
  }

  function padColor(i) {
    return i === 0
      ? { a: "#e9fffc", b: "#6cebd6", c: "#10717a", glow: "rgba(105,236,219,.86)", rim: "rgba(192,255,247,.56)", ring: "rgba(178,255,246,.28)", rgb: "122,242,221" }
      : { a: "#fff3ea", b: "#ff9879", c: "#8e3e2d", glow: "rgba(255,151,117,.86)", rim: "rgba(255,221,204,.56)", ring: "rgba(255,214,193,.27)", rgb: "255,155,123" };
  }

  function spawnParticles(x, y, rgb, n, speed, size) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = speed * (0.28 + Math.random() * 0.95);
      var life = 0.35 + Math.random() * 0.55;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: life, max: life, rgb: rgb, size: size * (0.45 + Math.random() * 0.9)
      });
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  }

  function onWallBounce(nx, ny) {
    var now = performance.now();
    if (now - lastWallSound > 80) {
      lastWallSound = now;
      var p = Math.min(1, Math.hypot(puck.vx, puck.vy) / (baseSpeed() * 1.4));
      playWall(p);
    }
    spawnParticles(puck.x - nx * puck.r, puck.y - ny * puck.r, "186,228,243", 2, 170, 2.3);
  }

  function goal(scorer) {
    state.score[scorer]++;
    state.scorer = scorer;
    flash[scorer] = 1;
    shake = 0.22;
    syncScore(true);
    trail = [];
    var f = FIELD;
    if (scorer === 1) {
      puck.x = f.x - f.goalDepth * 0.42;
      spawnParticles(f.x + 4, f.cy, "255,155,123", 34, 620, 4.2);
    } else {
      puck.x = f.x + f.w + f.goalDepth * 0.42;
      spawnParticles(f.x + f.w - 4, f.cy, "122,242,221", 34, 620, 4.2);
    }
    puck.y = f.cy;
    puck.vx = puck.vy = 0;
    state.phase = "goal";
    timing.goalUntil = performance.now() + 1500;
    syncPhaseUI();
    playGoal(scorer);
    showCallout(scorer === 0 ? "冰蓝入网" : "暖橙入网", scorer === 0 ? "left" : "right", 1250);
    ui.live.textContent = (scorer === 0 ? "冰蓝" : "暖橙") + "得分，当前 " + state.score[0] + " 比 " + state.score[1] + "。";
  }

  function collidePaddles(dt) {
    var p = puck;
    for (var i = 0; i < 2; i++) {
      var pad = pads[i];
      var dx = p.x - pad.x, dy = p.y - pad.y;
      var minD = pad.r + p.r;
      var d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      var dist = Math.sqrt(d2);
      if (dist < 0.0001) { dx = i === 0 ? 1 : -1; dy = 0; dist = 1; }
      var nx = dx / dist, ny = dy / dist;
      p.x = pad.x + nx * (minD + 0.15);
      p.y = pad.y + ny * (minD + 0.15);
      var rvx = p.vx - pad.vx, rvy = p.vy - pad.vy;
      var vn = rvx * nx + rvy * ny;
      var base = baseSpeed();
      if (vn < 0) {
        var e = 0.94;
        p.vx -= (1 + e) * vn * nx;
        p.vy -= (1 + e) * vn * ny;
      } else {
        p.vx += nx * base * 0.35;
        p.vy += ny * base * 0.35;
      }
      var sp = Math.hypot(p.vx, p.vy);
      if (sp < base * 0.84) {
        var k = (base * 0.84) / Math.max(sp, 1);
        p.vx *= k;
        p.vy *= k;
        sp = base * 0.84;
      }
      var maxSp = base * 1.72;
      if (sp > maxSp) {
        p.vx *= maxSp / sp;
        p.vy *= maxSp / sp;
        sp = maxSp;
      }
      pad.pulse = 1;
      var col = padColor(i);
      spawnParticles(p.x - nx * p.r, p.y - ny * p.r, col.rgb, 8, 310, 3.3);
      playPaddle(clamp(sp / (base * 1.5), 0, 1));
      ui.live.textContent = (i === 0 ? "冰蓝" : state.mode === "solo" ? "守门员" : "暖橙") + "击球。";
    }
  }

  function physicsStep(dt) {
    var f = FIELD, p = puck;
    var steps = 3;
    var h = dt / steps;
    var mouthReach = f.mouthHalf - p.r * 0.28;
    for (var s = 0; s < steps; s++) {
      if (state.phase !== "playing") return;
      p.x += p.vx * h;
      p.y += p.vy * h;

      if (p.y - p.r < f.y) {
        p.y = f.y + p.r;
        if (p.vy < 0) p.vy = -p.vy * 0.985;
        onWallBounce(0, 1);
      } else if (p.y + p.r > f.y + f.h) {
        p.y = f.y + f.h - p.r;
        if (p.vy > 0) p.vy = -p.vy * 0.985;
        onWallBounce(0, -1);
      }

      if (p.x - p.r < f.x) {
        if (p.vx < 0 && Math.abs(p.y - f.cy) < mouthReach) { goal(1); return; }
        p.x = f.x + p.r;
        if (p.vx < 0) p.vx = Math.abs(p.vx) * 0.985;
        onWallBounce(1, 0);
      } else if (p.x + p.r > f.x + f.w) {
        if (p.vx > 0 && Math.abs(p.y - f.cy) < mouthReach) { goal(0); return; }
        p.x = f.x + f.w - p.r;
        if (p.vx > 0) p.vx = -Math.abs(p.vx) * 0.985;
        onWallBounce(-1, 0);
      }
      collidePaddles(dt);
    }
  }

  function serve(dir, afterGoal) {
    var f = FIELD;
    puck.x = f.cx;
    puck.y = f.cy;
    puck.vx = puck.vy = 0;
    var base = baseSpeed() * 0.95;
    var angle = (Math.random() * 2 - 1) * 0.4;
    puck.vx = dir * Math.cos(angle) * base;
    puck.vy = Math.sin(angle) * base;
    trail = [];
    ai.next = 0;
    state.phase = "playing";
    syncPhaseUI();
    if (!afterGoal) {
      showCallout("开球！", "gold", 720);
      playGo();
    } else {
      hideCallout();
    }
  }

  function afterGoal() {
    var scorer = state.scorer;
    if (state.score[scorer] >= TARGET) { finishGame(scorer); return; }
    hideCallout();
    serve(scorer === 0 ? 1 : -1, true);
    ui.live.textContent = "继续比赛。";
  }

  function decayEffects(dt) {
    flash[0] = Math.max(0, flash[0] - dt * 1.5);
    flash[1] = Math.max(0, flash[1] - dt * 1.5);
    shake = Math.max(0, shake - dt * 1.35);
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-dt * 1.7);
      p.vy *= Math.exp(-dt * 1.7);
    }
  }

  /* ---------------- update ---------------- */

  function update(dt, nowMs) {
    if (state.phase === "paused") return;
    if (state.phase === "countdown") {
      updatePaddles(dt, nowMs / 1000);
      var remain = timing.countdownEnd - nowMs;
      if (remain <= 0) {
        state.phase = "playing";
        var dir0 = Math.random() < 0.5 ? -1 : 1;
        serve(dir0, false);
      } else {
        var n = Math.ceil(remain / 1000);
        if (n !== timing.countShown) {
          timing.countShown = n;
          showCount(n);
          playCount(n);
        }
      }
      decayEffects(dt);
      return;
    }
    if (state.phase === "playing") {
      state.matchTime += dt;
      updatePaddles(dt, nowMs / 1000);
      physicsStep(dt);
      if (trail.length === 0 || Math.hypot(puck.x - trail[0].x, puck.y - trail[0].y) > 2) {
        trail.push({ x: puck.x, y: puck.y });
        if (trail.length > 18) trail.shift();
      }
      decayEffects(dt);
      return;
    }
    if (state.phase === "goal") {
      updatePaddles(dt, nowMs / 1000);
      decayEffects(dt);
      if (nowMs >= timing.goalUntil) afterGoal();
      return;
    }
    decayEffects(dt);
  }

  /* ---------------- drawing ---------------- */

  function rrPath(c, x, y, w, h, r) {
    var tl, tr, br, bl;
    if (Array.isArray(r)) { tl = r[0]; tr = r[1]; br = r[2]; bl = r[3]; }
    else tl = tr = br = bl = r;
    var lim = Math.min(Math.abs(w), Math.abs(h)) / 2;
    tl = Math.min(tl, lim); tr = Math.min(tr, lim); br = Math.min(br, lim); bl = Math.min(bl, lim);
    c.beginPath();
    c.moveTo(x + tl, y);
    c.lineTo(x + w - tr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + tr);
    c.lineTo(x + w, y + h - br);
    c.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    c.lineTo(x + bl, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - bl);
    c.lineTo(x, y + tl);
    c.quadraticCurveTo(x, y, x + tl, y);
    c.closePath();
  }

  function goalPath(c, side) {
    var f = FIELD, gx = side === 0 ? f.x : f.x + f.w;
    var y0 = f.cy - f.mouthHalf, y1 = f.cy + f.mouthHalf, gd = f.goalDepth;
    var rad = Math.min(gd * 0.72, f.mouthHalf * 0.55);
    c.beginPath();
    if (side === 0) {
      c.moveTo(gx + 3, y0);
      c.lineTo(gx - gd + rad, y0);
      c.quadraticCurveTo(gx - gd, y0, gx - gd, y0 + rad);
      c.lineTo(gx - gd, y1 - rad);
      c.quadraticCurveTo(gx - gd, y1, gx - gd + rad, y1);
      c.lineTo(gx + 3, y1);
    } else {
      c.moveTo(gx - 3, y0);
      c.lineTo(gx + gd - rad, y0);
      c.quadraticCurveTo(gx + gd, y0, gx + gd, y0 + rad);
      c.lineTo(gx + gd, y1 - rad);
      c.quadraticCurveTo(gx + gd, y1, gx + gd - rad, y1);
      c.lineTo(gx - 3, y1);
    }
    c.closePath();
  }

  function drawBackground(t) {
    if (!ctx) return;
    var light = PP.isLight();
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, light ? "#eef6fa" : "#071521");
    g.addColorStop(0.45, light ? "#e5eff4" : "#050b13");
    g.addColorStop(1, light ? "#edf1f2" : "#070a10");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    var gl = ctx.createRadialGradient(W * 0.1, H * 0.2, 0, W * 0.1, H * 0.2, H * 0.95);
    gl.addColorStop(0, light ? "rgba(135,199,215,.36)" : "rgba(55,157,178,.20)");
    gl.addColorStop(0.55, light ? "rgba(135,199,215,.10)" : "rgba(55,157,178,.035)");
    gl.addColorStop(1, light ? "rgba(135,199,215,0)" : "rgba(55,157,178,0)");
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, W, H);
    var gr = ctx.createRadialGradient(W * 0.92, H * 0.85, 0, W * 0.92, H * 0.85, H * 0.9);
    gr.addColorStop(0, light ? "rgba(240,167,139,.30)" : "rgba(185,87,59,.18)");
    gr.addColorStop(0.55, light ? "rgba(240,167,139,.07)" : "rgba(185,87,59,.028)");
    gr.addColorStop(1, light ? "rgba(240,167,139,0)" : "rgba(185,87,59,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    var gc = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, W * 0.35);
    gc.addColorStop(0, light ? "rgba(120,170,190,.14)" : "rgba(79,139,168,.085)");
    gc.addColorStop(1, light ? "rgba(120,170,190,0)" : "rgba(79,139,168,0)");
    ctx.fillStyle = gc;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var a = s.a * (0.62 + 0.38 * Math.sin(t * s.tw + s.ph));
      ctx.fillStyle = light
        ? (s.warm ? "rgba(130,105,70," + (a * 0.5).toFixed(3) + ")" : "rgba(70,95,120," + (a * 0.5).toFixed(3) + ")")
        : (s.warm ? "rgba(255,226,196," + a.toFixed(3) + ")" : "rgba(208,238,255," + a.toFixed(3) + ")");
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 6.2832);
      ctx.fill();
    }
    // A few faint halo arcs across the wide backdrop.
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.strokeStyle = light ? "rgba(60,95,115,.12)" : "rgba(169,232,246,.035)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, W * 0.32, H * 0.36, -0.18, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, W * 0.39, H * 0.3, 0.24, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawRink() {
    var f = FIELD;
    if (!f) return;
    var light = PP.isLight();
    var rad = Math.min(60, f.h * 0.105);

    // Broad, soft rim halos rather than a single costly shadowBlur on a huge path.
    ctx.save();
    for (var w = 0; w < 3; w++) {
      var extra = 4 + w * 9;
      rrPath(ctx, f.x - extra, f.y - extra, f.w + extra * 2, f.h + extra * 2, rad + extra);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = light
        ? (w === 0 ? "rgba(55,112,135,.38)" : "rgba(55,112,135," + (w === 1 ? ".13" : ".06") + ")")
        : (w === 0 ? "rgba(134,229,242,.22)" : "rgba(110,205,221," + (w === 1 ? ".065" : ".03") + ")");
      ctx.stroke();
    }
    ctx.restore();

    rrPath(ctx, f.x, f.y, f.w, f.h, rad);
    var fill = ctx.createLinearGradient(f.x, f.y, f.x + f.w * 0.25, f.y + f.h);
    if (light) {
      fill.addColorStop(0, "rgba(253,254,255,.98)");
      fill.addColorStop(0.48, "rgba(231,243,248,.98)");
      fill.addColorStop(1, "rgba(214,232,240,.98)");
    } else {
      fill.addColorStop(0, "rgba(17,36,50,.88)");
      fill.addColorStop(0.48, "rgba(9,21,32,.9)");
      fill.addColorStop(1, "rgba(6,13,22,.93)");
    }
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.save();
    rrPath(ctx, f.x, f.y, f.w, f.h, rad);
    ctx.clip();
    var sheen = ctx.createLinearGradient(f.x + f.w * 0.12, f.y, f.x + f.w * 0.5, f.y + f.h);
    sheen.addColorStop(0, light ? "rgba(255,255,255,.8)" : "rgba(155,224,241,.065)");
    sheen.addColorStop(0.45, light ? "rgba(255,255,255,0)" : "rgba(155,224,241,0)");
    sheen.addColorStop(1, light ? "rgba(255,190,150,.18)" : "rgba(255,163,120,.035)");
    ctx.fillStyle = sheen;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.restore();

    rrPath(ctx, f.x, f.y, f.w, f.h, rad);
    ctx.lineWidth = Math.max(1.1, f.h * 0.0028);
    ctx.strokeStyle = light ? "rgba(60,105,125,.44)" : "rgba(174,235,246,.28)";
    ctx.stroke();
    var inset = Math.max(7, f.h * 0.017);
    rrPath(ctx, f.x + inset, f.y + inset, f.w - inset * 2, f.h - inset * 2, Math.max(8, rad - inset));
    ctx.lineWidth = 1;
    ctx.strokeStyle = light ? "rgba(60,105,125,.14)" : "rgba(172,231,246,.075)";
    ctx.stroke();

    // Centre line and star-ring.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(f.cx, f.y + inset + 10);
    ctx.lineTo(f.cx, f.y + f.h - inset - 10);
    ctx.setLineDash([2, Math.max(8, f.h * 0.024)]);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.2, f.h * 0.0024);
    ctx.strokeStyle = light ? "rgba(60,105,125,.3)" : "rgba(194,235,248,.13)";
    ctx.stroke();
    ctx.setLineDash([]);
    var ringR = f.ringR;
    ctx.lineWidth = Math.max(1, f.h * 0.0021);
    ctx.strokeStyle = light ? "rgba(60,105,125,.32)" : "rgba(199,238,249,.17)";
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.4, f.h * 0.0031);
    ctx.strokeStyle = light ? "rgba(19,142,124,.55)" : "rgba(122,242,221,.33)";
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, ringR, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = light ? "rgba(203,95,68,.52)" : "rgba(255,155,123,.31)";
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, ringR, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
    ctx.strokeStyle = light ? "rgba(60,105,125,.14)" : "rgba(195,235,247,.075)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 8]);
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, ringR * 0.66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (var d = 0; d < 6; d++) {
      var ang = (d / 6) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.arc(f.cx + Math.cos(ang) * ringR, f.cy + Math.sin(ang) * ringR, Math.max(1.2, f.h * 0.0028), 0, Math.PI * 2);
      ctx.fillStyle = light ? "rgba(60,105,125,.35)" : "rgba(232,247,253,.28)";
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGoals() {
    var f = FIELD;
    var light = PP.isLight();
    for (var side = 0; side < 2; side++) {
      var gx = side === 0 ? f.x : f.x + f.w;
      var team = side === 0 ? padColor(0) : padColor(1);
      var scorer = side === 0 ? 1 : 0;
      var fl = flash[scorer];
      var col = team.rgb;
      var y0 = f.cy - f.mouthHalf, y1 = f.cy + f.mouthHalf;
      var gd = f.goalDepth;
      var x0 = side === 0 ? gx - gd : gx + gd;

      ctx.save();
      goalPath(ctx, side);
      var pfill = ctx.createLinearGradient(gx, 0, x0, 0);
      if (light) {
        pfill.addColorStop(0, side === 0 ? "rgba(224,240,246,.98)" : "rgba(250,232,224,.98)");
        pfill.addColorStop(1, side === 0 ? "rgba(203,226,236,.98)" : "rgba(242,213,202,.98)");
      } else {
        pfill.addColorStop(0, side === 0 ? "rgba(7,19,27,.97)" : "rgba(28,15,19,.97)");
        pfill.addColorStop(1, "rgba(4,8,13,.98)");
      }
      ctx.fillStyle = pfill;
      ctx.fill();

      // Net lines, clipped to the pocket.
      ctx.save();
      goalPath(ctx, side);
      ctx.clip();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(" + col + "," + (0.15 + fl * 0.35) + ")";
      for (var n = 1; n <= 4; n++) {
        var lx = side === 0 ? gx - (gd * n) / 5 : gx + (gd * n) / 5;
        ctx.beginPath();
        ctx.moveTo(lx, y0 - 2);
        ctx.lineTo(lx, y1 + 2);
        ctx.stroke();
      }
      for (var m = 1; m <= 3; m++) {
        var ly = y0 + ((y1 - y0) * m) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.min(gx, x0) - 6, ly);
        ctx.lineTo(Math.max(gx, x0) + 6, ly);
        ctx.stroke();
      }
      ctx.restore();

      goalPath(ctx, side);
      ctx.lineWidth = Math.max(1.3, f.h * 0.0031);
      ctx.strokeStyle = "rgba(" + col + "," + (0.42 + fl * 0.45) + ")";
      ctx.stroke();

      // Mouth glow.
      ctx.save();
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      var rg = ctx.createRadialGradient(gx, f.cy, 0, gx, f.cy, f.mouthHalf * 0.95);
      rg.addColorStop(0, "rgba(" + col + "," + (0.12 + fl * 0.2) + ")");
      rg.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(gx, f.cy, f.mouthHalf * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Posts.
      ctx.save();
      ctx.fillStyle = "rgb(" + col + ")";
      ctx.shadowColor = "rgba(" + col + ",.9)";
      ctx.shadowBlur = Math.min(20, f.h * 0.03);
      for (var k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.arc(gx, f.cy + k * f.mouthHalf, Math.max(2, f.h * 0.004), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    }
  }

  function drawTrail() {
    if (trail.length < 2) return;
    var light = PP.isLight();
    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    ctx.lineCap = "round";
    for (var i = 1; i < trail.length; i++) {
      var a = i / trail.length;
      ctx.strokeStyle = light
        ? "rgba(190,140,55," + (a * a * 0.36).toFixed(3) + ")"
        : "rgba(255,204,116," + (a * a * 0.26).toFixed(3) + ")";
      ctx.lineWidth = Math.max(1, puck.r * 1.7 * a);
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    if (!particles.length) return;
    var light = PP.isLight();
    ctx.save();
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = Math.max(0, p.life / p.max);
      ctx.fillStyle = "rgba(" + p.rgb + "," + (a * 0.72).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.45 + a * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPaddles() {
    for (var i = 0; i < 2; i++) {
      var p = pads[i], col = padColor(i);
      // pulse ring
      if (p.pulse > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = "rgba(" + col.rgb + "," + (p.pulse * 0.38).toFixed(3) + ")";
        ctx.lineWidth = Math.max(1.2, p.r * 0.035);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1.1 + (1 - p.pulse) * 0.45), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      var g = ctx.createRadialGradient(
        p.x - p.r * 0.32, p.y - p.r * 0.36, p.r * 0.08,
        p.x, p.y, p.r
      );
      g.addColorStop(0, col.a);
      g.addColorStop(0.27, col.a);
      g.addColorStop(0.63, col.b);
      g.addColorStop(0.9, col.c);
      g.addColorStop(1, "rgba(" + col.rgb + ",.35)");
      ctx.shadowColor = col.glow;
      ctx.shadowBlur = Math.min(32, p.r * 0.62);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, p.r * 0.032);
      ctx.strokeStyle = col.rim;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r - 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = Math.max(1, p.r * 0.022);
      ctx.strokeStyle = col.ring;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      // little star mark on the paddle
      ctx.fillStyle = "rgba(255,255,255,.7)";
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.26, p.y - p.r * 0.3, Math.max(1.5, p.r * 0.105), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPuck() {
    ctx.save();
    ctx.shadowColor = "rgba(255,197,105,.85)";
    ctx.shadowBlur = Math.min(38, puck.r * 1.7);
    var g = ctx.createRadialGradient(
      puck.x - puck.r * 0.32, puck.y - puck.r * 0.38, puck.r * 0.08,
      puck.x, puck.y, puck.r
    );
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.35, "#fff3ce");
    g.addColorStop(0.76, "#ffc265");
    g.addColorStop(1, "#e88d37");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, puck.r * 0.075);
    ctx.strokeStyle = "rgba(255,246,218,.55)";
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, puck.r - 0.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function render(nowMs) {
    if (!ctx || !FIELD) return;
    ctx.clearRect(0, 0, W, H);
    drawBackground(nowMs / 1000);
    ctx.save();
    if (shake > 0.01) {
      ctx.translate((Math.random() * 2 - 1) * shake * 15, (Math.random() * 2 - 1) * shake * 9);
    }
    drawRink();
    drawGoals();
    drawTrail();
    drawParticles();
    drawPaddles();
    drawPuck();
    ctx.restore();
  }

  /* ---------------- main loop ---------------- */

  function loop(now) {
    requestAnimationFrame(loop);
    var dt = lastTs ? Math.min(0.04, Math.max(0.001, (now - lastTs) / 1000)) : 0.016;
    lastTs = now;
    update(dt, now);
    render(now);
  }

  /* ---------------- wire up ---------------- */

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);
  window.addEventListener("resize", layout);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      clearKeys();
      pointerMap.clear();
      if (activePhase()) pauseGame();
    }
  });

  $$(".mode-card").forEach(function (b) {
    b.addEventListener("click", function () { selectMode(b.dataset.mode); });
  });
  $$(".level-chip").forEach(function (b) {
    b.addEventListener("click", function () { selectLevel(b.dataset.level); });
  });
  $("#startBtn").addEventListener("click", startGame);
  $("#againBtn").addEventListener("click", startGame);
  $("#menuBtn").addEventListener("click", goMenu);
  $("#pauseBtn").addEventListener("click", togglePause);
  $("#endBtn").addEventListener("click", goMenu);
  $("#resumeBtn").addEventListener("click", resumeGame);
  $("#pauseRestartBtn").addEventListener("click", startGame);
  ui.soundBtn.addEventListener("click", toggleSound);

  layout();
  syncScore(false);
  syncSoundUI();
  selectMode("duo");
  selectLevel("normal");
  goMenu();
  requestAnimationFrame(loop);

  if (DEBUG) {
    window.__hockey = {
      state: function () {
        return {
          phase: state.phase, mode: state.mode, level: state.level,
          score: state.score.slice(), matchTime: state.matchTime,
          winner: state.winner, pausedFrom: state.pausedFrom,
          countdownEnd: timing.countdownEnd, goalUntil: timing.goalUntil,
          puck: { x: puck.x, y: puck.y, vx: puck.vx, vy: puck.vy, r: puck.r },
          pads: pads.map(function (p) { return { x: p.x, y: p.y, tx: p.tx, ty: p.ty, vx: p.vx, vy: p.vy, r: p.r }; }),
          ai: { tx: ai.tx, ty: ai.ty, next: ai.next },
          field: FIELD ? { x: FIELD.x, y: FIELD.y, w: FIELD.w, h: FIELD.h, cx: FIELD.cx, cy: FIELD.cy, mouthHalf: FIELD.mouthHalf, goalDepth: FIELD.goalDepth } : null,
          layout: document.body.dataset.layout,
          audio: { enabled: soundEnabled, state: ac ? ac.state : "none", unsupported: soundUnsupported }
        };
      },
      start: startGame,
      menu: goMenu,
      pause: pauseGame,
      resume: resumeGame,
      finish: finishGame,
      selectMode: selectMode,
      selectLevel: selectLevel,
      setScore: function (a, b) { state.score = [a, b]; syncScore(false); },
      placePuck: function (x, y, vx, vy) { puck.x = x; puck.y = y; puck.vx = vx || 0; puck.vy = vy || 0; },
      placePad: function (i, x, y) {
        pads[i].x = pads[i].tx = x;
        pads[i].y = pads[i].ty = y;
        pads[i].vx = pads[i].vy = 0;
        clampTarget(i);
      },
      skipCountdown: function () { if (state.phase === "countdown") timing.countdownEnd = performance.now() - 1; },
      skipGoalPause: function () { if (state.phase === "goal") timing.goalUntil = performance.now() - 1; }
    };
  }
})();

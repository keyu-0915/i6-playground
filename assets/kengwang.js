(function () {
  "use strict";

  const E = window.Kengwang;
  const { W, H, HEIGHT, WALK, WEAPONS, clamp } = E;
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const root = $("#kengwang"), hud = $("#kw-hud");
  const arena = $("#kw-arena"), foot = $("#kw-foot"), canvas = $("#kw-world");
  const setup = $("#kw-setup"), result = $("#kw-result");
  const start = $("#kw-start"), resume = $("#kw-resume"), sound = $("#kw-sound");
  const menu = $("#kw-menu"), next = $("#kw-next");
  const modeChoices = $$("[data-mode-choice]"), difficultyChoices = $$("[data-level]");
  const turnLabel = $("#kw-turn"), help = $("#kw-pull-help");
  const readout = $("#kw-aim-callout"), landing = $("#kw-landing");
  const scoreboard = $("#kw-match"), scores = $$("[data-score]");
  const roundLabel = $("#kw-round"), mapLabel = $("#kw-map"), windLabel = $("#kw-wind");
  const images = { atlas: $("#kw-atlas"), skyline: $("#kw-sky"), regolith: $("#kw-regolith") };
  const portrait = $("#kw-portrait");
  const view = window.KengwangView.create(canvas, images, window.PP?.reduceMotion);
  const preview = E.createMatch("duo", "standard", E.seededRandom(42));
  const actors = $$("[data-life]").map((life, index) => ({
    life, name: $("b", life), hp: $("strong", life), bar: $("i i", life),
    pull: $("[data-pull='" + index + "']"), hit: $("[data-hit='" + index + "']"), flash: null,
  }));
  const controls = actors.map((_, index) => {
    const panel = $("#kw-panel-template").content.firstElementChild.cloneNode(true);
    panel.dataset.side = index;
    panel.classList.add(index ? "pk-warm" : "pk-cold");
    foot.append(panel);
    return {
      panel, walk: $$("[data-walk]", panel), stride: $(".pk-stride", panel), strideBar: $(".pk-stride i", panel),
      jump: $("[data-jump]", panel), weapons: $$("[data-weapon]", panel),
      readout: $(".pk-aim-readout b", panel), fire: $("[data-fire]", panel),
    };
  });
  let options = { mode: "duo", difficulty: "standard" };
  let match, ready = false, loadFailed = false, overlay = "setup", action = "shot";
  let drag, walking, cpu, jumpPlan, frameId = 0, lastFrame = 0;

  function createEffects() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    const sounds = {
      fire: [.16, 550, .28], impact: [.22, 195, .47], direct: [.24, 245, .52],
      jump: [.11, 880, .14], land: [.10, 330, .22], round: [.18, 1200, .16],
    };
    let enabled = !!Audio;
    let context, bus, noise;

    function update() {
      sound.setAttribute("aria-pressed", String(enabled));
      sound.setAttribute("aria-label", enabled ? "关闭音效" : "开启音效");
      sound.textContent = enabled ? "音效 开" : "音效 关";
      if (bus) bus.gain.value = enabled && !document.hidden ? .38 : 0;
    }

    function prime() {
      if (!enabled || document.hidden) return;
      try {
        if (!context) {
          context = new Audio();
          bus = context.createGain();
          bus.connect(context.destination);
          noise = context.createBuffer(1, Math.ceil(context.sampleRate * .25), context.sampleRate);
          const samples = noise.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
          update();
        }
        if (context.state === "suspended") context.resume().catch(() => {});
      } catch {
        enabled = false;
        sound.disabled = true;
        update();
      }
    }

    function play(name) {
      if (!enabled || context?.state !== "running" || document.hidden) return;
      const [length, pitch, level] = sounds[name];
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const volume = context.createGain();
      const time = context.currentTime;
      source.buffer = noise;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(pitch, time);
      filter.frequency.exponentialRampToValueAtTime(pitch * .46, time + length);
      volume.gain.setValueAtTime(.001, time);
      volume.gain.linearRampToValueAtTime(level, time + .012);
      volume.gain.exponentialRampToValueAtTime(.001, time + length);
      source.connect(filter).connect(volume).connect(bus);
      source.start(time, 0, length);
    }

    sound.disabled = !Audio;
    sound.addEventListener("click", () => {
      enabled = !enabled;
      update();
      prime();
    });
    update();
    return { prime, play, update, silence: () => { if (bus) bus.gain.value = 0; } };
  }

  const effects = createEffects();
  const opponentName = (index, game = match) => E.persona(game, index).name;
  const aimText = ({ pitch, power }) => Math.round(pitch) + "° · " + Math.round(power) + "%";
  const currentAim = p => action === "jump" ? p.jumpAim : p.aim;
  const cpuTurn = () => match?.mode === "solo" && match.round.side === 1;
  const canControl = index => !!match && !overlay && !cpuTurn() && E.canAct(match.round, index);

  function place(element, x, y) {
    element.style.left = x * 100 / W + "%";
    element.style.top = y * 100 / H + "%";
  }

  function grip(index) {
    if (action !== "jump") return E.muzzle(match, index);
    const round = match.round, p = round.players[index];
    return { x: p.x, y: E.floorAt(round, p.x) - HEIGHT * .46 };
  }

  function updateStride(index, p) {
    const value = String(Math.round(p.left * 100 / WALK));
    const { stride, strideBar } = controls[index];
    if (stride.getAttribute("aria-valuenow") === value) return;
    stride.setAttribute("aria-valuenow", value);
    strideBar.style.width = value + "%";
  }

  function updateReadout() {
    const round = match.round, p = round.players[round.side];
    jumpPlan = action === "jump" && round.phase === "aim" ? E.jumpPlan(round, round.side) : null;
    controls[round.side].readout.textContent = aimText(currentAim(p));
    controls[round.side].fire.disabled = !canControl(round.side) || !!drag ||
      (jumpPlan ? !jumpPlan.valid : p.ammo[p.gun] <= 0);
    readout.hidden = !drag;
    if (drag) {
      readout.textContent = aimText(currentAim(p));
      readout.dataset.side = drag.index;
    }
    landing.hidden = !jumpPlan || !!overlay;
    if (!landing.hidden) {
      landing.textContent = jumpPlan.label;
      landing.toggleAttribute("data-invalid", !jumpPlan.valid);
      place(landing, clamp(jumpPlan.x, W * .12, W * .88), jumpPlan.y);
    }
  }

  function updateChoices() {
    root.dataset.mode = match?.mode ?? options.mode;
    modeChoices.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.modeChoice === options.mode)));
    $("#kw-difficulty").hidden = options.mode === "duo";
    difficultyChoices.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.level === options.difficulty)));
  }

  function refresh() {
    root.dataset.phase = match?.round.phase ?? "setup";
    root.dataset.action = match?.round.phase === "jump" ? "jump" : action;
    scoreboard.hidden = !match;
    menu.hidden = !match;
    foot.hidden = !match;
    turnLabel.hidden = !match || !!overlay;
    help.hidden = true;
    if (!match) return;
    const round = match.round, name = opponentName(round.side);
    const wind = round.wind;
    scores.forEach((score, index) => { score.textContent = match.score[index]; });
    roundLabel.textContent = "第 " + round.number + " 局";
    mapLabel.textContent = round.map.name;
    windLabel.textContent = "风 " + (wind > 0 ? "→ " : wind < 0 ? "← " : "· ") + Math.abs(wind).toFixed(1);
    const statuses = { jump: name + "跃起中", flight: name + "的星弹在飞行", settle: "星尘落定", over: "本局结束" };
    const status = statuses[round.phase] ?? (cpuTurn() ? "老坑王在" + (cpu?.stage === "walk" ? "走位" : "瞄准") : "轮到" + name);
    root.dataset.turn = round.side ? match.mode === "solo" ? "king" : "warm" : "cold";
    if (turnLabel.textContent !== status) {
      turnLabel.textContent = status;
      window.PP.feedback(turnLabel);
    }
    const human = canControl(round.side);
    help.hidden = !human;
    if (human) {
      help.textContent = action === "jump" ? "拉住坑仔，向落点反方向后拉" : "按住炮口后拉，松手锁定 · 点开炮发射";
    }

    controls.forEach((rail, index) => {
      const p = round.players[index], active = round.side === index && round.phase !== "over";
      const editable = canControl(index), jumping = active && action === "jump";
      rail.panel.dataset.active = active;
      rail.panel.dataset.action = jumping ? "jump" : "shot";
      rail.panel.setAttribute("aria-label", opponentName(index) + "的操作区");
      rail.fire.disabled = !editable || !!drag;
      rail.fire.textContent = jumping ? "起跳" : "开炮";
      rail.walk.forEach(button => { button.disabled = !editable || jumping || !!drag || p.left <= 0; });
      rail.jump.disabled = !editable || !p.jumpReady || !!drag;
      rail.jump.setAttribute("aria-pressed", String(jumping));
      $("span", rail.jump).textContent = jumping ? "取消" : "跃起";
      $("small", rail.jump).textContent = p.jumpReady ? "1" : "0";
      rail.weapons.forEach((button, gun) => {
        const count = p.ammo[gun];
        button.disabled = !editable || jumping || !!drag || count <= 0;
        button.setAttribute("aria-pressed", String(p.gun === gun));
        $("small", button).textContent = Number.isFinite(count) ? String(count) : "∞";
      });
      rail.readout.textContent = aimText(jumping ? p.jumpAim : p.aim);
      updateStride(index, p);
      const actor = actors[index];
      actor.pull.hidden = !editable;
      actor.pull.setAttribute("aria-label", opponentName(index) + (jumping ? "跃起瞄准" : "星炮瞄准"));
      actor.name.textContent = opponentName(index);
      actor.hp.textContent = p.hp;
      actor.life.dataset.low = p.hp <= 25;
      actor.life.hidden = !p.hp || !!overlay;
      actor.bar.style.width = p.hp + "%";
    });
    updateReadout();
  }

  function requestFrame() {
    if (ready && !frameId && !document.hidden) frameId = requestAnimationFrame(frame);
  }

  function releaseInputs() {
    endAim(false);
    endWalk();
  }

  function show(which) {
    if (which) releaseInputs();
    overlay = which;
    setup.hidden = which !== "setup";
    result.hidden = which !== "result";
    hud.inert = arena.inert = foot.inert = !!which;
    if (which === "setup") {
      resume.hidden = !match;
      resume.textContent = match?.round.phase === "over" ? "查看结算" : "继续对局";
      if (ready) start.textContent = match ? "开始新对局" : "开始对局";
      (match ? resume : start.disabled ? setup : start).focus({ preventScroll: true });
    } else if (which === "result") {
      next.focus({ preventScroll: true });
    }
    lastFrame = 0;
    updateChoices();
    refresh();
    requestFrame();
  }

  function resetTurn() {
    releaseInputs();
    action = "shot";
    cpu = null;
    actors.forEach(actor => { actor.flash = null; actor.hit.hidden = true; });
  }

  function focusAim() {
    if (canControl(match.round.side)) actors[match.round.side].pull.focus({ preventScroll: true });
    else menu.focus({ preventScroll: true });
  }

  function startMatch(settings = options) {
    effects.prime();
    match = E.createMatch(settings.mode, settings.difficulty);
    resetTurn();
    show(null);
    focusAim();
  }

  function describeResults(stats, together, crowned) {
    const names = [opponentName(0), opponentName(1)];
    const format = fn => stats.map((line, i) => names[i] + " " + fn(line)).join("　·　");
    const lines = [
      ["命中率", format(s => s.shots ? Math.round(s.hits * 100 / s.shots) + "%" : "—")],
      ["总伤害", format(s => s.damage)],
      ["炸坑数", format(s => s.craters)],
    ];
    if (crowned && stats.some(s => s.earth > 0)) {
      const earth = stats.map(s => s.earth);
      lines.push(["造坑王", earth[0] === earth[1] ? names.join("、") : names[Number(earth[1] > earth[0])]]);
    }
    if (together) lines.push(["本局判定", "双方同时耗尽星能，开炮方落败"]);
    const list = $("#kw-results");
    list.replaceChildren();
    for (const [label, value] of lines) {
      const term = document.createElement("dt"), detail = document.createElement("dd");
      term.textContent = label;
      detail.textContent = value;
      list.append(term, detail);
    }
  }

  function finishRound() {
    const round = match.round, { winner, together } = round.outcome;
    const crowned = match.winner !== null;
    $(".pk-result-sheet").classList.toggle("is-match", crowned);
    view.portrait(portrait, E.persona(match, winner), crowned);
    $("#kw-result-kicker").textContent = crowned ? "三局两胜 · 对局结束" : "下一局由" + opponentName(1 - winner) + "先手";
    $("#kw-result-title").textContent = crowned ? "今晚的坑王：" + opponentName(winner) + "！" : opponentName(winner) + "赢下第 " + round.number + " 局";
    $("#kw-result-score").textContent = opponentName(0) + " " + match.score[0] + " : " + match.score[1] + " " + opponentName(1);
    describeResults(crowned ? match.totals : round.players.map(player => player.stats), together, crowned);
    next.textContent = crowned ? "再来一场" : "下一局";
    show("result");
  }

  function collectFeedback() {
    const round = match.round;
    for (const event of E.collectEvents(round)) {
      view.feedback(event);
      effects.play(event.type === "impact" && event.hits.some(hit => hit.direct) ? "direct" : event.type);
      if (event.type !== "impact") continue;
      for (const hit of event.hits) {
        const actor = actors[hit.index];
        actor.flash = { ...hit, expires: round.age + .68 };
        actor.hit.textContent = (hit.direct ? "直击" : hit.index === round.side ? "自伤" : "溅射") + " −" + hit.loss;
        window.PP.feedback(actor.hp);
      }
      refresh();
    }
  }

  function toggleJump(index) {
    if (!canControl(index) || drag || !match.round.players[index].jumpReady) return;
    endWalk();
    action = action === "jump" ? "shot" : "jump";
    if (action === "jump" && !match.round.players[index].jumpAim.edited) {
      match.round.players[index].jumpAim.direction = E.facing(match.round, index);
    }
    refresh();
  }

  function execute(index) {
    if (!canControl(index) || drag) return;
    endWalk();
    effects.prime();
    const done = action === "jump" ? E.jump(match.round, index) : E.fire(match, index);
    if (done) action = "shot";
    refresh();
  }

  function beginAim(index, event) {
    if (!canControl(index) || drag || event.button !== 0) return;
    const width = canvas.getBoundingClientRect().width;
    if (!width) return;
    event.preventDefault();
    effects.prime();
    endWalk();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    target.dataset.dragging = "";
    const p = match.round.players[index], jumping = action === "jump";
    p.stepping = 0;
    const aim = currentAim(p);
    const forward = jumping ? aim.direction : E.facing(match.round, index);
    const viewport = document.documentElement;
    const roomLeft = event.clientX, roomRight = viewport.clientWidth - event.clientX;
    const roomBehind = jumping ? Math.min(roomLeft, roomRight) : forward > 0 ? roomLeft : roomRight;
    const roomBelow = viewport.clientHeight - event.clientY;
    const radius = Math.min(clamp(width * .092, 28, 176), Math.max(21, Math.min(roomBehind, roomBelow) - 8));
    drag = {
      id: event.pointerId, target, index, origin: grip(index), aim, original: { ...aim }, jumping,
      startX: event.clientX, startY: event.clientY, dx: 0, dy: 0, changed: false,
      forward, scale: W / width, radius, deadZone: clamp(width * .003, 3, 8),
      color: jumping ? "#abebce" : E.persona(match, index).color,
    };
    refresh();
  }

  function pullAim(event) {
    if (drag?.id !== event.pointerId) return;
    const delta = drag.startX - event.clientX;
    const direction = drag.jumping ? Math.sign(delta) || drag.forward : drag.forward;
    const back = Math.max(0, delta * direction);
    const down = Math.max(0, event.clientY - drag.startY);
    const distance = Math.hypot(back, down);
    drag.changed = distance > drag.deadZone;
    if (drag.changed) {
      const fraction = clamp((distance - drag.deadZone) / (drag.radius - drag.deadZone), 0, 1);
      const stretch = Math.min(1, drag.radius / distance) * drag.scale;
      drag.dx = -direction * back * stretch;
      drag.dy = down * stretch;
      drag.aim.pitch = clamp(Math.round(Math.atan2(down, back) * 180 / Math.PI), E.MIN_PITCH, E.MAX_PITCH);
      drag.aim.power = Math.round(E.MIN_POWER + (100 - E.MIN_POWER) * fraction);
      if (drag.jumping) drag.aim.direction = direction;
    } else {
      drag.dx = drag.dy = 0;
      Object.assign(drag.aim, drag.original);
    }
    updateReadout();
  }

  function endAim(keep) {
    if (!drag) return;
    const { target, id, aim, original, changed } = drag;
    drag = null;
    if (keep && changed) aim.edited = true;
    else if (!keep) Object.assign(aim, original);
    delete target.dataset.dragging;
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
  }

  function adjustAim(index, event) {
    if (!canControl(index)) return;
    if (event.key === "Escape" && (drag || action === "jump")) {
      event.preventDefault();
      if (drag) { endAim(false); refresh(); }
      else toggleJump(index);
      return;
    }
    if (drag || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const settings = currentAim(match.round.players[index]);
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      settings.pitch = clamp(settings.pitch + (event.key === "ArrowUp" ? 2 : -2), E.MIN_PITCH, E.MAX_PITCH);
    } else {
      const direction = event.key === "ArrowRight" ? 1 : -1;
      if (action === "jump" && event.shiftKey) settings.direction = direction;
      else settings.power = clamp(settings.power + 2 * direction, E.MIN_POWER, 100);
    }
    settings.edited = true;
    updateReadout();
  }

  function endWalk() {
    if (!walking) return;
    const { target, id } = walking;
    walking = null;
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
  }

  function walkDistance(index, direction, distance) {
    const round = match.round;
    const moved = E.walk(round, index, direction, distance);
    updateStride(index, round.players[index]);
    return moved;
  }

  function moveCpu(dt) {
    const round = match.round;
    if (!cpuTurn() || round.phase !== "aim") return;
    if (!cpu || cpu.turn !== round.turn) cpu = { turn: round.turn, stage: "think", due: round.age + .6 };
    if (round.age < cpu.due) return;
    const p = round.players[1];
    if (cpu.stage === "think") {
      const move = E.cpuMovement(match);
      if (move.jump && E.jump(round, 1, move.jump)) {
        cpu.stage = "aim";
        return;
      }
      Object.assign(cpu, move, { stage: "walk" });
      refresh();
    }
    if (cpu.stage === "walk") {
      const moved = walkDistance(1, cpu.direction, Math.min(cpu.distance, W * .16 * dt));
      cpu.distance -= moved;
      if (moved && cpu.distance > .05) return;
      cpu.stage = "aim";
    }
    if (cpu.stage === "aim") {
      const { gun, pitch, power } = E.cpuShot(match);
      p.gun = gun;
      Object.assign(p.aim, { pitch, power, edited: true });
      cpu.stage = "fire";
      cpu.due = round.age + .38;
      refresh();
    } else if (cpu.stage === "fire") {
      E.fire(match, 1);
    }
  }

  function positionActors() {
    const round = match.round;
    actors.forEach((actor, index) => {
      const p = round.players[index];
      if (!actor.life.hidden) {
        const x = clamp(p.x, W * .085, W * .915);
        const y = E.floorAt(round, p.x) + p.lift - HEIGHT - H * .02;
        place(actor.life, x, Math.max(H * .16, y));
      }
      if (!actor.pull.hidden) {
        const { x, y } = drag?.index === index ? drag.origin : grip(index);
        place(actor.pull, x, y);
        if (drag) place(readout, x + (index ? -1 : 1) * HEIGHT * .33, y - HEIGHT * .23);
      }
      const remaining = (actor.flash?.expires ?? 0) - round.age;
      actor.hit.hidden = !!overlay || remaining <= 0;
      if (!actor.hit.hidden) {
        const flash = actor.flash;
        place(actor.hit, clamp(flash.x, W * .16, W * .84), Math.max(H * .14, flash.y - (1 - remaining / .68) * H * .06));
        actor.hit.style.opacity = clamp(remaining * 4, 0, 1);
      }
    });
  }

  function frame(time) {
    frameId = 0;
    const dt = lastFrame ? Math.min(.04, (time - lastFrame) / 1000) : 0;
    lastFrame = time;
    if (match && !overlay) {
      const round = match.round, phase = round.phase, turn = round.turn;
      if (walking && dt) {
        if (!walkDistance(walking.index, walking.direction, W * .13 * dt)) endWalk();
        if (!round.players[round.side].left) { endWalk(); refresh(); }
      }
      if (dt) moveCpu(dt);
      E.advance(match, dt);
      collectFeedback();
      if (round.turn !== turn) resetTurn();
      if (round.phase !== phase || round.turn !== turn) refresh();
      if (round.phase === "over") finishRound();
    }
    const display = match ?? preview, round = display.round;
    if (match) positionActors();
    view.draw(display, {
      dt: overlay ? 0 : dt, active: !!match && !overlay, holding: !!drag,
      aimGuide: !overlay && round.phase === "aim" && (!cpuTurn() || cpu?.stage === "fire"),
      jumpPlan: !overlay ? round.jump?.plan ?? jumpPlan : null, drag: drag?.changed ? drag : null,
    });
    if (match && !overlay) requestFrame();
  }

  controls.forEach((rail, index) => {
    const pull = actors[index].pull;
    pull.addEventListener("pointerdown", event => beginAim(index, event));
    pull.addEventListener("pointermove", pullAim);
    pull.addEventListener("keydown", event => adjustAim(index, event));
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      pull.addEventListener(type, event => {
        if (drag?.id !== event.pointerId) return;
        endAim(type === "pointerup");
        refresh();
      });
    }
    rail.walk.forEach(button => {
      const direction = Number(button.dataset.walk);
      button.addEventListener("pointerdown", event => {
        if (!canControl(index) || action !== "shot" || drag || walking || event.button !== 0) return;
        event.preventDefault();
        effects.prime();
        button.setPointerCapture(event.pointerId);
        walking = { target: button, id: event.pointerId, index, direction };
        walkDistance(index, direction, W * .005);
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        button.addEventListener(type, event => { if (walking?.id === event.pointerId) endWalk(); });
      }
      button.addEventListener("click", event => {
        if (!event.detail && canControl(index) && action === "shot" && !drag) {
          walkDistance(index, direction, W * .012);
          refresh();
        }
      });
    });
    rail.weapons.forEach((button, gun) => {
      button.title = WEAPONS[gun].title;
      button.addEventListener("click", () => {
        if (!canControl(index) || action !== "shot" || drag || !match.round.players[index].ammo[gun]) return;
        match.round.players[index].gun = gun;
        refresh();
      });
    });
    rail.jump.addEventListener("click", () => toggleJump(index));
    // A recent touch drag can suppress the browser's synthesized click.
    rail.fire.addEventListener("pointerup", event => {
      if (event.pointerType !== "touch" || rail.fire.disabled) return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (rail.fire.contains(target)) execute(index);
    });
    rail.fire.addEventListener("click", event => {
      if (event.pointerType !== "touch" || event.detail === 0) execute(index);
    });
  });

  function settings() {
    options = { mode: match.mode, difficulty: match.difficulty };
    show("setup");
  }

  modeChoices.forEach(button => button.addEventListener("click", () => {
    options.mode = button.dataset.modeChoice;
    updateChoices();
  }));
  difficultyChoices.forEach(button => button.addEventListener("click", () => {
    options.difficulty = button.dataset.level;
    updateChoices();
  }));
  start.addEventListener("click", () => {
    if (loadFailed) location.reload();
    else if (ready) startMatch();
  });
  resume.addEventListener("click", () => {
    effects.prime();
    if (match.round.phase === "over") show("result");
    else { show(null); focusAim(); }
  });
  next.addEventListener("click", () => {
    effects.prime();
    if (match.winner !== null) startMatch(match);
    else if (E.nextRound(match)) { resetTurn(); show(null); focusAim(); }
  });
  menu.addEventListener("click", settings);
  $("#kw-result-menu").addEventListener("click", settings);

  document.addEventListener("keydown", event => {
    if (!overlay || event.key !== "Tab") return;
    const dialog = overlay === "setup" ? setup : result;
    const buttons = $$("button, a[href]", dialog).filter(control => !control.disabled && control.getClientRects().length);
    const first = buttons[0], last = buttons.at(-1), active = document.activeElement;
    if (event.shiftKey ? active === first || active === dialog : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  });

  function cancelInput() {
    if (!drag && !walking) return;
    releaseInputs();
    refresh();
  }

  window.addEventListener("blur", cancelInput);
  window.addEventListener("resize", cancelInput);
  window.addEventListener("pagehide", () => { cancelInput(); effects.silence(); });
  window.addEventListener("pageshow", () => { effects.update(); requestFrame(); });
  document.addEventListener("visibilitychange", () => {
    lastFrame = 0;
    effects.update();
    if (document.hidden) { cancelInput(); cancelAnimationFrame(frameId); frameId = 0; }
    else requestFrame();
  });

  function loadImage(image) {
    if (typeof image.decode === "function") return image.decode();
    if (image.complete) return image.naturalWidth ? Promise.resolve() : Promise.reject();
    return new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", reject, { once: true });
    });
  }

  show("setup");
  Promise.all(Object.values(images).map(loadImage)).then(() => {
    view.prepareSprites();
    controls.forEach(rail => rail.weapons.forEach((button, gun) => view.icon($("canvas", button), WEAPONS[gun].icon)));
    ready = true;
    start.disabled = false;
    start.textContent = "开始对局";
    if (document.activeElement === setup) start.focus({ preventScroll: true });
    requestFrame();
  }).catch(() => {
    loadFailed = true;
    start.disabled = false;
    start.textContent = "重新载入";
    const error = $("#kw-load-error");
    error.textContent = "月面素材未加载，请重新载入。";
    error.hidden = false;
  });
})();

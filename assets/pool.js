(function (PP) {
  "use strict";

  const engine = PP.pool;
  const { WIDTH, HEIGHT, RADIUS, STEP } = engine;
  const { FIELD_WIDTH, RAIL } = PP.poolTable;
  const ARROW_STEP = Math.PI / 510;
  const point = (x, y) => ({ x, y });
  const canvas = PP.$("#poolCanvas");
  const table = PP.poolTable.create(canvas);
  const sound = PP.createPoolAudio(PP.$("#poolSound"), PP.$("#poolSoundLabel"));
  const room = PP.$(".pool-room");
  const modes = PP.$$("[data-pool-mode]", room);
  const status = PP.$("#poolStatus");
  const rack = PP.$("#poolRack");
  const rules = PP.$("#poolRules");
  const hint = PP.$("#poolHint");
  const seats = PP.$$("[data-pool-seat]", room).map(panel => ({
    panel,
    name: PP.$("[data-seat-name]", panel),
    group: PP.$("[data-ball-group]", panel),
    score: PP.$("[data-seat-count]", panel),
    total: PP.$("[data-seat-total]", panel),
    strip: PP.$("[data-ball-strip]", panel),
    controls: PP.$(".pool-controls", panel),
    spins: PP.$$("[data-spin]", panel),
    arrows: PP.$$("[data-angle-step]", panel),
    stroke: PP.$("[data-stroke]", panel),
    label: PP.$("[data-stroke-label]", panel),
  }));

  const levelPanel = PP.$("#poolLevel");
  const levels = PP.$$("[data-level]", levelPanel);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let difficulty = "normal";
  let challenges = [];
  let lastChallenge = null;
  let spins = [0, 0];
  let game = engine.create("duo");
  let gesture = null;
  let adjustment = null;
  let power = 0;
  let proposedSpot = null;
  let assistance = null;
  let stroke = null;
  let sinks = [];
  let frame = 0;
  let timer = 0;
  let lastTime = 0;
  let elapsed = 0;

  const challengeNames = { cut: "薄球进袋", bank: "翻袋挑战", double: "两杆清台" };

  function draw(time = performance.now()) {
    table.draw({ game, charge: power, spot: proposedSpot, stroke, pockets: sinks, time });
  }

  function seatName(index) {
    return game.mode === "practice" ? ["练习", "两杆挑战"][index] :
      game.mode === "solo" ? ["玩家", "电脑"][index] : ["主驾", "副驾"][index];
  }

  const manual = () => game.mode !== "solo" || game.player === 0;
  const contacting = () => stroke && !stroke.hit;
  const playing = () => manual() && !contacting() && !rules.open && !document.hidden;
  const pullLabel = index => index ? "向右拉杆" : "向左拉杆";
  const rackLabel = () => game.mode === "practice" ? "换个残局" : "重新摆球";

  function turnMessage() {
    const name = seatName(game.player);
    if (game.phase === "over") {
      if (game.mode === "practice") {
        if (game.result === "solved") return challengeNames[game.challenge] + " · 挑战成功";
        if (game.result === "missed-bank") return "目标球需先碰库 · 可换个残局";
        return "挑战结束 · 可换个残局";
      }
      const winner = seatName(game.winner) + "获胜";
      if (game.result === "black") return "黑八入袋 · " + winner;
      return (game.shot.legal.includes(8) ? "黑八犯规" : "提前进黑八") + " · " + winner;
    }
    if (game.phase === "rolling" || contacting()) return name + "出杆";
    if (game.phase === "placing") {
      const cause = { scratch: "白球落袋", miss: "打空", wrong: "先碰错球", "no-rail": "未进袋也未碰库" }[game.foul];
      return cause + " · " + (game.mode === "practice" ? "摆白球，还剩一杆" : name + "自由球");
    }
    if (game.mode === "practice") {
      if (assistance) return challengeNames[game.challenge] + " · 建议 " + Math.round(assistance.power * 100) + "% 力度";
      const tip = game.challenge === "bank" ? "目标球先碰库再进袋" : "点桌面瞄准";
      return challengeNames[game.challenge] + " · " + (game.count ? "还剩一杆" : tip);
    }
    if (!game.count) return name + "开球 · 点桌面瞄准";
    if (game.result === "potted") return name + "进球 · 继续出杆";
    if (game.result === "spotted") return "黑八已摆回 · " + name + "瞄准";
    return (game.result === "switch" ? "换 " : "") + name + (manual() ? "瞄准" : "找球路");
  }

  function drawStrip(seat, balls, neutral = false) {
    const count = neutral ? 7 : balls.length;
    while (seat.strip.children.length > count) seat.strip.lastElementChild.remove();
    while (seat.strip.children.length < count) {
      const chip = seat.strip.appendChild(document.createElement("span"));
      chip.className = "pool-ball-chip";
    }
    for (let i = 0; i < count; i++) {
      const chip = seat.strip.children[i];
      const ball = balls[i];
      if (ball) chip.style.setProperty("--ball-color", PP.poolTable.ballColor(ball.number));
      else chip.style.removeProperty("--ball-color");
      chip.toggleAttribute("data-stripe", Boolean(ball && ball.number > 8));
      chip.toggleAttribute("data-potted", Boolean(ball?.gone));
    }
    seat.strip.hidden = !count;
  }

  function sync() {
    document.body.dataset.phase = contacting() ? "striking" : game.phase;
    levelPanel.hidden = game.mode !== "solo";
    hint.hidden = game.mode !== "practice";
    hint.disabled = game.phase !== "aim" || Boolean(contacting());
    const message = turnMessage();
    if (status.textContent !== message) status.textContent = message;
    for (const [index, seat] of seats.entries()) {
      const active = game.player === index && game.phase !== "over";
      const canControl = game.mode === "duo" || index === 0;
      const aiming = active && game.phase === "aim" && canControl && !contacting();
      const placing = active && game.phase === "placing" && canControl;
      const replay = game.phase === "over" && canControl &&
        index === (game.mode === "duo" ? game.winner : 0);
      seat.name.textContent = seatName(index);
      seat.panel.toggleAttribute("data-active", active);
      seat.panel.setAttribute("aria-label", seatName(index) + (canControl ? "操作" : "状态"));
      seat.controls.hidden = seat.stroke.hidden = !canControl;
      seat.stroke.disabled = !(aiming || placing || replay);
      for (const arrow of seat.arrows) arrow.disabled = !aiming;
      for (const button of seat.spins) {
        button.disabled = !aiming;
        button.setAttribute("aria-pressed", String(Number(button.dataset.spin) === spins[index]));
      }
      if (placing) seat.stroke.dataset.action = "place";
      else if (replay) seat.stroke.dataset.action = "replay";
      else seat.stroke.removeAttribute("data-action");
      const label = placing ? "摆白球" : replay ? rackLabel() : pullLabel(index);
      seat.label.textContent = label;
      seat.stroke.setAttribute("aria-label", label);
      seat.stroke.toggleAttribute("data-hinted", index === 0 && Boolean(assistance));
      if (index === 0 && assistance) seat.stroke.style.setProperty("--pool-hint-power", assistance.power * 100 + "%");
      else seat.stroke.style.removeProperty("--pool-hint-power");

      if (game.mode === "practice") {
        seat.group.removeAttribute("data-group");
        seat.group.textContent = index === 0 ? "已进球" : "已出杆";
        const targets = game.balls.slice(1);
        seat.score.textContent = index === 0 ? targets.filter(ball => ball.gone).length : game.count;
        seat.total.textContent = index === 0 ? " / " + targets.length : " / 2";
        drawStrip(seat, index === 0 ? targets : []);
      } else {
        const group = game.groups[index];
        const balls = group ? game.balls.filter(ball => engine.colored(ball.number) &&
          engine.groupOf(ball.number) === group).sort((a, b) => a.number - b.number) : [];
        seat.group.dataset.group = group || "";
        seat.group.textContent = group === "solid" ? "全色" : group === "stripe" ? "花色" : "待分组";
        seat.score.textContent = balls.filter(ball => ball.gone).length;
        seat.total.textContent = " / 7";
        drawStrip(seat, balls, !group);
      }
    }
  }

  function suggestedSpot() {
    const preferred = point(WIDTH * (game.mode === "solo" && game.player === 1 ? .73 : .25), HEIGHT / 2);
    return engine.openSpot(game.balls, preferred);
  }

  function queueComputer() {
    clearTimeout(timer);
    if (manual() || document.hidden || rules.open || contacting()) return;
    if (game.phase === "placing") {
      timer = setTimeout(() => place(suggestedSpot()), 480);
    } else if (game.phase === "aim") {
      const move = engine.computerMove(game, difficulty);
      game.aim = move.angle;
      draw();
      timer = setTimeout(() => fire(move.power), difficulty === "hard" ? 880 : 660);
    }
  }

  function requestFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function animate(time) {
    frame = 0;
    if (contacting() && time >= stroke.start + stroke.delay) {
      stroke.hit = true;
      strike(stroke.power, stroke.spin);
    }
    if (game.phase === "rolling") {
      elapsed += lastTime ? Math.min(.06, (time - lastTime) / 1000) : 0;
      lastTime = time;
      while (elapsed >= STEP && game.phase === "rolling") {
        engine.tick(game, event => {
          sound.play(event.kind, event.strength, event.x);
          if (event.kind === "pocket" && !reducedMotion.matches) sinks.push({ ...event, time });
        });
        elapsed -= STEP;
      }
      if (game.phase !== "rolling") {
        proposedSpot = game.phase === "placing" ? suggestedSpot() : null;
        sync();
        queueComputer();
      }
    }
    sinks = sinks.filter(sink => time - sink.time < 240);
    if (stroke?.hit && time - stroke.start >= stroke.delay + 82) stroke = null;
    draw(time);
    if (game.phase === "rolling" || stroke || sinks.length) requestFrame();
  }

  function strike(strength, spin) {
    if (!engine.shoot(game, strength, spin)) return;
    sound.play("cue", 190 + strength * 1140, game.balls[0].x);
    lastTime = 0;
    elapsed = 0;
    sync();
  }

  function fire(strength) {
    if (rules.open || document.hidden || game.phase !== "aim" || contacting() || strength < engine.MIN_POWER) return;
    const spin = spins[game.player];
    assistance = null;
    if (reducedMotion.matches) {
      strike(strength, spin);
    } else {
      stroke = { start: performance.now(), delay: 72, hit: false, cue: { ...game.balls[0] },
        angle: game.aim, power: strength, spin };
      sync();
    }
    requestFrame();
  }

  function place(position) {
    if (!position || !engine.placeCue(game, position)) return;
    proposedSpot = null;
    sync();
    draw();
    queueComputer();
  }

  function nextChallenge() {
    if (!challenges.length) {
      challenges = ["cut", "bank", "double"];
      for (let i = challenges.length - 1; i > 0; i--) {
        const pick = Math.floor(Math.random() * (i + 1));
        [challenges[i], challenges[pick]] = [challenges[pick], challenges[i]];
      }
      if (challenges.at(-1) === lastChallenge) challenges.unshift(challenges.pop());
    }
    lastChallenge = challenges.pop();
    return lastChallenge;
  }

  function newRack(mode) {
    cancelInput();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    sinks = [];
    stroke = null;
    assistance = null;
    spins = [0, 0];
    proposedSpot = null;
    game = engine.create(mode, Math.random, mode === "practice" ? nextChallenge() : "cut");
    for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.poolMode === mode));
    rack.textContent = rackLabel();
    sync();
    draw();
  }

  function eventPoint(event) {
    return table.toWorld(event.clientX, event.clientY);
  }

  function setAim(angle) {
    game.aim = angle;
    if (!assistance) return;
    const difference = angle - assistance.angle;
    if (Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference))) > .003) {
      assistance = null;
      sync();
    }
  }

  function charge(value) {
    power = value;
    const seat = seats[game.player];
    seat.stroke.style.setProperty("--pool-power", value);
    seat.stroke.toggleAttribute("data-pulling", value > 0);
    seat.label.textContent = value > 0 ? Math.round(value * 100) + "% 力度" : pullLabel(game.player);
    draw();
  }

  function clearGesture() {
    if (!gesture) return;
    const seat = seats[game.player];
    if (power > 0 || gesture.kind === "stroke" || gesture.kind === "cue") {
      seat.stroke.style.removeProperty("--pool-power");
      seat.stroke.removeAttribute("data-pulling");
      seat.label.textContent = pullLabel(game.player);
    }
    gesture = null;
    power = 0;
  }

  function stopAdjustment() {
    if (!adjustment) return;
    clearTimeout(adjustment.timer);
    clearInterval(adjustment.repeat);
    adjustment = null;
  }

  function cancelInput() {
    if (gesture && game.phase === "aim") game.aim = gesture.angle;
    clearGesture();
    stopAdjustment();
  }

  function startPointer(event, kind) {
    if (event.button !== 0 || gesture || adjustment || !playing()) return;
    if (game.phase !== "aim" && !(kind === "table" && game.phase === "placing")) return;
    sound.unlock();
    const start = kind === "stroke" ? point(event.clientX, event.clientY) : eventPoint(event);
    if (kind === "table" && game.phase === "aim") {
      const cue = game.balls[0];
      const hitSize = Math.max(RADIUS + 3, 23 * FIELD_WIDTH / canvas.getBoundingClientRect().width);
      kind = Math.hypot(start.x - cue.x, start.y - cue.y) <= hitSize ? "cue" : "aim";
    }
    gesture = { id: event.pointerId, kind, start, angle: game.aim };
    event.currentTarget.setPointerCapture(event.pointerId);
    movePointer(event);
  }

  function movePointer(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    if (gesture.kind === "stroke") {
      const direction = game.player === 0 ? -1 : 1;
      const dx = (event.clientX - gesture.start.x) * direction;
      const width = seats[game.player].stroke.offsetWidth;
      charge(PP.clamp(dx / Math.min(116, width * .72), 0, 1));
      return;
    }
    const position = eventPoint(event);
    if (game.phase === "placing") {
      proposedSpot = point(PP.clamp(position.x, RADIUS, WIDTH - RADIUS), PP.clamp(position.y, RADIUS, HEIGHT - RADIUS));
      draw();
    } else if (gesture.kind === "cue") {
      const x = gesture.start.x - position.x;
      const y = gesture.start.y - position.y;
      const distance = Math.hypot(x, y);
      if (distance > 4) {
        const direction = Math.atan2(y, x);
        const delta = direction - gesture.angle;
        const change = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
        setAim(change > .027 ? direction : gesture.angle);
      }
      const pull = Math.min(158, 116 * FIELD_WIDTH / canvas.getBoundingClientRect().width);
      charge(PP.clamp(distance / pull, 0, 1));
    } else {
      const cue = game.balls[0];
      if (Math.hypot(position.x - cue.x, position.y - cue.y) <= RADIUS) return;
      setAim(Math.atan2(position.y - cue.y, position.x - cue.x));
      draw();
    }
  }

  function endPointer(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const canceled = event.type !== "pointerup";
    if (!canceled) movePointer(event);
    const { kind, angle } = gesture;
    const strength = power;
    if (canceled || (kind === "cue" && strength < engine.MIN_POWER)) game.aim = angle;
    clearGesture();
    if (game.phase === "placing") {
      if (canceled) proposedSpot = suggestedSpot();
      else place(proposedSpot);
    } else if (!canceled && (kind === "cue" || kind === "stroke")) fire(strength);
    draw();
  }

  function bindAdjustment(button, index) {
    const direction = Number(button.dataset.angleStep);
    function rotate(amount) {
      if (game.phase !== "aim" || game.player !== index || gesture || !playing()) return;
      setAim(game.aim + direction * amount);
      draw();
    }
    button.addEventListener("pointerdown", event => {
      if (event.button !== 0 || button.disabled || adjustment || gesture || !playing()) return;
      button.setPointerCapture(event.pointerId);
      rotate(ARROW_STEP);
      const start = performance.now();
      adjustment = { id: event.pointerId, timer: setTimeout(() => {
        if (adjustment) adjustment.repeat = setInterval(() => {
          rotate(ARROW_STEP * PP.clamp(1.5 + (performance.now() - start - 260) / 140, 1.5, 8));
        }, 30);
      }, 260) };
    });
    for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
      button.addEventListener(eventName, event => {
        if (adjustment?.id === event.pointerId) stopAdjustment();
      });
    }
    button.addEventListener("click", event => {
      if (event.detail === 0) rotate(ARROW_STEP);
    });
  }

  function resizeBoard() {
    if (!table.resize()) return;
    cancelInput();
    draw();
  }

  for (const button of modes) {
    PP.bindTap(button, () => {
      if (button.dataset.poolMode !== game.mode) newRack(button.dataset.poolMode);
    });
  }
  PP.bindTap(rack, () => newRack(game.mode));
  PP.bindTap(hint, () => {
    if (hint.disabled || !playing()) return;
    assistance = engine.hint(game);
    if (!assistance) {
      status.textContent = "这杆可以试试换角度，也可以换个残局";
      return;
    }
    game.aim = assistance.angle;
    spins[0] = 0;
    sync();
    draw();
  });
  for (const button of levels) {
    PP.bindTap(button, () => {
      difficulty = button.dataset.level;
      for (const option of levels) option.setAttribute("aria-pressed", String(option === button));
      queueComputer();
    });
  }
  PP.bindTap(PP.$("#poolHelp"), () => {
    if (rules.open) return;
    cancelInput();
    if (contacting()) {
      stroke = null;
      sync();
      draw();
    }
    clearTimeout(timer);
    rules.showModal();
  });
  PP.bindTap(PP.$("#poolRulesClose"), () => rules.close());
  rules.addEventListener("close", queueComputer);
  for (const button of PP.$$("[data-fs]", room)) {
    PP.bindTap(button, event => { if (event.type === "pointerup") button.click(); });
  }

  canvas.addEventListener("pointerdown", event => startPointer(event, "table"));
  for (const [index, seat] of seats.entries()) {
    seat.stroke.addEventListener("pointerdown", event => {
      if (!seat.stroke.disabled && !seat.stroke.dataset.action) startPointer(event, "stroke");
    });
    PP.bindTap(seat.stroke, event => {
      if (seat.stroke.disabled || !playing()) return;
      sound.unlock();
      if (seat.stroke.dataset.action === "place") place(suggestedSpot());
      else if (seat.stroke.dataset.action === "replay") newRack(game.mode);
      else if (event.type === "click" && event.detail === 0 && game.player === index) fire(.5);
    });
    for (const arrow of seat.arrows) bindAdjustment(arrow, index);
    for (const button of seat.spins) {
      PP.bindTap(button, () => {
        if (button.disabled || index !== game.player) return;
        spins[index] = Number(button.dataset.spin);
        for (const option of seat.spins) option.setAttribute("aria-pressed", String(option === button));
        if (assistance) {
          assistance = null;
          sync();
        }
      });
    }
  }
  for (const element of [canvas, ...seats.map(seat => seat.stroke)]) {
    element.addEventListener("pointermove", movePointer);
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(name, endPointer);
  }

  window.addEventListener("blur", () => {
    cancelInput();
    draw();
  });
  document.addEventListener("visibilitychange", () => {
    cancelInput();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    lastTime = 0;
    if (contacting()) {
      stroke = null;
      sync();
    }
    if (document.hidden) sound.stop();
    if (!document.hidden) {
      draw();
      if (game.phase === "rolling" || stroke || sinks.length) requestFrame();
      queueComputer();
    }
  });

  sync();
  draw();
  resizeBoard();
  if (typeof ResizeObserver === "function") new ResizeObserver(resizeBoard).observe(canvas);
  else window.addEventListener("resize", resizeBoard, { passive: true });

  if (new URLSearchParams(location.search).get("debug") === "1") {
    window.__pool = {
      state: () => JSON.parse(JSON.stringify(game)),
      table: () => ({ width: WIDTH, height: HEIGHT, rail: RAIL }),
      controls: () => ({ difficulty, spin: spins[game.player] }),
    };
  }
})(window.PP);

(function (PP) {
  "use strict";

  const engine = PP.pool;
  const { WIDTH, HEIGHT, RADIUS, STEP, pockets } = engine;
  const RAIL = 28;
  const FIELD_WIDTH = WIDTH + RAIL * 2;
  const FIELD_HEIGHT = HEIGHT + RAIL * 2;
  const ARROW_STEP = Math.PI / 120;
  const colors = ["#f4eedd", "#e2b64b", "#3f82c2", "#cf5a51", "#8265af", "#e48a45", "#519777", "#a85b52"];
  const point = (x, y) => ({ x, y });

  const canvas = PP.$("#poolCanvas");
  const ctx = canvas.getContext("2d");
  const room = PP.$(".pool-room");
  const modes = PP.$$("[data-pool-mode]", room);
  const status = PP.$("#poolStatus");
  const rack = PP.$("#poolRack");
  const rules = PP.$("#poolRules");
  const seats = PP.$$("[data-pool-seat]", room).map(panel => ({
    panel,
    name: PP.$("[data-seat-name]", panel),
    group: PP.$("[data-ball-group]", panel),
    score: PP.$("[data-seat-count]", panel),
    total: PP.$("[data-seat-total]", panel),
    fine: PP.$(".pool-fine", panel),
    arrows: PP.$$("[data-angle-step]", panel),
    stroke: PP.$("[data-stroke]", panel),
    label: PP.$("[data-stroke-label]", panel),
  }));

  const deck = document.createElement("canvas");
  deck.width = FIELD_WIDTH * 1.5;
  deck.height = FIELD_HEIGHT * 1.5;
  const wood = deck.getContext("2d");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let game = engine.create("duo");
  let gesture = null;
  let adjustment = null;
  let power = 0;
  let proposedSpot = null;
  let impacts = [];
  let frame = 0;
  let timer = 0;
  let lastTime = 0;
  let elapsed = 0;

  function circle(context, x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
  }

  function paintDeck() {
    wood.setTransform(1.5, 0, 0, 1.5, 0, 0);
    const rail = wood.createLinearGradient(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    rail.addColorStop(0, "#84614a");
    rail.addColorStop(.26, "#543d30");
    rail.addColorStop(.64, "#3d2b24");
    rail.addColorStop(1, "#775642");
    wood.beginPath();
    wood.roundRect(1, 1, FIELD_WIDTH - 2, FIELD_HEIGHT - 2, 38);
    wood.fillStyle = rail;
    wood.fill();
    wood.strokeStyle = "#b4956970";
    wood.lineWidth = 2;
    wood.stroke();
    wood.beginPath();
    wood.roundRect(9, 9, FIELD_WIDTH - 18, FIELD_HEIGHT - 18, 30);
    wood.strokeStyle = "#171915a0";
    wood.stroke();
    wood.save();
    wood.translate(RAIL, RAIL);
    const felt = wood.createRadialGradient(496, 196, 60, 500, 246, 608);
    felt.addColorStop(0, "#3b6755");
    felt.addColorStop(.58, "#305748");
    felt.addColorStop(1, "#234032");
    wood.beginPath();
    wood.roundRect(-5, -5, WIDTH + 10, HEIGHT + 10, 22);
    wood.fillStyle = felt;
    wood.fill();
    wood.strokeStyle = "#2a3e32";
    wood.lineWidth = 12;
    wood.stroke();
    wood.strokeStyle = "#b3cfa24b";
    wood.lineWidth = 1;
    wood.strokeRect(2, 2, WIDTH - 4, HEIGHT - 4);
    for (let index = 0; index < 4000; index++) {
      const x = (index * 587.923) % (WIDTH - 12) + 6;
      const y = (index * 216.417) % (HEIGHT - 12) + 6;
      wood.fillStyle = index % 2 ? "#e5ffd705" : "#101b1511";
      wood.fillRect(x, y, 1.25, 1.25);
    }
    for (const x of [WIDTH * .25, WIDTH * .75]) {
      circle(wood, x, HEIGHT / 2, 2.6);
      wood.fillStyle = "#cce4d766";
      wood.fill();
    }
    function diamond(x, y) {
      wood.beginPath();
      wood.moveTo(x, y - 3);
      wood.lineTo(x + 4, y);
      wood.lineTo(x, y + 3);
      wood.lineTo(x - 4, y);
      wood.closePath();
      wood.fillStyle = "#c5af87bd";
      wood.fill();
    }
    for (const index of [1, 2, 3, 5, 6, 7]) {
      diamond(WIDTH * index / 8, -15);
      diamond(WIDTH * index / 8, HEIGHT + 15);
    }
    for (const y of [125, 250, 375]) {
      diamond(-15, y);
      diamond(WIDTH + 15, y);
    }
    for (const pocket of pockets) {
      const radius = engine.pocketRadius(pocket);
      circle(wood, pocket.x, pocket.y, radius + 1.5);
      wood.fillStyle = "#b99c70";
      wood.fill();
      circle(wood, pocket.x, pocket.y, radius - 1.5);
      const lining = wood.createRadialGradient(pocket.x, pocket.y + 4, 4, pocket.x, pocket.y, radius);
      lining.addColorStop(0, "#08100e");
      lining.addColorStop(.74, "#0b1410");
      lining.addColorStop(1, "#322e23");
      wood.fillStyle = lining;
      wood.fill();
    }
    wood.restore();
  }

  function drawBall(ball) {
    const { number, x, y } = ball;
    const stripe = number > 8;
    const color = number === 8 ? "#222a29" : colors[number % 8];
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 4, RADIUS + 1, RADIUS * .84, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#091c13a0";
    ctx.fill();
    circle(ctx, x, y, RADIUS);
    ctx.fillStyle = stripe ? "#e6e2cf" : color;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (stripe) {
      ctx.fillStyle = color;
      ctx.fillRect(x - RADIUS, y - RADIUS * .52, RADIUS * 2, RADIUS * 1.04);
    }
    const shine = ctx.createRadialGradient(x - 5, y - 6, 1, x + 2.5, y + 3.5, RADIUS * 1.16);
    shine.addColorStop(0, "#fffdf3aa");
    shine.addColorStop(.27, "#fffbf233");
    shine.addColorStop(.61, "#182b1600");
    shine.addColorStop(1, "#101b12a6");
    ctx.fillStyle = shine;
    ctx.fillRect(x - RADIUS, y - RADIUS, RADIUS * 2, RADIUS * 2);
    if (number) {
      circle(ctx, x + .8, y + 1.1, 7.1);
      ctx.fillStyle = "#f8f1dc";
      ctx.fill();
      ctx.font = "700 9.4px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#19241d";
      ctx.fillText(String(number), x + .8, y + 1.6);
    }
    ctx.restore();
  }

  function drawAim() {
    const cue = game.balls[0];
    const { dx, dy, reach, hit } = engine.firstContact(game);
    const end = point(cue.x + dx * reach, cue.y + dy * reach);
    if (reach > RADIUS) {
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = "#fcf7deba";
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.moveTo(cue.x + dx * RADIUS, cue.y + dy * RADIUS);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hit) {
      circle(ctx, end.x, end.y, RADIUS);
      ctx.strokeStyle = "#e7f0d8c2";
      ctx.stroke();
      const length = Math.hypot(hit.x - end.x, hit.y - end.y) || 1;
      const x = (hit.x - end.x) / length;
      const y = (hit.y - end.y) / length;
      ctx.beginPath();
      ctx.moveTo(hit.x + x * RADIUS, hit.y + y * RADIUS);
      ctx.lineTo(hit.x + x * 72, hit.y + y * 72);
      ctx.strokeStyle = "#efdaa79c";
      ctx.stroke();
    }

    const setback = RADIUS + 15 + power * 56;
    ctx.save();
    ctx.translate(cue.x - dx * setback, cue.y - dy * setback);
    ctx.rotate(game.aim);
    const shaft = ctx.createLinearGradient(-212, 0, 0, 0);
    shaft.addColorStop(0, "#81563e");
    shaft.addColorStop(.39, "#b58760");
    shaft.addColorStop(.4, "#d8b88a");
    shaft.addColorStop(.97, "#d8c1a0");
    shaft.addColorStop(.975, "#edeece");
    shaft.addColorStop(1, "#cedecc");
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(-212, -6);
    ctx.lineTo(0, -2.1);
    ctx.lineTo(0, 2.1);
    ctx.lineTo(-212, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw(time = performance.now()) {
    ctx.setTransform(canvas.width / FIELD_WIDTH, 0, 0, canvas.height / FIELD_HEIGHT, 0, 0);
    ctx.clearRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    ctx.drawImage(deck, 0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    ctx.save();
    ctx.translate(RAIL, RAIL);
    if (game.phase === "aim") drawAim();
    if (game.phase === "placing" && proposedSpot) {
      circle(ctx, proposedSpot.x, proposedSpot.y, RADIUS);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = engine.freeSpot(game.balls, proposedSpot) ? "#f6ecccbf" : "#f2a68fbb";
      ctx.lineWidth = 2.3;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const ball of game.balls) if (!ball.gone) drawBall(ball);
    for (const impact of impacts) {
      const progress = PP.clamp((time - impact.time) / 470, 0, 1);
      circle(ctx, impact.pocket.x, impact.pocket.y, engine.pocketRadius(impact.pocket) + progress * 10);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(239, 218, 165, " + ((1 - progress) * .76) + ")";
      ctx.stroke();
    }
    ctx.restore();
  }

  function seatName(index) {
    return game.mode === "practice" ? ["练习", "两杆挑战"][index] :
      game.mode === "solo" ? ["玩家", "电脑"][index] : ["主驾", "副驾"][index];
  }

  const manual = () => game.mode !== "solo" || game.player === 0;
  const playing = () => manual() && !rules.open && !document.hidden;
  const pullLabel = index => index ? "向右拉杆" : "向左拉杆";
  const rackLabel = () => game.mode === "practice" ? "换个残局" : "重新摆球";

  function turnMessage() {
    const name = seatName(game.player);
    if (game.phase === "over") {
      if (game.mode === "practice") return game.result === "solved" ? "进袋 · 挑战成功" : "挑战结束 · 可换个残局";
      const winner = seatName(game.winner) + "获胜";
      if (game.result === "black") return "黑八入袋 · " + winner;
      return (game.shot.legal.includes(8) ? "黑八犯规" : "提前进黑八") + " · " + winner;
    }
    if (game.phase === "rolling") return name + "出杆";
    if (game.phase === "placing") {
      const cause = { scratch: "白球落袋", miss: "打空", wrong: "先碰错球" }[game.foul];
      return cause + " · " + (game.mode === "practice" ? "摆白球，还剩一杆" : name + "自由球");
    }
    if (game.mode === "practice") return game.count ? "还剩一杆" : "两杆内进球 · 点桌面瞄准";
    if (!game.count) return name + "开球 · 点桌面瞄准";
    if (game.result === "potted") return name + "进球 · 继续出杆";
    if (game.result === "spotted") return "黑八已摆回 · " + name + "瞄准";
    return (game.result === "switch" ? "换 " : "") + name + "瞄准";
  }

  function sync() {
    document.body.dataset.phase = game.phase;
    const message = turnMessage();
    if (status.textContent !== message) status.textContent = message;
    for (const [index, seat] of seats.entries()) {
      const active = game.player === index && game.phase !== "over";
      const canControl = game.mode === "duo" || index === 0;
      const aiming = active && game.phase === "aim" && canControl;
      const placing = active && game.phase === "placing" && canControl;
      const replay = game.phase === "over" && canControl &&
        index === (game.mode === "duo" ? game.winner : 0);
      seat.name.textContent = seatName(index);
      seat.panel.toggleAttribute("data-active", active);
      seat.panel.setAttribute("aria-label", seatName(index) + (canControl ? "操作" : "状态"));
      seat.fine.hidden = seat.stroke.hidden = !canControl;
      seat.stroke.disabled = !(aiming || placing || replay);
      for (const arrow of seat.arrows) arrow.disabled = !aiming;
      if (placing) seat.stroke.dataset.action = "place";
      else if (replay) seat.stroke.dataset.action = "replay";
      else seat.stroke.removeAttribute("data-action");
      const label = placing ? "摆白球" : replay ? rackLabel() : pullLabel(index);
      seat.label.textContent = label;
      seat.stroke.setAttribute("aria-label", label);

      if (game.mode === "practice") {
        seat.group.removeAttribute("data-group");
        seat.group.textContent = index === 0 ? "已进球" : "已出杆";
        seat.score.textContent = index === 0 ? Number(game.balls[1].gone) : game.count;
        seat.total.textContent = index === 0 ? " / 1" : " / 2";
      } else {
        const group = game.groups[index];
        const count = group ? game.balls.filter(ball => ball.gone && engine.colored(ball.number) &&
          engine.groupOf(ball.number) === group).length : 0;
        seat.group.dataset.group = group || "";
        seat.group.textContent = group === "solid" ? "全色" : group === "stripe" ? "花色" : "待分组";
        seat.score.textContent = count;
        seat.total.textContent = " / 7";
      }
    }
  }

  function suggestedSpot() {
    const preferred = point(WIDTH * (game.mode === "solo" && game.player === 1 ? .73 : .25), HEIGHT / 2);
    return engine.openSpot(game.balls, preferred);
  }

  function queueComputer() {
    clearTimeout(timer);
    if (manual() || document.hidden || rules.open) return;
    if (game.phase === "placing") {
      timer = setTimeout(() => place(suggestedSpot()), 480);
    } else if (game.phase === "aim") {
      const move = engine.computerMove(game);
      game.aim = move.angle;
      draw();
      timer = setTimeout(() => fire(move.power), 610);
    }
  }

  function requestFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function animate(time) {
    frame = 0;
    if (game.phase === "rolling") {
      elapsed += lastTime ? Math.min(.06, (time - lastTime) / 1000) : 0;
      lastTime = time;
      while (elapsed >= STEP && game.phase === "rolling") {
        engine.tick(game, pocket => {
          if (!reducedMotion.matches) impacts.push({ pocket, time });
        });
        elapsed -= STEP;
      }
      if (game.phase !== "rolling") {
        proposedSpot = game.phase === "placing" ? suggestedSpot() : null;
        sync();
        queueComputer();
      }
    }
    impacts = impacts.filter(impact => time - impact.time < 470);
    draw(time);
    if (game.phase === "rolling" || impacts.length) requestFrame();
  }

  function fire(strength) {
    if (rules.open || document.hidden || !engine.shoot(game, strength)) return;
    lastTime = 0;
    elapsed = 0;
    sync();
    draw();
    requestFrame();
  }

  function place(position) {
    if (!position || !engine.placeCue(game, position)) return;
    proposedSpot = null;
    sync();
    draw();
    queueComputer();
  }

  function newRack(mode) {
    cancelInput();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    impacts = [];
    proposedSpot = null;
    game = engine.create(mode);
    for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.poolMode === mode));
    rack.textContent = rackLabel();
    sync();
    draw();
  }

  function eventPoint(event) {
    const box = canvas.getBoundingClientRect();
    return point((event.clientX - box.left) * FIELD_WIDTH / box.width - RAIL,
      (event.clientY - box.top) * FIELD_HEIGHT / box.height - RAIL);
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
      if (distance > 4) game.aim = Math.atan2(y, x);
      const pull = Math.min(158, 116 * FIELD_WIDTH / canvas.getBoundingClientRect().width);
      charge(PP.clamp(distance / pull, 0, 1));
    } else {
      const cue = game.balls[0];
      if (Math.hypot(position.x - cue.x, position.y - cue.y) <= RADIUS) return;
      game.aim = Math.atan2(position.y - cue.y, position.x - cue.x);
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
      game.aim += direction * amount;
      draw();
    }
    button.addEventListener("pointerdown", event => {
      if (event.button !== 0 || button.disabled || adjustment || gesture || !playing()) return;
      button.setPointerCapture(event.pointerId);
      rotate(ARROW_STEP);
      adjustment = { id: event.pointerId, timer: setTimeout(() => {
        if (adjustment) adjustment.repeat = setInterval(() => rotate(ARROW_STEP * 1.7), 30);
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
    const width = canvas.getBoundingClientRect().width;
    if (!width) return;
    const pixels = Math.min(2048, Math.round(width * Math.min(devicePixelRatio || 1, 2)));
    if (canvas.width === pixels) return;
    cancelInput();
    canvas.width = pixels;
    canvas.height = Math.round(pixels * FIELD_HEIGHT / FIELD_WIDTH);
    draw();
  }

  for (const button of modes) {
    PP.bindTap(button, () => {
      if (button.dataset.poolMode !== game.mode) newRack(button.dataset.poolMode);
    });
  }
  PP.bindTap(rack, () => newRack(game.mode));
  PP.bindTap(PP.$("#poolHelp"), () => {
    if (rules.open) return;
    cancelInput();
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
      if (seat.stroke.dataset.action === "place") place(suggestedSpot());
      else if (seat.stroke.dataset.action === "replay") newRack(game.mode);
      else if (event.type === "click" && event.detail === 0 && game.player === index) fire(.5);
    });
    for (const arrow of seat.arrows) bindAdjustment(arrow, index);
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
    if (!document.hidden) {
      draw();
      if (game.phase === "rolling" || impacts.length) requestFrame();
      queueComputer();
    }
  });

  paintDeck();
  sync();
  draw();
  resizeBoard();
  if (typeof ResizeObserver === "function") new ResizeObserver(resizeBoard).observe(canvas);
  else window.addEventListener("resize", resizeBoard, { passive: true });

  if (new URLSearchParams(location.search).get("debug") === "1") {
    window.__pool = {
      state: () => JSON.parse(JSON.stringify(game)),
      table: () => ({ width: WIDTH, height: HEIGHT, rail: RAIL }),
    };
  }
})(window.PP);

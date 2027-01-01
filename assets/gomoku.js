(function (PP) {
  "use strict";

  const E = PP.gomoku;
  const body = document.body;
  const board = PP.$("#gomokuBoard");
  const canvas = PP.$("#gomokuCanvas");
  const ctx = canvas.getContext("2d");
  const turnLabel = PP.$("#gomokuTurn");
  const seatPicker = PP.$("#gomokuSeatChoice");
  const difficultyPicker = PP.$("#gomokuDifficultyChoice");
  const difficultyLabel = PP.$("#gomokuDifficultyLabel");
  const modeButtons = PP.$$("[data-mode-choice]");
  const seatButtons = PP.$$("[data-seat-choice]");
  const difficultyButtons = PP.$$("[data-difficulty-choice]");
  const restart = PP.$("#gomokuRestart");
  const restartDialog = PP.$("#gomokuRestartDialog");
  const audio = PP.createGomokuAudio(PP.$("#gomokuAudio"), PP.$("#gomokuAudioLabel"));
  const rails = PP.$$(".gomoku-seat").map(el => {
    const buttons = Object.fromEntries(PP.$$("[data-action]", el).map(button => [button.dataset.action, button]));
    return {
      side: el.dataset.side,
      el,
      label: PP.$("h2", el),
      status: PP.$(".gomoku-status", el),
      disc: PP.$(".gomoku-stone", el),
      choices: buttons.confirm.parentElement,
      replies: buttons.accept.parentElement,
      buttons
    };
  });

  const gap = 50;
  const frame = 32;
  const tapTolerance = 8;
  const boardWidth = 2 * frame + (E.COLUMNS - 1) * gap;
  const boardHeight = 2 * frame + (E.ROWS - 1) * gap;
  const names = ["", "黑方", "白方"];
  const seatKey = "pp_gomoku_seat_v1";
  const difficultyKey = "pp_gomoku_difficulty_v1";
  const difficultyNames = { easy: "简单", normal: "普通", hard: "困难" };
  const rounds = {
    duo: { game: E.create(), playerColor: E.BLACK, target: null },
    solo: { game: E.create(), playerColor: E.BLACK, target: null, difficulty: savedDifficulty(), started: false }
  };
  let mode = "duo";
  let seat = savedSeat();
  let undoFrom = null;
  let pointer = null;
  let computerTimer = 0;
  let paintFrame = 0;
  let landing = null;

  function savedSeat() {
    try {
      if (localStorage.getItem(seatKey) === "passenger") return "passenger";
    } catch {}
    return "driver";
  }

  function savedDifficulty() {
    try {
      const saved = localStorage.getItem(difficultyKey);
      if (Object.hasOwn(difficultyNames, saved)) return saved;
    } catch {}
    return "normal";
  }

  function round() {
    return rounds[mode];
  }

  function lastPoint(game) {
    return game.moves[game.moves.length - 1];
  }

  function humanSide(side) {
    return mode === "duo" || side === (seat === "driver" ? "left" : "right");
  }

  function sideColor(side) {
    const playerSide = mode === "duo" || seat === "driver" ? "left" : "right";
    return side === playerSide ? round().playerColor : E.other(round().playerColor);
  }

  function canSelect() {
    const current = round();
    return !E.finished(current.game) && undoFrom === null && !restartDialog.open &&
      (mode === "duo" || current.game.turn === current.playerColor);
  }

  function canConfirm() {
    const { game, target } = round();
    return canSelect() && target !== null && game.cells[target] === 0;
  }

  function undoSteps() {
    const { game, playerColor } = round();
    if (!game.moves.length) return 0;
    if (mode === "duo" || game.cells[lastPoint(game)] === playerColor) return 1;
    return game.moves.length > 1 ? 2 : 0;
  }

  function setText(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }

  function position(point) {
    return [frame + point % E.COLUMNS * gap, frame + Math.floor(point / E.COLUMNS) * gap];
  }

  function circle(ink, x, y, radius, fill, stroke) {
    ink.beginPath();
    ink.arc(x, y, radius, 0, 2 * Math.PI);
    if (fill) {
      ink.fillStyle = fill;
      ink.fill();
    }
    if (stroke) {
      ink.strokeStyle = stroke;
      ink.stroke();
    }
  }

  function drawStone(ink, x, y, radius, color, preview = false) {
    const dark = color === E.BLACK;
    const fill = ink.createRadialGradient(x - radius * .35, y - radius * .4, 1, x, y, radius * 1.15);
    fill.addColorStop(0, dark ? "#606a60" : "#fffdf1");
    fill.addColorStop(.65, dark ? "#2c332e" : "#f6edd5");
    fill.addColorStop(1, dark ? "#141a17" : "#b7aa8e");
    ink.save();
    ink.globalAlpha = preview ? .52 : 1;
    if (!preview) {
      ink.shadowColor = "#281c108c";
      ink.shadowBlur = radius * .14;
      ink.shadowOffsetY = radius * .11;
    }
    circle(ink, x, y, radius, fill);
    ink.restore();
  }

  function drawBoard(now) {
    paintFrame = 0;
    const w = board.clientWidth;
    const h = board.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3_250_000 / (w * h)));
    const pixelsX = Math.max(1, Math.round(w * dpr));
    const pixelsY = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
      canvas.width = pixelsX;
      canvas.height = pixelsY;
    }
    ctx.setTransform(pixelsX / boardWidth, 0, 0, pixelsY / boardHeight, 0, 0);
    ctx.clearRect(0, 0, boardWidth, boardHeight);
    const woodInk = PP.isLight() ? "#624731" : "#52392a";
    ctx.lineWidth = 1.65;
    ctx.lineCap = "butt";
    ctx.strokeStyle = "#4b3022c2";
    ctx.beginPath();
    for (let x = 0; x < E.COLUMNS; x++) {
      const lineX = frame + x * gap;
      ctx.moveTo(lineX, frame);
      ctx.lineTo(lineX, boardHeight - frame);
    }
    for (let y = 0; y < E.ROWS; y++) {
      const lineY = frame + y * gap;
      ctx.moveTo(frame, lineY);
      ctx.lineTo(boardWidth - frame, lineY);
    }
    ctx.stroke();
    ctx.strokeRect(frame, frame, boardWidth - 2 * frame, boardHeight - 2 * frame);
    for (const [x, y] of [[4, 3], [20, 3], [12, 6], [4, 9], [20, 9]]) {
      circle(ctx, frame + x * gap, frame + y * gap, 3.8, woodInk);
    }
    if (w >= 310) {
      ctx.font = "500 22px " + getComputedStyle(body).fontFamily;
      ctx.fillStyle = "#513825";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let x = 0; x < E.COLUMNS; x++) {
        ctx.fillText(String.fromCharCode(65 + x), frame + x * gap, frame / 2);
      }
      for (let y = 0; y < E.ROWS; y++) ctx.fillText(String(y + 1), frame / 2, frame + y * gap);
    }

    const { game, target } = round();
    const latest = lastPoint(game);
    const settling = landing && landing.game === game && landing.point === latest;
    const remaining = settling ? 1 - PP.clamp((now - landing.start) / 180, 0, 1) : 0;
    const drop = remaining * remaining;
    game.moves.forEach(point => {
      const [x, y] = position(point);
      const lift = point === latest ? drop : 0;
      drawStone(ctx, x, y - 5 * lift, 20 + 3 * lift, game.cells[point]);
    });
    if (game.moves.length) {
      const [x, y] = position(latest);
      circle(ctx, x, y - 5 * drop, 5.5, "#ffcf79", "#6c432a");
    }
    if (remaining > 0) requestPaint();
    else landing = null;
    if (game.line.length) {
      ctx.lineCap = "round";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#ffcf79";
      ctx.beginPath();
      ctx.moveTo(...position(game.line[0]));
      ctx.lineTo(...position(game.line[game.line.length - 1]));
      ctx.stroke();
    } else if (canSelect() && target !== null) {
      const occupied = game.cells[target];
      if (!occupied) {
        const [x, y] = position(target);
        drawStone(ctx, x, y, 20, game.turn, true);
      }
      ctx.lineWidth = 3;
      circle(ctx, ...position(target), 23, null, occupied ? "#914e30" : "#2e6446");
    }
  }

  function requestPaint() {
    if (!paintFrame) paintFrame = requestAnimationFrame(drawBoard);
  }

  function render() {
    const { game, target, started, difficulty, playerColor } = round();
    const solo = mode === "solo";
    const waitingToStart = solo && !started && game.turn !== playerColor;
    const ended = E.finished(game);
    const winner = game.line.length ? game.cells[lastPoint(game)] : 0;
    const active = canSelect();
    const previous = game.moves.length ? E.name(lastPoint(game)) : "";
    let title = names[game.turn] + "落子 · 第 " + (game.moves.length + 1) + " 手";
    if (ended) title = winner ? names[winner] + "连五获胜" : "棋盘下满 · 和棋";
    else if (undoFrom !== null) title = names[sideColor(undoFrom)] + "请求撤回 " + previous;
    else if (waitingToStart) title = "待开局 · 电脑执黑";
    if (turnLabel.textContent !== title) {
      setText(turnLabel, title);
      PP.feedback(turnLabel);
    }
    body.dataset.mode = mode;
    body.dataset.seat = seat;
    body.dataset.finished = String(ended);
    board.setAttribute("aria-disabled", String(!active));
    seatPicker.hidden = mode === "duo";
    difficultyPicker.hidden = !solo || started;
    difficultyLabel.hidden = !solo || !started;
    restart.disabled = (!game.moves.length && !started) || undoFrom !== null;
    modeButtons.forEach(button => button.setAttribute("aria-pressed", String(mode === button.dataset.modeChoice)));
    seatButtons.forEach(button => button.setAttribute("aria-pressed", String(seat === button.dataset.seatChoice)));
    if (solo) {
      setText(difficultyLabel, difficultyNames[difficulty] + "难度");
      difficultyButtons.forEach(button => button.setAttribute("aria-pressed", String(difficulty === button.dataset.difficultyChoice)));
    }

    for (const rail of rails) {
      const color = sideColor(rail.side);
      const isHuman = humanSide(rail.side);
      const selecting = isHuman && active && color === game.turn;
      const answering = undoFrom !== null && rail.side !== undoFrom;
      const requesting = rail.side === undoFrom;
      rail.el.dataset.active = String(selecting);
      rail.el.dataset.winner = String(winner === color);
      if (rail.disc.dataset.color !== String(color)) {
        const legend = rail.disc.getContext("2d");
        legend.clearRect(0, 0, 72, 72);
        drawStone(legend, 36, 35, 30, color);
        rail.disc.dataset.color = String(color);
      }
      const label = mode === "duo" ? names[color] : (isHuman ? "你 · " : "电脑 · ") + names[color];
      setText(rail.label, label);

      let note = previous ? "最近一手 " + previous : "等待" + names[game.turn] + "落子";
      if (ended) note = winner ? (winner === color ? "赢下这局" : "本局结束") : "和棋";
      else if (answering) note = "对方请求悔棋";
      else if (requesting) note = "等待对方确认";
      else if (waitingToStart) note = isHuman ? "电脑先手" : "等待开局";
      else if (selecting) {
        note = target === null ? "轻触棋盘选点" :
          E.name(target) + (game.cells[target] ? " 已有棋子" : " · 再点落子");
      } else if (!isHuman && color === game.turn) note = "正在思考";
      setText(rail.status, note);

      rail.choices.hidden = !selecting;
      rail.buttons.confirm.disabled = !selecting || !canConfirm();
      rail.buttons.cancel.disabled = target === null;
      rail.replies.hidden = !answering;
      rail.buttons.undo.hidden = !isHuman || ended || undoFrom !== null || !undoSteps();
      rail.buttons.withdraw.hidden = !requesting;
      rail.buttons.start.hidden = !isHuman || !waitingToStart;
      rail.buttons.again.hidden = !isHuman || !ended;
    }
    requestPaint();
  }

  function clearPointer() {
    const id = pointer?.id;
    pointer = null;
    if (id !== undefined && board.hasPointerCapture(id)) board.releasePointerCapture(id);
  }

  function playMove(current, point) {
    if (!E.play(current.game, point)) return false;
    if (!PP.reduceMotion) landing = { game: current.game, point, start: performance.now() };
    if (current === rounds.solo) current.started = true;
    current.target = null;
    audio.playMove(current.game.line.length > 0);
    render();
    return true;
  }

  function scheduleComputer() {
    clearTimeout(computerTimer);
    computerTimer = 0;
    const current = rounds.solo;
    const game = current.game;
    if (mode !== "solo" || !current.started || game.turn === current.playerColor || E.finished(game) || document.hidden || restartDialog.open) return;

    computerTimer = setTimeout(() => {
      computerTimer = 0;
      if (mode !== "solo" || current.game !== game || document.hidden || restartDialog.open) return;
      playMove(current, E.computerMove(game, current.difficulty));
    }, 380);
  }

  function choose(point) {
    if (!canSelect() || round().target === point) return;
    round().target = point;
    render();
  }

  function confirm() {
    const current = round();
    if (pointer !== null || !canConfirm() || !playMove(current, current.target)) return;
    scheduleComputer();
  }

  function cancelSelection() {
    if (!canSelect()) return;
    clearPointer();
    round().target = null;
    render();
  }

  function startRound(exchange) {
    const current = round();
    clearPointer();
    audio.stop();
    undoFrom = null;
    if (exchange) current.playerColor = E.other(current.playerColor);
    current.game = E.create();
    current.target = null;
    if (mode === "solo") current.started = false;
    render();
    scheduleComputer();
  }

  function startComputerOpening(side) {
    const current = rounds.solo;
    if (mode !== "solo" || current.started || !humanSide(side) || current.game.turn === current.playerColor) return;
    current.started = true;
    render();
    scheduleComputer();
  }

  function requestUndo(side) {
    if (!humanSide(side) || E.finished(round().game) || undoFrom !== null || !undoSteps()) return;
    clearPointer();
    if (mode === "duo") {
      undoFrom = side;
      render();
      return;
    }
    E.undo(round().game, undoSteps());
    round().target = null;
    render();
    scheduleComputer();
  }

  function resolveUndo(accepted) {
    if (undoFrom === null) return;
    if (accepted) {
      E.undo(round().game, 1);
      round().target = null;
    }
    undoFrom = null;
    render();
  }

  function pointAtPointer(event) {
    const bounds = board.getBoundingClientRect();
    const x = Math.round(((event.clientX - bounds.left) * boardWidth / bounds.width - frame) / gap);
    const y = Math.round(((event.clientY - bounds.top) * boardHeight / bounds.height - frame) / gap);
    return E.inside(x, y) ? y * E.COLUMNS + x : null;
  }

  function trackPointer(event) {
    const point = pointAtPointer(event);
    const { confirmPoint, x, y } = pointer;
    if (confirmPoint !== null && (point !== confirmPoint || round().target !== confirmPoint ||
        Math.hypot(event.clientX - x, event.clientY - y) > tapTolerance)) {
      pointer.confirmPoint = null;
    }
    if (point !== null) choose(point);
  }

  board.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !canSelect()) return;
    if (pointer !== null) {
      if (event.pointerId !== pointer.id) pointer.confirmPoint = null;
      return;
    }
    const point = pointAtPointer(event);
    pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      confirmPoint: point === round().target && canConfirm() ? point : null
    };
    board.setPointerCapture(pointer.id);
    if (point !== null) choose(point);
  });
  board.addEventListener("pointermove", event => {
    if (event.pointerId === pointer?.id) trackPointer(event);
  });
  board.addEventListener("pointerup", event => {
    if (event.pointerId !== pointer?.id) return;
    trackPointer(event);
    const tapConfirms = pointer.confirmPoint !== null;
    clearPointer();
    if (tapConfirms) confirm();
  });
  for (const event of ["pointercancel", "lostpointercapture"]) {
    board.addEventListener(event, input => {
      if (input.pointerId === pointer?.id) pointer = null;
    });
  }

  function keyboardConfirm() {
    if (round().target === null) choose(E.CENTER);
    else confirm();
  }

  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  board.addEventListener("keydown", event => {
    if (!canSelect()) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) keyboardConfirm();
      return;
    }
    const delta = arrows[event.key];
    if (!delta) return;
    event.preventDefault();
    const point = round().target ?? lastPoint(round().game) ?? E.CENTER;
    const x = point % E.COLUMNS + delta[0];
    const y = Math.floor(point / E.COLUMNS) + delta[1];
    if (E.inside(x, y)) choose(y * E.COLUMNS + x);
  });
  board.addEventListener("click", event => {
    if (event.detail === 0 && !event.pointerType) keyboardConfirm();
  });

  for (const rail of rails) {
    const { buttons, side } = rail;
    buttons.confirm.addEventListener("click", () => {
      if (humanSide(side) && sideColor(side) === round().game.turn) confirm();
    });
    buttons.cancel.addEventListener("click", cancelSelection);
    buttons.undo.addEventListener("click", () => requestUndo(side));
    buttons.accept.addEventListener("click", () => {
      if (side !== undoFrom) resolveUndo(true);
    });
    buttons.decline.addEventListener("click", () => resolveUndo(false));
    buttons.withdraw.addEventListener("click", () => resolveUndo(false));
    buttons.start.addEventListener("click", () => startComputerOpening(side));
    buttons.again.addEventListener("click", () => {
      if (E.finished(round().game)) startRound(true);
    });
  }

  modeButtons.forEach(button => button.addEventListener("click", () => {
    const choice = button.dataset.modeChoice;
    if (choice === mode) return;
    clearPointer();
    audio.stop();
    undoFrom = null;
    mode = choice;
    render();
    scheduleComputer();
  }));
  seatButtons.forEach(button => button.addEventListener("click", () => {
    if (seat === button.dataset.seatChoice) return;
    clearPointer();
    seat = button.dataset.seatChoice;
    try { localStorage.setItem(seatKey, seat); } catch {}
    render();
  }));
  difficultyButtons.forEach(button => button.addEventListener("click", () => {
    const current = rounds.solo;
    if (mode !== "solo" || current.started) return;
    current.difficulty = button.dataset.difficultyChoice;
    try { localStorage.setItem(difficultyKey, current.difficulty); } catch {}
    render();
  }));

  restart.addEventListener("click", () => {
    clearPointer();
    restartDialog.returnValue = "";
    restartDialog.showModal();
    render();
    scheduleComputer();
  });
  restartDialog.addEventListener("close", () => {
    if (restartDialog.returnValue === "restart") startRound(false);
    else {
      render();
      scheduleComputer();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || restartDialog.open) return;
    if (undoFrom !== null) resolveUndo(false);
    else cancelSelection();
  });
  document.addEventListener("visibilitychange", () => {
    clearPointer();
    if (document.hidden) audio.stop();
    scheduleComputer();
  });
  window.addEventListener("pagehide", () => {
    clearPointer();
    clearTimeout(computerTimer);
    audio.stop();
  });
  window.addEventListener("pageshow", scheduleComputer);

  window.addEventListener("resize", requestPaint);
  PP.onThemeChange(requestPaint);
  if ("ResizeObserver" in window) new ResizeObserver(requestPaint).observe(board);
  render();
})(window.PP);

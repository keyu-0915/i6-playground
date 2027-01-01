(function (PP) {
  "use strict";

  const { $, $$, pad2 } = PP;
  const { SIZE, MAX_FROZEN, Board, areNeighbors } = PP.match3;
  const ROUND_MS = 90_000;
  const BEST_KEY = "i6-match3-solo-best";
  const TILE_TYPES = [
    ["battery", "补能电池"],
    ["navigation", "导航箭头"],
    ["lantern", "营地灯"],
    ["headphones", "音乐耳机"],
    ["mug", "热饮杯"],
    ["cloud", "天气云"],
  ];
  const formatScore = new Intl.NumberFormat("zh-CN");
  const directions = { ArrowUp: -SIZE, ArrowDown: SIZE, ArrowLeft: -1, ArrowRight: 1 };
  const page = document.body;
  const clock = $("#roundClock");
  const roundButton = $("#roundButton");
  const pauseButton = $("#roundPause");
  const result = $("#roundResult");
  const instructions = $("#match3Instructions");
  const modes = $("#match3Modes");
  const modeButtons = $$("[data-game-mode]", modes);
  const mascot = $(".match3-mascot");
  const pose = $(".match3-mascot__pose", mascot);
  const audio = PP.createMatch3Audio($("#match3Audio"), $("#match3AudioLabel"));
  let deadline = 0;
  let pausedTime = ROUND_MS;
  let timer;
  let isLoadingPieces = false;
  let best = 0;
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    if (Number.isSafeInteger(saved) && saved > 0) best = saved;
  } catch {}

  function mascotMotion(motion) {
    mascot.dataset.motion = "idle";
    if (motion !== "idle") {
      void pose.offsetWidth;
      mascot.dataset.motion = motion;
    }
  }

  $("#hostButton").addEventListener("click", () => mascotMotion("wave"));
  pose.addEventListener("animationend", event => {
    if (event.target === pose) mascotMotion("idle");
  });

  class Player {
    constructor(panel) {
      this.panel = panel;
      this.element = $(".match3-board", panel);
      this.score = $(".match3-score", panel);
      this.feedback = $(".match3-feedback", panel);
      this.cells = [];
      this.animations = new Set();
      this.generation = 0;
      this.busy = false;
      this.pendingIce = 0;
      this.gesture = null;
      this.selected = null;
      this.focused = 0;

      const fragment = document.createDocumentFragment();
      for (let index = 0; index < SIZE * SIZE; index++) {
        const cell = document.createElement("button");
        cell.className = "match3-cell";
        cell.type = "button";
        cell.dataset.index = index;
        cell.tabIndex = index === 0 ? 0 : -1;
        cell.setAttribute("aria-pressed", "false");
        const image = document.createElement("img");
        image.alt = "";
        image.draggable = false;
        cell.append(image);
        this.cells.push(cell);
        fragment.append(cell);
      }
      this.element.append(fragment);

      this.element.addEventListener("pointerdown", event => this.pointerDown(event));
      this.element.addEventListener("pointerup", event => this.pointerUp(event));
      for (const name of ["pointercancel", "lostpointercapture"]) {
        this.element.addEventListener(name, event => {
          if (this.gesture?.id === event.pointerId) {
            this.gesture = null;
            this.applyPendingIce();
          }
        });
      }
      this.element.addEventListener("click", event => {
        const cell = event.target.closest(".match3-cell");
        if (cell && event.detail === 0) this.tap(Number(cell.dataset.index));
      });
      this.element.addEventListener("focusin", event => {
        const cell = event.target.closest(".match3-cell");
        if (!cell) return;
        this.cells[this.focused].tabIndex = -1;
        this.focused = Number(cell.dataset.index);
        cell.tabIndex = 0;
      });
      this.element.addEventListener("keydown", event => {
        const step = directions[event.key];
        const cell = event.target.closest(".match3-cell");
        if (!step || !cell) return;
        event.preventDefault();
        const index = Number(cell.dataset.index);
        if (areNeighbors(index, index + step)) this.cells[index + step].focus();
      });
    }

    paint(tiles, frozen = this.board.frozen) {
      for (const [index, cell] of this.cells.entries()) {
        const color = String(tiles[index]);
        const icy = frozen.has(index);
        const previousColor = cell.dataset.tile;
        if (previousColor === color && cell.hasAttribute("data-frozen") === icy) continue;
        const [name, label] = TILE_TYPES[tiles[index]];
        cell.dataset.tile = color;
        if (previousColor !== color) cell.firstElementChild.src = "assets/match3-tile-" + name + ".png";
        cell.toggleAttribute("data-frozen", icy);
        cell.setAttribute("aria-label", "第" + (Math.floor(index / SIZE) + 1) + "行第" + (index % SIZE + 1) + "列 " + label + (icy ? "，冰冻" : ""));
      }
    }

    select(index) {
      if (this.selected !== null) this.cells[this.selected].setAttribute("aria-pressed", "false");
      this.selected = index;
      if (index !== null) this.cells[index].setAttribute("aria-pressed", "true");
    }

    syncInput() {
      this.element.setAttribute("aria-disabled", String(this.busy || this.panel.hidden || page.dataset.phase !== "playing"));
    }

    stop({ keepAttacks = false } = {}) {
      this.generation++;
      this.busy = false;
      if (!keepAttacks) this.pendingIce = 0;
      const pointerId = this.gesture?.id;
      this.gesture = null;
      if (pointerId !== undefined && this.element.hasPointerCapture(pointerId)) {
        this.element.releasePointerCapture(pointerId);
      }
      for (const animation of this.animations) animation.cancel();
      this.animations.clear();
      this.select(null);
      this.element.removeAttribute("data-shuffling");
      for (const cell of this.cells) cell.classList.remove("is-clearing");
      this.feedback.textContent = "";
      this.paint(this.board.tiles);
      this.score.value = formatScore.format(this.board.score);
      this.syncInput();
    }

    reset(seed) {
      this.board = new Board(seed);
      this.panel.removeAttribute("data-winner");
      this.stop();
    }

    pointerDown(event) {
      const cell = event.target.closest(".match3-cell");
      if (!cell || event.button !== 0 || this.gesture || this.busy || !roundIsOpen()) return;
      this.gesture = { id: event.pointerId, index: Number(cell.dataset.index), x: event.clientX, y: event.clientY };
      this.element.setPointerCapture(event.pointerId);
    }

    pointerUp(event) {
      if (event.pointerId !== this.gesture?.id) return;
      const { index, x, y } = this.gesture;
      this.gesture = null;
      const dx = event.clientX - x;
      const dy = event.clientY - y;
      const threshold = PP.clamp(this.cells[index].getBoundingClientRect().width * .26, 10, 22);
      if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) {
        this.tap(index);
      } else {
        const offset = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * SIZE;
        this.takeTurn(index, index + offset);
      }
      this.applyPendingIce();
    }

    tap(index) {
      if (this.busy || !roundIsOpen()) return;
      if (this.board.frozen.has(index)) {
        this.feedback.textContent = "与同类棋子消除即可破冰";
        this.select(null);
      } else if (this.selected === index) {
        this.select(null);
      } else if (this.selected !== null && areNeighbors(this.selected, index)) {
        this.takeTurn(this.selected, index);
      } else {
        this.select(index);
      }
    }

    animate(target, keyframes, duration) {
      if (PP.reduceMotion || typeof target.animate !== "function") return Promise.resolve();
      const animation = target.animate(keyframes, { duration, easing: "ease-out" });
      this.animations.add(animation);
      return animation.finished.catch(() => {}).finally(() => this.animations.delete(animation));
    }

    animateSwap(first, second, accepted) {
      const a = this.cells[first];
      const b = this.cells[second];
      const dx = b.offsetLeft - a.offsetLeft;
      const dy = b.offsetTop - a.offsetTop;
      const slide = (cell, sign) => {
        const frames = [{ transform: "none" }, { transform: "translate(" + dx * sign + "px," + dy * sign + "px)" }];
        if (!accepted) frames.push({ transform: "none" });
        return this.animate(cell.firstElementChild, frames, accepted ? 100 : 175);
      };
      return Promise.all([slide(a, 1), slide(b, -1)]);
    }

    async showShuffle(generation) {
      this.feedback.textContent = "正在重排棋盘";
      this.element.setAttribute("data-shuffling", "");
      audio.play("shuffle");
      await this.animate(this.element, [{ opacity: 1 }, { opacity: .42 }], 145);
      if (generation !== this.generation) return;
      this.paint(this.board.tiles);
      this.element.removeAttribute("data-shuffling");
      await this.animate(this.element, [{ opacity: .42 }, { opacity: 1 }], 180);
      if (generation === this.generation) this.feedback.textContent = "棋盘已重排";
    }

    finishTurn(generation) {
      if (generation !== this.generation) return;
      this.busy = false;
      this.syncInput();
    }

    receiveIce() {
      if (!roundIsOpen() || this.board.frozen.size + this.pendingIce >= MAX_FROZEN) return false;
      this.pendingIce++;
      this.applyPendingIce();
      return true;
    }

    async applyPendingIce() {
      if (this.busy || this.gesture || !this.pendingIce || !roundIsOpen()) return;
      this.busy = true;
      this.syncInput();
      const generation = this.generation;
      try {
        while (this.pendingIce && generation === this.generation && roundIsOpen()) {
          this.pendingIce--;
          const before = this.board.tiles;
          const ice = this.board.freeze();
          if (!ice) continue;
          if (this.selected === ice.index) this.select(null);
          this.paint(before);
          this.feedback.textContent = "收到一格冰";
          audio.play("ice");
          if (ice.reshuffled) await this.showShuffle(generation);
        }
      } finally {
        this.finishTurn(generation);
      }
    }

    async takeTurn(first, second) {
      if (this.busy || !areNeighbors(first, second) || !roundIsOpen()) return;
      if (this.board.frozen.has(first) || this.board.frozen.has(second)) {
        this.feedback.textContent = "与同类棋子消除即可破冰";
        this.select(null);
        return;
      }

      this.select(null);
      this.feedback.textContent = "";
      this.busy = true;
      this.syncInput();
      const generation = this.generation;
      // Commit the complete turn at acceptance, including chains that animate past the deadline.
      const turn = this.board.play(first, second);
      const opponent = turn && turn.chains.length > 1 && !isSolo() ? players.find(player => player !== this) : null;
      const sentIce = !!opponent?.receiveIce();

      try {
        audio.play(turn ? "swap" : "reject");
        await this.animateSwap(first, second, Boolean(turn));
        if (generation !== this.generation) return;
        if (!turn) {
          this.feedback.textContent = "这一步没有消除";
          return;
        }
        this.paint(turn.swapped, turn.openingIce);

        for (const [index, chain] of turn.chains.entries()) {
          if (index === 1) {
            if (!roundIsOpen()) return;
            mascotMotion("combo");
          }
          audio.play(chain.thawed.length ? "thaw" : index > 0 ? "combo" : "clear");
          const cleared = chain.cleared.map(cellIndex => this.cells[cellIndex]);
          for (const cell of cleared) cell.classList.add("is-clearing");
          await Promise.all(cleared.map(cell => this.animate(cell.firstElementChild, [
            { opacity: 1, transform: "scale(1)" },
            { opacity: .15, transform: "scale(.68)" },
          ], 105)));
          if (generation !== this.generation) return;
          for (const cell of cleared) cell.classList.remove("is-clearing");

          const prefix = index > 0 ? "连消 ×" + (index + 1) + " · " : "";
          const thaw = chain.thawed.length ? " · 破冰 " + chain.thawed.length : "";
          const attack = sentIce ? " · 送冰" : "";
          this.feedback.textContent = prefix + "+" + formatScore.format(chain.points) + thaw + attack;
          this.score.value = formatScore.format(chain.score);
          PP.feedback(this.feedback);
          PP.feedback(this.score);
          this.paint(chain.tiles, chain.frozen);

          const rowHeight = this.cells[SIZE].offsetTop - this.cells[0].offsetTop;
          const falling = chain.distances.flatMap((distance, cellIndex) => distance ? [
            this.animate(this.cells[cellIndex].firstElementChild, [
              { transform: "translateY(" + -distance * rowHeight + "px)" },
              { transform: "none" },
            ], 155 + distance * 7),
          ] : []);
          await Promise.all(falling);
          if (generation !== this.generation) return;
        }

        if (turn.reshuffled) await this.showShuffle(generation);
      } finally {
        this.finishTurn(generation);
        if (generation === this.generation) this.applyPendingIce();
      }
    }
  }

  const players = $$("[data-player]").map(panel => new Player(panel));

  function isSolo() {
    return page.dataset.mode === "solo";
  }

  function showMode() {
    const solo = isSolo();
    const phase = page.dataset.phase;
    players[1].panel.hidden = solo;
    $("#leftTitle").textContent = solo ? "单人挑战" : "玩家一";
    players[0].score.setAttribute("aria-label", solo ? "单人分数" : "玩家一分数");
    players[0].element.setAttribute("aria-label", solo ? "单人棋盘" : "玩家一棋盘");
    $("#match3Best").hidden = !solo;
    $("#match3BestScore").textContent = formatScore.format(best);
    for (const button of modeButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.gameMode === page.dataset.mode));
      button.disabled = phase === "loading";
    }
    modes.hidden = phase === "playing" || phase === "paused";
    roundButton.hidden = phase === "playing";
    roundButton.disabled = phase === "loading";
    if (phase === "loading") roundButton.textContent = "加载棋子…";
    else if (phase === "paused") roundButton.textContent = "继续本局";
    else if (phase === "finished") roundButton.textContent = "再来一局";
    else roundButton.textContent = solo ? "开始挑战" : "开始对战";
    if (pauseButton) {
      pauseButton.hidden = phase !== "playing" && phase !== "paused";
      pauseButton.textContent = phase === "paused" ? "继续" : "暂停";
    }
    instructions.textContent = solo
      ? "滑动或点两格交换，90 秒挑战最高分。"
      : "滑动或点两格交换。连消两波送冰，消除可破冰。";
  }

  function seedBoards() {
    const seed = Math.floor(Math.random() * 0xFFFFFFFF) + 1;
    for (const player of players) player.reset(seed);
  }

  function showTime(ms) {
    const seconds = Math.ceil(Math.max(0, ms) / 1000);
    const value = pad2(Math.floor(seconds / 60)) + ":" + pad2(seconds % 60);
    if (clock.textContent !== value) clock.textContent = value;
    clock.dateTime = "PT" + seconds + "S";
    clock.toggleAttribute("data-urgent", seconds > 0 && seconds <= 10);
  }

  function finishRound() {
    if (page.dataset.phase !== "playing") return;
    page.dataset.phase = "finished";
    clearTimeout(timer);
    showTime(0);
    for (const player of players) player.stop();

    const left = players[0].board.score;
    const right = players[1].board.score;
    audio.play("finish");
    if (isSolo()) {
      const record = left > best;
      if (record) {
        best = left;
        try {
          localStorage.setItem(BEST_KEY, String(best));
        } catch {}
        mascotMotion("combo");
      }
      result.textContent = (record ? "新纪录 · " : "本局 ") + formatScore.format(left) + " 分";
    } else if (left === right) {
      result.textContent = "本局平分";
    } else {
      const winner = left > right ? 0 : 1;
      players[winner].panel.setAttribute("data-winner", "");
      result.textContent = (winner === 0 ? "玩家一" : "玩家二") + "获胜";
      mascotMotion("combo");
    }
    showMode();
  }

  function roundIsOpen() {
    if (page.dataset.phase !== "playing") return false;
    if (performance.now() < deadline) return true;
    finishRound();
    return false;
  }

  function tick() {
    clearTimeout(timer);
    if (!roundIsOpen()) return;
    const remaining = deadline - performance.now();
    showTime(remaining);
    timer = setTimeout(tick, remaining % 1000 || 1000);
  }

  function pauseRound() {
    if (!roundIsOpen()) return;
    pausedTime = Math.max(0, deadline - performance.now());
    page.dataset.phase = "paused";
    clearTimeout(timer);
    showTime(pausedTime);
    for (const player of players) player.stop({ keepAttacks: true });
    result.textContent = "已暂停";
    showMode();
  }

  function startRound() {
    const phase = page.dataset.phase;
    if (phase === "playing" || phase === "loading") return;
    if (phase === "finished") seedBoards();
    page.dataset.phase = "playing";
    result.textContent = "";
    showMode();
    deadline = performance.now() + (phase === "paused" ? pausedTime : ROUND_MS);
    for (const player of players) player.syncInput();
    audio.unlock();
    if (phase === "paused") {
      for (const player of players) player.applyPendingIce();
    } else {
      audio.play("start");
      mascotMotion("wave");
    }
    tick();
  }

  async function loadPieces() {
    if (isLoadingPieces) return;
    isLoadingPieces = true;
    roundButton.disabled = true;
    roundButton.textContent = "加载棋子…";
    result.textContent = "";
    try {
      await Promise.all(TILE_TYPES.map(([name]) => new Promise((resolve, reject) => {
        const image = new Image();
        image.addEventListener("load", () => {
          if (typeof image.decode === "function") image.decode().then(resolve, reject);
          else resolve();
        }, { once: true });
        image.addEventListener("error", reject, { once: true });
        image.src = "assets/match3-tile-" + name + ".png";
      })));
      page.dataset.phase = "ready";
      seedBoards();
      showMode();
    } catch {
      result.textContent = "棋子没加载完";
      roundButton.textContent = "重试加载";
      roundButton.disabled = false;
    } finally {
      isLoadingPieces = false;
    }
  }

  roundButton.addEventListener("click", () => {
    if (page.dataset.phase === "loading") loadPieces();
    else startRound();
  });
  pauseButton?.addEventListener("click", () => {
    if (page.dataset.phase === "paused") startRound();
    else pauseRound();
  });
  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      const mode = button.dataset.gameMode;
      if (page.dataset.phase === "playing" || page.dataset.phase === "paused" ||
          page.dataset.phase === "loading" || page.dataset.mode === mode) return;
      page.dataset.phase = "ready";
      page.dataset.mode = mode;
      result.textContent = "";
      showMode();
      seedBoards();
      showTime(ROUND_MS);
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseRound();
  });
  window.addEventListener("pagehide", pauseRound);

  page.dataset.phase = "loading";
  showMode();
  showTime(ROUND_MS);
  loadPieces();
})(window.PP);

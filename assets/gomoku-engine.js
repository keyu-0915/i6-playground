(function (PP) {
  "use strict";

  const COLUMNS = 25;
  const ROWS = 13;
  const SIZE = COLUMNS * ROWS;
  const BLACK = 1;
  const WHITE = 2;
  const CENTER = Math.floor(ROWS / 2) * COLUMNS + Math.floor(COLUMNS / 2);
  const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const winScore = 1_000_000;
  const shapeScores = [[0, 0, 0], [0, 1, 6], [0, 10, 40], [0, 85, 330], [0, 1150, 6400]];

  function other(color) {
    return color === BLACK ? WHITE : BLACK;
  }

  function inside(x, y) {
    return x >= 0 && x < COLUMNS && y >= 0 && y < ROWS;
  }

  function create() {
    return { cells: new Uint8Array(SIZE), moves: [], turn: BLACK, line: [] };
  }

  function name(point) {
    return String.fromCharCode(65 + point % COLUMNS) + (1 + Math.floor(point / COLUMNS));
  }

  function finished(game) {
    return game.line.length > 0 || game.moves.length === SIZE;
  }

  function ray(cells, x, y, dx, dy, color) {
    let length = 0;
    x += dx;
    y += dy;
    while (inside(x, y) && cells[y * COLUMNS + x] === color) {
      length++;
      x += dx;
      y += dy;
    }
    return { length, open: inside(x, y) && cells[y * COLUMNS + x] === 0 };
  }

  function winningLine(cells, point, color) {
    let line = [];
    const x = point % COLUMNS;
    const y = Math.floor(point / COLUMNS);
    for (const [dx, dy] of directions) {
      const before = ray(cells, x, y, -dx, -dy, color).length;
      const after = ray(cells, x, y, dx, dy, color).length;
      const length = 1 + before + after;
      if (length >= 5 && length > line.length) {
        const stride = dx + dy * COLUMNS;
        line = Array.from({ length }, (_, i) => point + (i - before) * stride);
      }
    }
    return line;
  }

  function play(game, point) {
    if (!Number.isInteger(point) || point < 0 || point >= SIZE || game.cells[point] || finished(game)) {
      return false;
    }
    game.cells[point] = game.turn;
    game.moves.push(point);
    game.line = winningLine(game.cells, point, game.turn);
    game.turn = other(game.turn);
    return true;
  }

  function undo(game, steps) {
    const count = Math.min(steps, game.moves.length);
    for (let i = 0; i < count; i++) {
      const point = game.moves.pop();
      game.turn = game.cells[point];
      game.cells[point] = 0;
    }
    if (count > 0) game.line = [];
  }

  function positionValue(cells, point, color) {
    const x = point % COLUMNS;
    const y = Math.floor(point / COLUMNS);
    let value = 0;
    for (const [dx, dy] of directions) {
      const forward = ray(cells, x, y, dx, dy, color);
      const backward = ray(cells, x, y, -dx, -dy, color);
      const length = 1 + forward.length + backward.length;
      if (length >= 5) return winScore;
      value += shapeScores[length][Number(forward.open) + Number(backward.open)];
    }
    return value;
  }

  // Find the points that could complete five after placing this candidate.
  function winningPointsAfter(cells, point, color) {
    const replies = new Set();
    const x = point % COLUMNS;
    const y = Math.floor(point / COLUMNS);
    for (const [dx, dy] of directions) {
      const stride = dx + dy * COLUMNS;
      for (let from = -4; from <= 0; from++) {
        const to = from + 4;
        if (!inside(x + from * dx, y + from * dy) || !inside(x + to * dx, y + to * dy)) continue;
        let empty = -1;
        for (let step = from; step <= to; step++) {
          const index = point + step * stride;
          if (step === 0 || cells[index] === color) continue;
          if (cells[index] !== 0 || empty !== -1) {
            empty = -1;
            break;
          }
          empty = index;
        }
        if (empty !== -1) replies.add(empty);
      }
    }
    return replies;
  }

  function threatValue(replies) {
    if (replies.size > 1) return 45000;
    return replies.size === 1 ? 1500 : 0;
  }

  function hardMove(cells, color, moves) {
    const opponent = other(color);
    const points = moves.map(move => move.point);
    for (const move of moves) {
      move.replies = winningPointsAfter(cells, move.point, color);
      move.value += threatValue(move.replies);
      move.value += .8 * threatValue(winningPointsAfter(cells, move.point, opponent));
    }
    moves.sort((a, b) => b.value - a.value);
    const fork = moves.find(move => move.replies.size > 1);
    if (fork) return fork.point;

    // Check the strongest reply to each promising move without changing the game.
    const trial = cells.slice();
    let bestPoint = moves[0].point;
    let bestValue = -Infinity;
    for (const move of moves.slice(0, 8)) {
      trial[move.point] = color;
      // If we have one winning point, the opponent has to block there.
      const replies = move.replies.size ? move.replies : points;
      let danger = 0;
      for (const reply of replies) {
        if (trial[reply]) continue;
        const value = positionValue(trial, reply, opponent) + threatValue(winningPointsAfter(trial, reply, opponent));
        danger = Math.max(danger, value);
      }
      trial[move.point] = 0;
      const value = move.value - .9 * danger;
      if (value > bestValue) {
        bestPoint = move.point;
        bestValue = value;
      }
    }
    return bestPoint;
  }

  function computerMove(game, difficulty = "normal", random = Math.random) {
    if (finished(game)) return null;
    if (game.moves.length === 0) return CENTER;

    const moves = [];
    let best = null;
    for (let point = 0; point < SIZE; point++) {
      if (game.cells[point]) continue;
      const attack = positionValue(game.cells, point, game.turn);
      const defense = positionValue(game.cells, point, other(game.turn));
      const dx = point % COLUMNS - CENTER % COLUMNS;
      const dy = Math.floor(point / COLUMNS) - Math.floor(CENTER / COLUMNS);
      const centerPenalty = Math.hypot(dx, dy) * .12;
      let value;
      if (difficulty === "easy") {
        // Favor building a line. Weigh defense lightly and vary similar moves.
        value = attack + Math.min(defense, 330) * .12 + random() * 24 - centerPenalty;
      } else {
        value = attack * 1.12 + defense + random() * 1.2 - centerPenalty;
        if (defense === winScore) value += winScore;
        if (attack === winScore) value += 3 * winScore;
      }
      const move = { point, value, attack, defense };
      if (!best || value > best.value) best = move;
      if (difficulty === "hard") moves.push(move);
    }
    if (difficulty === "hard" && best && best.attack !== winScore && best.defense !== winScore) {
      return hardMove(game.cells, game.turn, moves);
    }
    return best?.point ?? null;
  }

  PP.gomoku = { COLUMNS, ROWS, SIZE, BLACK, WHITE, CENTER, other, inside, create, name, finished, play, undo, computerMove };
})(window.PP);

(function (PP) {
  "use strict";

  const SIZE = 7;
  const COLORS = [0, 1, 2, 3, 4, 5];
  const COUNT = SIZE * SIZE;
  const POINTS_PER_TILE = 10;
  const MAX_CHAINS = 32;
  const MAX_FROZEN = 4;
  const NO_ICE = new Set();
  const runPairs = [[-2, -1], [-1, 1], [1, 2]];
  const neighbors = Array.from({ length: COUNT }, (_, index) => {
    const targets = [];
    if (index % SIZE < SIZE - 1) targets.push(index + 1);
    if (index < COUNT - SIZE) targets.push(index + SIZE);
    return targets;
  });

  function swap(tiles, first, second) {
    [tiles[first], tiles[second]] = [tiles[second], tiles[first]];
  }

  function matches(tiles) {
    const found = new Set();

    function scan(start, stride) {
      let first = 0;
      for (let next = 1; next <= SIZE; next++) {
        if (next < SIZE && tiles[start + next * stride] === tiles[start + first * stride]) continue;
        if (next - first >= 3) {
          for (let offset = first; offset < next; offset++) found.add(start + offset * stride);
        }
        first = next;
      }
    }

    for (let line = 0; line < SIZE; line++) {
      scan(line * SIZE, 1);
      scan(line, SIZE);
    }
    return found;
  }

  function hasMove(tiles, frozen = NO_ICE) {
    const trial = tiles.slice();
    for (let first = 0; first < COUNT; first++) {
      if (frozen.has(first)) continue;
      for (const second of neighbors[first]) {
        if (frozen.has(second) || trial[first] === trial[second]) continue;
        swap(trial, first, second);
        if (matches(trial).size) return true;
        swap(trial, first, second);
      }
    }
    return false;
  }

  function pick(list, random) {
    return list[Math.floor(random() * list.length)];
  }

  function shuffled(list, random) {
    const result = list.slice();
    for (let index = result.length - 1; index > 0; index--) {
      swap(result, index, Math.floor(random() * (index + 1)));
    }
    return result;
  }

  function availableColors(tiles, index) {
    const blocked = new Set();
    for (const [stride, position] of [[1, index % SIZE], [SIZE, Math.floor(index / SIZE)]]) {
      for (const [first, second] of runPairs) {
        if (position + first < 0 || position + second >= SIZE) continue;
        const color = tiles[index + first * stride];
        if (color !== undefined && color === tiles[index + second * stride]) blocked.add(color);
      }
    }
    return COLORS.filter(color => !blocked.has(color));
  }

  function fillBoard(random, frozen, withKnownMove) {
    const tiles = new Array(COUNT);
    if (withKnownMove) {
      const [a, b, c, d] = shuffled(COLORS, random);
      // At most four ice cells can block the five middle pairs of the first two rows.
      const columns = COLORS.slice(1).filter(col => !frozen.has(col) && !frozen.has(SIZE + col));
      const col = pick(columns, random);
      [tiles[col - 1], tiles[col], tiles[col + 1]] = [a, b, a];
      [tiles[SIZE + col - 1], tiles[SIZE + col], tiles[SIZE + col + 1]] = [c, a, d];
    }
    for (let index = 0; index < COUNT; index++) {
      if (tiles[index] === undefined) tiles[index] = pick(availableColors(tiles, index), random);
    }
    return tiles;
  }

  function playableBoard(random, frozen) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = fillBoard(random, frozen, false);
      if (hasMove(candidate, frozen)) return candidate;
    }
    return fillBoard(random, frozen, true);
  }

  function shuffleBoard(tiles, frozen, random) {
    const movable = tiles.filter((_, index) => !frozen.has(index));
    for (let attempt = 0; attempt < 64; attempt++) {
      const mixed = shuffled(movable, random);
      let next = 0;
      const candidate = tiles.map((tile, index) => frozen.has(index) ? tile : mixed[next++]);
      if (!matches(candidate).size && hasMove(candidate, frozen)) return candidate;
    }
    return playableBoard(random, frozen);
  }

  function drop(tiles, cleared, frozen, random) {
    const next = new Array(COUNT);
    const distances = new Array(COUNT);
    for (let col = 0; col < SIZE; col++) {
      let writeRow = SIZE - 1;

      function refill(aboveRow) {
        const emptyRows = writeRow - aboveRow;
        for (; writeRow > aboveRow; writeRow--) {
          const to = writeRow * SIZE + col;
          next[to] = pick(COLORS, random);
          distances[to] = emptyRows;
        }
      }

      for (let readRow = SIZE - 1; readRow >= 0; readRow--) {
        const from = readRow * SIZE + col;
        if (frozen.has(from)) {
          refill(readRow);
          next[from] = tiles[from];
          distances[from] = 0;
          writeRow = readRow - 1;
          continue;
        }
        if (cleared.has(from)) continue;
        const to = writeRow * SIZE + col;
        next[to] = tiles[from];
        distances[to] = writeRow - readRow;
        writeRow--;
      }
      refill(-1);
    }
    return { tiles: next, distances };
  }

  function areNeighbors(first, second) {
    return !!neighbors[first]?.includes(second) || !!neighbors[second]?.includes(first);
  }

  class Board {
    constructor(seed) {
      this.random = PP.rng(seed);
      this.iceRandom = PP.rng(seed ^ 0x9e3779b9);
      this.frozen = new Set();
      this.tiles = playableBoard(this.random, this.frozen);
      this.score = 0;
    }

    freeze() {
      if (this.frozen.size >= MAX_FROZEN) return null;
      const available = this.tiles.flatMap((_, index) => this.frozen.has(index) ? [] : [index]);
      const index = pick(available, this.iceRandom);
      this.frozen.add(index);
      const reshuffled = !hasMove(this.tiles, this.frozen);
      if (reshuffled) this.tiles = shuffleBoard(this.tiles, this.frozen, this.random);
      return { index, reshuffled };
    }

    play(first, second) {
      if (!areNeighbors(first, second) || this.tiles[first] === this.tiles[second]) return null;
      if (this.frozen.has(first) || this.frozen.has(second)) return null;

      const swapped = this.tiles.slice();
      swap(swapped, first, second);
      let cleared = matches(swapped);
      if (!cleared.size) return null;

      let tiles = swapped;
      let score = this.score;
      const openingIce = new Set(this.frozen);
      const chains = [];
      while (cleared.size && chains.length < MAX_CHAINS) {
        const thawed = [...cleared].filter(index => this.frozen.delete(index));
        const next = drop(tiles, cleared, this.frozen, this.random);
        const points = cleared.size * POINTS_PER_TILE * (chains.length + 1);
        score += points;
        chains.push({ cleared: [...cleared], thawed, frozen: new Set(this.frozen), points, score, ...next });
        tiles = next.tiles;
        cleared = matches(tiles);
      }

      const reshuffled = cleared.size > 0 || !hasMove(tiles, this.frozen);
      if (reshuffled) {
        tiles = cleared.size ? playableBoard(this.random, this.frozen) : shuffleBoard(tiles, this.frozen, this.random);
      }
      this.tiles = tiles;
      this.score = score;
      return { swapped, openingIce, chains, reshuffled };
    }
  }

  PP.match3 = { SIZE, MAX_FROZEN, Board, matches, hasMove, areNeighbors };
})(window.PP);

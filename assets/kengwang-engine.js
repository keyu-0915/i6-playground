(function (root) {
  "use strict";

  const W = 2240, H = 630;
  const HEIGHT = H * .13, WALK = W * .12;
  const LEFT = W * .065, RIGHT = W * .935, GAP = HEIGHT * .86;
  const GRAVITY = 980, WIND_SCALE = 26, SHELL_STEP = .008, MAX_FLIGHT = 4.25;
  const MIN_PITCH = 10, MAX_PITCH = 84, MIN_POWER = 14;
  const WEAPONS = [
    { icon: "star", title: "标准星弹", label: "星弹", damage: 42, pit: 77, splash: 124, speed: 1, spread: [0] },
    { icon: "scatter", title: "散射星弹", label: "散射", damage: 16, pit: 46, splash: 84, speed: .97, spread: [-6, 0, 6] },
    { icon: "meteor", title: "重陨弹", label: "重陨", damage: 60, pit: 112, splash: 166, speed: .90, spread: [0] },
  ];
  const CHARACTERS = [
    { asset: "blue", name: "冰蓝", color: "#b7ddff", muzzle: [.209, -.30] },
    { asset: "orange", name: "暖橙", color: "#ffd0a9", muzzle: [.393, -.334] },
    { asset: "king", name: "老坑王", color: "#e3d1ff", muzzle: [.40, -.322] },
  ];
  const MAPS = [
    { name: "双陨坑", flag: .50, points: [
      [0, .706], [.085, .670], [.16, .663], [.205, .684], [.239, .659], [.253, .609], [.269, .623],
      [.306, .742], [.331, .772], [.373, .777], [.403, .757], [.435, .646], [.451, .620],
      [.481, .678], [.520, .693], [.552, .650], [.580, .611], [.604, .627], [.633, .746],
      [.666, .779], [.708, .776], [.749, .723], [.773, .646], [.798, .636],
      [.822, .680], [.851, .687], [.923, .682], [1, .705],
    ] },
    { name: "中央环形山", flag: .515, points: [
      [0, .692], [.099, .674], [.168, .672], [.242, .697], [.281, .681], [.324, .634],
      [.352, .560], [.371, .536], [.390, .567], [.419, .691], [.448, .751], [.476, .775],
      [.515, .738], [.538, .761], [.571, .776], [.604, .735], [.637, .612], [.659, .545],
      [.679, .552], [.703, .613], [.739, .658], [.782, .704], [.847, .680], [.925, .670], [1, .690],
    ] },
    { name: "月溪裂谷", flag: .447, points: [
      [0, .735], [.086, .677], [.167, .672], [.225, .697], [.276, .664], [.307, .625], [.361, .619],
      [.394, .640], [.415, .626], [.444, .655], [.463, .653], [.482, .712], [.496, .706],
      [.508, .820], [.535, .831], [.570, .819], [.591, .752], [.607, .746], [.627, .685],
      [.649, .683], [.677, .622], [.711, .602], [.747, .636], [.787, .695], [.831, .684], [.921, .675], [1, .696],
    ] },
  ];
  const DIFFICULTY = {
    relaxed: { pitchError: 6, powerError: .10 },
    standard: { pitchError: 3, powerError: .05 },
    expert: { pitchError: 1.2, powerError: .02 },
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const pick = (random, count) => Math.floor(random() * count);
  const makeStats = () => ({ shots: 0, hits: 0, damage: 0, craters: 0, earth: 0 });

  function seededRandom(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function persona(match, index) {
    return CHARACTERS[index === 1 && match.mode === "solo" ? 2 : index];
  }

  function floorAt(round, x) {
    return round.terrain[Math.round(clamp(x, 0, W))];
  }

  function makeTerrain(map, seed) {
    const random = seededRandom(seed);
    const grains = Array.from({ length: Math.ceil(W / 13) + 2 }, () => random() - .5);
    const elevations = map.points.map(([x, y]) => [x, y + (random() - .5) * (x < .18 || x > .82 ? .016 : .039)]);
    const terrain = new Float32Array(W + 1);
    let segment = 0;
    for (let x = 0; x <= W; x++) {
      const fraction = x / W;
      while (segment + 1 < elevations.length - 1 && fraction > elevations[segment + 1][0]) segment++;
      const [from, a] = elevations[segment], [to, b] = elevations[segment + 1];
      const t = (fraction - from) / (to - from);
      const curve = t * .68 + t * t * (3 - 2 * t) * .32;
      const tile = Math.floor(x / 13), offset = (x % 13) / 13;
      terrain[x] = H * (a + (b - a) * curve) + (grains[tile] * (1 - offset) + grains[tile + 1] * offset) * 3.8;
    }
    const stones = Array.from({ length: 61 }, () => {
      const x = W * (.015 + random() * .97);
      return { x, y: terrain[Math.round(x)] + 8 + random() * 105, size: 2 + random() ** 2 * 12, tilt: random() };
    });
    return { terrain, stones };
  }

  function arm(index) {
    return {
      x: W * (index ? .88 : .12), hp: 100, half: index, lift: 0, left: WALK, jumpReady: true,
      facing: index ? -1 : 1, stepping: 0, impact: 0, gun: 0, ammo: [Infinity, 2, 1],
      aim: { pitch: 34, power: 80, edited: false },
      jumpAim: { pitch: 48, power: 64, direction: index ? -1 : 1, edited: false },
      stats: makeStats(),
    };
  }

  function startRound(match, starter) {
    const { random } = match;
    const previous = match.round;
    const choices = MAPS.filter(map => map !== previous?.map);
    const map = choices[pick(random, choices.length)];
    const oldWind = previous ? Math.round(previous.wind * 10) + 50 : -1;
    const draw = pick(random, oldWind < 0 ? 101 : 100);
    const wind = (draw + (oldWind >= 0 && draw >= oldWind ? 1 : 0) - 50) / 10;
    const seed = pick(random, 4294967296);
    match.round = {
      ...makeTerrain(map, seed), seed, map, wind, number: match.history.length + 1, starter,
      players: [arm(0), arm(1)], side: starter, turn: 1, phase: "aim", age: 0, version: 0,
      shots: [], jump: null, settleAt: 0, scored: false, events: [], outcome: null,
    };
  }

  function createMatch(mode = "duo", difficulty = "standard", random = Math.random) {
    const match = {
      mode: mode === "solo" ? "solo" : "duo",
      difficulty: Object.hasOwn(DIFFICULTY, difficulty) ? difficulty : "standard", random,
      score: [0, 0], history: [], totals: [makeStats(), makeStats()], round: null, winner: null,
    };
    startRound(match, pick(random, 2));
    return match;
  }

  function nextRound(match) {
    if (match.round.phase !== "over" || match.winner !== null) return false;
    startRound(match, 1 - match.round.outcome.winner);
    return true;
  }

  function facing(round, index) {
    return Math.sign(round.players[1 - index].x - round.players[index].x) || (index ? -1 : 1);
  }

  function muzzle(match, index) {
    const round = match.round, player = round.players[index];
    const [x, y] = persona(match, index).muzzle;
    return { x: player.x + facing(round, index) * x * HEIGHT, y: floorAt(round, player.x) + y * HEIGHT + player.lift };
  }

  function velocity(pitch, power, direction, multiplier) {
    const bend = pitch * Math.PI / 180;
    const speed = (235 + power * 13.6) * multiplier;
    return { vx: direction * speed * Math.cos(bend), vy: -speed * Math.sin(bend) };
  }

  function arcPoint(arc, time, wind = 0) {
    return { x: arc.x + arc.vx * time + wind * time * time * .5, y: arc.y + arc.vy * time + GRAVITY * time * time * .5 };
  }

  function canAct(round, index) {
    return round.phase === "aim" && round.side === index;
  }

  function walk(round, index, direction, distance) {
    if (!canAct(round, index)) return 0;
    const p = round.players[index], opponent = round.players[1 - index];
    const from = p.x;
    let min = p.half ? W * .5 : LEFT, max = p.half ? RIGHT : W * .5;
    if (opponent.x > from) max = Math.max(from, Math.min(max, opponent.x - GAP));
    else min = Math.min(from, Math.max(min, opponent.x + GAP));
    const next = clamp(from + direction * Math.min(p.left, distance), min, max);
    if (floorAt(round, from) - floorAt(round, next) > 12) return 0;
    const moved = Math.abs(next - from);
    if (!moved) return 0;
    p.x = next;
    p.left = Math.max(0, p.left - moved);
    p.facing = direction;
    p.stepping = round.age + .11;
    return moved;
  }

  function jumpPlan(round, index, aim = round.players[index].jumpAim) {
    const p = round.players[index], opponent = round.players[1 - index];
    const arc = { x: p.x, y: floorAt(round, p.x) - 1, ...velocity(aim.pitch, aim.power, aim.direction, .90) };
    const feet = floorAt(round, opponent.x) + opponent.lift;
    for (let time = SHELL_STEP; time < MAX_FLIGHT; time += SHELL_STEP) {
      const { x, y } = arcPoint(arc, time);
      const ground = floorAt(round, x);
      if (x < LEFT || x > RIGHT) {
        return { arc, time, x: clamp(x, LEFT, RIGHT), y: ground, valid: false, label: "落点超出地图" };
      }
      if (Math.abs(x - opponent.x) < GAP && y > feet - HEIGHT * .82 && y - HEIGHT * .82 < feet) {
        return { arc, time, x, y: ground, valid: false, label: "前方有角色" };
      }
      if (y >= ground) {
        const valid = Math.abs(x - arc.x) > GAP * .19;
        return { arc, time, x, y: ground, valid, label: valid ? "落点" : "抬高起跳角度" };
      }
    }
    return { arc, time: MAX_FLIGHT, x: p.x, y: floorAt(round, p.x), valid: false, label: "调整落点" };
  }

  function jump(round, index, aim = round.players[index].jumpAim) {
    const p = round.players[index];
    if (!canAct(round, index) || !p.jumpReady) return false;
    const plan = jumpPlan(round, index, aim);
    if (!plan.valid) return false;
    p.jumpReady = false;
    p.stepping = 0;
    p.facing = Math.sign(plan.arc.vx);
    round.phase = "jump";
    round.jump = { plan, time: 0 };
    round.events.push({ type: "jump" });
    return true;
  }

  function initialShot(match, index, aim = match.round.players[index].aim, gun = match.round.players[index].gun, offset = 0) {
    const weapon = WEAPONS[gun];
    return {
      ...muzzle(match, index), ...velocity(aim.pitch + offset, aim.power, facing(match.round, index), weapon.speed),
      gun, age: 0, trail: [],
    };
  }

  function fire(match, index) {
    const round = match.round, p = round.players[index];
    if (!canAct(round, index) || !WEAPONS[p.gun] || p.ammo[p.gun] <= 0) return false;
    p.stepping = 0;
    p.facing = facing(round, index);
    round.shots = WEAPONS[p.gun].spread.map(offset => initialShot(match, index, p.aim, p.gun, offset));
    if (Number.isFinite(p.ammo[p.gun])) p.ammo[p.gun]--;
    p.stats.shots++;
    round.scored = false;
    round.phase = "flight";
    round.events.push({ type: "fire", gun: p.gun });
    return true;
  }

  function stepShell(shot, wind, time) {
    shot.x += (shot.vx + wind * time * .5) * time;
    shot.y += (shot.vy + GRAVITY * time * .5) * time;
    shot.vx += wind * time;
    shot.vy += GRAVITY * time;
    shot.age += time;
  }

  function contact(round, shot, shooter) {
    const ground = floorAt(round, shot.x);
    const direct = round.players.findIndex((p, i) => p.hp > 0 && (i !== shooter || shot.age >= .16) &&
      ((shot.x - p.x) / (HEIGHT * .42)) ** 2 +
      ((shot.y - floorAt(round, p.x) - p.lift + HEIGHT * .48) / (HEIGHT * .43)) ** 2 <= 1);
    if (direct !== -1) return { x: shot.x, y: shot.y, direct };
    return shot.y >= ground ? { x: shot.x, y: ground, direct: -1 } : null;
  }

  function blastDamage(round, impact, weapon, index) {
    if (impact.direct === index) return weapon.damage;
    const p = round.players[index];
    const center = floorAt(round, p.x) + p.lift - HEIGHT * .47;
    const distance = Math.max(0, Math.hypot(p.x - impact.x, center - impact.y) - HEIGHT * .35);
    return Math.round(weapon.damage * .55 * Math.max(0, 1 - distance / weapon.splash));
  }

  function explode(round, impact, gun) {
    const weapon = WEAPONS[gun], { x, y } = impact;
    const owner = round.players[round.side];
    const floors = round.players.map(p => floorAt(round, p.x));
    const hits = [];
    round.players.forEach((p, index) => {
      const loss = Math.min(p.hp, blastDamage(round, impact, weapon, index));
      if (!loss) return;
      p.hp -= loss;
      p.impact = round.age + .48;
      hits.push({
        index, loss, direct: impact.direct === index, defeated: p.hp === 0,
        x: p.x, y: floors[index] + p.lift - HEIGHT - H * .06,
      });
      if (index !== round.side) {
        if (!round.scored) owner.stats.hits++;
        round.scored = true;
        owner.stats.damage += loss;
      }
    });
    let earth = 0;
    for (let column = Math.max(0, Math.floor(x - weapon.pit)); column <= Math.min(W, Math.ceil(x + weapon.pit)); column++) {
      const radius = (column - x) / weapon.pit;
      const depth = Math.min(H * .885, y + weapon.pit * .84 * Math.sqrt(Math.max(0, 1 - radius * radius)));
      if (depth > round.terrain[column]) {
        earth += depth - round.terrain[column];
        round.terrain[column] = depth;
      }
    }
    if (earth > 0) {
      round.version++;
      owner.stats.earth += earth;
      if (earth > 50) owner.stats.craters++;
      round.players.forEach((p, index) => { if (p.hp) p.lift += floors[index] - floorAt(round, p.x); });
    }
    round.events.push({ type: "impact", x, y, gun, hits });
  }

  function settle(match) {
    const round = match.round, [left, right] = round.players;
    if (left.hp && right.hp) {
      round.side = 1 - round.side;
      round.turn++;
      round.phase = "aim";
      const p = round.players[round.side];
      p.left = WALK;
      p.jumpReady = true;
      p.aim.edited = false;
      return;
    }
    const together = !left.hp && !right.hp;
    const winner = together ? 1 - round.side : left.hp ? 0 : 1;
    round.outcome = { winner, together, shooter: round.side };
    round.phase = "over";
    match.history.push({ map: round.map.name, wind: round.wind, ...round.outcome });
    match.score[winner]++;
    if (match.score[winner] === 2) match.winner = winner;
    match.totals.forEach((total, index) => {
      for (const key of Object.keys(total)) total[key] += round.players[index].stats[key];
    });
    round.events.push({ type: "round", winner });
  }

  function advance(match, dt) {
    const round = match.round;
    if (round.phase === "over") return;
    round.age += dt;
    if (round.phase === "flight" || round.phase === "settle") {
      round.players.forEach(p => { p.lift = Math.min(0, p.lift + 560 * dt); });
    }
    if (round.phase === "jump") {
      const { plan } = round.jump, p = round.players[round.side];
      round.jump.time += dt;
      if (round.jump.time < plan.time) {
        const point = arcPoint(plan.arc, round.jump.time);
        p.x = point.x;
        p.lift = Math.min(0, point.y - floorAt(round, p.x));
      } else {
        p.x = plan.x;
        p.half = Number(p.x >= W * .5);
        p.lift = 0;
        p.impact = round.age + .17;
        round.jump = null;
        round.phase = "aim";
        round.events.push({ type: "land", x: p.x, y: floorAt(round, p.x) });
      }
    } else if (round.phase === "flight") {
      for (let elapsed = 0; elapsed < dt && round.shots.length; elapsed += SHELL_STEP) {
        const step = Math.min(SHELL_STEP, dt - elapsed);
        round.shots = round.shots.filter(shot => {
          stepShell(shot, round.wind * WIND_SCALE, step);
          if (shot.x < 0 || shot.x > W || shot.age > MAX_FLIGHT) return false;
          const impact = contact(round, shot, round.side);
          if (impact) { explode(round, impact, shot.gun); return false; }
          if (shot.trail.length === 14) shot.trail.shift();
          shot.trail.push([shot.x, shot.y]);
          return true;
        });
      }
      if (!round.shots.length) {
        round.phase = "settle";
        round.settleAt = round.age + .63;
      }
    } else if (round.phase === "settle" && round.age >= round.settleAt) {
      settle(match);
    }
  }

  function collectEvents(round) {
    return round.events.splice(0);
  }

  function cpuMovement(match) {
    const round = match.round, index = round.side;
    const p = round.players[index], opponent = round.players[1 - index];
    const toward = facing(round, index), gap = Math.abs(opponent.x - p.x);
    const rise = floorAt(round, p.x) - floorAt(round, p.x + toward * W * .085);
    const retreats = gap < W * .16;
    const direction = retreats ? -toward : toward;
    const leapChance = match.difficulty === "expert" ? .38 : match.difficulty === "standard" ? .28 : .18;
    if (p.jumpReady && (rise > HEIGHT * .34 || (gap > W * .44 && match.random() < leapChance))) {
      const choices = [
        { pitch: 48, power: 49, direction },
        { pitch: 56, power: 58, direction },
        { pitch: 40, power: 40, direction },
      ];
      const viable = choices.find(aim => {
        const plan = jumpPlan(round, index, aim);
        return plan.valid && Math.abs(plan.x - p.x) > W * .09 && Math.abs(plan.x - opponent.x) > W * .11;
      });
      if (viable) return { jump: viable };
    }
    const fraction = retreats ? .055 : .022 + match.random() * .040;
    return { direction, distance: Math.min(p.left, W * fraction) };
  }

  function predictImpact(round, shot, shooter, step) {
    const wind = round.wind * WIND_SCALE;
    while (shot.age < MAX_FLIGHT) {
      stepShell(shot, wind, step);
      if (shot.x < 0 || shot.x > W) break;
      const impact = contact(round, shot, shooter);
      if (impact) return impact;
    }
    return null;
  }

  function cpuShot(match) {
    const round = match.round, index = round.side, opponentIndex = 1 - index;
    const p = round.players[index], opponent = round.players[opponentIndex];
    const opponentY = floorAt(round, opponent.x) - HEIGHT * .48;
    const available = WEAPONS.map((_, gun) => gun).filter(gun => p.ammo[gun] > 0);
    let best = { pitch: 42, power: 68, gun: 0, score: -Infinity };

    function consider(pitch, power, gun, step) {
      const weapon = WEAPONS[gun];
      let damage = 0, self = 0, distance = W;
      for (const offset of weapon.spread) {
        const impact = predictImpact(round, initialShot(match, index, { pitch, power }, gun, offset), index, step);
        if (!impact) continue;
        damage += blastDamage(round, impact, weapon, opponentIndex);
        self += blastDamage(round, impact, weapon, index);
        distance = Math.min(distance, Math.hypot(impact.x - opponent.x, impact.y - opponentY));
      }
      if (self >= p.hp) return;
      const wins = damage >= opponent.hp ? 18 : 0;
      const ammoCost = gun === 2 ? 11 : gun === 1 ? 6 : 0;
      const score = Math.min(opponent.hp, damage) + wins - self * 1.1 - ammoCost - distance * .009 - Math.abs(pitch - 43) * .02;
      if (score > best.score) best = { pitch, power, gun, score };
    }

    for (const gun of available) {
      for (const pitch of [12, 19, 27, 34, 41, 48, 56, 64, 73, 81]) {
        for (let power = MIN_POWER; power <= 100; power += 4) consider(pitch, power, gun, .016);
        consider(pitch, 100, gun, .016);
      }
    }
    const start = best;
    for (let pitch = Math.max(MIN_PITCH, start.pitch - 3); pitch <= Math.min(MAX_PITCH, start.pitch + 3); pitch++) {
      for (let power = Math.max(MIN_POWER, start.power - 3); power <= Math.min(100, start.power + 3); power++) {
        consider(pitch, power, start.gun, SHELL_STEP);
      }
    }
    const { pitchError, powerError } = DIFFICULTY[match.difficulty];
    const vary = () => match.random() * 2 - 1;
    return {
      gun: best.gun,
      pitch: clamp(best.pitch + vary() * pitchError, MIN_PITCH, MAX_PITCH),
      power: clamp(best.power * (1 + vary() * powerError), MIN_POWER, 100),
    };
  }

  const engine = {
    W, H, HEIGHT, WALK, LEFT, RIGHT, WIND_SCALE, MIN_PITCH, MAX_PITCH, MIN_POWER, WEAPONS, DIFFICULTY,
    clamp, seededRandom, persona, floorAt, createMatch, nextRound, facing, muzzle, canAct, walk,
    arcPoint, initialShot, jumpPlan, jump, fire, advance, collectEvents, cpuMovement, cpuShot,
  };
  if (typeof module === "object" && module.exports) module.exports = engine;
  else root.Kengwang = engine;
})(globalThis);

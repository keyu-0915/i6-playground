(function (PP) {
  "use strict";

  const WIDTH = 1000;
  const HEIGHT = 500;
  const RADIUS = 14.5;
  const DIAMETER = RADIUS * 2;
  const STEP = 1 / 220;
  const MIN_POWER = .06;
  const MAX_SPEED = 1530;
  const RAIL_BOUNCE = .83;
  const RAIL_SLIDE = .975;
  const pockets = [
    { x: 0, y: 0 }, { x: WIDTH / 2, y: 0 }, { x: WIDTH, y: 0 },
    { x: 0, y: HEIGHT }, { x: WIDTH / 2, y: HEIGHT }, { x: WIDTH, y: HEIGHT },
  ];

  const groupOf = number => number < 8 ? "solid" : "stripe";
  const colored = number => number !== 0 && number !== 8;
  const pocketRadius = pocket => pocket.x === WIDTH / 2 ? 25 : 29;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
  const point = (x, y) => ({ x, y });
  const ballAt = (number, x, y) => ({ number, x, y, vx: 0, vy: 0, english: 0, roll: 0, heading: 0, gone: false });

  function shuffle(values, random) {
    const order = values.slice();
    for (let end = order.length - 1; end > 0; end--) {
      const index = Math.floor(random() * (end + 1));
      [order[end], order[index]] = [order[index], order[end]];
    }
    return order;
  }

  function eightBallRack(random) {
    const balls = [ballAt(0, 223, HEIGHT / 2)];
    const solids = shuffle([1, 2, 3, 4, 5, 6, 7], random);
    const stripes = shuffle([9, 10, 11, 12, 13, 14, 15], random);
    const order = shuffle([...solids.slice(1), ...stripes.slice(1)], random);
    order.splice(4, 0, 8);
    order.splice(10, 0, solids[0]);
    order.push(stripes[0]);
    const spacing = DIAMETER + .7;
    for (let column = 0; column < 5; column++) {
      for (let row = 0; row <= column; row++) {
        const index = column * (column + 1) / 2 + row;
        balls.push(ballAt(order[index], 684 + column * spacing * Math.sqrt(3) / 2,
          HEIGHT / 2 + (row - column / 2) * spacing));
      }
    }
    return balls;
  }

  function inside(position, margin = RADIUS) {
    return position.x >= margin && position.x <= WIDTH - margin &&
      position.y >= margin && position.y <= HEIGHT - margin;
  }

  function freeSpot(balls, position) {
    return inside(position) &&
      !pockets.some(pocket => distance(position, pocket) < pocketRadius(pocket) + 8) &&
      !balls.some(ball => !ball.gone && distance(ball, position) < DIAMETER + 1);
  }

  function openSpot(balls, preferred) {
    if (freeSpot(balls, preferred)) return preferred;
    for (let ring = 1; ring <= 8; ring++) {
      for (let spoke = 0; spoke < 12; spoke++) {
        const angle = spoke * Math.PI / 6;
        const position = point(preferred.x + Math.cos(angle) * ring * 32, preferred.y + Math.sin(angle) * ring * 32);
        if (freeSpot(balls, position)) return position;
      }
    }
    // A full rack cannot cover all the spots on this grid.
    for (let y = 52; y < HEIGHT - 52; y += 46) {
      for (let x = 52; x < WIDTH - 52; x += 46) {
        const position = point(x, y);
        if (freeSpot(balls, position)) return position;
      }
    }
    return null;
  }

  function velocity(ball, angle, power, spin) {
    const strength = PP.clamp(power, MIN_POWER, 1);
    const speed = MAX_SPEED * (.26 * strength + .74 * strength ** 1.22);
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.english = speed * (spin > 0 ? .41 : .32) * PP.clamp(spin, -1, 1);
  }

  function collide(a, b, shot, emit) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) >= DIAMETER || Math.abs(dy) >= DIAMETER) return;
    const separation = Math.hypot(dx, dy);
    if (separation >= DIAMETER) return;
    const nx = separation ? dx / separation : 1;
    const ny = separation ? dy / separation : 0;
    const overlap = (DIAMETER - separation) / 2;
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (approach <= 0) return;
    const cue = a.number === 0 ? a : b.number === 0 ? b : null;
    let carryX = 0;
    let carryY = 0;
    if (cue && shot.first === null) {
      shot.first = a.number || b.number;
      const speed = Math.hypot(cue.vx, cue.vy) || 1;
      const carry = cue.english * PP.clamp(approach / speed, .23, 1);
      carryX = carry * cue.vx / speed;
      carryY = carry * cue.vy / speed;
      cue.english = 0;
    }
    const impulse = approach * .97;
    a.vx -= impulse * nx;
    a.vy -= impulse * ny;
    b.vx += impulse * nx;
    b.vy += impulse * ny;
    if (cue) {
      cue.vx += carryX;
      cue.vy += carryY;
    }
    if (emit && approach > 27) {
      emit({ kind: "ball", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: approach });
    }
  }

  function step(balls, shot, emit) {
    for (const ball of balls) {
      if (ball.gone) continue;
      if (!ball.vx && !ball.vy) continue;
      const travel = Math.hypot(ball.vx, ball.vy) * STEP;
      ball.roll = ((ball.roll || 0) + travel / RADIUS) % (2 * Math.PI);
      if (travel > STEP * 18) ball.heading = Math.atan2(ball.vy, ball.vx);
      ball.x += ball.vx * STEP;
      ball.y += ball.vy * STEP;
      const pocket = pockets.find(hole => distance(ball, hole) < pocketRadius(hole));
      if (pocket) {
        const strength = Math.hypot(ball.vx, ball.vy);
        ball.gone = true;
        ball.vx = ball.vy = ball.english = 0;
        shot.pocketed.push(ball.number);
        if (emit) emit({ kind: "pocket", x: pocket.x, y: pocket.y, strength, ball: { ...ball } });
        continue;
      }
      let impact = 0;
      if (ball.x < RADIUS || ball.x > WIDTH - RADIUS) {
        const outward = ball.x < RADIUS ? ball.vx < 0 : ball.vx > 0;
        ball.x = PP.clamp(ball.x, RADIUS, WIDTH - RADIUS);
        if (outward) {
          impact = Math.abs(ball.vx);
          ball.vx *= -RAIL_BOUNCE;
          ball.vy *= RAIL_SLIDE;
        }
      }
      if (ball.y < RADIUS || ball.y > HEIGHT - RADIUS) {
        const outward = ball.y < RADIUS ? ball.vy < 0 : ball.vy > 0;
        ball.y = PP.clamp(ball.y, RADIUS, HEIGHT - RADIUS);
        if (outward) {
          impact = Math.max(impact, Math.abs(ball.vy));
          ball.vy *= -RAIL_BOUNCE;
          ball.vx *= RAIL_SLIDE;
        }
      }
      if (impact) {
        if (shot.first !== null && !shot.rails.includes(ball.number)) shot.rails.push(ball.number);
        if (emit && impact > 24) emit({ kind: "rail", x: ball.x, y: ball.y, strength: impact });
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      const factor = speed > 6 ? Math.max(0, 1 - (.37 + 72 / speed) * STEP) : 0;
      ball.vx *= factor;
      ball.vy *= factor;
      ball.english *= 1 - .97 * STEP;
    }

    for (let i = 0; i < balls.length; i++) {
      if (balls[i].gone) continue;
      for (let j = i + 1; j < balls.length; j++) {
        if (!balls[j].gone) collide(balls[i], balls[j], shot, emit);
      }
    }
    return balls.some(ball => !ball.gone && (ball.vx !== 0 || ball.vy !== 0));
  }

  function shotRecord(opening, legal) {
    return { opening, legal, first: null, pocketed: [], rails: [] };
  }

  function trial(balls, move) {
    const result = balls.map(ball => ({ ...ball }));
    const shot = shotRecord(false, []);
    velocity(result[0], move.angle, move.power, move.spin || 0);
    for (let tick = 0; tick < 1700; tick++) {
      if (!step(result, shot)) break;
    }
    return { balls: result, shot };
  }

  function cutTemplate(random) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const pocket = pockets[Math.floor(random() * pockets.length)];
      const heading = angleTo(pocket, point(WIDTH / 2, HEIGHT / 2)) + (random() - .5) * .64;
      const reach = 127 + random() * 124;
      const object = point(pocket.x + Math.cos(heading) * reach, pocket.y + Math.sin(heading) * reach);
      const ghost = point(object.x + Math.cos(heading) * DIAMETER, object.y + Math.sin(heading) * DIAMETER);
      const cut = (random() < .5 ? -1 : 1) * (.25 + random() * .48);
      const approach = 127 + random() * 85;
      const white = point(ghost.x + Math.cos(heading + cut) * approach, ghost.y + Math.sin(heading + cut) * approach);
      if (!inside(white, 42) || !inside(object, 37)) continue;
      const balls = [ballAt(0, white.x, white.y), ballAt(1 + Math.floor(random() * 7), object.x, object.y)];
      const move = { angle: angleTo(white, ghost), power: .53 + random() * .17 };
      const check = trial(balls, move);
      if (check.balls[1].gone && !check.balls[0].gone) return { balls, moves: [move], rest: check.balls[0], pocket };
    }
    return null;
  }

  function bankTemplate(random) {
    for (let attempt = 0; attempt < 36; attempt++) {
      const pocket = pockets[Math.floor(random() * pockets.length)];
      const cushion = pocket.y === 0 ? HEIGHT - RADIUS : RADIUS;
      const object = point(195 + random() * 610, 162 + random() * 176);
      const reflection = reflectedPocket(pocket, "y", cushion);
      const direction = angleTo(object, reflection);
      const railX = object.x + (cushion - object.y) / Math.tan(direction);
      if (railX < 58 || railX > WIDTH - 58 || Math.abs(railX - WIDTH / 2) < 52) continue;
      const ghost = point(object.x - Math.cos(direction) * DIAMETER, object.y - Math.sin(direction) * DIAMETER);
      const approach = direction + (random() - .5) * .52;
      const distance = 95 + random() * 56;
      const white = point(ghost.x - Math.cos(approach) * distance, ghost.y - Math.sin(approach) * distance);
      if (!inside(white, 38)) continue;
      const balls = [ballAt(0, white.x, white.y), ballAt(4, object.x, object.y)];
      for (const power of [.87, .97]) {
        const move = { angle: angleTo(white, ghost), power };
        const check = trial(balls, move);
        if (check.balls[1].gone && !check.balls[0].gone && check.shot.rails.includes(4)) {
          return { balls, moves: [move] };
        }
      }
    }
    return null;
  }

  function doubleTemplate(random) {
    for (let attempt = 0; attempt < 18; attempt++) {
      const cut = cutTemplate(random);
      if (!cut) continue;
      const pocket = pockets[Math.floor(random() * pockets.length)];
      if (pocket === cut.pocket) continue;
      const share = .36 + random() * .38;
      const object = ballAt(9, cut.rest.x + (pocket.x - cut.rest.x) * share, cut.rest.y + (pocket.y - cut.rest.y) * share);
      if (!inside(object, 34) || !freeSpot(cut.balls, object)) continue;
      const balls = [...cut.balls, object];
      const first = trial(balls, cut.moves[0]);
      if (first.balls[0].gone || !first.balls[1].gone || first.balls[2].gone) continue;
      const destination = first.balls[2];
      const length = distance(destination, pocket);
      const ghost = point(destination.x + (destination.x - pocket.x) * DIAMETER / length,
        destination.y + (destination.y - pocket.y) * DIAMETER / length);
      if (!inside(ghost) || distance(first.balls[0], ghost) < RADIUS) continue;
      for (const power of [.52, .68, .85]) {
        const move = { angle: angleTo(first.balls[0], ghost), power };
        const second = trial(first.balls, move);
        if (!second.balls[0].gone && second.balls[2].gone) return { balls, moves: [...cut.moves, move] };
      }
    }
    return null;
  }

  function practiceLayout(random = Math.random, challenge = "cut") {
    const layout = challenge === "bank" ? bankTemplate(random) :
      challenge === "double" ? doubleTemplate(random) : cutTemplate(random);
    if (layout) return { balls: layout.balls, moves: layout.moves, challenge };
    // The fixed fallback also provides a direct, legal cut if random geometry runs out of room.
    return { balls: [ballAt(0, 464, 350), ballAt(3, 500, 190)],
      moves: [{ angle: Math.atan2(-131, 36), power: .66 }], challenge: "cut" };
  }

  function create(mode, random = Math.random, challenge = "cut") {
    const practice = mode === "practice" ? practiceLayout(random, challenge) : null;
    const balls = practice ? practice.balls : eightBallRack(random);
    return {
      mode,
      challenge: practice?.challenge ?? null,
      openingHint: practice?.moves[0] ?? null,
      balls,
      player: 0,
      phase: "aim",
      groups: [null, null],
      aim: mode === "practice" ? angleTo(balls[0], balls[1]) : 0,
      count: 0,
      shot: null,
      winner: null,
      foul: null,
      result: "opening",
    };
  }

  function targets(game) {
    const group = game.groups[game.player];
    const playable = game.balls.filter(ball => !ball.gone && colored(ball.number) && (!group || groupOf(ball.number) === group));
    if (playable.length || game.mode === "practice") return playable;
    return game.balls.filter(ball => !ball.gone && ball.number === 8);
  }

  function aimAtTarget(game) {
    const target = targets(game)[0];
    if (target) game.aim = angleTo(game.balls[0], target);
  }

  function placeCue(game, position) {
    if (game.phase !== "placing" || !freeSpot(game.balls, position)) return false;
    Object.assign(game.balls[0], { ...position, vx: 0, vy: 0, english: 0, gone: false });
    game.phase = "aim";
    game.result = "aim";
    aimAtTarget(game);
    return true;
  }

  function shoot(game, power, spin = 0) {
    if (game.phase !== "aim" || !Number.isFinite(power) || power < MIN_POWER) return false;
    game.shot = shotRecord(game.count === 0 && game.mode !== "practice", targets(game).map(ball => ball.number));
    game.count++;
    game.phase = "rolling";
    game.foul = null;
    velocity(game.balls[0], game.aim, power, spin);
    return true;
  }

  function settle(game) {
    const { shot, balls } = game;
    const cue = balls[0];
    game.foul = cue.gone ? "scratch" : shot.first === null ? "miss" : !shot.legal.includes(shot.first) ? "wrong" :
      !shot.opening && game.mode !== "practice" && !shot.rails.length && !shot.pocketed.length ? "no-rail" : null;
    if (game.mode === "practice") {
      const cleared = balls.slice(1).every(ball => ball.gone);
      const banked = game.challenge !== "bank" || shot.rails.includes(balls[1].number);
      if (cleared || game.count >= 2 || (game.foul && shot.pocketed.some(colored))) {
        game.phase = "over";
        game.result = cleared && !game.foul ? banked ? "solved" : "missed-bank" : "missed";
      } else {
        game.phase = game.foul ? "placing" : "aim";
        game.result = "last";
        if (game.foul) cue.gone = true;
        else aimAtTarget(game);
      }
      return;
    }

    const black = balls.find(ball => ball.number === 8);
    if (black.gone) {
      if (!shot.opening) {
        const legal = !game.foul && shot.legal.includes(8);
        game.winner = legal ? game.player : 1 - game.player;
        game.result = legal ? "black" : "early-black";
        game.phase = "over";
        return;
      }
      Object.assign(black, openSpot(balls, point(WIDTH * .75, HEIGHT / 2)), { vx: 0, vy: 0, gone: false });
    }

    const potted = shot.pocketed.filter(colored);
    if (!shot.opening && !game.foul && !game.groups[game.player] && potted.length) {
      const group = groupOf(potted[0]);
      game.groups[game.player] = group;
      game.groups[1 - game.player] = group === "solid" ? "stripe" : "solid";
    }
    const group = game.groups[game.player];
    const stays = !game.foul && potted.some(number => !group || groupOf(number) === group);
    if (!stays) game.player = 1 - game.player;
    game.phase = game.foul ? "placing" : "aim";
    game.result = stays ? "potted" : shot.opening && shot.pocketed.includes(8) ? "spotted" : "switch";
    if (game.foul) cue.gone = true;
    else aimAtTarget(game);
  }

  function tick(game, emit) {
    if (game.phase !== "rolling") return;
    if (!step(game.balls, game.shot, emit)) settle(game);
  }

  function traceRay(balls, start, dx, dy, ignored) {
    const railX = dx ? ((dx > 0 ? WIDTH - RADIUS : RADIUS) - start.x) / dx : Infinity;
    const railY = dy ? ((dy > 0 ? HEIGHT - RADIUS : RADIUS) - start.y) / dy : Infinity;
    let reach = Math.max(0, Math.min(railX, railY));
    let hit = null;
    let sink = null;
    for (const pocket of pockets) {
      const x = pocket.x - start.x;
      const y = pocket.y - start.y;
      const along = x * dx + y * dy;
      const cross = x * dy - y * dx;
      const enters = pocketRadius(pocket) ** 2 - cross ** 2;
      if (along <= 0 || enters < 0) continue;
      const at = Math.max(0, along - Math.sqrt(enters));
      if (at < reach) {
        reach = at;
        sink = pocket;
      }
    }
    for (const ball of balls) {
      if (ball.gone || ignored.includes(ball)) continue;
      const x = ball.x - start.x;
      const y = ball.y - start.y;
      const along = x * dx + y * dy;
      const lateral = x * dy - y * dx;
      const intersects = DIAMETER ** 2 - lateral ** 2;
      if (along <= 0 || intersects < 0) continue;
      const contact = Math.max(0, along - Math.sqrt(intersects));
      if (contact < reach) {
        reach = contact;
        hit = ball;
        sink = null;
      }
    }
    return { start, end: point(start.x + dx * reach, start.y + dy * reach),
      hit, sink, rail: hit || sink ? null : railX < railY ? "x" : "y" };
  }

  function rebound(balls, ray, dx, dy, ignored) {
    const vx = dx * (ray.rail === "x" ? -RAIL_BOUNCE : RAIL_SLIDE);
    const vy = dy * (ray.rail === "y" ? -RAIL_BOUNCE : RAIL_SLIDE);
    const speed = Math.hypot(vx, vy);
    const bounce = point(ray.end.x + vx * .03, ray.end.y + vy * .03);
    return traceRay(balls, bounce, vx / speed, vy / speed, ignored);
  }

  function aimGuide(game) {
    const cue = game.balls[0];
    const dx = Math.cos(game.aim);
    const dy = Math.sin(game.aim);
    const first = traceRay(game.balls, cue, dx, dy, [cue]);
    const cuePath = [first];
    if (first.rail) cuePath.push(rebound(game.balls, first, dx, dy, [cue]));
    const last = cuePath.at(-1);
    const objectPath = [];
    if (last.hit) {
      const x = (last.hit.x - last.end.x) / DIAMETER;
      const y = (last.hit.y - last.end.y) / DIAMETER;
      const ignored = [cue, last.hit];
      const route = traceRay(game.balls, last.hit, x, y, ignored);
      objectPath.push(route);
      // Draw a bank for the target ball only if the cue itself has not already banked.
      if (route.rail && cuePath.length === 1) objectPath.push(rebound(game.balls, route, x, y, ignored));
    }
    return { cuePath, objectPath, legal: !last.hit || targets(game).includes(last.hit) };
  }

  function clearLine(balls, start, end, excluded) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const squared = dx * dx + dy * dy || 1;
    return !balls.some(ball => {
      if (ball.gone || excluded.includes(ball)) return false;
      const along = PP.clamp(((ball.x - start.x) * dx + (ball.y - start.y) * dy) / squared, 0, 1);
      return Math.hypot(ball.x - start.x - dx * along, ball.y - start.y - dy * along) < DIAMETER + 2;
    });
  }

  function reflectedPocket(pocket, axis, cushion) {
    return { ...pocket, [axis]: cushion + (cushion - pocket[axis]) * RAIL_SLIDE / RAIL_BOUNCE };
  }

  function hint(game) {
    if (game.mode !== "practice" || game.phase !== "aim") return null;
    if (game.count === 0) return game.openingHint;
    const cue = game.balls[0];
    const bank = game.challenge === "bank";
    const layouts = bank ? [
      ["x", RADIUS], ["x", WIDTH - RADIUS], ["y", RADIUS], ["y", HEIGHT - RADIUS],
    ] : [null];
    for (const ball of targets(game)) {
      for (const pocket of pockets) {
        for (const rail of layouts) {
          const destination = rail ? reflectedPocket(pocket, ...rail) : pocket;
          const heading = angleTo(ball, destination);
          const dx = Math.cos(heading);
          const dy = Math.sin(heading);
          const ghost = point(ball.x - dx * DIAMETER, ball.y - dy * DIAMETER);
          if (!inside(ghost) || (ghost.x - cue.x) * dx + (ghost.y - cue.y) * dy <= 0 ||
              !clearLine(game.balls, cue, ghost, [cue, ball])) continue;
          for (const power of bank ? [.75, .87, .97] : [.42, .56, .72, .9]) {
            const move = { angle: angleTo(cue, ghost), power };
            const result = trial(game.balls, move);
            if (!result.balls[0].gone && result.balls.slice(1).every(other => other.gone) &&
                (!bank || result.shot.rails.includes(ball.number))) return move;
          }
        }
      }
    }
    return null;
  }

  function computerMove(game, level = "normal", random = Math.random) {
    const cue = game.balls[0];
    const legal = targets(game);
    const candidates = [];
    let direct = null;
    let nearest = null;
    for (const ball of legal) {
      const proximity = distance(cue, ball);
      if (!nearest || proximity < nearest.cost) nearest = { ball, cost: proximity };
      if (clearLine(game.balls, cue, ball, [cue, ball]) && (!direct || proximity < direct.cost)) {
        direct = { ball, cost: proximity };
      }
      for (const pocket of pockets) {
        const travel = distance(ball, pocket);
        const dx = (pocket.x - ball.x) / travel;
        const dy = (pocket.y - ball.y) / travel;
        const ghost = point(ball.x - dx * DIAMETER, ball.y - dy * DIAMETER);
        if (!inside(ghost)) continue;
        const approach = distance(ghost, cue);
        const alignment = ((ghost.x - cue.x) * dx + (ghost.y - cue.y) * dy) / approach;
        if (alignment < .46 || approach < RADIUS || !clearLine(game.balls, cue, ghost, [cue, ball]) ||
            !clearLine(game.balls, ball, pocket, [cue, ball])) continue;
        const cost = travel + approach + (1 - alignment) * 178;
        candidates.push({ angle: angleTo(cue, ghost), cost, power: PP.clamp(.32 + cost / 1640, .4, .94) });
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const goal = direct?.ball || nearest?.ball || point(WIDTH / 2, HEIGHT / 2);
    const angle = angleTo(cue, goal);
    const easy = level === "easy";
    const hard = level === "hard";
    const noise = easy ? .085 : hard ? .013 : .036;
    const shots = candidates.slice(0, easy ? 2 : hard ? 6 : 4);
    shots.push({ angle, power: .69, cost: 1450 });
    if (!easy) {
      shots.push({ angle: angle - .018, power: .78, cost: 1520 });
      shots.push({ angle: angle + .018, power: .78, cost: 1520 });
    }
    const allowed = new Set(legal.map(ball => ball.number));
    let best = null;
    for (const move of shots) {
      const { shot } = trial(game.balls, move);
      const foul = !allowed.has(shot.first) || shot.pocketed.includes(0) ||
        (!shot.rails.length && !shot.pocketed.length);
      const earlyBlack = shot.pocketed.includes(8) && (!allowed.has(8) || foul);
      const pots = shot.pocketed.filter(number => allowed.has(number)).length;
      const score = (earlyBlack ? -600 : foul ? -170 : pots * 185 + 10) - move.cost * .021;
      if (!best || score > best.score) best = { ...move, score };
    }
    return { angle: best.angle + (random() - .5) * noise,
      power: PP.clamp(best.power + (random() - .5) * noise * 1.2, MIN_POWER, 1) };
  }

  PP.pool = {
    WIDTH, HEIGHT, RADIUS, STEP, MIN_POWER, pockets, groupOf, colored, pocketRadius,
    create, practiceLayout, freeSpot, openSpot, placeCue, shoot, tick, aimGuide, hint, computerMove,
  };
})(window.PP);

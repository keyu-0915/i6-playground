(function (PP) {
  "use strict";

  const WIDTH = 1000;
  const HEIGHT = 500;
  const RADIUS = 15;
  const DIAMETER = RADIUS * 2;
  const STEP = 1 / 200;
  const MIN_POWER = .075;
  const MAX_SPEED = 1380;
  const pockets = [
    { x: 0, y: 0 }, { x: WIDTH / 2, y: 0 }, { x: WIDTH, y: 0 },
    { x: 0, y: HEIGHT }, { x: WIDTH / 2, y: HEIGHT }, { x: WIDTH, y: HEIGHT },
  ];

  const groupOf = number => number < 8 ? "solid" : "stripe";
  const colored = number => number !== 0 && number !== 8;
  const pocketRadius = pocket => pocket.x === WIDTH / 2 ? 28 : 31;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
  const point = (x, y) => ({ x, y });
  const ballAt = (number, x, y) => ({ number, x, y, vx: 0, vy: 0, gone: false });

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

  function velocity(ball, angle, power) {
    const speed = MAX_SPEED * PP.clamp(power, MIN_POWER, 1);
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
  }

  function collide(a, b, shot) {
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
    const impulse = approach * .975;
    a.vx -= impulse * nx;
    a.vy -= impulse * ny;
    b.vx += impulse * nx;
    b.vy += impulse * ny;
    if (shot.first === null && (a.number === 0 || b.number === 0)) {
      shot.first = a.number || b.number;
    }
  }

  function step(balls, shot, onPocket) {
    for (const ball of balls) {
      if (ball.gone) continue;
      ball.x += ball.vx * STEP;
      ball.y += ball.vy * STEP;
      const pocket = pockets.find(hole => distance(ball, hole) < pocketRadius(hole));
      if (pocket) {
        ball.gone = true;
        ball.vx = ball.vy = 0;
        shot.pocketed.push(ball.number);
        if (onPocket) onPocket(pocket, ball);
        continue;
      }
      if (ball.x < RADIUS || ball.x > WIDTH - RADIUS) {
        const outward = ball.x < RADIUS ? ball.vx < 0 : ball.vx > 0;
        ball.x = PP.clamp(ball.x, RADIUS, WIDTH - RADIUS);
        if (outward) ball.vx *= -.82;
      }
      if (ball.y < RADIUS || ball.y > HEIGHT - RADIUS) {
        const outward = ball.y < RADIUS ? ball.vy < 0 : ball.vy > 0;
        ball.y = PP.clamp(ball.y, RADIUS, HEIGHT - RADIUS);
        if (outward) ball.vy *= -.82;
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      const factor = speed > 7 ? Math.max(0, 1 - (.48 + 87 / speed) * STEP) : 0;
      ball.vx *= factor;
      ball.vy *= factor;
    }

    for (let i = 0; i < balls.length; i++) {
      if (balls[i].gone) continue;
      for (let j = i + 1; j < balls.length; j++) {
        if (!balls[j].gone) collide(balls[i], balls[j], shot);
      }
    }
    return balls.some(ball => !ball.gone && (ball.vx !== 0 || ball.vy !== 0));
  }

  function practiceLayout(random = Math.random) {
    for (let attempt = 0; attempt < 28; attempt++) {
      const pocket = pockets[Math.floor(random() * pockets.length)];
      const heading = angleTo(pocket, point(WIDTH / 2, HEIGHT / 2)) + (random() - .5) * .64;
      const reach = 127 + random() * 124;
      const object = point(pocket.x + Math.cos(heading) * reach, pocket.y + Math.sin(heading) * reach);
      const ghost = point(object.x + Math.cos(heading) * DIAMETER, object.y + Math.sin(heading) * DIAMETER);
      const cut = (random() < .5 ? -1 : 1) * (.18 + random() * .41);
      const approach = 127 + random() * 85;
      const white = point(ghost.x + Math.cos(heading + cut) * approach, ghost.y + Math.sin(heading + cut) * approach);
      if (!inside(white, 42) || !inside(object, 37)) continue;
      const balls = [ballAt(0, white.x, white.y), ballAt(1 + Math.floor(random() * 7), object.x, object.y)];
      const solution = { angle: angleTo(white, ghost), power: .62 + random() * .11 };
      // Validate the shot with the same collisions and cushion geometry as play.
      const trial = balls.map(ball => ({ ...ball }));
      const shot = { first: null, pocketed: [] };
      velocity(trial[0], solution.angle, solution.power);
      for (let tick = 0; tick < 1600; tick++) {
        if (!step(trial, shot)) break;
      }
      if (trial[1].gone && !trial[0].gone) return { balls, solution };
    }
    return { balls: [ballAt(0, WIDTH / 2, 418), ballAt(3, WIDTH / 2, 212)], solution: { angle: -Math.PI / 2, power: .68 } };
  }

  function create(mode, random = Math.random) {
    const balls = mode === "practice" ? practiceLayout(random).balls : eightBallRack(random);
    return {
      mode,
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
    Object.assign(game.balls[0], { ...position, vx: 0, vy: 0, gone: false });
    game.phase = "aim";
    game.result = "aim";
    aimAtTarget(game);
    return true;
  }

  function shoot(game, power) {
    if (game.phase !== "aim" || !Number.isFinite(power) || power < MIN_POWER) return false;
    game.shot = {
      opening: game.count === 0 && game.mode !== "practice",
      legal: targets(game).map(ball => ball.number),
      first: null,
      pocketed: [],
    };
    game.count++;
    game.phase = "rolling";
    game.foul = null;
    velocity(game.balls[0], game.aim, power);
    return true;
  }

  function settle(game) {
    const { shot, balls } = game;
    const cue = balls[0];
    game.foul = cue.gone ? "scratch" : shot.first === null ? "miss" : !shot.legal.includes(shot.first) ? "wrong" : null;
    if (game.mode === "practice") {
      if (balls[1].gone || game.count >= 2) {
        game.phase = "over";
        game.result = balls[1].gone && !game.foul ? "solved" : "missed";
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

  function tick(game, onPocket) {
    if (game.phase !== "rolling") return;
    if (!step(game.balls, game.shot, onPocket)) settle(game);
  }

  function firstContact(game) {
    const cue = game.balls[0];
    const dx = Math.cos(game.aim);
    const dy = Math.sin(game.aim);
    const railX = dx ? ((dx > 0 ? WIDTH - RADIUS : RADIUS) - cue.x) / dx : Infinity;
    const railY = dy ? ((dy > 0 ? HEIGHT - RADIUS : RADIUS) - cue.y) / dy : Infinity;
    let reach = Math.max(0, Math.min(railX, railY));
    let hit = null;
    for (const ball of game.balls) {
      if (ball.gone || ball === cue) continue;
      const x = ball.x - cue.x;
      const y = ball.y - cue.y;
      const along = x * dx + y * dy;
      const lateral = x * dy - y * dx;
      const intersects = DIAMETER ** 2 - lateral ** 2;
      if (along <= 0 || intersects < 0) continue;
      const contact = Math.max(0, along - Math.sqrt(intersects));
      if (contact < reach) {
        reach = contact;
        hit = ball;
      }
    }
    return { dx, dy, reach, hit };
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

  function computerMove(game, random = Math.random) {
    const cue = game.balls[0];
    const legal = targets(game);
    let best = null;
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
        const cost = travel + approach + (1 - alignment) * 144;
        if (!best || cost < best.cost) best = { ghost, cost };
      }
    }
    const goal = best?.ghost || direct?.ball || nearest?.ball || point(WIDTH / 2, HEIGHT / 2);
    return {
      angle: angleTo(cue, goal) + (random() - .5) * .022,
      power: best ? PP.clamp(.38 + best.cost / 2050, .5, .9) : .64,
    };
  }

  PP.pool = {
    WIDTH, HEIGHT, RADIUS, STEP, MIN_POWER, pockets, groupOf, colored, pocketRadius,
    create, practiceLayout, freeSpot, openSpot, placeCue, shoot, tick, firstContact, computerMove,
  };
})(window.PP);

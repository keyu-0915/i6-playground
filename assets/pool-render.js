(function (PP) {
  "use strict";

  const engine = PP.pool;
  const { WIDTH, HEIGHT, RADIUS, pockets } = engine;
  const RAIL = 35;
  const FIELD_WIDTH = WIDTH + RAIL * 2;
  const FIELD_HEIGHT = HEIGHT + RAIL * 2;
  const palette = ["#f5efdc", "#dfb337", "#2e65a1", "#bf4437", "#7851a0", "#e28336", "#3c805a", "#914b40"];
  const ballColor = number => number === 8 ? "#1e2426" : palette[number % 8];

  function circle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  }

  function round(ctx, x, y, w, h, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  }

  function paintCushion(ctx, x, y, rotation, spans) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    const shade = ctx.createLinearGradient(0, -18, 0, 2);
    shade.addColorStop(0, "#10231c");
    shade.addColorStop(.42, "#3d7259");
    shade.addColorStop(.71, "#2e5c47");
    shade.addColorStop(1, "#162c22");
    for (const [left, right] of spans) {
      ctx.beginPath();
      ctx.moveTo(left - 8, -16);
      ctx.lineTo(right + 8, -16);
      ctx.lineTo(right, 0);
      ctx.lineTo(left, 0);
      ctx.closePath();
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(left - 2, -4);
      ctx.lineTo(right + 2, -4);
      ctx.strokeStyle = "#a9b79539";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function makeDeck() {
    const surface = document.createElement("canvas");
    surface.width = FIELD_WIDTH * 2;
    surface.height = FIELD_HEIGHT * 2;
    const ctx = surface.getContext("2d");
    ctx.scale(2, 2);

    const wood = ctx.createLinearGradient(0, 0, FIELD_WIDTH * .2, FIELD_HEIGHT);
    wood.addColorStop(0, "#806148");
    wood.addColorStop(.065, "#4a3528");
    wood.addColorStop(.5, "#624735");
    wood.addColorStop(.94, "#3d2a21");
    wood.addColorStop(1, "#261c17");
    round(ctx, 1, 1, FIELD_WIDTH - 2, FIELD_HEIGHT - 2, 40);
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.lineWidth = .9;
    for (let index = 0; index < 160; index++) {
      const y = index * FIELD_HEIGHT / 158 + Math.sin(index * .8) * 1.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(340, y + Math.sin(index * 1.53) * 6, 720, y - Math.cos(index * 1.17) * 4, FIELD_WIDTH, y + 1.5);
      ctx.strokeStyle = index % 3 === 0 ? "#e3b87918" : "#180e082d";
      ctx.stroke();
    }
    ctx.restore();
    round(ctx, 1.5, 1.5, FIELD_WIDTH - 3, FIELD_HEIGHT - 3, 39);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#c4946770";
    ctx.stroke();
    round(ctx, 7, 7, FIELD_WIDTH - 14, FIELD_HEIGHT - 14, 34);
    ctx.strokeStyle = "#1a1612ad";
    ctx.stroke();
    round(ctx, 10.5, 10.5, FIELD_WIDTH - 21, FIELD_HEIGHT - 21, 32);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#ba966443";
    ctx.stroke();

    ctx.save();
    ctx.translate(RAIL, RAIL);
    const cloth = ctx.createRadialGradient(415, 192, 16, 516, 260, 650);
    cloth.addColorStop(0, "#4b6e56");
    cloth.addColorStop(.44, "#37634c");
    cloth.addColorStop(.75, "#285041");
    cloth.addColorStop(1, "#1a372e");
    round(ctx, -8, -8, WIDTH + 16, HEIGHT + 16, 21);
    ctx.fillStyle = cloth;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const texture = document.createElement("canvas");
    texture.width = texture.height = 128;
    const grain = texture.getContext("2d");
    let random = 362351;
    for (let i = 0; i < 3900; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const x = random & 127;
      const y = (random >>> 12) & 127;
      grain.fillStyle = random & 256 ? "#f8ffe009" : "#05140e13";
      grain.fillRect(x, y, 1.15, .7);
    }
    ctx.fillStyle = ctx.createPattern(texture, "repeat");
    ctx.fillRect(-8, -8, WIDTH + 16, HEIGHT + 16);
    round(ctx, -3, -3, WIDTH + 6, HEIGHT + 6, 17);
    ctx.lineWidth = 13;
    ctx.strokeStyle = "#132a22a8";
    ctx.shadowColor = "#071c15cb";
    ctx.shadowBlur = 13;
    ctx.stroke();
    ctx.restore();

    const long = [[39, WIDTH / 2 - 34], [WIDTH / 2 + 34, WIDTH - 39]];
    const short = [[39, HEIGHT - 39]];
    paintCushion(ctx, 0, 0, 0, long);
    paintCushion(ctx, WIDTH, HEIGHT, Math.PI, long);
    paintCushion(ctx, 0, HEIGHT, -Math.PI / 2, short);
    paintCushion(ctx, WIDTH, 0, Math.PI / 2, short);

    function diamond(x, y) {
      ctx.beginPath();
      ctx.moveTo(x, y - 3.2);
      ctx.lineTo(x + 4.5, y);
      ctx.lineTo(x, y + 3.2);
      ctx.lineTo(x - 4.5, y);
      ctx.closePath();
      ctx.fillStyle = "#dbc4a2a1";
      ctx.fill();
    }
    for (const index of [1, 2, 3, 5, 6, 7]) {
      diamond(WIDTH * index / 8, -24);
      diamond(WIDTH * index / 8, HEIGHT + 24);
    }
    for (const index of [1, 2, 3]) {
      diamond(-24, HEIGHT * index / 4);
      diamond(WIDTH + 24, HEIGHT * index / 4);
    }
    for (const x of [WIDTH * .25, WIDTH * .75]) {
      circle(ctx, x, HEIGHT / 2, 2.3);
      ctx.fillStyle = "#cce3bb6c";
      ctx.fill();
    }

    for (const pocket of pockets) {
      const radius = engine.pocketRadius(pocket) + 3;
      circle(ctx, pocket.x + .7, pocket.y + .8, radius + 1);
      ctx.fillStyle = "#36261e";
      ctx.fill();
      circle(ctx, pocket.x, pocket.y, radius);
      const leather = ctx.createRadialGradient(pocket.x - 2, pocket.y + 5, 3, pocket.x, pocket.y, radius);
      leather.addColorStop(0, "#050907");
      leather.addColorStop(.71, "#0b120e");
      leather.addColorStop(.92, "#222a20");
      leather.addColorStop(1, "#594b38");
      ctx.fillStyle = leather;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, radius - .15, Math.PI * 1.02, Math.PI * 1.83);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#cab58b76";
      ctx.stroke();
    }
    ctx.restore();
    return surface;
  }

  function paintBall(ctx, ball, x = ball.x, y = ball.y, scale = 1) {
    const r = RADIUS * scale;
    const stripe = ball.number > 8;
    const solid = ballColor(ball.number);

    ctx.save();
    ctx.translate(x, y);
    ctx.save();
    ctx.translate(r * .25, r * .4);
    ctx.scale(1.15, .76);
    circle(ctx, 0, 0, r * 1.3);
    const shadow = ctx.createRadialGradient(0, 0, r * .3, 0, 0, r * 1.3);
    shadow.addColorStop(0, "#06100dd7");
    shadow.addColorStop(.63, "#06100d8a");
    shadow.addColorStop(1, "#06100d00");
    ctx.fillStyle = shadow;
    ctx.fill();
    ctx.restore();
    circle(ctx, 0, 0, r);
    ctx.clip();
    ctx.fillStyle = stripe ? "#ebdfbe" : solid;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    const roll = ball.roll || 0;
    if (stripe) {
      ctx.save();
      ctx.rotate((ball.heading || 0) * .38 + ball.number * .1);
      const offset = Math.sin(roll) * r * .41;
      ctx.fillStyle = solid;
      ctx.fillRect(-r, offset - r * .55, r * 2, r * 1.1);
      ctx.restore();
    }
    if (ball.number) {
      const offset = Math.sin(roll) * r * .12;
      circle(ctx, offset + .6, r * .11, r * .46);
      ctx.fillStyle = "#f5ead1";
      ctx.fill();
      ctx.fillStyle = "#172218";
      ctx.font = "680 " + r * .65 + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(ball.number), offset + .6, r * .15);
    }
    const sheen = ctx.createRadialGradient(-r * .33, -r * .46, r * .05, r * .22, r * .19, r * 1.17);
    sheen.addColorStop(0, "#fffff5b0");
    sheen.addColorStop(.24, "#fffff150");
    sheen.addColorStop(.48, "#d9f0ee05");
    sheen.addColorStop(.71, "#0a211d20");
    sheen.addColorStop(.96, "#0b1512ab");
    sheen.addColorStop(1, "#030909e1");
    ctx.fillStyle = sheen;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.beginPath();
    ctx.ellipse(-r * .4, -r * .53, r * .28, r * .112, -.56, 0, Math.PI * 2);
    ctx.fillStyle = "#fffce3b9";
    ctx.fill();
    ctx.restore();
  }

  function cueStick(ctx, cue, angle, setback, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cue.x - Math.cos(angle) * setback, cue.y - Math.sin(angle) * setback);
    ctx.rotate(angle);
    const shaft = ctx.createLinearGradient(0, -6, 0, 6);
    shaft.addColorStop(0, "#5e3d29");
    shaft.addColorStop(.25, "#c8a67b");
    shaft.addColorStop(.47, "#e9cba3");
    shaft.addColorStop(.7, "#ad7e56");
    shaft.addColorStop(1, "#624327");
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(-256, -6);
    ctx.lineTo(-4, -2);
    ctx.lineTo(-4, 2);
    ctx.lineTo(-256, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2a2520";
    ctx.fillRect(-256, -6, 49, 12);
    ctx.fillStyle = "#d3bc8b";
    ctx.fillRect(-207, -5.2, 2.2, 10.4);
    ctx.fillStyle = "#e7ddc3";
    ctx.fillRect(-9, -2.1, 7, 4.2);
    ctx.fillStyle = "#7198a1";
    ctx.fillRect(-2, -2.1, 2.2, 4.2);
    ctx.restore();
  }

  function guideLine(ctx, start, end, color, offset, dash) {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    if (distance <= offset) return;
    ctx.beginPath();
    ctx.moveTo(start.x + (end.x - start.x) * offset / distance, start.y + (end.y - start.y) * offset / distance);
    ctx.lineTo(end.x, end.y);
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function paintGuide(ctx, game, charge) {
    const guide = engine.aimGuide(game);
    ctx.lineWidth = 1.8;
    for (const [i, ray] of guide.cuePath.entries()) {
      guideLine(ctx, ray.start, ray.end, i ? "#d6e7e87a" : "#f8efdac2", i ? 0 : RADIUS + 3, [9, 7]);
      if (ray.rail && i === 0) {
        circle(ctx, ray.end.x, ray.end.y, 3.2);
        ctx.fillStyle = "#e7eacd";
        ctx.fill();
      }
      if (ray.hit) {
        circle(ctx, ray.end.x, ray.end.y, RADIUS);
        ctx.strokeStyle = guide.legal ? "#ebeed2c0" : "#ffc298de";
        ctx.stroke();
      }
    }
    for (const [index, route] of guide.objectPath.entries()) {
      const { start, end, sink } = route;
      const color = guide.legal ? (index ? "#f8d99d83" : "#f8d99dba") : "#ffb589bd";
      guideLine(ctx, start, end, color, index ? 0 : RADIUS + 2, [7, 7]);
      if (sink) {
        circle(ctx, sink.x, sink.y, engine.pocketRadius(sink) + 5);
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }
    cueStick(ctx, game.balls[0], game.aim, RADIUS + 12 + charge * 66, 1);
  }

  function create(canvas) {
    const ctx = canvas.getContext("2d");
    const deck = makeDeck();

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return false;
      const width = Math.min(2160, Math.round(rect.width * Math.min(window.devicePixelRatio || 1, 2)));
      if (width === canvas.width) return false;
      canvas.width = width;
      canvas.height = Math.round(width * FIELD_HEIGHT / FIELD_WIDTH);
      return true;
    }

    function draw({ game, charge, spot, stroke, pockets: sinks, time }) {
      ctx.setTransform(canvas.width / FIELD_WIDTH, 0, 0, canvas.height / FIELD_HEIGHT, 0, 0);
      ctx.clearRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
      ctx.drawImage(deck, 0, 0, FIELD_WIDTH, FIELD_HEIGHT);
      ctx.save();
      ctx.translate(RAIL, RAIL);
      if (game.phase === "aim" && !stroke) paintGuide(ctx, game, charge);
      if (stroke) {
        const fraction = PP.clamp((time - stroke.start) / stroke.delay, 0, 1);
        const opacity = fraction < 1 ? 1 : PP.clamp(1 - (time - stroke.start - stroke.delay) / 82, 0, 1);
        const setback = RADIUS + 10 + stroke.power * 66;
        cueStick(ctx, stroke.cue, stroke.angle, setback + (RADIUS - setback) * fraction ** 2, opacity);
      }
      if (game.phase === "placing" && spot) {
        circle(ctx, spot.x, spot.y, RADIUS);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = engine.freeSpot(game.balls, spot) ? "#f6eccce6" : "#f2a68fbb";
        ctx.lineWidth = 2.3;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const ball of game.balls) {
        if (!ball.gone) paintBall(ctx, ball);
      }
      for (const sink of sinks) {
        const t = PP.clamp((time - sink.time) / 240, 0, 1);
        if (t >= 1) continue;
        ctx.save();
        const pocket = pockets.find(hole => hole.x === sink.x && hole.y === sink.y);
        circle(ctx, sink.x, sink.y, engine.pocketRadius(pocket) + 3);
        ctx.clip();
        ctx.globalAlpha = 1 - t;
        paintBall(ctx, sink.ball,
          PP.lerp(sink.ball.x, sink.x, t), PP.lerp(sink.ball.y, sink.y, t), Math.max(.25, 1 - t * .7));
        ctx.restore();
      }
      ctx.restore();
    }

    function toWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left) * FIELD_WIDTH / rect.width - RAIL,
        y: (clientY - rect.top) * FIELD_HEIGHT / rect.height - RAIL,
      };
    }

    return { draw, resize, toWorld };
  }

  PP.poolTable = { create, ballColor, RAIL, FIELD_WIDTH, FIELD_HEIGHT };
})(window.PP);

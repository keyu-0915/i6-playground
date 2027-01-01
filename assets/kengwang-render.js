(function (E) {
  "use strict";

  const { W, H, HEIGHT, LEFT, RIGHT, WIND_SCALE } = E;
  // Crop bounds for the approved plush atlas at its original resolution.
  const regions = {
    blue: [26, 1, 383, 434], orange: [471, 37, 374, 398], king: [914, 24, 373, 412], crown: [1359, 114, 390, 247],
    star: [45, 498, 358, 338], scatter: [453, 540, 426, 255], meteor: [935, 505, 336, 334], flag: [1374, 466, 357, 394],
  };
  const highlands = [
    [0, .707], [.036, .66], [.066, .642], [.104, .656], [.126, .638], [.158, .653], [.193, .686],
    [.238, .676], [.270, .697], [.308, .677], [.347, .642], [.362, .650], [.405, .681], [.451, .692],
    [.487, .671], [.513, .677], [.549, .706], [.59, .687], [.621, .661], [.655, .666], [.692, .689],
    [.721, .691], [.757, .658], [.79, .675], [.824, .688], [.86, .667], [.901, .642], [.942, .651], [1, .694],
  ];
  const { clamp } = E;

  function create(canvas, images, reducedMotion) {
    const ink = canvas.getContext("2d");
    const { atlas, skyline, regolith } = images;
    const sprites = {};
    const groundArt = document.createElement("canvas");
    groundArt.width = W;
    groundArt.height = H;
    let round, terrainVersion = -1, cachedRound;
    let particles = [], shake = 0;
    const floorAt = x => E.floorAt(round, x);

    function prepareSprites() {
      for (const [name, [x, y, width, height]] of Object.entries(regions)) {
        const sprite = document.createElement("canvas");
        sprite.width = width;
        sprite.height = height;
        const pixels = sprite.getContext("2d", { willReadFrequently: true });
        pixels.drawImage(atlas, x, y, width, height, 0, 0, width, height);
        try {
          const layer = pixels.getImageData(0, 0, width, height);
          for (let i = 3; i < layer.data.length; i += 4) layer.data[i] = (layer.data[i] - 120) * (255 / 112);
          pixels.putImageData(layer, 0, 0);
        } catch (error) {
          // File previews can draw a local image even if pixel access is restricted.
          if (error.name !== "SecurityError") throw error;
        }
        sprites[name] = sprite;
      }
    }

    function drawPart(context, name, x, y, height) {
      const sprite = sprites[name];
      const width = height * sprite.width / sprite.height;
      context.drawImage(sprite, x - width / 2, y - height, width, height);
    }

    function icon(canvas, name) {
      const { width, height } = canvas;
      const sprite = sprites[name];
      const size = Math.min(height * .93, width * .93 * sprite.height / sprite.width);
      drawPart(canvas.getContext("2d"), name, width / 2, (height + size) / 2, size);
    }

    function portrait(canvas, character, winner) {
      const context = canvas.getContext("2d"), { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      const glow = context.createRadialGradient(width * .5, height * .56, 5, width * .5, height * .56, height * .52);
      glow.addColorStop(0, character.color + "46");
      glow.addColorStop(1, character.color + "00");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      drawPart(context, character.asset, width / 2, height * .94, height * .76);
      if (winner && character.asset !== "king") drawPart(context, "crown", width * .49, height * .32, height * .23);
    }

    // Approved landscape renderer.
    function drawBackground(ink) {
      const skyHeight = skyline.naturalHeight*.598;
      const height = skyHeight*W/skyline.naturalWidth;
      ink.drawImage(skyline,0,0,skyline.naturalWidth,skyHeight,0,0,W,height);
      ink.drawImage(skyline,0,skyHeight-1,skyline.naturalWidth,1,0,height,W,H-height);
      const wash = ink.createLinearGradient(0,0,0,height);
      wash.addColorStop(0,"#10142165");
      wash.addColorStop(.72,"#181d2b48");
      wash.addColorStop(1,"#282f3c86");
      ink.fillStyle=wash;
      ink.fillRect(0,0,W,H);

      // Low, distant highlands sit behind every playable rim and fault.
      for (const layer of [0,1]) {
        const base=.015+layer*.052;
        const profile=highlands.map(([x,y]) => [W*x,H*(y+base+(layer ? Math.sin(x*17)*.016 : 0))]);
        let [lastX,lastY]=profile[0];
        ink.beginPath();
        ink.moveTo(0,H);
        ink.lineTo(lastX,lastY);
        for (const [x,y] of profile.slice(1)) {
          ink.quadraticCurveTo(lastX,lastY,(lastX+x)/2,(lastY+y)/2);
          lastX=x;
          lastY=y;
        }
        ink.lineTo(lastX,lastY);
        ink.lineTo(W,H);
        ink.closePath();
        ink.save();
        ink.clip();
        ink.drawImage(regolith,0,0,W,H);
        const shadow=ink.createLinearGradient(0,H*.60,0,H*.87);
        shadow.addColorStop(0,layer ? "#343746bf" : "#434858b4");
        shadow.addColorStop(1,layer ? "#30313ef0" : "#353b4cdd");
        ink.fillStyle=shadow;
        ink.fillRect(0,0,W,H);
        ink.restore();
      }
    }

    function shadeSurface(ink) {
      const { terrain } = round;
      for (let x=0; x<W; x+=4) {
        const y=terrain[x];
        const grade=(floorAt(x+12)-floorAt(x-12))/24;
        const hollow=Math.max(0,y-(floorAt(x-100)+floorAt(x+100))*.5);
        const sun=clamp(.085+grade*.29-hollow*.0045,-.48,.27);
        const color=sun>=0 ? "240,223,198" : "23,27,43";
        const depth=44+Math.min(52,Math.abs(grade)*29+hollow*.4);
        const wash=ink.createLinearGradient(0,y-5,0,y+depth);
        wash.addColorStop(0,`rgba(${color},${Math.abs(sun)})`);
        wash.addColorStop(1,`rgba(${color},0)`);
        ink.fillStyle=wash;
        ink.fillRect(x,y-12,4,depth+13);
        if (sun>.10) {
          ink.strokeStyle=`rgba(250,236,211,${sun*.90})`;
          ink.lineWidth=1.8;
          ink.beginPath();
          ink.moveTo(x,y+.6);
          ink.lineTo(x+4,floorAt(x+4)+.6);
          ink.stroke();
        }
      }
    }

    function drawSurfaceStones(ink) {
      for (const {x,y,size,tilt} of round.stones) {
        if (y<floorAt(x)+size*.6) continue;
        ink.fillStyle="#15142375";
        ink.beginPath();
        ink.ellipse(x-size*.58,y+size*.14,size*.98,size*.24,-.06,0,Math.PI*2);
        ink.fill();
        ink.fillStyle="#55545b";
        ink.beginPath();
        ink.moveTo(x-size*.65,y+size*.08);
        ink.lineTo(x-size*.31,y-size*(.30+tilt*.24));
        ink.lineTo(x+size*.21,y-size*.48);
        ink.lineTo(x+size*.57,y-size*.10);
        ink.lineTo(x+size*.32,y+size*.20);
        ink.fill();
        ink.fillStyle="#99938e";
        ink.beginPath();
        ink.moveTo(x-size*.31,y-size*(.30+tilt*.24));
        ink.lineTo(x+size*.21,y-size*.48);
        ink.lineTo(x+size*.57,y-size*.10);
        ink.lineTo(x+size*.07,y-size*.05);
        ink.fill();
      }
    }

    function groundLayer() {
      const ink = groundArt.getContext("2d");
      const {terrain} = round;
      drawBackground(ink);
      ink.beginPath();
      ink.moveTo(0,terrain[0]);
      for (let x = 3; x < W; x += 3) ink.lineTo(x,terrain[x]);
      ink.lineTo(W,terrain[W]);
      ink.lineTo(W,H);
      ink.lineTo(0,H);
      ink.closePath();
      ink.save();
      ink.clip();
      const groundTop = H*.49, groundDepth = H-groundTop;
      const scan = Math.min(regolith.naturalHeight,groundDepth*regolith.naturalWidth/W);
      ink.drawImage(regolith,0,(regolith.naturalHeight-scan)*.34,regolith.naturalWidth,scan,0,groundTop,W,groundDepth);
      const sediment=ink.createLinearGradient(0,groundTop,0,H);
      sediment.addColorStop(0,"#c6b89d20");
      sediment.addColorStop(.50,"#2527343d");
      sediment.addColorStop(1,"#1d202cdb");
      ink.fillStyle = sediment;
      ink.fillRect(0,groundTop,W,groundDepth);
      shadeSurface(ink);
      drawSurfaceStones(ink);
      ink.restore();
    }

    function feedback(event) {
      if (event.type !== "land" && event.type !== "impact") return;
      const blast = event.type === "impact";
      const amount = reducedMotion ? 8 : blast ? 25 : 12;
      const force = blast ? 230 : 105;
      shake = !reducedMotion && blast && event.hits.some(hit => hit.direct) ? .26 : shake;
      for (let i = 0; i < amount; i++) particles.push({
        x: event.x, y: event.y - 2, vx: (Math.random() - .5) * force, vy: -12 - Math.random() * force * .56,
        life: .28 + Math.random() * .36, size: 2 + Math.random() * (blast ? 4 : 2),
        color: blast && i % 4 === 0 ? "#fff5d7" : "#c7bda9",
      });
      for (const hit of (event.hits ?? [])) {
        if (!hit.defeated) continue;
        for (let i = 0; i < 14; i++) particles.push({
          x: hit.x, y: hit.y + HEIGHT * .76, vx: (Math.random() - .5) * 104, vy: -28 - Math.random() * 99,
          life: .40 + Math.random() * .39, size: 2 + Math.random() * 3, color: "#fff5d7",
        });
      }
    }

    function pulse(dt) {
      shake = Math.max(0, shake - dt);
      particles = particles.filter(p => {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 170 * dt;
        return p.life > 0;
      });
    }

    function jumpTrack(plan, flying) {
      const color = plan.valid ? "#abebce" : "#e9a58e";
      ink.save();
      ink.strokeStyle = color;
      ink.lineWidth = 2.5;
      if (!flying) {
        ink.globalAlpha = .82;
        ink.setLineDash([7, 10]);
        ink.beginPath();
        ink.moveTo(plan.arc.x, plan.arc.y);
        const samples = Math.max(8, Math.ceil(plan.time / .031));
        for (let i = 1; i < samples; i++) {
          const point = E.arcPoint(plan.arc, plan.time * i / samples);
          if (point.x < LEFT || point.x > RIGHT) break;
          ink.lineTo(point.x, point.y);
        }
        if (plan.valid) ink.lineTo(plan.x, plan.y);
        ink.stroke();
        ink.setLineDash([]);
      }
      ink.globalAlpha = 1;
      ink.beginPath();
      ink.ellipse(plan.x, plan.y - 1, HEIGHT * .29, HEIGHT * .078, 0, 0, Math.PI * 2);
      ink.stroke();
      ink.restore();
    }

    function aimTrack(match, pulling) {
      const shot = E.initialShot(match, round.side);
      const accent = E.persona(match, round.side).color;
      const dots = pulling ? 17 : 12;
      for (let i = 1; i <= dots; i++) {
        const { x, y } = E.arcPoint(shot, .027 * i, round.wind * WIND_SCALE);
        if (x < 0 || x > W || y >= floorAt(x)) break;
        ink.globalAlpha = .83 - .62 * i / dots;
        ink.fillStyle = accent;
        ink.beginPath();
        ink.arc(x, y, 3.6 - i * .06, 0, Math.PI * 2);
        ink.fill();
      }
      ink.globalAlpha = 1;
    }

    function pullLine(drag) {
      const { x, y } = drag.origin;
      ink.save();
      ink.strokeStyle = drag.color;
      ink.globalAlpha = .88;
      ink.lineWidth = 2.3;
      ink.setLineDash([7, 6]);
      ink.beginPath();
      ink.moveTo(x, y);
      ink.lineTo(x + drag.dx, y + drag.dy);
      ink.stroke();
      ink.setLineDash([]);
      ink.beginPath();
      ink.arc(x + drag.dx, y + drag.dy, 7, 0, Math.PI * 2);
      ink.stroke();
      ink.restore();
    }

    function drawActor(match, p, index, options) {
      if (!p.hp) return;
      const isActive = options.active && round.side === index;
      const airborne = isActive && round.phase === "jump";
      const kicking = !airborne && p.stepping > round.age;
      const flinching = p.impact > round.age;
      const jumpFacing = isActive && options.jumpPlan ? p.jumpAim.direction : E.facing(round, index);
      const facing = kicking || airborne ? p.facing : jumpFacing;
      const foot = floorAt(p.x);
      const cadence = reducedMotion || airborne || options.holding ? 0 : kicking ? 4.6 * Math.abs(Math.sin(round.age * 21)) : isActive ? 2.1 * Math.sin(round.age * 3.8) : 0;
      ink.fillStyle = isActive ? "#ffdcb53a" : "#141b3560";
      ink.beginPath();
      ink.ellipse(p.x, foot + 1, HEIGHT * .44, airborne ? 4 : 7, 0, 0, Math.PI * 2);
      ink.fill();
      ink.save();
      ink.translate(p.x, foot + p.lift - cadence);
      const flip = facing === (index === 0 ? 1 : -1) ? 1 : -1;
      const squash = flinching && !reducedMotion ? .81 + .17 * Math.cos((p.impact - round.age) * 16) : 1;
      ink.scale(flip * (1 + (1 - squash) * .32), squash);
      if (flinching && !reducedMotion) ink.rotate(.08 * Math.sin((p.impact - round.age) * 23));
      ink.globalAlpha = isActive || round.phase === "flight" || flinching ? 1 : .84;
      drawPart(ink, E.persona(match, index).asset, 0, 0, HEIGHT);
      ink.restore();
    }

    function draw(match, options) {
      round = match.round;
      if (round !== cachedRound || round.version !== terrainVersion) {
        if (round !== cachedRound) { particles = []; shake = 0; }
        groundLayer();
        cachedRound = round;
        terrainVersion = round.version;
      }
      pulse(options.dt);
      ink.drawImage(groundArt, 0, 0);
      ink.save();
      if (shake) {
        ink.translate(Math.sin(round.age * 106) * shake * 12, Math.cos(round.age * 123) * shake * 9);
        ink.drawImage(groundArt, 0, 0);
      }
      const flag = W * round.map.flag;
      ink.save();
      ink.translate(flag, floorAt(flag) + 4);
      ink.rotate((reducedMotion ? 0 : Math.sin(round.age * 2.5) * .07) + round.wind * .025);
      drawPart(ink, "flag", 0, 0, HEIGHT * .72);
      ink.restore();
      if (options.jumpPlan) jumpTrack(options.jumpPlan, round.phase === "jump");
      else if (options.aimGuide) aimTrack(match, options.holding);
      if (options.drag) pullLine(options.drag);
      round.players.forEach((p, index) => drawActor(match, p, index, options));

      for (const shot of round.shots) {
        const accent = E.persona(match, round.side).color;
        ink.strokeStyle = accent;
        ink.lineWidth = 2;
        ink.globalAlpha = .47;
        ink.beginPath();
        shot.trail.forEach(([x, y], index) => { if (index) ink.lineTo(x, y); else ink.moveTo(x, y); });
        ink.stroke();
        ink.globalAlpha = 1;
        const y = Math.max(H * .104, shot.y), head = shot.gun === 2 ? "meteor" : "star";
        ink.shadowColor = accent;
        ink.shadowBlur = 11;
        drawPart(ink, head, shot.x, y + 6, head === "meteor" ? 16 : 12);
        ink.shadowBlur = 0;
        if (y > shot.y) {
          ink.beginPath();
          ink.moveTo(shot.x - 5, y - 13);
          ink.lineTo(shot.x, y - 18);
          ink.lineTo(shot.x + 5, y - 13);
          ink.stroke();
        }
      }
      particles.forEach(p => {
        ink.globalAlpha = Math.min(.8, p.life * 1.8);
        ink.fillStyle = p.color;
        ink.beginPath();
        ink.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ink.fill();
      });
      ink.restore();
    }

    return { prepareSprites, icon, portrait, draw, feedback };
  }

  window.KengwangView = { create };
})(window.Kengwang);

/* 此刻的太阳系 —— 真实轨道要素 + 全景屏交互 */
(function () {
  "use strict";

  var PP = window.PP;
  var $ = PP.$;
  var TAU = Math.PI * 2;
  var D2R = Math.PI / 180;
  var DAY = 86400000;
  var ORBIT_EXP = 0.4;
  var SIM_MIN = Date.UTC(2000, 0, 1);
  var SIM_MAX = Date.UTC(2100, 11, 31, 23, 59, 59);
  var WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  /* 轨道要素：JPL 近似位置公式（1800–2050），带每儒略世纪变化率 */
  var BODIES = [
    {
      id: "sun", cn: "太阳", en: "SOL", type: "恒星", color: "#ffb347",
      desc: "太阳系的中心，一颗中等大小的黄矮星。它占据了整个太阳系 99.86% 的质量，是地球一切光和热的来源。",
      stats: [
        { k: "直径", v: "139.2 万 km", s: "约 109 个地球" },
        { k: "表面温度", v: "约 5,500 °C", s: "光球层" },
        { k: "自转一圈", v: "约 25 天", s: "赤道附近" },
      ],
      fact: "太阳每秒把约 6 亿吨氢聚变成氦，产生的光要 8 分 20 秒才能抵达地球。",
    },
    {
      id: "mercury", cn: "水星", en: "MERCURY", type: "行星", color: "#c9bdad", inner: true,
      el: {
        a: 0.38709927, e: 0.20563593, I: 7.00497902, L: 252.2503235, peri: 77.45779628, node: 48.33076593,
        aR: 0.00000037, eR: 0.00001906, IR: -0.00594749, LR: 149472.67411175, periR: 0.16047689, nodeR: -0.12534081,
      },
      desc: "离太阳最近、也是跑得最快的行星。它几乎没有大气，白天酷热，夜晚冰冷。",
      stats: [
        { k: "距太阳", v: "0.39 AU", s: "约 5,790 万 km" },
        { k: "公转一圈", v: "88 天", s: "绕太阳" },
        { k: "自转一圈", v: "58.6 天", s: "一天的长度" },
      ],
      fact: "水星上的一天（176 个地球日）比它的一年（88 个地球日）还长。",
    },
    {
      id: "venus", cn: "金星", en: "VENUS", type: "行星", color: "#f2cf8f", inner: true,
      el: {
        a: 0.72333566, e: 0.00677672, I: 3.39467605, L: 181.9790995, peri: 131.60246718, node: 76.67984255,
        aR: 0.0000039, eR: -0.00004107, IR: -0.0007889, LR: 58517.81538729, periR: 0.00268329, nodeR: -0.27769418,
      },
      desc: "被浓厚的二氧化碳大气包裹，失控的温室效应让它成为太阳系最热的行星。",
      stats: [
        { k: "距太阳", v: "0.72 AU", s: "约 1.08 亿 km" },
        { k: "公转一圈", v: "224.7 天", s: "绕太阳" },
        { k: "自转一圈", v: "243 天", s: "逆向自转" },
      ],
      fact: "金星自转方向与其他行星相反，所以在金星上太阳从西边升起。",
    },
    {
      id: "earth", cn: "地球", en: "EARTH", type: "行星", color: "#75baff", inner: true,
      el: {
        a: 1.00000261, e: 0.01671123, I: -0.00001531, L: 100.46457166, peri: 102.93768193, node: 0,
        aR: 0.00000562, eR: -0.00004392, IR: -0.01294668, LR: 35999.37244981, periR: 0.32327364, nodeR: 0,
      },
      desc: "目前已知唯一孕育生命的星球，也是你此刻所在的地方。",
      stats: [
        { k: "距太阳", v: "1.00 AU", s: "约 1.50 亿 km" },
        { k: "公转一圈", v: "365.25 天", s: "绕太阳" },
        { k: "自转一圈", v: "23 时 56 分", s: "一天的长度" },
      ],
      fact: "地球并非正球体，赤道半径比极半径大约 21 公里。",
    },
    {
      id: "mars", cn: "火星", en: "MARS", type: "行星", color: "#f08b64", inner: true,
      el: {
        a: 1.52371034, e: 0.0933941, I: 1.84969142, L: -4.55343205, peri: -23.94362959, node: 49.55953891,
        aR: 0.00001847, eR: 0.00007882, IR: -0.00813131, LR: 19140.30268499, periR: 0.44441088, nodeR: -0.29257343,
      },
      desc: "地表广布氧化铁，因此呈现红色。这里拥有太阳系最高的火山和最大的峡谷。",
      stats: [
        { k: "距太阳", v: "1.52 AU", s: "约 2.28 亿 km" },
        { k: "公转一圈", v: "687 天", s: "绕太阳" },
        { k: "自转一圈", v: "24 时 37 分", s: "一天的长度" },
      ],
      fact: "奥林匹斯山高约 22 公里，接近珠穆朗玛峰的 2.5 倍。",
    },
    {
      id: "jupiter", cn: "木星", en: "JUPITER", type: "行星", color: "#e8b07d",
      el: {
        a: 5.202887, e: 0.04838624, I: 1.30439695, L: 34.39644051, peri: 14.72847983, node: 100.47390909,
        aR: -0.00011607, eR: -0.00013253, IR: -0.00183714, LR: 3034.74612775, periR: 0.21252668, nodeR: 0.20469106,
      },
      desc: "太阳系最大的行星，质量是其余七颗行星总和的 2.5 倍。表面的大红斑是一场持续数百年的风暴。",
      stats: [
        { k: "距太阳", v: "5.20 AU", s: "约 7.78 亿 km" },
        { k: "公转一圈", v: "11.86 年", s: "绕太阳" },
        { k: "自转一圈", v: "9 时 56 分", s: "一天的长度" },
      ],
      fact: "大红斑比地球还大，至少已经刮了数百年。",
    },
    {
      id: "saturn", cn: "土星", en: "SATURN", type: "行星", color: "#eed7a3",
      el: {
        a: 9.53667594, e: 0.05386179, I: 2.48599187, L: 49.95424423, peri: 92.59887831, node: 113.66242448,
        aR: -0.0012506, eR: -0.00050991, IR: 0.00193609, LR: 1222.49362201, periR: -0.41897216, nodeR: -0.28867794,
      },
      desc: "拥有最壮观的环系。环主要由冰块和岩石碎屑组成，在阳光下闪闪发亮。",
      stats: [
        { k: "距太阳", v: "9.58 AU", s: "约 14.3 亿 km" },
        { k: "公转一圈", v: "29.46 年", s: "绕太阳" },
        { k: "自转一圈", v: "10 时 33 分", s: "一天的长度" },
      ],
      fact: "土星的平均密度比水还小——如果有足够大的浴缸，它会浮起来。",
    },
    {
      id: "uranus", cn: "天王星", en: "URANUS", type: "行星", color: "#9fe1ec",
      el: {
        a: 19.18916464, e: 0.04725744, I: 0.77263783, L: 313.23810451, peri: 170.9542763, node: 74.01692503,
        aR: -0.00196176, eR: -0.00004397, IR: -0.00242939, LR: 428.48202785, periR: 0.40805281, nodeR: 0.04240589,
      },
      desc: "一颗冰巨星，大气中的甲烷让它呈现淡青色。它的自转轴倾斜约 98°，几乎是躺着绕太阳转。",
      stats: [
        { k: "距太阳", v: "19.2 AU", s: "约 28.7 亿 km" },
        { k: "公转一圈", v: "84.0 年", s: "绕太阳" },
        { k: "自转一圈", v: "17 时 14 分", s: "逆向自转" },
      ],
      fact: "天王星也有环，只是又暗又窄，直到 1977 年才被发现。",
    },
    {
      id: "neptune", cn: "海王星", en: "NEPTUNE", type: "行星", color: "#7d95ff",
      el: {
        a: 30.06992276, e: 0.00859048, I: 1.77004347, L: -55.12002969, peri: 44.96476227, node: 131.78422574,
        aR: 0.00026291, eR: 0.00005105, IR: 0.00035372, LR: 218.45945325, periR: -0.32241464, nodeR: -0.00508664,
      },
      desc: "最遥远的行星，一个深蓝色的风暴世界，也是太阳系中已知风速最快的行星。",
      stats: [
        { k: "距太阳", v: "30.1 AU", s: "约 45.0 亿 km" },
        { k: "公转一圈", v: "164.8 年", s: "绕太阳" },
        { k: "自转一圈", v: "16 时 06 分", s: "一天的长度" },
      ],
      fact: "海王星是唯一一颗先靠数学计算预言、再被望远镜找到的行星。",
    },
    {
      id: "pluto", cn: "冥王星", en: "PLUTO", type: "矮行星", color: "#d1b9a0",
      el: {
        a: 39.48211675, e: 0.2488273, I: 17.14001206, L: 238.92903833, peri: 224.06891629, node: 110.30393684,
        aR: -0.00031596, eR: 0.0000517, IR: 0.00004818, LR: 145.20780515, periR: -0.04062942, nodeR: -0.01183482,
      },
      desc: "曾经的第九大行星，2006 年被重新归类为矮行星。它有一颗大卫星卡戎，和一颗“心”。",
      stats: [
        { k: "距太阳", v: "39.5 AU", s: "约 59.1 亿 km" },
        { k: "公转一圈", v: "248 年", s: "绕太阳" },
        { k: "自转一圈", v: "6.4 天", s: "一天的长度" },
      ],
      fact: "冥王星的轨道会周期性穿进海王星轨道内侧，但两者永远不会相撞。",
    },
  ];

  var byId = {};
  BODIES.forEach(function (b) { byId[b.id] = b; });
  var PLANETS = BODIES.filter(function (b) { return b.id !== "sun"; });
  var REL_SIZE = {
    mercury: 0.383, venus: 0.949, earth: 1, mars: 0.532,
    jupiter: 10.97, saturn: 9.14, uranus: 3.98, neptune: 3.86, pluto: 0.186,
  };

  /* ---------- 星球 SVG ---------- */
  var ART = {
    sun: '<circle cx="50" cy="50" r="46" fill="url(#gSun)"/>',
    mercury:
      '<circle cx="50" cy="50" r="45" fill="url(#gMerc)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<circle cx="34" cy="29" r="7" fill="#5f584f" opacity=".5"/>' +
      '<circle cx="63" cy="62" r="11" fill="#5b544c" opacity=".42"/>' +
      '<circle cx="42" cy="61" r="4" fill="#d7cec2" opacity=".32"/>' +
      '<circle cx="71" cy="35" r="3.5" fill="#4e4841" opacity=".48"/>' +
      '<circle cx="28" cy="57" r="2.8" fill="#c7bdb0" opacity=".32"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    venus:
      '<circle cx="50" cy="50" r="45" fill="url(#gVenus)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<ellipse cx="48" cy="31" rx="58" ry="8" fill="#fff4d3" opacity=".5" transform="rotate(-14 48 31)"/>' +
      '<ellipse cx="48" cy="51" rx="58" ry="10" fill="#c89458" opacity=".34" transform="rotate(-14 48 51)"/>' +
      '<ellipse cx="51" cy="71" rx="58" ry="8" fill="#ffedc4" opacity=".35" transform="rotate(-14 51 71)"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    earth:
      '<circle cx="50" cy="50" r="45" fill="url(#gEarth)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<path d="M22 34 C28 22 43 20 49 29 C55 38 51 45 46 50 C41 55 40 63 34 63 C27 63 22 55 20 48 C18 42 19 38 22 34Z" fill="#4d9c6c" opacity=".9"/>' +
      '<path d="M53 57 C59 54 65 58 64 66 C63 75 58 85 53 86 C49 86 47 77 48 69 C49 63 50 60 53 57Z" fill="#5cab79" opacity=".88"/>' +
      '<path d="M57 29 C63 27 69 32 68 39 C67 44 63 47 61 45 C58 42 57 35 57 29Z" fill="#4a9367" opacity=".86"/>' +
      '<ellipse cx="36" cy="28" rx="23" ry="3.2" fill="#fff" opacity=".48" transform="rotate(-22 36 28)"/>' +
      '<ellipse cx="65" cy="47" rx="16" ry="2.6" fill="#fff" opacity=".32" transform="rotate(18 65 47)"/>' +
      '<ellipse cx="33" cy="68" rx="18" ry="2.4" fill="#fff" opacity=".28" transform="rotate(12 33 68)"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    mars:
      '<circle cx="50" cy="50" r="45" fill="url(#gMars)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<ellipse cx="50" cy="9" rx="20" ry="8" fill="#fff3e4" opacity=".62"/>' +
      '<ellipse cx="38" cy="46" rx="19" ry="11" fill="#7f3225" opacity=".36" transform="rotate(-18 38 46)"/>' +
      '<ellipse cx="62" cy="63" rx="15" ry="8" fill="#813527" opacity=".34" transform="rotate(22 62 63)"/>' +
      '<path d="M31 58 C43 55 58 56 72 61" fill="none" stroke="#5f241c" stroke-width="3" stroke-linecap="round" opacity=".3"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    jupiter:
      '<circle cx="50" cy="50" r="45" fill="url(#gJup)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<rect x="0" y="18" width="100" height="6" fill="#f7ddb9" opacity=".5"/>' +
      '<rect x="0" y="28" width="100" height="8" fill="#a8683f" opacity=".42"/>' +
      '<rect x="0" y="39" width="100" height="5" fill="#ffe7c5" opacity=".4"/>' +
      '<rect x="0" y="46" width="100" height="9" fill="#b47042" opacity=".4"/>' +
      '<rect x="0" y="58" width="100" height="5" fill="#ffdfb7" opacity=".34"/>' +
      '<rect x="0" y="66" width="100" height="9" fill="#96552f" opacity=".42"/>' +
      '<rect x="0" y="78" width="100" height="5" fill="#f4d2a7" opacity=".26"/>' +
      '<ellipse cx="63" cy="57" rx="11" ry="5.5" fill="#b54e33" opacity=".8"/>' +
      '<ellipse cx="61" cy="55.6" rx="7" ry="2.6" fill="#e08b63" opacity=".55"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    saturn:
      '<g transform="rotate(-18 50 50)">' +
      '<ellipse cx="50" cy="50" rx="64" ry="15" fill="none" stroke="url(#gRing)" stroke-width="5.5" opacity=".55"/>' +
      '</g>' +
      '<circle cx="50" cy="50" r="45" fill="url(#gSaturn)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<rect x="0" y="27" width="100" height="6" fill="#fff0ca" opacity=".26"/>' +
      '<rect x="0" y="43" width="100" height="8" fill="#9f7743" opacity=".22"/>' +
      '<rect x="0" y="61" width="100" height="6" fill="#fff0ca" opacity=".18"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>' +
      '<g transform="rotate(-18 50 50)">' +
      '<path d="M -14 50 A 64 15 0 0 0 114 50" fill="none" stroke="url(#gRing)" stroke-width="5.5" opacity=".94"/>' +
      '</g>',
    uranus:
      '<g transform="rotate(76 50 50)">' +
      '<ellipse cx="50" cy="50" rx="60" ry="12" fill="none" stroke="#c3f0fa" stroke-width="2.1" opacity=".34"/>' +
      '</g>' +
      '<circle cx="50" cy="50" r="45" fill="url(#gUranus)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<ellipse cx="50" cy="34" rx="58" ry="7" fill="#e8fdff" opacity=".24" transform="rotate(6 50 34)"/>' +
      '<ellipse cx="50" cy="60" rx="58" ry="7" fill="#4b93a6" opacity=".26" transform="rotate(6 50 60)"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>' +
      '<g transform="rotate(76 50 50)">' +
      '<path d="M -10 50 A 60 12 0 0 0 110 50" fill="none" stroke="#c3f0fa" stroke-width="2.1" opacity=".5"/>' +
      '</g>',
    neptune:
      '<circle cx="50" cy="50" r="45" fill="url(#gNeptune)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<ellipse cx="50" cy="30" rx="58" ry="7" fill="#dbe5ff" opacity=".28" transform="rotate(-10 50 30)"/>' +
      '<ellipse cx="48" cy="47" rx="58" ry="9" fill="#3046ad" opacity=".34" transform="rotate(-10 48 47)"/>' +
      '<ellipse cx="52" cy="66" rx="58" ry="7" fill="#c4d3ff" opacity=".22" transform="rotate(-10 52 66)"/>' +
      '<ellipse cx="66" cy="56" rx="10" ry="5.5" fill="#17286f" opacity=".58"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
    pluto:
      '<circle cx="50" cy="50" r="45" fill="url(#gPluto)"/>' +
      '<g clip-path="url(#clipSphere)">' +
      '<ellipse cx="36" cy="66" rx="22" ry="10" fill="#6d574a" opacity=".34" transform="rotate(-18 36 66)"/>' +
      '<path d="M50 48 C44 33 29 37 31 51 C33 63 50 74 50 74 C50 74 67 63 69 51 C71 37 56 33 50 48Z" fill="#f5e3cd" opacity=".82"/>' +
      '</g><circle cx="50" cy="50" r="45" fill="url(#gShade)"/>',
  };
  function sphereSvg(id) {
    return '<svg viewBox="0 0 100 100" aria-hidden="true">' + ART[id] + "</svg>";
  }

  /* ---------- DOM ---------- */
  var canvas = $("#starfield");
  var orreryEl = $("#orrery");
  var orbitSvg = $("#orbits");
  var sunGlow = $("#sunGlow");
  var simDateEl = $("#simDate");
  var simWeekEl = $("#simWeek");
  var panel = $("#infoPanel");
  var heroOrb = $("#heroOrb");
  var panelWatermark = $("#panelWatermark");
  var infoKicker = $("#infoKicker");
  var bodyIndexEl = $("#bodyIndex");
  var bodyNameEl = $("#bodyName");
  var bodyEnEl = $("#bodyEn");
  var bodyTagEl = $("#bodyTag");
  var bodyDescEl = $("#bodyDesc");
  var statsEl = $("#stats");
  var bodyFactEl = $("#bodyFact");
  var liveDistEl = $("#liveDist");
  var liveDistValueEl = $("#liveDistValue");
  var navEl = $("#bodyNav");
  var rateBtns = PP.$$(".rate");
  var backNowBtn = $("#backNow");

  var bodyEls = new Map();
  var orbitEls = new Map();
  var navEls = new Map();

  var state = {
    selected: "earth",
    simTime: Date.now(),
    rate: 0,
    geom: null,
    lastYmd: "",
  };

  /* ---------- 轨道计算 ---------- */
  function elementsAt(el, T) {
    return {
      a: el.a + el.aR * T,
      e: el.e + el.eR * T,
      I: (el.I + el.IR * T) * D2R,
      L: el.L + el.LR * T,
      peri: el.peri + el.periR * T,
      node: el.node + el.nodeR * T,
    };
  }
  function toEcliptic(xp, yp, O, I, w) {
    var cw = Math.cos(w), sw = Math.sin(w);
    var cO = Math.cos(O), sO = Math.sin(O);
    var cI = Math.cos(I), sI = Math.sin(I);
    return {
      x: (cO * cw - sO * sw * cI) * xp + (-cO * sw - sO * cw * cI) * yp,
      y: (sO * cw + cO * sw * cI) * xp + (-sO * sw + cO * cw * cI) * yp,
      z: sw * sI * xp + cw * sI * yp,
    };
  }
  function normRad(v) {
    return ((v + Math.PI) % TAU + TAU) % TAU - Math.PI;
  }
  function solveKepler(M, e) {
    M = normRad(M);
    var E = M + e * Math.sin(M);
    for (var i = 0; i < 8; i++) {
      var dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-10) break;
    }
    return E;
  }
  function positionAt(body, T) {
    var d = elementsAt(body.el, T);
    var O = d.node * D2R;
    var w = (d.peri - d.node) * D2R;
    var E = solveKepler((d.L - d.peri) * D2R, d.e);
    var xp = d.a * (Math.cos(E) - d.e);
    var yp = d.a * Math.sqrt(1 - d.e * d.e) * Math.sin(E);
    var p = toEcliptic(xp, yp, O, d.I, w);
    return {
      x: p.x, y: p.y, z: p.z,
      rAU: Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z),
      a: d.a,
      f: Math.pow(d.a, ORBIT_EXP) / d.a,
    };
  }
  function orbitPath(body, geom) {
    var d = elementsAt(body.el, 0);
    var O = d.node * D2R;
    var w = (d.peri - d.node) * D2R;
    var a = d.a, e = d.e;
    var f = Math.pow(a, ORBIT_EXP) / a;
    var N = 220;
    var path = "";
    for (var i = 0; i <= N; i++) {
      var nu = (i / N) * TAU;
      var r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
      var p = toEcliptic(r * Math.cos(nu), r * Math.sin(nu), O, d.I, w);
      var X = geom.cx + p.x * f * geom.unit * geom.xStretch;
      var Y = geom.cy + p.y * f * geom.unit;
      path += (i === 0 ? "M" : "L") + X.toFixed(1) + " " + Y.toFixed(1);
    }
    return path + "Z";
  }
  function dateToJD(ms) {
    return ms / DAY + 2440587.5;
  }

  /* ---------- 星空 ---------- */
  var stars = { ctx: null, w: 0, h: 0, list: [], meteors: [], nextMeteor: Infinity };

  function initStars() {
    var cw = window.innerWidth;
    var ch = window.innerHeight;
    var cap = Math.min(1, Math.sqrt(3000000 / Math.max(1, cw * ch)));
    var fit = PP.fitCanvas(canvas, cap);
    stars.ctx = fit.ctx;
    stars.w = fit.w;
    stars.h = fit.h;
    var count = Math.min(850, Math.max(140, Math.round((stars.w * stars.h) / 5200)));
    var list = [];
    for (var i = 0; i < count; i++) {
      var big = Math.random() < 0.055;
      list.push({
        x: Math.random() * stars.w,
        y: Math.random() * stars.h,
        r: big ? 1.15 + Math.random() * 1.15 : 0.35 + Math.random() * 0.75,
        a: 0.22 + Math.random() * 0.62,
        sp: 0.35 + Math.random() * 1.3,
        ph: Math.random() * TAU,
        warm: Math.random() < 0.16,
      });
    }
    stars.list = list;
    stars.meteors = [];
    stars.nextMeteor = PP.reduceMotion ? Infinity : performance.now() + 4500 + Math.random() * 5000;
    drawStars(performance.now());
  }

  function drawStars(now) {
    var s = stars;
    if (!s.ctx) return;
    var ctx = s.ctx;
    var light = PP.isLight();
    ctx.clearRect(0, 0, s.w, s.h);
    var t = now / 1000;
    for (var i = 0; i < s.list.length; i++) {
      var st = s.list[i];
      var tw = 0.62 + 0.38 * Math.sin(t * st.sp + st.ph);
      var a = st.a * tw * (light ? 0.56 : 1);
      ctx.fillStyle = light
        ? (st.warm ? "#9a7a55" : "#74829b")
        : (st.warm ? "#ffe0b5" : "#dce8ff");
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, TAU);
      ctx.fill();
      if (st.r > 1.3) {
        ctx.globalAlpha = a * 0.14;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r * 2.7, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    if (!PP.reduceMotion && now > s.nextMeteor && s.meteors.length === 0) {
      s.meteors.push({
        x: s.w * (0.18 + Math.random() * 0.55),
        y: s.h * (0.04 + Math.random() * 0.24),
        vx: (s.w * 0.00052 + 0.25) * (0.8 + Math.random() * 0.5),
        vy: (s.h * 0.00034 + 0.05),
        start: now,
        life: 520 + Math.random() * 260,
      });
      s.nextMeteor = now + 9000 + Math.random() * 11000;
    }
    for (var j = s.meteors.length - 1; j >= 0; j--) {
      var m = s.meteors[j];
      var age = now - m.start;
      if (age > m.life) {
        s.meteors.splice(j, 1);
        continue;
      }
      var x = m.x + m.vx * age;
      var y = m.y + m.vy * age;
      var tail = 130;
      var tx = x - m.vx * tail;
      var ty = y - m.vy * tail;
      var fade = Math.sin(Math.PI * (age / m.life));
      var g = ctx.createLinearGradient(tx, ty, x, y);
      if (light) {
        g.addColorStop(0, "rgba(120,130,150,0)");
        g.addColorStop(0.72, "rgba(110,122,142," + (0.42 * fade).toFixed(3) + ")");
        g.addColorStop(1, "rgba(70,82,102," + (0.72 * fade).toFixed(3) + ")");
      } else {
        g.addColorStop(0, "rgba(200,220,255,0)");
        g.addColorStop(0.72, "rgba(220,235,255," + (0.55 * fade).toFixed(3) + ")");
        g.addColorStop(1, "rgba(255,255,255," + (0.95 * fade).toFixed(3) + ")");
      }
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  /* ---------- 场景搭建 ---------- */
  function buildBodies() {
    BODIES.forEach(function (b) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "body" + (b.id === "sun" ? " is-sun" : "") + (b.inner ? " is-inner" : "");
      btn.dataset.id = b.id;
      btn.style.setProperty("--body-color", b.color);
      btn.style.setProperty("--glow", PP.rgba(b.color, 0.3));
      btn.setAttribute("aria-label", b.cn + "，查看资料");
      btn.innerHTML =
        '<span class="halo"></span><span class="hit"></span>' +
        '<span class="sphere">' + sphereSvg(b.id) + "</span>" +
        '<span class="label">' + b.cn + "</span>";
      btn.addEventListener("click", function () { selectBody(b.id); });
      orreryEl.appendChild(btn);
      bodyEls.set(b.id, btn);
    });
  }

  function buildNav() {
    navEl.innerHTML = BODIES.map(function (b) {
      return (
        '<button type="button" class="nav-chip" data-id="' + b.id + '" ' +
        'style="--c:' + b.color + '" aria-pressed="false"><i></i>' + b.cn + "</button>"
      );
    }).join("");
    PP.$$(".nav-chip", navEl).forEach(function (el) {
      navEls.set(el.dataset.id, el);
      el.addEventListener("click", function () { selectBody(el.dataset.id); });
    });
  }

  function computeGeom() {
    var w = orreryEl.clientWidth;
    var h = orreryEl.clientHeight;
    if (!w || !h) return null;
    var ar = w / h;
    var xs = ar > 2.6 ? 2.6 : ar > 2.0 ? 2.05 : ar > 1.38 ? 1.45 : ar > 1.08 ? 1.15 : 1;
    var extent = 0;
    PLANETS.forEach(function (b) {
      extent = Math.max(extent, Math.pow(b.el.a, ORBIT_EXP) * (1 + b.el.e));
    });
    var unit = Math.min((h * 0.41) / extent, (w * 0.46) / (extent * xs));
    unit = Math.max(unit, 6);
    return { w: w, h: h, cx: w / 2, cy: h / 2, unit: unit, xStretch: xs, extent: extent };
  }

  function layout() {
    var geom = computeGeom();
    if (!geom) return;
    state.geom = geom;

    orbitSvg.setAttribute("viewBox", "0 0 " + geom.w + " " + geom.h);
    orbitSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");

    var html = "";
    var rnd = PP.rng(20261217);
    html += '<g fill="' + (PP.isLight() ? "rgba(80,90,110,.2)" : "rgba(240,226,204,.26)") + '">';
    for (var i = 0; i < 170; i++) {
      var ang = rnd() * TAU;
      var rr = 1.34 + rnd() * 0.44;
      var ax = geom.cx + Math.cos(ang) * rr * geom.unit * geom.xStretch;
      var ay = geom.cy + Math.sin(ang) * rr * geom.unit;
      var ar2 = 0.45 + rnd() * 0.75;
      html += '<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="' + ar2.toFixed(1) + '"/>';
    }
    html += "</g>";
    PLANETS.forEach(function (b) {
      html +=
        '<path data-id="' + b.id + '" d="' + orbitPath(b, geom) + '" fill="none" ' +
        'stroke="' + PP.rgba(b.color, PP.isLight() ? 0.42 : 0.16) + '" stroke-width="1.1"/>';
    });
    orbitSvg.innerHTML = html;
    orbitEls = new Map();
    PP.$$("path[data-id]", orbitSvg).forEach(function (el) {
      orbitEls.set(el.dataset.id, el);
    });
    styleOrbits();

    sunGlow.style.left = geom.cx + "px";
    sunGlow.style.top = geom.cy + "px";

    var rem = PP.rem();
    var base = rem * 1.55;
    BODIES.forEach(function (b) {
      var el = bodyEls.get(b.id);
      var size;
      if (b.id === "sun") size = base * 1.48;
      else size = Math.max(base * 0.56, base * Math.pow(REL_SIZE[b.id] || 1, 0.3));
      var hit = Math.max(rem * 2.55, size * 1.45);
      el.style.setProperty("--size", size.toFixed(2) + "px");
      el.style.setProperty("--hit", hit.toFixed(2) + "px");
    });

    placeBodies(state.simTime);
  }

  function styleOrbits() {
    orbitEls.forEach(function (el, id) {
      var b = byId[id];
      var on = id === state.selected;
      el.setAttribute("stroke", on
        ? PP.rgba(b.color, PP.isLight() ? 0.85 : 0.66)
        : PP.rgba(b.color, PP.isLight() ? 0.42 : 0.16));
      el.setAttribute("stroke-width", on ? "1.5" : "1.1");
    });
  }

  function liveDistText(rAU) {
    if (state.selected === "sun") {
      liveDistEl.hidden = true;
      return;
    }
    liveDistEl.hidden = false;
    if (typeof rAU === "number") {
      liveDistValueEl.textContent = rAU.toFixed(2) + " AU";
    }
  }

  function placeBodies(ms) {
    var geom = state.geom;
    if (!geom) return;
    var T = (dateToJD(ms) - 2451545.0) / 36525;
    var selectedR = null;
    BODIES.forEach(function (b) {
      var el = bodyEls.get(b.id);
      if (!el) return;
      if (b.id === "sun") {
        el.style.transform = "translate3d(" + geom.cx + "px," + geom.cy + "px,0)";
        return;
      }
      var p = positionAt(b, T);
      var sx = geom.cx + p.x * p.f * geom.unit * geom.xStretch;
      var sy = geom.cy + p.y * p.f * geom.unit;
      el.style.transform = "translate3d(" + sx.toFixed(2) + "px," + sy.toFixed(2) + "px,0)";
      if (b.id === state.selected) selectedR = p.rAU;
    });
    liveDistText(selectedR);
  }

  function updateDateUI(force) {
    var d = new Date(state.simTime);
    var ymd = PP.fmtYMD(d);
    if (force || ymd !== state.lastYmd) {
      state.lastYmd = ymd;
      simDateEl.textContent = ymd;
      simWeekEl.textContent = WEEK[d.getDay()];
    }
  }

  function syncRate() {
    rateBtns.forEach(function (btn) {
      var on = Number(btn.dataset.rate) === state.rate;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function selectBody(id, opts) {
    opts = opts || {};
    var b = byId[id];
    if (!b) return;
    if (!opts.force && state.selected === id) return;
    state.selected = id;

    bodyEls.forEach(function (el, bid) {
      var on = bid === id;
      el.classList.toggle("selected", on);
      el.setAttribute("aria-pressed", on ? "true" : "false");
    });
    navEls.forEach(function (el, bid) {
      var on = bid === id;
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", on ? "true" : "false");
    });
    styleOrbits();

    panel.style.setProperty("--accent", b.color);
    panel.style.setProperty("--accent-soft", PP.rgba(b.color, 0.23));
    heroOrb.innerHTML = sphereSvg(id);
    heroOrb.style.filter = "drop-shadow(0 0 2rem " + PP.rgba(b.color, 0.3) + ")";
    panelWatermark.textContent = b.en;

    infoKicker.textContent = "SELECTED · " + b.en;
    bodyIndexEl.textContent =
      PP.pad2(BODIES.indexOf(b) + 1) + " / " + PP.pad2(BODIES.length);
    bodyNameEl.textContent = b.cn;
    bodyEnEl.textContent = b.en;
    bodyTagEl.textContent = b.type;
    bodyDescEl.textContent = b.desc;
    bodyFactEl.textContent = b.fact;
    statsEl.innerHTML = b.stats
      .map(function (s) {
        return (
          "<div><span>" + s.k + "</span><strong>" + s.v + "</strong><small>" + s.s + "</small></div>"
        );
      })
      .join("");
    liveDistEl.hidden = id === "sun";

    placeBodies(state.simTime);

    if (!opts.silent) {
      panel.classList.remove("swap");
      void panel.offsetWidth;
      panel.classList.add("swap");
    }
  }

  /* ---------- 事件与主循环 ---------- */
  function bind() {
    rateBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.rate = Number(btn.dataset.rate) || 0;
        syncRate();
      });
    });
    backNowBtn.addEventListener("click", function () {
      state.simTime = Date.now();
      state.rate = 0;
      syncRate();
      updateDateUI(true);
      placeBodies(state.simTime);
      PP.toast("已回到此刻");
    });

    var resizeRaf = 0;
    window.addEventListener("resize", function () {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        initStars();
        layout();
      });
    });
  }

  var lastFrame = performance.now();
  function frame(now) {
    var dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    drawStars(now);

    if (state.rate > 0) {
      state.simTime += dt * state.rate * DAY;
      if (state.simTime > SIM_MAX || state.simTime < SIM_MIN) {
        state.simTime = PP.clamp(state.simTime, SIM_MIN, SIM_MAX);
        state.rate = 0;
        syncRate();
        PP.toast("已到模拟范围边界（2000–2100 年）");
      }
      updateDateUI(false);
      placeBodies(state.simTime);
    }
    requestAnimationFrame(frame);
  }

  function init() {
    buildBodies();
    buildNav();
    initStars();
    layout();
    syncRate();
    updateDateUI(true);
    selectBody("earth", { silent: true, force: true });
    bind();
    PP.onThemeChange(function () {
      styleOrbits();
    });
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

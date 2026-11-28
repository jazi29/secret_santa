// ============================================================
//  Сцена: хоровод вокруг ёлки (один canvas)
//  • правильная глубина: дальние — за ёлкой, ближние — перед ней
//  • приставной шаг: толчок → перенос веса → мягкое приземление
//  • тело, подол и волосы гнутся плавно, ноги стоят на снегу
//  • картинки никогда не зеркалятся и не сплющиваются при повороте
//  Работает и при открытии index.html двойным кликом.
// ============================================================
(() => {
  const stage = document.getElementById("stage");
  const cv = document.getElementById("scene");
  if (!stage || !cv) return;
  const ctx = cv.getContext("2d");

  const GIRLS = [
    { name: "Акерке",  img: "img/akerke.webp",  say: "Привет, я Акерке! 🎄" },
    { name: "Казына",  img: "img/kazyna.webp",  say: "Я Казына! С Новым годом! ✨" },
    { name: "Асель",   img: "img/asel.webp",    say: "Асель на связи! ❄️" },
    { name: "Айгерим", img: "img/aigerim.webp", say: "Привет! Я Айгерим 🌹" },
    { name: "Жазира",  img: "img/zhazira.webp", say: "А я Жазира! 🎁" }
  ];

  const TAU = Math.PI * 2;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STEP = calm ? 1.6 : 0.82;   // секунд на один шаг
  const LAP = calm ? 70 : 28;       // секунд на полный круг
  const MOVE = calm ? 0.3 : 1;      // сила покачиваний

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = p => p * p * (3 - 2 * p);
  const bell = (u, m, w) => Math.exp(-((u - m) * (u - m)) / (w * w));

  // одинаковая «случайность» при каждой перерисовке — ёлка не меняется
  function seeded(seed) {
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  function canvasOf(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // ---------- персонажи ----------
  const PAD = 70;
  GIRLS.forEach((g, i) => {
    g.i = i;
    g.pic = new Image();
    g.pic.onload = () => { g.buf = canvasOf(g.pic.naturalWidth + PAD * 2, g.pic.naturalHeight); };
    g.pic.src = g.img;
    g.offset = [0, 0.05, 0.02, 0.07, 0.035][i]; // живые люди шагают не секунда в секунду
    g.jumpAt = -9;
    g.sayUntil = 0;
    g.box = null;
  });

  // =====================================================
  //  ЁЛКА (рисуется один раз в отдельный слой)
  //  свои координаты: x = -330…330, y = 0 (верх) … 1000 (земля)
  // =====================================================
  const T = { left: -340, top: -70, w: 680, h: 1100 };
  let treeLayer = null;
  let lamps = [];

  function bez(a, b, c, t) {
    const m = 1 - t;
    return [
      m * m * a[0] + 2 * m * t * b[0] + t * t * c[0],
      m * m * a[1] + 2 * m * t * b[1] + t * t * c[1]
    ];
  }

  // тонкие иголки вдоль веточки (в три тона: тень, основа, иней на кончиках)
  function twig(c, rnd, a, b, d, light, size) {
    c.strokeStyle = "#2a2418";
    c.lineWidth = 2.6 * size;
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.quadraticCurveTo(b[0], b[1], d[0], d[1]);
    c.stroke();

    const len = Math.hypot(d[0] - a[0], d[1] - a[1]);
    const n = Math.max(7, Math.round(len / 3.6));
    const tones = [
      { dl: -11, dy: 4.5, w: 2.5, per: 3, sat: 38, hue: 158 },
      { dl: 0,   dy: 0,   w: 1.9, per: 3, sat: 36, hue: 146 },
      { dl: 13,  dy: -2,  w: 1.15, per: 1, sat: 30, hue: 138 }
    ];
    for (const q of tones) {
      c.lineWidth = q.w;
      c.strokeStyle = `hsl(${q.hue + rnd() * 14 - 7}, ${q.sat + rnd() * 10}%, ${clamp(light + q.dl + rnd() * 6, 5, 55)}%)`;
      c.beginPath();
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const p = bez(a, b, d, t);
        const nx = bez(a, b, d, Math.min(1, t + 0.04));
        const pv = bez(a, b, d, Math.max(0, t - 0.04));
        const dir = Math.atan2(nx[1] - pv[1], nx[0] - pv[0]);
        for (let s = 0; s < q.per; s++) {
          const side = (s + k) % 2 ? -1 : 1;
          const ang = dir + side * (0.45 + rnd() * 0.65);
          const L = (19 - 7 * t) * size * (0.7 + rnd() * 0.6);
          const x = p[0] + (rnd() - 0.5) * 3;
          const y = p[1] + q.dy + (rnd() - 0.5) * 3;
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L + 2.5);
        }
      }
      c.stroke();
    }
  }

  // лапа ели: главная ветка и боковые веточки
  function bough(c, rnd, a, b, d, light, size) {
    const side = Math.sign(d[0] - a[0]) || 1;
    for (let k = 1; k <= 5; k++) {
      const t = 0.18 + k * 0.135;
      const p = bez(a, b, d, t);
      [-1, 1].forEach(v => {
        const L = (74 - t * 42) * size * (0.7 + rnd() * 0.55);
        const spread = side * L * (0.55 + rnd() * 0.3);
        const drop = v * L * 0.26 + L * 0.18;
        twig(c, rnd, p,
          [p[0] + spread * 0.55, p[1] + drop * 0.75],
          [p[0] + spread, p[1] + drop - L * 0.1],
          light + (v < 0 ? 3 : -4) + t * 5, size);
      });
    }
    twig(c, rnd, a, b, d, light + 3, size);
  }

  function shade(c, x, y, rx, ry, alpha) {
    c.save();
    c.translate(x, y);
    c.scale(1, ry / rx);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(2,14,12,${alpha})`);
    g.addColorStop(1, "rgba(2,14,12,0)");
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill();
    c.restore();
  }

  function snowDab(c, x, y, r) {
    const g = c.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,.95)");
    g.addColorStop(0.65, "rgba(232,241,255,.75)");
    g.addColorStop(1, "rgba(215,230,255,0)");
    c.save();
    c.translate(x, y);
    c.scale(1, 0.5);
    c.translate(-x, -y);
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.restore();
  }

  // снег лежит неровными комочками поверх лапы
  function snowOn(c, rnd, a, b, d, size) {
    const from = 0.52 + rnd() * 0.2;
    for (let k = 0; k < 11; k++) {
      const p = bez(a, b, d, from + (1 - from) * (k / 11) + rnd() * 0.04);
      const x = p[0] + (rnd() - 0.5) * 16;
      const y = p[1] - 7 * size + (rnd() - 0.5) * 6;
      const r = (4 + rnd() * 8) * size;
      c.fillStyle = "rgba(122,156,196,.42)";
      c.beginPath(); c.ellipse(x, y + r * 0.2, r, r * 0.42, 0, 0, TAU); c.fill();
      snowDab(c, x, y, r * 1.15);
    }
  }

  // стеклянный шар с отражениями
  function bauble(c, x, y, r, color, dark) {
    shade(c, x + r * 0.25, y + r * 0.45, r * 1.5, r * 1.4, 0.55);
    c.strokeStyle = "rgba(230,200,120,.8)";
    c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(x, y - r * 2.1); c.lineTo(x, y - r); c.stroke();

    const g = c.createRadialGradient(x - r * 0.32, y - r * 0.34, r * 0.05, x - r * 0.08, y - r * 0.08, r * 1.15);
    g.addColorStop(0, color);
    g.addColorStop(0.5, color);
    g.addColorStop(1, dark);
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();

    c.strokeStyle = "rgba(255,214,150,.45)";     // тёплый отблеск огней снизу
    c.lineWidth = r * 0.12;
    c.beginPath(); c.arc(x, y, r * 0.82, 0.35, 1.9); c.stroke();
    c.fillStyle = "rgba(255,255,255,.9)";
    c.beginPath(); c.ellipse(x - r * 0.38, y - r * 0.4, r * 0.2, r * 0.13, -0.7, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,.35)";
    c.beginPath(); c.ellipse(x + r * 0.36, y + r * 0.2, r * 0.07, r * 0.2, -0.5, 0, TAU); c.fill();

    const cap = c.createLinearGradient(x - r * 0.3, 0, x + r * 0.3, 0);
    cap.addColorStop(0, "#fff0b8");
    cap.addColorStop(1, "#8a6618");
    c.fillStyle = cap;
    c.fillRect(x - r * 0.26, y - r * 1.2, r * 0.52, r * 0.3);
  }

  function gift(c, x, y, w, h, color, dark, ribbon) {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, color);
    g.addColorStop(1, dark);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.fillRect(x - 4, y - 9, w + 8, 13);
    c.fillStyle = "rgba(0,0,0,.2)";
    c.fillRect(x, y + 4, w, 4);
    c.fillStyle = ribbon;
    c.fillRect(x + w / 2 - 6, y - 9, 12, h + 9);
    c.strokeStyle = ribbon;
    c.lineWidth = 6;
    c.beginPath();
    c.ellipse(x + w / 2 - 13, y - 17, 14, 7, 0.4, 0, TAU);
    c.ellipse(x + w / 2 + 13, y - 17, 14, 7, -0.4, 0, TAU);
    c.stroke();
    snowDab(c, x + w * 0.25, y - 9, w * 0.25);
  }

  const halfAt = y => 14 + 292 * Math.pow(clamp((y - 55) / 840, 0, 1), 0.9);

  function buildTree(scale) {
    const layer = canvasOf(T.w * scale, T.h * scale);
    const c = layer.getContext("2d");
    c.setTransform(scale, 0, 0, scale, -T.left * scale, -T.top * scale);
    c.lineCap = "round";
    const rnd = seeded(2027);

    // ствол с корой
    const tr = c.createLinearGradient(-34, 0, 34, 0);
    tr.addColorStop(0, "#2c180c");
    tr.addColorStop(0.38, "#714626");
    tr.addColorStop(1, "#241208");
    c.fillStyle = tr;
    c.beginPath();
    c.moveTo(-22, 780); c.lineTo(22, 780); c.lineTo(36, 990); c.lineTo(-36, 990);
    c.fill();
    c.strokeStyle = "rgba(20,8,2,.55)";
    c.lineWidth = 2;
    for (let k = 0; k < 26; k++) {
      const x = -28 + rnd() * 56, y = 850 + rnd() * 125;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd() * 5 - 2, y + 9 + rnd() * 20); c.stroke();
    }

    // тёмная глубина кроны из коротких веточек
    for (let y = 130; y <= 840; y += 24) {
      const hw = halfAt(y) * 0.55;
      for (let x = -hw; x <= hw; x += 25) {
        const dir = x < 0 ? -1 : 1;
        const sx = x + rnd() * 14 - 7, sy = y + rnd() * 18 - 9;
        twig(c, rnd, [sx - dir * 18, sy - 22], [sx, sy], [sx + dir * 28, sy + 14], 14, 1.15);
      }
    }

    // ярусы лап снизу вверх
    const ROWS = 19;
    for (let row = 0; row < ROWS; row++) {
      const f = row / (ROWS - 1);
      const y = 848 - f * 735 + (rnd() - 0.5) * 12;
      const hw = halfAt(y);
      const count = Math.max(2, Math.round(7.4 - f * 5));
      const order = [];
      for (let k = 0; k < count; k++) {
        order.push(clamp(-1 + (2 * k) / (count - 1) + (rnd() - 0.5) * 0.3, -1.04, 1.04));
      }
      order.sort((p, q) => Math.abs(q) - Math.abs(p));

      order.forEach(k => {
        const size = 1.04 - f * 0.52;
        const reach = k * hw * (0.8 + rnd() * 0.22);
        const mid = 1 - Math.min(1, Math.abs(k));
        const droop = 20 + mid * 34 + rnd() * 18;
        const a = [reach * 0.08, y - 46 * (1 - f * 0.4)];
        const b = [reach * 0.52, y + droop];
        const d = [reach, y + droop * 0.5 - 8 - rnd() * 8];
        shade(c, reach * 0.62, y + droop + 12, 75 * size, 30 * size, 0.5);
        bough(c, rnd, a, b, d, 19 + f * 7 + mid * 3 + rnd() * 5, size);
        if (rnd() < 0.46) snowOn(c, rnd, a, b, d, size);
      });
    }
    // макушка
    for (let k = 0; k < 5; k++) {
      const y = 150 - k * 22, w = 44 - k * 8;
      [-1, 1].forEach(v => twig(c, rnd, [0, y - 22], [v * w * 0.6, y], [v * w, y + 4], 28, 0.8));
    }
    twig(c, rnd, [0, 120], [1, 85], [0, 46], 30, 0.75);

    // объём: холодная тень справа, лунный свет слева, тёплое свечение внутри
    c.save();
    c.globalCompositeOperation = "source-atop";
    const vol = c.createLinearGradient(-300, 0, 300, 0);
    vol.addColorStop(0, "rgba(140,200,235,.13)");
    vol.addColorStop(0.42, "rgba(0,0,0,0)");
    vol.addColorStop(1, "rgba(2,10,34,.5)");
    c.fillStyle = vol;
    c.fillRect(T.left, T.top, T.w, T.h);
    const warm = c.createRadialGradient(-20, 600, 20, -20, 600, 360);
    warm.addColorStop(0, "rgba(255,170,60,.13)");
    warm.addColorStop(1, "rgba(255,170,60,0)");
    c.fillStyle = warm;
    c.fillRect(T.left, T.top, T.w, T.h);
    c.restore();

    // гирлянда: тонкий провод и тёплые лампочки
    const swags = [
      [[-258, 770], [10, 900], [248, 700]],
      [[-212, 612], [6, 730], [196, 548]],
      [[-160, 455], [8, 560], [142, 396]],
      [[-108, 312], [4, 392], [92, 262]],
      [[-62, 196], [2, 250], [50, 164]]
    ];
    lamps = [];
    swags.forEach(([a, b, d], s) => {
      c.strokeStyle = "rgba(8,30,18,.75)";
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.quadraticCurveTo(b[0], b[1], d[0], d[1]);
      c.stroke();
      const total = 20 - s * 3;
      for (let k = 0; k <= total; k++) {
        const p = bez(a, b, d, k / total);
        const x = p[0] + rnd() * 5 - 2.5, y = p[1] + 4 + rnd() * 5;
        const hue = rnd() < 0.8 ? 40 : [352, 204][k % 2];
        c.fillStyle = `hsl(${hue},100%,80%)`;
        c.beginPath(); c.ellipse(x, y, 3, 4.4, 0, 0, TAU); c.fill();
        lamps.push({ x, y, hue, ph: rnd() * TAU, sp: 0.8 + rnd() * 1.8 });
      }
    });

    // шары: насыщенные, разного размера
    const C = [
      ["#c8142c", "#3d0009"], ["#d9a62e", "#4f3000"],
      ["#b3112a", "#35000a"], ["#c9d4e4", "#46546e"], ["#1f5fae", "#041a44"]
    ];
    [
      [-228, 808, 22], [-118, 842, 17], [22, 868, 23], [150, 826, 18], [236, 778, 15],
      [-160, 728, 18], [-46, 760, 25], [98, 742, 19], [-196, 666, 15], [196, 656, 21],
      [-92, 640, 20], [52, 612, 23], [150, 590, 14], [-138, 540, 18], [-8, 524, 16],
      [112, 484, 21], [-76, 462, 22], [34, 424, 15], [-108, 394, 13], [70, 342, 19],
      [-48, 330, 16], [8, 268, 18], [-58, 238, 12], [46, 206, 13], [-14, 168, 14], [10, 112, 10]
    ].forEach(([x, y, r], i) => bauble(c, x, y, r, C[i % C.length][0], C[i % C.length][1]));

    // подарки и сугроб у ствола
    gift(c, -178, 928, 82, 62, "#c9283c", "#6d0f1c", "#e9c25a");
    gift(c, -94, 950, 52, 42, "#31619f", "#12294f", "#e8eef8");
    gift(c, 62, 942, 88, 52, "#1f7d50", "#093f26", "#e9c25a");
    gift(c, 148, 956, 50, 38, "#9c3a6e", "#521539", "#e8eef8");
    for (let k = -4; k <= 4; k++) snowDab(c, k * 42 + (rnd() - 0.5) * 20, 996 - Math.abs(k) * 2, 58);

    return layer;
  }

  const glows = {};
  function glow(hue) {
    if (glows[hue]) return glows[hue];
    const cn = canvasOf(64, 64), c = cn.getContext("2d");
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `hsla(${hue},100%,94%,1)`);
    g.addColorStop(0.16, `hsla(${hue},100%,70%,.8)`);
    g.addColorStop(0.42, `hsla(${hue},100%,58%,.2)`);
    g.addColorStop(1, `hsla(${hue},100%,55%,0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    return (glows[hue] = cn);
  }

  function drawStar(x, y, r, t) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * (2.2 + pulse * 0.4));
    g.addColorStop(0, "rgba(255,240,160,.85)");
    g.addColorStop(0.35, "rgba(255,220,110,.28)");
    g.addColorStop(1, "rgba(255,220,110,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 2.7, 0, TAU); ctx.fill();
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.45 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    const s = ctx.createLinearGradient(x, y - r, x, y + r);
    s.addColorStop(0, "#fff6bd");
    s.addColorStop(1, "#f2ad22");
    ctx.fillStyle = s;
    ctx.fill();
  }

  // =====================================================
  //  ЗДАНИЕ «МИРАС» (мультяшное, нарисовано кодом)
  //  свои координаты: x = 0…1000, y = 0…420 (низ — земля)
  // =====================================================
  const B = { w: 1000, h: 420 };
  let houseLayer = null, house = { x: 0, y: 0, s: 1 };
  let houseLamps = [];
  const INK = "#18213f";

  function box(c, x, y, w, h, fill, r = 0, line = 2.5) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); }
  }

  // пухлая снежная шапка с «каплями»
  function snowCap(c, rnd, x, y, w, t) {
    c.beginPath();
    c.moveTo(x - 4, y + 3);
    c.quadraticCurveTo(x - 2, y - t, x + 10, y - t);
    c.lineTo(x + w - 10, y - t);
    c.quadraticCurveTo(x + w + 2, y - t, x + w + 4, y + 3);
    for (let px = x + w + 4; px > x - 4;) {
      const step = Math.min(px - (x - 4), 14 + rnd() * 22);
      c.quadraticCurveTo(px - step / 2, y + 2 + rnd() * t * 1.1, px - step, y + 3);
      px -= step;
    }
    c.fillStyle = "#f4f8ff";
    c.fill();
  }

  function windowAt(c, rnd, x, y, w, h) {
    box(c, x - 3, y - 3, w + 6, h + 6, "#eef1f8", 3, 2);
    const lit = rnd() < 0.72;
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, lit ? "#fff0a8" : "#5f7fb8");
    g.addColorStop(1, lit ? "#ffb347" : "#2b3f6e");
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.fillStyle = "#eef1f8";
    c.fillRect(x + w / 2 - 1.5, y, 3, h);
    c.fillRect(x, y + h * 0.34, w, 3);
    if (lit && rnd() < 0.3) {            // ёлочка в окне
      c.fillStyle = "#1f6b45";
      c.beginPath();
      c.moveTo(x + w * 0.28, y + h * 0.5);
      c.lineTo(x + w * 0.48, y + h);
      c.lineTo(x + w * 0.08, y + h);
      c.fill();
    }
    c.fillStyle = "#f4f8ff";
    c.beginPath(); c.ellipse(x + w / 2, y + h + 4, w / 2 + 4, 3.5, 0, 0, TAU); c.fill();
  }

  function garland(c, x0, x1, y, n, sag) {
    const step = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const a = [x0 + i * step, y], m = [x0 + (i + 0.5) * step, y + sag * 2], d = [x0 + (i + 1) * step, y];
      c.lineCap = "round";
      c.strokeStyle = "#1d5c3a"; c.lineWidth = 6;
      c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(m[0], m[1], d[0], d[1]); c.stroke();
      [0.2, 0.5, 0.8].forEach((t, k) => {
        const p = bez(a, m, d, t), hue = [44, 355, 200, 120][(i * 3 + k) % 4];
        c.fillStyle = `hsl(${hue},95%,68%)`;
        c.beginPath(); c.arc(p[0], p[1] + 4, 3.2, 0, TAU); c.fill();
        houseLamps.push({ x: p[0], y: p[1] + 4, hue, ph: i * 1.7 + k * 2.1 });
      });
      c.fillStyle = "#e0283c";            // бантик
      c.beginPath(); c.arc(a[0], a[1], 5, 0, TAU); c.fill();
    }
  }

  function roofSign(c, rnd, cx, text, w) {
    c.fillStyle = INK;
    c.fillRect(cx - w * 0.32, 72, 6, 26);
    c.fillRect(cx + w * 0.32, 72, 6, 26);
    box(c, cx - w / 2, 28, w, 50, "#b3202f", 12, 3);
    c.strokeStyle = "#f4c95d"; c.lineWidth = 3;
    c.strokeRect(cx - w / 2 + 7, 35, w - 14, 36);
    c.fillStyle = "#fff6d6";
    c.font = "900 34px Nunito, system-ui, sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, cx, 55);
    snowCap(c, rnd, cx - w / 2, 29, w, 8);
  }

  function buildHouse(scale) {
    const layer = canvasOf(B.w * scale, B.h * scale);
    const c = layer.getContext("2d");
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.lineJoin = "round";
    const rnd = seeded(77);
    houseLamps = [];

    // стены
    const wall = c.createLinearGradient(0, 100, 0, 420);
    wall.addColorStop(0, "#66708f");
    wall.addColorStop(1, "#454d6d");
    box(c, 14, 100, 972, 316, wall, 4, 3);

    // три верхних этажа: белые колонны и окна между ними
    for (let i = 0; i <= 14; i++) {
      const x = 28 + i * 67.3;
      if (i < 14) [124, 178, 232].forEach(y => windowAt(c, rnd, x + 21, y, 34, 40));
      box(c, x - 2, 116, 13, 164, "#f1f2f7", 2, 1.8);
      box(c, x - 6, 112, 21, 9, "#ffffff", 2, 1.8);
      box(c, x - 6, 275, 21, 9, "#ffffff", 2, 1.8);
    }

    // карниз крыши и пояс над первым этажом
    box(c, 4, 94, 992, 18, "#f6f6fa", 4);
    for (let x = 16; x < 986; x += 18) { c.fillStyle = "#c3c8da"; c.fillRect(x, 104, 8, 6); }
    box(c, 8, 284, 984, 14, "#f6f6fa", 3);
    snowCap(c, rnd, 4, 96, 992, 11);

    // первый этаж
    [44, 130, 216, 736, 822, 908].forEach(x => windowAt(c, rnd, x, 322, 46, 58));

    // стеклянный вход
    const glass = c.createLinearGradient(290, 250, 710, 416);
    glass.addColorStop(0, "#1b2f55");
    glass.addColorStop(0.45, "#3f6a9c");
    glass.addColorStop(0.55, "#233b66");
    glass.addColorStop(1, "#101d3b");
    box(c, 290, 258, 420, 158, glass, 3, 3.5);
    c.strokeStyle = "rgba(190,220,255,.4)"; c.lineWidth = 2;
    for (let x = 332; x < 710; x += 42) { c.beginPath(); c.moveTo(x, 260); c.lineTo(x, 416); c.stroke(); }
    [298, 338, 378].forEach(y => { c.beginPath(); c.moveTo(292, y); c.lineTo(708, y); c.stroke(); });
    c.fillStyle = "rgba(255,255,255,.12)";
    c.beginPath(); c.moveTo(330, 260); c.lineTo(390, 260); c.lineTo(322, 414); c.lineTo(292, 414); c.lineTo(292, 348); c.fill();

    // дверь, таблички и вывеска над входом
    const door = c.createLinearGradient(0, 348, 0, 416);
    door.addColorStop(0, "#ffe08a"); door.addColorStop(1, "#d9822b");
    box(c, 366, 348, 66, 68, door, 3);
    c.fillStyle = INK; c.fillRect(397, 348, 4, 68);
    [312, 446].forEach(x => {
      box(c, x, 338, 42, 28, "#27b4e8", 3, 2);
      c.fillStyle = "#fff"; c.fillRect(x + 6, 346, 30, 3); c.fillRect(x + 10, 354, 22, 3);
    });
    box(c, 282, 248, 436, 16, "#2c3558", 3);
    snowCap(c, rnd, 282, 251, 436, 9);

    // венок на двери
    c.strokeStyle = "#23804c"; c.lineWidth = 9;
    c.beginPath(); c.arc(399, 332, 13, 0, TAU); c.stroke();
    c.fillStyle = "#e0283c";
    c.beginPath(); c.arc(399, 345, 5, 0, TAU); c.fill();

    // флаг Казахстана
    c.fillStyle = "#dfe4f0"; c.fillRect(292, 160, 4, 90);
    c.beginPath();
    c.moveTo(296, 163);
    c.bezierCurveTo(318, 154, 336, 174, 362, 164);
    c.lineTo(362, 201);
    c.bezierCurveTo(336, 211, 318, 191, 296, 200);
    c.closePath();
    c.fillStyle = "#18b4d4"; c.fill();
    c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    c.fillStyle = c.strokeStyle = "#ffd447";
    c.beginPath(); c.arc(331, 180, 7, 0, TAU); c.fill();
    c.lineWidth = 1.6;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      c.beginPath();
      c.moveTo(331 + Math.cos(a) * 9, 180 + Math.sin(a) * 9);
      c.lineTo(331 + Math.cos(a) * 12.5, 180 + Math.sin(a) * 12.5);
      c.stroke();
    }
    c.beginPath(); c.moveTo(318, 192); c.quadraticCurveTo(331, 201, 344, 192); c.lineWidth = 2.5; c.stroke();
    c.fillRect(300, 164, 4, 34);

    // новогоднее украшение фасада
    garland(c, 14, 986, 114, 12, 9);
    garland(c, 14, 282, 299, 3, 8);
    garland(c, 718, 986, 299, 3, 8);
    garland(c, 290, 710, 266, 5, 8);

    // вывески на крыше (по бокам, чтобы ёлка их не закрывала)
    roofSign(c, rnd, 205, "МИРАС", 190);
    roofSign(c, rnd, 795, "2027", 150);

    // лёгкая ночная дымка, чтобы здание было «на заднем плане»
    c.globalCompositeOperation = "source-atop";
    c.fillStyle = "rgba(22,40,96,.16)";
    c.fillRect(0, 0, B.w, B.h);
    return layer;
  }

  function drawHouse(t) {
    ctx.drawImage(houseLayer, house.x, house.y, B.w * house.s, B.h * house.s);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const r = Math.max(3.5, 13 * house.s);
    for (const l of houseLamps) {
      ctx.globalAlpha = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + l.ph), 2);
      ctx.drawImage(glow(l.hue), house.x + l.x * house.s - r, house.y + l.y * house.s - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  // =====================================================
  //  НОВОГОДНЕЕ: салют, упряжка Санты, ёлочки, фонари, снеговики
  // =====================================================
  function drawFireworks(t) {
    if (calm) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    [[0.17, 0.16, 5.2, 0], [0.74, 0.1, 6.4, 2.1], [0.34, 0.07, 7.8, 4.3]].forEach(([fx, fy, every, shift], i) => {
      const n = Math.floor((t + shift) / every);
      const p = ((t + shift) % every) / 1.7;
      if (p > 1) return;
      const x = W * (fx + 0.05 * Math.sin(n * 7.3 + i)), y = H * (fy + 0.03 * Math.cos(n * 3.1));
      const R = Math.min(W, H) * 0.11 * (1 - Math.pow(1 - p, 3));
      const hue = (n * 97 + i * 130) % 360;
      ctx.globalAlpha = 1 - p;
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * TAU, rr = R * (k % 2 ? 1 : 0.68);
        const s = 11 * (1 - p * 0.5);
        ctx.drawImage(glow(hue), x + Math.cos(a) * rr - s / 2, y + Math.sin(a) * rr + p * p * 16 - s / 2, s, s);
      }
    });
    ctx.restore();
  }

  function oval(x, y, rx, ry, color, rot = 0) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fill();
  }
  function stroke(color, width, pts) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
  }
  function tri(color, a, b, c) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.fill();
  }

  function drawSleigh(t) {
    const every = calm ? 60 : 17;
    const p = ((t + 15) % every) / 9;
    if (p > 1) return;
    const k = clamp(W / 700, 0.6, 1);
    const x = -190 * k + p * (W + 400 * k);
    const y = H * 0.15 + Math.sin(p * 9) * H * 0.025;
    for (let i = 1; i < 16; i++) {        // звёздный след
      ctx.globalAlpha = (1 - i / 16) * (0.5 + 0.5 * Math.sin(t * 9 + i * 2));
      ctx.drawImage(glow(46), x - 55 * k - i * 9 * k, y + Math.sin(i + t * 4) * 5, 11, 11);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    // сани и Санта
    stroke("#f4c95d", 3, [[-48, 18], [-6, 18], [3, 12]]);
    tri("#c32232", [-46, -4], [-2, 0], [-38, 14]);
    tri("#c32232", [-38, 14], [-2, 0], [-6, 14]);
    oval(-40, -8, 10, 11, "#8a5a2b");
    oval(-22, -6, 9, 10, "#d62839");
    oval(-21, -19, 6, 6, "#ffd9bd");
    oval(-19, -14, 7, 6, "#fff");
    tri("#d62839", [-28, -21], [-15, -23], [-32, -33]);
    oval(-32, -33, 3, 3, "#fff");
    // два оленя
    [28, 82].forEach((dx, i) => {
      const run = Math.sin(t * 11 + i * 2) * 5;
      stroke("#7b4a2a", 3, [[dx - 9, 4], [dx - 16 - run, 17]]);
      stroke("#7b4a2a", 3, [[dx - 4, 5], [dx - 6 + run, 18]]);
      stroke("#7b4a2a", 3, [[dx + 9, 4], [dx + 16 + run, 15]]);
      stroke("#7b4a2a", 3, [[dx + 6, 5], [dx + 9 - run, 18]]);
      oval(dx, 1, 15, 7, "#9a6136");
      stroke("#9a6136", 7, [[dx + 10, -1], [dx + 17, -12]]);
      oval(dx + 20, -13, 7, 5, "#9a6136", 0.25);
      stroke("#e6c28b", 2, [[dx + 17, -17], [dx + 13, -28], [dx + 8, -29]]);
      stroke("#e6c28b", 2, [[dx + 14, -23], [dx + 19, -29]]);
      if (i) oval(dx + 27, -12, 2.8, 2.8, "#ff3b3b");
    });
    stroke("rgba(244,201,93,.9)", 1.5, [[-6, 0], [30, -2], [84, -2]]);
    ctx.restore();
  }

  function snowyPine(x, y, h) {
    ctx.fillStyle = "#4a2c18";
    ctx.fillRect(x - h * 0.04, y - h * 0.12, h * 0.08, h * 0.12);
    for (let i = 0; i < 4; i++) {
      const base = y - h * (0.1 + i * 0.19), w = h * (0.3 - i * 0.052);
      tri(i % 2 ? "#1c5a41" : "#174d39", [x - w, base], [x + w, base], [x, base - h * 0.34]);
      stroke("#eef5ff", Math.max(2, h * 0.03), [[x - w * 0.9, base - 1], [x - w * 0.45, base - h * 0.03], [x, base - 1], [x + w * 0.5, base - h * 0.03], [x + w * 0.9, base - 1]]);
    }
  }

  function lantern(x, y, h, t) {
    ctx.globalAlpha = 0.75 + 0.1 * Math.sin(t * 3 + x);
    ctx.drawImage(glow(42), x - h * 0.42, y - h * 1.38, h * 0.84, h * 0.84);
    ctx.globalAlpha = 1;
    stroke("#141b33", Math.max(2.5, h * 0.05), [[x, y], [x, y - h * 0.86]]);
    ctx.fillStyle = "#ffe29a";
    ctx.fillRect(x - h * 0.08, y - h * 1.04, h * 0.16, h * 0.18);
    tri("#141b33", [x - h * 0.12, y - h * 1.03], [x + h * 0.12, y - h * 1.03], [x, y - h * 1.14]);
    oval(x, y, h * 0.14, h * 0.035, "#f4f8ff");
  }

  function snowman(x, y, s, t, dir) {
    oval(x, y, s * 0.46, s * 0.09, "rgba(28,52,110,.3)");
    [[0.3, 0.31], [0.72, 0.23], [1.06, 0.17]].forEach(([up, r]) => {
      const g = ctx.createRadialGradient(x - s * r * 0.35, y - s * (up + r * 0.35), 1, x, y - s * up, s * r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(1, "#b9cdf0");
      oval(x, y - s * up, s * r, s * r, g);
    });
    // руки (одна машет)
    const wave = Math.sin(t * 3) * 0.08;
    stroke("#6b3f1f", s * 0.035, [[x - dir * s * 0.18, y - s * 0.76], [x - dir * s * 0.42, y - s * 0.66]]);
    stroke("#6b3f1f", s * 0.035, [[x + dir * s * 0.18, y - s * 0.76], [x + dir * s * 0.43, y - s * (0.96 + wave)]]);
    oval(x - s * 0.06, y - s * 1.11, s * 0.025, s * 0.025, "#16203c");
    oval(x + s * 0.06, y - s * 1.11, s * 0.025, s * 0.025, "#16203c");
    tri("#ff8a2a", [x, y - s * 1.08], [x, y - s * 1.02], [x + dir * s * 0.17, y - s * 1.04]);
    stroke("#d62839", s * 0.085, [[x - s * 0.13, y - s * 0.92], [x, y - s * 0.89], [x + s * 0.13, y - s * 0.92]]);
    stroke("#d62839", s * 0.07, [[x - dir * s * 0.09, y - s * 0.91], [x - dir * s * 0.13, y - s * 0.7]]);
    [0.79, 0.68].forEach(u => oval(x, y - s * u, s * 0.028, s * 0.028, "#16203c"));
    tri("#d62839", [x - s * 0.15, y - s * 1.19], [x + s * 0.15, y - s * 1.19], [x - dir * s * 0.2, y - s * 1.43]);
    oval(x - dir * s * 0.2, y - s * 1.43, s * 0.05, s * 0.05, "#fff");
    stroke("#fff", s * 0.065, [[x - s * 0.15, y - s * 1.19], [x + s * 0.15, y - s * 1.19]]);
  }

  // =====================================================
  //  РАЗМЕРЫ
  // =====================================================
  let W = 0, H = 0, dpr = 1, TS = 1, girlH = 0, treeX = 0, treeBase = 0, builtAt = 0;

  function layout() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    TS = Math.min((H * 0.72) / 1000, (W * (W < 600 ? 0.232 : 0.215)) / 300);
    girlH = Math.min(H * 0.37, W * 0.37);
    treeX = W / 2;
    treeBase = H * 0.80;
    house.s = (W * (W < 600 ? 1.0 : 0.97)) / B.w;
    house.x = (W - B.w * house.s) / 2;
    house.y = H * 0.665 - B.h * house.s;     // низ здания — на снежном горизонте
    houseLayer = buildHouse(house.s * dpr);

    if (Math.abs(TS * dpr - builtAt) > 0.004) {   // не перерисовываем ёлку зря
      builtAt = TS * dpr;
      treeLayer = buildTree(builtAt);
    }
  }
  layout();
  if (document.fonts) document.fonts.ready.then(() => {
    if (W) houseLayer = buildHouse(house.s * dpr);
  });
  if ("ResizeObserver" in window) new ResizeObserver(layout).observe(stage);
  else window.addEventListener("resize", layout);

  // =====================================================
  //  ФОН: снежная поляна и следы
  // =====================================================
  const prints = [];

  function drawGround() {
    const cy = H * 0.775;
    ctx.save();
    ctx.translate(W / 2, cy);
    ctx.scale(1, (H * 0.22) / (W * 0.5));
    const g = ctx.createRadialGradient(0, -W * 0.08, 0, 0, 0, W * 0.5);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(222,234,255,.97)");
    g.addColorStop(0.82, "rgba(168,190,235,.75)");
    g.addColorStop(1, "rgba(130,155,215,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, W * 0.5, 0, TAU); ctx.fill();
    ctx.restore();

    // тёплый свет от ёлки на снегу
    ctx.save();
    ctx.translate(treeX, treeBase);
    ctx.scale(1, 0.26);
    const w = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.3);
    w.addColorStop(0, "rgba(255,196,90,.34)");
    w.addColorStop(1, "rgba(255,196,90,0)");
    ctx.fillStyle = w;
    ctx.beginPath(); ctx.arc(0, 0, W * 0.3, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawPrints(t) {
    while (prints.length && t - prints[0].t > 7) prints.shift();
    for (const p of prints) {
      ctx.fillStyle = `rgba(88,112,170,${0.24 * (1 - (t - p.t) / 7)})`;
      ctx.beginPath();
      ctx.ellipse(p.u * W, p.v * H, girlH * 0.028 * p.s, girlH * 0.011 * p.s, 0, 0, TAU);
      ctx.fill();
    }
  }

  // =====================================================
  //  ДВИЖЕНИЕ
  // =====================================================
  function pose(g, t) {
    const beat = t / STEP + g.offset;
    const n = Math.floor(beat);
    const p = beat - n;

    // по кругу идём не «скользя»: быстрее в шаге, медленнее на опоре
    const travel = n + 0.3 * p + 0.7 * smooth(clamp(p / 0.72, 0, 1)) - g.offset;
    const th = (travel * STEP / LAP) * TAU + (g.i * TAU) / GIRLS.length;

    const side = n % 2 ? -1 : 1;
    const air = p < 0.72 ? Math.sin((p / 0.72) * Math.PI) : 0;  // шаг
    const land = p >= 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) : 0; // мягкая посадка

    let lift = air * 0.022 * MOVE;
    let sy = 1 + air * 0.006 * MOVE - land * 0.014 * MOVE;

    // прыжок по нажатию: присела → взлетела → приземлилась
    let jumpTilt = 0;
    const j = t - g.jumpAt;
    if (j >= 0 && j < 1.05) {
      if (j < 0.2) sy -= 0.07 * Math.sin((j / 0.2) * Math.PI / 2);
      else if (j < 0.78) {
        const q = (j - 0.2) / 0.58;
        lift += 4 * q * (1 - q) * 0.15;
        sy += 0.025 * Math.sin(q * Math.PI) - 0.07 * Math.max(0, 1 - q * 5);
        jumpTilt = Math.sin(q * Math.PI) * 0.02;
      } else {
        const q = (j - 0.78) / 0.27;
        sy -= 0.065 * Math.sin(q * Math.PI);
      }
    }

    const w = (beat * Math.PI);           // период покачивания — два шага
    return {
      th, n, side, lift, sy,
      lean: Math.sin(w) * 0.030 * MOVE + jumpTilt,           // наклон всего тела
      hip: Math.sin(w - 0.25) * 0.016 * MOVE,                // бёдра
      head: -Math.sin(w - 0.45) * 0.012 * MOVE,              // голова держит равновесие
      hem: Math.sin(w - 1.15) * 0.028 * MOVE,                // подол запаздывает
      flare: (Math.abs(Math.cos(w - 0.9)) * 0.018 + lift * 0.22) * MOVE
    };
  }

  // гнём картинку горизонтальными полосками в отдельном буфере:
  // полоски стыкуются точно по пикселям, поэтому швов не видно
  function warp(g, m, shade) {
    const b = g.buf.getContext("2d");
    const iw = g.pic.naturalWidth, ih = g.pic.naturalHeight;
    b.globalCompositeOperation = "source-over";
    b.clearRect(0, 0, g.buf.width, g.buf.height);
    const SL = 4;
    for (let y = 0; y < ih; y += SL) {
      const h = Math.min(SL, ih - y);
      const u = 1 - (y + h / 2) / ih;      // 0 — ступни, 1 — макушка
      const dx = ih * (
        m.lean * Math.pow(u, 1.25) +
        m.hip * bell(u, 0.46, 0.2) +
        m.head * bell(u, 0.88, 0.17) +
        m.hem * bell(u, 0.29, 0.13)
      );
      const wd = iw * (1 + m.flare * bell(u, 0.3, 0.14));
      b.drawImage(g.pic, 0, y, iw, h, PAD + dx - (wd - iw) / 2, y, wd, h);
    }
    if (shade > 0.01) {                    // дальние — чуть в ночной дымке
      b.globalCompositeOperation = "source-atop";
      b.fillStyle = `rgba(20,38,92,${shade})`;
      b.fillRect(0, 0, g.buf.width, g.buf.height);
    }
  }

  function place(g, t) {
    const m = pose(g, t);
    const s = Math.sin(m.th), c = Math.cos(m.th);
    const depth = (s + 1) / 2;
    const sc = 0.80 + 0.31 * depth;
    return {
      g, m, s, depth, sc,
      x: W / 2 + W * 0.39 * c,
      y: H * 0.755 + H * 0.15 * s,
      h: girlH * sc
    };
  }

  function drawGirl(o) {
    const { g, m, x, y, h, depth } = o;
    if (!g.buf) return;

    // тень остаётся на снегу и уменьшается, когда ноги отрываются
    const k = 1 - clamp(m.lift * 3.2, 0, 0.55);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.22);
    const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.24 * k);
    sh.addColorStop(0, `rgba(22,38,84,${0.5 * k})`);
    sh.addColorStop(1, "rgba(22,38,84,0)");
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(0, 0, h * 0.24 * k, 0, TAU); ctx.fill();
    ctx.restore();

    warp(g, m, (1 - depth) * 0.26);
    const px = h / g.pic.naturalHeight;
    const dw = g.buf.width * px;
    const sx = 1 + (1 - m.sy) * 0.5;       // объём сохраняется при приседании
    ctx.save();
    ctx.translate(x, y - m.lift * h);
    ctx.scale(sx, m.sy);
    ctx.drawImage(g.buf, -dw / 2, -h, dw, h);
    ctx.restore();

    const half = g.pic.naturalWidth * px / 2;
    g.box = { x0: x - half * 0.85, x1: x + half * 0.85, y0: y - h - m.lift * h, y1: y + 22 };
  }

  function pill(x, y, text, fs, bg, fg, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${fs}px Nunito, system-ui, sans-serif`;
    const w = ctx.measureText(text).width + fs * 1.4;
    const hh = fs * 1.8;
    const cx = clamp(x, w / 2 + 4, W - w / 2 - 4);
    ctx.beginPath();
    const r = hh / 2, x0 = cx - w / 2, y0 = y - hh / 2;
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + w, y0, x0 + w, y0 + hh, r);
    ctx.arcTo(x0 + w, y0 + hh, x0, y0 + hh, r);
    ctx.arcTo(x0, y0 + hh, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + w, y0, r);
    ctx.fillStyle = bg;
    ctx.shadowColor = "rgba(0,0,0,.3)";
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#f4c95d";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, y + 1);
    ctx.restore();
  }

  // =====================================================
  //  КАДР
  // =====================================================
  let order = [];

  function render(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawFireworks(t);
    drawHouse(t);
    drawSleigh(t);
    drawGround();
    snowyPine(W * 0.045, H * 0.69, H * 0.19);
    snowyPine(W * 0.955, H * 0.69, H * 0.19);
    lantern(W * 0.17, H * 0.665, H * 0.13, t);
    lantern(W * 0.83, H * 0.665, H * 0.13, t);
    drawPrints(t);

    order = GIRLS.map(g => place(g, t)).sort((a, b) => a.s - b.s);

    // новый шаг — оставляем след на снегу
    order.forEach(o => {
      if (o.g.lastN !== undefined && o.g.lastN !== o.m.n) {
        prints.push({ u: (o.x + o.m.side * o.h * 0.04) / W, v: o.y / H, s: o.sc, t });
      }
      o.g.lastN = o.m.n;
    });

    const fs = clamp(W * 0.019, 10, 14);
    const nameTag = o => pill(o.x, o.y + fs * 1.25, o.g.name,
      fs * (0.9 + 0.15 * o.depth), "rgba(200,28,48,.92)", "#fff", 1);

    const back = order.filter(o => o.s < 0);
    back.forEach(drawGirl);
    back.forEach(nameTag);

    // тень ёлки + ёлка
    ctx.save();
    ctx.translate(treeX, treeBase);
    ctx.scale(1, 0.17);
    const ts = ctx.createRadialGradient(0, 0, 0, 0, 0, 320 * TS);
    ts.addColorStop(0, "rgba(24,45,90,.55)");
    ts.addColorStop(1, "rgba(24,45,90,0)");
    ctx.fillStyle = ts;
    ctx.beginPath(); ctx.arc(0, 0, 320 * TS, 0, TAU); ctx.fill();
    ctx.restore();

    const top = treeBase - 1000 * TS;
    ctx.drawImage(treeLayer, treeX + T.left * TS, top + T.top * TS, T.w * TS, T.h * TS);

    // мерцающие огоньки
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const r = Math.max(5, 24 * TS);
    for (const l of lamps) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * l.sp + l.ph), 2);
      ctx.drawImage(glow(l.hue), treeX + l.x * TS - r, top + l.y * TS - r, r * 2, r * 2);
    }
    ctx.restore();
    drawStar(treeX, top + 38 * TS, Math.max(10, 46 * TS), t);

    const front = order.filter(o => o.s >= 0);
    front.forEach(drawGirl);

    // снеговики по углам, перед хороводом
    const man = Math.min(H * 0.13, W * 0.12);
    snowman(W * 0.085, H * 0.955, man, t, 1);
    snowman(W * 0.915, H * 0.955, man * 0.9, t + 1.3, -1);

    // имена ближних и реплики — поверх
    front.forEach(nameTag);
    order.forEach(o => {
      const left = o.g.sayUntil - t;
      if (left > 0) {
        pill(o.x, Math.max(18, o.y - o.h * (1 + o.m.lift) - 18), o.g.say, fs * 1.1, "#fffdf5", "#2a1020",
             clamp(Math.min(left * 4, (2.6 - left) * 6), 0, 1));
      }
    });
  }

  // ---------- нажатия ----------
  function hit(e) {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = order.length - 1; i >= 0; i--) {   // сначала ближние
      const o = order[i], b = o.g.box;
      if (!b || x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
      // за ёлкой нажать нельзя
      if (o.s < 0) {
        const ty = (y - (treeBase - 1000 * TS)) / TS;
        if (ty > 40 && ty < 930 && Math.abs(x - treeX) < halfAt(ty) * TS) return null;
      }
      return o.g;
    }
    return null;
  }

  let clock = 0;
  let visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; }).observe(stage);
  }
  cv.addEventListener("pointerdown", e => {
    const g = hit(e);
    if (!g) return;
    if (clock - g.jumpAt > 1.05) g.jumpAt = clock;
    g.sayUntil = clock + 2.6;
  });
  cv.addEventListener("pointermove", e => { cv.style.cursor = hit(e) ? "pointer" : "default"; });

  function frame(ms) {
    clock = ms / 1000;
    if (treeLayer && visible) render(clock);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

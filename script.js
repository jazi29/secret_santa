// ================== Участницы ==================
const NAMES = ["Жазира", "Айгерим", "Акерке", "Асель", "Казына"];

// Цвета секторов (красный, зелёный, золотой, синий, малиновый)
const COLORS = ["#d62839", "#1b7f4b", "#e0a526", "#2c5fa8", "#a8326b"];

// ================== Элементы ==================
const wheel = document.getElementById("wheel");
const ctx = wheel.getContext("2d");
const spinBtn = document.getElementById("spin");
const meSelect = document.getElementById("me");
const hint = document.getElementById("hint");
const pointer = document.querySelector(".pointer");
const hubBtn = document.getElementById("hub");
const modal = document.getElementById("modal");
const resName = document.getElementById("resName");
const closeBtn = document.getElementById("close");
const $ = id => document.getElementById(id);

let pool = [...NAMES];     // кто сейчас на колесе
let rotation = 0;          // накопленный поворот в градусах
let spinning = false;
let session = null;        // { name, key } после входа
let state = null;          // последний ответ сервера

// ================== Список имён ==================
NAMES.forEach(n => {
  const o = document.createElement("option");
  o.value = n;
  o.textContent = n;
  meSelect.appendChild(o);
});
try { meSelect.value = localStorage.getItem("santaName") || ""; } catch (e) {}

// ================== Ключ телефона (вместо пароля) ==================
function phoneKey() {
  let k = "";
  try { k = localStorage.getItem("santaKey") || ""; } catch (e) {}
  if (!/^[a-f0-9]{32}$/.test(k)) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      b => b.toString(16).padStart(2, "0")).join("");
    try { localStorage.setItem("santaKey", k); } catch (e) {}
  }
  return k;
}
const KEY = phoneKey();

// ================== Связь с общей таблицей ==================
async function api(action, extra) {
  const body = { action, ...session, ...extra };

  if (typeof API_URL === "undefined" || !API_URL) {
    return { ok: false, error: "Сайт не подключён к таблице. Напиши организатору (нужна ссылка в config.js)." };
  }

  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  try {
    // text/plain — так Apps Script принимает запрос с другого сайта
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      signal: stop.signal
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: "Не получилось связаться. Проверь интернет и попробуй ещё раз." };
  } finally {
    clearTimeout(timer);
  }
}

function showStep(id) {
  ["profile", "play", "result"].forEach(s => { $(s).hidden = s !== id; });
  $(id).scrollIntoView({ behavior: "smooth", block: "start" });
}

function showResult() {
  $("myName").textContent = state.recipient;
  const text = state.recipientWish ||
    "…письмо ещё в пути. Она пока не написала желание, загляни попозже 💫";
  $("myWish").textContent = text;
  $("mySign").textContent = state.recipient;
  $("mySign").parentElement.hidden = !state.recipientWish;
  $("resWish").textContent = text;
}

// ================== Письмо улетает к Санте ==================
async function sendLetter(text) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !document.body.animate) return;
  const mail = $("mail"), box = $("mailBox"), letter = $("mailLetter");
  const flap = $("envFlap"), seal = $("seal"), caption = $("mailCaption");
  $("mailText").textContent = text;
  caption.textContent = "Запечатываем письмо…";
  mail.classList.add("open");

  const running = [];
  const play = (el, frames, duration, delay = 0, easing = "ease-in-out") => {
    const a = el.animate(frames, { duration, delay, easing, fill: "both" });
    running.push(a);
    // запасной таймер: анимация не должна «подвесить» сайт
    return Promise.race([a.finished, new Promise(r => setTimeout(r, duration + delay + 400))]);
  };

  // 1) письмо появляется
  await play(letter, [
    { transform: "translateY(-70px) scale(1.15) rotate(-4deg)", opacity: 0 },
    { transform: "translateY(-120px) scale(1) rotate(1deg)", opacity: 1 }
  ], 600);
  // 2) опускается в конверт
  await play(letter, [
    { transform: "translateY(-120px) scale(1) rotate(1deg)" },
    { transform: "translateY(18px) scale(.9) rotate(0deg)" }
  ], 900, 650);
  // 3) клапан закрывается
  await play(flap, [
    { transform: "rotateX(180deg)", zIndex: 1 },
    { transform: "rotateX(90deg)", zIndex: 1, offset: 0.49 },
    { transform: "rotateX(90deg)", zIndex: 4, offset: 0.5 },
    { transform: "rotateX(0deg)", zIndex: 4 }
  ], 650, 100);
  // 4) сургучная печать
  await play(seal, [
    { transform: "scale(2.6) rotate(-30deg)", opacity: 0 },
    { transform: "scale(.88) rotate(4deg)", opacity: 1, offset: 0.7 },
    { transform: "scale(1) rotate(0deg)", opacity: 1 }
  ], 450, 80);
  caption.textContent = "Письмо летит к Санте ✨";
  burstConfetti();
  // 5) конверт улетает
  await play(box, [
    { transform: "translate(0,0) rotate(0) scale(1)", opacity: 1 },
    { transform: "translate(-24px,26px) rotate(-9deg) scale(1.04)", opacity: 1, offset: 0.22 },
    { transform: "translate(70vw,-75vh) rotate(24deg) scale(.15)", opacity: 0 }
  ], 1100, 600, "cubic-bezier(.5,0,.7,.4)");

  mail.classList.remove("open");
  setTimeout(() => running.forEach(a => a.cancel()), 350);
}

// ---------- Шаг 1: вход ----------
$("profile").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("formError");
  const name = meSelect.value;
  const wish = $("wish").value.trim();
  if (!name) { err.textContent = "Выбери своё имя 👆"; return; }

  session = { name, key: KEY };
  err.textContent = "";
  $("enter").disabled = true;
  $("enter").textContent = "Отправляем…";
  const res = await api("login", { wish });
  $("enter").disabled = false;
  if (!res.ok) {
    $("enter").textContent = "Отправить письмо ✉️";
    err.textContent = res.error;
    return;
  }
  if (document.activeElement) document.activeElement.blur();  // прячем клавиатуру
  if (wish) {
    $("enter").disabled = true;
    await sendLetter(wish);
    $("enter").disabled = false;
  }
  $("enter").textContent = "Отправить письмо ✉️";

  state = res;
  try { localStorage.setItem("santaName", name); } catch (x) {}
  $("wish").value = "";
  if (state.recipient) {            // уже крутила раньше
    showResult();
    showStep("result");
  } else {
    pool = NAMES.filter(n => n !== name);
    showStep("play");
    resetWheel();
    hint.textContent = `${name}, письмо у Санты! Теперь крути 🎄`;
  }
});

$("refresh").addEventListener("click", async () => {
  const btn = $("refresh");
  btn.disabled = true;
  const res = await api("login");
  btn.disabled = false;
  $("resultError").textContent = res.ok ? "" : res.error;
  if (res.ok) { state = res; showResult(); }
});

// ================== Колесо ==================
const calmWheel = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SIZE = 600;                 // внутренние координаты холстов
const rim = document.getElementById("rim");
const rimCtx = rim.getContext("2d");
const wrap = document.querySelector(".wheel-wrap");
const PEGS = 16;
const PALETTE = [                 // светлый и тёмный оттенок каждой участницы
  ["#f0475a", "#99101f"], ["#2aa36a", "#0b5232"], ["#f6bf3c", "#b0740a"],
  ["#4584d8", "#17396f"], ["#cf4c93", "#701a4c"]
];
let winnerIndex = -1;             // подсвеченный сектор
let glowAmount = 0;
let speed = 0;                    // скорость вращения, градусы в секунду
const sparks = [];

function sizeCanvas(cn, c) {
  const k = Math.min(window.devicePixelRatio || 1, 2);
  cn.width = SIZE * k;
  cn.height = SIZE * k;
  c.setTransform(k, 0, 0, k, 0, 0);
}

function circle(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function snowflake(c, x, y, r, color) {
  c.strokeStyle = color;
  c.lineWidth = Math.max(1.5, r * 0.13);
  c.lineCap = "round";
  c.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const ex = x + Math.cos(a) * r, ey = y + Math.sin(a) * r;
    c.moveTo(x, y);
    c.lineTo(ex, ey);
    const mx = x + Math.cos(a) * r * 0.6, my = y + Math.sin(a) * r * 0.6;
    [-0.8, 0.8].forEach(s => {
      c.moveTo(mx, my);
      c.lineTo(mx + Math.cos(a + s) * r * 0.32, my + Math.sin(a + s) * r * 0.32);
    });
  }
  c.stroke();
}

function goldFill(c, x0, y0, x1, y1) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  [[0, "#fff3b8"], [0.25, "#e7b93f"], [0.5, "#a8740f"], [0.72, "#f9dc74"], [1, "#b07d14"]]
    .forEach(([o, col]) => g.addColorStop(o, col));
  return g;
}

// ---------- вращающийся диск ----------
function drawWheel() {
  sizeCanvas(wheel, ctx);
  ctx.clearRect(0, 0, SIZE, SIZE);
  const c = SIZE / 2, r = c - 2;
  const seg = (Math.PI * 2) / pool.length;

  pool.forEach((name, i) => {
    const a0 = -Math.PI / 2 + i * seg, a1 = a0 + seg;
    const [light, dark] = PALETTE[NAMES.indexOf(name)];
    const g = ctx.createRadialGradient(c, c, 40, c, c, r);
    g.addColorStop(0, light);
    g.addColorStop(0.62, light);
    g.addColorStop(1, dark);
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(a0 + seg / 2);

    // узор из снежинок
    snowflake(ctx, r * 0.84, -r * 0.3, 17, "rgba(255,255,255,.34)");
    snowflake(ctx, r * 0.84, r * 0.3, 17, "rgba(255,255,255,.34)");
    snowflake(ctx, r * 0.88, 0, 24, "rgba(255,255,255,.9)");
    snowflake(ctx, r * 0.5, r * 0.24, 9, "rgba(255,255,255,.28)");
    snowflake(ctx, r * 0.4, -r * 0.18, 7, "rgba(255,255,255,.28)");

    // имя с обводкой
    ctx.font = '48px "Lobster", "Nunito", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(40,8,18,.55)";
    ctx.strokeText(name, r * 0.53, 2, r * 0.5);
    ctx.fillStyle = "#fffaf0";
    ctx.fillText(name, r * 0.53, 2, r * 0.5);
    ctx.restore();

    if (winnerIndex >= 0) {        // подсветка выпавшего имени
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, r, a0, a1);
      ctx.closePath();
      if (i === winnerIndex) {
        ctx.strokeStyle = `rgba(255,246,180,${glowAmount})`;
        ctx.lineWidth = 14;
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(6,10,30,.58)";
        ctx.fill();
      }
    }
  });

  // золотые перегородки
  for (let i = 0; i < pool.length; i++) {
    const a = -Math.PI / 2 + i * seg;
    ctx.strokeStyle = goldFill(ctx, 0, 0, SIZE, SIZE);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    ctx.stroke();
  }

  // внутреннее кольцо и штырьки
  ctx.strokeStyle = goldFill(ctx, 0, 0, SIZE, SIZE);
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(c, c, r - 5, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(c, c, 78, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < PEGS; i++) {
    const a = -Math.PI / 2 + (i / PEGS) * Math.PI * 2;
    const x = c + Math.cos(a) * (r - 14), y = c + Math.sin(a) * (r - 14);
    circle(ctx, x + 2, y + 3, 8, "rgba(0,0,0,.35)");
    const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 8);
    g.addColorStop(0, "#fffbe0");
    g.addColorStop(1, "#b98512");
    circle(ctx, x, y, 8, g);
  }
}

// ---------- неподвижный обод: венок, золото, огоньки ----------
let wreath = null;
function buildWreath() {
  wreath = document.createElement("canvas");
  const c = wreath.getContext("2d");
  sizeCanvas(wreath, c);
  const m = SIZE / 2;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  c.lineCap = "round";
  for (let i = 0; i < 2300; i++) {       // хвоя
    const a = rnd() * Math.PI * 2, d = 269 + rnd() * 18;
    const x = m + Math.cos(a) * d, y = m + Math.sin(a) * d;
    const dir = a + Math.PI / 2 + (rnd() - 0.5) * 1.8, len = 8 + rnd() * 10;
    c.strokeStyle = `hsl(${138 + rnd() * 22}, 46%, ${14 + rnd() * 26}%)`;
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(dir) * len, y + Math.sin(dir) * len);
    c.stroke();
  }
  for (let i = 0; i < 12; i++) {         // ягоды и снежинки на венке
    const a = (i / 12) * Math.PI * 2 + 0.26;
    const x = m + Math.cos(a) * 281, y = m + Math.sin(a) * 281;
    if (i % 2) snowflake(c, x, y, 11, "#eef6ff");
    else [[-5, 2], [5, 3], [0, -5]].forEach(([dx, dy]) => {
      circle(c, x + dx, y + dy, 6, "#d51f36");
      circle(c, x + dx - 2, y + dy - 2, 1.8, "#ffd3d8");
    });
  }
  // золотой обод
  c.shadowColor = "rgba(0,0,0,.5)";
  c.shadowBlur = 14;
  c.strokeStyle = goldFill(c, 60, 40, 540, 560);
  c.lineWidth = 22;
  c.beginPath(); c.arc(m, m, 260, 0, Math.PI * 2); c.stroke();
  c.shadowBlur = 0;
  c.strokeStyle = "rgba(90,55,0,.7)";
  c.lineWidth = 2;
  [249, 271].forEach(d => { c.beginPath(); c.arc(m, m, d, 0, Math.PI * 2); c.stroke(); });
}

function drawRim(t) {
  const c = rimCtx, m = SIZE / 2;
  c.clearRect(0, 0, SIZE, SIZE);
  c.drawImage(wreath, 0, 0, SIZE, SIZE);

  const COUNT = 24;
  const phase = t * (spinning ? 14 : 2.5);
  for (let i = 0; i < COUNT; i++) {
    const a = (i / COUNT) * Math.PI * 2;
    const x = m + Math.cos(a) * 260, y = m + Math.sin(a) * 260;
    let on = 0.5 + 0.5 * Math.cos((i - phase) * (Math.PI / 3));
    if (winnerIndex >= 0) on = Math.sin(t * 14) > 0 === (i % 2 === 0) ? 1 : 0.15;
    const g = c.createRadialGradient(x, y, 0, x, y, 20);
    g.addColorStop(0, `rgba(255,248,200,${on})`);
    g.addColorStop(1, "rgba(255,200,60,0)");
    circle(c, x, y, 20, g);
    circle(c, x, y, 6.5, on > 0.5 ? "#fffbe2" : "#c99a35");
  }

  for (let i = sparks.length - 1; i >= 0; i--) {    // искры
    const s = sparks[i];
    s.x += s.vx; s.y += s.vy; s.vy += 0.06; s.life -= 0.022;
    if (s.life <= 0) { sparks.splice(i, 1); continue; }
    c.globalAlpha = s.life;
    snowflake(c, s.x, s.y, s.size, s.color);
    c.globalAlpha = 1;
  }
}

function addSpark(x, y, force) {
  const a = Math.random() * Math.PI * 2, v = Math.random() * force + 1;
  sparks.push({
    x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 1,
    size: 3 + Math.random() * 7,
    color: ["#fff6b0", "#ffffff", "#ffd45c"][Math.floor(Math.random() * 3)]
  });
}

// ---------- стрелка на пружинке ----------
let flap = 0, flapSpeed = 0, lastTime = 0;

function wheelFrame(ms) {
  const t = ms / 1000;
  const dt = Math.min(t - lastTime, 0.032);
  lastTime = t;
  if (wrap.offsetParent) {                    // рисуем, только когда колесо видно
    flapSpeed += (-420 * flap - 17 * flapSpeed) * dt;
    flap += flapSpeed * dt;
    pointer.style.transform = `translateX(-50%) rotate(${flap.toFixed(2)}deg)`;
    if (spinning && Math.abs(speed) > 500) addSpark(SIZE / 2, 42, 3);
    drawRim(t);
  }
  requestAnimationFrame(wheelFrame);
}

function setRotation(deg) {
  wheel.style.transform = `rotate(${deg}deg)`;
}

function resetWheel() {
  rotation = 0;
  winnerIndex = -1;
  setRotation(0);
  drawWheel();
}

// плавно: замах назад → разгон → долгое торможение → лёгкое покачивание
function animateSpin(target) {
  const start = rotation;
  const back = calmWheel ? 0 : 24;
  const WIND = calmWheel ? 0 : 0.6;
  const RUN = calmWheel ? 1.8 : 6.4;
  const SETTLE = calmWheel ? 0 : 0.8;
  const over = calmWheel ? 0 : 3.5;
  const A = 0.13, N = 2.4;                    // доля разгона и «длина» торможения
  const total = A / 2 + (1 - A) / (N + 1);
  const curve = p => (p < A
    ? (p * p) / (2 * A)
    : A / 2 + ((1 - A) / (N + 1)) * (1 - Math.pow((1 - p) / (1 - A), N + 1))) / total;

  return new Promise(resolve => {
    let t0 = null, prev = start, prevTime = null;
    function step(ms) {
      if (t0 === null) t0 = ms;
      const t = (ms - t0) / 1000;
      let pos;
      if (t < WIND) {
        pos = start - back * (1 - Math.cos((t / WIND) * Math.PI)) / 2;
      } else if (t < WIND + RUN) {
        const from = start - back;
        pos = from + (target + over - from) * curve((t - WIND) / RUN);
      } else {
        const q = SETTLE ? Math.min(1, (t - WIND - RUN) / SETTLE) : 1;
        pos = target + over * (1 - q) * Math.cos(q * Math.PI * 1.5);
      }

      // штырёк прошёл под стрелкой — щелчок
      const gap = 360 / PEGS;
      const passed = Math.floor(pos / gap) - Math.floor(prev / gap);
      if (prevTime !== null) speed = (pos - prev) / Math.max(0.001, (ms - prevTime) / 1000);
      if (passed !== 0) {
        flap = passed > 0 ? -24 : 16;
        flapSpeed = 0;
        if (typeof Music !== "undefined" && Music.click) Music.click();
      }
      prev = pos;
      prevTime = ms;
      setRotation(pos);

      if (t < WIND + RUN + SETTLE) requestAnimationFrame(step);
      else { speed = 0; setRotation(target); resolve(); }
    }
    requestAnimationFrame(step);
  });
}

// выпавший сектор вспыхивает перед показом результата
function celebrate(index) {
  winnerIndex = index;
  for (let i = 0; i < 70; i++) addSpark(SIZE / 2, 130, 8);
  wrap.classList.add("win");
  return new Promise(resolve => {
    let t0 = null;
    function step(ms) {
      if (t0 === null) t0 = ms;
      const t = (ms - t0) / 1000;
      glowAmount = 0.55 + 0.45 * Math.sin(t * 14);
      drawWheel();
      if (t < 1.6) requestAnimationFrame(step);
      else { wrap.classList.remove("win"); resolve(); }
    }
    requestAnimationFrame(step);
  });
}

// ================== Вращение ==================
async function spin() {
  if (spinning || !session) return;

  spinning = true;
  spinBtn.disabled = true;
  hubBtn.disabled = true;
  hint.textContent = "Санта выбирает… 🎅";

  // имя выбирает сервер: так никто не выпадет двоим
  const res = await api("spin");
  if (!res.ok || !pool.includes(res.recipient)) {
    spinning = false;
    spinBtn.disabled = false;
    hubBtn.disabled = false;
    hint.textContent = res.error || "Что-то пошло не так. Попробуй ещё раз.";
    return;
  }
  state = res;
  hint.textContent = "Крутится… 🎶";

  const seg = 360 / pool.length;
  const winner = pool.indexOf(state.recipient);

  // небольшой случайный сдвиг внутри сектора, чтобы не всегда по центру
  const jitter = (Math.random() - 0.5) * seg * 0.6;
  const desired = (360 - ((winner + 0.5) * seg + jitter) + 360) % 360;
  const delta = 6 * 360 + ((desired - (rotation % 360)) + 360) % 360;
  const target = rotation + delta;

  await animateSpin(target);
  rotation = target;
  hint.textContent = "Есть! ✨";
  await celebrate(winner);
  finish(pool[winner]);
}

function finish(name) {
  spinning = false;
  resName.textContent = name;
  showResult();
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  burstConfetti();
  if (typeof Music !== "undefined") Music.fanfare(); // звон, если музыка включена
}

function closeModal() {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  showStep("result");      // крутить можно только один раз
}

spinBtn.addEventListener("click", spin);
hubBtn.addEventListener("click", spin);
closeBtn.addEventListener("click", closeModal);
modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });

// ================== «Начать» → выходит колесо ==================
const startBtn = document.getElementById("start");
const game = document.getElementById("game");

startBtn.addEventListener("click", () => {
  startBtn.hidden = true;
  startBtn.setAttribute("aria-expanded", "true");
  game.hidden = false;
  game.classList.add("show");
  burstConfetti();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() =>
    game.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }));
});

// ================== Снег и конфетти ==================
const fx = document.getElementById("fx");
const f = fx.getContext("2d");
let W, H;
const flakes = [];
const confetti = [];

function resizeFx() {
  W = fx.width = window.innerWidth;
  H = fx.height = window.innerHeight;
}
window.addEventListener("resize", resizeFx);
resizeFx();

const FLAKE_COUNT = Math.min(140, Math.floor(window.innerWidth / 8));
for (let i = 0; i < FLAKE_COUNT; i++) {
  flakes.push({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 3 + 1,
    s: Math.random() * 1 + 0.4,
    w: Math.random() * Math.PI * 2
  });
}

function burstConfetti() {
  const cols = ["#d62839", "#f4c95d", "#3ddc84", "#4da3ff", "#ffffff", "#ff7bd1"];
  for (let i = 0; i < 160; i++) {
    confetti.push({
      x: W / 2,
      y: H / 2,
      vx: (Math.random() - 0.5) * 16,
      vy: Math.random() * -14 - 3,
      g: 0.28,
      size: Math.random() * 7 + 4,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      color: cols[Math.floor(Math.random() * cols.length)],
      life: 160 + Math.random() * 60
    });
  }
}

function loop() {
  f.clearRect(0, 0, W, H);

  // снег
  f.fillStyle = "rgba(255,255,255,.9)";
  for (const s of flakes) {
    s.w += 0.01;
    s.y += s.s;
    s.x += Math.sin(s.w) * 0.6;
    if (s.y > H + 5) { s.y = -5; s.x = Math.random() * W; }
    f.beginPath();
    f.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    f.fill();
  }

  // конфетти
  for (let i = confetti.length - 1; i >= 0; i--) {
    const p = confetti[i];
    p.vy += p.g;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.99;
    p.rot += p.vr;
    p.life--;
    if (p.life <= 0 || p.y > H + 20) { confetti.splice(i, 1); continue; }
    f.save();
    f.translate(p.x, p.y);
    f.rotate(p.rot);
    f.fillStyle = p.color;
    f.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    f.restore();
  }

  requestAnimationFrame(loop);
}

// ================== Старт ==================
sizeCanvas(rim, rimCtx);
buildWreath();
requestAnimationFrame(wheelFrame);
if (document.fonts) {          // перерисовать имена, когда загрузится шрифт
  document.fonts.load('48px "Lobster"', "Асель").then(drawWheel).catch(() => {});
}
loop();

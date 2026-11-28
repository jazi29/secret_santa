// ============================================================
//  Jingle Bells — мультяшная версия, собранная прямо в браузере
//  (Web Audio API: колокольчики-«стеклофон», бас «умц-ца» и бубенцы)
//  Мелодия народная, 1857 год — свободна для использования.
// ============================================================
const Music = (() => {
  const BPM = 152;
  const BEAT = 60 / BPM;

  // частоты нот (мелодия — на октаву выше, как у колокольчиков)
  const F = {
    C3: 130.81, D3: 146.83, F2: 87.31, G2: 98.0, G3: 196.0,
    C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0, B4: 493.88, F4: 349.23, D4: 293.66,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, C6: 1046.5, E6: 1318.5, G6: 1568.0
  };

  // [нота, длительность в долях]
  const CHORUS_A = [
    ["E5", 1], ["E5", 1], ["E5", 2],
    ["E5", 1], ["E5", 1], ["E5", 2],
    ["E5", 1], ["G5", 1], ["C5", 1.5], ["D5", 0.5],
    ["E5", 4],
    ["F5", 1], ["F5", 1], ["F5", 1], ["F5", 1],
    ["F5", 1], ["E5", 1], ["E5", 1], ["E5", 0.5], ["E5", 0.5],
    ["E5", 1], ["D5", 1], ["D5", 1], ["E5", 1],
    ["D5", 2], ["G5", 2]
  ];
  const CHORUS_B = [
    ["E5", 1], ["E5", 1], ["E5", 2],
    ["E5", 1], ["E5", 1], ["E5", 2],
    ["E5", 1], ["G5", 1], ["C5", 1.5], ["D5", 0.5],
    ["E5", 4],
    ["F5", 1], ["F5", 1], ["F5", 1], ["F5", 1],
    ["F5", 1], ["E5", 1], ["E5", 1], ["E5", 0.5], ["E5", 0.5],
    ["G5", 1], ["G5", 1], ["F5", 1], ["D5", 1],
    ["C5", 4]
  ];

  // аккорд на каждый такт: бас (1-я и 3-я доля) и «ца» на 2-й и 4-й
  const CH = {
    C: { bass: ["C3", "G2"], stab: ["C4", "E4", "G4"] },
    F: { bass: ["F2", "C3"], stab: ["F4", "A4", "C5"] },
    G: { bass: ["G2", "D3"], stab: ["G4", "B4", "D5"] }
  };
  const BARS_A = ["C", "C", "C", "C", "F", "F", "C", "G"];
  const BARS_B = ["C", "C", "C", "C", "F", "F", "G", "C"];

  let ctx = null, master = null, noiseBuf = null;
  let playing = false, nextTime = 0, timer = null;

  // ---------- инициализация звука ----------
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = 0.55;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;

    // лёгкое эхо — чтобы звенело
    const delay = ctx.createDelay(1);
    delay.delayTime.value = BEAT * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(comp);

    master.connect(comp);
    master.connect(delay);
    comp.connect(ctx.destination);

    // белый шум для бубенцов
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // ---------- инструменты ----------
  function bell(freq, t, beats, vol = 0.32) {
    const ring = Math.min(1.4, beats * BEAT * 1.1 + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    g.connect(master);

    [[1, "triangle", 1], [2.0, "sine", 0.32], [4.18, "sine", 0.12]].forEach(([mult, type, amp]) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = freq * mult;
      og.gain.setValueAtTime(amp, t);
      // верхние обертоны затухают быстрее — получается «звон»
      if (mult > 1) og.gain.exponentialRampToValueAtTime(0.0001, t + ring * 0.45);
      o.connect(og); og.connect(g);
      o.start(t);
      o.stop(t + ring + 0.05);
    });
  }

  function bass(freq, t, vol = 0.34) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 0.9);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + BEAT);
  }

  function stab(freqs, t, vol = 0.07) {
    freqs.forEach(f => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass"; lp.frequency.value = 1800;
      o.connect(lp); lp.connect(g); g.connect(master);
      o.start(t); o.stop(t + 0.2);
    });
  }

  // бубенцы: быстрая серия шумовых «дзынь»
  function sleighBells(t, vol = 0.09, shakes = 3) {
    for (let k = 0; k < shakes; k++) {
      const tt = t + k * 0.04;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 6500 + Math.random() * 2500;
      bp.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(vol * (1 - k * 0.18), tt + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.11);
      src.connect(bp); bp.connect(g); g.connect(master);
      src.start(tt, Math.random() * 0.5, 0.15);
    }
  }

  // ---------- расписание ----------
  function scheduleChorus(start, melody, bars) {
    let t = start;
    melody.forEach(([n, b]) => {
      bell(F[n], t, b);
      t += b * BEAT;
    });
    bars.forEach((name, i) => {
      const bt = start + i * 4 * BEAT;
      const c = CH[name];
      const chord = c.stab.map(n => F[n]);
      bass(F[c.bass[0]], bt);
      stab(chord, bt + BEAT);
      bass(F[c.bass[1]], bt + 2 * BEAT, 0.28);
      stab(chord, bt + 3 * BEAT);
      for (let beat = 0; beat < 4; beat++) {
        sleighBells(bt + beat * BEAT, beat % 2 === 0 ? 0.10 : 0.06, beat % 2 === 0 ? 3 : 2);
        sleighBells(bt + beat * BEAT + BEAT / 2, 0.045, 2);
      }
    });
    return start + 32 * BEAT;
  }

  function scheduleLoop() {
    let t = Math.max(nextTime, ctx.currentTime + 0.08);
    t = scheduleChorus(t, CHORUS_A, BARS_A);
    t = scheduleChorus(t, CHORUS_B, BARS_B);
    nextTime = t + BEAT * 2; // маленькая пауза и по кругу
  }

  function tick() {
    if (ctx && playing && nextTime - ctx.currentTime < 3) scheduleLoop();
  }

  // ---------- управление ----------
  function start() {
    init();
    ctx.resume();
    if (!playing) {
      playing = true;
      if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.1;
      scheduleLoop();
      timer = setInterval(tick, 300);
    }
    sync();
  }

  function stop() {
    if (!ctx) return;
    playing = false;
    clearInterval(timer);
    ctx.suspend(); // ставим на паузу: ноты, которые уже запланированы, не пропадают
    sync();
  }

  function resumeAfterPause() {
    playing = true;
    ctx.resume();
    timer = setInterval(tick, 300);
    sync();
  }

  function toggle() {
    if (!ctx) return start();
    if (playing) stop(); else resumeAfterPause();
  }

  // деревянный щелчок стрелки колеса
  let lastClick = 0;
  function click() {
    if (!ctx || !playing || ctx.currentTime - lastClick < 0.04) return;
    const t = ctx.currentTime;
    lastClick = t;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(500, t + 0.035);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.06);
  }

  // короткая «фанфара» для результата колеса
  function fanfare() {
    if (!ctx || !playing) return;
    const t = ctx.currentTime + 0.05;
    ["C5", "E5", "G5", "C6", "E6", "G6"].forEach((n, i) => bell(F[n], t + i * 0.09, 1, 0.22));
    sleighBells(t, 0.14, 5);
  }

  // ---------- кнопка ----------
  const btn = document.getElementById("music");
  function sync() {
    if (!btn) return;
    btn.classList.toggle("on", playing);
    btn.setAttribute("aria-pressed", String(playing));
    btn.querySelector(".music-ico").textContent = playing ? "🔔" : "🔕";
    btn.querySelector(".music-txt").textContent = playing ? "Музыка играет" : "Включить музыку";
  }
  if (btn) btn.addEventListener("click", toggle);

  // не играем в фоновой вкладке
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !playing) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  return { toggle, start, stop, fanfare, click, isOn: () => playing };
})();

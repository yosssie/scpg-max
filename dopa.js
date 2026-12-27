/* SCPG MAX — 気持ちよさ増量レイヤー
   元のゲーム進行には触らず、正解・コンボ・報酬・音・演出だけを重ねる。
   報酬は「今日の宝箱」までで一区切りつく形にして、際限なく煽らない。 */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const KEY = "scpg-dopa-v1";
  const CHEST_TIERS = [10, 20, 30];
  const PRAISES = ["せいかい！", "いいね！", "すごい！", "かんぺき！", "てんさい！", "キラキラ！", "とまらない！", "さいきょう！"];
  const BADGES = [
    { id: "first", icon: "🌱", name: "はじめのいっぽ", test: (s) => s.total >= 1 },
    { id: "combo5", icon: "🔥", name: "5コンボ", test: (s) => s.bestCombo >= 5 },
    { id: "combo10", icon: "🌈", name: "10コンボ", test: (s) => s.bestCombo >= 10 },
    { id: "total50", icon: "⭐", name: "50もんせいかい", test: (s) => s.total >= 50 },
    { id: "total100", icon: "👑", name: "100もんせいかい", test: (s) => s.total >= 100 },
    { id: "chest", icon: "🎁", name: "たからばこ", test: (s) => s.chests >= 1 },
    { id: "days3", icon: "📅", name: "3にちれんしゅう", test: (s) => Object.keys(s.days).length >= 3 },
    { id: "level5", icon: "🚀", name: "レベル5", test: (s) => levelOf(s.xp) >= 5 },
  ];

  function todayKey(offset = 0) {
    const d = new Date(); d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function load() {
    const base = { xp: 0, gems: 0, total: 0, bestCombo: 0, chests: 0, days: {}, claimed: {}, badges: [], sound: true, effect: "max" };
    try { return { ...base, ...(JSON.parse(localStorage.getItem(KEY)) ?? {}) }; } catch (_) { return base; }
  }
  const state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* 続行 */ } }
  function levelOf(xp) { return Math.floor(Math.sqrt(xp / 80)) + 1; }
  function xpForLevel(lv) { return 80 * (lv - 1) * (lv - 1); }
  function todayCount() { return state.days[todayKey()] ?? 0; }
  function nextChest() { return CHEST_TIERS.find((t) => todayCount() < t) ?? null; }
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const fxScale = () => (state.effect === "off" || reduced ? 0 : state.effect === "normal" ? 0.45 : 1);

  let session = null;
  function newSession(mode, total) {
    session = { mode, total, review: mode === "review", score: 0, xp: 0, gems: 0, correct: 0, maxCombo: 0, lucky: 0, questionAt: Date.now(), finished: false, newBadges: [] };
    document.body.classList.remove("fever", "super-fever");
    renderHud(0); mascot("◕‿◕", mode === "test" ? "しゅうちゅう！" : "いくよー！");
  }

  /* ---------- 音（WebAudioで合成。音声ファイル不要） ---------- */
  let ctx = null, master = null;
  function audio() {
    if (!state.sound) return null;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const comp = ctx.createDynamicsCompressor();
        master = ctx.createGain(); master.gain.value = 0.5;
        master.connect(comp); comp.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    } catch (_) { return null; }
  }
  function tone(freq, { delay = 0, dur = 0.16, type = "sine", vol = 0.5, slide = null } = {}) {
    const ac = audio(); if (!ac) return;
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  function noise({ delay = 0, dur = 0.18, vol = 0.16, freq = 6000 } = {}) {
    const ac = audio(); if (!ac) return;
    const t0 = ac.currentTime + delay;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource(); src.buffer = buffer;
    const filter = ac.createBiquadFilter(); filter.type = "highpass"; filter.frequency.value = freq;
    const gain = ac.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0);
  }
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
  const note = (step, base = 523.25) => base * Math.pow(2, SCALE[Math.min(step, SCALE.length - 1)] / 12);
  const sfx = {
    key(digit) { tone(note(digit % 10), { dur: 0.11, type: "triangle", vol: 0.34 }); tone(note(digit % 10) * 2, { dur: 0.06, type: "sine", vol: 0.1 }); },
    pop() { tone(660, { dur: 0.09, type: "triangle", vol: 0.26, slide: 990 }); },
    start() { [0, 2, 4, 7].forEach((s, i) => tone(note(s), { delay: i * 0.07, dur: 0.18, type: "triangle", vol: 0.4 })); noise({ dur: 0.25, vol: 0.07 }); },
    correct(streak) {
      const start = Math.min(Math.max(streak - 1, 0), 8);
      [0, 1, 2].forEach((i) => tone(note(start + i), { delay: i * 0.055, dur: 0.24, type: "triangle", vol: 0.5 }));
      tone(note(start + 4) * 2, { delay: 0.16, dur: 0.3, type: "sine", vol: 0.22 });
      tone(196, { dur: 0.14, type: "sine", vol: 0.35, slide: 98 }); // どん、という芯
      noise({ delay: 0.05, dur: 0.22, vol: 0.1 }); // キラキラ
      if (streak > 0 && streak % 5 === 0) [0, 2, 4, 7, 9].forEach((s, i) => tone(note(s, 659.25), { delay: 0.18 + i * 0.07, dur: 0.34, type: "square", vol: 0.16 }));
    },
    wrong() { tone(330, { dur: 0.22, type: "sine", vol: 0.22, slide: 247 }); },
    locked() { tone(392, { dur: 0.1, type: "triangle", vol: 0.4, slide: 523 }); noise({ dur: 0.08, vol: 0.08, freq: 3000 }); },
    coin(delay = 0) { tone(1318.5, { delay, dur: 0.09, type: "square", vol: 0.14 }); tone(1760, { delay: delay + 0.07, dur: 0.22, type: "square", vol: 0.14 }); },
    chest() { [0, 2, 4, 7, 9, 12].forEach((s, i) => tone(note(s, 659.25), { delay: i * 0.09, dur: 0.36, type: "triangle", vol: 0.42 })); for (let i = 0; i < 6; i += 1) sfx.coin(0.35 + i * 0.11); noise({ delay: 0.3, dur: 0.6, vol: 0.12 }); },
    levelUp() { [0, 4, 7, 12, 16, 19].forEach((s, i) => tone(note(s), { delay: i * 0.08, dur: 0.4, type: "triangle", vol: 0.44 })); },
    fanfare(perfect) {
      const melody = perfect ? [0, 2, 4, 7, 9, 12, 9, 12, 14, 16] : [0, 2, 4, 7, 4, 7, 9, 12];
      melody.forEach((s, i) => { tone(note(s), { delay: i * 0.13, dur: 0.34, type: "triangle", vol: 0.46 }); tone(note(s) / 2, { delay: i * 0.13, dur: 0.34, type: "sine", vol: 0.2 }); });
      noise({ delay: 0.2, dur: 0.9, vol: 0.09 });
    },
  };
  function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch (_) { /* なし */ } }

  /* ---------- 見た目の部品 ---------- */
  const layer = () => $("#effect-layer");
  function el(cls, text, parent = layer()) { const e = document.createElement("span"); e.className = cls; if (text) e.textContent = text; parent.append(e); return e; }
  function centerOf(target) { const r = (target ?? $(".game-card"))?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; }
  function confetti(x, y, count, spread = 1) {
    const n = Math.round(count * fxScale()); if (!n) return;
    const colors = ["#ffd75a", "#ff7aa5", "#62c9ee", "#8e7aea", "#7be0a3", "#ffb35c"];
    for (let i = 0; i < n; i += 1) {
      const p = el("dopa-confetti");
      p.style.left = `${x}px`; p.style.top = `${y}px`;
      p.style.background = colors[i % colors.length];
      if (i % 4 === 0) { p.textContent = "★"; p.classList.add("dopa-confetti-star"); p.style.background = "transparent"; p.style.color = colors[i % colors.length]; }
      const angle = Math.random() * Math.PI * 2, dist = (70 + Math.random() * 230) * spread;
      p.animate([
        { transform: "translate(-50%,-50%) rotate(0deg) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist * 0.7}px, ${Math.sin(angle) * dist * 0.7 - 90}px) rotate(${Math.random() * 360}deg) scale(1.1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist + 190}px) rotate(${Math.random() * 720}deg) scale(0.7)`, opacity: 0 },
      ], { duration: 850 + Math.random() * 650, easing: "cubic-bezier(.17,.67,.35,1)", fill: "both" });
      setTimeout(() => p.remove(), 1700);
    }
  }
  function ring(x, y, delay = 0) {
    if (!fxScale()) return;
    const r = el("dopa-ring"); r.style.left = `${x}px`; r.style.top = `${y}px`;
    r.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0.9 }, { transform: "translate(-50%,-50%) scale(3.2)", opacity: 0 }], { duration: 620, delay, easing: "ease-out", fill: "both" });
    setTimeout(() => r.remove(), 800 + delay);
  }
  function stamp() {
    if (!fxScale()) return;
    const { x, y } = centerOf($("#question"));
    const s = el("dopa-stamp", "○"); s.style.left = `${x}px`; s.style.top = `${y}px`;
    s.animate([
      { transform: "translate(-50%,-50%) scale(2.6) rotate(-14deg)", opacity: 0 },
      { transform: "translate(-50%,-50%) scale(1) rotate(-8deg)", opacity: 1, offset: 0.35 },
      { transform: "translate(-50%,-50%) scale(1.05) rotate(-8deg)", opacity: 1, offset: 0.75 },
      { transform: "translate(-50%,-60%) scale(1.1) rotate(-8deg)", opacity: 0 },
    ], { duration: 780, easing: "ease-out", fill: "both" });
    setTimeout(() => s.remove(), 850);
  }
  function praisePop(text, big) {
    if (!fxScale()) return;
    const p = el(`dopa-praise${big ? " dopa-praise-big" : ""}`, text);
    p.animate([
      { transform: "translate(-50%,-50%) scale(.4) rotate(-6deg)", opacity: 0 },
      { transform: "translate(-50%,-50%) scale(1.15) rotate(2deg)", opacity: 1, offset: 0.3 },
      { transform: "translate(-50%,-58%) scale(1) rotate(0deg)", opacity: 1, offset: 0.7 },
      { transform: "translate(-50%,-78%) scale(1) ", opacity: 0 },
    ], { duration: 900, easing: "ease-out", fill: "both" });
    setTimeout(() => p.remove(), 950);
  }
  function floatPoints(text, sub) {
    const { x, y } = centerOf($("#answer-input"));
    const p = el("dopa-points"); p.style.left = `${x}px`; p.style.top = `${y - 30}px`;
    p.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ""}`;
    p.animate([{ transform: "translate(-50%,0) scale(.6)", opacity: 0 }, { transform: "translate(-50%,-26px) scale(1.15)", opacity: 1, offset: 0.3 }, { transform: "translate(-50%,-86px) scale(1)", opacity: 0 }], { duration: 950, easing: "ease-out", fill: "both" });
    setTimeout(() => p.remove(), 1000);
  }
  function coinFly(count = 5) {
    if (!fxScale()) return;
    const from = centerOf($("#question"));
    const target = $("#dopa-hud .hud-gems")?.getBoundingClientRect();
    const to = target ? { x: target.left + target.width / 2, y: target.top + target.height / 2 } : { x: innerWidth - 60, y: 40 };
    for (let i = 0; i < count; i += 1) {
      const c = el("dopa-coin", "★"); c.style.left = `${from.x + (Math.random() - 0.5) * 90}px`; c.style.top = `${from.y + (Math.random() - 0.5) * 50}px`;
      c.animate([
        { transform: "translate(-50%,-50%) scale(.5)", opacity: 0 },
        { transform: "translate(-50%,-90%) scale(1.25)", opacity: 1, offset: 0.35 },
        { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(.55)`, opacity: 0.9 },
      ], { duration: 720, delay: i * 70, easing: "cubic-bezier(.3,.7,.4,1)", fill: "both" });
      setTimeout(() => c.remove(), 1150 + i * 70);
    }
  }
  function flash() {
    if (!fxScale()) return;
    const f = el("dopa-flash");
    f.animate([{ opacity: 0.32 }, { opacity: 0 }], { duration: 340, fill: "both" });
    setTimeout(() => f.remove(), 400);
  }
  function toast(icon, title, sub) {
    const t = document.createElement("div"); t.className = "dopa-toast";
    t.innerHTML = `<span class="dopa-toast-icon">${icon}</span><span><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ""}</span>`;
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 400); }, 2600);
  }
  function mascot(face, speech) {
    const f = $("#mascot-face"), s = $("#mascot-speech"), m = $("#mascot");
    if (f) f.textContent = face;
    if (s && speech) s.textContent = speech;
    if (m && fxScale()) m.animate([{ transform: "rotate(-8deg) scale(1)" }, { transform: "rotate(10deg) scale(1.28) translateY(-10px)" }, { transform: "rotate(-8deg) scale(1)" }], { duration: 480, easing: "ease-out" });
  }

  /* ---------- ホーム / HUD ---------- */
  function renderHome() {
    const host = $("#dopa-home"); if (!host) return;
    const lv = levelOf(state.xp);
    const cur = state.xp - xpForLevel(lv), need = xpForLevel(lv + 1) - xpForLevel(lv);
    const target = nextChest(), today = todayCount();
    const prev = target ? (CHEST_TIERS[CHEST_TIERS.indexOf(target) - 1] ?? 0) : CHEST_TIERS[CHEST_TIERS.length - 1];
    const missionPct = target ? Math.min(100, ((today - prev) / (target - prev)) * 100) : 100;
    const weekdays = ["にち", "げつ", "か", "すい", "もく", "きん", "ど"];
    const stamps = Array.from({ length: 7 }, (_, i) => {
      const offset = i - 6, key = todayKey(offset), d = new Date(); d.setDate(d.getDate() + offset);
      const done = (state.days[key] ?? 0) > 0;
      return `<span class="stamp-day${done ? " done" : ""}${offset === 0 ? " today" : ""}"><i>${done ? "★" : "・"}</i>${weekdays[d.getDay()]}</span>`;
    }).join("");
    const badges = BADGES.map((b) => `<span class="badge${state.badges.includes(b.id) ? " got" : ""}" title="${b.name}">${b.icon}</span>`).join("");
    host.innerHTML = `
      <div class="dopa-home-top">
        <div class="level-orb"><small>レベル</small><strong>${lv}</strong></div>
        <div class="dopa-home-main">
          <div class="dopa-home-row"><span>つぎのレベルまで</span><strong>あと ${need - cur} XP</strong><span class="gem-count">💎 ${state.gems}</span></div>
          <div class="xp-track"><div class="xp-fill" style="width:${Math.min(100, (cur / need) * 100)}%"></div></div>
          <div class="mission-row"><span class="chest${target && target - today <= 3 ? " near" : ""}">${target ? "🎁" : "🏆"}</span>
            <span>${target ? `きょうの たからばこまで <strong>あと ${target - today}もん</strong>` : "きょうの たからばこ かんぺき！"}</span>
            <span class="mission-count">${today}もん</span></div>
          <div class="mission-track"><div class="mission-fill" style="width:${missionPct}%"></div></div>
        </div>
      </div>
      <div class="dopa-home-bottom"><div class="stamp-row">${stamps}</div><div class="badge-row">${badges}</div></div>`;
  }
  function renderHud(streak = 0) {
    const host = $("#dopa-hud"); if (!host) return;
    const target = nextChest();
    const feverPct = Math.min(100, (streak / 10) * 100);
    host.innerHTML = `
      <span class="hud-pill hud-score">⭐ ${session?.score ?? 0}</span>
      <span class="hud-pill hud-combo${streak >= 3 ? " hot" : ""}">${streak >= 2 ? `🔥 ${streak}コンボ` : "☆ コンボ"}</span>
      <span class="hud-pill hud-fever"><i style="width:${feverPct}%"></i><em>${streak >= 10 ? "スーパーフィーバー！" : streak >= 5 ? "フィーバー！" : "フィーバーまで"}</em></span>
      <span class="hud-pill hud-mission">🎁 ${target ? `あと${target - todayCount()}` : "かんぺき"}</span>
      <span class="hud-pill hud-gems">💎 ${state.gems}</span>`;
    document.body.classList.toggle("fever", streak >= 5 && streak < 10);
    document.body.classList.toggle("super-fever", streak >= 10);
  }

  /* ---------- 報酬 ---------- */
  function checkBadges() {
    BADGES.forEach((b) => {
      if (!state.badges.includes(b.id) && b.test(state)) {
        state.badges.push(b.id); session?.newBadges.push(b);
        setTimeout(() => { toast(b.icon, "バッジ ゲット！", b.name); sfx.coin(); }, 650);
      }
    });
  }
  function awardCorrect(streak, { silent = false } = {}) {
    const beforeLevel = levelOf(state.xp);
    const fast = session && Date.now() - session.questionAt < 3500 && streak >= 2;
    const lucky = !silent && streak >= 2 && Math.random() < 0.12;
    const points = 10 + Math.min(streak, 10) * 2 + (fast ? 5 : 0) + (lucky ? 30 : 0);
    const xp = 10 + Math.min(streak, 10);
    const gems = 1 + (lucky ? 5 : 0);
    if (session) { session.score += points; session.xp += xp; session.gems += gems; session.correct += 1; session.maxCombo = Math.max(session.maxCombo, streak); if (lucky) session.lucky += 1; }
    state.xp += xp; state.gems += gems; state.total += 1;
    state.bestCombo = Math.max(state.bestCombo, streak);
    const key = todayKey(); state.days[key] = (state.days[key] ?? 0) + 1;
    // 今日の宝箱（10 / 20 / 30問）。開いたらその日は一区切り。
    const claimed = state.claimed[key] ?? [];
    CHEST_TIERS.forEach((tier) => {
      if (state.days[key] >= tier && !claimed.includes(tier)) {
        claimed.push(tier); state.chests += 1; state.gems += 50;
        if (session) session.gems += 50;
        setTimeout(() => { toast("🎁", "たからばこ オープン！", "💎 50 ゲット！"); sfx.chest(); buzz([40, 60, 40, 60, 90]); const c = centerOf(); confetti(c.x, c.y, 90, 1.4); }, silent ? 900 : 520);
      }
    });
    state.claimed[key] = claimed;
    const afterLevel = levelOf(state.xp);
    if (afterLevel > beforeLevel) setTimeout(() => { toast("🚀", `レベル ${afterLevel} に アップ！`, "つよくなったね！"); sfx.levelUp(); }, 1000);
    checkBadges(); save();
    return { points, fast, lucky };
  }

  /* ---------- app.js から呼ばれる入口 ---------- */
  const Dopa = {
    startSession(mode, total) { newSession(mode, total); sfx.start(); renderHome(); },
    question() {
      if (session) session.questionAt = Date.now();
      const q = $("#question"), card = $("#game-card");
      if (q && fxScale()) { q.classList.remove("question-pop"); void q.offsetWidth; q.classList.add("question-pop"); }
      card?.classList.remove("correct-flash");
      updateSubmitPulse();
    },
    praise(streak) {
      if (streak >= 10) return "さいきょう！！";
      if (streak >= 5) return PRAISES[4 + Math.floor(Math.random() * 4)] + " フィーバー！";
      return PRAISES[Math.min(streak - 1 + Math.floor(Math.random() * 2), PRAISES.length - 1)];
    },
    correct(streak) {
      const { points, fast, lucky } = awardCorrect(streak);
      sfx.correct(streak); buzz(streak >= 5 ? [25, 40, 25, 40, 60] : 28);
      const c = centerOf($("#question"));
      confetti(c.x, c.y, 16 + Math.min(streak, 12) * 5);
      ring(c.x, c.y); if (streak >= 5) ring(c.x, c.y, 130);
      stamp(); flash();
      praisePop(lucky ? "ラッキースター！" : Dopa.praise(streak), streak >= 5 || lucky);
      floatPoints(`+${points}`, lucky ? "ラッキー +30" : fast ? "はやい！ +5" : streak >= 2 ? `${streak}コンボ` : "");
      coinFly(lucky ? 9 : 4);
      $("#game-card")?.classList.add("correct-flash");
      mascot(streak >= 5 ? "★‿★" : "≧▽≦", streak >= 10 ? "とまらないー！" : streak >= 5 ? "フィーバー！" : "やったー！");
      renderHud(streak); renderHome();
      const scoreEl = $("#dopa-hud .hud-score");
      scoreEl?.animate([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
    },
    wrong() {
      sfx.wrong(); buzz(18);
      document.body.classList.remove("fever", "super-fever");
      mascot("´･ω･`", "だいじょうぶ！");
      renderHud(0);
    },
    locked(isCorrect) {
      // テストでは正誤を漏らさず「答えをロックした気持ちよさ」だけ出す。報酬は結果画面でまとめて。
      if (session) {
        session.testStreak = isCorrect ? (session.testStreak ?? 0) + 1 : 0;
        if (isCorrect) (session.testStreaks ??= []).push(session.testStreak);
      }
      sfx.locked(); buzz(14);
      const c = centerOf($("#progress-fill"));
      confetti(c.x, c.y, 8, 0.5);
      mascot("◕‿◕", "ロックオン！");
    },
    key(button) {
      const digit = button.dataset.numberKey;
      if (digit !== undefined) {
        sfx.key(Number(digit)); buzz(8);
        if (fxScale()) {
          const r = button.getBoundingClientRect();
          confetti(r.left + r.width / 2, r.top + r.height / 2, 5, 0.35);
        }
      } else { tone(440, { dur: 0.09, type: "triangle", vol: 0.2, slide: 330 }); }
      const input = $("#answer-input");
      if (input && fxScale()) input.animate([{ transform: "scale(1.07)" }, { transform: "scale(1)" }], { duration: 160, easing: "ease-out" });
      updateSubmitPulse();
    },
    finish({ mode, correct, total, elapsed }) {
      if (!session || session.finished) return;
      session.finished = true;
      const perfect = total > 0 && correct === total;
      // テストはここで初めて正解ぶんをまとめて報酬化する（復習の再集計では二重にしない）。
      if (mode === "test" && !session.review) {
        const streaks = session.testStreaks?.length === correct ? session.testStreaks : Array.from({ length: correct }, () => 1);
        streaks.forEach((streak) => awardCorrect(streak, { silent: true }));
      }
      const bonusGems = perfect ? 20 : correct >= Math.ceil(total * 0.8) ? 10 : 5;
      state.gems += bonusGems; session.gems += bonusGems;
      if (perfect) { state.xp += 30; session.xp += 30; }
      checkBadges(); save(); renderHome(); renderHud(0);
      document.body.classList.remove("fever", "super-fever");
      sfx.fanfare(perfect); buzz(perfect ? [50, 70, 50, 70, 140] : [40, 60, 90]);
      const stars = perfect ? 3 : correct >= total * 0.8 ? 2 : correct >= total * 0.5 ? 1 : 0;
      const target = nextChest();
      const host = $("#dopa-result");
      if (host) {
        host.innerHTML = `
          <div class="result-stars" aria-label="ほし ${stars}こ">${[1, 2, 3].map((i) => `<span class="${i <= stars ? "on" : ""}" style="animation-delay:${i * 0.22}s">★</span>`).join("")}</div>
          <div class="result-rewards">
            <span>⭐ スコア <strong id="result-score">0</strong></span>
            <span>✨ XP +${session.xp}</span>
            <span>💎 +${session.gems}</span>
            ${session.maxCombo >= 2 ? `<span>🔥 ${session.maxCombo}コンボ</span>` : ""}
            ${session.lucky ? `<span>🌈 ラッキー×${session.lucky}</span>` : ""}
          </div>
          <p class="result-mission">${target ? `🎁 きょうの たからばこまで あと ${target - todayCount()}もん` : "🏆 きょうの たからばこ かんぺき！"}${todayCount() >= 30 ? "<br>きょうは だいしょうり！ めを やすめてね 👀" : ""}</p>
          ${session.newBadges.length ? `<p class="result-badges">あたらしい バッジ：${session.newBadges.map((b) => `${b.icon} ${b.name}`).join("　")}</p>` : ""}`;
        const scoreEl = $("#result-score"), finalScore = session.score + (perfect ? 100 : 0);
        const t0 = performance.now();
        const tick = (t) => { const p = Math.min(1, (t - t0) / 900); scoreEl.textContent = Math.round(finalScore * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        [1, 2, 3].forEach((i) => { if (i <= stars) setTimeout(() => sfx.coin(), 250 + i * 220); });
      }
      mascot("★‿★", perfect ? "かんぺきー！" : "がんばったね！");
      if (fxScale()) {
        const bursts = perfect ? 5 : 3;
        for (let i = 0; i < bursts; i += 1) setTimeout(() => confetti(innerWidth * (0.18 + i * 0.16), innerHeight * 0.34, 55, 1.25), i * 210);
      }
      if (elapsed) { /* カードのタイムは元の結果表示が担当 */ }
    },
  };
  window.Dopa = Dopa;

  function updateSubmitPulse() {
    const input = $("#answer-input"), submit = $("#submit-button");
    if (input && submit) submit.classList.toggle("ready", input.value.trim().length > 0 && !submit.disabled);
  }

  /* ---------- 初期化 ---------- */
  function ambient() {
    if (!fxScale() || $(".ambient")) return;
    const wrap = document.createElement("div"); wrap.className = "ambient"; wrap.setAttribute("aria-hidden", "true");
    const glyphs = ["★", "✦", "●", "✿", "◆"];
    for (let i = 0; i < 18; i += 1) {
      const s = document.createElement("span");
      s.textContent = glyphs[i % glyphs.length];
      s.style.left = `${Math.random() * 100}%`;
      s.style.animationDuration = `${9 + Math.random() * 12}s`;
      s.style.animationDelay = `${-Math.random() * 14}s`;
      s.style.fontSize = `${10 + Math.random() * 20}px`;
      wrap.append(s);
    }
    document.body.prepend(wrap);
  }
  function syncToggles() {
    const soundBtn = $("#sound-toggle"), fxBtn = $("#effect-toggle");
    if (soundBtn) { soundBtn.textContent = state.sound ? "🔊" : "🔇"; soundBtn.title = state.sound ? "おと ON" : "おと OFF"; }
    if (fxBtn) { fxBtn.textContent = state.effect === "max" ? "✨MAX" : state.effect === "normal" ? "✨" : "🌙"; fxBtn.title = `えんしゅつ：${state.effect === "max" ? "MAX" : state.effect === "normal" ? "ふつう" : "ひかえめ"}`; }
    document.body.classList.toggle("fx-off", state.effect === "off");
  }
  $("#sound-toggle")?.addEventListener("click", () => { state.sound = !state.sound; save(); syncToggles(); if (state.sound) sfx.pop(); });
  $("#effect-toggle")?.addEventListener("click", () => {
    state.effect = state.effect === "max" ? "normal" : state.effect === "normal" ? "off" : "max";
    save(); syncToggles(); sfx.pop();
    if (state.effect !== "off") { ambient(); const c = centerOf(); confetti(c.x, c.y, 26); }
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.closest(".number-keypad") || button.id === "sound-toggle" || button.id === "effect-toggle") return;
    if (button.id === "submit-button") { tone(587, { dur: 0.12, type: "triangle", vol: 0.36, slide: 880 }); return; }
    sfx.pop();
  }, true);
  $("#answer-input")?.addEventListener("input", updateSubmitPulse);
  // ホームへ戻るたびに記録を描き直す
  new MutationObserver(() => { if ($("#home-screen")?.classList.contains("active")) renderHome(); })
    .observe($("#home-screen"), { attributes: true, attributeFilter: ["class"] });

  syncToggles(); ambient(); renderHome(); renderHud(0);
})();

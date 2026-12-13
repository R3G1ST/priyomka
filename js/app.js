/* ==========================================================
   КВЕСТ — движок
   ========================================================== */
(function () {
  "use strict";

  const Q = window.QUEST;
  const $ = (s) => document.querySelector(s);
  const stage = $("#stage");
  const dots = $("#dots");
  const fx = $("#fx");
  const SAVE_KEY = (Q.config && Q.config.saveKey) || "priyomka-v1";
  const SOUND_KEY = "priyomka-sound";

  const DAYS = Math.max(0, Math.round(
    (new Date(Q.config.returned) - new Date(Q.config.departed)) / 86400000
  ));

  /* ---------- состояние ---------- */
  const S = {
    step: 0,
    attempts: 0,
    wrongInStep: 0,
    hints: 0,
    giveups: 0,
    spotMisses: 0,
    secrets: 0,
    dodges: 0,
    dodgeStop: false,
    patience: 100,
    startedAt: 0,
    doneAt: 0,
    storySeen: false,
    dossierSeen: false,
    heartSecret: false,
    orders: [],
    done: false
  };

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { saved = null; }

  /* ?reset — принудительно начать с чистого листа */
  try {
    if (new URLSearchParams(location.search).has("reset")) { clearSave(); saved = null; }
  } catch (e) {}

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        step: S.step, attempts: S.attempts, hints: S.hints, giveups: S.giveups,
        spotMisses: S.spotMisses, secrets: S.secrets, patience: S.patience,
        startedAt: S.startedAt, doneAt: S.doneAt, storySeen: S.storySeen,
        dossierSeen: S.dossierSeen, heartSecret: S.heartSecret, orders: S.orders, done: S.done
      }));
    } catch (e) {}
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  /* ---------- звук ---------- */
  const SND = { on: localStorage.getItem(SOUND_KEY) !== "off", ctx: null };

  function ac() {
    if (!SND.ctx) SND.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (SND.ctx.state === "suspended") SND.ctx.resume();
    return SND.ctx;
  }
  function beep(freq, dur, type, gain, when) {
    if (!SND.on) return;
    try {
      const c = ac(), t0 = c.currentTime + (when || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain || 0.05, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  const sfx = {
    correct: () => { beep(523, .12, "sine", .05, 0); beep(659, .12, "sine", .05, .09); beep(784, .2, "sine", .05, .18); },
    wrong: () => beep(170, .16, "square", .035),
    whoosh: () => {
      if (!SND.on) return;
      try {
        const c = ac(), t = c.currentTime;
        const o = c.createOscillator(), g = c.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(950, t);
        o.frequency.exponentialRampToValueAtTime(210, t + 0.22);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.035, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(g).connect(c.destination);
        o.start(t); o.stop(t + 0.26);
      } catch (e) {}
    },
    gift: () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, .15, "triangle", .05, i * .085)); },
    type: () => beep(1050 + Math.random() * 500, .022, "square", .011),
    stamp: () => { beep(90, .26, "sine", .13); beep(150, .16, "triangle", .05, .03); },
    hug: () => { [440, 554, 659, 880].forEach((f, i) => beep(f, .22, "sine", .045, i * .11)); }
  };

  const ICO_ON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
  const ICO_OFF = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/></svg>`;
  function refreshMute() {
    $("#mute").innerHTML = SND.on ? ICO_ON : ICO_OFF;
    $("#mute").setAttribute("aria-label", SND.on ? "выключить звук" : "включить звук");
  }
  $("#mute").onclick = () => {
    SND.on = !SND.on;
    try { localStorage.setItem(SOUND_KEY, SND.on ? "on" : "off"); } catch (e) {}
    refreshMute();
    if (SND.on) beep(880, .09, "sine", .04);
  };
  refreshMute();

  /* ---------- утилиты ---------- */
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let toastTimer = null, lastToast = "";
  function toast(msg, force) {
    if (!force && msg === lastToast) return;
    lastToast = msg;
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    $("#toasts").appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3600);
  }

  function plural(n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b === 1) return forms[0];
    if (b >= 2 && b <= 4) return forms[1];
    return forms[2];
  }

  function sinceText() {
    const dep = new Date(Q.config.departed).getTime();
    const ret = new Date(Q.config.returned).getTime();
    const end = Math.min(Date.now(), ret);
    const d = Math.max(0, end - dep);
    const days = Math.floor(d / 86400000);
    const h = Math.floor(d % 86400000 / 3600000);
    const m = Math.floor(d % 3600000 / 60000);
    const dayTxt = days + " " + plural(days, ["день", "дня", "дней"]);
    if (Date.now() >= ret) return dayTxt;
    return dayTxt + " " + h + " ч " + m + " мин";
  }

  let counterTimer = null;
  function startCounter() {
    stopCounter();
    counterTimer = setInterval(() => {
      const el = document.getElementById("since");
      if (el) el.textContent = sinceText();
      else stopCounter();
    }, 1000);
  }
  function stopCounter() { if (counterTimer) { clearInterval(counterTimer); counterTimer = null; } }

  function renderDots(active) {
    dots.innerHTML = Q.steps.map((_, i) => `<i class="${i < active ? "on" : ""}"></i>`).join("");
  }

  function updatePatience() {
    const p = Math.max(0, S.patience);
    $("#pfill").style.width = p + "%";
    $("#pbar").classList.toggle("low", p < 35);
    $("#pstate").textContent = p > 75 ? "железные" : p > 50 ? "пошатываются" : p > 25 ? "на грани" : p > 0 ? "сдают" : "всё, подсказываю";
  }

  function mascot() {
    document.querySelectorAll(".mascot").forEach(m => m.remove());
    const d = document.createElement("div");
    d.className = "mascot";
    d.innerHTML = `
      <svg width="54" height="58" viewBox="0 0 54 58" aria-hidden="true">
        <rect x="14" y="44" width="8" height="11" rx="4" fill="#C9603F"/>
        <rect x="32" y="44" width="8" height="11" rx="4" fill="#C9603F"/>
        <path d="M27 50C14 41 4 32 4 19 4 10 10 4 18 4c4 0 7 2 9 6 2-4 5-6 9-6 8 0 14 6 14 15 0 13-10 22-23 31z" fill="#E07A5F"/>
        <circle cx="19" cy="22" r="3.4" fill="#FFF7F0"/><circle cx="35" cy="22" r="3.4" fill="#FFF7F0"/>
        <circle cx="20" cy="22.6" r="1.7" fill="#4A3B33"/><circle cx="36" cy="22.6" r="1.7" fill="#4A3B33"/>
        <ellipse cx="13" cy="29" rx="4" ry="2.4" fill="#F3A98F" opacity=".8"/>
        <ellipse cx="41" cy="29" rx="4" ry="2.4" fill="#F3A98F" opacity=".8"/>
        <path d="M23 31c1.4 2 4 2 5.4 0" stroke="#4A3B33" stroke-width="1.6" stroke-linecap="round" fill="none"/>
      </svg>`;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 4700);
  }

  function miniHearts(n) {
    for (let i = 0; i < n; i++) {
      const h = document.createElement("span");
      h.className = "bigheart";
      h.textContent = pick(["♥", "♡", "❤", "💛"]);
      h.style.color = pick(["#E07A5F", "#F2B27F", "#A7C4A0", "#C9603F"]);
      h.style.left = (Math.random() * 96) + "vw";
      h.style.fontSize = (16 + Math.random() * 18) + "px";
      h.style.animationDelay = (Math.random() * .5) + "s";
      fx.appendChild(h);
      setTimeout(() => h.remove(), 4200);
    }
  }

  function confetti() {
    const colors = ["#E07A5F", "#FFCBAE", "#A7C4A0", "#F2CC8F", "#FFF0E6", "#C9603F"];
    for (let i = 0; i < 80; i++) {
      const c = document.createElement("i");
      c.className = "conf";
      const size = 6 + Math.random() * 8;
      c.style.left = Math.random() * 100 + "vw";
      c.style.width = size + "px";
      c.style.height = (size * (1 + Math.random())) + "px";
      c.style.background = colors[Math.floor(Math.random() * colors.length)];
      c.style.setProperty("--dx", (Math.random() * 180 - 90) + "px");
      c.style.setProperty("--rot", (Math.random() * 900 - 450) + "deg");
      c.style.animation = `fall ${2 + Math.random() * 1.8}s cubic-bezier(.2,.6,.4,1) ${Math.random() * .45}s forwards`;
      fx.appendChild(c);
      setTimeout(() => c.remove(), 4800);
    }
  }

  /* ---------- вход ---------- */
  function intro() {
    stopCounter();
    renderDots(0);
    $("#patience").classList.remove("show");
    stage.classList.remove("long");

    let resume = saved && saved.startedAt && !saved.done;
    let finished = saved && saved.done;

    if (finished) {
      S.attempts = saved.attempts || 0;
      S.hints = saved.hints || 0;
      S.giveups = saved.giveups || 0;
      S.spotMisses = saved.spotMisses || 0;
      S.secrets = saved.secrets || 0;
      S.patience = typeof saved.patience === "number" ? saved.patience : 100;
      S.startedAt = saved.startedAt || 0;
      S.doneAt = saved.doneAt || 0;
      S.heartSecret = saved.heartSecret === true;
      S.orders = Array.isArray(saved.orders) ? saved.orders : [];
      S.done = true;
    }

    stage.innerHTML = `
      <div class="card center">
        <div class="hero" id="hero">
          <svg width="92" height="92" viewBox="0 0 96 96" fill="none" aria-hidden="true">
            <rect x="10" y="24" width="76" height="54" rx="12" fill="#FFF7F0" stroke="#E07A5F" stroke-width="3"/>
            <path d="M12 30l34 26a4 4 0 004.5 0L84 30" stroke="#E07A5F" stroke-width="3" stroke-linecap="round"/>
            <path d="M48 62c-1-4-7-7-9-11-2-4 0-8 4-8 3 0 4 2 5 4 1-2 2-4 5-4 4 0 6 4 4 8-2 4-8 7-9 11z" fill="#E07A5F"/>
          </svg>
        </div>
        <span class="eyebrow">${Q.intro.eyebrow}</span>
        <h1>${Q.intro.title}</h1>
        <div class="counter"><span class="t">без тебя</span><span class="n" id="since">${sinceText()}</span></div>
        <p>${Q.intro.lede}</p>
        <p class="dim">${Q.intro.rules}</p>
        ${finished ? `<p class="dim" style="margin-top:8px">Похоже, ты уже дошла до конца. Можно открыть финал или пройти заново — с самого начала.</p>` : ""}
        ${finished ? `<button class="btn block" id="start">Пройти заново</button>
                     <button class="btn soft block" id="openFinale" style="margin-top:10px">Открыть финал</button>` : ""}
        ${!finished && resume ? `<button class="btn block" id="resume">Продолжить · шаг ${saved.step + 1}</button>
                     <button class="btn soft block" id="start" style="margin-top:10px">Начать заново</button>` : ""}
        ${!finished && !resume ? `<button class="btn block" id="start">Начать</button>` : ""}
      </div>`;

    startCounter();
    mascot();

    let pokes = 0;
    $("#hero").onclick = () => {
      if (++pokes === 5) { S.secrets++; save(); toast(Q.intro.secretToast, true); }
    };

    const startBtn = $("#start");
    if (startBtn) startBtn.onclick = () => {
      clearSave();
      Object.assign(S, {
        step: 0, attempts: 0, wrongInStep: 0, hints: 0, giveups: 0,
        spotMisses: 0, secrets: 0, dodges: 0, dodgeStop: false,
        patience: 100, startedAt: Date.now(), doneAt: 0,
        storySeen: false, dossierSeen: false, heartSecret: false, orders: [], done: false
      });
      toast(Q.intro.startToast, true);
      story();
    };

    if ($("#resume")) $("#resume").onclick = () => {
      Object.assign(S, {
        step: saved.step || 0,
        attempts: saved.attempts || 0,
        hints: saved.hints || 0,
        giveups: saved.giveups || 0,
        spotMisses: saved.spotMisses || 0,
        secrets: saved.secrets || 0,
        patience: typeof saved.patience === "number" ? saved.patience : 100,
        startedAt: saved.startedAt || Date.now(),
        doneAt: 0,
        storySeen: saved.storySeen === true,
        dossierSeen: saved.dossierSeen === true,
        heartSecret: saved.heartSecret === true,
        orders: Array.isArray(saved.orders) ? saved.orders : [],
        done: false
      });
      if (!S.storySeen) story();
      else if (!S.dossierSeen) dossier();
      else quiz();
    };

    if ($("#openFinale")) $("#openFinale").onclick = () => finale(true);

    if ($("#wipe")) $("#wipe").onclick = () => {
      clearSave();
      saved = null;
      S.done = false;
      intro();
    };
  }

  /* ---------- пролог ---------- */
  function story() {
    const st = Q.story;
    if (!st) return quiz();

    stopCounter();
    renderDots(0);
    $("#patience").classList.remove("show");
    $("#patience").style.display = "none";
    stage.classList.remove("long");

    stage.innerHTML = `
      <div class="card" id="storyCard">
        <span class="eyebrow">${st.eyebrow || "пролог"}</span>
        <h1>${st.title}</h1>
        <div class="story-text" id="storyText"></div>
        <div id="storyCta"></div>
        <div class="giveup" id="storySkipWrap"><button id="storySkip">показать текст сразу</button></div>
      </div>`;

    const el = $("#storyText");
    const full = st.lines.join("\n\n");
    let i = 0;
    let done = false;
    let timer = null;

    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      el.textContent = full;
      $("#storySkipWrap").style.display = "none";
      S.storySeen = true;
      save();
      $("#storyCta").innerHTML = `<button class="btn block" id="storyNext">${st.cta || "Дальше →"}</button>`;
      $("#storyNext").onclick = () => dossier();
    }

    function tick() {
      el.textContent = full.slice(0, ++i);
      if (i % 3 === 0) sfx.type();
      if (i < full.length) timer = setTimeout(tick, 16);
      else finish();
    }

    tick();
    el.onclick = finish;
    $("#storySkip").onclick = finish;
    mascot();
  }

  /* ---------- личное дело агента ---------- */
  function dossier() {
    S.dossierSeen = true;
    save();
    stopCounter();
    renderDots(0);
    $("#patience").classList.remove("show");
    stage.classList.remove("long");

    stage.innerHTML = `
      <div class="card">
        <span class="eyebrow">личное дело</span>
        <div class="agenthead">
          <div class="avatar">❤️</div>
          <div>
            <div class="aname">${Q.config.name}</div>
            <div class="acode">позывной «Солнце»</div>
          </div>
        </div>
        <div class="lrow"><span>Рост</span><b>компактный, но влиятельный</b></div>
        <div class="lrow"><span>Особая примета</span><b>мафиозник</b></div>
        <div class="lrow"><span>Допуск</span><b>только к подаркам</b></div>
        <div class="lrow"><span>Статус</span><b>в деле с самого начала</b></div>
        <div class="lrow"><span>Склонность</span><b>находить всё</b></div>
        <button class="btn block" id="agentNext">Открыть дело →</button>
      </div>`;

    mascot();
    $("#agentNext").onclick = () => quiz();
  }

  /* ---------- загадка ---------- */
  function quiz() {
    const s = Q.steps[S.step];
    S.wrongInStep = 0;
    S.dodges = 0;
    S.dodgeStop = false;
    renderDots(S.step);
    $("#patience").classList.add("show");
    $("#patience").style.display = "";
    updatePatience();
    stage.classList.remove("long");

    stage.innerHTML = `
      <div class="card" id="card">
        <span class="eyebrow">шаг ${S.step + 1} из ${Q.steps.length}</span>
        <h2>${s.q}</h2>
        <div class="opts" id="opts"></div>
        <div class="fb" id="fb"></div>
        <div id="confirmBox"></div>
        <div id="hintBox"></div>
        <div class="giveup"><button id="giveup">не получается — подскажи ответ</button></div>
      </div>`;

    s.opts.forEach((text, i) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.innerHTML = `<span class="key">${"АБВГ"[i]}</span><span>${text}</span>`;
      b.onclick = () => choose(i, b);
      $("#opts").appendChild(b);
    });

    $("#giveup").onclick = giveUp;

    save();
    nudge();
  }

  let idleTimer = null;
  function nudge() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (document.getElementById("card")) toast("Не торопись. Хотя… ну давай уже 👀");
    }, 42000);
  }

  function choose(i, btn) {
    const s = Q.steps[S.step];
    if (i === s.correct) {
      sfx.correct();
      [...$("#opts").children].forEach((el, n) => {
        el.disabled = true;
        el.classList.toggle("dim", n !== i);
        el.classList.add("found");
      });
      $("#fb").textContent = "";
      $("#confirmBox").innerHTML = "";
      stage.querySelector(".giveup").style.display = "none";
      return search();
    }
    if (S.wrongInStep >= 1 && !S.dodgeStop) return dodge(btn);
    askConfirm(i, btn);
  }

  const confirmPhrases = [
    "Ты уверена? Просто уточняю.",
    "Точно? Я бы на твоём месте присел.",
    "Ты уверена? Даже агент ФБР перепроверяет.",
    "Ладно. Но я предупреждал."
  ];
  const confirmYes = ["Да, уверена", "Да, я сказала", "ДА", "Ну да"];

  function askConfirm(i, btn) {
    btn.style.borderColor = "#F3C4C4";
    const n = Math.min(S.wrongInStep, confirmPhrases.length - 1);
    $("#confirmBox").innerHTML = `
      <div class="confirm">
        <div class="q">${confirmPhrases[n]}</div>
        <div class="row">
          <button id="no">Нет, передумала</button>
          <button id="yes">${confirmYes[Math.min(S.wrongInStep, confirmYes.length - 1)]}</button>
        </div>
      </div>`;
    $("#yes").onclick = () => { $("#confirmBox").innerHTML = ""; commitWrong(i, btn); };
    $("#no").onclick = () => {
      $("#confirmBox").innerHTML = "";
      btn.style.borderColor = "";
      toast("Молодец. Думай дальше, я подожду.", true);
    };
  }

  const dodgeLines = ["Убежал.", "Не поймала. Он против.", "Он не хочет быть ответом.", "Устал, но убежал.", "Мимо. Он быстрее, чем кажется."];

  function dodge(btn) {
    S.dodges++;
    sfx.whoosh();
    const dx = (Math.random() > .5 ? 1 : -1) * (45 + Math.random() * 55);
    const dy = -18 - Math.random() * 26;
    btn.classList.add("dodge");
    btn.style.transform = `translate(${dx}px,${dy}px) rotate(${(dx / 14).toFixed(1)}deg)`;
    setTimeout(() => { btn.style.transform = ""; }, 780);
    $("#fb").textContent = pick(dodgeLines);
    $("#confirmBox").innerHTML = "";
    if (S.dodges >= 3) {
      S.dodgeStop = true;
      setTimeout(() => toast("Всё, он устал бегать. Но ты всё равно не уверена.", true), 400);
    }
  }

  function commitWrong(i, btn) {
    const s = Q.steps[S.step];
    S.attempts++;
    S.wrongInStep++;
    sfx.wrong();
    S.patience = Math.max(0, S.patience - 17);
    updatePatience();
    btn.style.borderColor = "";
    btn.classList.add("wrong");
    btn.disabled = true;
    const card = $("#card");
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    $("#fb").textContent = pick(s.jokes[i] || ["Не-а. Подумай ещё, времени у тебя вагон."]);
    if (S.attempts === 1) toast("👀 Я всё вижу. И считаю попытки.");
    if (S.wrongInStep === 2) { showHint(); toast("Ладно, вот подсказка. Только никому.", true); }
    if (S.patience === 0) { showHint(); toast("Всё, не могу больше смотреть. Вот подсказка.", true); }
    save();
  }

  function showHint() {
    if (document.getElementById("hintBox").firstChild) return;
    S.hints++;
    const d = document.createElement("div");
    d.className = "hint";
    d.textContent = Q.steps[S.step].hint;
    document.getElementById("hintBox").appendChild(d);
    save();
  }

  function giveUp() {
    const s = Q.steps[S.step];
    S.giveups++;
    [...$("#opts").children].forEach((el, n) => {
      el.disabled = true;
      el.classList.toggle("dim", n !== s.correct);
      if (n === s.correct) el.classList.add("found");
    });
    stage.querySelector(".giveup").style.display = "none";
    $("#fb").textContent = "Ладно, подсказываю: «" + s.opts[s.correct] + "». Но ты всё равно умница.";
    toast("Попросила подсказку — записал. Но я не в обиде.", true);
    save();
    setTimeout(search, 900);
  }

  /* ---------- поиск ---------- */
  const coldJokes = [
    "Холодно. Даже мурашки.",
    "Мимо. Но направление верное.",
    "Нет. Зато теперь ты знаешь, где он не лежит.",
    "Холодно. Даже агент ФБР не ищет так долго.",
    "Мафиозник бы уже нашёл. Но он сейчас занят.",
    "Холодно. В Fortnite ты быстрее находишь лут."
  ];

  function search() {
    const s = Q.steps[S.step];
    stage.innerHTML = `
      <div class="card" id="card2">
        <span class="eyebrow">ты в ${s.room}</span>
        <h2>Где именно искать?</h2>
        <p class="dim" style="margin-top:-4px">Правило простое: ткни — и я скажу «горячо» или «холодно».</p>
        <div class="spots" id="spots"></div>
        <div class="fb" id="fb2"></div>
        <div class="giveup"><button id="notyet">я ещё не дошла</button></div>
      </div>`;
    s.spots.forEach(([name, ico], i) => {
      const b = document.createElement("button");
      b.className = "spot";
      b.innerHTML = `<span class="ico">${ico}</span>${name}`;
      b.onclick = () => spotPick(i, b);
      $("#spots").appendChild(b);
    });
    $("#notyet").onclick = () => toast("Не торопись. Я никуда не ухожу.", true);
    nudge();
  }

  function spotPick(i, btn) {
    const s = Q.steps[S.step];
    if (i !== s.spotCorrect) {
      sfx.wrong();
      S.spotMisses++;
      btn.classList.add("cold");
      btn.disabled = true;
      $("#fb2").textContent = pick(coldJokes);
      const card = $("#card2");
      card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
      save();
      return;
    }
    [...$("#spots").children].forEach((el, n) => {
      el.disabled = true;
      el.classList.toggle("dim", n !== i);
      if (n === i) el.classList.add("hot");
    });
    sfx.correct();
    $("#fb2").textContent = s.hot || "Горячо! Вот он.";
    if (navigator.vibrate) navigator.vibrate(60);
    miniHearts(12);
    setTimeout(reveal, 850);
  }

  /* ---------- подарок найден ---------- */
  const quips = ["Так держать, дизайнер от бога.", "Заказчик доволен.", "Приёмка продолжается.", "Я знал, что ты справишься.", "Это было красиво."];

  function reveal() {
    const s = Q.steps[S.step];
    sfx.gift();
    stage.innerHTML = `
      <div class="card" id="card3">
        <div class="giftbox" aria-hidden="true">
          <svg width="84" height="84" viewBox="0 0 84 84" fill="none">
            <rect x="13" y="36" width="58" height="42" rx="8" fill="#F2B27F"/>
            <rect x="9" y="26" width="66" height="15" rx="7" fill="#E07A5F"/>
            <rect x="37" y="26" width="10" height="52" fill="#C9603F" opacity=".9"/>
            <path d="M42 26c-9 0-15-4-15-10 0-5 4-9 9-9 4 0 6 4 6 9 0-5 2-9 6-9 5 0 9 4 9 9 0 6-6 10-15 10z" fill="#C9603F"/>
            <path d="M42 62c-.5-2-3.5-3.5-4.5-5.5-1-2 0-4 2-4 1.5 0 2 1 2.5 2 .5-1 1-2 2.5-2 2 0 3 2 2 4-1 2-4 3.5-4.5 5.5z" fill="#FFF7F0"/>
          </svg>
        </div>
        <div class="center">
          <span class="eyebrow">подарок ${S.step + 1} из ${Q.steps.length}</span>
          <h2>Нашла!</h2>
          <p>${s.ok}</p>
          <div class="quip">${pick(quips)}</div>
        </div>
        <div class="why">${s.why}</div>
        <div class="letter"><span class="tag">письмо · часть ${S.step + 1} из ${Q.steps.length}</span>${Q.letter[S.step]}</div>
        <button class="btn block" id="next">${S.step + 1 < Q.steps.length ? "Дальше →" : "К финалу →"}</button>
      </div>`;
    miniHearts(14);
    mascot();
    save();

    $("#next").onclick = () => {
      S.step++;
      S.wrongInStep = 0;
      if (S.step < Q.steps.length) {
        quiz();
        if (S.step === 1) toast("Половина пути. Я уже горжусь.");
        if (S.step === 2) toast("Последний рывок. Там самое интересное.");
      } else {
        finale(false);
      }
    };
  }

  /* ---------- финал ---------- */
  function fmtTime(ms) {
    const t = Math.max(0, Math.round(ms / 1000));
    if (t < 60) return t + " сек";
    return Math.floor(t / 60) + " мин " + (t % 60 ? (t % 60) + " сек" : "").trim();
  }

  function renderBadges() {
    const minutes = S.startedAt ? (Date.now() - S.startedAt) / 60000 : 99;
    const ctx = {
      attempts: S.attempts, hints: S.hints, giveups: S.giveups,
      spotMisses: S.spotMisses, secrets: S.secrets, minutes: minutes,
      heartSecret: S.heartSecret
    };
    const html = Q.achievements.map(a => {
      const ok = !!a.test(ctx);
      return `<div class="badge ${ok ? "" : "locked"}">
        <span class="ico">${a.ico}</span>
        <span>${a.name}<br><span style="font-weight:400;font-size:10.5px;color:var(--muted)">${ok ? a.note : "не сегодня"}</span></span>
      </div>`;
    }).join("");
    const box = $("#badges");
    if (box) box.innerHTML = html;
  }

  /* ---------- открытка на память ---------- */
  async function saveCard() {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}

    const W = 1080, H = 1350;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");

    g.fillStyle = "#FFF3E9";
    g.fillRect(0, 0, W, H);

    const px = 64, py = 64, pw = W - 128, ph = H - 128, r = 44;
    g.save();
    g.beginPath();
    g.moveTo(px + r, py);
    g.arcTo(px + pw, py, px + pw, py + ph, r);
    g.arcTo(px + pw, py + ph, px, py + ph, r);
    g.arcTo(px, py + ph, px, py, r);
    g.arcTo(px, py, px + pw, py, r);
    g.closePath();
    g.fillStyle = "#FFFCF9";
    g.fill();
    g.restore();

    g.setLineDash([14, 12]);
    g.lineWidth = 3;
    g.strokeStyle = "#FFD9C0";
    g.strokeRect(px + 18, py + 18, pw - 36, ph - 36);
    g.setLineDash([]);

    /* шапка */
    g.fillStyle = "#C9603F";
    g.font = '800 24px "Nunito", sans-serif';
    g.fillText("ДЕЛО", px + 56, py + 92);

    g.fillStyle = "#4A3B33";
    g.font = '700 58px "Comfortaa", sans-serif';
    g.fillText("№ " + DAYS, px + 56, py + 162);

    g.fillStyle = "#A08B7F";
    g.font = '700 21px "Nunito", sans-serif';
    g.fillText("закрыто · вещдоков " + Q.steps.length + " из " + Q.steps.length, px + 56, py + 202);

    /* штамп */
    const cx = W - 200, cy = py + 132;
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.2);
    g.strokeStyle = "rgba(201,96,63,.85)";
    g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, 84, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 72, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "rgba(201,96,63,.9)";
    g.textAlign = "center";
    g.font = '900 17px "Nunito", sans-serif';
    g.fillText("ДЕЛО", 0, -14);
    g.fillText("ЗАКРЫТО", 0, 12);
    g.font = '900 20px "Nunito", sans-serif';
    g.fillText("✓", 0, 42);
    g.restore();
    g.textAlign = "left";

    g.strokeStyle = "#F0DCCC";
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(px + 56, py + 238); g.lineTo(px + pw - 56, py + 238); g.stroke();

    /* письмо */
    const maxW = pw - 112;
    g.fillStyle = "#5E4A3E";
    g.font = '600 32px "Nunito", sans-serif';
    const lineH = 47;
    let y = py + 300;

    const paras = Q.letter.join("\n\n").split("\n\n");
    paras.forEach((par, pi) => {
      let line = "";
      par.split(" ").forEach((w) => {
        const test = line ? line + " " + w : w;
        if (g.measureText(test).width > maxW && line) {
          g.fillText(line, px + 56, y);
          y += lineH;
          line = w;
        } else {
          line = test;
        }
      });
      if (line) { g.fillText(line, px + 56, y); y += lineH; }
      if (pi < paras.length - 1) y += 20;
    });

    /* ордера */
    y += 26;
    g.strokeStyle = "#F0DCCC";
    g.beginPath(); g.moveTo(px + 56, y); g.lineTo(px + pw - 56, y); g.stroke();
    y += 46;

    g.fillStyle = "#B99C88";
    g.font = '800 15px "Nunito", sans-serif';
    g.fillText("ОРДЕРА НА ВЫПОЛНЕНИЕ", px + 56, y);
    y += 40;

    g.fillStyle = "#4A3B33";
    g.font = '600 21px "Nunito", sans-serif';
    const colW = (maxW - 30) / 2;
    Q.coupons.forEach(([ico, txt], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = px + 56 + col * (colW + 30);
      const yy = y + row * 36;
      g.fillStyle = "#C9603F";
      g.font = '800 15px "Nunito", sans-serif';
      g.fillText(String(i + 1).padStart(3, "0"), x, yy);
      g.fillStyle = "#4A3B33";
      g.font = '600 21px "Nunito", sans-serif';
      g.fillText(txt, x + 36, yy);
    });
    y += Math.ceil(Q.coupons.length / 2) * 36 + 34;

    /* подпись */
    g.fillStyle = "#C9603F";
    g.font = '700 34px "Comfortaa", sans-serif';
    g.fillText(Q.config.name + ", спасибо, что ты есть", px + 56, y);
    y += 40;
    g.fillStyle = "#A08B7F";
    g.font = '600 22px "Nunito", sans-serif';
    g.fillText("это не ремонт — но тоже на всю жизнь", px + 56, y);

    g.textAlign = "center";
    g.fillStyle = "#B99C88";
    g.font = '800 16px "Nunito", sans-serif';
    g.fillText(DAYS + " ДНЯ · " + Q.steps.length + " ВЕЩДОКА · ВЕРДИКТ 11/10", W / 2, H - py - 92);
    g.fillStyle = "#E07A5F";
    g.font = '400 26px "Nunito", sans-serif';
    g.fillText("♥   ♥   ♥", W / 2, H - py - 50);
    g.textAlign = "left";

    const url = cv.toDataURL("image/png");

    let file = null;
    try {
      const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
      if (blob) file = new File([blob], "delo-52.png", { type: "image/png" });
    } catch (e) {}
    const canShareFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));

    $("#modalCard").style.maxWidth = "420px";
    $("#modalCard").innerHTML = `
      <h2 style="margin-bottom:4px">Дело готово</h2>
      <img src="${url}" alt="Открытка по делу" style="width:100%;border-radius:14px;border:1px solid #F0DCCC">
      <p style="font-size:12px;color:#A08B7F;margin:10px 0 0">${canShareFiles
        ? "Нажми «Сохранить в Фото» и выбери в меню «Сохранить изображение»."
        : "Долгое нажатие на картинку → «Сохранить в Фото»."}</p>
      ${canShareFiles ? `<button class="btn block" id="savePhoto" style="margin-top:10px">Сохранить в Фото</button>` : ""}
      <a class="btn soft block" download="delo-52.png" href="${url}" style="text-decoration:none;margin-top:8px">скачать файлом</a>
      <button class="btn soft block" id="closeModal" style="margin-top:8px">закрыть</button>`;

    $("#modal").classList.add("show");
    $("#closeModal").onclick = () => $("#modal").classList.remove("show");

    if (canShareFiles) {
      $("#savePhoto").onclick = async () => {
        try {
          await navigator.share({ files: [file], title: "Дело № 52", text: "Дело закрыто. Агент Лера справилась." });
        } catch (e) {}
      };
    }
  }

  let typeTimer = null;
  function typeLetter() {    const el = $("#type");
    if (!el) return;
    const text = Q.letter.join("\n\n");
    let i = 0;
    el.textContent = "";
    const tick = () => {
      if (!el.isConnected) return;
      el.textContent = text.slice(0, ++i);
      if (i < text.length) typeTimer = setTimeout(tick, 14);
    };
    tick();
    $(".fullltr").onclick = () => { clearTimeout(typeTimer); el.textContent = text; };
  }

  function finale(fromSave) {
    stopCounter();
    clearTimeout(idleTimer);
    renderDots(Q.steps.length);
    $("#patience").classList.remove("show");
    $("#patience").style.display = "none";
    stage.classList.add("long");

    const time = S.startedAt ? fmtTime((S.doneAt || Date.now()) - S.startedAt) : "—";
    const f = Q.finale;

    stage.innerHTML = `
      <div class="card finale">
        <div class="center">
          <span class="eyebrow">${Q.steps.length} из ${Q.steps.length} · я дома</span>
          <span class="heart" id="bigHeart">❤️</span>
          <h1>${f.title}</h1>
        </div>

        <div class="fullltr"><span class="tag">письмо целиком</span><span id="type"></span></div>

        <div class="center">
          <p style="font-size:13px;color:var(--muted);margin:0">Ордера на выполнение. Действуют бессрочно, исполняются даже в три ночи.</p>
        </div>
        <div class="coupons" id="coupons"></div>

        <div class="cert">
          <div class="dhead">
            <span class="no" id="caseNo">дело № ${DAYS}</span>
            <span class="sec">совершенно секретно</span>
          </div>
          <div class="l"><span>Агент</span><b>${Q.config.name}</b></div>
          <div class="l"><span>Куратор</span><b>муж</b></div>
          <div class="l"><span>Вещдоков изъято</span><b>${Q.steps.length} из ${Q.steps.length}</b></div>
          <div class="l"><span>Длительность операции</span><b>${DAYS} дня</b></div>
          <div class="l"><span>Попыток</span><b>${S.attempts || "с первого раза"}</b></div>
          <div class="l"><span>Время</span><b>${time}</b></div>
          <div class="l"><span>Статус</span><b>раскрыто</b></div>
          <div class="l"><span>Вердикт</span><b>11 / 10</b></div>

          <div class="merits">
            <div class="mh">приметы подозреваемого</div>
            <div class="l"><span>Рост</span><b>высокий</b></div>
            <div class="l"><span>Особая примета</span><b>чемодан</b></div>
            <div class="l"><span>Отсутствовал</span><b>${DAYS} дня</b></div>
            <div class="l"><span>Склонен</span><b>к подаркам</b></div>
            <div class="l"><span>Фото</span><b>засекречено</b></div>
          </div>

          <div class="stamparea" id="stampArea">
            <div class="seal">место<br>для печати</div>
            <div class="stamp" id="stamp">ДЕЛО<br>ЗАКРЫТО<br>✓</div>
          </div>
        </div>

        <div class="center" style="margin-top:14px;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);font-weight:800">ачивки</div>
        <div class="badges" id="badges"></div>

        <button class="btn block" id="accept">Закрыть дело</button>
        <button class="btn soft block" id="savecard" style="margin-top:10px">Сохранить в Фото</button>
        <button class="btn soft block" id="share" style="margin-top:10px">Поделиться делом</button>
        <button class="btn block" id="hug" style="margin-top:10px;background:linear-gradient(180deg,#F09A82,#E07A5F)">Обнять</button>
        <div class="center"><button class="btn soft small" id="complain" style="margin-top:10px">пожаловаться на куратора</button></div>

        <div class="secret center"><button id="fourth">а четвёртый подарок?</button></div>

        <p class="ps center">${f.closing}</p>
        <p class="ps center" style="border:0;padding-top:0">P.S. ${f.ps}</p>
        <div class="foot center" id="thanks" style="margin-top:8px"></div>
      </div>`;

    $("#coupons").innerHTML = Q.coupons.map(([ico, txt], i) => {
      const used = S.orders.includes(i);
      return `<button class="coupon ${used ? "used" : ""}" data-i="${i}">
        <span class="cnum">ордер № ${String(i + 1).padStart(3, "0")}</span>
        <span class="cbody">${ico} ${txt}</span>
        <span class="act">${used ? "✓ исполнено" : "исполнить"}</span>
      </button>`;
    }).join("");

    [...document.querySelectorAll(".coupon")].forEach(c => {
      c.onclick = () => {
        const i = Number(c.dataset.i);
        if (S.orders.includes(i)) return;
        S.orders.push(i);
        save();
        c.classList.add("used");
        c.querySelector(".act").textContent = "✓ исполнено";
        toast("Ордер исполнен. Срок годности — всегда.", true);
        miniHearts(10);
      };
    });

    renderBadges();
    typeLetter();
    S.done = true;
    if (!S.doneAt) S.doneAt = Date.now();
    save();

    $("#accept").onclick = () => {
      $("#stamp").classList.add("on");
      $("#stampArea").classList.add("done");
      sfx.stamp();
      if (navigator.vibrate) navigator.vibrate(80);
      confetti();
      $("#thanks").textContent = S.giveups
        ? "дело закрыто ✓ (подсказок попросила: " + S.giveups + ")"
        : "дело закрыто ✓";
      $("#accept").textContent = "Дело закрыто ✓";
    };

    $("#hug").onclick = () => {
      sfx.hug();
      miniHearts(40);
      $("#hug").textContent = "не отпускай ♥";
      toast("Это и есть четвёртый подарок.", true);
    };

    $("#complain").onclick = () => toast("Жалоба приобщена к делу. Отклонена за неимением состава преступления.", true);

    $("#savecard").onclick = saveCard;

    $("#share").onclick = async () => {
      const url = location.href.split("?")[0];
      const data = { title: "Дело № 52", text: "Дело закрыто. Агент Лера справилась.", url };
      try {
        if (navigator.share) {
          await navigator.share(data);
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(url);
          toast("Ссылка скопирована.", true);
        } else {
          toast(url, true);
        }
      } catch (e) {}
    };

    let heartTaps = 0;
    $("#bigHeart").onclick = () => {
      if (++heartTaps < 3) return;
      S.heartSecret = true;
      save();
      renderBadges();
      sfx.gift();
      miniHearts(16);
      $("#modalCard").style.maxWidth = "380px";
      $("#modalCard").innerHTML = `
        <span class="big">🎖</span>
        <h2 style="margin-bottom:6px">Вне штата</h2>
        <p style="font-size:14.5px;color:#6E5A4D">За особые заслуги перед куратором.<br>В штат не берём — слишком ценный кадр.</p>
        <button class="btn soft block" id="closeModal">закрыть</button>`;
      $("#modal").classList.add("show");
      $("#closeModal").onclick = () => $("#modal").classList.remove("show");
    };

    let caseTaps = 0;
    $("#caseNo").onclick = () => {
      if (++caseTaps < 5) return;
      S.secrets++;
      save();
      renderBadges();
      sfx.gift();
      $("#modalCard").style.maxWidth = "380px";
      $("#modalCard").innerHTML = `
        <span class="big">🕶</span>
        <h2 style="margin-bottom:6px">Вне подозрений</h2>
        <p style="font-size:14.5px;color:#6E5A4D">Мафиозник внутри тебя официально вне подозрений.<br>Дело прекращено за отсутствием состава преступления.</p>
        <p style="font-size:10px;color:#B99C88;letter-spacing:.14em;text-transform:uppercase;margin:14px 0 0">агент фбр подтверждает</p>
        <button class="btn soft block" id="closeModal">закрыть</button>`;
      $("#modal").classList.add("show");
      $("#closeModal").onclick = () => $("#modal").classList.remove("show");
    };

    $("#fourth").onclick = () => {
      S.secrets++;
      save();
      renderBadges();
      $("#modalCard").innerHTML = `
        <span class="big">🤍</span>
        <h2 style="margin-bottom:6px">Четвёртый подарок</h2>
        <p style="font-size:14.5px;color:#6E5A4D">${f.fourth}</p>
        <button class="btn soft block" id="closeModal">закрыть</button>`;
      $("#modal").classList.add("show");
      $("#closeModal").onclick = () => $("#modal").classList.remove("show");
    };
  }

  $("#modal").onclick = (e) => { if (e.target.id === "modal") $("#modal").classList.remove("show"); };

  /* ---------- старт ---------- */
  intro();
})();

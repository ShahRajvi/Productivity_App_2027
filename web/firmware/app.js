{
const M = window.MODULES, P = window.PLAN, S = Store.S, main = document.getElementById("main");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const txt = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const mdHtml = Lessons.html;
const byId = Object.fromEntries(M.map(m => [m.id, m])), TOPIC = {}, QUIZ = {};
M.forEach(m => { m.topics.forEach(t => TOPIC[t[0]] = { m, t }); m.quiz.forEach(q => QUIZ[q[0]] = { m, q }); });

/* dates: local days as YYYY-MM-DD */
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const add = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return ymd(d); };
const diff = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const say = (s, o = { month: "short", day: "numeric" }) => day(s).toLocaleDateString("en-US", o);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
/* On your own server a new person's course waits until they start it. */
const going = () => !window.LW_FRESH || !!S.settings.main?.start;
const start = () => S.settings.main?.start || (window.LW_FRESH ? add(ymd(), -((day(ymd()).getDay() + 6) % 7)) : P.start);
const rawWeek = () => Math.floor(diff(start(), ymd()) / 7) + 1;
const week = () => Math.min(P.weeks, Math.max(1, rawWeek()));
const weekStart = n => add(start(), (n - 1) * 7);

/* progress */
const done = id => S.modules[TASKS[id]?.m]?.done?.[id] || null;
const TASKS = {}; M.forEach(m => { m.topics.forEach(t => TASKS[t[0]] = { m: m.id, type: "study", week: t[1], title: t[2] }); m.build.forEach(b => TASKS[b[0]] = { m: m.id, type: "build", week: b[1], title: b[2] }); });
["parts", "work"].forEach(k => P[k].forEach(p => TASKS[p[0]] = { m: "extra" }));
const count = a => a.filter(x => done(x[0])).length;
const pct = m => Math.round((count(m.topics) + count(m.build)) / (m.topics.length + m.build.length) * 100);
const attempts = () => Object.values(S.attempts).sort((a, b) => a.at < b.at ? -1 : 1);
const best = id => { const a = attempts().filter(x => x.module === id && x.total >= Math.min(8, byId[id].quiz.length)); return a.length ? Math.max(...a.map(x => Math.round(x.score / x.total * 100))) : null; };
const mins = f => Object.values(S.sessions).filter(f).reduce((a, s) => a + s.minutes, 0);
const inWeek = n => s => s.date >= weekStart(n) && s.date < weekStart(n + 1);
const hrs = m => +(m / 60).toFixed(1);

/* review schedule: a right answer on a due card moves it one step along; a wrong one starts it again */
const STEPS = [1, 3, 7, 14, 30, 60];
const due = () => Object.keys(S.cards).filter(id => (QUIZ[id] || TOPIC[id]) && S.cards[id].due <= ymd()).sort((a, b) => S.cards[a].due < S.cards[b].due ? -1 : 1);
const review = (id, ok) => {
  const c = S.cards[id], t = ymd(); let step = c?.step ?? -1;
  if (ok && c && c.due > t) return;
  step = ok ? Math.min(step + (c ? 1 : 2), STEPS.length - 1) : 0;
  Store.save("cards", id, { step, due: add(t, STEPS[step]), last: t, seen: (c?.seen || 0) + 1, missed: (c?.missed || 0) + (ok ? 0 : 1) });
};

/* page state that a new version of the page hands back */
let Q = null, D = {}, wk = null, lastHtml = "", dirty = false; const open = new Set(), figs = {};
const off = () => Store.ready() ? "" : "disabled";
const tick = (id, label) => `<label class="tick"><input type="checkbox" id="c-${id}" data-tick="${id}" ${done(id) ? "checked" : ""} ${off()} aria-label="Done: ${esc(label)}"></label>`;
const topicRow = t => `<li class="${done(t[0]) ? "done" : ""}">${tick(t[0], t[2])}<a class="body go" href="#${t[0]}">${txt(t[2])}</a></li>`;
const buildRow = b => `<li class="${done(b[0]) ? "done" : ""}">${tick(b[0], b[2])}<a class="body go" href="#${b[0]}">${txt(b[2])}</a></li>`;
const meter = p => `<div class="meter" role="img" aria-label="${p}%"><i style="width:${p}%"></i></div>`;
const weeksOf = m => m.weeks[0] === m.weeks[1] ? `Week ${m.weeks[0]}` : `Weeks ${m.weeks[0]}–${m.weeks[1]}`;
const datesOf = m => `${say(weekStart(m.weeks[0]))} – ${say(add(weekStart(m.weeks[1] + 1), -1))}`;
const input = (id, attrs, def = "") => `<input id="${id}" data-draft ${attrs} value="${esc(D[id] ?? def)}">`;

const V = {};
/* ---- the daily session ---- */
const hoursOn = d => (S.settings.main?.days || P.days)[(day(d).getDay() + 6) % 7];
const ORDER = { topic: M.flatMap(m => m.topics.map(t => ({ id: t[0], w: t[1], n: m.n }))).sort((a, b) => a.w - b.w || a.n - b.n), build: M.flatMap(m => m.build.map(t => ({ id: t[0], w: t[1], n: m.n }))).sort((a, b) => a.w - b.w || a.n - b.n) };
const planDay = (d = ymd()) => {
  const w = week(), left = ORDER.topic.filter(t => !done(t.id)), now = left.filter(t => t.w <= w);
  let days = 0; for (let x = d; x < weekStart(w + 1); x = add(x, 1)) if (hoursOn(x) > 0) days++;
  const n = now.length ? Math.min(3, Math.max(1, Math.ceil(now.length / Math.max(1, days)))) : 1, topics = left.slice(0, n).map(t => t.id), lim = Math.max(w, left[0]?.w || w);
  return { topics, builds: ORDER.build.filter(b => !done(b.id) && b.w <= lim).slice(0, 1).map(b => b.id) };
};
const today = () => S.days[ymd()];
const questionsFor = ids => M.flatMap(m => m.quiz).filter(q => ids.includes(q[1])).map(q => q[0]);
const steps = s => { const h = (hoursOn(ymd()) || 2) * 60, r5 = x => Math.max(5, Math.round(x / 5) * 5), out = [];
  if (due().length || s.reviewed) out.push({ k: "review", t: "Warm up", d: s.reviewed ? "Reviewed" : plural(Math.min(20, due().length), "card") + " due", m: r5(h * .05), ok: s.reviewed });
  s.topics.forEach(id => out.push({ k: "learn", id, t: "Learn", d: TOPIC[id].t[2], m: r5(h * .25 / s.topics.length), ok: !!done(id) }));
  const q = questionsFor(s.topics); if (q.length) out.push({ k: "check", t: "Check", d: plural(q.length, "question") + " on today’s topics", m: Math.max(5, q.length), ok: !!s.checked });
  s.builds.forEach(id => out.push({ k: "build", id, t: "Build", d: TASKS[id].title, m: r5(h * .6), ok: !!(s.built || done(id)) }));
  out.push({ k: "write", t: "Write", d: "What you decided, and why", m: r5(h * .1), ok: !!s.note });
  out.push({ k: "finish", t: "Finish", d: "Log your time", m: 0, ok: !!s.finishedAt }); return out; };
const dayModule = s => TOPIC[s.topics[0]]?.m || byId[TASKS[s.builds[0]]?.m] || M[9];
const setDay = p => Store.save("days", ymd(), p);

V.today = () => {
  if (!going()) return `<section class="band read stackv"><h1>A 16-week firmware course</h1><p>Nothing is scheduled yet. Start the course to get a study session for each day, or look around first under Plan and Learn.</p><div class="row"><button class="pri" id="begin" data-act="begin" ${off()}>Start the course this week</button></div></section>`;
  const raw = rawWeek(), cur = week(), n = wk ?? cur, mods = M.filter(m => m.weeks[0] <= n && m.weeks[1] >= n), s = today(), plan = s || { ...planDay() }, st = steps(plan);
  const late = Object.entries(TASKS).filter(([id, t]) => t.week < Math.min(raw, P.weeks + 1) && !done(id)).length;
  const h = hrs(mins(inWeek(cur))), last = Object.entries(S.sessions).sort((a, b) => a[1].at < b[1].at ? 1 : -1).slice(0, 4);
  const pos = Math.max(0, Math.min(1, (diff(start(), ymd()) + .5) / (P.weeks * 7))) * 100, all = !plan.topics.length && !plan.builds.length, off0 = !s && !hoursOn(ymd());
  const names = M.filter(m => m.weeks[0] <= cur && m.weeks[1] >= cur).map(m => m.short).join(" and ");
  const title = raw < 1 ? `Starts ${say(start(), { weekday: "long", month: "long", day: "numeric" })}` : raw > P.weeks ? "The 16 weeks are over" : `Week ${raw}, ${day(ymd()).toLocaleDateString("en-US", { weekday: "long" })}: ${names}`;
  return `<section class="band mask hero"><div><h1>${title}</h1>
    ${all ? `<p style="margin-top:14px">You have finished every topic and build. Keep the reviews going.</p><a class="btn pri" style="margin-top:16px" href="#refresh">Open refresher</a>` :
      `<ol class="steps">${st.slice(0, -1).map(x => `<li class="${x.ok ? "ok" : ""}"><b>${x.t}</b><span>${txt(x.d)}</span><small>${x.ok ? "done" : x.m + " min"}</small></li>`).join("")}</ol>
      <div class="row">${s?.finishedAt ? `<b>Done for today.</b><button id="more" data-act="more" ${off()}>Do another session</button>` : `<button class="pri big2" id="go" data-act="go" ${off()}>${s ? "Continue today’s session" : "Start today’s session"}</button>${off0 ? "<small>A rest day in your schedule. Start only if you want to.</small>" : ""}`}</div>`}</div>
    <div><div class="trace">${M.map(m => { const w = (m.weeks[1] - m.weeks[0] + 1) / 16 * 100, l = (m.weeks[0] - 1) / 16 * 100; return `<a class="lab" href="#${m.id}">${m.short}</a><a class="ch" href="#${m.id}" aria-label="${m.name}, ${weeksOf(m)}, ${pct(m)}% done" tabindex="-1"><i style="left:${l}%;width:${w}%;--p:${pct(m)}%"></i></a>`; }).join("")}
    <small>Week</small><div class="wk">${[...Array(16)].map((_, i) => `<span class="${raw === i + 1 ? "now" : ""}">${i + 1}</span>`).join("")}</div>${raw >= 1 && raw <= 16 ? `<div class="cursor" style="left:calc(var(--c,112px) + (100% - var(--c,112px)) * ${pos / 100})"></div>` : ""}</div></div></section>
  <section class="band cols"><div class="stackv"><div class="row between"><h2>${n === cur ? "The whole week" : "Week " + n}</h2><div class="row"><button class="quiet" id="wk-p" data-act="wk" data-n="${n - 1}" ${n <= 1 ? "disabled" : ""}>Earlier week</button><button class="quiet" id="wk-n" data-act="wk" data-n="${n + 1}" ${n >= P.weeks ? "disabled" : ""}>Later week</button></div></div>
    <p class="dim">${say(weekStart(n))} to ${say(add(weekStart(n + 1), -1))}.${late ? ` ${plural(late, "item")} from earlier weeks still open; your sessions take those first.` : ""}</p>
    ${mods.map(m => `<h3><a href="#${m.id}">${m.name}</a></h3>${n === m.weeks[1] ? `<p><b>Done when:</b> ${m.done}</p>` : ""}<ul class="list">${m.topics.filter(t => t[1] === n).map(topicRow).join("")}${m.build.filter(b => b[1] === n).map(buildRow).join("")}</ul>`).join("")}</div>
  <div class="stackv"><h2>Time this week</h2><p class="big" style="font-size:34px">${h} of ${P.hours} hours</p>${meter(Math.min(100, h / P.hours * 100))}
    <div>${Object.entries(P.split).map(([k, [l, t]]) => { const x = hrs(mins(s => inWeek(cur)(s) && s.kind === k)); return `<div class="mrow"><span>${l}</span>${meter(Math.min(100, x / t * 100))}<span>${x} / ${t} h</span></div>`; }).join("")}</div>
    <h3>Add time by hand</h3><form id="log" class="row"><select id="lg-k" data-draft aria-label="Kind of work">${Object.entries(P.split).map(([k, v]) => `<option value="${k}" ${(D["lg-k"] || "build") === k ? "selected" : ""}>${v[0]}</option>`).join("")}</select>${input("lg-m", `type="number" min="5" max="960" step="5" required inputmode="numeric" aria-label="Minutes" style="width:92px"`, "60")}<span>minutes</span>${input("lg-d", `type="date" max="${ymd()}" aria-label="Day, if not today"`)}<button ${off()}>Log time</button></form><small>Leave the date empty for today. A finished session logs its own time.</small>
    ${last.length ? `<ul class="list">${last.map(([id, s]) => `<li style="grid-template-columns:minmax(0,1fr) auto"><span class="body">${say(s.date)}: ${P.split[s.kind]?.[0] || esc(s.kind)}, ${esc(s.minutes)} min</span><button class="quiet" id="x-${esc(id)}" data-act="unlog" data-id="${esc(id)}" ${off()}>Remove</button></li>`).join("")}</ul>` : ""}</div></section>`;
};

/* one lesson or build guide; text comes from lessons/mN.md */
const lessonBody = id => { const m = TOPIC[id]?.m || byId[TASKS[id].m], L = Lessons.get(m.id, () => paint(true)); return L === null ? `<p class="dim">Loading the lesson…</p>` : L[id] ? mdHtml(L[id]) : TOPIC[id] ? `<p>${txt(TOPIC[id].t[3])}</p>` : ""; };
const buildCmd = id => { const b = byId[TASKS[id].m].build.find(x => x[0] === id); return b[3] ? `<pre><code>${esc(b[3])}</code></pre>` : ""; };
const lesson = id => { const T = TOPIC[id], m = T ? T.m : byId[TASKS[id].m], L = [...m.topics, ...m.build], i = L.findIndex(x => x[0] === id), q = T ? questionsFor([id]) : [], isDone = done(id);
  return `<section class="band read stackv"><p><a href="#${m.id}">Module ${m.n}: ${m.name}</a> <span class="dim">Week ${TASKS[id].week}, ${T ? "topic" : "build"}</span></p><h1>${txt(TASKS[id].title)}</h1>
    ${T ? `<div class="why"><p><b>In short.</b> ${txt(T.t[3])}</p></div>` : buildCmd(id)}<div class="md stackv">${lessonBody(id)}</div>
    <div class="row" style="margin-top:34px"><button class="${isDone ? "" : "pri"}" id="ld" data-act="toggle" data-id="${id}" ${off()}>${isDone ? "Done. Mark as not done" : T ? "I can explain this" : "I built this"}</button>${q.length ? `<button id="lq" data-act="topicquiz" data-id="${id}" ${off()}>Check yourself, ${plural(q.length, "question")}</button>` : ""}</div>
    <div class="row between" style="margin-top:26px">${i ? `<a class="btn" href="#${L[i - 1][0]}">Previous</a>` : "<span></span>"}${L[i + 1] ? `<a class="btn" href="#${L[i + 1][0]}">Next: ${txt(TASKS[L[i + 1][0]].title.length > 44 ? "build step" : TASKS[L[i + 1][0]].title)}</a>` : ""}</div></section>`; };

const PROMPTS = ["What did you decide today, and which option did you reject?", "What surprised you, and what would you check first next time?", "Explain today’s topic to a new team member in five sentences.", "Which assumption did today’s work rest on, and how would you test it?", "Where would this go wrong in a shipped product, and who would notice?"];
V.session = () => { if (!going()) return V.today(); const s = today(); if (!s) return `<section class="band read stackv"><h1>No session yet today</h1><button class="pri" id="go" data-act="go" ${off()}>Start today’s session</button></section>`;
  if (Q?.ret) return runner();
  const st = steps(s), i = Math.min(s.pos || 0, st.length - 1), x = st[i], rail = `<div class="rail">${st.map((y, k) => `<button id="s${k}" data-act="step" data-n="${k}" class="${y.ok ? "ok" : ""}" ${k === i ? `aria-current="step"` : ""}>${y.t}</button>`).join("")}</div>`;
  const nav = (label, a = "next1", more = "") => `<div class="row between bar">${i ? `<button id="sb" data-act="step" data-n="${i - 1}">Back</button>` : "<span></span>"}<div class="row">${more}<button class="pri" id="sn" data-act="${a}">${label}</button></div></div>`;
  let body = "";
  if (x.k === "review") body = `<h1>Warm up</h1><p>${s.reviewed ? "Reviewed. On to today’s topic." : `${plural(Math.min(20, due().length), "card")} from earlier days, before you add anything new.`}</p>${s.reviewed || !due().length ? nav("Continue") : nav("Start review", "sreview", `<button id="sk" data-act="next1">Skip</button>`)}`;
  if (x.k === "learn") body = `<h1>${txt(TASKS[x.id].title)}</h1><div class="why"><p><b>In short.</b> ${txt(TOPIC[x.id].t[3])}</p></div><div class="md stackv">${lessonBody(x.id)}</div>${x.ok ? nav("Continue") : nav("I can explain this", "learned", `<button id="sk" data-act="next1">Not yet</button>`)}`;
  if (x.k === "check") body = `<h1>Check yourself</h1><p>${s.checked ? "Done. You can run it again if you like." : plural(questionsFor(s.topics).length, "question") + " on what you just read. Answer from memory, without going back."}</p>${s.checked ? nav("Continue") : nav("Start", "scheck", `<button id="sk" data-act="next1">Skip</button>`)}`;
  if (x.k === "build") { const id = x.id; body = `<h1>${txt(TASKS[id].title)}</h1><p class="dim">About ${x.m} minutes today. Large builds take several days; it returns until you tick it off.</p>${buildCmd(id)}<div class="md stackv">${lessonBody(id)}</div>${nav("Stop here for today", "built", done(id) ? "" : `<button id="bd" data-act="builtdone" data-id="${id}">It’s finished</button>`)}`; }
  if (x.k === "write") body = `<h1>Write it down</h1><p><label for="dn">${PROMPTS[diff("2026-01-01", ymd()) % PROMPTS.length]}</label></p><textarea id="dn" data-draft style="min-height:220px">${esc(D.dn ?? s.note ?? "")}</textarea><small>Two or three honest sentences are enough. They collect on the module’s page.</small>${nav("Save and continue", "wrote")}`;
  if (x.k === "finish") { const z = s.finishedAt, g = k => st.filter(y => y.k === k || (k === "review" && y.k === "check")).reduce((a, y) => a + (y.ok ? y.m : 0), 0);
    body = z ? `<h1>Done for today</h1><p>Your time is logged. ${(() => { let d = add(ymd(), 1); for (let k = 0; k < 7 && !hoursOn(d); k++) d = add(d, 1); return `Next session: ${say(d, { weekday: "long", month: "long", day: "numeric" })}.`; })()}</p><div class="row"><a class="btn pri" href="#today">Back to today</a></div>` :
      `<h1>Log your time</h1><p>Change anything that differs from what you really did.</p><form id="fin" class="stackv">${[["study", "learn"], ["build", "build"], ["write", "write"], ["review", "review"]].map(([k, y]) => `<div class="row"><label for="fm-${k}" style="width:130px">${P.split[k][0]}</label>${input("fm-" + k, `type="number" min="0" max="960" step="5" inputmode="numeric" style="width:100px"`, g(y))}<span>minutes</span></div>`).join("")}<button class="pri" id="fb">Finish the day</button></form>`; }
  return `<section class="band read stackv">${rail}${body}</section>`; };

V.plan = () => `<section class="band mask"><h1>Sixteen weeks, one motor controller</h1><p class="dim" style="margin-top:10px">Each module builds a part of the capstone, at about ${P.hours} hours a week.</p>
  <div class="row" style="margin-top:18px"><label for="start">First day, a Monday</label><input id="start" type="date" value="${start()}" ${off()}><span>Ends ${say(add(weekStart(P.weeks + 1), -1), { month: "long", day: "numeric", year: "numeric" })}</span></div>
  <fieldset class="days"><legend>Hours you study each day. Set a rest day to 0. ${(S.settings.main?.days || P.days).reduce((a, b) => a + b, 0)} hours a week.</legend>${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => `<label for="dh${i}">${d}<input id="dh${i}" data-day="${i}" type="number" min="0" max="12" step="0.5" value="${(S.settings.main?.days || P.days)[i]}" ${off()}></label>`).join("")}</fieldset></section>
  <section class="band">${M.map(m => `<div class="plan ${m.weeks[0] <= rawWeek() && m.weeks[1] >= rawWeek() ? "cur" : ""}"><div><b>${weeksOf(m)}</b><br><small>${datesOf(m)}</small></div><div><h3><a href="#${m.id}">${m.n}. ${m.name}</a></h3><p>${m.project}</p></div><div><span class="lbl">Done when</span>${m.done}<div style="margin-top:10px">${meter(pct(m))}</div></div><label class="chk"><input type="checkbox" id="f-${m.id}" data-finish="${m.id}" ${S.modules[m.id]?.finished ? "checked" : ""} ${off()}><span>Finished</span></label></div>`).join("")}</section>
  <section class="band panel"><div class="cols"><div class="stackv"><h2>Parts to buy</h2><p>The NUCLEO-F446RE covers weeks 1 to 6.</p><ul class="list">${P.parts.map(p => `<li>${tick(p[0], p[2])}<label class="body" for="c-${p[0]}"><b>${p[2]}</b><br>${p[3]}. Needed by ${say(weekStart(p[1]))}, week ${p[1]}.</label></li>`).join("")}</ul></div>
  <div class="stackv"><h2>At work, alongside</h2><p>These close the two largest gaps, ownership and scope, which study alone can’t.</p><ul class="list">${P.work.map(p => `<li>${tick(p[0], p[1])}<label class="body" for="c-${p[0]}">${p[1]}</label></li>`).join("")}</ul><p><a href="${P.docs[0][1]}">${P.docs[0][0]}</a></p></div></div></section>`;

V.learn = () => `<section class="band stackv"><h1>Learn</h1><p>Every module has lessons, an interactive diagram, hands-on work and a quiz. Your daily session walks you through them in order, or you can browse.</p><div class="mods" style="margin-top:28px">${M.map(m => `<a class="mod" href="#${m.id}"><b>${m.n}</b><div><h3>${m.name}</h3><small>${weeksOf(m)}. ${count(m.topics)} of ${m.topics.length} topics, ${count(m.build)} of ${m.build.length} builds${best(m.id) !== null ? `, best quiz ${best(m.id)}%` : ""}</small>${meter(pct(m))}</div></a>`).join("")}</div></section>`;

const module = m => { const ws = [...new Set(m.topics.map(t => t[1]))], i = m.n - 1, notes = "n-" + m.id;
  return `<section class="band mask"><p class="dim">Module ${m.n}. ${weeksOf(m)}, ${datesOf(m)}</p><h1 style="margin:6px 0 16px">${m.name.replace(/\S+-\S+/g, x => `<span class="nw">${x}</span>`)}</h1><p>${m.project}</p><p style="margin-top:8px"><b>Done when:</b> ${m.done}</p>
    <div class="row" style="margin-top:20px"><button class="pri" id="qz-${m.id}" data-act="quiz" data-m="${m.id}" data-n="10" ${off()}>Take the quiz</button>${(m.links || []).map(l => `<a class="btn" href="${l[1]}">${l[0]}</a>`).join("")}</div></section>
  <section class="band"><h2>See it work</h2>${FIGS[m.id].map(f => `<h3 style="margin-top:26px">${f[1]}</h3><div class="fig" data-fig="${f[0]}"></div>`).join("")}</section>
  <section class="band cols"><div class="stackv"><h2>Topics</h2><p class="dim">Open a lesson to read it. Tick it when you could explain it to someone else.</p>${ws.map(w => `${ws.length > 1 ? `<h3>Week ${w}</h3>` : ""}<ul class="list">${m.topics.filter(t => t[1] === w).map(topicRow).join("")}</ul>`).join("")}</div>
  <div class="stackv"><h2>Build</h2><ul class="list">${m.build.map(buildRow).join("")}</ul><h2 style="margin-top:32px"><label for="${notes}">Notes and decisions</label></h2><textarea id="${notes}" data-notes="${m.id}" placeholder="What surprised you? What did you decide, and what did you reject?" ${off()}>${esc(D[notes] ?? S.modules[m.id]?.notes ?? "")}</textarea><small id="ns">Saves as you type.</small>${(() => { const d = Object.entries(S.days).filter(([, x]) => x.note && x.module === m.id).sort((a, b) => a[0] < b[0] ? 1 : -1); return d.length ? `<h3>From your daily sessions</h3><ul class="list">${d.map(([k, x]) => `<li style="display:block" class="body"><b>${say(k)}</b><p style="white-space:pre-wrap;padding:4px 0 12px">${esc(x.note)}</p></li>`).join("")}</ul>` : ""; })()}</div></section>
  <section class="band row between">${i ? `<a class="btn" href="#${M[i - 1].id}">Previous: ${M[i - 1].short}</a>` : "<span></span>"}${i < 9 ? `<a class="btn" href="#${M[i + 1].id}">Next: ${M[i + 1].short}</a>` : ""}</section>`; };

/* quiz and review share one runner. Q = {kind, module, ids, i, picks:{id: index}, order:{id:[..]}, shown, saved} */
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const begin = (kind, ids, mod = null, ret = null) => { Q = { ret, kind, module: mod, ids, i: 0, picks: {}, order: Object.fromEntries(ids.filter(x => QUIZ[x]).map(x => [x, shuffle([0, 1, 2, 3])])), shown: false, from: location.hash }; location.hash = ret || (kind === "refresh" ? "#refresh" : "#quiz"); paint(true); };
const right = () => Q.ids.filter(id => Q.picks[id] === 0).length;
const runner = () => {
  if (Q.i >= Q.ids.length) { const miss = Q.ids.filter(id => Q.picks[id] !== 0), n = right();
    return `<section class="band quiz stackv"><h1>${Q.kind === "refresh" ? "Review done" : n === Q.ids.length ? "All correct" : "Quiz done"}</h1><p class="score">${n} / ${Q.ids.length}</p><p>${miss.length ? `The ${miss.length === 1 ? "one" : miss.length} you missed will come back in Refresh tomorrow.` : "These move further out in your review schedule."}</p>
      ${miss.length ? `<ul class="list">${miss.map(id => { const t = TOPIC[QUIZ[id] ? QUIZ[id].q[1] : id].t; return `<li style="display:block"><details id="r-${id}" ${open.has("r-" + id) ? "open" : ""}><summary>${txt(QUIZ[id] ? QUIZ[id].q[2] : t[2])}</summary>${QUIZ[id] ? `<p><b>${txt(QUIZ[id].q[3][0])}</b><br>${txt(QUIZ[id].q[4])}</p>` : ""}<p>${txt(t[3])}</p></details></li>`; }).join("")}</ul>` : ""}
      <div class="row">${miss.length ? `<button class="pri" id="again" data-act="again">Try the missed ones again</button>` : ""}<button id="end" data-act="end">${Q.ret ? "Continue" : "Finish"}</button></div></section>`; }
  const id = Q.ids[Q.i], x = QUIZ[id], picked = Q.picks[id], head = `<div class="row between"><span class="dim">${Q.i + 1} of ${Q.ids.length}. ${(x || TOPIC[id]).m.name}</span><button class="quiet" id="end" data-act="end">Stop</button></div>${meter(Q.i / Q.ids.length * 100)}`;
  if (!x) { const t = TOPIC[id].t; return `<section class="band quiz stackv">${head}<p>Explain this out loud, then check yourself.</p><h2>${txt(t[2])}</h2>${Q.shown ? `<div class="why"><p>${txt(t[3])}</p></div><div class="row"><button id="knew" class="pri" data-act="grade" data-ok="1">I knew it</button><button id="forgot" data-act="grade" data-ok="0">Not well enough</button></div>` : `<button class="pri" id="show" data-act="show">Show the note</button>`}</section>`; }
  const q = x.q, ans = picked !== undefined;
  return `<section class="band quiz stackv">${head}<h2 id="qq" tabindex="-1">${txt(q[2])}</h2><div class="opts">${Q.order[id].map((o, k) => `<button id="o${k}" data-act="pick" data-o="${o}" ${ans ? "disabled" : ""} class="${ans ? o === 0 ? "right" : o === picked ? "wrong" : "" : ""}"><span>${txt(q[3][o])}</span>${ans && o === 0 ? "<em>Correct</em>" : ans && o === picked ? "<em>Your answer</em>" : ""}</button>`).join("")}</div>
    ${ans ? `<div class="why stackv" role="status"><p><b>${picked === 0 ? "Right." : "Not quite."}</b> ${txt(q[4])}</p>${picked ? `<details id="w-${id}" ${open.has("w-" + id) ? "open" : ""}><summary>Read the note: ${txt(TOPIC[q[1]].t[2])}</summary><p>${txt(TOPIC[q[1]].t[3])}</p></details>` : ""}</div><button class="pri" id="next" data-act="next">${Q.i + 1 < Q.ids.length ? "Next question" : "See the result"}</button>` : `<small>You can also press 1 to 4.</small>`}</section>`;
};
V.quiz = () => { if (Q && !Q.ret && Q.kind !== "refresh") return runner();
  const started = M.filter(m => pct(m) || best(m.id) !== null);
  return `<section class="band stackv"><h1>Quiz</h1><p>${Object.keys(QUIZ).length} questions, each with an explanation. Every question you answer joins your review schedule.</p><div class="row"><button class="pri" id="mix" data-act="mix" ${off()}>${started.length ? "Mixed quiz on what you’ve started" : "Mixed warm-up on weeks 1 to 4"}</button></div>
  <div style="margin-top:26px">${M.map(m => { const a = attempts().filter(x => x.module === m.id), b = best(m.id); return `<div class="plan" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto"><div><h3>${m.n}. ${m.name}</h3><small>${m.quiz.length} questions</small></div><div>${a.length ? `<span>${b === null ? "Short tries only" : `Best ${b}%`}, last ${a[a.length - 1].score} of ${a[a.length - 1].total}</span>${meter(b ?? 0)}` : `<span class="dim">Not tried yet</span>`}</div><div class="row">${m.quiz.length > 10 ? `<button id="q10-${m.id}" data-act="quiz" data-m="${m.id}" data-n="10" ${off()}>10 questions</button>` : ""}<button id="qa-${m.id}" data-act="quiz" data-m="${m.id}" data-n="99" ${off()}>All ${m.quiz.length}</button></div></div>`; }).join("")}</div></section>`; };

V.refresh = () => { if (Q?.kind === "refresh" && !Q.ret) return runner();
  const d = due(), all = Object.keys(S.cards).filter(id => QUIZ[id] || TOPIC[id]), next = all.map(id => S.cards[id].due).filter(x => x > ymd()).sort()[0], learned = M.filter(m => m.topics.some(t => done(t[0])));
  return `<section class="band mask stackv"><h1>${d.length ? `${plural(d.length, "card")} to refresh` : all.length ? "Nothing due today" : "Nothing to refresh yet"}</h1><p class="dim">${all.length ? `Right answers return after 3, 7, 14, 30, then 60 days. Misses return the next day.${!d.length && next ? ` Next review: ${say(next, { weekday: "long", month: "long", day: "numeric" })}.` : ""}` : "Tick a topic or take a quiz, and it will come back here a few days later."}</p>
    <div class="row">${d.length ? `<button class="pri" id="rv" data-act="review" ${off()}>Review ${d.length > 20 ? "the first 20" : d.length === 1 ? "it" : "all " + d.length}</button>` : ""}${all.length ? `<button id="rx" data-act="extra" ${off()}>Practice 10 at random</button>` : `<a class="btn pri" href="#learn">Go to the modules</a>`}</div></section>
  <section class="band stackv"><h2>What you’ve covered</h2>${learned.length ? `<p>Try to recall each one before you open it.</p>` + learned.map(m => `<h3 style="margin-top:26px">${m.name}</h3><ul class="list">${m.topics.filter(t => done(t[0])).map(t => { const c = S.cards[t[0]]; return `<li style="display:block"><details id="e-${t[0]}" ${open.has("e-" + t[0]) ? "open" : ""}><summary><span>${txt(t[2])}${c ? ` <small>next review ${c.due <= ymd() ? "today" : say(c.due)}</small>` : ""}</span></summary><p>${txt(t[3])}</p></details></li>`; }).join("")}</ul>`).join("") : `<p>Your finished topics will collect here as a summary you can reread.</p>`}</section>`; };

const weak = () => { const w = {}; Object.entries(S.cards).forEach(([id, c]) => { if (!c.missed) return; const t = QUIZ[id] ? QUIZ[id].q[1] : TOPIC[id] ? id : null; if (t) w[t] = (w[t] || 0) + c.missed; }); return Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 6); };
V.progress = () => {
  const T = M.flatMap(m => m.topics), B = M.flatMap(m => m.build), A = attempts(), tot = A.reduce((a, x) => a + x.total, 0), ok = A.reduce((a, x) => a + x.score, 0), W = [...Array(16)].map((_, i) => hrs(mins(inWeek(i + 1)))), top = Math.max(24, ...W), k = weak();
  const outside = hrs(mins(s => s.date < start() || s.date >= weekStart(17)));
  return `<section class="band mask"><h1>Progress</h1><div class="stats" style="margin-top:22px"><p><b>${count(T)} / ${T.length}</b>topics</p><p><b>${count(B)} / ${B.length}</b>build steps</p><p><b>${hrs(mins(() => true))}</b>hours logged</p><p><b>${tot ? Math.round(ok / tot * 100) + "%" : "None yet"}</b>quiz answers right</p></div></section>
  <section class="band"><h2>Hours each week</h2><div class="weeks" role="img" aria-label="Hours per week: ${W.join(", ")}"><div class="goal" style="bottom:${P.hours / top * 100}%"><span>${P.hours} hour goal</span></div>${W.map((h, i) => `<div title="Week ${i + 1}: ${h} hours"><i style="height:${h / top * 100}%"></i>${h ? `<b style="bottom:calc(${h / top * 100}% + 2px)">${h}</b>` : ""}</div>`).join("")}</div><div class="wk" style="color:var(--dim);border-top:1.5px solid var(--dim)">${W.map((_, i) => `<span class="${rawWeek() === i + 1 ? "now" : ""}">${i + 1}</span>`).join("")}</div>${outside ? `<p><small>${outside} hours fall outside the 16 weeks and count only in the total.</small></p>` : ""}</section>
  <section class="band cols"><div class="stackv"><h2>By module</h2><div>${M.map(m => `<div class="mrow"><a href="#${m.id}">${m.short}</a>${meter(pct(m))}<span>${pct(m)}%${best(m.id) !== null ? `, quiz ${best(m.id)}%` : ""}</span></div>`).join("")}</div></div>
  <div class="stackv"><h2>Worth another look</h2>${k.length ? `<ul class="list">${k.map(([id, n]) => `<li style="display:block"><details id="k-${id}" ${open.has("k-" + id) ? "open" : ""}><summary><span>${txt(TOPIC[id].t[2])} <small>missed ${n === 1 ? "once" : n + " times"}</small></span></summary><p>${txt(TOPIC[id].t[3])}</p></details></li>`).join("")}</ul>` : `<p>The topics you miss most in quizzes and reviews will show here.</p>`}</div></section>
  <section class="band panel stackv"><h2>Connect another app</h2><p>Your plan, tasks with due dates, study time and review dates, as one JSON record with a fixed format. A productivity app can import it.</p><div class="row"><button id="cp" data-act="copy" class="pri" ${off()}>Copy my data</button><button id="dl" data-act="save" hidden ${off()}>Download as a file</button><span id="cps" role="status"></span></div></section>`; };

window.exportData = () => ({ schema: "firmware-learning/1", exportedAt: new Date().toISOString(),
  plan: { start: start(), end: add(weekStart(P.weeks + 1), -1), weeks: P.weeks, currentWeek: rawWeek() < 1 || rawWeek() > P.weeks ? null : rawWeek(), hoursPerWeek: P.hours },
  summary: { date: ymd(), hoursThisWeek: rawWeek() < 1 ? 0 : hrs(mins(inWeek(week()))), hoursTotal: hrs(mins(() => true)), reviewsDue: due().length, topicsDone: count(M.flatMap(m => m.topics)), buildsDone: count(M.flatMap(m => m.build)) },
  modules: M.map(m => ({ id: m.id, name: m.name, start: weekStart(m.weeks[0]), end: add(weekStart(m.weeks[1] + 1), -1), percent: pct(m), bestQuiz: best(m.id), finishedAt: S.modules[m.id]?.finished || null })),
  tasks: Object.entries(TASKS).filter(([, t]) => t.week).map(([id, t]) => ({ id, module: t.m, type: t.type, title: t.title.replace(/`/g, ""), week: t.week, due: add(weekStart(t.week + 1), -1), doneAt: done(id) })),
  reviews: Object.entries(S.cards).map(([id, c]) => ({ id, due: c.due, step: c.step })),
  days: Object.entries(S.days).map(([date, d]) => ({ date, topics: d.topics, builds: d.builds, finishedAt: d.finishedAt || null })),
  sessions: Object.entries(S.sessions).map(([id, s]) => ({ id, ...s })), quizzes: Object.entries(S.attempts).map(([id, a]) => ({ id, ...a })) });

/* drawing */
const route = () => { const h = location.hash.slice(1); return byId[h] || V[h] || (TASKS[h]?.week) ? h : "today"; };
const typing = () => main.contains(document.activeElement) && document.activeElement.matches("textarea,input:not([type=checkbox]):not([type=range]):not([type=radio]),select") && !document.activeElement.closest(".fig");
/* ---- shown inside Little Worlds: today's steps in a small card, and a yes or no per day for whether study happened */
let embed = null, inset = false, told = "";
const studied = d => !!S.days[d]?.finishedAt || Object.values(S.sessions).some(s => s.date === d && s.minutes > 0);
const tell = () => { if (!embed || !Store.ready()) return; const to = ymd(), from = add(to, -13), days = {};
  for (let d = from; d <= to; d = add(d, 1)) if (studied(d)) days[d] = { study: true };
  const m = { app: "firmware", v: 1, from, to, days }, key = JSON.stringify(m); if (key !== told) { told = key; embed.emit(m); } };
const card = () => { if (!going()) return `<div class="mini"><p>The course hasn’t been started yet. Open the full app to begin.</p></div>`; const s = today(), plan = s || planDay(), st = steps(plan).slice(0, -1), all = !plan.topics.length && !plan.builds.length;
  return `<div class="mini"><p><b>${rawWeek() < 1 ? "Starts " + say(start()) : rawWeek() > P.weeks ? "The 16 weeks are over" : "Week " + rawWeek()}</b>${studied(ymd()) ? ". Done for today." : all ? "" : !s && !hoursOn(ymd()) ? ". A rest day in your schedule." : `, about ${hrs(st.reduce((a, x) => a + (x.ok ? 0 : x.m), 0))} hours left today`}</p>
    ${all ? "<p>You have finished every topic and build.</p>" : `<ol>${st.map(x => `<li class="${x.ok ? "ok" : ""}"><b>${x.t}</b><span>${txt(x.d)}</span><small>${x.ok ? "done" : x.m + " min"}</small></li>`).join("")}</ol>`}</div>`; };
window.claude?.use?.("embed").then(e => { embed = e; inset = !!e?.input?.(); document.body.classList.toggle("inset", inset); if (inset) e.fit?.(true); lastHtml = ""; paint(true); }, () => {});
function paint(force) {
  tell();
  const n = Store.note(), box = document.getElementById("note"); box.hidden = !n; box.textContent = n;
  const d = due().length, b = document.getElementById("due"); b.hidden = !d; b.textContent = d;
  if (!force && typing()) { dirty = true; return; }
  dirty = false; const r = route(), html = inset ? card() : byId[r] ? module(byId[r]) : V[r] ? V[r]() : Q?.ret === "#" + r ? runner() : lesson(r);
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + (byId[r] || !V[r] ? "learn" : r === "session" ? "today" : r) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (html === lastHtml) return; lastHtml = html;
  const f = document.activeElement?.id; main.innerHTML = html;
  main.querySelectorAll("[data-lab]").forEach(b => b.hidden = !dl); main.querySelectorAll("[data-fig]").forEach(p => { const k = p.dataset.fig; if (figs[k]) p.replaceWith(figs[k]); else { figs[k] = p; FIG[k](p); } });
  if (f) document.getElementById(f)?.focus({ preventScroll: true });
  if (dl) { const x = document.getElementById("dl"); if (x) x.hidden = false; }
}
let dl = null; window.claude?.use?.("downloads").then(x => { dl = x; lastHtml = ""; paint(); }, () => {});

const act = {
  begin: () => { Store.save("settings", "main", { start: start() }); scrollTo(0, 0); },
  wk: b => { wk = +b.dataset.n === week() ? null : +b.dataset.n; },
  unlog: b => Store.remove("sessions", b.dataset.id),
  quiz: b => { const m = byId[b.dataset.m]; begin("quiz", shuffle(m.quiz.map(q => q[0])).slice(0, +b.dataset.n), m.id); },
  mix: () => { const on = M.filter(m => pct(m) || best(m.id) !== null); begin("mixed", shuffle((on.length ? on : M.slice(0, 2)).flatMap(m => m.quiz.map(q => q[0]))).slice(0, 10)); },
  review: () => begin("refresh", shuffle(due().slice(0, 20))),
  extra: () => begin("refresh", shuffle(Object.keys(S.cards).filter(id => QUIZ[id] || TOPIC[id])).slice(0, 10)),
  pick: b => answer(+b.dataset.o),
  show: () => { Q.shown = true; }, grade: b => { const id = Q.ids[Q.i]; Q.picks[id] = b.dataset.ok === "1" ? 0 : 1; review(id, Q.picks[id] === 0); next(); },
  next: () => next(), again: () => begin(Q.kind === "refresh" ? "refresh" : "retry", shuffle(Q.ids.filter(id => Q.picks[id] !== 0)), Q.module, Q.ret),
  end: () => { const q = Q; Q = null; if (q?.ret === "#session") { const s = today(); setDay({ [q.what]: true, pos: at(q.what === "reviewed" ? "review" : "check", s) + 1 }); } else if (q?.ret) location.hash = q.ret; scrollTo(0, 0); },
  go: () => { if (!today()) { const p = planDay(); setDay({ ...p, module: dayModule(p).id, pos: 0, startedAt: new Date().toISOString() }); } location.hash = "#session"; scrollTo(0, 0); },
  more: () => { const p = planDay(); setDay({ ...p, pos: 0, reviewed: null, checked: null, built: null, finishedAt: null }); delete D.dn; location.hash = "#session"; scrollTo(0, 0); },
  step: b => { setDay({ pos: +b.dataset.n }); scrollTo(0, 0); }, next1: () => adv(),
  learned: () => { const s = today(), x = steps(s)[s.pos || 0]; mark(x.id, true); adv(); }, built: () => adv({ built: true }), builtdone: b => { mark(b.dataset.id, true); adv({ built: true }); },
  wrote: () => { const v = (document.getElementById("dn").value || "").trim(); delete D.dn; adv({ note: v }); },
  sreview: () => { begin("refresh", shuffle(due().slice(0, 20)), null, "#session"); Q.what = "reviewed"; }, scheck: () => { begin("session", shuffle(questionsFor(today().topics)), null, "#session"); Q.what = "checked"; },
  toggle: b => mark(b.dataset.id, !done(b.dataset.id)), topicquiz: b => begin("session", shuffle(questionsFor([b.dataset.id])), null, "#" + b.dataset.id),
  code: async b => { try { await navigator.clipboard.writeText(b.parentElement.querySelector("code").textContent); b.textContent = "Copied"; } catch { b.textContent = "Copying isn’t allowed here"; } },
  lab: async b => { const t = b.textContent; try { await dl.save({ filename: b.dataset.lab + ".zip", data: await Lessons.zip(b.dataset.lab) }); b.textContent = "Saved"; } catch (e) { b.textContent = e?.code === "declined" ? t : "The download didn’t work"; } },
  copy: async () => { const s = document.getElementById("cps"); try { await navigator.clipboard.writeText(JSON.stringify(exportData(), null, 2)); s.textContent = "Copied."; } catch { s.textContent = "The browser didn’t allow copying."; } },
  save: async () => { const s = document.getElementById("cps"); try { await dl.save({ filename: `firmware-learning-${ymd()}.json`, data: JSON.stringify(exportData(), null, 2) }); s.textContent = "Saved."; } catch { s.textContent = "The file wasn’t saved."; } }
};
const at = (k, s) => Math.max(0, steps(s).findIndex(x => x.k === k));
const adv = (p = {}) => { const s = today(); setDay({ ...p, pos: Math.min((s.pos || 0) + 1, steps(s).length - 1) }); scrollTo(0, 0); };
const mark = (id, on) => { Store.save("modules", TASKS[id].m, { done: { [id]: on ? new Date().toISOString() : null } }); if (TOPIC[id] && on && !S.cards[id]) Store.save("cards", id, { step: 1, due: add(ymd(), 3), last: ymd(), seen: 0, missed: 0 }); if (TOPIC[id] && !on && S.cards[id]?.seen === 0) Store.remove("cards", id); };
const answer = o => { const id = Q.ids[Q.i]; if (Q.picks[id] !== undefined) return; Q.picks[id] = o; review(id, o === 0); };
const next = () => { Q.i++; Q.shown = false;
  if (Q.i >= Q.ids.length && ["quiz", "mixed"].includes(Q.kind)) Store.save("attempts", newId(), { module: Q.module || "mixed", score: right(), total: Q.ids.length, wrong: Q.ids.filter(id => Q.picks[id] !== 0), at: new Date().toISOString() });
  setTimeout(() => { scrollTo(0, 0); (document.getElementById("qq") || main).focus({ preventScroll: true }); }); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

main.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (!b || b.disabled) return; Store.clearNote(); act[b.dataset.act](b); if (!["copy", "save", "code", "lab"].includes(b.dataset.act)) paint(true); });
main.addEventListener("submit", e => { e.preventDefault(); if (!Store.ready()) return;
  if (e.target.id === "fin") { for (const k in P.split) { const v = Math.round(+document.getElementById("fm-" + k).value); if (v > 0) Store.save("sessions", newId() + k, { date: ymd(), minutes: v, kind: k, at: new Date().toISOString() }); delete D["fm-" + k]; } setDay({ finishedAt: new Date().toISOString() }); return paint(true); } const g = id => document.getElementById(id).value, m = Math.round(+g("lg-m")); if (!(m > 0)) return; Store.clearNote();
  D = { ...D, "lg-m": undefined, "lg-d": undefined }; Store.save("sessions", newId(), { date: g("lg-d") || ymd(), minutes: m, kind: g("lg-k"), at: new Date().toISOString() }); paint(true); });
let nt = {}; const saveNotes = el => { clearTimeout(nt[el.dataset.notes]); const id = el.dataset.notes, v = el.value; nt[id] = setTimeout(() => { nt[id] = 0; if (v !== (S.modules[id]?.notes || "")) Store.save("modules", id, { notes: v }); if (D["n-" + id] === v) delete D["n-" + id]; }, 900); };
main.addEventListener("input", e => { const t = e.target; if (t.matches("[data-draft]")) D[t.id] = t.value; if (t.dataset.notes) { D[t.id] = t.value; saveNotes(t); } });
main.addEventListener("change", e => { const t = e.target, now = new Date().toISOString(); if (t.closest(".fig")) return; Store.clearNote();
  if (t.dataset.tick) mark(t.dataset.tick, t.checked);
  if (t.dataset.day) { const a = [...(S.settings.main?.days || P.days)]; a[+t.dataset.day] = Math.max(0, Math.min(12, +t.value || 0)); if (S.settings.main || !going()) Store.save("settings", "main", { days: a }); else Store.save("settings", "main", { start: start(), days: a }); }
  if (t.dataset.finish) Store.save("modules", t.dataset.finish, { finished: t.checked ? now : null });
  if (t.id === "start" && /^\d{4}-\d\d-\d\d$/.test(t.value)) { const d = day(t.value); d.setDate(d.getDate() - (d.getDay() + 6) % 7); wk = null; Store.save("settings", "main", { start: ymd(d) }); paint(true); } });
main.addEventListener("toggle", e => { if (e.target.id) e.target.open ? open.add(e.target.id) : open.delete(e.target.id); }, true);
main.addEventListener("focusout", () => setTimeout(() => { if (dirty && !typing()) paint(); }, 250));
addEventListener("keydown", e => { if (!Q || typing() || e.ctrlKey || e.metaKey || e.altKey || !["quiz", "refresh", "session"].includes(route())) return; const b = /^[1-4]$/.test(e.key) && document.getElementById("o" + (e.key - 1)); if (b && !b.disabled) b.click(); });
/* The back arrow: the page you came from, and from today, Little Worlds. */
let trail = [], here = route();
const back = () => { const b = document.getElementById("goback"), r = route(), home = r === "today";
  if (home) trail = []; else if (r === trail.at(-1)) trail.pop(); else if (r !== here) trail.push(here); here = r;
  b.setAttribute("aria-label", home ? "Back to Little Worlds" : "Back"); b.href = home ? "/" : "#" + (trail.at(-1) ?? "today");
  if (home) {  } else b.removeAttribute("target"); };
back();
addEventListener("hashchange", () => { back(); if (Q && "#" + route() !== (Q.ret || (Q.kind === "refresh" ? "#refresh" : "#quiz")) && (Q.ret || Q.i >= Q.ids.length)) Q = null; paint(true); scrollTo(0, 0); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) paint(); });

const boot = d => { if (d?.D) { D = d.D; Q = d.Q; wk = d.wk; (d.open || []).forEach(x => open.add(x)); } paint(true); let first = true;
  Store.start(() => { if (first && Store.ready()) { first = false; for (const k in D) if (k.startsWith("n-") && D[k] !== undefined) { Store.save("modules", k.slice(2), { notes: D[k] }); delete D[k]; } } paint(); }); };
window.claude?.hot?.snapshot?.(() => ({ Q, D, wk, open: [...open] }));
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
}

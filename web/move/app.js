{
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const nice = (s, o = { weekday: 'long', month: 'short', day: 'numeric' }) => parse(s).toLocaleDateString('en-US', o);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const mmss = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Saved privately for each person, under data/users/<id>/lists/:
//   log/<id>       { day, kind, name, mins, gym, note, at, sets: [{ name, unit, done: [{ lb, n }] }], routine, area, from }
//                  from the watch: from 'watch' or 'both', start 'HH:MM', hr, cal
//   routines/<id>  { name, at, moves: [{ name, sets, n, unit: 'reps' | 'sec', lb }] }
//   state/now      the workout in progress, or { off: true }        state/week  { areas: [7 area ids, Sunday first] }
const KINDS = { gym: 'Gym visit', strength: 'Strength workout', walk: 'Walk', run: 'Run', bike: 'Bike ride', swim: 'Swim', yoga: 'Yoga', sport: 'Sport or class', stretch: 'Stretching', other: 'Something else' };
const kindOf = (e) => Object.hasOwn(KINDS, e.kind) ? e.kind : 'other';
const group = (e) => ['gym', 'strength'].includes(kindOf(e)) ? 'strength' : e.kind === 'stretch' ? 'stretch' : 'cardio';
const dot = (e) => e.gym ? 'gym' : group(e) === 'strength' ? 'work' : group(e);
const STARTERS = [
  { name: 'Strength A', moves: 'Squats, 3 x 10\nRows, 3 x 10\nPush-ups, 3 x 8\nPlank, 3 x 30 sec' },
  { name: 'Strength B', moves: 'Hip hinges, 3 x 10\nOverhead press, 3 x 8\nSplit squats, 3 x 8\nSide plank, 2 x 20 sec' }
];
let log = [], routines = [], week = WEEK, now = null, live = { log: false, routines: false, state: false };
let streakNow = 0, cols = {}, embed = null, inset = false, fault = '', slow = false, month = today().slice(0, 7), pickArea = null, pickRoutine = null, view = 'today', toastTimer;
const queue = {};
function save(key, job) {
  const p = (queue[key] || Promise.resolve()).then(job).then(() => { fault = ''; }, (e) => { fault = e?.code === 'quota_exceeded' ? 'There is no room to save more.' : 'That change was not saved. Please try again.'; }).then(render);
  queue[key] = p; return p;
}
// Inside Little Worlds a pop-up could open out of sight, so there each form takes the place of the card instead.
function box(id) { if (inset) { $(id).show(); top(); } else $(id).showModal(); }
const top = () => requestAnimationFrame(() => document.body.scrollIntoView({ block: 'start' }));
const ready = () => live.log && live.routines && live.state;
const putLog = (e) => { const { id, ...d } = e; log = log.filter((x) => x.id !== id).concat(e); render(); save(id, () => cols.log.doc(id).set(d)); };
const dropLog = (e) => { log = log.filter((x) => x.id !== e.id); render(); save(e.id, () => cols.log.doc(e.id).delete()); };
function toast(text, back) {
  $('toast').hidden = false; $('toast').firstChild.textContent = text; $('undo').hidden = !back;
  $('undo').onclick = () => { $('toast').hidden = true; back(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000);
}
const add = (e, text) => { const full = { id: newId(), at: Date.now(), day: today(), name: '', mins: 0, gym: false, note: '', from: 'me', ...e }; putLog(full); toast(text || 'Saved', () => dropLog(full)); return full; };

// ---- routines written as plain lines
function readMoves(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
    const m = l.match(/(\d+)\s*[x×]\s*(\d+)\s*(sec|s\b|min)?/i), w = l.match(/(\d+(?:\.\d+)?)\s*(?:lb|lbs|pounds)\b/i);
    const name = l.split(',')[0].replace(/\d+\s*[x×]\s*\d+\s*(sec|s\b|min)?/i, '').replace(/\d+(?:\.\d+)?\s*(?:lb|lbs|pounds)\b/i, '').replace(/\s+/g, ' ').trim().slice(0, 60) || l.slice(0, 60);
    return { name, sets: m ? Math.min(12, Math.max(1, +m[1])) : 3, n: m ? Math.min(999, +m[2] * (/min/i.test(m[3] || '') ? 60 : 1)) : 10, unit: m?.[3] ? 'sec' : 'reps', lb: w ? +w[1] : 0 };
  });
}
const goal = (m) => `${m.sets} x ${m.n}${m.unit === 'sec' ? ' sec' : ''}${m.lb ? `, ${m.lb} lb` : ''}`;
const writeMoves = (r) => r.moves.map((m) => `${m.name}, ${goal(m)}`).join('\n');
function nextRoutine() {
  if (!routines.length) return null;
  const last = [...log].filter((e) => routines.some((r) => r.id === e.routine)).sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at)[0];
  return routines[last ? (routines.findIndex((r) => r.id === last.routine) + 1) % routines.length : 0];
}
const lastSets = (name) => [...log].sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at).map((e) => e.sets?.find((s) => s.name.toLowerCase() === name.toLowerCase())).find((s) => s?.done.length);
const setText = (s) => { const w = [...new Set(s.done.map((d) => d.lb || 0))], r = [...new Set(s.done.map((d) => d.n))]; return `${s.name} ${s.done.length} x ${r.length > 1 ? Math.min(...r) + ' to ' + Math.max(...r) : r[0]}${s.unit === 'sec' ? ' sec' : ''}${Math.max(...w) ? ` at ${w.length > 1 ? Math.min(...w) + ' to ' : ''}${Math.max(...w)} lb` : ''}`; };

// ---- today
const areaToday = () => pickArea || week[new Date().getDay()];
function renderToday() {
  const day = today(), a = areaToday(), [name, moves] = AREAS[a], did = log.find((e) => e.day === day && e.kind === 'stretch');
  $('art').innerHTML = POSES[moves[did ? moves.length - 1 : 0][0]];
  $('s-name').textContent = did ? 'Stretched today' : name; $('s-info').textContent = did ? `${did.name}, ${did.mins} min` : `Today’s 10-minute stretch, ${moves.length} moves`;
  $('s-go').textContent = did ? 'Stretch again' : 'Start stretching'; $('s-go').disabled = !ready(); $('s-pick').disabled = !ready();
  $('s-areas').replaceChildren(...Object.keys(AREAS).map((k) => { const b = el('button', '', AREAS[k][0]); b.onclick = () => { pickArea = k; $('s-areas').hidden = true; begin(); }; return b; }));
  const r = routines.find((x) => x.id === pickRoutine) || nextRoutine(), worked = log.find((e) => e.day === day && group(e) === 'strength');
  const on = now && !now.off;
  $('w-name').textContent = on ? now.name : worked ? 'Workout done today' : r ? r.name : 'Your workout routine';
  $('w-info').textContent = on ? 'You have a workout in progress.' : worked ? [worked.name || KINDS[kindOf(worked)], worked.mins ? worked.mins + ' min' : ''].filter(Boolean).join(', ') + (r ? '. Next up: ' + r.name : '') : r ? 'Next in your rotation' : 'Start with two simple full-body routines, or write your own.';
  $('w-moves').replaceChildren(...(!on && worked?.sets ? worked.sets.map((m) => { const li = el('li'); li.append(el('span', '', m.name), el('span', '', setText(m).slice(m.name.length + 1))); return li; }) : on || worked || !r ? [] : r.moves.map((m) => { const li = el('li'); li.append(el('span', '', m.name), el('span', '', goal(m))); return li; })));
  $('w-go').textContent = on ? 'Carry on' : r ? (worked ? 'Log another' : 'Start workout') : 'Use the starter routines'; $('w-go').disabled = !ready();
  $('w-other').hidden = on || (r && routines.length < 2); $('w-other').textContent = r ? 'Another routine' : 'Write my own';
  $('w-list').replaceChildren(...routines.map((x) => { const b = el('button', '', x.name); b.onclick = () => { pickRoutine = x.id; $('w-list').hidden = true; render(); }; return b; }));
  for (const id of ['gym', 'walk', 'other', 'watch']) $(id).disabled = !ready();
  const mon = shift(day, -((new Date().getDay() + 6) % 7)), days = Array.from({ length: 7 }, (_, i) => shift(mon, i)), mine = log.filter((e) => days.includes(e.day));
  $('strip').replaceChildren(...days.map((d) => { const c = cell(d); c.prepend(el('span', 'soft', nice(d, { weekday: 'short' }))); return c; }));
  const mins = mine.reduce((s, e) => s + (e.mins || 0), 0), g = new Set(mine.filter((e) => e.gym).map((e) => e.day)).size, s = new Set(mine.filter((e) => e.kind === 'stretch').map((e) => e.day)).size;
  $('sum').textContent = mine.length ? `${plural(g, 'gym visit')}, ${plural(mine.filter((e) => group(e) === 'strength').length, 'workout')}, ${plural(s, 'stretch day')}, ${mins} active minutes.` : 'Nothing logged yet this week.';
  $('streak').hidden = !streakNow; $('streak').replaceChildren(...(streakNow ? [fire(`${plural(streakNow, 'workout day')} in your streak. ${streakNow > 1 ? 'One or two days off won’t break it.' : 'It starts here.'}`)] : []));
}
// Workout streak: counts days with any workout, walk or gym visit. As in Little Worlds, one or two days off keep it; three in a row end it.
let runs = new Map();
function countRuns() {
  runs = new Map(); let n = 0, last = '';
  for (const d of [...new Set(log.filter((e) => group(e) !== 'stretch').map((e) => e.day))].sort()) { n = last && d <= shift(last, 3) ? n + 1 : 1; runs.set(d, n); last = d; }
  return last && shift(last, 3) >= today() ? n : 0;
}
const fire = (n) => { const f = el('span', 'fire'); const e = el('span', '', '🔥'); e.setAttribute('aria-hidden', 'true'); f.append(e, String(n)); return f; };
function cell(d, tag = 'div') {
  const c = el(tag, 'd' + (d === today() ? ' now' : '')), kinds = [...new Set(log.filter((e) => e.day === d).map(dot))];
  const order = ['gym', 'work', 'cardio', 'stretch'].filter((k) => kinds.includes(k));
  const n = runs.get(d); c.append(el('b', '', +d.slice(8))); if (n) { c.classList.add('did'); c.append(fire(n)); }
  c.setAttribute('aria-label', nice(d) + ': ' + (order.map((k) => ({ gym: 'gym', work: 'workout', cardio: 'cardio', stretch: 'stretch' }[k])).join(', ') || 'nothing logged') + (n ? `, workout streak ${n}` : ''));
  return c;
}
$('s-go').onclick = () => begin();
$('s-pick').onclick = () => { $('s-areas').hidden = !$('s-areas').hidden; };
$('w-other').onclick = () => { if (!routines.length) openRoutine(null); else $('w-list').hidden = !$('w-list').hidden; };
$('w-go').onclick = () => {
  if (now && !now.off) return show('workout');
  const r = routines.find((x) => x.id === pickRoutine) || nextRoutine();
  if (!r) { STARTERS.forEach((s, i) => putRoutine({ id: newId() + i, at: Date.now() + i, name: s.name, moves: readMoves(s.moves) })); return; }
  startWorkout(r);
};
$('gym').onclick = () => openLog({ kind: 'gym', gym: true, mins: 60 });
$('walk').onclick = () => openLog({ kind: 'walk', mins: 30 });
$('other').onclick = () => openLog({ kind: 'sport', mins: 30 });

// ---- the 10-minute stretch
let run = null, tone = null, lock = null, sound = true;
try { sound = localStorage.getItem('chime') !== 'off'; } catch { /* private window */ }
function chime(up) {
  if (!sound || !tone) return;
  [0, .16].forEach((d, i) => { const o = tone.createOscillator(), g = tone.createGain(), t = tone.currentTime + d; o.frequency.value = (up ? [523, 784] : [587, 440])[i]; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .9); o.connect(g).connect(tone.destination); o.start(t); o.stop(t + 1); });
}
function begin() {
  const area = areaToday(), parts = AREAS[area][1].flatMap(([pose, name, secs, sides, how]) => Array.from({ length: sides }, (_, i) => ({ pose, name, secs, how, side: sides > 1 ? (i ? 'Right side' : 'Left side') : '' })));
  try { tone ||= new AudioContext(); tone.resume?.(); } catch { /* silent */ }
  navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {});
  run = { area, parts, i: 0, ends: Date.now() + parts[0].secs * 1000, paused: 0, spent: 0 };
  show('stretch'); drawPart(); tick();
}
const leftNow = () => Math.max(0, Math.ceil((run.paused || run.ends - Date.now()) / 1000));
function drawPart() {
  const p = run.parts[run.i];
  $('pose').innerHTML = POSES[p.pose]; $('pose').classList.add('br'); $('pose').style.transform = p.side === 'Right side' ? 'scaleX(-1)' : ''; $('pose').style.animation = p.side === 'Right side' ? 'none' : '';
  $('p-name').textContent = p.name; $('p-side').textContent = p.side; $('p-how').textContent = p.how;
  $('p-back').disabled = run.i === 0;
}
function move(i) {
  run.spent += run.parts[run.i].secs - leftNow();
  if (i >= run.parts.length) return finish();
  if (i < run.i) run.spent = Math.max(0, run.spent - run.parts[i].secs);
  const held = run.paused > 0; run.i = i; run.ends = Date.now() + run.parts[i].secs * 1000; run.paused = held ? run.parts[i].secs * 1000 : 0; drawPart(); tick();
}
function tick() {
  if (!run) return;
  while (run && !run.paused && Date.now() >= run.ends) {   // catches up if the phone slept
    const over = Date.now() - run.ends; run.spent += run.parts[run.i].secs;
    if (++run.i >= run.parts.length) return finish();
    run.ends = Date.now() - over + run.parts[run.i].secs * 1000; drawPart(); chime(true);
  }
  const left = leftNow(), rest = run.parts.slice(run.i + 1).reduce((s, p) => s + p.secs, 0) + left, all = run.parts.reduce((s, p) => s + p.secs, 0);
  $('p-time').textContent = mmss(left); $('p-bar').style.width = (100 - rest / all * 100) + '%';
  const nx = run.parts[run.i + 1];
  $('p-left').textContent = `${mmss(rest)} left in all` + (nx ? `. Next: ${nx.name}${nx.side ? ', ' + nx.side.toLowerCase() : ''}` : '');
  $('p-pause').textContent = run.paused ? 'Carry on' : 'Pause'; $('p-sound').textContent = sound ? 'Chime on' : 'Chime off'; $('p-sound').setAttribute('aria-pressed', sound);
}
function finish() {
  const mins = Math.round(run.spent / 60), area = run.area;
  run = null; lock?.release?.().catch(() => {}); lock = null; pickArea = null; show('today');
  if (mins < 1) return toast('Stopped. Nothing was logged.');
  chime(false); add({ kind: 'stretch', name: AREAS[area][0], area, mins }, `${mins} minutes of stretching logged`);
}
$('p-pause').onclick = () => { if (run.paused) { run.ends = Date.now() + run.paused; run.paused = 0; } else run.paused = Math.max(1, run.ends - Date.now()); tick(); };
$('p-skip').onclick = () => move(run.i + 1); $('p-back').onclick = () => move(run.i - 1);
$('p-end').onclick = () => { run.spent += run.parts[run.i].secs - leftNow(); finish(); };
$('p-sound').onclick = () => { sound = !sound; try { localStorage.setItem('chime', sound ? 'on' : 'off'); } catch { /* fine */ } if (sound) chime(true); tick(); };

// ---- a workout in progress
let keepTimer;
function keep(soon) { clearTimeout(keepTimer); const snap = structuredClone(now); keepTimer = setTimeout(() => save('now', () => cols.state.doc('now').set(snap)), soon ? 0 : 700); }
function startWorkout(r) {
  now = { routine: r.id, name: r.name, began: Date.now(), gym: [...log].filter((e) => group(e) === 'strength').sort((a, b) => b.at - a.at)[0]?.gym === true, note: '', rest: 0,
    moves: r.moves.map((m) => { const old = lastSets(m.name)?.done; return { name: m.name, unit: m.unit, goal: goal(m), sets: Array.from({ length: m.sets }, (_, i) => ({ lb: (old?.[i] || old?.at(-1))?.lb ?? m.lb, n: m.n, ok: false })) }; }) };
  keep(true); show('workout'); drawWorkout();
}
function drawWorkout() {
  if (!now || now.off) return;
  $('k-name').textContent = now.name; $('k-gym').checked = now.gym === true; $('k-note').value = now.note || ''; $('k-err').textContent = '';
  $('k-moves').replaceChildren(...now.moves.map((m) => {
    const box = el('section', 'mv'), head = el('header'), rm = el('button', '', 'Remove'), old = lastSets(m.name);
    rm.setAttribute('aria-label', 'Remove ' + m.name); rm.onclick = () => { const i = now.moves.indexOf(m); now.moves.splice(i, 1); keep(); drawWorkout(); toast(`Removed ${m.name}`, () => { now.moves.splice(i, 0, m); keep(); drawWorkout(); }); };
    head.append(el('h3', '', m.name), rm);
    box.append(head, el('p', '', [m.goal ? 'Aim for ' + m.goal : '', old ? 'Last time: ' + setText(old).slice(old.name.length + 1) : ''].filter(Boolean).join('. ')));
    m.sets.forEach((s, i) => {
      const line = el('div', 'set'), num = (key, unit) => { const l = el('label'), f = el('input'); f.type = 'number'; f.min = 0; f.max = 2000; f.step = 'any'; f.inputMode = 'decimal'; f.value = s[key] || (key === 'n' ? 0 : ''); f.placeholder = '0'; f.setAttribute('aria-label', `${m.name}, set ${i + 1}, ${unit}`); f.oninput = () => { const was = s[key]; s[key] = Math.min(2000, Math.max(0, +f.value || 0)); if (key === 'lb') m.sets.forEach((o, j) => { if (j > i && !o.ok && o.lb === was) { o.lb = s.lb; box.querySelectorAll('.set')[j].querySelector('input').value = o.lb || ''; } }); keep(); }; l.append(f, el('span', '', unit)); return l; };
      const ok = el('button', 'ok'); ok.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4.500 4.500L19 7"/></svg>'; ok.setAttribute('aria-label', `${m.name}, set ${i + 1} done`); ok.setAttribute('aria-pressed', s.ok);
      ok.onclick = () => { s.ok = !s.ok; ok.setAttribute('aria-pressed', s.ok); now.rest = s.ok ? Date.now() : 0; $('k-err').textContent = ''; keep(); clockWork(); };
      line.append(el('span', 'soft', i + 1), num('lb', 'lb'), num('n', m.unit === 'sec' ? 'sec' : 'reps'), ok); box.append(line);
    });
    const more = el('button', 'addset', 'Add a set'); more.onclick = () => { const l = m.sets.at(-1); m.sets.push({ lb: l?.lb || 0, n: l?.n || 10, ok: false }); keep(); drawWorkout(); };
    box.append(more); return box;
  }));
  clockWork();
}
function clockWork() {
  if (!now || now.off) return;
  const mins = Math.floor((Date.now() - now.began) / 60000), rest = now.rest ? Math.floor((Date.now() - now.rest) / 1000) : -1;
  $('k-time').textContent = (mins < 1 ? 'Just started' : mins < 240 ? `${mins} min in` : 'Started ' + nice(iso(new Date(now.began)))) + (rest >= 0 && rest < 300 ? `, resting ${mmss(rest)}` : '');
}
$('k-gym').onchange = () => { now.gym = $('k-gym').checked; keep(); };
$('k-note').oninput = () => { now.note = $('k-note').value; keep(); };
$('k-add').onclick = () => { const f = el('input'); f.maxLength = 60; f.placeholder = 'Exercise name, then press Enter'; f.setAttribute('aria-label', 'Exercise name'); f.className = 'newmove'; const box = el('section', 'mv'); box.append(f); $('k-moves').append(box); f.focus(); let used = false; const go = () => { if (used) return; used = true; const [m] = readMoves(f.value); if (m) { now.moves.push({ name: m.name, unit: m.unit, goal: '', sets: Array.from({ length: m.sets }, () => ({ lb: m.lb, n: m.n, ok: false })) }); keep(); } drawWorkout(); }; f.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }; f.onblur = go; };
const clearNow = () => { now = { off: true }; keep(true); pickRoutine = null; show('today'); };
$('k-drop').onclick = () => { const old = now; clearNow(); toast('Workout discarded', () => { now = old; keep(true); show('workout'); drawWorkout(); }); };
$('k-done').onclick = () => {
  const sets = now.moves.map((m) => ({ name: m.name, unit: m.unit, done: m.sets.filter((s) => s.ok).map((s) => ({ lb: s.lb, n: s.n })) })).filter((m) => m.done.length);
  if (!sets.length) return void ($('k-err').textContent = 'Tick at least one set first.');
  const mins = Math.max(1, Math.round((Date.now() - now.began) / 60000)), w = now;
  clearNow(); add({ kind: 'strength', name: w.name, routine: w.routine, day: iso(new Date(w.began)), gym: w.gym, note: w.note.trim(), sets, mins: mins > 240 ? 60 : mins }, 'Workout saved');
};

// ---- routines page
const putRoutine = (r) => { const { id, ...d } = r; routines = routines.filter((x) => x.id !== id).concat(r).sort((a, b) => a.at - b.at); render(); save(id, () => cols.routines.doc(id).set(d)); };
const dropRoutine = (r) => { routines = routines.filter((x) => x.id !== r.id); render(); save(r.id, () => cols.routines.doc(r.id).delete()); };
let editing = null;
function openRoutine(r) { editing = r; $('t-title').textContent = r ? 'Edit routine' : 'Add a routine'; $('t-del').hidden = !r; $('t-name').value = r?.name || ''; $('t-moves').value = r ? writeMoves(r) : ''; $('t-err').textContent = ''; box('rout'); }
$('r-add').onclick = () => openRoutine(null); $('t-cancel').onclick = () => $('rout').close();
$('t-form').onsubmit = (e) => { e.preventDefault(); const moves = readMoves($('t-moves').value), name = $('t-name').value.trim(); if (!name || !moves.length) return void ($('t-err').textContent = name ? 'Add at least one exercise.' : 'Give the routine a name.'); $('rout').close(); putRoutine({ ...editing, id: editing?.id || newId(), at: editing?.at || Date.now(), name, moves }); };
$('t-del').onclick = () => { const r = editing; $('rout').close(); dropRoutine(r); toast(`Deleted ${r.name}. Past workouts are kept.`, () => putRoutine(r)); };
function renderRoutines() {
  $('r-add').disabled = $('r-saved').disabled = !ready();
  $('r-list').replaceChildren(...routines.map((r) => { const d = el('div', 'rt'), t = el('div'), b = el('button', 'quiet', 'Edit'); b.setAttribute('aria-label', 'Edit ' + r.name); b.onclick = () => openRoutine(r); t.append(el('h3', '', r.name), el('p', '', r.moves.map((m) => `${m.name} ${goal(m)}`).join(' · '))); if (typeof r.note === 'string' && r.note) t.append(el('p', 'soft', r.note)); if (/^https:\/\//.test(r.link || '')) { const a = el('a', '', 'Open the post'); a.href = r.link; a.target = '_blank'; a.rel = 'noopener'; t.append(a); } d.append(t, b); return d; }));
  if ($('r-week').contains(document.activeElement)) return;
  $('r-week').replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((d) => { const l = el('label', '', nice(shift('2026-12-27', d), { weekday: 'long' })), s = el('select'); s.append(...Object.keys(AREAS).map((k) => new Option(AREAS[k][0], k))); s.value = week[d]; s.disabled = !ready(); s.onchange = () => { week = week.map((x, i) => i === d ? s.value : x); const areas = week; save('week', () => cols.state.doc('week').set({ areas })); }; l.append(s); return l; }));
}

// ---- workouts from saved Instagram posts; a new routine joins the end of the rotation
window.SAVED({
  open: $('r-saved'), title: 'Bring in saved workouts', one: 'routine', many: 'routines', box, known: () => routines.map((r) => r.name),
  ask: `Turn these saved workout posts into routines for a strength log. Leave out recipes and anything that is not a workout. Keep the exercises, order, sets and reps the post gives. Where it gives none, use 3 sets of 10 reps, or 30 seconds for holds and timed moves, and say so in "note". Set a weight only if the post states one in numbers.
Each item: {"name": short plain name, "moves": [{"name": exercise, "sets": number, "n": reps or seconds, "unit": "reps" or "sec", "lb": weight in pounds or 0}], "note": what you had to fill in, or "", "link": the post's link or ""}.`,
  read: (x) => { const name = typeof x.name === 'string' ? x.name.trim().slice(0, 60) : '', n = (v, d, m) => Math.min(m, Math.max(1, Math.round(+v) || d)), moves = (Array.isArray(x.moves) ? x.moves : []).filter((m) => typeof m?.name === 'string' && m.name.trim()).slice(0, 30).map((m) => ({ name: m.name.replaceAll(',', ' ').trim().slice(0, 60), sets: n(m.sets, 3, 12), n: n(m.n, 10, 999), unit: m.unit === 'sec' ? 'sec' : 'reps', lb: +m.lb > 0 && +m.lb < 1000 ? +m.lb : 0 })); return name && moves.length ? { name, moves } : null; },
  tell: (r) => r.moves.map((m) => `${m.name} ${goal(m)}`).join(' · '),
  muse: (doc) => `Go through the workouts I saved on Instagram. Add each one to the end of my Google Doc called “${doc}”, unless it is already there. For each workout write its name, the link to the post, and the exercises in order with sets, reps or seconds, and weights. If the post leaves something out, say so instead of guessing. Do not change anything already in the doc.`,
  add(items) { const made = items.map((r, i) => ({ ...r, id: newId(), at: Date.now() + i })); made.forEach(putRoutine); toast(`${made.length === 1 ? made[0].name + ' is' : plural(made.length, 'routine') + ' are'} in your rotation`, () => made.forEach(dropRoutine)); }
});

// ---- history
function renderHistory() {
  const first = month + '-01', n = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(), lead = (parse(first).getDay() + 6) % 7, mine = log.filter((e) => e.day.startsWith(month));
  $('h-month').textContent = nice(first, { month: 'long', year: 'numeric' }); $('h-next').disabled = month >= today().slice(0, 7); $('h-next').style.opacity = $('h-next').disabled ? .3 : 1;
  const days = (f) => new Set(mine.filter(f).map((e) => e.day)).size;
  $('h-sum').textContent = mine.length ? `${plural(days((e) => e.gym), 'gym visit')}, ${plural(mine.filter((e) => group(e) === 'strength').length, 'workout')}, ${plural(days((e) => e.kind === 'stretch'), 'stretch day')}.` : 'Nothing logged this month.';
  $('h-cal').replaceChildren(...['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => el('span', 'w', x)), ...Array.from({ length: lead }, () => el('span')), ...Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`, c = cell(d, 'button'); c.disabled = d > today() || !ready(); if (d > today()) c.classList.add('none'); c.onclick = () => openLog({ kind: 'gym', gym: true, mins: 60, day: d }); return c; }));
  $('h-list').replaceChildren(...mine.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at).map((e) => { const b = el('button', 'en'), k = KINDS[kindOf(e)]; b.append(el('b', '', e.kind === 'stretch' ? 'Stretch: ' + e.name : e.name || k), el('small', '', [nice(e.day), e.mins ? e.mins + ' min' : '', e.gym ? 'at the gym' : '', e.hr ? e.hr + ' bpm average' : '', e.cal ? e.cal + ' cal' : '', e.from === 'watch' ? 'from your watch' : ''].filter(Boolean).join(', '))); if (e.sets?.length) b.append(el('small', '', e.sets.map(setText).join(' · '))); if (e.note) b.append(el('small', '', e.note)); b.onclick = () => openLog(e); return b; }));
}
const turn = (n) => { const d = parse(month + '-15'); d.setMonth(d.getMonth() + n); month = iso(d).slice(0, 7); render(); };
$('h-prev').onclick = () => turn(-1); $('h-next').onclick = () => turn(1);

// ---- logging and editing one entry
$('l-kind').append(...Object.keys(KINDS).map((k) => new Option(KINDS[k], k)));
let entry = null;
function openLog(e) {
  entry = e; $('l-title').textContent = e.id ? 'Edit entry' : 'Log an activity'; $('l-del').hidden = !e.id; $('l-kind').value = kindOf(e); $('l-kind').disabled = !!e.sets; $('l-day').value = e.day || today(); $('l-day').max = today();
  $('l-mins').value = e.mins || ''; $('l-cal').value = e.cal || ''; $('l-gym').checked = e.gym === true; $('l-note').value = e.note || ''; $('l-err').textContent = ''; box('log');
}
$('l-kind').onchange = () => { if ($('l-kind').value === 'gym') $('l-gym').checked = true; };
$('l-cancel').onclick = () => $('log').close();
$('l-form').onsubmit = (ev) => {
  ev.preventDefault(); const day = $('l-day').value, kind = $('l-kind').value;
  if (!day || day > today()) return void ($('l-err').textContent = 'Pick today or an earlier day.');
  const part = { kind, day, mins: Math.min(900, Math.max(0, Math.round(+$('l-mins').value || 0))), gym: $('l-gym').checked, note: $('l-note').value.trim() }, cal = Math.min(9999, Math.max(0, Math.round(+$('l-cal').value || 0)));
  if (cal || entry.cal) part.cal = cal;
  $('log').close();
  if (entry.id) { const old = entry; putLog({ ...entry, ...part, name: part.kind === entry.kind ? entry.name : '' }); toast('Changed', () => putLog(old)); } else add(part, `${KINDS[kind]} logged`);
};
$('l-del').onclick = () => { const e = entry; $('log').close(); dropLog(e); toast('Deleted', () => putLog(e)); };

// ---- watch workouts, read by Claude on the phone and pasted here as plain lines
const ASK = `Read my workouts from the last 7 days in my health data. Reply with one line for each workout and nothing else, in a code block, like this:
2026-12-29 | 18:05 | walk | 32 min | 112 bpm | 140 cal
Use the day and local start time, then one of these words: strength, walk, run, bike, swim, yoga, stretch, sport, other. Then the minutes, average heart rate and active calories. Put a dash for anything that is missing.`;
function readWatch(text) {
  const got = new Map();
  for (const l of text.split('\n')) {
    const p = l.replace(/[`*]/g, '').split('|').map((x) => x.trim()).filter(Boolean), m = p[0]?.match(/^\d{4}-\d\d-\d\d$/), t = p[1]?.match(/^(\d{1,2}):(\d\d)/);
    if (!m || !t || p.length < 4 || iso(parse(m[0])) !== m[0] || m[0] > today()) continue;
    const n = (x, max) => { const v = Math.round(parseFloat(String(x || '').replace(/,/g, ''))); return v > 0 ? Math.min(v, max) : 0; }, word = p[2].toLowerCase();
    const e = { day: m[0], start: t[1].padStart(2, '0') + ':' + t[2], kind: word !== 'gym' && Object.hasOwn(KINDS, word) ? word : 'other', mins: n(p[3], 900), hr: n(p[4], 250), cal: n(p[5], 9999) };
    if (e.mins) got.set(e.day + e.start, e);
  }
  return [...got.values()].slice(0, 60);
}
// New ones are added. One you already logged by hand that day gets the watch's numbers instead of a second entry.
function sortWatch(list) {
  const known = new Set(log.filter((e) => e.start).map((e) => e.day + e.start)), used = new Set();
  return list.filter((w) => !known.has(w.day + w.start)).map((w) => {
    const mine = log.find((e) => e.day === w.day && !e.start && !used.has(e.id) && group(e) === group(w) && (group(w) !== 'cardio' || e.kind === w.kind));
    if (mine) used.add(mine.id);
    return { w, mine };
  });
}
$('watch').onclick = () => { $('i-ask').value = ASK; $('i-text').value = ''; $('i-say').textContent = ''; $('i-add').disabled = true; $('i-copy').textContent = 'Copy the message'; box('import'); };
$('i-copy').onclick = async () => { $('i-ask').select(); let ok = false; try { await navigator.clipboard.writeText(ASK); ok = true; } catch { try { ok = document.execCommand('copy'); } catch { /* select it by hand */ } } $('i-copy').textContent = ok ? 'Copied' : 'Hold the text to copy it'; };
$('i-text').oninput = () => {
  const list = readWatch($('i-text').value), fresh = sortWatch(list), match = fresh.filter((x) => x.mine).length;
  $('i-add').disabled = !fresh.length;
  $('i-say').textContent = !$('i-text').value.trim() ? '' : !list.length ? 'No workouts found in that text. Each line should look like the example above.' : !fresh.length ? 'These are all in your log already.' : [fresh.length - match ? plural(fresh.length - match, 'new workout') : '', match ? `${match} to match with what you logged` : '', list.length - fresh.length ? `${list.length - fresh.length} already here` : ''].filter(Boolean).join(', ') + '.';
};
$('i-cancel').onclick = () => $('import').close();
$('i-form').onsubmit = (ev) => {
  ev.preventDefault(); const fresh = sortWatch(readWatch($('i-text').value)); if (!fresh.length) return;
  $('import').close();
  const made = [], old = [];
  for (const { w, mine } of fresh) {
    if (mine) { old.push(mine); putLog({ ...mine, start: w.start, hr: w.hr, cal: w.cal, mins: w.mins, from: 'both' }); }
    else { const e = { id: 'w' + w.day.replaceAll('-', '') + w.start.replace(':', ''), at: Date.now() + made.length, name: '', gym: false, note: '', from: 'watch', ...w }; made.push(e); putLog(e); }
  }
  toast(`${plural(fresh.length, 'workout')} from your watch saved`, () => { made.forEach(dropLog); old.forEach(putLog); });
};

// ---- the link to Little Worlds: which kinds were done on which day, with names and minutes, and active calories
let told = '';
function tell() {
  if (!embed || !ready()) return;
  const to = today(), from = shift(to, -13), days = {}, cal = {}, did = {};
  for (const e of [...log].sort((a, b) => a.at - b.at)) if (e.day >= from && e.day <= to) { (days[e.day] ||= {})[group(e)] = true; (did[e.day] ||= []).push({ k: group(e), n: e.kind === 'stretch' ? 'Stretching' : e.name || KINDS[kindOf(e)], m: e.mins || 0 }); if (e.cal > 0) cal[e.day] = (cal[e.day] || 0) + e.cal; }
  const msg = { app: 'move', v: 1, from, to, days, cal, did }, key = JSON.stringify(msg);
  if (key === told) return;
  told = key; embed.emit(msg);
}

function render() {
  $('note').textContent = fault || (ready() ? '' : slow ? (inset ? 'Your log isn’t loading here yet. “Open the full app” works in the meantime.' : 'Still trying to reach your log. Check your connection.') : 'Loading your log');
  streakNow = countRuns();
  if (view === 'today') renderToday(); else if (view === 'routines') renderRoutines(); else if (view === 'history') renderHistory();
  tell();
}
// The back arrow: from any other page to today, and from today to Little Worlds.
function backTo(home) {
  const b = $('goback'); b.setAttribute('aria-label', home ? 'Back to Little Worlds' : 'Back to today');
  if (home) { b.href = '/'; } else { b.href = '#today'; b.removeAttribute('target'); }
}
const VIEWS = ['today', 'stretch', 'workout', 'routines', 'history'];
function show(v) {
  backTo(v === 'today');
  if (view !== v) { view = v; for (const x of VIEWS) $(x).hidden = x !== v; if (inset) top(); else scrollTo(0, 0); }
  document.querySelectorAll('nav a').forEach((a) => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  render();
}
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (run && h !== 'stretch') { run = null; lock?.release?.().catch(() => {}); } show(['routines', 'history'].includes(h) ? h : 'today'); });
$('goback').onclick = () => { if (['stretch', 'workout'].includes(view) && ['', '#today'].includes(location.hash)) { if (view === 'stretch' && run) finish(); else show('today'); return false; } };
document.querySelectorAll('nav a').forEach((a) => { a.onclick = () => { if (location.hash === a.hash) { if (run) run = null; show(a.dataset.v); } }; });

async function connect() {
  const late = setTimeout(() => { slow = true; render(); }, 10000), use = (n) => window.claude?.use ? window.claude.use(n) : Promise.resolve(null);
  use('embed').then((e) => { embed = e; inset = !!e?.input?.(); document.body.classList.toggle('inset', inset); if (inset) e.fit?.(true); render(); }, () => {});
  const [db, user] = await Promise.all([use('db'), use('user')]), id = await user?.id();
  if (!db || !id) { clearTimeout(late); fault = 'Your log can’t load here. Open this page while signed in.'; return render(); }
  const lost = () => { clearTimeout(late); live = { log: false, routines: false, state: false }; fault = 'The connection to your log was lost. Reopen this page to carry on.'; render(); };
  const got = (k, q) => { if (!q.metadata.fromCache) live[k] = true; if (ready()) { clearTimeout(late); slow = false; } render(); };
  for (const k of ['log', 'routines', 'state']) cols[k] = db.collection(`data/users/${id}/lists/${k}`);
  cols.log.onSnapshot((q) => { log = q.docs.map((d) => ({ at: 0, mins: 0, name: '', ...d.data(), id: d.id })).filter((e) => /^\d{4}-\d\d-\d\d$/.test(e.day) && (!e.sets || Array.isArray(e.sets))); got('log', q); }, lost);
  cols.routines.onSnapshot((q) => { routines = q.docs.map((d) => ({ at: 0, ...d.data(), id: d.id })).filter((r) => typeof r.name === 'string' && Array.isArray(r.moves)).sort((a, b) => a.at - b.at); got('routines', q); }, lost);
  cols.state.onSnapshot((q) => {
    const by = Object.fromEntries(q.docs.map((d) => [d.id, d.data()])), areas = by.week?.areas;
    if (Array.isArray(areas) && areas.length === 7 && areas.every((a) => Object.hasOwn(AREAS, a))) week = [...areas];
    if (view !== 'workout') now = by.now ? structuredClone(by.now) : null;   // while you're logging, this screen leads
    got('state', q);
  }, lost);
}
const go = $('w-go').onclick; $('w-go').onclick = () => { go(); if (view === 'workout') drawWorkout(); };
{ const h = location.hash.slice(1); show(['routines', 'history'].includes(h) ? h : 'today'); }
connect().catch(() => { fault = 'Your log can’t load right now. Reopen this page to try again.'; render(); });
setInterval(() => { tick(); if (view === 'workout') clockWork(); }, 250);
let seen = today(); setInterval(() => { if (seen !== today()) { seen = today(); render(); } }, 30000);
}

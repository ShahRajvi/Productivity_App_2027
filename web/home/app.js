{
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const apart = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const wd = (s) => parse(s).getDay();
const today = () => iso(new Date());
const nice = (s, o) => parse(s).toLocaleDateString('en-US', o);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ALL = [0, 1, 2, 3, 4, 5, 6], DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ROOM = { kitchen: 'Kitchen', dining: 'Dining', living: 'Living room', bedroom: 'Bedroom', bath: 'Bathroom', laundry: 'Laundry', outside: 'Outside', whole: 'Whole house' };
const SLOT = { morning: 'Morning', any: 'Any time', evening: 'Evening' };

// Saved privately for each person, under data/users/<id>/lists/:
//   chores/<id>  { name, room, slot, days: [0-6], gap: days between (0 if it uses days), mins, at, start, tag, areas,
//                since: when its days last changed }. No days and no gap: only when put on the calendar
//                tag 'trash' shows the trash reminder, tag 'declutter' takes turns through areas
//   days/<day>   { done: {choreId: true}, skip: {choreId: true}, plan: {choreId: 1 or -1}, ok: { kitchen, chores, declutter, all } }
// Offered on the All chores page; nothing is saved until tapped.
const IDEAS = {
  'Every week': [['Vacuum the floors', 'whole', 'any', [3], 0, 20], ['Mop the kitchen and bathroom', 'kitchen', 'any', [3], 0, 15], ['Bring the bins back in', 'outside', 'evening', [3], 0, 2], ['Clear old food out of the fridge', 'kitchen', 'evening', [2], 0, 5], ['Wipe the stove and microwave', 'kitchen', 'any', [6], 0, 10], ['Water the plants', 'whole', 'morning', [0], 0, 5], ['Swap kitchen towels and sponge', 'kitchen', 'morning', [0], 0, 2], ['Tidy the entryway and shoes', 'whole', 'any', [6], 0, 5], ['Empty the small bins', 'whole', 'evening', [2], 0, 5], ['Sort mail and papers', 'whole', 'any', [0], 0, 10]],
  'Every month': [['Clean the dishwasher filter', 'kitchen', 'any', [], 30, 10], ['Clean the washing machine', 'laundry', 'any', [], 30, 10], ['Wipe switches, handles and remotes', 'whole', 'any', [], 30, 10], ['Vacuum under the sofa and bed', 'whole', 'any', [], 30, 15], ['Check pantry dates', 'kitchen', 'any', [], 30, 10]],
  'A few times a year': [['Change the furnace filter', 'whole', 'any', [], 90, 10], ['Test the smoke alarms', 'whole', 'any', [], 90, 5], ['Deep clean the oven', 'kitchen', 'any', [], 90, 30], ['Wash duvets and pillows', 'bedroom', 'any', [], 90, 20], ['Clean the dryer vent', 'laundry', 'any', [], 180, 20], ['Wash the windows', 'whole', 'any', [], 180, 60], ['Rotate the mattress', 'bedroom', 'any', [], 180, 10]]
};
let chores = [], days = {}, live = { chores: false, days: false }, cols = {}, embed = null, inset = false, fault = '', slow = false, view = 'today', toastTimer;
const queue = {};
function save(key, job) {
  const p = (queue[key] || Promise.resolve()).then(job).then(() => { fault = ''; }, (e) => { fault = e?.code === 'quota_exceeded' ? 'There is no room to save more.' : 'That change was not saved. Please try again.'; }).then(render);
  queue[key] = p; return p;
}
const ready = () => live.chores && live.days;
const top = () => requestAnimationFrame(() => document.body.scrollIntoView({ block: 'start' }));
function box(id) { if (inset) { $(id).show(); top(); } else $(id).showModal(); }   // inside Little Worlds a pop-up could open out of sight
function toast(text, back) { $('toast').hidden = false; $('toast').firstChild.textContent = text; $('undo').onclick = () => { $('toast').hidden = true; back(); }; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000); }

// ---- what is due
const info = (d) => days[d] || {};
const isDone = (c, d) => info(d).done?.[c.id] === true;
const lastDone = (c, before) => Object.keys(days).filter((d) => d < before && isDone(c, d)).sort().at(-1) || '';
const often = (c) => c.gap ? 0 : c.days.length;
const monday = (d) => shift(d, -((wd(d) + 6) % 7));
// The usual week is each chore's own `days`. A day's `plan` changes one date: 1 puts a chore there, -1 takes it off.
const mark = (c, d) => info(d).plan?.[c.id] || 0;
const usual = (c, d) => !c.gap && d >= c.start && d >= (c.since || '') && c.days.includes(wd(d));
const sched = (c, d) => mark(c, d) === 1 || (mark(c, d) !== -1 && usual(c, d));
const marked = (c, f) => Object.keys(days).filter((x) => mark(c, x) && f(x)).sort();
// Done on `last`, is the turn on `on` still owed? A chore done ahead of its day counts for it, one done late does not.
function owed(c, last, on) {
  if (!last) return true;
  if (last >= on) return false;
  if (mark(c, on) === 1 || apart(last, on) > (often(c) > 1 ? 1 : 4)) return true;
  let prev = last, i = 0; while (!sched(c, prev) && i++ < 7) prev = shift(prev, -1);
  if (!sched(c, prev)) return false;
  for (let x = prev; x < last; x = shift(x, 1)) if (isDone(c, x)) return false;
  return true;
}
function due(c, d) {
  if (isDone(c, d)) return true;
  if (info(d).skip?.[c.id] || mark(c, d) === -1) return false;
  if (mark(c, d) === 1) return true;
  if (d < c.start) return false;
  const last = lastDone(c, d);
  if (c.gap) {
    if (marked(c, (x) => x > d && mark(c, x) === 1).length) return false;   // already moved to a later day
    const m = marked(c, (x) => x < d && x > last).at(-1), base = m || last;
    return m && mark(c, m) === 1 ? true : !base || apart(base, d) >= c.gap;
  }
  if (often(c) > 3) return usual(c, d);                      // everyday jobs start fresh each day
  if (c.tag === 'declutter' && last >= monday(d)) return false;
  let on = d, i = 0;
  while (!sched(c, on)) { if (mark(c, on) === -1 || i++ > 30) return false; on = shift(on, -1); }
  if (on < d && (d !== today() || c.tag === 'trash')) return false;   // a missed weekly job waits for you, on today's list only; the trash truck has been
  return owed(c, last, on);
}
// What the calendar shows: finished chores on past days, today's real list, and the plan for later days.
function planned(c, d) {
  const t = today();
  if (d < t) return isDone(c, d);
  if (d === t) return due(c, t);
  if (mark(c, d)) return mark(c, d) === 1;
  if (d < c.start) return false;
  const last = isDone(c, t) ? t : lastDone(c, t);
  if (c.gap) {
    const later = marked(c, (x) => x > t && mark(c, x) === 1), from = later.filter((x) => x < d).at(-1);
    if (from) return apart(from, d) % c.gap === 0;
    if (later.length) return false;
    const off = marked(c, (x) => x <= t && x > last && mark(c, x) === -1).at(-1), base = due(c, t) && !isDone(c, t) ? t : off || last;
    let next = base ? shift(base, c.gap) : c.start; if (next <= t) next = shift(t, 1);
    return apart(next, d) % c.gap === 0 && d >= next;
  }
  if (!usual(c, d) || (c.tag === 'declutter' && last >= monday(d))) return false;
  return owed(c, last, d);
}
const listFor = (d) => chores.filter((c) => due(c, d)).sort((a, b) => a.at - b.at);
const nowArea = (c, d) => { const n = Object.keys(days).filter((x) => x < d && isDone(c, x)).length; return c.areas?.length ? n % c.areas.length : -1; };
const title = (c, d) => c.tag === 'declutter' && c.areas?.length ? 'Declutter: ' + c.areas[nowArea(c, d)] : c.name;
function sums(d) {
  const list = listFor(d), all = (f) => { const x = list.filter(f); return x.length > 0 && x.every((c) => isDone(c, d)); };
  return { kitchen: all((c) => c.room === 'kitchen' && c.slot === 'evening'), chores: all((c) => c.tag !== 'declutter' && !(c.room === 'kitchen' && c.slot === 'evening')), declutter: chores.some((c) => c.tag === 'declutter' && isDone(c, d)), all: all(() => true) };
}
function patchDay(d, part) {
  const had = d in days, old = info(d), next = { ...old, done: { ...old.done, ...part.done }, skip: { ...old.skip, ...part.skip }, plan: { ...old.plan, ...part.plan } };
  days[d] = next; next.ok = sums(d); render();
  save(d, () => had ? cols.days.doc(d).update({ ...part, ok: next.ok }) : cols.days.doc(d).set({ done: {}, ...part, ok: next.ok }));
}
const putChore = (c) => { const { id, ...x } = c; chores = chores.filter((y) => y.id !== id).concat(c); render(); save(id, () => cols.chores.doc(id).set(x)); };
const dropChore = (c) => { chores = chores.filter((y) => y.id !== c.id); render(); save(c.id, () => cols.chores.doc(c.id).delete()); };

// ---- streak: days with everything done. One or two missed days keep it; three in a row end it.
function streaks() {
  const runs = new Map(); let n = 0, last = '';
  for (const d of Object.keys(days).filter((x) => info(x).ok?.all === true).sort()) { n = last && d <= shift(last, 3) ? n + 1 : 1; runs.set(d, n); last = d; }
  return { runs, now: last && shift(last, 3) >= today() ? n : 0 };
}
const fire = (n) => { const f = el('span', 'fire'), e = el('span', '', '🔥'); e.setAttribute('aria-hidden', 'true'); f.append(e, String(n)); return f; };

// ---- today
function row(c, d) {
  const li = el('div', 'ch'), b = el('button', 'tick'), tick = el('i'), words = el('span'), ok = isDone(c, d);
  tick.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4.500 4.500L19 7"/></svg>';
  const late = !c.gap && often(c) <= 3 && !ok && !sched(c, d);
  words.append(el('b', '', title(c, d)), el('small', '', [inset ? (SLOT[c.slot] || SLOT.any).toLowerCase() : ROOM[c.room] || '', c.mins ? c.mins + ' min' : '', late ? 'still waiting' : ''].filter(Boolean).join(', ')));
  b.append(tick, words); b.setAttribute('aria-pressed', ok); b.disabled = !ready(); b.dataset.id = c.id;
  b.onclick = () => patchDay(d, { done: { [c.id]: !isDone(c, d) } });
  const m = el('button', 'more'); m.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'; m.setAttribute('aria-label', 'Change ' + c.name); m.disabled = !ready(); m.onclick = () => openMenu(c);
  li.append(b, m); return li;
}
function renderToday() {
  const d = today(), list = listFor(d), left = list.filter((c) => !isDone(c, d)), hour = new Date().getHours(), night = hour < 7 || hour >= 17;
  const state = {}; for (const c of list) if (c.room in ROOM) state[c.room] = isDone(c, d) && state[c.room] !== 'due' ? 'done' : 'due';
  for (const k of Object.keys(state)) if (list.some((c) => c.room === k && !isDone(c, d))) state[k] = 'due';
  const trash = list.find((c) => c.tag === 'trash');
  $('house').innerHTML = HOUSE(state, night, trash ? (isDone(trash, d) ? 'out' : 'curb') : '');
  $('house').setAttribute('aria-label', `Your house: ${list.length - left.length} of ${list.length} chores done`);
  $('count').textContent = !ready() ? 'Today at home' : !list.length ? 'Nothing due today' : left.length ? `${list.length - left.length} of ${list.length} done` : 'The house is done for today';
  const mins = left.reduce((s, c) => s + (c.mins || 0), 0); $('left').textContent = left.length && mins ? `About ${mins} minutes left` : '';
  $('trash').hidden = !trash || isDone(trash, d); $('trash').textContent = 'Trash night. Take it out after dinner, pickup is tomorrow morning.';
  const focus = document.activeElement?.dataset?.id;
  const slot = (c) => SLOT[c.slot] ? c.slot : 'any', sets = Object.keys(SLOT).map((s) => [s, list.filter((c) => slot(c) === s)]).filter(([, x]) => x.length);
  $('lists').replaceChildren(...sets.flatMap(([s, x]) => [...(inset ? [] : [el('h2', '', SLOT[s])]), ...x.map((c) => row(c, d))]));   // one unbroken list inside Little Worlds
  if (focus) $('lists').querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  const c = chores.find((x) => x.tag === 'declutter');
  $('clear').hidden = !c;
  if (c && !c.areas?.length) { $('c-area').textContent = 'Add the first area you want to clear.'; $('c-done').hidden = $('c-swap').hidden = $('c-areas').hidden = true; }
  // the done button hides on the chore's own day, when it is ticked in the list
  if (c?.areas?.length) {
    const on = Object.keys(days).filter((x) => x >= monday(d) && x <= d && isDone(c, x)).sort().at(-1), area = c.areas[nowArea(c, on || d)];
    $('c-area').textContent = on ? `${area}: done ${on === d ? 'today' : 'on ' + nice(on, { weekday: 'long' })}` : `${area}, ${c.mins || 30} minutes, any day this week`;
    $('c-done').textContent = on === d ? 'Undo' : 'Mark it done'; $('c-done').hidden = (!!on && on !== d) || (!on && list.includes(c));
    $('c-swap').hidden = !!on; if (on) $('c-areas').hidden = true;
    $('c-done').disabled = $('c-swap').disabled = !ready(); $('c-done').onclick = () => patchDay(d, { done: { [c.id]: !isDone(c, d) } });
    $('c-areas').replaceChildren(...c.areas.map((a, i) => { const b = el('button', '', a); b.onclick = () => { const areas = [...c.areas], k = nowArea(c, d); [areas[k], areas[i]] = [areas[i], areas[k]]; $('c-areas').hidden = true; putChore({ ...c, areas }); }; return b; }));
  }
  $('c-new').disabled = !ready();
  const { runs, now } = streaks(), mon = monday(d);
  $('strip').replaceChildren(...Array.from({ length: 7 }, (_, i) => { const x = shift(mon, i), n = runs.get(x), b = el('div', 'd' + (x === d ? ' now' : '') + (n ? ' did' : '')); b.append(el('span', 'soft', nice(x, { weekday: 'short' })), el('b', '', +x.slice(8))); if (n) b.append(fire(n)); b.setAttribute('aria-label', nice(x, { weekday: 'long' }) + (n ? ': everything done, streak ' + n : '')); return b; }));
  $('streak').hidden = !now; $('streak').replaceChildren(...(now ? [fire(` ${plural(now, 'day')} with everything done.`)] : []));
}
$('c-swap').onclick = () => { showForm(false); $('c-areas').hidden = !$('c-areas').hidden; };
function showForm(on) { $('c-form').hidden = !on; $('c-new').setAttribute('aria-expanded', on); if (on) { $('c-areas').hidden = true; $('c-name').focus(); } }
$('c-new').onclick = () => showForm($('c-form').hidden);
// A new area goes next, and the ones already waiting keep their order behind it.
$('c-form').onsubmit = (e) => {
  e.preventDefault();
  const c = chores.find((x) => x.tag === 'declutter'), name = $('c-name').value.trim().slice(0, 60); if (!c || !name || !ready()) return;
  const d = today(), old = c.areas || [], same = (a) => a.toLowerCase() === name.toLowerCase(), n = Object.keys(days).filter((x) => x <= d && isDone(c, x)).length;
  if (old.length >= 60 && !old.some(same)) return toast('That’s 60 areas already. Delete a few in All chores first.', () => {});
  const k = old.length ? n % old.length : 0, seq = [old.find(same) || name, ...[...old.slice(k), ...old.slice(0, k)].filter((a) => !same(a))];
  const s = n % seq.length, areas = seq.map((_, i) => seq[(i - s + seq.length) % seq.length]);
  const done = Object.keys(days).some((x) => x >= monday(d) && x <= d && isDone(c, x));
  $('c-name').value = ''; showForm(false); putChore({ ...c, areas }); toast(`${seq[0]} is ${done ? 'next' : 'this week’s area'}`, () => putChore(c));
};

// ---- all chores
const when = (c) => !c.gap && !c.days.length ? 'Only when you add it' : c.gap ? (c.gap === 30 ? 'Every month' : `Every ${c.gap} days`) : c.days.length === 7 ? 'Every day' : c.days.length === 1 ? 'Every ' + nice(shift('2026-12-27', c.days[0]), { weekday: 'long' }) : [1, 2, 3, 4, 5, 6, 0].filter((x) => c.days.includes(x)).map((x) => DAY[x]).join(', ');
function renderChores() {
  const d = today(), week = chores.reduce((s, c) => s + (c.mins || 0) * (c.gap ? 7 / c.gap : c.days.length), 0);
  $('load').textContent = week ? `About ${Math.round(week / 7)} minutes a day on average. Tap a chore to change it.` : '';
  $('add').disabled = !ready();
  const sets = [['Every day', (c) => often(c) > 3], ['On certain days', (c) => !c.gap && often(c) <= 3 && often(c) > 0], ['Now and then', (c) => c.gap > 0], ['Only when you add them', (c) => !c.gap && !c.days.length]];
  $('all').replaceChildren(...sets.flatMap(([t, f]) => {
    const x = chores.filter(f).sort((a, b) => t === 'On certain days' ? (a.days[0] + 6) % 7 - (b.days[0] + 6) % 7 || a.at - b.at : a.at - b.at);
    return x.length ? [el('h2', '', t), ...x.map((c) => {
      const r = el('div', 'row2'), b = el('button', 'sys'), last = isDone(c, d) ? 'done today' : lastDone(c, d), n = el('button', 'quiet now', isDone(c, d) ? 'Undo' : 'Done today');
      b.append(el('b', '', c.name), el('small', '', [when(c), SLOT[c.slot]?.toLowerCase(), c.mins ? c.mins + ' min' : '', often(c) > 3 ? '' : last === 'done today' ? last : last ? 'last done ' + nice(last, { month: 'short', day: 'numeric' }) : ''].filter(Boolean).join(', ')));
      b.onclick = () => openSheet(c); n.setAttribute('aria-label', (isDone(c, d) ? 'Undo ' : 'Done today: ') + c.name); n.onclick = () => patchDay(d, { done: { [c.id]: !isDone(c, d) } });
      r.append(b, n); return r;
    })] : [];
  }));
  const have = new Set(chores.map((c) => c.name.toLowerCase())); let any = false;
  $('idealist').replaceChildren(...Object.entries(IDEAS).flatMap(([t, x]) => {
    const rest = x.filter(([n]) => !have.has(n.toLowerCase())); if (!rest.length) return []; any = true;
    const chips = el('div', 'chips');
    chips.append(...rest.map(([name, room, slot, on, gap, mins]) => { const b = el('button', '', name); b.disabled = !ready(); b.onclick = () => { const c = { id: newId(), name, room, slot, days: on, gap, mins, at: Date.now(), start: gap ? shift(today(), 1 + Math.floor(Math.random() * Math.min(gap, 28))) : today() }; putChore(c); toast(`Added “${name}”, ${when(c).replace(/^E/, 'e')}${gap ? ', first on ' + nice(c.start, { month: 'short', day: 'numeric' }) : ''}`, () => dropChore(c)); }; return b; }));
    return [el('h3', '', t), chips];
  }));
  $('ideas').hidden = !any;
}

// ---- change one chore
let picked = null, editing = null;
function openMenu(c) { picked = c; $('m-move').hidden = isDone(c, today()) || c.days.length === 7 || inset; $('m-name').textContent = c.name; $('m-skip').hidden = isDone(c, today()); $('m-skip').textContent = often(c) > 3 || c.tag === 'trash' ? 'Skip it today' : 'Move to tomorrow'; box('menu'); }
$('m-close').onclick = () => $('menu').close();
$('m-move').onclick = () => { $('menu').close(); openPlace(picked, today(), false); };
$('m-skip').onclick = () => { $('menu').close(); const c = picked, d = today(); patchDay(d, { skip: { [c.id]: true } }); toast(often(c) > 3 || c.tag === 'trash' ? 'Skipped for today' : 'It will be back tomorrow', () => patchDay(d, { skip: { [c.id]: false } })); };
$('m-edit').onclick = () => { $('menu').close(); openSheet(picked); };
$('f-room').append(...Object.keys(ROOM).map((k) => new Option(ROOM[k], k)));
$('days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((x) => `<label><input type="checkbox" id="day-${x}" aria-label="${DAY[x]}"><span aria-hidden="true">${DAY[x].slice(0, 2)}</span></label>`).join('');
const howChange = () => { const g = $('f-how').value; $('gapbox').hidden = g !== 'gap'; $('days').hidden = g !== 'days'; };
$('f-how').onchange = howChange;
function openSheet(c) {
  editing = c; $('s-title').textContent = c ? 'Edit chore' : 'Add a chore'; $('del').hidden = !c; $('err').textContent = '';
  $('f-name').value = c?.name || ''; $('f-room').value = c && Object.hasOwn(ROOM, c.room) ? c.room : 'whole'; $('f-slot').value = c && Object.hasOwn(SLOT, c.slot) ? c.slot : 'any';
  $('f-how').value = c?.gap ? 'gap' : c && !c.days.length ? 'none' : 'days'; $('f-gap').value = c?.gap || 30; ALL.forEach((x) => { $('day-' + x).checked = c ? c.days.includes(x) : x === wd(today()); });
  $('f-mins').value = c?.mins || ''; $('areabox').hidden = c?.tag !== 'declutter'; $('f-areas').value = (c?.areas || []).join('\n'); howChange(); box('sheet');
}
$('add').onclick = () => openSheet(null); $('cancel').onclick = () => $('sheet').close();
$('form').onsubmit = (e) => {
  e.preventDefault(); const how = $('f-how').value, gap = $('f-how').value === 'gap' ? Math.min(365, Math.max(2, Math.round(+$('f-gap').value) || 30)) : 0, on = ALL.filter((x) => $('day-' + x).checked), name = $('f-name').value.trim();
  if (!name) return void ($('err').textContent = 'Give the chore a name.');
  if (how === 'days' && !on.length) return void ($('err').textContent = 'Pick at least one day.');
  const c = { id: newId(), at: Date.now(), start: today(), ...editing, name, room: $('f-room').value, slot: $('f-slot').value, gap, days: how === 'days' ? on : [], mins: Math.min(300, Math.max(0, Math.round(+$('f-mins').value) || 0)) };
  if (c.tag === 'declutter') { const areas = $('f-areas').value.split('\n').map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 60); if (areas.length) c.areas = areas; }
  $('sheet').close(); if (editing && String([...editing.days].sort()) !== String([...c.days].sort())) reuse(editing, c); else putChore(c);
};
$('del').onclick = () => { const c = editing; $('sheet').close(); dropChore(c); toast(`Deleted “${c.name}”`, () => putChore(c)); };

// ---- calendar: the usual week fills every week, and any single day can differ
let mode = 'dates', first = '', dragging = null, spot = null, from = null;
const ORDER = [1, 2, 3, 4, 5, 6, 0], dayName = (x) => nice(shift('2026-12-27', x), { weekday: 'long' }), dateName = (d) => d === today() ? 'today' : nice(d, { weekday: 'long', month: 'short', day: 'numeric' });
const everyday = (c) => c.days.length === 7, place = (at) => mode === 'week' ? 'every ' + dayName(at) : dateName(at);
const same = (a, b) => String(a) === String(b);
// Change the usual days. Something still waiting today stays on today's list.
function reuse(old, c, moved) {
  const t = today(), wait = !moved && old.days.length && due(old, t) && !isDone(old, t) && !c.days.includes(wd(t));
  putChore({ ...c, since: t }); if (wait) patchDay(t, { plan: { [c.id]: 1 } });
}
function setPlan(d, c, yes) {
  const before = mark(c, d), skipped = info(d).skip?.[c.id] === true, v = yes ? 1 : d === today() || c.gap || c.days.includes(wd(d)) ? -1 : 0;
  patchDay(d, { plan: { [c.id]: v }, ...(yes && skipped ? { skip: { [c.id]: false } } : {}) });
  return () => patchDay(d, { plan: { [c.id]: before }, ...(yes && skipped ? { skip: { [c.id]: true } } : {}) });
}
const has = (c, at) => mode === 'week' ? c.days.includes(at) : planned(c, at);
const without = (c, x) => c.days.filter((y) => y !== x), withDay = (c, x) => [...new Set([...c.days, x])].sort();
function move(c, a, b) {
  if (same(a, b) || !ready()) return;
  if (mode === 'week') { reuse(c, { ...c, days: withDay({ days: without(c, a) }, b) }, true); toast(`${c.name} is now ${place(b)}`, () => putChore(c)); }
  else { const u = [setPlan(a, c, false), setPlan(b, c, true)]; toast(`${c.name} moved to ${place(b)}`, () => u.reverse().forEach((f) => f())); }
}
function takeOff(c, at) {
  if (mode === 'week') { reuse(c, { ...c, days: without(c, at) }, true); toast(`${c.name} is off ${dayName(at)}s`, () => putChore(c)); }
  else toast(`${c.name} is off ${place(at)}`, setPlan(at, c, false));
}
// Put a chore on a day, in place of another one if `out` is given. `c` may be brand new.
function putOn(c, at, out) {
  const fresh = !chores.some((x) => x.id === c.id), undo = [];
  if (mode === 'week') {
    if (out) { undo.push(() => putChore(out)); reuse(out, { ...out, days: without(out, at) }, true); }
    undo.push(() => fresh ? dropChore(c) : putChore(c));
    const next = { ...c, gap: 0, days: withDay(c, at) }; if (fresh) putChore(next); else reuse(c, next);
  } else {
    if (out) undo.push(setPlan(at, out, false));
    if (fresh) { putChore(c); undo.push(() => dropChore(c)); }
    undo.push(setPlan(at, c, true));
  }
  toast(`${c.name} is on ${place(at)}`, () => undo.reverse().forEach((f) => f()));
}
function areaOn(c, d) {   // later weeks show the areas that come after this one
  const t = today(); if (c.tag !== 'declutter' || !c.areas?.length || mode === 'week') return c.name;
  if (d <= t) return title(c, d);
  let n = Object.keys(days).filter((x) => x <= t && isDone(c, x)).length + (due(c, t) && !isDone(c, t) ? 1 : 0);
  for (let x = shift(t, 1); x < d; x = shift(x, 1)) if (planned(c, x)) n++;
  return 'Declutter: ' + c.areas[n % c.areas.length];
}
function tile(c, at) {
  const done = mode === 'dates' && isDone(c, at), fixed = done || !ready(), t = el('div', 'tile' + (done ? ' done' : '')), b = el('button', 'tname'), name = areaOn(c, at);
  b.append(el('b', '', name), el('small', '', done ? 'done' : [c.mins ? c.mins + ' min' : '', c.slot === 'any' ? '' : SLOT[c.slot]?.toLowerCase()].filter(Boolean).join(', ')));
  b.disabled = fixed; b.setAttribute('aria-label', `${name}, ${place(at)}${done ? ', done' : '. Move or change'}`); b.onclick = () => { if (!t.dragged) openPlace(c, at); t.dragged = false; };
  t.append(b);
  if (!fixed) { const g = el('span', 'hold'); g.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>'; t.append(g); t.onpointerdown = (e) => grab(e, t, c, at); }
  return t;
}
function renderCal() {
  if (dragging) return;
  const t = today(), week = mode === 'week'; first ||= monday(t);
  $('by-date').setAttribute('aria-pressed', !week); $('by-week').setAttribute('aria-pressed', week); $('span').hidden = week;
  $('c-help').textContent = week ? 'Every new week starts from this. Changes here apply from today on.' : 'Filled in from your usual week. Drag a chore to another day, or tap it to move or swap it. Changes here are for that day only.';
  $('range').textContent = `${nice(first, { month: 'short', day: 'numeric' })} to ${nice(shift(first, 6), { month: 'short', day: 'numeric' })}`;
  $('back').hidden = first === monday(t); $('next').disabled = first >= shift(monday(t), 7 * 26); $('prev').disabled = first <= shift(monday(t), -7 * 26);
  const n = chores.filter(everyday).length; $('daily').textContent = n ? `Your ${plural(n, 'everyday chore')} ${n === 1 ? 'is' : 'are'} on every day, so ${n === 1 ? 'it isn’t' : 'they aren’t'} listed here.` : '';
  $('grid').replaceChildren(...ORDER.map((x, i) => {
    const at = week ? x : shift(first, i), past = !week && at < t, list = chores.filter((c) => !everyday(c) && has(c, at)).sort((a, b) => Object.keys(SLOT).indexOf(a.slot) - Object.keys(SLOT).indexOf(b.slot) || a.at - b.at), mins = list.reduce((s, c) => s + (c.mins || 0), 0);
    const box = el('section', 'day' + (at === t ? ' now' : '') + (past ? ' past' : '')), h = el('h2'), items = el('div', 'items'); if (!past) box.dataset.at = at;
    h.append(el('span', '', week ? dayName(x) : nice(at, { weekday: 'short' }))); if (!week) h.append(el('b', '', nice(at, { month: 'short', day: 'numeric' }))); if (at === t) h.append(el('small', '', 'today')); if (mins) h.append(el('small', 'sum', mins + ' min'));
    items.append(...list.map((c) => tile(c, at))); box.append(h, items);
    if (!past) { const b = el('button', 'plus', 'Add'); b.disabled = !ready(); b.setAttribute('aria-label', 'Add a chore on ' + place(at)); b.onclick = () => openPick(at, null); box.append(b); } else if (!list.length) items.append(el('p', 'soft', 'Nothing ticked'));
    return box;
  }));
}
const flip = (m) => { mode = m; $('toast').hidden = true; render(); };
$('by-date').onclick = () => flip('dates'); $('by-week').onclick = () => flip('week');
$('prev').onclick = () => { first = shift(first, -7); render(); }; $('next').onclick = () => { first = shift(first, 7); render(); }; $('back').onclick = () => { first = monday(today()); render(); };
// Move one chore: a button for every day it can go to.
function openPlace(c, at, keep) {
  if (keep === false) { mode = 'dates'; first = monday(at); }
  spot = { c, at }; const week = mode === 'week', t = today(), start = week || first < t ? t : first;
  $('p-name').textContent = c.name; $('p-at').textContent = week ? `Every ${dayName(at)}` : dateName(at).replace(/^t/, 'T');
  const list = week ? ORDER : Array.from({ length: 14 }, (_, i) => shift(start, i));
  $('p-days').replaceChildren(...list.map((x) => { const b = el('button', '', week ? dayName(x) : ''); if (!week) b.append(el('span', '', nice(x, { weekday: 'short' })), el('b', '', +x.slice(8))); b.setAttribute('aria-label', week ? dayName(x) : nice(x, { weekday: 'long', month: 'long', day: 'numeric' })); b.disabled = same(x, at) || has(c, x); b.onclick = () => { $('place').close(); move(c, at, x); }; return b; }));
  $('p-days').className = week ? 'chips' : 'two'; $('p-off').textContent = week ? `Take it off ${dayName(at)}s` : 'Take it off this day'; box('place');
}
$('p-swap').onclick = () => { $('place').close(); openPick(spot.at, spot.c); };
$('p-off').onclick = () => { $('place').close(); takeOff(spot.c, spot.at); };
$('p-edit').onclick = () => { $('place').close(); openSheet(spot.c); };
$('p-close').onclick = () => $('place').close();
function openPick(at, out) {
  from = { at, out }; $('k-title').textContent = out ? `Instead of “${out.name}”` : 'Add a chore'; $('k-at').textContent = place(at).replace(/^./, (x) => x.toUpperCase()); $('k-name').value = '';
  const go = (c) => { $('pick').close(); putOn(c, at, out); }, names = new Set(chores.map((c) => c.name.toLowerCase()));
  const mine = chores.filter((c) => !everyday(c) && c !== out && !has(c, at)).sort((a, b) => a.at - b.at), chips = (x) => { const w = el('div', 'chips'); w.append(...x); return w; }, chip = (n, f) => { const b = el('button', '', n); b.type = 'button'; b.onclick = f; return b; };
  const ideas = Object.values(IDEAS).flat().filter(([n]) => !names.has(n.toLowerCase()));
  $('k-list').replaceChildren(...(mine.length ? [el('h3', '', 'Your chores'), chips(mine.map((c) => chip(c.name, () => go(c))))] : []), ...(ideas.length ? [el('h3', '', 'Easy to forget'), chips(ideas.map(([name, room, slot, , , mins]) => chip(name, () => go({ id: newId(), name, room, slot, days: [], gap: 0, mins, at: Date.now(), start: today() }))))] : []));
  box('pick');
}
$('k-close').onclick = () => $('pick').close();
$('k-form').onsubmit = (e) => {
  e.preventDefault(); const name = $('k-name').value.trim().slice(0, 70); if (!name) return;
  const c = chores.find((x) => x.name.toLowerCase() === name.toLowerCase()) || { id: newId(), name, room: 'whole', slot: 'any', days: [], gap: 0, mins: 0, at: Date.now(), start: today() };
  $('pick').close(); if (everyday(c) || has(c, from.at)) return toast(`${c.name} is already on that day`, () => {}); putOn(c, from.at, from.out);
};
// Drag a chore to another day: anywhere on it with a mouse, by the handle with a finger so the page still scrolls.
function grab(e, t, c, at) {
  if (e.button || (e.pointerType !== 'mouse' && !e.target.closest('.hold'))) return;
  const x0 = e.clientX, y0 = e.clientY + scrollY; let on = false, over = null, x = x0, y = e.clientY, raf = 0; t.dragged = false;
  const look = () => { t.style.transform = `translate(${x - x0}px,${y + scrollY - y0}px)`; const z = document.elementFromPoint(x, y)?.closest('[data-at]') || null; if (z !== over) { over?.classList.remove('over'); over = z; z?.classList.add('over'); } };
  const roll = () => { const v = y < 70 ? -9 : y > innerHeight - 70 ? 9 : 0; if (v) { scrollBy(0, v); look(); } raf = requestAnimationFrame(roll); };
  const mv = (ev) => { if (ev.pointerId !== e.pointerId) return; x = ev.clientX; y = ev.clientY; if (!on) { if (Math.hypot(x - x0, y + scrollY - y0) < 6) return; on = t.dragged = true; dragging = t; t.classList.add('up'); document.body.classList.add('dragging'); raf = requestAnimationFrame(roll); } look(); };
  const end = (ev) => {
    if (ev.type !== 'keydown' && ev.pointerId !== e.pointerId) return; if (ev.type === 'keydown' && ev.key !== 'Escape') return;
    removeEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel', 'keydown']) removeEventListener(k, end); cancelAnimationFrame(raf);
    if (!on) return; const z = ev.type === 'pointerup' ? over : null; over?.classList.remove('over'); dragging = null; document.body.classList.remove('dragging');
    const b = z && (mode === 'week' ? +z.dataset.at : z.dataset.at), now = chores.find((k) => k.id === c.id);
    if (z && now && !same(b, at) && has(now, b)) toast(`${c.name} is already on ${place(b)}`, () => {}); else if (z && now && !same(b, at)) move(now, at, b);
    render(); setTimeout(() => { t.dragged = false; });
  };
  addEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel', 'keydown']) addEventListener(k, end);
}

// ---- the link to Little Worlds: only whether each part of the housework was finished on a day
let told = '';
function tell() {
  if (!embed || !ready()) return;
  const to = today(), from = shift(to, -13), out = {};
  for (let d = from; d <= to; d = shift(d, 1)) { const ok = d === to ? sums(d) : info(d).ok || {}, x = {}; for (const k of ['kitchen', 'chores', 'declutter']) if (ok[k] === true) x[k] = true; for (let w = monday(d); w <= d; w = shift(w, 1)) if (chores.some((c) => c.tag === 'declutter' && isDone(c, w))) x.declutter = true; if (Object.keys(x).length) out[d] = x; }
  const msg = { app: 'home', v: 1, from, to, days: out }, key = JSON.stringify(msg);
  if (key !== told) { told = key; embed.emit(msg); }
}
function render() {
  $('note').textContent = fault || (ready() ? '' : slow ? (inset ? 'Your chores aren’t loading here yet. “Open the full app” works in the meantime.' : 'Still trying to reach your chores. Check your connection.') : 'Loading your chores');
  if (view === 'today') renderToday(); else if (view === 'calendar') renderCal(); else renderChores();
  tell();
}
// The back arrow: from any other page to today, and from today to Little Worlds.
function backTo(home) {
  const b = $('goback'); b.setAttribute('aria-label', home ? 'Back to Little Worlds' : 'Back to today');
  if (home) { b.href = '/'; } else { b.href = '#today'; b.removeAttribute('target'); }
}
function route() {
  view = ['calendar', 'chores'].find((v) => location.hash === '#' + v) || 'today'; for (const v of ['today', 'calendar', 'chores']) $(v).hidden = view !== v; backTo(view === 'today');
  document.querySelectorAll('nav a').forEach((a) => a.dataset.v === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0); render();
}
addEventListener('hashchange', route);
async function connect() {
  const late = setTimeout(() => { slow = true; render(); }, 10000), use = (n) => window.claude?.use ? window.claude.use(n) : Promise.resolve(null);
  use('embed').then((e) => { embed = e; inset = !!e?.input?.(); document.body.classList.toggle('inset', inset); if (inset) e.fit?.(true); render(); }, () => {});
  const [db, user] = await Promise.all([use('db'), use('user')]), id = await user?.id();
  if (!db || !id) { clearTimeout(late); fault = 'Your chores can’t load here. Open this page while signed in.'; return render(); }
  const lost = () => { clearTimeout(late); live = { chores: false, days: false }; fault = 'The connection to your chores was lost. Reopen this page to carry on.'; render(); };
  const got = (k, q) => { if (!q.metadata.fromCache) live[k] = true; if (ready()) { clearTimeout(late); slow = false; } render(); };
  for (const k of ['chores', 'days']) cols[k] = db.collection(`data/users/${id}/lists/${k}`);
  cols.chores.onSnapshot((q) => { chores = q.docs.map((x) => ({ days: [], gap: 0, at: 0, mins: 0, start: '2000-01-01', ...x.data(), id: x.id })).filter((c) => typeof c.name === 'string' && Array.isArray(c.days) && (!c.areas || Array.isArray(c.areas))); got('chores', q); }, lost);
  cols.days.onSnapshot((q) => { days = Object.fromEntries(q.docs.map((x) => [x.id, x.data()])); got('days', q); }, lost);
}
route(); connect().catch(() => { fault = 'Your chores can’t load right now. Reopen this page to try again.'; render(); });
let seen = ''; setInterval(() => { const k = today() + new Date().getHours(); if (k !== seen) { seen = k; if (!document.querySelector('dialog[open]')) render(); } }, 20000);
}

{
const $ = (id) => document.getElementById(id);
const AREAS = { plan: 'Planning', move: 'Movement', food: 'Food', focus: 'Work and growth', home: 'Home', make: 'Making and reading', people: 'People', ready: 'Self-care', rest: 'Rest' };
const MONTHS = [['January', 'Kite rooftops'], ['February', 'The train trip'], ['March', 'Park days'], ['April', 'Quiet garden'], ['May', 'Mango tree'], ['June', 'Shell beach'], ['July', 'Paper boats'], ['August', 'Star maps'], ['September', 'Patchwork'], ['October', 'Rangoli'], ['November', 'Lantern walk'], ['December', 'Snow village']];
// Linked apps. Each keeps its own data and tells this page only which kinds of thing were done on which day.
const APPS = {
  home: { name: 'Home', url: '/home/', kinds: ['kitchen', 'chores', 'declutter'] },
  move: { name: 'Move', url: '/move/', kinds: ['strength', 'stretch', 'cardio'] },
  firmware: { name: 'Firmware learning', url: '/firmware/', kinds: ['study'] },
  meals: { name: 'Meals', url: '/meals/', kinds: ['breakfast', 'lunch', 'dinner', 'snack', 'prep'] }
};
const LINKS = { kitchen: 'Home: the evening kitchen jobs', chores: 'Home: all the other chores', declutter: 'Home: this week’s declutter', strength: 'Move: a workout or gym visit', stretch: 'Move: the daily stretch', cardio: 'Move: a walk or other cardio', study: 'Firmware learning: a study session', breakfast: 'Meals: breakfast', lunch: 'Meals: lunch', dinner: 'Meals: dinner', snack: 'Meals: the snack', prep: 'Meals: cooking ahead' };
const appOf = (t) => Object.keys(APPS).find((k) => APPS[k].kinds.includes(t.link)) || '';
const ALL = [0, 1, 2, 3, 4, 5, 6], DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Offered only when the list is empty; nothing is saved until the person adds them.
const IDEAS = [
  ['Breakfast', 'food', ALL, '08:00'], ['Go to the gym', 'move', [1, 3, 5], ''], ['Learn something new', 'focus', ALL, ''],
  ['Plan my top three', 'plan', ALL, '07:30'], ['Multivitamin with breakfast', 'food', ALL, '08:00'],
  ['Clean the kitchen', 'home', ALL, '20:00'], ['Short clean, 15 to 30 minutes', 'home', ALL, ''],
  ['Declutter one area', 'home', [6], ''], ['Sew or make something', 'make', [0], ''],
  ['Lay out tomorrow’s outfit', 'ready', ALL, '21:00'], ['Read a chapter', 'rest', ALL, '21:30']
];
// Always offered for the day. Tapping one puts it on that day only; giving it weekdays in the edit form makes it repeat.
const SUGGEST = [
  { id: 's-breakfast', name: 'Breakfast', area: 'food' }, { id: 's-gym', name: 'Go to the gym', area: 'move', link: 'strength' },
  { id: 's-learn', name: 'Learn something new today', area: 'focus', link: 'study' }
];
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const nice = (s, o) => parse(s).toLocaleDateString('en-US', o);

let tasks = [], days = {}, goals = [], tasksLive = false, daysLive = false, goalsLive = false, col = null, dayCol = null, goalCol = null;
let shown = null;            // null follows the real today
let editing = null, fault = '', slow = false, toastTimer;
const queue = {};            // one write at a time per document

// What each saved task may hold, besides name, area, days, date, time, at, created and ended:
//   monthly  day of the month          pri    1 first, 2 normal, 3 if there's time     must  stays on a hard day
//   mins     how long it takes         small  the version that still counts on a hard day
//   goal     id in lists/goals         off    paused       link  what a linked app ticks off, a key of LINKS
//   steps    lines of what to do next, picked by mode: loop, stay (keep the last), stop (then finished), week (Monday first)
// A day document also holds moved ([{ k, n, m }]: kind, name and minutes of each thing logged in Move).
// A day document holds done, small, skip and extra ({taskId: true}), order ([taskId]), hard (true) and from ({taskId: true}, ticked by a linked app).
const info = (day) => days[day] || {};
const done = (t, day) => info(day).done?.[t.id] === true;
const doneDays = (t) => Object.keys(days).filter((d) => done(t, d)).sort();
const monthEnd = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
function scheduled(t, day) {
  if (t.date) {
    if (t.date === day) return true;
    return day === today() && t.date < day && !doneDays(t).some((d) => d < day);   // an unfinished one-off comes along
  }
  const d = parse(day);
  if (t.monthly ? d.getDate() !== Math.min(t.monthly, monthEnd(d)) : !t.days.includes(d.getDay())) return false;
  return !(t.mode === 'stop' && t.steps?.length && doneDays(t).filter((x) => x < day).length >= t.steps.length);
}
function due(t, day) {
  if (t.ended && day >= t.ended) return false;   // deleted goes away at once, even if it was ticked today
  if (done(t, day)) return true;
  if (day < t.created || t.off || info(day).skip?.[t.id]) return false;
  return info(day).extra?.[t.id] === true || scheduled(t, day);
}
function step(t, day) {
  const dish = appOf(t) === 'meals' && heard.meals?.names?.[day]?.[t.link];   // what the Meals app has planned
  if (typeof dish === 'string' && dish) return `${t.link[0].toUpperCase() + t.link.slice(1)}: ${dish.slice(0, 70)}`;
  if (!t.steps?.length) return '';
  if (t.mode === 'week') return t.steps[(parse(day).getDay() + 6) % 7] || '';
  const n = doneDays(t).filter((d) => d < day).length, k = t.steps.length;
  return t.steps[t.mode === 'loop' ? n % k : Math.min(n, k - 1)];
}

let drag = null;   // the task being dragged: { id, li, ids, y, grab }
// The day's list: the three that matter most, then the rest by time. A saved order for that day wins.
const rank = (t) => t.pri || 2;
const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99') || a.at - b.at;
function listFor(day) {
  const all = tasks.filter((t) => due(t, day)), { hard } = info(day), order = drag?.ids || info(day).order;
  let list;
  if (Array.isArray(order)) {
    const at = (t) => { const i = order.indexOf(t.id); return i < 0 ? 999 : i; };
    list = all.sort((a, b) => at(a) - at(b) || byTime(a, b));
  } else {
    const top = [...all].sort((a, b) => rank(a) - rank(b) || (b.mins || 0) - (a.mins || 0) || byTime(a, b)).slice(0, 3);
    list = [...top.sort(byTime), ...all.filter((t) => !top.includes(t)).sort(byTime)];
  }
  return hard ? list.filter((t, i) => i < 3 || t.must || done(t, day)) : list;
}

// A streak survives one or two misses. Three scheduled days missed in a row breaks it.
function streak(t) {
  if (t.date) return { n: 0, broken: false };
  const now = today();
  let n = 0, miss = 0;
  for (let i = 0, day = now; i < 800 && day >= t.created; i++, day = shift(day, -1)) {
    if (!due(t, day) || (info(day).hard && !done(t, day))) continue;   // skipped and hard days don't count against you
    if (done(t, day)) { n++; miss = 0; } else if (day !== now && ++miss === 3) break;
  }
  return { n, broken: miss === 3 && n === 0 && doneDays(t).length > 0 };
}
const brokenCount = () => tasks.filter((t) => !t.ended && !t.off && streak(t).broken).length;

// Sunrise and sunset, worked out from the date for Glenshaw (accurate to a minute or two).
const HOME = { lat: 40.53, lon: -79.97 };
function sun(at = new Date()) {
  const rad = Math.PI / 180, day0 = Date.UTC(2000, 0, 1, 12), len = 864e5;
  const n = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate(), 12) - day0) / len + HOME.lon / 360);
  const noon = n - HOME.lon / 360, M = (357.5291 + .98560028 * noon) % 360;
  const L = M + 1.9148 * Math.sin(M * rad) + .02 * Math.sin(2 * M * rad) + 282.9372;
  const mid = noon + .0053 * Math.sin(M * rad) - .0069 * Math.sin(2 * L * rad), tilt = Math.asin(Math.sin(L * rad) * .39779);
  const half = Math.acos((Math.sin(-.833 * rad) - Math.sin(HOME.lat * rad) * Math.sin(tilt)) / (Math.cos(HOME.lat * rad) * Math.cos(tilt))) / rad / 360;
  return { rise: day0 + (mid - half) * len, set: day0 + (mid + half) * len };
}
function skyNow() {
  const t = Date.now(), { rise, set } = sun(), glow = 40 * 6e4;
  return t < rise || t >= set ? 'night' : t < rise + glow || t >= set - glow ? 'dusk' : 'day';
}

// Weather: an hourly outlook (start, f = temperatures, c = one letter per hour) saved to weather/glenshaw a few times a day.
const SKIES = {
  clear: ['Clear', {}], partly: ['Partly cloudy', { some: 1 }], cloudy: ['Cloudy', { some: 1, many: 1, grey: .35, clear: .15 }],
  drizzle: ['Light rain', { many: 1, grey: .45, clear: 0, rain: .6 }], rain: ['Rain', { some: 1, many: 1, grey: .6, clear: 0, rain: 1 }],
  storm: ['Thunderstorm', { some: 1, many: 1, grey: .75, clear: 0, rain: 1, storm: 1 }], fog: ['Fog', { many: 1, grey: .4, clear: 0, fog: 1 }],
  flurries: ['Flurries', { some: 1, many: 1, grey: .25, clear: .2, snow: 1 }], snow: ['Snow', { some: 1, many: 1, grey: .4, clear: 0, snow: 1, snow2: 1 }]
};
let outlook = [];
function weatherNow() {
  const t = Date.now();
  let hit = null;
  for (const h of outlook) if (h.t <= t && t - h.t < 100 * 6e4 && (!hit || h.t > hit.t)) hit = h;
  return hit;
}
const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.6 4.3 4.3 0 0 0 7 18z"/>';
const ICON = { clear: '', partly: CLOUD, cloudy: CLOUD, fog: '<path d="M4 9h16M6 13h12M4 17h16"/>', drizzle: CLOUD + '<path d="M9 20.5v1M14 20.5v1"/>', rain: CLOUD + '<path d="M8 20.5l-1 2M12.500 20.5l-1 2M17 20.5l-1 2"/>', storm: CLOUD + '<path d="M13 13l-3 5h4l-2 4.500"/>', flurries: CLOUD + '<path d="M9 21.500h.01M14 21.500h.01"/>', snow: CLOUD + '<path d="M7.500 21h.01M12 22h.01M16.500 21h.01"/>' };
function chip() {
  const w = weatherNow(), night = skyNow() === 'night';
  const bare = night ? '<path d="M19 14.500A8 8 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>' : '<circle cx="12" cy="12" r="4.500"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>';
  document.querySelectorAll('.wx').forEach((p) => {
    p.hidden = !w || (look !== null && p.closest('#world') !== null);
    if (!w) return;
    const key = w.c + w.f + night;
    if (p.dataset.k === key) return;
    p.dataset.k = key;
    p.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[w.c] || bare}</svg><b></b><span></span>`;
    p.querySelector('b').textContent = Math.round(w.f) + '°F';
    p.querySelector('span').textContent = SKIES[w.c][0];
  });
}

// February is a 28-day train trip (trip/trip.js). Tomorrow brings the next stop when at least half of a day's tasks are done;
// otherwise the trip waits. The last day of the month is always the trip home.
const TRIPM = 1, isTrip = (day) => parse(day).getMonth() === TRIPM;
function stopOf(day) {
  if (shift(day, 1).endsWith('-01')) return 27;
  let k = 0;
  for (let d = day.slice(0, 8) + '01'; d < day; d = shift(d, 1)) { const l = listFor(d); if (l.length && l.filter((t) => done(t, d)).length * 2 >= l.length) k++; }
  return Math.min(26, k);
}
function worldState(day) {
  const list = listFor(day);
  const n = list.filter((t) => done(t, day)).length;
  const month = day.slice(0, 8);
  const kept = Object.keys(days).filter((d) => d.startsWith(month) && d < day && Object.values(days[d].done || {}).some((x) => x === true)).length;
  return { day, n, total: list.length, kept, ...(isTrip(day) ? { stop: stopOf(day) } : {}), broken: Math.min(4, brokenCount()), ...(day === today() ? { sky: skyNow(), wx: weatherNow()?.c } : { sky: 'day' }) };
}
// Months drawn in full detail; the others still have four simple steps.
const RICH = { 0: JANUARY, 1: '<image href="trip/tile.webp" width="1304" height="640" preserveAspectRatio="xMidYMid slice"/>', 2: MARCH, 11: DECEMBER };
const SNOW = 'w0 s0 r0 o0 w1 fight o1 w2 s1 r1 o2 w3 s2 r2 o3 w4 star'.split(' ');
const on = (name, count, n) => Object.fromEntries(Array.from({ length: count }, (_, j) => [name + j, j < n ? 1 : 0]));
const level = (n) => ({ l1: +(n > 0), l2: +(n > 1), l3: +(n > 2), l4: +(n > 3), train: n * 90 });
function vars(s) {
  const m = parse(s.day).getMonth(), all = s.total > 0 && s.n >= s.total, part = s.total ? s.n / s.total : 0;
  const v = on('b', 4, s.broken);
  for (let j = 0; j < 4; j++) v['d' + j] = j < s.broken ? 0 : -150;
  if (!RICH[m]) return { ...v, rain: 0, snow: 0, snow2: 0, storm: 0, fog: 0, ...SKIES[s.wx]?.[1], ...level(Math.max(all ? 4 : Math.min(3, Math.ceil(part * 3)), s.kept >= 14 ? 2 : s.kept >= 7 ? 1 : 0)) };
  const night = s.sky === 'night', dusk = s.sky === 'dusk';
  const finale = shift(s.day, 1).endsWith('-01') && s.total > 0 && (night || all), dark = night || finale;
  const fires = finale ? Math.min(7, Math.max(3, s.n + 1)) : 0;
  Object.assign(v, { some: 0, many: 0, grey: 0, rain: 0, snow: 0, snow2: 0, storm: 0, fog: 0, clear: 1 }, SKIES[s.wx]?.[1]);
  if (m === 11 && !v.rain) v.snow = 1;   // the snow village always has a few flakes
  Object.assign(v, { greyc: dark ? '#26334D' : '#A9B6C4', cloudc: dark ? '#4B5B79' : v.grey > .4 ? '#D3DBE3' : '#F1F5F8' });
  Object.assign(v, on('f', 7, fires), { dusk: +dusk, dark: +dark, lit: +(dark || dusk), shade: dark ? (m ? .42 : .72) : dusk ? (m ? .1 : .18) : 0 });
  for (let j = 0; j < 7; j++) v['g' + j] = j < fires ? 1 : .1;
  if (m === 0) Object.assign(v, on('k', 20, dark ? 0 : Math.max(1, Math.min(20, Math.min(12, s.kept) + s.n))), on('u', 5, finale ? Math.max(3, s.n) : night ? s.n : 0), { fin: +finale, rise: finale ? 0 : 160 });
  if (m === 2) {
    const party = s.day.endsWith('-03-30'), holi = s.day === '2027-03-22';   // Darshan's birthday, and Holi
    Object.assign(v, on('k', 12, s.n), on('c', 4, party || finale ? 4 : 1 + Math.floor(s.kept / 6)), { bday: +party, holi: +holi, play: +!(party || holi), calm: +!holi, all: +all });
    for (let j = 0; j < 12; j++) v['q' + j] = j < s.n ? 0 : -260;
  }
  if (m === 11) {
    const up = all ? SNOW.length : Math.max(3, Math.round(part * SNOW.length), Math.min(12, s.kept));
    SNOW.forEach((k, j) => { v[k] = +(j < up); });
  }
  return v;
}
const tripLine = (s) => { const D = TRIP.days[s.stop]; return `Stop ${s.stop + 1}: ${D.n}`; };
const setVars = (svg, v) => { for (const k in v) svg.style.setProperty('--' + k, v[k]); };
// On narrow screens the scene is wider than the view, so it drifts slowly from side to side.
function pan(svg) {
  const { width, height } = svg.getBoundingClientRect();
  if (!height) return;
  if (svg.dataset.m.startsWith('trip')) { svg.setAttribute('viewBox', '0 0 2000 1250'); return; }
  // tall screens get extra sky, so more of the scene fits across
  const w = RICH[svg.dataset.m] ? 1304 : 320, base = w === 320 ? 190 : 640, h = width / height < .8 ? Math.round(base * 1.32) : base;
  svg.setAttribute('viewBox', `0 ${base - h} ${w} ${h}`);
  const cut = Math.max(0, (w - h * width / height) / 2);
  svg.style.setProperty('--pan', Math.round(cut) + 'px');
}
const sized = new ResizeObserver((list) => list.forEach((e) => pan(e.target)));
function paint(svg, s) {
  const m = parse(s.day).getMonth(), v = vars(s);
  setVars(svg, v);
  const label = `${MONTHS[m][1]}: ${s.n} of ${s.total} done` + (s.broken ? `, ${s.broken} broken streak${s.broken > 1 ? 's' : ''}` : '');
  if (m === TRIPM && window.TRIP) {
    const D = TRIP.days[s.stop], key = 'trip' + s.stop;
    if (svg.dataset.m !== key) { svg.dataset.m = key; TRIP.draw(svg, s.stop); sized.observe(svg); pan(svg); svg.dataset.f = ''; }
    const f = s.total ? s.n / s.total : 0, now = [f, s.broken, s.sky].join();
    if (svg.dataset.f !== now) { svg.dataset.f = now; TRIP.update(svg, s.stop, f, s.broken, D.night ? 0 : { dusk: .16, night: .42 }[s.sky] || 0); }
    svg.classList.remove('arrived'); svg.dataset.wet = '';
    svg.setAttribute('aria-label', `${label}. ${D.n}`);
    return;
  }
  if (svg.dataset.m !== String(m)) {
    svg.dataset.m = m;
    svg.innerHTML = '<g class="pan">' + (RICH[m]?.replace('<!--wx-->', WXBACK) || WORLDS[m]) + (RICH[m] ? WXFRONT : `<g transform="scale(.2969)">${WXFRONT}</g>`) + '</g>';   // our own drawings, never saved data
    sized.observe(svg); pan(svg);
  }
  svg.classList.toggle('arrived', v.arr === 1);
  svg.dataset.wet = ['rain', 'snow', 'snow2', 'storm', 'fog', 'bday', 'holi'].filter((k) => v[k] > 0).join(' ');
  svg.setAttribute('aria-label', label);
}

// Previews from the Year page. They never touch the saved list.
const pic = (day, n, kept, sky = 'day', broken = 0, wx) => ({ day, n, total: 10, kept, broken, sky, wx });
const STEPS = {
  0: [['Day one', pic('2027-01-01', 1, 0)], ['Halfway through the month', pic('2027-01-15', 6, 12)], ['Two broken streaks', pic('2027-01-16', 4, 9, 'day', 2)], ['Night, with tukkals', pic('2027-01-20', 5, 14, 'night')], ['Last night of the month', pic('2027-01-31', 10, 28, 'night')]],
  1: [...TRIP.days.map((D, i) => [`Day ${i + 1}: ${D.n}`, { ...pic('2027-02-10', 10, i), stop: i }]), ['When two streaks break', { ...pic('2027-02-15', 4, 12, 'day', 2), stop: 0 }]],
  2: [['Day one', pic('2027-03-01', 1, 0)], ['Half of today done', pic('2027-03-12', 5, 9)], ['A rainy day', pic('2027-03-14', 6, 10, 'day', 0, 'rain')], ['Holi, March 22', pic('2027-03-22', 7, 19)], ['Two broken streaks', pic('2027-03-24', 4, 18, 'day', 2)], ['Darshan’s birthday, March 30', pic('2027-03-30', 10, 28)], ['Birthday evening', pic('2027-03-30', 10, 28, 'night')], ['Last night of the month', pic('2027-03-31', 10, 29, 'night')]],
  11: [['Day one', pic('2027-12-01', 1, 0)], ['Half of today done', pic('2027-12-12', 5, 6)], ['Everything done', pic('2027-12-20', 10, 15)], ['Two broken streaks', pic('2027-12-21', 7, 12, 'day', 2)], ['Evening', pic('2027-12-24', 10, 20, 'night')], ['Last night of the month', pic('2027-12-31', 10, 29, 'night')]]
};
const stepsOf = (m) => STEPS[m] || ['Nothing done yet', 'First tasks done', 'Halfway', 'Almost there', 'Everything done'].map((t, i) => [t, { ...pic(`2027-${String(m + 1).padStart(2, '0')}-10`, 0, 0), n: [0, 2, 5, 9, 10][i] }]);
let arrived = true, ride = 0;
// Shows a trip day with a few tasks done, then finishes it a moment later.
const roll = () => { clearTimeout(ride); arrived = look !== TRIPM || at > 27; if (!arrived) ride = setTimeout(() => { arrived = true; render(); }, 4000); };
let look = null, at = 0;      // month being previewed, and its step

const clock = (t) => { const [h, m] = t.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; };
const long = (m) => m < 60 ? m + ' min' : `${Math.floor(m / 60)} hr` + (m % 60 ? ` ${m % 60} min` : '');
const rows = new Map();
// On Today the finished tasks fold away under the list. One that was just ticked stays a moment, so the tick can be seen.
const justDone = new Set(); let showDone = false, sorting = false;
const tucked = (t, day) => done(t, day) && !justDone.has(t.id);
const shownList = (day) => { const l = listFor(day); return drag ? l : [...l.filter((t) => !tucked(t, day)), ...l.filter((t) => tucked(t, day))]; };
function row(t) {
  let li = rows.get(t.id);
  if (!li) {
    li = document.createElement('li');
    li.innerHTML = '<button class="tick"><span class="box"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4.500 4.500L19 7"/></svg></span><span><b></b><small></small></span><time></time></button><button class="grip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg></button><button class="edit"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>';
    li.firstChild.onclick = () => { const id = t.id, was = done(t, viewed()); toggle(id); if (!was) { justDone.add(id); render(); setTimeout(() => { justDone.delete(id); if (!drag) render(); }, 1400); } };
    li.lastChild.onclick = () => openMenu(t.id);
    li.children[1].onpointerdown = (e) => grab(e, t.id, li); li.children[1].onkeydown = (e) => nudge(e, t.id);
    rows.set(t.id, li);
  }
  return li;
}
function render() {
  const now = today(), day = shown ?? now, s = worldState(day);
  const live = tasksLive && daysLive;
  $('date').textContent = nice(day, { weekday: 'long', month: 'long', day: 'numeric' });
  $('count').textContent = !live && !tasks.length ? '' : s.total ? `${s.n} of ${s.total} done` + (day === now ? '' : day < now ? ', earlier day' : ', coming up') : 'Nothing planned';
  paint($('scene'), s);
  const home = !$('today').hidden, from = trail.at(-1) ?? 'today'; $('goback').hidden = home && day === now; $('goback').setAttribute('aria-label', home || from === 'today' ? 'Back to today’s list' : 'Back to ' + from[0].toUpperCase() + from.slice(1));
  $('stop').hidden = s.stop === undefined; if (s.stop !== undefined) $('stop').textContent = tripLine(s);
  const list = shownList(day), hard = info(day).hard === true, left = list.filter((t) => !done(t, day));
  const mins = left.reduce((a, t) => a + (hard && t.small ? 0 : t.mins || 0), 0);
  if (live && s.total && day >= now) $('count').textContent += !left.length ? '. That’s everything.' : hard ? '. Small versions count today.' : mins ? `, about ${long(mins)} left` : '';
  $('hard').hidden = !live || day < now || !s.total;
  $('hard').setAttribute('aria-pressed', hard);
  $('hard').textContent = hard ? 'Back to the full list' : 'Hard day? Shrink the list';
  const ul = $('tasks'), want = [];
  list.forEach((t) => {
    const li = row(t), k = streak(t), ok = done(t, day), area = Object.hasOwn(AREAS, t.area) ? t.area : 'plan', tick = li.firstChild, sm = li.querySelector('small');
    li.classList.toggle('tucked', tucked(t, day));
    tick.setAttribute('aria-pressed', ok);
    tick.disabled = !live || day > now;
    const next = step(t, day), tiny = t.small && (hard || info(day).small?.[t.id]);
    li.querySelector('b').textContent = tiny ? t.small : next || t.name;
    const lost = k.broken && day === now;
    sm.textContent = lost ? 'Streak broken. Do it today to win it back.' : t.date && t.date < day && !ok ? 'From ' + nice(t.date, { weekday: 'long' }) : '';
    tick.setAttribute('aria-label', [li.querySelector('b').textContent, tiny || next ? t.name : AREAS[area], t.time ? clock(t.time) : '', tiny ? 'small version' : t.mins ? long(t.mins) : '', k.n > 1 ? k.n + ' in a row' : '', sm.textContent].filter(Boolean).join(', '));
    sm.className = lost ? 'warn' : '';
    li.querySelector('time').textContent = t.time ? clock(t.time) : '';
    li.children[1].setAttribute('aria-label', `Move ${t.name}. Drag, or press the up and down arrows.`); li.children[1].hidden = !live || day < now || list.length < 2;
    li.lastChild.setAttribute('aria-label', 'Change ' + t.name);
    li.lastChild.disabled = !live;
    want.push(li);
  });
  want.forEach((el, i) => { if (ul.children[i] !== el) ul.insertBefore(el, ul.children[i] || null); });
  while (ul.children.length > want.length) ul.lastChild.remove();
  const offer = live && day >= now ? SUGGEST.filter((x) => { const t = tasks.find((y) => y.id === x.id); return !list.some((y) => y.name.toLowerCase() === x.name.toLowerCase()) && !(t && !t.ended && due(t, day)); }) : [];
  const gone = list.filter((t) => tucked(t, day)).length;
  $('past').hidden = !gone; $('past').setAttribute('aria-expanded', showDone); $('past').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>${showDone ? 'Hide' : gone} done`;
  ul.classList.toggle('all', showDone); ul.classList.toggle('sorting', sorting); $('sorted').hidden = !sorting; $('plus').hidden = sorting; $('plus').disabled = !live;
  $('suggest').hidden = !offer.length;
  $('chips').replaceChildren(...offer.map((x) => { const b = Object.assign(document.createElement('button'), { textContent: x.name }); b.setAttribute('aria-label', 'Add ' + x.name); b.onclick = () => suggest(x); return b; }));
  const empty = live && !tasks.some((t) => !t.ended);
  $('starter').hidden = !empty || !!window.LW_FRESH;   // on your own server a new person starts with an empty list
  // what the dashboard knows about this day, in one line that opens it
  const cups = num(info(day).water), cal = Math.round(sumOf(day, 'k')), want2 = eatAim();
  $('logged').hidden = !live || day !== now || !(cups || cal); $('logged').textContent = [cups ? `${cups} of ${num(prefs.w) || 8} glasses` : '', cal ? `${cal.toLocaleString('en-US')}${want2 ? ' of ' + want2.toLocaleString('en-US') : ''} calories` : ''].filter(Boolean).join(', ');
  $('add').disabled = $('q').disabled = $('qadd').disabled = !live;
  $('note').textContent = fault || (!live ? (slow ? 'Still trying to reach your saved list. Check your connection.' : 'Loading your list') : '');
  if (!$('plan').hidden) renderPlan();
  if (!$('dashboard').hidden) renderDash();
  if (live) mount().catch(() => {});
  chip();
  // full-screen world: shows progress, never task names
  const w = worldState(now), d = new Date();
  $('clock').hidden = look !== null;
  $('look').hidden = look === null;
  if (look === null) {
    paint($('big'), w);
    $('time').textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ [AP]M/, '');
    $('wdate').textContent = nice(now, { weekday: 'long', month: 'long', day: 'numeric' });
    $('wcount').textContent = w.total ? `${w.n} of ${w.total} done today` : 'A quiet day';
    $('wstop').textContent = w.stop === undefined ? '' : tripLine(w);
  } else {
    const steps = stepsOf(look), trip = look === TRIPM;
    paint($('big'), trip && !arrived ? { ...steps[at][1], n: 2 } : steps[at][1]);
    $('jump').hidden = !trip; if (trip) { if (!$('jump').options.length) steps.forEach(([t], i) => $('jump').append(new Option(t, i))); $('jump').value = at; }
    $('step').textContent = trip ? 'Next day' : 'Next step';
    $('lookname').textContent = `${MONTHS[look][0]}: ${MONTHS[look][1]}`;
    $('lookstep').textContent = trip && at < 28 ? (arrived ? TRIP.days[at].z : TRIP.days[at].a) : steps[at][0];
  }
  document.querySelectorAll('.month').forEach((b, m) => {
    b.classList.toggle('now', m === d.getMonth());
    const pre = d.getFullYear() + '-' + String(m + 1).padStart(2, '0');
    let c = 0;
    for (const k in days) if (k.startsWith(pre)) c += Object.values(days[k].done || {}).filter((x) => x === true).length;
    b.querySelector('.c').textContent = c ? `${c} done` : '';
  });
}

function save(key, job) {
  const p = (queue[key] || Promise.resolve()).then(job).then(() => { fault = ''; }, (e) => {
    fault = e?.code === 'quota_exceeded' ? 'There is no room to save more.' : 'That change was not saved. Please try again.';
  }).then(render);
  queue[key] = p;
  return p;
}
// Saves part of one day, and shows it straight away.
function patchDay(day, part) {
  const had = day in days, old = info(day), next = { ...old };
  for (const k in part) next[k] = part[k] && typeof part[k] === 'object' && !Array.isArray(part[k]) ? { ...old[k], ...part[k] } : part[k];
  days[day] = next;
  render();
  save(day, () => had ? dayCol.doc(day).update(part) : dayCol.doc(day).set({ done: {}, ...part }));
}
const viewed = () => shown ?? today();
// A linked app reports the last two weeks. Each finished thing ticks its task once, so unticking by hand still sticks.
const heard = {};
function hear(app, m) {
  const day = /^\d{4}-\d\d-\d\d$/;
  if (m?.app !== app || m.v !== 1 || !day.test(m.from) || !day.test(m.to) || !m.days || typeof m.days !== 'object') return;
  heard[app] = m; follow(); render();
}
function follow() {
  if (!tasksLive || !daysLive) return;
  for (const app in heard) {
    const m = heard[app], mine = tasks.filter((t) => appOf(t) === app);
    for (let d = m.from, i = 0; (mine.length || SHOWN.includes(app)) && d <= m.to && d <= today() && i < 31; d = shift(d, 1), i++) {
      const did = Object.hasOwn(m.days, d) ? m.days[d] : {}, part = { done: {}, from: {} };
      for (const t of mine) {
        const yes = did?.[t.link] === true, was = info(d).from?.[t.id] === true;
        if (yes && !was && (due(t, d) || done(t, d))) { part.from[t.id] = true; if (!done(t, d)) part.done[t.id] = true; }
        if (!yes && was) { part.from[t.id] = false; if (done(t, d)) part.done[t.id] = false; }   // it was undone in the linked app
      }
      // Meals eaten there go into the food log once each, and come out again if they are unticked.
      if (app === 'meals') {
        const put = Object.hasOwn(m.food || {}, d) ? m.food[d] : {}; let food = meals(d), log = {};
        for (const k of APPS.meals.kinds) {
          const x = put?.[k], was = info(d).ate?.[k] === true;
          if (x && typeof x.n === 'string' && !was) { log[k] = true; food = [...food, { n: x.n.slice(0, 80), q: 1, k: num(x.k), p: num(x.p), c: num(x.c), f: num(x.f), m: k }]; }
          if (!x && was) { log[k] = false; food = food.filter((y) => y.m !== k); }
        }
        if (Object.keys(log).length) Object.assign(part, { food, ate: log });
      }
      const cal = app === 'move' ? Math.min(9999, Math.round(num(m.cal?.[d]))) : 0; if (app === 'move' && cal !== num(info(d).moveCal)) part.moveCal = cal;   // active calories
      // Everything logged in Move shows on the dashboard, planned or not.
      if (app === 'move' && m.did && typeof m.did === 'object') {
        const list = (Array.isArray(m.did[d]) ? m.did[d] : []).filter((x) => x && typeof x.n === 'string').slice(0, 12).map((x) => ({ k: String(x.k).slice(0, 12), n: x.n.slice(0, 60), m: Math.min(999, Math.max(0, Math.round(num(x.m)))) })), sig = (l) => l.map((x) => `${x.k}|${x.n}|${x.m}`).join('\n');
        if (sig(list) !== sig(moved(d))) part.moved = list;
      }
      if (Object.keys(part.from).length || part.ate || 'moveCal' in part || part.moved) patchDay(d, part);
    }
  }
}
const SHOWN = ['move', 'meals'];   // what is logged in these shows on the dashboard even when no task is linked to them
const moved = (d) => Array.isArray(info(d).moved) ? info(d).moved : [];
const mounted = {};
function openApp(sec) {
  for (const x of $('linked').children) { const on = x === sec; x.inert = !on; x.classList.toggle('open', on); x.btn.setAttribute('aria-expanded', on); }
  sec?.querySelector('h2').focus({ preventScroll: true });
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { const x = document.querySelector('.linked.open'); if (x) { openApp(null); x.btn.focus(); } } });
async function mount() {
  // Also on the dashboard, where the Today page is parked out of sight, so work finished in another app ticks its card there too.
  if ($('today').hidden && $('dashboard').hidden) return;
  for (const app in APPS) {
    if (mounted[app]) continue;
    mounted[app] = true;
    // The app starts straight away behind the page, so its finished work still ticks tasks here; the button only shows it.
    const sec = document.createElement('section'), at = Object.keys(APPS).indexOf(app), btn = mk('button'); sec.className = 'linked'; sec.inert = true;
    sec.innerHTML = '<div class="gh"><button class="back" aria-label="Back to today’s list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h2 tabindex="-1"></h2><a class="applink">Full app</a></div><div class="applet"><p class="soft"></p></div>';
    sec.querySelector('h2').textContent = APPS[app].name; sec.querySelector('a').href = APPS[app].url; sec.querySelector('p').textContent = `This part lives in the ${APPS[app].name} app.`;
    btn.innerHTML = ico(GLYPH[{ home: 'home', move: 'move', meals: 'food' }[app] || 'focus']); btn.append(APPS[app].name.split(' ')[0]); btn.style.order = at; btn.setAttribute('aria-expanded', false);
    btn.onclick = () => openApp(sec.inert ? sec : null); sec.querySelector('.back').onclick = () => { openApp(null); btn.focus(); }; sec.btn = btn; $('dock').append(btn);
    const box = sec.querySelector(".applet"); box.title = APPS[app].name; $('linked').append(sec);
    const embed = window.claude?.use ? await window.claude.use('embed') : null;
    const view = await embed?.render?.(box, { server: 'Artifacts', tool: 'render_artifact', input: { slug: APPS[app].url, input: { view: 'card' } } });
    view?.onMessage((m) => hear(app, m));
  }
}
function toggle(id, day = viewed()) {
  const t = tasks.find((x) => x.id === id);
  if (!t || !daysLive || day > today()) return;
  const v = !done(t, day);
  patchDay(day, { done: { [id]: v }, ...(t.small ? { small: { [id]: v && info(day).hard === true } } : {}) });
}
$('hard').onclick = () => patchDay(viewed(), { hard: !info(viewed()).hard });

// What you can do with one task today, without changing the plan
let menuFor = null, menuDay = '';
function openMenu(id, day = viewed()) {
  const t = tasks.find((x) => x.id === id);
  if (!t) return;
  menuFor = id; menuDay = day;
  const list = shownList(day), i = list.findIndex((x) => x.id === id), ok = done(t, day); $('m-sort').hidden = $('today').hidden || list.length < 2 || day < today();
  $('menuname').textContent = step(t, day) || t.name;
  $('m-small').hidden = !t.small || ok || day > today();
  $('m-small').textContent = 'Do the small version: ' + (t.small || '');
  $('m-top').hidden = i < 1; $('m-up').hidden = i < 1; $('m-down').hidden = i < 0 || i === list.length - 1;
  $('m-later').hidden = ok || (!t.date && due(t, shift(day, 1)));   // already on tomorrow's list
  const app = APPS[appOf(t)]; $('m-open').hidden = !app; if (app) { $('m-open').href = app.url; $('m-open').textContent = `Open the ${app.name} app`; }
  $('m-skip').hidden = ok || !!t.date;
  $('m-skip').textContent = day === today() ? 'Remove from today only' : `Remove from ${nice(day, { weekday: 'long' })} only`;
  $('m-del').textContent = t.date ? 'Delete the task' : 'Delete it from every day';
  $('m-later').textContent = day === today() ? 'Move to tomorrow' : 'Move to the next day';
  $('menu').showModal();
}
const act = (id, job) => { $(id).onclick = () => { $('menu').close(); const t = tasks.find((x) => x.id === menuFor); if (t) job(t, menuDay); }; };
function place(t, day, to) {
  const order = shownList(day).map((x) => x.id), from = order.indexOf(t.id);
  order.splice(from, 1); order.splice(Math.max(0, to(from)), 0, t.id);
  patchDay(day, { order });
}
// Dragging a task by its handle.
function grab(e, id, li) {
  if (e.button || drag) return;
  e.preventDefault();
  drag = { id, li, ids: shownList(viewed()).map((x) => x.id), y: e.clientY, grab: e.clientY - li.getBoundingClientRect().top, was: '', day: viewed() };
  drag.was = drag.ids.join(); li.classList.add('held'); document.body.classList.add('dragging');
  addEventListener('pointermove', pull); addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  render(); requestAnimationFrame(carry);
}
const pull = (e) => { if (drag) { drag.y = e.clientY; } };
function carry() {
  if (!drag) return;
  const box = document.querySelector('.list'), edge = 70, by = drag.y < edge ? -9 : drag.y > innerHeight - edge ? 9 : 0;
  if (by) { box.scrollTop += by; scrollBy(0, by); }
  settle(); requestAnimationFrame(carry);
}
function settle() {
  const { li, ids, id } = drag; li.style.transform = '';
  const mid = drag.y - drag.grab + li.offsetHeight / 2, others = ids.filter((x) => x !== id);
  let to = 0;
  for (const x of others) { const b = rows.get(x)?.getBoundingClientRect(); if (b && b.height && mid > b.top + b.height / 2) to++; }
  if (ids.indexOf(id) !== to) { others.splice(to, 0, id); drag.ids = others; render(); }
  li.style.transform = `translateY(${drag.y - drag.grab - li.getBoundingClientRect().top}px)`;
}
function drop(e) {
  if (!drag) return;
  if (e.type === 'pointerup') { drag.y = e.clientY; settle(); }
  const { li, ids, id, was, day } = drag;
  removeEventListener('pointermove', pull); removeEventListener('pointerup', drop); removeEventListener('pointercancel', drop);
  li.style.transform = ''; li.classList.remove('held'); document.body.classList.remove('dragging'); drag = null;
  if (e.type === 'pointerup' && ids.join() !== was) { patchDay(day, { order: ids }); } else render();
}
function nudge(e, id) {
  const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, t = tasks.find((x) => x.id === id), list = shownList(viewed()), i = list.findIndex((x) => x.id === id);
  if (!by || !t || i + by < 0 || i + by >= list.length) return;
  e.preventDefault();
  place(t, viewed(), () => i + by); rows.get(id)?.children[1].focus();
}
function suggest(x) {
  const day = viewed(), old = tasks.find((t) => t.id === x.id), order = listFor(day).map((t) => t.id);
  if (!old || old.ended || old.off) {
    const t = { days: [], date: '', time: '', pri: 1, at: Date.now(), created: day, ...old, ...(old ? {} : x) }; delete t.ended; delete t.off;
    if (t.created > day) t.created = day;
    tasks = tasks.filter((y) => y.id !== t.id).concat(t); put(t);
  }
  patchDay(day, { extra: { [x.id]: true }, skip: { [x.id]: false }, order: [x.id, ...order.filter((id) => id !== x.id)] });
  undo(`Added “${x.name}”`, () => patchDay(day, { extra: { [x.id]: false }, order }));
}
act('m-small', (t, day) => patchDay(day, { done: { [t.id]: true }, small: { [t.id]: true } }));
act('m-sort', () => { sorting = true; render(); }); $('sorted').onclick = () => { sorting = false; render(); };
$('plus').onclick = () => { const o = $('adder').hidden; $('adder').hidden = !o; $('plus').setAttribute('aria-expanded', o); if (o) $('q').focus(); };
$('past').onclick = () => { showDone = !showDone; render(); };
act('m-top', (t, day) => place(t, day, () => 0));
act('m-up', (t, day) => place(t, day, (i) => i - 1));
act('m-down', (t, day) => place(t, day, (i) => i + 1));
act('m-later', (t, day) => {
  const next = shift(day, 1);
  if (t.date) { const old = t; swap({ ...t, date: next }); return undo(`Moved to ${nice(next, { weekday: 'long' })}`, () => swap(old)); }
  patchDay(day, { skip: { [t.id]: true } }); patchDay(next, { extra: { [t.id]: true } });
  undo(`Moved to ${nice(next, { weekday: 'long' })}`, () => { patchDay(day, { skip: { [t.id]: false } }); patchDay(next, { extra: { [t.id]: false } }); });
});
act('m-skip', (t, day) => { patchDay(day, { skip: { [t.id]: true } }); undo(`Removed for ${day === today() ? 'today' : nice(day, { weekday: 'long' })}. Your streak is safe.`, () => patchDay(day, { skip: { [t.id]: false } })); });
act('m-edit', (t) => openSheet(t)); act('m-del', (t) => endTask(t));
$('m-close').onclick = () => $('menu').close();
const swap = (t) => { tasks = tasks.map((x) => (x.id === t.id ? t : x)); render(); put(t); };
function undo(text, back) {
  $('toast').hidden = false; $('toast').firstChild.textContent = text;
  $('undo').onclick = () => { $('toast').hidden = true; back(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000);
}
const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const body = ({ id, ...t }) => t;
const put = (t) => save(t.id, () => col.doc(t.id).set(body(t)));

// Quick add: "call the dentist friday 3pm", "water plants every sunday", "pay rent jan 5"
const DAYNAMES = ['sun(?:day)?', 'mon(?:day)?', 'tue(?:s|sday)?', 'wed(?:nesday)?', 'thu(?:rs|rsday)?', 'fri(?:day)?', 'sat(?:urday)?'];
const HINTS = [['people', /\b(call|text|email|visit|birthday|date night|mom|dad|friend)/i], ['food', /\b(cook|dinner|lunch|breakfast|grocer|meal|vitamin)/i], ['home', /\b(clean|laundry|dishes|tidy|declutter|vacuum|mop|trash|fix|bill|rent)/i], ['move', /\b(walk|run|gym|workout|yoga|stretch)/i], ['focus', /\b(study|work|project|resume|apply|meeting|interview)/i], ['make', /\b(sew|draw|paint|pottery|craft)/i], ['rest', /\b(sleep|read|nap|rest)/i], ['ready', /\b(hair|skin|outfit|doctor|dentist)/i]];
function understand(text) {
  let s = ' ' + text.trim() + ' ', m;
  const now = today(), t = { name: '', area: HINTS.find(([, re]) => re.test(text))?.[0] || 'plan', days: ALL, date: now, time: '' };
  const take = (re) => { m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };
  if (take(/\s(?:at )?(\d{1,2})(?::(\d\d))? ?(am|pm)(?=\s)/i) && +m[1] >= 1 && +m[1] <= 12) t.time = String(+m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0)).padStart(2, '0') + ':' + (m[2] || '00');
  else if (take(/\sat ([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i)) t.time = m[1].padStart(2, '0') + ':' + m[2];
  const dn = DAYNAMES.map((x, i) => [new RegExp('\\s(?:on |next )?' + x + '(?=\\s)', 'i'), new RegExp('\\severy ' + x + '(?=\\s)', 'i'), i]);
  if (take(/\s(every ?day|daily)(?=\s)/i)) t.date = '';
  else if (take(/\severy weekday(?=\s)/i)) { t.date = ''; t.days = [1, 2, 3, 4, 5]; }
  else if (dn.some(([, every, i]) => take(every) && (t.days = [i]))) t.date = '';
  else if (take(/\s(today|tonight)(?=\s)/i)) { /* already today */ }
  else if (take(/\stomorrow(?=\s)/i)) t.date = shift(now, 1);
  else if (take(/\sin (\d{1,3}) days?(?=\s)/i)) t.date = shift(now, +m[1]);
  else if (take(/\s(?:on |by )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?(?=\s)/i)) {
    const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) / 3, y = parse(now).getFullYear();
    t.date = iso(new Date(y, month, +m[2])); if (t.date < now) t.date = iso(new Date(y + 1, month, +m[2]));
  } else if (dn.some(([on, , i]) => take(on) && (t.date = shift(now, (i - parse(now).getDay() + 7) % 7 || 7)))) { /* set */ }
  t.name = s.replace(/\s+/g, ' ').trim().slice(0, 80) || text.trim().slice(0, 80);
  t.name = t.name[0].toUpperCase() + t.name.slice(1);
  return t;
}
function quickAdd(box) {
  const text = box.value.trim();
  if (!text || !tasksLive) return;
  const t = { id: newId(), at: Date.now(), created: today(), ...understand(text) };
  tasks = tasks.concat(t); box.value = ''; render(); put(t);
  undo(`Added “${t.name}” for ${t.date ? (t.date === today() ? 'today' : nice(t.date, { weekday: 'long', month: 'short', day: 'numeric' })) : when(t.days).replace(/^E/, 'e')}${t.time ? ' at ' + clock(t.time) : ''}`, () => { tasks = tasks.filter((x) => x.id !== t.id); render(); save(t.id, () => col.doc(t.id).delete()); });
}
$('quick').onsubmit = (e) => { e.preventDefault(); quickAdd($('q')); };

// add and edit
$('areas').innerHTML = Object.keys(AREAS).map((k) => `<label><input type="radio" name="area" value="${k}" id="a-${k}"><span><svg viewBox="0 0 40 40" aria-hidden="true">${PATCHES[k]}</svg>${AREAS[k]}</span></label>`).join('');
$('f-link').append(new Option('None', ''), ...Object.keys(LINKS).map((k) => new Option(LINKS[k], k)));
$('days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" value="${d}" id="day-${d}" aria-label="${DAY[d]}"><span aria-hidden="true">${DAY[d].slice(0, 2)}</span></label>`).join('');
const kindChange = () => { const once = $('f-once').checked, mon = $('f-month').checked; $('oncebox').hidden = !once; $('monthbox').hidden = !mon; $('days').hidden = once || mon; };
function fill(f) {
  $('f-name').value = f.name; $('a-' + (Object.hasOwn(AREAS, f.area) ? f.area : 'plan')).checked = true;
  $(f.date ? 'f-once' : f.monthly ? 'f-month' : 'f-repeat').checked = true; $('f-date').value = f.date || shown || today();
  $('f-monthly').value = f.monthly || 1;
  ALL.forEach((d) => { $('day-' + d).checked = f.days.includes(d); });
  $('f-time').value = f.time || ''; $('err').textContent = '';
  $('p-' + (f.pri || 2)).checked = true; $('f-must').checked = f.must === true;
  $('f-mins').value = f.mins || ''; $('f-small').value = f.small || '';
  $('f-goal').replaceChildren(new Option('No goal', ''), ...goals.map((g) => new Option(g.name, g.id))); $('f-goal').value = f.goal || '';
  if ($('f-goal').selectedIndex < 0) $('f-goal').value = '';
  $('goalbox').hidden = !goals.length;
  $('f-link').value = Object.hasOwn(LINKS, f.link || '') ? f.link : '';
  $('f-steps').value = (f.steps || []).join('\n'); $('f-mode').value = f.mode || 'loop';
  kindChange();
}
function read() {
  const once = $('f-once').checked, mon = $('f-month').checked, mins = Math.round(+$('f-mins').value), steps = $('f-steps').value.split('\n').map((x) => x.trim().slice(0, 160)).filter(Boolean).slice(0, 60);
  return { name: $('f-name').value.trim(), area: document.querySelector('[name=area]:checked').value, days: ALL.filter((d) => $('day-' + d).checked), date: once ? $('f-date').value : '', time: $('f-time').value,
    monthly: mon ? Math.min(31, Math.max(1, Math.round(+$('f-monthly').value) || 1)) : 0, pri: +document.querySelector('[name=pri]:checked').value, must: $('f-must').checked, mins: mins > 0 ? Math.min(mins, 600) : 0, small: $('f-small').value.trim(), goal: $('f-goal').value, steps, mode: steps.length ? $('f-mode').value : '', link: $('f-link').value };
}
function openSheet(t, draft, g) {
  editing = t ? t.id : null;
  $('sheettitle').textContent = t ? 'Edit task' : g ? `Add a task to “${g.name}”` : 'Add a task';
  $('del').hidden = !t;
  fill(draft || t || { name: '', area: 'plan', days: ALL, date: '', time: '' });
  const now = t?.steps?.length && step(t, today()); $('f-hint').textContent = now ? `This task changes each time. Today it shows “${now}”. Edit those lines under “What to do each time” below.` : '';
  if (g) $('f-goal').value = g.id;
  $('more').open = !!now;
  $('sheet').showModal();
}
$('f-once').onchange = $('f-month').onchange = $('f-repeat').onchange = kindChange;
$('add').onclick = () => openSheet(null);
$('cancel').onclick = () => $('sheet').close();
$('form').onsubmit = (e) => {
  e.preventDefault();
  const f = read(), once = $('f-once').checked;
  if (!f.name) return void ($('err').textContent = 'Give the task a name.');
  if (once && !f.date) return void ($('err').textContent = 'Pick a day.');
  if (!once && !f.monthly && !f.days.length) return void ($('err').textContent = 'Pick at least one day.');
  const old = tasks.find((x) => x.id === editing);
  const base = old || { id: newId(), at: Date.now(), created: today() };
  const t = { ...base, ...f };
  if (f.date && f.date < t.created) t.created = f.date;
  tasks = tasks.filter((x) => x.id !== t.id).concat(t);
  $('sheet').close(); render(); put(t);
};
$('del').onclick = () => { const old = tasks.find((x) => x.id === editing); $('sheet').close(); if (old) endTask(old); };
function endTask(old) {
  // Ends today, so earlier days keep their history.
  const gone = { ...old, ended: today() };
  if (timer?.id === old.id) keepTimer(null);
  tasks = tasks.map((x) => (x.id === old.id ? gone : x));
  render(); put(gone);
  undo(`Deleted “${old.name}”`, () => swap(old));
}
const when = (d) => !d.length ? 'On the days you add it' : d.length === 7 ? 'Every day' : d.length === 5 && !d.includes(0) && !d.includes(6) ? 'Weekdays' : d.length === 1 ? 'Every ' + nice(shift('2026-12-27', d[0]), { weekday: 'long' }) : d.map((x) => DAY[x]).join(', ');
// The plan: every system under the goal it serves
const often = (t) => t.date ? nice(t.date, { month: 'long', day: 'numeric' }) : t.monthly ? `Monthly, on day ${t.monthly}` : when([1, 2, 3, 4, 5, 6, 0].filter((d) => t.days.includes(d)));
function renderPlan() {
  const now = today(), live = tasks.filter((t) => !t.ended && !(t.date && doneDays(t).length));
  const week = live.filter((t) => !t.off && !t.date && !t.monthly).reduce((a, t) => a + (t.mins || 0) * t.days.length, 0);
  $('load').textContent = !tasksLive || !goalsLive ? 'Loading your plan' : week ? `Once everything has started, this takes about ${Math.round(week / 30) / 2} hours a week. Pause anything that’s too much.` : goals.length ? 'Add tasks under each goal. They show up on Today and the dashboard on their days.' : 'Goals keep your tasks together. Add one, then add the tasks that get you there.';
  $('addgoal').disabled = !goalsLive;
  const known = new Set(goals.map((g) => g.id)), sets = [...goals, { id: '', name: 'Everything else', aim: '' }];
  const box = $('goals');
  const parts = sets.map((g) => {
    const mine = live.filter((t) => (known.has(t.goal) ? t.goal : '') === g.id).sort((a, b) => (a.date ? 1 : 0) - (b.date ? 1 : 0) || a.date.localeCompare(b.date) || a.created.localeCompare(b.created) || byTime(a, b));
    if (!g.id && !mine.length) return null;
    const sec = document.createElement('section');
    sec.innerHTML = '<div class="gh"><h2></h2><button class="quiet">Edit</button></div><p class="soft"></p><ul></ul><div class="gadd"><button class="line">Add a task</button><button class="quiet">Choose from my tasks</button></div>';
    sec.querySelector('h2').textContent = g.name;
    let hit = 0, all = 0;
    for (let i = 1; i <= 7; i++) { const d = shift(now, -i); for (const t of mine) if (due(t, d)) { all++; if (done(t, d)) hit++; } }
    sec.querySelector('p').textContent = [g.aim, all ? `${hit} of ${all} done in the last 7 days.` : ''].filter(Boolean).join(' ');
    for (const k in APPS) if (mine.some((t) => appOf(t) === k)) { const a = Object.assign(document.createElement('a'), { href: APPS[k].url, target: '_blank', rel: 'noopener', textContent: `Open the ${APPS[k].name} app`, className: 'applink' }); sec.querySelector('p').after(a); }
    const eb = sec.querySelector('.gh button');
    if (g.id) { eb.onclick = () => openGoal(g); eb.setAttribute('aria-label', 'Edit goal: ' + g.name); } else eb.remove();
    const [one, many] = sec.querySelectorAll('.gadd button');
    one.disabled = !tasksLive; one.onclick = () => openSheet(null, null, g.id ? g : null); one.setAttribute('aria-label', g.id ? `Add a task to ${g.name}` : 'Add a task without a goal');
    if (g.id && live.some((t) => t.goal !== g.id)) { many.onclick = () => openPick(g); many.setAttribute('aria-label', `Choose from my tasks for ${g.name}`); } else many.remove();
    sec.querySelector('ul').hidden = !mine.length;
    for (const t of mine) {
      const li = document.createElement('li');
      li.innerHTML = '<button class="sys"><b></b><small></small></button><button class="pause" role="switch"><i></i></button>';
      li.classList.toggle('off', t.off === true);
      li.querySelector('b').textContent = t.name;
      li.querySelector('small').textContent = [often(t), t.mins ? long(t.mins) : '', appOf(t) ? 'linked to ' + APPS[appOf(t)].name : '', t.off ? 'paused' : t.created > now && !t.date ? 'starts ' + nice(t.created, { month: 'long', day: 'numeric' }) : ''].filter(Boolean).join(', ');
      li.firstChild.onclick = () => openSheet(t);
      li.lastChild.setAttribute('aria-checked', !t.off); li.lastChild.setAttribute('aria-label', t.name + ' is on');
      li.lastChild.onclick = () => { swap({ ...t, off: !t.off }); };
      sec.querySelector('ul').append(li);
    }
    return sec;
  }).filter(Boolean);
  const focus = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  box.replaceChildren(...parts);
  if (focus >= 0) box.querySelectorAll('button')[focus]?.focus({ preventScroll: true });
}
// Bring tasks that already exist under a goal
function openPick(g) {
  const name = new Map(goals.map((x) => [x.id, x.name])), list = tasks.filter((t) => !t.ended && !(t.date && doneDays(t).length) && t.goal !== g.id).sort((a, b) => name.has(a.goal) - name.has(b.goal) || a.name.localeCompare(b.name));
  $('picktitle').textContent = `Choose tasks for “${g.name}”`;
  $('picklist').replaceChildren(...list.map((t) => { const l = mk('label', 'check'), i = mk('input'), s = mk('span', '', t.name); i.type = 'checkbox'; i.value = t.id; s.append(mk('small', '', [often(t), name.has(t.goal) ? 'now under ' + name.get(t.goal) : ''].filter(Boolean).join(', '))); l.append(i, s); return l; }));
  $('pickform').onsubmit = (e) => {
    e.preventDefault(); $('pick').close();
    const ids = [...$('picklist').querySelectorAll(':checked')].map((x) => x.value), old = tasks.filter((t) => ids.includes(t.id)); if (!old.length) return;
    const set = (l) => { tasks = tasks.map((x) => l.find((y) => y.id === x.id) || x); render(); l.forEach(put); };
    set(old.map((t) => ({ ...t, goal: g.id }))); undo(`Added ${old.length} ${old.length === 1 ? 'task' : 'tasks'} to “${g.name}”`, () => set(old));
  };
  $('pick').showModal();
}
$('pickclose').onclick = () => $('pick').close();
let goalId = null;
function openGoal(g) {
  goalId = g?.id || null;
  $('goaltitle').textContent = g ? 'Edit goal' : 'Add a goal'; $('g-del').hidden = !g;
  $('g-name').value = g?.name || ''; $('g-aim').value = g?.aim || '';
  $('goal').showModal();
}
$('addgoal').onclick = () => openGoal(null);
$('g-cancel').onclick = () => $('goal').close();
const putGoal = (g) => { goals = goals.filter((x) => x.id !== g.id).concat(g).sort((a, b) => a.at - b.at); render(); save('goal' + g.id, () => goalCol.doc(g.id).set({ name: g.name, aim: g.aim, at: g.at })); };
$('goalform').onsubmit = (e) => {
  e.preventDefault();
  const name = $('g-name').value.trim(), old = goals.find((g) => g.id === goalId);
  if (!name) return;
  $('goal').close(); putGoal({ id: old?.id || 'g' + newId(), at: old?.at || Date.now(), name, aim: $('g-aim').value.trim() });
};
$('g-del').onclick = () => {
  const old = goals.find((g) => g.id === goalId);
  $('goal').close(); if (!old) return;
  goals = goals.filter((g) => g.id !== old.id); render(); save('goal' + old.id, () => goalCol.doc(old.id).delete());
  undo(`Deleted “${old.name}”. Its tasks are still here.`, () => putGoal(old));
};

$('ideas').innerHTML = IDEAS.map(([n, a, d], i) => `<li><label><input type="checkbox" id="idea-${i}" checked><svg viewBox="0 0 40 40" aria-hidden="true">${PATCHES[a]}</svg><span>${n}<small>${when(d)}</small></span></label></li>`).join('');
$('addideas').onclick = () => {
  const now = Date.now();
  const add = IDEAS.filter((_, i) => $('idea-' + i).checked).map(([name, area, d, time], i) => ({ id: newId() + i, name, area, days: d, date: '', time, at: now + i, created: today() }));
  tasks = tasks.concat(add); render(); add.forEach(put);
};

// The dashboard: one month at a time, read from the same tasks and days as the list
let dmonth = null, dkey = '';   // null follows the current month
const tally = (from, to, only = () => true) => { let hit = 0, all = 0; for (let d = from; d <= to; d = shift(d, 1)) for (const t of listFor(d)) if (only(t)) { all++; if (done(t, d)) hit++; } return { hit, all }; };
const share = ({ hit, all }) => all ? Math.round(hit / all * 100) + '%' : 'None yet';
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function renderMonth() {
  const now = today(), first = (dmonth ?? now.slice(0, 7)) + '-01', d0 = parse(first), len = monthEnd(d0), all = Array.from({ length: len }, (_, i) => shift(first, i)), last = all[len - 1] < now ? all[len - 1] : now;
  $('dmonth').textContent = d0.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  $('dnext').disabled = first.slice(0, 7) >= now.slice(0, 7);
  const by = all.map((d) => { const l = d <= now ? listFor(d) : []; return { d, all: l.length, hit: l.filter((t) => done(t, d)).length }; });
  const cur = tally(now, now), week = tally(shift(now, -((parse(now).getDay() + 6) % 7)), now), month = by.reduce((a, x) => ({ hit: a.hit + x.hit, all: a.all + x.all }), { hit: 0, all: 0 });
  const best = tasks.filter((t) => !t.ended && !t.off).map((t) => [streak(t).n, t.name]).sort((a, b) => b[0] - a[0])[0] || [0, ''];
  const stats = [['Today', cur.all ? `${cur.hit} of ${cur.all}` : 'Nothing planned', ''], ['This week', share(week), week.all ? 'of your tasks done' : ''], [nice(first, { month: 'long' }), share(month), month.all ? 'of your tasks done' : ''], ['Longest streak now', best[0] ? best[0] + (best[0] === 1 ? ' time' : ' in a row') : 'None yet', best[0] ? best[1] : '']];
  $('stats').replaceChildren(...stats.map(([a, b, c]) => { const e = mk('div'); e.append(mk('dt', 'soft', a), mk('dd', 'num', b)); if (c) e.append(mk('dd', 'soft', c)); return e; }));
  const say = (x) => nice(x.d, { weekday: 'long', month: 'long', day: 'numeric' }) + (x.d > now ? ': still to come' : x.all ? `: ${x.hit} of ${x.all} done` : ': nothing planned');
  const read = (x) => { $('dread').textContent = x ? say(x) : 'The taller the bar, the more of that day you finished. Pick a day to open it.'; }; read();
  const open = (d) => { shown = d === now ? null : d; location.hash = '#today'; };
  const bars = by.map((x) => { const b = mk('button'), i = mk('i'), n = parse(x.d).getDate(); b.setAttribute('aria-label', say(x)); b.disabled = x.d > now; i.style.height = x.all ? Math.max(x.hit ? 3 : 0, x.hit / x.all * 100) + '%' : 0; const s = mk('span', '', n === 1 || n % 5 === 0 && n < 30 || n === len ? n : ''); const w = mk('div'); w.append(i); b.append(w, s); b.classList.toggle('now', x.d === now); b.onclick = () => open(x.d); b.onpointerenter = b.onfocus = () => read(x); b.onpointerleave = b.onblur = () => read(); return b; });
  $('bars').replaceChildren(...bars); $('bars').style.setProperty('--n', len);
  const rowsOf = tasks.filter((t) => !t.date && !t.monthly && (t.days.length || doneDays(t).some((d) => d >= first && d <= last)) && all.some((d) => d <= last && due(t, d))).sort(byTime);
  $('habits').replaceChildren(...(rowsOf.length ? rowsOf.map((t) => {
    const r = mk('div', 'hrow'), g = mk('div', 'cells'), cells = all.map((d) => { const c = mk('i', 'c ' + (d > now ? 'wait' : done(t, d) ? 'did' : !due(t, d) ? 'rest' : d === now ? 'open' : 'miss')); c.title = nice(d, { month: 'short', day: 'numeric' }); return c; });
    const n = cells.filter((c) => c.classList.contains('did')).length, m = cells.filter((c) => c.classList.contains('miss')).length;
    g.append(...cells); g.style.setProperty('--n', len); g.setAttribute('role', 'img'); g.setAttribute('aria-label', `${n} done, ${m} missed`); r.append(mk('b', '', t.name), g, mk('span', 'soft', n + m ? `${n} of ${n + m}` : 'Today')); return r;
  }) : [mk('p', 'soft', 'No repeating tasks in this month.')]));
  const sets = goals.map((g) => [g.name, tally(shift(now, -29), now, (t) => t.goal === g.id)]);
  $('dgoals').hidden = !sets.length;
  $('dgoals').querySelector('ul').replaceChildren(...sets.map(([name, x]) => { const li = mk('li'), m = mk('div', 'meter'), i = mk('i'); i.style.width = x.all ? x.hit / x.all * 100 + '%' : 0; m.append(i); li.append(mk('b', '', name), mk('span', 'soft', x.all ? `${x.hit} of ${x.all}` : 'Not started'), m); return li; }));
  const next = tasks.filter((t) => t.date > now && !t.ended && !t.off).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  $('dnextup').hidden = !next.length;
  $('dnextup').querySelector('ul').replaceChildren(...next.map((t) => { const li = mk('li'); li.append(mk('b', '', t.name), mk('span', 'soft', nice(t.date, { month: 'short', day: 'numeric' }))); return li; }));
}
// ---- the dashboard's day and week. A day document also holds water (glasses), mood (1 to 5), weight (lb) and
// food ([{ n, q, k, p, c, f }]: name, servings, calories and grams for one serving). Targets are in lists/prefs, document main.
let tab = 'day', weekAt = 0, kday = null, prefs = {}, prefCol = null;
const TINT = { plan: 'lav', move: 'amb', food: 'grn', focus: 'blu', home: 'ros', make: 'amb', people: 'ros', ready: 'grn', rest: 'lav' };
const GLYPH = {
  plan: '<path d="M5 6h14v14H5zM5 10h14M9 3.500v4M15 3.500v4"/>', move: '<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>', food: '<path d="M4 11h16a8 8 0 0 1-16 0zM9 7q-1.500-2 0-4M14 7q-1.500-2 0-4"/>',
  focus: '<path d="M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4"/>', home: '<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5"/>', make: '<path d="M4 5h6q2 0 2 2v13q0-2-2-2H4zM20 5h-6q-2 0-2 2v13q0-2 2-2h6z"/>',
  people: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.500"/><path d="M3 20q0-7 6-7t6 7M16 14q5 0 5 5"/>', ready: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18 16v5M15.500 18.500h5"/>', rest: '<path d="M19 14.500A8 8 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>'
};
const TICK = '<path d="M5 13l4.500 4.500L19 7"/>', ico = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const LILY = `<svg class="lily" viewBox="-50 -50 100 100" aria-hidden="true"><path class="pad" d="M0 0L42 -13A44 44 0 1 0 42 13Z"/><path class="vein" d="M0 0L-38 0M0 0L-27 -27M0 0L-27 27M0 0L0 -38M0 0L0 38M0 0L25 -28M0 0L25 28"/><g class="bud">${[0, 72, 144, 216, 288].map((a) => `<circle cx="0" cy="-6" r="5" transform="rotate(${a})"/>`).join('')}</g><g class="lotus">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M0 0C-13 -12 -10 -28 0 -37C10 -28 13 -12 0 0Z" transform="rotate(${a})"/>`).join('')}${[22, 82, 142, 202, 262, 322].map((a) => `<path class="in" d="M0 0C-9 -8 -7 -18 0 -24C7 -18 9 -8 0 0Z" transform="rotate(${a})"/>`).join('')}<circle r="6"/></g></svg>`;
const MOODS = [['😞', 'Rough'], ['🙁', 'Low'], ['😐', 'Okay'], ['🙂', 'Good'], ['😄', 'Great']];
// One serving: calories, protein, carbs, fat. Rough numbers for home-cooked vegetarian food without eggs.
const FOODS = [['Dal, 1 cup', 200, 11, 30, 4], ['Roti, 1', 105, 3, 20, 2], ['Rice, 1 cup cooked', 205, 4, 45, 0], ['Sabzi, 1 cup', 120, 4, 14, 6], ['Rajma, 1 cup', 240, 13, 37, 5], ['Chana masala, 1 cup', 270, 13, 40, 7], ['Paneer, 100 g', 300, 19, 4, 23], ['Palak paneer, 1 cup', 290, 15, 11, 21], ['Tofu, 100 g', 145, 16, 3, 9], ['Soya chunks, 50 g dry', 172, 26, 16, 0], ['Moong dal chilla, 1', 130, 8, 17, 3], ['Plain dosa, 1', 135, 3, 22, 4], ['Idli, 1', 58, 2, 12, 0], ['Sambar, 1 cup', 140, 7, 22, 3], ['Poha, 1 cup', 250, 5, 45, 6], ['Upma, 1 cup', 250, 6, 38, 8], ['Oats, half a cup dry', 150, 5, 27, 3], ['Yogurt, 1 cup whole', 150, 8, 11, 8], ['Greek yogurt, 170 g', 100, 17, 6, 1], ['Milk, 1 cup', 122, 8, 12, 5], ['Chai with milk and sugar', 80, 2, 12, 2], ['Whey protein, 1 scoop', 120, 24, 3, 2], ['Banana, 1', 105, 1, 27, 0], ['Almonds, 10', 70, 3, 3, 6], ['Peanut butter, 2 tablespoons', 190, 7, 7, 16], ['Salad, 1 bowl', 60, 2, 10, 1]];
const mondayOf = (d) => shift(d, -((parse(d).getDay() + 6) % 7)), num = (v) => typeof v === 'number' && Number.isFinite(v) ? v : 0, trim = (v) => String(Math.round(v * 10) / 10);
const meals = (d) => (Array.isArray(info(d).food) ? info(d).food : []).filter((x) => x && typeof x.n === 'string');
const sumOf = (d, k) => meals(d).reduce((a, x) => a + num(x[k]) * (num(x.q) || 1), 0);

// One countdown at a time, kept in this browser so a reload doesn't lose it
let timer = null; try { timer = JSON.parse(localStorage.getItem('lw-timer')); } catch { /* no saved timer */ }
const keepTimer = (t) => { timer = t; try { t ? localStorage.setItem('lw-timer', JSON.stringify(t)) : localStorage.removeItem('lw-timer'); } catch { /* it still runs in this tab */ } };
const leftOf = () => { const s = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`; };
function tickTimer() {
  if (!timer) return;
  if (timer.day !== today()) return keepTimer(null);
  if (Date.now() < timer.end) { const e = document.querySelector('#hcards .running small'); if (e) e.textContent = leftOf(); return; }
  if (!tasksLive || !daysLive) return;
  const t = tasks.find((x) => x.id === timer.id), day = timer.day; keepTimer(null);
  if (t && !done(t, day)) { toggle(t.id, day); undo(`Time’s up. “${t.name}” is done.`, () => toggle(t.id, day)); } else render();
}
setInterval(tickTimer, 1000);

function habitCard(t) {
  const now = today(), ok = done(t, now), area = Object.hasOwn(AREAS, t.area) ? t.area : 'plan', k = streak(t).n, on = timer?.id === t.id && timer.day === now, next = step(t, now), tiny = t.small && (info(now).hard || info(now).small?.[t.id]);
  const c = mk('div', `hc ${TINT[area]}${ok ? ' ok' : ''}${on ? ' running' : ''}`); c.dataset.id = t.id;
  const b = mk('button', 'hit'); b.setAttribute('aria-pressed', ok); b.innerHTML = `<i class="ring">${ico(ok ? TICK : GLYPH[area])}</i>${LILY}`;
  const s = mk('span', 'nm'); if (k > 1) { const f = mk('span', 'fire', '🔥 ' + k); f.setAttribute('aria-label', k + ' in a row'); s.append(f); }
  s.append(mk('b', '', tiny ? t.small : next || t.name), mk('small', '', ok ? 'Done' : on ? leftOf() : [t.time ? clock(t.time) : '', t.mins && !tiny ? long(t.mins).replace(/ /g, '\u00a0') : ''].filter(Boolean).join(', ') || AREAS[area])); b.append(s);
  b.onclick = () => { if (timer?.id === t.id) keepTimer(null); toggle(t.id, now); }; c.append(b);
  const more = mk('button', 'dots'); more.innerHTML = ico('<path class="fil" d="M5 10.500a1.500 1.500 0 1 0 .01 0zM12 10.500a1.500 1.500 0 1 0 .01 0zM19 10.500a1.500 1.500 0 1 0 .01 0z"/>'); more.setAttribute('aria-label', `Edit or remove ${t.name}`); more.title = 'Edit or remove'; more.onclick = () => openMenu(t.id, now); c.append(more);
  if (t.mins && !ok) { const p = mk('button', 'play'); p.innerHTML = ico(on ? '<path class="fil" d="M7 7h10v10H7z"/>' : '<path class="fil" d="M8 5l11 7-11 7z"/>'); p.setAttribute('aria-label', on ? `Stop the timer for ${t.name}` : `Start a ${long(t.mins)} timer for ${t.name}`); p.onclick = () => { keepTimer(on ? null : { id: t.id, day: now, end: Date.now() + t.mins * 6e4 }); render(); }; c.append(p); }
  return c;
}
// Edit mode: every card becomes a small form that saves as you go. Cards are only rebuilt when the list itself changes, so typing is never interrupted.
let editing2 = false, edSig = '', edTurn = 0;
function editCard(t, i, n) {
  const area = Object.hasOwn(AREAS, t.area) ? t.area : 'plan', c = mk('div', `hc ed ${TINT[area]}`), now = today(); let mine = {}, wipe; c.dataset.id = t.id;
  const field = (label, e, cls) => { const l = mk('label', cls || ''); l.append(mk('span', '', label), e); c.append(l); return e; }, latest = () => tasks.find((x) => x.id === t.id), set = (part) => { const x = latest(); if (!x) return; mine = { ...mine, ...part }; clearTimeout(wipe); wipe = setTimeout(() => { mine = {}; }, 4000); swap({ ...x, ...mine }); };   // quick edits in a row never undo each other
  const name = field('Name', mk('textarea')); name.rows = 2; name.maxLength = 80; name.value = t.name; name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } }; name.onchange = () => { const v = name.value.replace(/\s+/g, ' ').trim(); if (v) set({ name: v }); else name.value = latest()?.name || t.name; };
  const time = field('Time', mk('input')); time.type = 'time'; time.value = t.time || ''; time.onchange = () => set({ time: time.value });
  const mins = field('Minutes', mk('input')); mins.type = 'number'; mins.min = 0; mins.max = 600; mins.inputMode = 'numeric'; mins.value = t.mins || ''; mins.onchange = () => { const v = Math.min(600, Math.max(0, Math.round(+mins.value) || 0)); mins.value = v || ''; set({ mins: v }); };
  const kind = field('Color and icon', mk('select'), 'full'); kind.append(...Object.keys(AREAS).map((k) => new Option(AREAS[k], k))); kind.value = area; kind.onchange = () => { c.className = `hc ed ${TINT[kind.value]}`; set({ area: kind.value }); };
  const next = step(t, now); if (next) c.append(mk('p', 'full', t.steps?.length ? `Changes each time. Today: ${next}` : `From the Meals app: ${next}`));
  const row = mk('div', 'edrow'), btn = (cls, svg, label, go, off) => { const b = mk('button', cls); b.innerHTML = ico(svg); b.setAttribute('aria-label', `${label}: ${t.name}`); b.title = label; b.disabled = !!off; b.onclick = go; row.append(b); };
  const nudge = (by, cls) => { const ids = listFor(now).map((x) => x.id), k = ids.indexOf(t.id), to = k + by; if (k < 0 || to < 0 || to >= ids.length) return; ids.splice(k, 1); ids.splice(to, 0, t.id); patchDay(now, { order: ids }); const e = [...$('hcards').children].find((x) => x.dataset.id === t.id); (e?.querySelector('.' + cls + ':not(:disabled)') || e?.querySelector('textarea'))?.focus({ preventScroll: true }); };
  btn('mvl', '<path d="M15 5l-7 7 7 7"/>', 'Move earlier', () => nudge(-1, 'mvl'), !i); btn('mvr', '<path d="M9 5l7 7-7 7"/>', 'Move later', () => nudge(1, 'mvr'), i === n - 1);
  btn('bin', '<path d="M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13"/>', t.date ? 'Delete' : 'Delete from every day', () => endTask(latest() || t)); btn('all', '<path class="fil" d="M5 10.500a1.500 1.500 0 1 0 .01 0zM12 10.500a1.500 1.500 0 1 0 .01 0zM19 10.500a1.500 1.500 0 1 0 .01 0z"/>', 'Days and more', () => openSheet(latest() || t));
  c.append(row); return c;
}
$('sheet').addEventListener('close', () => { if (editing2) { edTurn++; dkey = ''; renderDash(); } });
$('dedit').onclick = () => { editing2 = !editing2; edTurn++; dkey = ''; renderDash(); $('dedit').focus({ preventScroll: true }); };

// Calories burned on a day: a normal day's burn, plus workouts typed here or read from the Move app. 0 until it is set up.
const worked = (d) => typeof info(d).burn === 'number' ? num(info(d).burn) : num(info(d).moveCal), burned = (d) => num(prefs.b) ? num(prefs.b) + worked(d) : 0;
const eatAim = () => num(prefs.k) || (num(prefs.b) && num(prefs.d) ? Math.max(0, num(prefs.b) - num(prefs.d)) : 0), big = (v) => Math.round(v).toLocaleString('en-US');
let metric = 'k';
function renderTrack(now) {
  const ate = Math.round(sumOf(now, 'k')), pro = sumOf(now, 'p'), aim = eatAim(), pa = num(prefs.p), out = burned(now), gap = out - ate, goal = num(prefs.d), any = meals(now).length > 0;
  const ring = (id, v, a) => { $(id).style.strokeDasharray = `${a ? Math.min(100, v / a * 100) : 0} 100`; $(id).style.opacity = a && v ? 1 : 0; };
  $('fk').textContent = big(ate); $('fkt').textContent = aim ? `of ${big(aim)}` : 'calories'; ring('kring', ate, aim); $('kleft').textContent = !aim ? 'No daily goal yet' : ate > aim ? `${big(ate - aim)} over your goal` : `${big(aim - ate)} left today`;
  $('pk').textContent = trim(pro) + ' g'; $('pkt').textContent = pa ? `of ${pa} g` : 'protein'; ring('pring', pro, pa); $('pleft').textContent = !pa ? 'No daily goal yet' : pro >= pa ? 'Goal reached' : `${trim(pa - pro)} g to go`;
  $('dset').hidden = !!out; $('dwork').hidden = $('dsum').hidden = !out; $('dgap').textContent = out && any ? big(Math.abs(gap)) : ''; $('dgap').parentNode.hidden = !out || !any; $('dkt').textContent = gap < 0 ? 'over what you burned' : 'so far today';
  $('dsum').replaceChildren(...(out ? [['Normal day', num(prefs.b)], ['Workouts', worked(now)], ['Eaten', -ate]].flatMap(([a, v]) => [mk('dt', '', a), mk('dd', '', (v < 0 ? '−' : '') + big(Math.abs(v)))]) : []));
  $('dleft').textContent = !out ? 'Tell it what you burn on a normal day, or let it work that out.' : !any ? 'Add what you eat to see your deficit.' : goal ? (gap > goal ? `You can eat ${big(gap - goal)} more and still reach your ${big(goal)} goal` : gap === goal ? `Right at your ${big(goal)} goal` : `${big(goal - gap)} short of your ${big(goal)} goal`) : 'It shrinks as you eat.';
  $('dwork').textContent = worked(now) ? 'Change workout calories' : 'Add workout calories'; $('fset').textContent = ['k', 'p', 'c', 'f', 'b', 'd'].some((k) => num(prefs[k])) ? 'Change goals' : 'Set goals';
  // the last seven days; a day without any food logged is left blank, since it says nothing about what was eaten
  document.querySelectorAll('.seg3 button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === metric));
  const last = Array.from({ length: 7 }, (_, i) => shift(now, i - 6)), val = (d) => !meals(d).length || (metric === 'd' && !out) ? null : metric === 'd' ? burned(d) - sumOf(d, 'k') : sumOf(d, metric), vs = last.map(val), line = metric === 'k' ? aim : metric === 'p' ? pa : goal, unit = metric === 'p' ? ' g' : '', show = (v) => (v < 0 ? '−' : '') + big(Math.abs(v)) + unit;
  const hi = Math.max(1, line, ...vs.map((v) => v ?? 0)) * 1.04, lo = Math.min(0, ...vs.map((v) => v ?? 0)), H = 116, y = (v) => 24 + (hi - v) / (hi - lo) * H, word = { k: 'calories', d: 'calorie deficit', p: 'protein' }[metric];
  $('chart7').innerHTML = `<svg viewBox="0 0 700 ${lo < 0 ? 190 : 170}" role="img" aria-label="${word}, last 7 days: ${last.map((d, i) => `${nice(d, { weekday: 'long' })} ${vs[i] === null ? 'nothing logged' : show(vs[i])}`).join(', ')}">${line ? `<path class="aim" d="M0 ${y(line).toFixed(1)}H700"/>` : ''}<path class="base" d="M0 ${y(0).toFixed(1)}H700"/>${last.map((d, i) => { const v = vs[i], x = i * 100 + 50, a = v === null ? 0 : Math.min(y(v), y(0)), h = v === null ? 0 : Math.max(2, Math.abs(y(v) - y(0))); return `<g><title>${nice(d, { weekday: 'long', month: 'short', day: 'numeric' })}: ${v === null ? 'nothing logged' : show(v)}</title><rect x="${i * 100}" y="0" width="100" height="170" fill="transparent"/>${v === null ? '' : `<rect class="bar${d === now ? ' part' : ''}" x="${x - 21}" y="${a.toFixed(1)}" width="42" height="${h.toFixed(1)}" rx="4"/><text x="${x}" y="${(v < 0 ? a + h + 17 : a - 7).toFixed(1)}">${show(v)}</text>`}<text class="wd" x="${x}" y="${lo < 0 ? 186 : 162}">${d === now ? 'Today' : nice(d, { weekday: 'short' })}</text></g>`; }).join('')}</svg>`;
  const past = vs.slice(0, 6).filter((v) => v !== null), sum = past.reduce((a, v) => a + v, 0);
  $('say7').textContent = metric === 'd' && !out ? 'Set up your deficit to see this chart.' : (past.length ? (metric === 'd' ? `Total ${sum < 0 ? 'surplus' : 'deficit'} ${big(Math.abs(sum))} over ${past.length} logged ${past.length === 1 ? 'day' : 'days'} before today.` : `Average ${show(sum / past.length)} over ${past.length} logged ${past.length === 1 ? 'day' : 'days'} before today.`) : 'Days fill in here as you log food.') + (line ? ` The dashed line is your ${show(line)} goal.` : '');
}
document.querySelectorAll('.seg3 button').forEach((b) => { b.onclick = () => { metric = b.dataset.m; renderTrack(today()); }; });
$('dwork').onclick = () => { const d = today(), v = worked(d); $('wkcal').value = v || ''; $('wksay').textContent = num(info(d).moveCal) ? `Your Move app has ${big(info(d).moveCal)}. A number here replaces it for today.` : 'Use the number from your watch or gym machine.'; $('workbox').showModal(); };
$('wkclose').onclick = () => $('workbox').close();
$('wkform').onsubmit = (e) => { e.preventDefault(); patchDay(today(), { burn: Math.max(0, Math.round(+$('wkcal').value) || 0) }); $('workbox').close(); };

const MOVES = [['strength', /\b(gym|workout|work out|strength|lift|weights|exercise)/i], ['stretch', /\bstretch/i], ['cardio', /\b(walk|run|jog|cardio|bike|cycling|swim|yoga|sport|hike|dance|exercise)/i]];
function renderDay() {
  const now = today(), list = listFor(now), n = list.filter((t) => done(t, now)).length, mon = mondayOf(now), week = Array.from({ length: 7 }, (_, i) => shift(mon, i));
  const focus = document.activeElement?.closest?.('.hc'), hold = focus && [focus.dataset.id, document.activeElement.className];
  const plus = mk('button', 'plant'); plus.innerHTML = ico('<path d="M12 21v-9M12 14Q5 14 5 7q7 0 7 7M12 12q0-7 7-7 0 7-7 7"/>') + '<span>Plant another</span>'; plus.onclick = () => $('add').click();
  $('dedit').textContent = editing2 ? 'Done' : 'Edit cards'; $('dedit').setAttribute('aria-pressed', editing2); $('dedit').disabled = !list.length && !editing2; $('dquick').hidden = editing2; $('hcards').classList.toggle('eds', editing2);
  const sig = editing2 ? edTurn + list.map((t) => t.id).sort().join() + (info(now).order || []).join() : '';   // a new time re-sorts the cards only after Done
  if (!editing2) $('hcards').replaceChildren(...list.map(habitCard), plus); else if (sig !== edSig) $('hcards').replaceChildren(...list.map((t, i) => editCard(t, i, list.length)));
  edSig = sig;
  if (hold && !editing2) { const c = [...$('hcards').children].find((x) => x.dataset.id === hold[0]); (c?.querySelector('.' + hold[1]) || c?.firstChild)?.focus({ preventScroll: true }); }
  $('garland').replaceChildren(...week.map((d) => { const l = d <= now ? listFor(d) : [], h = l.filter((t) => done(t, d)).length, e = mk('i', d > now ? 'later' : l.length && h * 2 >= l.length ? 'bloom' : 'dot'); e.title = nice(d, { weekday: 'long' }) + (d > now ? '' : `: ${h} of ${l.length} done`); return e; }));
  $('garland').setAttribute('role', 'img'); $('garland').setAttribute('aria-label', 'This week: a flower for each day you finished at least half');
  // water
  const cups = Math.max(0, num(info(now).water)), aim = num(prefs.w) || 8;
  $('wsay').textContent = `${cups} of ${aim} glasses`; $('wfill').style.transform = `translateY(${176 - Math.min(1, cups / aim) * 152}px)`; $('wless').disabled = !cups;
  $('wless').onclick = () => patchDay(now, { water: cups - 1 }); $('wmore').onclick = () => patchDay(now, { water: cups + 1 });
  // mood
  const mood = info(now).mood;
  $('moods').replaceChildren(...MOODS.map(([e, t], i) => { const b = mk('button', '', e); b.setAttribute('aria-label', t); b.title = t; b.setAttribute('aria-pressed', mood === i + 1); b.onclick = () => { patchDay(now, { mood: mood === i + 1 ? 0 : i + 1 }); $('moods').children[i].focus({ preventScroll: true }); }; return b; }));
  $('moodweek').replaceChildren(...week.map((d) => { const m = MOODS[num(info(d).mood) - 1], e = mk('span'); e.append(mk('b', '', m ? m[0] : ''), mk('small', '', nice(d, { weekday: 'narrow' }))); e.setAttribute('aria-label', nice(d, { weekday: 'long' }) + ': ' + (m ? m[1] : 'not set')); return e; }));
  // food
  const ate = meals(now); renderTrack(now);
  $('macros').replaceChildren(...[['c', 'Carbs'], ['f', 'Fat']].map(([k, name]) => { const v = sumOf(now, k), a = num(prefs[k]), e = mk('div', 'mac ' + k); e.append(mk('span', '', name), mk('b', '', trim(v) + ' g')); if (a) { e.append(mk('small', '', `of ${a} g`)); const m = mk('div', 'meter'), i = mk('i'); i.style.width = Math.min(100, v / a * 100) + '%'; m.append(i); e.append(m); } return e; }));
  $('meals').replaceChildren(...(ate.length ? ate.map((x, i) => { const li = mk('li'), q = num(x.q) || 1, b = mk('button', 'round'); li.append(mk('b', '', x.n + (q !== 1 ? ` × ${trim(q)}` : '')), mk('span', '', `${Math.round(num(x.k) * q)} cal`)); b.innerHTML = ico('<path d="M7 7l10 10M17 7L7 17"/>'); b.setAttribute('aria-label', 'Remove ' + x.n); b.onclick = () => { const was = meals(now); patchDay(now, { food: was.filter((_, j) => j !== i) }); undo(`Removed ${x.n}`, () => patchDay(now, { food: was })); }; li.append(b); return li; }) : [mk('li', 'none', 'Nothing logged yet today.')]));
  // movement
  const mv = tasks.filter((t) => t.area === 'move' && (t.link || t.mins)); let plan = 0, did = 0, spent = 0; const logs = [];
  $('mvweek').replaceChildren(...week.map((d) => { const l = mv.filter((t) => due(t, d)), h = l.filter((t) => done(t, d)).length, w = moved(d), time = w.reduce((a, x) => a + num(x.m), 0); plan += l.length; did += h; for (const x of w) { logs.unshift([d, x]); spent += num(x.m); } const e = mk('div', h || w.length ? 'did' : d < now && l.length ? 'miss' : l.length ? 'open' : 'rest'), i = mk('i'); if (h || w.length) i.innerHTML = ico(TICK); e.append(mk('small', '', nice(d, { weekday: 'narrow' })), i, mk('small', '', w.length ? time ? time + ' min' : 'Logged' : h ? `${h} of ${l.length}` : l.length ? d < now ? 'Missed' : `${l.length} to do` : 'Rest')); return e; }));
  $('mvsay').textContent = [logs.length ? `${logs.length} logged in Move${spent ? ', ' + long(spent) : ''}.` : '', plan ? `${did} of ${plan} planned sessions done.` : ''].filter(Boolean).join(' ') || 'Nothing planned or logged this week'; $('mvbar').style.width = plan ? did / plan * 100 + '%' : 0; $('mvbar').parentNode.hidden = !plan;
  $('mvlog').replaceChildren(...logs.slice(0, 5).map(([d, x]) => { const li = mk('li'); li.append(mk('b', '', x.n), mk('span', '', [d === now ? 'Today' : nice(d, { weekday: 'short' }), x.m ? long(x.m) : ''].filter(Boolean).join(', '))); return li; })); $('mvlog').hidden = !logs.length;
  // A plain “Go to the gym” task doesn't know about Move yet: offer to connect it once something like it was logged today.
  const pair = tasks.map((t) => [t, !t.ended && !t.off && !t.link && due(t, now) && !done(t, now) && MOVES.find(([k, re]) => re.test(t.name) && moved(now).some((x) => x.k === k))?.[0]]).find(([, k]) => k);
  $('mvlink').hidden = !pair; if (pair) { $('mvlink').textContent = `Tick “${pair[0].name}” from Move`; $('mvlink').onclick = () => { swap({ ...pair[0], link: pair[1] }); follow(); undo(`“${pair[0].name}” now ticks itself when you log it in Move`, () => swap(pair[0])); }; }
  drawWeight(now);
}
function drawWeight(now) {
  const from = shift(now, -59), pts = Object.keys(days).filter((d) => num(days[d].weight) && d <= now).sort().map((d) => [d, days[d].weight]), near = pts.filter(([d]) => d >= from), last = pts.at(-1);
  $('wt').textContent = last ? trim(last[1]) : 'No weight yet'; $('wt').className = last ? '' : 'none'; const old = near[0];
  $('wtt').textContent = last ? `lb${near.length > 1 ? `, ${last[1] === old[1] ? 'no change' : trim(Math.abs(last[1] - old[1])) + ' lb ' + (last[1] < old[1] ? 'down' : 'up')} since ${nice(old[0], { month: 'short', day: 'numeric' })}` : ', ' + nice(last[0], { month: 'short', day: 'numeric' })}` : '';
  const box = $('wchart'); box.hidden = near.length < 2; if (near.length < 2) return;
  const day = (d) => Math.round((parse(d) - parse(old[0])) / 864e5), span = day(near.at(-1)[0]) || 1, ys = near.map((p) => p[1]), lo = Math.min(...ys) - 1, hi = Math.max(...ys) + 1, X = (d) => 8 + day(d) / span * 284, Y = (v) => 92 - (v - lo) / (hi - lo) * 80;
  const avg = near.map(([d], i) => { const s = near.filter(([e]) => e <= d && e > shift(d, -7)); return [X(d), Y(s.reduce((a, p) => a + p[1], 0) / s.length)]; });
  box.innerHTML = `<svg viewBox="0 0 300 112" role="img" aria-label="Weight from ${trim(old[1])} to ${trim(last[1])} pounds"><path d="M${avg.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}"/>${near.map(([d, v]) => `<circle cx="${X(d).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="4"><title>${nice(d, { month: 'short', day: 'numeric' })}: ${trim(v)} lb</title></circle>`).join('')}<text x="8" y="110">${nice(old[0], { month: 'short', day: 'numeric' })}</text><text x="292" y="110" text-anchor="end">${nice(last[0], { month: 'short', day: 'numeric' })}</text></svg><p class="soft">Dots are each day, the line is your 7-day average.</p>`;
}
function renderWeek() {
  const now = today(), mon = shift(mondayOf(now), weekAt * 7), week = Array.from({ length: 7 }, (_, i) => shift(mon, i)); if (!week.includes(kday)) kday = week.includes(now) ? now : mon;
  $('kname').textContent = nice(mon, { month: 'short', day: 'numeric' }) + ' to ' + nice(week[6], { month: 'short', day: 'numeric' });
  const mins = (t) => { const [h, m] = t.time.split(':').map(Number); return h * 60 + m; }, plan = week.map((d) => listFor(d)), timed = plan.flat().filter((t) => t.time).map(mins);
  const h0 = Math.floor(Math.min(7 * 60, ...timed) / 60), h1 = Math.min(24, Math.ceil(Math.max(21 * 60, ...plan.flat().filter((t) => t.time).map((t) => mins(t) + (t.mins || 0))) / 60)), slim = matchMedia('(max-width:700px)').matches ? 34 : 24; let deep = (h1 - h0) * 60;   // one pixel a minute; short tasks get at least `slim` pixels
  const item = (t, d) => { const ok = done(t, d), area = Object.hasOwn(AREAS, t.area) ? t.area : 'plan', e = mk('div', `ev ${TINT[area]}${ok ? ' ok' : ''}`), b = mk('button', 'chk'), o = mk('button', 'evn'); b.innerHTML = ok ? ico(TICK) : ''; b.setAttribute('aria-pressed', ok); b.setAttribute('aria-label', `${t.name}, ${nice(d, { weekday: 'long' })}, done`); b.disabled = d > now; b.onclick = () => toggle(t.id, d); o.append(mk('b', '', step(t, d) || t.name)); if (t.time) o.append(mk('small', '', clock(t.time) + (t.mins ? ', ' + long(t.mins) : ''))); o.title = t.name; o.onclick = () => openMenu(t.id, d); e.append(b, o); return e; };
  const cal = mk('div', 'cgrid'); cal.append(mk('div', 'corner'));
  week.forEach((d, i) => { const b = mk('button', 'cday' + (d === now ? ' now' : '')); b.append(mk('small', '', nice(d, { weekday: 'short' })), mk('b', '', parse(d).getDate())); const l = plan[i], h = l.filter((t) => done(t, d)).length; b.setAttribute('aria-pressed', d === kday); b.setAttribute('aria-label', nice(d, { weekday: 'long', month: 'long', day: 'numeric' }) + (d <= now ? `, ${h} of ${l.length} done` : '')); const dots = mk('span'); dots.append(...l.slice(0, 7).map((t) => mk('i', done(t, d) ? 'on' : ''))); b.append(dots); b.onclick = () => { kday = d; dkey = ''; renderDash(); }; cal.append(b); });
  cal.append(mk('div', 'any', 'Any time'));
  week.forEach((d, i) => { const e = mk('div', 'aday' + (d === kday ? ' sel' : '') + (d === now ? ' now' : '')); e.append(...plan[i].filter((t) => !t.time).map((t) => item(t, d))); cal.append(e); });
  const hrs = mk('div', 'hrs'); for (let h = h0; h < h1; h++) hrs.append(mk('span', '', `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`)); cal.append(hrs);
  week.forEach((d, i) => {
    const e = mk('div', 'tday' + (d === kday ? ' sel' : '') + (d === now ? ' now' : '')), l = plan[i].filter((t) => t.time).map((t) => ({ t, a: mins(t), b: mins(t) + (t.mins || 0) })).sort((x, y) => x.a - y.a || y.b - x.b);
    let floor = 0, group = [], end = -1;
    // tasks that truly overlap sit side by side; ones that only follow closely slide down a little so every name stays readable
    const flush = () => { const n = Math.max(1, ...group.map((x) => x.col + 1)), top = floor; for (const x of group) { const y = Math.max(top, x.a - h0 * 60), h = Math.max(slim, x.b - x.a), v = item(x.t, d); if (h < 38) v.classList.add('slim'); v.style.cssText = `top:${y + 1}px;height:${h - 2}px;left:calc(${x.col / n * 100}% + 2px);width:calc(${100 / n}% - 4px)`; e.append(v); floor = Math.max(floor, y + h); } group = []; };
    for (const x of l) { if (x.a >= end) { flush(); end = -1; } const used = group.filter((y) => Math.max(y.b, y.a + slim) > x.a).map((y) => y.col); x.col = 0; while (used.includes(x.col)) x.col++; group.push(x); end = Math.max(end, x.b); } flush(); deep = Math.max(deep, floor + 4);
    if (d === now) { const D = new Date(), m = D.getHours() + D.getMinutes() / 60; if (m >= h0 && m < h1) { const r = mk('i', 'nowline'); r.style.top = (m - h0) * 60 + 'px'; e.append(r); } }
    cal.append(e);
  });
  cal.style.setProperty('--rows', deep); $('cal').replaceChildren(cal);
}
function renderDash() {
  const now = today(), live = tasksLive && daysLive, D = new Date(), hr = D.getHours();
  $('dhello').textContent = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const list = live ? listFor(now) : [], n = list.filter((t) => done(t, now)).length, line = nice(now, { weekday: 'long', month: 'long', day: 'numeric' }) + (live && list.length ? `. ${n} of ${list.length} lotuses open.` : '.');
  if ($('dsub').textContent !== line) $('dsub').textContent = line; $('pondc').setAttribute('aria-label', `A koi pond with ${n} of ${list.length} lotuses open`);
  $('dashboard').dataset.sky = skyNow(); POND.mount($('pondc')); POND.set({ sky: skyNow(), open: list.map((_, i) => i < n) });
  $('dnote').textContent = fault || (live ? '' : 'Loading your dashboard'); $('dash').hidden = !live;
  document.querySelectorAll('.dtabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === tab)); $('dday').hidden = tab !== 'day'; $('dweek').hidden = tab !== 'week'; $('dmon').hidden = tab !== 'month';
  if (!live) return;
  const key = JSON.stringify([tab, now, weekAt, dmonth, timer, tab === 'week' ? [Math.floor(D / 6e4), innerWidth > 700] : 0, prefs, goalsLive, tasks, days, goals]); if (key === dkey) return; dkey = key;
  if (tab === 'day') renderDay(); else if (tab === 'week') renderWeek(); else renderMonth();
}
document.querySelectorAll('.dtabs button').forEach((b) => { b.onclick = () => { tab = b.dataset.t; renderDash(); }; });
$('kprev').onclick = () => { weekAt--; renderDash(); }; $('knext').onclick = () => { weekAt++; renderDash(); };
$('dadd').onclick = () => $('add').click(); $('dquick').onsubmit = (e) => { e.preventDefault(); quickAdd($('dq')); };
$('wform').onsubmit = (e) => { e.preventDefault(); const v = Math.round(+$('wlb').value * 10) / 10; if (!(v > 0) || !daysLive) return; const d = today(), was = num(info(d).weight); $('wlb').value = ''; patchDay(d, { weight: v }); undo(`Logged ${trim(v)} lb`, () => patchDay(d, { weight: was })); };
// adding food
function eat(n, [k, p, c, f]) { const d = today(), l = meals(d), i = l.findIndex((x) => x.n === n && num(x.k) === k); patchDay(d, { food: i < 0 ? [...l, { n, q: 1, k, p, c, f }] : l.map((x, j) => j === i ? { ...x, q: (num(x.q) || 1) + .5 } : x) }); listFood(); }
function listFood() {
  const q = $('fq').value.trim().toLowerCase(), had = {}; for (const d of Object.keys(days).sort()) for (const x of meals(d)) had[x.n] = [x.n, num(x.k), num(x.p), num(x.c), num(x.f)];
  const all = [...FOODS, ...Object.values(had).filter((x) => !FOODS.some((y) => y[0] === x[0]))], hit = all.filter((x) => x[0].toLowerCase().includes(q)), now = meals(today());
  $('flist').replaceChildren(...hit.map((x) => { const b = mk('button'), m = now.find((y) => y.n === x[0]); b.append(mk('b', '', x[0]), mk('small', '', `${Math.round(x[1])} cal, ${trim(x[2])} g protein`), mk('span', '', m ? `${trim(num(m.q) || 1)} added, tap for half more` : 'Add')); b.onclick = () => { const s = $('flist').scrollTop, i = [...$('flist').children].indexOf(b); eat(x[0], x.slice(1)); $('flist').scrollTop = s; $('flist').children[i]?.focus({ preventScroll: true }); }; return b; }));
  $('fown').open = !hit.length || $('fown').open;
}
$('fadd').onclick = () => { $('fq').value = ''; $('fown').open = false; $('fform').reset(); listFood(); $('foodbox').showModal(); }; $('fq').oninput = listFood; $('fclose').onclick = () => $('foodbox').close();
$('fform').onsubmit = (e) => { e.preventDefault(); eat($('fq').value.trim() || 'Something else', ['k', 'p', 'c', 'f'].map((k) => Math.max(0, +$('fo-' + k).value || 0))); $('fform').reset(); $('foodbox').close(); };
const GOALS = ['k', 'p', 'c', 'f', 'w', 'b', 'd'], BODY = ['w', 'a', 'ft', 'in', 's', 'bf'], lastWeight = () => { const d = Object.keys(days).filter((x) => num(days[x].weight) && x <= today()).sort().at(-1); return d ? days[d].weight : 0; };
function goalHints() {
  const lb = +$('bo-w').value || 0, b = +$('ai-b').value || 0, d = +$('ai-d').value || 0, k = +$('ai-k').value || (b && d ? b - d : 0);
  $('ai-hint').textContent = (lb ? `For protein, people who lift often aim for ${Math.round(lb / 2.205 * 1.2)} to ${Math.round(lb / 2.205 * 2)} g at your weight. ` : '') + 'Leave calories empty to use what you burn minus your deficit goal.';
  $('ai-low').textContent = k && k < 1200 ? 'That is under 1,200 calories a day. Talk to a doctor or dietitian before eating that little.' : d > 750 ? 'That is a large deficit. Many people aim for 250 to 500 a day.' : '';
}
function openGoals(deficit) { for (const k of GOALS) $('ai-' + k).value = num(prefs[k]) || (k === 'w' ? 8 : ''); const o = prefs.body && typeof prefs.body === 'object' ? prefs.body : {}; for (const k of BODY) $('bo-' + k).value = o[k] ?? (k === 's' ? 'f' : ''); $('bo-w').value = lastWeight() || o.w || ''; $('bo-say').textContent = ''; $('bodybox').open = !num(prefs.b); goalHints(); $('aims').showModal(); if (deficit) $('ai-b').focus(); else $('aims').scrollTop = 0; }
$('fset').onclick = () => openGoals(); $('dset').onclick = () => openGoals(true);
for (const k of ['ai-k', 'ai-b', 'ai-d', 'bo-w']) $(k).oninput = goalHints;
// Resting burn from body fat (Katch-McArdle) if given, else from height and age (Mifflin-St Jeor), times 1.2 for a day without exercise.
$('bo-go').onclick = () => {
  const v = (k) => +$('bo-' + k).value || 0, kg = v('w') / 2.2046, cm = (v('ft') * 12 + v('in')) * 2.54, bf = v('bf'); if (!kg || (!bf && (!v('ft') || !v('a')))) return void ($('bo-say').textContent = 'Add your weight, height and age, or your weight and body fat.');
  const day = Math.round((bf ? 370 + 21.6 * kg * (1 - bf / 100) : 10 * kg + 6.25 * cm - 5 * v('a') + ($('bo-s').value === 'm' ? 5 : -161)) * 1.2 / 10) * 10;
  $('ai-b').value = day; $('bo-say').textContent = `About ${big(day)} calories on a day without exercise. This is an estimate and can be off by a few hundred. Workouts are added on top.`; goalHints();
}; $('aclose').onclick = () => $('aims').close();
$('aform').onsubmit = (e) => { e.preventDefault(); if (!prefCol) return; prefs = { ...Object.fromEntries(GOALS.map((k) => [k, Math.max(0, +$('ai-' + k).value || 0)])), body: Object.fromEntries(BODY.map((k) => [k, k === 's' ? $('bo-s').value : +$('bo-' + k).value || ''])) }; $('aims').close(); render(); const d = { ...prefs }; save('prefs', () => prefCol.doc('main').set(d)); };

const turn = (n) => { const d = parse((dmonth ?? today().slice(0, 7)) + '-01'); d.setMonth(d.getMonth() + n); const k = iso(d).slice(0, 7); dmonth = k === today().slice(0, 7) ? null : k; renderDash(); };
$('dprev').onclick = () => turn(-1); $('dnext').onclick = () => turn(1);

// moving between days and views
const go = (n) => { const d = shift(shown ?? today(), n); shown = d === today() ? null : d; render(); };
$('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
// The back arrow returns to the page you came from, and always ends on today's list.
let trail = [], here = 'today';
$('goback').onclick = () => { if (here === 'today') { shown = null; render(); } else location.hash = trail.at(-1) ?? 'today'; };
function route() {
  const h = location.hash.slice(1), i = MONTHS.findIndex(([m]) => m.toLowerCase() === h);
  const v = i >= 0 ? 'world' : ['world', 'year', 'plan', 'dashboard'].includes(h) ? h : 'today';
  if (look !== (i >= 0 ? i : null)) { look = i >= 0 ? i : null; at = STEPS[i] ? 0 : 4; roll(); }
  for (const id of ['today', 'world', 'year', 'plan', 'dashboard']) $(id).hidden = id !== v;
  document.body.classList.toggle('home', v === 'today'); $('today').classList.toggle('parked', v === 'dashboard'); $('today').inert = v !== 'today';
  const name = i >= 0 ? h : v; if (name === 'today') trail = []; else if (name === trail.at(-1)) trail.pop(); else if (name !== here) trail.push(here);
  here = name;
  document.querySelectorAll('nav a').forEach((a) => a.dataset.v === (i >= 0 ? 'year' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
}
addEventListener('hashchange', () => { route(); render(); });
$('step').onclick = () => { at = (at + 1) % stepsOf(look).length; roll(); render(); };
$('jump').onchange = () => { at = +$('jump').value; roll(); render(); };
$('months').innerHTML = MONTHS.map(([m, t], i) => `<a class="month" href="#${m.toLowerCase()}"><svg viewBox="${RICH[i] ? '0 0 1304 640' : '0 0 320 190'}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${RICH[i] || WORLDS[i]}</svg><span class="m"><span>${m}</span><span class="c"></span></span><b>${t}</b></a>`).join('');
document.querySelectorAll('.month svg').forEach((svg, m) => {
  const steps = stepsOf(m), v = vars(steps[STEPS[m] ? { 0: 1, 1: 1, 2: 1, 11: 2 }[m] : 3][1]);
  setVars(svg, v);
});

async function connect() {
  const late = setTimeout(() => { slow = true; render(); }, 10000);
  const use = (n) => window.claude?.use ? window.claude.use(n) : Promise.resolve(null);
  const [db, user] = await Promise.all([use('db'), use('user')]);
  const id = await user?.id();
  if (!db || !id) { clearTimeout(late); fault = 'Your list can’t load here. Open this page while signed in.'; return render(); }
  col = db.collection('data/users/' + id);
  dayCol = db.collection('data/users/' + id + '/lists/days');
  goalCol = db.collection('data/users/' + id + '/lists/goals');
  db.doc('weather/glenshaw').onSnapshot((d) => {
    const w = d.exists ? d.data() : {}, name = { s: 'clear', p: 'partly', c: 'cloudy', f: 'fog', d: 'drizzle', r: 'rain', t: 'storm', l: 'flurries', n: 'snow' };
    outlook = Array.isArray(w.f) && typeof w.c === 'string' && Number.isFinite(w.start) ? w.f.map((f, i) => ({ t: w.start + i * 36e5, f, c: name[w.c[i]] })).filter((h) => h.c && Number.isFinite(h.f)) : [];
    render();
  }, () => {});   // without weather the scene simply stays clear
  prefCol = db.collection('data/users/' + id + '/lists/prefs');
  prefCol.onSnapshot((q) => { prefs = q.docs.find((d) => d.id === 'main')?.data() || {}; render(); }, () => {});   // without targets the dashboard shows plain totals
  const lost = () => { clearTimeout(late); tasksLive = daysLive = goalsLive = false; fault = 'The connection to your saved list was lost. Reopen this page to carry on.'; render(); };
  const ready = () => { if (tasksLive && daysLive) { clearTimeout(late); slow = false; } render(); };
  col.onSnapshot((q) => {
    tasks = q.docs.map((d) => ({ days: [], date: '', time: '', at: 0, created: '2000-01-01', ...d.data(), id: d.id })).filter((t) => typeof t.name === 'string' && Array.isArray(t.days) && typeof t.date === 'string' && typeof t.time === 'string' && (!t.steps || Array.isArray(t.steps)));
    if (!q.metadata.fromCache) tasksLive = true;
    ready(); follow();
  }, lost);
  goalCol.onSnapshot((q) => {
    goals = q.docs.map((d) => ({ name: '', aim: '', at: 0, ...d.data(), id: d.id })).sort((a, b) => a.at - b.at);
    if (!q.metadata.fromCache) goalsLive = true;
    render();
  }, lost);
  dayCol.onSnapshot((q) => {
    days = Object.fromEntries(q.docs.map((d) => [d.id, d.data()]));
    if (!q.metadata.fromCache) daysLive = true;
    ready(); follow();
  }, lost);
}
function start(kept) {
  route(); render(); connect().catch(() => { fault = 'Your list can’t load right now. Reopen this page to try again.'; render(); });
  if (kept?.draft) { openSheet(null, kept.draft); editing = kept.editing; $('sheettitle').textContent = editing ? 'Edit task' : 'Add a task'; $('del').hidden = !editing; }
  setInterval(render, 20000);   // clock, time of day and midnight
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => $('sheet').open ? { draft: read(), editing } : {});
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}

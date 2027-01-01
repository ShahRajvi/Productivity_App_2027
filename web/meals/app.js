{
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const apart = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const wd = (s) => parse(s).getDay(), monday = (d) => shift(d, -((wd(d) + 6) % 7));
const today = () => iso(new Date());
const nice = (s, o) => parse(s).toLocaleDateString('en-US', o);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const num = (x) => Number.isFinite(+x) ? Math.max(0, +x) : 0;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const { AISLES, FOOD, STAPLES, RECIPES } = window.MEALS;
const SLOT = { b: 'Breakfast', l: 'Lunch', d: 'Dinner', s: 'Snack' }, KIND = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snack' }, S4 = Object.keys(SLOT);
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4.500 4.500L19 7"/></svg>';

// The suggested weeks, Monday first. Nothing is saved until a meal is changed or ticked.
const DINNERS = [['dal', 'tikka', 'soyacurry', 'rajma', 'pizza', 'pavbhaji', 'makhani'], ['chilla', 'chanamasala', 'bhurji', 'palaktofu', 'bowl', 'noodles', 'pulao'], ['lobia', 'tikka', 'palakpaneer', 'khichdi', 'noodles', 'makhani', 'rajma']];
const MORNINGS = ['oats', 'besan', 'fruitbowl', 'toast', 'oats', 'poha', 'idli'], SNACKS = ['berryyogurt', 'roastedchana', 'applepb', 'berryyogurt', 'hummusveg', 'chaat', 'makhana'], LUNCHES = ['chanasalad', 'wrap', 'khichdi'];

// Saved privately for each person, under data/users/<id>/lists/:
//   days/<day>     { plan: { b|l|d|s: '' suggested, 'r:<recipe>', 'l:<recipe>' last night's leftovers, 't:<typed meal>', 'o' eating out, '-' skipped },
//                    done: { b|l|d|s: true }, prep: { <recipe>: true } cooked ahead that day }
//   shop/<monday>  { got: { <food>: amount bought }, extra: { <id>: name, '' once removed } }
//   recipes/<id>   the person's own { name, slots, mins, k, p, c, f, keeps, lines: [ingredients], steps: [] }; from a saved post also
//                  link, note, and for the grocery list buy: { <food>: amount } and also: [lines that match no food]
//   state/main     { people, auto: true when a new person on their own server asked for filled weeks, no: { <recipe>: true } not suggested any more }
let days = {}, shop = {}, mine = {}, state = {}, live = {}, cols = {}, embed = null, inset = false, fault = '', slow = false, view = 'today', toastTimer;
const KINDS = ['days', 'shop', 'recipes', 'state'], queue = {};
const ready = () => KINDS.every((k) => live[k]);
function save(key, job) {
  const p = (queue[key] || Promise.resolve()).then(job).then(() => { fault = ''; }, (e) => { fault = e?.code === 'quota_exceeded' ? 'There is no room to save more.' : 'That change was not saved. Please try again.'; }).then(render);
  queue[key] = p; return p;
}
const top = () => requestAnimationFrame(() => document.body.scrollIntoView({ block: 'start' }));
function box(id) { if (inset) { $(id).show(); top(); } else $(id).showModal(); $(id).scrollTop = 0; }   // inside Little Worlds a pop-up could open out of sight
function toast(text, back) { $('toast').hidden = false; $('toast').firstChild.textContent = text; $('undo').hidden = !back; $('undo').onclick = () => { $('toast').hidden = true; back(); }; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000); }
// Add `part` to a saved document, one level deep.
function patch(kind, id, part) {
  const all = { days, shop, state: { main: state } }[kind], had = id === 'main' ? Object.keys(state).length > 0 : id in all, next = { ...all[id] };
  for (const k in part) next[k] = typeof part[k] === 'object' ? { ...next[k], ...part[k] } : part[k];
  if (kind === 'state') state = next; else all[id] = next;
  render(); save(kind + id, () => had ? cols[kind].doc(id).update(part) : cols[kind].doc(id).set(part));
}
const people = () => Math.min(12, Math.max(1, Math.round(num(state.people)) || 2));

// ---- what is planned
const book = (id) => Object.hasOwn(RECIPES, id) ? RECIPES[id] : Object.hasOwn(mine, id) ? mine[id] : null;
const everything = () => [...Object.values(mine), ...Object.values(RECIPES)];
const noThanks = (id) => state.no?.[id] === true;
const raw = (d, s) => { const v = days[d]?.plan?.[s]; return typeof v === 'string' ? v : ''; };
const ate = (d, s) => days[d]?.done?.[s] === true;
function choose(id, s, n) {
  if (!noThanks(id)) return id;
  const rest = Object.values(RECIPES).filter((r) => r.slots.includes(s) && !noThanks(r.id)); return rest.length ? rest[((n % rest.length) + rest.length) % rest.length].id : '';
}
// On your own server a new person's weeks stay empty until they ask for suggestions.
const fills = () => !window.LW_FRESH || state.auto === true;
function suggested(d, s) {
  if (!fills()) return '-';
  const n = apart('2027-01-04', d), day = ((n % 7) + 7) % 7, wk = Math.floor(n / 7);
  if (s === 'l') { const last = meal(shift(d, -1), 'd'); if (last.r?.keeps && last.r.slots.includes('l')) return 'l:' + last.r.id; }
  const id = choose(s === 'd' ? DINNERS[((wk % 3) + 3) % 3][day] : s === 'b' ? MORNINGS[day] : s === 's' ? SNACKS[day] : LUNCHES[((n % 3) + 3) % 3], s, n);
  return id ? 'r:' + id : '-';
}
// { v: the saved form, name, r: its recipe, left: leftovers }
function meal(d, s) {
  const read = (v) => { const id = v.slice(2), r = /^[rl]:/.test(v) ? book(id) : null; return r ? { v, r, name: r.name, left: v[0] === 'l' } : v.startsWith('t:') && id ? { v, name: id } : v === 'o' ? { v, name: 'Eating out' } : v === '-' ? { v, name: 'Nothing planned' } : null; };
  const m = read(raw(d, s));
  if (m && !(m.left && !ate(d, s) && meal(shift(d, -1), 'd').r !== m.r)) return m;   // leftovers need last night's dinner to still be that one
  return read(suggested(d, s));
}
const setMeal = (d, s, v) => patch('days', d, { plan: { [s]: v }, ...(ate(d, s) ? { done: { [s]: false } } : {}) });
function change(list, text) {   // [[day, slot, value]], with one undo for all of them
  const was = list.map(([d, s]) => [d, s, raw(d, s), ate(d, s)]); list.forEach((x) => setMeal(...x));
  toast(text, () => was.forEach(([d, s, v, a]) => patch('days', d, { plan: { [s]: v }, done: { [s]: a } })));
}
const eat = (d, s) => { const on = !ate(d, s); patch('days', d, { done: { [s]: on }, ...(on ? { plan: { [s]: meal(d, s).v } } : {}) }); };
const dayName = (d) => d === today() ? 'today' : d === shift(today(), 1) ? 'tomorrow' : nice(d, { weekday: 'long', month: 'short', day: 'numeric' });
// What gets cooked on a day, and how many servings each person's share comes to.
const cooked = (d) => S4.map((s) => { const m = meal(d, s); return m.r && !m.left ? { s, r: m.r, times: s === 'd' && (() => { const n = meal(shift(d, 1), 'l'); return n.left && n.r === m.r; })() ? 2 : 1 } : null; }).filter(Boolean);

// ---- amounts
const frac = (x, up) => { let q = up ? Math.ceil(x * 4 - .01) / 4 : x; let w = Math.floor(q + .04); const r = q - w, F = [[0, ''], [.125, '⅛'], [.25, '¼'], [.333, '⅓'], [.5, '½'], [.667, '⅔'], [.75, '¾']]; const f = F.reduce((a, b) => Math.abs(b[0] - r) < Math.abs(a[0] - r) ? b : a)[1]; return (w ? w : '') + f || '⅛'; };
function amount(id, n, buying) {
  const [, , u] = FOOD[id];
  if (u === 'g') { const oz = n / 28.35, g = Math.round(n / 5) * 5; return oz >= 16 ? `${(buying ? Math.ceil(oz / 1.6 - .05) / 10 : Math.round(oz / 1.6) / 10)} lb (${g} g)` : `${Math.max(1, buying ? Math.ceil(oz - .2) : Math.round(oz))} oz (${g} g)`; }
  if (u === 'pc') { if (buying) return String(Math.ceil(n - .05)); if (['cilantro', 'mint'].includes(id)) return n < .75 ? 'a handful' : plural(Math.round(n), 'bunch').replace(/bunchs$/, 'bunches'); const q = Math.max(.5, Math.round(n * 2) / 2); return frac(q); }
  if (u === 'tbsp' && n < 4) return frac(n, buying) + ' tbsp';
  const c = u === 'tbsp' ? n / 16 : n; return `${frac(c, buying)} ${c > 1.05 ? 'cups' : 'cup'}`;
}

// ---- drawing: a steel thali that fills up as the day's meals are ticked
const THALI = (on) => {
  const bowl = (x, y, r, full, id, food, extra = '') => `<g transform="translate(${x} ${y})"><ellipse cx="4" cy="7" rx="${r + 3}" ry="${r + 1}" fill="#6E7F8C" opacity=".35"/><circle r="${r}" fill="url(#rim)"/><circle r="${r - 5}" fill="#A9B7C0"/><circle r="${r - 6}" cy="1.500" fill="#C6D0D6"/>${`<clipPath id="k${id}"><circle r="${r - 6}"/></clipPath><g clip-path="url(#k${id})" opacity="${full ? 1 : .26}"><circle r="${r}" fill="${food}"/><path d="M${-r} ${r * .25}Q0 ${r * .9} ${r} ${r * .1}V${r}H${-r}Z" fill="#3A2A20" opacity=".12"/>${extra}</g>`}</g>`;
  const leaf = (x, y, a) => `<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0Q5-6 11 0 5 5 0 0Z" fill="#5E8A62"/>`;
  const flower = (x, y, r, c, m) => `<g transform="translate(${x} ${y})">${Array.from({ length: 10 }, (_, i) => `<ellipse transform="rotate(${i * 36}) translate(0 ${-r * .62})" rx="${r * .3}" ry="${r * .42}" fill="${c}"/>`).join('')}<circle r="${r * .5}" fill="${m}"/></g>`;
  return `<defs><linearGradient id="cloth" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:light-dark(#DCE6E4,#3B5266)"/><stop offset="1" style="stop-color:light-dark(#BFD0D3,#2A3C52)"/></linearGradient><linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6F9FA"/><stop offset="1" stop-color="#93A3AE"/></linearGradient><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9EEF0"/><stop offset="1" stop-color="#B9C5CC"/></linearGradient></defs>
  <rect width="400" height="270" fill="url(#cloth)"/>${[0, 1].map((j) => `<g transform="translate(0 ${j ? 256 : 14})">${Array.from({ length: 21 }, (_, i) => `<g transform="translate(${i * 20} 0)"><path d="M0-7Q6 0 0 7-6 0 0-7Z" fill="#7F9FB0"/><circle cx="10" r="1.800" fill="#C98F7B"/></g>`).join('')}</g>`).join('')}
  <ellipse cx="207" cy="146" rx="116" ry="112" fill="#5D7080" opacity=".28"/><circle cx="200" cy="135" r="113" fill="url(#rim)"/><circle cx="200" cy="135" r="105" fill="#9FAFB9"/><circle cx="200" cy="136" r="103" fill="url(#plate)"/>
  ${bowl(152, 86, 33, on.b, 'b', '#EFE6D4', '<circle cx="-9" cy="-6" r="6" fill="#4F5F96"/><circle cx="2" cy="-12" r="5" fill="#5E6BA3"/><circle cx="7" cy="-1" r="6.500" fill="#B4566A"/><circle cx="-4" cy="6" r="5" fill="#4F5F96"/>')}
  ${bowl(232, 74, 35, on.l, 'l', '#D9A03F', `<path d="M-16-4Q-4-14 10-8" fill="none" stroke="#F1D38A" stroke-width="3" stroke-linecap="round"/><circle cx="8" cy="8" r="3" fill="#A9482F"/>${leaf(-10, 6, -20)}${leaf(2, -2, 30)}`)}
  ${bowl(272, 146, 26, on.s, 's', '#EDE3CF', '<circle cx="-7" cy="-5" r="5" fill="#C9995A"/><circle cx="4" cy="-7" r="5" fill="#B9864A"/><circle cx="8" cy="4" r="5" fill="#C9995A"/><circle cx="-4" cy="6" r="5" fill="#D3A768"/>')}
  <g opacity="${on.d ? 1 : .3}"><g transform="translate(168 172)"><ellipse cx="3" cy="6" rx="50" ry="41" fill="#6E7F8C" opacity=".35"/><ellipse rx="50" ry="41" fill="#D9B27C"/><ellipse cx="-2" cy="-2" rx="46" ry="37" fill="#E8C893"/><g fill="#B98650" opacity=".7"><ellipse cx="-18" cy="-12" rx="6" ry="4"/><ellipse cx="12" cy="-18" rx="4" ry="3"/><ellipse cx="22" cy="6" rx="6" ry="4"/><ellipse cx="-8" cy="14" rx="5" ry="3.500"/><ellipse cx="-30" cy="6" rx="3" ry="3"/></g></g><g transform="translate(236 196)"><path d="M-22 6Q-20-16 2-15 24-14 24 4 18 18 0 17-18 17-22 6Z" fill="#5F8F5B"/><path d="M-22 6Q-10 14 24 4 18 18 0 17-18 17-22 6Z" fill="#456F48"/><rect x="-10" y="-8" width="11" height="10" rx="2" fill="#F7F0E0" transform="rotate(-12)"/><rect x="5" y="-4" width="10" height="9" rx="2" fill="#F7F0E0" transform="rotate(18)"/></g></g><g transform="translate(352 190) rotate(8)"><ellipse cx="3" cy="-38" rx="12" ry="18" fill="#5D7080" opacity=".25"/><path d="M-2.500-24H2.500L4 48Q0 54-4 48Z" fill="#AEBBC4"/><ellipse cy="-40" rx="11.500" ry="18" fill="url(#rim)"/><ellipse cy="-39" rx="8" ry="14" fill="#A3B2BC"/></g>
  ${flower(44, 214, 23, '#E0A347', '#C47E2C')}${flower(78, 234, 14, '#D9825E', '#B75F43')}${leaf(16, 236, 40)}${leaf(60, 200, -50)}
  <g transform="translate(352 74)"><ellipse cx="4" cy="8" rx="27" ry="25" fill="#5D7080" opacity=".28"/><circle r="25" fill="url(#rim)"/><circle r="20" fill="#8FB0BF"/><path d="M-13-5Q-4-13 8-10" fill="none" stroke="#E4F0F4" stroke-width="3" stroke-linecap="round"/></g>`;
};

// ---- today
function tickRow(on, go, label) { const b = el('button', 'tick'), i = el('i'); i.innerHTML = TICK; b.append(i); b.setAttribute('aria-pressed', on); if (label) b.setAttribute('aria-label', label); b.disabled = !ready(); b.onclick = go; return b; }
// Cooking ahead on Sunday covers Monday to Thursday.
const prepList = (d) => { const seen = new Map(); for (let i = 1; i <= 4; i++) for (const { r } of cooked(shift(d, i))) if (r.ahead && !seen.has(r.ahead)) seen.set(r.ahead, r); return [...seen.values()]; };
const prepped = (d) => { const p = prepList(d); return p.length > 0 && p.every((r) => days[d]?.prep?.[r.id] === true); };
function soaks(d) {
  const out = {}, n = shift(d, 1);
  for (const { r, times } of cooked(n)) if (r.soak && ![0, 1, 2, 3, 4].some((k) => days[shift(d, -k)]?.prep?.[r.id] === true)) { if (r.soak === 'oats') { out.oats = 'Make the overnight oats for tomorrow.'; continue; } const a = r.ing.find(([i]) => i === r.soak); if (a) out[r.soak] = `Soak ${amount(r.soak, a[1] * people() * times)} of ${FOOD[r.soak][0].replace(/^Dried /, '').replace(/^\w(?=\w* )/, (x) => x.toLowerCase())} for tomorrow.`; }
  return Object.values(out);
}
const about = (m) => [m.left ? 'leftovers' : m.r?.mins ? m.r.mins + ' min' : '', num(m.r?.p) ? num(m.r.p) + ' g protein' : ''].filter(Boolean).join(', ');
function renderToday() {
  begin[0].hidden = !ready() || fills();
  const d = today(), all = S4.map((s) => [s, meal(d, s)]), real = all.filter(([, m]) => m.v !== '-'), done = real.filter(([s]) => ate(d, s)).length;
  $('thali').innerHTML = THALI(Object.fromEntries(S4.map((s) => [s, ate(d, s)]))); $('thali').setAttribute('aria-label', `Your thali: ${done} of ${real.length} meals eaten`);
  $('count').textContent = !ready() ? 'Today’s meals' : real.length && done === real.length ? 'A good day of eating' : 'Today’s meals';
  const p = Math.round(all.reduce((a, [, m]) => a + num(m.r?.p), 0)); $('left').textContent = ready() && p ? `About ${p} g protein planned` : '';
  const so = ready() ? soaks(d) : []; $('soak').hidden = !so.length; $('soak').textContent = 'Tonight: ' + so.join(' ');
  const focus = document.activeElement?.dataset?.id;
  $('lists').replaceChildren(...(ready() ? all : []).map(([s, m]) => {
    const r = el('div', 'meal' + (ate(d, s) ? ' did' : '')), see = el('button', 'see'), more = el('button', 'more'), t = tickRow(ate(d, s), () => eat(d, s), `${SLOT[s]} eaten: ${m.name}`);
    t.dataset.id = s; if (m.v === '-') t.style.visibility = 'hidden';
    see.append(el('b', '', m.name), el('small', '', [SLOT[s], about(m)].filter(Boolean).join(', '))); see.onclick = () => m.r ? openRecipe(m.r, d, s) : openMenu(d, s);
    more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'; more.setAttribute('aria-label', 'Change ' + SLOT[s].toLowerCase()); more.onclick = () => openMenu(d, s);
    r.append(t, see, more); return r;
  }));
  if (focus) $('lists').querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  const pl = ready() && wd(d) === 0 ? prepList(d) : []; $('prep').hidden = !pl.length;
  $('preps').replaceChildren(...pl.map((r) => { const on = days[d]?.prep?.[r.id] === true, b = tickRow(on, () => patch('days', d, { prep: { [r.id]: !on } })); b.append(el('b', '', r.ahead)); return b; }));
}

// ---- week
let first = '', dayPick = null;
const begin = ['today', 'week'].map((v) => {   // the choice a new person gets, on both pages
  const box = el('div', 'begin'), b = el('button', 'main', 'Fill my weeks'); box.hidden = true;
  box.append(el('p', 'soft', 'Pick dishes from Recipes, or let the app fill every week with vegetarian meals you can swap.'), b);
  b.onclick = () => { patch('state', 'main', { auto: true }); toast('Your weeks are filled in', () => patch('state', 'main', { auto: false })); };
  (v === 'today' ? $('lists').parentNode : $('week')).insertBefore(box, $(v === 'today' ? 'lists' : 'grid')); return box;
});
const quit = el('button', 'quiet', 'Stop filling my weeks'); quit.hidden = true; $('week').append(quit);
quit.onclick = () => { patch('state', 'main', { auto: false }); toast('Only the meals you picked or ate are kept', () => patch('state', 'main', { auto: true })); };
function renderWeek() {
  begin[1].hidden = !ready() || fills(); quit.hidden = !window.LW_FRESH || !ready() || !fills();
  const t = today(), mon = first || monday(t); $('range').textContent = `${nice(mon, { month: 'short', day: 'numeric' })} to ${nice(shift(mon, 6), { month: 'short', day: 'numeric' })}`;
  $('back').hidden = mon === monday(t); $('mix').hidden = shift(mon, 6) < t || !fills(); $('mix').disabled = !ready(); $('mix').textContent = mon === monday(t) ? 'Mix up this week' : 'Mix up the week';
  $('grid').replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const d = shift(mon, i), c = el('section', 'day' + (d === t ? ' now' : d < t ? ' past' : '')), h = el('h2', '', nice(d, { weekday: 'long' })), list = el('div', 'items'); h.append(el('span', '', nice(d, { month: 'short', day: 'numeric' }))); if (d === t) h.append(el('small', '', 'Today'));
    if (ready()) for (const s of S4) {
      const m = meal(d, s); if (d < t && !ate(d, s)) continue;   // past days show what was eaten
      const b = el('button', 'spot' + (ate(d, s) ? ' did' : '') + (m.v === '-' ? ' off' : '')); b.append(el('small', '', SLOT[s] + (m.left ? ', leftovers' : ate(d, s) ? ', eaten' : '')), el('b', '', m.name)); b.onclick = () => openMenu(d, s); list.append(b);
    }
    c.append(h, list); if (ready() && !list.children.length) c.append(el('p', 'soft', 'Nothing ticked')); return c;
  }));
}
$('prev').onclick = () => { first = shift(first || monday(today()), -7); render(); }; $('next').onclick = () => { first = shift(first || monday(today()), 7); render(); }; $('back').onclick = () => { first = ''; render(); };
$('mix').onclick = () => {
  const mon = first || monday(today()), list = [], used = new Set();
  for (let i = 0; i < 7; i++) { const d = shift(mon, i); if (d < today()) continue; for (const s of ['b', 'd', 's']) { const m = meal(d, s); if (ate(d, s) || !m.r) continue; const ok = everything().filter((r) => r.slots.includes(s) && !noThanks(r.id) && r !== m.r), pool = ok.filter((r) => !used.has(s + r.id)), from = pool.length ? pool : ok; if (!from.length) continue; const r = from[Math.floor(Math.random() * from.length)]; used.add(s + r.id); list.push([d, s, 'r:' + r.id]); } }
  if (list.length) change(list, 'New meals for the week'); else toast('There is nothing left to change this week');
};

// ---- change one meal
let at = null;
function openMenu(d, s) {
  at = [d, s]; const m = meal(d, s), past = d < today(); $('m-name').textContent = m.name; $('m-at').textContent = [`${SLOT[s]}, ${dayName(d)}`, about(m)].filter(Boolean).join(', ');
  $('m-see').hidden = !m.r; $('m-move').hidden = past || ate(d, s) || m.left; $('m-days').hidden = true; $('m-out').hidden = m.v === 'o'; $('m-off').hidden = m.v === '-'; $('m-auto').hidden = !raw(d, s) || ate(d, s) || raw(d, s) === suggested(d, s) || !fills();
  box('menu');
}
$('m-close').onclick = () => $('menu').close();
$('m-see').onclick = () => { $('menu').close(); openRecipe(meal(...at).r, ...at); };
const say = (d, s) => `${SLOT[s]} ${dayName(d)}`;
$('m-out').onclick = () => { $('menu').close(); change([[...at, 'o']], `${say(...at)}: eating out`); }; $('m-off').onclick = () => { $('menu').close(); change([[...at, '-']], `${say(...at)}: skipped`); };
$('m-auto').onclick = () => { $('menu').close(); const s = suggested(...at); change([[...at, '']], `Back to ${book(s.slice(2))?.name || 'the suggestion'}`); };
$('m-pick').onclick = () => { $('menu').close(); openPick(...at); };
function dayButtons(start, n, go, off) { return Array.from({ length: n }, (_, i) => { const d = shift(start, i), b = el('button'); b.type = 'button'; b.append(el('span', '', nice(d, { weekday: 'short' })), el('b', '', +d.slice(8))); b.setAttribute('aria-label', nice(d, { weekday: 'long', month: 'long', day: 'numeric' })); b.disabled = !!off?.(d); b.onclick = () => go(d); return b; }); }
$('m-move').onclick = () => {
  const [d, s] = at, t = today(), start = monday(d) < t ? t : monday(d); $('m-days').hidden = !$('m-days').hidden;
  $('m-days').replaceChildren(...dayButtons(start, 7, (x) => { $('menu').close(); const a = meal(d, s), b = meal(x, s); change([[d, s, b.left ? '' : b.v], [x, s, a.v]], `${a.name} is now ${dayName(x)}`); }, (x) => x === d || ate(x, s)));
};
function openPick(d, s) {
  at = [d, s]; $('k-title').textContent = say(d, s); $('k-name').value = ''; const now = meal(d, s), last = meal(shift(d, -1), 'd'), use = (v, n) => { $('pick').close(); change([[d, s, v]], `${say(d, s)}: ${n}`); };
  const row = (r, v, extra) => { const b = el('button', 'sys'); b.append(el('b', '', extra || r.name), el('small', '', extra ? r.name : about({ r }))); b.onclick = () => use(v, r.name); return b; };
  const list = everything().filter((r) => r.slots.includes(s) && !noThanks(r.id) && (r !== now.r || now.left)).sort((a, b) => num(b.p) - num(a.p));
  $('k-list').replaceChildren(...(s === 'l' && last.r && !now.left ? [row(last.r, 'l:' + last.r.id, 'Last night’s leftovers')] : []), ...list.map((r) => row(r, 'r:' + r.id))); box('pick');
}
$('k-close').onclick = () => $('pick').close();
$('k-form').onsubmit = (e) => { e.preventDefault(); const n = $('k-name').value.trim().slice(0, 70); if (!n) return; $('pick').close(); const r = everything().find((x) => x.name.toLowerCase() === n.toLowerCase()); change([[...at, r ? 'r:' + r.id : 't:' + n]], `${say(...at)}: ${n}`); };

// ---- groceries
let which = null;
const shopWeek = () => shift(monday(today()), (which ?? (wd(today()) % 6 === 0 ? 1 : 0)) * 7);   // from Saturday, shop for next week
function needs(mon) {
  const n = people(), out = {}, own = {};
  for (let i = 0; i < 7; i++) { const d = shift(mon, i); if (d < today()) continue; for (const { s, r, times } of cooked(d)) if (!ate(d, s)) { if (r.ing) for (const [f, a] of r.ing) out[f] = (out[f] || 0) + a * n * times; else { for (const f in r.buy || {}) out[f] = (out[f] || 0) + r.buy[f] * n * times; for (const l of (r.buy ? r.also : r.lines) || []) { const k = r.id + l; own[k] = { r, l, x: (own[k]?.x || 0) + n * times }; } } } }
  return { out, own: Object.values(own) };
}
function renderShop() {
  const mon = shopWeek(), next = mon !== monday(today()), doc = shop[mon] || {}, { out, own } = needs(mon), n = people();
  $('g-this').setAttribute('aria-pressed', !next); $('g-next').setAttribute('aria-pressed', next); $('p-n').textContent = n; $('p-less').disabled = n < 2 || !ready(); $('p-more').disabled = n > 11 || !ready(); $('staples').textContent = `Check you still have: ${STAPLES}.`;
  const got = (k) => num(doc.got?.[k]), row = (k, name, need, text) => { const on = got(k) >= need - .001, b = tickRow(on, () => patch('shop', mon, { got: { [k]: on ? 0 : need } })), w = el('span'); w.append(el('b', '', name), el('small', '', text + (!on && got(k) ? ', need more' : ''))); b.append(w); b.dataset.id = k; b.done = on; return b; };
  const sets = Object.entries(AISLES).map(([a, t]) => [t, Object.keys(FOOD).filter((f) => out[f] && FOOD[f][1] === a).map((f) => row(f, FOOD[f][0], Math.round(out[f] * 1000) / 1000, amount(f, out[f], true)))]);
  sets.push(['For your own recipes', own.map(({ r, l, x }) => row('own-' + r.id + '-' + l.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60), l, x, `for ${plural(x, 'serving')}`))]);
  const extra = Object.entries(doc.extra || {}).filter(([, v]) => typeof v === 'string' && v);
  sets.unshift(['Also needed', extra.map(([k, v]) => { const b = row(k, v, 1, ''), w = el('div', 'ch'), x = el('button', 'more', '×'); x.setAttribute('aria-label', 'Remove ' + v); x.onclick = () => { patch('shop', mon, { extra: { [k]: '' } }); toast(`Removed ${v}`, () => patch('shop', mon, { extra: { [k]: v } })); }; b.style.border = 0; w.append(b, x); w.done = b.done; return w; })]);
  const rows = sets.flatMap(([, x]) => x), left = rows.filter((x) => !x.done).length;
  $('g-left').textContent = !ready() ? '' : !rows.length ? 'Nothing to buy for this week.' : left ? `${left} of ${rows.length} left to buy, for ${next ? `${nice(mon, { month: 'short', day: 'numeric' })} to ${nice(shift(mon, 6), { month: 'short', day: 'numeric' })}` : 'the rest of this week'}` : 'Everything is in the bag.';
  const focus = document.activeElement?.dataset?.id;
  $('g-list').replaceChildren(...(ready() ? sets : []).filter(([, x]) => x.length).map(([t, x]) => { const s = el('section'); s.append(el('h2', '', t), ...x.sort((a, b) => a.done - b.done)); return s; }));
  if (focus) $('g-list').querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
$('g-this').onclick = () => { which = 0; render(); }; $('g-next').onclick = () => { which = 1; render(); };
$('p-less').onclick = () => patch('state', 'main', { people: people() - 1 }); $('p-more').onclick = () => patch('state', 'main', { people: people() + 1 });
$('g-form').onsubmit = (e) => { e.preventDefault(); const v = $('g-name').value.trim().slice(0, 60); if (!v || !ready()) return; $('g-name').value = ''; patch('shop', shopWeek(), { extra: { ['x' + newId()]: v } }); };

// ---- recipes
let kind = '', editing = null, open = null;
$('r-slots').append(...[['', 'All'], ...S4.map((s) => [s, s === 's' ? 'Snacks' : SLOT[s]])].map(([k, t]) => { const b = el('button', '', t); b.dataset.k = k; b.onclick = () => { kind = k; render(); }; return b; }));
$('r-find').oninput = () => renderRecipes();
const holds = (r, q) => (r.name + ' ' + (r.ing ? r.ing.map(([i]) => FOOD[i][0]).join(' ') : (r.lines || []).join(' '))).toLowerCase().includes(q);
function renderRecipes() {
  const q = $('r-find').value.trim().toLowerCase(), list = everything().filter((r) => (!kind || r.slots.includes(kind)) && holds(r, q));
  for (const b of $('r-slots').children) b.setAttribute('aria-pressed', b.dataset.k === kind); $('r-add').disabled = $('r-saved').disabled = !ready();
  $('r-list').replaceChildren(...(list.length ? list.map((r) => { const b = el('button', 'sys'); b.append(el('b', '', r.name), el('small', '', [about({ r }), mine[r.id] ? 'yours' : '', noThanks(r.id) ? 'not suggested' : ''].filter(Boolean).join(', '))); b.onclick = () => openRecipe(r); return b; }) : [el('p', 'soft', 'No recipe matches that.')]));
}
function openRecipe(r, d, s) {
  open = r; const own = r.id in mine, m = d && meal(d, s), x = d && !m.left ? cooked(d).find((y) => y.s === s)?.times || 1 : 1, n = people() * x;
  $('c-name').textContent = r.name; $('c-facts').textContent = [r.mins ? r.mins + ' min' : '', num(r.k) ? `about ${num(r.k)} calories` : '', num(r.p) ? `${num(r.p)} g protein` : ''].filter(Boolean).join(', ') + (num(r.k) || num(r.p) ? ' a serving' : '') + (own && r.note ? '. ' + r.note : '');
  $('c-soak').hidden = !r.soak; $('c-soak').textContent = r.soak === 'oats' ? 'Make this the night before.' : r.soak ? `Soak the ${FOOD[r.soak][0].toLowerCase().replace(/^dried /, '')} the night before.` : '';
  $('c-for').textContent = own ? 'Ingredients for one serving' : `Ingredients for ${people()}` + (x > 1 ? ', plus lunch tomorrow' : '');
  $('c-ing').replaceChildren(...(r.ing || (r.lines || []).map((l) => [null, l])).map(([i, a]) => { const li = el('li'); li.append(el('span', '', i ? FOOD[i][0].replace(/, (1-inch pieces|bunches|heads)$/, '') : a)); if (i) li.append(el('span', '', amount(i, a * n) + (i === 'ginger' ? ' inch' : ''))); return li; })); $('c-for').hidden = !$('c-ing').children.length;
  $('c-steps').replaceChildren(...(r.steps || []).map((t) => el('li', '', t))); $('c-how').hidden = !$('c-steps').children.length;
  $('c-put').hidden = !!d || !ready(); $('c-slot').replaceChildren(...S4.filter((k) => r.slots.includes(k)).map((k) => new Option(SLOT[k], k)));
  $('c-days').replaceChildren(...dayButtons(today(), 14, (y) => { const k = $('c-slot').value; $('recipe').close(); change([[y, k, 'r:' + r.id]], `${say(y, k)}: ${r.name}`); }));
  const post = own && /^https:\/\//.test(r.link || ''); $('c-link').hidden = !post; if (post) $('c-link').href = r.link; else $('c-link').removeAttribute('href');
  $('c-edit').hidden = !own; $('c-no').hidden = own || !ready(); $('c-no').textContent = noThanks(r.id) ? 'Suggest this again' : 'Stop suggesting this'; box('recipe'); $('c-name').focus();
}
$('c-close').onclick = () => $('recipe').close();
$('c-no').onclick = () => { const r = open, on = !noThanks(r.id), set = (v) => patch('state', 'main', { no: { [r.id]: v } }); $('recipe').close(); set(on); toast(on ? `${r.name} won’t be suggested` : `${r.name} can be suggested again`, () => set(!on)); };
$('c-edit').onclick = () => { $('recipe').close(); openSheet(open); };
$('f-slots').innerHTML = S4.map((s) => `<label class="check"><input type="checkbox" id="f-${s}-on">${SLOT[s]}</label>`).join('');
function openSheet(r) {
  editing = r; $('s-title').textContent = r ? 'Edit recipe' : 'Add a recipe'; $('del').hidden = !r; $('err').textContent = ''; $('f-name').value = r?.name || ''; S4.forEach((s) => { $(`f-${s}-on`).checked = r ? r.slots.includes(s) : s === 'd'; });
  $('f-ing').value = (r?.lines || []).join('\n'); $('f-steps').value = (r?.steps || []).join('\n'); for (const k of ['mins', 'k', 'p']) $('f-' + k).value = r?.[k] || ''; $('f-keeps').checked = !!r?.keeps; box('sheet');
}
$('r-add').onclick = () => openSheet(null); $('cancel').onclick = () => $('sheet').close();
const putRecipe = (r) => { const { id, ...x } = r; mine = { ...mine, [id]: r }; render(); save('recipes' + id, () => cols.recipes.doc(id).set(x)); };
const dropRecipe = (r) => { const { [r.id]: _, ...rest } = mine; mine = rest; render(); save('recipes' + r.id, () => cols.recipes.doc(r.id).delete()); };
$('form').onsubmit = (e) => {
  e.preventDefault(); const name = $('f-name').value.trim(), slots = S4.filter((s) => $(`f-${s}-on`).checked).join(''), lines = (id, n) => $(id).value.split('\n').map((x) => x.trim().slice(0, n)).filter(Boolean).slice(0, 40);
  if (!name) return void ($('err').textContent = 'Give the recipe a name.'); if (!slots) return void ($('err').textContent = 'Pick at least one meal it is good for.');
  const r = { c: 0, f: 0, ...editing, id: editing?.id || newId(), name, slots, keeps: $('f-keeps').checked, lines: lines('f-ing', 80), steps: lines('f-steps', 400) }; for (const k of ['mins', 'k', 'p']) r[k] = Math.round(num($('f-' + k).value));
  if (r.buy && String(r.lines) !== String(editing.lines)) { delete r.buy; delete r.also; }   // the amounts no longer match
  $('sheet').close(); putRecipe(r); toast(`Saved ${name}`);
};
$('del').onclick = () => { const r = editing; $('sheet').close(); dropRecipe(r); toast(`Deleted ${r.name}`, () => putRecipe(r)); };

// ---- recipes from saved Instagram posts
const foods = (b) => Object.fromEntries(Object.entries(b && typeof b === 'object' ? b : {}).filter(([f, a]) => Object.hasOwn(FOOD, f) && +a > 0 && +a < 2000).map(([f, a]) => [f, +a]));
const strings = (a, n) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 40).map((x) => x.trim().slice(0, n));
window.SAVED({
  open: $('r-saved'), title: 'Bring in saved recipes', one: 'recipe', many: 'recipes', box, also: 'Put them in my plan for the next few days',
  known: () => everything().map((r) => r.name),
  ask: `Turn these saved recipe posts into recipes for an Indian vegetarian household that eats dairy but no eggs, meat or fish. If a recipe uses eggs, gelatin, meat or fish, swap them for something that works in that dish and say what you swapped in "note". Leave out workouts and anything that is not a recipe.
Each item: {"name": short plain name, "slots": letters it suits, from b breakfast, l lunch, d dinner, s snack, "mins": total minutes, "keeps": true if it is good as leftovers the next day, "lines": ingredients with amounts for ONE serving as strings, "buy": {food id: amount for one serving}, "also": the ingredient lines with no matching food id, leaving out salt, oil and dry spices, "steps": short steps in your own words, "k": calories, "p": protein g, "c": carbs g, "f": fat g, estimated for one serving, "note": what you swapped or had to guess, or "", "link": the post's link or ""}.
Food ids and their units (pc is a count, g is grams): ${Object.entries(FOOD).map(([k, [n, , u]]) => `${k} (${n}, ${u})`).join('; ')}.`,
  read: (x) => { const name = typeof x.name === 'string' ? x.name.trim().slice(0, 70) : '', slots = S4.filter((s) => String(x.slots || '').includes(s)).join('') || 'd', lines = strings(x.lines, 80), n = (v, m) => Math.min(m, Math.round(num(v))); return name && lines.length ? { name, slots, mins: n(x.mins, 600), keeps: x.keeps === true, k: n(x.k, 3000), p: n(x.p, 300), c: n(x.c, 500), f: n(x.f, 300), lines, buy: foods(x.buy), also: strings(x.also, 80), steps: strings(x.steps, 400) } : null; },
  tell: (r) => [[...r.slots].map((s) => SLOT[s]).join(', '), about({ r })].filter(Boolean).join(', '),
  muse: (doc) => `Go through the recipes I saved on Instagram. Add each one to the end of my Google Doc called “${doc}”, unless it is already there. For each recipe write its name, the link to the post, how many it serves, the ingredients with amounts, and the steps. If the post leaves something out, say so instead of guessing. Do not change anything already in the doc.`,
  add(items, also) {
    const made = items.map((r) => ({ ...r, id: newId() })), put = [], taken = new Set(); made.forEach(putRecipe);
    if (also) for (const r of made) { const s = ['d', 'l', 'b', 's'].find((x) => r.slots.includes(x)); for (let i = 1; i < 21; i++) { const d = shift(today(), i); if (raw(d, s) || taken.has(d + s)) continue; taken.add(d + s); setMeal(d, s, 'r:' + r.id); put.push([d, s, r]); break; } }
    toast(put.length === 1 ? `${put[0][2].name} is planned for ${dayName(put[0][0])}` : `${plural(made.length, 'recipe')} added${put.length ? ` and planned, starting ${dayName(put[0][0])}` : ''}`, () => { put.forEach(([d, s]) => setMeal(d, s, '')); made.forEach(dropRecipe); });
  }
});

// ---- the link to Little Worlds: which meals were eaten, their estimated numbers for the food log, and what is planned for the coming week
let told = '';
function tell() {
  if (!embed || !ready()) return;
  const to = today(), from = shift(to, -13), out = {}, food = {}, names = {};
  for (let d = from; d <= to; d = shift(d, 1)) {
    const x = {}, f = {}; for (const s of S4) if (ate(d, s)) { const m = meal(d, s); if (m.v !== 'o' && m.v !== '-') x[KIND[s]] = true; if (m.r && num(m.r.k)) f[KIND[s]] = { n: m.name, k: num(m.r.k), p: num(m.r.p), c: num(m.r.c), f: num(m.r.f) }; }
    if (prepped(d)) x.prep = true; if (Object.keys(x).length) out[d] = x; if (Object.keys(f).length) food[d] = f;
  }
  for (let i = 0; i < 14; i++) { const d = shift(to, i), x = {}; for (const s of S4) { const m = meal(d, s); if (m.v !== '-') x[KIND[s]] = m.name; } names[d] = x; }
  const msg = { app: 'meals', v: 1, from, to, days: out, food, names }, key = JSON.stringify(msg);
  if (key !== told) { told = key; embed.emit(msg); }
}
function render() {
  $('note').textContent = fault || (ready() ? '' : slow ? (inset ? 'Your meals aren’t loading here yet. “Full app” works in the meantime.' : 'Still trying to reach your meals. Check your connection.') : 'Loading your meals');
  ({ today: renderToday, week: renderWeek, groceries: renderShop, recipes: renderRecipes })[view](); tell();
}
// The back arrow: from any other page to today, and from today to Little Worlds.
function backTo(home) {
  const b = $('goback'); b.setAttribute('aria-label', home ? 'Back to Little Worlds' : 'Back to today');
  if (home) { b.href = '/'; } else { b.href = '#today'; b.removeAttribute('target'); }
}
const VIEWS = ['today', 'week', 'groceries', 'recipes'];
function route() {
  view = VIEWS.find((v) => location.hash === '#' + v) || 'today'; for (const v of VIEWS) $(v).hidden = view !== v; backTo(view === 'today');
  document.querySelectorAll('nav a').forEach((a) => a.dataset.v === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); scrollTo(0, 0); render();
}
addEventListener('hashchange', route);
async function connect() {
  const late = setTimeout(() => { slow = true; render(); }, 10000), use = (n) => window.claude?.use ? window.claude.use(n) : Promise.resolve(null);
  use('embed').then((e) => { embed = e; inset = !!e?.input?.(); document.body.classList.toggle('inset', inset); if (inset) e.fit?.(true); render(); }, () => {});
  const [db, user] = await Promise.all([use('db'), use('user')]), id = await user?.id();
  if (!db || !id) { clearTimeout(late); fault = 'Your meals can’t load here. Open this page while signed in.'; return render(); }
  const lost = () => { clearTimeout(late); live = {}; fault = 'The connection to your meals was lost. Reopen this page to carry on.'; render(); };
  const put = { days: (x) => { days = x; }, shop: (x) => { shop = x; }, state: (x) => { state = x.main || {}; }, recipes: (x) => { mine = Object.fromEntries(Object.entries(x).filter(([k, r]) => typeof r.name === 'string' && typeof r.slots === 'string' && !Object.hasOwn(RECIPES, k)).map(([k, r]) => [k, { ...r, id: k, lines: Array.isArray(r.lines) ? r.lines.map(String) : [], ...(r.buy ? { buy: foods(r.buy), also: Array.isArray(r.also) ? r.also.map(String) : [] } : {}), steps: Array.isArray(r.steps) ? r.steps.map(String) : [] }])); } };
  for (const k of KINDS) { cols[k] = db.collection(`data/users/${id}/lists/${k}`); cols[k].onSnapshot((q) => { put[k](Object.fromEntries(q.docs.map((x) => [x.id, x.data()]))); if (!q.metadata.fromCache) live[k] = true; if (ready()) { clearTimeout(late); slow = false; } render(); }, lost); }
}
route(); connect().catch(() => { fault = 'Your meals can’t load right now. Reopen this page to try again.'; render(); });
let seen = ''; setInterval(() => { const k = today() + new Date().getHours(); if (k !== seen) { seen = k; if (!document.querySelector('dialog[open]')) render(); } }, 20000);
}

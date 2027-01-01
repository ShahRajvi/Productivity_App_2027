// The bridge: lets an outside assistant such as Muse or Gemini add recipes and workouts, with a key made on the Account page.
// A key can add, and can read the names already there. It cannot change or delete anything, or see tasks, meals, weight or any other data.
import { randomBytes } from 'node:crypto';
export function bridge({ q, sha, Stop, json, body, putDoc, changed, pack, FOODS, MAX_DOCS, blocked, missed }) {
  const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '', list = (a, n) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 40).map((x) => x.trim().slice(0, n));
  const num = (v, max) => Math.min(max, Math.max(0, Math.round(+v) || 0)), bad = (say) => { throw new Stop(400, 'invalid', say); };
  const link = (v) => { const s = text(v, 300); return /^https:\/\/\S+$/.test(s) ? s : ''; }, newId = () => Date.now().toString(36) + randomBytes(5).toString('hex');
  const MEAT = /\b(eggs?|egg (whites?|yolks?)|gelatin|chicken|beef|pork|bacon|ham|turkey|lamb|mutton|fish|salmon|tuna|shrimps?|prawns?|anchov(y|ies)|sausages?)\b/i, FREE = /\b(vegan|vegetarian|veggie|plant[- ]based|meatless|mock|egg[- ]?less|no|without|free)\b|egg[- ]free/i;
  const WEB = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snack' };
  const names = (me, app, col) => q('SELECT body FROM docs WHERE person=? AND app=? AND col=?').all(me.person, app, col).map((r) => String(JSON.parse(r.body).name || ''));
  const JOBS = {
    recipes: {
      app: 'meals', col: 'lists/recipes', known: (me) => [...FOODS.recipes, ...names(me, 'meals', 'lists/recipes')],
      make(x) {
        const name = text(x.name, 70), lines = list(x.ingredients, 80); if (!name) bad('Give the recipe a name.'); if (!lines.length) bad('List the ingredients, with amounts for one serving.');
        const no = lines.find((l) => MEAT.test(l) && !FREE.test(l)); if (no) bad(`This household is vegetarian and eats no eggs. Swap out "${no}" and say in the note what you swapped.`);
        const slots = Object.keys(WEB).filter((k) => list(x.meals, 20).map((m) => m.toLowerCase()).includes(WEB[k])).join('') || 'd';
        const buy = Object.fromEntries(Object.entries(x.grocery && typeof x.grocery === 'object' ? x.grocery : {}).filter(([f, a]) => Object.hasOwn(FOODS.foods, f) && +a > 0 && +a < 2000).map(([f, a]) => [f, +a]));
        return { name, slots, mins: num(x.minutes, 600), keeps: x.keeps === true, k: num(x.calories, 3000), p: num(x.protein, 300), c: num(x.carbs, 500), f: num(x.fat, 300), lines, steps: list(x.steps, 400), buy, also: Object.keys(buy).length ? list(x.other_grocery, 80) : lines };
      }
    },
    workouts: {
      app: 'move', col: 'lists/routines', known: (me) => names(me, 'move', 'lists/routines'),
      make(x) {
        const name = text(x.name, 60); if (!name) bad('Give the workout a name.'); const n = (v, d, m) => Math.min(m, Math.max(1, Math.round(+v) || d));
        const moves = (Array.isArray(x.exercises) ? x.exercises : []).filter((m) => text(m?.name, 60)).slice(0, 30).map((m) => ({ name: text(m.name, 60).replaceAll(',', ' '), sets: n(m.sets, 3, 12), n: m.seconds ? n(m.seconds, 30, 999) : n(m.reps, 10, 999), unit: m.seconds ? 'sec' : 'reps', lb: +m.pounds > 0 && +m.pounds < 1000 ? +m.pounds : 0 }));
        if (!moves.length) bad('List at least one exercise.'); return { name, at: Date.now(), moves };
      }
    }
  };
  function add(me, kind, x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) bad('Send one item as a JSON object.');
    const J = JOBS[kind], made = J.make(x), same = (n) => n.trim().toLowerCase() === made.name.toLowerCase(); if (J.known(me).some(same)) return { added: false, name: made.name, message: 'Already there, so nothing was added.' };
    if (q('SELECT count(*) AS n FROM docs WHERE person=?').get(me.person).n >= MAX_DOCS) throw new Stop(413, 'full', 'There is no room left.');
    const id = newId(), url = link(x.link); putDoc(me.person, J.app, J.col, id, pack({ ...made, note: [text(x.note, 200), `Added by ${me.label}.`].filter(Boolean).join(' '), ...(url ? { link: url } : {}) }));
    changed(me.person, J.app, J.col); return { added: true, id, name: made.name };
  }
  const S = { type: 'string' }, N = { type: 'number' }, L = (d) => ({ type: 'array', items: S, description: d });
  const RECIPE = { type: 'object', required: ['name', 'ingredients'], properties: { name: { ...S, description: 'Short plain name' }, ingredients: L('Each ingredient with its amount for ONE serving. Vegetarian, no eggs; dairy is fine. Swap anything else and say so in note.'), steps: L('Short steps in your own words'), meals: { type: 'array', items: { type: 'string', enum: Object.values(WEB) }, description: 'Which meals it suits' }, minutes: { ...N, description: 'Total time' }, keeps: { type: 'boolean', description: 'Good as leftovers the next day' }, calories: { ...N, description: 'For one serving' }, protein: { ...N, description: 'Grams in one serving' }, carbs: { ...N, description: 'Grams in one serving' }, fat: { ...N, description: 'Grams in one serving' }, grocery: { type: 'object', additionalProperties: N, description: 'For the grocery list: food id to amount for one serving. Ids and units: ' + Object.entries(FOODS.foods).map(([k, v]) => `${k} (${v})`).join('; ') }, other_grocery: L('Ingredient lines that match no food id, leaving out salt, oil and dry spices'), note: { ...S, description: 'What you swapped or guessed' }, link: { ...S, description: 'The https link of the post' } } };
  const WORKOUT = { type: 'object', required: ['name', 'exercises'], properties: { name: { ...S, description: 'Short plain name' }, exercises: { type: 'array', items: { type: 'object', required: ['name'], properties: { name: S, sets: N, reps: N, seconds: { ...N, description: 'For holds and timed moves, in place of reps' }, pounds: { ...N, description: 'Only if the post states a weight' } } } }, note: { ...S, description: 'What you had to fill in' }, link: { ...S, description: 'The https link of the post' } } };
  const openapi = (base) => { const go = (id, sum, schema) => ({ operationId: id, summary: sum, ...(schema ? { requestBody: { required: true, content: { 'application/json': { schema } } } } : {}), responses: { 200: { description: 'Done. For an addition, "added" is false when that name was already there.' }, 400: { description: 'Something is missing or unsuitable; "message" says what.' }, 401: { description: 'The key is missing or wrong.' } } });
    return { openapi: '3.1.0', info: { title: 'Little Worlds bridge', version: '1', description: 'Adds saved recipes and workouts to Little Worlds. Look at what is there first, then add one item per call.' }, servers: [{ url: base }], security: [{ key: [] }], components: { securitySchemes: { key: { type: 'http', scheme: 'bearer' } } }, paths: { '/bridge/recipes': { get: go('listRecipes', 'Names of the recipes already there'), post: go('addRecipe', 'Add one recipe', RECIPE) }, '/bridge/workouts': { get: go('listWorkouts', 'Names of the workouts already there'), post: go('addWorkout', 'Add one workout', WORKOUT) } } }; };
  const TOOLS = [['list_recipes', 'Names of the recipes already in the meal planner', { type: 'object', properties: {} }], ['add_recipe', 'Add one recipe to the meal planner. Check list_recipes first.', RECIPE], ['list_workouts', 'Names of the workouts already in the log', { type: 'object', properties: {} }], ['add_workout', 'Add one workout routine. Check list_workouts first.', WORKOUT]].map(([name, description, inputSchema]) => ({ name, description, inputSchema, annotations: { readOnlyHint: name.startsWith('list'), destructiveHint: false } }));
  const rate = new Map();
  function holder(req) {
    const from = 'key' + req.socket.remoteAddress; if (blocked(from)) throw new Stop(429, 'slow', 'Too many wrong keys. Wait 15 minutes.');
    const k = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1] || req.headers['x-api-key']; if (!k) throw new Stop(401, 'key', 'Send your key in the Authorization header, as: Bearer YOUR_KEY');
    const me = q('SELECT hash,person,label FROM keys WHERE hash=?').get(sha(String(k))); if (!me) { missed(from); throw new Stop(401, 'key', 'That key is wrong or was removed.'); }
    const min = Math.floor(Date.now() / 6e4), r = rate.get(me.hash); if (r?.min === min && r.n >= 60) throw new Stop(429, 'slow', 'At most 60 requests a minute.'); rate.set(me.hash, { min, n: r?.min === min ? r.n + 1 : 1 });
    q('UPDATE keys SET used=? WHERE hash=?').run(Date.now(), me.hash); return me;
  }
  function rpc(me, m) {
    const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
    if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Not a request' } };
    if (m.id === undefined) return null;
    if (m.method === 'initialize') return ok({ protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18'].includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Little Worlds', version: '1' } });
    if (m.method === 'ping') return ok({}); if (m.method === 'tools/list') return ok({ tools: TOOLS });
    if (m.method === 'tools/call') {
      const t = { list_recipes: () => ({ names: JOBS.recipes.known(me) }), list_workouts: () => ({ names: JOBS.workouts.known(me) }), add_recipe: () => add(me, 'recipes', m.params.arguments), add_workout: () => add(me, 'workouts', m.params.arguments) }, f = Object.hasOwn(t, m.params?.name) && t[m.params.name];
      if (!f) return { jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'No such tool' } };
      try { return ok({ content: [{ type: 'text', text: JSON.stringify(f()) }] }); } catch (e) { if (!(e instanceof Stop)) throw e; return ok({ isError: true, content: [{ type: 'text', text: e.message }] }); }
    }
    return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Not supported' } };
  }
  return async (req, res, url) => {
    const p = url.pathname.slice(8);
    if (p === 'openapi.json' && req.method === 'GET') { const https = String(req.headers['x-forwarded-proto'] || '').startsWith('https'); return json(res, 200, openapi(`${https ? 'https' : 'http'}://${/^[\w.:[\]-]+$/.test(req.headers.host || '') ? req.headers.host : 'localhost'}`)); }
    const me = holder(req);
    if (p === 'mcp') {
      if (req.method !== 'POST') return json(res, 405, { message: 'Send requests with POST.' }, { Allow: 'POST' });
      const b = await body(req), out = Array.isArray(b) ? b.slice(0, 20).map((m) => rpc(me, m)).filter(Boolean) : rpc(me, b); if (!out || (Array.isArray(out) && !out.length)) { res.writeHead(202); return res.end(); } return json(res, 200, out);
    }
    if (!Object.hasOwn(JOBS, p)) throw new Stop(404, 'not_found', 'Use /bridge/recipes or /bridge/workouts.');
    if (req.method === 'GET') return json(res, 200, { names: JOBS[p].known(me) }); if (req.method === 'POST') return json(res, 200, add(me, p, await body(req)));
    throw new Stop(405, 'method', 'The bridge can only list and add.');
  };
}

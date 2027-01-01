// Gives the five apps what they used inside Claude: a live database, who is signed in, showing one app in another, and downloads.
(() => {
  const APP = { home: 'home', move: 'move', meals: 'meals', firmware: 'firmware' }[location.pathname.split('/')[1]] || 'app';
  const card = new URLSearchParams(location.search).has('card') && parent !== window;
  const leave = () => { (card ? parent : window).location.href = '/login'; return new Promise(() => {}); };
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  async function call(way, where, body) {
    let r; try { r = await fetch('/api/' + where, { method: way, headers: { 'X-LW': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); } catch { throw { code: 'unavailable', message: 'The server can’t be reached.' }; }
    if (r.status === 401) return leave();
    const x = await r.json().catch(() => ({})); if (!r.ok) throw { code: x.code || 'unavailable', message: x.say || 'That didn’t work.' }; return x;
  }
  const keep = async (job) => { for (let i = 0; ; i++) try { return await job(); } catch (e) { if (e.code !== 'unavailable' || i > 3) throw e; await rest(700 * 2 ** i); } };
  const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b)) o[k] = plain(b[k]) ? merge(plain(o[k]) ? o[k] : {}, b[k]) : b[k]; return o; };
  const ice = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(ice); Object.freeze(x); } return x; };

  // One live copy of each list. Changes show at once and stay on top of what the server says until it has them.
  const lists = new Map();
  function list(col) {
    if (lists.has(col)) return lists.get(col);
    const L = { col, server: null, rev: 0, waiting: [], ears: new Set(), chain: {}, busy: false, again: false };
    L.view = () => { const v = { ...L.server }; for (const w of L.waiting) { if (w.way === 'DELETE') delete v[w.id]; else v[w.id] = w.way === 'PUT' ? w.body : merge(v[w.id] || {}, w.body); } return v; };
    L.snap = () => { const v = L.view(), docs = Object.keys(v).sort().map((id) => ({ id, exists: true, data: () => ice(v[id]), metadata: meta() })); return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: meta() }; };
    const meta = () => ({ fromCache: false, hasPendingWrites: L.waiting.length > 0 });
    L.tell = () => { if (L.server) for (const f of [...L.ears]) f(L.snap()); };
    L.load = async () => {
      if (L.busy) { L.again = true; return; } L.busy = true;
      for (let i = 0; ; i++) {
        L.again = false;
        try { const r = await call('GET', `docs?app=${APP}&col=${encodeURIComponent(col)}`); if (r.rev >= L.rev || !L.server) { const same = L.server && JSON.stringify(L.server) === JSON.stringify(r.docs); L.server = r.docs; L.rev = r.rev; if (!same) L.tell(); i = 0; if (!L.again) break; } else if (!L.again) await rest(200); }
        catch { await rest(Math.min(15000, 1000 * 2 ** i)); }
      }
      L.busy = false;
    };
    L.write = (way, id, body) => {
      const w = { way, id, body: body && structuredClone(body) }; L.waiting.push(w); L.tell();
      const job = (L.chain[id] || Promise.resolve()).then(async () => {
        try {
          const r = await keep(() => call(way, `docs?app=${APP}&col=${encodeURIComponent(col)}&id=${encodeURIComponent(id)}`, w.body));
          L.server ||= {}; L.server = { ...L.server }; if (way === 'DELETE') delete L.server[id]; else L.server[id] = way === 'PUT' ? w.body : merge(L.server[id] || {}, w.body); L.rev = Math.max(L.rev, r.rev);
        } finally { L.waiting.splice(L.waiting.indexOf(w), 1); L.tell(); }
      });
      L.chain[id] = job.catch(() => {}); return job;
    };
    lists.set(col, L); return L;
  }

  // The page you are looking at listens for changes, and passes them on to the small apps inside it.
  const air = 'BroadcastChannel' in window ? new BroadcastChannel('lw') : null; let live = null, sky = null;
  const hear = (m) => { if (m.all) { lists.forEach((L) => L.ears.size && L.load()); sky?.(); return; } if (m.app !== APP) return; if (m.col === 'weather') return sky?.(); const L = lists.get(m.col); if (L && m.rev > L.rev) L.load(); };
  const spread = (m) => { hear(m); air?.postMessage(m); };
  if (air) air.onmessage = (e) => hear(e.data);
  const listen = () => {
    if (card) return; if (document.hidden) { live?.close(); live = null; return; } if (live && live.readyState !== 2) return;
    live = new EventSource('/api/events'); live.onopen = () => spread({ all: true }); live.onmessage = (e) => spread(JSON.parse(e.data)); live.onerror = () => { if (live?.readyState === 2) setTimeout(listen, 5000); };
  };
  document.addEventListener('visibilitychange', listen); listen();

  const me = call('GET', 'me');
  const own = async () => 'data/users/' + (await me).id;
  // data/users/<id>/lists/days is saved as "lists/days". The server works out whose it is from the sign-in alone.
  const short = (p) => p.replace(/^data\/users\/[^/]+\/?/, '');
  const doc = (col, id) => { const L = list(col); return { id, path: col + '/' + id,
    get: async () => { if (!L.server) await L.load(); const v = L.view(); return { id, exists: id in v, data: () => ice(v[id]), metadata: { fromCache: false, hasPendingWrites: false } }; },
    set: (b) => L.write('PUT', id, b), update: (b) => L.write('PATCH', id, b), delete: () => L.write('DELETE', id),
    onSnapshot: (f) => collection(col).onSnapshot((s) => f(s.docs.find((d) => d.id === id) || { id, exists: false, data: () => undefined, metadata: s.metadata })) }; };
  const collection = (p) => { const col = short(p), L = list(col), mint = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10); return { path: p, doc: (id = mint()) => doc(col, id),
    add: async (b) => { const d = doc(col, mint()); await d.set(b); return d; }, get: async () => { if (!L.server) await L.load(); return L.snap(); },
    onSnapshot: (f) => { const g = (s) => f(s); L.ears.add(g); if (L.server) setTimeout(() => L.ears.has(g) && g(L.snap())); else L.load(); return () => L.ears.delete(g); } }; };
  const db = { collection, doc: (p) => {
    if (p === 'weather/glenshaw') return { onSnapshot: (f) => { sky = async () => { try { const r = await call('GET', 'weather'); f({ id: 'glenshaw', exists: !!r.doc, data: () => r.doc || undefined, metadata: { fromCache: false } }); } catch { /* the scene stays clear */ } }; sky(); return () => { sky = null; }; } };
    const k = p.lastIndexOf('/'); return doc(short(p.slice(0, k)), p.slice(k + 1)); } };
  const user = { id: async () => (await me).id, name: async () => (await me).name, isOwner: async () => true, canEdit: async () => true, can: async () => true };

  // Showing an app inside Little Worlds: a frame, its height, and the messages it sends.
  const embed = {
    input: () => card ? { view: 'card' } : null, onInput() {}, emit: (m) => { if (card) parent.postMessage({ lw: 'say', m }, location.origin); },
    fit: () => { if (!card) return; const send = () => parent.postMessage({ lw: 'tall', h: Math.ceil(document.body.getBoundingClientRect().height) }, location.origin); new ResizeObserver(send).observe(document.body); send(); },
    render: async (box, o) => {
      const to = o.input.slug; if (!/^\/[a-z]+\/$/.test(to)) return null;
      const f = document.createElement('iframe'), ears = new Set(), kept = []; f.title = box.title || ''; f.style.cssText = 'display:block;width:100%;border:0;height:320px;color-scheme:light dark'; f.src = to + '?card=1';
      addEventListener('message', (e) => { if (e.source !== f.contentWindow || e.origin !== location.origin) return; if (e.data?.lw === 'tall') f.style.height = Math.min(4000, Math.max(80, +e.data.h || 0)) + 'px'; if (e.data?.lw === 'say') { if (ears.size) ears.forEach((g) => g(e.data.m)); else kept.push(e.data.m); } });
      box.replaceChildren(f); return { onMessage: (g) => { ears.add(g); kept.splice(0).forEach(g); } };
    }
  };
  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); } };
  const has = { db, user, embed, downloads };
  window.LW_FRESH = true;   // a new person starts with nothing filled in
  window.claude = { use: async (n) => { if (n === 'user' || n === 'db') await own(); return has[n] || null; } };
})();

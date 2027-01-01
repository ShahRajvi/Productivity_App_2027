/* Saved progress. Collections: settings, modules, cards, attempts, sessions (see DATA.md).
 * Uses the artifact's database; where there is none, this browser's storage. */
window.Store = (() => {
  const COLS = ["settings", "modules", "cards", "attempts", "sessions", "days"], KEY = "firmware-learning";
  const server = {}, pending = {}, S = {}, seen = new Set(), chain = {};
  COLS.forEach(c => { server[c] = {}; pending[c] = {}; S[c] = {}; });
  let db = null, mode = "loading", note = "", listen = () => {};
  const plain = x => x && typeof x === "object" && !Array.isArray(x);
  const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = plain(b[k]) ? merge(plain(o[k]) ? o[k] : {}, b[k]) : b[k]; return o; };
  const build = c => { S[c] = { ...server[c] }; for (const id in pending[c]) for (const p of pending[c][id]) p === null ? delete S[c][id] : S[c][id] = merge(S[c][id] || {}, p); };
  const emit = () => listen();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(server)); } catch { note = "This browser is blocking storage, so progress will be lost when you close the page."; } };
  const local = () => { if (mode !== "loading") return; try { const d = JSON.parse(localStorage.getItem(KEY) || "{}"); COLS.forEach(c => server[c] = d[c] || {}); } catch { /* start empty */ }
    COLS.forEach(build); mode = "local"; note = "Progress is being saved in this browser only. It won’t follow you to another device."; emit(); };
  const fail = e => { note = e?.code === "quota_exceeded" ? "Storage is full, so your last change wasn’t saved." : e?.code === "invalid_argument" ? "Your last change wasn’t saved. Only the owner of this page can record progress." : "Your last change wasn’t saved. Check your connection, then try again."; };
  const push = async (c, id, patch) => {
    const send = () => { const ref = db.collection(c).doc(id); return patch === null ? ref.delete() : server[c][id] ? ref.update(patch) : ref.set(S[c][id] || patch); };
    try { await send().catch(async e => { if (e?.code !== "unavailable") throw e; await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); return send(); });
      if (patch === null) delete server[c][id]; else server[c][id] = merge(server[c][id] || {}, patch);
    } catch (e) { fail(e); }
    const q = pending[c][id]; q.splice(q.indexOf(patch), 1); if (!q.length) delete pending[c][id]; build(c); emit();
  };
  const write = (c, id, patch) => {
    if (mode === "loading") return;
    if (mode === "local") { if (patch === null) delete server[c][id]; else server[c][id] = merge(server[c][id] || {}, patch); build(c); persist(); return emit(); }
    (pending[c][id] ??= []).push(patch); build(c); emit();
    const k = c + "/" + id; chain[k] = (chain[k] || Promise.resolve()).then(() => push(c, id, patch));
  };
  const start = async fn => {
    listen = fn;
    if (!window.claude?.use) return local();
    const slow = setTimeout(() => { if (mode === "loading") { note = "Your saved progress hasn’t loaded yet. You can read and use the diagrams while it connects."; emit(); } }, 10000);
    try { db = await claude.use("db"); } catch { db = null; }
    if (!db) { clearTimeout(slow); return local(); }
    COLS.forEach(c => db.collection(c).onSnapshot(snap => {
      server[c] = Object.fromEntries(snap.docs.map(d => [d.id, d.data()])); build(c);
      if (!snap.metadata.fromCache) seen.add(c);
      if (seen.size === COLS.length && mode === "loading") { mode = "cloud"; note = ""; clearTimeout(slow); }
      emit();
    }, () => { clearTimeout(slow); mode = "loading"; note = "The connection to your saved progress was lost. Reload the page to keep recording."; emit(); }));
  };
  return { S, start, save: (c, id, p) => write(c, id, p), remove: (c, id) => write(c, id, null), ready: () => mode !== "loading", note: () => note, clearNote: () => { if (mode === "cloud") note = ""; } };
})();

// Little Worlds on your own server. One process, no packages to install: Node's own web server and SQLite.
// Everything people save is in DATA_DIR (the Docker volume): little-worlds.db, plus a copy for each of the last 14 days in backups/.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bridge } from './bridge.mjs';

const scrypt = promisify(scryptCb), HERE = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(HERE, 'web');
const DATA = process.env.DATA_DIR || '/data', PORT = +process.env.PORT || 8080, WEATHER = process.env.WEATHER_AT ?? '';
const APPS = ['app', 'home', 'move', 'meals', 'firmware'], MAX_DOC = 256 * 1024, MAX_DOCS = 25000, MAX_IMPORT = 20 * 1024 * 1024, DAY = 864e5;
try { fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true }); fs.accessSync(DATA, fs.constants.W_OK); }
catch { console.error(`\n  Can't write to the data folder. It must belong to the user the container runs as (PUID and PGID in .env, now ${process.getuid?.()}:${process.getgid?.()}).\n  On the server, next to docker-compose.yml:  sudo chown -R ${process.getuid?.()}:${process.getgid?.()} data\n`); process.exit(1); }
const db = new DatabaseSync(path.join(DATA, 'little-worlds.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT, admin INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS docs(person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, app TEXT NOT NULL, col TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(person, app, col, id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS keys(hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, label TEXT NOT NULL, used INTEGER);
CREATE TABLE IF NOT EXISTS facts(k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
const cache = {}, q = (sql) => (cache[sql] ||= db.prepare(sql));
const sha = (s) => createHash('sha256').update(s).digest('hex'), token = () => randomBytes(24).toString('base64url');
const fact = (k) => q('SELECT v FROM facts WHERE k=?').get(k)?.v, setFact = (k, v) => q('INSERT INTO facts VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);
const inTurn = (job) => { db.exec('BEGIN IMMEDIATE'); try { const r = job(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

// ---- passwords, invitations and sign-in
async function hashPass(p) { const salt = randomBytes(16); return salt.toString('hex') + ':' + (await scrypt(p, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex'); }
async function checkPass(p, kept) { const [s, h] = (kept || '00'.repeat(16) + ':' + '00'.repeat(32)).split(':'), got = await scrypt(p, Buffer.from(s, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); return timingSafeEqual(got, Buffer.from(h, 'hex')) && !!kept; }
function invite(person) { const t = token(); q('DELETE FROM invites WHERE person=?').run(person); q('INSERT INTO invites VALUES(?,?,?)').run(sha(t), person, Date.now() + 7 * DAY); return '/join#' + t; }

// "node server.mjs reset NAME" prints a link for choosing a new password.
if (process.argv[2] === 'reset') {
  const p = q('SELECT id,name FROM people WHERE name=?').get(process.argv[3] || '');
  console.log(p ? `Open this on your server's address within 7 days to choose a new password for ${p.name}:\n${invite(p.id)}` : `There is no account with that name. Accounts: ${q('SELECT name FROM people').all().map((x) => x.name).join(', ') || 'none yet'}`);
  process.exit(p ? 0 : 1);
}
const nobody = () => !q('SELECT 1 FROM people WHERE pass IS NOT NULL').get();
let setup = '';
if (nobody()) { setup = process.env.SETUP_CODE || randomBytes(5).toString('hex'); console.log(`\n  No account yet. Open the app and enter this setup code: ${setup}\n`); }
const tries = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of tries) if (v.until < now) tries.delete(k); }, 6e4).unref();
const blocked = (k) => (tries.get(k)?.n || 0) >= 10 && tries.get(k).until > Date.now();
const missed = (k) => { const v = tries.get(k); tries.set(k, { n: (v?.until > Date.now() ? v.n : 0) + 1, until: Date.now() + 15 * 6e4 }); };
const safe = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

class Stop extends Error { constructor(status, code, say) { super(say || code); this.status = status; this.code = code; } }
const SEG = /^(?!\.{1,2}$)[\w\-.~:@+]{1,200}$/;
function place(app, col, id) {
  if (!APPS.includes(app)) throw new Stop(404, 'invalid_argument');
  if (typeof col !== 'string' || (col && (col.split('/').length > 14 || !col.split('/').every((s) => SEG.test(s)))) || (id !== undefined && !SEG.test(id))) throw new Stop(400, 'invalid_argument');
}
const deep = (x, n = 0) => n > 32 || (x && typeof x === 'object' && Object.values(x).some((y) => deep(y, n + 1)));
const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b)) if (k !== '__proto__') o[k] = plain(b[k]) ? merge(plain(o[k]) ? o[k] : {}, b[k]) : b[k]; return o; };
function pack(d) { if (!plain(d) || deep(d)) throw new Stop(400, 'invalid_argument'); const s = JSON.stringify(d); if (Buffer.byteLength(s) > MAX_DOC) throw new Stop(413, 'invalid_argument'); return s; }
const putDoc = (...a) => q('INSERT INTO docs VALUES(?,?,?,?,?) ON CONFLICT(person,app,col,id) DO UPDATE SET body=excluded.body').run(...a);

// A new person starts with nothing filled in. Someone who used Meals and Firmware before that rule, here or inside Claude, keeps the weeks and the course they had.
function keepPlan(person, apps) {
  const had = (app, col) => { const r = q('SELECT body FROM docs WHERE person=? AND app=? AND col=? AND id=?').get(person, app, col, 'main'); return r ? JSON.parse(r.body) : {}; };
  if (apps.includes('meals')) { const s = had('meals', 'lists/state'); if (s.auto === undefined) putDoc(person, 'meals', 'lists/state', 'main', pack({ ...s, auto: true })); }
  if (apps.includes('firmware')) { const s = had('firmware', 'settings'); if (!s.start) putDoc(person, 'firmware', 'settings', 'main', pack({ ...s, start: '2026-12-28' })); }
}
if (!fact('fresh')) inTurn(() => { for (const x of q('SELECT DISTINCT person FROM docs').all()) keepPlan(x.person, ['meals', 'firmware']); setFact('fresh', '1'); });

// ---- live updates: every open page hears which list changed, and reads it again
let rev = Date.now() * 1000; const ears = new Set();
function changed(person, app, col) { rev++; const line = `data: ${JSON.stringify({ app, col, rev })}\n\n`; for (const e of ears) if (e.person === person || person === '*') e.res.write(line); return rev; }
setInterval(() => { for (const e of ears) e.res.write(': still here\n\n'); }, 25000).unref();

// ---- weather for the scenes, from the US National Weather Service
function sky(t) {
  const s = t.toLowerCase(), has = (...w) => w.some((x) => s.includes(x));
  if (has('slight')) return 'c';
  const light = has('light', 'chance', 'isolated', 'scattered');
  if (has('thunder') && !light) return 't'; if (has('flurr')) return 'l'; if (has('snow', 'wintry', 'sleet')) return light ? 'l' : 'n';
  if (has('rain', 'shower', 'thunder')) return light ? 'd' : 'r'; if (has('drizzle')) return 'd'; if (has('fog', 'haze')) return 'f';
  if (has('partly', 'mostly sunny', 'mostly clear')) return 'p'; return has('cloud', 'overcast') ? 'c' : 's';
}
async function weather() {
  let next = 6 * 36e5;
  try {
    const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'home-dashboard', Accept: 'application/geo+json' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('weather.gov answered ' + r.status); return (await r.json()).properties; };
    const p = (await get((await get(`https://api.weather.gov/points/${WEATHER}`)).forecastHourly)).periods.slice(0, 72);
    setFact('weather', JSON.stringify({ start: Date.parse(p[0].startTime), f: p.map((x) => Math.round(x.temperature)), c: p.map((x) => sky(x.shortForecast)).join('') })); changed('*', 'app', 'weather');
  } catch (e) { next = 30 * 6e4; console.log('No new weather this time:', e.cause?.code || e.message); }
  setTimeout(weather, next).unref();
}

// ---- a copy of the database each day, 14 kept
function backup() {
  const dir = path.join(DATA, 'backups'), to = path.join(dir, `little-worlds-${new Date().toISOString().slice(0, 10)}.db`);
  try {
    if (!fs.existsSync(to)) { const part = to + '.part'; fs.rmSync(part, { force: true }); db.prepare('VACUUM INTO ?').run(part); fs.renameSync(part, to); }
    const all = fs.readdirSync(dir).filter((f) => /^little-worlds-\d{4}-\d\d-\d\d\.db$/.test(f)).sort(); for (const f of all.slice(0, -14)) fs.rmSync(path.join(dir, f));
  } catch (e) { console.log('The daily copy failed:', e.message); }
  q('DELETE FROM sessions WHERE until<?').run(Date.now()); q('DELETE FROM invites WHERE until<?').run(Date.now());
}

// ---- requests
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8' };
const files = new Map();
(function walk(dir) { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p); else { const body = fs.readFileSync(p); files.set('/' + path.relative(WEB, p).split(path.sep).join('/'), { body, tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`, type: TYPES[f.name.split('.').pop()] || 'application/octet-stream' }); } } })(WEB);
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'" };
const json = (res, status, x, extra) => { res.writeHead(status, { ...HEAD, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(x)); };
const secure = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const cookie = (req, t, age) => ({ 'Set-Cookie': `lw=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure(req) ? '; Secure' : ''}` });
function who(req) {
  const t = /(?:^|;\s*)lw=([\w-]+)/.exec(req.headers.cookie || '')?.[1]; if (!t) return null;
  const s = q('SELECT p.id,p.name,p.admin,s.until,s.hash FROM sessions s JOIN people p ON p.id=s.person WHERE s.hash=? AND s.until>?').get(sha(t), Date.now());
  if (s && s.until < Date.now() + 60 * DAY) { q('UPDATE sessions SET until=? WHERE hash=?').run(Date.now() + 90 * DAY, s.hash); s.renew = t; }
  return s;
}
function signIn(req, res, person) { const t = token(); q('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), person, Date.now() + 90 * DAY); json(res, 200, { ok: true }, cookie(req, t, 90 * 86400)); }
async function body(req, max = MAX_DOC * 2) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Stop(413, 'invalid_argument', 'That file is too big.'); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { throw new Stop(400, 'invalid_argument', 'That could not be read.'); }
}
const goodName = (n) => { const s = typeof n === 'string' ? n.trim() : ''; if (!s || s.length > 40) throw new Stop(400, 'name', 'Enter a name of up to 40 letters.'); return s; };
const goodPass = (p) => { if (typeof p !== 'string' || p.length < 10 || p.length > 200) throw new Stop(400, 'pass', 'Choose a password with at least 10 characters.'); return p; };
const slow = () => { throw new Stop(429, 'slow', 'Too many tries. Wait 15 minutes, then try again.'); };

async function api(req, res, url) {
  const p = url.pathname.slice(5), way = req.method + ' ' + p, from = req.socket.remoteAddress;
  if (req.method !== 'GET' && req.headers['x-lw'] !== '1') throw new Stop(403, 'not_granted');   // another website can't send this header
  if (way === 'GET health') { q('SELECT 1 AS x').get(); return json(res, 200, { ok: true }); }
  if (way === 'GET state') return json(res, 200, { setup: !!setup, me: who(req)?.name || null });
  if (way === 'POST setup') {
    if (!setup) throw new Stop(409, 'done', 'This server already has an account. Sign in instead.'); if (blocked('setup' + from)) slow();
    const b = await body(req); if (!safe(String(b.code || '').trim(), setup)) { missed('setup' + from); throw new Stop(403, 'code', 'That setup code isn’t right. It is in the server’s log.'); }
    const name = goodName(b.name), pass = await hashPass(goodPass(b.password)), id = 'p' + randomBytes(8).toString('hex');
    if (!setup) throw new Stop(409, 'done', 'This server already has an account.'); setup = ''; q('INSERT INTO people VALUES(?,?,?,1)').run(id, name, pass); return signIn(req, res, id);
  }
  if (way === 'POST login') {
    const b = await body(req), name = String(b.name || '').trim().slice(0, 80), key = from + '|' + name.toLowerCase(); if (blocked(key)) slow();
    const x = q('SELECT id,pass FROM people WHERE name=?').get(name); missed(key);
    if (!await checkPass(String(b.password || '').slice(0, 300), x?.pass)) throw new Stop(403, 'wrong', 'That name and password don’t match.');
    tries.delete(key); return signIn(req, res, x.id);
  }
  if (way === 'POST join') {
    const b = await body(req), h = sha(String(b.token || '')), i = q('SELECT person FROM invites WHERE hash=? AND until>?').get(h, Date.now()); if (!i) throw new Stop(403, 'old', 'This link has been used or is too old. Ask for a new one.');
    const pass = await hashPass(goodPass(b.password));
    if (!q('DELETE FROM invites WHERE hash=?').run(h).changes) throw new Stop(403, 'old', 'This link has already been used.');
    q('UPDATE people SET pass=? WHERE id=?').run(pass, i.person); q('DELETE FROM sessions WHERE person=?').run(i.person); return signIn(req, res, i.person);
  }
  const me = who(req); if (!me) throw new Stop(401, 'signed_out', 'Please sign in.');
  if (me.renew) res.setHeader('Set-Cookie', cookie(req, me.renew, 90 * 86400)['Set-Cookie']);
  if (way === 'POST logout') { q('DELETE FROM sessions WHERE hash=?').run(me.hash); return json(res, 200, { ok: true }, cookie(req, 'x', 0)); }
  if (way === 'GET me') return json(res, 200, { id: me.id, name: me.name, admin: !!me.admin, people: me.admin ? q('SELECT id,name,admin,pass IS NOT NULL AS joined FROM people ORDER BY name').all() : [], docs: q('SELECT count(*) AS n FROM docs WHERE person=?').get(me.id).n });
  if (way === 'POST people') {
    if (!me.admin) throw new Stop(403, 'not_granted'); const name = goodName((await body(req)).name), had = q('SELECT id,pass FROM people WHERE name=?').get(name); if (had?.pass) throw new Stop(409, 'name', 'Someone already has that name.');
    const id = had?.id || 'p' + randomBytes(8).toString('hex'); if (!had) q('INSERT INTO people VALUES(?,?,NULL,0)').run(id, name); return json(res, 200, { link: invite(id) });
  }
  if (way === 'GET keys') return json(res, 200, { keys: q('SELECT substr(hash,1,12) AS id,label,used FROM keys WHERE person=? ORDER BY label').all(me.id) });
  if (way === 'POST keys') {
    const label = goodName((await body(req)).label); if (q('SELECT count(*) AS n FROM keys WHERE person=?').get(me.id).n >= 5) throw new Stop(409, 'many', 'You have 5 keys already. Remove one first.');
    const k = 'lw_' + token(); q('INSERT INTO keys VALUES(?,?,?,NULL)').run(sha(k), me.id, label); return json(res, 200, { key: k });
  }
  if (req.method === 'DELETE' && /^keys\/[0-9a-f]{12}$/.test(p)) { q('DELETE FROM keys WHERE person=? AND substr(hash,1,12)=?').run(me.id, p.slice(5)); return json(res, 200, { ok: true }); }
  if (way === 'GET events') {
    res.writeHead(200, { ...HEAD, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); res.write('retry: 3000\n\n');
    const e = { person: me.id, res }; ears.add(e); req.on('close', () => ears.delete(e)); return;
  }
  if (way === 'GET weather') return json(res, 200, { rev, doc: JSON.parse(fact('weather') || 'null') });
  if (p === 'docs') {
    const app = url.searchParams.get('app'), col = url.searchParams.get('col') ?? '', id = url.searchParams.get('id') ?? undefined; place(app, col, id);
    if (req.method === 'GET') return json(res, 200, { rev, docs: Object.fromEntries(q('SELECT id,body FROM docs WHERE person=? AND app=? AND col=? ORDER BY id').all(me.id, app, col).map((d) => [d.id, JSON.parse(d.body)])) });
    if (id === undefined) throw new Stop(400, 'invalid_argument');
    if (req.method === 'DELETE') { q('DELETE FROM docs WHERE person=? AND app=? AND col=? AND id=?').run(me.id, app, col, id); return json(res, 200, { rev: changed(me.id, app, col) }); }
    const part = await body(req), old = q('SELECT body FROM docs WHERE person=? AND app=? AND col=? AND id=?').get(me.id, app, col, id);
    if (req.method === 'PATCH') { if (!old || !plain(part)) throw new Stop(400, 'invalid_argument'); putDoc(me.id, app, col, id, pack(merge(JSON.parse(old.body), part))); }
    else if (req.method === 'PUT') { const s = pack(part); if (!old && q('SELECT count(*) AS n FROM docs WHERE person=?').get(me.id).n >= MAX_DOCS) throw new Stop(413, 'quota_exceeded'); putDoc(me.id, app, col, id, s); }
    else throw new Stop(405, 'invalid_argument');
    return json(res, 200, { rev: changed(me.id, app, col) });
  }
  if (way === 'GET export') {
    const apps = {}; for (const d of q('SELECT app,col,id,body FROM docs WHERE person=? ORDER BY app,col,id').all(me.id)) ((apps[d.app] ||= {})[d.col] ||= {})[d.id] = JSON.parse(d.body);
    return json(res, 200, { schema: 'little-worlds/1', from: 'server', saved: new Date().toISOString(), apps }, { 'Content-Disposition': `attachment; filename="little-worlds-${new Date().toISOString().slice(0, 10)}.json"` });
  }
  if (way === 'POST import') {
    const b = await body(req, MAX_IMPORT); if (b?.schema !== 'little-worlds/1' || !plain(b.apps)) throw new Stop(400, 'file', 'That isn’t a Little Worlds data file.');
    const rows = []; for (const app of Object.keys(b.apps)) { if (!plain(b.apps[app])) throw new Stop(400, 'file', 'That file is damaged.'); for (const col of Object.keys(b.apps[app])) { if (!plain(b.apps[app][col])) throw new Stop(400, 'file', 'That file is damaged.'); for (const id of Object.keys(b.apps[app][col])) { place(app, col, id); rows.push([me.id, app, col, id, pack(b.apps[app][col][id])]); } } }
    if (rows.length > MAX_DOCS) throw new Stop(413, 'quota_exceeded', 'That file holds too many entries.');
    inTurn(() => { rows.forEach((r) => putDoc(...r)); if (b.from !== 'server') keepPlan(me.id, Object.keys(b.apps)); }); for (const k of new Set([...rows.map((r) => r[1] + '\n' + r[2]), 'meals\nlists/state', 'firmware\nsettings'])) changed(me.id, ...k.split('\n'));
    return json(res, 200, { count: rows.length, apps: [...new Set(rows.map((r) => r[1]))] });
  }
  throw new Stop(404, 'not_found');
}
const outside = bridge({ q, sha, Stop, json, body, putDoc, changed, pack, FOODS: JSON.parse(fs.readFileSync(path.join(HERE, 'foods.json'), 'utf8')), MAX_DOCS, blocked, missed });
const OPEN = /^\/(login|join|fonts|account)(\.|\/|$)|^\/icon|^\/manifest/;
function page(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, HEAD); return res.end(); }
  let p; try { p = decodeURIComponent(url.pathname); } catch { p = '/?'; }
  if (APPS.includes(p.slice(1)) && p !== '/app') { res.writeHead(301, { ...HEAD, Location: p + '/' }); return res.end(); }
  if (p === '/join') p = '/login.html'; else if (p === '/account' || p === '/login') p += '.html'; else if (p.endsWith('/')) p += 'index.html';
  const f = files.get(p); if (!f) { res.writeHead(404, { ...HEAD, 'Content-Type': TYPES.txt }); return res.end('There is no page here.'); }
  if ((!OPEN.test(p) || p === '/account.html') && !who(req)) { if (p.endsWith('.html')) { res.writeHead(302, { ...HEAD, 'Cache-Control': 'no-store', Location: '/login' }); return res.end(); } res.writeHead(401, HEAD); return res.end(); }
  const h = { ...HEAD, 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': 'private, no-cache' };
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); return res.end(); }
  res.writeHead(200, { ...h, 'Content-Length': f.body.length }); res.end(req.method === 'HEAD' ? undefined : f.body);
}
const server = http.createServer(async (req, res) => {
  try { const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/api/')) await api(req, res, url); else if (url.pathname.startsWith('/bridge/')) await outside(req, res, url); else page(req, res, url); }
  catch (e) { if (!(e instanceof Stop)) console.error(e); if (res.headersSent) return res.end(); json(res, e.status || 500, { code: e.code && e.status ? e.code : 'unavailable', message: e.status ? e.message : 'Something went wrong on the server.', say: e.status ? e.message : 'Something went wrong on the server.' }); }
});
backup(); setInterval(backup, 36e5).unref();
if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(WEATHER)) weather();
server.listen(PORT, () => console.log(`Little Worlds is running on port ${PORT}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { for (const e of ears) e.res.end(); server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections?.(); });

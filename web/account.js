const $ = (id) => document.getElementById(id);
async function call(way, where, body, raw) {
  const r = await fetch('/api/' + where, { method: way, headers: { 'X-LW': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? raw ? body : JSON.stringify(body) : undefined });
  if (r.status === 401) { location.href = '/login'; return new Promise(() => {}); } const x = await r.json(); if (!r.ok) throw new Error(x.say); return x;
}
const tell = (job) => async (e) => { e?.preventDefault?.(); $('err').textContent = ''; try { await job(); } catch (x) { $('err').textContent = x.message; scrollTo(0, 0); } };
const row = (text, label, go) => { const li = document.createElement('li'), s = document.createElement('span'); s.textContent = text; li.append(s); if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = tell(go); li.append(b); } return li; };
async function show() {
  const [me, k] = await Promise.all([call('GET', 'me'), call('GET', 'keys')]);
  $('hi').textContent = me.name; $('count').textContent = `${me.docs} saved ${me.docs === 1 ? 'entry' : 'entries'}.`; $('family').hidden = !me.admin;
  $('keys').replaceChildren(...k.keys.map((x) => row(`${x.label}, ${x.used ? 'last used ' + new Date(x.used).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'not used yet'}`, 'Remove', async () => { await call('DELETE', 'keys/' + x.id); await show(); })));
  $('people').replaceChildren(...me.people.map((x) => row(x.name + (x.joined ? '' : ', invited'), x.joined ? '' : 'New link', () => ask(x.name))));
}
async function ask(name) { const r = await call('POST', 'people', { name }); $('url').textContent = location.origin + r.link; $('link').hidden = false; $('pname').value = ''; await show(); }
$('pf').onsubmit = tell(() => ask($('pname').value));
$('kf').onsubmit = tell(async () => { const r = await call('POST', 'keys', { label: $('klabel').value || 'Muse' }); $('key').textContent = r.key; $('mcp').textContent = location.origin + '/bridge/mcp'; $('spec').textContent = location.origin + '/bridge/openapi.json'; $('made').hidden = false; $('klabel').value = ''; await show(); });
$('files').onchange = tell(async () => {
  const NAMES = { app: 'Little Worlds', home: 'Home', move: 'Move', meals: 'Meals', firmware: 'Firmware' }, done = []; let n = 0; $('brought').textContent = 'Bringing it across';
  try { for (const f of $('files').files) { const r = await call('POST', 'import', await f.text(), true); n += r.count; done.push(...r.apps.map((a) => NAMES[a])); } } finally { $('files').value = ''; $('brought').textContent = done.length ? `Brought ${n} entries into ${[...new Set(done)].join(', ')}.` : n === 0 ? '' : ''; }
  await show();
});
$('out').onclick = tell(async () => { await call('POST', 'logout'); location.href = '/login'; });
show().catch((e) => { $('err').textContent = e.message; });

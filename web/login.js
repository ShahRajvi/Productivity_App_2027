const $ = (id) => document.getElementById(id);
(async () => {
  const join = location.pathname === '/join', t = location.hash.slice(1); let mode = join ? 'join' : 'login';
  if (!join) { const s = await (await fetch('/api/state')).json().catch(() => ({})); if (s.me) return location.replace('/'); if (s.setup) mode = 'setup'; }
  $('lead').textContent = { join: 'Choose a password to finish.', login: 'Sign in to your worlds.', setup: 'Make the first account on this server.' }[mode]; $('go').textContent = { join: 'Save and open', login: 'Sign in', setup: 'Create account' }[mode];
  $('l-code').hidden = mode !== 'setup'; $('l-name').hidden = join; $('hint').hidden = mode === 'login'; $('pass').autocomplete = mode === 'login' ? 'current-password' : 'new-password'; $('f').hidden = false; (mode === 'setup' ? $('code') : join ? $('pass') : $('name')).focus();
  $('f').onsubmit = async (e) => {
    e.preventDefault(); $('go').disabled = true; $('say').textContent = '';
    try { const r = await fetch('/api/' + mode, { method: 'POST', headers: { 'X-LW': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('code').value, name: $('name').value, password: $('pass').value, token: t }) }); if (r.ok) return location.replace('/'); $('say').textContent = (await r.json()).say; } catch { $('say').textContent = 'The server can’t be reached.'; }
    $('go').disabled = false;
  };
})();

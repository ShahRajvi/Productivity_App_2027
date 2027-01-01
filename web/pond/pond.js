// A koi pond seen from above. POND.mount(canvas) starts it; POND.set({ open: [bool], sky }) gives one lily pad per task.
{
let cv, g, w = 0, h = 0, pads = [], fish = [], rings = [], lamps = [], sky = 'day', last = 0, food = null, fresh = false;
const still = matchMedia('(prefers-reduced-motion:reduce)'), TAU = Math.PI * 2;
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const KOI = [['#F7F1E8', '#D9532F'], ['#F4C65A', '#E08A2C'], ['#FAF6F0', '#E2643A'], ['#EFE9E2', '#2F3442'], ['#E8703C', '#F9EFE4'], ['#FAF6F0', '#D9532F'], ['#F6DDA8', '#FFF8EA'], ['#F7F1E8', '#C9452C']];
const LOTUS = [['#FFFFFF', '#F7D9DF'], ['#F9CBD6', '#E892AC'], ['#FFF3DC', '#F3CF9A'], ['#E3D3F5', '#B796DC']];
function layout(n) {
  seed = 41; const R = Math.max(15, Math.min(44, Math.sqrt(w * h / Math.max(6, n)) * .2)), wide = w > 700, top = wide ? 0 : 104, base = wide ? 6 : 76, side = Math.max(16, (w - 1240) / 2);
  const p = Array.from({ length: n }, (_, i) => ({ x: (i + .5) / n * w, y: top + rnd() * (h - top), r: R * (.82 + rnd() * .36), a: rnd() * TAU, k: i % 4, o: 0 }));
  for (let s = 0; s < 220; s++) {
    for (const a of p) { for (const b of p) { if (a === b) continue; const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1, m = R * 3.5; if (d < m) { a.x += dx / d * (m - d) * .12; a.y += dy / d * (m - d) * .12; } }
      if (wide && a.x < 420 + side && a.y < 128 + a.r) { a.x += 4; a.y += 3; }
      if (wide && a.x > w - 250 - side - a.r && a.y > h - 74 - a.r) { a.x -= 2; a.y -= 4; }   // the view switch
      if (wide && a.x > w * .84 && a.y < 96 + a.r) { a.x -= 2; a.y += 3; }   // the corner flowers
      if (wide && a.x < w * .16 && a.y > h - 60 - a.r) { a.x += 3; a.y -= 3; }
      a.x = Math.max(a.r + 8, Math.min(w - a.r - 8, a.x)); a.y = Math.max(top + a.r, Math.min(h - a.r - base, a.y)); }
  }
  return p;
}
function koi() {
  seed = 23; const n = w > 900 ? 8 : w > 500 ? 6 : 4;
  fish = Array.from({ length: n }, (_, i) => { const x = rnd() * w, y = rnd() * h, a = rnd() * TAU, L = (w > 700 ? 1 : .78) * (30 + rnd() * 15); return { x, y, a, v: 14 + rnd() * 12, turn: 0, t: rnd() * 9, L, c: KOI[i % KOI.length], s: 1 + rnd() * 1e6 | 0, b: Array.from({ length: 11 }, (_, k) => [x - Math.cos(a) * k * L / 10, y - Math.sin(a) * k * L / 10]) }; });
  lamps = [[.2, .24], [.6, .16], [.86, .7]].map(([x, y], i) => ({ x: x * w, y: y * h, p: i * 2 }));
}
function size() {
  const b = cv.getBoundingClientRect(); if (!b.width) return false;
  const d = Math.min(2, devicePixelRatio || 1);
  if (Math.abs(b.width - w) > 1 || Math.abs(b.height - h) > 1) { w = b.width; h = b.height; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); const was = pads; pads = layout(was.length); pads.forEach((p, i) => { p.o = was[i].o; p.want = was[i].want; }); koi(); }
  return true;
}
const WID = [.34, .72, .95, 1, .97, .88, .74, .58, .42, .27, .16];
function swim(f, dt) {
  f.t += dt; f.turn += ((Math.sin(f.t * .7 + f.s) + Math.sin(f.t * .31 + f.s * 2)) * .32 - f.turn) * dt;
  let to = null, m = 34; if (food && food.t > 0) to = [food.x, food.y]; else if (f.x < m || f.x > w - m || f.y < m || f.y > h - m) to = [w * (.3 + (f.s % 40) / 100), h / 2];
  let da = f.turn * dt; if (to) { const q = Math.atan2(to[1] - f.y, to[0] - f.x); da += Math.atan2(Math.sin(q - f.a), Math.cos(q - f.a)) * dt * (food?.t > 0 ? 1.8 : .9); }
  f.a += da; const near = food?.t > 0 && Math.hypot(food.x - f.x, food.y - f.y) < 26, v = f.v * (food?.t > 0 ? near ? .25 : 2.4 : 1), wag = Math.sin(f.t * (4 + v * .08)) * .22;
  f.x += Math.cos(f.a + wag) * v * dt; f.y += Math.sin(f.a + wag) * v * dt; f.b[0] = [f.x, f.y];
  const s = f.L / 6.2; for (let k = 1; k < 11; k++) { const [px, py] = f.b[k - 1], q = f.b[k], d = Math.hypot(q[0] - px, q[1] - py) || 1; q[0] = px + (q[0] - px) / d * s; q[1] = py + (q[1] - py) / d * s; }
}
function outline(f, dx = 0, dy = 0) {
  const l = [], r = [], W = f.L * .23; f.b.forEach(([x, y], k) => { const p = f.b[Math.max(0, k - 1)], n = f.b[Math.min(10, k + 1)], a = Math.atan2(p[1] - n[1], p[0] - n[0]), q = W * WID[k]; l.push([x - Math.sin(a) * q + dx, y + Math.cos(a) * q + dy]); r.unshift([x + Math.sin(a) * q + dx, y - Math.cos(a) * q + dy]); });
  const hx = f.b[0][0] + Math.cos(f.a) * W * .8 + dx, hy = f.b[0][1] + Math.sin(f.a) * W * .8 + dy, all = [[hx, hy], ...l, ...r];
  g.beginPath(); for (let i = 0; i < all.length; i++) { const a = all[i], b = all[(i + 1) % all.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; i ? g.quadraticCurveTo(a[0], a[1], mx, my) : g.moveTo(mx, my); } g.quadraticCurveTo(all[0][0], all[0][1], (all[0][0] + all[1][0]) / 2, (all[0][1] + all[1][1]) / 2); g.closePath();
}
function fin(x, y, a, L, q, col) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * .5, -q, L, -q * .7); g.quadraticCurveTo(L * .72, 0, L, q * .7); g.quadraticCurveTo(L * .5, q, 0, 0); g.fillStyle = col; g.fill(); g.restore(); }
function drawFish(f) {
  const W = f.L * .23, T = f.b[10], U = f.b[8], ta = Math.atan2(T[1] - U[1], T[0] - U[0]) + Math.sin(f.t * 5) * .25;
  g.save(); g.globalAlpha = .26; g.fillStyle = '#06122B'; outline(f, 7, 12); g.fill(); g.restore();
  fin(T[0], T[1], ta, f.L * .62, W * 1.3, f.c[0] + 'B8');
  const S = f.b[2], beat = Math.sin(f.t * 3) * .16; for (const s of [-1, 1]) fin(S[0] - Math.sin(f.a) * W * .8 * s, S[1] + Math.cos(f.a) * W * .8 * s, f.a + s * (2.15 + beat), f.L * .34, W * .62, f.c[0] + 'A8');
  outline(f); const b = f.b[4], q = g.createRadialGradient(b[0], b[1], 1, b[0], b[1], f.L * .8); q.addColorStop(0, f.c[0]); q.addColorStop(1, f.c[0] + 'E0'); g.fillStyle = q; g.fill();
  g.save(); g.clip(); g.fillStyle = f.c[1]; let z = f.s; const n = () => (z = z * 16807 % 2147483647) / 2147483647;
  for (const k of [0, 3, 6, 8]) { const p = f.b[k]; g.beginPath(); g.ellipse(p[0] + (n() - .5) * W, p[1] + (n() - .5) * W, W * (.65 + n() * .5), W * (.5 + n() * .4), n() * 3, 0, TAU); g.fill(); } g.restore();
  g.strokeStyle = '#ffffff55'; g.lineWidth = 1.2; g.beginPath(); f.b.slice(1, 8).forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
}
function drawPad(p, t) {
  const x = p.x + Math.sin(t * .35 + p.a) * 2.5, y = p.y + Math.cos(t * .3 + p.a * 2) * 2, r = p.r, a = p.a + Math.sin(t * .2 + p.a) * .06;
  const leaf = (dx, dy) => { g.beginPath(); g.moveTo(x + dx - Math.cos(a) * r * .1, y + dy - Math.sin(a) * r * .1); g.arc(x + dx, y + dy, r, a + .24, a + TAU - .24); g.closePath(); };
  g.save(); g.fillStyle = '#04102655'; leaf(5, 9); g.fill();
  const q = g.createRadialGradient(x - r * .3, y - r * .4, r * .1, x, y, r * 1.05); if (sky === 'day') { q.addColorStop(0, '#7FA97C'); q.addColorStop(1, '#3E7560'); } else { q.addColorStop(0, '#5F8F78'); q.addColorStop(1, '#2B5650'); }
  g.fillStyle = q; leaf(0, 0); g.fill(); g.strokeStyle = '#CFE6C638'; g.lineWidth = 1; for (let k = 1; k < 13; k++) { const b = a + .24 + k * (TAU - .48) / 13; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * r * .9, y + Math.sin(b) * r * .9); g.stroke(); } g.strokeStyle = '#DCEBCB55'; g.lineWidth = 1.3; leaf(0, 0); g.stroke();
  const [c0, c1] = LOTUS[p.k], o = p.o, e = o < 1 ? 1 - Math.pow(1 - o, 3) : 1;
  if (o > 0) {
    const G = g.createRadialGradient(x, y, 0, x, y, r * 1.7); G.addColorStop(0, `rgba(255,240,214,${.5 * e})`); G.addColorStop(1, 'rgba(255,240,214,0)'); g.fillStyle = G; g.beginPath(); g.arc(x, y, r * 1.7, 0, TAU); g.fill();
    for (const [n, s, off, wd] of [[9, .93, 0, .25], [8, .68, .35, .22], [6, .42, .1, .17]]) for (let k = 0; k < n; k++) { const b = k * TAU / n + off + p.a, L = r * s * e; g.save(); g.translate(x, y); g.rotate(b); const m = g.createLinearGradient(0, 0, L, 0); m.addColorStop(0, c1); m.addColorStop(.75, c0); g.fillStyle = m; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .3, -r * wd * 1.35, L * .8, -r * wd, L, 0); g.bezierCurveTo(L * .8, r * wd, L * .3, r * wd * 1.35, 0, 0); g.fill(); g.strokeStyle = c1 + '99'; g.lineWidth = .7; g.stroke(); g.restore(); }
    g.fillStyle = '#F2C45E'; g.beginPath(); g.arc(x, y, r * .15 * e, 0, TAU); g.fill();
  } else { g.fillStyle = c1; for (let k = 0; k < 5; k++) { const b = k * TAU / 5; g.beginPath(); g.arc(x + Math.cos(b) * r * .1, y + Math.sin(b) * r * .1, r * .1, 0, TAU); g.fill(); } g.fillStyle = '#FFF4D8'; g.beginPath(); g.arc(x, y, r * .06, 0, TAU); g.fill(); }
  g.restore();
}
function frame(now) {
  if (!still.matches) requestAnimationFrame(frame);
  if (document.hidden || !cv.offsetParent || now - last < 30) return;
  const b = cv.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) { last = now; return; }
  const dt = Math.min(.06, (now - last) / 1000 || .03); last = now; paint(dt, now / 1000);
}
function paint(dt, t) {
  if (!size()) return; g.clearRect(0, 0, w, h);
  if (food) food.t -= dt; for (const f of fish) { if (dt) swim(f, dt); drawFish(f); }
  if (sky !== 'day') for (const l of lamps) { const x = l.x + Math.sin(t * .2 + l.p) * 9, y = l.y + Math.cos(t * .17 + l.p) * 6, G = g.createRadialGradient(x, y, 0, x, y, 84); G.addColorStop(0, 'rgba(255,196,110,.75)'); G.addColorStop(1, 'rgba(255,190,100,0)'); g.fillStyle = G; g.beginPath(); g.arc(x, y, 84, 0, TAU); g.fill(); g.save(); g.translate(x, y); g.rotate(.2 + Math.sin(t * .3 + l.p) * .1); g.fillStyle = '#F7B956'; g.beginPath(); g.roundRect(-10, -10, 20, 20, 4); g.fill(); g.fillStyle = '#FFE9AE'; g.beginPath(); g.roundRect(-6, -6, 12, 12, 3); g.fill(); g.restore(); }
  for (const p of pads) { if (p.want && p.o < 1) p.o = still.matches ? 1 : Math.min(1, p.o + dt / 1.6); if (!p.want && p.o > 0) p.o = still.matches ? 0 : Math.max(0, p.o - dt / .8); }
  rings = rings.filter((r) => (r.t += dt) < 2.4); for (const r of rings) for (const d of [0, .35]) { const u = (r.t - d) / 2; if (u < 0 || u > 1) continue; g.strokeStyle = `rgba(235,246,255,${(1 - u) * .6})`; g.lineWidth = 2; g.beginPath(); g.arc(r.x, r.y, r.r + u * 60, 0, TAU); g.stroke(); }
  for (const p of pads) drawPad(p, t);
}
window.POND = {
  mount(c) { if (cv) return; cv = c; g = c.getContext('2d'); c.addEventListener('pointerdown', (e) => { const b = c.getBoundingClientRect(); food = { x: e.clientX - b.left, y: e.clientY - b.top, t: 5 }; rings.push({ x: food.x, y: food.y, r: 4, t: 0 }); }); if (still.matches) new ResizeObserver(() => paint(0, 0)).observe(c); else requestAnimationFrame(frame); },
  set(s) {
    sky = s.sky; if (s.open.length !== pads.length) { const o = pads.map((p) => p.o); pads = Array.from(w ? layout(s.open.length) : s.open, (p, i) => ({ ...(w ? p : { x: 0, y: 0, r: 1, a: 0, k: 0 }), o: o[i] || 0 })); }
    // A finished task opens a lotus: the order on the list doesn't matter, so the pond fills from its first pads.
    pads.forEach((p, i) => { if (s.open[i] && !p.want && fresh) rings.push({ x: p.x, y: p.y, r: p.r, t: 0 }); p.want = s.open[i]; if (!fresh && s.open[i]) p.o = 1; }); fresh = true;
    if (still.matches && cv) paint(0, 0);
  }
};
}

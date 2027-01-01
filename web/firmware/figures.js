/* One interactive figure per module (two for RTOS and motor control).
 * FIG[name](el) fills el once; app.js keeps the element, so a figure's state survives redraws. */
{
const $ = (el, s) => el.querySelector(s);
const range = (id, label, min, max, step, val, unit = "") =>
  `<label class="ctl" for="${id}"><span>${label} <output id="${id}-o">${val}${unit}</output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}" data-unit="${unit}"></label>`;
const val = (el, id) => { const i = $(el, "#" + id); $(el, `#${id}-o`).textContent = i.value + i.dataset.unit; return +i.value; };
const fmt = (x, n = 2) => (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toFixed(n);

const frame = el => {
  const slots = [["xPSR", "Its low 9 bits name the exception that was running. Zero means a task or main was."],
    ["pc", "The instruction to return to. After a precise fault, this is the one that failed."],
    ["lr", "Usually who called the failing function."],
    ["r12", "Rarely useful. Saved because C code may overwrite it."],
    ["r3", "Fourth argument, or scratch."], ["r2", "Third argument, or scratch."],
    ["r1", "Second argument, or scratch."], ["r0", "First argument. A null pointer often shows up here."]];
  const steps = [["Task is running", "The task uses its own stack through PSP.", "Thread", "PSP", "return address", 0],
    ["Interrupt arrives", "Hardware pushes 8 words onto the task’s stack. No code has run yet.", "Thread to Handler", "PSP", "changing", 1],
    ["Handler runs", "The handler uses MSP. lr holds a code, not an address: return to a thread, pop from PSP, no FPU state.", "Handler", "MSP", "0xFFFFFFFD", 1],
    ["Handler returns", "bx lr loads that code into pc. The hardware pops the 8 words from PSP.", "Handler to Thread", "PSP", "restoring", 1],
    ["Task continues", "The task can’t tell that anything happened, apart from the time.", "Thread", "PSP", "return address", 0]];
  let s = 1, k = 1;
  const draw = () => {
    const [t, d, mode, sp, lr, on] = steps[s];
    el.innerHTML = `<div class="split"><div><p class="big">${t}</p><p>${d}</p>
      <dl class="regs"><div><dt>Mode</dt><dd>${mode}</dd></div><div><dt>Stack in use</dt><dd>${sp}</dd></div><div><dt>lr</dt><dd>${lr}</dd></div></dl>
      <div class="row"><button id="fr-b" ${s ? "" : "disabled"}>Back</button><button class="pri" id="fr-n">${s < 4 ? "Next step" : "Start again"}</button></div></div>
      <div class="stack ${on ? "" : "off"}"><small>Task stack, high addresses at the top</small>${slots.map((x, i) =>
        `<button data-k="${i}" aria-pressed="${on && i === k}" ${on ? "" : "disabled"}>${on ? x[0] : "free"}</button>`).join("")}<small>${on ? "PSP points at r0" : "PSP points above this space"}</small></div></div>
      <p class="say" aria-live="polite">${on ? `<b>${slots[k][0]}</b> in a crash report: ${slots[k][1]}` : "Step forward to see the stacked frame."}</p>`;
    $(el, "#fr-n").onclick = () => { s = (s + 1) % 5; draw(); $(el, "#fr-n").focus(); };
    $(el, "#fr-b").onclick = () => { s--; draw(); };
    el.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { k = +b.dataset.k; draw(); $(el, `[data-k="${k}"]`).focus(); });
  };
  draw();
};

/* Same task set as lab 2: low takes the lock at 0, high wants it at 5, medium wakes at 10. */
window.simInversion = (mutex, hold, med) => {
  const lanes = { high: [], medium: [], low: [] }; let left = hold, m = med, h = 3, t = 0, got = null;
  const put = (n, k) => { const L = lanes[n], z = L[L.length - 1]; z && z.k === k && z.e === t ? z.e++ : L.push({ k, s: t, e: t + 1 }); };
  while (t < 1000 && (left > 0 || m > 0 || h > 0)) {
    const wants = t >= 5 && h > 0, locked = left > 0;
    if (wants && !locked) { got ??= t; put("high", "run"); h--; }
    else {
      if (wants) put("high", "wait");
      const medReady = t >= 10 && m > 0;
      if (locked && (!medReady || (mutex && wants))) { put("low", mutex && wants ? "boost" : "lock"); left--; if (medReady) put("medium", "ready"); }
      else if (medReady) { put("medium", "run"); m--; if (locked) put("low", "stall"); }
    }
    t++;
  }
  return { lanes, wait: got - 5, end: t };
};
const inversion = el => {
  el.innerHTML = `<div class="controls"><fieldset class="seg"><legend>Lock type</legend>
    <label><input type="radio" name="iv" id="iv-s" checked><span>Binary semaphore</span></label><label><input type="radio" name="iv" id="iv-m"><span>Mutex</span></label></fieldset>
    ${range("iv-h", "Low holds the lock for", 6, 40, 1, 20, " ms")}${range("iv-w", "Medium runs for", 0, 250, 10, 200, " ms")}</div><div id="iv-out"></div>`;
  const names = { run: "running", wait: "waiting for the lock", ready: "ready, not running", lock: "holds the lock", boost: "raised to high priority", stall: "preempted, still holds the lock" };
  const draw = () => {
    const r = simInversion($(el, "#iv-m").checked, val(el, "iv-h"), val(el, "iv-w")), ok = r.wait <= 50;
    $(el, "#iv-out").innerHTML = `<p class="big">High waits ${r.wait} ms <span class="tag ${ok ? "ok" : "bad"}">${ok ? "Meets" : "Misses"} its 50 ms deadline</span></p>
      <div class="lanes">${Object.entries(r.lanes).map(([n, L]) => `<b>${n[0].toUpperCase() + n.slice(1)}</b><div class="lane">${L.map(x => {
        const w = (x.e - x.s) / r.end * 100;
        return `<i class="k-${x.k}" style="left:${x.s / r.end * 100}%;width:${w}%" title="${names[x.k]}, ${x.s} to ${x.e} ms"></i>`; }).join("")}</div>`).join("")}
      <span></span><div class="axis"><span>0</span><span>${r.end} ms</span></div></div>
      <p class="key"><span><i class="k-run"></i>running</span><span><i class="k-lock"></i>running with the lock</span><span><i class="k-wait"></i>waiting</span></p>`;
  };
  el.oninput = draw; draw();
};

window.responseTimes = (tasks, B) => tasks.map(([, C], i) => {
  const D = tasks[i][2], it = [C + B];
  for (let n = 0; n < 60; n++) {
    const R = it[it.length - 1], x = +(C + B + tasks.slice(0, i).reduce((a, h) => a + Math.ceil(+(R / h[2]).toFixed(6)) * h[1], 0)).toFixed(4);
    if (x === R) break; it.push(x); if (x > D) break;
  }
  return { it, R: it[it.length - 1], ok: it[it.length - 1] <= D };
});
const rta = el => {
  const T = [["Acquire", 0.2, 1], ["Filter", 1, 5], ["Comms", 5, 20]];
  el.innerHTML = `<p>Most urgent task first. Change any number.</p><div class="scroll"><table class="num"><thead><tr><th>Task</th><th>Run time, ms</th><th>Period, ms</th><th>Worst response</th></tr></thead><tbody>${T.map((t, i) =>
    `<tr><td>${t[0]}</td><td><input id="rt-c${i}" type="number" min="0.1" step="0.1" value="${t[1]}" aria-label="${t[0]} run time in ms"></td><td><input id="rt-t${i}" type="number" min="0.5" step="0.5" value="${t[2]}" aria-label="${t[0]} period in ms"></td><td id="rt-r${i}"></td></tr>`).join("")}</tbody></table></div>
    <label class="ctl inline" for="rt-b"><span>Blocking by less urgent work, ms</span><input id="rt-b" type="number" min="0" step="0.1" value="0.5"></label><p class="say" id="rt-s" aria-live="polite"></p>`;
  const draw = () => {
    const n = id => Math.max(0, +$(el, id).value || 0);
    const set = T.map((t, i) => [t[0], n("#rt-c" + i), Math.max(0.1, n("#rt-t" + i))]), r = responseTimes(set, n("#rt-b"));
    const u = set.reduce((a, t) => a + t[1] / t[2], 0), order = set.every((t, i) => !i || t[2] >= set[i - 1][2]);
    r.forEach((x, i) => $(el, "#rt-r" + i).innerHTML = `<b>${x.ok ? +x.R.toFixed(2) + " ms" : "over " + set[i][2] + " ms"}</b> <span class="tag ${x.ok ? "ok" : "bad"}">${x.ok ? "Meets" : "Misses"}</span><br><small>${x.it.map(v => +v.toFixed(2)).join(", ")}</small>`);
    $(el, "#rt-s").textContent = `CPU load is ${(u * 100).toFixed(0)}%. The rate-monotonic quick test allows 78% for three tasks${u > 0.7798 ? ", so only the response times can settle it" : ""}.` + (order ? "" : " The periods are out of order: a shorter period should be more urgent.");
  };
  el.oninput = draw; draw();
};

const ring = el => {
  let head = 6, tail = 3, n = 6, buf = [null, null, null, 4, 5, 6, null, null], msg = "The producer writes only head, and the consumer writes only tail. That is why no lock is needed.";
  const draw = () => {
    const h = head & 7, t = tail & 7, used = head - tail;
    el.innerHTML = `<div class="ring">${buf.map((v, i) => { const full = ((i - t) & 7) < used;
      return `<div class="${full ? "full" : ""}"><small>${i === h ? "head" : ""}${i === h && i === t ? ", " : ""}${i === t ? "tail" : ""}&nbsp;</small><b>${full ? v : ""}</b><small>${i}</small></div>`; }).join("")}</div>
      <p class="big">${used} of 8 used <small>head ${head}, tail ${tail}</small></p>
      <div class="row"><button class="pri" id="rg-p">Producer: push</button><button id="rg-c">Consumer: pop</button></div><p class="say" aria-live="polite">${msg}</p>`;
    $(el, "#rg-p").onclick = () => { if (used === 8) msg = "Full: head − tail is 8. Decide what your system does here: drop the newest, drop the oldest, or raise a fault.";
      else { buf[h] = ++n; head++; msg = `Write slot ${h} first, then publish head with release order. Publish first, and the consumer could read an empty slot.${h === 7 ? " The index wrapped with & 7, with no division." : ""}`; } draw(); $(el, "#rg-p").focus(); };
    $(el, "#rg-c").onclick = () => { if (!used) msg = "Empty: head equals tail. The counters run freely, so empty and full never look the same.";
      else { msg = `Load head with acquire order, read ${buf[t]} from slot ${t}, then publish tail.`; tail++; } draw(); $(el, "#rg-c").focus(); };
  };
  draw();
};

window.arbitrate = (a, b) => { const bit = (x, i) => x >> (10 - i) & 1; let lost = -1, who = "";
  for (let i = 0; i < 11 && lost < 0; i++) if (bit(a, i) !== bit(b, i)) { lost = i; who = bit(a, i) ? "A" : "B"; }
  return { lost, who, bits: [...Array(11)].map((_, i) => [bit(a, i), bit(b, i)]) }; };
const can = el => {
  el.innerHTML = `<div class="controls"><label class="ctl" for="cn-a"><span>Node A identifier, hex</span><input id="cn-a" value="123" maxlength="3" autocomplete="off"></label><label class="ctl" for="cn-b"><span>Node B identifier, hex</span><input id="cn-b" value="120" maxlength="3" autocomplete="off"></label></div><div id="cn-o"></div>`;
  const draw = () => {
    const p = id => /^[0-7]?[0-9a-f]{1,2}$/i.test($(el, id).value.trim()) ? parseInt($(el, id).value, 16) : null, a = p("#cn-a"), b = p("#cn-b"), o = $(el, "#cn-o");
    if (a === null || b === null) { o.innerHTML = `<p class="say">Enter identifiers from 000 to 7FF.</p>`; return; }
    const r = arbitrate(a, b), cell = (v, off, hit) => `<i class="${v ? "rec" : "dom"} ${off ? "gone" : ""} ${hit ? "hit" : ""}">${off ? "" : v}</i>`;
    const line = (n, k) => `<b>${n}</b><div>${r.bits.map((x, i) => cell(x[k], r.who === n.slice(-1) && i > r.lost, r.who === n.slice(-1) && i === r.lost)).join("")}</div>`;
    o.innerHTML = `<div class="bits">${line("Node A", 0)}${line("Node B", 1)}<b>Bus</b><div>${r.bits.map((x, i) => cell(r.lost < 0 || i < r.lost ? x[0] : r.who === "A" ? x[1] : x[0])).join("")}</div></div>
      <p class="say" aria-live="polite">${r.lost < 0 ? "Same identifier: arbitration can’t separate them, and different data then causes an error. Each identifier needs one sender." :
        `Node ${r.who} sends 1 at bit ${10 - r.lost}, reads 0, and stops. Node ${r.who === "A" ? "B" : "A"} never notices, and its frame continues with no time lost.`}</p>`;
  };
  el.oninput = draw; draw();
};

/* Speed loop on a DC motor. R 0.5 ohm, Kt = Ke = 0.05, J 0.002, supply limited to 14 V. */
window.simMotor = (kp, ki, aw) => {
  const dt = 0.001, ref = 200, lim = 14, pts = []; let w = 0, I = 0, pk = 0;
  for (let k = 0; k < 3000; k++) {
    const t = k * dt, e = ref - w, u0 = kp * e + I, u = Math.max(-lim, Math.min(lim, u0));
    if (!aw || u === u0 || u0 * e < 0) I += ki * e * dt;
    const i = (u - 0.05 * w) / 0.5; w += (0.05 * i - 1e-4 * w - (t >= 2 ? 0.15 : 0)) / 0.002 * dt;
    if (t < 2) pk = Math.max(pk, w); if (k % 10 === 0) pts.push([t, w]);
  }
  return { pts, over: Math.max(0, (pk / ref - 1) * 100), before: pts[199][1], dip: Math.min(...pts.slice(200).map(p => p[1])), end: w };
};
const pid = el => {
  el.innerHTML = `<div class="controls">${range("pd-p", "Kp", 0.02, 0.6, 0.02, 0.1)}${range("pd-i", "Ki", 0, 3, 0.1, 1)}
    <label class="chk"><input type="checkbox" id="pd-a"><span>Anti-windup</span></label></div><div class="plot"><svg role="img" aria-label="Motor speed over time"></svg><div class="tip" hidden></div></div><p class="say" id="pd-s" aria-live="polite"></p>`;
  const svg = $(el, "svg"), tip = $(el, ".tip"); let r, X, Y;
  const draw = () => {
    r = simMotor(val(el, "pd-p"), val(el, "pd-i"), $(el, "#pd-a").checked);
    const W = svg.clientWidth || 600, H = 250, L = 44, B = 28; X = t => L + t / 3 * (W - L - 8); Y = w => H - B - w / 320 * (H - B - 12);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = [0, 100, 200, 300].map(v => `<line class="grid" x1="${L}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join("") +
      [0, 1, 2, 3].map(t => `<text x="${X(t)}" y="${H - 8}" text-anchor="${t === 3 ? "end" : "middle"}">${t} s</text>`).join("") +
      `<line class="ref" x1="${L}" x2="${W - 8}" y1="${Y(200)}" y2="${Y(200)}"/><line class="grid" x1="${X(2)}" x2="${X(2)}" y1="12" y2="${H - B}"/><text x="${X(2) + 6}" y="${H - B - 8}">load added</text><text x="${L + 6}" y="${Y(300) - 4}">speed, rad/s</text>
      <polyline class="line" points="${r.pts.map(p => X(p[0]).toFixed(1) + "," + Y(Math.max(0, Math.min(320, p[1]))).toFixed(1)).join(" ")}"/><line class="cross" y1="12" y2="${H - B}" visibility="hidden"/>`;
    $(el, "#pd-s").textContent = `Overshoot ${r.over.toFixed(0)}%. Just before the load: ${r.before.toFixed(0)} rad/s of 200. With the load it dips to ${r.dip.toFixed(0)} and ends at ${r.end.toFixed(0)}.` +
      (val(el, "pd-i") === 0 ? " Without integral action, the load leaves a lasting error." : !$(el, "#pd-a").checked && r.over > 8 ? " The integrator kept growing while the output sat at its 14 V limit. Try anti-windup." : "");
  };
  svg.onpointermove = e => { const b = svg.getBoundingClientRect(), t = Math.max(0, Math.min(2.99, (e.clientX - b.left - 44) / (b.width - 52) * 3)), p = r.pts[Math.round(t * 100)] || r.pts[299], c = $(svg, ".cross");
    c.setAttribute("x1", X(p[0])); c.setAttribute("x2", X(p[0])); c.setAttribute("visibility", "visible"); tip.hidden = false; tip.textContent = `${p[0].toFixed(2)} s: ${p[1].toFixed(0)} rad/s`; tip.style.left = Math.min(X(p[0]) + 8, b.width - 140) + "px"; };
  svg.onpointerleave = () => { tip.hidden = true; $(svg, ".cross").setAttribute("visibility", "hidden"); };
  el.oninput = draw; new ResizeObserver(draw).observe(svg);
};

const foc = el => {
  el.innerHTML = `<div class="controls">${range("fc-a", "Rotor electrical angle", 0, 360, 5, 40, "°")}${range("fc-e", "Angle error in firmware", -90, 90, 5, 0, "°")}</div>
    <div class="split"><svg viewBox="-120 -120 240 240" role="img" aria-label="Rotor axes and current vector" class="dial"></svg><div id="fc-o"></div></div>`;
  const draw = () => {
    const D = Math.PI / 180, th = val(el, "fc-a"), er = val(el, "fc-e"), v = (th + er + 90) * D, a = Math.cos(v), b = Math.sin(v);
    const ph = [a, -a / 2 + Math.sqrt(3) / 2 * b, -a / 2 - Math.sqrt(3) / 2 * b], q = Math.cos(er * D), d = -Math.sin(er * D);
    const arm = (deg, len, c, t) => { const x = Math.cos(deg * D), y = -Math.sin(deg * D); return `<line class="${c}" x2="${x * len}" y2="${y * len}"/><text x="${x * (len + 13)}" y="${y * (len + 13) + 4}" text-anchor="middle">${t}</text>`; };
    $(el, "svg").innerHTML = `<circle r="92" class="grid"/>${arm(0, 92, "grid", "A")}${arm(120, 92, "grid", "B")}${arm(240, 92, "grid", "C")}<g transform="rotate(${-th})"><rect x="-46" y="-15" width="46" height="30" class="south"/><rect width="46" height="30" y="-15" class="north"/></g>${arm(th, 66, "ax", "d")}${arm(th + 90, 66, "ax", "q")}<line class="cur" x2="${a * 58}" y2="${-b * 58}"/><circle r="5" class="dot" cx="${a * 58}" cy="${-b * 58}"/>`;
    const bar = (n, x) => `<b>${n}</b><div class="pm"><i style="${x < 0 ? "right" : "left"}:50%;width:${Math.abs(x) * 50}%"></i></div><span>${fmt(x)}</span>`;
    $(el, "#fc-o").innerHTML = `<div class="bars3">${bar("Phase a", ph[0])}${bar("Phase b", ph[1])}${bar("Phase c", ph[2])}<hr>${bar("d, true", d)}${bar("q, true", q)}</div>
      <p class="say">${er === 0 ? "Turn the rotor: the phase currents swing, while d stays at 0 and q at 1. The controller sees constants." : `Same current, but only ${Math.round(q * 100)}% of the torque. The rest is d current, which only makes heat. The firmware can’t see this, because its own d and q still look right.`}</p>`;
  };
  el.oninput = draw; draw();
};

window.capability = (m, s) => { const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x ** 2)); return x < 0 ? -y : y; };
  const cdf = x => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2))); return { cp: 2 / (6 * s), cpk: Math.min(11 - m, m - 9) / (3 * s), out: cdf(9) + 1 - cdf(11) }; };
const cpk = el => {
  el.innerHTML = `<div class="controls">${range("cp-m", "Process mean", 9, 11, 0.05, 10.4)}${range("cp-s", "Standard deviation", 0.08, 0.6, 0.02, 0.2)}</div><div class="plot"><svg role="img" aria-label="Distribution against tolerance limits"></svg></div><div id="cp-o"></div>`;
  const svg = $(el, "svg"), draw = () => {
    const m = val(el, "cp-m"), s = val(el, "cp-s"), c = capability(m, s), W = svg.clientWidth || 600, H = 210, X = x => (x - 8) / 4 * W, Y = p => H - 30 - p * (H - 60);
    const path = (a, b) => { let p = `M${X(a)},${Y(0)}`; for (let x = a; x <= b + 1e-9; x += 0.02) p += `L${X(x).toFixed(1)},${Y(Math.exp(-((x - m) ** 2) / (2 * s * s))).toFixed(1)}`; return p + `L${X(b)},${Y(0)}Z`; };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `<path class="area" d="${path(9, 11)}"/><path class="bad" d="${path(8, 9)}"/><path class="bad" d="${path(11, 12)}"/>` + [[9, "LSL 9"], [11, "USL 11"]].map(([x, t]) => `<line class="ref" x1="${X(x)}" x2="${X(x)}" y1="22" y2="${Y(0)}"/><text x="${X(x)}" y="14" text-anchor="middle">${t}</text>`).join("") + `<line class="grid" x2="${W}" y1="${Y(0)}" y2="${Y(0)}"/><text x="${X(m)}" y="${H - 8}" text-anchor="middle">mean ${m}</text>`;
    const pct = c.out * 100;
    $(el, "#cp-o").innerHTML = `<div class="trio"><p><b>${c.cp.toFixed(2)}</b>Cp, spread only</p><p><b>${c.cpk.toFixed(2)}</b>Cpk, spread and centering</p><p><b>${pct >= 0.1 ? pct.toFixed(1) + "%" : pct * 1e4 >= 1 ? Math.round(pct * 1e4) + " ppm" : "under 1 ppm"}</b>out of limits</p></div>
      <p class="say">${c.cp - c.cpk > 0.3 ? "Cp is well above Cpk, so moving the mean to 10 is the cheap fix. Calibration often does exactly that." : c.cpk < 1.33 ? "The process is close to centered but too wide. Find the source of the spread; no offset will help." : "Capable by the common 1.33 rule. Check that the gauge itself isn’t the main source of spread."}</p>`;
  };
  el.oninput = draw; new ResizeObserver(draw).observe(svg);
};

const trace = el => {
  const N = [["Hazard", "The shaft keeps turning after release", "New harm or new use: go back through every control, requirement and test below it."],
    ["Risk control", "Independent trip when speed doesn’t fall", "Check that the hazard is still covered, then redo the requirement, code and tests."],
    ["Requirement", "Outputs off within 50 ms of a stall", "Check it still delivers the control. Review the code and rewrite the test limits."],
    ["Code", "fault_manager.c, stall monitor", "Re-run unit and integration tests, and check the timing budget again."],
    ["Test", "TC-014: hold the shaft, measure the trip", "Confirm it still proves the requirement. Results from the old test no longer count."]];
  let k = 2;
  const draw = () => { el.innerHTML = `<p>Pick the item that changed.</p><div class="chain">${N.map((n, i) => `<button data-k="${i}" aria-pressed="${i === k}" class="${i > k ? "hit" : ""}"><b>${n[0]}</b>${n[1]}</button>`).join("")}</div><p class="say" aria-live="polite">${N[k][2]}</p>`;
    el.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { k = +b.dataset.k; draw(); $(el, `[data-k="${k}"]`).focus(); }); };
  draw();
};

const ab = el => {
  const S = [["Running version 1 from slot A", "v1, confirmed", 100, "empty", 0, "A", "Slot A boots. Nothing has changed."],
    ["Writing version 2 into slot B", "v1, confirmed", 100, "v2, partial", 45, "A", "Slot A boots. The partial image has no valid signature, so it is erased and sent again."],
    ["Image complete, checking its signature", "v1, confirmed", 100, "v2, unverified", 100, "A", "Slot A boots. The boot flag has not moved yet."],
    ["Boot flag set: try slot B once", "v1, fallback", 100, "v2, trial", 100, "B, trial", "The flag write either happened or didn’t. If it did, slot B gets its trial. If not, slot A boots."],
    ["Version 2 is running its health checks", "v1, fallback", 100, "v2, trial", 100, "B, trial", "The trial was used up without a confirm, so slot A boots. The same happens if version 2 crashes."],
    ["Version 2 confirmed itself", "v1, old", 100, "v2, confirmed", 100, "B", "Slot B boots. Slot A is now free for the next update."]];
  let s = 1, cut = false;
  const draw = () => { const x = S[s];
    el.innerHTML = `<p class="big">${x[0]}</p><div class="flash"><div class="boot">Bootloader and public key<br><small>write-protected</small></div>
      <div class="${x[5][0] === "A" ? "sel" : ""}"><b>Slot A</b><span>${x[1]}</span><i style="width:${x[2]}%"></i></div><div class="${x[5][0] === "B" ? "sel" : ""}"><b>Slot B</b><span>${x[3]}</span><i style="width:${x[4]}%"></i></div><div class="state">Boot flag<br><b>${x[5]}</b></div></div>
      <div class="row"><button class="pri" id="ab-n">${s < 5 ? "Next step" : "Start again"}</button><button id="ab-c">Cut power now</button></div><p class="say" aria-live="polite">${cut ? "<b>Power returns.</b> " + x[6] : "At every step, ask what boots if the power stops here."}</p>`;
    $(el, "#ab-n").onclick = () => { s = (s + 1) % 6; cut = false; draw(); $(el, "#ab-n").focus(); }; $(el, "#ab-c").onclick = () => { cut = true; draw(); $(el, "#ab-c").focus(); }; };
  draw();
};

const layers = el => {
  const R = [["Scheduler", 2, 2, 2], ["Hardware description", 0, 2, 2], ["Common driver API", 0, 2, 2], ["Networking", 1, 2, 2], ["Bluetooth", 0, 2, 2], ["File systems", 1, 2, 2], ["Update and secure boot", 1, 1, 1], ["Separate address spaces", 3, 3, 2]], W = ["you supply it", "add-on", "built in", "not on an MCU"];
  el.innerHTML = `<p>What you get, and what you still have to find or write.</p><div class="matrix"><span></span><b>FreeRTOS kernel</b><b>Zephyr</b><b>Linux</b>${R.map(r => `<span>${r[0]}</span>${r.slice(1).map(v => `<i class="v${v}">${W[v]}</i>`).join("")}`).join("")}</div>
    <p class="say">FreeRTOS add-ons include FreeRTOS-Plus-TCP. Zephyr pairs with MCUboot, and Linux often with U-Boot. On an MCU, an MPU can restrict what a task may touch, but it doesn’t give it a separate address space.</p>`;
};

const arch = el => {
  const L = [["Application", ["Position, speed and current loops:m5", "Fault manager:m10", "Calibration mode:m6"]], ["Services", ["FreeRTOS tasks and queues:m2", "Acquisition library:m3", "Safety monitor:m7"]],
    ["Drivers", ["UART and SPI with DMA:m4", "CAN FD:m4", "Flash storage:m6"]], ["Startup", ["Signed A/B bootloader:m8", "Startup and crash report:m1"]], ["Hardware", ["STM32G4:m1", "Motor driver and sensors:m5", "Second node on Zephyr:m9"]]];
  el.innerHTML = `<p>The capstone, and the module where you build each part.</p><div class="arch">${L.map(([n, b]) => `<b>${n}</b><div>${b.map(x => { const [t, m] = x.split(":"); return `<a href="#${m}">${t}<small>Module ${m.slice(1)}</small></a>`; }).join("")}</div>`).join("")}</div>`;
};

window.FIG = { frame, inversion, rta, ring, can, pid, foc, cpk, trace, ab, layers, arch };
window.FIGS = { m1: [["frame", "What the hardware saves when an interrupt arrives"]], m2: [["inversion", "Priority inversion, with the timing of lab 2"], ["rta", "Response-time calculator, starting from lab 3’s tasks"]],
  m3: [["ring", "A lock-free ring buffer"]], m4: [["can", "CAN arbitration, bit by bit"]], m5: [["pid", "Speed control and integrator windup"], ["foc", "Why FOC controls d and q"]],
  m6: [["cpk", "Is the process capable?"]], m7: [["trace", "What a change makes you re-verify"]], m8: [["ab", "An update that survives a power cut"]], m9: [["layers", "FreeRTOS, Zephyr and Linux compared"]], m10: [["arch", "The capstone’s architecture"]] };
}

/* Loads lessons/mN.md and turns its small Markdown into HTML.
 * A file is split by lines "## <topic or build id>". Extras: {{fig:name}}, {{lab:folder}},
 * "?? question" followed by "== answer", and "> note". */
window.Lessons = (() => {
  const cache = {}, wait = {};
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const text = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^\s*](?:[^*]*[^\s*])?)\*(?!\w)/g, "$1<i>$2</i>").replace(/\[([^\]]+)\]\((https:[^)\s]+|#[\w-]+)\)/g, '<a href="$2">$1</a>');
  /* code spans are set aside first, so that * and [ inside them stay as they are */
  const inl = s => { const c = []; return text(s.replace(/`([^`]+)`/g, (_, x) => `\u0001${c.push(x) - 1}\u0001`)).replace(/\u0001(\d+)\u0001/g, (_, n) => `<code>${esc(c[n])}</code>`); };
  /* a list item, with an optional "- " list indented under it */
  const item = x => { const L = x.split("\n"), k = L.findIndex((l, i) => i && /^\s+- /.test(l)), join = a => inl(a.map(l => l.trim()).join(" ")); return k < 0 ? `<li>${join(L)}</li>` : `<li>${join(L.slice(0, k))}<ul>${L.slice(k).join("\n").split(/\n(?=\s+- )/).map(y => `<li>${join(y.trim().slice(2).split("\n"))}</li>`).join("")}</ul></li>`; };
  const block = b => {
    const L = b.split("\n");
    if (/^\{\{fig:/.test(b)) return `<div class="fig" data-fig="${b.match(/fig:(\w+)/)[1]}"></div>`;
    if (/^\{\{lab:/.test(b)) { const n = b.match(/lab:([\w-]+)/)[1]; return `<p><button data-act="lab" data-lab="${n}">Download ${n}.zip</button></p>`; }
    if (b.startsWith("### ")) return `<h2>${inl(b.slice(4))}</h2>`;
    if (L.every(l => /^- /.test(l) || /^ {2}/.test(l))) return `<ul>${b.split(/\n(?=- )/).map(x => `<li>${inl(x.slice(2).replace(/\n\s*/g, " "))}</li>`).join("")}</ul>`;
    if (/^\d+\. /.test(b)) return `<ol start="${parseInt(b, 10)}">${b.split(/\n(?=\d+\. )/).map(x => item(x.replace(/^\d+\. /, ""))).join("")}</ol>`;
    if (b.startsWith("|")) { const r = L.filter(l => !/^\|[-| ]+\|$/.test(l)).map(l => l.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => inl(c.trim().replace(/\\\|/g, "|")))); return `<div class="scroll"><table class="num"><thead><tr>${r[0].map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${r.slice(1).map(x => `<tr>${x.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; }
    if (b.startsWith("> ")) return `<div class="why"><p>${inl(L.map(l => l.replace(/^> ?/, "")).join(" "))}</p></div>`;
    if (b.startsWith("?? ")) { const [q, a] = b.slice(3).split(/\n== /); return `<details class="ask"><summary>${inl(q.replace(/\n/g, " "))}</summary><p>${inl((a || "").replace(/\n/g, " "))}</p></details>`; }
    return `<p>${inl(L.join(" "))}</p>`;
  };
  const html = md => { const out = []; md.split(/^```.*$/m).forEach((part, i) => { if (i % 2) out.push(`<div class="code"><button class="quiet" data-act="code">Copy</button><pre><code>${esc(part.replace(/^\n|\n$/g, ""))}</code></pre></div>`); else part.trim().split(/\n\s*\n/).forEach(b => b.trim() && out.push(block(b.trim()))); }); return out.join(""); };
  const parse = t => { const o = {}; t.split(/^## /m).slice(1).forEach(s => { const n = s.indexOf("\n"); o[s.slice(0, n).trim()] = s.slice(n + 1).trim(); }); return o; };
  const get = (m, again) => { if (cache[m]) return cache[m]; wait[m] ??= fetch(`lessons/${m}.md`).then(r => r.ok ? r.text() : "").catch(() => "").then(t => { cache[m] = parse(t); again(); }); return null; };
  /* a plain zip file, stored without compression, from labs.json {folder: {path: text}} */
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const zip = async name => {
    const files = Object.entries((await (await fetch("labs.json")).json())[name]), E = new TextEncoder(), parts = [], dir = []; let at = 0;
    const head = (sig, f) => { const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)), c = sig === 0x04034b50 ? 0 : 2; v.setUint32(0, sig, true); if (c) v.setUint16(4, 20, true); v.setUint16(4 + c, 20, true); v.setUint16(12 + c, 0x5C21, true); v.setUint32(14 + c, f.crc, true); v.setUint32(18 + c, f.data.length, true); v.setUint32(22 + c, f.data.length, true); v.setUint16(26 + c, f.path.length, true); if (c) v.setUint32(42, f.at, true); return v.buffer; };
    for (const [p, t] of files) { const f = { path: E.encode(name + "/" + p), data: E.encode(t), at }; f.crc = crc(f.data); parts.push(head(0x04034b50, f), f.path, f.data); dir.push(head(0x02014b50, f), f.path); at += 30 + f.path.length + f.data.length; }
    const size = dir.reduce((a, x) => a + (x.byteLength ?? x.length), 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Blob([...parts, ...dir, end.buffer], { type: "application/zip" });
  };
  return { get, html, zip };
})();

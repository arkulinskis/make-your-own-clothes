// node buytest.js <project dir>: the cutting layouts behind "how much cloth": nothing overlaps, nothing hangs over the
// edge, one-way cloth keeps every piece the same way up, prints land on the repeat, and the amounts behave.
const fs = require('fs'), path = require('path'), dir = process.argv[2] || '.';
global.window = global; global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set() {} } };
global.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() {} } };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-draw.js', 'my-sim.js', 'my-buy.js']) (0, eval)(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
MY.look = p => MY.fabric(p.fabric).look; MY.swatchUrl = () => ''; const G = MY.g;
let bad = 0, n = 0; const fail = (...a) => { bad++; if (bad < 25) console.log('FAIL', ...a); };
const cross = (a, b, c, d) => { const s = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return s(a, b, c) * s(a, b, d) < -1e-6 && s(c, d, a) * s(c, d, b) < -1e-6; };
function overlap(A, B) {
  const a = G.bbox(A), b = G.bbox(B); if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0) return false;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (cross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  return G.inside(B, A[0].x, A[0].y) || G.inside(A, B[0].x, B[0].y);
}
function check(name, dr, l, want) {
  n++;
  const P = l.placed.map(p => p.item.poly.map(q => ({ x: q.x + p.x, y: q.y + p.y })));
  if (l.fits) P.forEach((p, i) => { const b = G.bbox(p); if (b.x0 < -0.01 || b.x1 > l.width + 0.51 || b.y0 < -0.01 || b.y1 > l.length + 0.01) fail(name, 'over the edge', l.placed[i].item.label, b); for (let j = 0; j < i; j++) if (overlap(p, P[j])) fail(name, 'overlap', l.placed[i].item.label, l.placed[j].item.label); });
  if (l.oneWay && l.placed.some(p => p.item.up === false)) fail(name, 'turned on a one-way cloth');
  if (l.repeat) l.placed.forEach(p => { if (p.item.match && !p.over) { const r = (p.y - p.item.y0) / l.repeat; if (Math.abs(r - Math.round(r)) > 1e-3) fail(name, 'off the repeat', p.item.label); } });
  const count = {}; l.placed.forEach(p => { count[p.item.id] = (count[p.item.id] || 0) + (l.mode === 'folded' && !p.item.fold ? 2 : 1); });
  dr.pieces.forEach(pc => { const u = Math.ceil(MY.pieceUse(pc)[want || 'cloth']); if ((count[pc.id] || 0) < u) fail(name, pc.name, 'cut', count[pc.id], 'needs', u); });
}
for (const key of MY.PATTERN_ORDER) for (const size of ['XS', 'M', 'XXL']) for (const figure of ['straight', 'curvy']) {
  const pat = MY.PATTERNS[key], base = MY.defaultOpts(pat);
  const designs = [base]; (pat.opts || []).forEach(o => { if (o.type === 'choice') o.values.forEach(v => designs.push(Object.assign({}, base, { [o.key]: v[0] }))); });
  designs.forEach((opts, di) => {
    const dr = MY.draftProject({ pattern: key, size, figure, opts });
    for (const w of di ? [140] : [90, 112, 150, 280]) for (const mode of ['folded', 'open']) {
      check([key, size, w, mode].join(' '), dr, MY.layout(dr, w, mode, pat.sa, false));
      check([key, size, w, mode, 'one way'].join(' '), dr, MY.layout(dr, w, mode, pat.sa, true, { repeat: di ? 0 : 24 }));
    }
    if (!di) ['lining', 'fuse'].forEach(what => check([key, size, what].join(' '), dr, MY.layout(dr, 140, 'auto', pat.sa, false, { what }), what));
  });
  // more cloth for a bigger body, a print that must match and a cloth that shrinks; never less
  const plan = o => JSON.parse(MY.buyPlan({ pattern: key, size, figure, opts: base, fabric: pat.fabrics[0] }, o)), cm = o => { const l = MY.layout(MY.draftProject({ pattern: key, size, figure, opts: base }), 150, 'auto', pat.sa, !!o.oneway, { repeat: o.repeat || 0 }); return MY.buyLength(l, null, o.shrink == null ? 5 : o.shrink).cm; };
  if (cm({ shrink: 10 }) <= cm({ shrink: 0 })) fail(key, 'shrinkage makes no difference');
  if (cm({ oneway: true, repeat: 30 }) < cm({}) - 0.6) fail(key, size, 'a matched print takes less cloth', cm({ oneway: true, repeat: 30 }), cm({}));
  const p = plan({ width: 150 }); if (!p.ok || !p.rows.some(r => r.key === 'thread') || p.rows.some(r => /undefined|NaN/.test(JSON.stringify(r)))) fail(key, 'list', p.rows);
}
const l = { length: 190 }; if (Math.abs(MY.buyLength(l, null, 5).cm * 0.95 - 200) > 1e-6) fail('after the wash there must be exactly the layout and the ends left');
if (MY.yards(91.44) !== '1 yd' || MY.yards(100) !== '1 1/8 yd' || MY.yards(30) !== '3/8 yd') fail('yards', MY.yards(91.44), MY.yards(100), MY.yards(30));
if (process.argv[3]) for (const k of MY.PATTERN_ORDER) { const p = JSON.parse(MY.buyPlan({ pattern: k, size: 'M', opts: MY.defaultOpts(MY.PATTERNS[k]), fabric: MY.PATTERNS[k].fabrics[0] }, { width: 150 })); console.log('\n' + k, p.both, '|', p.how, p.over); p.rows.forEach(r => console.log('   ', r.name, '|', r.qty, '|', r.why)); }
console.log(n + ' layouts'); console.log(bad ? bad + ' PROBLEMS' : 'BUY OK'); process.exit(bad ? 1 : 0);

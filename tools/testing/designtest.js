// node designtest.js <project dir> [--sim]: "Change the design". Every combination of a pattern's design choices, at every size
// and on both figures, still sews together: seam lengths match, nothing crosses itself, pockets lie inside the piece they are
// sewn on, every seam is sewn in exactly one step, steps never speak of a piece that isn't there. --sim also sews a set of the
// new designs in the cloth simulation (slow, by hand).
const fs = require('fs'), path = require('path');
const dir = process.argv[2], sim = process.argv.includes('--sim');
global.window = global;
global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set: () => {} } };
global.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() {} } };
global.crypto = { getRandomValues: a => a };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-draw.js', 'my-sim.js']) eval(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
const MY = global.MY, G = MY.g;
let bad = 0, n = 0, combos = 0; const said = {};
const fail = (key, what, ...a) => { bad++; const k = key + what; said[k] = (said[k] || 0) + 1; if (said[k] <= 3) console.log('FAIL', key, what, ...a); };
function crosses(pts) {
  const o = (p, q, r) => { const c = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return Math.abs(c) < 1e-6 ? 0 : Math.sign(c); };
  for (let i = 0; i < pts.length; i++) for (let j = i + 2; j < pts.length; j++) { if (!i && j === pts.length - 1) continue; const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[j], d = pts[(j + 1) % pts.length]; if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return true; }
  return false;
}
function all(pat) {   // every combination of the choices (sliders at their default)
  let out = [MY.defaultOpts(pat)];
  pat.opts.filter(o => o.type === 'choice').forEach(o => { out = [].concat(...out.map(x => o.values.map(v => Object.assign({}, x, { [o.key]: v[0] })))); });
  const seen = {}; return out.filter(o => { const k = JSON.stringify(MY.settleOpts(pat, o).o); return seen[k] ? false : (seen[k] = 1); });
}
const WORDS = { collar: /collar/i, cuff: /\bcuffs?\b/i, pocket: /pocket/i };
function check(key, pat, opts, fig, size, deep) {
  n++;
  const m = MY.sizeMeasures(fig, size), pr = { pattern: key, figure: fig, size, m, opts }, dr = MY.draftProject(pr), id = JSON.stringify(opts) + ' ' + fig + ' ' + size;
  const by = {}; dr.pieces.forEach(p => { if (by[p.id]) fail(key, 'two pieces with one id', p.id); by[p.id] = p; });
  MY.seamCheck(dr).forEach(c => { if (c.missing) fail(key, 'missing seam piece', c.seam.id, id); else if (!c.ok) fail(key, 'seam lengths', c.seam.id, c.a.toFixed(1), c.b.toFixed(1), id); });
  const inStep = {}; dr.steps.forEach(s => (s.seams || []).forEach(q => { inStep[q] = (inStep[q] || 0) + 1; if (!dr.seams.some(x => x.id === q)) fail(key, 'step sews a seam that is not there', s.id, q, id); }));
  dr.seams.forEach(s => { if (inStep[s.id] !== 1) fail(key, 'a seam sewn ' + (inStep[s.id] || 0) + ' times', s.id, id); });
  if (new Set(dr.steps.map(s => s.id)).size !== dr.steps.length) fail(key, 'step ids repeat', id);
  if (key === 'shirt') { const t = JSON.stringify(dr.steps) + dr.pat.notions.join(' '); if (!by.cuff && WORDS.cuff.test(t)) fail(key, 'speaks of cuffs', id); if (!by.collar && /collar points|the fall|one collar\b|collar stays/i.test(t)) fail(key, 'speaks of a fall', id); }
  if (key !== 'jacket') { const t = JSON.stringify(dr.steps.map(s => s.title)); if (!!by.pocket !== WORDS.pocket.test(t)) fail(key, 'pocket and step disagree', id); }
  dr.pieces.forEach(pc => {
    const pts = G.outline(pc, 1.2);
    if (pts.some(p => !isFinite(p.x + p.y))) return fail(key, 'NaN', pc.id, id);
    if (deep && crosses(pts)) fail(key, 'crosses itself', pc.id, id);
    MY.markLines(pc).forEach(mk => mk.pts.forEach(q => {
      if (mk.run && /turn-up/.test(mk.label)) return;
      const f = pc.fold && Math.abs(q.x) < 0.01;
      if (!f && (!G.inside(pts, q.x, q.y) || G.polyDist(pts, q) < 0.35)) fail(key, 'mark outside its piece', pc.id, mk.label, q.x.toFixed(1), q.y.toFixed(1), id);
    }));
  });
  if (by.pocket && key !== 'tote') {   // the piece is exactly as big as the outline it is sewn on
    const host = dr.pieces.find(p => (p.marks || []).some(k => k.pocket)), mk = host && host.marks.find(k => k.pocket);
    if (!mk) fail(key, 'a pocket without a place', id); else { const a = G.bbox(mk.pts.map(q => G.P(q[0], q[1]))), b = G.bbox(by.pocket.nodes); if (Math.abs(a.w - b.w) > 0.01 || Math.abs(a.h - b.h) > 0.01) fail(key, 'pocket and place differ', id); if (b.w < 8 || b.h < 9) fail(key, 'a pocket too small for a hand', b.w.toFixed(1), b.h.toFixed(1), id); if (mk.only ? by.pocket.cut !== 1 : by.pocket.cut !== 2) fail(key, 'how many pockets to cut', id); }
  }
  if (deep) {
    const lay = MY.layout(dr, 150, 'auto', dr.pat.sa, false); if (!(lay.length > 10)) fail(key, 'lay plan', id);
    const cs = MY.copyShop(dr, { code: 'x', size: 'M' }, dr.pat.sa, 'a0'); if (!cs.pages.length || /null|NaN/.test(JSON.stringify(cs.pages))) fail(key, 'copy-shop sheets', id);
    const svg = dr.pieces.map(p => MY.pieceSvg(p, { sa: dr.pat.sa })).join(''); if (/NaN|undefined/.test(svg)) fail(key, 'drawing', id);
  }
  return dr;
}
for (const key of MY.PATTERN_ORDER) {
  const pat = MY.PATTERNS[key], list = all(pat); combos += list.length;
  for (const fig of ['straight', 'curvy']) for (const size of MY.SIZE_NAMES) list.forEach((o, i) => check(key, pat, o, fig, size, size === 'M' ? i % 3 === 0 : (i + MY.SIZE_NAMES.indexOf(size)) % 17 === 0));
  // sliders at both ends, with every single design choice
  pat.opts.filter(o => o.type === 'range').forEach(r => [r.min, r.max].forEach(v => pat.opts.filter(o => o.type === 'choice').concat([null]).forEach(c => (c ? c.values : [[null]]).forEach(cv => {
    const o = MY.defaultOpts(pat); o[r.key] = v; if (c) o[c.key] = cv[0]; for (const size of ['XS', 'M', 'XXL']) check(key, pat, o, 'curvy', size, true);
  }))));
  // what isn't offered says why, and is never drafted by accident
  (pat.rules || []).forEach(r => { if (!r.why || r.why.length < 30) fail(key, 'a rule without a reason'); const od = pat.opts.find(o => o.key === r.key); if (!od || !od.values.some(v => v[0] === r.value) || od.def === r.value) fail(key, 'rule', r.key); });
}
{ const p = MY.PATTERNS.trousers, s = MY.settleOpts(p, { leg: 'tapered', hem: 'cuffs' }); if (s.o.hem !== 'plain' || !s.notes.length || MY.optBlocked(p, p.opts.find(o => o.key === 'hem'), s.o).length !== 1) fail('trousers', 'turn-ups on a tapered leg'); }
// a hand-moved point that belongs to another design is set aside and said, not bent onto the wrong place
{ const pr = { pattern: 'tee', figure: 'straight', size: 'M', opts: { neck: 'crew', hem: 'straight' }, edits: { front: { mode: 'offset', d: MY.draftProject({ pattern: 'tee', figure: 'straight', size: 'M', opts: {} }).pieces[0].nodes.map(() => [0.5, 0, 0, 0, 0, 0]).concat([[0, 0, 0, 0, 0, 0]]) } } }; if (MY.draftProject(pr).aside[0] !== 'Front') fail('tee', 'edits set aside'); }
console.log(combos + ' designs, ' + n + ' drafts');
if (sim) {
  const LOOK = [['tee', { neck: 'v', sleeve: 'three', hem: 'curved', pocket: 'chest' }], ['shirt', { sleeve: 'short', collar: 'band', pocket: 'two' }], ['shift', { sleeve: 'short', pocket: 'patch' }], ['shift', { sleeve: 'long', neck: 'scoop' }], ['shift', { sleeve: 'elbow' }], ['aline', { pocket: 'patch' }], ['trousers', { hem: 'cuffs', pocket: 'patch' }], ['jacket', { pocket: 'patch' }]];   // pockets are sewn on flat: the simulated cloth of a kimono is the same with and without
  for (const [key, o] of LOOK) for (const [fig, size] of [['straight', 'XXL'], ['curvy', 'XS'], ['curvy', 'L']]) {
    const m = MY.sizeMeasures(fig, size), pat = MY.PATTERNS[key], dr = MY.draftProject({ pattern: key, figure: fig, size, m, opts: Object.assign(MY.defaultOpts(pat), o) }), body = MY.Body(m, fig), C = MY.buildCloth(dr, body, MY.fabric(pat.fabrics[0]), 1500);
    C.seams.forEach(s => { s.state = 'anim'; s.progress = 0; }); C.w.fill(1);
    for (let k = 0; k < 560; k++) { const p = Math.min(1, k / 200); C.seams.forEach(s => { s.progress = p * p * (3 - 2 * p); }); if (k < 200) C.inst.forEach(i => i.pins.forEach(q => C.w[q] = 0)); else if (k === 200) { C.w.fill(1); MY.fastenWaist(C, body, C.inst); } MY.stepCloth(C, body, 1 / 120, { iters: 8 }); }
    let nan = 0, over = 0, gap = 0, minY = 1e9, maxY = -1e9; for (let i = 0; i < C.N; i++) { if (!isFinite(C.pos[i * 3])) nan++; minY = Math.min(minY, C.pos[i * 3 + 1]); maxY = Math.max(maxY, C.pos[i * 3 + 1]); }
    for (let c = 0; c < C.sA.length; c++) { const a = C.sA[c] * 3, b = C.sB[c] * 3; if (Math.hypot(C.pos[a] - C.pos[b], C.pos[a + 1] - C.pos[b + 1], C.pos[a + 2] - C.pos[b + 2]) / C.sR[c] > 1.5) over++; }
    C.seams.forEach(s => { if (s.closure) return; for (let k = 0; k < s.pa.length; k++) { const a = s.pa[k] * 3, b = s.pb[k] * 3; gap = Math.max(gap, Math.hypot(C.pos[a] - C.pos[b], C.pos[a + 1] - C.pos[b + 1], C.pos[a + 2] - C.pos[b + 2])); } });
    const lost = maxY < body.waistY - 6, wrong = nan || lost || gap > 3 || over > C.sA.length * 0.004; if (wrong) bad++;
    console.log((wrong ? 'BAD ' : 'ok  ') + key, fig, size, JSON.stringify(o), 'widest seam gap ' + gap.toFixed(1) + ' cm, over-stretched ' + over + '/' + C.sA.length + ', from ' + minY.toFixed(0) + ' to ' + maxY.toFixed(0) + ' cm');
  }
}
console.log(bad ? bad + ' PROBLEMS' : 'DESIGN OK');
process.exit(bad ? 1 : 0);

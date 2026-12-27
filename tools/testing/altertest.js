// node altertest.js <project dir>: "Alter what I own". The chalk marks are applied to garments the app drafted for one body
// and tried on another: measured flat the garment must come out as asked, its seams must still match, and in the cloth
// simulation a garment that was too tight must stop over-stretching after it is let out.
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
global.window = global;
global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set: () => {} } };
global.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() {} } };
global.crypto = { getRandomValues: a => a };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-draw.js', 'my-sim.js', 'my-like.js', 'my-alter.js']) eval(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
const MY = global.MY, G = MY.g;
let bad = 0;
const fail = (...a) => { console.log('FAIL', ...a); bad++; };

/* move every point of an edge sideways by the marks; s = cm along the seam from its start */
function moveEdge(pc, re, seam, out, fromStart) {
  const n = pc.nodes.length, idx = pc.segs.map((s, i) => re.test(s.name) ? i : -1).filter(i => i >= 0);
  const len = idx.map(i => G.segLen(pc, i)), total = len.reduce((a, b) => a + b, 0), nodes = [], segs = [];
  let acc = 0; const pos = {}; idx.forEach((i, k) => { pos[i] = acc; acc += len[k]; });
  const at = s => MY.alterAt(seam, fromStart ? s : total - s) / 10 * out;
  for (let i = 0; i < n; i++) {
    const nd = Object.assign({}, pc.nodes[i]), prev = (i - 1 + n) % n;
    const sHere = pos[i] != null ? pos[i] : pos[prev] != null ? pos[prev] + G.segLen(pc, prev) : null;
    if (sHere != null) { const dx = at(sHere); nd.x += dx; if (nd.ci && pos[prev] == null) nd.ci = { x: nd.ci.x + dx, y: nd.ci.y }; else delete nd.ci; if (nd.co && pos[i] == null) nd.co = { x: nd.co.x + dx, y: nd.co.y }; else delete nd.co; }
    nodes.push(nd); segs.push(pc.segs[i]);
    if (pos[i] != null) {
      const pts = G.segSample(pc, i, 0.5);
      for (let k = 1; k < pts.length - 1; k++) { nodes.push({ x: pts[k].x + at(pos[i] + G.segLen(pc, i) * k / (pts.length - 1)), y: pts[k].y }); segs.push(pc.segs[i]); }
    }
  }
  pc.nodes = nodes; pc.segs = segs;
}
function alter(dr, plan) {
  const by = {}; plan.seams.forEach(s => by[s.key] = s);
  dr.pieces.forEach(pc => {
    if (by.side && (pc.id === 'front' || pc.id === 'back')) moveEdge(pc, /^side/, by.side, pc.place.type === 'leg' && pc.id === 'back' ? -1 : 1, true);
    if (by.inseam && (pc.id === 'front' || pc.id === 'back') && pc.place.type === 'leg') moveEdge(pc, /^inseam/, by.inseam, pc.id === 'back' ? 1 : -1, false);
    if (by.sleeve && pc.id === 'sleeve') { moveEdge(pc, /^underarmB/, by.sleeve, 1, true); moveEdge(pc, /^underarmF/, by.sleeve, -1, false); }
  });
  return dr;
}
/* flat widths of a draft that is already altered: MY.finished reads a project, so hand it the pieces as redrawn ones */
const flatOf = (pr, dr) => { const q = Object.assign({}, pr, { edits: {} }); if (dr) dr.pieces.forEach(p => { q.edits[p.id] = { mode: 'full', piece: p }; }); const o = {}; MY.finished(q).forEach(r => { o[r.key] = r.value; }); return o; };

const cases = [['tee', 'top', 'S', { chest: 6, waist: 6, hip: 6, arm: 3 }], ['tee', 'top', 'L', { chest: -6, waist: -8, hip: -6, arm: -2 }], ['tee', 'top', 'M', { waist: -5 }],
  ['block', 'top', 'S', { chest: 5, waist: 7, hip: 4, arm: 2 }], ['aline', 'skirt', 'S', { waist: 4, hip: 5 }], ['aline', 'skirt', 'L', { waist: -5, hip: -3 }]];
for (const fig of ['straight', 'curvy']) for (const [key, kind, size, change] of cases) {
  const pr = { pattern: key, figure: fig, size, m: MY.sizeMeasures(fig, size), opts: MY.defaultOpts(MY.PATTERNS[key]) };
  const dr = MY.draftProject(pr), before = flatOf(pr), front = dr.pieces.find(p => p.id === 'front'), m = pr.m;
  const under = kind === 'skirt' ? 0 : Math.max(...front.nodes.filter((n, i) => /^armhole/.test(front.segs[(i - 1 + front.segs.length) % front.segs.length].name)).map(n => n.y));
  const yw = 2 + m.backLen, hd = fig === 'curvy' ? 20 : 19, sideL = MY.edgeLen(front, 'side+side2');
  const plan = MY.alterPlan({ kind, change, sleeves: kind === 'top', sa: { side: 3, sleeve: 3 }, len: kind === 'skirt' ? { hip: hd + 1, hem: sideL } : { waist: yw - under, hip: yw + hd - under, hem: sideL, sleeve: MY.edgeLen(dr.pieces.find(p => p.id === 'sleeve'), 'underarmF') } });
  const chk0 = MY.seamCheck(dr).filter(c => !c.ok).length;
  alter(dr, plan);
  const after = flatOf(pr, dr);
  for (const k of ['chest', 'waist', 'hip']) {
    if (after[k] == null || before[k] == null) continue;
    const want = (change[k] || 0) / 2, got = after[k] - before[k];
    // MY.finished reads the chest 4 mm below the armhole and the waist and hip at body height: 2 mm flat
    if (Math.abs(want - got) > 0.25) fail(fig, key, size, k, 'asked', want, 'flat, came out', got.toFixed(2));
  }
  if (change.arm && after.bicep != null && Math.abs((after.bicep - before.bicep) - change.arm / 2) > 1.1) fail(fig, key, size, 'arm', change.arm / 2, (after.bicep - before.bicep).toFixed(2));
  const off = MY.seamCheck(dr).filter(c => !c.missing && !c.ok);
  if (off.length > chk0) fail(fig, key, size, 'seams no longer match', off.map(c => c.seam.id + ' ' + c.a.toFixed(1) + '/' + c.b.toFixed(1)));
}

/* sewn and tried on: a garment for size S on a body of size L, then let out to that body */
function sew(dr, m, fig, fab) {
  const body = MY.Body(m, fig), C = MY.buildCloth(dr, body, fab, 1100);
  C.seams.forEach(s => { s.state = 'anim'; s.progress = 0; }); C.w.fill(1);
  for (let k = 0; k < 420; k++) {
    const p = Math.min(1, k / 160); C.seams.forEach(s => { s.progress = p * p * (3 - 2 * p); });
    if (k < 160) C.inst.forEach(inst => inst.pins.forEach(i => C.w[i] = 0)); else if (k === 160) { C.w.fill(1); MY.fastenWaist(C, body, C.inst); }
    MY.stepCloth(C, body, 1 / 120, { iters: 8 });
  }
  // how far a level thread of the cloth is pulled: the ten tightest per cent of the nearly level links
  const s = []; for (let c = 0; c < C.sA.length; c++) { const a = C.sA[c] * 3, b = C.sB[c] * 3, dx = C.pos[a] - C.pos[b], dy = C.pos[a + 1] - C.pos[b + 1], dz = C.pos[a + 2] - C.pos[b + 2], L = Math.hypot(dx, dy, dz); if (Math.abs(dy) < L * 0.4) s.push(L / C.sR[c]); }
  s.sort((a, b) => b - a); const top = s.slice(0, Math.ceil(s.length * 0.1)); return top.reduce((a, b) => a + b, 0) / top.length;
}
for (const [key, fig, kind] of [['block', 'straight', 'top'], ['shift', 'curvy', 'dress'], ['aline', 'curvy', 'skirt']]) {
  const small = MY.sizeMeasures(fig, 'S'), big = MY.sizeMeasures(fig, 'XL');
  ['height', 'backLen', 'shoulder', 'neck', 'armLen', 'inseam', 'rise'].forEach(k => { big[k] = small[k]; });   // same frame, more round
  const pr = { pattern: key, figure: fig, size: 'custom', m: small, opts: MY.defaultOpts(MY.PATTERNS[key]) }, f = flatOf(pr);
  const flat = { chest: f.chest, waist: f.waist, hip: f.hip, arm: f.bicep };
  const ch = MY.alterFromFlat({ kind, cloth: 'firm', like: 'close', flat, body: big }), change = {}; Object.keys(ch).forEach(k => { change[k] = ch[k].d; });
  const dr0 = MY.draftProject(pr), fr = dr0.pieces.find(p => p.id === 'front');
  const under = kind === 'skirt' ? 0 : Math.max(...fr.nodes.filter((n, i) => /^armhole/.test(fr.segs[(i - 1 + fr.segs.length) % fr.segs.length].name)).map(n => n.y)), yw = 2 + small.backLen, hd = fig === 'curvy' ? 20 : 19;
  const sl = dr0.pieces.find(p => p.id === 'sleeve');
  const plan = MY.alterPlan({ kind, change, sleeves: !!sl, sa: { side: 8, sleeve: 8 }, len: kind === 'skirt' ? { hip: hd, hem: MY.edgeLen(fr, 'side') } : { waist: yw - under, hip: yw + hd - under, hem: MY.edgeLen(fr, 'side+side2'), sleeve: sl ? MY.edgeLen(sl, 'underarmF') : 0 } });
  const fab = MY.fabric('cotton-poplin'), t0 = sew(dr0, big, fig, fab), dr1 = alter(MY.draftProject(pr), plan), t1 = sew(dr1, big, fig, fab), tFit = sew(MY.draftProject(pr), small, fig, fab);
  console.log('  ' + key.padEnd(6), 'round changes', JSON.stringify(change), '| pulled on the bigger body ' + ((t0 - 1) * 100).toFixed(1) + '%, after letting out ' + ((t1 - 1) * 100).toFixed(1) + '%, on its own size ' + ((tFit - 1) * 100).toFixed(1) + '%');
  if (!(t0 > tFit + 0.01)) fail(key, 'the tight garment should be pulled more than the fitting one');
  if (!(t1 - 1 < (t0 - 1) * 0.75)) fail(key, 'letting out should take most of the pull away');
}

/* limits: what can't be done is said, never drawn as if it could */
{
  const p = MY.alterPlan({ kind: 'top', change: { chest: 8 }, sa: { side: 1, sleeve: 1 } });
  if (p.enough || !p.panels.length || p.seams[0].max !== 4 || p.seams[0].top !== 20) fail('short of cloth', JSON.stringify(p.seams[0]));
  if (p.panels.find(x => x.seam === 'side').width !== 32) fail('strip width', JSON.stringify(p.panels));
  const both = p.seams.map(s => s.marks[0][1]); if (both[0] !== both[1]) fail('side and sleeve must start with the same mark', both);
  if (!MY.alterPlan({ kind: 'top', change: { chest: -14 } }).cant.length) fail('a chest far too big needs a tailor');
  if (MY.alterPlan({ kind: 'dress', change: { hip: 3 }, sa: { side: 2 } }).seams.length !== 1) fail('a hip change leaves the sleeves alone');
  if (MY.alterPlan({ kind: 'top', change: {}, feel: ['shoulderNarrow'] }).cant.length !== 1) fail('shoulders');
  const none = MY.alterPlan({ kind: 'trousers', change: {} }); if (none.any || none.seams.length) fail('nothing asked, nothing drawn');
  const w = MY.alterPlan({ kind: 'trousers', change: { waist: 5 } }).seams; if (w.length !== 1 || w[0].key !== 'back' || w[0].top !== 25) fail('a waist goes to the centre back first', JSON.stringify(w));
  const w2 = MY.alterPlan({ kind: 'trousers', change: { waist: -9 } }).seams; if (w2.find(s => s.key === 'back').low !== -25 || w2.find(s => s.key === 'side').low !== -10) fail('waist sharing', JSON.stringify(w2.map(s => [s.key, s.low])));
  const t = MY.alterPlan({ kind: 'trousers', change: { thigh: 3 } }).seams; if (t.length !== 1 || t[0].key !== 'inseam' || t[0].marks[0][1] !== 15) fail('a thigh goes to the inside leg', JSON.stringify(t.map(s => [s.key, s.marks[0]])));
  if (MY.alterFromFlat({ kind: 'top', cloth: 'firm', like: 'close', flat: { chest: 60 }, body: { chest: 98 } }).chest.d !== -0 && MY.alterFromFlat({ kind: 'top', cloth: 'firm', like: 'close', flat: { chest: 60 }, body: { chest: 98 } }).chest.d > -4) fail('roomy');
}
for (const kind of Object.keys(MY.ALTER)) for (const d of [4, -4]) {
  const o = { kind, change: {}, cb: true, sa: {} }; MY.ALTER[kind].areas.forEach(a => { o.change[a] = d; });
  const plan = MY.alterPlan(o), svg = MY.alterSvg(o, plan);
  if (/NaN|undefined/.test(svg + plan.seams.map((s, i) => MY.alterStrip(o, plan, i)).join('') + JSON.stringify(plan) + MY.alterSay(plan))) fail(kind, 'drawing');
  const g = MY.alterGuide(o, plan); g.pieces.forEach(pc => { if (!(Math.abs(G.area(G.outline(pc, 1))) > 20)) fail(kind, 'guide'); if (/NaN/.test(MY.pieceSvg(pc, { sa: 0 }))) fail(kind, 'guide svg'); });
}
console.log(bad ? bad + ' PROBLEMS' : 'ALTER OK');
process.exit(bad ? 1 : 0);

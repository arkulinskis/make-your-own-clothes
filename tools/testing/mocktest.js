// node mocktest.js <project dir>: paper mock-ups. The cropped curves are the pattern's own curves (same length, same
// place), the crops are much smaller than the pattern, and every answer is a sentence the fit-change reader understands.
const fs = require('fs'), path = require('path'), dir = process.argv[2] || '.';
global.window = global; global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set() {} } };
global.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() {} } };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-draw.js', 'my-sim.js', 'my-mock.js']) (0, eval)(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
const G = MY.g; let bad = 0, n = 0; const fail = (...a) => { bad++; if (bad < 20) console.log('FAIL', ...a); };
const len = (pc, name) => pc.segs.reduce((t, s, i) => t + (s.name === name ? G.segLen(pc, i) : 0), 0);
const KEEP = { sleeve: ['capF', 'capB', 'capSF', 'capSB', 'capY', 'armhole', 'armF', 'armB'], collar: ['neck', 'neckV', 'gorge', 'notch'], crotch: ['crotch'] };
for (const key of MY.PATTERN_ORDER) for (const size of ['XS', 'M', 'XXL']) for (const figure of ['straight', 'curvy']) {
  const pat = MY.PATTERNS[key], opts = MY.defaultOpts(pat); if (key === 'shift') opts.sleeve = 'short';
  const pr = { pattern: key, size, figure, opts, mock: {} }, whole = MY.draftProject(pr), parts = JSON.parse(MY.mockParts(pr));
  parts.forEach(p => {
    n++; const d = MY.mockDraft(pr, p.key);
    d.pieces.forEach(pc => { const src = whole.pieces.find(q => q.id === pc.id); if (/^(collar|stand)$/.test(pc.id)) return;
      if (Math.abs(G.area(G.outline(pc, 1))) < 20) fail(key, p.key, pc.id, 'crop is empty');
      KEEP[p.key].forEach(s => { const a = len(src, s), b = len(pc, s); if (a > 0 && Math.abs(a - b) > 0.12) fail(key, size, p.key, pc.id, s, a.toFixed(2), b.toFixed(2)); });
      if (pc.segs.some((s, i) => s.name === 'mock' && MY.segSa(s, 1.5) > 0)) fail(key, 'allowance on a cropped edge'); });
    const v = JSON.parse(MY.mockView(pr, p.key, 'a4')); if (v.pages >= v.whole && v.whole > 8) fail(key, size, p.key, 'saves nothing', v.pages, v.whole);
    if (process.argv[3] && size === 'M' && figure === 'straight') { console.log(key, p.key, v.pages + ' of ' + v.whole + ' pages'); if (process.argv[3] !== 'v') fs.writeFileSync(path.join(process.argv[3], 'mk-' + key + '-' + p.key + '.svg'), v.svg); }
  });
}
Object.keys(MY.MOCK).forEach(k => MY.MOCK[k].asks.forEach(q => q.answers.forEach(a => { if (!a[1]) return; ['1 cm', '0.5 inch'].forEach(x => { const f = MY.parseFit(a[1].replace('{a}', x)); if (f.length !== 1 || !f[0].ok) fail('not understood:', a[1], f); }); })));
console.log(n + ' mock-ups'); console.log(bad ? bad + ' PROBLEMS' : 'MOCK OK'); process.exit(bad ? 1 : 0);

// node prooftest.js <project dir>: "copy it at today's size" and the computed room of the test garments.
// The copy drafts exactly like a new garment at the new numbers, the old garment stays as it was, and frozen pieces go.
const fs = require('fs'), path = require('path'), dir = process.argv[2] || '.';
global.window = global; global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set() {} } };
global.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() {} } };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-draw.js', 'my-sim.js', 'my-book.js', 'my-like.js', 'my-proof.js']) (0, eval)(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
let bad = 0, n = 0; const fail = (...a) => { bad++; if (bad < 20) console.log('FAIL', ...a); };
const shape = pr => JSON.stringify(MY.draftProject(pr).pieces.map(p => [p.id, MY.pathD(p)]));
for (const key of MY.PATTERN_ORDER) for (const figure of ['straight', 'curvy']) for (const [a, b] of [['XS', 'XL'], ['XXL', 'S'], ['M', 'L']]) {
  n++;
  const pat = MY.PATTERNS[key], opts = MY.defaultOpts(pat), old = { pid: 'p1', code: 'Old', pattern: key, figure, size: a, m: MY.sizeMeasures(figure, a), opts, edits: {}, extraSeams: [], fit: [], mock: { sleeve: 1 }, progress: { done: ['a'] }, status: 'done', shared: true };
  const was = JSON.stringify(old), to = { figure, size: 'custom', m: MY.sizeMeasures(figure, b), name: 'Someone' }, r = MY.remake(old, to, true), q = r.project;
  if (JSON.stringify(old) !== was) fail(key, 'the old garment changed');
  if (q.pid === old.pid || q.code === old.code || q.from_pid !== 'p1' || q.made_for !== 'Someone' || q.shared || q.mock || q.progress.done.length || q.status !== 'drafting') fail(key, 'not a clean copy');
  if (shape(q) !== shape({ pattern: key, figure, size: 'custom', m: to.m, opts, edits: {}, extraSeams: [], fit: [] })) fail(key, figure, a, b, 'drafts differently from a new one');
  if (shape(q) === shape(old) && !['tote', 'kimono'].includes(key)) fail(key, 'did not change size');
  const dr = MY.draftProject(old), first = dr.pieces[0];
  old.edits[first.id] = { mode: 'full', piece: first }; old.fit = [{ ok: true, id: 'lk-chest', on: true, effect: { m: { chest: 5 } } }, { ok: true, id: 'a1', on: true, effect: { m: { waist: 2 } } }];
  const k = MY.remake(old, to, true), d = MY.remake(old, to, false);
  if (k.project.edits[first.id] || k.redrawn[0] !== first.name) fail(key, 'frozen piece kept', k.redrawn);
  if (!k.liked || k.project.fit.length !== 1 || d.project.fit.length !== 0) fail(key, 'fit changes', JSON.stringify(k.project.fit));
}
const A = MY.sizeMeasures('curvy', 'M'), B = Object.assign({}, A, { waist: A.waist + 2, hip: A.hip - 1, chest: A.chest + 0.4 });
if (MY.sizeDiff(A, B).map(x => x.key + x.cm).join() !== 'waist2,hip-1' || MY.sizeDiff(A, A).length) fail('sizeDiff', JSON.stringify(MY.sizeDiff(A, B)));
for (const figure of ['straight', 'curvy']) for (const s of ['XS', 'M', 'XXL']) {
  const t = MY.testGarments({ figure, m: MY.sizeMeasures(figure, s) }); if (t.length !== 3) fail('test garments', t.length);
  t.forEach(g => { const cells = [...g.table.matchAll(/<td>([\d.]+)[^<]*(?:<small>on ([\d.]+))?/g)].map(m => [+m[1], +m[2]]); if (process.env.SHOW && s === 'M') console.log(figure, g.key, cells.join(' '));
    if (cells.length !== 8 || cells.some(c => !(c[0] > 20 && c[0] < 200) || (c[1] && !(c[0] - c[1] > -2 && c[0] - c[1] < 40)))) fail(figure, s, g.key, 'room', cells.join(' ')); });
}
console.log(bad ? bad + ' BAD' : n + ' copies at another size, PROOF OK');

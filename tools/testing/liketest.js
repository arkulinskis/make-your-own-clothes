// node tools/testing/liketest.js [project dir]: "Match a favourite" (my-like.js). Finished sizes read off the pieces,
// and matching a different garment on small, standard and large bodies: the redraft must land where it says.
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || '.';
global.window = global;
let units = 'cm';
global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set: () => {} } };
global.document = { createElement: () => ({ getContext: () => null }) };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-like.js']) eval(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
const MY = global.MY;
let bad = 0;
const ok = (c, t) => { if (!c) { bad++; console.log('BAD  ' + t); } };
const val = pr => Object.fromEntries(MY.finished(pr).map(r => [r.key, r.value]));
const custom = {
  tiny: Object.assign(MY.sizeMeasures('curvy', 'XS'), { chest: 74, waist: 60, hip: 80, shoulder: 34, backLen: 35, armLen: 50, inseam: 64 }),
  tall: Object.assign(MY.sizeMeasures('straight', 'L'), { backLen: 52, armLen: 72, inseam: 96, rise: 30 }),
  full: Object.assign(MY.sizeMeasures('curvy', 'XXL'), { chest: 142, waist: 128, hip: 150, bicep: 48, thigh: 84, neck: 46, shoulder: 46 })
};
// 1. the chest of a tee is the body plus the ease that the pattern promises
for (const fig of ['straight', 'curvy']) for (const z of MY.SIZE_NAMES) {
  const m = MY.sizeMeasures(fig, z), v = val({ pattern: 'tee', figure: fig, size: z, m, opts: {} });
  ok(Math.abs(v.chest * 2 - (m.chest + 10)) < 1.2, `tee ${fig} ${z}: chest ${v.chest * 2} for ${m.chest} + 10`);
  ok(Math.abs(v.length - (2 + m.backLen + 18)) < 0.6, `tee ${fig} ${z}: length ${v.length}`);
  const k = val({ pattern: 'aline', figure: fig, size: z, m, opts: {} });
  ok(k.waist * 2 >= m.waist - 1 && k.waist * 2 < m.waist + 6, `aline ${fig} ${z}: waist ${k.waist * 2} for ${m.waist}`);
  ok(Math.abs(k.hip * 2 - (m.hip + 4)) < 3, `aline ${fig} ${z}: hip ${k.hip * 2} for ${m.hip}`);
}
// 2. matching: ask for a garment that differs in every measurement and check the redraft itself
let n = 0, worst = 0;
const bodies = [['straight', 'M', null], ['curvy', 'M', null], ['curvy', 'XS', custom.tiny], ['straight', 'L', custom.tall], ['curvy', 'XXL', custom.full]];
for (const [fig, z, cm] of bodies) for (const key of MY.PATTERN_ORDER) {
  const pr = { pattern: key, figure: fig, size: z, m: cm || MY.sizeMeasures(fig, z), opts: {}, fit: [], edits: {} };
  const now = val(pr);
  if (key === 'tote') { ok(!Object.keys(now).length, 'tote has no body measurements'); continue; }
  ok(Object.keys(now).length >= 2, `${key} ${fig} ${z}: only ${Object.keys(now)}`);
  Object.entries(now).forEach(([k, v]) => ok(isFinite(v) && v > 5 && v < 140, `${key} ${fig} ${z}: ${k} = ${v}`));
  for (const s of [1.5, -1.5]) {
    const want = {}; Object.keys(now).forEach(k => { want[k] = now[k] + (/length|sleeve|inside/.test(k) ? s * 2 : s); });
    const r = MY.likeMatch(pr, want), after = val(Object.assign({}, pr, { fit: r.items }));
    r.rows.forEach(q => {
      if (q.after == null) { ok(after[q.key] === undefined, `${key} ${q.key}: says it is gone but it is not`); return; }
      ok(Math.abs(after[q.key] - q.after) < 0.11, `${key} ${fig} ${z} ${q.key}: promised ${q.after}, redrafted ${after[q.key]}`);
      if (!q.fixed) { n++; worst = Math.max(worst, Math.abs(q.left)); if (Math.abs(q.left) > 0.5) console.log(`  note ${key} ${fig} ${z} ${q.key}: want ${q.want.toFixed(1)}, reaches ${q.after}`); }
    });
    const dr = MY.draftProject(Object.assign({}, pr, { fit: r.items }));
    MY.seamCheck(dr).forEach(c => { if (!c.missing && !c.ok) console.log(`  note ${key} ${fig} ${z}: seam ${c.seam.id} off by ${c.off.toFixed(2)}`); });
    // matching twice must not pile up
    const again = MY.likeMatch(Object.assign({}, pr, { fit: r.items }), want);
    ok(JSON.stringify(again.items) === JSON.stringify(r.items), `${key} ${fig} ${z}: matching again changes the result`);
    ok(/^<svg/.test(MY.likeSvg(pr, want)) && !/NaN/.test(MY.likeSvg(pr, want)), `${key}: drawing`);
  }
}
// 3. another option that starts closer is found
const slim = val({ pattern: 'tee', figure: 'straight', size: 'M', opts: { fit: 'slim', sleeve: 'long' } });
const b = MY.likeMatch({ pattern: 'tee', figure: 'straight', size: 'M', opts: {}, fit: [] }, slim).best;
ok(b && b.key === 'sleeve' && b.value === 'long', 'the long sleeve is suggested: ' + JSON.stringify(b));
console.log(`${n} measurements matched, furthest ${worst.toFixed(1)} cm away`);
console.log(bad ? bad + ' PROBLEMS' : 'LIKE OK');
process.exit(bad ? 1 : 0);

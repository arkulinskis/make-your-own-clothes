// node checktest.js <project dir>: "Measure me right" against the size table and many different real bodies.
// No body here may ever be told that its numbers "can't both be true"; wrong readings must be caught.
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
global.window = global;
global.UI = { esc: s => String(s), ICONS: {}, store: { get: (k, d) => d, set: () => {} } };
global.document = { createElement: () => ({ getContext: () => null }) };
for (const f of ['my-core.js', 'my-fabrics.js', 'my-drafts.js', 'my-fit.js', 'my-check.js']) eval(fs.readFileSync(path.join(dir, 'theme/assets', f), 'utf8'));
const MY = global.MY;
let bad = 0;
const fail = (...a) => { console.log('FAIL', ...a); bad++; };
const b = (o) => o;
const BODIES = {
  'short stature, 124 cm': [b({ height: 124, chest: 86, waist: 80, hip: 92, neck: 35, shoulder: 35, backLen: 35, armLen: 38, bicep: 31, wrist: 15, inseam: 46, rise: 25, thigh: 56 }), 'curvy'],
  'short stature, 135 cm, slim': [b({ height: 135, chest: 78, waist: 66, hip: 82, neck: 32, shoulder: 34, backLen: 34, armLen: 42, bicep: 26, wrist: 14, inseam: 55, rise: 24, thigh: 49 }), 'curvy'],
  'very tall, 208 cm': [b({ height: 208, chest: 108, waist: 92, hip: 110, neck: 42, shoulder: 52, backLen: 54, armLen: 75, bicep: 36, wrist: 19.5, inseam: 101, rise: 31, thigh: 62 }), 'straight'],
  'curved spine, tape along the curve': [b({ height: 148, chest: 94, waist: 90, hip: 98, neck: 36, shoulder: 38, backLen: 48, armLen: 57, bicep: 29, wrist: 15.5, inseam: 70, rise: 24, thigh: 53 }), 'curvy'],
  'wheelchair user, thin legs, broad shoulders': [b({ height: 172, chest: 112, waist: 102, hip: 104, neck: 43, shoulder: 50, backLen: 44, armLen: 63, bicep: 40, wrist: 19, inseam: 78, rise: 29, thigh: 44 }), 'straight'],
  'full stomach, slim hips': [b({ height: 176, chest: 118, waist: 128, hip: 108, neck: 44, shoulder: 47, backLen: 46, armLen: 62, bicep: 36, wrist: 18.5, inseam: 78, rise: 30, thigh: 58 }), 'straight'],
  'pregnant, 8 months': [b({ height: 165, chest: 102, waist: 112, hip: 108, neck: 35, shoulder: 39, backLen: 40, armLen: 57, bicep: 30, wrist: 16, inseam: 75, rise: 30, thigh: 62 }), 'curvy'],
  'very full legs (lipoedema)': [b({ height: 164, chest: 98, waist: 84, hip: 128, neck: 35, shoulder: 39, backLen: 40, armLen: 57, bicep: 40, wrist: 16, inseam: 72, rise: 30, thigh: 86 }), 'curvy'],
  'body builder': [b({ height: 180, chest: 130, waist: 84, hip: 106, neck: 48, shoulder: 56, backLen: 47, armLen: 64, bicep: 50, wrist: 19, inseam: 81, rise: 28, thigh: 74 }), 'straight'],
  'very thin': [b({ height: 178, chest: 78, waist: 62, hip: 80, neck: 32, shoulder: 40, backLen: 43, armLen: 63, bicep: 21, wrist: 14.5, inseam: 84, rise: 25, thigh: 42 }), 'straight'],
  'very large': [b({ height: 170, chest: 168, waist: 172, hip: 178, neck: 50, shoulder: 50, backLen: 46, armLen: 60, bicep: 55, wrist: 21, inseam: 72, rise: 36, thigh: 92 }), 'curvy'],
  'after a mastectomy, flat': [b({ height: 162, chest: 84, waist: 80, hip: 100, neck: 34, shoulder: 38, backLen: 39, armLen: 56, bicep: 29, wrist: 15.5, inseam: 74, rise: 27, thigh: 58 }), 'straight']
};
for (const fig of ['straight', 'curvy']) MY.SIZE_NAMES.forEach(s => { const d = MY.measureDoubt(MY.sizeMeasures(fig, s)); if (d.length) fail('size table', fig, s, d.map(x => x.id)); });
for (const [name, [m, fig]] of Object.entries(BODIES)) {
  const d = MY.measureDoubt(m);
  if (d.some(x => x.level === 'cannot')) fail('a real body was told "cannot":', name, d.map(x => x.id));
  if (d.length && !/curved spine/.test(name)) fail('a real body was asked for no reason:', name, d.map(x => x.id));
  MY.M_FIELDS.forEach(f => { if (m[f[0]] < f[3] || m[f[0]] > f[4]) fail(name, f[0], m[f[0]], 'is outside the field range', f[3], f[4]); });
  // and every pattern still drafts for them, with seams that true up
  MY.PATTERN_ORDER.forEach(k => {
    const dr = MY.draftProject({ pattern: k, figure: fig, size: 'custom', m, opts: MY.defaultOpts(MY.PATTERNS[k]) });
    dr.pieces.forEach(p => p.nodes.forEach(n => { if (!isFinite(n.x + n.y)) fail(name, k, p.id, 'NaN'); }));
    MY.seamCheck(dr).forEach(c => { if (!c.missing && !c.ok) fail(name, k, c.seam.id, c.a.toFixed(1), c.b.toFixed(1)); });
  });
}
// wrong readings on a size M are caught
const M = () => MY.sizeMeasures('curvy', 'M');
const wrong = [['thigh', 102, 'thigh-hip', 'cannot'], ['hip', 72, 'thigh-hip', 'again'], ['inseam', 145, 'leg-height', 'cannot'], ['neck', 125, 'neck-shoulder', 'cannot'], ['shoulder', 66, 'shoulder-chest', 'again'],
  ['wrist', 30, 'wrist-arm', 'again'], ['armLen', 80, 'arm-height', 'again'], ['backLen', 70, 'back-height', 'again']];
wrong.forEach(([k, v, id, level]) => { const m = M(); m[k] = v; const d = MY.measureDoubt(m).find(x => x.id === id); if (!d || d.level !== level) fail('not caught:', k, v, id, d && d.level); });
// "they're right" silences exactly those two numbers, and a changed number asks again
{ const m = M(); m.hip = 72; const d = MY.openDoubts(m, [])[0]; if (MY.openDoubts(m, [d.key]).length) fail('sure is not respected'); m.hip = 70; if (!MY.openDoubts(m, [d.key]).length) fail('a new number must be asked about again'); }
if (!MY.measureUnit('chest', 92, 'in') || MY.measureUnit('chest', 36, 'in') || !MY.measureUnit('chest', 36, 'cm') || MY.measureUnit('chest', 92, 'cm')) fail('units');
MY.M_FIELDS.forEach(f => { if (!/<svg/.test(MY.measureArt(f[0]))) fail('no drawing', f[0]); if (!MY.measureOther(f[0])) fail('no other way', f[0]); });
// no words that judge a body
const all = JSON.stringify(wrong.map(([k, v]) => { const m = M(); m[k] = v; return MY.measureDoubt(m); })) + MY.M_FIELDS.map(f => MY.measureOther(f[0])).join(' ');
(all.match(/too (big|small|fat|thin|large)|normal|average|unusual|abnormal|wrong body|overweight/gi) || []).forEach(w => fail('a word about bodies:', w));
console.log(bad ? bad + ' PROBLEMS' : 'CHECK OK (' + Object.keys(BODIES).length + ' bodies)');
process.exit(bad ? 1 : 0);

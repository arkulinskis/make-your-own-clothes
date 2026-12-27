/* my-alter.js: "Alter what I own". From "too tight here" (or from a garment measured flat and a body) to chalk marks:
   which seam, how many millimetres at each point, whether the cloth inside the seam is enough, and what no seam can fix.
   All centimetres; a mark is millimetres per seam edge, + out (more room), - in (less room).

   MY.ALTER                        the kinds of garment and the places on each
   MY.alterEase(kind, cloth, like) -> {area: room that kind of garment needs over the body, cm round}
   MY.alterFromFlat(o)             -> {area: change round, cm} from the garment's flat widths and the body
   MY.alterPlan(o)                 -> {seams: [{key, name, edges, marks: [[cm along, mm]], max, enough, short}], cant, care, order, panels}
   MY.alterSvg(o, plan)            -> the garment inside out, with the old and the new seam line
   MY.alterStrip(o, plan, i)       -> one seam close up, stretched sideways, with the millimetres written on it
   MY.alterGuide(o, plan)          -> a draft of true-scale paper guides (print with MY.printPattern): lay it on the seam and chalk
   MY.alterAt(seam, cm)            -> millimetres at one point (what the tests apply to a drafted garment)

   The arithmetic: a change of D round is shared over the edges that make it. Two side seams have four edges, so 4 cm
   round is 1 cm on every edge. The marks run into each other in smooth curves, never in steps.
   Tried against the app's own drafts and against garments sewn in the cloth simulation: tools/testing/altertest.js */
(function () {
  'use strict';
  var MY = window.MY, G = MY.g;
  var KEEP = 0.6;          // cloth that has to stay beside the stitches, or the seam pulls out
  var BIG = 2.5;           // cm per edge: past this a side seam drags the rest of the garment out of shape
  var MM = function (cm) { return Math.round(cm * 10); };

  /* level: cm from the start of the seam (o.len[...] can move it) */
  MY.ALTER = {
    top: { name: 'Shirt, blouse or T-shirt', start: 'underarm', areas: ['chest', 'waist', 'hip', 'arm'], len: { waist: 20, hip: 38, hem: 45, sleeve: 40 }, w: { chest: 52, waist: 48, hip: 52, arm: 19 } },
    dress: { name: 'Dress', start: 'underarm', areas: ['chest', 'waist', 'hip', 'arm'], len: { waist: 18, hip: 38, hem: 78, sleeve: 40 }, w: { chest: 48, waist: 42, hip: 52, arm: 18 } },
    jacket: { name: 'Jacket or coat', start: 'underarm', areas: ['chest', 'waist', 'hip', 'arm'], len: { waist: 19, hip: 38, hem: 46, sleeve: 42 }, w: { chest: 56, waist: 51, hip: 56, arm: 21 } },
    skirt: { name: 'Skirt', start: 'waist', areas: ['waist', 'hip'], len: { waist: 0, hip: 20, hem: 58 }, w: { waist: 38, hip: 51, hem: 60 } },
    trousers: { name: 'Trousers', start: 'waist', areas: ['waist', 'hip', 'thigh', 'calf'], len: { waist: 0, hip: 18, crotch: 27, knee: 60, hem: 102 }, w: { waist: 41, hip: 53, thigh: 31, calf: 21 } }
  };
  MY.ALTER_AREAS = {
    chest: ['Chest or bust', 'Round the fullest part, just under the arms'], waist: ['Waist', 'Round the waist, or the waistband'], hip: ['Hips and seat', 'Round the fullest part of the seat'],
    arm: ['Upper arm', 'Round one sleeve, at the fullest part of the arm'], thigh: ['Thigh', 'Round one leg, just below the crotch'], calf: ['Calf', 'Round one leg, below the knee']
  };

  /* how much bigger than the body each place has to be, before it feels tight. like: 'close' | 'easy' */
  var EASE = {
    top: { firm: { chest: [8, 14], waist: [8, 16], hip: [5, 12], arm: [5, 9] }, stretch: { chest: [0, 8], waist: [2, 12], hip: [0, 8], arm: [1, 5] } },
    dress: { firm: { chest: [6, 10], waist: [5, 10], hip: [5, 9], arm: [5, 8] }, stretch: { chest: [0, 6], waist: [0, 8], hip: [0, 6], arm: [1, 5] } },
    jacket: { firm: { chest: [11, 16], waist: [11, 17], hip: [9, 14], arm: [9, 13] }, stretch: { chest: [8, 14], waist: [8, 14], hip: [6, 12], arm: [7, 11] } },
    skirt: { firm: { waist: [1.5, 3], hip: [4, 8] }, stretch: { waist: [0, 2], hip: [0, 5] } },
    trousers: { firm: { waist: [1.5, 3], hip: [4, 8], thigh: [4, 9], calf: [3, 8] }, stretch: { waist: [0, 2], hip: [0, 5], thigh: [0, 5], calf: [0, 5] } }
  };
  MY.alterEase = function (kind, cloth, like) {
    var e = EASE[kind][cloth === 'stretch' ? 'stretch' : 'firm'], out = {};
    Object.keys(e).forEach(function (k) { out[k] = e[k][like === 'easy' ? 1 : 0]; });
    return out;
  };
  /* o: {kind, cloth, like, flat: {area: cm across, laid flat}, body: {chest, waist, hip, bicep, thigh}} */
  MY.alterFromFlat = function (o) {
    var ease = MY.alterEase(o.kind, o.cloth, o.like), body = o.body || {}, key = { arm: 'bicep' }, out = {};
    MY.ALTER[o.kind].areas.forEach(function (a) {
      var b = +body[key[a] || a], f = +(o.flat || {})[a];
      if (!(b > 0) || !(f > 0)) return;
      var d = b + ease[a] - f * 2;
      // roomy is not wrong: only a garment more than 4 cm looser than asked for is worth unpicking
      out[a] = { d: Math.abs(d) < 0.5 || (d < 0 && d > -4) ? 0 : MY.round(d), body: b, ease: ease[a], garment: MY.round(f * 2) };
    });
    return out;
  };

  /* ------------------------------------------------------------------ a smooth run of marks through the levels */
  function smooth(t) { t = MY.clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function curveOf(pts) {   // pts: [[cm, mm]] in order
    return function (s) {
      if (s <= pts[0][0]) return pts[0][1];
      for (var i = 1; i < pts.length; i++) if (s <= pts[i][0]) { var a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (b[0] > a[0] ? smooth((s - a[0]) / (b[0] - a[0])) : 1); }
      return pts[pts.length - 1][1];
    };
  }
  MY.alterAt = function (seam, cm) { return curveOf(seam.pts)(cm); };
  function marksOf(pts, len) {   // every 5 cm, plus the levels themselves
    var at = curveOf(pts), xs = [], out = [];
    for (var s = 0; s <= len + 0.01; s += 5) xs.push(s);
    pts.forEach(function (p) { if (p[0] <= len && !xs.some(function (x) { return Math.abs(x - p[0]) < 1.6; })) xs.push(p[0]); });
    xs.sort(function (a, b) { return a - b; });
    xs.forEach(function (x) { out.push([MY.round(x), Math.round(at(x))]); });
    return out;
  }

  /* ------------------------------------------------------------------ the plan
     o: {kind, change: {area: cm round, + tighter needs room, - too loose}, sa: {side, back, sleeve, inseam} cm of cloth
         inside each seam, cb: has a centre back seam, sleeves: bool, lined: bool, pockets: bool in the side seams,
         len: {waist, hip, hem, sleeve, crotch, knee}, feel: ['shoulderNarrow', 'shoulderWide', 'rise', 'short', 'neck', 'armhole'], hemSa} */
  MY.alterPlan = function (o) {
    var K = MY.ALTER[o.kind], len = Object.assign({}, K.len, o.len || {}), ch = o.change || {}, sa = Object.assign({ side: 1.5, back: 1.5, sleeve: 1.5, inseam: 1.5 }, o.sa || {});
    var seams = [], cant = [], care = [], order = [], panels = [], feel = o.feel || [], legs = o.kind === 'trousers', skirt = o.kind === 'skirt';
    function v(a) { return +ch[a] || 0; }
    var any = K.areas.some(function (a) { return Math.abs(v(a)) >= 0.3; });

    /* a pair of seam edges can only give what is folded inside it */
    function seam(key, name, edges, pts, L, have, from) {
      pts = pts.filter(function (p, i) { return p[0] <= L + 0.01 || i === 0; });
      var top = Math.max.apply(null, pts.map(function (p) { return p[1]; })), low = Math.min.apply(null, pts.map(function (p) { return p[1]; }));
      if (top < 1 && low > -1) return null;
      var max = Math.max(0, MM(have - KEEP)), marks = marksOf(pts, L), s = { key: key, name: name, edges: edges, pts: pts, len: L, from: from, marks: marks, max: max, have: have, top: Math.round(top), low: Math.round(low) };
      s.enough = s.top <= max; s.short = Math.max(0, s.top - max);
      seams.push(s);
      return s;
    }

    /* share a change round the body between the side seams (4 edges) and a centre back seam (2 edges) */
    function share(d, back, backCap) {   // -> {side: mm per edge, back: mm per edge}
      if (!back) return { side: MM(d) / 4, back: 0 };
      var b = MY.clamp(MM(d) / 6, -backCap, backCap);
      return { side: (MM(d) - 2 * b) / 4, back: b };
    }

    if (!legs && !skirt) {
      var A = len.waist, H = Math.max(len.hip, A + 8), hem = Math.max(len.hem, 12), cb = !!o.cb;
      var sw = share(v('waist'), cb, 10), sh = share(v('hip'), cb, 10), c = MM(v('chest')) / 4;
      if (any) {
        // short garments end above the hip: the hip mark is then simply not reached
        var side = [[0, c], [A, sw.side], [H, sh.side]]; if (hem > H) side.push([hem, sh.side]);
        seam('side', 'Side seams, both', 4, side, hem, sa.side, 'underarm');
        if (cb) seam('back', 'Centre back seam', 2, [[0, 0], [A, sw.back], [H, sh.back], [Math.max(hem, H + 1), sh.back]], hem, sa.back, 'the height of the underarm');
      }
      var arm = MM(v('arm')) / 2;
      if (o.sleeves !== false && (Math.abs(arm) >= 1 || Math.abs(c) >= 1)) {
        // the sleeve seam ends at the same underarm point as the side seam, so it has to start with the same mark
        var SL = Math.max(len.sleeve, 8), at = Math.min(4, SL * 0.3), tail = Math.min(SL, Math.max(at + 14, SL * 0.62));
        seam('sleeve', 'Sleeve seams, both', 2, [[0, c], [at, Math.abs(arm) >= 1 ? arm : c], [tail, Math.abs(arm) >= 1 ? arm * 0.35 : 0], [SL, 0]], SL, sa.sleeve, 'underarm');
        if (Math.abs(arm) >= 1 && Math.abs(arm - c) > 12) care.push('The side seam and the sleeve seam meet in one point under the arm, so both start with the same mark there. The rest of the sleeve change begins ' + Math.round(at) + ' cm further down.');
      }
      if (c <= -BIG * 10) cant.push(['The chest is more than ' + MY.len(BIG * 4) + ' too big', 'Taking that much out of the side seams pulls the armholes round to the front and makes them too small. A tailor would take the sleeves out and recut the armholes. Stop at ' + BIG * 10 + ' mm on each edge, or choose a different garment to work on.']);
      if (o.sleeves === false && Math.abs(c) >= 1) care.push('The armholes change by ' + Math.abs(Math.round(c * 2)) + ' mm. Unpick the binding or facing for 5 cm on both sides of the side seam and sew it back at the new length.');
      if (o.kind === 'jacket' && Math.abs(sw.side) > 12) care.push('Most jackets have no side seam but one or two panel seams at each side. Share each mark equally between them.');
    }
    if (skirt) {
      var s0 = share(v('waist'), !!o.cb, 12), s1 = share(v('hip'), !!o.cb, 10), HS = len.hip, L = Math.max(len.hem, HS + 5);
      if (any) {
        seam('side', 'Side seams, both', 4, [[0, s0.side], [HS, s1.side], [L, s1.side]], L, sa.side, 'waist seam');
        if (o.cb) seam('back', 'Centre back seam', 2, [[0, s0.back], [HS, s1.back], [L, s1.back]], L, sa.back, 'waist seam');
        if (Math.abs(v('waist')) >= 0.3) care.push('Unpick the waistband where the seams meet it. It changes by ' + MY.len(Math.abs(v('waist'))) + ' as well: take that out at its end, or add a piece there.');
      }
    }
    if (legs) {
      var CR = len.crotch, hp = len.hip, w = MM(v('waist')), hd = MM(v('hip')), th = MM(v('thigh')), cf = MM(v('calf')), LG = Math.max(len.hem, CR + 12), K2 = MY.clamp(len.knee, CR + 6, LG);
      // the centre back seam takes the waist first (up to 5 cm round), the side seams the rest
      var bw = MY.clamp(w / 2, -25, 25), bh = MY.clamp(hd / 6, -10, 10), side0 = (w - 2 * bw) / 4, side1 = (hd - 2 * bh) / 4;
      if (Math.abs(w) >= 3 || Math.abs(hd) >= 3) seam('back', 'Centre back seam (the seat)', 2, [[0, bw], [hp, bh], [CR, 0]], CR, sa.back, 'waistband');
      // legs: the inside seam takes a thigh alone; from the knee down it shares with the side seam, so the crease stays straight
      var lt = th / 2, lc = cf / 4;
      seam('side', 'Outside leg seams, both', 4, [[0, side0], [hp, side1], [CR + 4, side1 * 0.4], [K2, lc], [LG, lc]], LG, sa.side, 'waistband');
      seam('inseam', 'Inside leg seams, both', 2, [[0, lt], [Math.min(6, K2 - CR), lt], [K2 - CR, lc], [LG - CR, lc]], LG - CR, sa.inseam, 'crotch');
      if (Math.abs(lt) >= 1) care.push('The inside leg seams run into the crotch seam. Open the crotch seam for 6 cm on both sides of the crossing, sew the legs, then close it again.');
      if (lt < -20) cant.push(['The thigh is more than ' + MY.len(4) + ' too big', 'So much out of the inside leg alone twists the leg and shortens the crotch. Take 20 mm on each edge and the rest from the outside seam down to the knee, or leave some of the room.']);
      if (Math.abs(w) >= 3) care.push('Unpick the back belt loop and the waistband at the centre back. Many trousers have a seam in the band there; if yours has not, cut it open at the back and join it again.');
    }

    /* no seam to spare: strips of cloth instead */
    seams.forEach(function (s) {
      if (s.enough) return;
      var need = curveOf(s.pts), wide = [], per = s.edges === 4 ? 2 : s.edges === 2 && s.key !== 'back' ? 2 : 1;   // how many strips: one per seam line
      for (var x = 0; x <= s.len + 0.01; x += 5) wide.push([x, Math.max(0, Math.round((need(x) - s.max) * 2))]);   // both edges of one seam
      var first = wide.findIndex(function (q) { return q[1] > 0; }), last = wide.length - 1; while (last > 0 && wide[last][1] <= 0) last--;
      panels.push({ seam: s.key, name: s.name, count: per, width: Math.max.apply(null, wide.map(function (q) { return q[1]; })), at: wide.slice(Math.max(0, first - 1), last + 2) });
    });

    /* what a seam can't fix: said plainly, with what would */
    if (feel.indexOf('shoulderNarrow') >= 0) cant.push(['Shoulders too narrow', 'There is no spare cloth past the shoulder point. Only a new yoke or a bigger garment gives room there. If it pulls across the back when you reach, more room at the chest side seams will not help much.']);
    if (feel.indexOf('shoulderWide') >= 0) cant.push(['Shoulders too wide', 'The sleeves have to come out, the armholes are recut and the sleeves go back in. It can be done, but it is a tailor\'s job of several hours: ask for a price before you start.']);
    if (feel.indexOf('rise') >= 0) cant.push(['Too short between the legs', 'Trousers have at most a finger of cloth at the crotch. Letting the seat seam out helps a little; real extra depth means a new waistband with a deeper yoke.']);
    if (feel.indexOf('neck') >= 0) cant.push(['Collar or neck too tight', 'A collar can\'t be let out. Move the top button to the very edge (about ' + MY.len(1) + '), or wear it open.']);
    if (feel.indexOf('armhole') >= 0) cant.push(['Armholes cut into you', 'An armhole can be made deeper, not shallower: chalk 1 cm lower at the underarm, fading to nothing halfway up, sew the new line, then trim. Do one centimetre at a time.']);
    if (feel.indexOf('short') >= 0) {
      var hs = +o.hemSa || 0;
      if (hs > 1.4) order.push('Let the hem down: you have ' + MY.len(hs) + ' of hem. Keep 1 cm and you gain up to ' + MY.len(MY.round(hs - 1)) + '; sew a strip of cotton on as a new hem facing.');
      cant.push(['Too short', hs > 1.4 ? 'More than ' + MY.len(MY.round(hs - 1)) + ' needs a band or a border sewn on at the hem.' : 'With so little hem there is nothing to let down. A band or a border sewn on at the hem adds length.']);
    }

    var outs = seams.filter(function (s) { return s.top > 0; }), ins = seams.filter(function (s) { return s.low < 0; });
    seams.forEach(function (s) {
      if (s.low <= -BIG * 10 && s.key === 'side' && !legs && !cant.length) care.push('More than ' + BIG * 10 + ' mm on one edge moves everything beside it. Pin it, sit down in it and lift your arms before you sew.');
      if (o.pockets && s.key === 'side' && (s.low < -8 || s.top > 4)) care.push('The pockets sit in these seams. Below the pocket you can sew as chalked; along the pocket opening keep the old line, or move the pocket bag with the seam.');
    });
    if (outs.length) care.push('Letting out shows the old stitch holes, and the cloth inside can be darker than the outside. Unpick 5 cm in a hidden place first and look at it in daylight. Leather, velvet and coated cloth keep the holes for good.');
    if (ins.length) care.push('Sew the new line first, try it on, and only then trim the spare cloth. Better: do not trim it, and you can let it out again one day.');
    if (o.lined && seams.length) care.push('The lining needs the same marks, 2 mm less when you take in, so it never pulls.');
    if (any) {
      order.unshift('Turn it inside out, lay it flat and press the seams as they are.', 'Chalk the marks below, measured from the old stitching: ' + (outs.length ? 'towards the raw edge to let out' : '') + (outs.length && ins.length ? ', ' : '') + (ins.length ? 'towards the middle to take in' : '') + '. Join them in one smooth line.',
        'Baste along the new line with long stitches and try it on. Sit, reach, lift your arms.', outs.length ? 'Sew the new line, then unpick the old one and press the seam open.' : 'Sew the new line, unpick the old one and press.');
    }
    return { any: any || feel.length > 0, seams: seams, cant: cant, care: care, order: order, panels: panels, enough: seams.every(function (s) { return s.enough; }) };
  };
  /* a mark in the units the person sews in: millimetres, or sixteenths of an inch */
  MY.alterMark = function (mm) {
    mm = Math.abs(mm);
    if (MY.units() !== 'in') return Math.round(mm) + ' mm';
    var n = Math.round(mm / 25.4 * 16), w = Math.floor(n / 16), r = n % 16, d = 16;
    while (r && r % 2 === 0) { r /= 2; d /= 2; }
    return (w || !r ? w : '') + (r ? (w ? ' ' : '') + r + '/' + d : '') + ' in';
  };
  /* one line a person can act on */
  MY.alterSay = function (plan) {
    if (!plan.any) return 'Say where it is too tight or too loose, and the chalk marks appear.';
    if (!plan.seams.length) return plan.cant.length ? 'No seam can fix this one. Here is what would.' : 'Nothing to move: it is within a few millimetres.';
    if (plan.enough) return plan.seams.some(function (s) { return s.top > 0; }) ? 'There is enough cloth inside the seams.' : 'This can be taken in.';
    var worst = plan.seams.filter(function (s) { return !s.enough; }).sort(function (a, b) { return b.short - a.short; })[0];
    return 'Not enough cloth inside: ' + worst.name.toLowerCase() + (/seams/i.test(worst.name) ? ' need ' : ' needs ') + MY.alterMark(worst.top) + ' on each edge and there are ' + MY.alterMark(worst.max) + ' to give.';
  };

  /* ------------------------------------------------------------------ the drawing: inside out, half the change on every edge */
  function halfWidths(o) {
    var K = MY.ALTER[o.kind], w = Object.assign({}, K.w, o.flat || {}), len = Object.assign({}, K.len, o.len || {});
    Object.keys(K.w).forEach(function (k) { if (!(w[k] > 0)) w[k] = K.w[k]; });
    return { w: w, len: len };
  }
  var F = function (v) { return Math.round(v * 100) / 100; };
  function line(pts) { return 'M' + pts.map(function (p) { return F(p[0]) + ' ' + F(p[1]); }).join('L'); }
  MY.alterSvg = function (o, plan) {
    var q = halfWidths(o), w = q.w, len = q.len, by = {}, S = '', EX = 3;   // the change is drawn three times as wide as it is, and the drawing says so
    plan.seams.forEach(function (s) { by[s.key] = s; });
    function off(key, cm) { return by[key] ? MY.alterAt(by[key], cm) / 10 * EX : 0; }
    function both(pts, cls) { return '<path class="' + cls + '" d="' + line(pts) + '"/><path class="' + cls + '" d="' + line(pts.map(function (p) { return [-p[0], p[1]]; })) + '"/>'; }
    var x0, x1, y0, y1, old = [], neu = [], s;
    if (o.kind === 'top' || o.kind === 'dress' || o.kind === 'jacket') {
      var c = w.chest / 2, wa = w.waist / 2, hi = w.hip / 2, L = len.hem, top = 22, sh = Math.min(c * 0.84, 24);
      var side = function (d) { return curveOf([[0, c], [len.waist, wa], [Math.max(len.hip, len.waist + 8), hi], [Math.max(L, len.hip + 9), o.kind === 'dress' ? hi + 3 : hi]])(d); };
      for (s = 0; s <= L; s += 1) { old.push([side(s), s]); neu.push([side(s) + off('side', s), s]); }
      var hasS = o.sleeves !== false, SL = len.sleeve, ang = 0.62, ax = Math.sin(ang), ay = Math.cos(ang), aw = w.arm;
      // sleeve: its seam runs from the underarm down and out; the top edge from the shoulder point
      var st = function (d) { return [c + ax * d * 0.86, ay * d]; }, sleeveOld = [], sleeveNew = [];
      for (s = 0; s <= SL; s += 1) { var p = st(s), nx = ay, ny = -ax * 0.86, k = off('sleeve', s); sleeveOld.push(p); sleeveNew.push([p[0] - nx * k, p[1] - ny * k]); }
      var cuffIn = st(SL), cuffOut = [cuffIn[0] + ay * aw * 0.72, cuffIn[1] - ax * aw * 0.72];
      var body = 'M' + F(-7) + ' ' + -top + ' Q0 ' + (-top + 7) + ' 7 ' + -top + ' L' + F(sh) + ' ' + (-top + 5) + (hasS ? ' L' + F(cuffOut[0]) + ' ' + F(cuffOut[1]) + ' L' + F(cuffIn[0]) + ' ' + F(cuffIn[1]) + ' L' + F(c) + ' 0' : ' Q' + F(sh - 4) + ' -6 ' + F(c) + ' 0');
      old.forEach(function (p2) { body += ' L' + F(p2[0]) + ' ' + F(p2[1]); });
      old.slice().reverse().forEach(function (p2) { body += ' L' + F(-p2[0]) + ' ' + F(p2[1]); });
      body += (hasS ? ' L' + F(-cuffIn[0]) + ' ' + F(cuffIn[1]) + ' L' + F(-cuffOut[0]) + ' ' + F(cuffOut[1]) : '') + (hasS ? ' L' + F(-sh) + ' ' + (-top + 5) : ' Q' + F(-(sh - 4)) + ' -6 ' + F(-sh) + ' ' + (-top + 5)) + ' Z';
      S += '<path class="al-g" d="' + body + '"/>' + both(old, 'al-o');
      if (hasS) S += both(sleeveOld, 'al-o');
      if (o.cb) S += '<path class="al-o" d="M0 ' + (-top + 4) + ' V' + L + '"/>';
      if (by.side) S += both(neu, 'al-n');
      if (by.sleeve && hasS) S += both(sleeveNew, 'al-n');
      if (by.back) { var b1 = []; for (s = 0; s <= L; s += 1) b1.push([off('back', s), s]); S += both(b1, 'al-n'); }
      x1 = Math.max(hasS ? cuffOut[0] : c, hi) + 5; x0 = -x1; y0 = -top - 3; y1 = Math.max(L, hasS ? cuffIn[1] : 0) + 4;
    } else if (o.kind === 'skirt') {
      var LS = len.hem, sk = function (d) { return curveOf([[0, w.waist / 2], [len.hip, w.hip / 2], [LS, w.hem / 2]])(d); };
      for (s = 0; s <= LS; s += 1) { old.push([sk(s), s]); neu.push([sk(s) + off('side', s), s]); }
      S += '<path class="al-g" d="' + line(old.concat(old.slice().reverse().map(function (p) { return [-p[0], p[1]]; }))) + 'Z M' + -w.waist / 2 + ' 0 V-4 H' + w.waist / 2 + ' V0"/>' + both(old, 'al-o');
      if (o.cb) S += '<path class="al-o" d="M0 0 V' + LS + '"/>';
      if (by.side) S += both(neu, 'al-n');
      if (by.back) { var bk = []; for (s = 0; s <= LS; s += 1) bk.push([off('back', s), s]); S += both(bk, 'al-n'); }
      x1 = Math.max(w.hem, w.hip) / 2 + 5; x0 = -x1; y0 = -7; y1 = LS + 4;
    } else {
      var CR = len.crotch, LG = len.hem, gap = 3, tw = w.thigh, cw = w.calf, inn = [], innN = [];
      var out = function (d) { return curveOf([[0, w.waist / 2], [len.hip, w.hip / 2], [CR + 4, gap / 2 + tw * 0.94], [len.knee, gap / 2 + 3 + cw], [LG, gap / 2 + 4 + cw * 0.95]])(d); };
      var ins = function (d) { return curveOf([[0, 0.4], [6, gap / 2], [len.knee - CR, gap / 2 + 3], [LG - CR, gap / 2 + 4]])(d); };
      for (s = 0; s <= LG; s += 1) { old.push([out(s), s]); neu.push([out(s) + off('side', s), s]); }
      for (s = 0; s <= LG - CR; s += 1) { inn.push([ins(s), CR + s]); innN.push([ins(s) - off('inseam', s), CR + s]); }
      S += '<path class="al-g" d="' + line(old.concat(inn.slice().reverse(), inn.map(function (p) { return [-p[0], p[1]]; }), old.slice().reverse().map(function (p) { return [-p[0], p[1]]; }))) + 'Z M' + -w.waist / 2 + ' 0 V-4 H' + w.waist / 2 + ' V0"/>' + both(old, 'al-o') + both(inn, 'al-o') + '<path class="al-o" d="M0 0 V' + CR + '"/>';
      if (by.side) S += both(neu, 'al-n');
      if (by.inseam) S += both(innN, 'al-n');
      if (by.back) { var bb = []; for (s = 0; s <= CR; s += 1) bb.push([off('back', s), s]); S += both(bb, 'al-n'); }
      x1 = Math.max(w.hip / 2, w.waist / 2) + 6; x0 = -x1; y0 = -7; y1 = LG + 3;
    }
    return '<svg class="al" viewBox="' + [x0, y0, x1 - x0, y1 - y0].map(F).join(' ') + '" role="img" aria-label="The garment inside out: the old seam lines and the new chalk lines">' + S + '</svg>';
  };

  /* one seam, laid straight: the old stitching is the vertical line, sideways it is drawn much wider than it is, so millimetres can be read */
  MY.alterStrip = function (o, plan, i) {
    var s = plan.seams[i]; if (!s) return '';
    var H = s.len, wide = Math.max(12, Math.abs(s.low), s.top, s.max) + 4, sc = 60 / wide, d = [], svg = '';
    var at = curveOf(s.pts), rows = s.marks, hh = Math.max(rows.length * 13, 120), y = function (cm) { return cm / H * hh; };
    for (var cm = 0; cm <= H; cm += H / 60) d.push([at(cm) * sc, y(cm)]);
    svg += '<rect class="al-sa" x="0" y="0" width="' + F(s.max * sc) + '" height="' + hh + '"/>' +
      '<path class="al-edge" d="M' + F(s.have * 10 * sc) + ' 0 V' + hh + '"/><path class="al-o" d="M0 0 V' + hh + '"/><path class="al-n" d="' + line(d) + '"/>';
    rows.forEach(function (r) {
      var x = r[1] * sc, yy = y(r[0]), left = r[1] < 0;
      svg += '<path class="al-tick" d="M0 ' + F(yy) + ' H' + F(x) + '"/><circle class="al-dot" cx="' + F(x) + '" cy="' + F(yy) + '" r="1.7"/>' +
        '<text class="al-mm" x="' + F(left ? x - 4 : Math.max(x, 0) + 4) + '" y="' + F(yy + 2.6) + '" text-anchor="' + (left ? 'end' : 'start') + '">' + MY.alterMark(r[1]).replace(/ (mm|in)$/, '') + '</text>' +
        '<text class="al-cm" x="-88" y="' + F(yy + 2.4) + '">' + (MY.units() === 'in' ? MY.round(r[0] / 2.54, 1) + ' in' : MY.round(r[0]) + ' cm') + '</text>';
    });
    return '<svg class="al-strip" viewBox="-92 -8 184 ' + (hh + 16) + '" role="img" aria-label="' + UI.esc(s.name) + ': millimetres from the old stitching, every five centimetres">' + svg + '</svg>';
  };

  /* everything the page shows, as plain data */
  MY.alterView = function (o) {
    var plan = MY.alterPlan(o), M = MY.alterMark;
    return JSON.stringify({ any: plan.any, say: MY.alterSay(plan), enough: plan.enough, art: MY.alterSvg(o, plan),
      seams: plan.seams.map(function (s, i) {
        var facts = (s.top > 0 ? 'Out by up to ' + M(s.top) + ' on each edge. ' : '') + (s.low < 0 ? 'In by up to ' + M(s.low) + ' on each edge. ' : '');
        facts += s.top <= 0 ? '' : s.enough ? 'There are ' + M(s.max) + ' to give: enough.' : 'There are only ' + M(s.max) + ' to give.';
        return { name: s.name, from: s.from, facts: facts, enough: s.enough, strip: MY.alterStrip(o, plan, i), edges: s.edges,
          rows: s.marks.map(function (r) { return [MY.len(r[0], 1), r[1] === 0 ? 'on the old line' : (r[1] > 0 ? 'out ' : 'in ') + M(r[1])]; }) };
      }),
      panels: plan.panels.map(function (p) { return p.name + ': ' + (p.count === 1 ? 'one strip' : p.count + ' strips') + ' of matching cloth, ' + M(p.width) + ' wide at the widest, plus a seam allowance on both long edges. ' + p.at.map(function (q) { return M(q[1]) + ' at ' + MY.len(q[0], 0); }).join(', ') + '.'; }),
      cant: plan.cant, care: plan.care, order: plan.order });
  };

  /* the same marks as true-scale paper strips: old stitching = the straight edge, new line = the curved one */
  MY.alterGuide = function (o, plan) {
    var pieces = plan.seams.map(function (s, i) {
      var at = curveOf(s.pts), pts = [], n = Math.ceil(s.len), back = 5, y;
      for (y = 0; y <= n; y++) { var yy = Math.min(y, s.len); pts.push(G.P(at(yy) / 10, yy)); }
      // the strip lies on the garment side of the seam: its curved edge is where to chalk
      var pc = { id: 'guide' + i, name: s.name, nodes: [G.P(-back - 3, 0)].concat(pts, [G.P(-back - 3, s.len)]), segs: [], pair: false, fold: false, cut: 1, half: 'C', in3d: false, custom: true, plain: true,
        grain: [-back, 3, -back, Math.max(6, s.len - 3)], marks: [{ type: 'line', x1: 0, y1: 0, x2: 0, y2: s.len, label: s.name + ': dashed line on the old stitching, top end at the ' + s.from }] };
      pc.nodes.forEach(function () { pc.segs.push({ name: 'edge' }); });
      return pc;
    });
    return { pieces: pieces, seams: [], steps: [], info: [], pat: { name: 'Chalk guides', sa: 0, fabrics: [], notions: [] } };
  };
  MY.alterPrintGuide = function (o) {
    var plan = MY.alterPlan(o), dr = MY.alterGuide(o, plan);
    dr.pat.name = 'Chalk guides'; dr.pat.how = 'Cut on the solid line, lay the dashed line on the old stitching, and chalk along the curved edge.';
    MY.printPattern(dr, { code: 'Alter what you own', size: 'custom' }, 0, MY.units() === 'in' ? 'letter' : 'a4');
  };
  MY.alterPrintSheet = function (o, title) {
    var v = JSON.parse(MY.alterView(o)), e = UI.esc, li = function (l) { return l.map(function (x) { return '<li>' + (typeof x === 'string' ? e(x) : '<b>' + e(x[0]) + '.</b> ' + e(x[1])) + '</li>'; }).join(''); };
    MY.printSheet('<h1>' + e(title) + ': chalk marks</h1><p><b>' + e(v.say) + '</b></p><div class="pr-art">' + v.art + '</div>' +
      v.seams.map(function (s) { return '<section><h2>' + e(s.name) + '</h2><p>' + e(s.facts) + ' Measure down from the ' + e(s.from) + '; each mark is the distance from the old stitching, on each of the ' + s.edges + ' edges.</p><table>' + s.rows.map(function (r) { return '<tr><td>' + e(r[0]) + '</td><td>' + e(r[1]) + '</td></tr>'; }).join('') + '</table></section>'; }).join('') +
      (v.panels.length ? '<h2>Add a strip</h2><ul>' + li(v.panels) + '</ul>' : '') + (v.cant.length ? '<h2>What this can\'t fix</h2><ul>' + li(v.cant) + '</ul>' : '') +
      '<h2>In this order</h2><ol>' + li(v.order) + '</ol><h2>Watch out for</h2><ul>' + li(v.care) + '</ul>');
  };
})();

/* my-like.js: "Match a favourite". Lay a garment you already love on the table, measure it flat, and compare it with
   what this pattern will come out as when it is sewn.

   MY.finished(pr)             -> [{key, letter, label, how, value (flat, cm), round (counts twice round the body)}]
                                  read off the drafted pieces at the seam lines, so it is the finished garment, not the body
   MY.likeMatch(pr, wants)     -> {rows, items, total, best}: for every favourite measurement the difference, the fit
                                  change that closes it (redrafted and measured again, never estimated) and what it comes to
   MY.likeSvg(pr, wants)       -> the garment lying flat, with the favourite's outline over it
   Fit items made here have ids that start with "lk": matching again replaces them and leaves typed changes alone. */
(function () {
  'use strict';
  var MY = window.MY, G = MY.g;
  function r1(v) { return Math.round(v * 10) / 10; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  /* ------------------------------------------------------------------ reading the pieces */
  /* width of a piece at height y: what is inside the seam line (dart gaps drop out), to the right of the middle */
  function widthAt(poly, y, clip) {
    var xs = [], n = poly.length, w = 0;
    for (var i = 0; i < n; i++) {
      var a = poly[i], b = poly[(i + 1) % n];
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x));
    }
    xs.sort(function (p, q) { return p - q; });
    for (var k = 0; k + 1 < xs.length; k += 2) { var x0 = clip ? Math.max(0, xs[k]) : xs[k], x1 = clip ? Math.max(0, xs[k + 1]) : xs[k + 1]; w += x1 - x0; }
    return w;
  }
  function copies(pc) { return (pc.fold ? 2 : 1) * (pc.pair ? 2 : 1); }
  function node(pc, a, b) {   // the corner where edge a meets edge b
    for (var i = 0; i < pc.nodes.length; i++) {
      var p = pc.segs[(i - 1 + pc.segs.length) % pc.segs.length].name, c = pc.segs[i].name;
      if ((a.test(p) && b.test(c)) || (b.test(p) && a.test(c))) return pc.nodes[i];
    }
    return null;
  }
  function edgeSpan(pc, re) {
    var y0 = Infinity, y1 = -Infinity;
    pc.segs.forEach(function (s, i) {
      if (!re.test(s.name)) return;
      [pc.nodes[i], pc.nodes[(i + 1) % pc.nodes.length]].forEach(function (q) { y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
    });
    return y1 > -Infinity ? { y0: y0, y1: y1 } : null;
  }
  function sum(pc, re) { var L = 0; pc.segs.forEach(function (s, i) { if (re.test(s.name)) L += G.segLen(pc, i) * (s.gather || 1); }); return L; }
  /* a bust dart in the side seam makes the front longer below it: its mouth */
  function sideDart(pc) {
    var i = pc.segs.findIndex(function (s) { return s.name === 'dart1'; });
    if (i < 0) return null;
    var a = pc.nodes[i], b = pc.nodes[(i + 2) % pc.nodes.length];
    return Math.abs(a.x - b.x) < 1.5 && Math.abs(b.y - a.y) > 0.5 ? { y: Math.min(a.y, b.y), by: Math.abs(b.y - a.y) } : null;
  }

  function measuresFor(pr) {
    var m = pr.m || MY.sizeMeasures(pr.figure || 'straight', pr.size || 'M');
    return MY.fitMeasures ? MY.fitMeasures(m, pr.fit) : m;
  }

  /* everything needed for the numbers and for the drawing */
  function read(pr) {
    var dr = MY.draftProject(pr), m = measuresFor(pr), by = {}, out = {}, g = {}, curvy = pr.figure === 'curvy';
    dr.pieces.forEach(function (p) { by[p.id] = p; });
    var torso = dr.pieces.filter(function (p) { return p.place && p.place.type === 'torso' && p.in3d !== false; });
    var poly = {}; dr.pieces.forEach(function (p) { poly[p.id] = G.outline(p, 0.5); });
    function around(list, yOf) { return list.reduce(function (s, p) { return s + widthAt(poly[p.id], yOf(p), true) * copies(p); }, 0); }
    if (torso.length && torso[0].place.y0 === 'hps') {
      g.kind = 'top';
      var up = by.yoke || by.back, bk = by.back, fr = by.front;
      var hps = node(up, /^neck/, /^shoulder/), sp = node(up, /^shoulder/, /^armhole/), arm = edgeSpan(bk, /^armhole/);
      if (!hps || !sp || !arm || !fr) return null;
      var yc = arm.y1, hem = edgeSpan(bk, /^hem/), d = sideDart(fr), low = Math.min(hem.y1, hem.y0);
      // the same height on every piece: the front of a dart counts from its own underarm, below the dart it is longer
      function at(dy) {
        return function (p) {
          var own = p === fr ? edgeSpan(fr, /^armhole/) : null, base = own ? own.y1 : yc, y = base + dy;
          return y + (p === fr && d && y > d.y ? d.by : 0);
        };
      }
      out.chest = around(torso, at(0.4)) / 2;
      var yw = 2 + m.backLen, yh = yw + (curvy ? 20 : 19);
      if (low - yw > 1) out.waist = around(torso, at(yw - yc)) / 2;
      if (low - yh > 1) out.hip = around(torso, at(yh - yc)) / 2;
      out.hem = around(torso, at(low - yc - 0.6)) / 2;
      out.shoulder = sp.x * 2;
      out.length = Math.max.apply(null, poly.back.filter(function (q) { return Math.abs(q.x - hps.x) < 4; }).map(function (q) { return q.y; })) - hps.y;
      g.yc = yc - hps.y; g.yw = yw - hps.y; g.yh = yh - hps.y; g.neck = hps.x; g.sh = sp.y - hps.y; g.low = low - hps.y;
      var s = by.sleeve;
      if (s) {
        if (s.fold) { out.sleeve = Math.max.apply(null, poly.sleeve.map(function (q) { return q.x; })); out.bicep = widthAt(poly.sleeve.map(function (q) { return { x: q.y, y: q.x }; }), 1, false); g.drop = true; }
        else {
          var top = Math.min.apply(null, poly.sleeve.map(function (q) { return q.y; })), un = edgeSpan(s, /^underarm/), hm = edgeSpan(s, /^hem/);
          var cuff = by.cuff ? (G.bbox(poly.cuff).h > 10 ? G.bbox(poly.cuff).h / 2 : G.bbox(poly.cuff).h) : 0;
          out.sleeve = Math.max(hm.y0, hm.y1) - top + cuff;
          out.bicep = widthAt(poly.sleeve, un.y0 + 0.4, false) / 2;
        }
        g.cuff = by.cuff ? G.bbox(poly.cuff).w / 2 : s.fold ? out.bicep : sum(s, /^hem/) / 2;
      }
    } else if (torso.length || (by.front && by.front.place && by.front.place.type === 'cone')) {
      g.kind = 'skirt';
      var list = [by.front, by.back];
      out.waist = list.reduce(function (t, p) { return t + sum(p, /^waist/) * copies(p); }, 0) / 2;
      if (torso.length) { g.yh = curvy ? 20 : 19; out.hip = around(list, function () { return g.yh; }) / 2; out.hem = sum(by.front, /^hem/) + sum(by.back, /^hem/); }
      else {
        var pl = by.front.place; out.waist *= pl.gather || 1;
        out.hem = Math.min(out.waist * 2.6, (sum(by.front, /^hem/) + sum(by.back, /^hem/)) / 2);
      }
      var cf = by.front.segs.findIndex(function (q) { return q.fold; });
      out.length = G.segLen(by.front, cf);
    } else if (by.front && by.front.place && by.front.place.type === 'leg') {
      g.kind = 'legs';
      var two = [by.front, by.back], hipY = m.rise * 0.62;
      out.waist = two.reduce(function (t, p) { return t + sum(p, /^waist/) * copies(p); }, 0) / 2;
      out.hip = two.reduce(function (t, p) { return t + widthAt(poly[p.id], hipY, false) * 2; }, 0) / 2;
      var cy = two.map(function (p) { return edgeSpan(p, /^inseam/).y0; });
      out.thigh = two.reduce(function (t, p, i) { return t + widthAt(poly[p.id], cy[i] + 0.5, false); }, 0) / 2;
      out.inside = (sum(by.front, /^inseam/) + sum(by.back, /^inseam/)) / 2;
      out.rise = cy[0];
      out.hem = (sum(by.front, /^hem/) + sum(by.back, /^hem/)) / 2;
      g.yh = hipY; g.yc = cy[0];
    } else return null;
    return { v: out, g: g, dr: dr };
  }

  /* ------------------------------------------------------------------ what each measurement is and how to take it */
  var HOW = {
    top: [
      ['chest', 'Chest, armpit to armpit', 'Straight across the front, just under the armholes.', { m: 'chest' }],
      ['waist', 'Waist', function (g) { return 'Straight across, ' + MY.len(g.yw) + ' down from the shoulder beside the neck.'; }, { m: 'waist' }],
      ['hip', 'Hip', function (g) { return 'Straight across, ' + MY.len(g.yh) + ' down from the shoulder beside the neck.'; }, { m: 'hip' }],
      ['shoulder', 'Shoulder to shoulder', 'Across the back, from one sleeve seam to the other.', { m: 'shoulder' }],
      ['length', 'Length', 'On the back, from the shoulder beside the neck straight down to the hem.', { hem: 'body' }],
      ['sleeve', 'Sleeve length', 'From the top of the sleeve seam to the end of the sleeve, cuff included.', { hem: 'sleeve' }],
      ['bicep', 'Sleeve width', 'Across the sleeve just below the armpit, at a right angle to the sleeve.', { m: 'bicep' }]],
    skirt: [
      ['waist', 'Waist', 'Along the top edge, closed and lying flat.', { m: 'waist' }],
      ['hip', 'Hip', function (g) { return 'Straight across, ' + MY.len(g.yh) + ' down from the waist.'; }, { m: 'hip' }],
      ['length', 'Length', 'Down the middle of the front, waistband not included.', { hem: 'body' }]],
    legs: [
      ['waist', 'Waist', 'Along the top edge, closed and relaxed, not stretched.', { m: 'waist' }],
      ['hip', 'Hip', function (g) { return 'Straight across, ' + MY.len(g.yh) + ' down from the waist.'; }, { m: 'hip' }],
      ['thigh', 'Thigh', 'Across one leg, right under the crotch seam.', { m: 'thigh' }],
      ['rise', 'Front rise', 'From the waist straight down to the level of the crotch seam.', { m: 'rise' }],
      ['inside', 'Inside leg', 'Along the inside seam, from the crotch to the hem.', { hem: 'leg' }]]
  };
  var NAME = { chest: 'chest', waist: 'waist', hip: 'hip', shoulder: 'shoulders', length: 'length', sleeve: 'sleeves', bicep: 'sleeve width', thigh: 'thigh', rise: 'rise', inside: 'inside leg' };
  function defs(R) {
    return HOW[R.g.kind].filter(function (d) { return R.v[d[0]] != null; }).map(function (d, i) {
      return { key: d[0], letter: 'ABCDEFG'.charAt(i), label: d[1], how: typeof d[2] === 'function' ? d[2](R.g) : d[2], way: d[3] };
    });
  }
  MY.finished = function (pr) {
    var R; try { R = read(pr); } catch (e) { R = null; }
    if (!R) return [];
    return defs(R).map(function (d) { return { key: d.key, letter: d.letter, label: d.label, how: d.how, value: r1(R.v[d.key]) }; });
  };

  /* ------------------------------------------------------------------ closing the difference */
  function isLike(f) { return /^lk/.test(f && f.id || ''); }
  function item(d, x) {
    var body = d.way.hem ? { hem: { part: d.way.hem, cm: r1(x) } } : { m: {} };
    if (d.way.m) body.m[d.way.m] = r1(x);
    var how = d.way.hem ? MY.len(Math.abs(x)) + (x > 0 ? ' longer' : ' shorter') + ' at the hem' : MY.len(Math.abs(x)) + (x > 0 ? ' more' : ' less') + ' in the ' + NAME[d.key] + ' measurement, then redrafted';
    return { ok: true, id: 'lk-' + d.key, text: 'Match my favourite: ' + NAME[d.key], kind: d.way.hem ? 'length' : 'girth', where: d.way.hem || d.way.m, cm: r1(Math.abs(x)), effect: body,
      explain: how.charAt(0).toUpperCase() + how.slice(1) + '.', on: true };
  }
  function solve(base, ds, wants) {
    var x = {}, rate = {};
    ds.forEach(function (d) { x[d.key] = 0; });
    function valueOf(over) {
      var p = copy(base);
      p.fit = p.fit.concat(ds.filter(function (d) { return over[d.key]; }).map(function (d) { return Object.assign(item(d, over[d.key]), { effect: d.way.hem ? { hem: { part: d.way.hem, cm: over[d.key] } } : { m: (function () { var o = {}; o[d.way.m] = over[d.key]; return o; })() } }); }));
      return read(p).v;
    }
    var goal = ds.filter(function (d) { return wants[d.key] > 0; });
    for (var round = 0; round < 5; round++) {
      var worst = 0;
      goal.forEach(function (d) {
        var v = valueOf(x)[d.key], gap = wants[d.key] - v;
        if (v == null || Math.abs(gap) < 0.05) return;   // (null: the hem has moved above this line)
        var step = gap > 0 ? 2 : -2, o = Object.assign({}, x); o[d.key] = x[d.key] + step;
        var slope = (valueOf(o)[d.key] - v) / step;
        if (!isFinite(slope)) return;
        rate[d.key] = Math.max(rate[d.key] || 0, slope);
        if (slope < 0.02) return;
        var nx = MY.clamp(x[d.key] + gap / slope, -30, 30);
        worst = Math.max(worst, Math.abs(nx - x[d.key])); x[d.key] = nx;
      });
      if (worst < 0.05) break;
    }
    // a change that doesn't move its own measurement is not offered; amounts are whole millimetres, like the tape
    goal.forEach(function (d) { x[d.key] = (rate[d.key] === undefined || rate[d.key] >= 0.02) && Math.abs(x[d.key]) >= 0.3 ? r1(x[d.key]) : 0; });
    return { x: x, after: valueOf(x), rate: rate };
  }
  MY.likeMatch = function (pr, wants) {
    wants = wants || {};
    var now = read(pr); if (!now) return { rows: [], items: [], total: 0, best: null };
    var base = copy(pr);
    base.fit = (base.fit || []).filter(function (f) { return !isLike(f); });
    var ds = defs(read(base));
    var have = ds.filter(function (d) { return wants[d.key] > 0; }), S = have.length ? solve(base, ds, wants) : null, total = 0;
    var rows = ds.map(function (d) {
      var r = { key: d.key, letter: d.letter, label: d.label, how: d.how, value: now.v[d.key] == null ? null : r1(now.v[d.key]), want: wants[d.key] > 0 ? wants[d.key] : null };
      if (r.want == null || r.value == null) return r;
      r.diff = r1(now.v[d.key] - r.want); total += Math.abs(r.diff);
      r.after = S.after[d.key] == null ? null : r1(S.after[d.key]); r.left = r.after == null ? null : r1(r.after - r.want);
      r.fixed = S.rate[d.key] !== undefined && S.rate[d.key] < 0.02;
      return r;
    });
    var items = S ? ds.filter(function (d) { return S.x[d.key]; }).map(function (d) { return item(d, S.x[d.key]); }) : [];
    return { rows: rows, items: items, total: r1(total), best: have.length ? betterStart(pr, base, ds, wants) : null };
  };
  /* would another of the pattern's own options (Slim, Long sleeves...) start closer? One option at a time. */
  function betterStart(pr, base, ds, wants) {
    var pat = MY.PATTERNS[pr.pattern]; if (!pat) return null;
    function off(p) { var v = read(p).v; return ds.reduce(function (t, d) { return t + (wants[d.key] > 0 && v[d.key] != null ? Math.abs(v[d.key] - wants[d.key]) : 0); }, 0); }
    var cur = off(base), best = null;
    (pat.opts || []).forEach(function (o) {
      if (o.type !== 'choice' || !/^(fit|ease|sleeve|length|shape)$/.test(o.key)) return;
      var is = pr.opts && pr.opts[o.key] != null ? pr.opts[o.key] : o.def;
      o.values.forEach(function (v) {
        if (v[0] === is) return;
        var p = copy(base); p.opts = Object.assign({}, p.opts); p.opts[o.key] = v[0];
        var t = off(p);
        if (t < cur - 3 && (!best || t < best.total)) best = { key: o.key, value: v[0], label: o.label, choice: v[1], total: r1(t), now: r1(cur) };
      });
    });
    return best;
  }

  /* ------------------------------------------------------------------ the garment lying flat */
  function shape(R, over) {
    var v = Object.assign({}, R.v, over || {}), g = R.g, k = g.kind, pts, L = [], arms = [];
    if (k === 'top') {
      var low = g.low + (v.length - R.v.length), ys = [[g.yc, v.chest / 2]], sh = v.shoulder / 2;
      if (v.waist != null) ys.push([g.yw, v.waist / 2]);
      if (v.hip != null) ys.push([g.yh, v.hip / 2]);
      ys = ys.filter(function (q) { return q[0] < low - 2; });
      var lastw = ys.length ? ys[ys.length - 1][1] : v.chest / 2;
      ys.push([low, lastw + (v.hem - (R.v.hip || R.v.waist || R.v.chest)) / 2]);
      var right = [[g.neck, 0], [sh, g.sh]].concat(ys.map(function (q) { return [q[1], q[0]]; }));
      if (v.length > low + 1.5) right.push([Math.min(g.neck * 1.7, right[right.length - 1][0]), v.length]);   // a shirt-tail dips in the middle
      if (g.drop) right[1] = [v.chest / 2, Math.min(g.sh, 1.5)];
      pts = right.concat(right.slice().reverse().map(function (q) { return [-q[0], q[1]]; }));
      if (v.sleeve != null) [1, -1].forEach(function (s) {
        var a = g.drop ? 0.12 : 0.92, dx = Math.cos(a), dy = Math.sin(a), sx = right[1][0], sy = right[1][1], b = v.bicep, c = Math.min(g.cuff + (v.bicep - R.v.bicep) * 0.6, b);
        arms.push([[sx, sy], [sx + dx * v.sleeve, sy + dy * v.sleeve], [sx + dx * v.sleeve - dy * c, sy + dy * v.sleeve + dx * c], [v.chest / 2, g.yc]].map(function (q) { return [q[0] * s, q[1]]; }));
        if (s > 0) { L.push(['sleeve', sx + 2 * dy, sy - 2 * dx, sx + dx * v.sleeve + 2 * dy, sy + dy * v.sleeve - 2 * dx]);
          var t = Math.min(v.sleeve * 0.42, 19), ox = sx + dx * t, oy = sy + dy * t; L.push(['bicep', ox, oy, ox - dy * b * 0.94, oy + dx * b * 0.94]); }
      });
      L.push(['chest', -v.chest / 2, g.yc + 0.6, v.chest / 2, g.yc + 0.6]);
      if (v.waist != null) L.push(['waist', -v.waist / 2, g.yw, v.waist / 2, g.yw]);
      if (v.hip != null) L.push(['hip', -v.hip / 2, g.yh, v.hip / 2, g.yh]);
      L.push(['shoulder', -right[1][0], g.sh, right[1][0], g.sh]); L.push(['length', -g.neck, 0, -g.neck, v.length]);
    } else if (k === 'skirt') {
      var r = [[v.waist / 2, 0]]; if (v.hip != null) r.push([v.hip / 2, g.yh]);
      r.push([v.hem / 2 + (v.hip != null ? (v.hip - R.v.hip) / 2 : 0), v.length]);
      pts = r.concat(r.slice().reverse().map(function (q) { return [-q[0], q[1]]; }));
      L.push(['waist', -v.waist / 2, 0, v.waist / 2, 0]); if (v.hip != null) L.push(['hip', -v.hip / 2, g.yh, v.hip / 2, g.yh]); L.push(['length', 0, 0, 0, v.length]);
    } else {
      var rs = v.rise, ln = rs + v.inside, h2 = v.hip / 2, out = Math.max(h2, v.thigh + 0.4), half = [[v.waist / 2, 0], [h2, g.yh], [out, rs], [2.5 + v.hem, ln], [2.5, ln], [0.4, rs]];
      pts = half.concat(half.slice().reverse().map(function (q) { return [-q[0], q[1]]; }));
      L.push(['waist', -v.waist / 2, 0, v.waist / 2, 0]); L.push(['hip', -h2, g.yh, h2, g.yh]); L.push(['thigh', 0.4, rs + 0.8, out, rs + 0.8]); L.push(['rise', 0, 0, 0, rs]); L.push(['inside', -0.6, rs, -2.5, ln]);
    }
    return { pts: pts, arms: arms, lines: L };
  }
  function f2(v) { return Math.round(v * 100) / 100; }
  function dOf(p) { return 'M' + p.map(function (q) { return f2(q[0]) + ' ' + f2(q[1]); }).join('L') + 'Z'; }
  MY.likeSvg = function (pr, wants, sel) {
    var R; try { R = read(pr); } catch (e) { R = null; }
    if (!R) return '';
    var ds = defs(R), A = shape(R), over = {}, any = false;
    ds.forEach(function (d) { if (wants && wants[d.key] > 0) { over[d.key] = wants[d.key]; any = true; } });
    var Bs = any ? shape(R, over) : null, all = [];
    [A, Bs].forEach(function (S) { if (S) { all = all.concat(S.pts); S.arms.forEach(function (a) { all = all.concat(a); }); } });
    var x0 = Math.min.apply(null, all.map(function (q) { return q[0]; })) - 5, x1 = Math.max.apply(null, all.map(function (q) { return q[0]; })) + 5,
      y0 = Math.min.apply(null, all.map(function (q) { return q[1]; })) - 5, y1 = Math.max.apply(null, all.map(function (q) { return q[1]; })) + 5, w = x1 - x0, h = y1 - y0, u = Math.max(w, h) / 100;
    var s = '<svg class="lk-svg" viewBox="' + [x0, y0, w, h].map(f2).join(' ') + '" role="img" aria-label="The garment lying flat, with a lettered line for each measurement' + (any ? ', and the outline of your favourite dashed over it' : '') + '">';
    A.arms.forEach(function (a) { s += '<path class="lk-g" d="' + dOf(a) + '" stroke-width="' + f2(u * 0.5) + '"/>'; });
    s += '<path class="lk-g" d="' + dOf(A.pts) + '" stroke-width="' + f2(u * 0.5) + '"/>';
    if (Bs) { Bs.arms.concat([Bs.pts]).forEach(function (a) { s += '<path class="lk-f" d="' + dOf(a) + '" stroke-width="' + f2(u * 0.7) + '" stroke-dasharray="' + f2(u * 2) + ' ' + f2(u * 1.4) + '"/>'; }); }
    ds.forEach(function (d) {
      var l = A.lines.find(function (q) { return q[0] === d.key; }); if (!l) return;
      var on = sel === d.key, long = d.key === 'length' || d.key === 'rise', t = long ? (d.key === 'length' ? 0.8 : 0.4) : d.key === 'sleeve' ? 0.6 : d.key === 'inside' ? 0.5 : 0.5, cx = l[1] + (l[3] - l[1]) * t, cy = l[2] + (l[4] - l[2]) * t;
      if (d.key === 'chest' || d.key === 'waist' || d.key === 'hip') cx = R.g.kind === 'legs' ? l[1] + (l[3] - l[1]) * 0.24 : cx;
      s += '<g class="lk-m' + (on ? ' on' : '') + '" data-k="' + d.key + '"><path d="M' + f2(l[1]) + ' ' + f2(l[2]) + 'L' + f2(l[3]) + ' ' + f2(l[4]) + '" stroke-width="' + f2(u * (on ? 0.9 : 0.45)) + '"/>' +
        '<circle cx="' + f2(cx) + '" cy="' + f2(cy) + '" r="' + f2(u * 2.7) + '" stroke-width="' + f2(u * 0.4) + '"/><text x="' + f2(cx) + '" y="' + f2(cy + u * 1.15) + '" font-size="' + f2(u * 3.4) + '" text-anchor="middle">' + d.letter + '</text></g>';
    });
    return s + '</svg>';
  };
})();

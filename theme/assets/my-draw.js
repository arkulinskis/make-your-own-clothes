/* my-draw.js (from the old web/pages/_d_draw.html)
   _d_draw: 2D pattern drawing and paperwork.
   - MY.unfold(piece): a piece cut on the fold, opened out (mirror edges get a prime: "armhole'")
   - MY.cutLine(piece, sa): the cutting line (seam line pushed out by each edge's allowance; none on a fold)
   - MY.pieceSvg(piece, opts): one piece as SVG (cut line, seam line, fold, grain arrow, notches, label)
   - MY.patternThumb(draft, cloth): a little picture of every piece, filled with the cloth
   - MY.layout(draft, width, mode, nap): the cutting layout on the cloth + how much to buy
   - MY.printPattern / MY.patternSvgFile / MY.projector: true-scale tiled printing (blank tiles left out, half-diamond
    match marks on every join, opts.testOnly = just the test-square page), an SVG file, projector mode
   - MY.importSvg(text): closed shapes from a pattern SVG (FreeSewing, Seamly2D, Inkscape...) in centimetres */
(function () {
  'use strict';
  var MY = window.MY, G = MY.g, P = G.P, esc = UI.esc;

  /* ------------------------------------------------------------------ unfold a piece cut on the fold */
  function mirrorPt(p, a, b) {
    var d = G.norm(G.sub(b, a)), v = G.sub(p, a), t = G.dot(v, d), foot = G.add(a, G.mul(d, t));
    return { x: 2 * foot.x - p.x, y: 2 * foot.y - p.y };
  }
  MY.unfold = function (pc) {
    if (!pc.fold) return pc;
    var n = pc.nodes.length, fi = -1;
    for (var i = 0; i < n; i++) if (pc.segs[i].fold) { fi = i; break; }
    if (fi < 0) return pc;
    var A = pc.nodes[fi], Bn = pc.nodes[(fi + 1) % n];
    // original path: from B (after the fold) round to A, every segment except the fold
    var nodes = [], segs = [];
    for (var k = 0; k < n; k++) {
      var idx = (fi + 1 + k) % n, nd = pc.nodes[idx];
      nodes.push({ x: nd.x, y: nd.y, ci: nd.ci ? { x: nd.ci.x, y: nd.ci.y } : null, co: nd.co ? { x: nd.co.x, y: nd.co.y } : null });
      if (k < n - 1) segs.push(JSON.parse(JSON.stringify(pc.segs[idx])));
    }
    // nodes now: B ... A (n nodes), segs: n-1. Mirror back from A to B: reverse order, handles swapped
    var last = nodes[nodes.length - 1];   // A: its outgoing handle on the mirror side mirrors its incoming one
    if (last.ci) last.co = mirrorPt(last.ci, A, Bn);
    for (var j = n - 2; j >= 0; j--) {
      var src = pc.nodes[(fi + 1 + j) % n], segSrc = pc.segs[(fi + 1 + j) % n];
      var s2 = JSON.parse(JSON.stringify(segSrc)); s2.name = /'$/.test(s2.name) ? s2.name.slice(0, -1) : s2.name + '\'';
      segs.push(s2);
      if (j === 0) { // back at B: closes the loop; B's incoming handle on the mirror side mirrors its outgoing one
        if (nodes[0].co) nodes[0].ci = mirrorPt(nodes[0].co, A, Bn);
        break;
      }
      var m = mirrorPt(src, A, Bn);
      nodes.push({ x: m.x, y: m.y, ci: src.co ? mirrorPt(src.co, A, Bn) : null, co: src.ci ? mirrorPt(src.ci, A, Bn) : null });
    }
    nodes.forEach(function (nd) { if (!nd.ci) delete nd.ci; if (!nd.co) delete nd.co; });
    var out = JSON.parse(JSON.stringify(pc));
    out.nodes = nodes; out.segs = segs; out.fold = false; out.unfolded = true; out.foldLine = [A.x, A.y, Bn.x, Bn.y];
    return out;
  };

  /* ------------------------------------------------------------------ paths, allowances */
  var f2 = function (v) { return Math.round(v * 100) / 100; };
  MY.pathD = function (pc) {
    var n = pc.nodes.length, d = 'M' + f2(pc.nodes[0].x) + ' ' + f2(pc.nodes[0].y);
    for (var i = 0; i < n; i++) {
      var c = G.ctrl(pc, i);
      d += G.isCurve(pc, i) ? ' C' + [c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y].map(f2).join(' ') : ' L' + f2(c[3].x) + ' ' + f2(c[3].y);
    }
    return d + 'Z';
  };
  MY.segSa = function (seg, sa) { return seg.fold ? 0 : seg.sa != null ? seg.sa : sa; };
  MY.cutLine = function (pc, sa) {
    var pts = G.outline(pc, 0.5), dists = pts.map(function (p) { return MY.segSa(pc.segs[p.seg], sa); });
    return G.offset(pts, dists);
  };
  MY.polyD = function (pts) { return 'M' + pts.map(function (p) { return f2(p.x) + ' ' + f2(p.y); }).join('L') + 'Z'; };

  /* notches: where one edge ends and the next begins, plus 1 / 2 marks halfway round armholes and caps */
  MY.notches = function (pc, sa) {
    var out = [], n = pc.nodes.length;
    function tick(p, dir, k) { out.push({ p: p, d: dir, k: k || 1 }); }
    function outward(i, t) {
      var a = G.segPoint(pc, i, Math.max(0, t - 0.01)), b = G.segPoint(pc, i, Math.min(1, t + 0.01)), d = G.norm(G.sub(b, a));
      var ccw = G.area(G.outline(pc, 2)) > 0;
      return ccw ? P(d.y, -d.x) : P(-d.y, d.x);
    }
    for (var i = 0; i < n; i++) {
      var prev = pc.segs[(i - 1 + n) % n], cur = pc.segs[i];
      if (prev.name !== cur.name && !prev.fold && !cur.fold && !/^dart|mock/.test(prev.name + ' ' + cur.name)) tick(pc.nodes[i], outward(i, 0.02));
    }
    pc.segs.forEach(function (s, i) {
      var nm = s.name.replace(/'$/, ''), k = (nm === 'capF' || (nm === 'armhole' && /front/.test(pc.id))) ? 1 : (nm === 'capB' || (nm === 'armhole' && /back/.test(pc.id))) ? 2 : 0;
      if (!k) return;
      var runs = MY.edgeRuns(pc, s.name); if (!runs.length || runs[0][0] !== i) return;
      var run = runs[0], total = 0; run.forEach(function (j) { total += G.segLen(pc, j); });
      var target = total / 2, acc = 0;
      for (var q = 0; q < run.length; q++) {
        var L = G.segLen(pc, run[q]);
        if (acc + L >= target) { var t = (target - acc) / L; tick(G.segPoint(pc, run[q], t), outward(run[q], t), k); break; }
        acc += L;
      }
    });
    return out.map(function (o) { return { x: o.p.x, y: o.p.y, nx: o.d.x, ny: o.d.y, k: o.k, len: Math.max(sa, 0.6) }; });
  };

  /* placement marks on a piece (where a pocket goes, where to lay a guide): pc.marks = [{type: 'line', x1, y1, x2, y2, label} |
     {type: 'poly', pts: [[x, y]...], label} | {type: 'dot', x, y, label}]. -> [{pts, close, dot, label, at}] in piece centimetres */
  MY.markLines = function (pc) {
    return (pc.marks || []).map(function (m) {
      if (m.type === 'dot') return { dot: true, pts: [P(m.x, m.y)], label: m.label || '', at: P(m.x + 0.8, m.y + 0.4) };
      if (m.type === 'line') return { pts: [P(m.x1, m.y1), P(m.x2, m.y2)], label: m.label || '', at: P(m.x1, m.y1), run: true };
      var pts = m.pts.map(function (q) { return P(q[0], q[1]); }), b = G.bbox(pts);
      return { pts: pts, close: true, label: m.label || '', at: P(b.x0 + 0.8, b.y0 + 2.2) };
    });
  };
  function marksSvg(pc, ink, w) {
    return MY.markLines(pc).map(function (m) {
      if (m.dot) return '<circle cx="' + f2(m.pts[0].x) + '" cy="' + f2(m.pts[0].y) + '" r="' + f2(w * 3.4) + '" fill="' + ink + '"/>';
      var d = 'M' + m.pts.map(function (q) { return f2(q.x) + ' ' + f2(q.y); }).join('L') + (m.close ? 'Z' : ''), s = '<path d="' + d + '" fill="none" stroke="' + ink + '" stroke-width="' + f2(w * 1.5) + '" stroke-dasharray="' + f2(w * 3) + ' ' + f2(w * 3) + '"/>';
      if (!m.label) return s;
      if (m.run) { var a = m.pts[0], b = m.pts[1], ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, c = G.lerp(a, b, 0.5); return s + '<text x="' + f2(c.x) + '" y="' + f2(c.y) + '" transform="rotate(' + f2(ang) + ' ' + f2(c.x) + ' ' + f2(c.y) + ') translate(0 1)" font-size=".8" font-family="Georgia, serif" text-anchor="middle" fill="' + ink + '">' + esc(m.label) + '</text>'; }
      return s + '<text x="' + f2(m.at.x) + '" y="' + f2(m.at.y) + '" font-size="1.1" font-family="Georgia, serif" fill="' + ink + '">' + esc(m.label) + '</text>';
    }).join('');
  }

  /* ------------------------------------------------------------------ one piece as SVG */
  /* opts: {sa, fill (css paint), stroke, scale (px per cm, for text size), label (bool), seamLine, hl: {segIndex: colour}, mirrorText} */
  MY.pieceSvg = function (pc, o) {
    o = o || {};
    var sa = o.sa == null ? 1.5 : o.sa, ink = o.stroke || 'currentColor', w = o.lw || 0.12;
    var cut = MY.cutLine(pc, sa), s = '';
    s += '<path d="' + MY.polyD(cut) + '" fill="' + (o.fill || 'none') + '" stroke="' + ink + '" stroke-width="' + w * 1.6 + '"/>';
    if (o.seamLine !== false) s += '<path d="' + MY.pathD(pc) + '" fill="none" stroke="' + ink + '" stroke-width="' + w + '" stroke-dasharray="' + w * 6 + ' ' + w * 4 + '" opacity=".75"/>';
    // fold edge
    pc.segs.forEach(function (sg, i) {
      if (!sg.fold) return;
      var a = pc.nodes[i], b = pc.nodes[(i + 1) % pc.nodes.length];
      s += '<line x1="' + f2(a.x) + '" y1="' + f2(a.y) + '" x2="' + f2(b.x) + '" y2="' + f2(b.y) + '" stroke="' + (o.foldColor || ink) + '" stroke-width="' + w * 2.2 + '" stroke-dasharray="' + w * 14 + ' ' + w * 4 + ' ' + w * 2 + ' ' + w * 4 + '"/>';
      var mid = G.lerp(a, b, 0.5), d = G.norm(G.sub(b, a)), nrm = P(d.y, -d.x), c = G.inside(G.outline(pc, 2), mid.x + nrm.x, mid.y + nrm.y) ? nrm : P(-nrm.x, -nrm.y);
      var L = G.dist(a, b), q1 = G.add(G.lerp(a, b, 0.3), G.mul(c, 2)), q2 = G.add(G.lerp(a, b, 0.7), G.mul(c, 2));
      if (L > 12) s += '<path d="M' + f2(q1.x) + ' ' + f2(q1.y) + ' L' + f2(q1.x - c.x * 1.6) + ' ' + f2(q1.y - c.y * 1.6) + ' M' + f2(q2.x) + ' ' + f2(q2.y) + ' L' + f2(q2.x - c.x * 1.6) + ' ' + f2(q2.y - c.y * 1.6) +
        ' M' + f2(q1.x) + ' ' + f2(q1.y) + ' L' + f2(q2.x) + ' ' + f2(q2.y) + '" stroke="' + ink + '" stroke-width="' + w + '" fill="none" marker-end="url(#myArrow)"/>';
    });
    if (o.hl) Object.keys(o.hl).forEach(function (i) {
      var seg = { nodes: [pc.nodes[i], pc.nodes[(+i + 1) % pc.nodes.length]], segs: [{}] };
      var c = G.ctrl(pc, +i);
      s += '<path d="M' + f2(c[0].x) + ' ' + f2(c[0].y) + (G.isCurve(pc, +i) ? ' C' + [c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y].map(f2).join(' ') : ' L' + f2(c[3].x) + ' ' + f2(c[3].y)) +
        '" fill="none" stroke="' + o.hl[i] + '" stroke-width="' + w * 5 + '" stroke-linecap="round"/>';
      void seg;
    });
    // notches
    if (o.notches !== false) MY.notches(pc, sa).forEach(function (nt) {
      for (var k = 0; k < nt.k; k++) {
        var off = (k - (nt.k - 1) / 2) * 0.5, tx = -nt.ny * off, ty = nt.nx * off;
        s += '<line x1="' + f2(nt.x + tx) + '" y1="' + f2(nt.y + ty) + '" x2="' + f2(nt.x + tx + nt.nx * (nt.len + 0.4)) + '" y2="' + f2(nt.y + ty + nt.ny * (nt.len + 0.4)) + '" stroke="' + ink + '" stroke-width="' + w * 1.4 + '"/>';
      }
    });
    // grain arrow
    if (pc.grain && o.grain !== false) {
      var g = pc.grain;
      s += '<line x1="' + f2(g[0]) + '" y1="' + f2(g[1]) + '" x2="' + f2(g[2]) + '" y2="' + f2(g[3]) + '" stroke="' + ink + '" stroke-width="' + w * 1.3 + '" marker-start="url(#myArrow)" marker-end="url(#myArrow)"/>';
    }
    if (pc.marks && o.marks !== false) s += marksSvg(pc, ink, w);
    if (o.label !== false && !pc.plain) {
      var b = G.bbox(G.outline(pc, 2)), cx = (b.x0 + b.x1) / 2, cy = b.y0 + b.h * 0.42, fs = MY.clamp(Math.min(b.w, b.h) / 9, 1.1, 2.6);
      if (pc.grain) { cx = (pc.grain[0] + pc.grain[2]) / 2 + fs * 0.6; cy = (pc.grain[1] + pc.grain[3]) / 2; }
      var anchor = pc.grain ? 'start' : 'middle';
      s += '<text x="' + f2(cx) + '" y="' + f2(cy - fs * 0.7) + '" font-size="' + f2(fs) + '" font-family="Georgia, serif" font-weight="700" fill="' + ink + '" text-anchor="' + anchor + '">' + esc(pc.name) + '</text>';
      s += '<text x="' + f2(cx) + '" y="' + f2(cy + fs * 0.6) + '" font-size="' + f2(fs * 0.62) + '" font-family="Georgia, serif" fill="' + ink + '" text-anchor="' + anchor + '">' + esc(MY.cutText(pc)) + '</text>';
      if (o.sub) s += '<text x="' + f2(cx) + '" y="' + f2(cy + fs * 1.5) + '" font-size="' + f2(fs * 0.5) + '" font-family="Georgia, serif" fill="' + ink + '" text-anchor="' + anchor + '" opacity=".8">' + esc(o.sub) + '</text>';
    }
    return s;
  };
  MY.svgDefs = function (color) {
    return '<defs><marker id="myArrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">' +
      '<path d="M0 0 L10 5 L0 10z" fill="' + (color || 'currentColor') + '"/></marker></defs>';
  };

  /* ------------------------------------------------------------------ packing (a skyline: pieces drop into the lowest gap) */
  function rotPts(pts, ang) { return pts.map(function (p) { return G.rot(p, ang); }); }
  function grainAngle(pc) {
    if (!pc.grain) return 0;
    var g = pc.grain; return Math.PI / 2 - Math.atan2(g[3] - g[1], g[2] - g[0]);
  }
  /* Each piece as the cloth sees it: for every half centimetre across, where the piece starts and ends. Pieces then nest
     into each other's curves (a sleeve cap into an armhole) instead of into boxes. GAP is the room left for the shears. */
  var STEP = 0.5, GAP = 0.6;
  function profile(poly, w) {
    var n = Math.ceil((w + GAP) / STEP), top = new Float32Array(n).fill(1e9), bot = new Float32Array(n).fill(-1e9);
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length], x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x);
      for (var k = Math.max(0, Math.floor((x0 - GAP) / STEP)); k < n && k * STEP <= x1 + GAP; k++) {   // widened by the gap, so sloping edges keep their distance too
        var l = Math.max(x0, k * STEP - GAP), r = Math.min(x1, (k + 1) * STEP + GAP); if (l > r) continue;
        [l, r].forEach(function (x) { var y = Math.abs(q.x - p.x) < 1e-9 ? null : p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x); (y == null ? [p.y, q.y] : [y]).forEach(function (v) { if (v < top[k]) top[k] = v; if (v > bot[k]) bot[k] = v; }); });
      }
    }
    for (var j = 0; j < n; j++) if (top[j] > 1e8) { top[j] = 0; bot[j] = 0; }
    return { n: n, top: top, bot: bot };
  }
  /* the ways a piece may lie: as drafted; head to foot when the cloth has no direction. On the fold it stays on the fold, turned over. */
  function waysOf(it, turnable, double) {
    var ways = [{ poly: it.poly, up: true }], flipY = function (p) { return P(p.x, it.h - p.y); }, flipX = function (p) { return P(it.w - p.x, p.y); };
    if (it.mirror) ways[0].poly = it.poly.map(flipX).reverse();
    if (turnable) ways.push({ poly: ways[0].poly.map(it.fold ? flipY : function (p) { return flipY(flipX(p)); }), up: false });
    if (double && !it.fold) ways.slice().forEach(function (w) { ways.push({ poly: w.poly.map(flipX), up: w.up }); });   // cut through both layers: the pair is the same either way round
    ways.forEach(function (w) { w.pf = profile(w.poly, it.w); });
    return ways;
  }
  function nest(items, width, repeat) {
    var bins = Math.floor(width / STEP + 1e-6), sky = new Float32Array(bins), out = [], len = 0;
    items.forEach(function (it) {
      var best = null;
      it.ways.forEach(function (w) {
        var own = Math.ceil(it.w / STEP - 1e-6), n; if (own > bins) return;
        for (var x = 0; x <= bins - own; x++) {
          if (it.fold && x) break;
          n = Math.min(w.pf.n, bins - x);   // the shears' room counts against a neighbour, not against the selvedge
          var y = 0; for (var k = 0; k < n; k++) { var v = sky[x + k] - w.pf.top[k]; if (v > y) y = v; }
          if (repeat && it.match) y = Math.ceil((y - it.y0) / repeat - 1e-6) * repeat + it.y0;   // the same draft height lands on the same row of the print
          if (y < 0) y += repeat;
          if (!best || y + it.h < best.y + it.h - 1e-6) best = { x: x, y: y, w: w, n: n };
        }
      });
      if (!best) { var m = 0; for (var q = 0; q < bins; q++) m = Math.max(m, sky[q]); best = { x: 0, y: m, w: it.ways[0], n: bins, over: true }; }
      for (var k2 = 0; k2 < best.n && best.x + k2 < bins; k2++) sky[best.x + k2] = Math.max(sky[best.x + k2], best.y + best.w.pf.bot[k2] + GAP);
      out.push({ item: Object.assign({}, it, { poly: best.w.poly, up: best.w.up, ways: null }), x: best.x * STEP, y: best.y, over: !!best.over });
      len = Math.max(len, best.y + it.h);
    });
    return { placed: out, length: len };
  }
  /* paper, not cloth: whole boxes, side by side. items: [{poly, w, h, fold: bool, id, label, mirror}] -> placements with x, y. width in cm. */
  function skyline(items, width, step) {
    step = step || 0.5;
    var bins = Math.ceil(width / step), sky = new Float32Array(bins), out = [];
    items.forEach(function (it) {
      var wb = Math.ceil((it.w + 0.6) / step), best = null;
      var options = it.fold ? [0] : null;
      for (var x = 0; x <= bins - wb; x++) {
        if (options && x !== 0) break;
        var y = 0; for (var k = x; k < x + wb; k++) if (sky[k] > y) y = sky[k];
        if (!best || y < best.y - 1e-6) best = { x: x, y: y };
      }
      if (!best) best = { x: 0, y: Math.max.apply(null, sky), over: true };
      for (var k2 = best.x; k2 < best.x + wb && k2 < bins; k2++) sky[k2] = best.y + it.h + 0.6;
      out.push({ item: it, x: best.x * step, y: best.y, over: best.over || it.w > width });
    });
    var len = 0; out.forEach(function (o) { len = Math.max(len, o.y + o.item.h); });
    return { placed: out, length: len };
  }
  function prepare(pc, sa, allowFlip) {
    var ang = grainAngle(pc), poly = rotPts(MY.cutLine(pc, sa), ang), b = G.bbox(poly);
    var foldAtLeft = true;
    if (pc.fold) {  // the fold must touch x = 0 (the folded edge of the cloth)
      var fx = null;
      pc.segs.forEach(function (s, i) { if (s.fold) fx = G.rot(pc.nodes[i], ang).x; });
      if (fx != null && Math.abs(fx - b.x1) < Math.abs(fx - b.x0)) { poly = poly.map(function (p) { return P(-p.x, p.y); }); b = G.bbox(poly); foldAtLeft = false; }
    }
    poly = poly.map(function (p) { return P(p.x - b.x0, p.y - b.y0); });
    return { poly: poly, w: b.w, h: b.h, y0: b.y0, fold: !!pc.fold, id: pc.id, label: pc.name, ang: ang, flipped: !foldAtLeft, pc: pc };
  }
  /* The cutting layout. mode: 'folded' (selvedges together, lengthwise fold), 'open' (single layer) or 'auto'.
     nap: a pile or a one-way print, so no piece is turned head to foot. o.repeat: height of the print's repeat in cm;
     o.edge: selvedge left unused on each side; o.what: 'cloth' (default), 'lining' or 'fuse'. */
  MY.layout = function (dr, width, mode, sa, nap, o) {
    width = width || 150; o = o || {};
    var what = o.what || 'cloth', edge = o.edge == null ? 1.5 : o.edge, repeat = +o.repeat || 0, usable = width - edge * 2;
    function build(md) {
      var items = [], W = md === 'folded' ? usable / 2 : usable;
      dr.pieces.forEach(function (pc) {
        var n = MY.pieceUse(pc)[what], it, k; if (!n) return;
        var half = n % 1; n = Math.ceil(n);
        if (md === 'folded') {
          it = prepare(pc, sa);
          var copies = pc.fold ? n : Math.ceil(n / 2);
          for (k = 0; k < copies; k++) items.push(Object.assign({}, it, { note: pc.fold ? 'on the fold' : pc.pair ? 'both layers = a pair' : n === 1 ? 'one layer only' : 'both layers' }));
        } else {
          it = prepare(MY.unfold(pc), sa);
          for (k = 0; k < n; k++) items.push(Object.assign({}, it, { fold: false, mirror: pc.pair && k % 2 === 1, note: pc.pair && k % 2 === 1 ? 'turned over (mirror)' : '' }));
        }
        if (half) items.slice(-1)[0].note = 'half its width';
      });
      items.forEach(function (it) { it.match = it.pc.in3d !== false; it.ways = waysOf(it, !nap && !(repeat && it.match), md === 'folded'); it.area = Math.abs(G.area(it.poly)); });
      var orders = [function (a, b) { return b.area - a.area; }, function (a, b) { return b.h - a.h || b.w - a.w; }, function (a, b) { return b.w - a.w || b.h - a.h; }, function (a, b) { return b.w * b.h - a.w * a.h; }], best = null;
      orders.forEach(function (f, i) {
        [true, false].forEach(function (foldFirst) {
          if (!foldFirst && md !== 'folded') return;
          var r = nest(items.slice().sort(function (a, b) { return (foldFirst ? b.fold - a.fold : 0) || f(a, b); }), W, repeat);
          if (!best || r.length < best.length - 0.01) best = r;
        });
      });
      return { mode: md, width: W, fabricWidth: width, edge: edge, repeat: repeat, oneWay: !!nap, placed: best.placed, length: best.length, fits: best.placed.every(function (p) { return !p.over; }) };
    }
    if (mode === 'folded' || mode === 'open') return build(mode);
    var a = build('folded'), b = build('open');
    if (!a.fits) return b;
    return !b.fits || a.length <= b.length * 1.08 ? a : b;
  };
  /* what to buy: cloth that loses 5 % in the wash has to start at length / 0.95, and both cut ends need straightening */
  MY.buyLength = function (lay, fabric, shrink) {
    if (shrink == null) shrink = fabric ? fabric.shrink[1] : 3;
    var cm = (lay.length + 10) / (1 - shrink / 100);
    return { cm: cm, shrink: shrink, metres: Math.ceil(cm / 10 - 1e-6) / 10 };
  };
  MY.layoutSvg = function (lay, cloth, o) {
    o = o || {};
    var W = lay.width, H = Math.max(lay.length, 20), pad = 2;
    var s = '<svg class="my-lay" viewBox="' + (-pad) + ' ' + (-pad) + ' ' + (W + pad * 2) + ' ' + (H + pad * 2) + '" xmlns="http://www.w3.org/2000/svg">' + MY.svgDefs();
    var pid = 'lp' + Math.random().toString(36).slice(2, 7);
    s += '<defs><pattern id="' + pid + '" patternUnits="userSpaceOnUse" width="' + (MY.TILE_CM[cloth && cloth.weave] || 4) + '" height="' + (MY.TILE_CM[cloth && cloth.weave] || 4) + '">' +
      '<image href="' + MY.swatchUrl(cloth, 64) + '" width="' + (MY.TILE_CM[cloth && cloth.weave] || 4) + '" height="' + (MY.TILE_CM[cloth && cloth.weave] || 4) + '"/></pattern></defs>';
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#' + pid + ')" opacity=".55"/>';
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="currentColor" stroke-width=".25"/>';
    if (lay.mode === 'folded') s += '<line x1="0" y1="0" x2="0" y2="' + H + '" stroke="var(--c-oxblood)" stroke-width=".7" stroke-dasharray="3 1 .6 1"/>';
    lay.placed.forEach(function (pl) {
      var it = pl.item, poly = it.poly.map(function (p) { return P(p.x + pl.x, p.y + pl.y); });
      s += '<path d="' + MY.polyD(poly) + '" fill="var(--c-surface)" fill-opacity=".86" stroke="' + (pl.over ? 'var(--c-bad)' : 'var(--c-brand)') + '" stroke-width=".35"/>';
      var fs = MY.clamp(Math.min(it.w, it.h) / 7, 1.6, 3.2);
      // a long name on a narrow piece reads down the piece, below the grain arrow, instead of running over its neighbours
      var cx = pl.x + it.w / 2, cy = pl.y + it.h / 2, side = it.label.length * fs * 0.62 > it.w - 0.8 && it.h > it.w;
      if (side) { var top = Math.min(9, it.h / 3) + 1; fs = Math.min(fs, (it.h - top - 1) / (it.label.length * 0.62), it.w / 2.2); cy = pl.y + top + (it.h - top) / 2; }
      var turn = side ? ' transform="rotate(90 ' + f2(cx) + ' ' + f2(cy) + ')"' : '';
      var room = side ? it.h - top - 1 : it.w - 0.8, note = it.note || '';
      if (note.length * 0.52 * fs * 0.62 > room) note = it.mirror ? 'mirror' : note;   // the short word where the long one won't fit
      var noteFs = note ? Math.min(Math.max(fs * 0.62, 1.1), room / (note.length * 0.52)) : 0;
      s += '<text x="' + f2(cx) + '" y="' + f2(cy) + '"' + turn + ' font-size="' + f2(fs) + '" font-family="Georgia, serif" font-weight="700" text-anchor="middle" fill="currentColor">' + esc(it.label) + '</text>';
      if (note) s += '<text x="' + f2(cx) + '" y="' + f2(cy + fs * 1.1) + '"' + turn + ' font-size="' + f2(noteFs) + '" text-anchor="middle" fill="currentColor" opacity=".75">' + esc(note) + '</text>';
      var ya = pl.y + 2, yb2 = pl.y + Math.min(9, it.h / 3); if (it.up === false) { var yt = ya; ya = yb2; yb2 = yt; }   // the arrow points to the hem
      s += '<line x1="' + f2(pl.x + it.w / 2) + '" y1="' + f2(ya) + '" x2="' + f2(pl.x + it.w / 2) + '" y2="' + f2(yb2) + '" stroke="currentColor" stroke-width=".25" marker-end="url(#myArrow)"/>';
    });
    for (var y = 10; y < H; y += 10) s += '<line x1="' + (W - 1.5) + '" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="currentColor" stroke-width=".18"/>' + (y % 50 === 0 ? '<text x="' + (W - 2) + '" y="' + (y + 1) + '" font-size="2.4" text-anchor="end" fill="currentColor">' + y + '</text>' : '');
    s += '<text x="' + (W / 2) + '" y="' + (-0.4) + '" font-size="2.2" text-anchor="middle" fill="currentColor">' + (lay.mode === 'folded' ? 'fold  ←  ' + MY.round(W, 1) + ' cm  →  selvedges' : 'between the selvedges, ' + MY.round(W, 1) + ' cm') + '</text>';
    return s + '</svg>';
  };

  /* ------------------------------------------------------------------ thumbnails */
  MY.patternThumb = function (dr, cloth, o) {
    o = o || {};
    var items = dr.pieces.filter(function (pc) { return o.all || pc.in3d !== false || dr.pieces.length < 3; }).map(function (pc) {
      var poly = G.outline(pc, 2), b = G.bbox(poly); return { pc: pc, b: b };
    });
    var x = 0, gap = 4, maxH = 0;
    items.forEach(function (it) { it.x = x - it.b.x0; x += it.b.w + gap; maxH = Math.max(maxH, it.b.h); });
    var W = Math.max(x - gap, 10), H = Math.max(maxH, 10), pid = 'tp' + Math.random().toString(36).slice(2, 7), tile = MY.TILE_CM[cloth && cloth.weave] || 4;
    var s = '<svg class="my-thumb" viewBox="-3 -3 ' + (W + 6) + ' ' + (H + 6) + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><pattern id="' + pid + '" patternUnits="userSpaceOnUse" width="' + tile + '" height="' + tile + '"><image href="' + MY.swatchUrl(cloth, 64) + '" width="' + tile + '" height="' + tile + '"/></pattern></defs>';
    items.forEach(function (it) {
      s += '<g transform="translate(' + f2(it.x) + ' ' + f2(-it.b.y0 + (H - it.b.h) * (o.align === 'top' ? 0 : 0.5)) + ')">' +
        '<path d="' + MY.pathD(it.pc) + '" fill="url(#' + pid + ')" stroke="' + (o.stroke || 'rgba(0,0,0,.45)') + '" stroke-width="' + (W / 260) + '"/></g>';
    });
    return s + '</svg>';
  };

  /* ------------------------------------------------------------------ print-at-home: true-scale tiles */
  var PAPER = { a4: { w: 21, h: 29.7, name: 'A4' }, letter: { w: 21.59, h: 27.94, name: 'US Letter' } };
  MY.PAPER = PAPER;
  function sheetArrange(dr, sa, maxW) {
    var items = dr.pieces.map(function (pc) { return prepare(pc, sa); });
    items.sort(function (a, b) { return b.h - a.h; });
    var width = Math.max(maxW, Math.max.apply(null, items.map(function (i) { return i.w; })) + 1);
    var r = skyline(items, width, 0.5);
    return { placed: r.placed, w: width, h: r.length };
  }
  function arrangedSvgBody(dr, project, arr, sa, ink) {
    var s = '';
    arr.placed.forEach(function (pl) {
      var it = pl.item, pc = it.pc;
      var tr = 'translate(' + f2(pl.x) + ' ' + f2(pl.y) + ')';
      // undo the packing transform: rotate by ang, maybe flip, then shift to the bbox origin
      var poly = rotPts(MY.cutLine(pc, sa), it.ang); if (it.flipped) poly = poly.map(function (p) { return P(-p.x, p.y); });
      var b = G.bbox(poly);
      var inner = 'translate(' + f2(-b.x0) + ' ' + f2(-b.y0) + ')' + (it.flipped ? ' scale(-1 1)' : '') + ' rotate(' + f2(it.ang * 180 / Math.PI) + ')';
      s += '<g transform="' + tr + ' ' + inner + '">' + MY.pieceSvg(pc, { sa: sa, stroke: ink || '#000', lw: 0.06, label: !it.flipped, sub: project ? project.code + ' · ' + (project.size === 'custom' ? 'your measurements' : 'size ' + project.size) : '' }) + '</g>';
      if (it.flipped) s += '<text x="' + f2(pl.x + it.w / 2) + '" y="' + f2(pl.y + it.h / 2) + '" font-size="1.8" font-family="Georgia, serif" font-weight="700" text-anchor="middle" fill="' + (ink || '#000') + '">' + esc(pc.name) + '</text>' +
        '<text x="' + f2(pl.x + it.w / 2) + '" y="' + f2(pl.y + it.h / 2 + 2) + '" font-size="1.1" font-family="Georgia, serif" text-anchor="middle" fill="' + (ink || '#000') + '">' + esc(MY.cutText(pc)) + '</text>';
    });
    return s;
  }
  /* the two squares every sheet carries: 5 cm and 2 inches (5.08 cm), side by side */
  function testSquares() {
    return '<rect x="0" y="0" width="5" height="5" fill="none" stroke="#000" stroke-width=".04"/><text x="2.5" y="2.7" font-size=".7" text-anchor="middle">5 × 5 cm</text>' +
      '<rect x="7" y="0" width="5.08" height="5.08" fill="none" stroke="#000" stroke-width=".04"/><text x="9.54" y="2.74" font-size=".7" text-anchor="middle">2 × 2 in</text>';
  }
  MY.patternSvgFile = function (dr, project, sa) {
    var arr = sheetArrange(dr, sa, 110);
    var W = f2(Math.max(arr.w, 14) + 4), H = f2(arr.h + 11);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + W + 'cm" height="' + H + 'cm" viewBox="-2 -9 ' + W + ' ' + H + '">' +
      '<title>' + esc((project && project.code) || 'Pattern') + ' · Make Your Own Clothes</title>' + MY.svgDefs('#000') +
      '<g transform="translate(0 -7)">' + testSquares() + '</g>' +
      arrangedSvgBody(dr, project, arr, sa, '#000') + '</svg>';
  };
  /* Which tiles carry part of a piece (by each placed piece's box): blank ones are left out of the print. */
  function tileGrid(arr, tw, th) {
    var cols = Math.ceil((arr.w + 1) / tw), rows = Math.ceil((arr.h + 1) / th), used = {}, n = 0;
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var x0 = c * tw, y0 = r * th, x1 = x0 + tw, y1 = y0 + th;
      var hit = arr.placed.some(function (pl) { return pl.x < x1 && pl.x + pl.item.w > x0 && pl.y < y1 && pl.y + pl.item.h > y0; });
      if (hit) { used[r + ':' + c] = true; n++; }
    }
    return { cols: cols, rows: rows, used: used, printed: n, skipped: cols * rows - n, on: function (r, c) { return !!used[r + ':' + c]; } };
  }
  /* Half-diamonds on every join between two printed pages (each page shows half; they meet when the pages butt up),
     and a small cross at the corners where printed pages meet. Drawn once in pattern space: each page's viewBox clips it. */
  function matchMarks(g, tw, th) {
    var s = '', d = 0.7, L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (var r = 0; r < g.rows; r++) for (var c = 0; c < g.cols; c++) {
      if (!g.on(r, c)) continue;
      var x0 = c * tw, y0 = r * th;
      [0.25, 0.75].forEach(function (f) {
        if (c + 1 < g.cols && g.on(r, c + 1)) { var x = x0 + tw, y = y0 + th * f; s += '<path d="M' + f2(x) + ' ' + f2(y - d) + ' L' + f2(x + d) + ' ' + f2(y) + ' L' + f2(x) + ' ' + f2(y + d) + ' L' + f2(x - d) + ' ' + f2(y) + ' Z" fill="#555"/>'; }
        if (r + 1 < g.rows && g.on(r + 1, c)) { var xx = x0 + tw * f, yy = y0 + th; s += '<path d="M' + f2(xx - d) + ' ' + f2(yy) + ' L' + f2(xx) + ' ' + f2(yy - d) + ' L' + f2(xx + d) + ' ' + f2(yy) + ' L' + f2(xx) + ' ' + f2(yy + d) + ' Z" fill="#555"/>'; }
      });
      if (c + 1 < g.cols && g.on(r, c + 1)) s += '<text x="' + f2(x0 + tw - 1.1) + '" y="' + f2(y0 + th * 0.25 + 0.25) + '" font-size=".55" fill="#555" text-anchor="end">' + L[r % 26] + (c + 1) + '|' + L[r % 26] + (c + 2) + '</text>';
      if (r + 1 < g.rows && g.on(r + 1, c)) s += '<text x="' + f2(x0 + tw * 0.25 + 1.1) + '" y="' + f2(y0 + th - 1) + '" font-size=".55" fill="#555">' + L[r % 26] + (c + 1) + '|' + L[(r + 1) % 26] + (c + 1) + '</text>';
      if (c + 1 < g.cols && r + 1 < g.rows && g.on(r, c + 1) && g.on(r + 1, c) && g.on(r + 1, c + 1)) {
        var cx = x0 + tw, cy = y0 + th; s += '<path d="M' + f2(cx - 0.8) + ' ' + f2(cy) + ' H' + f2(cx + 0.8) + ' M' + f2(cx) + ' ' + f2(cy - 0.8) + ' V' + f2(cy + 0.8) + '" stroke="#555" stroke-width=".04"/>';
      }
    }
    return s;
  }
  MY.printPattern = function (dr, project, sa, paperKey, opts) {
    opts = opts || {};
    var paper = PAPER[paperKey] || PAPER.a4, margin = 1, tw = paper.w - margin * 2, th = paper.h - margin * 2;
    var arr = sheetArrange(dr, sa, 3 * tw - 1), g = tileGrid(arr, tw, th), cols = g.cols, rows = g.rows;
    var body = arrangedSvgBody(dr, project, arr, sa, '#000') + matchMarks(g, tw, th);
    var host = document.getElementById('my-print'); if (host) host.remove();
    host = document.createElement('div'); host.id = 'my-print';
    var style = '<style>@page { size: ' + (paperKey === 'letter' ? 'letter' : 'A4') + ' portrait; margin: ' + margin + 'cm; }</style>';
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var html = style + '<div class="pg intro" style="width:' + tw + 'cm;height:' + th + 'cm">' +
      '<h1>' + esc((project && project.code) || 'Your pattern') + '</h1><p><b>' + esc(dr.pat.name) + '</b> · ' + (dr.pat.how ? esc(dr.pat.how) : esc(project && project.size === 'custom' ? 'made to your measurements' : 'size ' + (project && project.size)) + ' · seam allowance ' + MY.len(sa) + ' included (cut on the solid line, sew on the dashed line).') + '</p>' +
      '<p>Print at <b>100% / actual size</b> (turn off "fit to page"). Check with a ruler: the squares must measure exactly 5 cm and 2 inches. Trim each page along its dotted border and tape them together by their labels: rows A, B, C… from the top, columns 1, 2, 3… from the left. Each half-diamond on an edge meets its other half on the next page: line them up and the pattern lines run straight across.</p>' +
      '<svg width="12.2cm" height="5.2cm" viewBox="-.06 -.06 12.2 5.2">' + testSquares() + '</svg>' +
      '<p style="margin-top:10pt"><b>' + g.printed + (g.printed === 1 ? ' pattern page' : ' pattern pages') + '</b> (' + rows + ' rows × ' + cols + ' columns' + (g.skipped ? '; the ' + g.skipped + ' grey ' + (g.skipped === 1 ? 'one is' : 'ones are') + ' blank and not printed: leave a gap there' : '') + '):</p>' +
      '<svg width="' + Math.min(tw, cols * 3) + 'cm" viewBox="0 0 ' + cols * 10 + ' ' + rows * 14 + '">' + (function () {
        var m = ''; for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) { var on = g.on(r, c);
          m += '<rect x="' + c * 10 + '" y="' + r * 14 + '" width="10" height="14" fill="' + (on ? 'none' : '#ddd') + '" stroke="' + (on ? '#000' : '#aaa') + '" stroke-width=".3"' + (on ? '' : ' stroke-dasharray="1 1"') + '/><text x="' + (c * 10 + 5) + '" y="' + (r * 14 + 8) + '" font-size="4" text-anchor="middle" fill="' + (on ? '#000' : '#999') + '">' + (on ? letters[r % 26] + (c + 1) : '–') + '</text>'; }
        return m;
      })() + '</svg>' +
      '<p style="margin-top:10pt">Pieces: ' + dr.pieces.map(function (pc) { return esc(pc.name) + ' (' + esc(MY.cutText(pc).toLowerCase()) + ')'; }).join(', ') + '.</p></div>';
    if (!opts.testOnly) for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      if (!g.on(r, c)) continue;
      var x0 = c * tw, y0 = r * th, lab = letters[r % 26] + (c + 1);
      html += '<div class="pg" style="width:' + tw + 'cm;height:' + th + 'cm"><svg xmlns="http://www.w3.org/2000/svg" width="' + tw + 'cm" height="' + th + 'cm" viewBox="' + x0 + ' ' + y0 + ' ' + tw + ' ' + th + '">' + MY.svgDefs('#000') +
        body + '<rect x="' + (x0 + 0.05) + '" y="' + (y0 + 0.05) + '" width="' + (tw - 0.1) + '" height="' + (th - 0.1) + '" fill="none" stroke="#999" stroke-width=".03" stroke-dasharray=".4 .3"/>' +
        '<text x="' + (x0 + 0.5) + '" y="' + (y0 + 1.1) + '" font-size=".8" fill="#777" font-family="Georgia, serif">' + lab + '</text>' +
        (c < cols - 1 && g.on(r, c + 1) ? '<text x="' + (x0 + tw - 0.4) + '" y="' + (y0 + th / 2) + '" font-size=".6" fill="#777" text-anchor="end">' + letters[r % 26] + (c + 2) + ' →</text>' : '') +
        (r < rows - 1 && g.on(r + 1, c) ? '<text x="' + (x0 + tw / 2) + '" y="' + (y0 + th - 0.4) + '" font-size=".6" fill="#777" text-anchor="middle">↓ ' + letters[(r + 1) % 26] + (c + 1) + '</text>' : '') +
        '</svg></div>';
    }
    host.innerHTML = html;
    document.body.appendChild(host);
    document.documentElement.classList.add('my-printing');
    var done = function () { document.documentElement.classList.remove('my-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { try { window.print(); } catch (e) { done(); } }, 60);
    setTimeout(done, 120000);
    return { pages: opts.testOnly ? 1 : g.printed + 1, rows: rows, cols: cols, skipped: g.skipped };
  };
  /* a plain printed page (marks, a shopping list): engine-made markup only, black on white in both themes */
  MY.printSheet = function (html) {
    var host = document.getElementById('my-print'); if (host) host.remove();
    host = document.createElement('div'); host.id = 'my-print'; host.className = 'pr-sheet';
    host.innerHTML = '<style>@page { size: ' + (MY.units() === 'in' ? 'letter' : 'A4') + ' portrait; margin: 1.6cm; }</style>' + html;
    document.body.appendChild(host);
    document.documentElement.classList.add('my-printing');
    var done = function () { document.documentElement.classList.remove('my-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { try { window.print(); } catch (e) { done(); } }, 60);
    setTimeout(done, 120000);
  };
  MY.printInfo = function (dr, sa, paperKey) {
    var paper = PAPER[paperKey] || PAPER.a4, tw = paper.w - 2, th = paper.h - 2, arr = sheetArrange(dr, sa, 3 * tw - 1);
    var g = tileGrid(arr, tw, th);
    return { pages: g.printed + 1, rows: g.rows, cols: g.cols, skipped: g.skipped, w: arr.w, h: arr.h };
  };

  /* ------------------------------------------------------------------ copy-shop sheets (A0, A1, 36 inch roll)
     MY.copyShop(dr, project, sa, key) -> {sheet, title, pages: [{h, lines: [[style, close, x, y, x, y...]], texts: [[x, y, size, angle, text]]}], split}
     in centimetres; server_code/CopyShop.py turns it into a PDF in true size. Pieces are packed whole onto a page and
     turned a quarter when that is what fits; only a piece bigger than the sheet is split over pages (split = true). */
  MY.SHEETS = { a0: { w: 84.1, h: 118.9, name: 'A0' }, a1: { w: 59.4, h: 84.1, name: 'A1' }, roll36: { w: 91.44, h: 0, name: '36 inch roll' } };
  var EDGE = 1.5, HEAD = 7.5;
  function packPages(items, W, H) {
    var step = 0.5, bins = Math.floor(W / step), pages = [], out = [];
    function spot(sky, w, h, top) {
      var wb = Math.ceil((w + 0.8) / step), best = null;
      if (w > W) return null;
      wb = Math.min(wb, bins);
      for (var x = 0; x <= bins - wb; x++) { var y = top; for (var k = x; k < x + wb; k++) if (sky[k] > y) y = sky[k]; if (y + h <= H && (!best || y < best.y - 1e-6)) best = { x: x, y: y, wb: wb }; }
      return best;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i], got = null, p = 0;
      for (; p <= pages.length && !got; p++) {
        if (p === pages.length) { if (pages.length > 20) return null; pages.push(new Float32Array(bins).fill(p ? 1.5 : HEAD)); }
        var up = spot(pages[p], it.w, it.h, 0), side = !up || !isFinite(H) && up.y + it.h > 60 ? spot(pages[p], it.h, it.w, 0) : null;
        got = up && (!side || up.y + it.h <= side.y + it.w) ? { s: up, turn: false } : side ? { s: side, turn: true } : null;
        if (!got && p === pages.length - 1 && pages[p].every(function (v) { return v === (p ? 1.5 : HEAD); })) return null;   // bigger than an empty sheet
        if (got) { var hh = got.turn ? it.w : it.h; for (var k2 = got.s.x; k2 < got.s.x + got.s.wb; k2++) pages[p][k2] = got.s.y + hh + 0.8; out.push({ item: it, page: p, x: got.s.x * step, y: got.s.y, turn: got.turn }); }
      }
    }
    return { placed: out, n: pages.length, sky: pages };
  }
  MY.copyShop = function (dr, project, sa, key) {
    var sh = MY.SHEETS[key] || MY.SHEETS.a0, W = sh.w - 2 * EDGE, H = sh.h ? sh.h - 2 * EDGE : Infinity;
    var items = dr.pieces.map(function (pc) {   // on paper a bias strip lies straight: its grain arrow says how it goes on the cloth
      var it = prepare(pc, sa), flat = G.bbox(MY.cutLine(pc, sa));
      return it.w * it.h > flat.w * flat.h * 1.6 ? Object.assign(prepare(Object.assign({}, pc, { grain: null }), sa), { pc: pc }) : it;
    }).sort(function (a, b) { return b.h * b.w - a.h * a.w; });
    // a strip longer than the paper (bias binding, a belt) is not drawn: its size is written on the first sheet instead
    var strips = items.filter(function (i) { return Math.min(i.w, i.h) < 16 && Math.max(i.w, i.h) > Math.max(W, isFinite(H) ? H - HEAD : 400); });
    items = items.filter(function (i) { return strips.indexOf(i) < 0; });
    var r = packPages(items, W, H), split = !r, pages = [], r3 = function (v) { return Math.round(v * 1000) / 1000; };
    var title = ((project && project.code) || 'Pattern') + ' · ' + dr.pat.name + ' · ' + (project && project.size && project.size !== 'custom' ? 'size ' + project.size : 'made to measure');
    if (split) {   // a piece larger than the paper: one long arrangement, cut into sheets that butt together
      var arr = sheetArrange({ pieces: items.map(function (i) { return i.pc; }) }, sa, W);
      r = { placed: arr.placed.map(function (p) { return { item: p.item, page: 0, x: p.x, y: p.y + HEAD, turn: false }; }), n: 1, long: { w: arr.w, h: arr.h + HEAD } };
    }
    for (var n = 0; n < r.n; n++) pages.push({ lines: [], texts: [] });
    r.placed.forEach(function (pl) {
      var it = pl.item, pc = it.pc, poly = rotPts(MY.cutLine(pc, sa), it.ang); if (it.flipped) poly = poly.map(function (p) { return P(-p.x, p.y); });
      var b = G.bbox(poly), pg = pages[pl.page];
      function tf(p) { var q = G.rot(p, it.ang), x = (it.flipped ? -q.x : q.x) - b.x0, y = q.y - b.y0; return pl.turn ? { x: pl.x + it.h - y, y: pl.y + x } : { x: pl.x + x, y: pl.y + y }; }
      function line(style, close, pts) { var o = [style, close ? 1 : 0]; pts.forEach(function (p) { var q = tf(p); o.push(r3(q.x), r3(q.y)); }); pg.lines.push(o); }
      function text(p, size, s, raw) { var q = raw ? p : tf(p); pg.texts.push([r3(q.x), r3(q.y), size, 0, s]); }
      line('cut', true, MY.cutLine(pc, sa)); line('seam', true, G.outline(pc, 0.25));
      pc.segs.forEach(function (sg, i) { if (!sg.fold) return; var a = pc.nodes[i], c = pc.nodes[(i + 1) % pc.nodes.length]; line('fold', false, [a, c]); });
      MY.notches(pc, sa).forEach(function (nt) { for (var k = 0; k < nt.k; k++) { var off = (k - (nt.k - 1) / 2) * 0.5, x = nt.x - nt.ny * off, y = nt.y + nt.nx * off; line('thin', false, [P(x, y), P(x + nt.nx * (nt.len + 0.4), y + nt.ny * (nt.len + 0.4))]); } });
      MY.markLines(pc).forEach(function (m) {
        if (m.dot) line('thin', true, [P(m.pts[0].x - 0.3, m.pts[0].y), P(m.pts[0].x, m.pts[0].y - 0.3), P(m.pts[0].x + 0.3, m.pts[0].y), P(m.pts[0].x, m.pts[0].y + 0.3)]); else line('seam', !!m.close, m.pts);
        if (m.label) text(m.at, 0.7, m.label);
      });
      if (pc.grain) {
        var g0 = P(pc.grain[0], pc.grain[1]), g1 = P(pc.grain[2], pc.grain[3]), d = G.norm(G.sub(g1, g0)), nn = P(-d.y, d.x);
        line('thin', false, [g0, g1]);
        [[g0, 1], [g1, -1]].forEach(function (e) { var p = e[0], s = e[1]; line('thin', false, [P(p.x + d.x * s + nn.x * 0.4, p.y + d.y * s + nn.y * 0.4), p, P(p.x + d.x * s - nn.x * 0.4, p.y + d.y * s - nn.y * 0.4)]); });
      }
      var w = pl.turn ? it.h : it.w, h = pl.turn ? it.w : it.h, fs = MY.clamp(Math.min(w / 9, h / 5), 0.45, 1.5), c0 = { x: pl.x + w / 2, y: pl.y + h / 2 };
      text(c0, fs, pc.name, true); text({ x: c0.x, y: c0.y + fs * 1.15 }, fs * 0.6, MY.cutText(pc), true);
    });
    // the head of the first sheet: what it is, and the two squares to check the scale with
    var first = pages[0], box = function (x, s) { return ['thin', 1, x, 0.4, x + s, 0.4, x + s, 0.4 + s, x, 0.4 + s]; };
    first.lines.push(box(0, 5), box(6.5, 5.08));
    first.texts.push([2.5, 3.1, 0.7, 0, '5 x 5 cm'], [9.04, 3.1, 0.7, 0, '2 x 2 in'], [13.2, 1.6, 0.9, 1, title], [13.2, 3, 0.6, 1, 'Print at 100 %, actual size. Measure the squares before cutting.'],
      [13.2, 4.2, 0.6, 1, 'Seam allowance ' + MY.len(sa) + ' included. Cut on the solid line, sew on the dashed line.'], [13.2, 5.4, 0.6, 1, 'Make Your Own Clothes, clothes.arvifun.com']);
    if (strips.length) first.texts.push([13.2, 6.6, 0.6, 1, 'Not drawn, cut as strips: ' + strips.map(function (i) { return i.pc.name + ' ' + MY.len(Math.max(i.w, i.h)) + ' by ' + MY.len(Math.min(i.w, i.h)) + ' (' + MY.cutText(i.pc).toLowerCase() + ')'; }).join(', ') + '.']);
    if (split) {
      var cols = Math.ceil(r.long.w / W - 1e-6), rows = Math.ceil(r.long.h / H - 1e-6), src = pages[0], all = [];
      for (var ro = 0; ro < rows; ro++) for (var c = 0; c < cols; c++) all.push({ ox: c * W, oy: ro * H, name: 'ABCDEFGHIJ'.charAt(ro) + (c + 1) });
      var marks = [];
      for (var c2 = 1; c2 < cols; c2++) for (var ro2 = 0; ro2 < rows; ro2++) [0.25, 0.75].forEach(function (f) { var x = c2 * W, y = (ro2 + f) * H; marks.push(['thin', 1, x, y - 1, x + 1, y, x, y + 1, x - 1, y]); });
      for (var ro3 = 1; ro3 < rows; ro3++) for (var c3 = 0; c3 < cols; c3++) [0.25, 0.75].forEach(function (f) { var x = (c3 + f) * W, y = ro3 * H; marks.push(['thin', 1, x - 1, y, x, y - 1, x + 1, y, x, y + 1]); });
      pages = all.map(function (o) {
        function mv(l) { return [l[0], l[1]].concat(l.slice(2).map(function (v, i) { return r3(v - (i % 2 ? o.oy : o.ox)); })); }
        return { clip: true, lines: src.lines.concat(marks).map(mv).filter(function (l) { var xs = l.slice(2).filter(function (v, i) { return i % 2 === 0; }), ys = l.slice(2).filter(function (v, i) { return i % 2; }); return Math.max.apply(null, xs) >= 0 && Math.min.apply(null, xs) <= W && Math.max.apply(null, ys) >= 0 && Math.min.apply(null, ys) <= H; }),
          texts: src.texts.map(function (t) { return [r3(t[0] - o.ox), r3(t[1] - o.oy)].concat(t.slice(2)); }).filter(function (t) { return t[0] > -20 && t[0] < W + 20 && t[1] > -2 && t[1] < H + 2; }).concat([[0.4, H - 0.5, 0.7, 1, 'Sheet ' + o.name + (all.length > 1 ? ': join the half diamonds' : '')]]) };
      }).filter(function (p) { return p.lines.length; });
    } else pages.forEach(function (p, i) { if (i) p.texts.push([0, 0.9, 0.7, 1, title + ' · sheet ' + (i + 1) + ' of ' + pages.length]); });
    pages.forEach(function (p, i) { p.h = sh.h || Math.ceil(Math.max.apply(null, Array.prototype.slice.call(r.sky[i])) + 2 * EDGE); });
    return { sheet: MY.SHEETS[key] ? key : 'a0', title: title, pages: pages, split: split };
  };

  /* ------------------------------------------------------------------ projector mode: the pattern at 1:1 on a cutting mat */
  MY.projector = function (dr, project, sa) {
    var arr = sheetArrange(dr, sa, 110), body = arrangedSvgBody(dr, project, arr, sa, '#fff');
    var scale = UI.store.get('projScale', 37.8), ox = 40, oy = 40, mirror = false;
    var el = document.createElement('div'); el.className = 'ui my-proj';
    el.innerHTML = '<svg data-svg>' + MY.svgDefs('#fff') + '<g data-g>' + body + '</g></svg>' +
      '<div class="cal" data-cal>10 cm</div>' +
      '<div class="bar"><b>Projector</b><span>Calibrate: make the square exactly 10 cm on your mat.</span>' +
      '<input type="range" min="8" max="90" step="0.1" value="' + scale + '" data-scale aria-label="Scale">' +
      '<button data-mirror>Mirror</button><button data-full>Full screen</button><button data-close>Close</button>' +
      '<span style="opacity:.7">Drag to move the pattern.</span></div>';
    document.body.appendChild(el);
    var svg = el.querySelector('[data-svg]'), g = el.querySelector('[data-g]'), cal = el.querySelector('[data-cal]');
    function draw() {
      svg.setAttribute('width', innerWidth); svg.setAttribute('height', innerHeight);
      g.setAttribute('transform', 'translate(' + ox + ' ' + oy + ') scale(' + (mirror ? -scale : scale) + ' ' + scale + ')' + (mirror ? ' translate(' + (-arr.w) + ' 0)' : ''));
      cal.style.width = cal.style.height = (10 * scale) + 'px';
    }
    draw();
    var drag = null;
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('.bar')) return; drag = { x: e.clientX - ox, y: e.clientY - oy }; try { el.setPointerCapture(e.pointerId); } catch (err) {} });
    el.addEventListener('pointermove', function (e) { if (!drag) return; ox = e.clientX - drag.x; oy = e.clientY - drag.y; draw(); });
    el.addEventListener('pointerup', function () { drag = null; });
    el.querySelector('[data-scale]').addEventListener('input', function (e) { scale = parseFloat(e.target.value); UI.store.set('projScale', scale); draw(); });
    el.querySelector('[data-mirror]').onclick = function () { mirror = !mirror; draw(); };
    el.querySelector('[data-full]').onclick = function () { if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); };
    function close() { el.remove(); window.removeEventListener('resize', draw); document.removeEventListener('keydown', key); if (document.fullscreenElement) document.exitFullscreen().catch(function () {}); }
    function key(e) { if (e.key === 'Escape') close(); }
    el.querySelector('[data-close]').onclick = close;
    window.addEventListener('resize', draw); document.addEventListener('keydown', key);
    return { close: close };
  };

  /* ------------------------------------------------------------------ import an SVG pattern */
  function unitCm(v) {
    var m = /^\s*([\d.]+)\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(v || '');
    if (!m) return null;
    var n = parseFloat(m[1]), u = m[2] || 'px';
    return n * { mm: 0.1, cm: 1, in: 2.54, pt: 2.54 / 72, pc: 2.54 / 6, px: 2.54 / 96 }[u];
  }
  /* returns {shapes: [{pts (cm), area, closed}], cmPerUnit} */
  MY.importSvg = function (text) {
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    var root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg') throw new Error('That file is not an SVG drawing.');
    var vb = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(parseFloat);
    var wcm = unitCm(root.getAttribute('width')), cmPerUnit = 2.54 / 96;
    if (wcm && vb.length === 4 && vb[2] > 0) cmPerUnit = wcm / vb[2];
    else if (wcm && root.getAttribute('width') && /mm|cm|in/.test(root.getAttribute('width'))) cmPerUnit = wcm / parseFloat(root.getAttribute('width'));
    var host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-99999px;top:0;width:10px;height:10px;overflow:hidden';
    var live = document.importNode(root, true);
    host.appendChild(live); document.body.appendChild(host);
    var shapes = [];
    try {
      var els = live.querySelectorAll('path, polygon, polyline, rect, circle, ellipse');
      var rootCTM = live.getCTM ? live.getCTM() : null, inv = rootCTM ? rootCTM.inverse() : null;
      Array.prototype.forEach.call(els, function (el) {
        if (el.closest('defs, clipPath, mask, marker, pattern, symbol')) return;
        var L = 0; try { L = el.getTotalLength(); } catch (e) { return; }
        if (!(L > 0)) return;
        var ctm = el.getCTM && el.getCTM(); if (ctm && inv) ctm = inv.multiply(ctm);
        var stepU = 0.25 / cmPerUnit, n = Math.min(4000, Math.max(8, Math.ceil(L / stepU)));
        var cur = [], parts = [];
        for (var i = 0; i <= n; i++) {
          var p = el.getPointAtLength(L * i / n), x = p.x, y = p.y;
          if (ctm) { var X = ctm.a * x + ctm.c * y + ctm.e, Y = ctm.b * x + ctm.d * y + ctm.f; x = X; y = Y; }
          var q = P(x * cmPerUnit, y * cmPerUnit);
          if (cur.length && G.dist(cur[cur.length - 1], q) > 3 * L * cmPerUnit / n + 0.5) { parts.push(cur); cur = []; }
          cur.push(q);
        }
        parts.push(cur);
        parts.forEach(function (pts) {
          if (pts.length < 6) return;
          var closed = G.dist(pts[0], pts[pts.length - 1]) < 0.6 || /[zZ]\s*$/.test(el.getAttribute('d') || '') || /polygon|rect|circle|ellipse/.test(el.nodeName);
          if (!closed) return;
          var simp = G.simplify(pts, 0.12); if (G.dist(simp[0], simp[simp.length - 1]) < 0.6) simp.pop();
          var area = Math.abs(G.area(simp));
          if (area > 25 && simp.length >= 3) shapes.push({ pts: simp, area: area });
        });
      });
    } finally { host.remove(); }
    // keep the outer-most shapes selected by default (cut lines), not the seam lines inside them
    shapes.sort(function (a, b) { return b.area - a.area; });
    shapes.forEach(function (s, i) {
      s.inside = shapes.slice(0, i).some(function (big) { return big.area > s.area * 1.02 && G.inside(big.pts, s.pts[0].x, s.pts[0].y) && G.inside(big.pts, s.pts[Math.floor(s.pts.length / 2)].x, s.pts[Math.floor(s.pts.length / 2)].y); });
      s.pick = !s.inside;
    });
    return { shapes: shapes.slice(0, 40), cmPerUnit: cmPerUnit };
  };
  /* a polygon (cm) -> an editable piece, moved so its corner sits at 0,0 */
  MY.pieceFromPolygon = function (pts, id, name) {
    var b = G.bbox(pts), b2 = new MY.Builder(id, name, { place: null });
    var q = pts.map(function (p) { return P(MY.round(p.x - b.x0, 2), MY.round(p.y - b.y0, 2)); });
    b2.at(q[0].x, q[0].y);
    for (var i = 1; i < q.length; i++) b2.line(q[i].x, q[i].y, 'e' + i);
    var pc = b2.close('e' + q.length);
    if (G.area(G.outline(pc, 1)) < 0) { /* keep a consistent winding */ pc.nodes.reverse(); pc.segs.reverse(); pc.segs = pc.segs.slice(1).concat(pc.segs.slice(0, 1)); }
    var bb = G.bbox(pc.nodes); b2.grain(bb.w / 2, bb.h * 0.2, bb.w / 2, bb.h * 0.8);
    return pc;
  };
})();

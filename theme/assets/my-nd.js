/* my-nd.js: "Flat to finished". The pattern's real pieces lift off the cutting board, wrap round the person's own
   figure and close seam by seam, so a beginner sees which piece goes where.

   MY.pieceFacts(dr)              [{id, name, cut, note, colour, joins: [{seam, colour, with, label, a, b, ease, self}]}] (also used by the page)
   MY.seamColours(dr)             {seamId: colour}: the same colour on both edges of a seam
   MY.assemblyPlan(spec, target)  {cloth, body, board, stops, at(t, turn, out), work(ms)} : all the geometry, no drawing (tested in node)
   MY.Assembly(el, spec, opt)     the scene in el (ND.stage): {play, pause, playing, seek(t), step(k), select(pid), turn(deg), t(), destroy()}
     spec = MY.fitProject(pr) ; opt = {loop, onTick(t), onStep(k), onPick(pid), onPlay(bool)}

   Three shapes per point: flat on the board, placed round the body (MY.buildCloth's start), and one settled shape per
   making step (the same cloth solver as the fitting room, run ahead a few milliseconds per frame). The timeline only
   blends between them, so it can be scrubbed both ways. Between board and body each piece moves as one rigid sheet that
   curls on the way: it never folds through itself. */
(function () {
  'use strict';
  var MY = window.MY, G = MY.g;
  var LIFT = 0.44;   // the part of the timeline in which the pieces leave the board
  var COLOURS = ['#B94B3D', '#2F7F74', '#D9992B', '#3F6FA8', '#7D4E86', '#7E8C33', '#D8692C', '#C0708F', '#5B4A3E', '#4BA0B5'];

  MY.seamColours = function (dr) {
    var out = {}; (dr.seams || []).forEach(function (s, i) { out[s.id] = COLOURS[i % COLOURS.length]; }); return out;
  };
  MY.pieceFacts = function (dr) {
    var col = MY.seamColours(dr), byId = {}, facts = [];
    dr.pieces.forEach(function (p) { byId[p.id] = p; });
    dr.pieces.forEach(function (pc) {
      var joins = [];
      MY.seamCheck(dr).forEach(function (c) {
        if (c.missing) return;
        var A = MY.parseEdge(c.seam.a).piece, B = MY.parseEdge(c.seam.b).piece;
        if (A !== pc.id && B !== pc.id) return;
        var mineA = A === pc.id, other = byId[mineA ? B : A], self = A === B;
        joins.push({ seam: c.seam.id, colour: col[c.seam.id], label: c.seam.label, self: self,
          with: self ? (c.seam.mode === 'cross' ? 'its own mirror image' : 'itself') : other.name,
          a: mineA ? c.a : c.b, b: mineA ? c.b : c.a, closure: !!c.seam.closure });
      });
      facts.push({ id: pc.id, name: pc.name, cut: MY.cutText(pc), note: pc.note || '', flat: pc.in3d === false || !pc.place, joins: joins });
    });
    return facts;
  };

  /* ------------------------------------------------------------------ small vector helpers (plain arrays) */
  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function mul3(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a, d) { var l = Math.sqrt(dot3(a, a)); return l > 1e-6 ? mul3(a, 1 / l) : d; }
  function quat(ex, ey, ez) {   // rotation matrix (columns) -> quaternion
    var m00 = ex[0], m10 = ex[1], m20 = ex[2], m01 = ey[0], m11 = ey[1], m21 = ey[2], m02 = ez[0], m12 = ez[1], m22 = ez[2], tr = m00 + m11 + m22, s;
    if (tr > 0) { s = Math.sqrt(tr + 1) * 2; return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
    if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
    if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
    s = Math.sqrt(1 + m22 - m00 - m11) * 2; return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  function slerp(a, b, t, via) {   // via: +1 / -1 picks the way round for half turns, so left and right pieces mirror each other
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < -1e-3 || (Math.abs(d) <= 1e-3 && via < 0)) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
    if (d > 0.9995) { var q = a.map(function (v, i) { return v + (b[i] - v) * t; }), l = Math.hypot.apply(null, q); return q.map(function (v) { return v / l; }); }
    var th = Math.acos(MY.clamp(d, -1, 1)), s = Math.sin(th), k0 = Math.sin((1 - t) * th) / s, k1 = Math.sin(t * th) / s;
    return a.map(function (v, i) { return v * k0 + b[i] * k1; });
  }
  function rotM(q) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  }
  function ease(t) { t = MY.clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }

  /* ------------------------------------------------------------------ the plan: shapes and timing, no drawing */
  MY.assemblyPlan = function (spec, target) {
    var dr = spec.draft, hasBody = !(dr.pat && dr.pat.body === false), body = hasBody ? MY.Body(spec.m, spec.figure) : null;
    var C = MY.buildCloth(dr, body || MY.Body(spec.m, spec.figure), spec.fabric, target), N = C.N, i;
    if (!hasBody) {   // a bag hangs from its peg
      var topY = -1e9; for (i = 0; i < N; i++) topY = Math.max(topY, C.pos[i * 3 + 1]);
      for (i = 0; i < N; i++) C.pos[i * 3 + 1] += 138 - topY;
      C.prev.set(C.pos); C.init.set(C.pos);
    }
    var top = hasBody ? body.neckTopY + 6 : 144;

    /* the board: every piece that is cut, lying flat, packed into a sheet a little taller than it is wide */
    var boxes = C.inst.map(function (q, k) { var b = G.bbox(q.verts.filter(function (v) { return v.b; })); return { k: k, b: b, w: b.w, h: b.h }; });
    var order = boxes.slice().sort(function (a, b) { return b.h - a.h || b.w - a.w; }), gap = 7, best = null;
    var minW = Math.max.apply(null, boxes.map(function (b) { return b.w; }));
    for (var tryW = minW; tryW < minW * 5; tryW += 6) {
      var x = 0, y = 0, rowH = 0, pos = {}, mw = 0;
      order.forEach(function (it) {
        if (x > 0 && x + it.w > tryW + 0.01) { x = 0; y += rowH + gap; rowH = 0; }
        pos[it.k] = { x: x, y: y }; x += it.w + gap; mw = Math.max(mw, x - gap); rowH = Math.max(rowH, it.h);
      });
      var H = y + rowH, score = Math.max(mw / 1.2, H);
      if (!best || score < best.score) best = { score: score, w: mw, h: H, pos: pos };
    }
    var board = { w: best.w + 18, h: best.h + 18, tilt: 0.16 };
    var figHalf = hasBody ? Math.max(body.armL.s.x + body.armL.d.x * (body.armL.L + 6), 34) : 40;
    for (i = 0; i < N; i++) figHalf = Math.max(figHalf, Math.abs(C.init[i * 3]) * 0.92);
    board.top = Math.max(board.h * 0.98 + 14, Math.min(top + 4, 176)); board.cx = -(figHalf + board.w / 2 + 10); board.z = -6;
    board.ex = [1, 0, 0]; board.ey = [0, -Math.cos(board.tilt), Math.sin(board.tilt)];
    board.n = [0, Math.sin(board.tilt), Math.cos(board.tilt)];
    board.at = function (bx, by, lift) {   // cm on the sheet (from its top left) -> 3D
      return [board.cx - board.w / 2 + bx, board.top + board.ey[1] * by + board.n[1] * (lift || 0), board.z + board.ey[2] * by + board.n[2] * (lift || 0)];
    };

    /* each piece as a rigid sheet: its frame on the board, its frame on the body, and its points relative to both */
    var flat = new Float32Array(N * 3), insts = C.inst.map(function (inst, k) {
      var b = boxes[k].b, p = best.pos[k], m = inst.mirror ? -1 : 1, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, n = inst.n, j;
      var c0 = board.at(9 + p.x + b.w / 2, 9 + p.y + b.h / 2, 1), mean = [0, 0, 0], ax = [0, 0, 0], ay = [0, 0, 0], mx = 0, my = 0;
      for (j = 0; j < n; j++) { for (var d = 0; d < 3; d++) mean[d] += C.init[(inst.base + j) * 3 + d] / n; mx += inst.verts[j].x * m / n; my += inst.verts[j].y / n; }
      for (j = 0; j < n; j++) for (var e = 0; e < 3; e++) { var dv = C.init[(inst.base + j) * 3 + e] - mean[e]; ax[e] += (inst.verts[j].x * m - mx) * dv; ay[e] += (inst.verts[j].y - my) * dv; }
      var ey = unit(ay, [0, -1, 0]), ex = unit(sub3(ax, mul3(ey, dot3(ax, ey))), [1, 0, 0]), ez = cross3(ex, ey);
      var q0 = quat(board.ex, board.ey, cross3(board.ex, board.ey)), q1 = quat(ex, ey, ez), L0 = new Float32Array(n * 3), L1 = new Float32Array(n * 3);
      for (j = 0; j < n; j++) {
        var v = inst.verts[j], fx = (v.x - cx) * m, fy = v.y - cy, o = (inst.base + j) * 3;
        L0[j * 3] = fx; L0[j * 3 + 1] = fy;
        flat[o] = c0[0] + board.ex[0] * fx + board.ey[0] * fy; flat[o + 1] = c0[1] + board.ex[1] * fx + board.ey[1] * fy; flat[o + 2] = c0[2] + board.ex[2] * fx + board.ey[2] * fy;
        var r = [C.init[o] - mean[0], C.init[o + 1] - mean[1], C.init[o + 2] - mean[2]];
        L1[j * 3] = dot3(r, ex); L1[j * 3 + 1] = dot3(r, ey); L1[j * 3 + 2] = dot3(r, ez);
      }
      return { inst: inst, base: inst.base, n: n, c0: c0, c1: mean, q0: q0, q1: q1, L0: L0, L1: L1, box: { x: 9 + p.x, y: 9 + p.y, w: b.w, h: b.h }, mirror: inst.mirror, bb: b, back: mean[2] < -4 };
    });

    /* the sewing steps that close a seam in 3D, and when each piece leaves the board (in the order it is sewn) */
    var stepOf = {}, stops = [], S = dr.steps || [];
    S.forEach(function (s, k) { (s.seams || []).forEach(function (id) { stepOf[id] = k; }); });
    C.seams.forEach(function (sm) { var k = stepOf[sm.id] == null ? S.length : stepOf[sm.id]; if (stops.indexOf(k) < 0) stops.push(k); });
    stops.sort(function (a, b) { return a - b; });
    stops = stops.map(function (k) { return { k: k, title: S[k] ? S[k].title : 'Sew your own seams', text: S[k] ? S[k].text : '', ids: C.seams.filter(function (sm) { return (stepOf[sm.id] == null ? S.length : stepOf[sm.id]) === k; }).map(function (sm) { return sm.id; }) }; });
    insts.forEach(function (q) {
      q.first = 99; stops.forEach(function (st, si) { C.seams.forEach(function (sm) { if (st.ids.indexOf(sm.id) >= 0 && sm.insts.indexOf(q.inst) >= 0) q.first = Math.min(q.first, si); }); });
    });
    var ord = insts.slice().sort(function (a, b) { return a.first - b.first || (b.inst.pc.support ? 1 : 0) - (a.inst.pc.support ? 1 : 0) || a.base - b.base; });
    ord.forEach(function (q, k) { var span = LIFT * 0.5, room = LIFT * 0.96 - span; q.t0 = ord.length > 1 ? room * k / (ord.length - 1) : 0; q.t1 = q.t0 + span; });
    stops.forEach(function (st, si) { var w = (1 - LIFT) / stops.length; st.t0 = LIFT + w * si; st.t1 = LIFT + w * (si + 1); });

    /* the shapes after each step, sewn ahead of time in small slices */
    var shots = [], job = { s: 0, f: 0 }, RAMP = 70, REST = 36, LAST = 210;
    function pins(si, last) {
      C.w.fill(1); var free = [];
      C.inst.forEach(function (inst) {
        var mine = C.seams.filter(function (sm) { return sm.insts.indexOf(inst) >= 0; }), sewn = mine.length && mine.every(function (sm) { return sm.state === 'on'; });
        if (!last && !sewn) inst.pins.forEach(function (p) { C.w[p] = 0; }); else free.push(inst);
      });
      if (last && body) MY.fastenWaist(C, body, free);
      C.pinsAlways.forEach(function (p) { C.w[p] = 0; });
    }
    function work(ms) {   // true when everything is sewn
      var end = performance.now() + ms;
      while (shots.length < stops.length) {
        if (performance.now() > end) return false;
        var st = stops[job.s], f = job.f, last = job.s === stops.length - 1;
        if (f === 0) { C.seams.forEach(function (sm) { if (st.ids.indexOf(sm.id) >= 0) { sm.state = 'anim'; sm.progress = 0; } }); pins(job.s, false); }
        if (f <= RAMP) { var e = f / RAMP; e = e * e * (3 - 2 * e); C.seams.forEach(function (sm) { if (st.ids.indexOf(sm.id) >= 0) sm.progress = e; }); }
        if (f === RAMP) { C.seams.forEach(function (sm) { if (sm.state === 'anim') { sm.state = 'on'; sm.progress = 1; } }); pins(job.s, last); }
        MY.stepCloth(C, body, 1 / 120, { iters: 8 });
        job.f++;
        if (job.f > RAMP + (last ? LAST : REST)) { shots.push(new Float32Array(C.pos)); job.s++; job.f = 0; }
      }
      return true;
    }

    /* every point at time t (0 flat, LIFT placed, 1 sewn), with the figure turned by `turn` radians, into out */
    function at(t, turn, out) {
      var ct = Math.cos(turn), stn = Math.sin(turn), limit = LIFT, si = -1, u = 0, k, a, b;
      stops.forEach(function (st, n) { if (n < shots.length) limit = st.t1; });
      t = Math.min(t, limit);
      if (t > LIFT) {
        for (k = 0; k < stops.length; k++) if (t <= stops[k].t1 + 1e-9) { si = k; break; }
        if (si < 0) si = stops.length - 1;
        u = ease((t - stops[si].t0) / (stops[si].t1 - stops[si].t0) / 0.86);
        a = si ? shots[si - 1] : C.init; b = shots[si];
        for (k = 0; k < N * 3; k += 3) {
          var x = a[k] + (b[k] - a[k]) * u, z = a[k + 2] + (b[k + 2] - a[k + 2]) * u;
          out[k] = x * ct + z * stn; out[k + 1] = a[k + 1] + (b[k + 1] - a[k + 1]) * u; out[k + 2] = -x * stn + z * ct;
        }
        return { t: t, stop: si, u: u, limit: limit };
      }
      var qt = [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)];
      insts.forEach(function (q) {
        var p = ease((t - q.t0) / (q.t1 - q.t0)), o = q.base * 3, j;
        if (p <= 0) { for (j = 0; j < q.n * 3; j++) out[o + j] = flat[o + j]; return; }
        var c1 = [q.c1[0] * ct + q.c1[2] * stn, q.c1[1], -q.c1[0] * stn + q.c1[2] * ct];
        var qa = qt, qb = q.q1, q1 = [qa[3] * qb[0] + qa[0] * qb[3] + qa[1] * qb[2] - qa[2] * qb[1], qa[3] * qb[1] - qa[0] * qb[2] + qa[1] * qb[3] + qa[2] * qb[0], qa[3] * qb[2] + qa[0] * qb[1] - qa[1] * qb[0] + qa[2] * qb[3], qa[3] * qb[3] - qa[0] * qb[0] - qa[1] * qb[1] - qa[2] * qb[2]];
        var M = rotM(slerp(q.q0, q1, p, q.mirror ? -1 : 1)), arc = Math.sin(Math.PI * p), dz = c1[2] < -4 ? -95 : 46;
        var cx = q.c0[0] + (c1[0] - q.c0[0]) * p, cy = q.c0[1] + (c1[1] - q.c0[1]) * p + arc * 8, cz = q.c0[2] + (c1[2] - q.c0[2]) * p + arc * dz;
        if (c1[2] < -4) cy += arc * 10;
        var curl = ease((p - 0.35) / 0.65);
        for (j = 0; j < q.n; j++) {
          var J = j * 3, X = q.L0[J] + (q.L1[J] - q.L0[J]) * curl, Y = q.L0[J + 1] + (q.L1[J + 1] - q.L0[J + 1]) * curl, Z = q.L1[J + 2] * curl;
          out[o + J] = cx + M[0] * X + M[1] * Y + M[2] * Z; out[o + J + 1] = cy + M[3] * X + M[4] * Y + M[5] * Z; out[o + J + 2] = cz + M[6] * X + M[7] * Y + M[8] * Z;
        }
      });
      return { t: t, stop: -1, u: 0, limit: limit };
    }
    return { cloth: C, body: body, hasBody: hasBody, board: board, insts: insts, stops: stops, flat: flat, at: at, work: work, top: top, figHalf: figHalf, LIFT: LIFT,
      ready: function () { return shots.length === stops.length; }, done: function () { return stops.length ? (shots.length + job.f / 200) / stops.length : 1; } };
  };

  /* ------------------------------------------------------------------ the scene */
  MY.Assembly = function (el, spec, opt) {
    opt = opt || {};
    var self = { el: el }, plan = null, st = { t: opt.start || 0, playing: false, dir: 1, hold: 0, turn: 0, turnTo: 0, sway: 0, sel: null, stop: -2 }, stage = null, api = {};
    var facts = MY.pieceFacts(spec.draft), colours = MY.seamColours(spec.draft), DUR = 11;
    function say(name, v) { if (opt[name]) opt[name](v); }

    function build(ctx) {
      var T = ctx.THREE, R = ctx.renderer, scene = ctx.scene, cam = ctx.camera, K = 0.02, root = new T.Group();
      root.scale.setScalar(K); scene.add(root);
      plan = plan || MY.assemblyPlan(spec, ctx.small ? 1250 : 1900);
      var B = plan.board, C = plan.cloth, N = C.N, P = new Float32Array(N * 3), seen = { t: -1, turn: 9, sel: 0, ready: 0 };
      R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.12;
      R.shadowMap.enabled = !ctx.small; R.shadowMap.type = T.PCFSoftShadowMap;
      /* light: a warm key from the upper left, a cool fill, a rim behind the figure */
      scene.add(new T.HemisphereLight(0xfff4de, 0x6d5a45, 0.95));
      var key = new T.DirectionalLight(0xffecd0, 2.1); key.position.set(-1.6, 5.4, 5.2); key.target.position.set(-0.6, 1.7, 0); scene.add(key, key.target);
      key.castShadow = !ctx.small; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0012; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
      var sc = key.shadow.camera; sc.left = sc.bottom = -4.6; sc.right = sc.top = 4.6; sc.near = 1; sc.far = 14;
      var fill = new T.DirectionalLight(0xcfe0ff, 0.55); fill.position.set(4, 2.4, 3); scene.add(fill);
      var rim = new T.DirectionalLight(0xffd7a0, 1.1); rim.position.set(1.6, 4, -5); scene.add(rim);

      var wood = new T.MeshStandardMaterial({ color: 0x7a5233, roughness: 0.62 }), dark = new T.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.7 }), brass = new T.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.34, metalness: 0.8 });
      function shade(o) { o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }
      function rounded(w, h, d, r, mat) {
        var s = new T.Shape(), x = -w / 2, y = -h / 2;
        s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
        var g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.5, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -d - 0.5);
        return new T.Mesh(g, mat);
      }
      /* soft contact shadows: painted blobs, so small screens have them too */
      function blob(w, d, a) {
        var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
        g.addColorStop(0, 'rgba(38,26,16,' + a + ')'); g.addColorStop(0.55, 'rgba(38,26,16,' + a * 0.45 + ')'); g.addColorStop(1, 'rgba(38,26,16,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
        var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.2; return m;
      }

      /* the board on its easel, with the tissue sheet printed on it: every piece outlined, named and numbered */
      var easel = new T.Group(), cy = B.top - Math.cos(B.tilt) * B.h / 2, cz = B.z + Math.sin(B.tilt) * B.h / 2;
      var panel = new T.Group(); panel.position.set(B.cx, cy, cz); panel.rotation.x = -B.tilt; easel.add(panel);
      panel.add(rounded(B.w + 7, B.h + 7, 2.4, 2.5, wood));
      var sheet = new T.Mesh(new T.PlaneGeometry(B.w, B.h), new T.MeshStandardMaterial({ roughness: 0.95, color: 0xffffff })); sheet.position.z = 0.12; panel.add(sheet);
      [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (c) { var t = new T.Mesh(new T.CylinderGeometry(1.1, 1.3, 1, 18), brass); t.rotation.x = Math.PI / 2; t.position.set(c[0] * (B.w / 2 - 2.2), c[1] * (B.h / 2 - 2.2), 0.7); panel.add(t); });
      var legH = B.top + 4;
      [-1, 1].forEach(function (s) { var l = new T.Mesh(new T.CylinderGeometry(1.5, 1.8, legH, 12), dark); l.position.set(B.cx + s * B.w * 0.33, legH / 2, B.z - 5); easel.add(l); });
      var bar = new T.Mesh(new T.BoxGeometry(B.w * 0.8, 2.4, 6), dark); bar.position.set(B.cx, Math.max(4, B.top - Math.cos(B.tilt) * (B.h + 9)), B.z + Math.sin(B.tilt) * (B.h + 8) + 1); easel.add(bar);
      root.add(shade(easel)); sheet.castShadow = false;
      var bl = blob(B.w * 1.5, 70, 0.34); bl.position.x = B.cx; bl.position.z = 2; root.add(bl);
      function print() {   // the sheet as a picture: 1 cm = `px` pixels
        var px = Math.min(12, (ctx.small ? 1024 : 2048) / Math.max(B.w, B.h)), c = document.createElement('canvas'); c.width = Math.round(B.w * px); c.height = Math.round(B.h * px);
        var x = c.getContext('2d'); x.fillStyle = '#F7EBD3'; x.fillRect(0, 0, c.width, c.height); x.scale(px, px);
        x.fillStyle = 'rgba(52,92,85,.3)'; for (var gx = 2; gx < B.w; gx += 4) for (var gy = 2; gy < B.h; gy += 4) x.fillRect(gx, gy, 0.28, 0.28);
        plan.insts.forEach(function (q) {
          var pc = q.inst.pc, m = q.mirror ? -1 : 1, bx = q.box.x + q.box.w / 2, by = q.box.y + q.box.h / 2, mx = (q.bb.x0 + q.bb.x1) / 2, my = (q.bb.y0 + q.bb.y1) / 2;
          x.save(); x.translate(bx, by); x.scale(m, 1); x.translate(-mx, -my);
          x.fillStyle = 'rgba(255,255,255,.5)'; x.strokeStyle = '#2D2926'; x.lineWidth = 0.55; x.setLineDash([2.4, 1.5]);
          x.beginPath(); q.inst.verts.filter(function (v) { return v.b; }).forEach(function (v, i) { if (i) x.lineTo(v.x, v.y); else x.moveTo(v.x, v.y); }); x.closePath(); x.fill(); x.stroke(); x.restore();
          var fs = MY.clamp(Math.min(q.box.w, q.box.h) / 5.2, 3, 7.5), words = pc.name.toUpperCase();
          x.save(); x.translate(bx, by); if (q.box.h > q.box.w * 2.2) x.rotate(-Math.PI / 2);
          x.fillStyle = '#2D2926'; x.textAlign = 'center'; x.font = '700 ' + fs + 'px "Courier Prime", "Courier New", monospace';
          var room = Math.max(q.box.w, q.box.h > q.box.w * 2.2 ? q.box.h : 0) * 0.86, w = x.measureText(words).width; if (w > room) x.font = '700 ' + fs * room / w + 'px "Courier Prime", "Courier New", monospace';
          x.fillText(words, 0, 0); x.font = '400 ' + fs * 0.62 + 'px "Courier Prime", "Courier New", monospace'; x.fillStyle = '#6b5f52';
          x.fillText(pc.pair ? (q.mirror ? 'mirrored' : 'cut a pair') : 'cut ' + (pc.cut || 1), 0, fs * 0.95); x.restore();
        });
        var tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; if (sheet.material.map) sheet.material.map.dispose(); sheet.material.map = tx; sheet.material.needsUpdate = true;
      }
      print(); if (document.fonts && document.fonts.load) document.fonts.load('700 20px "Courier Prime"').then(function () { if (el.isConnected && R) { print(); if (stage) stage.redraw(); } }).catch(function () {});

      /* the figure (or a peg for a bag) */
      var fig = new T.Group(); root.add(fig);
      if (plan.hasBody) fig.add(shade(MY.bodyMeshes(T, plan.body)));
      else {
        var pole = new T.Mesh(new T.CylinderGeometry(1.5, 1.8, 146, 16), wood); pole.position.set(0, 73, -9); var arm = new T.Mesh(new T.CylinderGeometry(0.9, 0.9, 14, 12), brass); arm.rotation.x = Math.PI / 2; arm.position.set(0, 137, -3);
        var foot = new T.Mesh(new T.CylinderGeometry(24, 26, 3, 40), dark); foot.position.set(0, 1.5, -9); fig.add(shade(pole), shade(arm), shade(foot));
      }
      root.add(blob(112, 96, 0.42));

      /* the cloth: one mesh per cut piece; the wrong side is paler, as on the table */
      var tex = new T.CanvasTexture(MY.swatch(spec.look || spec.fabric.look, 256)); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      var meshes = plan.insts.map(function (q) {
        var g = new T.BufferGeometry(), idx = [], uv = new Float32Array(C.uv.subarray(q.base * 2, (q.base + q.n) * 2));
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(q.n * 3), 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2));
        q.inst.tris.forEach(function (t) { var a = q.inst.verts[t[0]], b = q.inst.verts[t[1]], c = q.inst.verts[t[2]], cw = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0; if (cw !== !!q.mirror) idx.push(t[0], t[2], t[1]); else idx.push(t[0], t[1], t[2]); });
        g.setIndex(idx);
        var mat = new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        mat.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.74), 0.34);'); };
        var mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = !ctx.small; mesh.userData.pid = q.inst.pc.id; root.add(mesh); ctx.pickables.push(mesh);
        return { mesh: mesh, q: q };
      });
      var pockets = MY.pocketMeshes(T, C, tex); pockets.forEach(function (k) { k.q = plan.insts.filter(function (q) { return q.inst === k.layer.inst; })[0]; root.add(k.mesh); });

      /* basting stitches: the same thread colour on both edges of a seam */
      var threads = [];
      C.seams.forEach(function (sm) {
        var col = new T.Color(colours[sm.id] || '#B94B3D');
        [sm.pa, sm.pb].forEach(function (list) {
          var ids = [], had = {}; for (var i = 0; i < list.length; i++) if (!had[list[i]]) { had[list[i]] = 1; ids.push(list[i]); }
          for (var j = 0; j < ids.length - 1; j += 2) {
            var a = ids[j], b = ids[j + 1], q = C.inst.filter(function (n) { return a >= n.base && a < n.base + n.n; })[0];
            if (!q || b < q.base || b >= q.base + q.n || Math.hypot(plan.flat[a * 3] - plan.flat[b * 3], plan.flat[a * 3 + 1] - plan.flat[b * 3 + 1]) > 9) continue;
            threads.push({ a: a, b: b, seam: sm, col: col, pid: q.pc.id });
          }
        });
      });
      var cap = new T.CapsuleGeometry(0.72, 1.1, 3, 8); cap.rotateX(Math.PI / 2);
      var sew = new T.InstancedMesh(cap, new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), Math.max(1, threads.length)); sew.frustumCulled = false; sew.castShadow = false; root.add(sew);
      threads.forEach(function (th, i) { sew.setColorAt(i, th.col); });
      var dummy = new T.Object3D(), va = new T.Vector3(), vb = new T.Vector3();
      var btn = [], bg = new T.CylinderGeometry(1, 1, 0.5, 20);
      C.seams.forEach(function (sm) {
        if (!sm.buttons) return;
        for (var b = 0; b < sm.buttons.n; b++) {
          var t = sm.buttons.t0 + (sm.buttons.t1 - sm.buttons.t0) * (sm.buttons.n > 1 ? b / (sm.buttons.n - 1) : 0.5), k = 0, bd = 9;
          sm.t.forEach(function (tt, i) { if (Math.abs(tt - t) < bd) { bd = Math.abs(tt - t); k = i; } });
          var m = new T.Mesh(bg, brass); m.visible = false; root.add(m); btn.push({ m: m, sm: sm, k: k });
        }
      });

      function paint(info) {
        meshes.forEach(function (m) {
          var a = m.mesh.geometry.attributes.position; a.array.set(P.subarray(m.q.base * 3, (m.q.base + m.q.n) * 3)); a.needsUpdate = true; m.mesh.geometry.computeVertexNormals();
          m.mesh.geometry.boundingSphere = null;
          var on = !st.sel || m.q.inst.pc.id === st.sel; m.mesh.material.color.setScalar(on ? 1 : 0.62); m.mesh.material.emissive.setHex(st.sel && on ? 0x3a2212 : 0x000000);
        });
        pockets.forEach(function (k) { k.sync(P, k.q.base); k.mesh.material.color.setHex(!st.sel || k.q.inst.pc.id === st.sel ? 0xe9e4da : 0x8f8b84); });
        threads.forEach(function (th, i) {
          va.fromArray(P, th.a * 3); vb.fromArray(P, th.b * 3); dummy.position.copy(va).add(vb).multiplyScalar(0.5); dummy.lookAt(vb);
          var mine = !st.sel || facts.some(function (f) { return f.id === st.sel && f.joins.some(function (j) { return j.seam === th.seam.id; }); }), k = st.sel ? (mine ? 1.5 : 0.001) : 1;
          var len = Math.max(0.3, va.distanceTo(vb) / 2.2);
          if (th.seam.closure) k *= 0.7;
          dummy.scale.set(k, k, len * (k < 0.01 ? 0.001 : 1)); dummy.updateMatrix(); sew.setMatrixAt(i, dummy.matrix);
        });
        sew.instanceMatrix.needsUpdate = true;
        btn.forEach(function (b) {
          b.m.visible = info.stop >= 0 && plan.stops[info.stop].ids.indexOf(b.sm.id) >= 0 && info.u > 0.8 || info.stop > plan.stops.findIndex(function (s) { return s.ids.indexOf(b.sm.id) >= 0; });
          if (!b.m.visible) return;
          var i = b.sm.pa[b.k] * 3, j = b.sm.pb[b.k] * 3; va.set((P[i] + P[j]) / 2, (P[i + 1] + P[j + 1]) / 2, (P[i + 2] + P[j + 2]) / 2); vb.set(va.x, 0, va.z).normalize();
          b.m.position.copy(va).addScaledVector(vb, 0.9); dummy.position.set(0, 0, 0); dummy.lookAt(vb); b.m.quaternion.copy(dummy.quaternion); b.m.rotateX(Math.PI / 2);
        });
      }

      /* the camera frames board and figure; on a narrow screen it leans towards the figure as the garment closes */
      function frame(t) {
        var a = cam.aspect, x0 = B.cx - B.w / 2 - 6, x1 = plan.figHalf + 6, H = Math.max(B.top + 8, plan.top + 6), lean = ease((t - plan.LIFT * 0.7) / 0.35) * (a < 1.25 ? 0.8 : 0.45);
        x0 = x0 + (-plan.figHalf * 1.25 - x0) * lean;
        var tan = Math.tan(cam.fov * Math.PI / 360), d = Math.max((H + 6) / 2 / tan, (x1 - x0) / 2 / (tan * a)) * 1.05 + 30;
        var mx = (x0 + x1) / 2, my = H / 2 - 5;
        cam.position.set(mx * K + d * K * 0.06, (my + d * 0.1) * K, d * K); cam.lookAt(mx * K, my * K, 0);
      }

      api.draw = function (force) {
        var turn = st.turn + st.sway; if (!force && seen.t === st.t && Math.abs(seen.turn - turn) < 1e-4 && seen.sel === st.sel) return;
        var info = plan.at(st.t, turn, P); seen = { t: st.t, turn: turn, sel: st.sel }; fig.rotation.y = turn; paint(info); frame(info.t);
        if (info.stop !== st.stop) { st.stop = info.stop; say('onStep', info.stop); }
        st.limit = info.limit;
      };
      if (ctx.still && !opt.start) st.t = 0;
      return {
        frame: function (now, dt) {
          var ready = plan.ready() || plan.work(ctx.still ? 9 : 10);
          if (ctx.still && !ready) { setTimeout(function () { if (stage) stage.redraw(); }, 0); }
          if (st.playing) {
            if (st.hold > 0) { st.hold -= dt; if (st.hold <= 0 && st.t >= 1) st.dir = -1; else if (st.hold <= 0) st.dir = 1; }
            else {
              var lim = st.limit == null ? plan.LIFT : st.limit, nt = st.t + dt * st.dir / DUR * (st.dir < 0 ? 2.6 : 1);
              if (st.dir > 0 && nt > lim && !ready) nt = Math.max(st.t, lim);   // wait for the sewing to catch up
              st.t = MY.clamp(nt, 0, 1);
              if (st.t >= 1 && st.dir > 0) { if (opt.loop) st.hold = 5; else { st.playing = false; say('onPlay', false); } }
              if (st.t <= 0 && st.dir < 0) st.hold = 1.2;
            }
            say('onTick', st.t);
          }
          st.turn += (st.turnTo - st.turn) * (ctx.still ? 1 : Math.min(1, dt * 5));
          st.sway = ctx.still || !opt.loop ? 0 : Math.sin(now * 0.45) * 0.32 * ease((st.t - 0.5) / 0.3);
          api.draw();
        },
        pick: function (o) { if (st.dragged) return; say('onPick', o.userData.pid); },
        resize: function () { frame(st.t); }
      };
    }

    /* drag sideways to turn the figure (never up or down: the page scrolls there) */
    var drag = null;
    function down(e) { if (e.target.closest('button,a,input')) return; drag = { x: e.clientX, from: st.turnTo }; st.dragged = false; }
    function move(e) { if (!drag) return; var d = e.clientX - drag.x; if (Math.abs(d) > 6) st.dragged = true; if (st.dragged) { st.turnTo = drag.from + d * 0.012; if (stage) stage.redraw(); } }
    function up() { drag = null; }
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);

    self.facts = facts;
    self.play = function (on) {
      if (on === false) st.playing = false;
      else { if (st.t >= 0.999 && st.dir > 0 && !opt.loop) st.t = 0; st.dir = 1; st.hold = 0; st.playing = !ND.calm(); if (ND.calm()) { st.t = 1; say('onTick', 1); if (stage) stage.redraw(); } }
      say('onPlay', st.playing);
    };
    self.playing = function () { return st.playing; };
    self.seek = function (t) { if (st.playing) self.play(false); st.t = MY.clamp(+t || 0, 0, 1); st.dir = 1; if (stage) stage.redraw(); };
    self.step = function (k) {   // -2 flat, -1 placed, 0.. a sewing step (its end)
      if (!plan) return; self.seek(k <= -2 ? 0 : k === -1 ? plan.LIFT : plan.stops[Math.min(k, plan.stops.length - 1)].t1); say('onTick', st.t);
    };
    self.stops = function () { var p = plan || (plan = MY.assemblyPlan(spec, el.clientWidth < 600 ? 1250 : 1900)); return p.stops.map(function (s) { return { title: s.title, text: s.text, t0: s.t0, t1: s.t1 }; }); };
    self.select = function (pid) { st.sel = pid || null; if (stage) stage.redraw(); };
    self.turn = function (deg) { st.turnTo += deg * Math.PI / 180; if (stage) stage.redraw(); };
    self.t = function () { return st.t; };
    self.ready = function () { return !!plan && plan.ready(); };
    self.destroy = function () {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); el.removeEventListener('pointerdown', down);
      if (stage) stage.dispose(); stage = null;
    };
    stage = ND.stage(el, { build: build, fov: 27, camera: [0, 2, 9], look: [0, 1.6, 0] });
    if (opt.autoplay) self.play();
    return self;
  };
})();

/* Components/Assembly's way in: the stage, the slider and Python's callbacks (h.onStepPy, onPickPy, onPlayPy). */
(function () {
  'use strict';
  var MY = window.MY;
  MY.mountAssembly = function (el, slider, spec, opt) {
    var h = { failed: !MY.webgl() || !window.ND }, a;
    var art = document.createElement('div'); art.className = 'nd-still'; art.innerHTML = MY.patternThumb(spec.draft, spec.look || spec.fabric.look); el.innerHTML = ''; el.appendChild(art);
    if (h.failed) {
      h.stops = function () { return []; }; h.playing = function () { return false; }; h.select = h.play = h.turn = h.destroy = function () {}; return h;
    }
    function tell(name, v) { if (h[name]) h[name](v); }
    a = MY.Assembly(el, spec, { loop: opt.loop, autoplay: false,
      onTick: function (t) { slider.value = Math.round(t * 1000); },
      onStep: function (k) { tell('onStepPy', k); }, onPick: function (p) { tell('onPickPy', p); }, onPlay: function (on) { tell('onPlayPy', on); } });
    function slide() { a.seek(slider.value / 1000); }
    slider.value = 0; slider.addEventListener('input', slide);
    ['play', 'playing', 'select', 'turn', 'stops', 'step', 't', 'ready', 'seek'].forEach(function (k) { h[k] = a[k]; });
    h.destroy = function () { slider.removeEventListener('input', slide); a.destroy(); };
    if (opt.autoplay && !ND.calm()) a.play();
    window.MY_ASSEMBLY = h;
    return h;
  };
})();

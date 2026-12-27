/* Make Your Own Clothes: try the hard part in paper first. Only the piece of the pattern that is hard to get right (the
   sleeve head, the neck, the crotch curve), cropped to a few pages, with what to look at on the body. The answers become
   ordinary fit changes (my-fit.js), so the whole pattern is redrafted, not just the paper.
   MY.cropPiece(pc, box)       a piece cut off at a box; the cut-off edges carry no seam allowance and no notches
   MY.mockParts(pr)            -> JSON [{key, title, why, pages}] for this garment
   MY.mockView(pr, part, paper)-> JSON {svg, pages, steps, asks: [{id, ask, look, answers: [[label, phrase]], tip}]}
   MY.mockPrint(pr, part, paper) */
(function () {
  var MY = window.MY, G = MY.g, esc = UI.esc;

  MY.cropPiece = function (pc, box) {
    var pts = [], n = pc.nodes.length, sizes = {};
    for (var i = 0; i < n; i++) {
      var s = pc.segs[i], q = G.segSample(pc, i, 0.4);
      sizes[s.name] = (sizes[s.name] || 0) + q.length - 1;
      for (var k = 0; k < q.length - 1; k++) pts.push({ x: q[k].x, y: q[k].y, seg: s });
    }
    [['x', box.x0, 1], ['x', box.x1, -1], ['y', box.y0, 1], ['y', box.y1, -1]].forEach(function (e) {   // one straight cut at a time
      if (e[1] == null || !isFinite(e[1])) return;
      var out = [], ax = e[0], inn = function (p) { return (p[ax] - e[1]) * e[2] >= -1e-9; };
      pts.forEach(function (p, i) {
        var r = pts[(i + 1) % pts.length], a = inn(p), b = inn(r);
        if (a) out.push(p);
        if (a !== b) { var t = (e[1] - p[ax]) / (r[ax] - p[ax]), c = { x: p.x + (r.x - p.x) * t, y: p.y + (r.y - p.y) * t, seg: a ? null : p.seg }; out.push(c); }
      });
      pts = out;
    });
    if (pts.length < 3) return null;
    var left = {}; pts.forEach(function (p) { if (p.seg) left[p.seg.name] = (left[p.seg.name] || 0) + 1; });
    var o = JSON.parse(JSON.stringify(pc));
    o.nodes = pts.map(function (p) { return { x: p.x, y: p.y, ci: null, co: null }; });
    o.segs = pts.map(function (p) {
      if (!p.seg) return { name: 'mock', sa: 0 };
      var c = JSON.parse(JSON.stringify(p.seg)); if (left[c.name] < sizes[c.name]) c.name = 'mock-' + c.name;   // cut short: its notches would land in the wrong place
      return c;
    });
    o.cropped = pts.some(function (p) { return !p.seg; }); delete o.marks;
    if (o.grain) { var b = G.bbox(pts), gx = MY.clamp((o.grain[0] + o.grain[2]) / 2, b.x0 + 2, b.x1 - 2), y0 = Math.max(Math.min(o.grain[1], o.grain[3]), b.y0 + b.h * 0.3), y1 = Math.min(Math.max(o.grain[1], o.grain[3]), b.y1 - 2);
      if (Math.abs(o.grain[2] - o.grain[0]) < 0.01 && y1 - y0 > 3) o.grain = [gx, y0, gx, y1]; else o.grain = null; }
    return o;
  };
  function segBox(pc, re) {
    var pts = []; pc.segs.forEach(function (s, i) { if (re.test(s.name)) pts = pts.concat(G.segSample(pc, i, 0.5)); });
    return pts.length ? G.bbox(pts) : null;
  }
  var PARTS = {
    sleeve: { title: 'The sleeve head', why: 'Where the sleeve meets the shoulder: the most difficult curve in a garment.',
      has: function (dr) { return dr.pieces.some(function (p) { return p.id === 'sleeve' && p.segs.some(function (s) { return s.name === 'capF'; }); }); },
      cut: function (pc) {
        if (pc.id === 'sleeve') { var c = segBox(pc, /^(cap|capS)/); return MY.cropPiece(pc, { y1: c.y1 + 8 }); }
        var a = segBox(pc, /^(armhole|armF|armB)$/), b = a && G.bbox(G.outline(pc, 1)); return a ? MY.cropPiece(pc, { x0: Math.max(b.x0, a.x0 - 11), y1: a.y1 + 5 }) : null;
      },
      steps: ['Print it on thin paper and crumple the pages once, then flatten them. Soft paper bends more like cloth.', 'Cut out on the solid line, snip the curves every 2 cm and tape the shoulder and the side together on the seam lines.', 'Tape the sleeve\'s underarm into a tube, then tape the sleeve into the armhole, starting at the underarm. The top is a little longer than the armhole: let it curve.', 'Pull it over one arm, over what you would wear under it, and hold the front and back where they would sit.'],
      asks: [
        { id: 'arm', ask: 'Reach forward as if to a steering wheel. What does the paper do on the upper arm?', answers: [['It bends and stays whole'], ['It pulls or tears', 'let out the upper arm {a}'], ['It stands away', 'take in the upper arm {a}']] },
        { id: 'bone', ask: 'Find the bone at the end of your shoulder. Where is the seam?', answers: [['On the bone'], ['Past it, down the arm', 'take in the shoulders {a}'], ['Short of it, towards the neck', 'let out the shoulders {a}']] },
        { id: 'pit', ask: 'Let your arm hang. Does the paper push up into the armpit?', answers: [['No, a finger fits'], ['Yes, it digs in', '', 'The width is not the trouble here: the armhole sits too high. On the cutting table, pull the lowest point of the armhole down by the amount that digs in, on the front, the back and the top of the sleeve\'s underarm seam, and check the seams panel.']] }] },
    collar: { title: 'The neck and collar', why: 'A few millimetres decide whether a collar closes.',
      has: function (dr) { return dr.pieces.some(function (p) { return /^(collar|stand)$/.test(p.id); }) || dr.pieces.filter(function (p) { return p.segs.some(function (s) { return s.name === 'neck'; }); }).length >= 2; },
      cut: function (pc) {
        if (/^(collar|stand)$/.test(pc.id)) return MY.cloneP(pc);
        if (/^(facing|sleeve|binding|band)$/.test(pc.id)) return null;
        var a = segBox(pc, /^(neck|neckV|gorge|notch)$/), sh = segBox(pc, /^shoulder$/); if (!a || !sh) return null;
        return MY.cropPiece(pc, { x1: Math.max(a.x1 + 9, sh.x0 + 9), y1: Math.max(a.y1, sh.y1) + 6 });
      },
      steps: ['Print it on thin paper and crumple the pages once, then flatten them.', 'Cut on the fold line pieces twice, or tape the paper to its mirror image, so you have the whole neck.', 'Tape the shoulders together on the seam lines, cut the neck edge along the seam line, and tape the collar or stand to it if there is one.', 'Put it on and look in a mirror, standing the way you usually do.'],
      asks: [
        { id: 'close', ask: 'Close it at the front. Can you slide one finger in?', answers: [['One finger, yes'], ['No, it chokes', 'let out the neck {a}'], ['Two or more, it gapes', 'take in the neck {a}']] },
        { id: 'lie', ask: 'Look at the shoulder line, from the neck to the arm. Does the paper lie down?', answers: [['It lies flat'], ['It lifts near the neck', '', 'Your shoulders slope more than this draft. Pin the fold away along the shoulder, nothing at the neck and all of it at the arm. Then lower the arm end of the shoulder seam by that much on the cutting table, front and back.'], ['It lifts near the arm', '', 'Your shoulders are squarer than this draft. Raise the arm end of the shoulder seam on the cutting table by the gap you see, front and back, and raise the lowest point of the armhole by the same amount.']] },
        { id: 'front', ask: 'Sit down. Does the neckline push into your throat?', answers: [['No'], ['Yes', 'let out the neck {a}']] }] },
    crotch: { title: 'The crotch curve', why: 'Trousers that fit everywhere else still pull if this curve isn\'t yours.',
      has: function (dr) { return dr.pieces.some(function (p) { return p.segs.some(function (s) { return s.name === 'crotch'; }); }); },
      cut: function (pc) {
        var a = segBox(pc, /^crotch$/), b = a && G.bbox(G.outline(pc, 1)); if (!a) return null;
        var left = Math.abs(a.x0 - b.x0) < Math.abs(b.x1 - a.x1); return MY.cropPiece(pc, left ? { x1: a.x1 + 10, y1: a.y1 + 5 } : { x0: a.x0 - 10, y1: a.y1 + 5 });
      },
      steps: ['Print it on thin paper and crumple the pages once, then flatten them.', 'Cut the curved edge on the seam line, not on the cutting line. Leave the other edges as they are.', 'Tape the front to the back along the short inside leg seam. You have one long U.', 'Wear close-fitting underwear or leggings. Pass the U between your legs and hold the front and the back up at your waist.'],
      asks: [
        { id: 'depth', ask: 'Hold both ends at your waist and stand. What happens at the lowest point?', answers: [['It just touches'], ['It pulls up into the body', 'let out the rise {a}'], ['It hangs below', 'take in the rise {a}']] },
        { id: 'sit', ask: 'Sit on a hard chair, still holding the back. Does the back edge stay at your waist?', answers: [['It stays, or slips a finger\'s width'], ['It is dragged well down', 'let out the rise {a}']] },
        { id: 'thigh', ask: 'Look at the inside of the leg. Is there room between the paper and your thigh?', answers: [['A little'], ['None, it presses', 'let out the thigh {a}'], ['A lot, it folds', 'take in the thigh {a}']] }] }
  };
  MY.MOCK = PARTS;
  function build(pr, part) {
    var dr = MY.draftProject(pr), p = PARTS[part]; if (!p || !p.has(dr)) return null;
    var pcs = dr.pieces.map(function (pc) { var q = p.cut(pc); if (q) { q.use = { cloth: MY.pieceUse(pc).cloth }; } return q; }).filter(Boolean);
    return pcs.length ? { pieces: pcs, seams: [], steps: [], pat: Object.assign({}, dr.pat, { name: p.title + ' in paper' }) } : null;
  }
  MY.mockDraft = build;
  function sa(pr, dr) { return pr.sa != null ? pr.sa : dr.pat.sa; }
  MY.mockParts = function (pr) {
    return JSON.stringify(Object.keys(PARTS).map(function (k) { var d = build(pr, k); return d ? { key: k, title: PARTS[k].title, why: PARTS[k].why, pages: MY.printInfo(d, sa(pr, d), 'a4').pages, done: (pr.mock || {})[k] || '' } : null; }).filter(Boolean));
  };
  MY.mockView = function (pr, part, paper) {
    var d = build(pr, part); if (!d) return JSON.stringify({ ok: false });
    var s = sa(pr, d), x = 0, H = 0, items = d.pieces.map(function (pc) { var b = G.bbox(MY.cutLine(pc, s)), it = { pc: pc, x: x - b.x0, b: b }; x += b.w + 4; H = Math.max(H, b.h); return it; });
    var svg = '<svg class="mk-svg" viewBox="-1 -1 ' + (x - 2).toFixed(1) + ' ' + (H + 2).toFixed(1) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + esc(PARTS[part].title) + ', cropped">' + MY.svgDefs() +
      items.map(function (it) { return '<g transform="translate(' + it.x.toFixed(2) + ' ' + (-it.b.y0).toFixed(2) + ')">' + MY.pieceSvg(it.pc, { sa: s, fill: 'var(--c-surface)', stroke: 'currentColor', lw: Math.max(0.1, x / 700) }) + '</g>'; }).join('') + '</svg>';
    return JSON.stringify({ ok: true, svg: svg, title: PARTS[part].title, why: PARTS[part].why, pages: MY.printInfo(d, s, paper).pages, whole: MY.printInfo(MY.draftProject(pr), s, paper).pages, steps: PARTS[part].steps, asks: PARTS[part].asks });
  };
  MY.mockPrint = function (pr, part, paper) { var d = build(pr, part); if (d) MY.printPattern(d, pr, sa(pr, d), paper); };
})();

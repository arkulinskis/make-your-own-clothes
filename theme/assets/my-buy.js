/* Make Your Own Clothes: what to buy. The amounts come from the real cutting layout of the garment at the person's own
   size (MY.layout in my-draw.js), so a longer hem, a wider cloth or a one-way print changes them.
   MY.buyPlan(pr, o) -> {ok, big, both, how, over, svg, turns, rows: [{key, name, qty, why}]}
     o: {width, mode, oneway (null = what the cloth is), repeat (cm), shrink (% or null = the cloth's upper figure)}
   Thread: cm of thread for each cm of seam, from the Coats thread consumption table (stitch 301 lockstitch 2.5,
   stitch 304 zigzag 7.0), plus their 15 % for ends and mistakes. */
(function () {
  var MY = window.MY, G = MY.g, esc = UI.esc;
  var LOCK = 2.5, ZIG = 7, WASTE = 1.15;
  function up(cm, step) { return Math.ceil(cm / step - 1e-6) * step; }
  function both(cm) { return (Math.ceil(cm / 10 - 1e-6) / 10).toFixed(1) + ' m (' + MY.yards(cm) + ')'; }
  function small(cm) { return up(cm, 5) + ' cm (' + MY.round(up(cm / 2.54, 0.5), 1) + ' in)'; }
  MY.bothLengths = both;

  /* the length of every raw edge, and what sewing it takes */
  MY.threadPlan = function (dr) {
    var edge = 0;
    dr.pieces.forEach(function (pc) {
      var one = 0, u = MY.pieceUse(pc), full = MY.unfold(pc); full.segs.forEach(function (s, i) { if (!s.fold) one += G.segLen(full, i); });
      edge += one * (u.cloth + u.lining);
    });
    var seams = edge / 2;   // two edges make a seam; a hem is one edge, sewn once and turned
    return { seams: seams, plain: seams * LOCK * WASTE, zigzag: edge * ZIG * WASTE };
  };
  function amount(dr, width, sa, what, shrink) {   // an unseen cloth: turned any way, a single layer or folded, whichever is shorter
    var l = MY.layout(dr, width, 'auto', sa, false, { what: what, edge: 1 });
    return l.placed.length ? { cm: (l.length + 5) / (1 - shrink / 100), fits: l.fits } : null;
  }
  MY.buyPlan = function (pr, o) {
    o = o || {};
    var dr = MY.draftProject(pr), pat = dr.pat || {}, fab = MY.fabric(pr.fabric), sa = pr.sa != null ? pr.sa : (pat.sa || 1.5), m = pr.m || MY.sizeMeasures(pr.figure || 'straight', pr.size || 'M');
    if (!dr.pieces.length) return JSON.stringify({ ok: false });
    var width = MY.clamp(+o.width || 150, 50, 320), nap = o.oneway == null ? !!fab.nap : !!o.oneway, shrink = o.shrink == null || o.shrink === '' ? fab.shrink[1] : MY.clamp(+o.shrink || 0, 0, 30), repeat = MY.clamp(+o.repeat || 0, 0, 120);
    var lay = MY.layout(dr, width, o.mode || 'auto', sa, nap, { repeat: repeat }), buy = MY.buyLength(lay, fab, shrink), over = '';
    if (!lay.fits) {
      var wide = lay.placed.filter(function (p) { return p.over; }).map(function (p) { return p.item.label; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      over = wide.join(' and ') + (wide.length > 1 ? ' are' : ' is') + ' wider than this cloth.';
      var w2 = [112, 140, 150, 160, 180, 240, 280].filter(function (w) { return w > width && MY.layout(dr, w, 'auto', sa, nap).fits; })[0];
      var lo = (pat.opts || []).filter(function (x) { return x.key === 'length' && x.type !== 'choice'; })[0], now = dr.o && lo ? +dr.o.length : 0;
      if (lo) for (var L = Math.floor(now) - 1; L >= lo.min; L--) {
        if (MY.layout(MY.draftProject(Object.assign({}, pr, { opts: Object.assign({}, pr.opts, { length: L }) })), width, 'auto', sa, nap).fits) { over += ' The longest that fits is ' + MY.len(L) + ' instead of ' + MY.len(now) + '.'; break; }
      }
      if (w2) over += ' It would fit on cloth ' + w2 + ' cm wide.';
      else if (!/longest/.test(over)) over += ' Cut it in two parts with a seam between them.';
    }
    var th = MY.threadPlan(dr), rows = [], turned = lay.placed.filter(function (p) { return p.item.up === false; }).length;
    rows.push({ key: 'cloth', name: fab.name, qty: over ? 'see the note' : both(buy.cm), why: width + ' cm wide (' + Math.round(width / 2.54) + ' in)' + (nap ? ', one way up' : '') + (repeat ? ', pattern matched every ' + MY.len(repeat) : '') });
    var lin = amount(dr, 140, sa, 'lining', 3); if (lin) rows.push({ key: 'lining', name: 'Lining', qty: both(lin.cm), why: '140 cm wide. Cupro breathes best.' });
    var fuse = amount(dr, 90, sa, 'fuse', 0); if (fuse) rows.push({ key: 'fuse', name: 'Fusible interfacing', qty: both(fuse.cm), why: '90 cm wide. For ' + dr.pieces.filter(function (pc) { return MY.pieceUse(pc).fuse; }).map(function (pc) { return pc.name.toLowerCase(); }).join(', ') + '.' });
    var spools = function (cm) { var n = Math.ceil(cm / 10000); return n + (n > 1 ? ' spools' : ' spool') + ' of 100 m'; };
    rows.push({ key: 'thread', name: 'Thread', qty: spools(th.plain + th.zigzag), why: 'About ' + up(th.plain / 100, 5) + ' m for the seams and ' + up(th.zigzag / 100, 5) + ' m to zigzag the raw edges. An overlocker uses its own cones.' });
    if (pr.pattern === 'trousers') rows.push({ key: 'elastic', name: 'Elastic, 3 cm wide', qty: small(m.waist + 4), why: 'Your waist and an overlap. Try it on before you stitch the ends.' });
    if (dr.o && dr.o.waist === 'elastic') rows.push({ key: 'elastic', name: 'Elastic, 2.5 cm wide', qty: small(m.waist + 4), why: 'Your waist and an overlap.' });
    var hems = dr.pieces.filter(function (pc) { return pc.id === 'binding'; })[0];
    var skip = /interfacing|^lining|lining:|thread|^elastic|^calico|hair canvas/i;
    (pat.notions || []).forEach(function (n, i) {
      if (/hair canvas/i.test(n)) n = 'Optional: hair canvas for the fronts, instead of the fusible'; else if (/needle/i.test(n) && !/twin/i.test(n)) return; else if (skip.test(n) && !/^optional|buttonholes|rib knit/i.test(n)) return;
      if (dr.o && dr.o.waist === 'elastic' && /zip/i.test(n)) return;
      n = n.replace(/ \(or 2\.5 cm elastic\)/, '');
      var opt = /^optional: /i.test(n), t = n.replace(/^optional: /i, '');
      rows.push({ key: 'n' + i + '-' + t.slice(0, 12).toLowerCase().replace(/[^a-z]+/g, ''), name: t.charAt(0).toUpperCase() + t.slice(1), qty: opt ? 'if you like' : '', why: hems && /bias/i.test(t) ? 'Cutting your own? It is in the layout already.' : '' });
    });
    if (fab.needle) rows.push({ key: 'needle', name: 'Machine needle: ' + fab.needle, qty: '1, and a spare', why: '' });
    return JSON.stringify({ ok: true, big: over ? '' : MY.units() === 'in' ? MY.yards(buy.cm) : (Math.ceil(buy.cm / 10 - 1e-6) / 10).toFixed(1) + ' m', both: over ? '' : MY.units() === 'in' ? (Math.ceil(buy.cm / 10 - 1e-6) / 10).toFixed(1) + ' m' : MY.yards(buy.cm),
      how: over ? '' : MY.len(lay.length, 0) + ' for the pieces, ' + MY.len(10, 0) + ' to straighten the ends, and ' + MY.round(shrink, 1) + '% that the first wash can take.' + (turned ? ' ' + turned + (turned > 1 ? ' pieces lie' : ' piece lies') + ' head to foot to save cloth: not for a one-way print.' : nap ? ' Every piece lies the same way up.' : ''),
      over: over, mode: lay.mode, width: width, oneway: nap, repeat: repeat, shrink: shrink, cloth: fab.name, title: pat.name || 'Your own pattern',
      svg: MY.layoutSvg(lay, MY.look(pr)), rows: rows });
  };
  MY.copyText = function (text) {   // true when it is on the clipboard
    var t = document.createElement('textarea'), was = document.activeElement, ok = false; t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:-999px';
    document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); if (was && was.focus) was.focus();
    return ok;
  };
  /* the list as plain text for a phone, and as a printed page */
  MY.buyText = function (planJson, have) {
    var p = JSON.parse(planJson); have = have || [];
    return p.title + '\n' + p.rows.map(function (r) { return (have.indexOf(r.key) >= 0 ? '[x] ' : '[ ] ') + r.name + (r.qty ? ': ' + r.qty : '') + (r.why ? ' (' + r.why.replace(/\.$/, '') + ')' : ''); }).join('\n');
  };
  MY.buyPrint = function (planJson, have, size) {
    var p = JSON.parse(planJson); have = have || [];
    MY.printSheet('<h1>' + esc(p.title) + ': what to buy</h1><p>' + esc(size || '') + (p.over ? ' ' + esc(p.over) : '') + '</p><table class="pr-buy">' + p.rows.map(function (r) {
      return '<tr><td>' + (have.indexOf(r.key) >= 0 ? '☑' : '☐') + '</td><td><b>' + esc(r.name) + '</b>' + (r.why ? '<br>' + esc(r.why) : '') + '</td><td>' + esc(r.qty) + '</td></tr>';
    }).join('') + '</table><p>' + esc(p.how) + '</p><div class="pr-art">' + p.svg + '</div>');
  };
})();

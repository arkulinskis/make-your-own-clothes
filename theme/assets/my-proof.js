/* my-proof.js: dated measurements and photos for the fit gallery.
   MY.sizeDiff(a, b)          what changed between two sets of measurements, in M_FIELDS order (half a centimetre and up)
   MY.remake(pr, d, keep)     a NEW garment from an old one at the measurements `d`; the old one is never touched
   MY.testGarments(d)         three patterns worth sewing first, with the room the draft leaves: computed, not worn
   MY.proofEditor(node, say)  crop a photo and cover parts of it, on this device; only result() ever leaves it
   MY.kitPicture(...)         a downloadable picture of a pattern in a standard size, marked as computed */
(function () {
  'use strict';
  var MY = window.MY;
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  /* ------------------------------------------------------------------ measurements by date */
  MY.sizeDiff = function (a, b) {
    return MY.M_FIELDS.filter(function (f) { return a && b && isFinite(a[f[0]]) && isFinite(b[f[0]]) && a[f[0]] && b[f[0]] && Math.abs(b[f[0]] - a[f[0]]) >= 0.5; })
      .map(function (f) { return { key: f[0], label: f[1], cm: MY.round(b[f[0]] - a[f[0]], 1) }; });
  };
  MY.sizeDiffText = function (a, b) {
    return MY.sizeDiff(a, b).map(function (x) { return x.label.toLowerCase() + ' ' + (x.cm > 0 ? '+' : '\u2212') + MY.len(Math.abs(x.cm)); }).join(' \u00b7 ');
  };
  MY.numbersHtml = function (m) {
    return '<dl class="sz-nums">' + MY.M_FIELDS.filter(function (f) { return m && m[f[0]]; }).map(function (f) { return '<div><dt>' + UI.esc(f[1]) + '</dt><dd>' + UI.esc(MY.len(m[f[0]])) + '</dd></div>'; }).join('') + '</dl>';
  };

  /* pieces redrawn point by point are frozen at their old size and would no longer meet their neighbours: they come back
     as drafted. Offsets, options and typed fit changes are redrafted; "match my favourite" was worked out for the old size. */
  MY.remake = function (old, d, keep) {
    var pr = copy(old), lost = [], dr = null;
    try { dr = MY.draftProject(copy(old)); } catch (e) { dr = null; }
    Object.keys(pr.edits || {}).forEach(function (id) {
      if (pr.edits[id] && pr.edits[id].mode === 'full') {
        var pc = dr && dr.pieces.filter(function (p) { return p.id === id; })[0];
        lost.push(pc ? pc.name : id); delete pr.edits[id];
      }
    });
    if (lost.length) pr.extraSeams = [];
    var liked = (pr.fit || []).filter(function (f) { return /^lk/.test(f.id || ''); }).length;
    pr.fit = keep ? (pr.fit || []).filter(function (f) { return !/^lk/.test(f.id || ''); }) : [];
    ['mock', 'layout', 'like', 'owner', 'admired', 'admired_by_me', 'mine', 'demo', 'updated'].forEach(function (k) { delete pr[k]; });
    pr.pid = MY.uid(); pr.code = MY.codename(); pr.from_pid = old.pid; pr.made_for = d.name || '';
    pr.figure = d.figure; pr.size = d.size; pr.m = copy(d.m);
    pr.progress = { done: [] }; pr.status = 'drafting'; pr.shared = false; pr.created = new Date().toISOString();
    return { project: pr, redrawn: lost, liked: liked > 0 };
  };

  /* ------------------------------------------------------------------ what the draft leaves, before anybody has worn it */
  var TESTS = [['tee', ['chest', 'length']], ['aline', ['waist', 'hip']], ['trousers', ['waist', 'hip']]];
  MY.testGarments = function (d) {
    return TESTS.filter(function (t) { return MY.PATTERNS[t[0]]; }).map(function (t) {
      var pat = MY.PATTERNS[t[0]], rows = ['S', 'M', 'XL', 'you'].map(function (s) {
        var m = s === 'you' ? d.m : MY.sizeMeasures(d.figure, s), done = {};
        MY.finished({ pattern: t[0], figure: d.figure, size: s === 'you' ? 'custom' : s, m: m, opts: MY.defaultOpts(pat) }).forEach(function (r) { done[r.key] = r.value; });
        return '<tr><th scope="row">' + (s === 'you' ? 'Your numbers' : 'Size ' + s) + '</th>' + t[1].map(function (k) {
          return done[k] == null ? '<td>\u2013</td>' : '<td>' + (k === 'length' ? UI.esc(MY.len(done[k])) : UI.esc(MY.len(2 * done[k])) + ' <small>on ' + UI.esc(MY.len(m[k])) + '</small>') + '</td>';
        }).join('') + '</tr>';
      }).join('');
      return { key: t[0], name: pat.name, time: pat.time, table: '<table class="pf-table"><caption>Computed from the draft, not worn by anybody</caption><thead><tr><th scope="col">Garment on body</th>' +
        t[1].map(function (k) { return '<th scope="col">' + k.charAt(0).toUpperCase() + k.slice(1) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table>' };
    });
  };
  MY.testGarmentsJson = function (d) { return JSON.stringify(MY.testGarments(d)); };

  /* ------------------------------------------------------------------ the photo editor */
  var INK = '#2d2926', LONG = 1200, SHORT = 200;
  MY.proofEditor = function (node, say) {
    var cv = document.createElement('canvas'), x = cv.getContext('2d'), im = null, crop, boxes, drag = null, sel = -1;
    cv.className = 'pf-canvas'; cv.tabIndex = 0; cv.setAttribute('role', 'application');
    cv.setAttribute('aria-label', 'Your photo. Drag to cover a part. With the keyboard: press Enter to add a cover, arrow keys to move it, Shift and arrow keys to size it, Delete to remove it.');
    node.innerHTML = ''; node.appendChild(cv);
    function draw() {
      if (!im) return;
      x.drawImage(im, 0, 0, cv.width, cv.height);
      boxes.concat(drag ? [drag] : []).forEach(function (b, i) {
        x.fillStyle = INK; x.fillRect(b.x * cv.width, b.y * cv.height, b.w * cv.width, b.h * cv.height);
        if (i === sel) { x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(b.x * cv.width + 3, b.y * cv.height + 3, b.w * cv.width - 6, b.h * cv.height - 6); }
      });
      x.fillStyle = 'rgba(255,248,235,.82)';
      var l = crop.left * cv.width, r = (1 - crop.right) * cv.width, t = crop.top * cv.height, b = (1 - crop.bottom) * cv.height;
      x.fillRect(0, 0, cv.width, t); x.fillRect(0, b, cv.width, cv.height - b); x.fillRect(0, t, l, b - t); x.fillRect(r, t, cv.width - r, b - t);
      x.strokeStyle = '#9a3b2f'; x.lineWidth = 3; x.strokeRect(l, t, r - l, b - t);
    }
    function at(e) { var q = cv.getBoundingClientRect(); return [MY.clamp((e.clientX - q.left) / q.width, 0, 1), MY.clamp((e.clientY - q.top) / q.height, 0, 1)]; }
    function changed() { draw(); say(boxes.length); }
    var from = null;
    cv.addEventListener('pointerdown', function (e) { if (!im || e.button) return; from = at(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); cv.focus(); });
    cv.addEventListener('pointermove', function (e) {
      if (!from) return; var p = at(e);
      drag = { x: Math.min(p[0], from[0]), y: Math.min(p[1], from[1]), w: Math.abs(p[0] - from[0]), h: Math.abs(p[1] - from[1]) }; draw();
    });
    function up() { if (drag && drag.w > 0.015 && drag.h > 0.015) { boxes.push(drag); sel = boxes.length - 1; } drag = null; from = null; if (im) changed(); }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', function () { drag = null; from = null; draw(); });
    cv.addEventListener('keydown', function (e) {
      if (!im) return;
      var b = boxes[sel], s = 0.02, k = e.key;
      if (k === 'Enter') { api.add(); e.preventDefault(); return; }
      if (!b) return;
      if (k === 'Delete' || k === 'Backspace') { boxes.splice(sel, 1); sel = boxes.length - 1; changed(); e.preventDefault(); return; }
      var dx = k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, dy = k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0;
      if (!dx && !dy) return;
      if (e.shiftKey) { b.w = MY.clamp(b.w + dx, 0.02, 1 - b.x); b.h = MY.clamp(b.h + dy, 0.02, 1 - b.y); }
      else { b.x = MY.clamp(b.x + dx, 0, 1 - b.w); b.y = MY.clamp(b.y + dy, 0, 1 - b.h); }
      changed(); e.preventDefault();
    });
    var api = {
      load: function (file) {
        return new Promise(function (res, rej) {
          var u = URL.createObjectURL(file), i = new Image();
          i.onload = function () {
            URL.revokeObjectURL(u);
            if (Math.min(i.width, i.height) < SHORT) { rej(new Error('That picture is too small: it needs at least 200 pixels each way.')); return; }
            im = i; crop = { top: 0, bottom: 0, left: 0, right: 0 }; boxes = []; sel = -1;
            var k = Math.min(1, 900 / Math.max(i.width, i.height)); cv.width = Math.round(i.width * k); cv.height = Math.round(i.height * k); changed(); res(true);
          };
          i.onerror = function () { URL.revokeObjectURL(u); rej(new Error('That picture could not be read. Try a JPEG or PNG.')); };
          i.src = u;
        });
      },
      crop: function (side, pct) { if (im) { crop[side] = MY.clamp(pct / 100, 0, 0.45); draw(); } },
      add: function () { if (im) { boxes.push({ x: 0.36, y: Math.max(0.03, crop.top), w: 0.28, h: 0.16 }); sel = boxes.length - 1; changed(); } },
      undo: function () { if (im) { boxes.pop(); sel = boxes.length - 1; changed(); } },
      /* a new picture is painted from the pixels inside the crop: no place, no camera, nothing under the covers */
      result: function () {
        if (!im) return '';
        var W = im.width, H = im.height, sx = crop.left * W, sy = crop.top * H, sw = W * (1 - crop.left - crop.right), sh = H * (1 - crop.top - crop.bottom);
        var k = Math.min(1, LONG / Math.max(sw, sh)); k = Math.max(k, SHORT / Math.min(sw, sh));
        var o = document.createElement('canvas'), q = o.getContext('2d'); o.width = Math.round(sw * k); o.height = Math.round(sh * k);
        if (Math.max(o.width, o.height) > 2400) return '';
        q.fillStyle = '#fff'; q.fillRect(0, 0, o.width, o.height); q.drawImage(im, sx, sy, sw, sh, 0, 0, o.width, o.height); q.fillStyle = INK;
        boxes.forEach(function (b) { q.fillRect(Math.floor((b.x * W - sx) * k), Math.floor((b.y * H - sy) * k), Math.ceil(b.w * W * k) + 1, Math.ceil(b.h * H * k) + 1); });
        return o.toDataURL('image/jpeg', 0.85);
      }
    };
    return api;
  };

  /* ------------------------------------------------------------------ pictures for an article */
  function strip(img, w, h, words, name) {
    var c = document.createElement('canvas'), q = c.getContext('2d'), bar = Math.round(w * 0.045); c.width = w; c.height = h + bar;
    q.fillStyle = '#f7ebd3'; q.fillRect(0, 0, w, h + bar);
    var k = Math.min(w / img.width, h / img.height); q.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
    q.fillStyle = INK; q.fillRect(0, h, w, bar); q.fillStyle = '#fff8eb'; q.font = '600 ' + Math.round(bar * 0.46) + 'px "Libre Franklin", Arial, sans-serif'; q.textBaseline = 'middle';
    q.fillText(words, bar * 0.5, h + bar / 2);
    return new Promise(function (res) { c.toBlob(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); res(b.size); }, 'image/png'); });
  }
  /* what: 'pieces' (drawn from the draft) or a data address from the 3D fitting room */
  MY.kitPicture = function (pr, what, words, name) {
    var url = what;
    if (what === 'pieces') {
      var svg = MY.thumbFor(pr, { all: true }), css = getComputedStyle(document.body);
      svg = svg.replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, function (_, v) { return css.getPropertyValue(v).trim() || INK; }).replace(/currentColor/g, INK);
      var vb = /viewBox="([^"]+)"/.exec(svg)[1].split(/\s+/).map(Number), W = 1500, H = Math.round(W * vb[3] / vb[2]);
      svg = svg.replace('<svg', '<svg width="' + W + '" height="' + H + '"'); if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { rej(new Error('The picture could not be drawn.')); }; i.src = url; })
      .then(function (i) { return strip(i, 1600, what === 'pieces' ? Math.min(1600, Math.round(1600 * i.height / i.width)) : 1200, words, name); });
  };
})();

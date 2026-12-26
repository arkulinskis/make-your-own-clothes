/* my-photos.js: fitting photos, kept on this device only (IndexedDB "myoc-fittings"). They are never uploaded: no server
   function takes a photo. MY.photos.list(pid) / add(pid, file) / note(id, text) / remove(id) return promises. */
(function () {
  'use strict';
  var MY = window.MY, db = null;
  function open() {
    if (db) return db;
    db = new Promise(function (res, rej) {
      var q = window.indexedDB.open('myoc-fittings', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('pid', 'pid'); };
      q.onsuccess = function () { res(q.result); };
      q.onerror = function () { db = null; rej(new Error('This browser does not let the page keep photos (private browsing often blocks it).')); };
    });
    return db;
  }
  function run(mode, fn) {
    return open().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('photos', mode), q = fn(t.objectStore('photos'));
        t.oncomplete = function () { res(q && q.result); };
        t.onerror = t.onabort = function () { rej(new Error('There is no room left for photos in this browser.')); };
      });
    });
  }
  MY.photos = {
    list: function (pid) {
      return run('readonly', function (s) { return s.index('pid').getAll(pid); }).then(function (a) {
        a.sort(function (x, y) { return x.at < y.at ? -1 : 1; }); return JSON.stringify(a);
      });
    },
    add: function (pid, file) {
      return new Promise(function (res, rej) {
        var u = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          var k = Math.min(1, 1100 / Math.max(im.width, im.height)), c = document.createElement('canvas');
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
          res(c.toDataURL('image/jpeg', 0.82));   // drawing it again also drops the camera's place and time data
        };
        im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('That picture could not be read.')); };
        im.src = u;
      }).then(function (url) {
        var row = { id: 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), pid: pid, at: new Date().toISOString(), note: '', url: url };
        return run('readwrite', function (s) { return s.put(row); }).then(function () { return row.id; });
      });
    },
    note: function (id, text) {
      return run('readonly', function (s) { return s.get(id); }).then(function (r) { if (!r) return; r.note = String(text || '').slice(0, 200); return run('readwrite', function (s) { return s.put(r); }); }).then(function () { return true; });
    },
    remove: function (id) { return run('readwrite', function (s) { return s.delete(id); }).then(function () { return true; }); }
  };
})();

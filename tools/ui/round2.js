/* Round 2 (27 December 2026): too tight here, sizes by date and the copy at today's size, the fit gallery from photo to
   report, a blogger's code from request to pictures. On a fresh test server. Resolves to {ok, log}. */
(async function () {
  const log = [], t0 = Date.now();
  const say = (m) => log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + m);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 20000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ');
  const byText = (sel, text) => $$(sel).find((e) => norm(e.textContent) === text);
  async function click(sel, text, ms) {
    const el = await until(() => { const e = text ? byText(sel, text) : $(sel); return e && !e.disabled ? e : null; }, sel + (text ? ' "' + text + '"' : ''), ms);
    el.scrollIntoView({ block: 'center' });
    el.click();
    return el;
  }
  function type(input, value) {
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }
  async function page(hash, ready, what, ms) {
    if (location.hash !== hash) window.UI_READY = false;  // the old page stays until the router runs
    location.hash = hash;
    await until(() => window.UI_READY && location.hash === hash && ready(), what || hash, ms || 40000);
    await sleep(300);
  }
  const ok = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); say('ok   ' + msg); };
  async function signUp(name, email) {
    await page('#auth/signup', () => $$('.au-card input').filter((i) => i.offsetParent).length >= 3, 'sign-up form');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]').filter((i) => i.offsetParent);
    type(inputs[0], name); type(inputs[1], email); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]');
    if (tick && !tick.checked) tick.click();
    await click('.anvil-role-btn-block button', 'Create account');
  }

  const vis = (s) => $$(s).filter((e) => e.offsetParent);
  const press = async (text, sel) => { const b = await until(() => vis(sel || 'button, a').find((e) => norm(e.textContent) === text && !e.disabled), 'button "' + text + '"', 25000); b.scrollIntoView({ block: 'center' }); b.click(); await sleep(250); return b; };
  const tick = (text) => { const l = vis('label, .anvil-role-app-dialog *').find((e) => e.querySelector && e.querySelector('input[type=checkbox]') && norm(e.textContent).startsWith(text)); if (!l) throw new Error('no tick box ' + text); const i = l.querySelector('input[type=checkbox]'); if (!i.checked) i.click(); };

  try {
    // ---- guest
    await page('#landing', () => $('.th svg.al'), 'too tight here', 60000);
    const first = norm($('.anvil-role-th-say').textContent);
    await press('Trousers', '.th button');
    const r = $('.th input[type=range]'); r.value = 9; r.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => norm($('.anvil-role-th-say').textContent) !== first, 'another answer');
    say('ok   landing: "' + first + '" -> "' + norm($('.anvil-role-th-say').textContent) + '"');
    await page('#measure', () => $$('.ms-fields input').length >= 13, 'measure');
    await press('Save the dossier');
    await sleep(800);
    await page('#sizes', () => $$('.sz-date').length === 1, 'a guest\'s date is kept in the browser');
    ok(/The first set/.test($('.sz-date').textContent), 'guest: the first date');
    await page('#proofs', () => $$('.pf-test').length === 3, 'fit gallery');
    ok(/No photos yet/.test($('.pf-none').textContent) && !$('.pf-img'), 'the gallery is empty and says so');
    ok($$('.pf-table caption').every((c) => /not worn/.test(c.textContent)), 'computed numbers say so');

    // ---- an account (the test server makes admin@example.com an admin)
    await page('#auth/signup', () => vis('.au-card input').length >= 3, 'sign-up form');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]').filter((i) => i.offsetParent);
    type(inputs[0], 'Rowan Test'); type(inputs[1], 'admin@example.com'); type(inputs[2], 'Hb-local-admin-Kq7-2026');
    if ($('.au-card input[type=checkbox]') && !$('.au-card input[type=checkbox]').checked) $('.au-card input[type=checkbox]').click();
    await click('.anvil-role-btn-block button', 'Create account'); await sleep(4000);
    if (location.hash !== '#wardrobe') {
      await page('#auth', () => vis('.au-card input[type=password]').length, 'sign-in form');
      type(vis('.au-card input[type=email], .au-card input[type=text]')[0], 'admin@example.com'); type(vis('.au-card input[type=password]')[0], 'Hb-local-admin-Kq7-2026');
      vis('.anvil-role-btn-block button').find((b) => /Sign in/.test(b.textContent)).click();
    }
    await until(() => location.hash === '#wardrobe' && window.UI_READY, 'signed in', 60000);
    await page('#measure', () => $$('.ms-fields input').length >= 13, 'measure');
    await press('Save the dossier'); await sleep(1500);
    await page('#buy/tee', () => $('.buy-lay svg'), 'cloth');
    await press('Begin this garment');
    await until(() => /^#studio\/p/.test(location.hash) && window.UI_READY && $('.st-canvas svg path'), 'the studio', 60000);
    const old = location.hash.split('/')[1];
    await page('#measure', () => $$('.ms-fields input').length >= 13, 'measure');
    const waist = $$('.ms-fields input')[2]; type(waist, String(parseFloat(waist.value) + 4)); await sleep(600);
    await press('Save the dossier'); await sleep(1500);
    await page('#sizes', () => $$('.sz-garment').length >= 1, 'sizes');
    ok(/Since then: waist \+4 cm/.test($('.sz-garment').textContent), 'the garment says what changed: ' + norm($('.sz-garment').textContent).slice(0, 120));
    await press("Copy at today's size", '.sz-garment button');
    await until(() => /^#studio\/p/.test(location.hash) && location.hash.split('/')[1] !== old && window.UI_READY && $('.st-canvas svg path'), 'the copy in the studio', 60000);
    say('ok   copied at today\'s size');

    // ---- the fit gallery: add, look at it, show it
    await page('#proofs', () => $$('.pf-test').length === 3, 'fit gallery');
    await press('Show yours');
    await until(() => $('.pf-dialog input[type=file]'), 'the dialog');
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const x = c.getContext('2d');
    x.fillStyle = '#9db4c0'; x.fillRect(0, 0, 900, 1200); x.fillStyle = '#5c4742'; x.fillRect(250, 330, 400, 620); x.fillStyle = '#ff0000'; x.beginPath(); x.arc(450, 210, 110, 0, 7); x.fill();
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9)), dt = new DataTransfer(); dt.items.add(new File([blob], 'me.jpg', { type: 'image/jpeg' }));
    const fi = $('.pf-dialog input[type=file]'); fi.files = dt.files; fi.dispatchEvent(new Event('change', { bubbles: true }));
    const cv = await until(() => $('.pf-canvas') && $('.pf-canvas').width > 300 && $('.pf-canvas'), 'the photo editor');
    await sleep(500);
    const q = cv.getBoundingClientRect(), pt = (t, a, b) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: q.left + a * q.width, clientY: q.top + b * q.height }));
    try { pt('pointerdown', 0.33, 0.06); } catch (e) {} pt('pointermove', 0.67, 0.28); pt('pointerup', 0.67, 0.28);
    await until(() => /1 part covered/.test($('.pf-dialog').textContent), 'a cover by dragging');
    window.R2_DIALOG = true;
    await press('After some changes', '.pf-dialog button');
    const ta = vis('.pf-dialog textarea'); type(ta[0], 'The shoulders sit well and the hem is level.'); type(ta[1], 'The neck stood away until I took in 1 cm.');
    await press('Send to the shop', '.pf-dialog button');
    ok(/cover or trim off faces/.test($('.pf-dialog').textContent), 'it asks for the face first');
    tick('No face'); await press('Send to the shop', '.pf-dialog button');
    ok(/Tick the last box/.test($('.pf-dialog').textContent), 'nothing is sent without a yes');
    tick('Yes, show'); await press('Send to the shop', '.pf-dialog button');
    await until(() => !$('.pf-dialog') && $('.pf-card'), 'sent', 60000);
    ok(/hasn't looked/.test($('.pf-card').textContent) && $('.pf-none').offsetParent, 'it waits, and the gallery is still empty for others');
    ok(/\d0 to \d+0 cm/.test($('.pf-card').textContent), 'ranges, not numbers: ' + norm($('.pf-card').textContent).slice(0, 200));
    const im = await until(() => { const i = $('.pf-card img'); return i && i.naturalWidth && i; }, 'my own photo');
    const t = document.createElement('canvas'); t.width = im.naturalWidth; t.height = im.naturalHeight; t.getContext('2d').drawImage(im, 0, 0);
    const px = t.getContext('2d').getImageData(0, 0, t.width, t.height).data; let red = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] < 60) red++;
    ok(red === 0, 'the covered face is not in the picture (' + im.naturalWidth + ' x ' + im.naturalHeight + ')');
    await page('#admin/proofs', () => $('.pf-admin img'), 'admin photos');
    await press('Show it', '.pf-admin button'); await until(() => /Shown/.test($('.pf-admin').textContent), 'shown', 30000);
    await page('#proofs', () => $$('.pf-card').length === 2, 'live');
    const live = $$('.pf-card')[1].querySelector('img'); live.scrollIntoView(); await until(() => live.naturalWidth > 100, 'the photo from its web address');
    window.R2 = { photo: live.src };
    await press('Report', '.pf-card button');
    await until(() => $('.pf-dialog'), 'report dialog'); await press("It's me, and I don't want it here", '.pf-dialog button'); await press('Send the report', '.pf-dialog button');
    await until(() => !$('.pf-dialog') && $$('.pf-card').length === 1, 'hidden at once', 30000);
    ok((await fetch(window.R2.photo)).status === 404, 'its address stops working at once');
    await page('#admin/proofs', () => /Reported/.test(($('.pf-admin') || {}).textContent || ''), 'the report');
    await press('Show it', '.pf-admin button'); await sleep(1500);

    // ---- a blogger's code
    await page('#bloggers', () => vis('.kt-grid input').length >= 2, 'bloggers');
    const f = vis('.kt-grid input[type=text], .kt-grid input:not([type])'); type(f[0], 'A test blog'); type(f[1], 'https://example.com/sewing'); type(vis('.kt-grid textarea')[0], 'A test of the whole path.');
    await press('Ask the shop'); await until(() => /Waiting for the shop/.test(($('.kt-row') || {}).textContent || ''), 'asked', 30000);
    await page('#admin/kits', () => $('.kt-host'), 'admin codes');
    await press('Make a code'); await until(() => /code [2-9A-Z]{4}-/.test($('.kt-host').textContent), 'a code', 30000);
    await page('#bloggers', () => $('.anvil-role-kt-codetext'), 'my code');
    const code = norm($('.anvil-role-kt-codetext').textContent);
    window.SEED = Object.assign(window.SEED || {}, { kit: '#kit/' + code, old: old });
    await page('#kit/' + code, () => $('.kt-3d canvas') && $('.kt-grid svg'), 'the readers\' page', 60000);
    ok(/Pictures for your article/.test(document.body.textContent), 'the blogger sees the pictures');
    let saved = []; const make = URL.createObjectURL; URL.createObjectURL = (b) => { saved.push(b.size + ' ' + b.type); return make.call(URL, b); };
    await sleep(6000); await press('The garment in 3D'); await until(() => saved.length === 1, 'the 3D picture'); await press('The pieces'); await until(() => saved.length === 2, 'the drawing');
    URL.createObjectURL = make; ok(saved.every((s) => parseInt(s, 10) > 20000 && /png/.test(s)), 'two pictures saved: ' + saved.join(', '));
    log.push('PASSED');
    return { ok: true, log };
  } catch (e) {
    log.push(String(e && e.message || e));
    return { ok: false, log, at: location.hash, dialog: norm(($('.modal-body') || {}).textContent).slice(0, 300) };
  }
})();

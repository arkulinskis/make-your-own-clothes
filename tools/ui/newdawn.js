/* The New Dawn round of 25 December 2026: the landing scene, the beginner's route, Match a favourite, flat to finished,
   the copy-shop sheets, the people I sew for and the fitting photos. Resolves to a log; "FAILED" anywhere is a failure. */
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

  try {
    // ---- guest: the landing scene
    await page('#landing', () => $('.as-stage canvas'), 'the landing scene', 60000);
    await until(() => window.MY_ASSEMBLY && window.MY_ASSEMBLY.ready(), 'the scene is built', 60000);
    ok($$('.as-stage canvas').length === 1, 'one canvas on the landing page');
    if (byText('.as-bar button', 'Pause')) await click('.as-bar button', 'Pause');
    const at = window.MY_ASSEMBLY.t(); await sleep(700);
    ok(Math.abs(window.MY_ASSEMBLY.t() - at) < 1e-6, 'pause stops it');
    await click('.as-pick button', 'Sleeve');
    ok(/joins/.test($('.as-info').textContent), 'a piece says what it joins: ' + norm($('.as-info').textContent).slice(0, 110));
    const sl = $('.as-slide input'); sl.value = 1000; sl.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => /^\d+ of \d+\./.test(norm($('.as-now').textContent)), 'the last sewing step is named', 30000);

    // ---- the route, then a T-shirt matched to a favourite
    await page('#patterns', () => $$('.rt').length === 5, 'the route');
    ok($$('.rt.next').length === 1, 'one garment is next');
    $$('.pa-card').find((c) => /T-shirt/.test(c.textContent)).querySelector('.anvil-role-ic-scissors button').click();
    await until(() => /^#studio\/p/.test(location.hash) && window.UI_READY && $('.st-canvas svg path'), 'the studio', 60000);
    const pid = location.hash.split('/')[1], pr = () => window.MY.projects.localGet(pid) || {};
    await page('#studio/' + pid + '/like', () => $$('.lk-row').length > 4, 'match a favourite');
    const box = () => $$('.lk-row input')[0], shown = () => parseFloat($$('.anvil-role-lk-v')[0].textContent), was = shown();
    type(box(), String(was + 3));
    await until(() => /narrower/.test($$('.lk-row')[0].textContent), 'the difference is said');
    ok($('.lk-f'), 'the favourite is drawn over the pattern');
    await click('.lk-side button', 'Redraft to match');
    await until(() => Math.abs(shown() - (was + 3)) < 0.11, 'the redraft lands on it');
    await until(() => (pr().fit || []).some((f) => f.id === 'lk-chest') && pr().like && pr().like.chest, 'it is saved', 8000);
    say('ok   match a favourite redrafts and saves');
    type(box(), '22 inch');
    await until(() => Math.abs((pr().like || {}).chest - 55.88) < 0.01, 'inches are read', 8000);

    await page('#studio/' + pid + '/make', () => $('.as-stage canvas'), 'flat to finished', 60000);
    ok($$('canvas').length <= 2, 'the landing scene was thrown away: ' + $$('canvas').length + ' canvas');
    await page('#studio/' + pid + '/lay', () => /for this garment/.test($('.st-laygrid').textContent), 'lay plan');
    await click('.st-laygrid button', 'A1');
    await until(() => byText('.st-laygrid .anvil-role-on button', 'A1'), 'A1 chosen');

    // ---- fitting photos, on this device
    await page('#studio/' + pid + '/info', () => $('.fp'), 'photos');
    for (let i = 0; i < 2; i++) {
      const c = document.createElement('canvas'); c.width = 300; c.height = 400;
      const g = c.getContext('2d'); g.fillStyle = i ? '#345C55' : '#B94B3D'; g.fillRect(0, 0, 300, 400);
      const blob = await new Promise((r) => c.toBlob(r)), dt = new DataTransfer();
      dt.items.add(new File([blob], 'a.png', { type: 'image/png' }));
      const inp = $('.fp input[type=file]'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => $$('.fp-row').length === i + 1, 'photo ' + (i + 1), 15000);
    }
    ok($$('.fp-pair img').length === 2, 'two photos side by side');

    // ---- member: people I sew for
    await signUp('Sam Rivera', 'nd' + Date.now() + '@example.com');
    await until(() => location.hash === '#wardrobe' && window.UI_READY, 'wardrobe', 60000);
    await page('#measure', () => $('.ms-who') && $('.ms-who').offsetParent, 'whose measurements');
    await click('.ms-who button', 'Someone else');
    type(await until(() => $$('.ms-who input').find((i) => i.offsetParent), 'the name box'), 'Mum');
    await click('.ms-who button', 'Add them');
    await until(() => /drafted for Mum/.test(norm($('.ms-who').textContent)), 'patterns are for Mum');
    await page('#patterns', () => /Drafting for Mum/.test($('.pa-dossier').textContent), 'the archive drafts for Mum');
    await page('#measure', () => byText('.ms-who button', 'Me'), 'measure again');
    await click('.ms-who button', 'Me');
    await until(() => !$('.ms-who .ui-hint').offsetParent, 'back to me');
    await page('#patterns', () => !/Mum/.test($('.pa-dossier').textContent), 'my own measurements again');
    await page('#profile', () => $('.pf-links'), 'profile');
    ok(!byText('.pf-links button', 'Lifetime access').offsetParent, 'no price while payments are off');
    say('ALL OK');
  } catch (e) { say('FAILED ' + String((e && e.message) || e)); }
  return log;
})();

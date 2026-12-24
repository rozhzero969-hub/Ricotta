/* Sending the orders with movement on: Send plays the ring once and opens the page, one supplier at a time, the page
   that says "All orders sent" waits until the person is back from WhatsApp, and the security check's own look.
   Run: sh lab/build.sh && node scripts/sending-ui-smoke.cjs   (LAB_URL, UI_WEBKIT=1) */
const pw = require('playwright'), assert = require('node:assert/strict'), path = require('node:path');
const url = process.env.LAB_URL || 'file://' + path.resolve(__dirname, '../lab/dist/index.html');
(async()=>{
  const browser = await (process.env.UI_WEBKIT ? pw.webkit : pw.chromium).launch(), errors = [];
  for(const [width, lang] of [[390, 'en'], [1280, 'ar']]){
    const page = await browser.newPage({viewport:{width, height:844}}); page.on('pageerror', e=>errors.push(String(e)));
    await page.goto(url); await page.waitForFunction(()=>typeof state !== 'undefined' && state.account && !document.getElementById('splash'));
    await page.evaluate(lang=>{
      state.lang = lang; window.played = []; const real = playSmall; window.playSmall = playSmall = n=>{ played.push(n); real(n); };
      const chime = playOrdersSent; playOrdersSent = ()=>{ played.push('sent'); chime(); };
      state.history = state.history.filter(o=>Date.now() - new Date(o.date) > 864e5);   // nothing sent yet today, at any time of the day
      state.cart = {}; const by = {}; state.items.filter(i=>i.available !== false && state.suppliers.find(s=>s.id === i.supplierId)?.phone).forEach(i=>{ by[i.supplierId] ??= i.id; });
      Object.values(by).slice(0, 3).forEach(id=>{ state.cart[id] = 2; }); goView('order'); render();
    }, lang);
    await page.locator('#sendOrdersBtn').click();
    const moving = await page.locator('.orders-ready').count();   // no WebGL here: the page opens by itself
    await page.waitForFunction(()=>state.view === 'queue'); await page.waitForFunction(()=>!document.querySelector('.ring-page'), null, {timeout:8000});
    if(!moving) console.log('  (no light in this browser: the page opened without the ring)');
    assert.equal(await page.locator('.queue-card.front').count(), 1); assert.equal(await page.locator('.queue-card.pile').count(), 2);
    assert.equal(await page.locator('#app h1').count(), 1, 'one title'); assert.equal(await page.evaluate(()=>document.getElementById('app').inert), false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
    // Back and Send again: the same order opens without the ring.
    await page.locator('#queueBackBtn').click(); await page.waitForSelector('#sendOrdersBtn'); await page.locator('#sendOrdersBtn').click();
    assert.equal(await page.locator('.ring-page').count(), 0); await page.waitForSelector('.queue-card.front');
    // Pressing one that waits brings it forward.
    const wanted = await page.locator('.queue-card.pile .queue-name').last().textContent(); await page.locator('.queue-card.pile').last().click();
    assert.equal(await page.locator('.queue-card.front .queue-name').textContent(), wanted);
    // WhatsApp is on the screen: the app looks hidden until the person is back.
    await page.evaluate(()=>{ window.away = false; Object.defineProperty(document, 'hidden', {configurable:true, get:()=>window.away}); document.addEventListener('click', e=>{ if(e.target.closest('[data-send]')){ e.preventDefault(); window.away = true; } }, true); });
    for(let n = 1; n <= 3; n++){
      await page.locator('.queue-card.front [data-send]').click();
      assert.equal(await page.evaluate(()=>lget('sendQueue:' + state.account)?.entries.filter(e=>e.sent).length ?? 3), n, 'kept at once');
      await page.waitForTimeout(700);
      if(n < 3){ assert.equal(await page.locator('.queue-card.sent').count(), n - 1, 'nothing moves while nobody looks'); await page.evaluate(()=>{ away = false; }); await page.waitForFunction(n=>document.querySelectorAll('.queue-card.sent').length === n, n); }
    }
    assert.equal(await page.evaluate(()=>state.queue.saveState), 'saved', 'saved while WhatsApp is open'); assert.equal(await page.locator('.order-sent').count(), 0); assert.ok(!(await page.evaluate(()=>played)).includes('sent'));
    await page.evaluate(()=>{ away = false; }); await page.waitForFunction(()=>played.includes('sent'));
    if(moving){ await page.waitForSelector('.order-sent'); await page.locator('.order-sent button').click(); }
    await page.waitForFunction(()=>state.view === 'order' && !state.queue); await page.waitForFunction(()=>!document.querySelector('.order-sent'));
    assert.deepEqual((await page.evaluate(()=>played)).slice(0, 4), ['ready', 'one', 'one', 'sent']);
    // The security check, with a stand-in for Cloudflare's box.
    const seen = await page.evaluate(async()=>{
      await streakPage.closed?.(); let o; const was = authSecurityConfig, out = {};
      authSecurityConfig = async()=>({ok:true, data:{required:true, siteKey:'x'}});
      window.turnstile = {render(host, x){ o = x; host.textContent = 'check'; return 1; }, remove(){ out.removed = (out.removed || 0) + 1; }};
      const p = authBotProof(); await new Promise(r=>setTimeout(r, 300)); const box = document.querySelector('.modal-challenge'); out.checking = box.classList.contains('checking');
      o['error-callback'](); out.retry = !box.querySelector('.modal-actions').hidden && !box.classList.contains('checking'); box.querySelector('#challengeRetry').click();
      o.callback('token-1'); out.token = (await p).token; out.ok = box.classList.contains('ok'); out.title = box.querySelector('.modal-alert-title').textContent === t('secOk'); o['expired-callback'](); out.calm = box.querySelector('.modal-actions').hidden;
      await new Promise(r=>setTimeout(r, 1500)); out.gone = !document.querySelector('.modal-challenge:not(.closing *)'); out.sound = played.includes('pass'); authSecurityConfig = was; return out;
    });
    assert.deepEqual(seen, {checking:true, retry:true, token:'token-1', ok:true, title:true, calm:true, removed:2, gone:true, sound:true});
    await page.close();
  }
  assert.deepEqual(errors, []); await browser.close(); console.log('Sending UI PASS: the ring once, one supplier at a time, saved at once, "sent" waits for the person, security check');
})().catch(e=>{ console.error(e); process.exit(1); });

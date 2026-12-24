/* Rozh's list of 2026-12-24, on a phone (as opened from the Home Screen) with the Lab's sample data: the
   language menu, the More menu's icons, questions over full-screen pages, lists inside sheets, See all in
   History, the order code drawn once, the camera turned off, messages, and Rico's Seen before his answer. */
const {chromium} = require('playwright'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const repo = path.resolve(__dirname, '..'), root = path.join(repo, 'lab/dist');
cp.execFileSync('sh', ['lab/build.sh'], {cwd:repo});
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css'};
const server = http.createServer((req, res)=>{
  const name = new URL(req.url, 'http://localhost').pathname, file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if(!file.startsWith(root + path.sep)){ res.writeHead(403); return res.end(); }
  fs.readFile(file, (error, data)=>{ if(error){ res.writeHead(404); return res.end(); } res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream'); res.end(data); });
});
(async()=>{
  await new Promise(r=>server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({args:['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']});
  try{
    const context = await browser.newContext({viewport:{width:390, height:844}, hasTouch:true, isMobile:true, permissions:['camera', 'microphone']});
    await context.addInitScript(()=>{
      Object.defineProperty(navigator, 'standalone', {get:()=>true});
      for(const a of ['rozha', 'yunis', 'ahmad']) localStorage.setItem('ricottaOrders:toured:' + a, 'true');
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__streams = [];
      navigator.mediaDevices.getUserMedia = async o=>{ const s = await real(o); window.__streams.push(s); return s; };
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForFunction(()=>typeof state !== 'undefined' && state.items.length > 10 && !!document.querySelector('.bottomnav'));
    await page.waitForTimeout(1200);
    const wait = ms=>page.waitForTimeout(ms), live = ()=>page.evaluate(()=>window.__streams.flatMap(s=>s.getTracks()).filter(x=>x.readyState === 'live').length);

    // Dark unless someone chose otherwise; the first page; Stock's marks; a page change that leaves nothing behind.
    assert.equal(await page.evaluate(()=>{ const own = state.settings.darkMode; delete state.settings.darkMode; applyPrefs(); const d = document.documentElement.classList.contains('dark'); state.settings.darkMode = own; applyPrefs(); return d; }), true, 'dark by default');
    const first = await page.evaluate(async()=>{ await setSetting('startPage', 'stock'); const was = state.view, out = []; for(const v of ['stock', 'nowhere', 'auto']){ state.view = 'order'; openFirstPage(v); out.push(state.view); } state.view = was; await setSetting('startPage', 'auto'); return out; });
    assert.deepEqual(first, ['stock', 'order', 'order'], 'only a page this account has');
    const stock = await page.evaluate(async()=>{ goView('stock'); goView('order'); goView('stock'); await new Promise(r=>setTimeout(r, 1400)); render(); const links = stkLinks();
      return {marks:[...document.querySelectorAll('.stk-row')].every(r=>!!r.querySelector('.stk-link') === links.has(r.querySelector('.stk-name bdi').textContent)), some:document.querySelectorAll('.stk-row .stk-link').length, left:document.querySelectorAll('.page-ghost,.shaping,.gliding').length, moving:!!glide}; });
    assert.deepEqual({...stock, some:stock.some > 0}, {marks:true, some:true, left:0, moving:false}, 'linked items are marked, the others are not');
    // Rico's small chat never stands over a full-screen page.
    assert.equal(await page.evaluate(async()=>{ goView('order'); ricoMiniOpen(); await openStreakSheet(); ricoMiniOpen(); const n = document.querySelectorAll('.rico-mini').length; streakPage.close(); return n; }), 0, 'no chat over the streak');
    await page.waitForFunction(()=>!document.documentElement.classList.contains('moment'), null, {timeout:8000});
    // Every page has its own movement, Settings and Admin have none, and the switch in Settings stills the pages but
    // not the streak, the order code or the sign-in.
    const sky = ()=>page.evaluate(()=>[document.documentElement.dataset.sky || '', pageSky.look()?.Y ?? 0, document.querySelectorAll('body > .page-sky').length]);
    const LOOKS = {order:1, manage:1, history:4, recipeItems:4, receipts:5, transfers:5, record:5, recipes:2, stock:3, waste:3, meals:3};
    const drawn = await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl'));
    if(drawn){
      for(const [view, look] of Object.entries(LOOKS)){ await page.evaluate(v=>goView(v), view); await page.waitForFunction(n=>pageSky.look()?.Y === n, look, {timeout:8000}).catch(()=>{}); assert.deepEqual(await sky(), ['page', look, 1], view + ' has its own movement, in the one light'); }
      for(const view of ['settings', 'admin']){ await page.evaluate(v=>goView(v), view); await page.waitForFunction(()=>!document.querySelector('body > .page-sky'), null, {timeout:8000}).catch(()=>{}); assert.deepEqual(await sky(), ['', 0, 0], view + ' has no movement'); }
      await page.evaluate(()=>{ setFeature('motionBg', false); goView('order'); }); await wait(800);
      assert.deepEqual(await sky(), ['', 0, 0], 'the switch stills the pages');
      assert.ok(await page.evaluate(()=>canMove() && !motionOn()), 'the streak, order code and sign-in still move');
      await page.evaluate(()=>setFeature('motionBg', true)); await wait(300);
      assert.equal((await sky())[0], 'page', 'and back on');
    }

    // The three languages start on one line, on the side the app reads from.
    for(const [lang, edge] of [['en', 'left'], ['ku', 'right'], ['ar', 'right']]){
      await page.evaluate(l=>{ setLang(l); openLangMenu(document.getElementById('accountBtn')); }, lang); await wait(400);
      const at = await page.evaluate(edge=>[...document.querySelectorAll('.lang-row span')].map(s=>{ const g = document.createRange(); g.selectNodeContents(s); return g.getBoundingClientRect()[edge]; }), edge);
      assert.equal(at.length, 3); assert.ok(Math.max(...at) - Math.min(...at) < 1.5, `${lang}: one column (${at})`);
      await page.evaluate(()=>closeLangMenu()); await wait(250);
    }
    await page.evaluate(()=>setLang('en')); await wait(300);

    // Every line of More has its icon, one under the other.
    await page.locator('#navMoreBtn').click(); await wait(450);
    const icons = await page.locator('#navMore .navbtn').evaluateAll(bs=>bs.map(b=>{ const s = [...b.querySelectorAll('svg')].find(x=>getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().width > 0 && +getComputedStyle(x).opacity > 0), r = s?.getBoundingClientRect(); return {view:b.dataset.view, x:r && Math.round(r.x + r.width / 2)}; }));
    assert.ok(icons.length > 4 && icons.every(i=>i.x), 'an icon on each line: ' + JSON.stringify(icons));
    assert.ok(Math.max(...icons.map(i=>i.x)) - Math.min(...icons.map(i=>i.x)) <= 1, 'icons in one column: ' + JSON.stringify(icons));
    await page.locator('#navMoreBtn').click(); await wait(300);

    // A question over a full-screen draft is on top, and asking again does not add a second one.
    await page.evaluate(()=>{ goView('receipts'); }); await wait(700);
    await page.evaluate(()=>{ qdOpen('receipt'); window.__asked = 0; for(let i = 0; i < 3; i++) showConfirm('Delete this draft?', {okLabel:'Delete'}).then(()=>window.__asked++); }); await wait(500);
    assert.equal(await page.locator('#modalRoot .modal-overlay').count(), 1);
    assert.equal(await page.evaluate(()=>{ const b = document.querySelector('#modalRoot .modal-box').getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + 20).closest('.modal-box'); }), true, 'the question is above the draft');
    await page.locator('#modalRoot .modal-overlay button').first().click(); await wait(400);
    assert.equal(await page.evaluate(()=>window.__asked), 3, 'one answer for all of them');
    await page.evaluate(()=>qdClose(true)); await wait(500);

    // See all in History works from the phone's lists.
    for(const view of ['receipts', 'transfers']){
      await page.evaluate(v=>goView(v), view); await wait(700);
      const link = page.locator('[data-to-history]').first();
      if(await link.count()){ await link.evaluate(b=>b.click()); await wait(500); assert.deepEqual(await page.evaluate(()=>[state.view, state.histMode]), ['history', view]); }
      else await page.evaluate(v=>{ const b = document.createElement('button'); b.dataset.toHistory = v; document.body.append(b); b.click(); b.remove(); }, view), assert.equal(await page.evaluate(()=>state.view), 'history');
    }

    // A list inside a sheet opens over it and leaves it open.
    await page.evaluate(()=>goView('levels')); await page.waitForFunction(()=>lv.data?.rows?.length);
    await page.evaluate(()=>openLevel(lv.data.rows.find(r=>!['gone', 'mixed'].includes(r.state)).itemId)); await wait(450);
    await page.locator('#lvZoneInBtn').click(); await wait(300);
    assert.equal(await page.locator('.lv-sheet:not(.out)').count(), 1, 'the sheet stays');
    await page.locator('.sel-pop-opt').last().click(); await wait(200);
    assert.equal(await page.locator('#lvZoneIn').inputValue(), '*'); assert.equal(await page.locator('.lv-sheet:not(.out)').count(), 1);
    await page.evaluate(()=>closeSelSheet()); await wait(450);

    // The order code is drawn once, white when something is chosen; closing the scanner turns the camera off.
    await page.evaluate(()=>{ goView('order'); state.cart[state.items[0].id] = 2; window.__drawn = []; const real = window.qrPlay; window.qrPlay = (s, text, o)=>{ window.__drawn.push(!!o.dim); return real(s, text, o); }; openQrSwap(document.getElementById('qrSwapBtn')); });
    await page.waitForFunction(()=>window.__drawn.length > 0); await wait(900);
    assert.deepEqual(await page.evaluate(()=>window.__drawn), [false]);
    await page.locator('[data-qs-tab="scan"]').click(); await page.waitForFunction(()=>window.__streams.length > 0); await wait(500);
    assert.ok(await live() > 0, 'the camera is on while scanning');
    await page.locator('[data-qs-close]').click(); await wait(500);
    assert.equal(await live(), 0, 'and off once closed');
    // Closed while it is still starting: off as well.
    await page.evaluate(()=>{ openQrSwap(document.getElementById('qrSwapBtn')); document.querySelector('[data-qs-tab="scan"]').click(); setTimeout(()=>document.querySelector('[data-qs-close]').click(), 30); }); await wait(1500);
    assert.equal(await live(), 0, 'off when closed while starting');

    // Messages: words, a photo and a voice message; Seen is one word; the page fits above a keyboard.
    await page.evaluate(()=>openMessages('yunis')); await page.waitForSelector('.dm-msg'); await wait(400);
    await page.locator('.dm-compose textarea').fill('How much is left?'); await page.locator('.dm-compose>.dm-send').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('.dm-under.mine')].at(-1)?.textContent === 'Seen');
    assert.equal(await page.locator('.dm-seen.seen-in').count(), 1, 'Seen grows in');
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-dm-add]').click()]);
    await picker.setFiles(path.join(repo, 'icon-192.png')); await page.waitForSelector('.dm-msg.has-photo:not(.pending) img');
    await page.locator('[data-dm-mic]').click(); await wait(1300); await page.locator('[data-rec-send]').click();
    await page.waitForSelector('.dm-msg.has-voice:not(.pending)'); await wait(200);
    assert.equal(await live(), 0, 'the microphone is off after sending');
    await page.locator('.dm-play').click(); await page.waitForFunction(()=>dmSound.id && dmSound.el.currentTime > .1);
    const room = await page.evaluate(async()=>{
      const p = document.querySelector('.dm-sheet .sel-panel'), th = p.querySelector('.dm-thread'); th.scrollTop = th.scrollHeight; const before = th.clientHeight;
      p.style.setProperty('--dm-top', '40px'); p.style.setProperty('--dm-h', '480px'); await new Promise(r=>setTimeout(r, 200));
      return {head:p.querySelector('.dm-head').getBoundingClientRect().top, form:p.querySelector('.dm-compose').getBoundingClientRect().bottom, less:before - th.clientHeight, end:th.scrollHeight - th.scrollTop - th.clientHeight};
    });
    assert.ok(room.head >= 40 && room.form <= 520 && room.less > 200 && room.end < 3, 'the name stays, the box sits on the keyboard: ' + JSON.stringify(room));
    await page.locator('[data-dm-close]').click(); await wait(400);

    // Rico: Sent, then Seen at least half a second later, then the answer.
    await page.evaluate(()=>{ setAiConsent(true); goView('assistant'); }); await wait(900);
    const order = await page.evaluate(async()=>{
      const from = performance.now(), log = [], look = setInterval(()=>{ const bot = [...document.querySelectorAll('.rico-msg.bot')].at(-1), key = ([...document.querySelectorAll('.rico-read')].at(-1)?.textContent || '') + '|' + !!(bot && getComputedStyle(bot).display !== 'none'); if(log.at(-1)?.key !== key) log.push({key, at:performance.now() - from}); }, 20);
      await ricoAsk('How much mozzarella did we order last week?'); await new Promise(r=>setTimeout(r, 300)); clearInterval(look); return log.filter(x=>x.key !== '|false');
    });
    assert.deepEqual(order.map(x=>x.key), ['Sent|false', 'Seen|false', 'Seen|true']); assert.ok(order[1].at - order[0].at >= 500);
    assert.deepEqual(errors, []);
    console.log('fixes of 2026-12-24: ok');
  }finally{ await browser.close(); server.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });

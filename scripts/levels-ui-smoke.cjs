/* Order levels (2026-12-24): the list, search and supplier filter, counting one item and undoing it, Recount,
   the guide with Rico in half the page, the count card, our own number pad on phones and our own calendar. */
const assert = require('node:assert/strict'), path = require('node:path');
const {chromium, webkit} = require('playwright');
require('node:child_process').execFileSync('sh', ['lab/build.sh'], {cwd:path.join(__dirname, '..')});
const page_ = 'file://' + path.join(__dirname, '../lab/dist/index.html');
async function open(engine, phone){
  const browser = await engine.launch(), page = await browser.newPage({viewport:phone ? {width:390, height:844} : {width:1280, height:860}, hasTouch:phone, ...(phone && engine === chromium ? {isMobile:true} : {})}), errors = [];
  page.setDefaultTimeout(8000); page.on('pageerror', e=>errors.push(e.message));
  await page.goto(page_);
  await page.waitForFunction(()=>typeof state !== 'undefined' && state.account && !document.getElementById('splash'));
  await page.evaluate(()=>{ state.settings.motionOff = true; goView('levels'); });
  await page.waitForSelector('.lv-row');
  return {browser, page, errors};
}
async function computer(){
  const {browser, page, errors} = await open(chromium, false);
  try{
    const shown = ()=>page.locator('.lv-row:visible').count(), all = await shown();
    await page.evaluate(()=>{ lv.data.rows.find(r=>r.itemId === 'it-eggs').aliases = ['Henna']; render(); });
    await page.locator('.lv-tools input[type=search], .lv-tools .search-input').first().fill('henna');
    await page.waitForFunction(()=>[...document.querySelectorAll('.lv-row')].filter(r=>r.offsetWidth).length === 1);
    assert.match(await page.locator('.lv-row:visible').innerText(), /Eggs/, 'found by its other name');
    await page.locator('.lv-tools input').first().fill('');
    await page.waitForFunction(n=>[...document.querySelectorAll('.lv-row')].filter(r=>r.offsetWidth).length === n, all);
    // Our own list for the suppliers.
    assert.equal(await page.locator('#lvSupBtn').isVisible(), true); await page.click('#lvSupBtn');
    await page.locator('.sel-pop-opt', {hasText:'Zakho Dairy'}).click();
    await page.waitForFunction(n=>document.querySelectorAll('.lv-row').length < n, all);
    assert.deepEqual([...new Set(await page.locator('.lv-row .lv-name small').allTextContents())], ['Zakho Dairy']);
    // Count one item.
    await page.click('[data-lv="it-eggs"]'); await page.click('[data-count]'); await page.fill('#lvCountIn', '4'); await page.fill('#lvLooseIn', '3'); await page.click('[data-count-save]');
    await page.waitForFunction(()=>document.querySelector('.lv-stock strong')?.textContent.includes('4.25'));
    await page.click('[data-trail]'); await page.waitForSelector('.lv-trail li'); assert.match(await page.locator('.lv-trail').innerText(), /4\.25/);
    await page.fill('#lvWarnIn', '5'); await page.fill('#lvKeepIn', '4'); assert.equal(await page.locator('[data-lv-save]').isDisabled(), true, 'keep less than warn');
    await page.fill('#lvKeepIn', '9'); assert.match(await page.locator('.lv-sheet .lv-say').innerText(), /5/, 'orders 5 to reach 9');
    await page.click('[data-lv-save]'); await page.waitForSelector('.lv-sheet', {state:'detached'});
    assert.equal(await page.evaluate(()=>lv.data.rows.find(r=>r.itemId === 'it-eggs').level.keep), 9);
    // Busy days: our own calendar.
    await page.click('[data-lv-busy]'); await page.click('#lvDayToBtn'); await page.waitForSelector('.day-pop');
    const before = await page.inputValue('#lvDayTo'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    const after = await page.inputValue('#lvDayTo'); assert.equal((Date.parse(after) - Date.parse(before)) / 864e5, 1); assert.equal(await page.locator('.day-pop').count(), 0);
    assert.equal(await page.locator('input[type=date]:visible').evaluateAll(l=>l.filter(x=>!x.classList.contains('sel-native')).length), 0);
    await page.keyboard.press('Escape'); await page.waitForSelector('.lv-sheet', {state:'detached'});
    // The guide, and Rico in its other half.
    await page.click('[data-lv-guide]'); await page.click('[data-try="2"]'); assert.match(await page.locator('.lv-try p').innerText(), /4/);
    await page.click('[data-lv-rico]'); await page.waitForFunction(()=>Math.abs(document.querySelector('.lv-side').offsetWidth - innerWidth / 2) < 2);
    assert.equal(await page.locator('.lv-side #ricoMini').isVisible(), true);
    await page.click('[data-lv-rico]'); await page.waitForSelector('#ricoMini', {state:'detached'});
    await page.keyboard.press('Escape'); await page.waitForSelector('.lv-page', {state:'detached'});
    // Recount: one that is not saved can be sent again.
    await page.evaluate(()=>{ lv.supplier = ''; render(); window.LAB_FAIL_COUNT = lv.data.rows.find(r=>r.name === 'Ricotta').itemId; });
    await page.click('[data-lv-recount]'); await page.locator('.lv-pick button', {hasText:'Zakho Dairy'}).click();
    const n = await page.locator('.lv-prog').getAttribute('aria-valuemax');
    for(let i = 0; i < +n; i++){ await page.fill('#lvCountIn', String(i + 1)); await page.press('#lvCountIn', 'Enter'); }
    await page.waitForSelector('[data-again]'); await page.evaluate(()=>{ window.LAB_FAIL_COUNT = ''; }); await page.click('[data-again]');
    await page.waitForFunction(x=>document.querySelector('.lv-end h2')?.textContent.startsWith(x) && !document.querySelector('[data-again]'), n);
    await page.locator('.lv-end [data-lv-close]').click(); await page.waitForSelector('.lv-page', {state:'detached'});
    // Rico's card saves the count and the level.
    const butterId = await page.evaluate(()=>lv.data.rows.find(r=>r.name === 'Butter').itemId);
    await page.evaluate(id=>{ rico.messages = [{role:'assistant', text:'', proposals:[{id:'p1', kind:'stock_level', status:'pending', entries:[{itemId:id, name:'Butter', unitId:'', unit:'box', count:7, loose:0, warn:2, keep:6}]}]}]; goView('assistant'); }, butterId);
    await page.click('[data-rico-apply]'); await page.waitForSelector('.rico-card.applied');
    const butter = await page.evaluate(id=>{ const r = lv.data.rows.find(x=>x.itemId === id); return [r.have, r.level.warn, r.level.keep]; }, butterId); assert.deepEqual(butter, [7, 2, 6]);
    assert.deepEqual(errors, []);
  }finally{ await browser.close(); }
}
async function phone(engine){
  const {browser, page, errors} = await open(engine, true);
  try{
    const coarse = await page.evaluate(()=>matchMedia('(pointer: coarse)').matches);
    assert.ok(coarse, 'a touch screen');
    await page.evaluate(()=>openLevel('it-eggs')); await page.waitForTimeout(400); await page.tap('[data-count]'); await page.tap('#lvCountIn');
    await page.waitForSelector('.pad-sheet'); assert.equal(await page.evaluate(()=>document.querySelector('#lvCountIn').inputMode), 'none', 'the phone keyboard stays away');
    for(const k of ['1', '2', '.', '5', 'del', '2', '5']) await page.tap(`.pad-key[data-pk="${k}"]`);
    assert.equal(await page.inputValue('#lvCountIn'), '12.25');
    await page.waitForTimeout(500);
    const [box, pad] = await page.evaluate(()=>[document.querySelector('#lvCountIn').getBoundingClientRect().bottom, document.querySelector('.pad-panel').getBoundingClientRect().top]); assert.ok(box < pad, 'the box is above the pad');
    await page.tap('.pad-done'); await page.waitForSelector('.pad-sheet', {state:'detached'}); await page.tap('[data-count-save]');
    await page.waitForFunction(()=>document.querySelector('.lv-stock strong')?.textContent.includes('12.25'));
    await page.evaluate(()=>closeSelSheet()); await page.waitForTimeout(400);
    // The Order page: a tap selects the amount, so the first digit takes its place; delete empties it.
    await page.evaluate(()=>{ goView('order'); }); await page.waitForSelector('[data-qty]'); const q = page.locator('[data-qty]').first(); await q.tap(); await page.waitForSelector('.pad-sheet');
    await page.tap('.pad-key[data-pk="7"]'); assert.equal(await q.inputValue(), '7'); assert.equal(await page.evaluate(()=>Object.values(state.cart).includes(7)), true);
    // Nothing anywhere still asks for the phone's own number keys.
    for(const v of ['receipts', 'transfers', 'recipes', 'waste', 'settings']) { await page.evaluate(x=>goView(x), v); await page.waitForTimeout(250); assert.equal(await page.locator('input[inputmode=numeric]:not(.pin-input),input[inputmode=decimal],input[inputmode=tel],input[type=number]').count(), 0, v); }
    assert.deepEqual(errors, []);
  }finally{ await browser.close(); }
}
(async()=>{ await Promise.all([computer(), ...[chromium, webkit].filter(e=>e === chromium || require('node:fs').existsSync(e.executablePath())).map(phone)]); console.log('Order levels page: search, supplier, count, trail, guide, Recount, Rico card, number pad and calendar PASS'); })().catch(e=>{ console.error(e); process.exit(1); });

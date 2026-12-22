/* The charts, the white split button, Rico's + pills and what Rico is thinking (2026-12-22). */
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json'};
const server = http.createServer(async (req, res)=>{
  const name = new URL(req.url, 'http://localhost').pathname, file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if(!file.startsWith(root)){ res.writeHead(403); res.end(); return; }
  try{ const body = await fs.readFile(file); res.writeHead(200, {'content-type':types[path.extname(file)] || 'application/octet-stream'}); res.end(body); }
  catch{ res.writeHead(404); res.end(); }
});
(async()=>{
  await new Promise(done=>server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch();
  try{
    const context = await browser.newContext({viewport:{width:1100, height:800}, serviceWorkers:'block'});
    await context.route(/supabase\.co/, route=>route.fulfill({status:401, contentType:'application/json', body:'{"error":"unauthorized"}'}));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>typeof state !== 'undefined' && !document.getElementById('splash'));

    // Percentages always add up to 100, and small parts are added together.
    assert.deepEqual(await page.evaluate(()=>[sharePercents([1, 1, 1]), sharePercents([5]), sharePercents([22, 14, 9, 7, 4])].map(x=>x.reduce((a, b)=>a + b, 0))), [100, 100, 100]);
    await page.evaluate(()=>{ const box = document.createElement('div'); box.id = 'probe'; box.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:#fff'; document.body.append(box);
      box.innerHTML = chartShare('Test', [['<b>One</b>', 30], ['Two', 50], ['Three', 5], ['Four', 5], ['Five', 4], ['Six', 3], ['Seven', 2], ['Eight', 1]]) + chartBars('Days', [['Monday', 4], ['Tuesday', 0], ['Wednesday', 8]]) + chartLine('Price', ['Jan', 'Feb', 'Mar'], [['Milk', [1000, null, 1250]]]); attachCharts(box); });
    const share = page.locator('#probe .ch-share'), num = c=>page.waitForFunction(([sel, to])=>document.querySelector('#probe ' + sel + ' .ch-num').textContent.trim() === to, c);
    assert.equal(await share.locator('.ch-list button').count(), 6, 'six parts at most');
    assert.equal(await share.locator('path').count(), 6);
    assert.equal(await share.locator('.ch-list b b').count(), 0, 'a name is only ever text');
    assert.equal(await share.locator('.ch-num').innerText(), '100', 'the whole at first');
    await share.locator('.ch-list button').nth(1).click(); await num(['.ch-share', '30']);
    assert.equal(await share.locator('[aria-pressed=true]').count(), 1);
    await page.mouse.move(2, 790); await num(['.ch-share', '30']);
    await share.locator('.ch-list button').nth(1).click(); await page.mouse.move(2, 790); await num(['.ch-share', '100']);
    // Bars and lines answer to the pointer and to the arrow keys.
    const box = await page.locator('#probe .ch-bars .ch-plot').boundingBox();
    await page.mouse.move(box.x + box.width * .9, box.y + 40); await num(['.ch-bars', '8']);
    await page.mouse.move(2, 790); await num(['.ch-bars', '12']);
    await page.locator('#probe .ch-line input').focus(); await page.keyboard.press('Home'); await num(['.ch-line', '1,000']);
    assert.equal(await page.locator('#probe .ch-line .ch-dot').first().isVisible(), true);

    // Send becomes Sending and goes back when the sending stops.
    await page.evaluate(()=>{ probe.innerHTML = splitBtnHtml({id:'pSplit', mainId:'pMain', label:'Send', icon:ICON_CHECK}); window.back = splitMorph(document.getElementById('pMain'), 'Sending'); });
    assert.equal(await page.locator('#pMain .sb-label').textContent(), 'Sending');
    await page.evaluate(()=>window.back());
    assert.equal(await page.locator('#pMain .sb-label').textContent(), 'Send');

    // What Rico thinks: shown while he works, folded after, never as code.
    const think = await page.evaluate(()=>{
      const m = {role:'assistant', text:'', streaming:true, statusKey:'thinking', steps:['stock_low'], log:[{t:'**Read** the <img src=x> stock_list first.'}, {s:'stock_low'}], proposals:[], ts:Date.now()};
      probe.innerHTML = renderRicoMessage(m, 0); const live = [...probe.querySelectorAll('.rico-think-log p')].map(p=>p.textContent), img = probe.querySelectorAll('.rico-think-log img').length;
      Object.assign(m, {streaming:false, stepsDone:true, text:'Done.', thinkMs:7100}); probe.innerHTML = renderRicoMessage(m, 0);
      return {live, img, folded:probe.querySelector('.rico-thought summary')?.textContent.trim(), open:probe.querySelector('.rico-thought')?.open};
    });
    assert.equal(think.live[0], 'Read the <img src=x> stock list first.');
    assert.equal(think.live.length, 2); assert.equal(think.img, 0);
    assert.match(think.folded, /7/); assert.equal(think.open, false);
    assert.deepEqual(errors, []);
    console.log('Charts, split button and thinking PASS');
  } finally { await browser.close(); server.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });

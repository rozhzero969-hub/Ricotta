/* Changing numbers (the drum digits), badges and the notification sound (Rozh, 2026-12-23), in Chromium and
   WebKit. Run: node scripts/numbers-notify-ui-smoke.cjs (SHOTS=dir keeps pictures). */
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path');
const {existsSync} = require('node:fs');
const {chromium, webkit} = require('playwright');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.'), SHOTS = process.env.SHOTS;
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json'};
const server = http.createServer(async (req, res)=>{
  const name = new URL(req.url, 'http://localhost').pathname, file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if(!file.startsWith(root)){ res.writeHead(403); res.end(); return; }
  try{ const body = await fs.readFile(file); res.writeHead(200, {'content-type':types[path.extname(file)] || 'application/octet-stream'}); res.end(name === '/' ? String(body).replace(/upgrade-insecure-requests;?/, '') : body); }
  catch{ res.writeHead(404); res.end(); }
});
async function run(type){
  const browser = await type.launch();
  try{
    const context = await browser.newContext({viewport:{width:900, height:700}, serviceWorkers:'block', deviceScaleFactor:2});
    await context.route(/supabase\.co/, r=>r.fulfill({status:401, contentType:'application/json', body:'{"error":"unauthorized"}'}));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>typeof state !== 'undefined' && !document.getElementById('splash'), null, {timeout:12000});
    await page.evaluate(()=>{ const b = document.createElement('div'); b.id = 'probe'; b.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#fff;padding:40px;display:grid;gap:30px;justify-items:start;align-content:start';
      b.innerHTML = '<b id="n" style="font-size:44px">1,450</b><div class="stepper" id="st"><button class="step-btn">−</button><input class="qty-input" id="q" value="9"><button class="step-btn" data-inc>+</button></div><span style="position:relative;width:40px;height:40px;background:#eee;border-radius:50%"><i class="rico-badge" id="bd" style="left:auto;right:0"></i></span>';
      document.body.append(b); });
    // The number is the new one from the first moment, also half way, and plain text at the end.
    const mid = await page.evaluate(async ()=>{ const n = document.getElementById('n'); tickNumber(n, '1,450', '1,500'); const now = n.textContent, old = [...n.querySelectorAll('.tk-old')].map(x=>x.dataset.d).join('');
      await new Promise(r=>setTimeout(r, 90)); return {now, old, text:n.textContent, cols:n.querySelectorAll('.tk-c').length}; });
    assert.deepEqual(mid, {now:'1,500', old:'45', text:'1,500', cols:2}, 'only the digits that changed move');
    if(SHOTS) await page.screenshot({path:`${SHOTS}/${type.name()}-num.png`, clip:{x:0, y:0, width:420, height:260}});
    await page.waitForFunction(()=>!document.querySelector('#n.tk-on')); assert.equal(await page.locator('#n').innerHTML(), '1,500');
    // Pressed again half way: it goes on from the right number. Held down: just the number, no motion.
    assert.deepEqual(await page.evaluate(async ()=>{ const n = document.getElementById('n'); tickNumber(n, n.textContent, '1,501'); await new Promise(r=>setTimeout(r, 200)); tickNumber(n, n.textContent, '1,502');
      const a = [n.textContent, n.querySelector('.tk-old').dataset.d]; tickNumber(n, n.textContent, '1,503'); return [...a, n.innerHTML]; }), ['1,502', '1', '1,503']);
    // The amount in the box: drawn exactly over it, then gone, and typing takes it away at once.
    const over = await page.evaluate(async ()=>{ const q = document.getElementById('q'); q.value = 10; tickInput(q, 9, 10); await new Promise(r=>setTimeout(r, 60));
      const a = q.getBoundingClientRect(), b = document.querySelector('.tk-over').getBoundingClientRect(), t = document.querySelector('.tk-over>span').getBoundingClientRect();
      return {box:Math.abs(a.left - b.left) + Math.abs(a.top - b.top) + Math.abs(a.width - b.width), mid:Math.abs(t.left + t.width / 2 - a.left - a.width / 2), text:document.querySelector('.tk-over').textContent, hidden:getComputedStyle(q).color}; });
    assert.ok(over.box < .6 && over.mid < .8, JSON.stringify(over)); assert.equal(over.text, '10'); assert.match(over.hidden, /^rgba\(.*, 0\)$/);
    if(SHOTS) await page.screenshot({path:`${SHOTS}/${type.name()}-qty.png`, clip:{x:0, y:0, width:420, height:260}});
    await page.evaluate(()=>document.getElementById('q').dispatchEvent(new Event('input', {bubbles:true}))); assert.equal(await page.locator('.tk-over').count(), 0);
    assert.doesNotMatch(await page.evaluate(()=>getComputedStyle(document.getElementById('q')).color), /^rgba\(.*, 0\)$/);
    // The badge pops once when its number grows, not again for the same number.
    assert.deepEqual(await page.evaluate(()=>{ const b = document.getElementById('bd'), count = ()=>b.getAnimations().length, out = []; badgePop(b, 't', 1); out.push(count()); b.getAnimations().forEach(a=>a.finish()); badgePop(b, 't', 1); out.push(count()); badgePop(b, 't', 2); out.push(count()); return out; }), [1, 0, 1]);
    // Something new from Rico rings once; the same list again, or several at once, does not ring again; off is off.
    assert.deepEqual(await page.evaluate(async ()=>{
      let rings = 0, on = true; const tone = soundTone; soundTone = ()=>{ rings++; }; const was = [api, soundOn];
      api = async ()=>({ok:true, data:list}); lset('apiSession', {token:'x', account:'rozha', expiresAt:'2099-01-01T00:00:00Z'}); state.views = ['order', 'assistant']; state.roles = ['assistant']; soundOn = ()=>on; state.account = 'rozha';
      let list = [{id:1, read:true, kind:'note', at:new Date().toISOString(), en:'a'}]; rico.inbox = list; const out = [];
      const go = async l=>{ list = l; rings = 0; await ricoRefreshInbox(); out.push(rings > 0); };
      await go(list); await go([{...list[0], id:2, read:false}, ...list]); await go([{...list[0], id:3}, ...list]);
      lastNotify = -1e9; await go(list.map(x=>({...x}))); on = false; await go([{...list[0], id:9}, ...list]);
      soundTone = tone; [api, soundOn] = was; localStorage.clear(); state.account = null; rico.inbox = []; return out; }), [false, true, false, false, false]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
(async()=>{
  await new Promise(done=>server.listen(0, '127.0.0.1', done));
  try{ // GitHub installs Chromium only, so Safari's engine is tested where it is installed (the Mac).
    const engines = [chromium, webkit].filter(e=>e === chromium || existsSync(e.executablePath()));
    await Promise.all(engines.map(run)); console.log(`Numbers, badges and notification sound PASS (${engines.map(e=>e.name()).join(', ')})`); } finally { server.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });

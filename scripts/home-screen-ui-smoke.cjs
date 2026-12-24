/* Ricotta opened from the Home Screen of a phone (html.app-shell): layers stack differently there than in a
   browser tab. On 2026-12-23 the sign-in's light covered the keys, and the strip behind the time stayed green. */
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path');
const {existsSync} = require('node:fs');
const {chromium, webkit} = require('playwright');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json'};
const server = http.createServer(async(req, res)=>{
  const name = new URL(req.url, 'http://localhost').pathname, file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if(!file.startsWith(root)){ res.writeHead(403); res.end(); return; }
  try{ const body = await fs.readFile(file); res.writeHead(200, {'content-type':types[path.extname(file)] || 'application/octet-stream'}); res.end(name === '/' ? String(body).replace(/upgrade-insecure-requests;?/, '') : body); }
  catch{ res.writeHead(404); res.end(); }
});
async function run(type){
  const browser = await type.launch();
  try{
    for(const [colorScheme, width, height] of [['dark', 390, 797], ['light', 375, 600]]){
      const context = await browser.newContext({viewport:{width, height}, hasTouch:true, isMobile:true, colorScheme, serviceWorkers:'block'});
      await context.route(/supabase\.co/, r=>r.fulfill({status:401, contentType:'application/json', body:'{"error":"unauthorized"}'}));
      // Dark is the default; Automatic follows the phone.
      if(colorScheme === 'light') await context.addInitScript(()=>localStorage.setItem('ricottaOrders:look', '"auto"'));
      await context.addInitScript(()=>{
        Object.defineProperty(navigator, 'standalone', {get:()=>true});
        document.addEventListener('DOMContentLoaded', ()=>{
          const top = [...document.elementsFromPoint(innerWidth / 2, 2)].filter(e=>e !== document.documentElement);
          window.__startTop = {classes:top.map(e=>e.className || e.tagName), page:getComputedStyle(document.documentElement).backgroundColor};
        });
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(()=>typeof signSky !== 'undefined' && signSky.phase === 'pin', null, {timeout:15000});
      await page.waitForTimeout(1000);
      const seen = await page.evaluate(()=>{
        document.getElementById('signSky').style.pointerEvents = 'auto';   // the light counts as a cover now
        const reach = key=>{ const b = document.querySelector(`[data-key="${key}"]`), r = b.getBoundingClientRect(); return r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
        return {shell:document.documentElement.classList.contains('app-shell'), keys:['1','2','3','4','5','6','7','8','9','0','clear','back'].filter(k=>!reach(k)), start:window.__startTop};
      });
      assert.equal(seen.shell, true);
      assert.deepEqual(seen.keys, [], 'every key of the sign-in is on top and on the screen');
      assert.ok(!seen.start.classes.some(c=>String(c).includes('splash')), 'the loading screen does not touch the top edge');
      assert.equal(seen.start.page, colorScheme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(242, 242, 247)');
      await page.locator('[data-key="1"]').tap(); await page.locator('[data-key="2"]').tap();
      assert.equal(await page.evaluate(()=>state.pinBuffer), '12');
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
}
(async()=>{
  await new Promise(done=>server.listen(0, '127.0.0.1', done));
  // GitHub installs Chromium only, so Safari's engine is tested where it is installed (the Mac).
  const engines = [chromium, webkit].filter(e=>e === chromium || existsSync(e.executablePath()));
  try{ await Promise.all(engines.map(run)); console.log(`Home Screen app PASS (${engines.map(e=>e.name()).join(', ')})`); } finally { server.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });

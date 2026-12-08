/* Geometry and interaction checks against the actual app with fixture sessions only. */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium, webkit} = require('playwright');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const server = http.createServer(async (req,res)=>{
  const pathname = new URL(req.url,'http://localhost').pathname;
  const file = path.resolve(root,'.'+(pathname === '/' ? '/index.html' : pathname));
  try {
    if(!file.startsWith(root+path.sep)) throw Error('Outside the test site');
    const ext = path.extname(file), body = await fs.readFile(file);
    // WebKit applies HTTPS upgrading to our HTTP loopback fixture; don't alter the bundled app or deployed CSP.
    const fixture = process.env.ASSISTANT_UI_WEBKIT && ext === '.html' ? body.toString().replace(/upgrade-insecure-requests;?/g,'') : body;
    res.writeHead(200,{'Content-Type':mime[ext] || 'application/octet-stream'}).end(fixture);
  } catch { if(!res.headersSent) res.writeHead(404); res.end(); }
});
const near = (a,b,label)=>assert.ok(Math.abs(a-b) <= 1, `${label}: ${a} and ${b}`);
const center = async locator=>{
  const rect = await locator.boundingBox();
  assert.ok(rect,'expected a rendered control');
  return [rect.x+rect.width/2, rect.y+rect.height/2];
};
async function checkRicoPromptLayout(page, phone){
  const grid=page.locator('#ricoChips');
  // Gemini look: a phone shows no question lines; a computer shows them as one plain list.
  if(phone){assert.equal(await grid.isVisible(),false,'no question lines on a phone'); return;}
  assert.equal(await grid.evaluate(el=>getComputedStyle(el).flexDirection),'column','question lines stack in one list');
  for(const alignment of await grid.locator('.rico-chip').evaluateAll(buttons=>buttons.map(btn=>{
    const b=btn.getBoundingClientRect(), i=btn.querySelector('.rico-chip-ic').getBoundingClientRect(),
      glyph=btn.querySelector('.rico-chip-ic svg').getBoundingClientRect(),
      label=btn.querySelector('.rico-chip-label'), t=label.getBoundingClientRect();
    const center=r=>(r.top+r.bottom)/2;
    return {height:b.height,icon:Math.abs(center(b)-center(i)),glyph:Math.abs(center(i)-center(glyph)),label:Math.abs(center(b)-center(t)),
      inside:t.left>=b.left && t.right<=b.right,reading:label.scrollWidth<=label.clientWidth+1};
  }))){
    assert.ok(alignment.height>=44 && alignment.inside && alignment.reading && alignment.icon<1 && alignment.glyph<1 && alignment.label<1,JSON.stringify(alignment));
  }
}

async function verifyComposer(page,phone){
  // Gemini look (2026-12-08): the photo button lives inside the + menu, so the row is + and Send.
  assert.equal(await page.locator('#ricoAttachBtn').isVisible(),false,'photo button is inside the + menu');
  const {buttons,composerZone} = await page.locator('#ricoComposer').evaluate(form=>{
    const midpoint = el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return [x+width/2,y+height/2];
    };
    const buttons=['#ricoToolsBtn','#ricoSendBtn'].map(sel=>{
      const button=form.querySelector(sel);
      return {button:midpoint(button),icon:midpoint(button.querySelector('svg')),appearance:getComputedStyle(button).appearance};
    });
    return {buttons,composerZone:form.parentElement.className};
  });
  const middle=buttons[0].button[1];
  for(const b of buttons){
    const [x,y]=b.button, [ix,iy]=b.icon;
    near(y,middle,'composer buttons share one row');
    near(iy,y,'icon vertical center');
    near(ix,x,'icon horizontal center');
    assert.equal(b.appearance,'none','no native button-content inset');
  }
  assert.match(composerZone,phone ? /bottom-stack/ : /rico-comp-spot/);
}
async function verifyPlusMenu(page){
  const menu = page.locator('#ricoToolsMenu'), plus = page.locator('#ricoToolsBtn');
  await page.evaluate(()=>{state.views.push('receipts','stock','transfers');});
  await plus.click(); await menu.waitFor();
  assert.equal(await menu.getAttribute('data-mode'),'menu');
  assert.equal(await plus.getAttribute('aria-expanded'),'true');
  assert.equal(await menu.locator('[data-plus-photo]').count(),1,'the + menu has Add a photo');
  const bounds = await menu.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1,'menu stays on-screen horizontally');
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height + 1,'menu stays on-screen vertically');
  const stock = menu.locator('[data-tool=stock]');
  await stock.click();
  assert.equal(await page.locator('[data-tool-x=stock]').count(),1,'picked tool shows on the message box');
  if(!await menu.isVisible()){ await plus.click(); await menu.waitFor(); }
  assert.equal(await menu.locator('[data-tool=stock]').getAttribute('aria-selected'),'true');
  await plus.click();
  await menu.waitFor({state:'detached'});
  await page.locator('#ricoInput').fill('@sto');
  await menu.waitFor();
  assert.equal(await menu.getAttribute('data-mode'),'mention');
  await page.locator('#ricoInput').press('Escape');
}
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser = process.env.ASSISTANT_UI_WEBKIT ? await webkit.launch() : await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
    for(const [phone,lang,scheme] of [[false,'en','light'],[true,'ar','dark']]){
      const context = await browser.newContext({viewport:phone ? {width:390,height:780}:{width:1360,height:900},hasTouch:phone,serviceWorkers:'block',colorScheme:scheme,reducedMotion:'reduce'});
      await context.addInitScript(({phone,lang})=>{
        localStorage.setItem('ricottaOrders:lang',JSON.stringify(lang));
        localStorage.setItem('ricottaOrders:apiSession',JSON.stringify({token:'assistant-ui-fixture',account:'rozha',name:'Rozha',expiresAt:'2099-01-01T00:00:00Z'}));
        for(const key of ['toured','xtSeen','aiConsent2']) localStorage.setItem('ricottaOrders:'+key+':rozha','true');
        localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',String(Date.now()));
        window.__ricottaStillForTests=true;
        if(!phone){window.RICOTTA_NATIVE_SHELL=true; window.RICOTTA_MAC_SHELL=true;}
      },{phone,lang});
      await context.route('**/*',async route=>{
        const url = new URL(route.request().url());
        if(url.origin === origin) return route.continue();
        const key = url.pathname.split('/functions/v1/api/')[1];
        if(!key) return route.abort();
        const data = key === 'bootstrap' ? {account:'rozha',name:'Rozha',views:['order','history','assistant','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}} :
          key === 'draft' ? {cart:{},revision:0,conflicts:[]} : ['activity','devices','assistant/inbox'].includes(key) ? [] : {};
        return route.fulfill({json:data});
      });
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      const rico = page.locator('#ricoTopBtn');
      await rico.click();
      await checkRicoPromptLayout(page,phone);
      await verifyComposer(page,phone);
      await page.evaluate(()=>{rico.streaming=true; ricoRefreshComposer();});
            assert.equal(await page.locator('#ricoSendBtn.stop svg rect').count(),1);
      await verifyComposer(page,phone);
      await page.evaluate(()=>{rico.streaming=false; ricoRefreshComposer();});
      await verifyPlusMenu(page);
      if(phone){
        assert.equal(await page.locator('#ricoToolsBtn').getAttribute('aria-label'),'أضف صورة أو أداة');
        assert.equal(await page.locator('html.rtl.dark').count(),1);
      }
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('Assistant question lines, composer and + menu UI PASS: desktop and RTL phone alignment, + menu tools, @ mention, streaming state.');
  }finally{await browser?.close(); server.close();}
}
run().catch(e=>{console.error(e); process.exitCode=1;});

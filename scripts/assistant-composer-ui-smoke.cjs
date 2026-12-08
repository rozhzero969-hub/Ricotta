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
async function checkRicoPromptLayout(page, columns){
  const grid=page.locator('#ricoChips');
  assert.equal(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length),columns);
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
  const {buttons,composerZone,inputMiddle} = await page.locator('#ricoComposer').evaluate(form=>{
    const midpoint = el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return [x+width/2,y+height/2];
    };
    const buttons=['#ricoAttachBtn','#ricoToolsBtn','#ricoSendBtn'].map(sel=>{
      const button=form.querySelector(sel), label=button.querySelector('span');
      return {button:midpoint(button),icon:midpoint(button.querySelector('svg')),label:label ? midpoint(label) : null,
        appearance:getComputedStyle(button).appearance};
    });
    return {buttons,composerZone:form.parentElement.className,inputMiddle:midpoint(form.querySelector('#ricoInput'))[1]};
  });
  const middle=buttons[0].button[1];
  for(const [i,b] of buttons.entries()){
    const [x,y]=b.button, [ix,iy]=b.icon;
    near(y,middle,'composer buttons share one row');
    near(iy,y,'icon vertical center');
    if(i !== 1 || phone) near(ix,x,'icon horizontal center');
    else near(iy,b.label[1],'Tools icon and label share a centerline');
    assert.equal(b.appearance,'none','no native button-content inset');
  }
  assert.match(composerZone,phone ? /bottom-stack/ : /rico-comp-spot/);
  if(phone) assert.ok(Math.abs(inputMiddle-middle) < 5,'phone text stays in the controls row');
  else assert.ok(inputMiddle < middle,'desktop text is above the controls');
}
async function verifyPicker(page){
  const menu = page.locator('#ricoToolsMenu'), tools = page.locator('#ricoToolsBtn');
  const search = page.locator('#ricoToolsQ');
  // Tools follow the account's screens: without Receipts, Stock or Transfers the Ricotta Restaurant group is left out.
  assert.equal(await page.evaluate(()=>ricoToolsOpen().some(x=>x.group==='rr')),false,'no Ricotta Restaurant tools without those screens');
  await page.evaluate(()=>{state.views.push('receipts','stock','transfers');});
  const open = async()=>{await tools.click(); await menu.waitFor();};
  await open();
  await menu.locator('.rico-tools-title').waitFor();
  assert.equal(await search.evaluate(el=>document.activeElement===el),true);
  near((await center(search))[1],(await center(menu.locator('.rico-tools-search svg')))[1],'centered magnifier');
  assert.equal(await menu.locator('.rico-tools-group').count(),3);
  const bounds = await menu.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1,'popover stays on-screen horizontally');
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height + 1,'popover stays on-screen vertically');
  const first = menu.locator('[data-tool="rr_computer"]'), tile = first.locator('.rico-tool-ic');
  const [tileX,tileY]=await center(tile), [iconX,iconY]=await center(tile.locator('svg'));
  near(tileX,iconX,'tool tile horizontal center');
  near(tileY,iconY,'tool tile vertical center');
  near((await center(first.locator('.rico-tool-tx')))[1],(await center(tile))[1],'description stack and tool tile share a centerline');
  assert.equal(await first.locator('small').evaluate(el=>getComputedStyle(el).webkitLineClamp),'2');
  await search.fill('reads'); // Found only in the English description, not title or keyword.
  assert.deepEqual(await menu.locator('[role=option]').evaluateAll(rows=>rows.map(r=>r.dataset.tool)),['rr_computer']);
  await search.fill(''); await search.press('ArrowDown');
  assert.equal(await menu.locator('.hl').getAttribute('data-tool'),'stock');
  await search.press('Enter');
  await menu.waitFor({state:'detached'});
  assert.equal(await page.locator('[data-tool-x=stock]').count(),1);
  await open();
  const selected=menu.locator('[data-tool=stock]');
  assert.equal(await selected.getAttribute('aria-selected'),'true');
  const mark=selected.locator('.rico-tool-on');
  near((await center(mark))[1],(await center(mark.locator('svg')))[1],'centered selection check');
  await search.press('Escape');
  await menu.waitFor({state:'detached'});
  assert.equal(await page.locator('#ricoInput').evaluate(el=>document.activeElement===el),true);
  await page.locator('#ricoInput').fill('@sto');
  await menu.waitFor();
  assert.equal(await menu.getAttribute('data-mode'),'mention');
  assert.equal(await menu.locator('.rico-tools-head').count(),0,'mention menu stays compact');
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
      await checkRicoPromptLayout(page,phone ? 1 : 2);
      await verifyComposer(page,phone);
      await page.evaluate(()=>{rico.streaming=true; ricoRefreshComposer();});
      assert.equal(await page.locator('#ricoAttachBtn').isDisabled(),true);
      assert.equal(await page.locator('#ricoSendBtn.stop svg rect').count(),1);
      await verifyComposer(page,phone);
      await page.evaluate(()=>{rico.streaming=false; ricoRefreshComposer();});
      if(!phone) await verifyPicker(page);
      else {
        const tools=page.locator('#ricoToolsBtn');
        assert.equal(await tools.getAttribute('aria-label'),'الأدوات');
        await tools.tap();
        const menu=page.locator('#ricoToolsMenu');
        await menu.waitFor();
        const search = menu.locator('#ricoToolsQ');
        near((await center(menu.locator('.rico-tools-search svg')))[1],(await center(search))[1],'RTL search icon centered');
        assert.ok((await center(menu.locator('.rico-tools-search svg')))[0] > (await center(search))[0],'RTL search icon is at the leading edge');
        assert.equal(await page.locator('html.rtl.dark').count(),1);
      }
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('Assistant question layout, composer and Tools UI PASS: desktop and RTL phone icon alignment, focused search, keyboard navigation, description filtering, selected/streaming states.');
  }finally{await browser?.close(); server.close();}
}
run().catch(e=>{console.error(e); process.exitCode=1;});

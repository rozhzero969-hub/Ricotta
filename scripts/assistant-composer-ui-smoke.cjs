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
  assert.ok(await grid.isVisible(),'starter questions are available on both layouts');
  assert.equal(await grid.evaluate(el=>getComputedStyle(el).flexDirection),'column','question lines stack in one list');
  for(const alignment of await grid.locator('.rico-chip').evaluateAll(buttons=>buttons.filter(btn=>btn.offsetParent).map(btn=>{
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
  // Rico look (2026-12-08): the photo button lives inside the + menu, so the row is + and Send.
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
  const input=page.locator('#ricoInput'), original=await input.inputValue();
  await input.fill('Keep this message');
  await page.evaluate(()=>{rico.photo={thumb:'/icon-192.png'};ricoRepaintPhoto();});
  const remove=page.locator('[data-rico-photo-x]'), icon=remove.locator('svg');
  const box=await remove.boundingBox(), glyph=await icon.boundingBox();
  assert.ok(glyph.width<=14 && glyph.height<=14 && box.width>=24);
  for(const [axis,size] of [['x','width'],['y','height']]) near(box[axis]+box[size]/2,glyph[axis]+glyph[size]/2,'centered removal icon');
  await remove.click();
  assert.equal(await page.locator('.rico-photo-chip').count(),0);
  assert.equal(await input.inputValue(),'Keep this message');
  await input.fill(original);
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
  for(const id of ['rr_computer','use_app']){
    const item = menu.locator('[data-tool='+id+']');
    await item.click();
    const pill = page.locator('.rico-tool-pill').filter({has:page.locator('[data-tool-x='+id+']')});
    const offsets = await pill.evaluate(el=>{
      const y=n=>{const b=n.getBoundingClientRect();return b.y+b.height/2;};
      return [...el.querySelectorAll('svg')].map(svg=>y(svg)-y(el));
    });
    assert.ok(offsets.length===2 && offsets.every(n=>Math.abs(n)<1),id+': '+offsets);
    await pill.locator('button').click();
    await plus.click();
  }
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
async function verifyShift(page){
  // The shift tools speak the person's language, so expected messages are looked up the same way.
  const T=label=>page.evaluate(x=>shiftText(x),label);
  await page.evaluate(()=>{state.views.push('recipes','transfers','stock','receipts'); state.suppliers=[{id:'s1',name:'Market'}];render();});
  // The Shift workspace opens from Rico's sidebar (its pill under the suggestions was removed, 2026-12-16).
  const opener=page.locator('[data-side-shift]:visible, [data-shift-open]:visible').first();
  if(await opener.count()) await opener.click(); else await page.evaluate(()=>openShiftWorkspace());
  const sheet=page.locator('.shift-sheet'), act=k=>sheet.locator('[data-act="'+k+'"]'), field=k=>sheet.locator('[name="'+k+'"]');
  const go=async i=>{await sheet.locator('[data-mode="'+i+'"]').click();await sheet.locator('output').waitFor({state:'attached'});};
  // Render a valid EAN-13 in the camera's pixel space and force the Safari fallback.
  const scanned=await page.evaluate(async()=>{
    Object.defineProperty(window,'BarcodeDetector',{configurable:true,value:undefined});
    const digits='4006381333931', left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const invert=s=>[...s].map(x=>x==='1'?'0':'1').join('');
    const encoded='101'+[...digits.slice(1,7)].map((d,i)=>'LGLLGG'[i]==='L'?left[d]:[...invert(left[d])].reverse().join('')).join('')+'01010'+[...digits.slice(7)].map(d=>invert(left[d])).join('')+'101';
    const image=document.createElement('canvas');image.width=460;image.height=120;
    const ctx=image.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,460,120);ctx.fillStyle='black';
    [...encoded].forEach((bit,i)=>{if(bit==='1')ctx.fillRect(40+4*i,10,4,95);});
    const decoder=await shiftCameraDecoder();return (await decoder.detect(image))[0]?.rawValue;
  });
  assert.equal(scanned,'4006381333931');
  await go(4);await field('code').fill('123456');await field('item').evaluate(s=>{ s.value=[...s.options].find(o=>/Orange/.test(o.textContent)).value; s.dispatchEvent(new Event('change',{bubbles:true})); });await field('unit').fill('box');await field('factor').fill('12');await act('link').click();
  await sheet.getByText(await T('Barcode linked.')).waitFor();
  await act('lookup').click();await act('count').waitFor();assert.equal(await field('qty').inputValue(),'12');
  await act('count').click();await sheet.getByText(await T('Physical count saved'),{exact:false}).waitFor();
  await go(1);await act('inspect').click();await sheet.locator('output .sh-result').filter({hasText:'12 piece'}).first().waitFor();
  assert.doesNotMatch(await sheet.locator('output').textContent(),/T\d\d:\d\d:/);
  assert.equal(await sheet.locator('select:not([data-native]):not(.sel-native)').count(),0,'every list has the app\'s own look');
  await go(2);await field('zone').selectOption('Kitchen');await field('portions').fill('4');await act('plan').click();assert.match(await sheet.locator('output .sh-result.warn').last().textContent(),/2 piece/);
  await sheet.locator('[data-remove]').first().click();
  assert.ok(await act('draft').isHidden());
  await act('plan').click();
  await act('draft').click();await sheet.getByText(await T('Draft saved'),{exact:false}).waitFor();
  await go(5);await act('cutoff').click();await sheet.locator("p").filter({hasText:"Market · 16:00"}).first().waitFor();assert.doesNotMatch(await sheet.locator("p").filter({hasText:"Market · 16:00"}).first().textContent(),/16:00 · 0/,"order days show as weekday names, not numbers");
  await go(6);await field('name').fill('Orange');await field('supplier').fill('Market');await field('source').fill('order-1');await field('unit').fill('box');await field('qty').fill('2');await act('follow').click();
  const delivery=sheet.locator('[data-arrived]').last();await delivery.fill('1');await sheet.locator('[data-received]').last().click();await sheet.getByText(/Market · Orange · 1 box/).first().waitFor();
  const bounds=await sheet.locator('.sel-panel').boundingBox();assert.ok(bounds.width<=page.viewportSize().width+1);
  await sheet.locator('[data-close]').click();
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
      const rows=[], orange={name:'Orange',base:'piece',stock:{Kitchen:2,'Main Storage':20}};
      await context.route('**/*',async route=>{
        const url = new URL(route.request().url());
        if(url.origin === origin) return route.continue();
        const key = url.pathname.split('/functions/v1/api/')[1];
        if(!key) return route.abort();
        if(key==='rico/shift'){
          if(route.request().method()==='PUT'){const b=route.request().postDataJSON(), prior=rows.find(r=>r.id===b.id&&r.kind===b.kind);if((prior?.revision||0)!==b.revision)return route.fulfill({status:409,json:{}});const row={...b,revision:b.revision+1,updated_at:new Date().toISOString()};if(prior)Object.assign(prior,row);else rows.push(row);return route.fulfill({json:row});}
          return route.fulfill({json:{rows}});
        }
        if(key==='stock')return route.fulfill({json:{items:[orange]}});
        if(key==='transfers')return route.fulfill({json:{catalog:{titems:[orange],zones:['Main Storage','Kitchen']},transfers:[]}});
        if(key==='recipes')return route.fulfill({json:{recipes:[{id:'dish',name:'Juice',data:{lines:[{ingredient:'o',qty:1,unit:'piece'}]}}],units:[],ingredients:[{id:'o',name:'Orange',stock_item:'Orange'}],prices:{}}});
        const data = key === 'bootstrap' ? {account:'rozha',name:'Rozha',views:['order','history','assistant','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}} :
          key === 'draft' ? {cart:{},revision:0,conflicts:[]} : ['activity','devices','assistant/inbox'].includes(key) ? [] : {};
        return route.fulfill({json:data});
      });
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      const rico = page.locator('#ricoTopBtn');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await rico.click();
      const mini = page.locator('#ricoMini');
      await mini.locator('textarea').fill('Keep this draft');
      await page.locator("#ricoMini.on").waitFor(); await mini.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      const popup = await mini.boundingBox(), ask = await rico.boundingBox();
      assert.ok(Math.abs(popup.y-ask.y-ask.height-12)<2 && popup.x>=0 && popup.x+popup.width<=page.viewportSize().width, JSON.stringify({popup,ask}));
      await mini.locator('[data-rm-full]').click();
      assert.equal(await page.evaluate(()=>state.view),'assistant');
      await page.locator('#app').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      assert.equal(await page.locator('#ricoInput').inputValue(),'Keep this draft');
      await page.locator('#ricoInput').fill('');
      await page.emulateMedia({reducedMotion:'reduce'});
      if(!phone){
        // Maximised from the popup the usual sidebar stays; his own tab brings his own sidebar.
        assert.ok(!await page.locator('#ricoSide').isVisible());
        assert.ok(await page.locator('.bottomnav [data-view="order"]').isVisible(),'the usual sidebar stays');
        await page.locator('.bottomnav [data-view="assistant"]').click();
        await page.locator('#ricoSide').waitFor({timeout:2500});
      }
      await page.evaluate(()=>{
        rico.chats=[{id:'1',account:'rozha',title:'My chat'},{id:'2',account:'yunis',title:'Team chat'}];
        ricoRepaintChats();
      });
      const list=page.locator(phone?'#rdList':'#ricoSideList');
      assert.equal(await list.locator('[data-rico-who]').count(),0);
      await page.evaluate(()=>{
        state.views.push('receipts');
        rr.data = {helper:{online:true,limits:{bigTotal:100000,priceJump:30,rateMin:1500,rateMax:1800}}};
        rr.tg = {ready:false};
      });
      await page.locator(phone?'[data-rt-settings]':'#ricoSide [data-rico-settings-open]').click({timeout:3000});
      const settings = page.locator('.rico-set-sheet:not(.out) .sel-panel');
      await settings.waitFor();
      assert.deepEqual(await settings.evaluate(el=>[el.offsetWidth,el.offsetHeight]),[page.viewportSize().width,page.viewportSize().height]);
      assert.equal(await settings.locator('[data-sn-mode]').count(),3);
      assert.equal(await settings.locator('#rrStop').count(),1);
      assert(await settings.evaluate(el=>el.scrollWidth===el.clientWidth && el.querySelector('.rico-settings-body').scrollWidth===el.clientWidth));
      await settings.locator('[data-sn-mode="quiet"]').click();
      assert.equal(await page.evaluate(()=>notesMode()),'quiet');
      await settings.locator('[data-sn-mode="show"]').click();
      assert.equal(await settings.locator('[data-feature="soundRico"]').count(),1);
      assert(await settings.locator('[data-set-ai]').evaluate(el=>el.parentElement.offsetWidth===el.parentElement.parentElement.clientWidth));
      // His work on receipts and transfers has a page of its own, and Back returns.
      assert.equal(await settings.locator('#rrStop').isVisible(),false);
      await settings.locator('[data-set-work]').click();
      assert.equal(await settings.locator('#rrStop').isVisible(),true);
      await settings.locator('[data-set-back]').click();
      assert.equal(await settings.locator('[data-set-ai]').isVisible(),true);
      if(!phone){
        const row = settings.locator('label:has([data-set-ai])');
        await row.hover({position:{x:2,y:24},timeout:3000});
        assert(await row.evaluate(el=>el.matches(':hover') && getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'));
      }
      await settings.locator('[data-rico-who="yunis"]').click();
      if(phone){
        await settings.locator('[data-set-done]').click();
        await page.locator('[data-rt-chats]').click();
        assert.equal(await list.locator('[data-rico-who]').count(),0);
      }
      assert.equal(await list.locator('[data-side-open]').count(),1);
      assert.equal(await list.locator('[data-side-open]').getAttribute('data-side-open'),'2');
      if(phone){
        await page.evaluate(()=>rico.drawerClose?.());
        await page.locator('[data-rt-settings]').click({timeout:3000});
      }
      await settings.locator('[data-rico-who="all"]').click();
      await settings.locator('[data-set-done]').click();
      await page.evaluate(()=>{ricoLeave();});
      assert.equal(await page.evaluate(()=>sideFolded()),false);
      await rico.click();
      await page.locator('#ricoMini [data-rm-full]').click();
      assert.equal(await page.evaluate(()=>sideFolded()),false,'the usual sidebar stays');
      await page.waitForFunction(()=>!document.querySelector('.fly-under, .rico-mini'));
      await checkRicoPromptLayout(page,phone);
      assert.deepEqual(await page.evaluate(()=>{
        const previous=rico.inbox;
        ricoSetInbox([{id:1,kind:'overdue'},{id:2,kind:'note'}]);
        const ids=rico.inbox.map(m=>m.id);
        ricoSetInbox(previous);
        return ids;
      }),[2]);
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
      await verifyShift(page);
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('Assistant question lines, composer and + menu UI PASS: desktop and RTL phone alignment, + menu tools, @ mention, streaming state.');
  }finally{await browser?.close(); server.close();}
}
run().catch(e=>{console.error(e); process.exitCode=1;});

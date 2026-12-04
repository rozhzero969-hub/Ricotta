/* Browser checks for the Mac app's marks (macos/): html.mac-shell, html.see-through and html.theme-<name> apply
   only when the Mac app's flag is present, never in a browser, on a phone or in the iPhone app; the Settings
   rows for see-through, theme and app icon show only inside the Mac app and send only fixed words; the
   app's own words switch them. API calls are fixtures. */
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.UI_SITE_DIR?path.resolve(process.env.UI_SITE_DIR):path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(data);});});
const fixture={account:'rozha',name:'Rozha',views:['order','history','manage','assistant','suppliers','itemsAdmin','units','record','admin','settings'],
 suppliers:[{id:'d',name:'Dairy',phone:''}],units:[{id:'kg',en:'kg'}],items:[{id:'milk',name:'Milk',unit:'kg',supplierId:'d'}],pins:[],history:[{id:'report-fixture',date:new Date().toISOString(),entries:[{supplierId:'d',items:[{name:'Milk',qty:3,unit:'kg'},{name:'Yogurt',qty:2,unit:'kg'}]}]}],devices:[],activity:[],inbox:[]};
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH || undefined});const url='http://127.0.0.1:'+server.address().port;try{
 async function open(flags, options = {}){
  const ctx=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'block',...options});
  await ctx.addInitScript(flags=>{Object.assign(window,flags);window.__posted=[];window.webkit={messageHandlers:{ricotta:{postMessage:w=>window.__posted.push(w)}}};
   localStorage.setItem('ricottaOrders:toured:rozha','true');localStorage.setItem('ricottaOrders:xtSeen:rozha','true');localStorage.setItem('ricottaOrders:apiSession',JSON.stringify({token:'mac-fixture',account:'rozha',name:'Rozha',expiresAt:'2099-01-01T00:00:00Z'}));localStorage.setItem('ricottaOrders:lang',JSON.stringify(flags.demoLang || 'en'));localStorage.setItem('ricottaOrders:aiConsent2:rozha','true');localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',String(Date.now()));},flags);
  const task = {id:'10000000-0000-4000-8000-000000000002',kind:'remind',text:'Check stock',time:'22:00',days:[1,4],enabled:true};
  await ctx.route('**/functions/v1/api/**',async route=>{const endpoint=new URL(route.request().url()).pathname.split('/api/')[1];let data={ok:true};
   if(endpoint==='assistant/chat'){
     return route.fulfill({status:200,contentType:'application/x-ndjson',body:'{"type":"text","text":"Fixture stock reply."}\n{"type":"done"}\n'});
   }
   if(endpoint==='bootstrap')data={...fixture,streak:{count:12,lit:true},draft:{cart:{},revision:0}};else if(endpoint==='draft')data={cart:{},revision:0,conflicts:[]};else if(endpoint==='auth/security')data={required:false};
   else if(['devices','activity','assistant/inbox'].includes(endpoint))data=[];
   else if(endpoint==='rico-routines')data=[task];
   else if(endpoint==='rico-routines/'+task.id && route.request().method()==='PUT') Object.assign(task,route.request().postDataJSON());
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.locator('#orderResults').waitFor();await page.waitForSelector('#splash',{state:'detached'});
  return {ctx,page,errors,cls:()=>page.evaluate(()=>[...document.documentElement.classList].filter(c=>/^(mac-|see-through|theme-)/.test(c)).sort())};
 }
 const settingsRows=page=>page.evaluate(()=>{goView('settings');return ['seeThroughSwitch'].map(id=>!!document.getElementById(id)).concat(document.querySelectorAll('[data-mac-picker]').length);});

 // The real History launcher opens the new report on desktops and an RTL phone.
 for(const [lang, width, colorScheme] of [['en', 1280, 'light'], ['ar', 375, 'dark']]){
  const {ctx,page,errors}=await open({demoLang:lang},{viewport:{width,height:800},colorScheme,reducedMotion:'reduce'});
  const previous = await page.evaluate(()=>{
    const month=prevMonthKey();
    state.history.push({id:'previous-report-fixture',date:month+'-01T12:00:00Z',by:'rozha',entries:[]});
    state.months=[{month,orders:9,activeDays:3,lines:12,byWeekday:[0,4,2,0,1,2,0],topItems:[{name:'Archive item',times:5}],suppliers:[],byPerson:{rozha:9}}];
    return month;
  });
  await page.locator('.navbtn[data-view=history]').filter({visible:true}).first().click();
  const openButton=page.locator('#reportOpen');
  await openButton.click();
  const report=page.getByRole('dialog').filter({has:page.locator('#reportHeading')});
  await report.waitFor();
  assert.equal(await report.locator('.report-overview-metrics dd').count(),3);
  assert.equal(await report.locator('.report-grade, .pulse-ring, .pulse-days').count(),0);
  assert.equal(await report.locator('.report-overview-compare').count(),1);
  assert.ok(await report.locator('.report-overview-activity li').count()>=1,'order activity is summarized');
  await report.locator('.report-overview-daily summary').click();
  assert.ok(await report.locator('.report-overview-daily li').first().isVisible(),'exact-day counts are still accessible');
  await report.locator('select').selectOption(previous);
  assert.deepEqual(await report.locator('.report-overview-metrics dd').allTextContents(),['9','3','12']);
  assert.equal(await report.locator('.report-overview-bars li').count(),7,'archive charts use available weekday totals');
  assert.equal(await report.getByText('Archive item',{exact:true}).count(),1);
  assert.equal(await report.locator('[data-report-file=excel]').count(),0);
  assert.equal(await report.locator('[data-report-file=pdf]').count(),1);
  await report.locator('select').selectOption('all');
  assert.deepEqual(await report.locator('.report-overview-metrics dd').allTextContents(),['10','4','14']);
  assert.equal(await report.locator('[data-report-file]').count(),0);
  assert.equal(await page.locator('html').getAttribute('dir'),lang === 'ar' ? 'rtl' : 'ltr');
  assert.equal(await report.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'no horizontal scrolling on either layout');
  await report.locator('[data-report-close]').focus();
  await page.keyboard.press('Tab');
  assert.equal(await report.locator('select').evaluate(el=>el===document.activeElement),true,'focus stays within the report');
  await page.keyboard.press('Escape');
  await report.waitFor({state:'detached'});
  assert.equal(await openButton.evaluate(el=>el===document.activeElement),true,'the History launcher regains focus');
  assert.deepEqual(errors,[]);
  await ctx.close();
 }

 // A browser, a phone, the iPhone app, or someone setting only the other flags: nothing changes.
 for(const flags of [{}, {RICOTTA_NATIVE_SHELL:true}, {RICOTTA_SEE_THROUGH:true, RICOTTA_THEME:'pink', RICOTTA_APP_ICON:'dark'}, {RICOTTA_MAC_SHELL:'yes', RICOTTA_SEE_THROUGH:true}]){
  const {ctx,page,errors,cls}=await open(flags);
  assert.deepEqual(await cls(),[],'no Mac classes with '+JSON.stringify(flags));
  assert.deepEqual(await settingsRows(page),[false,0],'no Mac rows in Settings with '+JSON.stringify(flags));
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ricotta-mac',{detail:'see-through-on'})));
  assert.deepEqual(await cls(),[],'the app\'s words do nothing outside the Mac app');
  assert.deepEqual(errors,[]);await ctx.close();
 }
 // Only the native Mac wrapper shows five themes and the default plus nine supplied icons.
 {const {ctx,page,errors,cls}=await open({RICOTTA_NATIVE_SHELL:true,RICOTTA_MAC_SHELL:true,RICOTTA_SEE_THROUGH:true,RICOTTA_THEME:'cosmetic',RICOTTA_APP_ICON:'discord'},{reducedMotion:'reduce'});
  assert.deepEqual(await cls(),['mac-shell','see-through','theme-cosmetic']);
  assert.deepEqual(await settingsRows(page),[true,1]);
  await page.locator('[data-mac-picker]').click();
  assert.deepEqual(await page.locator('[data-mac-theme]').evaluateAll(xs=>xs.map(x=>x.dataset.macTheme)),['ricotta','cosmetic','beauty','glass','blue']);
  assert.equal(await page.locator('.mac-theme-preview .order-hero').count(),1,'the preview shows the order card');
  assert.equal(await page.locator('.mac-theme-preview .rico-ic-orb').count(),1,'and Ricotta Assistant in the theme');
  assert.equal(await page.locator('[data-mac-icon]').count(),9);
  assert.equal(await page.locator('[data-mac-icon=ricotta-mark]').count(),0,'Ricotta R is gone');
  await page.locator('[data-mac-theme=beauty]').click();
  await page.locator('[data-preview-mode=dark]').click();
  assert.deepEqual(await cls(),['mac-shell','see-through','theme-cosmetic']);
  assert.equal(await page.locator('.mac-theme-preview').getAttribute('data-palette'),'beauty');
  assert.equal(await page.locator('.mac-theme-preview').getAttribute('data-mode'),'dark');
  await page.locator('[data-mac-icon=beauty-feather]').click();
  await page.locator('[data-picker-cancel]').click();
  await page.locator('.mac-picker-sheet').waitFor({state:'detached'});
  const appearanceMessages = ()=>page.evaluate(()=>window.__posted.filter(w=>typeof w==='string' && /^(theme|icon):/.test(w)));
  assert.deepEqual(await appearanceMessages(),[]);
  await page.locator('[data-mac-picker]').click();
  assert.equal(await page.locator('[data-mac-icon=ricotta]').getAttribute('aria-checked'),'true');
  await page.locator('[data-mac-theme=beauty]').click();
  await page.locator('[data-mac-icon=beauty-feather]').click();
  await page.locator('[data-picker-done]').click();
  await page.locator('.mac-picker-sheet').waitFor({state:'detached'});
  assert.deepEqual(await cls(),['mac-shell','see-through','theme-beauty']);
  await page.locator('[data-dark=on]').click();
  await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
  await page.locator('[data-dark=off]').click();
  await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
  await page.locator('[data-mac-picker]').click();
  await page.locator('[data-reset-icon]').click();
  await page.locator('[data-picker-done]').click();
  await page.locator('.mac-picker-sheet').waitFor({state:'detached'});
  assert.deepEqual(await appearanceMessages(), ['theme:beauty','icon:beauty-feather','icon:ricotta']);
  const report = await page.evaluate(()=>window.__posted.find(x=>x?.kind==='monthly-report').report);
  assert.equal(report.orders,1);
  assert.equal(report.lines,2);
  assert.equal(report.days,1);
  assert.equal(report.daily[report.elapsed - 1],1);
  assert.equal(report.streak,12);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ricotta-mac',{detail:'widget:report'})));
  await page.locator('#reportFull').waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ricotta-mac',{detail:'widget:assistant'})));
  assert.equal(await page.evaluate(()=>state.view),'assistant','widget opens Ricotta Assistant');
  const id = '77918325-8ee5-49e9-b91f-e4fbf4ed7540';
  await page.evaluate(id=>ricoSetInbox([{id,kind:'routine',at:new Date().toISOString(),en:'Do your receipts',read:false}]),id);
  assert.deepEqual(await page.evaluate(()=>window.__posted.find(x=>x?.kind==='rico-reminder')),{kind:'rico-reminder',id,body:'Do your receipts'});
  // Scheduled asks macOS whether alerts are on, and offers Turn on only when they are off.
  await page.evaluate(()=>{goView('assistant');openRicoScheduled();});
  const sched = page.locator('.sched-sheet:not(.out)');
  await sched.waitFor();
  assert.equal(await page.evaluate(()=>window.__posted.includes('notifications-status')),true,'asks macOS');
  const macSay = w=>page.evaluate(w=>window.dispatchEvent(new CustomEvent('ricotta-mac',{detail:w})),w);
  await macSay('notifications-on');
  assert.equal(await sched.locator('.sched-delivery').count(),0,'no Turn on when alerts are already on');
  await macSay('notifications-off');
  await sched.locator('[data-sched-notify]').click();
  assert.equal(await page.evaluate(()=>window.__posted.includes('enable-rico-notifications')),true);
  await macSay('notifications-on');
  await sched.locator('.sched-delivery').waitFor({state:'detached'});
  await page.keyboard.press('Escape'); await sched.waitFor({state:'detached'});
  // Settings: the Mac app says whether macOS shows its alerts (never the browser message).
  await page.evaluate(()=>goView('settings'));
  await page.locator('.mac-notif-row').waitFor();
  assert.equal(await page.locator('.mac-notif-state').count(),1,'On is shown when macOS allows alerts');
  assert.doesNotMatch(await page.locator('#mainContent').innerText(),/This browser can/);
  await macSay('notifications-off');
  await page.locator('#macNotifOn').waitFor();
  assert.deepEqual(errors,[]);await ctx.close();}
 // Brand themes stay readable: dark fields are dark (not the light theme's box), Cosmetic's "on" switch has a
 // black knob in dark, and a card button keeps the card's ink in light (Check now was white on white).
 for(const theme of ['cosmetic','beauty','glass','blue']) for(const colorScheme of ['light','dark']){
  const {ctx,page,errors}=await open({RICOTTA_NATIVE_SHELL:true,RICOTTA_MAC_SHELL:true,RICOTTA_THEME:theme},{colorScheme});
  const look = await page.evaluate(()=>{
   goView('settings');
   const box = document.createElement('section'); box.className = 'hero-card'; box.innerHTML = '<button type="button" class="rr-ctl">Check now</button>';
   document.getElementById('mainContent').appendChild(box);
   const b = getComputedStyle(box.querySelector('.rr-ctl')), on = document.querySelector('.check-row input[type=checkbox]:checked');
   return {dark:document.documentElement.classList.contains('dark'), box:getComputedStyle(document.documentElement).getPropertyValue('--rr-box').trim(),
    btn:[b.color,b.backgroundColor], knob:on ? getComputedStyle(on,'::after').backgroundColor : null};
  });
  assert.equal(look.dark,colorScheme==='dark');
  if(look.dark) assert.ok(!['#f2f2f2','#f6f0e2'].includes(look.box),theme+' dark fields use a dark box, not '+look.box);
  else assert.notEqual(look.btn[1],'rgb(242, 242, 242)',theme+' card button is not a light field');
  if(look.dark && theme==='cosmetic') assert.equal(look.knob,'rgb(11, 11, 12)','Cosmetic dark switch knob is black');
  assert.deepEqual(errors,[]);await ctx.close();
 }
 // Desktop tooltip uses real Order controls, and all 22 scenes render without duplicate live IDs.
 {const {ctx,page,errors}=await open({});
  await settingsRows(page);
  const swipe = page.locator('label.preference-row').filter({has:page.locator('[data-feature="swipe"]')});
  await swipe.hover();
  const tip = page.locator('#settingHelp');
  await tip.waitFor();
  const demo = tip.locator('.setting-demo');
  assert.deepEqual(await demo.locator('.qty-input').evaluateAll(inputs=>inputs.map(input=>input.value)),['0','3']);
  assert.equal(await demo.evaluate(el=>el.inert),true);
  if(process.env.RICOTTA_THEME_PREVIEW_DIR) await page.screenshot({path:path.join(process.env.RICOTTA_THEME_PREVIEW_DIR,'swipe-desktop.png'),animations:'disabled'});
  await page.keyboard.press('Escape'); await tip.waitFor({state:'detached'});
  const previews = await page.evaluate(()=>[...SETTING_PREVIEW_IDS].map(id=>{
   const template=document.createElement('template');template.innerHTML=helpBody(id,id);
   return {id, empty:!template.content.querySelector('.demo-screen')?.children.length,
    hasId:!!template.content.querySelector('.setting-demo [id]:not(linearGradient)'),text:template.content.textContent};
  }));
  assert.equal(previews.length,21);
  previews.forEach(({id,empty,hasId,text})=>{
   assert.equal(empty,false,id);assert.equal(hasId,false,id);assert.doesNotMatch(text,/undefined|NaN/,id);
  });
  assert.deepEqual(errors,[]);await ctx.close();
 }
 {const {ctx,page,errors}=await open({demoLang:'ku'},{viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.evaluate(()=>{goView('assistant');openRicoScheduled();});
  const scheduled = page.locator('.sched-sheet:not(.out)');
  await scheduled.locator('[data-sched-edit]').tap();
  const schedClock = scheduled.locator('#schedClock');
  await schedClock.tap();
  await schedClock.fill('١١:٣٧ د.ن');
  assert.equal(await scheduled.isVisible(),true,'the panel stays open while changing the time');
  await scheduled.locator('button[type=submit]').tap();
  await scheduled.locator('[data-sched-edit]').waitFor();
  assert.equal(await page.evaluate(()=>scheduleClock('12 AM')),'00:00');
  assert.equal(await page.evaluate(()=>scheduleClock('12:43 PM')),'12:43');
  assert.equal(await page.evaluate(()=>scheduleClock('9')) ,null);
  await scheduled.locator('[data-sched-new]').tap();
  await scheduled.waitFor({state:'hidden'});
  assert.ok(await page.locator('#ricoInput').evaluate(el=>el === document.activeElement),'New task starts in chat');
  const initial = await page.evaluate(()=>{goView('settings');return featureOn('swipe');});
  const info = page.locator('[data-help="swipe"]');
  await info.tap();
  const sheet = page.locator('.help-sheet:not(.out)');
  await sheet.waitFor();
  assert.equal(await sheet.locator('.demo-touch').isHidden(),true,'reduce motion keeps the comparison and hides the moving touch marker');
  assert.equal(await sheet.locator('.demo-swipe').evaluate(el=>getComputedStyle(el).getPropertyValue('--swipe-distance').trim()),'-72px');
  assert.equal(await sheet.locator('.demo-screen .qty-input').last().inputValue(),'3');
  if(process.env.RICOTTA_THEME_PREVIEW_DIR) await page.screenshot({path:path.join(process.env.RICOTTA_THEME_PREVIEW_DIR,'swipe-mobile.png'),animations:'disabled'});
  await sheet.locator('.help-close').tap();
  assert.equal(await page.evaluate(()=>featureOn('swipe')),initial,'tutorial does not toggle the setting');
  assert.deepEqual(errors,[]);await ctx.close();
 }
 for(const width of [375,1280]){
  const {ctx,page,errors}=await open({}, {viewport:{width,height:812},reducedMotion:'reduce'});
  await page.evaluate(()=>goView('assistant'));
  const composer = page.locator('#ricoInput');
  await composer.fill('How much milk is left?');
  const previous = await composer.elementHandle();
  await composer.press('Enter');
  await page.getByText('Fixture stock reply.',{exact:true}).waitFor();
  assert.equal(await previous.evaluate(node=>node.isConnected && document.activeElement === node),true,'composer stays mounted and focused');
  assert.equal(await page.locator('[data-rico-copy]').count(),1);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 console.log('Mac shell and Settings UI PASS: five Mac themes, nine Mac icons, native reminder handoff, widget link, scheduled task edit, desktop and touch tutorials, reduced motion, native messages');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

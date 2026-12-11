/* Browser checks and photos for the 2026-12-11 fixes (Rozh): the rate and streak pill, Rico's new mark on
   Order (Ask Rico), Rico's home (Shift workspace pill, soft glow, message box), the item count beside a
   supplier, the Food / Expenses switch (only on computers; the phone app switches with a pull down), the
   pull-down spark and What's new. Phone in light, dark, Kurdish and Arabic, and a computer. The photos go to
   a /tmp/ricotta-ui-look- folder (the CI job keeps them as ui-smoke-screenshots). Other looks for the pill and the
   count are drawn from extra styles here only, for Rozh to compare. All API calls are local fixtures. */
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const root=process.env.UI_SITE_DIR?path.resolve(process.env.UI_SITE_DIR):path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'ricotta-ui-look-'));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(data);});});
const fixture={account:'rozha',name:'Rozha',views:['order','history','assistant','receipts','transfers','stock','recipes','manage','suppliers','itemsAdmin','settings'],expenses:true,
  suppliers:[{id:'m',name:'Magical Dessert Company',phone:'07501234567',buys:'food'},{id:'s',name:'Vegetables',phone:'07501234568',buys:'food'},{id:'c',name:'Paper Co',phone:'',buys:'expenses'}],
  units:[{id:'kg',en:'kg'},{id:'pc',en:'piece'},{id:'pk',en:'pack'}],
  items:[{id:'ice',name:'Ice cream',unit:'pk',supplierId:'m',kind:'food'},{id:'cake',name:'Cheesecake',unit:'pc',supplierId:'m',kind:'food'},{id:'waf',name:'Waffles',unit:'pk',supplierId:'m',kind:'food'},
   {id:'tom',name:'Tomatoes',unit:'kg',supplierId:'s',kind:'food'},{id:'cuc',name:'Cucumbers',unit:'kg',supplierId:'s',kind:'food'},{id:'tea',name:'Tea',unit:'pk',supplierId:'c',kind:'expense'}],
  pins:[],history:[{id:'h1',date:'2026-12-08T14:30:00Z',by:'yunis',entries:[{supplierId:'s',supplierName:'Vegetables',items:[{itemId:'tom',name:'Tomatoes',qty:3,unit:'kg'},{itemId:'cuc',name:'Cucumbers',qty:2,unit:'kg'}]},{supplierId:'m',supplierName:'Magical Dessert Company',items:[{itemId:'ice',name:'Ice cream',qty:4,unit:'pk'}]}]}],devices:[],activity:[],inbox:[]};
// A recipe whose cost moved: eggs went up, milk went up, so "Cost over time" has a then and a now.
const dayAgo=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
const book={categories:[{id:'cakes',name:'Cakes',color:'butter',sort:1}],units:[{id:'pcs',en:'pcs'},{id:'g',en:'g'},{id:'ml',en:'ml'}],
  ingredients:[{id:'egg',name:'Eggs',stock_item:'Eggs',unit:'pcs',category:'',version:1},{id:'flour',name:'Flour',stock_item:'Flour',unit:'g',category:'',version:1},{id:'milk',name:'Milk',stock_item:'Milk',unit:'ml',category:'',version:1}],
  stock:[{name:'Eggs',base:'pcs',count:null,buy:null,state:'ok'},{name:'Flour',base:'g',count:null,buy:null,state:'ok'},{name:'Milk',base:'ml',count:null,buy:null,state:'ok'}],
  prices:{Eggs:{perBase:250,base:'pcs',currency:'IQD',day:dayAgo(9),supplier:'Farm',unit:'pcs',cost:250},Flour:{perBase:1.5,base:'g',currency:'IQD',day:dayAgo(60),supplier:'Mill',unit:'kg',cost:1500},Milk:{perBase:2,base:'ml',currency:'IQD',day:dayAgo(20),supplier:'Dairy',unit:'L',cost:2000}},
  history:{Eggs:[[dayAgo(60),200],[dayAgo(9),250]],Milk:[[dayAgo(60),1.5],[dayAgo(20),2]]},
  recipes:[{id:'00000000-0000-4000-8000-0000000000c1',name:'Strawberry cake',version:1,data:{category:'cakes',price:6000,currency:'IQD',notes:'',steps:[''],lines:[{ingredient:'egg',qty:4,unit:'pcs'},{ingredient:'flour',qty:300,unit:'g'},{ingredient:'milk',qty:200,unit:'ml'}]}}],
  pricesReady:true,stockAt:new Date().toISOString(),marginMin:60,covers:{},alerts:[]};
const NO_THENNOW=`.rc-thennow{display:none!important}`;
const variants=[['en','light'],['en','dark'],['ku','light'],['ar','dark']];
// Other looks to compare, drawn on top of the app's own styles (option A is the one in style.css).
const PILL_B=`.tb-glass{height:44px!important;padding:4px!important}.tb-glass .chip.fx-chip,.tb-glass .chip.streak-chip{height:36px!important}.tb-stack{flex-direction:row!important;align-items:center!important;gap:6px!important}.tb-stack>small{font-size:.75rem!important}`;
const PILL_C=`.tb-glass{background:none!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;padding:0!important;gap:8px!important}.tb-glass>.chip+.chip::before{display:none!important}.tb-glass .chip.fx-chip,.tb-glass .chip.streak-chip{height:46px!important;background:var(--lg)!important;box-shadow:var(--lg-hi),var(--lg-shadow)!important;-webkit-backdrop-filter:var(--lg-blur);backdrop-filter:var(--lg-blur)}`;
const COUNT_B=`html .supplier-item-count{min-width:22px!important;height:22px!important;padding:0 7px!important;border-radius:999px!important;box-shadow:inset 0 0 0 1px var(--line-strong)!important;font-size:.75rem!important;font-weight:600!important;color:var(--ink-soft)!important}`;
const NO_HINT=`.kind-hint{display:none!important}`;
const center=r=>r.top+r.height/2;
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});const report=[];
 try{
  const open=async({lang,scheme,phone})=>{
   const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:820},deviceScaleFactor:phone?3:2,isMobile:phone,hasTouch:phone,serviceWorkers:'block',colorScheme:scheme,reducedMotion:'reduce'});
   await ctx.addInitScript(({lang})=>{for(const k of ['toured','xtSeen','aiConsent2'])localStorage.setItem('ricottaOrders:'+k+':rozha','true');
    localStorage.setItem('ricottaOrders:ricoBriefing:rozha',JSON.stringify(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())));
    localStorage.setItem('ricottaOrders:apiSession',JSON.stringify({token:'look-fixture',account:'rozha',name:'Rozha',expiresAt:'2099-01-01T00:00:00Z'}));
    localStorage.setItem('ricottaOrders:lang',JSON.stringify(lang));localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',String(Date.now()));window.__ricottaStillForTests=true;},{lang});
   await ctx.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin===origin)return route.continue();const key=url.pathname.split('/functions/v1/api/')[1];if(!key)return route.abort();
    let data={};if(key==='bootstrap')data={...fixture,draft:{cart:{},revision:0}};else if(key==='draft')data={cart:{},revision:0,conflicts:[]};else if(key==='auth/security')data={required:false};
    else if(['devices','activity','assistant/inbox'].includes(key))data=[];
    else if(key==='recipes')data=book;
    else if(key==='fx')data={rate:166000,last:{rate:167000,change:-1000},day:{rate:167000,change:-1000},at:new Date().toISOString()};
    return route.fulfill({json:data});});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);await page.locator('#splash').waitFor({state:'detached'});await page.locator('#orderResults').waitFor();
   // The Home Screen app on a phone; a streak of 60 and today's rate on the pill.
   await page.evaluate(phone=>{if(phone)document.documentElement.classList.add('app-shell');state.streak={count:60,best:60,lit:true,alive:true,recoverable:0};
    fxData={rate:166000,last:{rate:167000,change:-1000},day:{rate:167000,change:-1000}};render();},phone);
   await page.waitForTimeout(250);return {ctx,page,errors};
  };
  const shot=async(page,name,opts={})=>{const file=path.join(out,name+'.png');await page.screenshot({path:file,...opts});report.push(name);};
  const withCss=async(page,css,fn)=>{const h=await page.addStyleTag({content:css});await page.waitForTimeout(80);await fn();await h.evaluate(el=>el.remove());};

  for(const [lang,scheme] of variants){
   const tag=lang+'-'+scheme,{ctx,page,errors}=await open({lang,scheme,phone:true});
   // Order: the pill, Ask Rico with the new mark, no Food / Expenses switch (the pull does it), the count.
   assert.equal(await page.locator('.kind-switch').isVisible(),false,'no Food / Expenses switch in the phone app');
   assert.equal(await page.locator('.kind-hint').isVisible(),true,'the pull hint stays');
   assert.equal(await page.locator('#ricoFloat svg.rico-mark').count(),1,'Ask Rico shows the new mark');
   assert.equal(await page.locator('#ricoFloat .rico-bot').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','no pale circle behind the mark');
   assert.equal(await page.locator('.supplier-item-count').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','no box behind the count');
   await shot(page,'order-'+tag);
   if(tag==='en-light'){
    await withCss(page,NO_HINT,()=>shot(page,'order-no-hint-'+tag));
    await withCss(page,PILL_B,()=>shot(page,'pill-option-B-'+tag,{clip:{x:0,y:0,width:390,height:130}}));
    await withCss(page,PILL_C,()=>shot(page,'pill-option-C-'+tag,{clip:{x:0,y:0,width:390,height:130}}));
    await shot(page,'pill-option-A-'+tag,{clip:{x:0,y:0,width:390,height:130}});
    await withCss(page,COUNT_B,()=>shot(page,'count-option-B-'+tag));
   }
   if(tag==='en-dark'){await withCss(page,PILL_B,()=>shot(page,'pill-option-B-'+tag,{clip:{x:0,y:0,width:390,height:130}}));await withCss(page,PILL_C,()=>shot(page,'pill-option-C-'+tag,{clip:{x:0,y:0,width:390,height:130}}));}
   // Rico's home: the glow, the Shift workspace pill and the message box above the tab bar.
   await page.evaluate(()=>goView('assistant'));await page.locator('#ricoComposer').waitFor();await page.waitForTimeout(300);
   const shift=page.locator('.q-shift');
   if(await shift.count()){
    const m=await shift.evaluate(b=>{const r=b.getBoundingClientRect(),i=b.querySelector('svg').getBoundingClientRect(),s=b.querySelector('span'),range=document.createRange();range.selectNodeContents(s);const t=range.getBoundingClientRect();
     return {pill:[r.top,r.height],icon:[i.top,i.height],text:[t.top,t.height],display:getComputedStyle(b).display,align:getComputedStyle(b).alignItems};});
    console.log('Shift workspace pill '+tag+': '+JSON.stringify(m));
    const pill=m.pill[0]+m.pill[1]/2,icon=m.icon[0]+m.icon[1]/2,text=m.text[0]+m.text[1]/2;
    assert.ok(Math.abs(icon-pill)<=1&&Math.abs(icon-text)<=1.5,'Shift workspace icon centred: '+JSON.stringify(m));
   } else console.log('No Shift workspace pill for '+tag);
   assert.equal(await page.locator('#ricoTopBtn svg.rico-mark, .rico-pill-ic svg.rico-mark').count()>0,true,'the Rico picker shows the new mark');
   await shot(page,'rico-home-'+tag);
   // History: a WhatsApp button on each past order, with the order as text (12-hour Baghdad time).
   await page.evaluate(()=>goView('history'));await page.waitForTimeout(300);
   const wa=page.locator('.hist-wa').first();
   if(await wa.count()){
    const href=await wa.getAttribute('href'),text=decodeURIComponent(href.split('text=')[1]);
    assert.match(href,/^(whatsapp:\/\/send|https:\/\/wa\.me\/)\?text=/,'opens WhatsApp');
    assert.match(text,/Tomatoes - 3/,'the items and amounts');assert.match(text,/Vegetables/,'the supplier');
    if(lang==='en')assert.match(text,/5:30\sPM/,'12-hour Baghdad time: '+text);
    await wa.scrollIntoViewIfNeeded();await page.evaluate(()=>{const c=document.querySelector('.hist-card');c&&c.scrollIntoView({block:'center'});});await page.waitForTimeout(150);
    await shot(page,'history-'+tag);
   } else console.log('No History card for '+tag);
   // What's new: the new mark at the top and on Ask Rico.
   await page.evaluate(()=>openWhatsNew());await page.waitForTimeout(400);await shot(page,'whats-new-'+tag);
   // The pull-down on Order: Spark (the new mark) and where the pull goes.
   await page.evaluate(()=>goView('order'));await page.locator('#orderResults').waitFor();await page.waitForTimeout(200);
   await page.evaluate(async()=>{const el=document.querySelector('.order-hero')||document.querySelector('#orderResults'),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+10;
    const touch=dy=>new Touch({identifier:1,target:el,clientX:x,clientY:y+dy});const fire=(type,dy)=>el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:[touch(dy)],changedTouches:[touch(dy)]}));
    fire('touchstart',0);for(let dy=10;dy<=200;dy+=20){fire('touchmove',dy);await new Promise(r=>requestAnimationFrame(r));}});
   await page.waitForTimeout(150);
   assert.equal(await page.locator('#pullSpark svg.rico-mark').count(),1,'the pull-down spark is the new mark');
   await shot(page,'pull-down-'+tag);
   // A recipe's cost over time: no chart, the first cost and today's side by side, then what moved it.
   await page.evaluate(()=>goView('recipes'));await page.waitForFunction(()=>recipeBook.data?.recipes?.length);
   await page.evaluate(()=>recipeOpen('00000000-0000-4000-8000-0000000000c1'));await page.locator('.rc-trend').waitFor();
   assert.equal(await page.locator('.rc-trend svg.rc-trend-svg').count(),0,'no chart');
   assert.equal(await page.locator('.rc-thennow .rc-tn-box').count(),2,'then and now');
   await page.locator('.rc-trend').evaluate(el=>el.scrollIntoView({block:'center'}));await page.waitForTimeout(150);
   await shot(page,'cost-option-A-'+tag);
   if(tag==='en-light'||tag==='en-dark')await withCss(page,NO_THENNOW,()=>shot(page,'cost-option-B-'+tag));
   assert.deepEqual(errors,[]);await ctx.close();
  }

  // Order opens on Food when the app comes back after a while (a phone keeps the app in memory).
  {const {ctx,page,errors}=await open({lang:'en',scheme:'light',phone:true});
   await page.evaluate(()=>{state.orderKind='expense';render();hiddenAt=Date.now()-60000;backToFoodAfterAway();});
   assert.equal(await page.evaluate(()=>orderKind()),'food','back on Food after a minute away');
   await page.evaluate(()=>{state.orderKind='expense';render();hiddenAt=Date.now()-5000;backToFoodAfterAway();});
   assert.equal(await page.evaluate(()=>orderKind()),'expense','a quick trip away keeps Expenses');
   assert.deepEqual(errors,[]);await ctx.close();}

  // A computer keeps the Food / Expenses switch.
  {const {ctx,page,errors}=await open({lang:'en',scheme:'light',phone:false});
   assert.equal(await page.locator('.kind-switch').isVisible(),true,'computers keep the switch');
   await shot(page,'order-computer-en-light');
   await page.evaluate(()=>goView('assistant'));await page.locator('#ricoComposer').waitFor();await page.waitForTimeout(300);await shot(page,'rico-home-computer-en-light');
   assert.deepEqual(errors,[]);await ctx.close();}
  console.log(JSON.stringify({result:'PASS',checks:'phone app hides the Food / Expenses switch and keeps the hint, computers keep it, new Rico mark on Ask Rico, the picker and the pull-down, no box behind the supplier count, Shift workspace icon centred, Order back on Food after a minute away, WhatsApp button on History orders, recipe cost over time without a chart',photos:report.length,artifacts:out}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

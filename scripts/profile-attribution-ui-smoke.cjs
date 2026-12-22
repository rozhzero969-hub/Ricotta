/* Ricotta's real browser entry point. All accounts/actions/JPEGs below are local fixtures. */
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.UI_SITE_DIR?path.resolve(process.env.UI_SITE_DIR):path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return;}res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(data);});
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||process.env.EDGE_PATH||undefined});
 const origin='http://127.0.0.1:'+server.address().port;
 try{
 for(const [lang,width] of [['en',1280],['en',320],['ku',320],['ar',320]]){
  const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width===320,hasTouch:width===320,serviceWorkers:'block',reducedMotion:'reduce'});
  const people={rozha:{name:'Fixture Owner',photoV:0},yunis:{name:'یونس ناوی درێژ — Team fixture',photoV:2},ahmad:{name:'Ahmad Fixture Approver',photoV:0}};
  const photos={}, gets={}, sent=[];
  await ctx.addInitScript(lang=>{
   for(const k of ['toured','xtSeen','aiConsent2'])localStorage.setItem('ricottaOrders:'+k+':rozha','true');
   localStorage.setItem('ricottaOrders:apiSession',JSON.stringify({token:'fixture',account:'rozha',name:'Fixture Owner',expiresAt:'2099-01-01T00:00:00Z'}));
   localStorage.setItem('ricottaOrders:lang',JSON.stringify(lang));
   localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',String(Date.now()));
  },lang);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin===origin)return route.continue();
   const k=u.pathname.split('/functions/v1/api/')[1]; if(!k)return route.abort();
   let data={};
   const m=k.match(/^people\/(\w+)\/photo$/);
   if(k==='bootstrap')data={account:'rozha',name:'Fixture Owner',views:['order','receipts','transfers','history','assistant','manage','settings'],people,suppliers:[],items:[],history:[],devices:[],activity:[],draft:{cart:{},revision:0}};
   else if(k==='people/yunis/summary')data={role:'Fixture role',since:'2026-11-01',seconds:7260,tasks:[{kind:'Order',at:new Date().toISOString()}]};
   else if(k==='order-requests' && req.method()==='POST'){sent.push(req.postDataJSON());data={id:'fixture'};}
   else if(k==='order-links')data={id:'12121212-3456-4890-aabb-ffeeddccbbaa',lines:req.postDataJSON().lines,recipients:['yunis'],expiresAt:'2099-01-01T00:00:00Z'};
   else if(k==='order-links/12121212-3456-4890-aabb-ffeeddccbbaa')data={id:k.split('/')[1],from:'yunis',lines:[{itemId:'orange',qty:2}],expiresAt:'2099-01-01T00:00:00Z'};
   else if(k==='draft')data={cart:{},revision:0};
   else if(k==='auth/security')data={required:false};
   else if(k==='me/profile'&&req.method()==='PUT'){
    photos.rozha=req.postDataJSON().photo; people.rozha.photoV++; data=people.rozha;
   }else if(m){const a=m[1];gets[a]=(gets[a]||0)+1;data={photo:photos[a]??null,v:people[a].photoV};}
   else if(k==='rico-routines')data=[{id:'task-fixture',account:'yunis',text:'Check flour stock',kind:'reminder',time:'09:30',days:[1],enabled:true}];
   else if(k==='devices'||k==='activity'||k==='assistant/inbox')data=[];
   return route.fulfill({json:data});
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Page error ('+lang+' '+width+'px):',e.stack||e.message);});
  await page.goto(origin);await page.locator('#splash').waitFor({state:'detached'});await page.locator('#accountBtn').waitFor();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=28;c.height=28;const g=c.getContext('2d');g.fillStyle='#c24';g.fillRect(0,0,28,28);return c.toDataURL('image/png').split(',')[1]});
  photos.yunis=await page.evaluate(async png=>pfSquare(new File([Uint8Array.from(atob(png),s=>s.charCodeAt(0))],'photo.png',{type:'image/png'})),png);
  people.yunis.photoV=3;
  await page.locator('#accountBtn').click();
  await page.locator('#profileOpen').click();
  await page.locator('#pfFile').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('.pf-crop').waitFor();
  await page.locator('.pf-zoom input').fill('2');
  // The photo can be moved freely: dragging changes the picked part.
  const crop=page.locator('.pf-crop'), box=await crop.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+40,box.y+box.height/2+30,{steps:4});await page.mouse.up();
  await page.locator('#modalFormOk').click();
  await page.waitForFunction(()=>document.querySelector('#accountBtn img')?.naturalWidth===256);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#accountBtn img')?.naturalWidth===256);
  await page.waitForFunction(()=>personPhoto('yunis').startsWith('data:image/jpeg;'));
  page.setDefaultTimeout(5000);
  await page.locator('#accountBtn').click();
  // With a photo, tapping your own picture still opens the account menu straight away (Rozh, 2026-12-15).
  assert.equal(await page.locator('.pf-viewer').count(),0,'no big photo popup for your own picture');
  await page.locator('#teamOpen').click();
  await page.locator('.pf-directory input').fill('Team fixture');
  assert.equal(await page.locator('.pf-directory [data-person]:visible').count(),1);
  assert.equal(await page.locator('[data-person=rico]').count(),1,'Rico is on the team');
  // Tapping a teammate's photo opens their profile, never the big photo (Rozh, 2026-12-15).
  await page.locator('[data-person=yunis] .team-av').click();
  assert.equal(await page.locator('.pf-viewer').count(),0,'no big photo popup from Team');
  assert.equal(await page.locator('.pf-member [data-message]').count(),1,'Message button on the profile');
  await page.locator('.pf-time strong').waitFor();
  assert.equal(await page.locator('.pf-time strong').textContent(),await page.evaluate(()=>fmtDuration(7260)));
  assert.equal(await page.locator('.pf-task').count(),1);
  await page.evaluate(()=>{closeSelSheet();state.cart={orange:2};});
  // Sharing is a QR code (2026-12-22): what is sent opens the code's own page, and the code itself holds the order.
  await page.evaluate(()=>openQrSwap(document.createElement('button')));
  await page.locator('[data-qs-share]:not([disabled])').click();
  const message=decodeURIComponent(await page.locator('.qs-menu .ol-wa').getAttribute('href')).split('text=')[1].split('\n');
  assert.equal(message.length,2,'one short sentence and the link');
  assert.equal(message[0],await page.evaluate(()=>t('olShareText')));
  assert.match(message[1],/\/qr#[A-Za-z0-9_-]{25}$/);
  const short=message[1].split('#')[1].slice(0,22);
  assert.equal(await page.evaluate(code=>orderId(code),short),'12121212-3456-4890-aabb-ffeeddccbbaa');
  // A new ID (60 random bits, then zeros) is 10 characters and comes back whole.
  assert.deepEqual(await page.evaluate(()=>{const id='0f3c9a71-bd24-e580-0000-000000000000',code=orderCode(id);return [code.length,orderId(code)===id];}),[10,true]);
  // The picture people send reads back as the same order.
  const picture=await page.evaluate(async()=>qsReadPhoto(await qsPicture('0f3c9a71-bd24-e580-0000-000000000000',t('olShareText'),'3')));
  assert.equal(await page.evaluate(u=>orderId(new URL(u).searchParams.get('order')),picture),'0f3c9a71-bd24-e580-0000-000000000000');
  assert.equal(await page.locator('[data-direct]').count(),1);
  await page.locator('[data-direct=yunis]').click();
  await page.locator('[data-direct][data-sent]').waitFor();
  assert.deepEqual(sent,[{to:'yunis',lines:[{itemId:'orange',qty:2}]}]);
  // The code on the screen reads back while it moves, as another phone's photo of it would.
  await page.locator('.qs-spot').click({force:true,position:{x:4,y:4}}).catch(()=>{});
  await page.waitForTimeout(2500);
  const shot=(await page.screenshot({scale:'css'})).toString('base64');
  const read=await page.evaluate(async png=>qsReadPhoto(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})),shot);
  assert.equal(new URL(read).searchParams.get('order'),short);
  await page.evaluate(()=>{state.cart={};state.items=[{id:'orange',name:'Orange',unit:'kg',available:true}];});
  await page.locator('[data-qs-tab=scan]').click();
  await page.locator('.qs-full input[type=file]').setInputFiles({name:'code.png',mimeType:'image/png',buffer:Buffer.from(shot,'base64')});
  await page.waitForFunction(()=>state.cart.orange===2);
  // Keep a real Undo toast visible long enough to check the report while it is active.
  await page.evaluate(()=>toast(document.querySelector('#toast span')?.textContent || 'Basket added','ok',{
    undo:()=>{document.body.dataset.reportUndo='yes';},ms:20000
  }));
  await page.locator('#toast.show .toast-undo').waitFor();
  await page.evaluate(()=>{
    state.cart={};state.items=[];
    state.history=[{by:'yunis',date:new Date().toISOString(),entries:[]}];
    openReportSheet();
  });
  await page.locator('.rp-chart input').press('Home');
  assert.equal(await page.locator('.rp-readout').textContent(),await page.locator('.rp-cols li').first().getAttribute('title'));
  assert.ok(await page.locator('#reportFull').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await page.locator('#toast.show .toast-undo').count(),1,'Undo is still active while the report is open');
  assert.ok(await page.evaluate(()=>document.querySelector('#toast').getBoundingClientRect().top >=
    document.querySelector('.report-full-top').getBoundingClientRect().bottom),'Undo toast stays below the report controls');
  await page.locator('[data-report-close]').click({timeout:5000});
  await page.locator('#reportFull').waitFor({state:'detached'});
  await page.locator('#toast.show .toast-undo').click();
  assert.equal(await page.locator('body').getAttribute('data-report-undo'),'yes','Closing the report keeps Undo usable');
  {
   const geometry=await page.evaluate(()=>{
    const stamp='2026-12-11T12:00:00Z',base={id:'r',by:'yunis',status:'cancelled',source:'app',lines:[],warnings:[],log:[{at:stamp,who:'rozha',text:'Sent to Rico'},{at:'2026-12-11T12:02:00Z',who:'ahmad',text:'Approved'}],photos:[],createdAt:stamp,sentAt:stamp,approvedBy:'ahmad',approvedAt:stamp,zone:'Storage',currency:'IQD'};
    const receipt={...base,invoice:'42',supplier:'Fixture supplier',total:1200};
    const transfer={...base,id:'t',from:'Main storage',to:'Kitchen'};
    rr.data={receipts:[receipt]};rr.id='r';tf.data={transfers:[transfer]};tf.id='t';
    const host=document.querySelector('#app');
    const order={id:'o',date:stamp,by:'yunis',entries:[]};
    rrAct.list=[{at:stamp,kind:'command',status:'stop',by:'ahmad'},{at:stamp,kind:'launch',text:'Automation started',by:'rico'}];
    const cards=orderHistoryCard(order)+rrHistCard(receipt)+renderRicoActivity();
    const probe=document.createElement('div');probe.innerHTML=cards;
    // Lists show nobody's name or photo (Rozh, 2026-12-17); the open receipt and transfer show plain names.
    if(probe.querySelector('.who-badge,.who-plain'))throw new Error('A name or photo is still shown in a History or Rico activity list');
    host.innerHTML='<main class="rr-page" id="actors-test"><section id="actor-receipt">'+renderReceiptView()+'</section><section id="actor-transfer">'+renderTransferView()+'</section></main>';
    return {photos:host.querySelectorAll('.who-badge').length,names:[...host.querySelectorAll('.who-plain')].map(n=>n.dataset.personName)};
   });
   assert.equal(geometry.photos,0,JSON.stringify(geometry));
   assert.ok(geometry.names.length>0&&geometry.names.every(id=>people[id]),JSON.stringify(geometry));
   if(process.env.PROFILE_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.PROFILE_SCREENSHOT_DIR,'profiles-'+lang+'.png'),fullPage:true});
  }
  if(width!==320){
   await page.evaluate(()=>openRicoScheduled());
   await page.locator('.mem-routine').first().waitFor();
   assert.equal(await page.locator('.mem-routine :is(.who-badge,.who-plain)').count(),0,'Scheduled tasks list shows no names');
  }
  await page.evaluate(()=>{
    closeSelSheet();
    state.orderTab='all';state.orderKind='food';
    state.suppliers=['A','B','C'].map(id=>({id,name:'Supplier '+id}));
    state.units=[{id:'kg',en:'kg'}];
    state.items=state.suppliers.map(({id})=>({id,name:'Item '+id,supplierId:id,unit:'kg',available:true}));
    state.items[0].stockItem='A';
    state.items[0].stock={at:new Date().toISOString(),count:{qty:1,unit:'kg'}};
    const order=(id,qty)=>({date:new Date().toISOString(),entries:[{supplierId:id,items:[{itemId:id,qty,unit:'kg'}]}]});
    state.history=[order('A',5),order('A',5),order('B',3),order('B',3),order('B',3)];
    state.cart={B:8};
    loadWeekdayOrder();
  });
  const sheet=page.locator('.usual-sheet:not(.out)');
  assert.deepEqual(await sheet.locator('input').evaluateAll(els=>els.map(el=>el.value)),['4','8']);
  await sheet.locator('input').first().fill('2.5');
  await sheet.locator('[data-update]').click();
  assert.deepEqual(await page.evaluate(()=>state.cart),{A:2.5,B:8});
  await page.evaluate(()=>{state.orderTab='C';loadWeekdayOrder();});
  assert.equal(await sheet.locator('input').count(),0);
  await sheet.locator('[data-dismiss]').click();
  await page.evaluate(()=>{state.orderTab='A';loadWeekdayOrder();});
  assert.equal(await sheet.locator('input').count(),1);
  await sheet.locator('[data-update]').click();
  assert.deepEqual(await page.evaluate(()=>state.cart),{A:4,B:8});
  assert.deepEqual(await page.evaluate(()=>{state.items[0].supplierId='C';return weekdayOrder(erbilNow().weekday,'C');}),[]);
  assert.equal(await page.evaluate(()=>usualAmount('A')),0);
  assert.deepEqual(await page.evaluate(()=>[[4,5],[4,4,5,5],[4,4,5]].map(repeatedAmount)),[0,0,4]);
  const deletedGets=gets.yunis;
  photos.yunis=null;people.yunis.photoV++;
  await page.evaluate(p=>peopleApply(p),people);
  await page.waitForFunction(v=>lget('photo:yunis')?.v===v&&lget('photo:yunis').data===null,people.yunis.photoV);
  await page.evaluate(p=>{peopleApply(p);peopleApply(p)},people);
  assert.equal(await page.evaluate(()=>personPhoto('yunis')),'');assert.equal(gets.yunis,deletedGets+1);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 console.log('Profiles, order sharing, Usual, reports and actor alignment passed on desktop and 320px English, Sorani and Arabic.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

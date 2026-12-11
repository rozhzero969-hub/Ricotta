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
  const photos={}, gets={};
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
   else if(k==='draft')data={cart:{},revision:0};
   else if(k==='auth/security')data={required:false};
   else if(k==='me/profile'&&req.method()==='PUT'){
    photos.rozha=req.postDataJSON().photo; people.rozha.photoV++; data=people.rozha;
   }else if(m){const a=m[1];gets[a]=(gets[a]||0)+1;data={photo:photos[a]??null,v:people[a].photoV};}
   else if(k==='rico-routines')data=[{id:'task-fixture',account:'yunis',text:'Check flour stock',kind:'reminder',time:'09:30',days:[1],enabled:true}];
   else if(k==='devices'||k==='activity'||k==='assistant/inbox')data=[];
   return route.fulfill({json:data});
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await page.locator('#splash').waitFor({state:'detached'});await page.locator('#accountBtn').waitFor();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=28;c.height=28;const g=c.getContext('2d');g.fillStyle='#c24';g.fillRect(0,0,28,28);return c.toDataURL('image/png').split(',')[1]});
  photos.yunis=await page.evaluate(async png=>pfSquare(new File([Uint8Array.from(atob(png),s=>s.charCodeAt(0))],'photo.png',{type:'image/png'})),png);
  people.yunis.photoV=3;
  await page.locator('#accountBtn').click();
  await page.locator('#profileOpen').click();
  await page.locator('#pfFile').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.waitForFunction(()=>document.querySelector('#accountBtn img')?.naturalWidth===256);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#accountBtn img')?.naturalWidth===256);
  await page.waitForFunction(()=>personPhoto('yunis').startsWith('data:image/jpeg;'));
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
    const who=el=>el.querySelector('.who-badge s')?.dataset.pav;
    if(who(probe.querySelector('[data-order-id]'))!=='yunis'||who(probe.querySelector('.rr-hist'))!=='yunis'||
      [...probe.querySelectorAll('.rr-ev')].map(who).join(',')!=='ahmad,')throw new Error('Wrong actor in History or Rico activity');
    host.innerHTML='<main class="rr-page" id="actors-test"><section id="actor-receipt">'+renderReceiptView()+'</section><section id="actor-transfer">'+renderTransferView()+'</section></main>';
    return [...host.querySelectorAll('.who-badge')].map(chip=>{
     const icon=chip.querySelector('s'),name=chip.querySelector('.who-name'),i=icon.getBoundingClientRect(),n=name.getBoundingClientRect(),card=chip.closest('.rr-card').getBoundingClientRect();
     return {id:icon.dataset.pav,name:name.textContent,photo:!!icon.querySelector('img'),w:i.width,h:i.height,delta:Math.abs((i.top+i.bottom-n.top-n.bottom)/2),overlap:Math.min(i.right,n.right)-Math.max(i.left,n.left),fits:i.left>=card.left-1&&i.right<=card.right+1&&n.right<=card.right+1&&n.left>=card.left-1};
    });
   });
   assert.equal(geometry.length,10,JSON.stringify(geometry));
   for(const g of geometry){assert.ok(g.fits&&g.delta<1.5&&g.overlap<=0&&g.w===g.h,JSON.stringify({lang,...g}));assert.equal(g.name,people[g.id].name);assert.equal(g.photo,g.id!=='ahmad');}
   if(process.env.PROFILE_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.PROFILE_SCREENSHOT_DIR,'profiles-'+lang+'.png'),fullPage:true});
  }
  if(width!==320){
   await page.evaluate(()=>openRicoScheduled());
   const task=page.locator('.mem-routine .who-badge');
   await task.waitFor();assert.equal(await task.locator('s').getAttribute('data-pav'),'yunis');assert.equal(await task.locator('.who-name').textContent(),people.yunis.name);
  }
  const deletedGets=gets.yunis;
  photos.yunis=null;people.yunis.photoV++;
  await page.evaluate(p=>peopleApply(p),people);
  await page.waitForFunction(v=>lget('photo:yunis')?.v===v&&lget('photo:yunis').data===null,people.yunis.photoV);
  await page.evaluate(p=>{peopleApply(p);peopleApply(p)},people);
  assert.equal(await page.evaluate(()=>personPhoto('yunis')),'');assert.equal(gets.yunis,deletedGets+1);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 console.log('Profile upload/reload/removal and actor alignment passed on desktop and 320px English, Sorani and Arabic.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

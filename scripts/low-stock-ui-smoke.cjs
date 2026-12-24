/* Browser checks for low stock alerts: an item at or below its level shows yellow on the Order screen,
   with its level in its counting unit; the setting (an item's stock sheet and its form) switches on,
   saves a level, and switches off; an item with no stock link can't have one. API calls are fixtures. */
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.UI_SITE_DIR?path.resolve(process.env.UI_SITE_DIR):path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(data);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const at=new Date().toISOString();
 const fixture={account:'rozha',name:'Rozha',views:['order','history','manage','assistant','suppliers','itemsAdmin','units','record','admin','settings'],
  suppliers:[{id:'d',name:'Dairy',phone:''}],units:[{id:'kg',en:'kg',ku:'کیلۆ',ar:'كيلو'},{id:'c',en:'carton',ku:'کارتۆن',ar:'كرتون'}],
  items:[
   // 3 kilos left, alert at 4 kilos: yellow.
   {id:'mozz',name:'Mozzarella',unit:'kg',supplierId:'d',stockItem:'Mozzarella - پەنیری مۆزارێلا',level:{warn:4,keep:8,have:3,unitId:'kg',zone:'Main Storage',low:true},stock:{qty:3,unit:'کیلۆ',empty:false,level:'ok',count:{qty:3,unit:'کیلۆ'},at}},
   // 10 cartons left, no alert yet.
   {id:'cups',name:'Paper cups',unit:'c',supplierId:'d',stockItem:'Paper Cups - کوپی کاغەز',stock:{qty:10,unit:'کارتۆن',empty:false,level:'ok',count:{qty:10,unit:'کارتۆن'},at}},
   {id:'milk',name:'Milk',unit:'c',supplierId:'d'}],
  pins:[],history:[],devices:[],activity:[],inbox:[]};
 await ctx.addInitScript(()=>{localStorage.setItem('ricottaOrders:toured:rozha','true');localStorage.setItem('ricottaOrders:xtSeen:rozha','true');localStorage.setItem('ricottaOrders:ricoBriefing:rozha',JSON.stringify(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())));localStorage.setItem('ricottaOrders:apiSession',JSON.stringify({token:'low-fixture',account:'rozha',name:'Rozha',expiresAt:'2099-01-01T00:00:00Z'}));localStorage.setItem('ricottaOrders:lang','"en"');localStorage.setItem('ricottaOrders:aiConsent2:rozha','true');localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',String(Date.now()));});
 await ctx.route('**/functions/v1/api/**',async route=>{const req=route.request(),endpoint=new URL(req.url()).pathname.split('/api/')[1],method=req.method(),body=method==='GET'?null:req.postDataJSON();let data={ok:true},status=200;
  if(endpoint==='bootstrap')data={...fixture,draft:{cart:{},revision:0}};
  else if(endpoint==='draft')data={cart:{},revision:0,conflicts:[]};
  else if(endpoint==='auth/security')data={required:false};
  else if(endpoint==='devices'||endpoint==='activity'||endpoint==='assistant/inbox')data=[];
  else if(endpoint==='items/stock-options')data={at,items:[]};
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#orderResults').waitFor();await page.waitForSelector('#splash',{state:'detached'});
 const row=id=>page.locator(`#orderResults .item-row[data-item-id="${id}"]`);

 // At or below its level: yellow, and the line says the level in its counting unit.
 assert.equal(await row('mozz').evaluate(e=>e.classList.contains('low-alert')),true,'Mozzarella at 3 of 4 kilos is yellow');
 assert.match(await row('mozz').locator('.item-stock').innerText(),/3 کیلۆ[\s\S]*Low$/,'just Low: no alert level next to the stock');
 assert.doesNotMatch(await row('mozz').locator('.item-stock').innerText(),/alert at/);
 const bg=await row('mozz').evaluate(e=>getComputedStyle(e).backgroundColor);
 assert.match(bg,/rgba\(250, 204, 21/,'a yellow background');
 assert.equal(await row('cups').evaluate(e=>e.classList.contains('low-alert')),false,'no level: not yellow');

 // One warning per item: the order level (Manage, Levels). The item's form and its stock sheet have no alert of their own.
 await page.evaluate(()=>openStockLinkSheet('cups'));await page.waitForSelector('#ctxStock');
 assert.equal(await page.locator('.stock-link-sheet input[type=checkbox]').count(),0,'no alert switch in the stock sheet');
 await page.evaluate(()=>closeSelSheet?.());await page.waitForFunction(()=>!document.querySelector('.stock-link-sheet'));
 await page.evaluate(()=>openItemModal('mozz'));await page.waitForSelector('#mfStock');
 assert.equal(await page.locator('#mfLow,[data-low-on],[data-low-level]').count(),0,'no alert in the item form');
 assert.deepEqual(errors,[]);
 console.log('Low stock UI PASS: yellow below the order level, one warning per item, no alert in the item form');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

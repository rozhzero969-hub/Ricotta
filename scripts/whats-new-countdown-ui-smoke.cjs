/* The real screen with mock signed-in sessions; no real countdown is touched. */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'};
const server = http.createServer(async (req,res)=>{
  const file = path.resolve(root, '.'+(new URL(req.url,'http://localhost').pathname.replace(/^\/$/,'/index.html')));
  try {
    if(!file.startsWith(root+path.sep)) throw Error('outside the test site');
    const body = await fs.readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream'}).end(body);
  }catch{res.writeHead(404).end();}
});
const zero = Date.parse('2026-12-03T10:00:00.000Z');
let now = zero, row = null;
let version = 0, conflict = false;
const writes = [], errors = [];
const response = account=>({countdown:account === 'rozha' || Date.parse(row?.endsAt) > now ? row : null,
  serverNow:new Date(now).toISOString(),canManage:account === 'rozha'});
async function newSession(browser,account,viewport){
  const context = await browser.newContext({viewport,serviceWorkers:'block',colorScheme:account === 'rozha' ? 'light':'dark'});
  await context.addInitScript(account=>{
    const p='ricottaOrders:';
    localStorage.setItem(p+'lang','"en"');
    localStorage.setItem(p+'apiSession', JSON.stringify({token:'fixture-'+account,account,expiresAt:'2099-01-01T00:00:00Z'}));
    for(const key of ['toured','xtSeen','aiConsent2']) localStorage.setItem(p+key+':'+account,'true');
    localStorage.setItem(p+'pushBannerSnoozedAt',String(Date.now()));
    window.__ricottaStillForTests = true;
  },account);
  await context.route('**/functions/v1/api/**', async route=>{
    const req = route.request(), key = new URL(req.url()).pathname.split('/api/')[1];
    let data = {}, status = 200;
    if(key === 'bootstrap') data = {account,name:account==='rozha'?'Rozh':'Yunis',
      views:account === 'rozha' ? ['order','admin','assistant','settings'] : ['order','settings'],roles:[],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
    if(key === 'whats-new/countdown'){
      assert.equal(req.headers()['x-session-token'],'fixture-'+account);
      if(req.method() === 'PUT'){
        assert.equal(account,'rozha');
        const {action,endsAt,expectedVersion} = req.postDataJSON();
        writes.push(action);
        assert.equal(expectedVersion,row?.version ?? null);
        if(conflict){
          row = {...row,version:String(++version)};
          status = 409; conflict = false;
        } else if(action === 'remove') row = null;
        else {
          const durationMs = action === 'set' ? Date.parse(endsAt)-now : row.durationMs;
          row = {endsAt:new Date(now+durationMs).toISOString(),durationMs,version:String(++version)};
        }
      }
      data = response(account);
    }
    await route.fulfill({status,json:data});
  });
  const page = await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date(now)});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#mainContent').waitFor();
  await page.locator('#splash').waitFor({state:'detached'});
  return page;
}
async function news(page){
  await page.locator('#accountBtn').click();
  await page.locator('#newsBtn').click();
  await page.locator('#newsPage h1').waitFor();
  assert.equal(await page.locator('#app').getAttribute('data-screen'),'news');
  assert.equal(await page.locator('#app > .topbar').isVisible(),false,'standalone page hides the app nav');
  await page.getByRole('heading',{name:'Release notes'}).waitFor();
  assert.equal(await page.locator('#newsPage [data-news-set]').count(),0,'even the owner cannot edit here');
}
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
    const admin = await newSession(browser,'rozha',{width:1320,height:880});
    await news(admin);
    // Every update has Ask Rico (for someone who can open Rico).
    assert.equal(await admin.locator('[data-news-ask]').count(), await admin.locator('.news-entry').count(), 'every update has Ask Rico');
    await admin.locator('#newsBack').click();
    await admin.locator('#app[data-screen=order]').waitFor();
    await admin.locator('.bottomnav [data-view=admin]').click();
    await admin.locator('.adl-lists [data-admin-open=app]').click();
    await admin.locator('[data-admin-open=countdown]').click();
    // Simple start: a quick pick shows the end in plain words and turns on the button.
    await admin.locator('[data-news-days="3"]').click();
    assert.match(await admin.locator('[data-news-preview]').textContent(), /^Ends /);
    assert.equal(await admin.locator('[data-news-set]').isDisabled(), false);
    // No date box: an exact day and hour is told to Rico, whose card sets it.
    assert.equal(await admin.locator('input[type=datetime-local],[data-news-exact]').count(), 0, 'no manual date');
    assert.equal(await admin.locator('.news-admin-quick .chip').count(), 4, 'the quick picks stay');
    // The hidden end is Baghdad time, three hours ahead of the fixture's UTC clock.
    await admin.locator('#newsEnd').evaluate(el=>{ el.value = '2026-12-04T15:03'; });
    await admin.locator('[data-news-set]').click();
    await admin.locator('#newsAdminStatus').getByText('Countdown updated.').waitFor();
    assert.equal(row.endsAt,'2026-12-04T12:03:00.000Z');
    // While it runs, Admin shows the live board.
    await admin.locator('[data-news-live]').waitFor();
    assert.deepEqual((await admin.locator('[data-news-live] [data-news-unit]').allTextContents()).slice(0,2),['01','02']);
    const staff = await newSession(browser,'yunis',{width:390,height:844});
    assert.equal(await staff.locator('.bottomnav [data-view=admin]').count(),0);
    await news(staff);
    const hero = staff.locator('#newsCountdown');
    await hero.waitFor();
    const digits = staff.locator('#newsCountdown [data-news-unit]');
    const first = await digits.allTextContents();
    assert.deepEqual(first.slice(0,2),['01','02']);
    assert.ok(['02','03'].includes(first[2]),'shows the current countdown minute');
    await staff.clock.runFor(2000);
    assert.notDeepEqual(await digits.allTextContents(),first,'counts seconds without a fetch or redraw');
    assert.ok(await staff.locator('#newsPage').evaluate(el=>el.scrollWidth <= el.clientWidth));
    assert.equal(await staff.locator('[data-news-ask]').count(), 0, 'no Ask Rico without Rico');
    const beforeReset = row.endsAt;
    now += 60_000;
    await admin.locator('[data-news-reset]').click();
    await admin.locator('#newsAdminStatus').getByText('Countdown updated.').waitFor();
    assert.equal(Date.parse(row.endsAt)-Date.parse(beforeReset),60_000);
    conflict = true;
    await admin.locator('[data-news-reset]').click();
    await admin.getByText('The countdown changed on another device.',{exact:false}).waitFor();
    await admin.locator('[data-news-remove]').click();
    const confirm = admin.getByRole('alertdialog').getByRole('button',{name:'Stop countdown'});
    await confirm.click();
    await admin.locator('#newsAdminStatus').getByText('Countdown updated.').waitFor();
    assert.equal(row,null);
    // Rico's card: nothing changes until it is tapped; then it is set, and a second card stops it.
    const ricoSet = '2026-12-05T17:00:00.000Z';
    await admin.evaluate(async endsAt=>{ window.__card = {kind:'countdown', endsAt}; window.__html = ricoPeopleCard(window.__card, 0, label=>label); }, ricoSet);
    assert.match(await admin.evaluate(()=>window.__html), /Set countdown/);
    assert.equal(row,null,'a card alone sets nothing');
    assert.equal(await admin.evaluate(()=>ricoPeopleApply(window.__card)), true);
    assert.equal(row.endsAt, ricoSet);
    assert.equal(await admin.evaluate(()=>ricoPeopleApply({kind:'countdown', stop:true})), true);
    assert.equal(row,null);
    await staff.clock.fastForward(31_000);
    await hero.waitFor({state:'hidden'});
    assert.deepEqual(writes,['set','reset','reset','remove','set','remove']);
    assert.deepEqual(errors,[]);
    console.log('What’s New full-page layout, staff read-only live timer, and Admin create/reset/conflict/remove verified');
  } finally {
    if(browser) await browser.close();
    server.close();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});

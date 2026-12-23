/* Switching accounts without signing out, and profiles with a bio, a role and what the person can open. */
const assert = require('node:assert/strict'), path = require('node:path'), {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');
const SHOTS = process.env.SHOTS || '';
const engines = process.env.UI_WEBKIT ? {chromium, webkit} : {chromium};
if(!process.env.LAB_URL) require('node:child_process').execFileSync('sh', ['lab/build.sh'], {cwd:path.join(__dirname, '..')});
const lab = pathToFileURL(path.join(__dirname, '..', 'lab', 'dist', 'index.html')).href;
(async()=>{ await Promise.all(Object.entries(engines).map(async([name, engine])=>{
  const browser = await engine.launch(), errors = [];
  try{
    for(const [width, height, lang] of [[390, 844, 'en'], [1280, 860, 'ku']]){
      const ctx = await browser.newContext({viewport:{width, height}, hasTouch:width < 500, colorScheme:width < 500 ? 'dark' : 'light'}), page = await ctx.newPage();
      page.on('pageerror', e=>errors.push(e.message));
      const base = process.env.LAB_URL || lab, shot = n=>SHOTS && page.waitForTimeout(500).then(()=>page.screenshot({path:`${SHOTS}/ac-${name}-${width}-${n}.png`}));
      const ready = ()=>page.waitForFunction(()=>typeof state !== 'undefined' && state.account && document.getElementById('accountBtn') && !document.getElementById('splash'));
      await page.goto(base); await ready();
      await page.evaluate(l=>{ lset('lang', l); state.lang = l; state.settings.darkMode = 'auto'; syncAppearance?.(); render(); }, lang);
      const T = (k, ...a)=>page.evaluate(([k, a])=>{ const v = t(k); return typeof v === 'function' ? v(...a) : v; }, [k, a]);
      const menu = async()=>{ await page.evaluate(()=>{ dismissAllModals(); closeSelSheet(); }); await page.locator('#accountBtn').click(); await page.locator('.account-sheet .acct-group').waitFor(); };
      assert.equal(await page.evaluate(()=>state.account), 'rozha');
      // The profile: role, a few words, and what this person can open.
      await page.evaluate(()=>openProfile());
      const sheet = page.locator('.profile-sheet');
      assert.equal(await sheet.locator('.pf-rolechip').textContent(), await T('adRoleDefault_rozha'));
      assert.ok(await sheet.locator('.pf-chip').count() >= 13, 'Rozh can open everything');
      await sheet.locator('#pfBio').fill('Keeps the kitchen running.'); await sheet.locator('#pfBio').blur();
      await page.waitForFunction(()=>state.people.rozha.bio === 'Keeps the kitchen running.');
      await shot('profile');
      await page.evaluate(()=>{ closeSelSheet(); openTeamMember('yunis'); });
      await page.locator('.pf-member .pf-chip').first().waitFor();
      assert.equal(await page.locator('.pf-member .pf-chips').first().locator('.pf-chip').filter({hasText:await T('role_receipts')}).count(), 0, 'only what Yunis can open is listed');
      await shot('member');
      // Something in the order, to find again after switching there and back.
      await page.evaluate(()=>{ state.cart = {[state.items[0].id]:3}; persistCartDraft(); });
      await menu(); await shot('menu-one');
      assert.equal(await page.locator('.acct-line').count(), 0);
      await page.locator('#accountAdd').click();
      await page.locator('#acPin').fill('111111'); await page.locator('#modalFormOk').click();
      await page.waitForFunction(n=>document.getElementById('modalFormStatus')?.textContent === n, await T('acSame', await page.evaluate(()=>accountLabel('rozha'))));
      assert.equal(await page.evaluate(()=>apiSession().account), 'rozha', 'the account in use stays');
      await shot('add');
      const before = await page.evaluate(()=>lget('deviceId'));
      await page.locator('#acPin').fill('222222'); await page.locator('#modalFormOk').click();
      await page.waitForFunction(()=>window.state?.account === 'yunis' || (typeof state !== 'undefined' && state.account === 'yunis')); await ready();
      assert.notEqual(await page.evaluate(()=>lget('deviceId')), before, 'each account has its own device id');
      assert.deepEqual(await page.evaluate(()=>[keptAccounts().map(k=>k.session.account), Object.keys(state.cart).length]), [['rozha'], 0], "Rozh waits, and her order does not show for Yunis");
      // Back, with no PIN, through the loading screen.
      await menu(); await shot('menu-two');
      assert.equal(await page.locator('#logoutBtn').innerText(), await T('acSignOutAll'));
      let splash = false; await page.exposeFunction('sawSplash', ()=>{ splash = true; });
      await page.addInitScript(()=>document.addEventListener('DOMContentLoaded', ()=>{ if(document.getElementById('splash')) window.sawSplash?.(); }));
      await page.locator('[data-account-switch=rozha]').click();
      await page.waitForFunction(()=>typeof state !== 'undefined' && state.account === 'rozha'); await ready();
      assert.ok(splash, 'the loading screen plays');
      assert.equal(await page.evaluate(()=>lget('deviceId')), before);
      assert.equal(await page.evaluate(()=>state.cart[state.items[0].id]), 3, "Rozh's order is where it was left");
      // A waiting sign-in that ended asks for its PIN and leaves this account alone.
      await page.evaluate(()=>{ window._keptCall = keptCall; keptCall = async()=>({ok:false, status:401, data:null}); });
      await menu(); await page.locator('[data-account-switch=yunis]').click();
      await page.locator('#acPin').waitFor();
      assert.deepEqual(await page.evaluate(()=>[state.account, keptAccounts().length]), ['rozha', 0]);
      await page.evaluate(()=>{ keptCall = window._keptCall; });
      await page.locator('#acPin').fill('222222'); await page.locator('#modalFormOk').click();
      await page.waitForFunction(()=>typeof state !== 'undefined' && state.account === 'yunis'); await ready();
      // Sign Out leaves nobody open on the device.
      await page.evaluate(()=>doLogout()); await page.locator('.pin-boxes').waitFor();
      assert.deepEqual(await page.evaluate(()=>[apiSession(), lget('keptAccounts')]), [null, null]);
      await ctx.close();
    }
    assert.deepEqual(errors, []);
    console.log(name + ': accounts and profiles PASS');
  }finally{ await browser.close(); }
})); })().catch(e=>{ console.error(e); process.exit(1); });

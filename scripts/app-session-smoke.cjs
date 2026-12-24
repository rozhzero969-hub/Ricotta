/* Regression checks for account changes and order-save recovery. No network. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const commands = source.slice(source.indexOf('async function runCommand('), source.indexOf('async function refreshDevices('));
const queueCode = source.slice(source.indexOf('let finishingQueue ='), source.indexOf('/* ============ History ============'));
const logoutCode = source.slice(source.indexOf('function signOut('), source.indexOf('async function doLogout('));
const draftCode = source.slice(source.indexOf('function persistCartDraft('), source.indexOf('function restoreCartDraft('));
function fixture(overrides = {}) {
  const sandbox = {
    state: {account:'rozha', view:'queue', suppliers:[], history:[], cart:{i1:2}, queue:[{supplierId:'s1', sent:true, items:[{itemId:'i1', name:'Item', qty:2, unit:'box'}]}]},
    session: {token:'old', account:'rozha'}, ricoSuggestion:{at:1}, forcedRefreshOpen:false,
    writes:[], notices:[], chimes:0, logouts:0, reloads:0, renders:0, resetSharedDraft:()=>{}, scheduleDraftSync:()=>{},
    outboxJobId:()=> 'stable-id', t:key=>key, lset:()=>true, persistQueue:()=>sandbox.persists++, persists:0, console:{error:()=>{}},
    render:()=>sandbox.renders++, persistCartDraft:()=>{}, playOrdersSent:()=>sandbox.chimes++,
    toast:(message)=>sandbox.notices.push(message), goView:view=>{sandbox.state.view=view;},
    apiSession:()=>sandbox.session, apiSessionMatches:s=>s?.token===sandbox.session?.token,
    signOut:()=>{sandbox.logouts++;sandbox.session=null;}, hardReload:async()=>sandbox.reloads++,
    matchMedia:()=>({matches:true}), reducedMotion:()=>true, setTimeout:callback=>{callback();return 0;},
    api:async()=>({ok:true}), showForcedRefresh:async()=>true,
    sendOrQueue:async(_path,_method,record)=>{sandbox.writes.push(record);return 'saved';},
    ...overrides,
  };
  vm.createContext(sandbox);
  vm.runInContext(commands + queueCode, sandbox);
  return sandbox;
}
const json = value=>JSON.parse(JSON.stringify(value));
(async()=>{
  const recovery = fixture();
  let attempt = 0;
  recovery.sendOrQueue = async(_path,_method,record)=>{recovery.writes.push(record);return ++attempt===1?'failed':'saved';};
  const originalQueue = recovery.state.queue;
  await vm.runInContext('maybeFinishQueue()', recovery);
  assert.deepEqual(json(recovery.state.cart),{i1:2},'failed saves preserve the draft');
  assert.equal(recovery.state.queue,originalQueue,'failed saves preserve the sent queue');
  assert.equal(recovery.state.queue.saveState,'failed');
  assert.equal(recovery.state.history.length,0,'failed saves do not claim History was saved');
  await vm.runInContext('maybeFinishQueue()', recovery);
  assert.equal(recovery.writes[0],recovery.writes[1],'retry saves the same record and id');
  assert.equal(recovery.chimes,1,'retry never repeats the sent chime');
  assert.equal(recovery.state.history.length,1);
  assert.equal(recovery.state.queue,null);
  assert.deepEqual(json(recovery.state.cart),{});

  const noSound = fixture({playOrdersSent:()=>{throw Error('audio unavailable');}});
  await vm.runInContext('maybeFinishQueue()', noSound);
  assert.equal(noSound.writes.length,1);
  assert.equal(noSound.state.queue,null);
  assert.ok(noSound.persists>0,'the queue state is kept on the phone while saving');

  // An unexpected error while saving shows Retry instead of leaving the order stuck on "saving".
  const broken = fixture({sendOrQueue:async()=>{ throw new Error('boom'); }});
  const brokenQueue = broken.state.queue;
  await vm.runInContext('maybeFinishQueue()', broken);
  assert.equal(broken.state.queue,brokenQueue);
  assert.equal(brokenQueue.saveState,'failed','a broken save offers Retry');
  assert.equal(vm.runInContext('finishingQueue', broken),null,'a broken save never blocks the next try');
  broken.sendOrQueue = async(_path,_method,record)=>{broken.writes.push(record);return 'saved';};
  await vm.runInContext('maybeFinishQueue()', broken);
  assert.equal(broken.writes.length,1,'Retry saves the order');
  assert.equal(broken.state.queue,null);

  let finishSave;
  const staleSave = fixture({sendOrQueue:()=>new Promise(resolve=>{finishSave=resolve;})});
  const saving = vm.runInContext('maybeFinishQueue()',staleSave);
  const nextQueue = [{sent:false,items:[]}];
  staleSave.session={token:'new',account:'yunis'};
  staleSave.state.queue=nextQueue; staleSave.state.cart={i2:3};
  finishSave('saved'); await saving;
  assert.equal(staleSave.state.queue,nextQueue,'old save completion cannot erase a newer queue');
  assert.deepEqual(json(staleSave.state.cart),{i2:3});
  assert.equal(staleSave.state.history.length,0);

  let finishAck;
  const logout = fixture({api:()=>new Promise(resolve=>{finishAck=resolve;})});
  const loggingOut = vm.runInContext("runCommand({id:'command',type:'logout'})",logout);
  logout.session={token:'new',account:'yunis'}; finishAck({ok:false,stale:true}); await loggingOut;
  assert.equal(logout.logouts,0,'old logout acknowledgement cannot end a new session');

  let finishPrompt;
  const refresh = fixture({showForcedRefresh:()=>new Promise(resolve=>{finishPrompt=resolve;})});
  const refreshing = vm.runInContext("runCommand({id:'command',type:'refresh'})",refresh);
  refresh.session=null; finishPrompt(undefined); await refreshing;
  assert.equal(refresh.reloads,0,'a dismissed refresh after logout cannot reload');

  const crossTab = fixture();
  Object.assign(crossTab, {
    LS_PREFIX:'ricottaOrders:', tabsFor:()=>['order','history','manage'],
    rowPress:null, toastTimer:null, reminderDraft:{time:'09:00'},
    viewMemory:new Map(), tabMemory:new Map(), diagnosticState:{}, drafts:{}, listeners:{}, modalResets:0, streamResets:0, liveStops:0, sessionClears:0,
    document:{getElementById:()=>null}, clearTimeout:()=>{},
    recipeReset:()=>{}, minibarReset:()=>{}, rrReset:()=>crossTab.workResets.push('receipts'), tfReset:()=>crossTab.workResets.push('transfers'), workResets:[], stk:{data:{items:['old stock']}, failed:true}, stockReset:()=>{crossTab.stk.data=null;crossTab.stk.failed=false;}, ricoReset:()=>crossTab.streamResets++, liveStop:()=>crossTab.liveStops++, resetAdmin:()=>{},
    saveDraftUnits:()=>{}, stopStepHold:()=>{}, dismissAllModals:()=>crossTab.modalResets++,
    closeSelSheet:()=>{}, closeContextMenu:()=>{}, closeLangMenu:()=>{},
    window:{addEventListener:(name,handler)=>{crossTab.listeners[name]=handler;}},
    lset:(key,value)=>{crossTab.drafts[key]=json(value);return true;}, lget:key=>key==='accountSwitch'?crossTab.switched:null, location:{reload:()=>crossTab.reloads++},
    clearApiSession:()=>{crossTab.sessionClears++;crossTab.session=null;},
  });
  crossTab.state.items=[{id:'private'}]; crossTab.state.history=[{id:'private-order'}];
  vm.runInContext(draftCode + logoutCode, crossTab);
  const originalSession = crossTab.session;
  crossTab.listeners.storage({key:'ricottaOrders:lang',oldValue:'en',newValue:'ar'});
  assert.equal(crossTab.state.account,'rozha','unrelated storage keys leave the account mounted');
  crossTab.listeners.storage({key:'ricottaOrders:apiSession',oldValue:JSON.stringify(originalSession),newValue:JSON.stringify({...originalSession,name:'Updated name'})});
  assert.equal(crossTab.state.account,'rozha','same-token metadata changes leave the account mounted');
  const nextSession = {token:'new',account:'yunis'};
  crossTab.session=nextSession;
  // Switched in another tab: this one starts again as that account instead of asking for a PIN.
  crossTab.switched='new';
  crossTab.listeners.storage({key:'ricottaOrders:apiSession',oldValue:JSON.stringify(originalSession),newValue:JSON.stringify(nextSession)});
  assert.equal(crossTab.reloads,1,'a tab follows a switched account'); assert.equal(crossTab.state.account,'rozha');
  crossTab.switched=null;
  crossTab.listeners.storage({key:'ricottaOrders:apiSession',oldValue:JSON.stringify(originalSession),newValue:JSON.stringify(nextSession)});
  assert.equal(crossTab.session,nextSession,'the other tab’s new session remains stored');
  assert.equal(crossTab.sessionClears,0,'a local cross-tab reset never removes the shared token');
  assert.equal(crossTab.apiSessionMatches(originalSession),false,'old requests remain stale after a cross-tab account change');
  assert.deepEqual(crossTab.drafts['pendingCart:rozha'],{i1:2},'the departing account’s draft is preserved under its own key');
  assert.equal(crossTab.state.account,null);
  assert.deepEqual(json(crossTab.state.items),[]);
  assert.deepEqual(json(crossTab.state.history),[]);
  assert.deepEqual(json(crossTab.state.cart),{});
  assert.equal(crossTab.state.queue,null);
  assert.equal(crossTab.state.pinError,'session');
  assert.equal(crossTab.modalResets,1); assert.equal(crossTab.streamResets,1); assert.equal(crossTab.liveStops,1,'signing out ends the live-changes wait');
  // Receipts, Transfers and Stock keep nothing of the account that left (its drafts stay on the device under its own name).
  assert.deepEqual(crossTab.workResets,['receipts','transfers'],'Receipts and Transfers start empty for the next person');
  assert.equal(crossTab.stk.data,null,'Stock starts empty for the next person'); assert.equal(crossTab.stk.failed,false);
  crossTab.state.account='yunis'; crossTab.state.cart={i2:3}; crossTab.session=null;
  crossTab.listeners.storage({key:'ricottaOrders:apiSession',oldValue:JSON.stringify(nextSession),newValue:null});
  assert.equal(crossTab.state.account,null,'logout in another tab clears this workspace');
  assert.deepEqual(crossTab.drafts['pendingCart:yunis'],{i2:3});

  // WhatsApp links: Iraqi numbers in every usual form, and numbers that are already international.
  // A computer uses the wa.me web link; a phone opens the WhatsApp app directly (no "Continue to chat" page).
  const wa = vm.createContext({isIOS:()=>false, navigator:{userAgent:'Macintosh'}});
  vm.runInContext(source.slice(source.indexOf('function waNumber('), source.indexOf('const ICON_CHAT')), wa);
  for(const [phone, number] of [['0750 123 4567','9647501234567'],['750 123 4567','9647501234567'],['+964 750 123 4567','9647501234567'],['00964 750 123 4567','9647501234567'],['+90 555 123 4567','905551234567'],['٠٧٥٠ ١٢٣ ٤٥٦٧','9647501234567'],['۰۷۵۰۱۲۳۴۵۶۷','9647501234567']]){
    assert.equal(vm.runInContext(`waLink(${JSON.stringify(phone)}, 'Hi')`, wa), `https://wa.me/${number}?text=Hi`, phone);
  }
  wa.isIOS = ()=>true;
  assert.equal(vm.runInContext(`waLink('0750 123 4567', 'Hi there')`, wa), 'whatsapp://send?phone=9647501234567&text=Hi%20there', 'an iPhone opens WhatsApp directly');
  wa.isIOS = ()=>false; wa.navigator = {userAgent:'Mozilla/5.0 (Linux; Android 15)'};
  assert.equal(vm.runInContext(`waLink('0750 123 4567', 'Hi')`, wa), 'whatsapp://send?phone=9647501234567&text=Hi', 'an Android phone opens WhatsApp directly');

  // Tapping a notification opens the screen it is about.
  const pushSource = fs.readFileSync(path.join(__dirname, '..', 'push.js'), 'utf8');
  const intentCode = pushSource.slice(pushSource.indexOf('function handlePushIntent('), pushSource.indexOf("if('serviceWorker' in navigator)"));
  const tapped = (kind, view, account = 'yunis')=>{
    const opened = [];
    const c = vm.createContext({state:{account, view:'order', suppliers:[]}, goView:v=>opened.push(v),
      refreshData:()=>{}, ricoRefreshInbox:()=>{}, canOpen:()=>true, render:()=>{}, openAdminPage:p=>opened.push('admin:'+p)});
    vm.runInContext(intentCode, c);
    vm.runInContext(`handlePushIntent(${JSON.stringify(kind)}, '', ${JSON.stringify(view)})`, c);
    return opened;
  };
  assert.deepEqual(tapped('assistant','history'),['history'],"Rico's end-of-month message opens History");
  assert.deepEqual(tapped('assistant',''),['assistant']);
  assert.deepEqual(tapped('note',''),[],'a kitchen note sent before notes were removed opens nothing');
  assert.deepEqual(tapped('update',''),[],'an update message from before it was removed opens nothing');
  assert.deepEqual(tapped('security','admin','rozha'),['admin','admin:security'],'a new-device alert opens Admin, Security');
  assert.deepEqual(tapped('assistant','history',null),[],'nothing else opens while signed out');
  // Check prices (Recipes, Items): signing out while a check is on its way, then the same account signing in
  // again, leaves no stuck spinner and no answer from the old session.
  {
    const recipeSource = fs.readFileSync(path.join(__dirname, '..', 'recipes.js'), 'utf8');
    const pending = [], timers = new Map(), toasts = [];
    let timerId = 0;
    const c = {
      state:{account:'ahmad', view:'recipeItems', settings:{}}, console, structuredClone, JSON, Object, Date, Math, Number, String, Set, WeakMap, Promise,
      window:{addEventListener(){}}, document:{addEventListener(){}, getElementById:()=>null, querySelectorAll:()=>[], querySelector:()=>null},
      t:key=>key, toast:(m, kind)=>toasts.push([m, kind]), render(){}, timeAgo:()=>'now', OUTBOX_KINDS:{}, offlineBlocked:()=>false, apiCached:(...a)=>c.api(...a), offlineRead(){}, queuedChanges:()=>[], queuedChange:()=>null, appOffline:()=>false, paintOfflineNote(){},
      setTimeout:(fn)=>{ const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout:id=>timers.delete(id),
      api:(apiPath, opts = {})=>new Promise(resolve=>pending.push({path:apiPath, method:opts.method || 'GET', resolve})),
    };
    c.globalThis = c;
    vm.createContext(c);
    vm.runInContext(recipeSource, c);
    const check = vm.runInContext('recipePricesCheck()', c);
    assert.equal(vm.runInContext('recipeBook.pricesBusy', c), true, 'the check is on its way');
    const oldCheck = pending.shift();
    // Sign out (signOut calls recipeReset), then the same account signs in again.
    vm.runInContext("recipeReset(); state.account = null; state.account = 'ahmad';", c);
    assert.equal(vm.runInContext('recipeBook.pricesBusy', c), false, 'signing out resets the busy state');
    assert.equal(vm.runInContext('recipeBook.prices', c), null, 'and the prices');
    assert.equal(timers.size, 0, 'and the poll timer');
    oldCheck.resolve({ok:true, data:{prices:{state:'asked', askedAt:'old'}}});
    await check;
    assert.equal(vm.runInContext('recipeBook.prices', c), null, 'the old session\'s answer is ignored even for the same account');
    assert.equal(vm.runInContext('recipeBook.pricesBusy', c), false);
    assert.equal(timers.size, 0, 'and it starts no polling');
    assert.deepEqual(toasts, [], 'and says nothing');
    // The new session can check again, and its answer is used.
    const again = vm.runInContext('recipePricesCheck()', c);
    assert.equal(pending.length, 1, 'Check prices works again at once');
    pending.shift().resolve({ok:true, data:{prices:{at:'now', state:null}}});
    await again;
    assert.equal(vm.runInContext('recipeBook.prices.at', c), 'now');
    assert.equal(vm.runInContext('recipeBook.pricesBusy', c), false);
    // A poll that was waiting when the session ended does nothing afterwards.
    pending.length = 0;   // the fresh prices also load the recipes again
    vm.runInContext("recipeBook.prices = {state:'reading'}; recipePricesFollow();", c);
    const [pollFn] = [...timers.values()];
    vm.runInContext('recipeReset()', c);
    await pollFn();
    assert.equal(pending.length, 0, 'an old poll asks nothing');
  }
  console.log(JSON.stringify({result:'PASS',checks:'check prices across sign-out and sign-in, recoverable failed order save, stable retry, a failing chime or save never sticks, stale completion and commands, cross-tab reset preserving session and account draft, WhatsApp numbers, notification taps'}));
})().catch(error=>{console.error(error);process.exitCode=1;});

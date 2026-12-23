/* Ricotta Orders -- local storage + the API client.
   Every shared read/write goes through the `api` Edge Function with this
   device's session token; the browser has no direct database access.
   Depends on SUPABASE_URL (config.js). onSessionExpired / setApiHealth are
   defined in app.js and only called at runtime. */

/* ============ Local storage (this device only) ============ */
const LS_PREFIX = 'ricottaOrders:';
function lget(key){
  try{ const v = localStorage.getItem(LS_PREFIX+key); return v ? JSON.parse(v) : null; }
  catch(e){ return null; }
}
function lset(key, value){
  try{
    if(value === null || value === undefined) localStorage.removeItem(LS_PREFIX+key);
    else localStorage.setItem(LS_PREFIX+key, JSON.stringify(value));
    return true;
  }catch(e){ return false; /* private mode / storage full -- the app still works for this visit */ }
}

/* ============ API client ============ */
const API_URL = `${SUPABASE_URL}/functions/v1/api`;
const API_TIMEOUT_MS = 12000;
/* The server runs next to the database (Ireland), so its several database steps per request are quicker. */
const apiUrl = path=>`${API_URL}/${path}${path.includes('?') ? '&' : '?'}forceFunctionRegion=eu-west-1`;

function apiSession(){
  const s = lget('apiSession');
  if(s && s.token && s.expiresAt && Date.parse(s.expiresAt) > Date.now()) return s;
  return null;
}
function clearApiSession(){ lset('apiSession', null); }

/* More than one account can stay signed in on a device (Rozh, 2026-12-24). The one in use is `apiSession`
   with `deviceId`; the others wait here, each with its own sign-in and its own device id, because the
   server ties a device to one account. */
function keptAccounts(){
  const kept = lget('keptAccounts'), now = apiSession()?.account;
  return (Array.isArray(kept) ? kept : []).filter(k=>k?.session?.token && k.deviceId && ['rozha','yunis','ahmad'].includes(k.session.account)
    && k.session.account !== now && Date.parse(k.session.expiresAt) > Date.now());
}
function keepAccounts(list){ return lset('keptAccounts', list.length ? list : null); }
/* A request as a waiting account. Only its own sign-in is sent, and the account in use is not touched. */
async function keptCall(kept, path, method = 'GET', body){
  try{
    const res = await fetch(apiUrl(path), {method, signal:AbortSignal.timeout(API_TIMEOUT_MS), body:body === undefined ? undefined : JSON.stringify(body),
      headers:{'Content-Type':'application/json', 'x-device-id':kept.deviceId, 'x-device-label':deviceLabel(), ...appVersionHeader(), 'x-session-token':kept.session.token}});
    return {ok:res.ok, status:res.status, data:await res.json().catch(()=>null)};
  }catch(_){ return {ok:false, status:0, data:null}; }
}
/* A request may finish after a log out or another sign-in. Never let that
   reply update the next account's screen or clear its session. Compare the
   stored token so an ordinary expiry still follows the 401 handling below. */
function apiSessionMatches(session){
  return (session?.token || null) === (lget('apiSession')?.token || null);
}
/* Another tab can change the shared session before this tab receives its
   storage event. Its old screen must not send an action as the new account. */
function apiAccountMatchesUi(session){
  return typeof state === 'undefined' || !state?.account || !session || session.account === state.account;
}
function apiPathIsPublic(path){ return path === 'login' || path === 'auth/security' || path === 'health'; }
function staleApiReply(){ return {ok:false, status:0, data:null, stale:true}; }
/* The session stored on this device has run out. That is this account's own session ending, not a
   reply meant for another account: sign in again, exactly as when the server answers 401. */
function apiSessionExpired(path){
  const stored = lget('apiSession');
  if(apiPathIsPublic(path) || !stored?.token || apiSession()) return false;
  clearApiSession(); onSessionExpired();
  return true;
}

/* What this device is, for Admin's device list: "iPhone 16/17 Pro Max|App",
   "Windows PC|Chrome"... iPhones don't reveal their exact model to web
   pages, so the model family comes from the screen size. Android phones
   report their model (e.g. SM-S918B) through client hints. Sent with every
   request as x-device-label (plain ASCII). */
const IPHONE_SCREENS = {
  '320x568':'iPhone SE (1st gen)', '375x667':'iPhone SE / 8', '414x736':'iPhone 8 Plus',
  '375x812':'iPhone X / 11 Pro / mini', '414x896@2':'iPhone XR / 11', '414x896@3':'iPhone 11 Pro Max',
  '390x844':'iPhone 12 / 13 / 14', '428x926':'iPhone 13 Pro Max / 14 Plus', '393x852':'iPhone 14 Pro / 15 / 16',
  '430x932':'iPhone 15 Pro Max / 16 Plus', '402x874':'iPhone 16 Pro / 17', '440x956':'iPhone 16/17 Pro Max', '420x912':'iPhone Air',
};
let deviceLabelCache = '';
function deviceLabel(){
  if(deviceLabelCache) return deviceLabelCache;
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 1;
  const w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height), dpr = Math.round(window.devicePixelRatio || 1);
  let kind;
  if(/iPhone/.test(ua)) kind = IPHONE_SCREENS[`${w}x${h}@${dpr}`] || IPHONE_SCREENS[`${w}x${h}`] || 'iPhone';
  else if(/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) kind = 'iPad';
  else if(/Android/.test(ua)){
    const m = ua.match(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|\))/i);
    const model = m && m[1] && m[1] !== 'K' ? m[1].trim() : (lget('deviceModel') || '');
    kind = model ? `Android ${model}` : (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet');
  }
  else if(/CrOS/.test(ua)) kind = 'Chromebook';
  else if(/Windows/.test(ua)) kind = 'Windows PC';
  else if(/Macintosh/.test(ua)) kind = 'Mac';
  else if(/Linux/.test(ua)) kind = 'Linux PC';
  else kind = 'Device';
  const app = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true || window.RICOTTA_NATIVE_SHELL === true;
  // "kind|how", e.g. "Windows PC|Website" (the app shows the two parts separately).
  deviceLabelCache = `${kind}|${app ? 'App' : 'Website'}`.replace(/[^\x20-\x7E]/g, '').slice(0, 80);
  return deviceLabelCache;
}
/* Chrome on Android hides the model in the user agent; ask for it once. */
try{
  navigator.userAgentData?.getHighEntropyValues?.(['model']).then(v=>{
    if(v && v.model && v.model !== lget('deviceModel')){ lset('deviceModel', String(v.model).slice(0, 40)); deviceLabelCache = ''; }
  }, ()=>{});
}catch(_){}

/* Which version of the app this is (config.js), so Admin's device list can show who is up to date. */
const appVersionHeader = () => typeof APP_VERSION === 'string' ? {'x-app-version':APP_VERSION} : {};

/* Returns {ok, status, data}. Never throws. A 401 on a signed-in device means
   the session was revoked (a new PIN, remote log out) or expired. */
/* signal: stops the request early. quiet: a request that fails says nothing about the connection (the
   live-changes wait, which is cut short whenever the app leaves the screen). */
/* A read that meets a short server hiccup (503) is tried once more before anyone hears about it. */
async function api(path, opts = {}){
  const read = (opts.method || 'GET') === 'GET';
  const session = apiSession();
  // Anything sent waits for a list change that is still on its way (instantly() in app.js), so an order
  // never names an item the server hasn't heard of yet.
  if(!read && !opts.instant && !opts.keepalive && typeof instantBusy === 'function' && instantBusy('catalog')){
    await instantSettled('catalog');
    if(!apiPathIsPublic(path) && (!apiSessionMatches(session) || !apiAccountMatchesUi(session))) return staleApiReply();
  }
  const first = await apiOnce(path, {...opts, retrying:read});
  if(!read || first.status !== 503 || opts.signal?.aborted) return first;
  await new Promise(resolve=>setTimeout(resolve, 700));
  if(!apiPathIsPublic(path) && (!apiSessionMatches(session) || !apiAccountMatchesUi(session))) return staleApiReply();
  if(opts.signal?.aborted) return first;
  return apiOnce(path, opts);
}
async function apiOnce(path, {method='GET', body, timeout=API_TIMEOUT_MS, keepalive=false, signal=null, quiet=false, retrying=false, device=''} = {}){
  if(apiSessionExpired(path)) return {ok:false, status:401, data:{error:'session_expired'}};
  const s = apiSession();
  if(!apiPathIsPublic(path) && !apiAccountMatchesUi(s)) return staleApiReply();
  const controller = new AbortController();
  const stop = ()=>controller.abort();
  const timer = setTimeout(stop, timeout);
  if(signal?.aborted) stop();
  else signal?.addEventListener('abort', stop, {once:true});
  const sessionCurrent = ()=>apiPathIsPublic(path) || (apiSessionMatches(s) && apiAccountMatchesUi(s));
  const headers = {'Content-Type':'application/json', 'x-device-id':String(lget('deviceId')||''), 'x-device-label':deviceLabel(), ...appVersionHeader()};
  if(device) headers['x-device-id'] = device;   // signing in one more account: its own device id
  if(s) headers['x-session-token'] = s.token;
  try{
    const res = await fetch(apiUrl(path), {
      method, headers, signal:controller.signal, keepalive,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if(!sessionCurrent()) return staleApiReply();
    const data = await res.json().catch(()=>null);
    if(!sessionCurrent()) return staleApiReply();
    setApiHealth(true);
    // A server error is a problem for Rozh's Admin too (never the report itself, and never a busy limit).
    if(res.status >= 500 && !(retrying && res.status === 503) && path !== 'problems' && data?.error !== 'rate_limit_unavailable') globalThis.reportProblem?.('server', `${method} ${path.split('?')[0].replace(/\/[^/]{16,}$/, '/…')} ${res.status} ${data?.error || ''}`.trim());
    if(res.status === 401 && s && !apiPathIsPublic(path)){ clearApiSession(); onSessionExpired(); }
    return {ok:res.ok, status:res.status, data};
  }catch(e){
    if(!sessionCurrent()) return staleApiReply();
    if(!quiet && !signal?.aborted) setApiHealth(false);
    return {ok:false, status:0, data:null};
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/* Streams an NDJSON reply (Rico's chat): calls onEvent(object) for every line
   as it arrives. Never throws; network trouble arrives as {type:'error',code:'offline'}. */
async function apiStream(path, body, onEvent, signal){
  if(apiSessionExpired(path)) return;
  const s = apiSession();
  if(!apiPathIsPublic(path) && !apiAccountMatchesUi(s)) return staleApiReply();
  const sessionCurrent = ()=>apiPathIsPublic(path) || (apiSessionMatches(s) && apiAccountMatchesUi(s));
  const headers = {'Content-Type':'application/json', 'x-device-id':String(lget('deviceId')||''), 'x-device-label':deviceLabel(), ...appVersionHeader()};
  if(s) headers['x-session-token'] = s.token;
  const streamController = new AbortController();
  const stop = ()=>streamController.abort();
  if(signal?.aborted) stop();
  else signal?.addEventListener('abort', stop, {once:true});
  let timedOut = false;
  // A long answer is fine while something keeps arriving (the server sends a line at least every 10 seconds);
  // 40 quiet seconds, or two and a half minutes in all, is too long.
  let timer = 0; const began = Date.now();
  const wait = ()=>{ clearTimeout(timer); timer = setTimeout(()=>{ timedOut = true; stop(); }, Math.max(0, Math.min(40000, began + 150000 - Date.now()))); };
  wait();
  try{
    const res = await fetch(apiUrl(path), {method:'POST', headers, body:JSON.stringify(body), signal:streamController.signal});
    if(!sessionCurrent()){ stop(); return; }
    setApiHealth(true);
    if(res.status === 401 && s && !apiPathIsPublic(path)){ clearApiSession(); onSessionExpired(); return; }
    // The server says why in the body ({"type":"error","code":"rate_limited"}); the status is only a fallback.
    if(!res.ok){
      let said = null;
      try{ said = String(await res.text()).split('\n').map(l=>{ try{ return JSON.parse(l); }catch(_){ return null; } }).find(e=>e && e.type === 'error' && typeof e.code === 'string') || null; }catch(_){ said = null; }
      if(!sessionCurrent() || signal?.aborted) return;
      onEvent({type:'error', code:said?.code || (res.status===429?'busy':'failed')});
      return;
    }
    const handle = line=>{
      if(!sessionCurrent()){ stop(); return false; }
      line = line.trim();
      if(line){ try{ onEvent(JSON.parse(line)); }catch(e){ /* partial or non-JSON line */ } }
      return sessionCurrent();
    };
    if(!res.body || !res.body.getReader){
      for(const line of (await res.text()).split('\n')) if(!handle(line)) break;
      return;
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for(;;){
      const {value, done} = await reader.read();
      if(!sessionCurrent()){ stop(); return; }
      if(done) break;
      wait();
      buf += dec.decode(value, {stream:true});
      let i;
      while((i = buf.indexOf('\n')) >= 0){
        if(!handle(buf.slice(0, i))){ stop(); return; }
        buf = buf.slice(i + 1);
      }
    }
    handle(buf);
  }catch(e){
    if(!signal?.aborted && sessionCurrent()){
      if(timedOut) onEvent({type:'error', code:'busy'});
      else { setApiHealth(false); onEvent({type:'error', code:'offline'}); }
    }
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/* Returns {account, name} on success, or {error:'wrong'|'locked'|'network'|...}. */
async function apiLogin(pin, freshDevice = false){
  const proof=await authBotProof();if(proof.error)return {error:proof.error};
  // The phone's own time zone: Admin compares it with the sign-in address's to spot a VPN.
  let tz = ''; try{ tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }catch(_){}
  const r = await api('login', {method:'POST', body:{pin,turnstileToken:proof.token,tz}});
  if(r.status===403 && r.data?.error==='verification_failed'){resetAuthSecurityConfig();return {error:'verification'};}
  if(r.ok && r.data && r.data.token){
    const d = r.data;
    lset('apiSession', {token:d.token, expiresAt:d.expiresAt, account:d.account, name:d.name});
    return {account:d.account, name:d.name};
  }
  // The other account's sign-in on this browser was lost without signing out (a start that failed
  // half-way, cleared site data...). Nothing here can sign it out, so this browser carries on as a new
  // device and the lost sign-in simply expires. The server still never lets one account take over
  // another account's device.
  if(r.status===409 && r.data?.error==='device_in_use'){
    if(freshDevice) return {error:'device'};
    lset('deviceId', crypto.randomUUID ? crypto.randomUUID() : 'd'+Date.now()+Math.random().toString(36).slice(2));
    if(typeof state === 'object' && state) state.deviceId = lget('deviceId');
    return apiLogin(pin, true);
  }
  return loginError(r);
}
function loginError(r){
  if(r.status === 429) return {error:'locked'};
  if(r.status === 0 || r.status === 408 || r.status >= 500) return {error:'network'};
  return {error:'wrong'};
}
/* Signs in one more account without touching the one in use. Returns {kept} or {error}. */
async function apiLoginMore(pin){
  const proof = await authBotProof(); if(proof.error) return {error:proof.error};
  let tz = ''; try{ tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }catch(_){}
  const deviceId = crypto.randomUUID ? crypto.randomUUID() : 'd'+Date.now()+Math.random().toString(36).slice(2);
  const r = await api('login', {method:'POST', body:{pin,turnstileToken:proof.token,tz}, device:deviceId});
  if(r.status === 403 && r.data?.error === 'verification_failed'){ resetAuthSecurityConfig(); return {error:'verification'}; }
  const d = r.data;
  return r.ok && d?.token ? {kept:{deviceId, session:{token:d.token, expiresAt:d.expiresAt, account:d.account, name:d.name}}} : loginError(r);
}

/* ============ Outbox ============
   Orders must never be lost to a flaky restaurant Wi-Fi:
   if a write fails it is kept on this device and retried later (on the next
   heartbeat, when the connection comes back, or at the next start-up). */
const OUTBOX_PREFIX = 'outboxJob:';
function outbox(){
  // Import the old array once; separate keys prevent tabs overwriting each other's jobs.
  const legacy=lget('outbox');
  if(Array.isArray(legacy)){
    let migrated=true;
    for(const [index,job] of legacy.entries()){
      job.account=outboxJobAccount(job);
      job.id=job.body?.id ? 'legacy-'+job.body.id : (job.id||'legacy')+'-'+index;
      if(!lget(OUTBOX_PREFIX+job.id) && !lset(OUTBOX_PREFIX+job.id,job)) migrated=false;
    }
    if(migrated) lset('outbox',null);
  }
  const jobs=[];
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(key?.startsWith(LS_PREFIX+OUTBOX_PREFIX)){
        const job=lget(key.slice(LS_PREFIX.length));
        if(job?.id) jobs.push(job);
      }
    }
  }catch(_){}
  return jobs.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
}
function outboxJobId(){ return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function retryableApiReply(r){ return r.status === 0 || r.status === 401 || r.status === 408 || r.status === 425 || r.status === 429 || r.status >= 500; }
function outboxJobAccount(job){ return job.account || (typeof job.body?.by === 'string' ? job.body.by : null) || null; }
function queueOutboxJob(path, method, body){
  outbox();
  const activeAccount = typeof state === 'undefined' ? null : state?.account;
  const account = (typeof body?.by === 'string' ? body.by : null) || activeAccount || apiSession()?.account || null;
  const id=path==='orders' && method==='POST' && body?.id ? `order-${account}-${body.id}` : outboxJobId();
  const prior=lget(OUTBOX_PREFIX+id);
  const job=prior || {id,account,path,method,body,createdAt:Date.now()};
  const persisted=!!prior || lset(OUTBOX_PREFIX+id,job);
  return {...job,persisted};
}
function removeOutboxJob(id){ lset(OUTBOX_PREFIX+id,null); }
const outboxRequests = new Map();
async function sendOutboxJob(job){
  const session = apiSession();
  if(job.account && session && job.account !== session.account) return staleApiReply();
  if(outboxRequests.has(job.id)) return outboxRequests.get(job.id);
  const request = api(job.path, {method:job.method, body:job.body});
  outboxRequests.set(job.id, request);
  try{ return await request; }
  finally{ if(outboxRequests.get(job.id) === request) outboxRequests.delete(job.id); }
}
/* Returns 'saved', 'queued' (kept here and retried later) or 'failed'. A
   401 is queued too: the sign-in ran out, and the job is sent after the next
   sign-in to the original account instead of being thrown away. */
async function sendOrQueue(path, method, body){
  // Persist first: closing the tab while the request is in flight must not
  // discard an order. The stable order id makes retrying an ambiguous
  // response safe, and active sends share one request with the heartbeat.
  const job = queueOutboxJob(path, method, body);
  const r = await sendOutboxJob(job);
  if(r.ok){ removeOutboxJob(job.id); return 'saved'; }
  // An unavailable/full device store cannot promise an offline retry. The
  // caller still has the original record and can show the save-failed state.
  if(retryableApiReply(r)) return job.persisted ? 'queued' : 'failed';
  // An order from a month that has ended can never be saved: it stays on this device, with its own date
  // and id, marked for export (Settings, Orders waiting to sync), and is not sent again.
  if(needsExport(job, r) && job.persisted){ markExportRequired(job, r); return 'export'; }
  removeOutboxJob(job.id);
  return 'failed';
}
/* The server refuses an order dated in a month that has ended (409 order_outside_current_month): sending it
   again will never work, so it waits for an export instead of being retried. */
function needsExport(job, r){ return !job.kind && r?.status === 409 && r?.data?.error === 'order_outside_current_month'; }
function markExportRequired(job, r){
  const stored = lget(OUTBOX_PREFIX+job.id) || job;
  return lset(OUTBOX_PREFIX+job.id, {...stored, exportRequired:true, lastError:r?.data?.error || String(r?.status || '')});
}
function exportRequiredOrders(account = (typeof state === 'undefined' ? null : state?.account)){
  return outbox().filter(j=>!j.kind && j.exportRequired && outboxJobAccount(j) === account);
}
/* ============ Changes kept for later (offline) ============
   Besides orders, a few changes are safe to send later: they set a whole value (a setting, an item's low
   stock level) or carry the version they were made from (a recipe, a recipe item), so a change made
   elsewhere meanwhile comes back as the usual conflict and is never overwritten. Each one is one outbox
   job per thing changed (kind + key): a newer edit of the same thing replaces the waiting one and keeps
   its place in the line. The kinds' own rules (OUTBOX_KINDS, filled in by the screens) say when a refusal
   actually means "already saved" (an answer lost on the way) and how a newer waiting edit follows the
   version a save returned. A change refused for good stays here with its error until the person sends
   it again or discards it: nothing is dropped without them knowing. */
const OUTBOX_KINDS = {};
function queueChange(kind, key, path, method, body, meta = {}){
  const account = (typeof state === 'undefined' ? null : state?.account) || apiSession()?.account || null;
  if(!account) return null;
  const id = `${kind}-${account}-${key}`, prior = lget(OUTBOX_PREFIX+id);
  const job = {id, account, kind, key, path, method, body, meta, createdAt:prior?.createdAt || Date.now(), rev:outboxJobId()};
  return lset(OUTBOX_PREFIX+id, job) ? job : null;
}
/* This account's kept changes (orders have no kind and are left out). */
function queuedChanges(kind = null, account = (typeof state === 'undefined' ? null : state?.account)){
  return outbox().filter(j=>j.kind && outboxJobAccount(j) === account && (!kind || (Array.isArray(kind) ? kind.includes(j.kind) : j.kind === kind)));
}
function queuedChange(kind, key){ return queuedChanges(kind).find(j=>j.key === key) || null; }
function discardChange(id){ lset(OUTBOX_PREFIX+id, null); }
/* "Send again": a change refused for good is tried once more (with what a kind's rule changed). */
function retryChange(id, patch = null){
  const job = lget(OUTBOX_PREFIX+id);
  if(!job) return false;
  const next = {...job, ...(patch || {}), lastError:undefined, rev:outboxJobId()};
  delete next.lastError;
  return lset(OUTBOX_PREFIX+id, next);
}
/* A job that went through: removed, unless a newer edit of the same thing replaced it meanwhile; that one
   then follows what the server returned (its new version). */
function outboxDone(job, data){
  const stored = lget(OUTBOX_PREFIX+job.id);
  if(!stored || !job.rev || stored.rev === job.rev){ removeOutboxJob(job.id); return; }
  const rebase = OUTBOX_KINDS[job.kind]?.rebase;
  if(rebase) lset(OUTBOX_PREFIX+job.id, {...stored, body:rebase(stored.body, data)});
}
let outboxBusy = false;
async function flushOutbox(){
  const session=apiSession();
  if(outboxBusy || !session) return;
  outboxBusy=true;
  const done=[], failed=[];
  const flush=async()=>{
    for(const job of outbox()){
      if(!apiSessionMatches(session)) break;
      if(outboxJobAccount(job) && outboxJobAccount(job)!==session.account) continue;
      // A kept change refused for good waits for the person (Send again or Discard); orders keep trying,
      // except one from a month that has ended, which waits for its export.
      if(job.kind && job.lastError) continue;
      if(!job.kind && job.exportRequired) continue;
      const r=await sendOutboxJob(job);
      if(r.ok){ outboxDone(job, r.data); if(job.kind) done.push({job, data:r.data}); }
      else if(retryableApiReply(r)) break;
      else if(needsExport(job, r)){
        if(lget(OUTBOX_PREFIX+job.id)){ markExportRequired(job, r); failed.push({job:lget(OUTBOX_PREFIX+job.id), reply:r}); }
      }
      else{
        // A refusal can mean the change is already there (its first answer was lost on the way).
        let saved = null;
        try{ saved = job.kind && OUTBOX_KINDS[job.kind]?.resolve ? await OUTBOX_KINDS[job.kind].resolve(job, r) : null; }catch(_){ saved = null; }
        if(!apiSessionMatches(session)) break;
        if(saved){ outboxDone(job, saved); done.push({job, data:saved}); continue; }
        if(!lget(OUTBOX_PREFIX+job.id)) continue;   // discarded while it was on its way
        const kept={...lget(OUTBOX_PREFIX+job.id),lastError:r.data?.error || String(r.status)};
        lset(OUTBOX_PREFIX+job.id,kept);
        if(job.kind) failed.push({job:kept, reply:r});
      }
    }
  };
  try{
    if(navigator.locks?.request) await navigator.locks.request('ricotta-outbox',flush);
    else await flush();
  }finally{ outboxBusy=false; }
  if(done.length || failed.length){ try{ globalThis.onOutboxSettled?.(done, failed); }catch(_){ /* a screen's repaint never stops the queue */ } }
}

/* ============ Copies kept for offline ============
   The last answer of each screen's reads (the start-up data, recipes, stock, Rico's chats, Admin...), so
   every tab opens with no connection. Kept in IndexedDB (no 5 MB limit; History and the catalog can be
   large), one record per account and read, and only ever read back for that same account. Signing out
   removes that account's copies. Without IndexedDB (some private windows), small copies go to
   localStorage instead and big ones are not kept. */
const OFFLINE_DB = 'ricotta-offline', OFFLINE_STORE = 'copies', OFFLINE_LS = 'offlineCopy:', OFFLINE_LS_MAX = 400000;
let offlineDbOpen = null;
function offlineDb(){
  return offlineDbOpen ||= new Promise(resolve=>{
    try{
      if(typeof indexedDB === 'undefined' || !indexedDB){ resolve(null); return; }
      const req = indexedDB.open(OFFLINE_DB, 1);
      req.onupgradeneeded = ()=>{ try{ req.result.createObjectStore(OFFLINE_STORE); }catch(_){} };
      req.onsuccess = ()=>{ const db = req.result; db.onversionchange = ()=>{ db.close(); offlineDbOpen = null; }; resolve(db); };
      req.onerror = req.onblocked = ()=>resolve(null);
    }catch(_){ resolve(null); }
  });
}
function offlineStore(mode, run){
  return offlineDb().then(db=>db ? new Promise(resolve=>{
    try{
      const tx = db.transaction(OFFLINE_STORE, mode), req = run(tx.objectStore(OFFLINE_STORE));
      tx.oncomplete = ()=>resolve({ok:true, value:req?.result});
      tx.onerror = tx.onabort = ()=>resolve(null);
    }catch(_){ resolve(null); }
  }) : null);
}
const offlineKey = (account, name)=>account + '|' + name;
async function offlineKeep(account, name, data){
  if(!account) return false;
  const rec = {account, name, at:Date.now(), data};
  const done = await offlineStore('readwrite', st=>st.put(rec, offlineKey(account, name)));
  if(done) return true;
  try{ const text = JSON.stringify(rec); if(text.length <= OFFLINE_LS_MAX) return lset(OFFLINE_LS+offlineKey(account, name), rec); }catch(_){}
  return false;
}
/* {at, data} or null: never another account's copy, never one older than maxAge. */
async function offlineCopy(account, name, maxAge = 14 * 86400000){
  if(!account) return null;
  const got = await offlineStore('readonly', st=>st.get(offlineKey(account, name)));
  const rec = got?.value || lget(OFFLINE_LS+offlineKey(account, name));
  if(!rec || rec.account !== account || rec.name !== name || !(Date.now() - Number(rec.at) < maxAge)) return null;
  return {at:Number(rec.at), data:rec.data};
}
/* Signing out: every copy of that account goes (its orders and kept changes stay in the outbox). */
async function offlineForget(account){
  if(!account) return;
  await offlineStore('readwrite', st=>st.delete(IDBKeyRange.bound(account + '|', account + '|\uffff')));
  try{
    const keys = [];
    for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k?.startsWith(LS_PREFIX+OFFLINE_LS+account+'|')) keys.push(k); }
    keys.forEach(k=>localStorage.removeItem(k));
  }catch(_){}
}
/* A read that falls back on the kept copy when the server can't be reached (no connection, or no
   answer in time). The answer says so: {ok:true, data, cachedAt}. A refusal (401, 403...) is never
   covered up with a copy. */
async function apiCached(path, opts = {}, name = path){
  const account = typeof state === 'undefined' ? null : state?.account;
  const r = await api(path, opts);
  if(r.ok){ if(account && r.data !== null && r.data !== undefined && account === apiSession()?.account) offlineKeep(account, name, r.data); return r; }
  if(r.status !== 0 || r.stale || !account) return r;
  const c = await offlineCopy(account, name);
  if(!c || (typeof state !== 'undefined' && state?.account !== account)) return r;
  return {ok:true, status:200, data:c.data, cachedAt:c.at};
}

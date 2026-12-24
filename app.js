/* Ricotta Orders -- app state, rendering and event handlers.
   Depends on: DEFAULT_UNITS, PIN consts (config.js), T (i18n.js), icon strings
   (icons.js), lget/lset/api/apiLogin/apiSession/sendOrQueue/flushOutbox
   (storage.js), showConfirm/showAlert/showPrompt/showFormModal/showForcedRefresh
   (modals.js), push helpers (push.js), Rico (assistant.js), the streak and report card (kitchen.js), hardReload
   (update-check.js). Load this file after all of those; it calls boot() at
   the end.

   Two accounts sign in with their own PIN:
     rozha  every screen and every action, Admin included
     yunis  Order, plus what Rozh gives him in Admin -> Access (screens and actions)
   The server decides which screens an account may open (bootstrap.views) and what it may do
   (bootstrap.roles), and enforces the same rules on every request. */
/* ============ State ============ */
const state = {
  lang: 'en',
  account: null,        // 'rozha' | 'yunis' | null (signed out)
  name: '',             // "Rozh" / "Yunis"
  people: (typeof lget === 'function' && lget('people')) || {},   // everyone's Profile name and photo version
  tabs: ['order','history','manage'],   // the tab-bar screens (at most four; the rest go into More)
  views: [],            // every screen this account may open
  roles: [],            // what this account may do (Rozh: everything)
  adminPage: null,      // the Admin page that is open ('problems', 'security', ...), or its list
  view: 'order',
  pinBuffer: '',
  pinError: '',         // '' | 'wrong' | 'locked' | 'network' | 'session'
  pinBusy: false,       // PIN is being checked with the server
  suppliers: [],
  items: [],
  units: [],
  history: [],
  cart: {},              // itemId -> qty
  search: '',
  orderTab: 'all',        // 'all' | supplierId | '__none'
  orderKind: 'food',      // the Order screen's tab: 'food' or 'expense' (kept until the person switches it)
  manageKind: lget('manageKind') === 'expense' ? 'expense' : 'food',   // Manage, Items: food or expense items
  expensesReady: false,  // the server saves suppliers' food/expenses and items' kind
  itemFormSupplierId: null, // supplier "locked in" for the add-item form
  queue: null,           // array of {supplierId, items, sent} while sending
  activity: [],          // the Record: [{id, ts, action, type, name, fields, by, role}]
  recordFilter: 'all',   // 'all' | 'supplier' | 'item' | 'unit'
  recordLimit: 30,      // render older entries only when requested
  devices: [],           // [{id, account, label, lastLogin, lastSeen, loggedIn, command, handledCommand}]
  deviceId: null,        // this device's own id, generated once and kept locally
  reminder: null,        // daily reminder settings {enabled,time}
  apiOnline: navigator.onLine,
  streak: null,          // the kitchen streak {count, best, lit, alive, recoverable}
  pins: []               // this account's pinned item ids (top of the Order screen)
};

const LANGS = ['en','ku','ar'];
const LANG_NAMES = {en:'English', ku:'کوردی', ar:'العربية'};
/* A translation for the current language (English if a key is missing). */
function t(key){
  const v = T[state.lang] && T[state.lang][key], text = v !== undefined ? v : T.en[key];
  return text;
}
const isRtl = ()=> state.lang !== 'en';
const isRozha = ()=> state.account === 'rozha';
/* What this account may do (the server checks the same roles on every request). Changing the catalog
   also needs Manage. */
const canDo = role=> isRozha() || (role === 'recipes' && state.account === 'ahmad') || (role === 'order' && state.account === 'yunis') || (state.roles.includes(role) && (role !== 'catalog' || state.roles.includes('manage')));
const canOpen = view=> view === 'news' ? !!state.account : view === 'queue' ? canDo('send') : state.views.includes(view);
/* Dates and times always use the digits 1 2 3, in every language. */
function intlLocale(){ return ({en:'en-US', ku:'ckb-IQ', ar:'ar-IQ'})[state.lang] + '-u-nu-latn'; }
const IRAQ_TIME_ZONE = 'Asia/Baghdad';
// Intl formatters hold native resources. Reuse them across long lists, with a
// small bound so different language/format combinations cannot accumulate.
const dateFormatters = new Map();
/* The months in Kurdish (Sorani), January first; also what search understands in "24 تشرینی یەکەم". */
const KU_MONTHS = ['کانوونی دووەم','شوبات','ئازار','نیسان','ئایار','حوزەیران','تەمووز','ئاب','ئەیلوول','تشرینی یەکەم','تشرینی دووەم','کانوونی یەکەم'];
/* Browsers without Kurdish dates (Chrome, Android) would write them in English. They get the
   Kurdish words iPhones use instead, in Kurdish order ("چوارشەممە 21ی تشرینی یەکەم"). */
const KU_DATES_NATIVE = (()=>{ try{ return Intl.DateTimeFormat.supportedLocalesOf('ckb').length > 0; }catch(_){ return false; } })();
let kuDateWords = null;
function kurdishDates(options){
  // Kurdish times are 12-hour, like the app's other languages.
  // A one-letter day (charts) is read as the whole English day, then shortened to the Kurdish day's first
  // letter (English "T" could be Tuesday or Thursday).
  const narrow = options.weekday === 'narrow', opts = narrow ? {...options, weekday:'long'} : options;
  const base = new Intl.DateTimeFormat('en-GB-u-nu-latn', opts.hour && opts.hour12 === undefined ? {...opts, hour12:true} : opts);
  if(!kuDateWords){
    const en = o=>new Intl.DateTimeFormat('en-GB', {...o, timeZone:'UTC'});
    kuDateWords = {am:'پ.ن', pm:'د.ن', AM:'پ.ن', PM:'د.ن'};
    KU_MONTHS.forEach((m, i)=>{
      const d = new Date(Date.UTC(2026, i, 15));
      kuDateWords[en({month:'long'}).format(d)] = kuDateWords[en({month:'short'}).format(d)] = m;
    });
    T.ku.weekdays.forEach((w, i)=>{
      const d = new Date(Date.UTC(2026, 0, 4 + i));
      kuDateWords[en({weekday:'long'}).format(d)] = kuDateWords[en({weekday:'short'}).format(d)] = w;
    });
  }
  return {format(date){
    const parts = base.formatToParts(date);
    return parts.map((p, i)=>{
      if(p.type === 'weekday' && narrow) return (kuDateWords[p.value] || p.value).charAt(0);
      if(p.type === 'weekday' || p.type === 'month' || p.type === 'dayPeriod') return kuDateWords[p.value] || kuDateWords[p.value.toLowerCase()] || p.value;
      const next = parts.slice(i + 1).find(x=>x.type !== 'literal');
      if(p.type === 'day' && next?.type === 'month' && kuDateWords[next.value]) return p.value + 'ی';
      return p.type === 'literal' ? p.value.replace(',', '،') : p.value;
    }).join('');
  }};
}
/* Erbil reads the 12-hour clock (Rozh, 2026-11-16): every time in the app has AM and PM, in each
   language's own words (3:30 PM, ٣:٣٠ د.ن in Kurdish with Latin digits, 3:30 م in Arabic). */
const KU_DAY_PERIOD = v=>/^(pm|د)/i.test(String(v).trim()) ? 'د.ن' : 'پ.ن';
function kurdishPeriods(formatter){
  return {format(date){ return formatter.formatToParts(date).map(p=>p.type === 'dayPeriod' ? KU_DAY_PERIOD(p.value) : p.value).join(''); }};
}
function dateFormatter(options){
  if(options.hour && options.hour12 === undefined && !options.hourCycle) options = {...options, hour12:true};
  const locale = intlLocale(), key = JSON.stringify([locale, options]);
  if(!dateFormatters.has(key)){
    const formatter = locale.startsWith('ckb') ? (KU_DATES_NATIVE ? kurdishPeriods(new Intl.DateTimeFormat(locale, options)) : kurdishDates(options)) : new Intl.DateTimeFormat(locale, options);
    if(dateFormatters.size >= 12) dateFormatters.delete(dateFormatters.keys().next().value);
    dateFormatters.set(key, formatter);
  }
  return dateFormatters.get(key);
}
function formatIraqDateTime(value, options={}){
  const date = value instanceof Date ? value : new Date(value);
  if(Number.isNaN(date.getTime())) return '';
  return dateFormatter({
    timeZone: IRAQ_TIME_ZONE, hour12:true, ...options
  }).format(date).replace(' at ', state.lang === 'en' ? ' at ' : ' ');   // some browsers write the English word in a Kurdish date
}
/* Reminder values are stored as an Iraq wall-clock HH:MM value for the
   scheduler. Format that value with AM/PM without shifting its hour. */
function formatStoredIraqTime(value){
  const match=String(value||'').match(/^(\d{1,2}):(\d{2})$/);
  if(!match) return value || '';
  const date=new Date(Date.UTC(2000,0,1,Number(match[1]),Number(match[2])));
  // The time and its AM/PM never split across two lines.
  return dateFormatter({
    timeZone:'UTC', hour:'numeric', minute:'2-digit', hour12:true
  }).format(date).replace(/\s+(?=\S+$)/, '\u00a0');
}
/* A clock time to pick, the way Erbil reads it: hour 1 to 12, minutes, and AM or PM in the app's
   language (Rozh, 2026-11-22). The browser's own time box follows the device and shows 24 hours on
   many Macs and phones, so the app draws its own. Underneath it still reads and writes the 24-hour
   "HH:MM" Baghdad wall-clock value the server stores, so saved reminders and tasks don't change. */
function splitClock(value){
  const m = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  const h = m ? Math.min(23, Number(m[1])) : 9, min = m ? Math.min(59, Number(m[2])) : 0;
  return {h12:h % 12 || 12, min, pm:h >= 12};
}
function clockDisplay(value){
  const {h12, min, pm} = splitClock(value);
  return `${h12}:${String(min).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`;
}
function timePickerHtml(id, value, label){
  return `<input type="text" id="${id}" value="${esc(clockDisplay(value))}" aria-label="${esc(label)}" placeholder="9:00 AM" maxlength="16" autocomplete="off" spellcheck="false" required dir="ltr">`;
}
const timePickerValue = box=>scheduleClock(box?.value) || '';
function setTimePicker(box, value){ if(box) box.value = clockDisplay(value); }
/* While something loads: gray lines where the rows will be, breathing softly; the rows then fade in
   in the same place, so nothing jumps. */
function loadingLines(n = 3){
  return `<div class="skel" role="status" aria-label="${esc(t('loading'))}">${Array.from({length:n}, (_, i)=>`<div class="skel-row"><i style="width:${[62, 78, 54, 70][i % 4]}%"></i><i style="width:${[34, 26, 40, 30][i % 4]}%"></i></div>`).join('')}</div>`;
}
/* An empty page: Spark, one line, and the one button that fills it (when there is one). */
const EMPTY_ACTIONS = {order:['emptyStartOrder', ()=>goView('order')], item:['addItem', ()=>openItemModal(null)], expense:['addExpenseItem', ()=>openItemModal(null, {kind:'expense'})], supplier:['addSupplier', ()=>openSupplierModal(null)]};
function emptyState(msg, action){
  const a = EMPTY_ACTIONS[action];
  return `<div class="empty">${typeof ricoFace === 'function' ? ricoFace('calm', 'empty-spark') : ICON_EMPTY}<div class="empty-text">${msg}</div>${a ? `<button type="button" class="btn btn-primary empty-go" data-empty-go="${action}">${esc(t(a[0]))}</button>` : ''}</div>`;
}
document.addEventListener('click', e=>{
  const b = e.target.closest?.('[data-empty-go]');
  if(b) EMPTY_ACTIONS[b.dataset.emptyGo]?.[1]();
});
/* Escapes text before it's inserted into innerHTML, so a typed name can
   never break out of its tag and inject HTML. */
function esc(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
/* A number with its unit ("31 MB") or a version ("2026-11-16.6") kept as one left-to-right piece inside a
   sentence, so it reads right in Kurdish and Arabic (without it the version showed as 16.6-11-2026). */
const ltrPiece = s=>'\u2066' + s + '\u2069';
/* Small, self-dismissing confirmation at the bottom of the screen -- used for
   successes, so they don't need an extra tap like a popup does. */
let toastTimer = null;
function toast(msg, kind='ok', {undo, undoLabel, ms} = {}){
  let el = document.getElementById('toast');
  if(!el){ el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role','status'); document.body.appendChild(el); }
  el.className = 'toast ' + kind + (undo ? ' has-undo' : '');
  if(kind === 'error' || msg === t('saveFailed')){ try{ playError(); }catch(_){ /* sound never blocks a message */ } }
  el.textContent = '';
  const text = document.createElement('span'); text.textContent = msg; text.dir = 'auto'; el.appendChild(text);
  if(undo){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-undo'; b.textContent = undoLabel || t('undo');
    b.onclick = ()=>{ clearTimeout(toastTimer); el.classList.remove('show'); undo(); };
    el.appendChild(b);
  }
  clearTimeout(toastTimer);
  // The timer starts once the toast is actually on screen: one raised while the app was in the
  // background used to show up later with its time already spent, and then never left.
  requestAnimationFrame(()=>{
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=> el.classList.remove('show'), ms || (undo ? 4800 : 2600));
  });
}
document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'hidden'){ clearTimeout(toastTimer); document.getElementById('toast')?.classList.remove('show'); }
});

/* ============ Devices ============
   The server keeps one row per device. This device reports "still here"
   every couple of minutes while the app is open (so Rozh can tell "active
   now" from "signed in but idle") and polls for remote commands from
   Rozh's Admin screen (log out / refresh). */
const HEARTBEAT_MS = 60*1000;         /* how often an open app reports "still here" */
const ACTIVE_WINDOW_MS = 150*1000;    /* seen within this long ago = "active now" (a missed "still here" is allowed for) */
const FALLBACK_POLL_MS = 15*1000;     /* checks when the live connection is down (see Live changes) */
const SAFETY_POLL_MS = 2*60*1000;     /* and now and then even when it is up */

/* A random id for this device, created once and remembered. Not a secret --
   just a way to recognise "this same phone" across sign-ins. */
function ensureDeviceId(){
  let id = lget('deviceId');
  if(!id){
    id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('d'+Date.now()+Math.random().toString(36).slice(2));
    lset('deviceId', id);
  }
  return id;
}
function myDevice(){ return state.devices.find(d=>d.id===state.deviceId); }
/* "iPhone 16/17 Pro Max" and "App" / "Website" from the label the device sends. */
function deviceParts(d){
  const [kind, how] = String(d.label || '').split('|');
  return {kind: kind || t('deviceNotReported'), how: how === 'App' ? t('deviceApp') : how ? t('deviceWebsite') : ''};
}
function deviceTitle(d){ const p = deviceParts(d); return `${accountLabel(d.account) || t('unnamedDevice')} \u00b7 ${p.kind}`; }
function otherDevices(){ return state.devices.filter(d=>d.id !== state.deviceId); }
function commandIsPending(d){ return !!(d.command && d.command.id !== d.handledCommand); }

function heartbeat(){
  if(!state.account) return;
  // "Still here", with the time spent in the app since the last one (sent again if it doesn't arrive).
  const batch = takeUsage();
  api('devices/me', {method:'POST', body:usageBody(batch)}).then(r=>{ settleUsage(batch, r); keepSessionEnd(r); });
  flushOutbox();
  flushProblems();
  syncSharedDraft();
}
/* A sign-in lasts 30 days from the last use: the server moves its end forward, and each heartbeat tells
   this phone the new end so its own copy (which signs it out locally) moves too. */
function keepSessionEnd(r){
  const end = r && r.ok && r.data && r.data.sessionEnds, cur = lget('apiSession');
  if(!end || !cur?.token || !Number.isFinite(Date.parse(end))) return;
  if(Date.parse(end) > (Date.parse(cur.expiresAt) || 0)) lset('apiSession', {...cur, expiresAt:end});
}
/* Shared drafts keep local edits durable while merging other devices' changes.
   The base quantities are persisted too: reconnecting never blindly replaces
   a newer server draft with an old offline copy. */
let sharedDraft = {account:null, enabled:false, base:{}, baseUnits:{}, revision:0, remote:null, conflicts:[], busy:false, pending:false, timer:null, epoch:0};
function cleanDraftCart(cart){
  return Object.fromEntries(Object.entries(cart || {}).filter(([,q])=>validOrderQuantity(q) && q>0));
}
/* The format of an order line (2026-12-23): an item is ordered in its own unit unless someone picks another
   of its formats for this order (a carton instead of a set). Kept with the cart itself under a symbol, so
   every copy of the cart ({...state.cart}: Undo, a card's before and after) carries the formats too, and
   anything that lists or saves the cart sees amounts only. The object is replaced, never changed. */
const UNITS = Symbol('units');
const cartUnits = (cart = state.cart)=>cart?.[UNITS] || {};
function setLineUnit(id, unitId, cart = state.cart){
  const own = state.items.find(i=>i.id === id)?.unit, next = {...cartUnits(cart)};
  if(!unitId || unitId === own || !state.units.some(u=>u.id === unitId)) delete next[id]; else next[id] = unitId;
  cart[UNITS] = next;
}
function lineUnit(item, cart = state.cart){ return (item && cartUnits(cart)[item.id]) || item?.unit || null; }
/* The other formats this item may be ordered in, its buying format first. Never a recipe unit (grams). */
const lineFormats = item=>Array.isArray(item?.formats) ? item.formats.filter(id=>state.units.some(u=>u.id === id)) : [];
const cleanUnits = (units, cart)=>Object.fromEntries(Object.entries(units && typeof units === 'object' && !Array.isArray(units) ? units : {}).filter(([id,u])=>typeof u === 'string' && cart[id] > 0));
/* {id: unit or null} for the lines whose format differs from what the server last had. */
function draftUnitChanges(base, cart){
  const now = cleanUnits(cartUnits(cart), cart), out = {};
  for(const id of new Set([...Object.keys(base || {}), ...Object.keys(now)])) if((base?.[id] || null) !== (now[id] || null) && cart[id] > 0) out[id] = now[id] || null;
  return out;
}
function draftChanges(base, cart){
  return [...new Set([...Object.keys(base),...Object.keys(cart)])].filter(id=>(base[id]||0)!==(cart[id]||0))
    .map(itemId=>({itemId,before:base[itemId]||0,after:cart[itemId]||0}));
}
function mergeDraftCarts(base, local, remote){
  const cart={...remote}, conflicts=[];
  for(const c of draftChanges(base,local)){
    if((remote[c.itemId]||0)!==c.before && (remote[c.itemId]||0)!==c.after) conflicts.push(c.itemId);
    if(c.after) cart[c.itemId]=c.after; else delete cart[c.itemId];
  }
  return {cart,conflicts};
}
function resetSharedDraft(){
  clearTimeout(sharedDraft.timer);
  sharedDraft={account:null,enabled:false,base:{},baseUnits:{},revision:0,remote:null,conflicts:[],busy:false, pending:false,timer:null,epoch:sharedDraft.epoch+1};
}
function saveDraftMeta(){
  if(!sharedDraft.enabled || sharedDraft.account!==state.account) return;
  lset('draftMeta:'+state.account,{base:sharedDraft.base,units:sharedDraft.baseUnits,revision:sharedDraft.revision});
}
function draftStatusHtml(){
  if(!sharedDraft.enabled) return '';
  if(sharedDraft.conflicts.length){
    const names=sharedDraft.conflicts.map(id=>state.items.find(i=>i.id===id)?.name||id).join(', ');
    return `<div class="form-card"><p role="alert">${esc(t('draftConflict'))} <b dir="auto">${esc(names)}</b></p><div class="form-actions"><button type="button" class="btn btn-ghost" data-draft-choice="remote">${esc(t('draftUseOther'))}</button><button type="button" class="btn btn-primary" data-draft-choice="local">${esc(t('draftKeepMine'))}</button></div></div>`;
  }
  return '';
}
function draftProgressLabel(){
  if(!sharedDraft.enabled) return t('draftLocal');
  return draftChanges(sharedDraft.base,state.cart).length || Object.keys(draftUnitChanges(sharedDraft.baseUnits,state.cart)).length ? t('draftWaiting') : t('draftSynced');
}
function paintDraftStatus(){
  const el=document.getElementById('sharedDraftStatus');
  if(!el) return;
  el.innerHTML=draftStatusHtml();
  const caption=document.querySelector('.draft-state');
  if(caption) caption.textContent=cartCount()?draftProgressLabel():t('heroNothingYet');
  el.querySelectorAll('[data-draft-choice]').forEach(b=>b.onclick=()=>resolveDraftConflict(b.dataset.draftChoice));
}
function receiveSharedDraft(data, base=sharedDraft.base, baseUnits=sharedDraft.baseUnits){
  if(!data || !data.cart || Number(data.revision)<sharedDraft.revision) return;
  const available=new Set(state.items.map(i=>i.id));
  const remote=Object.fromEntries(Object.entries(cleanDraftCart(data.cart)).filter(([id])=>available.has(id)));
  const merged=mergeDraftCarts(base,state.cart,remote);
  for(const item of state.items.filter(i=>i.available===false)){delete merged.cart[item.id];merged.conflicts=merged.conflicts.filter(id=>id!==item.id);}
  sharedDraft.remote=remote; sharedDraft.revision=Number(data.revision)||0; sharedDraft.conflicts=merged.conflicts;
  // Formats: what this phone changed since it last heard from the server wins, everything else is the server's.
  const remoteUnits=cleanUnits(data.units,remote), units={...remoteUnits};
  for(const [id,unit] of Object.entries(draftUnitChanges(baseUnits,state.cart))){ if(unit) units[id]=unit; else delete units[id]; }
  merged.cart[UNITS]=cleanUnits(units,merged.cart);
  if(!merged.conflicts.length){ sharedDraft.base=remote; sharedDraft.baseUnits=remoteUnits; }
  const changed=JSON.stringify([state.cart,cartUnits()])!==JSON.stringify([merged.cart,merged.cart[UNITS]]);
  state.cart=merged.cart;
  lset('pendingCart:'+state.account,Object.keys(state.cart).length?state.cart:null);
  saveDraftUnits(); saveDraftMeta(); paintDraftStatus();
  if(changed && state.view==='order') refreshOrderView();
}
function startSharedDraft(data){
  if(!data?.cart) return; // Older servers and offline starts keep local drafts.
  if(sharedDraft.account!==state.account){
    resetSharedDraft(); sharedDraft.account=state.account; sharedDraft.enabled=true;
    const meta=lget('draftMeta:'+state.account);
    sharedDraft.base=cleanDraftCart(meta?.base); sharedDraft.baseUnits=cleanUnits(meta?.units,sharedDraft.base); sharedDraft.revision=0;
  }
  receiveSharedDraft(data);
  scheduleDraftSync();
}
function scheduleDraftSync(){
  if(!sharedDraft.enabled || sharedDraft.account!==state.account) return;
  saveDraftMeta(); paintDraftStatus();
  clearTimeout(sharedDraft.timer);
  sharedDraft.timer=setTimeout(()=>syncSharedDraft(),650);
}
async function syncSharedDraft(){
  if(!sharedDraft.enabled || !state.account || sharedDraft.account!==state.account) return;
  // An edit timer or live change can arrive while this request is in flight.
  // Keep a trailing sync: healthy live signals suppress the periodic fallback.
  if(sharedDraft.busy){ sharedDraft.pending=true; return; }
  const epoch=sharedDraft.epoch, account=state.account;
  sharedDraft.busy=true; sharedDraft.pending=false;
  try{
    const changes=draftChanges(sharedDraft.base,state.cart);
    const units=draftUnitChanges(sharedDraft.baseUnits,state.cart), sent={...state.cart};
    const writing=(changes.length>0 || Object.keys(units).length>0) && !sharedDraft.conflicts.length;
    const r=await api('draft',writing?{method:'PUT',body:{changes,...(Object.keys(units).length ? {units} : {})}}:{});
    if(epoch!==sharedDraft.epoch || state.account!==account || r.stale) return;
    if(r.ok || r.status===409) receiveSharedDraft(r.data,writing && r.ok ? sent : sharedDraft.base,writing && r.ok ? cleanUnits(cartUnits(sent),sent) : sharedDraft.baseUnits);
  }finally{
    if(epoch===sharedDraft.epoch){
      sharedDraft.busy=false;
      if(sharedDraft.pending) scheduleDraftSync(); else paintDraftStatus();
    }
  }
}
async function resolveDraftConflict(choice){
  if(sharedDraft.busy) return;
  const epoch=sharedDraft.epoch;
  await syncSharedDraft();
  if(epoch!==sharedDraft.epoch) return;
  if(!sharedDraft.remote || !sharedDraft.conflicts.length) return;
  if(choice==='remote') for(const id of sharedDraft.conflicts){
    if(sharedDraft.remote[id]) state.cart[id]=sharedDraft.remote[id]; else delete state.cart[id];
  }
  sharedDraft.base={...sharedDraft.remote}; sharedDraft.conflicts=[];
  persistCartDraft(); if(state.view==='order') refreshOrderView();
  await syncSharedDraft();
}
// Live changes bring the other phone's draft at once; without them, every 8 seconds.
setInterval(()=>{if(document.visibilityState==='visible' && !liveHealthy()) syncSharedDraft();},8000);
const saveDraftUnits = ()=>{ const u = cleanUnits(cartUnits(),state.cart); lset('pendingUnits:'+state.account,Object.keys(u).length?u:null); };
/* Keep the unfinished order on this device so closing or refreshing the app
   does not discard the quantities the user has selected. */
function persistCartDraft(){
  if(!state.account) return;
  const draft=Object.fromEntries(Object.entries(state.cart).filter(([,qty])=>Number.isFinite(Number(qty)) && Number(qty)>0));
  lset('pendingCart:'+state.account,Object.keys(draft).length?draft:null);
  saveDraftUnits();
  scheduleDraftSync();
}
function restoreCartDraft(){
  if(!state.account) return;
  let saved=lget('pendingCart:'+state.account);
  // Move drafts from older releases into the account opening them once.
  const legacy=lget('pendingCart');
  if(!saved && legacy){
    saved=legacy;
    if(lset('pendingCart:'+state.account,legacy)) lset('pendingCart',null);
  } else if(legacy && saved) lset('pendingCart',null);
  if(saved && typeof saved==='object' && !Array.isArray(saved)){
    const available=new Set(state.items.filter(item=>item.available!==false).map(item=>item.id));
    state.cart=Object.fromEntries(Object.entries(saved).filter(([id,qty])=>available.has(id) && Number.isFinite(Number(qty)) && Number(qty)>0).map(([id,qty])=>[id,Math.min(MAX_QTY, roundQuantity(Number(qty)))]));
    state.cart[UNITS]=cleanUnits(lget('pendingUnits:'+state.account),state.cart);
  }
  startSharedDraft(state.sharedDraft);
  persistCartDraft();
}

/* Rozh's Admin screen: tell other devices to log out or refresh. */
async function sendDeviceCommand(type, ids){
  const r = await api('devices/command', {method:'POST', body:{type, ids}});
  if(!r.ok){ await showAlert(t('saveFailed')); return; }
  await refreshDevices();
}
/* Device side: pick up a command aimed at this device. Rozh also gets the
   fresh device list for the Admin screen from the same request. */
let commandCheckBusy = false;
let forcedRefreshOpen = false;
async function checkCommands(){
  if(commandCheckBusy || !state.account) return;
  commandCheckBusy = true; lastCommandCheck = Date.now();
  try{
    const r = await api('devices');
    if(r.ok && Array.isArray(r.data)){
      const changed = JSON.stringify(r.data) !== JSON.stringify(state.devices);
      state.devices = r.data;
      if(changed) paintAdmin();
      const me = myDevice();
      if(me && commandIsPending(me) && me.command.id !== lget('handledCommand')) await runCommand(me.command);
    }
  }finally{ commandCheckBusy = false; }
}
async function runCommand(cmd){
  const session = apiSession();
  if(!session || !state.account) return;
  lset('handledCommand', cmd.id);
  if(cmd.type === 'logout'){
    await api('devices/me/ack', {method:'POST', body:{commandId:cmd.id}});
    if(!apiSessionMatches(session)) return;
    signOut(t('forcedLogoutMsg'));
  } else if(cmd.type === 'refresh'){
    if(forcedRefreshOpen) return;
    forcedRefreshOpen = true;
    const accepted = await showForcedRefresh(t('refreshRequiredTitle'), t('refreshRequiredMsg'), t('refreshNow'));
    if(!accepted || !apiSessionMatches(session)) return;
    await api('devices/me/ack', {method:'POST', body:{commandId:cmd.id}});
    if(!apiSessionMatches(session)) return;
    await hardReload();
  }
}
async function refreshDevices(){
  const r = await api('devices');
  if(r.ok && Array.isArray(r.data)){
    state.devices = r.data;
    paintAdmin();
  }
}
const isVisible = ()=> document.visibilityState === 'visible';
/* Endless decorations (style.css: html.still) pause while the app is out of sight, and while the battery
   is low and not charging where the browser says so (Chrome, Android; iPhones keep Low Power Mode to
   themselves). Reduce Motion turns them off completely. */
let lowBattery = false;
function syncMotion(){ document.documentElement.classList.toggle('still', !isVisible() || lowBattery); }
document.addEventListener('visibilitychange', syncMotion);
try{
  if(navigator.getBattery) navigator.getBattery().then(b=>{
    const check = ()=>{ lowBattery = !b.charging && b.level <= .2; syncMotion(); };
    b.addEventListener('levelchange', check); b.addEventListener('chargingchange', check); check();
  }, ()=>{});
}catch(_){ /* no battery information: decorations follow visibility only */ }
syncMotion();
let lastCommandCheck = 0;
setInterval(()=>{ if(isVisible() && (!liveHealthy() || Date.now() - lastCommandCheck > SAFETY_POLL_MS)) checkCommands(); }, FALLBACK_POLL_MS);
setInterval(()=>{
  if(!isVisible()) return;
  heartbeat();
  if(state.account && ['receipts','transfers'].includes(state.view) && document.querySelector('[data-rr-slow]')) rrCheckNetwork();
}, HEARTBEAT_MS);
document.addEventListener('visibilitychange', ()=>{
  // Back from WhatsApp: an order whose suppliers are all sent is saved now if it wasn't yet.
  if(isVisible() && state.account){ checkCommands(); heartbeat(); maybeFinishQueue(); liveStart(); }
  else liveStop();
});

/* ============ Live changes ============
   While the app is on screen it keeps one question open with the server: "anything new?" (GET
   signals). The server answers within about a second of a change (an order or item saved anywhere, a
   sign-in or sign-out, a Refresh or Sign Out for this phone, the security log, a message from Rico), or
   after 25 seconds with nothing new, and the app asks again; then only what changed is loaded. When
   the server cannot be reached the older checks run every 15 seconds instead (FALLBACK_POLL_MS). */
const live = {id:0, account:null, stop:null, n:null, kinds:{}, healthyAt:0, fails:0};
const liveHealthy = ()=> Date.now() - live.healthyAt < 40000;
const pause = ms=>new Promise(r=>setTimeout(r, ms));
function liveStart(){
  if(!state.account || !isVisible() || (live.stop && live.account === state.account)) return;
  liveStop();
  if(live.account !== state.account){ live.account = state.account; live.n = null; live.kinds = {}; live.healthyAt = 0; }
  const id = ++live.id, stop = new AbortController();
  live.stop = stop;
  liveLoop(id, stop.signal).finally(()=>{ if(live.id === id) live.stop = null; });
}
function liveStop(){ live.stop?.abort(); live.stop = null; live.healthyAt = 0; }
async function liveLoop(id, signal){
  const account = state.account;
  while(live.id === id && !signal.aborted && state.account === account && isVisible()){
    const started = Date.now();
    const r = await api(`signals?since=${live.n ?? -1}&wait=${live.n === null ? 0 : 25}`, {timeout:35000, signal, quiet:true});
    if(live.id !== id || signal.aborted || state.account !== account) return;
    const n = Number(r.data?.n), kinds = r.data?.kinds;
    if(!r.ok || !Number.isSafeInteger(n) || !kinds || typeof kinds !== 'object' || Array.isArray(kinds)){
      live.fails++; live.healthyAt = 0;
      await pause(Math.min(30000, 1000 * 2 ** Math.min(live.fails, 5)));
      continue;
    }
    live.fails = 0; live.healthyAt = Date.now();
    if(live.n !== null && n !== live.n) liveChanged(kinds, n < live.n);
    live.n = n; live.kinds = kinds;
    // An answer that came back at once with nothing new (something in between that does not wait):
    // never ask again in a tight loop.
    if(Date.now() - started < 1000) await pause(1000);
  }
}
/* A counter that went backwards (the server was reset) counts as every kind changing. */
function liveChanged(kinds, reset){
  const moved = k=> reset || Number(kinds[k] || 0) !== Number(live.kinds[k] || 0);
  if(moved('data')) refreshData('live');
  if(moved('draft')) syncSharedDraft();
  if(moved('devices')) checkCommands();
  if(moved('admin') && state.view === 'admin' && isRozha()) ['security','problems'].forEach(k=>adminFetch(k, true));
  if(moved('inbox')){ ricoRefreshInbox(); if(typeof notesLoad === 'function'){ notesLoad(); orderRequestsLoad(); } if(typeof messagesLoad === 'function') messagesLoad(); ricoSeenLoad(); }
  // Receipts and Transfers are read again only while a page that shows them is open; otherwise when
  // one opens (rrFreshen, tfFreshen). Whole lists for closed pages were most of the data traffic.
  if(moved('receipts') && rr.data){ if(rrShown()) rrLoad(true); else rr.stale = true; }
  // An open receipt camera picks up new suppliers at once (Rozh, 2026-12-17).
  if(moved('receipts') && typeof rcLiveRefresh === 'function') rcLiveRefresh();
  if(moved('receipts') && tf.data){ if(tfShown()) tfLoad(true); else tf.stale = true; if(typeof tfSessionPull === 'function') tfSessionPull(); }
  // Written pages taken on another device show here at once (Rozh, 2026-12-16).
  if(moved('receipts') && typeof tp !== 'undefined' && tp.ready) tpLoad(true);
  // New lists from Ricotta Restaurant (Check now, or Rico's own read) or Rico's state changed: the Stock
  // list reloads at once too.
  // New receipts or stock: the levels and the prices are worked out again.
  if(moved('receipts') || moved('data')){ if(state.view === 'levels') levelsLoad(); else if(!lv.loading) lv.data = null; }
  if(moved('receipts') && pw.data){ if(state.view === 'stock' && stockTab() !== 'stock') pricesLoad(); else pw.data = null; }
  if(moved('receipts') && stk.data && state.view === 'stock') stockLoad();   // opening Stock reloads it anyway
  // The stock items offered for linking (cached for the session where that exists) are read again too;
  // the items with their linked stock lines come back with 'data' (moved too when the lists change).
  if(moved('data') || moved('receipts')){ try{ if(typeof stockOptions !== 'undefined') stockOptions = null; }catch(_){} }
  if(moved('receipts') && state.view === 'record' && state.recordFilter === 'rico') rrLoadActivity();
}
window.addEventListener('online', ()=>liveStart());

/* ============ Connection status ============ */
function setApiHealth(online){
  const next = !!online && navigator.onLine;
  if(next === state.apiOnline) return;
  state.apiOnline = next;
  const el = document.getElementById('connectionStatus');
  if(el) el.hidden = next;
  updateTopbar();   // Offline takes room in the top bar: the screen's name makes way
  if(next) flushOutbox();
  offlineChanged();   // the line at the top, the grayed buttons, and a refresh once back
}
window.addEventListener('online', ()=>{ api('health'); });
/* A page that could not load asks once more when the connection is back. */
window.addEventListener('online', ()=>setTimeout(()=>{
  if(state.view === 'levels' && lv.failed) levelsLoad();
  if(state.view === 'stock'){ if(stk.failed) stockLoad(); if(pw.failed) pricesLoad(); }
  if((state.view === 'waste' || state.view === 'meals') && klog.failed) klLoad(true);
}, 600));
window.addEventListener('offline', ()=> setApiHealth(false));

/* ============ Session ============ */
/* An account's name written in the current language's script. */
/* A person's name: the one they set in Profile, else the standard one. */
function accountLabel(a){ return ['rozha','yunis','ahmad'].includes(a) ? (state.people?.[a]?.name || t('accountName')(a)) : ''; }
/* Who sent an order, in the reports: the account's name, or its id for any other account ('unknown': not recorded). */
function whoLabel(a){ return accountLabel(a) || (a && a !== 'unknown' ? String(a) : ''); }
/* Screens each account may open. The server sends the real list with every
   start (bootstrap.views) and checks every request; this copy only covers
   an offline start before that answer arrives. */
const ALL_ROLES = ['order','recipes','history','manage','catalog','record','assistant','send','exports','notify','receipts','transfers','waste'];
const ACCOUNT_VIEWS = {
  ahmad: ['recipes','settings'],
  rozha: ['recipes','order','assistant','history','manage','suppliers','itemsAdmin','units','levels','receipts','transfers','stock','waste','meals','record','admin','settings'],
  yunis: ['order','assistant','history','manage','suppliers','itemsAdmin','units','levels','record','settings']
};
const ACCOUNT_ROLES = {rozha:ALL_ROLES, yunis:ALL_ROLES.filter(r=>r!=='recipes' && r!=='waste'), ahmad:[]};
/* The screens of the tab bar, in order, for whoever is signed in. With four or fewer they are all
   tabs; with more, the first four are and the rest are under More. Rico's own tab (Rozh, 2026-12-23) comes
   first after them; the top bar's Ask opens his small chat. Settings is in the account sheet. */
// Recipes is Ahmad's screen: first for him, after the daily ones (Transfers) for everyone else.
// Recipes and Items (the recipe book's ingredients) are two tabs side by side; Stock (minibar) is Ahmad's
// own list of what is in Main Storage. The three come first for him.
const NAV_SCREENS = ['order','history','receipts','transfers','assistant','recipes','recipeItems','stock','waste','meals','manage','record','admin','minibar'];
const AHMAD_FIRST = ['recipes','recipeItems','minibar'];
const navScreens = ()=> (state.account === 'ahmad' ? [...AHMAD_FIRST,...NAV_SCREENS.filter(v=>!AHMAD_FIRST.includes(v))] : NAV_SCREENS).filter(v=>state.views.includes(v));
// The recipe book's screens (one recipe book, two tabs).
const recipeView = v=>v === 'recipes' || v === 'recipeItems';
const tabsFor = ()=>{ const l = navScreens().filter(v=>v !== 'assistant'); return l.length ? l.slice(0, 4) : ['order']; };
/* The page the app opens on (Settings, Rozh 2026-12-24). This device remembers it, so it is right from the first
   picture; the account's own settings confirm it, unless the person has already gone somewhere. */
let firstPageDue = false;
function openFirstPage(view){ if(typeof view === 'string' && view !== 'auto' && navScreens().includes(view)) state.view = view; }
/* Who is signed in (from the sign-in answer, the saved session or bootstrap). */
function applyAccount(a){
  const previousAccount=state.account;
  state.account = ['rozha','yunis','ahmad'].includes(a.account) ? a.account : null;
  // Food or Expenses stays as this person left it until they switch it (Rozh, 2026-12-22).
  if(state.account && previousAccount !== state.account){ state.orderKind = lget('orderKind:' + state.account) === 'expense' ? 'expense' : 'food'; state.orderTab = 'all'; }
  if(state.account === 'ahmad' && previousAccount !== 'ahmad')state.view='recipes';
  if(state.account && previousAccount !== state.account) firstPageDue = true;
  state.name = a.name || ({rozha:'Rozh', yunis:'Yunis', ahmad:'Ahmad'})[state.account] || '';
  const views = Array.isArray(a.views) && a.views.length ? a.views : (ACCOUNT_VIEWS[state.account] || []);
  // Items comes with Recipes, and Ahmad has his minibar Stock tab: both are screens of this app only.
  state.views = state.account ? [...new Set([...views, ...(views.includes('recipes') ? ['recipeItems'] : []), ...(state.account === 'ahmad' ? ['minibar'] : []), 'settings'])] : [];
  if(firstPageDue) openFirstPage(lget('firstPage:' + state.account));
  if(state.account && pendingMacWidget && pendingMacWidget !== 'report'){
    if(state.views.includes(pendingMacWidget)) state.view = pendingMacWidget;
    pendingMacWidget = null;
  }
  const roles = Array.isArray(a.roles) ? a.roles : (ACCOUNT_ROLES[state.account] || []);
  state.roles = state.account ? roles.filter(r=>ALL_ROLES.includes(r)) : [];
  state.tabs = tabsFor();
  if(!canOpen(state.view)) state.view = state.tabs[0] || 'order';
}
/* Loads everything this account needs from the server in one request. */
async function loadData(){
  const asked = Date.now(), r = await api('bootstrap');
  if(!r.ok || !r.data || !r.data.account) return false;
  lastLoadAt = Date.now();
  applyData(r.data);
  instantOverlay('catalog', asked); instantOverlay('history', asked);
  syncMacReport(r.data.history);
  if(pendingMacWidget === 'report'){
    pendingMacWidget = null;
    if(canOpen('history')){
      state.view = 'history';
      requestAnimationFrame(()=>{ if(state.account && state.view === 'history' && canOpen('history')) openReportSheet(); });
    }
  }
  state.offlineSince = null;
  offlineRead('bootstrap', lastLoadAt, false);
  // Kept on this phone so the app still opens with everything when there is no connection (Offline
  // access); signing out removes it. In IndexedDB: History can be bigger than localStorage allows.
  if(state.account === r.data.account){
    const account = state.account;
    offlineKeep(account, 'bootstrap', {...r.data, draft:null}).then(ok=>{ if(ok) lset('bootCache:' + account, null); });
  }
  return true;
}
/* The last data this phone loaded, when the server can't be reached at start (at most a week old). A
   copy from before this was kept in IndexedDB (localStorage, bootCache:) is still read once. */
async function loadBootCache(){
  const account = state.account;
  let c = await offlineCopy(account, 'bootstrap', 7 * 86400000);
  if(!c){ const old = lget('bootCache:' + account); c = old?.data ? {at:Number(old.at), data:old.data} : null; }
  if(state.account !== account || !c?.data || c.data.account !== account || !(Date.now() - Number(c.at) < 7 * 86400000)) return false;
  applyData(c.data);
  state.sharedDraft = null;   // the shared draft waits for the server; this phone's own draft is kept
  state.offlineSince = Number(c.at);
  offlineRead('bootstrap', c.at, true);
  return true;
}
function applyData(d){
  applyAccount(d);
  saveSessionAccount();
  state.suppliers = d.suppliers || [];
  state.items = d.items || [];
  state.expensesReady = d.expenses === true;
  state.units = (d.units && d.units.length) ? d.units : DEFAULT_UNITS;
  state.history = d.history || [];
  state.devices = d.devices || [];
  state.activity = d.activity || [];
  state.settings = d.settings && typeof d.settings === 'object' ? d.settings : {};
  if(state.account){ lset('firstPage:' + state.account, choice('startPage')); if(firstPageDue){ firstPageDue = false; openFirstPage(choice('startPage')); } }
  offlineOverlayData();   // changes made offline and not sent yet stay on the screen
  if(d.streak) streakArrived(d.streak);
  state.pins = Array.isArray(d.pins) ? d.pins : [];
  state.months = Array.isArray(d.months) ? d.months : [];
  state.nextWipe = d.nextWipe || null;
  applyFeatures();
  carryOverLocalSettings();
  ricoAutoStart();
  setTimeout(()=>{ maybeShowFilms(); if(state.account === 'rozha' && typeof minibarLoad === 'function') minibarLoad(); }, 800);
  state.sharedDraft = d.draft || null;
  if(typeof peopleApply === 'function') peopleApply(d.people);
  ricoSetInbox(d.inbox || []);
  paintStreakChip(false);
  // Notes pinned on this screen and order requests waiting for this person (rico-people.js).
  if(typeof notesLoad === 'function'){ notesLoad(); orderRequestsLoad(); setTimeout(orderLinkOpen, 400); } if(typeof messagesLoad === 'function') messagesLoad();
}
/* Keeps the saved session's name current, so an offline start shows the
   right person. */
function saveSessionAccount(){
  const s = apiSession();
  if(s) lset('apiSession', {...s, account:state.account, name:state.name, views:state.views, roles:state.roles});
}

/* ============ Desktop installation ============ */
let deferredInstallPrompt = null;
let installPromptDismissed = false;
function isStandaloneApp(){
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
}
function removeInstallPrompt(){ document.getElementById('installPrompt')?.remove(); }
function syncInstallPrompt(){
  removeInstallPrompt();
  if(!deferredInstallPrompt || installPromptDismissed || isStandaloneApp() || !matchMedia('(min-width:960px) and (pointer:fine)').matches) return;
  const card=document.createElement('aside');
  card.id='installPrompt'; card.className='install-prompt'; card.setAttribute('aria-label',t('installTitle'));
  card.innerHTML=`<img class="install-prompt-icon" src="install-icon.webp" width="48" height="48" loading="lazy" decoding="async" alt=""><div class="install-prompt-copy"><div class="install-prompt-title">${esc(t('installTitle'))}</div><div class="install-prompt-sub">${esc(t('installSub'))}</div><div class="install-prompt-actions"><button type="button" class="btn btn-ghost" id="installLaterBtn">${esc(t('installLater'))}</button><button type="button" class="btn btn-primary" id="installAppBtn">${esc(t('installAction'))}</button></div></div>`;
  document.body.appendChild(card);
  document.getElementById('installLaterBtn').onclick=()=>{ installPromptDismissed=true; removeInstallPrompt(); };
  document.getElementById('installAppBtn').onclick=async()=>{
    const prompt=deferredInstallPrompt;
    deferredInstallPrompt=null; removeInstallPrompt();
    if(!prompt) return;
    await prompt.prompt();
    const choice=await prompt.userChoice;
    if(choice?.outcome!=='accepted') installPromptDismissed=true;
  };
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault(); deferredInstallPrompt=event;
  setTimeout(syncInstallPrompt,1200);
});
window.addEventListener('appinstalled',()=>{
  deferredInstallPrompt=null; installPromptDismissed=true; removeInstallPrompt(); toast(t('installComplete'));
});
document.addEventListener('dblclick',event=>event.preventDefault(),{passive:false});
/* Clears this device's sign-in and returns to the PIN pad. */
function signOut(reason, {preserveSession = false} = {}){
  if(!preserveSession) postMacReport(null);
  recipeReset(); minibarReset(); rrReset(); tfReset();
  stockReset();
  liveStop();
  if(state.account){
    // The kitchen's data does not stay on a signed-out phone (its orders and kept changes wait in the outbox).
    lset('bootCache:' + state.account, null);
    if(typeof offlineForget === 'function') offlineForget(state.account);
    for(const k of [...(typeof offlineReads === 'undefined' ? [] : offlineReads.keys())]) if(k.startsWith(state.account + '|')) offlineReads.delete(k);
    lset('rrCopy:' + state.account, null); lset('tfCopy:' + state.account, null); lset('photoLinks:' + state.account, null);
  }
  resetSharedDraft(); state.sharedDraft=null;
  if(typeof snState !== 'undefined'){ snState.mine = []; snState.sent = []; orq.incoming = []; orq.outgoing = []; phoneState.data = null; document.getElementById('screenNotes')?.remove(); }
  ricoReset();
  if(!preserveSession) clearApiSession();
  forcedRefreshOpen = false;
  state.account = null; state.name = ''; state.views = []; state.roles = []; state.adminPage = null; state.tabs = tabsFor();
  state.suppliers = []; state.items = []; state.units = []; state.history = [];
  state.activity = []; state.devices = []; state.settings = {};
  state.streak = null; state.pins = []; state.months = [];
  try{ updateAppBadge(); }catch(_){}
  viewMemory.clear(); tabMemory.clear(); resetAdmin();
  state.catalogQuery='';state.cart = {}; state.search = ''; state.orderTab = 'all'; state.itemFormSupplierId = null;
  ricoSuggestion.data = null; ricoSuggestion.at = 0;
  stopStepHold(); rowPress?.cancel();
  state.pinBuffer = ''; state.view = 'order'; state.queue = null;
  finishingQueue = null;
  state.pinError = reason ? 'session' : '';
  state.sessionMsg = reason || '';
  dismissAllModals();
  closeSelSheet(); closeContextMenu();
  if(typeof spotClose === 'function') spotClose(true);   // search shows the old account's items and orders: it goes at once
  document.getElementById('toast')?.remove(); clearTimeout(toastTimer);
  document.getElementById('welcome')?.remove();
  closeLangMenu();
  render();
}
/* A second tab can sign in or out while this tab still has the old account
   mounted. Clear that workspace without removing the second tab's session. */
function handleSessionStorage(event){
  if(!state.account || (event.key !== LS_PREFIX+'apiSession' && event.key !== null)) return;
  if(switching) return;
  let before = null, after = null;
  try{ before = JSON.parse(event.oldValue || 'null')?.token || null; }catch(_){}
  try{ after = JSON.parse(event.newValue || 'null')?.token || null; }catch(_){}
  if(event.key !== null && before === after) return;
  persistCartDraft();
  if(after && lget('accountSwitch') === after){ location.reload(); return; }   // the account was switched in another tab: this one follows
  signOut(t('sessionEnded'), {preserveSession: true});
}
window.addEventListener('storage', handleSessionStorage);
/* ---------- Switching accounts (Rozh, 2026-12-24) ----------
   Another account that already signed in here opens without its PIN. The app starts again as that account,
   with the loading screen, so nothing of the one before stays in memory. What each account had open (its
   order, drafts, kept changes) is saved under its own name and is there when it comes back. */
let switching = false;
async function switchAccount(to){
  if(switching) return;
  if(!navigator.onLine){ toast(t('acOffline'), 'warn'); return; }
  switching = true;
  const from = apiSession(), name = accountLabel(to.session.account);
  let gone = false;
  try{
    const r = await keptCall(to, 'people');
    if(r.status === 401){
      // A new PIN or Admin ended that sign-in: it needs its PIN again.
      keepAccounts(keptAccounts().filter(k=>k.session.account !== to.session.account));
      gone = true;
      return;
    }
    if(!r.ok || !(await pushLeave())){ toast(t('acFailed'), 'error'); return; }
    if(typeof ricoFlushDelete === 'function') await ricoFlushDelete();
    if(!from || !apiSessionMatches(from) || state.account !== from.account) return;
    persistCartDraft(); postMacReport(null);
    const back = {session:lget('apiSession'), deviceId:lget('deviceId')};
    if(!keepAccounts([...keptAccounts().filter(k=>k.session.account !== to.session.account), back])){ toast(t('acFailed'), 'error'); return; }
    lset('accountSwitch', to.session.token);
    lset('deviceId', to.deviceId); lset('apiSession', to.session);
    location.reload();
    return new Promise(()=>{});   // the page is on its way out
  }finally{
    switching = false;
    if(gone){ toast(t('acAgain')(name), 'warn'); openAddAccount(); }
    else if(pushStatus.supported) void resyncPush();
  }
}
async function removeKept(id){
  const k = keptAccounts().find(x=>x.session.account === id);
  keepAccounts(keptAccounts().filter(x=>x.session.account !== id));
  if(k) await keptCall(k, 'logout', 'POST', {});
}
function openAddAccount(){
  showFormModal({
    title:esc(t('acAdd')),
    bodyHtml:`<p class="modal-msg">${esc(t('acAddHint'))}</p><div class="field"><label for="acPin">${esc(t('acPin'))}</label><input id="acPin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" class="pf-pin"></div>`,
    okLabel:t('acSignIn'),
    onSubmit:async ()=>{
      const pin = document.getElementById('acPin')?.value || '';
      if(!/^\d{6}$/.test(pin)) return {error:t('pfPinSix')};
      if(!navigator.onLine) return {error:t('acOffline')};
      const me = state.account, r = await apiLoginMore(pin);
      if(r.error) return {error:r.error === 'cancelled' ? '' : t({wrong:'acWrong', locked:'pfPinTooMany', verification:'securityCheckFailed'}[r.error] || 'acFailed')};
      if(state.account !== me || r.kept.session.account === me){
        void keptCall(r.kept, 'logout', 'POST', {});
        return {error:t('acSame')(accountLabel(me))};
      }
      await removeKept(r.kept.session.account);
      if(!keepAccounts([...keptAccounts(), r.kept])){ void keptCall(r.kept, 'logout', 'POST', {}); return {error:t('acFailed')}; }
      setTimeout(()=>switchAccount(r.kept), 0);
      return {};
    },
  });
  const pin = document.getElementById('acPin');
  pin?.addEventListener('input', ()=>{ pin.value = foldText(pin.value).replace(/\D/g, '').slice(0, 6); });
}
const signOutLabel = ()=>t(keptAccounts().length ? 'acSignOutAll' : 'logout');
/* The people signed in on this device, in the account menu. */
function renderAccountRows(){
  const kept = keptAccounts();
  return `<div class="sheet-group acct-group">
    ${kept.map(({session:{account:a}})=>`<div class="sheet-row acct-line"><button type="button" class="acct-go" data-account-switch="${esc(a)}"><span class="acct-face" data-pav="${esc(a)}" aria-hidden="true">${avatarInner(a)}</span><span class="acct-who"><b dir="auto">${esc(accountLabel(a))}</b><small dir="auto">${esc(personRole(a))}</small></span></button><button type="button" class="acct-x" data-account-remove="${esc(a)}" aria-label="${esc(t('acRemove')(accountLabel(a)))}">${ICON_CLOSE_SM}</button></div>`).join('')}
    ${kept.length < 2 ? `<button type="button" class="sheet-row" id="accountAdd">${ICON_PLUS}<span>${esc(t('acAdd'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>` : ''}</div>`;
}
/* Sign Out signs out straight away (no question first): the PIN brings everything back. With more than one
   account here it signs out all of them, so nobody is left open on the device. */
async function doLogout(){
  if(typeof ricoFlushDelete === 'function') await ricoFlushDelete();   // a chat just deleted (Undo still showing) is deleted first
  const reply=await api('logout',{method:'POST'});
  if(reply.ok || reply.status===401){
    const kept = keptAccounts();
    keepAccounts([]);
    kept.forEach(k=>void keptCall(k, 'logout', 'POST', {}));
    signOut();
  }
  else toast(t('saveFailed'), 'error');
}
/* Refresh buttons: the arrows turn while the refresh runs (at least one full turn, so it reads as
   a refresh even when the answer is instant). The screen may be drawn again meanwhile, so the
   button is found again by its id. */
async function spinRefresh(btn, run){
  if(btn.classList.contains('refreshing')) return;
  const id = btn.id, started = performance.now();
  btn.classList.add('refreshing'); haptic('light');
  try{ await run(); }
  finally{
    const again = (id && document.getElementById(id)) || btn;
    again.classList.add('refreshing');
    setTimeout(()=>{ again.classList.remove('refreshing'); }, Math.max(0, 750 - (performance.now() - started)));
  }
}
/* Called by storage.js when the server rejects this device's session. */
function onSessionExpired(){
  if(state.account) signOut(t('sessionEnded'));
}

/* ============ Boot ============ */
let loadedOk = false, lastLoadAt = 0, refreshBusy = false, refreshWaiting = false, refreshAgain = false;
/* Orders, items and suppliers saved on the other phone show up here too: at once through Live changes
   ('live'), when the app comes back on screen (force), and every 20 seconds while the live connection is
   down (every 2 minutes as a safety net while it is up). A popup, a picker or typing is never
   interrupted: the screen is redrawn after it. */
const REFRESH_MS = 20000;
const refreshBlocked = () => !!document.querySelector('#modalRoot .modal-overlay:not(.closing), .sel-sheet:not(.out), .pad-sheet:not(.out), .ctx-layer') || document.getElementById('langLayer')
  || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
async function refreshData(force){
  if(refreshBusy){ if(force === 'live') refreshAgain = true; return; }
  if(!state.account || !loadedOk || !isVisible() || !navigator.onLine) return;
  const gap = force === 'live' ? 0 : force ? 15000 : liveHealthy() ? SAFETY_POLL_MS : REFRESH_MS;
  if(Date.now() - lastLoadAt < gap) return;
  refreshBusy = true;
  try{
    // A change to what this person may open or do (Admin, Access) redraws the screen too.
    const shown = () => JSON.stringify([state.history, state.items, state.suppliers, state.units, state.account, state.views, state.roles]);
    const before = shown();
    if(await loadData() && shown() !== before) refreshWaiting = true;
  }finally{ refreshBusy = false; }
  repaintAfterRefresh();
  // A change that arrived while this load was under way is loaded too.
  if(refreshAgain){ refreshAgain = false; refreshData('live'); }
}
let repaintTimer = 0;
function repaintAfterRefresh(){
  clearTimeout(repaintTimer);
  if(!refreshWaiting || !state.account) return;
  if(refreshBlocked()){ repaintTimer = setTimeout(repaintAfterRefresh, 3000); return; }
  refreshWaiting = false;
  render();
}
setInterval(()=>refreshData(false), 5000);
document.addEventListener('visibilitychange', ()=>refreshData(true));
/* Offline at start-up: show what we can, say so, and keep trying quietly. */
function retryLoad(){
  // A kept copy says so in the line at the top of the screen; with none, a short message.
  if(!state.offlineSince) toast(t('loadFailed'), 'warn', {ms:4200});
  const timer = setInterval(async ()=>{
    if(!state.account || loadedOk){ clearInterval(timer); return; }
    if(!isVisible() || !navigator.onLine) return;
    await retryStartLoad();
  }, 10000);
}
/* The start-up data, read again once the server can be reached (the timer above, or back online). */
let startRetry = null;
function retryStartLoad(){
  return startRetry ||= (async ()=>{
    try{ if(!loadedOk && await loadData()){ loadedOk = true; restoreCartDraft(); restoreQueue(); render(); maybeFinishQueue(); } }
    finally{ startRetry = null; }
  })();
}
/* Back online (offline.js): the start-up data comes again first. */
async function offlineReloadStart(){
  if(!state.account) return;
  if(!loadedOk) await retryStartLoad();
  else await refreshData('live');
}
async function boot(){
  // GitHub Pages cannot set frame-ancestors headers. Refuse to expose the sign-in UI in a frame.
  if(window.top!==window.self){
    document.getElementById('app').textContent='Open Ricotta directly to sign in.';
    hideSplash(0);return;
  }
  try{
    state.deviceId = ensureDeviceId();
    lset('faceIdKeys',null); lset('showTransfers',null); lset('stockItems',null);   // settings from older versions
    const savedLang = lget('lang');
    state.lang = LANGS.includes(savedLang) ? savedLang : 'en';
    const session = apiSession();
    if(session && (['rozha','yunis','ahmad'].includes(session.account))){
      applyAccount(session);
      loadedOk = await loadData();
      if(!loadedOk && !apiSession()) state.account = null;   // the session was rejected
      // Offline: open with what this phone saved last time; the real data replaces it once it loads.
      else if(!loadedOk && await loadBootCache()){ restoreCartDraft(); restoreQueue(); }
      // Load the saved local draft only after the catalog is available, keeping
      // it intact if the app starts while offline and needs to retry loading.
      if(loadedOk){ restoreCartDraft(); restoreQueue(); }
    } else if(session){
      clearApiSession();   // a sign-in from before the two accounts: sign in again
    }
    document.documentElement.classList.toggle('offline', appOffline());
    render();
  }catch(e){
    // Whatever goes wrong while starting, the loading screen never stays up: the app says so and offers Refresh.
    console.error('start failed', e);
    try{ showStartFailure(); }catch(_){ /* the loading screen still lifts */ }
    hideSplash(0);
    return;
  }
  hideSplash();
  if(state.account){ heartbeat(); checkCommands(); maybeFinishQueue(); liveStart(); }
  if(state.account && !loadedOk) retryLoad();
  // Notifications: register the service worker, read this device's status, and
  // handle being launched from a notification tap.
  initPush().then(()=>{
    // Subscription discovery must not rebuild a 179-item order list (or reset a PIN being typed).
    const banner=document.querySelector('.push-banner');
    if(state.account && (pushBannerMode() || banner)) render();
    handleLaunchIntent();
  });
  scanIconStart();
}
/* Opened from the Scan icon: straight to the receipt camera. It keeps trying for two minutes, so it
   still opens after signing in (a new Home Screen icon starts signed out) or over a popup such as
   What's new, and again each time the icon brings the app back after a while away. */
function scanIconStart(){
  if(!window.RICOTTA_SCAN) return;
  let until = 0, timer = 0;
  const tick = ()=>{
    clearTimeout(timer);
    if(Date.now() > until) return;
    if(state.account && canOpen('receipts') && typeof rcOpen === 'function'){
      until = 0;
      if(!document.querySelector('.rc-cam')) rcOpen();
      return;
    }
    timer = setTimeout(tick, 400);
  };
  const want = delay=>{ until = Date.now() + 120000; clearTimeout(timer); timer = setTimeout(tick, delay); };
  want(350);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', ()=>{
    if(document.hidden){ hiddenAt = Date.now(); return; }
    if(hiddenAt && Date.now() - hiddenAt > 20000) want(250);
  });
}
function showStartFailure(){
  const app = document.getElementById('app');
  const say = (key, fallback)=>{ try{ return t(key) || fallback; }catch(e){ return fallback; } };
  app.dataset.screen = 'error';
  app.innerHTML = `<div class="start-failed" role="alert"><b>${esc(say('startFailedTitle', 'Ricotta could not open'))}</b><p>${esc(say('startFailedText', 'Something went wrong while starting. Refresh to try again.'))}</p><button type="button" class="btn btn-primary" id="startReload">${ICON_REFRESH}<span>${esc(say('refreshNow', 'Refresh'))}</span></button></div>`;
  document.getElementById('startReload').onclick = e=>{ e.currentTarget.classList.add('refreshing'); hardReload(); };
}
/* The branded loading screen lives in index.html so it shows instantly.
   It lifts away once the first real screen is on the page and style.css is
   in. A brief minimum lets the wordmark finish its wipe on a fast start. */
function cssReady(){
  if(window.__cssReady || getComputedStyle(document.documentElement).getPropertyValue('--bg')) return Promise.resolve();
  return new Promise(res=>{
    document.addEventListener('cssready', res, {once:true});
    setTimeout(res, 4000);   // never keep the app hidden because of a slow stylesheet
  });
}
async function hideSplash(minShown = 560){
  const el = document.getElementById('splash');
  if(!el || el.dataset.state === 'leaving') return;
  await cssReady();
  // The Mac app shows its own see-through loading screen over this one, so there is nothing to wait for.
  if(reducedMotion() || macShell() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) minShown=0;
  const wait = Math.max(0, minShown - (performance.now() - (window.__splashStart || 0)));
  if(wait) await new Promise(r=>setTimeout(r, wait));
  if(!el.isConnected || el.dataset.state === 'leaving') return;
  el.dataset.state = 'leaving';
  document.documentElement.classList.remove('booting');
  syncAppearance();
  let gone = false;
  const done = ()=>{ if(gone) return; gone = true; el.remove(); };
  el.addEventListener('animationend', e=>{ if(e.target === el) done(); });
  setTimeout(done, 1400);   // safety net
}
/* Ricotta in Apple Maps (the sign-in's Directions). */
const RICOTTA_DIRECTIONS = 'https://maps.apple/p/RvAJw2GV9jAvf_';
const ICON_OUT = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>`;
const mapDirections = cls=>`<a class="map-directions ${cls}" href="${RICOTTA_DIRECTIONS}" target="_blank" rel="noopener">${esc(t('directions'))}${ICON_OUT}</a>`;

/* After a PIN sign-in the sign-in's ring grows into green northern lights (sign-in.js) and "Welcome back, Yunis"
   stands on them, with a bar that fills while the workspace loads; then it fades and the app rises into place.
   The earlier Welcome, with Rico waving, is kept in git: tag snapshot-2026-10-26-rico-welcome. */
let welcomeShownAt = 0;
function showWelcome(name){
  document.getElementById('welcome')?.remove();
  const el = document.createElement('div');
  el.id = 'welcome'; el.className = 'welcome welcome-hero'; el.setAttribute('role','status');
  el.innerHTML = `<span class="sr-only">${esc(t('welcomeName')(name))}</span>
    <div class="welcome-text" aria-hidden="true">
      <p class="welcome-line">${esc(t('welcomeBackLine'))}</p>
      <p class="welcome-name" dir="auto">${esc(name)}</p>
      <div class="welcome-bar"><i></i></div>
      <p class="welcome-sub">${esc(t('welcomeOpening'))}</p>
    </div>`;
  signSky.welcome();
  document.body.appendChild(el);
  welcomeShownAt = performance.now();
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('filling')));
  syncAppearance();
}
async function hideWelcome(minShown = 2200){
  const el = document.getElementById('welcome');
  if(!el || el.classList.contains('leaving')) return;
  const still = reducedMotion();
  if(still) minShown = 0;
  const wait = Math.max(0, minShown - (performance.now() - welcomeShownAt));
  await new Promise(r=>setTimeout(r, wait));
  el.classList.add('done');   // the bar fills the last bit
  await new Promise(r=>setTimeout(r, still ? 0 : 240));
  el.classList.add('leaving'); signSky.leave();
  if(!still) document.querySelector('.content')?.animate?.([{opacity:0, transform:'translateY(16px)'}, {opacity:1, transform:'none'}], {duration:600, easing:'cubic-bezier(.2,.8,.2,1)'});
  setTimeout(()=>{ el.remove(); syncAppearance(); }, still ? 0 : 640);
}

function applyLangClasses(){
  const rtl = isRtl();
  document.body.classList.toggle('lang-ku', state.lang === 'ku');
  document.body.classList.toggle('lang-ar', state.lang === 'ar');
  document.documentElement.classList.toggle('rtl', rtl);
  document.documentElement.lang = ({en:'en', ku:'ckb', ar:'ar'})[state.lang];
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
}

// Animate only the surface that changed. Cancelling an earlier response keeps
// rapid taps responsive, without queuing animations or rebuilding controls.
const uiMotion = new WeakMap();
function animateUi(element, frames, duration=220){
  if(!element || !element.animate) return;
  uiMotion.get(element)?.cancel();
  if(reducedMotion()) return;
  const animation=element.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.2,1)'});
  uiMotion.set(element,animation);
}

/* ============ Render dispatch ============ */
// Keep the navigation shell mounted for route changes. Page changes animate
// through goView; quantity, search and supplier interactions have smaller
// update paths that never rebuild the page.
/* Each screen keeps its search and its place while you visit another one, and each supplier tab on
   Order keeps its place too (for this session; signing out forgets them). */
const viewMemory = new Map(), tabMemory = new Map();
const RENDERERS = {
  order:[()=>renderOrder(),()=>attachOrderEvents()], queue:[()=>renderQueue(),()=>attachQueueEvents()],
  history:[()=>renderHistory(),()=>attachHistoryEvents()], suppliers:[()=>renderSuppliers(),()=>attachSupplierEvents()],
  itemsAdmin:[()=>renderItemsAdmin(),()=>attachItemEvents()], units:[()=>renderUnits(),()=>attachUnitEvents()],
  record:[()=>renderRecord(),()=>attachRecordEvents()], admin:[()=>renderAdmin(),()=>attachAdminEvents()],
  manage:[()=>renderItemsAdmin(),()=>attachItemEvents()],
  settings:[()=>renderSettings(),()=>attachSettingsEvents()], assistant:[()=>renderAssistant(),()=>attachAssistantEvents()],
  receipts:[()=>renderReceipts(),()=>attachReceiptsEvents()],
  transfers:[()=>renderTransfers(),()=>attachTransfersEvents()],
  recipes:[()=>renderRecipes(),()=>attachRecipeEvents()], recipeItems:[()=>renderRecipes(),()=>attachRecipeEvents()],
  waste:[()=>renderKitchenLog('waste'),()=>attachKitchenLog('waste')], meals:[()=>renderKitchenLog('meal'),()=>attachKitchenLog('meal')],
  minibar:[()=>renderMinibar(),()=>attachMinibarEvents()], levels:[()=>renderLevels(),()=>attachLevels()],
  stock:[()=>renderStock(),()=>attachStockEvents()], news:[()=>renderWhatsNew(),()=>attachWhatsNew()]
};
const shellKey = ()=>[state.account, state.lang, state.tabs.join(','), state.views.join(',')].join('|');
/* One screen's page, without its events (render() attaches them). */
function pageHtml(view){
  const draw = (RENDERERS[view] || RENDERERS.order)[0];
  // Rico has his own header, and an Admin page its own (with Admin's back button).
  return `${['assistant','news','admin'].includes(view) ||  (view === 'receipts' && ['view','edit'].includes(rr.page)) || (view === 'transfers' && tf.page === 'view') ? '' : renderPageHeading()}${offlineNoteHtml(view)}${view === 'order' ? renderPushBanner() : ''}${managedView(view)?renderManageNav():''}${draw()}`;
}
/* A neighbouring screen drawn for a swipe preview: the screens read state.view while they draw, so it
   is set to that screen for the moment (with its own remembered search) and put back. */
function peekHtml(view){
  const was = {view:state.view, query:state.catalogQuery};
  state.view = view; state.catalogQuery = viewMemory.get(view)?.query || '';
  try{ return pageHtml(view); }
  catch(e){ console.warn('swipe preview', e); return ''; }
  finally{ state.view = was.view; state.catalogQuery = was.query; }
}
function render(){
  qdSync();
  document.getElementById('stkTip')?.remove();
  if(!state.account || state.view !== 'news') stopNewsPage();
  if(!state.account || state.view !== 'admin' || state.adminPage !== 'countdown') leaveCountdownAdmin();
  applyLangClasses();
  applyPrefs();
  // On a computer Rico takes the whole window: his chats replace the app's tabs (see style.css).
  const html = document.documentElement;
  html.classList.toggle('rico-mode', !!state.account && state.view === 'assistant');
  if(!html.classList.contains('rico-mode')) html.classList.remove('ask-session');
  // Opened from the small chat (ask-session) the app's own sidebar stays; his sidebar comes only with his tab.
  const ownWas = html.classList.contains('rico-own'), own = html.classList.contains('rico-mode') && !html.classList.contains('ask-session');
  html.classList.toggle('rico-own', own);
  // His chats slide in once, when Rico opens; a redraw never plays it again.
  if(!ownWas && own){ html.classList.add('rico-enter'); setTimeout(()=>html.classList.remove('rico-enter'), 400); }
  syncAppearance();
  const app = document.getElementById('app');
  if(!state.account){
    app.classList.toggle('static-update', app.dataset.screen === 'login');
    app.dataset.shell = ''; app.dataset.screen = 'login';
    app.innerHTML = renderLogin(); attachLoginEvents(); syncInstallPrompt(); return;
  }
  if(signSky.phase === 'open' || signSky.phase === 'pin') signSky.remove();   // signed in from another tab: no welcome
  if(!canOpen(state.view)) state.view = state.tabs[0] || 'order';
  const attach = (RENDERERS[state.view] || RENDERERS.order)[1];
  const content = pageHtml(state.view);
  // The shell (top bar and tab bar) stays mounted while the account, its tabs
  // and the language stay the same.
  const keepShell = app.dataset.shell === shellKey() && app.querySelector('.content');
  // Redrawing the same screen keeps your place: lists refill a moment later, and without this the page
  // would shrink for that moment and snap to the top (very visible on a phone with the keyboard up).
  const sameView = keepShell && app.dataset.screen === state.view;
  const keepReportFocus = sameView && state.view === 'history' && document.activeElement?.id === 'reportOpen';
  const box0 = scrollBox(), keepTop = sameView ? box0.scrollTop : null;
  if(sameView) app.querySelector('.content').style.minHeight = app.querySelector('.content').scrollHeight + 'px';
  if(keepShell){
    app.querySelector('.content').innerHTML = content;
    const stack = app.querySelector('.bottom-stack');
    stack.querySelector('.bottom-bar')?.remove();
    stack.querySelector('.rico-composer')?.remove();
    if(state.view === 'order') stack.insertAdjacentHTML('afterbegin', renderOrderBottomBar());
    if(state.view === 'assistant') stack.insertAdjacentHTML('afterbegin', renderRicoComposer());
    markActiveNav();
  }else{
    app.innerHTML = `${renderTopbar()}<main class="content" id="mainContent">${content}</main>
      <div class="bottom-stack">${state.view==='order'?renderOrderBottomBar():''}${state.view==='assistant'?renderRicoComposer():''}<div class="nav-row">${renderBottomNav()}<button type="button" class="to-top" id="toTopBtn" aria-label="${esc(t('backToTop'))}" aria-hidden="true" tabindex="-1">${ICON_TO_TOP}</button></div></div>`;
    attachShellEvents();
  }
  app.classList.remove('static-update');
  macRailSync();
  app.dataset.shell = shellKey(); app.dataset.screen = state.view;
  syncRicoSide();   // Rico's own sidebar sits in the shell, beside the app's (never inside the sliding page)
  syncRicoTopbar(); // and on a phone his own top bar takes the app's top bar's place
  attachContentEvents();
  attach(); if(typeof tfPaperSync === 'function') tfPaperSync(); if(typeof ricoMinSync === 'function') ricoMinSync();
  if(keepReportFocus) document.getElementById('reportOpen')?.focus({preventScroll:true});
  rrSyncWatchPlacement();
  if(state.view !== 'assistant') document.body.classList.remove('rico-composing');
  updateRicoBadge();
  syncNavCounts();
  // What adds to the page comes before what measures it, so the new page is laid out once here, not
  // again after each addition.
  enhanceSelects();
  enhanceSegments();
  placeNavIndicator();
  if(keepTop !== null){
    const box = scrollBox(); box.scrollTop = keepTop;
    requestAnimationFrame(()=>{ app.querySelector('.content')?.style.removeProperty('min-height'); box.scrollTop = keepTop; });
  }
  pageSky.sync();
  updateTopbar();
  paintToTop();
  paintStreakChip(false);
  syncInstallPrompt();
  if(sameView) glide?.shape?.again();   // drawn again on its way in: the new rows carry on where the old ones were
}

/* Rico in the top bar: a green pill with his sparkle and his name, that opens his screen. A red dot
   while he has written first or an order is late (checked every minute); the pill itself stays green. */
function updateRicoBadge(){
  const btn = document.getElementById('ricoTopBtn');
  if(!btn) return;
  const unread = ricoUnread();
  const dot = btn.querySelector('.rico-badge'); dot.hidden = !unread;
  badgePop(dot, 'rico', unread);
  btn.setAttribute('aria-label', unread ? t('ricoNavUnread') : t('ricoName'));
}
setInterval(()=>{ if(state.account && isVisible()) updateRicoBadge(); }, 60000);
/* Rico answers what just happened: the pill gives one small bounce and its sparkle a quick turn (a small
   dip when the order was cleared). Calling it again restarts the motion from the start. */

/* ============ Navigation ============
   Phones: up to four tabs (Order, History, Manage, Record, Admin, whichever this person may
   open); with more than four, the rest are under More. Computers: a sidebar with every screen. Rico
   opens from the top bar and Settings from the account sheet. A lens glides to the current tab, the
   page can be swiped between the tabs, and the bar shrinks to its icons while you scroll down. */
const VIEW_LABEL_KEYS = {recipes:'recipesTitle', recipeItems:'recipe_tabItems', minibar:'mb_tab',receipts:'rrTitle', transfers:'tfTitle', stock:'stockTitle', waste:'waste', meals:'meals', manage:'manage',order:'order', assistant:'ricoName', history:'history', suppliers:'suppliers', itemsAdmin:'items', units:'units', levels:'levels', record:'record', admin:'adminTitle', settings:'settings', queue:'sendQueueTitle', news:'whatsNew'};
function viewLabel(id){ return t(VIEW_LABEL_KEYS[id] || 'order'); }
/* Read on every render and tap: window.innerWidth makes the browser finish laying out the page first
   (the new page, before it is drawn), so the width is kept and read again only when it changes. */
let viewportWidth = window.innerWidth;
addEventListener('resize', ()=>{ viewportWidth = window.innerWidth; }, {passive:true});
function isPhoneLayout(){ return viewportWidth < 960; }
/* What scrolls: the screen's content inside the app frame (Home Screen app
   on a phone, see boot.js), otherwise the page itself. */
function inAppFrame(){ return document.documentElement.classList.contains('app-shell') && isPhoneLayout(); }
function scrollBox(){ return (inAppFrame() && document.querySelector('.content')) || document.scrollingElement || document.documentElement; }
/* Every screen in tab-bar order: the tabs first, then the rest. */
function navOrder(){ return [...state.tabs, ...state.views.filter(v=>!state.tabs.includes(v))]; }
const managedView=v=>['manage','itemsAdmin','suppliers','units','levels'].includes(v);
const moreViews=()=>navScreens().filter(v=>!state.tabs.includes(v));
/* Is this screen reached through More? (One screen left over is a tab itself.) */
const underMore=v=>{const m=moreViews();return m.length>1&&m.includes(v);};
const mainView=v=>managedView(v)?'manage':v;
function viewIndex(v){ const i = navOrder().indexOf(v); return i >= 0 ? i : navOrder().length; }
/* Rozh chose (2026-11-03) to keep every animation even when a phone has Reduce Motion on, so the app
   moves the same way everywhere. Kept as one switch in case that changes. */
const reducedMotion = ()=> window.__ricottaStillForTests === true;   // only the automated screen tests set this

/* A red count on Receipts and Transfers for what is waiting for a person (to approve, or that went wrong),
   like an iPhone app's badge. It counts only what this phone already has loaded. */
function navCount(id){
  try{
    const waiting = r=>r.status === 'review' || (r.status === 'problem' && r.mode !== 'practice' && !/^Practice run/.test(r.problem || ''));
    if(id === 'receipts' && typeof rr !== 'undefined') return (rr.data?.receipts || []).filter(waiting).length;
    if(id === 'transfers' && typeof tf !== 'undefined') return (tf.data?.transfers || []).filter(waiting).length;
  }catch{ /* not loaded yet */ }
  return 0;
}
function syncNavCounts(){
  document.querySelectorAll('.bottomnav .navbtn[data-view]').forEach(b=>{
    const n = navCount(b.dataset.view);
    let el = b.querySelector('.nav-count');
    if(!n){ el?.remove(); badgeSeen[b.dataset.view] = 0; return; }
    if(!el){ el = document.createElement('b'); el.className = 'nav-count'; b.appendChild(el); }
    el.textContent = n > 99 ? '99+' : String(n);
    el.setAttribute('aria-label', t('waitingCount')(n));
    badgePop(el, b.dataset.view, n);
  });
}
function renderBottomNav(){
  const button=id=>`<button type="button" class="navbtn" data-view="${id}">${NAV_ICONS[id]||ICON_MORE}${NAV_FILL[id] || ''}<span>${esc(viewLabel(id))}</span></button>`;
  // One screen left over is a tab itself: a More with a single line in it would only be an extra tap.
  const rest = moreViews(), more = rest.length > 1 ? rest : [], last = rest.length === 1 ? rest : [];
  // On a computer the tab bar is the sidebar, with the ricotta mark at its top. More exists only when
  // there are more than four screens.
  return `<nav class="bottomnav" style="--n:${state.tabs.length + (rest.length ? 1 : 0)}" aria-label="${esc(t('workspaceLabel'))}"><div class="brand nav-brand" aria-hidden="true"><span class="brand-mark">${'ricotta'}</span><span class="dot"></span></div><button type="button" class="side-toggle side-fold" data-side-toggle aria-label="${esc(t(sideFolded() ? 'sideShow' : 'sideHide'))}" title="${esc(t(sideFolded() ? 'sideShow' : 'sideHide'))} (${sideKeysText()})">${ICON_SIDE_CHEV}</button><span class="nav-indicator" aria-hidden="true"></span>${[...state.tabs, ...last].map(button).join('')}${more.length ? `<button type="button" class="navbtn nav-more-btn" id="navMoreBtn" aria-haspopup="true" aria-expanded="false" aria-controls="navMore">${ICON_MORE}${NAV_FILL.more}<span>${esc(t('more'))}</span></button><div class="nav-more" id="navMore" role="group" aria-label="${esc(t('more'))}">${more.map(button).join('')}</div>` : ''}</nav>`;
}
function renderManageNav(){
  return `<div class="manage-nav"><nav class="manage-sections" aria-label="${esc(t('catalog'))}">${[['manage','items'],['suppliers','suppliers'],['units','units'],['levels','levelsTab']].filter(([v])=>canOpen(v)).map(([v,k])=>`<button type="button" class="manage-section ${(state.view==='itemsAdmin'?'manage':state.view)===v?'active':''}" data-manage-view="${v}" aria-current="${(state.view==='itemsAdmin'?'manage':state.view)===v?'page':'false'}">${esc(t(k))}</button>`).join('')}</nav></div>`;
}
/* Computers: the sidebar can be hidden (the page then uses the whole width) and shown again, with its
   button or with Cmd/Ctrl + \. The choice is remembered on this device. */
const ICON_SIDEBAR = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M9 4.5v15"/></svg>`;
/* The sidebar key as words for a tooltip (⌘\\ on a Mac, Ctrl+\\ elsewhere, or the key chosen in Settings). */
const sideKeysText = ()=>{ const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent); return rrKeyOf('sidebar').split('+').map(p=>p === 'Mod' ? (mac ? '⌘' : 'Ctrl') : p === 'Alt' ? (mac ? '⌥' : 'Alt') : p === 'Shift' ? '⇧' : p === 'Backslash' ? '\\' : p.replace(/^(Key|Digit)/, '')).join(mac ? '' : '+'); };
/* The fold arrow in the sidebar (computers): folded, the sidebar keeps its tabs as round icons. */
const ICON_SIDE_CHEV = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>`;
const sideFolded = ()=>document.documentElement.classList.contains('side-hidden');
function setSidebarHidden(hide){
  document.documentElement.classList.toggle('side-hidden', hide);
  lset('sideHidden', hide || null);
  const fold = document.querySelector('.bottomnav .side-fold');
  if(fold){ const label = t(hide ? 'sideShow' : 'sideHide') + ' (' + sideKeysText() + ')'; fold.setAttribute('aria-label', t(hide ? 'sideShow' : 'sideHide')); fold.title = label; }
  // The notch follows the sidebar as it folds or opens, then settles on its tab.
  const ind = document.querySelector('.bottomnav .nav-indicator');
  // Light: only the notch's place is read each frame (not the whole bar's state), so folding stays smooth.
  sideGlass.fold();
  if(ind && !reducedMotion()){ const end = performance.now() + 460; const step = ()=>{ notchFollow(); if(performance.now() < end) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  setTimeout(()=>placeNavIndicator({still:true}), 460);
  macRailSync();
}
/* Mac app, window not full screen: the folded sidebar's icons float in their own pill just outside the
   window (Rozh, 2026-12-04). The page sends the tabs and the open one; the app draws the pill and says
   "rail-out" once it is there, and only then does the page hide its own icons. */
var macRailSent = '';   // var: syncAppearance can run before this line
function macRailSync(){
  if(!macShell()) return;
  const html = document.documentElement;
  const show = !!state.account && html.classList.contains('side-hidden') && !html.classList.contains('rico-own') && !html.classList.contains('mac-full-screen') && !isPhoneLayout();
  const tabs = show ? [...document.querySelectorAll('.bottomnav .navbtn[data-view]')]
    .map(b=>({id:b.dataset.view, label:(b.querySelector('span')?.textContent || '').trim().slice(0, 40)}))
    .filter(x=>/^[A-Za-z]{1,20}$/.test(x.id) && x.label).slice(0, 16) : [];
  const msg = show && tabs.length ? {kind:'side-rail', show:true, tabs, active:mainView(state.view), dark:html.classList.contains('dark')} : {kind:'side-rail', show:false};
  const key = JSON.stringify(msg);
  if(key === macRailSent) return;
  macRailSent = key;
  if(!msg.show) html.classList.remove('rail-outside');
  try{ window.webkit?.messageHandlers?.ricotta?.postMessage(msg); }catch(_){ /* never interrupt the app */ }
}
addEventListener('resize', ()=>macRailSync());
if(lget('sideHidden')) document.documentElement.classList.add('side-hidden');
document.addEventListener('click', e=>{ if(e.target.closest('[data-side-toggle]')) setSidebarHidden(!document.documentElement.classList.contains('side-hidden')); });
/* The Check window on Receipts and Transfers: the key opens it, the same key closes it (Rozh, 2026-12-22). */
document.addEventListener('keydown', e=>{
  if(e.repeat || e.isComposing || rrCombo_(e) !== rrKeyOf('check') || (state.view !== 'receipts' && state.view !== 'transfers') || document.querySelector('.modal-overlay:not(.closing)')) return;
  const open = document.querySelector('.ck2:not(.out)'), button = document.getElementById(state.view === 'receipts' ? 'rrCheck' : 'tfCheck');
  if(!open && (!button || button.disabled || document.querySelector('.sel-sheet:not(.out)'))) return;
  e.preventDefault(); e.stopPropagation();
  if(open) open.querySelector('[data-ck-min]').click();
  else if(state.view === 'receipts') rrCheckOpen(rrFind(rr.id)); else tfCheckOpen(tfFind(tf.id));
}, true);
document.addEventListener('keydown', e=>{ if(!isPhoneLayout() && rrCombo_(e) === rrKeyOf('sidebar') && (e.metaKey || e.ctrlKey || e.altKey || !e.target.closest?.('input, textarea, select, [contenteditable]'))){ e.preventDefault(); setSidebarHidden(!document.documentElement.classList.contains('side-hidden')); } });
function setMoreOpen(open){
  const nav=document.querySelector('.bottomnav'),button=document.getElementById('navMoreBtn');
  if(!nav||!button)return;
  nav.classList.toggle('more-open',open);button.setAttribute('aria-expanded',String(open));
}
document.addEventListener('click',event=>{if(!event.target.closest('.bottomnav'))setMoreOpen(false);});
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMoreOpen(false);});
function markActiveNav(){
  document.getElementById('navMoreBtn')?.classList.toggle('active',underMore(mainView(state.view)));
  const rico = document.getElementById('ricoTopBtn');
  if(rico){ rico.classList.toggle('active', state.view === 'assistant'); if(state.view === 'assistant') rico.setAttribute('aria-current','page'); else rico.removeAttribute('aria-current'); }
  document.querySelectorAll('.bottomnav [data-view]').forEach(b=>{
    const on = b.dataset.view === mainView(state.view);
    b.classList.toggle('active', on);
    if(on) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });
  macRailSync();
}
function barButtons(nav){ return [...nav.querySelectorAll(':scope > .navbtn')]; }
const navNotch = {y:null, h:null};
/* Liquid stretch (Rozh picked it, 2026-12-15): the notch's front edge runs ahead to the new tab and its back
   edge follows a moment later, joined by a band of the same colour, then it settles as one tab again.
   Everything moves with transforms only, so the browser's compositor runs it by itself: it starts on the
   press and stays smooth even while the new page is being drawn. A press in the middle of a stretch carries
   on from where both edges are. */
function cubicAt(x1, y1, x2, y2){
  const f = (a, b, t)=>3*a*(1-t)*(1-t)*t + 3*b*(1-t)*t*t + t*t*t;
  return x=>{ let lo = 0, hi = 1, t = x; for(let i = 0; i < 18; i++){ t = (lo + hi) / 2; if(f(x1, x2, t) < x) lo = t; else hi = t; } return f(y1, y2, t); };
}
const NOTCH_HEAD = cubicAt(.22, 1, .36, 1), NOTCH_TAIL = cubicAt(.55, 0, .2, 1);
function notchNowY(el, fallback){
  if(!el?.getAnimations?.().length) return fallback;
  const m = getComputedStyle(el).transform;
  el.getAnimations().forEach(a=>a.cancel());
  return m && m !== 'none' ? new globalThis.DOMMatrix(m).m42 : fallback;
}
function notchGlide(ind, active, y0, h0, y1, h1){
  const nav = ind.parentElement;
  let tail = nav.querySelector('.nav-tail'), band = nav.querySelector('.nav-band');
  const from = notchNowY(ind, y0), tailFrom = tail ? notchNowY(tail, from) : from;
  const far = Math.max(Math.abs(y1 - from), Math.abs(y1 - tailFrom));
  // The notch shape only: the glass look and the folded icon rail keep the plain glide.
  const liquid = !document.documentElement.classList.contains('see-through') && !sideFolded();
  if(!liquid || far < 4){
    tail?.remove(); band?.remove();
    ind.animate?.([{transform:`translateY(${from}px)`}, {transform:`translateY(${y1}px)`}], {duration:Math.round(Math.min(420, 260 + far / 5)), easing:'cubic-bezier(.22,1,.36,1)'});
    return;
  }
  if(!tail){ tail = ind.cloneNode(false); tail.className = 'nav-indicator nav-tail'; tail.setAttribute('aria-hidden', 'true'); ind.before(tail); }
  if(!band){ band = document.createElement('div'); band.className = 'nav-indicator nav-band'; band.setAttribute('aria-hidden', 'true'); ind.before(band); }
  tail.style.setProperty('--ih', h0 + 'px');
  const head = Math.round(Math.min(380, 230 + far / 6)), all = Math.round(head * 1.45), steps = 16, frames = [];
  for(let i = 0; i <= steps; i++){
    const k = i / steps, ms = k * all;
    const hy = from + (y1 - from) * NOTCH_HEAD(Math.min(1, ms / head));
    const ty = tailFrom + (y1 - tailFrom) * NOTCH_TAIL(k);
    const a = Math.min(hy + h1 / 2, ty + h0 / 2), b = Math.max(hy + h1 / 2, ty + h0 / 2);
    frames.push({offset:k, transform:`translateY(${a}px) scaleY(${Math.max(.001, b - a)})`});
  }
  const opts = {duration:all, easing:'linear'};
  ind.animate([{transform:`translateY(${from}px)`}, {transform:`translateY(${y1}px)`}], {duration:head, easing:'cubic-bezier(.22,1,.36,1)'});
  const tailAnim = tail.animate([{transform:`translateY(${tailFrom}px)`}, {transform:`translateY(${y1}px)`}], {duration:all, easing:'cubic-bezier(.55,0,.2,1)'});
  band.animate(frames, opts);
  tailAnim.onfinish = ()=>{ if(!tail.getAnimations().length){ tail.remove(); band.remove(); } };
}
/* While the sidebar folds or opens: the notch keeps to its tab, nothing else is done. */
function notchFollow(){
  const nav = document.querySelector('.bottomnav'), ind = nav?.querySelector('.nav-indicator'), active = nav?.querySelector('.navbtn.active[data-view]');
  if(!ind || !active || isPhoneLayout() || ind.getAnimations?.().length) return;
  const y = active.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
  ind.style.setProperty('--iy', y + 'px'); ind.style.setProperty('--ih', active.offsetHeight + 'px');
  navNotch.y = y; navNotch.h = active.offsetHeight;
}
/* The notch starts toward a tab the moment it is pressed (Rozh, 2026-12-15): the glide is already running
   on its own before the new page is drawn, so it answers at once. A press that doesn't open the tab
   (dragged away) glides back. */
document.addEventListener('pointerdown', e=>{
  const btn = e.button === 0 && e.target.closest?.('.bottomnav .navbtn[data-view]');
  if(!btn || isPhoneLayout() || reducedMotion() || btn.classList.contains('active')) return;
  const nav = btn.closest('.bottomnav'), ind = nav.querySelector('.nav-indicator');
  if(!ind || navNotch.y == null || !btn.offsetWidth) return;
  const y = btn.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop, h = btn.offsetHeight;
  if(Math.abs(y - navNotch.y) < 2) return;
  const was = navNotch.y, wasH = navNotch.h;
  ind.style.setProperty('--iy', y + 'px'); ind.style.setProperty('--ih', h + 'px');
  navNotch.y = y; navNotch.h = h;
  notchGlide(ind, btn, was, wasH, y, h);
  const view = btn.dataset.view;
  setTimeout(()=>{ if(mainView(state.view) !== view) placeNavIndicator(); }, 700);
}, true);
function placeNavIndicator(opts = {}){
  const nav = document.querySelector('.bottomnav'), ind = nav?.querySelector('.nav-indicator');
  if(!nav || !ind) return;
  markActiveNav();
  if(nav.classList.contains('held') || liquidBar.holding()) return;       // while a finger slides along the bar, the finger decides
  barButtons(nav).forEach(b=>b.classList.remove('lens-over'));
  const phone = isPhoneLayout();
  // On a computer the More button is hidden, so the lens goes to the screen's own row.
  const active = phone
    ? (underMore(mainView(state.view))?nav.querySelector('#navMoreBtn'):nav.querySelector(`:scope > .navbtn[data-view="${mainView(state.view)}"]`))
    : nav.querySelector(`.navbtn[data-view="${mainView(state.view)}"]`);
  if(!active || !active.offsetWidth){ ind.style.opacity = '0'; return; }
  ind.style.opacity = '1';
  // The first placement jumps straight there; after that the highlight glides.
  const first = !nav.classList.contains('has-indicator');
  if(first) ind.style.transition = 'none';
  nav.classList.add('has-indicator');
  if(!phone){
    // Measured against the bar itself: rows inside the "more" group have another offset parent, so
    // offsetTop put the highlight at the top when a screen was opened from search, Rico or Admin.
    const y = active.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop, h = active.offsetHeight;
    const was = navNotch.y, wasH = navNotch.h;
    ind.style.setProperty('--iy', y+'px');
    ind.style.setProperty('--ih', h+'px');
    navNotch.y = y; navNotch.h = h;
    // Moving to another tab, the notch stretches like a drop of water: its front edge runs ahead to the
    // new tab, the back edge follows a moment later, then it settles; the new tab's icon gives a small pop.
    if(!first && !opts.still && was != null && Math.abs(was - y) > 2 && !reducedMotion()) notchGlide(ind, active, was, wasH, y, h);
  }else{
    // The tabs share the bar equally, so the lens is placed by its position (see .nav-indicator): it
    // stays on its tab while the bar itself grows or shrinks.
    ind.style.setProperty('--ip', String(barButtons(nav).indexOf(active)));
    liquidBar.sync();
  }
  if(first){ void ind.offsetWidth; ind.style.transition = ''; }
}
/* Slides the lens to a fractional tab position (1.5 = halfway between the
   second and third tab); used while a finger is on the bar or the page. */
function setLensPosition(pos){
  const nav = document.querySelector('.bottomnav'), ind = nav?.querySelector('.nav-indicator');
  if(!nav || !ind || !isPhoneLayout()) return;
  if(liquidBar.follow(pos)) return;
  const btns = barButtons(nav);
  if(!btns.length) return;
  // Held, the glass is bigger than one tab, so it stops where its edge meets the end of the bar.
  const m = nav.classList.contains('held') ? (GLASS_SCALE - 1) / 2 : 0;
  const p = Math.max(m, Math.min(btns.length-1-m, pos));
  ind.style.opacity = '1';
  ind.style.setProperty('--ip', p.toFixed(3));
  btns.forEach((x,k)=>x.classList.toggle('lens-over', k===Math.round(p)));
}
/* Hold the tab bar and slide (phones), like iOS 26: the pill lifts into clear glass a little bigger
   than a tab, follows the finger exactly and stays inside the bar; the tab under it opens when the finger lets go.
   Letting go settles it back into the pill in 100 ms. Letting go on More opens More. Tuned by Rozh
   in the Tab Motion Lab (2026-11-03); GLASS_SCALE matches .bottomnav.held .nav-indicator. */
const GLASS_SCALE = 1.2;
(function initBarSlide(){
  let d = null;   // {id, x, moved, last (button index), frame}
  const nav = ()=>document.querySelector('.bottomnav');
  const open = b=>{ const v = b?.dataset.view; if(v && mainView(state.view) !== v) goView(v, {keepLens:true}); };
  document.addEventListener('pointerdown', e=>{
    const bar = e.target.closest?.('.bottomnav');
    if(!bar || !isPhoneLayout() || e.button>0 || e.target.closest('.nav-more') || liquidBar.live()) return;
    // A tap on More while its menu is open closes it (2026-12-08), it never opens it again.
    d = {id:e.pointerId, x:e.clientX, moved:false, last:barButtons(bar).findIndex(b=>b.classList.contains('active')), moreWasOpen:bar.classList.contains('more-open') && !!e.target.closest('#navMoreBtn')};
    // The glass lifts as soon as the bar is touched.
    lift(bar, e.pointerId);
  });
  // The pill turns into clear glass, a little bigger than a tab, and follows the finger.
  const lift = (bar, id)=>{
    d.moved = true; setMoreOpen(false); bar.classList.remove('letgo'); bar.classList.add('held'); haptic('selection');
    try{ bar.setPointerCapture(id); }catch(_){}
    const btns = barButtons(bar); setLensPosition(slotAt(btns, d.x).pos);
  };
  document.addEventListener('pointermove', e=>{
    if(!d || e.pointerId!==d.id) return;
    d.x = e.clientX;
    const bar = nav(); if(!bar) return;
    if(d.frame) return;
    d.frame = requestAnimationFrame(()=>{
      if(!d) return;
      d.frame = 0;
      const btns = barButtons(bar), s = slotAt(btns, d.x);
      setLensPosition(s.pos);
      // Like the iPhone's own tab bar (2026-12-07): sliding only moves the glass, with a tick on each tab;
      // the tab under the finger opens when it lets go.
      if(s.index !== d.last){ d.last = s.index; haptic('selection'); }
    });
  });
  const end = e=>{
    if(!d || e.pointerId!==d.id) return;
    const s = d; d = null; cancelAnimationFrame(s.frame);
    const bar = nav(); if(!bar || !s.moved) return;
    const btn = barButtons(bar)[slotAt(barButtons(bar), e.clientX || s.x).index];
    bar.classList.remove('held'); bar.classList.add('letgo');
    setTimeout(()=>{ if(!bar.classList.contains('held')) bar.classList.remove('letgo'); }, 140);
    open(btn);
    placeNavIndicator();
    if(btn?.id === 'navMoreBtn') setMoreOpen(!s.moreWasOpen);
    // The browser's own click after the slide must not press the tab again.
    const swallow = ev=>{
      if(!bar.contains(ev.target)) return;
      ev.stopPropagation(); ev.preventDefault();
      document.removeEventListener('click', swallow, {capture:true});
    };
    document.addEventListener('click', swallow, {capture:true});
    setTimeout(()=>document.removeEventListener('click', swallow, {capture:true}), 300);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
})();
/* ============ Liquid glass tab bar (phones) ============
   Rozh's pick (2026-12-18), measured from WhatsApp on her iPhone: hold the bar and the highlight lifts
   into clear glass, taller than the bar, that magnifies and bends the icons under it and leaves a thin
   rainbow at its rim; it follows the finger, stretches the faster it moves (its front end runs ahead and
   the back end catches up) and never passes either end of the bar. A tap carries the glass, lifted, to
   the tab, then it settles back into the highlight. The icons, words and badges are drawn once into a
   picture that a small WebGL layer bends; it only draws while something moves. Without WebGL (or on a
   computer) the bar keeps its plain highlight. */
const liquidBar = (()=>{
  const MX = 24, MY = 16, TAU = 2 * Math.PI;
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 uSize;uniform float uDpr;uniform vec4 uBar;uniform vec4 uLens;uniform float uPress;uniform float uDark;
uniform vec4 uRest;uniform vec4 uBody;uniform sampler2D uTex;
float sd(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec4 tx(vec2 p){return texture2D(uTex,clamp(p/uSize,0.,1.));}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uSize.y*uDpr-gl_FragCoord.y)/uDpr;
 float bd=sd(p-uBar.xy,uBar.zw,uBar.w);
 vec4 col=tx(p)*clamp(.5-bd,0.,1.);
 vec2 lh=uLens.zw;float lr=min(lh.x,lh.y);vec2 lp=p-uLens.xy;
 float ld=sd(lp,lh,lr);
 if(ld<.5){
  float inA=clamp(.5-ld,0.,1.),depth=max(-ld,0.);
  vec2 e=vec2(.6,0.);
  vec2 n=normalize(vec2(sd(lp+e.xy,lh,lr)-sd(lp-e.xy,lh,lr),sd(lp+e.yx,lh,lr)-sd(lp-e.yx,lh,lr))+1e-6);
  float rim=min(lh.y*.95,17.);
  float t=clamp(1.-depth/rim,0.,1.);
  float mag=1.+.17*uPress;
  vec2 q=uLens.xy+lp/mag;
  float bend=pow(t,2.3)*rim*1.9*uPress;
  vec4 cr=tx(q+n*bend*.84),cg=tx(q+n*bend),cb=tx(q+n*bend*1.2);
  vec4 c=vec4(cr.r,cg.g,cb.b,max(cg.a,max(cr.a,cb.a)));
  vec4 body=mix(uRest,uBody,uPress);
  vec4 lc=c+body*(1.-c.a);
  float edge=smoothstep(2.4,0.,depth);
  float spec=pow(abs(n.y),1.6)*(.65+.35*(-n.x*.5+.5));
  float h=uPress*(edge*(.18+.5*spec)+pow(t,4.)*.07*(1.-uDark*.3))+edge*.05*(1.-uPress);
  h*=uDark>.5?1.:.85;
  lc+=vec4(vec3(h),h);
  col=mix(col,lc,inA);
 }
 if(ld>0.){
  float a=uPress*(uDark>.5?.55:.16)*exp(-ld/(uDark>.5?1.6:2.6))+uPress*(uDark>.5?.18:.07)*exp(-ld/7.);
  col=vec4(col.rgb*(1.-a),col.a+a*(1.-col.a));
 }
 gl_FragColor=col;
}`;
  let nav = null, cv = null, gl = null, U = {}, tex = null, art = null, ax = null, dpr = 2, broken = false;
  let geo = null, live = false, building = 0, rebuildTimer = 0;
  const S = {c:0, vc:0, L:0, vL:0, R:0, vR:0, h:0, vh:0, pr:0, vpr:0, bs:1, vbs:0, bx:0, vbx:0};
  let held = false, carry = false, engaged = false, moved = false, downAt = 0, fingerX = 0, downX = 0, grab = 0;
  let tx = 0, active = 0, painted = -1, raf = 0, last = 0, pid = null, slot = -1, moreWasOpen = false, trail = [];
  const icons = new Map();
  const spring = (k, v, target, om, z, d)=>{ const a = -om * om * (S[k] - target) - 2 * z * om * S[v]; S[v] += a * d; S[k] += S[v] * d; };
  const cellX = i=>geo.cells[Math.max(0, Math.min(geo.cells.length - 1, i))].x;
  const restH = ()=>geo.BH - 8;

  function setupGl(){
    cv = document.createElement('canvas'); cv.className = 'lg-canvas'; cv.setAttribute('aria-hidden', 'true');
    gl = cv.getContext('webgl', {premultipliedAlpha:true, antialias:false, alpha:true});
    if(!gl) return false;
    const sh = (type, src)=>{ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    ['uSize', 'uDpr', 'uBar', 'uLens', 'uPress', 'uDark', 'uRest', 'uBody', 'uTex'].forEach(k=>U[k] = gl.getUniformLocation(prog, k));
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.uniform1i(U.uTex, 0); gl.clearColor(0, 0, 0, 0);
    cv.addEventListener('webglcontextlost', e=>{ e.preventDefault(); broken = true; stop(); });
    art = document.createElement('canvas'); ax = art.getContext('2d');
    return true;
  }
  const wanted = ()=>!broken && isPhoneLayout() && !reducedMotion() && !!state.account;
  function stop(){
    live = false; held = carry = false; pid = null;
    if(raf){ cancelAnimationFrame(raf); raf = 0; }
    if(nav){ nav.classList.remove('lg-live'); nav.style.transform = ''; }
  }
  /* The tab buttons can all be drawn: each has its solid icon and its name (a Rico orb, say, cannot). */
  const drawable = bar=>{ const btns = barButtons(bar); return btns.length > 1 && btns.every(b=>b.querySelector(':scope > svg.ic-fill') && b.querySelector(':scope > span:not(.rico-ic-orb)') && b.children.length <= 4); };
  function measure(bar){
    const r = bar.getBoundingClientRect(), BW = bar.offsetWidth, BH = bar.offsetHeight;
    if(!BW || !BH) return null;
    const k = BW / (r.width || BW);
    const at = el=>{ const q = el.getBoundingClientRect(); return {x:(q.left - r.left) * k, y:(q.top - r.top) * k, w:q.width * k, h:q.height * k}; };
    const cells = barButtons(bar).map(b=>{
      const box = at(b), svg = b.querySelector(':scope > svg.ic-fill'), label = b.querySelector(':scope > span'), count = b.querySelector(':scope > .nav-count');
      const ls = getComputedStyle(label), lb = at(label);
      return {x:box.x + box.w / 2, w:box.w, svg:svg.outerHTML, icon:at(svg), text:label.textContent, label:lb, show:!bar.classList.contains('compact') && lb.h > 4,
        font:`${ls.fontWeight} ${ls.fontSize} ${ls.fontFamily}`, spacing:ls.letterSpacing,
        count:count && count.textContent ? {box:at(count), text:count.textContent, bg:getComputedStyle(count).backgroundColor, color:getComputedStyle(count).color, font:`${getComputedStyle(count).fontWeight} ${getComputedStyle(count).fontSize} ${getComputedStyle(count).fontFamily}`} : null};
    });
    const cs = getComputedStyle(bar), ind = bar.querySelector('.nav-indicator');
    const plain = barButtons(bar).find(b=>!b.classList.contains('active') && !b.classList.contains('lens-over'));
    const off = cs.getPropertyValue('--nav-ic').trim() || getComputedStyle(plain || bar).color, on = cs.getPropertyValue('--nav-on').trim() || cs.getPropertyValue('--tint').trim() || off;
    return {BW, BH, cells, on, off, word:cs.getPropertyValue('--nav-word').trim() || off, rest:ind ? getComputedStyle(ind).backgroundColor : 'rgba(0,0,0,.06)'};
  }
  const rgba = s=>{ const m = /rgba?\(([^)]+)\)/.exec(s || ''); if(!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1]; };
  function iconImage(svg, color, px){
    const key = svg + color + px;
    if(icons.has(key)) return icons.get(key);
    const src = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace('width="24" height="24"', `width="${px}" height="${px}"`).replace(/currentColor/g, color);
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
    const p = (img.decode ? img.decode() : new Promise((ok, no)=>{ img.onload = ok; img.onerror = no; })).then(()=>img);
    icons.set(key, p); if(icons.size > 80) icons.delete(icons.keys().next().value);
    return p;
  }
  function paintArt(imgs){
    painted = active;
    const g = geo;
    ax.setTransform(1, 0, 0, 1, 0, 0); ax.clearRect(0, 0, art.width, art.height);
    ax.setTransform(dpr, 0, 0, dpr, 0, 0);
    ax.direction = isRtl() ? 'rtl' : 'ltr'; ax.textAlign = 'center'; ax.textBaseline = 'middle';
    g.cells.forEach((c, i)=>{
      const col = i === active ? g.on : g.off, img = imgs[i][i === active ? 1 : 0];
      ax.drawImage(img, MX + c.icon.x, MY + c.icon.y, c.icon.w, c.icon.h);
      if(c.show){
        ax.font = c.font; if('letterSpacing' in ax) ax.letterSpacing = c.spacing === 'normal' ? '0px' : c.spacing;
        let t = c.text;
        if(ax.measureText(t).width > c.label.w + .5){ while(t.length > 1 && ax.measureText(t + '…').width > c.label.w) t = t.slice(0, -1); t += '…'; }
        ax.fillStyle = i === active ? g.on : g.word; ax.fillText(t, MX + c.label.x + c.label.w / 2, MY + c.label.y + c.label.h / 2 + .5);
      }
      if(c.count){
        const b = c.count.box, rr = Math.min(b.h, b.w) / 2;
        ax.fillStyle = c.count.bg; ax.beginPath(); ax.roundRect ? ax.roundRect(MX + b.x, MY + b.y, b.w, b.h, rr) : ax.rect(MX + b.x, MY + b.y, b.w, b.h); ax.fill();
        ax.font = c.count.font; if('letterSpacing' in ax) ax.letterSpacing = '0px'; ax.fillStyle = c.count.color;
        ax.fillText(c.count.text, MX + b.x + b.w / 2, MY + b.y + b.h / 2 + .5);
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
  }
  let imgsNow = null, toned = '';
  /* Reads the bar and draws its picture again (a new language, theme, badge or size). */
  async function build(){
    const bar = document.querySelector('.bottomnav');
    if(!bar || !wanted() || !drawable(bar)){ stop(); return; }
    if(!cv && !setupGl()){ broken = true; return; }
    if(nav !== bar){ stop(); nav = bar; nav.appendChild(cv); }
    if(held || carry || raf){ later(200); return; }
    const was = nav.style.transform; nav.style.transform = '';
    const g = measure(nav); nav.style.transform = was;
    if(!g){ stop(); return; }
    const mine = ++building;
    dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const px = Math.round(26 * dpr);
    let imgs;
    try{ imgs = await Promise.all(g.cells.map(c=>Promise.all([iconImage(c.svg, g.off, px), iconImage(c.svg, g.on, px)]))); }
    catch(e){ console.warn('liquid glass icons', e); stop(); return; }
    if(mine !== building || nav !== bar || !wanted()) return;
    const sized = !geo || geo.BW !== g.BW || geo.BH !== g.BH;
    geo = g; imgsNow = imgs;
    if(sized){
      const W = g.BW + MX * 2, H = g.BH + MY * 2;
      cv.width = art.width = Math.round(W * dpr); cv.height = art.height = Math.round(H * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(U.uSize, W, H); gl.uniform1f(U.uDpr, dpr); gl.uniform4f(U.uBar, MX + g.BW / 2, MY + g.BH / 2, g.BW / 2, g.BH / 2);
    }
    const dark = document.documentElement.classList.contains('dark');
    gl.uniform1f(U.uDark, dark ? 1 : 0);
    const r = rgba(g.rest); gl.uniform4f(U.uRest, r[0] * r[3], r[1] * r[3], r[2] * r[3], r[3]);
    if(dark) gl.uniform4f(U.uBody, .02, .02, .025, .06); else gl.uniform4f(U.uBody, .09, .09, .09, .09);
    active = activeIndex(); tx = cellX(active);
    settle();
    paintArt(imgs); draw();
    live = true; nav.classList.add('lg-live');
  }
  function later(ms = 120){ clearTimeout(rebuildTimer); rebuildTimer = setTimeout(build, ms); }
  const activeIndex = ()=>{ const btns = barButtons(nav), i = btns.findIndex(b=>b.classList.contains('active')); return i < 0 ? active : i; };
  function settle(){ const x = tx, w = geo.cells[active]?.w || 60; Object.assign(S, {c:x, vc:0, L:x - w / 2, vL:0, R:x + w / 2, vR:0, h:restH(), vh:0, pr:0, vpr:0, bs:1, vbs:0, bx:0, vbx:0}); }
  function step(d){
    const cells = geo.cells, cw = cells[0].w, MINX = Math.min(...cells.map(c=>c.x)), MAXX = Math.max(...cells.map(c=>c.x));
    let target = tx, over = 0;
    // A press waits where it is (just swelling a little) until the finger slides or keeps holding.
    if(held && !engaged && (moved || performance.now() - downAt > 170)){ engaged = true; haptic('selection'); }
    if(held && engaged){ const f = fingerX - grab; if(f < MINX){ over = f - MINX; target = MINX; } else if(f > MAXX){ over = f - MAXX; target = MAXX; } else target = f; }
    if(held) spring('c', 'vc', target, TAU / .12, .92, d); else spring('c', 'vc', target, TAU / .17, .9, d);
    if(carry && Math.abs(S.c - tx) < 2.5 && Math.abs(S.vc) < 40) carry = false;
    const up = held || carry;
    spring('pr', 'vpr', held ? (engaged ? 1 : .3) : carry ? .7 : 0, up ? TAU / .14 : TAU / .3, up ? .8 : 1, d);
    const pr = Math.max(0, S.pr), W0 = cw * (1 + .38 * pr), H0 = restH() + 18.5 * pr, fwd = S.vc >= 0;
    // The front end is quicker than the back one: the faster the glass moves, the longer it gets.
    spring('L', 'vL', S.c - W0 / 2, fwd ? TAU / .25 : TAU / .11, fwd ? .62 : .76, d);
    spring('R', 'vR', S.c + W0 / 2, fwd ? TAU / .11 : TAU / .25, fwd ? .76 : .62, d);
    if(S.R - S.L > W0 * 1.85){ const m = (S.L + S.R) / 2; S.L = m - W0 * .925; S.R = m + W0 * .925; }
    // It never passes the ends of the bar (Rozh, 2026-12-19): it presses against them and squashes instead.
    const LO = 3, HI = geo.BW - 3;
    if(S.L < LO){ S.L = LO; if(S.vL < 0) S.vL = 0; }
    if(S.R > HI){ S.R = HI; if(S.vR > 0) S.vR = 0; }
    if(S.R - S.L < cw * .72){ if(S.L <= LO + .01) S.R = S.L + cw * .72; else S.L = S.R - cw * .72; }
    const stretch = Math.max(0, (S.R - S.L) / W0 - 1), squash = Math.max(0, 1 - (S.R - S.L) / W0);
    spring('h', 'vh', H0 * (1 - .5 * Math.min(.5, stretch)) * (1 + .35 * Math.min(.3, squash)), TAU / .26, .45, d);
    // The bar itself grows a little while it is touched, and leans the way it is pulled past an end.
    spring('bs', 'vbs', up ? 1.028 : 1, TAU / .3, .6, d);
    spring('bx', 'vbx', held && over ? Math.sign(over) * (1 - 1 / (1 + Math.abs(over) / 140)) * 14 : 0, TAU / .3, .7, d);
  }
  function draw(){
    const w = Math.max(20, S.R - S.L), h = Math.max(20, S.h);
    gl.uniform4f(U.uLens, MX + (S.L + S.R) / 2, MY + geo.BH / 2, w / 2, h / 2);
    gl.uniform1f(U.uPress, Math.min(1, Math.max(0, S.pr)));
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now){
    raf = 0;
    if(!live || !geo) return;
    const dt = Math.min(.034, (now - last) / 1000 || .016); last = now;
    const n = Math.max(2, Math.ceil(dt / .004)); for(let i = 0; i < n; i++) step(dt / n);
    nav.style.transform = Math.abs(S.bs - 1) < .0003 && Math.abs(S.bx) < .01 ? '' : `translate3d(${S.bx.toFixed(2)}px,0,0) scale(${S.bs.toFixed(4)})`;
    if(painted !== active && Math.abs((S.L + S.R) / 2 - cellX(active)) < geo.cells[active].w * .45) paintArt(imgsNow);
    draw();
    const cw = geo.cells[active]?.w || 60;
    const still = !held && !carry && Math.abs(S.c - tx) < .05 && Math.abs(S.vc) < .5 && S.pr < .002 && Math.abs(S.vpr) < .01 && Math.abs(S.L - Math.max(3, tx - cw / 2)) < .05 && Math.abs(S.R - Math.min(geo.BW - 3, tx + cw / 2)) < .05 && Math.abs(S.vL) + Math.abs(S.vR) < 1 && Math.abs(S.h - restH()) < .05 && Math.abs(S.vh) < .5 && Math.abs(S.bs - 1) < .0005 && Math.abs(S.bx) < .02;
    if(still){ settle(); nav.style.transform = ''; if(painted !== active) paintArt(imgsNow); draw(); return; }
    raf = requestAnimationFrame(frame);
  }
  const run = ()=>{ if(!raf && live){ last = performance.now(); raf = requestAnimationFrame(frame); } };
  const localX = e=>{ const r = nav.getBoundingClientRect(); return (e.clientX - r.left) / (r.width || 1) * geo.BW; };
  const slotAt = x=>{ let best = 0; geo.cells.forEach((c, i)=>{ if(Math.abs(c.x - x) < Math.abs(geo.cells[best].x - x)) best = i; }); return best; };
  function choose(i){ active = i; tx = cellX(i); nav.querySelector('.nav-indicator')?.style.setProperty('--ip', String(i)); }
  /* What a finger on the bar does. */
  document.addEventListener('pointerdown', e=>{
    const bar = e.target.closest?.('.bottomnav');
    if(!live || bar !== nav || e.button > 0 || e.target.closest('.nav-more') || pid !== null) return;
    pid = e.pointerId; try{ nav.setPointerCapture(pid); }catch(_){}
    moreWasOpen = nav.classList.contains('more-open') && !!e.target.closest('#navMoreBtn');
    setMoreOpen(false);
    fingerX = downX = localX(e); moved = false;
    // Taking hold of the glass itself keeps where it was taken; anywhere else it comes to the finger.
    const half = (S.R - S.L) / 2; grab = Math.abs(fingerX - S.c) < half ? fingerX - S.c : 0;
    held = true; carry = false; downAt = performance.now(); engaged = grab !== 0; slot = slotAt(fingerX); trail = [{x:fingerX, t:downAt}];
    run();
  }, true);
  document.addEventListener('pointermove', e=>{
    if(e.pointerId !== pid || !live) return;
    fingerX = localX(e); if(Math.abs(fingerX - downX) > 6) moved = true;
    trail.push({x:fingerX, t:performance.now()}); if(trail.length > 6) trail.shift();
    if(engaged){ const s = slotAt(fingerX - grab); if(s !== slot){ slot = s; haptic('selection'); } }
  }, true);
  const end = (e, cancel)=>{
    if(e.pointerId !== pid) return;
    pid = null; const wasEngaged = engaged; held = false; grab = 0; engaged = false;
    if(!live) return;
    // The browser's own click after this must not press the tab again.
    const swallow = ev=>{ if(!nav.contains(ev.target) || ev.target.closest('.nav-more')) return; ev.stopPropagation(); ev.preventDefault(); document.removeEventListener('click', swallow, true); };
    document.addEventListener('click', swallow, true);
    setTimeout(()=>document.removeEventListener('click', swallow, true), 350);
    if(cancel){ choose(activeIndex()); run(); return; }   // lost the touch: back to the tab it was on
    // Let go after a slide: the tab where the finger is, carried a little further by its speed (a flick).
    const a = trail[0], z = trail[trail.length - 1], speed = z && a && z.t - a.t > 8 && performance.now() - z.t < 120 ? (z.x - a.x) / (z.t - a.t) * 1000 : 0;
    const i = !moved && !wasEngaged ? slotAt(fingerX) : !moved ? slotAt(S.c) : slotAt(fingerX - grab + Math.max(-90, Math.min(90, speed * .08)));
    const btn = barButtons(nav)[i], view = btn?.dataset.view;
    if(!view){ choose(activeIndex()); run(); if(btn?.id === 'navMoreBtn') setMoreOpen(!moreWasOpen); return; }
    if(view === mainView(state.view)){ carry = Math.abs(cellX(i) - S.c) > 3; choose(i); run(); if(!moved) scrollToTop(); return; }
    carry = Math.abs(cellX(i) - S.c) > 3; choose(i); run();
    goView(view, {keepLens:true});
    // Not opened (a recipe with unsaved changes asks first, say): the glass goes back to the tab you are on.
    if(mainView(state.view) !== view){ choose(activeIndex()); run(); }
  };
  document.addEventListener('pointerup', e=>end(e, false), true);
  document.addEventListener('pointercancel', e=>end(e, true), true);
  // The bar is read again when its words, badges or size change, or the theme or language does.
  const watch = new MutationObserver(list=>{
    if(!live && !wanted()) return;
    const resized = list.some(m=>m.type === 'attributes' && m.target === nav && m.attributeName === 'class' && (m.oldValue || '').includes('compact') !== nav.classList.contains('compact'));
    if(resized){ stop(); later(520); return; }
    if(list.some(m=>m.type !== 'attributes' || m.target === document.documentElement)) later();
  });
  const observe = ()=>{
    watch.disconnect();
    if(nav){ watch.observe(nav, {attributes:true, attributeFilter:['class'], attributeOldValue:true}); barButtons(nav).forEach(b=>watch.observe(b, {childList:true, subtree:true, characterData:true})); }
    watch.observe(document.documentElement, {attributes:true, attributeFilter:['class', 'lang', 'dir']});
  };
  // Only a new width moves the tabs (Safari's toolbars change the height while scrolling).
  let wasWidth = window.innerWidth;
  window.addEventListener('resize', ()=>{ if(window.innerWidth !== wasWidth){ wasWidth = window.innerWidth; stop(); } later(200); });
  document.fonts?.ready?.then(()=>later(0));
  return {
    live:()=>live,
    holding:()=>live && (held || pid !== null),
    /* A page with moving light came or went: the icons change to match the glass. */
    tone(){ const k = document.documentElement.dataset.sky || ''; if(k !== toned){ toned = k; if(live) later(0); } },
    /* The tab bar was drawn (again) or the screen changed. */
    sync(){
      const bar = document.querySelector('.bottomnav');
      if(!wanted() || !bar){ stop(); return; }
      if(bar !== nav || !live){ build().then(observe); return; }
      const i = activeIndex();
      if(!held && (i !== active || Math.abs(tx - cellX(i)) > .01)){ choose(i); run(); }
    },
    /* A finger swiping the page moves the glass along (1.5 = halfway between the second and third tab). */
    follow(pos){
      if(!live || held) return false;
      const n = geo.cells.length, p = Math.max(0, Math.min(n - 1, pos)), a = Math.floor(p), b = Math.min(n - 1, a + 1);
      tx = cellX(a) + (cellX(b) - cellX(a)) * (p - a); active = Math.round(p); carry = false; run();
      return true;
    },
    state:()=>({S:{...S}, active, live, geo:geo && {BW:geo.BW, BH:geo.BH, cells:geo.cells.map(c=>({x:c.x, w:c.w}))}})
  };
})();
/* ============ Switches you can slide ============
   Record's filters, Manage's sections and the small switches share one look: a highlight sits
   under the chosen part and glides to the next one you tap. */
const SEG_ROWS = '.manage-sections,.pill-seg';   // Record's filters are chips (2026-12-08)
const segPills = seg=>[...seg.querySelectorAll('.tab-pill,.manage-section,.pill-seg-btn')];
const segIsOn = el=>el.classList.contains('active') || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true';
const segs = ()=>[...document.querySelectorAll(SEG_ROWS)].filter(seg=>seg.classList.contains('seg'));
/* Where x falls along a row of buttons: the nearest one, and a fractional
   position (1.5 = halfway between the second and third). */
function slotAt(buttons, x){
  const c = buttons.map(el=>{ const r = el.getBoundingClientRect(); return r.left+r.width/2; });
  const order = c.map((v,k)=>[v,k]).sort((m,n)=>m[0]-n[0]);
  let pos = order[order.length-1][1], best = 0;
  c.forEach((v,k)=>{ if(Math.abs(v-x) < Math.abs(c[best]-x)) best = k; });
  if(x <= order[0][0]) pos = order[0][1];
  else for(let k=0;k<order.length-1;k++){ const [c1,i1]=order[k],[c2,i2]=order[k+1]; if(x<=c2){ pos = i1+(i2-i1)*((x-c1)/(c2-c1)); break; } }
  return {index:best, pos};
}
/* Measuring and moving are kept apart, so a page with several rows is laid out once for all of them
   (measuring one row after moving another's lens made the browser lay the page out again each time). */
function segMeasure(seg){
  if(seg.classList.contains('held')) return null;  // while a finger is on it, the finger decides
  const lens = seg.querySelector('.seg-lens'), on = segPills(seg).find(segIsOn);
  if(!lens) return null;
  const w = on ? on.offsetWidth : 0;
  return {seg, lens, w, x:w ? on.offsetLeft : 0};
}
function segApply(m){
  if(!m) return;
  const {seg, lens, w, x} = m;
  if(!w){ lens.style.opacity = '0'; return; }
  lens.style.opacity = '1';
  lens.style.setProperty('--lx', x+'px'); lens.style.setProperty('--lw', w+'px');
  if(!seg.classList.contains('seg-ready')) seg.classList.add('seg-ready');
}
function segPlace(seg){ segApply(segMeasure(seg)); }
function enhanceSegments(){
  const fresh = [...document.querySelectorAll(SEG_ROWS)].filter(seg=>!seg.dataset.lens);
  if(!fresh.length) return;
  // All the lenses go in first, then every row is measured (one layout), then the lenses are placed.
  for(const seg of fresh){
    seg.dataset.lens = '1'; seg.classList.add('seg');
    const lens = document.createElement('span'); lens.className = 'seg-lens'; lens.setAttribute('aria-hidden', 'true');
    seg.prepend(lens);
    // A part switching on moves the lens. The row's own classes (seg-ready, held) don't: placing the lens
    // adds seg-ready, which used to place it (and lay the page out) a second time.
    new MutationObserver(list=>{ if(list.some(m=>m.target !== seg)) segPlace(seg); }).observe(seg, {subtree:true, attributes:true, attributeFilter:['class','aria-checked','aria-selected','aria-pressed']});
  }
  fresh.map(segMeasure).forEach(segApply);
}
// Switches are tap only (Rozh, 2026-12-08): no hold and slide. The highlight still glides to the part you tap.
window.addEventListener('resize', ()=>segs().forEach(segPlace));


document.addEventListener('keydown', e=>{ if(e.key==='Escape') closeLangMenu(); });

/* ---------- Page transitions ----------
   Like an iPhone's tab bar, tapping a screen cross-fades to it quickly; only a finger swiping the
   page slides it. Redrawing the same screen never plays an entrance animation. */
/* Tapping a tab, sliding the glass along the bar and swiping the page all move the pages the same way,
   like the iPhone Home Screen (Rozh, 2026-11-04): the two pages sit side by side and slide together,
   nothing else. They finish on a soft spring (0.5 s, no bounce) that starts at the finger's own speed.
   Only a transform moves, so phones draw it on the GPU without lag. Sections inside Manage still fade. */
const CARD = {settle:.33, turnAt:.35, flick:1.4, maxSpeed:5};
const PAGE_EASE = 'cubic-bezier(.25,.1,.25,1)';
let glide = null;
function endGlide(){
  if(!glide) return;
  glide.anims.forEach(a=>a.cancel());
  glide.ghost?.remove();
  glide.content.classList.remove('gliding', 'carding', 'shaping');
  glide.content.querySelectorAll('.cv-far').forEach(el=>el.classList.remove('cv-far'));
  glide = null;
}
/* A page sliding in draws every row of its lists (they normally skip rows off the screen, which would
   slide in blank), except rows well above or below the screen: they never come into view while it
   slides sideways, and laying out two months of History at once held up the tap. */
function markFarRows(content){
  const rows = content.querySelectorAll('.list-row,.hist-card,.item-row');
  if(rows.length < 30) return;
  const top = -window.innerHeight * .5, bottom = window.innerHeight * 1.5, far = [];
  for(const el of rows){ const b = el.getBoundingClientRect(); if(b.bottom < top || b.top > bottom) far.push(el); }
  far.forEach(el=>el.classList.add('cv-far'));
}
const FADE_FRAMES = {inn:[{opacity:0, transform:'translate3d(0,6px,0)'},{opacity:1, transform:'none'}], out:[{opacity:1},{opacity:0}]};
/* The first time a page opens, its rows fade up one after another, quickly; never again after, so it
   never slows anyone down. */
const LIST_ROWS = '.item-row,.hist-card,.rec-card,.ad-tile-card,.list-row,.unit-chip,.form-card';
function listsComeIn(content){
  if(reducedMotion()) return;
  [...content.querySelectorAll(LIST_ROWS)].slice(0, 12).forEach((row, i)=>{
    row.animate?.([{opacity:.6, transform:'translateY(5px)'}, {opacity:1, transform:'none'}], {duration:210, delay:Math.min(48, i * 8), easing:'cubic-bezier(.23,1,.32,1)', fill:'backwards'});
  });
}
/* A page's place when it sits off screens from the middle (0 in place, -1 one screen to the left). */
/* Title glides behind (Rozh's pick H, 2026-12-18): the pages slide flat, side by side, exactly like the Home
   Screen; each page's big title trails a little behind its page and lands a moment later, like a second layer.
   motion is the way the pages are moving (-1 left, 1 right): the title is held back against it. */
const TITLE_LAG = .32;
const cardLook = (off, w, clip = false)=>{
  const tx = Math.round(off * w);
  const look = {transform:`translate3d(${tx}px,0,0)`, borderRadius:''};
  // On a computer the page is cut at the edges of its own area, so it never slides under the sidebar.
  if(clip) look.clipPath = `inset(0 ${Math.max(0, tx)}px 0 ${Math.max(0, -tx)}px)`;   // the part past the area's edge is cut
  return look;
};
const titleLook = (off, w, motion)=>({transform:`translate3d(${((-motion * Math.min(1, Math.abs(off)) * w * TITLE_LAG) || 0).toFixed(1)}px,0,0)`});
const pageTitle = el=>el?.querySelector?.(':scope > .page-heading');
/* A page and its title at one place along the slide. */
function paintPage(el, off, w, motion, clip = false){
  if(!el) return;
  paintCard(el, cardLook(off, w, clip));
  const h = pageTitle(el); if(h) h.style.transform = motion ? titleLook(off, w, motion).transform : '';
}
function restPage(el){ if(!el) return; paintCard(el, CARD_REST); const h = pageTitle(el); if(h) h.style.transform = ''; }
const CARD_REST = {transform:'', borderRadius:'', clipPath:''};
/* The soft spring (critically damped, like an iPhone spring with no bounce): from progress p0 moving at
   v0 (screens per second) to target, as a list of points ~16 ms apart, so the browser plays it smoothly. */
function springPath(p0, v0, target){
  // A very fast flick would carry the pages past their place and off the screen (a blank flash): the
  // speed is capped and the pages never pass where they stop, as on the Home Screen.
  const w = 2 * Math.PI / CARD.settle, d0 = p0 - target, pts = [], up = target >= p0;
  v0 = Math.max(-CARD.maxSpeed, Math.min(CARD.maxSpeed, v0));
  let t = 0;
  for(;;){
    const raw = target + (d0 + (v0 + w * d0) * t) * Math.exp(-w * t);
    const p = up ? Math.min(target, raw) : Math.max(target, raw);
    pts.push(p);
    if((Math.abs(p - target) < .002 && t > .05) || t > 1.2){ pts[pts.length-1] = target; break; }
    t += 1 / 60;
  }
  return {pts, ms:Math.round((pts.length - 1) * 1000 / 60)};
}
/* Both pages along the spring: the old one leaves towards -dir, the new one arrives from dir. */
function cardFrames(dir, w, p0 = 0, v0 = 0){
  const {pts, ms} = springPath(p0, v0, 1);
  const clip = !isPhoneLayout();
  return {inn:pts.map(p=>cardLook(dir * (1 - p), w, clip)), out:pts.map(p=>cardLook(-dir * p, w)), innTitle:pts.map(p=>titleLook(dir * (1 - p), w, -dir)), outTitle:pts.map(p=>titleLook(-dir * p, w, -dir)), ms};
}
const paintCard = (el, look)=>{ for(const k in look) el.style[k] = look[k]; };
/* The page that is leaving, laid exactly where it was. Its parts are moved
   (not copied) into a fixed layer; the fresh page is then drawn into the emptied .content.
   Moving them makes the browser lay the whole page out again in the layer, which on a long page
   (two months of History, a few hundred items on Order) took longer than the slide itself: rows
   more than half a screen above or below the screen keep their size and skip their insides
   (.ghost-far), since they never come into view while the page slides sideways. */
function ghostSkipFar(content){
  const top = -window.innerHeight * .5, bottom = window.innerHeight * 1.5;
  const rows = content.querySelectorAll('.item-row,.list-row,.hist-card,.rc-li,.st-row,.mb-row');
  if(rows.length < 30) return;
  // All the measuring first (the page is laid out already), then the changes.
  const far = [];
  for(const el of rows){ const b = el.getBoundingClientRect(); if(b.bottom < top || b.top > bottom) far.push([el, b.height]); }
  for(const [el, h] of far){ el.classList.add('ghost-far'); el.style.height = h + 'px'; }
}
/* The sliding copies of pages sit inside the app, right after the page, so the top bar (profile, Rico,
   scanner, dollar rate) and the tab bar always stay on top of them (Rozh, 2026-12-18). */
function ghostHost(layer){
  const main = document.querySelector('#app > .content');
  if(main) main.after(layer); else document.body.appendChild(layer);
}
function pageGhost(content){
  // Measured where it sits at rest: after a swipe the page is still slid sideways under the finger, and
  // measuring it there would move the copy twice, off the screen.
  const slid = content.style.transform;
  content.style.transform = '';
  const r = content.getBoundingClientRect();
  content.style.transform = slid;
  const scrolled = inAppFrame() ? content.scrollTop : 0;
  ghostSkipFar(content);
  const layer = document.createElement('div');
  layer.className = 'page-ghost'; layer.setAttribute('aria-hidden','true');
  // A phone: the layer is the whole screen wide, so a page's round corners are never cut off at its edge.
  const full = isPhoneLayout();
  Object.assign(layer.style, full ? {left:'0px', width:'100vw'} : {left:r.left+'px', width:r.width+'px'});
  const copy = content.cloneNode(false);
  copy.removeAttribute('id');
  while(content.firstChild) copy.appendChild(content.firstChild);
  copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  Object.assign(copy.style, {top:r.top+'px', width:r.width+'px', height:r.height+'px', transform:content.style.transform || ''});
  if(full) copy.style.left = r.left + 'px';
  layer.appendChild(copy);
  ghostHost(layer);
  // Only a scrolled copy is scrolled: setting it (even to 0) made the browser lay the leaving page out at
  // once, and then the new page a second time.
  if(scrolled) copy.scrollTop = scrolled;
  return {layer, copy};
}
function goView(view, {fromOffset=0, speed=0, peek=null, keepLens=false, fromAsk=false} = {}){
  if(recipeView(state.view) && view!==state.view && recipeBook.dirty){peek?.layer.remove();recipeLeave().then(ok=>{if(ok)goView(view,{fromAsk});});return;}
  if(recipeView(state.view) && view!==state.view) recipeBook.page = recipeBook.editing ? recipeBook.page : 'list';
  closeLangMenu();setMoreOpen(false);
  if(fromAsk && view === 'assistant' && canOpen(view)){
    document.documentElement.classList.add('ask-session');
  }
  // His own tab, pressed while his page from the small chat is open: his own sidebar comes in.
  if(!fromAsk && view === 'assistant' && state.view === view && document.documentElement.classList.contains('ask-session')){
    document.documentElement.classList.remove('ask-session'); rico.askFrom = null; render(); return;
  }
  if(!view || view === state.view || !canOpen(view)){ peek?.layer.remove(); return; }
  firstPageDue = false;
  if(view !== 'admin') state.adminPage = null;
  const shape = !fromOffset && !peek && !fromAsk ? pageShape.on(view) : 0, midway = shape && glide?.shape ? pageShape.now(glide.anims) : null;
  endGlide();
  const dir = (Math.sign(viewIndex(view) - viewIndex(state.view)) || 1) * (isRtl() ? -1 : 1);
  const old = document.querySelector('.content');
  const width = old ? old.getBoundingClientRect().width : window.innerWidth;
  // Within Manage the sections switch like a segmented control: a quick fade. Everything else is the card stack.
  const slide = !!fromOffset || !(managedView(state.view) && managedView(view));
  const start = fromOffset ? Math.min(1, Math.abs(fromOffset) / (width || 1)) : 0;
  const frames = !fromAsk && old && old.animate && !reducedMotion() ? (slide ? cardFrames(dir, width, start, speed) : {inn:[...FADE_FRAMES.inn], out:[...FADE_FRAMES.out]}) : null;
  // The place is saved before the old page moves into its slide-out copy (that empties the page).
  viewMemory.set(state.view, {query:state.catalogQuery || '', top:scrollBox().scrollTop});
  const ghost = frames?.out ? pageGhost(old) : null;
  const remembered = viewMemory.get(view);
  if(view === 'assistant') state.ricoBack = state.view;   // Rico's back button returns here
  state.catalogQuery = remembered?.query || ''; state.view = view;
  if(view === 'assistant') ricoMiniClose(true);
  if(recipeView(view) && recipeBook.data && !recipeBook.editing)setTimeout(recipeLoad,0);
  if(view === 'minibar') minibarLoad();
  if(view === 'record'){ state.recordFilter = 'all'; state.recordLimit = RECORD_PAGE_SIZE; }
  // Receipts opens on its list (Rozh, 2026-12-16); Transfers on its form (what was being typed stays in it).
  if(view === 'receipts'){ rr.page = 'list'; rr.id = null; rr.seg = null; rrLoad(true); }
  if(view === 'transfers'){ tf.page = 'edit'; tf.id = null; tfLoad(true); }
  if(view === 'waste' || view === 'meals') klLoad(true);
  if(view === 'stock'){ pw.failed = false; stockLoad(); }
  if(view === 'levels') lv.failed = false; else lvPageClose(true);
  render();
  scrollBox().scrollTo({top:remembered?.top || 0});
  // The swipe's preview of this page is replaced by the page itself, in the same place.
  peek?.layer.remove();
  // With the small (scrolled) tab bar, after a tap or a swipe, the bar grows back only once the pages
  // have settled: the bar and the page moving at the same time read as a stutter.
  const growAfter = !!frames && !!document.querySelector('.bottomnav.compact');
  if(growAfter){ barQuietUntil = performance.now() + 1200; barLastY = scrollBox().scrollTop; paintToTop(); }
  else quietBar();
  if(view === 'record') refreshActivity();
  if(view === 'admin') refreshDevices();
  if(!keepLens) placeNavIndicator();
  const content = document.querySelector('.content');
  if(!fromAsk && !remembered && content && !shape) listsComeIn(content);
  if(!frames || !content){ ghost?.layer.remove(); if(content) restPage(content); if(growAfter) quietBar(); return; }
  if(shape){
    restPage(content);
    content.classList.add('gliding', 'shaping'); ghost?.layer.classList.add('shaping');
    const g = pageShape.go(content, ghost?.copy, shape, midway), mine = glide = {anims:g.anims, ghost:ghost?.layer, content, shape:g};
    setTimeout(()=>{ if(glide === mine) endGlide(); if(growAfter && state.view === view) quietBar(); }, g.end + 20);
    return;
  }
  // After a swipe the pages carry on from where the finger left them, at its speed.
  const opts = slide ? {duration:Math.max(16, frames.ms), easing:'linear'} : {duration:160, easing:PAGE_EASE};
  restPage(content);
  content.classList.add('gliding');
  if(slide) { markFarRows(content); content.classList.add('carding'); }
  const anims = [content.animate(frames.inn, opts)];
  if(ghost) anims.push(ghost.copy.animate(frames.out, opts));
  if(frames.innTitle){
    const tIn = pageTitle(content), tOut = pageTitle(ghost?.copy);
    if(tOut) tOut.style.transform = '';
    if(tIn) anims.push(tIn.animate(frames.innTitle, opts));
    if(tOut) anims.push(tOut.animate(frames.outTitle, opts));
  }
  glide = {anims, ghost:ghost?.layer, content};
  const mine = glide;
  anims[0].finished.then(()=>{ if(glide === mine) endGlide(); if(growAfter && state.view === view) quietBar(); }, ()=>{ if(growAfter) quietBar(); });
}

/* Swipe the page sideways to move between the tabs (phones), like the iPhone's Home Screen: the next
   page is already there beside this one and both follow the finger; let go and they carry on at the
   finger's speed (a short flick is enough: the release speed is projected forward, as iOS does). Past
   the first or last tab the page resists, more the further it is pulled. Anything that scrolls
   sideways on its own, inputs, steppers and open dialogs are left alone. */
const rubberband = (x, size, c = .55)=> (x * size * c) / (size + c * Math.abs(x));
/* The neighbouring page, drawn beside this one in a layer of its own (with its remembered place). */
function pagePeek(view, content){
  const r = content.getBoundingClientRect(), top = viewMemory.get(view)?.top || 0;
  const layer = document.createElement('div');
  layer.className = 'page-ghost page-peek'; layer.setAttribute('aria-hidden','true');
  // A phone: the layer is the whole screen wide, so a page's round corners are never cut off at its edge.
  const full = isPhoneLayout();
  Object.assign(layer.style, full ? {left:'0px', width:'100vw'} : {left:r.left+'px', width:r.width+'px'});
  const copy = content.cloneNode(false);
  copy.removeAttribute('id'); copy.classList.remove('gliding');
  copy.innerHTML = peekHtml(view);
  copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  if(inAppFrame()) Object.assign(copy.style, {top:r.top+'px', width:r.width+'px', height:r.height+'px', transform:''});
  else Object.assign(copy.style, {top:(r.top + window.scrollY - top)+'px', width:r.width+'px', transform:''});
  if(full) copy.style.left = r.left + 'px';
  layer.appendChild(copy);
  ghostHost(layer);
  if(inAppFrame()) copy.scrollTop = top;
  return {view, layer, copy};
}
(function initPageSwipe(){
  let g = null;
  const blocked = el=>(typeof featureOn === 'function' && featureOn('swipe') && el.closest('.item-row')) || el.closest('input,textarea,select,.stepper,.order-tabs,.record-filters,.manage-sections,.pill-seg,.rico-composer,.bottom-stack,.item-sort-list,.day-chips,.unit-grid,.rico-picker-list,.rico-chips,.data-table-scroll,#modalRoot .modal-overlay,.ctx-layer,.lang-layer');
  const dropPeek = s=>{ s.peek?.layer.remove(); s.peek = null; };
  // A row that scrolls sideways (the Recipes category pills, any carousel) keeps its own swipe: the
  // page doesn't go to the next tab from inside it (Rozh's video, 2026-12-07).
  const sideScroller = (el, stop)=>{
    for(let n = el; n && n !== stop; n = n.parentElement){
      if(n.scrollWidth > n.clientWidth + 2){ const o = getComputedStyle(n).overflowX; if(o === 'auto' || o === 'scroll') return true; }
    }
    return false;
  };
  document.addEventListener('pointerdown', e=>{
    if(!isPhoneLayout() || e.pointerType==='mouse' || !state.account) return;
    const content = e.target.closest('.content');
    if(!content || blocked(e.target) || sideScroller(e.target, content) || !state.tabs.includes(mainView(state.view)) || state.adminPage) return;
    g = {x:e.clientX, y:e.clientY, id:e.pointerId, content, dx:0, mode:null, peek:null, moves:[{x:e.clientX, t:performance.now()}]};
  }, {passive:true});
  document.addEventListener('pointermove', e=>{
    if(!g || e.pointerId!==g.id) return;
    const dx = e.clientX-g.x, dy = e.clientY-g.y;
    if(!g.mode){
      if(Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      g.mode = Math.abs(dx) > Math.abs(dy)*1.3 ? 'x' : 'y';
      if(g.mode === 'x'){ endGlide(); document.body.classList.add('page-swiping'); g.content.classList.add('carding'); }
    }
    if(g.mode !== 'x') return;
    g.moves.push({x:e.clientX, t:performance.now()});
    if(g.moves.length > 6) g.moves.shift();
    const rtl = isRtl() ? -1 : 1, i = state.tabs.indexOf(mainView(state.view)), w = g.content.getBoundingClientRect().width || window.innerWidth;
    const next = i - Math.sign(dx)*rtl;
    const edge = !dx || next < 0 || next >= state.tabs.length;
    g.dx = edge ? rubberband(dx, w) : dx;
    if(edge){ dropPeek(g); paintPage(g.content, g.dx / w, w, 0); placeNavIndicator(); return; }
    // Under the finger this page and the next one move side by side, like the Home Screen; their titles trail.
    const f = Math.min(1, Math.abs(g.dx) / w), side = Math.sign(g.dx);
    paintPage(g.content, side * f, w, side);
    if(g.peek?.view !== state.tabs[next]){ dropPeek(g); g.peek = pagePeek(state.tabs[next], g.content); }
    paintPage(g.peek.copy, -side * (1 - f), w, side);
    setLensPosition(i + (-g.dx*rtl)/w);
  }, {passive:true});
  const end = e=>{
    if(!g || e.pointerId!==g.id) return;
    const s = g; g = null;
    document.body.classList.remove('page-swiping');
    if(s.mode !== 'x'){ dropPeek(s); return; }
    // A sideways swipe that started on a button must not also press it.
    const swallow = ev=>{
      if(!s.content.contains(ev.target)) return;
      ev.stopPropagation(); ev.preventDefault();
      document.removeEventListener('click', swallow, {capture:true});
    };
    document.addEventListener('click', swallow, {capture:true});
    setTimeout(()=>document.removeEventListener('click', swallow, {capture:true}), 350);
    const rtl = isRtl() ? -1 : 1, i = state.tabs.indexOf(mainView(state.view)), w = s.content.getBoundingClientRect().width || window.innerWidth;
    // The finger's speed over its last few moves, in pixels per millisecond.
    const first = s.moves[0], last = s.moves[s.moves.length-1];
    const v = last.t - first.t > 0 ? (last.x - first.x) / (last.t - first.t) : 0;
    // How far along the page turn is (0 to 1) and how fast it is moving, in screens per second.
    const side = Math.sign(s.dx), f = Math.min(1, Math.abs(s.dx) / w), speed = side * v * 1000 / w;
    const next = i - side*rtl;
    // Past a third of the way, or a quick flick, turns the page; a flick back keeps it.
    const go = (f > CARD.turnAt || speed > CARD.flick) && speed > -CARD.flick;
    if(go && s.peek && next >= 0 && next < state.tabs.length){
      // The new page carries on from where the finger left it, at the finger's speed.
      goView(state.tabs[next], {fromOffset:s.dx, speed, peek:s.peek});
      return;
    }
    // Not far enough: the pages spring back the way they came.
    const {pts, ms} = springPath(f, -speed, 0), back = {duration:Math.max(16, ms), easing:'linear'};
    restPage(s.content);
    const home = s.content.animate?.(pts.map(p=>cardLook(side * p, w)), back);
    // The titles carry on from where the finger left them.
    pageTitle(s.content)?.animate?.(pts.map(p=>titleLook(side * p, w, side)), back);
    const rest = ()=>{ if(!glide) s.content.classList.remove('carding'); };
    if(home) home.finished.then(rest, ()=>{}); else rest();
    if(s.peek){
      const peek = s.peek, a = peek.copy.animate?.(pts.map(p=>cardLook(-side * (1 - p), w)), back);
      pageTitle(peek.copy)?.animate?.(pts.map(p=>titleLook(-side * (1 - p), w, side)), back);
      paintPage(peek.copy, -side, w, 0);
      if(a) a.finished.then(()=>peek.layer.remove(), ()=>peek.layer.remove()); else peek.layer.remove();
    }
    placeNavIndicator();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
})();
window.addEventListener('resize', ()=>requestAnimationFrame(placeNavIndicator));

/* Typing on a phone. iOS slides the whole screen up to show a field the
   keyboard would cover, which drags the top bar away and leaves the tab bar
   floating on the keyboard. Instead: a tapped field in the lower half is
   first brought up under the top bar (so the keyboard never covers it and
   nothing else has to move), the tab bar steps aside while typing, and
   popups stay centred in the part of the screen that is still visible. */
const TEXT_ENTRY = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]),textarea,select';
(function initTyping(){
  let start = null;
  document.addEventListener('touchstart', e=>{ start = e.touches[0] ? e.touches[0].clientY : null; }, {passive:true});
  document.addEventListener('touchend', e=>{
    const field = e.target.closest && e.target.closest(TEXT_ENTRY);
    const moved = start === null || !e.changedTouches[0] || Math.abs(e.changedTouches[0].clientY - start) > 10;
    // (The app frame needs none of this: it shrinks above the keyboard instead.)
    if(!field || moved || field === document.activeElement || !isPhoneLayout() || inAppFrame() || field.dataset.pad || !field.closest('.content')) return;   // our own number pad looks after its box itself
    const r = field.getBoundingClientRect();
    if(r.bottom < window.innerHeight * .42) return;
    const top = (document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0) + 14;
    window.scrollBy({top:r.top - top, behavior:'instant'});
  }, {passive:true});
  const typing = on=>document.body.classList.toggle('typing', on);
  document.addEventListener('focusin', e=>typing(!!e.target.matches?.(TEXT_ENTRY)));
  // Search bars (Rozh, 2026-12-18): the whole bar is the typing area (text cursor anywhere on it, a click
  // anywhere puts the caret in), and the Mac's spelling bubble never covers what is typed.
  document.addEventListener('pointerdown', e=>{
    const wrap = e.target.closest?.('.search-wrap'); if(!wrap || e.target.closest('input,button,a')) return;
    const input = wrap.querySelector('input'); if(!input) return;
    e.preventDefault(); input.focus(); const n = input.value.length; try{ input.setSelectionRange(n, n); }catch{}
  });
  document.addEventListener('focusin', e=>{
    const f = e.target; if(!f.matches?.('input[type="search"],.search-wrap input')) return;
    for(const [k, v] of [['autocorrect', 'off'], ['autocapitalize', 'off'], ['spellcheck', 'false'], ['autocomplete', 'off']]) if(!f.hasAttribute(k)) f.setAttribute(k, v);
  });
  document.addEventListener('focusout', ()=>setTimeout(()=>typing(!!document.activeElement?.matches?.(TEXT_ENTRY)), 60));
  const vv = window.visualViewport;
  if(!vv) return;
  // The keyboard opening fires a burst of viewport events. Following each one made the whole app shake,
  // so the frame is resized once the burst settles, and the field is brought into sight only if it is hidden.
  // While a box is being typed in, a drag on the screen can move the visible part of the page itself
  // (iOS lets it slide over the frame while the keyboard is up) instead of the list. The frame then
  // follows it, and the screen used to jump back to where it was: the list "would not scroll". Now the
  // list is scrolled by the same distance at the same moment, so what the finger moved stays where it went.
  let fitTimer = 0, lastH = 0, lastTop = 0;
  const fit = ()=>{
    const root = document.documentElement.style;
    const top = vv.offsetTop, slid = top - lastTop; lastTop = top;
    const resized = Math.abs(vv.height - lastH) > 40; lastH = vv.height;
    const field = document.activeElement;
    if(slid && !resized && inAppFrame() && field?.matches?.(TEXT_ENTRY) && field.closest('.content')) scrollBox().scrollTop += slid;
    root.setProperty('--vv-top', top + 'px');
    root.setProperty('--vv-height', vv.height - (parseFloat(root.getPropertyValue('--pad-h')) || 0) + 'px');
    if(!resized || !inAppFrame() || !field?.matches?.(TEXT_ENTRY) || !field.closest('.content')) return;
    requestAnimationFrame(()=>{
      const r = field.getBoundingClientRect(), box = scrollBox().getBoundingClientRect();
      if(r.top < box.top + 8 || r.bottom > box.bottom - 8) field.scrollIntoView({block:'center'});
    });
  };
  const settle = ()=>{ clearTimeout(fitTimer); fitTimer = setTimeout(fit, 90); };
  vv.addEventListener('resize', settle); vv.addEventListener('scroll', settle); fit();
})();

/* Our own list for every dropdown: the select stays (it holds the value and fires 'change', so forms and
   tests work as before) but is hidden under a button that opens a sheet from the bottom, with search when long.
   A select can opt out with data-native. */
function selLabel(sel){ const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; }
function selSync(sel){ const b = sel._selBtn; if(!b) return; b.querySelector('span').textContent = selLabel(sel); b.classList.toggle('placeholder', !sel.value); b.disabled = sel.disabled; }
function enhanceSelects(root = document){
  root.querySelectorAll('select:not([data-native]):not(.sel-native)').forEach(sel=>{
    sel.classList.add('sel-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sel-btn';
    btn.innerHTML = '<span dir="auto"></span><i aria-hidden="true"></i>';
    if(sel.id){ btn.id = sel.id + 'Btn'; document.querySelector(`label[for="${CSS.escape(sel.id)}"]`)?.setAttribute('for', btn.id); }
    if(sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
    sel._selBtn = btn; sel.after(btn);
    btn.addEventListener('pointerdown', e=>{ if(document.activeElement?.matches?.('input,textarea')) e.preventDefault(); });
    // A computer (and the unit of a receipt or transfer line anywhere): a neat menu right under the box,
    // like a Mac's. A phone gets the sheet from the bottom, easy to reach with a thumb.
    // A second tap on the box while its menu is open closes the menu (2026-12-08), it never opens it again.
    btn.onclick = ()=>{
      if(btn.getAttribute('aria-expanded') === 'true'){ document.querySelector('.sel-pop')?._close?.(); closeSelSheet(); btn.setAttribute('aria-expanded', 'false'); return; }
      sel.hasAttribute('data-inline') || !isPhoneLayout() || btn.closest('.sel-sheet') ? openSelPop(sel) : openSelSheet(sel);
    };
    sel.addEventListener('change', ()=>selSync(sel));
    new MutationObserver(()=>selSync(sel)).observe(sel, {childList:true, subtree:true, attributes:true, attributeFilter:['disabled']});
    selSync(sel);
  });
}
function selTitle(sel){
  const lab = sel._selBtn?.id && document.querySelector(`label[for="${CSS.escape(sel._selBtn.id)}"]`);
  return (lab?.textContent || sel.closest('.field')?.querySelector('label')?.textContent || sel.getAttribute('aria-label') || '').trim();
}
/* Search lists work like a Mac menu: one highlighted row (.hi), moved by the mouse and by the arrow keys
   alike, and Enter picks it. A finger never highlights anything. keys: the search box that takes the keys. */
function listHighlight(list, rows, keys){
  if(!list) return;
  const set = (row, scroll)=>{
    list.querySelectorAll('.hi').forEach(r=>{ if(r !== row) r.classList.remove('hi'); });
    if(!row) return;
    row.classList.add('hi');
    if(scroll) row.scrollIntoView({block:'nearest'});
  };
  list.addEventListener('pointermove', e=>{
    if(e.pointerType !== 'mouse') return;
    const row = e.target.closest(rows);
    if(row && list.contains(row) && !row.disabled && !row.classList.contains('hi')) set(row);
  });
  keys?.addEventListener('keydown', e=>{
    if(!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key) || list.hidden || e.isComposing) return;
    const all = [...list.querySelectorAll(rows)].filter(r=>!r.disabled);
    const at = all.findIndex(r=>r.classList.contains('hi'));
    if(e.key === 'Enter'){ if(at >= 0){ e.preventDefault(); all[at].click(); } return; }
    if(!all.length) return;
    e.preventDefault();
    const down = e.key === 'ArrowDown';
    set(all[at < 0 ? (down ? 0 : all.length - 1) : (at + (down ? 1 : -1) + all.length) % all.length], true);
  });
}
/* A small menu that opens right under its box (units on receipt and transfer lines): the choices with a
   check by the chosen one. Arrow keys and Enter work, Escape or a click outside closes it. */
function openSelPop(sel, {followAnchor=false} = {}){
  const btn = sel._selBtn;
  closeSelSheet(btn);
  document.querySelector('.sel-pop')?._close?.();
  const opts = [...sel.options].filter(o=>!o.hidden).map(o=>({value:o.value, label:o.textContent, on:o.selected}));
  const pop = document.createElement('div');
  pop.className = 'sel-pop' + (btn.closest('.sel-sheet,.modal-overlay') ? ' on-sheet' : ''); pop.setAttribute('role', 'listbox');
  // A long list can be searched, like the supplier list.
  const long = opts.length > 12;
  pop.innerHTML = (long ? `<label class="sel-pop-search">${ICON_SEARCH}<input type="search" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" placeholder="${esc(t('selSearch'))}" aria-label="${esc(t('selSearch'))}"></label>` : '') + opts.map(o=>`<button type="button" class="sel-pop-opt${o.on ? ' on' : ''}" role="option" aria-selected="${o.on}" data-v="${esc(o.value)}"><span class="sel-pop-tick" aria-hidden="true">${o.on ? ICON_CHECK : ''}</span><span dir="auto">${esc(o.label)}</span></button>`).join('');
  document.body.appendChild(pop);
  const position = () => {
    // Wide enough for the longest option on one line (a chosen "App and Telegram" never wraps).
    pop.style.width = 'max-content';
    const r = btn.getBoundingClientRect(), w = Math.min(innerWidth - 16, Math.max(r.width, 160, Math.ceil(pop.offsetWidth) + 2)), h = pop.offsetHeight;
    const below = innerHeight - r.bottom > h + 12;
    pop.style.width = w + 'px';
    // Lined up with the button's start edge, like a Mac menu (its end edge in Kurdish and Arabic).
    const rtl = getComputedStyle(btn).direction === 'rtl';
    pop.style.left = Math.max(8, Math.min(rtl ? r.right - w : r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = (below ? Math.max(8,r.bottom + 6) : Math.max(8,Math.min(innerHeight - h - 8,r.top - h - 6))) + 'px';
    pop.style.transformOrigin = below ? '50% 0' : '50% 100%';
    pop.classList.toggle('up', !below);
  };
  position();
  btn.setAttribute('aria-expanded', 'true');
  let items = [...pop.querySelectorAll('.sel-pop-opt')];
  const all = items;
  let at = Math.max(0, items.findIndex(b=>b.classList.contains('on')));
  const mark = ()=>all.forEach(b=>b.classList.toggle('kb', b === items[at]));
  const close = (focusBtn = true)=>{ pop.remove(); btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', keys, true); removeEventListener('scroll', gone, true); if(focusBtn) btn.focus({preventScroll:true}); };
  // Always tells the form (even the same unit), which then goes back to the amount: Enter goes on from there.
  const choose = v=>{ close(false); sel.value = v; for(const kind of ['input', 'change']) sel.dispatchEvent(new Event(kind, {bubbles:true})); };
  const outside = e=>{ if(!pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(false); };
  const gone = e=>{
    if(pop.contains(e.target)) return;
    if((followAnchor || pop.contains(document.activeElement)) && btn.isConnected) position(); else close(false);
  };
  const keys = e=>{
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    // Tab (and the arrows) go through the choices, round and round; Enter picks one.
    // The unit-menu key (Tab unless changed) and the arrows go through the choices; Enter (or the next-item key) picks.
    else if(e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab' || (typeof rrKeyOf === 'function' && rrCombo_(e) === rrKeyOf('unit_menu'))){ e.preventDefault(); e.stopPropagation(); at = (at + (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? items.length - 1 : 1)) % items.length; mark(); }
    else if(e.key === ' ' && e.target.matches?.('input')) return;   // a space in the search
    else if(e.key === 'Enter' || e.key === ' ' || (typeof rrKeyOf === 'function' && rrCombo_(e) === rrKeyOf('next'))){ e.preventDefault(); e.stopPropagation(); if(items[at]) choose(items[at].dataset.v); }
  };
  items.forEach((b, i)=>{
    b.onclick = ()=>choose(b.dataset.v);
    // The mouse moves the same highlight as the keys (a Mac menu has one highlighted row).
    b.onpointermove = e=>{ if(e.pointerType === 'mouse' && items[at] !== b){ at = items.indexOf(b); mark(); } };
  });
  pop.querySelector('.sel-pop-search input')?.addEventListener('input', e=>{
    const q = e.target.value.trim(), hits = q ? new Set(globalThis.RicottaSearch.rank(opts, q, o=>o.label).map(o=>opts.indexOf(o))) : null;
    all.forEach((b, i)=>{ b.hidden = !!hits && !hits.has(i); });
    items = all.filter(b=>!b.hidden); at = 0; mark();
  });
  if(long && !matchMedia('(pointer: coarse)').matches) pop.querySelector('input').focus({preventScroll:true});
  pop._close = ()=>close(false);
  addEventListener('pointerdown', outside, true); addEventListener('keydown', keys, true); addEventListener('scroll', gone, true);
  mark();
}
let activeSelSheet = null;
/* from: what was pressed. A list or number pad opened by a box inside a sheet leaves that sheet open. */
function closeSelSheet(from = null){ if(!from?.closest?.('.sel-sheet')) activeSelSheet?.(); }
function openSelSheet(sel){
  closeSelSheet();
  document.activeElement?.blur?.();   // close the keyboard first, so the sheet has the screen
  // "Choose a supplier" and similar are prompts, not choices: they stay on the button but not in the list.
  const prompts = [t('chooseSupplier'), t('chooseUnit')];
  const opts = [...sel.options].filter(o=>(!o.disabled || o.selected) && !(o.value === '' && prompts.includes(o.textContent))).map(o=>({value:o.value, label:o.textContent, on:o.selected}));
  const long = opts.length > 9;
  const wrap = document.createElement('div');
  wrap.id = 'selSheet'; wrap.className = 'sel-sheet';
  wrap.innerHTML = `<div class="sel-scrim"></div><div class="sel-panel" role="dialog" aria-modal="true" aria-label="${esc(selTitle(sel))}">
    <div class="sel-grab"></div><div class="sel-title">${esc(selTitle(sel))}</div>
    ${long ? `<div class="search-wrap sel-search">${ICON_SEARCH}<input class="search-input" type="search" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" placeholder="${esc(t('selSearch'))}"></div>` : ''}
    <div class="sel-list" role="listbox"></div></div>`;
  const under = pageLayerTop(); if(under >= 300) wrap.style.zIndex = under + 1;   // above a phone draft or the camera
  document.body.appendChild(wrap);
  const list = wrap.querySelector('.sel-list');
  const paint = q=>{
    const shown = globalThis.RicottaSearch.rank(opts,q,o=>o.label);
    list.innerHTML = shown.length ? shown.map(o=>`<button type="button" class="sel-opt${o.on ? ' on' : ''}${o.value === '' ? ' none' : ''}" role="option" aria-selected="${o.on}" data-v="${esc(o.value)}"><span dir="auto">${esc(o.label)}</span>${o.on ? ICON_CHECK : ''}</button>`).join('')
      : `<div class="field-hint">${esc(t('noSearchResults'))}</div>`;
  };
  paint('');
  let closed = false;
  const close = (velocity = 0)=>{
    if(closed) return; closed = true;
    if(activeSelSheet === close) activeSelSheet = null;
    sheetLeave(wrap, velocity);
    document.removeEventListener('keydown', onKey, true);
    if(sel._selBtn?.isConnected) sel._selBtn.focus({preventScroll:true});
  };
  activeSelSheet = close;
  const onKey = e=>{
    if(modalAboveSheet()) return;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if(e.key !== 'Tab') return;
    const buttons = [...wrap.querySelectorAll('input,button')].filter(el=>!el.disabled);
    const first = buttons[0], last = buttons[buttons.length - 1];
    if(e.shiftKey && (document.activeElement === first || !wrap.contains(document.activeElement))){ e.preventDefault(); last?.focus(); }
    else if(!e.shiftKey && (document.activeElement === last || !wrap.contains(document.activeElement))){ e.preventDefault(); first?.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  wrap.querySelector('.sel-scrim').onclick = ()=>close();
  attachSheetDrag(wrap, close);
  wrap.querySelector('.sel-search input')?.addEventListener('input', e=>paint(e.target.value));
  listHighlight(list, '.sel-opt', wrap.querySelector('.sel-search input') || wrap);
  list.onclick = e=>{
    const b = e.target.closest('[data-v]'); if(!b) return;
    if(sel.value !== b.dataset.v){ sel.value = b.dataset.v; sel.dispatchEvent(new Event('input', {bubbles:true})); sel.dispatchEvent(new Event('change', {bubbles:true})); }
    selSync(sel); close();
  };
  requestAnimationFrame(()=>{
    if(closed) return;
    const chosen = list.querySelector('.on');
    chosen?.scrollIntoView({block:'center'});
    // On a phone the keyboard opens only when the person taps the search box.
    const touch = matchMedia('(pointer: coarse)').matches;
    ((!touch && wrap.querySelector('.sel-search input')) || chosen || list.querySelector('button'))?.focus({preventScroll:true});
  });
}
// Dropdowns drawn after the page (modals) get the same list.
new MutationObserver(muts=>{ if(muts.some(m=>[...m.addedNodes].some(n=>n.nodeType === 1 && (n.matches('select') || n.querySelector('select'))))) enhanceSelects(); })
  .observe(document.documentElement, {childList:true, subtree:true});

/* Our own number pad (phones and tablets; Rozh, 2026-12-24: never the phone's own). Every box for a number, a
   PIN or a phone number gets it: the box keeps its cursor and its focus (so every form works as with typing), only
   the phone's keyboard stays away (inputmode none) and this pad slides up. The sign-in page has its own keys.
   On a computer the boxes are typed into. */
const PAD_TOUCH = matchMedia('(pointer: coarse)'), PAD_BOXES = 'input:is([inputmode=numeric],[inputmode=decimal],[inputmode=tel]):not(.pin-input)';
function enhancePads(root = document){
  if(!PAD_TOUCH.matches) return;
  root.querySelectorAll(PAD_BOXES).forEach(inp=>{ inp.dataset.pad = {numeric:'int', decimal:'dec', tel:'tel'}[inp.inputMode]; inp.inputMode = 'none'; });
}
let padState = null;
function padSpace(h){
  document.documentElement.style.setProperty('--pad-h', h + 'px');
  document.documentElement.classList.toggle('pad-open', h > 0);
  window.visualViewport?.dispatchEvent(new Event('resize'));   // the app's frame and its questions end above the pad
}
function padClose(){
  if(!padState) return;
  const {el, input} = padState; padState = null;
  if(document.activeElement === input) input.blur();
  padSpace(0);
  el.classList.add('out');
  setTimeout(()=>el.remove(), reducedMotion() ? 0 : 240);
}
function padFieldLabel(input){
  return (input.getAttribute('aria-label') || (input.id && document.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent) || input.closest('.field,label')?.querySelector('label,span')?.textContent || '').trim();
}
function padOpen(input){
  if(padState?.input === input) return;
  if(!padState){
    const el = document.createElement('div');
    el.className = 'pad-sheet';
    el.innerHTML = `<div class="pad-panel" role="group" aria-label="${esc(t('padLabel'))}">
      <div class="pad-head"><span class="pad-label" dir="auto"></span><button type="button" class="pad-done" tabindex="-1" data-pk="done">${esc(t('padDone'))}</button></div>
      <div class="pad-keys">${['1','2','3','4','5','6','7','8','9','.','0','del'].map(k=>`<button type="button" tabindex="-1" class="pad-key${k === 'del' ? ' pad-del' : ''}" data-pk="${k}" aria-label="${k === 'del' ? esc(t('delete')) : k}">${k === 'del' ? '<svg width="26" height="20" viewBox="0 0 26 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M8 1h15a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8L1 10z"/><path d="m12 7 6 6M18 7l-6 6"/></svg>' : k}</button>`).join('')}</div></div>`;
    document.body.appendChild(el);
    padState = {el};
    // The box keeps the cursor while the keys are pressed.
    for(const kind of ['pointerdown', 'mousedown']) el.addEventListener(kind, e=>e.preventDefault());
    // The digit comes with the finger, not when it lifts; holding delete clears the box.
    let hold = 0;
    el.addEventListener('pointerdown', e=>{
      const k = e.target.closest('[data-pk]')?.dataset.pk; if(!k || k === 'done' || !padState) return;
      haptic('selection'); padKey(k);
      if(k === 'del') hold = setTimeout(()=>padKey('clear'), 550);
    });
    for(const kind of ['pointerup', 'pointercancel']) el.addEventListener(kind, e=>{ clearTimeout(hold); if(kind === 'pointerup' && e.target.closest('.pad-done')) padClose(); });
    // A press from a screen reader has no pointer.
    el.addEventListener('click', e=>{ const k = e.target.closest('[data-pk]')?.dataset.pk; if(k === 'done') padClose(); else if(k && e.detail === 0) padKey(k); });
  }
  padState.input = input;
  const mark = padState.el.querySelector('.pad-key:nth-child(10)'), sign = {dec:'.', tel:'+'}[input.dataset.pad];
  mark.disabled = !sign; if(sign){ mark.dataset.pk = sign; mark.textContent = sign; mark.setAttribute('aria-label', sign); }
  padState.el.querySelector('.pad-label').textContent = padFieldLabel(input);
  requestAnimationFrame(()=>{
    if(!padState) return;
    const h = padState.el.querySelector('.pad-panel').offsetHeight;
    padSpace(h);
    // The box is brought above the pad only when the pad would cover it.
    setTimeout(()=>{ if(padState?.input !== input) return; const r = input.getBoundingClientRect(); if(r.bottom > innerHeight - h - 12 || r.top < 70) input.scrollIntoView({block:'center', behavior:reducedMotion() ? 'auto' : 'smooth'}); }, 120);
  });
}
function padKey(k){
  const input = padState?.input; if(!input?.isConnected){ padClose(); return; }
  if(document.activeElement !== input) input.focus({preventScroll:true});
  if(input.readOnly || input.disabled) return;
  if(k === 'clear'){ input.select(); document.execCommand('delete'); return; }
  // Some boxes act on the key itself (a code's boxes step back on delete).
  const ok = input.dispatchEvent(new window.KeyboardEvent('keydown', {key:k === 'del' ? 'Backspace' : k, bubbles:true, cancelable:true}));
  if(!ok) return;
  if(k === 'del'){ document.execCommand('delete'); return; }
  const from = input.selectionStart, all = from === 0 && input.selectionEnd === input.value.length;
  if((k === '.' || k === '+') && !all && input.value.includes(k)) return;
  document.execCommand('insertText', false, k === '.' && (all || !input.value) ? '0.' : k);
}
/* A press on something else closes the pad only once that press is over: closing it moves the page, and the button
   under the finger would slip away before the press counts. */
let padPress = false;
document.addEventListener('pointerdown', ()=>{ padPress = true; }, true);
for(const kind of ['pointerup', 'pointercancel']) document.addEventListener(kind, ()=>setTimeout(()=>{ padPress = false; }, 40), true);
function padLeave(){
  setTimeout(()=>{
    if(!padState) return;
    const at = document.activeElement;
    if(at === padState.input && at.isConnected || at?.matches?.('input[data-pad]:not([readonly])')) return;
    if(padPress) padLeave(); else padClose();
  }, 60);
}
document.addEventListener('focusin', e=>{
  if(!PAD_TOUCH.matches) return;
  if(e.target.matches?.(PAD_BOXES)) enhancePads();
  if(e.target.matches?.('input[data-pad]') && !e.target.readOnly) padOpen(e.target); else if(padState) padLeave();
});
document.addEventListener('focusout', ()=>{ if(padState) padLeave(); });
// Boxes drawn later (dialogs, lines) get the pad too, before they can be tapped.
new MutationObserver(muts=>{ if(!PAD_TOUCH.matches) return; if(muts.some(m=>[...m.addedNodes].some(n=>n.nodeType === 1 && (n.matches(PAD_BOXES) || n.querySelector(PAD_BOXES))))) enhancePads(); if(padState && !padState.input.isConnected) padLeave(); })
  .observe(document.documentElement, {childList:true, subtree:true});

/* Our own calendar for every day (never the browser's). The box stays and holds the day (2026-12-24), hidden under
   a button with the day in words; the week starts on Saturday. */
function enhanceDates(root = document){
  root.querySelectorAll('input[type=date]:not(.sel-native)').forEach(inp=>{
    inp.classList.add('sel-native'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
    const btn = document.createElement('button'), own = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    inp._selBtn = btn; btn.type = 'button'; btn.className = 'sel-btn day-btn'; btn.setAttribute('aria-haspopup', 'dialog'); btn.innerHTML = '<span></span>' + ICON_CALENDAR;
    const paint = ()=>{ const v = own.get.call(inp); btn.firstElementChild.textContent = v ? formatIraqDateTime(v + 'T12:00:00+03:00', {day:'numeric', month:'long', ...(v.slice(0, 4) === erbilNow().date.slice(0, 4) ? {} : {year:'numeric'})}) : t('dayPick'); btn.classList.toggle('placeholder', !v); };
    Object.defineProperty(inp, 'value', {configurable:true, get(){ return own.get.call(inp); }, set(v){ own.set.call(inp, v); paint(); }});
    if(inp.id){ btn.id = inp.id + 'Btn'; document.querySelector(`label[for="${CSS.escape(inp.id)}"]`)?.setAttribute('for', btn.id); }
    inp.addEventListener('input', paint); inp.after(btn); paint();
    btn.onclick = ()=>btn.getAttribute('aria-expanded') === 'true' ? document.querySelector('.day-pop')?._close() : openDayPop(inp, btn);
  });
}
function openDayPop(inp, btn){
  document.querySelector('.sel-pop')?._close?.();
  const iso = (y, m, d)=>new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10), today = erbilNow().date;
  let [y, m] = (inp.value || inp.min || today).split('-').map(Number); m--;
  const pop = document.createElement('div');
  pop.className = 'sel-pop day-pop' + (btn.closest('.sel-sheet,.modal-overlay') ? ' on-sheet' : ''); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', btn.textContent);
  document.body.appendChild(pop);
  const place = ()=>{ const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, below = innerHeight - r.bottom > h + 12; pop.style.left = Math.max(8, Math.min(isRtl() ? r.right - w : r.left, innerWidth - w - 8)) + 'px'; pop.style.top = Math.max(8, Math.min(innerHeight - h - 8, below ? r.bottom + 6 : r.top - h - 6)) + 'px'; };
  const close = (focus = true)=>{ pop.remove(); btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', keys, true); removeEventListener('scroll', gone, true); if(focus && btn.isConnected) btn.focus({preventScroll:true}); };
  const outside = e=>{ if(!pop.contains(e.target) && !btn.contains(e.target)) close(false); }, gone = e=>{ if(!pop.contains(e.target)) place(); };
  const draw = focus=>{
    const first = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 1) % 7, count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), arrow = d=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${(d < 0) !== isRtl() ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg>`;
    pop.innerHTML = `<div class="day-top"><button type="button" data-go="-1" aria-label="${esc(t('dayBefore'))}" ${inp.min && iso(y, m, 0) < inp.min ? 'disabled' : ''}>${arrow(-1)}</button><b aria-live="polite">${esc(formatIraqDateTime(iso(y, m, 15) + 'T12:00:00Z', {month:'long', year:'numeric'}))}</b><button type="button" data-go="1" aria-label="${esc(t('dayAfter'))}" ${inp.max && iso(y, m + 1, 1) > inp.max ? 'disabled' : ''}>${arrow(1)}</button></div>
      <div class="day-grid" aria-hidden="true">${[6, 0, 1, 2, 3, 4, 5].map(w=>`<span>${esc(t('rxDays')[w])}</span>`).join('')}</div>
      <div class="day-grid">${Array.from({length:count}, (_, i)=>{ const v = iso(y, m, i + 1); return `<button type="button" data-day="${v}"${i ? '' : ` style="grid-column-start:${first + 1}"`} class="${v === inp.value ? 'on' : ''}${v === today ? ' today' : ''}" aria-label="${esc(formatIraqDateTime(v + 'T12:00:00Z', {weekday:'long', day:'numeric', month:'long'}))}" aria-pressed="${v === inp.value}" ${(inp.min && v < inp.min) || (inp.max && v > inp.max) ? 'disabled' : ''}>${i + 1}</button>`; }).join('')}</div>`;
    place();
    if(focus) (pop.querySelector(`[data-day="${focus}"]:not(:disabled)`) || pop.querySelector('.on,.today') || pop.querySelector('[data-day]:not(:disabled)'))?.focus({preventScroll:true});
  };
  const keys = e=>{
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); return; }
    if(e.key === 'Tab'){ const all = [...pop.querySelectorAll('button:not(:disabled)')], at = all.indexOf(document.activeElement); e.preventDefault(); e.stopPropagation(); all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus(); return; }
    const side = isRtl() ? -1 : 1, step = {ArrowRight:side, ArrowLeft:-side, ArrowDown:7, ArrowUp:-7}[e.key], from = document.activeElement?.dataset.day;
    if(!step || !from) return;
    e.preventDefault(); e.stopPropagation();
    const [a, b, c] = from.split('-').map(Number), to = iso(a, b - 1, c + step);
    if((inp.min && to < inp.min) || (inp.max && to > inp.max)) return;
    [y, m] = to.split('-').map(Number); m--; draw(to);
  };
  pop.onclick = e=>{
    const go = e.target.closest('[data-go]'), day = e.target.closest('[data-day]');
    if(go){ const d = new Date(Date.UTC(y, m + Number(go.dataset.go), 1)); y = d.getUTCFullYear(); m = d.getUTCMonth(); draw(); pop.querySelector(`[data-go="${go.dataset.go}"]`)?.focus({preventScroll:true}); }
    else if(day){ haptic('selection'); inp.value = day.dataset.day; close(); for(const kind of ['input', 'change']) inp.dispatchEvent(new Event(kind, {bubbles:true})); }
  };
  pop._close = ()=>close(false);
  btn.setAttribute('aria-expanded', 'true');
  addEventListener('pointerdown', outside, true); addEventListener('keydown', keys, true); addEventListener('scroll', gone, true);
  draw(inp.value || today);
}
new MutationObserver(muts=>{ if(muts.some(m=>[...m.addedNodes].some(n=>n.nodeType === 1 && (n.matches('input[type=date]') || n.querySelector('input[type=date]'))))) enhanceDates(); })
  .observe(document.documentElement, {childList:true, subtree:true});

/* The top bar gains depth once the page scrolls under it, and (like an iOS
   large title) the ricotta mark gives way to the screen's name. */
let topbarFrame = 0;
function updateTopbar(fromScroll = false){
  const bar = document.querySelector('.topbar');
  if(!bar) return;
  const y = scrollBox().scrollTop;
  bar.classList.toggle('scrolled', y > 6);
  document.getElementById('ricoTopbar')?.classList.toggle('scrolled', y > 6);
  const title = bar.querySelector('.topbar-title');
  if(title){ const label = viewLabel(state.view); if(title.textContent !== label) title.textContent = label; }
  const titled = y > 64;
  // Scrolling sends many events a frame (and every box or list that scrolls sends its own): the title,
  // which needs the bar measured, is placed once a frame, not once an event.
  if(titled && title){ if(!fromScroll) placeTopbarTitle(bar, title); else if(!topbarFrame) topbarFrame = requestAnimationFrame(()=>{ topbarFrame = 0; placeTopbarTitle(bar, title); }); }
  bar.classList.toggle('titled', titled);
}
const updateTopbarOnScroll = ()=> updateTopbar(true);
/* The screen's name sits in the middle of the bar when there is room on both sides; when the buttons
   beside it (the streak, Offline, Rico, the account) take that room, it moves into the free space
   between them instead of sliding under them. */
function placeTopbarTitle(bar, title){
  const b = bar.getBoundingClientRect();
  if(!b.width) return;
  const pad = 16, gap = 10;
  // The free space runs from the end of whatever sits on the left (the glass capsule or, in Kurdish and
  // Arabic, the buttons) to the start of whatever sits on the right.
  let lo = pad, hi = b.width - pad;
  bar.querySelectorAll('.topbar-lead, .topbar-actions, .brand-slot').forEach(el=>{
    const r = el.getBoundingClientRect();
    if(!r.width || getComputedStyle(el).display === 'none' || !el.querySelector(':scope > :not([hidden])')) return;
    const l = r.left - b.left, rt = r.right - b.left;
    if(l + rt < b.width) lo = Math.max(lo, rt + gap); else hi = Math.min(hi, l - gap);
  });
  const mid = b.width / 2, half = Math.min(mid - lo, hi - mid);
  const centered = half * 2 >= Math.min(title.scrollWidth, 150);
  // Written only when it moved: writing it on every scroll made the browser lay the whole page out again
  // for each scroll event (the lag while scrolling a long form).
  const left = (centered ? mid : (lo + hi) / 2) + 'px', max = (centered ? Math.max(0, half * 2) : hi - lo >= Math.min(title.scrollWidth, 90) ? hi - lo : 0) + 'px';   // no room for the name: none, not one letter
  if(title.style.left !== left) title.style.left = left;
  if(title.style.maxWidth !== max) title.style.maxWidth = max;
}
// Capturing: in the app frame it is the content, not the page, that scrolls.
document.addEventListener('scroll', updateTopbarOnScroll, {passive:true, capture:true});
/* Restarts a CSS "bump" animation on an element (used for changing numbers). */
function bump(el){
  if(!el) return;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
}
/* The browser bar and the iPhone's status bar match the page, light or dark (2026-12-11, Rozh: never the
   loading screen's green; an app opened from the Home Screen keeps the colour it opened with). The iPhone
   app (ios/) still shows its green behind the loading screen, because it can change its colour at any time. */
function syncAppearance(){
  const meta=document.querySelector('meta[name="theme-color"]');
  const dark = document.documentElement.classList.contains('dark');
  // Green behind the iPhone app's loading screen, Welcome back and a phone's sign-in (its map reaches the top).
  const splash = document.documentElement.classList.contains('booting') || !!document.getElementById('welcome')
    || (!state.account && matchMedia('(max-width:959px)').matches);
  const sky = ['rico', 'news'].includes(document.documentElement.dataset.sky);   // the dark moving light reaches the top
  const color = sky ? '#07130F' : dark ? '#000000' : '#F2F2F7';
  if(meta && meta.content !== color) meta.content = color;
  // The iPhone app matches it behind the page and in the status bar.
  tellApp(splash ? 'page-splash' : dark || sky ? 'page-dark' : 'page-light');
  if(typeof macRailSync === 'function') macRailSync();
}
/* ============ The Mac app (macos/) ============
   boot.js marks html.mac-shell (and html.see-through while "Always see-through" is on). The app sends a
   few fixed words as a "ricotta-mac" event: Settings (Command-comma), Find (Command-F), the see-through
   switch from its View menu, and full screen (no room is kept for the window buttons then). */
const macShell = ()=>document.documentElement.classList.contains('mac-shell');
function setSeeThrough(on){
  document.documentElement.classList.toggle('see-through', on);
  const box = document.getElementById('seeThroughSwitch');
  if(box) box.checked = on;
}
/* One look for everyone (2026-12-07, Rozh): the default Ricotta theme and Dock icon only. The Mac app may
   still remember another theme or icon from before, or offer them in its View menu: the page stays Ricotta,
   and the app is told once to go back to the defaults. */
let pendingMacWidget = null;
try{localStorage.removeItem('ricottaOrders:colorPalette');}catch{}
function setMacTheme(){
  MAC_THEMES.forEach(n=>document.documentElement.classList.remove('theme-' + n));
}
function resetMacLook(){
  if(!macShell()) return;
  setMacTheme();
  if(window.RICOTTA_THEME && window.RICOTTA_THEME !== MAC_THEMES[0]) tellApp('theme:' + MAC_THEMES[0]);
  if(window.RICOTTA_APP_ICON && window.RICOTTA_APP_ICON !== MAC_ICONS[0]) tellApp('icon:' + MAC_ICONS[0]);
}
resetMacLook();
function focusAppSearch(){
  const box = [...document.querySelectorAll('.content .search-input, .content input[type=search], .rico-side-search input')].find(el=>el.offsetParent && !el.disabled);
  if(box){ box.focus(); box.select?.(); return; }
  if(typeof openSpotlight === 'function') openSpotlight();
}
/* Whether macOS lets the Mac app show alerts: null until the app has said (asked when Scheduled opens). */
let macNotifications = null;
window.addEventListener('ricotta-mac', e=>{
  if(!macShell()) return;
  const word = e.detail;
  if(word === 'see-through-on' || word === 'see-through-off') setSeeThrough(word === 'see-through-on');
  else if(word === 'full-screen-on' || word === 'full-screen-off'){ document.documentElement.classList.toggle('mac-full-screen', word === 'full-screen-on'); macRailSync(); }
  else if(word === 'rail-out' || word === 'rail-in') document.documentElement.classList.toggle('rail-outside', word === 'rail-out' && document.documentElement.classList.contains('side-hidden'));
  else if(/^rail-go:[A-Za-z]{1,20}$/.test(word)){ const view = word.slice(8); if(state.account && canOpen(view) && navOrder().includes(view)) goView(view); }
  else if(word === 'side-show') setSidebarHidden(false);
  else if(/^theme:/.test(word)) setMacTheme();
  else if(/^widget:(order|recipes|assistant|report)$/.test(word)){
    const view = word.split(':')[1];
    if(view === 'report' && state.account && canOpen('history')){ goView('history'); openReportSheet(); }
    else if(state.account && canOpen(view)) goView(view);
    else if(!state.account) pendingMacWidget = view;
  }
  else if(word === 'notifications-on' || word === 'notifications-off'){
    macNotifications = word === 'notifications-on';
    window.dispatchEvent(new CustomEvent('ricotta-mac-notifications'));
  }
  else if(word === 'settings' && state.account && canOpen('settings')) goView('settings');
  else if(word === 'find' && state.account) focusAppSearch();
});
/* An empty part of the top bar or the sidebar works like a Mac title bar: press and drag to move the
   window, double-click to zoom it. */
document.addEventListener('mousedown', e=>{
  if(!macShell() || e.button !== 0 || !e.target.closest?.('.topbar, .bottomnav, .rico-side')) return;
  if(e.target.closest('button, a, input, textarea, select, label, summary, [role=button], [tabindex], [contenteditable], .navbtn, .chip, .brand-slot>*, .rico-side-list')) return;
  tellApp(e.detail === 2 ? 'window-zoom' : 'window-drag');
});
/* A small badge identifying who made a change. */
/* Names and photos show only where they are needed (Rozh, 2026-12-17): Admin's people keep the photo badge,
   the open receipt and the month report show the name as plain words, and lists show nobody. */
function whoBadge(account, photo){
  const name = accountLabel(account);
  if(!name) return '';
  if(!photo) return `<bdi class="who-plain" dir="auto" data-person-name="${esc(account)}">${esc(name)}</bdi>`;
  return `<span class="who-badge"><s aria-hidden="true" data-pav="${esc(account)}">${typeof avatarInner === 'function' ? avatarInner(account) : esc(nameInitials(name))}</s><bdi class="who-name" dir="auto" data-person-name="${esc(account)}">${esc(name)}</bdi></span>`;
}
/* Metadata keeps the actor beside its text, while allowing the entire badge to wrap on phones. */
function actionMeta(parts, account){
  const actor = '';
  const label = parts.filter(Boolean).join(' · ');
  return (label ? `<span dir="auto">${esc(label)}</span>` : '') + actor;
}
/* Two display choices for the Order screen, kept per device (both start off). */
const prefOn = key => featureOn(key);
/* Light or dark: 'on' (dark, the default), 'off' (light) or 'auto' (follows the phone), kept per account. Signed
   out, the look this device had last (the same one boot.js starts in). */
let lookAtStart = lget('look');
const darkMode = () => state.account ? choice('darkMode') : CHOICES.darkMode.includes(lookAtStart) ? lookAtStart : 'on';
const DARK_QUERY = matchMedia('(prefers-color-scheme: dark)');
function applyPrefs(){
  const m = darkMode();
  document.documentElement.classList.toggle('dark', m === 'on' || (m === 'auto' && DARK_QUERY.matches));
  applyFeatures();   // after the look: the light behind the pages takes its colours from it
  // Kept on this device too, so the next start paints in the chosen look before the account's settings load (boot.js).
  if(state.account && lookAtStart !== m){ lookAtStart = m; lset('look', m); }
}
DARK_QUERY.addEventListener?.('change', ()=>{ if(darkMode() === 'auto') changeLook(()=>{ applyPrefs(); syncAppearance(); }); });
/* Light to dark and back (Rozh, 2026-12-24: smooth). Changed in place, every button and row faded at its own speed and
   the whole page was painted again for each step. Now the new look is drawn once and the old one fades off it as one
   picture, which the graphics chip does alone. */
let lookChange = null;
function changeLook(change){
  const html = document.documentElement;
  const now = ()=>{ html.classList.add('look-now'); change(); void html.offsetWidth; };
  const after = ()=>requestAnimationFrame(()=>requestAnimationFrame(()=>html.classList.remove('look-now')));
  if(!document.startViewTransition || document.hidden || !canMove()){ now(); after(); return; }
  lookChange?.skipTransition();
  html.classList.add('look-fade');
  const v = lookChange = document.startViewTransition(now), end = ()=>{ if(lookChange === v){ lookChange = null; html.classList.remove('look-fade'); after(); } };
  v.ready.catch(()=>{}); v.finished.then(end, end);
}
/* What each item was last ordered at (newest order that had it), for "Show last quantity". */
let lastQtyCache = {key:'', map:{}};
function lastQtyMap(){
  const last = state.history[state.history.length-1];
  const key = state.history.length + '|' + (last ? last.id : '');
  if(lastQtyCache.key !== key){
    const map = {}, at = {}, units = Object.fromEntries(state.items.map(i=>[i.id, i.unit]));
    state.history.forEach(h=>{
      const when = Date.parse(h.date) || 0;
      (h.entries||[]).forEach(e=>(e.items||[]).forEach(it=>{
        if(!(it.itemId in at) || when >= at[it.itemId]){ at[it.itemId] = when; map[it.itemId] = it.unit && units[it.itemId] && it.unit !== units[it.itemId] ? it.qty + ' ' + unitLabel(it.unit) : it.qty; }
      }));
    });
    lastQtyCache = {key, map};
  }
  return lastQtyCache.map;
}

/* A screen's large title, under the date, with Search beside it (it finds anything in the app). */
function renderPageHeading(){
  const now = new Date(), date = formatIraqDateTime(now, {weekday:'long', day:'numeric', month:'long'});
  // Order opens with a greeting above the date, like Drivn's "Good morning" line.
  // Iraq keeps UTC+3 all year, so the hour needs no date formatter (they are shared and counted).
  const hour = (now.getUTCHours() + 3) % 24, name = state.view === 'order' ? accountLabel(state.account) : '';
  const greet = name ? t(hour < 12 ? 'greetMorning' : hour < 17 ? 'greetAfternoon' : 'greetEvening')(name) : '';
  // The sending page has its own head: back, the title with how many are sent, and the order link.
  if(state.view === 'queue' && state.queue) return `<header class="page-heading"><div class="page-title-row queue-head"><button type="button" class="queue-back" id="queueBackBtn" aria-label="${esc(t('backToOrder'))}">${ICON_BACK}</button><div class="queue-title"><h1>${esc(t('sendQueueTitle'))}</h1><p role="status">${esc(t('sentProgress')(state.queue.filter(e=>e.sent).length, state.queue.length))}</p></div><button type="button" class="queue-link" id="shareQueueLinkBtn" aria-label="${esc(t('olShare'))}" title="${esc(t('olShare'))}">${ICON_QR}</button></div></header>`;
  return `<header class="page-heading">${state.view === 'order' ? `<p class="page-eyebrow page-greet">${greet ? `<span>${esc(greet)}</span>` : ''}<time class="page-date" datetime="${erbilDate(now)}">${esc(date)}</time></p>` : ''}<div class="page-title-row"><h1>${esc(viewLabel(state.view))}</h1><span class="heading-actions">${state.view === 'recipes' && typeof recipeHeadingButton === 'function' ? recipeHeadingButton() : ''}<button type="button" class="heading-search" data-spotlight aria-label="${esc(t('spotTitle'))}" aria-keyshortcuts="Control+K Meta+K /">${ICON_SEARCH}</button></span></div></header>`;
}

/* ============ Notifications: banner ============ */
/* Shown at the top of the Order screen until this device has notifications
   on. On iPhone, outside the Home Screen app it only explains how to install. */
function renderPushBanner(){
  const mode = pushBannerMode();
  if(!mode) return '';
  const text = mode === 'ios' ? t('notifIosHint') : t('notifBannerSub');
  return `<div class="push-banner">
    <div class="push-banner-text"><b>${esc(t('notifBannerTitle'))}</b><br>${esc(text)}</div>
    <div class="push-banner-actions">
      ${mode === 'enable' ? `<button class="btn btn-primary" id="pushEnableBtn">${ICON_BELL} ${esc(t('notifEnable'))}</button>` : ''}
      <button class="btn btn-ghost" id="pushDismissBtn">${esc(t('notifDismiss'))}</button>
    </div>
  </div>`;
}

/* ============ Top bar ============
   Like an iPhone app's navigation bar (2026-12-07, Drivn): the dollar rate and the streak share one glass
   capsule on the left, the screen's name appears in the middle once the page scrolls, and on the right
   "Offline" (only while the connection is down), Rico and the account button (the person's
   initial, which holds the language and Sign Out). Computers keep the ricotta mark at the start. */
/* Ahmad's account has no dollar rate: the top bar shows the wordmark instead, like the old Ricotta Orders
   logo (ricotta. with a small spaced word after it), reading "ricotta. RECIPES". Not a button. */
function renderRecipeWordmark(){
  return `<div class="brand rc-wordmark" role="img" aria-label="${esc(t('recipe_brand'))}"><span class="brand-mark">ricotta</span><span class="dot"></span><span class="rc-wordmark-sub" dir="auto">${esc(t('recipe_brandSub'))}</span></div>`;
}
const accountInitial = ()=>nameInitials(accountLabel(state.account));
function renderTopbar(){
  return `
  <header class="topbar${state.account === 'ahmad' ? '' : ' tb-one'}">
    <div class="brand-slot"><button type="button" class="side-toggle side-show" data-side-toggle aria-label="${esc(t('sideShow'))}" title="${esc(t('sideShow'))} (${sideKeysText()})">${ICON_SIDEBAR}</button><div class="brand" aria-label="Ricotta Orders"><span class="brand-mark">ricotta</span><span class="dot"></span></div></div>
    ${state.account === 'ahmad' ? `<div class="topbar-lead rc-lead">${renderRecipeWordmark()}${canOpen('order') || canOpen('history') ? `<div class="tb-glass">${renderStreakChip()}</div>` : ''}</div>` : ''}
    <span class="topbar-title" aria-hidden="true"></span>
    <div class="topbar-actions">
      <div class="chip conn-chip" id="connectionStatus" role="status"${state.apiOnline?' hidden':''}><span></span><em>${esc(t('offline'))}</em></div>
      ${canOpen('assistant') && typeof ricoCornerHtml === 'function' ? ricoCornerHtml() : ''}
      ${state.account === 'ahmad' ? '' : renderFxChip() + renderStreakChip()}
      ${canOpen('receipts') && typeof rcButtonHtml === 'function' ? rcButtonHtml() : ''}
      ${canOpen('assistant') ? `<button type="button" class="rico-top rico-top-g" id="ricoTopBtn" aria-label="${esc(t('ricoName'))}">${gspark()}<span class="rico-top-word">${esc(t('ricoAsk'))}</span><i class="rico-badge" hidden></i></button>` : ''}
      ${canOpen('order') && typeof qrSwapButtonHtml === 'function' ? qrSwapButtonHtml() : ''}
      <button type="button" class="account-btn${typeof newsUnread === 'function' && newsUnread() ? ' has-news' : ''}" id="accountBtn" data-pav="${esc(state.account)}" aria-haspopup="dialog" aria-label="${esc(t('accountMenu')(accountLabel(state.account)))}">${typeof avatarInner === 'function' ? avatarInner(state.account) : esc(accountInitial())}</button>
    </div>
  </header>`;
}
/* The account sheet: who is signed in, the language, Settings, the privacy
   policy and Sign Out, as grouped rows like the iPhone's own account page. */
function privacyHref(){ return 'privacy.html#' + state.lang; }
/* The account menu hangs from your photo in the top bar and drops down, its rows arriving one by one
   (Rozh picked option C, 2026-12-15). Without the photo in view it stays a normal sheet. */
function anchorAccountMenu(wrap, btn = document.getElementById('accountBtn')){
  const panel = wrap.querySelector('.sel-panel');
  const r = btn?.getBoundingClientRect();
  if(!r || !r.width || r.bottom < 0 || r.top > innerHeight / 2) return;
  wrap.classList.add('acct-pop');
  const rtl = document.documentElement.dir === 'rtl', gap = 10, edge = 12;
  const width = Math.min(340, innerWidth - edge * 2);
  // Line the menu's edge up with the photo's edge, kept inside the screen.
  const left = rtl ? Math.max(edge, Math.min(r.left, innerWidth - edge - width)) : Math.max(edge, Math.min(r.right - width, innerWidth - edge - width));
  const top = r.bottom + gap;
  Object.assign(panel.style, {left:left + 'px', top:top + 'px', width:width + 'px', maxHeight:`calc(100dvh - ${Math.round(top) + edge}px)`,
    transformOrigin:`${Math.round(r.left + r.width / 2 - left)}px -${gap + Math.round(r.height / 2)}px`});
  panel.querySelectorAll(':scope > .account-head, :scope > .sheet-group > .sheet-row, :scope > .sheet-group:last-child').forEach((row, i)=>row.style.setProperty('--i', i));
}
function openAccountSheet(){
  const chevron = `<i class="sheet-chevron" aria-hidden="true"></i>`;
  const sheet = openKitchenSheet('account-sheet', `
    <button type="button" class="account-head" id="profileOpen" aria-label="${esc(t('pfTitle'))}"><span class="account-mono${typeof personPhoto === 'function' && personPhoto(state.account) ? ' has-photo' : ''}" data-pav="${esc(state.account)}" aria-hidden="true">${typeof avatarInner === 'function' ? avatarInner(state.account) : esc(accountInitial())}</span><div><b dir="auto">${esc(accountLabel(state.account))}</b><small>${esc(t('pfOpen'))}</small></div><i class="sheet-chevron" aria-hidden="true"></i></button>
    ${renderAccountRows()}
    <div class="sheet-group">
      <button type="button" class="sheet-row" id="teamOpen">${NAV_ICONS.manage}<span>${esc(t('pfTeam'))}</span>${chevron}</button>
      <button type="button" class="sheet-row" id="langBtn" aria-haspopup="dialog">${ICON_GLOBE}<span>${esc(t('language'))}</span><em>${esc(LANG_NAMES[state.lang])}</em>${chevron}</button>
      ${canOpen('settings') ? `<button type="button" class="sheet-row" data-account-go="settings">${NAV_ICONS.settings || ''}<span>${esc(t('settings'))}</span>${chevron}</button>` : ''}
      <button type="button" class="sheet-row" id="newsBtn">${ICON_SPARKLE}<span>${esc(t('whatsNew'))}</span>${newsUnread() ? '<i class="news-dot" aria-hidden="true"></i>' : ''}${chevron}</button>
      <a class="sheet-row" href="${esc(privacyHref())}">${ICON_SHIELD}<span>${esc(t('privacyPolicy'))}</span>${chevron}</a>
    </div>
    <div class="sheet-group"><button type="button" class="sheet-row danger" id="logoutBtn">${ICON_LOGOUT}<span>${esc(signOutLabel())}</span></button></div>`, t('accountMenu')(accountLabel(state.account)));
  const el = sheet.el;
  anchorAccountMenu(el);
  el.querySelectorAll('[data-account-switch]').forEach(b=>b.onclick = async ()=>{
    const to = keptAccounts().find(k=>k.session.account === b.dataset.accountSwitch);
    if(!to || el.classList.contains('acct-busy')) return;
    el.classList.add('acct-busy'); b.setAttribute('aria-busy', 'true');
    await switchAccount(to);
    if(el.isConnected) sheet.close();
  });
  el.querySelectorAll('[data-account-remove]').forEach(b=>b.onclick = async ()=>{
    const id = b.dataset.accountRemove;
    if(!(await showConfirm(esc(t('acRemoveAsk')(accountLabel(id))), {okLabel:t('acRemoveOk')}))) return;
    void removeKept(id);
    sheet.close();
    toast(t('acRemoved')(accountLabel(id)));
  });
  el.querySelector('#accountAdd')?.addEventListener('click', ()=>{ sheet.close(); openAddAccount(); });
  el.querySelector('#teamOpen').onclick = ()=>{ sheet.close(); openTeam(); };
  el.querySelector('#langBtn').onclick = ()=>{ sheet.close(); openLangMenu(document.getElementById('accountBtn')); };
  el.querySelector('[data-account-go]')?.addEventListener('click', ()=>{ sheet.close(); goView('settings'); });
  el.querySelector('#logoutBtn').onclick = ()=>{ sheet.close(); doLogout(); };
  el.querySelector('#newsBtn').onclick = ()=>{ sheet.close(); openWhatsNew(); };
  requestAnimationFrame(()=>el.querySelector('#langBtn')?.focus({preventScroll:true}));
}

/* ---------- Language menu ----------
   A glass menu under the language button. Nothing changes until Apply. */
function closeLangMenu(){
  const layer = document.getElementById('langLayer');
  if(!layer) return;
  layer.classList.add('closing');
  setTimeout(()=>layer.remove(), 200);
}
function openLangMenu(anchor){
  closeLangMenu();
  const r = anchor.getBoundingClientRect();
  let pick = state.lang;
  const layer = document.createElement('div');
  layer.id = 'langLayer'; layer.className = 'lang-layer';
  const side = isRtl() ? `left:${Math.max(10, r.left)}px` : `right:${Math.max(10, window.innerWidth - r.right)}px`;
  layer.innerHTML = `<div class="lang-scrim"></div>
    <div class="lang-menu" role="dialog" aria-label="${esc(t('language'))}" style="top:${r.bottom + 8}px;${side}">
      <div class="lang-title">${esc(t('language'))}</div>
      ${LANGS.map(l=>`<button type="button" class="lang-row lang-${l==='en'?'ltr':'rtl'}" data-pick="${l}" lang="${({en:'en',ku:'ckb',ar:'ar'})[l]}"><span dir="${l==='en'?'ltr':'rtl'}">${LANG_NAMES[l]}</span><i class="lang-dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></button>`).join('')}
    </div>`;
  document.body.appendChild(layer);
  // Opened near the bottom of the screen (the phone sign-in), the menu opens upwards.
  const menu = layer.querySelector('.lang-menu'), h = menu.offsetHeight;
  if(r.bottom + 8 + h > window.innerHeight - 8){ menu.style.top = Math.max(8, r.top - 8 - h)+'px'; menu.classList.add('up'); }
  // Never past an edge of the screen (the phone sign-in has the button near one side): it then lines up
  // with the button's own near edge instead, and stays 10px inside the screen.
  const mr = menu.getBoundingClientRect(), vw = window.innerWidth, gap = 10, w = mr.width;
  if(mr.left < gap || mr.right > vw - gap){
    const left = Math.min(Math.max(gap, mr.left < gap ? r.left : r.right - w), Math.max(gap, vw - gap - w));
    menu.style.left = left + 'px'; menu.style.right = 'auto';
  }
  // One tap switches, as in an iPhone menu: the check moves, then the app changes language.
  const paint = ()=>layer.querySelectorAll('[data-pick]').forEach(b=>b.classList.toggle('sel', b.dataset.pick === pick));
  paint();
  layer.querySelector('.lang-scrim').onclick = closeLangMenu;
  layer.querySelectorAll('[data-pick]').forEach(b=>b.onclick = ()=>{
    pick = b.dataset.pick; paint();
    if(pick === state.lang){ closeLangMenu(); return; }
    setTimeout(()=>{ closeLangMenu(); setLang(pick); }, 140);
  });
  layer.querySelector(`[data-pick="${state.lang}"]`)?.focus({preventScroll:true});
}
function setLang(lang){
  if(!LANGS.includes(lang)) return;
  state.lang = lang; lset('lang', lang); render();
  updatePushLang(lang);   // so future notifications switch language immediately too
}

/* Events on the top bar and tab bar (bound once, when they are built). */
function attachShellEvents(){
  attachNavEvents();
  document.getElementById('accountBtn').onclick = openAccountSheet;
  document.getElementById('rpCamera')?.addEventListener('click',rrCameraMenu);
  const ricoBtn = document.getElementById('ricoTopBtn');
  if(ricoBtn){
    // From another screen: a small chat over it, so you can keep working (2026-12-15). Rico's page: as before.
    ricoBtn.onclick = ()=>{ if(state.view !== 'assistant' && typeof ricoMiniOpen === 'function') ricoMiniOpen(); else goView('assistant'); };
    ricoBtn.addEventListener('animationend', e=>{ if(e.target === ricoBtn) ricoBtn.classList.remove('reacting'); });
  }
  const streakChip=document.getElementById('streakChip');if(streakChip)streakChip.onclick = openStreakSheet;
  const fxChip=document.getElementById('fxChip');if(fxChip)fxChip.onclick = openFxSheet;
  if(!fxTimer && state.account) fxStart();
}
function attachNavEvents(){
  const nav = document.querySelector('.bottomnav');
  // Tapping the screen you are on takes it back to the top, like an iPhone tab bar.
  nav.querySelectorAll('[data-view]').forEach(b=>b.onclick = ()=>{ if(b.dataset.view === state.view && !document.documentElement.classList.contains('ask-session')) scrollToTop(); else goView(b.dataset.view); });
  const more = document.getElementById('navMoreBtn');
  if(more) more.onclick=()=>setMoreOpen(!nav.classList.contains('more-open'));
  const top = document.getElementById('toTopBtn');
  if(top) top.onclick = scrollToTop;
}
/* The tab bar gets out of the way while you read (phones): scrolling down shrinks it to its icons,
   scrolling up or coming back near the top brings the names back. Far down a page, a round button
   beside it goes back to the top. A screen that has just opened (or was put back where it was) starts
   with the full bar. */
let barQuietUntil = 0, barLastY = 0;
function setBarCompact(on){ document.querySelector('.bottomnav')?.classList.toggle('compact', !!on && isPhoneLayout()); }
function quietBar(){ barQuietUntil = performance.now() + 450; barLastY = scrollBox().scrollTop; setBarCompact(false); paintToTop(); }
function paintToTop(){
  const b = document.getElementById('toTopBtn');
  if(!b) return;
  const show = !!state.account && state.view !== 'assistant' && scrollBox().scrollTop > window.innerHeight * 1.2;
  if(b.classList.contains('show') === show) return;
  b.classList.toggle('show', show); b.tabIndex = show ? 0 : -1; b.setAttribute('aria-hidden', String(!show));
}
function scrollToTop(){
  scrollBox().scrollTo({top:0, behavior:reducedMotion() ? 'auto' : 'smooth'});
  setBarCompact(false);
}
document.addEventListener('scroll', e=>{
  if(!state.account) return;
  const box = scrollBox();
  if(e.target !== box && !(box === document.scrollingElement && e.target === document)) return;
  const y = box.scrollTop, d = y - barLastY;
  barLastY = y;
  paintToTop();
  if(performance.now() < barQuietUntil || document.body.classList.contains('page-swiping')) return;
  if(y < 40) setBarCompact(false);
  else if(d > 6) setBarCompact(true);
  else if(d < -10) setBarCompact(false);
}, {passive:true, capture:true});
/* Events inside the page that more than one screen uses. */
function attachContentEvents(){
  attachCatalogSearch();
  document.querySelectorAll('[data-spotlight]').forEach(b=>b.onclick = ()=>openSpotlight());
  document.querySelectorAll('[data-manage-view]').forEach(b=>b.onclick=()=>goView(b.dataset.manageView));
  const pushOn = document.getElementById('pushEnableBtn');
  if(pushOn) pushOn.onclick = async ()=>{
    const res = await enablePush();   // straight from the tap: iOS needs that for the permission prompt
    render();
    await showPushEnableResult(res);
  };
  const pushLater = document.getElementById('pushDismissBtn');
  if(pushLater) pushLater.onclick = ()=>{ snoozePushBanner(); render(); };
  document.querySelectorAll('[data-export]').forEach(b=>b.onclick = ()=>openExportSheet(b.dataset.export));
  // "Record" shortcut buttons on the Suppliers / Items screens: jump to the
  // Record already filtered to that kind of change.
  document.querySelectorAll('[data-gorecord]').forEach(b=>b.onclick = ()=>{
    goView('record'); state.recordFilter = b.dataset.gorecord; render();
  });
}

/* ============ Login ============ */
function loginMessage(){
  if(state.pinBusy) return t('signingIn');
  if(!navigator.onLine) return t('offlineSignIn');   // the keys are grayed out until the phone is online
  return ({wrong:t('wrongPin'), locked:t('tooManyAttempts'), network:t('loadFailed'), verification:t('securityCheckFailed'), device:t('deviceInUse'), session:state.sessionMsg})[state.pinError] || '';
}
const LOGIN_ERRORS = ['wrong','locked','network','verification'];
/* The sign-in: a ring of light with the logo in it (sign-in.js draws both on a layer under this). A phone has
   them at the top, then a white (or black) sheet with "Sign in", six boxes and number keys that answer the
   moment a finger lands. On a computer the sign-in is a card beside the ring; the PIN is typed on the keyboard
   and Esc clears it. A tablet keeps the keys. The message under "Sign in" says what to do, "Signing in...", or
   what went wrong. */
function renderLogin(){
  const key = k=>`<button type="button" class="key" data-key="${k}">${k}</button>`;
  return `
  <div class="login-wrap">
    <div class="login-hero" role="img" aria-label="Ricotta"></div>
    <main class="login-panel">
      <div class="login-card">
        <h1 class="login-title">${esc(t('loginTitle'))}</h1>
        <p class="login-sub" id="pinLabel" aria-live="polite"></p>
        <div class="pin-field">
          <div class="pin-boxes" role="img" aria-labelledby="pinLabel" aria-describedby="pinCount"><span class="sr-only" id="pinCount"></span>${Array.from({length:MAX_PIN_LEN}, (_, i)=>`${i === MAX_PIN_LEN / 2 ? '<span class="pin-sep" aria-hidden="true"></span>' : ''}<span class="pin-box" data-i="${i}"><b aria-hidden="true">0</b><em aria-hidden="true"></em><i></i></span>`).join('')}<span class="pin-cursor" aria-hidden="true"></span></div>
          <input class="pin-input" id="pinInput" type="password" inputmode="numeric" autocomplete="off" maxlength="${MAX_PIN_LEN}" aria-label="${esc(t('loginEnterPin'))}" aria-describedby="pinCount">
        </div>
        <p class="login-hint">${esc(t('loginKeysHint')).replace('Esc', '<kbd>Esc</kbd>')}</p>
      </div>
      <div class="keypad" role="group" aria-label="${esc(t('loginEnterPin'))}">
        ${['1','2','3','4','5','6','7','8','9'].map(key).join('')}
        <button type="button" class="key plain" data-key="clear">${esc(t('clear'))}</button>${key('0')}
        <button type="button" class="key plain" data-key="back" aria-label="${esc(t('deleteDigit'))}"><svg width="24" height="18" viewBox="0 0 26 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M8 1h15a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8L1 10Z"/><path d="m12 6.5 7 7M19 6.5l-7 7"/></svg></button>
      </div>
      <footer class="login-foot">
        <button type="button" class="login-lang" id="loginLangRow" aria-haspopup="dialog" aria-label="${esc(t('language'))}">${ICON_GLOBE}<span>${LANG_NAMES[state.lang]}</span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
        ${mapDirections('login-dir')}
        <a class="login-privacy" href="${esc(privacyHref())}">${esc(t('privacyPolicy'))}</a>
      </footer>
    </main>
  </div>`;
}
/* The PIN boxes (from Rozh's "Input OTP" idea, 2026-12-21): two groups of three with a faint 0 in each
   empty box. A ring glides to the box that is next; a typed digit flips up into its box, shows for a
   moment and then turns into a dot (it is a PIN); digits pasted at once land one after another. A right
   PIN sweeps green across the boxes with a small bounce; a wrong one shakes them red. */
let pinShown = 0, pinBatchFrom = null;   // pinBatchFrom: where pasted digits began, so they land one by one
const pinDotTimers = new Map();
function pinPlaceRing(boxes, n){
  const box = boxes.querySelectorAll('.pin-box')[Math.min(n, MAX_PIN_LEN - 1)];
  if(!box) return;
  boxes.style.setProperty('--ring-x', box.offsetLeft + 'px');
  boxes.style.setProperty('--ring-w', box.offsetWidth + 'px');
}
function pinRevealDigits(boxes, n){
  const list = boxes.querySelectorAll('.pin-box');
  const calm = reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(let i = pinShown; i < n; i++){
    const box = list[i], em = box?.querySelector('em');
    if(!box || !em) continue;
    const wait = calm ? 0 : (i - (pinBatchFrom ?? i)) * 45;
    em.textContent = state.pinBuffer[i];
    box.style.setProperty('--land', wait + 'ms');
    box.classList.remove('dot'); box.classList.add('digit');
    void box.offsetWidth;
    clearTimeout(pinDotTimers.get(i));
    pinDotTimers.set(i, setTimeout(()=>{ box.classList.remove('digit'); box.classList.add('dot'); setTimeout(()=>{ if(!box.classList.contains('digit')) em.textContent = ''; }, 220); }, calm ? 0 : wait + 650));
  }
  for(let i = n; i < list.length; i++){
    clearTimeout(pinDotTimers.get(i));
    list[i].classList.remove('digit', 'dot', 'ok');
    list[i].querySelector('em').textContent = '';
  }
  pinShown = n;
}
function updateLoginFeedback(){
  const boxes = document.querySelector('.pin-boxes');
  if(!boxes) return;
  const n = state.pinBuffer.length, bad = LOGIN_ERRORS.includes(state.pinError), msg = loginMessage();
  boxes.style.setProperty('--pin-index', Math.min(n, MAX_PIN_LEN - 1));
  pinPlaceRing(boxes, n);
  boxes.classList.toggle('err', bad);
  boxes.classList.toggle('busy', state.pinBusy);
  if(n === 0) boxes.classList.remove('ok');
  boxes.querySelectorAll('.pin-box').forEach((box, i)=>{
    box.classList.toggle('filled', i < n);
  });
  pinRevealDigits(boxes, n);
  document.getElementById('pinCount').textContent = t('pinTyped')(n, MAX_PIN_LEN);
  const sub = document.getElementById('pinLabel');
  sub.textContent = msg || t('loginPinSub');
  sub.classList.toggle('err', !!msg && !state.pinBusy && state.pinError !== 'session' && navigator.onLine);   // "Signing in…" is not an error
  document.querySelectorAll('[data-key]').forEach(button=>button.disabled = state.pinBusy || !navigator.onLine);
  document.querySelector('.keypad')?.classList.toggle('offline-keys', !navigator.onLine);
}
async function pressKey(k){
  if(state.pinBusy) return;
  if(!navigator.onLine){ updateLoginFeedback(); return; }   // signing in needs the internet
  if(state.pinError && state.pinError !== 'session') state.pinError = '';
  if((k==='clear' || k==='back') && state.pinBuffer) playPinDigit(-1);
  if(k==='clear'){ state.pinBuffer=''; signSky.digit(0); updateLoginFeedback(); return; }
  if(k==='back'){ state.pinBuffer = state.pinBuffer.slice(0,-1); signSky.digit(state.pinBuffer.length); updateLoginFeedback(); return; }
  if(state.pinBuffer.length >= MAX_PIN_LEN) return;
  playPinDigit(state.pinBuffer.length, (state.pinBuffer.length - (pinBatchFrom ?? state.pinBuffer.length)) * .045);
  state.pinBuffer += k; signSky.digit(state.pinBuffer.length, true);
  if(state.pinBuffer.length < MAX_PIN_LEN){ updateLoginFeedback(); return; }

  state.pinBusy = true; state.pinError = ''; updateLoginFeedback();
  const res = await apiLogin(state.pinBuffer);
  state.pinBusy = false;
  if(res.error){
    state.pinError = res.error==='cancelled'?'':res.error; updateLoginFeedback();
    if(['wrong','locked'].includes(state.pinError)){ playPinWrong(); signSky.wrong(); } else if(state.pinError) playError();
    if(LOGIN_ERRORS.includes(state.pinError)) haptic('error');
    setTimeout(()=>{ state.pinBuffer=''; if(!state.account) updateLoginFeedback(); }, 650);
    return;
  }
  // The right PIN: a green sweep and a small bounce across the boxes, then the app opens.
  playPinRight();
  const boxes = document.querySelector('.pin-boxes');
  if(boxes && !reducedMotion() && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    boxes.classList.add('ok');
    await new Promise(r=>setTimeout(r, 520));
  }
  await completeSignIn(res);
}
/* After the PIN: "Welcome back, Yunis" covers the workspace while it loads, then lifts. */
async function completeSignIn(res){
  state.pinBuffer = ''; state.pinError = ''; state.view = 'order';
  void removeKept(res.account);   // an older sign-in of the same account that waited here
  showWelcome(accountLabel(res.account));
  applyAccount(res);
  const ok = await loadData();
  // A start that fails half-way also ends the sign-in on the server, so it never stays behind on this browser.
  if(!ok){ document.getElementById('welcome')?.remove(); signSky.remove(); api('logout', {method:'POST'}); signOut(); state.pinError = 'network'; render(); return; }
  restoreCartDraft(); restoreQueue();
  render();
  maybeFinishQueue();
  hideWelcome();
  heartbeat();
  liveStart();
  if(pushStatus.supported) resyncPush();
}
function attachLoginEvents(){
  pinShown = 0; pinDotTimers.forEach(clearTimeout); pinDotTimers.clear();
  updateLoginFeedback(); signSky.shown();
  const boxes = document.querySelector('.pin-boxes');
  if(boxes && typeof ResizeObserver === 'function') new ResizeObserver(()=>pinPlaceRing(boxes, state.pinBuffer.length)).observe(boxes);
  const lang = document.getElementById('loginLangRow');
  if(lang) lang.onclick = e=>{ e.stopPropagation(); openLangMenu(lang); };
  // A key answers the moment the finger lands on it (a light tick), like the iPhone's passcode pad: it
  // turns green and dips a little, and springs back when the finger lifts.
  document.querySelectorAll('[data-key]').forEach(b=>{
    b.onpointerdown = e=>{ if(e.button > 0 || b.disabled) return; e.preventDefault(); b.classList.add('down'); haptic('light'); pressKey(b.dataset.key); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = ()=>b.classList.remove('down');
    b.onclick = e=>{ if(e.detail === 0) pressKey(b.dataset.key); };   // Enter or Space on a focused key
  });
  // On a computer the boxes hold a hidden field, so the PIN can be typed (or pasted) straight away.
  const pin = document.getElementById('pinInput');
  if(pin){
    pin.oninput = ()=>{ const digits = foldText(pin.value).replace(/\D/g, ''); pin.value = ''; pinBatchFrom = state.pinBuffer.length; [...digits].forEach(d=>pressKey(d)); pinBatchFrom = null; };
    if(pin.offsetParent && matchMedia('(hover:hover) and (pointer:fine)').matches) pin.focus({preventScroll:true});
  }
}
/* Physical keyboards (computers, tablets with a keyboard) type the PIN; the hidden field stays empty. */
document.addEventListener('keydown', e=>{
  if(state.account || e.ctrlKey || e.metaKey || e.altKey) return;
  if(document.querySelector('#modalRoot .modal-overlay:not(.closing)') || document.getElementById('langLayer')) return;
  const k = /^[0-9]$/.test(e.key) ? e.key : ({Backspace:'back', Escape:'clear'})[e.key];
  if(!k || !document.querySelector('.pin-boxes')) return;
  e.preventDefault();
  pressKey(k);
});

/* ============ Order screen ============ */
/* Search text the way a person reads it: Kurdish written with Arabic letters still matches (تةمـاتة finds تەماتە).
   Fold look-alike letters so names can be found consistently. */
const FOLD_TEXT = [[/[ً-ٰٟـ​-‏‪-‮⁦-⁩﻿]/g, ''], [/[أإآٱ]/g, 'ا'],
  [/[يىێ]/g, 'ی'], [/[كگ]/g, 'ک'], [/[ةەھہ]/g, 'ه'], [/[ۆۇۊؤ]/g, 'و'],
  [/ڵ/g, 'ل'], [/ڕ/g, 'ر'], [/پ/g, 'ب'], [/چ/g, 'ج'], [/ژ/g, 'ز'], [/ڤ/g, 'ف'],
  [/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)], [/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0)]];
function foldText(s){ return FOLD_TEXT.reduce((t, [re, to]) => t.replace(re, to), String(s ?? '').normalize('NFKC')).toLocaleLowerCase(); }
/* A unit has one name, written in any language, and shows as written everywhere. */
function unitName(u){ return u ? u.en : ''; }
function unitLabel(unitId){ return unitName(state.units.find(x=>x.id===unitId)); }
function supplierName(id){
  const s = state.suppliers.find(x=>x.id===id);
  return s ? s.name : t('noSupplier');
}
/* Food and Expenses. Every item is food or an expense (tea, paper cups, towels, tissues); a supplier says
   what we buy from them (food, expenses or both) and is offered only for those items. The Order screen
   shows one at a time: pull down (or tap the switch) to go to the other. Older data is all food. */
const itemKind = i=>i?.kind === 'expense' ? 'expense' : 'food';
const supplierBuys = s=>s?.buys === 'expenses' || s?.buys === 'both' ? s.buys : 'food';
const supplierSells = (s, kind)=>{ const b = supplierBuys(s); return b === 'both' || b === (kind === 'expense' ? 'expenses' : 'food'); };
const orderKind = ()=>state.orderKind === 'expense' ? 'expense' : 'food';
const kindItems = (kind = orderKind())=>state.items.filter(i=>itemKind(i) === kind);
/* What the Order screen lists: items turned off (Available to order) are left out of its counts and tabs too. */
const orderableItems = (kind = orderKind())=>kindItems(kind).filter(i=>i.available !== false);
const kindLabel = kind=>t(kind === 'expense' ? 'kindExpenses' : 'kindFood');
const nameCollators = new Map();
function nameCollator(){
  const lang = LANGS.includes(state.lang) ? state.lang : 'en';
  if(!nameCollators.has(lang)) nameCollators.set(lang, new Intl.Collator(({en:'en', ku:'ckb', ar:'ar'})[lang], {sensitivity:'base', numeric:true}));
  return nameCollators.get(lang);
}
function sortedByName(rows){ return [...rows].sort((a,b)=>nameCollator().compare(a.name||'', b.name||'')); }
function sortedSupplierItems(rows){
  const custom = rows.some(i=>Number.isInteger(i.sortOrder));
  if(!custom) return sortedByName(rows);
  return [...rows].sort((a,b)=>{
    const ar=Number.isInteger(a.sortOrder)?a.sortOrder:null, br=Number.isInteger(b.sortOrder)?b.sortOrder:null;
    if(ar!==null && br!==null && ar!==br) return ar-br;
    if(ar!==null && br===null) return -1;
    if(ar===null && br!==null) return 1;
    return nameCollator().compare(a.name||'', b.name||'');
  });
}
/* Was anything already sent to this supplier today? Used to warn (not
   block) before sending again. */
function sentToSupplierToday(supplierId){
  const today = erbilDate(new Date().toISOString());
  return state.history.some(rec=> erbilDate(rec.date)===today && rec.entries.some(e=>e.supplierId===supplierId));
}
function orderTabCounts(){
  const items = orderableItems();
  const shown = state.orderTab==='all' ? items : items.filter(i=>(i.supplierId||'__none')===state.orderTab);
  return [shown.length, state.orderTab==='all' ? new Set(items.map(i=>i.supplierId).filter(Boolean)).size : (shown.length ? 1 : 0)];
}
function renderOrderHero(itemCount=orderableItems().length, supplierCount=new Set(orderableItems().map(i=>i.supplierId).filter(Boolean)).size, {count:selCount = cartCount(), expense:exp = orderKind() === 'expense', clear = false} = {}){
  return `<div class="hero-card order-hero${exp ? ' hero-expenses' : ''}">
    <div class="hero-copy"><div class="hero-eyebrow">${t(exp ? 'heroEyebrowExpenses' : 'heroEyebrow')}</div>
    <div class="hero-stat" aria-live="polite" aria-label="${esc(t('heroStat')(selCount))}"><span class="hero-count">${selCount}</span><span class="hero-word">${t('heroStatWord')(selCount)}</span></div>
    <div class="hero-sub">${t('heroSub')(itemCount, supplierCount)}</div></div>
    <div class="hero-footer"><span class="draft-state">${selCount?draftProgressLabel():t('heroNothingYet')}</span></div>
    ${clear ? `<button type="button" class="hero-clear" id="clearOrderBtn" ${selCount ? '' : 'hidden'}>${esc(t('clearOrder'))}</button>` : ''}
  </div>`;
}
function renderOrderArrangeControl(){
  return canDo('catalog') && state.orderTab!=='all' && state.orderTab!=='__none'
    ? `<button class="item-sort-trigger" data-sort-supplier="${esc(state.orderTab)}">${t('sortSupplierItems')}</button>` : '';
}
function orderTabs(){
  const tabs = [{id:'all', label:t('allSuppliers')}], items = orderableItems();
  // Pinned suppliers come first (hold a supplier's tab to pin it), the rest by name. A supplier shows in
  // Food or Expenses only when it has items there.
  const pinned = pinnedSuppliers();
  [...sortedByName(state.suppliers)].sort((a,b)=>(pinned.includes(a.id) ? 0 : 1) - (pinned.includes(b.id) ? 0 : 1) || pinned.indexOf(a.id) - pinned.indexOf(b.id)).forEach(s=>{
    if(items.some(i=>i.supplierId===s.id)) tabs.push({id:s.id, label:s.name, pinned:pinned.includes(s.id)});
  });
  if(items.some(i=>!i.supplierId)) tabs.push({id:'__none', label:t('noSupplier')});
  return tabs;
}
/* The Food / Expenses switch at the top of Order. The other side shows how many of its items are picked,
   since one Send sends both. */
const kindPicked = k=>Object.keys(state.cart).filter(id=>state.cart[id] > 0 && itemKind(state.items.find(i=>i.id===id)) === k).length;
function renderKindSwitch(){
  const kind = orderKind();
  const pill = k=>{ const n = k === kind ? 0 : kindPicked(k);
    return `<button type="button" class="kind-pill${k===kind?' on':''}" data-kind="${k}" role="tab" aria-selected="${k===kind}">${k === 'expense' ? ICON_EXPENSE : ICON_FOOD}<span>${esc(kindLabel(k))}</span>${n ? `<span class="kind-badge">${n}</span>` : ''}</button>`; };
  return `<div class="kind-switch-row"><div class="kind-switch ${kind}" role="tablist" aria-label="${esc(t('orderKindSwitch'))}"><span class="kind-thumb" aria-hidden="true"></span>${pill('food')}${pill('expense')}</div></div>`;
}
/* Goes to Food or Expenses: the switch's thumb slides across, the summary card turns over like a card
   (the old side turns away while the new tab's numbers come round on the back, about 460 ms, transform
   and opacity only) and the page below drops in. With less motion the card simply crossfades. A
   pull-down calls this while Spark turns and the app refreshes (see initPullRefresh). */
let heroFlipGhost = null;
function switchOrderKind(kind){
  if(state.view !== 'order' || (kind !== 'food' && kind !== 'expense') || kind === orderKind()) return false;
  heroFlipGhost?.remove(); heroFlipGhost = null;
  const before = document.querySelector('.order-hero'), rect = before?.getBoundingClientRect();
  const ghost = before && rect.width ? before.cloneNode(true) : null;
  state.orderKind = kind; state.orderTab = 'all';
  lset('orderKind:' + state.account, kind);
  haptic('light');
  render();
  scrollBox().scrollTop = 0;
  const hero = document.querySelector('.order-hero');
  if(ghost && hero){
    // The old side stays where the card was, above the new one, and turns away.
    const at = hero.getBoundingClientRect();
    ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    ghost.setAttribute('aria-hidden', 'true'); ghost.classList.add('hero-flip-ghost');
    Object.assign(ghost.style, {top:at.top + 'px', left:at.left + 'px', width:at.width + 'px', height:rect.height + 'px'});
    document.body.appendChild(ghost);
    heroFlipGhost = ghost;
    const done = ()=>{ ghost.remove(); if(heroFlipGhost === ghost) heroFlipGhost = null; hero.classList.remove('flipping'); };
    if(reducedMotion() || !ghost.animate){
      const a = ghost.animate?.([{opacity:1}, {opacity:0}], {duration:180, easing:'ease-out', fill:'forwards'});
      if(a) a.onfinish = done; else done();
    }else{
      // To Expenses it turns towards the start side, back to Food the other way (mirrored in Kurdish and Arabic).
      // The depth grows with the card's width, so a wide card on a computer turns as calmly as a phone's.
      const dir = (kind === 'expense' ? -1 : 1) * (isRtl() ? -1 : 1), ease = 'cubic-bezier(.45,.05,.25,1)', pv = `perspective(${Math.round(Math.max(1100, at.width * 3))}px)`;
      hero.classList.add('flipping');
      ghost.animate([{transform:`${pv} rotateY(0deg)`}, {transform:`${pv} rotateY(${dir * 180}deg)`}], {duration:460, easing:ease, fill:'forwards'}).onfinish = done;
      hero.animate([{transform:`${pv} rotateY(${-dir * 180}deg)`}, {transform:`${pv} rotateY(0deg)`}], {duration:460, easing:ease});
    }
  }
  if(reducedMotion()) return true;
  const thumb = document.querySelector('.kind-thumb');
  const side = isRtl() ? -100 : 100, pos = k=>`translateX(${k === 'expense' ? side : 0}%)`;
  thumb?.animate?.([{transform:pos(kind === 'expense' ? 'food' : 'expense')}, {transform:pos(kind)}], {duration:245, easing:'cubic-bezier(.32,.72,0,1)'});
  [...document.querySelectorAll(hero ? '.order-hero ~ *' : '.kind-switch-row ~ *')].slice(0, 6).forEach((el, n)=>el.animate?.(
    [{opacity:.45, transform:'translate3d(0,-6px,0)'}, {opacity:1, transform:'none'}],
    {duration:230, delay:n * 9, easing:'cubic-bezier(.23,1,.32,1)', fill:'backwards'}));
  return true;
}
document.addEventListener('click', e=>{
  const b = e.target.closest?.('.kind-switch [data-kind]');
  if(b) switchOrderKind(b.dataset.kind);
});
function renderOrder(){
  const kind = orderKind(), items = kindItems(kind);
  if(!items.length){
    if(kind === 'expense') return renderKindSwitch() + emptyState(esc(t(state.expensesReady ? 'noExpenseItemsYet' : 'expensesNotReady')), canDo('catalog') && state.expensesReady ? 'expense' : null);
    if(!state.items.length) return emptyState(t('noItemsYet'), canDo('catalog') ? 'item' : null);
    return renderKindSwitch() + emptyState(t('noItemsYet'), canDo('catalog') ? 'item' : null);
  }
  const tabs = orderTabs(), orderable = orderableItems(kind);
  if(!tabs.some(tb=>tb.id===state.orderTab)) state.orderTab = 'all';

  const groupHtml = renderOrderResults();
  const [selectedCount, selectedSupplierCount] = orderTabCounts();

  const tabsHtml = `<div class="order-tabs-shell">
    <button class="tab-scroll tab-scroll-prev" id="orderTabsPrev" aria-label="${t('previousSuppliers')}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="order-tabs" id="orderTabs">${tabs.map(tb=>`
      <button class="tab-pill ${state.orderTab===tb.id?'active':''}${tb.pinned?' pinned':''}" aria-pressed="${state.orderTab===tb.id}" data-ordertab="${esc(tb.id)}">${tb.pinned ? `<span class="tab-pin" aria-hidden="true">${ICON_PIN}</span>` : ''}${esc(tb.label)}<span class="tab-count">${tb.id==='all'?orderable.length:orderable.filter(i=>(i.supplierId||'__none')===tb.id).length}</span></button>
    `).join('')}</div>
    <button class="tab-scroll tab-scroll-next" id="orderTabsNext" aria-label="${t('nextSuppliers')}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
  </div>`;

  return `
    ${renderKindSwitch()}
    <div id="sharedDraftStatus">${draftStatusHtml()}</div>
    ${renderOrderHero(selectedCount, selectedSupplierCount, {clear:true})}
    <div id="ricoSuggest">${renderRicoSuggestion()}</div>
    <div id="orderRequests">${typeof renderOrderRequests === 'function' ? renderOrderRequests() : ''}</div>
    ${tabsHtml}
    <div class="search-row">
      <div class="search-wrap">${ICON_SEARCH}<input class="search-input" id="itemSearch" aria-label="${t('searchPlaceholder')}" placeholder="${t('searchPlaceholder')}" value="${esc(state.search)}"><button type="button" class="search-clear" id="itemSearchClear" aria-label="${esc(t('clearSearch'))}" ${state.search?'':'hidden'}>&times;</button></div>
      <div class="order-arrange-row" id="orderArrangeRow">${renderOrderArrangeControl()}</div>
    </div>
    <div id="orderResults" aria-live="polite">${groupHtml || emptyState(t('noSearchResults'))}</div>
  `;
}
/* Search only replaces this result region; rebuilding #app on each keystroke
   was the cause of the apparent page refresh on phones. */
function renderOrderResults(){
  const lastQty = prefOn('showLastQty') ? lastQtyMap() : null;
  const q = foldText(state.search.trim());
  const kindList = kindItems();
  const tabFiltered = state.orderTab==='all'
    ? kindList
    : kindList.filter(i=>(i.supplierId||'__none')===state.orderTab);
  const availableItems = tabFiltered.filter(i=>i.available!==false);
  const visibleItems = q ? globalThis.RicottaSearch.rank(availableItems,state.search,itemSearchFields) : availableItems;
  // Favourites lead the list (in a supplier's tab too) and are not repeated in their supplier's group.
  const pinned = !q ? state.pins.map(id=>tabFiltered.find(i=>i.id===id)).filter(i=>i && i.available!==false) : [];

  const groups = Object.create(null);
  visibleItems.forEach(i=>{
    const key = i.supplierId || '__none';
    (groups[key] = groups[key]||[]).push(i);
  });
  const groupHtml = Object.keys(groups).sort((a,b)=>nameCollator().compare(a==='__none'?t('noSupplier'):supplierName(a), b==='__none'?t('noSupplier'):supplierName(b))).map(key=>{
    const label = key==='__none' ? t('noSupplier') : supplierName(key);
    // Pinned items show only under Pinned: a supplier whose items are all pinned has no group of its own.
    const shown = q ? groups[key] : sortedSupplierItems(groups[key]).filter(i=>!pinned.some(p=>p.id===i.id));
    if(!shown.length) return '';
    const rows = shown.map(i=>itemRowHtml(i, lastQty)).join('');
    return state.orderTab==='all' ? `<div class="supplier-group">
      <div class="supplier-head"><span class="supplier-heading-name">${esc(label)}<span class="supplier-item-count">${shown.length}</span></span></div>
      <div class="supplier-items-grid">${rows}</div>
    </div>` : `<div class="supplier-items-grid standalone">${rows}</div>`;
  }).join('');

  const pinnedHtml = pinned.length ? `<div class="supplier-group pinned-group">
      <div class="supplier-head"><span class="supplier-heading-name"><span class="pin-head-bar" aria-hidden="true"></span>${esc(t('pinnedTitle'))}<span class="supplier-item-count pin-head-count">${pinned.length}</span></span></div>
      <div class="supplier-items-grid">${pinned.map(i=>itemRowHtml(i, lastQty)).join('')}</div>
    </div>` : '';
  return groupHtml || pinnedHtml ? pinnedHtml + groupHtml : groupHtml;
}
/* The unit under an item's name. With more than one format it is a small button: a tap changes this
   line to the next one. */
function lineUnitHtml(i){
  const label = unitLabel(lineUnit(i));
  return lineFormats(i).length < 2 ? `<span data-unit-of="${esc(i.id)}">${esc(label)}</span>`
    : `<button type="button" class="line-unit" data-line-unit="${esc(i.id)}" data-unit-of="${esc(i.id)}" aria-label="${esc(t('lineUnitChange')(label))}" title="${esc(t('lineUnitChange')(label))}"><span>${esc(label)}</span>${ICON_SWAP_SM}</button>`;
}
const ICON_SWAP_SM = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3.5 7.5 7 11M3.5 7.5H17M17 13l3.5 3.5L17 20M20.5 16.5H7"/></svg>';
function nextLineUnit(id, unitId){
  const item = state.items.find(i=>i.id === id), all = lineFormats(item);
  if(all.length < 2) return;
  setLineUnit(id, unitId || all[(all.indexOf(lineUnit(item)) + 1) % all.length]);
  haptic('selection');
  paintLineUnit(id);
  persistCartDraft();
}
function paintLineUnit(id){
  const item = state.items.find(i=>i.id === id);
  document.querySelectorAll(`#orderResults [data-unit-of="${CSS.escape(id)}"]`).forEach(el=>{
    const label = unitLabel(lineUnit(item)), span = el.querySelector('span') || el;
    if(span.textContent === label) return;
    span.textContent = label;
    if(el.matches('button')){ el.setAttribute('aria-label', t('lineUnitChange')(label)); el.title = t('lineUnitChange')(label); }
  });
}
document.addEventListener('click', e=>{ const b = e.target.closest?.('[data-line-unit]'); if(b) nextLineUnit(b.dataset.lineUnit); });
/* One item on the Order screen: name, unit, its note, and - / quantity / +. A pinned item shows once,
   under Pinned (not again in its supplier's group). */
function itemRowHtml(i, lastQty, {qty = state.cart[i.id] || 0, unit = null, pinned = state.pins.includes(i.id)} = {}){
  const unitHtml = unit === null ? lineUnitHtml(i) : esc(unit);
  return `
      <div class="item-row ${qty>0?'has-qty':''}${itemLowAlert(i) ? ' low-alert' : ''}${pinned ? ' pinned' : ''}" data-item-id="${esc(i.id)}">
        <div class="item-info">
          <div class="item-name">${pinned ? `<span class="item-pin" aria-hidden="true">${ICON_PIN}</span>` : ''}${esc(i.name)}</div>

          <div class="item-unit">${unitHtml}${lastQty && lastQty[i.id] ? ` · <span class="item-last">${esc(t('lastQty')(lastQty[i.id]))}</span>` : ''}${i.note ? ` · <span class="item-note" dir="auto">“${esc(i.note)}”</span>` : ''}</div>
          ${itemStockLine(i)}
        </div>
        <div class="stepper">
          <button class="step-btn" data-dec="${esc(i.id)}" aria-label="${esc(t('decreaseQty')(i.name))}" ${qty>0?'':'disabled'}>−</button>
          <input class="qty-input" type="text" inputmode="decimal" autocomplete="off" value="${qty}" aria-label="${esc(t('quantityFor')(i.name))}" data-qty="${esc(i.id)}">
          <button class="step-btn" data-inc="${esc(i.id)}" aria-label="${esc(t('increaseQty')(i.name))}">+</button>
        </div>
      </div>`;
}
/* An item linked to a stock item (Manage, edit the item): how much is in Main Storage, under its unit.
   How old the reading is shows on hover (or a long press) only. */
const stockQty = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:3});
/* The same words as HTML, the amount kept apart (<bdi>) so a Kurdish unit never turns the line around. */
function stockHtml(st){
  if(st.empty) return esc(t('stockNoneMain'));
  // Several linked stock items: each kind added up, side by side ("20 pieces + 3 kilos in Main Storage").
  const kinds = st.multi && Array.isArray(st.kinds) && st.kinds.length ? st.kinds : [{qty:st.qty, unit:st.unit}];
  const amounts = kinds.map(k=>`<bdi dir="${isRtl() ? 'rtl' : 'ltr'}">${esc(stockQty(k.qty))} ${esc(k.unit)}</bdi>`).join(' + ');
  return esc(t('stockLineMain')('\u2063')).replace('\u2063', amounts);
}
/* Below its order level (Manage, Levels): the Order screen shows the item yellow for as long as it is. */
const itemLowAlert = i=>!!i.level?.low;
// Stock read more than 30 minutes ago: the numbers may be behind what is really on the shelf.
/* When the stock was really last read: the list's own time, or a later read that found nothing changed
   (state.stockCheckedAt, which comes with the dollar rate every 2 minutes). */
function stockSeenAt(at){
  const own = at ? new Date(at).getTime() : NaN, seen = state.stockCheckedAt ? Date.parse(state.stockCheckedAt) : NaN;
  const best = Math.max(Number.isFinite(own) ? own : -Infinity, Number.isFinite(seen) ? seen : -Infinity);
  return Number.isFinite(best) ? new Date(best).toISOString() : (at ? String(at) : null);
}
function stockIsOld(at){ const ms = at ? Date.parse(at) : NaN; return Number.isFinite(ms) && Date.now() - ms > 30 * 60 * 1000; }
function itemStockLine(i){
  const raw = i.stockItem && i.stock;
  if(!raw || raw.missing) return '';
  const st = {...raw, at:raw.at ? stockSeenAt(raw.at) : raw.at};
  // The colour says the state at a glance: red empty, amber low (at or below its alert level, or under
  // 3 days at the usual pace), green in stock. The words say the same for anyone who can't tell the
  // colours apart ("None", "Low").
  const alerted = itemLowAlert(i);
  const lvl = st.empty ? 'empty' : alerted ? 'low' : ['low', 'ok'].includes(st.level) ? st.level : '';
  const when = [st.at ? t('stockReadAgo')(timeAgo(st.at)) : '', lvl === 'low' && !alerted ? t('stockLowHint') : ''].filter(Boolean).join(' · ');
  const tag = lvl !== 'low' ? '' : t('stockLowTag');
  // Read more than 30 minutes ago (the reader is behind): say so calmly next to the number.
  const stale = stockIsOld(st.at) ? ` <span class="stock-old" dir="auto">${esc(t('stockOld')(timeAgo(st.at)))}</span>` : '';
  return `<div class="item-stock${lvl ? ' lvl-' + lvl : ''}${st.empty ? ' none' : ''}"${when ? ` title="${esc(when)}"` : ''}>${stockHtml(st)}${tag ? ` <span class="item-stock-tag" dir="auto">${esc(tag)}</span>` : ''}${stale}</div>`;
}
// On a phone (no hover), a tap on the stock line says how old the reading is.
document.addEventListener('click', e=>{ const el = e.target.closest?.('.item-stock[title]'); if(el && matchMedia('(hover: none)').matches) toast(el.title); });
function refreshOrderResults(){
  const results = document.getElementById('orderResults');
  if(!results) return;
  results.innerHTML = renderOrderResults() || emptyState(t('noSearchResults'));
  attachOrderResultEvents(results);
}
/* Quantity changes keep every row and input mounted, including keyboard
   focus and pointer targets. Filtering is the only path rebuilding results. */
function refreshOrderView(pulseItemId=null){
  persistCartDraft();
  const quantitySelector = pulseItemId ? `#orderResults [data-qty="${CSS.escape(pulseItemId)}"]` : '#orderResults [data-qty]';
  document.querySelectorAll(quantitySelector).forEach(input=>{
    const qty=state.cart[input.dataset.qty]||0, row=input.closest('.item-row'), was=Number(input.value)||0;
    input.value=qty;
    row.classList.toggle('has-qty',qty>0);
    paintLineUnit(input.dataset.qty);
    if(pulseItemId && qty!==was) tickInput(input, was, qty);
    row.querySelector('[data-dec]').disabled=qty===0;
  });
  refreshCartSummary();
}
function refreshCartSummary(){
  const c=cartCount();
  // Hero stat
  const hero = document.querySelector('.hero-card');
  if(hero){
    const [selectedCount, selectedSupplierCount] = orderTabCounts();
    const stat = hero.querySelector('.hero-stat');
    const count = hero.querySelector('.hero-count');
    const sub = hero.querySelector('.hero-sub');
    if(count && count.textContent !== String(c)){ tickNumber(count, count.textContent, c); }
    hero.querySelector('.hero-word').textContent = t('heroStatWord')(c);
    if(stat) stat.setAttribute('aria-label', t('heroStat')(c));
    if(sub) sub.textContent = t('heroSub')(selectedCount, selectedSupplierCount);
  }
  // Floating send bar: springs in with the first picked item, away with the last.
  const bar = document.querySelector('.bottom-bar');
  if(bar){
    bar.classList.toggle('show', c>0);
    const send = document.getElementById('sendOrdersBtn');
    send.disabled = c === 0 || !canDo('send');
    send.querySelector('.send-meta').textContent = sendMeta();
    const link = document.getElementById('shareOrderLinkBtn');
    if(link) link.disabled = c === 0;
  }
  const clear=document.getElementById('clearOrderBtn');
  if(clear) clear.hidden = c===0;
  // The "Rozh's order" banner goes with the last item (sent or cleared).
  if(c===0) document.querySelector('.ol-banner')?.remove();
  // The other tab's count of picked items (one Send sends both).
  document.querySelectorAll('.kind-switch [data-kind]').forEach(pill=>{
    const n = pill.dataset.kind === orderKind() ? 0 : kindPicked(pill.dataset.kind);
    let badge = pill.querySelector('.kind-badge');
    if(!n){ badge?.remove(); badgeSeen['kind-' + pill.dataset.kind] = 0; return; }
    if(!badge){ badge = document.createElement('span'); badge.className = 'kind-badge'; pill.appendChild(badge); }
    badge.textContent = String(n);
    badgePop(badge, 'kind-' + pill.dataset.kind, n);
  });
  const draft=document.querySelector('.draft-state');
  if(draft) draft.textContent=c?draftProgressLabel():t('heroNothingYet');
  paintRicoSuggestion();
}
/* The most of one item a single order can hold (the server refuses more). */
const MAX_QTY = 99999;
function cartCount(){ return Object.values(state.cart).filter(q=>q>0).length; }
function sendMeta(){
  const c = cartCount();
  const sups = new Set(Object.keys(state.cart).filter(id=>state.cart[id]>0).map(id=>(state.items.find(i=>i.id===id)||{}).supplierId||'__none')).size;
  return c ? `${t('itemsSelected')(c)} · ${t('supplierCount')(sups)}` : '';
}
function renderOrderBottomBar(){
  const c = cartCount();
  // Without the send role the draft is still made here and shared; Rozh sends it.
  const label = canDo('send') ? t('sendOrders') : t('sendNoAccess');
  return `<div class="bottom-bar ${c>0?'show':''}">
    ${typeof renderOrderLinkButton === 'function' ? renderOrderLinkButton() : ''}
    <button class="send-btn" id="sendOrdersBtn" ${c===0 || !canDo('send')?'disabled':''}>
      <span class="send-text"><span class="send-label">${esc(label)}</span><span class="send-meta">${sendMeta()}</span></span>
    </button>
  </div>`;
}
/* Supplier tabs: hold one to pin it first or edit it, like an item. */
const pinnedSuppliers = ()=>Array.isArray(state.settings?.pinnedSuppliers) ? state.settings.pinnedSuppliers.filter(id=>state.suppliers.some(s=>s.id === id)) : [];
/* The tabs glide to their new places (pinned first) instead of jumping: each starts where it was. */
function renderTabsGliding(){
  const before = new Map([...document.querySelectorAll('[data-ordertab]')].map(b=>[b.dataset.ordertab, b.getBoundingClientRect().left]));
  render();
  if(reducedMotion()) return;
  document.querySelectorAll('[data-ordertab]').forEach(b=>{
    const was = before.get(b.dataset.ordertab); if(was === undefined) return;
    const dx = was - b.getBoundingClientRect().left;
    if(Math.abs(dx) > 1) b.animate?.([{transform:`translateX(${dx}px)`}, {transform:'none'}], {duration:460, easing:'cubic-bezier(.32,.72,0,1)'});
  });
}
function togglePinSupplier(id){
  const now = pinnedSuppliers();
  setSetting('pinnedSuppliers', now.includes(id) ? now.filter(x=>x !== id) : [...now, id].slice(-30)).then(()=>{ if(state.view === 'order') render(); });
  if(state.view === 'order') renderTabsGliding();
}
function openSupplierTabMenu(tab){
  const id = tab.dataset.ordertab;
  if(!state.suppliers.some(s=>s.id === id)) return;
  closeContextMenu();
  const rect = tab.getBoundingClientRect();
  const actions = [['pin', pinnedSuppliers().includes(id) ? t('unpinSupplier') : t('pinSupplier'), ICON_PIN]];
  if(canDo('catalog')) actions.push(['edit', t('editSupplier'), ICON_EDIT]);
  haptic('medium');
  const layer = document.createElement('div');
  layer.id = 'ctxLayer'; layer.className = 'ctx-layer';
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - 232);
  layer.innerHTML = `<div class="ctx-scrim"></div>
    <div class="ctx-menu" role="menu" style="top:${rect.bottom + 10}px;left:${left}px">
      ${actions.map(([a, label, icon])=>`<button type="button" role="menuitem" data-ctx="${a}"><span>${esc(label)}</span>${icon}</button>`).join('')}
    </div>`;
  document.body.appendChild(layer);
  layer.querySelector('.ctx-scrim').onclick = closeContextMenu;
  layer.addEventListener('keydown', e=>{ if(e.key==='Escape') closeContextMenu(); });
  layer.querySelector('[data-ctx]')?.focus({preventScroll:true});
  layer.querySelectorAll('[data-ctx]').forEach(b=>b.onclick=()=>{
    closeContextMenu();
    if(b.dataset.ctx === 'pin') togglePinSupplier(id);
    else openSupplierModal(id);
  });
}
function attachSupplierTabHold(tab){
  let timer = 0, x = 0, y = 0, held = false;
  const stop = ()=>{ clearTimeout(timer); document.removeEventListener('pointermove', move); };
  const move = e=>{ if(Math.abs(e.clientX - x) > 8 || Math.abs(e.clientY - y) > 8) stop(); };
  tab.addEventListener('pointerdown', e=>{
    if(e.button > 0) return;
    held = false; x = e.clientX; y = e.clientY;
    timer = setTimeout(()=>{ held = true; stop(); openSupplierTabMenu(tab); }, 480);
    document.addEventListener('pointermove', move, {passive:true});
  });
  ['pointerup','pointercancel'].forEach(type=>tab.addEventListener(type, stop));
  tab.addEventListener('contextmenu', e=>{ e.preventDefault(); if(!held) openSupplierTabMenu(tab); });
  // The click that ends a hold doesn't also switch the tab.
  tab.addEventListener('click', e=>{ if(held){ e.stopImmediatePropagation(); held = false; } }, true);
}
function attachOrderEvents(){
  paintDraftStatus();
  if(typeof attachOrderRequests === 'function') attachOrderRequests();
  document.querySelectorAll('[data-ordertab]').forEach(attachSupplierTabHold);
  document.querySelectorAll('[data-ordertab]').forEach(b=>b.onclick=()=>{
    if(state.orderTab===b.dataset.ordertab) return;
    tabMemory.set(state.orderTab, scrollBox().scrollTop);
    state.orderTab = b.dataset.ordertab;
    document.querySelectorAll('[data-ordertab]').forEach(tab=>{
      const active=tab.dataset.ordertab===state.orderTab;
      tab.classList.toggle('active',active);tab.setAttribute('aria-pressed',String(active));
    });
    const arrange=document.getElementById('orderArrangeRow');
    arrange.innerHTML=renderOrderArrangeControl();
    attachOrderResultEvents(arrange);
    refreshOrderResults();refreshCartSummary();
    if(tabMemory.has(state.orderTab)) scrollBox().scrollTop = tabMemory.get(state.orderTab);
    animateUi(document.getElementById('orderResults'),[{opacity:.4,transform:'translateY(6px)'},{opacity:1,transform:'none'}]);
  });
  const search = document.getElementById('itemSearch');
  document.getElementById('itemSearchClear')?.addEventListener('click',()=>{state.search='';search.value='';document.getElementById('itemSearchClear').hidden=true;refreshOrderResults();search.focus();});
  if(search) search.oninput = (e)=>{
    state.search = e.target.value;document.getElementById('itemSearchClear').hidden=!state.search;
    refreshOrderResults();
  };
  attachOrderResultEvents(document.getElementById('orderResults'));
  const tabs=document.getElementById('orderTabs');
  if(tabs){
    // Slides only the strip of supplier tabs (scrollIntoView would also move the page, which lost
    // the remembered place when coming back to Order).
    const centerTab=(pill, smooth)=>{
      const strip=tabs.getBoundingClientRect(), rect=pill.getBoundingClientRect();
      tabs.scrollBy({left:rect.left + rect.width/2 - (strip.left + strip.width/2), behavior:smooth && !reducedMotion() ? 'smooth' : 'auto'});
    };
    const scrollTabs=step=>{
      const pills=[...tabs.querySelectorAll('.tab-pill')];
      if(!pills.length) return;
      const center=tabs.getBoundingClientRect().left+tabs.clientWidth/2;
      let index=0, distance=Infinity;
      pills.forEach((pill,i)=>{const rect=pill.getBoundingClientRect();const d=Math.abs(rect.left+rect.width/2-center);if(d<distance){distance=d;index=i;}});
      centerTab(pills[Math.max(0,Math.min(pills.length-1,index+step))], true);
    };
    const prev=document.getElementById('orderTabsPrev');
    const next=document.getElementById('orderTabsNext');
    if(prev) prev.onclick=()=>scrollTabs(-1);
    if(next) next.onclick=()=>scrollTabs(1);
    // The arrows (computers) only when the tabs don't all fit, each faded at its own end.
    const arrows=()=>{
      const max=tabs.scrollWidth-tabs.clientWidth, x=Math.abs(tabs.scrollLeft);
      tabs.parentElement?.classList.toggle('fits', max<=1);
      if(prev) prev.disabled=x<=1;
      if(next) next.disabled=x>=max-1;
    };
    tabs.addEventListener('scroll',arrows,{passive:true});
    if(typeof ResizeObserver === 'function') new ResizeObserver(arrows).observe(tabs); else requestAnimationFrame(arrows);
    tabs.addEventListener('wheel',e=>{
      if(Math.abs(e.deltaY)<=Math.abs(e.deltaX)) return;
      e.preventDefault();
      tabs.scrollBy({left:e.deltaY,behavior:'auto'});
    },{passive:false});
    const active=tabs.querySelector('.tab-pill.active');
    if(active) centerTab(active, false);
  }
  attachOrderResultEvents(document.getElementById('orderArrangeRow'));
  const clear=document.getElementById('clearOrderBtn');
  if(clear) clear.onclick=()=>{
    const before={...state.cart};
    // A cleared order starts over. An order being saved right now is kept; one whose save failed can be
    // cleared too (a save the server refuses would otherwise reopen on every Send), and Undo brings it back.
    const queue=state.queue?.record && state.queue.saveState!=='failed' ? null : state.queue;
    // The chosen rows nod away one after another, top to bottom, while their amounts go to zero.
    const rows=[...document.querySelectorAll('#orderResults .item-row.has-qty')].slice(0,14);
    rows.forEach((row,i)=>row.animate?.([{transform:'none',opacity:1},{transform:'translateX(-14px) scale(.98)',opacity:.35,offset:.5},{transform:'none',opacity:1}],{duration:420,delay:i*40,easing:'cubic-bezier(.32,.72,0,1)'}));
    state.cart={};persistCartDraft();if(queue){state.queue=null;persistQueue();}refreshOrderView();paintDraftStatus();
    toast(t('orderCleared'),'ok',{undo:()=>{ state.cart=before;persistCartDraft();paintDraftStatus(); if(queue&&!state.queue){state.queue=queue;persistQueue();} refreshOrderView(); }});
  };
  const send = document.getElementById('sendOrdersBtn');
  if(send) send.onclick = ()=>startSendQueue();
  const options=document.querySelector('.order-options');
  options?.addEventListener('toggle',()=>{if(options.open)loadRicoSuggestion();});
}
/* Opens Send to suppliers with the current draft (the Send button, and
   Rico's "open send" shortcut). Returns false when there is nothing to send. */
async function startSendQueue(){
  if(!canDo('send')){ toast(t('sendNoAccess'), 'warn'); return false; }
  if(sharedDraft.conflicts.length){ toast(t('draftConflict')); return false; }
  // An order that is already being saved (or failed to save) is finished first.
  if(state.queue?.record){ goView('queue'); return true; }
  const bySupplier = Object.create(null);
  Object.keys(state.cart).forEach(id=>{
    const qty = state.cart[id]; if(!qty) return;
    const item = state.items.find(i=>i.id===id); if(!item || item.available===false) return;
    const sid = item.supplierId || '__none';
    (bySupplier[sid] = bySupplier[sid]||[]).push({itemId:id, name:item.name, qty, unit:lineUnit(item), sortOrder:item.sortOrder});
  });
  // Not a hard block -- ordering twice in a day can be intentional -- just
  // make sure it's not an accident before it goes out again.
  const already = Object.keys(bySupplier).filter(sid=>sid!=='__none' && sentToSupplierToday(sid));
  if(already.length){
    const names = already.map(sid=>(state.suppliers.find(s=>s.id===sid)||{}).name).filter(Boolean).join(', ');
    if(!(await showConfirm(t('confirmDoubleOrder')(names), {okLabel: t('sendAnother'), okClass: 'btn-primary'}))) return false;
  }
  if(!Object.keys(bySupplier).length) return false;
  // Going back to Order and pressing Send again keeps the suppliers already sent (same items, same amounts):
  // starting over made the order look unsent, and it never reached History.
  const before = state.queue && Date.now() - state.queue.at < QUEUE_KEEP_MS ? state.queue : [];
  state.queue = Object.keys(bySupplier).map(sid=>{
    const old = before.find(e=>e.supplierId===sid);
    return {supplierId: sid, items: bySupplier[sid], sent: !!(old && old.sent && sameQueueItems(old.items, bySupplier[sid]))};
  });
  const queue = state.queue, same = queue.length === before.length && queue.every((e, n)=>before[n].supplierId === e.supplierId && sameQueueItems(before[n].items, e.items));
  queue.at = Date.now();
  queueFront = null;
  persistQueue();
  const open = ()=>{ if(state.queue !== queue) return; goView('queue'); if(queue.every(e=>e.sent)) maybeFinishQueue(); };
  if(!same) playSmall('ready');
  // The ring counts the suppliers once; coming back to the same order opens the page straight away.
  if(same || !ordersReadyMoment.show(queue, open)) open();
  return true;
}
const sameQueueItems = (a, b)=>{
  const key = list=>list.map(i=>i.itemId+'='+i.qty+' '+(i.unit||'')).sort().join();
  return key(a) === key(b);
};
/* The send queue is kept on this phone (per account) until the order is saved. An iPhone can close the app
   while WhatsApp is open; without this the suppliers already sent were forgotten and the order never
   reached History. A queue left unfinished for 3 hours is dropped (the order itself stays as a draft). */
const QUEUE_KEEP_MS = 3*60*60*1000;
function persistQueue(){
  if(!state.account) return;
  const q = state.queue;
  lset('sendQueue:'+state.account, q ? {
    at: q.at || Date.now(), record: q.record || null, saveState: q.saveState === 'failed' ? 'failed' : null,
    entries: q.map(e=>({supplierId:e.supplierId, items:e.items, sent:!!e.sent}))
  } : null);
}
function restoreQueue(){
  if(!state.account || state.queue) return false;
  const saved = lget('sendQueue:'+state.account);
  if(!saved) return false;
  const entries = Array.isArray(saved.entries) ? saved.entries.filter(e=>e && typeof e.supplierId === 'string' && Array.isArray(e.items) && e.items.length) : [];
  const done = saved.record && state.history.some(h=>h.id===saved.record.id);
  if(done){
    // Saved before the app closed: the draft it came from is finished too.
    entries.forEach(e=>e.items.forEach(item=>{ if(state.cart[item.itemId] === item.qty) delete state.cart[item.itemId]; }));
    persistCartDraft();
  }
  if(!entries.length || done || !(Date.now() - Number(saved.at) < QUEUE_KEEP_MS)){ lset('sendQueue:'+state.account, null); return false; }
  const queue = entries.map(e=>({supplierId:e.supplierId, items:e.items, sent:!!e.sent}));
  queue.at = Number(saved.at);
  if(saved.record && typeof saved.record.id === 'string'){ queue.record = saved.record; queue.saveState = 'failed'; }
  state.queue = queue;
  state.view = 'queue';
  return true;
}
function attachOrderResultEvents(root){
  if(!root) return;
  attachSwipeUsual(root);
  root.querySelectorAll('[data-sort-supplier]').forEach(button=>button.onclick=()=>openSupplierItemOrder(button.dataset.sortSupplier));
  root.querySelectorAll('[data-inc],[data-dec]').forEach(b=>{
    // Pointer presses are handled by the hold-to-repeat code below; a click
    // with detail 0 comes from the keyboard (Enter or Space).
    b.onclick=e=>{ if(e.detail===0) stepQty(b); };
    b.onpointerdown=e=>startStepHold(b,e);
    b.oncontextmenu=e=>e.preventDefault();
  });
  root.querySelectorAll('[data-qty]').forEach(inp=>{
    inp.onfocus=()=>{ if(inp.value==='0') inp.value=''; else requestAnimationFrame(()=>inp.select()); };
    inp.onblur=()=>{ if(inp.value===''){ inp.value='0'; } };
    inp.onkeydown=e=>{ if(e.key==='Enter') inp.blur(); };
  });
  // Hold on a phone, right-click on a computer: the item's menu (a text box keeps its own menu).
  root.querySelectorAll('.item-row').forEach(row=>{
    row.onpointerdown=e=>startRowPress(row,e);
    // Android sends this on every long press too: never from + / - (hold-to-repeat), and never a second time
    // when the hold timer already opened the menu.
    row.oncontextmenu=e=>{ if(e.target.closest('input,textarea')) return; e.preventDefault();
      if(e.target.closest('.stepper,button') || document.getElementById('ctxLayer')) return;
      rowPress?.cancel(); openItemMenu(row); };
  });
  root.querySelectorAll('[data-qty]').forEach(inp=>inp.onchange=()=>{
    const id=inp.dataset.qty; const v=Math.min(MAX_QTY, Math.max(0, readQuantity(inp.value))); state.cart[id]=v; refreshOrderView(id);
  });
  root.querySelectorAll('[data-qty]').forEach(inp=>inp.oninput=()=>{
    const id=inp.dataset.qty; state.cart[id]=inp.value===''?0:Math.min(MAX_QTY, Math.max(0,readQuantity(inp.value)));
    persistCartDraft();
    inp.closest('.item-row').classList.toggle('has-qty',state.cart[id]>0);
    inp.closest('.item-row').querySelector('[data-dec]').disabled=state.cart[id]===0;
    refreshCartSummary();
  });
}

/* ============ Order: steppers, press-and-hold menu, Rico suggests ============ */
/* One step up or down, from a tap, a held button or the keyboard. */
function stepQty(btn){
  playQtyTick(!!btn.dataset.inc);
  const id = btn.dataset.inc || btn.dataset.dec;
  if(!id) return;
  const next = btn.dataset.inc ? Math.min(MAX_QTY, (state.cart[id]||0)+1) : Math.max(0,(state.cart[id]||0)-1);
  if(next === (state.cart[id]||0)) return;
  haptic('selection');
  const first = next > 0 && !cartCount();
  state.cart[id] = next;
  refreshOrderView(id);
}
/* Hold + or − and the number keeps going, faster the longer it's held. */
let stepHold = null;
function stopStepHold(){
  if(!stepHold) return;
  clearTimeout(stepHold.timer);
  stepHold.btn.classList.remove('holding');
  stepHold = null;
}
function startStepHold(btn, e){
  if(e.button > 0 || btn.disabled) return;
  e.preventDefault();   // no text selection or focus jump while holding
  stopStepHold();
  // A tap counts when the finger lifts without moving; holding still repeats. A finger that moves is
  // swiping or scrolling the page, so nothing is added.
  const x = e.clientX, y = e.clientY;
  stepHold = {btn, timer:0, n:0, moved:false};
  btn.classList.add('holding');
  const tick = ()=>{
    if(!stepHold || stepHold.btn !== btn || btn.disabled || !btn.isConnected){ stopStepHold(); return; }
    stepHold.run = true; stepQty(btn); stepHold.n++;
    stepHold.timer = setTimeout(tick, Math.max(45, 150 - stepHold.n*9));
  };
  stepHold.timer = setTimeout(tick, 420);
  const move = ev=>{ if(stepHold && (Math.abs(ev.clientX - x) > 10 || Math.abs(ev.clientY - y) > 10)){ stepHold.moved = true; stopStepHold(); } };
  const up = ev=>{
    const tap = stepHold && stepHold.btn === btn && !stepHold.moved && stepHold.n === 0 && ev.type === 'pointerup';
    stopStepHold();
    if(tap) stepQty(btn);
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
  };
  document.addEventListener('pointermove', move, {passive:true});
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}
window.addEventListener('blur', stopStepHold);

/* Press and hold an item row: the page blurs, the row lifts, and a small
   glass menu offers quick amounts, typing a number, or removing it. */
let rowPress = null;
function startRowPress(row, e){
  if(e.button > 0 || e.target.closest('.stepper,button,input')) return;
  const x = e.clientX, y = e.clientY;
  rowPress?.cancel();
  row.classList.add('pressing');
  const press = {row, timer:0, cancel:()=>{
    clearTimeout(press.timer); row.classList.remove('pressing');
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', press.cancel); document.removeEventListener('pointercancel', press.cancel);
    if(rowPress === press) rowPress = null;
  }};
  const move = ev=>{ if(Math.abs(ev.clientX-x) > 8 || Math.abs(ev.clientY-y) > 8) press.cancel(); };
  press.timer = setTimeout(()=>{ press.cancel(); openItemMenu(row); }, 480);
  rowPress = press;
  document.addEventListener('pointermove', move, {passive:true});
  document.addEventListener('pointerup', press.cancel);
  document.addEventListener('pointercancel', press.cancel);
}
function closeContextMenu(){
  const layer = document.getElementById('ctxLayer');
  if(!layer) return;
  layer.classList.add('closing');
  setTimeout(()=>layer.remove(), 220);
}
function openItemMenu(row){
  const id = row.dataset.itemId, item = state.items.find(i=>i.id===id);
  if(!item) return;
  closeContextMenu();
  const qty = state.cart[id] || 0;
  const rect = row.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.id = 'ctxLayer'; layer.className = 'ctx-layer';
  const actions = [[1,t('cmAdd')(1),ICON_PLUS],[5,t('cmAdd')(5),ICON_PLUS],[10,t('cmAdd')(10),ICON_PLUS],['type',t('cmType'),ICON_EDIT],
    ['pin', state.pins.includes(id) ? t('unpinItem') : t('pinItem'), ICON_PIN]];
  if(canDo('catalog')) actions.push(['note', t('itemNoteEdit'), ICON_NOTE], ['edit', t('editItem'), ICON_EDIT_ITEM], ['link', item.stockItem ? t('cmChangeStock') : t('cmLinkStock'), ICON_LINK]);
  for(const u of lineFormats(item)) if(lineFormats(item).length > 1 && u !== lineUnit(item)) actions.push(['unit:'+u, t('cmOrderIn')(unitLabel(u)), ICON_SWAP_SM]);
  actions.push(['copy', t('cmCopyName'), ICON_COPY]);
  // Ahmad's Stock tab (minibar.js): only Rozh picks what he sees.
  if(state.account === 'rozha' && typeof minibarToggle === 'function') actions.push(['minibar', minibarHas(id) ? t('mb_takeOff') : t('mb_putOn'), NAV_ICONS.minibar], ['minibarList', t('mb_manageT'), ICON_SHEET]);
  if(qty) actions.push(['remove',t('cmRemove'),ICON_DELETE]);
  haptic('medium');
  const menuH = actions.length*44 + 16, below = rect.bottom + 12 + menuH < window.innerHeight - 90;
  layer.innerHTML = `<div class="ctx-scrim"></div>
    <div class="ctx-preview" style="top:${rect.top}px;left:${rect.left}px;width:${rect.width}px;height:${rect.height}px"></div>
    <div class="ctx-menu ${below?'':'up'}" role="menu" style="${below?`top:${rect.bottom+12}px`:`top:${Math.max(12, rect.top-12-menuH)}px`};${isRtl()?`left:${Math.max(12,rect.left)}px`:`right:${Math.max(12, window.innerWidth-rect.right)}px`}">
      ${actions.map(([a,label,icon])=>`<button type="button" role="menuitem" class="${a==='remove'?'danger':''} ${a==='type'?'sep':''}" data-ctx="${a}"><span>${esc(label)}</span>${icon}</button>`).join('')}
    </div>`;
  const clone = row.cloneNode(true);
  clone.classList.remove('pressing');
  clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  clone.querySelectorAll('button,input').forEach(el=>{ el.tabIndex=-1; el.setAttribute('aria-hidden','true'); });
  layer.querySelector('.ctx-preview').appendChild(clone);
  document.body.appendChild(layer);
  placeStockParts(layer, item);
  layer.querySelector('.ctx-scrim').onclick = closeContextMenu;
  layer.addEventListener('keydown', e=>{ if(e.key==='Escape') closeContextMenu(); });
  layer.querySelector('[data-ctx]')?.focus({preventScroll:true});
  layer.querySelectorAll('[data-ctx]').forEach(b=>b.onclick=()=>{
    const a = b.dataset.ctx, before = state.cart[id] || 0;
    closeContextMenu();
    if(a === 'type'){ setTimeout(()=>document.querySelector(`#orderResults [data-qty="${CSS.escape(id)}"]`)?.focus(), 240); return; }
    if(a === 'pin'){ togglePin(id); return; }
    if(a.startsWith('unit:')){ nextLineUnit(id, a.slice(5)); return; }
    if(a === 'note'){ editItemNote(id); return; }
    if(a === 'edit'){ openItemModal(id); return; }
    if(a === 'link'){ openStockLinkSheet(id); return; }
    if(a === 'copy'){ copyItemName(item.name); return; }
    if(a === 'minibar'){ minibarToggle(id); return; }
    if(a === 'minibarList'){ openMinibarManager(); return; }
    if(a === 'remove'){
      state.cart[id] = 0; refreshOrderView(id);
      toast(t('itemRemoved'), 'ok', {undo:()=>{ state.cart[id] = before; refreshOrderView(id); }});
      return;
    }
    state.cart[id] = Math.min(MAX_QTY, before + Number(a)); refreshOrderView(id);
  });
}

/* An item linked to several stock items: next to its menu, each linked stock item with its own amount in
   Main Storage (which okra has 15, which has 5). Beside the menu when there is room, otherwise above or
   below it. One link shows nothing extra. */
function placeStockParts(layer, item){
  const parts = itemLinks(item).length > 1 && Array.isArray(item.stock?.parts) ? item.stock.parts : null;
  const menu = layer.querySelector('.ctx-menu');
  if(!parts || !menu) return;
  const card = document.createElement('div');
  card.className = 'ctx-parts';
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', t('stockPartsTitle'));
  card.innerHTML = `<div class="ctx-parts-title">${esc(t('stockPartsTitle'))}</div>${parts.map(p=>`<div class="ctx-part${p.empty ? ' none' : ''}"><span dir="auto">${esc(p.name)}</span><b>${p.empty ? esc(t('stockPartNone')) : `<bdi dir="${isRtl() ? 'rtl' : 'ltr'}">${esc(stockQty(p.qty))} ${esc(p.unit)}</bdi>`}</b></div>`).join('')}${(item.stock.gone || []).map(n=>`<div class="ctx-part gone"><span dir="auto">${esc(n)}</span><b>${esc(t('stockLinkMissing'))}</b></div>`).join('')}<div class="ctx-part total"><span>${esc(t('stockLinkTotal'))}</span><b>${stockHtml(item.stock)}</b></div>`;
  layer.appendChild(card);
  // The menu is still growing in (its opening animation): measure where it ends up, not where it starts.
  const anim = menu.style.animation; menu.style.animation = 'none';
  const m = menu.getBoundingClientRect(); menu.style.animation = anim;
  const c = {width:card.offsetWidth, height:card.offsetHeight}, gap = 10, W = innerWidth, H = innerHeight;   // the card grows in too
  let left, top;
  if(m.left - gap - c.width >= 12){ left = m.left - gap - c.width; top = m.top; }
  else if(m.right + gap + c.width <= W - 12){ left = m.right + gap; top = m.top; }
  else {
    // No room beside it (phones): below or above the menu and the held row together, never over them.
    const p = layer.querySelector('.ctx-preview')?.getBoundingClientRect() || m;
    const low = Math.max(m.bottom, p.bottom) + gap, high = Math.min(m.top, p.top) - gap - c.height;
    left = Math.min(Math.max(12, m.left), W - c.width - 12);
    top = low + c.height <= H - 12 ? low : high >= 12 ? high : Math.min(low, H - c.height - 12);
  }
  card.style.left = Math.round(left) + 'px';
  card.style.top = Math.round(Math.max(12, Math.min(top, H - c.height - 12))) + 'px';
}
/* The item's stock link on its own, from the item menu: suggestions first, search for anything else. */
function openStockLinkSheet(id){
  const {el} = openKitchenSheet('stock-link-sheet', `<div class="sel-title" dir="auto">${esc(state.items.find(i=>i.id === id)?.name || '')}</div><div class="field stock-link" id="ctxStock"></div>`, t('cmLinkStock'));
  mountStockLink(el.querySelector('#ctxStock'), id);
}
async function copyItemName(name){
  try{ await navigator.clipboard.writeText(name); toast(t('cmCopied')); }
  catch(_){ toast(t('cmCopyFailed'), 'warn'); }
}
/* Pinned items sit at the top of the Order screen (kept per account on the server). */
async function togglePin(id){
  if(offlineBlocked()) return;
  const before = state.pins.slice();
  // Items deleted since they were pinned are dropped, so they don't keep using up the 60 places.
  const kept = before.filter(x=>x !== id && state.items.some(i=>i.id === x));
  state.pins = before.includes(id) ? kept : [id, ...kept].slice(0, 60);
  refreshOrderResults();
  const r = await api('me/pins', {method:'PUT', body:{itemIds:state.pins}});
  if(!r.ok){ state.pins = before; refreshOrderResults(); toast(t('saveFailed'), 'error'); }
}
/* A short note on an item, sent with it in the WhatsApp message. */
async function editItemNote(id){
  const i = state.items.find(x=>x.id === id);
  if(!i) return;
  const note = await showPrompt(`<b>${esc(i.name)}</b><br>${esc(t('itemNoteHint'))}`, {value:i.note || '', placeholder:t('itemNoteLabel'), okLabel:t('save'), maxLength:120});
  if(note === null) return;
  const before = i.note || '';
  const next = {note:String(note).trim().slice(0, 120)};
  if(next.note === before) return;
  instantEdit('items', i.id, next, {log:{action:'edit', type:'item', name:i.name, fields:[{k:'note', from:before, to:next.note}]}});
  toast(t('savedMsg')(i.name));
}

/* "Rico suggests": the supplier whose items are below their order level, with the amounts that bring them
   back to what is always kept, worked out on the server (order-levels.js, no AI call). Loaded quietly after
   the Order screen appears and cached for a few minutes. */
const ricoSuggestion = {data:null, at:0, busy:false};
const RICO_SUGGEST_TTL = 4*60*1000;
function ricoSuggestionKey(sg){ return sg ? erbilNow().date+'|'+sg.supplierId : ''; }
function currentRicoSuggestion(){
  if(!canOpen('assistant')) return null;
  const sg = ricoSuggestion.data;
  if(!sg || sg.due || !Array.isArray(sg.lines) || !sg.lines.length) return null;
  if(lget('ricoSuggestHidden') === ricoSuggestionKey(sg)) return null;
  const lines = sg.lines.filter(l=>state.items.some(i=>i.id===l.itemId));
  if(!lines.length || lines.every(l=>(state.cart[l.itemId]||0) > 0)) return null;
  if(sentToSupplierToday(sg.supplierId)) return null;
  return {...sg, lines};
}
function renderRicoSuggestion(){
  const sg = currentRicoSuggestion();
  if(!sg) return '';
  const name = (state.suppliers.find(s=>s.id===sg.supplierId)||{}).name || sg.supplier;
  const iso = s=>'\u2068'+s+'\u2069';   // keeps a Kurdish name from flipping an English sentence (and the reverse)
  const text = sg.due && sg.reminder ? t('ricoSuggestDue')(iso(name), formatStoredIraqTime(sg.reminder)) : t('ricoSuggestLow')(iso(name), sg.lines.length);
  const preview = sg.lines.slice(0,3).map(l=>`<bdi>${esc(l.name)} ${esc(String(l.qty))} ${esc(unitLabel(l.unitId))}</bdi>`).join(' · ') + (sg.lines.length>3 ? ` +${sg.lines.length-3}` : '');
  return `<div class="rico-suggest glass ${sg.due?'due':''}">
    ${ricoFace(sg.due ? 'worried' : 'happy', 'rico-xs')}
    <div class="rico-suggest-text"><b>${esc(t('ricoSuggestsLabel'))}</b><span>${esc(text)}</span><small dir="auto">${preview}</small></div>
    <button type="button" class="btn btn-primary rico-suggest-add" id="ricoSuggestAdd">${esc(t('ricoSuggestAdd')(sg.lines.length))}</button>
    <button type="button" class="rico-suggest-x" id="ricoSuggestHide" aria-label="${esc(t('ricoSuggestDismiss'))}">${ICON_CLOSE_SM}</button>
  </div>`;
}
function paintRicoSuggestion(){
  const box = document.getElementById('ricoSuggest');
  if(!box) return;
  const html = renderRicoSuggestion();
  if(box.dataset.html !== html){ box.innerHTML = html; box.dataset.html = html; }
  const add = document.getElementById('ricoSuggestAdd'), hide = document.getElementById('ricoSuggestHide');
  if(add) add.onclick = ()=>{
    const sg = currentRicoSuggestion(); if(!sg) return;
    const before = {...state.cart};
    // Lines already in the order stay as the person left them.
    sg.lines.forEach(l=>{ if(state.cart[l.itemId] > 0) return; state.cart[l.itemId] = Math.max(1, roundQuantity(Number(l.qty)||1)); setLineUnit(l.itemId, l.unitId); });
    persistCartDraft(); refreshOrderView();
    const name = (state.suppliers.find(s=>s.id===sg.supplierId)||{}).name || sg.supplier;
    toast(t('ricoSuggestAdded')(sg.lines.length, '\u2068'+name+'\u2069'), 'ok', {undo:()=>{ state.cart = before; persistCartDraft(); refreshOrderView(); }});
  };
  if(hide) hide.onclick = ()=>{ lset('ricoSuggestHidden', ricoSuggestionKey(ricoSuggestion.data)); paintRicoSuggestion(); };
}
async function loadRicoSuggestion(){
  paintRicoSuggestion();
  if(!canOpen('assistant') || ricoSuggestion.busy || Date.now() - ricoSuggestion.at < RICO_SUGGEST_TTL) return;
  ricoSuggestion.busy = true;
  try{
    const r = await api('assistant/suggestion');
    ricoSuggestion.at = Date.now();
    if(r.ok) ricoSuggestion.data = r.data && r.data.suggestion || null;
  }finally{ ricoSuggestion.busy = false; }
  if(state.view === 'order') paintRicoSuggestion();
}

/* ============ Send queue ============ */
function buildMessage(entry){
  const noteOf = i => (state.items.find(x=>x.id === i.itemId) || {}).note;
  const lines = sortedSupplierItems(entry.items).map(i=>`• ${i.name}: ${i.qty} ${unitLabel(i.unit)}${noteOf(i) ? ` (${noteOf(i)})` : ''}`);
  const header = ({en:'New order from Ricotta:', ku:'داواکارییەکی نوێ لە چێشتخانەی ریکۆتا:', ar:'طلب جديد من مطبخ ريكوتا:'})[state.lang];
  return [header, lines.join('\n')].join('\n');
}
/* WhatsApp wants the full international number without + or 00. Iraqi numbers
   written the local way (0750 123 4567 or 750 123 4567) get +964; a number
   that is already international (+964…, 00964…, or another country) is kept.
   Digits typed on a Kurdish or Arabic keyboard (٠٧٥٠…, ۰۷۵۰…) count as 0750…. */
function waNumber(phone){
  const raw = String(phone || '').trim().replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6F0);
  let p = raw.replace(/[^0-9]/g,'');
  if(p.startsWith('00')) p = p.slice(2);
  else if(raw.startsWith('+') || p.startsWith('964')){ /* already international */ }
  else if(p.startsWith('0')) p = '964' + p.slice(1);
  else p = '964' + p;
  return p;
}
function waLink(phone, text){
  const p = waNumber(phone);
  // Phones open the WhatsApp app itself (wa.me first shows a "Continue to chat" web page);
  // a computer keeps the web link, since the WhatsApp app may not be installed there.
  return waOpensApp() ? `whatsapp://send?phone=${p}&text=${encodeURIComponent(text)}` : `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
function waOpensApp(){ return isIOS() || /Android/i.test(navigator.userAgent); }
/* WhatsApp's mark: a phone inside a round chat bubble with its tail at the bottom left (Rozh, 2026-12-18). */
const ICON_WHATSAPP = `<svg class="wa-mark" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.3 20.7l1.35-4.55A8.75 8.75 0 1 1 8.05 19.4z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path fill="currentColor" d="M9.15 7.2c.34-.13.72.02.86.35l.86 2.02c.13.3.06.64-.18.86l-.66.62c.64 1.28 1.66 2.3 2.94 2.94l.62-.66c.22-.24.56-.31.86-.18l2.02.86c.33.14.48.52.35.86-.38 1.05-1.38 1.72-2.48 1.58-3.5-.42-6.28-3.2-6.7-6.7-.14-1.1.53-2.1 1.51-2.55z"/></svg>`;
/* A PDF: a sheet with its corner folded and the red label. */
const ICON_PDF = `<svg class="pdf-mark" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 1.8h7.6L20 7.7v12.6a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V3.8a2 2 0 0 1 2-2Z" fill="#fff" stroke="#C9CDD2" stroke-width=".8"/><path d="M14.1 1.8 20 7.7h-3.9a2 2 0 0 1-2-2Z" fill="#D5D9DE"/><rect x="1.8" y="11" width="17" height="8" rx="1.7" fill="#E5252A"/><path d="M4.6 17.1v-4.2h1.5a1.35 1.35 0 0 1 0 2.7H4.6M9 12.9v4.2h1a2.1 2.1 0 0 0 0-4.2ZM16.6 12.9h-2.4v4.2M14.2 15.1h2" fill="none" stroke="#fff" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_CHAT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.5A8.4 8.4 0 1 1 21 11.5Z"/></svg>`;
const ICON_BACK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;
/* Send to suppliers, one at a time (Rozh's pick, 2026-12-24): the supplier to send now fills the page, the others
   wait behind it (press one to bring it forward), and the ones already sent are listed below. */
let queueFront = null;
function queueFrontIndex(){
  const q = state.queue || [], open = q.findIndex(e=>!e.sent && e.supplierId === queueFront);
  return open >= 0 ? open : q.findIndex(e=>!e.sent);
}
function renderQueue(){
  if(!state.queue) return emptyState(t('noHistory'));
  const q = state.queue, front = queueFrontIndex(), saveState = q.saveState;
  const of = e=>{ const sup = state.suppliers.find(s=>s.id === e.supplierId); return {sup, name:sup ? sup.name : t('noSupplier'), phone:!!(sup && sup.phone)}; };
  // A plain link, not window.open: the iPhone always hands a tapped WhatsApp link to WhatsApp, while
  // opening it from script could fail on one iPhone and work on another.
  const link = (e, i, cls, label)=>`<a class="${cls}" data-send="${i}" href="${esc(waLink(of(e).sup.phone, buildMessage(e)))}"${waOpensApp() ? '' : ' target="_blank" rel="noopener noreferrer"'}>${label}</a>`;
  let card = '';
  if(front >= 0){
    const e = q[front], {sup, name, phone} = of(e);
    card = `<article class="queue-card front" data-queue="${front}">
      <h2 class="queue-name" dir="auto">${esc(name)}</h2>
      <ul class="queue-items">${sortedSupplierItems(e.items).map(i=>`<li><span dir="auto">${esc(i.name)}</span><b><bdi>${i.qty} ${esc(unitLabel(i.unit))}</bdi></b></li>`).join('')}</ul>
      ${phone ? '' : `<p class="queue-note">${esc(!sup ? t('noSupplier') : t('noPhoneOnFile'))} · ${esc(t('markSentHint'))}</p>`}
      ${phone ? link(e, front, 'btn queue-wa', `${ICON_WHATSAPP}<span>${esc(t('sqSend'))}</span>`) : `<button type="button" class="btn btn-primary queue-go" data-marksent="${front}">${ICON_CHECK}<span>${esc(t('markSent'))}</span></button>`}
      <button type="button" class="btn queue-pdf" data-pdf="${front}">${ICON_PDF}<span>${esc(t('sqPdf'))}</span></button>
    </article>`;
  }
  const rest = q.map((e, i)=>({e, i})), wait = rest.filter(x=>!x.e.sent && x.i !== front), sent = rest.filter(x=>x.e.sent);
  const pile = wait.map(({e, i}, n)=>`<button type="button" class="queue-card pile" style="--n:${Math.min(n + 1, 3)};z-index:${wait.length - n}" data-queue="${i}" aria-label="${esc(t('sqNext')(of(e).name))}"><span class="queue-name" dir="auto">${esc(of(e).name)}</span><small>${esc(t('itemCount')(e.items.length))}</small></button>`).join('');
  const done = sent.length ? `<ul class="queue-sent">${sent.map(({e, i})=>`<li class="queue-card sent" data-queue="${i}">${ICON_CHECK}<span class="queue-name" dir="auto">${esc(of(e).name)}</span>${of(e).phone ? link(e, i, 'queue-again', esc(t('sqAgain'))) : `<small>${esc(t('sent'))}</small>`}</li>`).join('')}</ul>` : '';
  return `<div class="queue-body">${front < 0 ? renderQueueSummary(saveState) : `<div class="queue-stack" style="--wait:${wait.length}">${card}${pile}</div>`}${done}</div>`;
}
function renderQueueSummary(saveState){
  return `<div class="queue-done" role="status"><span class="tick"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span><b>${esc(t('allSentTitle'))}</b><small>${esc(t(saveState === 'failed' ? 'orderRetrySaveHint' : saveState === 'saving' ? 'loading' : 'allSentSub'))}</small></span>${saveState === 'failed' ? `<button type="button" class="btn btn-primary" id="queueRetrySave">${esc(t('retry'))}</button>` : ''}</div>`;
}
/* The person is back from WhatsApp: at once when it never opened, otherwise when the app is on the screen again. */
function backFromWhatsApp({focus = false, wait = 650} = {}){
  const away = ()=>document.hidden || (focus && !document.hasFocus());
  return new Promise(done=>{
    let left = away(), here = 0;
    const check = setInterval(()=>{
      if(away()){ left = true; here = 0; return; }
      if((here += 50) >= (left ? 250 : wait)){ clearInterval(check); done(); }
    }, 50);
  });
}
/* The sent card lifts away and the next one comes forward. */
async function queueAdvance(idx){
  const old = document.querySelector(`.queue-card.front[data-queue="${idx}"]`), sent = (state.queue || []).filter(e=>e.sent).length;
  playSmall('one', sent - 1);
  if(old?.animate && canMove()) await old.animate([{opacity:1, transform:'none'}, {opacity:0, transform:'translateY(-26px) scale(.97)'}], {duration:200, easing:'ease-in', fill:'forwards'}).finished.catch(()=>{});
  if(state.view !== 'queue') return;
  render();
  queueForward();
}
function queueForward(){
  const card = document.querySelector('.queue-card.front');
  if(card?.animate && canMove()) card.animate([{opacity:.3, transform:'translateY(24px) scale(.97)'}, {opacity:1, transform:'none'}], {duration:420, easing:'cubic-bezier(.22,1,.36,1)'});
}
function markQueueSent(idx){
  const entry = state.queue && state.queue[idx];
  if(!entry) return;
  entry.sent = true;
  state.queue.at = Date.now();
  persistQueue();
  if(state.queue.every(e=>e.sent)){ render(); maybeFinishQueue(); } else queueAdvance(idx);
}
function attachQueueEvents(){
  const retry = document.getElementById('queueRetrySave');
  if(retry) retry.onclick = ()=>withBusy(retry, ()=>maybeFinishQueue());
  const back = document.getElementById('queueBackBtn');
  if(back) back.onclick = ()=>goView('order');
  // The order as a PDF, into the supplier's chat (exports.js sendOrderPdf).
  document.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=()=>withBusy(b, async()=>{
    const entry = state.queue?.[parseInt(b.dataset.pdf)]; const supplier = state.suppliers.find(s=>s.id===entry?.supplierId);
    if(!entry) return;
    const queue = state.queue;
    try{
      const how = await sendOrderPdf(entry, supplier);
      if(!how || entry.sent || !supplier?.phone) return;
      // Handed to WhatsApp: it counts as sent, like the message.
      entry.sent = true; queue.at = Date.now(); persistQueue();
      if(queue.every(e=>e.sent)){ if(state.view === 'queue') render(); maybeFinishQueue(true); }
      else backFromWhatsApp({focus:!waOpensApp()}).then(()=>{ if(state.queue === queue) queueAdvance(b.dataset.pdf); });
    }
    catch(e){ console.error('Order sheet failed', e); await showAlert(esc(t('exportFailed'))); }
  }));
  // The link opens WhatsApp by itself. The supplier is marked sent (and saved on this phone) right away, since
  // the iPhone may pause or close the app as WhatsApp opens; the screen is redrawn a moment later, because
  // removing the link while it is being followed would cancel opening WhatsApp.
  document.querySelectorAll('[data-send]').forEach(b=>b.onclick=()=>{
    const queue = state.queue, entry = queue && queue[parseInt(b.dataset.send)];
    if(!entry) return;
    const again = entry.sent;
    entry.sent = true;
    queue.at = Date.now();
    persistQueue();
    if(queue.every(e=>e.sent)) setTimeout(()=>{ if(state.view === 'queue') render(); maybeFinishQueue(true); }, 0);
    // The next supplier comes forward when the person is looking again.
    else if(!again) backFromWhatsApp().then(()=>{ if(state.queue === queue) queueAdvance(b.dataset.send); });
  });
  document.querySelectorAll('.queue-card.pile').forEach(b=>b.onclick=()=>{
    queueFront = state.queue?.[parseInt(b.dataset.queue)]?.supplierId ?? null;
    render(); queueForward();
  });
  // Suppliers without a WhatsApp number (or items with no supplier) are sent
  // some other way; without this the queue could never finish and the order
  // was never saved to History.
  document.querySelectorAll('[data-marksent]').forEach(b=>b.onclick=()=>markQueueSent(parseInt(b.dataset.marksent)));
}
let finishingQueue = null;
async function maybeFinishQueue(viaWhatsApp = false){
  if(finishingQueue || !state.queue || !state.queue.every(e=>e.sent)) return;
  const queue = state.queue, session = apiSession(), streakBefore = {count:0, lit:false, ...state.streak};
  finishingQueue = queue;
  try{
    const record = queue.record || {
      id: 'o'+outboxJobId(), date: new Date().toISOString(), by: state.account,
      entries: state.queue.map(e=>({
        supplierId: e.supplierId,
        supplierName: (state.suppliers.find(s=>s.id===e.supplierId)||{}).name || '',
        items: e.items.map(i=>({itemId:i.itemId, name:i.name, qty:i.qty, unit:i.unit}))
      }))
    };
    let sentMoment = null;
    // Saved at once; the chime and the page that says so wait until the person is back from WhatsApp.
    if(!queue.record) sentMoment = (viaWhatsApp ? backFromWhatsApp({focus:!waOpensApp()}) : Promise.resolve()).then(()=>{
      if(state.queue !== queue || !apiSessionMatches(session) || queue.saveState === 'failed') return false;
      try{ playOrdersSent(); haptic('success'); return orderSentMoment.show(record)?.then(()=>true) || false; }
      catch(_){ return false; /* Audio and artwork must never interrupt saving. */ }
    });
    queue.record = record;
    queue.saveState = 'saving';
    persistQueue();   // the same order id after a restart, so it is never saved twice
    if(state.view === 'queue') render();
    const result = await sendOrQueue('orders', 'POST', record);
    if(!apiSessionMatches(session) || state.queue !== queue) return;
    if(result === 'failed'){
      orderSentMoment.close();   // the page under it offers Retry
      queue.saveState = 'failed';
      persistQueue();
      if(state.view === 'queue') render();
      toast(t('saveFailed'), 'error');
      return;
    }
    queue.saveState = 'saved';
    lset('sendQueue:'+state.account, null);   // saved (or waiting in the outbox): nothing left to resume
    // An order the server will never take (its month has ended) is kept on this phone for export, not shown
    // in History as if it were saved.
    if(result !== 'export' && !state.history.some(h=>h.id===record.id)) state.history.push(record);
    // The Catalog check-up knows these items were just ordered (nothing here may stop the save finishing).
    try{ record.entries.forEach(e=>e.items.forEach(it=>{ const item = state.items?.find(i=>i.id === it.itemId); if(item) item.lastOrderedAt = record.date; })); }catch(_){}
    ricoSuggestion.at = 0;
    // Preserve any quantities edited while the save was waiting on the network.
    queue.forEach(entry=>entry.items.forEach(item=>{ if(state.cart[item.itemId] === item.qty) delete state.cart[item.itemId]; }));
    persistCartDraft();
    if(state.view === 'queue') render();
    // Let the "All orders sent" card land before returning to the Order screen.
    if(!(sentMoment && await sentMoment)) await new Promise(r=>setTimeout(r, reducedMotion() ? 0 : 1300));
    if(!apiSessionMatches(session) || state.queue !== queue) return;
    state.queue = null;
    if(state.view === 'queue') goView('order');
    if(result === 'saved'){
      // Rozh can undo for 15 minutes (also from History); the streak may light up.
      const saved = ()=>{ if(apiSessionMatches(session)) toast(t('orderSavedToHistory'), 'ok', isRozha() ? {undo:()=>undoOrder(record.id)} : {}); };
      const streak = refreshStreak({celebrate:true, before:streakBefore}).catch(error=>console.error('After-order extras failed', error));   // the order is already saved
      // The streak may open for the day's first order; Undo is offered once it has closed.
      if(canMove()) streak.then(()=>streakPage.closed()).then(saved); else saved();
    } else toast(result === 'queued' ? t('orderSavedOffline') : result === 'export' ? t('orderExportToast')(1) : t('saveFailed'), 'warn');
  }catch(error){
    // Never leave the order stuck on "saving": offer Retry instead.
    console.error('Saving the order failed', error);
    if(state.queue === queue && queue.saveState !== 'saved'){
      queue.saveState = 'failed';
      persistQueue();
      if(state.view === 'queue') render();
    }
  }finally{
    if(finishingQueue === queue) finishingQueue = null;
  }
}

/* ============ History ============ */
function dayLabel(date){
  const d = new Date(date), today = new Date();
  const yesterday = new Date(today.getTime()-86400000);
  if(erbilDate(d)===erbilDate(today)) return t('today');
  if(erbilDate(d)===erbilDate(yesterday)) return t('yesterday');
  return formatIraqDateTime(d,{weekday:'long',day:'numeric',month:'long'});
}
/* One sent order, read like a receipt: the time, who sent it and how much went out on top; each
   supplier with its items one per line (the name, then the amount); Send Again, Undo and Delete at
   the bottom. */
/* One order (Rozh, 2026-12-22): a short row with the time, the suppliers and how many items. Opening it shows
   every item; on a computer that opens beside the list (histShow). */
const HIST_WIDE = matchMedia('(min-width:1100px)');
function orderHistoryCard(rec, open){
  const time = formatIraqDateTime(rec.date,{hour:'numeric',minute:'2-digit'});
  const lineCount = rec.entries.reduce((n,e)=>n + e.items.length, 0);
  // Prefer the live name; fall back to the name saved with the order (a deleted supplier).
  const names = rec.entries.map(e=>state.suppliers.find(s=>s.id===e.supplierId)?.name || e.supplierName || t('noSupplier'));
  const sections = rec.entries.map((e, n)=>{
    const lines = e.items.map(i=>`<li><span dir="auto">${esc(i.name)}</span><b dir="auto">${i.qty} ${esc(unitLabel(i.unit))}</b></li>`).join('');
    return `<section class="hist-entry"><div class="hist-supplier"><span dir="auto">${esc(names[n])}</span><small>${esc(t('itemCount')(e.items.length))}</small></div><ul class="hist-lines">${lines}</ul></section>`;
  }).join('');
  return `<article class="hist-card hist-order${open ? ' open' : ''}" data-order-id="${esc(rec.id)}" data-search-row data-search-text="${esc([rec.date,...rec.entries.flatMap(e=>[state.suppliers.find(s=>s.id===e.supplierId)?.name||e.supplierName||'',...e.items.flatMap(l=>[l.name,...(state.items.find(i=>i.id===l.itemId)?.aliases||[])])])].join(' '))}">
    <button type="button" class="hist-top" data-hist-open aria-expanded="${!!open}"><span class="hist-date"><b>${esc(time)}</b></span>
      <span class="hist-main"><b dir="auto">${esc(names.join(state.lang === 'en' ? ', ' : '\u060c '))}</b><small>${esc(t('itemCount')(lineCount))}</small></span>${HX_CHEV}</button>
    <div class="hist-body"><div class="hist-in"><header class="hist-full"><h2>${esc(dayLabel(rec.date))}, <bdi>${esc(time)}</bdi></h2><p>${esc(t('itemCount')(lineCount))} \u00b7 ${esc(t('supplierCount')(rec.entries.length))}</p></header>
    ${sections}
    <div class="hist-actions">
      ${orderShareButton(rec)}
      <button type="button" class="btn btn-ghost hist-again" data-reorderhist="${esc(rec.id)}">${ICON_REPEAT}<span>${esc(t('orderAgain'))}</span></button>
      ${canUndoOrder(rec) ? `<button type="button" class="btn btn-ghost hist-undo" data-undohist="${esc(rec.id)}">${esc(t('undo'))}</button>` : ''}
      ${isRozha() ? `<button type="button" class="icon-btn danger" data-delhist="${esc(rec.id)}" aria-label="${esc(t('delete'))}" title="${esc(t('delete'))}">${ICON_DELETE}</button>` : ''}
    </div></div></div>
  </article>`;
}
/* Send a past order on WhatsApp, 2026-12-11 (Rozh: "just like recipes"): one tap opens WhatsApp with the
   order as text, ready to pick who gets it. The day and time (12-hour, Baghdad), then each supplier with
   its items and amounts. It only shares: nothing is marked as sent and the order does not change. */
function orderShareText(rec){
  const when = formatIraqDateTime(rec.date,{weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
  const parts = rec.entries.map(e=>{
    const live = state.suppliers.find(s=>s.id===e.supplierId);
    return [`*${(live ? live.name : (e.supplierName || t('noSupplier'))).trim()}*`, ...e.items.map(i=>`• ${i.name} - ${i.qty} ${unitLabel(i.unit)}`)].join('\n');
  });
  return [`*${t('orderShareTitle')}*`, when, ...parts.flatMap(p=>['', p])].join('\n');
}
function orderShareButton(rec){
  const opens = waOpensApp(), href = (opens ? 'whatsapp://send?text=' : 'https://wa.me/?text=') + encodeURIComponent(orderShareText(rec));
  return `<a class="btn hist-wa" href="${esc(href)}"${opens ? '' : ' target="_blank" rel="noopener noreferrer"'} aria-label="${esc(t('orderShareLabel'))}" title="${esc(t('orderShareLabel'))}">${ICON_WHATSAPP}<span>${esc(t('orderShare'))}</span></a>`;
}
/* Every order still kept (at least 60 days), newest first. */
function renderHistory(){
  // Orders, receipts and transfers are separate groups of the same tab, never mixed.
  // By day: each day's receipts and transfers together, with the day's totals.
  const rico = state.views.includes('receipts') || state.views.includes('transfers');
  const groups = ['orders', ...(rico ? ['days'] : []), ...(state.views.includes('receipts') ? ['receipts'] : []), ...(state.views.includes('transfers') ? ['transfers'] : [])];
  const mode = groups.includes(state.histMode) ? state.histMode : 'orders';
  const label = {orders:t('histOrders'), days:t('histDays'), receipts:t('rrTitle'), transfers:t('tfTitle')};
  const switcher = groups.length > 1 ? `<div class="pill-seg hist-switch" role="radiogroup" aria-label="${esc(t('history'))}">
    ${groups.map(g=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${mode === g}" data-histmode="${g}">${esc(label[g])}</button>`).join('')}</div>` : '';
  return switcher + (mode === 'days' ? renderDaysHistory() : mode === 'receipts' ? renderReceiptHistory() : mode === 'transfers' ? renderTransferHistory() : renderOrderHistory());
}
const monthShort = key=>formatIraqDateTime(new Date(key + '-15T09:00:00Z').toISOString(), {month:'long'});
function renderOrderHistory(){
  const list = [...state.history].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  // The two reports as cards with their figures; everything about a month is one tap away.
  const m = monthReportSummary(), past = state.months || [], before = past[0];
  const card = (id, title, n, foot, mini)=>`<button type="button" class="hist-tile" id="${id}" aria-haspopup="dialog"><span>${esc(title)}</span><b>${n}</b><small dir="auto">${esc(foot)}</small>${mini}</button>`;
  const tools = wipeBanner() + `<div class="hist-tools">
    ${card('reportOpen', t('reportOpen'), esc(reportCount(m.orders)), monthShort(m.month), rxMini(m.daily.slice(Math.max(0, m.elapsed - 10), m.elapsed), Math.min(9, m.elapsed - 1)))}
    ${card('monthsBtn', t('monthsTitle'), before ? esc(reportCount(before.orders || 0)) : '0', before ? monthShort(before.month) : t('rxNoneYet'), past.length ? rxMini(past.slice(0, 6).reverse().map(x=>x.orders || 0)) : '')}
    ${state.account === 'rozha' ? `<button type="button" class="hist-tile slim" id="ricoOrdersBtn">${ICON_ORB}<span>${esc(t('ricoOrdersTitle'))}</span>${HX_CHEV}</button>` : ''}
  </div>`;
  if(!list.length) return tools + emptyState(t('noHistory'), 'order');
  // The newest order is open at first; closing it leaves all of them closed.
  const open = state.histOpen === null ? null : list.some(r=>r.id === state.histOpen) ? state.histOpen : list[0].id;
  let lastDay = '';
  const cards = list.map(rec=>{
    const day = dayLabel(rec.date), heading = day !== lastDay ? `<div class="hist-day">${esc(day)}</div>` : '';
    lastDay = day;
    return heading + orderHistoryCard(rec, rec.id === open);
  }).join('');
  return tools + `<div class="hist-split"><div class="hist-list">${renderCatalogSearch()}${cards}</div><aside class="hist-pane" aria-live="polite"></aside></div>`;
}
/* Opens an order in its row, or on a computer in the panel beside the list. */
function histShow(card, quiet = false){
  const pane = document.querySelector('.hist-pane'), wide = HIST_WIDE.matches && pane, was = document.querySelector('.hist-order.open');
  if(wide){
    const back = pane.querySelector('.hist-body'); if(back) (pane.from?.isConnected ? pane.from.append(back) : back.remove());
    if(was && was !== card) was.classList.remove('open');
    card.classList.add('open'); pane.from = card; pane.append(card.querySelector('.hist-body')); pane.scrollTop = 0;
    if(!quiet && !reducedMotion()) pane.firstElementChild.animate?.([{opacity:0, transform:'translateY(8px)'}, {opacity:1, transform:'none'}], {duration:220, easing:'cubic-bezier(.32,.72,0,1)'});
  }else{
    if(was && was !== card){ was.classList.remove('open'); was.querySelector('.hist-top').setAttribute('aria-expanded', 'false'); }
    if(!quiet) card.classList.toggle('open');
  }
  const on = card.classList.contains('open');
  document.querySelectorAll('.hist-order .hist-top').forEach(b=>b.setAttribute('aria-expanded', String(b.parentElement === card && on)));
  state.histOpen = on ? card.dataset.orderId : null;
}
HIST_WIDE.addEventListener?.('change', ()=>{ if(state.view === 'history') render(); });
function attachHistoryEvents(){
  document.querySelectorAll('[data-histmode]').forEach(b=>b.onclick = ()=>{ state.histMode = b.dataset.histmode; render(); scrollBox().scrollTo({top:0}); });
  if(state.histMode === 'days' && (state.views.includes('receipts') || state.views.includes('transfers'))) return attachDaysHistory();
  if(state.views.includes('receipts') && state.histMode === 'receipts') return attachReceiptHistory();
  if(state.views.includes('transfers') && state.histMode === 'transfers') return attachTransferHistory();
  document.getElementById('reportOpen')?.addEventListener('click', e=>openReportSheet(e.currentTarget));
  document.getElementById('monthsBtn')?.addEventListener('click', ()=>openMonthsSheet('list'));
  document.querySelectorAll('[data-hist-open]').forEach(b=>b.onclick = ()=>histShow(b.closest('.hist-order')));
  document.getElementById('ricoOrdersBtn')?.addEventListener('click', e=>withBusy(e.currentTarget, openRicoOrdersSheet));
  document.querySelectorAll('[data-undohist]').forEach(b=>b.onclick=()=>withBusy(b, ()=>undoOrder(b.dataset.undohist)));
  document.querySelectorAll('[data-reorderhist]').forEach(b=>b.onclick=()=>{
    const rec = state.history.find(r=>r.id===b.dataset.reorderhist);
    if(!rec) return;
    const cart = {};
    rec.entries.forEach(e=>e.items.forEach(it=>{
      // Skip items that were since deleted from the catalog -- they no
      // longer have anywhere to show up on the order screen.
      if(state.items.some(i=>i.id===it.itemId && i.available!==false)){ cart[it.itemId] = it.qty; setLineUnit(it.itemId, it.unit, cart); }
    }));
    // Replaces the order being made; Undo brings it back.
    const before = {...state.cart};
    state.cart = cart;
    persistCartDraft();
    goView('order');
    toast(t('reorderReady')(cartCount()), 'ok', {undo:()=>{ state.cart = before; persistCartDraft(); if(state.view === 'order') refreshOrderView(); }});
  });
  // Only Rozh can delete an order, and only with her PIN (the server checks it); Yunis asks her.
  document.querySelectorAll('[data-delhist]').forEach(b=>b.onclick=()=>{
    const id = b.dataset.delhist;
    showFormModal({
      title: esc(t('deleteOrderTitle')),
      bodyHtml: `<div class="modal-msg">${esc(t('deleteOrderNote'))}</div><div class="field"><label for="delPin">${esc(t('yourPin'))}</label><input id="delPin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></div>`,
      okLabel: t('delete'), okClass: 'btn-danger', anchor: b,
      onSubmit: async ()=>{
        const pin = document.getElementById('delPin').value.trim();
        if(!/^\d{6}$/.test(pin)) return {error:t('pinsInvalidLength')};
        const r = await api(`orders/${encodeURIComponent(id)}`, {method:'DELETE', body:{pin}});
        if(!r.ok){
          const code = r.data && r.data.error;
          return {error: code === 'wrong_pin' ? t('wrongPin') : r.status === 429 ? t('tooManyAttempts') : t('saveFailed')};
        }
        state.history = state.history.filter(h=>h.id!==id);
        // Deleting the day's only order takes that day off the kitchen streak.
        if(r.data && r.data.streak) streakArrived(r.data.streak, null);
        render();
        return {};
      }
    });
  });
  // Last, so the buttons above are wired wherever the open order ends up.
  if(HIST_WIDE.matches){ const card = document.querySelector('.hist-order.open') || document.querySelector('.hist-order'); if(card) histShow(card, true); }
}

/* ============ Record (activity log) ============ */
/* Every add / edit / delete of a supplier, item or unit is recorded with the
   date, time and which device did it. The server writes the real entry
   itself, in the same request as the change (so it can't be skipped or
   faked). This only shows it on this phone right away; opening the Record
   screen reloads the server's copy, which replaces it. */
const ACTIVITY_MAX = 500;
const RECORD_PAGE_SIZE = 30;
let activityRefreshId = 0;
function logActivity(entry){
  const rec = {
    id: 'a'+Date.now()+Math.random().toString(36).slice(2,6),
    ts: new Date().toISOString(),
    by: state.name,
    actor: state.account,
    ...entry
  };
  state.activity = [rec, ...state.activity].slice(0, ACTIVITY_MAX);
  return Promise.resolve(true);
}
/* Pulls the newest shared Record (so entries made on other phones show up). */
async function refreshActivity(){
  const requestId = ++activityRefreshId;
  const r = await api('activity');
  if(requestId === activityRefreshId && r.ok && Array.isArray(r.data)){
    state.activity = r.data;
    if(state.view === 'record') render();
  }
}
/* [[key, oldValue, newValue], ...] -> only the ones that actually changed. */
function diffFields(list){
  return list
    .filter(([, from, to]) => String(from||'') !== String(to||''))
    .map(([k, from, to]) => ({k, from: from||'', to: to||''}));
}
function unitEn(unitId){
  const u = state.units.find(x=>x.id===unitId);
  return u ? u.en : '';
}
function recordFieldLabel(k){
  return ({recipeGroup:t('recipe_category'), lowAlert:t('lowAlertLabel'), orderLevel:t('levels'), stockCount:t('lvCountRec'), name:t('name'), phone:t('phone'), unit:t('unit'), supplier:t('supplier'), nameKu:t('kurdishLabel'), nameAr:t('arabicLabel'), reminder:t('reminderShort'), note:t('recordNote'), aliases:t('searchAliases'), available:t('availableToOrder'), buys:t('recordBuys'), kind:t('itemKindLabel'), stock:t('stockLinkLabel'), cutoff:t('cutoffShort')})[k] || k;
}
function recordValue(k, v){
  if(k==='aliases'){try{const aliases=JSON.parse(v);if(Array.isArray(aliases))return aliases.join(', ')||t('noValue');}catch(_){} }
  if(k==='available')return t(v==='false'?'unavailable':'availableToOrder');
  if(k==='buys')return t('buys_'+(['expenses','both'].includes(v)?v:'food'));
  if(k==='kind')return t(v==='expense'?'kindExpense':'kindFood');
  if(k === 'reminder') return reminderText(reminderFromCode(v));
  if(k === 'supplier' && !v) return t('noSupplier');
  if(!v) return t('noValue');
  if(k === 'unit'){
    const u = state.units.find(x=>x.en === v);
    return u ? unitName(u) : v;
  }
  return v;
}
function renderRecord(){
  const filters = [
    {id:'all', label:t('filterAll')},
    {id:'supplier', label:t('suppliers')},
    {id:'item', label:t('items')},
    {id:'unit', label:t('units')},
    ...(state.views.includes('recipes') ? [{id:'recipes', label:t('recipesTitle')}] : []),
    ...(state.views.includes('receipts') || state.views.includes('transfers') ? [{id:'rico', label:t('ricoName')}] : [])
  ];
  const filterHtml = `<div class="record-filters rec-chips" role="group">${filters.map(f=>`
    <button class="tab-pill ${state.recordFilter===f.id?'active':''}" aria-pressed="${state.recordFilter===f.id}" data-recfilter="${f.id}">${f.label}</button>`).join('')}</div>`;
  // Header, 2026-12-08 (Rozh): filters as chips, the count small, Refresh a round button, nothing doubled.
  const refreshBtn = `<button type="button" class="icon-btn list-tool-btn" id="recRefreshBtn" aria-label="${esc(t('refresh'))}" title="${esc(t('refresh'))}">${ICON_REFRESH}</button>`;
  if(state.recordFilter === 'rico') return `${filterHtml}<div class="list-head"><span class="list-caption" id="recordCount">${esc(t('rrRicoActivity'))}</span>${refreshBtn}</div><div id="recordResults">${renderRicoActivity()}</div>`;
  const rows = state.activity
    .filter(a => (state.recordFilter==='all' || a.type===state.recordFilter || (state.recordFilter==='recipes' && (a.type==='recipe' || a.type==='ingredient'))) && catalogMatches(recordSearchFields(a)))
    .sort((a,b)=> new Date(b.ts) - new Date(a.ts));
  const cards = rows.slice(0, state.recordLimit).map(a=>{
    const typeLabel = ({supplier:t('typeSupplier'), item:t('typeItem'), unit:t('typeUnit'), recipe:t('recipe_typeRecipe'), ingredient:t('recipe_typeIngredient'), recipeCategory:t('recipe_typeCategory')})[a.type] || a.type;
    const actLabel = ({add:t('actionAdded'), edit:t('actionEdited'), delete:t('actionDeleted')})[a.action] || a.action;
    const dt = formatIraqDateTime(a.ts,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    // Older entries (before the two accounts) may only have a device name, or nothing.
    const actor = accountLabel(a.actor) ? a.actor : null;
    const lines = (a.fields||[]).map(f=>{
      const label = esc(recordFieldLabel(f.k));
      if(a.action === 'edit'){
        return `<div class="rec-line"><span class="rec-k">${label}</span> <span class="rec-old">${esc(recordValue(f.k, f.from))}</span> ${isRtl() ? '\u2190' : '\u2192'} <span class="rec-new">${esc(recordValue(f.k, f.to))}</span></div>`;
      }
      const v = a.action === 'delete' ? f.from : f.to;
      return `<div class="rec-line"><span class="rec-k">${label}</span> ${esc(recordValue(f.k, v))}</div>`;
    }).join('');
    const extra = a.unassigned ? `<div class="rec-line">${t('itemsUnassigned')(a.unassigned)}</div>` : '';
    return `<div class="rec-card" data-search-row data-search-text="${esc(recordSearchFields(a))}">
      <div class="rec-top"><span class="rec-badge rec-${esc(a.action)}">${actLabel}</span><span class="rec-type">${typeLabel}</span></div>
      <div class="rec-name">${esc(a.name)}</div>
      ${lines}${extra}
      <div class="rec-meta action-meta">${actionMeta([dt, actor ? '' : a.by || t('unnamedDevice')], actor)}</div>
    </div>`;
  }).join('');
  return `${wipeBanner()}${filterHtml}<div class="list-toolbar">${renderCatalogSearch()}${refreshBtn}</div>
    <div class="list-head"><span class="list-caption" id="recordCount">${esc(t('recordChangesN')(rows.length))}</span></div>
    <div id="recordResults">${cards || emptyState(t(state.catalogQuery?.trim()?'catalogNoResults':'recordEmpty'))}
    ${rows.length > state.recordLimit ? `<button class="btn btn-ghost" id="recMoreBtn">${esc(t('loadMoreRecord'))}</button>` : ''}</div>`;
}
function refreshRecordResults(){
  const wrapper=document.createElement('div');wrapper.innerHTML=renderRecord();
  document.getElementById('recordResults').innerHTML=wrapper.querySelector('#recordResults').innerHTML;
  document.getElementById('recordCount').textContent=wrapper.querySelector('#recordCount').textContent;
  attachCatalogSearch();attachRecordEvents();
}
function attachRecordEvents(){
  const search=document.getElementById('catalogSearch');if(search)search.oninput=()=>{state.catalogQuery=search.value;state.recordLimit=RECORD_PAGE_SIZE;refreshRecordResults();};
  document.querySelectorAll('[data-recfilter]').forEach(b=>b.onclick=()=>{
    state.recordFilter = b.dataset.recfilter; state.recordLimit = RECORD_PAGE_SIZE; render();
  });
  const more = document.getElementById('recMoreBtn');
  if(more) more.onclick = ()=>{ state.recordLimit += RECORD_PAGE_SIZE; render(); };
  const r = document.getElementById('recRefreshBtn');
  if(r) r.onclick = ()=> spinRefresh(r, state.recordFilter === 'rico' ? rrLoadActivity : refreshActivity);
  document.querySelectorAll('[data-rr-open-from-record]').forEach(b=>b.onclick = ()=>{ goView('receipts'); rrOpen(b.dataset.rrOpenFromRecord); });
  document.querySelectorAll('[data-tf-open-from-record]').forEach(b=>b.onclick = ()=>{ goView('transfers'); tfOpen(b.dataset.tfOpenFromRecord); });
}

/* ============ Shared popup pieces ============ */
/* The banner at the top of an edit popup: says what's being edited and
   shows how it looks right now, so it's always clear what you're changing. */
function editingBanner(name, meta){
  return `<div class="modal-banner-label">${t('editingLabel')}</div>
    <div class="modal-banner-name">${esc(name)}</div>
    ${meta ? `<div class="modal-banner-meta">${esc(meta)}</div>` : ''}`;
}

/* ============ Supplier reminders ============ */
/* Each supplier can have its own order reminder:
   supplier.reminder = {enabled, time:'HH:MM' (Erbil time), days:[0..6] (0 = Sunday), updatedAt}
   The server (send-push, checked every minute) sends the notification. */
const DAY_ORDER = [6,0,1,2,3,4,5];   /* Saturday first, like the local week; values match JS getDay() */
const DEFAULT_REMINDER_TIME = '09:00';
function reminderDays(r){
  return (r && Array.isArray(r.days) && r.days.length) ? r.days.map(Number) : [0,1,2,3,4,5,6];
}
/* Short code used in the Record: 'off' or 'HH:MM|6,0,1' */
function reminderCode(r){
  if(!r || !r.enabled) return 'off';
  const days = reminderDays(r);
  return r.time + '|' + DAY_ORDER.filter(d=>days.includes(d)).join(',');
}
function reminderFromCode(code){
  if(!code || code === 'off') return null;
  const parts = String(code).split('|');
  return {enabled:true, time:parts[0], days:(parts[1]||'').split(',').filter(Boolean).map(Number)};
}
function reminderText(r){
  if(!r || !r.enabled) return t('reminderOff');
  const days = reminderDays(r);
  const dayText = days.length === 7 ? t('everyDay') : DAY_ORDER.filter(d=>days.includes(d)).map(d=>t('daysShort')[d]).join(', ');
  return formatStoredIraqTime(r.time) + ' \u00b7 ' + dayText;
}
function reminderFieldsHtml(r){
  const on = !!(r && r.enabled);
  const time = (r && r.time) || DEFAULT_REMINDER_TIME;
  const days = reminderDays(r);
  return `
    <hr class="notif-divider">
    <label class="check-row"><input type="checkbox" id="mfRemOn" ${on?'checked':''}> ${ICON_BELL} ${t('supplierReminderLabel')}</label>
    <div id="mfRemBox" ${on?'':'hidden'}>
      <div class="field"><label for="mfRemTime">${t('reminderTimeLabel')}</label>${timePickerHtml('mfRemTime', time, t('reminderTimeLabel'))}</div>
      <div class="field"><label>${t('reminderDaysLabel')}</label>
        <div class="day-chips">${DAY_ORDER.map(d=>`<button type="button" class="day-chip ${days.includes(d)?'on':''}" data-day="${d}">${t('daysShort')[d]}</button>`).join('')}</div>
      </div>
      <div class="notif-sub">${t('supplierReminderHint')}</div>
    </div>`;
}
function attachReminderFields(box){
  const on = box.querySelector('#mfRemOn'), rb = box.querySelector('#mfRemBox');
  const clock = rb.querySelector('#mfRemTime');
  on.onchange = ()=>{ rb.hidden = !on.checked; clock.disabled = !on.checked; };
  clock.disabled = !on.checked;
  box.querySelectorAll('.day-chip').forEach(b=>b.onclick = ()=> b.classList.toggle('on'));
}
function readReminderFields(){
  const box = document.querySelector('#modalRoot .modal-box');
  return {
    on: box.querySelector('#mfRemOn').checked,
    time: timePickerValue(box.querySelector('#mfRemTime')),
    days: Array.from(box.querySelectorAll('.day-chip.on')).map(b=>Number(b.dataset.day))
  };
}
function resetReminderFields(){
  const box = document.querySelector('#modalRoot .modal-box');
  if(!box) return;
  box.querySelector('#mfRemOn').checked = false;
  box.querySelector('#mfRemBox').hidden = true;
  setTimePicker(box.querySelector('#mfRemTime'), DEFAULT_REMINDER_TIME);
  box.querySelector('#mfRemTime').disabled = true;
  box.querySelectorAll('.day-chip').forEach(b=>b.classList.add('on'));
}

/* ============ Shown at once, saved behind ============
   The server is a trip abroad and back for every request, so what a person does shows on the tap and is
   sent behind it (Rozh, 2026-12-22). change() makes the change on this device and can run again: a list
   that was asked for before the server had the change has it laid over it (instantOverlay). back() undoes
   it when the server says no, with a message and Try again. Jobs with the same scope go one after another. */
const instantJobs = new Set();
const instantChain = new Map();
const instantBusy = scope=>[...instantJobs].some(j=>j.scope === scope && !j.doneAt);
const instantSettled = scope=>instantChain.get(scope) || Promise.resolve();
function instantOverlay(scope, askedAt){
  for(const j of instantJobs) if(j.scope === scope && j.account === state.account && (!j.doneAt || j.doneAt >= askedAt)) j.change();
}
function instantly(scope, {change, send, back, done, message, draw = render}){
  const job = {scope, change, account:state.account, token:apiSession()?.token, doneAt:0};
  instantJobs.add(job); change(); draw();
  const run = (instantChain.get(scope) || Promise.resolve()).then(async()=>{
    const mine = ()=>state.account === job.account && apiSession()?.token === job.token;
    if(!mine()){ instantJobs.delete(job); return {ok:false, stale:true}; }
    let r;
    try{ r = await send(); }catch(e){ console.error('Saving failed', e); r = {ok:false, status:0, data:null}; }
    if(!mine() || r.stale){ instantJobs.delete(job); return {...r, ok:false, stale:true}; }
    if(r.ok){
      job.doneAt = Date.now(); setTimeout(()=>instantJobs.delete(job), 60000);
      done?.(r);
      return r;
    }
    instantJobs.delete(job); back(r); draw();
    const text = message?.(r);
    if(text !== null) toast(text || t('saveFailed'), 'error', text ? {ms:8000} : {ms:8000, undoLabel:t('retry'), undo:()=>instantly(scope, {change, send, back, done, message, draw})});
    return r;
  });
  const held = run.catch(()=>{});
  instantChain.set(scope, held);
  held.then(()=>{ if(instantChain.get(scope) === held) instantChain.delete(scope); });
  return run;
}
/* Takes one row out of a list and can put it back in its place. list() finds the list again each time. */
function instantRemove(list, id){
  const at = (list() || []).findIndex(x=>x.id === id), row = at < 0 ? null : list()[at];
  return {out:()=>{ const l = list(), i = l ? l.findIndex(x=>x.id === id) : -1; if(i >= 0) l.splice(i, 1); },
    back:()=>{ const l = list(); if(row && l && !l.some(x=>x.id === id)) l.splice(Math.min(at, l.length), 0, row); }};
}
/* An edit (only what changed), or a new row, of a supplier, item or unit. */
function instantEdit(table, id, changes, {log, whole} = {}){
  const find = ()=>state[table].find(x=>x.id === id), row = find(), before = {};
  for(const k of Object.keys(changes)) before[k] = row?.[k];
  return instantly('catalog', {
    change:()=>{ const x = find(); if(x) Object.assign(x, changes); },
    send:()=>api(`${table}/${encodeURIComponent(id)}`, {method:'PUT', instant:true, body:whole ? {id, ...changes} : {...changes, only:Object.keys(changes)}}),
    back:r=>{ const x = find(); if(x) Object.assign(x, before); if(r.data?.error === 'gone') refreshData(true); },
    message:r=>r.data?.error === 'gone' ? t('deletedElsewhere') : '',
    done:()=>{ if(log) logActivity(log); }});
}
function instantAdd(table, row, log){
  return instantly('catalog', {
    change:()=>{ if(!state[table].some(x=>x.id === row.id)) state[table].push(row); },
    send:()=>api(`${table}/${encodeURIComponent(row.id)}`, {method:'PUT', instant:true, body:row}),
    back:()=>{ state[table] = state[table].filter(x=>x.id !== row.id); },
    done:()=>logActivity(log)});
}

/* ============ Saving one record ============ */
async function saveRecord(table, rec){
  return (await api(`${table}/${encodeURIComponent(rec.id)}`, {method:'PUT', body:rec})).ok;
}
/* An edit sends only what the person changed (instantEdit, above): the server leaves every other field as
   it is, so a form that was open while another phone saved a newer note, number or reminder never puts
   the old one back. */

/* ============ Suppliers ============ */
/* Items, Suppliers and Units have the same head (Rozh, 2026-12-22): search with one green Add beside it,
   then a quiet line with the count at the start and the small tools at the end. */
const manageHead = (addId, addLabel)=>`<div class="list-toolbar">${renderCatalogSearch()}${canDo('catalog') ? `<button class="btn btn-primary add-btn list-add" id="${addId}" aria-label="${esc(addLabel)}" title="${esc(addLabel)}">${ICON_PLUS}<span>${esc(addLabel)}</span></button>` : ''}</div>`;
const manageTool = (attr, icon, label)=>`<button type="button" class="btn btn-ghost manage-link-btn" ${attr} aria-label="${esc(label)}" title="${esc(label)}">${icon}<span>${esc(label)}</span></button>`;
const manageRecordTool = what=>canOpen('record') ? manageTool(`data-gorecord="${what}"`, NAV_ICONS.record, t('record')) : '';
const manageLine = (start, tools)=>`<div class="manage-sub">${start}<span class="manage-sub-tools">${tools}</span></div>${canDo('catalog') ? '' : `<p class="readonly-note">${esc(t('catalogReadOnly'))}</p>`}`;
function renderSuppliers(){
  return `${manageHead('supAddBtn', t('addSupplier'))}
    ${manageLine(`<h2 class="manage-count">${esc(t('supplierCount')(state.suppliers.length))}</h2>`, (canDo('exports') ? manageTool('data-export="suppliers"', ICON_SHEET, t('exportBtn')) : '') + manageRecordTool('supplier'))}
    <div id="suppliersTable">${renderDataTable('suppliers')}</div>`;
}
function openSupplierModal(id){
  if(offlineBlocked()) return;   // the catalog is shared: its edits need the server
  const existing = id ? state.suppliers.find(s=>s.id===id) : null;
  if(id && !existing) return;
  const opened = existing ? structuredClone(existing) : null;   // what the form shows; changes are measured from it
  showFormModal({
    title: existing ? t('editSupplier') : t('addSupplier'),
    banner: existing ? editingBanner(existing.name, existing.phone) : '',
    bodyHtml: `
      <div class="field"><label>${t('name')}</label><input id="mfName" data-clear="1" autocomplete="off" value="${esc(existing?.name||'')}"></div>
      <div class="field"><label>${t('phone')}</label><input id="mfPhone" data-clear="1" inputmode="tel" placeholder="07xxxxxxxxx" value="${esc(existing?.phone||'')}"></div>
      ${buysFieldHtml(existing ? supplierBuys(existing) : (state.view === 'order' && orderKind() === 'expense' ? 'expenses' : 'food'))}
      ${reminderFieldsHtml(existing?.reminder)}`,
    okLabel: t('save'),
    againLabel: existing ? null : t('saveAndAddAnother'),
    onOpen: (box)=>{ attachReminderFields(box); attachBuysField(box, existing); },
    onSubmit: async (again)=>{
      const name = document.getElementById('mfName').value.trim();
      const phone = document.getElementById('mfPhone').value.trim();
      if(!name) return {error: t('nameRequired')};
      const rem = readReminderFields();
      if(rem.on){
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(rem.time)) return {error: t('reminderTimeInvalid')};
        if(!rem.days.length) return {error: t('reminderDaysRequired')};
      }
      const remDays = DAY_ORDER.filter(d=>rem.days.includes(d));
      const newRem = rem.on ? {enabled:true, time:rem.time, days:remDays} : null;
      const newCode = reminderCode(newRem);
      const now = new Date().toISOString();
      const buys = readBuysField() || (existing ? supplierBuys(existing) : 'food');
      if(existing){
        const s = state.suppliers.find(x=>x.id===existing.id);
        if(!s) return {};
        const o = opened, oldCode = reminderCode(o.reminder);
        const fields = diffFields([['name', o.name, name], ['phone', o.phone, phone], ['reminder', oldCode, newCode], ['buys', supplierBuys(o), buys]]);
        if(!fields.length) return {};   // nothing changed -- nothing to save or record
        const changes = {};
        if(name !== o.name) changes.name = name;
        if(phone !== (o.phone || '')) changes.phone = phone;
        if(buys !== supplierBuys(o)) changes.buys = buys;
        // updatedAt tells the server when the reminder was last changed, so a time that
        // has already passed today starts tomorrow instead of firing the moment you save.
        if(oldCode !== newCode) changes.reminder = rem.on ? {...newRem, updatedAt: now} : {...(o.reminder||{}), enabled:false, updatedAt: now};
        instantEdit('suppliers', s.id, changes, {log:{action:'edit', type:'supplier', name, fields}});
      } else {
        const next = {id:'s'+outboxJobId(), name, phone, reminder: rem.on ? {...newRem, updatedAt: now} : null, buys};
        instantAdd('suppliers', next, {action:'add', type:'supplier', name,
          fields:[{k:'name', to:name}].concat(phone ? [{k:'phone', to:phone}] : [])
                 .concat(rem.on ? [{k:'reminder', to:newCode}] : []).concat(buys !== 'food' ? [{k:'buys', to:buys}] : [])});
      }
      render();
      if(again){ resetReminderFields(); return {keepOpen:true, message:t('savedMsg')(name)}; }
      toast(t('savedMsg')(name));
      return {};
    }
  });
}
/* What we buy from a supplier: Food, Expenses or Both. Shown once the server saves it. */
function buysFieldHtml(cur){
  if(!state.expensesReady) return '';
  return `<div class="field"><label id="mfBuysLabel">${esc(t('supplierBuysLabel'))}</label>
    <div class="pill-seg buys-seg" role="radiogroup" aria-labelledby="mfBuysLabel" id="mfBuys">${['food','expenses','both'].map(b=>`<button type="button" class="pill-seg-btn" role="radio" data-buys="${b}" aria-checked="${b===cur}">${b === 'food' ? ICON_FOOD : b === 'expenses' ? ICON_EXPENSE : ''}<span>${esc(t('buys_'+b))}</span></button>`).join('')}</div>
    <div class="field-hint" id="mfBuysHint">${esc(t('buysHint'))}</div></div>`;
}
function attachBuysField(box, existing){
  const seg = box.querySelector('#mfBuys'), hint = box.querySelector('#mfBuysHint');
  if(!seg) return;
  seg.addEventListener('click', e=>{
    const b = e.target.closest('[data-buys]'); if(!b) return;
    seg.querySelectorAll('[data-buys]').forEach(x=>x.setAttribute('aria-checked', String(x === b)));
    // Narrowing a supplier never hides its items: they stay where they are until moved.
    const left = existing ? ['food','expense'].filter(k=>!supplierSells({buys:b.dataset.buys}, k))
      .map(k=>[k, state.items.filter(i=>i.supplierId === existing.id && itemKind(i) === k).length]).find(([, n])=>n) : null;
    if(hint) hint.textContent = left ? t('supplierKeepsItems')(left[1], kindLabel(left[0])) : t('buysHint');
  });
}
const readBuysField = ()=>document.querySelector('#mfBuys [data-buys][aria-checked="true"]')?.dataset.buys || null;
function attachSupplierEvents(){
  const add = document.getElementById('supAddBtn');
  if(add) add.onclick = ()=> openSupplierModal(null);
  attachDataTable('suppliers', document.getElementById('suppliersTable'));
}
async function testSupplierReminder(id){
  const sup = state.suppliers.find(s=>s.id===id);
  if(!sup) return;
  if(!(await showConfirm(`<b>${esc(sup.name)}</b><br>${t('confirmTestSupplier')}`, {okLabel:t('notifSend'), okClass:'btn-primary'}))) return;
  reportSendResult(await callSendPush('supplier-test', {supplierId: sup.id}));
}
async function deleteSupplier(id){
  if(offlineBlocked()) return;
  const sup = state.suppliers.find(s=>s.id===id);
  if(!sup) return;
  if(!(await showConfirm(`<b>${esc(sup.name)}</b><br>${t('confirmDeleteSupplier')}`))) return;
  // The database unassigns that supplier's items by itself.
  const row = instantRemove(()=>state.suppliers, id), his = new Set(state.items.filter(i=>i.supplierId===id).map(i=>i.id));
  if(state.itemFormSupplierId === id) state.itemFormSupplierId = null;
  instantly('catalog', {
    change:()=>{ row.out(); state.items.forEach(i=>{ if(i.supplierId===id) i.supplierId=null; }); },
    send:()=>api(`suppliers/${encodeURIComponent(id)}`, {method:'DELETE', instant:true}),
    back:()=>{ row.back(); state.items.forEach(i=>{ if(his.has(i.id) && !i.supplierId) i.supplierId=id; }); },
    done:()=>logActivity({action:'delete', type:'supplier', name:sup.name, unassigned:his.size,
      fields:[{k:'name', from:sup.name}].concat(sup.phone ? [{k:'phone', from:sup.phone}] : [])})});
  toast(t('deletedMsg')(sup.name));
}

/* ============ Items ============ */
/* Manage, Items: food and expense items apart (a Food / Expenses switch like the Order screen's), one
   clear Add for the side that is showing, Link stock items with its count, and the rest (import, export)
   in one More menu, so nothing squeezes onto two lines. */
const manageSplit = ()=> state.expensesReady || state.items.some(i=>itemKind(i) === 'expense');
const manageKind = ()=> state.manageKind === 'expense' && manageSplit() ? 'expense' : 'food';
function renderItemsAdmin(){
  const edit = canDo('catalog'), split = manageSplit(), kind = manageKind(), exp = kind === 'expense';
  const shown = TABLES.items.rows();
  const count = k=> state.items.filter(i=>itemKind(i) === k).length;
  const sw = split ? `<div class="pill-seg manage-kind" role="radiogroup" aria-label="${esc(t('itemKindLabel'))}">${['food','expense'].map(k=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${k === kind}" data-mkind="${k}">${k === 'expense' ? ICON_EXPENSE : ICON_FOOD}<span>${esc(t(k === 'expense' ? 'kindExpenses' : 'kindFood'))}</span><span class="seg-count">${count(k)}</span></button>`).join('')}</div>` : '';
  const toLink = state.items.filter(i=>!i.stockItem).length + (stockOptions ? state.items.filter(i=>stockDoubt(i)).length : 0);
  const more = [...(edit ? ['import'] : []), ...(canDo('exports') ? ['export'] : [])];
  // Header, 2026-12-08 (Rozh): search and Add on one line; Food / Expenses, Link stock items and More
  // on a quieter line under it; no big full-width button.
  const tools = `${edit ? `<button class="btn btn-ghost manage-link-btn" id="itemLinkAllBtn">${ICON_LINK}<span>${esc(t('stockLinkMany'))}</span>${toLink ? `<span class="btn-count">${toLink}</span>` : ''}</button>` : ''}
      ${more.length === 1 && more[0] === 'export' ? `<button class="btn btn-ghost" data-export="items">${ICON_SHEET}<span>${esc(t('exportBtn'))}</span></button>`
        : more.length ? `<button class="icon-btn list-tool-btn manage-more-btn" id="itemMoreBtn" aria-haspopup="true" aria-label="${esc(t('more'))}" title="${esc(t('more'))}">${ICON_MORE}</button>` : ''}`;
  return `${manageHead('itemAddBtn', t(exp ? 'addExpenseItem' : 'addItem'))}
    ${manageLine(sw || `<h2 class="manage-count">${esc(t('itemCount')(shown.length))}</h2>`, tools)}
    <div id="itemsAdminList">${renderDataTable('items')}</div>`;
}
/* More, in Manage, Items: Import from Excel / CSV and Export, in a small sheet. */
function openItemsMore(){
  const rows = [...(canDo('catalog') ? [['import', ICON_DOWNLOAD, t('importItems')]] : []), ...(canDo('exports') ? [['export', ICON_SHEET, t('exportBtn')]] : [])];
  const {el, close} = openKitchenSheet('items-more-sheet', `<div class="sel-title">${esc(t('more'))}</div><div class="sel-list">${rows.map(([a, icon, label])=>`<button type="button" class="sheet-row" data-more="${a}">${icon}<span>${esc(label)}</span><i class="sheet-chevron" aria-hidden="true"></i></button>`).join('')}</div>`, t('more'));
  el.querySelectorAll('[data-more]').forEach(b=>b.onclick = ()=>{ close(); b.dataset.more === 'import' ? openItemImport() : openExportSheet('items'); });
}
function openSupplierItemOrder(supplierId){
  const supplier=state.suppliers.find(s=>s.id===supplierId);
  if(!supplier) return;
  const draft=sortedSupplierItems(state.items.filter(i=>i.supplierId===supplierId));
  if(!draft.length) return;
  let list;
  showFormModal({
    title:`${t('sortSupplierItems')} · ${esc(supplier.name)}`,
    bodyHtml:`<div class="item-sort-hint">${t('sortSupplierItemsHint')}</div><div id="supplierItemOrderList" class="item-sort-list"></div>`,
    okLabel:t('save'),
    onOpen:(box)=>{
      list=box.querySelector('#supplierItemOrderList');
      list.innerHTML=draft.map((item,index)=>`<div class="item-sort-row" data-item-id="${esc(item.id)}"><span class="item-sort-rank">${index+1}</span><span class="item-sort-name">${esc(item.name)}</span><button type="button" class="item-sort-handle" data-drag-handle aria-label="${esc(t('dragItem')(item.name))}" aria-keyshortcuts="ArrowUp ArrowDown" title="${esc(t('sortSupplierItems'))}"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="8" cy="5" r="1.6"/><circle cx="16" cy="5" r="1.6"/><circle cx="8" cy="12" r="1.6"/><circle cx="16" cy="12" r="1.6"/><circle cx="8" cy="19" r="1.6"/><circle cx="16" cy="19" r="1.6"/></svg></button></div>`).join('');
      const rows=()=>[...list.querySelectorAll('.item-sort-row')];
      const updateRanks=()=>rows().forEach((row,index)=>{row.querySelector('.item-sort-rank').textContent=index+1;});
      const moveRow=(row,before)=>{
        if(before===row || (before ? row.nextElementSibling===before : row===list.lastElementChild)) return;
        const previous=new Map(rows().filter(el=>el!==row).map(el=>[el,el.getBoundingClientRect().top]));
        list.insertBefore(row,before);
        updateRanks();
        if(reducedMotion()) return;
        rows().filter(el=>el!==row).forEach(el=>{
          const delta=previous.get(el)-el.getBoundingClientRect().top;
          if(Math.abs(delta)>1) el.animate([{transform:`translateY(${delta}px)`},{transform:'translateY(0)'}],{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'});
        });
      };
      const placeAt=(row,y)=>{
        const before=rows().filter(el=>el!==row).find(el=>y<el.getBoundingClientRect().top+el.getBoundingClientRect().height/2) || null;
        moveRow(row,before);
      };
      let active=null;
      const modalObserver=new MutationObserver(()=>{
        if(list.isConnected) return;
        if(active?.frame) cancelAnimationFrame(active.frame);
        active?.ghost?.remove();
        active=null;
        modalObserver.disconnect();
      });
      modalObserver.observe(document.getElementById('modalRoot'),{childList:true});
      list.addEventListener('pointerdown',e=>{
        const handle=e.target.closest('[data-drag-handle]');
        if(!handle || e.button!==0 || active) return;
        const row=handle.closest('.item-sort-row');
        active={handle,row,pointerId:e.pointerId,startY:e.clientY,lastY:e.clientY,ghost:null,frame:null};
        handle.setPointerCapture(e.pointerId);
      });
      list.addEventListener('pointermove',e=>{
        if(!active || e.pointerId!==active.pointerId) return;
        active.lastY=e.clientY;
        if(!active.ghost && Math.abs(e.clientY-active.startY)<5) return;
        if(!active.ghost){
          const rect=active.row.getBoundingClientRect();
          const ghost=active.row.cloneNode(true);
          ghost.classList.add('item-sort-ghost');
          Object.assign(ghost.style,{top:`${rect.top}px`,left:`${rect.left}px`,width:`${rect.width}px`,height:`${rect.height}px`});
          document.body.appendChild(ghost);
          active.ghost=ghost;
          active.ghostTop=rect.top;
          active.row.classList.add('is-placeholder');
          const scroll=()=>{
            if(!active?.ghost) return;
            const bounds=list.getBoundingClientRect();
            const edge=40;
            const speed=active.lastY<bounds.top+edge ? -Math.min(16,(bounds.top+edge-active.lastY)/3) : active.lastY>bounds.bottom-edge ? Math.min(16,(active.lastY-(bounds.bottom-edge))/3) : 0;
            if(speed){list.scrollTop+=speed;placeAt(active.row,active.lastY);}
            active.frame=requestAnimationFrame(scroll);
          };
          active.frame=requestAnimationFrame(scroll);
        }
        e.preventDefault();
        active.ghost.style.transform=`translate3d(0,${e.clientY-active.startY}px,0)`;
        placeAt(active.row,e.clientY);
      });
      const finish=e=>{
        if(!active || e.pointerId!==active.pointerId) return;
        if(active.frame) cancelAnimationFrame(active.frame);
        if(active.handle.hasPointerCapture(e.pointerId)) active.handle.releasePointerCapture(e.pointerId);
        if(active.ghost){
          const {ghost,row}=active;
          const end=row.getBoundingClientRect();
          const from=active.lastY-active.startY;
          const settle=()=>{ghost.remove();row.classList.remove('is-placeholder');};
          if(reducedMotion()) settle();
          else ghost.animate([{transform:`translate3d(0,${from}px,0)`,opacity:1},{transform:`translate3d(0,${end.top-active.ghostTop}px,0)`,opacity:0}],{duration:190,easing:'ease-out'}).finished.then(settle,settle);
        }
        active=null;
      };
      list.addEventListener('pointerup',finish);
      list.addEventListener('pointercancel',finish);
      list.addEventListener('keydown',e=>{
        const handle=e.target.closest('[data-drag-handle]');
        if(!handle || !['ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const row=handle.closest('.item-sort-row');
        if(e.key==='ArrowUp' && row.previousElementSibling) moveRow(row,row.previousElementSibling);
        if(e.key==='ArrowDown' && row.nextElementSibling) moveRow(row,row.nextElementSibling.nextElementSibling);
      });
    },
    onSubmit:async()=>{
      if(appOffline()) return {error:t('offlineNeedsNet')};
      const itemIds=[...list.querySelectorAll('.item-sort-row')].map(row=>row.dataset.itemId);
      const result=await api(`supplier-order/${encodeURIComponent(supplierId)}`,{method:'PUT',body:{itemIds}});
      if(!result.ok) return {error:t('saveFailed')};
      itemIds.forEach((id,index)=>{const current=state.items.find(i=>i.id===id);if(current) current.sortOrder=index;});
      render();
      toast(t('savedMsg')(supplier.name));
      return {};
    }
  });
}
function openItemModal(id, opts = {}){
  if(offlineBlocked()) return;
  const existing = id ? state.items.find(i=>i.id===id) : null;
  if(id && !existing) return;
  // Food or an expense: a new one starts as the button said (Add expense) or as the Order tab that is open.
  const startKind = existing ? itemKind(existing) : opts.kind === 'expense' || (!opts.kind && state.view === 'order' && orderKind() === 'expense') ? 'expense' : 'food';
  const opened = existing ? structuredClone(existing) : null;   // what the form shows; changes are measured from it
  // A new item starts with no unit picked (like its supplier): nothing is chosen for the person.
  const unitOptions = (existing?.unit ? '' : `<option value="" selected disabled>${esc(t('chooseUnit'))}</option>`) + state.units.map(u=>`<option value="${esc(u.id)}" ${existing?.unit===u.id?'selected':''}>${esc(unitName(u))}</option>`).join('');
  // While adding a fresh item, the last supplier picked stays selected so
  // bulk-adding items for one supplier doesn't need reselecting each time.
  // Only suppliers we buy this kind from are offered (and the item's own supplier, whatever it sells).
  const lockedId = state.itemFormSupplierId && supplierSells(state.suppliers.find(s=>s.id===state.itemFormSupplierId), startKind) ? state.itemFormSupplierId : null;
  const currentSupplierId = existing ? existing.supplierId : lockedId;
  const supOptionsFor = (kind, picked)=>`<option value="">${existing ? t('noSupplier') : t('chooseSupplier')}</option>` + state.suppliers.filter(s=>!state.expensesReady || supplierSells(s, kind) || s.id === existing?.supplierId).map(s=>`<option value="${esc(s.id)}" ${picked===s.id?'selected':''}>${esc(s.name)}</option>`).join('');
  const supOptions = supOptionsFor(startKind, currentSupplierId);
  const noneSell = kind=>state.expensesReady && !state.suppliers.some(s=>supplierSells(s, kind));
  const lockedSupplier = !existing && lockedId ? state.suppliers.find(s=>s.id===lockedId) : null;
  const kindField = state.expensesReady ? `<div class="field"><label id="mfKindLabel">${esc(t('itemKindLabel'))}</label><div class="pill-seg kind-seg" role="radiogroup" aria-labelledby="mfKindLabel" id="mfKind">${['food','expense'].map(k=>`<button type="button" class="pill-seg-btn" role="radio" data-itemkind="${k}" aria-checked="${k===startKind}">${k === 'expense' ? ICON_EXPENSE : ICON_FOOD}<span>${esc(t(k === 'expense' ? 'kindExpense' : 'kindFood'))}</span></button>`).join('')}</div></div>` : '';
  const banner = existing
    ? editingBanner(existing.name, `${unitLabel(existing.unit)} \u00b7 ${existing.supplierId ? supplierName(existing.supplierId) : t('noSupplier')}`)
    : '';
  showFormModal({
    title: existing ? t('editItem') : t(startKind === 'expense' ? 'addExpenseItem' : 'addItem'),
    banner,
    bodyHtml: `
      ${kindField}
      <div class="field"><label>${t('name')}</label><input id="mfName" data-clear="1" autocomplete="off" value="${esc(existing?.name||'')}"></div>
      <div class="field"><label>${t('unit')}</label><select id="mfUnit">${unitOptions}</select></div>
      <div class="field">
        <label>${t('supplier')}</label>
        <select id="mfSupplier">${supOptions}</select>
        ${existing ? '' : `<div class="field-hint" id="mfSupHint">${lockedSupplier ? esc(t('supplierStaysSelected')(lockedSupplier.name)) : ''}</div>`}
        <div class="field-hint warn" id="mfKindNone" ${noneSell(startKind) ? '' : 'hidden'}>${esc(t('noSupplierForKind'))}</div>
      </div>
      <label class="check-row"><input type="checkbox" id="mfAvailable" ${existing?.available===false?'':'checked'}>${esc(t('availableToOrder'))}</label><div class="field"><label for="mfAliases">${esc(t('searchAliases'))}</label><input id="mfAliases" data-clear="1" value="${esc((existing?.aliases||[]).join(', '))}" maxlength="1440" dir="auto"><small class="field-hint">${esc(t('aliasesHint'))}</small></div><div class="field"><label for="mfNote">${esc(t('itemNoteLabel'))}</label><input id="mfNote" data-clear="1" maxlength="120" autocomplete="off" dir="auto" value="${esc(existing?.note||'')}"><div class="field-hint">${esc(t('itemNoteHint'))}</div></div>
      ${existing ? `<div class="field stock-link" id="mfStock"></div>` : `<div class="field"><label>${esc(t('stockLinkLabel'))}</label><div class="field-hint">${esc(t('stockLinkAfterSave'))}</div></div>`}
      `,
    okLabel: t('save'),
    againLabel: existing ? null : t('saveAndAddAnother'),
    onOpen: (box)=>{
      if(existing)mountStockLink(box.querySelector('#mfStock'), existing.id);
      const sel = box.querySelector('#mfSupplier');
      const hint = box.querySelector('#mfSupHint');
      if(sel && hint) sel.onchange = ()=>{
        const s = state.suppliers.find(x=>x.id===sel.value);
        hint.textContent = s ? t('supplierStaysSelected')(s.name) : '';
      };
      const kindSeg = box.querySelector('#mfKind');
      if(kindSeg) kindSeg.addEventListener('click', e=>{
        const b = e.target.closest('[data-itemkind]'); if(!b || b.getAttribute('aria-checked') === 'true') return;
        kindSeg.querySelectorAll('[data-itemkind]').forEach(x=>x.setAttribute('aria-checked', String(x === b)));
        const kind = b.dataset.itemkind, keep = state.suppliers.find(x=>x.id===sel.value);
        sel.innerHTML = supOptionsFor(kind, keep && (supplierSells(keep, kind) || keep.id === existing?.supplierId) ? keep.id : null);
        if(hint && !sel.value) hint.textContent = '';
        const none = box.querySelector('#mfKindNone'); if(none) none.hidden = !noneSell(kind);
        if(!existing){ const title = box.querySelector('.modal-title'); if(title) title.textContent = t(kind === 'expense' ? 'addExpenseItem' : 'addItem'); }
      });
    },
    onSubmit: async (again)=>{
      const name = document.getElementById('mfName').value.trim();
      const unit = document.getElementById('mfUnit').value;
      const supplierId = document.getElementById('mfSupplier').value || null;
      const note = document.getElementById('mfNote').value.trim().slice(0, 120), aliases=parseAliases(document.getElementById('mfAliases').value), available=document.getElementById('mfAvailable').checked;
      const kind = document.querySelector('#mfKind [data-itemkind][aria-checked="true"]')?.dataset.itemkind || startKind;
      if(!name) return {error: t('nameRequired')};
      if(!unit) return {error: t('chooseUnit')};
      if(!supplierId && (!existing || existing.supplierId)) return {error: t('supplierRequired')};
      const newSupName = supplierId ? (state.suppliers.find(s=>s.id===supplierId)?.name || '') : '';
      const editing = existing;
      if(editing){
        const i = state.items.find(x=>x.id===editing.id);
        if(!i) return {};
        const o = opened;
        const oldSupName = o.supplierId ? (state.suppliers.find(s=>s.id===o.supplierId)?.name || '') : '';
        const fields = diffFields([
          ['name', o.name, name],
          ['unit', unitEn(o.unit), unitEn(unit)],
          ['supplier', oldSupName, newSupName],
          ['note', o.note || '', note],['aliases',(o.aliases||[]).join(', '),aliases.join(', ')],['available',String(o.available!==false),String(available)],
          ['kind', itemKind(o), kind]
        ]);
        if(fields.length){
          const changes = {};
          if(name !== o.name) changes.name = name;
          if(unit !== o.unit) changes.unit = unit;
          if((supplierId || null) !== (o.supplierId || null)){ changes.supplierId = supplierId; changes.sortOrder = null; }
          if(note !== (o.note || '')) changes.note = note;
          if(aliases.join('\n') !== (o.aliases || []).join('\n')) changes.aliases = aliases;
          if(available !== (o.available !== false)) changes.available = available;
          if(kind !== itemKind(o)) changes.kind = kind;
          instantEdit('items', i.id, changes, {log:{action:'edit', type:'item', name, fields}});
          if(changes.available === false){delete state.cart[i.id];persistCartDraft();}
        }
      } else {
        const supplierItems=state.items.filter(i=>i.supplierId===supplierId);
        const maxSort=supplierItems.reduce((max,i)=>Number.isInteger(i.sortOrder)?Math.max(max,i.sortOrder):max,-1);
        const next = {id:'i'+outboxJobId(), name, kind, unit, supplierId, note, aliases, available, sortOrder:maxSort>=0?maxSort+1:null};
        state.itemFormSupplierId = supplierId; // keep it locked in for the next item
        instantAdd('items', next, {action:'add', type:'item', name, fields:[
          {k:'name', to:name}, {k:'unit', to:unitEn(unit)}, {k:'supplier', to:newSupName}
        ].concat(kind === 'expense' ? [{k:'kind', to:kind}] : [])});
      }
      render();
      if(again) return {keepOpen:true, message:t('savedMsg')(name)};
      toast(t('savedMsg')(name));
      return {};
    }
  });
}
/* The Stock item setting in an item's form: which Ricotta Restaurant stock item it is, so the Order
   screen can show how much is in Main Storage. Rozh picks it herself with a smart search (English,
   Kurdish or Arabic, typos fine). A stock item whose name doesn't match this item can't be chosen
   (the server checks the same rule). It saves on its own, apart from the form's Save. */
/* The stock items an item is linked to, first one first (older data: just stockItem). */
const itemLinks = i=> Array.isArray(i?.stockItems) && i.stockItems.length ? i.stockItems : i?.stockItem ? [i.stockItem] : [];
let stockOptions = null;   // {at, items:[{name, qty?, unit?, empty?}]}, read once per session (amounts only with Stock)
let stockOptionsFailed = false;
let stockOptionsLoading = null;   // one read at a time, shared by everyone who asks meanwhile
function loadStockOptions(){
  if(stockOptions) return Promise.resolve(stockOptions);
  return stockOptionsLoading ??= api('items/stock-options', {quiet:true}).then(r=>{
    stockOptionsFailed = !(r.ok && Array.isArray(r.data?.items));
    if(!stockOptionsFailed) stockOptions = r.data;
    stockOptionsLoading = null;
    return stockOptions;
  });
}
/* What the app knows about an item besides its names, for picking its stock item (stock-link.js
   rank()): its supplier and unit, and the stock items other items are linked to already. */
function stockCtx(i){
  const taken = new Map();
  for(const x of state.items) if(x.id !== i.id) for(const n of itemLinks(x)) if(!taken.has(n)) taken.set(n, x.name);
  return {supplier:state.suppliers.find(s=>s.id === i.supplierId)?.name || '', unit:unitLabel(i.unit), taken};
}
/* Why a stock item is suggested, or what speaks against it, in a few words ("Same size · From this
   supplier", "Already linked to Mozzarella"). Warnings come first. */
function stockWhyHtml(r){
  if(!r) return '';
  const warn = r.warn.map(w=>w === 'taken' ? t('stockLinkWarnTaken')(r.taken) : w === 'size' ? t('stockLinkWarnSize') : w === 'name' ? t('stockLinkWarnName') : '').filter(Boolean);
  const why = r.why.map(w=>w === 'size' ? t('stockLinkWhySize') : w === 'supplier' ? t('stockLinkWhySupplier') : w === 'unit' ? t('stockLinkWhyUnit') : '').filter(Boolean);
  return [...warn.map(x=>`<span class="stock-warn" dir="auto">${esc(x)}</span>`), ...why.map(x=>`<span class="stock-why">${esc(x)}</span>`)].join(' · ');
}
/* A link already made that may be wrong (stock-link.js doubt(): another size, names that don't match,
   another item on the same stock item, or a clearly closer stock item), unless Rozh chose Keep for this
   very link on this device. Needs the list of stock items; without it nothing is said. */
function stockDoubt(i){
  if(!i?.stockItem || !stockOptions?.items?.length) return null;
  if(itemLinks(i).length > 1) return null;   // several linked on purpose (all the soy sauces)
  if((lget('stockLinkKept') || {})[i.id] === i.stockItem) return null;
  return globalThis.RicottaStockLink.doubt(i, stockOptions.items, stockCtx(i));
}
function keepStockLink(i){ const kept = lget('stockLinkKept') || {}; kept[i.id] = i.stockItem; lset('stockLinkKept', kept); }
function stockDoubtWords(d){
  return d.warn.map(w=>w === 'taken' ? t('stockLinkWarnTaken')(d.taken) : w === 'size' ? t('stockLinkWarnSize') : w === 'name' ? t('stockLinkWarnName') : '').filter(Boolean);
}
/* The number on Manage's "Link stock items": items not linked yet and links to check. */
function updateLinkAllCount(){
  const b = document.getElementById('itemLinkAllBtn'); if(!b) return;
  const n = state.items.filter(x=>!x.stockItem).length + (stockOptions ? state.items.filter(x=>stockDoubt(x)).length : 0);
  let c = b.querySelector('.btn-count');
  if(!n){ c?.remove(); return; }
  if(!c){ c = document.createElement('span'); c.className = 'btn-count'; b.append(' ', c); }
  c.textContent = n;
}
/* Saving the links of an item (several allowed, first one first). A stock item whose name doesn't match
   the item asks first and is linked only after "Link anyway". Resolves to the server's answer, or null
   when nothing was saved. */
/* One link (or none) goes in the old shape, so it saves the same on a server from before several links. */
const linkBody = (names, odd)=> names.length > 1
  ? (odd.length ? {stockItems:names, anyway:odd} : {stockItems:names})
  : (odd.length ? {stockItem:names[0] ?? null, anyway:true} : {stockItem:names[0] ?? null});
/* The names that don't match the item and are new (they need "Link anyway" first). */
const stockLinksOdd = (i, names, before = itemLinks(i))=>names.filter(n=>!before.includes(n) && !globalThis.RicottaStockLink.matches(i, n));
const askStockLinksOdd = odd=>!odd.length || showConfirm(`${odd.map(n=>`<b dir="auto">${esc(n)}</b>`).join('<br>')}<br>${esc(t('stockLinkAnyway'))}`, {okLabel:t('stockLinkAnywayOk'), okClass:'btn-primary'});
async function saveStockLinks(i, names, {asked = false} = {}){
  const odd = stockLinksOdd(i, names);
  if(!asked && !(await askStockLinksOdd(odd))) return null;
  if(offlineBlocked()) return null;
  const r = await api(`items/${encodeURIComponent(i.id)}/stock`, {method:'PUT', body:linkBody(names, odd)});
  if(!r.ok){ toast(r.data?.error === 'names_dont_match' ? t('stockLinkNoMatch') : t('saveFailed'), 'error'); return null; }
  i.stockItem = r.data.stockItem; i.stockItems = Array.isArray(r.data.stockItems) ? r.data.stockItems : (r.data.stockItem ? [r.data.stockItem] : []);
  if(r.data.stock) i.stock = r.data.stock; else delete i.stock;
  if(state.view === 'order') refreshOrderResults?.();
  updateLinkAllCount();
  return r.data;
}
/* One link for the item (Link stock items list, a closer match): replaces what it was linked to. */
const saveStockLink = (i, name)=> saveStockLinks(i, name ? [name] : []);
function stockOptHtml(r, {on = false, link = false} = {}){
  const o = r.o, amount = o.unit == null ? '' : stockHtml(o), why = stockWhyHtml(r);
  return `<button type="button" class="stock-opt${on ? ' on' : ''}${r.warn.length ? ' warn' : ''}" ${link ? '' : `role="option" aria-selected="${on}"`} data-stock-pick="${esc(o.name)}"><span dir="auto">${esc(o.name)}</span>${amount || why ? `<small>${[amount, why].filter(Boolean).join(' · ')}</small>` : ''}${link ? `<b class="stock-sug-link">${esc(t('stockLinkDo'))}</b>` : ''}</button>`;
}
/* The stock links of one item: what it is linked to (several allowed: one Soy sauce to all three soy
   sauces, each with its own amount and a remove button), the best matches one tap each with "Link all"
   when there are several, and a search for any other stock item. opts.open starts with the search open;
   opts.onSaved(names) after the links are saved; opts.single makes a pick replace the link. */
/* Taps never wait for the server: each one changes the links on screen at once (want), and one save at a
   time sends the newest list, again until it is on the server, so quick taps in a row each count once.
   A tap in the moment after the rows were drawn again is ignored: the row under the finger has just
   changed (a double tap links one, not the one that moved into its place). */
function mountStockLink(box, itemId, opts = {}){
  if(!box) return;
  let open = !!opts.open, query = '', want = null, saving = null, quietUntil = 0;
  const item = ()=>state.items.find(x=>x.id === itemId);
  const linksNow = i=>want || itemLinks(i);
  const L = globalThis.RicottaStockLink, S = globalThis.RicottaSearch;
  const optOf = name=> stockOptions?.items?.find(o=>o.name === name) || null;
  const partOf = (i, name)=> i.stock?.parts?.find(p=>p.name === name) || null;
  const paint = ()=>{
    const i = item(); if(!i){ box.innerHTML = ''; return; }
    const links = linksNow(i), st = links.length && !want && i.stock;
    if(!stockOptions && !stockOptionsFailed) loadStockOptions().then(()=>{ if(box.isConnected && stockOptions) paint(); });
    // What it is linked to: each stock item with its own amount (from this item's stock, or the stock list).
    const now = links.length ? `<div class="stock-links">${links.map(n=>{
      const p = links.length > 1 ? partOf(i, n) : null, o = optOf(n);
      const amount = links.length === 1 ? (st?.missing ? esc(t('stockLinkMissing')) : st ? stockHtml(st) : '') : p ? stockHtml(p) : (st?.gone || []).includes(n) ? esc(t('stockLinkMissing')) : o && o.unit != null ? stockHtml(o) : '';
      return `<div class="stock-link-now"><span class="stock-link-name" dir="auto">${esc(n)}</span>${amount ? `<small>${amount}</small>` : ''}${links.length > 1 ? `<button type="button" class="icon-btn stock-link-x" data-stock-remove="${esc(n)}" aria-label="${esc(t('stockLinkRemoveOne')(n))}" title="${esc(t('stockLinkRemoveOne')(n))}">${ICON_CLOSE_SM}</button>` : ''}</div>`;
    }).join('')}${links.length > 1 && st && !st.missing ? `<div class="stock-links-total">${esc(t('stockLinkTotal'))} ${stockHtml(st)}</div>` : ''}</div>` : `<div class="field-hint">${esc(t('stockLinkNone'))}</div>`;
    // The best matches not linked yet, one tap each (all the soy sauces); Link all when there are several.
    const sug = !open && stockOptions?.items?.length ? L.suggest(i, stockOptions.items, 6, stockCtx(i), true).filter(r=>!links.includes(r.o.name)).slice(0, links.length ? 4 : 6) : [];
    const clean = sug.filter(r=>!r.warn.length);
    const d = links.length === 1 && !open ? stockDoubt(i) : null;
    const doubtHtml = d ? `<div class="stock-doubt" role="note"><div class="stock-warn" dir="auto">${esc([t('stockLinkDoubt'), ...stockDoubtWords(d)].join(' · '))}</div><div class="stock-doubt-btns">${d.better ? `<button type="button" class="stock-chip first" data-stock-swap="${esc(d.better.o.name)}"><span dir="auto">${esc(t('stockLinkCloser')(d.better.o.name))}</span></button>` : ''}<button type="button" class="stock-chip" data-stock-keep>${esc(t('stockLinkKeep'))}</button></div></div>` : '';
    const sugHtml = sug.length ? `<div class="stock-sug" role="group" aria-label="${esc(t('stockLinkSuggested'))}"><div class="stock-sug-head"><span class="stock-sug-title">${esc(links.length ? t('stockLinkAlsoMatches') : t('stockLinkSuggested'))}</span>${clean.length > 1 ? `<button type="button" class="stock-sug-all" data-stock-all>${esc(t('stockLinkAll')(clean.length))}</button>` : ''}</div>${sug.map(r=>stockOptHtml(r, {link:true})).join('')}</div>` : '';
    box.innerHTML = `<label${open ? ' for="mfStockSearch"' : ''}>${esc(links.length > 1 ? t('stockLinkLabelMany') : t('stockLinkLabel'))}</label>${now}${doubtHtml}${sugHtml}
      <div class="stock-link-actions">${open ? '' : `<button type="button" class="btn btn-ghost" data-stock-open>${esc(links.length ? t('stockLinkAddAnother') : t('stockLinkChoose'))}</button>`}${links.length && !open ? `<button type="button" class="btn btn-ghost danger-text" data-stock-unlink>${esc(links.length > 1 ? t('stockLinkRemoveAll') : t('stockLinkRemove'))}</button>` : ''}</div>
      ${open ? `<div class="stock-pick"><input id="mfStockSearch" class="stock-pick-input" type="search" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" dir="auto" placeholder="${esc(t('stockLinkSearch'))}" value="${esc(query)}"><div class="stock-pick-list" role="listbox" aria-multiselectable="true" aria-label="${esc(t('stockLinkLabel'))}"></div><button type="button" class="btn btn-ghost" data-stock-cancel>${esc(t('stockLinkDone'))}</button></div>` : ''}`;
    if(open){ paintList(); const input = box.querySelector('#mfStockSearch'); input.oninput = ()=>{ query = input.value; paintList(); }; input.onkeydown = e=>{ if(e.key === 'Enter') e.preventDefault(); }; listHighlight(box.querySelector('.stock-pick-list'), '.stock-opt', input); }
  };
  const paintList = ()=>{
    const list = box.querySelector('.stock-pick-list'); if(!list) return;
    const i = item(), links = linksNow(i);
    if(!stockOptions){ list.innerHTML = stockOptionsFailed ? `<div class="field-hint">${esc(t('loadFailed'))}</div>` : loadingLines(3); return; }
    if(!stockOptions.items.length){ list.innerHTML = `<div class="field-hint">${esc(t('stockLinkNoStock'))}</div>`; return; }
    const ctx = stockCtx(i), byName = new Map(L.rank(i, stockOptions.items, ctx).map(r=>[r.o.name, r]));
    // Typed words search every stock item; with nothing typed, the best matches for the item. A tap adds
    // it (a linked one is taken off again). One whose name doesn't match says so and asks first.
    const rows = query.trim() ? S.rank(stockOptions.items, query, o=>[o.name]).slice(0, 12).map(o=>byName.get(o.name) || {o, why:[], warn:L.matches(i, o.name) ? [] : ['name'], taken:ctx.taken.get(o.name) || null})
      : L.suggest(i, stockOptions.items, 12, ctx, true);
    list.innerHTML = rows.length ? rows.map(r=>stockOptHtml(r, {on:links.includes(r.o.name)})).join('')
      : `<div class="field-hint">${esc(query.trim() ? t('rrNoMatch') : t('stockLinkNoSuggest'))}</div>`;
  };
  const redraw = ()=>{ if(!box.isConnected) return; paint(); if(open) paintList(); };
  // Sends the newest links until they are the server's. False when a save fails: the screen goes back
  // to what the server has.
  const flush = async msg=>{
    let ok = true;
    for(let tries = 0; tries < 30; tries++){
      const i = item();
      if(!i || !want){ break; }
      const names = want;
      if(names.join('\n') === itemLinks(i).join('\n')){ want = null; break; }
      if(!(await saveStockLinks(i, names, {asked:true}))){ ok = false; want = null; break; }
      if(want === names) want = null;
    }
    redraw();
    if(ok){ const names = itemLinks(item()); toast(msg || (names.length ? t('stockLinkSaved') : t('stockLinkRemoved'))); opts.onSaved?.(names); }
    return ok;
  };
  const save = async (names, msg)=>{
    const i = item(); if(!i) return false;
    if(!(await askStockLinksOdd(stockLinksOdd(i, names, linksNow(i))))) return false;
    want = names;
    redraw();
    if(!saving) saving = flush(msg).finally(()=>{ saving = null; });
    return saving;
  };
  box.onclick = async e=>{
    const i = item(); if(!i) return;
    const links = linksNow(i);
    if(e.target.closest('[data-stock-pick], [data-stock-all], [data-stock-remove]')){
      if(performance.now() < quietUntil) return;
      quietUntil = performance.now() + 300;
    }
    if(e.target.closest('[data-stock-open]')){ open = true; paint(); box.querySelector('#mfStockSearch')?.focus(); await loadStockOptions(); paintList(); return; }
    if(e.target.closest('[data-stock-cancel]')){ open = false; query = ''; paint(); opts.onCancel?.(); return; }
    if(e.target.closest('[data-stock-unlink]')){ await save([]); return; }
    if(e.target.closest('[data-stock-keep]')){ keepStockLink(i); paint(); toast(t('stockLinkKept')); updateLinkAllCount(); return; }
    const rm = e.target.closest('[data-stock-remove]');
    if(rm){ await save(links.filter(n=>n !== rm.dataset.stockRemove), t('stockLinkRemoved')); return; }
    const swap = e.target.closest('[data-stock-swap]');
    if(swap){ await save([swap.dataset.stockSwap]); return; }
    if(e.target.closest('[data-stock-all]')){
      const add = L.suggest(i, stockOptions?.items || [], 6, stockCtx(i), true).filter(r=>!r.warn.length && !links.includes(r.o.name)).map(r=>r.o.name);
      if(add.length) await save([...links, ...add]);
      return;
    }
    const pick = e.target.closest('[data-stock-pick]');
    if(pick){
      const n = pick.dataset.stockPick;
      // opts.single (Link stock items list): a pick replaces the link; elsewhere it adds or removes one.
      await save(opts.single ? [n] : links.includes(n) ? links.filter(x=>x !== n) : [...links, n]);
    }
  };
  paint();   // suggestions need the list of stock items: paint() reads it once when needed
  if(open) box.querySelector('#mfStockSearch')?.focus();
}
/* Link many items quickly (Manage, Items): first the links that may be wrong (stockDoubt()), then every
   item not linked yet, each with its best matches, one tap each, and a search for any other stock item
   right in the row; a link to check can also be kept as it is. "Link sure matches" links, after one
   question, the items whose best match is clear (stock-link.js sure()). Every link here can be undone
   from its row. Nothing is linked until Rozh taps. */
function openStockLinkMany(){
  const {el} = openKitchenSheet('stock-many-sheet', `<div class="sel-title">${esc(t('stockLinkMany'))}</div><p class="stock-many-hint">${esc(t('stockLinkManyHint'))}</p><div class="stock-many-top"></div><div class="stock-many-list">${loadingLines(5)}</div>`, t('stockLinkMany'));
  const list = el.querySelector('.stock-many-list'), top = el.querySelector('.stock-many-top');
  const L = globalThis.RicottaStockLink;
  let shown = 60, todo = null;   // the matches are worked out once per opening ("Show more" reuses them)
  const linkedHere = new Map();  // item id -> {name, before}, linked in this sheet (Undo puts back before)
  // The count on the Manage button follows (the Order screen reads the link when it is drawn next).
  const countOnButton = updateLinkAllCount;
  const sureOnes = ()=>todo ? todo.filter(x=>!x.i.stockItem && L.sure(x.best)) : [];
  const paintTop = ()=>{
    const n = sureOnes().length;
    top.innerHTML = n ? `<button type="button" class="btn btn-primary stock-many-sure" data-many-sure>${ICON_CHECK} ${esc(t('stockLinkSure')(n))}</button>` : '';
  };
  const rowHtml = ({i, best, doubt, kept})=>{
    const linked = i.stockItem && linkedHere.get(i.id)?.name === i.stockItem;
    const chips = kept ? `<div class="stock-many-done"><span class="stock-many-ok">${ICON_CHECK}<span>${esc(t('stockLinkKept'))}</span></span></div>`
      : linked ? `<div class="stock-many-done"><span class="stock-many-ok">${ICON_CHECK}<span dir="auto">${esc(i.stockItem)}</span></span><button type="button" class="btn btn-ghost" data-many-undo="${esc(i.id)}">${esc(t('undo'))}</button></div>`
      : `<div class="stock-many-chips">${best.map((r, k)=>`<button type="button" class="stock-chip${k ? '' : ' first'}${r.warn.length ? ' warn' : ''}" data-many-link="${esc(i.id)}" data-name="${esc(r.o.name)}"><span dir="auto">${esc(r.o.name)}</span>${stockWhyHtml(r) ? `<small>${stockWhyHtml(r)}</small>` : ''}</button>`).join('')}${best.length || doubt ? '' : `<span class="stock-many-none">${esc(t('stockLinkNoSuggestShort'))}</span>`}<button type="button" class="stock-chip search" data-many-search="${esc(i.id)}">${ICON_SEARCH}<span>${esc(t('stockLinkSearchShort'))}</span></button>${doubt ? `<button type="button" class="stock-chip" data-many-keep="${esc(i.id)}">${esc(t('stockLinkKeep'))}</button>` : ''}</div>`;
    // A link to check says what it is linked to now and what speaks against it.
    const now = doubt && !linked && !kept ? `<small class="stock-warn" dir="auto">${esc([t('stockLinkNowShort')(i.stockItem), ...stockDoubtWords(doubt)].join(' · '))}</small>` : '';
    return `<div class="stock-many-row${linked || kept ? ' done' : ''}${doubt ? ' doubt' : ''}" data-many="${esc(i.id)}"><div class="stock-many-names"><b dir="auto">${esc(i.name)}</b>${now}</div>${chips}<div class="stock-many-pick" hidden></div></div>`;
  };
  const paintRow = id=>{
    const x = todo.find(y=>y.i.id === id), row = list.querySelector(`[data-many="${CSS.escape(id)}"]`);
    if(x && row) row.outerHTML = rowHtml(x);
    paintTop(); countOnButton();
  };
  const paint = ()=>{
    if(!stockOptions){ list.innerHTML = stockOptionsFailed ? `<div class="field-hint">${esc(t('loadFailed'))}</div>` : loadingLines(5); return; }
    if(!stockOptions.items.length){ list.innerHTML = `<div class="field-hint">${esc(t('stockLinkNoStock'))}</div>`; return; }
    // Links to check first (with the closer one first among their matches), then the items not linked
    // yet: those with a match first, then the ones to search for by hand, each group by name.
    todo ??= [
      ...state.items.filter(i=>i.stockItem).map(i=>({i, doubt:stockDoubt(i)})).filter(x=>x.doubt).map(({i, doubt})=>{
        const best = L.suggest(i, stockOptions.items, 3, stockCtx(i), true).filter(r=>r.o.name !== i.stockItem && r.o.name !== doubt.better?.o.name);
        return {i, doubt, best:(doubt.better ? [doubt.better, ...best] : best).slice(0, 3)};
      }).sort((a, b)=>a.i.name.localeCompare(b.i.name)),
      ...state.items.filter(i=>!i.stockItem).map(i=>({i, best:L.suggest(i, stockOptions.items, 3, stockCtx(i), true)}))
        .sort((a, b)=>Number(!a.best.length) - Number(!b.best.length) || a.i.name.localeCompare(b.i.name))
    ];
    paintTop();
    if(!todo.length){ list.innerHTML = `<div class="empty-mini">${esc(t('stockLinkAllDone'))}</div>`; return; }
    const checks = todo.filter(x=>x.doubt).length, group = (x, k, a)=>!k || !!a[k - 1].doubt !== !!x.doubt
      ? `<div class="stock-many-group">${esc(x.doubt ? t('stockLinkCheckTitle')(checks) : t('stockLinkTodoTitle')(todo.length - checks))}</div>` : '';
    list.innerHTML = todo.slice(0, shown).map((x, k, a)=>group(x, k, a) + rowHtml(x)).join('') + (todo.length > shown ? `<button type="button" class="btn btn-ghost stock-many-more" data-many-more>${esc(t('stockLinkShowMore')(todo.length - shown))}</button>` : '');
  };
  const link = async (i, name, quiet)=>{
    const before = i.stockItem || null;
    const done = await saveStockLink(i, name);
    if(!done) return false;
    if(name) linkedHere.set(i.id, {name, before}); else linkedHere.delete(i.id);
    // Another item may now show "Already linked to" on the same stock item when it is drawn next.
    if(!quiet) paintRow(i.id);
    return true;
  };
  top.onclick = async e=>{
    if(!e.target.closest('[data-many-sure]')) return;
    const sure = sureOnes();
    if(!sure.length || !(await showConfirm(esc(t('stockLinkSureAsk')(sure.length)), {okLabel:t('stockLinkDo'), okClass:'btn-primary'}))) return;
    top.querySelector('[data-many-sure]')?.setAttribute('disabled', '');
    for(const x of sure){ if(!el.isConnected) break; if(!x.i.stockItem) await link(x.i, x.best[0].o.name, true); paintRow(x.i.id); }
    toast(t('stockLinkSaved'));
  };
  list.onclick = async e=>{
    if(e.target.closest('[data-many-more]')){ shown += 60; paint(); return; }
    const search = e.target.closest('[data-many-search]');
    if(search){
      // The search opens in the row itself; a link there closes it again.
      const id = search.dataset.manySearch, row = search.closest('.stock-many-row'), box = row.querySelector('.stock-many-pick');
      const before = state.items.find(x=>x.id === id)?.stockItem || null;
      row.querySelector('.stock-many-chips').hidden = true; box.hidden = false; box.classList.add('field', 'stock-link');
      mountStockLink(box, id, {open:true, single:true, onSaved:([name])=>{ if(name) linkedHere.set(id, {name, before}); paintRow(id); }, onCancel:()=>paintRow(id)});
      return;
    }
    const undo = e.target.closest('[data-many-undo]');
    if(undo){
      // Undo puts back what was there before: nothing, or the link that was being checked.
      const i = state.items.find(x=>x.id === undo.dataset.manyUndo), was = i && linkedHere.get(i.id);
      if(i){ undo.disabled = true; if(await saveStockLink(i, was?.before || null)){ linkedHere.delete(i.id); paintRow(i.id); toast(was?.before ? t('stockLinkSaved') : t('stockLinkRemoved')); } else undo.disabled = false; }
      return;
    }
    const keep = e.target.closest('[data-many-keep]');
    if(keep){ const x = todo.find(y=>y.i.id === keep.dataset.manyKeep); if(x){ keepStockLink(x.i); x.kept = true; paintRow(x.i.id); toast(t('stockLinkKept')); } return; }
    const b = e.target.closest('[data-many-link]'); if(!b) return;
    const i = state.items.find(x=>x.id === b.dataset.manyLink); if(!i) return;
    b.disabled = true;
    if(!(await link(i, b.dataset.name))) b.disabled = false;
  };
  // Drawn once: at once when the stock list is already here, otherwise when it arrives.
  if(stockOptions) paint(); else { paint(); loadStockOptions().then(()=>{ if(el.isConnected) paint(); }); }
}
/* Deleting an item asks first, then offers Undo. The server keeps a copy for 10 minutes that only
   this account on this device can bring back; it comes back with its amount in the order. */
async function deleteItemWithUndo(id){
  if(offlineBlocked()) return;
  const account = state.account, item = state.items.find(i=>i.id===id);
  if(!item) return;
  if(!(await showConfirm(`<b>${esc(item.name)}</b><br>${esc(t('confirmDeleteItem'))}`)) || account !== state.account) return;
  const qty = state.cart[id] || 0;
  const supName = item.supplierId ? (state.suppliers.find(s=>s.id===item.supplierId)?.name || '') : '';
  const row = instantRemove(()=>state.items, id);
  let gone = true;   // Undo puts it back on the screen at once, so a later list may show it again
  const deleting = instantly('catalog', {
    change:()=>{ if(gone){ row.out(); delete state.cart[id]; } },
    send:async()=>{ const r = await api(`items/${encodeURIComponent(id)}`, {method:'DELETE', instant:true}); return r.ok && !r.data?.undoId ? {...r, ok:false} : r; },
    back:()=>{ row.back(); if(qty && !state.cart[id]) state.cart[id] = qty; persistCartDraft(); },
    done:()=>logActivity({action:'delete', type:'item', name:item.name, fields:[
      {k:'name', from:item.name}, {k:'unit', from:unitEn(item.unit)}, {k:'supplier', from:supName}
    ]})});
  persistCartDraft();
  let restoring = false;
  toast(t('itemDeleted')(item.name), 'ok', {ms:8000, undo:async()=>{
    if(restoring || account !== state.account) return;
    restoring = true; gone = false;
    row.back(); if(qty && !state.cart[id]) state.cart[id] = qty;
    render(); toast(t('itemRestored'));
    const r = await deleting;
    if(!r.ok || account !== state.account) return;   // it was never deleted
    const back = await api('items/restore', {method:'POST', body:{undoId:r.data.undoId}});
    if(account !== state.account) return;
    if(!back.ok){ gone = true; row.out(); delete state.cart[id]; persistCartDraft(); render(); await showAlert(t('undoExpired')); return; }
    if(await loadData()){
      if(qty && !state.cart[id]) state.cart[id] = qty;
      persistCartDraft(); render();
    }
  }});
}
function attachItemEvents(){
  const add = document.getElementById('itemAddBtn');
  if(add) add.onclick = ()=> openItemModal(null, {kind:manageKind()});
  document.querySelectorAll('[data-mkind]').forEach(b=>b.onclick = ()=>{ if(b.dataset.mkind === manageKind()) return; state.manageKind = b.dataset.mkind; lset('manageKind', state.manageKind); render(); });
  const more = document.getElementById('itemMoreBtn');
  if(more) more.onclick = openItemsMore;
  const linkAll = document.getElementById('itemLinkAllBtn');
  if(linkAll){
    linkAll.onclick = openStockLinkMany;
    // Links that may be wrong count too, once the list of stock items is here.
    if(!stockOptions && !stockOptionsFailed) loadStockOptions().then(()=>{ if(stockOptions) updateLinkAllCount(); });
  }
  attachDataTable('items', document.getElementById('itemsAdminList'));
}

/* ============ Units ============ */
/* A unit has one name, written in whatever language suits it (کیلۆ, box, ...). Units used to have
   English, Kurdish and Arabic names; Record still shows those older changes. */
function renderUnits(){
  // Each unit with how many items use it, so it's clear which ones matter before editing or deleting.
  const uses = id=>state.items.filter(i=>i.unit === id).length;
  const chips = state.units.map(u=>`<span class="unit-chip" data-search-row data-unit-id="${esc(u.id)}"><span class="unit-names"><strong dir="auto">${esc(unitName(u))}</strong><small>${esc(t('itemCount')(uses(u.id)))}</small></span>
      ${canDo('catalog') ? `<button data-editunit="${esc(u.id)}" aria-label="${esc(t('editUnit'))}">${ICON_EDIT}</button>
      <button class="danger" data-delunit="${esc(u.id)}" aria-label="${esc(t('delete'))}">${ICON_DELETE}</button>` : ''}
    </span>`).join('');
  return `${manageHead('unitAddBtn', t('addUnit'))}
    ${manageLine(`<h2 class="manage-count">${esc(t('unitCount')(state.units.length))}</h2>`, manageRecordTool('unit'))}
    ${chips ? `<div class="unit-grid">${chips}</div>` : emptyState(t('noUnitsYet'))}`;
}
function openUnitModal(unit){
  if(offlineBlocked()) return;
  showFormModal({
    title: unit ? t('editUnit') : t('addUnit'),
    banner: unit ? editingBanner(unitName(unit)) : '',
    bodyHtml: `<div class="field"><label for="mfUnitName">${esc(t('unitNameLabel'))}</label><input id="mfUnitName" dir="auto" maxlength="80" data-clear="1" autocomplete="off" value="${esc(unit?.en||'')}" placeholder="${esc(t('unitNamePlaceholder'))}"></div>`,
    okLabel: t('save'),
    againLabel: unit ? null : t('saveAndAddAnother'),
    onSubmit: async (again)=>{
      const name = document.getElementById('mfUnitName').value.trim();
      if(!name) return {error:t('nameRequired')};
      if(state.units.some(u=>u !== unit && foldText(String(u.en || '').trim()) === foldText(name))) return {error:t('unitExists')};   // کیلۆ and كيلۆ are the same name
      if(unit){
        const fields = diffFields([['name',unit.en,name]]);
        if(!fields.length) return {};
        instantEdit('units', unit.id, {en:name, ku:null, ar:null}, {whole:true, log:{action:'edit',type:'unit',name,fields}});
      }else{
        const next = {id:'u'+outboxJobId(), en:name, ku:null, ar:null};
        instantAdd('units', next, {action:'add', type:'unit', name, fields:[{k:'name', to:name}]});
      }
      render();
      if(again) return {keepOpen:true, message:t('savedMsg')(name)};
      toast(t('savedMsg')(name));
      return {};
    }
  });
}
function attachUnitEvents(){
  const add = document.getElementById('unitAddBtn');
  if(add) add.onclick = ()=>openUnitModal(null);
  document.querySelectorAll('[data-editunit]').forEach(b=>b.onclick = ()=>{
    const unit = state.units.find(u=>u.id===b.dataset.editunit);
    if(unit) openUnitModal(unit);
  });
  document.querySelectorAll('[data-delunit]').forEach(b=>b.onclick = async()=>{
    const unit = state.units.find(u=>u.id===b.dataset.delunit);
    if(!unit) return;
    if(!(await showConfirm(`<b>${esc(unitName(unit))}</b><br>${esc(t('confirmDeleteUnit'))}`))) return;
    const row = instantRemove(()=>state.units, unit.id), its = new Set(state.items.filter(i=>i.unit===unit.id).map(i=>i.id));
    instantly('catalog', {
      change:()=>{ row.out(); state.items.forEach(i=>{ if(i.unit===unit.id) i.unit=null; }); },
      send:()=>api(`units/${encodeURIComponent(unit.id)}`, {method:'DELETE', instant:true}),
      back:()=>{ row.back(); state.items.forEach(i=>{ if(its.has(i.id) && !i.unit) i.unit=unit.id; }); },
      done:()=>logActivity({action:'delete', type:'unit', name:unit.en, fields:[{k:'name', from:unit.en}]})});
  });
}

/* ============ Times ============ */
function timeAgo(iso){
  if(!iso) return t('never');
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if(mins < 1) return t('agoNow');
  if(mins < 60) return t('agoMin')(mins);
  const hrs = Math.floor(mins / 60);
  if(hrs < 24) return t('agoHour')(hrs);
  return t('agoDay')(Math.floor(hrs / 24));
}
function fmtDateTime(iso){
  if(!iso) return t('never');
  return formatIraqDateTime(iso,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}
/* ============ Settings (every account) ============
   Appearance, the Order screen's display choices, sounds and notifications,
   all kept on this device. Rozh's tools (PINs, devices, the connection) are
   in Admin. */
function renderAppearanceRow(){
  const dm=darkMode();
  return `<div class="dark-row"><div class="set-head">${setIcon('darkMode')}<span>${esc(t('darkLabel'))}<small>${esc(t('darkHint'))}</small></span></div><div class="pill-seg dark-seg" role="radiogroup" aria-label="${esc(t('darkLabel'))}">${[['off','darkOff'],['on','darkOn'],['auto','darkAuto']].map(([v,k])=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${dm===v}" data-dark="${v}">${esc(t(k))}</button>`).join('')}</div></div>${renderSeeThroughRow()}`;
}
/* Which page the app opens on. */
function renderFirstPageRow(){
  const now = choice('startPage'), pages = navScreens();
  return `<div class="dark-row first-page-row"><div class="set-head">${setIcon('startPage')}<span>${esc(t('startPage'))}<small>${esc(t('startPageHint'))}</small></span></div>
    <select id="firstPage" aria-label="${esc(t('startPage'))}"><option value="auto">${esc(t('startPageAuto'))}</option>${pages.map(v=>`<option value="${v}"${now === v ? ' selected' : ''}>${esc(viewLabel(v))}</option>`).join('')}</select></div>`;
}
/* The Mac app only: the window's blurred background behind the page and sidebar, kept on this Mac (the app
   remembers it; View > Always See-Through is the same switch). */
function renderSeeThroughRow(){
  if(!macShell()) return '';
  return `<label class="check-row preference-row has-ico"><input type="checkbox" id="seeThroughSwitch" ${document.documentElement.classList.contains('see-through') ? 'checked' : ''}>${setIcon('seeThrough')}<span>${esc(t('seeThrough'))}<small>${esc(t('seeThroughHint'))}</small></span></label>`;
}
function currentOutbox(){ return outbox().filter(j=>!j.kind && outboxJobAccount(j)===state.account); }   // orders (kept changes show on their own screens)
function renderPendingSync(){
 const jobs=currentOutbox();
 if(!jobs.length) return '';
 // Orders from a month that has ended can't be saved any more: listed by their own date, marked
 // "Export needed", and never retried. The rest are still being sent.
 const stuck=jobs.filter(j=>j.exportRequired), waiting=jobs.length-stuck.length;
 const when=j=>{ const d=Date.parse(j.body?.date); return Number.isFinite(d) ? formatIraqDateTime(new Date(d), {weekday:'short', day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}) : ''; };
 const stuckList=stuck.length ? `<ul class="sync-stuck">${stuck.map(j=>`<li><span>${esc(when(j))}</span><b>${esc(t('orderExportRequired'))}</b></li>`).join('')}</ul>` : '';
 return `<div class="section-title">${esc(t('pendingSync'))}: ${jobs.length}</div><div class="form-card"><p>${esc(stuck.length ? t('orderExportHint') : t('pendingSyncHint'))}</p>${stuckList}<div class="form-actions">${waiting ? `<button class="btn btn-primary" id="syncRetryBtn">${esc(t('syncRetry'))}</button>` : ''}<button class="btn ${waiting ? 'btn-ghost' : 'btn-primary'}" id="syncExportBtn">${esc(t('syncExport'))}</button>${stuck.length ? `<button class="btn btn-ghost" id="syncDropBtn">${esc(t('orderExportDrop'))}</button>` : ''}</div></div>`;
}
/* App versions look like 2026-10-09.2: compared number by number, so .10 comes after .9. */
function versionCmp(a, b){
  const pa = String(a || '').match(/\d+/g) || [], pb = String(b || '').match(/\d+/g) || [];
  for(let i = 0; i < Math.max(pa.length, pb.length); i++){ const d = (+pa[i] || 0) - (+pb[i] || 0); if(d) return d; }
  return 0;
}
function renderSettings(){
  if(state.account === 'ahmad') return renderRecipeSettings();
  return `<div class="settings-page">${renderPendingSync()}${renderNotifSettings()}${renderFeatureSettings()}${typeof renderStableSettings === 'function' ? renderStableSettings() : ''}${typeof renderRecipeLookSection === 'function' ? renderRecipeLookSection() : ''}${renderHelpSettings()}${renderPrivacySettings()}<div class="app-version">${esc(t('appVersionLine')(ltrPiece(APP_VERSION)))}</div></div>`;
}
/* Help: tell Rozh about a problem (it arrives in Admin, Problems), and the keyboard shortcuts. */
function renderHelpSettings(){
  return `<div class="section-title">${esc(t('settingsHelp'))}</div><div class="form-card settings-rows">
    <button type="button" class="settings-row" id="reportProblemBtn">${setIcon('report')}<span>${esc(t('reportProblem'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>
    <button type="button" class="settings-row" id="tourBtn">${setIcon('tour')}<span>${esc((FILM_TEXT[state.lang] || FILM_TEXT.en).lib)}</span><i class="sheet-chevron" aria-hidden="true"></i></button>
    <button type="button" class="settings-row" id="shortcutsBtn">${setIcon('shortcuts')}<span>${esc(t('keyboardShortcuts'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button></div>`;
}
function openReportProblem(){
  showFormModal({
    title: esc(t('reportProblem')),
    bodyHtml: `<p class="modal-msg">${esc(t('reportProblemHint'))}</p><div class="field"><label for="problemText">${esc(t('reportProblemLabel'))}</label><textarea id="problemText" rows="4" maxlength="500" dir="auto"></textarea></div><p class="field-hint">${esc(t('reportProblemPrivacy'))}</p>`,
    okLabel: t('reportSend'),
    onSubmit: async ()=>{
      const text = document.getElementById('problemText').value.trim();
      if(text.length < 3) return {error:t('reportProblemShort')};
      reportProblem('manual', text);
      const sent = await flushProblems();
      toast(!sent ? t('reportQueued') : isRozha() ? t('reportSavedRozha') : t('reportSent'));
      return {};
    }
  });
}
/* Privacy policy and Sign Out stay at the end of General Settings. */
function renderPrivacySettings(){
  return `<div class="section-title">${esc(t('settingsPrivacy'))}</div><div class="form-card settings-rows">
    ${typeof renderPhoneRow === 'function' ? renderPhoneRow() : ''}
    <a class="settings-link" href="${esc(privacyHref())}">${setIcon('privacy')}<span>${esc(t('privacyPolicy'))}</span><i class="sheet-chevron" aria-hidden="true"></i></a></div>
    <div class="form-card settings-signout-card"><button type="button" class="settings-signout" id="settingsSignOut">${esc(signOutLabel())}</button></div>`;
}
/* ============ Notifications (shown in Settings) ============ */
const reminderTimeLabel = time=>formatStoredIraqTime(time || DEFAULT_REMINDER_TIME);
/* Notifications are this phone's: one switch. On, it gets Rico's messages and the suppliers' reminders. */
function renderNotifSettings(){
  // The Mac app: alerts come from macOS (not the browser). Say whether they are on, and offer Turn on only when off.
  if(macShell()){
    if(macNotifications === null) setTimeout(()=>window.webkit?.messageHandlers?.ricotta?.postMessage('notifications-status'), 0);
    const on = macNotifications === true;
    return `<div class="section-title">${esc(t('settingsGroup_notif'))}</div><div class="form-card"><div class="check-row preference-row has-ico mac-notif-row">${setIcon('notif')}<span>${esc(t('macNotifTitle'))}<small>${esc(macNotifications === null ? t('macNotifChecking') : on ? t('macNotifOn') : t('macNotifOff'))}</small></span>${macNotifications === false ? `<button type="button" class="btn btn-ghost" id="macNotifOn">${esc(t('notifEnable'))}</button>` : on ? `<span class="mac-notif-state">${esc(t('switchOn'))}</span>` : ''}</div></div>`;
  }
  const note = !pushConfigured() ? t('notifNotConfigured') : !pushStatus.supported ? t('notifUnsupported') : '';
  return `<div class="section-title">${esc(t('settingsGroup_notif'))}</div><div class="form-card">${note ? `<div class="notif-sub">${esc(note)}</div>` : `<label class="check-row preference-row has-ico"><input type="checkbox" id="pushSwitch" ${pushStatus.subscribed ? 'checked' : ''}>${setIcon('notif')}<span>${esc(t('notifSwitch'))}<small>${esc(state.account === 'ahmad' && !canOpen('order') ? t('notifSwitchHintRecipes') : t('notifSwitchHint'))}</small></span></label>`}</div>`;
}
/* A redraw that keeps one row exactly where it was on the screen (nothing jumps under the finger). */
function keepRowInPlace(sel, redraw){
  const top = document.querySelector(sel)?.getBoundingClientRect().top;
  redraw();
  const el = document.querySelector(sel);
  if(top != null && el) scrollBox().scrollTop += el.getBoundingClientRect().top - top;
}
/* Switches change only when the switch itself is pressed, not anywhere on its row (Settings and Rico's
   settings). The row's words still name the switch for screen readers. */
document.addEventListener('click', e=>{
  const row = e.target.closest?.('label.preference-row, label.rico-set-row');
  if(row && row.querySelector('input[type=checkbox]') && !e.target.closest('input')) e.preventDefault();
}, true);
// The switch's pressed look follows a press on the switch itself only.
document.addEventListener('pointerdown', e=>{
  const box = e.target.closest?.('.check-row input[type=checkbox]');
  if(!box) return;
  box.classList.add('pressing');
  const done = ()=>{ box.classList.remove('pressing'); ['pointerup', 'pointercancel', 'pointerleave'].forEach(t=>box.removeEventListener(t, done)); };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t=>box.addEventListener(t, done));
}, true);
// When macOS answers (or alerts are turned on), Settings shows the new state where it is.
window.addEventListener('ricotta-mac-notifications', ()=>{ if(state.view === 'settings' && document.querySelector('.mac-notif-row')) keepRowInPlace('.mac-notif-row', render); });
function attachNotifEvents(){
  const mac = document.getElementById('macNotifOn');
  if(mac) mac.onclick = ()=>{ mac.disabled = true; window.webkit?.messageHandlers?.ricotta?.postMessage('enable-rico-notifications'); };
  const box = document.getElementById('pushSwitch');
  if(box) box.onchange = async ()=>{
    box.disabled = true;
    if(!box.checked){ await disablePush(); keepRowInPlace('#pushSwitch', render); return; }
    const res = await enablePush();
    keepRowInPlace('#pushSwitch', render);
    // Turned on: the bell rings twice.
    if(pushStatus.subscribed) document.querySelector('#pushSwitch ~ .set-ico svg')?.animate?.([0,16,-14,10,-6,3,0].map(r=>({transform:`rotate(${r}deg)`})), {duration:800, easing:'cubic-bezier(.25,.1,.25,1)'});
    await showPushEnableResult(res);
  };
}

/* Disables a button while its action runs, so a double tap can't send twice. */
async function withBusy(btn, fn){
  if(!btn || btn.disabled) return;
  btn.disabled = true; btn.classList.add('is-busy'); btn.setAttribute('aria-busy','true');
  try{ return await fn(); } finally { btn.disabled = false; btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); }
}
/* Appearance changes update in place, preserving scroll position. */
function bindAppearance(){
  const first = document.getElementById('firstPage');
  if(first) first.onchange = ()=>{ const v = first.value; lset('firstPage:' + state.account, v); setSetting('startPage', v).then(ok=>{ if(!ok){ first.value = choice('startPage'); selSync(first); lset('firstPage:' + state.account, first.value); } }); };
  const see = document.getElementById('seeThroughSwitch');
  if(see) see.onchange = ()=>{ setSeeThrough(see.checked); tellApp(see.checked ? 'see-through-on' : 'see-through-off'); };
  document.querySelectorAll('[data-dark]').forEach(b=>b.onclick=()=>{
    if(b.dataset.dark === darkMode()) return;
    changeLook(()=>{
      setSetting('darkMode',b.dataset.dark).then(ok=>{ if(!ok) changeLook(()=>{applyPrefs();syncAppearance();}); });applyPrefs();syncAppearance();
      document.querySelectorAll('[data-dark]').forEach(x=>x.setAttribute('aria-checked',String(x.dataset.dark===darkMode())));
    });
  });
}
function attachSettingsEvents(){
 const retry=document.getElementById('syncRetryBtn');
 if(retry) retry.onclick=async()=>{retry.disabled=true;await flushOutbox();await loadData();render();};
 const exp=document.getElementById('syncExportBtn');
 if(exp) exp.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(currentOutbox(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='ricotta-pending-orders.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);exp.dataset.exported='1';};
 // Removing the orders that can't be saved: only after saying it can't be undone (export first).
 const drop=document.getElementById('syncDropBtn');
 if(drop) drop.onclick=async()=>{
   if(!(await showConfirm(esc(t('orderExportDropAsk')), {okLabel:t('orderExportDrop')}))) return;
   exportRequiredOrders().forEach(j=>removeOutboxJob(j.id));
   render();
 };
  bindAppearance();
  attachFeatureSettings();
  addSettingHelpButtons(document.getElementById('mainContent') || document);
  document.getElementById('settingsSignOut').onclick = ()=>doLogout();
  document.getElementById('stablePricesBtn')?.addEventListener('click', openStablePrices);
  document.getElementById('reportProblemBtn').onclick = openReportProblem;
  document.getElementById('shortcutsBtn').onclick = openShortcuts;
  const phoneBtn = document.getElementById('phoneLinkBtn');
  if(phoneBtn){
    phoneBtn.onclick = openPhoneLink;
    // The linked number shows under the row once it is read (only the first time Settings opens).
    if(!phoneState.data) phoneLoad().then(d=>{ const b = document.getElementById('phoneLinkBtn'); if(d?.linked && b){ b.outerHTML = renderPhoneRow(); document.getElementById('phoneLinkBtn').onclick = openPhoneLink; } });
  }
  if(phoneBtn){ phoneBtn.onclick = openPhoneLink; if(!phoneState.data) phoneLoad().then(d=>{ if(d?.linked && state.view === 'settings' && !document.querySelector('#phoneLinkBtn small')) phoneBtn.outerHTML && (phoneBtn.innerHTML = renderPhoneRow().replace(/^<button[^>]*>|<\/button>$/g, '')); }); }
  document.getElementById('tourBtn')?.addEventListener('click', openFilmLibrary);
  attachNotifEvents();
}

boot();

/* ============ Pull to refresh (phones) ============
   At the top of a page, pull down: the page follows with growing resistance and Spark appears above it.
   Let go past the line and Spark turns once while the newest orders, items and suppliers load; then the
   page settles back. On Order the same pull also goes to the other tab (Food or Expenses): a line under
   Spark says where, and the new tab drops in while the app refreshes. Inputs, sheets and the tab bar are
   left alone. */
(function initPullRefresh(){
  const LINE = 72;
  let p = null;
  const spark = ()=>{
    let el = document.getElementById('pullSpark');
    if(!el){ el = document.createElement('div'); el.id = 'pullSpark'; el.className = 'pull-spark'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = typeof ricoFace === 'function' ? ricoFace('happy', 'pull-face') : ''; document.body.appendChild(el); }
    return el;
  };
  const label = ()=>{
    let el = document.getElementById('pullLabel');
    if(!el){ el = document.createElement('div'); el.id = 'pullLabel'; el.className = 'pull-label'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
    return el;
  };
  const otherKind = ()=>orderKind() === 'expense' ? 'food' : 'expense';
  document.addEventListener('touchstart', e=>{
    if(!state.account || !inAppFrame() || e.touches.length !== 1) return;
    const content = document.querySelector('.content');
    if(!content || scrollBox().scrollTop > 0 || refreshBlocked() || e.target.closest('.bottom-stack,.topbar,input,textarea,select,.sel-sheet,.rico-composer,.rico-chips,.rico-drawer,.data-table-scroll')) return;
    p = {y:e.touches[0].clientY, x:e.touches[0].clientX, d:0, content, on:false, kinds:state.view === 'order' && state.items.length > 0};
  }, {passive:true});
  document.addEventListener('touchmove', e=>{
    if(!p) return;
    const dy = e.touches[0].clientY - p.y, dx = e.touches[0].clientX - p.x;
    if(!p.on){
      if(dy < 8 || Math.abs(dx) > dy || scrollBox().scrollTop > 0){ if(Math.abs(dx) > 10 || dy < -4) p = null; return; }
      p.on = true;
    }
    p.d = rubberband(dy, window.innerHeight, .4);
    p.content.style.transform = `translate3d(0,${p.d}px,0)`;
    const s = spark(), k = Math.min(1, p.d / LINE);
    s.style.opacity = String(k); s.style.transform = `translate(-50%, ${p.d * .45}px) scale(${.6 + k * .4}) rotate(${k * 180}deg)`;
    if(p.kinds){
      const l = label(), ready = k >= 1, to = otherKind();
      const text = t(to === 'expense' ? 'pullToExpenses' : 'pullToFood');
      if(l.textContent !== text) l.textContent = text;
      if(ready !== p.ready){ p.ready = ready; l.classList.toggle('ready', ready); l.dataset.to = to; if(ready) haptic('light'); }
      l.style.opacity = ready ? '1' : '0'; l.style.transform = `translate(-50%, ${p.d * .45}px)`;
    }
  }, {passive:true});
  const end = async ()=>{
    if(!p) return;
    const {d, content, on, kinds} = p; p = null;
    if(!on) return;
    const s = spark(), l = document.getElementById('pullLabel'), back = ()=>{
      content.animate?.([{transform:content.style.transform || 'none'}, {transform:'none'}], {duration:420, easing:'cubic-bezier(.32,.72,0,1)'});
      content.style.transform = '';
      s.animate?.([{opacity:s.style.opacity || 1}, {opacity:0}], {duration:240, fill:'forwards'}).finished.then(()=>s.remove(), ()=>s.remove());
      if(l) l.animate?.([{opacity:l.style.opacity || 1}, {opacity:0}], {duration:200, fill:'forwards'}).finished.then(()=>l.remove(), ()=>l.remove());
      else document.getElementById('pullLabel')?.remove();
    };
    if(d < LINE){ back(); return; }
    haptic('light');
    content.style.transform = `translate3d(0,${LINE * .8}px,0)`;
    s.style.transform = `translate(-50%, ${LINE * .36}px) scale(1)`;
    if(l) l.style.transform = `translate(-50%, ${LINE * .36}px)`;
    const turn = s.animate?.([{rotate:'0deg'}, {rotate:'360deg'}], {duration:800, iterations:Infinity, easing:'cubic-bezier(.45,0,.25,1)'});
    const started = performance.now();
    // On Order: the other tab first (it shows straight away), then the refresh fills in anything new.
    if(kinds && state.view === 'order') switchOrderKind(otherKind());
    // A pull is asked for, so it always loads, even right after another load (no 15 second wait).
    try{ await refreshData('live'); }catch(_){ /* the page simply settles back */ }
    await new Promise(r=>setTimeout(r, Math.max(0, 700 - (performance.now() - started))));
    turn?.cancel(); back();
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();

/* Page title strip (Rozh's glass pick 2, 2026-12-16): when the large title scrolls up out of sight, a small
   glass pill with the same title appears at the top; a tap on it scrolls back to the top. */
(function lgTitle(){
  // Light on scroll (Rozh, 2026-12-16: "the new pages lag a bit when u scroll"): each frame reads two boxes
  // and writes to the pill only when something changed, and the pill stays away when there is no room for
  // it beside the top bar (on a phone it ran into the stats and Ask bar).
  let el = null, raf = 0, last = '', settle = 0;
  const check = ()=>{
    raf = 0;
    const h1 = document.querySelector('#app .page-heading h1');
    if(!el){ el = document.createElement('button'); el.type = 'button'; el.className = 'lg-title'; el.setAttribute('aria-hidden', 'true'); el.tabIndex = -1;
      el.onclick = ()=>scrollBox().scrollTo({top:0, behavior:reducedMotion() ? 'auto' : 'smooth'}); document.body.appendChild(el); }
    const busy = document.querySelector('.sel-sheet:not(.out), .modal-overlay:not(.closing), #reportFull, .rico-ghost');
    if(!h1 || busy || state.view === 'assistant'){ el.classList.remove('on'); return; }
    const r = h1.getBoundingClientRect();
    if(r.bottom >= 20){ el.classList.remove('on'); return; }
    // Lines up with the chip row under it (History) or the page's own title (Rozh, 2026-12-16).
    const ref = (document.querySelector('#app .hist-switch .pill-seg-btn, #app .hist-switch > button') || h1).getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const left = Math.round(rtl ? innerWidth - ref.right : ref.left), bar = document.querySelector('.topbar-actions')?.getBoundingClientRect();
    const room = bar?.width ? Math.min(360, Math.round((rtl ? innerWidth - bar.right : bar.left) - left - 10)) : 360;
    // Same top and height as the dollar rate / streak / profile pill beside it (Rozh, 2026-12-17).
    const pill = document.querySelector('.topbar-actions > .tb-glass, .topbar-actions')?.getBoundingClientRect();
    const top = pill?.height ? Math.round(pill.top) : '', tall = pill?.height ? Math.round(pill.height) : '';
    const key = left + '|' + room + '|' + top + '|' + tall + '|' + h1.textContent;
    if(key !== last){
      last = key;
      el.style.top = top === '' ? '' : top + 'px';
      el.style.height = tall === '' ? '' : tall + 'px';
      el.style.setProperty('--lg-left', left + 'px');
      el.style.maxWidth = room + 'px';
      if(el.textContent !== h1.textContent) el.textContent = h1.textContent;
    }
    el.classList.toggle('on', room >= 96);
  };
  // Once more after a page finishes sliding in, so the pill lines up with where things end up.
  const soon = ()=>{ if(!raf) raf = requestAnimationFrame(check); clearTimeout(settle); settle = setTimeout(()=>{ if(!raf) raf = requestAnimationFrame(check); }, 450); };
  document.addEventListener('scroll', soon, true);
  addEventListener('resize', soon);
  new MutationObserver(soon).observe(document.documentElement, {childList:true, subtree:false});
  document.addEventListener('DOMContentLoaded', ()=>{ const app = document.getElementById('app'); if(app) new MutationObserver(soon).observe(app, {childList:true}); soon(); });
})();

/* The sidebar hover pill (Rozh's Navigation Menu idea, 2026-12-21): on a computer a soft pill glides to
   whichever tab the pointer is over, stretching a little on the way, and fades out when the pointer leaves
   the sidebar or rests on the open tab. It replaces each row lighting up on its own. */
(function(){
  let pill = null, shown = false, lastY = null;
  const nav = ()=>document.querySelector('.bottomnav');
  const hide = ()=>{ if(pill){ pill.classList.remove('on'); } shown = false; };
  document.addEventListener('pointerover', e=>{
    if(e.pointerType !== 'mouse' || isPhoneLayout()) return;
    const n = nav(); if(!n || !n.contains(e.target)){ if(shown) hide(); return; }
    const b = e.target.closest('.navbtn');
    if(!b || b.classList.contains('active') || !b.offsetHeight){ hide(); return; }
    if(!pill || !n.contains(pill)){ pill = document.createElement('i'); pill.className = 'nav-hover'; pill.setAttribute('aria-hidden', 'true'); n.prepend(pill); shown = false; }
    const y = b.getBoundingClientRect().top - n.getBoundingClientRect().top + n.scrollTop, h = b.offsetHeight;
    const r = b.getBoundingClientRect(), nr = n.getBoundingClientRect();
    pill.style.setProperty('--hx', (r.left - nr.left) + 'px'); pill.style.setProperty('--hw', r.width + 'px');
    if(!shown){ pill.style.transition = 'none'; pill.style.setProperty('--hy', y + 'px'); pill.style.setProperty('--hh', h + 'px'); void pill.offsetWidth; pill.style.transition = ''; }
    else if(lastY != null && Math.abs(lastY - y) > 2 && !reducedMotion()){
      pill.animate?.([{scale:'1 1'}, {scale:'.97 1.12'}, {scale:'1 1'}], {duration:360, easing:'cubic-bezier(.3,.7,.3,1)'});
    }
    pill.style.setProperty('--hy', y + 'px'); pill.style.setProperty('--hh', h + 'px');
    pill.classList.add('on'); shown = true; lastY = y;
  });
  document.addEventListener('pointerleave', hide);
  document.addEventListener('click', e=>{ if(e.target.closest?.('.bottomnav .navbtn')) hide(); }, true);
})();

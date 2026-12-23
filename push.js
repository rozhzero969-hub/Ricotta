/* Web Push: registers the service worker, subscribes this device, and sends
   and test reminders.

   Works on iOS 16.4+ only when the app is opened from the Home Screen icon.
   Depends on: VAPID_PUBLIC_KEY (config.js), state, t, esc, render, toast
   (app.js), lget/lset/api (storage.js), showAlert/showFormModal (modals.js),
   openAdminPage (admin.js). All are only used at runtime, so load
   order relative to those files doesn't matter. */

const ICON_BELL = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

const PUSH_SW_URL = 'sw.js';
const PUSH_BANNER_SNOOZE_MS = 3*24*60*60*1000;  /* "Not now" hides the banner for 3 days */
const pushStatus = { ready:false, supported:false, ios:false, standalone:false, permission:'default', subscribed:false };

function isIOS(){
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone(){
  return window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}
function pushConfigured(){
  return typeof VAPID_PUBLIC_KEY === 'string' && VAPID_PUBLIC_KEY.length > 20 && !/^PASTE/i.test(VAPID_PUBLIC_KEY);
}
function urlB64ToUint8Array(b64){
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

/* Which banner (if any) the Order screen should show. */
function pushBannerMode(){
  if(!pushStatus.ready || !pushConfigured() || pushStatus.subscribed) return null;
  /* The iPhone app (a WebKit shell) cannot receive web push, and "Add to Home Screen" makes no sense there. */
  if(window.RICOTTA_NATIVE_SHELL === true) return null;
  const snoozed = lget('pushBannerSnoozedAt');
  if(snoozed && Date.now() - snoozed < PUSH_BANNER_SNOOZE_MS) return null;
  if(pushStatus.ios && !pushStatus.standalone) return 'ios';   /* must be added to Home Screen first */
  if(!pushStatus.supported || pushStatus.permission === 'denied') return null;
  return 'enable';
}

/* Waits for the service worker to be active, but never longer than a few
   seconds (so a stuck worker can't freeze the app's start-up). */
function swReady(){
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, rej) => setTimeout(() => rej(new Error('service worker not ready')), 6000))
  ]);
}

/* Reads the current state of this device. Also registers the service worker,
   quietly re-saves an existing subscription so it always exists server-side
   (linked to this device, so reminders can skip logged-out devices), and
   re-creates a subscription the phone has dropped while permission is still on. */
async function initPush(){
  try{
    pushStatus.ios = isIOS();
    pushStatus.standalone = isStandalone();
    pushStatus.supported = ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
    pushStatus.permission = ('Notification' in window) ? Notification.permission : 'denied';
    pushStatus.subscribed = false;
    // Static caching also benefits browsers that cannot receive notifications.
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.register(PUSH_SW_URL) : null;
    if(reg && pushStatus.supported && pushConfigured()){
      let sub = await reg.pushManager.getSubscription();
      if(!sub && Notification.permission === 'granted'){
        try{
          await swReady();
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY)
          });
        }catch(e){ console.error('silent re-subscribe failed', e); }
      }
      pushStatus.subscribed = !!sub && Notification.permission === 'granted';
      if(pushStatus.subscribed && apiSession()) pushStatus.subscribed = await savePushSubscription(sub);
    }
  }catch(e){ console.error('push init failed', e); }
  pushStatus.ready = true;
}

async function savePushSubscription(sub){
  const j = sub.toJSON();
  if(!j.endpoint || !j.keys) return false;
  // The server splits every notification by each device's own language (see
  // send-push), so it needs to know what language this device is on, kept
  // fresh here on every save (e.g. the device switched languages, or is
  // re-subscribing after a reload).
  const lang = (state && state.lang) || lget('lang') || 'en';
  const r = await api('push/subscription', {method:'PUT', body:{
    endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, lang
  }});
  return r.ok;
}

/* Must be called straight from a tap (iOS only shows the permission prompt
   after a user gesture), so requestPermission() is the first await. */
async function enablePush(){
  if(!pushConfigured()) return { ok:false, reason:'notconfigured' };
  if(!pushStatus.supported) return { ok:false, reason:'unsupported' };
  try{
    const perm = await Notification.requestPermission();
    pushStatus.permission = perm;
    if(perm !== 'granted') return { ok:false, reason: perm === 'denied' ? 'denied' : 'dismissed' };
    await navigator.serviceWorker.register(PUSH_SW_URL);
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(!sub) sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY)
    });
    if(!(await savePushSubscription(sub))) return { ok:false, reason:'save' };
    pushStatus.subscribed = true;
    return { ok:true };
  }catch(e){
    console.error('enable push failed', e);
    return { ok:false, reason:'error' };
  }
}
async function disablePush(){
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if(sub){
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      await api('push/subscription', {method:'DELETE', body:{endpoint}});
    }
  }catch(e){ console.error('disable push failed', e); }
  pushStatus.subscribed = false;
}
/* After signing in: make sure this device's subscription is linked to the new session's device. */
async function resyncPush(){
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if(sub && typeof Notification !== 'undefined' && Notification.permission === 'granted') pushStatus.subscribed = await savePushSubscription(sub);
  }catch(e){ /* not fatal */ }
}
/* Before another account is used here: notifications stop for this one, and the other takes them over when it
   opens (the server ties a notification address to one device, and a device to one account). */
async function pushLeave(){
  if(!pushStatus.subscribed) return true;
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    return !sub || (await api('push/subscription', {method:'DELETE', body:{endpoint:sub.endpoint}})).ok;
  }catch(e){ return false; }
}
function snoozePushBanner(){ lset('pushBannerSnoozedAt', Date.now()); }

/* Called right after state.lang changes (see app.js language toggles), so a
   device that switches language starts getting notifications in the new
   language immediately, instead of only after its next re-subscribe. A
   no-op if this device was never subscribed. */
async function updatePushLang(lang){
  // Signed out (e.g. switching language on the PIN screen) the server would
  // answer 401; the language is sent with the subscription at the next sign-in.
  if(!pushStatus.subscribed || !apiSession()) return;
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if(sub) await api('push/lang', {method:'PUT', body:{endpoint:sub.endpoint, lang}});
  }catch(e){ console.error('update push lang failed', e); }
}

/* Shows the right message for a failed enablePush(). */
async function showPushEnableResult(res){
  if(res.ok){ toast(t('notifEnabledMsg')); return; }
  if(res.reason === 'denied') await showAlert(t('notifDeniedMsg'));
  else if(res.reason === 'dismissed') { /* they closed the prompt -- say nothing */ }
  else await showAlert(t('notifFailedMsg'));
}

/* ---------- Sending ----------
   The server checks what this account may send, so no PIN is needed here. */
async function callSendPush(type, extra){
  const r = await api('push/send', {method:'POST', body:{type, ...(extra || {})}});
  return r.ok ? { ok:true, ...(r.data || {}) } : { ok:false, reason: r.status === 0 ? 'network' : 'error' };
}
/* Says what happened to a test / update send. */
async function reportSendResult(res){
  if(!res.ok) await showAlert(t('notifSendFailed'));
  else if(res.sent && res.failed) await showAlert(t('notifPartialMsg')(res.sent, res.failed));
  else if(res.sent) await showAlert(t('notifSentMsg')(res.sent));
  else if(res.failed) await showAlert(t('notifDeliveryFailed'));
  else if(res.skipped) await showAlert(t('notifNoDevicesLoggedOut'));
  else await showAlert(t('notifNoDevices'));
}
/* ---------- Notification taps ---------- */
/* kind: 'supplier' (a supplier's reminder -> Order on that
   supplier's tab), 'assistant' (Rico; his month-end message opens History) and 'security' (a sign-in
   from a new device -> Admin, Security), 'low-stock' (items at their low stock level -> Order),
   'recipe' (a recipe alert -> Recipes), 'minibar' (Ahmad's 3:30 PM nudge -> his Stock tab). */
function handlePushIntent(kind, supplierId, view){
  if(!state.account) return;
  if(kind === 'security'){ if(canOpen('admin')){ goView('admin'); openAdminPage('security'); } return; }
  if(kind === 'assistant'){
    // A direct message from someone (2026-12-15): open Team, where conversations with news are on top.
    if(view === 'messages'){ if(typeof openTeam === 'function'){ if(typeof messagesLoad === 'function') messagesLoad(); openTeam(); } return; }
    ricoRefreshInbox();
    if(view === 'history' && canOpen('history')) goView('history');
    // Someone asked this person to order items: the request waits on top of the Order screen.
    else if(view === 'order' && canOpen('order')){ if(typeof orderRequestsLoad === 'function') orderRequestsLoad(); if(state.view === 'order') render(); else goView('order'); }
    else if(canOpen('assistant')){
      goView('assistant');
      // A message about a supplier that is due: go straight to preparing its order.
      if(supplierId && state.suppliers.some(s => s.id === supplierId)) document.querySelector(`[data-rico-late="${CSS.escape(supplierId)}"]`)?.click();
    }
  }
  // Items at or below their low stock level: the Order screen, where they show yellow.
  else if(kind === 'prices'){ if(!canOpen('stock')) return; stk.tab = 'prices'; if(state.view === 'stock') render(); else goView('stock'); }
  else if(kind === 'low-stock'){ if(canOpen('levels') && state.items.some(i=>i.level?.low)){ if(state.view === 'levels') render(); else goView('levels'); } else if(state.view === 'order') render(); else goView('order'); }
  else if(kind === 'minibar'){ if(!canOpen('minibar')) return; if(state.view === 'minibar') render(); else goView('minibar'); }
  else if(kind === 'recipe'){ if(!canOpen('recipes')) return; if(typeof recipeLoad === 'function') recipeLoad(); if(state.view !== 'recipes') goView('recipes'); }
  else if(kind === 'reminder' || kind === 'supplier'){
    if(kind === 'supplier' && supplierId && state.suppliers.some(s => s.id === supplierId)) state.orderTab = supplierId;
    if(state.view === 'order') render(); else goView('order');
  }
}
if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message', e => e.data?.kind === 'sound' ? playNotify() : handlePushIntent(e.data && e.data.kind, e.data && e.data.supplierId, e.data && e.data.view));
}
/* App launched by tapping a notification while it was closed: sw.js opens
   ./?n=<kind>&s=<supplierId>&v=<view>. */
function handleLaunchIntent(){
  try{
    const p = new URLSearchParams(location.search);
    const kind = p.get('n');
    if(!kind) return;
    history.replaceState(null, '', location.pathname);
    handlePushIntent(kind, p.get('s'), p.get('v'));
  }catch(e){}
}

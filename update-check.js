/* Checks whether a newer version of the app has been deployed, by
   re-fetching config.js from the server (bypassing the cache) every so
   often and comparing its APP_VERSION against the one this page was
   loaded with.

   If there's nothing in progress to lose (empty cart, no send queue open,
   no Rico chat, nothing being typed), the update is applied automatically --
   the page just reloads itself, no tap needed. If there IS something in
   progress, it asks first, so an in-progress order is never wiped out from
   under someone. Once dismissed with "Later" for a given version, it won't
   ask again for that same version.

   It also never acts while any popup is open (for example the add/edit
   supplier or item form), so a half-filled form is never wiped or covered
   -- it simply tries again on the next check.

   hardReload() is also what Rozh's "Refresh" command uses (see app.js,
   Remote commands): it re-downloads every app file first, so the reload
   really does pick up the newest version instead of a cached one.

   Depends on: APP_VERSION (config.js), t() and state (app.js),
   showConfirm (modals.js), GLYPH_UPDATE (icons.js), lset (storage.js). */
const UPDATE_CHECK_INTERVAL_MS = 15000; /* every 15 seconds while on screen (a small file from GitHub Pages, not the server) */
const UPDATE_VERSION_TIMEOUT_MS = 5000;
let updateCheckBusy = false;
let updatePromptOpen = false;
let snoozedVersion = null;

/* Every file the page loads. If you add a new .js/.css file, add it here. */
const APP_FILES = ['boot.js','config.js','icons.js','i18n.js','numbers.js','storage.js','offline.js','reports.js','sounds.js','features.js','rico-plus.js','order-tools-plus.js','charts.js','glow.js','sky.js','voice.js','messages.js','side-glass.js','moments.js','rico-made.js','sign-in.js','reports-plus.js','month-report.js','modals.js','bot-check.js','push.js','rico-workspace.js','assistant.js','rico-people.js','camera.js','qr-play.js','qr-swap.js','rico-play.js','kitchen.js','whats-new.js','supabase/functions/_shared/search.js','supabase/functions/_shared/app-map.js','ordering-tools.js','exports.js','tables.js','supabase/functions/_shared/receipts.js','receipts.js','supabase/functions/_shared/transfers.js','supabase/functions/_shared/stock-link.js','transfers.js','transfer-pages.js','rico-drive.js','stock.js','supabase/functions/_shared/recipe-cost.js','quick-drafts.js','levels.js','films.js','recipes.js','minibar.js','spotlight.js','admin.js','app.js','update-check.js','sw.js','style.css'];

/* Reloads the page and makes sure the newest files are used. Browsers (and
   GitHub Pages) can keep serving cached copies of the scripts for a few
   minutes, so a plain reload can come back on the old version. Fetching each
   file with cache:'reload' overwrites the cached copy first. The current
   order selection is saved so a forced refresh doesn't lose it. */
async function hardReload({onlyIfIdle=false}={}){
  try{ if(state && state.cart) persistCartDraft(); }catch(e){}
  try{
    const page = location.pathname;
    const urls = [page].concat(APP_FILES);
    await Promise.race([
      Promise.all(urls.map(u=>fetch(u, {cache:'reload'}).catch(()=>null))),
      new Promise(r=>setTimeout(r, 5000))   /* never hang on a slow connection */
    ]);
  }catch(e){ /* fall through and reload anyway */ }
  // Prefetch can take seconds. Keep any new work started during that time.
  if(onlyIfIdle && (!cartIsEmpty() || modalIsOpen())) return false;
  location.reload();
  return true;
}

function cartIsEmpty(){
  /* Someone typing a PIN or mid sign-in counts as "in progress" too. */
  try{
    // A Rico chat (it lives only in memory) or text being typed also counts.
    const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.value;
    const chatting = typeof rico !== 'undefined' && (rico.streaming || rico.messages.length);
    return !state.queue && !state.pinBuffer && !state.pinBusy && !Object.values(state.cart).some(q=>q>0) && !typing && !chatting;
  }
  catch(e){ return false; } /* if state isn't ready yet, be conservative and ask */
}

function modalIsOpen(){
  return !!document.querySelector('#modalRoot .modal-overlay:not(.closing), #forceRoot .modal-overlay:not(.closing), .sel-sheet:not(.out)');
}

function escUpdateText(s){
  return String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* Reads the live config.js from the server (as text -- it's never run) and
   returns its APP_VERSION, or null if offline / blocked. */
async function fetchLiveVersion(){
  // A stalled response or response body must not lock out future update checks.
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(), UPDATE_VERSION_TIMEOUT_MS);
  try{
    const res = await fetch(`config.js?_=${Date.now()}`, { cache: 'no-store', signal:controller.signal });
    if(!res.ok) return null;
    const ver = (await res.text()).match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    return ver ? ver[1] : null;
  }catch(e){ return null; }
  finally{ clearTimeout(timeout); }
}

async function checkForUpdate(){
  if(document.visibilityState === 'hidden' || updateCheckBusy || updatePromptOpen || modalIsOpen()) return;   /* never interrupt a half-filled form */
  updateCheckBusy = true;
  try{
    const live = await fetchLiveVersion();
    if(!live || live === APP_VERSION || modalIsOpen()) return;
    if(cartIsEmpty()){ await hardReload({onlyIfIdle:true}); return; }
    if(live === snoozedVersion) return;
    updatePromptOpen = true;
    const ok = await showConfirm(escUpdateText(t('updateReadyMsg')), {
      title: t('updateTitle'), okLabel: t('updateNow'), cancelLabel: t('later'), okClass: 'btn-primary', icon: GLYPH_UPDATE
    });
    updatePromptOpen = false;
    if(ok){ hardReload(); return; }
    snoozedVersion = live;
  }finally{ updateCheckBusy = false; }
}

setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
/* Also check whenever the tab comes back into focus, so a phone that was
   backgrounded picks up an update as soon as it's reopened. */
document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'visible') checkForUpdate();
});

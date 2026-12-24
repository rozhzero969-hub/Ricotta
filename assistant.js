/* Rico -- the in-app AI assistant (the "Rico" tab).
   Talks to POST api/assistant/chat, which streams the reply (see
   supabase/functions/api/assistant.ts). Rico PROPOSES changes: each proposal is
   a card here, and nothing happens until the person taps it; the change is then
   made through the normal API with this person's session. The one exception is
   the WhatsApp TEST: when Rozh asks, Rico sends an order to her own WhatsApp
   himself (History › Rico's orders).
   Every reply carries a mood, which Rico's face and colour show. Rico also
   writes first sometimes (a morning cheer, a thank-you after an order, a
   telling-off when an order is late): those messages come from the server's
   inbox and sit at the top of the chat.
   Each chat is saved to this account on the server (kept 90 days, newest 60), so it can be opened
   again from Chat history, also on the person's other phone. Opening the app starts a new chat.
   Depends on (runtime only): state, t, esc, render, toast, api, apiStream,
   lget, lset, saveRecord, logActivity, unitEn, unitLabel, supplierName,
   persistCartDraft, callSendPush, reportSendResult, showConfirm, goView,
   canOpen, NAV_ICONS. Load before app.js. */

const RICO_HISTORY_SENT = 24;           // messages sent to the server with each question

NAV_ICONS.assistant = ICON_ORB;
const ICON_SHIFT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>`;
const ICON_SEND_UP = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>`;
const ICON_STOP = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/></svg>`;
const ICON_RR_OPEN = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>`;
const ICON_NEW_CHAT = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;

const rico = {
  tools: [],            // tools picked in the message box for the next message (Tools menu or "@name")
  epoch: 0,             // invalidates work from a closed chat or previous sign-in
  chatRequest: 0,
  messages: [],
  streaming: false,
  abort: null,
  inbox: [],           // messages Rico wrote first: {id, kind, mood, en, ku, ar, at, read}
  chatId: null,        // the saved chat these messages belong to (made on the first save)
  chats: null,         // one shared list of both accounts' saved chats {id, account, title, updatedAt}, newest first (null until loaded)
  chatsBusy: false,
  viewing: null,       // the other person's account while one of their chats is open (read only)
  chatTitle: null,     // the chat's name: made by the AI after the first answer, or typed with Rename
  titleManual: false,  // a name typed with Rename (never replaced by the AI's)
  sideSearch: false, sideQuery: '',   // the sidebar's search, while it is open
};

/* Rico is a plain green sparkle everywhere (Rozh's choice, 2026-11-13): no face, no moods, no
   animations. The mood words below are only taken out of older replies that still carry them. */
const RICO_MOODS = ['happy','excited','grateful','calm','thinking','worried','sad','angry'];
/* Rico's face (2026-12-03): a glass orb. The colours are layered gradients in style.css
   (.rico-orb, in the theme's colours); the drawing only adds the light on the glass: a soft shine at the
   top, a bright rim at the bottom and a small glint. */
// Look H (2026-12-08, Rozh's pick): a plain sparkle on a soft green circle instead of the glass orb.
function ricoFace(_mood, cls = ''){ return `<span class="rico-bot rico-plain rico-orb rico-spark rico-g ${cls}" aria-hidden="true">${RICO_MARK}</span>`; }

/* Per account on this device: Rozh turning it on never turns it on for Yunis. Off unless turned on. */
function ricoAutoOrder(){ return !!state.account && !!lget('ricoAutoOrder:' + state.account); }
/* Apple's rule (App Review 5.1.2): before anything goes to an AI service, the person is told where it
   goes and says yes. Asked the first time Rico (or reading a list) is used, kept per person on this
   device, and taken back with the switch in Settings. Not Now simply asks again next time. */
// v2 (ROZH-25): Anthropic (Claude) was added to the services Rico uses, so everyone is asked once more.
const aiConsentKey = ()=>'aiConsent2:' + state.account;
function aiConsented(){ return lget(aiConsentKey()) === true; }
function setAiConsent(on){ lset(aiConsentKey(), on ? true : null); }
async function aiConsent(){
  if(!state.account) return false;
  const context = ricoContext();
  if(aiConsented()) return true;
  const yes = await showConfirm(esc(t('aiBody')), {title:t('aiTitle'), okLabel:t('aiAllow'), cancelLabel:t('aiNotNow'), okClass:'btn-primary'});
  if(!ricoContextCurrent(context)) return false;
  if(yes) setAiConsent(true);
  return yes;
}
/* Signing out forgets the chat and the inbox on this phone. */
function ricoReset(){
  rico.epoch++; rico.chatRequest++;
  rvStop();
  ricoDropDelete();
  ricoStop(); clearTimeout(ricoSaveTimer); ricoSaveTimer = 0;
  rico.messages = []; rico.seen = []; rico.streaming = false; rico.inbox = []; rico.chatId = null; rico.chats = null; rico.chatsBusy = false; rico.chatsFailed = false; rico.viewing = null; rico.viewedId = null;
  rico.chatTitle = null; rico.titleTries = 0; rico.titleManual = false; rico.titleLoaded = false; rico.sideSearch = false; rico.sideQuery = '';
}

/* ---------- Rico's inbox ---------- */
function ricoSetInbox(list){
  rico.inbox = Array.isArray(list) ? list.filter(m=>m.kind!=='overdue') : [];
  if(typeof ricoAutoFillRoutines === 'function') ricoAutoFillRoutines();
  if(window.RICOTTA_MAC_SHELL === true && state.account && apiSession()){
    for(const m of rico.inbox){
      const age = Date.now() - Date.parse(m.at);
      if(!m.read && ['routine','routine_ask','routine_order'].includes(m.kind) && age >= 0 && age < 15*60_000){
        try{ window.webkit?.messageHandlers?.ricotta?.postMessage({kind:'rico-reminder',id:String(m.id),body:String(ricoInboxText(m) || '').slice(0,300)}); }catch{}
      }
    }
  }
}
function ricoUnread(){ return rico.inbox.filter(m=>!m.read).length; }
function ricoInboxText(m){ return (state.lang === 'ku' ? m.ku : state.lang === 'ar' ? m.ar : m.en) || m.en; }
/* Opening Rico reads his messages. */
function ricoMarkInboxRead(){
  if(!ricoUnread()) return;
  rico.inbox.forEach(m=>{ m.read = true; });
  api('assistant/inbox/read', {method:'POST'});
  updateRicoBadge();
}
/* Picks up new messages from Rico while the app is open (every few minutes,
   and when the app comes back to the front). */
async function ricoRefreshInbox(){
  if(!state.account || !canOpen('assistant')) return;   // Rico is off for this person
  const session = apiSession()?.token;
  const r = await api('assistant/inbox');
  if(!session || apiSession()?.token !== session || !r.ok || !Array.isArray(r.data)) return;
  const before = rico.inbox.map(m=>m.id+':'+m.read).join(), known = new Set(rico.inbox.map(m=>m.id));
  ricoSetInbox(r.data);
  // Something new from Rico: the notification sound (the Mac app's own reminders already have theirs).
  const native = window.RICOTTA_MAC_SHELL === true ? ['routine','routine_ask','routine_order'] : [];
  const fresh = rico.inbox.filter(m=>!m.read && !known.has(m.id) && !native.includes(m.kind));
  if(fresh.length) fresh.every(m=>m.kind === 'prices') ? playSmall('price') : playNotify();
  if(rico.inbox.map(m=>m.id+':'+m.read).join() === before) return;
  if(state.view === 'assistant'){ render(); ricoMarkInboxRead(); } else updateRicoBadge();
}
setInterval(()=>{ if(document.visibilityState === 'visible' || window.RICOTTA_MAC_SHELL === true) ricoRefreshInbox(); }, window.RICOTTA_MAC_SHELL === true ? 60_000 : 180_000);
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState === 'visible') ricoRefreshInbox(); });

/* ---------- Late orders (same rule as the server's push alert) ---------- */
function erbilNow(){
  const p = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const g = k=>p.find(x=>x.type===k).value;
  const date = `${g('year')}-${g('month')}-${g('day')}`;
  return {date, minutes:+g('hour')*60 + +g('minute'), weekday:new Date(date+'T12:00:00Z').getUTCDay()};
}
/* The Baghdad calendar day of a time, as YYYY-MM-DD. It runs for every order on several screens, so it
   uses the one shared formatter (BAGHDAD_DAY): creating formatters is slow on phones. */
const BAGHDAD_DAY = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'});
function erbilDate(iso){ return BAGHDAD_DAY.format(new Date(iso)); }
/* ---------- Rendering ---------- */
function ricoGreeting(){
  const h = +new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baghdad',hour:'2-digit',hourCycle:'h23'}).format(new Date());
  const part = h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  return t('ricoGreeting')(part, accountLabel(state.account));
}
/* Rico's screen (2026-11-14), like a chat app: on a computer his own sidebar replaces the app's tabs
   (back to the app, New chat, search, the chats by day, Rico settings at the foot); the chat is on the
   right. On a phone the header has Chats, New chat and a settings button, and the chats open as a sheet. */
function renderAssistant(){
  const head = `<header class="rico-head">
      ${ricoFace('', 'rico-md')}
      <div class="rico-head-text">
        <div class="rico-name">${esc(t('ricoName'))}</div>
        <div class="rico-who">${esc(t('ricoTalkingWith')(accountLabel(state.account)))}</div>
      </div>
      <div class="rico-head-title" dir="auto">${esc(ricoHeadTitle())}</div>
      <div class="rico-head-actions">
        ${shiftModes().length ? `<button type="button" class="rico-head-btn" data-shift-open>${ICON_SHIFT}<span>${esc(shiftName(0))}</span></button>` : ''}
        <button type="button" class="rico-head-btn" id="ricoHistBtn">${NAV_ICONS.history}<span>${esc(t('ricoChats'))}</span></button>
        <button type="button" class="rico-head-btn" id="ricoNewBtn" ${rico.messages.length?'':'disabled'}>${ICON_NEW_CHAT}<span>${esc(t('ricoNewChat'))}</span></button>
        <button type="button" class="rico-head-btn icon" data-rico-settings-open aria-label="${esc(t('ricoSettings'))}" title="${esc(t('ricoSettings'))}">${ICON_RS_GEAR}</button>
      </div>
    </header>`;
  const thread = rico.messages.length
    ? rico.messages.map((m,i)=>ricoTimeDivider(rico.messages[i-1], m) + renderRicoMessage(m,i)).join('')
    : renderRicoIntro();
  // Someone else's chat (Rozh, 2026-12-15): a quiet card with their photo and an eye, nothing to press.
  const viewing = rico.viewing ? `<div class="rico-viewing" role="status"><span class="rv-av" data-pav="${esc(rico.viewing)}" aria-hidden="true">${typeof avatarInner === 'function' ? avatarInner(rico.viewing) : esc(accountLabel(rico.viewing).charAt(0))}</span><span class="rv-tx"><strong>${esc(t('ricoViewTitle')(accountLabel(rico.viewing)))}</strong><small>${esc(t('ricoViewSub'))}</small></span><span class="rv-chip">${ICON_EYE_RO}<span>${esc(t('ricoViewChip'))}</span></span></div>` : '';
  const empty = !rico.messages.length;
  return `<div class="rico-page${empty ? ' empty' : ''}${rico.temp ? ' temp' : ''}"><div class="rico-main">${head}${viewing}<div class="rico-thread${rico.viewing ? ' read-only' : ''}" id="ricoThread" aria-live="polite">${thread}</div></div></div>`;
}
/* The open chat's name, shown above it on a computer (like a chat app). */
function ricoHeadTitle(){
  const id = rico.viewedId || rico.chatId, c = id && rico.chats?.find(x=>x.id === id);
  return (!rico.viewing && rico.chatTitle) || (c && c.title) || ricoChatTitle() || t('ricoNewChat');
}
/* Gemini's bar on a phone, like ChatGPT's (2026-11-15): it takes the app's top bar's place while Gemini is
   open. A round Chats button on the reading side, Rico's name (or the open chat's) in a small pill that opens
   his settings, and a round New chat button. It lives in the shell, next to the app's own top bar. */
const ICON_RT_MENU = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M4.5 8.5h15M4.5 15.5h9"/></svg>`;
const ICON_RT_DOWN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>`;
function renderRicoTopbar(){
  const title = rico.messages.length || rico.viewing ? ricoHeadTitle() : t('ricoName');
  // Opened from the small chat: a button back to it, with the same room kept on the other side so the name stays centred.
  const min = ricoCanMinimize();
  return `<header class="topbar rico-topbar" id="ricoTopbar">
      <button type="button" class="rico-round rt-menu" data-rt-chats aria-label="${esc(t('ricoChats'))}" title="${esc(t('ricoChats'))}">${ICON_RT_MENU}</button>${min ? '<span class="rico-round rt-room" aria-hidden="true"></span>' : ''}
      <button type="button" class="rico-pill" data-rt-settings aria-label="${esc(t('ricoSettings'))}" title="${esc(t('ricoSettings'))}"><span class="rico-pill-ic">${ricoFace('', 'rico-pill-orb')}</span><span class="rico-pill-name" dir="auto">${esc(title)}</span><span class="rico-pill-down">${ICON_RT_DOWN}</span></button>
      ${min ? `<button type="button" class="rico-round" data-rico-min aria-label="${esc(t('ricoMinimize'))}" title="${esc(t('ricoMinimize'))}">${ICON_MINIMIZE}</button>` : ''}<button type="button" class="rico-round" data-rt-new aria-label="${esc(t('ricoNewChat'))}" title="${esc(t('ricoNewChat'))}" ${rico.messages.length ? '' : 'disabled'}>${ICON_NEW_CHAT}</button>
    </header>`;
}
function syncRicoTopbar(){
  const app = document.getElementById('app'), old = document.getElementById('ricoTopbar');
  if(!app || !state.account || state.view !== 'assistant'){ old?.remove(); rico.drawerClose?.(); return; }
  if(rico.drawerClose) ricoDrawerShade(app);
  const tmp = document.createElement('div'); tmp.innerHTML = renderRicoTopbar();
  const bar = tmp.firstElementChild;
  if(old){ bar.classList.toggle('scrolled', old.classList.contains('scrolled')); old.replaceWith(bar); }
  else{ const top = app.querySelector('.topbar'); if(top) top.after(bar); else app.insertBefore(bar, app.firstChild); }
  bar.querySelector('[data-rt-chats]').onclick = ()=>ricoOpenDrawer();
  bar.querySelector('[data-rt-settings]').onclick = openRicoSettings;
  bar.querySelector('[data-rt-new]').onclick = ()=>ricoNewChat();
}
/* Gemini's side menu on a phone, like ChatGPT's (2026-11-15): the two-line button slides the whole screen
   aside and shows the menu under it. His name and Search on top, Rico settings and Scheduled, then the
   chats as plain lines (pinned ones first), and at the foot your account and New chat. A tap on the screen
   beside it, a swipe back or Escape closes it. */
const ICON_RD_SCHEDULED = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12.5" r="7.5"/><path d="M12 8.5v4.2l2.8 1.7"/><path d="M8.5 2.8h7"/></svg>`;
/* Chats in the order the lists show them: pinned ones first (each group newest first). */
/* Whose chats the lists show (Rozh, 2026-12-15): everyone's, only mine, or one person's. Only people who can
   see other people's chats get the picker; it is kept on this device. */
function ricoChatWho(){
  const who = rico.chatWho ?? lget('ricoChatWho') ?? 'all';
  if(who === 'all' || who === 'mine') return who;
  return rico.chats?.some(c=>c.account === who) ? who : 'all';
}
function ricoChatsShown(){
  const who = ricoChatWho(), list = rico.chats || [];
  if(who === 'all') return list;
  if(who === 'mine') return list.filter(c=>!c.account || c.account === state.account);
  return list.filter(c=>c.account === who);
}
function ricoWhoPicker(){
  const others = [...new Set((rico.chats || []).map(c=>c.account).filter(a=>a && a !== state.account))];
  if(!others.length) return '';
  const who = ricoChatWho(), choices = [['all',t('ricoChatAll')],['mine',t('ricoChatMine')],...others.map(a=>[a,accountLabel(a)])];
  return `<div class="rico-set-label">${esc(t('ricoChatWho'))}</div>
    <div class="rico-set-group chat-people" role="group" aria-label="${esc(t('ricoChatWho'))}">${choices.map(([v,name])=>`
      <button type="button" data-rico-who="${esc(v)}" aria-pressed="${v === who}">
        <span class="chat-face" aria-hidden="true">${v === 'all' ? ICON_SIDEBAR : avatarInner(v === 'mine' ? state.account : v)}</span>
        <bdi>${esc(name)}</bdi>${ICON_CHECK}</button>`).join('')}</div>`;
}
function ricoChatGroups(list){ return {pinned:list.filter(c=>c.pinned), rest:list.filter(c=>!c.pinned)}; }
const ICON_RD_NEW = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V12"/><path d="M17.6 3.9a1.9 1.9 0 0 1 2.7 2.7L12.6 14.3l-3.4.7.7-3.4Z"/></svg>`;
const RD_RECENT = 12;
const ICON_EYE_RO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>`;
const ICON_LOCK_RO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>`;
function ricoDrawerRows(){
  if(!rico.chats) return rico.chatsFailed ? `<p class="rd-empty">${esc(t('loadFailed'))}</p>` : loadingLines(5);
  const q = (rico.drawerQuery || '').trim().toLocaleLowerCase();
  const all = ricoChatsShown().filter(c=>!q || String(c.title || '').toLocaleLowerCase().includes(q));
  const list = [...all.filter(c=>c.pinned), ...all.filter(c=>!c.pinned)].slice(0, q ? 60 : RD_RECENT + all.filter(c=>c.pinned).length);
  if(!list.length) return `<p class="rd-empty">${esc(q ? t('rrNoMatch') : t('ricoNoChatsYet'))}</p>`;
  const row = c=>{
    const on = c.id === rico.chatId || c.id === rico.viewedId, other = c.account && c.account !== state.account;
    return `<button type="button" class="rd-chat${on ? ' on' : ''}" data-side-open="${esc(c.id)}"${on ? ' aria-current="true"' : ''}><span dir="auto">${esc(c.title || t('ricoUntitled'))}</span>${other ? `<small>${esc(accountLabel(c.account))}</small>` : ''}</button>`;
  };
  const g = ricoChatGroups(list);
  return (g.pinned.length ? `<div class="rd-label">${esc(t('ricoPinned'))}</div>${g.pinned.map(row).join('')}${g.rest.length ? `<div class="rd-label">${esc(t('ricoChats'))}</div>` : ''}` : '')
    + g.rest.map(row).join('') + (!q && all.length > RD_RECENT ? `<button type="button" class="rd-all" data-rd-all>${esc(t('inboxSeeAll')(all.length))}</button>` : '');
}
/* The dimmed screen beside the open menu: a tap on it closes the menu. Put back if a redraw dropped it. */
function ricoDrawerShade(app){
  let shade = app.querySelector(':scope > .rd-shade');
  if(shade) return shade;
  shade = document.createElement('div');
  shade.className = 'rd-shade'; shade.setAttribute('aria-hidden', 'true');
  shade.onclick = e=>{ e.preventDefault(); e.stopPropagation(); rico.drawerClose?.(); };
  if(rico.drawerSwipe) shade.addEventListener('pointerdown', rico.drawerSwipe, {passive:true});
  app.appendChild(shade);
  return shade;
}
function ricoOpenDrawer(){
  if(document.getElementById('ricoDrawer')) return;
  const app = document.getElementById('app');
  if(!app) return;
  closeSelSheet?.();
  document.activeElement?.blur?.();
  rico.drawerQuery = '';
  const wrap = document.createElement('div');
  wrap.id = 'ricoDrawer'; wrap.className = 'rico-drawer';
  wrap.innerHTML = `<nav class="rd-panel" role="dialog" aria-modal="true" aria-label="${esc(t('ricoChats'))}">
      <div class="rd-head"><span class="rd-title">${esc(t('ricoName'))}</span><button type="button" class="rico-round" data-rd-find aria-label="${esc(t('ricoSearchChats'))}" title="${esc(t('ricoSearchChats'))}">${ICON_RS_SEARCH}</button></div>
      <label class="rd-search" hidden>${ICON_RS_SEARCH}<input type="search" autocorrect="off" autocapitalize="off" spellcheck="false" data-rd-search placeholder="${esc(t('ricoSearchChats'))}" aria-label="${esc(t('ricoSearchChats'))}" autocomplete="off"></label>
      <div class="rd-menu">
        <button type="button" class="rd-item" data-rd-settings>${ICON_RS_GEAR}<span>${esc(t('ricoSettings'))}</span></button>
        <button type="button" class="rd-item" data-rd-scheduled>${ICON_RD_SCHEDULED}<span>${esc(t('schedTitle'))}</span></button>
        ${shiftModes().length ? `<button type="button" class="rd-item" data-rd-shift>${ICON_SHIFT}<span>${esc(shiftName(0))}</span></button>` : ''}
      </div>
      <div class="rd-list" id="rdList">${ricoDrawerRows()}</div>
      <div class="rd-foot"><button type="button" class="rd-me" data-rd-me data-pav="${esc(state.account)}" aria-label="${esc(t('accountMenu')(accountLabel(state.account)))}">${typeof avatarInner === 'function' ? avatarInner(state.account) : esc(accountInitial())}</button><button type="button" class="rd-new" data-rd-new>${ICON_RD_NEW}<span>${esc(t('ricoNewChat'))}</span></button></div>
    </nav>`;
  document.body.appendChild(wrap);
  const shade = ricoDrawerShade(app);
  const html = document.documentElement, list = wrap.querySelector('#rdList');
  const bind = ()=>{
    attachRicoChatRows(list);
    list.querySelectorAll('[data-side-open]').forEach(row=>{ row.onclick = ()=>{ close(); ricoOpenChat(row.dataset.sideOpen); }; });
    const all = list.querySelector('[data-rd-all]'); if(all) all.onclick = ()=>{ close(); ricoOpenHistory(); };
  };
  const paint = ()=>{ if(wrap.isConnected){ list.innerHTML = ricoDrawerRows(); bind(); } };
  bind();
  if(!rico.chats) ricoLoadChats().then(paint);
  // The page and the light behind it move as one.
  const slide = v=>{ app.style.transform = v; const sky = document.querySelector('body>.page-sky'); if(sky) sky.style.transform = v; };
  let closed = false;
  const onKey = e=>{ if(e.key === 'Escape' && !document.getElementById('ctxLayer')){ e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  function close(){
    if(closed) return; closed = true;
    document.removeEventListener('keydown', onKey, true);
    html.classList.remove('rico-drawer-open');
    rico.drawerClose = null;
    const done = ()=>{ wrap.remove(); document.querySelector('.rd-shade')?.remove(); slide(''); html.classList.remove('rico-drawer-on'); };
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 360);
  }
  document.addEventListener('keydown', onKey, true);
  rico.drawerClose = close;
  wrap.querySelector('[data-rd-settings]').onclick = ()=>{ close(); openRicoSettings(); };
  wrap.querySelector('[data-rd-scheduled]').onclick = e=>{ const at = e.currentTarget.getBoundingClientRect(); close(); openRicoScheduled(at); };
  const rdShift = wrap.querySelector('[data-rd-shift]'); if(rdShift) rdShift.onclick = ()=>{ close(); openShiftWorkspace(); };
  wrap.querySelector('[data-rd-new]').onclick = ()=>{ close(); ricoNewChat(); };
  wrap.querySelector('[data-rd-me]').onclick = ()=>{ close(); openAccountSheet(); };
  const box = wrap.querySelector('.rd-search'), input = wrap.querySelector('[data-rd-search]');
  wrap.querySelector('[data-rd-find]').onclick = ()=>{ box.hidden = !box.hidden; if(!box.hidden) input.focus(); else { input.value = ''; rico.drawerQuery = ''; paint(); } };
  input.oninput = ()=>{ rico.drawerQuery = input.value; paint(); };
  // A swipe back toward the menu's side closes it, following the finger.
  let sw = null;
  const width = ()=>wrap.querySelector('.rd-panel').getBoundingClientRect().width;
  const startSwipe = e=>{ if(e.pointerType === 'mouse') return; sw = {x:e.clientX, y:e.clientY, id:e.pointerId, dx:0, on:false}; };
  const moveSwipe = e=>{
    if(!sw || e.pointerId !== sw.id) return;
    const dir = isRtl() ? 1 : -1, dx = (e.clientX - sw.x) * dir, dy = e.clientY - sw.y;
    if(!sw.on){ if(Math.abs(dx) < 10) return; if(Math.abs(dy) > Math.abs(dx) || dx < 0){ sw = null; return; } sw.on = true; html.classList.add('rico-drawer-drag'); }
    sw.dx = Math.max(0, dx);
    slide(`translate3d(${-dir * Math.max(0, width() - sw.dx)}px,0,0)`);
  };
  const endSwipe = e=>{
    if(!sw || e.pointerId !== sw.id) return;
    const s = sw; sw = null;
    html.classList.remove('rico-drawer-drag');
    if(!s.on) return;
    slide('');
    if(s.dx > width() * .3) close();
  };
  rico.drawerSwipe = startSwipe;
  [wrap, shade].forEach(el=>{ el.addEventListener('pointerdown', startSwipe, {passive:true}); });
  document.addEventListener('pointermove', moveSwipe, {passive:true});
  ['pointerup', 'pointercancel'].forEach(type=>document.addEventListener(type, endSwipe));
  const off = ()=>{ document.removeEventListener('pointermove', moveSwipe); ['pointerup', 'pointercancel'].forEach(type=>document.removeEventListener(type, endSwipe)); };
  const obs = new MutationObserver(()=>{ if(!wrap.isConnected){ off(); obs.disconnect(); } });
  obs.observe(document.body, {childList:true});
  html.classList.add('rico-drawer-on');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ if(!closed){ html.classList.add('rico-drawer-open'); wrap.querySelector('[data-rd-settings]')?.focus({preventScroll:true}); } }));
  haptic?.('light');
}
/* The chat's name and New chat follow the chat (the computer's header and the phone's bar). */
function ricoRefreshHead(){
  if(state.view !== 'assistant') return;
  const h = document.querySelector('.rico-head-title'); if(h) h.textContent = ricoHeadTitle();
  if(rico.messages.length) document.getElementById('ricoNewBtn')?.removeAttribute('disabled');
  syncRicoTopbar();
}
/* Leaving Rico on a computer: back to the screen it was opened from. */
function ricoLeave(){
  const back = state.ricoBack && state.ricoBack !== 'assistant' && canOpen(state.ricoBack) ? state.ricoBack : (state.tabs.find(v=>v !== 'assistant') || 'order');
  goView(back);
}
const ICON_RS_SEARCH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>`;
/* Rico's sidebar on a computer: the back arrow and the name, the hide button, New chat and Search as
   small rows, the chats as plain one-line rows, and a small gear at the foot for Rico settings. It lives in
   the shell (see syncRicoSide), not inside the page. Phones use the Chats sheet. */
const ICON_RS_BACK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>`;
const ICON_RS_GEAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>`;
/* The chats as rows (shared by the sidebar and its search). */
function ricoSideRows(){
  if(!rico.chats) return rico.chatsFailed ? `<p class="rico-side-empty">${esc(t('loadFailed'))}</p>` : loadingLines(4);
  const q = (rico.sideQuery || '').trim().toLocaleLowerCase();
  // Search looks through every chat, then the first 60 matches are shown.
  const list = ricoChatsShown().filter(c=>!q || String(c.title || '').toLocaleLowerCase().includes(q)).slice(0, 60);
  if(!list.length) return `<p class="rico-side-empty">${esc(q ? t('rrNoMatch') : t('ricoNoChatsYet'))}</p>`;
  const row = c=>{
    const on = c.id === rico.chatId || c.id === rico.viewedId, other = c.account && c.account !== state.account;
    return `<button type="button" class="rico-side-chat${on ? ' on' : ''}" data-side-open="${esc(c.id)}"${on ? ' aria-current="true"' : ''}><span dir="auto">${esc(c.title || t('ricoUntitled'))}</span>${other ? `<small>${esc(accountLabel(c.account))}</small>` : ''}</button>`;
  };
  const g = ricoChatGroups(list);
  return (g.pinned.length ? `<div class="rico-side-label">${esc(t('ricoPinned'))}</div>${g.pinned.map(row).join('')}` : '')
    + (g.rest.length ? `<div class="rico-side-label">${esc(t('ricoChats'))}</div>${g.rest.map(row).join('')}` : '');
}
function renderRicoSide(){
  return `<aside class="rico-side" id="ricoSide" aria-label="${esc(t('ricoChats'))}">
      <div class="g-side-head${rico.sideSearch ? ' finding' : ''}">
        ${rico.sideSearch
          // Search takes the place of the head (Rozh, 2026-12-15): one field where the search button was, and a round close.
          ? `<label class="g-side-find">${ICON_RS_SEARCH}<input type="search" autocorrect="off" autocapitalize="off" spellcheck="false" data-side-search value="${esc(rico.sideQuery || '')}" placeholder="${esc(t('ricoSearchChats'))}" aria-label="${esc(t('ricoSearchChats'))}" autocomplete="off" enterkeyhint="search"></label>
        <button type="button" class="g-side-ic g-side-find-x" data-side-find-close aria-label="${esc(t('cancel'))}" title="${esc(t('cancel'))}">${ICON_CLOSE_SM}</button>`
          : `<button type="button" class="rico-back g-side-brand" data-rico-leave aria-label="${esc(t('ricoBack'))}" title="${esc(t('ricoBack'))}">${ICON_RS_BACK}${gspark()}<span>Rico</span></button>
        <button type="button" class="g-side-ic" data-side-find aria-label="${esc(t('ricoSearchChats'))}" title="${esc(t('ricoSearchChats'))}">${ICON_RS_SEARCH}</button>
        <button type="button" class="side-toggle g-side-ic" data-side-toggle aria-label="${esc(t('sideHide'))}" title="${esc(t('sideHide'))}">${ICON_SIDEBAR}</button>`}
      </div>
      <div class="rico-side-actions">
        <button type="button" class="rico-side-item${rico.messages.length || rico.viewing ? '' : ' on'}" data-side-new>${ICON_G_NEW}<span>${esc(t('ricoNewChat'))}</span></button>
        <button type="button" class="rico-side-item" data-side-scheduled>${ICON_RD_SCHEDULED}<span>${esc(t('schedTitle'))}</span></button>
        ${shiftModes().length ? `<button type="button" class="rico-side-item" data-side-shift>${ICON_SHIFT}<span>${esc(shiftName(0))}</span></button>` : ''}
      </div>
      <div class="rico-side-list" id="ricoSideList">${ricoSideRows()}</div>
      <div class="rico-side-foot">
        <button type="button" class="rico-side-me" data-side-me aria-label="${esc(t('accountMenu')(accountLabel(state.account)))}"><span class="rico-side-avatar" data-pav="${esc(state.account)}" aria-hidden="true">${typeof avatarInner === 'function' ? avatarInner(state.account) : esc(accountInitial())}</span><span class="rico-side-name" dir="auto">${esc(accountLabel(state.account))}</span></button>
        <button type="button" class="rico-gear" data-rico-settings-open aria-label="${esc(t('ricoSettings'))}" title="${esc(t('ricoSettings'))}">${ICON_RS_GEAR}</button>
      </div>
    </aside>`;
}
/* Puts Rico's sidebar in the shell while Rico is open (and takes it away after), keeping its scroll. */
function syncRicoSide(){
  const app = document.getElementById('app'), old = document.getElementById('ricoSide');
  if(!app || !state.account || state.view !== 'assistant'){ old?.remove(); return; }
  const top = old?.querySelector('.rico-side-list')?.scrollTop || 0, typing = document.activeElement?.matches?.('[data-side-search]');
  const tmp = document.createElement('div'); tmp.innerHTML = renderRicoSide();
  const side = tmp.firstElementChild;
  if(old) old.replaceWith(side); else app.insertBefore(side, app.firstChild);   // first in reading and Tab order
  side.querySelector('.rico-side-list').scrollTop = top; sideGlass.sync();
  if(typing){ const i = side.querySelector('[data-side-search]'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }
  attachRicoSideEvents(side);
}
function attachRicoSideEvents(side){
  side.querySelector('[data-side-new]').onclick = ()=>ricoNewChat();
  const leave = side.querySelector('[data-rico-leave]'); if(leave) leave.onclick = ricoLeave;
  const findClose = side.querySelector('[data-side-find-close]');
  if(findClose) findClose.onclick = ()=>{ rico.sideSearch = false; rico.sideQuery = ''; syncRicoSide(); document.querySelector('#ricoSide [data-side-find]')?.focus(); };
  side.querySelector('[data-rico-settings-open]').onclick = openRicoSettings;
  side.querySelector('[data-side-scheduled]').onclick = e=>openRicoScheduled(e.currentTarget);
  const shift = side.querySelector('[data-side-shift]'); if(shift) shift.onclick = ()=>openShiftWorkspace();
  side.querySelector('[data-side-me]').onclick = ()=>openAccountSheet();
  const find = side.querySelector('[data-side-find]');
  if(find) find.onclick = ()=>{ rico.sideSearch = true; syncRicoSide(); document.querySelector('#ricoSide [data-side-search]')?.focus(); };
  const input = side.querySelector('[data-side-search]');
  if(input){
    input.oninput = ()=>{ rico.sideQuery = input.value; const list = side.querySelector('#ricoSideList'); list.innerHTML = ricoSideRows(); attachRicoChatRows(list); };
    input.onkeydown = e=>{ if(e.key === 'Escape'){ rico.sideSearch = false; rico.sideQuery = ''; syncRicoSide(); } };
    input.onblur = e=>{ if(e.relatedTarget?.closest?.('[data-side-find-close]')) return; if(!input.value.trim()) setTimeout(()=>{ if(rico.sideSearch && !rico.sideQuery && !document.activeElement?.matches?.('[data-side-search]')){ rico.sideSearch = false; syncRicoSide(); } }, 150); };
  }
  attachRicoChatRows(side);
}
/* A chat row opens the chat; right-click (computer) or a long press (phone) opens Rename and Delete. */
function attachRicoChatRows(root){
  root.querySelectorAll('[data-side-open], [data-hist-open]').forEach(row=>{
    const id = row.dataset.sideOpen || row.dataset.histOpen;
    let timer = 0, held = false, x = 0, y = 0;
    const stop = ()=>{ clearTimeout(timer); document.removeEventListener('pointermove', move); };
    const move = e=>{ if(Math.abs(e.clientX - x) > 8 || Math.abs(e.clientY - y) > 8) stop(); };
    row.addEventListener('pointerdown', e=>{
      if(e.button > 0 || e.pointerType === 'mouse') return;
      held = false; x = e.clientX; y = e.clientY;
      timer = setTimeout(()=>{ held = true; stop(); openRicoChatMenu(id, row); }, 480);
      document.addEventListener('pointermove', move, {passive:true});
    });
    ['pointerup', 'pointercancel'].forEach(type=>row.addEventListener(type, stop));
    row.addEventListener('contextmenu', e=>{ e.preventDefault(); if(!held) openRicoChatMenu(id, row, e); });
    row.addEventListener('click', e=>{ if(held){ e.preventDefault(); e.stopImmediatePropagation(); held = false; } }, true);
    if(row.dataset.sideOpen) row.onclick = ()=>ricoOpenChat(id);
  });
}
function openRicoChatMenu(id, row, e){
  const c = rico.chats?.find(x=>x.id === id);
  if(!c) return;
  closeContextMenu();
  haptic('medium');
  const mine = !c.account || c.account === state.account || isRozha();
  if(!mine) return;   // someone else's chat: nothing to rename or delete (the server refuses it too)
  // The keyboard's Menu key gives no pointer position: the menu then opens at the row.
  const at = e && (e.clientX || e.clientY) ? e : null;
  const rect = row.getBoundingClientRect(), W = 220, H = 3 * 44;
  const left = at ? Math.min(at.clientX, innerWidth - W - 12) : Math.min(Math.max(12, rect.left), innerWidth - W - 12);
  const top = at ? Math.min(at.clientY, innerHeight - H - 12) : (rect.bottom + 8 + H < innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - 8 - H));
  const layer = document.createElement('div');
  layer.id = 'ctxLayer'; layer.className = 'ctx-layer rico-chat-ctx';
  layer.innerHTML = `<div class="ctx-scrim"></div><div class="ctx-menu small" role="menu" style="top:${top}px;left:${left}px;width:${W}px">
      <button type="button" role="menuitem" data-ctx="pin"><span>${esc(c.pinned ? t('ricoUnpin') : t('ricoPin'))}</span>${ICON_PIN}</button>
      <button type="button" role="menuitem" data-ctx="rename"><span>${esc(t('ricoRename'))}</span>${ICON_EDIT}</button>
      <button type="button" role="menuitem" class="danger" data-ctx="delete"><span>${esc(t('delete'))}</span>${ICON_DELETE}</button></div>`;
  document.body.appendChild(layer);
  layer.querySelector('.ctx-scrim').onclick = closeContextMenu;
  layer.querySelector('.ctx-scrim').oncontextmenu = ev=>{ ev.preventDefault(); closeContextMenu(); };
  layer.addEventListener('keydown', ev=>{ if(ev.key === 'Escape') closeContextMenu(); });
  layer.querySelector('[data-ctx]')?.focus({preventScroll:true});
  // The phone's Chats sheet and side menu close first: the rename box must not open behind them, and a
  // stray tap after Delete must not land on something under the menu (2026-11-17).
  layer.querySelectorAll('[data-ctx]').forEach(b=>b.onclick = ()=>{
    closeContextMenu();
    if(b.dataset.ctx === 'pin') return ricoPinChat(id, !c.pinned);
    if(document.getElementById('ricoHistSheet')) closeSelSheet();
    if(document.getElementById('ricoDrawer')) rico.drawerClose?.();
    b.dataset.ctx === 'rename' ? ricoRenameChat(id) : ricoDeleteChat(id);
  });
}
/* Pins a chat to the top of the lists (or takes it off). Shown at once; put back if the server refuses. */
async function ricoPinChat(id, pinned){
  const c = rico.chats?.find(x=>x.id === id); if(!c) return;
  c.pinned = pinned; ricoRepaintChats();
  const r = await api('rico-chats/' + id + '/pin', {method:'PUT', body:{pinned}});
  if(!r.ok){ c.pinned = !pinned; ricoRepaintChats(); toast(t('saveFailed'), 'warn'); return; }
  toast(pinned ? t('ricoPinnedDone') : t('ricoUnpinnedDone'));
}
/* The open lists of chats (computer sidebar, phone menu) draw again after a change. */
function ricoRepaintChats(){
  if(state.view === 'assistant') syncRicoSide();
  const list = document.getElementById('rdList');
  if(list){ list.innerHTML = ricoDrawerRows(); attachRicoChatRows(list); list.querySelectorAll('[data-side-open]').forEach(row=>{ row.onclick = ()=>{ rico.drawerClose?.(); ricoOpenChat(row.dataset.sideOpen); }; }); }
}
function ricoRenameChat(id){
  const c = rico.chats?.find(x=>x.id === id); if(!c) return;
  showFormModal({
    title: esc(t('ricoRename')),
    bodyHtml: `<div class="field"><label for="ricoChatName">${esc(t('ricoChatName'))}</label><input id="ricoChatName" maxlength="80" dir="auto" autocomplete="off" value="${esc(c.title || '')}"></div>`,
    onSubmit: async ()=>{
      const title = document.getElementById('ricoChatName').value.trim();
      if(!title) return {error:t('ricoChatName')};
      const r = await api('rico-chats/' + id + '/title', {method:'PUT', body:{title}});
      if(!r.ok) return {error:t('saveFailed')};
      c.title = title;
      if(r.data?.updatedAt){ c.updatedAt = r.data.updatedAt; rico.chats.sort(ricoRecentFirst); }
      if(rico.chatId === id){ rico.chatTitle = title; rico.titleManual = true; rico.titleLoaded = false; }
      if(state.view === 'assistant'){ syncRicoSide(); ricoRefreshHead(); }
      return {};
    }
  });
  requestAnimationFrame(()=>{ const i = document.getElementById('ricoChatName'); i?.focus(); i?.select(); });
}
/* Deletes one chat at once, from the menu (the phone's side menu or Chats sheet, or the computer's
   sidebar), with no question first: it leaves the list straight away and a short message offers Undo.
   The server is told when that time is over (counted by the clock, so a short switch to another app
   keeps the Undo, and coming back shows it again), so Undo truly brings the chat back as it was, with
   its name, pin and messages. A pending delete belongs to the session it was made in: signing out or in
   again, or another account, never deletes it with a different session (it is simply not deleted). If
   the app is closed meanwhile, it is remembered on this phone and deleted at the next start with that
   same session. */
let ricoPendingDelete = null;
const RICO_UNDO_MS = 4800, RICO_LEFT_KEY = 'ricoDeleteLeft';
const ricoSessionToken = ()=>(typeof apiSession === 'function' ? apiSession()?.token : null) || null;
function ricoDeleteChat(id){
  if(!id) return;
  ricoFlushDelete();   // an earlier one goes now
  const list = rico.chats || [], at = list.findIndex(c=>c.id === id), chat = list[at] || null;
  // What was on screen, if this chat was the one open (put back by Undo, unless a new chat began since).
  const open = (rico.chatId === id || rico.viewedId === id) && !rico.streaming ? {chatId:rico.chatId, chatTitle:rico.chatTitle, titleTries:rico.titleTries, titleManual:rico.titleManual, titleLoaded:rico.titleLoaded,
    viewing:rico.viewing, viewedId:rico.viewedId, messages:rico.messages} : null;
  if(rico.chatId === id || rico.viewedId === id){ clearTimeout(ricoSaveTimer); ricoSaveTimer = 0; }
  rico.chats = list.filter(c=>c.id !== id);
  if(rico.chatId === id){ rico.chatId = null; rico.chatTitle = null; rico.titleTries = 0; rico.titleManual = false; if(rico.messages.length && !rico.streaming && !rico.viewing) rico.messages = []; }
  if(rico.viewing && id === rico.viewedId){ rico.viewing = null; rico.viewedId = null; rico.messages = []; }
  const pending = {id, chat, at, open, account:state.account, token:ricoSessionToken(), until:Date.now() + RICO_UNDO_MS};
  ricoPendingDelete = pending;
  ricoLeftSave(pending);
  ricoDeleteTimer(pending);
  ricoAfterChatsChange();
  ricoUndoToast(pending);
  return true;
}
function ricoDeleteTimer(pending){
  clearTimeout(pending.timer);
  pending.timer = setTimeout(()=>{ if(ricoPendingDelete === pending) ricoFlushDelete(); }, Math.max(0, pending.until - Date.now()) + 200);
}
function ricoUndoToast(pending){
  const left = pending.until - Date.now();
  if(left > 300) toast(t('ricoChatDeleted'), 'ok', {undo:()=>ricoUndoDelete(pending), ms:left});
}
function ricoLeftSave(pending){ try{ lset(RICO_LEFT_KEY, pending ? {id:pending.id, account:pending.account, token:pending.token} : null); }catch{ /* storage full or blocked */ } }
function ricoUndoDelete(pending){
  if(ricoPendingDelete !== pending) return;
  clearTimeout(pending.timer); ricoPendingDelete = null; ricoLeftSave(null);
  if(pending.account !== state.account) return;
  if(pending.chat && rico.chats && !rico.chats.some(c=>c.id === pending.id)) rico.chats.splice(Math.min(Math.max(pending.at, 0), rico.chats.length), 0, pending.chat);
  // The open chat comes back only if nothing new was started meanwhile.
  if(pending.open && !rico.streaming && !rico.chatId && !rico.viewing && !rico.messages.length) Object.assign(rico, pending.open);
  ricoAfterChatsChange();
}
/* The pending delete is still this session's: the same account and the same sign-in. */
const ricoDeleteOwned = p=>!!p && p.account === state.account && !!p.token && p.token === ricoSessionToken();
/* Signing out (or another sign-in): a delete still waiting for its Undo time is dropped, never sent with
   the next session. Sign Out itself sends it first (doLogout). */
function ricoDropDelete(){
  const p = ricoPendingDelete;
  if(p){ clearTimeout(p.timer); ricoPendingDelete = null; }
  ricoLeftSave(null);
}
/* The server deletes it now: when the Undo time is over, before another delete, or before Sign Out.
   If that fails, the chat comes back in the list. keepalive: the page is closing. */
async function ricoFlushDelete({keepalive = false} = {}){
  const pending = ricoPendingDelete;
  if(!pending) return;
  clearTimeout(pending.timer); ricoPendingDelete = null; ricoLeftSave(null);
  if(!ricoDeleteOwned(pending)) return;   // signed out or in again meanwhile: nothing is deleted with another session
  const r = await api('rico-chats/' + pending.id, {method:'DELETE', keepalive});
  if(r.ok || pending.account !== state.account) return;
  if(pending.chat && rico.chats && !rico.chats.some(c=>c.id === pending.id)) rico.chats.splice(Math.min(pending.at, rico.chats.length), 0, pending.chat);
  ricoAfterChatsChange();
  toast(t('saveFailed'), 'error');
}
/* Coming back to the app: a delete whose time ran out while away goes now; one still in its time shows
   its Undo again for what is left. */
document.addEventListener('visibilitychange', ()=>{
  const p = ricoPendingDelete;
  if(!p || document.visibilityState !== 'visible') return;
  if(Date.now() >= p.until) ricoFlushDelete();
  else { ricoDeleteTimer(p); ricoUndoToast(p); }
});
/* Closing the page for good (not kept in the back-forward cache): the delete is sent on its way. */
addEventListener('pagehide', e=>{ if(!e.persisted) ricoFlushDelete({keepalive:true}); });
/* A delete left over from an app that was closed during its Undo time: sent at the next start, only with
   the same account and sign-in it was made with. */
async function ricoFlushLeftDelete(){
  let left = null;
  try{ left = lget(RICO_LEFT_KEY); }catch{ return; }
  if(!left?.id || ricoPendingDelete?.id === left.id) return;
  ricoLeftSave(null);
  if(!ricoDeleteOwned(left)) return;
  const r = await api('rico-chats/' + left.id, {method:'DELETE'});
  if(r.ok && rico.chats) rico.chats = rico.chats.filter(c=>c.id !== left.id);
}
function ricoAfterChatsChange(){
  ricoRepaintChats();
  if(state.view === 'assistant') render();
}
/* Letting Rico fill the order on this device: asked once when turned on. */
async function ricoSetAuto(on){
  if(on && !(await showConfirm(t('ricoAutoOrderConfirm'), {okLabel:t('ricoAllow'), okClass:'btn-primary'}))){ render(); return; }
  lset('ricoAutoOrder:' + state.account, on || null);
  toast(on ? t('ricoAutoOn') : t('ricoAutoOff'));
  render();
}
/* Rico's settings open only from his own tab: the header on a phone, the sidebar on a computer. */
function openRicoSettings(){
  // Redrawn 2026-12-24 (Rozh: the old one was confusing): Rico at the top, how he talks shown as real little
  // answers, a few plain rows, and his work on receipts and transfers on a page of its own.
  const ico = (bg, d)=>`<i class="set-ico" style="background:${bg}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></i>`;
  const sw = (icon, attr, on, label, hint)=>`<label class="rico-side-row rico-set-row">${setIcon(icon)}<span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span><input type="checkbox" role="switch" ${attr} ${on ? 'checked' : ''}></label>`;
  // Filling the order and Rico's button on the Order screen are for whoever has the Order screen (not Ahmad).
  const order = canOpen('order'), chat = canOpen('assistant'), work = isRozha() && canOpen('receipts');
  const styles = CHOICES.ricoStyle.map(v=>`<label class="rico-style-opt"><input type="radio" name="ricoStyle" value="${v}" ${ricoStyle() === v ? 'checked' : ''}><span><b>${esc(t('style_' + v))}</b><q dir="auto">${esc(t('rsSay')[v])}</q></span></label>`).join('');
  const {el, close} = openKitchenSheet('rico-set-sheet', `
    <header class="rico-settings-bar"><button type="button" class="icon-btn sheet-x rs2-back" data-set-back hidden aria-label="${esc(t('pfBack'))}" title="${esc(t('pfBack'))}">${ICON_BACK}</button><h1>${esc(t('ricoSettings'))}</h1>
      <button type="button" class="icon-btn sheet-x" data-set-done aria-label="${esc(t('olClose'))}" title="${esc(t('olClose'))}">${ICON_CLOSE_SM}</button></header>
    <div class="rico-settings-body"><div class="rico-settings-grid" data-set-page="main">
      <section class="rs2-hero"><span class="rs2-mark" aria-hidden="true">${RICO_MARK}</span><div><b>${esc(t('ricoName'))}</b><p>${esc(t('rsHello')(accountLabel(state.account)))}</p></div></section>
      ${chat ? `<div class="rico-set-label" id="ricoStyleLabel">${esc(t('styleLabel'))}</div>
      <div class="rico-style" role="radiogroup" aria-labelledby="ricoStyleLabel">${styles}</div>
      <div class="rico-set-label">${esc(t('rsHelp'))}</div>
      <div class="rico-set-group">
        ${order ? sw('ricoAutoOrder', 'data-set-auto', ricoAutoOrder(), t('ricoAutoOrderLabel'), t('rsAutoShort')) : ''}
        ${sw('soundRico', 'data-feature="soundRico"', featureOn('soundRico'), t('feat_soundRico'), t('feat_soundRico_hint'))}
        ${sw('ai', 'data-set-ai', aiConsented(), t('aiSettingLabel'), t('rsAiShort'))}
        <button type="button" class="rico-side-row rico-set-row" data-set-memory>${ico('#AF52DE', '<path d="M12 5.500a3 3 0 0 0-5.800-1A3.200 3.200 0 0 0 4 9.500a3.400 3.400 0 0 0 .6 5.300A3.200 3.200 0 0 0 9 19a3 3 0 0 0 3-2.500zM12 5.500a3 3 0 0 1 5.800-1A3.200 3.200 0 0 1 20 9.500a3.400 3.400 0 0 1-.6 5.300A3.200 3.200 0 0 1 15 19a3 3 0 0 1-3-2.500z"/>')}<span>${esc(t('memoryTitle'))}<small>${esc(t('rsMemoryShort'))}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>
        ${work ? `<button type="button" class="rico-side-row rico-set-row" data-set-work>${setIcon('ricoMac')}<span>${esc(t('rsWork'))}<small>${esc(t('rsWorkShort'))}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>` : ''}
      </div>` : ''}
      <div class="rico-set-label">${esc(t('snSetGroup'))}</div>
      <div class="rico-set-group">${renderNotesSetting()}</div>
      ${chat ? `<div data-set-people>${ricoWhoPicker()}</div>` : ''}
    </div>
    ${work ? '<div class="rico-settings-grid" data-set-page="work" hidden><div class="rico-helper-settings"></div></div>' : ''}</div>`, t('ricoSettings'), {returnFocus:document.activeElement});
  const done = el.querySelector('[data-set-done]');
  done.onclick = ()=>close();
  done.focus({preventScroll:true, focusVisible:false});
  const page = name=>{
    const next = el.querySelector(`[data-set-page="${name}"]`), now = el.querySelector('[data-set-page]:not([hidden])'); if(!next || next === now) return;
    now.hidden = true; next.hidden = false; el.querySelector('.rico-settings-body').scrollTop = 0;
    el.querySelector('[data-set-back]').hidden = name === 'main';
    el.querySelector('.rico-settings-bar h1').textContent = t(name === 'main' ? 'ricoSettings' : 'rsWork');
    if(!reducedMotion()) next.animate([{opacity:0, transform:`translateX(${(name === 'main' ? -26 : 26) * (isRtl() ? -1 : 1)}px)`}, {opacity:1, transform:'none'}], {duration:300, easing:'cubic-bezier(.32,.72,0,1)'});
  };
  el._page = page;
  el.querySelector('[data-set-back]').onclick = ()=>{ page('main'); el.querySelector('[data-set-work]')?.focus({preventScroll:true, focusVisible:false}); };
  el.querySelector('[data-set-work]')?.addEventListener('click', ()=>{ page('work'); el.querySelector('[data-set-back]').focus({preventScroll:true, focusVisible:false}); });
  attachFeatureSwitches(el);
  refreshRicoHelperSettings();
  if(!chat) return;
  const people = el.querySelector('[data-set-people]');
  if(!rico.chats) ricoLoadChats();
  people.onclick = e=>{
    const sel = e.target.closest('[data-rico-who]');
    if(!sel) return;
    rico.chatWho = sel.dataset.ricoWho;
    lset('ricoChatWho', rico.chatWho === 'all' ? null : rico.chatWho);
    people.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed', String(b === sel)));
    ricoRepaintChats();
  };
  const auto = el.querySelector('[data-set-auto]');
  if(auto) auto.onchange = e=>{ const on = e.currentTarget.checked; close(); ricoSetAuto(on); };
  el.querySelector('[data-set-memory]').onclick = ()=>{ close(); openRicoMemory(); };
  el.querySelectorAll('input[name=ricoStyle]').forEach(r=>r.onchange = ()=>setSetting('ricoStyle', r.value));
  // Turning the AI on asks first, in a box that must not sit behind this sheet: the sheet closes.
  el.querySelector('[data-set-ai]').onchange = async e=>{ const box = e.currentTarget; if(!box.checked){ setAiConsent(false); return; } close(); await aiConsent(); };
}
/* A small date and time line where a chat starts, a new day begins, or after a half-hour pause. */
function ricoTimeDivider(prev, m){
  if(!m.ts) return '';
  if(prev && prev.ts && erbilDate(prev.ts) === erbilDate(m.ts) && m.ts - prev.ts < 30*60000) return '';
  return `<div class="rico-time"><span>${esc(dayLabel(m.ts))} · ${esc(formatIraqDateTime(m.ts,{hour:'numeric',minute:'2-digit'}))}</span></div>`;
}
/* A scheduled question: asked in a new chat with one tap. */
function ricoAskScheduled(id){
  const m = rico.inbox.find(x=>String(x.id) === String(id));
  if(!m || !m.question) return;
  if(rico.messages.length && !rico.streaming) ricoNewChat();
  ricoAsk(m.question);
}
/* Rico's first questions are different for each account (2026-11-17): Rozh runs the business (what is
   due, spending, prices, invoices, stock, problems), Yunis orders (today's order, what is low, what is
   late), Ahmad runs the minibar (recipes, costs, prices to sell at, his stock) and never orders. Each
   list keeps only what that person can open. [quick action, question, icon] */
function ricoStarterChips(){
  const q = t('ricoChips');
  if(!canOpen('order') && canOpen('recipes'))
    return [['', q.mbLow, 'reports'], ['', q.mbUp, 'price'], ['', q.mbSell, 'add'], ['', q.mbNoPrice, 'check'], ['', q.mbDaily, 'late'], ...(canOpen('minibar') ? [['', q.mbStock, 'stock']] : [])];
  const receipts = canOpen('receipts'), stock = canOpen('transfers') || canOpen('stock');
  const past = canOpen('history');
  const shift = [
    ...(receipts && past ? [['', t('ricoDeliveryStart'), 'check']] : []),
    ['', t('ricoQuoteStart'), 'price'],
  ];
  if(isRozha()) return [
    ...shift,

    ...(receipts ? [['', q.ownSpend, 'reports'], ['', q.ownPrices, 'price'], ['', q.ownInvoices, 'history']] : []),
    ...(stock ? [['', q.ownLow, 'stock']] : []),
    ...(receipts || stock ? [['', q.ownNeeds, 'needs']] : []),
    ['', q.ownCheck, 'check'],
    // Without Receipts or Stock (an older set-up) her list still has the day's order.
    ...(!receipts && !stock && past ? [['prepare_order', q.ordPrepare, 'order'], ['check_order', q.ordCheck, 'check']] : []),
  ];
  return [
    ...shift,
    ...(past ? [['prepare_order', q.ordPrepare, 'order']] : []),

    ['', q.ordLow, 'stock'],
    ...(past ? [['check_order', q.ordCheck, 'check'], ['last_order', q.ordLast, 'history']] : []),

    ...(canDo('catalog') ? [['add_item', q.ordAdd, 'add']] : []),
  ];
}
/* "How can I help you today?" with the one word in the theme's colour. */
function ricoHowHelp(){
  const [a, word, b] = t('ricoHowHelp');
  return `${esc(a)}<em>${esc(word)}</em>${esc(b)}`;
}
let ricoHomeAt = 0;
function renderRicoIntro(){
  // A greeting and role-specific quick questions, with icons kept separate from the labels.
  const list = ricoStarterChips();
  const sub = !canOpen('order') && canOpen('recipes') ? t('ricoIntroSubRecipes') : isRozha() ? t('ricoIntroSub') : t('ricoIntroSubOrders');
  // Rico look (2026-12-08, Rozh's picks): the rainbow sparkle and "Hello, Ahmad" in the middle, the
  // message box with a gradient edge, a Chat / Scheduled switch, then the questions as plain lines.
  void sub;
  // Rico home (2026-12-10, Rozh's Option 1 "Quiet list"): the mark, a greeting, one line saying how many
  // things need this person, then the short list itself (messages from people, order requests, late
  // orders, Rico's newest note), the message box, and a few quiet questions under it.
  const quiet = !rico.temp && typeof renderRicoQuiet === 'function';
  // The entrance plays once when the home opens, never again when the same screen is drawn again.
  const enter = Date.now() - ricoHomeAt > 4000; ricoHomeAt = Date.now();
  return `<div class="rico-intro g-intro q-intro${enter ? ' q-enter' : ''}">
    <div class="rico-hello g-hello q-hello">${rico.temp ? `<span class="g-hero q-mark g-temp-mark">${ICON_TEMP_BIG}</span><h2 class="g-temp-t">${esc(t('ricoTempChat'))}</h2><p class="g-temp-s">${esc(t('ricoTempSub'))}</p><span class="g-temp-pill">${ICON_LOCK_RO}<span>${esc(t('ricoTempPill'))}</span></span>` : `<span class="g-hero q-mark">${gspark()}</span>`}${rico.temp ? '' : `<h2 class="g-hi q-hi">${esc(ricoGreeting())}</h2><p class="q-sub" id="ricoQuietSub">${esc(quiet ? ricoQuietSub() : '')}</p>`}</div>
    ${quiet ? `<div class="q-wrap" id="ricoQuiet">${renderRicoQuiet()}</div>` : ''}
    <div class="rico-comp-spot" id="ricoCompSpot"></div>
    <div class="rico-chips g-chips q-chips at-start" id="ricoChips">${list.map(([action, text, icon])=>`<button type="button" class="rico-chip" data-rico-ask="${esc(text)}"${action ? ` data-rico-action="${action}"` : ''}><span class="rico-chip-ic ic-${icon}" aria-hidden="true">${RICO_TILE_ICONS[icon] || ''}</span><span class="rico-chip-label" dir="auto">${esc(text)}</span></button>`).join('')}</div>
  </div>`;
}
/* The questions fade out at the edge that has more to scroll to (and not at an edge that has none). */
function attachRicoChips(){
  if(typeof attachRicoQuiet === 'function') attachRicoQuiet();
  const box = document.getElementById('ricoChips');
  if(!box) return;
  const edges = ()=>{ box.classList.toggle('at-start', box.scrollTop < 4); box.classList.toggle('at-end', box.scrollTop + box.clientHeight >= box.scrollHeight - 4); };
  box.addEventListener('scroll', edges, {passive:true});
  requestAnimationFrame(edges);
}
const RICO_TILE_ICON = d=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const RICO_TILE_ICONS = {
  stock: RICO_TILE_ICON('<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/>'),
  needs: RICO_TILE_ICON('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5M12 16h.01"/>'),
  price: RICO_TILE_ICON('<path d="M4 17l6-6 4 4 6-7"/><path d="M15 8h5v5"/>'),
  order: RICO_TILE_ICON('<path d="M6 6h15l-2 8H8z"/><path d="M6 6L5 3H3"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'),
  reports: RICO_TILE_ICON('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
  late: RICO_TILE_ICON('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  check: RICO_TILE_ICON('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  history: RICO_TILE_ICON('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>'),
  add: RICO_TILE_ICON('<path d="M12 5v14M5 12h14"/>'),
};
function renderRicoMessage(m, i){
  if(m.role === 'user'){
    // A photo sent with the message: its small picture while this chat is open; a reopened chat only
    // says a photo was there (the photo itself is never kept).
    const photo = m.photoThumb && /^data:image\/jpeg;base64,/.test(m.photoThumb)
      ? `<div class="rico-photo"><img src="${esc(m.photoThumb)}" alt="${esc(t('ricoPhotoLabel'))}"></div>`
      : m.photo ? `<span class="rico-photo-tag">${ICON_CAMERA}${esc(t('ricoPhotoLabel'))}</span>` : '';
    // The tools picked for this message: one quiet line over the bubble, not pills beside it (2026-12-04).
    const used = (Array.isArray(m.tools) ? m.tools : []).map(id=>ricoToolById(id)).filter(Boolean);
    const tools = used.length ? `<div class="rico-msg-tools"><span class="sr-only">${esc(t('ricoToolsUsed'))}: </span>${used.map(x=>`<span class="rico-msg-tool">${x.icon}<span dir="auto">${esc(x.name())}</span></span>`).join('')}</div>` : '';
    return `<div class="rico-msg me" id="rico-m-${i}">${photo}${tools}<div class="rico-bubble" dir="auto">${esc(m.text)}</div><small class="rico-read" data-rico-read="${i}">${esc(ricoReadLine(i))}</small></div>`;
  }
  // While the words are still coming in, only the part already shown is drawn (ricoPace below).
  const pacing = ricoPacing(m), live = m.streaming || pacing;
  const making = pacing && ricoMade.waiting(m);
  const body = m.text && !(pacing && !m._show && !making) ? (pacing ? ricoShown(m) : ricoFormat(m.streaming ? ricoPartial(m.text) : m.text)) : '';
  const steps = m.steps || [];
  // While Rico works (Rozh's video, 2026-12-21): a small grid of dots, what it is doing now with a light
  // sweeping across the words, and the steps before it rising and fading out above. Once the answer starts
  // it folds into "Thought for 7s", which opens to show the steps again.
  // Under it, his thoughts and lookups line by line, fading at the edges (Rozh's video, 2026-12-22).
  const log = ricoThoughts(m), thinking = m.streaming && !m.stepsDone && (steps.length || !m.text);
  const phase = n=>`animation-delay:-${Date.now() % n}ms`;
  const typing = thinking ? `<div class="rico-think" role="status"><div class="rico-think-head"><span class="rico-dotgrid" aria-hidden="true">${[0,1,2,3,4,5,6,7,8].map(k=>`<i style="--k:${k};${phase(1400)}"></i>`).join('')}</span><span class="rico-shimmer" style="${phase(2000)}">${esc(ricoStatusLabel(m.statusKey || 'thinking'))}</span></div>${log.length ? `<div class="rico-think-log"><div>${log.map(x=>`<p dir="auto">${esc(x)}</p>`).join('')}</div></div>` : ''}</div>` : '';
  // Once the answer starts it folds into "Thought for 7s" (an older chat: the number of steps).
  const thought = m.thinkMs ? t('ricoThought')(Math.max(1, Math.round(m.thinkMs / 1000))) : [t('ricoWorkedSteps')(log.length), ''];
  const stepsHtml = !log.length || thinking ? '' : `<details class="rico-thought" data-rico-steps="${i}" ${m.stepsOpen?'open':''}><summary><b>${esc(thought[0])}</b> <span>${esc(thought[1])}</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="rico-thought-log" tabindex="0">${log.map(x=>`<p dir="auto">${esc(x)}</p>`).join('')}</div></details>`;
  const err = m.error ? `<div class="rico-error">${esc(ricoErrorText(m.error))}${m.error==='not_configured' && isRozha() ? ` <button class="rico-link" data-rico-settings>${esc(t('ricoOpenSettings'))}</button>` : ''}${!rico.viewing && ricoRetryExchange(rico.messages, i) ? ` <button class="rico-link" data-rico-retry="${i}">${esc(t('retry'))}</button>` : ''}</div>` : '';
  const status = m.streaming && m.text && m.statusKey && m.stepsDone ? `<div class="rico-status-line"><i></i>${esc(ricoStatusLabel(m.statusKey))}</div>` : '';
  // A card comes after the words before it, and once it is there it stays.
  const cards = (m.proposals||[]).filter(p=>!pacing || ricoCardsIn.has(p)).map(p=>{ ricoCardsIn.add(p); return renderRicoProposal(p, i); }).join('');
  const picker = m.picker ? renderRicoSupplierPicker(m.picker, i) : '';
  return `<div class="rico-msg bot${live?' streaming':''}${m.held?' held':''}" id="rico-m-${i}">
    ${ricoFace('', 'rico-sm')}
    <div class="rico-col">
      ${stepsHtml}${typing}${body ? `<div class="rico-bubble" dir="auto"><div class="rico-text">${body}</div></div>` : ''}${body && !live && !m.error ? `<div class="rico-response-actions"><button type="button" data-rico-copy="${i}" aria-label="${esc(t('ricoCopyReply'))}" title="${esc(t('ricoCopyReply'))}">${ICON_COPY}</button></div>` : ''}${status}${picker}${cards}${renderRicoReceipt(m, i)}${ricoNext(m, i, live)}${err}
    </div>
  </div>`;
}
/* A small sheet of paper for a file Rico offers: a folded corner and a few lines, squares for Excel. */
const ricoPaper = f=>`<svg class="rico-paper" viewBox="0 0 40 50" aria-hidden="true"><path class="p" d="M5 1h21l13 13v31a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4Z"/><path class="f" d="M26 1v9a4 4 0 0 0 4 4h9Z"/>${f === 'excel' ? '<path class="l" d="M9 23h22v17H9zM9 31.500h22M20 23v17"/>' : f === 'photos' ? '<path class="l" d="M9 24h22v16H9zm0 13 7-7 5 5 4-3 6 5"/>' : '<path class="l" d="M9 23h22M9 30h22M9 37h13"/>'}</svg>`;
/* What Rico thought and looked up, in order, as short lines: his own words where the AI gives them, and the
   name of each lookup. An older chat has only the lookups. */
function ricoNext(m, i, live){
  if(live || m.error || rico.viewing || i !== rico.messages.length - 1 || !Array.isArray(m.next) || !m.next.length) return '';
  return `<div class="rico-next" role="group" aria-label="${esc(t('ricoNextLabel'))}">${m.next.map(q=>`<button type="button" data-rico-ask="${esc(q)}" dir="auto">${esc(q)}</button>`).join('')}</div>`;
}
function ricoThoughts(m){
  if(!Array.isArray(m.log)) return (m.steps || []).map(ricoStatusLabel);
  return m.log.flatMap(x=>x.s ? [ricoStatusLabel(x.s)] : String(x.t || '').split(/\n+/).map(line=>line.replace(/[*#`]+/g, '').replace(/^\s*[-•]\s+/, '').replace(/\s*\u2014\s*/g, ', ').replace(/([a-z])_(?=[a-z])/g, '$1 ').trim()).filter(Boolean));
}
/* Under your message: Seen, once Rico has it, and Seen, once someone else opened this chat (Rozh, 2026-12-22). */
function ricoReadLine(i){
  const m = rico.messages[i], last = rico.messages.findLastIndex(x=>x.role === 'user'), out = [];
  if(i === last && !rico.messages[i + 1]?.picker){
    const reply = rico.messages[i + 1], at = m.readAt || (reply && !reply.streaming && !reply.error ? reply.ts : 0);
    out.push(at ? t('dmSeen') : reply?.streaming ? t('dmSent') : '');
  }
  if(!rico.viewing) for(const s of rico.seen || []){
    const upTo = Math.min(s.count, rico.messages.length);
    if(rico.messages.slice(0, upTo).findLastIndex(x=>x.role === 'user') === i) out.push(t('ricoSeenBy')(accountLabel(s.by)));
  }
  return out.filter(Boolean).join(' · ');
}
function ricoPaintReads(){
  document.querySelectorAll('[data-rico-read]').forEach(el=>{ const line = rico.messages[+el.dataset.ricoRead] ? ricoReadLine(+el.dataset.ricoRead) : ''; if(el.textContent !== line){ el.textContent = line; if(line !== t('dmSent')){ el.classList.remove('seen-in'); void el.offsetWidth; el.classList.add('seen-in'); } } });
}
async function ricoSeenLoad(){
  const id = rico.chatId, account = state.account;
  if(!id || rico.viewing || !canOpen('assistant') || !document.querySelector('[data-rico-read]')) return;
  const r = await api('rico-chats/' + encodeURIComponent(id) + '/seen', {quiet:true});
  if(!r.ok || !Array.isArray(r.data?.seen) || rico.chatId !== id || state.account !== account) return;
  rico.seen = r.data.seen; ricoPaintReads();
}
function renderRicoSupplierPicker(picker, i){
  if(picker.chosen) return '';
  const selected = new Set(picker.selectedIds || []);
  return `<div class="rico-supplier-picker" data-rico-picker="${i}">
    <button class="btn btn-primary rico-scope-all" data-rico-scope-all="${i}">${t('ricoAllSuppliers')}</button>
    <div class="rico-picker-list">${state.suppliers.map(s=>`<label class="rico-picker-row"><input type="checkbox" data-rico-scope-check="${i}" value="${esc(s.id)}" ${selected.has(s.id)?'checked':''}><span>${esc(s.name)}</span></label>`).join('')}</div>
    <button class="btn btn-ghost rico-scope-selected" data-rico-scope-selected="${i}" ${selected.size?'':'disabled'}>${t('ricoPrepareSelected')(selected.size)}</button>
  </div>`;
}
function ricoStatusLabel(key){
  const map = t('ricoStatus');
  return map[key] || map.thinking;
}
function ricoErrorText(code){
  const map = t('ricoErrors');
  return map[code] || map.failed;
}
/* The server wraps kitchen data in <<DATA>> markers for the AI; now and then
   the AI copies them, or invents [[data:...]] around a name. Only the name is kept.
   A mood the AI wrote in the wrong shape ([happy], [[happy]]) is dropped: the
   face already shows it. */
const RICO_MOOD_TAG = new RegExp(`\\[\\[?\\s*(?:mood\\s*:\\s*)?(?:${RICO_MOODS.join('|')})\\s*\\]\\]?[ \\t]*`, 'gi');
/* Rico never shows emojis or picture symbols, even when the AI writes one anyway. ©, ® and ™ stay. */
const RICO_PICTURES = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u2713\u2717]\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*|[\uFE0F\u20E3]/gu;
function ricoNoPictures(s){
  return String(s || '').replace(RICO_PICTURES, m=>/^[\u00A9\u00AE\u2122]/.test(m) ? m : '').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '');
}
function ricoTableMarks(s){
  // In a table row a lone check or dash is a yes or no, not a picture or a pause: keep it as a word so the
  // clean-up below leaves it alone (ricoTable draws the green check and the soft dash).
  return s.replace(/^\s*\|.*\|\s*$/gm, row=>row.split('|').map(c=>/^\s*(✓|✔|✔️|✅)\s*$/u.test(c) ? ' yes ' : /^\s*(—|–|✗|✘|❌|×)\s*$/u.test(c) ? ' no ' : c).join('|'));
}
function ricoClean(s){
  // Older replies may still carry an em dash (or a spaced en dash) as a pause: a comma reads cleaner.
  return ricoNoPictures(ricoTableMarks(String(s || '')).replace(/\[\[\s*data\s*:\s*([^\]]*?)\s*\]\]/gi, '$1').replace(/<<\/?DATA>>/gi, '').replace(RICO_MOOD_TAG, '')
    .replace(/\s*\u2014\s*|\s+\u2013\s+/g, ', '));
}
/* A small, safe Markdown subset: **bold**, `code`, bullet and numbered lists, paragraphs. */
function ricoFormat(src){
  const inline = s=>s.replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?])/g,'$1<i>$2</i>');
  const out = []; let list = null, para = [];
  const flush = ()=>{ if(para.length){ out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  esc(ricoClean(src)).split('\n').forEach(line=>{
    const li = line.match(/^\s*(?:[-•*]|(\d+)[.)])\s+(.*)$/);
    const h = line.match(/^\s*#{1,4}\s+(.*)$/);
    if(li){
      flush();
      const tag = li[1] ? 'ol' : 'ul';
      if(list !== tag){ if(list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag; }
      out.push(`<li>${inline(li[2])}</li>`);
      return;
    }
    if(list){ out.push(`</${list}>`); list = null; }
    if(/^\s*\|.*\|\s*$/.test(line)){ flush(); (out.table ||= []).push(line); return; }
    if(out.table){ out.push(ricoTable(out.table, inline)); out.table = null; }
    if(h){ flush(); out.push(`<p><b>${inline(h[1])}</b></p>`); return; }
    if(!line.trim()){ flush(); return; }
    para.push(line);
  });
  flush(); if(list) out.push(`</${list}>`);
  if(out.table) out.push(ricoTable(out.table, inline));
  return out.join('');
}
/* A table in Rico's reply (Rozh's picked design, 2026-12-21): a rounded card, a quiet header row, thin
   lines between rows, a small letter tile before each row's name, a green check for yes and a soft dash
   for no. A table still arriving (no separator row yet) shows as plain lines until it is whole. */
function ricoTable(rows, inline){
  const cells = r=>r.trim().replace(/^\||\|$/g, '').split('|').map(c=>c.trim());
  const sep = rows.findIndex(r=>/^\s*\|?\s*:?-{2,}/.test(r) && cells(r).every(c=>/^:?-{2,}:?$/.test(c)));
  if(sep !== 1) return `<p>${rows.map(inline).join('<br>')}</p>`;
  const head = cells(rows[0]), body = rows.slice(2).map(cells), n = head.length;
  const yes = /^(✓|✔|✅|yes|y|true|بەڵێ|نعم)$/i, no = /^(✗|✘|❌|—|–|-|no|n|false|نەخێر|لا)$/i;
  const tick = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const cell = (c, k)=>{
    // Only for matching: the raw cell with its bold or code marks taken off; it is escaped wherever it is shown.
    const txt = c.replace(/[*_`]/g, '').trim();
    if(k && yes.test(txt)) return `<td class="rt-c"><span class="rt-yes" role="img" aria-label="${esc(t('rtYes'))}">${tick}</span></td>`;
    if(k && no.test(txt)) return `<td class="rt-c"><span class="rt-no" role="img" aria-label="${esc(t('rtNo'))}"></span></td>`;
    const num = k && /^[\d.,%+−-]+(\s?\S{0,4})?$/.test(txt);
    if(!k && /^\p{L}/u.test(txt)) return `<th scope="row"><span class="rt-name"><span class="rt-tile" aria-hidden="true">${esc([...txt][0].toUpperCase())}</span><span>${inline(c)}</span></span></th>`;
    return k ? `<td${num ? ' class="rt-n"' : ''}>${inline(c)}</td>` : `<th scope="row">${inline(c)}</th>`;
  };
  return `<div class="rico-table" role="region" tabindex="0"><table><thead><tr>${head.map((h, k)=>`<th scope="col"${k ? ' class="rt-c"' : ''}>${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r=>`<tr>${Array.from({length:n}, (_, k)=>cell(r[k] ?? '', k)).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ---------- Places in the app (find_in_app) ----------
   A place from the app map (_shared/app-map.js) this person can use, and opening it: the tab, then the
   Admin page or a person's page, then the Settings row (or the row in Rico's settings) scrolled to the
   middle and lit for a moment, or the thing to do (a sheet or a form). */
function appPlace(id){
  const M = globalThis.RicottaAppMap, place = M?.byId(id);
  return place && state.account && M.allowed(place, {account:state.account, roles:state.roles || [], views:state.views || []}) ? place : null;
}
function appPlaceIcon(p){
  const g = p.go || {};
  if(g.admin || g.person || g.view === 'admin') return NAV_ICONS.admin;
  if(g.rico || g.view === 'assistant') return ICON_ORB;
  if(p.kind === 'setting' || g.view === 'settings' || g.run === 'language') return NAV_ICONS.settings;
  return NAV_ICONS[g.view] || ICON_SEARCH;
}
const APP_PLACE_RUN = {
  prices:()=>{ stk.tab = 'prices'; if(state.view === 'stock') render(); },
  send:()=>startSendQueue().then(ok=>{ if(!ok) goView('order'); }),
  monthReport:()=>openReportSheet(), addItem:()=>openItemModal(null), addSupplier:()=>openSupplierModal(null), addUnit:()=>openUnitModal(null),
  importItems:()=>openItemImport(), exportItems:()=>openExportSheet('items'), exportSuppliers:()=>openExportSheet('suppliers'),
  ricoNewChat:()=>ricoNewChat(), ricoChats:()=>ricoOpenHistory(), ricoScheduled:()=>openRicoScheduled(), ricoMemory:()=>openRicoMemory(),
  language:()=>openLangMenu(document.getElementById('accountBtn') || document.body), search:()=>openSpotlight(),
};
/* Lights up a row once it is on the screen (a section that is still loading gets a few seconds). */
function flashPlace(sel, within = document){
  let tries = 25;
  const tick = ()=>{
    const el = (within.isConnected === false ? document : within).querySelector(sel);
    const row = el?.closest('.preference-row, .rico-set-row, .settings-row, .settings-link, .dark-row, .rs-row, .rico-set-group, .settings-signout-card') || el;
    if(row){ spotFlash(row); return; }
    if(--tries > 0) setTimeout(tick, 200);
  };
  requestAnimationFrame(tick);
}
function openAppPlace(id){
  const place = appPlace(id);
  if(!place) return false;
  const g = place.go;
  if(g.view && g.view !== state.view) goView(g.view);
  if(g.view && state.view !== g.view) return false;
  if(g.admin) openAdminPage(g.admin);
  else if(g.person){ adminFilter.person = g.person; openAdminPage('person'); }
  else if(g.view === 'admin' && state.adminPage) openAdminPage(null);
  if(g.sel) flashPlace(g.sel);
  if(g.rico){
    openRicoSettings();
    const sheet = document.querySelector('.rico-set-sheet:not(.out)');
    if(sheet && !sheet.querySelector('[data-set-page="main"]').querySelector(g.rico)) sheet._page('work');   // his work on receipts has its own page
    flashPlace(g.rico, sheet || document);
  }
  if(g.run) APP_PLACE_RUN[g.run]?.();
  return true;
}

/* ---------- Proposal cards ---------- */
function renderRicoProposal(p, mi){
  if(!p || typeof p!=='object' || Array.isArray(p) || (p.kind==='order' && !Array.isArray(p.lines)))return '';
  try{return renderRicoProposalCard(p,mi);}catch(_){return '';}
}
function renderRicoProposalCard(p, mi){
  const done = p.status === 'applied', gone = ['dismissed','undone','expired'].includes(p.status), saving = p.status === 'saving';
  // A card for something this person may not do (Admin, Access) says so instead of offering a button.
  const need = {new_item:'catalog', edit_item:'catalog', item_aliases:'catalog', new_supplier:'catalog', stock_level:'catalog', notify:'notify', streak:'assistant'}[p.kind];
  const blocked = !!need && !canDo(need) && !done && !gone;
  const actions = primaryLabel=> blocked ? `<div class="rico-card-state">${esc(t('ricoNoAccess'))}</div>` : gone
      ? `<div class="rico-card-state">${p.status==='undone'?t('ricoUndone'):p.status==='expired'?t('ricoCardOld'):t('ricoDismissed')}</div>`
      : done
        ? `<div class="rico-card-state ok">${ICON_CHECK}<span>${esc(p.doneLabel || t('ricoDone'))}</span>${p.kind==='order' ? ` <button class="rico-link" data-rico-open="order">${t('ricoOpenOrder')}</button>${p.undo?` <button class="rico-link" data-rico-undo="${mi}|${esc(p.id)}">${t('ricoUndo')}</button>`:''}` : ''}</div>`
        : `<div class="rico-card-actions"><button class="btn btn-primary${saving?' is-busy':''}" data-rico-apply="${mi}|${esc(p.id)}" ${saving?'disabled aria-busy="true"':''}>${primaryLabel}</button><button class="btn btn-ghost" data-rico-dismiss="${mi}|${esc(p.id)}" ${saving?'disabled':''}>${t('ricoNotNow')}</button></div>`;
  let body = '', title = '', icon = '';
  if(p.kind==='shift_workspace' && shiftModes().includes(p.mode)) return `<button class="rico-open" data-shift-card="${mi}|${esc(p.id)}">${ICON_SHIFT}<span>${esc(shiftName(p.mode))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
  if(typeof ricoPeopleCard === 'function'){ const own = ricoPeopleCard(p, mi, actions); if(own !== null) return own; }
  if(p.kind === 'order'){
    const before=p.appliedBefore||p.draftBefore||state.cart,after=p.appliedAfter||ricoOrderAfter(p,before);
    if(!after)return ricoCard(NAV_ICONS.order,t('ricoReviewChanges'),`<p class="rico-card-note">${esc(t('ricoQuantityLimit'))}</p>`,`<button class="btn btn-ghost" data-rico-dismiss="${mi}|${esc(p.id)}">${esc(t('ricoNotNow'))}</button>`,p);
    const ids=[...new Set([...(p.lines||[]).map(l=>l.itemId),...Object.keys(before)])].filter(id=>(before[id]||0)!==(after?.[id]||0) || (after?.[id] && ricoCardUnit(p,id,before,0)!==ricoCardUnit(p,id,after,1)));
    const groups=new Map();
    for(const id of ids){const item=state.items.find(i=>i.id===id);if(!item)continue;const supplier=supplierName(item.supplierId)||t('noSupplier');if(!groups.has(supplier))groups.set(supplier,[]);groups.get(supplier).push(item);}
    icon=NAV_ICONS.order;title=t('ricoReviewChanges');
    body=[...groups].map(([supplier,items])=>`<div class="rico-card-group"><div class="rico-card-sup">${esc(supplier)}</div>${items.map(item=>`<div class="rico-card-line"><span dir="auto">${esc(item.name)}<small>${esc(unitLabel(ricoCardUnit(p,item.id,after,1)))}</small></span><b class="rico-quantity-change"><span aria-label="${esc(t('currentQuantity'))}">${esc(before[item.id]||0)}</span><i aria-hidden="true">→</i><span aria-label="${esc(t('newQuantity'))}">${esc(after?.[item.id]||0)}</span></b></div>`).join('')}</div>`).join('')
      +(p.note?`<div class="rico-card-note">${esc(p.note)}</div>`:'')
      +(p.why?`<details class="rico-why"><summary>${esc(t('whyLabel'))}</summary><span dir="auto">${esc(p.why)}</span></details>`:'')
      +`<div class="rico-card-note">${esc(t(p.mode==='add'?'ricoAddsToDraft':'ricoSetsDraft'))}</div>`;
    return ricoCard(icon,title,body,actions(t('ricoApplyChanges')),p);
  }
  if(p.kind === 'new_item'){
    icon = ICON_PLUS; title = t('ricoCardNewItem');
    body = ricoFields([[t('name'), p.name], [t('unit'), unitLabel(p.unitId) || p.unit], [t('supplier'), p.supplier || t('noSupplier')],...(p.aliases?.length?[[t('searchAliases'),p.aliases.join(', ')]]:[]),...(p.note?[[t('itemNoteLabel'),p.note]]:[])]);
    return ricoCard(icon, title, body, actions(t('addItem')), p);
  }
  if(p.kind === 'edit_item'){
    icon = ICON_EDIT; title = t('ricoCardEditItem');
    const row = (label, a, b)=> a===b ? [label, b] : [label, `<s>${esc(a)}</s> → ${esc(b)}`, true];
    body = ricoFields([row(t('name'), p.before.name, p.name), row(t('unit'), p.before.unit, p.unit), row(t('supplier'), p.before.supplier, p.supplier || t('noSupplier')), ...(p.aliases!==undefined?[row(t('searchAliases'),(p.before.aliases||[]).join(', '),p.aliases.join(', '))]:[]),...(p.available!==undefined?[row(t('availableToOrder'),String(p.before.available),String(p.available))]:[]),...(p.note!==undefined?[row(t('itemNoteLabel'),p.before.note||'',p.note)]:[])]);
    return ricoCard(icon, title, body, actions(t('save')), p);
  }
  if(p.kind === 'item_measures'){
    // How items are measured (2026-12-08): every change ticked; untick to skip, then save the rest.
    const off = new Set(p.off || []), n = (p.entries||[]).filter(e=>!off.has(e.id)).length, live = !done && !gone && !blocked;
    const dens = d=>d ? ' · ' + t('ricoMeasureWeighs')(d) : '';
    body = `<div class="rico-mx-list">${(p.entries||[]).map(e=>`<label class="rico-mx-row${off.has(e.id)?' off':''}">${live?`<input type="checkbox" data-rico-mx="${mi}|${esc(p.id)}|${esc(e.id)}"${off.has(e.id)?'':' checked'}>`:''}<span class="rico-mx-main"><b dir="auto">${esc(e.name)}</b><span class="rico-mx-change"><bdi dir="auto">${esc(e.before || '-')}${esc(dens(e.beforeDensity))}</bdi><i aria-hidden="true">→</i><bdi dir="auto"><strong>${esc(e.unit)}</strong>${esc(dens(e.density))}</bdi></span>${e.why?`<small dir="auto">${esc(e.why)}</small>`:''}</span></label>`).join('')}</div>`;
    return ricoCard(ICON_EDIT, `${esc(t('ricoMeasuresTitle'))} (${(p.entries||[]).length})`, body, actions(esc(t('ricoMeasuresSave')(n))), p);
  }
  if(p.kind === 'item_aliases'){
    body=(p.entries||[]).map(e=>`<div class="rico-card-line"><span dir="auto">${esc(e.name)}</span><span dir="auto">${esc(e.aliases.join(', ')||t('noValue'))}</span></div>`).join('');
    return ricoCard(ICON_EDIT,`${esc(t('aliasChanges'))} (${p.entries.length})`,body,actions(t('save')),p);
  }
  if(p.kind === 'new_supplier'){
    icon = NAV_ICONS.suppliers; title = t('ricoCardNewSupplier');
    body = ricoFields([[t('name'), p.name], [t('phone'), p.phone || t('noValue')]]);
    return ricoCard(icon, title, body, actions(t('addSupplier')), p);
  }
  if(p.kind === 'notify'){
    icon = ICON_BELL; title = t('ricoCardNotify');
    body = `<div class="rico-card-note"><b>${esc(p.title)}</b></div><div class="rico-card-msg" dir="ltr">${esc(p.en)}</div><div class="rico-card-msg" dir="rtl" lang="ckb">${esc(p.ku)}</div><div class="rico-card-msg" dir="rtl" lang="ar">${esc(p.ar || '')}</div>`;
    return ricoCard(icon, title, body, actions(t('notifSend')), p);
  }
  if(p.kind === 'streak'){
    icon = streakMark(p.days, true); title = t('ricoCardStreak')(p.days);
    body = `<div class="rico-card-note">${esc(t('streakHow'))}</div>`;
    return ricoCard(icon, title, body, actions(t('ricoStreakBtn')), p);
  }
  if(p.kind === 'file'){
    const what = {day:t('ricoFileDay'), transfers_day:t('ricoFileTransfers'), receipts_day:t('ricoFileReceipts'), receipt:t('ricoFileReceipt'), photos:t('ricoFilePhotos'), zip:t('ricoFileDay')}[p.what] || '';
    const when = p.day ? formatIraqDateTime(new Date(p.day + 'T12:00:00+03:00'), {weekday:'short', day:'numeric', month:'short'}) : '';
    return `<button class="rico-open rico-file" data-card="${esc(p.id)}" data-rico-file="${esc(p.id)}" data-what="${esc(p.what)}" data-format="${esc(p.format)}" data-day="${esc(p.day || '')}" data-to="${esc(p.to || '')}" data-receipt="${esc(p.receiptId || '')}" data-transfer="${esc(p.transferId || '')}">${ricoPaper(p.format)}<span class="rico-file-t"><b dir="auto">${esc(p.label || what)}</b><small dir="auto">${esc([({excel:'Excel', pdf:'PDF', photos:t('ricoFilePhotos'), zip:'ZIP'})[p.format], when ? when + (p.to ? ' – ' + formatIraqDateTime(new Date(p.to + 'T12:00:00+03:00'), {day:'numeric', month:'short'}) : '') : ''].filter(Boolean).join(', '))}</small></span><i class="rico-file-go" aria-hidden="true">${ICON_DOWNLOAD}</i></button>`;
  }
  // A transfer draft Rico prepared (saved on the server as this person's draft): it only opens it in Transfers.
  if(p.kind === 'transfer_draft'){
    if(!canOpen('transfers')) return '';
    body = `<div class="rico-card-note" dir="auto">${esc(p.from)} → ${esc(p.to)}</div>${(p.lines||[]).map(l=>`<div class="rico-card-line"><span dir="auto">${esc(l.item)}</span><b dir="auto">${esc(l.qty)} ${esc(l.unit)}</b></div>`).join('')}${(p.warnings||[]).map(x=>`<div class="rico-card-note" dir="auto">${esc(x)}</div>`).join('')}`;
    return ricoCard(NAV_ICONS.transfers, viewLabel('transfers'), body, `<div class="rico-card-actions"><button class="btn btn-primary" data-rico-transfer="${esc(p.transferId)}">${esc(t('ricoOpenScreen')(viewLabel('transfers')))}</button></div>`, p);
  }
  if(['supplier_quotes','stock_list','needs_list','price_list','spend','invoice_report','invoice_research','price_lookup','compare','chart','kitchen_check'].includes(p.kind)) return renderRicoData(p);
  if(p.kind === 'web_sources') return renderRicoSources(p);
  if(p.kind === 'web_photos') return renderRicoWebPhotos(p);
  // A supplier's Call and WhatsApp (contact_supplier). A message is only typed into WhatsApp; the person sends it there.
  if(p.kind === 'contact'){
    if(!canOpen('suppliers') && !canDo('send')) return '';
    const chat = waLink(p.phone, p.message || ''), num = chat.match(/(?:phone=|wa\.me\/)(\d+)/)?.[1];
    if(!num || num.length < 7) return '';
    const out = waOpensApp() ? '' : ' target="_blank" rel="noopener noreferrer"';
    body = `<div class="rico-card-note" dir="ltr">+${esc(num)}</div>${p.message ? `<div class="rico-card-msg" dir="auto">${esc(p.message)}</div><div class="rico-card-note">${esc(t('ricoContactTyped'))}</div>` : ''}`;
    return ricoCard(ICON_PHONE, p.name, body, `<div class="rico-card-actions"><a class="btn btn-primary" href="${esc(chat)}"${out}>${ICON_CHAT}<span>${esc(t('contactSupplier'))}</span></a><a class="btn btn-ghost" href="tel:+${esc(num)}">${ICON_PHONE}<span>${esc(t('callSupplier'))}</span></a></div>`, p);
  }
  // A page of Ricotta Restaurant Rico was asked to open: a plain link (only to that site).
  if(p.kind === 'rr_link'){
    if(typeof p.url !== 'string' || !p.url.startsWith('https://pos.shaydattendance.com/')) return '';
    const name = (t('rrPages') || {})[p.page] || t('rrPages').home;
    return `<a class="rico-open" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${ICON_RR_OPEN}<span>${esc(t('rrOpenPage')(name))}</span></a>`;
  }
  // What the person said is in Main Storage, and the levels to keep (Rozh, 2026-12-24): saved only on Save.
  if(p.kind === 'stock_level' && Array.isArray(p.entries) && p.entries.length){
    const said = (n, x)=>`<bdi dir="${isRtl() ? 'rtl' : 'ltr'}">${esc(lvNum(n))} ${esc(unitLabel(x.unitId) || x.unit)}</bdi>`;
    body = p.entries.map(x=>`<div class="rico-card-line"><span dir="auto">${esc(x.name)}${x.warn === undefined ? '' : `<small>${t('lvCardLevel')(said(x.warn, x), said(x.keep, x))}</small>`}</span>${x.count === undefined ? '' : `<b>${said(x.count, x)}${x.loose ? ` + <bdi>${esc(lvNum(x.loose))} ${esc(unitLabel(x.looseUnit) || x.looseName)}</bdi>` : ''}</b>`}</div>`).join('');
    return ricoCard(ICON_LV_COUNT, t(p.entries.some(x=>x.count !== undefined) ? 'lvCardCount' : 'levels'), body, actions(t('save')), p);
  }
  // A routine Rico offers to keep: saved only when the person taps Save.
  if(p.kind === 'routine' && p.routine){
    const r = p.routine;
    body = `<div class="rico-card-note" dir="auto"><b>${esc(r.text)}</b></div><div class="rico-card-note">${esc(routineLabel({...r, supplierIds:r.supplierIds || []}))}</div>`;
    return ricoCard(ICON_BELL, t('routineCard'), body, actions(t('routineSave')), p);
  }
  // A change to a saved task Rico was asked for: it changes only when the person taps Save.
  if(p.kind === 'routine_change' && p.routine && p.routineId && p.body){
    const r = p.routine, what = p.action === 'pause' ? t('schedPauseCard') : p.action === 'resume' ? t('schedResumeCard') : t('schedEdit');
    body = `<div class="rico-card-note" dir="auto"><b>${esc(r.text)}</b></div>${p.action === 'rename' && p.before && p.before !== r.text ? `<div class="rico-card-note" dir="auto"><s>${esc(p.before)}</s></div>` : ''}<div class="rico-card-note">${esc(routineLabel({...r, supplierIds:r.supplierIds || []}))}</div>`;
    return ricoCard(ICON_BELL, what, body, actions(t('routineSave')), p);
  }
  if(p.kind === 'app_task') return typeof ricoDriveCard === 'function' ? ricoDriveCard(p) : '';
  if(p.kind === 'open'){
    // A place in the app Rico found (find_in_app): opens exactly that tab, page or setting.
    if(p.place){
      const place = appPlace(p.place);
      if(!place) return '';
      return `<button class="rico-open rico-place" data-rico-place="${esc(place.id)}">${appPlaceIcon(place)}<span><small>${esc(t('ricoPlaceKind_' + place.kind))}</small>${esc(globalThis.RicottaAppMap.pathOf(place, state.lang))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
    }
    if(p.screen !== 'send' && !canOpen(p.screen)) return '';
    if(p.screen === 'send' && !canDo('send')) return '';
    if(p.screen === 'send') return `<button class="rico-open" data-rico-open="send">${ICON_CHAT}<span>${esc(p.label || t('ricoOpenSend'))}</span></button>`;
    return `<button class="rico-open" data-rico-open="${esc(p.screen)}" data-rico-sup="${esc(p.supplierId||'')}">${NAV_ICONS[p.screen]||NAV_ICONS.order}<span>${esc(p.label || t('ricoOpenScreen')(viewLabel(p.screen)))}</span></button>`;
  }
  return '';
}
/* ---------- Rico on the web ----------
   Sources: the pages the web search really returned and Rico cited, as small chips that open in a new
   tab (the site's initial, never its icon: the page only loads pictures from itself). Photos: each page's
   preview picture, fetched through the server (POST assistant/image, signed links only) and shown as a
   blob: picture, since the app's Content-Security-Policy blocks pictures from other sites. */
const ricoWebLink = u=>{ try{ const x = new URL(String(u || '')); return /^https?:$/.test(x.protocol) ? x.href : ''; }catch(_){ return ''; } };
const ricoWebSite = u=>{ try{ return new URL(u).hostname.replace(/^www\./, ''); }catch(_){ return ''; } };
function renderRicoSources(p){
  const list = (Array.isArray(p.sources) ? p.sources : []).map(s=>({...s, href:ricoWebLink(s?.url)})).filter(s=>s.href).slice(0, 6);
  if(!list.length) return '';
  // One small chip under the answer (Rozh's video, 2026-12-21): the first sites' icons, the first site's
  // name and "+2". Pointing at it (or tapping it) opens a card that goes through the sources one by one.
  const clean = list.map(s=>{
    const site = String(s.site || ricoWebSite(s.href)).slice(0, 60);
    return {href:s.href, site, title:String(s.title || site).slice(0, 160), quote:String(s.quote || '').slice(0, 240), age:String(s.age || '').slice(0, 40)};
  });
  const ic = s=>{
    const letter = esc((s.site.replace(/^[^a-z0-9؀-ۿ]+/i, '')[0] || '?').toUpperCase()), icon = ricoSiteIcons.get(s.site.toLowerCase());
    return `<span class="rico-source-ic${icon ? ' has-img' : ''}" aria-hidden="true"${icon === undefined ? ` data-rico-site="${esc(s.site.toLowerCase())}"` : ''}>${icon ? `<img src="${esc(icon)}" alt="">` : letter}</span>`;
  };
  return `<div class="rico-sources rs-chip-row" data-card="${esc(p.id)}" data-rico-src="${esc(JSON.stringify(clean))}"><button type="button" class="rs-chip" aria-expanded="false" aria-label="${esc(t('ricoSources'))}: ${esc(clean.map(s=>s.site).join(', '))}"><span class="rs-ics">${clean.slice(0, 3).map(ic).join('')}</span><span class="rs-site" dir="ltr">${esc(clean[0].site)}</span>${clean.length > 1 ? `<b dir="ltr">+${clean.length - 1}</b>` : ''}</button></div>`;
}
/* The card for a source chip: ← and → (or the arrow keys) go through the sources, "1/3" says where you are. */
function ricoSourceCard(row){
  let list = [];
  try{ list = JSON.parse(row.dataset.ricoSrc || '[]'); }catch{ list = []; }
  const chip = row.querySelector('.rs-chip');
  if(!list.length || !chip) return;
  let card = null, k = 0, timer = 0;
  const icon = s=>{ const src = ricoSiteIcons.get(s.site.toLowerCase()); return src ? `<img src="${esc(src)}" alt="">` : esc((s.site[0] || '?').toUpperCase()); };
  const paint = dir=>{
    const s = list[k];
    card.querySelector('.rs-n').textContent = `${k + 1}/${list.length}`;
    const body = card.querySelector('.rs-body');
    body.innerHTML = `<a class="rs-link" href="${esc(s.href)}" target="_blank" rel="noopener noreferrer"><span class="rs-where"><span class="rico-source-ic${ricoSiteIcons.get(s.site.toLowerCase()) ? ' has-img' : ''}" aria-hidden="true">${icon(s)}</span><span dir="ltr">${esc(s.site)}</span></span><b dir="auto">${esc(s.title)}</b>${s.quote ? `<q dir="auto">${esc(s.quote)}</q>` : ''}${s.age ? `<small dir="auto">${esc(s.age)}</small>` : ''}</a>`;
    if(dir && !reducedMotion()) body.animate([{opacity:0, transform:`translateX(${dir * 10}px)`, filter:'blur(2px)'}, {opacity:1, transform:'none', filter:'none'}], {duration:220, easing:'cubic-bezier(.2,.8,.2,1)'});
    card.querySelector('[data-rs="-1"]').disabled = k === 0;
    card.querySelector('[data-rs="1"]').disabled = k === list.length - 1;
  };
  const close = ()=>{ clearTimeout(timer); if(!card) return; const c = card; card = null; chip.setAttribute('aria-expanded', 'false'); c.classList.add('out'); setTimeout(()=>c.remove(), 150); };
  const open = ()=>{
    clearTimeout(timer);
    if(card) return;
    card = document.createElement('div');
    card.className = 'src-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', t('ricoSources'));
    const rtl = document.documentElement.dir === 'rtl';
    card.innerHTML = `<div class="rs-top"><button type="button" class="rs-nav" data-rs="-1" aria-label="${esc(t('rsPrev'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${rtl ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'}"/></svg></button><span class="rs-n" dir="ltr"></span><button type="button" class="rs-nav" data-rs="1" aria-label="${esc(t('rsNext'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${rtl ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}"/></svg></button></div><div class="rs-body"></div>`;
    row.appendChild(card);
    chip.setAttribute('aria-expanded', 'true'); row._rsAt = performance.now();
    card.querySelectorAll('[data-rs]').forEach(b=>b.onclick = e=>{ e.stopPropagation(); const d = Number(b.dataset.rs); const n = Math.max(0, Math.min(list.length - 1, k + d)); if(n !== k){ k = n; paint(d * (rtl ? -1 : 1)); } });
    card.onkeydown = e=>{ if(e.key === 'Escape'){ close(); chip.focus(); } else if(e.key === 'ArrowLeft' || e.key === 'ArrowRight'){ e.preventDefault(); card.querySelector(`[data-rs="${(e.key === 'ArrowRight') !== rtl ? 1 : -1}"]`).click(); } };
    card.onpointerenter = ()=>clearTimeout(timer);
    card.onpointerleave = e=>{ if(e.pointerType === 'mouse') timer = setTimeout(()=>{ const at = document.elementFromPoint(ricoPtr.x, ricoPtr.y); if(!row.contains(at)) close(); }, 220); };
    paint(0);
  };
  chip.onclick = e=>{ e.stopPropagation(); if(card && chip.getAttribute('aria-expanded') === 'true' && performance.now() - (row._rsAt || 0) > 450) close(); else if(!card){ open(); card?.querySelector('[data-rs="1"]:not(:disabled), .rs-link')?.focus({preventScroll:true}); } };
  chip.onpointerenter = e=>{ if(e.pointerType === 'mouse') open(); };
  chip.onpointerleave = e=>{ if(e.pointerType === 'mouse') timer = setTimeout(()=>{ const at = document.elementFromPoint(ricoPtr.x, ricoPtr.y); if(!row.contains(at)) close(); }, 220); };
  row._rsClose = close;
}
// Where the pointer is: Safari sends "left" when the card's inside is redrawn, so the card asks this instead.
const ricoPtr = {x:-1, y:-1};
document.addEventListener('pointermove', e=>{ ricoPtr.x = e.clientX; ricoPtr.y = e.clientY; }, {passive:true, capture:true});
// One listener for every source card: a tap anywhere else closes the open one.
document.addEventListener('pointerdown', e=>{ document.querySelectorAll('.rs-chip-row').forEach(r=>{ if(!r.contains(e.target)) r._rsClose?.(); }); }, true);
const ricoSiteIcons = new Map();    // site -> blob: URL of its icon ('' when it has none), for this visit
const ricoSiteIconWait = new Map(); // site -> the request still on its way
function ricoLoadSiteIcons(root){
  root.querySelectorAll('[data-rico-site]').forEach(async box=>{
    const site = box.dataset.ricoSite;
    box.removeAttribute('data-rico-site');
    if(!/^[a-z0-9.-]{4,253}$/.test(site)) return;
    if(!ricoSiteIconWait.has(site)) ricoSiteIconWait.set(site, (async()=>{
      const res = await api('assistant/icon', {method:'POST', body:{site}});
      let src = '';
      if(res.ok && typeof res.data?.data === 'string' && /^image\/(jpeg|png|webp|gif|avif)$/.test(String(res.data.type))){
        try{
          const bin = atob(res.data.data), bytes = new Uint8Array(bin.length);
          for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          src = URL.createObjectURL(new Blob([bytes], {type:res.data.type}));
        }catch(_){ src = ''; }
      }
      ricoSiteIcons.set(site, src);
      return src;
    })());
    const src = await ricoSiteIconWait.get(site);
    if(!src || !box.isConnected) return;
    const img = new Image();
    img.alt = ''; img.src = src;
    img.onload = ()=>{ if(box.isConnected){ box.replaceChildren(img); box.classList.add('has-img'); } };
  });
}
const ricoWebImages = new Map();   // picture link -> blob: URL (or '' when it could not be shown), for this visit
const ricoWebPending = new Map();  // picture link -> the request still on its way
function renderRicoWebPhotos(p){
  const photos = (Array.isArray(p.photos) ? p.photos : []).filter(x=>x && ricoWebLink(x.url) && /^[0-9a-f]{64}$/.test(String(x.sig || ''))).slice(0, 4);
  if(!photos.length) return '';
  return `<div class="rico-web-photos" data-card="${esc(p.id)}">${photos.map(x=>{
    const page = ricoWebLink(x.page), src = ricoWebImages.get(x.url), site = String(x.site || ricoWebSite(page)).slice(0, 60);
    const img = src === '' ? `<span class="rico-web-photo-none">${esc(t('ricoPhotoUnavailable'))}</span>`
      : `<img alt="${esc(String(x.title || site).slice(0, 120))}" ${src ? `src="${esc(src)}"` : `data-rico-web-img="${esc(JSON.stringify({url:x.url, exp:x.exp, sig:x.sig}))}"`} loading="lazy" decoding="async">`;
    const inner = `<span class="rico-web-photo-pic${src ? '' : ' loading'}">${img}</span><small dir="ltr">${esc(site)}</small>`;
    return page ? `<a class="rico-web-photo" href="${esc(page)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : `<span class="rico-web-photo">${inner}</span>`;
  }).join('')}</div>`;
}
async function ricoLoadWebPhotos(root){
  await Promise.all([...root.querySelectorAll('img[data-rico-web-img]')].map(async img=>{
    let want; try{ want = JSON.parse(img.dataset.ricoWebImg); }catch(_){ return; }
    img.removeAttribute('data-rico-web-img');
    const box = img.closest('.rico-web-photo-pic');
    const show = src=>{
      if(!img.isConnected) return;
      if(src){ img.src = src; box?.classList.remove('loading'); if(!ricoCalm()) img.animate([{opacity:0, transform:'scale(1.03)'}, {opacity:1, transform:'none'}], {duration:520, easing:'cubic-bezier(.2,.7,.2,1)'}); }
      else if(box){ box.classList.remove('loading'); box.innerHTML = `<span class="rico-web-photo-none">${esc(t('ricoPhotoUnavailable'))}</span>`; }
    };
    if(ricoWebImages.has(want.url)){ show(ricoWebImages.get(want.url)); return; }
    // One request per picture, even when the message is painted again while it loads.
    if(!ricoWebPending.has(want.url)) ricoWebPending.set(want.url, (async()=>{
      const res = await api('assistant/image', {method:'POST', body:want});
      let src = '';
      if(res.ok && typeof res.data?.data === 'string' && /^image\/(jpeg|png|webp|gif|avif)$/.test(String(res.data.type))){
        try{
          const bin = atob(res.data.data), bytes = new Uint8Array(bin.length);
          for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          src = URL.createObjectURL(new Blob([bytes], {type:res.data.type}));
        }catch(_){ src = ''; }
      }
      ricoWebImages.set(want.url, src);
      ricoWebPending.delete(want.url);
      return src;
    })());
    show(await ricoWebPending.get(want.url));
  }));
}

/* Cards with numbers Rico read (low stock, what needs you, price changes, spending): a short list
   with one or two buttons, so nothing has to be copied out of his text. Only shown, never applied. */
const ricoNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:3});
/* ---------- Invoice research cards ----------
   Each card reads its research (GET rico-research/<id>) and, while Rico is going through the receipts on
   the Mac, again about every second and a half. The live picture comes from Rico on this Mac, like Rico
   Live (rrWatchStream in receipts.js), but this window is fixed inside the chat: it can't be dragged. */
const ricoResearch = new Map(), ricoResearchRuns = new Map(), ricoResearchWatches = new WeakMap();
/* What the chat history tells Rico about a research card: the question and, once checked, the answer. */
function ricoResearchNote(p){
  const v = ricoResearch.get(p.research || p.id), res = v?.status === 'done' ? v.result : null;
  const asked = `invoice research ${p.from} to ${p.to}${(p.suppliers || []).length ? ' (' + p.suppliers.join(', ') + ')' : ''}${(p.items || []).length ? ' for ' + p.items.join(', ') : ''}`;
  if(!res?.totals) return `${asked}, with PDF and Excel${v && ['queued', 'running'].includes(v.status) ? ' (Rico on the Mac still checking)' : ''}`;
  const items = (res.items || []).slice(0, 5).map(i=>`${i.qty} ${i.unit} ${i.item}`).join(', ');
  // Keep the prior card's verified supplier context for a follow-up such as
  // "from that supplier only". Give a few labelled receipt lines, not an
  // unlabelled aggregate that could be mistaken for one supplier's figure.
  const examples = [];
  if(res.items_asked?.length){
    for(const receipt of res.receipts || []){
      for(const line of receipt.lines || []){
        const label = value=>String(value ?? '').replace(/\s+/g,' ').slice(0,100);
        examples.push([label(receipt.supplier),label(receipt.date),label(line.item),Number(line.qty)||0,label(line.unit)]);
        if(examples.length === 8) break;
      }
      if(examples.length === 8) break;
    }
  }
  const provenance = examples.length ? '; sample verified lines [supplier, date, item, quantity, unit]: ' + JSON.stringify(examples) : '';
  return `${asked}: checked ${res.totals.receipts} receipts, ${res.totals.IQD} IQD${res.totals.USD ? ' + ' + res.totals.USD + ' USD' : ''}${items ? '; ' + items : ''}${provenance}; with PDF and Excel`;
}
const ricoResearchRange = (from, to)=>!from ? '' : from === to ? invDay(from) : t('invRangeVal')(invDay(from), invDay(to));
const ricoResearchPartial = v=>v?.status === 'done' && v.live && Number(v.progress?.checked) < Number(v.result?.totals?.receipts);
const rsMoney = (n, cur)=>`${ricoNum(n)} ${cur}`;
/* The answer is shown only once it is checked: while Rico on the Mac is going through the receipts the
   card says the answer comes when he is done (never numbers he hasn't checked yet). */
const ricoResearchActive = v=>['queued', 'running'].includes(v?.status);
const ricoResearchWaiting = (v, p = {})=>v ? v.live && ricoResearchActive(v) : !!p.live;
function ricoResearchBody(res, p = {}, v = null){
  if(ricoResearchWaiting(v, p)) return `<div class="rs-soon">${esc(t('rsAnswerSoon'))}</div>`;
  if(!res || !Array.isArray(res.receipts)){
    const money = [p.IQD ? rsMoney(p.IQD, 'IQD') : '', p.USD ? rsMoney(p.USD, 'USD') : ''].filter(Boolean).join(' · ');
    return p.receipts ? `<div class="rico-data-total"><b dir="ltr">${esc(money || '0 IQD')}</b><small>${esc(t('ricoReceiptsN')(p.receipts))}</small></div>` : '';
  }
  const tot = res.totals || {}, money = [tot.IQD ? rsMoney(tot.IQD, 'IQD') : '', tot.USD ? rsMoney(tot.USD, 'USD') : ''].filter(Boolean).join(' · ') || '0 IQD';
  const asked = (res.items_asked || []).length > 0;
  const items = asked ? (res.items || []).slice(0, 6).map(i=>`<div class="rico-data-row rs-item"><span class="rico-data-name" dir="auto">${esc(i.item)}<small>${esc(t('ricoReceiptsN')(i.receipts))}${i.low && i.high && i.low !== i.high ? ' · ' + esc(t('invRangeVal')(ricoNum(i.low), ricoNum(i.high))) : ''}</small></span><b dir="ltr">${esc(ricoNum(i.qty))} <small class="inv-per"><bdi>${esc(i.unit)}</bdi></small><small class="rs-spent">${esc(rsMoney(i.spent, i.currency))}</small></b></div>`).join('') : '';
  const shown = res.receipts.slice(0, 12), left = res.receipts.length - shown.length;
  const rows = shown.map(r=>{
    // Each part kept whole (<bdi>), so "12 piece Sebastian Cheese Cake" reads right in Kurdish and Arabic too.
    const lines = asked ? r.lines.map(l=>`<bdi dir="ltr">${esc(ricoNum(l.qty))} ${esc(l.unit || '')}</bdi> <bdi>${esc(l.item)}</bdi>`).join(' · ') : esc(t('rsLines')(r.line_count || r.lines.length));
    return `<div class="rico-data-row rs-receipt"><span class="rico-data-name" dir="auto"><span><bdi>${esc(r.supplier)}</bdi> <span class="rs-inv" dir="ltr">#${esc(r.invoice)}</span></span><small>${esc(invDay(r.date))} · ${lines}${r.paid ? '' : ' · ' + esc(t('invUnpaid'))}</small></span><b dir="ltr">${esc(rsMoney(r.total, r.currency))}</b></div>`;
  }).join('');
  // When Rico went through them on the Mac: one plain sentence with the answer, before the numbers.
  const who = (res.suppliers || []).map(x=>x.name.split(' · ')[0]).slice(0, 3).join(', ');
  const said = v?.live && v.status === 'done' && !ricoResearchPartial(v) ? `<p class="rs-summary" dir="auto">${esc(t('rsSummary')(tot.receipts || 0, who, (res.items || []).slice(0, 3).map(i=>`${ricoNum(i.qty)} ${i.unit || ''} ${i.item}`.replace(/\s+/g, ' ')), money))}</p>` : '';
  return `${said}<div class="rico-data-total"><b dir="ltr">${esc(money)}</b><small>${esc(t('ricoReceiptsN')(tot.receipts || 0))}</small></div>${items ? `<div class="rico-data-sub">${esc(t('rsItems'))}</div>${items}` : ''}<div class="rico-data-sub">${esc(t('invReceipts'))}</div>${rows}${left > 0 ? `<div class="rico-data-more">${esc(t('ricoMoreRows')(left))}</div>` : ''}`;
}
/* The live part of a card: the window, then what Rico has checked so far. */
function ricoResearchLive(card, v){
  const box = card.querySelector('[data-rs-live]');
  if(!box) return;
  const p = v.progress || {}, running = ricoResearchActive(v);
  const lines = [];
  if(running && (v.status === 'queued' || p.starting)) lines.push(`<span class="rs-step now">${esc(p.starting ? t('rsStarting') : t('rsWaiting'))}</span>`);
  if(p.total) lines.push(`<span class="rs-step${running ? ' now' : ''}"><b dir="ltr">${esc(String(p.checked || 0))} / ${esc(String(p.total))}</b> ${esc(t('rsChecked'))}</span>`);
  if(running && p.current?.supplier){
    const date = ricoResearchDay(p.current.date);
    lines.push(`<span class="rs-step now" dir="auto">${esc(t('rsNow')(p.current.supplier, p.current.invoice))}${date ? ' · '+esc(date) : ''}</span>`);
  }
  (p.suppliers_done || []).slice(-6).forEach(sname=>lines.push(`<span class="rs-step ok">${esc(t('rsSupplierDone')(sname))}</span>`));
  Object.entries(p.found || {}).slice(0, 6).forEach(([item, qty])=>lines.push(`<span class="rs-step ok">${esc(t('rsFound')('\u2068' + ricoNum(qty), item + '\u2069'))}</span>`));
  if(v.status === 'done' && v.live && !p.mac_off){
    if(ricoResearchPartial(v)) lines.push(`<span class="rs-step warn">${esc(t('rsPartialLive')(p.checked, v.result.totals.receipts))}</span>`);
    else lines.push(`<span class="rs-step ok">${esc(t('rsDoneMac'))}</span>`);
  }
  if(p.mac_off) lines.push(`<span class="rs-step warn">${esc(t('rsMacOff'))}</span>`);
  else if(v.status === 'failed' && v.live) lines.push(`<span class="rs-step warn">${esc(t('rsMacFailed'))}</span>`);
  if(v.status === 'cancelled') lines.push(`<span class="rs-step warn">${esc(t('rsStopped'))}</span>`);
  const stats = lines.join('');
  box.hidden = !v.live && !lines.length;
  const watch = box.querySelector('.rr-watch-inline');
  // The window: only while Rico is on it, and only on Rozh's devices (her Mac shows her browser).
  if(running && isRozha() && !watch){
    const w = document.createElement('div');
    w.className = 'rr-watch rr-watch-inline shown';
    w.innerHTML = `<span class="rr-watch-control" role="note">${RR_WATCH_WARN}<span>${esc(t('rrWatchControl'))}</span></span><header class="rr-watch-head"><span class="rr-watch-name"><i class="rr-watch-dot" aria-hidden="true"></i><strong>${esc(t('rrActivityTitle'))}</strong></span></header>
      <div class="rr-watch-screen"><img alt="${esc(t('rrWatchAlt'))}" hidden>${RR_WATCH_CURSOR}<span class="rr-watch-status" data-watch-status role="status">${esc(t('rrWatchConnecting'))}</span></div>`;
    box.prepend(w);
    const run = new AbortController(), session = apiSession();
    ricoResearchWatches.set(w, run);
    // Rico on the Mac may take a minute or two to start: the window keeps waiting for him meanwhile.
    rrWatchStream(w, {active:()=>w.isConnected && !run.signal.aborted && apiSessionMatches(session), signal:run.signal, starting:true, waitMs:240000});
  } else if(!running && watch){
    ricoResearchWatches.get(watch)?.abort();
    watch.remove();
  }
  let info = box.querySelector('.rs-info');
  if(!info){
    info = document.createElement('div'); info.className = 'rs-info';
    info.innerHTML = `<div class="rs-steps" role="status"></div><button type="button" class="btn btn-ghost rs-stop" data-rs-stop="${esc(v.id)}">${esc(t('rsStop'))}</button>`;
    info.querySelector('[data-rs-stop]').onclick = e=>withBusy(e.currentTarget, async ()=>{
      const r = await api(`rico-research/${v.id}/stop`, {method:'POST', body:{}});
      if(r.ok) ricoResearchShow(r.data);
      else toast(t('loadFailed'), 'error');
    });
    box.append(info);
  }
  const stepList = info.querySelector('.rs-steps');
  if(stepList.dataset.rsHtml !== stats){ stepList.dataset.rsHtml = stats; stepList.innerHTML = stats; }
  info.querySelector('[data-rs-stop]').hidden = !running;
}
/* Puts a research's newest state on every card that shows it. */
function ricoResearchShow(v){
  if(!v?.id) return;
  const last = ricoResearch.get(v.id);
  if(last?.finishedAt && ricoResearchActive(v)) return;   // an in-flight poll must not reopen a stopped job
  ricoResearch.set(v.id, v);
  document.querySelectorAll(`[data-rs-card="${CSS.escape(v.id)}"]`).forEach(card=>{
    const h0 = card.offsetHeight, near = ricoNearBottom();
    ricoResearchLive(card, v);
    const body = card.querySelector('[data-rs-body]');
    const foot = card.querySelector('[data-rs-foot]'); if(foot) foot.hidden = ricoResearchWaiting(v);
    if(body){ const html = ricoResearchBody(v.result, {}, v); if(body.dataset.rsHtml !== html){ body.dataset.rsHtml = html; body.innerHTML = html; body.classList.add('rico-fill'); } }
    // The card grows to its new size instead of jumping.
    const h1 = card.offsetHeight;
    if(h0 && Math.abs(h1 - h0) > 2 && !ricoCalm()) card.animate([{height:h0 + 'px'}, {height:h1 + 'px'}], {duration:Math.min(620, 300 + Math.abs(h1 - h0) * .4), easing:'cubic-bezier(.22,.8,.2,1)'});
    if(near) ricoFollow();
  });
}
const ricoResearchDay = d=> /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))
  ? formatIraqDateTime(d+'T12:00:00+03:00',{day:'numeric',month:'short',year:'numeric'}) : '';
const ricoResearchRetry = status=>status === 0 || status === 408 || status === 425 || status === 429 || status >= 500;
/* Poll only while visible. A network hiccup does not end the report or lose its latest progress. */
async function ricoPollResearch(id, {current, visible, pause, load, show}){
  let misses = 0;
  while(current()){
    if(!visible()){ await pause(1500); continue; }
    const r = await load();
    if(!current()) return;
    if(!r.ok){
      if(!ricoResearchRetry(r.status) || r.stale) return;
      await pause(Math.min(15000, 1400 * 2 ** Math.min(++misses, 4)));
      continue;
    }
    if(r.data?.id !== id) return;
    misses = 0;
    show(r.data);
    if(!ricoResearchActive(r.data)) return;
    await pause(1400);
  }
}
function ricoResearchAttach(root){
  root.querySelectorAll('[data-rs-card]').forEach(card=>{
    const id = card.dataset.rsCard, known = ricoResearch.get(id);
    if(known) ricoResearchLive(card, known);
    if(ricoResearchRuns.has(id) || (known && !ricoResearchActive(known))) return;
    const session = apiSession(), account = state.account;
    const current = ()=> state.account === account && apiSessionMatches(session)
      && !!document.querySelector(`[data-rs-card="${CSS.escape(id)}"]`);
    const run = ricoPollResearch(id, {
      current, visible:isVisible, pause:ms=>new Promise(r=>setTimeout(r,ms)),
      load:()=>api(`rico-research/${id}`, {quiet:true}),
      show:ricoResearchShow
    });
    ricoResearchRuns.set(id, run);
    void run.finally(()=>{ if(ricoResearchRuns.get(id) === run) ricoResearchRuns.delete(id); });
  });
  root.querySelectorAll('[data-rs-file]').forEach(b=>b.onclick = ()=>withBusy(b, async ()=>{
    let v = ricoResearch.get(b.dataset.rs);
    if(!v?.result?.receipts){ const r = await api(`rico-research/${b.dataset.rs}`); if(r.ok){ v = r.data; ricoResearch.set(v.id, v); } }
    if(!v?.result?.receipts){ toast(t('loadFailed'), 'error'); return false; }
    return exportResearch(v.result, b.dataset.rsFile);
  }));
}
const ricoChartLabel = (group, k)=>group === 'weekday' ? weekdayName(Number(k)) : group === 'month' ? invMonthName(k) : group === 'day' ? invDay(k) : group === 'week' ? t('rkWeekOf')(invDay(k)) : k || t('noSupplier');
function ricoChart(p){
  const rows = (Array.isArray(p.rows) ? p.rows : []).filter(r=>Array.isArray(r) && Number.isFinite(Number(r[1])));
  const range = p.from === p.to ? invDay(p.from) : invDay(p.from) + ' ' + t('rkTo') + ' ' + invDay(p.to), what = t('rkMeasure')[p.measure] || '';
  const title = p.title || what, caption = p.title ? [what, range].filter(Boolean).join(', ') : range, opt = {caption, unit:p.unit === 'IQD' ? 'IQD' : p.unit || '', cls:'rico-chart'};
  if(p.chart === 'share') return chartShare(title, rows.map(([k, n])=>[ricoChartLabel(p.group, k), n]), opt);
  if(p.chart === 'line' && rows.length > 2){
    const before = Array.isArray(p.before) && p.before.length === rows.length;
    return chartLine(title, rows.map(([k])=>ricoChartLabel(p.group, k)), [[t(before ? 'rkNow' : 'rkValue'), rows.map(r=>r[1])], ...(before ? [[t('rkBefore'), p.before]] : [])], {...opt, whole:p.average ? undefined : rows.reduce((n, r)=>n + Number(r[1]), 0)});
  }
  // A ranking reads best as rows with long names; days, weeks and weekdays as columns.
  if(['supplier','item','storage','from_storage'].includes(p.group)){
    const top = Math.max(...rows.map(r=>Number(r[1])), 1);
    return `<section class="ch rico-chart rico-rank"><header class="ch-head"><h3 dir="auto">${esc(title)}</h3><p class="ch-cap" dir="auto">${esc(caption)}</p></header><ol>${rows.map(([k, n])=>`<li style="--w:${Math.max(1.5, Number(n) / top * 100).toFixed(1)}%"><span dir="auto">${esc(ricoChartLabel(p.group, k))}</span><b>${esc(chartNum(n))}${opt.unit ? ` <small>${esc(opt.unit)}</small>` : ''}</b></li>`).join('')}</ol></section>`;
  }
  const short = k=>p.group === 'weekday' ? t('rxDays')[Number(k)] : p.group === 'day' || p.group === 'week' ? String(Number(String(k).slice(8))) : invMonthName(k).split(' ')[0].slice(0, 3);
  return chartBars(title, rows.map(([k, n])=>[ricoChartLabel(p.group, k), n, short(k)]), {...opt, average:!!p.average});
}
function ricoFinding(r){
  const own = x=>'\u2068' + String(x ?? '') + '\u2069';   // a name keeps its own direction inside the sentence
  const f = t('rkFind'), money = r.money ? t('rkMonth')(ricoNum(r.money)) : '';
  const see = {late:'order', runs_out:'transfers', price_up:'receipts', cheaper:'receipts', duplicate:'receipts', spend_up:'receipts', recipe:'recipes', waiting:canOpen('receipts') ? 'receipts' : 'transfers'}[r.type];
  if(!see || !(canOpen(see) || (r.type === 'runs_out' && canOpen('stock')))) return '';
  const [name, line, ask] = {
    late:()=>[r.supplier, f.late(Math.floor(r.minutes / 60), r.minutes % 60), f.askLate(r.supplier)],
    runs_out:()=>[r.item, r.days <= 0 ? f.empty : f.days(ricoNum(r.days)), f.askStock(r.item)],
    price_up:()=>[r.item, f.up(ricoNum(r.from), ricoNum(r.to), own(r.unit), own(r.supplier)), f.askPrice(r.item)],
    cheaper:()=>[r.item, f.cheaper(ricoNum(r.to), ricoNum(r.from), own(r.cheaper_from), own(r.supplier)), f.askPrice(r.item)],
    duplicate:()=>[r.supplier, f.twice(invDay(r.other_day), invDay(r.day)), f.askTwice(r.supplier)],
    spend_up:()=>[r.supplier, f.spend(r.pct), f.askSpend(r.supplier)],
    recipe:()=>[r.recipe, f.recipe(ricoNum(r.margin)), f.askRecipe(r.recipe)],
    waiting:()=>[f.waiting(r.count), '', f.askWaiting],
  }[r.type]();
  const amount = r.type === 'duplicate' ? ricoNum(r.money) + ' IQD' : ['price_up', 'cheaper', 'spend_up'].includes(r.type) ? money : '';
  return `<button type="button" class="rico-data-row link" data-rico-ask="${esc(ask)}"><i class="rico-dot ${r.level === 'now' ? 'red' : r.level === 'look' ? 'gray' : 'amber'}" aria-hidden="true"></i><span class="rico-data-name" dir="auto">${esc(name)}${line ? `<small dir="${document.documentElement.dir || 'ltr'}">${esc(line)}</small>` : ''}</span>${amount ? `<b class="rk-money">${esc(amount)}</b>` : ''}</button>`;
}
function renderRicoData(p){
  const rows = Array.isArray(p.rows) ? p.rows : [];
  const more = p.more > 0 ? `<div class="rico-data-more">${esc(t('ricoMoreRows')(p.more))}</div>` : '';
  const card = (icon, title, meta, body, foot='')=>`<div class="rico-data" data-card="${esc(p.id)}"><div class="rico-data-head"><span class="rico-card-icon">${icon}</span><span class="rico-data-title" dir="auto">${esc(title)}</span>${meta ? `<small dir="auto">${esc(meta)}</small>` : ''}</div><div class="rico-data-rows">${body}</div>${more}${foot ? `<div class="rico-data-foot">${foot}</div>` : ''}</div>`;
  if(p.kind === 'supplier_quotes'){
    const body = p.offers.map(o=>`<div class="rico-data-row"><span class="rico-data-name" dir="auto">${esc(o.supplier)}<small dir="auto">${esc(ricoNum(o.quantity))} ${esc(p.unit)} · ${esc(ricoNum(o.total))} ${esc(p.currency)}</small></span><b dir="auto">${esc(ricoNum(o.landed_unit_cost))} ${esc(p.currency)} / ${esc(p.unit)}</b></div>`).join('');
    return card(RICO_TILE_ICONS.price, p.item, '', body);
  }
  if(p.kind === 'stock_list'){
    if(!canOpen('transfers') && !canOpen('stock')) return '';
    if(p.mode === 'missing_price'){
      const body = rows.map(r=>`<div class="rico-data-row"><i class="rico-dot amber" aria-hidden="true"></i><span class="rico-data-name" dir="auto">${esc(r.item)}<small dir="auto">${esc(r.reason === 'unit' ? t('ricoPriceUnitUnknown') : t('stockPriceMissing'))}</small></span>${r.empty ? `<small>${esc(t('ricoEmptyNow'))}</small>` : ''}</div>`).join('');
      const foot = canOpen('stock') ? `<button type="button" class="btn btn-ghost" data-rico-open="stock">${esc(t('ricoOpenScreen')(viewLabel('stock')))}</button>` : '';
      const title = t('ricoCardMissingPrice');
      return card(RICO_TILE_ICONS.stock, title, p.at ? timeAgo(p.at) : '', `<div class="rico-missing-prices" tabindex="0" aria-label="${esc(title)}">${body}</div>`, foot);
    }
    // Two other kinds: what is low (amber, days left, a Prepare a transfer button) and a search ("all cheese":
    // green when there is some, red when empty, other storages under the name).
    const search = p.mode === 'search';
    // None in this storage but some in another: where it is, never "Empty" (2026-12-22, Bawadi chicken).
    const sub = r=> r.empty && r.other ? t('ricoAlsoIn')(r.other) : r.empty ? t('ricoEmptyNow') : search ? (r.other ? t('ricoAlsoIn')(r.other) : '') : r.days != null ? t('ricoDaysLeft')(r.days) : '';
    const body = rows.map(r=>`<div class="rico-data-row"><i class="rico-dot ${r.empty && !r.other ? 'red' : search && !r.empty ? '' : 'amber'}"></i><span class="rico-data-name" dir="auto">${esc(r.item)}<small dir="auto">${esc(sub(r))}</small></span><b dir="ltr">${esc(ricoNum(r.qty))} <bdi>${esc(r.unit)}</bdi></b></div>`).join('');
    const foot = `${canOpen('stock') ? `<button type="button" class="btn btn-ghost" data-rico-open="stock">${esc(t('ricoOpenScreen')(viewLabel('stock')))}</button>` : ''}${!search && canOpen('transfers') ? `<button type="button" class="btn btn-primary" data-rico-ask="${esc(t('ricoMoveLowAsk')(p.storage || ''))}">${esc(t('ricoMoveLow'))}</button>` : ''}`;
    return card(RICO_TILE_ICONS.stock, search ? t('ricoCardStockOf')(p.query || '', p.storage || '') : t('ricoCardLow')(p.storage || ''), p.at ? timeAgo(p.at) : '', body, foot);
  }
  // A chart Rico drew for his answer (analyze_data), with the app's own charts (charts.js).
  if(p.kind === 'chart'){
    if(!canOpen({orders:'history', invoices:'receipts', transfers:'transfers'}[p.data] || 'history')) return '';
    return ricoChart(p);
  }
  // What the kitchen check found, the most urgent first. Tapping one asks Rico to look deeper into it.
  if(p.kind === 'kitchen_check'){
    const body = rows.map(ricoFinding).join('');
    return body ? card(RICO_TILE_ICONS.needs, t('rkTitle'), '', body) : '';
  }
  if(p.kind === 'needs_list'){
    const body = rows.filter(r=>canOpen(r.type === 'receipt' ? 'receipts' : 'transfers')).map(r=>`<button type="button" class="rico-data-row link" data-rico-need="${esc(r.type)}|${esc(r.id)}"><i class="rico-dot ${r.level === 'stop' ? 'red' : r.level === 'old' ? 'gray' : 'amber'}"></i><span class="rico-data-name" dir="auto">${esc(viewLabel(r.type === 'receipt' ? 'receipts' : 'transfers'))}: ${esc(r.title)}<small dir="auto">${esc(r.why)}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>`).join('');
    return body ? card(RICO_TILE_ICONS.needs, t('ricoCardNeeds'), '', body) : '';
  }
  if(p.kind === 'price_list'){
    if(!canOpen('receipts')) return '';
    const body = rows.map(r=>`<div class="rico-data-row"><span class="rico-data-name" dir="auto">${esc(r.item)}<small dir="auto">${esc(r.supplier)} · ${esc(r.unit)}</small></span><span class="rico-data-price" dir="ltr">${esc(ricoNum(r.from))} → <b>${esc(ricoNum(r.to))}</b> ${esc(r.currency)}</span><span class="rico-pct ${r.pct > 0 ? 'up' : 'down'}" dir="ltr">${r.pct > 0 ? '+' : ''}${esc(r.pct)}%</span></div>`).join('');
    return card(RICO_TILE_ICONS.price, t('ricoCardPrices'), '', body);
  }
  if(p.kind === 'spend'){
    if(!canOpen('receipts')) return '';
    const money = r=>[r.IQD ? `${ricoNum(r.IQD)} IQD` : '', r.USD ? `${ricoNum(r.USD)} USD` : ''].filter(Boolean).join(' · ') || '0 IQD';
    const total = `<div class="rico-data-total"><b dir="ltr">${esc(money(p))}</b><small>${esc(t('ricoReceiptsN')(p.receipts || 0))}</small></div>`;
    const body = total + rows.map(r=>`<div class="rico-data-row"><span class="rico-data-name" dir="auto">${esc(r.name)}<small>${esc(t('ricoReceiptsN')(r.receipts || 0))}</small></span><b dir="ltr">${esc(money(r))}</b></div>`).join('');
    return card(RICO_TILE_ICONS.reports, t('ricoCardSpend'), p.period || '', body);
  }
  // Every invoice in Ricotta Restaurant for a month: totals and the suppliers; the files are made here.
  if(p.kind === 'invoice_report'){
    if(!canOpen('receipts') && !canOpen('transfers')) return '';
    const money = r=>[r.IQD ? `${ricoNum(r.IQD)} IQD` : '', r.USD ? `${ricoNum(r.USD)} USD` : ''].filter(Boolean).join(' · ') || '0 IQD';
    const total = `<div class="rico-data-total"><b dir="ltr">${esc(money(p))}</b><small>${esc(t('ricoReceiptsN')(p.receipts || 0))}${p.unpaid ? ' · ' + esc(t('invUnpaidN')(p.unpaid)) : ''}</small></div>`;
    const body = total + (p.suppliers || []).map(r=>`<div class="rico-data-row"><span class="rico-data-name" dir="auto">${esc(r.name)}<small>${esc(t('ricoReceiptsN')(r.receipts || 0))}</small></span><b dir="ltr">${esc(money(r))}</b></div>`).join('') + invCoverLine(p);
    const foot = `<button type="button" class="btn btn-ghost" data-inv-file="excel" data-inv-card="${esc(p.id)}">${esc(t('invExcel'))}</button><button type="button" class="btn btn-primary" data-inv-file="pdf" data-inv-card="${esc(p.id)}">${esc(t('invPdf'))}</button>`;
    return card(RICO_TILE_ICONS.reports, p.supplier ? t('invCardSupplier')(p.supplier, invMonthName(p.month)) : t('invCardTitle')(invMonthName(p.month)), '', body, foot);
  }
  // Invoice research (rico-research.ts): the live window while Rico goes through the receipts on the Mac,
  // what he has checked so far, then every receipt, with Excel and PDF. Filled by ricoResearchAttach.
  if(p.kind === 'invoice_research'){
    if(!canOpen('receipts') && !canOpen('transfers')) return '';
    const sub = [ricoResearchRange(p.from, p.to), (p.suppliers || []).join(', ')].filter(Boolean).join(' · ');
    const foot = `<button type="button" class="btn btn-ghost" data-rs-file="excel" data-rs="${esc(p.research || p.id)}">${esc(t('invExcel'))}</button><button type="button" class="btn btn-primary" data-rs-file="pdf" data-rs="${esc(p.research || p.id)}">${esc(t('invPdf'))}</button>`;
    return `<div class="rico-data rico-research" data-card="${esc(p.id)}" data-rs-card="${esc(p.research || p.id)}"><div class="rico-data-head"><span class="rico-card-icon">${RICO_TILE_ICONS.reports}</span><span class="rico-data-title" dir="auto">${esc(t('rsTitle'))}</span>${sub ? `<small dir="auto">${esc(sub)}</small>` : ''}</div>
      <div class="rs-live" data-rs-live hidden></div>
      <div class="rico-data-rows" data-rs-body>${ricoResearchBody(ricoResearch.get(p.research || p.id)?.result, p, ricoResearch.get(p.research || p.id) || null)}</div>
      <div class="rico-data-foot" data-rs-foot${ricoResearchWaiting(ricoResearch.get(p.research || p.id) || null, p) ? ' hidden' : ''}>${foot}</div></div>`;
  }
  // Two periods side by side (compare_periods): the totals, then what changed most, with Excel and PDF.
  if(p.kind === 'compare'){
    if(p.main === 'spending' ? !canOpen('receipts') : !canOpen('history')) return '';
    const shown = rows.slice(0, 8), left = rows.length - shown.length + (p.more || 0);
    const body = (p.totals || []).map(x=>ricoCmpRow((t('ricoCmpTotals') || {})[x.key] || x.key, x, x.key === 'iqd' ? 'IQD' : x.key === 'usd' ? 'USD' : '')).join('')
      + (shown.length ? `<div class="rico-data-sub">${esc((t('ricoCmpBy') || {})[p.main + '_' + p.by] || '')}</div>` : '')
      + shown.map(r=>ricoCmpRow(r.name, r, r.unit || '')).join('')
      + (left > 0 ? `<div class="rico-data-more">${esc(t('ricoMoreRows')(left))}</div>` : '');
    const foot = `<button type="button" class="btn btn-ghost" data-inv-file="excel" data-inv-card="${esc(p.id)}">${esc(t('invExcel'))}</button><button type="button" class="btn btn-primary" data-inv-file="pdf" data-inv-card="${esc(p.id)}">${esc(t('invPdf'))}</button>`;
    const fair = p.preset === 'this_month_vs_last_month' ? `<div class="rico-data-more">${esc(t('ricoCmpFair'))}</div>` : '';
    return `<div class="rico-data" data-card="${esc(p.id)}"><div class="rico-data-head"><span class="rico-card-icon">${RICO_TILE_ICONS.reports}</span><span class="rico-data-title" dir="auto">${esc(ricoCmpTitle(p))}<small class="rico-cmp-range">${esc('\u2068' + ricoCmpRange(p.b) + '\u2069')} ${state.lang === 'en' ? '→' : '←'} ${esc('\u2068' + ricoCmpRange(p.a) + '\u2069')}</small></span></div><div class="rico-data-rows">${body}</div>${fair}<div class="rico-data-foot">${foot}</div></div>`;
  }
  // The last price paid per item, with the unit it was bought in; items moved to the storage first.
  if(p.kind === 'price_lookup'){
    if(!canOpen('receipts') && !canOpen('transfers')) return '';
    const body = rows.map(r=>`<div class="rico-data-row"><span class="rico-data-name" dir="auto">${esc(r.item)}<small dir="auto">${esc(r.supplier)} · ${esc(invDay(r.day))} · ${esc(t('invTimes')(r.times))}${p.storage ? ' · ' + esc(r.source === 'moved' ? t('invMovedTo')(p.storage) : t('invByName')) : ''}</small></span><b dir="ltr">${esc(ricoNum(r.price))} ${esc(r.currency)}<small class="inv-per"> / <bdi>${esc(r.unit)}</bdi></small></b></div>`).join('') + invCoverLine(p);
    const foot = `<button type="button" class="btn btn-ghost" data-inv-file="excel" data-inv-card="${esc(p.id)}">${esc(t('invExcel'))}</button><button type="button" class="btn btn-primary" data-inv-file="pdf" data-inv-card="${esc(p.id)}">${esc(t('invPdf'))}</button>`;
    return card(RICO_TILE_ICONS.price, p.storage && !p.query ? t('invPricesFor')(p.storage) : t('invPricesTitle'), (p.months || []).map(invMonthName).join(' · '), body, foot);
  }
  return '';
}
/* Under an invoice card: some receipts may be missing (Ricotta Restaurant was not read through), or the
   figures are as of the last full read. */
function invCoverLine(p){
  if(p.partial) return `<div class="rico-data-more">${esc(t('invPartial'))}</div>`;
  if(p.asOf) return `<div class="rico-data-more">${esc(t('invAsOf')(formatIraqDateTime(p.asOf, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'})))}</div>`;
  return '';
}
/* compare_periods: one row: the name with the earlier value under it, the newer value, and the change. */
function ricoCmpRow(name, r, unit){
  const v = n=>`${ricoNum(n)}${unit ? ' ' + unit : ''}`;
  const pill = r.pct == null ? (Number(r.a) > 0 && !Number(r.b) ? `<span class="rico-pct up">${esc(t('ricoCmpNew'))}</span>` : '<span class="rico-pct"></span>') : `<span class="rico-pct ${r.pct > 0 ? 'up' : r.pct < 0 ? 'down' : ''}" dir="ltr">${r.pct > 0 ? '+' : ''}${esc(r.pct)}%</span>`;
  return `<div class="rico-data-row"><span class="rico-data-name"><bdi>${esc(name)}</bdi><small>${esc(t('ricoCmpWas')(ltrPiece(v(r.b))))}</small></span><b dir="ltr">${esc(v(r.a))}</b>${pill}</div>`;
}
const ricoCmpTitle = p=>{ const map = t('ricoCmpPresets') || {}; return [map[p.preset] || map.custom, p.supplier || p.item].filter(Boolean).join(' · '); };
const ricoCmpRange = r=>{
  if(!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.from || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.to || ''))) return '';
  const d = x=>formatIraqDateTime(new Date(x + 'T12:00:00+03:00'), {day:'numeric', month:'short'});
  return r.from === r.to ? d(r.from) : t('ricoCmpRangeOf')(d(r.from), d(r.to));
};
const invMonthName = m=>{ if(!/^\d{4}-\d{2}$/.test(String(m || ''))) return String(m || ''); return formatIraqDateTime(new Date(m + '-15T12:00:00+03:00'), {month:'long', year:'numeric'}); };
const invDay = d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? formatIraqDateTime(new Date(d + 'T12:00:00+03:00'), {day:'numeric', month:'short'}) : '';
function ricoFields(rows){
  return `<dl class="rico-fields">${rows.map(([k,v,raw])=>`<div><dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join('')}</dl>`;
}
function ricoCard(icon, title, body, actions, p){
  return `<div class="rico-card ${esc(['pending','saving','applied','dismissed','undone','expired'].includes(p.status)?p.status:'expired')}" data-card="${esc(p.id)}"><div class="rico-card-head"><span class="rico-card-icon">${icon}</span><span>${esc(title)}</span>${p.auto?`<span class="rico-card-tag">${t('ricoAutoTag')}</span>`:''}</div>${body}${actions}</div>`;
}

/* ---------- Composer (lives in the bottom stack above the tab bar) ---------- */
/* ---------- Tools in the message box (2026-12-04), like Claude's and ChatGPT's ----------
   Tools opens a list to browse or search; typing "@" and a name in the message does the same. A picked tool
   shows as a small pill in the box and goes with that one message only. Picking a tool never grants one:
   the server still decides what this person may use. */
const ICON_RICO_PLUS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const RT_SVG = d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const RICO_TOOLS = [
  {id:'use_app', group:'app', name:()=>t('ricoToolApp'), sub:()=>t('ricoToolAppSub'), words:'use app control screen navigate settings', icon:RT_SVG('<path d="M5 4l14 6-6 2 5 6-3 2-5-6-2 6z"/><path d="M12 2v2M18 4l-2 2M3 11H1"/>')},
  {id:'rr_computer', can:()=>canOpen('receipts'), group:'rr', name:()=>t('ricoToolRr'), sub:()=>t('ricoToolRrSub'), words:'computer mac restaurant rr', icon:RT_SVG('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>')},
  {id:'stock', can:()=>canOpen('stock') || canOpen('transfers'), group:'rr', name:()=>t('ricoToolStock'), sub:()=>t('ricoToolStockSub'), words:'stock storage low', icon:RT_SVG('<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/>')},
  {id:'invoices', can:()=>canOpen('receipts') || canOpen('recipes'), group:'rr', name:()=>t('ricoToolInvoices'), sub:()=>t('ricoToolInvoicesSub'), words:'invoice price last', icon:RT_SVG('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>')},
  {id:'transfers', can:()=>canOpen('transfers'), group:'rr', name:()=>t('ricoToolTransfers'), sub:()=>t('ricoToolTransfersSub'), words:'transfer move storage', icon:RT_SVG('<path d="M4 8h13l-3-3M20 16H7l3 3"/>')},
  {id:'prices', can:()=>canOpen('order') || canOpen('recipes'), group:'money', name:()=>t('ricoToolPrices'), sub:()=>t('ricoToolPricesSub'), words:'price change history', icon:RT_SVG('<path d="M4 17l5-5 4 3 7-8"/><path d="M15 7h5v5"/>')},
  {id:'spending', can:()=>canOpen('history'), group:'money', name:()=>t('ricoToolSpending'), sub:()=>t('ricoToolSpendingSub'), words:'spend money cost', icon:RT_SVG('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>')},
  {id:'analysis', can:()=>canOpen('history') || canOpen('receipts') || canOpen('transfers'), group:'money', name:()=>t('ricoToolAnalysis'), sub:()=>t('ricoToolAnalysisSub'), words:'analysis chart trend why compare numbers', icon:RT_SVG('<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>')},
  {id:'forecast', can:()=>canOpen('transfers'), group:'rr', name:()=>t('ricoToolForecast'), sub:()=>t('ricoToolForecastSub'), words:'forecast run out last days plan', icon:RT_SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')},
  {id:'check', can:()=>canOpen('order'), group:'more', name:()=>t('ricoToolCheck'), sub:()=>t('ricoToolCheckSub'), words:'check everything problems save money', icon:RT_SVG('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>')},
  {id:'currency', group:'money', name:()=>t('ricoToolCurrency'), sub:()=>t('ricoToolCurrencySub'), words:'dollar dinar usd iqd currency rate', icon:RT_SVG('<path d="M12 3v18M16 7.5c0-1.7-1.8-3-4-3s-4 1.3-4 3 1.8 2.6 4 3 4 1.4 4 3.2-1.8 3-4 3-4-1.3-4-3"/>')},
  {id:'day', can:()=>canOpen('order') || canOpen('history'), group:'more', name:()=>t('ricoToolDay'), sub:()=>t('ricoToolDaySub'), words:'day today summary week', icon:RT_SVG('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>')},
  {id:'supplier', can:()=>canOpen('order'), group:'more', name:()=>t('ricoToolSupplier'), sub:()=>t('ricoToolSupplierSub'), words:'supplier call whatsapp contact', icon:RT_SVG('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>')},
  {id:'web', group:'more', name:()=>t('ricoToolWeb'), sub:()=>t('ricoToolWebSub'), words:'web internet search online', icon:RT_SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>')},
];
const ICON_CHECK_SM = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
// Only the tools this account can use (2026-12-08): Ahmad gets no Transfers or Ricotta Restaurant computer.
const ricoToolsOpen = ()=>RICO_TOOLS.filter(x=>!x.can || x.can());
const ricoToolById = id=>ricoToolsOpen().find(x=>x.id === id);
let ricoTM = null;   // the open tools list: {mode:'menu'|'mention', q, i}
function ricoToolsFor(q){
  // A word in the name (or a few English words) that starts with what was typed: "@st" finds Live stock.
  // Several words ("Live stock", "dollars and dinars") match when each one starts a word of the text, in any
  // order; letters are compared the way the rest of the app searches (Kurdish and Arabic forms, case).
  const norm = text=>{ const S = globalThis.RicottaSearch; return S?.normalize ? S.normalize(text) : String(text || '').toLowerCase().replace(/[\s_,.-]+/g, ' ').trim(); };
  const list = ricoToolsOpen();
  const want = norm(q).split(' ').filter(Boolean);
  if(!want.length) return list;
  const starts = text=>{ const parts = norm(text).split(' ').filter(Boolean); return want.every(w=>parts.some(p=>p.startsWith(w))); };
  // Best first: the shown name, then the few English words.
  const byName = list.filter(x=>starts(x.name()));
  const byWord = list.filter(x=>!byName.includes(x) && starts(x.words));
  return [...byName, ...byWord];
}
function ricoToolPills(){
  return (rico.tools || []).map(id=>{ const x = ricoToolById(id); if(!x) return '';
    return `<span class="rico-tool-pill">${x.icon}<span dir="auto">${esc(x.name())}</span><button type="button" data-tool-x="${esc(id)}" aria-label="${esc(t('ricoToolRemove')(x.name()))}">${ICON_CLOSE_SM}</button></span>`; }).join('');
}
function ricoRepaintTools(){
  const box = document.getElementById('ricoToolPills');
  if(box){ box.innerHTML = ricoToolPills(); box.querySelectorAll('[data-tool-x]').forEach(b=>b.onclick = ()=>{ rico.tools = rico.tools.filter(id=>id !== b.dataset.toolX); ricoRepaintTools(); document.getElementById('ricoInput')?.focus({preventScroll:true}); }); }
  document.getElementById('ricoComposer')?.classList.toggle('has-tools', !!rico.tools.length);
}
function ricoOpenTools(mode, q = ''){
  ricoTM = {mode, q, i:0};
  ricoPaintToolsMenu();
}
function ricoCloseTools(){
  if(!ricoTM) return;
  ricoTM = null; ricoPaintToolsMenu();
}
function ricoPaintToolsMenu(){
  const form = document.getElementById('ricoComposer'), btn = document.getElementById('ricoToolsBtn');
  let menu = document.getElementById('ricoToolsMenu');
  btn?.setAttribute('aria-expanded', String(!!ricoTM && ricoTM.mode === 'menu'));
  if(!ricoTM || !form){
    if(!menu) return;
    // The pills pour back into the + button; the "@" list just closes.
    if(menu.dataset.mode === 'menu' && btn && !ricoCalm()){ menu.id = ''; menu.inert = true; ricoDrops(menu, btn, false); }
    else menu.remove();
    return;
  }
  if(menu && menu.dataset.mode !== ricoTM.mode){ menu.remove(); menu = null; }
  const plus = ricoTM.mode === 'menu', fresh = !menu;
  if(fresh){
    form.insertAdjacentHTML('beforeend', `<div class="${plus ? 'rico-pills' : 'rico-tools-menu'}" id="ricoToolsMenu" data-mode="${ricoTM.mode}" role="dialog" aria-label="${esc(t('ricoTools'))}">
      <div class="rico-tools-list" id="ricoToolsList" role="listbox" aria-label="${esc(t('ricoTools'))}"></div>
      ${plus ? '' : `<p class="rico-tools-hint">${esc(t('ricoToolsHint'))}</p>`}</div>`);
    menu = document.getElementById('ricoToolsMenu');
    // Opens on the side with more room, and never runs off the window.
    const r = (plus && btn ? btn : form).getBoundingClientRect(), f = form.getBoundingClientRect(), top = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
    const above = r.top - top - 16, below = innerHeight - r.bottom - 16, down = below > above;
    menu.classList.toggle('down', down);
    menu.style.maxHeight = Math.max(120, plus ? (down ? below : above) : Math.min(440, down ? below : above)) + 'px';
    if(plus){
      if(document.documentElement.dir === 'rtl') menu.style.right = f.right - r.right - form.clientLeft + 'px'; else menu.style.left = r.left - f.left - form.clientLeft + 'px';
      if(down) menu.style.top = r.bottom - f.top + 8 + 'px'; else menu.style.bottom = f.bottom - r.top + 8 + 'px';
    }
  }
  ricoPaintToolsList();
  if(fresh && !plus){
    const mr = menu.getBoundingClientRect(), f = form.getBoundingClientRect(), fit = Math.min(Math.max(8, mr.left), Math.max(8, innerWidth - 8 - mr.width));
    if(Math.abs(fit - mr.left) > .5){ menu.style.left = (fit - f.left) + 'px'; menu.style.right = 'auto'; }
  }
  if(fresh && plus && btn && !ricoCalm()) ricoDrops(menu, btn, true);
}
function ricoPaintToolsList(){
  const list = document.getElementById('ricoToolsList');
  if(!list || !ricoTM) return;
  const plus = ricoTM.mode === 'menu', found = ricoToolsFor(ricoTM.q);
  ricoTM.i = Math.max(0, Math.min(ricoTM.i, found.length - 1));
  // The + menu: Add a photo and every tool, each a pill of its own (Rozh's video, 2026-12-21).
  if(plus){
    const pill = (attrs, icon, name, on)=>`<button type="button" role="option" class="rico-pill${on ? ' picked' : ''}" ${attrs} aria-selected="${!!on}"><span class="rico-pill-in">${icon}<b dir="auto">${esc(name)}</b>${on ? ICON_CHECK_SM : ''}</span></button>`;
    list.innerHTML = pill(`data-plus-photo ${rico.streaming ? 'disabled' : ''}`, ICON_CAMERA, t('ricoAddPhoto')) + found.map((x, n)=>pill(`data-tool="${esc(x.id)}" ${n === ricoTM.i && ricoTM.keys ? 'data-hl' : ''} title="${esc(x.sub())}"`, x.icon, x.name(), rico.tools.includes(x.id))).join('');
    list.querySelector('[data-plus-photo]').onclick = ()=>{ ricoCloseTools(); ricoPickPhoto(); };
  } else list.innerHTML = found.length ? found.map((x, n)=>{ const on = rico.tools.includes(x.id);
    return `<button type="button" role="option" class="rico-tool-row${n === ricoTM.i ? ' hl' : ''}${on ? ' picked' : ''}" data-tool="${esc(x.id)}" data-tool-group="${esc(x.group)}" aria-selected="${on}"><span class="rico-tool-ic">${x.icon}</span><span class="rico-tool-tx"><b dir="auto">${esc(x.name())}</b><small dir="auto">${esc(x.sub())}</small></span><span class="rico-tool-on" aria-hidden="true">${ICON_CHECK_SM}</span></button>`; }).join('')
    : `<div class="rico-tools-none">${esc(t('ricoToolsNone'))}</div>`;
  list.querySelectorAll('[data-tool]').forEach(row=>{
    row.onpointerdown = e=>e.preventDefault();   // keeps the typing place in the message
    row.onclick = ()=>ricoPickTool(row.dataset.tool);
  });
  list.querySelector('.hl,[data-hl]')?.scrollIntoView?.({block:'nearest'});
}
function ricoPickTool(id){
  if(!ricoToolById(id) || !ricoTM) return;
  const input = document.getElementById('ricoInput'), mode = ricoTM.mode;
  if(mode === 'mention' && input){
    // "@sto" before the typing place becomes the pill.
    const at = input.selectionStart ?? input.value.length, before = input.value.slice(0, at).replace(/(^|\s)@[^\s@]{0,24}$/, '$1');
    input.value = before + input.value.slice(at);
    input.setSelectionRange(before.length, before.length);
    input.dispatchEvent(new Event('input'));
  }
  if(mode === 'menu' && rico.tools.includes(id)) rico.tools = rico.tools.filter(x=>x !== id);
  else if(!rico.tools.includes(id)) rico.tools = [...rico.tools, id].slice(-6);
  ricoCloseTools(); ricoRepaintTools();
  input?.focus({preventScroll:true});
}
/* Arrow keys move in the list, Enter or Tab picks, Escape closes. Returns true when the key was used. */
function ricoToolsKey(e){
  if(!ricoTM) return false;
  const found = ricoToolsFor(ricoTM.q);
  if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(found.length){ ricoTM.i = ricoTM.mode === 'menu' && !ricoTM.keys ? (e.key === 'ArrowDown' ? 0 : found.length - 1) : (ricoTM.i + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; ricoTM.keys = true; ricoPaintToolsList(); } return true; }
  if((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing && found.length && (ricoTM.keys || ricoTM.mode !== 'menu')){ e.preventDefault(); ricoPickTool(found[ricoTM.i].id); return true; }
  if(e.key === 'Escape'){ e.preventDefault(); ricoCloseTools(); document.getElementById('ricoInput')?.focus({preventScroll:true}); return true; }
  return false;
}
document.addEventListener('pointerdown', e=>{ if(ricoTM && !e.target.closest?.('#ricoToolsMenu,#ricoToolsBtn')) ricoCloseTools(); });
/* On a computer a new chat has the message box right under "How can I help today?" (Rozh, 2026-12-04, like
   her photo); once the chat starts it sits at the bottom. On a phone it always stays at the bottom. */
function ricoDockComposer(down = false){
  const form = document.getElementById('ricoComposer'), spot = document.getElementById('ricoCompSpot'), stack = document.querySelector('.bottom-stack');
  if(!form) return;
  const mid = !down && spot && !isPhoneLayout() && !rico.messages.length && !rico.viewing;
  const home = mid ? spot : stack;
  if(!home || form.parentElement === home) return;
  const focused = document.activeElement === document.getElementById('ricoInput');
  if(mid) home.append(form); else home.prepend(form);
  if(focused) document.getElementById('ricoInput')?.focus({preventScroll:true});
}
// A resize can come while the page is still loading, before app.js has made state (seen once in the
// profile UI test on a phone screen as "state is not defined"), so it waits for state to exist.
addEventListener('resize', ()=>{ if(typeof state !== 'undefined' && state.view === 'assistant') ricoDockComposer(); });
function renderRicoComposer(){
  if(rico.viewing) return `<div class="rico-composer rico-composer-viewing" role="note">${ICON_LOCK_RO}<span>${esc(t('ricoViewFoot')(accountLabel(rico.viewing)))}</span></div>`;
  return `<form class="rico-composer${rico.photo ? ' has-photo has-text' : ''}" id="ricoComposer" autocomplete="off">
    <button type="button" id="ricoJumpLatest" class="rico-jump-latest" aria-label="${esc(t('ricoJumpLatest'))}" title="${esc(t('ricoJumpLatest'))}" hidden><span aria-hidden="true">↓</span></button>
    ${ricoPhotoChip()}
    <button type="button" class="rico-attach" id="ricoAttachBtn" hidden aria-label="${esc(t('ricoAddPhoto'))}" ${rico.streaming ? 'disabled' : ''}>${ICON_CAMERA}</button>
    <button type="button" class="rico-tools-btn rico-plus-btn" id="ricoToolsBtn" aria-label="${esc(t('ricoPlusMenu'))}" aria-haspopup="menu" aria-expanded="false" title="${esc(t('ricoPlusMenu'))}">${ICON_RICO_PLUS}</button>
    <div class="rico-tool-pills" id="ricoToolPills">${ricoToolPills()}</div>
    <label class="sr-only" for="ricoInput">${esc(t('ricoPlaceholder'))}</label>
    <textarea id="ricoInput" rows="1" maxlength="2000" enterkeyhint="send" placeholder="${esc(appOffline() ? t('offlineRicoShort') : t('ricoPlaceholder'))}" dir="auto"></textarea>
    <button type="button" class="rico-mine-btn" id="ricoMineBtn" aria-label="${esc(t('ricoMine'))}" title="${esc(t('ricoMine'))}" aria-expanded="false" ${rico.messages.filter(m=>m.role === 'user' && m.text).length > 1 ? '' : 'hidden'}>${RICO_MINE_IC}</button>
    ${rvButton()}
    <button type="submit" class="rico-send ${rico.streaming?'stop':''}" id="ricoSendBtn" aria-label="${esc(rico.streaming?t('ricoStop'):t('ricoSend'))}">${rico.streaming?ICON_STOP:ICON_SEND_UP}</button>
  </form>`;
}
/* A photo to send with the next message: made smaller here (1600 pixels at most, as for receipts), sent
   only with that one message and never kept in the chat. */
function ricoPhotoChip(){
  return rico.photo ? `<div class="rico-photo-chip"><img src="${esc(rico.photo.thumb)}" alt=""><button type="button" class="rico-photo-x" data-rico-photo-x aria-label="${esc(t('ricoRemovePhoto'))}">${ICON_CLOSE_SM}</button></div>` : '';
}
async function ricoReadPhoto(file){
  const img = await globalThis.createImageBitmap(file).catch(()=>null);
  if(!img) return null;
  const draw = max=>{ const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; };
  const data = draw(1600).toDataURL('image/jpeg', .82).split(',')[1], thumb = draw(320).toDataURL('image/jpeg', .7);
  img.close?.();
  return data && data.length < 4_000_000 ? {data, thumb} : null;
}
function ricoPickPhoto(){
  if(rico.streaming) return;
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'image/*';
  const account = state.account;
  pick.onchange = async ()=>{
    const f = pick.files?.[0]; if(!f) return;
    const photo = await ricoReadPhoto(f);
    if(state.account !== account) return;
    if(!photo){ toast(t('ricoPhotoFailed'), 'warn'); return; }
    rico.photo = photo;
    ricoRepaintPhoto();
    document.getElementById('ricoInput')?.focus({preventScroll:true});
  };
  pick.click();
}
function ricoRepaintPhoto(){
  const form = document.getElementById('ricoComposer');
  if(!form) return;
  form.querySelector('.rico-photo-chip')?.remove();
  if(rico.photo) form.insertAdjacentHTML('afterbegin', ricoPhotoChip());
  form.classList.toggle('has-photo', !!rico.photo);
  form.classList.toggle('has-text', !!rico.photo || !!document.getElementById('ricoInput')?.value.trim());
  const x = form.querySelector('[data-rico-photo-x]');
  if(x) x.onclick = ()=>{ rico.photo = null; ricoRepaintPhoto(); };
}
/* Async consent and chat replies belong to the chat that started them. */
function ricoContext(){ return {epoch:rico.epoch, account:state.account}; }
function ricoContextCurrent(context){ return context.epoch === rico.epoch && context.account === state.account; }
function ricoDraftKey(account = state.account){ return 'ricoDraft:' + account; }
function ricoReadDraft(){
  // The legacy key had no owner. Never assign its contents to the next person signing in.
  lset('ricoDraft', null);
  return state.account ? lget(ricoDraftKey()) : null;
}

// Only the direct composer may start an owner-only WhatsApp review send. Other Rico entry
// points (scheduled prompts, chat retries, suggestions) must never interpret old text as consent.
let ricoReviewSendBusy = null;
function ricoReviewSendIntent(text){
  const command=String(text).normalize('NFC').trim().toLowerCase().replace(/[ \t]+/g,' ').replace(/[.!؟]$/,'');
  return /^(?:(?:rico|ricotta assistant|gemini),? )?send this order$/.test(command) || /^(?:(?:ریکۆ|یاریدەدەری ریکۆتا|gemini|جێمینای)[،,]? )?ئەم داواکارییە بنێرە$/.test(command)
    || /^(?:(?:ريكو|مساعد ريكوتا|gemini|جيميني)[،,]? )?[أا]رسل هذا الطلب$/.test(command);
}
async function ricoSendDraftForReview(context, photo){
  const show=message=>showAlert(message,{title:t('ricoReviewSendTitle')});
  const warn=key=>show(esc(t(key)));
  if(!ricoContextCurrent(context) || (ricoReviewSendBusy && ricoContextCurrent(ricoReviewSendBusy))) return false;
  if(!isRozha() || !canDo('send') || rico.viewing){ warn('ricoReviewSendDenied'); return false; }
  if(photo){ warn('ricoReviewSendPhoto'); return false; }
  const cart={...state.cart}, items=Object.values(cart);
  if(!items.length){ warn('ricoReviewSendEmpty'); return false; }
  const {account,enabled,busy,pending,base,conflicts,revision}=sharedDraft;
  if(account!==state.account || !enabled || busy || pending || conflicts.length || !Number.isSafeInteger(revision) || revision<0
    || items.some(q=>!validOrderQuantity(q) || q<=0) || draftChanges(base,cart).length || Object.keys(draftUnitChanges(sharedDraft.baseUnits,cart)).length){
    warn('ricoReviewSendSync'); return false;
  }
  ricoReviewSendBusy=context;
  try{
    const r=await api('rico/orders/review-send',{method:'POST',body:{cart,revision,language:state.lang},timeout:65000}).catch(()=>null);
    if(!ricoContextCurrent(context) || r?.stale) return false;
    if(!r || r.status===0 || r.status>=500){ warn('ricoReviewSendUnknown'); return true; }
    if(!r.ok){
      warn(r.status===403 ? 'ricoReviewSendDenied' : r.status===409 ? 'ricoReviewSendSync' : r.status===404 ? 'ricoReviewSendDisabled'
        : r.status===422 ? 'ricoReviewSendInvalid' : 'ricoReviewSendBlocked');
      return false;
    }
    if(!Array.isArray(r.data?.results) || !r.data.results.length){ warn('ricoReviewSendUnknown'); return true; }
    const labels=new Map([['sent','ricoReviewSendAccepted'],['duplicate','ricoReviewSendDuplicate'],
      ['uncertain','ricoReviewSendUncertain'],['failed','ricoReviewSendFailed']]);
    const rows=r.data.results.map(v=>`<div><b dir="auto">${esc(v?.supplier || t('noSupplier'))}</b>: ${esc(t(v?.error === 'window_closed' ? 'ricoReviewSendWindow' : labels.get(v?.status) || 'ricoReviewSendUncertain'))}</div>`).join('');
    show(`<p>${esc(t('ricoReviewSendOwnerOnly'))}</p>${rows}`);
    return true;
  }finally{
    if(ricoReviewSendBusy===context) ricoReviewSendBusy=null;
  }
}

/* ---------- Events ---------- */
function attachAssistantEvents(){
  const input = document.getElementById('ricoInput');
  const form = document.getElementById('ricoComposer');
  if(input){
    // The send button lights up once there is something to send (like ChatGPT's).
    const grow = ()=>{ input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; form?.classList.toggle('has-text', !!input.value.trim() || !!rico.photo); };
    input.addEventListener('input', grow);
    input.addEventListener('keydown', e=>{
      if(ricoToolsKey(e)) return;
      if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); form.requestSubmit(); }
    });
    // "@" and a name opens the tools list right where you type.
    input.addEventListener('input', ()=>{
      const m = /(^|\s)@([^\s@]{0,24})$/.exec(input.value.slice(0, input.selectionStart ?? input.value.length));
      if(m){ if(ricoTM?.mode === 'mention'){ ricoTM.q = m[2]; ricoTM.i = 0; ricoPaintToolsList(); } else ricoOpenTools('mention', m[2]); }
      else if(ricoTM?.mode === 'mention') ricoCloseTools();
    });
    input.addEventListener('focus', ()=>document.body.classList.add('rico-composing'));
    // Leaving the box gives the page more room at the bottom: stay at the newest message if we were there.
    input.addEventListener('blur', ()=>setTimeout(()=>{ if(document.activeElement?.id==='ricoInput') return; const near = ricoNearBottom(); document.body.classList.remove('rico-composing'); if(near && rico.messages.length) ricoScroll(false); }, 120));
    const draft = ricoReadDraft(); if(draft && !input.value){ input.value = draft; grow(); }
    const draftAccount = state.account;
    input.addEventListener('input', ()=>{ if(state.account === draftAccount) lset(ricoDraftKey(draftAccount), input.value || null); });
  }
  document.getElementById('ricoAttachBtn')?.addEventListener('click', ricoPickPhoto);
  // Keep the composer in place between press and release while typing.
  document.getElementById('ricoToolsBtn')?.addEventListener('mousedown',e=>{ if(document.activeElement===input) e.preventDefault(); });
  document.getElementById('ricoToolsBtn')?.addEventListener('click', ()=>ricoTM?.mode === 'menu' ? ricoCloseTools() : ricoOpenTools('menu'));
  rvBind(form);
  ricoTM = null;
  ricoRepaintPhoto(); ricoRepaintTools();
  ricoDockComposer();
  if(form) form.onsubmit = async e=>{
    e.preventDefault();
    if(rico.streaming){ ricoStop(); return; }
    if(ricoReviewSendBusy && ricoContextCurrent(ricoReviewSendBusy)) return;
    if(offlineBlocked('offlineRicoNet')) return;   // the message stays in the box
    // A photo alone asks what is in it.
    const photo = rico.photo, text = input.value.trim() || (photo ? t('ricoPhotoAsk') : '');
    if(!text) return;
    const context = ricoContext(), tools = (rico.tools || []).slice();
    const clearComposer=()=>{
      input.value = ''; input.style.height = 'auto'; form.classList.remove('has-text'); lset(ricoDraftKey(), null);
      rico.photo = null; ricoRepaintPhoto();
      if(rico.tools?.length){ rico.tools = []; ricoCloseTools(); ricoRepaintTools(); }
    };
    if(ricoReviewSendIntent(text)){
      // Do not feed commands/results to the AI or retry them through chat history.
      const used=await withBusy(document.getElementById('ricoSendBtn'),()=>ricoSendDraftForReview(context,photo));
      if(used && ricoContextCurrent(context) && input.value.trim()===text && rico.photo===photo) clearComposer();
      return;
    }
    if(!(await aiConsent()) || !ricoContextCurrent(context)) return;   // the message stays in the box
    clearComposer();
    ricoAsk(text, {...(photo ? {photo} : {}), ...(tools.length ? {tools} : {})});
  };
  document.getElementById('ricoNewBtn')?.addEventListener('click', ()=>ricoNewChat());
  document.getElementById('ricoHistBtn')?.addEventListener('click', ()=>ricoOpenHistory());
  document.querySelectorAll('.rico-head [data-rico-settings-open]').forEach(b=>b.onclick = openRicoSettings);
  // The sidebar never touches the page or the focus, so it fills in even while someone is typing.
  if(rico.chats === null) ricoLoadChats().then(()=>{ if(state.view === 'assistant') syncRicoSide(); });
  attachRicoThreadEvents(document.getElementById('mainContent') || document);
  document.querySelectorAll("[data-shift-open]").forEach(b=>b.onclick=()=>openShiftWorkspace());
  document.querySelectorAll('[data-shift-card]').forEach(b=>b.onclick=()=>{
    const [mi,id]=b.dataset.shiftCard.split('|'), p=rico.messages[mi]?.proposals?.find(x=>x.id===id);
    if(p)openShiftWorkspace(p.mode,p.shortage);
  });
  attachRicoChips();
  const jump = document.getElementById('ricoJumpLatest'), scroll = scrollBox();
  if(jump){
    const update = ()=>{ jump.hidden = !rico.messages.length || ricoNearBottom(); };
    jump.onclick = ()=>ricoScroll(true);
    scroll.removeEventListener('scroll', scroll.ricoJumpUpdate);
    scroll.ricoJumpUpdate = update;
    scroll.addEventListener('scroll',update,{passive:true});
    update();
  }
  if(rico.messages.length) ricoScroll(false);
  ricoMarkInboxRead();
}
/* ---------- Rico's answer coming in ----------
   Rozh (2026-12-22): the screen must stay still while he answers. The text arrives in uneven lumps, so it is
   shown at an even pace, a word at a time. Only the new words are added to the page: nothing already there is
   drawn again, so no word, card or picture blinks or starts over. The page glides after the last line. */
const ricoCardsIn = new WeakSet();   // cards already on the page
const ricoCalm = ()=>reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches;
const ricoPacing = m=>m._show !== undefined && m._show < m.text.length;
/* The text so far, without marks that are only half here: an open ** or `, a list dash with no words yet, a
   table row still arriving. They would show as symbols and then jump into shape. */
function ricoPartial(s){
  s = s.replace(/(?:\[\[[^\]]*\]?|<<\/?\w*>?)$/, '');
  const lines = s.split('\n');
  if(/^\s*(?:[-•*]|\d+[.)]?|#{1,4})?\s*$/.test(lines.at(-1)) || (/^\s*\|/.test(lines.at(-1)) && !/\|.*\|\s*$/.test(lines.at(-1)))) lines.pop();
  let k = lines.length;
  while(k && /^\s*\|.*\|\s*$/.test(lines[k - 1])) k--;
  if(k < lines.length && !/^[\s|:-]*-{2,}[\s|:-]*$/.test(lines[k + 1] || '')) lines.length = k;
  if(!lines.length) return '';
  let last = lines.pop().replace(/\*+$/, x=>x.length === 2 ? x : '');
  if((last.match(/\*\*/g) || []).length % 2) last = /\*\*\s*$/.test(last) ? last.replace(/\*\*\s*$/, '') : last.trimEnd() + '**';
  if((last.match(/`/g) || []).length % 2) last = /`$/.test(last) ? last.slice(0, -1) : last + '`';
  return [...lines, last].join('\n');
}
/* Moves the shown part on to the next word, at the pace the text comes in. */
function ricoPace(i, m){
  if(m._show === undefined || m._raf) return;
  let at = performance.now(), pos = m._show, speed = 110;
  const step = now=>{
    m._raf = 0;
    if(rico.messages[i] !== m) return;
    const dt = Math.min(.1, (now - at) / 1000), left = m.text.length - pos;
    at = now;
    speed += (Math.max(110, left / .45) - speed) * Math.min(1, dt * 6);
    pos = Math.min(m.text.length, pos + speed * dt);
    let to = Math.floor(pos);
    if(to < m.text.length){ const cut = m.text.slice(0, to + 1).search(/\s\S*$/); to = Math.max(m._show, cut < 0 ? 0 : cut + 1); }
    // The last word may still be growing: it waits for the space after it, or for the end of the answer.
    if(to >= m.text.length && m.streaming && !m.statusKey){ const cut = m.text.search(/\s\S*$/); to = Math.max(m._show, cut < 0 ? 0 : cut + 1); }
    const stop = ricoMade.gate(i, m, to);
    if(stop !== to) to = pos = stop;
    if(to !== m._show || m._paint){ m._show = to; m._paint = false; if(ricoPacing(m)) ricoPaintText(i, m); else ricoPaintMessage(i); }
    if(ricoMade.busy(m) || (ricoPacing(m) && !(m.streaming && !m.statusKey && pos >= m.text.length))) m._raf = requestAnimationFrame(step);
  };
  m._raf = requestAnimationFrame(step);
}
/* Each word in its own span, so a new one can fade in through Rico's green (Rozh's video, 2026-12-21).
   Words that were already shown don't fade again. */
function ricoRevealWords(root){
  for(const el of root.matches?.('.rico-msg.bot') ? [root] : root.querySelectorAll('.rico-msg.bot')){
    const m = rico.messages[Number(el.id.replace('rico-m-', ''))], text = el.querySelector('.rico-text');
    if(m && text) ricoWrapWords(text, m);
  }
}
function ricoWrapWords(text, m){
  if(m._show === undefined) return;                               // an old answer: shown as it is
  const walker = document.createTreeWalker(text, window.NodeFilter.SHOW_TEXT, {acceptNode:n=>n.parentElement.closest('pre,code,svg') ? window.NodeFilter.FILTER_REJECT : window.NodeFilter.FILTER_ACCEPT});
  const nodes = [];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  let k = 0;
  const seen = m._seen || 0;
  for(const node of nodes){
    const frag = document.createDocumentFragment();
    for(const part of node.data.split(/(\s+)/)){
      if(!part || /^\s+$/.test(part)){ if(part) frag.append(part); continue; }
      const span = document.createElement('span');
      span.className = k++ < seen ? 'rw' : 'rw new';
      span.textContent = part;
      frag.append(span);
    }
    node.replaceWith(frag);
  }
  m._seen = Math.max(seen, k);
}
/* Makes `a` look like `b`, keeping every part that is already right. */
function ricoMorph(a, b){
  const A = [...a.childNodes], B = [...b.childNodes];
  for(let i = 0; i < Math.max(A.length, B.length); i++){
    const x = A[i], y = B[i];
    if(!y) x.remove();
    else if(!x) a.append(y);
    else if(x.nodeName !== y.nodeName) x.replaceWith(y);
    else if(x.nodeType === 3){ if(x.data !== y.data) x.data = y.data; }
    else if(x.classList?.contains('rw')){ if(x.textContent !== y.textContent) x.textContent = y.textContent; }
    else {
      for(const at of [...y.attributes]) if(at.name !== 'style' && x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
      for(const at of [...x.attributes]) if(at.name !== 'style' && !y.hasAttribute(at.name)) x.removeAttribute(at.name);
      ricoMorph(x, y);
    }
  }
}
/* Remembers how each part of a message was drawn, to tell later whether it changed. */
function ricoStamp(msg){ for(const el of msg.querySelector('.rico-col')?.children || []) el._src = el.outerHTML; }
const ricoPartKey = el=>el.dataset.card ? 'card:' + el.dataset.card : el.classList[0] || el.nodeName;
/* The part of an answer that is on the page so far; while a table is being made, its dots card (rico-made.js). */
const ricoShown = m=>ricoFormat(ricoPartial(m.text.slice(0, m._show))) + (ricoMade.waiting(m) ? ricoMade.card() : '');
function ricoPaintText(i, m){
  const text = document.querySelector(`#rico-m-${i} .rico-text`);
  if(!text){ ricoPaintMessage(i); return; }
  const near = ricoNearBottom(), fresh = document.createElement('div');
  fresh.innerHTML = ricoShown(m);
  ricoWrapWords(fresh, m);
  ricoMorph(text, fresh);
  if(near) ricoFollow();
}
function attachRicoThreadEvents(root){
  attachCharts(root);
  if(root.nodeType){ (root.matches('.rico-msg') ? [root] : root.querySelectorAll('.rico-msg')).forEach(ricoStamp); ricoRevealWords(root); }
  root.querySelectorAll('[data-rico-src]').forEach(ricoSourceCard);
  ricoLoadWebPhotos(root);
  ricoLoadSiteIcons(root);
  root.querySelectorAll('[data-rico-copy]').forEach(button=>button.onclick = async()=>{
    const reply = rico.messages[Number(button.dataset.ricoCopy)];
    if(reply?.role !== 'assistant' || !reply.text || reply.streaming) return;
    try{ await navigator.clipboard.writeText(reply.text); toast(t('ricoReplyCopied')); }
    catch{ toast(t('ricoReplyCopyFailed'), 'error'); }
  });
  root.querySelectorAll('[data-rico-ask]').forEach(b=>b.onclick=()=>{
    // These two are answered on this phone, as a receipt and a checklist.
    if(b.dataset.ricoAction === 'last_order' && canOpen('history')) return ricoAnswerLastOrder(b.dataset.ricoAsk);
    ricoAsk(b.dataset.ricoAsk, {quickAction:b.dataset.ricoAction});
  });
  root.querySelectorAll('[data-receipt-same]').forEach(b=>b.onclick=()=>ricoReceiptToCart(rico.messages[+b.dataset.receiptSame]));

  root.querySelectorAll('[data-rico-chat]').forEach(b=>b.onclick=()=>ricoOpenChat(b.dataset.ricoChat));
  root.querySelectorAll('[data-rico-history]').forEach(b=>b.onclick=()=>ricoOpenHistory());
  root.querySelectorAll('[data-rico-steps]').forEach(d=>d.ontoggle=()=>{ const m=rico.messages[+d.dataset.ricoSteps]; if(m) m.stepsOpen=d.open; });
  root.querySelectorAll('[data-rico-scope-check]').forEach(b=>b.onchange=()=>{
    const i = Number(b.dataset.ricoScopeCheck), picker = rico.messages[i]?.picker;
    if(!picker || picker.chosen) return;
    picker.selectedIds = [...root.querySelectorAll(`[data-rico-scope-check="${i}"]:checked`)].map(input=>input.value);
    const apply = root.querySelector(`[data-rico-scope-selected="${i}"]`);
    if(apply){ apply.disabled = !picker.selectedIds.length; apply.textContent = t('ricoPrepareSelected')(picker.selectedIds.length); }
  });
  root.querySelectorAll('[data-rico-scope-all]').forEach(b=>b.onclick=()=>ricoChooseScope(Number(b.dataset.ricoScopeAll), state.suppliers.map(s=>s.id)));
  root.querySelectorAll('[data-rico-scope-selected]').forEach(b=>b.onclick=()=>ricoChooseScope(Number(b.dataset.ricoScopeSelected), rico.messages[Number(b.dataset.ricoScopeSelected)]?.picker?.selectedIds || []));
  root.querySelectorAll('[data-rico-late]').forEach(b=>b.onclick=()=>{
    const s = state.suppliers.find(x=>x.id===b.dataset.ricoLate);
    if(s) ricoAsk(t('ricoPreparePrompt')(s.name));
  });
  root.querySelectorAll('[data-rico-mx]').forEach(b=>b.onchange=()=>{ const [mi,id,eid]=b.dataset.ricoMx.split('|'), p=ricoFind(+mi,id); if(!p) return; const off=new Set(p.off||[]); if(b.checked) off.delete(eid); else off.add(eid); p.off=[...off]; ricoPaintMessage(+mi); });
  root.querySelectorAll('[data-rico-apply]').forEach(b=>b.onclick=()=>{ const [mi,id]=b.dataset.ricoApply.split('|'); ricoApply(+mi, id, b); });
  root.querySelectorAll('[data-rico-dismiss]').forEach(b=>b.onclick=()=>{ const [mi,id]=b.dataset.ricoDismiss.split('|'); ricoSetStatus(+mi, id, 'dismissed'); });
  root.querySelectorAll('[data-rico-undo]').forEach(b=>b.onclick=()=>{ const [mi,id]=b.dataset.ricoUndo.split('|'); ricoUndo(+mi, id); });
  // A file Rico offered: made here and handed over (share sheet on a phone, a download on a computer).
  root.querySelectorAll('[data-rico-file]').forEach(b=>b.onclick=()=>withBusy(b, async()=>{
    // While the file is really being made, the dots are on its card; they become the card again when it is ready.
    let made = false; ricoMade.start(b.closest('.rico-msg'), ()=>b.isConnected ? b : null, {min:500, ready:()=>made});
    try{ return await ricoMakeFile({...b.dataset}); } finally{ made = true; }
  }));
  root.querySelectorAll('[data-rico-open]').forEach(b=>b.onclick=()=>{
    const screen = b.dataset.ricoOpen, sup = b.dataset.ricoSup;
    if(screen === 'send'){ startSendQueue().then(ok=>{ if(!ok) goView('order'); }); return; }
    if(!canOpen(screen)) return;
    if(screen === 'order' && sup && state.suppliers.some(s=>s.id===sup)) state.orderTab = sup;
    goView(screen);
  });
  root.querySelectorAll('[data-rico-place]').forEach(b=>b.onclick=()=>openAppPlace(b.dataset.ricoPlace));
  root.querySelectorAll('[data-rico-transfer]').forEach(b=>b.onclick=async()=>{
    const id = b.dataset.ricoTransfer;
    if(!canOpen('transfers')) return;
    goView('transfers');
    // Transfers reads its list again when it opens; the draft opens once it is there.
    for(let i=0; i<40 && !tfFind(id); i++) await new Promise(r=>setTimeout(r, 250));
    if(state.view === 'transfers' && tfFind(id)) tfOpen(id);
  });
  // A row of "Needs you": opens that receipt or transfer (each screen reads its list as it opens).
  // Invoice files (a month's report, or the last prices): made here, then handed over.
  ricoResearchAttach(root);
  root.querySelectorAll('[data-inv-file]').forEach(b=>b.onclick=()=>{
    const p = rico.messages.flatMap(m=>m.proposals || []).find(x=>x.id === b.dataset.invCard);
    if(!p) return;
    withBusy(b, ()=>p.kind === 'invoice_report' ? exportInvoices(p.month, p.supplier, b.dataset.invFile) : p.kind === 'compare' ? exportRicoCompare(p, b.dataset.invFile) : exportPriceLookup(p, b.dataset.invFile));
  });
  root.querySelectorAll('[data-rico-need]').forEach(b=>b.onclick=async()=>{
    const [type, id] = b.dataset.ricoNeed.split('|'), view = type === 'receipt' ? 'receipts' : 'transfers';
    if(!canOpen(view)) return;
    goView(view);
    const find = type === 'receipt' ? rrFind : tfFind, open = type === 'receipt' ? rrOpen : tfOpen;
    for(let i=0; i<40 && !find(id); i++) await new Promise(r=>setTimeout(r, 250));
    if(state.view === view && find(id)) open(id);
  });
  root.querySelectorAll('[data-routine-fill]').forEach(b=>b.onclick=()=>{ const m = rico.inbox.find(x=>String(x.id) === b.dataset.routineFill); if(!ricoFillRoutineOrder(m)) toast(t('saveFailed'), 'warn'); });
  root.querySelectorAll('[data-routine-ask]').forEach(b=>b.onclick=()=>ricoAskScheduled(b.dataset.routineAsk));
  root.querySelectorAll('[data-rico-settings]').forEach(b=>b.onclick=()=>{ goView('settings'); });
  root.querySelectorAll('[data-rico-retry]').forEach(b=>b.onclick=()=>{
    const failure = ricoRetryExchange(rico.messages, Number(b.dataset.ricoRetry));
    if(!failure || rico.viewing || rico.streaming) return;
    const {question} = failure;
    ricoAsk(question.text, {retryFrom:failure, tools:question.tools, ...(question.photoData ? {photo:{data:question.photoData, thumb:question.photoThumb}} : {})});
  });
}

function ricoOrderIntent(text){
  return /(?:prepare|make|do|build).*(?:today|today’s|todays).*(?:order)|(?:today|today’s|todays).*(?:order)/i.test(text)
    || /(?:داواکاری|داواکردن).*ئەمڕۆ|ئەمڕۆ.*(?:داواکاری|داواکردن)/.test(text)
    || /(?:طلب|طلبية|طلبات).*اليوم|اليوم.*(?:طلب|طلبية|طلبات)/.test(text);
}
function ricoChooseScope(i, ids){
  const picker = rico.messages[i]?.picker;
  const chosen = [...new Set(ids)].filter(id=>state.suppliers.some(s=>s.id===id));
  if(!picker || picker.chosen || !chosen.length || rico.streaming) return;
  picker.chosen = true;
  ricoPaintMessage(i);
  const names = chosen.map(id=>state.suppliers.find(s=>s.id===id).name);
  ricoAsk(t('ricoScopedPrompt')(names), {quickAction:'prepare_order', supplierIds:chosen});
}

/* ---------- Talking to the server ---------- */
function ricoHistoryForServer(){
  return rico.messages.filter(m=>!m.streaming && !(m.role==='assistant' && !m.text && !(m.proposals||[]).length)).slice(-RICO_HISTORY_SENT).map(m=>{
    let content = ricoClean(m.text);
    (m.proposals||[]).forEach(p=>{
      const what = {order:`order draft (${(p.lines||[]).length} items)`, new_item:`add item "${p.name}"`, edit_item:`edit item "${p.name}"`, item_aliases:`update aliases for ${(p.entries||[]).length} items`, new_supplier:`add supplier "${p.name}"`, stock_level:`save stock counts or order levels for ${(p.entries || []).length} items`, notify:'notification', open:p.place ? `open ${p.place} (find_in_app)` : `open ${p.screen}`, transfer_draft:`transfer draft ${p.from} to ${p.to} (saved as a draft)`, routine:`save routine "${p.routine?.text}" (${p.routine?.kind}) at ${p.routine?.time}`, routine_change:`${p.action} the saved task "${p.before}"`, stock_list:p.mode === 'missing_price' ? 'stock items without a usable last purchase price' : p.mode === 'search' ? `stock of "${p.query}" in ${p.storage}` : `list of what is low in ${p.storage}`, rr_link:`button to open Ricotta Restaurant ${p.page}`, needs_list:'list of what needs the person', price_list:'list of price changes', spend:`spending for ${p.period}`, invoice_report:`invoice report for ${p.month}${p.supplier ? ' (' + p.supplier + ')' : ''} with PDF and Excel`, invoice_research:ricoResearchNote(p), price_lookup:`last prices${p.query ? ' for "' + p.query + '"' : ''}${p.storage ? ' of items going to ' + p.storage : ''} with PDF and Excel`, chart:`chart of ${p.data} by ${p.group}, ${p.from} to ${p.to}`, kitchen_check:'list of what the kitchen check found', streak:`bring back the ${p.days}-day streak`, compare:`comparison of ${p.a?.from} to ${p.a?.to} with ${p.b?.from} to ${p.b?.to} (${p.main}) with Excel and PDF`, contact:`Call and WhatsApp buttons for ${p.name}`}[p.kind] || p.kind;
      content += ['supplier_quotes','stock_list','needs_list','price_list','spend','rr_link','invoice_report','invoice_research','price_lookup','compare','contact','chart','kitchen_check'].includes(p.kind) ? `\n[card ${what}: shown]` : `\n[card ${what}: ${p.status || 'waiting for the person'}]`;
    });
    if(m.role === 'user' && m.photo) content = '[photo] ' + content;
    return {role:m.role, content: content.trim() || '…'};
  });
}
function ricoStop(){
  if(rico.abort){ rico.abort.abort(); rico.abort = null; }
}
function ricoShowNewTurns(count = 2){
  // Asked from the small chat over another screen: the answer comes there.
  if(state.view !== 'assistant' && document.getElementById('ricoMini')){ ricoMiniPaint(); return; }
  if(state.view !== 'assistant'){ goView('assistant'); return; }
  const thread = document.getElementById('ricoThread');
  if(!thread || rico.viewing || thread.classList.contains('read-only')){ render(); return; }
  const start = rico.messages.length - count;
  if(start === 0){
    const form = document.getElementById('ricoComposer'), from = form?.getBoundingClientRect();
    thread.closest('.rico-page')?.classList.remove('empty');
    ricoDockComposer(true);   // the message box goes back down before the welcome is cleared
    thread.replaceChildren();
    const to = form?.getBoundingClientRect();
    if(to && !ricoCalm() && Math.abs(to.top - from.top) > 4) form.animate([{translate:`${from.left - to.left}px ${from.top - to.top}px`}, {translate:'0 0'}], {duration:460, easing:'cubic-bezier(.22,.8,.2,1)'});
  }
  ricoPaintReads();   // Read stays under the newest message only
  const batch = document.createElement('template');
  batch.innerHTML = rico.messages.slice(start).map((m, i)=>ricoTimeDivider(rico.messages[start+i-1], m) + renderRicoMessage(m, start+i)).join('');
  const messages = batch.content.querySelectorAll('.rico-msg');
  thread.append(batch.content);
  messages.forEach(attachRicoThreadEvents);
  ricoRefreshComposer(); ricoRefreshHead();
}
const RICO_RETRY_ERRORS = new Set(['offline','busy','failed','model_unavailable','bad_request','stopped']);
const ricoMayHaveActed = (question, steps)=> /(?:\b(?:send|submit|publish|approve|place|delete|cancel)\b.{0,60}\b(?:order|receipt|transfer|message|reminder|task)s?\b|[بب]نێر|پەسەند بکە|سڕەوە|أرسل|أرسِل|احذف|وافق)/iu.test(question)
  || steps.some(k=>/^(?:send_|save_|delete_|apply_|approve_|submit_)/.test(k));
function ricoRetryExchange(messages, i){
  if(i !== messages.length - 1 || i < 1) return null;
  const reply = messages[i], question = messages[i-1];
  // A card may be a live or pending action, so never start the same action again on Retry.
  if(reply.role !== 'assistant' || reply.streaming || !RICO_RETRY_ERRORS.has(reply.error)
    || reply.proposals?.length || reply.receipt || question.role !== 'user' || (question.photo && !question.photoData)
    || ricoMayHaveActed(String(question.text || ''),reply.steps || [])) return null;
  return {question, reply};
}
function ricoRestoredMessages(raw){
  const messages = raw.map(m=>({...m, proposals:(m.proposals||[]).map(p=>({...p, undo:undefined,
    status:!p.status || p.status === 'pending' || p.status === 'saving' ? 'expired' : p.status}))}));
  const last = messages.at(-1);
  // A saved question with no reply (the app closed, or the request didn't finish) must not look answered.
  if(last?.role === 'user') messages.push({role:'assistant',text:'',error:'failed',proposals:[],ts:Number(last.ts)||Date.now()});
  return messages;
}
const RICO_SEEN_AFTER = 600;
async function ricoAsk(text, options = {}){
  if(rico.streaming || !state.account) return;
  const context = ricoContext();
  if(!(await aiConsent()) || !ricoContextCurrent(context) || rico.streaming) return;
  if(options.retryFrom){
    const failed = ricoRetryExchange(rico.messages,rico.messages.length-1);
    if(!failed || rico.viewing || failed.question !== options.retryFrom.question || failed.reply !== options.retryFrom.reply) return;
    rico.messages.splice(-2,2);
  }
  const scopeIds = options.supplierIds || [];
  const named = state.suppliers.filter(s=>String(text).toLocaleLowerCase().includes(s.name.toLocaleLowerCase())).map(s=>s.id);
  if(rico.viewing){ rico.viewing = null; rico.messages = []; rico.chatId = null; }
  const photo = options.photo && typeof options.photo.data === 'string' ? options.photo : null;
  const scheduled = !options.quickAction && /\b(remind|schedul\w*|every|tomorrow|daily|weekly)\b|\d\s*(?:am|pm)\b|بیرم بخەرەوە|خشتە|هەموو ڕۆژ|سبەی|ذكّر|ذكرني|جدول|كل يوم|غد[اً]?/iu.test(text);
  const prepareNow = options.quickAction === 'prepare_order' || (!scheduled && ricoOrderIntent(text));
  if(!photo && prepareNow && !scopeIds.length && !named.length){
    rico.messages.push({role:'user', text, ts:Date.now()});
    rico.messages.push({role:'assistant', text:t('ricoChooseSuppliers'), picker:{selectedIds:[], chosen:false}, ts:Date.now()});
    ricoSaveSoon();
    if(options.retryFrom && state.view === 'assistant') render(); else ricoShowNewTurns();
    ricoScroll(true);
    return;
  }
  if(!photo && named.length && prepareNow && !scopeIds.length){
    options = {quickAction:'prepare_order', supplierIds:named};
  }
  const previousView = state.view;
  const picked = Array.isArray(options.tools) ? options.tools.filter(id=>ricoToolById(id)).slice(0, 6) : [];
  rico.messages.push({...(photo ? {role:'user', text, ts:Date.now(), photo:true, photoThumb:photo.thumb, photoData:photo.data} : {role:'user', text, ts:Date.now()}), ...(picked.length ? {tools:picked} : {})});
  const bot = {role:'assistant', text:'', proposals:[], steps:[], log:[], streaming:true, held:true, statusKey:'thinking', ts:Date.now(), _show:ricoCalm() ? undefined : 0};
  rico.messages.push(bot);
  ricoSaveSoon();
  rico.streaming = true;
  if(options.retryFrom && state.view === 'assistant') render(); else ricoShowNewTurns();
  ricoScroll(true);
  const idx = rico.messages.length - 1;
  const controller = new AbortController();
  rico.abort = controller;
  let frame = 0;
  const paint = ()=>{ if(frame) return; frame = requestAnimationFrame(()=>{ frame = 0; if(ricoContextCurrent(context)) ricoPaintMessage(idx); }); };
  // The chat's id lets the server keep what Rico looked up for his next answer (not in a temporary chat).
  if(!rico.temp && !rico.chatId) rico.chatId = globalThis.crypto?.randomUUID?.() || 'c' + Date.now();
  const body = {
    chatId: rico.temp ? undefined : rico.chatId,
    messages: ricoHistoryForServer(), lang: state.lang, screen: previousView,
    autoOrder: ricoAutoOrder(), cart: Object.fromEntries(Object.entries(state.cart).filter(([,q])=>q>0)), cartUnits: cleanUnits(cartUnits(), state.cart),
    quickAction: options.quickAction || undefined, supplierIds: options.supplierIds || undefined, style: typeof ricoStyle === 'function' ? ricoStyle() : undefined,
    image: photo ? photo.data : undefined,
    tools: picked.length ? picked : undefined,
  };
  // Seen first, then the answer (Rozh, 2026-12-24): Seen comes at least half a second after sending, and nothing
  // of the answer shows before it. What arrives meanwhile waits here and is shown in order.
  const asked = rico.messages[idx - 1], waiting = [], sentAt = Date.now();
  let opening = null, open = false;
  const show = ev=>{
    if(!ricoContextCurrent(context)) return;
    if(ev.type === 'text'){ if(!bot.stepsDone) bot.thinkMs = Date.now() - bot.ts; bot.text += ev.text; bot.statusKey = null; bot.stepsDone = true;
      if(bot._show !== undefined && document.hidden) bot._show = bot.text.length;
      if(bot._show === undefined || document.hidden) paint(); else ricoPace(idx, bot); }
    else if(ev.type === 'think'){
      const now = bot.log.at(-1);
      if(now?.t && !ev.start) now.t += ev.text; else if(ev.text) bot.log.push({t:ev.text});
      paint();
    }
    else if(ev.type === 'status'){
      bot.statusKey = ev.tool;
      if(bot.steps[bot.steps.length-1] !== ev.tool){ bot.steps.push(ev.tool); bot.log.push({s:ev.tool}); }
      bot.stepsDone = false;
      paint();
    }
    else if(ev.type === 'proposal'){
      const p = {...ev.proposal, status:'pending'};
      if(p.kind==='order')p.draftBefore={...state.cart};
      bot.proposals.push(p);
      if(p.kind === 'order' && ricoAutoOrder()){ ricoApplyOrder(p, true); }
      paint();
    }
    else if(ev.type === 'next'){ bot.next = (Array.isArray(ev.items) ? ev.items : []).filter(q=>typeof q === 'string' && q).slice(0, 3); }
    else if(ev.type === 'mood'){ /* older servers: moods are no longer shown */ }
    else if(ev.type === 'error'){ bot.error = ev.code; paint(); }
  };
  const letIn = ()=>{ if(open) return; open = true; delete bot.held; bot.ts = Date.now(); if(ricoContextCurrent(context)) paint(); waiting.splice(0).forEach(show); };
  await apiStream('assistant/chat', body, ev=>{
    if(open) return show(ev);
    waiting.push(ev);
    if(ev.type === 'error') return letIn();
    opening ||= (async()=>{
      await new Promise(done=>setTimeout(done, Math.max(0, RICO_SEEN_AFTER - (Date.now() - sentAt))));
      if(!ricoContextCurrent(context) || controller.signal.aborted) return letIn();
      asked.readAt = Date.now(); ricoPaintReads();
      await new Promise(done=>setTimeout(done, 380));
      letIn();
    })();
  }, controller.signal);
  if(opening) await opening;
  letIn();
  cancelAnimationFrame(frame);
  if(!ricoContextCurrent(context)) return;
  bot.streaming = false; bot.statusKey = null;
  if(controller.signal.aborted && !bot.text && !bot.proposals.length) bot.error = 'stopped';
  if(!controller.signal.aborted && !bot.text && !bot.proposals.length && !bot.error){ bot.error = 'failed'; }
  rico.streaming = false; rico.abort = null;
  if(bot.text && !bot.error) playRicoReply();
  // Rico was asked to do something in the app: he starts once his answer is there (rico-drive.js).
  const task = !controller.signal.aborted && bot.proposals.find(x=>x.kind === 'app_task' && x.status === 'pending');
  if(task && typeof ricoDriveStart === 'function') setTimeout(()=>ricoDriveStart(task), 350);
  // The first answer in a new chat: the AI gives the chat a short name about its topic.
  // The chat gets its topic name after the first answer; if that failed (or the first turn had no answer,
  // like choosing suppliers), the next answers try again, twice at most.
  if(bot.text && !bot.error && !rico.chatTitle && !rico.titleManual && !rico.viewing && (rico.titleTries || 0) < 2){
    rico.titleTries = (rico.titleTries || 0) + 1;
    ricoNameChat(rico.messages.filter(m=>m.role === 'user').map(m=>m.text).join(' / '), bot.text);
  }
  ricoSaveSoon();
  if(document.hidden && bot._show !== undefined) bot._show = bot.text.length;
  if(state.view === 'assistant'){
    ricoPaintMessage(idx);
    ricoRefreshComposer();
    ricoRefreshHead();
  }
  else if(document.getElementById('ricoMini') && typeof ricoMiniPaint === 'function'){
    if(document.getElementById('rico-m-'+idx)) ricoPaintMessage(idx); else ricoMiniPaint();
    document.querySelector('#ricoMini textarea')?.dispatchEvent(new Event('input'));   // Send can be used again
  }
  if(ricoPacing(bot)) ricoPace(idx, bot);
}
/* Brings one message up to date in place. Parts that did not change are left alone; new ones ease in. */
function ricoPaintMessage(i){
  const el = document.getElementById('rico-m-'+i);
  const m = rico.messages[i];
  if(!el || !m) return;
  const wasNear = ricoNearBottom(), logWas = el.querySelector('.rico-think-log>div')?.offsetHeight || 0;
  const tmp = document.createElement('div');
  tmp.innerHTML = renderRicoMessage(m, i);
  const fresh = tmp.firstElementChild, col = el.querySelector('.rico-col'), next = fresh.querySelector('.rico-col');
  if(!col || !next){
    fresh.classList.add('painted');
    el.replaceWith(fresh);
    attachRicoThreadEvents(fresh);
    if(wasNear) ricoFollow();
    return;
  }
  ricoStamp(fresh);
  ricoRevealWords(fresh);
  el.classList.toggle('streaming', fresh.classList.contains('streaming')); el.classList.toggle('held', !!m.held);
  const old = new Map([...col.children].map(x=>[ricoPartKey(x), x])), added = [], made = [];
  let at = null;   // the part before the one being placed
  for(const part of [...next.children]){
    const key = ricoPartKey(part), was = old.get(key);
    old.delete(key);
    let now = was;
    if(!was){ now = part; if(!ricoCalm()) part.classList.add('rico-in'); if(part.matches('.rico-data,.rico-chart,.rico-file')) made.push(part); }
    else if(was._src !== part._src){
      if(['rico-bubble','rico-think'].includes(key)){ ricoMorph(was, part); was._src = part._src; }
      else { now = part; was.replaceWith(part); }
    }
    if(now === part) added.push(part);
    const spot = at ? at.nextElementSibling : col.firstElementChild;
    if(now !== spot) col.insertBefore(now, spot);
    at = now;
  }
  old.forEach(x=>x.remove());
  // Only what is new gets its buttons: the rest still has them.
  if(added.length) attachRicoThreadEvents({
    querySelectorAll:q=>added.flatMap(x=>[...(x.matches(q) ? [x] : []), ...x.querySelectorAll(q)]),
    querySelector:q=>added.map(x=>x.matches(q) ? x : x.querySelector(q)).find(Boolean) || null,
  });
  // A new list, chart or file comes out of the quiet dots.
  made.forEach(part=>ricoMade.start(el, ()=>part.isConnected ? part : null));
  // His thoughts slide up as a new line arrives, and the top fades only once there is more than fits.
  const log = el.querySelector('.rico-think-log'), grew = log ? log.firstElementChild.offsetHeight - logWas : 0;
  if(log){
    log.classList.toggle('more', log.scrollHeight > log.clientHeight + 1);
    if(logWas && grew > 2 && log.classList.contains('more') && !ricoCalm()) log.firstElementChild.animate([{transform:`translateY(${grew}px)`}, {transform:'none'}], {duration:320, easing:'cubic-bezier(.22,1,.36,1)'});
  }
  if(wasNear) ricoFollow();
}
function ricoRefreshComposer(){
  ricoMineSync();
  document.querySelectorAll('[data-rv]').forEach(b=>{ b.disabled = rico.streaming; });
  const attach = document.getElementById('ricoAttachBtn');
  if(attach) attach.disabled = rico.streaming;
  const btn = document.getElementById('ricoSendBtn');
  if(!btn) return;
  btn.classList.toggle('stop', rico.streaming);
  btn.innerHTML = rico.streaming ? ICON_STOP : ICON_SEND_UP;
  btn.setAttribute('aria-label', rico.streaming ? t('ricoStop') : t('ricoSend'));
}
function ricoNearBottom(){ const box = ricoMiniBox() || scrollBox(); return box.scrollTop + box.clientHeight >= box.scrollHeight - 220; }
function ricoMiniBox(){ return state.view !== 'assistant' ? document.querySelector('#ricoMini .rm-thread') : null; }
function ricoScroll(smooth){
  ricoGlide.hold = false;
  if(smooth && !ricoCalm()){ ricoFollow(); return; }
  requestAnimationFrame(()=>{ const box = ricoMiniBox() || scrollBox(); box.scrollTo({top:box.scrollHeight, behavior:'auto'}); });
}
/* Glides to the end of the chat and stays with it while it grows. Scrolling up by hand stops it; coming back
   to the end lets it follow again. */
const ricoGlide = {raf:0, hold:false};
function ricoFollow(){
  if(ricoGlide.hold || ricoGlide.raf) return;
  if(ricoCalm()){ ricoScroll(false); return; }
  let last = performance.now(), still = 0, box = null, y = 0;
  const step = now=>{
    ricoGlide.raf = 0;
    const is = ricoMiniBox() || (state.view === 'assistant' ? scrollBox() : null);
    if(!is || ricoGlide.hold) return;
    if(is !== box || Math.abs(is.scrollTop - y) > 2){ box = is; y = is.scrollTop; }
    const dt = Math.min(50, now - last), left = box.scrollHeight - box.clientHeight - y;
    last = now;
    if(Math.abs(left) > .5){ y += left * (1 - Math.exp(-dt / 130)); if(Math.abs(left) < 1.5) y += left; box.scrollTop = y; still = 0; }
    else still += dt;
    if(still < 500 || rico.streaming) ricoGlide.raf = requestAnimationFrame(step);
  };
  ricoGlide.raf = requestAnimationFrame(step);
}
{
  const mine = e=>e.target.closest?.('.rico-thread, .rico-page, .content');
  addEventListener('wheel', e=>{ if(e.deltaY < 0 && ricoGlide.raf && mine(e)) ricoGlide.hold = true; }, {passive:true, capture:true});
  let touchY = 0;
  addEventListener('touchstart', e=>{ touchY = e.touches[0]?.clientY || 0; }, {passive:true, capture:true});
  addEventListener('touchmove', e=>{ if(ricoGlide.raf && (e.touches[0]?.clientY || 0) > touchY + 6 && mine(e)) ricoGlide.hold = true; }, {passive:true, capture:true});
  addEventListener('keydown', e=>{ if(['PageUp','Home'].includes(e.key)) ricoGlide.hold = true; }, true);
  addEventListener('scroll', ()=>{ if(!ricoGlide.hold || typeof state === 'undefined') return; const b = ricoMiniBox() || scrollBox(); if(b && b.scrollHeight - b.clientHeight - b.scrollTop < 3) ricoGlide.hold = false; }, {passive:true, capture:true});
}

/* ---------- Carrying out a confirmed proposal ---------- */
function ricoFind(mi, id){ const m = rico.messages[mi]; return m && (m.proposals||[]).find(p=>p.id===id); }
function ricoSetStatus(mi, id, status, extra = {}){
  const p = ricoFind(mi, id); if(!p) return;
  Object.assign(p, {status}, extra);
  if(status !== 'saving') ricoSaveSoon();
  if(state.view === 'assistant') ricoPaintMessage(mi);
}
/* An order card line's unit, before (0) or after (1): from the cart itself, or as noted when the card was applied. */
function ricoCardUnit(p, id, cart, side){ return p.appliedUnits?.[id]?.[side] || lineUnit(state.items.find(i=>i.id===id), cart?.[UNITS] ? cart : {}); }
/* The draft an order card would leave: null when it can't apply cleanly (an item is gone or no longer
   available, its unit changed, or an amount would go past the limit), so nothing is half-applied. */
function ricoOrderAfter(p, cart = state.cart){
  if(!['add','set','replace'].includes(p.mode) || !Array.isArray(p.lines) || !p.lines.length) return null;
  const next = p.mode === 'add' || p.mode === 'set' ? {...cart} : {};
  for(const line of p.lines){
    const item = state.items.find(i=>i.id===line.itemId && i.available!==false);
    if(!item || !validOrderQuantity(Number(line.qty)) || (line.unitId && line.unitId !== item.unit && !lineFormats(item).includes(line.unitId))) return null;
    const unit = line.unitId || lineUnit(item, next), same = !(next[line.itemId] > 0) || lineUnit(item, next) === unit;
    // Added to a line in another format, the card's amount replaces it (a carton and a piece can't be added up).
    const q = p.mode === 'add' && same ? (next[line.itemId] || 0) + Number(line.qty) : Number(line.qty);
    if(!validOrderQuantity(q)) return null;
    if(q > 0){ next[line.itemId] = roundQuantity(q); setLineUnit(line.itemId, unit, next); } else delete next[line.itemId];
  }
  return next;
}
function ricoApplyOrder(p, auto){
  const before={...state.cart},next=ricoOrderAfter(p);
  if(!next)return false;
  const itemOf=id=>state.items.find(i=>i.id===id), ids=[...new Set([...Object.keys(before),...Object.keys(next)])].filter(id=>(before[id]||0)!==(next[id]||0) || (next[id] && lineUnit(itemOf(id),before)!==lineUnit(itemOf(id),next)));
  const n=ids.length;
  state.cart=next;persistCartDraft();
  Object.assign(p,{status:'applied',undo:before,appliedBefore:Object.fromEntries(ids.map(id=>[id,before[id]||0])),appliedAfter:Object.fromEntries(ids.map(id=>[id,next[id]||0])),appliedUnits:Object.fromEntries(ids.map(id=>[id,[lineUnit(itemOf(id),before),lineUnit(itemOf(id),next)]])),auto:!!auto,doneLabel:t('ricoOrderApplied')(n)});
  if(!auto)toast(t('ricoOrderApplied')(n));
  return true;
}

async function ricoApply(mi, id, btn){
  const p = ricoFind(mi, id);
  if(!p || p.status !== 'pending') return;
  const context=ricoContext();
  if(p.kind==='order' && p.draftBefore && draftChanges(p.draftBefore,state.cart).length){
    p.draftBefore={...state.cart};ricoPaintMessage(mi);toast(t('ricoDraftChanged'));return;
  }
  const run = async ()=>{
    if(!ricoContextCurrent(context))return false;
    if(p.kind === 'order')return ricoApplyOrder(p,false);
    if(typeof ricoPeopleApply === 'function'){ const own = await ricoPeopleApply(p); if(own !== undefined) return own; }
    if(p.kind === 'item_measures'){
      const off = new Set(p.off || []), list = (p.entries||[]).filter(e=>!off.has(e.id));
      if(!list.length) return false;
      let bad = 0;
      for(const e of list){
        const r = await api('recipe-ingredients/' + e.id, {method:'PUT', body:{name:e.name, stock_item:e.stock_item, unit:e.unitId, category:e.category, version:e.version}});
        if(!r.ok) bad++;
      }
      if(typeof recipeLoad === 'function' && typeof recipeBook !== 'undefined' && recipeBook.data) recipeLoad();
      if(bad === list.length){ await showAlert(t('saveFailed')); return false; }
      p.doneLabel = t('ricoMeasuresDone')(list.length - bad, bad);
      return true;
    }
    if(p.kind === 'item_aliases'){
      const r=await api('items/aliases',{method:'PUT',body:{entries:p.entries.map(e=>({itemId:e.itemId,name:e.name,before:e.before,aliases:e.aliases}))}});
      if(!r.ok){await showAlert(t(r.status===409?'aliasConflict':'saveFailed'));return false;}
      for(const e of p.entries){const item=state.items.find(i=>i.id===e.itemId);if(item)item.aliases=e.aliases;}
      p.doneLabel=t('savedMsg')(t('aliasChanges'));return true;
    }
    if(p.kind === 'new_item'){
      const supplierId = p.supplierId && state.suppliers.some(s=>s.id===p.supplierId) ? p.supplierId : null;
      const maxSort = state.items.filter(i=>i.supplierId===supplierId).reduce((mx,i)=>Number.isInteger(i.sortOrder)?Math.max(mx,i.sortOrder):mx,-1);
      const next = {id:'i'+outboxJobId(), name:p.name, unit:p.unitId, supplierId, aliases:p.aliases||[],available:p.available!==false,note:p.note||'',sortOrder:maxSort>=0?maxSort+1:null};
      if(!(await saveRecord('items', next))){ await showAlert(t('saveFailed')); return false; }
      state.items.push(next);
      logActivity({action:'add', type:'item', name:p.name, fields:[{k:'name',to:p.name},{k:'unit',to:unitEn(p.unitId)},{k:'supplier',to:supplierId?supplierName(supplierId):''}]});
      p.doneLabel = t('savedMsg')(p.name);
      return true;
    }
    if(p.kind === 'edit_item'){
      const i = state.items.find(x=>x.id===p.itemId);
      if(!i){ await showAlert(t('saveFailed')); return false; }
      const supplierId = p.supplierId && state.suppliers.some(s=>s.id===p.supplierId) ? p.supplierId : null;
      const fields = diffFields([['name', i.name, p.name], ['unit', unitEn(i.unit), unitEn(p.unitId)], ['supplier', i.supplierId?supplierName(i.supplierId):'', supplierId?supplierName(supplierId):'']]);
      const next = {...i, name:p.name, unit:p.unitId, supplierId, ...(p.aliases!==undefined?{aliases:p.aliases}:{}),...(p.available!==undefined?{available:p.available}:{}),...(p.note!==undefined?{note:p.note}:{}), sortOrder: supplierId===i.supplierId ? i.sortOrder : null};
      if(p.changes){Object.assign(next,i,p.changes);if(next.supplierId!==i.supplierId)next.sortOrder=null;}
      if(!(await saveRecord('items', next))){ await showAlert(t('saveFailed')); return false; }
      Object.assign(i, next);if(i.available===false){delete state.cart[i.id];persistCartDraft();}
      if(fields.length) logActivity({action:'edit', type:'item', name:p.name, fields});
      p.doneLabel = t('savedMsg')(p.name);
      return true;
    }
    if(p.kind === 'new_supplier'){
      const next = {id:'s'+outboxJobId(), name:p.name, phone:p.phone||'', reminder:null};
      if(!(await saveRecord('suppliers', next))){ await showAlert(t('saveFailed')); return false; }
      state.suppliers.push(next);
      logActivity({action:'add', type:'supplier', name:p.name, fields:[{k:'name',to:p.name}].concat(p.phone?[{k:'phone',to:p.phone}]:[])});
      p.doneLabel = t('savedMsg')(p.name);
      return true;
    }
    if(p.kind === 'stock_level'){
      // One after the other; what is saved is marked, so a second try sends only the rest.
      let last = null;
      for(const x of p.entries){
        const path = 'order-levels/item/' + encodeURIComponent(x.itemId);
        if(x.count !== undefined && !x.counted){ last = await api(path + '/count', {method:'POST', body:{qty:x.count, loose:x.loose || 0}}); if(!last.ok) break; x.counted = true; }
        if(x.warn !== undefined && !x.levelled){ last = await api(path, {method:'PUT', body:{warn:x.warn, keep:x.keep}}); if(!last.ok) break; x.levelled = true; }
      }
      if(last?.ok && Array.isArray(last.data?.rows)) lvTake(last.data);
      if(last && !last.ok){ await showAlert(t(last.status === 403 ? 'ricoNoAccess' : 'saveFailed')); return false; }
      p.doneLabel = t('lvCardSaved')(p.entries.length);
      return true;
    }
    if(p.kind === 'streak'){
      const r = await api('streak/recover', {method:'POST'});
      if(!r.ok || !r.data?.streak){ await showAlert(t('streakRecoverFailed')); return false; }
      state.streak = r.data.streak;
      paintStreakChip(true);
      p.doneLabel = t('streakRecovered')(r.data.streak.count);
      return true;
    }
    if(p.kind === 'routine' && p.routine){
      const r = p.routine;
      const res = await api('rico-routines', {method:'POST', body:{kind:r.kind, text:r.text, time:r.time, days:r.days, supplierIds:r.supplierIds || [], ...(r.runAt ? {runAt:r.runAt} : {})}});
      if(!res.ok){ await showAlert(t(res.status === 409 ? 'routineTooMany' : 'saveFailed')); return false; }
      p.doneLabel = t('routineSaved');
      return true;
    }
    if(p.kind === 'routine_change' && p.routineId && p.body){
      const res = await api('rico-routines/' + encodeURIComponent(p.routineId), {method:'PUT', body:p.body});
      if(!res.ok){ await showAlert(t(res.status === 409 ? 'schedChanged' : res.status === 404 ? 'schedGone' : 'saveFailed')); return false; }
      p.doneLabel = t('schedSaved');
      return true;
    }
    if(p.kind === 'notify'){
      const res = await callSendPush('assistant', {title:p.title, bodyEn:p.en, bodyKu:p.ku, bodyAr:p.ar});
      await reportSendResult(res);
      if(!res.ok) return false;
      p.doneLabel = t('ricoNotificationSent');
      return true;
    }
    return false;
  };
  p.status = 'saving';
  if(btn){ btn.disabled = true; btn.classList.add('is-busy'); btn.setAttribute('aria-busy','true'); }
  if(state.view === 'assistant') ricoPaintMessage(mi);
  const ok = await run().catch(()=>false);
  if(!ricoContextCurrent(context))return;
  p.status = ok ? 'applied' : 'pending';
  if(state.view === 'assistant') ricoPaintMessage(mi);
}
function ricoUndo(mi, id){
  const p = ricoFind(mi, id);
  if(!p || !p.undo) return;
  if(p.appliedAfter){
    if(Object.entries(p.appliedAfter).some(([id,qty])=>(state.cart[id]||0)!==qty)){toast(t('ricoDraftChanged'));return;}
    for(const [id,qty]of Object.entries(p.appliedBefore||{})){if(qty){state.cart[id]=qty;setLineUnit(id,p.appliedUnits?.[id]?.[0]);}else delete state.cart[id];}
  }else state.cart=p.undo;
  persistCartDraft();
  ricoSetStatus(mi, id, 'undone', {undo:null});
  toast(t('ricoUndoneToast'));
}

/* ---------- Chat history ----------
   A chat is saved to this account on the server after each reply and whenever a card changes, so it
   can be opened again later, also on the person's other phone (kept 90 days, newest 60). Cards in a
   reopened chat can no longer be pressed: the data may have changed since. */
let ricoSaveTimer = 0;
const ricoWriting = new Map();
/* Until the AI names a chat (or if it can't): a short guess, never the whole message (2026-12-08, Rozh).
   A hello is "Greeting"; anything else keeps its first few words, short enough for the sidebar. */
const RICO_HELLO = /^(h+i+|hello|hey+|hiya|yo|sup|salam|salaam|slaw|slm|good (morning|afternoon|evening|night)|سڵاو|سلاو|سلام|السلام عليكم|مرحبا|اهلا|أهلا|هلا|هلو|بەیانی باش|ئێوارە باش|صباح الخير|مساء الخير)[\s!.?؟,،]*$/i;
const RICO_THANKS = /^(thanks?( you)?|thx|ty|سوپاس|زۆر سوپاس|شكرا|شكراً)[\s!.?؟,،]*$/i;
function ricoGuessTitle(text){
  const s = ricoClean(String(text || '')).replace(/\s+/g, ' ').trim();
  if(!s) return '';
  if(RICO_HELLO.test(s)) return t('ricoTitleGreeting');
  if(RICO_THANKS.test(s)) return t('ricoTitleThanks');
  let out = '';
  for(const w of s.split(' ')){ if((out + ' ' + w).trim().length > 24 || out.split(' ').length >= 4) break; out = (out + ' ' + w).trim(); }
  return (out || s.slice(0, 24)).replace(/[\s.,،!?؟:;]+$/, '');
}
const ricoFirstAsk = messages=>ricoClean((messages || []).find(m=>m.role === 'user')?.text || '').replace(/\s+/g, ' ').trim();
/* A saved name that is only the first message copied (how chats were named before): not a real name. */
const ricoTitleCopied = (title, messages)=>{ const q = ricoFirstAsk(messages), x = String(title || '').trim(); return !!x && !!q && (x === q.slice(0, 80) || x === q || x === ricoGuessTitle(q)); };
function ricoChatTitle(){ return ricoGuessTitle(ricoFirstAsk(rico.messages)); }
function ricoSerialize(){
  return rico.messages.filter(m=>!m.streaming && (m.role === 'user' || m.text || (m.proposals||[]).length || m.error || m.receipt)).slice(-200).map(m=>{
    const out = {role:m.role, text:m.text || '', ts:m.ts || Date.now()};
    if(m.role === 'user' && m.photo) out.photo = true;   // the photo itself is never saved
    if(m.mood) out.mood = m.mood;
    if(m.error) out.error = m.error;
    if(m.steps && m.steps.length) out.steps = m.steps;
    if(m.log?.length) out.log = m.log.slice(0, 30).map(x=>x.s ? {s:x.s} : {t:String(x.t).slice(0, 900)});
    if(m.thinkMs) out.thinkMs = m.thinkMs;
    if(m.receipt) out.receipt = m.receipt;
    if(m.proposals && m.proposals.length) out.proposals = m.proposals.map(({undo, draftBefore, ...p})=>({...p, status: p.status === 'saving' ? 'pending' : p.status}));
    return out;
  });
}
const ricoRecentFirst = (a,b)=>Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
/* Top corner on Rico's screen (2026-12-08, like Rico's): Temporary chat and New chat. A temporary
   chat is never saved to the chat list and is gone after New chat, another chat or a reload. */
const ICON_TEMP_BIG = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="24" cy="24" r="19" stroke-dasharray="4.2 5"/><path d="M16.5 21.5h15M16.5 27.5h9"/></svg>`;
const ICON_TEMP_CHAT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.2c4.8 0 8.2-3.3 8.2-7.6S16.8 5 12 5s-8.2 3.3-8.2 7.6c0 1.9.7 3.6 1.9 4.9L5 20.4l3.4-1a9 9 0 0 0 3.6.8z" stroke-dasharray="2.4 2.2"/></svg>`;
const ICON_G_NEW = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-4.5"/><path d="M17.8 4.2a1.6 1.6 0 0 1 2.3 2.3l-7.4 7.4-3 .7.7-3z"/></svg>`;
/* Back to the small chat (Rozh, 2026-12-15): when Rico's page was opened from the small Ask chat, a third
   corner button shrinks it back into the small chat over the screen she was on. */
const ICON_MINIMIZE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 10l6.5-6.5M14 10V5.5M14 10h4.5M10 14l-6.5 6.5M10 14v4.5M10 14H5.5"/></svg>`;
const ricoCanMinimize = ()=>!!rico.askFrom && rico.askFrom !== 'assistant' && document.documentElement.classList.contains('ask-session');
function ricoMinimize(){
  const back = rico.askFrom, content = document.querySelector('#app > .content'); rico.askFrom = null;
  const quick = !content || !motionOn();
  if(quick){ goView(back, {fromAsk:true}); if(state.view === back) ricoMiniOpen(); return; }
  // The page she was on is drawn underneath, and the big page's window shrinks into the small chat (sky.js ricoFly).
  ricoFly.finish();
  const seen = ricoFly.parts.map(([, q])=>document.querySelector('.rico-page ' + q) || document.querySelector(q)).map(ricoFly.rect);
  content.querySelectorAll('.q-mark,.q-hi,.q-sub,#ricoComposer').forEach(e=>{ e.style.visibility = 'hidden'; });
  const ghost = pageGhost(content).layer;
  ghost.classList.add('fly-over'); ghost.inert = true; document.body.append(ghost);
  goView(back, {fromAsk:true});
  if(state.view !== back){ ghost.remove(); return; }
  ricoMiniOpen();
  const mini = document.getElementById('ricoMini');
  ghost.animate([{opacity:1}, {opacity:0}], {duration:200, easing:'ease-out', fill:'forwards'}).finished.finally(()=>ghost.remove());
  if(!mini) return;
  mini.classList.add('flying', 'on');
  ricoFly.run(mini, ricoFly.rect(mini), false, ()=>{}, seen);
}
const ricoMinHtml = ()=>`<button type="button" class="g-corner-btn" id="ricoMinBtn" aria-label="${esc(t('ricoMinimize'))}" title="${esc(t('ricoMinimize'))}">${ICON_MINIMIZE}</button>`;
/* The top bar is not drawn again on every screen change, so the button is added or taken away here. */
function ricoMinSync(){
  const corner = document.querySelector('.g-corner'), btn = document.getElementById('ricoMinBtn'), on = ricoCanMinimize() && state.view === 'assistant';
  if(!on){ btn?.remove(); if(state.view !== 'assistant') rico.askFrom = null; return; }
  if(corner && !btn) corner.insertAdjacentHTML('afterbegin', ricoMinHtml());
}
function ricoCornerHtml(){
  return `<div class="g-corner" role="group">${ricoCanMinimize() && state.view === 'assistant' ? ricoMinHtml() : ''}<button type="button" class="g-corner-btn${rico.temp ? ' on' : ''}" id="ricoTempBtn" aria-pressed="${!!rico.temp}" aria-label="${esc(t('ricoTempChat'))}" title="${esc(t('ricoTempChat'))}">${ICON_TEMP_CHAT}</button><button type="button" class="g-corner-btn" id="ricoCornerNew" aria-label="${esc(t('ricoNewChat'))}" title="${esc(t('ricoNewChat'))}">${ICON_G_NEW}</button></div>`;
}
document.addEventListener('click', e=>{
  if(e.target.closest?.('#ricoMinBtn, [data-rico-min]')){ ricoMinimize(); return; }
  if(e.target.closest?.('#ricoCornerNew')){ ricoNewChat(); return; }
  if(e.target.closest?.('#ricoTempBtn')){
    // Temporary and regular cross over smoothly (2026-12-15): the browser blends the old page into the new one,
    // the mark and the title moving in place, instead of a jump.
    const on = !rico.temp;
    const go = ()=>{ ricoNewChat(); rico.temp = on; render(); const b = document.getElementById('ricoTempBtn'); b?.classList.toggle('on', on); b?.setAttribute('aria-pressed', String(on)); };
    if(document.startViewTransition && !reducedMotion() && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  }
});
function ricoSaveSoon(){
  clearTimeout(ricoSaveTimer); ricoSaveTimer = 0;
  if(rico.viewing || rico.temp) return;
  if(rico.messages.some(m=>m.role === 'user')) ricoSaveTimer = setTimeout(ricoSave, 600);
}
async function ricoSave(){
  clearTimeout(ricoSaveTimer); ricoSaveTimer = 0;
  if(rico.viewing || rico.temp) return;
  const messages = ricoSerialize();
  if(!messages.some(m=>m.role === 'user')) return;
  if(!rico.chatId) rico.chatId = globalThis.crypto?.randomUUID?.() || 'c' + Date.now();
  const id = rico.chatId, account = state.account, title = rico.chatTitle || ricoChatTitle();
  const token = ricoSessionToken(), body = {title, messages, keepTitle:!!rico.titleLoaded};
  const save = (ricoWriting.get(id) || Promise.resolve()).then(()=>{
    if(ricoSessionToken() !== token || state.account !== account || ricoPendingDelete?.id === id) return null;
    return api('rico-chats/' + id, {method:'PUT', body});
  });
  ricoWriting.set(id, save);
  let r;
  try{ r = await save; }
  finally{ if(ricoWriting.get(id) === save) ricoWriting.delete(id); }
  if(!r?.ok || ricoSessionToken() !== token || state.account !== account || !rico.chats || ricoPendingDelete?.id === id) return;
  const pinned = !!rico.chats.find(c=>c.id === id)?.pinned;   // saving a chat keeps it pinned
  rico.chats = [{id, account, title, pinned, updatedAt:r.data?.updatedAt || new Date().toISOString()}, ...rico.chats.filter(c=>c.id !== id)].sort(ricoRecentFirst).slice(0, 120);
  if(state.view === 'assistant') syncRicoSide();   // the new chat shows in the sidebar at once
}
/* A short topic name for a new chat, like other AI apps ("Cheese stock"). If the AI can't, the chat keeps
   the first words of the question. A name typed with Rename always wins. */
async function ricoNameChat(question, answer){
  const context = ricoContext(), before = rico.messages[0];
  const r = await api('assistant/title', {method:'POST', body:{question:String(question).slice(0, 500), answer:ricoClean(answer).slice(0, 600), lang:state.lang}, quiet:true});
  const title = r.ok && typeof r.data?.title === 'string' ? r.data.title.trim().slice(0, 80) : '';
  if(!title || !ricoContextCurrent(context) || rico.messages[0] !== before || rico.chatTitle || rico.titleManual) return;
  rico.chatTitle = title; rico.titleLoaded = false;
  const c = rico.chats?.find(x=>x.id === rico.chatId); if(c) c.title = title;
  if(state.view === 'assistant'){ syncRicoSide(); ricoRefreshHead(); }
  ricoSaveSoon();
}
/* Chats named before 2026-12-08 kept the first message as their name ("hi", "meow", a long question).
   A few at a time, in the background, the AI gives them a short topic name instead; a name someone typed
   (anything that is not the first message) is left alone, and each chat is looked at once per phone. */
let ricoRenaming = false;
async function ricoRenameOld(){
  if(ricoRenaming || !navigator.onLine || !rico.chats?.length) return;
  const account = state.account, seen = new Set(lget('ricoRenamed:' + account) || []);
  const mine = c=>(c.account || account) === account || account === 'rozha';
  const todo = rico.chats.filter(c=>mine(c) && !seen.has(c.id) && c.id !== rico.chatId).slice(0, 8);
  if(!todo.length) return;
  ricoRenaming = true;
  try{
    for(const c of todo){
      if(state.account !== account) return;
      seen.add(c.id); lset('ricoRenamed:' + account, [...seen].slice(-400));
      const full = await api('rico-chats/' + c.id, {quiet:true});
      const msgs = full.ok && Array.isArray(full.data?.messages) ? full.data.messages : null;
      if(!msgs || !ricoTitleCopied(c.title, msgs)) continue;
      const q = msgs.filter(m=>m.role === 'user').slice(0, 3).map(m=>m.text).join(' / '), a = msgs.find(m=>m.role !== 'user' && m.text)?.text || '';
      const r = await api('assistant/title', {method:'POST', body:{question:String(q).slice(0, 500), answer:ricoClean(a).slice(0, 600), lang:state.lang}, quiet:true});
      const title = (r.ok && typeof r.data?.title === 'string' && r.data.title.trim()) || ricoGuessTitle(ricoFirstAsk(msgs));
      if(!title || title === c.title || state.account !== account) continue;
      const put = await api('rico-chats/' + c.id + '/title', {method:'PUT', body:{title, keepTime:true}, quiet:true});
      if(!put.ok) continue;
      c.title = title;
      if(state.view === 'assistant') syncRicoSide();
    }
  }finally{ ricoRenaming = false; }
}
async function ricoLoadChats(){
  if(rico.chatsBusy) return;
  rico.chatsBusy = true; rico.chatsFailed = false;
  const account = state.account;
  try{
    await ricoFlushLeftDelete();
    let r = await apiCached('rico-chats');   // offline: the list kept on this phone
    if(r.stale && state.account === account) r = await apiCached('rico-chats');   // a save happened at the same moment
    if(r.ok && Array.isArray(r.data?.chats) && state.account === account){ rico.chats = r.data.chats.filter(c=>c.id !== ricoPendingDelete?.id).sort(ricoRecentFirst); if(!r.stale) setTimeout(ricoRenameOld, 1500); }
    // Offline or refused: say so instead of gray lines that never fill in (opening the list again retries).
    else if(state.account === account) rico.chatsFailed = true;
  }finally{
    rico.chatsBusy = false;
    const people = document.querySelector('.rico-set-sheet:not(.out) [data-set-people]');
    if(people && state.account === account) people.innerHTML = ricoWhoPicker();
  }
}
/* Whose chat it is: the person's initial in a small circle (green for Rozh, gray for Yunis). */
function chatOwnerMark(c){
  const who = c.account || state.account;
  return `<span class="chat-owner" data-pav="${esc(who)}" title="${esc(accountLabel(who))}" aria-label="${esc(accountLabel(who))}">${avatarInner(who)}</span>`;
}
/* A new chat: the current one stays in Chat history. */
function ricoNewChat(){
  if(rico.streaming) ricoStop();
  if(ricoSaveTimer) ricoSave();
  rico.epoch++; rico.chatRequest++;
  rico.streaming = false;
  rico.messages = []; rico.seen = []; rico.chatId = null; rico.viewing = null; rico.viewedId = null; rico.chatTitle = null; rico.titleTries = 0; rico.titleManual = false; rico.titleLoaded = false;
  rico.temp = false;
  render();
}
async function ricoOpenChat(id){
  if(rico.streaming) return false;
  const context = ricoContext(), request = ++rico.chatRequest;
  if(id === rico.chatId || id === rico.viewedId){
    if(state.view !== 'assistant') goView('assistant');
    return true;
  }
  const saving = ricoWriting.get(id);
  if(saving){
    await saving;
    if(!ricoContextCurrent(context) || request !== rico.chatRequest) return false;
  }
  const r = await apiCached('rico-chats/' + encodeURIComponent(id));   // a chat opened before can be read offline
  if(!ricoContextCurrent(context) || request !== rico.chatRequest || r.stale) return false;
  if(!r.ok || !Array.isArray(r.data?.messages)){ toast(t('ricoChatLoadFailed'), 'error'); return false; }
  if(ricoSaveTimer) ricoSave();
  rico.epoch++;
  // The other person's chat opens read only: it can be read and deleted, never continued.
  rico.viewing = r.data.account && r.data.account !== state.account ? r.data.account : null;
  rico.chatId = rico.viewing ? null : id;
  rico.viewedId = rico.viewing ? id : null;
  // A saved name stays, unless it is only the first message copied: then the AI may name it on the next answer.
  const copied = ricoTitleCopied(r.data.title, r.data.messages);
  rico.chatTitle = copied ? null : r.data.title || null; rico.titleManual = !!r.data.title && !copied; rico.titleTries = 0;
  rico.titleLoaded = true;   // saving this chat keeps the name the server has (a rename on another phone wins)
  rico.messages = ricoRestoredMessages(r.data.messages);
  rico.seen = Array.isArray(r.data.seen) ? r.data.seen : [];
  if(state.view !== 'assistant') goView('assistant'); else render();
  ricoScroll(false);
  return true;
}
/* Chat history: a sheet from the bottom with one list of every chat, Rozh's and Yunis's, newest first
   and grouped by day; each shows whose it is. Both can open any chat (the other person's opens read only).
   Hold a chat to rename or delete one of your own. */
function ricoOpenHistory(){
  closeSelSheet();
  document.activeElement?.blur?.();
  const wrap = document.createElement('div');
  wrap.id = 'ricoHistSheet'; wrap.className = 'sel-sheet rico-hist-sheet';
  wrap.innerHTML = `<div class="sel-scrim"></div><div class="sel-panel" role="dialog" aria-modal="true" aria-label="${esc(t('ricoHistory'))}">
    <div class="sel-grab"></div>
    <div class="rico-hist-top"><div class="sel-title">${esc(t('ricoHistory'))}</div><button type="button" class="btn btn-primary" data-hist-new>${ICON_NEW_CHAT}<span>${esc(t('ricoNewChat'))}</span></button></div>
    <div class="sel-list rico-hist-list"></div>
    <p class="rico-hist-hint">${esc(t('ricoHoldHint'))}</p></div>`;
  document.body.appendChild(wrap);
  const list = wrap.querySelector('.rico-hist-list');
  // One list of the selected chats, newest first and grouped by day. A tap opens it; a long press offers Rename and Delete.
  const paint = ()=>{
    if(!rico.chats){ list.innerHTML = loadingLines(4); return; }
    const shown = ricoChatsShown();
    if(!shown.length){ list.innerHTML = `<div class="field-hint rico-hist-empty">${esc(t('ricoHistoryEmpty'))}</div>`; return; }
    let lastDay = '';
    list.innerHTML = shown.map(c=>{
      const day = dayLabel(c.updatedAt), head = day !== lastDay ? `<div class="rico-hist-day">${esc(day)}</div>` : '';
      lastDay = day;
      return `${head}<button type="button" class="rico-hist-open${c.id === rico.chatId || c.id === rico.viewedId ? ' on' : ''}" data-hist-open="${esc(c.id)}">${chatOwnerMark(c)}<span class="rico-hist-title" dir="auto">${esc(c.title || t('ricoUntitled'))}</span><small>${esc(accountLabel(c.account || state.account))} · ${esc(formatIraqDateTime(c.updatedAt,{hour:'numeric',minute:'2-digit'}))}</small></button>`;
    }).join('');
    attachRicoChatRows(list);
  };
  paint();
  if(!rico.chats) ricoLoadChats().then(paint);
  let closed = false;
  const close = (velocity = 0)=>{
    if(closed) return; closed = true;
    if(activeSelSheet === close) activeSelSheet = null;
    document.removeEventListener('keydown', onKey, true);
    sheetLeave(wrap, velocity);
  };
  activeSelSheet = close;
  const onKey = e=>{ if(e.key === 'Escape' && !document.getElementById('ctxLayer')){ e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.querySelector('.sel-scrim').onclick = ()=>close();
  attachSheetDrag(wrap, close);
  wrap.querySelector('[data-hist-new]').onclick = ()=>{ close(); ricoNewChat(); };
  list.onclick = async e=>{
    const open = e.target.closest('[data-hist-open]');
    if(open && await ricoOpenChat(open.dataset.histOpen)) close();
  };
  requestAnimationFrame(()=>{ if(!closed) list.querySelector('button')?.focus({preventScroll:true}); });
}


/* Your messages (Rozh's video, 2026-12-21): the clock in the composer blurs the chat and stacks what you
   asked above the box, newest at the bottom; the clock turns into an X. Tapping a question closes the stack
   and scrolls to it, lit for a moment. */
const RICO_MINE_IC = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
const RICO_MINE_X = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
function ricoMineSync(){
  const mine = document.getElementById('ricoMineBtn');
  if(mine && mine.getAttribute('aria-expanded') !== 'true') mine.hidden = rico.messages.filter(m=>m.role === 'user' && m.text).length < 2;
}
function ricoMineClose(focus){
  const btn = document.getElementById('ricoMineBtn'), list = document.getElementById('ricoMineList');
  const thread = btn?.closest('#ricoMini, .rico-page, .rico-main')?.querySelector('.rm-thread, #ricoThread') || document.getElementById('ricoThread');
  thread?.classList.remove('mine-blur');
  if(btn){ btn.setAttribute('aria-expanded', 'false'); btn.innerHTML = RICO_MINE_IC; btn.classList.remove('on'); if(focus) btn.focus({preventScroll:true}); }
  if(list){ list.id = ''; list.classList.add('out'); setTimeout(()=>list.remove(), 180); }
}
function ricoMineOpen(btn){
  const form = btn.closest('form') || btn.parentElement;
  const thread = btn.closest('#ricoMini, .rico-page, .rico-main')?.querySelector('.rm-thread, #ricoThread') || document.getElementById('ricoThread');
  const asked = rico.messages.map((m, i)=>({m, i})).filter(x=>x.m.role === 'user' && x.m.text).slice(-8);
  if(!asked.length) return;
  const list = document.createElement('div');
  list.className = 'rico-mine'; list.id = 'ricoMineList'; list.setAttribute('role', 'menu'); list.setAttribute('aria-label', t('ricoMine'));
  list.innerHTML = asked.map((x, k)=>`<button type="button" role="menuitem" class="rico-mine-q" style="--k:${asked.length - 1 - k}" data-rico-mine="${x.i}" dir="auto">${esc(String(x.m.text).replace(/\s+/g, ' ').slice(0, 140))}</button>`).join('');
  form.appendChild(list);
  thread?.classList.add('mine-blur');
  btn.setAttribute('aria-expanded', 'true'); btn.innerHTML = RICO_MINE_X; btn.classList.add('on');
  list.querySelectorAll('[data-rico-mine]').forEach(q=>q.onclick = ()=>{
    const i = Number(q.dataset.ricoMine);
    ricoMineClose(false);
    const el = document.getElementById('rico-m-' + i);
    if(!el) return;
    el.scrollIntoView({block:'center', behavior:reducedMotion() ? 'auto' : 'smooth'});
    el.classList.remove('mine-lit'); void el.offsetWidth; el.classList.add('mine-lit');
    setTimeout(()=>el.classList.remove('mine-lit'), 1600);
  });
  list.onkeydown = e=>{
    const qs = [...list.querySelectorAll('.rico-mine-q')], k = qs.indexOf(document.activeElement);
    if(e.key === 'Escape'){ e.preventDefault(); ricoMineClose(true); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); qs[Math.max(0, k - 1)]?.focus(); }
    else if(e.key === 'ArrowDown'){ e.preventDefault(); qs[Math.min(qs.length - 1, k + 1)]?.focus(); }
  };
  list.querySelector('.rico-mine-q:last-child')?.focus({preventScroll:true});
}
document.addEventListener('click', e=>{
  const btn = e.target.closest?.('#ricoMineBtn');
  if(btn){ e.preventDefault(); if(btn.getAttribute('aria-expanded') === 'true') ricoMineClose(false); else ricoMineOpen(btn); return; }
  if(document.getElementById('ricoMineList') && !e.target.closest?.('#ricoMineList')) ricoMineClose(false);
}, true);


/* The + menu pours out as drops (Rozh's "Liquid Action" video, 2026-12-21; drawn exactly like it 2026-12-22):
   a drop leaves the button for every pill, the farthest first, the neck between them thins and lets go, the
   drop flies to its place and spreads into the pill, and the words come out of a blur. Closing is the same
   film backwards. Each frame is worked out from one clock, so it can turn round half-way. */
function ricoDrops(menu, btn, opening){
  if(menu._drops){ menu._drops(opening); return; }
  const pills = [...menu.querySelectorAll('.rico-pill')], b = btn.getBoundingClientRect(), box = menu.getBoundingClientRect();
  const R = b.width / 2, cx = b.left + R, cy = b.top + R, ink = getComputedStyle(btn).getPropertyValue('--ink') || '#111';
  const FLY = 250, OPEN = 170, WORDS = 150;
  const seen = pills.map(el=>({el, inner:el.firstElementChild, r:el.getBoundingClientRect()})).filter(p=>p.r.bottom > box.top - 1 && p.r.top < box.bottom + 1)
    .sort((p, q)=>Math.abs(q.r.top - cy) - Math.abs(p.r.top - cy));
  if(!seen.length || !b.width){ if(!opening) menu.remove(); return; }
  const GAP = Math.min(85, 380 / seen.length), END = (seen.length - 1) * GAP + FLY + OPEN + WORDS;
  const layer = document.createElement('div');
  layer.className = 'rico-drops'; layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<svg width="100%" height="100%">${'<path/>'.repeat(seen.length)}<path/></svg>`;
  layer.style.color = ink;
  document.body.appendChild(layer);
  const paths = [...layer.querySelectorAll('path')], neckPath = paths.at(-1);
  const clamp = k=>Math.max(0, Math.min(1, k)), mix = (a, z, k)=>a + (z - a) * k, ease = k=>1 - (1 - k) ** 3;
  const round = (l, t, w, h, r)=>`M${l + r} ${t}H${l + w - r}A${r} ${r} 0 0 1 ${l + w} ${t + r}V${t + h - r}A${r} ${r} 0 0 1 ${l + w - r} ${t + h}H${l + r}A${r} ${r} 0 0 1 ${l} ${t + h - r}V${t + r}A${r} ${r} 0 0 1 ${l + r} ${t}Z`;
  const dir = box.top > cy ? 1 : -1, small = R * .42;
  let at = opening ? 0 : END, way = opening ? 1 : -1, last = performance.now();
  const draw = ()=>{
    let neck = '';
    seen.forEach((p, i)=>{
      const t0 = at - i * GAP, fly = clamp(t0 / FLY), open = ease(clamp((t0 - FLY) / OPEN)), words = clamp((t0 - FLY - OPEN * .7) / WORDS);
      const ty = p.r.top + p.r.height / 2, y = mix(cy, ty, 1 - (1 - fly) ** 1.8);
      if(fly <= 0 || open >= 1) paths[i].setAttribute('d', '');
      else {
        const stretch = 1 + .85 * Math.sin(Math.PI * Math.min(1, fly * 1.05)) * (1 - open);
        const w = mix(small * 2, p.r.width, open), h = mix(small * 2 * stretch, p.r.height, open);
        const l = mix(cx - small, p.r.left, open);
        paths[i].setAttribute('d', round(l, y - h / 2, w, h, Math.min(w, h) / 2));
        paths[i].style.opacity = 1 - open;
        // While the drop is still close, a neck joins it to the button.
        const far = (y - cy) * dir, reach = R * 2.5;
        if(far < reach){
          const k = clamp(far / reach), base = R * mix(.95, .5, k), mid = small * mix(1, .12, k ** 1.6), tip = small * .92, by = cy + dir * Math.sqrt(Math.max(0, R * R - base * base)) * .96, my = mix(by, y, .55);
          neck += `M${cx - base} ${by}Q${cx - mid} ${mix(by, my, .55)} ${cx - mid} ${my}Q${cx - mid} ${mix(my, y, .5)} ${cx - tip} ${y}H${cx + tip}Q${cx + mid} ${mix(my, y, .5)} ${cx + mid} ${my}Q${cx + mid} ${mix(by, my, .55)} ${cx + base} ${by}Z`;
        }
      }
      p.el.style.opacity = open; p.inner.style.opacity = words;
      p.inner.style.filter = words > 0 && words < 1 ? `blur(${((1 - words) * 5).toFixed(1)}px)` : '';
    });
    neckPath.setAttribute('d', neck);
  };
  const finish = ()=>{
    layer.remove(); menu._drops = null;
    if(way < 0) menu.remove(); else seen.forEach(p=>{ p.el.style.opacity = p.inner.style.opacity = p.inner.style.filter = ''; });
  };
  const step = now=>{
    at += way * Math.min(34, now - last) * (way < 0 ? 1.45 : 1); last = now;
    if(!menu.isConnected || !btn.isConnected){ layer.remove(); menu.remove(); return; }
    if(at >= END || at <= 0){ finish(); return; }
    draw(); requestAnimationFrame(step);
  };
  menu._drops = open=>{ way = open ? 1 : -1; };
  draw(); requestAnimationFrame(step);
}

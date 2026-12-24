/* Rico works the app for the person (Rozh, 2026-12-15).
   "Turn off sounds", "open Recipes and add a category": Rico does it on the person's own screen, one step
   at a time, like a person would. Each step: the app reads what is on the screen (buttons, fields, switches
   and their labels), the server's AI picks one next step (rico-app.ts), the app does it, and so on until
   it is done. It runs with the person's own access, so Rico can never do more than they can.
   On a computer you watch his own cursor move and press things. On a phone his work happens under a quiet
   "Rico is working" panel and you see each step as a line. Pressing anything that sends, deletes or
   signs out is always shown to the person first; Stop (or Escape) ends it at any moment. */
const DRIVE_MAX_STEPS = 30;
const DRIVE_ASK = /\b(send|sent|whatsapp|delete|remove|erase|discard|clear all|reset|archive|submit|publish|pay)\b|ناردن|بنێرە|سڕینەوە|بسڕەوە|لابردن|إرسال|ارسل|أرسل|حذف|احذف|مسح|إزالة/i;
const DRIVE_NEVER = /\b(sign out|log out|logout|signout)\b|چوونەدەرەوە|تسجيل الخروج|خروج/i;
const ICON_DRIVE_ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5l13.5 8.2-6.1 1.3-3.2 5.6L5 3.5Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
let ricoDrive = null;

/* ---------- What is on the screen ---------- */
function driveVisible(el){
  if(!el.isConnected || el.closest('[hidden], [aria-hidden="true"]:not(select), .rico-drive-ui')) return false;
  const r = el.getBoundingClientRect();
  if(r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > .05;
}
function driveLabel(el){
  const txt = v=>String(v || '').replace(/\s+/g, ' ').trim();
  let l = txt(el.getAttribute('aria-label')) || txt(el.getAttribute('title'));
  if(!l && el.id) l = txt(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent);
  if(!l) l = txt(el.closest('label')?.innerText || el.closest('label')?.textContent);
  if(!l && el.matches('input, textarea')) l = txt(el.placeholder) || txt(el.name);
  if(!l) l = txt(el.innerText || el.textContent);
  // A switch or field inside a settings row: the row's own words say what it is.
  if(el.matches('input[type=checkbox], [role=switch]') && l.length < 3) l = txt(el.closest('.set-row, .setting, li, .row, .card')?.innerText);
  return l.slice(0, 120);
}
function driveRoot(){
  // An open panel on top (a sheet, a menu, a dialog) is what the person sees; otherwise the page.
  const sheets = [...document.querySelectorAll('.sel-sheet, .kitchen-sheet, [role="dialog"], [role="alertdialog"], .sheet')]
    .filter(x=>!x.closest('.rico-drive-ui') && x.id !== 'ricoDrawer' && driveVisible(x));
  return sheets[sheets.length - 1] || null;
}
function driveScreen(){
  const sheet = driveRoot(), roots = sheet ? [sheet] : [document.getElementById('app')].filter(Boolean);
  const map = new Map(), els = [];
  const sel = 'button, a[href], input, select, textarea, [role="button"], [role="switch"], [role="tab"], [role="option"], [role="menuitem"], [role="checkbox"], [contenteditable="true"], [data-view]';
  let n = 0;
  for(const root of roots) for(const el of root.querySelectorAll(sel)){
    if(els.length >= 220) break;
    if(el.matches('input[type=password], [autocomplete="one-time-code"], [data-pin], .pin-input')) continue;   // never a PIN or a password
    if(el.closest('#ricoSide, .rico-composer, .rico-drive-ui, #ricoMini')) continue;
    const native = el.matches('.sel-native');
    if(!native && !driveVisible(el)) continue;
    if(el.matches('button, input, select, textarea') && el.disabled) continue;
    if(el.matches('.sel-btn')) continue;   // its select stands for it (picked with "choose")
    const label = driveLabel(el);
    if(!label && !el.matches('input, textarea, select')) continue;
    const id = 'e' + (++n);
    map.set(id, el);
    let role = el.getAttribute('role') || el.tagName.toLowerCase(), state = '';
    if(el.matches('input[type=checkbox], [role=switch], [role=checkbox]')){
      role = 'switch';
      const on = el.matches('input') ? el.checked : el.getAttribute('aria-checked') === 'true';
      state = on ? 'on' : 'off';
    } else if(el.matches('select')){
      role = 'dropdown';
      state = ('now: ' + (el.options[el.selectedIndex]?.textContent || '') + '; options: ' + [...el.options].map(o=>o.textContent.trim()).slice(0, 25).join(', ')).slice(0, 300);
    } else if(el.matches('input, textarea, [contenteditable="true"]')){
      role = 'field';
      const v = el.matches('[contenteditable]') ? el.textContent : el.value;
      state = v ? 'now: ' + String(v).slice(0, 60) : 'empty';
    } else if(el.matches('[aria-current], .active, [aria-selected="true"], [aria-pressed="true"]')) state = 'selected';
    const where = el.closest('section, .card, .set-group, fieldset')?.querySelector('h2, h3, legend, .set-title, .card-title')?.textContent?.trim() || '';
    el._driveKey = role + '|' + label;
    els.push({id, role, label, state, where:where && where !== label ? where.slice(0, 40) : ''});
  }
  const views = [...new Set([...(state.tabs || []), ...(state.views || []), 'settings'])].filter(v=>v === 'settings' || canOpen(v));
  if(typeof shiftModes === 'function' && shiftModes().length) views.push('shift');   // the Shift workspace panel
  const title = (document.querySelector('#app h1')?.textContent || '').trim();
  return {map, screen:{view:mainView(state.view), title, sheet:sheet ? driveLabel(sheet).slice(0, 80) : '', views, els}};
}

/* ---------- Rico's cursor (computers) and the working panel (phones) ---------- */
function driveUi(){
  let ui = document.getElementById('ricoDriveUi');
  if(ui) return ui;
  ui = document.createElement('div');
  ui.id = 'ricoDriveUi'; ui.className = 'rico-drive-ui' + (isPhoneLayout() ? ' phone' : '');
  ui.innerHTML = `${isPhoneLayout() ? `<div class="rdv-cover" role="dialog" aria-modal="true" aria-label="${esc(t('driveWorking'))}">
      <div class="rdv-spark">${typeof gspark === 'function' ? gspark() : ''}</div>
      <h2>${esc(t('driveWorking'))}</h2><p class="rdv-task" dir="auto"></p>
      <ol class="rdv-steps" aria-live="polite"></ol>
      <div class="rdv-ask" hidden></div>
      <button type="button" class="rdv-stop" data-drive-stop>${esc(t('driveStop'))}</button></div>`
    : `<div class="rdv-cursor" aria-hidden="true">${ICON_DRIVE_ARROW}<span class="rdv-tag">${typeof gspark === 'function' ? gspark() : ''}<b>Rico</b></span></div>
      <div class="rdv-pill" role="status" aria-live="polite"><span class="rdv-dot"></span><span class="rdv-say" dir="auto">${esc(t('driveStarting'))}</span><span class="rdv-ask" hidden></span><button type="button" class="rdv-stop" data-drive-stop>${esc(t('driveStop'))}</button></div>`}`;
  document.body.appendChild(ui);
  ui.querySelectorAll('[data-drive-stop]').forEach(b=>b.onclick = ()=>ricoDriveStop());
  if(!isPhoneLayout()){
    const c = ui.querySelector('.rdv-cursor');
    // Starts from Rico's own place (the top-bar Rico button or the middle of the screen).
    const from = document.getElementById('ricoTopBtn')?.getBoundingClientRect();
    const x = from?.width ? from.left + from.width / 2 : innerWidth / 2, y = from?.width ? from.top + from.height / 2 : innerHeight / 2;
    c.style.transform = `translate(${x}px, ${y}px)`;
    requestAnimationFrame(()=>ui.classList.add('on'));
  } else requestAnimationFrame(()=>ui.classList.add('on'));
  return ui;
}
function driveSay(text){
  const ui = driveUi(), line = String(text || '').trim();
  if(!line) return;
  const say = ui.querySelector('.rdv-say'); if(say) say.textContent = line;
  const list = ui.querySelector('.rdv-steps');
  if(list){ list.insertAdjacentHTML('beforeend', `<li dir="auto">${esc(line)}</li>`); list.lastElementChild.scrollIntoView?.({block:'nearest'}); }
}
const driveWait = ms=>new Promise(r=>setTimeout(r, ms));
async function driveMoveTo(el){
  el.scrollIntoView?.({block:'center', inline:'nearest', behavior:'instant'});
  await driveWait(60);
  const c = document.querySelector('#ricoDriveUi .rdv-cursor');
  if(!c) return;
  const r = (el._selBtn ? el._selBtn : el).getBoundingClientRect();
  c.style.transform = `translate(${Math.round(r.left + Math.min(r.width / 2, 40))}px, ${Math.round(r.top + r.height / 2)}px)`;
  await driveWait(window.__ricottaStillForTests ? 0 : 560);
}
async function drivePress(el){
  const c = document.querySelector('#ricoDriveUi .rdv-cursor');
  if(c){ c.classList.remove('press'); void c.offsetWidth; c.classList.add('press'); }
  await driveWait(window.__ricottaStillForTests ? 0 : 140);
}
/* Something that sends, deletes or resets: the person says yes first. */
function driveAsk(label){
  return new Promise(resolve=>{
    const ui = driveUi(), box = ui.querySelector('.rdv-ask');
    box.hidden = false;
    box.innerHTML = `<span dir="auto">${esc(t('driveAsk')(label))}</span><button type="button" class="rdv-yes">${esc(t('driveAllow'))}</button>`;
    ui.classList.add('asking');
    const done = ok=>{ box.hidden = true; box.innerHTML = ''; ui.classList.remove('asking'); ricoDrive && (ricoDrive.asking = null); resolve(ok); };
    box.querySelector('.rdv-yes').onclick = ()=>done(true);
    ricoDrive.asking = ()=>done(false);
  });
}

/* ---------- One step ---------- */
function driveSetValue(el, value){
  const proto = el.tagName === "TEXTAREA" ? globalThis.HTMLTextAreaElement.prototype : globalThis.HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if(set) set.call(el, value); else el.value = value;
  el.dispatchEvent(new Event('input', {bubbles:true}));
  el.dispatchEvent(new Event('change', {bubbles:true}));
}
async function driveDo(step, map){
  if(step.do === 'go'){
    if(step.view === 'shift'){ if(typeof shiftModes !== 'function' || !shiftModes().length) return 'the Shift workspace is not open to this person'; openShiftWorkspace(); return 'opened the Shift workspace'; }
    if(!canOpen(step.view) && step.view !== 'settings') return 'that screen is not open to this person';
    goView(step.view);
    return 'opened ' + step.view;
  }
  if(step.do === 'scroll'){
    const box = driveRoot()?.querySelector('.sel-panel, .ks-body, .sheet-body') || document.scrollingElement;
    box.scrollBy({top:(step.dir === 'up' ? -1 : 1) * Math.round(innerHeight * .6), behavior:window.__ricottaStillForTests ? 'instant' : 'smooth'});
    return 'scrolled ' + step.dir;
  }
  let el = map.get(step.id);
  // The screen drew itself again since Rico looked (a list refreshed): the same thing, found again by its words.
  if(el && !el.isConnected){ const key = el._driveKey; el = [...driveScreen().map.values()].find(x=>x._driveKey === key) || null; }
  if(!el) return 'that thing is no longer on the screen';
  const label = driveLabel(el);
  if(DRIVE_NEVER.test(label)) return 'not allowed: signing out';
  if(step.do === 'click' && DRIVE_ASK.test(label)){
    await driveMoveTo(el);
    if(!await driveAsk(label)) return 'the person said no to "' + label + '"';
  }
  await driveMoveTo(el);
  // The screen may have drawn itself again while the cursor moved: press the one that is there now.
  const fresh = ()=>{ if(!el.isConnected){ const key = el._driveKey; el = [...driveScreen().map.values()].find(x=>x._driveKey === key) || el; } };
  fresh();
  if(step.do === 'type'){
    await drivePress(el);
    el.focus?.({preventScroll:true});
    if(el.matches('[contenteditable="true"]')){ el.textContent = step.text || ''; el.dispatchEvent(new Event('input', {bubbles:true})); }
    else driveSetValue(el, step.text || '');
    return `wrote "${String(step.text || '').slice(0, 60)}" in "${label}"`;
  }
  if(step.do === 'choose'){
    if(!el.matches('select')) return '"' + label + '" is not a dropdown';
    const want = String(step.option || '').toLocaleLowerCase();
    const o = [...el.options].find(x=>x.textContent.trim().toLocaleLowerCase() === want) || [...el.options].find(x=>x.textContent.toLocaleLowerCase().includes(want));
    if(!o) return `no option "${step.option}" in "${label}"`;
    await drivePress(el);
    el.value = o.value;
    el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true}));
    return `picked "${o.textContent.trim()}" in "${label}"`;
  }
  await drivePress(el);
  fresh();
  el.click();
  return `pressed "${label}"`;
}

/* ---------- The run ---------- */
async function ricoDriveStart(p){
  if(!p || ricoDrive) return;
  const msgIdx = ()=>rico.messages.findIndex(m=>m.proposals?.includes(p));
  const repaint = ()=>{ const i = msgIdx(); if(i >= 0 && state.view === 'assistant') ricoPaintMessage(i); ricoSaveSoon?.(); };
  ricoDrive = {p, stopped:false, asking:null, back:state.view};
  p.status = 'running'; p.steps = []; p.result = ''; repaint();
  driveUi();
  driveSay(t('driveStarting'));
  const task = document.querySelector('#ricoDriveUi .rdv-task'); if(task) task.textContent = p.task;
  // On a computer Rico leaves his own screen so you can watch him work in the app.
  if(!isPhoneLayout() && state.view === 'assistant'){ goView(state.ricoBack && state.ricoBack !== 'assistant' && canOpen(state.ricoBack) ? state.ricoBack : (state.tabs.find(v=>v !== 'assistant') || 'order')); await driveWait(450); }
  const done = [];
  let last = '', same = 0, end = 'stop', say = '';
  for(let n = 0; n < DRIVE_MAX_STEPS; n++){
    if(ricoDrive?.stopped) break;
    const {map, screen} = driveScreen();
    const r = await api('assistant/app-step', {method:'POST', body:{task:p.task, screen, steps:done, lang:state.lang}});
    if(ricoDrive?.stopped) break;
    if(!r.ok || !r.data?.step){ end = 'fail'; say = t('driveFailed'); break; }
    const step = r.data.step;
    if(step.do === 'done' || step.do === 'stop'){ end = step.do; say = step.say; break; }
    if(step.say) driveSay(step.say);
    const key = JSON.stringify([step.do, step.id && driveLabel(map.get(step.id) || document.body).slice(0, 40), step.text, step.option, step.view, step.dir]);
    same = key === last ? same + 1 : 0; last = key;
    if(same >= 2){ end = 'stop'; say = t('driveStuck'); break; }
    let what;
    try{ what = await driveDo(step, map); }catch(_){ what = 'that step did not work'; }
    done.push(`${step.say ? step.say + ': ' : ''}${what}`);
    p.steps = done.slice(-30);
    if(/^the person said no/.test(what)){ end = 'stop'; say = t('driveDeclined'); break; }
    await driveWait(window.__ricottaStillForTests ? 120 : 650);   // the screen settles before Rico looks again
  }
  if(ricoDrive?.stopped){ end = 'stop'; say = t('driveStopped'); }
  else if(done.length >= DRIVE_MAX_STEPS && end !== 'done'){ end = 'stop'; say = t('driveTooLong'); }
  p.status = end === 'done' ? 'done' : 'failed';
  p.result = say || (end === 'done' ? t('driveDone') : t('driveFailed'));
  ricoDriveFinish(end === 'done');
  repaint();
}
function ricoDriveFinish(ok){
  const ui = document.getElementById('ricoDriveUi'), p = ricoDrive?.p;
  ricoDrive = null;
  if(!ui) return;
  if(isPhoneLayout()){
    // The phone goes back to the chat, where the card says what Rico did.
    ui.classList.remove('on');
    setTimeout(()=>ui.remove(), 260);
    if(state.view !== 'assistant') goView('assistant');
    return;
  }
  ui.classList.add('ending');
  const say = ui.querySelector('.rdv-say'); if(say) say.textContent = p?.result || '';
  ui.querySelector('.rdv-dot')?.classList.add(ok ? 'ok' : 'bad');
  const stop = ui.querySelector('[data-drive-stop]');
  if(stop){ stop.textContent = t('driveBackToRico'); stop.onclick = ()=>{ ui.remove(); goView('assistant'); }; }
  ui.querySelector('.rdv-cursor')?.classList.add('gone');
  setTimeout(()=>{ if(ui.isConnected && !ui.matches(':hover')){ ui.classList.remove('on'); setTimeout(()=>ui.remove(), 300); } }, 7000);
}
function ricoDriveStop(){
  if(!ricoDrive) return;
  ricoDrive.stopped = true;
  ricoDrive.asking?.();
}
document.addEventListener('keydown', e=>{ if(e.key === 'Escape' && ricoDrive){ e.preventDefault(); ricoDriveStop(); } }, true);
document.addEventListener('click', e=>{
  const again = e.target.closest?.('[data-drive-again]');
  if(!again) return;
  const p = rico.messages.flatMap(m=>m.proposals || []).find(x=>x.id === again.dataset.driveAgain);
  if(p && !ricoDrive){ p.status = 'pending'; ricoDriveStart(p); }
});

/* The card in the chat: what Rico was asked to do in the app, and how it went. */
function ricoDriveCard(p){
  const st = p.status || 'pending';
  const line = st === 'running' ? t('driveWorking') : st === 'done' ? (p.result || t('driveDone')) : st === 'failed' ? (p.result || t('driveFailed')) : t('driveStarting');
  return `<div class="rico-drive-card ${esc(st)}"><span class="rdc-ic">${ICON_DRIVE_ARROW}</span><span class="rdc-tx"><small>${esc(t('driveCardKind'))}</small><span dir="auto">${esc(p.task || '')}</span><em dir="auto">${esc(line)}</em></span>${st === 'failed' && !rico.viewing ? `<button type="button" class="rdc-again" data-drive-again="${esc(p.id)}">${esc(t('driveAgain'))}</button>` : ''}</div>`;
}

/* ---------- Talk to Rico from any screen (Rozh, 2026-12-15) ----------
   The top-bar Ask opens a small chat over the screen you are on beneath Ask, so you can ask while you work, or while Rico works. Rico is told which screen
   you are on, so "how do I ..." gets an answer for that screen. "Open" moves to Rico's own page. */
/* dock: a box he fills completely instead of floating beneath Ask (the guide of Order levels, beside it). */
function ricoMiniOpen({dock, closed} = {}){
  if(document.getElementById('ricoMini')) return ricoMiniClose();
  if(state.view === 'assistant' || document.documentElement.classList.contains('moment') || document.querySelector('.qs-full')) return;
  const box = document.createElement('section');
  box.id = 'ricoMini'; box.className = 'rico-mini' + (isPhoneLayout() ? ' phone' : '');
  box.setAttribute('role', 'complementary'); box.setAttribute('aria-label', t('ricoName'));
  box.innerHTML = `<header class="rm-head"><span class="rm-title">${gspark()}<strong>${esc(rico.chatTitle || t('ricoName'))}</strong></span>
      <button type="button" class="rm-ic" data-rm-full aria-label="${esc(t('rmOpenFull'))}" title="${esc(t('rmOpenFull'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>
      <button type="button" class="rm-ic" data-rm-close aria-label="${esc(t('cancel'))}" title="${esc(t('cancel'))}">${ICON_CLOSE_SM}</button></header>
    <div class="rico-thread rm-thread" id="ricoThread"></div>
    <form class="rm-form" autocomplete="off"><textarea rows="1" maxlength="2000" placeholder="${esc(t('rmPlaceholder'))}" aria-label="${esc(t('rmPlaceholder'))}" dir="auto"></textarea>
      <button type="button" class="rico-mine-btn" id="ricoMineBtn" aria-label="${esc(t('ricoMine'))}" title="${esc(t('ricoMine'))}" aria-expanded="false" hidden>${RICO_MINE_IC}</button>
      ${rvButton()}
      <button type="submit" class="rm-send" aria-label="${esc(t('ricoSend'))}" disabled><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></form>`;
  if(dock) box.classList.add('docked');
  (dock || document.body).appendChild(box);
  box.onClosed = closed;
  if(!dock) pageSky.lend(box);
  ricoMiniPaint();
  const input = box.querySelector('textarea'), send = box.querySelector('.rm-send');
  const grow = ()=>{ input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; send.disabled = !input.value.trim() || rico.streaming; };
  const account = state.account;
  const anchor = ()=>{
    const ask = document.getElementById('ricoTopBtn');
    if(!ask || account !== state.account){ ricoMiniClose(true); return; }
    const r = ask.getBoundingClientRect(), v = window.visualViewport;
    const y = v?.offsetTop || 0, h = v?.height || innerHeight, w = v?.width || innerWidth;
    const x = v?.offsetLeft || 0, width = Math.min(400, w - 20);
    const left = Math.max(x+10, Math.min(x+w-width-10, (r.left+r.right-width)/2));
    const top = Math.max(y+6, Math.min(r.bottom+12, y+Math.max(6,h-260)));
    box.classList.toggle('phone', isPhoneLayout());
    box.style.setProperty('--x',-left+'px'); box.style.setProperty('--y',-top+'px');
    Object.assign(box.style,{left:left+'px',right:'auto',bottom:'auto',top:top+'px',width:width+'px',
      height:Math.min(560,h+y-top-10)+'px', transformOrigin:((r.left+r.right)/2-left)+'px 0'});
  };
  const watch = new AbortController();
  box.stopAnchor = ()=>watch.abort();
  for(const target of [window,window.visualViewport]){
    for(const type of ['resize','scroll']) target?.addEventListener(type,anchor,{signal:watch.signal,passive:true});
  }
  if(dock) watch.abort(); else anchor();
  input.value = ricoReadDraft() || ''; grow();
  input.oninput = ()=>{ grow(); if(account === state.account) lset(ricoDraftKey(),input.value || null); };
  input.onkeydown = e=>{ if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); box.querySelector('form').requestSubmit(); } if(e.key === 'Escape') ricoMiniClose(); };
  box.querySelector('form').onsubmit = e=>{ e.preventDefault(); const text = input.value.trim(); if(!text || rico.streaming) return; input.value = ''; input.oninput(); ricoAsk(text); };
  rvBind(box.querySelector('form'));
  box.querySelector('[data-rm-close]').onclick = ()=>ricoMiniClose();
  box.querySelector('[data-rm-full]').onclick = ()=>ricoMiniExpand(box);
  requestAnimationFrame(()=>{ if(!box.id || !box.isConnected) return; box.classList.add('on'); input.focus({preventScroll:true}); });
  if(!rico.chats && typeof ricoLoadChats === 'function') ricoLoadChats();
}
/* To the whole page: Rico's page is drawn first, under a still copy of the page she was on, and the small chat
   grows over both (sky.js ricoFly). The app's sidebar stays; Rico's own comes only with his tab. */
function ricoMiniExpand(box){
  if(box.inert || !canOpen('assistant')) return;
  const from = state.view, typed = box.querySelector('textarea').value;
  const open = ()=>{ rico.askFrom = from; ricoHomeAt = Date.now(); goView('assistant',{fromAsk:true}); if(typeof ricoMinSync === 'function') ricoMinSync(); };
  const plain = !motionOn() || (recipeView(state.view) && recipeBook.dirty);
  if(plain) return open();
  ricoFly.finish();
  const small = ricoFly.rect(box), old = document.querySelector('#app > .content'), layer = document.createElement('div');
  layer.className = 'fly-under'; layer.setAttribute('aria-hidden','true'); layer.inert = true;
  for(const el of document.querySelectorAll('#app > .topbar, .bottom-stack > .bottom-bar')){
    const r = el.getBoundingClientRect(); if(!r.width) continue;
    const c = el.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    Object.assign(c.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:0}); layer.append(c);
  }
  const ghost = pageGhost(old).layer;
  layer.prepend(ghost); document.body.append(layer);
  // The keyboard goes first, so the tab bar and his message box already stand where they will stay.
  document.activeElement?.blur?.(); document.body.classList.remove('typing', 'rico-composing');
  box.stopAnchor?.(); box.inert = true; box.id = '';
  box.querySelector('#ricoThread')?.removeAttribute('id'); box.querySelector('#ricoMineBtn')?.removeAttribute('id');
  open();
  if(state.view !== 'assistant'){ layer.remove(); box.remove(); return; }
  const input = document.getElementById('ricoInput');
  if(input && typed && input.value !== typed){ input.value = typed; input.dispatchEvent(new Event('input',{bubbles:true})); }
  ricoFly.run(box, small, true, ()=>{
    pageSky.back(); pageSky.sync(); layer.remove();
    box.animate([{opacity:1},{opacity:0}],{duration:170,easing:'ease-out',fill:'forwards'}).finished.then(()=>box.remove(),()=>box.remove());
    if(!isPhoneLayout()) document.getElementById('ricoInput')?.focus({preventScroll:true});
  });
}
/* The small chat before a question: the same star and greeting as his page, and three quick questions. */
function renderRicoMiniHome(){
  const name = typeof ricoGreeting === 'function' ? ricoGreeting() : t('ricoName');
  return `<div class="rm-home"><span class="rm-star" aria-hidden="true">${gspark()}</span><h2 class="rm-hi" dir="auto">${esc(name)}</h2><p class="rm-sub">${esc(ricoQuietSub())}</p>
    <div class="rm-asks">${(document.querySelector('#ricoMini.docked') ? t('lvG').ask.map(x=>['', x]) : ricoStarterChips().slice(0, 3)).map(([action, text])=>`<button type="button" data-rico-ask="${esc(text)}"${action ? ` data-rico-action="${action}"` : ''} dir="auto">${esc(text)}</button>`).join('')}</div></div>`;
}
function ricoMiniPaint(){
  ricoMineSync();
  const thread = document.querySelector('#ricoMini #ricoThread');
  if(!thread) return;
  const from = Math.max(0, rico.messages.length - 30);
  thread.innerHTML = rico.messages.length && !rico.viewing
    ? rico.messages.slice(from).map((m, k)=>renderRicoMessage(m, from + k)).join('')
    : renderRicoMiniHome();
  thread.classList.toggle('home', !(rico.messages.length && !rico.viewing));
  thread.closest('.rico-mini').classList.toggle('talking', !thread.classList.contains('home'));
  pageSky.mood();
  if(thread.classList.contains('home')) attachRicoThreadEvents(thread);
  thread.querySelectorAll('.rico-msg').forEach(m=>{ try{ attachRicoThreadEvents(m); }catch(_){ /* a card's buttons */ } });
  thread.scrollTop = thread.scrollHeight;
}
function ricoMiniClose(instant){
  const box = document.getElementById('ricoMini');
  if(!box) return;
  box.stopAnchor?.(); box.onClosed?.();
  // Going to Rico's own page: gone at once, so his messages and buttons are never on the page twice.
  if(instant === true){ if(state.view === 'assistant') pageSky.back(); else pageSky.gone(box); box.remove(); pageSky.sync(); return; }
  box.classList.remove('on');
  box.id = '';   // its thread stops taking new messages at once
  box.querySelector('#ricoThread')?.removeAttribute('id');
  setTimeout(()=>{ pageSky.gone(box); box.remove(); pageSky.sync(); }, 240);
}

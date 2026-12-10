/* People, connections and phone numbers (2026-12-10).
   - Order requests: "Ahmad: remind Yunis to order oranges" waits on Yunis's Order screen as a small card
     with Add to basket and Send to supplier. Only items on his Order screen can be asked for.
   - Rico's cards for a message to a person, an order request, a Google Calendar event, Google Sheet rows
     and an update to a connected website. Nothing is sent until the card's button is tapped.
   - Settings > Phone number: a 6-digit code by WhatsApp or SMS links the number.
   - Admin > Connections (Rozh): Google and websites. */
const orq = {incoming:[], outgoing:[], loaded:false, busy:new Set(), shown:new Set()};
const PEOPLE_IDS = ['rozha', 'yunis', 'ahmad'];
const personName = a=>PEOPLE_IDS.includes(a) ? accountLabel(a) : '';
const orqRound = n=>Math.round(n * 1000) / 1000;
const ICON_PERSON_MSG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5h16v10.5H9l-5 4z"/><path d="M8.5 9.5h7M8.5 12.5h4"/></svg>`;
const ICON_GSHEET = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M4 9h16M4 14.5h16M10 9v11.5"/></svg>`;
const ICON_CONN_LINK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>`;

/* ---------- Order requests ---------- */
async function orderRequestsLoad(){
  if(!state.account || !(canOpen('order') || canOpen('assistant'))) return;
  const account = state.account;
  const r = await api('order-requests', {quiet:true});
  if(state.account !== account || !r.ok || !r.data) return;
  orq.incoming = Array.isArray(r.data.incoming) ? r.data.incoming.filter(x=>x && x.status === 'open' && Array.isArray(x.lines)) : [];
  orq.outgoing = Array.isArray(r.data.outgoing) ? r.data.outgoing : [];
  orq.loaded = true;
  paintOrderRequests();
  if(state.view === 'assistant' && typeof ricoPaintHome === 'function') ricoPaintHome();
}
function orqLineItem(l){ const it = state.items.find(i=>i.id === l.itemId); return it && it.available !== false ? it : null; }
function renderOrderRequests(){
  if(!canOpen('order') || !orq.incoming.length) return '';
  return `<section class="orq" aria-label="${esc(t('orqTitle'))}">${orq.incoming.map(r=>{
    const name = personName(r.from) || t('orqSomeone');
    const lines = r.lines.map(l=>{
      const it = orqLineItem(l), unit = unitLabel(it?.unit || l.unitId);
      return `<li class="${it ? '' : 'off'}"><span dir="auto">${esc(it?.name || l.name)}</span><b><bdi>${esc(ricoNum(l.qty))}</bdi>${unit ? ` <small>${esc(unit)}</small>` : ''}</b></li>`;
    }).join('');
    const busy = orq.busy.has(r.id), fresh = !orq.shown.has(r.id);
    orq.shown.add(r.id);
    return `<article class="orq-card${fresh ? ' enter' : ''}" data-orq="${esc(r.id)}">
      <header class="orq-head"><span class="orq-av" aria-hidden="true">${esc(name.charAt(0).toUpperCase())}</span><span class="orq-who"><b>${esc(t('orqFrom')(name))}</b><small>${esc(timeAgo(r.createdAt))}</small></span>
        <button type="button" class="orq-x" data-orq-act="dismiss" aria-label="${esc(t('orqDismiss'))}" title="${esc(t('orqDismiss'))}" ${busy ? 'disabled' : ''}>${ICON_CLOSE_SM}</button></header>
      <ul class="orq-lines">${lines}</ul>
      ${r.note ? `<p class="orq-note" dir="auto">${esc(r.note)}</p>` : ''}
      <div class="orq-acts"><button type="button" class="btn btn-primary orq-btn${busy ? ' is-busy' : ''}" data-orq-act="add" ${busy ? 'disabled' : ''}>${esc(t('orqAdd'))}</button>${canDo('send') ? `<button type="button" class="btn btn-ghost orq-btn" data-orq-act="send" ${busy ? 'disabled' : ''}>${esc(t('orqSend'))}</button>` : ''}</div>
    </article>`;
  }).join('')}</section>`;
}
function paintOrderRequests(){
  const box = document.getElementById('orderRequests');
  if(!box) return;
  box.innerHTML = renderOrderRequests();
  attachOrderRequests(box);
}
function attachOrderRequests(box = document.getElementById('orderRequests')){
  box?.querySelectorAll('[data-orq-act]').forEach(b=>b.onclick = ()=>orderRequestAct(b.closest('[data-orq]')?.dataset.orq, b.dataset.orqAct));
}
async function orderRequestAct(id, how){
  const r = orq.incoming.find(x=>x.id === id);
  if(!r || orq.busy.has(id)) return;
  const done = (status)=>{ orq.incoming = orq.incoming.filter(x=>x.id !== id); paintOrderRequests(); if(status) toast(status); };
  const put = async status=>{
    orq.busy.add(id); paintOrderRequests();
    const res = await api('order-requests/' + encodeURIComponent(id), {method:'PUT', body:{status}});
    orq.busy.delete(id);
    if(res.status === 409){ done(t('orqGone')); return false; }
    if(!res.ok){ paintOrderRequests(); toast(t('saveFailed'), 'warn'); return false; }
    return true;
  };
  if(how === 'dismiss'){ if(await put('dismissed')) done(t('orqDismissed')); return; }
  const usable = r.lines.filter(orqLineItem);
  if(!usable.length){ toast(t('orqNothing'), 'warn'); return; }
  if(how === 'send'){
    if(!canDo('send')){ toast(t('sendNoAccess'), 'warn'); return; }
    if(sharedDraft?.conflicts?.length){ toast(t('draftConflict')); return; }
    const others = Object.keys(state.cart).filter(k=>state.cart[k] > 0 && !usable.some(l=>l.itemId === k)).length;
    if(others && !(await showConfirm(t('orqSendAll')(others), {title:t('orqSendAllTitle'), okLabel:t('orqSendAllBtn'), okClass:'btn-primary'}))) return;
  }
  const account = state.account;
  if(!(await put('added')) || state.account !== account) return;
  for(const l of usable) state.cart[l.itemId] = Math.min(99_999, orqRound((state.cart[l.itemId] || 0) + Number(l.qty)));
  done('');
  if(state.view === 'order') refreshOrderView(); else persistCartDraft();
  if(how === 'add'){ toast(t('orqAdded')(personName(r.from))); return; }
  if(await startSendQueue()) await api('order-requests/' + encodeURIComponent(id), {method:'PUT', body:{status:'sent'}, quiet:true});
}

/* ---------- Rico's cards ---------- */
function ricoPeopleCard(p, mi, actions){
  if(p.kind === 'screen_note'){
    const names = (Array.isArray(p.to) ? p.to : []).map(personName).filter(Boolean);
    if(!names.length) return '';
    const body = `<div class="sn-preview look-${esc(NOTE_LOOKS.includes(p.look) ? p.look : 'hearts')}"><span class="sn-art" aria-hidden="true">${noteArt(p.look)}</span><span class="sn-text" dir="auto">${esc(p.message)}</span></div><div class="rico-card-note">${esc(t('snWho')(names.join(t('snAnd'))))}</div>`;
    return ricoCard(ICON_PERSON_MSG, t('snCardTitle'), body, actions(esc(t('snPin'))), p);
  }
  if(p.kind === 'order_request'){
    const name = personName(p.to); if(!name || !Array.isArray(p.lines)) return '';
    const body = `<ul class="orq-lines in-card">${p.lines.map(l=>`<li><span dir="auto">${esc(l.name)}</span><b><bdi>${esc(ricoNum(l.qty))}</bdi>${unitLabel(l.unitId) ? ` <small>${esc(unitLabel(l.unitId))}</small>` : ''}</b></li>`).join('')}</ul>${p.note ? `<div class="rico-card-msg" dir="auto">${esc(p.note)}</div>` : ''}<div class="rico-card-note">${esc(t('orqCardNote')(name))}</div>`;
    return ricoCard(NAV_ICONS.order, t('orqCardTitle')(name), body, actions(esc(t('pmSend'))), p);
  }
  if(p.kind === 'calendar_add'){
    const when = d=>d ? formatIraqDateTime(new Date(d), {weekday:'short', day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}) : '';
    const body = ricoFields([[t('calWhat'), p.title], [t('calWhen'), when(p.start) + (p.end ? ' – ' + formatIraqDateTime(new Date(p.end), {hour:'numeric', minute:'2-digit'}) : '')], ...(p.note ? [[t('itemNoteLabel'), p.note]] : [])]);
    return ricoCard(ICON_CALENDAR, t('calCard'), body, actions(esc(t('calAdd'))), p);
  }
  if(p.kind === 'sheet_append' && Array.isArray(p.rows)){
    const rows = p.rows.slice(0, 6);
    const body = `<div class="conn-table-wrap"><table class="conn-table">${rows.map(r=>`<tr>${(Array.isArray(r) ? r : [r]).slice(0, 6).map(c=>`<td dir="auto">${esc(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</table></div>${p.rows.length > rows.length ? `<div class="rico-card-note">${esc(t('sheetMore')(p.rows.length - rows.length))}</div>` : ''}`;
    return ricoCard(ICON_GSHEET, t('sheetCard')(p.rows.length), body, actions(esc(t('calAdd'))), p);
  }
  if(p.kind === 'webhook_send'){
    const body = `<div class="rico-card-msg" dir="auto">${esc(p.message)}</div>`;
    return ricoCard(ICON_CONN_LINK, t('whCard')(p.connection || ''), body, actions(esc(t('pmSend'))), p);
  }
  return null;
}
/* What a card's button does. undefined: not one of these cards. */
async function ricoPeopleApply(p){
  const fail = async (res, map = {})=>{ await showAlert(t(map[res.data?.error] || map[res.status] || (res.status === 429 ? 'pmTooMany' : 'saveFailed'))); return false; };
  if(p.kind === 'screen_note'){
    const res = await api('screen-notes', {method:'POST', body:{to:p.to, text:p.message, look:p.look}});
    if(!res.ok) return fail(res);
    p.doneLabel = t('snPinned');
    notesLoad();
    return true;
  }
  if(p.kind === 'order_request'){
    const res = await api('order-requests', {method:'POST', body:{to:p.to, lines:p.lines.map(l=>({itemId:l.itemId, qty:l.qty})), note:p.note || ''}});
    if(!res.ok) return fail(res, {not_orderable:'orqNotOrderable', cannot_order:'orqCannot'});
    p.doneLabel = t('orqCardDone')(personName(p.to));
    orderRequestsLoad();
    return true;
  }
  if(p.kind === 'calendar_add'){
    const res = await api('connections/google/calendar', {method:'POST', body:{title:p.title, start:p.start, end:p.end || undefined, note:p.note || ''}});
    if(!res.ok) return fail(res, {not_connected:'connGoogleOff'});
    p.doneLabel = t('calDone');
    return true;
  }
  if(p.kind === 'sheet_append'){
    const res = await api('connections/google/sheet-append', {method:'POST', body:{spreadsheet:p.spreadsheet, range:p.range, rows:p.rows}});
    if(!res.ok) return fail(res, {not_connected:'connGoogleOff', sheet_not_found:'sheetNotFound'});
    p.doneLabel = t('sheetDone')(res.data?.added || p.rows.length);
    return true;
  }
  if(p.kind === 'webhook_send'){
    if(!/^w[0-9a-f]{12}$/.test(p.connectionId || '')) return false;
    const res = await api('connections/' + p.connectionId + '/send', {method:'POST', body:{message:p.message}});
    if(!res.ok) return fail(res, {connection_off:'connOffNow', send_failed:'connSendFailed'});
    p.doneLabel = t('whDone');
    return true;
  }
  return undefined;
}

/* ---------- Rico's home: the quiet list (Option 1) ---------- */
function ricoQuietRows(){
  const rows = [];
  if(canOpen('order')) for(const r of orq.incoming.slice(0, 3))
    rows.push({icon:NAV_ICONS.order, tone:'req', title:t('orqFrom')(personName(r.from) || t('orqSomeone')), text:r.lines.map(l=>l.name).join(', '), at:r.createdAt, attr:'data-q-order', act:t('orqOpen')});
  if(canOpen('order')) for(const l of ricoLateOrders().slice(0, 2))
    rows.push({icon:ICON_CLOCK_Q, tone:'late', title:t('qLate')(l.name), text:t('qLateSub')(formatStoredIraqTime(l.time)), attr:'data-q-order', act:t('orqOpen')});
  return rows;
}
const ICON_CLOCK_Q = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`;
function renderRicoQuiet(){
  const rows = ricoQuietRows();
  if(!rows.length) return '';
  return `<ul class="q-list" aria-label="${esc(t('qListLabel'))}">${rows.map((r, i)=>`<li class="q-row q-${r.tone}" style="--i:${i}">
    <span class="q-ic" aria-hidden="true">${r.icon}</span>
    <span class="q-main"><b dir="auto">${esc(r.title)}</b><span class="q-text" dir="auto">${esc(r.text)}</span>${r.extra || ''}</span>
    ${r.at ? `<small class="q-at">${esc(timeAgo(r.at))}</small>` : ''}
    ${r.act ? `<button type="button" class="q-act" ${r.attr}>${esc(r.act)}</button>` : ''}
  </li>`).join('')}</ul>`;
}
function ricoQuietSub(){
  const n = ricoQuietRows().filter(r=>r.tone !== 'note').length;
  return n ? t('qNeedsYou')(n) : t('qAllQuiet');
}
function ricoPaintHome(){
  const box = document.getElementById('ricoQuiet');
  if(!box || rico.messages.length) return;
  box.innerHTML = renderRicoQuiet();
  const sub = document.getElementById('ricoQuietSub');
  if(sub) sub.textContent = ricoQuietSub();
  attachRicoQuiet();
}
function attachRicoQuiet(){
  document.querySelectorAll('[data-q-order]').forEach(b=>b.onclick = ()=>goView('order'));
  document.querySelectorAll('[data-q-reply]').forEach(b=>b.onclick = ()=>{
    const input = document.getElementById('ricoInput');
    if(!input) return;
    input.value = t('pmReplyPrefill')(personName(b.dataset.qReply));
    input.dispatchEvent(new Event('input', {bubbles:true}));
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
  document.querySelectorAll('#ricoQuiet [data-routine-fill]').forEach(b=>b.onclick = ()=>{ const m = rico.inbox.find(x=>String(x.id) === b.dataset.routineFill); if(!ricoFillRoutineOrder(m)) toast(t('saveFailed'), 'warn'); });
  document.querySelectorAll('#ricoQuiet [data-routine-ask]').forEach(b=>b.onclick = ()=>ricoAskScheduled(b.dataset.routineAsk));
}

/* ---------- Settings > Phone number ---------- */
const phoneState = {data:null};
function renderPhoneRow(){
  const linked = phoneState.data?.linked;
  return `<button type="button" class="settings-row" id="phoneLinkBtn">${setIcon('phoneLink')}<span>${esc(t('phoneTitle'))}${linked ? `<small dir="ltr">${esc(linked.masked)}</small>` : ''}</span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
}
async function phoneLoad(){
  const account = state.account;
  const r = await api('phone', {quiet:true});
  if(state.account !== account || !r.ok) return null;
  phoneState.data = r.data;
  return r.data;
}
async function openPhoneLink(){
  const data = phoneState.data || await phoneLoad();
  if(!data){ toast(t('loadFailed'), 'warn'); return; }
  const ch = data.channels || {};
  const channels = ['whatsapp', 'sms'].filter(c=>ch[c]);
  if(data.linked){
    const {el, close} = openKitchenSheet('phone-sheet', `<div class="sel-title">${esc(t('phoneTitle'))}</div>
      <div class="phone-linked"><span class="phone-ok" aria-hidden="true">${ICON_CHECK}</span><b dir="ltr">${esc(data.linked.masked)}</b><small>${esc(t('phoneLinkedVia')(t('phoneCh_' + data.linked.channel)))}</small></div>
      <p class="phone-hint">${esc(t('phoneLinkedHint'))}</p>
      <div class="phone-acts"><button type="button" class="btn btn-ghost" data-phone-change>${esc(t('phoneChange'))}</button><button type="button" class="btn btn-ghost danger-text" data-phone-remove>${esc(t('phoneRemove'))}</button></div>`, t('phoneTitle'));
    el.querySelector('[data-phone-change]').onclick = ()=>{ close(); phoneStart(channels, true); };
    el.querySelector('[data-phone-remove]').onclick = async ()=>{
      if(!(await showConfirm(t('phoneRemoveAsk'), {okLabel:t('phoneRemove')}))) return;
      const r = await api('phone', {method:'DELETE'});
      if(!r.ok){ toast(t('saveFailed'), 'warn'); return; }
      phoneState.data = {...data, linked:null};
      close(); toast(t('phoneRemoved')); if(state.view === 'settings') render();
    };
    return;
  }
  phoneStart(channels, false);
}
function phoneStart(channels, changing){
  if(!channels.length){ showAlert(t('phoneNotReady')); return; }
  let channel = channels[0], step = 'number', phone = '', wait = 0, timer = null;
  const {el, close} = openKitchenSheet('phone-sheet', `<div class="sel-title">${esc(t(changing ? 'phoneChange' : 'phoneTitle'))}</div><div class="phone-body" aria-live="polite"></div>`, t('phoneTitle'));
  const body = el.querySelector('.phone-body');
  const stop = ()=>{ if(timer){ clearInterval(timer); timer = null; } };
  new MutationObserver((_, o)=>{ if(!el.isConnected){ stop(); o.disconnect(); } }).observe(document.body, {childList:true});
  const status = (msg, bad)=>{ const s = body.querySelector('.phone-status'); if(s){ s.textContent = msg || ''; s.classList.toggle('bad', !!bad); } };
  const draw = ()=>{
    stop();
    if(step === 'number'){
      body.innerHTML = `<p class="phone-hint">${esc(t('phoneHint'))}</p>
        <label class="phone-field"><span>${esc(t('phoneNumber'))}</span><input type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" placeholder="0750 123 4567" value="${esc(phone)}" data-phone-input></label>
        ${channels.length > 1 ? `<div class="pill-seg phone-seg" role="radiogroup" aria-label="${esc(t('phoneSendBy'))}">${channels.map(c=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${c === channel}" data-phone-ch="${c}">${esc(t('phoneCh_' + c))}</button>`).join('')}</div>` : `<p class="phone-hint">${esc(t('phoneSendsBy')(t('phoneCh_' + channel)))}</p>`}
        <p class="phone-status" role="status"></p>
        <button type="button" class="btn btn-primary phone-go" data-phone-send>${esc(t('phoneSendCode'))}</button>`;
      const input = body.querySelector('[data-phone-input]');
      body.querySelectorAll('[data-phone-ch]').forEach(b=>b.onclick = ()=>{ channel = b.dataset.phoneCh; phone = input.value; draw(); });
      body.querySelector('[data-phone-send]').onclick = ()=>send(input.value);
      input.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); send(input.value); } };
      setTimeout(()=>input.focus(), 60);
      return;
    }
    body.innerHTML = `<p class="phone-hint">${esc(t('phoneCodeSent')(t('phoneCh_' + channel)))} <b dir="ltr">${esc(phone)}</b></p>
      <div class="phone-code" dir="ltr">${Array.from({length:6}, (_, i)=>`<input type="text" inputmode="numeric" autocomplete="${i ? 'off' : 'one-time-code'}" maxlength="${i ? 1 : 6}" aria-label="${esc(t('phoneDigit')(i + 1))}" data-d="${i}">`).join('')}</div>
      <p class="phone-status" role="status"></p>
      <div class="phone-acts"><button type="button" class="btn btn-ghost" data-phone-back>${esc(t('phoneEdit'))}</button><button type="button" class="btn btn-ghost" data-phone-again disabled></button></div>`;
    const boxes = [...body.querySelectorAll('[data-d]')];
    const again = body.querySelector('[data-phone-again]');
    const tick = ()=>{ const left = Math.max(0, Math.ceil((wait - Date.now()) / 1000)); again.disabled = left > 0; again.textContent = left ? t('phoneAgainIn')(left) : t('phoneAgain'); if(!left) stop(); };
    tick(); timer = setInterval(tick, 1000);
    again.onclick = ()=>send(phone);
    body.querySelector('[data-phone-back]').onclick = ()=>{ step = 'number'; draw(); };
    const code = ()=>boxes.map(b=>b.value).join('');
    const fill = (from, digits)=>{ [...digits].slice(0, 6 - from).forEach((d, k)=>{ boxes[from + k].value = d; }); boxes[Math.min(5, from + digits.length)].focus(); };
    boxes.forEach((b, i)=>{
      b.oninput = ()=>{
        const digits = toLatinDigits(b.value).replace(/\D/g, '');
        b.value = '';
        if(digits) fill(i, digits);
        status('');
        if(code().length === 6) verify(code());
      };
      b.onkeydown = e=>{ if(e.key === 'Backspace' && !b.value && i){ boxes[i - 1].value = ''; boxes[i - 1].focus(); e.preventDefault(); } };
      b.onpaste = e=>{ const d = toLatinDigits(e.clipboardData?.getData('text') || '').replace(/\D/g, ''); if(d){ e.preventDefault(); boxes.forEach(x=>{ x.value = ''; }); fill(0, d); if(code().length === 6) verify(code()); } };
    });
    setTimeout(()=>boxes[0].focus(), 60);
  };
  let busy = false;
  const send = async raw=>{
    if(busy) return;
    const v = String(raw || '').trim();
    if(!v){ status(t('phoneBadNumber'), true); return; }
    busy = true; status(t('phoneSending'));
    const r = await api('phone/code', {method:'POST', body:{phone:v, channel, lang:state.lang}});
    busy = false;
    if(!el.isConnected) return;
    if(!r.ok){ status(t(PHONE_ERRORS[r.data?.error] || 'phoneSendFailed'), true); return; }
    phone = r.data?.phone || v; wait = Date.now() + 60_000; step = 'code'; draw();
  };
  const verify = async c=>{
    if(busy) return;
    busy = true; status(t('phoneChecking'));
    body.querySelectorAll('[data-d]').forEach(b=>{ b.disabled = true; });
    const r = await api('phone/verify', {method:'POST', body:{code:c}});
    busy = false;
    if(!el.isConnected) return;
    if(r.ok){
      phoneState.data = null; phoneLoad().then(()=>{ if(state.view === 'settings') render(); });
      body.innerHTML = `<div class="phone-linked done"><span class="phone-ok" aria-hidden="true">${ICON_CHECK}</span><b>${esc(t('phoneLinked'))}</b></div>`;
      setTimeout(close, 1100);
      return;
    }
    body.querySelectorAll('[data-d]').forEach(b=>{ b.disabled = false; b.value = ''; });
    body.querySelector('.phone-code')?.classList.remove('shake'); void body.offsetWidth; body.querySelector('.phone-code')?.classList.add('shake');
    status(t(PHONE_ERRORS[r.data?.error] || 'phoneCodeWrong'), true);
    body.querySelector('[data-d]')?.focus();
  };
  draw();
}
const PHONE_ERRORS = {invalid_phone:'phoneBadNumber', wait:'phoneWait', too_many_codes:'phoneTooMany', locked:'phoneLocked', code_expired:'phoneExpired', wrong_code:'phoneCodeWrong',
  whatsapp_window:'phoneWaWindow', whatsapp_not_allowed:'phoneWaNotAllowed', channel_unavailable:'phoneNotReady', no_code:'phoneExpired'};
function toLatinDigits(s){ return String(s).replace(/[٠-٩]/g, d=>String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, d=>String(d.charCodeAt(0) - 1776)); }

/* ---------- Admin > Connections (Rozh) ---------- */
function renderConnectionsRow(){
  return `<button type="button" class="adh-row" data-conn-open><i class="set-ico adh-sq" style="background:#0A84FF" aria-hidden="true">${ICON_CONN_LINK}</i><span class="adh-main"><b>${esc(t('connTitle'))}</b><small>${esc(t('connSub'))}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
}
async function openConnections(){
  if(!isRozha()) return;
  const {el, close} = openKitchenSheet('conn-sheet', `<div class="sel-title">${esc(t('connTitle'))}</div><div class="conn-body">${loadingLines(3)}</div>`, t('connTitle'));
  void close;
  const body = el.querySelector('.conn-body');
  const load = async ()=>{
    const r = await api('connections', {quiet:true});
    if(!el.isConnected) return;
    if(!r.ok){ body.innerHTML = `<p class="phone-hint">${esc(t('loadFailed'))}</p>`; return; }
    draw(r.data);
  };
  const draw = d=>{
    const g = d.google || {};
    const gState = !g.ready ? t('connGoogleNotReady') : g.connected ? (g.enabled ? t('connGoogleOn')(g.email || 'Google') : t('connSwitchedOff')) : t('connGoogleNotYet');
    const lastBad = s=>s && s !== 'ok';
    body.innerHTML = `<p class="phone-hint">${esc(t('connHint'))}</p>
      <div class="conn-group"><div class="conn-row"><span class="conn-logo g" aria-hidden="true">G</span><span class="conn-main"><b>Google</b><small>${esc(t('connGoogleWhat'))}</small><small class="${g.connected && g.enabled && !lastBad(g.lastStatus) ? 'ok' : lastBad(g.lastStatus) && g.connected ? 'bad' : ''}">${esc(g.lastStatus === 'reconnect' ? t('connReconnect') : gState)}</small></span>
        ${g.ready ? g.connected ? `<label class="conn-switch"><span class="sr-only">Google</span><input type="checkbox" role="switch" data-conn-toggle="google" ${g.enabled ? 'checked' : ''}></label>` : `<button type="button" class="btn btn-primary conn-btn" data-conn-google>${esc(t('connConnect'))}</button>` : ''}</div>
        ${g.ready && g.connected ? `<div class="conn-row conn-sub"><button type="button" class="rico-link" data-conn-google>${esc(t('connReconnectBtn'))}</button><button type="button" class="rico-link danger-text" data-conn-del="google">${esc(t('connRemove'))}</button></div>` : ''}</div>
      <div class="section-title">${esc(t('connWebsites'))}</div>
      <div class="conn-group">${(d.websites || []).map(w=>`<div class="conn-row"><span class="conn-logo" aria-hidden="true">${ICON_CONN_LINK}</span><span class="conn-main"><b dir="auto">${esc(w.name)}</b><small dir="ltr">${esc(w.host || '')}</small>${w.lastStatus ? `<small class="${w.lastStatus === 'ok' ? 'ok' : 'bad'}">${esc(w.lastStatus === 'ok' ? t('connLastOk')(timeAgo(w.lastUsedAt)) : t('connLastBad'))}</small>` : ''}</span>
          <button type="button" class="rico-link" data-conn-test="${esc(w.id)}">${esc(t('connTest'))}</button>
          <label class="conn-switch"><span class="sr-only">${esc(w.name)}</span><input type="checkbox" role="switch" data-conn-toggle="${esc(w.id)}" ${w.enabled ? 'checked' : ''}></label>
          <button type="button" class="orq-x" data-conn-del="${esc(w.id)}" aria-label="${esc(t('connRemove'))}">${ICON_CLOSE_SM}</button></div>`).join('') || `<p class="phone-hint conn-empty">${esc(t('connNoWebsites'))}</p>`}
        <button type="button" class="conn-row conn-add" data-conn-add>${ICON_PLUS}<span>${esc(t('connAddWebsite'))}</span></button></div>`;
    body.querySelectorAll('[data-conn-google]').forEach(b=>b.onclick = async ()=>{
      const r = await api('google/start', {method:'POST'});
      if(!r.ok || typeof r.data?.url !== 'string' || !r.data.url.startsWith('https://accounts.google.com/')){ toast(t('connGoogleNotReady'), 'warn'); return; }
      window.open(r.data.url, '_blank', 'noopener');
      toast(t('connGoogleOpened'));
    });
    body.querySelectorAll('[data-conn-toggle]').forEach(x=>x.onchange = async ()=>{
      const r = await api('connections/' + x.dataset.connToggle, {method:'PUT', body:{enabled:x.checked}});
      if(!r.ok){ x.checked = !x.checked; toast(t('saveFailed'), 'warn'); }
    });
    body.querySelectorAll('[data-conn-del]').forEach(b=>b.onclick = async ()=>{
      if(!(await showConfirm(t('connRemoveAsk'), {okLabel:t('connRemove')}))) return;
      const r = await api('connections/' + b.dataset.connDel, {method:'DELETE'});
      if(!r.ok){ toast(t('saveFailed'), 'warn'); return; }
      load();
    });
    body.querySelectorAll('[data-conn-test]').forEach(b=>b.onclick = async ()=>{
      b.disabled = true;
      const r = await api('connections/' + b.dataset.connTest + '/test', {method:'POST'});
      b.disabled = false;
      toast(r.ok ? t('connTestOk') : t('connTestBad'), r.ok ? 'ok' : 'warn');
      load();
    });
    body.querySelector('[data-conn-add]').onclick = ()=>showFormModal({
      title:esc(t('connAddWebsite')),
      bodyHtml:`<p class="modal-msg">${esc(t('connAddHint'))}</p><div class="field"><label for="connName">${esc(t('name'))}</label><input id="connName" maxlength="60" dir="auto"></div><div class="field"><label for="connUrl">${esc(t('connUrl'))}</label><input id="connUrl" type="url" inputmode="url" dir="ltr" maxlength="500" placeholder="https://"></div>`,
      okLabel:t('save'),
      onSubmit:async ()=>{
        const name = document.getElementById('connName').value.trim(), url = document.getElementById('connUrl').value.trim();
        if(!name || !/^https:\/\/[^\s]+\.[^\s]+/.test(url)) return {error:t('connBadUrl')};
        const r = await api('connections', {method:'POST', body:{name, url}});
        if(!r.ok) return {error:t(r.status === 409 ? 'connTooMany' : r.data?.error === 'invalid_input' ? 'connBadUrl' : 'saveFailed')};
        load();
        return {};
      },
    });
  };
  load();
}

/* ---------- Screen notes (2026-12-10) ----------
   A note someone asked Rico to pin on this person's screen: a small card under the top bar on every
   screen, with hearts, confetti or stars the first time it shows. It stays until they put it away; the
   sender can take it back. No notification. */
const NOTE_LOOKS = ['hearts', 'confetti', 'stars', 'plain'];
const snState = {mine:[], sent:[], open:false};
const SN_HEART = '<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/>';
const SN_STAR = '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>';
function noteArt(look){
  const shape = look === 'stars' ? SN_STAR : look === 'confetti' ? '<rect x="5" y="5" width="6" height="6" rx="1.5"/><circle cx="16.5" cy="8" r="3"/><path d="M6 15.5l3.5 4 3-4.5 3.5 4.5 3-3.5"/>' : look === 'plain' ? '<path d="M5 6h14M5 11h14M5 16h9"/>' : SN_HEART;
  const fill = look === 'hearts' || look === 'stars';
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${fill ? 0 : 2}" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
}
async function notesLoad(){
  if(!state.account) return;
  const account = state.account;
  const r = await api('screen-notes', {quiet:true});
  if(state.account !== account || !r.ok || !r.data) return;
  snState.mine = Array.isArray(r.data.mine) ? r.data.mine : [];
  snState.sent = Array.isArray(r.data.sent) ? r.data.sent : [];
  paintNotes();
}
function noteSeen(id){ return !!lget('noteSeen:' + state.account + ':' + id); }
function paintNotes(){
  let box = document.getElementById('screenNotes');
  const list = state.account ? snState.mine : [];
  if(!list.length){ box?.remove(); snState.open = false; return; }
  if(!box){ box = document.createElement('div'); box.id = 'screenNotes'; box.className = 'sn-dock'; document.body.appendChild(box); }
  const top = list[0], fresh = !noteSeen(top.id), look = NOTE_LOOKS.includes(top.look) ? top.look : 'hearts';
  const from = personName(top.from) || t('orqSomeone');
  const enter = box.dataset.top !== top.id; box.dataset.top = top.id;
  box.innerHTML = `<div class="sn-card look-${look}${snState.open ? ' open' : ''}${fresh ? ' fresh' : ''}${enter ? ' enter' : ''}" role="status">
    <button type="button" class="sn-face" data-sn-toggle aria-expanded="${snState.open}">
      <span class="sn-art" aria-hidden="true">${noteArt(look)}</span>
      <span class="sn-main"><small>${esc(t('snFrom')(from))}${list.length > 1 ? ` <bdi class="sn-more">+${list.length - 1}</bdi>` : ''}</small><span class="sn-text" dir="auto">${esc(top.text)}</span></span>
    </button>
    <div class="sn-acts"><button type="button" class="btn btn-ghost sn-btn" data-sn-away="${esc(top.id)}">${esc(t('snPutAway'))}</button>${canOpen('assistant') ? `<button type="button" class="btn btn-primary sn-btn" data-sn-back="${esc(top.from)}">${esc(t('snSendBack'))}</button>` : ''}</div>
    ${fresh && look !== 'plain' && !reducedMotion() ? `<div class="sn-burst" aria-hidden="true">${Array.from({length:14}, (_, i)=>`<i style="--x:${Math.round(Math.sin(i * 2.4) * 46)}vw;--d:${(i % 7) * 90}ms;--r:${(i * 47) % 360}deg">${noteArt(look)}</i>`).join('')}</div>` : ''}
  </div>`;
  if(fresh){ lset('noteSeen:' + state.account + ':' + top.id, 1); try{ playMilestone(); }catch{} }
  box.querySelector('[data-sn-toggle]').onclick = ()=>{ snState.open = !snState.open; box.querySelector('.sn-card').classList.toggle('open', snState.open); box.querySelector('[data-sn-toggle]').setAttribute('aria-expanded', String(snState.open)); };
  box.querySelector('[data-sn-away]').onclick = async e=>{
    const b = e.currentTarget; b.disabled = true;
    const r = await api('screen-notes/' + encodeURIComponent(b.dataset.snAway), {method:'DELETE'});
    if(!r.ok && r.status !== 409){ b.disabled = false; toast(t('saveFailed'), 'warn'); return; }
    snState.mine = snState.mine.filter(n=>n.id !== b.dataset.snAway); snState.open = false;
    box.querySelector('.sn-card')?.classList.add('leaving');
    setTimeout(paintNotes, reducedMotion() ? 0 : 220);
  };
  const back = box.querySelector('[data-sn-back]');
  if(back) back.onclick = ()=>{
    snState.open = false; paintNotes();
    goView('assistant');
    setTimeout(()=>{ const input = document.getElementById('ricoInput'); if(!input) return; input.value = t('pmReplyPrefill')(personName(back.dataset.snBack)); input.dispatchEvent(new Event('input', {bubbles:true})); input.focus(); }, 120);
  };
}

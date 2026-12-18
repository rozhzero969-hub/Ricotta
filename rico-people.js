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
  if(!canOpen('order')) return '';
  const banner = typeof renderOrderLinkBanner === 'function' ? renderOrderLinkBanner() : '';
  if(!orq.incoming.length) return banner;
  return banner + `<section class="orq" aria-label="${esc(t('orqTitle'))}">${orq.incoming.map(r=>{
    const name = personName(r.from) || t('orqSomeone');
    const lines = r.lines.map(l=>{
      const it = orqLineItem(l), unit = unitLabel(it?.unit || l.unitId);
      return `<li class="${it ? '' : 'off'}"><span dir="auto">${esc(it?.name || l.name)}</span><b><bdi>${esc(ricoNum(l.qty))}</bdi>${unit ? ` <small>${esc(unit)}</small>` : ''}</b></li>`;
    }).join('');
    const busy = orq.busy.has(r.id), fresh = !orq.shown.has(r.id);
    orq.shown.add(r.id);
    return `<article class="orq-card${fresh ? ' enter' : ''}" data-orq="${esc(r.id)}">
      <header class="orq-head"><span class="orq-av${personPhoto(r.from) ? ' has-photo' : ''}" data-pav="${esc(r.from)}" aria-hidden="true">${personPhoto(r.from) ? avatarInner(r.from) : esc(name.charAt(0).toUpperCase())}</span><span class="orq-who"><b>${esc(t('orqFrom')(name))}</b><small>${esc(timeAgo(r.createdAt))}</small></span>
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
    if(!res.ok) return fail(res, {too_many_today:'snTooMany'});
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
  /* Today's prepared orders and scheduled questions from Rico's tasks. Since the "Rico wrote" card went
     (2026-12-11) they had no button anywhere, so an order Rico prepared with auto-fill off could not be used. */
  const today = erbilNow().date, filled = new Set(typeof ricoRoutineFilledIds === 'function' ? ricoRoutineFilledIds() : []);
  for(const m of (rico.inbox || []).filter(m=>m.at && erbilDate(m.at) === today).slice(0, 3)){
    if(m.kind === 'routine_order' && canOpen('order') && Array.isArray(m.order?.lines) && !filled.has(m.id))
      rows.push({icon:NAV_ICONS.order, tone:'req', title:t('ricoWroteFirst'), text:ricoInboxText(m), at:m.at, attr:`data-routine-fill="${esc(m.id)}"`, act:t('inboxOpenOrder')});
    else if(m.kind === 'routine_ask' && typeof m.question === 'string' && m.question)
      rows.push({icon:NAV_ICONS.history, tone:'note', title:t('ricoWroteFirst'), text:ricoInboxText(m), at:m.at, attr:`data-routine-ask="${esc(m.id)}"`, act:t('schedAskNow')});
  }
  return rows;
}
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

/* ---------- Screen notes (2026-12-10, calmer 2026-12-11) ----------
   A note someone asked Rico to put on this person's screen. Rozh's picks (2026-12-11):
   - On iPhone it grows out of the Dynamic Island as a black pill; on Android and computers it is a soft
     popup at the top. Both have Love, Thanks and Reply.
   - It waits for a calm moment (not while typing, with a sheet open, or straight after a tap), shows
     once, and then turns into a heart that flies into Rico (or the account button). A small heart stays
     there until it is answered; tapping it shows the note again.
   - Love or Thanks goes back to the sender, who sees it the same way. A seen note clears by itself at
     the end of the day. Settings: Show, Quiet (no animation or sound, only the heart) or Off today.
   No notification. */
const NOTE_LOOKS = ['hearts', 'confetti', 'stars', 'plain'];
const snState = {mine:[], sent:[], showing:null, timer:0, lastTouch:0, loadedAt:Date.now()};
const SN_HEART = '<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/>';
const SN_STAR = '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>';
function noteArt(look){
  const shape = look === 'stars' ? SN_STAR : look === 'confetti' ? '<rect x="5" y="5" width="6" height="6" rx="1.5"/><circle cx="16.5" cy="8" r="3"/><path d="M6 15.5l3.5 4 3-4.5 3.5 4.5 3-3.5"/>' : look === 'plain' ? '<path d="M5 6h14M5 11h14M5 16h9"/>' : SN_HEART;
  const fill = look === 'hearts' || look === 'stars';
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${fill ? 0 : 2}" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
}
const snHeartSvg = cls=>`<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SN_HEART}</svg>`;
const snDay = (at = Date.now())=>new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Baghdad', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date(at));
/* Show, quiet or off. "Off today" lasts until midnight. */
function notesMode(){
  const m = ['show', 'quiet', 'off'].includes(state.settings?.notesMode) ? state.settings.notesMode : 'show';
  return m === 'off' && state.settings?.notesOffDay !== snDay() ? 'show' : m;
}
const snIsland = ()=>typeof isIOS === 'function' && isIOS() && !(typeof macShell === 'function' && macShell());
const snStill = ()=>reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches;
const snSeenHere = id=>!!lget('noteSeen:' + state.account + ':' + id);
/* Not yet shown to this person. */
const snUnseen = ()=>snState.mine.filter(n=>!n.seen?.[state.account] && !snSeenHere(n.id));
/* Seen today and not answered: these keep the small heart on Rico. */
const snWaiting = ()=>snState.mine.filter(n=>n.seen?.[state.account] || snSeenHere(n.id));

async function notesLoad(){
  if(!state.account) return;
  const account = state.account;
  const r = await api('screen-notes', {quiet:true});
  if(state.account !== account || !r.ok || !r.data) return;
  snState.mine = Array.isArray(r.data.mine) ? r.data.mine : [];
  snState.sent = Array.isArray(r.data.sent) ? r.data.sent : [];
  paintNotes();
}
/* Kept as the name the rest of the app calls. */
function paintNotes(){
  document.getElementById('screenNotes')?.remove();   // the old pinned card (before 2026-12-11)
  if(!state.account){ snClose(true); document.documentElement.classList.remove('sn-heart'); return; }
  if(snState.showing && !snState.mine.some(n=>n.id === snState.showing.id) && snState.showing.kind === 'note') snClose(true);
  snHeartBadge();
  // After opening the app, other things (tours, What's new) get their turn first.
  snSchedule(Date.now() - snState.loadedAt < 4000 ? 2800 : 900);
}
function snHeartBadge(){ document.documentElement.classList.toggle('sn-heart', !!state.account && snWaiting().length > 0 && !snState.showing); }

/* ----- When to show: a calm moment ----- */
function snBusy(){
  const a = document.activeElement;
  if(a && (a.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable="true"]'))) return true;
  if(document.querySelector('.modal-overlay, .sel-sheet, .pad-sheet, dialog[open]')) return true;   // a sheet or a question is open
  const vv = window.visualViewport;
  if(vv && vv.height < window.innerHeight * .72) return true;              // the keyboard is up
  if(Date.now() - snState.lastTouch < 1800) return true;                    // in the middle of tapping
  return document.visibilityState !== 'visible';
}
document.addEventListener('pointerdown', e=>{ if(!e.target.closest?.('.sni, .snp')) snState.lastTouch = Date.now(); }, true);
document.addEventListener('focusout', ()=>snSchedule(900));
// A sheet or question opening over a note tucks the note into Rico (it can be opened again from there).
new MutationObserver(()=>{ if(snState.showing && document.querySelector('.modal-overlay, .sel-sheet, .pad-sheet')) snClose(false); })
  .observe(document.body, {childList:true, subtree:true});
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState === 'visible') snSchedule(1200); });
function snSchedule(wait = 1500){
  clearTimeout(snState.timer);
  snState.timer = setTimeout(snTryShow, wait);
}
function snTryShow(){
  if(!state.account || snState.showing) return;
  const ack = snNextAck();
  const next = snUnseen()[0];
  if(!next && !ack) return;
  if(notesMode() === 'off') return;                                         // they wait until tomorrow
  if(snBusy()){ snSchedule(2500); return; }
  if(next) snShow(next, {}); else snShowAck(ack);
}

/* ----- The note ----- */
function snSafeTop(){
  const p = document.createElement('div');
  p.style.cssText = 'position:fixed;top:0;left:0;height:0;padding-top:env(safe-area-inset-top);visibility:hidden';
  document.body.appendChild(p);
  const v = parseFloat(getComputedStyle(p).paddingTop) || 0;
  p.remove();
  return v;
}
/* Where the pill starts: in the Home Screen app it grows out of the island itself; in Safari (which
   keeps the status bar for itself) and on notch phones it sits just under the status bar. */
function snIslandTop(){
  const safe = snSafeTop();
  const standalone = typeof isStandalone === 'function' && isStandalone();
  if(standalone && safe >= 56) return safe - 48;
  return standalone ? safe + 6 : 8;
}
const SN_COLORS = {rozha:['#E0457B', '#B0174E'], yunis:['#3E8BFF', '#1F5FD1'], ahmad:['#F2A33A', '#D97A0E']};
function snAvatar(who){
  const c = SN_COLORS[who] || ['#8E8E93', '#636366'];
  const photo = personPhoto(who);
  return `<span class="sn-av${photo ? ' has-photo' : ''}" data-pav="${esc(who)}" style="background:linear-gradient(140deg,${c[0]},${c[1]})" aria-hidden="true">${photo ? avatarInner(who) : esc((personName(who) || '?').slice(0, 1))}</span>`;
}
function snShow(note, {replay = false} = {}){
  if(snState.showing) snClose(true);                      // only ever one on the screen
  const quiet = notesMode() === 'quiet' && !replay;
  lset('noteSeen:' + state.account + ':' + note.id, 1);
  if(!note.seen?.[state.account]) api('screen-notes/' + encodeURIComponent(note.id) + '/seen', {method:'POST', quiet:true});
  note.seen = {...(note.seen || {}), [state.account]:new Date().toISOString()};
  if(quiet){ snHeartBadge(); snBump(true); snSchedule(1500); return; }
  const look = NOTE_LOOKS.includes(note.look) ? note.look : 'hearts';
  const more = snUnseen().filter(n=>n.id !== note.id).length;
  const from = personName(note.from) || t('orqSomeone');
  const reply = canOpen('assistant');
  const island = snIsland();
  const el = document.createElement('div');
  el.className = (island ? 'sni' : 'snp') + ' look-' + look;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t('snFrom')(from));
  if(island) el.style.setProperty('--sni-top', snIslandTop() + 'px');
  el.innerHTML = `<div class="sn-body">
      ${snAvatar(note.from)}
      <div class="sn-words"><small><span dir="auto">${esc(from)}</span>${more ? ` <bdi class="sn-more">${esc(t('snMore')(more))}</bdi>` : ''}</small><p class="sn-text" dir="auto">${esc(note.text)}</p></div>
      <span class="sn-look" aria-hidden="true">${noteArt(look)}</span>
    </div>
    <div class="sn-acts">
      <button type="button" class="sn-btn" data-sn="love">${snHeartSvg('sn-btn-heart')}<span>${esc(t('snLove'))}</span></button>
      <button type="button" class="sn-btn" data-sn="thanks"><span>${esc(t('snThanks'))}</span></button>
      ${reply ? `<button type="button" class="sn-btn sn-main" data-sn="reply"><span>${esc(t('snReply'))}</span></button>` : ''}
    </div>`;
  document.body.appendChild(el);
  snState.showing = {kind:'note', id:note.id, el, note};
  snHeartBadge();
  const still = snStill();
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add(still ? 'open-still' : 'open')));
  // The first note of the day gets the soft sound; later ones come quietly.
  const soundKey = 'snSound:' + state.account;
  if(lget(soundKey) !== snDay()){ lset(soundKey, snDay()); try{ playMilestone(); }catch{} }
  try{ haptic('light'); }catch{}
  el.querySelectorAll('[data-sn]').forEach(b=>b.addEventListener('click', ()=>snAnswer(b.dataset.sn, b)));
  snSwipeUp(el, ()=>snClose(false));
  // It tucks itself away after 12 seconds; while a finger or the mouse is on it, it waits.
  const later = ()=>{ clearTimeout(snState.idle); snState.idle = setTimeout(()=>snClose(false), 12000); };
  later();
  el.addEventListener('pointerdown', later);
  el.addEventListener('mouseenter', ()=>clearTimeout(snState.idle));
  el.addEventListener('mouseleave', later);
}
/* A tap anywhere else, Escape, or a swipe up tucks it away into Rico. */
document.addEventListener('pointerdown', e=>{ if(snState.showing && !e.target.closest?.('.sni, .snp')) snClose(false); }, true);
document.addEventListener('keydown', e=>{ if(e.key === 'Escape' && snState.showing) snClose(false); });
function snSwipeUp(el, done){
  let y0 = null;
  el.addEventListener('pointerdown', e=>{ y0 = e.clientY; });
  el.addEventListener('pointermove', e=>{ if(y0 != null && e.clientY - y0 < -28){ y0 = null; done(); } });
  el.addEventListener('pointerup', ()=>{ y0 = null; });
}
async function snAnswer(kind, btn){
  const s = snState.showing;
  if(!s || s.kind !== 'note') return;
  clearTimeout(snState.idle);
  btn.classList.add('press');
  const id = s.id, from = s.note.from;
  if(kind === 'reply'){
    // Reply puts the note away and opens Rico with "Write Rozh a note: ".
    snState.mine = snState.mine.filter(n=>n.id !== id);
    api('screen-notes/' + encodeURIComponent(id), {method:'DELETE', quiet:true});
    snClose(true);
    goView('assistant');
    setTimeout(()=>{ const input = document.getElementById('ricoInput'); if(!input) return; input.value = t('pmReplyPrefill')(personName(from)); input.dispatchEvent(new Event('input', {bubbles:true})); input.focus(); }, 140);
    return;
  }
  snState.mine = snState.mine.filter(n=>n.id !== id);
  snFly(btn);
  snClose(true, true);
  try{ haptic('success'); }catch{}
  const r = await api('screen-notes/' + encodeURIComponent(id) + '/react', {method:'POST', body:{kind}, quiet:true});
  if(!r.ok && r.status !== 409) toast(t('saveFailed'), 'warn');
}
/* Closes the note. Not answered: it turns into a heart that flies into Rico and waits there. */
function snClose(silent, answered = false){
  const s = snState.showing;
  clearTimeout(snState.idle);
  if(!s) return;
  snState.showing = null;
  const el = s.el;
  if(!silent && s.kind === 'note') snFly(el.querySelector('.sn-look') || el);
  el.classList.remove('open', 'open-still');
  el.classList.add(answered ? 'answered' : 'closing');
  setTimeout(()=>el.remove(), snStill() ? 0 : 520);
  setTimeout(()=>{ snHeartBadge(); snSchedule(1400); }, snStill() ? 0 : 900);
}
const snTarget = ()=>document.getElementById('ricoTopBtn') || document.getElementById('accountBtn');
function snBump(badgeToo){
  const tgt = snTarget();
  if(!tgt || snStill()) return;
  tgt.classList.remove('sn-bump'); void tgt.offsetWidth; tgt.classList.add('sn-bump');
  if(badgeToo) snHeartBadge();
}
/* The heart flies from the button (or the note) into Rico. */
function snFly(from){
  const tgt = snTarget();
  if(!tgt || snStill() || !from?.getBoundingClientRect){ snBump(); return; }
  const a = from.getBoundingClientRect(), b = tgt.getBoundingClientRect();
  if(!b.width) return;
  const h = document.createElement('div');
  h.className = 'sn-fly';
  h.innerHTML = snHeartSvg('');
  document.body.appendChild(h);
  const x0 = a.left + a.width / 2 - 14, y0 = a.top + a.height / 2 - 14, x1 = b.left + b.width / 2 - 14, y1 = b.top + b.height / 2 - 14;
  const mx = (x0 + x1) / 2 + (x1 > x0 ? 24 : -24), my = Math.max(y0, y1) + 64;
  const anim = h.animate([
    {transform:`translate(${x0}px,${y0}px) scale(.6)`, opacity:0},
    {transform:`translate(${x0}px,${y0}px) scale(1.45)`, opacity:1, offset:.18},
    {transform:`translate(${mx}px,${my}px) scale(1.05)`, opacity:1, offset:.6},
    {transform:`translate(${x1}px,${y1}px) scale(.45)`, opacity:.9},
  ], {duration:880, easing:'cubic-bezier(.45,0,.25,1)', fill:'forwards'});
  anim.onfinish = ()=>{ h.remove(); snBump(); };
}
/* While the small heart shows, tapping Rico (or the account button) shows the note again. */
document.addEventListener('click', e=>{
  if(!document.documentElement.classList.contains('sn-heart') || snState.showing) return;
  const tgt = e.target.closest?.('#ricoTopBtn, #accountBtn');
  if(!tgt || tgt !== snTarget()) return;
  const n = snWaiting().slice(-1)[0];
  if(!n) return;
  e.preventDefault(); e.stopPropagation();
  snShow(n, {replay:true});
}, true);

/* ----- The sender sees the answer: "Ahmad loved your note" ----- */
function snNextAck(){
  const since = lget('snAck:' + state.account) || '';
  const all = [];
  for(const n of snState.sent) for(const [who, r] of Object.entries(n.reactions || {})) if(r?.at > since && ['love', 'thanks'].includes(r.kind)) all.push({who, kind:r.kind, at:r.at, text:n.text});
  return all.sort((x, y)=>x.at < y.at ? -1 : 1)[0] || null;
}
function snShowAck(ack){
  if(snState.showing) snClose(true);
  lset('snAck:' + state.account, ack.at);
  const island = snIsland();
  const el = document.createElement('div');
  el.className = (island ? 'sni' : 'snp') + ' sn-ack';
  el.setAttribute('role', 'status');
  if(island) el.style.setProperty('--sni-top', snIslandTop() + 'px');
  const name = personName(ack.who) || t('orqSomeone');
  el.innerHTML = `<div class="sn-body">${snAvatar(ack.who)}<div class="sn-words"><p class="sn-text" dir="auto">${esc(ack.kind === 'love' ? t('snAckLove')(name) : t('snAckThanks')(name))}</p></div><span class="sn-look" aria-hidden="true">${ack.kind === 'love' ? snHeartSvg('') : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#30D158" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16.2 9.5"/></svg>'}</span></div>`;
  document.body.appendChild(el);
  snState.showing = {kind:'ack', el};
  const still = snStill();
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add(still ? 'open-still' : 'open')));
  try{ haptic('light'); }catch{}
  snState.idle = setTimeout(()=>snClose(true), 3600);
  el.addEventListener('click', ()=>snClose(true));
}

/* ----- Settings: Screen notes (Show / Quiet / Off today) ----- */
function renderNotesSetting(){
  const m = notesMode();
  return `<div class="dark-row sn-set-row"><div class="set-head">${setIcon('screenNotes')}<span>${esc(t('snSetTitle'))}<small>${esc(t('snSetHint'))}</small></span></div><div class="pill-seg" role="radiogroup" aria-label="${esc(t('snSetTitle'))}">${[['show', 'snSetShow'], ['quiet', 'snSetQuiet'], ['off', 'snSetOff']].map(([v, k])=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${m === v}" data-sn-mode="${v}">${esc(t(k))}</button>`).join('')}</div></div>`;
}
document.addEventListener('click', e=>{
  const b = e.target.closest?.('[data-sn-mode]');
  if(!b) return;
  const v = b.dataset.snMode;
  if(v === 'off') setSetting('notesOffDay', snDay());
  setSetting('notesMode', v);
  document.querySelectorAll('[data-sn-mode]').forEach(x=>x.setAttribute('aria-checked', String(x.dataset.snMode === v)));
  if(v !== 'off') snSchedule(800);
});

/* ---------- Order links (2026-12-11) ----------
   Rozh prepares an order and, instead of sending it to the suppliers, shares it as a link. Whoever opens
   it (signed in, with the Order screen) gets it in their own basket: they can add, remove and change
   amounts, then send it the usual way. A link works for 24 hours. */
const OL_KEY = 'openOrderLink';
const OL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const olState = {banner:null, busy:false};
// Encode all 128 bits of the existing order ID in a shorter, URL-safe form.
function orderCode(id){
  const bytes = id.replaceAll('-', '').match(/../g).map(hex=>parseInt(hex,16));
  return btoa(String.fromCharCode(...bytes)).slice(0,22).replaceAll('+','-').replaceAll('/','_');
}
function orderId(code){
  if(!/^[A-Za-z0-9_-]{22}$/.test(code || '')) return code;
  const bytes = atob(code.replaceAll('-','+').replaceAll('_','/')+'==');
  const hex = Array.from(bytes, c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
// ?order=<id> is kept until the person is signed in, and taken out of the address at once
// (so a reload or a bookmark doesn't open it again).
(function(){
  try{
    const u = new URL(location.href), id = orderId(u.searchParams.get('order'));
    if(!u.searchParams.has('order')) return;
    if(id && OL_ID.test(id)) lset(OL_KEY, id.toLowerCase());
    u.searchParams.delete('order');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  }catch{}
})();
const olUntil = iso=>formatIraqDateTime(iso, {weekday:'short', hour:'numeric', minute:'2-digit'});

/* The round link button next to Send. */
function renderOrderLinkButton(){
  return `<button type="button" class="send-link-btn" id="shareOrderLinkBtn" aria-label="${esc(t('olShare'))}" title="${esc(t('olShare'))}" ${cartCount() === 0 ? 'disabled' : ''}>${ICON_LINK}</button>`;
}
/* The order being shared: the basket, or (on Send to suppliers) every supplier's lines. */
function orderLinkLines(fromQueue){
  if(fromQueue && Array.isArray(state.queue)){
    const want = new Map();
    for(const e of state.queue) for(const i of e.items || []) if(i?.itemId && Number(i.qty) > 0) want.set(i.itemId, orqRound((want.get(i.itemId) || 0) + Number(i.qty)));
    return [...want].map(([itemId, qty])=>({itemId, qty}));
  }
  return Object.entries(state.cart).filter(([, q])=>Number(q) > 0).map(([itemId, qty])=>({itemId, qty:Number(qty)}));
}
async function shareOrderLink(btn, fromQueue = false){
  const sender = state.account;
  const lines = orderLinkLines(fromQueue);
  if(!lines.length || !btn || btn.disabled) return;
  if(appOffline()){ toast(t('olOffline'), 'warn'); return; }
  let link = null;
  await withBusy(btn, async ()=>{
    const r = await api('order-links', {method:'POST', body:{lines}});
    if(r.ok && r.data?.id && OL_ID.test(r.data.id)){ link = r.data; return; }
    await showAlert(esc(t(r.data?.error === 'not_orderable' ? 'olNotOrderable' : r.status === 429 ? 'pmTooMany' : 'olMakeFailed')));
  });
  if(!link || sender !== state.account) return;
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('order', orderCode(link.id));
  const href = url.href, text = t('olShareText')(accountLabel(state.account));
  const n = link.lines.length;
  const recipients = PERSON_IDS.filter(id=>id!==sender && link.recipients?.includes(id));
  const message = ['*Ricotta Orders · '+t('olItems')(n)+'*',text,href].join('\n');
  const whatsapp = (waOpensApp() ? 'whatsapp://send?text=' : 'https://wa.me/?text=') + encodeURIComponent(message);
  showFormModal({
    title:esc(t('olReadyTitle')),
    bodyHtml:`<div class="ol-ready"><span class="ol-ready-ico" aria-hidden="true">${ICON_LINK}</span><div><b>${esc(t('olItems')(n))}</b><small>${esc(t('olWorksUntil')(olUntil(link.expiresAt)))}</small></div></div>
      <div class="ol-url"><input type="text" readonly value="${esc(href)}" aria-label="${esc(t('olShare'))}" dir="ltr"><button type="button" class="btn btn-ghost ol-copy" id="olCopyBtn">${esc(t('olCopy'))}</button></div>
      <a class="btn ol-wa" href="${esc(whatsapp)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <p class="field-hint">${esc(t('olHint'))}</p>
      ${recipients.length ? `<div class="ol-direct"><b>${esc(t('olDirect'))}</b>
        ${recipients.map(id=>`<button type="button" class="btn btn-ghost" data-direct="${id}">${esc(t('olTo')(accountLabel(id)))}</button>`).join('')}
      </div>` : ''}`,
    okLabel:t('olShareBtn'),
    cancelLabel:t('done'),
    onSubmit:async ()=>{
      if(!navigator.share){ return await olCopy(href) ? {keepOpen:true, message:t('olCopied')} : {error:t('saveFailed')}; }
      try{ await navigator.share({title:t('olReadyTitle'), text, url:href}); return {}; }
      catch(err){ return err?.name === 'AbortError' ? {keepOpen:true, message:''} : (await olCopy(href) ? {keepOpen:true, message:t('olCopied')} : {error:t('saveFailed')}); }
    },
  });
  document.querySelectorAll('[data-direct]').forEach(button=>{
    button.onclick = async ()=>{
      if(button.disabled || button.dataset.sent || state.account!==sender) return;
      button.disabled = true;
      try{
        const r = await api('order-requests',{method:'POST',body:{to:button.dataset.direct, lines}});
        if(!r.ok){
          button.disabled = false;
          toast(t(r.data?.error==='cannot_order' ? 'olNoOrder' : 'saveFailed'),'warn');
          return;
        }
        button.dataset.sent = 'true';
        button.textContent = '✓ '+accountLabel(button.dataset.direct);
        void orderRequestsLoad();
      }catch{ button.disabled = false; toast(t('saveFailed'),'warn'); }
    };
  });
  const copy = document.getElementById('olCopyBtn');
  if(copy) copy.onclick = async ()=>{ if(await olCopy(href)){ copy.textContent = t('olCopiedShort'); setTimeout(()=>{ if(copy.isConnected) copy.textContent = t('olCopy'); }, 1600); } else toast(t('saveFailed'),'warn'); };
  document.querySelector('.ol-url input')?.addEventListener('focus', e=>e.target.select());
}
async function olCopy(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch{
    const input = document.querySelector('.ol-url input');
    if(!input) return false;
    input.select();
    try{ return document.execCommand('copy'); }catch{ return false; }
  }
}

async function pasteOrderLink(){
  let id;
  const account = state.account;
  await showFormModal({
    title:esc(t('olOpen')), okLabel:t('olOpen'),
    bodyHtml:`<div class="field"><label for="olPaste">${esc(t('olPaste'))}</label><input type="url" dir="ltr" id="olPaste" autocomplete="off"></div>`,
    onSubmit:()=>{
      if(olState.busy || appOffline() || !state.items?.length) return {error:t('olOffline')};
      try{
        const url = new URL(document.getElementById('olPaste').value.trim());
        const value = orderId(url.searchParams.get('order'));
        if(url.origin === location.origin && OL_ID.test(value)){
          id = value.toLowerCase();
          return {};
        }
      }catch{}
      return {error:t('olInvalid')};
    }
  });
  if(id && state.account===account && !olState.busy){ lset(OL_KEY,id); await orderLinkOpen(); }
}

/* Opens a link that was followed (after sign-in, once the items are in). */
async function orderLinkOpen(){
  const id = lget(OL_KEY);
  if(!id || olState.busy || !state.account || !Array.isArray(state.items) || !state.items.length) return;
  if(!OL_ID.test(id)){ lset(OL_KEY, null); return; }
  if(!canOpen('order')){ lset(OL_KEY, null); showAlert(esc(t('olNoOrder'))); return; }
  if(appOffline()) return;                                  // tried again when back online
  olState.busy = true;
  const account = state.account;
  let r;
  try{ r = await api('order-links/' + encodeURIComponent(id), {quiet:true}); }
  finally{ olState.busy = false; }
  if(state.account !== account || lget(OL_KEY) !== id) return;
  if(r.status === 0) return;                                 // no connection: kept for next time
  lset(OL_KEY, null);
  if(r.status === 410){ await showAlert(esc(t('olExpired')(personName(r.data?.from) || t('orqSomeone'))), {title:t('olExpiredTitle')}); return; }
  if(!r.ok || !r.data || !Array.isArray(r.data.lines)){ await showAlert(esc(t(r.status === 404 ? 'olGone' : 'olFailed'))); return; }
  const link = r.data, from = personName(link.from) || t('orqSomeone');
  const usable = link.lines.filter(orqLineItem);
  if(!usable.length){ await showAlert(esc(t('orqNothing'))); return; }
  const mine = cartCount() > 0;
  const replace = !mine || await showConfirm(esc(t('olReplaceAsk')(from, cartCount())), {title:t('olReplaceTitle')(from), okLabel:t('olReplace')(from), cancelLabel:t('olKeepBoth'), okClass:'btn-primary'});
  if(state.account !== account) return;
  const before = {...state.cart};
  const cart = replace ? {} : {...state.cart};
  for(const l of usable) cart[l.itemId] = Math.min(MAX_QTY, orqRound((cart[l.itemId] || 0) + Number(l.qty)));
  state.cart = cart;
  persistCartDraft();
  olState.banner = {id:link.id, from:link.from, expiresAt:link.expiresAt, note:link.note || '', account};
  lset('olBanner:' + account, olState.banner);
  const skipped = link.lines.length - usable.length;
  if(state.view !== 'order') goView('order'); else { refreshOrderView(); paintOrderRequests(); }
  try{ haptic('success'); }catch{}
  toast(t('olLoaded')(from) + (skipped ? ' ' + t('olSkipped')(skipped) : ''), 'ok', {undo:()=>{
    state.cart = before; persistCartDraft(); olState.banner = null; lset('olBanner:' + account, null);
    if(state.view === 'order'){ refreshOrderView(); paintOrderRequests(); }
  }});
}
/* The banner on the Order screen: whose order this is and until when the link works. */
function renderOrderLinkBanner(){
  if(state.account && olState.banner?.account !== state.account) olState.banner = lget('olBanner:' + state.account) || null;
  const b = olState.banner;
  if(!b || b.account !== state.account) return '';
  // Gone once the link has ended or the basket is empty (sent or cleared).
  if(!(Date.parse(b.expiresAt) > Date.now()) || !cartCount()){ olState.banner = null; lset('olBanner:' + state.account, null); return ''; }
  const name = personName(b.from) || t('orqSomeone');
  return `<div class="ol-banner" role="status">${snAvatar(b.from)}<span class="ol-banner-text"><b dir="auto">${esc(t('olBannerTitle')(name))}</b><small>${esc(t('olBannerSub'))}</small>${b.note ? `<small class="ol-note" dir="auto">${esc(b.note)}</small>` : ''}</span><button type="button" class="orq-x" id="olBannerClose" aria-label="${esc(t('olClose'))}">${ICON_CLOSE_SM}</button></div>`;
}
document.addEventListener('click', e=>{
  if(e.target.closest?.('#olBannerClose')){ olState.banner = null; if(state.account) lset('olBanner:' + state.account, null); document.querySelector('.ol-banner')?.remove(); return; }
  const share = e.target.closest?.('#shareOrderLinkBtn');
  if(share) shareOrderLink(share);
  const queueShare = e.target.closest?.('#shareQueueLinkBtn');
  if(queueShare) shareOrderLink(queueShare, true);
});

/* ---------- Profiles (2026-12-11) ----------
   Each person sets the name others see, a profile photo, and their own password. Photos show wherever
   a person's initial showed (top bar, account sheet, History, notes, order links and requests).
   A photo is kept on the phone by its version and fetched again only when it changes. */
const PERSON_IDS = ['rozha', 'yunis', 'ahmad'];
function peopleApply(people){
  if(!people || typeof people !== 'object') return;
  state.people = Object.fromEntries(PERSON_IDS.filter(a=>people[a]).map(a=>[a, {name:typeof people[a].name === 'string' && people[a].name ? people[a].name : null, photoV:Number(people[a].photoV) || 0}]));
  lset('people', state.people);
  for(const a of PERSON_IDS){ paintAvatars(a); void peoplePhotoSync(a); }
}
const peoplePhotoFetching = new Set();
async function peoplePhotoSync(a){
  const v = state.people?.[a]?.photoV || 0, cached = lget('photo:' + a);
  if(!v){ if(cached){ lset('photo:' + a, null); paintAvatars(a); } return; }
  if(cached?.v === v || peoplePhotoFetching.has(a) || appOffline()) return;
  peoplePhotoFetching.add(a);
  try{
    const r = await api('people/' + a + '/photo', {quiet:true});
    const photo = r.data?.photo;
    if(r.ok && Number(r.data?.v) === v && state.people?.[a]?.photoV === v &&
      (photo === null || (typeof photo === 'string' && photo.startsWith('data:image/jpeg;base64,')))){
      // Cache a missing photo at this revision too, so deletions don't require repeat requests.
      lset('photo:' + a, {v, data:photo});
      paintAvatars(a);
    }
  }finally{
    peoplePhotoFetching.delete(a);
    if(state.account && state.people?.[a]?.photoV !== v) void peoplePhotoSync(a);
  }
}
function personPhoto(a){
  const v = state.people?.[a]?.photoV || 0, c = lget('photo:' + a);
  return v && c?.v === v && typeof c.data === 'string' && c.data.startsWith('data:image/jpeg;base64,') ? c.data : '';
}
/* What goes inside a round avatar: the photo, or the first letter of the name. */
function avatarInner(a){
  const photo = personPhoto(a);
  return photo ? `<img class="pav-img" src="${esc(photo)}" alt="" draggable="false">` : esc((accountLabel(a) || '?').trim().charAt(0).toUpperCase());
}
function paintAvatars(a){
  const name = accountLabel(a), photo = personPhoto(a), html = avatarInner(a);
  document.querySelectorAll(`[data-pav="${a}"]`).forEach(el=>{
    const image = el.querySelector('.pav-img');
    if(photo ? image?.getAttribute('src') !== photo : image || el.textContent !== name.trim().charAt(0).toUpperCase()) el.innerHTML = html;
    el.classList.toggle('has-photo', !!photo);
  });
  document.querySelectorAll(`[data-person-name="${a}"]`).forEach(el=>{ el.textContent = name; });
}

/* The Profile page: opened from the photo and name at the top of the account sheet. */
function openProfile(){
  const me = state.account;
  if(!me) return;
  const std = t('accountName')(me) || me;
  const shown = accountLabel(me);
  const has = !!personPhoto(me);
  const others = PERSON_IDS.filter(a=>a !== me).map(a=>accountLabel(a)).filter(Boolean).join(t('snAnd'));
  const sheet = openKitchenSheet('profile-sheet', `
    <div class="pf-top">
      <button type="button" class="pf-photo" id="pfPhotoBtn" aria-label="${esc(has ? t('pfChangePhoto') : t('pfAddPhoto'))}">
        <span class="pf-av${has ? ' has-photo' : ''}" data-pav="${esc(me)}">${avatarInner(me)}</span>
        <span class="pf-cam" aria-hidden="true">${ICON_CAMERA}</span>
      </button>
      <b class="pf-name" dir="auto">${esc(shown)}</b>
      <small>${esc(t('pfSeenBy')(others))}</small>
      <input type="file" id="pfFile" accept="image/*" hidden>
    </div>
    <div class="sheet-group pf-group">
      <label class="pf-field"><span>${esc(t('pfName'))}</span><input id="pfName" type="text" maxlength="30" autocomplete="off" autocapitalize="words" spellcheck="false" dir="auto" value="${esc(state.people?.[me]?.name || '')}" placeholder="${esc(std)}" enterkeyhint="done"></label>
    </div>
    <p class="pf-hint">${esc(t('pfNameHint')(std))}</p>
    <div class="sheet-group">
      <button type="button" class="sheet-row" id="pfPhotoPick">${ICON_CAMERA}<span>${esc(has ? t('pfChangePhoto') : t('pfAddPhoto'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>
      ${has ? `<button type="button" class="sheet-row danger" id="pfPhotoRemove">${ICON_DELETE}<span>${esc(t('pfRemovePhoto'))}</span></button>` : ''}
    </div>
    <div class="sheet-group">
      <button type="button" class="sheet-row" id="pfPin">${PF_LOCK}<span>${esc(t('pfPassword'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>
    </div>`, t('pfTitle'));
  const el = sheet.el;
  const file = el.querySelector('#pfFile');
  const pick = ()=>file.click();
  el.querySelector('#pfPhotoBtn').onclick = pick;
  el.querySelector('#pfPhotoPick').onclick = pick;
  file.onchange = async ()=>{
    const f = file.files?.[0];
    file.value = '';
    if(!f) return;
    const data = await pfSquare(f, true).catch(()=>null);
    if(data === false || me !== state.account || !el.isConnected) return;
    if(!data){ toast(t('pfPhotoBad'), 'warn'); return; }
    if(await pfSave({photo:data}, data)){ toast(t('pfPhotoSaved')); sheet.close(); openProfile(); }
  };
  el.querySelector('#pfPhotoRemove')?.addEventListener('click', async ()=>{
    if(!(await showConfirm(esc(t('pfRemoveAsk')), {okLabel:t('pfRemovePhoto')}))) return;
    if(await pfSave({photo:null}, null)){ toast(t('pfPhotoRemoved')); sheet.close(); openProfile(); }
  });
  const name = el.querySelector('#pfName');
  let savedName = name.value.trim();
  const saveName = async ()=>{
    const v = name.value.replace(/\s+/g, ' ').trim();
    if(v === savedName) return;
    if(v && !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u.test(v)){ toast(t('pfNameBad'), 'warn'); return; }
    if(await pfSave({name:v || null})){
      savedName = v;
      el.querySelector('.pf-name').textContent = accountLabel(me);
      toast(t('pfNameSaved'));
    }
  };
  name.addEventListener('change', saveName);
  name.addEventListener('keydown', e=>{ if(e.key === 'Enter'){ e.preventDefault(); name.blur(); } });
  el.querySelector('#pfPin').onclick = ()=>{ sheet.close(); openChangePin(); };
}
const PF_LOCK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>`;
/* Saves my name or photo, then shows it everywhere at once. */
async function pfSave(body, photoData){
  const me = state.account;
  if(appOffline()){ toast(t('olOffline').replace(/\..*$/, '.'), 'warn'); return false; }
  const r = await api('me/profile', {method:'PUT', body});
  if(state.account !== me) return false;
  if(!r.ok || !r.data){ await showAlert(esc(t(r.data?.error === 'invalid_name' ? 'pfNameBad' : r.data?.error === 'invalid_photo' ? 'pfPhotoBad' : r.status === 429 ? 'pmTooMany' : 'saveFailed'))); return false; }
  state.people = {...(state.people || {}), [me]:{name:r.data.name || null, photoV:Number(r.data.photoV) || 0}};
  lset('people', state.people);
  if('photo' in body) lset('photo:' + me, {v:state.people[me].photoV, data:photoData ?? null});
  paintAvatars(me);
  document.querySelectorAll('.account-btn').forEach(b=>b.setAttribute('aria-label', t('accountMenu')(accountLabel(me))));
  if('name' in body && !document.querySelector('input:focus, textarea:focus')) render();
  return true;
}
/* Export only the selected square, locally, before upload. */
function pfSquare(file, adjust = false){
  return new Promise((resolve, reject)=>{
    if(!/^image\//.test(file.type || 'image/') || file.size > 25 * 1024 * 1024) return reject(new Error('bad'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = async ()=>{
      try{
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        if(!side) throw new Error('empty');
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
        g.imageSmoothingQuality = 'high';
        const crop = adjust ? await selectPhotoCrop(img, side) : {x:(img.width-side)/2, y:(img.height-side)/2, size:side};
        if(!crop){ resolve(false); return; }
        // Drawn through a scale, so a crop larger than the photo (zoomed out) keeps white edges.
        const k = 256 / crop.size;
        g.drawImage(img, -crop.x * k, -crop.y * k, (img.naturalWidth || img.width) * k, (img.naturalHeight || img.height) * k);
        let out = c.toDataURL('image/jpeg', .84);
        if(out.length > 110000) out = c.toDataURL('image/jpeg', .62);
        if(!out.startsWith('data:image/jpeg;base64,') || out.length > 118000) throw new Error('big');
        resolve(out);
      }catch(e){ reject(e); }
      finally{ URL.revokeObjectURL(url); }
    };
    img.onerror = ()=>{ URL.revokeObjectURL(url); reject(new Error('load')); };
    img.src = url;
  });
}
/* Change password: the current one first, then the new one twice. */
function openChangePin(){
  const field = (id, label, auto)=>`<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="${auto}" class="pf-pin"></div>`;
  showFormModal({
    title:esc(t('pfPassword')),
    bodyHtml:`<p class="modal-msg">${esc(t('pfPinHint'))}</p>${field('pfPinNow', t('pfPinNow'), 'current-password')}${field('pfPinNew', t('pfPinNew'), 'new-password')}${field('pfPinAgain', t('pfPinAgain'), 'new-password')}`,
    okLabel:t('pfPinSave'),
    onSubmit:async ()=>{
      const v = id=>(document.getElementById(id)?.value || '').trim();
      const now = v('pfPinNow'), next = v('pfPinNew'), again = v('pfPinAgain');
      if(!/^\d{6}$/.test(now) || !/^\d{6}$/.test(next)) return {error:t('pfPinSix')};
      if(next !== again) return {error:t('pfPinMismatch')};
      if(next === now) return {error:t('pfPinSame')};
      if(appOffline()) return {error:t('olOffline')};
      const r = await api('me/pin', {method:'PUT', body:{currentPin:now, newPin:next}});
      if(r.ok){ toast(t('pfPinDone')); return {}; }
      const e = r.data?.error;
      return {error:t(e === 'wrong_pin' ? 'pfPinWrong' : e === 'weak_pin' ? 'pfPinWeak' : e === 'duplicate_pin' ? 'pfPinTaken' : e === 'same_pin' ? 'pfPinSame' : e === 'too_many_attempts' || r.status === 429 ? 'pfPinTooMany' : 'saveFailed')};
    },
  });
  document.querySelectorAll('.pf-pin').forEach(i=>i.addEventListener('input', ()=>{ i.value = i.value.replace(/\D/g, '').slice(0, 6); }));
}
document.addEventListener('click', e=>{
  if(!e.target.closest?.('#profileOpen')) return;
  closeSelSheet();
  setTimeout(openProfile, 180);
});

/* Choose any part of a photo (Rozh, 2026-12-15): the whole picture shows around the circle (dimmed
   outside it), drag to move it anywhere, pinch, scroll or use the slider to zoom in, and zoom out until
   the whole photo fits inside the circle. What is inside the circle becomes the profile picture. */
const PF_VIEW = 1.3;   // the stage shows this much more than the circle, so you see what is around it
async function selectPhotoCrop(img, side){
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const zMin = side / Math.max(W, H), zMax = 6;
  let z = 1, x = W / 2, y = H / 2, result = null;
  const sizeOf = ()=> side / z;
  const clampAxis = (v, full, size)=> Math.max(Math.min(size/2, full - size/2), Math.min(Math.max(size/2, full - size/2), v));
  await showFormModal({
    title:esc(t('pfCrop')),
    bodyHtml:`<canvas class="pf-crop" width="600" height="600" tabindex="0" aria-label="${esc(t('pfDrag'))}"></canvas>
      <p class="pf-drag">${esc(t('pfDrag'))}</p><label class="pf-zoom">${esc(t('pfZoom'))}<input type="range" min="${zMin.toFixed(3)}" max="${zMax}" step=".01" value="1"></label>`,
    onOpen(box){
      const canvas = box.querySelector('canvas'), ctx = canvas.getContext('2d');
      const zoom = box.querySelector('input'), S = canvas.width, D = S / PF_VIEW;
      const dark = matchMedia('(prefers-color-scheme: dark)').matches || document.documentElement.classList.contains('dark');
      function draw(){
        const size = sizeOf();
        x = clampAxis(x, W, size); y = clampAxis(y, H, size);
        const k = D / size, ox = S/2 - x*k, oy = S/2 - y*k;
        ctx.clearRect(0, 0, S, S);
        ctx.fillStyle = dark ? '#1c1c1e' : '#f2f2f7'; ctx.fillRect(0, 0, S, S);
        ctx.save(); ctx.beginPath(); ctx.arc(S/2, S/2, D/2, 0, Math.PI*2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, ox, oy, W*k, H*k);
        // Dim everything outside the circle, then a thin white ring.
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.arc(S/2, S/2, D/2, 0, Math.PI*2, true);
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill('evenodd'); ctx.restore();
        ctx.beginPath(); ctx.arc(S/2, S/2, D/2, 0, Math.PI*2); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
      }
      const setZoom = (next, cx, cy)=>{
        // Zoom around the point under the fingers or the pointer, so that spot stays put.
        const before = sizeOf();
        z = Math.max(zMin, Math.min(zMax, next));
        const after = sizeOf();
        if(cx != null){
          const r = canvas.getBoundingClientRect(), scale = S / r.width;
          const dx = ((cx - r.left) * scale - S/2) / (D / before), dy = ((cy - r.top) * scale - S/2) / (D / before);
          x += dx - dx * after / before; y += dy - dy * after / before;
        }
        zoom.value = String(z);
        draw();
      };
      zoom.oninput = ()=> setZoom(Number(zoom.value));
      const pointers = new Map();
      let drag = null, pinch = null;
      canvas.onpointerdown = e=>{
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
        if(pointers.size === 1) drag = {left:e.clientX, top:e.clientY, x, y};
        if(pointers.size === 2){
          const [a, b] = [...pointers.values()];
          pinch = {dist:Math.hypot(a.x-b.x, a.y-b.y), z};
          drag = null;
        }
      };
      canvas.onpointermove = e=>{
        if(!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
        if(pinch && pointers.size === 2){
          const [a, b] = [...pointers.values()];
          setZoom(pinch.z * Math.hypot(a.x-b.x, a.y-b.y) / (pinch.dist || 1), (a.x+b.x)/2, (a.y+b.y)/2);
          return;
        }
        if(!drag) return;
        const r = canvas.getBoundingClientRect(), per = sizeOf() / (r.width / PF_VIEW);
        x = drag.x - (e.clientX - drag.left) * per;
        y = drag.y - (e.clientY - drag.top) * per;
        draw();
      };
      const lift = e=>{
        pointers.delete(e.pointerId);
        if(pointers.size < 2) pinch = null;
        if(pointers.size === 1){ const [p] = [...pointers.values()]; drag = {left:p.x, top:p.y, x, y}; }
        if(!pointers.size) drag = null;
      };
      canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = lift;
      canvas.addEventListener('wheel', e=>{ e.preventDefault(); setZoom(z * Math.exp(-e.deltaY / 400), e.clientX, e.clientY); }, {passive:false});
      canvas.onkeydown = e=>{
        const delta = {ArrowLeft:[1,0], ArrowRight:[-1,0], ArrowUp:[0,1], ArrowDown:[0,-1]}[e.key];
        if(e.key === '+' || e.key === '='){ e.preventDefault(); setZoom(z * 1.1); return; }
        if(e.key === '-'){ e.preventDefault(); setZoom(z / 1.1); return; }
        if(!delta) return;
        e.preventDefault();
        x += delta[0]*sizeOf()/40;
        y += delta[1]*sizeOf()/40;
        draw();
      };
      draw();
    },
    onSubmit(){ const size = sizeOf(); result = {x:x-size/2, y:y-size/2, size}; }
  });
  return result;
}

/* Team (Rozh, 2026-12-15): everyone, Rico included, as tidy rows: a round photo, the name and role, and
   a count of unread messages. Tapping a row opens that person's profile with their recent tasks and a
   Message button; it never opens the big photo. */
const TEAM_IDS = ['rico', ...PERSON_IDS];
const dm = {account:null, unread:{}, open:null, threads:{}, more:{}};
/* Messages are private to the two people in them: what this device holds in memory belongs to the account
   signed in now, and is dropped the moment another account signs in here. */
function dmMine(){
  if(dm.account !== state.account){ dm.account = state.account; dm.unread = {}; dm.open = null; dm.threads = {}; dm.more = {}; }
  return dm.account;
}
async function messagesLoad(){
  if(!state.account) return;
  const me = dmMine();
  const r = await api('messages', {quiet:true});
  if(!r.ok || !r.data?.unread || state.account !== me) return;
  dm.unread = r.data.unread;
  const total = Object.values(dm.unread).reduce((a,b)=>a+b, 0);
  document.querySelectorAll('.account-btn').forEach(b=>b.classList.toggle('has-dm', total > 0));
  document.querySelectorAll('[data-team-unread]').forEach(el=>{ const n = dm.unread[el.dataset.teamUnread] || 0; el.textContent = n ? String(n) : ''; el.hidden = !n; });
  if(dm.open) dmRefresh(dm.open);
}
const teamAvatar = (id, cls)=> id === 'rico'
  ? `<span class="${cls} team-rico" aria-hidden="true">${RICO_MARK}</span>`
  : `<span class="${cls}" data-pav="${id}" aria-hidden="true">${avatarInner(id)}</span>`;
const teamName = id=> id === 'rico' ? t('ricoName') : accountLabel(id);
const teamRole = id=> id === 'rico' ? t('pfRicoRole') : t('adRoleDefault_'+id);
function openTeam(){
  const sheet = openKitchenSheet('account-sheet pf-directory', `
    <h2>${esc(t('pfTeam'))}</h2>
    <input type="search" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="${esc(t('pfSearch'))}" placeholder="${esc(t('pfSearch'))}">
    <div class="sheet-group team-list">${TEAM_IDS.map(id=>`<button class="team-row" data-person="${id}">
      ${teamAvatar(id, 'team-av')}
      <span class="team-text"><b dir="auto">${esc(teamName(id))}${id === state.account ? ` <small>${esc(t('pfYou'))}</small>` : ''}</b><small dir="auto">${esc(teamRole(id))}</small></span>
      <span class="team-unread" data-team-unread="${id}"${dm.unread[id] ? '' : ' hidden'}>${dm.unread[id] || ''}</span>
      <i class="sheet-chevron" aria-hidden="true"></i></button>`).join('')}</div>
    <button class="btn btn-ghost" data-close>${esc(t('done'))}</button>`, t('pfTeam'));
  const search = sheet.el.querySelector('input');
  const rows = sheet.el.querySelectorAll('[data-person]');
  search.oninput = ()=>{
    const term = foldText(search.value.trim());
    for(const row of rows){
      const id = row.dataset.person;
      row.hidden = !foldText([id, teamName(id), teamRole(id), id === 'rico' ? 'ریکۆ ريكو' : t('accountName')(id)].join(' ')).includes(term);
    }
  };
  for(const row of rows) row.onclick = ()=>openTeamMember(row.dataset.person);
  sheet.el.querySelector('[data-close]').onclick = ()=>sheet.close();
  messagesLoad();
}
async function openTeamMember(id){
  const me = state.account, name = teamName(id), isRico = id === 'rico';
  const canMessage = isRico ? canOpen('assistant') : id !== me;
  const sheet = openKitchenSheet('account-sheet pf-directory pf-member', `
    <button class="btn btn-ghost pf-back" data-team>${esc(t('pfTeam'))}</button>
    <div class="pf-top">${isRico ? teamAvatar('rico', 'pf-av') : `<button class="pf-av" data-pav="${id}" aria-label="${esc(t('pfView'))}">${avatarInner(id)}</button>`}
      <b class="pf-name" dir="auto">${esc(name)}</b><small class="pf-role" dir="auto">${esc(teamRole(id))}</small>
      ${canMessage ? `<button class="btn btn-primary pf-message" data-message>${ICON_CHAT}<span>${esc(t('pfMessage'))}</span></button>` : ''}</div>
    <div data-details aria-live="polite">${loadingLines(3)}</div>`, name);
  sheet.el.querySelector('[data-team]').onclick = openTeam;
  sheet.el.querySelector('[data-message]')?.addEventListener('click', ()=>{
    if(isRico){ sheet.close(); setTimeout(()=>{ goView('assistant'); if(typeof ricoNewChat === 'function' && rico.messages?.length) ricoNewChat(); }, 180); return; }
    openMessages(id);
  });
  const result = await api('people/'+id+'/summary', {quiet:true});
  if(!sheet.el.isConnected || state.account !== me) return;
  const out = sheet.el.querySelector('[data-details]');
  if(!result.ok || !Array.isArray(result.data?.tasks)){ out.textContent = t('loadFailed'); return; }
  const data = result.data;
  const taskLine = task=>{ const label = t('pf'+task.kind); return typeof label === 'function' ? label(task.for ? accountLabel(task.for) : '') : label; };
  out.innerHTML = `${isRico ? '' : `<section class="pf-time"><small>${esc(t('pfTotal'))}</small>
      <strong>${esc(data.since ? fmtDuration(data.seconds) : t('pfNoTime'))}</strong>
      ${data.since ? `<small>${esc(t('pfSince'))} ${esc(formatIraqDateTime(new Date(data.since+'T12:00:00Z'),{dateStyle:'medium'}))}</small>` : ''}</section>`}
    <h3>${esc(t('pfRecent'))}</h3>
    <div class="pf-tasks">${data.tasks.map(task=>`<div class="pf-task"><span>${esc(taskLine(task))}</span><small>${esc(timeAgo(task.at))}</small></div>`).join('') || `<p class="pf-empty">${esc(t('pfEmpty'))}</p>`}</div>`;
}

/* A conversation with one person: bubbles, newest at the bottom, a box with a small round send button. */
function dmBubbles(id){
  const list = dm.threads[id] || [];
  if(!list.length) return `<p class="dm-empty">${esc(t('dmEmpty')(accountLabel(id)))}</p>`;
  let lastDay = '';
  const earlier = dm.more[id] ? `<button type="button" class="btn btn-ghost dm-earlier" data-dm-earlier>${esc(t('dmEarlier'))}</button>` : '';
  return earlier + list.map(m=>{
    const day = erbilDate(new Date(m.at)), mine = m.from === state.account;
    const divider = day !== lastDay ? `<div class="dm-day">${esc(formatIraqDateTime(new Date(m.at), {weekday:'short', day:'numeric', month:'short'}))}</div>` : '';
    lastDay = day;
    return `${divider}<div class="dm-msg${mine ? ' mine' : ''}${m.pending ? ' pending' : ''}"><p dir="auto">${esc(m.text)}</p><small>${esc(formatIraqDateTime(new Date(m.at), {hour:'numeric', minute:'2-digit'}))}${mine && m.read ? ' · ' + esc(t('dmSeen')) : ''}</small></div>`;
  }).join('');
}
async function dmRefresh(id){
  const me = dmMine();
  const r = await api('messages/'+id, {quiet:true});
  if(!r.ok || !Array.isArray(r.data?.messages) || dm.open !== id || state.account !== me) return;
  // Earlier messages already opened with "Show earlier" stay; the newest 200 replace the rest.
  const first = r.data.messages[0]?.at, kept = first ? (dm.threads[id] || []).filter(m=>!m.pending && m.at < first) : [];
  dm.threads[id] = kept.concat(r.data.messages);
  if(!kept.length) dm.more[id] = !!r.data.more;
  const box = document.querySelector('.dm-thread');
  if(box){
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = dmBubbles(id);
    if(atEnd) box.scrollTop = box.scrollHeight;
  }
  if(r.data.messages.some(m=>m.from === id && !m.read)){
    await api('messages/'+id+'/read', {method:'PUT', quiet:true});
    dm.unread[id] = 0;
    messagesLoad();
  }
}
async function dmEarlier(id, thread){
  const me = state.account, list = dm.threads[id] || [], first = list.find(m=>!m.pending)?.at;
  if(!first) return;
  const r = await api('messages/'+id+'?before='+encodeURIComponent(first), {quiet:true});
  if(!r.ok || !Array.isArray(r.data?.messages) || state.account !== me || dm.open !== id){ if(!r.ok) toast(t('loadFailed'), 'error'); return; }
  const height = thread.scrollHeight;
  dm.threads[id] = r.data.messages.concat(dm.threads[id] || []);
  dm.more[id] = !!r.data.more;
  thread.innerHTML = dmBubbles(id);
  thread.scrollTop = thread.scrollHeight - height;   // stay where she was reading
}
function openMessages(id){
  dmMine();
  const me = state.account;
  dm.open = id;
  const sheet = openKitchenSheet('account-sheet pf-directory dm-sheet', `
    <div class="dm-head"><button class="btn btn-ghost pf-back" data-profile>${esc(t('pfBack'))}</button>
      ${teamAvatar(id, 'team-av')}<b dir="auto">${esc(accountLabel(id))}</b></div>
    <div class="dm-thread" role="log" aria-live="polite">${dm.threads[id] ? dmBubbles(id) : loadingLines(3)}</div>
    <form class="dm-compose"><textarea rows="1" maxlength="1000" dir="auto" aria-label="${esc(t('dmWrite')(accountLabel(id)))}" placeholder="${esc(t('dmWrite')(accountLabel(id)))}"></textarea>
      <button class="dm-send" type="submit" aria-label="${esc(t('dmSend'))}" disabled><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></form>`, accountLabel(id));
  const thread = sheet.el.querySelector('.dm-thread'), form = sheet.el.querySelector('form'), box = form.querySelector('textarea'), send = form.querySelector('.dm-send');
  const closeObs = new MutationObserver(()=>{ if(!sheet.el.isConnected){ if(dm.open === id) dm.open = null; closeObs.disconnect(); } });
  thread.addEventListener('click', e=>{ const b = e.target.closest('[data-dm-earlier]'); if(b){ b.disabled = true; dmEarlier(id, thread); } });
  closeObs.observe(document.body, {childList:true, subtree:true});
  sheet.el.querySelector('[data-profile]').onclick = ()=>{ dm.open = null; openTeamMember(id); };
  const grow = ()=>{ box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 140) + 'px'; send.disabled = !box.value.trim(); };
  box.oninput = grow;
  box.onkeydown = e=>{ if(e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches){ e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async e=>{
    e.preventDefault();
    const text = box.value.trim();
    if(!text || state.account !== me) return;
    if(appOffline()){ toast(t('olOffline'), 'warn'); return; }
    const temp = {id:'tmp'+Date.now(), from:me, to:id, text, at:new Date().toISOString(), pending:true};
    (dm.threads[id] = dm.threads[id] || []).push(temp);
    box.value = ''; grow();
    thread.innerHTML = dmBubbles(id); thread.scrollTop = thread.scrollHeight;
    const r = await api('messages/'+id, {method:'POST', body:{text}});
    const list = dm.threads[id], i = list.indexOf(temp);
    if(r.ok && r.data?.message){ if(i >= 0) list[i] = r.data.message; }
    else { if(i >= 0) list.splice(i, 1); box.value = text; grow(); toast(t('saveFailed'), 'error'); }
    if(dm.open === id){ thread.innerHTML = dmBubbles(id); thread.scrollTop = thread.scrollHeight; }
  };
  requestAnimationFrame(()=>{ thread.scrollTop = thread.scrollHeight; box.focus({preventScroll:true}); });
  dmRefresh(id);
}

// A photo inside a history row opens above it without activating the row.
document.addEventListener('click', e=>{
  const avatar = e.target.closest?.('[data-pav]');
  const id = avatar?.dataset.pav;
  if(!state.account || !PERSON_IDS.includes(id) || !personPhoto(id)) return;
  // Only the photo on someone's own profile opens big; photos elsewhere do nothing (Rozh, 2026-12-17).
  if(!avatar.matches('button.pf-av')) return;
  // Your own picture in the top bar or a sidebar opens the account menu straight away (Rozh, 2026-12-15).
  const menu = avatar.closest('#accountBtn,[data-rd-me],[data-side-me]');
  if(menu || avatar.closest('[data-person]')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const dialog = createModal(ensureModalRoot(), `<div class="modal-overlay"><div class="modal-box pf-viewer">
    <div class="modal-title" dir="auto">${esc(accountLabel(id))}</div>
    <img src="${esc(personPhoto(id))}" alt="${esc(accountLabel(id))}">
    <div class="modal-actions"><button class="btn btn-ghost" data-done>${esc(t('done'))}</button>
    <button class="btn btn-primary" data-more>${esc(menu ? t('accountMenu')(accountLabel(id)) : t('pfTitle'))}</button></div>
    </div></div>`);
  const done = dialog.box.querySelector('[data-done]');
  done.onclick = dialog.onCancel = ()=>dialog.finish();
  dialog.box.querySelector('[data-more]').onclick = async ()=>{
    dialog.finish();
    await dialog.promise;
    if(!state.account) return;
    if(menu) openAccountSheet();
    else if(id === state.account) openProfile();
    else openTeamMember(id);
  };
  dialog.focus(done);
},true);

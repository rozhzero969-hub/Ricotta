/* ============ Transfers ============
   Moving stock from one storage to another in Ricotta Restaurant, done by Rico from Rozh's Mac (like
   receipts, receipts.js). Three pages in one tab: the list, a transfer being written (laid out like
   Ricotta Restaurant's "Move stock between storages") and one that was sent (Rico's photo to approve,
   then moved). Storages, items and units are named exactly as there; the rules are shared with the API
   and Rico (RicottaTransfers). Stock is Ricotta Restaurant's, as Rico last read it, and Rico checks the
   live stock again on their page right before moving. */
const tf = {data:null, base:null, loading:false, page:'edit', id:null, formId:null, filter:{src:'all'}, gen:0, saveTimer:0, sending:false, fresh:false, failed:false};
/* Signing out keeps nothing of that account on the screen (see rrReset). */
function tfReset(){
  clearTimeout(tf.saveTimer);
  Object.assign(tf, {data:null, base:null, loading:false, loadAgain:false, stale:false, page:'edit', id:null, formId:null, filter:{src:'all'}, saveTimer:0, gen:tf.gen + 1, sending:false, fresh:false,
    failed:false, copyAt:null, netDown:false, asking:false, smartMode:false, session:null});
}
const TF = ()=> globalThis.RicottaTransfers;
const tfFind = id=> tf.data?.transfers.find(r=>r.id === id) || null;
const tfItem = name=> (tf.data?.catalog?.titems || []).find(i=>i.name === name) || null;
const tfQty = q=> rrNum(q, 3);
/* How much of an item is really left to move from a storage, in its base unit: the stock Rico last read,
   less what other transfers from there are already taking (sent and waiting for Rico, being moved, or
   moved after the stock was read, and ones waiting to send on this device), and less this person's
   other drafts from there (see tfDrafted). The form being written is
   left out: its own lines are counted where they are typed. */
const TF_TAKING = ['queued', 'filling', 'review', 'approved', 'moving'];
function tfTakenElsewhere(item, zone, formId, data=tf.data){
  const readAt = (v=>typeof v === 'number' ? v : Date.parse(v || 0) || 0)(data?.catalog?.at);
  let sum = 0;
  for(const x of data?.transfers || []){
    if(x.id === formId || x.from !== zone || tfIsPractice(x)) continue;
    const taking = TF_TAKING.includes(x.status) || (x.status === 'draft' && x.pendingSend) || (x.status === 'moved' && Date.parse(x.movedAt || 0) > readAt);
    if(!taking) continue;
    for(const l of x.lines || []){
      if(l.item !== item.name || !(l.qty > 0)) continue;
      const o = TF().unitOptions(item).find(u=>u.name === l.unit);
      if(o) sum += l.qty * o.factor;
    }
  }
  return sum;
}
/* This person's other drafts from the same storage hold their amounts too (Rozh, 2026-11-14): 10 kg of
   carrots with 5 kg in a draft to Appetizers leaves 5 kg here. Per destination, in base units. */
function tfDrafted(item, zone, formId, data=tf.data){
  const to = new Map();
  for(const x of data?.transfers || []){
    if(x.id === formId || x.from !== zone || x.status !== 'draft' || x.pendingSend || tfIsPractice(x)) continue;
    for(const l of x.lines || []){
      if(l.item !== item.name || !(l.qty > 0)) continue;
      const o = TF().unitOptions(item).find(u=>u.name === l.unit);
      if(o) to.set(x.to || '', (to.get(x.to || '') || 0) + l.qty * o.factor);
    }
  }
  return [...to].map(([zone, base])=>({zone, base}));
}
const tfDraftedSum = (item, zone, formId)=> tfDrafted(item, zone, formId).reduce((a, d)=>a + d.base, 0);
function tfLeft(item, zone, formId){ return Math.max(0, TF().available(item, zone) - tfTakenElsewhere(item, zone, formId) - tfDraftedSum(item, zone, formId)); }
// A missing reading is not a measured zero, even though transfer validation has to allow neither.
function tfSourceStock(item, zone){
  const stock = item?.stock;
  if(!stock || !Object.hasOwn(stock, zone)) return null;
  const value = stock[zone];
  if(typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function tfUnavailableStock(item, zone, left){
  const measured = tfSourceStock(item, zone);
  if(measured === null) return 'tfStockUnknown';
  if(measured <= 0) return 'tfOutOfStock';
  return left <= 1e-9 ? 'tfReserved' : '';
}
/* "5 کیلۆ in a draft to Appetizers" for each draft holding this item; when the line wants more than is
   left because of them, it says to cancel that draft first. */
function tfDraftWords(item, r, unit){
  const list = tfDrafted(item, r.from, r.id);
  if(!list.length) return '';
  const o = TF().unitOptions(item).find(u=>u.name === unit);
  const amt = base=>{ const c = o ? {qty:Math.floor((base / o.factor) * 1000 + 1e-6) / 1000, unit:o.name} : TF().inCounting(item, base, true); return `\u2066${tfQty(c.qty)} ${c.unit}\u2069`; };   // "1 کیلۆ" in this order, in one piece, in any language
  return list.map(d=>t('tfInDraftTo')(amt(d.base), '\u2068' + (d.zone || t('tfNoStorage')) + '\u2069')).join(' · ');
}
function tfDraftNote(item, r, unit, short){
  const words = tfDraftWords(item, r, unit);
  return words ? `<span class="tf-drafted-note">${esc(words)}${short ? ' · ' + esc(t('tfCancelDraftFirst')) : ''}</span>` : '';
}
/* What a line shows as available: what is left, less the same item on the lines above it in this form
   (10 kg carrots, 3 kg on item 1: item 2 shows 7 kg). */
function tfLeftForLine(item, r, i){
  let before = 0;
  r.lines.slice(0, i).forEach(l=>{ if(l.item !== item.name || !(l.qty > 0)) return; const o = TF().unitOptions(item).find(u=>u.name === l.unit); if(o) before += l.qty * o.factor; });
  return Math.max(0, tfLeft(item, r.from, r.id) - before);
}
function tfItemChoices(names, r, i){
  return names.filter(name=>{
    const item = tfItem(name);
    if(!item || r.lines[i]?.item === name) return true;
    const left = tfLeft(item, r.from, r.id);
    return left <= 1e-9 || tfLeftForOtherLines(item, r, i, left) > 1e-9;
  });
}
function tfLeftForOtherLines(item, r, current, left = tfLeft(item, r.from, r.id)){
  const options = TF().unitOptions(item);
  const assigned = r.lines.reduce((sum, l, i)=>sum + (i !== current && l.item === item.name && l.qty > 0
    ? l.qty * (options.find(u=>u.name === l.unit)?.factor || 0) : 0), 0);
  return Math.max(0, left - assigned);
}
/* The catalog as the Send check should see it: From's stock less what other transfers are taking. */
function tfCatalogLeft(r){
  const cat = tf.data.catalog;
  return {...cat, titems:(cat.titems || []).map(i=>i.stock && r.from in i.stock ? {...i, stock:{...i.stock, [r.from]:tfLeft(i, r.from, r.id)}} : i)};
}
/* "Available: 9 سیت in Main Storage", the amount in bold in a small box (red when there isn't enough). */
function tfAvailHtml(item, zone, short, unit, left){
  const have = left ?? TF().available(item, zone), o = TF().unitOptions(item).find(u=>u.name === unit);
  const c = o ? {qty:Math.floor((have / o.factor) * 1000 + 1e-6) / 1000, unit:o.name} : TF().inCounting(item, have, true);
  return `<span class="tf-have${short ? ' short' : ''}">${esc(short ? t('tfOnlyHave') : t('tfAvailLabel'))} <b dir="ltr">${esc(tfQty(c.qty))} <bdi>${esc(c.unit)}</bdi></b> ${esc(t('tfInZone')(zone))}</span>`;
}
/* The day a transfer counts on: today, or yesterday with Record for yesterday on. */
const tfDayLabel = day=> day ? formatIraqDateTime(new Date(day + 'T12:00:00+03:00'), {weekday:'short', day:'numeric', month:'short'}) : '';
const tfToday = ()=> erbilDate(new Date());   // Erbil's day now (a copy kept offline may be from an earlier day)
const tfDayBefore = day=>{ const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const tfYesterday = ()=> tfDayBefore(tfToday());
const tfDraftDay = r=>{
  const written = r.dayPickedOn || erbilDate(new Date(r.createdAt || Date.now()));
  return r.yesterday ? tfDayBefore(written) : written;
};
/* Smart Transfer works in sessions (Rozh, 2026-12-15): the first transfer asks "today or yesterday?"
   and every next transfer keeps that answer, so Record for yesterday is turned on once. A new session
   (the app opened again, another account, or a new day in Erbil) starts on today and asks again. */
const tfSession = ()=>{
  const s = tf.session;
  return s && s.account === state.account && s.on === tfToday() ? s : null;
};
const tfSessionAsked = ()=> !!tfSession();
const tfSmartYesterday = ()=> !!tfSession()?.yesterday;
function tfStartSession(yesterday){ tf.session = {account:state.account, on:tfToday(), yesterday:!!yesterday, zone:tf.session?.zone || null}; tfSessionPush(); }
/* The session is kept on the server too, so every device of this account shows the same one (Rozh,
   2026-12-17: start on the computer, take the page on the phone). Pushed a moment after each change;
   read again when the live signal says Receipts/Transfers changed. */
let tfSessTimer = 0, tfSessSeen = '';
const tfSessJson = s=> s && s.account === state.account ? JSON.stringify({on:s.on, yesterday:!!s.yesterday, zone:s.zone || null}) : 'null';
function tfSessionPush(){
  if(typeof setTimeout !== 'function' || typeof api !== 'function') return;
  clearTimeout(tfSessTimer);
  tfSessTimer = setTimeout(async ()=>{
    const body = tfSessJson(tfSession());
    if(body === tfSessSeen) return;
    tfSessSeen = body;
    await api('transfers/session', {method:'PUT', body:{session:JSON.parse(body)}, quiet:true}).catch(()=>{});
  }, 150);
}
async function tfSessionPull(){
  if(!state.account || !tf.data) return;
  const r = await api('transfers/session', {quiet:true}).catch(()=>null);
  if(!r?.ok || !r.data || !('session' in r.data)) return;
  const s = r.data.session, body = s ? JSON.stringify({on:s.on, yesterday:!!s.yesterday, zone:s.zone || null}) : 'null';
  if(body === tfSessSeen || body === tfSessJson(tfSession())){ tfSessSeen = body; return; }
  tfSessSeen = body;
  const live = s && s.on === tfToday() ? {account:state.account, on:s.on, yesterday:!!s.yesterday, zone:s.zone || null} : null;
  const before = tfSession();
  tf.session = live;
  if(!tf.smartMode || tf.page !== 'edit') return;
  if(!live && before){ tfNewDraft(null, true, null); return; }
  if(live && live.zone && live.zone !== before?.zone){ tfGoZone('Main Storage', live.zone); return; }
  if(tfShown()) render();
}
const tfDateLocked = ()=> tf.asking || tf.sending;
function tfSetYesterday(r, on){
  if(tfDateLocked()) return false;
  // Manual dates apply to one draft. Smart dates last for this session.
  if(tf.smartMode && state.account) tfStartSession(on);
  r.modeDateDefault = !!tf.smartMode && !r.pendingSend;
  r.yesterday = on;
  r.dayPickedOn = on ? tfToday() : null;
  return true;
}
function tfUseMode(r, smart){
  if(tfDateLocked() || !!tf.smartMode === smart) return false;
  tf.smartMode = smart;
  const yesterday = smart && tfSmartYesterday();
  // A mode-provided date can follow the mode; an explicit manual date, saved draft, or retry cannot.
  if(r.modeDateDefault && !r.pendingSend && r.yesterday !== yesterday){
    r.yesterday = yesterday;
    r.dayPickedOn = yesterday ? tfToday() : null;
    return true;
  }
  return false;
}
function tfRefreshBlankYesterday(r){
  // Roll Erbil's date forward only for an untouched, mode-seeded form. In-progress and queued
  // drafts keep the day they were written for and the existing send review handles a rollover.
  if(!tf.smartMode || !r.modeDateDefault || !r.yesterday || r.pendingSend || !tfIsEmpty(r) || tfDateLocked()) return false;
  const today = tfToday();
  if(r.dayPickedOn === today) return false;
  r.dayPickedOn = today;
  return true;
}
const tfPickedYesterdayText = r=> t('tfYesterdayOn')(tfDayLabel(tfDraftDay(r)));
const tfSmartDateText = r=>r.yesterday ? t('tfForDay')(tfDayLabel(tfDraftDay(r))) : [t('tfSessionToday'),tfDayLabel(tfToday())].join(' · ');

const tfShown = ()=> state.view === 'transfers' || (state.view === 'history' && ['transfers', 'days'].includes(state.histMode));
function tfFreshen(){ if(tf.stale && tf.data && !tf.loading){ tf.stale = false; tfLoad(true); } }
async function tfLoad(quiet = false){
  // Asked again while one is on its way: read once more after it (see rrLoad). Only what changed is
  // sent (rrAsk, rrFill in receipts.js).
  if(tf.loading){ tf.loadAgain = true; return; }
  tf.loading = true; tf.stale = false;
  const asked = Date.now(), gen = tf.gen, base = tf.base, r = await api(rrAsk('transfers', base), {quiet});
  if(gen !== tf.gen) return;
  tf.loading = false;
  if(tf.loadAgain){
    tf.loadAgain = false;
    setTimeout(()=>{ if(gen === tf.gen) tfLoad(true); }, 0);
  }
  if(r.stale) return;
  const full = r.ok ? rrFill(base, r.data, 'transfers', ['usual']) : null;
  if(r.ok && !full && base){ tf.base = null; tfLoad(true); return; }   // could not be filled in: ask for everything
  if(full && Array.isArray(full.transfers)){
    tf.base = full.tags ? full : null;
    // A draft being typed keeps what is on the screen until it is saved.
    const editing = tfFind(tf.formId)?.status === 'draft' ? tfFind(tf.formId) : null;
    const mine = tf.data?.transfers || [];
    tf.data = rrClone(full);
    tf.data.transfers = rrNewest(mine, tf.data.transfers);
    playIfDone(mine, tf.data.transfers, 'moved', 'move');
    instantOverlay('transfers', asked);
    if(editing && !tfFind(editing.id)) tf.data.transfers.unshift(editing);
    // Sent or cancelled elsewhere: the server's copy shows (saving over it would only fail).
    else if(editing) tf.data.transfers = tf.data.transfers.map(x=>x.id === editing.id && x.status === 'draft' ? editing : x);
    tf.failed = false; tf.copyAt = null;
    if(!tf.sessPulled){ tf.sessPulled = true; setTimeout(tfSessionPull, 0); }   // a session started on another device
    rrKeepCopy('tf', tf.data);
    rrMergeDrafts('tf', tf.data.transfers).forEach(d=>tfSaveDraft(d));
  }
  else if(!tf.data){
    // No connection: the copy kept on this device (stock as Rico last read it), with this device's drafts.
    const c = rrCopyOf('tf');
    if(c){ tf.data = c.data; tf.copyAt = c.at; rrMergeDrafts('tf', tf.data.transfers); } else tf.failed = true;
  }
  if((state.view === 'transfers' && !document.activeElement?.closest?.('.tf-edit')) || (state.view === 'history' && ['transfers', 'days'].includes(state.histMode) && !document.activeElement?.closest?.('.search-wrap'))) render();
}
addEventListener('online', async ()=>{ if(!tf.data) return; await tfLoad(true); if(state.view === 'transfers' && tf.page === 'edit') rrRepaintKeepFocus(); });
addEventListener('offline', ()=>{ if(state.view === 'transfers' && tf.page === 'edit') rrRepaintKeepFocus(); });
const tfKeep = ()=> tf.data && rrKeepDrafts('tf', tf.data.transfers, tfIsEmpty);
const tfIsPractice = r=> r.status === 'problem' && (r.mode === 'practice' || /^Practice run/.test(r.problem || ''));
const tfStatusText = r=> tfIsPractice(r) ? t('tfPracticeRun') : r.pendingSend && r.status === 'draft' ? t('rrWaitingToSend') : t('tfStatus_' + r.status);
function tfLine(r){
  const n = (r.lines || []).filter(l=>l.item).length;
  return actionMeta([t('rrItemCount')(n), rrWhen(r.sentAt || r.createdAt), rrSourceName(r), r.yesterday ? t('tfForYesterday') : '', r.auto ? t('tfNoSecond') : '',
    r.status === 'problem' ? r.problem || '' : ''], r.by);
}
const tfFiltered = list=> list.filter(r=>tf.filter.src === 'all' || (r.source === 'telegram' ? 'telegram' : 'app') === tf.filter.src);
/* Under each line: what the To storage usually gets of this item, or that it never gets it. */
function tfUsualNote(item, r){
  if(!item || !r.from || !r.to || !TF().usualFor) return '';
  const u = TF().usualFor(tf.data?.catalog, item.name, r.from, r.to);
  if(u.never){
    const cat = tf.data.catalog;
    const zones = TF().zonesOf(cat).filter(z=>z !== r.from && TF().usualFor(cat, item.name, r.from, z).stat).slice(0, 3);
    const note = zones.length ? ' · ' + t('tfUsuallyTo')(zones.join(', ')) : '';
    return ` <span class="tf-never">· ${esc(t('tfNeverTo')(r.to) + note)}</span>`;
  }
  if(!u.stat) return '';
  const c = TF().inCounting(item, u.stat.q);
  return ` <span class="tf-usual">· ${esc(t('tfUsuallyGets')(r.to, tfQty(c.qty) + ' ' + c.unit))}</span>`;
}
const tfRoute = r=> `${r.from || t('tfNoFrom')} → ${r.to || t('tfNoTo')}`;

/* ---------- The tab: a new transfer straight away (like Ricotta Restaurant's Move between storages),
   Rico's switch above it, and what needs you, drafts and today's transfers below it. ---------- */
function renderTransfers(){
  tfFreshen();
  if(tf.page === 'view') return renderTransferView();
  if(!tf.data){ if(!tf.loading && !tf.failed) tfLoad(); return tf.failed ? emptyState(t('loadFailed')) : loadingLines(4); }
  if(!tf.data.catalog?.titems?.length) return `<div class="rr-page">${rrRicoBar(tf.data.helper)}${emptyState(t('tfNoStock'))}${tfBelow()}</div>`;
  if(qdPhone()) return qdTransfersPage();
  const cur = tfFind(tf.formId);
  if(cur && cur.status === 'draft'){ tf.id = cur.id; tf.page = 'edit'; } else tfNewDraft(null, false);
  return renderTransferEdit();
}
const tfRow = r=>`<button type="button" class="rr-row${r.status === 'cancelled' ? ' is-off' : ''}" data-tf-open="${esc(r.id)}">
  <span class="rr-row-main"><b dir="auto">${esc(tfRoute(r))}</b><small class="action-meta">${tfLine(r)}</small></span>${r.status === 'draft' && !r.pendingSend ? '' : stChip(r, tfStatusText(r))}</button>`;
function tfBelow(){
  const list = tf.data.transfers.filter(r=>!tfIsPractice(r)), shown = tfFiltered(list), today = tfToday();
  const isToday = r=> erbilDate(new Date(r.sentAt || r.createdAt)) === today;
  const needs = shown.filter(r=>r.status === 'review' || r.status === 'problem');
  const waiting = list.filter(r=>r.status === 'draft' && r.pendingSend && r.id !== tf.id);
  const drafts = tfBatchDrafts();
  const done = shown.filter(r=>!needs.includes(r) && r.status !== 'draft' && isToday(r));
  const moved = done.filter(r=>r.status === 'moved');
  return `<div class="rr-below">${rrWaitingHtml(waiting, tfRow, 'tf')}${tfFilterBar(list)}
    ${needs.length ? `<div class="section-title">${esc(t('rrNeedsYou'))}</div><div class="rr-list rr-needs">${needs.map(tfRow).join('')}</div>` : ''}
    ${qdFromPhone(tfBatchDrafts(true), tfRow, 'tf')}
    ${drafts.length ? `<div class="section-title rr-today-title tf-drafts-title"><span>${esc(t('rrDrafts'))}</span>${drafts.length > 1 && !rrOffline() ? `<button type="button" class="rr-ctl rr-send-all" data-tf-senddrafts>${esc(t('tfSendAllDrafts')(drafts.length))}</button>` : ''}<i aria-hidden="true"></i></div><div class="rr-list">${drafts.map(tfRow).join('')}</div>` : ''}
    <div class="section-title rr-today-title"><span>${esc(t('rrToday'))}</span>${moved.length ? `<small>${esc(t('tfMovedToday')(moved.length))} · ${esc(t('tfItemsMoved')(moved.reduce((n, r)=>n + r.lines.length, 0)))}</small>` : ''}</div>
    ${done.length ? `<div class="rr-list">${done.map(tfRow).join('')}</div>` : `<p class="rr-none">${esc(t('tfNoneToday'))}</p>`}
    <button type="button" class="rr-to-history" data-to-history="transfers">${esc(t('rrSeeHistory'))}</button>
    ${rrStockNote(tf.data.catalog?.at, tf.data.catalog?.history?.at)}
  </div>`;
}
/* The filter (made in the app or on Telegram), for the tab and History > Transfers. */
function tfFilterBar(list){
  if(!list.length) return '';
  return rrSrcChips('tf', tf.filter.src);
}
function attachTfFilters(){
  document.querySelectorAll('[data-tf-src]').forEach(b=>b.onclick = ()=>{ if(tf.filter.src === b.dataset.tfSrc) return; tf.filter.src = b.dataset.tfSrc; rrRepaintKeep(); });
}
function attachTransfersEvents(){
  if(tf.page === 'view') return attachTransferView();
  document.querySelectorAll('[data-tf-open]').forEach(b=>b.onclick = ()=>tfOpen(b.dataset.tfOpen));
  document.querySelector('[data-tf-senddrafts]')?.addEventListener('click', e=>withBusy(e.currentTarget, ()=>tfSendAllDrafts()));
  qdAttachMac(); if(qdPhone()) return qdAttach();
  attachTfFilters();
  attachRicoBar();
  if(tf.page === 'edit' && tfFind(tf.id)) attachTransferEdit();
}
function tfOpen(id){
  const r = tfFind(id); if(!r) return;
  if(r.status === 'draft'){ tfDropBlankForm(r.id); tf.formId = id; }
  tf.id = id; tf.page = r.status === 'draft' ? 'edit' : 'view';
  render(); scrollBox().scrollTo({top:0});
}
/* Back from a sent transfer: to the form, with whatever was being typed in it. */
function tfBack(){ tf.page = 'edit'; tf.id = null; render(); scrollBox().scrollTo({top:0}); }
function tfDropBlankForm(keep){
  const f = tfFind(tf.formId);
  if(f && f.id !== keep && f.status === 'draft' && !f.version && tfIsEmpty(f)) tf.data.transfers = tf.data.transfers.filter(x=>x.id !== f.id);
}
/* Smart Transfer sessions (Rozh, 2026-12-16): the page stays shut until New session; Rico asks today or
   yesterday (two taps, no typing); then it goes from Main Storage to every zone in the catalog's order,
   Appetizers first and Teahouse last. Send, keep as draft or skip moves on; after the last zone the
   session ends by itself. The zones can't be picked. */
const tfSessionZones = ()=>TF().zonesOf(tf.data.catalog).filter(z=>z !== 'Main Storage');
function tfSessionFinish(done){
  tf.session = null; tfSessionPush();
  toast(t(done ? 'tfSessionDone' : 'tfSessionEnded'), done ? 'ok' : '');
  tfNewDraft(null, true, null);
}
function tfSessionBegin(yesterday){
  tfStartSession(yesterday);
  const first = tfSessionZones()[0];
  if(!first) return;
  tf.session.zone = first; tfSessionPush();
  const r = tfFind(tf.id);
  if(r && r.status === 'draft' && !r.pendingSend && !r.smartText && !r.lines.some(l=>l.item || l.qty)){
    // The empty form on screen becomes the first zone's.
    Object.assign(r, {from:'Main Storage', to:first, yesterday:!!yesterday, dayPickedOn:yesterday ? tfToday() : null,
      modeDateDefault:true, nextDefaults:true});
    render(); scrollBox().scrollTo({top:0}); document.getElementById('tfSmartEntry')?.focus({preventScroll:true});
    return;
  }
  tfGoZone('Main Storage', first);
}
function tfGoZone(from, to){
  if(tfSession() && to){ tf.session.zone = to; tfSessionPush(); }
  const yesterday = tf.smartMode && tfSmartYesterday(), targetDay = yesterday ? tfYesterday() : tfToday();
  const existing = to && tf.smartMode && tf.data.transfers.find(x=>x.by === state.account &&
    x.status === 'draft' && x.source !== 'phone' && !x.pendingSend && x.from === from && x.to === to && x.yesterday === yesterday &&
    tfDraftDay(x) === targetDay && x.lines.some(line=>line.item));
  if(existing){ tfOpen(existing.id); document.getElementById('tfSmartEntry')?.focus(); return; }
  tfNewDraft({from}, true, tf.smartMode ? {to} : null);
}
/* Typing a zone's name opens that zone (Rozh, 2026-12-17). Its draft for the day opens if there is one;
   with several drafts for that zone it asks which one; with none it starts the zone fresh. */
function tfZoneByName(text, r, choices){
  const key = String(text || '').trim().toLocaleLowerCase();
  if(!key || !tf.smartMode || !tfSession()) return false;
  const zone = tfSessionZones().find(z=>z.toLocaleLowerCase() === key);
  if(!zone) return false;
  const yesterday = tfSmartYesterday(), targetDay = yesterday ? tfYesterday() : tfToday();
  const drafts = tf.data.transfers.filter(x=>x.by === state.account && x.status === 'draft' && x.source !== 'phone' && !x.pendingSend &&
    x.to === zone && x.yesterday === yesterday && tfDraftDay(x) === targetDay && x.lines.some(line=>line.item));
  const open = d=>{ tf.session.zone = zone; tfSessionPush(); tfOpen(d.id); document.getElementById('tfSmartEntry')?.focus(); };
  if(drafts.length === 1){ open(drafts[0]); return true; }
  if(!drafts.length){ tfGoZone(r.from || 'Main Storage', zone); return true; }
  if(!choices) return false;
  const time = d=>formatIraqDateTime(new Date(d.updatedAt || d.createdAt), {hour:'numeric', minute:'2-digit'});
  choices.innerHTML = `<div class="tf-zone-pick" role="group" aria-label="${esc(t('tfZoneWhich')(zone))}"><b dir="auto">${esc(t('tfZoneWhich')(zone))}</b>
    <div>${drafts.map((d, k)=>`<button type="button" class="btn" data-tf-zone-draft="${k}"><span>${esc(t('tfZoneDraftLabel')(time(d), d.lines.filter(l=>l.item).length))}</span></button>`).join('')}</div></div>`;
  choices.querySelectorAll('[data-tf-zone-draft]').forEach(b=>b.onclick = ()=>open(drafts[+b.dataset.tfZoneDraft]));
  choices.querySelector('[data-tf-zone-draft]')?.focus();
  return true;
}
function tfNextDraft(r){
  const zones = tfSessionZones();
  const index = zones.indexOf(r.to);
  const to = index >= 0 ? zones[index + 1] : '';
  if(tf.smartMode && tfSession() && !to) return tfSessionFinish(true);
  const yesterday = tf.smartMode && tfSmartYesterday(), targetDay = yesterday ? tfYesterday() : tfToday();
  const existing = to && tf.smartMode && tf.data.transfers.find(x=>x.id !== r.id && x.by === state.account &&
    x.status === 'draft' && x.source !== 'phone' && !x.pendingSend && x.from === r.from && x.to === to && x.yesterday === yesterday &&
    tfDraftDay(x) === targetDay && x.lines.some(line=>line.item));
  if(existing){ tfOpen(existing.id); document.getElementById('tfSmartEntry')?.focus(); return; }
  tfNewDraft(null, true, tf.smartMode ? {to} : null);
}
function tfDraftRecord(from, to, yesterday, lines, dayPickedOn){
  return {id:crypto.randomUUID(), by:state.account, source:'app', status:'draft', from, to, yesterday,
    dayPickedOn, lines, warnings:[], log:[], photos:[], version:0, createdAt:new Date().toISOString()};
}
function tfNewDraft(copyOf, draw = true, next = null){
  if(!tf.data?.catalog?.titems?.length){ if(draw) toast(t('tfNoStock'), 'error'); return; }
  tfDropBlankForm();
  const zones = TF().zonesOf(tf.data.catalog), src = copyOf || {};
  const from = src.from || (zones.includes('Main Storage') ? 'Main Storage' : '');
  const lines = (src.lines || []).map(l=>({...l}));
  if(!lines.length) lines.push({item:'', unit:'', qty:null});
  const yesterday = !!tf.smartMode && tfSmartYesterday();
  const r = tfDraftRecord(from, src.to || next?.to || '', yesterday, lines, yesterday ? tfToday() : null);
  r.modeDateDefault = true;
  r.nextDefaults = !!next;
  
  tf.data.transfers.unshift(r);
  tf.id = tf.formId = r.id; tf.page = 'edit'; tf.fresh = true;
  if(draw){ render(); scrollBox().scrollTo({top:0}); if(next?.to) document.getElementById('tfSmartEntry')?.focus({preventScroll:true}); }
}

/* ---------- Writing a transfer (like Ricotta Restaurant's page) ---------- */
function tfNeedByItem(r){
  const m = new Map();
  for(const l of r.lines){ const it = tfItem(l.item), o = it && TF().unitOptions(it).find(u=>u.name === l.unit); if(o && l.qty > 0) m.set(l.item, (m.get(l.item) || 0) + l.qty * o.factor); }
  return m;
}
/* Exact matches win. Longer prefixes and close typos get a default only
   when the other catalog matches are clearly weaker. */
function tfSmartExactLine(item, base, candidates = TF().unitOptions(item)){
  for(const option of candidates){
    if(option.unclear) continue;
    const qty = Number((base / option.factor).toFixed(3));
    if(qty > 0 && qty <= 999999 && Math.abs(qty * option.factor - base) <= 1e-9){
      return {item, line:{item:item.name, qty, unit:option.name}, factor:option.factor};
    }
  }
  return {error:'tfSmartAllPrecision', item};
}
function tfSmartStockCommand(text){
  const m = text.trim().match(/^(.+?)\s+(all|half|usual|leave|split|هەموو|الكل)(?=\s|$)(?:\s+(.*))?$/iu);
  if(!m || (['all','half','usual','هەموو','الكل'].includes(m[2].toLowerCase()) && m[3])) return null;
  return {name:m[1], mode:m[2].toLowerCase().replace(/^(هەموو|الكل)$/u,'all'), rest:m[3] || ''};
}
function tfSumAmount(amount){
  const pieces = String(amount).split('+').map(p=>rrStrictAmount(p.trim(), 3));
  if(pieces.some(p=>!(p > 0))) return null;
  return Number(pieces.reduce((a, b)=>a + b, 0).toFixed(3));
}
function tfSmartMatch(text, items, linked, selectedUnit, picked, available, route){
  text = text.replaceAll("\u200e", "").replace(/([0-9٠-٩۰-۹])\s*\+\s*(?=[0-9٠-٩۰-۹])/gu, "$1+");
  const search = globalThis.RicottaSearch, norm = search.normalize;
  // An amount can be a sum, as written on the page: "Lettuce 9.26+11" moves 20.26 (Rozh, 2026-12-15).
  const parts = text.trim().match(/^(.+)\s+([0-9٠-٩۰-۹][0-9٠-٩۰-۹.,٫٬]*(?:\s*\+\s*[0-9٠-٩۰-۹][0-9٠-٩۰-۹.,٫٬]*)*)(?:\s*([^0-9٠-٩۰-۹+\s].*))?$/u);
  const command = tfSmartStockCommand(text);
  const increment = text.trim().match(/^(.+?)\s+\+\s*([0-9٠-٩۰-۹][0-9٠-٩۰-۹.,٫٬]*)(?:\s*([^0-9٠-٩۰-۹].*))?$/u);
  const [, inputName = text.trim(), amount, unit = ''] = increment || parts || [];
  const name = command?.name || inputName;
  const qty = !amount ? null : increment ? rrStrictAmount(amount, 3) : tfSumAmount(amount);
  const simplify = value=>norm(value).split(' ').map(word=>word.replace(/^([a-z]{3,})ies$/, '$1y').replace(/^([a-z]{3,}(?:t|s|h|x|z|o))es$/, '$1').replace(/^([a-z]{3,}[^s])s$/, '$1')).join(' ');
  const aliases = item=>[item.name, ...item.name.split(' - ').map(n=>n.trim()), ...(linked.get(item.name) || [])];
  const query = simplify(name), words = query.split(' ');
  let hits = picked ? items.filter(item=>item.name === picked) : items.filter(item=>item.name === name);
  if(!hits.length) hits = items.filter(item=>norm(item.name) === norm(name));
  if(!hits.length) hits = items.filter(item=>aliases(item).some(alias=>norm(alias) === norm(name)));
  if(!hits.length && query.length >= 3) hits = items.filter(item=>aliases(item).some(alias=>words.every(word=>simplify(alias).split(' ').includes(word))));
  const ranked = hits.length || query.length < 2 ? [] : items.map(item=>({item, score:search.score(name, aliases(item))}))
    .filter(({score})=>Number.isFinite(score)).sort((a,b)=>a.score - b.score);
  const choices = (hits.length ? hits.map(item=>({item})) : ranked).slice(0, 5);
  const best = ranked[0];
  // Short prefixes can list candidates. A full-word typo needs a clear lead before Enter has a default.
  if(!hits.length && query.length >= 3 && best?.score < 45 && (!ranked[1] || ranked[1].score - best.score >= 8)){
    hits = [best.item];
  }
  if(!parts && !command && !increment) return {error:'tfSmartFormat', choices, item:hits.length === 1 ? hits[0] : null};
  if(!command && !(qty > 0 && qty <= 999999)) return {error:'tfSmartAmount', choices};
  if(hits.length !== 1) return {error:hits.length ? 'tfSmartAmbiguous' : 'tfSmartMissing', choices};
  const item = hits[0], units = TF().unitOptions(item);
  const usable = units.filter(u=>!u.unclear);
  if(command){
    const left = available(item);
    let base = left;
    if(command.mode === 'half' || command.mode === 'split') base = left / 2;
    if(command.mode === 'usual'){
      base = route && TF().usualFor(tf.data.catalog, item.name, route.from, route.to).stat?.q;
      if(!(base > 0)) return {error:'tfCommandNoUsual', item};
    }
    if(command.mode === 'leave'){
      const keep = command.rest.match(/^([0-9٠-٩۰-۹][0-9٠-٩۰-۹.,٫٬]*)\s*(.+)$/u);
      const amount = rrStrictAmount(keep?.[1], 3);
      const exact = usable.filter(option=>keep && search.unit([option.name], keep[2]));
      const matches = exact.length || !keep ? exact : usable.filter(option=>search.unitPrefix(option.name, keep[2]));
      if(!(amount > 0) || matches.length !== 1) return {error:'tfCommandLeaveFormat', item};
      base -= amount * matches[0].factor;
    }
    if(!(base > 1e-9) || base > left + 1e-9) return {error:'tfSmartUnavailable', item};
    return {...tfSmartExactLine(item, base), choices};
  }
  if(!unit.trim() && !selectedUnit){
    const grams = usable.find(u=>u.factor === 1 && search.unit([u.name], 'gram'));
    const kilos = usable.find(u=>u.factor === 1000 && search.unit([u.name], 'kilo'));
    const option = grams && kilos ? (Number.isInteger(qty) && qty >= 1000 ? grams : kilos) : usable.find(u=>u === units[0]);
    if(option) return {item, line:{item:item.name, qty, unit:option.name}, factor:option.factor, increment:!!increment, choices};
  }
  const exact = units.filter(u=>selectedUnit ? u.name === selectedUnit : norm(u.name) === norm(unit));
  const unitAliases = exact.length || selectedUnit || !unit.trim() ? exact : units.filter(u=>search.unit([u.name], unit));
  const options = unitAliases.length || selectedUnit ? unitAliases : usable.filter(u=>search.unitPrefix(u.name, unit));
  if(options.length !== 1 || options[0].unclear) return {error:'tfSmartUnit', item, units:units.filter(u=>!u.unclear).map(u=>u.name)};
  return {item, line:{item:item.name, qty, unit:options[0].name}, factor:options[0].factor, increment:!!increment, choices};
}
function tfSmartAliases(){
  const linked = new Map();
  for(const row of state.items){
    for(const name of [row.stockItem, ...(Array.isArray(row.stockItems) ? row.stockItems : [])]){
      if(typeof name !== 'string') continue;
      if(!linked.has(name)) linked.set(name, []);
      linked.get(name).push(row.name, ...(row.aliases || []));
    }
  }
  return linked;
}
function tfSmartPanel(r, ready){
  const cat = tf.data.catalog;
  const suggested = ready ? TF().itemsIn(cat, r.from).flatMap(item=>{
    const usual = TF().usualFor(cat, item.name, r.from, r.to).stat;
    if(!usual || TF().available(item, r.to) >= usual.q || r.lines.some(l=>l.item === item.name)) return [];
    const amount = TF().inCounting(item, Math.min(usual.q, tfLeft(item, r.from, r.id)), true);
    return amount.qty > 0 ? [{item, amount}] : [];
  }).slice(0, 4) : [];
  const added = r.lines.map((line,i)=>({line,i})).filter(({line})=>line.item).reverse();
  const ask = false;
  return `<section class="rr-card tf-smart">
    <h2 class="rr-card-title"><span>${esc(t('tfSmart'))}</span></h2><div class="tf-smart-body"><div class="tf-smart-form">
    <div class="tf-smart-pair"><div class="tf-smart-f tf-smart-f-item"><label for="tfSmartEntry">${esc(t('tfSmartEntry'))}</label>
    <input type="text" id="tfSmartEntry" class="rr-input" maxlength="250" value="${esc(r.smartText || '')}" placeholder="${esc(t('tfSmartExample'))}"
      autocomplete="off" enterkeyhint="next" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="tfSmartMatches"
      dir="auto" aria-describedby="tfSmartHelp tfSmartDate tfSmartStatus" ${ready && !ask ? '' : 'disabled'}></div>
    <div class="tf-smart-f tf-smart-f-qty"><label for="tfSmartQty">${esc(t('tfSmartQtyLabel'))}</label>
    <input type="text" id="tfSmartQty" class="rr-input" maxlength="40" inputmode="decimal" placeholder="${esc(t('tfSmartQtyPh'))}"
      autocomplete="off" enterkeyhint="done" dir="auto" ${ready && !ask ? '' : 'disabled'}></div></div>
    <small id="tfSmartHelp">${esc(t('tfSmartHint'))} <button type="button" class="tf-command-guide" data-tf-command-guide>/help</button></small>
    <span class="tf-command-token" id="tfCommandToken" hidden></span>
    <div id="tfSmartStatus" class="tf-smart-status" role="status">${esc(r.smartAdded ? t('tfSmartMatched') + ' · ' + r.smartAdded : '')}</div>
    <div id="tfSmartMatches" role="listbox" aria-label="${esc(t('rrSearchItem'))}"></div>
    <div id="tfSmartChoices"></div>
    ${suggested.length ? `<div class="tf-smart-suggestions"><b>${esc(t('tfSmartSuggestions'))}</b><small>${esc(t('tfSmartSuggestionsHint')(r.to))}</small>
      <div>${suggested.map(({item, amount})=>`<button type="button" class="btn btn-ghost" data-tf-suggestion="${esc(`${item.name} ${amount.qty} ${amount.unit}`)}">
        <bdi>${esc(item.name)} · ${esc(tfQty(amount.qty) + ' ' + amount.unit)}</bdi></button>`).join('')}</div></div>` : ''}</div>
    <aside class="tf-smart-review" aria-label="${esc(t('tfSmartAdded'))}">
      <div><b>${esc(t('tfSmartAdded'))}</b><span class="rr-count">${esc(t('rrItemCount')(added.length))}</span></div>
      ${added.length ? `<ul>${added.map(({line,i})=>{
        const item = tfItem(line.item);
        const routeNote = item && TF().usualFor(cat, item.name, r.from, r.to).never ? tfUsualNote(item,r).replace('<span class="tf-never">· ', '<span class="tf-never">') : '';
        return `<li><button type="button" class="tf-smart-review-line" data-tf-review-line="${i}">
          <bdi>${esc(line.item)}</bdi><bdi>${line.qty > 0 && line.unit ? esc(tfQty(line.qty) + ' ' + line.unit) : ''}</bdi></button>${routeNote}</li>`;
      }).join('')}</ul>` : ''}
    </aside></div></section>`;
}
/* Keep as draft: this one stays in Drafts (on the server, or on this device with no connection) and the form is free. */
function tfKeepAsDraft(r){
  if(tfIsEmpty(r) || tfUnfinishedSmart(r)) return;
  r.modeDateDefault = false; r.dirty = true; tfKeep(); tfSaveDraft(r); toast(t('rrDraftKept')); tfNextDraft(r);
}
function tfUnfinishedSmart(r){
  if(!r.smartText?.trim()) return false;
  toast(t('tfSmartUnfinished'), 'warn');
  return true;
}
const TF_COMMANDS = ['help','repeat','undo','clear','draft','ok','skip','related','find','supplier','yesterday'];
const TF_COMMAND_EXAMPLES = ['Orange half','Orange usual','Orange leave 5 kg','Orange split Appetizers & Minibar','Orange + 2 kg'];
function tfSmartCommandInput(value){
  const text = value.trim();
  if(/^repeat last transfer$/i.test(text)) return {name:'repeat', query:''};
  const match = text.match(/^\/?([a-z]+)(?:\s+(.*))?$/i);
  // Commands work with or without the slash (Rozh, 2026-12-15): "skip" is the same as "/skip".
  if(!match || (!text.startsWith('/') && (!TF_COMMANDS.includes(match[1].toLowerCase()) || (match[2] && !/^(?:related|find|supplier)$/i.test(match[1]))))) return null;
  return {name:match[1].toLowerCase(), query:match[2] || ''};
}
function tfSmartSplitZones(command, r){
  if(command?.mode !== 'split') return null;
  const norm = globalThis.RicottaSearch.normalize;
  const zones = TF().zonesOf(tf.data.catalog).filter(zone=>zone !== r.from);
  const pieces = command.rest.split('&');
  const first = zones.find(zone=>norm(zone) === norm(pieces[0]));
  const second = pieces.length === 2 && zones.find(zone=>norm(zone) === norm(pieces[1]));
  if(first && second && first !== second && [first,second].includes(r.to)){
    return {other:first === r.to ? second : first};
  }
  const prefix = norm(pieces.at(-1));
  const suggestions = zones.filter(zone=>norm(zone).includes(prefix) && (pieces.length === 1 || (first && zone !== first && (first === r.to || zone === r.to))));
  return {suggestions:pieces.length < 3 ? suggestions : [], first:pieces.length === 2 ? first : ''};
}
/* The command lists (/find, /related, /supplier): a small popover under the Smart Transfer box, not a
   sheet over the page. A plain search at its top ranks matches in any language as you type; arrows and
   Enter pick, Esc or a click outside closes. /supplier lists suppliers first, then that supplier's items
   in the same popover (Back returns to the suppliers). */
function tfCommandPop(anchor){
  document.querySelector('.tf-pop')?.dispatchEvent(new Event('tf-close'));
  const pop = document.createElement('div');
  pop.className = 'tf-pop';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<div class="tf-pop-head"><button type="button" class="tf-pop-back" hidden aria-label="${esc(t('tfPopBack'))}">${ICON_BACK}</button><b class="tf-pop-title"></b></div>
    <label class="tf-pop-search">${ICON_SEARCH}<input type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="tfPopList"></label>
    <p class="tf-pop-note" hidden></p>
    <div class="tf-pop-list" id="tfPopList" role="listbox"></div>`;
  document.body.appendChild(pop);
  const input = pop.querySelector('input'), list = pop.querySelector('.tf-pop-list'), back = pop.querySelector('.tf-pop-back');
  let view = null, rows = [], at = 0, closed = false;
  const place = ()=>{
    if(closed) return;
    const r = anchor.getBoundingClientRect(), vh = window.visualViewport?.height || innerHeight;
    const w = Math.min(Math.max(r.width, 320), 460, innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    const roomBelow = vh - r.bottom - 12, roomAbove = r.top - 12, below = roomBelow >= 260 || roomBelow >= roomAbove;
    pop.style.width = w + 'px'; pop.style.left = left + 'px';
    pop.style.maxHeight = Math.max(200, Math.min(420, below ? roomBelow : roomAbove)) + 'px';
    pop.classList.toggle('up', !below);
    if(below){ pop.style.top = (r.bottom + 6) + 'px'; pop.style.bottom = ''; }
    else { pop.style.bottom = (innerHeight - r.top + 6) + 'px'; pop.style.top = ''; }
  };
  const mark = (scroll = true)=>{
    list.querySelectorAll('[role=option]').forEach((b, i)=>{
      const on = i === at;
      b.classList.toggle('kb', on); b.setAttribute('aria-selected', String(on));
      if(on){ input.setAttribute('aria-activedescendant', b.id); if(scroll) b.scrollIntoView({block:'nearest'}); }
    });
  };
  const paint = ()=>{
    if(!view) return;
    rows = view.rows(input.value);
    at = 0;
    list.innerHTML = view.loading ? loadingLines(3) : rows.map((row, i)=>`<button type="button" class="tf-pop-row" role="option" id="tfPopRow${i}" data-i="${i}"><bdi class="tf-pop-name">${esc(row.label)}</bdi>${row.sub ? `<small dir="auto">${esc(row.sub)}</small>` : ''}${row.more ? `<i class="sheet-chevron" aria-hidden="true"></i>` : ''}</button>`).join('')
      || `<p class="tf-pop-empty">${esc(view.empty)}</p>`;
    mark(false);
    list.scrollTop = 0;
  };
  const close = (focus = true)=>{
    if(closed) return;
    closed = true;
    removeEventListener('pointerdown', outside, true); removeEventListener('resize', place); window.visualViewport?.removeEventListener('resize', place);
    pop.classList.add('out');
    setTimeout(()=>pop.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 120);
    if(focus) anchor.focus({preventScroll:true});
  };
  const outside = e=>{ if(!pop.contains(e.target) && e.target !== anchor) close(false); };
  const show = next=>{
    view = next;
    pop.querySelector('.tf-pop-title').textContent = view.title;
    input.placeholder = view.placeholder; input.setAttribute('aria-label', view.placeholder);
    input.value = view.query || '';
    back.hidden = !view.back;
    const note = pop.querySelector('.tf-pop-note'); note.hidden = !view.note; note.textContent = view.note || '';
    paint();
    input.focus({preventScroll:true});
  };
  const choose = i=>{ const row = rows[i]; if(row) view.pick(row); };
  input.oninput = paint;
  input.onkeydown = e=>{
    if(e.isComposing) return;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    else if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(rows.length){ at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); } }
    else if(e.key === 'Enter'){ e.preventDefault(); choose(at); }
    else if(e.key === 'Backspace' && !input.value && view?.back){ e.preventDefault(); view.back(); }
  };
  list.onclick = e=>{ const b = e.target.closest('[data-i]'); if(b) choose(+b.dataset.i); };
  list.onpointermove = e=>{ const b = e.target.closest('[data-i]'); if(b && e.pointerType === 'mouse' && +b.dataset.i !== at){ at = +b.dataset.i; mark(false); } };
  back.onclick = ()=>view?.back?.();
  pop.addEventListener('tf-close', ()=>close(false));
  addEventListener('pointerdown', outside, true); addEventListener('resize', place); window.visualViewport?.addEventListener('resize', place);
  place();
  return {show, close, repaint:paint, get open(){ return !closed; }};
}
/* An item list for the popover: matches ranked by name and the names Orders links to it, each with what is
   left to move in its counting unit. */
function tfItemView(r, items, {title, query, empty, pick, back}){
  const aliases = tfSmartAliases(), S = globalThis.RicottaSearch;
  return {title, query, back, empty, placeholder:t('rrSearchItem'), pick:row=>pick(row.item.name),
    rows:q=>(q.trim() ? S.rank(items, q, item=>[item.name, ...(aliases.get(item.name) || [])]) : items).slice(0, 80).map(item=>{
      const available = TF().inCounting(item, tfLeftForOtherLines(item, r, -1), true);
      return {item, label:item.name, sub:tfQty(available.qty) + ' ' + available.unit};
    })};
}
function tfSmartFind(r, related, pick, trigger, query){
  const catalog = tf.data.catalog, norm = globalThis.RicottaSearch.normalize;
  const to = related && query ? TF().zonesOf(catalog).find(zone=>norm(zone) === norm(query)) : r.to;
  if(!to && related){ toast(t('tfPickTo'),'warn'); return; }
  const items = (catalog.titems || []).filter(item=>!related || TF().usualFor(catalog, item.name, r.from, to).stat);
  const pop = tfCommandPop(trigger);
  pop.show(tfItemView(r, items, {title:t(related ? 'tfCommand_related' : 'tfCommand_find'), query:related ? '' : query || '', empty:t('rrNoMatch'),
    pick:name=>{ pop.close(false); pick(name); }}));
}
function tfSmartSupplier(r, pick, trigger, query){
  const search = globalThis.RicottaSearch, pop = tfCommandPop(trigger);
  let suppliers = null, note = '';
  const supplierView = (q = '')=>({title:t('tfCommand_supplier'), placeholder:t('rrSearchSupplier'), query:q, empty:t('rrNoMatch'), note, loading:!suppliers,
    rows:q=>(suppliers || []).length ? (q.trim() ? search.rank(suppliers, q, row=>row.name) : suppliers).map(row=>({row, label:row.name, sub:t('tfSupplierCount')(row.count), more:true})) : [],
    pick:({row})=>{
      if(tfFind(tf.id) !== r) return pop.close(false);
      const items = (tf.data.catalog.titems || []).filter(item=>row.items.has(item.name) && tfLeftForOtherLines(item, r, -1) > 1e-9);
      pop.show(tfItemView(r, items, {title:row.name, empty:t('tfSupplierNoStock'), back:()=>pop.show(supplierView()),
        pick:name=>{ pop.close(false); pick(name); }}));
    }});
  pop.show(supplierView(query || ''));
  void api('transfers/suppliers', {quiet:true}).then(res=>{
    if(!pop.open || res.stale || tfFind(tf.id) !== r) return;
    const known = new Map();
    const add = (name, names)=>{
      const key = search.normalize(name);
      if(!key) return;
      if(!known.has(key)) known.set(key, {name, items:new Set()});
      for(const item of names) if(typeof item === 'string') known.get(key).items.add(item);
    };
    for(const row of Array.isArray(res.data?.suppliers) ? res.data.suppliers : []) if(typeof row?.name === 'string') add(row.name, Array.isArray(row.items) ? row.items : []);
    for(const row of state.suppliers) add(row.name, []);
    const bySupplier = new Map(state.suppliers.map(row=>[row.id,row.name]));
    const stockNames = new Set((tf.data?.catalog?.titems || []).map(item=>item.name));
    for(const item of state.items){
      const supplier = bySupplier.get(item.supplierId);
      if(!supplier) continue;
      const links = [item.stockItem, ...(item.stockItems || [])].filter(Boolean);
      add(supplier, links.length ? links : stockNames.has(item.name) ? [item.name] : []);
    }
    if(!res.ok && !known.size){ suppliers = []; pop.show({...supplierView(), loading:false, empty:t('loadFailed')}); return; }
    note = res.ok ? '' : t('tfSupplierLimited');
    // Only what can move from here counts: suppliers with nothing left in this storage go to the end.
    const titems = tf.data.catalog.titems || [];
    suppliers = [...known.values()].map(row=>({...row, count:titems.filter(item=>row.items.has(item.name) && tfLeftForOtherLines(item, r, -1) > 1e-9).length}))
      .sort((a, b)=>(b.count > 0) - (a.count > 0) || a.name.localeCompare(b.name));
    const typed = document.querySelector('.tf-pop input')?.value || query || '';
    pop.show(supplierView(typed));
  });
}
const ICON_PAGE_PHOTO = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/></svg>`;
function tfBindSmart(r, changed, go){
  const entry = document.getElementById('tfSmartEntry'), qtyEl = document.getElementById('tfSmartQty'), matches = document.getElementById('tfSmartMatches');
  const status = document.getElementById('tfSmartStatus'), choices = document.getElementById('tfSmartChoices');
  const linked = tfSmartAliases(), items = tf.data.catalog.titems;
  const current = ()=>r.lines.findIndex(l=>!l.item && !l.qty);
  const stock = new Map();
  const available = item=>{
    if(!stock.has(item.name)) stock.set(item.name, tfLeftForOtherLines(item, r, current()));
    return stock.get(item.name);
  };
  let options = [], active = -1;
  const setActive = index=>{
    active = options[index] && !options[index].disabled ? index : -1;
    matches.querySelectorAll('[role=option]').forEach((el,i)=>el.setAttribute('aria-selected', String(i === active)));
    if(active < 0) entry.removeAttribute('aria-activedescendant');
    else entry.setAttribute('aria-activedescendant', 'tfSmartMatch' + active);
  };
  const refill = value=>{ entry.value = value; entry.oninput(); entry.focus({preventScroll:true}); };
  const finish = message=>{
    r.smartText = ''; r.smartAdded = message;
    changed(true); go('tfSmartEntry');
  };
  const remember = lines=>{ r.smartUndo = {before:lines, after:JSON.stringify(r.lines)}; };
  const openHelp = ()=>openKitchenSheet('tf-command-help', `<div class="sel-title">${esc(t('tfCommand_help'))}</div>
    <dl>${TF_COMMANDS.map(command=>`<dt>/${command}</dt><dd>${esc(t('tfCommand_' + command))}</dd>`).join('')}
    ${TF_COMMAND_EXAMPLES.map((example,i)=>`<dt>${esc(example)}</dt><dd>${esc(t('tfCommand_example_' + i))}</dd>`).join('')}</dl>`,
    t('tfCommand_help'), {returnFocus:entry});
  const runCommand = (name, query)=>{
    if(name === 'yesterday'){
      if(query || !tfSetYesterday(r, true)) return;
      r.smartText = ''; r.smartAdded = '';
      changed(true); go('tfSmartEntry');
      return;
    }
    if(name === 'skip'){
      // Nothing to move to this zone today: go straight to the next zone, sending nothing.
      if(r.lines.some(line=>line.item || line.qty)){ status.className = 'tf-smart-status bad'; status.textContent = t('tfSkipHasItems'); return; }
      const zones = TF().zonesOf(tf.data.catalog).filter(z=>z !== 'Main Storage');
      const index = zones.indexOf(r.to);
      if(index < 0){ status.className = 'tf-smart-status bad'; status.textContent = t('tfSkipNoZone'); return; }
      const skipped = r.to;
      r.smartText = '';
      if(index < zones.length - 1) toast(t('tfSkipped')(skipped, zones[index + 1]));
      tfNextDraft(r);
      return;
    }
    const previousText = r.smartText;
    r.smartText = '';
    const clear = ()=>refill('');
    if(name === 'help'){
      clear();
      openHelp();
    } else if(name === 'find' || name === 'related'){
      clear();
      tfSmartFind(r, name === 'related', item=>refill(item + ' '), entry, query);
    } else if(name === 'supplier'){
      clear();
      tfSmartSupplier(r, item=>refill(item + ' '), entry, query);
    } else if(name === 'ok' || name === 'draft'){
      clear();
      if(name === 'ok') document.getElementById('tfSend')?.click(); else tfKeepAsDraft(r);
    } else if(name === 'undo'){
      if(!r.smartUndo || r.smartUndo.after !== JSON.stringify(r.lines)){ clear(); status.textContent = t('tfCommandNothingUndo'); return; }
      r.lines = r.smartUndo.before; delete r.smartUndo;
      finish(t('tfCommandUndone'));
    } else if(name === 'clear'){
      // Every item on this transfer is taken off at once (Rozh, 2026-12-17); /undo puts them back.
      if(!r.lines.some(line=>line.item)){ clear(); status.textContent = t('tfCommandNothingClear'); return; }
      const before = r.lines;
      r.lines = [{item:'', unit:'', qty:null}];
      remember(before); finish(t('tfCommandCleared'));
    } else if(name === 'repeat'){
      const last = tf.data.transfers.filter(x=>x.status === 'moved' && x.from === r.from && x.to === r.to)
        .sort((a,b)=>String(b.movedAt || b.sentAt || b.createdAt).localeCompare(String(a.movedAt || a.sentAt || a.createdAt)))[0];
      if(r.lines.some(line=>line.item) || !last?.lines?.length){ clear(); status.textContent = t('tfCommandRepeatEmpty'); return; }
      const lines = last.lines.map(({item,qty,unit})=>({item,qty,unit}));
      const check = TF().check({...r,lines},tfCatalogLeft(r),tf.data.usual);
      const details = `<ul class="cf-list">${lines.map(l=>`<li><bdi>${esc(l.item)}</bdi> · <bdi>${esc(tfQty(l.qty) + ' ' + l.unit)}</bdi></li>`).join('')}</ul>`;
      r.smartText = previousText;
      const open = async()=>{
        if(check.errors.length){
          await showAlert(`<ul class="rr-errs">${check.errors.map(error=>`<li>${esc(tfErrText(error, lines))}</li>`).join('')}</ul>`, {title:t('rrFixFirst')});
          return;
        }
        if(!await showConfirm(details,{title:t('tfCommand_repeat'),okLabel:t('rrAddItem'),okClass:'btn-primary'})) return;
        if(tfFind(tf.id) !== r || r.lines.some(line=>line.item) || r.smartText !== previousText) return;
        if(TF().check({...r,lines},tfCatalogLeft(r),tf.data.usual).errors.length){ toast(t('tfBatchChanged'),'warn'); return; }
        const before = r.lines;
        r.lines = lines;
        remember(before); finish(t('tfCommand_repeat'));
      };
      void open();
    }
  };
  const preview = ()=>{
    const text = entry.value.replaceAll("\u200e", "").trim();
    const command = tfSmartCommandInput(text);
    const stockCommand = tfSmartStockCommand(text);
    const split = tfSmartSplitZones(stockCommand, r);
    const token = document.getElementById('tfCommandToken');
    const word = stockCommand?.mode || (command && TF_COMMANDS.includes(command.name) ? '/' + command.name : /\s\+\s*\d/.test(text) ? '+' : '');
    token.textContent = word;
    token.hidden = !word;
    const repeatPhrase = /^repeat\s+l/i.test(text) && ['repeat last transfer','repeat last order'].some(phrase=>phrase.startsWith(text.toLowerCase()));
    const completions = repeatPhrase
      ? [{label:'repeat last transfer', hint:t('tfCommand_repeat'), complete:'repeat last transfer', action:()=>runCommand('repeat')}]
      : split && !split.other
      ? split.suggestions.map(zone=>({label:zone, hint:t('tfCommandSplitZone'), action:()=>{
        const input = tfSmartStockCommand(text);
        const rest = split.first ? split.first + ' & ' + zone : zone + ' & ';
        refill(input.name + ' split ' + rest);
      }}))
      : command || text === '/' ? TF_COMMANDS.filter(name=>name.startsWith(command?.name || '') && (name !== 'yesterday' || !command?.query)).map(name=>({
        label:'/' + name, hint:t('tfCommand_' + name),
        complete:'/' + name + (command?.query ? ' ' + command.query : ''), action:()=>runCommand(name, command?.query),
      })) : null;
    if(completions){
      options = completions;
      matches.innerHTML = options.map(({label,hint},i)=>`<div id="tfSmartMatch${i}" role="option" data-tf-match="${i}" class="tf-command-choice"><bdi>${esc(label)}</bdi><small>${esc(hint)}</small></div>`).join('');
      setActive(options.length ? 0 : -1);
      entry.setAttribute('aria-expanded', String(!!options.length));
      if(split && !options.length) status.textContent = t('tfCommandSplitZones');
      return;
    }
    const result = tfSmartMatch(entry.value, items, linked, null, null, available, r);
    options = entry.value.trim() && !entry.disabled
      ? (result.choices || (result.item ? [{item:result.item}] : [])) : [];
    const suffix = !options.length && text.match(/^(.+)\s+([a-z]{2,})$/i);
    if(suffix && !stockCommand){
      const names = ['all','half','usual','leave','split'].filter(name=>name.startsWith(suffix[2].toLowerCase()));
      const prefix = names.length && tfSmartMatch(suffix[1], items, linked, null, null, available, r);
      if(prefix?.item || prefix?.choices?.length){
        options = names.map(name=>({
          label:name,
          complete:suffix[1] + ' ' + name + (['leave','split'].includes(name) ? ' ' : ''),
          action:()=>refill(suffix[1] + ' ' + name + (['leave','split'].includes(name) ? ' ' : '')),
        }));
        matches.innerHTML = options.map(({label},i)=>`<div id="tfSmartMatch${i}" role="option" data-tf-match="${i}" class="tf-command-choice">${esc(label)}</div>`).join('');
        setActive(0);
        entry.setAttribute('aria-expanded','true');
        return;
      }
    }
    // Out of stock always goes last, keeping the rest in their order (Rozh, 2026-12-15).
    options = options.map((option, at)=>({option, at, out:option.item ? tfUnavailableStock(option.item, r.from, available(option.item)) ? 1 : 0 : 0}))
      .sort((a, b)=>a.out - b.out || a.at - b.at).map(x=>x.option);
    matches.innerHTML = options.map((option,i)=>{
      const {item} = option, left = available(item), counting = TF().inCounting(item, left, true);
      const stockReason = tfUnavailableStock(item, r.from, left);
      option.disabled = stockReason;
      const quantity = `${tfQty(counting.qty)} ${counting.unit}`;
      const interpreted = !stockReason && result.line && result.item === item ? `${tfQty(result.line.qty)} ${result.line.unit}` : '';
      const unavailable = stockReason || (interpreted && result.line.qty * result.factor > left + 1e-9);
      return `<div id="tfSmartMatch${i}" role="option" aria-selected="false" aria-disabled="${!!stockReason}" data-tf-match="${i}"${tfSmartStockCommand(text) || result.increment ? ' class="tf-command-choice"' : ''}><bdi class="tf-match-name">${esc(item.name)}</bdi><span class="tf-match-amounts"><small class="tf-smart-stock${unavailable ? ' short' : ''}">${stockReason ? esc(t(stockReason)) : `${esc(t('tfAvailLabel'))} <bdi dir="ltr">${esc(quantity)}</bdi>`}</small>${interpreted ? `<small class="tf-match-amount">${esc(t('tfSmartAddAmount'))} <bdi dir="ltr">${esc(interpreted)}</bdi></small>` : ''}</span></div>`;
    }).join('');
    setActive(result.item ? options.findIndex(option=>option.item === result.item) : -1);
    entry.setAttribute('aria-expanded', String(!!options.length));
  };
  const showBlocked = option=>{
    status.className = 'tf-smart-status bad';
    status.textContent = t(option.disabled);
    const note = option.disabled === 'tfReserved' && option.item ? tfDraftWords(option.item, r) : '';
    if(note) status.textContent += ' · ' + note;
  };
  const add = (selectedUnit, picked)=>{
    if(!entry.isConnected || tfFind(tf.id) !== r || entry.disabled || !entry.value.trim()) return;
    if(!picked && !selectedUnit && tfZoneByName(entry.value, r, choices)){ entry.value = ''; return; }
    stock.clear();
    const result = tfSmartMatch(entry.value, items, linked, selectedUnit, picked, available, r);
    const blockedItem = result.item || (picked && items.find(item=>item.name === picked));
    const disabled = blockedItem && tfUnavailableStock(blockedItem, r.from, available(blockedItem));
    if(disabled){ showBlocked({item:blockedItem, disabled}); return; }
    if(picked && result.error === 'tfSmartFormat'){
      // The item and its amount have their own boxes (Rozh, 2026-12-17): the name stays in Item and the
      // cursor moves to Amount.
      entry.value = picked;
      entry.oninput();
      matches.replaceChildren(); options = []; setActive(-1); entry.setAttribute('aria-expanded','false');
      qtyEl?.focus({preventScroll:true});
      return;
    }
    const {item, line, factor} = result;
    const index = current();
    const split = tfSmartSplitZones(tfSmartStockCommand(entry.value), r);
    const same = result.increment ? r.lines.map((l,i)=>l.item === item?.name && l.qty > 0 ? i : -1).filter(i=>i >= 0) : [];
    let error = result.error;
    if(!error && split && !split.other) error = 'tfCommandSplitZones';
    if(!error && result.increment && same.length !== 1) error = 'tfCommandOneLine';
    if(!error && line.qty * factor * (split ? 2 : 1) > tfLeftForOtherLines(item, r, index) + 1e-9) error = 'tfSmartUnavailable';
    if(!error && !result.increment && r.lines.filter(l=>l.item).length >= TF().MAX_LINES) error = 'rrErrNoLines';
    let incrementLine;
    if(!error && result.increment){
      const old = r.lines[same[0]];
      const unit = TF().unitOptions(item).find(option=>option.name === old.unit);
      const combined = unit && tfSmartExactLine(item, old.qty * unit.factor + line.qty * factor, [unit]);
      if(!combined?.line) error = 'tfSmartAllPrecision';
      else incrementLine = combined.line;
    }
    if(error){
      matches.replaceChildren(); options = []; setActive(-1); entry.setAttribute('aria-expanded','false');
      status.className = 'tf-smart-status bad';
      status.textContent = t(error === 'tfSmartUnit' && result.units.length ? 'tfSmartPickUnit' : error);
      entry.setAttribute('aria-invalid','true');
      const note = item && error === 'tfSmartUnavailable' ? tfDraftWords(item, r, line?.unit) : '';
      if(note) status.textContent += ' · ' + note;
      choices.replaceChildren();
      if(result.units?.length){
        // Enhance it exactly like the Unit field on a manual transfer line.
        choices.innerHTML = `<div class="rr-field rr-f-unit"><label for="tfSmartUnitPick">${esc(t('rrUnit'))}</label>
          <select id="tfSmartUnitPick" data-inline><option value="" selected hidden>${esc(t('tfSmartPickUnit'))}</option>
          ${result.units.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></div>`;
        const select = choices.querySelector('select'), text = entry.value;
        select.onchange = ()=>{ if(entry.value === text && select.value) add(select.value, item.name); };
        enhanceSelects(choices);
        select._selBtn.scrollIntoView({block:'nearest',behavior:'instant'});
        select._selBtn.focus({preventScroll:true});
        // An error adds this selector below the composer, which may scroll into view.
        // Keep the options tethered to it instead of closing on that initial scroll.
        openSelPop(select, {followAnchor:true});
        return;
      }
      const manual = document.createElement('button');
      manual.type = 'button'; manual.className = 'btn btn-ghost'; manual.textContent = t('tfManual');
      manual.onclick = ()=>{
        if(tfDateLocked()) return;
        r.smartText = '';
        if(tfUseMode(r, false)) changed(true); else { tfKeep(); render(); }
        go('tfItem' + (index < 0 ? 0 : index));
      };
      choices.append(manual);
      return;
    }
    const before = r.lines.map(line=>({...line}));
    if(incrementLine) r.lines[same[0]] = incrementLine;
    else if(index < 0) r.lines.push(line);
    else r.lines[index] = line;
    if(split){
      const second = tfDraftRecord(r.from, split.other, r.yesterday, [{...line}], r.dayPickedOn);
      r.dirty = second.dirty = true;
      
      tf.data.transfers.unshift(second);
      delete r.smartUndo;
      finish(`${line.item} · ${tfQty(line.qty)} ${line.unit} → ${r.to} & ${split.other}`);
      void tfSaveDraft(second); void tfSaveDraft(r);
      return;
    }
    remember(before);
    const added = incrementLine || line;
    finish(added.item + ' · ' + tfQty(added.qty) + ' ' + added.unit);
  };
  entry.oninput = event=>{
    if(event?.isComposing) return;
    // A command typed without the slash becomes "/skip" as soon as it is a whole command word, unless
    // an item's name starts with that word (so typing "Okra" is never turned into "/ok").
    const bare = entry.value.match(/^\s*([a-z]+)(\s.*)?$/i), word = bare?.[1].toLowerCase();
    if(word && TF_COMMANDS.includes(word) && !(bare[2] && !/^(?:related|find|supplier)$/.test(word))){
      const norm = globalThis.RicottaSearch.normalize;
      const itemLike = items.some(item=>[item.name, ...(linked.get(item.name) || [])].some(name=>norm(name).startsWith(norm(word))));
      if(!itemLike){ entry.value = '/' + word + (bare[2] || ''); entry.setSelectionRange(entry.value.length, entry.value.length); }
    }
    const plain = entry.value.replaceAll("\u200e", "");
    // Anchor the quantity after a bidirectional item name without changing the command.
    const split = plain.match(/^(.+?)( +\+\s*[0-9٠-٩۰-۹].*)$/u) || plain.match(/^(.+)( +[0-9٠-٩۰-۹][0-9٠-٩۰-۹.,٫٬]*(?:\s*[^0-9٠-٩۰-۹].*)?)$/u);
    const boundary = split && /[\u0590-\u08ff]/.test(split[1]) ? split[1].length : -1;
    const display = boundary < 0 ? plain : plain.slice(0, boundary) + "\u200e" + plain.slice(boundary);
    if(display !== entry.value){
      const caret = entry.value.slice(0, entry.selectionStart).replaceAll("\u200e", "").length;
      entry.value = display;
      const next = caret + (boundary >= 0 && caret > boundary ? 1 : 0);
      entry.setSelectionRange(next, next);
    }
    if(tfRefreshBlankYesterday(r)){
      document.getElementById('tfSmartDate').textContent = tfSmartDateText(r);
    }
    r.smartText = plain;
    r.smartAdded = ''; tfKeep();
    status.textContent = ''; status.className = 'tf-smart-status'; choices.replaceChildren();
    entry.removeAttribute('aria-invalid');
    stock.clear(); preview();
  };
  const selectMatch = index=>{
    const option = options[index];
    if(option?.disabled){ showBlocked(option); return; }
    if(option?.action){ option.action(); return; }
    const item = option?.item;
    if(item){ entry.focus({preventScroll:true}); add(null, item.name); }
  };
  matches.onpointerdown = e=>{ if(e.target.closest('[data-tf-match]')) e.preventDefault(); };
  matches.onclick = e=>{ const el = e.target.closest('[data-tf-match]'); if(el) selectMatch(+el.dataset.tfMatch); };
  entry.onkeydown = e=>{
    if(e.isComposing || e.metaKey || e.ctrlKey) return;
    if(e.key === 'Escape' && options.length){
      e.preventDefault(); matches.replaceChildren(); options = []; setActive(-1); entry.setAttribute('aria-expanded','false');
    } else if(e.key === 'Tab' && !e.shiftKey && options[active]?.action && entry.value.trim() !== options[active].complete){
      e.preventDefault();
      const option = options[active];
      if(option.complete) refill(option.complete);
      else option.action();
    } else if(options.length && ['Tab','ArrowDown','ArrowUp'].includes(e.key)){
      // Keyboard navigation skips unavailable options; Tab still leaves at the end.
      const step = e.shiftKey || e.key === 'ArrowUp' ? -1 : 1;
      let i = active < 0 ? (step > 0 ? 0 : options.length - 1) : active + step;
      for(let tried = 0; tried < options.length; tried++, i += step){
        if(e.key === 'Tab' && (i < 0 || i >= options.length)) return;
        const next = (i + options.length) % options.length;
        if(!options[next].disabled){ e.preventDefault(); setActive(next); return; }
      }
    } else if(e.key === 'Enter'){
      e.preventDefault();
      if(active >= 0) selectMatch(active);
      else if(options.length){
        if(options[0].disabled) showBlocked(options[0]);
        else setActive(0);
      }
      else add();
    }
  };
  if(entry.value) entry.oninput();
  // Amount box: Enter puts the item and the amount together and adds the line; both boxes clear after.
  if(qtyEl){
    qtyEl.onkeydown = e=>{
      if(e.isComposing || e.key !== 'Enter') return;
      e.preventDefault();
      const amount = qtyEl.value.trim(), name = entry.value.replaceAll("\u200e", "").trim();
      if(!name){ entry.focus(); return; }
      if(!amount) return;
      entry.value = name + ' ' + amount;
      entry.oninput();
      add(null, items.some(item=>item.name === name) ? name : undefined);
      // Not added (a problem shows under the boxes): the item box keeps only the name, the amount stays to fix.
      if(entry.isConnected && entry.value.trim()){ entry.value = name; r.smartText = name; tfKeep(); qtyEl.focus({preventScroll:true}); }
    };
  }
  document.querySelector('[data-tf-command-guide]').onclick = openHelp;
  document.querySelectorAll('[data-tf-review-line]').forEach(button=>button.onclick = ()=>go('tfQty' + button.dataset.tfReviewLine));
  document.querySelectorAll('[data-tf-suggestion]').forEach(button=>button.onclick = ()=>{
    if(entry.value.trim()) return;
    entry.value = button.dataset.tfSuggestion;
    entry.oninput();
    go('tfSmartEntry');
  });
}

/* Phones, one question at a time: a line is finished with its item and an amount. */
const tfQaDone = l=> !!(l.item && l.qty > 0 && !Number.isNaN(l.qty));
function tfQaSum(l){
  const item = tfItem(l.item), unit = item ? (TF().unitOptions(item).find(u=>u.name === l.unit)?.name || l.unit) : l.unit;
  return `<b dir="auto">${esc(l.item || '')}</b><span class="qa-sum-val">${esc(tfQty(l.qty) + ' ' + (unit || ''))}</span>`;
}
const tfQaRouteSum = r=> `<b dir="auto">${esc(r.from || '')}</b><span class="qa-arrow" aria-hidden="true">→</span><b dir="auto">${esc(r.to || '')}</b>`;
function renderTransferEdit(){
  const r = tfFind(tf.id); if(!r){ tf.page = 'edit'; tf.formId = null; return renderTransfers(); }
  tfRefreshBlankYesterday(r);
  const cat = tf.data.catalog, need = tfNeedByItem(r);
  const opt = (v, label, on)=>`<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  const ready = r.from && r.to && r.from !== r.to;
  // The line being typed in never folds while the form is drawn again (a new empty line appearing).
  const typingAt = rrQaTyping();
  const lines = r.lines.map((l, i)=>{
    const item = tfItem(l.item), units = item ? TF().unitOptions(item) : [];
    // Picking an item gives its counting unit (see the item box below). A unit it no longer has (changed
    // in Ricotta Restaurant) is cleared to be picked again, never swapped: swapping would keep the amount
    // in another unit (2 cartons becoming 2 kilos).
    if(item && units.length && l.unit && !units.some(u=>u.name === l.unit)){ l.unit = ''; tfSaveSoon(r); }
    const have = item ? tfLeft(item, r.from, r.id) : 0, short = item && need.get(l.item) > have + 1e-9;
    const drafted = !!item && tfDrafted(item, r.from, r.id).length > 0;
    // Phones: one question at a time (see qaBind in receipts.js).
    const qa = rrQa() ? ` qa-box${typingAt !== i && tfQaDone(l) ? ' done' : ''}${l.item ? '' : ' no-item'}` : '';
    return `<div class="rr-line tf-line${short ? ' warn' : ''}${drafted ? ' drafted' : ''}${qa}" data-line="${i}">
      ${qa ? qaSum(tfQaSum(l), t('rrItem') + ' ' + (i + 1)) : ''}
      <div class="rr-field rr-f-item"><label for="tfItem${i}">${esc(t('rrItem'))} ${i + 1}</label>${rrCombo('tfItem' + i, l.item, t('rrSearchItem'), `data-l-item="${i}"`)}</div>
      <div class="rr-field"><label for="tfQty${i}">${esc(t('tfAmount'))}</label><input id="tfQty${i}" class="rr-input rr-n" inputmode="decimal" autocomplete="off" data-l-qty="${i}" value="${esc(rrBoxText(l, 'qty', true))}" placeholder="${esc(t('tfAmountHint'))}"></div>
      <div class="rr-field rr-f-unit"><label for="tfUnit${i}">${esc(t('rrUnit'))}</label><select id="tfUnit${i}" data-l-unit="${i}" data-inline ${item ? '' : 'disabled'}>${units.length ? (l.unit ? '' : `<option value="" selected hidden>${esc(t('rrErrUnit'))}</option>`) + units.map(u=>opt(u.name, u.name + (u.unclear ? ' (?)' : ''), u.name === l.unit)).join('') : opt('', t('rrUnit'), true)}</select></div>
      <button type="button" class="rr-del" data-l-del="${i}" tabindex="-1" aria-label="${esc(t('rrRemoveItem')(i + 1))}">${ICON_DELETE}</button>
      ${item ? `<p class="tf-avail${short ? ' short' : ''}">${tfAvailHtml(item, r.from, short, l.unit, tfLeftForLine(item, r, i))}${tfDraftNote(item, r, l.unit, short)}${tfUsualNote(item, r)}</p>` : ''}
    </div>`;
  }).join('');
  // Until today or yesterday is answered, nothing can be added or sent (Rozh, 2026-12-16).
  const sess = tf.smartMode ? tfSession() : null, asking = !!tf.smartMode && !sess;
  return `<div class="rr-page rr-edit tf-edit${asking ? ' tf-asking' : ''}">${rrRicoBar(tf.data.helper, tf.copyAt)}
    <div class="pill-seg tf-modes" role="group" aria-label="${esc(viewLabel('transfers'))}">
      <button type="button" class="pill-seg-btn" aria-pressed="${!tf.smartMode}" data-tf-mode="manual">${esc(t('tfManual'))}</button>
      <button type="button" class="pill-seg-btn" aria-pressed="${!!tf.smartMode}" data-tf-mode="smart">${esc(t('tfSmart'))}</button>
      ${tf.smartMode ? tfSessionControl(r, sess) : ''}
    </div>
    ${tf.smartMode ? '<div class="tf-rico-dock tf-rico-dock-top" data-tf-rico-dock hidden></div>' : ''}
    ${asking ? tfLockedCard() : `
    <section class="rr-card${rrQa() ? ` qa-box tf-route${r.from && r.to && r.from !== r.to ? ' done' : ''}` : ''}">${rrQa() ? qaSum(tfQaRouteSum(r), t('tfStorages')) : ''}<h2 class="rr-card-title">${esc(t('tfStorages'))}</h2>
      <div class="tf-zones">
        <div class="rr-field"><label for="tfFrom">${esc(t('tfFrom'))}</label>${tf.smartMode ? `<div class="tf-route-locked"><span class="sr-only" id="tfFrom">${esc(t('tfLockedDestination'))}</span><bdi>${esc(r.from)}</bdi></div>` : rrCombo('tfFrom', r.from, t('tfChoose'), 'inputmode="none"')}</div>
        <span class="tf-arrow" aria-hidden="true">→</span>
        <div class="rr-field"><label for="tfTo">${esc(t('tfTo'))}</label>${tf.smartMode && r.to
          ? `<div class="tf-route-locked"><span class="sr-only" id="tfTo">${esc(t('tfLockedDestination'))}</span><bdi>${esc(r.to)}</bdi></div>`
          : rrCombo('tfTo', r.to, t('tfChoose'), 'inputmode="none"')}</div>
      </div></section>
    ${typeof tpStripInner === 'function' && r.from && r.to ? `<button type="button" class="tp-strip" data-tp-open>${tpStripInner(r)}</button>` : ''}
    ${tf.smartMode ? tfSmartPanel(r, ready) : ''}
    <section class="rr-card tf-what"${asking ? ' inert' : ''}><h2 class="rr-card-title"><span>${esc(t('tfWhat'))}</span><span class="rr-count">${esc(t('rrItemCount')(r.lines.filter(l=>l.item).length))}</span></h2>
      ${!r.from ? `<p class="tf-empty">${esc(t('tfPickFrom'))}</p>` : !r.to ? `<p class="tf-empty">${esc(t('tfPickTo'))}</p>` : `<div class="rr-lines">${lines}</div>
      <div class="tf-adds"><button type="button" class="rr-add" id="tfAdd">${ICON_PLUS}<span>${esc(t('rrAddItem'))}</span></button><button type="button" class="tf-addn" data-add="5">+5</button><button type="button" class="tf-addn" data-add="10">+10</button></div>
      <p class="rr-keys">${esc(t('rrKeysHint')(RR_MOD))}</p>`}
    </section>
    ${tf.smartMode ? '' : `<div class="tf-yest${r.yesterday ? ' on' : ''}">
      <span><b id="tfYestLabel">${esc(t('tfYesterday'))}</b><small id="tfYestHint">${esc(r.yesterday ? tfPickedYesterdayText(r) : t('tfYesterdayHint'))}</small></span>
      <button type="button" id="tfYest" role="switch" aria-checked="${r.yesterday}" aria-labelledby="tfYestLabel" aria-describedby="tfYestHint"><i aria-hidden="true"></i></button></div>`}
    <div class="rr-sum">
      <button type="button" class="rr-sum-total" id="tfCheck" title="${esc(t('tfCkTitle'))}" ${r.lines.some(l=>l.item) ? '' : 'disabled'}><b>${esc(t('rrItemCount')(r.lines.filter(l=>l.item).length))}</b><small>${esc(ready ? `${r.from} → ${r.to}` : '')}</small><i class="rr-sum-go" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></i></button>
      <div class="rr-sum-acts">${splitBtnHtml({id:'tfSendSplit', mainId:'tfSend', label:featureOn('tfAuto') ? t('tfSendMove') : t('tfSend'), icon:ICON_CHECK, disabled:!(ready && !asking)})}</div>
    </div>
    `}
    ${tfBelow()}
  </div>`;
}
function tfSessionControl(r, sess){
  const zones = tfSessionZones(), step = sess ? zones.indexOf(r.to) + 1 : 0;
  return `<div class="tf-sess-ctl">
    ${sess ? `<span class="tf-sess-tag${sess.yesterday ? ' y' : ''}"><span class="tf-sess-line"><span id="tfSmartDate" dir="auto">${esc(tfSmartDateText(r))}</span>${step > 0 ? `<small>${esc(t('tfZoneStep')(step, zones.length))}</small>` : ''}</span>${step > 0 ? `<span class="tf-sess-steps" aria-hidden="true">${zones.map((z, k)=>`<i class="${k + 1 < step ? 'done' : k + 1 === step ? 'now' : ''}"></i>`).join('')}</span>` : ''}</span>` : ''}
    <button type="button" class="tf-sess-btn${sess ? ' on' : ''}" id="tfSessBtn" ${r.pendingSend || tfDateLocked() ? 'disabled' : ''}>${ICON_PLUS}<span>${esc(t(sess ? 'tfEndSession' : 'tfNewSession'))}</span></button>
  </div>`;
}
function tfLockedCard(){
  const zones = tfSessionZones();
  return `<section class="rr-card tf-locked">
    <h2 class="rr-card-title">${esc(t('tfLockedTitle'))}</h2>
    <p>${esc(t('tfLockedText'))}</p>
    <ol class="tf-chain" aria-label="${esc(t('tfLockedTitle'))}">${['Main Storage', ...zones].map(z=>`<li dir="auto">${esc(z)}</li>`).join('')}</ol>
  </section>`;
}
/* A little calendar page for one answer: the word on a dark band, the big date and the weekday (Rozh picked
   "Calendar pages", 2026-12-17). */
function tfCalPage(d, word, day){
  const at = new Date(day + 'T12:00:00+03:00');
  // Like Apple's Calendar icon: the weekday in red at the top, the date big and light, the word under the page.
  return `<button type="button" class="rm-choice rm-cal${d ? ' y' : ''}" data-d="${d}" aria-label="${esc(word + ', ' + tfDayLabel(day))}">
    <span class="rm-cal-page"><span class="rm-cal-top" dir="auto">${esc(formatIraqDateTime(at, {weekday:'long'}))}</span><span class="rm-cal-n">${esc(formatIraqDateTime(at, {day:'numeric'}))}</span></span>
    <span class="rm-cal-w">${esc(word)}</span></button>`;
}
/* Rico's small window asks the day: two answers to tap, nothing to type. Resolves true (yesterday), false (today) or null. */
function tfAskDay(anchor){
  document.getElementById('tfAskDay')?.remove();
  return new Promise(done=>{
    const box = document.createElement('section');
    box.id = 'tfAskDay'; box.className = 'rico-mini rm-ask';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'false'); box.setAttribute('aria-labelledby', 'tfAskDayQ');
    box.innerHTML = `<header class="rm-head">${gspark()}<strong>${esc(t('ricoName'))}</strong>
        <button type="button" class="rm-ic" data-x aria-label="${esc(t('cancel'))}">${ICON_CLOSE_SM}</button></header>
      <div class="rm-ask-body"><p class="rm-ask-q" id="tfAskDayQ">${esc(t('tfAskDayQ'))}</p><small>${esc(t('tfAskDayHint'))}</small>
        <div class="rm-ask-choices">
          ${tfCalPage(0, t('tfSessionToday'), tfToday())}${tfCalPage(1, t('tfSessionYesterday'), tfYesterday())}
        </div></div>`;
    document.body.appendChild(box);
    const place = ()=>{
      const a = anchor.getBoundingClientRect(), w = Math.min(360, innerWidth - 24), h = box.offsetHeight;
      const rtl = document.documentElement.dir === 'rtl';
      let left = rtl ? a.left : a.right - w; left = Math.max(12, Math.min(innerWidth - 12 - w, left));
      const below = a.bottom + 10 + h <= innerHeight - 12 || a.top - 10 - h < 12;
      const top = below ? a.bottom + 10 : a.top - 10 - h;
      Object.assign(box.style, {left:left + 'px', top:top + 'px', width:w + 'px', right:'auto', bottom:'auto',
        transformOrigin:`${Math.round(a.left + a.width / 2 - left)}px ${below ? 0 : h}px`});
    };
    place();
    let closed = false;
    const close = v=>{
      if(closed) return; closed = true;
      removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true); removeEventListener('resize', place);
      box.classList.remove('on'); box.classList.add('out');
      setTimeout(()=>box.remove(), reducedMotion() ? 0 : 180);
      done(v);
    };
    const outside = e=>{ if(!box.contains(e.target) && !anchor.contains(e.target)) close(null); };
    const key = e=>{ if(e.key === 'Escape'){ e.preventDefault(); close(null); anchor.focus({preventScroll:true}); } };
    addEventListener('pointerdown', outside, true); addEventListener('keydown', key, true); addEventListener('resize', place);
    box.querySelector('[data-x]').onclick = ()=>close(null);
    box.querySelectorAll('[data-d]').forEach(b=>b.onclick = ()=>{ b.classList.add('picked'); setTimeout(()=>close(b.dataset.d === '1'), reducedMotion() ? 0 : 140); });
    requestAnimationFrame(()=>{ box.classList.add('on'); box.querySelector('[data-d="0"]').focus({preventScroll:true}); });
  });
}
const tfIsEmpty = r=> !r.smartText && (r.nextDefaults || (!r.to && (!r.yesterday || r.modeDateDefault))) && !r.lines.some(l=>l.item || l.qty);
/* The same Check window as receipts, out of the item count (Rozh, 2026-12-16): item, amount and unit. */
function tfCheckOpen(r){
  if(!r || r.status !== 'draft') return;
  const cat = tf.data?.catalog || {titems:[]};
  ckOpen({anchor:document.getElementById('tfCheck'), id:'tf:' + r.id, record:r, keep:tfKeep,
    unitsOf:name=>TF().unitOptions(tfItem(name)).map(u=>({value:u.name, label:u.name + (u.unclear ? ' (?)' : '')})),
    title:t('tfCkTitle'), meta:r.from && r.to ? `${r.from} → ${r.to}` : '',
    rows:()=>r.lines.map((l, i)=>({l, i})).filter(({l})=>l.item || l.qty != null).map(({l, i})=>({i, item:l.item, qty:l.qty != null && !Number.isNaN(l.qty) ? tfQty(l.qty) : '', qtyRaw:l.qty, unit:l.unit || '', unitValue:l.unit})),
    foot:()=>`<span>${esc(t('rrItemCount')(r.lines.filter(l=>l.item).length))}</span>${r.from && r.to ? `<small dir="auto">${esc(r.from + ' → ' + r.to)}</small>` : ''}`,
    items:()=>r.from ? TF().itemsIn(cat, r.from).map(x=>x.name).sort((a, b)=>a.localeCompare(b)) : cat.titems.map(x=>x.name),
    units:i=>TF().unitOptions(tfItem(r.lines[i]?.item)).map(u=>({value:u.name, label:u.name + (u.unclear ? ' (?)' : '')})),
    set:(i, key, v)=>{
      const l = r.lines[i]; if(!l || r.status !== 'draft') return;
      if(key === 'item'){ if(v === l.item) return; l.item = v; const units = TF().unitOptions(tfItem(v)); if(!units.some(u=>u.name === l.unit)) l.unit = units.length ? units[0].name : ''; }
      else if(key === 'unit') l.unit = v;
      else l.qty = v;
      tfSaveSoon(r);
      const top = scrollBox().scrollTop; render(); scrollBox().scrollTop = top;
    }});
}
function tfSaveSoon(r){ r.dirty = true; r.edits = (r.edits || 0) + 1; tfKeep(); clearTimeout(tf.saveTimer); tf.saveTimer = setTimeout(()=>tfSaveDraft(r), 600); }
function tfSaveDraft(r){
  clearTimeout(tf.saveTimer);
  const gen = tf.gen;
  // One save at a time; typing during a save keeps the draft unsaved on this device (see rrSaveDraft).
  return rrOneAtATime(r.id, async()=>{
    if(gen !== tf.gen || tfFind(r.id) !== r || r.status !== 'draft') return false;
    const edits = r.edits || 0;
    const body = {from:r.from || null, to:r.to || null, yesterday:!!r.yesterday,
      lines:r.lines.filter(l=>l.item).map(l=>({item:l.item, unit:l.unit, qty:Number.isFinite(l.qty) ? l.qty : null, at:l.at})), ...(r.source === 'phone' ? {phone:true} : {})};
    const res = await api('transfers/' + r.id, {method:'PUT', body, quiet:true});
    if(gen !== tf.gen || res.stale) return false;
    if(res.ok && res.data?.id){ r.version = res.data.version; if((r.edits || 0) === edits) r.dirty = false; tfKeep(); }
    tf.netDown = res.status === 0;
    return res.ok;
  });
}
function attachTransferEdit(){
  const r = tfFind(tf.id); if(!r) return;
  const cat = tf.data.catalog, zones = TF().zonesOf(cat);
  const repaint = ()=>{ const top = scrollBox().scrollTop; render(); scrollBox().scrollTop = top; };
  const changed = (redraw = false)=>{
    if((!r.nextDefaults || r.lines.some(l=>l.item || l.qty)) && (r.version || !r.modeDateDefault || !tfIsEmpty(r))) tfSaveSoon(r);
    if(redraw) repaint();
  };
  const go = id=>{ const el = document.getElementById(id); if(!el) return; el.closest('.qa-box.done')?.classList.add('open'); el.focus({preventScroll:true}); if(!el.matches('[role=combobox]')) el.select?.(); rrReveal(el); };
  const asking = !!tf.smartMode && !tfSession();
  const firstBox = ()=>tf.smartMode ? 'tfSmartEntry' : 'tfItem' + Math.max(0, r.lines.findIndex(l=>!l.item));
  document.querySelectorAll('[data-tf-mode]').forEach(b=>b.onclick = ()=>{
    if(tfDateLocked()) return;
    const dateChanged = tfUseMode(r, b.dataset.tfMode === 'smart');
    // Back to Smart Transfer during a session: an empty form goes back to the session's zone.
    const sess = tf.smartMode && tfSession(), zones = sess ? tfSessionZones() : [];
    if(sess && !r.pendingSend && !r.smartText && !r.lines.some(l=>l.item || l.qty) && (r.from !== 'Main Storage' || !zones.includes(r.to)))
      Object.assign(r, {from:'Main Storage', to:zones.includes(sess.zone) ? sess.zone : zones[0], nextDefaults:true});
    if(!tf.smartMode && !r.pendingSend && r.nextDefaults && tfIsEmpty(r)){ r.to = ''; r.nextDefaults = false; }
    if(dateChanged && !tfIsEmpty(r)) tfSaveSoon(r);
    repaint();
  });
  document.getElementById('tfSessBtn')?.addEventListener('click', async e=>{
    const button = e.currentTarget;
    if(tfDateLocked() || r.pendingSend) return;
    if(tfSession()){
      // The open zone's items are never lost: a transfer with items stays as a draft.
      if(!tfIsEmpty(r) && r.lines.some(l=>l.item)){ r.modeDateDefault = false; tfKeep(); await tfSaveDraft(r); }
      return tfSessionFinish(false);
    }
    button.setAttribute('aria-expanded', 'true');
    const yesterday = await tfAskDay(button);
    button.isConnected && button.setAttribute('aria-expanded', 'false');
    if(yesterday === null || !tf.smartMode || state.view !== 'transfers') return;
    tfSessionBegin(yesterday);
  });
  // No session yet: the page holds only the mode switch and New session.
  if(asking) return;
  document.querySelector('[data-tp-open]')?.addEventListener('click', ()=>{ if(typeof openTransferPages === 'function'){ tp.hidden = false; openTransferPages(); } });
  if(tf.smartMode) tfBindSmart(r, changed, go);
  // From, then To (never the same storage), then the first item.
  if(!tf.smartMode) rrComboBind(document.getElementById('tfFrom'), zones, (v, again)=>{
    if(!again && v !== r.from){ r.from = v; if(r.to === v) r.to = ''; changed(true); }
    go(r.to ? firstBox() : 'tfTo');
  });
  const toInput = document.querySelector('input#tfTo');
  if(toInput) rrComboBind(toInput, zones.filter(z=>z !== r.from), (v, again)=>{
    if(!again && v !== r.to){ r.to = v; changed(true); }
    go(firstBox());
  });
  // Leave the initial list unchanged, but include measured zero stock in typed search results.
  const byName = (a,b)=>a.localeCompare(b);
  const names = r.from ? TF().itemsIn(cat, r.from).map(i=>i.name).sort(byName) : [];
  const emptyNames = r.from ? cat.titems.filter(i=>tfSourceStock(i, r.from) === 0).map(i=>i.name).sort(byName) : [];
  document.querySelectorAll('[data-l-item]').forEach(inp=>{
    const i = +inp.dataset.lItem;
    const stockOf = n=>{
      const it = tfItem(n); if(!it) return '';
      const left = tfLeftForOtherLines(it, r, i), c = TF().inCounting(it, left, true);
      const reason = tfUnavailableStock(it, r.from, left);
      if(reason && reason !== 'tfReserved') return t(reason);
      return [tfQty(c.qty) + ' ' + c.unit, tfDraftWords(it, r), ...(left <= 1e-9 ? [t('tfReserved')] : [])].filter(Boolean).join(' · ');
    };
    const blocked = n=>{ const item = tfItem(n); return !item || !!tfUnavailableStock(item, r.from, tfLeftForOtherLines(item, r, i)); };
    rrComboBind(inp, q=>tfItemChoices(q ? [...names, ...emptyNames] : names, r, i), (v, again)=>{
      const l = r.lines[i]; if(!l || blocked(v)) return;
      if(!again && v !== l.item){
        l.item = v;
        const units = TF().unitOptions(tfItem(v)); l.unit = units.length ? units[0].name : '';
        changed(true);
      }
      go('tfQty' + i);
    }, stockOf, blocked);
  });
  document.querySelectorAll('[data-l-unit]').forEach(s=>s.onchange = ()=>{ const i = +s.dataset.lUnit; if(!r.lines[i]) return; r.lines[i].unit = s.value; changed(true); go('tfQty' + i); });
  const addLine = (n = 1)=>{ for(let k = 0; k < n; k++) r.lines.push({item:'', unit:'', qty:null}); repaint(); go('tfItem' + (r.lines.length - n)); };
  // Item and amount filled on the last line: the next empty line appears by itself.
  const autoLine = el=>{
    const last = r.lines[r.lines.length - 1];
    if(!(last && last.item && last.qty > 0)) return;
    const id = el.id, at = el.selectionStart;
    r.lines.push({item:'', unit:'', qty:null}); repaint();
    const again = document.getElementById(id); if(again){ again.focus({preventScroll:true}); try{ again.setSelectionRange(at, at); }catch(_){} }
  };
  document.querySelectorAll('[data-l-qty]').forEach(el=>{
    const i = +el.dataset.lQty;
    // A box from a form that was just redrawn (a line removed, another one opened) does nothing.
    el.oninput = ()=>{ if(!r.lines[i] || tfFind(tf.id) !== r) return; r.lines[i].qty = rrOnlyNum(el, true, true); rrKeepTyped(r.lines[i], 'qty', el); tfSaveSoon(r); tfPaintStock(r); autoLine(el); };
    el.addEventListener('blur', ()=>rrTidyTyped(r.lines[i], 'qty', el));
    // On an amount (keys can be changed under ?): Enter goes to the next item; Tab opens the line's unit
    // menu, Tab again moves through the units and Enter picks one.
    el.addEventListener('keydown', e=>{
      if(e.isComposing) return;
      const combo = rrCombo_(e);
      if(combo === rrKeyOf('next')){ e.preventDefault(); tfSaveSoon(r); if(i < r.lines.length - 1) go('tfItem' + (i + 1)); else addLine(); return; }
      rrUnitMenuKey(e, document.getElementById('tfUnit' + i), ()=>tfSaveSoon(r));
    });
  });
  document.querySelectorAll('[data-l-del]').forEach(b=>b.onclick = ()=>{ r.lines.splice(+b.dataset.lDel, 1); if(!r.lines.length) r.lines.push({item:'', unit:'', qty:null}); changed(true); });
  document.getElementById('tfAdd')?.addEventListener('click', ()=>addLine());
  document.querySelectorAll('[data-add]').forEach(b=>b.onclick = ()=>addLine(+b.dataset.add));
  if(!tf.smartMode) document.getElementById('tfYest').onclick = ()=>{
    if(!tfSetYesterday(r, !r.yesterday)) return;
    changed(true);
    document.getElementById('tfYest')?.focus({preventScroll:true});
  };
  const discard = async ()=>{
    if(!tfIsEmpty(r) && !await showConfirm(esc(t('tfDiscardAsk')), {okLabel:t('rrDiscard'), anchor:document.querySelector('#tfSendSplit .sb-more')})) return;
    clearTimeout(tf.saveTimer);
    const row = instantRemove(()=>tf.data?.transfers, r.id);
    // After a save that is still on its way, so that save never brings it back.
    instantly('transfers', {change:()=>{ row.out(); tfKeep(); }, back:()=>{ row.back(); tfKeep(); }, draw:()=>{ if(state.view === 'transfers' && tf.page !== 'edit') render(); },
      send:()=>rrOneAtATime(r.id, async()=>r.version ? api('transfers/' + r.id, {method:'DELETE'}) : {ok:true})});
    tfNewDraft(null, true, tf.smartMode ? {to:r.to} : null);
  };
  document.getElementById('tfSend').onclick = async e=>{ const back = featureOn('tfAuto') ? null : splitMorph(e.currentTarget, t('sbSending')); try{ await tfSend(r); } finally { back?.(); } };
  // The arrow in Send: check the list, keep it as a draft, and Discard in red at the end.
  attachSplitBtn('tfSendSplit', ()=>[
    {label:t('sbCheck'), icon:ICON_SHEET, hidden:!r.lines.some(l=>l.item), run:()=>tfCheckOpen(r)},
    {label:t('rrKeepDraft'), icon:ICON_NOTE, off:tfIsEmpty(r), run:()=>tfKeepAsDraft(r)},
    {label:t('rrDiscard'), icon:ICON_DELETE, danger:true, run:discard},
  ]);
  if(rrQa()) qaBind(document.querySelector('.tf-edit'), box=>box.classList.contains('tf-route') ? !!(r.from && r.to && r.from !== r.to) : tfQaDone(r.lines[+box.dataset.line] || {}),
    box=>box.classList.contains('tf-route') ? tfQaRouteSum(r) : tfQaSum(r.lines[+box.dataset.line] || {}));
  document.getElementById('tfCheck')?.addEventListener('click', ()=>tfCheckOpen(r));
  document.onkeydown = e=>{
    if(state.view !== 'transfers' || tf.page !== 'edit'){ document.onkeydown = null; return; }
    if(e.key === 'Enter' && (e.metaKey || e.ctrlKey)){ e.preventDefault(); document.activeElement?.blur?.(); tfSend(r); return; }
    rrLineKeys(e, {add:()=>addLine(),
      dup:i=>{ const l = r.lines[i]; if(!l) return; r.lines.splice(i + 1, 0, {item:l.item, unit:l.unit, qty:null}); changed(true); go('tfQty' + (i + 1)); }});
  };
  if(tf.fresh){
    tf.fresh = false; scrollBox().scrollTo({top:0});
    const opener = document.activeElement;
    if(!matchMedia('(pointer: coarse)').matches) requestAnimationFrame(()=>{
      if(state.view === 'transfers' && tfFind(tf.id) === r && document.activeElement === opener)
        go(r.from ? (tf.smartMode && r.to ? 'tfSmartEntry' : 'tfTo') : 'tfFrom');
    });
  }
}
/* While an amount is typed, only the "available" lines change (the box keeps its focus). */
function tfPaintStock(r){
  const need = tfNeedByItem(r);
  r.lines.forEach((l, i)=>{
    const p = document.querySelector(`[data-line="${i}"] .tf-avail`), item = tfItem(l.item); if(!p || !item) return;
    const have = tfLeft(item, r.from, r.id), short = need.get(l.item) > have + 1e-9;
    p.classList.toggle('short', short); p.closest('.tf-line')?.classList.toggle('warn', short);
    p.closest('.tf-line')?.classList.toggle('drafted', tfDrafted(item, r.from, r.id).length > 0);
    const first = r.lines.findIndex(x=>x.item === l.item), again = first > -1 && first < i ? ' · ' + t('rrWarnDuplicate')(first + 1) : '';
    p.innerHTML = tfAvailHtml(item, r.from, short, l.unit, tfLeftForLine(item, r, i)) + tfDraftNote(item, r, l.unit, short) + (again ? `<span class="tf-usual">${esc(again)}</span>` : '') + tfUsualNote(item, r);
  });
}
const TF_ERR = {from:'tfErrFrom', fromUnknown:'tfErrFrom', to:'tfErrTo', toUnknown:'tfErrTo', sameZone:'tfErrSame', noLines:'rrErrNoLines', tooManyLines:'rrErrNoLines',
  itemUnknown:'tfErrItem', unitUnknown:'rrErrUnit', unitUnclear:'tfErrUnitUnclear', qty:'tfErrQty', qtyTooBig:'rrErrQtyBig'};
function tfErrText(e, lines){
  const head = e.line ? t('rrLineN')(e.line) + (lines?.[e.line - 1]?.item ? ' · ' + lines[e.line - 1].item : '') + ': ' : '';
  if(e.code === 'notEnough') return head + t('tfErrNotEnough')(tfQty(e.need.qty) + ' ' + e.need.unit, tfQty(e.have.qty) + ' ' + e.have.unit);
  return head + t(TF_ERR[e.code] || 'tfErrItem');
}
/* "Item 3 · Lettuce": the line number with the item's short name, so a question says what it is about. */
function tfLineLabel(w, r){
  const l = r && r.lines && r.lines[w.line - 1], name = l && l.item ? String(l.item).split(' - ')[0].trim() : '';
  return t('rrLineN')(w.line) + (name ? ' · ' + name : '');
}
/* An amount with its unit kept in reading order inside any sentence ("1 دانە", never "دانە 1"). */
const qtyU = (q, u)=>'\u2066' + q + ' ' + u + '\u2069';
function tfWarnText(w, r){
  if(w.code === 'pressed') return t('tfWarnPressed');
  if(w.code === 'repeat') return t('tfWarnRepeat')(rrWhen(w.at));
  if(w.code === 'duplicate') return tfLineLabel(w, r) + ': ' + t('rrWarnDuplicate')(w.first);
  if(w.code === 'allStock') return tfLineLabel(w, r) + ': ' + t('tfWarnAll')(qtyU(tfQty(w.have.qty), w.have.unit), r && r.from);
  if(w.code === 'unusual') return tfLineLabel(w, r) + ': ' + t('tfWarnUnusual')(rrNum(w.times, 1)) + (w.usual ? ' ' + (w.zone ? t('tfUsuallyZone')(w.zone, qtyU(tfQty(w.usual.qty), w.usual.unit)) : t('tfUsually')(qtyU(tfQty(w.usual.qty), w.usual.unit))) : '');
  if(w.code === 'unusualLow') return tfLineLabel(w, r) + ': ' + (w.zone ? t('tfWarnLowZone')(w.zone, qtyU(tfQty(w.usual.qty), w.usual.unit)) : t('tfWarnLow')(qtyU(tfQty(w.usual.qty), w.usual.unit)));
  if(w.code === 'newRoute') return tfLineLabel(w, r) + ': ' + t('tfWarnRoute')(w.from, w.to) + (w.usualTo?.length ? ' ' + t('tfUsuallyTo')(w.usualTo.join(', ')) : '');
  if(w.code === 'yesterday') return r ? tfPickedYesterdayText(r) : t('tfYesterdayOn')(tfDayLabel(tfYesterday()));
  return '';
}
const tfBatchDrafts = (phone = false)=>tfFiltered(tf.data.transfers).filter(r=>r.status === 'draft' && (r.source === 'phone') === phone && !r.pendingSend && r.id !== tf.id && !tfIsEmpty(r))
  .sort((a, b)=>Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0));
function tfBatchDay(r, today){
  const meant = tfDraftDay(r);
  return meant === today ? 'today' : meant === tfDayBefore(today) ? 'yesterday' : '';
}
const tfLinesToSend = r=>r.lines.filter(l=>l.item || l.qty);
const tfReviewKey = r=>JSON.stringify([r.version, r.from, r.to, r.yesterday, r.dayPickedOn, r.createdAt,
  tfLinesToSend(r).map(l=>[l.item, l.qty, l.unit])]);
function tfBatchCheck(r, lines){
  const c = TF().check({...r, lines}, tfCatalogLeft(r), tf.data.usual);
  // Show every warning the normal server check can derive from the same snapshot too.
  const raw = TF().check({...r, lines}, tf.data.catalog, tf.data.usual);
  const warnings = [...c.warnings, ...raw.warnings.filter(w=>!c.warnings.some(a=>a.code === w.code && a.line === w.line))];
  return {...c, warnings:warnings.filter(w=>w.code !== 'yesterday')};
}
async function tfSendAllDrafts(from){
  if(tf.asking || tf.sending || rrOffline()) return;
  const phone = from === 'phone', drafts = tfBatchDrafts(phone);
  if(drafts.length < (phone ? 1 : 2)) return;
  const unfinished = drafts.find(r=>r.smartText?.trim());
  if(unfinished){ tf.smartMode = true; tfOpen(unfinished.id); tfUnfinishedSmart(unfinished); return; }
  const today = tfToday();
  const rows = drafts.map(r=>{
    const lines = tfLinesToSend(r), check = tfBatchCheck(r, lines);
    return {r, lines, check, day:tfBatchDay(r, today), key:tfReviewKey(r)};
  });
  const bad = rows.find(x=>x.check.errors.length);
  if(bad){
    tfOpen(bad.r.id);
    await showAlert(tfSummary({...bad.r, lines:bad.lines}, bad.check.errors.map(e=>tfErrText(e, bad.lines))), {title:t('rrFixFirst')});
    return;
  }
  let outcome;
  const gen = tf.gen;
  tf.asking = true;
  try{
    const approval = showFormModal({title:esc(t('tfSendAllDrafts')(rows.length)), okLabel:t(featureOn('tfAuto') ? 'tfSendMove' : 'tfSendAllGo'),
      bodyHtml:`<p>${esc(t(featureOn('tfAuto') ? 'tfBatchAuto' : 'tfBatchReview'))}</p><div class="tf-batch-actions"><button type="button" class="btn btn-ghost" data-tf-all-day="today">${esc(t('tfBatchAllToday'))}</button><button type="button" class="btn btn-ghost" data-tf-all-day="yesterday">${esc(t('tfBatchAllYesterday'))}</button></div><div class="tf-batch">${rows.map(({r,lines,check,day},i)=>`
        <section><div class="tf-batch-head"><b dir="auto">${esc(tfRoute(r))}</b><select aria-label="${esc(t('tfWhichDay') + ' · ' + tfRoute(r))}" data-tf-batch-day="${i}">
          <option value="" ${day ? '' : 'selected'} disabled>${esc(t('tfWhichDay'))}</option>
          <option value="today" ${day === 'today' ? 'selected' : ''}>${esc(t('tfToday'))} · ${esc(tfDayLabel(today))}</option>
          <option value="yesterday" ${day === 'yesterday' ? 'selected' : ''}>${esc(t('tfForYesterdayBtn'))} · ${esc(tfDayLabel(tfDayBefore(today)))}</option></select></div>
          <div class="tf-batch-lines" dir="auto">${lines.map(l=>`<bdi>${esc(l.item)} · ${esc(tfQty(l.qty) + ' ' + l.unit)}</bdi>`).join('')}</div>
          ${check.warnings.length ? `<ul class="cf-list">${check.warnings.map(w=>`<li dir="auto">${esc(tfWarnText(w, {...r, lines}))}</li>`).join('')}</ul>` : ''}</section>`).join('')}</div>`,
      onSubmit:async ()=>{ const days = [...document.querySelectorAll('[data-tf-batch-day]')].map(el=>el.value);
        if(days.length !== rows.length || days.some(d=>!['today','yesterday'].includes(d))) return {error:t('tfBatchDayMissing')};
        if(gen !== tf.gen) return;
        outcome = await tfQueueReviewedDrafts(rows, days, today);
      }});
    document.querySelectorAll('[data-tf-all-day]').forEach(b=>b.onclick = ()=>{
      document.querySelectorAll('[data-tf-batch-day]').forEach(el=>{ el.value = b.dataset.tfAllDay; });
    });
    await approval;
    if(gen !== tf.gen || !outcome) return;
    const {sent, stopped} = outcome;
    if(sent === rows.length) toast(t('tfSendAllDone')(sent));
    else toast(t('tfSendAllStopped')(sent, rows.length) + (stopped ? ' ' + stopped : ''), 'warn');
    if(state.view === 'transfers') render();
  } finally { if(gen === tf.gen) tf.asking = false; }
}
async function tfQueueReviewedDrafts(rows, days, today){
  let sent = 0, stopped;

  for(const [i, reviewed] of rows.entries()){
    const r = tfFind(reviewed.r.id), {lines, check, key} = reviewed;
    const unchanged = r?.status === 'draft' && !r.smartText?.trim() && tfReviewKey(r) === key;
    const fresh = unchanged && tfBatchCheck(r, lines);
    if(tfToday() !== today || rrOffline() || !fresh || fresh.errors.length ||
      fresh.warnings.some(w=>!check.warnings.some(a=>JSON.stringify(a) === JSON.stringify(w)))){
      stopped = t('tfBatchChanged'); break;
    }
    r.yesterday = days[i] === 'yesterday';
    r.dayPickedOn = today;
    r.modeDateDefault = false;
    r.dirty = true;
    tfKeep();
    const edits = r.edits;
    if(!await tfSaveDraft(r) || r.edits !== edits || tfToday() !== today){ stopped = t('tfBatchChanged'); break; }
    // Let the server identify its current warnings before acknowledging any of them.
    // It queues immediately if none are needed. Only the reviewed warning details carry over.
    let res = await tfPost(r, [], false);
    if(!res?.ok && res?.data?.error === 'needs_confirmation'){
      const serverWarnings = res.data.warnings || [];
      const reviewed = serverWarnings.length && serverWarnings.every(w=>w.code === 'yesterday' ? r.yesterday :
        fresh.warnings.some(a=>a.code === w.code && a.line === w.line && tfWarnText(a, r) === tfWarnText(w, r)));
      if(reviewed && r.edits === edits && tfToday() === today) res = await tfPost(r, serverWarnings.map(w=>w.code), false);
    }
    if(!res?.ok){
      stopped = res?.data?.error === 'needs_confirmation' ? t('tfBatchNewWarning') :
        res?.data?.errors?.map(e=>tfErrText(e, lines)).join(' · ') || t('saveFailed');
      break;
    }
    Object.assign(r, res.data); delete r.pendingSend; delete r.dirty; tfKeep();
    sent++;
  }
  return {sent, stopped};
}
/* One Send at a time, from the first press (see rrSend). */
async function tfSend(r, keepForm = false){
  if(tf.sending || tf.asking) return false;
  tf.asking = true;
  const gen = tf.gen;
  try{ return await tfSendNow(r, keepForm, gen); } finally { if(gen === tf.gen) tf.asking = false; }
}
async function tfSendNow(r, keepForm, gen){
  if(tfUnfinishedSmart(r)) return false;
  // Smart Transfer sends only inside a session, a keyboard shortcut included (Rozh, 2026-12-16).
  if(tf.smartMode && !tfSession()){
    toast(t('tfStartFirst'), 'warn');
    document.getElementById('tfSessBtn')?.focus({preventScroll:true});
    return false;
  }
  const reviewDay = tfToday();
  const before = r.lines.length;
  r.lines = r.lines.filter(l=>l.item || l.qty);
  // Empty rows taken out: the screen is redrawn now, so each row on it is the line it edits and line numbers match.
  if(r.lines.length !== before && r.lines.length) render();
  // Checked against what is really left: other transfers already taking from the same storage count.
  const c = TF().check({from:r.from, to:r.to, yesterday:r.yesterday, lines:r.lines}, tfCatalogLeft(r), tf.data.usual);
  if(c.errors.length){
    if(!r.lines.length) r.lines.push({item:'', unit:'', qty:null});
    // Sent from the list (Waiting to send, Send all): it opens on the form, so the boxes marked are its own.
    if(tf.id !== r.id || tf.page !== 'edit') tfOpen(r.id); else render();
    await showAlert(`<ul class="rr-errs">${c.errors.slice(0, 8).map(e=>`<li dir="auto">${esc(tfErrText(e, r.lines))}</li>`).join('')}</ul>`, {title:t('rrFixFirst')});
    if(gen === tf.gen) rrMarkErrors(c.errors, true);
    return false;
  }
  // Written on an earlier day (with no connection, or a draft kept overnight): which day it counts on is
  // asked, because Ricotta Restaurant can record only today or yesterday.
  const meant = tfDraftDay(r);
  if(meant !== reviewDay && r.dayPickedOn !== reviewDay){
    if(meant === tfDayBefore(reviewDay)){
      const forYesterday = await showConfirm(esc(t('tfWrittenEarlier')(tfDayLabel(meant))), {title:t('tfWhichDay'), okLabel:t('tfForYesterdayBtn'), cancelLabel:t('tfForTodayBtn'), okClass:'btn-primary', enter:true});
      if(gen !== tf.gen) return false;
      r.yesterday = forYesterday; r.dayPickedOn = reviewDay; r.modeDateDefault = false; tfSaveSoon(r);
      if(forYesterday) c.warnings.some(w=>w.code === 'yesterday') || c.warnings.push({code:'yesterday'});
      else c.warnings = c.warnings.filter(w=>w.code !== 'yesterday');
    } else if(!await showConfirm(esc(t('tfTooOld')(tfDayLabel(meant))), {title:t('tfWhichDay'), okLabel:t('tfForTodayBtn'), okClass:'btn-primary'})) return false;
    else { if(gen !== tf.gen) return false; r.yesterday = false; r.dayPickedOn = reviewDay; r.modeDateDefault = false; tfSaveSoon(r); c.warnings = c.warnings.filter(w=>w.code !== 'yesterday'); }
  }
  // Record for yesterday was selected with the switch; everything else is read and confirmed here.
  const ask = c.warnings.filter(w=>w.code !== 'yesterday');
  // Moving without a second approval: this is the approval, so what will move is always shown first.
  if(featureOn('tfAuto') && !ask.length && !await showConfirm(tfSummary(r, []), {title:t('tfApproveTitle')(r.lines.filter(l=>l.item).length), okLabel:t('tfSendMove'), okClass:'btn-primary', enter:true, wide:true})) return false;
  if(ask.length && !await showConfirm(tfSummary(r, ask.map(w=>tfWarnText(w, r))), {title:t('rrCheckThese'), okLabel:t('rrSendAnyway'), okClass:'btn-primary', enter:true, wide:true})) return false;
  if(gen !== tf.gen) return false;
  // No connection: kept here, waiting to send; the form is free for the next one.
  const parkIt = ()=>{ r.pendingSend = true; r.modeDateDefault = false; r.dirty = true; tfKeep(); toast(t('rrSavedOffline'), 'warn'); if(!keepForm) tfNextDraft(r); else render(); };
  if(tfToday() !== reviewDay){ toast(t('tfBatchChanged'), 'warn'); return false; }
  if(rrOffline()) return parkIt();
  tf.sending = true;
  try{
    if(!await tfSaveDraft(r)){ if(gen !== tf.gen) return false; if(tf.netDown) return parkIt(); toast(t('saveFailed'), 'error'); return false; }
    if(tfToday() !== reviewDay){ toast(t('tfBatchChanged'), 'warn'); return false; }
    const res = await tfPost(r, c.warnings.map(w=>w.code));
    if(!res) return false;
    if(!res.ok){ toast(res.data?.errors ? res.data.errors.map(e=>tfErrText(e, r.lines)).join(' · ') : t('saveFailed'), 'error'); return false; }
    Object.assign(r, res.data); delete r.pendingSend; delete r.dirty; tfKeep();
    toast(t('rrSent'));
    if(keepForm) render(); else tfNextDraft(r);
    return true;
  } finally { if(gen === tf.gen) tf.sending = false; }
}

/* A transfer at a glance for the approve and check boxes: From → To, how many items and the day, then
   anything to check, each named by its item. */
function tfSummary(r, ws){
  const day = r.yesterday ? t('tfForDay')(tfDayLabel(r.forDay || tfDraftDay(r))) : t('tfToday');
  return `<div class="cf-sum"><div class="cf-route"><b dir="auto">${esc(r.from || '')}</b><span aria-hidden="true">→</span><b dir="auto">${esc(r.to || '')}</b></div>
    <div class="cf-meta">${esc(t('rrItemCount')(r.lines.filter(l=>l.item).length))} · ${esc(day)}</div></div>
    ${ws.length ? `<ul class="cf-list">${ws.map(w=>`<li dir="auto">${esc(w)}</li>`).join('')}</ul>` : ''}`;
}
/* Sends to Rico. The server may ask about more than the app knows (Rico already pressed Move it for this
   one, or the same transfer was already sent): those are shown and confirmed before it goes. */
async function tfPost(r, codes, ask = true){
  const gen = tf.gen;
  codes = [...new Set(codes)];
  const sendDay = tfToday();
  // What the screen said (Send, or Send and move): the server refuses if the setting changed since.
  const auto = featureOn('tfAuto');
  let res = await api(`transfers/${r.id}/send`, {method:'POST', body:{confirm:codes, auto}});
  if(gen !== tf.gen || res.stale) return null;
  if(!res.ok && res.data?.error === 'approval_setting_changed') return tfSettingChanged(res);
  if(ask && !res.ok && res.data?.error === 'needs_confirmation'){
    const more = (res.data.warnings || []).filter(w=>!codes.includes(w.code));
    if(!more.length) return res;
    if(!await showConfirm(tfSummary(r, more.map(w=>tfWarnText(w, r))), {title:t('rrSureTitle'), okLabel:t('rrSendAnyway'), okClass:'btn-danger', wide:true})) return null;
    if(gen !== tf.gen) return null;
    if(tfToday() !== sendDay){ toast(t('tfBatchChanged'), 'warn'); return null; }
    res = await api(`transfers/${r.id}/send`, {method:'POST', body:{confirm:[...codes, ...more.map(w=>w.code)], auto}});
    if(!res.ok && res.data?.error === 'approval_setting_changed') return tfSettingChanged(res);
  }
  return gen === tf.gen && !res.stale ? res : null;
}
/* "Move without asking again" was changed on another device: this one learns it, nothing is sent. */
function tfSettingChanged(res){
  if(typeof res.data?.auto === 'boolean') state.settings = {...state.settings, tfAuto:res.data.auto};
  toast(t('tfAutoChanged'), 'warn', {ms:6000});
  render();
  return null;
}

/* ---------- A sent transfer ---------- */
async function tfLoadPhotos(r, again = true){
  const got = {count:r.photos.length, list:rr.photos[r.id]?.list || [], done:false};
  rr.photos[r.id] = got;
  const res = await api(`transfers/${r.id}/photos`, {quiet:true});
  // rr.photos may have been started over (a sign-out) while the answer was on its way.
  if(rr.photos[r.id] !== got || res.stale) return;
  // A failed answer is asked once more; after that (or an answer with no photos) the photo spot goes away
  // instead of a grey placeholder that never fills (Rozh, 2026-12-16).
  if(!res.ok || !Array.isArray(res.data?.photos)){ if(again){ setTimeout(()=>{ if(rr.photos[r.id] === got) tfLoadPhotos(r, false); }, 2500); return; } }
  // Only this send's photos (a server from before 2026-11-30 also sends older ones, from before a Retry).
  else got.list = keepPhotoLinks(res.data.photos.filter(p=>!r.sentAt || !p.at || Date.parse(p.at) >= Date.parse(r.sentAt)));
  got.done = true;
  if(state.view === 'transfers' && tf.page === 'view' && tf.id === r.id) render(); else tfPaintPhotos(r);
}
function tfPhotos(r){
  if(!r.photos.length) return '';
  const got = rr.photos[r.id];
  if(!got || got.count !== r.photos.length) tfLoadPhotos(r);
  const list = rr.photos[r.id]?.list || [];
  if(!list.length) return got?.done ? `<div class="rr-hist-photos" data-tf-photos="${esc(r.id)}" hidden></div>` : `<div class="rr-hist-photos hx-wait" data-tf-photos="${esc(r.id)}" aria-busy="true">${hxPhotoWait(r.photos.length)}</div>`;
  return `<div class="rr-hist-photos" data-tf-photos="${esc(r.id)}">${list.map((p, i)=>`<figure><button type="button" class="rr-hist-photo" data-lb="${esc(r.id)}" data-lb-i="${i}" aria-label="${esc(t('tfPhoto_' + p.kind))}"><img src="${esc(p.url)}" alt="${esc(t('tfPhoto_' + p.kind))}" loading="lazy"></button><figcaption>${esc(t('tfPhoto_' + p.kind))}</figcaption></figure>`).join('')}</div>`;
}
function tfPaintPhotos(r){
  const box = document.querySelector(`[data-tf-photos="${CSS.escape(r.id)}"]`);
  if(box){ const w = document.createElement('div'); w.innerHTML = tfPhotos(r); if(w.firstElementChild) box.replaceWith(w.firstElementChild); attachLightbox(); }
}
/* A sent transfer's items as a small spreadsheet, like the receipt page's (Rozh, 2026-12-16). */
function tfLinesList(r){
  return `<div class="hx-table xl tf-xl" role="table"><div class="hx-row hx-th" role="row"><span role="columnheader">#</span><span role="columnheader">${esc(t('fileItem'))}</span><span role="columnheader">${esc(t('fileQty'))}</span></div>
    ${r.lines.map((l, i)=>`<div class="hx-row" role="row"><span class="hx-num">${i + 1}</span><span dir="auto" class="hx-item">${esc(l.item)}</span><span class="hx-n hx-strong">${rrAmountHtml(l.qty, l.unit)}</span></div>`).join('')}</div>`;
}
function renderTransferView(){
  const r = tfFind(tf.id); if(!r){ tf.page = 'edit'; return renderTransfers(); }
  const head = r.status === 'moved'
    ? `<div class="rr-done"><span class="rr-done-tag">${ICON_CHECK}${esc(t('tfStatus_moved'))}</span><b dir="auto">${esc(tfRoute(r))}</b><small>${esc(r.result && r.result.checked === false ? t('tfNotConfirmed') + (r.result.note ? ': ' + r.result.note : '') : t('tfSeenRecent'))}</small></div>`
    : `<div class="rr-state ${tfIsPractice(r) ? 'practice' : r.status}">${rrRico()}<div><b>${esc(tfStatusText(r))}</b><small>${esc(r.status === 'problem' ? r.problem || '' : t('tfStatusHint_' + r.status))}</small></div></div>`;
  const facts = [[t('tfFrom'), r.from], [t('tfTo'), r.to], [t('tfDay'), tfDayLabel(r.forDay) + (r.yesterday ? ' · ' + t('tfForYesterday') : '')],
    [t('rrMadeIn'), rrSourceName(r)], ...(accountLabel(r.by) ? [[t('rrCreatedBy'), '', r.by]] : []), [t('rrMadeAt'), rrWhen(r.createdAt)],
    ...(r.mode ? [[t('rrRicoMode'), t(r.mode === 'practice' ? 'rrModePracticeLong' : 'rrModeReal')]] : []),
    ...(r.sentAt ? [[t('rrSentAt'), rrWhen(r.sentAt), rrSender(r)]] : []),
    ...(r.auto ? [[t('tfApproval'), t('tfApprovalAuto')(''), r.approvedBy]] : r.approvedAt ? [[t('rrApprovedAt'), rrWhen(r.approvedAt), r.approvedBy]] : []),
    ...(r.movedAt ? [[t('tfMovedAt'), rrWhen(r.movedAt)]] : [])];
  // What needs you (approve, cancel, retry) sits right under the status, never at the end of the page.
  const actions = `<div class="rr-view-actions">
      ${r.status === 'review' ? `<button type="button" class="btn btn-ghost" id="tfCancel">${esc(t('tfCancelOne'))}</button><button type="button" class="btn btn-primary" id="tfApprove">${esc(t('tfApprove'))}</button>` : ''}
      ${['queued','problem'].includes(r.status) ? `<button type="button" class="btn btn-ghost" id="tfCancel">${esc(t('tfCancelOne'))}</button>` : ''}
      ${['problem','cancelled','moved'].includes(r.status) ? `<button type="button" class="btn btn-ghost" id="tfCopy">${esc(t('rrCopy'))}</button>` : ''}
      ${r.status === 'problem' && !tfIsPractice(r) ? `<button type="button" class="btn btn-primary" id="tfRetry">${esc(t('rrRetry'))}</button>` : ''}
    </div>`, actFirst = ['review', 'problem', 'queued'].includes(r.status);
  return `<div class="rr-page">${rrBackBar(t('tfTitleOne'))}
    ${head}${actFirst ? actions : ''}
    ${r.photos.length && !(rr.photos[r.id]?.done && !rr.photos[r.id].list.length) ? `<div class="section-title">${esc(t('rrPhotos'))}</div>${tfPhotos(r)}` : ''}
    ${(r.warnings || []).filter(w=>w.code !== 'yesterday').length && r.status === 'review' ? `<div class="rr-card rr-warns">${r.warnings.filter(w=>w.code !== 'yesterday').map(w=>`<p>${esc(tfWarnText(w, r))}</p>`).join('')}</div>` : ''}
    <div class="rr-card"><dl class="rr-facts">${facts.map(([a, b, actor])=>`<dt>${esc(a)}</dt><dd ${actor ? 'class="action-meta"' : 'dir="auto"'}>${actor ? actionMeta([b], actor) : esc(b || '')}</dd>`).join('')}</dl></div>
    <div class="section-title">${esc(t('rrItemCount')(r.lines.length))}</div>
    <section class="rr-card rv-items">${tfLinesList(r)}</section>
    ${r.log?.length ? `<div class="section-title">${esc(t('rrWhatRicoDid'))}</div>${rrTermLog(r, t('rrTermTransfer'))}` : ''}
    ${actFirst ? '' : actions}
  </div>`;
}
function attachTransferView(){
  const r = tfFind(tf.id); if(!r) return;
  attachRrTerm();
  document.getElementById('rrBack').onclick = tfBack;
  const act = async (action)=>{
    // Approving shows what will move once more (and anything to check), and Enter approves; cancelling asks plainly.
    const ws = (r.warnings || []).filter(w=>w.code !== 'yesterday').map(w=>tfWarnText(w, r)).filter(Boolean);
    const ok = action === 'approve'
      ? await showConfirm(tfSummary(r, ws), {title:t('tfApproveTitle')(r.lines.length), okLabel:t('tfApprove'), okClass:'btn-primary', enter:true, wide:true})
      : await showConfirm(esc(t('tfCancelAsk')), {okLabel:t('tfCancelOne'), okClass:'btn-danger', anchor:document.getElementById('tfCancel')});
    if(!ok) return;
    const res = await api(`transfers/${r.id}/${action}`, {method:'POST', body:action === 'approve' ? {version:r.version} : {}});
    if(!res.ok){ toast(res.data?.error === 'too_late' ? t('tfTooLate') : res.data?.error === 'changed_elsewhere' ? t('rrChangedReload') : t('saveFailed'), 'error'); tfLoad(true); return; }
    Object.assign(r, res.data); render();
  };
  const ap = document.getElementById('tfApprove'); if(ap) ap.onclick = ()=>act('approve');
  // Enter on the page approves too (when nothing is being typed and no box is open).
  document.onkeydown = e=>{
    if(state.view !== 'transfers' || tf.page !== 'view'){ document.onkeydown = null; return; }
    if(document.querySelector('.modal-overlay:not(.closing)') || e.target.closest?.('input,textarea,select')) return;
    if(e.key === 'Enter' && ap && !e.target.closest?.('button')){ e.preventDefault(); ap.click(); }
    else if(e.key === 'Escape'){ e.preventDefault(); tfBack(); }
  };
  const cn = document.getElementById('tfCancel'); if(cn) cn.onclick = ()=>act('cancel');
  const cp = document.getElementById('tfCopy'); if(cp) cp.onclick = ()=>tfNewDraft(r);
  const rt = document.getElementById('tfRetry'); if(rt) rt.onclick = ()=>tfRetry(r);
  attachLightbox();
}
/* Retry: the same transfer to Rico again, checked against the stock as Rico last read it. If it had
   been approved, Rico may already have pressed Move it, so Recent transfers is to be checked first. */
async function tfRetry(r){
  const c = TF().check({from:r.from, to:r.to, yesterday:r.yesterday, lines:r.lines}, tf.data.catalog, tf.data.usual);
  if(c.errors.length){ await showAlert(`<ul class="rr-errs">${c.errors.slice(0, 8).map(e=>`<li>${esc(tfErrText(e))}</li>`).join('')}</ul><p>${esc(t('rrRetryCopy'))}</p>`, {title:t('rrFixFirst')}); return; }
  const ws = c.warnings.map(w=>tfWarnText(w, r)).filter(Boolean);
  const msg = (r.pressedAt || r.approvedAt ? `<p class="cf-alert">${esc(t('tfRetryCheckFirst'))}</p>` : '') + tfSummary(r, ws);
  if(!await showConfirm(msg, {title:t('rrRetry'), okLabel:t('rrRetry'), okClass:'btn-primary', wide:true, enter:!(r.pressedAt || r.approvedAt)})) return;
  const res = await tfPost(r, c.warnings.map(w=>w.code));
  if(!res) return;
  if(!res.ok){ toast(res.data?.errors ? res.data.errors.map(e=>tfErrText(e, r.lines)).join(' · ') : t('saveFailed'), 'error'); tfLoad(true); return; }
  Object.assign(r, res.data); toast(t('rrSent')); render();
}

/* ---------- History > Transfers ----------
   Every transfer (not drafts), newest first by the day it counts on, each with its items and photos;
   each day can be saved as a PDF or an Excel file. */
function renderTransferHistory(){
  tfFreshen();
  if(!tf.data){ if(!tf.loading && !tf.failed) tfLoad(); return tf.failed ? emptyState(t('loadFailed')) : loadingLines(3); }
  // Practice runs are not part of the record.
  const every = tf.data.transfers.filter(r=>r.status !== 'draft' && !tfIsPractice(r));
  if(!every.length) return emptyState(t('tfHistEmpty'));
  const all = tfFiltered(every);
  if(!all.length) return tfFilterBar(every) + emptyState(t('rrNoMatchFilter'));
  const dayOf = r=> r.forDay || erbilDate(new Date(r.sentAt || r.createdAt));
  const days = [...new Set(all.map(dayOf))].sort().reverse();
  return tfFilterBar(every) + renderCatalogSearch() + days.map(day=>{
    const list = all.filter(r=>dayOf(r) === day).sort((a, b)=>Date.parse(b.sentAt || b.createdAt) - Date.parse(a.sentAt || a.createdAt));
    const moved = list.filter(r=>r.status === 'moved');
    return `<div class="hist-day tf-day"><span>${esc(dayLabel(day + 'T12:00:00+03:00'))}</span>${moved.length ? `<span class="tf-export"><button type="button" data-tf-export="${day}" data-format="pdf">PDF</button><button type="button" data-tf-export="${day}" data-format="excel">Excel</button></span>` : ''}</div>`
      + list.map(r=>hxCard({id:r.id, cls:' rr-hist hx-3', off:r.status === 'cancelled', search:[r.from, r.to, ...r.lines.map(l=>l.item)].join(' '),
        title:tfRoute(r), meta:actionMeta([formatIraqDateTime(new Date(r.sentAt || r.createdAt), {hour:'numeric', minute:'2-digit'}), rrSourceName(r), r.yesterday ? t('tfForYesterday') : ''], r.by),
        total:t('rrItemCount')(r.lines.length), chip:stChip(r, tfStatusText(r)),
        head:['#', t('fileItem'), t('fileQty')],
        rows:r.lines.map((l, i)=>`<div class="hx-row" role="row"><span class="hx-num">${i + 1}</span><span dir="auto" class="hx-item">${esc(l.item)}</span><span class="hx-n hx-strong">${rrAmountHtml(l.qty, l.unit)}</span></div>`),
        photos:tfPhotos(r),
        open:`<button type="button" class="hx-open" data-tf-hist-open="${esc(r.id)}">${esc(t('tfOpenOne'))}${HX_CHEV}</button>`})).join('');
  }).join('');
}
function attachTransferHistory(){
  attachTfFilters(); attachLightbox(); hxBind();
  document.querySelectorAll('[data-tf-hist-open]').forEach(b=>b.onclick = ()=>{ const id = b.dataset.tfHistOpen; goView('transfers'); tfOpen(id); });
  document.querySelectorAll('[data-tf-export]').forEach(b=>b.onclick = ()=>withBusy(b, ()=>tfExportDay(b.dataset.tfExport, b.dataset.format)));
}
/* One day's moved transfers as a file: every transfer with its numbered items. */
async function tfExportDay(day, format){
  const list = tf.data.transfers.filter(r=>r.status === 'moved' && (r.forDay || erbilDate(new Date(r.sentAt || r.createdAt))) === day)
    .sort((a, b)=>Date.parse(a.movedAt || a.sentAt) - Date.parse(b.movedAt || b.sentAt));
  const at = new Date(), title = t('tfFileTitle')(tfDayLabel(day)), subtitle = t('tfFileSub')(list.length, list.reduce((n, r)=>n + r.lines.length, 0), fileStamp(at));
  if(format === 'excel'){
    const rows = list.flatMap(r=>r.lines.map((l, i)=>[day, formatIraqDateTime(new Date(r.movedAt || r.sentAt), {hour:'numeric', minute:'2-digit'}), r.from, r.to, i + 1, l.item, Number(l.qty), l.unit, tfApprovalText(r), r.yesterday ? t('tfForYesterday') : '']));
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:t('tfTitle'), columns:[
      {label:t('fileDate'), width:12}, {label:t('fileTime'), width:8}, {label:t('tfFrom'), width:18}, {label:t('tfTo'), width:18}, {label:'#', width:5, type:'number'},
      {label:t('fileItem'), width:34}, {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:10}, {label:t('tfApproval'), width:24}, {label:t('tfDay'), width:14}], rows}]}),
      `${t('tfFileName')} ${day}`);
  }
  return deliverPdf({title, subtitle, stamp:fileStamp(at), signoff:true, info:[[t('tfTitle'), String(list.length)], [t('tfItemsLabel'), String(list.reduce((n, r)=>n + r.lines.length, 0))]],
    sections:tfPdfSections(list)}, `${t('tfFileName')} ${day}`);
}
/* Who approved a transfer, for files: the person, or "when sent" for one moved without a second approval. */
const tfApprovalText = r=> r.auto ? t('tfNoSecond') : accountLabel(r.approvedBy) || '';
/* One section per transfer: From → To, the time, whether it was for yesterday and who approved it. */
const tfPdfSections = list=> list.map(r=>({heading:`${tfRoute(r)} · ${formatIraqDateTime(new Date(r.movedAt || r.sentAt), {hour:'numeric', minute:'2-digit'})}${r.yesterday ? ' · ' + t('tfForYesterday') : ''}${tfApprovalText(r) ? ' · ' + tfApprovalText(r) : ''}`,
  columns:[{label:'#', w:8}, {label:t('fileItem'), w:62, bold:true}, {label:t('fileQty'), w:14, align:'end'}, {label:t('unit'), w:16}],
  rows:r.lines.map((l, i)=>[String(i + 1), l.item, tfQty(l.qty), l.unit])}));
/* One day's receipts and transfers in one file (History > By day): key figures, then each receipt
   with its lines and total, then each transfer, and lines to sign. */
async function dayExport(day, format){
  const recs = (rr.data?.receipts || []).filter(r=>r.status === 'saved' && erbilDate(new Date(r.savedAt || r.sentAt || r.createdAt)) === day).sort((a, b)=>Date.parse(a.savedAt || a.sentAt) - Date.parse(b.savedAt || b.sentAt));
  const moves = (tf.data?.transfers || []).filter(r=>r.status === 'moved' && (r.forDay || erbilDate(new Date(r.sentAt || r.createdAt))) === day).sort((a, b)=>Date.parse(a.movedAt || a.sentAt) - Date.parse(b.movedAt || b.sentAt));
  const iqd = r=> r.currency === 'USD' ? Math.round((r.total || 0) * (r.rate || 0)) : (r.total || 0);
  const sum = recs.reduce((s, r)=>s + iqd(r), 0), items = moves.reduce((n, r)=>n + r.lines.length, 0);
  const at = new Date(), label = tfDayLabel(day), title = t('dayFileTitle')(label), subtitle = t('dayFileSub')(recs.length, rrNum(sum), moves.length, items);
  const time = d=>formatIraqDateTime(new Date(d), {hour:'numeric', minute:'2-digit'});
  if(format === 'excel'){
    const lineTotal = (l, r)=>globalThis.RicottaReceipts.lineTotal(l, r.currency);
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[
      {name:t('rrTitle'), columns:[{label:t('fileTime'), width:8}, {label:t('rrSupplier'), width:30}, {label:t('rrInvoice'), width:14}, {label:'#', width:5, type:'number'}, {label:t('fileItem'), width:34},
        {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:14}, {label:t('rrUnitCost'), width:13, type:'number'}, {label:t('rrTotal'), width:14, type:'number'}, {label:t('rrCurrency'), width:9}, {label:t('rrZone'), width:16}],
        rows:recs.flatMap(r=>r.lines.map((l, i)=>[time(r.savedAt || r.sentAt), r.supplier, r.invoice || '', i + 1, l.item, Number(l.qty), fileUnit(l.unit), Number(l.cost), lineTotal(l, r), r.currency, r.zone])),
        totals:[t('fileTotal'), '', '', '', '', '', '', '', sum, 'IQD', '']},
      {name:t('tfTitle'), columns:[{label:t('fileTime'), width:8}, {label:t('tfFrom'), width:18}, {label:t('tfTo'), width:18}, {label:'#', width:5, type:'number'}, {label:t('fileItem'), width:34},
        {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:10}, {label:t('tfApproval'), width:24}, {label:t('tfDay'), width:14}],
        rows:moves.flatMap(r=>r.lines.map((l, i)=>[time(r.movedAt || r.sentAt), r.from, r.to, i + 1, l.item, Number(l.qty), l.unit, tfApprovalText(r), r.yesterday ? t('tfForYesterday') : '']))},
    ]}), `${t('dayFileName')} ${day}`);
  }
  const recSections = recs.map(r=>{ const tt = globalThis.RicottaReceipts.totals(r);
    return {heading:`${r.supplier} · #${r.invoice || ''} · ${formatIraqDateTime(new Date(r.savedAt || r.sentAt), {hour:'numeric', minute:'2-digit'})}${r.finance?.tab ? ' · ' + t('rrInInvoices')(r.finance.tab) : ''}`,
      columns:[{label:'#', w:6}, {label:t('fileItem'), w:38, bold:true}, {label:t('fileQty'), w:9, align:'end'}, {label:t('unit'), w:14}, {label:t('rrUnitCost'), w:15, align:'end'}, {label:t('rrTotal'), w:18, align:'end'}],
      rows:r.lines.map((l, i)=>[String(i + 1), l.item, rrNum(l.qty, 3), fileUnit(l.unit), rrMoney(l.cost, r.currency), rrMoney(globalThis.RicottaReceipts.lineTotal(l, r.currency), r.currency)]),
      totals:[t('fileTotal'), '', '', '', '', rrMoney(tt.total, r.currency)]}; });
  return deliverPdf({title, subtitle, stamp:fileStamp(at), signoff:true,
    info:[[t('dayFileReceipts'), String(recs.length)], [t('dayFileSpent'), 'IQD ' + rrNum(sum)], [t('dayFileTransfers'), String(moves.length)], [t('tfItemsLabel'), String(items)]],
    sections:[...recSections, ...tfPdfSections(moves)]}, `${t('dayFileName')} ${day}`);
}

/* ---------- History > By day ----------
   Each day's receipts and transfers together, newest day first, with that day's totals: receipts saved
   and what they came to, transfers moved and how many items. A transfer belongs to the day it counts on
   (Record for yesterday puts it on the day before); a receipt to the day it was saved (or sent). */
function renderDaysHistory(){
  const withR = state.views.includes('receipts'), withT = state.views.includes('transfers');
  if(withR) rrFreshen();
  if(withT) tfFreshen();
  if(withR && !rr.data && !rr.loading && !rr.failed) rrLoad(true);
  if(withT && !tf.data && !tf.loading && !tf.failed) tfLoad(true);
  if((withR && !rr.data) || (withT && !tf.data)) return (withR && rr.failed) || (withT && tf.failed) ? emptyState(t('loadFailed')) : loadingLines(3);
  const days = new Map(), at = day=>{ if(!days.has(day)) days.set(day, {r:[], t:[]}); return days.get(day); };
  if(withR) rr.data.receipts.filter(r=>!['draft', 'cancelled'].includes(r.status) && !rrIsPractice(r)).forEach(r=>at(erbilDate(new Date(r.savedAt || r.sentAt || r.createdAt))).r.push(r));
  if(withT) tf.data.transfers.filter(r=>!['draft', 'cancelled'].includes(r.status) && !tfIsPractice(r)).forEach(r=>at(r.forDay || erbilDate(new Date(r.sentAt || r.createdAt))).t.push(r));
  if(!days.size) return emptyState(t('daysEmpty'));
  const newest = (a, b)=>Date.parse(b.sentAt || b.createdAt) - Date.parse(a.sentAt || a.createdAt);
  const time = r=> formatIraqDateTime(new Date(r.savedAt || r.sentAt || r.createdAt), {hour:'numeric', minute:'2-digit'});
  // A row per receipt or transfer: the time first, the name with a short line under it, the amount on the
  // end. Done ones carry no chip (that is the normal case); anything else says where it is.
  const chipIf = (r, done, label)=> r.status === done ? '' : stChip(r, label);
  const rRow = r=>`<button type="button" class="day-row" data-rr-open="${esc(r.id)}"><span class="day-time">${esc(time(r))}</span>
    <span class="day-main"><b dir="auto">${esc(r.supplier || t('rrNoSupplier'))}</b><small class="action-meta">${actionMeta([r.invoice ? '#' + r.invoice : '', r.finance?.tab ? t('rrInInvoices')(r.finance.tab) : ''], r.by)}</small></span>
    ${chipIf(r, 'saved', t('rrStatus_' + r.status))}<span class="day-amt">${esc(r.total == null ? '' : rrMoney(hxRound(r.total, r.currency), r.currency))}</span>${HX_CHEV}</button>`;
  const tRow = r=>`<button type="button" class="day-row" data-tf-open="${esc(r.id)}"><span class="day-time">${esc(time(r))}</span>
    <span class="day-main"><b dir="auto">${esc(tfRoute(r))}</b><small class="action-meta">${actionMeta([r.yesterday ? t('tfForYesterday') : ''], r.by)}</small></span>
    ${chipIf(r, 'moved', tfStatusText(r))}<span class="day-amt">${esc(t('rrItemCount')(r.lines.length))}</span>${HX_CHEV}</button>`;
  return `<div class="day-list">${[...days.keys()].sort().reverse().map(day=>{
    const d = days.get(day), saved = d.r.filter(r=>r.status === 'saved'), moved = d.t.filter(r=>r.status === 'moved');
    const iqd = saved.reduce((s, r)=>s + (r.currency === 'USD' ? Math.round(r.total * (r.rate || 0)) : (r.total || 0)), 0);
    // The day at a glance: what the saved receipts came to, how many receipts, how many transfers.
    const tiles = [withR && saved.length ? `<div class="day-tile day-tile-big"><small>${esc(t('daySpent'))}</small><b>IQD ${esc(rrNum(iqd))}</b></div>` : '',
      withR && d.r.length ? `<div class="day-tile"><small>${esc(t('rrTitle'))}</small><b>${d.r.length}</b><em>${esc(t('daySaved')(saved.length))}</em></div>` : '',
      withT && d.t.length ? `<div class="day-tile"><small>${esc(t('tfTitle'))}</small><b>${d.t.length}</b><em>${esc(t('dayMoved')(moved.length))} · ${esc(t('tfItemsMoved')(moved.reduce((n, r)=>n + r.lines.length, 0)))}</em></div>` : ''].join('');
    return `<section class="day-card"><header class="day-head"><div class="day-top"><b>${esc(dayLabel(day + 'T12:00:00+03:00'))}</b>${saved.length || moved.length ? `<span class="day-files"><button type="button" class="day-file" data-day-export="${day}" data-format="pdf">PDF</button><button type="button" class="day-file" data-day-export="${day}" data-format="excel">Excel</button></span>` : ''}</div><div class="day-tiles">${tiles}</div></header>
      ${d.r.length ? `<div class="day-sub">${esc(t('rrTitle'))}</div><div class="day-rows">${d.r.sort(newest).map(rRow).join('')}</div>` : ''}
      ${d.t.length ? `<div class="day-sub">${esc(t('tfTitle'))}</div><div class="day-rows">${d.t.sort(newest).map(tRow).join('')}</div>` : ''}
    </section>`;
  }).join('')}</div>`;
}
function attachDaysHistory(){
  document.querySelectorAll('[data-day-export]').forEach(b=>b.onclick = ()=>withBusy(b, ()=>dayExport(b.dataset.dayExport, b.dataset.format)));
  document.querySelectorAll('.day-list [data-rr-open]').forEach(b=>b.onclick = ()=>{ const id = b.dataset.rrOpen; goView('receipts'); rrOpen(id); });
  document.querySelectorAll('.day-list [data-tf-open]').forEach(b=>b.onclick = ()=>{ const id = b.dataset.tfOpen; goView('transfers'); tfOpen(id); });
}

/* ---------- Files Rico offers in the chat ---------- */
async function ricoMakeFile(d){
  const needR = canOpen('receipts') && d.what !== 'transfers_day', needT = canOpen('transfers') && ['day', 'transfers_day', 'photos', 'zip'].includes(d.what);
  if(needR && !rr.data) await rrLoad(true);
  if(needT && !tf.data) await tfLoad(true);
  if((needR && !rr.data) || (needT && !tf.data)){ toast(t('loadFailed'), 'error'); return; }
  if(d.what === 'photos') return ricoPhotosZip(d);
  if(d.what === 'zip') return ricoDaysZip(d.day, d.to || d.day);
  if(d.what === 'day') return dayExport(d.day, d.format);
  if(d.what === 'transfers_day') return tfExportDay(d.day, d.format);
  const list = d.what === 'receipt' ? rr.data.receipts.filter(r=>r.id === d.receipt)
    : rr.data.receipts.filter(r=>r.status === 'saved' && erbilDate(new Date(r.savedAt || r.sentAt || r.createdAt)) === d.day);
  if(!list.length){ toast(t('ricoFileNone'), 'warn'); return; }
  return rrExportList(list, d.format, d.what === 'receipt' ? null : d.day);
}
/* Receipts as a file: one receipt (with its supplier and invoice) or one day's, each with its lines and total. */
async function rrExportList(list, format, day){
  const at = new Date(), one = list.length === 1 && !day ? list[0] : null;
  const iqd = r=> r.currency === 'USD' ? Math.round((r.total || 0) * (r.rate || 0)) : (r.total || 0), sum = list.reduce((s, r)=>s + iqd(r), 0);
  const title = one ? t('rrFileOne')(one.supplier, one.invoice || '') : t('rrFileDay')(tfDayLabel(day));
  const subtitle = one ? [formatIraqDateTime(new Date(one.savedAt || one.sentAt || one.createdAt), {day:'numeric', month:'short', year:'numeric', hour:'numeric', minute:'2-digit'}), one.zone, one.finance?.tab ? t('rrInInvoices')(one.finance.tab) : ''].filter(Boolean).join(' · ') : t('rrFileDaySub')(list.length, rrNum(sum));
  const name = one ? `${one.supplier} ${one.invoice || ''}` : `${t('rrTitle')} ${day}`;
  if(format === 'excel'){
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:t('rrTitle'), columns:[{label:t('rrSupplier'), width:30}, {label:t('rrInvoice'), width:14}, {label:'#', width:5, type:'number'}, {label:t('fileItem'), width:34},
      {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:14}, {label:t('rrUnitCost'), width:13, type:'number'}, {label:t('rrTotal'), width:14, type:'number'}, {label:t('rrCurrency'), width:9}],
      rows:list.flatMap(r=>r.lines.map((l, i)=>[r.supplier, r.invoice || '', i + 1, l.item, Number(l.qty), fileUnit(l.unit), Number(l.cost), globalThis.RicottaReceipts.lineTotal(l, r.currency), r.currency])),
      totals:[t('fileTotal'), '', '', '', '', '', '', sum, 'IQD']}]}), name);
  }
  return deliverPdf({title, subtitle, stamp:fileStamp(at), signoff:true,
    info:one ? [[t('rrSupplier'), one.supplier], [t('rrInvoice'), '#' + (one.invoice || '')], [t('rrItemsLabel'), String(one.lines.length)], [t('rrTotal'), rrMoney(globalThis.RicottaReceipts.totals(one).total, one.currency)]]
      : [[t('dayFileReceipts'), String(list.length)], [t('dayFileSpent'), 'IQD ' + rrNum(sum)]],
    sections:list.map(r=>({heading:one ? '' : `${r.supplier} · #${r.invoice || ''}`,
      columns:[{label:'#', w:6}, {label:t('fileItem'), w:38, bold:true}, {label:t('fileQty'), w:9, align:'end'}, {label:t('unit'), w:14}, {label:t('rrUnitCost'), w:15, align:'end'}, {label:t('rrTotal'), w:18, align:'end'}],
      rows:r.lines.map((l, i)=>[String(i + 1), l.item, rrNum(l.qty, 3), fileUnit(l.unit), rrMoney(l.cost, r.currency), rrMoney(globalThis.RicottaReceipts.lineTotal(l, r.currency), r.currency)]),
      totals:[t('fileTotal'), '', '', '', '', rrMoney(globalThis.RicottaReceipts.totals(r).total, r.currency)]}))}, name);
}

/* A unit for files with its size first ("(×6) سیت"), so it reads the same in a PDF and in Excel. */
function fileUnit(label){ const m = rrUnitShow(label).match(/^(.*?)\s*(\([^)]*\))\s*$/); return m ? `${m[2]} ${m[1]}` : rrUnitShow(label); }

/* Files made into one ZIP: the day files are made as for a download, but kept instead of handed over. */
async function collectFiles(run){
  const out = [], de = deliverExcel, dp = deliverPdf;
  deliverExcel = async (bytes, name)=>{ out.push([safeFileName(name) + '.xlsx', bytes]); };
  deliverPdf = async (doc, name)=>{ out.push([safeFileName(name) + '.pdf', new Uint8Array(await (await brandedPdf(doc)).arrayBuffer())]); };
  try{ await run(); } finally{ deliverExcel = de; deliverPdf = dp; }
  return out;
}
/* Rico's photos (before, after, problem) of receipts and transfers, as files for a ZIP. */
async function photoFiles(list, kind){
  const out = [];
  for(const r of list){
    if(!r.photos?.length) continue;
    const res = await api(`${kind}/${r.id}/photos`, {quiet:true});
    const folder = safeFileName(kind === 'receipts' ? `${r.supplier} #${r.invoice || ''}` : `${r.from} to ${r.to} ${r.sentAt ? FILE_TIME.format(new Date(r.sentAt)).replace(':', '') : ''}`);
    let n = 0;
    for(const p of keepPhotoLinks(res.data?.photos || [])){
      try{ const b = await (await fetch(p.url)).arrayBuffer(); out.push([`${folder}/${p.kind}-${++n}.jpg`, new Uint8Array(b)]); }catch(_){}
    }
  }
  return out;
}
const dayOfR = r=> erbilDate(new Date(r.savedAt || r.sentAt || r.createdAt)), dayOfT = r=> r.forDay || erbilDate(new Date(r.sentAt || r.createdAt));
async function ricoPhotosZip(d){
  const recs = d.receipt ? (rr.data?.receipts || []).filter(r=>r.id === d.receipt) : d.transfer ? [] : (rr.data?.receipts || []).filter(r=>r.status !== 'draft' && dayOfR(r) === d.day);
  const moves = d.transfer ? (tf.data?.transfers || []).filter(r=>r.id === d.transfer) : d.receipt ? [] : (tf.data?.transfers || []).filter(r=>r.status !== 'draft' && dayOfT(r) === d.day);
  const files = [...await photoFiles(recs, 'receipts'), ...await photoFiles(moves, 'transfers')];
  if(!files.length){ toast(t('ricoFileNone'), 'warn'); return; }
  return deliverFile(new Blob([zipStore(files)], {type:'application/zip'}), `${t('ricoFilePhotos')} ${d.day || ''}.zip`.replace(/\s+\.zip$/, '.zip'));
}
/* Everything for a day or several: each day's PDF and Excel (receipts and transfers) and all the photos. */
async function ricoDaysZip(from, to){
  const files = [];
  for(let day = from; day <= to; day = (()=>{ const x = new Date(day + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })()){
    const recs = (rr.data?.receipts || []).filter(r=>r.status !== 'draft' && dayOfR(r) === day), moves = (tf.data?.transfers || []).filter(r=>r.status !== 'draft' && dayOfT(r) === day);
    if(!recs.length && !moves.length) continue;
    const docs = await collectFiles(async ()=>{ await dayExport(day, 'pdf'); await dayExport(day, 'excel'); });
    files.push(...docs.map(([n, b])=>[`${day}/${n}`, b]), ...(await photoFiles(recs, 'receipts')).map(([n, b])=>[`${day}/photos/${n}`, b]), ...(await photoFiles(moves, 'transfers')).map(([n, b])=>[`${day}/photos/${n}`, b]));
  }
  if(!files.length){ toast(t('ricoFileNone'), 'warn'); return; }
  return deliverFile(new Blob([zipStore(files)], {type:'application/zip'}), `Ricotta ${from}${to !== from ? ' to ' + to : ''}.zip`);
}

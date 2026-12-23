/* Quick drafts (Rozh, 2026-12-23). On a phone Receipts and Transfers only draft: one question at a time, big
   buttons, our own number keys, and the sum works itself out while you type. There is no Send on the phone.
   Everything a storage takes in a day goes in one draft, however many times it is opened. The computer lists
   these drafts on their own ("From your phone") and sends them.
   Waste and Staff meals are recorded the same way (kitchen-log on the server); on a computer they are a form
   beside the day's list.
   The questions open in a layer of their own over the app, so a refresh behind them never moves a key. */
const qdSvg = (p, s = 22)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const QD_I = {
  back:'<path d="m15 5-7 7 7 7"/>', x:'<path d="m6 6 12 12M18 6 6 18"/>', plus:'<path d="M12 5v14M5 12h14"/>', find:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  go:'<path d="m9 6 6 6-6 6"/>', del:'<path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5"/>', cam:'<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
  phone:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', bin:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  meal:'<path d="M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 3v18M17 21v-7M17 14c-2 0-3-2-3-5s1.3-6 3-6z"/>', pin:'<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.500 15.400 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>'
};
NAV_ICONS.waste = qdSvg(QD_I.bin); NAV_ICONS.meals = qdSvg(QD_I.meal);
const QD_REASONS = ['bad', 'expired', 'burnt', 'dropped', 'returned', 'other'];
/* A phone: narrow and touched with a finger. A narrow window on a computer keeps the computer's pages. */
const qdPhone = ()=> matchMedia('(max-width:699px)').matches && (navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches);
const qdNum = n=> rrNum(n, 3);
/* Names, numbers and words of different languages on one line, each kept whole. */
const qdMeta = parts=> parts.filter(Boolean).map(x=>'\u2068' + x + '\u2069').join(' · ');
const qdTime = iso=> formatIraqDateTime(new Date(iso), {hour:'numeric', minute:'2-digit'});
const qdDay = iso=> erbilDate(new Date(iso));
const qdMine = r=> r.source === 'phone' && r.status === 'draft' && r.by === state.account;

/* ---------- What each kind knows: its items, units, drafts ---------- */
const QD = {
  move:{
    list:()=>(tf.data?.transfers || []).filter(qdMine), find:id=>tfFind(id), store:()=>tf, items:()=>TF().itemsIn(tf.data.catalog, qd.from),
    save(r){ tfSaveSoon(r); }, keep:()=>tfKeep(), form:id=>{ tf.formId = id; },
    units:i=>TF().unitOptions(i).filter(o=>!o.unclear).map(o=>({id:o.name, name:o.name, factor:o.factor}))
  },
  receipt:{
    list:()=>(rr.data?.receipts || []).filter(qdMine), find:id=>rrFind(id), store:()=>rr, items:()=>rr.data.catalog.items,
    save(r){ rrSaveSoon(r); }, keep:()=>rrKeep(), form:id=>{ rr.formId = id; },
    units:i=>globalThis.RicottaReceipts.unitOptions(i).map(o=>({id:o.label, name:rrUnitShow(o.label), factor:o.factor}))
  },
  waste:{items:()=>klog.items, units:i=>TF().unitOptions(i).filter(o=>!o.unclear).map(o=>({id:o.name, name:o.name, factor:o.factor}))}
};
QD.meal = QD.waste;
let qd = null;   // the layer that is open: {kind, step, stack, id, item, unit, typed, ...}
const qdDraft = ()=> qd?.id ? QD[qd.kind].find(qd.id) : null;
const qdDone = r=> r.lines.filter(l=>l.item);
/* An amount reads in the page's own direction wherever it stands, also with a Kurdish unit in an English line. */
const qdIso = s=> (document.documentElement.dir === 'rtl' ? '\u2067' : '\u2066') + s + '\u2069';
const qdAmt = l=> qdIso(`${qdNum(l.qty)} ${rrUnitShow(l.unit)}`);

/* ---------- The tab on a phone ---------- */
const qdRow = (o)=>`<button type="button" class="qd-row${o.red ? ' red' : ''}" ${o.attr}>${o.icon ? `<span class="qd-ic">${o.icon}</span>` : ''}<span class="qd-t"><b dir="auto">${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>${o.end || qdSvg(QD_I.go, 17)}</button>`;
/* What Rico is doing with what was already sent, and what waits for a person: to look at, as before. */
function qdSent(list, row){
  const needs = list.filter(r=>r.status === 'review' || r.status === 'problem'), today = erbilDate(new Date());
  const rest = list.filter(r=>r.status !== 'draft' && !needs.includes(r) && r.status !== 'cancelled' && qdDay(r.sentAt || r.createdAt) === today);
  return `${needs.length ? `<div class="section-title">${esc(t('rrNeedsYou'))}</div><div class="rr-list rr-needs">${needs.map(row).join('')}</div>` : ''}
    ${rest.length ? `<div class="section-title">${esc(t('qdSentToday'))}</div><div class="rr-list">${rest.map(row).join('')}</div>` : ''}`;
}
const qdOnPc = list=>{ const n = list.filter(r=>r.status === 'draft' && r.by === state.account && r.source !== 'phone').length; return n ? `<p class="qd-note">${esc(t('qdOnPc')(n))}</p>` : ''; };
function qdLastAt(r){ return (r.lines || []).map(l=>l.at).filter(Boolean).sort().pop() || r.updatedAt || r.createdAt; }
function qdReceiptsPage(){
  const list = rr.data.receipts.filter(r=>!rrIsPractice(r)), mine = QD.receipt.list().filter(r=>!rrIsEmpty(r));
  return `<div class="qd-page">${rrOfflineNote(rr.copyAt)}
    <button type="button" class="qd-start" data-qd-new="receipt"><span class="qd-ic">${qdSvg(QD_I.plus, 24)}</span><span class="qd-t"><b>${esc(t('rrNewReceipt'))}</b><small>${esc(t('qdOnlyDraft'))}</small></span></button>
    ${mine.length ? `<div class="section-title">${esc(t('qdDrafts'))}</div><div class="qd-list">${mine.map(r=>qdRow({attr:`data-qd-open="receipt:${esc(r.id)}"`, title:r.supplier || t('rrNoSupplier'), sub:qdMeta([t('rrItemCount')(qdDone(r).length), rrMoney(qdTotal(r), r.currency), r.invoice ? '#' + r.invoice : ''])})).join('')}</div>` : ''}
    ${qdOnPc(list)}${qdSent(list, rrRow)}
    <button type="button" class="rr-to-history" data-to-history="receipts">${esc(t('rrSeeHistory'))}</button></div>`;
}
function qdTransfersPage(){
  const today = tfToday(), from = qdFrom(), zones = TF().zonesOf(tf.data.catalog).filter(z=>z !== from), mine = QD.move.list().filter(r=>qdDone(r).length);
  const now = mine.filter(r=>tfDraftDay(r) === today && r.from === from), old = mine.filter(r=>!now.includes(r));
  return `<div class="qd-page">${rrOfflineNote(tf.copyAt)}
    <div class="qd-ask"><h2>${esc(t('qdWhereTo'))}</h2><button type="button" class="qd-from" data-qd-from>${qdSvg(QD_I.pin, 16)}<span dir="auto">${esc(t('qdFrom')(from))}</span></button></div>
    <div class="qd-zones">${zones.map(z=>{ const d = now.find(r=>r.to === z), n = d ? qdDone(d).length : 0; return `<button type="button" class="qd-zone${n ? ' has' : ''}" data-qd-zone="${esc(z)}"><b dir="auto">${esc(z)}</b>${n ? `<small>${esc(t('rrItemCount')(n))}</small>` : ''}</button>`; }).join('')}</div>
    ${now.length ? `<p class="qd-note">${esc(t('qdOnlyDraft'))}</p>` : ''}
    ${old.length ? `<div class="section-title">${esc(t('qdEarlier'))}</div><div class="qd-list">${old.map(r=>qdRow({attr:`data-qd-open="move:${esc(r.id)}"`, title:tfRoute(r), sub:qdMeta([tfDayLabel(tfDraftDay(r)), t('rrItemCount')(qdDone(r).length)])})).join('')}</div>` : ''}
    ${qdOnPc(tf.data.transfers)}${qdSent(tf.data.transfers.filter(r=>!tfIsPractice(r)), tfRow)}
    <button type="button" class="rr-to-history" data-to-history="transfers">${esc(t('rrSeeHistory'))}</button></div>`;
}
function qdFrom(){ const z = TF().zonesOf(tf.data.catalog), was = lget('qdFrom:' + state.account); return z.includes(was) ? was : z.includes('Main Storage') ? 'Main Storage' : z[0]; }
function qdAttach(root = document){
  root.querySelectorAll('[data-qd-new]').forEach(b=>b.onclick = ()=>qdOpen(b.dataset.qdNew));
  root.querySelectorAll('[data-qd-zone]').forEach(b=>b.onclick = ()=>qdOpen('move', {to:b.dataset.qdZone, from:qdFrom()}));
  root.querySelectorAll('[data-qd-from]').forEach(b=>b.onclick = ()=>qdOpen('move', {step:'from', from:qdFrom()}));
  root.querySelectorAll('[data-qd-open]').forEach(b=>b.onclick = ()=>{ const [kind, id] = b.dataset.qdOpen.split(':'); const r = QD[kind].find(id); if(r) qdOpen(kind, {id, from:r.from, to:r.to, supplier:r.supplier, step:'list'}); });
  root.querySelectorAll('[data-rr-open]').forEach(b=>b.onclick = ()=>rrOpen(b.dataset.rrOpen));
  root.querySelectorAll('[data-tf-open]').forEach(b=>b.onclick = ()=>tfOpen(b.dataset.tfOpen));
}

/* ---------- The computer's part: phone drafts, on their own ---------- */
function qdFromPhone(drafts, row, kind){
  if(!drafts.length) return '';
  return `<section class="qd-mac" aria-label="${esc(t('qdFromPhone'))}"><div class="section-title rr-today-title"><span class="qd-mac-t">${qdSvg(QD_I.phone, 18)}${esc(t(kind === 'rr' ? 'qdReceiptsPhone' : 'qdTransfersPhone'))}</span>${rrOffline() ? '' : `<button type="button" class="rr-ctl rr-send-all" data-qd-sendall="${kind}">${esc(t('qdSendAll')(drafts.length))}</button>`}</div>
    <div class="rr-list">${drafts.map(row).join('')}</div></section>`;
}
function qdAttachMac(){
  document.querySelectorAll('[data-qd-sendall]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
    if(b.dataset.qdSendall === 'tf') return tfSendAllDrafts('phone');
    // One after another: each is checked, asks what it must ask, and stops the rest when it can't go.
    const list = QD.receipt.list().filter(r=>!rrIsEmpty(r)); let sent = 0;
    for(const r of list){ if(await rrSend(r, true) !== true) break; sent++; }
    if(sent) toast(t('tfSendAllDone')(sent), 'ok');
  }));
}

/* ---------- The layer ---------- */
function qdOpen(kind, o = {}){
  if(qd) qdClose(true);
  const zone = kind === 'waste' || kind === 'meal' ? lget('qdZone:' + state.account) : null;
  qd = {kind, account:state.account, id:null, from:'', to:'', supplier:'', currency:'IQD', stack:[], typed:'', mode:'all', zone, ...o, step:null, was:document.activeElement};
  if(kind === 'move' && qd.to && !qd.id) qd.id = qdSame()?.id || null;
  if(qd.id) QD[kind].form(qd.id);
  const el = document.createElement('div');
  el.className = 'qd'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  qd.el = el; document.body.append(el); document.documentElement.classList.add('qd-open');
  el.addEventListener('keydown', qdKeys);
  qdShow(o.step || (kind === 'receipt' ? 'photo' : kind === 'move' ? 'item' : zone && klog.zones.includes(zone) ? 'item' : 'zone'), 0);
  if(!reducedMotion()) el.animate([{transform:'translateY(100%)'}, {transform:'none'}], {duration:360, easing:'cubic-bezier(.32,.72,0,1)'});
}
function qdClose(now = false){
  const q = qd; if(!q) return;
  qd = null; document.documentElement.classList.remove('qd-open');
  clearTimeout(q.undoTimer);
  if(QD[q.kind].form) QD[q.kind].form(null);
  q.el.inert = true;
  if(now === true || reducedMotion()) q.el.remove();
  else {
    if(state.account === q.account) rrRepaintKeep();
    const a = q.el.animate([{transform:'none'}, {transform:'translateY(100%)'}], {duration:280, easing:'cubic-bezier(.32,.72,0,1)', fill:'forwards'});
    a.onfinish = ()=>q.el.remove(); setTimeout(()=>q.el.remove(), 500);
  }
  if(q.was?.isConnected) q.was.focus({preventScroll:true});
}
/* Signed out, or another account: whatever is open goes with it. */
function qdSync(){ if(qd && qd.account !== state.account) qdClose(true); }
/* The day's draft for this storage, so a second round adds to it. */
const qdSame = ()=> QD.move.list().find(r=>r.from === qd.from && r.to === qd.to && !r.yesterday && tfDraftDay(r) === tfToday()) || null;

const qdHead = (title, sub = '')=>`<div class="qd-q"><h2 tabindex="-1" dir="auto">${esc(title)}</h2>${sub}</div>`;
const qdSub = s=>`<p dir="auto">${esc(s)}</p>`;
const qdGo = (attr, label, more = '')=>`<button type="button" class="btn btn-primary qd-go" ${attr}>${more}<span dir="auto">${esc(label)}</span></button>`;
const qdAlt = (attr, label)=>`<button type="button" class="btn btn-ghost qd-alt" ${attr}><span>${esc(label)}</span></button>`;
const qdFind = label=>`<label class="qd-find">${qdSvg(QD_I.find, 20)}<input type="search" dir="auto" placeholder="${esc(label)}" aria-label="${esc(label)}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label>`;
const qdPad = extra=>`<div class="qd-pad" dir="ltr">${[1,2,3,4,5,6,7,8,9].map(n=>`<button type="button" class="qd-key" data-key="${n}">${n}</button>`).join('')}${extra ? `<button type="button" class="qd-key" data-key="${extra}"${extra === '.' ? ` aria-label="${esc(t('qdPoint'))}"` : ''}>${extra}</button>` : '<span></span>'}<button type="button" class="qd-key" data-key="0">0</button><button type="button" class="qd-key" data-key="del" aria-label="${esc(t('delete'))}">${qdSvg(QD_I.del, 26)}</button></div>`;
const qdBig = ()=>`<div class="qd-big"><div class="qd-num" aria-live="polite"></div><div class="qd-calc" aria-live="polite"></div></div>`;
const qdTitle = ()=> qd.kind === 'move' ? (qd.to ? t('qdTo')(qd.to) : viewLabel('transfers')) : qd.kind === 'receipt' ? qd.supplier || t('rrNewReceipt') : viewLabel(qd.kind === 'meal' ? 'meals' : 'waste');
const qdTotal = r=> globalThis.RicottaReceipts.totals(r).total;
const qdItemOf = name=> qd.kind === 'move' ? tfItem(name) : qd.kind === 'receipt' ? rrItem(name) : klog.items.find(i=>i.name === name);
const qdUnitNow = ()=> QD[qd.kind].units(qdItemOf(qd.item)).find(u=>u.id === qd.unit);

/* The number as it is typed: digits only, up to 3 decimals where a point is allowed. */
const qdValue = ()=> qd.typed === '' || qd.typed === '.' ? 0 : Number(qd.typed);
function qdType(k){
  let v = qd.typed; const inv = qd.step === 'invoice';
  if(k === 'del') v = v.slice(0, -1);
  else if(k === '.'){ if(!v.includes('.')) v = (v || '0') + '.'; }
  else {
    if(v === '0' && !inv) v = '';
    if(!v && /^0+$/.test(k) && !inv) v = k === '000' ? '' : '0';
    else if(v.includes('.') ? v.split('.')[1].length + k.length <= 3 : (v + k).length <= (inv ? 20 : 9)) v += k;
  }
  if(v === qd.typed) return;
  qd.typed = v; qdPaint(true);
}
function qdKeys(e){
  if(e.key === 'Escape'){ e.preventDefault(); qdBack(); return; }
  if(e.key === 'Tab'){
    const f = [...qd.el.querySelectorAll('.qd-s:not(.old) :is(button,input)')].filter(x=>!x.disabled && x.offsetParent); if(!f.length) return;
    if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f.at(-1).focus(); } else if(!e.shiftKey && document.activeElement === f.at(-1)){ e.preventDefault(); f[0].focus(); }
    return;
  }
  if(!qd.el.querySelector('.qd-s:not(.old) .qd-pad') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = rrDigits(e.key);
  if(/^\d$/.test(k)) qdType(k); else if((e.key === '.' || e.key === ',') && qd.el.querySelector('.qd-s:not(.old) [data-key="."]')) qdType('.');
  else if(e.key === 'Backspace') qdType('del');
  else if(e.key === 'Enter') qd.el.querySelector('.qd-s:not(.old) .qd-go:not([disabled])')?.click(); else return;
  e.preventDefault();
}

/* ---------- The questions ---------- */
const QD_S = {
  from(){ return qdHead(t('qdWhereFrom')) + `<div class="qd-body"><div class="qd-zones">${TF().zonesOf(tf.data.catalog).map(z=>`<button type="button" class="qd-zone${z === qd.from ? ' has' : ''}" data-from="${esc(z)}"><b dir="auto">${esc(z)}</b></button>`).join('')}</div></div>`; },
  zone(){
    const list = qd.kind === 'receipt' ? rr.data.catalog.zones : klog.zones, on = qd.kind === 'receipt' ? qdDraft()?.zone : qd.zone;
    return qdHead(t(qd.kind === 'receipt' ? 'qdGoesWhere' : 'qdWhereWas')) + `<div class="qd-body"><div class="qd-zones">${list.map(z=>`<button type="button" class="qd-zone${z === on ? ' has' : ''}" data-zone="${esc(z)}"><b dir="auto">${esc(z)}</b></button>`).join('')}</div></div>`;
  },
  photo(){
    return qdHead(t('qdPhotoQ'), qdSub(t(qd.kind === 'receipt' ? 'qdPhotoSub' : 'qdPhotoOurs'))) + `<div class="qd-body"><button type="button" class="qd-shoot" data-shoot>${qd.photo ? `<img src="data:image/jpeg;base64,${qd.photo}" alt="">` : `<i></i>${qdSvg(QD_I.cam, 34)}<span>${esc(t('qdTakePhoto'))}</span>`}</button></div>
      <div class="qd-foot">${qd.kind === 'receipt' ? (qd.photo ? qdGo('data-next="supplier"', t('qdNext')) : qdAlt('data-next="supplier"', t('qdSkip'))) : qdGo('data-savelog', t(qd.photo ? 'qdSave' : 'qdSaveNoPhoto'))}</div>`;
  },
  supplier(){ return qdHead(t('qdWho')) + qdFind(t('qdFindSupplier')) + '<div class="qd-body" data-results></div>'; },
  same(){
    const list = qdSupplierDrafts();
    return qdHead(t('qdSameQ'), qdSub(qd.supplier)) + `<div class="qd-body"><div class="qd-list">${list.map(r=>qdRow({attr:`data-same="${esc(r.id)}"`, title:t('qdAddToIt'), sub:qdMeta([rrWhen(r.createdAt), t('rrItemCount')(qdDone(r).length), r.invoice ? '#' + r.invoice : ''])})).join('')}${qdRow({attr:'data-same=""', title:t('rrNewReceipt')})}</div></div>`;
  },
  item(){
    const d = qdDraft(), n = d ? qdDone(d).length : 0;
    const sub = qd.kind === 'waste' || qd.kind === 'meal' ? `<button type="button" class="qd-from" data-next="zone">${qdSvg(QD_I.pin, 16)}<span dir="auto">${esc(t('qdFrom')(qd.zone))}</span></button>` : '';
    return qdHead(t({move:'qdWhatMove', receipt:'qdWhatBuy', waste:'qdWhatWaste', meal:'qdWhatEat'}[qd.kind]), sub) + qdFind(t('qdFindItem')) + '<div class="qd-body" data-results></div>'
      + (n ? `<div class="qd-foot">${qdAlt('data-next="list"', t('rrItemCount')(n))}${qdGo('data-finish', t('qdDone'))}</div>` : '');
  },
  amount(){
    const units = QD[qd.kind].units(qdItemOf(qd.item));
    const last = {move:qd.edit != null ? t('qdSave') : t('qdAddTo')(qd.to), receipt:t('qdNext'), waste:t('qdNext'), meal:t('qdSave')}[qd.kind];
    return qdHead(t('qdHowMuch'), qdSub(qd.item)) + qdBig() + '<div class="qd-hint"></div>'
      + (units.length > 1 ? `<div class="qd-seg" role="group" aria-label="${esc(t('rrUnit'))}">${units.map(u=>`<button type="button" data-unit="${esc(u.id)}"><bdi>${esc(u.name)}</bdi></button>`).join('')}</div>` : '')
      + qdPad('.') + `<div class="qd-foot">${qdGo('data-amount', last)}</div>`;
  },
  price(){
    const usd = qd.currency === 'USD', first = !qdDraft() || !qdDone(qdDraft()).some((l, i)=>i !== qd.edit);
    return qdHead(t('qdCost'), qdSub(`${qd.item} · ${qdIso(qdNum(qd.qty) + ' ' + (qdUnitNow()?.name || ''))}`)) + qdBig() + '<div class="qd-hint"></div>'
      + `<div class="qd-segs"><div class="qd-seg" role="group" aria-label="${esc(t('qdWhichPrice'))}"><button type="button" data-mode="all">${esc(t('qdAll'))}</button><button type="button" data-mode="each"><bdi>${esc(t('qdEach')(unitWordOf(qd.unit)))}</bdi></button></div>${first ? `<div class="qd-seg qd-cur" role="group" aria-label="${esc(t('rrCurrency'))}"><button type="button" data-money="IQD">IQD</button><button type="button" data-money="USD">$</button></div>` : ''}</div>`
      + qdPad(usd ? '.' : '000') + `<div class="qd-foot">${qdGo('data-price', t(qd.edit != null ? 'qdSave' : 'qdAddReceipt'))}</div>`;
  },
  rate(){ return qdHead(t('qdRate'), qdSub(t('qdRateSub'))) + qdBig() + '<div class="qd-hint"></div>' + qdPad('.') + `<div class="qd-foot">${qdGo('data-rate', t('qdNext'))}</div>`; },
  delivery(){ return qdHead(t('rrDelivery')) + qdBig() + qdPad('000') + `<div class="qd-foot">${qdGo('data-delivery-go', t('qdSave'))}</div>`; },
  invoice(){ return qdHead(t('qdInvoice'), qdSub(t('qdInvoiceSub'))) + qdBig() + qdPad('') + `<div class="qd-foot">${qdAlt('data-inv="0"', t('qdNoNumber'))}${qdGo('data-inv="1"', t('qdSave'))}</div>`; },
  why(){ return qdHead(t('qdWhy'), qdSub(`${qd.item} · ${qdIso(qdNum(qd.qty) + ' ' + (qdUnitNow()?.name || ''))}`)) + `<div class="qd-body"><div class="qd-list">${QD_REASONS.map(k=>qdRow({attr:`data-why="${k}"`, title:t('klWhy_' + k)})).join('')}</div></div>`; },
  list(){
    const d = qdDraft(); if(!d) return QD_S.item();
    const lines = d.lines.map((l, i)=>({l, i})).filter(x=>x.l.item), at = x=>x.l.at ? qdTime(x.l.at) : '', groups = [...new Set(lines.map(at))];
    const extra = qd.kind !== 'receipt' ? '' : `<h3 class="qd-gh">${esc(t('qdMore'))}</h3><div class="qd-list">${[
      ['data-next="invoice"', t('rrInvoice'), d.invoice || t('qdNotYet')], ['data-next="zone"', t('rrZone'), d.zone], ['data-listphoto', t('rpTitle'), d.paper ? t('rpAdded') : t('qdNotYet')],
      ...(d.currency === 'USD' ? [['data-next="rate"', t('rrRate'), d.rate ? qdNum(d.rate) : t('qdNotYet')]] : [['data-next="delivery"', t('rrDelivery'), d.delivery ? rrMoney(d.delivery, 'IQD') : t('qdNone')]])
    ].map(([attr, title, end])=>qdRow({attr, title, end:`<span class="qd-e soft"><bdi>${esc(end)}</bdi></span>`})).join('')}</div>`;
    return qdHead(t('rrItemCount')(lines.length), qdSub(qd.kind === 'move' ? t('qdOneDraft') : rrMoney(qdTotal(d), d.currency))) + `<div class="qd-body">${groups.map(g=>`${g ? `<h3 class="qd-gh">${esc(g)}</h3>` : ''}<div class="qd-list">${lines.filter(x=>at(x) === g).map(({l, i})=>qdRow({attr:`data-line="${i}"`, title:l.item, sub:l.cost ? rrMoney(l.cost, d.currency) + ' ' + t('qdForEach') : '', end:`<span class="qd-e">${esc(qdAmt(l))}</span>`})).join('')}</div>`).join('')}${extra}
      <button type="button" class="qd-bin" data-bin>${esc(t('qdDeleteDraft'))}</button></div><div class="qd-foot">${qdGo('data-next="item"', t('qdAddMore'), qdSvg(QD_I.plus, 20))}</div>`;
  },
  line(){
    const l = qdDraft()?.lines[qd.edit]; if(!l) return QD_S.list();
    return qdHead(l.item, qdSub(qdAmt(l) + (l.cost ? ' · ' + rrMoney(globalThis.RicottaReceipts.lineTotal(l, qdDraft().currency), qdDraft().currency) : ''))) + `<div class="qd-body"><div class="qd-list">${qdRow({attr:'data-change', title:t(qd.kind === 'receipt' ? 'qdChangeBoth' : 'qdChange')})}${qdRow({attr:'data-remove', red:true, title:t('qdRemove')})}</div></div>`;
  },
  saved(){
    const d = qdDraft(), k = qd.kind;
    const say = k === 'move' ? t('qdSavedMove')('\u2068' + qd.to + '\u2069', qdDone(d).length) : k === 'receipt' ? t('qdSavedReceipt')('\u2068' + d.supplier + '\u2069', qdDone(d).length) : t('qdSavedLog');
    return `<div class="qd-ok"><i>${qdSvg('<path stroke-width="2.6" pathLength="1" d="m5 12.5 4.5 4.500L19 7.500"/>', 44)}</i><h2 tabindex="-1">${esc(t('qdSaved'))}</h2><p>${esc(say)}</p></div><div class="qd-foot col">${qdGo('data-again', t({move:'qdAnotherZone', receipt:'qdAnotherReceipt', waste:'qdAnotherWaste', meal:'qdAnotherMeal'}[k]))}${qdAlt('data-close', t('qdFinish'))}</div>`;
  }
};
const unitWordOf = u=> qd.kind === 'receipt' ? globalThis.RicottaReceipts.unitWord(u) : u;
const qdSupplierDrafts = ()=> QD.receipt.list().filter(r=>r.supplier === qd.supplier && !r.invoice && qdDone(r).length && qdDay(r.createdAt) === erbilDate(new Date()));

/* One question slides over the last one; only the two moving pages are drawn, by transform alone. */
function qdShow(step, way = 1){
  if(!qd) return;
  const rtl = document.documentElement.dir === 'rtl' ? -1 : 1, old = qd.el.querySelector('.qd-s:not(.old)');
  qd.el.querySelector('.qd-undo')?.remove();
  qd.step = step;
  const s = document.createElement('section'); s.className = 'qd-s'; s.dataset.step = step;
  s.innerHTML = `${step === 'saved' ? '' : `<header class="qd-bar"><button type="button" class="qd-ib qd-bk" data-back aria-label="${esc(t('qdBackBtn'))}">${qdSvg(QD_I.back)}</button><span dir="auto">${esc(qdTitle())}</span><button type="button" class="qd-ib" data-close aria-label="${esc(t('close'))}">${qdSvg(QD_I.x, 20)}</button></header>`}${QD_S[step]()}`;
  if(old){ old.classList.add('old'); old.inert = true; }
  qd.el.append(s); qd.el.setAttribute('aria-label', qdTitle());
  qdWire(s); qdResults(s); qdPaint();
  const h = s.querySelector('h2'); if(h && document.activeElement?.closest?.('.qd, body')) h.focus({preventScroll:true});
  if(!old) return;
  if(reducedMotion() || !way){ old.remove(); return; }
  const o = {duration:340, easing:'cubic-bezier(.32,.72,0,1)', fill:'both'}, x = n=>`translate3d(${n * rtl}%,0,0)`;
  (way > 0 ? s : old).style.zIndex = 2;
  s.animate([{transform:x(way > 0 ? 100 : -28)}, {transform:'none'}], o).onfinish = e=>{ e.target.cancel?.(); s.style.zIndex = ''; };
  old.animate([{transform:'none'}, {transform:x(way > 0 ? -28 : 100)}], o).onfinish = ()=>old.remove();
  setTimeout(()=>old.remove(), 460);
}
function qdNext(step){ qd.stack.push(qd.step); qdShow(step, 1); }
function qdBack(){
  const p = qd.stack.pop();
  if(!p) return qdClose();
  if(p === 'list' || p === 'item'){ qd.edit = null; qd.typed = ''; }
  if(p === 'amount') qd.typed = qd.qty ? String(qd.qty) : '';
  qdShow(p, -1);
}
/* Back to a page already passed, without stepping through the ones between. */
function qdTo(step, way = -1){ const i = qd.stack.lastIndexOf(step); qd.stack = i >= 0 ? qd.stack.slice(0, i) : qd.stack.filter(s=>!['item', 'amount', 'price', 'line', 'list'].includes(s)); qdShow(step, way); }

/* What is usual comes first, so most answers are one tap; searching looks through everything. */
function qdUsualItems(){
  const all = QD[qd.kind].items();
  if(qd.kind === 'move'){
    const h = tf.data.catalog.history?.t || {}, n = i=>{ const v = h[i.name]?.r?.[qd.from + '>' + qd.to]; return v ? Number(v.n ?? v) || 0 : 0; };
    return qdUsualFirst(all, all.filter(i=>n(i) > 0).sort((a, b)=>n(b) - n(a)), t('qdUsualFor')(qd.to));
  }
  if(qd.kind === 'receipt'){
    const c = new Map(); for(const r of rr.data.receipts) if(r.supplier === qd.supplier && r.status !== 'cancelled') for(const l of r.lines) if(l.item) c.set(l.item, (c.get(l.item) || 0) + 1);
    const usual = all.filter(i=>c.has(i.name)).sort((a, b)=>c.get(b.name) - c.get(a.name));
    return qdUsualFirst(all, usual, t('qdUsualFrom')(qd.supplier));
  }
  const recent = klog.rows.filter(r=>r.kind === qd.kind).map(r=>r.item), order = [...new Set(recent)], here = all.filter(i=>i.zones.includes(qd.zone) && !order.includes(i.name));
  return {groups:[[t('qdRecent'), order.map(n=>all.find(i=>i.name === n)).filter(Boolean).slice(0, 12)], [t('qdInZone')(qd.zone), here.slice(0, 60)], [t('qdOthers'), all.filter(i=>!i.zones.includes(qd.zone) && !order.includes(i.name)).slice(0, 40)]]};
}
const qdUsualFirst = (all, usual, title)=> ({groups:[[title, usual.slice(0, 40)], [t(usual.length ? 'qdOthers' : 'qdItems'), all.filter(i=>!usual.includes(i)).slice(0, usual.length ? 30 : 60)]]});
function qdResults(root, q = ''){
  const box = root.querySelector('[data-results]'); if(!box) return;
  const S = globalThis.RicottaSearch, input = root.querySelector('.qd-find input');
  q = q.trim();
  if(qd.step === 'supplier'){
    const all = rrSupOrder(rr.data.catalog), hit = (q ? S.rank(all, q, n=>n) : all).slice(0, 60);
    box.innerHTML = hit.length ? `${q ? '' : `<h3 class="qd-gh">${esc(t('qdMostUsed'))}</h3>`}<div class="qd-list">${hit.map(n=>{ const l = rrSupLast(n); return qdRow({attr:`data-sup="${esc(n)}"`, title:n, sub:l ? t('qdLastReceipt')(formatIraqDateTime(new Date(l.sentAt || l.createdAt), {day:'numeric', month:'long'})) : ''}); }).join('')}</div>` : `<p class="qd-none">${esc(t('qdNoMatch'))}</p>`;
  } else {
    const groups = q ? [['', S.rank(QD[qd.kind].items(), q, i=>i.name).slice(0, 60)]] : qdUsualItems().groups, d = qdDraft();
    const list = hit=>`<div class="qd-list">${hit.map(i=>{
      const had = d ? d.lines.filter(l=>l.item === i.name) : [];
      return qdRow({attr:`data-item="${esc(i.name)}"`, title:i.name, sub:qdItemSub(i), end:had.length ? `<span class="qd-e">${esc(had.map(qdAmt).join(' + '))}</span>` : `<span class="qd-pl">${qdSvg(QD_I.plus, 17)}</span>`});
    }).join('')}</div>`;
    box.innerHTML = groups.filter(g=>g[1].length).map(g=>(g[0] ? `<h3 class="qd-gh" dir="auto">${esc(g[0])}</h3>` : '') + list(g[1])).join('') || `<p class="qd-none">${esc(t('qdNoMatch'))}</p>`;
  }
  box.scrollTop = 0;
  if(input) input.oninput = ()=>qdResults(root, input.value);
  box.querySelectorAll('[data-sup]').forEach(b=>b.onclick = ()=>{
    qd.supplier = b.dataset.sup; qd.id = null; const last = rrSupLast(qd.supplier); qd.currency = last?.currency || 'IQD'; qd.zone = last?.zone || 'Main Storage';
    qdNext(qdSupplierDrafts().length ? 'same' : 'item');
  });
  box.querySelectorAll('[data-item]').forEach(b=>b.onclick = ()=>qdPick(b.dataset.item));
}
function qdItemSub(i){
  if(qd.kind === 'move'){ const c = TF().inCounting(i, tfLeft(i, qd.from, null), true); return t('qdIn')(qdIso(qdNum(c.qty) + ' ' + c.unit), qd.from); }
  if(qd.kind === 'receipt'){ const l = qdLastPrice(i.name); return l ? t('qdLastPrice')(rrMoney(l.price, qd.currency), unitWordOf(l.unit)) : ''; }
  return '';
}
/* The last price paid for an item in this currency: in this unit, or in any unit it was bought in. */
function qdLastPrice(name, unit){
  const last = rr.data.last || {}, units = QD.receipt.units(rrItem(name));
  const own = units.filter(u=>!unit || u.id === unit).map(u=>({unit:u.id, price:last[`${name}|${u.id}|${qd.currency}`]})).find(x=>x.price > 0);
  if(own || !unit) return own || null;
  const v = globalThis.RicottaReceipts.stablePrice(rrItem(name), unit, qd.currency, units.map(u=>[name, u.id, qd.currency, last[`${name}|${u.id}|${qd.currency}`], '']));
  return v ? {unit, price:v} : null;
}
function qdPick(name){
  const i = qdItemOf(name); if(!i) return;
  const d = qdDraft(), at = qd.kind === 'receipt' && d ? d.lines.findIndex(l=>l.item === name) : -1;
  // An item already on this receipt is changed, not written twice.
  if(at >= 0){ qd.edit = at; return qdNext('line'); }
  const units = QD[qd.kind].units(i);
  qd.item = name; qd.edit = null; qd.typed = ''; qd.qty = 0; qd.mode = 'all';
  if(qd.kind === 'receipt'){
    const labels = Object.keys(rr.data.last || {}).filter(k=>k.startsWith(name + '|') && k.endsWith('|' + qd.currency)).map(k=>k.slice(name.length + 1, k.lastIndexOf('|')));
    qd.unit = globalThis.RicottaReceipts.defaultUnit(i, labels);
  } else {
    const was = d?.lines.filter(l=>l.item === name).pop()?.unit;
    qd.unit = units.some(u=>u.id === was) ? was : units[0]?.id;
  }
  if(!qd.unit){ toast(t('qdNoUnit'), 'error'); return; }
  qdNext('amount');
}

/* ---------- The number, worked out while it is typed ---------- */
function qdPaint(tick = false){
  const root = qd?.el.querySelector('.qd-s:not(.old)'), num = root?.querySelector('.qd-num'); if(!num) return;
  const v = qdValue(), calc = root.querySelector('.qd-calc'), hint = root.querySelector('.qd-hint'), step = qd.step;
  const say = (text, warn)=>{ calc.textContent = text; calc.classList.toggle('w', !!warn); };
  const shown = step === 'invoice' ? qd.typed || '0000' : qd.typed ? rrCommas(qd.typed) : '0';
  let after = '', ok = v > 0, chip = null;
  say('');
  if(step === 'amount'){
    const u = qdUnitNow(), i = qdItemOf(qd.item), base = v * (u?.factor || 1), first = QD[qd.kind].units(i)[0];
    after = u ? unitWordOf(u.id) : '';
    root.querySelectorAll('[data-unit]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.unit === qd.unit)));
    if(v > 99999){ ok = false; say(t('qdTooBig'), true); }
    else if(qd.kind === 'move'){
      const old = qd.edit != null ? qdDraft().lines[qd.edit] : null, oldBase = old ? old.qty * (QD.move.units(i).find(x=>x.id === old.unit)?.factor || 1) : 0;
      const left = tfLeft(i, qd.from, null) + oldBase, usual = TF().usualFor(tf.data.catalog, qd.item, qd.from, qd.to).stat, c = TF().inCounting(i, left, true);
      if(base > left + 1e-9){ ok = false; say(t('qdHasOnly')(qd.from, qdIso(qdNum(c.qty) + ' ' + c.unit)), true); }
      else if(v && u.factor !== first.factor) say(qdIso('= ' + qdNum(base / first.factor) + ' ' + first.name));
      if(usual && qd.edit == null){ const q = TF().inCounting(i, usual.q); if(usual.q <= left) chip = [t('qdUsual')(qdIso(qdNum(q.qty) + ' ' + q.unit)), ()=>{ qd.unit = q.unit; qd.typed = String(q.qty); }]; }
    } else if(v && u && u.factor !== 1) say(qdIso('= ' + qdNum(base) + ' ' + (i.base || '')));
  } else if(step === 'price'){
    const usd = qd.currency === 'USD'; after = usd ? '$' : 'IQD';
    root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.mode === qd.mode)));
    root.querySelectorAll('[data-money]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.money === qd.currency)));
    const c = qdCost(), word = unitWordOf(qd.unit);
    ok = !!c.cost;
    if(v && c.cost) say(qd.mode === 'all' ? t('qdEachIs')(rrMoney(c.cost, qd.currency), word) : t('qdAllIs')(rrMoney(globalThis.RicottaReceipts.lineTotal({qty:qd.qty, cost:c.cost}, qd.currency), qd.currency)));
    else if(v && c.error) say(t(c.error), true);
    const l = qdLastPrice(qd.item, qd.unit);
    if(l) chip = [t('qdLast')(rrMoney(l.price, qd.currency), word), ()=>{ qd.mode = 'each'; qd.typed = String(l.price); }];
  } else if(step === 'rate'){
    after = 'IQD'; const lim = rrLimits(); const last = rr.data.receipts.find(r=>r.currency === 'USD' && r.rate > 0)?.rate;
    if(v && (v < lim.rateMin || v > lim.rateMax)) say(t('qdRateOdd'), true);
    if(last) chip = [t('qdLastRate')(qdNum(last)), ()=>{ qd.typed = String(last); }];
  } else if(step === 'delivery'){ after = 'IQD'; ok = true; }
  else if(step === 'invoice') ok = /^\d{1,30}$/.test(qd.typed);
  num.classList.toggle('zero', !qd.typed); num.classList.toggle('long', shown.length > 8);
  num.innerHTML = `<span dir="ltr">${esc(shown)}</span>${after ? `<small dir="auto">${esc(after)}</small>` : ''}`;
  if(hint){ hint.innerHTML = chip ? `<button type="button" class="qd-chip"><bdi>${esc(chip[0])}</bdi></button>` : ''; if(chip) hint.firstChild.onclick = ()=>{ chip[1](); haptic?.(); qdPaint(true); }; }
  const go = root.querySelector('.qd-go'); if(go) go.disabled = !ok;
  if(tick && !reducedMotion()) num.firstChild.animate([{transform:'translateY(5px)', opacity:.4}, {transform:'none', opacity:1}], {duration:150, easing:'ease-out'});
}
/* What one unit costs: worked out from the whole price, exactly as the receipt will add it up. */
function qdCost(){
  const v = qdValue();
  if(!(v > 0)) return {};
  if(qd.mode === 'all') return rrCostFromTotal(qd.typed, qd.qty, qd.currency);
  return v < 1e10 && Number(v.toFixed(3)) === v ? {cost:v} : {error:'rrMathAmount'};
}

/* ---------- Saving ---------- */
function qdRecord(){
  const at = new Date().toISOString(), base = {id:crypto.randomUUID(), by:state.account, source:'phone', status:'draft', lines:[], warnings:[], log:[], photos:[], version:0, createdAt:at};
  const r = qd.kind === 'move' ? {...base, from:qd.from, to:qd.to, yesterday:false, dayPickedOn:null}
    : {...base, supplier:qd.supplier, invoice:'', zone:qd.zone || 'Main Storage', currency:qd.currency, rate:null, delivery:null, total:null};
  (qd.kind === 'move' ? tf.data.transfers : rr.data.receipts).unshift(r);
  qd.id = r.id; QD[qd.kind].form(r.id);
  return r;
}
async function qdPhotoUp(){
  const r = qdDraft(), photo = qd.photo; if(!r || !photo) return;
  qd.photo = null;
  const ok = await rrPaperPut(r, {photo, expectedPaperAt:r.paperAt ?? null});
  if(qd?.id !== r.id) return;
  if(!ok) qd.photo = photo; else if(qd.step === 'list') qdShow('list', 0);   // not sent: it goes with the next item
}
function qdPut(line){
  const k = QD[qd.kind], r = qdDraft() || qdRecord();
  if(qd.edit != null){
    Object.assign(r.lines[qd.edit], line); delete r.lines[qd.edit].stableCost; k.save(r); qd.edit = null; qd.typed = '';
    return qdTo('list');
  }
  if(qdDone(r).length >= 120){ toast(t('qdFull'), 'warn'); return; }
  const l = {...line, at:new Date().toISOString()};
  if(qd.kind === 'receipt') r.currency = qd.currency;
  r.lines.push(l); k.save(r); haptic?.();
  if(qd.photo) qdPhotoUp();
  qd.typed = '';
  qdTo('item');
  qdUndo(`${l.item}, ${qdAmt(l)}`, ()=>{ const now = qdDraft(); if(!now) return; now.lines = now.lines.filter(x=>x !== l && !(x.at === l.at && x.item === l.item)); if(qdDone(now).length || now.paper) k.save(now); else qdDrop(now); qdShow('item', 0); });
}
/* A draft with nothing left in it goes, here and on the server. */
function qdDrop(r){
  const move = qd.kind === 'move';
  clearTimeout(QD[qd.kind].store().saveTimer);
  if(move) tf.data.transfers = tf.data.transfers.filter(x=>x.id !== r.id); else rr.data.receipts = rr.data.receipts.filter(x=>x.id !== r.id);
  QD[qd.kind].keep(); qd.id = null; QD[qd.kind].form(null);
  rrOneAtATime(r.id, async()=>{ if(r.version) await api((move ? 'transfers/' : 'receipts/') + r.id, {method:'DELETE'}); });
}
function qdUndo(text, fn){
  qd.el.querySelector('.qd-undo')?.remove(); clearTimeout(qd.undoTimer);
  const d = document.createElement('div'), s = qd.el.querySelector('.qd-s:not(.old)'); d.className = 'qd-undo'; d.setAttribute('role', 'status');
  d.innerHTML = `<span dir="auto">${esc(text)}</span><button type="button">${esc(t('undo'))}</button>`;
  d.lastChild.onclick = ()=>{ d.remove(); fn(); };
  s.append(d); qd.undoTimer = setTimeout(()=>d.remove(), 4000);
}
function qdFinish(){
  const r = qdDraft();
  if(qd.kind === 'receipt'){
    if(r.currency === 'USD' && !(r.rate > 0)){ qd.typed = ''; qd.finishing = true; return qdNext('rate'); }
    if(!r.invoice){ qd.typed = ''; qd.finishing = true; return qdNext('invoice'); }
  }
  qd.finishing = false; qdNext('saved'); haptic?.('success');
}
function qdWire(root){
  const on = (q, fn)=>root.querySelectorAll(q).forEach(b=>b.onclick = ()=>fn(b)), k = QD[qd.kind];
  on('[data-back]', qdBack); on('[data-close]', ()=>qdClose());
  // Keys answer the moment the finger lands, like the iPhone's own.
  root.querySelectorAll('[data-key]').forEach(b=>{ b.onpointerdown = e=>{ if(e.button) return; b.dataset.hit = '1'; qdType(b.dataset.key); haptic?.(); }; b.onclick = ()=>{ if(b.dataset.hit){ delete b.dataset.hit; return; } qdType(b.dataset.key); }; });
  on('[data-next]', b=>{
    const s = b.dataset.next, r = qdDraft();
    qd.typed = s === 'invoice' ? r?.invoice || '' : s === 'rate' ? (r?.rate ? String(r.rate) : '') : s === 'delivery' ? (r?.delivery ? String(r.delivery) : '') : '';
    qd.finishing = false; if(s === 'item' && qd.step === 'list') return qdTo('item', 1); qdNext(s);
  });
  on('[data-from]', b=>{ lset('qdFrom:' + state.account, b.dataset.from); qdClose(); });
  on('[data-zone]', b=>{
    if(qd.kind === 'receipt'){ const r = qdDraft(); r.zone = b.dataset.zone; k.save(r); return qdBack(); }
    qd.zone = b.dataset.zone; lset('qdZone:' + state.account, qd.zone);
    if(qd.stack.includes('item')) qdTo('item'); else { qd.stack = []; qdShow('item', 1); }
  });
  on('[data-shoot]', async()=>{ const p = await rrPaperFile(true); if(!p || !qd) return; qd.photo = p; qdShow(qd.step, 0); });
  on('[data-listphoto]', async()=>{ const p = await rrPaperFile(true); if(!p || !qd) return; qd.photo = p; qdPhotoUp(); });
  on('[data-same]', b=>{ qd.id = b.dataset.same || null; if(qd.id){ QD.receipt.form(qd.id); const r = qdDraft(); qd.currency = r.currency; } qdNext('item'); });
  on('[data-unit]', b=>{ qd.unit = b.dataset.unit; qdPaint(); });
  on('[data-mode]', b=>{ qd.mode = b.dataset.mode; qdPaint(); });
  on('[data-money]', b=>{ if(qd.currency === b.dataset.money) return; qd.currency = b.dataset.money; qd.typed = ''; qdShow('price', 0); });
  on('[data-amount]', ()=>{
    qd.qty = qdValue();
    if(qd.kind === 'move') return qdPut({item:qd.item, unit:qd.unit, qty:qd.qty});
    if(qd.kind === 'meal') return qdSaveLog();
    qd.typed = qd.kind === 'receipt' && qd.edit != null && qdDraft().lines[qd.edit].cost && qd.unit === qdDraft().lines[qd.edit].unit ? (qd.mode = 'each', String(qdDraft().lines[qd.edit].cost)) : '';
    qdNext(qd.kind === 'receipt' ? 'price' : 'why');
  });
  on('[data-price]', ()=>{ const c = qdCost(); if(c.cost) qdPut({item:qd.item, unit:qd.unit, qty:qd.qty, cost:c.cost}); });
  on('[data-rate]', ()=>{ const r = qdDraft(); r.rate = qdValue(); k.save(r); if(qd.finishing){ qd.stack.pop(); qd.step = 'item'; qdFinish(); } else qdBack(); });
  on('[data-delivery-go]', ()=>{ const r = qdDraft(); r.delivery = qdValue() || null; r.deliveryOn = r.delivery != null; k.save(r); qdBack(); });
  on('[data-inv]', b=>{
    const r = qdDraft(); if(b.dataset.inv === '1') r.invoice = qd.typed; else if(!qd.finishing) r.invoice = '';
    k.save(r); qd.typed = '';
    if(qd.finishing){ qd.finishing = false; qdNext('saved'); haptic?.('success'); } else qdBack();
  });
  on('[data-why]', b=>{ qd.reason = b.dataset.why; qdNext('photo'); });
  on('[data-savelog]', ()=>qdSaveLog());
  on('[data-finish]', qdFinish);
  on('[data-line]', b=>{ qd.edit = +b.dataset.line; qdNext('line'); });
  on('[data-change]', ()=>{ const l = qdDraft().lines[qd.edit]; Object.assign(qd, {item:l.item, unit:l.unit, qty:l.qty, typed:String(l.qty), mode:'all'}); qdNext('amount'); });
  on('[data-remove]', ()=>{ const r = qdDraft(); r.lines.splice(qd.edit, 1); qd.edit = null; if(qdDone(r).length) k.save(r); else qdDrop(r); qdTo(qd.id ? 'list' : 'item'); });
  on('[data-bin]', async()=>{ if(!await showConfirm(esc(t('qdDeleteAsk')), {okLabel:t('delete'), okClass:'btn-danger'}) || !qd) return; qdDrop(qdDraft()); qdClose(); });
  on('[data-again]', ()=>{ const kind = qd.kind; if(kind === 'move') return qdClose(); qdClose(true); qdOpen(kind); });
}

/* See all in History: on the phone's lists and the computer's alike (2026-12-24: the phone's did nothing). */
document.addEventListener('click', e=>{
  const b = e.target.closest?.('[data-to-history]');
  if(b){ state.histMode = b.dataset.toHistory; goView('history'); }
});

/* ---------- Waste and Staff meals ---------- */
const klog = {rows:[], items:[], zones:[], at:null, loaded:false, loading:false, failed:false, today:null, account:null, form:{}};
const klKey = ()=>'kitchenQueue:' + state.account;
const klQueue = ()=> lget(klKey()) || [];
async function klLoad(quiet = false){
  if(klog.loading) return;
  if(klog.account !== state.account){ Object.assign(klog, {rows:[], loaded:false, failed:false, account:state.account, form:{}}); const c = lget('kitchenItems'); if(c?.items) Object.assign(klog, {items:c.items, zones:c.zones, at:c.at}); }
  klog.loading = true;
  const who = state.account, r = await api('kitchen-log' + (klog.items.length && klog.at ? '?at=' + encodeURIComponent(klog.at) : ''), {quiet:quiet || klog.items.length > 0});
  klog.loading = false;
  if(who !== state.account || r.stale) return;
  if(r.ok && Array.isArray(r.data?.rows)){
    klog.rows = r.data.rows; klog.today = r.data.today; klog.loaded = true; klog.failed = false;
    if(r.data.items){ klog.items = r.data.items; klog.zones = r.data.zones; klog.at = r.data.at; lset('kitchenItems', {items:klog.items, zones:klog.zones, at:klog.at}); }
    klFlush();
  } else klog.failed = true;   // the page asks again when it opens or the connection is back, never by itself
  if(['waste', 'meals'].includes(state.view) && !document.activeElement?.closest?.('.kl-form')) rrRepaintKeep();
}
/* Written with no connection: kept on this device and saved, once each, when there is one. */
async function klFlush(){
  if(klog.flushing || !navigator.onLine) return;
  klog.flushing = true;
  const who = state.account;
  try{
    for(const b of klQueue()){
      const r = await api('kitchen-log', {method:'POST', body:b, quiet:true});
      if(who !== state.account || r.status === 0 || r.status >= 500 || r.stale) break;
      lset(klKey(), klQueue().filter(x=>x.id !== b.id));
      if(r.ok){ klog.rows = [r.data, ...klog.rows.filter(x=>x.id !== b.id)]; } else toast(t('klNotSaved')(b.item), 'error');
    }
  } finally { klog.flushing = false; }
}
addEventListener('online', ()=>{ if(klQueue().length) klFlush(); });
async function klSave(b){
  const body = {id:crypto.randomUUID(), at:new Date().toISOString(), ...b};
  const r = navigator.onLine ? await api('kitchen-log', {method:'POST', body, quiet:true}) : {ok:false, status:0};
  if(r.ok){ klog.rows = [r.data, ...klog.rows.filter(x=>x.id !== body.id)]; return true; }
  if(r.status === 0 || r.status >= 500){
    if(lset(klKey(), [...klQueue(), body]) || lset(klKey(), [...klQueue(), {...body, photo:undefined}])){ toast(t('klKept'), 'warn'); return true; }
  }
  toast(t('saveFailed'), 'error');
  return false;
}
async function qdSaveLog(){
  if(qd.saving) return; qd.saving = true;
  const q = qd, btn = qd.el.querySelector('.qd-s:not(.old) .qd-go'); if(btn) btn.disabled = true;
  const ok = await klSave({kind:q.kind, item:q.item, qty:q.qty, unit:q.unit, zone:q.zone, ...(q.kind === 'waste' ? {reason:q.reason, photo:q.photo || undefined} : {})});
  q.saving = false; if(qd !== q) return;
  if(!ok){ if(btn) btn.disabled = false; return; }
  q.stack = []; qdNext('saved'); haptic?.('success');
}
const klAllRows = kind=>[...klQueue().filter(b=>b.kind === kind).map(b=>({...b, by:state.account, day:qdDay(b.at), waiting:true})).reverse(), ...klog.rows.filter(r=>r.kind === kind)];
function klListHtml(kind){
  const rows = klAllRows(kind), today = erbilDate(new Date()), days = [...new Set([today, ...rows.map(r=>r.day)])];
  return days.map(d=>{
    const list = rows.filter(r=>r.day === d), cost = list.reduce((n, r)=>n + (r.cost || 0), 0);
    if(!list.length) return `<div class="section-title kl-day"><span>${esc(t('rrToday'))}</span></div><p class="qd-none">${esc(t(kind === 'waste' ? 'klNoWaste' : 'klNoMeals'))}</p>`;
    return `<div class="section-title kl-day"><span>${esc(d === today ? t('rrToday') : tfDayLabel(d))}</span>${cost ? `<small>${esc(t('klAbout')(rrMoney(cost, 'IQD')))}</small>` : ''}</div><div class="qd-list">${list.map(r=>{
      const can = isRozha() || (r.by === state.account && r.day === today);
      return `<div class="qd-row kl-row">${r.photo && typeof r.photo === 'string' && r.photo.startsWith('http') || String(r.photo || '').startsWith('data:') ? `<button type="button" class="kl-pic" data-kl-photo="${esc(r.id)}" aria-label="${esc(t('rpTitle'))}"><img src="${esc(r.photo)}" alt="" loading="lazy"></button>` : `<span class="qd-ic">${kind === 'waste' ? qdSvg(QD_I.bin, 20) : qdSvg(QD_I.meal, 20)}</span>`}<span class="qd-t"><b dir="auto">${esc(r.item)}</b><small>${esc(qdMeta([r.reason ? t('klWhy_' + r.reason) : '', r.zone, qdTime(r.at), accountLabel(r.by) || '', r.waiting ? t('klWaiting') : '']))}</small></span><span class="qd-e">${esc(qdAmt(r))}${r.cost ? `<small>${esc(rrMoney(r.cost, 'IQD'))}</small>` : ''}</span>${can && r.state !== 'sent' ? `<button type="button" class="kl-x" data-kl-del="${esc(r.id)}" aria-label="${esc(t('delete') + ' ' + r.item)}">${qdSvg(QD_I.x, 15)}</button>` : ''}</div>`; }).join('')}</div>`;
  }).join('');
}
function renderKitchenLog(kind){
  if(klog.account !== state.account || (!klog.loaded && !klog.failed)) klLoad(true);
  if(!klog.items.length) return klog.failed ? emptyState(t('loadFailed')) : loadingLines(4);
  const waste = kind === 'waste', note = `<p class="qd-note">${esc(t('klNote'))}</p>`;
  if(qdPhone()) return `<div class="qd-page"><button type="button" class="qd-start" data-qd-new="${kind}"><span class="qd-ic">${qdSvg(QD_I.plus, 24)}</span><span class="qd-t"><b>${esc(t(waste ? 'klRecordWaste' : 'klRecordMeal'))}</b><small>${esc(t('klOneByOne'))}</small></span></button>${klListHtml(kind)}${note}</div>`;
  const f = klog.form[kind] ||= {item:'', unit:'', qty:'', zone:lget('qdZone:' + state.account) || '', reason:'', photo:null}, i = klog.items.find(x=>x.name === f.item), units = i ? QD.waste.units(i) : [];
  return `<div class="kl-page"><form class="kl-form form-card" data-kl="${kind}" novalidate>
      <div class="rr-field"><label class="rr-label" for="klItem">${esc(t('rrItem'))}</label>${rrCombo('klItem', f.item, t('qdFindItem'))}</div>
      <div class="kl-two"><div class="rr-field"><label class="rr-label" for="klQty">${esc(t('qdHowMuch'))}</label><input id="klQty" class="rr-input rr-n" inputmode="decimal" autocomplete="off" dir="ltr" value="${esc(f.qty)}" placeholder="0"></div>
      <div class="rr-field"><span class="rr-label">${esc(t('rrUnit'))}</span><div class="qd-seg" role="group" aria-label="${esc(t('rrUnit'))}">${units.length ? units.map(u=>`<button type="button" data-kl-unit="${esc(u.id)}" aria-pressed="${f.unit === u.id}"><bdi>${esc(u.name)}</bdi></button>`).join('') : `<button type="button" disabled>${esc(t('klPickItem'))}</button>`}</div></div></div>
      <div class="rr-field"><label class="rr-label" for="klZone">${esc(t('qdWhereWas'))}</label><select id="klZone" class="rr-input"><option value="" ${f.zone ? '' : 'selected'} disabled>${esc(t('klPickZone'))}</option>${klog.zones.map(z=>`<option ${z === f.zone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div>
      ${waste ? `<div class="rr-field"><span class="rr-label">${esc(t('qdWhy'))}</span><div class="kl-chips" role="group" aria-label="${esc(t('qdWhy'))}">${QD_REASONS.map(k=>`<button type="button" class="kl-chip" data-kl-why="${k}" aria-pressed="${f.reason === k}">${esc(t('klWhy_' + k))}</button>`).join('')}</div></div>
      <button type="button" class="btn btn-ghost kl-photo" data-kl-add>${f.photo ? `<img src="data:image/jpeg;base64,${f.photo}" alt="">` : qdSvg(QD_I.cam, 19)}<span>${esc(t(f.photo ? 'klChangePhoto' : 'klAddPhoto'))}</span></button>` : ''}
      <button type="submit" class="btn btn-primary kl-save">${esc(t(waste ? 'klRecordWaste' : 'klRecordMeal'))}</button>${note}</form>
    <div class="kl-list">${klListHtml(kind)}</div></div>`;
}
function attachKitchenLog(kind){
  qdAttach();
  document.querySelectorAll('[data-kl-photo]').forEach(b=>b.onclick = ()=>{ const r = klog.rows.find(x=>x.id === b.dataset.klPhoto); if(r) showAlert(`<img class="kl-big" src="${esc(r.photo)}" alt="${esc(r.item)}">`, {title:r.item}); });
  document.querySelectorAll('[data-kl-del]').forEach(b=>b.onclick = async()=>{
    const id = b.dataset.klDel, r = klAllRows(kind).find(x=>x.id === id);
    if(!r || !await showConfirm(esc(t('klDeleteAsk')(r.item)), {okLabel:t('delete'), okClass:'btn-danger'})) return;
    if(r.waiting) lset(klKey(), klQueue().filter(x=>x.id !== id));
    else { const res = await api('kitchen-log/' + id, {method:'DELETE'}); if(!res.ok){ toast(t('saveFailed'), 'error'); return; } klog.rows = klog.rows.filter(x=>x.id !== id); }
    rrRepaintKeep();
  });
  const form = document.querySelector('.kl-form'); if(!form) return;
  const f = klog.form[kind], again = ()=>rrRepaintKeepFocus();
  rrComboBind(document.getElementById('klItem'), klog.items.map(i=>i.name), v=>{ f.item = v; const u = QD.waste.units(klog.items.find(i=>i.name === v) || {}); f.unit = u[0]?.id || ''; again(); document.getElementById('klQty')?.focus(); });
  const q = document.getElementById('klQty'); q.oninput = ()=>{ f.n = rrOnlyNum(q, true); f.qty = q.value; };
  document.getElementById('klZone').onchange = e=>{ f.zone = e.target.value; lset('qdZone:' + state.account, f.zone); };
  form.querySelectorAll('[data-kl-unit]').forEach(b=>b.onclick = ()=>{ f.unit = b.dataset.klUnit; form.querySelectorAll('[data-kl-unit]').forEach(x=>x.setAttribute('aria-pressed', String(x === b))); });
  form.querySelectorAll('[data-kl-why]').forEach(b=>b.onclick = ()=>{ f.reason = b.dataset.klWhy; form.querySelectorAll('[data-kl-why]').forEach(x=>x.setAttribute('aria-pressed', String(x === b))); });
  form.querySelector('[data-kl-add]')?.addEventListener('click', async()=>{ const p = await rrPaperFile(false); if(p){ f.photo = p; again(); } });
  form.onsubmit = e=>{
    e.preventDefault();
    const miss = !f.item ? 'klItem' : !(f.n > 0) ? 'klQty' : !f.zone ? 'klZone' : kind === 'waste' && !f.reason ? 'why' : null;
    if(miss){ toast(t({klItem:'klPickItem', klQty:'klNeedAmount', klZone:'klPickZone', why:'klNeedWhy'}[miss]), 'warn'); (miss === 'why' ? form.querySelector('[data-kl-why]') : document.getElementById(miss)).focus(); return; }
    withBusy(form.querySelector('.kl-save'), async()=>{
      if(!await klSave({kind, item:f.item, qty:f.n, unit:f.unit, zone:f.zone, ...(kind === 'waste' ? {reason:f.reason, photo:f.photo || undefined} : {})})) return;
      klog.form[kind] = {item:'', unit:'', qty:'', zone:f.zone, reason:'', photo:null};
      toast(t('qdSaved'), 'ok'); rrRepaintKeep(); document.getElementById('klItem')?.focus();
    });
  };
}

/* Stock (read only): how much of each item is in Main Storage in Ricotta Restaurant, as Rico last read
   it. Hovering an item (a computer) shows when it was last bought and last moved; Details shows its
   usage (recipe) unit, buying format and counting format. Nothing can be changed here: items and units
   are edited in Ricotta Restaurant. Excel, PDF and Numbers (a CSV that Numbers and Excel open) download
   the list (one Export button). Depends on: state, t, esc, api, render, toast, canDo, openKitchenSheet,
   formatIraqDateTime, timeAgo, brandedWorkbook, deliverExcel, deliverPdf, deliverFile, safeFileName, fileDay, fileStamp. */
const stk = {data:null, loading:false, failed:false, sort:'name', tab:'stock', generation:0};
function stockReset(){
  clearTimeout(stk.tipTimer);
  document.getElementById('stkTip')?.remove();
  levelsReset();
  Object.assign(stk, {data:null, loading:false, failed:false, tab:'stock', generation:stk.generation + 1});
}
async function stockLoad(){
  if(stk.loading) return;
  stk.loading = true;
  const generation = stk.generation, r = await apiCached('stock', {quiet:true});   // offline: the copy kept on this phone
  if(generation !== stk.generation) return;
  stk.loading = false;
  if(r.stale) return;
  if(r.ok) offlineRead('stock', r.cachedAt || Date.now(), !!r.cachedAt);
  if(r.ok && Array.isArray(r.data?.items)){ stk.data = r.data; stk.failed = false; } else if(!stk.data) stk.failed = true;
  if(state.view === 'stock') render();
}
const stkNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
/* The amount in its counting unit (12 کارتۆن), with the usage unit beside it when they differ. */
function stkAmount(i){
  const f = Number(i.count?.factor) || 1, unit = i.count?.name || i.base;
  return {main:stkNum(i.main / f) + ' ' + unit, base:i.main > 0 && i.count && f !== 1 ? stkNum(i.main) + ' ' + i.base : ''};
}
const stkLine = i=>{ const a = stkAmount(i); return a.main + (a.base ? ' (' + a.base + ')' : ''); };
function stkWhen(at){ return at ? formatIraqDateTime(at, {day:'numeric', month:'short'}) : ''; }
function stkBoughtLine(b){ return b ? t('stockBoughtLine')(stkWhen(b.at), b.supplier || '', stkNum(b.qty) + ' ' + (b.unit || '')) : t('stockNotIn60'); }
const stkPurchaseDay = p=>p?.day ? stkWhen(p.day + 'T12:00:00+03:00') : '';
function stkMovedLine(m){ return m ? t('stockMovedLine')(stkWhen(m.at), m.to || '', stkNum(m.qty) + ' ' + (m.unit || '')) : t('stockNotIn60'); }
const stkFormatters = new Map();
function stkMoney(n){
  const locale = state.lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-IQ', digits = n > 0 && n < 1 ? 3 : 0;
  const key = locale + digits;
  if(!stkFormatters.has(key)) stkFormatters.set(key, new Intl.NumberFormat(locale, {style:'currency', currency:'IQD', maximumFractionDigits:digits, minimumFractionDigits:0}));
  return stkFormatters.get(key).format(n);
}
const stkValue = i=>Number.isFinite(i.price?.perBase * i.main) && i.price.perBase > 0 ? i.price.perBase * Math.max(i.main, 0) : null;
/* The stock list's read time, or a later read that found nothing changed (stockSeenAt in app.js). */
const stkAt = ()=>stk.data?.at ? stockSeenAt(stk.data.at) : null;
const stkRead = at=>at ? formatIraqDateTime(at, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}) : t('stockNotSet');
function stkPriceRows(i, row){
  const p = i.price;
  if(!p) return row(t('stockLastPrice'), t('stockPriceMissing'));
  const purchased = [stkPurchaseDay(p), p.supplier].filter(Boolean).join(' · ');
  const formats = globalThis.RicottaTransfers.unitOptions(i).filter(u=>!u.unclear);
  const amounts = p.perBase > 0 ? formats.map(u=>row('1 ' + u.name, stkMoney(p.perBase * u.factor))).join('') : '';
  return row(t('stockPricePurchase'), purchased || t('stockNotSet')) +
    (p.cost > 0 ? row(t('stockLastPrice'), stkMoney(p.cost) + ' / ' + (p.unit || i.base)) : '') +
    amounts + (stkValue(i) === null ? '' : row(t('stockItemValue'), stkMoney(stkValue(i))));
}
/* Which stock items an ordering item uses: the stock name with the ordering names it belongs to. */
const ICON_LINKED = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13.500a4.500 4.500 0 0 0 6.600.4l2.700-2.700a4.500 4.500 0 0 0-6.400-6.400l-1.300 1.300"/><path d="M14 10.500a4.500 4.500 0 0 0-6.600-.4l-2.700 2.700a4.500 4.500 0 0 0 6.400 6.400l1.300-1.300"/></svg>';
function stkLinks(){
  const m = new Map();
  for(const x of state.items) for(const n of itemLinks(x)) m.set(n, [...(m.get(n) || []), x.name]);
  return m;
}
function stkItems(){
  const q = foldText(String(state.catalogQuery || '').trim());
  const list = (stk.data?.items || []).filter(i=>!q || foldText(i.name).includes(q));
  const by = stk.sort === 'low' ? (a, b)=>a.main / (Number(a.count?.factor) || 1) - b.main / (Number(b.count?.factor) || 1) || a.name.localeCompare(b.name) : (a, b)=>a.name.localeCompare(b.name);
  return list.sort(by);
}
function renderStock(){ return renderStockTabs() + (stockTab() === 'stock' ? renderStockList() : renderPrices()); }
function renderStockList(){
  if(!stk.data && !stk.loading && !stk.failed) stockLoad();   // after a failure: again when the page opens or the connection is back
  if(!stk.data) return stk.failed ? emptyState(t('loadFailed')) : loadingLines(6);
  const all = stk.data.items, empty = all.filter(i=>i.main <= 0).length, list = stkItems();
  let priced = 0, missing = 0, estimate = 0;
  for(const i of all){
    if(i.main <= 0) continue;
    const value = stkValue(i);
    if(value === null) missing++;
    else { priced++; estimate += value; }
  }
  // One line per item, like Ricotta Restaurant's Stock page: a dot (green: some left, red: none), the
  // name, and the amount in its counting unit with the usage unit under it. A row opens its details.
  const links = stkLinks(), mark = `<i class="stk-link" title="${esc(t('stockLinked'))}">${ICON_LINKED}</i>`;
  const rows = list.map(i=>{
    const none = i.main <= 0, a = stkAmount(i), value = stkValue(i);
    return `<div class="stk-row${none ? ' none' : ''}" data-search-row data-stk="${esc(i.name)}" role="button" tabindex="0" aria-label="${esc(i.name)}, ${esc(stkLine(i))}${links.has(i.name) ? ', ' + esc(t('stockLinked')) : ''}">
      <i class="stk-dot" aria-hidden="true"></i>
      <span class="stk-name"><bdi>${esc(i.name)}</bdi>${links.has(i.name) ? mark : ''}</span>
      <span class="stk-qty"><b class="stk-amt">${none ? esc(t('stockEmpty')) : stkAmountHtml(a.main)}</b>
      ${a.base ? `<small>= ${stkAmountHtml(a.base)}</small>` : ''}
      ${!none && value !== null ? `<small>${esc(t('stockValueShort'))} <bdi>${esc(stkMoney(value))}</bdi></small>` : ''}</span></div>`;
  }).join('');
  const old = stkAt() && stockIsOld(new Date(stkAt()).toISOString());
  // The same card as Today's order on the Order tab: the storage, its value in big numbers, what is in
  // it, and when the stock was read (with Check now) along the bottom.
  const num = new Intl.NumberFormat(state.lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-US', {maximumFractionDigits:0});   // Latin digits, like the rest of the app
  return `<section class="hero-card stk-hero">
      <div class="hero-copy"><div class="hero-eyebrow">${esc(t('stockMain'))}</div>
        <div class="hero-stat">${priced ? `<span class="hero-count"><bdi>${esc(num.format(estimate))}</bdi></span><span class="hero-word">${esc(t('stockHeroWord'))}</span>` : `<span class="hero-word">${esc(t('stockPriceMissing'))}</span>`}</div>
        <div class="hero-sub">${esc(t('stockMeta')('', all.length, empty, ''))} · ${esc(t('stockValueCoverage')(priced, missing))}</div></div>
      <div class="hero-footer"><span class="draft-state${!stkAt() || old ? ' warn' : ''}">${esc(stkAt() ? t('stockLastRead') + ' ' + stkRead(stkAt()) : t('rrNoCatalog'))}</span>
        ${stk.data.helper ? rrCheckBtn(stk.data.helper) : ''}</div>
    </section>
    ${stk.data.helper ? rrCheckNote(stk.data.helper) : ''}
    ${stkAt() && old ? `<p class="rr-foot stock-old">${esc(t('stockOldNote')(timeAgo(new Date(stkAt()).toISOString())))}</p>` : ''}
    <div class="stk-tools">${renderCatalogSearch()}
      <div class="pill-seg stk-sort" role="radiogroup" aria-label="${esc(t('stockSort'))}">
        <button type="button" class="pill-seg-btn" role="radio" aria-checked="${stk.sort === 'name'}" data-stk-sort="name">${esc(t('stockSortName'))}</button>
        <button type="button" class="pill-seg-btn" role="radio" aria-checked="${stk.sort === 'low'}" data-stk-sort="low">${esc(t('stockSortLow'))}</button></div>
      ${canDo('exports') ? `<button type="button" class="btn btn-ghost stk-export" data-stk-exports aria-haspopup="dialog" aria-label="${esc(t('exportBtn'))}">${ICON_DOWNLOAD}<span>${esc(t('exportBtn'))}</span></button>` : ''}</div>
    ${rows && links.size ? `<p class="stk-key">${mark}<span>${esc(t('stockLinkedKey')(all.filter(i=>links.has(i.name)).length))}</span></p>` : ''}
    ${rows ? `<div class="stk-list">${rows}</div>` : emptyState(t('rrNoMatch'))}
    <p class="stk-note">${esc(t('stockReadOnly'))}</p>`;
}
/* "3.2 کیلۆ": the number and the unit in their own runs, so a right-to-left unit never swaps places. */
function stkAmountHtml(text){
  const at = String(text).indexOf(' ');
  return at < 0 ? `<bdi>${esc(text)}</bdi>` : `<bdi dir="ltr">${esc(text.slice(0, at))}</bdi> <bdi>${esc(text.slice(at + 1))}</bdi>`;
}
/* Export: one button, then Excel, PDF or Numbers. */
function stockExportSheet(trigger){
  const kinds = [['excel', 'Excel', ICON_SHEET], ['pdf', 'PDF', NAV_ICONS.record], ['numbers', 'Numbers', ICON_SHEET]];
  const sheet = openKitchenSheet('stk-export-sheet', `<div class="sel-title">${esc(t('exportBtn'))}</div>
    <div class="stk-export-list">${kinds.map(([k, label, icon])=>`<button type="button" class="sheet-row" data-stk-export="${k}">${icon}<span>${label}</span></button>`).join('')}</div>`, t('exportBtn'), {returnFocus:trigger});
  sheet.el.querySelectorAll('[data-stk-export]').forEach(b=>b.onclick = ()=>{ sheet.close(); withBusy(trigger, ()=>stockExport(b.dataset.stkExport)); });
}
/* What everything on the shelves is worth together. When it changed since this device last showed it (a new
   reading, a delivery, a new price), the number turns from the old one to the new one. */
function stockWorthRoll(){
  const el = document.querySelector('.stk-hero .hero-count bdi');
  if(!el) return;
  const key = 'stkWorth:' + state.account, was = lget(key), now = el.textContent;
  if(was === now) return;
  lset(key, now);
  if(typeof was === 'string' && was) tickNumber(el, was, now);
}
function attachStockEvents(){
  attachStockTabs();
  stockWorthRoll();
  // Check now, as on Receipts and Transfers: Rico reads Ricotta Restaurant at once, and this list
  // reloads by itself the moment the new lists arrive (see liveChanged in app.js).
  document.querySelectorAll('.stk-hero [data-rr-check]').forEach(b=>b.onclick = ()=>withBusy(b, async ()=>{
    const res = await api('rico/check-now', {method:'POST', body:{}});
    const h = res.data?.helper || (res.ok ? res.data : null);
    if(h && stk.data){ stk.data.helper = h; if(typeof rr !== 'undefined' && rr.data) rr.data.helper = h; if(typeof tf !== 'undefined' && tf.data) tf.data.helper = h; }
    const err = res.data?.error;
    if(!res.ok && err !== 'already_checking') toast(err === 'rico_off' ? t('rrCheckRicoOff') : err === 'rico_old' ? t('rrCheckOld') : t('saveFailed'), 'error');
    if(state.view === 'stock') render();
  }));
  document.querySelectorAll('[data-stk-sort]').forEach(b=>b.onclick = ()=>{ stk.sort = b.dataset.stkSort; render(); });
  // A row opens its details too (a phone has no hover).
  document.querySelectorAll('.stk-row').forEach(row=>{
    // A computer: the details grow out of the spot that was clicked and sit beside it (Rozh, 2026-12-18).
    row.onclick = e=>{ const r = row.getBoundingClientRect(), x = e.clientX || r.left + 24;
      stockDetails(row.dataset.stk, {left:x - 1, right:x + 1, width:2, top:r.top, bottom:r.bottom, height:r.height}); };
    row.onkeydown = e=>{ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); stockDetails(row.dataset.stk); } };
  });
  const exports = document.querySelector('[data-stk-exports]');
  if(exports) exports.onclick = ()=>stockExportSheet(exports);
  // A computer: resting the pointer on an item shows its last purchase and last transfer.
  if(matchMedia('(hover: hover)').matches) document.querySelectorAll('.stk-row').forEach(row=>{
    row.onmouseenter = ()=>{ clearTimeout(stk.tipTimer); stk.tipTimer = setTimeout(()=>{ if(row.isConnected && row.matches(':hover')) stockTip(row); }, 1000); };
    row.onmouseleave = ()=>{ clearTimeout(stk.tipTimer); document.getElementById('stkTip')?.remove(); };
  });
}
function stockTip(row){
  const i = stk.data?.items.find(x=>x.name === row.dataset.stk); if(!i) return;
  document.getElementById('stkTip')?.remove();
  const tip = document.createElement('div');
  tip.id = 'stkTip'; tip.className = 'stk-tip'; tip.setAttribute('role', 'tooltip');
  tip.innerHTML = `<b class="stk-tip-name" dir="auto">${esc(i.name)}</b><div><span>${esc(t('stockInMain'))}</span><b dir="auto">${esc(i.main <= 0 ? t('stockEmpty') : stkLine(i))}</b></div><div><span>${esc(t('stockLastBought'))}</span><b dir="auto">${esc(i.price?.day ? [stkPurchaseDay(i.price), i.price.supplier].filter(Boolean).join(' · ') : stkBoughtLine(i.lastBought))}</b></div><div><span>${esc(t('stockLastMoved'))}</span><b dir="auto">${esc(stkMovedLine(i.lastMoved))}</b></div>`;
  document.body.appendChild(tip);
  const r = row.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const below = r.bottom + 8 + h < innerHeight;
  tip.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + 24)) + 'px';
  tip.style.top = (below ? r.bottom + 6 : r.top - h - 6) + 'px';
}
/* Details: everything about the item's units, read only. */
function stockDetails(name, from){
  const i = stk.data?.items.find(x=>x.name === name); if(!i) return;
  document.getElementById('stkTip')?.remove();
  const a = stkAmount(i);
  // "1 کارتۆن = 12 دانە" reads left to right in every language: in Arabic and Kurdish the isolate marks were
  // overridden by dir="auto" and it showed as "1 gram = 12 cartons".
  const fmt = u=>u ? {html:`<bdi dir="ltr">1 <bdi>${esc(u.name)}</bdi> = ${esc(stkNum(u.factor))} <bdi>${esc(i.base)}</bdi></bdi>`} : t('stockNotSet');
  const row = (k, v)=>`<div class="stk-d-row"><span>${esc(k)}</span>${v?.html ? `<b>${v.html}</b>` : `<b dir="auto">${esc(v)}</b>`}</div>`;
  const sheet = openKitchenSheet('stk-sheet', `<div class="sel-title" dir="auto">${esc(i.name)}</div>
    <div class="stk-d">${row(t('stockInMain'), i.main <= 0 ? t('stockEmpty') : a.main)}${a.base ? row(t('stockInBase'), a.base) : ''}${row(t('stockLastRead'), stkRead(stkAt()))}</div>
    <div class="stk-d">${row(t('stockLinkedTo'), stkLinks().get(i.name)?.join(', ') || t('stockNotLinked'))}</div>
    <div class="stk-d">${row(t('stockUsage'), i.base || t('stockNotSet'))}${row(t('stockBuy'), fmt(i.buy))}${row(t('stockCount'), fmt(i.count))}</div>
    <div class="stk-d">${stkPriceRows(i, row)}</div>
    <div class="stk-d">${i.price?.day ? '' : row(t('stockLastBought'), stkBoughtLine(i.lastBought))}${row(t('stockLastMoved'), stkMovedLine(i.lastMoved))}</div>
    <p class="stk-note">${esc(t('stockReadOnly'))}</p>`, i.name);
  if(from && innerWidth >= 700 && typeof popFromButton === 'function'){
    popFromButton(sheet.el, from);
    // The details are long: lift the window so all of it fits on screen, still growing from the click.
    const panel = sheet.el.querySelector('.sel-panel'), top = parseFloat(panel.style.top), h = panel.scrollHeight;
    const fit = Math.max(12, Math.min(top, innerHeight - 12 - h));
    if(fit !== top){
      const [ox, oy] = panel.style.transformOrigin.split(' ').map(parseFloat);
      Object.assign(panel.style, {top:fit + 'px', maxHeight:`calc(100dvh - ${Math.round(fit) + 12}px)`, transformOrigin:`${ox}px ${Math.round(oy + top - fit)}px`});
    }
  }
}
async function stockExport(kind){
  const at = new Date(), list = stkItems(), title = t('stockFileTitle'), name = `${title} ${fileDay(at)}`;
  const cells = i=>{ const f = Number(i.count?.factor) || 1; return [i.name, Number((i.main / f).toFixed(3)), i.count?.name || i.base, Number(Number(i.main).toFixed(3)), i.base,
    i.buy ? `${i.buy.name} = ${stkNum(i.buy.factor)} ${i.base}` : '', i.lastBought ? stkWhen(i.lastBought.at) : '', i.lastMoved ? `${stkWhen(i.lastMoved.at)} → ${i.lastMoved.to}` : '']; };
  const head = [t('fileItem'), t('stockInMain'), t('stockCount'), t('stockInBase'), t('stockUsage'), t('stockBuy'), t('stockLastBought'), t('stockLastMoved')];
  try{
    if(kind === 'excel'){
      const columns = head.map((label, k)=>({label, width:[34, 14, 14, 14, 12, 24, 14, 22][k], type:k === 1 || k === 3 ? 'number' : undefined}));
      return await deliverExcel(brandedWorkbook({title, subtitle:t('stockFileSub')(list.length, fileStamp(at)), at, sheets:[{name:title, columns, rows:list.map(cells)}]}), name);
    }
    if(kind === 'numbers'){
      const q = v=>{ const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const csv = '﻿' + [head, ...list.map(cells)].map(r=>r.map(q).join(',')).join('\r\n');
      const done = await deliverFile(new Blob([csv], {type:'text/csv;charset=utf-8'}), `${safeFileName(name)}.csv`);
      if(done) toast(t('stockNumbersReady'));
      return done;
    }
    return await deliverPdf({title, subtitle:t('stockFileSub')(list.length, fileStamp(at)), stamp:fileStamp(at), info:[[t('items'), String(list.length)], [t('stockEmpty'), String(list.filter(i=>i.main <= 0).length)]],
      sections:[{columns:[{label:t('fileItem'), w:40, bold:true}, {label:t('stockInMain'), w:22, align:'end'}, {label:t('stockLastBought'), w:16}, {label:t('stockLastMoved'), w:22}],
        rows:list.map(i=>{ const a = stkAmount(i); return [i.name, i.main <= 0 ? t('stockEmpty') : a.main, i.lastBought ? stkWhen(i.lastBought.at) : '·', i.lastMoved ? `${stkWhen(i.lastMoved.at)} → ${i.lastMoved.to}` : '·']; })}]}, name);
  }catch(e){ console.error('Stock export failed', e); toast(t('exportFailed'), 'error'); }
}

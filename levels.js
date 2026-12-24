/* Order levels (Rozh, 2026-12-23; counted by ourselves since 2026-12-24). For each item: how much is in Main
   Storage, "warn me below" and "always keep". A person counts once; the server then adds every receipt and
   takes away every transfer (api/order-levels.ts), and Rico orders from that, never by guessing. The server
   works everything out and answers every change with the whole board. One page inside Manage, its guide with
   Rico beside it, and Recount, item by item. Also Stock's Prices and Suppliers pages, from the receipts.
   Depends on: state, t, esc, api, apiCached, render, toast, canDo, unitLabel, supplierName, setLineUnit,
   persistCartDraft, openKitchenSheet, showConfirm, renderCatalogSearch, attachCatalogSearch, stkMoney,
   ricoMiniOpen, ricoMiniClose. */
const lv = {data:null, loading:false, failed:false, filter:'all', supplier:'', generation:0};
const pw = {data:null, loading:false, failed:false, sort:'up'};
function levelsReset(){ lvPageClose(true); Object.assign(lv, {data:null, loading:false, failed:false, filter:'all', supplier:'', generation:lv.generation + 1}); Object.assign(pw, {data:null, loading:false, failed:false, sort:'up'}); }
const lvNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
const lvUnit = r=>unitLabel(r.unitId) || r.unit || '';
/* "2 sets" as one run in the screen's own direction, so a Kurdish unit never swaps places with its number. */
const lvQty = (n, r)=>`<bdi dir="${isRtl() ? 'rtl' : 'ltr'}">${esc(lvNum(n))} ${esc(lvUnit(r))}</bdi>`;
const lvDay = at=>formatIraqDateTime(at, {day:'numeric', month:'short'});
async function levelsLoad(){
  if(lv.loading) return;
  lv.loading = true;
  const generation = lv.generation, r = await apiCached('order-levels', {quiet:true});
  if(generation !== lv.generation) return;
  lv.loading = false;
  if(r.stale) return;
  if(r.ok && Array.isArray(r.data?.rows)){ lv.data = r.data; lv.failed = false; } else if(!lv.data) lv.failed = true;
  if(state.view === 'levels') render();
}
function lvTake(data){
  lv.data = data;
  // The Order screen shows the same levels: the item's own flag follows at once.
  for(const row of data.rows){
    const item = state.items.find(i=>i.id === row.itemId); if(!item) continue;
    if(!row.level) delete item.level;
    else item.level = {warn:row.level.warn, keep:row.level.keep, have:row.have ?? 0, unitId:row.unitId, low:row.have !== null && row.have < row.level.warn - 1e-6};
  }
}
/* Every change: sent, and the answer is the new board. */
async function levelsSave(path, opts){
  const r = await api('order-levels/' + path, opts);
  if(!r.ok || !Array.isArray(r.data?.rows)){
    toast(t({pack_needed:'lvPackFirst', not_linked:'lvNeedsLink', invalid_level:'lvKeepUnder', forbidden:'ricoNoAccess', gone:'lvGone'}[r.data?.error] || 'saveFailed'), 'error');
    return false;
  }
  lvTake(r.data);
  if(state.view === 'levels') render();
  return true;
}
const LV_STOPS = {gone:'lvStopGone', mixed:'lvStopMixed', pack:'lvStopPack', unit:'lvStopUnit', way:'lvStopWay', nolink:'lvStopLink'};
/* An item somebody can count: linked, and its order format is known. */
const lvCountable = r=>r.have !== null && !['gone', 'mixed'].includes(r.state);
const lvToCount = r=>lvCountable(r) && (!r.count || !!r.count.recount);
const lvAsks = r=>!!r.level && (!!LV_STOPS[r.state] || !!r.count?.recount || !!r.old);
/* What the row says at its end: how many Rico orders, or why nothing. */
function lvState(r){
  if(LV_STOPS[r.state]) return {cls:'ask', html:esc(t(LV_STOPS[r.state]))};
  if(!r.level) return {cls:'set', html:esc(t('lvSet'))};
  if(r.old) return {cls:'ask', html:esc(t('lvCountIt'))};
  if(r.state === 'low') return {cls:'low', html:t('lvOrderN')(lvQty(r.order, r))};
  if(r.state === 'waiting') return {cls:'', html:esc(t('lvWaiting'))};
  return {cls:'', html:esc(t('lvEnough'))};
}
/* The bar: what is there, what is on the way, and the two marks. */
function lvBar(r){
  if(!r.level || r.have === null) return '';
  const keep = r.keepNow ?? r.level.keep, warn = r.warnNow ?? r.level.warn, full = Math.max(keep * 1.15, r.have + r.way, 1), pct = n=>Math.max(0, Math.min(100, n / full * 100)).toFixed(1) + '%';
  return `<span class="lv-bar ${r.have < warn ? 'low' : ''}" aria-hidden="true"><i class="way" style="width:${pct(r.have + r.way)}"></i><i class="have" style="width:${pct(r.have)}"></i><u style="inset-inline-start:${pct(warn)}"></u><u class="keep" style="inset-inline-start:${pct(keep)}"></u></span>`;
}
/* How the number is known. */
const lvKnown = r=>r.have === null ? '' : r.count?.recount ? t('lvCountAgain') : r.count ? t('lvCounted')(lvDay(r.count.at)) : t('lvNotCounted');
function lvRowHtml(r){
  const s = lvState(r), l = r.level;
  return `<div class="lv-row${l ? '' : ' none'}" role="button" tabindex="0" data-search-row data-lv="${esc(r.itemId)}" data-search-text="${esc([r.name, ...(r.aliases || []), supplierName(r.supplierId) || ''].join(' '))}">
    <span class="lv-name"><b dir="auto">${esc(r.name)}</b><small dir="auto">${esc(supplierName(r.supplierId) || t('noSupplier'))}</small></span>
    <span class="lv-have"><span><b>${r.have === null ? '·' : lvQty(r.have, r)}</b>${r.way ? `<em>${t('lvPlusWay')(lvQty(r.way, r))}</em>` : ''}</span>${lvBar(r)}<small class="${r.count && !r.count.recount ? '' : 'ask'}">${esc(lvKnown(r))}</small></span>
    <span class="lv-c" data-l="${esc(t('lvLasts'))}">${r.perDay ? esc(t('lvDays')(r.lasts)) : '·'}</span>
    <span class="lv-c" data-l="${esc(t('lvWarn'))}">${l ? esc(lvNum(r.warnNow ?? l.warn)) : '·'}</span>
    <span class="lv-c" data-l="${esc(t('lvKeep'))}">${l ? esc(lvNum(r.keepNow ?? l.keep)) : '·'}</span>
    <span class="lv-do ${s.cls}"><b>${s.html}</b></span>
  </div>`;
}
/* One supplier's order, ready to add to today's order. */
function lvOrderHtml(o){
  const inCart = o.lines.every(l=>state.cart[l.itemId] > 0);
  const note = o.sentToday ? t('lvSentToday') : o.held ? t('lvHeld')(stkMoney(o.value), stkMoney(o.minimum)) : '';
  return `<section class="lv-order${o.held ? ' held' : ''}" data-lv-order="${esc(o.supplierId)}">
    <header><b dir="auto">${esc(supplierName(o.supplierId))}</b><small>${esc(t('itemCount')(o.lines.length))}${o.value === null ? '' : ` · <bdi>${esc(stkMoney(o.value))}</bdi>`}</small></header>
    <ul>${o.lines.map(l=>`<li><span><bdi>${esc(l.name)}</bdi><small>${l.why === 'fill' ? esc(t('lvFill')) : t('lvWhy')(lvQty(l.have, l), lvQty(l.keep, l))}</small></span><b>${lvQty(l.qty, l)}</b></li>`).join('')}</ul>
    ${note ? `<p class="lv-note">${esc(note)}</p>` : ''}
    <footer>${canOpen('order') ? `<button type="button" class="btn btn-primary" data-lv-add ${inCart ? 'disabled' : ''}>${esc(t(inCart ? 'lvInOrder' : 'lvAdd'))}</button>` : ''}
      ${lv.data.canEdit ? `<button type="button" class="btn btn-ghost" data-lv-min>${esc(t('lvMin'))}</button>` : ''}</footer>
  </section>`;
}
function renderLevels(){
  if(!lv.data && !lv.loading && !lv.failed) levelsLoad();
  if(!lv.data) return lv.failed ? emptyState(t('loadFailed')) : loadingLines(6);
  const d = lv.data, sups = [...new Set(d.rows.map(r=>r.supplierId).filter(Boolean))].sort((a, b)=>nameCollator().compare(supplierName(a) || '', supplierName(b) || ''));
  if(lv.supplier && !sups.includes(lv.supplier)) lv.supplier = '';
  const mine = d.rows.filter(r=>!lv.supplier || r.supplierId === lv.supplier);
  const groups = {all:mine, low:mine.filter(r=>r.state === 'low' && !r.old), ask:mine.filter(lvAsks), count:mine.filter(lvToCount), none:mine.filter(r=>!r.level)};
  const filters = Object.keys(groups).filter(k=>k === 'all' || groups[k].length);
  if(!filters.includes(lv.filter)) lv.filter = 'all';
  const rank = r=>r.state === 'low' && !r.old ? 0 : lvAsks(r) ? 1 : r.state === 'waiting' ? 2 : r.level ? 3 : 4;
  const list = groups[lv.filter].slice().sort((a, b)=>rank(a) - rank(b) || nameCollator().compare(a.name, b.name));
  const read = d.at ? stockSeenAt(d.at) : null, old = d.stale && stockIsOld(read), orders = d.orders.filter(o=>!lv.supplier || o.supplierId === lv.supplier);
  return `<header class="lv-top"><p>${esc(t('lvLead'))}</p><div>${d.canEdit ? `<button type="button" class="btn btn-ghost" data-lv-recount>${ICON_LV_COUNT}<span>${esc(t('lvRecount'))}</span></button><button type="button" class="btn btn-ghost" data-lv-busy>${ICON_CALENDAR}<span>${esc(t('lvBusy'))}</span></button>` : ''}
      <button type="button" class="btn btn-ghost lv-help" data-lv-guide aria-label="${esc(t('lvGuide'))}" title="${esc(t('lvGuide'))}">!</button></div></header>
    ${old || !read ? `<p class="lv-stale" role="status">${esc(read ? t('lvStale')(timeAgo(read)) : t('rrNoCatalog'))}</p>` : ''}
    ${d.busy ? `<p class="lv-busy">${esc(t('lvBusyNow')(d.busy.name, d.busy.percent))}</p>` : ''}
    ${orders.length ? `<h2 class="lv-h">${esc(t('lvReady'))}</h2><div class="lv-orders">${orders.map(lvOrderHtml).join('')}</div><h2 class="lv-h">${esc(t('lvItems'))}</h2>` : ''}
    <div class="stk-tools lv-tools">${renderCatalogSearch()}
      <select id="lvSup" aria-label="${esc(t('supplier'))}"><option value="">${esc(t('lvAllSup'))}</option>${sups.map(id=>`<option value="${esc(id)}"${lv.supplier === id ? ' selected' : ''}>${esc(supplierName(id))}</option>`).join('')}</select>
      <div class="pill-seg lv-filter" role="radiogroup" aria-label="${esc(t('lvItems'))}">${filters.map(k=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${lv.filter === k}" data-lv-filter="${k}">${esc(t('lvFilter')[k])} <small>${groups[k].length}</small></button>`).join('')}</div></div>
    <div class="lv-list"><div class="lv-head" aria-hidden="true"><span>${esc(t('typeItem'))}</span><span>${esc(t('stockMain'))}</span><span>${esc(t('lvLasts'))}</span><span>${esc(t('lvWarn'))}</span><span>${esc(t('lvKeep'))}</span><span>${esc(t('lvOrders'))}</span></div>${list.map(lvRowHtml).join('')}</div>
    ${d.unlinked.length ? `<p class="stk-note">${esc(t('lvUnlinked')(d.unlinked.length))}</p>` : ''}`;
}
const ICON_LV_COUNT = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h9M4 12h6M4 18h4M13 16l3 3 5-7"/></svg>';
function attachLevels(){
  if(!lv.data) return;
  attachCatalogSearch();
  const on = (s, fn)=>{ const b = document.querySelector(s); if(b) b.onclick = fn; }, sup = document.getElementById('lvSup');
  if(sup) sup.onchange = ()=>{ lv.supplier = sup.value; render(); };
  document.querySelectorAll('[data-lv-filter]').forEach(b=>b.onclick = ()=>{ lv.filter = b.dataset.lvFilter; render(); });
  document.querySelectorAll('[data-lv]').forEach(row=>{
    row.onclick = ()=>openLevel(row.dataset.lv);
    row.onkeydown = e=>{ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openLevel(row.dataset.lv); } };
  });
  document.querySelectorAll('[data-lv-order]').forEach(card=>{
    const o = lv.data.orders.find(x=>x.supplierId === card.dataset.lvOrder); if(!o) return;
    const add = card.querySelector('[data-lv-add]'), min = card.querySelector('[data-lv-min]');
    if(add) add.onclick = ()=>levelsAddOrder(o);
    if(min) min.onclick = ()=>openLevelMinimum(o.supplierId);
  });
  on('[data-lv-busy]', openBusyDays); on('[data-lv-guide]', openLevelsGuide); on('[data-lv-recount]', ()=>openRecount());
}
/* The prepared lines go into today's order; what a person already typed stays. Nothing is sent. */
function levelsAddOrder(o){
  const before = {...state.cart};
  let n = 0;
  for(const l of o.lines) if(!(state.cart[l.itemId] > 0) && state.items.some(i=>i.id === l.itemId && i.available !== false)){ state.cart[l.itemId] = roundQuantity(Number(l.qty)); setLineUnit(l.itemId, l.unitId); n++; }
  if(!n) return;
  persistCartDraft();
  state.orderTab = o.supplierId;
  goView('order');
  toast(t('ricoSuggestAdded')(n, '\u2068' + supplierName(o.supplierId) + '\u2069'), 'ok', {undo:()=>{ state.cart = before; persistCartDraft(); if(state.view === 'order') refreshOrderView(); }});
}
/* ---- One item: what is there, and its two numbers ---- */
const lvStepper = (id, label, hint, value)=>`<div class="lv-step"><span><label for="${id}">${esc(label)}</label>${hint ? `<small>${esc(hint)}</small>` : ''}</span><div class="stepper"><button type="button" class="step-btn" data-step="-1" aria-label="${esc(t('decreaseQty')(label))}">−</button><input class="qty-input" id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(String(value))}"><button type="button" class="step-btn" data-inc data-step="1" aria-label="${esc(t('increaseQty')(label))}">+</button></div></div>`;
function lvSteppers(root, changed){
  root.querySelectorAll('.stepper').forEach(s=>{
    const input = s.querySelector('input'), least = Number(input.dataset.least) || 0;
    s.querySelectorAll('[data-step]').forEach(b=>b.onclick = ()=>{ haptic('selection'); input.value = String(Math.max(least, roundQuantity((readQuantity(input.value) || 0) + Number(b.dataset.step)))); changed(); });
    input.oninput = changed;
    input.onfocus = ()=>input.select();
  });
}
const lvMoveWords = m=>m.other && m.qty < 0 ? t('lvMoveTo')(m.other) : /waste|loss|spoil/i.test(m.kind) ? t('lvMoveWaste') : /purchase|receipt|invoice/i.test(m.kind) ? t('lvMoveCame') : m.qty > 0 ? t('lvMoveIn') : t('lvMoveOut');
function lvStockHtml(r){
  const c = r.count, how = c?.recount === 'changed' ? t('lvHowChanged') : c?.recount ? t('lvHowBelow') : c ? t('lvHow')(lvQty(c.qty, r), esc(lvDay(c.at)), lvQty(c.came, r), lvQty(c.went, r)) : t('lvHowRR');
  return `<section class="lv-stock"><div><small>${esc(t('lvInMain'))}</small><strong>${lvQty(r.have, r)}</strong></div>${lv.data.canEdit ? `<button type="button" class="btn btn-ghost" data-count>${ICON_LV_COUNT}<span>${esc(t(c ? 'lvRecount' : 'lvCountNow'))}</span></button>` : ''}
    <p>${how}${r.way ? ' ' + t('lvNowWay')(lvQty(r.way, r)) : ''}</p>${c && !c.recount ? `<button type="button" class="lv-link" data-trail aria-expanded="false">${esc(t('lvTrail'))}</button><div class="lv-trail" hidden></div>` : ''}</section>`;
}
const lvCountHtml = r=>`<section class="lv-stock counting"><p>${esc(t('lvCountHint'))}</p>${lvStepper('lvCountIn', lvUnit(r), '', '')}${r.loose ? lvStepper('lvLooseIn', t('lvLoose')(unitLabel(r.loose.unitId) || r.loose.unit), '', '') : ''}
  <div class="form-actions"><button type="button" class="btn btn-ghost" data-count-off>${esc(t('cancel'))}</button><button type="button" class="btn btn-primary" data-count-save disabled>${esc(t('lvCountSave'))}</button></div></section>`;
/* What a count says about the shelf: only when our own count said something before. */
const lvOff = (before, now, r)=>{ const d = Math.round((now - before) * 100) / 100; return Math.abs(d) < .02 ? t('lvMatch') : t(d < 0 ? 'lvLess' : 'lvMore')(lvNum(Math.abs(d)) + ' ' + lvUnit(r)); };
const lvKept = r=>r.count && !r.count.recount;
function openLevel(id){
  let r = lv.data?.rows.find(x=>x.itemId === id); if(!r) return;
  const edit = lv.data.canEdit;
  if(!edit && r.have === null){ toast(t('ricoNoAccess')); return; }
  if(r.state === 'gone' || r.state === 'mixed'){ if(canDo('catalog')) openStockLinkSheet(id); return; }
  const l = r.level, hint = l?.hint || (!l && r.suggest) || null, unit = lvUnit(r), askPack = !r.factor || !!l?.pack, path = 'item/' + encodeURIComponent(id);
  const {el, close} = openKitchenSheet('lv-sheet', `<div class="sel-title" dir="auto">${esc(r.name)}</div>
    <div data-stock>${r.have === null ? `<p class="lv-now">${esc(t('lvStopPack'))}</p>` : lvStockHtml(r)}</div>
    ${edit ? `${hint ? `<div class="lv-hint"><p>${esc(l?.hint ? t('lvHint')(hint.times, lvNum(hint.warn), lvNum(hint.keep), unit) : t('lvSuggest')(lvNum(r.perDay), lvNum(hint.warn), lvNum(hint.keep), unit))}</p><div><button type="button" class="btn btn-ghost" data-hint-use>${esc(t('lvHintUse'))}</button>${l?.hint ? `<button type="button" class="btn btn-ghost" data-hint-off>${esc(t('ricoNotNow'))}</button>` : ''}</div></div>` : ''}
    ${lvStepper('lvWarnIn', t('lvWarn'), t('lvWarnHint')(unit), l ? l.warn : 0)}
    ${lvStepper('lvKeepIn', t('lvKeep'), t('lvKeepHint')(unit), l ? l.keep : 0)}
    ${askPack ? `<div class="rr-field"><label for="lvPackIn">${esc(t('lvPack')(unit, unitWord(r.base)))}</label><input id="lvPackIn" class="rr-input" type="text" inputmode="decimal" autocomplete="off" value="${l?.pack ? esc(String(l.pack)) : ''}"></div>` : ''}
    <p class="lv-say" aria-live="polite"></p>
    <div class="form-actions">${l ? `<button type="button" class="btn btn-ghost lv-off" data-lv-off>${esc(t('lvRemove'))}</button>` : ''}<button type="button" class="btn btn-primary" data-lv-save>${esc(t('save'))}</button></div>` : ''}`, r.name);
  const q = s=>el.querySelector(s), box = q('[data-stock]');
  // The stock part: it turns into the count and back, while the two numbers below keep what was typed.
  const stock = ()=>{
    if(r.have === null) return;
    box.innerHTML = lvStockHtml(r);
    if(q('[data-count]')) q('[data-count]').onclick = counting;
    const trail = q('[data-trail]');
    if(trail) trail.onclick = async ()=>{
      const list = q('.lv-trail'), open = trail.getAttribute('aria-expanded') !== 'true';
      trail.setAttribute('aria-expanded', String(open)); list.hidden = !open;
      if(!open || list.dataset.done) return;
      list.innerHTML = loadingLines(2);
      const a = await api('order-levels/' + path + '/trail', {quiet:true});
      if(!list.isConnected) return;
      if(!a.ok){ list.innerHTML = `<p>${esc(t('loadFailed'))}</p>`; return; }
      list.dataset.done = '1';
      const line = (at, words, n)=>`<li><span dir="auto">${words}</span><small>${esc(formatIraqDateTime(at, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}))}</small>${n}</li>`;
      const c = a.data.counts || [];
      list.innerHTML = `<ul>${a.data.moves.map(m=>line(m.at, esc(lvMoveWords(m)), `<b class="${m.qty < 0 ? 'out' : 'in'}"><bdi dir="ltr">${m.qty < 0 ? '−' : '+'}${esc(lvNum(Math.abs(m.qty)))}</bdi></b>`)).join('')}
        ${c.map((k, n)=>line(k.at, esc(t('lvCountBy')(accountLabel(k.by))) + (k.expected === undefined ? '' : ` <em>${esc(lvOff(k.expected, k.qty, r))}</em>`), `<b><bdi>${esc(lvNum(k.qty))}</bdi></b>`)).join('')}</ul>`;
    };
  };
  const counting = ()=>{
    box.innerHTML = lvCountHtml(r);
    const input = q('#lvCountIn'), loose = q('#lvLooseIn'), save = q('[data-count-save]'), before = lvKept(r) ? r.have : null;
    const check = ()=>{ save.disabled = !input.value.trim() && !loose?.value.trim() || [input, loose].some(i=>i?.value.trim() && !validOrderQuantity(readQuantity(i.value))); };
    lvSteppers(box, check);
    q('[data-count-off]').onclick = stock;
    save.onclick = ()=>withBusy(save, async ()=>{
      if(!await levelsSave(path + '/count', {method:'POST', body:{qty:readQuantity(input.value) || 0, loose:loose ? readQuantity(loose.value) || 0 : 0}})) return;
      r = lv.data.rows.find(x=>x.itemId === id) || r; haptic('success');
      toast(before === null ? t('lvCountSaved') : lvOff(before, r.have, r), 'ok', {undo:()=>levelsSave(path + '/count', {method:'DELETE'}).then(ok=>{ if(ok && el.isConnected){ r = lv.data.rows.find(x=>x.itemId === id) || r; stock(); paint(); } })});
      stock(); paint();
    });
    input.focus();
  };
  const warn = q('#lvWarnIn'), keep = q('#lvKeepIn'), pack = q('#lvPackIn'), say = q('.lv-say'), save = q('[data-lv-save]');
  const read = ()=>({warn:readQuantity(warn.value) || 0, keep:readQuantity(keep.value) || 0, pack:pack && pack.value.trim() ? readQuantity(pack.value) : null});
  // The answer in words while the numbers change: what Rico would order right now.
  const paint = ()=>{
    if(!edit) return;
    const v = read(), have = r.factor ? r.have : null, bad = !(v.keep > 0) ? '' : v.warn > v.keep ? t('lvKeepUnder') : !r.factor && !(v.pack > 0) ? t('lvPackFirst') : null;
    save.disabled = bad !== null;
    const order = have === null ? 0 : have + r.way < v.warn - .02 ? Math.max(0, Math.ceil(v.keep - have - r.way - .02)) : 0;
    say.classList.toggle('bad', !!bad);
    say.innerHTML = bad !== null ? esc(bad) : have === null ? '' : order ? t('lvSayOrder')(lvQty(order, r)) : esc(t('lvSayNone'));
  };
  stock();
  if(!edit) return;
  lvSteppers(el, paint); if(pack) pack.oninput = paint;
  paint();
  save.onclick = ()=>withBusy(save, async ()=>{ if(await levelsSave(path, {method:'PUT', body:read()})){ close(); toast(t('lvSaved')); } });
  q('[data-lv-off]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ if(await levelsSave(path, {method:'DELETE'})){ close(); toast(t('lvRemoved'), 'ok', {undo:()=>levelsSave(path, {method:'PUT', body:{warn:l.warn, keep:l.keep, pack:l.pack}})}); } }));
  q('[data-hint-use]')?.addEventListener('click', ()=>{ warn.value = String(hint.warn); keep.value = String(hint.keep); q('.lv-hint').remove(); paint(); });
  q('[data-hint-off]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ if(await levelsSave(path + '/hint-off', {method:'POST', body:{}})) q('.lv-hint')?.remove(); }));
}
const unitWord = name=>name || '';

/* ============ A full page over the app: the guide, and Recount ============ */
let lvPage = null;
function lvPageOpen(cls, label, html){
  lvPageClose(true);
  const back = document.activeElement, el = document.createElement('section');
  el.className = 'lv-page ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label); el.tabIndex = -1;
  el.innerHTML = html;
  document.body.append(el);
  const onKey = e=>{ if(e.key === 'Escape' && !document.querySelector('.sel-sheet:not(.out),.sel-pop,.modal-overlay')){ e.preventDefault(); e.stopImmediatePropagation(); lvPageClose(); } };
  document.addEventListener('keydown', onKey, true);
  lvPage = {el, off:()=>document.removeEventListener('keydown', onKey, true), back};
  el.querySelectorAll('[data-lv-close]').forEach(b=>b.onclick = ()=>lvPageClose());
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('on')));
  el.focus({preventScroll:true});
  return el;
}
function lvPageClose(now){
  const p = lvPage; if(!p) return;
  lvPage = null; p.off(); p.done?.();
  if(p.el.querySelector('#ricoMini')) ricoMiniClose(true);
  if(now){ p.el.remove(); return; }
  p.el.classList.remove('on'); p.el.classList.add('out'); p.el.inert = true;
  setTimeout(()=>p.el.remove(), 320);
  if(p.back?.isConnected) p.back.focus({preventScroll:true});
}
const lvHeadHtml = (title, more = '')=>`<header class="lv-bar-top"><h1 dir="auto">${esc(title)}</h1><div>${more}<button type="button" class="btn btn-ghost lv-round" data-lv-close aria-label="${esc(t('close'))}" title="${esc(t('close'))}">${ICON_CLOSE_SM}</button></div></header>`;
/* ---- The guide: what the levels do and how to use them, with Rico in the other half when asked ---- */
function openLevelsGuide(){
  const g = t('lvG'), part = (h, body)=>`<section><h2>${esc(h)}</h2>${body}</section>`, list = a=>`<dl>${a.map(([k, v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  const el = lvPageOpen('lv-guide', t('lvGuide'), `<div class="lv-half"><div class="lv-scroll">${lvHeadHtml(t('lvGuide'), typeof ricoMiniOpen === 'function' && canOpen('assistant') ? `<button type="button" class="btn btn-ghost" data-lv-rico aria-pressed="false">${gspark()}<span>${esc(t('lvAskRico'))}</span></button>` : '')}
    <p class="lv-intro">${esc(g.intro)}</p>
    ${part(g.startH, `<ol>${g.start.map(([h, p])=>`<li><b>${esc(h)}</b><p>${esc(p)}</p></li>`).join('')}</ol>`)}
    ${part(g.tryH, `<div class="lv-try"><div class="lv-try-n"><strong></strong><span></span></div><div class="lv-try-bar" aria-hidden="true"><i></i><u style="inset-inline-start:40%"><small>${esc(g.warn4)}</small></u><u class="keep" style="inset-inline-start:60%"><small>${esc(g.keep6)}</small></u></div><p aria-live="polite"></p><div class="lv-try-do">${g.tryDo.map((x, n)=>`<button type="button" class="btn btn-ghost" data-try="${n}">${esc(x)}</button>`).join('')}</div></div>`)}
    ${part(g.countH, list(g.count))}${part(g.wordsH, list(g.words))}${part(g.canH, `<ul>${g.can.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`)}${part(g.wrongH, list(g.wrong))}
    </div></div><div class="lv-half lv-side"></div>`);
  // The example: 4 sets of cola, warn below 4, always keep 6.
  let n = 4;
  const now = el.querySelector('.lv-try-n strong'), said = el.querySelector('.lv-try-n span'), bar = el.querySelector('.lv-try-bar'), say = el.querySelector('.lv-try p');
  const paint = did=>{ now.textContent = lvNum(n); said.textContent = g.sets; bar.firstElementChild.style.width = Math.min(100, n * 10) + '%'; bar.classList.toggle('low', n < 4); say.textContent = (did ? did + ' ' : '') + (n < 4 ? g.trySay(n, 6 - n) : g.tryOk); };
  el.querySelectorAll('[data-try]').forEach(b=>b.onclick = ()=>{ haptic('selection'); const k = Number(b.dataset.try); n = k === 0 ? 4 : k === 1 ? Math.min(10, n + 4) : Math.max(0, n - 2); paint(g.tryDid[k]); });
  paint('');
  const ask = el.querySelector('[data-lv-rico]');
  if(ask) ask.onclick = ()=>{
    const open = !el.classList.contains('split');
    ask.setAttribute('aria-pressed', String(open)); el.classList.toggle('split', open);
    if(open) ricoMiniOpen({dock:el.querySelector('.lv-side'), closed:()=>{ el.classList.remove('split'); ask.setAttribute('aria-pressed', 'false'); }}); else ricoMiniClose();
  };
}
/* ---- Recount: one item at a time. What was expected is shown only after the count, so nobody copies it. ---- */
function openRecount(){
  const all = lv.data?.rows.filter(lvCountable) || []; if(!all.length){ toast(t('lvNothingCount')); return; }
  const byName = (a, b)=>nameCollator().compare(supplierName(a.supplierId) || '\uffff', supplierName(b.supplierId) || '\uffff') || nameCollator().compare(a.name, b.name);
  const sups = [...new Set(all.map(r=>r.supplierId || ''))].sort((a, b)=>nameCollator().compare(supplierName(a) || '\uffff', supplierName(b) || '\uffff'));
  const el = lvPageOpen('lv-count', t('lvRecount'), `<div class="lv-scroll">${lvHeadHtml(t('lvRecount'))}<div class="lv-count-in"></div></div>`), box = el.querySelector('.lv-count-in');
  let list = [], at = 0, last = '', chain = Promise.resolve(), newest = null;
  const done = new Map(), failed = new Set(), generation = lv.generation;
  // Saved in the background, one after the other, so the next item never waits. Leaving still saves them all.
  const send = (r, body)=>{ chain = chain.then(async ()=>{ const a = await api('order-levels/item/' + encodeURIComponent(r.itemId) + '/count', {method:'POST', body}); if(generation !== lv.generation) return;
    if(a.ok && Array.isArray(a.data?.rows)){ newest = a.data; failed.delete(r.itemId); } else { failed.add(r.itemId); done.get(r.itemId).body = body; } }); return chain; };
  lvPage.done = ()=>{ chain.then(()=>{ if(newest && generation === lv.generation){ lvTake(newest); if(state.view === 'levels') render(); } if(failed.size) toast(t('lvCountFailed')(failed.size), 'error'); }); };
  const start = ()=>{
    const n = f=>all.filter(f).length, todo = n(lvToCount);
    box.innerHTML = `<p class="lv-intro">${esc(t('lvCountLead'))}</p><div class="lv-pick">${todo && todo < all.length ? `<button type="button" data-set="todo"><b>${esc(t('lvFilter').count)}</b><small>${esc(t('itemCount')(todo))}</small></button>` : ''}<button type="button" data-set="all"><b>${esc(t('lvAllSup'))}</b><small>${esc(t('itemCount')(all.length))}</small></button>
      ${sups.map(id=>`<button type="button" data-sup="${esc(id)}"><b dir="auto">${esc(supplierName(id) || t('noSupplier'))}</b><small>${esc(t('itemCount')(n(r=>(r.supplierId || '') === id)))}</small></button>`).join('')}</div>`;
    box.querySelectorAll('.lv-pick button').forEach(b=>b.onclick = ()=>{ list = all.filter(r=>b.dataset.set === 'todo' ? lvToCount(r) : b.dataset.set === 'all' || (r.supplierId || '') === b.dataset.sup).sort(byName); at = 0; last = ''; step(); });
  };
  const step = ()=>{
    if(at >= list.length) return end();
    const r = list[at], was = done.get(r.itemId);
    box.innerHTML = `<div class="lv-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${at}"><i style="width:${(at / list.length * 100).toFixed(1)}%"></i></div><p class="lv-of">${esc(t('lvOf')(at + 1, list.length))}</p>
      <div class="lv-one"><small dir="auto">${esc(supplierName(r.supplierId) || t('noSupplier'))}</small><h2 dir="auto">${esc(r.name)}</h2>
      ${lvStepper('lvCountIn', lvUnit(r), '', was ? was.qty : '')}${r.loose ? lvStepper('lvLooseIn', t('lvLoose')(unitLabel(r.loose.unitId) || r.loose.unit), t('lvHolds')(lvUnit(r), lvNum(r.loose.per)), was ? was.loose || '' : '') : ''}</div>
      <p class="lv-say" aria-live="polite">${esc(last)}</p>
      <div class="lv-count-do">${at ? `<button type="button" class="btn btn-ghost" data-prev>${esc(t('lvBack'))}</button>` : ''}<button type="button" class="btn btn-ghost" data-skip>${esc(t('lvSkip'))}</button><button type="button" class="btn btn-primary" data-next disabled>${esc(t('lvNext'))}</button></div>`;
    const input = box.querySelector('#lvCountIn'), loose = box.querySelector('#lvLooseIn'), next = box.querySelector('[data-next]');
    const check = ()=>{ next.disabled = !input.value.trim() && !loose?.value.trim() || [input, loose].some(i=>i?.value.trim() && !validOrderQuantity(readQuantity(i.value))); };
    lvSteppers(box, check); check();
    box.querySelectorAll('input').forEach(i=>i.onkeydown = e=>{ if(e.key === 'Enter' && !next.disabled){ e.preventDefault(); next.click(); } });
    if(box.querySelector('[data-prev]')) box.querySelector('[data-prev]').onclick = ()=>{ at--; last = ''; step(); };
    box.querySelector('[data-skip]').onclick = ()=>{ at++; last = ''; step(); };
    next.onclick = ()=>{
      const body = {qty:readQuantity(input.value) || 0, loose:loose ? readQuantity(loose.value) || 0 : 0}, now = body.qty + (r.loose ? body.loose / r.loose.per : 0);
      const same = was && was.qty === body.qty && was.loose === body.loose;
      done.set(r.itemId, {...body, r, now, off:lvKept(r) ? now - r.have : null});
      if(!same) send(r, body);
      last = r.name + ': ' + (lvKept(r) ? lvOff(r.have, now, r) : t('lvCountSaved')); haptic('selection'); at++; step();
    };
    if(!isPhoneLayout()) input.focus();
  };
  const end = async ()=>{
    box.innerHTML = `<p class="lv-intro">${esc(t('lvSaving'))}</p>`;
    await chain;
    if(!box.isConnected) return;
    const off = [...done.values()].filter(x=>x.off !== null && Math.abs(x.off) >= .02);
    box.innerHTML = `<div class="lv-end"><h2>${esc(t('lvDone')(done.size - failed.size))}</h2>${failed.size ? `<p class="lv-say bad">${esc(t('lvCountFailed')(failed.size))}</p><button type="button" class="btn btn-ghost" data-again>${esc(t('retry'))}</button>` : ''}
      ${off.length ? `<p class="lv-intro">${esc(t('lvOffLead'))}</p><ul>${off.map(x=>`<li><bdi>${esc(x.r.name)}</bdi><b>${esc(lvOff(x.r.have, x.now, x.r))}</b></li>`).join('')}</ul>` : ''}
      <div class="lv-count-do"><button type="button" class="btn btn-ghost" data-more>${esc(t('lvCountMore'))}</button><button type="button" class="btn btn-primary" data-lv-close>${esc(t('done'))}</button></div></div>`;
    box.querySelector('[data-lv-close]').onclick = ()=>lvPageClose();
    box.querySelector('[data-more]').onclick = start;
    box.querySelector('[data-again]')?.addEventListener('click', ()=>{ for(const id of [...failed]) send(done.get(id).r, done.get(id).body); end(); });
  };
  start();
}
/* ---- The smallest order worth sending to a supplier ---- */
function openLevelMinimum(sid){
  const m = lv.data.minimums[sid];
  const {el, close} = openKitchenSheet('lv-sheet', `<div class="sel-title" dir="auto">${esc(supplierName(sid))}</div>
    <p class="lv-now">${esc(t('lvMinHint'))}</p>
    <div class="rr-field"><label for="lvMinIn">${esc(t('lvMinLabel'))}</label><input id="lvMinIn" class="rr-input" type="text" inputmode="numeric" autocomplete="off" value="${m ? esc(Number(m.amount).toLocaleString('en-US')) : ''}"></div>
    ${m?.from === 'deliveries' ? `<p class="lv-say">${esc(t('lvMinFrom'))}</p>` : ''}
    <div class="form-actions">${m?.from === 'rozh' ? `<button type="button" class="btn btn-ghost" data-min-auto>${esc(t('lvMinAuto'))}</button>` : ''}<button type="button" class="btn btn-primary" data-min-save>${esc(t('save'))}</button></div>`, supplierName(sid));
  const put = (b, amount)=>withBusy(b, async ()=>{ if(await levelsSave('minimum/' + encodeURIComponent(sid), {method:'PUT', body:{amount}})){ close(); toast(t('lvMinSaved')); } });
  el.querySelector('[data-min-save]').onclick = e=>{ const text = el.querySelector('#lvMinIn').value.trim(); put(e.currentTarget, text ? readQuantity(text) || 0 : null); };
  el.querySelector('[data-min-auto]')?.addEventListener('click', e=>put(e.currentTarget, null));
}
/* ---- Busy days: both levels go up for a while ---- */
function openBusyDays(){
  const today = lv.data.today, day = d=>formatIraqDateTime(d + 'T12:00:00+03:00', {day:'numeric', month:'short'});
  const {el, close} = openKitchenSheet('lv-sheet', `<div class="sel-title">${esc(t('lvBusy'))}</div><p class="lv-now">${esc(t('lvBusyHint'))}</p>
    ${lv.data.days.length ? `<div class="lv-days">${lv.data.days.map(d=>`<div><span><b dir="auto">${esc(d.name)}</b><small>${esc(d.from === d.to ? day(d.from) : day(d.from) + ' – ' + day(d.to))} · <bdi>+${d.percent}%</bdi></small></span><button type="button" class="btn btn-ghost" data-day-off="${esc(d.id)}">${esc(t('delete'))}</button></div>`).join('')}</div>` : ''}
    <div class="rr-field"><label for="lvDayName">${esc(t('lvBusyName'))}</label><input id="lvDayName" class="rr-input" maxlength="60" autocomplete="off" placeholder="${esc(t('lvBusyEx'))}"></div>
    <div class="lv-two"><div class="rr-field"><label for="lvDayFrom">${esc(t('lvFrom'))}</label><input id="lvDayFrom" class="rr-input" type="date" dir="ltr" min="${today}" value="${today}"></div><div class="rr-field"><label for="lvDayTo">${esc(t('lvTo'))}</label><input id="lvDayTo" class="rr-input" type="date" dir="ltr" min="${today}" value="${today}"></div></div>
    ${lvStepper('lvDayUp', t('lvUp'), t('lvUpHint'), 30)}
    <div class="form-actions"><button type="button" class="btn btn-primary" data-day-add>${esc(t('lvBusyAdd'))}</button></div>`, t('lvBusy'));
  const q = s=>el.querySelector(s), add = q('[data-day-add]');
  q('#lvDayUp').dataset.least = '5';
  const check = ()=>{ if(q('#lvDayTo').value < q('#lvDayFrom').value) q('#lvDayTo').value = q('#lvDayFrom').value; add.disabled = !q('#lvDayName').value.trim() || !q('#lvDayFrom').value; };
  lvSteppers(el, check);
  el.querySelectorAll('#lvDayName,#lvDayFrom,#lvDayTo').forEach(i=>i.oninput = check);
  el.querySelectorAll('[data-step]').forEach(b=>{ b.dataset.step = String(Number(b.dataset.step) * 5); });
  check();
  add.onclick = ()=>withBusy(add, async ()=>{ if(await levelsSave('busy', {method:'POST', body:{name:q('#lvDayName').value.trim(), from:q('#lvDayFrom').value, to:q('#lvDayTo').value, percent:readQuantity(q('#lvDayUp').value)}})){ close(); toast(t('lvBusySaved')); } });
  el.querySelectorAll('[data-day-off]').forEach(b=>b.onclick = ()=>withBusy(b, async ()=>{ if(await levelsSave('busy/' + b.dataset.dayOff, {method:'DELETE'})){ close(); toast(t('lvBusyGone')); } }));
}

/* ============ Stock, Prices and Suppliers (from the receipts) ============ */
async function pricesLoad(){
  if(pw.loading) return;
  pw.loading = true;
  const account = state.account, r = await apiCached('price-watch', {quiet:true});
  if(account !== state.account) return;
  pw.loading = false;
  if(r.stale) return;
  if(r.ok && Array.isArray(r.data?.prices)){ pw.data = r.data; pw.failed = false; } else if(!pw.data) pw.failed = true;
  if(state.view === 'stock' && stk.tab && stk.tab !== 'stock') render();
}
const stockTabs = ()=>canDo('receipts') ? ['stock', 'prices', 'suppliers'] : ['stock'];
const stockTab = ()=>stockTabs().includes(stk.tab) ? stk.tab : 'stock';
function renderStockTabs(){
  const tabs = stockTabs(), now = stockTab();
  return tabs.length < 2 ? '' : `<div class="pill-seg stk-tabs" role="tablist" aria-label="${esc(t('stockTitle'))}">${tabs.map(k=>`<button type="button" class="pill-seg-btn" role="tab" aria-selected="${k === now}" data-stk-tab="${k}">${esc(t('stkTab')[k])}</button>`).join('')}</div>`;
}
/* A small line of the prices paid, oldest to newest. */
function pwLine(points){
  if(!points || points.length < 2) return '<span class="pw-line"></span>';
  const v = points.map(p=>p[1]), lo = Math.min(...v), hi = Math.max(...v), x = i=>(2 + i / (v.length - 1) * 72).toFixed(1), y = n=>(hi === lo ? 12 : 21 - (n - lo) / (hi - lo) * 18).toFixed(1);
  return `<svg class="pw-line" viewBox="0 0 76 24" aria-hidden="true"><polyline points="${v.map((n, i)=>x(i) + ',' + y(n)).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(v.length - 1)}" cy="${y(v.at(-1))}" r="2.4" fill="currentColor"/></svg>`;
}
const pwDay = d=>d ? formatIraqDateTime(d + 'T12:00:00+03:00', {day:'numeric', month:'short'}) : '';
function renderPrices(){
  if(!pw.data && !pw.loading && !pw.failed) pricesLoad();
  if(!pw.data) return pw.failed ? emptyState(t('loadFailed')) : loadingLines(6);
  if(stockTab() === 'suppliers') return renderSupplierScores();
  const all = pw.data.prices, up = all.filter(p=>p.change > 0), cheaper = all.filter(p=>p.cheaper), list = ({up, cheaper, all})[pw.sort] || all;
  const shown = pw.sort === 'cheaper' ? list.slice().sort((a, b)=>b.cheaper.less - a.cheaper.less) : pw.sort === 'all' ? list.slice().sort((a, b)=>nameCollator().compare(a.item, b.item)) : list;
  return `<p class="lv-lead">${esc(t('pwLead'))}</p>
    <div class="stk-tools">${renderCatalogSearch()}<div class="pill-seg" role="radiogroup" aria-label="${esc(t('stkTab').prices)}">${[['up', up.length], ['cheaper', cheaper.length], ['all', all.length]].map(([k, n])=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${pw.sort === k}" data-pw="${k}">${esc(t('pwFilter')[k])} <small>${n}</small></button>`).join('')}</div></div>
    ${shown.length ? `<div class="pw-list">${shown.map(p=>`<div class="pw-row" data-search-row>
      <span class="pw-name"><b dir="auto">${esc(p.item)}</b><small><bdi>${esc(p.supplier || '')}</bdi> · ${esc(pwDay(p.day))}</small>${p.cheaper ? `<small class="pw-cheap">${t('pwCheaper')(`<bdi>${esc(p.cheaper.supplier)}</bdi>`, `<bdi>${esc(stkMoney(p.cheaper.price))}</bdi>`, esc(pwDay(p.cheaper.day)), Math.round(p.cheaper.less))}</small>` : ''}</span>
      ${pwLine(p.points)}
      <span class="pw-price"><b><bdi>${esc(stkMoney(p.price))}</bdi></b><small>${esc(t('pwPer')(p.unit))}</small>${p.change ? `<small class="pw-ch ${p.change > 0 ? 'up' : 'down'}"><bdi dir="ltr">${p.change > 0 ? '+' : '−'}${Math.abs(p.change).toFixed(Math.abs(p.change) < 10 ? 1 : 0)}%</bdi> ${esc(t('pwWas'))} <bdi>${esc(stkMoney(p.was))}</bdi></small>` : ''}</span></div>`).join('')}</div>` : emptyState(t('pwNone'))}`;
}
function renderSupplierScores(){
  const list = pw.data.suppliers, part = (k, v)=>`<span class="sc-part"><small>${esc(t('scPart')[k])}</small>${v === null ? `<em>${esc(t('scFew'))}</em>` : `<b><bdi>${v}%</bdi></b><i aria-hidden="true"><u style="width:${v}%"></u></i>`}</span>`;
  return `<p class="lv-lead">${esc(t('scLead'))}</p>
    ${list.length ? `<div class="sc-list">${list.map(s=>`<section class="sc-card" data-search-row><header><span><b dir="auto">${esc(s.name || supplierName(s.supplierId))}</b><small>${esc(t('scDeliveries')(s.deliveries))} · <bdi>${esc(stkMoney(s.spent))}</bdi></small></span>${s.score === null ? `<em class="sc-num few">${esc(t('scFewShort'))}</em>` : `<strong class="sc-num" aria-label="${esc(t('scScore')(s.score))}">${s.score}</strong>`}</header>
      <div class="sc-parts">${['onTime', 'complete', 'steady'].map(k=>part(k, s[k])).join('')}</div></section>`).join('')}</div>` : emptyState(t('pwNone'))}`;
}
function attachStockTabs(){
  document.querySelectorAll('[data-stk-tab]').forEach(b=>b.onclick = ()=>{ stk.tab = b.dataset.stkTab; state.catalogQuery = ''; render(); });
  document.querySelectorAll('[data-pw]').forEach(b=>b.onclick = ()=>{ pw.sort = b.dataset.pw; render(); });
}

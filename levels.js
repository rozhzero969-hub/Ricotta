/* Order levels (Rozh, 2026-12-23): for each item, "warn me below" and "always keep". Rico orders from these
   and the stock, never by guessing (the rules: supabase/functions/_shared/order-levels.js; the server works
   everything out and answers every change with the whole board). One page inside Manage: the orders that are
   ready, then every item. Also Stock's Prices and Suppliers pages, from the receipts.
   Depends on: state, t, esc, api, apiCached, render, toast, canDo, unitLabel, supplierName, setLineUnit,
   persistCartDraft, openKitchenSheet, showConfirm, renderCatalogSearch, attachCatalogSearch, stkMoney. */
const lv = {data:null, loading:false, failed:false, filter:'all', generation:0};
const pw = {data:null, loading:false, failed:false, sort:'up'};
function levelsReset(){ Object.assign(lv, {data:null, loading:false, failed:false, filter:'all', generation:lv.generation + 1}); Object.assign(pw, {data:null, loading:false, failed:false, sort:'up'}); }
const lvNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
const lvUnit = r=>unitLabel(r.unitId) || r.unit || '';
/* "2 sets" as one run in the screen's own direction, so a Kurdish unit never swaps places with its number. */
const lvQty = (n, r)=>`<bdi dir="${isRtl() ? 'rtl' : 'ltr'}">${esc(lvNum(n))} ${esc(lvUnit(r))}</bdi>`;
const lvZone = z=>z === '*' ? t('lvAllZones') : z === 'Main Storage' ? t('stockMain') : z;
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
/* Every change: sent, and the answer is the new board. */
async function levelsSave(path, opts){
  const r = await api('order-levels/' + path, opts);
  if(!r.ok || !Array.isArray(r.data?.rows)){
    toast(t({pack_needed:'lvPackFirst', not_linked:'lowAlertNeedsLink', invalid_level:'lvKeepUnder', forbidden:'ricoNoAccess', gone:'lvGone'}[r.data?.error] || 'saveFailed'), 'error');
    return false;
  }
  lv.data = r.data;
  // The Order screen shows the same levels: the item's own flag follows at once.
  for(const row of r.data.rows){
    const item = state.items.find(i=>i.id === row.itemId); if(!item) continue;
    if(!row.level) delete item.level;
    else item.level = {warn:row.level.warn, keep:row.level.keep, have:row.have ?? 0, unitId:row.unitId, zone:row.zone, low:row.have !== undefined && row.have < row.level.warn - 1e-6};
  }
  if(state.view === 'levels') render();
  return true;
}
const LV_STOPS = {gone:'lvStopGone', mixed:'lvStopMixed', pack:'lvStopPack', unit:'lvStopUnit', way:'lvStopWay', nolink:'lvStopLink'};
/* What the row says on its right: how many Rico orders, or why nothing. */
function lvState(r){
  if(LV_STOPS[r.state]) return {cls:'ask', html:esc(t(LV_STOPS[r.state]))};
  if(!r.level) return {cls:'', html:''};
  if(r.state === 'low') return {cls:'low', html:lvQty(r.order, r)};
  if(r.state === 'waiting') return {cls:'way', html:esc(t('lvWaiting'))};
  return {cls:'ok', html:esc(t('lvEnough'))};
}
/* The bar: what is there, what is on the way, and the two marks. */
function lvBar(r){
  if(!r.level || r.have === undefined) return '';
  const keep = r.keepNow || r.level.keep, warn = r.warnNow ?? r.level.warn, full = Math.max(keep * 1.15, r.have + r.way, 1), pct = n=>Math.max(0, Math.min(100, n / full * 100)).toFixed(1) + '%';
  return `<span class="lv-bar ${r.state === 'low' ? 'low' : ''}" aria-hidden="true"><i class="way" style="width:${pct(r.have + r.way)}"></i><i class="have" style="width:${pct(r.have)}"></i><u style="inset-inline-start:${pct(warn)}"></u><u class="keep" style="inset-inline-start:${pct(keep)}"></u></span>`;
}
function lvHave(r){
  if(r.have === undefined && !r.level){ const n = r.zone === '*' ? Object.values(r.zones || {}).reduce((a, b)=>a + b, 0) : r.zones?.[r.zone] || 0; return r.factor ? lvQty(n, r) : '·'; }
  return r.have === undefined ? '·' : lvQty(r.have, r);
}
function lvRowHtml(r){
  const s = lvState(r), l = r.level;
  return `<div class="lv-row${l ? '' : ' none'}" role="button" tabindex="0" data-search-row data-lv="${esc(r.itemId)}" data-search-text="${esc(r.name + ' ' + (supplierName(r.supplierId) || ''))}">
    <span class="lv-name"><b dir="auto">${esc(r.name)}</b><small>${esc(supplierName(r.supplierId) || t('noSupplier'))} · ${esc(lvZone(r.zone))}</small>${lvBar(r)}</span>
    <span class="lv-c" data-l="${esc(t('lvHave'))}">${lvHave(r)}</span>
    <span class="lv-c" data-l="${esc(t('lvWay'))}">${r.way ? lvQty(r.way, r) : '·'}</span>
    <span class="lv-c" data-l="${esc(t('lvWarn'))}">${l ? lvQty(r.warnNow ?? l.warn, r) : '·'}</span>
    <span class="lv-c" data-l="${esc(t('lvKeep'))}">${l ? lvQty(r.keepNow ?? l.keep, r) : '·'}</span>
    <span class="lv-c lv-do ${s.cls}" data-l="${esc(t('lvOrders'))}">${l || LV_STOPS[r.state] ? `<b>${s.html}</b>` : lv.data.canEdit ? `<b class="lv-set">${esc(t('lvSet'))}</b>` : '·'}</span>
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
  const d = lv.data, set = d.rows.filter(r=>r.level), low = set.filter(r=>r.state === 'low'), ask = d.rows.filter(r=>r.level && LV_STOPS[r.state]), none = d.rows.filter(r=>!r.level);
  const filters = [['all', d.rows.length], ['low', low.length], ['ask', ask.length], ['none', none.length]].filter(([k, n])=>k === 'all' || n);
  if(!filters.some(([k])=>k === lv.filter)) lv.filter = 'all';
  const rank = r=>r.state === 'low' ? 0 : r.level && LV_STOPS[r.state] ? 1 : r.state === 'waiting' ? 2 : r.level ? 3 : 4;
  const list = ({all:d.rows, low, ask, none})[lv.filter].slice().sort((a, b)=>rank(a) - rank(b) || nameCollator().compare(a.name, b.name));
  const read = d.at ? stockSeenAt(d.at) : null, old = d.stale && stockIsOld(read);
  return `<p class="lv-lead">${esc(t('lvLead'))}</p>
    ${old || !read ? `<p class="lv-stale" role="status">${esc(read ? t('lvStale')(timeAgo(read)) : t('rrNoCatalog'))}</p>` : ''}
    ${d.busy ? `<p class="lv-busy">${esc(t('lvBusyNow')(d.busy.name, d.busy.percent))}</p>` : ''}
    ${d.orders.length ? `<h2 class="lv-h">${esc(t('lvReady'))}</h2><div class="lv-orders">${d.orders.map(lvOrderHtml).join('')}</div>` : ''}
    <h2 class="lv-h">${esc(t('lvItems'))}</h2>
    <div class="stk-tools">${renderCatalogSearch()}
      <div class="pill-seg lv-filter" role="radiogroup" aria-label="${esc(t('lvItems'))}">${filters.map(([k, n])=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${lv.filter === k}" data-lv-filter="${k}">${esc(t('lvFilter')[k])} <small>${n}</small></button>`).join('')}</div>
      ${d.canEdit ? `<button type="button" class="btn btn-ghost" data-lv-busy>${ICON_CALENDAR}<span>${esc(t('lvBusy'))}</span></button>` : ''}</div>
    <div class="lv-list"><div class="lv-head" aria-hidden="true"><span>${esc(t('typeItem'))}</span><span>${esc(t('lvHave'))}</span><span>${esc(t('lvWay'))}</span><span>${esc(t('lvWarn'))}</span><span>${esc(t('lvKeep'))}</span><span>${esc(t('lvOrders'))}</span></div>${list.map(lvRowHtml).join('')}</div>
    ${d.unlinked.length ? `<p class="stk-note">${esc(t('lvUnlinked')(d.unlinked.length))}</p>` : ''}`;
}
function attachLevels(){
  attachCatalogSearch();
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
  document.querySelector('[data-lv-busy]')?.addEventListener('click', openBusyDays);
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
/* ---- One item ---- */
const lvStepper = (id, label, hint, value)=>`<div class="lv-step"><span><label for="${id}">${esc(label)}</label><small>${esc(hint)}</small></span><div class="stepper"><button type="button" class="step-btn" data-step="-1" aria-label="${esc(t('decreaseQty')(label))}">−</button><input class="qty-input" id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(String(value))}"><button type="button" class="step-btn" data-inc data-step="1" aria-label="${esc(t('increaseQty')(label))}">+</button></div></div>`;
function lvSteppers(root, changed){
  root.querySelectorAll('.stepper').forEach(s=>{
    const input = s.querySelector('input'), least = Number(input.dataset.least) || 0;
    s.querySelectorAll('[data-step]').forEach(b=>b.onclick = ()=>{ haptic('selection'); input.value = String(Math.max(least, roundQuantity((readQuantity(input.value) || 0) + Number(b.dataset.step)))); changed(); });
    input.oninput = changed;
    input.onfocus = ()=>input.select();
  });
}
function openLevel(id){
  const r = lv.data?.rows.find(x=>x.itemId === id); if(!r) return;
  if(!lv.data.canEdit){ toast(t('ricoNoAccess')); return; }
  if(r.state === 'gone' || r.state === 'mixed'){ if(canDo('catalog')) openStockLinkSheet(id); return; }
  const l = r.level, hint = l?.hint, unit = lvUnit(r), zones = [...new Set([r.zone, 'Main Storage', ...Object.keys(r.zones || {}), ...lv.data.zones])].filter(z=>z && z !== '*');
  const askPack = !r.factor || !!l?.pack;
  const {el, close} = openKitchenSheet('lv-sheet', `<div class="sel-title" dir="auto">${esc(r.name)}</div>
    <p class="lv-now">${r.factor ? t('lvNow')(lvHave(r), esc(lvZone(r.zone))) : esc(t('lvStopPack'))}${r.way ? ' · ' + t('lvNowWay')(lvQty(r.way, r)) : ''}</p>
    ${hint ? `<div class="lv-hint"><p>${esc(t('lvHint')(hint.times, lvNum(hint.warn), lvNum(hint.keep), unit))}</p><div><button type="button" class="btn btn-primary" data-hint-use>${esc(t('lvHintUse'))}</button><button type="button" class="btn btn-ghost" data-hint-off>${esc(t('ricoNotNow'))}</button></div></div>` : ''}
    ${lvStepper('lvWarnIn', t('lvWarn'), t('lvWarnHint')(unit), l ? l.warn : 0)}
    ${lvStepper('lvKeepIn', t('lvKeep'), t('lvKeepHint')(unit), l ? l.keep : 0)}
    ${askPack ? `<div class="rr-field"><label for="lvPackIn">${esc(t('lvPack')(unit, unitWord(r.base)))}</label><input id="lvPackIn" class="rr-input" type="text" inputmode="decimal" autocomplete="off" value="${l?.pack ? esc(String(l.pack)) : ''}"></div>` : ''}
    <div class="rr-field"><label for="lvZoneIn">${esc(t('lvCountIn'))}</label><select id="lvZoneIn" class="rr-input">${zones.map(z=>`<option value="${esc(z)}" ${z === r.zone ? 'selected' : ''}>${esc(lvZone(z))}${r.zones?.[z] ? ' · ' + esc(lvNum(r.zones[z]) + ' ' + unit) : ''}</option>`).join('')}<option value="*" ${r.zone === '*' ? 'selected' : ''}>${esc(t('lvAllZones'))}</option></select></div>
    <p class="lv-say" aria-live="polite"></p>
    <div class="form-actions">${l ? `<button type="button" class="btn btn-ghost lv-off" data-lv-off>${esc(t('lvRemove'))}</button>` : ''}<button type="button" class="btn btn-primary" data-lv-save>${esc(t('save'))}</button></div>`, r.name);
  const warn = el.querySelector('#lvWarnIn'), keep = el.querySelector('#lvKeepIn'), pack = el.querySelector('#lvPackIn'), zone = el.querySelector('#lvZoneIn'), say = el.querySelector('.lv-say'), save = el.querySelector('[data-lv-save]');
  const read = ()=>({warn:readQuantity(warn.value) || 0, keep:readQuantity(keep.value) || 0, pack:pack && pack.value.trim() ? readQuantity(pack.value) : null, zone:zone.value});
  // The answer in words while the numbers change: what Rico would order right now.
  const paint = ()=>{
    const v = read(), have = !r.factor ? null : v.zone === '*' ? Object.values(r.zones || {}).reduce((a, b)=>a + b, 0) : r.zones?.[v.zone] || 0;
    const bad = !(v.keep > 0) ? '' : v.warn > v.keep ? t('lvKeepUnder') : !r.factor && !(v.pack > 0) ? t('lvPackFirst') : null;
    save.disabled = bad !== null;
    const order = have === null ? 0 : have + r.way < v.warn - .02 ? Math.max(0, Math.ceil(v.keep - have - r.way - .02)) : 0;
    say.classList.toggle('bad', !!bad);
    say.innerHTML = bad !== null ? esc(bad) : have === null ? '' : order ? t('lvSayOrder')(lvQty(order, r)) : esc(t('lvSayNone'));
  };
  lvSteppers(el, paint); zone.onchange = paint; if(pack) pack.oninput = paint;
  paint();
  const path = 'item/' + encodeURIComponent(id);
  save.onclick = ()=>withBusy(save, async ()=>{ if(await levelsSave(path, {method:'PUT', body:read()})){ close(); toast(t('lvSaved')); } });
  el.querySelector('[data-lv-off]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ if(await levelsSave(path, {method:'DELETE'})){ close(); toast(t('lvRemoved'), 'ok', {undo:()=>levelsSave(path, {method:'PUT', body:{warn:l.warn, keep:l.keep, pack:l.pack, zone:r.zone}})}); } }));
  el.querySelector('[data-hint-use]')?.addEventListener('click', ()=>{ warn.value = String(hint.warn); keep.value = String(hint.keep); el.querySelector('.lv-hint').remove(); paint(); });
  el.querySelector('[data-hint-off]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ if(await levelsSave(path + '/hint-off', {method:'POST', body:{}})) el.querySelector('.lv-hint')?.remove(); }));
}
const unitWord = name=>name || '';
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

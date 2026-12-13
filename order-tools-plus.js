/* Helpers for the Order screen, worked out from the orders kept on this phone: an item's usual amount,
   the usual order for a weekday, and swiping an item for its usual amount. Nothing here sends anything. */

/* An item's amounts in past orders, oldest first. */
function itemAmounts(id, item = null){
  const out = [];
  [...state.history].sort((a, b)=>Date.parse(a.date) - Date.parse(b.date)).forEach(o=>(o.entries || []).forEach(e=>(e.items || []).forEach(it=>{ if(it.itemId === id && Number(it.qty) > 0 && (!item || (item.supplierId && e.supplierId===item.supplierId && it.unit===item.unit))) out.push(Number(it.qty)); })));
  return out;
}
function usualAmount(id){
  const item = state.items.find(i=>i.id===id);
  return item ? repeatedAmount(itemAmounts(id,item)) : 0;
}
function repeatedAmount(list){
  const counts = new Map();
  for(const q of list) if(validOrderQuantity(q) && q>0) counts.set(q,(counts.get(q)||0)+1);
  const [first,second] = [...counts].sort((a,b)=>b[1]-a[1]);
  return first && first[1]>=2 && first[1]!==second?.[1] ? first[0] : 0;
}
/* Count sent orders separately per supplier. A quantity must actually repeat and
   have a unique lead. Never carry an item's previous supplier or unit forward. */
function weekdayOrder(day = erbilNow().weekday, scope = state.orderTab || 'all'){
  const items = new Map(orderableItems().filter(i=>i.supplierId && (scope==='all' || scope===i.supplierId)).map(i=>[i.id,i]));
  const visits = new Map(), amounts = new Map();
  for(const order of state.history){
    if(new Date(Date.parse(order.date)+10800000).getUTCDay()!==day) continue;
    const suppliers = new Set(), totals = new Map();
    for(const entry of order.entries || []){
      for(const past of entry.items || []){
        const item = items.get(past.itemId);
        if(!item || item.supplierId!==entry.supplierId || item.unit!==past.unit) continue;
        suppliers.add(item.supplierId);
        totals.set(item.id,(totals.get(item.id) || 0)+Number(past.qty));
      }
    }
    for(const id of suppliers) visits.set(id,1+(visits.get(id)||0));
    for(const [id,q] of totals){
      if(!validOrderQuantity(q) || q<=0) continue;
      const list = amounts.get(id) || [];
      list.push(roundQuantity(q));
      amounts.set(id,list);
    }
  }
  const lines = [];
  for(const [id,list] of amounts){
    const item = items.get(id);
    if(list.length<2 || list.length*2<visits.get(item.supplierId)) continue;
    const qty = repeatedAmount(list);
    if(!qty) continue;
    lines.push({id,qty,item});
  }
  return lines;
}
function usualStock(item){
  const st = item.stock, count = st?.count;
  if(!item.stockItem || !st?.at || !count || st.missing || st.gone?.length || st.kinds?.length>1 || !Number.isFinite(count.qty)) return null;
  const at = stockSeenAt(st.at);
  if(!at || stockIsOld(at)) return null;
  const unit = state.units.find(u=>u.id===item.unit);
  const key = v=>String(v||'').trim().toLowerCase();
  if(!key(count.unit) || ![unit?.en,unit?.ku,unit?.ar].some(u=>key(u)===key(count.unit))) return null;
  return Math.max(0,count.qty);
}
function loadWeekdayOrder(){
  const scope = state.orderTab, account = state.account, kind = orderKind(), day = erbilNow().weekday;
  const lines = weekdayOrder(day,scope).map(line=>({...line,stock:usualStock(line.item)}));
  const title = t('usualTitle')(weekdayName(day));
  const groups = new Map();
  lines.forEach(({item,qty,stock},index)=>{
    const current = Number(state.cart[item.id]||0);
    const add = Math.max(current,roundQuantity(qty-(stock??0)));
    const group = groups.get(item.supplierId) || [];
    group.push(`<label><span dir="auto">${esc(item.name)}${stock===null?'':`<small>${esc(t('usualStock')(stock,unitLabel(item.unit)))}</small>`}</span>
      <bdi><input type="text" inputmode="decimal" dir="ltr" data-usual="${index}" value="${add}" maxlength="12"> ${esc(unitLabel(item.unit))}</bdi></label>`);
    groups.set(item.supplierId,group);
  });
  const sheet = openKitchenSheet('usual-sheet',`
    <header class="sheet-handle-zone"><h2>${esc(title)}</h2><button type="button" aria-label="${esc(t('cancel'))}" data-dismiss>${ICON_CLOSE_SM}</button></header>
    <p>${esc(scope==='all'?t('usualAll'):supplierName(scope))} · ${esc(t(lines.length?'usualHint':'usualEmpty'))}</p>
    <div class="usual-list">${[...groups].map(([id,rows])=>`${scope==='all'?`<h3 dir="auto">${esc(supplierName(id))}</h3>`:''}<section>${rows.join('')}</section>`).join('')}</div>
    <button type="button" data-update class="btn btn-primary">${esc(t(lines.length?'usualUpdate':'done'))}</button>`,title,{returnFocus:document.getElementById('dayOrderBtn')});
  const {el,close} = sheet;
  el.querySelector('[data-dismiss]').onclick = ()=>close();
  el.querySelector('[data-update]').onclick = ()=>{
    if(!lines.length || account!==state.account || scope!==state.orderTab || kind!==orderKind()){close(); return;}
    const changes = [];
    for(const input of el.querySelectorAll('[data-usual]')){
      const {id,item,stock,qty:usual} = lines[Number(input.dataset.usual)];
      const raw = foldText(input.value.trim()).replace(/[٫,]/g,'.'), q = Number(raw);
      if(!/^(?:\d+\.?\d*|\.\d+)$/.test(raw) || !validOrderQuantity(q)){
        input.focus(); input.select(); toast(t('usualInvalid'),'warn'); return;
      }
      const before = Number(state.cart[id]||0);
      if(q>before) changes.push({id,item,before,q,usual,stock});
    }
    const fresh = new Map(weekdayOrder().map(l=>[l.id,l]));
    if(day!==erbilNow().weekday || changes.some(({id,item,usual,stock})=>{
      const next = fresh.get(id)?.item;
      return !next || fresh.get(id).qty!==usual || next.unit!==item.unit || next.supplierId!==item.supplierId || usualStock(next)!==stock;
    })){close(); loadWeekdayOrder(); return;}
    close();
    if(!changes.length) return;
    for(const {id,q} of changes) state.cart[id] = q;
    refreshOrderView();
    toast(t('dayOrderLoaded')(changes.length),'ok',{undo:()=>{
      if(state.account!==account) return;
      for(const {id,q,before} of changes){
        if(state.cart[id]!==q) continue;
        if(before) state.cart[id]=before; else delete state.cart[id];
      }
      refreshOrderView();
    }});
  };
}

/* ---------- Swipe an item for its usual amount ---------- */
function attachSwipeUsual(root){
  if(!featureOn('swipe') || !root) return;
  root.querySelectorAll('.item-row').forEach(row=>{
    let start = null;
    row.addEventListener('pointerdown', e=>{ if(e.pointerType !== 'mouse' && !e.target.closest('.stepper')) start = {x:e.clientX, y:e.clientY}; }, {passive:true});
    row.addEventListener('pointermove', e=>{
      if(!start) return;
      const dx = (e.clientX - start.x) * (isRtl() ? -1 : 1), dy = Math.abs(e.clientY - start.y);
      if(dy > 24){ start = null; row.style.transform = ''; return; }
      if(dx > 0 && dx > dy) row.style.transform = `translateX(${(isRtl() ? -1 : 1) * Math.min(dx, 80)}px)`;
    }, {passive:true});
    const end = e=>{
      if(!start) return;
      const dx = (e.clientX - start.x) * (isRtl() ? -1 : 1);
      start = null; row.style.transform = '';
      if(dx < 70) return;
      const id = row.dataset.itemId, usual = usualAmount(id);
      if(!usual){ toast(t('swipeNoUsual')); return; }
      if(state.cart[id] === usual) return;
      const before = state.cart[id] || 0;
      state.cart[id] = usual;
      persistCartDraft(); refreshOrderView(id);
      toast(t('swipeAdded')(usual, unitLabel(state.items.find(i=>i.id === id)?.unit)), 'ok', {undo:()=>{ if(before) state.cart[id] = before; else delete state.cart[id]; persistCartDraft(); refreshOrderView(id); }});
    };
    row.addEventListener('pointerup', end, {passive:true});
    row.addEventListener('pointercancel', ()=>{ start = null; row.style.transform = ''; }, {passive:true});
  });
}


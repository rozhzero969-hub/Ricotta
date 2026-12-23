/* Helpers for the Order screen, worked out from the orders kept on this phone: an item's usual amount
   and swiping an item for its usual amount. Nothing here sends anything. */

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
      if(state.cart[id] === usual && !cartUnits()[id]) return;
      const before = state.cart[id] || 0, unit = cartUnits()[id];
      state.cart[id] = usual; setLineUnit(id, null);
      persistCartDraft(); refreshOrderView(id);
      toast(t('swipeAdded')(usual, unitLabel(state.items.find(i=>i.id === id)?.unit)), 'ok', {undo:()=>{ if(before){ state.cart[id] = before; setLineUnit(id, unit); } else delete state.cart[id]; persistCartDraft(); refreshOrderView(id); }});
    };
    row.addEventListener('pointerup', end, {passive:true});
    row.addEventListener('pointercancel', ()=>{ start = null; row.style.transform = ''; }, {passive:true});
  });
}


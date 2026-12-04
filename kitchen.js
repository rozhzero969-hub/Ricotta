/* Ricotta Orders -- the kitchen's shared things.
   - The kitchen streak: one fire for the whole kitchen. Every Baghdad day
     with at least one sent order adds a day; it stays grey until today's
     first order, then lights up. A whole day with no order puts it out, and
     Ricotta Assistant can bring it back (free, for 7 days). The fire changes colour as it
     grows, and milestones (7, 14, 30, 60, 100, 200...) get a celebration.
   - Ricotta Assistant's monthly report card in History, with "Save this month" (an Excel
     file and a printable report) before History is cleared.
   - Ricotta Assistant's fun facts from this month's orders.
   - Undo: Rozh can take back an order she sent for 15 minutes. Only she
     removes orders; Yunis asks her.
   The server keeps the streak; this file only shows it.
   Depends on (runtime only): state, t, esc, api, render, goView, toast,
   showConfirm, showAlert, modalAboveSheet, ricoFace, ricoAsk, formatIraqDateTime, timeAgo,
   accountLabel, unitLabel, supplierName, isRozha. */

/* ---------- The streak ---------- */
const STREAK_GOALS = [7,14,30,60,100,150,200,300,365,500,1000];
/* The fire's colour by length: ember, flame, blaze, violet, blue, gold. */
function streakTier(n){ return n >= 200 ? 'gold' : n >= 100 ? 'blue' : n >= 60 ? 'violet' : n >= 30 ? 'blaze' : n >= 7 ? 'flame' : 'ember'; }
let streakMarkSequence = 0;
/* The fire: three tongues (outer, middle and a hot core) that sway on their own, slightly out of step, so
   it reads as a real flame. Only transforms move (no layout, no paint), and the whole thing stops with
   Reduce Motion, while the app is out of sight or the battery is low (html.still). */
function renderStreakMark(){
  const id = "rsf" + (++streakMarkSequence);
  return `<svg class="flame" viewBox="0 0 24 30" aria-hidden="true"><defs>`
    + `<linearGradient id="${id}a" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="var(--f1)"/><stop offset=".75" stop-color="var(--f2)"/><stop offset="1" stop-color="var(--f2)" stop-opacity=".7"/></linearGradient>`
    + `<linearGradient id="${id}b" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="var(--f2)"/><stop offset="1" stop-color="var(--f3)"/></linearGradient>`
    + `<radialGradient id="${id}c" cx=".5" cy=".75" r=".6"><stop offset="0" stop-color="#fffdf2"/><stop offset="1" stop-color="var(--f3)"/></radialGradient></defs>`
    + `<path class="fl-out" d="M12 .6C13.2 6.4 18.9 9.6 20.6 16.2C22.4 23.6 17.7 29.2 12 29.2S1.6 24.2 3.3 17.4C4.3 13.4 7 11.8 7.5 8.1C9.7 9.8 10.5 11.8 10.3 14C12.7 11.4 13.5 6 12 .6Z" fill="url(#${id}a)"/>`
    + `<path class="fl-mid" d="M12.3 7.2C13.3 11.6 17.6 14.2 18.1 19.2C18.6 24.6 15.7 28.4 12 28.4S5.4 25.4 5.9 20.7C6.3 17.7 8.3 16.4 8.9 13.6C10.2 15 10.7 16.4 10.6 17.8C12.5 15.6 13.1 11.2 12.3 7.2Z" fill="url(#${id}b)"/>`
    + `<path class="fl-core" d="M12 15.6C12.8 18.4 15.2 20 15.2 23.1C15.2 25.8 13.8 27.6 12 27.6S8.8 26 8.8 23.7C8.8 21.6 10.4 20.6 10.9 18.7C11.4 19.5 11.7 20.3 11.7 21.1C12.6 19.7 12.6 17.5 12 15.6Z" fill="url(#${id}c)"/></svg>`;
}
/* How far the streak is to its next goal (0 to 1), for the ring around the fire. */
function streakProgress(n){
  const goal = nextGoal(n), prev = [0, ...STREAK_GOALS].filter(g=>g <= n).pop() || 0;
  return Math.max(0, Math.min(1, (n - prev) / (goal - prev)));
}
/* The ring that fills toward the next goal, in the streak's colours. size and stroke in px. */
function streakRing(n, size, stroke){
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, id = "rsr" + (++streakMarkSequence), p = streakProgress(n);
  return `<svg class="streak-ring-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--f2)"/><stop offset="1" stop-color="var(--f1)"/></linearGradient></defs>`
    + `<circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>`
    + `<circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#${id})" stroke-width="${stroke}" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.max(p * 100, 0.01).toFixed(2)} 100" style="--p:${(p * 100).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function streakNow(){ return state.streak || {count:0, best:0, lit:false, alive:false, recoverable:0}; }
function renderStreakChip(s = streakNow()){
  const n = s.count;
  return `<button type="button" class="chip streak-chip tier-${streakTier(n)}${s.lit ? ' lit' : ''}${!n && s.recoverable ? ' broken' : ''}" id="streakChip" aria-label="${esc(t('streakChip')(n))}"><span class="streak-coin">${renderStreakMark()}</span><b>${n}</b></button>`;
}
function paintStreakChip(pop){
  const old = document.getElementById('streakChip');
  if(!old) return;
  old.outerHTML = renderStreakChip();
  const chip = document.getElementById('streakChip');
  chip.onclick = openStreakSheet;
  if(pop && !reducedMotion()){
    chip.classList.add('ignite'); setTimeout(()=>chip.classList.remove('ignite'), 1200);
    // The flame flares up and the new count rolls in from below.
    chip.querySelectorAll('.flame').forEach(flame=>flame.animate?.([{transform:'scale(1) rotate(0)'}, {transform:'scale(1.3) rotate(-6deg)'}, {transform:'scale(1.15) rotate(5deg)'}, {transform:'none'}], {duration:700, easing:'cubic-bezier(.32,.72,0,1)'}));
    chip.querySelector('b')?.animate?.([{transform:'translateY(60%)', opacity:0}, {transform:'none', opacity:1}], {duration:360, delay:120, easing:'cubic-bezier(.32,.72,0,1)', fill:'backwards'});
  }
}
/* ---------- The dollar rate ----------
   The rate Ricotta Restaurant uses ($100 = …), read by Cloud Ricotta Assistant every 5 minutes. A small pill in the top
   bar for everyone: green with ▲ when the dollar went up since yesterday, red with ▼ when it went down,
   plain when it didn't move. Tap it for $1, the change, the last 7 days and when it was read. */
let fxData = null, fxTimer = 0, fxBusy = false;
const fxNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
const fxDir = d=>!d || !d.change ? 'flat' : d.change > 0 ? 'up' : 'down';
const fxArrow = dir=>dir === 'up' ? '▲' : dir === 'down' ? '▼' : '';
function renderFxChip(){
  const d = fxData;
  if(!d?.rate) return `<button type="button" class="chip fx-chip flat" id="fxChip" hidden aria-label="${esc(t('fxTitle'))}"></button>`;
  // The pill compares with the rate before this one, not with 24 hours ago: 166,000 to 165,000 and back to
  // 166,000 shows a green +1,000, never a grey "no change".
  const ref = d.last ?? d.day, dir = fxDir(ref), ch = ref?.change || 0;
  const sign = dir === 'up' ? '+' : dir === 'down' ? '−' : '';
  return `<button type="button" class="chip fx-chip ${dir}${d.stale ? ' stale' : ''}" id="fxChip" dir="ltr" aria-label="${esc(t('fxChipLabel')(fxNum(d.rate), dir === 'flat' ? '' : sign + fxNum(Math.abs(ch))))}">
    <span class="fx-badge" aria-hidden="true">${dir === 'flat' ? '–' : fxArrow(dir)}</span><span class="fx-cur">$100</span><span class="fx-sep" aria-hidden="true">=</span><b class="fx-val">${esc(fxNum(d.rate))}</b>${dir !== 'flat' ? `<span class="fx-delta">${sign}${esc(fxNum(Math.abs(ch)))}</span>` : ''}</button>`;
}
function paintFxChip(changed){
  const old = document.getElementById('fxChip');
  if(!old) return;
  old.outerHTML = renderFxChip();
  const chip = document.getElementById('fxChip');
  chip.onclick = openFxSheet;
  // A new rate: the number rolls in and the pill glows once in its colour.
  if(changed && !reducedMotion()){
    chip.querySelector('.fx-val')?.animate?.([{transform:'translateY(55%)', opacity:0}, {transform:'none', opacity:1}], {duration:380, easing:'cubic-bezier(.32,.72,0,1)'});
    chip.classList.add('fx-flash'); setTimeout(()=>chip.classList.remove('fx-flash'), 1400);
  }
  // An open sheet takes the new numbers, unless the converter is being typed in.
  const sheet = document.querySelector('.fx-sheet:not(.out) .fx-body');
  if(sheet && !sheet.contains(document.activeElement)){ sheet.innerHTML = fxSheetBody(); fxBindConvert(sheet); }
}
async function fxLoad(){
  if(fxBusy || !state.account) return;
  fxBusy = true;
  try{
    const r = await api('fx', {quiet:true});
    if(r.ok && r.data){
      const was = fxData?.rate; fxData = r.data; paintFxChip(was != null && was !== r.data.rate);
      // Kept on this device, so the pill shows the last known rate with no connection.
      try{ lset('fxLast', r.data); }catch(_){}
      // The stock's last read time comes along: a label that said "read 45 min ago" because nothing
      // changed is put right (the screens that show it are drawn again only when it matters).
      if(typeof r.data.stockAt === 'string' && r.data.stockAt !== state.stockCheckedAt){
        state.stockCheckedAt = r.data.stockAt;
        if(document.querySelector('.stock-old')){
          if(state.view === 'order') refreshOrderView();
          else if(state.view === 'stock') render();
        }
      }
    }
  } finally { fxBusy = false; }
}
/* Read when the app opens, every 2 minutes while it is on screen, and when it comes back. */
function fxStart(){
  clearInterval(fxTimer);
  // Offline or before the first read: the last rate this device saw (marked as old in the sheet).
  if(!fxData){ const kept = lget('fxLast'); if(kept?.rate){ fxData = {...kept, stale:kept.stale || !navigator.onLine}; paintFxChip(false); } }
  fxLoad();
  fxTimer = setInterval(()=>{ if(!document.hidden) fxLoad(); }, 120_000);
}
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden && state.account) fxLoad(); });
/* The rate at the end of each of the last 7 days (and now), from the changes kept on the server. */
function fxDays(d){
  const pts = [...(d.week || [])].map(p=>({t:Date.parse(p.at), r:p.rate})).sort((a, b)=>a.t - b.t);
  const at = t=>{ let r = d.day?.from ?? pts[0]?.r ?? d.rate; for(const p of pts) if(p.t <= t) r = p.r; return r; };
  const out = [], now = Date.now();
  for(let i = 6; i >= 1; i--){ const t = now - i * 86_400_000; out.push({t, r:at(t)}); }
  out.push({t:now, r:d.rate});
  return out;
}
/* A smooth line through the days, with a soft fill under it and the weekdays below. */
function fxChart(d){
  const days = fxDays(d), ys = days.map(p=>p.r), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const W = 320, H = 110, pad = 10, X = i=>(i / (days.length - 1)) * W, Y = r=>H - pad - ((r - lo) / span) * (H - pad * 2 - 6);
  const P = days.map((p, i)=>[X(i), Y(p.r)]);
  let line = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for(let i = 0; i < P.length - 1; i++){
    const [x0, y0] = P[Math.max(0, i - 1)], [x1, y1] = P[i], [x2, y2] = P[i + 1], [x3, y3] = P[Math.min(P.length - 1, i + 2)];
    const c1 = [x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6], c2 = [x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6];
    line += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  const dir = fxDir(d.last ?? d.day), last = P.at(-1);
  const wd = new Intl.DateTimeFormat(state.lang === 'ar' ? 'ar-IQ' : state.lang === 'ku' ? 'ckb' : 'en-US', {weekday:'short', timeZone:'Asia/Baghdad'});
  const labels = days.map((p, i)=>i === days.length - 1 ? t('fxToday') : wd.format(new Date(p.t)));
  return `<div class="fx-chart ${dir}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="fxFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--fx-line)" stop-opacity=".28"/><stop offset="1" stop-color="var(--fx-line)" stop-opacity="0"/></linearGradient></defs>
      <path d="${line} L${W} ${H} L0 ${H} Z" fill="url(#fxFill)"/><path d="${line}" fill="none" stroke="var(--fx-line)" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="4" fill="var(--fx-line)"/></svg>
    <div class="fx-days">${labels.map(l=>`<span>${esc(l)}</span>`).join('')}</div></div>`;
}
function fxSheetBody(){
  const d = fxData;
  if(!d?.rate) return `<p class="fx-src">${esc(t('fxNone'))}</p>`;
  const dir = fxDir(d.day), ch = d.day?.change || 0, days = fxDays(d), ys = [...days.map(p=>p.r), d.rate];
  const read = d.readAt ? formatIraqDateTime(d.readAt, {hour:'numeric', minute:'2-digit'}) : '';
  const yest = d.day?.from ?? null;
  const row = (k, v, cls = '')=>`<div class="fx-row"><span>${esc(k)}</span><b class="${cls}" dir="ltr">${v}</b></div>`;
  return `<div class="fx-head"><span>${esc(t('fxTitle'))}</span><span class="fx-live${d.stale ? ' old' : ''}"><i></i>${esc(d.stale ? t('fxOld') : t('fxLive'))}</span></div>
    <div class="fx-tiles"><div class="fx-tile"><span>$100 USD</span><b dir="ltr">${esc(fxNum(d.rate))}</b></div><div class="fx-tile"><span>$1 USD</span><b dir="ltr">${esc(fxNum(d.perDollar))}</b></div></div>
    ${fxChart(d)}
    <div class="fx-rows">
      ${row(t('fxToday'), dir === 'flat' ? esc(t('fxNoMove')) : `${fxArrow(dir)} ${esc(fxNum(Math.abs(ch)))}`, dir)}
      ${yest != null ? row(t('fxYesterday'), esc(fxNum(yest))) : ''}
      ${row(t('fxWeekHigh'), esc(fxNum(Math.max(...ys))))}
      ${row(t('fxWeekLow'), esc(fxNum(Math.min(...ys))))}
    </div>
    <div class="fx-convert"><span>${esc(t('fxConvert'))}</span>
      <div class="fx-conv-row" dir="ltr"><label class="fx-in"><em>$</em><input id="fxUsd" inputmode="decimal" autocomplete="off" data-num="money" data-num-places="2" value="100" aria-label="${esc(t('fxUsdLabel'))}"></label><span class="fx-eq">=</span>
        <label class="fx-in"><input id="fxIqd" inputmode="numeric" autocomplete="off" data-num="int" value="${esc(fxNum(d.rate))}" aria-label="${esc(t('fxIqdLabel'))}"><em>IQD</em></label></div></div>
    ${d.mode === 'manual' && !d.stale ? `<p class="fx-src">${esc(t('fxManual'))}</p>` : ''}${d.stale ? `<p class="fx-src warn">${esc(t('fxStale'))}</p>` : ''}
    <p class="fx-src">${esc(t('fxFrom')(read))}</p>`;
}
/* The converter works both ways: type dollars and see dinar, or the other way round. */
function fxBindConvert(root){
  const usd = root.querySelector('#fxUsd'), iqd = root.querySelector('#fxIqd');
  if(!usd || !iqd || !fxData?.perDollar) return;
  const num = v=>numRead(v) ?? NaN;   // commas, Arabic and Kurdish digits read as typed (numbers.js)
  usd.oninput = ()=>{ const n = num(usd.value); iqd.value = Number.isFinite(n) && usd.value.trim() ? fxNum(Math.round(n * fxData.perDollar)) : ''; };
  iqd.oninput = ()=>{ const n = num(iqd.value); usd.value = Number.isFinite(n) && iqd.value.trim() ? fxNum(Math.round(n / fxData.perDollar * 100) / 100) : ''; };
}
function openFxSheet(){
  const {el} = openKitchenSheet('fx-sheet', `<div class="fx-body">${fxSheetBody()}</div>`, t('fxTitle'), {returnFocus:document.getElementById('fxChip')});
  fxBindConvert(el);
  fxLoad();
}
function nextGoal(n){ return STREAK_GOALS.find(g=>g > n) || (Math.floor(n / 100) + 1) * 100; }
/* A bottom sheet in the app's own style. Returns {el, close}. */
function openKitchenSheet(cls, html, label, {returnFocus} = {}){
  closeSelSheet();
  document.activeElement?.blur?.();
  const wrap = document.createElement('div');
  wrap.className = 'sel-sheet kitchen-sheet ' + cls;
  wrap.innerHTML = `<div class="sel-scrim"></div><div class="sel-panel" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="sel-grab"></div>${html}</div>`;
  document.body.appendChild(wrap);
  let closed = false;
  const close = (velocity = 0)=>{
    if(closed) return; closed = true;
    if(activeSelSheet === close) activeSelSheet = null;
    document.removeEventListener('keydown', onKey, true);
    sheetLeave(wrap, velocity);
    if(returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
  };
  activeSelSheet = close;
  const onKey = e=>{ if(e.key === 'Escape' && !modalAboveSheet()){ e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.querySelector('.sel-scrim').onclick = ()=>close();
  attachSheetDrag(wrap, close);
  return {el:wrap, close};
}
function openStreakSheet(){
  const s = streakNow(), n = s.count, goal = nextGoal(n);
  const status = n ? (s.lit ? t('streakLit') : t('streakNotYet')) : s.recoverable ? t('streakBroken')(s.recoverable) : t('streakNone');
  const fact = funFact();
  const {el, close} = openKitchenSheet('streak-sheet', `
    <div class="streak-hero tier-${streakTier(n)}${s.lit ? ' lit' : ''}">
      <div class="streak-big">${streakRing(n, 156, 11)}${renderStreakMark()}</div>
      <div class="streak-num">${n}</div><div class="streak-unit">${esc(t('streakDays')(n).replace(/^\d+\s*/, ''))}</div>
      <div class="streak-status">${esc(status)}</div>
    </div>
    <div class="streak-goal"><div class="streak-goal-row"><span>${esc(t('streakNext')(goal))}</span><span>${esc(t('streakBest')(Math.max(s.best, n)))}</span></div></div>
    ${!n && s.recoverable && canOpen('assistant') ? `<button type="button" class="btn btn-primary streak-rico" data-streak-rico>${ricoFace('worried', 'rico-xs')}<span>${esc(t('streakAskRico'))}</span></button>` : ''}
    <p class="streak-how">${esc(t('streakHow'))}</p>
    ${fact ? `<div class="fun-fact">${ricoFace('excited', 'rico-sm')}<div><b>${esc(t('funFactTitle'))}</b><span dir="auto">${esc(fact)}</span></div></div>` : ''}`, t('streakTitle'));
  el.querySelector('[data-streak-rico]')?.addEventListener('click', ()=>{ close(); ricoAsk(t('streakAskPrompt')); });
}
/* After an order is saved (or undone): take the server's streak, and celebrate a new day or a milestone. */
/* The streak belongs to the whole kitchen: whoever sends the day's first order, both phones light up.
   Each new count is celebrated once per phone, however it arrives (own order, background check, reload). */
let streakSeen = '';
function streakArrived(next, before = state.streak){
  if(!next || typeof next.count !== 'number') return;
  state.streak = next;
  const key = next.count + '|' + (next.lastDay || '');
  const fresh = !!before && key !== streakSeen;
  streakSeen = key;
  paintStreakChip(fresh && next.lit && !before.lit);
  if(fresh && next.count > (before.count || 0) && STREAK_GOALS.includes(next.count)) streakMilestone(next.count);
}
async function refreshStreak({celebrate = false, before = null} = {}){
  const r = await api('streak');
  if(!r.ok || !r.data || typeof r.data.count !== 'number') return;
  // "before" is the streak when sending began (a background refresh may already have the new count).
  streakArrived(r.data, celebrate ? before || state.streak : null);
}
function streakMilestoneCard(n){
  return `<div class="streak-boom-card"><div class="streak-big">${renderStreakMark()}</div><div class="streak-boom-title">${esc(t('streakMilestone')(n))}</div><div class="streak-boom-sub">${ricoFace('excited', 'rico-sm')}<span>${esc(t('streakMilestoneSub'))}</span></div></div>`;
}
function streakMilestone(n){
  document.getElementById('streakBoom')?.remove();
  const el = document.createElement('div');
  el.id = 'streakBoom'; el.className = 'streak-boom tier-' + streakTier(n); el.setAttribute('role', 'status');
  el.innerHTML = streakMilestoneCard(n);
  document.body.appendChild(el);
  playMilestone();
  // A ring of small green dots opens around the card once, then fades.
  const card = el.querySelector('.streak-boom-card');
  if(card && !reducedMotion()) for(let i = 0; i < 12; i++){
    const dot = document.createElement('i'); dot.className = 'boom-dot'; card.appendChild(dot);
    const a = i / 12 * Math.PI * 2;
    dot.animate([{transform:'translate(-50%,-50%) scale(1)', opacity:1}, {transform:`translate(calc(-50% + ${Math.cos(a) * 150}px), calc(-50% + ${Math.sin(a) * 110}px)) scale(.4)`, opacity:0}], {duration:1000, delay:200, easing:'cubic-bezier(.23,1,.32,1)', fill:'both'});
  }
  const close = ()=>{ el.classList.add('out'); setTimeout(()=>el.remove(), 400); };
  el.onclick = close;
  setTimeout(close, 4200);
}
/* ---------- Ricotta Assistant's fun facts (this month's orders) ---------- */
/* History holds 60 days; the report card, its files and the fun facts are about this month. */
function thisMonthOrders(){
  const month = erbilDate(new Date().toISOString()).slice(0, 7);
  return state.history.filter(h=>erbilDate(h.date).startsWith(month));
}
function monthLines(){
  const lines = [];
  thisMonthOrders().forEach(h=>(h.entries||[]).forEach(e=>(e.items||[]).forEach(it=>lines.push({...it, supplierId:e.supplierId, supplierName:e.supplierName, date:h.date, by:h.by}))));
  return lines;
}
function itemTally(){
  const by = new Map();
  monthLines().forEach(l=>{
    const k = l.itemId || l.name;
    const x = by.get(k) || {name:l.name, unit:l.unit, times:0, qty:0};
    x.times++; x.qty += Number(l.qty) || 0;
    by.set(k, x);
  });
  return [...by.values()].sort((a, b)=>b.times - a.times || b.qty - a.qty);
}
function weekdayName(d){ return formatIraqDateTime(new Date(Date.UTC(2026, 0, 4 + d, 9)), {weekday:'long'}); }
function busiestWeekday(){
  const n = [0,0,0,0,0,0,0];
  thisMonthOrders().forEach(h=>{ n[new Date(new Date(h.date).getTime() + 3*3600_000).getUTCDay()]++; });
  const max = Math.max(...n);
  return max ? n.indexOf(max) : -1;
}
function funFact(){
  const tally = itemTally();
  if(!tally.length) return '';
  const facts = [];
  if(tally[0].times >= 2) facts.push(t('factTop')(tally[0].name, tally[0].times));
  const once = tally.filter(x=>x.times === 1);
  if(once.length) facts.push(t('factLeast')(once[Math.floor(Math.random()*once.length)].name));
  const heavy = tally.filter(x=>x.qty >= 5);
  if(heavy.length){ const x = heavy[Math.floor(Math.random()*heavy.length)]; facts.push(t('factQty')(Math.round(x.qty*10)/10, unitLabel(x.unit), x.name)); }
  const day = busiestWeekday();
  if(day >= 0 && thisMonthOrders().length >= 4) facts.push(t('factBusiest')(weekdayName(day)));
  if(thisMonthOrders().length >= 3) facts.push(t('factOrders')(thisMonthOrders().length));
  return facts[Math.floor(Math.random() * facts.length)] || '';
}

/* The streak comes quicker than the full refresh: checked every 45 seconds while the app is open and
   whenever it comes back to the screen, so an order from the other phone lights the fire here too. */
let kitchenCheckedAt = 0;
async function kitchenCheck(){
  if(!state.account || (state.account === 'ahmad' && !canOpen('order') && !canOpen('history')) || document.visibilityState !== 'visible' || Date.now() - kitchenCheckedAt < 15000) return;
  kitchenCheckedAt = Date.now();
  const st = await api('streak');
  if(st.ok && st.data && typeof st.data.count === 'number') streakArrived(st.data);
  updateAppBadge();
}
setInterval(kitchenCheck, 45000);
document.addEventListener('visibilitychange', kitchenCheck);

/* ---------- Ricotta Assistant's monthly report card ---------- */
function monthName(){ return formatIraqDateTime(new Date(), {month:'long'}); }
function daysLeftInMonth(){
  const p = BAGHDAD_DAY.format(new Date()).split('-').map(Number);
  const last = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  return {day:p[2], last, left:last - p[2]};
}
function monthReportSummary(history = state.history){
  const month = erbilDate(new Date().toISOString()).slice(0, 7);
  const {day, last} = daysLeftInMonth();
  const daily = Array(last).fill(0);
  const orders = history.filter(order=>erbilDate(order.date).slice(0, 7) === month);
  let lines = 0;
  orders.forEach(order=>{
    daily[Number(erbilDate(order.date).slice(8)) - 1]++;
    for(const entry of order.entries || []) lines += (entry.items || []).length;
  });
  const days = daily.filter(n=>n > 0).length, ratio = days / day;
  const grade = !orders.length ? '·' : ratio >= .95 ? 'A+' : ratio >= .85 ? 'A' : ratio >= .7 ? 'B' : ratio >= .5 ? 'C' : 'D';
  return {month, orders:orders.length, days, elapsed:day, lines, grade, daily};
}
function postMacReport(report){
  if(!macShell()) return;
  try{ window.webkit?.messageHandlers?.ricotta?.postMessage({kind:'monthly-report', report}); }catch{}
}
function syncMacReport(history){
  if(!macShell()) return;
  if(!state.account || !canOpen('history')){ postMacReport(null); return; }
  if(!Array.isArray(history)) return;
  postMacReport({...monthReportSummary(history), streak:streakNow().count});
}
function reportData(){
  const orders = thisMonthOrders();
  const summary = monthReportSummary();
  const tally = itemTally();
  const sup = new Map();
  monthLines().forEach(l=>{ const k = l.supplierId || l.supplierName || ''; const x = sup.get(k) || {name:l.supplierId ? supplierName(l.supplierId) : (l.supplierName || t('noSupplier')), n:0}; x.n++; sup.set(k, x); });
  const who = {rozha:0, yunis:0};
  orders.forEach(h=>{ if(h.by in who) who[h.by]++; });
  return {...summary, top:tally.slice(0, 5),
    suppliers:[...sup.values()].sort((a, b)=>b.n - a.n).slice(0, 4), who, busiest:busiestWeekday()};
}
/* The month at a glance (2026-12-04.3, Rozh: "surprise me, show data that's useful or interesting").
   A ring that fills as more days have orders, the month as a strip of days (darker = more orders, today
   ringed), and four things worth knowing: what went out most, the usual time orders are sent, the busiest
   weekday and this month against last month by the same day. Under them, the regulars from last month not
   ordered yet (worth a look), or else what is new this month. Everything comes from History (60 days). */
function monthPulse(){
  const s = monthReportSummary(), orders = thisMonthOrders(), tally = itemTally();
  const mins = orders.map(h=>{ const [hh, mm] = BAGHDAD_HM.format(new Date(h.date)).split(':').map(Number); return hh * 60 + mm; }).sort((a, b)=>a - b);
  const usual = mins.length >= 2 ? Math.round(mins[mins.length >> 1] / 5) * 5 : null;
  const prevKey = prevMonthKey(), prev = state.history.filter(h=>erbilDate(h.date).startsWith(prevKey));
  const prevBy = prev.filter(h=>Number(erbilDate(h.date).slice(8)) <= s.elapsed).length;
  const tallyOf = list=>{ const m = new Map(); list.forEach(h=>(h.entries || []).forEach(e=>(e.items || []).forEach(it=>{ const k = it.itemId || it.name; if(!k) return; const x = m.get(k) || {name:state.items.find(i=>i.id === it.itemId)?.name || it.name, n:0}; x.n++; m.set(k, x); }))); return m; };
  const now = tallyOf(orders), before = tallyOf(state.history.filter(h=>!erbilDate(h.date).startsWith(s.month))), last = tallyOf(prev);
  const fresh = before.size ? [...now.entries()].filter(([k])=>!before.has(k)).map(([, x])=>x.name) : [];
  const quiet = s.elapsed >= 5 ? [...last.entries()].filter(([k, x])=>x.n >= 2 && !now.has(k)).sort((a, b)=>b[1].n - a[1].n).map(([, x])=>x.name) : [];
  return {...s, top:tally[0] || null, usual, busiest:orders.length >= 3 ? busiestWeekday() : -1, prevKey:prev.length ? prevKey : '', delta:prev.length ? orders.length - prevBy : null, fresh, quiet};
}
const pulseTime = m=>formatIraqDateTime(new Date(Date.UTC(2026, 0, 1, Math.floor(m / 60) - 3, m % 60)), {hour:'numeric', minute:'2-digit'});
const pulseMonth = key=>{ const [y, m] = key.split('-').map(Number); return formatIraqDateTime(new Date(Date.UTC(y, m - 1, 15, 9)), {month:'long'}); };
const pulseList = names=>names.slice(0, 3).join(state.lang === 'en' ? ', ' : '، ') + (names.length > 3 ? ' +' + (names.length - 3) : '');
function pulseFacts(d){
  const facts = [];
  if(d.top) facts.push([t('reportTop'), `<span dir="auto">${esc(d.top.name)}</span>`, esc(t('reportTimes')(d.top.times))]);
  if(d.usual != null) facts.push([t('reportUsual'), esc(pulseTime(d.usual)), '']);
  if(d.busiest >= 0) facts.push([t('reportBusiest'), esc(weekdayName(d.busiest)), '']);
  if(d.delta != null) facts.push([t('reportVsLabel')(pulseMonth(d.prevKey)), `<span class="${d.delta > 0 ? 'up' : d.delta < 0 ? 'down' : ''}">${esc(t('reportVsValue')(d.delta))}</span>`, '']);
  return facts;
}
function pulseNote(d){
  return d.quiet.length ? {cls:'quiet', text:t('reportQuietItems')(pulseList(d.quiet))} : d.fresh.length ? {cls:'fresh', text:t('reportNewItems')(pulseList(d.fresh))} : null;
}
/* In the full report: the usual time and last month by this day, and the items worth a look. */
function pulsePanel(){
  const p = monthPulse(), facts = pulseFacts(p).filter(([label])=>label !== t('reportTop') && label !== t('reportBusiest')), note = pulseNote(p);
  if(!facts.length && !note) return '';
  return `<div class="report-panel pulse-panel"><div class="report-sec-title">${esc(t('reportWorth'))}</div>
    ${facts.length ? `<div class="pulse-facts">${facts.map(([label, value])=>`<div class="pulse-fact"><small>${esc(label)}</small><b>${value}</b></div>`).join('')}</div>` : ''}
    ${[p.quiet.length ? ['quiet', t('reportQuietItems')(pulseList(p.quiet))] : null, p.fresh.length ? ['fresh', t('reportNewItems')(pulseList(p.fresh))] : null].filter(Boolean).map(([cls, text])=>`<p class="pulse-note ${cls}" dir="auto">${esc(text)}</p>`).join('')}
  </div>`;
}
function renderReportCard(){
  if(!thisMonthOrders().length) return '';
  const d = monthPulse(), ratio = Math.min(1, d.days / Math.max(1, d.elapsed)), max = Math.max(1, ...d.daily);
  const cells = d.daily.map((n, i)=>{ const day = i + 1, lvl = !n ? 0 : Math.min(3, Math.ceil(n / max * 3));
    return `<i class="l${lvl}${day > d.elapsed ? ' later' : ''}${day === d.elapsed ? ' today' : ''}" style="--i:${i}"></i>`; }).join('');
  const facts = pulseFacts(d), note = pulseNote(d);
  return `<button type="button" class="report-card pulse" id="reportOpen" aria-label="${esc(t('reportOpen'))}: ${esc(t('reportTitle')(monthName()))}">
    <span class="pulse-top">
      <span class="pulse-ring grade-${esc(d.grade.replace('+','p'))}" style="--p:${ratio.toFixed(3)}"><b>${esc(d.grade)}</b></span>
      <span class="pulse-head"><b>${esc(t('reportTitle')(monthName()))}</b><span>${esc(t('reportGradeHint')(d.days, d.elapsed))} · ${d.orders} ${esc(t('reportOrders').toLowerCase())}</span></span>
      <svg class="pulse-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
    </span>
    <span class="pulse-days" aria-hidden="true">${cells}</span>
    ${facts.length ? `<span class="pulse-facts">${facts.map(([label, value, sub])=>`<span class="pulse-fact"><small>${esc(label)}</small><b>${value}${sub ? ` <em>${sub}</em>` : ''}</b></span>`).join('')}</span>` : ''}
    ${note ? `<span class="pulse-note ${note.cls}" dir="auto">${esc(note.text)}</span>` : ''}
  </button>`;
}
/* The report card, full screen (2026-12-03): this month, any past month (from the month archive) or all
   time, picked at the top. This month has the day by day chart and what changed most; every period has the
   grade, the numbers, what was ordered most, the suppliers, who sent and the busiest day. */
const gradeOf = (days, elapsed, orders)=>!orders ? '·' : days / Math.max(1, elapsed) >= .95 ? 'A+' : days / elapsed >= .85 ? 'A' : days / elapsed >= .7 ? 'B' : days / elapsed >= .5 ? 'C' : 'D';
const daysInMonth = key=>new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)).getUTCDate();
function reportPeriod(key){
  const months = state.months || [];
  const fromSummary = m=>{
    const d = m.data || m, wd = Array.isArray(d.byWeekday) ? d.byWeekday : [];
    const busiest = wd.length && Math.max(...wd) > 0 ? wd.indexOf(Math.max(...wd)) : -1;
    return {orders:d.orders || 0, days:d.activeDays || 0, lines:d.lines || 0, byWeekday:wd, busiest,
      top:(d.topItems || []).map(x=>({name:x.name, times:x.times})), suppliers:(d.suppliers || []).map(x=>({name:x.name === '-' ? t('noSupplier') : x.name, n:x.orders})), who:d.byPerson || {}};
  };
  if(key === 'now'){
    const d = reportData();
    return {...d, key, title:t('reportTitle')(monthName()), hint:t('reportGradeHint')(d.days, d.elapsed), grade:d.grade, live:true};
  }
  if(key === 'all'){
    // Every finished month in the archive, plus this month so far.
    const now = reportData(), list = months.map(fromSummary);
    const sum = (f)=>list.reduce((a, m)=>a + f(m), 0);
    const add = (map, name, n)=>map.set(name, (map.get(name) || 0) + n);
    const top = new Map(), sup = new Map(), who = {}, wd = Array(7).fill(0);
    list.forEach(m=>{ m.top.forEach(x=>add(top, x.name, x.times)); m.suppliers.forEach(x=>add(sup, x.name, x.n)); Object.entries(m.who).forEach(([k, n])=>{ who[k] = (who[k] || 0) + n; }); m.byWeekday.forEach((n, i)=>{ wd[i] += n; }); });
    now.top.forEach(x=>add(top, x.name, x.times)); now.suppliers.forEach(x=>add(sup, x.name, x.n)); Object.entries(now.who).forEach(([k, n])=>{ who[k] = (who[k] || 0) + n; });
    thisMonthOrders().forEach(h=>{ wd[new Date(erbilDate(h.date) + 'T12:00:00Z').getUTCDay()]++; });
    const elapsed = sum(m=>m.elapsed || 0) + months.reduce((a, m)=>a + daysInMonth(m.month), 0) + now.elapsed;
    const days = sum(m=>m.days) + now.days, orders = sum(m=>m.orders) + now.orders, monthsCount = months.length + 1;
    return {key, title:t('reportAllTitle'), hint:t('reportAllHint')(days, monthsCount), orders, days, lines:sum(m=>m.lines) + now.lines, grade:gradeOf(days, elapsed, orders),
      top:[...top].sort((a, b)=>b[1] - a[1]).slice(0, 8).map(([name, times])=>({name, times})),
      suppliers:[...sup].sort((a, b)=>b[1] - a[1]).slice(0, 6).map(([name, n])=>({name, n})), who, busiest:Math.max(...wd) > 0 ? wd.indexOf(Math.max(...wd)) : -1};
  }
  const m = months.find(x=>x.month === key);
  if(!m) return reportPeriod('now');
  const d = fromSummary(m), elapsed = daysInMonth(key);
  return {...d, key, title:t('reportTitle')(monthLabel(key)), hint:t('reportGradeHint')(d.days, elapsed), grade:gradeOf(d.days, elapsed, d.orders), past:m};
}
let reportKey = 'now';
function openReportSheet(){
  document.getElementById('reportFull')?.remove();
  const layer = document.createElement('div');
  layer.id = 'reportFull'; layer.className = 'report-full'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true');
  document.body.appendChild(layer);
  const back = document.activeElement;
  const close = ()=>{ layer.classList.add('out'); setTimeout(()=>layer.remove(), 220); document.removeEventListener('keydown', onKey, true); back?.focus?.({preventScroll:true}); };
  const onKey = e=>{ if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  const periods = [['now', t('reportThisMonth')], ...(state.months || []).map(m=>[m.month, monthLabel(m.month)]), ...((state.months || []).length ? [['all', t('reportAllTime')]] : [])];
  if(!periods.some(([k])=>k === reportKey)) reportKey = 'now';
  const paint = ()=>{
    const d = reportPeriod(reportKey), s = streakNow();
    const maxTop = d.top[0]?.times || 1, people = Object.entries(d.who || {}).filter(([k])=>accountLabel(k)), total = Math.max(1, people.reduce((a, [, n])=>a + n, 0));
    const fact = d.live ? funFact() : '';
    layer.innerHTML = `<div class="report-full-in">
      <header class="report-full-top"><h1 class="report-full-title">${esc(t('reportOpen'))}</h1><button type="button" class="report-full-close" data-report-close aria-label="${esc(t('rrClosePhoto'))}">${ICON_CLOSE_SM}</button></header>
      <div class="report-periods" role="tablist">${periods.map(([k, label])=>`<button type="button" role="tab" aria-selected="${k === reportKey}" data-report-period="${esc(k)}">${esc(label)}</button>`).join('')}</div>
      <section class="report-hero"><span class="report-grade big grade-${esc(d.grade.replace('+','p'))}" aria-label="${esc(t('reportGrade'))} ${esc(d.grade)}">${esc(d.grade)}</span>
        <div><h2>${esc(d.title)}</h2><p>${esc(d.hint)}</p></div></section>
      <div class="report-stats">
        <div><b>${d.orders.toLocaleString('en-US')}</b><span>${esc(t('reportOrders'))}</span></div>
        <div><b>${d.days}</b><span>${esc(t('reportDays'))}</span></div>
        <div><b>${d.lines.toLocaleString('en-US')}</b><span>${esc(t('reportLines'))}</span></div>
        ${d.live ? `<div class="tier-${streakTier(s.count)}"><b>${renderStreakMark()}${s.count}</b><span>${esc(t('reportStreak'))}</span></div>` : d.busiest >= 0 ? `<div><b class="report-wd">${esc(weekdayName(d.busiest))}</b><span>${esc(t('reportBusiest'))}</span></div>` : ''}
      </div>
      <div class="report-grid">
        ${d.live ? `<div class="report-panel">${monthChartHtml()}${trendsHtml()}</div>` : ''}
        ${d.live ? pulsePanel() : ''}
        ${d.top.length ? `<div class="report-panel"><div class="report-sec-title">${esc(t('reportTop'))}</div>${d.top.map(x=>`<div class="report-bar"><span dir="auto">${esc(x.name)}</span><i style="--w:${Math.round(x.times/maxTop*100)}%"></i><b>${esc(t('reportTimes')(x.times))}</b></div>`).join('')}</div>` : ''}
        ${d.suppliers.length ? `<div class="report-panel"><div class="report-sec-title">${esc(t('reportSuppliers'))}</div><div class="report-chips">${d.suppliers.map(x=>`<span>${esc(x.name)} <b>${x.n}</b></span>`).join('')}</div></div>` : ''}
        ${people.length ? `<div class="report-panel"><div class="report-sec-title">${esc(t('reportWho'))}</div><div class="report-who">${people.map(([k, n], i)=>`<i class="${['r','y','a'][i] || 'a'}" style="--w:${Math.round(n/total*100)}%"></i>`).join('')}</div><div class="report-who-names">${people.map(([k, n])=>`<span>${esc(accountLabel(k))} ${n}</span>`).join('')}</div>
          ${d.live && d.busiest >= 0 ? `<div class="report-sec-title" style="margin-top:16px">${esc(t('reportBusiest'))}</div><b class="report-day">${esc(weekdayName(d.busiest))}</b>` : ''}</div>` : ''}
        ${fact ? `<div class="report-panel fun-fact">${ricoFace('excited', 'rico-sm')}<div><b>${esc(t('funFactTitle'))}</b><span dir="auto">${esc(fact)}</span></div></div>` : ''}
      </div>
      ${canDo('exports') && (d.live || d.past) ? `<div class="report-save"><b>${esc(t('reportSave'))}</b><p>${esc(t('reportSaveHint'))}</p>
        <div class="form-actions">${d.live ? `<button type="button" class="btn btn-primary" data-report-file="excel">${ICON_SHEET} ${esc(t('reportExcel'))}</button>` : ''}<button type="button" class="btn ${d.live ? 'btn-ghost' : 'btn-primary'}" data-report-file="pdf">${NAV_ICONS.record} ${esc(t('reportPrint'))}</button></div></div>` : ''}
    </div>`;
    layer.querySelector('[data-report-close]').onclick = close;
    layer.querySelectorAll('[data-report-period]').forEach(b=>b.onclick = ()=>{ reportKey = b.dataset.reportPeriod; paint(); layer.querySelector(`[data-report-period="${CSS.escape(reportKey)}"]`)?.focus({preventScroll:true}); });
    layer.querySelectorAll('[data-report-file]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
      try{ if(d.past) await exportPastMonth(d.past); else await exportMonth(b.dataset.reportFile); }
      catch(e){ console.error('Month file failed', e); await showAlert(esc(t('exportFailed'))); }
    }));
  };
  paint();
  layer.tabIndex = -1;
  requestAnimationFrame(()=>{ layer.classList.add('in'); layer.focus({preventScroll:true}); });
}
/* ---------- Undo a just-sent order (Rozh's own, for 15 minutes) ---------- */
const UNDO_MS = 15 * 60 * 1000;
const canUndoOrder = rec => isRozha() && rec && rec.by === state.account && Date.now() - Date.parse(rec.date) < UNDO_MS;
async function undoOrder(id){
  const rec = state.history.find(h=>h.id === id);
  if(!rec) return;
  const r = await api(`orders/${encodeURIComponent(id)}`, {method:'DELETE'});
  if(!r.ok){ await showAlert(r.status === 403 ? t('undoFailed') : t('saveFailed')); return; }
  state.history = state.history.filter(h=>h.id !== id);
  (rec.entries||[]).forEach(e=>(e.items||[]).forEach(it=>{ if(state.items.some(i=>i.id === it.itemId && i.available!==false)) state.cart[it.itemId] = Math.max(state.cart[it.itemId] || 0, it.qty); }));
  persistCartDraft();
  if(r.data && r.data.streak) streakArrived(r.data.streak, null);
  toast(t('orderUndone')); playUndo();
  if(state.view === 'history' || state.view === 'order') render();
}

/* ---------- Erbil's clock, and whether a supplier was sent to today ---------- */
const BAGHDAD_HM = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Baghdad', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
function erbilClock(){
  const date = erbilDate(new Date().toISOString());
  const [h, m] = BAGHDAD_HM.format(new Date()).split(':').map(Number);
  return {date, minutes:h * 60 + m, weekday:new Date(date + 'T12:00:00Z').getUTCDay()};
}
const sentTodayTo = (supplierId, today)=>state.history.some(h=>erbilDate(h.date) === today && (h.entries || []).some(e=>e.supplierId === supplierId));

/* ---------- The month archive ----------
   History is cleared at the start of each month; the server keeps a summary of every finished month. */
const monthKeyOf = d=>d.toISOString().slice(0, 7);
function prevMonthKey(){ const [y, m] = erbilClock().date.split('-').map(Number); return monthKeyOf(new Date(Date.UTC(y, m - 2, 15))); }
function monthLabel(key){ const [y, m] = key.split('-').map(Number); return formatIraqDateTime(new Date(Date.UTC(y, m - 1, 15, 9)).toISOString(), {month:'long', year:'numeric'}); }
function lastMonthLine(){
  const m = (state.months || []).find(x=>x.month === prevMonthKey());
  return m ? t('monthsLastLine')(m.orders || 0, m.activeDays || 0) : '';
}
function openMonthsSheet(){
  const list = state.months || [];
  const card = (m, i)=>{
    const before = list[i + 1], delta = before ? (m.orders || 0) - (before.orders || 0) : null;
    const top = (m.topItems || []).slice(0, 5).map(x=>`<li><span dir="auto">${esc(x.name)}</span><b>${esc(t('monthsTimes')(x.times))} · ${Number(x.qty)} ${esc(unitLabel(x.unit))}</b></li>`).join('');
    const sups = (m.suppliers || []).slice(0, 4).map(x=>`<li><span dir="auto">${esc(x.name === '-' ? t('noSupplier') : x.name)}</span><b>${esc(t('monthsOrders')(x.orders))}</b></li>`).join('');
    const who = Object.entries(m.byPerson || {}).filter(([k])=>accountLabel(k)).map(([k, n])=>`${accountLabel(k)} ${n}`).join(' · ');
    return `<details class="month-card"${i === 0 ? ' open' : ''}>
      <summary><b>${esc(monthLabel(m.month))}</b><span>${esc(t('monthsOrders')(m.orders || 0))} · ${esc(t('reportGradeHint')(m.activeDays || 0, new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5, 7), 0)).getUTCDate()))}${delta === null ? '' : ` · <em class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta}</em>`}</span></summary>
      ${top ? `<div class="month-sub">${esc(t('reportTop'))}</div><ul class="month-list">${top}</ul>` : ''}
      ${sups ? `<div class="month-sub">${esc(t('reportSuppliers'))}</div><ul class="month-list">${sups}</ul>` : ''}
      ${who ? `<div class="month-sub">${esc(t('reportWho'))}</div><div class="notif-sub">${esc(who)}</div>` : ''}
      ${canDo('exports') ? `<button type="button" class="btn btn-ghost month-pdf" data-month-pdf="${i}">${ICON_SHEET}<span>${esc(t('monthPdf'))}</span></button>` : ''}
    </details>`;
  };
  const {el, close} = openKitchenSheet('months-sheet', `<div class="sel-title">${esc(t('monthsTitle'))}</div>
    <div class="notif-sub">${esc(t('monthsHint'))}</div>
    <div class="months-tools">${list.length >= 2 ? `<button type="button" class="btn btn-ghost" id="compareBtn">${esc(t('compareBtn'))}</button>` : ''}<button type="button" class="btn btn-ghost" id="yearBtn">${esc(t('yearBtn'))}</button></div>
    <div class="months-list">${list.length ? list.map(card).join('') : `<div class="empty-mini">${esc(t('monthsNone'))}</div>`}</div>`, t('monthsTitle'));
  el.querySelector('#compareBtn')?.addEventListener('click', ()=>{ close(); openCompareMonths(); });
  el.querySelector('#yearBtn').addEventListener('click', ()=>{ close(); openYearReview(); });
  el.querySelectorAll('[data-month-pdf]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
    try{ await exportPastMonth(list[+b.dataset.monthPdf]); }
    catch(e){ console.error('Month file failed', e); await showAlert(esc(t('exportFailed'))); }
  }));
}

/* Ricotta Assistant's orders (TEST): orders Ricotta Assistant sent by himself over WhatsApp, kept apart from the kitchen's own
   History. While testing they go only to Rozh's own WhatsApp. Rozh only. */
async function openRicoOrdersSheet(){
  const r = await apiCached('rico/orders');
  const orders = r.ok && Array.isArray(r.data?.orders) ? r.data.orders : null;
  const card = o=>`<details class="month-card rico-order">
      <summary><b dir="auto">${esc(o.supplier_name)}</b><span>${esc(formatIraqDateTime(o.created_at, {hour:'numeric', minute:'2-digit'}))} · <em class="${o.status === 'sent' ? 'up' : 'down'}">${esc(o.status === 'sent' ? t('ricoOrderSent') : t('ricoOrderFailed')(o.error))}</em></span></summary>
      <ul class="month-list">${(o.lines || []).map(l=>`<li><span dir="auto">${esc(l.name)}</span><b>${esc(String(l.qty))} ${esc(unitLabel(l.unit) || l.unit || '')}</b></li>`).join('')}</ul>
      ${o.reason ? `<div class="notif-sub" dir="auto">${esc(t('ricoOrderWhy'))}: ${esc(o.reason)}</div>` : ''}
    </details>`;
  const body = !orders ? `<div class="empty-mini">${esc(t('loadFailed'))}</div>`
    : orders.length ? orders.map(card).join('') : `<div class="empty-mini">${esc(t('ricoOrdersNone'))}</div>`;
  openKitchenSheet('months-sheet', `<div class="sel-title">${esc(t('ricoOrdersTitle'))}</div>
    <div class="notif-sub">${esc(t('ricoOrdersHint'))}${orders && !r.data.ready ? ' ' + esc(t('ricoOrdersNotReady')) : ''}</div>
    <div class="months-list">${body}</div>`, t('ricoOrdersTitle'));
}

/* ---------- The red number on the app icon ----------
   Suppliers whose order is late (an hour past the reminder, nothing sent today). Phones show it on
   the Home Screen icon (iPhone: notifications on). */
function lateSupplierCount(){
  const now = erbilClock();
  return state.suppliers.filter(s=>{
    const r = s.reminder;
    if(!r || !r.enabled || !/^\d\d:\d\d$/.test(r.time || '')) return false;
    const days = Array.isArray(r.days) && r.days.length ? r.days.map(Number) : [0,1,2,3,4,5,6];
    if(!days.includes(now.weekday)) return false;
    const [h, m] = r.time.split(':').map(Number);
    return now.minutes >= h * 60 + m + 60 && !sentTodayTo(s.id, now.date);
  }).length;
}
function appBadgeCount(){
  return state.account ? lateSupplierCount() : 0;
}
function updateAppBadge(){
  const n = appBadgeCount();
  try{
    if(n && navigator.setAppBadge) navigator.setAppBadge(n).catch(()=>{});
    else if(navigator.clearAppBadge) navigator.clearAppBadge().catch(()=>{});
    // The service worker adds to this number while the app is closed.
    if(window.caches) caches.open('ricotta-badge').then(c=>c.put('/badge', new Response(String(n)))).catch(()=>{});
  }catch(_){ /* the badge is a nice-to-have */ }
}
setInterval(()=>{ if(document.visibilityState === 'visible') updateAppBadge(); }, 60000);

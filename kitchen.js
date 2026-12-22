/* Ricotta Orders -- the kitchen's shared things.
   - The kitchen streak: one fire for the whole kitchen. Every Baghdad day
     with at least one sent order adds a day; it stays grey until today's
     first order, then lights up. A whole day with no order puts it out, and
     Rico can bring it back (free, for 7 days). The fire changes colour as it
     grows, and milestones (7, 14, 30, 60, 100, 200...) get a celebration.
   - Rico's monthly report card in History, with "Save this month" (an Excel
     file and a printable report) before History is cleared.
   - Rico's fun facts from this month's orders.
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
  return `<button type="button" class="chip streak-chip tier-${streakTier(n)}${s.lit ? ' lit' : ''}${!n && s.recoverable ? ' broken' : ''}" id="streakChip" aria-label="${esc(t('streakChip')(n))}"><span class="tb-line"><span class="tb-flame">${renderStreakMark()}</span><b>${n}</b></span></button>`;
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
   The rate Ricotta Restaurant uses ($100 = …), read by Cloud Rico every 5 minutes. A small pill in the top
   bar for everyone: green with ▲ when the dollar went up since yesterday, red with ▼ when it went down,
   plain when it didn't move. Tap it for $1, the change, the last 7 days and when it was read. */
let fxData = null, fxTimer = 0, fxBusy = false;
const fxNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
const fxDir = d=>!d || !d.change ? 'flat' : d.change > 0 ? 'up' : 'down';
const fxArrow = dir=>dir === 'up' ? '▲' : dir === 'down' ? '▼' : '';
/* The glass bar's small 7-day line (Rozh picked option D, 2026-12-15): green going up, red going down. */
function fxSpark(d, dir){
  const days = fxDays(d), ys = days.map(p=>p.r), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const W = 34, H = 16, pts = days.map((p, i)=>`${(i / (days.length - 1) * (W - 2) + 1).toFixed(1)},${(H - 2 - (p.r - lo) / span * (H - 4)).toFixed(1)}`);
  return `<svg class="fx-spark ${dir}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function renderFxChip(){
  const d = fxData;
  if(!d?.rate) return `<button type="button" class="chip fx-chip flat" id="fxChip" hidden aria-label="${esc(t('fxTitle'))}"></button>`;
  // The pill compares with the rate before this one, not with 24 hours ago: 166,000 to 165,000 and back to
  // 166,000 shows a green +1,000, never a grey "no change".
  const ref = d.last ?? d.day, dir = fxDir(ref), ch = ref?.change || 0;
  const sign = dir === 'up' ? '+' : dir === 'down' ? '−' : '';
  return `<button type="button" class="chip fx-chip ${dir}${d.stale ? ' stale' : ''}" id="fxChip" dir="ltr" aria-label="${esc(t('fxChipLabel')(fxNum(d.rate), dir === 'flat' ? '' : sign + fxNum(Math.abs(ch))))}">
    <b class="fx-val">${esc(fxNum(d.rate))}</b>${fxSpark(d, dir)}</button>`;
}
function paintFxChip(changed){
  const old = document.getElementById('fxChip');
  if(!old) return;
  const before = old.querySelector('.fx-val')?.textContent;
  old.outerHTML = renderFxChip();
  const chip = document.getElementById('fxChip');
  chip.onclick = openFxSheet;
  // A new rate: the number rolls in and the pill glows once in its colour.
  if(changed && !reducedMotion()){
    const val = chip.querySelector('.fx-val');
    if(val && before && typeof tickNumber === 'function') tickNumber(val, before, val.textContent, [...chip.classList].includes('down') ? 'down' : 'up');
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
  // It grows out of the rate pill in the top bar and sits right under it (Rozh, 2026-12-15).
  if(typeof popFromButton === 'function') popFromButton(el, document.getElementById('fxChip'), {below:true});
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
  if(typeof popFromButton === 'function') popFromButton(el, document.getElementById('streakChip'), {below:true});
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
/* ---------- Rico's fun facts (this month's orders) ---------- */
/* History holds 60 days; the report card, its files and the fun facts are about this month. */
function thisMonthOrders(){
  const month = erbilDate(new Date().toISOString()).slice(0, 7);
  return state.history.filter(h=>erbilDate(h.date).startsWith(month));
}
/* This month's items: in how many orders each was (times, as the archived months count it) and how much. */
function itemTally(){
  const by = new Map();
  thisMonthOrders().forEach(h=>{
    const seen = new Set();
    (h.entries || []).forEach(e=>(e.items || []).forEach(l=>{
      const k = l.itemId || l.name;
      const x = by.get(k) || {id:l.itemId || null, name:l.name, unit:l.unit, times:0, qty:0};
      if(!seen.has(k)){ seen.add(k); x.times++; }
      x.qty += Number(l.qty) || 0;
      by.set(k, x);
    }));
  });
  return [...by.values()].sort((a, b)=>b.times - a.times || b.qty - a.qty);
}
/* This month's suppliers: how many orders went to each (an order counts once), as the archive counts them. */
function supplierTally(){
  const sup = new Map();
  thisMonthOrders().forEach(h=>{
    const seen = new Set();
    (h.entries || []).forEach(e=>{
      const k = e.supplierId || e.supplierName || '';
      if(!(e.items || []).length || seen.has(k)) return;
      seen.add(k);
      const x = sup.get(k) || {id:e.supplierId || null, name:e.supplierId ? supplierName(e.supplierId) : (e.supplierName || t('noSupplier')), n:0};
      x.n++; sup.set(k, x);
    });
  });
  return [...sup.values()].sort((a, b)=>b.n - a.n);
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

/* ---------- Rico's monthly report card ---------- */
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
  // Every account that sent orders (not only the first two), as in the archived months' byPerson.
  const who = {};
  orders.forEach(h=>{ if(h.by) who[h.by] = (who[h.by] || 0) + 1; });
  return {...summary, top:tally.slice(0, 5),
    suppliers:supplierTally(), who, busiest:busiestWeekday()};
}
/* Current month insights from live History, with a like-for-like previous month comparison. */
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
const pulseList = names=>names.slice(0, 3).join(state.lang === 'en' ? ', ' : '، ') + (names.length > 3 ? ' +' + (names.length - 3) : '');
/* Full-screen report: live totals, archived months, or their aggregate. */
function reportPeriod(key){
  const months = state.months || [];
  const fromSummary = m=>{
    const d = m.data || m, wd = Array.isArray(d.byWeekday) ? d.byWeekday : [];
    const busiest = wd.length && Math.max(...wd) > 0 ? wd.indexOf(Math.max(...wd)) : -1;
    return {orders:d.orders || 0, days:d.activeDays || 0, lines:d.lines || 0, byWeekday:wd, busiest,
      top:(d.topItems || []).map(x=>({id:x.id || null, name:x.name, times:x.times})), suppliers:(d.suppliers || []).map(x=>({id:x.id || null, name:x.name === '-' ? t('noSupplier') : x.name, n:x.orders})), who:d.byPerson || {}};
  };
  if(key === 'now'){
    const d = reportData();
    return {...d, key, title:monthLabel(d.month), hint:t('reportGradeHint')(d.days, d.elapsed), live:true};
  }
  if(key === 'all'){
    const now = reportData(), list = months.map(fromSummary);
    const sum = f=>list.reduce((a, m)=>a + f(m), 0);
    // Items and suppliers are added up by their id (so a renamed one stays one row), with today's name;
    // older archived months have no ids, so theirs are matched by name. This month counts all of its
    // items and suppliers, not only its top few.
    const add = (map, x, known, n)=>{
      const id = x.id || known.find(i=>i.name === x.name)?.id || null;
      const k = id ? 'id:' + id : 'name:' + x.name;
      const y = map.get(k) || {name:(id && known.find(i=>i.id === id)?.name) || x.name, n:0};
      y.n += Number(n) || 0; map.set(k, y);
    };
    const top = new Map(), sup = new Map(), who = {}, wd = Array(7).fill(0);
    list.forEach(m=>{ m.top.forEach(x=>add(top, x, state.items, x.times)); m.suppliers.forEach(x=>add(sup, x, state.suppliers, x.n)); Object.entries(m.who).forEach(([k, n])=>{ who[k] = (who[k] || 0) + n; }); m.byWeekday.forEach((n, i)=>{ wd[i] += n; }); });
    itemTally().forEach(x=>add(top, x, state.items, x.times)); supplierTally().forEach(x=>add(sup, x, state.suppliers, x.n)); Object.entries(now.who).forEach(([k, n])=>{ who[k] = (who[k] || 0) + n; });
    thisMonthOrders().forEach(h=>{ wd[new Date(erbilDate(h.date) + 'T12:00:00Z').getUTCDay()]++; });
    const days = sum(m=>m.days) + now.days, orders = sum(m=>m.orders) + now.orders;
    return {key, title:t('reportAllTime'), hint:t('reportAllHint')(days, months.length + 1), orders, days, lines:sum(m=>m.lines) + now.lines, byWeekday:wd,
      top:[...top.values()].sort((a, b)=>b.n - a.n).slice(0, 8).map(x=>({name:x.name, times:x.n})),
      suppliers:[...sup.values()].sort((a, b)=>b.n - a.n).map(x=>({name:x.name, n:x.n})), who,
      byMonth:[...months.slice(0, 11)].reverse().map(m=>[monthLabel(m.month), m.orders]).concat([[monthLabel(now.month), now.orders]]), busiest:Math.max(...wd) > 0 ? wd.indexOf(Math.max(...wd)) : -1};
  }
  const m = months.find(x=>x.month === key);
  if(!m) return reportPeriod('now');
  const d = fromSummary(m), elapsed = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)).getUTCDate();
  return {...d, key, title:monthLabel(key), hint:t('reportGradeHint')(d.days, elapsed), past:m};
}
const reportCount = n=>Number(n).toLocaleString(intlLocale());
/* Order activity (redesigned 2026-12-08, Rozh): a small column for every day so far this month (today
   darker), or, for a past month, one for each weekday. The numbers sit in each column's label for screen readers. */
function reportActivity(d){
  if(!d.orders) return '';
  const cols = d.live ? d.daily.slice(0, d.elapsed).map((n, i)=>({n, label:reportCount(i + 1), tip:t('reportDailyOrders')(reportCount(i + 1), reportCount(n)), now:i === d.elapsed - 1}))
    : (d.byWeekday || []).map((n, day)=>({n, label:weekdayName(day).slice(0, 3), tip:weekdayName(day) + ': ' + reportCount(n)}));
  if(!cols.some(c=>c.n > 0)) return '';
  const max = Math.max(...cols.map(c=>c.n)), many = cols.length > 10;
  const selected = d.live ? cols.length-1 : cols.findIndex(c=>c.n===max);
  const axis = many ? [cols[0], cols[Math.floor((cols.length - 1) / 2)], cols.at(-1)].map(c=>`<span>${esc(c.label)}</span>`).join('') : '';
  return `<section class="report-overview-panel report-overview-activity" aria-labelledby="reportActivityTitle"><h3 id="reportActivityTitle">${esc(t('reportActivity'))}</h3>
    <p class="report-overview-caption">${esc(t(d.live ? 'reportEachDay' : 'reportByWeekday'))}</p>
    <output class="rp-readout">${esc(cols[selected].tip)}</output>
    <div class="rp-chart">
    <ul class="rp-cols${many ? ' many' : ''}" role="list">${cols.map(c=>`<li class="${c.n ? '' : 'zero'}${c.now ? ' now' : ''}" title="${esc(c.tip)}"><span class="sr-only">${esc(c.tip)}</span><i aria-hidden="true" style="--h:${c.n ? Math.max(8, Math.round(c.n / max * 100)) : 4}%">${!many && c.n ? `<b>${esc(reportCount(c.n))}</b>` : ''}</i>${many ? '' : `<small aria-hidden="true">${esc(c.label)}</small>`}</li>`).join('')}</ul>
    <input type="range" min="0" max="${cols.length-1}" value="${selected}" aria-label="${esc(t('reportActivity'))}" aria-valuetext="${esc(cols[selected].tip)}">
    </div>
    ${many ? `<div class="rp-axis" aria-hidden="true">${axis}</div>` : ''}
  </section>`;
}
function reportObservations(d, pulse){
  const facts = [
    pulse?.usual != null ? [t('reportUsual'), pulseTime(pulse.usual)] : null,
    d.busiest >= 0 ? [t('reportBusiest'), weekdayName(d.busiest)] : null,
    d.live ? [t('reportStreak'), t('streakDays')(streakNow().count)] : null
  ].filter(Boolean);
  const notes = [pulse?.quiet.length ? t('reportQuietItems')(pulseList(pulse.quiet)) : '', pulse?.fresh.length ? t('reportNewItems')(pulseList(pulse.fresh)) : ''].filter(Boolean);
  const fact = d.live ? funFact() : '';
  if(!facts.length && !notes.length && !fact) return '';
  return `<section class="report-overview-panel report-overview-insights" aria-labelledby="reportInsightsTitle"><h3 id="reportInsightsTitle">${esc(t('reportWorth'))}</h3>
    ${facts.length ? `<dl class="report-overview-values rp-tiles">${facts.map(([label, val])=>`<div><dt>${esc(label)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>` : ''}
    ${notes.length ? `<ul class="report-overview-notes">${notes.map(note=>`<li dir="auto">${esc(note)}</li>`).join('')}</ul>` : ''}
    ${fact ? `<div class="report-overview-fact"><b>${esc(t('funFactTitle'))}</b><p dir="auto">${esc(fact)}</p></div>` : ''}
  </section>`;
}
function reportRanking(title, rows){
  if(!rows.length) return '';
  const max = Math.max(1, ...rows.map(([, n])=>Number(n) || 0));
  return `<section class="report-overview-panel"><h3>${esc(t(title))}</h3><ol class="report-overview-ranking rp-rank" role="list">
    ${rows.map(([name, n], i)=>`<li style="--w:${Math.round((Number(n) || 0) / max * 100)}%"><span class="report-overview-rank" aria-hidden="true">${esc(reportCount(i + 1))}</span><span dir="auto">${esc(name)}</span><b>${esc(reportCount(n))}</b></li>`).join('')}
  </ol></section>`;
}
/* The report's summary as calm rows like iPhone Settings (Rozh, 2026-12-16, option C): a small coloured
   icon, the name, and the figure; Orders also gets a tiny line of the month so far. */
const RC_ICONS = {
  orders:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/></svg>',
  days:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  sup:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
  top:'<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg>',
  lines:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  vs:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16l5-5 4 4 7-7M15 8h5v5"/></svg>'};
function reportSpark(daily){
  const v = (daily || []).slice(-14); if(v.length < 2) return '';
  let run = 0; const pts = v.map(n=>run += n), max = Math.max(1, run);
  return `<svg class="rc-spark" viewBox="0 0 70 24" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts.map((n, i)=>`${Math.round(i / (pts.length - 1) * 68 + 1)},${Math.round(22 - n / max * 20)}`).join(' ')}"/></svg>`;
}
function reportRows(d, p){
  const row = (k, color, label, value, extra = '')=>`<li class="rc-row" data-k="${k}"><span class="rc-ic" style="background:${color}">${RC_ICONS[k]}</span><span class="rc-label">${esc(label)}</span>${extra}<b class="rc-val" dir="auto">${esc(value)}</b></li>`;
  return [
    row('orders', '#2D5B4C', t('reportOrders'), reportCount(d.orders), d.live ? reportSpark(d.daily?.slice(0, d.elapsed)) : ''),
    row('days', '#0A84FF', t('reportDays'), d.live && d.elapsed ? t('rcOf')(reportCount(d.days), reportCount(d.elapsed)) : reportCount(d.days)),
    row('lines', '#5E5CE6', t('reportLines'), reportCount(d.lines)),
    d.suppliers?.length ? row('sup', '#FF9F0A', t('reportSuppliers'), reportCount(d.suppliers.length)) : '',
    d.top?.[0] ? row('top', '#BF5AF2', t('reportTop'), d.top[0].name) : '',
    p?.delta != null ? row('vs', p.delta >= 0 ? '#34C759' : '#FF453A', t('reportSameDay')(monthLabel(p.prevKey)), t('reportVsValue')(p.delta)) : '',
  ].join('');
}
let reportKey = 'now';
function openReportSheet(opener = document.activeElement){
  if(document.getElementById('reportFull')) return;
  const layer = document.createElement('div');
  layer.id = 'reportFull'; layer.className = 'report-full'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-labelledby', 'reportHeading');
  const backId = opener?.id;
  document.body.appendChild(layer);
  const close = ()=>{
    if(layer.classList.contains('out')) return;
    layer.classList.add('out');
    document.removeEventListener('keydown', onKey, true);
    const finish = ()=>{
      const active = document.activeElement;
      const shouldRestore = active === document.body || layer.contains(active);
      layer.remove();
      // History can redraw while the report is open, replacing the original launcher.
      const back = opener?.isConnected ? opener : backId ? document.getElementById(backId) : null;
      if(shouldRestore) back?.focus?.({preventScroll:true});
    };
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else setTimeout(finish, 200);
  };
  const onKey = e=>{
    if(e.defaultPrevented) return;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    else if(e.key === 'Tab'){
      const focus = [...layer.querySelectorAll('button:not(:disabled), select:not(:disabled), input[type=range], summary')];
      const edge = e.shiftKey ? focus[0] : focus.at(-1);
      if(!layer.contains(document.activeElement) || document.activeElement === edge){
        e.preventDefault();
        (e.shiftKey ? focus.at(-1) : focus[0])?.focus();
      }
    }
  };
  document.addEventListener('keydown', onKey, true);
  const periods = [['now', t('reportThisMonth')], ...(state.months || []).map(m=>[m.month, monthLabel(m.month)]), ...((state.months || []).length ? [['all', t('reportAllTime')]] : [])];
  if(!periods.some(([k])=>k === reportKey)) reportKey = 'now';
  const paint = ()=>{
    const d = reportPeriod(reportKey), p = d.live ? monthPulse() : null;
    const metrics = [[t('reportOrders'), d.orders], [t('reportDays'), d.days], [t('reportLines'), d.lines]];
    const people = Object.entries(d.who || {}).map(([k, n])=>[whoLabel(k), n]).filter(([name, n])=>n > 0 && name).sort((a, b)=>b[1] - a[1]);
    const trends = d.live ? trendsHtml() : '';
    layer.innerHTML = `<div class="report-full-in">
      <header class="report-full-top"><span class="report-overview-brand">${ICON_CALENDAR}${esc(t('reportOpen'))}</span>
        <div class="report-overview-controls">
          <button type="button" class="report-full-close" data-report-close aria-label="${esc(t('reportClose'))}">${ICON_CLOSE_SM}</button>
        </div>
      </header>
      <div class="pill-seg rc-periods" role="radiogroup" aria-label="${esc(t('reportPeriodLabel'))}">${periods.map(([k, label])=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${k === reportKey}" data-report-key="${esc(k)}">${esc(label)}</button>`).join('')}</div>
      <section class="report-overview-summary rc-sum" aria-labelledby="reportHeading">
        <div class="rc-head"><h1 id="reportHeading" class="report-full-title">${esc(d.title)}</h1><p>${esc(d.hint)}</p></div>
        <ul class="rc-rows" role="list">${reportRows(d, p)}</ul>
      </section>
      ${!d.orders ? `<p class="report-overview-empty">${esc(t('reportEmpty'))}</p>` : ''}
      <div class="report-overview-grid">
        ${reportActivity(d)}
        ${reportObservations(d, p)}
        ${reportRanking('reportTop', d.top.map(x=>[x.name, x.times]))}
        ${d.byMonth ? ringHtml(t('yearByMonth'), d.byMonth, {most:12, order:true, cls:'report-overview-panel'}) : ''}
        ${ringHtml(t('ringSuppliers'), d.suppliers.map(x=>[x.name, x.n]), {cls:'report-overview-panel'})}
        ${reportRanking('reportWho', people)}
        ${trends ? `<section class="report-overview-panel">${trends}</section>` : ''}
      </div>
      ${canDo('exports') && (d.live || d.past) ? `<footer class="report-overview-footer">
        <p>${esc(t('reportExportTitle'))}</p><div class="form-actions">${d.live ? `<button type="button" class="btn btn-primary" data-report-file="excel">${ICON_SHEET} ${esc(t('reportExcel'))}</button>` : ''}<button type="button" class="btn ${d.live ? 'btn-ghost' : 'btn-primary'}" data-report-file="pdf">${NAV_ICONS.record} ${esc(t('reportPrint'))}</button></div></footer>` : ''}
    </div>`;
    attachRings(layer);
    const slider = layer.querySelector('.rp-chart input');
    if(slider){
      const bars = layer.querySelectorAll('.rp-cols li');
      slider.oninput = ()=>{
        const bar = bars[Number(slider.value)];
        layer.querySelector('.rp-cols .selected')?.classList.remove('selected');
        bar.classList.add('selected');
        layer.querySelector('.rp-readout').textContent = bar.title;
        slider.setAttribute('aria-valuetext',bar.title);
      };
      slider.oninput();
    }
    layer.querySelector('[data-report-close]').onclick = close;
    layer.querySelectorAll('[data-report-key]').forEach(b=>b.onclick = ()=>{ if(reportKey === b.dataset.reportKey) return; reportKey = b.dataset.reportKey; paint(); const on = layer.querySelector(`[data-report-key="${CSS.escape(reportKey)}"]`); on?.focus({preventScroll:true}); on?.scrollIntoView({block:'nearest', inline:'nearest'}); });
    layer.querySelectorAll('[data-report-file]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
      try{ if(d.past) await exportPastMonth(d.past); else await exportMonth(b.dataset.reportFile); }
      catch(e){ console.error('Month file failed', e); await showAlert(esc(t('exportFailed'))); }
    }));
  };
  paint();
  requestAnimationFrame(()=>{
    if(!layer.isConnected || layer.classList.contains('out')) return;
    layer.classList.add('in');
    if(!layer.contains(document.activeElement)) layer.querySelector('[data-report-close]').focus({preventScroll:true});
  });
}
/* ---------- Undo a just-sent order (Rozh's own, for 15 minutes) ---------- */
const UNDO_MS = 15 * 60 * 1000;
const canUndoOrder = rec => isRozha() && rec && rec.by === state.account && Date.now() - Date.parse(rec.date) < UNDO_MS;
async function undoOrder(id){
  const rec = state.history.find(h=>h.id === id);
  if(!rec) return;
  const row = instantRemove(()=>state.history, id), before = {...state.cart};
  instantly('history', {
    change:()=>row.out(),
    send:()=>api(`orders/${encodeURIComponent(id)}`, {method:'DELETE'}),
    back:()=>{ row.back(); state.cart = before; persistCartDraft(); },
    message:r=>r.status === 403 ? t('undoFailed') : t('saveFailed'),
    done:r=>{ if(r.data?.streak) streakArrived(r.data.streak, null); },
    draw:()=>{ if(state.view === 'history' || state.view === 'order') render(); }});
  (rec.entries||[]).forEach(e=>(e.items||[]).forEach(it=>{ if(state.items.some(i=>i.id === it.itemId && i.available!==false)) state.cart[it.itemId] = Math.max(state.cart[it.itemId] || 0, it.qty); }));
  persistCartDraft();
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
   History keeps 60 to 120 days (one wipe day every 60 days); the server keeps a summary of every finished month. */
const monthKeyOf = d=>d.toISOString().slice(0, 7);
function prevMonthKey(){ const [y, m] = erbilClock().date.split('-').map(Number); return monthKeyOf(new Date(Date.UTC(y, m - 2, 15))); }
function monthLabel(key){ const [y, m] = key.split('-').map(Number); return formatIraqDateTime(new Date(Date.UTC(y, m - 1, 15, 9)).toISOString(), {month:'long', year:'numeric'}); }
/* Past months as a full page (Rozh, 2026-12-15): the months, Compare two months and Your year all open
   inside it, each with a Back button, and nothing in it opens a popup that could close it. */
function openMonthsSheet(start = 'list'){
  closeSelSheet();
  document.getElementById('monthsPage')?.remove();
  const list = state.months || [];
  const ret = document.activeElement;
  // Each month as a premium card (2026-12-16): the month and its order count large, the change from the
  // month before as a small pill, three figures in tiles, then the most ordered items and suppliers as
  // ranked lists with soft bars, and who sent as name chips.
  const card = (m, i)=>{
    const before = list[i + 1], delta = before ? (m.orders || 0) - (before.orders || 0) : null;
    const days = new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5, 7), 0)).getUTCDate();
    const topItems = (m.topItems || []).slice(0, 5), maxI = Math.max(1, ...topItems.map(x=>x.times || 0));
    const rank = (rows, max, val, label)=> rows.map((x, k)=>`<li><span class="mc-rank">${k + 1}</span><span class="mc-name" dir="auto">${esc(label(x))}</span><span class="mc-val">${esc(val(x))}</span><i style="width:${Math.max(4, Math.round((x.times ?? x.orders ?? 0) / max * 100))}%"></i></li>`).join('');
    const who = Object.entries(m.byPerson || {}).filter(([k])=>accountLabel(k)).sort((a, b)=>b[1] - a[1]);
    return `<details class="month-card mc"${i === 0 ? ' open' : ''}>
      <summary><span class="mc-title"><b>${esc(monthLabel(m.month))}</b><small>${esc(t('reportGradeHint')(m.activeDays || 0, days))}</small></span>
        <span class="mc-count"><b>${m.orders || 0}</b><small>${esc(t('reportOrders'))}</small></span>
        ${delta === null ? '' : `<span class="mc-delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta}</span>`}
        <svg class="mc-chev" width="8" height="13" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg></summary>
      <div class="mc-body">
        <div class="mc-tiles"><div><b>${m.orders || 0}</b><span>${esc(t('reportOrders'))}</span></div><div><b>${m.activeDays || 0}<small>/${days}</small></b><span>${esc(t('reportDays'))}</span></div><div><b>${(m.suppliers || []).length}</b><span>${esc(t('reportSuppliers'))}</span></div></div>
        ${topItems.length ? `<div class="mc-sec"><h4>${esc(t('reportTop'))}</h4><ol class="mc-rankl">${rank(topItems, maxI, x=>`${t('monthsTimes')(x.times)} · ${Number(x.qty)} ${unitLabel(x.unit)}`, x=>x.name)}</ol></div>` : ''}
        ${ringHtml(t('ringSuppliers'), (m.suppliers || []).map(x=>[x.name === '-' ? t('noSupplier') : x.name, x.orders]), {cls:'mc-sec'})}
        ${who.length ? `<div class="mc-sec"><h4>${esc(t('reportWho'))}</h4><div class="mc-who">${who.map(([k, n])=>`<span>${whoBadge(k)}<b>${n}</b></span>`).join('')}</div></div>` : ''}
        ${canDo('exports') ? `<div class="mc-foot"><button type="button" class="hx-open" data-month-pdf="${i}">${ICON_SHEET}<span>${esc(t('monthPdf'))}</span></button></div>` : ''}
      </div>
    </details>`;
  };
  const page = document.createElement('div');
  page.id = 'monthsPage'; page.className = 'mp-page';
  page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true');
  page.innerHTML = `<header class="mp-head"><button type="button" class="mp-back" data-mp-back></button><b class="mp-title" dir="auto"></b><span class="mp-gap"></span></header><div class="mp-body"></div>`;
  document.body.appendChild(page);
  const body = page.querySelector('.mp-body'), back = page.querySelector('[data-mp-back]'), title = page.querySelector('.mp-title');
  const stack = [];
  const chev = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;
  const views = {
    list(){
      title.textContent = t('monthsTitle');
      body.innerHTML = `<p class="notif-sub">${esc(t('monthsHint'))}</p>
        <div class="months-tools mc-tools">${list.length >= 2 ? `<button type="button" class="mc-tool" data-mp-go="compare"><span>${esc(t('compareBtn'))}</span>${HX_CHEV}</button>` : ''}<button type="button" class="mc-tool" data-mp-go="year"><span>${esc(t('yearBtn'))}</span>${HX_CHEV}</button></div>
        <div class="months-list">${list.length ? list.map(card).join('') : `<div class="empty-mini">${esc(t('monthsNone'))}</div>`}</div>`;
      attachRings(body);
      body.querySelectorAll('[data-month-pdf]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
        try{ await exportPastMonth(list[+b.dataset.monthPdf]); }
        catch(e){ console.error('Month file failed', e); await showAlert(esc(t('exportFailed'))); }
      }));
    },
    compare(){
      title.textContent = t('compareTitle');
      let ia = 0, ib = 1;
      const chips = (which, on)=>`<div class="mp-chips" role="radiogroup" aria-label="${esc(t(which === 'a' ? 'compareFirst' : 'compareSecond'))}">${list.map((m, i)=>`<button type="button" class="mp-chip${i === on ? ' on' : ''}" role="radio" aria-checked="${i === on}" data-mp-${which}="${i}">${esc(monthLabel(m.month))}</button>`).join('')}</div>`;
      const paint = ()=>{
        body.innerHTML = `<div class="mp-pick"><small>${esc(t('compareFirst'))}</small>${chips('a', ia)}<small>${esc(t('compareSecond'))}</small>${chips('b', ib)}</div>${compareMonthsHtml(list[ia], list[ib])}`;
        body.querySelectorAll('[data-mp-a]').forEach(b=>b.onclick = ()=>{ ia = +b.dataset.mpA; paint(); });
        body.querySelectorAll('[data-mp-b]').forEach(b=>b.onclick = ()=>{ ib = +b.dataset.mpB; paint(); });
      };
      paint();
    },
    year(){
      const y = yearSummary();
      title.textContent = t('yearTitle')(y.year);
      const bars = yearMonthBars(y.year);
      body.innerHTML = `<section class="yr-hero"><span class="yr-year">${esc(y.year)}</span><b class="yr-big">${y.orders}</b><span class="yr-cap">${esc(t('reportOrders'))}</span></section>
        <div class="yr-tiles">
          <div class="yr-tile"><b>${y.streak}</b><span>${esc(t('yearStreak'))}</span></div>
          <div class="yr-tile"><b>${bars.filter(b=>b.orders).length}</b><span>${esc(t('yearMonthsCount'))}</span></div>
          ${y.best ? `<div class="yr-tile yr-wide"><b dir="auto">${esc(monthLabel(y.best.month))}</b><span>${esc(t('yearBestTile')(y.best.orders || 0))}</span></div>` : ''}
        </div>
        ${ringHtml(t('yearByMonth'), bars.map(b=>[b.label, b.orders]), {most:12, order:true, cls:'yr-card'})}
        ${y.top.length ? `<section class="yr-card"><h3>${esc(t('reportTop'))}</h3><ol class="yr-top">${y.top.map(([n, c], i)=>`<li><span class="yr-rank">${i + 1}</span><span dir="auto">${esc(n)}</span><em>${esc(t('monthsTimes')(c))}</em></li>`).join('')}</ol></section>` : ''}
        <p class="notif-sub">${esc(t('yearHint'))}</p>`;
      attachRings(body);
    },
  };
  const show = (view, dir = 1)=>{
    views[view]();
    back.innerHTML = stack.length ? `${chev}<span>${esc(t('pfBack'))}</span>` : ICON_CLOSE_SM;
    back.classList.toggle('is-back', !!stack.length);
    back.classList.toggle('sheet-x', !stack.length);
    if(stack.length) back.removeAttribute('aria-label'); else back.setAttribute('aria-label', t('olClose'));
    body.scrollTop = 0;
    if(!reducedMotion()) body.animate?.([{opacity:0, transform:`translateX(${(document.documentElement.dir === 'rtl' ? -1 : 1) * dir * 24}px)`}, {opacity:1, transform:'none'}], {duration:260, easing:'cubic-bezier(.32,.72,0,1)'});
    stack.push(view);
    body.querySelectorAll('[data-mp-go]').forEach(b=>b.onclick = ()=>show(b.dataset.mpGo));
  };
  const close = ()=>{
    document.removeEventListener('keydown', onKey, true);
    const done = ()=>{ page.remove(); if(ret?.isConnected) ret.focus({preventScroll:true}); };
    if(reducedMotion() || !page.animate) return done();
    page.animate([{opacity:1, transform:'none'}, {opacity:0, transform:'translateY(24px)'}], {duration:220, easing:'ease', fill:'forwards'}).finished.then(done, done);
  };
  const goBack = ()=>{ if(stack.length > 1){ stack.pop(); const prev = stack.pop(); show(prev, -1); } else close(); };
  const onKey = e=>{ if(!page.isConnected){ document.removeEventListener('keydown', onKey, true); return; } if(e.key === 'Escape' && !topModalDialog()){ e.preventDefault(); e.stopImmediatePropagation(); goBack(); } };
  document.addEventListener('keydown', onKey, true);
  back.onclick = goBack;
  // Opened straight on Compare or Your year: Back still leads to the months.
  if(!views[start]) start = 'list';
  if(start !== 'list'){ stack.push('list'); }
  show(start);
}
/* Rico's orders (TEST): orders Rico sent by himself over WhatsApp, kept apart from the kitchen's own
   History. While testing they go only to Rozh's own WhatsApp. Rozh only. */
async function openRicoOrdersSheet(){
  const r = await apiCached('rico/orders');
  const orders = r.ok && Array.isArray(r.data?.orders) ? r.data.orders : null;
  // Redesigned 2026-12-16: grouped by day like the Settings lists, a row per order (supplier, time, how
  // many items, a status dot) that opens to its items and Rico's reason.
  const initials = n=> String(n || '?').trim().split(/\s+/).map(w=>w[0]).join('').slice(0, 2).toUpperCase();
  const card = o=>{ const ok = o.status === 'sent', n = (o.lines || []).length;
    return `<details class="ro-row${ok ? '' : ' bad'}">
      <summary><span class="ro-av" aria-hidden="true">${esc(initials(o.supplier_name))}</span>
        <span class="ro-main"><b dir="auto">${esc(o.supplier_name)}</b><small>${esc(formatIraqDateTime(o.created_at, {hour:'numeric', minute:'2-digit'}))} · ${esc(t('rrItemCount')(n))}</small></span>
        <span class="ro-st"><i aria-hidden="true"></i>${esc(ok ? t('ricoOrderSent') : t('ricoOrderFailed')(o.error))}</span></summary>
      <div class="ro-body">
        <ul class="ro-lines">${(o.lines || []).map((l, i)=>`<li style="--i:${i}"><span dir="auto">${esc(l.name)}</span><b>${esc(String(l.qty))} ${esc(unitLabel(l.unit) || l.unit || '')}</b></li>`).join('')}</ul>
        ${o.reason ? `<p class="ro-why" dir="auto" style="--i:${Math.min(n, 12)}"><span>${gspark()}${esc(t('ricoOrderWhy'))}</span>${esc(o.reason)}</p>` : ''}
      </div>
    </details>`; };
  let body = !orders ? `<div class="empty-mini">${esc(t('loadFailed'))}</div>` : !orders.length ? `<div class="empty-mini">${esc(t('ricoOrdersNone'))}</div>` : '';
  if(orders?.length){
    const days = new Map();
    for(const o of orders){ const d = erbilDate(new Date(o.created_at)); if(!days.has(d)) days.set(d, []); days.get(d).push(o); }
    body = [...days].map(([d, list])=>`<div class="ro-day">${esc(dayLabel(d + 'T12:00:00+03:00'))}</div><div class="ro-group">${list.map(card).join('')}</div>`).join('');
  }
  const sent = (orders || []).filter(o=>o.status === 'sent').length, failed = (orders || []).length - sent;
  const stats = orders?.length ? `<div class="ro-stats">
      <span><b>${esc(String(orders.length))}</b><small>${esc(t('roStatOrders'))}</small></span>
      <span class="ok"><b>${esc(String(sent))}</b><small>${esc(t('ricoOrderSent'))}</small></span>
      ${failed ? `<span class="bad"><b>${esc(String(failed))}</b><small>${esc(t('roStatFailed'))}</small></span>` : ''}
      <span><b>${esc(String(new Set(orders.map(o=>o.supplier_name)).size))}</b><small>${esc(t('roStatSuppliers'))}</small></span>
    </div>` : '';
  openKitchenSheet('months-sheet ro-sheet', `<div class="ro-head"><span class="ro-mark" aria-hidden="true">${ICON_ORB}</span><div class="sel-title">${esc(t('ricoOrdersTitle'))}</div><span class="ro-test">${esc(t('roTest'))}</span></div>
    <p class="ro-hint">${esc(t('ricoOrdersHint'))}${orders && !r.data.ready ? ' ' + esc(t('ricoOrdersNotReady')) : ''}</p>
    ${stats}<div class="ro-list">${body}</div>`, t('ricoOrdersTitle'));
  roAnimate(document.querySelector('.ro-sheet .ro-list'));
}
/* Tapping an order drops its items down smoothly (Rozh, 2026-12-16), and the one open before folds away. */
function roAnimate(list){
  if(!list) return;
  const ease = 'cubic-bezier(.32,.72,0,1)';
  const fold = (row, open)=>{
    const body = row.querySelector('.ro-body');
    row._anim?.cancel();
    if(reducedMotion() || !body.animate){ row.open = open; return; }
    if(open){
      row.open = true; row.classList.add('opening');
      const h = body.offsetHeight;
      row._anim = body.animate([{height:'0px', opacity:0}, {height:h + 'px', opacity:1}], {duration:380, easing:ease});
      row._anim.finished.then(()=>row.classList.remove('opening'), ()=>{});
    }else{
      const h = body.offsetHeight;
      row.classList.remove('opening'); row.classList.add('closing');
      row._anim = body.animate([{height:h + 'px', opacity:1}, {height:'0px', opacity:0}], {duration:240, easing:ease});
      row._anim.finished.then(()=>{ row.open = false; row.classList.remove('closing'); }, ()=>row.classList.remove('closing'));
    }
  };
  list.querySelectorAll('.ro-row>summary').forEach(sum=>sum.addEventListener('click', e=>{
    e.preventDefault();
    const row = sum.parentElement, opening = !row.open || row.classList.contains('closing');
    if(opening) list.querySelectorAll('.ro-row[open]').forEach(other=>{ if(other !== row && !other.classList.contains('closing')) fold(other, false); });
    fold(row, opening);
  }));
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

/* The big update: charts, trends, month comparison and the year in the kitchen. */

/* One item's amount per order over the orders kept, as a small line. */
function sparkline(values, w = 120, h = 32){
  if(values.length < 2) return '';
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  const pts = values.map((v, i)=>`${(i / (values.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - (v - min) / span * (h - 6)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="2.6" fill="currentColor"/></svg>`;
}
/* Is an item going up or down? The newer half of its orders against the older half. */
function itemTrend(id){
  const list = itemAmounts(id);
  if(list.length < 4) return null;
  const half = list.length >> 1, avg = a=>a.reduce((s, v)=>s + v, 0) / a.length;
  const older = avg(list.slice(0, half)), newer = avg(list.slice(-half));
  return {values:list, pct:older ? Math.round((newer / older - 1) * 100) : 0};
}
function trendText(tr){ return !tr ? '' : tr.pct >= 10 ? t('trendUp')(tr.pct) : tr.pct <= -10 ? t('trendDown')(-tr.pct) : t('trendSteady'); }
function trendsHtml(){
  const ids = [...new Set(state.history.flatMap(o=>(o.entries || []).flatMap(e=>e.items || [])).map(it=>it.itemId))];
  const rows = ids.map(id=>({id, tr:itemTrend(id), item:state.items.find(i=>i.id === id)})).filter(x=>x.tr && x.item)
    .sort((a, b)=>Math.abs(b.tr.pct) - Math.abs(a.tr.pct)).slice(0, 5);
  if(!rows.length) return '';
  return `<div class="report-sec"><div class="report-sec-title">${esc(t('trendsTitle'))}</div>${rows.map(x=>`<div class="trend-row"><span dir="auto">${esc(x.item.name)}<small>${esc(trendText(x.tr))}</small></span>${sparkline(x.tr.values)}</div>`).join('')}</div>`;
}

/* ---------- Past months: compare two, and a file for any of them ---------- */
function compareMonthsHtml(a, b){
  const row = (label, x, y)=>{ const d = (Number(x) || 0) - (Number(y) || 0); return `<tr><th scope="row">${esc(label)}</th><td>${Number(x) || 0}</td><td>${Number(y) || 0}</td><td class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' : ''}${d}</td></tr>`; };
  const top = m=>new Map((m.topItems || []).map(x=>[x.name, x]));
  const ta = top(a), tb = top(b), names = [...new Set([...ta.keys(), ...tb.keys()])].slice(0, 8);
  return `<div class="compare-scroll"><table class="compare"><thead><tr><th></th><th scope="col">${esc(monthLabel(a.month))}</th><th scope="col">${esc(monthLabel(b.month))}</th><th scope="col">${esc(t('compareChange'))}</th></tr></thead><tbody>${row(t('reportOrders'), a.orders, b.orders)}${row(t('reportDays'), a.activeDays, b.activeDays)}${row(t('reportLines'), a.lines, b.lines)}${names.map(n=>row(n, ta.get(n)?.times, tb.get(n)?.times)).join('')}</tbody></table></div>`;
}
/* A past month's report as a PDF, from its summary. */
async function exportPastMonth(m){
  const rows = (m.topItems || []).map((x, i)=>[String(i + 1), x.name, String(x.times), `${Number(x.qty)} ${unitLabel(x.unit)}`]);
  await deliverPdf({title:t('fileMonthTitle')(monthLabel(m.month)), subtitle:t('monthsOrders')(m.orders || 0),
    info:[[t('reportOrders'), String(m.orders || 0)], [t('reportDays'), String(m.activeDays || 0)], [t('reportLines'), String(m.lines || 0)]],
    sections:[{columns:[{label:'#', w:8}, {label:t('fileItem'), w:52}, {label:t('reportOrders'), w:16, align:'end'}, {label:t('fileQty'), w:24, align:'end', bold:true}], rows}]}, `Ricotta ${m.month}`);
}

/* ---------- Your year in the kitchen ---------- */
function yearSummary(year = String(new Date().getFullYear())){
  const months = (state.months || []).filter(m=>String(m.month).startsWith(year));
  const thisYear = thisMonthOrders().filter(o=>erbilDate(o.date).startsWith(year));
  const items = new Map();
  months.forEach(m=>(m.topItems || []).forEach(x=>items.set(x.name, (items.get(x.name) || 0) + (Number(x.times) || 0))));
  thisYear.forEach(o=>(o.entries || []).forEach(e=>(e.items || []).forEach(it=>items.set(it.name, (items.get(it.name) || 0) + 1))));
  const best = [...months].sort((a, b)=>(b.orders || 0) - (a.orders || 0))[0];
  return {year, orders:months.reduce((n, m)=>n + (Number(m.orders) || 0), 0) + thisYear.length, months:months.length, top:[...items].sort((a, b)=>b[1] - a[1]).slice(0, 3), best, streak:Math.max(state.streak?.best || 0, state.streak?.count || 0)};
}
/* Orders in each month of the year so far: finished months from their summaries, this month from History. */
function yearMonthBars(year){
  const now = erbilClock().date.slice(0, 7), last = now.startsWith(year) ? +now.slice(5, 7) : 12, out = [];
  for(let m = 1; m <= last; m++){
    const key = `${year}-${String(m).padStart(2, '0')}`, sum = (state.months || []).find(x=>x.month === key);
    const orders = key === now ? thisMonthOrders().length : Number(sum?.orders) || 0;
    out.push({orders, now:key === now, label:formatIraqDateTime(new Date(Date.UTC(+year, m - 1, 15, 9)).toISOString(), {month:'long'})});
  }
  return out;
}

/* ---------- A short tour, once for someone new ---------- */
function maybeShowTour(){
  // The Order tour is about ordering: an account without Order (Ahmad) never sees it.
  if(!state.account || !canOpen('order')) return;
  const key = 'toured:' + state.account;
  if(lget(key)) return;
  lset(key, true);
  // People who already use the app don't need it; it is still in Settings, Help.
  if(!state.history.some(o=>o.by === state.account)) openTour();
}
function openTour(){
  const steps = [1, 2, 3, 4];
  let i = 0;
  const {el, close} = openKitchenSheet('tour-sheet', '<div id="tourStep"></div>', t('tourBtn'));
  const paint = ()=>{
    const n = steps[i];
    el.querySelector('#tourStep').innerHTML = `<div class="tour-step">${ricoFace(n === 4 ? 'excited' : 'happy', 'rico-xl')}<div class="p-eyebrow">${n} / ${steps.length}</div><div class="sel-title">${esc(t('tour' + n + 'T'))}</div><p class="notif-sub">${esc(t('tour' + n))}</p><button type="button" class="btn btn-primary" id="tourNext">${esc(t(i === steps.length - 1 ? 'tourDone' : 'tourNext'))}</button></div>`;
    el.querySelector('#tourNext').onclick = ()=>{ if(i === steps.length - 1) close(); else { i++; paint(); } };
  };
  paint();
}

/* ---------- Ring chart (Rozh's video, 2026-12-22) ----------
   A thick ring of parts that stands up in 3D or lies flat. The picked part takes its colour and slides out,
   its number shows in the middle, and the names below pick parts too. Every frame is a plain drawn shape. */
const RING_COLORS = ['#3B7BFF','#C56BF0','#FFAE22','#22B573','#38BDF8','#FF6B6B','#8B7CFF','#F472B6','#14B8A6','#F59E0B','#6366F1','#84CC16'];
/* Whole percents that add up to 100. */
function ringPercents(values){
  const sum = values.reduce((a, v)=>a + v, 0) || 1, raw = values.map(v=>v / sum * 100), out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, v)=>a + v, 0);
  raw.map((v, i)=>[v - out[i], i]).sort((a, b)=>b[0] - a[0]).forEach(([, i])=>{ if(left > 0){ out[i]++; left--; } });
  return out;
}
/* rows: [[name, number]]. More than `most` rows: the smallest are added together as Others. */
function ringHtml(title, rows, {most = 7, order = false, cls = ''} = {}){
  let parts = rows.map(([name, n])=>[String(name), Number(n) || 0]).filter(([, n])=>n > 0);
  if(!parts.length) return '';
  if(!order) parts.sort((a, b)=>b[1] - a[1]);
  if(parts.length > most) parts = [...parts.slice(0, most - 1), [t('ringOthers'), parts.slice(most - 1).reduce((a, [, n])=>a + n, 0)]];
  const pct = ringPercents(parts.map(x=>x[1])), pick = parts.reduce((b, x, i)=>x[1] > parts[b][1] ? i : b, 0), flat = lget('ringFlat') === true;
  return `<section class="ring ${cls}" data-ring="${esc(JSON.stringify(parts.map(x=>x[1])))}" data-pick="${pick}">
    <header><h3>${esc(title)}</h3><div class="ring-seg" role="group" aria-label="${esc(t('ringLook'))}"><i aria-hidden="true"></i><button type="button" data-ring-look="3d" aria-pressed="${!flat}">3D</button><button type="button" data-ring-look="flat" aria-pressed="${flat}">${esc(t('ringFlat'))}</button></div></header>
    <div class="ring-stage"><svg viewBox="0 0 320 236" aria-hidden="true"></svg><output class="ring-num">${esc(reportCount(parts[pick][1]))}</output></div>
    <div class="ring-names">${parts.map(([name, n], i)=>`<button type="button" data-ring-part="${i}" aria-pressed="${i === pick}" style="--c:${RING_COLORS[i % RING_COLORS.length]}"><i aria-hidden="true"></i><span dir="auto">${esc(name)}</span><b>${esc(reportCount(pct[i]))}%</b><span class="sr-only">${esc(reportCount(n))}</span></button>`).join('')}</div>
  </section>`;
}
function attachRings(root){ root.querySelectorAll('[data-ring]').forEach(attachRing); }
function attachRing(el){
  const values = JSON.parse(el.dataset.ring), sum = values.reduce((a, v)=>a + v, 0), n = values.length;
  const svg = el.querySelector('svg'), num = el.querySelector('.ring-num'), names = [...el.querySelectorAll('[data-ring-part]')], looks = [...el.querySelectorAll('[data-ring-look]')];
  const CX = 160, CY = 112, R = 92, r = 60, DEEP = 30;
  let pick = Number(el.dataset.pick), flat = lget('ringFlat') === true, raf = 0, last = 0;
  // What is drawn now moves toward what is wanted, like a spring: tilt (1 stands up), spin, and each part's slide.
  const spring = v=>({x:v, v:0, to:v}), tilt = spring(flat ? 0 : 1), spin = spring(0), out = values.map((_, i)=>spring(i === pick ? 1 : 0));
  // A part never gets too thin to see or tap; the rest shrink a little to make room.
  const least = Math.min(.03, .5 / n), shares = values.map(v=>Math.max(least, v / sum)), whole = shares.reduce((a, v)=>a + v, 0);
  let at = -Math.PI / 2;
  const arcs = shares.map(v=>{ const a = at; at += v / whole * Math.PI * 2; return [a, at]; });
  svg.innerHTML = values.map((_, i)=>`<g data-ring-part="${i}" style="--c:${RING_COLORS[i % RING_COLORS.length]}"><path class="ring-side"/><path class="ring-top"/></g>`).join('');
  const groups = [...svg.children];
  const path = pts=>'M' + pts.map(p=>p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
  const draw = ()=>{
    const k = tilt.x, wide = 1 + .4 * k, tall = 1 - .1 * k, high = DEEP * k;
    groups.map((g, i)=>{
      const [a0, a1] = arcs[i], mid = (a0 + a1) / 2 + spin.x, push = out[i].x * 15;
      const dx = Math.cos(mid) * push * wide, dy = Math.sin(mid) * push * tall - out[i].x * 3 * k;
      const gap = n > 1 ? 6.5 : 0, steps = Math.max(3, Math.ceil((a1 - a0) / .09)), pts = [];
      const go = (rad, from, to)=>{ const g2 = Math.min(gap / rad, (a1 - a0) * .3); for(let s = 0; s <= steps; s++){ const a = from + (from < to ? g2 : -g2) + (to - from - (from < to ? 2 : -2) * g2) * s / steps + spin.x; pts.push([CX + dx + Math.cos(a) * rad * wide, CY + dy + Math.sin(a) * rad * tall - high / 2 + 4 * k]); } };
      go(R - 4, a0, a1); go(r + 4, a1, a0);
      let side = '';
      if(high > .5) for(let p = 0; p < pts.length; p++){
        const a = pts[p], b = pts[(p + 1) % pts.length], q = [a, b, [b[0], b[1] + high], [a[0], a[1] + high]];
        side += path(b[0] < a[0] ? q.reverse() : q);
      }
      g.firstChild.setAttribute('d', side); g.lastChild.setAttribute('d', path(pts));
      const spot = Math.sin(mid);
      return [spot, g];
    }).sort((a, b)=>a[0] - b[0]).forEach(([, g], i)=>{ if(svg.children[i] !== g) svg.insertBefore(g, svg.children[i] || null); });
  };
  const step = now=>{
    const dt = Math.min(.032, (now - last) / 1000 || .016); last = now;
    let moving = false;
    for(const [s, stiff, damp] of [[tilt, 130, 19], [spin, 60, 14], ...out.map(o=>[o, 260, 21])]){
      s.v += ((s.to - s.x) * stiff - s.v * damp) * dt; s.x += s.v * dt;
      if(Math.abs(s.to - s.x) < .002 && Math.abs(s.v) < .01){ s.x = s.to; s.v = 0; } else moving = true;
    }
    draw();
    raf = moving && el.isConnected ? requestAnimationFrame(step) : 0;
    if(!raf){ spin.x = spin.to = 0; }
  };
  const move = ()=>{
    if(reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches){ [tilt, spin, ...out].forEach(s=>{ s.x = s.to; s.v = 0; }); spin.x = spin.to = 0; draw(); return; }
    if(!raf){ last = performance.now(); raf = requestAnimationFrame(step); }
  };
  const paint = ()=>{
    groups.forEach(g=>g.classList.toggle('on', Number(g.dataset.ringPart) === pick));
    names.forEach((b, i)=>b.setAttribute('aria-pressed', String(i === pick)));
    looks.forEach(b=>b.setAttribute('aria-pressed', String((b.dataset.ringLook === 'flat') === flat)));
    el.classList.toggle('flat', flat);
  };
  const choose = i=>{
    if(i === pick) return;
    const before = num.textContent; pick = i;
    out.forEach((o, k)=>{ o.to = k === pick ? 1 : 0; });
    tickNumber(num, before, reportCount(values[i]));
    paint(); move();
  };
  names.forEach((b, i)=>b.onclick = ()=>choose(i));
  svg.onclick = e=>{ const g = e.target.closest('[data-ring-part]'); if(g) choose(Number(g.dataset.ringPart)); };
  looks.forEach(b=>b.onclick = ()=>{ const next = b.dataset.ringLook === 'flat'; if(next === flat) return; flat = next; lset('ringFlat', flat); tilt.to = flat ? 0 : 1; spin.to += (flat ? 1 : -1) * Math.PI * 2; paint(); move(); });
  paint(); draw();
}

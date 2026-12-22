/* Monthly report and Past months (Rozh, 2026-12-22: "redesign the whole monthly report and past orders pages").
   One full page with three tabs. Report: a month at a time with arrows, four figures with the change from the
   month before, a calendar of the orders, then what was ordered, from whom and by whom. Past months: the year
   as a chart and a card for every finished month that opens its report. Compare: two months side by side. */

let reportShown = 'now';
const rxDelta = (d, title = '')=>d === null || d === undefined || !Number.isFinite(d) ? '' : `<span class="rx-delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}"${title ? ` title="${esc(title)}"` : ''}><bdi>${d > 0 ? '+' : d < 0 ? '−' : ''}${esc(reportCount(Math.abs(d)))}</bdi></span>`;
const rxMini = (values, now = -1)=>{ const max = Math.max(1, ...values); return `<span class="rx-mini" aria-hidden="true">${values.map((n, i)=>`<i class="${i === now ? 'now' : ''}" style="--h:${n ? Math.max(18, Math.round(n / max * 100)) : 0}%"></i>`).join('')}</span>`; };
const rxWeekday = day=>t('rxDays')[day];

/* The orders History still holds for a month: how many a day, and to whom. null when it no longer has them all. */
function rxDaily(key, expected){
  const [y, m] = key.split('-').map(Number), daily = Array(new Date(Date.UTC(y, m, 0)).getUTCDate()).fill(0), names = daily.map(()=>new Map());
  let orders = 0, lines = 0;
  state.history.forEach(h=>{
    const day = erbilDate(h.date); if(!day.startsWith(key)) return;
    const i = Number(day.slice(8)) - 1; orders++; daily[i]++;
    (h.entries || []).forEach(e=>{ lines += (e.items || []).length; const name = state.suppliers.find(s=>s.id === e.supplierId)?.name || e.supplierName || t('noSupplier'); names[i].set(name, 1); });
  });
  return orders && orders >= (expected || 0) ? {daily, names:names.map(x=>[...x.keys()]), orders, lines} : null;
}
/* The change from the month before. This month is compared with the same days of last month, not all of it. */
function rxBefore(d){
  const months = state.months || [];
  if(d.key === 'all') return null;
  if(d.live){
    const key = prevMonthKey(), h = rxDaily(key, 1); if(!h) return null;
    const by = h.daily.slice(0, d.elapsed), lines = state.history.reduce((n, o)=>{ const day = erbilDate(o.date); return day.startsWith(key) && Number(day.slice(8)) <= d.elapsed ? n + (o.entries || []).reduce((a, e)=>a + (e.items || []).length, 0) : n; }, 0);
    return {key, title:t('reportSameDay')(monthLabel(key)), orders:by.reduce((a, n)=>a + n, 0), days:by.filter(Boolean).length, lines};
  }
  const m = months[months.findIndex(x=>x.month === d.key) + 1]; if(!m) return null;
  const s = m.data || m; return {key:m.month, title:monthLabel(m.month), orders:s.orders || 0, days:s.activeDays || 0, lines:s.lines || 0, suppliers:(s.suppliers || []).length};
}

/* A month as a calendar: the more orders a day had, the stronger its colour. Pointing at a day, tapping it or
   the arrow keys show that day in the card's big number. */
function rxCalendar(key, d, before){
  const month = key.slice(0, 7), [y, m] = month.split('-').map(Number), first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 1) % 7;   // the week starts on Saturday
  const max = Math.max(1, ...d.daily), last = d.live ? d.elapsed : d.daily.length;
  const label = i=>formatIraqDateTime(new Date(Date.UTC(y, m - 1, i + 1, 9)).toISOString(), {weekday:'long', day:'numeric', month:'long'});
  return `<section class="ch rx-card rx-cal report-overview-activity" data-whole="${d.orders}" data-cap="${esc(t('rxCalHint'))}">
    ${chartHead(t('rxCalendar'), t('rxCalHint'), reportCount(d.orders), '')}
    <div class="rx-week" aria-hidden="true">${[6, 0, 1, 2, 3, 4, 5].map(w=>`<span>${esc(rxWeekday(w))}</span>`).join('')}</div>
    <ul class="rx-days" role="list">${d.daily.map((n, i)=>{ const off = i >= last, names = (d.names?.[i] || []).join(state.lang === 'en' ? ', ' : '، '), line = label(i) + (names ? ' · ' + names : '');
      return `<li${i === 0 ? ` style="grid-column-start:${first + 1}"` : ''}><button type="button" data-n="${n}" data-line="${esc(line)}" tabindex="${i === last - 1 ? 0 : -1}" class="${d.live && i === last - 1 ? 'today' : ''}${n / max > .55 ? ' full' : ''}" style="--k:${n ? Math.round(28 + n / max * 72) : 0}%"${off ? ' disabled' : ''}><span aria-hidden="true">${esc(reportCount(i + 1))}</span><span class="sr-only">${esc(line)}: ${esc(t('monthsOrders')(n))}</span></button></li>`; }).join('')}</ul>
  </section>`;
}
function rxAttachCalendar(root){
  const card = root.querySelector('.rx-cal'); if(!card) return;
  const num = card.querySelector('.ch-num'), cap = card.querySelector('.ch-cap'), days = [...card.querySelectorAll('.rx-days button:not(:disabled)')];
  let held = null, shown = num.textContent;
  const paint = b=>{
    const next = reportCount(b ? b.dataset.n : card.dataset.whole);
    if(next !== shown){ tickNumber(num, shown, next); shown = next; }
    cap.textContent = b ? b.dataset.line : card.dataset.cap;
    card.classList.toggle('picked', !!b); days.forEach(x=>x.classList.toggle('on', x === b));
  };
  days.forEach((b, i)=>{
    b.addEventListener('pointerenter', e=>{ if(e.pointerType === 'mouse') paint(b); });
    b.addEventListener('focus', ()=>{ if(b.matches(':focus-visible')) paint(b); });
    b.addEventListener('blur', ()=>paint(held));
    b.addEventListener('click', ()=>{ held = held === b ? null : b; paint(held); });
    b.addEventListener('keydown', e=>{
      const side = document.documentElement.dir === 'rtl' ? -1 : 1, step = {ArrowRight:side, ArrowLeft:-side, ArrowDown:7, ArrowUp:-7}[e.key]; if(!step) return;
      const to = days[i + step]; e.preventDefault(); if(!to) return;
      b.tabIndex = -1; to.tabIndex = 0; to.focus({focusVisible:true}); paint(to);
    });
  });
  card.querySelector('.rx-days').addEventListener('pointerleave', e=>{ if(e.pointerType === 'mouse') paint(held); });
}

/* The four figures at the top. */
function rxFigures(d, before){
  const card = (k, label, value, foot, delta, mini = '')=>`<div class="rx-fig" data-k="${k}"><div class="rx-fig-top"><span>${esc(label)}</span>${delta}</div><b class="rx-fig-n">${value}</b>${mini}<small dir="auto">${esc(foot)}</small></div>`;
  const than = k=>before && before[k] !== undefined ? rxDelta((k === 'suppliers' ? d.suppliers.length : d[k]) - before[k], before.title) : '';
  const of = d.live ? d.elapsed : d.key === 'all' ? 0 : new Date(Date.UTC(+d.key.slice(0, 4), +d.key.slice(5, 7), 0)).getUTCDate();
  return `<div class="rx-figs">
    ${card('orders', t('reportOrders'), reportCount(d.orders), before ? t('rxThan')(monthLabel(before.key)) : t('rxAvgDay')(reportCount(d.days ? Math.round(d.orders / d.days * 10) / 10 : 0)), than('orders'))}
    ${card('days', t('reportDays'), reportCount(d.days), of ? t('rxOfDays')(reportCount(of)) : d.hint, than('days'), of ? `<span class="rx-meter" aria-hidden="true"><i style="width:${Math.min(100, Math.round(d.days / of * 100))}%"></i></span>` : '')}
    ${card('lines', t('reportLines'), reportCount(d.lines), t('rxPerOrder')(reportCount(d.orders ? Math.round(d.lines / d.orders * 10) / 10 : 0)), than('lines'))}
    ${card('suppliers', t('rxSuppliers'), reportCount(d.suppliers.length), d.suppliers[0]?.name || '', than('suppliers'))}
  </div>`;
}
function rxRanking(title, rows, face = false){
  if(!rows.length) return '';
  const max = Math.max(1, ...rows.map(r=>Number(r[1]) || 0));
  return `<section class="rx-card"><h3>${esc(title)}</h3><ol class="rx-rank" role="list">${rows.map(([name, n, who], i)=>`<li style="--w:${Math.max(3, Math.round((Number(n) || 0) / max * 100))}%">${face ? snAvatar(who) : `<span class="rx-no" aria-hidden="true">${esc(reportCount(i + 1))}</span>`}<span dir="auto">${esc(name)}</span><b>${esc(reportCount(n))}</b></li>`).join('')}</ol></section>`;
}
function rxWorth(d, pulse){
  const facts = [pulse?.usual != null ? [t('reportUsual'), pulseTime(pulse.usual)] : null, d.busiest >= 0 ? [t('reportBusiest'), weekdayName(d.busiest)] : null, d.live ? [t('reportStreak'), t('streakDays')(streakNow().count)] : null].filter(Boolean);
  const notes = [pulse?.quiet.length ? t('reportQuietItems')(pulseList(pulse.quiet)) : '', pulse?.fresh.length ? t('reportNewItems')(pulseList(pulse.fresh)) : ''].filter(Boolean);
  if(!facts.length && !notes.length) return '';
  return `<section class="rx-card"><h3>${esc(t('reportWorth'))}</h3><dl class="rx-facts">${facts.map(([label, val])=>`<div><dt>${esc(label)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>${notes.map(n=>`<p class="rx-note" dir="auto">${esc(n)}</p>`).join('')}</section>`;
}
const rxCards = list=>{ const on = list.filter(Boolean); return on.length ? `<div class="rx-row">${on.join('')}</div>` : ''; };

function rxReportHtml(){
  const months = (state.months || []).map(m=>m.month), order = ['now', ...months], d = reportPeriod(reportShown), pulse = d.live ? monthPulse() : null, before = rxBefore(d);
  const at = order.indexOf(reportShown), older = at >= 0 ? order[at + 1] : '', newer = at > 0 ? order[at - 1] : '';
  if(!d.live && d.key !== 'all'){ const held = rxDaily(d.key, d.orders); if(held) Object.assign(d, {daily:held.daily, names:held.names}); }
  if(d.live) d.names = rxDaily(d.month, 0)?.names;
  const wd = d.live ? thisMonthOrders().reduce((a, h)=>{ a[new Date(erbilDate(h.date) + 'T12:00:00Z').getUTCDay()]++; return a; }, Array(7).fill(0)) : d.byWeekday || [];
  const people = Object.entries(d.who || {}).map(([k, n])=>[whoLabel(k), n, k]).filter(([name, n])=>n > 0 && name).sort((a, b)=>b[1] - a[1]);
  const trends = d.live ? trendsHtml() : '', week = [6, 0, 1, 2, 3, 4, 5];
  const arrow = (key, label, cls)=>`<button type="button" class="rx-arrow ${cls}" ${key ? `data-report-key="${esc(key)}"` : 'disabled'} aria-label="${esc(key ? label + ': ' + (key === 'now' ? t('reportThisMonth') : monthLabel(key)) : label)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>`;
  return `<header class="rx-head"><div><h1 id="reportHeading" dir="auto">${esc(d.title)}</h1><p>${esc(d.hint)}</p></div>
      <div class="rx-nav">${months.length ? `<button type="button" class="rx-all" data-report-key="${reportShown === 'all' ? 'now' : 'all'}" aria-pressed="${reportShown === 'all'}">${esc(t('reportAllTime'))}</button>` : ''}${arrow(older, t('rxOlder'), 'older')}${arrow(newer, t('rxNewer'), 'newer')}</div></header>
    ${rxFigures(d, before)}
    ${d.orders ? '' : `<p class="rx-empty">${esc(t('reportEmpty'))}</p>`}
    ${rxCards([d.orders && d.daily ? rxCalendar(d.live ? d.month : d.key, d, before) : '',
      d.byMonth ? chartBars(t('yearByMonth'), d.byMonth, {caption:t('reportOrders'), now:d.byMonth.length - 1, cls:'rx-card'}) : '',
      chartBars(t('rxByWeekday'), week.map(i=>[weekdayName(i), wd[i] || 0, rxWeekday(i)]), {caption:d.busiest >= 0 ? t('reportBusiest') + ': ' + weekdayName(d.busiest) : t('reportOrders'), cls:'rx-card' + (d.daily ? '' : ' report-overview-activity')})])}
    ${rxCards([chartShare(t('chartSuppliers'), d.suppliers.map(x=>[x.name, x.n]), {caption:t('chartAll'), cls:'rx-card'}), rxRanking(t('reportTop'), d.top.map(x=>[x.name, x.times]))])}
    ${rxCards([rxWorth(d, pulse), rxRanking(t('reportWho'), people, true), trends ? `<section class="rx-card">${trends}</section>` : ''])}
    ${canDo('exports') && (d.live || d.past) ? `<footer class="rx-card rx-foot"><p>${esc(t('reportExportTitle'))}</p><div>${d.live ? `<button type="button" class="btn btn-primary" data-report-file="excel">${ICON_SHEET} ${esc(t('reportExcel'))}</button>` : ''}<button type="button" class="btn ${d.live ? 'btn-ghost' : 'btn-primary'}" data-report-file="pdf">${NAV_ICONS.record} ${esc(t('reportPrint'))}</button></div></footer>` : ''}`;
}
function rxMonthsHtml(){
  const list = state.months || [], y = yearSummary(), bars = yearMonthBars(y.year);
  const card = (m, i)=>{
    const s = m.data || m, before = list[i + 1], days = new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5, 7), 0)).getUTCDate(), wd = Array.isArray(s.byWeekday) ? s.byWeekday : [];
    return `<button type="button" class="rx-card rx-month" data-rx-month="${esc(m.month)}"><span class="rx-fig-top"><span dir="auto">${esc(monthLabel(m.month))}</span>${before ? rxDelta((s.orders || 0) - ((before.data || before).orders || 0), monthLabel(before.month)) : ''}</span>
      <span class="rx-month-mid"><span><b class="rx-fig-n">${esc(reportCount(s.orders || 0))}</b><small>${esc(t('reportOrders'))}</small></span>${wd.some(Boolean) ? rxMini([6, 0, 1, 2, 3, 4, 5].map(w=>wd[w] || 0)) : ''}</span>
      <span class="rx-month-foot" dir="auto">${esc(t('reportGradeHint')(s.activeDays || 0, days))}${s.topItems?.[0] ? ` · ${esc(s.topItems[0].name)}` : ''}</span></button>`;
  };
  return `<header class="rx-head"><div><h1 id="reportHeading">${esc(t('monthsTitle'))}</h1><p>${esc(t('monthsHint'))}</p></div></header>
    <div class="rx-row rx-year">${chartBars(t('rxYear')(y.year), bars.map((b, i)=>[b.label, b.orders, String(i + 1)]), {caption:t('reportOrders'), now:bars.findIndex(b=>b.now), cls:'rx-card'})}
      <section class="rx-card"><h3>${esc(t('yearBtn'))}</h3><dl class="rx-facts rx-lines"><div><dt>${esc(t('yearStreak'))}</dt><dd>${esc(t('streakDays')(y.streak))}</dd></div>${y.best ? `<div><dt>${esc(t('rxBestMonth'))}</dt><dd dir="auto">${esc(monthLabel(y.best.month))}</dd></div>` : ''}<div><dt>${esc(t('yearMonthsCount'))}</dt><dd>${esc(reportCount(bars.filter(b=>b.orders).length))}</dd></div>${y.top[0] ? `<div><dt>${esc(t('reportTop'))}</dt><dd dir="auto">${esc(y.top[0][0])}</dd></div>` : ''}</dl></section></div>
    ${list.length ? `<div class="rx-months">${list.map(card).join('')}</div>` : `<p class="rx-empty">${esc(t('monthsNone'))}</p>`}`;
}
function rxCompareHtml(pick){
  const list = state.months || [], a = list[pick.a], b = list[pick.b];
  const chips = (which, label)=>`<div class="rx-pick" role="radiogroup" aria-label="${esc(label)}"><i class="rx-key ${which}" aria-hidden="true"></i><div>${list.map((m, i)=>`<button type="button" role="radio" aria-checked="${i === pick[which]}" data-rx-${which}="${i}">${esc(monthLabel(m.month))}</button>`).join('')}</div></div>`;
  const row = (label, x, y)=>{ x = Number(x) || 0; y = Number(y) || 0; const max = Math.max(1, x, y); return `<li><div class="rx-vs-top"><span dir="auto">${esc(label)}</span>${rxDelta(x - y)}</div><div class="rx-vs"><i class="a" style="--w:${x / max * 100}%"></i><b>${esc(reportCount(x))}</b><i class="b" style="--w:${y / max * 100}%"></i><b>${esc(reportCount(y))}</b></div></li>`; };
  const times = m=>new Map(((m.data || m).topItems || []).map(x=>[x.name, x.times])), sup = m=>new Map(((m.data || m).suppliers || []).map(x=>[x.name === '-' ? t('noSupplier') : x.name, x.orders]));
  const both = (f)=>{ const x = f(a), y = f(b); return [...new Set([...x.keys(), ...y.keys()])].map(n=>[n, x.get(n) || 0, y.get(n) || 0]).sort((p, q)=>Math.max(q[1], q[2]) - Math.max(p[1], p[2])).slice(0, 8); };
  const A = a.data || a, B = b.data || b, block = (title, rows)=>rows.length ? `<section class="rx-card"><h3>${esc(title)}</h3><ul class="rx-vs-list" role="list">${rows.map(r=>row(...r)).join('')}</ul></section>` : '';
  return `<header class="rx-head"><div><h1 id="reportHeading">${esc(t('compareTitle'))}</h1></div></header>
    <section class="rx-card rx-picks">${chips('a', t('compareFirst'))}${chips('b', t('compareSecond'))}</section>
    <div class="rx-row">${block(t('rxTotals'), [[t('reportOrders'), A.orders, B.orders], [t('reportDays'), A.activeDays, B.activeDays], [t('reportLines'), A.lines, B.lines]])}${block(t('chartSuppliers'), both(sup))}</div>
    ${block(t('reportTop'), both(times))}`;
}

const openMonthsSheet = (start = 'list')=>openReportSheet(document.activeElement, start === 'compare' && (state.months || []).length >= 2 ? 'compare' : 'months');
function openReportSheet(opener = document.activeElement, tab = 'report'){
  if(document.getElementById('reportFull')) return;
  closeSelSheet?.();
  const layer = document.createElement('div');
  layer.id = 'reportFull'; layer.className = 'report-full rx'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-labelledby', 'reportHeading');
  const backId = opener?.id, still = ()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tabs = [['report', t('rxReport')], ['months', t('monthsTitle')], ...((state.months || []).length >= 2 ? [['compare', t('rxCompare')]] : [])], pick = {a:0, b:1};
  if(reportShown !== 'all' && reportShown !== 'now' && !(state.months || []).some(m=>m.month === reportShown)) reportShown = 'now';
  layer.innerHTML = `<header class="report-full-top rx-top"><div class="rx-seg" role="tablist"><i aria-hidden="true"></i>${tabs.map(([k, label])=>`<button type="button" role="tab" data-rx-tab="${k}" aria-selected="false">${esc(label)}</button>`).join('')}</div>
    <button type="button" class="report-full-close" data-report-close aria-label="${esc(t('reportClose'))}">${ICON_CLOSE_SM}</button></header><div class="rx-in"></div>`;
  document.body.appendChild(layer);
  const body = layer.querySelector('.rx-in'), seg = layer.querySelector('.rx-seg');
  const close = ()=>{
    if(layer.classList.contains('out')) return;
    layer.classList.add('out');
    document.removeEventListener('keydown', onKey, true);
    const finish = ()=>{
      const active = document.activeElement, shouldRestore = active === document.body || layer.contains(active);
      layer.remove();
      // History can redraw while the report is open, replacing the original launcher.
      const back = opener?.isConnected ? opener : backId ? document.getElementById(backId) : null;
      if(shouldRestore) back?.focus?.({preventScroll:true});
    };
    if(still()) finish(); else setTimeout(finish, 200);
  };
  const onKey = e=>{
    if(e.defaultPrevented) return;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    else if(e.key === 'Tab'){
      const focus = [...layer.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input[type=range]')], edge = e.shiftKey ? focus[0] : focus.at(-1);
      if(!layer.contains(document.activeElement) || document.activeElement === edge){ e.preventDefault(); (e.shiftKey ? focus.at(-1) : focus[0])?.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  const mark = ()=>{
    const all = [...seg.querySelectorAll('button')], on = all.find(b=>b.dataset.rxTab === tab) || all[0];
    all.forEach(b=>b.setAttribute('aria-selected', String(b === on)));
    seg.style.setProperty('--x', on.offsetLeft + 'px'); seg.style.setProperty('--w', on.offsetWidth + 'px');
  };
  const paint = (dir = 0)=>{
    mark();
    body.innerHTML = tab === 'months' ? rxMonthsHtml() : tab === 'compare' ? rxCompareHtml(pick) : rxReportHtml();
    attachCharts(body); rxAttachCalendar(body);
    if(dir && !still()) body.animate?.([{opacity:0, transform:`translateX(${(document.documentElement.dir === 'rtl' ? -1 : 1) * dir * 18}px)`}, {opacity:1, transform:'none'}], {duration:240, easing:'cubic-bezier(.32,.72,0,1)'});
    body.querySelectorAll('[data-report-key]').forEach(b=>b.onclick = ()=>{
      const cls = b.classList.contains('older') ? 'older' : b.classList.contains('newer') ? 'newer' : 'rx-all';
      reportShown = b.dataset.reportKey; paint(cls === 'older' ? -1 : 1);
      (body.querySelector(`.${cls}:not(:disabled)`) || body.querySelector('.rx-nav button:not(:disabled)'))?.focus({preventScroll:true, focusVisible:false});
    });
    body.querySelectorAll('[data-rx-month]').forEach(b=>b.onclick = ()=>{ reportShown = b.dataset.rxMonth; tab = 'report'; paint(1); layer.scrollTop = 0; seg.querySelector('button').focus({preventScroll:true, focusVisible:false}); });
    for(const k of ['a', 'b']) body.querySelectorAll(`[data-rx-${k}]`).forEach(x=>x.onclick = ()=>{ const i = +x.getAttribute('data-rx-' + k), other = k === 'a' ? 'b' : 'a'; if(pick[other] === i) pick[other] = pick[k]; pick[k] = i; paint(); body.querySelector(`[data-rx-${k}="${i}"]`)?.focus({preventScroll:true, focusVisible:false}); });
    body.querySelectorAll('[data-report-file]').forEach(b=>b.onclick = ()=>withBusy(b, async()=>{
      const past = (state.months || []).find(m=>m.month === reportShown);
      try{ if(past) await exportPastMonth(past); else await exportMonth(b.dataset.reportFile); }
      catch(e){ console.error('Month file failed', e); await showAlert(esc(t('exportFailed'))); }
    }));
  };
  seg.querySelectorAll('button').forEach((b, i)=>b.onclick = ()=>{ if(b.dataset.rxTab === tab) return; const was = tabs.findIndex(x=>x[0] === tab); tab = b.dataset.rxTab; if(tab === 'report') reportShown = 'now'; paint(i > was ? 1 : -1); layer.scrollTop = 0; });
  layer.querySelector('[data-report-close]').onclick = close;
  paint();
  requestAnimationFrame(()=>{
    if(!layer.isConnected || layer.classList.contains('out')) return;
    mark(); layer.classList.add('in');
    if(!layer.contains(document.activeElement)) layer.querySelector('[data-report-close]').focus({preventScroll:true, focusVisible:false});
  });
  document.fonts?.ready.then(()=>{ if(layer.isConnected) mark(); });
}

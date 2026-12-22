/* The app's charts (Rozh, 2026-12-22, after her dashboard video): a calm card with a small title and one big
   number. Pointing at a part, tapping it or moving with the arrow keys fades the others, and the big number
   counts to that part; letting go counts back to the total. Used by the monthly report and by Rico.
   Colours are fixed solid tones, checked for colour blindness on both looks (style.css --ch1 to --ch6). */
const chartNum = n=>{ const v = Number(n) || 0; return v.toLocaleString(typeof intlLocale === 'function' ? intlLocale() : 'en', {maximumFractionDigits:Math.abs(v) >= 100 ? 0 : 2}); };
const chartHead = (title, caption, value, unit)=>`<header class="ch-head"><h3 dir="auto">${esc(title)}</h3><p class="ch-now"><output class="ch-num">${esc(value)}</output>${unit ? `<span class="ch-unit" dir="auto">${esc(unit)}</span>` : ''}</p><p class="ch-cap" dir="auto">${esc(caption)}</p></header>`;
const chartData = o=>esc(JSON.stringify(o));

/* Whole percents that add up to 100. */
function sharePercents(values){
  const sum = values.reduce((a, v)=>a + v, 0) || 1, raw = values.map(v=>v / sum * 100), out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, v)=>a + v, 0);
  raw.map((v, i)=>[v - out[i], i]).sort((a, b)=>b[0] - a[0]).forEach(([, i])=>{ if(left > 0){ out[i]++; left--; } });
  return out;
}

/* One amount after another: days, weekdays, months. rows: [[label, number, short label]]. */
function chartBars(title, rows, {caption = '', unit = '', average = false, now = -1, cls = ''} = {}){
  const list = rows.map(([label, n, short])=>[String(label), Number(n) || 0, String(short ?? label)]);
  if(!list.length || !list.some(x=>x[1] > 0)) return '';
  const max = Math.max(...list.map(x=>x[1])), whole = list.reduce((a, x)=>a + x[1], 0) / (average ? list.length : 1), step = list.length > 16 ? 5 : list.length > 10 && list.some(x=>x[2].length > 2) ? 3 : 1;
  return `<section class="ch ch-bars ${cls}" data-ch="bars" data-ch-rows="${chartData(list.map(x=>x.slice(0, 2)))}" data-ch-whole="${whole}" data-ch-cap="${esc(caption)}">
    ${chartHead(title, caption, chartNum(whole), unit)}
    <div class="ch-plot"><ul role="list" class="ch-cols" style="--n:${list.length}">${list.map(([label, n, short], i)=>`<li class="${i === now ? 'now' : ''}"><span class="sr-only">${esc(label)}: ${esc(chartNum(n))}</span><i aria-hidden="true"><b style="--h:${n ? Math.max(5, n / max * 100).toFixed(1) : 0}%"></b></i><small aria-hidden="true">${step === 1 || i === list.length - 1 || (i % step === 0 && list.length - 1 - i >= step / 2) ? esc(short) : ''}</small></li>`).join('')}</ul>
      <input type="range" min="0" max="${list.length - 1}" value="${now >= 0 ? now : list.findIndex(x=>x[1] === max)}" aria-label="${esc(title)}" aria-valuetext="${esc(caption)}"></div>
  </section>`;
}

/* How a whole is split: a half ring of separate thick parts, the biggest first, and the same parts as a list
   with their amounts. More than `most` parts: the smallest are added together as Others. */
function chartShare(title, rows, {most = 6, unit = '', caption = '', cls = ''} = {}){
  let parts = rows.map(([name, n])=>[String(name), Number(n) || 0]).filter(([, n])=>n > 0).sort((a, b)=>b[1] - a[1]);
  if(!parts.length) return '';
  const others = parts.length > most;
  if(others) parts = [...parts.slice(0, most - 1), [t('chartOthers'), parts.slice(most - 1).reduce((a, [, n])=>a + n, 0)]];
  const values = parts.map(x=>x[1]), pct = sharePercents(values), sum = values.reduce((a, v)=>a + v, 0);
  // A tiny part is still wide enough to see and point at.
  const least = Math.min(.035, .6 / parts.length), wide = values.map(v=>Math.max(least, v / sum)), all = wide.reduce((a, v)=>a + v, 0);
  let at = 0;
  const colour = i=>others && i === parts.length - 1 ? 'var(--ch-rest)' : `var(--ch${i + 1})`;
  const arcs = wide.map((v, i)=>{ const from = at / all; at += v; return `<path data-ch-part="${i}" style="--c:${colour(i)};--i:${i}" d="${shareArc(from, at / all, parts.length)}"/>`; }).join('');
  return `<section class="ch ch-share ${cls}" data-ch="share" data-ch-rows="${chartData(parts.map(([n, v], i)=>[n, v, pct[i]]))}" data-ch-whole="${sum}" data-ch-cap="${esc(caption)}">
    ${chartHead(title, caption, chartNum(sum), unit)}
    <div class="ch-gauge"><svg viewBox="0 0 320 166" aria-hidden="true">${arcs}</svg><p><b class="ch-pct">${pct[0]}%</b><span dir="auto">${esc(parts[0][0])}</span></p></div>
    <ul class="ch-list" role="list">${parts.map(([name, n], i)=>`<li><button type="button" data-ch-part="${i}" aria-pressed="false" style="--c:${colour(i)};--w:${Math.max(2, n / values[0] * 100).toFixed(1)}%"><i aria-hidden="true"></i><span dir="auto">${esc(name)}</span><b>${esc(chartNum(n))}</b><small>${pct[i]}%</small></button></li>`).join('')}</ul>
  </section>`;
}
/* One part of the half ring, from and to 0 to 1 (left to right), with rounded corners and a gap beside it. */
function shareArc(from, to, count){
  const R = 154, r = 114, cx = 160, cy = 160, gap = count > 1 ? 3.2 : 0, k = 9;
  const a0 = Math.PI * (1 + from), a1 = Math.PI * (1 + to), at = (rad, a)=>`${(cx + Math.cos(a) * rad).toFixed(2)} ${(cy + Math.sin(a) * rad).toFixed(2)}`;
  const side = rad=>gap / 2 / rad, c = Math.min(k, (a1 - a0) * r * .32), big = (a1 - a0) > Math.PI ? 1 : 0;
  const o0 = a0 + side(R), o1 = a1 - side(R), i0 = a0 + side(r), i1 = a1 - side(r), co = c / R, ci = c / r;
  return `M${at(R - c, o0)}Q${at(R, o0)} ${at(R, o0 + co)}A${R} ${R} 0 ${big} 1 ${at(R, o1 - co)}Q${at(R, o1)} ${at(R - c, o1)}L${at(r + c, i1)}Q${at(r, i1)} ${at(r, i1 - ci)}A${r} ${r} 0 ${big} 0 ${at(r, i0 + ci)}Q${at(r, i0)} ${at(r + c, i0)}Z`;
}

/* How something moved: up to three lines. series: [[name, [numbers]]], labels: one per point. */
function chartLine(title, labels, series, {caption = '', unit = '', cls = '', whole} = {}){
  const list = series.slice(0, 3).map(([name, v])=>[String(name), v.map(x=>x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x))]);
  const flat = list.flatMap(x=>x[1]).filter(x=>x !== null), n = labels.length;
  if(n < 2 || flat.length < 2) return '';
  const top = Math.max(...flat), low = Math.min(...flat), room = (top - low) * .18 || Math.abs(top) * .1 || 1, hi = top + room, lo = low >= 0 ? Math.max(0, low - room) : low - room;
  const X = i=>6 + i / (n - 1) * 588, Y = v=>(1 - (v - lo) / (hi - lo)) * 150 + 5;
  const line = v=>{ let d = '', on = false; v.forEach((y, i)=>{ if(y === null){ on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(y).toFixed(1)}`; on = true; }); return d; };
  const last = whole ?? list[0][1].findLast(x=>x !== null);
  return `<section class="ch ch-line ${cls}" data-ch="line" data-ch-rows="${chartData(list)}" data-ch-labels="${chartData(labels.map(String))}" data-ch-whole="${last}" data-ch-cap="${esc(caption)}" data-ch-y="${lo},${hi}">
    ${chartHead(title, caption, chartNum(last), unit)}
    <div class="ch-plot"><svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">${list.map(([, v], i)=>`<path style="--c:var(--ch${i + 1})" d="${line(v)}"/>`).join('')}</svg><i class="ch-cross" aria-hidden="true"></i>${list.map((_, i)=>`<i class="ch-dot" aria-hidden="true" style="--c:var(--ch${i + 1})"></i>`).join('')}
      <input type="range" min="0" max="${n - 1}" value="${n - 1}" aria-label="${esc(title)}" aria-valuetext="${esc(caption)}"></div>
    <div class="ch-axis" aria-hidden="true"><span>${esc(labels[0])}</span><span>${esc(labels[n - 1])}</span></div>
    ${list.length > 1 ? `<ul class="ch-key" role="list">${list.map(([name], i)=>`<li style="--c:var(--ch${i + 1})"><i aria-hidden="true"></i><span dir="auto">${esc(name)}</span><b></b></li>`).join('')}</ul>` : ''}
  </section>`;
}

function attachCharts(root){ root?.querySelectorAll?.('[data-ch]:not([data-ch-on])').forEach(attachChart); }
function attachChart(el){
  el.dataset.chOn = '1';
  const kind = el.dataset.ch, rows = JSON.parse(el.dataset.chRows), whole = Number(el.dataset.chWhole), cap = el.dataset.chCap;
  const num = el.querySelector('.ch-num'), capEl = el.querySelector('.ch-cap'), slider = el.querySelector('input[type=range]'), plot = el.querySelector('.ch-plot');
  let shown = chartNum(whole), pick = -1;
  const say = (value, caption)=>{ const next = chartNum(value); if(next !== shown){ tickNumber(num, shown, next); shown = next; } if(capEl.textContent !== caption) capEl.textContent = caption; };
  const labels = kind === 'line' ? JSON.parse(el.dataset.chLabels) : [];
  const [lo, hi] = (el.dataset.chY || '0,1').split(',').map(Number);
  const gauge = el.querySelector('.ch-gauge p'), pct = gauge?.querySelector('b');
  const choose = i=>{
    if(i === pick) return;
    pick = i; el.classList.toggle('picked', i >= 0);
    if(kind === 'line'){
      el.querySelectorAll('.ch-dot').forEach((dot, s)=>{ const v = i < 0 ? null : rows[s][1][i]; dot.hidden = v === null || v === undefined; if(!dot.hidden){ dot.style.left = (6 + i / (labels.length - 1) * 588) / 6 + '%'; dot.style.top = ((1 - (v - lo) / (hi - lo)) * 150 + 5) / 1.6 + '%'; } });
      const cross = el.querySelector('.ch-cross'); cross.hidden = i < 0; if(i >= 0) cross.style.left = (6 + i / (labels.length - 1) * 588) / 6 + '%';
      el.querySelectorAll('.ch-key b').forEach((b, s)=>{ const v = rows[s][1][i < 0 ? rows[s][1].findLastIndex(x=>x !== null) : i]; b.textContent = v === null || v === undefined ? '' : chartNum(v); });
      if(i < 0) say(whole, cap); else say(rows[0][1][i] ?? 0, labels[i]);
    }else{
      el.querySelectorAll('.ch-cols li').forEach((li, k)=>li.classList.toggle('on', k === i));
      el.querySelectorAll('[data-ch-part]').forEach(p=>{ const on = Number(p.dataset.chPart) === i; p.classList.toggle('on', on); if(p.tagName === 'BUTTON') p.setAttribute('aria-pressed', String(on)); });
      if(gauge){ const r = rows[Math.max(0, i)], to = r[2] + '%'; if(pct.textContent !== to) tickNumber(pct, pct.textContent, to); gauge.lastElementChild.textContent = r[0]; }
      if(i < 0) say(whole, cap); else say(rows[i][1], rows[i][0]);
    }
    if(slider) slider.setAttribute('aria-valuetext', i < 0 ? cap : `${kind === 'line' ? labels[i] : rows[i][0]}: ${shown}`);
  };
  if(slider){
    const count = Number(slider.max) + 1;
    const at = x=>{ const r = plot.getBoundingClientRect(); let p = (x - r.left) / r.width; if(kind === 'bars' && document.documentElement.dir === 'rtl') p = 1 - p; return Math.max(0, Math.min(count - 1, kind === 'line' ? Math.round(p * (count - 1)) : Math.floor(p * count))); };
    plot.addEventListener('pointermove', e=>{ if(e.pointerType === 'mouse' || e.buttons){ const i = at(e.clientX); slider.value = i; choose(i); } });
    plot.addEventListener('pointerdown', e=>{ const i = at(e.clientX); if(e.pointerType !== 'mouse' && i === pick){ choose(-1); return; } choose(i); });
    plot.addEventListener('pointerleave', e=>{ if(e.pointerType === 'mouse') choose(-1); });
    slider.addEventListener('keydown', ()=>setTimeout(()=>choose(Number(slider.value)), 0));
    slider.addEventListener('blur', ()=>choose(-1));
  }else{
    let held = -1;
    el.querySelectorAll('[data-ch-part]').forEach(p=>{
      const i = Number(p.dataset.chPart);
      p.addEventListener('pointerenter', e=>{ if(e.pointerType === 'mouse') choose(i); });
      p.addEventListener('pointerleave', e=>{ if(e.pointerType === 'mouse') choose(held); });
      p.addEventListener('click', ()=>{ held = held === i ? -1 : i; choose(held); });
    });
  }
  if(kind === 'line'){ pick = 0; choose(-1); }
}

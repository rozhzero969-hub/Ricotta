/* global haloGlow, ringGlow */
/* The two moments that fill the whole screen for a second (Rozh, 2026-12-23), and hiding things in the top bar.

   The streak: back in the top bar as a small apricot ring with the number in it. Pressing it opens a page where a
   ring of light blooms, stops half way and settles into a halo. The halo's bright part and the marks inside it show
   the way to the next goal, and the circles below are the last days. After the day's first order the page opens by
   itself, the new number drops in, and it closes again by itself. Closing shrinks the halo back into the top bar.

   Send pressed, and every order sent: a green ring rises from the button, counts the suppliers (or shows the tick)
   and opens into the page under it.

   Right-click or hold the streak, the dollar rate or Rico in the top bar to hide it; Settings brings it back.

   The light is drawn only while one of these is open, and the page behind rests meanwhile (html.moment).
   Depends on: haloGlow, ringGlow (glow.js), canMove, featureOn (features.js), state, t, esc, api. */
const momentRest = on=>{
  const app = document.getElementById('app');
  if(on) ricoMiniClose(true);   // the small chat never stands over a full-screen page
  document.documentElement.classList.toggle('moment', on);
  if(app) app.inert = on;
};

const streakPage = (()=>{
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="#5A2412" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.6 4.6L19.2 7.2"/></svg>';
  const goals = n=>{ const next = nextGoal(n), prev = [0, ...STREAK_GOALS].filter(g=>g <= n).pop() || 0; return {next, prev, part:Math.max(.03, (n - prev) / (next - prev))}; };
  const mid = r=>({x:r.left + r.width / 2, y:r.top + r.height / 2});
  let el = null, light = null, back = null, still = false, closing = false, open_ = 0, hole = 0, timers = [], touched = false, count = 0, waiting = [];
  const P = {x:0, y:0, r:0, g:1, f:0}, from = {x:0, y:0}, was = {}; let partV = 0, partTo = 0;
  const $ = q=>el.querySelector(q), later = (f, ms)=>timers.push(setTimeout(f, still ? 0 : ms));
  /* The chip, or (when it is hidden) the account button it lives beside. */
  const home = ()=>[document.getElementById('streakChip'), document.getElementById('accountBtn')].find(b=>b?.offsetWidth) || null;

  function fit(){
    const W = innerWidth, H = innerHeight, low = $('.sk-low'), lh = low.offsetHeight, room = H - lh - 46;
    P.r = Math.max(56, Math.min(W * .35, room * .38, 240)); P.x = W / 2; P.y = Math.max(P.r * 1.25 + 24, room * .52);
    const mark = $('.sk-mid');
    mark.style.transform = `translate(${P.x}px,${P.y}px)`; mark.style.setProperty('--fs', Math.round(P.r * (count > 999 ? .5 : count > 99 ? .66 : .84)) + 'px');
    low.style.top = Math.max(P.y + P.r * 1.12, Math.min(H - lh - 22, P.y + P.r * 1.25 + 20)) + 'px';
    dial();
  }
  /* A dial inside the halo: one mark for each day from the last goal to the next. */
  function dial(){
    const g = goals(count), n = Math.min(60, g.next - g.prev), lit = Math.round((count - g.prev) / (g.next - g.prev) * n), r = P.r * .86, s = $('.sk-dial');
    s.setAttribute('viewBox', `${-P.r} ${-P.r} ${P.r * 2} ${P.r * 2}`); s.style.width = s.style.height = P.r * 2 + 'px';
    if(s.childElementCount !== n) s.innerHTML = '<line/>'.repeat(n);
    [...s.children].forEach((e, i)=>{
      const a = (i + .5) / n * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a), k = i < lit ? .945 : .958;
      e.setAttribute('x1', x * r); e.setAttribute('y1', y * r); e.setAttribute('x2', x * r * k); e.setAttribute('y2', y * r * k);
      e.style.setProperty('--w', i * .03 + 's'); e.classList.toggle('l', i < lit);
    });
  }
  const digits = n=>[...String(n)].map((c, i)=>`<span style="--i:${i}">${c}</span>`).join('');
  /* The last days, from the streak itself: the run now, and the one before it if it broke this week. */
  function dayList(s){
    const n = innerWidth < 700 ? 7 : 11, today = erbilDate(new Date().toISOString()), at = d=>Date.parse(d + 'T00:00:00Z') / 864e5, t0 = at(today);
    const last = s.lastDay ? at(s.lastDay) : 0, lost = s.lost?.day ? at(s.lost.day) : 0;
    const run = s.count || (s.lost ? 0 : s.recoverable);
    const words = {weekday:n === 7 && state.lang !== 'en' ? 'narrow' : 'short'};
    return Array.from({length:n}, (_, i)=>{
      const d = t0 - (n - 1 - i), now = d === t0;
      const yes = (last && d <= last && d > last - run) || (lost && d < lost && d >= lost - s.lost.count);
      const name = now ? t('today') : formatIraqDateTime(new Date(d * 864e5 + 36e5 * 9), words);
      return `<li class="${yes ? 'y' : ''}${now ? ' now' : ''}" style="--i:${i}"><em>${TICK}</em><span>${esc(name)}</span></li>`;
    }).join('');
  }
  function words(s){
    const goal = STREAK_GOALS.includes(count) && s.lit;
    $('.sk-say').textContent = count ? (goal ? t('streakMilestone')(count) : s.lit ? t('streakIn') : t('streakNotYet')) : s.recoverable ? t('streakBroken')(s.recoverable) : t('streakNone');
    $('.sk-unit').textContent = t('streakUnit')(count);
    $('.sk-next').innerHTML = `${esc(t('streakNextL'))} <b>${goals(count).next}</b>`; $('.sk-best').innerHTML = `${esc(t('streakBestL'))} <b>${Math.max(s.best || 0, count)}</b>`;
    const again = $('.sk-again'); again.hidden = !(s.recoverable && canOpen('assistant'));
    if(!again.hidden){
      const until = s.until ? formatIraqDateTime(new Date(s.until + 'T12:00:00+03:00'), {day:'numeric', month:'long'}) : '';
      again.innerHTML = `<p>${esc(t('streakAgainHint')(s.recoverable, until))}</p><button type="button" class="sk-btn">${esc(t('streakAgain')(s.recoverable))}</button>`;
      again.lastElementChild.onclick = bringBack;
    }
  }
  /* The number changes under your eyes: only the digits that differ turn over. */
  function turnTo(s, more){
    const old = String(count), now = String(s.count); count = s.count;
    $('.sk-num').innerHTML = [...now].map((c, i)=>`<span style="--i:${i}" class="${old[old.length - now.length + i] === c ? 'same' : 'new'}">${c}</span>`).join('');
    partTo = goals(count).part; if(still) P.f = partTo;
    words(s); $('.sk-days').innerHTML = dayList(s); fit();
    const day = $('.sk-days').lastElementChild; if(more && day) day.classList.add('in');
    light?.pulse(P.x, P.y); light?.paint();
    if(STREAK_GOALS.includes(count)) try{ playMilestone(); }catch(_){ /* sound never stops the page */ }
  }
  async function bringBack(e){
    const b = e.currentTarget; touched = true; b.disabled = true;
    const session = apiSession(), r = await api('streak/recover', {method:'POST'});
    if(!apiSessionMatches(session)) return;
    if(!r.ok || !r.data?.streak){ b.disabled = false; toast(t(r.status === 0 ? 'offlineAction' : 'streakRecoverFailed'), 'error'); return; }
    state.streak = r.data.streak; paintStreakChip(true);
    if(el && !closing) turnTo(r.data.streak);
  }

  function frame(dt){
    if(dt && closing){
      open_ = Math.max(0, open_ - dt / .52);
      const u = 1 - open_, e = 1 - Math.pow(1 - u, 3.2);
      P.x = was.x + (from.x - was.x) * e; P.y = was.y + (from.y - was.y) * e; P.r = was.r + (15.5 - was.r) * e; hole = was.h + (P.r * 1.35 - was.h) * Math.min(1, e * 1.04);
    }else if(dt){
      open_ = Math.min(1, open_ + dt * 1.5);
      partV += ((partTo - P.f) * 9 - partV * 6) * dt; P.f += partV * dt;
    }
    shape(); return P;
  }
  function shape(){
    if(!el) return;
    if(closing){ el.style.clipPath = `circle(${Math.max(0, hole)}px at ${P.x}px ${P.y}px)`; el.style.opacity = Math.min(1, open_ * 5); if(open_ <= 0) queueMicrotask(gone); return; }
    const e = open_ * open_ * (3 - 2 * open_);
    el.style.clipPath = open_ < 1 ? `circle(${8 + e * Math.hypot(innerWidth, innerHeight)}px at ${from.x}px ${from.y}px)` : 'none';
  }
  function gone(){
    if(!el) return;
    timers.forEach(clearTimeout); timers = [];
    const old = el, l = light; el = light = null; closing = false;
    l?.stop(); old.style.visibility = 'hidden'; setTimeout(()=>old.remove(), 720);
    document.removeEventListener('keydown', key, true); removeEventListener('resize', resized);
    momentRest(false); if(back?.isConnected && back.offsetWidth) back.focus({preventScroll:true});
    waiting.splice(0).forEach(f=>f());
  }
  function close(){
    if(!el || closing) return;
    const b = home(); if(b){ Object.assign(from, mid(b.getBoundingClientRect())); back = b; }
    if(still){ gone(); return; }
    Object.assign(was, {x:P.x, y:P.y, r:P.r, h:Math.hypot(Math.max(P.x, innerWidth - P.x), Math.max(P.y, innerHeight - P.y))});
    hole = was.h; open_ = 1; closing = true; el.classList.add('shut');
  }
  const key = e=>{
    if(!el) return;
    touched = true;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if(e.key === 'Tab'){ const b = [...el.querySelectorAll('button')].filter(x=>x.offsetWidth && !x.disabled), i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length]?.focus(); }
    else if(e.key.length === 1 && !e.metaKey && !e.ctrlKey) e.stopImmediatePropagation();   // the page's own one-key shortcuts rest too
  };
  const resized = ()=>{ if(el && !closing){ $('.sk-days').innerHTML = dayList(streakNow()); fit(); light?.paint(); } };
  /* before: the streak as it was when the order went out; the page then starts there and the new day arrives. */
  function open(before){
    if(el) return;
    const s = streakNow(), first = before && before.count !== s.count ? {...s, ...before} : s;
    count = first.count; still = !canMove(); touched = false; closing = false;
    const b = home(); back = b; Object.assign(from, b ? mid(b.getBoundingClientRect()) : {x:innerWidth / 2, y:40});
    el = document.createElement('section'); el.className = 'moment-page streak-page'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('streakTitle'));
    el.innerHTML = `<div class="mo-light"></div><button type="button" class="sk-x" aria-label="${esc(t('close'))}">${ICON_CLOSE_SM}</button>
      <div class="sk-mid"><svg class="sk-dial" aria-hidden="true"></svg><div><div class="sk-num" dir="ltr">${digits(count)}</div><div class="sk-unit"></div></div></div>
      <div class="sk-low"><p class="sk-say" role="status"></p><ul class="sk-days">${dayList(first)}</ul><div class="sk-facts"><div class="sk-next"></div><div class="sk-best"></div></div><div class="sk-again" hidden></div></div>`;
    document.body.append(el); momentRest(true);
    words(first); fit(); partV = 0; partTo = still ? goals(count).part : 0; P.f = partTo; open_ = still ? 1 : 0; P.g = 1;
    light = haloGlow($('.mo-light'), {listen:el, still, live:frame, day:lightLook});
    if(!light?.live){ still = true; open_ = 1; el.classList.add('no-light'); }
    shape(); el.classList.add('on');
    later(()=>{ partTo = goals(count).part; }, 1500);
    if(first !== s) later(()=>{ if(el && !closing) turnTo(s, true); }, 1900);
    if(before) timers.push(setTimeout(()=>{ if(!touched) close(); }, 6200));
    $('.sk-x').onclick = close; el.addEventListener('pointerdown', ()=>{ touched = true; });
    document.addEventListener('keydown', key, true); addEventListener('resize', resized);
    $('.sk-x').focus({preventScroll:true});
  }
  return {open, close, get on(){ return !!el; }, closed:()=>el ? new Promise(f=>waiting.push(f)) : Promise.resolve(), drop(){ closing = false; gone(); }};
})();
function openStreakSheet(){ streakPage.open(); }

/* The ring in the top bar: how far it is to the next goal, with the number inside. */
let streakRingN = 0;
function streakMark(n, lit){
  const next = nextGoal(n), prev = [0, ...STREAK_GOALS].filter(g=>g <= n).pop() || 0, id = 'skg' + (++streakRingN);
  return `<span class="sk-mini${lit ? ' lit' : ''}" data-n="${String(n).length}"><svg viewBox="0 0 36 36" fill="none" stroke-width="3" stroke-linecap="round" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFB57C"/><stop offset="1" stop-color="#D95F33"/></linearGradient></defs><circle cx="18" cy="18" r="15.5" stroke="rgba(222,120,60,.24)"/><circle class="g" cx="18" cy="18" r="15.5" pathLength="100" stroke="${lit ? `url(#${id})` : '#A08A7C'}" stroke-dasharray="${(Math.max(.03, (n - prev) / (next - prev)) * 100).toFixed(1)} 100" transform="rotate(-90 18 18)"/></svg><b>${n}</b></span>`;
}

/* A page of light with a ring that rises from the button that was pressed. Leaving, the ring opens past the edges
   while the page under it comes through, so it never just disappears (Rozh, 2026-12-24). */
let pressedAt = null;
document.addEventListener('pointerdown', e=>{ pressedAt = {x:e.clientX, y:e.clientY, t:Date.now()}; }, {capture:true, passive:true});
function ringPage(cls, label, html){
  if(!canMove() || document.hidden || document.documentElement.classList.contains('moment')) return null;
  const now = {x:0, y:0, r:10, g:1.6, f:0}, v = {x:0, y:0, r:0, g:0}, goal = {}; let clip = 0, gone = false;
  const el = document.createElement('section'); el.className = 'moment-page ring-page ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label); el.tabIndex = -1;
  el.innerHTML = `<div class="mo-light"></div>${html}`;
  const mid = el.querySelector('.os-mid'), low = el.querySelector('.os-low');
  const place = ()=>{ if(gone) return; const W = innerWidth, H = innerHeight; Object.assign(goal, {x:W / 2, y:H * .33, r:Math.min(W * .3, H * .19, 190), g:1}); low.style.top = goal.y + goal.r + 34 + 'px'; };
  document.body.append(el);
  const start = pressedAt && Date.now() - pressedAt.t < 60000 ? pressedAt : {x:innerWidth / 2, y:innerHeight * .88}; now.x = start.x; now.y = start.y;
  place();
  const lay = ()=>{ mid.style.transform = `translate3d(${now.x}px,${now.y}px,0)`; el.style.clipPath = clip < 1 ? `circle(${now.r * 1.6 * Math.min(1, clip * 8) + clip * clip * Math.hypot(innerWidth, innerHeight)}px at ${now.x}px ${now.y}px)` : 'none'; };
  const light = ringGlow(el.querySelector('.mo-light'), {listen:el, still:false, day:lightLook, live:dt=>{
    if(dt){ clip = Math.min(1, clip + dt * (.5 + clip * 2.2)); for(const k in v){ const s = k === 'r' ? gone ? 14 : 30 : 26; v[k] += ((goal[k] - now[k]) * s - v[k] * 2 * Math.sqrt(s) * (k === 'r' && !gone ? .72 : 1)) * dt; now[k] += v[k] * dt; } }
    lay(); return now;
  }});
  if(!light?.live){ el.remove(); return null; }   // no light here: the page itself says it
  lay(); el.classList.add('on'); momentRest(true); addEventListener('resize', place);
  return {el, light, now, goal, leave(){
    if(gone) return; gone = true;
    removeEventListener('resize', place); momentRest(false);
    Object.assign(goal, {r:Math.hypot(innerWidth, innerHeight) * .7, g:.55});
    el.classList.add('off'); setTimeout(()=>{ light.stop(); setTimeout(()=>el.remove(), 720); }, 900);
  }};
}

/* Send was pressed: the ring counts the suppliers, then opens into the sending page. About two seconds; a tap or a
   key goes straight on. Returns false when it cannot play, and the page opens by itself. */
const ordersReadyMoment = {show(queue, open){
  const items = queue.reduce((n, e)=>n + e.items.length, 0), names = queue.map(e=>state.suppliers.find(s=>s.id === e.supplierId)?.name || t('noSupplier')), shown = names.length > 6 ? names.slice(0, 5) : names;
  const p = ringPage('orders-ready', t('sqReady'), `<div class="os-mid"><b class="os-count" dir="ltr"></b></div>
    <div class="os-low"><h2>${esc(t('sqReady'))}</h2><p role="status">${esc(t('sqReadySum')(items, names.length))}</p><ul>${shown.map(n=>`<li dir="auto">${esc(n)}</li>`).join('')}${names.length > shown.length ? `<li dir="ltr">+${names.length - shown.length}</li>` : ''}</ul></div>`);
  if(!p) return false;
  const count = p.el.querySelector('.os-count'), chips = [...p.el.querySelectorAll('li')], beat = Math.min(230, 1200 / names.length), timers = [], ease = 'cubic-bezier(.22,1,.36,1)';
  chips.forEach(c=>{ c.style.opacity = 0; });
  names.forEach((_, i)=>timers.push(setTimeout(()=>{
    count.textContent = i + 1;
    count.animate([{transform:'scale(.8)', opacity:.2, filter:'blur(6px)'}, {transform:'none', opacity:1, filter:'none'}], {duration:260, easing:ease});
    const c = chips[i]; if(c){ c.style.opacity = 1; c.animate([{opacity:0, transform:'translateY(8px)'}, {opacity:1, transform:'none'}], {duration:300, easing:ease}); }
    p.goal.r *= 1.02;
  }, 520 + i * beat)));
  let over = false;
  const next = ()=>{
    if(over) return; over = true;
    timers.forEach(clearTimeout); document.removeEventListener('keydown', key, true);
    try{ open(); endGlide(); }finally{ requestAnimationFrame(()=>{ p.leave(); queueForward(); }); }
  };
  const key = e=>{ if(e.key === 'Escape' || e.key === 'Enter' || e.key === ' '){ e.preventDefault(); next(); } e.stopImmediatePropagation(); };
  document.addEventListener('keydown', key, true); p.el.addEventListener('click', next); p.el.focus({preventScroll:true});
  timers.push(setTimeout(next, 520 + names.length * beat + 720));
  return true;
}};

/* Every order of the day is out: resolves when the page has closed (null when it cannot play). */
const orderSentMoment = (()=>{
  let stop = null;
  function show(record){
    if(stop) return null;
    const entries = record.entries || [], items = entries.reduce((n, e)=>n + e.items.length, 0);
    const names = entries.map(e=>state.suppliers.find(s=>s.id === e.supplierId)?.name || e.supplierName).filter(Boolean), shown = names.length > 6 ? names.slice(0, 5) : names;
    const p = ringPage('order-sent', t('allSentTitle'), `<div class="os-mid os-tick"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.6 4.6L19.2 7.2"/></svg></div>
      <div class="os-low"><h2>${esc(t('allSentTitle'))}</h2><p>${esc(t('orderSentSum')(items, entries.length))}</p><ul>${shown.map(n=>`<li dir="auto">${esc(n)}</li>`).join('')}${names.length > shown.length ? `<li dir="ltr">+${names.length - shown.length}</li>` : ''}</ul><button type="button">${esc(t('done'))}</button></div>`);
    if(!p) return null;
    return new Promise(done=>{
      let auto = setTimeout(()=>stop?.(), 4600);
      const pulse = setTimeout(()=>p.light.pulse(p.now.x, p.now.y), 850);
      // Its time runs only while someone can see it.
      const seen = ()=>{ clearTimeout(auto); if(!document.hidden) auto = setTimeout(()=>stop?.(), 3200); };
      const key = e=>{ if(e.key === 'Escape' || e.key === 'Enter' || e.key === ' '){ e.preventDefault(); stop?.(); } e.stopImmediatePropagation(); };
      stop = ()=>{
        stop = null; clearTimeout(pulse); clearTimeout(auto);
        document.removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', seen);
        done(); requestAnimationFrame(()=>p.leave());   // the page under it has changed by then
      };
      document.addEventListener('keydown', key, true); document.addEventListener('visibilitychange', seen);
      const b = p.el.querySelector('button'); b.onclick = ()=>stop?.(); b.focus({preventScroll:true});
    });
  }
  return {show, close(){ stop?.(); }};
})();

/* ---------- Hiding things in the top bar ---------- */
const TOP_BAR = {streakChip:'topStreak', fxChip:'topFx', ricoTopBtn:'topRico'};
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-2.7 3.500M6.500 6.600A16 16 0 0 0 2.500 12S6 19 12 19a9.300 9.300 0 0 0 5.200-1.600M9.900 9.900a3 3 0 0 0 4.200 4.200"/></svg>';
/* The bar closes the gap (or makes room) in one movement; the others keep their places in it. */
async function setTopBar(id, on){
  const bar = document.querySelector('.topbar-actions'), w = bar?.getBoundingClientRect().width;
  const saved = setSetting(id, on), after = bar?.getBoundingClientRect().width;
  const ease = {duration:380, easing:'cubic-bezier(.2,.85,.25,1)'};
  if(bar && canMove() && w !== after){
    bar.animate([{width:w + 'px', overflow:'clip'}, {width:after + 'px', overflow:'clip'}], ease);
    if(on) document.getElementById(Object.keys(TOP_BAR).find(k=>TOP_BAR[k] === id))?.animate([{opacity:0, scale:.6}, {opacity:1, scale:1}], ease);
  }
  const box = document.querySelector(`[data-feature="${id}"]`); if(box) box.checked = on;
  return saved;
}
function openTopBarMenu(b){
  if(typeof closeContextMenu === 'function') closeContextMenu();
  const id = TOP_BAR[b.id], r = b.getBoundingClientRect(), w = 264, x = r.left + r.width / 2, left = Math.max(12, Math.min(innerWidth - w - 12, x - w / 2));
  haptic('medium');
  const layer = document.createElement('div'); layer.id = 'ctxLayer'; layer.className = 'ctx-layer tb-menu';
  layer.innerHTML = `<div class="ctx-scrim"></div><div class="ctx-menu" role="menu" style="top:${r.bottom + 12}px;left:${left}px;right:auto;width:${w}px;transform-origin:${x - left}px 0"><button type="button" role="menuitem"><span>${esc(t('tbHide'))}</span>${EYE_OFF}</button><small>${esc(t('tbHideHint'))}</small></div>`;
  document.body.append(layer);
  const shut = ()=>{ closeContextMenu(); if(b.offsetWidth) b.focus({preventScroll:true}); };
  layer.querySelector('.ctx-scrim').onclick = shut; layer.addEventListener('keydown', e=>{ if(e.key === 'Escape'){ e.stopPropagation(); shut(); } });
  const go = layer.querySelector('button'); go.focus({preventScroll:true});
  go.onclick = async ()=>{ closeContextMenu(); if(await setTopBar(id, false)) toast(t('tbHidden')(t('feat_' + id)), 'ok', {undo:()=>setTopBar(id, true)}); };
}
/* Hold (a phone) or right-click (a computer). A hold that opened the menu does not also press the button. */
(()=>{
  let timer = 0, held = 0, x = 0, y = 0;
  const pick = e=>e.target.closest?.('#streakChip,#fxChip,#ricoTopBtn');
  const off = ()=>clearTimeout(timer);
  document.addEventListener('pointerdown', e=>{ off(); const b = pick(e); if(!b || e.button) return; x = e.clientX; y = e.clientY; timer = setTimeout(()=>{ held = Date.now(); openTopBarMenu(b); }, 480); }, {passive:true});
  document.addEventListener('pointermove', e=>{ if(Math.hypot(e.clientX - x, e.clientY - y) > 9) off(); }, {passive:true});
  for(const n of ['pointerup', 'pointercancel']) document.addEventListener(n, ()=>{ off(); if(held) held = Date.now(); }, {passive:true});
  document.addEventListener('contextmenu', e=>{ const b = pick(e); if(!b) return; e.preventDefault(); off(); if(!document.getElementById('ctxLayer')){ if(e.pointerType === 'touch') held = Date.now(); openTopBarMenu(b); } });
  document.addEventListener('click', e=>{ if(held){ const now = Date.now() - held < 500; held = 0; if(now){ e.preventDefault(); e.stopPropagation(); } } }, true);
})();

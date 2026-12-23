/* The moving light behind some pages (Rozh, 2026-12-23), and Rico growing from the small chat to a whole page.
   There is one light for the whole app. Rico has it in green, What's New in iris, and an empty page only a breath
   of green. Going from one to the other changes its colour, so pages never cut from one picture to another; a page
   without it lets it fade away. It is behind everything: boxes, lists and fields keep their own solid look.
   Pages people work on all day (Order, Transfers, Receipts with something in them) have none.
   Depends on: ricoSilk (glow.js), motionOn (features.js), state. */
const pageSky = (()=>{
  let el = null, silk = null, kind = '', off = 0;
  const html = document.documentElement;
  const plain = ()=>!/\btheme-|see-through/.test(html.className);   // an empty page: only on the app's own page colours
  function wanted(){
    if(!state.account || !motionOn()) return '';
    if(state.view === 'assistant') return 'rico';
    if(state.view === 'news') return 'news';
    const empty = plain() && document.querySelector('#mainContent .empty');
    return empty && !empty.closest('[hidden]') && ![...document.querySelectorAll('#mainContent :is(.search-input,[type="search"])')].some(i=>i.value) ? 'empty' : '';
  }
  const ink = k=>k === 'empty' ? (html.classList.contains('dark') ? 'dark' : 'light') : k;
  function mood(){
    if(!silk) return;
    const talk = rico.messages.length > 0 || rico.viewing;
    silk.mood(kind === 'rico' ? (talk ? .55 : .9) : kind === 'news' ? .8 : .7, kind === 'rico' && rico.streaming ? 2.4 : 1);
  }
  function make(k){
    el = document.createElement('div'); el.className = 'page-sky'; el.setAttribute('aria-hidden', 'true');
    document.body.prepend(el);
    silk = window.ricoSilk(el, {listen:html, ink:ink(k)});
    if(!silk.live){ el.remove(); el = silk = null; return false; }
    return true;
  }
  function drop(){ clearTimeout(off); off = 0; silk?.stop(); const old = el; el = silk = null; setTimeout(()=>old?.remove(), 720); }
  /* The class goes on the page, so a leaving copy of it keeps its light words while it slides away. */
  function dress(k){
    const dark = k === 'rico' || k === 'news';
    document.querySelector('#app > .content')?.classList.toggle('sky-on', dark);
    if(k) html.dataset.sky = k; else delete html.dataset.sky;
    syncAppearance();
  }
  function sync(){ paint(); if(typeof sideGlass === 'object') sideGlass.sync(); if(typeof liquidBar === 'object') liquidBar.tone(); }
  function paint(){
    const mini = document.querySelector('.rico-mini.sky-on');
    const k = wanted();
    if(mini && k !== 'rico'){ if(!motionOn()){ mini.classList.remove('sky-on'); drop(); } dress(''); kind = ''; return; }   // the small chat has the light for now
    if(!k){
      dress(''); kind = '';
      if(el && !off){ el.classList.remove('on'); off = setTimeout(drop, 560); }
      return;
    }
    if(off){ clearTimeout(off); off = 0; }
    const fresh = !el;
    if(fresh && !make(k)){ dress(''); return; }
    if(k !== kind || k === 'empty') silk.ink(ink(k));
    kind = k; dress(k); mood();
    if(el.parentElement === document.body){ if(fresh) el.getBoundingClientRect(); el.classList.add('on'); }
  }
  return {
    sync, mood,
    /* For the glass sidebar: which light this page has, and how it stands right now. */
    get kind(){ return el && !el.classList.contains('lent') ? kind : ''; }, look(){ return el && !el.classList.contains('lent') && silk ? silk.look() : null; },
    /* How loud someone is speaking to Rico right now, 0 to 1. */
    voice(x){ if(kind === 'rico') silk?.voice(x); },
    /* The small chat borrows the same light: a window on it, in the same place on the screen. */
    lend(host){
      if(!motionOn()) return false;
      if(off){ clearTimeout(off); off = 0; }
      if(!el && !make('rico')) return false;
      silk.ink('rico', !el.classList.contains('on')); kind = 'rico'; el.classList.add('on', 'lent'); host.prepend(el); mood();
      return true;
    },
    /* and gives it back to the page, or it goes with the small chat */
    back(){ if(!el) return; el.classList.remove('lent'); document.body.prepend(el); },
    gone(host){ if(el && host.contains(el)) drop(); },
    get on(){ return !!el; },
  };
})();

/* Rico from the small chat to the whole page and back (Rozh, 2026-12-23, her recording): the chat's window grows
   over the page, its star, greeting and message box glide to where they stand on the big page, and the app's own
   sidebar stays. Pressing the button half way lets the first movement finish at once and starts the other. */
const ricoFly = (()=>{
  const parts = [['.rm-star', '.q-mark'], ['.rm-hi', '.q-hi'], ['.rm-sub', '.q-sub'], ['.rm-form', '#ricoComposer']];
  const rect = el=>{ const r = el?.getBoundingClientRect(); return r && r.width ? {l:r.left, t:r.top, w:r.width, h:r.height} : null; };
  let end = null;
  const stage = ()=>{
    const nav = document.querySelector('.bottomnav'), n = !isPhoneLayout() && nav ? nav.getBoundingClientRect() : null;
    if(!n || !n.width || getComputedStyle(nav).display === 'none') return {l:0, r:innerWidth, t:0, b:innerHeight};
    return isRtl() ? {l:0, r:n.left, t:0, b:innerHeight} : {l:n.right, r:innerWidth, t:0, b:innerHeight};
  };
  /* up: from the small chat to the page. box is laid out at its small place the whole time; only its window
     (clip-path) and the parts inside it move, so nothing on the page is laid out again while it runs. */
  function run(box, small, up, done, seen){
    end?.();
    const big = stage(), page = parts.map(([, q])=>document.querySelector('.rico-page ' + q) || (q[0] === '#' ? document.querySelector(q) : null));
    const mine = parts.map(([q])=>box.querySelector(q)), from = mine.map(rect), to = seen || page.map(rect);
    page.forEach((e, i)=>{ if(e && up && mine[i]) e.style.visibility = 'hidden'; });
    const form = mine[3], rest = [...box.querySelectorAll('.rm-asks,.rm-thread:not(.home),.rm-head')], rtl = isRtl(), gap = parseFloat(getComputedStyle(form).marginBottom) || 0, content = up ? document.querySelector('#app > .content') : null;
    document.documentElement.classList.add('rico-flying'); box.classList.add('flying'); box.classList.toggle('up', up);
    content?.classList.add('fly-in');
    let k = up ? 0 : 1, v = 0, raf = 0, last = performance.now(), over = false;
    const goal = up ? 1 : 0;
    const lay = ()=>{
      const mix = (a, b)=>a + (b - a) * k, L = mix(small.l, big.l), T = mix(small.t, big.t), R = mix(small.l + small.w, big.r), B = mix(small.t + small.h, big.b), rad = 26 * (1 - Math.pow(Math.max(0, Math.min(1, k)), 10));
      box.style.clipPath = `inset(${T - small.t}px ${small.l + small.w - R}px ${small.t + small.h - B}px ${L - small.l}px round ${rad}px)`;
      mine.forEach((e, i)=>{
        const a = from[i], b = to[i];
        if(!e || !a) return;
        if(!b){ e.style.opacity = Math.max(0, 1 - k * 2.5); return; }
        if(e === form){ const h = mix(a.h, b.h); e.style.transform = `translate(${(rtl ? b.l + b.w - a.l - a.w : b.l - a.l) * k}px,${(b.t - a.t) * k}px)`; e.style.width = mix(a.w, b.w) + 'px'; e.style.height = h + 'px'; e.style.marginBottom = gap + a.h - h + 'px'; return; }
        // By its middle, sized by its height: the words are the same, so they land on each other.
        const s = 1 + (b.h / a.h - 1) * k;
        e.style.transform = `translate(${(b.l + b.w / 2 - a.l - a.w / 2) * k}px,${(b.t + b.h / 2 - a.t - a.h / 2) * k}px) scale(${s})`;
      });
      const mx = ((L + R) / 2 - small.l - small.w / 2);
      rest.forEach(e=>{ e.style.opacity = Math.max(0, 1 - k * 2.6); if(!e.matches('.rm-head')) e.style.transform = `translate(${mx}px,${(T - small.t) * .6}px)`; });
      const head = box.querySelector('.rm-head'); if(head) head.style.transform = `translate(${R - small.l - small.w}px,${T - small.t}px)`;
      if(content){ content.style.clipPath = ''; content.style.opacity = Math.max(0, Math.min(1, (k - .45) / .5)); }
    };
    const finish = ()=>{
      if(over) return; over = true; end = null; cancelAnimationFrame(raf); k = goal; lay();
      document.documentElement.classList.remove('rico-flying');
      page.forEach(e=>{ if(e) e.style.visibility = ''; });
      if(content){ content.classList.remove('fly-in'); content.style.opacity = content.style.clipPath = ''; }
      done();
      if(!up){ box.classList.remove('flying'); box.style.clipPath = ''; [...mine, ...rest].forEach(e=>{ if(e) for(const p of ['transform', 'opacity', 'width', 'height', 'marginBottom']) e.style[p] = ''; }); }
    };
    end = finish; lay();
    const tick = now=>{
      const dt = Math.min(.034, (now - last) / 1000); last = now;
      // A soft spring without a bounce: quick to answer the press, calm at the end.
      for(let i = 0; i < 4; i++){ v += ((goal - k) * 150 - v * 24.5) * dt / 4; k += v * dt / 4; }
      if(Math.abs(goal - k) < .0015 && Math.abs(v) < .02) return finish();
      // The page can still settle by a few pixels under it (the tab bar comes back after the keyboard), so the places are followed.
      if(up) page.map(rect).forEach((n, i)=>{ if(n && to[i]) for(const c in n) to[i][c] += (n[c] - to[i][c]) * .25; });
      lay(); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(now=>{ last = now; raf = requestAnimationFrame(tick); });
  }
  return {run, rect, parts, finish(){ end?.(); }};
})();

/* The moving light behind the pages (Rozh, 2026-12-24: the whole app, each page its own movement, all in green), and
   Rico growing from the small chat to a whole page.
   There is one light for the whole app. Going to another page changes its movement and colours on the way, so
   pages never cut from one picture to another. It greets a page, then sinks back and stays quiet while people work,
   and never stands in front of anything. Rico and What's New have it at full strength with white words on it.
   Settings and Admin have none (her choice): there it fades away.
   Depends on: pageLight (glow.js), motionOn (features.js), state. */
const pageSky = (()=>{
  const LOOK = {assistant:1, news:1, order:1, queue:1, manage:1, recipes:2, stock:3, levels:3, waste:3, meals:3, minibar:3, history:4, recipeItems:4, receipts:5, transfers:5, record:5};
  const html = document.documentElement;
  let page = null, mini = null, kind = '', off = 0, view = '', settle = 0;
  const wanted = ()=>!state.account || !motionOn() || !LOOK[state.view] ? '' : state.view === 'assistant' ? 'rico' : state.view === 'news' ? 'news' : 'page';
  const ink = k=>k !== 'page' ? 'rico' : html.classList.contains('dark') ? 'dark' : 'light';
  // From the Home Screen the strip behind the time keeps the page's own colour, so the light melts into it.
  const top = ()=>html.classList.contains('app-shell') && (kind === 'page' || html.classList.contains('dark')) ? 110 : 0;
  function make(k, look){
    const el = document.createElement('div'); el.className = 'page-sky'; el.setAttribute('aria-hidden', 'true');
    document.body.prepend(el);
    const light = window.pageLight(el, {listen:html, ink:ink(k), first:look, top, from:window.splashClock?.() || 4});
    if(!light.live){ el.remove(); return null; }
    return {el, light};
  }
  const end = (one, wait = 720)=>{ if(!one) return; one.light.stop(); setTimeout(()=>one.el.remove(), wait); };
  function mood(){
    const talk = rico.messages.length > 0 || rico.viewing, his = talk ? .55 : .9, fast = rico.streaming ? 2.4 : 1;
    mini?.light.mood(his, fast);
    if(kind === 'rico') page?.light.mood(his, fast); else if(kind === 'news') page?.light.mood(.8);
  }
  /* The class goes on the page, so a leaving copy of it keeps its light words while it slides away. */
  function dress(k){
    const c = document.querySelector('#app > .content');
    c?.classList.toggle('sky-on', k === 'rico' || k === 'news'); c?.classList.toggle('sky-page', k === 'page');
    if(k) html.dataset.sky = k; else delete html.dataset.sky;
    syncAppearance();
  }
  function sync(){ paint(); sideGlass.sync(); if(typeof liquidBar === 'object') liquidBar.tone(); }
  function paint(){
    const k = wanted();
    if(!k){
      dress(''); kind = view = '';
      if(page && !off){ page.el.classList.remove('on'); off = setTimeout(()=>{ off = 0; end(page); page = null; }, 560); }
      return;
    }
    clearTimeout(off); off = 0;
    const fresh = !page;
    if(fresh && !(page = make(k, LOOK[state.view]))){ dress(''); return; }
    const {el, light} = page;
    if(!fresh) light.go(LOOK[state.view]);
    kind = k; light.ink(ink(k)); dress(k); mood();
    if(k === 'page' && view !== state.view){ clearTimeout(settle); light.mood(.8); settle = setTimeout(()=>{ if(kind === 'page') page?.light.mood(.5, .8); }, 2600); }
    view = state.view;
    if(fresh) el.getBoundingClientRect();
    el.classList.add('on');
  }
  return {
    sync, mood,
    /* For the glass sidebar: which light this page has, and how it stands right now. */
    get kind(){ return kind; }, look(){ return page?.light.look() || null; },
    /* How loud someone is speaking to Rico right now, 0 to 1. */
    voice(x){ (mini || (kind === 'rico' ? page : null))?.light.voice(x); },
    /* The small chat is a window on Rico's own light, in the same place on the screen. Coming from his page it takes
       that very light along; on a phone the page's light rests meanwhile. */
    lend(host){
      if(!motionOn()) return false;
      if(page && kind === 'rico' && state.view !== 'assistant'){ clearTimeout(off); off = 0; mini = page; page = null; kind = ''; }
      else mini = make('rico', 1);
      if(!mini) return false;
      mini.el.classList.add('on', 'lent'); host.prepend(mini.el); mood();
      if(isPhoneLayout()) page?.light.hold(true);
      return true;
    },
    /* His page keeps the light the small chat brought, */
    back(){ if(!mini) return; end(page, 0); page = mini; mini = null; page.el.classList.remove('lent'); document.body.prepend(page.el); },
    /* or it goes with the small chat. */
    gone(host){ page?.light.hold(false); if(mini && host.contains(mini.el)){ end(mini); mini = null; } },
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

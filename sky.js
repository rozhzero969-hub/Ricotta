/* The moving light behind the pages (Rozh, 2026-12-24: the whole app, each page its own movement, all in green), and
   Rico growing from the small chat to a whole page.
   There is one light for the whole app. Going to another page changes its movement and colours on the way, so
   pages never cut from one picture to another. It greets a page, then sinks back and stays quiet while people work,
   and never stands in front of anything. Rico and What's New have it at full strength with white words on it.
   Settings and Admin have none (her choice): there it fades away.
   Depends on: pageLight (glow.js), motionOn (features.js), state. */
const pageSky = (()=>{
  const LOOK = {assistant:1, news:1, order:1, queue:1, manage:1, itemsAdmin:1, suppliers:1, units:1, recipes:2, stock:3, levels:3, waste:3, meals:3, minibar:3, history:4, recipeItems:4, receipts:5, transfers:5, record:5};
  const html = document.documentElement;
  let page = null, mini = null, kind = '', off = 0, view = '', settle = 0, tries = 0, born = 0;
  const wanted = ()=>!state.account || !motionOn() || !LOOK[state.view] ? '' : state.view === 'assistant' ? 'rico' : state.view === 'news' ? 'news' : 'page';
  const dark = ()=>html.classList.contains('dark');
  const ink = k=>!dark() ? 'light' : k !== 'page' ? 'rico' : 'dark';
  // From the Home Screen the strip behind the time keeps the page's own colour, so the light melts into it.
  const top = ()=>html.classList.contains('app-shell') ? 110 : 0;
  function make(k, look){
    const el = document.createElement('div'); el.className = 'page-sky'; el.setAttribute('aria-hidden', 'true');
    document.body.prepend(el);
    const light = window.pageLight(el, {listen:html, ink:ink(k), first:look, top, from:window.splashClock?.() || 4, lost:()=>again(one)}), one = {el, light};
    if(!light.live){ el.remove(); return null; }
    born = performance.now();
    return one;
  }
  /* The browser can take a drawing back (the Mac slept, or many were open): the light is made again by itself. */
  function again(one){
    if(performance.now() - born > 60000) tries = 0;
    setTimeout(()=>{
      if(one === page){ end(page, 0); page = null; sync(); }
      else if(one === mini){ const at = one.el.parentNode; end(one, 0); mini = make('rico', 1); if(mini && at){ mini.el.classList.add('on', 'lent'); at.prepend(mini.el); mood(); } }
    }, Math.min(30000, 60 * 3 ** tries++));
  }
  const end = (one, wait = 720)=>{ if(!one) return; one.light.stop(); setTimeout(()=>one.el.remove(), wait); };
  function mood(){
    const talk = rico.messages.length > 0 || rico.viewing, his = talk ? .55 : .9, fast = rico.streaming ? 2.4 : 1;
    mini?.light.mood(his, fast);
    // The small chat follows the look too: white words on the dark light, the page's own words on the light one.
    if(mini){ mini.light.ink(ink('rico')); mini.el.parentElement?.classList.toggle('sky-on', dark()); mini.el.parentElement?.classList.toggle('sky-day', !dark()); }
    if(kind === 'rico') page?.light.mood(his, fast); else if(kind === 'news') page?.light.mood(.8);
  }
  /* While a list scrolls the light stands still, so every picture the chip draws is the list. */
  let scrolled = 0;
  document.addEventListener('scroll', ()=>{ scrolled = performance.now(); }, {passive:true, capture:true});
  window.lightWaits = ()=>performance.now() - scrolled < 140;
  /* The class goes on the page, so a leaving copy of it keeps its light words while it slides away. */
  function dress(k){
    const c = document.querySelector('#app > .content');
    // White words belong to the dark light. In light mode Rico and What's New are light pages like the others.
    const full = dark() && (k === 'rico' || k === 'news');
    c?.classList.toggle('sky-on', full); c?.classList.toggle('sky-page', !!k && !full);
    if(k) html.dataset.sky = full ? k : 'page'; else delete html.dataset.sky;
    syncAppearance();
  }
  function sync(){ paint(); if(mini) mood(); sideGlass.sync(); if(typeof liquidBar === 'object') liquidBar.tone(); }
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
    kind = k; light.ink(ink(k), html.classList.contains('look-now')); dress(k); mood();
    if(k === 'page' && view !== state.view){ clearTimeout(settle); light.mood(.8); settle = setTimeout(()=>{ if(kind === 'page') page?.light.mood(.5, .8); }, 2600); }
    view = state.view;
    if(fresh) el.getBoundingClientRect();
    el.classList.add('on');
  }
  return {
    sync, mood, shape:v=>LOOK[v] || 1,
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

/* From one page to another in the new page's own shape (Rozh, 2026-12-24, her pick "Own shape"): Order sweeps in like
   silk, Recipes rises like northern lights, Stock opens from the middle, History comes up from the floor, Receipts
   washes in like a tide. The old page's boxes leave first, then the new ones arrive, each a moment after the last.
   Only what is on the screen moves, by transform and opacity alone, so the graphics chip does all of it. Pressing another
   tab half way carries on from where every box is. A swipe on a phone still follows the finger (goView in app.js).
   Depends on: LOOK by pageSky, motionOn, isPhoneLayout, isRtl. */
const pageShape = (()=>{
  const OUT = 200, IN = 470, WAIT = 150, SPREAD = 1.6;   // between the preview's two speeds: about 0.85 s in all
  const EASE = 'cubic-bezier(.22,.72,.2,1)', LEAVE = 'cubic-bezier(.4,0,.7,.5)';
  const path = (u, v, look)=>{
    const a = u - .5, b = v - .45;
    return look === 2 ? [(.5 + .5 * Math.sin(u * 7 + 1)) * 110 + v * 70, 0, -34, 1] : look === 3 ? [Math.hypot(a, b) * 260, a * 34, b * 34, .94]
      : look === 4 ? [(1 - v) * 200, 0, -46, 1] : look === 5 ? [v * 200, Math.sin(v * 8 + u * 2) * 30, 16, 1] : [(u * .55 + (1 - v) * .45) * 200, 34, -14, 1];
  };
  /* The boxes to move: the page's own parts, and inside a tall list its rows (the list's own background only fades). */
  function boxes(page){
    const H = innerHeight, W = innerWidth, most = isPhoneLayout() ? 14 : 26, out = [];
    const walk = (el, deep)=>{
      for(const e of el.children){
        if(out.length >= most) return;
        const r = e.getBoundingClientRect();
        if(!r.width || !r.height || r.bottom < -40 || r.top > H + 40) continue;
        if(deep < 4 && r.height > H * .34 && e.childElementCount > 1 && !e.matches('form,svg,canvas,table,textarea')){
          const c = getComputedStyle(e);
          if(c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none' || c.boxShadow !== 'none') out.push([e, .5, Math.max(0, r.top) / H, false]);
          walk(e, deep + 1);
        }else out.push([e, (r.left + r.width / 2) / W, (Math.max(0, r.top) + Math.min(H, r.bottom)) / 2 / H, true]);
      }
    };
    walk(page, 0);
    return out;
  }
  const at = (x, y, z)=>`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${z})`, REST = at(0, 0, 1);
  /* Where every box is right now, for someone who presses the next tab before this one has landed. */
  const now = anims=>new Map(anims.filter(a=>a.effect?.target).map(a=>{ const c = getComputedStyle(a.effect.target); return [a.effect.target, [c.opacity, c.transform === 'none' ? REST : c.transform]]; }));
  function play(e, frames, o){ return e.animate(frames, {fill:'both', ...o}); }
  function leave(page, look, mid){
    const s = isRtl() ? -1 : 1;
    return boxes(page).map(([e, u, v, whole])=>{
      const [d, x, y, z] = path(s < 0 ? 1 - u : u, v, look), [o, tr] = mid?.get(e) || [1, REST];
      return play(e, whole ? [{opacity:o, transform:tr}, {opacity:0, transform:at(x * .8 * s, y * .8, z)}] : [{opacity:o}, {opacity:0}], {duration:OUT, delay:d * .45, easing:LEAVE});
    });
  }
  function arrive(page, look, passed = 0){
    const s = isRtl() ? -1 : 1;
    return boxes(page).map(([e, u, v, whole])=>{
      const [d, x, y, z] = path(s < 0 ? 1 - u : u, v, look);
      const a = play(e, whole ? [{opacity:0, transform:at(-x * s, -y, z)}, {opacity:1, transform:REST}] : [{opacity:0}, {opacity:1}], {duration:IN, delay:WAIT + d * .7 * SPREAD, easing:EASE});
      if(passed) a.currentTime = passed;
      return a;
    });
  }
  /* One change of page: g.anims for endGlide, and a page drawn again on the way (its list came in) carries on. */
  function go(content, ghost, look, mid){
    const born = performance.now(), g = {anims:[...(ghost ? leave(ghost, look, mid) : []), ...arrive(content, look)]};
    g.end = Math.max(...g.anims.map(a=>a.effect.getComputedTiming().endTime), 0);
    g.again = ()=>{ const t = performance.now() - born; if(t < g.end) g.anims.push(...arrive(content, look, t)); };
    return g;
  }
  return {go, now, on:view=>motionOn() && canMove() ? pageSky.shape(view) : 0};
})();

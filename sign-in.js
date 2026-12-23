/* global haloGlow, ringGlow */
/* The sign-in's living part (Rozh picked it on 2026-12-23): on a dark green page a ring of light opens and
   "ricotta." comes in with it, letter by letter from the middle. Then the ring moves to its place and the sign-in
   arrives beside it (a computer) or under it (a phone). Every digit makes the ring a little brighter. With the
   right PIN the ring grows over the whole screen, and what was inside it is Welcome back: northern lights in
   green, the logo gliding to the corner and the name large. The PIN boxes and the keys are app.js's, unchanged.

   One layer (#signSky) under the page holds the light and the logo, so redrawing the sign-in (another language)
   never restarts them. Depends on: ringGlow (glow.js), state, reducedMotion, accountLabel. */
const signSky = (()=>{
  const HELLO = [['Good morning','Good afternoon','Good evening'], ['بەیانیت باش','ڕۆژت باش','ئێوارەت باش'], ['صباح الخير','مساء الخير','مساء الخير']];
  const LANG_CODE = ['en', 'ckb', 'ar'], KEYS = ['x', 'y', 'r', 'g', 'f', 'wx', 'wy', 'ws'];
  let el = null, light = null, word, hello, wordW = 300, phase = '', timers = [], turn = 0, at = 0;
  const now = {}, goal = {}, speed = {};
  const calm = ()=>!motionOn();
  const wide = ()=>innerWidth >= 960, rtl = ()=>document.documentElement.dir === 'rtl';
  const later = (f, ms)=>{ timers.push(setTimeout(f, ms)); };
  const stopTimers = ()=>{ timers.forEach(clearTimeout); timers = []; clearInterval(turn); };

  /* Where the ring (x, y, r), its light (g), its inside (f: petals to northern lights) and the logo stand. */
  function places(){
    const W = innerWidth, H = innerHeight, wrap = document.querySelector('.login-wrap'), panel = wrap?.querySelector('.login-panel');
    // The language, Directions and Privacy: the sheet's last row on a phone, the page's bottom edge on a computer.
    const foot = wrap?.querySelector('.login-foot'), home = wide() ? wrap : panel;
    if(foot && foot.parentElement !== home) home.append(foot);
    let x, y, r;
    if(wide()){
      const card = 480, ring = Math.min(W * .36, H * .64, 600), gap = Math.min(96, W * .06), left = (W - ring - gap - card) / 2;
      r = ring / 2; x = left + r; y = H / 2 - 16;
      const cardX = left + ring + gap;
      wrap?.style.setProperty('--card-x', (rtl() ? W - cardX - card : cardX) + 'px');
      if(rtl()) x = W - x;
    }else{
      const h = panel?.offsetTop || Math.min(352, H * .4);   // the room above the sheet
      r = Math.min(W * .33, h * .37, 170); x = W / 2; y = h / 2 + 4;
    }
    const big = Math.min(W * .36, H * .29), size = r=>r * 1.24 / wordW, corner = (wide() ? 100 : 86) / wordW, pad = wide() ? 48 : 28;
    const digits = state.pinBuffer.length;
    return {
      seed: {x:W / 2, y:H / 2, r:0, g:0, f:0, wx:W / 2, wy:H / 2, ws:size(big) * .94},
      open: {x:W / 2, y:H / 2, r:big, g:1.15, f:0, wx:W / 2, wy:H / 2, ws:size(big)},
      home: {x, y, r, g:.8 + digits * .13, f:0, wx:x, wy:y - (r > 90 ? r * .1 : 0), ws:size(r)},
      welcome: {x, y, r:Math.hypot(W, H) * 1.5, g:.9, f:1, wx:rtl() ? W - pad - wordW * corner / 2 : pad + wordW * corner / 2, wy:wide() ? 64 : 52, ws:corner},
    };
  }
  let aim = 'seed';
  function move(to, atOnce){
    aim = to; Object.assign(goal, places()[to]);
    if(atOnce || calm() || !light?.live){ for(const k of KEYS){ now[k] = goal[k]; speed[k] = 0; } place(); light?.paint(); }
  }
  function place(){
    word.style.transform = `translate3d(${now.wx - wordW / 2}px,${now.wy - 40}px,0) scale(${now.ws})`;
    hello.style.transform = `translate3d(${now.wx}px,${now.wy + Math.max(28, now.ws * 40 + Math.min(30, goal.r * .16))}px,0)`;
    if(!light?.live) el.querySelector('.ss-ring').style.cssText = `transform:translate(${now.x}px,${now.y}px) translate(-50%,-50%);width:${now.r * 2}px;height:${now.r * 2}px`;
  }
  const STIFF = {seed:30, open:22, home:34, welcome:7};
  function step(dt){
    if(dt) for(let i = 0; i < 2; i++) for(const k of KEYS){
      const s = aim === 'welcome' && k[0] === 'w' ? 30 : aim === 'welcome' && k === 'f' ? 10 : STIFF[aim];
      speed[k] += ((goal[k] - now[k]) * s - speed[k] * 2 * Math.sqrt(s)) * dt / 2; now[k] += speed[k] * dt / 2;
    }
    place(); return now;
  }
  /* Under the logo: good morning in the team's three languages, one at a time, yours first. */
  function greet(on){
    clearInterval(turn);
    const lines = [...hello.children]; lines.forEach(p=>{ p.className = ''; });
    if(!on || goal.r < 70) return;
    const hour = (new Date().getUTCHours() + 3) % 24, part = hour < 12 ? 0 : hour < 17 ? 1 : 2;
    lines.forEach((p, i)=>{ p.textContent = HELLO[i][part]; });
    at = Math.max(0, ['en', 'ku', 'ar'].indexOf(state.lang)); lines[at].className = 'on';
    if(!calm()) turn = setInterval(()=>{
      if(document.hidden) return;
      const old = lines[at]; old.className = 'off'; setTimeout(()=>{ if(old.className === 'off') old.className = ''; }, 900);
      at = (at + 1) % 3; lines[at].className = 'on';
    }, 3600);
  }
  function build(){
    el = document.createElement('div'); el.id = 'signSky'; el.className = 'sign-sky'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="ss-light"></div><i class="ss-ring"></i><div class="ss-word" dir="ltr">${[...'ricotta'].map(c=>`<span>${c}</span>`).join('')}<i></i></div>
      <div class="ss-hello">${LANG_CODE.map((l, i)=>`<p lang="${l}" dir="${i ? 'rtl' : 'ltr'}"></p>`).join('')}</div>`;
    document.body.appendChild(el);
    word = el.querySelector('.ss-word'); hello = el.querySelector('.ss-hello'); wordW = word.offsetWidth || 300;
    for(const k of KEYS){ now[k] = goal[k] = speed[k] = 0; }
    // The logo's font can arrive a moment after the first draw: its width is taken again then.
    new ResizeObserver(()=>{ if(word?.offsetWidth && word.offsetWidth !== wordW){ wordW = word.offsetWidth; Object.assign(goal, places()[aim]); if(calm() || !light?.live) move(aim, true); } }).observe(word);
    light = ringGlow(el.querySelector('.ss-light'), {listen:document.documentElement, still:calm(), live:step});
    el.classList.toggle('no-light', !light.live);
  }
  const wrapClass = away=>document.querySelector('.login-wrap')?.classList.toggle('sign-away', away);
  function settle(){
    if(phase !== 'open') return;
    stopTimers(); phase = 'pin'; if(word.classList.contains('wait')) word.className = 'ss-word';
    move('home'); wrapClass(false); later(()=>greet(true), 650);
  }
  function open(){
    phase = 'open'; move('seed', true);
    if(calm() || !light.live){ settle(); return; }
    wrapClass(true); word.className = 'ss-word wait';
    // The loading screen lifts first, so the opening is seen from its start.
    const begin = ()=>{
      if(phase !== 'open') return;
      if(document.documentElement.classList.contains('booting')){ later(begin, 60); return; }
      move('open');
      later(()=>{ word.querySelectorAll('span').forEach((s, i)=>{ s.style.animationDelay = [.34, .2, .08, 0, .1, .22, .36][i] + 's'; }); word.className = 'ss-word in'; }, 200);
      later(()=>light.pulse(now.x, now.y), 1200);
      later(settle, 1650);
    };
    later(begin, 40);
  }
  function remove(){ stopTimers(); light?.stop(); el?.remove(); el = light = null; phase = ''; document.querySelector('.login-gone')?.remove(); }
  addEventListener('resize', ()=>{ if(el) move(aim, true); });
  return {
    /* The sign-in was drawn (the first time, or again in another language). */
    shown(){
      if(el && (phase === 'open' || phase === 'pin')){ el.classList.remove('leaving'); if(phase === 'pin'){ move('home'); greet(true); }else{ wrapClass(true); places(); } return; }
      remove(); build(); open();
    },
    /* n digits are in. Typing never waits for the opening. */
    digit(n, added){ if(!el) return; settle(); goal.g = .8 + n * .13; if(added) light.pulse(now.x, now.y); light.paint(); },
    wrong(){ if(!el) return; goal.g = .12; later(()=>{ if(phase === 'pin') goal.g = .8; }, 900); light.paint(); },
    /* The right PIN. The sign-in leaves on this layer, so the page under it can already become the app. */
    welcome(){
      if(!el) build();
      stopTimers(); phase = 'welcome'; word.className = 'ss-word'; greet(false);
      el.classList.add('over');
      const wrap = document.querySelector('.login-wrap');
      if(wrap && !calm()){ wrap.inert = true; wrap.removeAttribute('id'); wrap.classList.add('login-gone'); el.after(wrap); setTimeout(()=>wrap.remove(), 900); }
      light.pulse(now.x, now.y); move('welcome');
    },
    leave(){ if(!el) return; phase = 'leaving'; el.classList.add('leaving'); setTimeout(()=>{ if(phase === 'leaving') remove(); }, calm() ? 0 : 640); },
    remove, get phase(){ return phase; },
  };
})();

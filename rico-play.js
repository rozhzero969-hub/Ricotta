/* Rico looks at you (Rozh, 2026-12-22: "when my cursor is close to him his eye movement tracks my cursor and u
   can click him for fun interactions same thing for Ricos icon in his own tab").
   His face on Receipts and Transfers: the eyes follow the pointer when it is near, and when he is off he
   half-opens them to look. The spark on his own page leans toward the pointer and opens two small eyes.
   A tap plays the next of a few short moves; tapping many times in a row makes him dizzy. Touch works too: he
   looks at the finger, then rests a moment later. Nothing runs while nobody is near. */
(function(){
  const NEAR = 280, FACES = '.rr-ricobar .rr-rico-tile, .q-mark:has(.gspark)';
  const calm = ()=>(typeof reducedMotion === 'function' && reducedMotion()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const states = new WeakMap();
  let at = null, raf = 0, last = 0, restTimer = 0, turn = 0, taps = [];

  const eyesOf = el=>{
    const tile = el.querySelector('.rr-eyes');
    if(tile) return tile;
    let g = el.querySelector('.gs-eyes-at');
    if(!g){
      const svg = el.querySelector('.gspark'); if(!svg) return null;
      const NS = 'http://www.w3.org/2000/svg';
      g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'gs-eyes-at');
      const inner = document.createElementNS(NS, 'g'); inner.setAttribute('class', 'gs-eyes');
      for(const x of [10.1, 13.9]){ const e = document.createElementNS(NS, 'ellipse'); for(const [k, v] of [['cx', x], ['cy', 12], ['rx', .82], ['ry', 1.45], ['fill', '#fff']]) e.setAttribute(k, v); inner.appendChild(e); }
      g.appendChild(inner); svg.appendChild(g);
    }
    return g;
  };

  function frame(now){
    raf = 0;
    const dt = Math.min(.034, (now - last) / 1000 || .016); last = now;
    let busy = false;
    for(const el of document.querySelectorAll(FACES)){
      const r = el.getBoundingClientRect();
      if(!r.width) continue;
      const s = states.get(el) || {x:0, y:0, vx:0, vy:0}; states.set(el, s);
      let tx = 0, ty = 0, near = false;
      if(at){
        const dx = at.x - r.left - r.width / 2, dy = at.y - r.top - r.height / 2, d = Math.hypot(dx, dy);
        near = d < NEAR;
        if(near && d > 1){ const pull = Math.min(1, d / (r.width * .9)); tx = dx / d * pull; ty = dy / d * pull; }
      }
      el.classList.toggle('seen', near || !!s.playing);
      // A soft spring, so his look glides and settles instead of snapping.
      s.vx += ((tx - s.x) * 170 - s.vx * 20) * dt; s.vy += ((ty - s.y) * 170 - s.vy * 20) * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const eyes = eyesOf(el); if(!eyes) continue;
      if(eyes.namespaceURI.endsWith('svg')){
        eyes.setAttribute('transform', `translate(${(s.x * 1.35).toFixed(3)} ${(s.y * 1.35).toFixed(3)})`);
        const spark = el.querySelector('.gspark');
        spark.style.translate = `${(s.x * 4).toFixed(2)}px ${(s.y * 4).toFixed(2)}px`; spark.style.rotate = (s.x * 7).toFixed(2) + 'deg';
      }else eyes.style.translate = `${(s.x * 7).toFixed(2)}px ${(s.y * 8).toFixed(2)}px`;
      if(Math.abs(tx - s.x) + Math.abs(ty - s.y) + Math.abs(s.vx) + Math.abs(s.vy) > .01) busy = true;
    }
    if(busy) kick();
  }
  const kick = ()=>{ if(!raf){ last = performance.now(); raf = requestAnimationFrame(frame); } };
  const see = e=>{
    if(calm() || !document.querySelector(FACES)) return;
    at = {x:e.clientX, y:e.clientY}; kick();
    clearTimeout(restTimer);
    if(e.pointerType !== 'mouse') restTimer = setTimeout(rest, 2600);
  };
  const rest = ()=>{ at = null; kick(); };
  document.addEventListener('pointermove', see, {passive:true});
  document.addEventListener('pointerdown', see, {passive:true});
  document.documentElement.addEventListener('pointerleave', rest);
  addEventListener('blur', rest);

  const bits = el=>{
    for(let i = 0; i < 6; i++){
      const b = document.createElement('i'); b.className = 'gs-bit'; b.setAttribute('aria-hidden', 'true');
      b.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1.5c.75 5.4 4.6 9.25 10.5 10.5-5.9 1.25-9.75 5.1-10.5 10.5-.75-5.4-4.6-9.25-10.5-10.5C7.4 10.75 11.25 6.9 12 1.5z"/></svg>';
      const a = i / 6 * Math.PI * 2 + .5, d = 44 + (i % 2) * 14, x = Math.cos(a) * d, y = Math.sin(a) * d;
      el.appendChild(b);
      b.animate([{transform:'translate(0,0) scale(.2)', opacity:1}, {transform:`translate(${x * .8}px,${y * .8}px) scale(1.1) rotate(60deg)`, opacity:1, offset:.5}, {transform:`translate(${x}px,${y}px) scale(0) rotate(120deg)`, opacity:0}], {duration:780, easing:'cubic-bezier(.2,.7,.3,1)'}).onfinish = ()=>b.remove();
    }
  };
  const SOFT = 'cubic-bezier(.3,.7,.3,1)';
  /* [the look in his eyes, the move, how long, sparks] */
  const MOVES = [
    ['joy', [{transform:'none'}, {transform:'scale(1.14,.82)', offset:.16}, {transform:'translateY(-13px) scale(.94,1.08)', offset:.44}, {transform:'scale(1.1,.88)', offset:.72}, {transform:'none'}], 640, true],
    ['wink', [{transform:'none'}, {transform:'rotate(-13deg)', offset:.3}, {transform:'rotate(-13deg)', offset:.6}, {transform:'none'}], 760],
    ['wow', [{transform:'none'}, {transform:'scale(.84)', offset:.14}, {transform:'scale(1.2)', offset:.36}, {transform:'scale(1.14)', offset:.7}, {transform:'none'}], 820],
    ['joy', [{transform:'none'}, {transform:'rotate(12deg)', offset:.15}, {transform:'rotate(-11deg)', offset:.32}, {transform:'rotate(9deg)', offset:.5}, {transform:'rotate(-6deg)', offset:.7}, {transform:'none'}], 720],
    ['shut', [{transform:'none'}, {transform:'scale(.86)', offset:.18}, {transform:'rotate(360deg) scale(1.06)', offset:.82}, {transform:'rotate(360deg)'}], 860, true],
  ];
  const DIZZY = ['shut', [{transform:'none'}, {transform:'rotate(720deg) scale(.9)', offset:.6}, {transform:'rotate(708deg)', offset:.74}, {transform:'rotate(729deg)', offset:.87}, {transform:'rotate(720deg)'}], 1500, true];
  document.addEventListener('click', e=>{
    const el = e.target.closest?.(FACES);
    if(!el || calm()) return;
    const s = states.get(el) || {x:0, y:0, vx:0, vy:0}; states.set(el, s);
    if(s.playing) return;
    const now = performance.now();
    taps = taps.filter(x=>now - x < 5200); taps.push(now);
    const [look, keys, ms, spark] = taps.length > 5 ? (taps = [], DIZZY) : MOVES[turn++ % MOVES.length];
    s.playing = true;
    el.classList.add('seen', look);
    // The spark moves inside its glow; his square face moves whole.
    const body = el.querySelector('.gspark') || el;
    if(spark && body !== el) bits(el);
    try{ if(typeof haptic === 'function') haptic('light'); }catch(_){}
    const done = ()=>{ s.playing = false; el.classList.remove(look); kick(); };
    const a = body.animate(keys, {duration:ms, easing:SOFT});
    a.onfinish = a.oncancel = done;
  });
})();

/* The playful order code (Rozh, 2026-12-22: "full screen ... fun to play with ... people would just like to
   stare and play with our barcode, however we don't want it to be too much").
   One canvas fills the screen. The code floats in the middle of a field of faint dots, and all of it behaves
   like calm water: light drifts through it on its own, the three corner eyes look around and blink, a tap
   sends a ripple, a swipe drags the dots along, and holding gathers them around the finger until it lets go.
   Tapping the bowl plays a longer move (spin, flip, bloom, in turn). Every move ends with each dot exactly
   home, and at rest the dots stay within a tenth of a square, so the code can always be scanned.
   Used by the app (qr-swap.js) and by the shared web page (qr.html). Needs the ZXing library loaded. */
(function(){
  const WHITE = [236, 236, 238], GREEN = [92, 226, 150];
  const mix = (a, b, k)=>Math.round(a + (b - a) * k);
  const LEVELS = 20;
  const COLOURS = Array.from({length:LEVELS + 1}, (_, i)=>`rgb(${WHITE.map((w, j)=>mix(w, GREEN[j], i / LEVELS)).join(',')})`);
  const DAY = Array.from({length:LEVELS + 1}, (_, i)=>`rgb(${[20, 33, 28].map((w, j)=>mix(w, [28, 122, 82][j], i / LEVELS)).join(',')})`);   // on a light page
  const clamp = (x, a, b)=>x < a ? a : x > b ? b : x;
  const smooth = x=>x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const easeOut = x=>1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeInOut = x=>x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const TAU = Math.PI * 2;

  /* stage: the element to fill. spot: a square element inside it that says where the code sits. logo: the
     round bowl over its middle. dim: an empty code, quieter. still: no motion (Reduce Motion). */
  function qrPlay(stage, text, {spot, logo = null, dim = false, still = false, day = false, field: faint = 0, onTouch = null} = {}){
    const Z = window.ZXing, INKS = day ? DAY : COLOURS;
    const m = Z.QRCodeEncoder.encode(text, Z.QRCodeDecoderErrorCorrectionLevel.Q).getMatrix(), n = m.getWidth();
    const canvas = document.createElement('canvas');
    canvas.className = 'qp-canvas'; canvas.setAttribute('aria-hidden', 'true');
    stage.querySelector('.qp-canvas')?.remove();
    stage.prepend(canvas);
    const ctx = canvas.getContext('2d');
    const mid = n / 2, hole = n * .115, far = n / Math.SQRT2;
    const isEye = (x, y)=>(x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    const dots = [];
    for(let y = 0; y < n; y++) for(let x = 0; x < n; x++){
      const gx = x + .5 - mid, gy = y + .5 - mid, d = Math.hypot(gx, gy);
      if(!m.get(x, y) || isEye(x, y) || d < hole) continue;
      dots.push({gx, gy, d:d / far, a:Math.atan2(gy, gx), ox:0, oy:0, vx:0, vy:0, v:0});
    }
    const eyes = [[-1, -1], [1, -1], [-1, 1]].map(([sx, sy])=>({gx:sx * (mid - 3.5), gy:sy * (mid - 3.5), d:(mid - 3.5) * Math.SQRT2 / far, v:0, lx:0, ly:0}));
    let field = [], W = 0, H = 0, S = 0, c = 0, cx = 0, cy = 0, dpr = 1, raf = 0, alive = true;
    const born = still ? -1e9 : performance.now();
    let last = born, nextIdle = born + 3600, nextBlink = born + 2600, blinkAt = -1e9, look = {x:0, y:0}, nextLook = 0;
    let ptr = null, trick = null, turn = 0;
    const ripples = [];

    const fit = ()=>{
      const box = stage.getBoundingClientRect(), r = spot.getBoundingClientRect();
      if(!box.width || !r.width) return;
      W = box.width; H = box.height; S = r.width; c = S / n;
      cx = r.left - box.left + r.width / 2; cy = r.top - box.top + r.height / 2;
      dpr = Math.min(W * H > 1.4e6 ? 2 : 3, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      // The field around the code: bigger steps than the code's own dots, and an empty margin so scanners find the code.
      const p = Math.max(20, c * 2.6), clear = S / 2 + c * 4;
      field = [];
      for(let i = -Math.ceil(cx / p); cx + i * p < W + p; i++) for(let j = -Math.ceil(cy / p); cy + j * p < H + p; j++){
        const x = i * p, y = j * p;
        if(Math.abs(x) < clear && Math.abs(y) < clear) continue;
        field.push({x, y, ox:0, oy:0, vx:0, vy:0});
      }
      if(still) draw(performance.now()); else kick();
    };

    const ripple = (x, y, power, now, quiet = false)=>{
      ripples.push({x, y, power, quiet, at:now});
      if(ripples.length > 6) ripples.shift();
    };
    const speed = ()=>Math.max(S * .95, Math.hypot(W, H) * .5);   // px a second

    /* The bowl's longer moves: where a dot goes at p (0 to 1). Each starts and ends at home. */
    const TRICKS = [
      (d, p)=>{                                                   // spin: one turn, the middle first
        const q = easeInOut(clamp((p - d.d * .22) / .78, 0, 1)), a = q * TAU, k = 1 + .16 * Math.sin(Math.PI * q);
        return [(d.gx * Math.cos(a) - d.gy * Math.sin(a)) * k, (d.gx * Math.sin(a) + d.gy * Math.cos(a)) * k, 1, Math.sin(Math.PI * q) * .8];
      },
      (d, p)=>{                                                   // flip: the dots turn over in a wave from corner to corner
        const q = easeInOut(clamp((p - ((d.gx + d.gy) / n + 1) * .3) / .4, 0, 1));
        return [d.gx, d.gy - Math.sin(Math.PI * q) * 1.6, .12 + .88 * Math.abs(Math.cos(Math.PI * q)), Math.sin(Math.PI * q)];
      },
      (d, p)=>{                                                   // bloom: opens into six petals and closes
        const q = Math.sin(Math.PI * easeInOut(p)), k = 1 + q * (.1 + .26 * Math.cos(6 * d.a)) * d.d, a = q * .35;
        return [(d.gx * Math.cos(a) - d.gy * Math.sin(a)) * k, (d.gx * Math.sin(a) + d.gy * Math.cos(a)) * k, 1, q * (.35 + .5 * d.d)];
      },
    ];
    const TRICK_MS = 1700;

    function draw(now){
      raf = 0;
      if(!alive || !canvas.isConnected) return;
      const dt = clamp((now - last) / 1000, .001, .034); last = now;
      const t = still ? 0 : (now - born) / 1000;
      const enter = still ? 9 : t / 1.25;
      // On its own: a soft ripple now and then, a wandering light, a glance, a blink.
      if(!still && now > nextIdle){
        const a = Math.random() * TAU;
        if(!ptr) ripple(Math.cos(a) * S * .3, Math.sin(a) * S * .3, .42, now, true);
        nextIdle = now + 5200 + Math.random() * 2600;
      }
      if(!still && now > nextBlink){ blinkAt = now; nextBlink = now + 3400 + Math.random() * 4200; }
      const lamp = {x:Math.sin(t * .37) * S * .42, y:Math.cos(t * .29) * S * .42};
      if(ptr){
        const k = 1 - Math.exp(-dt * 16), px = ptr.x, py = ptr.y;
        ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k;
        ptr.vx = (ptr.x - px) / dt; ptr.vy = (ptr.y - py) / dt;
        ptr.on += ((ptr.gone ? 0 : 1) - ptr.on) * (1 - Math.exp(-dt * 9));
        const held = ptr.down && !ptr.moved ? smooth((now - ptr.since - 240) / 800) : 0;
        ptr.hold += (held - ptr.hold) * (1 - Math.exp(-dt * 10));
        if(ptr.gone && ptr.on < .01) ptr = null;
      }
      const v0 = speed(), size = Math.hypot(W, H);
      for(let i = ripples.length - 1; i >= 0; i--){
        const r = ripples[i], age = (now - r.at) / 1000;
        r.front = age * v0; r.fade = Math.max(0, 1 - r.front / (r.quiet ? S * 1.5 : size));
        if(!r.fade) ripples.splice(i, 1);
      }
      const wide = c * 3.4, R = S * .2, grab = S * .5;
      let tp = -1, move = null;
      if(trick){ tp = (now - trick.at) / TRICK_MS; if(tp >= 1) trick = null; else move = TRICKS[trick.i]; }

      /* Light and push for a dot whose home is x,y (from the code's middle). Springs bring it back. */
      const feel = (d, x, y, loose)=>{
        let glow = 0, fx = 0, fy = 0, spring = 150;
        for(const r of ripples){
          const dx = x - r.x, dy = y - r.y, dist = Math.hypot(dx, dy) || 1, q = (dist - r.front) / wide;
          if(q > 3 || q < -6) continue;
          const g = Math.exp(q > 0 ? -q * q : -q * q * .16) * r.fade * r.power;
          glow += g;
          if(!r.quiet){ const f = Math.exp(-q * q) * r.fade * r.power * c * 260 * loose; fx += dx / dist * f; fy += dy / dist * f; }
        }
        if(ptr && ptr.on > .01){
          const dx = x + d.ox - ptr.x, dy = y + d.oy - ptr.y, dist = Math.hypot(dx, dy) || 1;
          if(dist < R){
            const near = smooth(1 - dist / R) * ptr.on;
            glow += near;
            fx += ptr.vx * near * (ptr.down ? 5 : 1.5); fy += ptr.vy * near * (ptr.down ? 5 : 1.5);
            const push = near * (1 - ptr.hold) * c * 34; fx += dx / dist * push; fy += dy / dist * push;
          }
          if(ptr.hold > .01 && dist < grab){
            // Held: the dots leave home and circle the finger.
            const pull = smooth(1 - dist / grab) * ptr.hold, ring = dist - c * 4.2;
            fx += (-dx / dist * ring * 95 - dy / dist * c * 330) * pull; fy += (-dy / dist * ring * 95 + dx / dist * c * 330) * pull;
            spring *= 1 - pull * .92; glow += pull * .8;
          }
        }
        const lx = x - lamp.x, ly = y - lamp.y;
        glow += .3 * Math.exp(-(lx * lx + ly * ly) / (S * S * .07)) * loose;
        d.vx += (fx - d.ox * spring) * dt; d.vy += (fy - d.oy * spring) * dt;
        const damp = Math.exp(-dt * 11);
        d.vx *= damp; d.vy *= damp;
        d.ox += d.vx * dt; d.oy += d.vy * dt;
        return glow;
      };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(cx, cy);
      const light = (x, y, r, a)=>{
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(60,203,127,${a})`); g.addColorStop(1, 'rgba(60,203,127,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      };
      if(!still){
        light(lamp.x, lamp.y, S * .75, .1);
        if(ptr) light(ptr.x, ptr.y, S * .42, .15 * ptr.on + .12 * ptr.hold);
      }

      // The field: faint, brighter where light passes. Drawn in groups by brightness.
      const groups = Array.from({length:LEVELS + 1}, ()=>[]);
      const come = still ? 1 : smooth((t - .35) / 1.1);
      for(const f of field){
        const g = still ? 0 : feel(f, f.x, f.y, .8);
        groups[Math.round(clamp(g, 0, 1) * LEVELS)].push(f);
      }
      groups.forEach((list, i)=>{
        if(!list.length) return;
        const k = i / LEVELS;
        ctx.globalAlpha = (faint ? faint + (.95 - faint) * k : .085 + .55 * k) * come * (dim ? .8 : 1);
        ctx.fillStyle = faint ? day ? 'rgb(28,106,72)' : 'rgb(150,240,196)' : INKS[i]; ctx.beginPath();
        const r = (faint ? 1.6 : 1.3) + 1.1 * k;
        for(const f of list){ const x = f.x + f.ox, y = f.y + f.oy; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
        ctx.fill();
      });

      // The code.
      ctx.globalAlpha = dim ? .3 : 1;
      const paint = Array.from({length:LEVELS + 1}, ()=>[]);
      for(const d of dots){
        const hx = d.gx * c, hy = d.gy * c;
        const g = still ? 0 : feel(d, hx, hy, 1);
        let x = hx, y = hy, k = 1, extra = 0;
        if(move){ const q = move(d, tp); x = q[0] * c; y = q[1] * c; k = q[2]; extra = q[3]; }
        if(enter < 1.6){
          // Arrives from the middle outward, turning a little into place, green first.
          const q = easeOut((enter - d.d * .45) / .55), a = (1 - q) * -1.1, s = .35 + .65 * q;
          const nx = (x * Math.cos(a) - y * Math.sin(a)) * s, ny = (x * Math.sin(a) + y * Math.cos(a)) * s;
          x = nx; y = ny; k *= q; extra = Math.max(extra, 1 - smooth((enter - d.d * .45 - .35) / .6));
        }
        if(!still) y += Math.sin(t * 1.15 + d.gx * .22 + d.gy * .16) * c * .07;
        d.v += (clamp(g + extra, 0, 1) - d.v) * (1 - Math.exp(-dt * 13));
        const r = c * .47 * k * (1 + d.v * .06);
        if(r > .05) paint[Math.round(clamp(d.v, 0, 1) * LEVELS)].push(x + d.ox, y + d.oy, r);
      }
      paint.forEach((list, i)=>{
        if(!list.length) return;
        ctx.fillStyle = INKS[i]; ctx.beginPath();
        for(let j = 0; j < list.length; j += 3){ ctx.moveTo(list[j] + list[j + 2], list[j + 1]); ctx.arc(list[j], list[j + 1], list[j + 2], 0, TAU); }
        ctx.fill();
      });

      // The eyes: they follow the finger, or glance around when nobody is playing.
      if(!still && now > nextLook){ look = Math.random() < .45 ? {x:0, y:0} : {x:Math.random() * 2 - 1, y:Math.random() * 2 - 1}; nextLook = now + 1300 + Math.random() * 1900; }
      const blink = still ? 1 : 1 - .86 * Math.sin(Math.PI * clamp((now - blinkAt) / 210, 0, 1));
      const spin = move ? easeInOut(tp) : 0;
      for(const e of eyes){
        const x = e.gx * c, y = e.gy * c;
        let g = 0;
        for(const r of ripples){ const q = (Math.hypot(x - r.x, y - r.y) - r.front) / (wide * 1.4); g += Math.exp(-q * q) * r.fade * r.power; }
        let wx = look.x * .12, wy = look.y * .12;   // small enough that a camera still measures the eye right
        if(ptr && ptr.on > .1){ const dx = ptr.x - x, dy = ptr.y - y, d = Math.hypot(dx, dy) || 1, q = Math.min(1, d / (c * 5)); wx = dx / d * .5 * q; wy = dy / d * .5 * q; g += smooth(1 - d / (S * .3)) * ptr.on; }
        if(enter < 1.6) g = Math.max(g, 1 - smooth((enter - .7) / .7));
        if(move) g = Math.max(g, Math.sin(Math.PI * tp) * .7);
        const ek = 1 - Math.exp(-dt * 9);
        if(!still){ e.lx += (wx - e.lx) * ek; e.ly += (wy - e.ly) * ek; }
        e.v += (clamp(g, 0, 1) - e.v) * (1 - Math.exp(-dt * 11));
        const q = easeOut((enter - .4) / .6), k = Math.max(.001, q * (1 + e.v * .05)), h = c * 3;
        ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.rotate(spin * Math.PI / 2);
        ctx.strokeStyle = ctx.fillStyle = INKS[Math.round(clamp(e.v, 0, 1) * LEVELS)];
        ctx.lineWidth = c * 1.02;
        ctx.beginPath(); ctx.roundRect(-h, -h, h * 2, h * 2, c * 1.75); ctx.stroke();
        ctx.rotate(-spin * Math.PI / 2);
        ctx.beginPath(); ctx.ellipse(e.lx * c, e.ly * c, c * 1.5, c * 1.5 * blink, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      if(logo){
        const q = still ? 1 : easeOut(enter / .6), beat = trick ? 1 + .12 * Math.sin(Math.PI * clamp(tp * 3, 0, 1)) : 1;
        const near = ptr ? smooth(1 - Math.hypot(ptr.x, ptr.y) / (S * .22)) * ptr.on : 0;
        const press = ptr?.down ? near * .1 : -near * .05;
        logo.style.transform = `translate(-50%,-50%) scale(${(q * beat * (1 - press)).toFixed(4)})`;
      }
      if(!still) kick();
    }
    const kick = ()=>{ if(!raf && alive) raf = requestAnimationFrame(draw); };

    const at = e=>{ const r = canvas.getBoundingClientRect(); return {x:e.clientX - r.left - cx, y:e.clientY - r.top - cy}; };
    const aim = (e, down)=>{
      const p = at(e);
      if(!ptr) ptr = {x:p.x, y:p.y, on:0, hold:0, vx:0, vy:0, since:0};
      if(down){
        if(e.pointerType !== 'mouse'){ ptr.x = p.x; ptr.y = p.y; }
        Object.assign(ptr, {down:true, moved:false, sx:p.x, sy:p.y, since:performance.now(), id:e.pointerId});
      }
      ptr.tx = p.x; ptr.ty = p.y; ptr.gone = false;
      if(ptr.down && Math.hypot(p.x - ptr.sx, p.y - ptr.sy) > 14) ptr.moved = true;
    };
    const leave = ()=>{ if(ptr){ ptr.gone = true; ptr.down = false; } };
    if(!still){
      canvas.onpointerdown = e=>{ if(e.button > 0 || (ptr?.down && ptr.id !== e.pointerId)) return; canvas.setPointerCapture?.(e.pointerId); aim(e, true); };
      canvas.onpointermove = e=>{ if(ptr?.down && ptr.id !== e.pointerId) return; aim(e, false); };
      canvas.onpointerup = e=>{
        if(!ptr?.down || ptr.id !== e.pointerId) return;
        const p = at(e), now = performance.now(), held = ptr.hold;
        if(!ptr.moved && held < .25){
          if(Math.hypot(p.x, p.y) < S * .125){ if(!trick){ trick = {i:turn++ % TRICKS.length, at:now}; onTouch?.('trick'); } }
          else{ ripple(p.x, p.y, 1, now); onTouch?.('tap'); }
        }else if(held >= .25){ ripple(p.x, p.y, .8 + held * .9, now); onTouch?.('burst'); }
        ptr.down = false; ptr.hold = 0;
        nextIdle = now + 5000;
        if(e.pointerType !== 'mouse') leave();
      };
      canvas.onpointercancel = leave;
      canvas.onpointerleave = e=>{ if(!ptr?.down || ptr.id === e.pointerId) leave(); };
      canvas.oncontextmenu = e=>e.preventDefault();
    }
    const ro = new ResizeObserver(fit); ro.observe(stage); ro.observe(spot);
    fit();
    return {stop(){ alive = false; ro.disconnect(); if(raf) cancelAnimationFrame(raf); }, play(){ if(!still && !trick) trick = {i:turn++ % TRICKS.length, at:performance.now()}; }};
  }
  window.qrPlay = qrPlay;

  /* The same code as a still picture on white (Rozh, 2026-12-22: "a nice white background"): draws it on a
     canvas, its top left corner at x, y. Used for the picture people send and for qr-card.png. */
  window.qrCard = function(ctx, text, x, y, size){
    const Z = window.ZXing, m = Z.QRCodeEncoder.encode(text, Z.QRCodeDecoderErrorCorrectionLevel.Q).getMatrix(), n = m.getWidth(), c = size / n;
    const INK = '#14211C', DEEP = '#1C6A48', mid = n / 2, hole = n * .115;
    const round = (gx, gy, w, r, colour)=>{ ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(x + gx * c, y + gy * c, w * c, w * c, r * c); ctx.fill(); };
    ctx.fillStyle = INK;
    for(let j = 0; j < n; j++) for(let i = 0; i < n; i++){
      const eye = (i < 7 && j < 7) || (i >= n - 7 && j < 7) || (i < 7 && j >= n - 7);
      if(!m.get(i, j) || eye || Math.hypot(i + .5 - mid, j + .5 - mid) < hole) continue;
      ctx.beginPath(); ctx.arc(x + (i + .5) * c, y + (j + .5) * c, c * .45, 0, TAU); ctx.fill();
    }
    for(const [i, j] of [[0, 0], [n - 7, 0], [0, n - 7]]){
      round(i, j, 7, 2.1, DEEP); round(i + 1, j + 1, 5, 1.35, '#fff');
      ctx.fillStyle = DEEP; ctx.beginPath(); ctx.arc(x + (i + 3.5) * c, y + (j + 3.5) * c, c * 1.55, 0, TAU); ctx.fill();
    }
    const r = size * .095, cx = x + size / 2, cy = y + size / 2, g = ctx.createRadialGradient(cx - r * .3, cy - r * .44, 0, cx, cy, r * 1.15);
    g.addColorStop(0, '#3FB77A'); g.addColorStop(.55, '#1C8A53'); g.addColorStop(1, '#0B5F3A');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(cx - r * .52, cy - r * .52); ctx.scale(r * 1.04 / 24, r * 1.04 / 24);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = ctx.lineJoin = 'round';
    for(const d of ['M3 12h18a9 9 0 0 1-18 0Z', 'M8 8c0-1.5 1-2 1-3.5M12 8c0-1.5 1-2 1-3.5M16 8c0-1.5 1-2 1-3.5']) ctx.stroke(new window.Path2D(d));
    ctx.restore();
  };
})();

/* What Rico makes appears out of quiet dots (Rozh's pick, 2026-12-23: B Breath, green and sea, "the dots
   become it"). While a table, card or file is being made, soft dots breathe on an empty card; once it is
   there every dot takes the real colour under it, they join, and it turns sharp.
   The dots are drawn on a canvas that lies over the message, so repainting the answer never disturbs them.
   Nothing here runs with motion off, reduced motion, or the page in the background.
   Depends on: motionOn (features.js), ricoCalm (assistant.js). */
const ricoMade = (()=>{
  const TAU = Math.PI * 2, FINISH = 1.7;
  const ss = (a, b, x)=>{ x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * x * (x * (x * 6 - 15) + 10); };
  const mix = (a, b, t)=>a + (b - a) * t, wave = x=>{ x = .5 + .5 * Math.sin(x); return x * x * (3 - 2 * x); };
  const SEA = {light:[[31,122,86],[11,127,147]], dark:[[56,181,132],[53,185,201]]};
  const rgba = s=>{ const n = (s.match(/[\d.]+/g) || []).map(Number); return n.length < 3 ? [0,0,0,0] : [n[0], n[1], n[2], n[3] ?? 1]; };
  let sprites = null, spritesFor = '';
  const shades = mode=>{
    if(spritesFor === mode) return sprites;
    const [A, B] = SEA[mode]; spritesFor = mode;
    return sprites = Array.from({length:25}, (_, i)=>{
      const c = document.createElement('canvas'); c.width = c.height = 48;
      const x = c.getContext('2d'), k = A.map((v, j)=>Math.round(mix(v, B[j], i / 24))), g = x.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0, `rgba(${k},1)`); g.addColorStop(.6, `rgba(${k},1)`); g.addColorStop(.82, `rgba(${k},.42)`); g.addColorStop(1, `rgba(${k},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 48, 48); return c;
    });
  };
  const jobs = new Set(); let raf = 0;
  const on = ()=>!document.hidden && !ricoCalm() && motionOn();

  /* The real colour under every dot: the boxes, words, drawings and pictures of the finished thing. */
  function colours(j, el, W, H){
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(W)); c.height = Math.max(1, Math.ceil(H));
    const x = c.getContext('2d', {willReadFrequently:true}), o = el.getBoundingClientRect(), css = new Map();
    const look = e=>{ let s = css.get(e); if(!s){ const k = getComputedStyle(e); css.set(e, s = {bg:k.backgroundColor, ink:k.color, fill:k.fill, stroke:k.stroke}); } return s; };
    x.fillStyle = `rgb(${j.base})`; x.fillRect(0, 0, W, H);
    const box = (e, colour, a = 1)=>{ const r = e.getBoundingClientRect(); x.globalAlpha = a; x.fillStyle = colour; x.fillRect(r.left - o.left, r.top - o.top, r.width, r.height); x.globalAlpha = 1; };
    let n = 0;
    for(const e of [el, ...el.querySelectorAll('*')]){
      if(++n > 1200) break;
      if(e.closest('svg')){
        if(e.tagName === 'svg') continue;
        const s = look(e); if(s.fill !== 'none' && rgba(s.fill)[3] > .05 && /^(rect|circle|ellipse)$/.test(e.tagName)) box(e, s.fill, .9);
        else if(s.stroke !== 'none' && rgba(s.stroke)[3] > .05 && /^(path|line|polyline)$/.test(e.tagName)) box(e, s.stroke, .16);
        continue;
      }
      if(rgba(look(e).bg)[3] > .03) box(e, look(e).bg);
      if(e.tagName === 'CANVAS' && e.width){ const r = e.getBoundingClientRect(); try{ x.drawImage(e, r.left - o.left, r.top - o.top, r.width, r.height); }catch{} }
    }
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange(); n = 0;
    while(words.nextNode() && ++n < 1500){
      const node = words.currentNode; if(!node.data.trim() || node.parentElement.closest('svg')) continue;
      range.selectNodeContents(node); const r = range.getBoundingClientRect(); if(!r.width) continue;
      x.globalAlpha = .62; x.fillStyle = look(node.parentElement).ink; x.fillRect(r.left - o.left, r.top - o.top + r.height * .24, r.width, r.height * .52); x.globalAlpha = 1;
    }
    let px; try{ px = x.getImageData(0, 0, c.width, c.height).data; }catch{ px = null; }
    const h = Math.max(3, j.P >> 1);
    for(const p of j.pts){
      let r = 0, g = 0, b = 0, k = 0;
      if(px) for(let v = -h; v <= h; v += 2) for(let u = -h; u <= h; u += 2){
        const X = Math.max(0, Math.min(c.width - 1, p.x + u | 0)), Y = Math.max(0, Math.min(c.height - 1, p.y + v | 0)), q = (Y * c.width + X) * 4;
        r += px[q]; g += px[q + 1]; b += px[q + 2]; k++;
      }
      p.c = k ? [r / k, g / k, b / k] : j.base;
    }
  }
  function lay(j, W, H){
    const D = Math.min(2, devicePixelRatio || 1);
    j.W = W; j.H = H; j.D = D; j.P = Math.max(13, Math.sqrt(W * H / 2400));
    j.cv.width = Math.round(W * D); j.cv.height = Math.round(H * D);
    const P = j.P, nx = Math.max(1, Math.floor((W - 8) / P)), ny = Math.max(1, Math.floor((H - 8) / P)), x0 = (W - (nx - 1) * P) / 2, y0 = (H - (ny - 1) * P) / 2;
    j.pts = [];
    // One more ring of dots outside the edge, only used when they join, so no pale rim is left.
    for(let v = -1; v <= ny; v++) for(let u = -1; u <= nx; u++) j.pts.push({x:x0 + u * P, y:y0 + v * P, out:u < 0 || v < 0 || u === nx || v === ny,
      d:Math.hypot(x0 + u * P - W / 2, y0 + v * P - H / 2) / (Math.hypot(W, H) / 2)});
  }
  function end(j){
    if(!jobs.delete(j)) return;
    j.hide?.cancel(); j.hide = null; j.cv.remove(); j.over = true; j.finish();
  }
  function draw(j, now){
    const el = j.find();
    if(!el || !j.host.isConnected || !on()) return end(j);
    const a = j.host.getBoundingClientRect(), r = el.getBoundingClientRect(), W = r.width, real = r.height;
    if(!W || !real) return end(j);
    if(j.el !== el){
      j.hide?.cancel(); j.el = el; j.hide = el.animate([{opacity:0}, {opacity:0}], {duration:1e8, fill:'both'});
      const s = getComputedStyle(el), dark = document.documentElement.classList.contains('dark'), bg = rgba(s.backgroundColor);
      j.mode = dark ? 'dark' : 'light'; const under = dark ? [26,26,28] : [255,255,255];
      j.base = under.map((v, i)=>Math.round(mix(v, bg[i], bg[3])));
      Object.assign(j.cv.style, {borderRadius:s.borderRadius, backgroundColor:`rgb(${j.base})`, boxShadow:s.boxShadow});
    }
    const t = (now - j.t0) / 1000, ready = t >= j.min && j.ready(el);
    // The card grows softly to the size of the real thing before the dots turn into it.
    const h = j.h == null ? real : Math.abs(real - j.h) < 1 ? real : j.h + (real - j.h) * .2;
    if(h !== j.h || W !== j.W){ j.h = h; lay(j, W, h); j.q0 = 0; }
    if(ready && !j.q0 && h === real){
      j.q0 = now; colours(j, el, W, h);
      j.hide.cancel();
      j.hide = el.animate([{opacity:0, filter:'blur(9px)'}, {opacity:1, filter:'blur(9px)', offset:.5}, {opacity:1, filter:'blur(0)'}], {duration:FINISH * 1000, easing:'linear', fill:'both'});
    }
    const q = j.q0 ? (now - j.q0) / 1000 / FINISH : 0;
    if(q >= 1) return end(j);
    j.q = q;
    const melt = 7 * ss(.3, .62, q), c = j.c, H = j.h;
    j.cv.style.transform = `translate(${r.left - a.left}px,${r.top - a.top}px)`;
    j.cv.style.width = W + 'px'; j.cv.style.height = H + 'px';
    j.cv.style.opacity = 1 - ss(.56, .95, q); j.cv.style.filter = melt > .15 ? `blur(${melt.toFixed(2)}px)` : 'none';
    c.setTransform(j.D, 0, 0, j.D, 0, 0); c.clearRect(0, 0, W, H);
    const S = shades(j.mode), [A, B] = SEA[j.mode], dark = j.mode === 'dark', born = ss(0, .7, t), T = t + 7, joined = [];
    for(const p of j.pts){
      const {x, y} = p, d = Math.hypot(x - W / 2, (y - H / 2) * 1.15);
      let v = (.16 + .84 * wave(d / 52 - T * 1.2)) * (.4 + .6 * Math.exp(-d * d / (W * W * .13)));
      v *= ss(-6, 30, Math.min(x, W - x, y, H - y)) * .75 + .25;
      const rad = (1.15 + v * 2.75) * born, al = (dark ? .24 : .17) + (dark ? .76 : .83) * Math.pow(v, .85), shade = ss(0, 1, (x + y * .6) / (W + H * .6) + .22 * Math.sin(T * .4));
      if(q > 0){
        const z = ss(0, 1, (q * 1.75 - p.d * .4) / .62);
        if(z > 0) joined.push([x, y, mix(rad, j.P * .73, z) * (p.out ? z : 1), z, p.c, al, shade]);
        if(z > .985) continue;
      }
      if(p.out || rad < .15) continue;
      const R = rad * 1.22; c.globalAlpha = Math.min(1, al) * born; c.drawImage(S[Math.round(shade * 24)], x - R, y - R, R * 2, R * 2);
    }
    for(const [x, y, rad, z, k, al, shade] of joined){
      const u = ss(.1, .85, z);
      c.globalAlpha = mix(al, 1, ss(0, .5, z)) * Math.min(1, z * 4);
      c.fillStyle = `rgb(${A.map((w, i)=>Math.round(mix(mix(w, B[i], shade), k[i], u)))})`;
      c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }
  function tick(now){ raf = 0; for(const j of [...jobs]) draw(j, now); if(jobs.size) raf = requestAnimationFrame(tick); }

  /* Dots over what `find` gives, inside `host`, until `ready` says it is there; then they become it.
     Gives back the job ({over, q, done}), or null when nothing should move. */
  function start(host, find, {min = 1300, ready = ()=>true} = {}){
    if(!host || !on() || !find()) return null;
    const cv = document.createElement('canvas'); cv.className = 'rico-dots'; cv.setAttribute('aria-hidden', 'true');
    const j = {host, find, ready, min:min / 1000, cv, c:cv.getContext('2d'), t0:performance.now(), h:null, q:0, q0:0, over:false};
    j.done = new Promise(ok=>{ j.finish = ok; });
    host.append(cv); jobs.add(j); draw(j, j.t0);
    if(jobs.size && !raf) raf = requestAnimationFrame(tick);
    return j.over ? null : j;
  }

  /* ----- A table inside the answer ----- */
  // Where each table is in the text. `open`: its last row may still be coming.
  function tables(m){
    const out = [], lines = m.text.split('\n'); let at = 0, now = null, fence = false;
    for(const line of lines){
      if(/^\s*```/.test(line)) fence = !fence;
      if(!fence && /^\s*\|/.test(line)){ if(!now) out.push(now = {s:at, open:true}); now.e = at + line.length; }
      else if(now && line.trim()){ now.open = false; now = null; }
      at += line.length + 1;
    }
    if(now && (!m.streaming || m.statusKey)) now.open = false;
    return out.filter(x=>x.open || /^.*\n\s*\|?\s*:?-{2,}/.test(m.text.slice(x.s, x.e)));   // two lines with a bar and no header line are only words
  }
  const work = new WeakMap();
  /* Called by ricoPace with the place it wants to show next: the text waits at a table while the dots are on. */
  function gate(i, m, to){
    const now = work.get(m);
    if(now?.job && !now.job.over && !m._making && now.job.q < .6) return Math.min(to, now.hold);
    if(!on()){ m._making = null; return to; }
    const list = tables(m), k = m._made || 0, x = list[k];
    if(!x || to <= x.s) return to;
    if(!m._making){ m._making = {s:x.s}; work.set(m, {job:null, t0:performance.now(), hold:x.s}); m._paint = true; return x.s; }
    const w = work.get(m);
    if(!w.job && !w.tried){
      w.tried = true;
      const host = document.getElementById('rico-m-' + i), find = ()=>host?.querySelectorAll('.rico-text .rico-table')[k];
      w.job = start(host, find, {min:900, ready:el=>!el.classList.contains('rico-making')});
    }
    if(x.open || (w.job && !w.job.over && performance.now() - w.t0 < 1300)) return x.s;
    m._making = null; m._made = k + 1; w.hold = x.e;
    return x.e;
  }
  const busy = m=>!!m._making || !!(work.get(m)?.job && !work.get(m).job.over && work.get(m).job.q < .6);
  const waiting = m=>!!m._making && m._show === m._making.s;
  const card = ()=>`<div class="rico-table rico-making"></div><div class="rico-making-say" role="status"><span class="rico-shimmer">${esc(t('ricoMakingTable'))}</span></div>`;
  return {start, gate, busy, waiting, card, on};
})();

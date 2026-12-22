/* One camera for the whole app (Rozh, 2026-12-22): order codes, receipts and barcodes share it, so the
   phone asks for permission once and not at every opening. It also holds the pinch zoom (the camera zooms,
   the page stays still), the reader for order codes and the finder that cuts a receipt out of its photo. */

/* ---------- The shared stream ---------- */
/* An iPhone asks again when a page has had no camera for about a minute. After use the picture is switched
   off (nothing is seen or kept) but the camera stays reserved for a few minutes, so the next opening does
   not ask. The phone ends it by itself when Ricotta is closed. */
const CAM_REST = 4 * 60 * 1000;
const camOne = {stream:null, timer:0, using:0};
const camLive = s=>!!s && s.getVideoTracks().some(tr=>tr.readyState === 'live');
async function camOpen(){
  clearTimeout(camOne.timer);
  if(!camLive(camOne.stream)){
    if(!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
    camOne.wait ||= navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:2560}, height:{ideal:1920}}}).finally(()=>{ camOne.wait = null; });
    camOne.stream = await camOne.wait;
  }
  clearTimeout(camOne.timer);
  camOne.using++;
  camOne.stream.getVideoTracks().forEach(tr=>{ tr.enabled = true; });
  return camOne.stream;
}
/* Done with the camera for now. */
function camClose(){
  camOne.using = Math.max(0, camOne.using - 1);
  if(camOne.using || !camOne.stream) return;
  const track = camOne.stream.getVideoTracks()[0];
  try{ const c = track?.getCapabilities?.() || {}, back = {}; if(c.zoom) back.zoom = Math.max(c.zoom.min, 1); if(c.torch) back.torch = false; if(Object.keys(back).length) track.applyConstraints({advanced:[back]}).catch(()=>{}); }catch{}
  camOne.stream.getVideoTracks().forEach(tr=>{ tr.enabled = false; });
  clearTimeout(camOne.timer);
  camOne.timer = setTimeout(camEnd, CAM_REST);
}
function camEnd(){ clearTimeout(camOne.timer); camOne.stream?.getTracks().forEach(tr=>tr.stop()); camOne.stream = null; camOne.using = 0; }
/* Shows the camera in a video element. An iPhone sometimes stays black until it is told to play again. */
async function camShow(video, stream){
  video.muted = true; video.playsInline = true;
  if(video.srcObject !== stream) video.srcObject = stream;
  video.onloadedmetadata = ()=>video.play().catch(()=>{});
  await video.play().catch(()=>{});
}

/* ---------- Zoom ---------- */
/* Pinch, double tap, the 1x button or a trackpad zoom the camera inside `view`; the page itself cannot be
   zoomed while the camera is open. The phone's own zoom is used as far as it goes, the rest is enlarged.
   Returns {area(): the part of the video that is visible, as {x, y, w, h}, stop()}. */
const CAM_ZOOM_MAX = 6;
function camZoom(layer, view, video, button){
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const meta = document.querySelector('meta[name=viewport]'), metaWas = meta?.content;
  if(meta) meta.content = metaWas + ',maximum-scale=1';
  let z = 1, hard = 1, asked = 1, busy = false, start = null, lastTap = 0;
  const track = ()=>camOne.stream?.getVideoTracks()[0];
  const range = ()=>{ try{ const c = track()?.getCapabilities?.().zoom; return c && c.max > 1 ? c : null; }catch{ return null; } };
  const soft = ()=>Math.max(1, z / hard);
  const paint = (ease = false)=>{
    video.style.transition = ease && !calm ? 'transform .28s cubic-bezier(.32,.72,0,1)' : 'none';
    video.style.transform = soft() > 1.001 ? `scale(${soft().toFixed(4)})` : '';
    if(button){ button.textContent = (Math.round(z * 10) / 10).toString() + '×'; button.classList.toggle('on', z > 1.05); }
  };
  const drive = async ()=>{
    const r = range(), t = track(); if(!r || !t || busy) return;
    const want = Math.min(r.max, Math.max(r.min, 1, z));
    if(Math.abs(want - asked) < .02) return;
    busy = true; asked = want;
    try{ await t.applyConstraints({advanced:[{zoom:want}]}); hard = Math.max(1, want); }catch{ asked = hard; busy = false; return; }
    busy = false; paint(); drive();
  };
  const set = (next, ease)=>{ z = Math.max(1, Math.min(CAM_ZOOM_MAX, next)); paint(ease); drive(); };
  const gap = e=>Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const down = e=>{ if(e.touches.length === 2) start = {gap:gap(e) || 1, z}; };
  const move = e=>{ if(e.touches.length < 2) return; e.preventDefault(); if(start) set(start.z * gap(e) / start.gap); };
  const up = e=>{ if(e.touches.length < 2) start = null; };
  const stop = e=>e.preventDefault();
  const wheel = e=>{ if(!e.ctrlKey) return; e.preventDefault(); if(view.contains(e.target)) set(z * Math.exp(-e.deltaY * .01)); };
  const next = ()=>set(z < 1.5 ? 2 : z < 2.5 ? 3 : 1, true);
  const tap = e=>{
    if(e.target.closest('button')) return;
    if(e.timeStamp - lastTap < 300){ lastTap = 0; next(); } else lastTap = e.timeStamp;
  };
  layer.addEventListener('touchstart', down, {passive:true}); layer.addEventListener('touchmove', move, {passive:false});
  layer.addEventListener('touchend', up); layer.addEventListener('touchcancel', up);
  for(const kind of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(kind, stop, {passive:false});
  layer.addEventListener('wheel', wheel, {passive:false}); view.addEventListener('click', tap);
  if(button) button.onclick = next;
  paint();
  return {
    get z(){ return z; }, set,
    area(){ const k = 1 / soft(), w = video.videoWidth * k, h = video.videoHeight * k; return {x:(video.videoWidth - w) / 2, y:(video.videoHeight - h) / 2, w, h}; },
    stop(){
      layer.removeEventListener('touchstart', down); layer.removeEventListener('touchmove', move);
      layer.removeEventListener('touchend', up); layer.removeEventListener('touchcancel', up);
      for(const kind of ['gesturestart', 'gesturechange', 'gestureend']) document.removeEventListener(kind, stop);
      layer.removeEventListener('wheel', wheel); view.removeEventListener('click', tap);
      video.style.transform = video.style.transition = '';
      if(meta) meta.content = metaWas;
    },
  };
}

/* ---------- Reading an order code ---------- */
/* Our codes are drawn with separate round dots, light on dark. A plain reader looks for solid squares and
   mostly misses them, so the picture is softened first until the dots run together. How much depends on how
   big the code is in the picture, so a few sizes are tried in turn. [longest side, softening] */
const QR_TRIES = [[1100, 3], [1100, 1], [800, 2], [1100, 0], [1100, 2], [600, 2], [440, 0]];
function qrGray(cv){
  const px = cv.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, cv.width, cv.height).data, g = new Uint8ClampedArray(cv.width * cv.height);
  for(let i = 0; i < g.length; i++){ const p = i * 4; g[i] = (px[p] + 2 * px[p + 1] + px[p + 2]) >>> 2; }
  return g;
}
function qrSoften(g, w, h, r){
  if(!r) return g;
  const pass = (src, n, m, step, jump)=>{
    const out = new Uint8ClampedArray(src.length), k = 2 * r + 1;
    for(let j = 0; j < m; j++){
      const o = j * jump; let s = 0;
      for(let i = -r; i <= r; i++) s += src[o + Math.max(0, Math.min(n - 1, i)) * step];
      for(let i = 0; i < n; i++){ out[o + i * step] = s / k; s += src[o + Math.min(n - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step]; }
    }
    return out;
  };
  return pass(pass(g, w, h, 1, w), h, w, w, 1);
}
/* One try on a picture source; the light and the dark kind of code. Gives the text or null. */
function qrTry(Z, source, area, cv, [side, soften]){
  const k = Math.min(1.5, side / Math.max(area.w, area.h)), w = cv.width = Math.max(1, Math.round(area.w * k)), h = cv.height = Math.max(1, Math.round(area.h * k));
  cv.getContext('2d', {willReadFrequently:true}).drawImage(source, area.x, area.y, area.w, area.h, 0, 0, w, h);
  let g = qrSoften(qrGray(cv), w, h, soften);
  for(let turn = 0; turn < 2; turn++){
    g = g.map(v=>255 - v);                                     // light on dark first: that is how the app shows it
    try{ return new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(g, w, h))), new Map([[Z.DecodeHintType.TRY_HARDER, true]])).getText(); }catch{ /* the other kind */ }
  }
  return null;
}

/* ---------- Finding the receipt in a photo ---------- */
/* On the device, nothing is sent for this. The picture is split into light and dark at several levels, and
   once more along its edges (white paper on a white table), every large four-cornered piece is a candidate,
   and the one whose sides lie best on real edges with the lighter side inside wins. Its sides are then fitted
   to those edges. Returns the corners top-left, top-right, bottom-right, bottom-left, or null. */
function paperFind(data, w, h){
  const n = w * h, bright = new Uint8ClampedArray(n), lum = new Uint8ClampedArray(n);
  for(let i = 0; i < n; i++){
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    bright[i] = mx - 1.2 * (mx - mn); lum[i] = r * .299 + g * .587 + b * .114;
  }
  // Dark marks thinner than a finger are taken out first: print, table lines, the joints between tiles. What
  // stays is plain paper against plain table, so a line of text is never taken for the side of the receipt.
  const wipe = src=>{
    const slide = (from, r, pick)=>{
      const run = (g, len, lines, step, jump)=>{ const out = new Uint8ClampedArray(n);
        for(let j = 0; j < lines; j++) for(let i = 0, o = j * jump; i < len; i++){ let v = g[o + i * step]; for(let d = Math.max(0, i - r), to = Math.min(len - 1, i + r); d <= to; d++) v = pick(v, g[o + d * step]); out[o + i * step] = v; }
        return out; };
      return run(run(from, w, h, 1, w), h, w, w, 1);
    };
    const r = Math.max(3, Math.round(Math.max(w, h) * .013));
    return qrSoften(slide(slide(qrSoften(src, w, h, 1), r, (x, y)=>x > y ? x : y), r, (x, y)=>x < y ? x : y), w, h, 1);
  };
  const a = wipe(bright), l = wipe(lum), grad = new Float32Array(n);
  for(let y = 1; y < h - 1; y++) for(let x = 1; x < w - 1; x++){
    const i = y * w + x;
    grad[i] = Math.max(Math.hypot(a[i + 1] - a[i - 1], a[i + w] - a[i - w]), Math.hypot(l[i + 1] - l[i - 1], l[i + w] - l[i - w]));
  }
  // Otsu's level between the two main tones, and levels above it for a light table under white paper.
  const hist = new Uint32Array(256); for(let i = 0; i < n; i++) hist[a[i]]++;
  const otsu = from=>{
    let total = 0, sum = 0, sumB = 0, wB = 0, best = 0, cut = from;
    for(let i = from; i < 256; i++){ total += hist[i]; sum += i * hist[i]; }
    for(let i = from; i < 256; i++){
      wB += hist[i]; if(!wB) continue; const wF = total - wB; if(!wF) break;
      sumB += i * hist[i]; const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
      if(between > best){ best = between; cut = i; }
    }
    return cut;
  };
  const t1 = otsu(0), t2 = otsu(t1 + 1), t3 = otsu(Math.min(254, t2 + 1));
  const levels = [...new Set([t1, t2, t3, Math.round((t1 + t2) / 2)])];
  // The largest (grow) or smallest (shave) value in a square of radius r, one direction at a time.
  const spread = (src, r, on)=>{
    const run = (from, len, lines, step, jump)=>{
      const out = new Uint8Array(n);
      for(let j = 0; j < lines; j++){
        const o = j * jump; let c = 0;
        const at = i=>i < 0 || i >= len ? 0 : from[o + i * step];
        for(let i = -r; i <= r; i++) c += at(i);
        for(let i = 0; i < len; i++){ out[o + i * step] = on ? +(c > 0) : +(c === 2 * r + 1); c += at(i + r + 1) - at(i - r); }
      }
      return out;
    };
    return run(run(src, w, h, 1, w), h, w, w, 1);
  };
  const masks = levels.map(cut=>{ const m = new Uint8Array(n); for(let i = 0; i < n; i++) m[i] = +(a[i] > cut); return spread(spread(m, 2, true), 3, false); });
  // The table: everything smooth that is reached from the sides of the picture without crossing an edge.
  // What is left over is the paper with all that is printed on it, even white paper on a white table.
  const stack = new Int32Array(n);
  for(const edge of [4, 6, 10, 17]) for(const seal of [1, 3]){
    const wall = new Uint8Array(n); for(let i = 0; i < n; i++) wall[i] = +(grad[i] >= edge);
    const shut = spread(wall, seal, true), table = new Uint8Array(n); let top = 0;
    const go = i=>{ if(!shut[i] && !table[i]){ table[i] = 1; stack[top++] = i; } };
    for(let x = 0; x < w; x++){ go(x); go(n - 1 - x); }
    for(let y = 0; y < h; y++){ go(y * w); go(y * w + w - 1); }
    while(top){ const p = stack[--top], x = p % w; if(x > 0) go(p - 1); if(x < w - 1) go(p + 1); if(p >= w) go(p - w); if(p < n - w) go(p + w); }
    for(let i = 0; i < n; i++) table[i] ^= 1;
    masks.push(spread(spread(table, seal + 3, false), 2, true));
  }
  const found = [];
  masks.forEach(mask=>{
    const label = new Int32Array(n), pieces = [];
    for(let i = 0, id = 1; i < n; i++){
      if(!mask[i] || label[i]) continue;
      let top = 0, size = 0; stack[top++] = i; label[i] = id;
      while(top){
        const p = stack[--top], x = p % w; size++;
        if(x > 0 && mask[p - 1] && !label[p - 1]){ label[p - 1] = id; stack[top++] = p - 1; }
        if(x < w - 1 && mask[p + 1] && !label[p + 1]){ label[p + 1] = id; stack[top++] = p + 1; }
        if(p >= w && mask[p - w] && !label[p - w]){ label[p - w] = id; stack[top++] = p - w; }
        if(p < n - w && mask[p + w] && !label[p + w]){ label[p + w] = id; stack[top++] = p + w; }
      }
      if(size > n * .025) pieces.push({id, size});
      id++;
    }
    pieces.sort((p, q)=>q.size - p.size);
    for(const piece of pieces.slice(0, 4)){
      const pts = [];
      for(let y = 0; y < h; y++){
        let x0 = -1, x1 = -1;
        for(let x = 0; x < w; x++) if(label[y * w + x] === piece.id){ if(x0 < 0) x0 = x; x1 = x; }
        if(x0 >= 0) pts.push([x0, y], [x1, y]);
      }
      const hull = tpHull(pts), raw = tpQuad(hull);
      if(!raw) continue;
      const area = tpArea(raw), hullArea = tpArea(hull);
      if(area < n * .035 || raw.some(p=>p.some(v=>!Number.isFinite(v))) || hullArea / area > 1.22 || piece.size / area < .55) continue;
      const q = paperFit(tpOrder(raw), grad, w, h), score = paperScore(q, a, l, grad, w, h);
      if(score > .62) found.push({q, score, area:tpArea(q)});
    }
  });
  if(!found.length) return null;
  // The whole sheet rather than a block inside it, when both look right.
  const most = Math.max(...found.map(f=>f.score)), best = found.filter(f=>f.score >= most * .86).sort((x, y)=>y.area * y.score - x.area * x.score)[0].q;
  // The paper already fills the picture: nothing to cut away.
  if(tpArea(best) > n * .97) return null;
  return best;
}
/* Moves every side onto the strongest edge near it, then takes the corners where the sides meet. */
function paperFit(q, grad, w, h){
  const cx = q.reduce((s, p)=>s + p[0], 0) / 4, cy = q.reduce((s, p)=>s + p[1], 0) / 4, reach = Math.max(4, Math.round(Math.max(w, h) * .022));
  const lines = q.map((p, i)=>{
    const r = q[(i + 1) % 4], ex = r[0] - p[0], ey = r[1] - p[1], len = Math.hypot(ex, ey) || 1;
    let nx = -ey / len, ny = ex / len; if(nx * (p[0] - cx) + ny * (p[1] - cy) < 0){ nx = -nx; ny = -ny; }
    const hits = [];
    for(let s = .06; s <= .945; s += .03){
      let at = null, top = 0;
      for(let d = -reach; d <= reach; d++){
        const x = Math.round(p[0] + ex * s + nx * d), y = Math.round(p[1] + ey * s + ny * d);
        if(x < 1 || y < 1 || x > w - 2 || y > h - 2) continue;
        const v = grad[y * w + x] * (1 - Math.abs(d - 1.5) / reach * .45); if(v > top){ top = v; at = d; }
      }
      if(at !== null && top > 3) hits.push([s, at]);
    }
    // A straight line through the hits, without the ones far off it.
    let use = hits, k = 0, m = 0;
    for(let turn = 0; turn < 3 && use.length > 5; turn++){
      const ms = use.reduce((s, u)=>s + u[0], 0) / use.length, md = use.reduce((s, u)=>s + u[1], 0) / use.length;
      const top = use.reduce((s, u)=>s + (u[0] - ms) * (u[1] - md), 0), under = use.reduce((s, u)=>s + (u[0] - ms) ** 2, 0) || 1;
      k = top / under; m = md - k * ms;
      const left = hits.filter(u=>Math.abs(u[1] - (k * u[0] + m)) < 2.2 / (turn ? 1.4 : .6)); if(left.length < 6) break; use = left;
    }
    if(use.length <= 5){ k = 0; m = 0; }
    return [[p[0] + nx * m, p[1] + ny * m], [r[0] + nx * (k + m), r[1] + ny * (k + m)]];
  });
  const meet = ([p, r], [s, t], or)=>{
    const d = (p[0] - r[0]) * (s[1] - t[1]) - (p[1] - r[1]) * (s[0] - t[0]); if(Math.abs(d) < 1e-6) return or;
    const u = p[0] * r[1] - p[1] * r[0], v = s[0] * t[1] - s[1] * t[0];
    const at = [(u * (s[0] - t[0]) - (p[0] - r[0]) * v) / d, (u * (s[1] - t[1]) - (p[1] - r[1]) * v) / d];
    return Math.hypot(at[0] - or[0], at[1] - or[1]) > reach * 3 ? or : at;
  };
  return q.map((p, i)=>meet(lines[(i + 3) % 4], lines[i], p));
}
/* 0 to 1: how much this shape looks like a sheet of paper lying in the picture. */
function paperScore(q, a, l, grad, w, h){
  const n = w * h, area = tpArea(q);
  if(area < n * .035) return 0;
  const cx = q.reduce((s, p)=>s + p[0], 0) / 4, cy = q.reduce((s, p)=>s + p[1], 0) / 4;
  let sum = 0, weak = 1, free = 0;
  for(let i = 0; i < 4; i++){
    const p = q[i], r = q[(i + 1) % 4], b = q[(i + 3) % 4];
    const v1 = [b[0] - p[0], b[1] - p[1]], v2 = [r[0] - p[0], r[1] - p[1]];
    if(Math.abs((v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1)) > .5) return 0;
    const ex = v2[0], ey = v2[1], len = Math.hypot(ex, ey) || 1;
    if(len < Math.max(w, h) * .09) return 0;
    let nx = -ey / len, ny = ex / len; if(nx * (p[0] - cx) + ny * (p[1] - cy) < 0){ nx = -nx; ny = -ny; }
    let good = 0, all = 0, off = 0;
    for(let s = .04; s <= .961; s += .04){
      const x = p[0] + ex * s, y = p[1] + ey * s;
      if(x < 3 || y < 3 || x > w - 4 || y > h - 4){ off++; continue; }
      all++;
      const at = d=>Math.max(0, Math.min(h - 1, Math.round(y + ny * d))) * w + Math.max(0, Math.min(w - 1, Math.round(x + nx * d)));
      let g = 0; for(let d = -2; d <= 2; d++) g = Math.max(g, grad[at(d)]);
      const step = Math.max(a[at(-4)] - a[at(4)], l[at(-4)] - l[at(4)]);
      if(g > 3.5 && step > 2.5) good++;
    }
    if(off > 12){ free++; sum += .55; } else { const part = good / (all || 1); sum += part; weak = Math.min(weak, part); }
  }
  if(free > 2) return 0;
  return sum / 4 * .72 + weak * .2 + Math.min(1, area / n * 2) * .08;
}
/* The corners of the receipt in a canvas or bitmap, in its own pixels; null when it cannot be found. */
function paperCorners(source, W, H, side = 340){
  const k = side / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  const c = paperCorners.cv ||= document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently:true}); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, w, h);
  return paperFind(g.getImageData(0, 0, w, h).data, w, h)?.map(([x, y])=>[x / k, y / k]) || null;
}
/* A photo with only the receipt on it, pulled flat. Gives {blob, cut}: cut is false when the receipt could
   not be found for sure, and the photo is then kept whole. `hint`: corners seen while aiming, 0 to 1. */
async function paperCut(src, {side = 2000, quality = .86, hint = null} = {}){
  const bmp = await tpBitmap(src), W = bmp.width, H = bmp.height;
  try{
    let q = paperCorners(bmp.img || bmp, W, H) || hint?.map(([x, y])=>[x * W, y * H]) || null;
    if(!q) return {blob:await tpJpeg(src, side, quality), cut:false};
    // A hair of air around it, so no printed edge is lost.
    const cx = q.reduce((s, p)=>s + p[0], 0) / 4, cy = q.reduce((s, p)=>s + p[1], 0) / 4;
    q = q.map(([x, y])=>[Math.max(0, Math.min(W - 1, cx + (x - cx) * 1.008)), Math.max(0, Math.min(H - 1, cy + (y - cy) * 1.008))]);
    const cv = await paperFlatten(bmp.img || bmp, W, H, q, side);
    if(!cv) return {blob:await tpJpeg(src, side, quality), cut:false};
    return {blob:await new Promise(done=>cv.toBlob(done, 'image/jpeg', quality)), cut:true};
  }finally{ bmp.close?.(); }
}
/* Pulls four corners of a picture flat into a rectangle. */
async function paperFlatten(source, W, H, q, side){
  const len = (p, r)=>Math.hypot(p[0] - r[0], p[1] - r[1]);
  let ow = Math.max(len(q[0], q[1]), len(q[3], q[2])), oh = Math.max(len(q[0], q[3]), len(q[1], q[2]));
  const fit = Math.min(1, side / Math.max(ow, oh)); ow = Math.max(1, Math.round(ow * fit)); oh = Math.max(1, Math.round(oh * fit));
  const m = tpHomography([[0, 0], [ow, 0], [ow, oh], [0, oh]], q);
  if(!m) return null;
  const x0 = Math.max(0, Math.floor(Math.min(...q.map(p=>p[0]))) - 2), y0 = Math.max(0, Math.floor(Math.min(...q.map(p=>p[1]))) - 2);
  const bw = Math.min(W, Math.ceil(Math.max(...q.map(p=>p[0]))) + 3) - x0, bh = Math.min(H, Math.ceil(Math.max(...q.map(p=>p[1]))) + 3) - y0;
  const full = document.createElement('canvas'); full.width = bw; full.height = bh;
  const fg = full.getContext('2d', {willReadFrequently:true}); fg.drawImage(source, -x0, -y0);
  const sd = fg.getImageData(0, 0, bw, bh).data, out = document.createElement('canvas'); out.width = ow; out.height = oh;
  const og = out.getContext('2d'), img = og.createImageData(ow, oh), od = img.data, [a, b, c, d, e, f, g, i] = m;
  for(let v = 0; v < oh; v++){
    if(v % 200 === 199) await tpYield();
    for(let u = 0; u < ow; u++){
      const z = g * u + i * v + 1, x = Math.max(0, Math.min(bw - 1.001, (a * u + b * v + c) / z - x0)), y = Math.max(0, Math.min(bh - 1.001, (d * u + e * v + f) / z - y0));
      const px = x | 0, py = y | 0, fx = x - px, fy = y - py, s = (py * bw + px) * 4, r = px + 1 < bw ? 4 : 0, t = py + 1 < bh ? bw * 4 : 0, o = (v * ow + u) * 4;
      for(let ch = 0; ch < 3; ch++){
        const top = sd[s + ch] + (sd[s + r + ch] - sd[s + ch]) * fx, under = sd[s + t + ch] + (sd[s + t + r + ch] - sd[s + t + ch]) * fx;
        od[o + ch] = top + (under - top) * fy;
      }
      od[o + 3] = 255;
    }
  }
  og.putImageData(img, 0, 0);
  return out;
}

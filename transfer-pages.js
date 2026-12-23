/* Written pages for transfers (Rozh, 2026-12-15, on every device since 2026-12-16).
   The kitchen writes what each zone needs on paper. Rozh adds a photo of each zone's page, from the phone or
   the computer: the pages are kept on Ricotta's server for her account for 3 days, so a page taken on the
   phone shows on the computer at once (live, like receipt photos). While she transfers to a zone, its page
   shows beside the form, and she can zoom and move around in it. A photo comes out flat and upright on its
   own. Many photos can be added at once: Rico reads the title written on each page (Arabic or Sorani) and
   puts it with its zone. "Read the page" asks Rico to read the handwriting and match it to stock items: the
   matches are only suggestions, and the next one not added yet goes into Smart Transfer with one tap. */
const tp = {ready:false, account:null, pages:[], zone:null, index:0, open:true, small:false, view:new Map(), removing:new Set(),
  reading:new Map(), hidden:false, adding:new Map(), sorting:0, next:null};
function tpLoad(force = false){
  if(!state.account || (tp.ready && tp.account === state.account && !force)) return;
  return tp.loading ??= tpLoadPages().finally(()=>{ tp.loading = null; });
}
async function tpLoadPages(){
  const account = state.account;
  const res = await api('transfers/pages', {quiet:true});
  if(account !== state.account) return;
  if(res.ok && Array.isArray(res.data?.pages)) tpSetPages(res.data.pages, account);
}
/* The list from the server; a page that did not change keeps its link, so its picture is not loaded again. */
function tpSetPages(list, account = state.account){
  if(account !== state.account) return;
  const old = new Map(tp.pages.map(p=>[p.id, p]));
  tp.pages = list.filter(p=>!tp.removing.has(p.id)).map(p=>{ const o = old.get(p.id); return {...p, account, at:Date.parse(p.at) || Date.now(), url:o && o.v === p.v && o.url ? o.url : p.url}; });
  for(const id of tp.view.keys()) if(!tp.pages.some(p=>p.id === id)) tp.view.delete(id);
  tp.ready = true; tp.account = account;
  tfPaperSync(true);
}
const tpMine = ()=>tp.pages.filter(p=>p.account === state.account);
const tpFor = zone=>tpMine().filter(p=>p.zone === zone);
const tpUrl = p=>p.url || '';
const tpB64 = blob=>new Promise(done=>{ const fr = new FileReader(); fr.onload = ()=>done(String(fr.result).split(',')[1] || ''); fr.onerror = ()=>done(''); fr.readAsDataURL(blob); });

/* A photo as a JPEG no longer than `side` pixels, upright. */
/* Some iPhones (older iOS, the app's web view) refuse the orientation option or a camera photo in
   createImageBitmap, so it falls back to plain decoding and then to an <img>, which every browser opens upright. */
async function tpBitmap(src){
  if(typeof globalThis.createImageBitmap === 'function'){
    try{ return await globalThis.createImageBitmap(src, {imageOrientation:'from-image'}); }catch(_){ /* try without options */ }
    try{ return await globalThis.createImageBitmap(src); }catch(_){ /* try an image element */ }
  }
  const url = URL.createObjectURL(src);
  try{
    const img = new Image(); img.decoding = 'async'; img.src = url;
    await img.decode();
    return {width:img.naturalWidth, height:img.naturalHeight, img, close(){}};
  }finally{ setTimeout(()=>URL.revokeObjectURL(url), 0); }
}
async function tpJpeg(src, side, quality){
  const bmp = await tpBitmap(src);
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp.img || bmp, 0, 0, c.width, c.height); bmp.close?.();
  return new Promise(done=>c.toBlob(done, 'image/jpeg', quality));
}
async function tpRotate(p){
  if(tp.reading.has(p.id)) return;
  tp.reading.set(p.id, null); tfPaperSync();
  try{
    const src = await (await fetch(tpUrl(p))).blob();
    const bmp = await tpBitmap(src);
    const c = document.createElement('canvas'); c.width = bmp.height; c.height = bmp.width;
    const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(bmp.img || bmp, 0, 0); bmp.close?.();
    const blob = await new Promise(done=>c.toBlob(done, 'image/jpeg', .88));
    if(!blob) throw new Error('JPEG');
    if(tp.removing.has(p.id) || !tpMine().includes(p)) return;
    const res = await api('transfers/pages/' + p.id, {method:'PATCH', quiet:true, timeout:60000, body:{photo:await tpB64(blob)}});
    if(!res.ok || !Array.isArray(res.data?.pages)) return toast(t('tpSaveFailed'), 'error');
    tp.view.delete(p.id); tpSetPages(res.data.pages);
  }catch{ toast(t('tpPhotoFailed'), 'error'); }
  finally{ tp.reading.delete(p.id); tfPaperSync(true); }
}
/* ---------- Straighten a page photo ----------
   Rozh, 2026-12-16: a page photographed at a slant or sideways comes out flat and upright on its own.
   On the device, no upload: the white page is found against the table, its four corners are taken, the
   page is pulled flat into a rectangle, and it is turned so the printed title band is at the top. When
   the page cannot be found for sure, the photo is kept as it was. */
const tpYield = ()=>new Promise(done=>setTimeout(done, 0));
function tpSolve8(a, b){
  // Gaussian elimination with pivoting for the 8 homography numbers.
  const n = 8, m = a.map((row, i)=>[...row, b[i]]);
  for(let c = 0; c < n; c++){
    let p = c; for(let r = c + 1; r < n; r++) if(Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if(Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for(let r = 0; r < n; r++){
      if(r === c) continue;
      const k = m[r][c] / m[c][c];
      for(let j = c; j <= n; j++) m[r][j] -= k * m[c][j];
    }
  }
  return m.map((row, i)=>row[n] / row[i]);
}
// Maps output (u,v) to photo (x,y): x = (h0 u + h1 v + h2) / (h6 u + h7 v + 1), and the same for y.
function tpHomography(from, to){
  const a = [], b = [];
  from.forEach(([u, v], i)=>{
    const [x, y] = to[i];
    a.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    a.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  });
  return tpSolve8(a, b);
}
function tpHull(pts){
  pts.sort((p, q)=>p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b)=>(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for(const p of pts){ while(lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for(let i = pts.length - 1; i >= 0; i--){ const p = pts[i]; while(upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
const tpArea = q=>Math.abs(q.reduce((s, p, i)=>{ const n = q[(i + 1) % q.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
// The biggest four-cornered shape that fits the page's outline (corners picked from its convex hull).
function tpQuad(hull){
  if(hull.length < 4) return null;
  let h = hull;
  if(h.length > 60){ const step = h.length / 60; h = Array.from({length:60}, (_, i)=>hull[Math.floor(i * step)]); }
  const n = h.length; let best = null, bestA = 0;
  for(let i = 0; i < n; i++) for(let k = i + 2; k < n; k++){
    // For the diagonal i-k, the best third and fourth corners are the farthest from it on each side.
    const [ax, ay] = h[i], [bx, by] = h[k], dist = p=>(bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
    let j = -1, jd = 0, l = -1, ld = 0;
    for(let t = i + 1; t < k; t++){ const d = Math.abs(dist(h[t])); if(d > jd){ jd = d; j = t; } }
    for(let t = k + 1; t < n + i; t++){ const d = Math.abs(dist(h[t % n])); if(d > ld){ ld = d; l = t % n; } }
    if(j < 0 || l < 0) continue;
    const area = (jd + ld) / 2;
    if(area > bestA){ bestA = area; best = [h[i], h[j], h[k], h[l]]; }
  }
  return best;
}
// The corners in order top-left, top-right, bottom-right, bottom-left as they sit in the photo.
function tpOrder(q){
  const cx = q.reduce((s, p)=>s + p[0], 0) / 4, cy = q.reduce((s, p)=>s + p[1], 0) / 4;
  const s = [...q].sort((a, b)=>Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let first = 0; s.forEach((p, i)=>{ if(p[0] + p[1] < s[first][0] + s[first][1]) first = i; });
  return [0, 1, 2, 3].map(i=>s[(first + i) % 4]);
}
function tpFindPage(data, w, h){
  const n = w * h, score = new Uint8Array(n), hist = new Uint32Array(256);
  for(let i = 0; i < n; i++){
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const v = Math.max(0, Math.min(255, Math.round(mx - 1.3 * (mx - mn))));   // paper is bright and nearly colourless
    score[i] = v; hist[v]++;
  }
  // Otsu's threshold between paper and everything else.
  const otsu = (from)=>{
    let total = 0, sum = 0; for(let i = from; i < 256; i++){ total += hist[i]; sum += i * hist[i]; }
    let sumB = 0, wB = 0, best = 0, cut = from;
    for(let i = from; i < 256; i++){
      wB += hist[i]; if(!wB) continue; const wF = total - wB; if(!wF) break;
      sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
      if(between > best){ best = between; cut = i; }
    }
    return cut;
  };
  const cut = otsu(0);
  let mask = new Uint8Array(n); for(let i = 0; i < n; i++) mask[i] = score[i] > cut ? 1 : 0;
  // Close small dark marks (writing, grid lines) inside the page, then shave the edges so a second page
  // touching at the spine comes apart.
  const grow = (src, on)=>{ const out = new Uint8Array(n); for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    let v = on ? 0 : 1;
    for(let dy = -1; dy <= 1; dy++) for(let dx = -1; dx <= 1; dx++){
      const X = x + dx, Y = y + dy; const s = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : src[Y * w + X];
      if(on && s) v = 1; if(!on && !s) v = 0;
    }
    out[y * w + x] = v; } return out; };
  mask = grow(mask, true); mask = grow(mask, false); mask = grow(mask, false); mask = grow(mask, false);
  // The biggest piece of paper.
  const label = new Int32Array(n).fill(-1), stack = new Int32Array(n); let bestId = -1, bestSize = 0, id = 0;
  for(let i = 0; i < n; i++){
    if(!mask[i] || label[i] >= 0) continue;
    let top = 0, size = 0; stack[top++] = i; label[i] = id;
    while(top){
      const p = stack[--top]; size++; const x = p % w, y = (p / w) | 0;
      if(x > 0 && mask[p - 1] && label[p - 1] < 0){ label[p - 1] = id; stack[top++] = p - 1; }
      if(x < w - 1 && mask[p + 1] && label[p + 1] < 0){ label[p + 1] = id; stack[top++] = p + 1; }
      if(y > 0 && mask[p - w] && label[p - w] < 0){ label[p - w] = id; stack[top++] = p - w; }
      if(y < h - 1 && mask[p + w] && label[p + w] < 0){ label[p + w] = id; stack[top++] = p + w; }
    }
    if(size > bestSize){ bestSize = size; bestId = id; }
    id++;
  }
  if(bestSize < n * .12) return null;
  const pts = [];
  for(let y = 0; y < h; y++){
    let a = -1, b = -1;
    for(let x = 0; x < w; x++) if(label[y * w + x] === bestId){ if(a < 0) a = x; b = x; }
    if(a >= 0){ pts.push([a, y], [b + 1, y]); }
  }
  const hull = tpHull(pts), quad = tpQuad(hull);
  if(!quad) return null;
  const area = tpArea(quad);
  if(area < n * .15 || bestSize / area < .82) return null;
  // Put back what the shaving took off (three pixels) by pushing each corner out from the middle.
  const cx = quad.reduce((s, p)=>s + p[0], 0) / 4, cy = quad.reduce((s, p)=>s + p[1], 0) / 4;
  const out = tpOrder(quad.map(([x, y])=>{ const d = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / d * 3 * Math.SQRT2, y + (y - cy) / d * 3 * Math.SQRT2]; }));
  tpFold(out, score, w, h);
  // Every corner close to a right angle, or it is not a page.
  for(let i = 0; i < 4; i++){
    const a = out[(i + 3) % 4], b = out[i], c = out[(i + 1) % 4];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    if(Math.abs(cos) > .5) return null;
  }
  return out;
}
// An open book: the next page touches this one, so the paper runs off the photo on that side. The fold
// between them is a faint shadow line; it is looked for near the two ends of that side only, past the
// ends of the printed table, whose own border lines would look the same.
function tpFold(q, score, w, h){
  const at = (x, y)=>score[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))];
  const edge = 4, off = (x, y)=>x < edge || y < edge || x > w - 1 - edge || y > h - 1 - edge;
  const cx = q.reduce((s, p)=>s + p[0], 0) / 4, cy = q.reduce((s, p)=>s + p[1], 0) / 4;
  for(let i = 0; i < 4; i++){
    const a = q[i], b = q[(i + 1) % 4];
    const onBorder = (a[0] < edge && b[0] < edge) || (a[1] < edge && b[1] < edge) || (a[0] > w - 1 - edge && b[0] > w - 1 - edge) || (a[1] > h - 1 - edge && b[1] > h - 1 - edge);
    if(!onBorder) continue;
    const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey);
    let nx = -ey / el, ny = ex / el;
    if(nx * (cx - a[0]) + ny * (cy - a[1]) < 0){ nx = -nx; ny = -ny; }
    const across = Math.hypot(cx - a[0], cy - a[1]);
    const moves = [[.03, .15], [.85, .97]].map(([s0, s1])=>{
      const line = t=>{ let sum = 0, k = 0; for(let s = s0; s <= s1; s += .01){ const x = a[0] + ex * s + nx * t, y = a[1] + ey * s + ny * t; if(!off(x, y) || t > 0){ sum += at(x, y); k++; } } return k ? sum / k : 255; };
      const vals = []; for(let t = 0; t < across * .6; t++) vals.push(line(t));
      // The deepest narrow valley: darker than the paper on both sides of it.
      let best = -1, bestDip = 0;
      for(let t = 3; t < vals.length - 4; t++){
        const side = Math.min(Math.max(...vals.slice(Math.max(0, t - 6), t - 1)), Math.max(...vals.slice(t + 2, t + 7)));
        const dip = side - vals[t];
        if(dip > bestDip){ bestDip = dip; best = t; }
      }
      return bestDip >= 12 ? best : null;
    });
    if(moves[0] === null || moves[1] === null) continue;
    a[0] += nx * moves[0]; a[1] += ny * moves[0]; b[0] += nx * moves[1]; b[1] += ny * moves[1];
  }
}
// Which side the printed title band (the orange strip on the restaurant's sheets) is on: 0 top, 1 right, 2 bottom, 3 left.
function tpTitleSide(data, w, h){
  const band = .2, count = [0, 0, 0, 0];
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if(mx < 90 || mx - mn < mx * .3 || r !== mx || g < b) continue;   // warm, coloured: orange or red-brown print
    if(y < h * band) count[0]++; if(x > w * (1 - band)) count[1]++; if(y > h * (1 - band)) count[2]++; if(x < w * band) count[3]++;
  }
  const max = Math.max(...count), side = count.indexOf(max), rest = count.filter((_, i)=>i !== side);
  if(max < w * h * .004 || max < 2.5 * Math.max(...rest)) return null;
  return side;
}
async function tpStraighten(src){
  const bmp = await tpBitmap(src);
  const W = bmp.width, H = bmp.height;
  try{
    const k = 360 / Math.max(W, H), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
    const small = document.createElement('canvas'); small.width = w; small.height = h;
    const sg = small.getContext('2d', {willReadFrequently:true}); sg.drawImage(bmp.img || bmp, 0, 0, w, h);
    const corners = tpFindPage(sg.getImageData(0, 0, w, h).data, w, h);
    if(!corners) return null;
    const q = corners.map(([x, y])=>[Math.max(0, Math.min(W - 1, x / k)), Math.max(0, Math.min(H - 1, y / k))]);
    const len = (a, b)=>Math.hypot(a[0] - b[0], a[1] - b[1]);
    let ow = (len(q[0], q[1]) + len(q[3], q[2])) / 2, oh = (len(q[0], q[3]) + len(q[1], q[2])) / 2;
    const fit = Math.min(1, 2600 / Math.max(ow, oh)); ow = Math.round(ow * fit); oh = Math.round(oh * fit);
    // Already flat and filling the photo: nothing to do.
    const flat = q.every((p, i)=>len(p, [[0, 0], [W, 0], [W, H], [0, H]][i]) < Math.max(W, H) * .03);
    const H8 = tpHomography([[0, 0], [ow, 0], [ow, oh], [0, oh]], q);
    if(!H8) return null;
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const fg = full.getContext('2d', {willReadFrequently:true}); fg.drawImage(bmp.img || bmp, 0, 0);
    const sd = fg.getImageData(0, 0, W, H).data;
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    const og = out.getContext('2d'), img = og.createImageData(ow, oh), od = img.data;
    if(flat){ og.drawImage(full, 0, 0, ow, oh); }
    else{
      const [a, b, c, d, e, f, g, hh] = H8;
      for(let v = 0; v < oh; v++){
        if(v % 160 === 0) await tpYield();
        for(let u = 0; u < ow; u++){
          const z = g * u + hh * v + 1, x = (a * u + b * v + c) / z, y = (d * u + e * v + f) / z;
          const x0 = Math.max(0, Math.min(W - 2, x | 0)), y0 = Math.max(0, Math.min(H - 2, y | 0)), fx = x - x0, fy = y - y0;
          const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4, o = (v * ow + u) * 4;
          for(let ch = 0; ch < 3; ch++){
            const top = sd[i00 + ch] + (sd[i10 + ch] - sd[i00 + ch]) * fx, bot = sd[i01 + ch] + (sd[i11 + ch] - sd[i01 + ch]) * fx;
            od[o + ch] = top + (bot - top) * fy;
          }
          od[o + 3] = 255;
        }
      }
      og.putImageData(img, 0, 0);
    }
    // Turn it so the title is on top.
    const tk = 240 / Math.max(ow, oh), tw = Math.max(1, Math.round(ow * tk)), th = Math.max(1, Math.round(oh * tk));
    const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
    const tg = tc.getContext('2d', {willReadFrequently:true}); tg.drawImage(out, 0, 0, tw, th);
    const side = tpTitleSide(tg.getImageData(0, 0, tw, th).data, tw, th);
    let final = out;
    if(side){
      final = document.createElement('canvas');
      const turn = side === 2 ? Math.PI : side === 1 ? -Math.PI / 2 : Math.PI / 2;   // right side up: turn left; left side up: turn right
      final.width = side === 2 ? ow : oh; final.height = side === 2 ? oh : ow;
      const fg2 = final.getContext('2d'); fg2.translate(final.width / 2, final.height / 2); fg2.rotate(turn); fg2.drawImage(out, -ow / 2, -oh / 2);
    }
    if(flat && !side) return null;
    return await new Promise(done=>final.toBlob(done, 'image/jpeg', .88));
  }finally{ bmp.close?.(); }
}

/* Photos to the server. zone null: Rico reads each page's title and puts it with its zone. Answers the
   zones they went to (null for one Rico could not place). */
async function tpAdd(zone, files, account = state.account){
  if(!account) return [];
  const done = [];
  if(!zone) tp.sorting += files.length; else tp.adding.set(zone, (tp.adding.get(zone) || 0) + files.length);
  tp.repaintSheet?.();
  try{
    for(const file of files){
      let blob = null;
      try{ blob = await tpJpeg(file, 2600, .88); }catch(e){ console.error('page photo failed', e); }
      // Flat and upright on its own (Rozh, 2026-12-16); the photo as taken is kept if the page cannot be found.
      if(blob){ try{ blob = await tpStraighten(blob) || blob; }catch(e){ console.warn('straighten failed', e); } }
      // The photo store takes up to 3 MB a file.
      for(const [side, q] of [[2200, .82], [1800, .75]]) if(blob && blob.size > 2_900_000){ try{ blob = await tpJpeg(blob, side, q); }catch{ blob = null; } }
      if(state.account !== account) return done;
      if(!blob){ toast(t('tpPhotoFailed'), 'error'); continue; }
      const body = zone ? {photo:await tpB64(blob), zone} : {photo:await tpB64(blob), auto:true, zones:tpZones()};
      const res = await api('transfers/pages', {method:'POST', quiet:true, timeout:zone ? 60000 : 150000, body});
      if(state.account !== account) return done;
      if(!res.ok || !Array.isArray(res.data?.pages)){ toast(t(res.data?.error === 'pages_full' ? 'tpFull' : 'tpSaveFailed'), 'error'); if(res.data?.error === 'pages_full') break; continue; }
      done.push(res.data.zone || null);
      tpSetPages(res.data.pages, account);
    }
  }finally{
    if(!zone) tp.sorting = Math.max(0, tp.sorting - files.length);
    else{ const n = (tp.adding.get(zone) || 0) - files.length; if(n > 0) tp.adding.set(zone, n); else tp.adding.delete(zone); }
    tp.repaintSheet?.();
  }
  if(!done.length) return done;
  if(zone){
    // Quick one after another (Rozh, 2026-12-16): the next zone without a page is ready for its photo.
    const zones = tpZones(), from = zones.indexOf(zone);
    tp.next = zones.slice(from + 1).concat(zones.slice(0, from)).find(z=>!tpFor(z).length) || null;
    if(tf?.data && tfFind(tf.id)?.to === zone){ tp.hidden = false; tp.small = false; tp.zone = zone; tp.index = tpFor(zone).length - 1; tfPaperSync(true); }
    else if(!tp.repaintSheet) toast(t('tpAddedFor')(zone), 'ok');
  }else{
    const placed = done.filter(Boolean).length, left = done.length - placed;
    toast(left ? t('tpSortedSome')(placed, left) : t('tpSortedAll')(placed), left ? 'warn' : 'ok');
  }
  tp.repaintSheet?.(true);
  return done;
}
async function tpRemove(p){
  if(tp.removing.has(p.id) || !tpMine().includes(p)) return;
  tp.removing.add(p.id); tp.reading.get(p.id)?.abort();
  // It leaves the screen on the tap; the list keeps the page that was showing in front.
  const account = state.account, at = tp.pages.indexOf(p);
  const swap = pages=>{
    const current = tpFor(tp.zone)[tp.index]?.id;
    pages();
    const list = tpFor(tp.zone), i = list.findIndex(x=>x.id === current);
    tp.index = Math.max(0, i >= 0 ? i : Math.min(tp.index, list.length - 1));
    tfPaperSync(true); tp.repaintSheet?.(true);
  };
  swap(()=>{ tp.pages = tp.pages.filter(x=>x.id !== p.id); });
  const res = await api('transfers/pages/' + p.id, {method:'DELETE', quiet:true});
  tp.removing.delete(p.id);
  if(account !== state.account) return;
  if(!res.ok || !Array.isArray(res.data?.pages)){
    swap(()=>{ if(!tp.pages.some(x=>x.id === p.id)) tp.pages.splice(Math.min(at, tp.pages.length), 0, p); });
    return toast(t('tpSaveFailed'), 'error');
  }
  swap(()=>tpSetPages(res.data.pages));
}
async function tpMove(p, zone){
  const res = await api('transfers/pages/' + p.id, {method:'PATCH', quiet:true, body:{zone}});
  if(!res.ok || !Array.isArray(res.data?.pages)) return toast(t('tpSaveFailed'), 'error');
  tpSetPages(res.data.pages);
}
/* One zone: straight to the camera on a phone. All at once (zone null): pick from the photos, Rico sorts them. */
function tpPickFiles(zone, button){
  const account = state.account;
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.multiple = !zone; input.hidden = true;
  if(zone && matchMedia('(pointer:coarse)').matches) input.setAttribute('capture', 'environment');
  // Kept in the page until a photo is picked: the iPhone app can drop a picker whose input is not in the page.
  document.body.appendChild(input);
  const done = ()=>setTimeout(()=>input.remove(), 0);
  input.oncancel = done;
  input.onchange = async()=>{
    done();
    if(!input.files?.length) return;
    button.disabled = true; button.setAttribute('aria-busy','true');
    try{ await tpAdd(zone, [...input.files].slice(0, 20), account); }
    finally{ if(button.isConnected){ button.disabled = false; button.removeAttribute('aria-busy'); } }
  };
  input.click();
}
function tpZones(){ return TF().zonesOf(tf.data.catalog).filter(z=>z !== 'Main Storage'); }
const TP_CAMERA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
/* The zones as tiles, in the restaurant's order, each with its page (Rozh, 2026-12-16). After a photo the
   next zone without a page is marked, so the pages can be taken one after another. */
function openTransferPages(){
  if(!tf?.data) return;
  const active = tfFind(tf.id)?.to;
  tp.hidden = false; tp.small = false; tfPaperSync();
  if(!tp.ready) Promise.resolve(tpLoad()).then(()=>tp.repaintSheet?.());
  const paint = ()=>{
    const zones = tpZones(), have = zones.filter(z=>tpFor(z).length).length;
    const loose = tpMine().filter(p=>!p.zone || !zones.includes(p.zone));
    const tile = z=>{
      const list = tpFor(z), last = list[list.length - 1], adding = tp.adding.get(z) || 0;
      const cls = ['tp-tile', list.length ? 'has' : '', z === active ? 'current' : '', z === tp.next ? 'next' : '', adding ? 'busy' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}" data-zone="${esc(z)}">
        <button type="button" class="tp-tile-pic" ${last ? `data-tp-view="${esc(last.id)}"` : `data-tp-add="${esc(z)}"`} aria-label="${esc(last ? t('tpPhotoOf')(z) : t('tpAddFor')(z))}">
          ${last ? `<img src="${esc(tpUrl(last))}" alt="" draggable="false" loading="lazy">` : TP_CAMERA}${adding ? '<span class="tp-spin" aria-hidden="true"></span>' : ''}
          ${list.length > 1 ? `<span class="tp-tile-n">${list.length}</span>` : ''}</button>
        <div class="tp-tile-foot"><span><b dir="auto">${esc(z)}</b><small>${esc(adding ? t('tpAdding') : z === tp.next ? t('tpNextZone') : list.length ? t('tpPages')(list.length) : t('tpNoPage'))}</small></span>
          ${list.length ? `<button type="button" class="tp-tile-btn" data-tp-add="${esc(z)}" aria-label="${esc(t('tpAddFor')(z))}">${ICON_PLUS}</button><button type="button" class="tp-tile-btn" data-tp-del="${esc(last.id)}" aria-label="${esc(t('tpRemove'))}">${TP_ICONS.x}</button>` : ''}</div>
      </div>`;
    };
    return `<div class="tp-top"><div class="tp-progress"><b>${esc(t('tpZonesDone')(have, zones.length))}</b><i style="--p:${zones.length ? have / zones.length : 0}"></i></div>
        <button type="button" class="btn btn-primary tp-bulk" data-tp-bulk ${tp.sorting ? 'disabled' : ''}>${ICON_SPARKLE}<span>${esc(tp.sorting ? t('tpSorting')(tp.sorting) : t('tpBulk'))}</span></button></div>
      <p class="tp-bulk-note">${esc(t('tpBulkNote'))}</p>
      ${loose.length ? `<div class="tp-loose"><b>${esc(t('tpLoose'))}</b>${loose.map(p=>`<div class="tp-loose-row"><button type="button" class="tp-loose-pic" data-tp-view="${esc(p.id)}"><img src="${esc(tpUrl(p))}" alt="" loading="lazy"></button>
        <span><small dir="auto">${esc(p.title || t('tpNoTitle'))}</small><select data-tp-move="${esc(p.id)}" aria-label="${esc(t('tpPickZone'))}"><option value="">${esc(t('tpPickZone'))}</option>${zones.map(z=>`<option>${esc(z)}</option>`).join('')}</select></span>
        <button type="button" class="tp-tile-btn" data-tp-del="${esc(p.id)}" aria-label="${esc(t('tpRemove'))}">${TP_ICONS.x}</button></div>`).join('')}</div>` : ''}
      <div class="tp-tiles">${zones.map(tile).join('')}</div>`;
  };
  const {el, close} = openKitchenSheet('tp-sheet', `<header class="tp-heading"><div class="sel-title">${esc(t('tpTitle'))}</div>
    <button type="button" class="tp-btn" data-tp-close aria-label="${esc(t('olClose'))}">${TP_ICONS.x}</button></header>
    <p class="notif-sub">${esc(t('tpIntro'))}</p><div class="tp-zones">${paint()}</div>
    <button type="button" class="tp-preview" hidden aria-label="${esc(t('olClose'))}"><img alt=""></button>`, t('tpTitle'), {returnFocus:document.querySelector('[data-tp-open]')});
  const preview = el.querySelector('.tp-preview');
  preview.onclick = ()=>{ preview.hidden = true; preview.querySelector('img').removeAttribute('src'); };
  el.querySelector('[data-tp-close]').onclick = ()=>close();
  const box = el.querySelector('.tp-zones');
  box.onchange = e=>{ const sel = e.target.closest('[data-tp-move]'); const p = sel && tpMine().find(x=>x.id === sel.dataset.tpMove); if(p && sel.value) tpMove(p, sel.value); };
  box.onclick = async e=>{
    const b = e.target.closest('button');
    if(!b) return;
    if(b.hasAttribute('data-tp-bulk')) return tpPickFiles(null, b);
    if(b.dataset.tpAdd) return tpPickFiles(b.dataset.tpAdd, b);
    const p = tpMine().find(x=>x.id === (b.dataset.tpDel || b.dataset.tpView));
    if(!p) return;
    if(b.dataset.tpDel){
      if(await showConfirm(esc(t('tpPhotoOf')(p.zone || t('tpLoose'))), {title:t('tpRemove'), okLabel:t('tpRemove'), anchor:b})) await tpRemove(p);
    }else if(tfFind(tf.id)?.to === p.zone && !matchMedia('(max-width:699px)').matches){
      tp.zone = p.zone; tp.index = tpFor(p.zone).indexOf(p); tp.small = tp.hidden = false;
      close(); tfPaperSync(true);
    }else{
      preview.querySelector('img').src = tpUrl(p); preview.hidden = false; preview.focus();
    }
  };
  tp.repaintSheet = (scroll = false)=>{
    if(!el.isConnected){ tp.repaintSheet = null; return; }
    box.innerHTML = paint();
    if(scroll && tp.next) box.querySelector(`.tp-tile.next`)?.scrollIntoView({block:'nearest', behavior:reducedMotion() ? 'auto' : 'smooth'});
  };
}
/* ---------- The page beside the form ---------- */
const tpWide = ()=>matchMedia('(min-width:1000px)').matches;
function tpEl(){
  let el = document.getElementById('tfPaper');
  if(el) return el;
  el = document.createElement('aside');
  el.id = 'tfPaper'; el.className = 'tp-dock'; el.hidden = true;
  el.setAttribute('aria-label', t('tpTitle'));
  document.body.appendChild(el);
  return el;
}
/* Called after every screen draw: shows, hides or updates the page for the zone being transferred to. */
function tfPaperSync(force = false){
  const el = document.getElementById('tfPaper');
  const r = state.view === 'transfers' && tf?.data && tf.page === 'edit' ? tfFind(tf.id) : null;
  if(state.account && r && (!tp.ready || tp.account !== state.account)){ tpLoad(); }
  tpPaintStrip(r);
  // Not on a phone (Rozh, 2026-12-16): the screen is too small for the page and the form together.
  if(matchMedia('(max-width:699px)').matches){
    document.documentElement.classList.remove('tp-on', 'tp-on-phone');
    if(el){ el.hidden = true; el.dataset.page = ''; }
    return;
  }
  const zone = r?.to || '';
  if(zone && zone !== tp.zone){ tp.hidden = tp.small = false; tp.zone = zone; tp.index = 0; force = true; }
  const list = zone ? tpFor(zone) : [];
  const on = !!(r && list.length && !tp.hidden);
  document.documentElement.classList.toggle('tp-on', on && tpWide() && !tp.small);
  document.documentElement.classList.toggle('tp-on-phone', on && !tpWide());
  if(force) tp.repaintSheet?.();
  if(!on){ tp.observer?.disconnect(); if(el){ el.hidden = true; el.dataset.page = ""; } tpUpdateButton(r); return; }
  const dock = tpEl();

  tp.index = Math.min(tp.index, list.length - 1);
  const page = list[tp.index];
  dock.hidden = false;
  dock.classList.toggle('small', tp.small);
  if(force || dock.dataset.page !== page.id || dock.dataset.lang !== state.lang){ tpDraw(dock, page, list, r); }
  else tpPaintRead(dock, page, r);
  tpUpdateButton(r);
}
/* The strip under Storages (Rozh, 2026-12-16: a better place and look for Written pages): the zone's page
   as a small picture, how many zones have one, and one tap opens them all. */
function tpStripInner(r){
  const zones = tf?.data ? tpZones() : [], have = zones.filter(z=>tpFor(z).length).length;
  const list = r?.to ? tpFor(r.to) : [], last = list[list.length - 1];
  return `<span class="tp-strip-pic">${last ? `<img src="${esc(tpUrl(last))}" alt="" draggable="false">` : ICON_PAGE_PHOTO}</span>
    <span class="tp-strip-text"><b>${esc(t('tpTitle'))}</b><small dir="auto">${esc([r?.to ? (list.length ? r.to : t('tpNoneFor')(r.to)) : '', t('tpZonesShort')(have, zones.length)].filter(Boolean).join(' · '))}</small></span>
    <span class="tp-strip-go">${esc(t(list.length ? 'tpOpen' : 'tpAdd'))}</span>`;
}
function tpPaintStrip(r){
  const b = document.querySelector('.tp-strip[data-tp-open]');
  if(!b) return;
  const html = tpStripInner(r);
  if(b.dataset.html !== html){ b.innerHTML = html; b.dataset.html = html; }
}
function tpUpdateButton(r){
  const b = document.querySelector('[data-tp-open]');
  if(!b) return;
  const n = r?.to ? tpFor(r.to).length : 0;
  b.classList.toggle('has', n > 0);
}
const TP_ICONS = {
  minus:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  plus:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  fit:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  rotate:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  down:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  up:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
  x:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
function tpDraw(dock, page, list, r){
  dock.dataset.page = page.id; dock.dataset.lang = state.lang;
  const btn = (k, label, attr)=>`<button type="button" class="tp-btn" ${attr} aria-label="${esc(label)}" title="${esc(label)}">${TP_ICONS[k]}</button>`;
  dock.innerHTML = `<header class="tp-head">
      <button type="button" class="tp-title" data-tp-small aria-expanded="${!tp.small}"><b dir="auto">${esc(page.zone)}</b><small>${esc(list.length > 1 ? t('tpPageOf')(tp.index + 1, list.length) : t('tpWritten'))}</small>${tp.small ? TP_ICONS.up : TP_ICONS.down}</button>
      <span class="tp-tools">${list.length > 1 ? `${btn('up', t('tpPrev'), 'data-tp-prev')}${btn('down', t('tpNext'), 'data-tp-next')}` : ''}${btn('rotate', t('tpRotate'), 'data-tp-rotate')}${btn('x', t('tpHide'), 'data-tp-hide')}</span>
    </header>
    <div class="tp-stage" tabindex="0" aria-label="${esc(t('tpStage'))}"><img src="${esc(tpUrl(page))}" alt="${esc(t('tpPhotoOf')(page.zone))}" draggable="false"></div>
    <div class="tp-zoom">${btn('minus', t('tpZoomOut'), 'data-tp-z="-1"')}${btn('fit', t('tpFit'), 'data-tp-fit')}${btn('plus', t('tpZoomIn'), 'data-tp-z="1"')}
      <button type="button" class="btn btn-ghost tp-read" data-tp-read>${ICON_SPARKLE}<span></span></button></div>
    <div class="tp-found" aria-live="polite"></div>`;
  const stage = dock.querySelector('.tp-stage'), img = stage.querySelector('img');
  const pan = tpPanZoom(stage, img, page);
  dock.querySelector('[data-tp-small]').onclick = ()=>{ tp.small = !tp.small; tfPaperSync(true); };
  dock.querySelector('[data-tp-hide]').onclick = ()=>{ tp.hidden = true; tfPaperSync(); toast(t('tpHidden'), 'ok'); };
  dock.querySelector('[data-tp-rotate]').onclick = ()=>tpRotate(page);
  dock.querySelector('[data-tp-prev]')?.addEventListener('click', ()=>{ tp.index = (tp.index - 1 + list.length) % list.length; tfPaperSync(true); });
  dock.querySelector('[data-tp-next]')?.addEventListener('click', ()=>{ tp.index = (tp.index + 1) % list.length; tfPaperSync(true); });
  dock.querySelectorAll('[data-tp-z]').forEach(b=>b.onclick = ()=>pan.zoomBy(+b.dataset.tpZ > 0 ? 1.4 : 1 / 1.4));
  dock.querySelector('[data-tp-fit]').onclick = ()=>pan.fit();
  dock.querySelector('[data-tp-read]').onclick = ()=>tpRead(page);
  tpPaintRead(dock, page, r);
}

/* Move and zoom: drag, pinch, the wheel or trackpad (pinch or Ctrl zooms, two fingers move), double tap,
   and the keyboard (+ - 0 and the arrows). Where each page was left is kept while the app is open. */
function tpPanZoom(stage, img, page){
  let v = tp.view.get(page.id) || null;
  const box = ()=>stage.getBoundingClientRect();
  const fitScale = ()=>{ const b = box(); return Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight) || 1; };
  const apply = ()=>{ img.style.transform = `translate3d(${v.x}px,${v.y}px,0) scale(${v.s})`; tp.view.set(page.id, v); };
  // Never smaller than the whole page (Rozh, 2026-12-16: "lock zooming out"): a side that fits stays in the
  // middle, a side bigger than the window can move only until its edge reaches the window's edge.
  const clamp = ()=>{
    const b = box(), w = img.naturalWidth * v.s, h = img.naturalHeight * v.s;
    v.x = w <= b.width ? (b.width - w) / 2 : Math.min(0, Math.max(b.width - w, v.x));
    v.y = h <= b.height ? (b.height - h) / 2 : Math.min(0, Math.max(b.height - h, v.y));
  };
  const fit = ()=>{ const b = box(); if(!img.naturalWidth || !b.width || !b.height) return; const s = fitScale(); v = {s, fitted:true, x:(b.width - img.naturalWidth * s) / 2, y:(b.height - img.naturalHeight * s) / 2}; apply(); };
  const zoomAt = (k, cx, cy)=>{
    if(!v) return;
    const min = fitScale(), max = fitScale() * 8, s = Math.min(max, Math.max(min, v.s * k)); k = s / v.s;
    v = {s, fitted:s <= min * 1.001, x:cx - (cx - v.x) * k, y:cy - (cy - v.y) * k}; clamp(); apply();
  };
  const zoomBy = k=>{ const b = box(); zoomAt(k, b.width / 2, b.height / 2); };
  const ready = ()=>{
    if(!img.isConnected || !img.naturalWidth || !box().width) return;
    if(!v || v.fitted) fit(); else { clamp(); apply(); }
  };
  tp.observer?.disconnect();
  tp.observer = new ResizeObserver(ready);
  tp.observer.observe(stage);
  if(img.complete && img.naturalWidth) ready(); else img.onload = ready;
  const pts = new Map(); let last = null, lastTap = 0;
  stage.addEventListener('pointerdown', e=>{
    if(!v) return;
    stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x:e.clientX, y:e.clientY}); last = null;
    stage.classList.add('grab');
    if(pts.size === 1 && e.pointerType !== 'mouse'){
      const now = Date.now();
      if(now - lastTap < 300){ const b = box(); zoomAt(v.s > fitScale() * 1.6 ? fitScale() / v.s : 2.5, e.clientX - b.left, e.clientY - b.top); }
      lastTap = now;
    }
  });
  stage.addEventListener('pointermove', e=>{
    if(!pts.has(e.pointerId) || !v) return;
    pts.set(e.pointerId, {x:e.clientX, y:e.clientY});
    const b = box(), list = [...pts.values()];
    const mid = list.reduce((m, p)=>({x:m.x + p.x / list.length, y:m.y + p.y / list.length}), {x:0, y:0});
    const dist = list.length > 1 ? Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) : 0;
    if(last && last.n === list.length){
      v.x += mid.x - last.x; v.y += mid.y - last.y;
      if(dist && last.d) zoomAt(dist / last.d, mid.x - b.left, mid.y - b.top);
      else { clamp(); apply(); }
    }
    last = {x:mid.x, y:mid.y, d:dist, n:list.length};
  });
  const up = e=>{ pts.delete(e.pointerId); last = null; if(!pts.size) stage.classList.remove('grab'); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', e=>{ if(!v) return; const b = box(); zoomAt(v.s > fitScale() * 1.6 ? fitScale() / v.s : 2.5, e.clientX - b.left, e.clientY - b.top); });
  stage.addEventListener('wheel', e=>{
    e.preventDefault(); if(!v) return;
    const b = box();
    if(e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * .01), e.clientX - b.left, e.clientY - b.top);
    else { v.x -= e.deltaX; v.y -= e.deltaY; clamp(); apply(); }
  }, {passive:false});
  stage.addEventListener('keydown', e=>{
    if(!v) return;
    const step = 60, k = e.key;
    if(k === '+' || k === '=') zoomBy(1.4); else if(k === '-') zoomBy(1 / 1.4); else if(k === '0') fit();
    else if(k.startsWith('Arrow')){ v.x += k === 'ArrowLeft' ? step : k === 'ArrowRight' ? -step : 0; v.y += k === 'ArrowUp' ? step : k === 'ArrowDown' ? -step : 0; clamp(); apply(); }
    else return;
    e.preventDefault();
  });
  return {fit, zoomBy};
}

/* ---------- Rico reads the page ---------- */
async function tpRead(page){
  if(tp.reading.has(page.id)){ tp.reading.get(page.id)?.abort(); return; }
  if(tp.removing.has(page.id) || !tpMine().includes(page)) return;
  if(appOffline()){ toast(t('olOffline'), 'warn'); return; }
  const r = tfFind(tf.id);
  const items = TF().itemsIn(tf.data.catalog, r?.from || 'Main Storage').map(i=>i.name).slice(0, 800);
  const controller = new AbortController(), {signal} = controller;
  tp.reading.set(page.id, controller); tfPaperSync();
  try{
    // The page is already on the server: only the item names go. The server can try three readers.
    const res = await api(`transfers/pages/${page.id}/read`, {method:'POST', signal, timeout:190000, quiet:true, body:{zone:page.zone, items}});
    if(signal.aborted || tp.removing.has(page.id) || !tpMine().includes(page)) return;
    if(!res.ok || !Array.isArray(res.data?.read?.rows)){ toast(t(res.data?.error === 'ai_off' ? 'tpReadOff' : 'tpReadFailed'), 'error'); return; }
    page.read = res.data.read;
    if(!page.read.rows.length) toast(t('tpReadNone'), 'warn');
  }catch(e){ console.error('read page failed', e); toast(t('tpReadFailed'), 'error'); }
  finally{ tp.reading.delete(page.id); tfPaperSync(); }
}
/* The rows read from the page: the ones already in this transfer are ticked, the next one waits on top. */
function tpPaintRead(dock, page, r){
  const btn = dock.querySelector('[data-tp-read]'), out = dock.querySelector('.tp-found');
  if(!btn || !out) return;
  const busy = tp.reading.has(page.id);
  btn.disabled = busy && !tp.reading.get(page.id);
  dock.querySelector('[data-tp-rotate]').disabled = busy;
  btn.querySelector('span').textContent = busy ? t('cancel') : page.read ? t('tpReadAgain') : t('tpRead');
  if(busy || !page.read?.rows?.length){ out.innerHTML = busy ? `<p class="tp-note" role="status"><span class="rico-shimmer">${esc(t('tpReadingHint'))}</span></p>` : `<p class="tp-note">${esc(t(page.read ? 'tpReadNone' : 'tpReadHint'))}</p>`; return; }
  const remaining = (r?.lines || []).filter(l=>l.item && Number(l.qty)>0);
  const rows = page.read.rows.map((row, i)=>{
    const index = remaining.findIndex(l=>l.item === row.item && Number(l.qty) === Number(row.qty) &&
      (!row.unit || String(l.unit).toLowerCase() === row.unit.toLowerCase()));
    if(index >= 0) remaining.splice(index, 1);
    return {...row, i, done:index >= 0};
  });
  const next = rows.find(x=>x.item && !x.done);
  const text = x=>[x.item, x.qty != null ? tfQty(x.qty) : '', x.unit || ''].filter(Boolean).join(' ');
  out.innerHTML = `${next ? `<div class="tp-next"><span><small>${esc(t('tpNextUp'))}</small><bdi>${esc(text(next))}</bdi></span><button type="button" class="btn btn-primary" data-tp-use="${next.i}">${esc(t('tpUse'))}</button></div>`
      : `<p class="tp-note">${esc(t(rows.every(x=>x.done) ? 'tpAllDone' : 'tpReview'))}</p>`}
    <ul class="tp-rows">${rows.map(x=>`<li class="${x.done ? 'done' : ''}${x.item ? '' : ' unsure'}"><button type="button" data-tp-use="${x.i}" ${x.item && !x.done ? '' : 'disabled'}>
      <bdi class="tp-written" dir="auto">${esc(x.written || '')}</bdi><bdi class="tp-match">${esc(x.item ? text(x) : t('tpNoMatch'))}</bdi>${x.done ? ICON_CHECK : ''}</button></li>`).join('')}</ul>
    <small class="tp-note">${esc(t('tpGuessNote'))}</small>`;
  out.querySelectorAll('[data-tp-use]').forEach(b=>b.onclick = ()=>{
    const row = rows[+b.dataset.tpUse]; if(!row?.item) return;
    const entry = document.getElementById('tfSmartEntry');
    if(!tf.smartMode){ toast(t('tpSmartOnly'), 'warn'); return; }
    if(!entry || entry.disabled){ toast(t(tfSession() ? 'tpPickFirst' : 'tfStartFirst'), 'warn'); return; }
    if(!tpWide()){ tp.small = true; tfPaperSync(true); }
    entry.value = text(row) + (row.qty != null ? '' : ' ');
    entry.dispatchEvent(new Event('input', {bubbles:true}));
    entry.focus({preventScroll:true});
    rrReveal(entry);
    entry.setSelectionRange(entry.value.length, entry.value.length);
  });
}
addEventListener('resize', ()=>{ if(document.getElementById('tfPaper')) tfPaperSync(); });

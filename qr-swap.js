/* Swap orders by QR code (Rozh, 2026-12-21: "instead of links u can just scan a QR code to exchange orders
   between staff", her favourite of the ideas she found). The button sits next to the profile in the top bar.
   "My code" turns the basket into a 24-hour order link (the same app_order_links row as Share as link) and
   draws it as a dotted QR code: round corner eyes, the Ricotta bowl in the middle, dots that light up green
   around the pointer or finger, and a green ripple from the middle each time a new code arrives. "Scan" reads
   another person's code with the camera and opens it in the basket. Both use the bundled ZXing library. */

const QS_LIB = 'vendor/zxing-0.23.0.min.js';
let qsLibLoad = null;
function qsLib(){
  if(window.ZXing) return Promise.resolve(window.ZXing);
  qsLibLoad ||= new Promise((resolve, reject)=>{
    const old = document.querySelector(`script[src="${QS_LIB}"]`);
    const script = old || document.createElement('script');
    const done = ()=>window.ZXing ? resolve(window.ZXing) : reject(Error('zxing'));
    script.addEventListener('load', done, {once:true});
    script.addEventListener('error', ()=>{ qsLibLoad = null; script.remove(); reject(Error('zxing')); }, {once:true});
    if(!old){ script.src = QS_LIB; document.head.appendChild(script); }
  });
  return qsLibLoad;
}

const ICON_QR = `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="2"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="2"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="2"/><path d="M14 14h.01M17.2 14h.01M20.4 14h.01M14 17.2h.01M17.2 17.2h.01M14 20.4h.01M17.2 20.4h.01M20.4 20.4h.01M20.4 17.2h.01" stroke-width="2.4"/></svg>`;

function qrSwapButtonHtml(){
  return `<button type="button" class="qs-top" id="qrSwapBtn" aria-label="${esc(t('qsTitle'))}" title="${esc(t('qsTitle'))}" aria-haspopup="dialog">${ICON_QR}</button>`;
}

const qsMotion = ()=>!reducedMotion() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const qsMix = (a, b, k)=>Math.round(a + (b - a) * k);
const QS_WHITE = [236, 236, 238], QS_GREEN = [92, 226, 150];
const qsSmooth = x=>x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

/* The drawing: one canvas, every dark module a dot. The three finder patterns become rounded rings with a
   round centre, and the middle is cleared for the logo (level H leaves 30% for repair, the hole is ~4%). */
function qsCode(host, text, {dim = false} = {}){
  const Z = window.ZXing;
  const qr = Z.QRCodeEncoder.encode(text, Z.QRCodeDecoderErrorCorrectionLevel.H);
  const m = qr.getMatrix(), n = m.getWidth();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  host.querySelector('canvas')?.remove();
  host.prepend(canvas);
  host.classList.toggle('dim', dim);
  const mid = (n - 1) / 2, hole = n * 0.105;
  const finder = (x, y)=>(x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const dots = [];
  for(let y = 0; y < n; y++) for(let x = 0; x < n; x++){
    if(!m.get(x, y) || finder(x, y) || Math.hypot(x - mid, y - mid) < hole) continue;
    dots.push({x:x + .5, y:y + .5, v:0, d:Math.hypot(x - mid, y - mid) / (n / Math.SQRT2)});
  }
  const eyes = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5]].map(([x, y])=>({x, y, v:0, d:Math.hypot(x - n / 2, y - n / 2) / (n / Math.SQRT2)}));
  const st = {n, size:0, dpr:1, ptr:null, aim:null, born:qsMotion() && !dim ? performance.now() : 0, raf:0, alive:true};

  const fit = ()=>{
    const size = Math.round(host.clientWidth);
    if(!size) return;
    st.size = size; st.dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * st.dpr);
    canvas.style.width = canvas.style.height = size + 'px';
    kick();
  };
  const colour = v=>`rgb(${qsMix(QS_WHITE[0], QS_GREEN[0], v)},${qsMix(QS_WHITE[1], QS_GREEN[1], v)},${qsMix(QS_WHITE[2], QS_GREEN[2], v)})`;
  const RIPPLE = 1150;                                            // ms for the green to reach the far corners
  const draw = now=>{
    st.raf = 0;
    if(!st.alive || !canvas.isConnected) return;
    const S = st.size, c = S / n, R = S * .3;
    if(st.aim){                                                   // the glow trails the pointer a little
      st.ptr ||= {...st.aim};
      st.ptr.x += (st.aim.x - st.ptr.x) * .22; st.ptr.y += (st.aim.y - st.ptr.y) * .22;
    }
    const age = st.born ? (now - st.born) / RIPPLE : 2;
    const front = 1 - Math.pow(1 - Math.min(1, age), 3);          // ease out
    const fade = age < 1 ? 1 : Math.max(0, 1 - (age - 1) / .55);
    let busy = age < 1.6;
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);
    // A soft green light under the dots: around the pointer, and across the card while the ripple runs.
    if(st.ptr && st.aim){
      const g = ctx.createRadialGradient(st.ptr.x, st.ptr.y, 0, st.ptr.x, st.ptr.y, R * 1.15);
      g.addColorStop(0, 'rgba(60,203,127,.20)'); g.addColorStop(1, 'rgba(60,203,127,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    }
    if(age < 1.6){
      const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * .75 * Math.max(.05, front));
      g.addColorStop(0, `rgba(60,203,127,${.16 * fade})`); g.addColorStop(1, 'rgba(60,203,127,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    }
    const target = p=>{
      let v = 0, grow = 1;
      if(st.ptr && st.aim) v = qsSmooth(1 - Math.hypot(p.x * c - st.ptr.x, p.y * c - st.ptr.y) / R);
      if(age < 1.6){
        const behind = front - p.d;
        grow = qsSmooth(behind * 9 + .15);
        v = Math.max(v, behind >= 0 ? Math.exp(-behind * 2.6) * fade : 0);
      }
      return [v, grow];
    };
    const step = (p, v)=>{ p.v += (v - p.v) * .2; if(Math.abs(v - p.v) > .004) busy = true; };
    for(const p of dots){
      const [v, grow] = target(p);
      step(p, v);
      const r = c * .37 * grow * (1 + p.v * .08);
      if(r <= .05) continue;
      ctx.fillStyle = colour(p.v);
      ctx.beginPath(); ctx.arc(p.x * c, p.y * c, r, 0, Math.PI * 2); ctx.fill();
    }
    for(const e of eyes){
      const [v, grow] = target(e);
      step(e, v);
      const k = Math.max(.001, grow), x = e.x * c, y = e.y * c;
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
      ctx.strokeStyle = ctx.fillStyle = colour(e.v);
      ctx.lineWidth = c * 1.05;
      const h = c * 3;                                            // ring on the 6-module centre line
      ctx.beginPath(); ctx.roundRect(-h, -h, h * 2, h * 2, c * 1.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, c * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if(busy || st.aim) kick();
  };
  const kick = ()=>{ if(!st.raf && st.alive) st.raf = requestAnimationFrame(draw); };
  const at = e=>{ const r = canvas.getBoundingClientRect(); return {x:e.clientX - r.left, y:e.clientY - r.top}; };
  if(qsMotion() && !dim){
    canvas.onpointermove = canvas.onpointerdown = e=>{ st.aim = at(e); kick(); };
    canvas.onpointerleave = canvas.onpointerup = canvas.onpointercancel = e=>{
      if(e.type === 'pointerup' && e.pointerType === 'mouse') return;
      st.aim = null; st.ptr = null; kick();
    };
  }
  const ro = new ResizeObserver(fit); ro.observe(host);
  fit();
  return {stop(){ st.alive = false; ro.disconnect(); if(st.raf) cancelAnimationFrame(st.raf); }};
}

function qsOrderUrl(id){
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('order', orderCode(id));
  return url.href;
}

async function openQrSwap(opener){
  const account = state.account;
  if(!account || !canOpen('order')) return;
  const tabs = `<div class="qs-seg" role="tablist"><i aria-hidden="true"></i>
    <button type="button" role="tab" data-qs-tab="show" aria-selected="true">${esc(t('qsMine'))}</button>
    <button type="button" role="tab" data-qs-tab="scan" aria-selected="false">${esc(t('qsScan'))}</button></div>`;
  const {el, close} = openKitchenSheet('qs-sheet', `
    <h2 class="qs-title">${esc(t('qsTitle'))}</h2>
    ${tabs}
    <div class="qs-pane" data-qs-pane="show">
      <div class="qs-card"><div class="qs-code"><span class="qs-logo" aria-hidden="true">${ICON_FOOD}</span><p class="qs-empty" hidden></p></div></div>
      <p class="qs-meta" role="status" aria-live="polite"></p>
      <div class="qs-actions"><button type="button" class="btn btn-ghost" data-qs-new>${esc(t('qsNew'))}</button><button type="button" class="btn btn-ghost" data-qs-link>${esc(t('olShare'))}</button></div>
    </div>
    <div class="qs-pane" data-qs-pane="scan" hidden>
      <div class="qs-cam"><video playsinline muted></video><span class="qs-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></span><p class="qs-cam-msg"></p></div>
      <p class="qs-meta">${esc(t('qsScanHint'))}</p>
    </div>`, t('qsTitle'), {returnFocus:opener});
  const live = ()=>el.isConnected && state.account === account;
  const meta = el.querySelector('[data-qs-pane="show"] .qs-meta');
  const host = el.querySelector('.qs-code'), empty = el.querySelector('.qs-empty');
  const newBtn = el.querySelector('[data-qs-new]'), linkBtn = el.querySelector('[data-qs-link]');
  let code = null, cam = null;

  const makeCode = async ()=>{
    code?.stop(); code = null;
    const lines = orderLinkLines(false);
    newBtn.disabled = linkBtn.disabled = !lines.length;
    try{ await qsLib(); }catch{ meta.textContent = t('qsNoLib'); return; }
    if(!live()) return;
    if(!lines.length){
      empty.hidden = false; empty.textContent = t('qsEmpty');
      code = qsCode(host, location.origin + location.pathname, {dim:true});
      meta.textContent = '';
      return;
    }
    empty.hidden = true;
    if(appOffline()){ meta.textContent = t('olOffline'); return; }
    meta.textContent = t('loading');
    newBtn.disabled = true;
    const r = await api('order-links', {method:'POST', body:{lines}});
    if(!live()) return;
    newBtn.disabled = false;
    if(!r.ok || !OL_ID.test(r.data?.id || '')){
      meta.textContent = t(r.data?.error === 'not_orderable' ? 'olNotOrderable' : r.status === 429 ? 'pmTooMany' : 'olMakeFailed');
      return;
    }
    code = qsCode(host, qsOrderUrl(r.data.id));
    meta.textContent = t('olItems')(r.data.lines?.length || lines.length) + ' · ' + t('olWorksUntil')(olUntil(r.data.expiresAt));
  };

  const stopCam = ()=>{ if(!cam) return; cam.alive = false; clearTimeout(cam.timer); cam.stream?.getTracks().forEach(tr=>tr.stop()); cam = null; };
  const camMsg = el.querySelector('.qs-cam-msg');
  const startCam = async ()=>{
    stopCam();
    const me = cam = {alive:true};
    camMsg.textContent = '';
    let Z;
    try{ Z = await qsLib(); }catch{ camMsg.textContent = t('qsNoLib'); return; }
    try{ me.stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment', width:{ideal:1280}}, audio:false}); }
    catch{ if(me.alive) camMsg.textContent = t('qsNoCamera'); return; }
    if(!me.alive || !live()){ me.stream.getTracks().forEach(tr=>tr.stop()); return; }
    const video = el.querySelector('.qs-cam video');
    video.srcObject = me.stream;
    try{ await video.play(); }catch{}
    const reader = new Z.QRCodeReader(), cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently:true});
    const hints = new Map([[Z.DecodeHintType.TRY_HARDER, true]]);
    const read = gray=>{
      try{ return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(gray, cv.width, cv.height))), hints).getText(); }
      catch{ return null; }
    };
    const tick = ()=>{
      if(!me.alive || !live()) return;
      const w = video.videoWidth, h = video.videoHeight;
      if(w && h){
        const s = Math.min(1, 900 / Math.max(w, h));
        cv.width = Math.round(w * s); cv.height = Math.round(h * s);
        cx.drawImage(video, 0, 0, cv.width, cv.height);
        const px = cx.getImageData(0, 0, cv.width, cv.height).data, gray = new Uint8ClampedArray(cv.width * cv.height);
        for(let i = 0; i < gray.length; i++){ const p = i * 4; gray[i] = (px[p] + 2 * px[p + 1] + px[p + 2]) >>> 2; }
        // The code on screen is light on dark, so the inverted picture is tried as well.
        let text = read(gray);
        if(!text){ for(let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i]; text = read(gray); }
        if(text && found(text)) return;
      }
      me.timer = setTimeout(tick, 220);
    };
    tick();
  };
  const found = text=>{
    let id = null;
    try{
      const url = new URL(text);
      const v = orderId(url.searchParams.get('order'));
      if(url.origin === location.origin && OL_ID.test(v || '')) id = v.toLowerCase();
    }catch{}
    if(!id){ camMsg.textContent = t('qsNotOurs'); return false; }
    el.querySelector('.qs-cam').classList.add('got');
    stopCam();
    if(navigator.vibrate) navigator.vibrate(18);
    setTimeout(()=>{ close(); if(state.account === account && !olState.busy){ lset(OL_KEY, id); orderLinkOpen(); } }, qsMotion() ? 360 : 0);
    return true;
  };

  const seg = el.querySelector('.qs-seg');
  const show = which=>{
    seg.dataset.on = which;
    seg.querySelectorAll('[data-qs-tab]').forEach(b=>b.setAttribute('aria-selected', String(b.dataset.qsTab === which)));
    el.querySelectorAll('[data-qs-pane]').forEach(p=>{ p.hidden = p.dataset.qsPane !== which; });
    if(which === 'scan') startCam(); else stopCam();
  };
  seg.querySelectorAll('[data-qs-tab]').forEach(b=>b.onclick = ()=>show(b.dataset.qsTab));
  newBtn.onclick = makeCode;
  linkBtn.onclick = ()=>{ close(); shareOrderLink(document.getElementById('shareOrderLinkBtn') || linkBtn); };
  // Stops the camera and the drawing when the sheet goes, however it was closed.
  new MutationObserver((_, obs)=>{ if(!el.isConnected || el.classList.contains('leaving')){ stopCam(); code?.stop(); obs.disconnect(); } })
    .observe(document.body, {childList:true});
  const leaveWatch = setInterval(()=>{ if(!el.isConnected){ stopCam(); code?.stop(); clearInterval(leaveWatch); } }, 1000);
  makeCode();
}

document.addEventListener('click', e=>{
  const b = e.target.closest?.('#qrSwapBtn');
  if(b) openQrSwap(b);
});

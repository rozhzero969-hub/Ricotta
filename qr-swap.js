/* Swap orders by QR code (Rozh, 2026-12-21: "instead of links u can just scan a QR code to exchange orders
   between staff"; 2026-12-22: "make barcode full screen and make it fun to play with ... remove links when
   sharing orders only keep barcodes"). The button sits next to the profile in the top bar, and beside Send.
   "My code" keeps the basket on the server for 24 hours (an app_order_links row) and draws its code over the
   whole screen (qr-play.js). Share sends that code to WhatsApp or another app, as a picture or as a short link:
   the link opens qr.html, a web page with only the code on it, never the app. "Scan" reads another person's code with the camera or
   from a photo and opens it in the basket. Both use the bundled ZXing library. */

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
const QS_SHARE_IC = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M8 7.5L12 3.5l4 4M6 11.5H5a1 1 0 0 0-1 1V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-6.5a1 1 0 0 0-1-1h-1"/></svg>`;

function qrSwapButtonHtml(){
  return `<button type="button" class="qs-top" id="qrSwapBtn" aria-label="${esc(t('qsTitle'))}" title="${esc(t('qsTitle'))}" aria-haspopup="dialog">${ICON_QR}</button>`;
}

const qsMotion = ()=>!reducedMotion() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function qsOrderUrl(id){
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('order', orderCode(id));
  return url.href;
}

/* The web page that shows this code. As short as it can be (Rozh, 2026-12-22: a long link looks like a scam):
   the order's code, then three characters with when it ends (ten-minute steps) and the language. After the
   #, so it is never sent to a server. GitHub Pages opens qr.html for /qr. */
function qsShareUrl(id, expiresAt){
  const ends = Math.floor(Date.parse(expiresAt) / 600000) % 65536 * 4 + Math.max(0, ['en', 'ku', 'ar'].indexOf(state.lang));
  const tail = [12, 6, 0].map(b=>'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[ends >> b & 63]).join('');
  return new URL('qr', location.origin + location.pathname).href + '#' + orderCode(id) + tail;
}
/* The picture to send: the code on white, one short sentence and when it ends. */
async function qsPicture(id, title, note){
  await qsLib();
  const font = "Manrope, 'Noto Kufi Arabic', system-ui, sans-serif";
  try{ await Promise.all([document.fonts.load('700 56px Manrope', title), document.fonts.load("700 56px 'Noto Kufi Arabic'", title), document.fonts.load("500 36px 'Noto Kufi Arabic'", note), document.fonts.load('500 36px Manrope', note)]); }catch{}
  const cv = document.createElement('canvas'), W = cv.width = 1080, H = cv.height = 1300, cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
  window.qrCard(cx, qsOrderUrl(id), 130, 130, 820);
  cx.textAlign = 'center'; cx.direction = isRtl() ? 'rtl' : 'ltr';
  const line = (text, weight, size, y, colour)=>{
    do cx.font = `${weight} ${size}px ${font}`; while(cx.measureText(text).width > W - 160 && --size > 24);
    cx.fillStyle = colour; cx.fillText(text, W / 2, y);
  };
  line(title, 700, 56, 1090, '#14211C'); line(note, 500, 36, 1160, '#5D6562');
  return new Promise((ok, no)=>cv.toBlob(b=>b ? ok(b) : no(Error('png')), 'image/png'));
}
/* A picture on the clipboard, to paste into a chat. The Mac app does it itself: its page can't. */
async function qsCopyPicture(picture){
  const mac = window.webkit?.messageHandlers?.ricotta;
  if(mac && document.documentElement.classList.contains('mac-shell')){
    const b = await picture;
    const data = await new Promise((ok, no)=>{ const r = new FileReader(); r.onload = ()=>ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
    mac.postMessage({kind:'copy-image', png:data.split(',')[1]});
    return;
  }
  await navigator.clipboard.write([new window.ClipboardItem({'image/png':picture})]);
}
/* An order code in a picture (a canvas): its text, or null. The code is light on dark, so the inverted
   picture is tried as well. */
function qsRead(Z, cv){
  const px = cv.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, cv.width, cv.height).data, gray = new Uint8ClampedArray(cv.width * cv.height);
  for(let i = 0; i < gray.length; i++){ const p = i * 4; gray[i] = (px[p] + 2 * px[p + 1] + px[p + 2]) >>> 2; }
  const reader = new Z.QRCodeReader(), hints = new Map([[Z.DecodeHintType.TRY_HARDER, true]]);
  for(let turn = 0; turn < 2; turn++){
    try{ return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(gray, cv.width, cv.height))), hints).getText(); }
    catch{ for(let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i]; }
  }
  return null;
}
async function qsReadPhoto(file){
  const Z = await qsLib(), url = URL.createObjectURL(file);
  try{
    const img = new Image(); img.src = url; await img.decode();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently:true});
    for(const most of [900, 1500, 520]){
      const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight));
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      const text = qsRead(Z, cv);
      if(text) return text;
    }
    return null;
  }finally{ URL.revokeObjectURL(url); }
}

async function openQrSwap(opener, {fromQueue = false} = {}){
  const account = state.account;
  if(!account || !canOpen('order') || document.querySelector('.qs-full')) return;
  const {el, close} = openKitchenSheet('qs-full', `
    <div class="qs-stage"></div>
    <div class="qs-cam" hidden><video playsinline muted></video></div>
    <header class="qs-bar"><div class="qs-seg" role="tablist"><i aria-hidden="true"></i>
      <button type="button" role="tab" data-qs-tab="show" aria-selected="true">${esc(t('qsMine'))}</button>
      <button type="button" role="tab" data-qs-tab="scan" aria-selected="false">${esc(t('qsScan'))}</button></div>
      <button type="button" class="qs-x" data-qs-close aria-label="${esc(t('olClose'))}">${ICON_CLOSE_SM}</button></header>
    <div class="qs-spot"><span class="qs-logo" aria-hidden="true">${ICON_FOOD}</span><span class="qs-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>
    <footer class="qs-foot"><p class="qs-meta" role="status" aria-live="polite"></p>
      <div class="qs-actions" data-qs-for="show"><button type="button" class="qs-btn" data-qs-new>${esc(t('qsNew'))}</button><button type="button" class="qs-btn go" data-qs-share aria-haspopup="menu" aria-expanded="false">${esc(t('olShareBtn'))}</button></div>
      <div class="qs-actions" data-qs-for="scan" hidden><button type="button" class="qs-btn" data-qs-photo>${esc(t('qsPhoto'))}</button><input type="file" accept="image/*" hidden></div>
    </footer>`, t('qsTitle'), {returnFocus:opener});
  const q = x=>el.querySelector(x);
  const live = ()=>el.isConnected && !el.classList.contains('out') && state.account === account;
  const stage = q('.qs-stage'), spot = q('.qs-spot'), logo = q('.qs-logo'), meta = q('.qs-meta');
  const newBtn = q('[data-qs-new]'), shareBtn = q('[data-qs-share]'), panel = q('.sel-panel');
  let code = null, cam = null, link = null, picture = null, pictureFile = null, which = 'show', said = '';
  const say = text=>{ said = text; if(which === 'show') meta.textContent = text; };

  // The screen opens as a circle from the button that was pressed.
  if(qsMotion() && panel.animate && opener?.isConnected){
    const r = opener.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if(r.width) panel.animate([{clipPath:`circle(${r.width / 2}px at ${x}px ${y}px)`}, {clipPath:`circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px at ${x}px ${y}px)`}], {duration:620, easing:'cubic-bezier(.32,.72,0,1)'});
  }

  const drawCode = (text, dim = false)=>{
    code?.stop();
    code = window.qrPlay(stage, text, {spot, logo, dim, still:!qsMotion(), onTouch:kind=>{ try{ haptic(kind === 'tap' ? 'light' : 'medium'); }catch{} }});
  };
  const makeCode = async ()=>{
    const lines = orderLinkLines(fromQueue);
    link = picture = pictureFile = null; closeShare();
    newBtn.disabled = shareBtn.disabled = true;
    try{ await qsLib(); }catch{ say(t('qsNoLib')); newBtn.disabled = false; return; }
    if(!live()) return;
    if(!lines.length){ drawCode(location.origin + location.pathname, true); say(t('qsEmpty')); return; }
    if(!code) drawCode(location.origin + location.pathname, true);
    if(appOffline()){ say(t('olOffline')); newBtn.disabled = false; return; }
    say(t('loading'));
    const r = await api('order-links', {method:'POST', body:{lines}});
    if(!live()) return;
    newBtn.disabled = false;
    if(!r.ok || !OL_ID.test(r.data?.id || '')){
      say(t(r.data?.error === 'not_orderable' ? 'olNotOrderable' : r.status === 429 ? 'pmTooMany' : 'olMakeFailed'));
      return;
    }
    link = {...r.data, lines}; link.count = r.data.lines?.length || lines.length;
    shareBtn.disabled = false;
    // Drawn now: a phone only opens its share sheet straight from the tap.
    const mine = picture = qsPicture(link.id, t('olShareText'), t('olItems')(link.count) + ' · ' + t('qsUntil')(olUntil(link.expiresAt)));
    mine.then(b=>{ if(picture === mine) pictureFile = new File([b], 'ricotta-order.png', {type:'image/png'}); }).catch(()=>{});
    drawCode(qsOrderUrl(link.id));
    say(t('olItems')(link.count) + ' · ' + t('olWorksUntil')(olUntil(link.expiresAt)));
  };

  /* Share: the code as a picture, as a link (WhatsApp, another app, copy), and straight to a teammate's Ricotta. */
  const closeShare = ()=>{ const m = q('.qs-menu'); if(!m) return; m.classList.add('out'); setTimeout(()=>m.remove(), 150); shareBtn.setAttribute('aria-expanded', 'false'); };
  const openShare = ()=>{
    if(q('.qs-menu:not(.out)')) return closeShare();
    if(!link) return;
    const sent = link, url = qsShareUrl(sent.id, sent.expiresAt), text = t('olShareText');
    const message = text + '\n' + url, sheet = matchMedia('(pointer:coarse)').matches && !!navigator.share;
    const people = PERSON_IDS.filter(id=>id !== account && sent.recipients?.includes(id));
    const menu = document.createElement('div');
    menu.className = 'qs-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<button type="button" role="menuitem" data-qs-picture>${ICON_QR}<span>${esc(t(sheet ? 'qsSendPicture' : 'qsCopyPicture'))}</span></button>
      <a role="menuitem" class="ol-wa" href="${esc((waOpensApp() ? 'whatsapp://send?text=' : 'https://wa.me/?text=') + encodeURIComponent(message))}" target="_blank" rel="noopener noreferrer">${ICON_WHATSAPP}<span>${esc(t('qsWhatsapp'))}</span></a>
      ${navigator.share ? `<button type="button" role="menuitem" data-qs-other>${QS_SHARE_IC}<span>${esc(t('qsOther'))}</span></button>` : ''}
      <button type="button" role="menuitem" data-qs-copy>${ICON_LINK}<span>${esc(t('olCopy'))}</span></button>
      ${people.map(id=>`<button type="button" role="menuitem" data-direct="${id}">${snAvatar(id)}<span dir="auto">${esc(t('olTo')(accountLabel(id)))}</span></button>`).join('')}`;
    [...menu.children].forEach((row, i, all)=>row.style.setProperty('--i', all.length - 1 - i));
    q('.qs-foot').appendChild(menu);
    shareBtn.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-qs-picture]').onclick = async ()=>{
      try{
        if(sheet && pictureFile && navigator.canShare?.({files:[pictureFile]})) await navigator.share({files:[pictureFile]});
        else{ await qsCopyPicture(picture); toast(t('qsPictureCopied')); }
        closeShare();
      }catch(err){ if(err?.name !== 'AbortError') toast(t('saveFailed'), 'warn'); }
    };
    menu.querySelector('.ol-wa').addEventListener('click', ()=>setTimeout(closeShare, 0));
    menu.querySelector('[data-qs-other]')?.addEventListener('click', async ()=>{
      try{ await navigator.share({text, url}); closeShare(); }catch(err){ if(err?.name !== 'AbortError') toast(t('saveFailed'), 'warn'); }
    });
    menu.querySelector('[data-qs-copy]').onclick = async e=>{
      const label = e.currentTarget.querySelector('span');
      if(await olCopy(url)) label.textContent = t('olCopiedShort'); else toast(t('saveFailed'), 'warn');
    };
    menu.querySelectorAll('[data-direct]').forEach(b=>b.onclick = async ()=>{
      if(b.disabled || b.dataset.sent || state.account !== account) return;
      b.disabled = true;
      try{
        const r = await api('order-requests', {method:'POST', body:{to:b.dataset.direct, lines:sent.lines}});
        if(!r.ok){ b.disabled = false; toast(t(r.data?.error === 'cannot_order' ? 'olNoOrder' : 'saveFailed'), 'warn'); return; }
        b.dataset.sent = 'true';
        b.querySelector('span:last-child').textContent = t('qsSentTo')(accountLabel(b.dataset.direct));
        void orderRequestsLoad();
      }catch{ b.disabled = false; toast(t('saveFailed'), 'warn'); }
    });
  };

  const stopCam = ()=>{ if(!cam) return; cam.alive = false; clearTimeout(cam.timer); cam.stream?.getTracks().forEach(tr=>tr.stop()); cam = null; };
  const tell = text=>{ if(which === 'scan') meta.textContent = text; };
  const startCam = async ()=>{
    stopCam();
    const me = cam = {alive:true};
    let Z;
    try{ Z = await qsLib(); }catch{ tell(t('qsNoLib')); return; }
    try{ me.stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment', width:{ideal:1280}}, audio:false}); }
    catch{ if(me.alive) tell(t('qsNoCamera')); return; }
    if(!me.alive || !live()){ me.stream.getTracks().forEach(tr=>tr.stop()); return; }
    const video = q('.qs-cam video');
    video.srcObject = me.stream;
    try{ await video.play(); }catch{}
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently:true});
    const tick = ()=>{
      if(!me.alive || !live()) return;
      const w = video.videoWidth, h = video.videoHeight;
      if(w && h){
        const s = Math.min(1, 900 / Math.max(w, h));
        cv.width = Math.round(w * s); cv.height = Math.round(h * s);
        cx.drawImage(video, 0, 0, cv.width, cv.height);
        const text = qsRead(Z, cv);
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
    if(!id){ tell(t('qsNotOurs')); return false; }
    spot.classList.add('got');
    stopCam();
    try{ haptic('success'); }catch{}
    if(navigator.vibrate) navigator.vibrate(18);
    setTimeout(()=>{ close(); if(state.account === account && !olState.busy){ lset(OL_KEY, id); orderLinkOpen(); } }, qsMotion() ? 420 : 0);
    return true;
  };
  const photo = q('input[type=file]');
  q('[data-qs-photo]').onclick = ()=>photo.click();
  photo.onchange = async ()=>{
    const file = photo.files?.[0]; photo.value = '';
    if(!file) return;
    tell(t('loading'));
    let text = null;
    try{ text = await qsReadPhoto(file); }catch{}
    if(!live() || which !== 'scan') return;
    if(text) found(text); else tell(t('qsNoCode'));
  };

  const show = next=>{
    which = next; el.dataset.on = next; closeShare();
    el.querySelectorAll('[data-qs-tab]').forEach(b=>b.setAttribute('aria-selected', String(b.dataset.qsTab === next)));
    el.querySelectorAll('[data-qs-for]').forEach(p=>{ p.hidden = p.dataset.qsFor !== next; });
    q('.qs-cam').hidden = next !== 'scan';
    meta.textContent = next === 'scan' ? t('qsScanHint') : said;
    if(next === 'scan') startCam(); else stopCam();
  };
  el.querySelectorAll('[data-qs-tab]').forEach(b=>b.onclick = ()=>{ if(b.dataset.qsTab !== which) show(b.dataset.qsTab); });
  q('[data-qs-close]').onclick = ()=>close();
  newBtn.onclick = makeCode;
  shareBtn.onclick = openShare;
  panel.addEventListener('pointerdown', e=>{ if(!e.target.closest('.qs-menu, [data-qs-share]')) closeShare(); });
  // Stops the camera and the drawing when the screen goes, however it was closed.
  const gone = ()=>{ stopCam(); code?.stop(); };
  new MutationObserver((_, obs)=>{ if(!el.isConnected || el.classList.contains('out')){ obs.disconnect(); stopCam(); } if(!el.isConnected) gone(); }).observe(el, {attributes:true, attributeFilter:['class']});
  const leaveWatch = setInterval(()=>{ if(!el.isConnected){ gone(); clearInterval(leaveWatch); } }, 1000);
  el.dataset.on = 'show';
  makeCode();
}

document.addEventListener('click', e=>{
  const b = e.target.closest?.('#qrSwapBtn, #shareOrderLinkBtn, #shareQueueLinkBtn');
  if(b && !b.disabled) openQrSwap(b, {fromQueue:b.id === 'shareQueueLinkBtn'});
});

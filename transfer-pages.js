/* Written pages for transfers (Rozh, 2026-12-15).
   The kitchen writes what each zone needs on paper. Before transferring, Rozh adds a photo of each zone's
   page; while she transfers to a zone, its page is shown beside the form (under it on a phone), and she can
   zoom and move around in it freely. "Read the page" asks Rico to read the handwriting (Arabic or Sorani)
   and match it to stock items: the matches are only suggestions, and the next one not added yet can be
   put into Smart Transfer with one tap. The photos stay on this device (IndexedDB) and are removed after
   3 days; a photo leaves the device only when "Read the page" is tapped. */
const TP_DB = 'ricotta-transfer-pages', TP_KEEP_DAYS = 3;
const tp = {ready:false, pages:[], urls:new Map(), zone:null, index:0, open:true, small:false, view:new Map(), removing:new Set(), reading:new Map(), hidden:false};
let tpDbP = null;
function tpDb(){
  tpDbP ??= new Promise(done=>{
    try{
      const q = indexedDB.open(TP_DB, 1);
      q.onupgradeneeded = ()=>q.result.createObjectStore('pages', {keyPath:'id'});
      q.onsuccess = ()=>done(q.result); q.onerror = q.onblocked = ()=>done(null);
    }catch{ done(null); }
  });
  return tpDbP;
}
async function tpTx(mode, fn){
  const db = await tpDb(); if(!db){ tpDbP = null; return null; }
  return new Promise(done=>{
    try{
      const tx = db.transaction('pages', mode), store = tx.objectStore('pages');
      let out = null; const req = fn(store); if(req) req.onsuccess = ()=>{ out = req.result; };
      tx.oncomplete = ()=>done(out); tx.onerror = tx.onabort = ()=>done(null);
    }catch{ done(null); }
  });
}
function tpLoad(){
  if(tp.ready || !state.account) return;
  return tp.loading ??= tpLoadPages().finally(()=>{ tp.loading = null; });
}
async function tpLoadPages(){
  const all = await tpTx('readonly', s=>s.getAll());
  if(!all){ toast(t('tpStorageError'), 'error'); return; }
  tp.ready = true;
  const cut = Date.now() - TP_KEEP_DAYS * 86_400_000;
  const old = all.filter(p=>p.at < cut);
  if(old.length) tpTx('readwrite', s=>{ old.forEach(p=>s.delete(p.id)); });
  tp.pages = all.filter(p=>p.at >= cut).sort((a, b)=>a.at - b.at);
  tfPaperSync(true);
}
const tpMine = ()=>tp.pages.filter(p=>p.account === state.account);
const tpFor = zone=>tpMine().filter(p=>p.zone === zone);
function tpUrl(p){
  if(!tp.urls.has(p.id)) tp.urls.set(p.id, URL.createObjectURL(p.blob));
  return tp.urls.get(p.id);
}
function tpForget(p){ const u = tp.urls.get(p.id); if(u) URL.revokeObjectURL(u); tp.urls.delete(p.id); tp.view.delete(p.id); }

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
  tp.reading.set(p.id, null);
  try{
    const bmp = await tpBitmap(p.blob);
    const c = document.createElement('canvas'); c.width = bmp.height; c.height = bmp.width;
    const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(bmp.img || bmp, 0, 0); bmp.close?.();
    const blob = await new Promise(done=>c.toBlob(done, 'image/jpeg', .88));
    if(!blob) throw new Error('JPEG');
    if(tp.removing.has(p.id) || !tpMine().includes(p)) return;
    if(!await tpTx('readwrite', s=>s.put({...p, blob, read:null}))) return toast(t('tpStorageError'), 'error');
    tpForget(p); p.blob = blob; p.read = null;
  }catch{ toast(t('tpPhotoFailed'), 'error'); }
  finally{ tp.reading.delete(p.id); tfPaperSync(true); }
}
async function tpAdd(zone, files, account = state.account){
  await tpLoad();
  if(!tp.ready || !account) return;
  let added = false;
  for(const file of files){
    let blob = null;
    try{ blob = await tpJpeg(file, 2600, .88); }catch(e){ console.error('page photo failed', e); }
    if(state.account !== account) return;
    if(!blob){ toast(t('tpPhotoFailed'), 'error'); continue; }
    const p = {id:crypto.randomUUID(), account, zone, blob, at:Date.now(), read:null};
    if(!await tpTx('readwrite', s=>s.put(p))){ toast(t('tpStorageError'), 'error'); break; }
    tp.pages.push(p); added = true;
  }
  if(!added || state.account !== account) return;
  if(tf?.data && tfFind(tf.id)?.to === zone){
    tp.hidden = false; tp.small = false; tp.zone = zone; tp.index = tpFor(zone).length - 1;
  }else toast(t('tpAddedFor')(zone), 'ok');
  tfPaperSync(true);
}
async function tpRemove(p){
  if(tp.removing.has(p.id) || !tpMine().includes(p)) return;
  tp.removing.add(p.id); tp.reading.get(p.id)?.abort();
  const result = await tpTx('readwrite', s=>s.delete(p.id));
  tp.removing.delete(p.id);
  if(result === null) return toast(t('tpStorageError'), 'error');
  const current = tpFor(tp.zone)[tp.index];
  tpForget(p); tp.pages = tp.pages.filter(x=>x.id !== p.id);
  const list = tpFor(tp.zone);
  tp.index = Math.max(0, list.includes(current) ? list.indexOf(current) : Math.min(tp.index, list.length - 1));
  tfPaperSync(true);
}
function tpPickFiles(zone, button){
  const account = state.account;
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.hidden = true;
  // Kept in the page until a photo is picked: the iPhone app can drop a picker whose input is not in the page.
  document.body.appendChild(input);
  const done = ()=>setTimeout(()=>input.remove(), 0);
  input.oncancel = done;
  input.onchange = async()=>{
    done();
    if(!input.files?.length) return;
    button.disabled = true; button.setAttribute('aria-busy','true');
    try{ await tpAdd(zone, [...input.files], account); }
    finally{ button.disabled = false; button.removeAttribute('aria-busy'); }
  };
  input.click();
}

/* ---------- Every zone's pages, added before starting ---------- */
function tpZones(){ return TF().zonesOf(tf.data.catalog).filter(z=>z !== 'Main Storage'); }
function openTransferPages(){
  if(!tf?.data) return;
  const active = tfFind(tf.id)?.to;
  tp.hidden = false; tp.small = false; tfPaperSync();
  // Pages added earlier are read from the device first; before, the sheet said "No page yet" until a zone was picked.
  if(!tp.ready) Promise.resolve(tpLoad()).then(()=>tp.repaintSheet?.());
  const paint = ()=>tpZones().sort((a,b)=>Number(b === active)-Number(a === active)).map(z=>{
    const list = tpFor(z);
    return `<div class="tp-zone${z === active ? ' current' : ''}"><div class="tp-zone-head"><b dir="auto">${esc(z)}</b><small>${esc(list.length ? t('tpPages')(list.length) : t('tpNoPage'))}</small>
      <button type="button" class="btn btn-ghost tp-add" data-tp-add="${esc(z)}">${ICON_PLUS}<span>${esc(t('tpAdd'))}</span></button></div>
      ${list.length ? `<div class="tp-thumbs">${list.map((p,i)=>`<span class="tp-thumb"><button type="button" data-tp-view="${esc(p.id)}" aria-label="${esc(t('tpPhotoOf')(z))} · ${esc(t('tpPageOf')(i+1,list.length))}"><img src="${esc(tpUrl(p))}" alt="" draggable="false"></button><button type="button" data-tp-del="${esc(p.id)}" aria-label="${esc(t('tpRemove'))}">×</button></span>`).join('')}</div>` : ''}</div>`;
  }).join('');
  const {el, close} = openKitchenSheet('tp-sheet', `<header class="tp-heading"><div class="sel-title">${esc(t('tpTitle'))}</div>
    <button type="button" class="tp-btn" data-tp-close aria-label="${esc(t('olClose'))}">${TP_ICONS.x}</button></header>
    <p class="notif-sub">${esc(t('tpIntro'))}</p><div class="tp-zones">${paint()}</div>
    <button type="button" class="tp-preview" hidden aria-label="${esc(t('olClose'))}"><img alt=""></button>`, t('tpTitle'), {returnFocus:document.querySelector('[data-tp-open]')});
  const preview = el.querySelector('.tp-preview');
  preview.onclick = ()=>{ preview.hidden = true; preview.querySelector('img').removeAttribute('src'); };
  el.querySelector('[data-tp-close]').onclick = ()=>close();
  el.querySelector('.tp-zones').onclick = async e=>{
    const b = e.target.closest('button');
    if(!b) return;
    if(b.dataset.tpAdd) return tpPickFiles(b.dataset.tpAdd, b);
    const p = tpMine().find(x=>x.id === (b.dataset.tpDel || b.dataset.tpView));
    if(!p) return;
    if(b.dataset.tpDel){
      if(await showConfirm(esc(t('tpPhotoOf')(p.zone)), {title:t('tpRemove'), okLabel:t('tpRemove')})) await tpRemove(p);
    }else if(tfFind(tf.id)?.to === p.zone){
      tp.zone = p.zone; tp.index = tpFor(p.zone).indexOf(p); tp.small = tp.hidden = false;
      close(); tfPaperSync(true);
    }else{
      preview.querySelector('img').src = tpUrl(p); preview.hidden = false; preview.focus();
    }
  };
  tp.repaintSheet = ()=>{
    if(!el.isConnected){ tp.repaintSheet = null; return; }
    el.querySelector('.tp-zones').innerHTML = paint();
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
  if(!tp.ready && state.account && r){ tpLoad(); }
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
  const clamp = ()=>{
    const b = box(), w = img.naturalWidth * v.s, h = img.naturalHeight * v.s, keep = 60;
    v.x = Math.min(b.width - keep, Math.max(keep - w, v.x)); v.y = Math.min(b.height - keep, Math.max(keep - h, v.y));
  };
  const fit = ()=>{ const b = box(); if(!img.naturalWidth || !b.width || !b.height) return; const s = fitScale(); v = {s, fitted:true, x:(b.width - img.naturalWidth * s) / 2, y:(b.height - img.naturalHeight * s) / 2}; apply(); };
  const zoomAt = (k, cx, cy)=>{
    if(!v) return;
    const min = fitScale() * .5, max = fitScale() * 8, s = Math.min(max, Math.max(min, v.s * k)); k = s / v.s;
    v = {s, x:cx - (cx - v.x) * k, y:cy - (cy - v.y) * k}; clamp(); apply();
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
    const blob = await tpJpeg(page.blob, 1800, .82);
    const photo = await new Promise(done=>{ const fr = new FileReader(); fr.onload = ()=>done(String(fr.result).split(',')[1] || ''); fr.onerror = ()=>done(''); fr.readAsDataURL(blob); });
    if(signal.aborted || !tpMine().includes(page)) return;
    // The server can try three readers with up to a minute each.
    const res = await api('transfers/read-page', {method:'POST', signal, timeout:190000, quiet:true, body:{photo, zone:page.zone, items, lang:state.lang}});
    if(signal.aborted || tp.removing.has(page.id) || !tpMine().includes(page)) return;
    if(!res.ok || !Array.isArray(res.data?.rows)){ toast(t(res.data?.error === 'ai_off' ? 'tpReadOff' : 'tpReadFailed'), 'error'); return; }
    page.read = {rows:res.data.rows, at:Date.now()};
    if(!await tpTx('readwrite', s=>s.put(page))) toast(t('tpStorageError'), 'error');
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
  if(busy || !page.read?.rows?.length){ out.innerHTML = busy ? `<p class="tp-note">${esc(t('tpReadingHint'))}</p>` : `<p class="tp-note">${esc(t(page.read ? 'tpReadNone' : 'tpReadHint'))}</p>`; return; }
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
    if(!entry || entry.disabled){
      const picker = document.querySelector('#tfSessionPicker.ask');
      toast(t(picker ? 'tfSessionAsk' : 'tpPickFirst'), 'warn');
      if(picker) rrReveal(picker);
      return;
    }
    if(!tpWide()){ tp.small = true; tfPaperSync(true); }
    entry.value = text(row) + (row.qty != null ? '' : ' ');
    entry.dispatchEvent(new Event('input', {bubbles:true}));
    entry.focus({preventScroll:true});
    rrReveal(entry);
    entry.setSelectionRange(entry.value.length, entry.value.length);
  });
}
addEventListener('resize', ()=>{ if(document.getElementById('tfPaper')) tfPaperSync(); });

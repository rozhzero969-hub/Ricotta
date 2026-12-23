/* Direct messages between two people: words, photos and voice messages (2026-12-15, 2026-12-22, 2026-12-24).
   Only the two people can open them, and they are kept for good. The page fits the part of the screen above
   the keyboard: the name stays at the top, fewer messages show, and the box sits on the keyboard.
   Depends on: rico-people.js (dm, dmMine, messagesLoad, teamAvatar, openTeamMember), voice.js (rvWav), kitchen.js, api, t. */
const DM_LINK = 20 * 3600e3, DM_REC = 180;   // a link is used for 20 of its 24 hours; 3 minutes of sound at most
const dmSvg = (d, n = 20)=>`<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const DM_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.200v13.600a1 1 0 0 0 1.500.86l11-6.800a1 1 0 0 0 0-1.720l-11-6.800A1 1 0 0 0 8 5.200Z"/></svg>';
const DM_PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.200" height="14" rx="1.400"/><rect x="13.800" y="5" width="4.200" height="14" rx="1.400"/></svg>';
const dmClock = ms=>{ const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/* A photo keeps its first link, so it is not loaded again each time the conversation is read. */
const dmLinks = new Map();
function dmLink(m){
  if(m.local) return m.local;
  const had = dmLinks.get(m.id);
  if(had && Date.now() - had.at < DM_LINK) return had.url;
  if(m.media?.url) dmLinks.set(m.id, {url:m.media.url, at:Date.now()});
  return m.media?.url || '';
}
const dmWave = w=>{ const n = 32, from = Array.isArray(w) && w.length ? w : [20]; return Array.from({length:n}, (_, i)=>Math.max(10, Math.min(100, +from[Math.floor(i * from.length / n)] || 0))); };
function dmBody(m){
  const words = m.text ? `<p dir="auto">${esc(m.text)}</p>` : '';
  if(m.media?.kind === 'photo'){
    const w = +m.media.w || 4, h = +m.media.h || 3, k = Math.min(1, 260 / w, 320 / h);
    return `<button type="button" class="dm-photo" data-dm-photo="${esc(m.id)}" aria-label="${esc(t('dmPhotoOpen'))}" style="width:${Math.max(96, Math.round(w * k))}px;aspect-ratio:${w}/${h}"><img src="${esc(dmLink(m))}" alt="${esc(t('dmPhoto'))}" loading="lazy" decoding="async"></button>${words}`;
  }
  if(m.media?.kind === 'voice') return `<div class="dm-voice" data-dm-voice="${esc(m.id)}" dir="ltr"><button type="button" class="dm-play" aria-label="${esc(t('dmVoicePlay'))}">${DM_PLAY}</button><span class="dm-bars" aria-hidden="true">${dmWave(m.media.wave).map(v=>`<i style="height:${v}%"></i>`).join('')}</span><time>${dmClock(m.media.ms)}</time></div>${words}`;
  return words;
}
/* A conversation with one person: bubbles, newest at the bottom. */
function dmBubbles(id){
  const list = dm.threads[id] || [];
  if(!list.length) return `<p class="dm-empty">${esc(t('dmEmpty')(accountLabel(id)))}</p>`;
  let lastDay = '';
  const earlier = dm.more[id] ? `<button type="button" class="btn btn-ghost dm-earlier" data-dm-earlier>${esc(t('dmEarlier'))}</button>` : '';
  // Below the bubbles, never beside them: the time once per group, and only the word Seen under the last
  // message the other person has seen (Rozh, 2026-12-24), Sent under a newer one they have not.
  const mineLast = list.findLastIndex(m=>m.from === state.account), seenLast = list.findLastIndex(m=>m.from === state.account && m.read);
  return earlier + list.map((m, i)=>{
    const day = erbilDate(new Date(m.at)), mine = m.from === state.account, next = list[i + 1];
    const divider = day !== lastDay ? `<div class="dm-day">${esc(dmDay(m.at))}</div>` : '';
    lastDay = day;
    const joined = next && next.from === m.from && erbilDate(new Date(next.at)) === day && Date.parse(next.at) - Date.parse(m.at) < 5 * 60000;
    const seen = i === seenLast, under = seen ? t('dmSeen') : i === mineLast && !m.pending ? t('dmSent') : joined ? '' : dmTime(m.at);
    return `${divider}<div class="dm-msg${mine ? ' mine' : ''}${m.pending ? ' pending' : ''}${joined ? ' joined' : ''}${m.media ? ' has-' + m.media.kind : ''}" data-dm-id="${esc(m.id)}">${dmBody(m)}</div>${under ? `<small class="dm-under${mine ? ' mine' : ''}${seen ? ' dm-seen' : ''}">${esc(under)}</small>` : ''}`;
  }).join('');
}
const dmTime = at=>{ const d = new Date(at), clock = formatIraqDateTime(d, {hour:'numeric', minute:'2-digit'}); return erbilDate(d) === erbilDate(new Date()) ? clock : `${formatIraqDateTime(d, {day:'numeric', month:'short'})}, ${clock}`; };
function dmDay(at){
  const d = new Date(at), day = erbilDate(d), now = Date.now(), full = formatIraqDateTime(d, {weekday:'long', day:'numeric', month:'long', ...(day.slice(0, 4) === erbilDate(new Date()).slice(0, 4) ? {} : {year:'numeric'})});
  return day === erbilDate(new Date(now)) ? t('today') + ', ' + full : day === erbilDate(new Date(now - 864e5)) ? t('yesterday') + ', ' + full : full;
}
/* Draws the conversation when something in it changed. Only what is new moves: a new message rises in, and
   Seen grows in softly the moment the other person has seen it. */
function dmPaint(id, {end = false} = {}){
  const box = document.querySelector('.dm-thread'); if(!box || dm.open !== id) return;
  const html = dmBubbles(id), list = dm.threads[id] || [], was = box._ids, atEnd = end || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  if(box._html !== html){
    box._html = html; box.innerHTML = html;
    if(was) box.querySelectorAll('[data-dm-id]').forEach(el=>el.classList.toggle('new', !was.has(el.dataset.dmId)));
    const seen = list.findLast(m=>m.from === state.account && m.read)?.id;
    if(was && seen && seen !== box._seen) box.querySelector('.dm-seen')?.classList.add('seen-in');
    box._ids = new Set(list.map(m=>String(m.id))); box._seen = seen;
    dmSoundPaint();
  }
  if(atEnd) box.scrollTop = box.scrollHeight;
}
document.addEventListener('visibilitychange', ()=>{ if(dm.open && isVisible() && state.account) dmRefresh(dm.open); });
async function dmRefresh(id){
  const me = dmMine();
  const r = await api('messages/'+id, {quiet:true});
  if(!r.ok || !Array.isArray(r.data?.messages) || dm.open !== id || state.account !== me) return;
  // Earlier messages already opened with "Show earlier" stay, and so does one still being sent.
  const old = dm.threads[id] || [], had = new Set(old.map(m=>m.id)), first = r.data.messages[0]?.at, kept = first ? old.filter(m=>!m.pending && m.at < first) : [];
  dm.threads[id] = kept.concat(r.data.messages, old.filter(m=>m.pending));
  if(!kept.length) dm.more[id] = !!r.data.more;
  if(old.length && isVisible() && r.data.messages.some(m=>m.from === id && !m.read && !had.has(m.id))) playSmall('dmIn');
  dmPaint(id);
  // Seen means seen: only while the conversation is really on the screen.
  if(isVisible() && r.data.messages.some(m=>m.from === id && !m.read)){
    await api('messages/'+id+'/read', {method:'PUT', quiet:true});
    dm.unread[id] = 0;
    messagesLoad();
  }
}
async function dmEarlier(id, thread){
  const me = state.account, list = dm.threads[id] || [], first = list.find(m=>!m.pending)?.at;
  if(!first) return;
  const r = await api('messages/'+id+'?before='+encodeURIComponent(first), {quiet:true});
  if(!r.ok || !Array.isArray(r.data?.messages) || state.account !== me || dm.open !== id){ if(!r.ok) toast(t('loadFailed'), 'error'); return; }
  const height = thread.scrollHeight, top = thread.scrollTop;
  dm.threads[id] = r.data.messages.concat(dm.threads[id] || []);
  dm.more[id] = !!r.data.more;
  thread._ids = null; dmPaint(id);
  thread.scrollTop = top + thread.scrollHeight - height;   // stay where she was reading
}

/* ---------- Sending ---------- */
/* Shown at once, a little pale until the server has it. A failed one goes away again and says so. */
async function dmSend(id, body, temp){
  const me = state.account;
  if(appOffline()){ toast(t('olOffline'), 'warn'); return false; }
  const mine = {id:'tmp' + Date.now() + Math.random().toString(36).slice(2, 6), from:me, to:id, text:'', at:new Date().toISOString(), pending:true, ...temp};
  (dm.threads[id] ||= []).push(mine);
  dmPaint(id, {end:true});
  const r = await api('messages/'+id, {method:'POST', body, timeout:body.text ? undefined : 60000});
  const list = dm.threads[id] || [], i = list.indexOf(mine), done = r.ok && r.data?.message;
  if(i >= 0){
    if(done && !list.some(m=>m.id === done.id)){
      if(mine.local) dmLinks.set(done.id, {url:mine.local, at:Date.now()});   // the photo already on the screen stays
      list[i] = done; document.querySelector('.dm-thread')?._ids?.add(String(done.id));
    }else list.splice(i, 1);
  }
  if(done) playSmall('dmOut'); else toast(t(body.photo ? 'dmTooBig' : 'saveFailed'), 'error');
  dmPaint(id, {end:true});
  return !!done;
}
async function dmPhotoOf(file){
  const img = await globalThis.createImageBitmap(file).catch(()=>null); if(!img) return null;
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
  const url = c.toDataURL('image/jpeg', .8), photo = url.split(',')[1] || '';
  if(!photo || photo.length > 4_000_000) return null;
  return {photo, w:c.width, h:c.height, local:URL.createObjectURL(await new Promise(ok=>c.toBlob(ok, 'image/jpeg', .8)))};
}
function dmPickPhotos(id){
  const pick = document.createElement('input'), me = state.account;
  pick.type = 'file'; pick.accept = 'image/*'; pick.multiple = true;
  pick.onchange = async ()=>{
    for(const file of [...pick.files].slice(0, 6)){
      const p = await dmPhotoOf(file).catch(()=>null);
      if(state.account !== me || dm.open !== id) return;
      if(!p){ toast(t('dmTooBig'), 'warn'); continue; }
      if(!await dmSend(id, {photo:p.photo, w:p.w, h:p.h}, {media:{kind:'photo', w:p.w, h:p.h}, local:p.local})) return;
    }
  };
  pick.click();
}
/* One photo over the whole screen; a tap anywhere puts it back. */
function dmPhotoView(url){
  const opener = document.activeElement, layer = document.createElement('div');
  layer.className = 'rc-viewer'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', t('dmPhoto'));
  layer.innerHTML = `<button type="button" class="rc-viewer-close" aria-label="${esc(t('rrClosePhoto'))}">${ICON_CLOSE_SM}</button><img src="${esc(url)}" alt="${esc(t('dmPhoto'))}">`;
  const key = e=>{ if(e.key === 'Escape'){ e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const close = ()=>{ document.removeEventListener('keydown', key, true); layer.classList.add('out'); setTimeout(()=>layer.remove(), 220); if(opener?.isConnected) opener.focus({preventScroll:true}); };
  layer.onclick = close; document.addEventListener('keydown', key, true);
  document.body.appendChild(layer); layer.querySelector('button').focus({preventScroll:true});
}

/* ---------- Listening: one voice message at a time ---------- */
const dmSound = {el:null, id:null, seq:0};
function dmSoundStop(){ dmSound.seq++; dmSound.id = null; dmSound.el?.pause(); dmSoundPaint(); }
function dmSoundPaint(){
  const a = dmSound.el, open = dm.open && dm.threads[dm.open];
  document.querySelectorAll('.dm-voice').forEach(box=>{
    const m = open?.find(x=>String(x.id) === box.dataset.dmVoice), on = !!m && m.id === dmSound.id, total = m?.media.ms || 1, at = on ? (a.currentTime || 0) * 1000 : 0, going = on && !a.paused;
    const b = box.querySelector('.dm-play'), bars = box.querySelectorAll('.dm-bars i'), upto = on ? at / total * bars.length : 0;
    if(b.dataset.on !== String(going)){ b.dataset.on = String(going); b.innerHTML = going ? DM_PAUSE : DM_PLAY; b.setAttribute('aria-label', t(going ? 'dmVoicePause' : 'dmVoicePlay')); }
    bars.forEach((bar, i)=>bar.classList.toggle('on', i < upto));
    box.querySelector('time').textContent = dmClock(on && at ? Math.max(0, total - at) : total);
  });
  if(a && !a.paused && dmSound.id) requestAnimationFrame(dmSoundPaint);
}
async function dmSoundPlay(m){
  const a = dmSound.el ||= new Audio();
  if(dmSound.id === m.id){ if(a.paused) a.play().catch(()=>{}); else a.pause(); dmSoundPaint(); return; }
  a.pause(); const seq = ++dmSound.seq;
  // An iPhone only plays sound that starts inside the tap: a silent moment starts now, the message follows.
  a.onended = null; a.onplay = a.onpause = null; a.src = dmSilence(); a.play().catch(()=>{});
  try{
    m.sound ||= m.local || URL.createObjectURL(await fetch(dmLink(m)).then(r=>{ if(!r.ok) throw new Error('sound'); return r.blob(); }));
    if(seq !== dmSound.seq) return;
    a.src = m.sound; dmSound.id = m.id;
    a.onplay = a.onpause = dmSoundPaint;
    a.onended = ()=>{ if(seq === dmSound.seq) dmSoundStop(); };
    await a.play();
  }catch(_){ if(seq === dmSound.seq){ dmSoundStop(); toast(t('dmNoSound'), 'warn'); } }
}
let dmQuiet = '';
function dmSilence(){
  if(dmQuiet) return dmQuiet;
  const n = 800, v = new DataView(new ArrayBuffer(44 + n)), put = (at, s)=>[...s].forEach((c, i)=>v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, n, true);
  for(let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return dmQuiet = URL.createObjectURL(new Blob([v.buffer], {type:'audio/wav'}));
}

/* ---------- Recording ---------- */
let dmRec = null;
const dmCanRecord = ()=> !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
function dmRecStop(){
  const me = dmRec; if(!me) return; dmRec = null;
  cancelAnimationFrame(me.raf); try{ if(me.rec && me.rec.state !== 'inactive') me.rec.stop(); }catch(_){ /* already stopped */ }
  me.stream?.getTracks().forEach(x=>x.stop()); me.ctx?.close?.().catch?.(()=>{});
  me.bar?.remove(); me.form?.classList.remove('recording');
}
async function dmRecStart(id, form){
  if(dmRec) return;
  if(appOffline()){ toast(t('olOffline'), 'warn'); return; }
  dmSoundStop();
  const me = dmRec = {id, form, account:state.account, chunks:[], levels:[]}, AC = window.AudioContext || window.webkitAudioContext;
  try{ me.ctx = new AC(); me.ctx.resume?.(); }catch(_){ /* made again below */ }
  const bar = me.bar = document.createElement('div');
  bar.className = 'dm-rec'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', t('dmVoice'));
  bar.innerHTML = `<button type="button" class="dm-tool" data-rec-x aria-label="${esc(t('rvCancel'))}">${dmSvg('<path d="M6 6l12 12M18 6 6 18"/>', 18)}</button><i class="dm-rec-dot" aria-hidden="true"></i><time>0:00</time><canvas aria-hidden="true"></canvas><button type="button" class="dm-send" data-rec-send disabled aria-label="${esc(t('dmVoiceSend'))}">${dmSvg('<path d="M12 19V5M5 12l7-7 7 7"/>', 18)}</button>`;
  form.append(bar); form.classList.add('recording');
  bar.querySelector('[data-rec-x]').onclick = dmRecStop; bar.querySelector('[data-rec-send]').onclick = ()=>dmRecSend(me);
  bar.querySelector('[data-rec-x]').focus({preventScroll:true});
  let stream;
  try{ stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true}}); }
  catch(e){ if(dmRec === me){ dmRecStop(); toast(t(e?.name === 'NotFoundError' ? 'rvNoMic' : 'rvDenied'), 'warn'); } return; }
  if(dmRec !== me){ stream.getTracks().forEach(x=>x.stop()); return; }
  me.stream = stream; me.ctx ||= new AC();
  try{
    const an = me.ctx.createAnalyser(); an.fftSize = 512; me.ctx.createMediaStreamSource(stream).connect(an);
    // MP4 plays on every phone and computer and is small; a browser that cannot make it sends a plain sound file.
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].find(x=>MediaRecorder.isTypeSupported?.(x));
    me.mp4 = !!type; me.max = type ? DM_REC : RV_MAX;
    me.rec = new MediaRecorder(stream, type ? {mimeType:type, audioBitsPerSecond:40000} : undefined);
    me.rec.ondataavailable = e=>{ if(e.data?.size) me.chunks.push(e.data); };
    me.rec.onerror = ()=>{ if(dmRec === me){ dmRecStop(); toast(t('dmVoiceFailed'), 'error'); } };
    me.rec.start(); me.at = performance.now(); bar.classList.add('live'); bar.querySelector('[data-rec-send]').disabled = false; haptic?.('light');
    const buf = new Uint8Array(an.fftSize), cv = bar.querySelector('canvas'), g = cv.getContext('2d'), clock = bar.querySelector('time'); let last = 0, peak = 0;
    const tick = now=>{
      if(dmRec !== me || me.sending) return;
      if(!bar.isConnected || document.hidden || state.account !== me.account) return dmRecStop();   // nobody is being listened to any more
      me.raf = requestAnimationFrame(tick); an.getByteTimeDomainData(buf);
      let sum = 0; for(const x of buf) sum += (x - 128) ** 2;
      peak = Math.max(peak, Math.min(1, Math.sqrt(sum / buf.length) / 128 * 5.500));
      if(now - last < 60) return; last = now; me.levels.push(peak); peak = 0;
      const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1), n = Math.max(1, Math.floor(w / 5));
      if(cv.width !== Math.round(w * k)){ cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = getComputedStyle(cv).color;
      const show = me.levels.slice(-n);
      for(let i = 0; i < n; i++){ const v = show[show.length - 1 - i], bh = v === undefined ? 3 : Math.max(3, v * h); g.globalAlpha = v === undefined ? .25 : 1; g.fillRect(isRtl() ? i * 5 : w - 4 - i * 5, (h - bh) / 2, 2.5, bh); }
      const ms = now - me.at, said = dmClock(ms); if(clock.textContent !== said) clock.textContent = said;
      if(ms >= me.max * 1000) dmRecSend(me);
    };
    me.raf = requestAnimationFrame(tick);
  }catch(_){ if(dmRec === me){ dmRecStop(); toast(t('dmVoiceFailed'), 'error'); } }
}
const dmBase64 = blob=>new Promise((ok, no)=>{ const f = new FileReader(); f.onload = ()=>ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(blob); });
async function dmRecSend(me){
  if(dmRec !== me || me.sending || !me.at) return;
  const ms = Math.min(Math.round(performance.now() - me.at), me.max * 1000);
  if(ms < 500){ dmRecStop(); toast(t('rvNothing'), 'warn'); return; }
  me.sending = true; me.bar.querySelector('[data-rec-send]').disabled = true;
  try{
    const ended = new Promise(r=>{ me.rec.onstop = r; setTimeout(r, 1500); });
    if(me.rec.state !== 'inactive') me.rec.stop();
    await ended; me.stream.getTracks().forEach(x=>x.stop());
    if(dmRec !== me) return;
    const blob = new Blob(me.chunks, {type:me.mp4 ? 'audio/mp4' : me.rec.mimeType});
    const voice = me.mp4 ? await dmBase64(blob) : await rvWav(me.ctx, blob);
    if(dmRec !== me || state.account !== me.account || dm.open !== me.id) return dmRecStop();
    const lv = me.levels, top = Math.max(.12, ...lv), n = Math.min(40, Math.max(1, lv.length)), from = i=>Math.floor(i * lv.length / n);
    const wave = Array.from({length:n}, (_, i)=>Math.round(Math.max(0, ...lv.slice(from(i), Math.max(from(i) + 1, from(i + 1)))) / top * 100));
    dmRecStop();
    await dmSend(me.id, {voice, ms, wave}, {media:{kind:'voice', ms, wave}, local:URL.createObjectURL(blob)});
  }catch(_){ if(dmRec === me) dmRecStop(); toast(t('dmVoiceFailed'), 'error'); }
}
document.addEventListener('keydown', e=>{ if(e.key === 'Escape' && dmRec){ e.preventDefault(); e.stopImmediatePropagation(); dmRecStop(); } }, true);

/* ---------- The page ---------- */
function openMessages(id){
  dmMine();
  const me = state.account, write = t('dmWrite')(accountLabel(id));
  dm.open = id;
  const sheet = openKitchenSheet('account-sheet pf-directory dm-sheet', `
    <div class="dm-head"><button class="btn btn-ghost pf-back" data-profile>${esc(t('pfBack'))}</button>
      ${teamAvatar(id, 'team-av')}<b dir="auto">${esc(accountLabel(id))}</b>
      <button type="button" class="dm-x" data-dm-close aria-label="${esc(t('shortClose'))}">${dmSvg('<path d="M6 6l12 12M18 6 6 18"/>', 16)}</button></div>
    <div class="dm-thread" role="log" aria-live="polite">${loadingLines(3)}</div>
    <form class="dm-compose"><button type="button" class="dm-tool" data-dm-add aria-label="${esc(t('dmPhotoAdd'))}" title="${esc(t('dmPhotoAdd'))}">${dmSvg('<path d="M12 5v14M5 12h14"/>')}</button>
      <textarea rows="1" maxlength="1000" dir="auto" enterkeyhint="enter" aria-label="${esc(write)}" placeholder="${esc(write)}"></textarea>
      ${dmCanRecord() ? `<button type="button" class="dm-tool dm-mic" data-dm-mic aria-label="${esc(t('dmVoiceStart'))}" title="${esc(t('dmVoiceStart'))}">${RV_MIC}</button>` : ''}
      <button class="dm-send" type="submit" aria-label="${esc(t('dmSend'))}">${dmSvg('<path d="M12 19V5M5 12l7-7 7 7"/>', 18)}</button></form>`, accountLabel(id));
  const panel = sheet.el.querySelector('.sel-panel'), thread = panel.querySelector('.dm-thread'), form = panel.querySelector('form'), box = form.querySelector('textarea');
  // The page is exactly the part of the screen that can be seen, so the keyboard takes room from the messages only.
  const vv = window.visualViewport;
  const fit = ()=>{
    const end = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80, keys = !!vv && window.innerHeight - vv.height > 120;
    panel.classList.toggle('keys', keys);
    if(vv && vv.scale < 1.05){ panel.style.setProperty('--dm-top', Math.max(0, vv.offsetTop) + 'px'); panel.style.setProperty('--dm-h', vv.height + 'px'); }
    if(end) thread.scrollTop = thread.scrollHeight;
  };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit();
  const watch = new ResizeObserver(()=>{ if(thread._end) thread.scrollTop = thread.scrollHeight; }); watch.observe(thread);
  thread.addEventListener('scroll', ()=>{ thread._end = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80; }, {passive:true}); thread._end = true;
  const gone = new MutationObserver(()=>{ if(sheet.el.isConnected && !sheet.el.classList.contains('out')) return; gone.disconnect(); watch.disconnect(); vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); if(dmRec?.form === form) dmRecStop(); dmSoundStop(); if(dm.open === id && !document.querySelector('.dm-sheet:not(.out)')) dm.open = null; });
  gone.observe(document.body, {childList:true}); gone.observe(sheet.el, {attributes:true, attributeFilter:['class']});
  thread.addEventListener('click', e=>{
    const b = e.target.closest('[data-dm-earlier]'), photo = e.target.closest('[data-dm-photo]'), voice = e.target.closest('.dm-play');
    const of = x=>(dm.threads[id] || []).find(m=>String(m.id) === x);
    if(b){ b.disabled = true; dmEarlier(id, thread); }
    else if(photo){ const m = of(photo.dataset.dmPhoto); if(m) dmPhotoView(dmLink(m)); }
    else if(voice){ const m = of(voice.closest('.dm-voice').dataset.dmVoice); if(m) dmSoundPlay(m); }
  });
  panel.querySelector('[data-dm-close]').onclick = ()=>sheet.close();
  panel.querySelector('[data-profile]').onclick = ()=>{ dm.open = null; openTeamMember(id); };
  form.querySelector('[data-dm-add]').onclick = ()=>dmPickPhotos(id);
  form.querySelector('[data-dm-mic]')?.addEventListener('click', ()=>dmRecStart(id, form));
  // Buttons never take the keyboard away while she is writing.
  form.addEventListener('pointerdown', e=>{ if(e.target.closest('.dm-send')) e.preventDefault(); });
  const grow = ()=>{ box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 140) + 'px'; form.classList.toggle('writing', !!box.value.trim()); form.querySelector('.dm-send').disabled = !box.value.trim(); };
  box.oninput = grow; grow();
  box.onkeydown = e=>{ if(e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches){ e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async e=>{
    e.preventDefault();
    const text = box.value.trim();
    if(!text || state.account !== me) return;
    if(appOffline()){ toast(t('olOffline'), 'warn'); return; }
    box.value = ''; grow();
    if(!await dmSend(id, {text}, {text}) && !box.value){ box.value = text; grow(); }
  };
  if(dm.threads[id]) dmPaint(id, {end:true});
  requestAnimationFrame(()=>{ thread.scrollTop = thread.scrollHeight; if(matchMedia('(hover:hover)').matches) box.focus({preventScroll:true}); });
  dmRefresh(id);
}

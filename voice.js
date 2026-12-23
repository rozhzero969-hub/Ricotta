/* Speaking to Rico (Rozh, 2026-12-23): tap the microphone and talk, or hold it while you talk. What you said is
   written down in English or Arabic and goes to Rico as if you had typed it. Rico never speaks. While you talk,
   his light moves with your voice. The sound leaves this device once, only to be written down, and is kept
   nowhere. Depends on: assistant.js (ricoAsk, aiConsent), sky.js (pageSky), api, t. */
const RV_MAX = 60, RV_MIC = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21"/></svg>`;
const rvCan = ()=> !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
const rvButton = ()=> rvCan() ? `<button type="button" class="rv-mic" data-rv aria-label="${esc(t('rvTalk'))}" title="${esc(t('rvHint'))}" ${rico.streaming ? 'disabled' : ''}>${RV_MIC}</button>` : '';
let rv = null;   // the recording going on
function rvBind(form){
  const b = form?.querySelector('[data-rv]'); if(!b) return;
  if(rv?.bar && rv.kind === rvKind(form) && !rv.bar.isConnected){ rv.form = form; form.append(rv.bar); form.classList.add('rv-on'); }   // the page was drawn again meanwhile
  let down = 0;
  b.onpointerdown = e=>{
    if(e.button || b.disabled) return;
    down = Date.now(); try{ b.setPointerCapture(e.pointerId); }catch(_){ /* already up */ }
    rvStart(form);
  };
  // Held and let go: that was all. Let go before the microphone was ready, or a tap: it keeps listening.
  b.onpointerup = ()=>{ if(rv && down && Date.now() - down > 350 && rv.live && !rv.asked) rvFinish(); down = 0; };
  b.oncontextmenu = e=>e.preventDefault();
  b.onclick = e=>{ if(e.detail === 0 && !b.disabled) rvStart(form); };   // from the keyboard
}
const rvKind = form=> form.id === 'ricoComposer' ? 'page' : 'mini';
async function rvStart(form){
  if(rv || rico.streaming || !state.account || offlineBlocked('offlineRicoNet')) return;
  const me = rv = {form, kind:rvKind(form), account:state.account, live:false, asked:false, level:0, bars:[], chunks:[]};
  const AC = window.AudioContext || window.webkitAudioContext;
  try{ me.ctx = new AC(); me.ctx.resume?.(); }catch(_){ /* made again below */ }
  if(!aiConsented()){ me.asked = true; if(!await aiConsent() || rv !== me){ if(rv === me) rvStop(); return; } }
  rvBar(me);   // seen at once; it starts moving when the microphone is ready
  const ask = setTimeout(()=>{ me.asked = true; }, 700);   // the phone is asking for the microphone: the finger has left the button
  let stream;
  try{ stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true}}); }
  catch(e){ clearTimeout(ask); if(rv === me){ rvStop(); toast(t(e?.name === 'NotFoundError' ? 'rvNoMic' : 'rvDenied'), 'warn'); } return; }
  clearTimeout(ask);
  if(rv !== me){ stream.getTracks().forEach(x=>x.stop()); return; }
  me.stream = stream; me.ctx ||= new AC();
  try{
    const an = me.ctx.createAnalyser(); an.fftSize = 512; me.ctx.createMediaStreamSource(stream).connect(an); me.an = an; me.buf = new Uint8Array(an.fftSize);
    me.rec = new MediaRecorder(stream); me.rec.ondataavailable = e=>{ if(e.data?.size) me.chunks.push(e.data); };
    me.rec.onerror = ()=>{ if(rv === me){ rvStop(); toast(t('rvFailed'), 'error'); } };
    me.rec.start();
  }catch(_){ rvStop(); toast(t('rvFailed'), 'error'); return; }
  me.live = true; me.at = performance.now(); me.bar.classList.add('live'); me.bar.querySelector('.rv-ok').disabled = false; me.go(); haptic?.('light'); playSmall('listenOn');
}
function rvBar(me){
  const bar = me.bar = document.createElement('div'); bar.className = 'rv-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', t('rvListening'));
  bar.innerHTML = `<button type="button" class="rv-x" aria-label="${esc(t('rvCancel'))}" title="${esc(t('rvCancel'))}">${ICON_CLOSE_SM}</button><canvas class="rv-wave" aria-hidden="true"></canvas><span class="rv-say rico-shimmer" hidden>${esc(t('rvWriting'))}</span><time class="rv-time">0:00</time><button type="button" class="rv-ok" disabled aria-label="${esc(t('rvSend'))}" title="${esc(t('rvSend'))}">${ICON_SEND_UP}</button><span class="sr-only" role="status">${esc(t('rvListening'))}</span>`;
  bar.querySelector('.rv-x').onclick = ()=>rvStop(); bar.querySelector('.rv-ok').onclick = ()=>rvFinish();
  me.form.append(bar); me.form.classList.add('rv-on');
  bar.querySelector('.rv-x').focus({preventScroll:true});
  const cv = bar.querySelector('canvas'), g = cv.getContext('2d'), clock = bar.querySelector('time'); let push = 0, peak = 0, gone = 0;
  const tick = now=>{
    if(rv !== me || !me.live) return;
    // The chat was closed or the page left: nobody is being listened to any more.
    if(!bar.isConnected || document.hidden || state.account !== me.account){ gone ||= now; if(now - gone > 600 || state.account !== me.account) return rvStop(); } else gone = 0;
    me.raf = requestAnimationFrame(tick);
    me.an.getByteTimeDomainData(me.buf);
    let sum = 0; for(const x of me.buf) sum += (x - 128) * (x - 128);
    const loud = Math.min(1, Math.sqrt(sum / me.buf.length) / 128 * 5.500);
    me.level += (loud - me.level) * (loud > me.level ? .32 : .09); peak = Math.max(peak, loud); me.loudest = Math.max(me.loudest || 0, loud);
    pageSky.voice(me.level);
    if(now - push > 55){
      push = now; me.bars.push(peak); peak = 0;
      const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1), n = Math.max(1, Math.floor(w / 5)); if(me.bars.length > 200) me.bars.splice(0, 60);
      if(cv.width !== Math.round(w * k)){ cv.width = Math.round(w * k); cv.height = Math.round(h * k); me.ink = getComputedStyle(cv).color; }
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = me.ink;
      const last = me.bars.slice(-n);
      for(let i = 0; i < n; i++){ const v = last[last.length - 1 - i], bh = v === undefined ? 3 : Math.max(3, v * h), x = w - 4 - i * 5; g.globalAlpha = v === undefined ? .25 : 1; g.fillRect(x, (h - bh) / 2, 2.5, bh); }
    }
    const s = Math.floor((now - me.at) / 1000), said = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if(clock.textContent !== said) clock.textContent = said;
    if(s >= RV_MAX) rvFinish();
  };
  me.go = ()=>{ if(bar.contains(document.activeElement)) bar.querySelector('.rv-ok').focus({preventScroll:true}); me.raf = requestAnimationFrame(tick); };
}
/* Everything off, nothing sent. Also when signing out. */
function rvStop(){
  const me = rv; if(!me) return;
  if(me.live) playSmall('listenOff');
  rv = null; me.live = false; cancelAnimationFrame(me.raf); pageSky.voice(0);
  try{ if(me.rec?.state !== 'inactive') me.rec?.stop(); }catch(_){ /* already stopped */ }
  me.stream?.getTracks().forEach(x=>x.stop()); me.ctx?.close?.().catch?.(()=>{});
  me.bar?.remove(); me.form?.classList.remove('rv-on');
}
async function rvFinish(){
  const me = rv; if(!me?.live) return;
  playSmall('listenOff'); me.live = false; cancelAnimationFrame(me.raf); pageSky.voice(0);
  const long = performance.now() - me.at, b = me.bar;
  const ended = new Promise(r=>{ me.rec.onstop = r; setTimeout(r, 1500); });
  try{ me.rec.stop(); }catch(_){ /* already stopped */ }
  await ended; me.stream.getTracks().forEach(x=>x.stop());
  if(rv !== me) return;
  if(long < 400 || me.loudest < .02){ rvStop(); toast(t('rvNothing'), 'warn'); return; }
  b.querySelector('canvas').hidden = true; b.querySelector('time').hidden = true; b.querySelector('.rv-ok').hidden = true; b.querySelector('.rv-say').hidden = false; b.querySelector('[role=status]').textContent = t('rvWriting'); b.querySelector('.rv-x').focus({preventScroll:true});
  let r = null;
  try{ const audio = await rvWav(me.ctx, new Blob(me.chunks, {type:me.rec.mimeType})); if(rv !== me) return; r = await api('assistant/voice', {method:'POST', body:{audio}, quiet:true}); }
  catch(_){ r = {ok:false}; }
  if(rv !== me || me.account !== state.account) return;
  const {form} = me; rvStop();
  if(!r.ok){ toast(t(r.status === 429 ? 'rvMany' : 'rvFailed'), 'error'); return; }
  if(!r.data?.text){ toast(t(r.data?.heard === 'other' ? 'rvOther' : 'rvNothing'), 'warn'); return; }
  const input = form.querySelector('textarea'), text = [input.value.trim(), r.data.text].filter(Boolean).join(' ').slice(0, 2000);
  if(rico.streaming || !form.isConnected){ if(form.isConnected){ input.value = text; input.dispatchEvent(new Event('input', {bubbles:true})); } return; }
  // Spoken words never count as "send my order" typed by hand: they always go to Rico, who asks first.
  if(me.kind === 'page' && !ricoReviewSendIntent(text)){ input.value = text; input.dispatchEvent(new Event('input', {bubbles:true})); form.requestSubmit(); return; }
  input.value = ''; input.dispatchEvent(new Event('input', {bubbles:true})); ricoAsk(text);
}
/* The recording as a small plain sound file: one channel, 16,000 samples a second. */
async function rvWav(ctx, blob){
  const src = await ctx.decodeAudioData(await blob.arrayBuffer()), rate = 16000, n = Math.min(Math.ceil(src.duration * rate), rate * RV_MAX);
  const off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.max(1, n), rate), node = off.createBufferSource();
  node.buffer = src; node.connect(off.destination); node.start();
  const pcm = (await off.startRendering()).getChannelData(0), out = new DataView(new ArrayBuffer(44 + pcm.length * 2)), put = (at, s)=>{ for(let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); put(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); put(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for(let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Promise((ok, no)=>{ const f = new FileReader(); f.onload = ()=>ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(new Blob([out.buffer])); });
}
document.addEventListener('keydown', e=>{ if(e.key === 'Escape' && rv){ e.preventDefault(); e.stopPropagation(); rvStop(); } }, true);

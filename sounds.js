/* Sounds, made by the app itself (nothing is downloaded).
     + and -           a soft tap (+ a touch higher than -)
     orders sent       a rising C-E-G-C chime
     Rico replies      two soft notes, up
     something wrong   two low notes, down (a failed save)
     signing in        a soft tap for each digit, two light notes for the right PIN, two dull bells for a wrong one
     a milestone       a short fanfare (rare on purpose)
     undo              the order chime falling back down
     a notification    three round notes, like a small glass bell
     sending, work, messages (Rozh's picks, 2026-12-24)   the small ones at the end of this file
   Each one can be turned on or off per device on the Settings. On
   iPhone they follow the silent switch like any app. Browsers only allow
   sound once the person has touched the page, so the audio is (re)started
   on every touch until it is running. */
const SOUND_KEYS = {qty:'soundQty', sent:'soundSent', rico:'soundRico', error:'soundError', milestone:'soundMilestone', undo:'soundUndo', notify:'soundNotify', chat:'soundChat', work:'soundWork'};
let soundCtx = null, soundOut = null, lastTick = 0;

// They are account settings (features.js) and start on.
function soundOn(which){ return typeof featureOn === 'function' ? featureOn(SOUND_KEYS[which]) : true; }
function setSoundOn(which, on){ setFeature(SOUND_KEYS[which], on); }

function soundContext(){
  if(!soundCtx){
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return null;
    // "ambient": quiet in silent mode, and never stops music that is playing.
    try{ if(navigator.audioSession) navigator.audioSession.type = 'ambient'; }catch(_){}
    soundCtx = new AC();
    soundOut = soundCtx.createGain();
    soundOut.gain.value = .6;
    soundOut.connect(soundCtx.destination);
  }
  if(soundCtx.state !== 'running') soundCtx.resume().catch(()=>{});
  return soundCtx;
}
// iPhone only lets audio start from a finished touch (touchend / click), not
// from the moment the finger lands, so every kind of touch gets a chance.
['pointerdown','touchend','click'].forEach(type=>document.addEventListener(type, ()=>{
  if(soundCtx?.state !== 'running' && Object.keys(SOUND_KEYS).some(soundOn)) soundContext();
}, {passive:true, capture:true}));

function soundTone(f, dur, gain, at = 0, type = 'sine', slideTo = 0){
  const c = soundContext();
  if(!c) return;
  const t = c.currentTime + at + .005;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + .005);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(soundOut);
  o.start(t); o.stop(t + dur + .02);
}

/* Words for the iPhone app (RicottaViewController.swift). It accepts only these and sends nothing
   back; in a browser they go nowhere.
   - Haptics, used sparingly as Apple's apps do: a tick when an amount changes, a success tap when
     the orders are sent, an error buzz for a wrong PIN and a bump when the press-and-hold menu opens.
   - The page's look (the dark green loading screen, then dark or light), so the app paints the same colour
     behind the page and the status bar text stays readable.
   - The Mac app only (MainWindowController.swift): "Always see-through" switched in Settings, and a press
     or double-click on an empty part of the top bar or sidebar, which moves or zooms the window, and the
     Dock icon and colour theme chosen in Settings (icon:ricotta-mark, theme:beauty). Rico's reminders and
     the monthly report for the desktop widget go as small objects that the app checks field by field. */
const MAC_THEMES = ['ricotta','cosmetic','beauty','glass','blue'];
// The Dock icons in their groups (Ricotta, Shayda Cosmetic, Shayda Beauty), in the same order as the Mac
// app's View > App Icon menu (Choices.swift). The first is the default.
// Ricotta R (ricotta-mark) was removed on 2026-12-03; a Mac still set to it switches to the default.
const MAC_ICON_GROUPS = [['ricotta','ricotta-cheese','ricotta-word'],['cosmetic-ink','cosmetic-pearl','cosmetic-signature'],['beauty-feather','beauty-gold','beauty-signature']];
const MAC_ICONS = MAC_ICON_GROUPS.flat();
const NATIVE_WORDS = ['selection','light','medium','success','warning','error','page-splash','page-dark','page-light','see-through-on','see-through-off','window-drag','window-zoom',
  ...MAC_ICONS.map(n=>'icon:' + n), ...MAC_THEMES.map(n=>'theme:' + n)];
function tellApp(word){
  try{ if(NATIVE_WORDS.includes(word)) window.webkit?.messageHandlers?.ricotta?.postMessage(word); }catch(_){ /* never interrupt the app */ }
}
const haptic = kind=>tellApp(kind);

/* + and -: a soft, round tap. Holding a button repeats quickly, so ticks
   closer than 45 ms apart are skipped to keep it gentle. */
function playQtyTick(up){
  if(!soundOn('qty')) return;
  const now = performance.now();
  if(now - lastTick < 45) return;
  lastTick = now;
  soundTone(up ? 1150 : 900, .045, .22);
}

/* All orders sent: C, E, G, C rising, each with a quiet bell overtone. */
function playOrdersSent(){
  if(!soundOn('sent')) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i)=>{
    soundTone(f, .6, .16, i * .085);
    soundTone(f * 2.01, .36, .04, i * .085);
  });
}

/* Rico's answer arrived: E then A, soft. */
function playRicoReply(){
  if(!soundOn('rico')) return;
  soundTone(1318.5, .35, .14); soundTone(1760, .5, .12, .12);
}
/* Something went wrong: two low notes, never loud. */
function playError(){
  if(!soundOn('error')) return;
  soundTone(220, .12, .2, 0, 'triangle'); soundTone(196, .16, .2, .13, 'triangle');
}
/* Signing in (Rozh's picks from the "Sign-in sounds" page, 2026-12-22: typing A, correct A, wrong B). Nobody is
   signed in yet, so these are on for everyone; an iPhone's silent switch still quiets them.
   Each digit is a round tap, a touch higher than the one before; taking one away is lower. */
function playPinDigit(i, wait = 0){
  const f = i < 0 ? 620 : 900 + i * 22;
  soundTone(f, .055, .5, wait, 'sine', i < 0 ? 480 : f - 140);
}
function playPinRight(){ soundTone(784, .3, .4); soundTone(1174.7, .5, .4, .11); }
function playPinWrong(){
  [[622.3, .28, 0, .4], [466.2, .31, .13, .6]].forEach(([f, g, at, dur])=>[[1, 1, 1], [2.01, .4, .7], [3.02, .18, .45], [4.2, .1, .25]]
    .forEach(([m, k, l])=>soundTone(f * m, dur * l, g * k, at)));
}
/* Something new for you (Rico wrote, a message from someone, a note): D, A, D, round and short. Several that
   arrive together ring once. */
let lastNotify = -1e9;
function playNotify(){
  if(!soundOn('notify') || performance.now() - lastNotify < 6000) return;
  lastNotify = performance.now();
  [[587.33, 0, .2], [880, .1, .2], [1174.66, .2, .24]].forEach(([f, at, g], i)=>{
    const long = i === 2 ? .85 : .4;
    soundTone(f, long, g, at); soundTone(f * 2, long * .5, g * .22, at); soundTone(f * 4.02, .09, g * .16, at);
  });
}
/* A streak goal: C E G C E. */
function playMilestone(){
  if(!soundOn('milestone')) return;
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i)=>{ soundTone(f, .7, .13, i * .09); soundTone(f * 2.01, .42, .03, i * .09); });
}
/* Undo: the order chime going back down. */
function playUndo(){
  if(!soundOn('undo')) return;
  [1046.5, 783.99, 659.25].forEach((f, i)=>{ soundTone(f, .4, .12, i * .07); soundTone(f * 2.01, .24, .03, i * .07); });
}

/* Rozh's picks from the "Sending, security check and sounds" page (2026-12-24). None of them plays for changing
   pages, scrolling or opening popups. Each belongs to a switch in Settings; the security check has none, like the
   other sign-in sounds. */
const soundBell = (f, at, dur, g)=>{ soundTone(f, dur, g, at); soundTone(f * 2.01, dur * .55, g * .24, at); soundTone(f * 4.02, .08, g * .14, at); };
const SMALL_SOUNDS = {
  ready:['sent', ()=>{ soundBell(392, 0, .5, .2); soundBell(587.3, .12, .8, .22); }],
  one:['sent', n=>soundBell([523.3, 587.3, 659.3, 698.5, 784][Math.min(4, n)], 0, .35, .2)],   // a step higher for each supplier
  pass:[null, ()=>{ soundTone(180, .05, .45, 0, 'triangle', 90); soundTone(1500, .03, .12, .012); soundBell(440, .13, .7, .2); }],
  found:['work', ()=>{ soundTone(988, .09, .26); soundTone(1318.5, .2, .26, .085); }],
  receipt:['work', ()=>{ soundBell(659.3, 0, .35, .18); soundBell(880, .1, .6, .2); }],
  move:['work', ()=>{ soundTone(440, .22, .24, 0, 'sine', 523); soundTone(659.3, .45, .22, .16); }],
  price:['work', ()=>{ soundBell(523.3, 0, .4, .17); soundBell(466.2, .15, .7, .18); }],
  drop:['work', ()=>{ soundTone(240, .075, .5, 0, 'sine', 150); soundTone(900, .02, .09, .005); }],
  dmOut:['chat', ()=>soundTone(620, .1, .26, 0, 'sine', 1080)],
  dmIn:['chat', ()=>{ soundTone(880, .12, .2, 0, 'sine', 700); soundTone(1046.5, .22, .18, .09); }],
  listenOn:['rico', ()=>soundTone(523, .14, .22, 0, 'sine', 784)],
  listenOff:['rico', ()=>soundTone(784, .16, .2, 0, 'sine', 523)],
};
function playSmall(name, x){
  const [key, play] = SMALL_SOUNDS[name];
  if(key && !soundOn(key)) return;
  // These say what happened themselves, so the notification bell for the same news stays quiet.
  if(['receipt', 'move', 'price'].includes(name)) lastNotify = performance.now();
  try{ play(x); }catch(_){ /* a sound never stops the work */ }
}
/* Rico finished something while the app was open: newly saved receipts or finished transfers in a fresh list. */
function playIfDone(before, now, status, name){
  if(document.hidden || !before.length) return;
  const was = new Map(before.map(x=>[x.id, x.status]));
  if(now.some(x=>x.status === status && was.has(x.id) && was.get(x.id) !== status && (x.mode || 'real') !== 'practice')) playSmall(name);
}

import { createServer } from 'node:http';
import { verifyWatchTicket } from '../supabase/functions/_shared/rico-watch.js';

export const WATCH_PORT = 17692;
const ORDERS_ORIGIN = 'https://rozhzero969-hub.github.io';
const localHost = '127.0.0.1';

export async function setupWatchCursor(page, origin) {
  await page.addInitScript(origin => {
    if(location.origin !== origin || window.top !== window) return;
    const mark = (x, y, mode) => { window.__ricoWatchPointer = [x / innerWidth, y / innerHeight, mode, performance.now()]; };
    addEventListener('pointermove', event => {
      if(event.isTrusted) mark(event.clientX, event.clientY, 'point');
    }, {passive:true});
    addEventListener('pointerdown', event => {
      if(event.isTrusted) mark(event.clientX, event.clientY, 'press');
    }, {passive:true});
    const typing = event => {
      const field = event.target;
      if(!event.isTrusted || !field.matches?.('input:not([type=password]):not([type=checkbox]), textarea, [contenteditable=true]')) return;
      const rect = field.getBoundingClientRect();
      if(rect.width && rect.height) mark(rect.left + rect.width / 2, rect.top + rect.height / 2, 'type');
    };
    addEventListener('focusin', typing);
    addEventListener('input', typing);
    // A pick in a list (selectOption) moves no mouse and types nothing: the pointer goes to that list.
    addEventListener('change', event => {
      const field = event.target;
      if(!field.matches?.('select')) return;
      const rect = field.getBoundingClientRect();
      if(rect.width && rect.height) mark(rect.left + rect.width / 2, rect.top + rect.height / 2, 'type');
    });
    // Anything that can change the picture bumps a counter, so a viewer that already has the latest
    // picture is told "the same" without a new screenshot (see captureWatchFrame's since).
    window.__ricoWatchTick = 0;
    const bump = () => { window.__ricoWatchTick++; };
    // (Taking a screenshot hides the typing caret for a moment by setting caret-color on the box: that is
    // not a change anyone sees, so it is not counted.)
    const noCaret = v => String(v ?? '').replace(/caret-color:[^;]*;?/g, '').trim();
    const real = records => records.some(r => !(r.type === 'attributes' && r.attributeName === 'style' &&
      noCaret(r.oldValue) === noCaret(r.target.getAttribute('style'))));
    const seen = new MutationObserver(records => { if (real(records)) bump(); });
    seen.observe(document, { subtree:true, childList:true, attributes:true, attributeOldValue:true, characterData:true });
    // Changes not yet reported to the observer are counted now (it reports a moment later otherwise).
    window.__ricoWatchFlush = () => { if (real(seen.takeRecords())) bump(); };
    for (const type of ['scroll', 'input', 'resize', 'pointermove', 'pointerdown', 'focusin', 'focusout', 'load']) addEventListener(type, bump, {capture:true, passive:true});
  }, origin);
}

/* {since}: the state of the last picture this viewer got ({identity, tick}). When the page is the same
   one, nothing in it changed and nothing is moving on it, the answer is {same:true} with no screenshot
   at all (only the pointer, which the viewer draws itself). The page checks still run first. */
export async function captureWatchFrame(page, origin, isSignedIn, quality = 63, timeout = 1000, since = null) {
  const safePage = () => page.evaluate(expected => {
    if(location.origin !== expected || !/^\/inventory(?:\/|$)/.test(location.pathname) ||
      document.readyState === 'loading' || document.querySelector('input[type=password]')) return null;
    const pointer = window.__ricoWatchPointer?.slice();
    if(pointer?.[2] === 'press' && performance.now() - pointer[3] > 220) pointer[2] = 'point';
    window.__ricoWatchFlush?.();
    const moving = typeof document.getAnimations === 'function' && document.getAnimations().some(a => a.playState === 'running');
    return { identity: location.href + ':' + performance.timeOrigin, pointer: pointer?.slice(0, 3), tick: window.__ricoWatchTick ?? null, moving };
  }, origin).catch(() => null);
  if (!isSignedIn()) return null;
  const before = await safePage();
  if (!before) return null;
  if (since && before.tick != null && !before.moving && since.identity === before.identity && since.tick === before.tick)
    return { same: true, identity: before.identity, tick: before.tick, pointer: validPointer(before.pointer) };
  const image = await page.screenshot({ type: 'jpeg', quality, scale: 'css', timeout });
  const after = await safePage();
  if (!isSignedIn() || before.identity !== after?.identity) return null;
  // The state the picture shows: if anything changed while it was taken, the older count is kept, so
  // the next look takes a new picture.
  return { image, pointer: validPointer(after.pointer), identity: after.identity, tick: before.tick === after.tick ? after.tick : null };
}
/* The live window on the Mac asks up to 7 times a second. While nothing on the page changed, it gets
   the last picture again instead of a new screenshot (a new one at least every 20 s, in case). The page
   checks run every time. */
export function cachedCapture(page, origin, isSignedIn, quality = 63) {
  let last = null;
  return async () => {
    const since = last && Date.now() - last.at < REMOTE_RESEND_MS ? last.state : null;
    const f = await captureWatchFrame(page, origin, isSignedIn, quality, 1000, since);
    if (!f) { last = null; return null; }
    if (f.same) return { image: last.image, pointer: f.pointer };
    last = { image: f.image, at: Date.now(), state: f.tick != null ? { identity: f.identity, tick: f.tick } : null };
    return { image: f.image, pointer: f.pointer };
  };
}
const validPointer = raw => Array.isArray(raw) && raw.length === 3 &&
  raw.slice(0, 2).every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
  ['point', 'press', 'type'].includes(raw[2]) ? raw : null;

/* What Gemini sends to a viewer on another device: the picture only when the screen or his hand changed since
   the last one he sent (and again every 20 s, in case); otherwise "same", a few bytes instead of ~100 KB. */
export const REMOTE_RESEND_MS = 20_000;
export function remoteFrameBody(shot, sent, at = Date.now()) {
  if (!shot) return { image: '' };
  // No new picture was taken: nothing changed on the page, not even the pointer (moving it counts as a
  // change), and the last picture sent is still recent (the caller only asks that way then).
  if (shot.same) return { same: true };
  if (sent && shot.pointer === sent.pointer && at - sent.at < REMOTE_RESEND_MS && shot.image.equals(sent.image)) return { same: true };
  return { image: shot.image.toString('base64'), pointer: shot.pointer };
}

/* "x,y,mode" with short numbers. The Mac app only lets through numbers of up to 12 characters, and a raw
   share like 0.4513888888888889 is 18: every position was dropped there and the pointer never showed. */
export function pointerHeader(pointer) {
  if (!Array.isArray(pointer) || pointer.length < 2) return '';
  const [x, y, mode] = pointer;
  return [Number(x).toFixed(4), Number(y).toFixed(4), ...(mode ? [mode] : [])].join(',');
}
/* Someone has the live window open: a frame was asked for in the last 3 seconds. */
let lastWatched = -Infinity;
export const isWatched = () => performance.now() - lastWatched < 3000;
/* Someone is watching from another device (the frames go through the server): Gemini's hand glides too. */
export const markWatched = () => { lastWatched = performance.now(); };

/* Gemini's pointer needs no extra steps while he types: focusing a box, typing in it or picking in a list
   marks the pointer on that box in the page itself (setupWatchCursor), and clicks move his mouse anyway.
   The smooth, hand-like movement is drawn in the window (rrWatchCursor in receipts.js). Earlier he looked
   up each box and moved the mouse to it before typing (up to 300 ms a box while watched); that is gone,
   so watching never slows a receipt down. */

export function startWatchServer({ secret, capture, port = WATCH_PORT, origin = ORDERS_ORIGIN, onError = () => {} }) {
  let capturing = false, lastCapture = -Infinity;
  const server = createServer({ maxHeaderSize: 4096, requestTimeout: 4000 }, async (req, res) => {
    const send = (code, body, headers = {}) => {
      if (res.destroyed) return;
      res.writeHead(code, { 'Cache-Control': 'no-store', ...headers });
      res.end(body);
    };
    if (req.headers.origin !== origin || req.headers.host !== localHost + ':' + server.address()?.port) {
      send(403);
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Expose-Headers', 'X-Rico-Pointer');
    res.setHeader('Vary', 'Origin');
    if (!['/ready', '/frame'].includes(req.url)) { send(404); return; }
    if (req.method === 'OPTIONS') {
      send(204, undefined, { 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Max-Age': '60' });
      return;
    }
    if (req.method !== 'GET') { send(405); return; }
    if (req.url === '/ready') { send(204); return; }
    try {
      const ticket = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      if (!await verifyWatchTicket(secret, ticket)) { send(401); return; }
      if (capturing || performance.now() - lastCapture < 140) { send(429); return; }
      capturing = true;
      lastCapture = performance.now();
      let frame;
      try { frame = await capture(); } finally { capturing = false; }
      if (!frame) { send(204); return; }
      lastWatched = performance.now();
      send(200, frame.image, { 'Content-Type': 'image/jpeg', 'X-Rico-Pointer': pointerHeader(frame.pointer) });
    } catch {
      send(503);
    }
  });
  server.on('error', onError);
  server.maxConnections = 10;
  return server.listen(port, localHost);
}

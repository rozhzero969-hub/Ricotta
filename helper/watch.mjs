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
  }, origin);
}

export async function captureWatchFrame(page, origin, isSignedIn, quality = 63) {
  const safePage = () => page.evaluate(expected => {
    if(location.origin !== expected || !/^\/inventory(?:\/|$)/.test(location.pathname) ||
      document.readyState === 'loading' || document.querySelector('input[type=password]')) return null;
    const pointer = window.__ricoWatchPointer?.slice();
    if(pointer?.[2] === 'press' && performance.now() - pointer[3] > 220) pointer[2] = 'point';
    return { identity: location.href + ':' + performance.timeOrigin, pointer: pointer?.slice(0, 3) };
  }, origin).catch(() => null);
  if (!isSignedIn()) return null;
  const before = await safePage();
  if (!before) return null;
  const image = await page.screenshot({ type: 'jpeg', quality, scale: 'css', timeout: 1000 });
  const after = await safePage();
  if (!isSignedIn() || before.identity !== after?.identity) return null;
  const raw = after.pointer;
  const pointer = Array.isArray(raw) && raw.length === 3 &&
    raw.slice(0, 2).every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
    ['point', 'press', 'type'].includes(raw[2]) ? raw : null;
  return { image, pointer };
}

/* What Ricotta Assistant sends to a viewer on another device: the picture only when the screen or his hand changed since
   the last one he sent (and again every 20 s, in case); otherwise "same", a few bytes instead of ~100 KB. */
export const REMOTE_RESEND_MS = 20_000;
export function remoteFrameBody(shot, sent, at = Date.now()) {
  if (!shot) return { image: '' };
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
/* Someone is watching from another device (the frames go through the server): Ricotta Assistant's hand glides too. */
export const markWatched = () => { lastWatched = performance.now(); };

/* Ricotta Assistant's pointer, at full speed. Clicks already move his mouse to the middle of what he clicks; before he
   types into a box (which moves no mouse) the pointer is put on that box in one step, so the live window
   knows where he is. Nothing waits for it: the smooth, hand-like movement is drawn in the window itself
   (rrWatchCursor in receipts.js), never by slowing Ricotta Assistant down. Only while someone is watching. */
export function humanizePointer(page) {
  const place = async (locator) => {
    if (!isWatched()) return;
    const box = await locator.boundingBox({ timeout: 300 }).catch(() => null);
    if (box && box.width && box.height) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  const proto = Object.getPrototypeOf(page.locator('body'));
  for (const name of ['fill', 'selectOption', 'pressSequentially']) {
    const original = proto[name];
    if (typeof original !== 'function' || original.__ricoHand) continue;
    const wrapped = async function (...args) {
      if (this.page?.() === page) await place(this).catch(() => {});
      return original.apply(this, args);
    };
    wrapped.__ricoHand = true;
    proto[name] = wrapped;
  }
}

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

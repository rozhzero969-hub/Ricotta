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
      if(rect.width && rect.height) mark(rect.left + Math.min(18, rect.width / 2), rect.top + rect.height / 2, 'type');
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
/* Someone is watching from another device (the frames go through the server): Rico's hand glides too. */
export const markWatched = () => { lastWatched = performance.now(); };

/* Rico's hand: before a click or typing, the mouse glides to the spot the way a person moves it (quick
   start, gentle stop, a slight curve), so the pointer in the live window travels instead of jumping.
   Only while someone is watching; otherwise Rico goes straight there at full speed. */
export function humanizePointer(page) {
  let at = { x: 720, y: 480 };
  const glide = async (locator) => {
    if (!isWatched()) return;
    const box = await locator.boundingBox({ timeout: 800 }).catch(() => null);
    if (!box || !box.width || !box.height) return;
    const to = { x: box.x + Math.min(box.width / 2, 22 + Math.random() * 10), y: box.y + box.height / 2 + (Math.random() - 0.5) * Math.min(6, box.height / 3) };
    const dist = Math.hypot(to.x - at.x, to.y - at.y);
    if (dist < 3) return;
    const ms = Math.min(620, 170 + dist * 0.45), steps = Math.max(8, Math.round(ms / 16));
    // A small bend to the side, as a wrist makes.
    const bend = (Math.random() - 0.5) * Math.min(80, dist * 0.18), nx = -(to.y - at.y) / dist, ny = (to.x - at.x) / dist;
    const from = { ...at };
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = 1 - Math.pow(1 - t, 3), arc = Math.sin(Math.PI * t) * bend;
      await page.mouse.move(from.x + (to.x - from.x) * e + nx * arc, from.y + (to.y - from.y) * e + ny * arc);
      await new Promise((r) => setTimeout(r, ms / steps));
    }
    at = to;
  };
  const proto = Object.getPrototypeOf(page.locator('body'));
  for (const name of ['click', 'dblclick', 'fill', 'check', 'uncheck', 'selectOption', 'pressSequentially', 'hover']) {
    const original = proto[name];
    if (typeof original !== 'function' || original.__ricoHand) continue;
    const wrapped = async function (...args) {
      if (this.page?.() === page) await glide(this).catch(() => {});
      return original.apply(this, args);
    };
    wrapped.__ricoHand = true;
    proto[name] = wrapped;
  }
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) at = { x: 720, y: 480 }; });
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

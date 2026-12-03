import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { captureWatchFrame, humanizePointer, isWatched, pointerHeader, setupWatchCursor, startWatchServer } from '../helper/watch.mjs';
import { issueWatchTicket } from '../supabase/functions/_shared/rico-watch.js';

const browser = await chromium.launch();
const pos = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(req.url === '/inventory/login'
    ? '<input type="password" aria-label="Password">'
    : '<input aria-label="Invoice number">');
}).listen(0, '127.0.0.1');
let watch;
try {
  await once(pos, 'listening');
  const posOrigin = 'http://127.0.0.1:' + pos.address().port;
  const ordersOrigin = 'https://orders.example.test';
  const page = await browser.newPage();
  await setupWatchCursor(page, posOrigin);
  await page.goto(posOrigin + '/inventory/new-receipt');
  const invoice = page.getByRole('textbox', { name: 'Invoice number' });
  await invoice.hover();
  const capture = () => captureWatchFrame(page, posOrigin, () => true);
  assert.equal((await capture()).pointer?.[2], 'point');
  await invoice.click();
  await page.keyboard.type('1042');
  assert.equal(await invoice.inputValue(), '1042');
  assert.equal(await captureWatchFrame(page, posOrigin, () => false), null);

  const secret = 'local-viewer-fixture-secret';
  const { ticket } = await issueWatchTicket(secret);
  watch = startWatchServer({ secret, capture, port: 0, origin: ordersOrigin });
  await once(watch, 'listening');
  const endpoint = 'http://127.0.0.1:' + watch.address().port + '/frame';
  const headers = { origin: ordersOrigin, authorization: 'Bearer ' + ticket };
  assert.equal((await fetch(endpoint, { headers: { ...headers, origin: posOrigin } })).status, 403);
  assert.equal((await fetch(endpoint, { headers: { origin: ordersOrigin } })).status, 401);
  const frame = await fetch(endpoint, { headers });
  assert.equal(frame.status, 200);
  assert.equal(frame.headers.get('content-type'), 'image/jpeg');
  assert.equal(frame.headers.get('cache-control'), 'no-store');
  assert.match(frame.headers.get('x-rico-pointer'), /,type$/);
  assert.deepEqual([...new Uint8Array(await frame.arrayBuffer()).slice(0, 2)], [255, 216]);
  // View only: nothing can be sent to Ricotta Assistant's browser, and nothing but the picture leaves the Mac.
  assert.equal(frame.headers.get('set-cookie'), null);
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await fetch(endpoint, { method, headers, body: '{}' })).status, 405, method + ' is refused');
  for (const path of ['/click', '/type', '/goto', '/frame?x=1']) assert.equal((await fetch(endpoint.replace('/frame', path), { headers })).status, 404, path + ' does not exist');
  assert.equal(await invoice.inputValue(), '1042', 'the viewer never changes the page');
  const expired = (await issueWatchTicket(secret, Date.now() - 120_000)).ticket;
  assert.equal((await fetch(endpoint, { headers: { ...headers, authorization: 'Bearer ' + expired } })).status, 401, 'an old ticket is refused');
  // The pointer reaches the Mac app: it lets through only numbers of up to 12 characters (the installed
  // app's own rule), and the raw shares were 18, so every position was dropped and no pointer showed.
  const MAC_RULE = /^[0-9.]{1,12},[0-9.]{1,12}(,[a-z]{1,10})?$/;
  assert.match(frame.headers.get('x-rico-pointer'), MAC_RULE, 'the pointer passes the Mac app\'s check');
  assert.equal(pointerHeader([0.4513888888888889, 0.123456789, 'point']), '0.4514,0.1235,point');
  // While watched, the pointer goes to a box before Ricotta Assistant types in it, in one step: Ricotta Assistant never waits for it
  // (the smooth movement is drawn by the window). Not watched: nothing moves at all.
  humanizePointer(page);
  assert.equal(isWatched(), true, 'a frame was just asked for');
  await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div style="height:600px"></div><input aria-label="Supplier" style="position:absolute;left:900px;top:520px;width:220px">'); window.__path = []; addEventListener('pointermove', (e) => window.__path.push([e.clientX, e.clientY])); });
  const supplier = page.getByRole('textbox', { name: 'Supplier' });
  const t0 = performance.now();
  await supplier.fill('Corner Cake');
  const took = performance.now() - t0;
  const path = await page.evaluate(() => window.__path);
  assert.ok(path.length >= 1 && path.length <= 2, 'one move, not a slow glide (' + path.length + ' moves)');
  const end = path.at(-1);
  assert.ok(Math.abs(end[0] - 1010) < 3 && end[1] > 515 && end[1] < 545, 'it lands on the middle of the box');
  assert.ok(took < 400, 'typing is not slowed down (' + Math.round(took) + ' ms)');
  assert.match((await captureWatchFrame(page, posOrigin, () => true)).pointer.join(','), /,type$/);
  await new Promise((r) => setTimeout(r, 200));   // the window asks at most 7 times a second
  const shown = await fetch(endpoint, { headers });
  assert.match(shown.headers.get('x-rico-pointer'), MAC_RULE);
  await page.goto(posOrigin + '/inventory/login');
  assert.equal(await capture(), null, 'the viewer never captures a password form');
  await page.goto(posOrigin + '/login');
  assert.equal(await capture(), null, 'only inventory pages are visible');
  console.log('Watch Ricotta Assistant PASS: real browser frames, pointer and typing, pointer short enough for the Mac app, the pointer follows Ricotta Assistant without slowing him, private ticket, view only (no other methods or paths), expired tickets refused, and no login frames');
} finally {
  watch?.close();
  pos.close();
  await browser.close();
}

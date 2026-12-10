import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { captureWatchFrame, isWatched, pointerHeader, setupWatchCursor, startWatchServer } from '../helper/watch.mjs';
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
  // View only: nothing can be sent to Gemini's browser, and nothing but the picture leaves the Mac.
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
  // While watched, the pointer is on the box Gemini types in, with no extra step before typing (no box
  // lookup, no mouse move): the box's own focus marks it. And on a list he picks in.
  assert.equal(isWatched(), true, 'a frame was just asked for');
  await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div style="height:600px"></div><input aria-label="Supplier" style="position:absolute;left:900px;top:520px;width:220px;height:30px"><select aria-label="Zone" style="position:absolute;left:100px;top:300px;width:200px;height:30px"><option>A</option><option>B</option></select>'); window.__path = []; addEventListener('pointermove', (e) => window.__path.push([e.clientX, e.clientY])); });
  const supplier = page.getByRole('textbox', { name: 'Supplier' });
  const t0 = performance.now();
  await supplier.fill('Corner Cake');
  const took = performance.now() - t0;
  assert.equal((await page.evaluate(() => window.__path)).length, 0, 'no mouse moves were added to typing');
  const typed = (await captureWatchFrame(page, posOrigin, () => true)).pointer;
  assert.equal(typed[2], 'type');
  assert.ok(Math.abs(typed[0] * 1280 - 1010) < 4 && Math.abs(typed[1] * 720 - 535) < 4, 'the pointer is on the middle of the box: ' + typed);
  assert.ok(took < 400, 'typing is not slowed down (' + Math.round(took) + ' ms)');
  await page.getByRole('combobox', { name: 'Zone' }).selectOption('B');
  const picked = (await captureWatchFrame(page, posOrigin, () => true)).pointer;
  assert.ok(picked[2] === 'type' && Math.abs(picked[0] * 1280 - 200) < 4, 'a pick in a list puts the pointer on the list: ' + picked);
  assert.match((await captureWatchFrame(page, posOrigin, () => true)).pointer.join(','), /,type$/);
  await new Promise((r) => setTimeout(r, 200));   // the window asks at most 7 times a second
  const shown = await fetch(endpoint, { headers });
  assert.match(shown.headers.get('x-rico-pointer'), MAC_RULE);
  // Nothing changed since the last picture: "the same", with no screenshot taken at all.
  const first = await capture();
  assert.ok(first.image && first.tick != null);
  let shots = 0; const realShot = page.screenshot.bind(page);
  page.screenshot = (...a) => { shots++; return realShot(...a); };
  const same = await captureWatchFrame(page, posOrigin, () => true, 48, 1000, { identity: first.identity, tick: first.tick });
  assert.equal(same.same, true, 'unchanged page: the same');
  assert.equal(shots, 0, 'and no screenshot was taken');
  await supplier.fill('Corner Cake 2');
  const changed = await captureWatchFrame(page, posOrigin, () => true, 48, 1000, { identity: first.identity, tick: first.tick });
  assert.ok(changed.image, 'a change on the page: a new picture');
  // A running animation (a spinner) always gets a new picture.
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<i id="spin" style="display:inline-block;animation:s 1s linear infinite"></i><style>@keyframes s{to{transform:rotate(1turn)}}</style>'));
  const spun = await capture();
  assert.ok((await captureWatchFrame(page, posOrigin, () => true, 48, 1000, { identity: spun.identity, tick: spun.tick })).image, 'something moving: a new picture');
  // A sign-in appears while the picture is being taken (Telegram's screenshot uses this same check): the
  // picture is thrown away, nothing is returned to send.
  page.screenshot = async (...a) => { const img = await realShot(...a); await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<input type="password" aria-label="Password">')); return img; };
  assert.equal(await captureWatchFrame(page, posOrigin, () => true, 70, 5000), null, 'a password box that appears during the picture: nothing sent');
  page.screenshot = async (...a) => { const img = await realShot(...a); await page.evaluate(() => history.pushState(null, '', '/login')); return img; };
  await page.goto(posOrigin + '/inventory/new-receipt');
  assert.equal(await captureWatchFrame(page, posOrigin, () => true, 70, 5000), null, 'the page moving to a sign-in during the picture: nothing sent');
  page.screenshot = realShot;
  await page.goto(posOrigin + '/inventory/login');
  assert.equal(await capture(), null, 'the viewer never captures a password form');
  await page.goto(posOrigin + '/login');
  assert.equal(await capture(), null, 'only inventory pages are visible');
  console.log('Watch Gemini PASS: no screenshot when nothing changed, a sign-in appearing during a picture throws it away, real browser frames, pointer and typing, pointer short enough for the Mac app, the pointer follows Gemini without slowing him, private ticket, view only (no other methods or paths), expired tickets refused, and no login frames');
} finally {
  watch?.close();
  pos.close();
  await browser.close();
}

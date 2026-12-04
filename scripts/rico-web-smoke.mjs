/* Ricotta Assistant on the web and his newer abilities (2026-11-30), with every outside request mocked.
   - Web search and web fetch are offered to Claude Haiku only; the backups are told they can't browse.
   - Sources come only from what the search returned (cited first); a link is never invented.
   - Photos: only pages from this reply's results; the picture route serves only links the server signed,
     https only, never a private or local address (checked again after every redirect), only real image
     bytes of an allowed type, at most 3 MB.
   - A refused web tool falls back to a reply without browsing; a paused turn goes on.
   - convert_currency, recipe_what_if and day_summary follow the roles.
   Run: node scripts/rico-web-smoke.mjs */
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: () => '' } };
const web = await import('../supabase/functions/api/rico-web.ts');
const { _internals } = await import('../supabase/functions/api/assistant.ts');
const more = await import('../supabase/functions/api/rico-more.ts');

/* ---------- addresses ---------- */
for (const bad of ['http://example.com/a.jpg', 'https://localhost/a', 'https://127.0.0.1/a', 'https://10.0.0.5/a', 'https://192.168.1.1/a',
  'https://169.254.169.254/latest/meta-data', 'https://[::1]/a', 'https://[fd00::1]/a', 'https://[::ffff:127.0.0.1]/a', 'https://intranet/a',
  'https://metadata.google.internal/a', 'https://printer.local/a', 'https://2130706433/a', 'https://0x7f000001/a', 'https://user:pw@example.com/a',
  'https://example.com:8443/a', 'ftp://example.com/a', 'javascript:alert(1)', 'not a link'])
  assert.equal(web.safeUrl(bad), null, bad + ' is refused');
assert.ok(web.safeUrl('https://example.com/a.jpg'));
assert.ok(web.safeUrl('https://8.8.8.8/a'));
assert.equal(web.privateAddress('100.64.1.1'), true); assert.equal(web.privateAddress('1.1.1.1'), false);
assert.equal(web.privateAddress('fe80::1'), true); assert.equal(web.privateAddress('2606:4700::1111'), false);

/* ---------- the careful fetcher ---------- */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const seen = [];
const fakeFetch = async (url, opts) => {
  seen.push(url);
  assert.equal(opts.redirect, 'manual', 'redirects are followed by hand');
  const u = new URL(url);
  if (u.pathname === '/to-private') return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } });
  if (u.pathname === '/to-good') return new Response(null, { status: 301, headers: { location: '/good.jpg' } });
  if (u.pathname === '/loop') return new Response(null, { status: 302, headers: { location: '/loop' } });
  if (u.pathname === '/good.jpg') return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } });
  if (u.pathname === '/fake.jpg') return new Response('<script>x</script>', { headers: { 'content-type': 'image/jpeg' } });
  if (u.pathname === '/svg') return new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
  if (u.pathname === '/huge') return new Response(new Uint8Array(10), { headers: { 'content-type': 'image/png', 'content-length': String(5 * 1024 * 1024) } });
  if (u.pathname === '/huge-stream') return new Response(new ReadableStream({ start(c) { for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(1024 * 1024)); c.close(); } }), { headers: { 'content-type': 'image/png' } });
  if (u.pathname === '/page') return new Response('<html><head><title>Mozzarella 2 kg</title><meta property="og:image" content="/img/mozz.png"></head></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  if (u.pathname === '/page-private') return new Response('<meta property="og:image" content="https://10.0.0.1/x.png">', { headers: { 'content-type': 'text/html' } });
  if (u.pathname === '/img/mozz.png') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
  return new Response('no', { status: 404 });
};
const img = (t) => t.startsWith('image/');
assert.equal((await web.safeGet('https://shop.example.com/to-private', img, 1e6, fakeFetch)).reason, 'blocked', 'a redirect to a private address is refused');
assert.ok(!seen.some((u) => u.includes('127.0.0.1')), 'the private address is never requested');
assert.equal((await web.safeGet('https://shop.example.com/to-good', img, 1e6, fakeFetch)).ok, true, 'a public redirect is followed');
assert.equal((await web.safeGet('https://shop.example.com/loop', img, 1e6, fakeFetch)).reason, 'redirects');
assert.equal((await web.safeGet('https://shop.example.com/huge', img, 3 * 1024 * 1024, fakeFetch)).reason, 'too_big');
assert.equal((await web.safeGet('https://shop.example.com/huge-stream', img, 3 * 1024 * 1024, fakeFetch)).reason, 'too_big', 'the cap holds without a length header');
assert.equal((await web.safeGet('https://shop.example.com/page', img, 1e6, fakeFetch)).reason, 'type');
assert.equal(web.imageKind(JPEG), 'image/jpeg'); assert.equal(web.imageKind(new TextEncoder().encode('<svg xmlns="x"></svg>')), null);
assert.equal(web.previewImageOf('<meta content="https://cdn.example.com/a.jpg" property="og:image">', 'https://x.com/'), 'https://cdn.example.com/a.jpg');
assert.equal(web.previewImageOf('<meta property="og:image" content="http://cdn.example.com/a.jpg">', 'https://x.com/'), null, 'http pictures are skipped');

/* ---------- source icons (2026-12-04): a plain host name, asked only of Google's icon service ---------- */
{
  const asked = [];
  const iconFetch = async (url, opts) => {
    asked.push(url);
    assert.equal(opts.redirect, 'manual');
    const u = new URL(url);
    if (u.hostname === 'www.google.com' && u.searchParams.get('domain') === 'gone.example') return new Response('no', { status: 404 });
    if (u.hostname === 'www.google.com') return new Response(null, { status: 302, headers: { location: 'https://t0.gstatic.com/faviconV2?d=' + u.searchParams.get('domain') } });
    if (u.hostname === 't0.gstatic.com') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
    return new Response('no', { status: 404 });
  };
  const ok = await web.siteIcon({ site: 'www.Example.com' }, iconFetch);
  assert.equal(ok.status, 200); assert.equal(ok.body.type, 'image/png', 'the icon is served as a picture');
  assert.ok(asked[0].startsWith('https://www.google.com/s2/favicons?domain=example.com&'), 'only the icon service is asked, with the bare host');
  for (const bad of ['', 'localhost', '127.0.0.1', 'https://example.com/x', 'a b.com', 'printer.local', 'x'.repeat(300) + '.com', 'example.com/../x', 'evil.com?x=1'])
    assert.equal((await web.siteIcon({ site: bad }, iconFetch)).status, 400, JSON.stringify(bad) + ' is not a site name');
  assert.equal((await web.siteIcon({ site: 'gone.example' }, iconFetch)).status, 404, 'no icon: the letter stays');
  assert.ok(asked.every((u) => /^https:\/\/(www\.google\.com|t0\.gstatic\.com)\//.test(u)), 'nothing else is ever requested');
}

/* ---------- the picture route ---------- */
const signed = await web.signImage('https://shop.example.com/good.jpg');
let r = await web.imageProxy(signed, fakeFetch);
assert.equal(r.status, 200); assert.equal(r.body.type, 'image/jpeg'); assert.ok(r.body.data.length > 8);
assert.equal((await web.imageProxy({ ...signed, url: 'https://shop.example.com/other.jpg' }, fakeFetch)).status, 403, 'an unsigned link is refused (no open proxy)');
assert.equal((await web.imageProxy({ ...signed, sig: '0'.repeat(64) }, fakeFetch)).status, 403);
assert.equal((await web.imageProxy({ url: signed.url }, fakeFetch)).status, 403);
const old = await web.signImage('https://shop.example.com/good.jpg', Date.now() - 40 * 86400_000);
assert.equal((await web.imageProxy(old, fakeFetch)).status, 403, 'an expired link is refused');
assert.equal((await web.imageProxy(await web.signImage('https://shop.example.com/fake.jpg'), fakeFetch)).status, 415, 'bytes that are not a picture are refused');
assert.equal((await web.imageProxy(await web.signImage('https://shop.example.com/svg'), fakeFetch)).status, 502, 'SVG is not served');
assert.equal((await web.imageProxy(await web.signImage('https://127.0.0.1/a.png'), fakeFetch)).status, 403, 'even a signed private address is refused');

/* ---------- sources and photos come only from the search ---------- */
{
  const found = new Map();
  web.noteWebBlock(found, { type: 'web_search_tool_result', content: [
    { type: 'web_search_result', url: 'https://shop.example.com/page', title: 'Shop' },
    { type: 'web_search_result', url: 'https://news.example.org/a', title: 'News' },
    { type: 'web_search_result', url: 'javascript:alert(1)', title: 'Bad' }] });
  web.noteWebBlock(found, { type: 'text', text: 'x', citations: [{ type: 'web_search_result_location', url: 'https://news.example.org/a', title: 'News' }] });
  const card = web.sourcesCard(found, 'c1');
  assert.deepEqual(card.sources.map((s) => s.url), ['https://news.example.org/a'], 'cited sources only, when there are any');
  assert.equal(card.sources[0].site, 'news.example.org');
  assert.ok(![...found.keys()].some((u) => u.startsWith('javascript')), 'only http(s) links are kept');
  const events = [];
  const refused = await web.showWebPhotos(found, { urls: ['https://evil.example.com/page'] }, (e) => events.push(e), 'p0', fakeFetch);
  assert.equal(refused.error, 'not_found', 'a link the search did not return is refused');
  const ok = await web.showWebPhotos(found, { urls: ['https://shop.example.com/page'] }, (e) => events.push(e), 'p1', fakeFetch);
  assert.equal(ok.shown, 1);
  const photo = events.at(-1).proposal.photos[0];
  assert.equal(photo.url, 'https://shop.example.com/img/mozz.png'); assert.match(photo.sig, /^[0-9a-f]{64}$/);
  assert.equal((await web.imageProxy(photo, fakeFetch)).body.type, 'image/png', 'the signed photo can be shown');
  found.set('https://shop.example.com/page-private', { url: 'https://shop.example.com/page-private', title: '', cited: false, order: 9 });
  assert.equal((await web.showWebPhotos(found, { urls: ['https://shop.example.com/page-private'] }, () => {}, 'p2', fakeFetch)).shown, 0, 'a page pointing at a private picture shows none');
}

/* ---------- Haiku with the web tools ---------- */
const sse = (events) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const x of events) c.enqueue(e.encode(`data: ${JSON.stringify(x)}\n\n`)); c.close(); } }), { status: 200 });
const world = () => ({ suppliers: [], items: [], history: [], units: [], can: { history: true, record: true, receipts: true, transfers: true, recipes: true }, catalog: true, acted: false, account: 'rozha', routines: [], rules: [], webFound: new Map(), now: { date: '2026-11-30', weekday: 0, minutes: 600 } });
const searched = () => sse([
  { type: 'message_start', message: { usage: { input_tokens: 9 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: {} } },
  { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"query":"mozzarella price Erbil"}' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [
    { type: 'web_search_result', url: 'https://shop.example.com/page', title: 'Mozzarella 2 kg', encrypted_content: 'enc1' },
    { type: 'web_search_result', url: 'https://news.example.org/a', title: 'Prices', encrypted_content: 'enc2' }] } },
  { type: 'content_block_stop', index: 1 },
  { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '', citations: [] } },
  { type: 'content_block_delta', index: 2, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://shop.example.com/page', title: 'Mozzarella 2 kg', encrypted_index: 'x', cited_text: 'about 13,000' } } },
  { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'About 13,000 IQD a kilo.' } },
  { type: 'content_block_stop', index: 2 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }]);
const run = async (replies, w = world()) => {
  const bodies = [], events = [];
  globalThis.fetch = async (url, opts) => { bodies.push(JSON.parse(opts.body)); const r = replies.shift(); return typeof r === 'function' ? r() : r; };
  const out = await _internals.streamAnthropic({}, w, 'k', [{ role: 'user', content: 'price of mozzarella online?' }], [{ text: 'MANUAL' }, { text: 'CONTEXT' }], (e) => events.push(e), false, new AbortController().signal, { input: 0, output: 0 }, 0);
  return { out, bodies, events, w };
};
{
  const { out, bodies, events } = await run([searched]);
  assert.equal(out, true);
  const tools = bodies[0].tools;
  assert.ok(tools.some((t) => t.type === 'web_search_20250305' && t.name === 'web_search' && t.max_uses === 3 && t.user_location?.city === 'Erbil'), 'Haiku gets web search, capped, set to Erbil');
  const loc = tools.find((t) => t.name === 'web_search').user_location;
  assert.ok(!('country' in loc), 'no country code: the search refuses IQ and would switch web search off');
  assert.equal(loc.timezone, 'Asia/Baghdad');
  assert.ok(tools.some((t) => t.type === 'web_fetch_20250910' && t.name === 'web_fetch'));
  assert.ok(tools.some((t) => t.name === 'show_web_photos' && t.input_schema));
  assert.deepEqual(bodies[0].system[0].cache_control, { type: 'ephemeral' }, 'the manual is still cached');
  assert.deepEqual(events.filter((e) => e.type === 'status').map((e) => e.tool), ['web_search'], 'the app shows "Searching the web"');
  const src = events.find((e) => e.type === 'proposal' && e.proposal.kind === 'web_sources');
  assert.deepEqual(src.proposal.sources.map((s) => s.url), ['https://shop.example.com/page'], 'the cited page becomes a source chip');
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'About 13,000 IQD a kilo.');
  assert.ok(events.findIndex((e) => e.type === 'proposal') > events.findIndex((e) => e.type === 'text'), 'sources come under the answer');
}
// A paused turn goes on: the assistant's blocks are sent back unchanged (search results included).
{
  const paused = sse([
    { type: 'message_start', message: { usage: { input_tokens: 9 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 'srvtoolu_9', name: 'web_search', input: {} } },
    { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"query":"q"}' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'pause_turn' }, usage: { output_tokens: 2 } }]);
  const { out, bodies, events } = await run([paused, searched]);
  assert.equal(out, true); assert.equal(bodies.length, 2);
  const back = bodies[1].messages.at(-1);
  assert.equal(back.role, 'assistant'); assert.deepEqual(back.content[0], { type: 'server_tool_use', id: 'srvtoolu_9', name: 'web_search', input: { query: 'q' } });
  assert.equal(events.some((e) => e.type === 'error'), false);
}
// Anthropic refuses the web tools: the same question is answered without them, no error shown.
{
  const refuse = () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'tools.0: Input tag \'web_search_20250305\' found using \'type\' does not match' } }), { status: 400 });
  const answer = sse([{ type: 'message_start', message: { usage: { input_tokens: 5 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Here.' } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }]);
  const { out, bodies, events, w } = await run([refuse, answer]);
  assert.equal(out, true); assert.equal(bodies.length, 2);
  assert.ok(!bodies[1].tools.some((t) => t.name === 'web_search' || t.name === 'show_web_photos'), 'retried without the web tools');
  assert.equal(w.web, false); assert.equal(events.some((e) => e.type === 'error'), false);
}
// The backups and the manual.
assert.match(_internals.MANUAL, /WEB \(only when web_search is in your tools\)/);
assert.match(_internals.MANUAL, /never paste raw links and never make one up/);
assert.match(web.NO_WEB_NOTE, /can't look it up right now/);
assert.ok(!_internals.TOOLS.some((t) => t.name === 'show_web_photos' || t.name === 'web_search'), 'Gemini and Groq never get the web tools');
assert.doesNotMatch(_internals.MANUAL + web.WEB_MANUAL + more.MORE_MANUAL, /[—–]/, 'no dashes in Ricotta Assistant\'s notes');
assert.doesNotMatch(_internals.MANUAL, /No jokes/, 'personality is allowed now');
// show_web_photos without a search in this reply.
assert.equal((await _internals.runTool({}, { ...world(), web: false }, 'show_web_photos', { urls: ['https://x.com'] }, () => {}, false)).error, 'no_web');

/* ---------- the newer abilities ---------- */
for (const tool of ['convert_currency', 'recipe_what_if', 'day_summary']) assert.ok(_internals.TOOLS.some((t) => t.name === tool && t.input_schema), tool + ' is one of Ricotta Assistant\'s tools');
const fxDb = (rate) => ({ from(t) { const q = { select() { return q; }, eq() { return q; }, gte() { return q; }, lt() { return q; }, order() { return q; }, limit() { return Promise.resolve({ data: [] }); },
  maybeSingle() { return Promise.resolve({ data: t === 'app_rr_fx' && rate ? { rate_per_100: rate, read_at: '2026-11-30T09:00:00Z', changed_at: '2026-11-30T08:00:00Z' } : null, error: null }); } }; return q; } });
let c = await more.convertCurrency(fxDb(146500), { from: 'USD', amounts: [100, 12.5] });
assert.deepEqual(c.results, [{ usd: 100, iqd: 146500 }, { usd: 12.5, iqd: 18313 }]);
c = await more.convertCurrency(fxDb(146500), { from: 'IQD', amount: 293000 });
assert.deepEqual(c.results, [{ iqd: 293000, usd: 200 }]);
assert.equal((await more.convertCurrency(fxDb(null), { amount: 5 })).error, 'no_rate', 'never a made-up rate');
assert.equal((await more.recipeWhatIf({}, { ingredient: 'milk', change_pct: 0 })).error !== undefined, true, 'a what-if needs a real change');
const ahmad = { ...world(), account: 'ahmad', catalog: false, can: { recipes: true } };
assert.equal((await _internals.runTool({}, ahmad, 'day_summary', {}, () => {}, false)).error, 'no_access', 'Ahmad gets no order summaries');
const yunis = { ...world(), account: 'yunis', can: { history: true, recipes: false, receipts: false, transfers: false } };
assert.equal((await _internals.runTool({}, yunis, 'recipe_what_if', { ingredient: 'milk', change_pct: 10 }, () => {}, false)).error, 'no_access', 'what-ifs need Recipes');
{
  const sp = { id: 's1', name: 'Bakery', reminder: { enabled: true, time: '08:00', days: [0] } };
  const w = { ...yunis, suppliers: [sp], cart: { i1: 2 }, history: [{ date: '2026-11-30', weekday: 0, lines: [{ supplierId: 's2', supplierName: 'Dairy', itemId: 'i9', qty: 1 }] }] };
  const d = await more.daySummary({}, w, { period: 'today' });
  assert.deepEqual(d.orders.suppliers, ['Dairy']); assert.deepEqual(d.due_and_not_sent, ['Bakery']); assert.equal(d.draft_on_this_device, 1);
  assert.equal('receipts' in d || 'transfers' in d, false, 'no receipts or transfers without those roles');
}
// review_draft cross-checks Main Storage.
{
  const items = [{ id: 'a', name: 'Milk', unit_id: 'l', supplier_id: 's', available: true }, { id: 'b', name: 'Cream', unit_id: 'l', supplier_id: 's', available: true }];
  const w = { ...world(), items, suppliers: [{ id: 's', name: 'Dairy' }], stockOf: new Map([['b', { empty: true }], ['a', { qty: 40, unit: 'L' }]]) };
  const r = _internals.toolReviewDraft(w, { a: 3 });
  assert.deepEqual(r.suppliers[0].empty_in_main_storage_not_in_draft, ['Cream'], 'an empty item not in the draft is pointed out');
}
console.log('Ricotta Assistant web PASS: web search and fetch for Haiku only, cited sources never invented, photos only from this reply\'s pages through a signed, https-only, no-private-address, real-image, 3 MB proxy; refused web tools and paused turns handled; currency, recipe what-ifs, day summary and the stock check follow the roles');

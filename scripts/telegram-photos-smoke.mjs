// Receipt photos on Telegram: one photo Telegram refuses (Ricotta Assistant's tall Invoices screenshot) never loses the
// others. The album is tried first; when Telegram refuses it, the photos go one by one, and a refused photo
// is fetched and sent as a file.
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: (k) => (k === 'TELEGRAM_BOT_TOKEN' ? 'fixture-not-a-telegram-token-0000' : undefined) } };
const { sendPhotos } = await import('../supabase/functions/api/telegram.ts');

const TALL = 'https://storage.example/sign/receipts/r1/invoices-1.jpg?token=x';
const OK1 = 'https://storage.example/sign/receipts/r1/after-1.jpg?token=x';
const OK2 = 'https://storage.example/sign/receipts/r1/before-1.jpg?token=x';
let sent, refuseFile;
const ok = (result) => new Response(JSON.stringify({ ok: true, result }));
const no = (description) => new Response(JSON.stringify({ ok: false, description }), { status: 400 });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith('https://storage.example/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } });
  const method = url.split('/').pop();
  const body = init.body instanceof FormData ? init.body : JSON.parse(init.body);
  if (method === 'sendMediaGroup') {
    if (body.media.some((m) => m.media === TALL)) return no('Bad Request: failed to send message #2 with the error message "WEBPAGE_CURL_FAILED"');
    sent.push({ method, photos: body.media.map((m) => m.media) }); return ok([{}]);
  }
  if (method === 'sendPhoto') {
    if (body.photo === TALL) return no('Bad Request: wrong file identifier/HTTP URL specified');
    sent.push({ method, photo: body.photo, caption: body.caption }); return ok({});
  }
  if (method === 'sendDocument') {
    if (refuseFile) return no('Bad Request: file is too big');
    const doc = body.get('document');
    sent.push({ method, name: doc.name, size: doc.size, chat: body.get('chat_id') }); return ok({});
  }
  throw new Error('unexpected ' + method);
};
const quiet = console.error; console.error = () => {};

// A good album stays one album.
sent = []; await sendPhotos(7, [OK1, OK2]);
assert.deepEqual(sent, [{ method: 'sendMediaGroup', photos: [OK1, OK2] }]);

// The receipt that broke: after, then the tall Invoices screenshot. The after photo still arrives, and the
// tall one comes as a file.
sent = []; await sendPhotos(7, [OK1, TALL]);
assert.deepEqual(sent, [
  { method: 'sendPhoto', photo: OK1, caption: undefined },
  { method: 'sendDocument', name: 'invoices-1.jpg', size: 3, chat: '7' },
]);

// Even if Telegram refuses the file too, the other photos are not lost.
sent = []; refuseFile = true; await sendPhotos(7, [TALL, OK1, OK2]);
assert.deepEqual(sent.map((s) => s.photo), [OK1, OK2]);
refuseFile = false;

// A single photo goes on its own, with the caption on the first one.
sent = []; await sendPhotos(7, [OK2], '<b>Saved</b>');
assert.deepEqual(sent, [{ method: 'sendPhoto', photo: OK2, caption: '<b>Saved</b>' }]);

console.error = quiet;
console.log('Telegram photos PASS: albums stay albums, a refused photo goes as a file, the rest always arrive');

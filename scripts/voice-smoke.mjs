/* Speaking to Rico (api/voice.ts): one short recording in, only the words out; English and Arabic only.
   Gemini is mocked, nothing leaves this computer. Run: node scripts/voice-smoke.mjs */
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: () => '' } };
const { speechToText, readSpoken } = await import('../supabase/functions/api/voice.ts');
const wav = (seconds, over = {}) => {
  const n = Math.round(seconds * 16000) * 2, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(over.rate ?? 16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b.toString('base64');
};
let off = [], key = 'AIza' + 'A'.repeat(35), quota = 7, reserved = [], done = [];
const db = { rpc: async (name, a) => { if (name === 'app_internal_reserve_assistant') { reserved.push(a.p_model); return { data: quota, error: null }; } return { data: null, error: null }; },
  from(table) { const q = { select: () => q, in: () => q, eq: () => q, update: (r) => { done.push(r); return q; }, upsert: () => q, limit: () => q,
    then: (ok, no) => Promise.resolve({ data: table === 'app_secrets' ? (key ? [{ key: 'gemini_api_key', value: key }] : []) : table === 'app_ai_switches' ? off.map((id) => ({ provider: id, enabled: false })) : [], error: null }).then(ok, no) }; return q; } };
let calls = [], answer = { language: 'en', text: 'Order five boxes' }, status = [200];
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) }); const s = status.length > 1 ? status.shift() : status[0];
  return s === 200 ? Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 6 } }) : new Response('{}', { status: s }); };
const say = (audio = wav(2)) => { calls = []; return speechToText(db, { id: 's', account: 'rozha', deviceId: 'd' }, { audio }); };
assert.deepEqual((await say()).body, { text: 'Order five boxes', heard: 'en' });
assert.equal(calls.length, 1); assert.match(calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\//);
assert.equal(calls[0].url.includes(key), false, 'the key is never in the address');
assert.equal(reserved.at(-1), 'pending:transcribe', 'counted in the voice allowance');
answer = { language: 'ar', text: 'اطلب خمس علب' }; assert.deepEqual((await say()).body, { text: 'اطلب خمس علب', heard: 'ar' });
answer = { language: 'other', text: 'پێنج سندوق داوا بکە' }; assert.deepEqual((await say()).body, { text: '', heard: 'other' }, 'another language gives no words, even if some came back');
answer = { language: 'en', text: '  ' }; assert.deepEqual((await say()).body, { text: '', heard: 'none' });
assert.equal(readSpoken('not json'), null); assert.equal(readSpoken('{"language":"fr","text":"x"}'), null);
assert.equal(readSpoken(JSON.stringify({ language: 'en', text: 'a\u0000\n b' })).text, 'a b');
for (const bad of ['', 'abc', 'x'.repeat(400), wav(2, { rate: 44100 }), wav(64), Buffer.from('<html>').toString('base64')]) { assert.equal((await say(bad)).status, 400); assert.equal(calls.length, 0, 'a wrong recording is never sent on'); }
assert.deepEqual((await say(wav(.1))).body, { text: '', heard: 'none' }); assert.equal(calls.length, 0, 'a tap is not a recording');
answer = { language: 'en', text: 'Hi' }; status = [503, 200]; assert.equal((await say()).body.text, 'Hi'); assert.equal(calls.length, 2, 'busy: the quick model is asked');
status = [401]; assert.equal((await say()).status, 502); assert.equal(calls.length, 1, 'a rejected key is not tried again'); status = [200];
quota = null; assert.equal((await say()).status, 429); assert.equal(calls.length, 0); quota = 7;
off = ['gemini']; assert.equal((await say()).status, 503); assert.equal(calls.length, 0, 'switched off in Admin: nothing is sent'); off = [];
key = ''; assert.equal((await say()).status, 503); assert.equal(calls.length, 0);
console.log('Voice PASS: English and Arabic only, a checked recording up to a minute, counted, off when Gemini is off, the key stays in a header, nothing kept');

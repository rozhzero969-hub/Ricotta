// Recipe photos are kept on the device by file name, never by the expiring link (recipes.js).
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync('recipes.js', 'utf8');
const code = src.slice(src.indexOf('const recipePhotoCache'), src.indexOf('function rpWarm'));
const fetched = [];
const ctx = { URL, Blob, indexedDB: undefined, fetch: async (u) => { fetched.push(u); return { ok: true, blob: async () => new Blob(['x'], { type: 'image/jpeg' }) }; } };
ctx.URL.createObjectURL = () => 'blob:kept';
vm.createContext(ctx); vm.runInContext(code + ';this.photoSrc=photoSrc;this.rpKey=rpKey;', ctx);
(async () => {
  const a = 'https://p.supabase.co/storage/v1/object/sign/recipe-photos/r1/p1.jpg?token=AAA';
  const b = 'https://p.supabase.co/storage/v1/object/sign/recipe-photos/r1/p1.jpg?token=BBB';
  assert.equal(ctx.rpKey(a), 'r1/p1.jpg'); assert.equal(ctx.rpKey(a), ctx.rpKey(b), 'a new token is the same photo');
  assert.equal(ctx.rpKey('lab/photo.jpg'), null); assert.equal(ctx.photoSrc('data:image/png;base64,x'), 'data:image/png;base64,x');
  assert.equal(ctx.photoSrc(a), a, 'first time: the link, and it is saved');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ctx.photoSrc(b), 'blob:kept', 'next time: the kept copy, even with a new link');
  assert.equal(fetched.length, 1, 'downloaded once');
  console.log('Recipe photo cache PASS: kept by file name, downloaded once, shown from the device afterwards');
})().catch((e) => { console.error(e); process.exit(1); });

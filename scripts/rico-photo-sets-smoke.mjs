// Approval photos in pages (supabase/functions/api/photo-sets.ts), on a small in-memory database and
// storage: a set with a missing middle page is never shown or approvable; a page sent again after a lost
// answer is stored once; two pages arriving at the same moment are both kept; only the newest complete
// "before" set of this send is shown. Then the same rule in the real database (PGlite, all migrations):
// the approval step refuses a set with a page missing.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { addPhoto, photoSetOf, readyToApprove, sendPhotos, uploadPhoto } from "../supabase/functions/api/photo-sets.ts";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
function fakeStore() {
  const rows = { r1: { id: "r1", photos: [], updated_at: "2026-12-10T10:00:00.000Z" } }, files = new Map();
  let tick = 0, beforeUpdate = null;
  const table = () => {
    let op = "select", patch = null; const f = [];
    const q = {
      select() { return q; }, update(p) { op = "update"; patch = p; return q; },
      eq(k, v) { f.push((r) => r[k] === v); return q; },
      async maybeSingle() {
        const hit = Object.values(rows).filter((r) => f.every((x) => x(r)));
        if (op === "update") {
          if (beforeUpdate) { const b = beforeUpdate; beforeUpdate = null; await b(); }
          const still = Object.values(rows).filter((r) => f.every((x) => x(r)));
          if (!still.length) return { data: null, error: null };
          Object.assign(still[0], patch, { updated_at: new Date(Date.parse("2026-12-10T10:00:00Z") + ++tick * 1000).toISOString() });
          return { data: { id: still[0].id }, error: null };
        }
        return { data: hit[0] ? structuredClone(hit[0]) : null, error: null };
      },
    };
    return q;
  };
  const db = { storage: { from: () => ({ async upload(path) { if (files.has(path)) return { error: { statusCode: "409", message: "The resource already exists" } }; files.set(path, 1); return { error: null }; } }) } };
  return { rows, files, table, db, onNextUpdate: (fn) => { beforeUpdate = fn; } };
}
const kinds = ["before", "after", "invoices", "problem"];
const send = (s, body) => uploadPhoto(s.db, "b", "1", s.table, "r1", kinds, { kind: "before", image: jpeg, ...body });

// 1. Three pages; the middle one is missing: not shown, not approvable.
{
  const s = fakeStore();
  assert.deepEqual(await send(s, { set: "setAAAA", page: 1, pages: 3 }), { ok: true });
  assert.deepEqual(await send(s, { set: "setAAAA", page: 3, pages: 3 }), { ok: true });
  assert.equal(readyToApprove(s.rows.r1.photos, null), false, "a set with page 2 missing can't be approved");
  assert.equal(sendPhotos(s.rows.r1.photos, null).length, 0, "and is not shown");
  await send(s, { set: "setAAAA", page: 2, pages: 3 });
  assert.equal(readyToApprove(s.rows.r1.photos, null), true, "all three pages: ready");
  assert.deepEqual(sendPhotos(s.rows.r1.photos, null).map((p) => p.page), [1, 2, 3], "shown in page order");
}
// 2. A lost answer: the server stored page 1, the Mac sends it again. Stored once, answered ok.
{
  const s = fakeStore();
  await send(s, { set: "setBBBB", page: 1, pages: 2 });
  const again = await send(s, { set: "setBBBB", page: 1, pages: 2 });
  assert.deepEqual(again, { ok: true, already: true }, "the same page again is answered ok");
  assert.equal(s.rows.r1.photos.length, 1, "and stored once");
  assert.equal(s.files.size, 1, "one file");
}
// 2b. The file was stored but the row update was lost (the request died in between): sent again, the
// file is found and the row gets its entry.
{
  const s = fakeStore();
  s.files.set("r1/before-setCCCC-1.jpg", 1);
  assert.deepEqual(await send(s, { set: "setCCCC", page: 1, pages: 1 }), { ok: true });
  assert.equal(s.rows.r1.photos.length, 1);
}
// 3. Two pages land at the same moment: the second write sees the row changed, reads again, keeps both.
{
  const s = fakeStore();
  s.onNextUpdate(async () => { await addPhoto(s.table, "r1", { kind: "before", path: "p2", at: new Date().toISOString(), set: "setDDDD", page: 2, pages: 2, op: "setDDDD-2" }); });
  await addPhoto(s.table, "r1", { kind: "before", path: "p1", at: new Date().toISOString(), set: "setDDDD", page: 1, pages: 2, op: "setDDDD-1" });
  assert.deepEqual(s.rows.r1.photos.map((p) => p.page).sort(), [1, 2], "both pages kept");
}
// 4. A newer complete set replaces an older one; an older loose single picture of the same send too.
{
  const at = (m) => `2026-12-10T10:0${m}:00.000Z`;
  const photos = [
    { kind: "before", path: "old", at: at(0) },
    { kind: "before", path: "a1", at: at(1), set: "s1", page: 1, pages: 1, op: "s1-1" },
    { kind: "before", path: "b1", at: at(2), set: "s2", page: 1, pages: 2, op: "s2-1" },
    { kind: "before", path: "b2", at: at(3), set: "s2", page: 2, pages: 2, op: "s2-2" },
    { kind: "before", path: "c1", at: at(4), set: "s3", page: 1, pages: 2, op: "s3-1" },   // unfinished, newest
    { kind: "after", path: "after", at: at(5) },
  ];
  assert.deepEqual(sendPhotos(photos, null).map((p) => p.path), ["b1", "b2", "after"], "newest complete set only, unfinished one hidden");
  assert.deepEqual(sendPhotos(photos, at(4)).map((p) => p.path), ["after"], "photos before this send are left out");
}
// 5. Bad page numbers are refused.
for (const bad of [{ set: "setEEEE", page: 0, pages: 2 }, { set: "setEEEE", page: 3, pages: 2 }, { set: "x", page: 1, pages: 1 }, { set: "setEEEE", page: 1, pages: 99 }])
  assert.ok("error" in photoSetOf(bad), JSON.stringify(bad));

// 6. The database's own rule (the approval step), with every migration applied.
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite"); const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const pg = new PGlite({ extensions: { pgcrypto } });
await pg.exec("create role anon; create role authenticated; create role service_role;");
await pg.exec(readFileSync("supabase/baseline.sql", "utf8"));
for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) await pg.exec(readFileSync("supabase/migrations/" + f, "utf8"));
const fresh = async (photos) => (await pg.query("select public.app_rr_fresh_photo($1::jsonb, null) as ok", [JSON.stringify(photos)])).rows[0].ok;
const now = new Date().toISOString();
assert.equal(await fresh([{ kind: "before", at: now }]), true, "a single picture (no set) counts");
assert.equal(await fresh([{ kind: "before", at: now, set: "s", page: 1, pages: 3 }, { kind: "before", at: now, set: "s", page: 3, pages: 3 }]), false, "page 2 of 3 missing: refused");
assert.equal(await fresh([1, 2, 3].map((page) => ({ kind: "before", at: now, set: "s", page, pages: 3 }))), true, "all three pages: accepted");
assert.equal(await fresh([{ kind: "before", at: now, set: "s", page: 1, pages: 2 }, { kind: "before", at: now, set: "s", page: 1, pages: 2 }]), false, "the same page twice is not two pages");
// The approval itself, on a real row: refused with a page missing, accepted once it arrives.
await pg.exec("insert into app_rr_receipts(id,created_by,status,supplier,invoice,lines,sent_at,photos) values('00000000-0000-4000-8000-000000000001','rozha','review','Test supplier','9001','[]',now()-interval '1 minute','[]')");
const setPhotos = async (pages) => pg.query("update app_rr_receipts set photos=$1::jsonb where invoice='9001'", [JSON.stringify(pages.map((page) => ({ kind: "before", path: "p" + page, at: new Date().toISOString(), set: "s9", page, pages: 2 })))]);
await setPhotos([1]);
await assert.rejects(pg.exec("update app_rr_receipts set status='approved',approved_by='rozha',approved_at=now() where invoice='9001'"), "approving with page 2 missing is refused by the database");
await setPhotos([1, 2]);
await pg.exec("update app_rr_receipts set status='approved',approved_by='rozha',approved_at=now() where invoice='9001'");
assert.equal((await pg.query("select status from app_rr_receipts where invoice='9001'")).rows[0].status, "approved");
assert.equal((await pg.query("select has_function_privilege('anon','app_rr_fresh_photo(jsonb,timestamptz)','execute') as a")).rows[0].a, false, "browsers can't call it");
await pg.close();
console.log("Photo sets PASS: a missing middle page is not shown or approvable (server and database), a page sent again after a lost answer is stored once, two pages at once both kept, the newest complete set shown, bad page numbers refused");

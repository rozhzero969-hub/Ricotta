// Lost answers between Gemini on the Mac and Ricotta Orders: the real request code (helper/orders-api.mjs)
// talking to the real API code (receipts.ts helperRoute) on a small in-memory database, with the answer
// lost before or after the server accepted the request. Each time: one receipt claimed, Save marked once,
// each report written once, the right status, and after a restart the right message.
import assert from "node:assert/strict";
import { helperRoute } from "../supabase/functions/api/receipts.ts";
import { makeApi, newId, READ, UPLOAD, WAIT, WRITE } from "../helper/orders-api.mjs";

const ID = "11111111-1111-4111-8111-111111111111";
function fakeDb(rows) {
  const from = (table) => {
    let op = "select", patch = null; const filters = [];
    const match = (r) => filters.every(([k, kind, v]) => kind === "in" ? v.includes(r[k]) : kind === "is" ? (r[k] ?? null) === v : r[k] === v);
    const run = () => {
      const list = rows[table] ?? (rows[table] = []);
      if (op === "update") { const hit = list.filter(match); hit.forEach((r) => Object.assign(r, structuredClone(patch))); return { data: hit.map((r) => structuredClone(r)), error: null }; }
      return { data: list.filter(match).map((r) => structuredClone(r)), error: null };
    };
    const q = {
      select() { return q; }, update(p) { op = "update"; patch = p; return q; },
      eq(k, v) { filters.push([k, "eq", v]); return q; }, is(k, v) { filters.push([k, "is", v]); return q; }, in(k, v) { filters.push([k, "in", v]); return q; },
      gte() { return q; }, order() { return q; }, limit() { return q; }, not() { return q; },
      maybeSingle() { const r = run(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return q;
  };
  // The claim function as in the database: the oldest approved receipt becomes "saving", held by Gemini.
  const rpc = async (name) => {
    if (name !== "app_internal_rr_claim") return { data: null, error: null };
    const r = rows.app_rr_receipts.find((x) => ["approved", "queued"].includes(x.status));
    if (!r) return { data: null, error: null };
    Object.assign(r, { status: r.status === "approved" ? "saving" : "filling", version: r.version + 1, updated_at: new Date().toISOString() });
    rows.app_rr_helper[0].busy_with = r.id;
    return { data: [structuredClone(r)], error: null };
  };
  return { from, rpc, storage: { from: () => ({ list: async () => ({ data: [] }), remove: async () => ({}) }) } };
}
const today = new Date().toISOString().slice(0, 10);
const fresh = () => ({
  app_rr_helper: [{ id: true, last_seen: new Date().toISOString(), photos_cleaned: today, busy_with: null, stopped: false }],
  app_rr_receipts: [{ id: ID, status: "approved", supplier: "Test supplier", invoice: "9001", lines: [], log: [], photos: [], version: 3,
    approved_by: "rozha", approved_at: new Date().toISOString(), sent_at: new Date(Date.now() - 60_000).toISOString(), pressed_at: null, updated_at: new Date().toISOString() }],
  app_rr_transfers: [],
});
// The server behind a network that can lose an answer: lose(n) loses the next n answers, either after
// the server handled the request ("after") or before it got there ("before").
function network(rows) {
  const db = fakeDb(rows), ctx = { db, json: (b, s = 200) => ({ status: s, body: b }), fail: (e, s = 400) => ({ status: s, body: { error: e } }), account: null, rozha: false };
  const seen = []; let lose = [];
  const fetchFn = async (url, init) => {
    const path = url.split("/api/")[1], body = init.body ? JSON.parse(init.body) : {};
    seen.push({ path, op: body.op });
    const mode = lose.shift();
    if (mode === "before") throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const res = await helperRoute(ctx, init.method, path, body);
    if (mode === "after") throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    return { ok: res.status < 300, status: res.status, json: async () => res.body };
  };
  return { api: makeApi({ base: "https://x/api", token: "t", fetchFn, sleep: async () => {} }), seen, lose: (...m) => { lose = m; }, ctx };
}
const R = (rows) => rows.app_rr_receipts[0];
const report = (api, body) => api(`helper/receipts/${ID}/report`, { method: "POST", body: { ...body, op: newId() } });

// 1. The claim's answer is lost after the server took the receipt: asked again, the same receipt comes
// back (not stuck as "saving", not a second one).
{
  const rows = fresh(), n = network(rows);
  n.lose("after");
  const got = await n.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } });
  assert.equal(got.receipt?.id, ID, "the receipt whose claim answer was lost is given again");
  assert.equal(R(rows).status, "saving");
  // An idle check-in in between (the loop's heartbeat) doesn't let go of it either.
  const rows2 = fresh(), n2 = network(rows2);
  n2.lose("after", "before", "before", "before");
  await assert.rejects(n2.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } }));
  await n2.api("helper/heartbeat", { method: "POST", body: { idle: true } });
  assert.equal((await n2.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } })).receipt?.id, ID, "still given again after an idle check-in");
}
// 2. "About to press Save": accepted, answer lost; sent again with the same id it is answered ok (the
// old code got "already pressed" and stopped). Marked once.
{
  const rows = fresh(), n = network(rows);
  await n.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } });
  n.lose("after");
  const v = await report(n.api, { pressed: true, log: ["Pressing Save"] });
  assert.ok(v.pressedAt, "the retry is answered with the pressed receipt");
  const pressedAt = R(rows).pressed_at;
  assert.equal(n.seen.filter((x) => x.path.endsWith("/report")).length, 2, "sent twice");
  assert.equal(new Set(n.seen.filter((x) => x.path.endsWith("/report")).map((x) => x.op)).size, 1, "with the same id");
  assert.equal(R(rows).log.filter((e) => /Pressing Save/.test(e.text ?? e.msg ?? JSON.stringify(e))).length, 1, "written once");
  // A genuinely new "pressed" (a different report) is still refused: Save is never pressed twice.
  await assert.rejects(report(n.api, { pressed: true, log: ["again"] }), /already_pressed/);
  assert.equal(R(rows).pressed_at, pressedAt);
  // "Saved": lost before it reached the server, sent again: saved once, one status change.
  n.lose("before");
  await report(n.api, { status: "saved", log: ["Saved"] });
  assert.equal(R(rows).status, "saved");
  n.lose("after");
  const again = await report(n.api, { status: "saved", log: ["Saved"] });
  assert.equal(again.status, "saved");
  assert.equal(R(rows).log.filter((e) => /"Saved"|Saved/.test(JSON.stringify(e))).length, 2, "each report once (the second is a new report)");
}
// 3. A restart between attempts: claimed and Save never pressed → told plainly that nothing was saved;
// pressed and then restarted → told to check Invoices first.
{
  const rows = fresh(), n = network(rows);
  await n.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } });
  await n.api("helper/recover", { method: "POST" });
  assert.equal(R(rows).status, "problem");
  assert.match(R(rows).problem, /Save was not pressed, so nothing was saved/);
  assert.equal(rows.app_rr_helper[0].busy_with, null, "nothing is held after a restart");
  const rows2 = fresh(), n2 = network(rows2);
  await n2.api("helper/claim", { method: "POST", body: { wait: 0, mode: "real" } });
  await report(n2.api, { pressed: true, log: ["Pressing Save"] });
  await n2.api("helper/recover", { method: "POST" });
  assert.match(R(rows2).problem, /Check Invoices in Ricotta Restaurant/);
}
// 4. Time limits: a report that never gets an answer gives up in about 1.5 minutes (it was almost 5).
const worst = ({ timeout, retries }) => (retries + 1) * timeout + [...Array(retries)].reduce((s, _, i) => s + 2000 * (i + 1), 0);
assert.equal(worst({ timeout: 70_000, retries: 3 }), 292_000, "the old limit: 4 min 52 s");
assert.ok(worst(WRITE) <= 95_000, `a report: ${worst(WRITE) / 1000} s`);
assert.ok(worst(READ) <= 75_000, `a read: ${worst(READ) / 1000} s`);
assert.ok(WAIT(50).timeout > 50_000 && WAIT(50).timeout <= 70_000, "a 50 s wait gets 50 s plus a margin");
assert.ok(UPLOAD.timeout >= 60_000, "a photo page gets a minute");
console.log(`Lost answers PASS: a lost claim answer gives the same receipt again (also after an idle check-in), "about to press Save" sent again is answered ok and marked once, reports written once, a restart says plainly whether Save was pressed, a report gives up in ${worst(WRITE) / 1000} s instead of 292 s`);

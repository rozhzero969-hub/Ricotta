// People reach each other through Rico (2026-12-10), used by index.ts and assistant.ts:
//   GET    screen-notes                                         {mine: notes on my screen, sent: notes I pinned}
//   POST   screen-notes              {to:[...], text, look}     pins a note on those people's screens (no notification)
//   DELETE screen-notes/:id                                     the sender takes it back; anyone else puts it away for themselves
//   POST   screen-notes/:id/seen                                it was shown on my screen (it clears at the end of that day)
//   POST   screen-notes/:id/react    {kind: love | thanks}      answers the sender and puts it away for me
//   GET    order-requests                                       {incoming (open, for me), outgoing (mine, recent)}
//   POST   order-requests            {to, lines, note?}         "Remind Yunis to order oranges": only items that
//                                                              person can order; it waits on their Order screen
//   PUT    order-requests/:id        {status}                   added | sent | dismissed (by the person asked)
//   GET    phone | DELETE phone                                 this account's linked phone number
//   POST   phone/code                {phone, channel}           a 6-digit code by WhatsApp or SMS
//   POST   phone/verify              {code}                     links the number when the code is right
// Rico's tools: message_person and request_order show a card first; nothing is sent until the person taps it.
import { pushToPeople } from "./people-push.ts";

export type Person = "rozha" | "yunis" | "ahmad";
export const PEOPLE: Person[] = ["rozha", "yunis", "ahmad"];
export const PEOPLE_NAMES: Record<Person, { en: string; ku: string; ar: string }> = {
  rozha: { en: "Rozh", ku: "ڕۆژ", ar: "روژ" },
  yunis: { en: "Yunis", ku: "یونس", ar: "يونس" },
  ahmad: { en: "Ahmad", ku: "ئەحمەد", ar: "أحمد" },
};
const fold = (s: unknown) => String(s ?? "").toLowerCase().normalize("NFKC").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[أإآ]/g, "ا").replace(/[\s'’]+/g, "").trim();
const ALIASES: Record<string, Person> = {};
for (const [p, list] of Object.entries({
  rozha: ["rozh", "rozha", "roj", "rozhzero", "ڕۆژ", "روژ", "رۆژ", "ڕۆژا", "روژا", "boss"],
  yunis: ["yunis", "younis", "yunus", "younes", "yonis", "یونس", "يونس", "یوونس"],
  ahmad: ["ahmad", "ahmed", "ahmet", "ئەحمەد", "احمد", "ئەحمد"],
}) as [Person, string[]][]) for (const a of list) ALIASES[fold(a)] = p;
export function personOf(x: unknown): Person | null {
  const f = fold(x);
  if (!f) return null;
  return (PEOPLE as string[]).includes(f) ? f as Person : ALIASES[f] ?? null;
}

const MAX_QTY = 99_999;
const validQty = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= MAX_QTY;
const round = (n: number) => Math.round(n * 1000) / 1000;
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

/* What another person may do, from their saved roles (the same rules as the api's can()). */
export async function personRoles(db: any, who: Person): Promise<{ order: boolean; assistant: boolean } | null> {
  if (who === "rozha") return { order: true, assistant: true };
  const { data, error } = await db.from("app_accounts").select("roles").eq("id", who).maybeSingle();
  if (error) return null;
  const roles: string[] = Array.isArray(data?.roles) ? data.roles : who === "ahmad" ? [] : ["assistant"];
  return { order: who === "yunis" || roles.includes("order"), assistant: roles.includes("assistant") };
}

type Ctx = { db: any; json: (b: unknown, status?: number) => Response; fail: (code: string, status?: number) => Response; account: Person;
  limit: (keys: string[], limits: number[]) => Promise<Response | null> };

/* ---------- Screen notes ---------- */
export const NOTE_LOOKS = ["hearts", "confetti", "stars", "plain"];
const toNote = (r: any) => ({ id: r.id, from: r.from_account, to: r.to_accounts, text: r.body, look: r.look, at: r.created_at,
  seen: r.seen ?? {}, reactions: r.reactions ?? {} });
export const NOTE_REACTIONS = ["love", "thanks"];
/* At most this many notes a day from one person to another (2026-12-11: so it never gets annoying). */
export const NOTES_PER_DAY = 3;
const bDay = (t: number | string | Date = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
/* Midnight in Baghdad (UTC+3, no daylight saving) as an ISO time. */
const bMidnight = () => new Date(Date.parse(bDay() + "T00:00:00+03:00")).toISOString();
/* The people this sender has already sent NOTES_PER_DAY notes to today. */
export async function notesFull(db: any, from: Person, to: Person[]): Promise<Person[] | null> {
  const { data, error } = await db.from("app_screen_notes").select("to_accounts").eq("from_account", from).gte("created_at", bMidnight()).limit(60);
  if (error) return null;
  return to.filter((p) => (data ?? []).filter((r: any) => (r.to_accounts ?? []).includes(p)).length >= NOTES_PER_DAY);
}
export function notePeople(raw: unknown, me: Person): Person[] | null {
  const list = (Array.isArray(raw) ? raw : [raw]).map(personOf);
  if (!list.length || list.some((p) => !p)) return null;
  const out = [...new Set(list as Person[])].filter((p) => p !== me);
  return out.length ? out : null;
}
export async function pinNote(db: any, from: Person, to: Person[], body: string, look: string) {
  const full = await notesFull(db, from, to);
  if (!full) return { error: "load_failed" };
  if (full.length) return { error: "too_many_today", full };
  const { data, error } = await db.from("app_screen_notes").insert({ from_account: from, to_accounts: to, body, look: NOTE_LOOKS.includes(look) ? look : "hearts" }).select("*").single();
  return error ? { error: "save_failed" } : { note: toNote(data) };
}
async function listNotes(db: any, me: Person) {
  // A note waits up to 7 days to be seen; once seen it stays only until the end of that day.
  const since = new Date(Date.now() - 7 * 86400_000).toISOString(), today = bDay();
  const { data, error } = await db.from("app_screen_notes").select("*").is("removed_at", null).gte("created_at", since)
    .or(`from_account.eq.${me},to_accounts.cs.{${me}}`).order("created_at", { ascending: false }).limit(40);
  if (error) return null;
  const rows = data ?? [];
  const live = (r: any) => { const at = r.seen?.[me]; return !at || bDay(at) === today; };
  return { mine: rows.filter((r: any) => r.to_accounts.includes(me) && !(r.hidden_for ?? []).includes(me) && live(r)).map(toNote).reverse(),
    sent: rows.filter((r: any) => r.from_account === me).map(toNote) };
}
/* The sender takes a note back for everyone; anyone it was for puts it away for themselves. */
export async function putAwayNote(db: any, me: Person, id: string) {
  const { data: r, error } = await db.from("app_screen_notes").select("*").eq("id", id).is("removed_at", null).maybeSingle();
  if (error) return { error: "load_failed" };
  if (!r || !(r.from_account === me || r.to_accounts.includes(me))) return { error: "note_gone" };
  const change = r.from_account === me ? { removed_at: new Date().toISOString() } : { hidden_for: [...new Set([...(r.hidden_for ?? []), me])] };
  const up = await db.from("app_screen_notes").update(change).eq("id", id);
  return up.error ? { error: "save_failed" } : { ok: true, forEveryone: r.from_account === me };
}

/* Shown on my screen: the first time is kept (it clears at the end of that day). */
async function markSeen(db: any, me: Person, id: string) {
  const { data: r, error } = await db.from("app_screen_notes").select("id,to_accounts,seen").eq("id", id).is("removed_at", null).maybeSingle();
  if (error) return { error: "load_failed" };
  if (!r || !r.to_accounts.includes(me)) return { error: "note_gone" };
  if (r.seen?.[me]) return { ok: true };
  const up = await db.from("app_screen_notes").update({ seen: { ...(r.seen ?? {}), [me]: new Date().toISOString() } }).eq("id", id);
  return up.error ? { error: "save_failed" } : { ok: true };
}
/* Love or Thanks: it goes back to the sender, and the note is put away for the person who answered. */
async function reactNote(db: any, me: Person, id: string, kind: string) {
  const { data: r, error } = await db.from("app_screen_notes").select("*").eq("id", id).is("removed_at", null).maybeSingle();
  if (error) return { error: "load_failed" };
  if (!r || !r.to_accounts.includes(me)) return { error: "note_gone" };
  const now = new Date().toISOString();
  const up = await db.from("app_screen_notes").update({
    seen: { ...(r.seen ?? {}), [me]: r.seen?.[me] ?? now },
    reactions: { ...(r.reactions ?? {}), [me]: { kind, at: now } },
    hidden_for: [...new Set([...(r.hidden_for ?? []), me])],
  }).eq("id", id);
  return up.error ? { error: "save_failed" } : { ok: true };
}

/* ---------- Order requests ---------- */
type Line = { itemId: string; qty: number; name: string; unitId: string | null; supplierId: string | null };
async function unitWords(db: any) {
  const { data } = await db.from("app_units").select("id,en,ku,ar");
  return new Map<string, any>((data ?? []).map((u: any) => [u.id, u]));
}
const linesText = (lines: Line[], units: Map<string, any>, lang: "en" | "ku" | "ar") =>
  lines.map((l) => `${l.name} ${l.qty}${l.unitId && units.get(l.unitId) ? " " + (units.get(l.unitId)[lang] || units.get(l.unitId).en) : ""}`).join(lang === "en" ? ", " : "، ");

/* The items a person may be asked to order: in the catalog and orderable (what their Order tab shows). */
export async function checkRequestLines(db: any, raw: unknown, most = 40): Promise<{ lines?: Line[]; error?: string; missing?: string[] }> {
  if (!Array.isArray(raw) || !raw.length || raw.length > most) return { error: "invalid_lines" };
  const want = new Map<string, number>(), units = new Map<string, string>();
  for (const l of raw as any[]) {
    const id = clean(l?.itemId, 120), q = Number(l?.qty);
    if (!id || !validQty(q)) return { error: "invalid_lines" };
    const total = round((want.get(id) ?? 0) + q);
    if (total > MAX_QTY) return { error: "invalid_lines" };
    want.set(id, total);
    const unit = clean(l?.unitId, 120);
    if (unit) units.set(id, unit);
  }
  const { data, error } = await db.from("app_items").select("id,name,unit_id,supplier_id,available,kind").in("id", [...want.keys()]);
  if (error) return { error: "load_failed" };
  const found = new Map<string, any>((data ?? []).map((r: any) => [r.id, r]));
  const missing = [...want.keys()].filter((id) => !found.get(id) || found.get(id).available === false);
  if (missing.length) return { error: "not_orderable", missing };
  // The format it was ordered in, when the app has that unit; otherwise the item's own.
  const known = units.size ? new Set(((await db.from("app_units").select("id").in("id", [...new Set(units.values())])).data ?? []).map((u: any) => u.id)) : new Set();
  return { lines: [...want].map(([id, qty]) => { const r = found.get(id); return { itemId: id, qty, name: r.name, unitId: known.has(units.get(id)) ? units.get(id)! : r.unit_id ?? null, supplierId: r.supplier_id ?? null }; }) };
}

const REQUEST_STATUS = ["added", "sent", "dismissed"];
const toRequest = (r: any) => ({ id: r.id, from: r.from_account, to: r.to_account, lines: r.lines, note: r.note ?? "", status: r.status, createdAt: r.created_at, doneAt: r.done_at });

/* ---------- Order links (2026-12-11) ----------
   An order shared as a link instead of sent: it opens in the other person's basket to change and send.
   It works for 24 hours. */
const toLink = (r: any) => ({ id: r.id, from: r.from_account, lines: r.lines, note: r.note ?? "", createdAt: r.created_at, expiresAt: r.expires_at });

/* An order code's ID: 60 random bits, then zeros, so the link people share stays short (10 characters). It only
   opens for someone signed in, for 24 hours, and each account may try 60 a minute. */
export const shortLinkId = () => {
  const h = crypto.randomUUID().replaceAll("-", ""), r = h.slice(0, 12) + h.slice(20, 23);
  return `${r.slice(0, 8)}-${r.slice(8, 12)}-${r.slice(12)}0-0000-000000000000`;
};

export async function peopleRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, account } = c;
  if (M === "POST" && path === "order-links") {
    const limited = await c.limit([`account:${account}:order-links`], [30]); if (limited) return limited;
    const checked = await checkRequestLines(db, b?.lines, 200);
    if (checked.error === "not_orderable") return json({ error: "not_orderable", missing: checked.missing }, 409);
    if (checked.error) return fail(checked.error, checked.error === "load_failed" ? 503 : 400);
    const note = clean(b?.note, 300) || null;
    const { data, error } = await db.from("app_order_links").insert({ id: shortLinkId(), from_account: account, lines: checked.lines, note }).select("*").single();
    if (error) return fail("save_failed", 503);
    const candidates = PEOPLE.filter(id => id !== account && checked.lines!.length <= 40);
    const roles = await Promise.all(candidates.map(id => personRoles(db, id)));
    return json({ ...toLink(data), recipients: candidates.filter((_, i) => roles[i]?.order) });
  }
  const ol = /^order-links\/([0-9a-f-]{36})$/.exec(path);
  if (M === "GET" && ol) {
    const limited = await c.limit([`account:${account}:order-links-open`], [60]); if (limited) return limited;
    const { data: r, error } = await db.from("app_order_links").select("*").eq("id", ol[1]).maybeSingle();
    if (error) return fail("load_failed", 503);
    if (!r) return fail("link_gone", 404);
    if (Date.parse(r.expires_at) <= Date.now()) return json({ error: "link_expired", from: r.from_account }, 410);
    // The first time someone else opens it, the person who shared it hears about it.
    if (r.from_account !== account && !r.opened?.[account]) {
      const up = await db.from("app_order_links").update({ opened: { ...(r.opened ?? {}), [account]: new Date().toISOString() } }).eq("id", r.id);
      const n = PEOPLE_NAMES[account];
      if (!up.error && n) await pushToPeople([r.from_account], {
        title: { en: `${n.en} opened your order`, ku: `${n.ku} داواکارییەکەتی کردەوە`, ar: `فتح ${n.ar} طلبك` },
        body: { en: "They can change it and send it.", ku: "دەتوانێت بیگۆڕێت و بینێرێت.", ar: "يمكنه تعديله وإرساله." },
        view: "order", tag: `ricotta-link-${r.id}`,
      }).catch(() => {});
    }
    return json(toLink(r));
  }
  if (M === "GET" && path === "screen-notes") {
    const r = await listNotes(db, account);
    return r ? json(r) : fail("load_failed", 503);
  }
  if (M === "POST" && path === "screen-notes") {
    const limited = await c.limit([`account:${account}:people`], [20]); if (limited) return limited;
    const to = notePeople(b?.to, account), body = clean(b?.text, 300);
    if (!to || !body) return fail("invalid_input");
    const r = await pinNote(db, account, to, body, String(b?.look ?? "hearts"));
    if (r.error === "too_many_today") return json({ error: "too_many_today", full: r.full, limit: NOTES_PER_DAY }, 429);
    return r.error ? fail(r.error, 503) : json(r.note);
  }
  const ns = /^screen-notes\/([0-9a-f-]{36})\/(seen|react)$/.exec(path);
  if (M === "POST" && ns) {
    const limited = await c.limit([`account:${account}:notes-read`], [120]); if (limited) return limited;
    if (ns[2] === "react" && !NOTE_REACTIONS.includes(String(b?.kind))) return fail("invalid_input");
    const r = ns[2] === "seen" ? await markSeen(db, account, ns[1]) : await reactNote(db, account, ns[1], String(b.kind));
    return r.error ? fail(r.error, r.error === "note_gone" ? 409 : 503) : json(r);
  }
  const nm = /^screen-notes\/([0-9a-f-]{36})$/.exec(path);
  if (M === "DELETE" && nm) {
    const r = await putAwayNote(db, account, nm[1]);
    return r.error ? fail(r.error, r.error === "note_gone" ? 409 : 503) : json(r);
  }
  if (M === "GET" && path === "order-requests") {
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const [inc, out] = await Promise.all([
      db.from("app_order_requests").select("*").eq("to_account", account).eq("status", "open").gte("created_at", since).order("created_at", { ascending: false }).limit(20),
      db.from("app_order_requests").select("*").eq("from_account", account).gte("created_at", new Date(Date.now() - 14 * 86400_000).toISOString()).order("created_at", { ascending: false }).limit(20),
    ]);
    if (inc.error || out.error) return fail("load_failed", 503);
    return json({ incoming: (inc.data ?? []).map(toRequest), outgoing: (out.data ?? []).map(toRequest) });
  }
  if (M === "POST" && path === "order-requests") {
    const limited = await c.limit([`account:${account}:people`], [20]); if (limited) return limited;
    const to = personOf(b?.to);
    if (!to || to === account) return fail("invalid_input");
    const roles = await personRoles(db, to);
    if (!roles) return fail("load_failed", 503);
    if (!roles.order) return fail("cannot_order", 409);
    const checked = await checkRequestLines(db, b?.lines);
    if (checked.error === "not_orderable") return json({ error: "not_orderable", missing: checked.missing }, 409);
    if (checked.error) return fail(checked.error, checked.error === "load_failed" ? 503 : 400);
    const note = clean(b?.note, 300) || null;
    const { data, error } = await db.from("app_order_requests").insert({ from_account: account, to_account: to, lines: checked.lines, note }).select("*").single();
    if (error) return fail("save_failed", 503);
    const units = await unitWords(db), n = PEOPLE_NAMES[account];
    await pushToPeople([to], {
      title: { en: `${n.en} asked you to order`, ku: `${n.ku} داوای لێکردیت داوا بکەیت`, ar: `طلب منك ${n.ar} أن تطلب` },
      body: { en: linesText(checked.lines!, units, "en"), ku: linesText(checked.lines!, units, "ku"), ar: linesText(checked.lines!, units, "ar") },
      view: "order", tag: `ricotta-request-${data.id}`,
    });
    return json(toRequest(data));
  }
  const m = /^order-requests\/([0-9a-f-]{36})$/.exec(path);
  if (M === "PUT" && m) {
    const status = String(b?.status ?? "");
    if (!REQUEST_STATUS.includes(status)) return fail("invalid_input");
    // Open -> any; added -> sent (the basket was sent later). Only the person asked.
    const from = status === "sent" ? ["open", "added"] : ["open"];
    const { data, error } = await db.from("app_order_requests").update({ status, done_at: new Date().toISOString(), done_by: account })
      .eq("id", m[1]).eq("to_account", account).in("status", from).select("*").maybeSingle();
    if (error) return fail("save_failed", 503);
    if (!data) return fail("request_gone", 409);
    if (status !== "dismissed") {
      const units = await unitWords(db), n = PEOPLE_NAMES[account];
      const words = status === "sent"
        ? { en: `${n.en} sent your request: ${linesText(data.lines, units, "en")}.`, ku: `${n.ku} داواکارییەکەی تۆی نارد: ${linesText(data.lines, units, "ku")}.`, ar: `أرسل ${n.ar} طلبك: ${linesText(data.lines, units, "ar")}.` }
        : { en: `${n.en} added your request to the order: ${linesText(data.lines, units, "en")}.`, ku: `${n.ku} داواکارییەکەی تۆی خستە ناو داواکاری: ${linesText(data.lines, units, "ku")}.`, ar: `أضاف ${n.ar} طلبك إلى الطلبية: ${linesText(data.lines, units, "ar")}.` };
      await pushToPeople([data.from_account], { title: n, body: words, view: "assistant", tag: `ricotta-request-${data.id}-${status}` });
    }
    return json(toRequest(data));
  }
  return null;
}

/* ---------- Rico's tools ---------- */
export const PEOPLE_TOOLS = [
  { name: "pin_note", description: "Pin a short note on other people's screens in the app (Rozh, Yunis, Ahmad): 'write Ahmad that I love him', 'tell Yunis the meat is late'. It shows once at a calm moment (not while they type), then they answer with Love, Thanks or Reply; it clears by itself at the end of the day. There is no notification. At most 3 notes a day from one person to another. Shows a card first; it is pinned only when the person taps Pin. Write it in first person from the sender, in their language and words ('I love you'). Pick look: hearts for love or missing someone, confetti for good news or thanks, stars for praise, plain for work. Unless the person said 'only' or named everyone who should see it, ask first who may see it (for Ahmad: 'Only Ahmad, or can Yunis see it too?') and set audience_clear true only after that.",
    input_schema: { type: "object", properties: { to: { type: "array", items: { type: "string" }, description: "rozha, yunis, ahmad (or their names)" }, message: { type: "string", description: "At most 300 characters" },
      look: { type: "string", enum: ["hearts", "confetti", "stars", "plain"] }, audience_clear: { type: "boolean", description: "True only when the person said exactly who may see it" } }, required: ["to", "message", "audience_clear"] } },
  { name: "screen_notes", description: "The notes on this person's screen, and the ones they sent others in the last 7 days, with who has seen them (seen_by) and their answers (love or thanks).", input_schema: { type: "object", properties: {} } },
  { name: "put_away_note", description: "Take a pinned note off the screen: 'put Rozh's note away', 'remove the note I sent Ahmad'. A note this person sent is taken back for everyone; a note sent to them is put away only for them. Give from (who sent it) or to (who it was for); the newest matching note is used.",
    input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } } } },
  { name: "request_order", description: "Ask another person to order items: 'remind Yunis to order oranges and bananas'. Only items that person can order on their Order screen: pass item_id from find_items, or the item's name in item when find_items isn't available. Shows a card; when sent, the list waits on that person's Order screen with Add to basket and Send to supplier, and their phone gets a notification. Leave qty out when the person didn't say an amount: the usual amount is used.",
    input_schema: { type: "object", properties: { to: { type: "string" }, lines: { type: "array", maxItems: 40, items: { type: "object", properties: { item_id: { type: "string" }, item: { type: "string", description: "The item's name, when there is no item_id" }, qty: { type: "number" } } } }, note: { type: "string", description: "Optional, at most 300 characters" } }, required: ["to", "lines"] } },
  { name: "order_requests", description: "Order requests: the ones waiting for this person on their Order screen, and the ones this person sent to others in the last 14 days with whether they were added or sent.",
    input_schema: { type: "object", properties: {} } },
];
export const PEOPLE_TOOL_NAMES = new Set(PEOPLE_TOOLS.map((t) => t.name));
export const PEOPLE_MANUAL = `- People: Rozh, Yunis and Ahmad can reach each other through you. "Tell Ahmad ...", "write Ahmad that ..." -> pin_note (a note pinned on their screen with a fun look; a card first). If they didn't say who may see it, ask "Only Ahmad, or can Yunis see it too?" before calling it. "Put it away" -> put_away_note. "Remind Yunis to order X" or "ask Yunis to order X" -> find_items, then request_order with item_id (only orderable items; when an item isn't in the catalog, say so instead of guessing). Never claim a message or request was sent: the card does it.`;

type Emit = (e: any) => void;
const cardId = () => "p" + crypto.randomUUID().slice(0, 8);

export async function runPeopleTool(db: any, w: any, name: string, a: any, emit: Emit): Promise<unknown> {
  const me = w.account as Person;
  if (name === "pin_note") {
    const to = notePeople(a?.to, me), message = clean(a?.message, 300);
    if (!to) return { error: "unknown_person", note: "Only Rozh, Yunis and Ahmad (not the sender). Ask who it is for." };
    if (!message) return { error: "Write the note." };
    const full = await notesFull(db, me, to);
    if (full?.length) return { error: "too_many_today", note: `${full.map((p) => PEOPLE_NAMES[p].en).join(" and ")} already got ${NOTES_PER_DAY} notes from them today, the most in one day. Say so kindly and offer to send it tomorrow.` };
    if (a?.audience_clear !== true) return { error: "ask_audience", note: "Ask who may see it first (for example: Only Ahmad, or can Yunis see it too?), then call again with audience_clear true." };
    emit({ type: "proposal", proposal: { id: cardId(), kind: "screen_note", to, message, look: NOTE_LOOKS.includes(a?.look) ? a.look : "hearts" } });
    return { shown: true, note: "A card is on screen; the note is pinned only when they tap Pin. Do not say it was pinned." };
  }
  if (name === "screen_notes") {
    const r = await listNotes(db, me);
    if (!r) return { error: "load_failed" };
    const v = (n: any) => ({ from: PEOPLE_NAMES[n.from as Person]?.en, to: n.to.map((p: Person) => PEOPLE_NAMES[p]?.en), text: n.text, at: n.at,
      seen_by: Object.fromEntries(Object.entries(n.seen ?? {}).map(([p, at]) => [PEOPLE_NAMES[p as Person]?.en ?? p, at])),
      answers: Object.fromEntries(Object.entries(n.reactions ?? {}).map(([p, r]: [string, any]) => [PEOPLE_NAMES[p as Person]?.en ?? p, r?.kind])) });
    return { on_my_screen: r.mine.map(v), i_pinned: r.sent.map(v) };
  }
  if (name === "put_away_note") {
    const r = await listNotes(db, me);
    if (!r) return { error: "load_failed" };
    const from = a?.from ? personOf(a.from) : null, to = a?.to ? personOf(a.to) : null;
    const pool = [...r.mine, ...r.sent.filter((n: any) => !r.mine.some((m: any) => m.id === n.id))]
      .filter((n: any) => (!from || n.from === from) && (!to || n.to.includes(to))).sort((x: any, y: any) => Date.parse(y.at) - Date.parse(x.at));
    if (!pool.length) return { error: "no_note", note: "There is no such note on the screen. Say so." };
    const done = await putAwayNote(db, me, pool[0].id);
    if (done.error) return { error: done.error };
    return { put_away: pool[0].text, for_everyone: done.forEveryone };
  }
  if (name === "request_order") {
    const to = personOf(a?.to);
    if (!to) return { error: "unknown_person", note: "Only Rozh, Yunis and Ahmad. Ask who should order." };
    if (to === me) return { error: "same_person", note: "They can add these to their own order: use propose_order_draft instead." };
    const roles = await personRoles(db, to);
    if (!roles) return { error: "load_failed" };
    if (!roles.order) return { error: "cannot_order", note: `${PEOPLE_NAMES[to].en} has no Order screen, so they can't be asked to order. Say so.` };
    const raw = Array.isArray(a?.lines) ? a.lines.slice(0, 40) : [];
    const lines: { itemId: string; qty: number }[] = [];
    const unknown: string[] = [];
    // The other person's Order screen list, read here: Ahmad's own Rico has no catalog to look in.
    const listed = await db.from("app_items").select("id,name,aliases,available").limit(5000);
    if (listed.error) return { error: "load_failed" };
    const orderable = ((listed.data ?? []) as any[]).filter((i) => i.available !== false);
    const ambiguous: { asked: string; options: string[] }[] = [];
    for (const l of raw) {
      let it = l?.item_id ? orderable.find((i: any) => i.id === l.item_id) : null;
      if (!it && l?.item) {
        // By name (Ahmad has no find_items): an exact name or search name first, then names that contain it.
        const want = fold(l.item);
        const exact = orderable.filter((i: any) => fold(i.name) === want || (i.aliases ?? []).some((x: string) => fold(x) === want));
        const near = exact.length ? exact : orderable.filter((i: any) => fold(i.name).includes(want) || (i.aliases ?? []).some((x: string) => fold(x).includes(want)));
        if (near.length === 1) it = near[0];
        else if (near.length > 1) { ambiguous.push({ asked: String(l.item), options: near.slice(0, 8).map((i: any) => i.name) }); continue; }
      }
      if (!it) { unknown.push(String(l?.item_id ?? l?.item ?? "")); continue; }
      let q = Number(l?.qty);
      if (!validQty(q)) q = Number(w.usualQty?.(it.id)) || 1;
      lines.push({ itemId: it.id, qty: round(Math.min(MAX_QTY, q)) });
    }
    if (ambiguous.length) return { error: "ambiguous", choices: ambiguous, note: "Ask which one they mean, then call request_order again with item_id or the exact name." };
    if (unknown.length) return { error: "not_orderable", item_ids: unknown, note: "These are not in the catalog or can't be ordered now. Use find_items, or tell them it isn't in the list." };
    if (!lines.length) return { error: "Give at least one item_id from find_items." };
    const checked = await checkRequestLines(db, lines);
    if (checked.error) return { error: checked.error };
    emit({ type: "proposal", proposal: { id: cardId(), kind: "order_request", to, lines: checked.lines, note: clean(a?.note, 300) } });
    return { shown: true, note: "A card with the list is on screen; it is sent when they tap Send. Do not say it was sent." };
  }
  if (name === "order_requests") {
    const since = new Date(Date.now() - 14 * 86400_000).toISOString();
    const [inc, out] = await Promise.all([
      db.from("app_order_requests").select("*").eq("to_account", me).eq("status", "open").order("created_at", { ascending: false }).limit(20),
      db.from("app_order_requests").select("*").eq("from_account", me).gte("created_at", since).order("created_at", { ascending: false }).limit(20),
    ]);
    if (inc.error || out.error) return { error: "load_failed" };
    const view = (r: any) => ({ from: PEOPLE_NAMES[r.from_account as Person]?.en, to: PEOPLE_NAMES[r.to_account as Person]?.en, status: r.status, at: r.created_at,
      items: (r.lines ?? []).map((l: any) => `${l.name} ${l.qty}`), note: r.note ?? undefined });
    return { waiting_for_me: (inc.data ?? []).map(view), i_sent: (out.data ?? []).map(view) };
  }
  return undefined;
}

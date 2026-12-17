// Read a zone's handwritten page for Smart Transfer (Rozh, 2026-12-15).
// The kitchen writes what a zone needs on paper, in Arabic or Sorani, often in a hurry. The app sends a
// photo of the page and the stock items that can be moved; the AI reads each line and matches it to one of
// those items. Nothing is added or moved here: the rows are suggestions the person checks and adds herself.
import { config } from "./assistant.ts";

const SONNET = "claude-sonnet-5-5", HAIKU = "claude-haiku-5-5", GEMINI = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 60_000;
export type PageRow = { written: string; item: string | null; qty: number | null; unit: string | null };

function prompt(zone: string, items: string[]) {
  return `This is a photo of a handwritten list from a restaurant kitchen. The zone "${zone}" wrote what it needs to be moved to it from the main storage today. The writing is Arabic or Kurdish Sorani (Arabic script), sometimes with English words, and it can be messy. Arabic-Indic digits (٠-٩) and Persian digits (۰-۹) are numbers. The page is often a table with columns such as the date, the item name (اسم المادة) and the quantity (الكمية).

Read every line that names an item, top to bottom, and match it to ONE item from the list below if you are reasonably sure. Use the exact name from the list. If you are not sure, set "item" to null. Never invent items that are not on the list.
For each line give:
- "written": what is written, copied as well as you can (short),
- "item": the exact list name or null,
- "qty": the amount as a number (convert Arabic digits; "نص" or "نصف" is 0.5), or null if there is none,
- "unit": the unit as written, translated to a short word such as kg, piece, box, carton, bag, bottle, or null.
Skip headings, dates, signatures and crossed-out lines.

Answer with JSON only, no other words: {"rows":[{"written":"...","item":"...","qty":1,"unit":"kg"}]}

Items that can be moved:
${items.join("\n")}`;
}
function parse(raw: string | null, allowed: Set<string>): PageRow[] | null {
  if (!raw) return null;
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: any;
  try { j = JSON.parse(m[0]); } catch { return null; }
  if (!Array.isArray(j?.rows)) return null;
  const clean = (v: unknown, n: number) => typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "";
  return j.rows.slice(0, 80).map((r: any) => {
    const item = typeof r?.item === "string" && allowed.has(r.item) ? r.item : null;
    const q = Number(r?.qty);
    return { written: clean(r?.written, 80), item, qty: Number.isFinite(q) && q > 0 && q < 1e6 ? Math.round(q * 1000) / 1000 : null, unit: clean(r?.unit, 20) || null };
  }).filter((r: PageRow) => r.written || r.item);
}
async function anthropic(key: string, model: string, photo: string, text: string) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo } }, { type: "text", text }] }] }),
  });
  if (!r.ok) { console.error("read page: anthropic", model, r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.content ?? []).map((c: any) => c.text ?? "").join("");
}
async function gemini(key: string, photo: string, text: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: photo } }, { text }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4000, responseMimeType: "application/json" } }),
  });
  if (!r.ok) { console.error("read page: gemini", r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
}

export async function readTransferPage(db: any, body: any): Promise<{ rows: PageRow[] } | { error: string; status: number }> {
  const photo = typeof body?.photo === "string" ? body.photo.replace(/^data:image\/jpeg;base64,/, "") : "";
  if (!isJpeg64(photo, 6_000_000)) return { error: "invalid_photo", status: 400 };
  const zone = typeof body?.zone === "string" ? body.zone.trim().slice(0, 80) : "";
  const items = Array.isArray(body?.items) ? [...new Set(body.items.filter((n: unknown) => typeof n === "string" && n.trim() && n.length <= 160).map((n: string) => n.trim()))].slice(0, 800) as string[] : [];
  if (!zone || !items.length) return { error: "invalid_input", status: 400 };
  const k = await config(db, true);
  if (!(k.anthropicKey || k.geminiKey)) return { error: "ai_off", status: 503 };
  const text = prompt(zone, items), allowed = new Set(items);
  const tries: (() => Promise<string | null>)[] = [];
  if (k.anthropicKey) tries.push(() => anthropic(k.anthropicKey, SONNET, photo, text), () => anthropic(k.anthropicKey, HAIKU, photo, text));
  if (k.geminiKey) tries.push(() => gemini(k.geminiKey, photo, text));
  for (const one of tries) {
    const rows = parse(await one().catch((e) => { console.error("read page failed", String((e as Error)?.name ?? "error")); return null; }), allowed);
    if (rows) return { rows };
  }
  return { error: "ai_unavailable", status: 503 };
}

const isJpeg64 = (b64: string, max: number) => b64.length >= 200 && b64.length <= max && b64.startsWith("/9j/") && /^[A-Za-z0-9+/]+={0,2}$/.test(b64);

/* ---------- The pages, kept on the server so every device has them (Rozh, 2026-12-16) ---------- */
const BUCKET = "receipt-photos", KEEP_DAYS = 3, LINK_LIFE = 86400, MAX_PAGES = 60;
const UUID = /^[0-9a-f-]{36}$/;
const pagesTable = (db: any) => db.from("app_tf_pages");
async function pageLink(db: any, path: string) {
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, LINK_LIFE);
  return data?.signedUrl ?? null;
}
async function pagesOf(db: any, account: string) {
  // Pages older than 3 days go when the list is read.
  const cut = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
  const { data: old } = await pagesTable(db).select("id,path").eq("account", account).lt("created_at", cut).limit(100);
  if (old?.length) {
    await db.storage.from(BUCKET).remove(old.map((p: any) => p.path));
    await pagesTable(db).delete().in("id", old.map((p: any) => p.id));
  }
  const { data, error } = await pagesTable(db).select("id,zone,title,path,read,created_at,updated_at").eq("account", account)
    .order("created_at", { ascending: true }).limit(MAX_PAGES);
  if (error) throw error;
  return Promise.all((data ?? []).map(async (p: any) => ({ id: p.id, zone: p.zone, title: p.title, read: p.read, at: p.created_at,
    v: p.updated_at, url: await pageLink(db, p.path) })));
}
function bytesOf(b64: string) { try { return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return null; } }
async function downloadB64(db: any, path: string) {
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* Which zone a page is for, from the title written at its top. The titles are Arabic or Kurdish Sorani and
   the zones have English names, so the AI matches by meaning (Rozh, 2026-12-16: Minibar written in Arabic
   goes to Minibar). Haiku first (quick and cheap), then Sonnet, then Gemini. */
function zonePrompt(zones: string[]) {
  return `This is a photo of a page from a restaurant's transfer notebook. At the top of the page (or along one side if the photo is turned) a title names the section of the restaurant the page is for. The title is written in Arabic or Kurdish Sorani (Arabic script), sometimes with English.

Which ONE of these sections is it? The names below are in English; match by meaning, not by letters. Examples of how they can be written: Appetizers: مقبلات / موقەبیلات / ئەپەتایزەر; Minibar: ميني بار / مینی بار; Kentucky: كنتاكي / کەنتاکی; Al Gharbiyah: الغربية / غەربی; Al Sharqiyah: الشرقية / شەرقی; Kebab: كباب / کەباب; Grilled Foods: مشويات / گریل; Pizza: بيتزا / پیتزا; Cleaner & Waiters: قسم پاك كه ره وه / پاککەرەوە / عمال النظافة / الويترية / گارسۆن; Bakery: مخبز / فرن / نانەوا / صمون; Teahouse: چايخانة / چایخانە / مقهى. "قسم" means section.

Sections:
${zones.join("\n")}

Answer with JSON only: {"title":"the title as written","zone":"exact section name from the list, or null if you are not sure"}`;
}
async function zoneOf(db: any, photo: string, zones: string[]): Promise<{ zone: string | null; title: string | null }> {
  const k = await config(db, true);
  const text = zonePrompt(zones), allowed = new Set(zones);
  const tries: (() => Promise<string | null>)[] = [];
  if (k.anthropicKey) tries.push(() => anthropic(k.anthropicKey, HAIKU, photo, text), () => anthropic(k.anthropicKey, SONNET, photo, text));
  if (k.geminiKey) tries.push(() => gemini(k.geminiKey, photo, text));
  for (const one of tries) {
    const raw = await one().catch(() => null);
    const m = raw?.match(/\{[\s\S]*\}/);
    if (!m) continue;
    try {
      const j = JSON.parse(m[0]);
      const title = typeof j?.title === "string" ? j.title.normalize("NFC").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120) || null : null;
      return { zone: typeof j?.zone === "string" && allowed.has(j.zone) ? j.zone : null, title };
    } catch { /* the next reader */ }
  }
  return { zone: null, title: null };
}

type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: string;
  limit: (keys: string[], limits: number[]) => Promise<Response | null> };
const zoneName = (v: unknown) => typeof v === "string" && v.trim() && v.length <= 80 ? v.trim() : null;
const zoneList = (v: unknown) => Array.isArray(v) ? [...new Set(v.map(zoneName).filter(Boolean))].slice(0, 40) as string[] : [];

export async function transferPagesRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, account } = ctx;
  let m: RegExpMatchArray | null;
  // The running Smart Transfer session, the same on every device of this account (Rozh, 2026-12-17).
  if (path === "transfers/session") {
    const t = db.from("app_tf_session");
    if (M === "GET") {
      const { data, error } = await t.select("session,updated_at").eq("account", account).maybeSingle();
      if (error) throw error;
      return json({ session: data?.session ?? null, at: data?.updated_at ?? null });
    }
    if (M !== "PUT") return fail("not_found", 404);
    const v = b?.session;
    let session: Record<string, unknown> | null = null;
    if (v !== null) {
      const day = typeof v?.on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.on) ? v.on : "";
      if (!day || typeof v?.yesterday !== "boolean") return fail("invalid_input");
      session = { on: day, yesterday: v.yesterday, zone: zoneName(v?.zone) || null };
    }
    const at = new Date().toISOString();
    const { error } = await t.upsert({ account, session, updated_at: at }, { onConflict: "account" });
    if (error) return fail("save_failed", 503);
    return json({ session, at });
  }
  if (path === "transfers/pages") {
    if (M === "GET") return json({ pages: await pagesOf(db, account) });
    if (M !== "POST") return fail("not_found", 404);
    // A new page: for a zone, or {auto:true, zones:[...]} to let Rico read which zone from its title.
    const photo = typeof b?.photo === "string" ? b.photo.replace(/^data:image\/jpeg;base64,/, "") : "";
    if (!isJpeg64(photo, 4_200_000)) return fail("invalid_photo");
    const { count } = await pagesTable(db).select("id", { count: "exact", head: true }).eq("account", account);
    if ((count ?? 0) >= MAX_PAGES) return fail("pages_full", 409);
    let zone = zoneName(b?.zone), title: string | null = null;
    if (!zone && b?.auto) {
      const zones = zoneList(b?.zones);
      if (!zones.length) return fail("invalid_input");
      const limited = await ctx.limit([`account:${account}:page-zone`], [120]); if (limited) return limited;
      ({ zone, title } = await zoneOf(db, photo, zones));
    }
    const bytes = bytesOf(photo);
    if (!bytes) return fail("invalid_photo");
    const file = `tpages/${account}/${crypto.randomUUID()}.jpg`;
    const { error: up } = await db.storage.from(BUCKET).upload(file, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: "604800" });
    if (up) return fail("upload_failed", 503);
    const { data, error } = await pagesTable(db).insert({ account, zone, title, path: file }).select("id").single();
    if (error) { await db.storage.from(BUCKET).remove([file]); return fail("save_failed", 503); }
    return json({ id: data.id, zone, title, pages: await pagesOf(db, account) });
  }
  if ((m = path.match(/^transfers\/pages\/([0-9a-f-]{36})(\/read)?$/)) && UUID.test(m[1])) {
    const { data: p, error } = await pagesTable(db).select("id,path,zone").eq("id", m[1]).eq("account", account).maybeSingle();
    if (error) throw error;
    if (!p) return M === "DELETE" ? json({ pages: await pagesOf(db, account) }) : fail("not_found", 404);
    if (m[2]) {
      // Rico reads the handwriting on a page already here (no second upload); what he read is kept for every device.
      if (M !== "POST") return fail("not_found", 404);
      const limited = await ctx.limit([`account:${account}:read-page`], [40]); if (limited) return limited;
      const photo = await downloadB64(db, p.path);
      if (!photo) return fail("page_unavailable", 503);
      const out = await readTransferPage(db, { photo, zone: zoneName(b?.zone) || p.zone || "", items: b?.items });
      if ("error" in out) return fail(out.error, out.status);
      const read = { rows: out.rows, at: new Date().toISOString() };
      await pagesTable(db).update({ read, updated_at: new Date().toISOString() }).eq("id", p.id);
      return json({ read });
    }
    if (M === "DELETE") {
      await pagesTable(db).delete().eq("id", p.id);
      await db.storage.from(BUCKET).remove([p.path]);
      return json({ pages: await pagesOf(db, account) });
    }
    if (M === "PATCH") {
      // Another zone, or the page turned (a new photo in place of the old one, and what was read is cleared).
      const set: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (b?.zone !== undefined) set.zone = zoneName(b.zone);
      let file: string | null = null;
      if (typeof b?.photo === "string") {
        const photo = b.photo.replace(/^data:image\/jpeg;base64,/, ""), bytes = isJpeg64(photo, 4_200_000) ? bytesOf(photo) : null;
        if (!bytes) return fail("invalid_photo");
        file = `tpages/${account}/${crypto.randomUUID()}.jpg`;
        const { error: up } = await db.storage.from(BUCKET).upload(file, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: "604800" });
        if (up) return fail("upload_failed", 503);
        set.path = file; set.read = null;
      }
      const { error: e2 } = await pagesTable(db).update(set).eq("id", p.id);
      if (e2) { if (file) await db.storage.from(BUCKET).remove([file]); return fail("save_failed", 503); }
      if (file) await db.storage.from(BUCKET).remove([p.path]);
      return json({ pages: await pagesOf(db, account) });
    }
  }
  return null;
}

// The receipt's own photo, the paper from the supplier (Rozh, 2026-12-15).
// Ricotta Restaurant keeps a photo with each receipt for the accountant. Rozh takes the photo on her phone
// and types the receipt on her computer, so a photo first waits in her tray (app_rr_papers) and shows on
// every device at once; one tap puts it on a receipt draft. When Rico fills the receipt in Ricotta
// Restaurant, he adds the photo to its photo field and checks after saving that it was kept.
// The same private bucket and browser caching as the other receipt photos (receipts.ts).
const BUCKET = "receipt-photos", PHOTO_CACHE = "604800";

const rr = (db: any, table: string) => db.from(`app_rr_${table}`);
const UUID = /^[0-9a-f-]{36}$/;
const TRAY_DAYS = 7, TRAY_MAX = 12;
export const PAPER_LINK_LIFE = 86400;

/* A JPEG the app made (at most about 3 MB), or null. */
export function jpegOf(v: unknown): Uint8Array | null {
  if (typeof v !== "string") return null;
  const b64 = v.replace(/^data:image\/jpeg;base64,/, "");
  if (b64.length < 200 || b64.length > 4_200_000 || !b64.startsWith("/9j/") || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  try { return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return null; }
}
export async function put(db: any, path: string, bytes: Uint8Array) {
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: PHOTO_CACHE });
  return !error;
}
export async function link(db: any, path: string) {
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, PAPER_LINK_LIFE);
  return data?.signedUrl ?? null;
}
export async function trayOf(db: any, account: string) {
  const since = new Date(Date.now() - TRAY_DAYS * 86400_000).toISOString();
  const { data, error } = await rr(db, "papers").select("id,path,created_at").eq("account", account).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(TRAY_MAX);
  if (error) throw error;
  return Promise.all((data ?? []).map(async (p: any) => ({ id: p.id, at: p.created_at, url: await link(db, p.path) })));
}

type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: string | null };
export async function papersRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = ctx, account = ctx.account ?? "rozha";
  let m: RegExpMatchArray | null;
  if (path === "receipt-papers/drafts" && M === "GET") {
    if (!ctx.account) return fail("forbidden", 403);
    const { data, error } = await rr(db, "receipts")
      .select("id,supplier,invoice,zone,updated_at,paper_at")
      .eq("created_by", account).eq("status", "draft").order("updated_at", { ascending: false });
    if (error) throw error;
    return json({ drafts: data.filter((r: any) => r.supplier).map((r: any) => ({
      id:r.id, supplier:r.supplier, invoice:r.invoice, zone:r.zone, at:r.updated_at, paperAt:r.paper_at,
    })) });
  }
  // The tray: photos waiting for a receipt.
  if (path === "receipt-papers") {
    if (M === "GET") return json({ papers: await trayOf(db, account) });
    if (M !== "POST") return fail("not_found", 404);
    const bytes = jpegOf(b?.photo);
    if (!bytes) return fail("invalid_photo");
    const { count } = await rr(db, "papers").select("id", { count: "exact", head: true }).eq("account", account);
    if ((count ?? 0) >= 40) return fail("tray_full", 409);
    const path = `papers/${account}/${crypto.randomUUID()}.jpg`;
    if (!(await put(db, path, bytes))) return fail("upload_failed", 503);
    const { data, error } = await rr(db, "papers").insert({ account, path }).select("id,created_at").single();
    if (error) { await db.storage.from(BUCKET).remove([path]); return fail("save_failed", 503); }
    return json({ paper: { id: data.id, at: data.created_at, url: await link(db, path) }, papers: await trayOf(db, account) });
  }
  if ((m = path.match(/^receipt-papers\/([0-9a-f-]{36})$/)) && M === "DELETE") {
    const { data: p } = await rr(db, "papers").select("id,path").eq("id", m[1]).eq("account", account).maybeSingle();
    if (!p) return json({ papers: await trayOf(db, account) });
    await rr(db, "papers").delete().eq("id", p.id);
    await db.storage.from(BUCKET).remove([p.path]);
    return json({ papers: await trayOf(db, account) });
  }
  // A receipt's photo: put on (from the tray or a new photo), taken off, or its link.
  if ((m = path.match(/^receipts\/([0-9a-f-]{36})\/paper$/))) {
    const id = m[1];
    const { data: r, error } = await rr(db, "receipts").select("id,status,created_by,version,paper_path,paper_at,supplier,invoice").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!r) return fail("not_found", 404);
    if (M === "GET") return json({ version:r.version, paper:!!r.paper_path, paperAt:r.paper_at, url: r.paper_path ? await link(db, r.paper_path) : null });
    // Only a draft, by the person typing it: once sent, Rico fills in exactly what was sent.
    if (r.status !== "draft" || r.created_by !== account) return fail("not_a_draft", 409);
    // A camera can stay open while another device edits or sends this draft.
    if (M === "POST" && b?.target && (b.target.supplier !== r.supplier ||
      b.target.invoice !== r.invoice || b.target.paperAt !== r.paper_at)) return fail("draft_changed", 409);
    if (M === "POST" && b?.expectedPaperAt !== undefined && b.expectedPaperAt !== r.paper_at) return fail("draft_changed", 409);
    const old = r.paper_path as string | null;
    let next: string | null = null, fromTray: any = null;
    if (M === "POST") {
      if (typeof b?.paper === "string" && UUID.test(b.paper)) {
        const { data: p } = await rr(db, "papers").select("id,path").eq("id", b.paper).eq("account", account).maybeSingle();
        if (!p) return fail("paper_gone", 404);
        next = `${id}/paper-${Date.now()}.jpg`;
        const { error: mv } = await db.storage.from(BUCKET).move(p.path, next);
        if (mv) return fail("upload_failed", 503);
        fromTray = p;
      } else {
        const bytes = jpegOf(b?.photo);
        if (!bytes) return fail("invalid_photo");
        next = `${id}/paper-${Date.now()}.jpg`;
        if (!(await put(db, next, bytes))) return fail("upload_failed", 503);
      }
    } else if (M !== "DELETE") return fail("not_found", 404);
    const { data: u, error: e2 } = await rr(db, "receipts").update({ paper_path: next, paper_at: next ? new Date().toISOString() : null, version: r.version + 1, updated_at: new Date().toISOString() })
      .eq("id", id).eq("version", r.version).eq("status", "draft").select("version,paper_at").maybeSingle();
    if (e2 || !u) {
      // Not put on: a photo from the tray goes back to the tray, a new one is removed.
      if (next && fromTray) await db.storage.from(BUCKET).move(next, fromTray.path);
      else if (next) await db.storage.from(BUCKET).remove([next]);
      return fail("changed_elsewhere", 409);
    }
    if (fromTray) await rr(db, "papers").delete().eq("id", fromTray.id);
    if (old) await db.storage.from(BUCKET).remove([old]);
    return json({ version: u.version, paperAt:u.paper_at, paper: !!next, url: next ? await link(db, next) : null, ...(fromTray ? { papers: await trayOf(db, account) } : {}) });
  }
  return null;
}

/* For Rico on the Mac: the photo itself (base64), to put in Ricotta Restaurant's photo field. */
export async function paperForHelper(db: any, id: string) {
  const { data: r, error: e } = await rr(db, "receipts").select("paper_path").eq("id", id).maybeSingle();
  if (e) throw e;   // not "no photo": Rico asks again
  if (!r?.paper_path) return null;
  let { data, error } = await db.storage.from(BUCKET).download(r.paper_path);
  if (error || !data) ({ data, error } = await db.storage.from(BUCKET).download(r.paper_path));
  if (error || !data) throw new Error("paper_unavailable");
  const bytes = new Uint8Array(await data.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* Tray photos older than a week are removed (checked once a day with the other photos). */
export async function cleanOldPapers(db: any) {
  const before = new Date(Date.now() - TRAY_DAYS * 86400_000).toISOString();
  const { data } = await rr(db, "papers").select("id,path").lt("created_at", before).limit(200);
  if (!data?.length) return;
  await db.storage.from(BUCKET).remove(data.map((p: any) => p.path));
  await rr(db, "papers").delete().in("id", data.map((p: any) => p.id));
}

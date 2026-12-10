// Gemini's photos of a receipt or transfer, shared by receipts.ts and transfers.ts.
//
// A long form comes as several pages, top to bottom. Each page says which set it belongs to, its place
// (page 1..pages) and its own upload id (op). A person may approve only once every page of the newest
// "before" set of this send is there, and only that set is shown: an earlier, unfinished set never is.
// The upload id makes a repeated upload harmless: when the Mac lost the answer and sends the same page
// again, the server sees the same op and answers "ok" without adding a second photo.
// Photos sent without a set (older helpers, or one single picture) count as a complete set of one.

export type Photo = { kind: string; path: string; at: string; set?: string; page?: number; pages?: number; op?: string };
const ID = /^[A-Za-z0-9_-]{6,64}$/;

/* The set fields of an upload, checked; null when the upload has none (a single picture). */
export function photoSetOf(b: any): { set: string; page: number; pages: number; op: string } | { error: string } | null {
  const has = b && (b.set != null || b.page != null || b.pages != null);
  if (!has) return b && typeof b.op === "string" && ID.test(b.op) ? { set: b.op, page: 1, pages: 1, op: b.op } : null;
  const set = typeof b.set === "string" && ID.test(b.set) ? b.set : null;
  const page = Number.isSafeInteger(b.page) ? b.page : 0, pages = Number.isSafeInteger(b.pages) ? b.pages : 0;
  const op = typeof b.op === "string" && ID.test(b.op) ? b.op : set ? `${set}-${page}` : null;
  if (!set || !op || pages < 1 || pages > 60 || page < 1 || page > pages) return { error: "invalid_photo" };
  return { set, page, pages, op };
}

/* This send's photos (after a Retry, photos of an earlier send are left out), and for each kind with
   sets: complete sets only, each page once, in page order. */
export function sendPhotos(photos: Photo[] | null | undefined, sentAt?: string | null): Photo[] {
  const mine = (photos ?? []).filter((p) => !sentAt || !p.at || Date.parse(p.at) >= Date.parse(sentAt));
  const sets = new Map<string, Photo[]>();
  for (const p of mine) if (p.set) { const k = p.kind + "\u0000" + p.set; sets.set(k, [...(sets.get(k) ?? []), p]); }
  const complete = new Map<string, Photo[]>();
  for (const [k, list] of sets) {
    const pages = list[0].pages ?? 1, byPage = new Map<number, Photo>();
    for (const p of list) if (!byPage.has(p.page ?? 1)) byPage.set(p.page ?? 1, p);
    if (byPage.size === pages && list.every((p) => (p.pages ?? 1) === pages)) complete.set(k, [...byPage.keys()].sort((a, b) => a - b).map((n) => byPage.get(n)!));
  }
  // The newest complete "before" set is the one a person approves; older complete "before" sets of the
  // same send (a photo taken again) are not shown next to it.
  const newestBefore = [...complete.entries()].filter(([k]) => k.startsWith("before\u0000"))
    .sort((a, b) => Date.parse(b[1][0].at) - Date.parse(a[1][0].at))[0]?.[0];
  const out: Photo[] = [], done = new Set<string>();
  for (const p of mine) {
    if (!p.set) { out.push(p); continue; }
    const k = p.kind + "\u0000" + p.set;
    if (done.has(k) || !complete.has(k)) continue;
    if (p.kind === "before" && newestBefore && k !== newestBefore) continue;
    done.add(k); out.push(...complete.get(k)!);
  }
  // A complete "before" set beats an older loose single "before" picture of the same send.
  if (newestBefore) {
    const at = Date.parse(complete.get(newestBefore)![0].at);
    return out.filter((p) => p.kind !== "before" || p.set || Date.parse(p.at) > at);
  }
  return out;
}

/* Is there a full "before" photo of this send for a person to approve? */
export const readyToApprove = (photos: Photo[] | null | undefined, sentAt?: string | null) =>
  sendPhotos(photos, sentAt).some((p) => p.kind === "before" && !!p.at);

/* Adds one uploaded photo to the row. Another photo may be added at the same moment (or the same page
   sent twice), so it is written only if the row did not change since it was read, and tried again
   otherwise; a page already there (same op) is not added again. */
export async function addPhoto(table: () => any, id: string, entry: Photo, tries = 5): Promise<"added" | "already" | "failed"> {
  for (let n = 0; n < tries; n++) {
    const { data: r, error } = await table().select("photos,updated_at").eq("id", id).maybeSingle();
    if (error || !r) return "failed";
    if (entry.op && (r.photos ?? []).some((p: Photo) => p.op === entry.op)) return "already";
    const at = new Date().toISOString();
    const { data: u, error: e2 } = await table().update({ photos: [...(r.photos ?? []), entry], updated_at: at })
      .eq("id", id).eq("updated_at", r.updated_at).select("id").maybeSingle();
    if (e2) return "failed";
    if (u) return "added";
  }
  return "failed";
}

/* The file name of a page: fixed by its op, so sending the same page again finds the same file. */
export const photoPath = (id: string, kind: string, ext: string, op?: string) => `${id}/${kind}-${op ?? Date.now()}.${ext}`;

/* POST helper/{receipts|transfers}/:id/photo {kind, image, set?, page?, pages?, op?}. */
export async function uploadPhoto(db: any, bucket: string, cache: string, table: () => any, id: string, kinds: string[], b: any): Promise<{ ok: true; already?: boolean } | { error: string; status?: number }> {
  const kind = kinds.includes(b?.kind) ? b.kind : null;
  const bytes = typeof b?.image === "string" && b.image.length < 4_200_000 ? Uint8Array.from(atob(b.image), (c) => c.charCodeAt(0)) : null;
  const png = !!bytes && bytes[0] === 0x89 && bytes[1] === 0x50, jpeg = !!bytes && bytes[0] === 0xff && bytes[1] === 0xd8;
  const set = photoSetOf(b);
  if (!kind || !bytes || !(png || jpeg) || (set && "error" in set)) return { error: "invalid_photo" };
  const s = set as { set: string; page: number; pages: number; op: string } | null;
  const path = photoPath(id, kind, png ? "png" : "jpg", s?.op);
  const { error: up } = await db.storage.from(bucket).upload(path, bytes, { contentType: png ? "image/png" : "image/jpeg", upsert: false, cacheControl: cache });
  // The same page sent again (the answer to the first send was lost): the file is already there.
  const again = !!up && !!s && (Number(up.statusCode) === 409 || /exists|duplicate/i.test(String(up.message ?? "")));
  if (up && !again) return { error: "upload_failed", status: 503 };
  const entry: Photo = { kind, path, at: new Date().toISOString(), ...(s ? { set: s.set, page: s.page, pages: s.pages, op: s.op } : {}) };
  const done = await addPhoto(table, id, entry);
  return done === "failed" ? { error: "save_failed", status: 503 } : { ok: true, ...(done === "already" ? { already: true } : {}) };
}

// Direct messages between people (2026-12-15). Open someone's profile in Team and write to them.
// Only the two people in a conversation can read it, never anyone else (the owner included); new messages
// ping the other person's phone. Messages are kept for good: there is no delete here, no clean-up job touches
// app_messages, and the server role cannot delete them (grant select, insert, update only).
// Photos and voice messages (2026-12-24) sit in a private bucket; their links are made only for these two people.
import { pushToPeople } from "./people-push.ts";

const BUCKET = "message-media", LINK_LIFE = 86400, CACHE = "604800";

const PEOPLE = ["rozha", "yunis", "ahmad"];
const NAME: Record<string, string> = { rozha: "Rozh", yunis: "Yunis", ahmad: "Ahmad" };
const clean = (v: unknown) => typeof v === "string" ? v.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim() : "";
const row = (m: any, urls: Map<string, string> = new Map()) => ({ id: m.id, from: m.from_account, to: m.to_account, text: m.body, at: m.created_at, read: !!m.read_at, readAt: m.read_at ?? null,
  ...(m.media ? { media: { kind: m.media.kind, url: urls.get(m.media.path) ?? null, w: m.media.w, h: m.media.h, ms: m.media.ms, wave: m.media.wave } } : {}) });
async function links(db: any, list: any[]) {
  const paths = list.map((m) => m.media?.path).filter(Boolean), urls = new Map<string, string>();
  if (!paths.length) return urls;
  const { data } = await db.storage.from(BUCKET).createSignedUrls(paths, LINK_LIFE);
  for (const x of data ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl);
  return urls;
}
const bytesOf = (v: unknown): Uint8Array | null => {
  if (typeof v !== "string" || v.length < 200 || v.length > 4_200_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) return null;
  try { return Uint8Array.from(atob(v), (c) => c.charCodeAt(0)); } catch { return null; }
};
const whole = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
/* A photo (JPEG) or a voice message (MP4 or WAV) the app made: told by its first bytes, never by its name. */
export function mediaOf(b: any): { bytes: Uint8Array; type: string; ext: string; media: Record<string, unknown> } | null {
  if (b?.photo !== undefined) {
    const x = bytesOf(b.photo);
    if (!x || x[0] !== 0xff || x[1] !== 0xd8 || x[2] !== 0xff || !whole(b.w, 1, 4000) || !whole(b.h, 1, 4000)) return null;
    return { bytes: x, type: "image/jpeg", ext: "jpg", media: { kind: "photo", w: b.w, h: b.h } };
  }
  const x = bytesOf(b?.voice);
  if (!x || !whole(b.ms, 300, 185_000) || !Array.isArray(b.wave) || b.wave.length > 48 || !b.wave.every((n: unknown) => whole(n, 0, 100))) return null;
  const tag = (at: number) => String.fromCharCode(...x.slice(at, at + 4));
  const mp4 = tag(4) === "ftyp", wav = tag(0) === "RIFF" && tag(8) === "WAVE";
  if (!mp4 && !wav) return null;
  return { bytes: x, type: mp4 ? "audio/mp4" : "audio/wav", ext: mp4 ? "m4a" : "wav", media: { kind: "voice", ms: b.ms, wave: b.wave } };
}

type Ctx = { q?: URLSearchParams; db: any; json: (v: unknown, s?: number) => Response; fail: (code: string, s?: number) => Response; account: string; limit: (keys: string[], max: number[]) => Promise<Response | null> };

export async function messagesRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, account } = c;
  // Unread counts per sender, for the badges on Team and the account button.
  if (M === "GET" && path === "messages") {
    const { data, error } = await db.from("app_messages").select("from_account").eq("to_account", account).is("read_at", null).limit(500);
    if (error) return fail("load_failed", 503);
    const unread: Record<string, number> = {};
    for (const m of data) unread[m.from_account] = (unread[m.from_account] ?? 0) + 1;
    return json({ unread });
  }
  const one = /^messages\/(rozha|yunis|ahmad)(\/read)?$/.exec(path);
  if (!one) return null;
  const other = one[1];
  if (other === account) return fail("invalid_input");
  if (M === "GET" && !one[2]) {
    // The newest 200, or the 200 before an earlier one ("Show earlier messages"), so nothing is ever out of reach.
    const before = c.q?.get("before") ?? "";
    let query = db.from("app_messages").select("*")
      .or(`and(from_account.eq.${account},to_account.eq.${other}),and(from_account.eq.${other},to_account.eq.${account})`);
    if (before) {
      if (!Number.isFinite(Date.parse(before))) return fail("invalid_input");
      query = query.lt("created_at", new Date(before).toISOString());
    }
    const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
    if (error) return fail("load_failed", 503);
    const urls = await links(db, data);
    return json({ messages: data.reverse().map((m: any) => row(m, urls)), more: data.length === 200 });
  }
  if (M === "PUT" && one[2]) {
    const { error } = await db.from("app_messages").update({ read_at: new Date().toISOString() })
      .eq("to_account", account).eq("from_account", other).is("read_at", null);
    if (error) return fail("save_failed", 503);
    return json({ ok: true });
  }
  if (M === "POST" && !one[2]) {
    const limited = await c.limit([`account:${account}:messages`], [30]); if (limited) return limited;
    const hasMedia = b?.photo !== undefined || b?.voice !== undefined, sent = hasMedia ? mediaOf(b) : null;
    if (hasMedia && !sent) return fail("invalid_media");
    const text = clean(b?.text);
    if ((!text && !sent) || [...text].length > 1000) return fail("invalid_input");
    let media: Record<string, unknown> | null = null;
    if (sent) {
      const path = `${[account, other].sort().join("-")}/${crypto.randomUUID()}.${sent.ext}`;
      const { error } = await db.storage.from(BUCKET).upload(path, sent.bytes, { contentType: sent.type, upsert: false, cacheControl: CACHE });
      if (error) return fail("upload_failed", 503);
      media = { ...sent.media, path };
    }
    const { data, error } = await db.from("app_messages").insert({ from_account: account, to_account: other, body: text, ...(media ? { media } : {}) }).select("*").single();
    if (error) {
      if (media) await db.storage.from(BUCKET).remove([media.path]);   // never sent, so nobody's message is lost
      return fail("save_failed", 503);
    }
    const short = text.length > 120 ? text.slice(0, 117) + "..." : text;
    const preview = short ? { en: short, ku: short, ar: short } : media?.kind === "photo"
      ? { en: "Sent a photo", ku: "وێنەیەکی نارد", ar: "أرسل صورة" } : { en: "Sent a voice message", ku: "نامەیەکی دەنگی نارد", ar: "أرسل رسالة صوتية" };
    await pushToPeople([other], { title: { en: NAME[account], ku: NAME[account], ar: NAME[account] },
      body: preview, view: "messages", tag: `ricotta-dm-${account}` });
    return json({ message: row(data, await links(db, [data])) });
  }
  return null;
}
export const MESSAGE_PEOPLE = PEOPLE;

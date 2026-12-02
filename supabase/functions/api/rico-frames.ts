// Watching Rico from any device. Rico lives on Rozh's Mac: on that Mac the live window reads his screen
// straight from him (helper/watch.mjs, 127.0.0.1). On her PC or phone it can't, so Rico sends his screen
// through here instead, only while someone is watching:
//   app    POST rico/watch/remote {since}   "I am watching": the newest picture if newer than since
//   helper POST helper/watch/wait {wait}    waits (up to 25 s) until someone is watching
//   helper POST helper/watch/frame {image, pointer}   one picture; answers whether to keep sending
// One row (app_rico_frames) holds the newest picture; it is cleared when nobody has watched for a few
// seconds. Only Rozh can watch; Rico never sends a sign-in or password screen (captureWatchFrame).
import { helperRow, helperView, poll, waitFor } from "./receipts.ts";

type Ctx = { db: any; json: (v: unknown, s?: number) => Response; fail: (code: string, s?: number) => Response };
const WATCHING_MS = 5_000;          // a viewer counts as watching for 5 s after its last ask
const now = () => new Date().toISOString();
const watching = (row: any) => !!row?.wanted_at && Date.now() - Date.parse(row.wanted_at) < WATCHING_MS;
const frames = (db: any) => db.from("app_rico_frames");

export async function remoteWatch(ctx: Ctx, b: any) {
  const { db, json } = ctx;
  const [{ data: row }, h] = await Promise.all([
    frames(db).update({ wanted_at: now() }).eq("id", true).select("seq,image,pointer,at").maybeSingle(),
    helperRow(db),
  ]);
  const v = helperView(h);
  const since = Number(b?.since);
  const fresh = !!row?.image && !!row.at && Date.now() - Date.parse(row.at) < 4_000 && (!Number.isFinite(since) || Number(row.seq) > since);
  return json({ online: v.online && v.signedIn, seq: Number(row?.seq) || 0, ...(fresh ? { image: row.image, pointer: row.pointer || "" } : { fresh: false }) });
}

export async function frameHelperRoute(ctx: Ctx, M: string, path: string, b: any) {
  const { db, json, fail } = ctx;
  if (M !== "POST") return null;
  if (path === "helper/watch/wait") {
    const wanted = await poll(waitFor(b?.wait), async () => {
      const { data } = await frames(db).select("wanted_at").eq("id", true).maybeSingle();
      return watching(data) ? true : null;
    });
    if (!wanted) await frames(db).update({ image: null, pointer: null }).eq("id", true).not("image", "is", null).then(() => {}, () => {});
    return json({ wanted: !!wanted });
  }
  if (path === "helper/watch/frame") {
    const { data: row } = await frames(db).select("seq,wanted_at").eq("id", true).maybeSingle();
    if (!watching(row)) {
      await frames(db).update({ image: null, pointer: null }).eq("id", true);
      return json({ wanted: false });
    }
    const image = typeof b?.image === "string" ? b.image : "";
    if (!image) return json({ wanted: true });
    // A JPEG (starts FF D8), at most about 450 KB.
    if (image.length > 600_000 || !image.startsWith("/9j/")) return fail("invalid_photo");
    const pointer = typeof b.pointer === "string" && /^[0-9.]{1,12},[0-9.]{1,12}(,[a-z]{1,10})?$/.test(b.pointer) ? b.pointer : "";
    await frames(db).update({ seq: (Number(row?.seq) || 0) + 1, image, pointer, at: now() }).eq("id", true);
    return json({ wanted: true });
  }
  return null;
}

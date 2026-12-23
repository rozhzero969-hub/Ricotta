/* Waste and Staff meals (Rozh, 2026-12-23): what was thrown away and what the staff ate, recorded one item at
   a time from a phone or the computer. Items, units and storages are written exactly as Ricotta Restaurant
   writes them, so the records can be entered there too once that is built (rr_state stays "waiting" until
   then). Photos are kept only here. Nothing on this page changes stock.
     GET    kitchen-log?at=   the last 14 days, and the item list when the app's copy is older
     POST   kitchen-log       {id, kind, item, qty, unit, zone, reason, photo}; the same id is saved once
     DELETE kitchen-log/<id>  one's own record of today; Rozh any record not yet entered */
import "../_shared/transfers.js";
import "../_shared/recipe-cost.js";
import { catalogOf, BUCKET } from "./receipts.ts";
import { erbilDay } from "./transfers.ts";
import { bookInvoices } from "./recipes.ts";
import { withOldPrices } from "./rr-old-prices.ts";
import { jpegOf, link, put } from "./receipt-papers.ts";
const T = (globalThis as any).RicottaTransfers;
const DAYS = 14;
const REASONS = ["bad", "expired", "burnt", "dropped", "returned", "other"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: string; rozha: boolean; q?: URLSearchParams };
const log = (db: any) => db.from("app_kitchen_log");
const t = (v: unknown, n: number) => typeof v === "string" ? v.trim().slice(0, n) : "";
/* The units an amount can be written in: as counted, the base unit, as bought. */
export const logUnits = (item: any) => T.unitOptions(item).filter((o: any) => !o.unclear);

export async function rowView(db: any, r: any) {
  return { id: r.id, kind: r.kind, by: r.account, at: r.at, day: r.day, item: r.item, qty: Number(r.qty), unit: r.unit, zone: r.zone,
    reason: r.reason ?? null, cost: r.cost == null ? null : Number(r.cost), photo: r.photo_path ? await link(db, r.photo_path) : null, state: r.rr_state };
}
/* What the item cost by its last price paid, in IQD; null when no price is known. */
async function costOf(db: any, item: any, base: number): Promise<number | null> {
  try {
    const C = (globalThis as any).RicottaRecipeCost, inv = await bookInvoices(db);
    if (inv.error) return null;
    const p = C.priceOf(item, C.lastPrices(await withOldPrices(db, inv.data), [item.name]).get(item.name));
    return p?.perBase > 0 ? Math.round(p.perBase * base) : null;
  } catch (e) { console.error("kitchen log price", e); return null; }
}

export async function kitchenLogRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, account, rozha } = ctx, today = erbilDay();
  if (M === "GET" && path === "kitchen-log") {
    const from = erbilDay(new Date(Date.now() - (DAYS - 1) * 86400_000));
    const [cat, rows] = await Promise.all([catalogOf(db) as any, log(db).select("*").gte("day", from).order("at", { ascending: false }).limit(600)]);
    if (rows.error) throw rows.error;
    const same = !!cat.at && ctx.q?.get("at") === cat.at;
    return json({ today, rows: await Promise.all((rows.data ?? []).map((r: any) => rowView(db, r))), at: cat.at ?? null,
      ...(same ? {} : { zones: T.zonesOf(cat), items: (cat.titems ?? []).map((i: any) => ({ name: i.name, base: i.base, count: i.count ?? null, buy: i.buy ?? null, zones: Object.entries(i.stock ?? {}).filter(([, q]) => Number(q) > 0).map(([z]) => z) })) }) });
  }
  if (M === "POST" && path === "kitchen-log") {
    const kind = b.kind === "waste" || b.kind === "meal" ? b.kind : null, id = t(b.id, 36);
    if (!kind || !UUID.test(id)) return fail("invalid_input");
    // The phone tries again when it lost the answer: the same record is never saved twice.
    const had = await log(db).select("*").eq("id", id).maybeSingle();
    if (had.error) return fail("load_failed", 503);
    if (had.data) return had.data.account === account ? json(await rowView(db, had.data)) : fail("invalid_input", 409);
    const cat = await catalogOf(db) as any, item = (cat.titems ?? []).find((i: any) => i.name === b.item);
    if (!item) return fail("unknown_item");
    const unit = logUnits(item).find((o: any) => o.name === b.unit), zone = t(b.zone, 80), qty = b.qty;
    if (!unit) return fail("unknown_unit");
    if (!T.zonesOf(cat).includes(zone)) return fail("unknown_zone");
    if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > 99999 || Number(qty.toFixed(3)) !== qty) return fail("invalid_quantity");
    const reason = kind === "waste" ? (REASONS.includes(b.reason) ? b.reason : null) : null;
    if (kind === "waste" && !reason) return fail("reason_needed");
    // Written with no connection earlier: it keeps its own time, never one in the future or older than 3 days.
    const said = Date.parse(b.at), at = Number.isFinite(said) && said <= Date.now() + 60_000 && said > Date.now() - 3 * 86400_000 ? new Date(said) : new Date();
    let photo: string | null = null;
    if (b.photo) {
      const bytes = jpegOf(b.photo);
      if (!bytes) return fail("invalid_photo");
      photo = `kitchen/${id}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      if (!await put(db, photo, bytes)) return fail("photo_failed", 503);
    }
    const base = Number((qty * unit.factor).toFixed(4));
    const { data, error } = await log(db).insert({ id, kind, account, at: at.toISOString(), day: erbilDay(at), item: item.name, qty, unit: unit.name, base_qty: base, zone, reason, cost: await costOf(db, item, base), photo_path: photo }).select("*").maybeSingle();
    if (error || !data) {
      if (photo) await db.storage.from(BUCKET).remove([photo]);
      const again = error?.code === "23505" ? await log(db).select("*").eq("id", id).eq("account", account).maybeSingle() : null;
      return again?.data ? json(await rowView(db, again.data)) : fail("save_failed", 503);
    }
    return json(await rowView(db, data));
  }
  const m = path.match(/^kitchen-log\/([0-9a-f-]{36})$/);
  if (m && M === "DELETE") {
    let q = log(db).delete().eq("id", m[1]).neq("rr_state", "sent");
    if (!rozha) q = q.eq("account", account).eq("day", today);
    const { data, error } = await q.select("id,photo_path");
    if (error) return fail("delete_failed", 503);
    if (!data?.length) return fail("not_found", 404);
    if (data[0].photo_path) await db.storage.from(BUCKET).remove([data[0].photo_path]);
    return json({ ok: true });
  }
  return null;
}

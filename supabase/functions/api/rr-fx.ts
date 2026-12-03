// The dollar rate: what Ricotta Restaurant shows in its top bar ($100 = …). Cloud Ricotta Assistant reads it every
// 5 minutes (GET /fx/usd-iqd, read-only); each change is kept, so the app can show which way it moved and
// by how much. Everyone signed in sees it.
const nowIso = () => new Date().toISOString();
const DAY = 86_400_000, KEEP_DAYS = 120;

export function cleanFx(j: any) {
  const n = Number(String(j?.rate_per_100 ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n >= 10_000_000) return null;
  return { rate_per_100: Math.round(n), mode: typeof j?.mode === "string" ? j.mode.slice(0, 20) : null, stale: !!j?.stale };
}

/* Saves one read: always the latest, and a history row only when the rate changed. */
export async function saveFx(db: any, j: any, at = nowIso()) {
  const v = cleanFx(j);
  if (!v) return { saved: false };
  const { data: cur } = await db.from("app_rr_fx").select("rate_per_100,changed_at").eq("id", true).maybeSingle();
  const changed = !cur || Number(cur.rate_per_100) !== v.rate_per_100;
  await db.from("app_rr_fx").upsert({ id: true, ...v, read_at: at, changed_at: changed ? at : cur.changed_at });
  if (changed) {
    await db.from("app_rr_fx_rates").insert({ at, rate_per_100: v.rate_per_100 });
    await db.from("app_rr_fx_rates").delete().lt("at", new Date(Date.parse(at) - KEEP_DAYS * DAY).toISOString());
  }
  return { saved: true, changed };
}

/* For the app: the rate now ($100 and $1), the change from the last different rate and from 24 hours ago,
   and the last 7 days (each change, for a small line). */
export async function fxView(db: any, now = Date.now()) {
  const since = new Date(now - 8 * DAY).toISOString();
  const [{ data: cur, error }, { data: hist }, { data: older }] = await Promise.all([
    db.from("app_rr_fx").select("*").eq("id", true).maybeSingle(),
    db.from("app_rr_fx_rates").select("at,rate_per_100").gte("at", since).order("at", { ascending: true }).limit(2000),
    // The change before those days: the rate in effect when they began (a rate that stayed the same all
    // week has no change in them at all).
    db.from("app_rr_fx_rates").select("at,rate_per_100").lt("at", since).order("at", { ascending: false }).limit(1),
  ]);
  if (error) throw new Error("fx_unavailable");
  if (!cur?.rate_per_100) return { rate: null };
  const toPoint = (h: any) => ({ at: h.at, rate: Number(h.rate_per_100) });
  const byTime = (a: any, b: any) => Date.parse(a.at) - Date.parse(b.at);
  const rate = Number(cur.rate_per_100), points = (hist ?? []).map(toPoint).sort(byTime);
  const base = (older ?? []).map(toPoint).sort(byTime).at(-1) ?? null;
  const all = base ? [base, ...points] : points;
  // The rate 24 hours ago: the last change before then (the first one we know of, if none is that old).
  // Without the change from before these 8 days, a rate that moved today after a calm week looked flat.
  const before = all.filter((p: any) => Date.parse(p.at) <= now - DAY).at(-1) ?? all[0] ?? null;
  // The rate a week ago, where the 7-day line starts.
  const start = all.filter((p: any) => Date.parse(p.at) <= now - 7 * DAY).at(-1)?.rate ?? null;
  const prevDiff = [...all].reverse().find((p: any) => p.rate !== rate) ?? null;
  return {
    rate, perDollar: rate / 100, mode: cur.mode ?? null, stale: !!cur.stale,
    readAt: cur.read_at, changedAt: cur.changed_at,
    day: before ? { from: before.rate, change: rate - before.rate } : null,
    last: prevDiff ? { from: prevDiff.rate, change: rate - prevDiff.rate, at: cur.changed_at } : null,
    week: points.filter((p: any) => Date.parse(p.at) >= now - 7 * DAY),
    start,
  };
}

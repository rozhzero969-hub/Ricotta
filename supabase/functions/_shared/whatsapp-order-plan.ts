// Offline planning for a server-owned supplier dispatch. No transport or database writes.
// The future API/cron adapters must load this data from authenticated, trusted records.
type Line = { itemId: string; quantity: number; unitId: string };
type Item = { id: string; supplierId: string; unitId: string; name: string; available: boolean };
type Route = { supplierId: string; recipient: string; consentForRecipient: string; optedOut: boolean; template: string; templateApproved: boolean };
type Manual = { kind: "manual"; account: string; orderId: string; displayedRevision: number; snapshotRevision: number; explicit: boolean; lines: readonly Line[] };
type Scheduled = { kind: "schedule"; account: string; scheduleId: string; enabled: boolean; supplierId: string; time: string; weekdays: readonly number[]; approvedAt: string; lines: readonly Line[] };
type Job = { supplierId: string; recipient: string; template: string; key: string; lines: { itemId: string; name: string; quantity: number; unitId: string }[] };
type Plan = { ok: true; preview: true; jobs: Job[] } | { ok: false; reason: string };
const MAX_LINES = 80;
const MAX_SUPPLIERS = 5;
const LATE_MINUTES = 5;
const validKey = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(v);
const deny = (reason: string): Plan => ({ ok: false, reason });

function erbilClock(nowMs: number) {
  // Asia/Baghdad also covers Erbil. Do not use the machine's local timezone.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: new Date(day + "T00:00:00Z").getUTCDay() };
}

export function planWhatsAppSupplierOrder(request: Manual | Scheduled, ctx: {
  ownerMaySend: boolean; items: ReadonlyMap<string, Item>; routes: ReadonlyMap<string, Route>; nowMs: number;
}): Plan {
  if (request.account !== "rozha" || ctx.ownerMaySend !== true) return deny("owner_required");
  if (request.kind !== "manual" && request.kind !== "schedule") return deny("unknown_trigger");
  let key: string;
  if (request.kind === "manual") {
    if (request.explicit !== true) return deny("explicit_order_command_required");
    if (!validKey(request.orderId) || !Number.isSafeInteger(request.snapshotRevision) || request.snapshotRevision < 0 ||
        request.displayedRevision !== request.snapshotRevision) return deny("order_changed");
    key = `order:${request.orderId}:${request.snapshotRevision}`;
  } else {
    if (request.enabled !== true) return deny("schedule_off");
    if (!validKey(request.scheduleId) || !validKey(request.supplierId) || !Number.isFinite(ctx.nowMs)) return deny("invalid_schedule");
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(request.time);
    const approval = Date.parse(request.approvedAt);
    if (!match || !Number.isFinite(approval) || !Array.isArray(request.weekdays) ||
        !request.weekdays.length || request.weekdays.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) return deny("invalid_schedule");
    const now = erbilClock(ctx.nowMs);
    const elapsed = now.minutes - Number(match[1]) * 60 - Number(match[2]);
    if (!request.weekdays.includes(now.weekday) || elapsed < 0 || elapsed >= LATE_MINUTES) return deny("not_due");
    // A newly enabled or changed plan must not send a missed occurrence retroactively.
    if (approval > Date.parse(`${now.day}T${request.time}:00+03:00`)) return deny("not_due");
    key = `schedule:${request.scheduleId}:${now.day}`;
  }
  if (!Array.isArray(request.lines) || !request.lines.length || request.lines.length > MAX_LINES) return deny("invalid_lines");
  const seen = new Set<string>();
  const jobs = new Map<string, Job>();
  for (const line of request.lines) {
    const quantity = line?.quantity;
    if (!line || !validKey(line.itemId) || seen.has(line.itemId) || typeof quantity !== "number" || !Number.isFinite(quantity) ||
        quantity <= 0 || quantity > 99999 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-6) return deny("invalid_line");
    seen.add(line.itemId);
    const item = ctx.items.get(line.itemId);
    if (!item || item.available !== true || !item.name.trim() || !validKey(item.supplierId) || !item.unitId ||
        line.unitId !== item.unitId) return deny("catalog_changed");
    if (request.kind === "schedule" && item.supplierId !== request.supplierId) return deny("supplier_changed");
    const route = ctx.routes.get(item.supplierId);
    if (!route || route.supplierId !== item.supplierId || route.optedOut !== false ||
        !/^\+[1-9][0-9]{7,14}$/.test(route.recipient) || route.consentForRecipient !== route.recipient) return deny("supplier_not_opted_in");
    if (route.templateApproved !== true || !/^[a-z][a-z0-9_]{0,127}$/.test(route.template)) return deny("template_not_approved");
    let job = jobs.get(item.supplierId);
    if (!job) {
      if (jobs.size >= MAX_SUPPLIERS) return deny("too_many_suppliers");
      job = { supplierId: item.supplierId, recipient: route.recipient, template: route.template, key: `rico:${key}:${item.supplierId}`, lines: [] };
      jobs.set(item.supplierId, job);
    }
    job.lines.push({ itemId: item.id, name: item.name, quantity, unitId: item.unitId });
  }
  return { ok: true, preview: true, jobs: [...jobs.values()] };
}

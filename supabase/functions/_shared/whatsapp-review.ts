// Ricotta Assistant sends forwardable order text to the ONE server-configured owner account.
// There is intentionally no recipient parameter and no fallback to a supplier.
const REASON = "WhatsApp owner review";
const GRAPH = "https://graph.facebook.com/v26.0";
const OWNER = "rozha";
const MAX_HOURLY = 12;
export type ReviewOrderLine = { itemId: string; name: string; unit: string; qty: number; note?: string };
type Language = "en" | "ku" | "ar";
export type ReviewDelivery = { supplier: string; status: "sent" | "failed" | "uncertain" | "duplicate"; error?: string; earlier?: string };
const MESSAGE: Record<Language, (name: string) => string> = {
  en: (name) => `Ricotta order for ${name}:`,
  ku: (name) => `داواکاریی ریکۆتا بۆ ${name}:`,
  ar: (name) => `طلب ريكوتا إلى ${name}:`,
};
function credentials() {
  if (Deno.env.get("WHATSAPP_OWNER_REVIEW_ENABLED") !== "true") return null;
  const token = Deno.env.get("WHATSAPP_TOKEN") ?? "";
  const phone = Deno.env.get("WHATSAPP_PHONE_ID") ?? "";
  const ownerRaw = Deno.env.get("WHATSAPP_TEST_TO") ?? "";
  if (!/^[+0-9(). -]+$/.test(ownerRaw)) return null;
  const owner = ownerRaw.replace(/\D/g, "");
  return token.length >= 20 && /^\d{5,30}$/.test(phone) && /^[1-9]\d{7,14}$/.test(owner) ? { token, phone, owner } : null;
}
export const whatsAppReviewReady = () => !!credentials();
const clean = (s: string) => String(s ?? "").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\s]+/gu, " ").trim();
const digest = async (key: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))), (b) => b.toString(16).padStart(2, "0")).join("");
const qtyIsValid = (q: number) =>
  typeof q === "number" && Number.isFinite(q) && q >= 0.001 && q <= 99999 && Math.abs(q * 1000 - Math.round(q * 1000)) < 0.00001;

export async function sendOrderReview({ db, supplierId, supplierName, lines, key, language }: {
  db: any; supplierId: string; supplierName: string; lines: ReviewOrderLine[]; key: string; language?: string;
}): Promise<ReviewDelivery> {
  const supplier = clean(supplierName);
  const fail = (error: string, status: "failed" | "uncertain" = "failed") => ({ supplier, status, error });
  const creds = credentials();
  if (!creds) return fail("review_not_enabled");
  if (!supplierId || !supplier || supplier.length > 160 || !/^(manual|schedule):[a-zA-Z0-9_.:@-]{1,300}$/.test(key) ||
      !Array.isArray(lines) || !lines.length || lines.length > 100) return fail("invalid_order");
  const seen = new Set<string>();
  const list = [];
  for (const line of lines) {
    if (!line?.itemId || seen.has(line.itemId) || !qtyIsValid(line.qty)) return fail("invalid_order");
    seen.add(line.itemId);
    const name = clean(line.name), unit = clean(line.unit);
    if (!name || !unit || name.length > 200 || unit.length > 100) return fail("invalid_order");
    const note = clean(line.note ?? "");
    if (note.length > 500) return fail("invalid_order");
    list.push({ item_id: line.itemId, name, unit, qty: line.qty, ...(note ? { note } : {}) });
  }
  const head = MESSAGE[language === "ar" || language === "ku" ? language : "en"](supplier);
  const body = [head, ...list.map((line) => `• ${line.name}: ${line.qty} ${line.unit}${line.note ? " (" + line.note + ")" : ""}`)].join("\n");
  if (body.length > 4096) return fail("too_long");

  const idem = await digest(`whatsapp-owner-review|${key}|${supplierId}`);
  // Check beyond the legacy reserve RPC's 15-minute test window; a partial
  // unique index on the review ledger also enforces this across concurrent calls.
  const previous = async () => await db.from("app_rico_orders").select("status").eq("idem_key", idem)
    .eq("reason", REASON).neq("status", "failed").limit(1).maybeSingle();
  let slotId: number | string;
  try {
    const prior = await previous();
    if (prior.error) return fail("not_recorded");
    if (prior.data) return { supplier, status: "duplicate", earlier: String(prior.data.status) };
    const { data: slot, error } = await db.rpc("app_internal_rico_send_reserve", {
      p_account: OWNER, p_key: idem, p_supplier_id: supplierId, p_supplier_name: supplier,
      p_lines: list, p_reason: REASON, p_content: body, p_parts: 1, p_limit: MAX_HOURLY,
    });
    if (error || !slot) {
      const race = await previous();
      return !race.error && race.data ? { supplier, status: "duplicate", earlier: String(race.data.status) } : fail("not_recorded");
    }
    if (slot.duplicate) return { supplier, status: "duplicate", earlier: String(slot.status) };
    if (slot.limited) return fail("limit");
    if (typeof slot.id !== "number" && typeof slot.id !== "string") return fail("not_recorded");
    slotId = slot.id;
  } catch { return fail("not_recorded"); }

  let status: "sent" | "failed" | "uncertain" = "uncertain", error: string | null = "provider_uncertain";
  let id: string | null = null;
  try {
    const response = await fetch(`${GRAPH}/${creds.phone}/messages`, {
      method: "POST", signal: AbortSignal.timeout(10_000), redirect: "error",
      headers: { authorization: `Bearer ${creds.token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: creds.owner, type: "text", text: { body } }),
    });
    const reply = await response.json().catch(() => null);
    if (response.ok && typeof reply?.messages?.[0]?.id === "string" && reply.messages[0].id.length > 0) {
      id = reply.messages[0].id;
      status = "sent"; // accepted by WhatsApp; this isn't a delivered receipt
      error = null;
    } else if (response.status >= 400 && response.status < 500 && Number.isFinite(reply?.error?.code)) {
      status = "failed";
      error = reply.error.code === 131047 ? "window_closed" : reply.error.code === 190 ? "token_rejected"
        : reply.error.code === 131030 ? "owner_not_allowlisted" : "provider_rejected";
    }
  } catch { /* Network failures can be ambiguous. Do not resend. */ }
  try {
    const saved = await db.from("app_rico_orders").update({ status, error, sent_parts: id ? 1 : 0, message_ids: id ? [id] : [] }).eq("id", slotId);
    if (saved.error) return fail("status_not_recorded", "uncertain");
  } catch { return fail("status_not_recorded", "uncertain"); }
  return { supplier, status, ...(error ? { error } : {}) };
}

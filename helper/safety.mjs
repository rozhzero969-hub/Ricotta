// Rico's own checks before and after he presses anything in Ricotta Restaurant. Plain functions (no
// browser, no network), so they are tested on their own (scripts/rico-watch-smoke.mjs).
export const PEOPLE = ["rozha", "yunis"];
const flat = (x) => String(x ?? "").replace(/[‎‏⁦-⁩]/g, "").replace(/\s+/g, " ").trim();
const digitsOnly = (x) => String(x ?? "").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0).replace(/\D/g, "").replace(/^0+(?=\d)/, "");

/* Approved by a person, for this send (not an approval left over from an earlier one). */
export function approvedByPerson(x) {
  if (!x || !PEOPLE.includes(x.approvedBy) || !x.approvedAt) return false;
  return !x.sentAt || Date.parse(x.approvedAt) >= Date.parse(x.sentAt);
}

/* What a receipt says: everything that is typed into Ricotta Restaurant. */
const receiptSig = (r) => JSON.stringify([flat(r.supplier), String(r.invoice ?? ""), flat(r.zone), r.currency, r.currency === "USD" ? Number(r.rate) : null,
  r.currency === "USD" ? null : Number(r.delivery) || 0, (r.lines ?? []).map((l) => [flat(l.item), flat(l.unit), Number(l.qty), Number(l.cost)]),
  r.paper ? String(r.paperAt ?? "") : null]);
const transferSig = (t) => JSON.stringify([flat(t.from), flat(t.to), !!t.yesterday, t.forDay ?? null,
  (t.lines ?? []).map((l) => [flat(l.item), flat(l.unit), Number(l.qty)])]);
/* The approved one is exactly the one Rico filled in and photographed. */
export const sameReceipt = (a, b) => receiptSig(a) === receiptSig(b);
export const sameTransfer = (a, b) => transferSig(a) === transferSig(b);

/* A receipt in Ricotta Restaurant's invoice list with the same supplier and invoice number. */
export function invoiceInList(rows, r) {
  const want = digitsOnly(r.invoice), who = flat(r.supplier);
  if (!want) return null;
  return (rows ?? []).find((x) => digitsOnly(x?.invoice_number) === want && flat(x?.supplier_name) === who) ?? null;
}

/* A transfer already in Ricotta Restaurant's stock record since `sinceMs`: the same From and To and
   every item of it moved (in base units, all its lines together). Used before moving again. */
export function moveInRecord(rows, t, needBase, sinceMs) {
  const since = new Date(sinceMs).toISOString();
  const mine = (rows ?? []).filter((m) => m.at >= since && flat(m.zone) === flat(t.from) && flat(m.other) === flat(t.to));
  if (!mine.length || !needBase.size) return false;
  const got = new Map();
  for (const m of mine) got.set(m.item, (got.get(m.item) ?? 0) + m.qty);
  return [...needBase].every(([item, q]) => (got.get(item) ?? 0) + 1e-9 >= q);
}

/* A Telegram screenshot or the Watch Rico view never shows a sign-in page. */
export const safeToShow = ({ origin, expected, path, hasPassword }) =>
  origin === expected && /^\/inventory(?:\/|$)/.test(path) && !hasPassword;

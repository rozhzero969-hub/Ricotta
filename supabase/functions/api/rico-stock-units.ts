// Weight conversion audit for the exact configured Buying/Counting formats used by Stock.
// A factor is the count of the item's Usage units in ONE of the named format units.
type Format = { name?: unknown; factor?: unknown };
type StockItem = { name?: unknown; base?: unknown; buy?: Format | null; count?: Format | null };
const clean = (v: unknown) => typeof v === "string" ? v.trim() : "";
const unitKey = (v: unknown) => clean(v).normalize("NFKC").toLowerCase()
  .replace(/[\p{Mark}\u0640\u200c-\u200f\u2066-\u2069]/gu, "")
  .replace(/ك/g, "ک").replace(/[يى]/g, "ی").replace(/[\s.]+/g, "");
const kilos = new Set(["kg","kgs","kilo","kilos","kilogram","kilograms","کیلۆ","کیلو","کیلۆگرام","کیلوگرام","كغم","كجم","كلغ","كيلو غرام","كيلو جرام"].map(unitKey));
const grams = new Set(["g","gr","gram","grams","گرام","گرم","جرام","غرام","غم","جم"].map(unitKey));
const milligrams = new Set(["mg","milligram","milligrams","میلیگرام","میلیگرم","مليغرام","مليجرام","ملغم","ملغ","ملجم"].map(unitKey));
function gramsPerUsageUnit(unit: string): number | null {
  const key = unitKey(unit);
  return kilos.has(key) ? 1000 : grams.has(key) ? 1 : milligrams.has(key) ? 0.001 : null;
}
type Finding = {
  item: string; format: "buying" | "counting"; unit_label: string; usage_unit: string | null;
  configured_usage_units_per_kg: number | null; expected_usage_units_per_kg: number | null;
  configured_grams_per_kg: number | null;
  reason: "wrong_conversion" | "unknown_usage_unit" | "invalid_factor" | "missing_item_name";
};
export function auditKiloConversions(items: StockItem[]) {
  const mismatches: Finding[] = [], unknown: Finding[] = [];
  let kiloEntries = 0, nonKiloEntries = 0, passed = 0;
  for (const item of items) {
    const itemName = clean(item?.name), base = clean(item?.base), baseMass = gramsPerUsageUnit(base);
    for (const [format, unit] of [["buying", item?.buy], ["counting", item?.count]] as const) {
      const label = clean(unit?.name);
      if (!label) continue;  // An unset format is not a labeled kilogram.
      if (!kilos.has(unitKey(label))) { nonKiloEntries++; continue; }
      kiloEntries++;
      const rawFactor = unit?.factor;
      const n = typeof rawFactor === "number" || (typeof rawFactor === "string" && rawFactor.trim()) ? Number(rawFactor) : NaN;
      const factor = Number.isFinite(n) && n > 0 ? n : null;
      const expected = baseMass === null ? null : 1000 / baseMass;
      const actual = factor === null || baseMass === null ? null : factor * baseMass;
      const row = { item: itemName || "(unknown item)", format, unit_label: label, usage_unit: base || null,
        configured_usage_units_per_kg: factor, expected_usage_units_per_kg: expected,
        configured_grams_per_kg: actual !== null && Number.isFinite(actual) ? actual : null };
      if (!itemName || baseMass === null || factor === null) {
        unknown.push({ ...row, reason: !itemName ? "missing_item_name" : baseMass === null ? "unknown_usage_unit" : "invalid_factor" });
      } else if (factor !== expected) {
        mismatches.push({ ...row, reason: "wrong_conversion" });
      } else passed++;
    }
  }
  // Predictable pages, even if the site's ordering changes.
  const sort = (a: Finding, b: Finding) => a.item.localeCompare(b.item, "en") || a.format.localeCompare(b.format, "en");
  return { items_scanned: items.length, kilo_entries: kiloEntries, passed, non_kilo_entries_skipped: nonKiloEntries,
    mismatches: mismatches.sort(sort), unknown: unknown.sort(sort) };
}

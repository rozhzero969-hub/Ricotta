// One shared source for the Stock tab and Ricotta Assistant; no database writes or provider calls.
import { stockView } from "./transfers.ts";

type Emit = (event: Record<string, unknown>) => void;
type Access = { account?: string; can?: { receipts?: boolean; transfers?: boolean } };
type Missing = { item: string; empty: boolean; reason: "unit" | "missing" };
const CARD_LIMIT = 500;

export function asksStockWithoutPrice(input: string): boolean {
  const q = input.toLowerCase().trim().replace(/[?؟.!]+$/u, "").trim().replace(/\s+/gu, " ");
  return /^(?:which|what) (?:stock )?items (?:have (?:no|missing) (?:usable )?(?:last (?:purchase )?)?prices?(?: yet)?|(?:do not|don't) have (?:a )?(?:last (?:purchase )?)?price(?: yet)?|are missing (?:a |their )?(?:last (?:purchase )?)?prices?)$/u.test(q) ||
    /^(?:show|list)(?: me)? (?:the )?(?:stock )?items (?:without (?:a )?(?:last (?:purchase )?)?prices?|with no (?:last (?:purchase )?)?prices?)(?: yet)?$/u.test(q) ||
    /^(?:ما هي |ما |أي )?(?:المواد|الأصناف) (?:التي )?(?:ليس لها سعر|لا سعر لها|ليس لها سعر شراء)(?: بعد)?$/u.test(q) ||
    /^(?:کام |چ |چە )کاڵا(?:یەک|کان|یان)? (?:هێشتا )?نرخیان نییە$/u.test(q);
}

export const STOCK_WITHOUT_PRICE_TOOL = {
  name: "stock_without_price",
  description: "List stock items with no usable last purchase price in the Stock tab. Use for 'which items have no price yet', not low/empty stock, supplier selling prices, or changes over time. Optionally limit to items with some stock in Main Storage.",
  input_schema: { type: "object", properties: { in_stock_only: { type: "boolean", description: "True only if the user explicitly wants items currently in Main Storage." } } },
};

export async function stockWithoutPrice(db: any, access: Access, args: { in_stock_only?: boolean } | null, emit: Emit) {
  if (access.account !== "rozha" && !access.can?.receipts && !access.can?.transfers) {
    return { error: "no_access", note: "This person can't open Stock. Say so briefly." };
  }
  const inStockOnly = args?.in_stock_only === true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), 8_000); });
    const stock = await Promise.race([stockView(db, { strictPrices: true }), timeout]);
    if (!stock.at || !stock.items.length) return { error: "no_stock", note: "There isn't a Stock snapshot yet. Say so briefly." };
    const missing: Missing[] = stock.items
      .filter((i: any) => (!inStockOnly || i.main > 0) && !(Number.isFinite(i.price?.perBase) && i.price.perBase > 0))
      .map((i: any): Missing => ({ item: i.name, empty: !(i.main > 0), reason: i.price?.error === "unit" ? "unit" : "missing" }))
      .sort((a: Missing, b: Missing) => Number(a.empty) - Number(b.empty) || a.item.localeCompare(b.item));
    if (missing.length) emit({ type: "proposal", proposal: {
      id: "missing-prices-" + crypto.randomUUID(), kind: "stock_list", mode: "missing_price", at: stock.at,
      storage: stock.zone, rows: missing.slice(0, CARD_LIMIT), more: Math.max(0, missing.length - CARD_LIMIT),
    } });
    return {
      found: missing.length, with_stock_in_main: missing.filter((i) => !i.empty).length, in_stock_only: inStockOnly,
      stock_read_at: stock.at, note: "Use the Stock snapshot only, not a claim that an item has never been bought. If there are results, they are already shown in a card; give the count and don't repeat the list.",
    };
  } catch {
    return { error: "stock_unavailable", note: "Stock or purchase prices couldn't load. Don't say they're all missing; suggest trying again." };
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

export async function stockWithoutPriceReply(db: any, access: Access, lang: unknown, emit: Emit) {
  const L = (en: string, ku: string, ar: string) => lang === "ku" ? ku : lang === "ar" ? ar : en;
  const result = await stockWithoutPrice(db, access, null, emit);
  const answer = result.error === "no_access" ? L(
    "Stock isn't available on your account.", "کۆگا بۆ هەژمارەکەت بەردەست نییە.", "المخزون غير متاح لحسابك.",
  ) : result.error === "no_stock" ? L(
    "Ricotta Assistant hasn't read Stock yet. Check Stock again after it refreshes.", "یاریدەدەری ریکۆتا هێشتا کۆگای نەخوێندووەتەوە. دوای نوێبوونەوە دووبارە کۆگا بپشکنە.", "لم يقرأ مساعد ريكوتا المخزون بعد. تحقّق من المخزون بعد تحديثه.",
  ) : result.error ? L(
    "I couldn't load stock or purchase prices just now. Try again shortly.", "ئێستا نەمتوانی کۆگا یان نرخی کڕین بخوێنمەوە. کەمێکی تر هەوڵ بدەرەوە.", "تعذّر تحميل المخزون أو أسعار الشراء الآن. حاول مجددًا بعد قليل.",
  ) : !result.found ? L(
    "Every item in the latest Stock list has a usable last purchase price.", "هەموو کاڵاکانی دوا لیستی کۆگا نرخی کڕینی بەکارهێنراویان هەیە.", "لكل صنف في أحدث قائمة للمخزون سعر شراء أخير قابل للاستخدام.",
  ) : L(
    `Stock shows ${result.found} ${result.found === 1 ? "item" : "items"} without a usable last purchase price. ${result.with_stock_in_main} currently have stock in Main Storage.`,
    `کۆگا ${result.found} کاڵا پیشان دەدات کە نرخی کڕینی بەکارهێنراویان نییە. ${result.with_stock_in_main} لە کۆگای سەرەکیدا ماون.`,
    `يعرض المخزون ${result.found} صنفًا بلا سعر شراء أخير قابل للاستخدام. يتوفر ${result.with_stock_in_main} منها في المخزن الرئيسي.`,
  );
  emit({ type: "text", text: answer });
}

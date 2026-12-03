// Calendar windows for Ricotta Restaurant invoice research. All dates are Erbil wall dates.
export const isResearchDay = (v: unknown): v is string => typeof v === "string" &&
  /^(?:19|20|21)\d{2}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v + "T12:00:00Z")) &&
  new Date(v + "T12:00:00Z").toISOString().slice(0, 10) === v;
const isMonth = (m: string) => /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(m);
const monthOf = (d: string) => d.slice(0, 7);
const daysBefore = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") - n * 86400_000).toISOString().slice(0, 10);
const endOf = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return month + "-" + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0");
};
const fields = ["day", "month", "year", "date_from", "date_to", "period"] as const;
type DateFields = Partial<Record<typeof fields[number], string>>;
const part = (a: any, k: string) => String(a?.[k] ?? "").trim();

export function researchRange(a: any, today: string) {
  let from = part(a, "date_from"), to = part(a, "date_to");
  const day = part(a, "day"), month = part(a, "month"), year = part(a, "year");
  const period = part(a, "period");
  if (day) {
    if (!isResearchDay(day)) throw new RangeError("invalid_date");
    from = to = day;
  } else if (from || to) {
    if ((from && !isResearchDay(from)) || (to && !isResearchDay(to))) throw new RangeError("invalid_date");
    from ||= to; to ||= from;
  } else if (month) {
    if (!isMonth(month)) throw new RangeError("invalid_date");
    from = month + "-01"; to = endOf(month);
  } else if (year || period === "this_year" || period === "last_year") {
    const y = year || String(Number(today.slice(0, 4)) - (period === "last_year" ? 1 : 0));
    if (!/^(?:19|20|21)\d{2}$/.test(y)) throw new RangeError("invalid_date");
    from = y + "-01-01"; to = y + "-12-31";
  } else if (period === "today" || period === "yesterday") {
    from = to = period === "today" ? today : daysBefore(today, 1);
  } else if (period === "last_month") {
    to = daysBefore(monthOf(today) + "-01", 1); from = monthOf(to) + "-01";
  } else {
    if (period && period !== "this_month") throw new RangeError("invalid_date");
    from = monthOf(today) + "-01"; to = today;
  }
  if (to < from) throw new RangeError("invalid_date");
  if (from > today) throw new RangeError("future_period");
  if (to > today) to = today;
  const [fy, fm] = from.split("-").map(Number), [ty, tm] = to.split("-").map(Number);
  const count = (ty - fy) * 12 + tm - fm + 1;
  if (count > 12) throw new RangeError("range_too_wide");
  const months = Array.from({ length: count }, (_, i) => new Date(Date.UTC(fy, fm + i - 1, 1)).toISOString().slice(0, 7));
  return { from, to, months };
}

// Confident dates in the latest person-written turn take precedence over a model accidentally
// defaulting to the current month. Unknown/compound formats are left for the normal tool arguments.
const aliases = [
  ["january", "jan", "كانون الثاني", "يناير", "کانوونی دووەم"],
  ["february", "feb", "شباط", "فبراير", "شوبات"],
  ["march", "mar", "آذار", "اذار", "مارس", "ئازار"],
  ["april", "apr", "نيسان", "أبريل", "ابريل", "نیسان"],
  ["may", "أيار", "ايار", "مايو", "ئایار"],
  ["june", "jun", "حزيران", "يونيو", "حوزەیران"],
  ["july", "jul", "تموز", "يوليو", "تەمووز"],
  ["august", "aug", "آب", "اغسطس", "أغسطس", "ئاب"],
  ["september", "sept", "sep", "أيلول", "ايلول", "سبتمبر", "ئەیلوول"],
  ["october", "oct", "تشرين الأول", "تشرين الاول", "أكتوبر", "اكتوبر", "تشرینی یەکەم"],
  ["november", "nov", "تشرين الثاني", "نوفمبر", "تشرینی دووەم"],
  ["december", "dec", "كانون الأول", "كانون الاول", "ديسمبر", "کانوونی یەکەم"],
];
const monthNames = new Map(aliases.flatMap((names, i) => names.map(n => [n, String(i + 1).padStart(2, "0")] as const)));
const named = "(" + [...monthNames.keys()].sort((a, b) => b.length - a.length).join("|") + ")";
const numberYear = "((?:19|20|21)\\d{2})";
const datePart = "(\\d{1,2})(?:st|nd|rd|th)?";
const boundary = "(?<![\\p{L}\\p{N}])";
const endBoundary = "(?![\\p{L}\\p{N}])";
const escaped = (s: string) => s.replace(/[٠-٩۰-۹]/g, ch => String(ch.charCodeAt(0) - (ch >= "۰" ? 0x6f0 : 0x660)))
  .normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

export function explicitResearchDates(input: unknown, a: any, today: string): DateFields | undefined {
  // Voice/typed follow-ups often omit the apostrophe ("check novembers"). Only
  // normalize possessives of known English month names, never arbitrary words.
  const s = escaped(String(input ?? "")).slice(0, 4000).replace(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)['’]?s\b/g, "$1");
  if (!s || /\b(?:except|exclude|instead of|not from|versus|vs)\b/.test(s)) return;
  const p = (n: string) => n.padStart(2, "0");
  type Hit = { start: number; end: number; value: string; key: "day" | "month" };
  const hits: Hit[] = [];
  const add = (pattern: string, key: Hit["key"], build: (m: RegExpMatchArray) => string) => {
    for (const m of s.matchAll(new RegExp(boundary + pattern + endBoundary, "gu"))) {
      const start = m.index ?? 0, end = start + m[0].length;
      if (hits.some(h => start < h.end && end > h.start)) continue;
      hits.push({ start, end, value: build(m), key });
    }
  };
  add(numberYear + "-(\\d{1,2})-(\\d{1,2})", "day", m => m[1] + "-" + p(m[2]) + "-" + p(m[3]));
  // Iraqi numeric dates use day/month/year; ISO is matched first.
  add("(\\d{1,2})[/.](\\d{1,2})[/.]" + numberYear, "day", m => m[3] + "-" + p(m[2]) + "-" + p(m[1]));
  add(datePart + "(?: (?:of|من))? " + named + ",? " + numberYear, "day", m => m[3] + "-" + monthNames.get(m[2]) + "-" + p(m[1]));
  add(named + " " + datePart + ",? " + numberYear, "day", m => m[3] + "-" + monthNames.get(m[1]) + "-" + p(m[2]));
  add(numberYear + "-(\\d{2})(?!-\\d)", "month", m => m[1] + "-" + m[2]);
  add(named + ",? " + numberYear, "month", m => m[2] + "-" + monthNames.get(m[1]));
  const noYearDay = (month: string, day: string) => {
    const suffix = "-" + month + "-" + p(day);
    const supplied = part(a, "day");
    if (isResearchDay(supplied) && supplied.endsWith(suffix)) return supplied;
    const y = Number(today.slice(0, 4));
    return (String(y) + suffix > today ? y - 1 : y) + suffix;
  };
  add(datePart + "(?: (?:of|من))? " + named, "day", m => noYearDay(monthNames.get(m[2])!, m[1]));
  add(named + " " + datePart, "day", m => noYearDay(monthNames.get(m[1])!, m[2]));
  hits.sort((a, b) => a.start - b.start);
  if (hits.length === 1) return { [hits[0].key]: hits[0].value };
  if (hits.length === 2) {
    const [from, to] = hits;
    const gap = s.slice(from.end, to.start);
    if (/^\s*(?:to|through|throughout|until|حتى|إلى|الى|تا|هەتا|[–—]|\.\.)\s*$/u.test(gap) ||
        (/\bbetween\s*$/u.test(s.slice(0, from.start)) && /^\s+and\s+$/u.test(gap))) {
      if (to.key === "month" && !isMonth(to.value)) return { month: to.value };
      return { date_from: from.key === "month" ? from.value + "-01" : from.value, date_to: to.key === "month" ? endOf(to.value) : to.value };
    }
    return;
  }
  if (hits.length) return;
  const year = s.match(/(?:\b(?:in|for|from|during|year)\s+|(?:سنة|عام|ساڵی)\s+)((?:19|20|21)\d{2})(?![-/.\d])/u)?.[1] ??
    s.match(/\b((?:19|20|21)\d{2})\s+(?:invoices|receipts)\b/u)?.[1];
  if (year) return { year };
  const relative: Array<[RegExp, string]> = [
    [/\b(?:last|previous) month\b|الشهر الماضي|مانگی ڕابردوو/u, "last_month"],
    [/\bthis month\b|هذا الشهر|ئەم مانگە/u, "this_month"],
    [/\blast year\b|السنة الماضية|ساڵی ڕابردوو/u, "last_year"],
    [/\bthis year\b|هذه السنة|ئەمساڵ/u, "this_year"],
    [/\byesterday\b|(?<!\p{L})(?:أمس|امس|دوێنێ)(?!\p{L})/u, "yesterday"],
    [/\btoday\b|(?<!\p{L})(?:اليوم|ئەمڕۆ)(?!\p{L})/u, "today"],
  ];
  const dates = relative.filter(([re]) => re.test(s));
  if (dates.length === 1) return { period: dates[0][1] };
  if (dates.length > 1) return;
  const anyDate = fields.some(k => part(a, k));
  // An omitted year on a bare named month: use a matching model/context year when present.
  const bare = [...s.matchAll(new RegExp(boundary + named + endBoundary, "gu"))]
    .filter(m => m[1] !== "may" || /\b(?:in|for|of|from|during)\s+$/.test(s.slice(0, m.index)));
  if (bare.length === 1) {
    const m = monthNames.get(bare[0][1])!;
    if (anyDate && (part(a, "month").endsWith("-" + m) || part(a, "day").slice(5, 7) === m ||
        part(a, "date_from").slice(5, 7) === m)) return;
    const y = Number(today.slice(0, 4)) - (m > today.slice(5, 7) ? 1 : 0);
    return { month: y + "-" + m };
  }
  return;
}

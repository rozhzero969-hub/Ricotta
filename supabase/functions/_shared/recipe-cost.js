/* What a recipe costs: one set of rules for the API (which works the costs out for the Recipes tab and
   the alerts) and the app (which shows them, and works out a recipe being typed the same way).
   Ahmad writes how much of each ingredient a recipe uses (grams, millilitres, pieces, or any unit from
   Manage, Units). Each ingredient is linked to a stock item in Ricotta Restaurant; its price is the LAST
   price paid for that stock item on an invoice there (the newest receipt wins), turned into the stock
   item's base unit: bought per carton of 24 at 48 is 2 per piece, 10 per 1000 ml is 0.01 per ml. Then
   500 ml of it costs 5. Recipes are in IQD: a receipt paid in USD counts at its exchange rate (see
   iqdFactor), so its price shows in IQD like any other. A line without an amount, a price, or a unit that
   can be turned into the stock item's unit has no cost: it is "missing", never 0.
   Needs RicottaSearch (search.js) and RicottaTransfers (transfers.js) loaded first. */
(function () {
  const S = () => globalThis.RicottaSearch;
  const T = () => globalThis.RicottaTransfers;
  const MAIN = 'Main Storage';
  /* Under this margin (profit as a share of the menu price) a recipe is "low margin". */
  const MARGIN_MIN = 60;
  /* The suggested price is this many times the cost of making it (a suggestion only). */
  const SUGGEST_TIMES = 3;
  const CURRENCIES = ['IQD'];
  /* The rate used for a USD receipt when neither it nor any other USD receipt has one: the Receipts
     tab's usual rate (its placeholder and the lowest normal rate, rateMin). */
  const DEFAULT_RATE = 1500;

  /* The sizes recipes are measured in: grams, millilitres and pieces, each with its bigger size
     (1 kg is 1000 g, 1 L is 1000 ml). {kind, f}: f is how many of the kind one of it is. */
  const MEASURES = [['g', 'g', 1], ['kg', 'g', 1000], ['ml', 'ml', 1], ['l', 'ml', 1000], ['piece', 'piece', 1]];
  function measure(name) {
    const n = String(name ?? '').trim();
    if (!n) return null;
    for (const [w, kind, f] of MEASURES) if (S().unit([w], n)) return { kind, f };
    return null;
  }
  /* The stock item's own units with how many base units each is (the base unit itself is 1). */
  function options(titem) {
    if (!titem) return [];
    const out = T().unitOptions(titem).map((o) => ({ ...o }));
    if (titem.base && !out.some((o) => o.name === titem.base)) out.push({ name: titem.base, factor: 1 });
    return out;
  }
  /* How many of the stock item's base unit one of this unit is, or null when it can't be told: the
     stock item's own unit of that name first (its carton, its piece), then a size of the same kind
     (grams for kilos, millilitres for litres). */
  function factor(titem, unitName) {
    const opts = options(titem), name = String(unitName ?? '').trim();
    if (!opts.length || !name) return null;
    const mine = S().unit(opts.map((o) => o.name), name);
    const exact = opts.find((o) => o.name === name) || (mine && opts.find((o) => o.name === mine));
    if (exact && !exact.unclear) return exact.factor;
    const m = measure(name);
    if (!m) return null;
    for (const o of opts) { const k = measure(o.name); if (k && k.kind === m.kind && !o.unclear) return (m.f / k.f) * o.factor; }
    return null;
  }

  /* What Ahmad adds to an item himself (2026-12-07), kept in the item's category text as x:{...} until it
     has its own column (an item never had a category of its own, so nothing else is lost):
       p  a price he writes by hand, in IQD per the stock item's base unit. It counts only while Ricotta
          Restaurant has no price for the item; once one is bought there, that price wins.
       d  grams per millilitre, for an item that is bought by weight but used by volume (frozen mango is
          blended and poured: 120 ml at 1.05 is 126 g, and the 126 g is what is paid for). The recipe
          keeps saying 120 ml. It works the other way too: an item bought by volume used in grams. */
  /* Allergy labels (2026-12-07): n nuts, d dairy (milk), g gluten (wheat), e eggs, s soy, f fish. Found
     from an item's name and its stock item's name in English, Kurdish and Arabic; Ahmad can change them. */
  const ALLERGENS = [
    { id: 'n', words: ['walnut', 'nut', 'almond', 'pistach', 'hazel', 'cashew', 'pecan', 'peanut', 'nutella', 'praline', 'marzipan', 'gerdu', 'گوێز', 'گویز', 'بادەم', 'بادام', 'فستق', 'پستە', 'لوز', 'جوز', 'بندق', 'كاجو', 'فول سوداني', 'نوتيلا'] },
    { id: 'd', words: ['milk', 'cream', 'cheese', 'butter', 'yogurt', 'yoghurt', 'mascarpone', 'ricotta cheese', 'mozzarella', 'whey', 'ghee', 'labneh', 'condensed', 'شیر', 'شير', 'پەنیر', 'پنیر', 'کەرە', 'ماست', 'حليب', 'قشطة', 'كريمة', 'جبن', 'زبدة', 'لبن', 'لبنة'] },
    { id: 'g', words: ['flour', 'wheat', 'bread', 'biscuit', 'cookie', 'oreo', 'lotus', 'cake', 'croissant', 'pasta', 'barley', 'malt', 'ئارد', 'نان', 'دقيق', 'طحين', 'خبز', 'بسكويت', 'كيك', 'شعير'] },
    { id: 'e', words: ['egg', 'mayonnaise', 'meringue', 'هێلکە', 'هیلکە', 'بيض', 'بيضة', 'مايونيز'] },
    { id: 's', words: ['soy', 'soya', 'tofu', 'سویا', 'صويا'] },
    { id: 'f', words: ['fish', 'tuna', 'salmon', 'shrimp', 'ماسی', 'سمك', 'تونة', 'روبيان'] },
  ];
  const ALLERGY_CODES = ALLERGENS.map((a) => a.id).join('');
  // Words that hold "nut" but are not nuts (coconut is not counted as a tree nut here; Ahmad can add it).
  const NOT_NUT = /coconut|nutmeg|doughnut|donut|nutri\w*|butternut|minute/g;
  function allergyGuess(...names) {
    const t = names.filter(Boolean).join(' ').toLowerCase(), plain = t.replace(NOT_NUT, ' ');
    if (!t) return '';
    // Plant milks and cocoa butter are not dairy.
    const milkless = t.replace(/(coconut|almond|oat|soy|soya|rice|cashew|hazelnut)\s+(milk|cream)|cocoa butter|peanut butter|dairy[- ]free/g, ' ');
    const text = { n: plain, d: milkless };
    return ALLERGENS.filter((a) => a.words.some((w) => (text[a.id] ?? t).includes(w))).map((a) => a.id).join('');
  }
  /* An item's allergy letters: Ahmad's own when he set them, otherwise found from the names. */
  function allergiesOf(ing) {
    const x = extras(ing);
    if (typeof x.allergy === 'string') return x.allergy;
    if (!ing || !ing.stock_item && /^(water|ice|ئاو|سەهۆڵ|ماء|ثلج)$/i.test(String(ing && ing.name || '').trim())) return '';
    return allergyGuess(ing && ing.name, ing && ing.stock_item);
  }
  /* Every price paid for each stock item in the invoices kept (60 days), oldest first:
     {name: [[day, perBase], ...]}, one point a day (the last one read that day). For Cost over time. */
  function priceHistory(invoices, titemsByName, want) {
    const keep = want ? new Set(want) : null, out = {};
    const sorted = [...(invoices || [])].filter(Boolean).sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date))
      || String(a.read_at ?? '').localeCompare(String(b.read_at ?? '')));
    const fallback = fallbackRate([...sorted].reverse());
    for (const r of sorted) {
      const day = String(r.entry_date || '').slice(0, 10);
      if (!day) continue;
      let f = null;
      for (const l of r.lines || []) {
        if (!l || !l.item || (keep && !keep.has(l.item)) || !(Number(l.unit_cost) > 0)) continue;
        const ti = titemsByName.get(l.item), fu = ti ? factor(ti, String(l.unit || ti.base)) : 0;
        if (!(fu > 0)) continue;
        if (f === null) f = iqdFactor(r, fallback);
        const per = Math.round(Number(l.unit_cost) * f / fu * 1000) / 1000, list = out[l.item] || (out[l.item] = []);
        if (list.length && list[list.length - 1][0] === day) list[list.length - 1][1] = per; else list.push([day, per]);
      }
    }
    return out;
  }
  function extras(ing) {
    if (ing && ing.extras && typeof ing.extras === 'object') return clean(ing.extras);
    const s = ing && typeof ing.category === 'string' ? ing.category.trim() : '';
    if (!s.startsWith('x:')) return {};
    try { return clean(JSON.parse(s.slice(2))); } catch (_) { return {}; }
  }
  function clean(o) {
    const p = Number(o && o.p), d = Number(o && o.d);
    // a: the allergy labels Ahmad set by hand ('' = none), as letters of ALLERGENS; missing = found from the name.
    const a = o && typeof o.a === 'string' ? [...new Set(o.a.split('').filter((c) => ALLERGY_CODES.includes(c)))].join('') : null;
    const manual = cleanManual(o && o.m);
    return { ...(p > 0 && p < 1e9 ? { price: p } : {}), ...(d >= 0.2 && d <= 5 ? { density: d } : {}), ...(a !== null ? { allergy: a } : {}), ...(manual ? { manual } : {}) };
  }
  /* Own price (2026-12-08, Rozh): an item with no stock item whose price we write ourselves, with how it
     comes. m: {b: the unit it is bought in, bp: IQD for one b, n: how many c one b has, c: the counting
     unit, s: how much one c is, k: in which size (g, kg, ml, l)}. "One carton for 30,000 IQD, 24 pieces in a
     carton, a piece is 20 g": a piece is 1,250 IQD and a gram 62.5 IQD. Only b and bp are needed. */
  function cleanManual(m) {
    if (!m || typeof m !== 'object') return null;
    const txt = (v) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
    const num = (v, max) => { const x = Number(v); return x > 0 && x < max ? x : 0; };
    const b = txt(m.b), bp = num(m.bp, 1e9);
    if (!b || !bp) return null;
    const n = num(m.n, 1e5), c = n ? txt(m.c) : '', s = num(m.s, 1e6), k = s && measure(txt(m.k)) && measure(txt(m.k)).kind !== 'piece' ? txt(m.k) : '';
    return { b, bp, ...(n && c ? { n, c } : {}), ...(s && k ? { s, k } : {}) };
  }
  /* IQD for one of unitName, for an own-price item, or null when it can't be told from what was written. */
  function manualUnitPrice(m, unitName, density) {
    if (!m || !(m.bp > 0)) return null;
    const name = String(unitName ?? '').trim();
    if (!name) return null;
    const same = (a, w) => !!a && (a === w || !!S().unit([a], w));
    if (same(m.b, name)) return m.bp;
    const perCount = m.n > 0 ? m.bp / m.n : null;
    if (perCount && same(m.c, name)) return perCount;
    // The price of one gram (or millilitre), from the size of one counting unit, else from a buying or
    // counting unit that is itself a size (bought by the kilo, counted in litres).
    let kind = '', perOne = null;
    const sz = m.s > 0 && m.k ? measure(m.k) : null;
    const one = perCount ?? m.bp;
    if (sz) { kind = sz.kind; perOne = one / (m.s * sz.f); }
    else { const mb = measure(m.b), mc = m.c ? measure(m.c) : null;
      if (mb && mb.kind !== 'piece') { kind = mb.kind; perOne = m.bp / mb.f; }
      else if (mc && mc.kind !== 'piece' && perCount) { kind = mc.kind; perOne = perCount / mc.f; } }
    const mu = measure(name);
    if (!mu) return null;
    if (mu.kind === 'piece') return perCount ?? (measure(m.b)?.kind === 'piece' ? m.bp : null);
    if (!perOne) return null;
    if (mu.kind === kind) return perOne * mu.f;
    if (density > 0 && kind === 'g' && mu.kind === 'ml') return perOne * mu.f * density;
    if (density > 0 && kind === 'ml' && mu.kind === 'g') return perOne * mu.f / density;
    return null;
  }
  /* The text kept in the category field for {price, density} ('' when neither is set). */
  function extrasText(x) {
    const o = {};
    if (Number(x && x.price) > 0) o.p = Number(Number(x.price).toPrecision(6));
    if (Number(x && x.density) > 0) o.d = Math.round(Number(x.density) * 1000) / 1000;
    if (x && typeof x.allergy === 'string') o.a = x.allergy;
    const m = cleanManual(x && x.manual && { b: x.manual.b, bp: x.manual.bp, n: x.manual.n, c: x.manual.c, s: x.manual.s, k: x.manual.k });
    if (m) o.m = m;
    return Object.keys(o).length ? 'x:' + JSON.stringify(o) : '';
  }
  /* factor() with the item's density: ml and l for an item kept in grams (and g and kg for one kept in
     millilitres) when Ahmad has said how heavy it is. */
  function factorFor(titem, unitName, density) {
    const f = factor(titem, unitName);
    if (f > 0 || !(density > 0)) return f;
    const m = measure(unitName);
    if (!m) return null;
    if (m.kind === 'ml') { const g = factor(titem, 'g'); return g > 0 ? m.f * density * g : null; }
    if (m.kind === 'g') { const ml = factor(titem, 'ml'); return ml > 0 ? (m.f / density) * ml : null; }
    return null;
  }

  /* How many IQD one unit of a receipt's line prices is. IQD receipts: 1. USD receipts: Ricotta
     Restaurant asks for "Today's rate (1 USD to IQD)" (its exchange_rate, kept as rate) and keeps the
     receipt's total in IQD; its own screens divide the line prices by the rate to show dollars again, so
     the lines are normally in IQD already. To be sure either way, the lines' sum is compared with the
     receipt's total: when the sum times the rate is the closer one, the lines are in USD and are
     turned into IQD. Without a total to compare, they are taken as USD. rate: the receipt's own, else
     the newest one known (fallback). */
  function iqdFactor(inv, fallback) {
    if (!inv || inv.currency !== 'USD') return 1;
    const rate = Number(inv.rate) > 0 ? Number(inv.rate) : Number(fallback) > 0 ? Number(fallback) : DEFAULT_RATE;
    const total = Number(inv.total), fee = Number(inv.delivery_fee) || 0;
    let sum = 0;
    for (const l of inv.lines || []) sum += Number(l && l.line_total) > 0 ? Number(l.line_total) : (Number(l && l.qty) || 0) * (Number(l && l.unit_cost) || 0);
    if (total > 0 && sum > 0) {
      const off = (x) => Math.min(Math.abs(x - total), Math.abs(x + fee - total));
      return off(sum) <= off(sum * rate) ? 1 : rate;
    }
    return rate;
  }
  /* The rate for a USD receipt without its own: the one on the newest USD receipt that has one (by
     receipt date, then the one read last, then the higher number, the same whatever order they come in),
     else DEFAULT_RATE. It is an estimate, and prices worked out with it say so (rate_estimated). */
  function fallbackRate(invoices) {
    let best = null;
    for (const r of invoices || []) {
      if (!r || r.currency !== 'USD' || !(Number(r.rate) > 0)) continue;
      const newer = !best || String(r.entry_date).localeCompare(String(best.entry_date)) || String(r.read_at ?? '').localeCompare(String(best.read_at ?? ''))
        || String(r.invoice_number ?? '').localeCompare(String(best.invoice_number ?? ''), undefined, { numeric: true });
      if (!best || newer > 0) best = r;
    }
    return best ? Number(best.rate) : DEFAULT_RATE;
  }
  /* Invoices with every amount in IQD. Ricotta Restaurant keeps a USD receipt's total (and delivery) in
     IQD; its lines too, normally (iqdFactor checks and turns USD lines into IQD at the rate). The copy says
     currency 'IQD' and paid_in 'USD', so reports, Ricotta Assistant and price lists never show dinars as
     dollars. A receipt whose lines were turned into IQD at an estimated rate (it has none of its own) is
     marked rate_estimated, so it is never shown as a recorded price. */
  function invoicesInIqd(invoices) {
    const list = invoices || [];
    const fallback = fallbackRate(list);
    return list.map((r) => {
      if (!r || r.currency !== 'USD') return r;
      const f = iqdFactor(r, fallback), own = Number(r.rate) > 0;
      const lines = (r.lines || []).map((l) => (l && f !== 1 ? { ...l, unit_cost: (Number(l.unit_cost) || 0) * f, line_total: (Number(l.line_total) || 0) * f } : l));
      return { ...r, currency: 'IQD', paid_in: 'USD', rate: own ? Number(r.rate) : fallback, ...(!own && f !== 1 ? { rate_estimated: true } : {}), lines };
    });
  }
  /* The newest invoice line of each stock item, from invoices {entry_date, read_at, invoice_number,
     supplier_name, currency, rate, total, delivery_fee, lines:[{item, unit, unit_cost}]}: the latest
     receipt date wins (then the one read last, then the higher invoice number). Lines without a price are
     skipped. Every price is in IQD: a USD receipt's at its rate (paid:'USD', with the rate used). */
  function lastPrices(invoices, want) {
    const keep = want ? new Set(want) : null;
    const sorted = [...(invoices || [])].sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date))
      || String(b.read_at ?? '').localeCompare(String(a.read_at ?? ''))
      || String(b.invoice_number ?? '').localeCompare(String(a.invoice_number ?? ''), undefined, { numeric: true }));
    // A USD receipt without its own rate uses the newest rate on another USD receipt (an estimate).
    const fallback = fallbackRate(sorted);
    const by = new Map();
    for (const r of sorted) {
      if (!r) continue;
      const usd = r.currency === 'USD';
      let f = null;
      for (const l of r.lines || []) {
        if (!l || !l.item || by.has(l.item) || (keep && !keep.has(l.item)) || !(Number(l.unit_cost) > 0)) continue;
        if (f === null) f = iqdFactor(r, fallback);
        const p = { item: l.item, unit: String(l.unit || ''), cost: Number(l.unit_cost) * f, currency: 'IQD', day: String(r.entry_date || '').slice(0, 10), supplier: r.supplier_name || '' };
        if (usd) { p.paid = 'USD'; p.rate = Number(r.rate) > 0 ? Number(r.rate) : fallback; if (!(Number(r.rate) > 0) && f !== 1) p.rateEstimated = true; }
        else if (r.rate_estimated) p.rateEstimated = true;
        by.set(l.item, p);
      }
    }
    return by;
  }
  /* A stock item's last price in its base unit: {perBase, base, currency, day, supplier, unit, cost},
     or {error:'unit'} when the unit it was bought in can't be turned into its base unit, or null when
     it was not bought (in the invoices kept, the last 60 days). */
  function priceOf(titem, last) {
    if (!last) return null;
    const f = titem ? factor(titem, last.unit || titem.base) : null;
    const out = { base: titem ? titem.base : '', currency: last.currency, day: last.day, supplier: last.supplier, unit: String(last.unit || '').replace(/^\?/, ''), cost: last.cost };
    // "?unit": bought before the item's units changed in Ricotta Restaurant, and not converted there (rr-reader.ts).
    if (String(last.unit || '').startsWith('?')) return { ...out, error: 'unit' };
    if (last.paid === 'USD') { out.paid = 'USD'; out.rate = last.rate; }
    if (last.rateEstimated) out.rateEstimated = true;
    if (!(f > 0)) return { ...out, error: 'unit' };
    return { ...out, perBase: last.cost / f };
  }

  const round = (n) => Math.round(n * 100) / 100;
  /* Costs, profit and the suggested price are shown to the nearest 250 IQD (Rozh's choice, 2026-11-16).
     A cost above 0 is never shown as 0: it is at least 250. The breakdown keeps the exact prices. */
  const ROUND_TO = 250;
  const roundMoney = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    const r = Math.round(Math.abs(v) / ROUND_TO) * ROUND_TO;
    return v < 0 ? -r : r;
  };
  const roundCost = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    return v > 0 ? Math.max(ROUND_TO, roundMoney(v)) : 0;
  };

  /* A price per base unit in plain sizes: grams also per kilo, millilitres also per litre, pieces per
     piece, any other base unit per one of it. [{size, unit, amount}]: size 1000 g is shown as 1 kg. */
  function unitPrices(p) {
    if (!p || !(p.perBase > 0)) return [];
    const m = measure(p.base);
    if (m && m.kind === 'g') return [{ unit: 'kg', amount: p.perBase * 1000 / m.f }, { unit: 'g', amount: p.perBase / m.f }];
    if (m && m.kind === 'ml') return [{ unit: 'l', amount: p.perBase * 1000 / m.f }, { unit: 'ml', amount: p.perBase / m.f }];
    if (m && m.kind === 'piece') return [{ unit: 'piece', amount: p.perBase }];
    return [{ unit: 'other', name: p.base || '', amount: p.perBase }];
  }

  /* One line's cost. ctx: {ingredient(id), titem(name), price(name) -> priceOf result, unit(id) -> unit
     name, catalog: true when Ricotta Restaurant's list is known}. status: ok, amount (no amount), link
     (no ingredient or stock item), gone (stock item no longer in Ricotta Restaurant), price (never
     bought, or a price in another currency from an older server), unit (the recipe's unit can't be turned into the stock
     item's), buyUnit (the unit it was bought in can't be). */
  function lineCost(line, ctx) {
    const ing = line && ctx.ingredient(line.ingredient);
    const unitName = line ? ctx.unit(line.unit) || '' : '';
    const out = { ingredient: line ? line.ingredient : null, name: ing ? ing.name : '', stockItem: ing ? ing.stock_item : '', qty: line ? line.qty : null, unit: unitName };
    if (!ing) return { ...out, status: 'link' };
    // An own-price item: the price we wrote, worked out for the recipe's unit.
    if (!ing.stock_item) {
      const xm = extras(ing);
      if (xm.manual) {
        const base = xm.manual.c || xm.manual.b;
        if (!(Number(line.qty) > 0)) return { ...out, status: 'amount', manual: true, base };
        const up = manualUnitPrice(xm.manual, unitName, xm.density);
        if (!(up > 0)) return { ...out, status: 'unit', manual: true, base };
        return { ...out, status: 'ok', manual: true, byHand: true, base: unitName, baseQty: Number(line.qty), perBase: up, cost: round(Number(line.qty) * up), currency: 'IQD' };
      }
    }
    // A free item (no stock item, like water) costs nothing, and still needs an amount.
    if (!ing.stock_item) return Number(line.qty) > 0 ? { ...out, status: 'ok', free: true, cost: 0, currency: 'IQD' } : { ...out, status: 'amount', free: true };
    const titem = ctx.titem(ing.stock_item);
    if (!titem) return { ...out, status: ctx.catalog ? 'gone' : 'price' };
    if (!(Number(line.qty) > 0)) return { ...out, status: 'amount', base: titem.base };
    const x = extras(ing), f = factorFor(titem, unitName, x.density);
    if (!(f > 0)) return { ...out, status: 'unit', base: titem.base };
    const baseQty = Number(line.qty) * f;
    // Used by volume, kept by weight (or the other way): the line says how much that is in the base unit.
    const byDensity = !(factor(titem, unitName) > 0) ? { density: x.density } : {};
    const p = ctx.price(ing.stock_item);
    const ready = p && p.currency === 'IQD' && !p.error && p.perBase > 0;
    // No price from Ricotta Restaurant: the price written by hand, when there is one.
    if (!ready && x.price) return { ...out, ...byDensity, status: 'ok', base: titem.base, baseQty, cost: round(baseQty * x.price), currency: 'IQD', perBase: x.price, byHand: true };
    if (!p) return { ...out, status: 'price', base: titem.base, baseQty };
    if (p.currency !== 'IQD') return { ...out, status: 'price', base: titem.base, baseQty };
    if (p.error) return { ...out, status: 'buyUnit', base: titem.base, baseQty, boughtIn: p.unit };
    return { ...out, ...byDensity, status: 'ok', base: titem.base, baseQty, cost: round(baseQty * p.perBase), currency: 'IQD', perBase: p.perBase, day: p.day, supplier: p.supplier || '', ...(p.paid === 'USD' ? { paid: 'USD', rate: p.rate } : {}), ...(p.rateEstimated ? { rateEstimated: true } : {}) };
  }

  /* A recipe's cost in IQD. One recipe is one dish: its menu price (data.price) is compared with the cost
     of making it. total: the exact cost, only when every line has a cost (an ingredient with no price
     yet means the recipe has no cost at all, never a cost that is too low). cost, profit and suggested
     are rounded to the nearest 250 IQD, and the margin comes from those rounded numbers. problems: the
     lines without a cost, {name, status}, so the app can say which one. state: loss (the cost reaches
     the menu price), low (margin under MARGIN_MIN), ok, or none (no price, or no cost yet). */
  function recipeCost(recipe, ctx, marginMin = MARGIN_MIN) {
    const d = (recipe && recipe.data) || {};
    const lines = (Array.isArray(d.lines) ? d.lines : []).map((l) => lineCost(l, ctx));
    let sum = 0;
    for (const l of lines) if (l.status === 'ok') sum += l.cost;
    const problems = lines.filter((l) => l.status !== 'ok').map((l) => ({ name: l.name, status: l.status }));
    const missing = problems.length;
    const complete = lines.length > 0 && missing === 0;
    const price = Number(d.price) > 0 ? Number(d.price) : null;
    const total = complete ? round(sum) : null;
    const cost = complete ? roundCost(total) : null;
    const profit = complete && price !== null ? roundMoney(price - cost) : null;
    const margin = profit !== null ? Math.round((profit / price) * 1000) / 10 : null;
    const losing = profit !== null && profit <= 0;
    const low = !losing && margin !== null && margin < marginMin;
    const suggested = complete && total > 0 ? roundCost(total * SUGGEST_TIMES) : null;
    return { lines, missing, problems, complete, currency: 'IQD', total, cost, price, profit, margin, losing, low, suggested,
      state: losing ? 'loss' : low ? 'low' : profit !== null ? 'ok' : 'none' };
  }

  /* The context recipeCost() needs, from the lists the API keeps: ingredients, Ricotta Restaurant's
     items (titems), the app's units and the invoices (or prices already worked out: {name: priceOf}). */
  function context({ ingredients, titems, units, invoices, prices, catalog }) {
    const ing = new Map((ingredients || []).map((i) => [i.id, i]));
    const items = new Map((titems || []).map((x) => [x.name, x]));
    const unitBy = new Map((units || []).map((u) => [u.id, u.en]));
    let byName = prices ? new Map(Object.entries(prices)) : null;
    if (!byName) {
      const want = [...new Set((ingredients || []).map((i) => i.stock_item).filter(Boolean))];
      const last = lastPrices(invoices, want);
      byName = new Map(want.map((n) => [n, priceOf(items.get(n), last.get(n))]).filter(([, p]) => p));
    }
    // A unit saved before units came from Manage, Units is its name itself (کیلۆ).
    return { ingredient: (id) => ing.get(id), titem: (n) => items.get(n), price: (n) => byName.get(n) || null,
      unit: (id) => unitBy.get(id) || (typeof id === 'string' ? id : ''), catalog: catalog ?? (titems || []).length > 0, prices: byName };
  }

  /* How a stock item stands in Main Storage for its recipes: empty, low (an ordering item linked to it
     is at or below its low stock level), or ok. lowNames: stock item names at or below a level. */
  function stockState(titem, lowNames) {
    if (!titem) return null;
    if (!(T().available(titem, MAIN) > 0)) return 'empty';
    return lowNames && lowNames.has(titem.name) ? 'low' : 'ok';
  }

  globalThis.RicottaRecipeCost = Object.freeze({ MARGIN_MIN, SUGGEST_TIMES, ROUND_TO, CURRENCIES, DEFAULT_RATE, MAIN, measure, factor, factorFor, extras, extrasText, manualUnitPrice, ALLERGENS, allergyGuess, allergiesOf, priceHistory, iqdFactor, fallbackRate, invoicesInIqd, lastPrices, priceOf, lineCost, recipeCost, context, stockState, roundMoney, roundCost, unitPrices });
})();

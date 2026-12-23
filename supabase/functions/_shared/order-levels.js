/* Order levels (Rozh, 2026-12-23): Rico orders by two numbers she sets for each item, never by guessing.
     warn   order when what is in stock and already on the way is BELOW this
     keep   order up to this many
   Order = keep - in stock - on the way, rounded UP to whole units, in the item's BUYING format (a set, a
   carton, a kilo). Never in a usage unit such as grams. When something it needs is missing (no link, no pack
   size, an old stock read) it says what is missing and orders nothing.
   Plain rules with no database and no page, used by the server, Rico and the app. */
(function () {
  'use strict';
  const EPS = 0.02;            // 5.99 sets counted from pieces is 6 sets
  const WAY_DAYS = 7;          // an order that never arrived stops counting as on the way after this
  const STALE_MIN = 45;        // stock read longer ago than this: no order is prepared
  const ALL = '*';
  const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
  const r2 = (n) => Math.round(Number(n) * 100) / 100;
  /* One spelling for a unit's name: ی and ى, ک and ك, ێ and ی, ڵ and ل mean the same unit here. */
  const fold = (s) => String(s ?? '').normalize('NFKC').replace(/[\u200b-\u200f\u064b-\u0652]/g, '').replace(/[ىيێ]/g, 'ی').replace(/ك/g, 'ک').replace(/ڵ/g, 'ل').replace(/ة/g, 'ه').trim().toLowerCase();
  // What recipes use. An order is never written in these.
  const USAGE = new Set(['غرام', 'گرام', 'گم', 'ملی لتر', 'مل', 'g', 'gram', 'grams', 'ml', 'milliliter', 'millilitre', 'milliliters'].map(fold));
  const isUsage = (name) => USAGE.has(fold(name));

  const level = (v, min) => {
    if (typeof v !== 'number' && typeof v !== 'string') return null;
    const n = typeof v === 'string' && !v.trim() ? NaN : Number(v);
    return Number.isFinite(n) && n >= min && n <= 99999 ? r3(n) : null;
  };
  /* {warn, keep} as sent, or null: keep above 0 and never under warn. */
  function clean(b) {
    const warn = level(b && b.warn, 0), keep = level(b && b.keep, 0.001);
    return warn === null || keep === null || warn > keep ? null : { warn, keep };
  }

  /* The app's unit with this name: the item's own unit first, when the name is the same. */
  function unitFor(name, units, own) {
    const k = fold(name);
    if (!k) return null;
    const same = (u) => u && [u.en, u.ku, u.ar].some((x) => fold(x) === k);
    const list = units || [], mine = own ? list.find((u) => u.id === own) : null;
    return same(mine) ? mine : list.find(same) || null;
  }
  /* The formats an ordering item may be ordered in: [{unitId, name, kind, factor}], the buying format first,
     then the counting format, then the item's own unit when it is something else (a box of tomatoes, which
     Ricotta Restaurant buys in kilos). factor: how many of the stock item's base unit one holds, null when
     nobody knows. Usage units are never one of them. */
  function formats(item, titem, units, pack) {
    const own = (units || []).find((u) => u.id === (item && (item.unit_id ?? item.unit))) || null, out = [];
    const add = (kind, name, factor, unit) => {
      if (!name || isUsage(name) || !unit || out.some((f) => f.unitId === unit.id)) return;
      out.push({ unitId: unit.id, name: unit.en, kind, factor: factor > 0 ? factor : null });
    };
    if (titem) {
      if (titem.buy) add('buy', titem.buy.name, Number(titem.buy.factor), unitFor(titem.buy.name, units, own && own.id));
      if (titem.count) add('count', titem.count.name, Number(titem.count.factor), unitFor(titem.count.name, units, own && own.id));
    }
    if (own && !isUsage(own.en)) {
      const base = titem && fold(own.en) === fold(titem.base) ? 1 : null;
      add('own', own.en, base || Number(pack) || null, own);
    }
    return out;
  }
  /* The format Rico orders it in: the buying format, or the item's own unit when Ricotta Restaurant has none
     (then its pack size is asked once). */
  const orderFormat = (item, titem, units, pack) => formats(item, titem, units, pack).find((f) => f.kind === 'buy') || formats(item, titem, units, pack).find((f) => f.kind === 'own') || null;

  /* How much there is, in base units, in the storage it is counted in ('*': all of them). */
  function stockIn(titem, zone) {
    const s = (titem && titem.stock) || {};
    if (zone === ALL) return Object.entries(s).filter(([z]) => !/breakfast/i.test(z)).reduce((n, [, q]) => n + Math.max(0, Number(q) || 0), 0);
    return Math.max(0, Number(s[zone]) || 0);
  }
  /* Where to count an item that has no level yet: Main Storage when it is kept there, otherwise the storage
     with the most of it. Only shown as the starting choice; what is saved is what the person saved. */
  function bestZone(titems) {
    const sum = {};
    for (const t of titems || []) for (const [z, q] of Object.entries((t && t.stock) || {})) if (Number(q) > 0 && !/breakfast/i.test(z)) sum[z] = (sum[z] || 0) + Number(q);
    if (sum['Main Storage'] > 0) return 'Main Storage';
    const top = Object.entries(sum).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : 'Main Storage';
  }

  /* What was ordered and has not arrived, per item, in base units.
     orders:   [{day, at, itemId, qty, factor}] (factor null: the format it was ordered in can't be counted)
     arrivals: [{day, at, item, base}] what the invoices show, per stock item
     itemsOf:  Map(itemId -> [stock item names])
     An arrival fills the oldest open order first, and only orders made before it: on an earlier day, or
     the same day when the invoice was first read after the order was sent (bread comes the same day). */
  function onTheWay(orders, arrivals, itemsOf, today) {
    const dayNo = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000), out = new Map();
    const byStock = new Map();
    for (const a of arrivals || []) (byStock.get(a.item) || byStock.set(a.item, []).get(a.item)).push({ day: a.day, at: a.at || null, left: Number(a.base) || 0 });
    const byItem = new Map();
    for (const o of orders || []) if (dayNo(today) - dayNo(o.day) < WAY_DAYS && dayNo(o.day) <= dayNo(today)) (byItem.get(o.itemId) || byItem.set(o.itemId, []).get(o.itemId)).push({ ...o });
    for (const [id, list] of byItem) {
      const got = (itemsOf.get(id) || []).flatMap((n) => byStock.get(n) || []).sort((a, b) => (a.day < b.day ? -1 : 1));
      let base = 0, unknown = null, since = null;
      for (const o of list.sort((a, b) => (a.day < b.day ? -1 : 1))) {
        const after = got.filter((a) => a.left > 0 && (a.day > o.day || (a.day === o.day && (!a.at || !o.at || Date.parse(a.at) > Date.parse(o.at)))));
        if (!(o.factor > 0)) { if (!after.length) unknown = { qty: o.qty, unitId: o.unitId || null, day: o.day }; continue; }
        let need = Number(o.qty) * o.factor;
        for (const a of after) { const take = Math.min(need, a.left); need -= take; a.left -= take; if (need <= 1e-6) break; }
        if (need > Number(o.qty) * o.factor * EPS) { base += need; since = since || o.day; }
      }
      if (base > 0 || unknown) out.set(id, { base, since, unknown });
    }
    return out;
  }

  /* The levels of a busy day: both raised by its percent, up to whole units. The highest one counts. */
  const busyOn = (days, today) => (days || []).filter((d) => d.from_day <= today && today <= d.to_day).sort((a, b) => b.percent - a.percent)[0] || null;
  const raised = (n, busy) => (busy ? Math.ceil(r3(n * (1 + busy.percent / 100)) - 1e-9) : n);

  /* One item. have and way are in the order's format. */
  function need(row) {
    const warn = raised(row.warn, row.busy), keep = raised(row.keep, row.busy), total = row.have + row.way;
    const gap = Math.ceil(r3(keep - total) - EPS);
    return { warn, keep, low: total < warn - EPS, below: row.have < warn - EPS, order: total < warn - EPS ? Math.max(0, gap) : 0, room: Math.max(0, gap) };
  }

  /* Every item with a level, and the orders they lead to.
     d: {items, units, titems: Map(name -> titem), levels, busy, way, minimums: Map(supplierId -> {amount, from}),
         price(name) -> IQD for one base unit or null, stockAt, now, today, sentToday: Set}
     state of a row: ok | low (to order) | waiting (below, but enough on the way) | nolink | gone | mixed |
       pack (the pack size is not known) | unit (its buying format changed since the levels were set) | way (an order on the way can't be counted) | off (item not available) */
  function board(d) {
    const byItem = new Map((d.items || []).map((i) => [i.id, i])), busy = busyOn(d.busy, d.today);
    const at = Date.parse(d.stockAt || ''), stale = !(Number.isFinite(at) && d.now - at <= STALE_MIN * 60000);
    const rows = [];
    for (const l of d.levels || []) {
      const i = byItem.get(l.item_id);
      if (!i || i.kind === 'expense') continue;
      const links = Array.isArray(i.stock_items) && i.stock_items.length ? i.stock_items : i.stock_item ? [i.stock_item] : [];
      const found = links.map((n) => d.titems.get(n)).filter(Boolean), t = found[0] || null;
      const base = { itemId: i.id, name: i.name, supplierId: i.supplier_id || null, warn: Number(l.warn), keep: Number(l.keep), zone: l.zone, pack: l.pack ? Number(l.pack) : null };
      const f = orderFormat(i, t, d.units, l.pack);
      const unit = f ? { unitId: f.unitId, unit: f.name, factor: f.factor } : { unitId: i.unit_id || null, unit: '', factor: null };
      const stop = !links.length ? 'nolink' : !found.length ? 'gone' : found.some((x) => fold(x.base) !== fold(t.base)) ? 'mixed' : !f || !f.factor ? 'pack' : l.unit_id && l.unit_id !== f.unitId ? 'unit' : i.available === false ? 'off' : null;
      if (stop) { rows.push({ ...base, ...unit, base: t ? t.base : null, state: stop }); continue; }
      const way = d.way.get(i.id), have = found.reduce((n, x) => n + stockIn(x, l.zone), 0) / f.factor, onWay = way ? way.base / f.factor : 0;
      const n = need({ ...base, have, way: onWay, busy }), p = d.price ? d.price(links[0]) : null;
      const row = { ...base, ...unit, base: t.base, have: r2(have), way: r2(onWay), wayDay: way ? way.since : null, busy: busy ? busy.name : null, warnNow: n.warn, keepNow: n.keep, order: n.order, room: n.room, each: p > 0 ? p * f.factor : null };
      if (way && way.unknown) rows.push({ ...row, order: 0, wayUnknown: way.unknown, state: n.low ? 'way' : 'ok' });
      else rows.push({ ...row, state: n.order > 0 ? 'low' : n.below ? 'waiting' : 'ok' });
    }
    return { stale, stockAt: d.stockAt || null, busy: busy ? { name: busy.name, percent: busy.percent, to: busy.to_day } : null, rows, orders: stale ? [] : orders(rows, d) };
  }

  /* One order for each supplier with something below its level. A small one is filled up first with that
     supplier's other items that are under their "keep" (the emptiest first). Still small: it is held, and a
     person decides. The size is only judged when every price is known. */
  function orders(rows, d) {
    const by = new Map();
    for (const r of rows) if (r.state === 'low' && r.supplierId) (by.get(r.supplierId) || by.set(r.supplierId, []).get(r.supplierId)).push(r);
    const out = [];
    for (const [sid, low] of by) {
      const line = (r, qty, why) => ({ itemId: r.itemId, name: r.name, unitId: r.unitId, unit: r.unit, qty, have: r.have, way: r.way, warn: r.warnNow, keep: r.keepNow, zone: r.zone, why, value: r.each ? Math.round(r.each * qty) : null });
      const lines = low.map((r) => line(r, r.order, 'low')), min = d.minimums ? d.minimums.get(sid) || null : null;
      const total = () => (lines.some((l) => l.value === null) ? null : lines.reduce((n, l) => n + l.value, 0));
      let value = total();
      if (min && min.amount > 0 && value !== null && value < min.amount) {
        const more = rows.filter((r) => r.supplierId === sid && (r.state === 'ok' || r.state === 'waiting') && !r.wayUnknown && r.room > 0 && r.each)
          .sort((a, b) => (a.have + a.way) / a.keepNow - (b.have + b.way) / b.keepNow || (a.name < b.name ? -1 : 1));
        for (const r of more) { if (value >= min.amount) break; lines.push(line(r, r.room, 'fill')); value = total(); }
      }
      const held = !!(min && min.amount > 0 && value !== null && value < min.amount);
      out.push({ supplierId: sid, lines, value, minimum: min ? min.amount : null, minimumFrom: min ? min.from : null, held, out: low.some((r) => r.have <= EPS && r.way <= EPS), sentToday: !!(d.sentToday && d.sentToday.has(sid)) });
    }
    return out.sort((a, b) => Number(a.held) - Number(b.held) || b.lines.length - a.lines.length);
  }

  /* A level that is too low: the item ran out on two days or more in the last 30. Suggested, never changed. */
  function raise(l, today) {
    const from = new Date(Date.parse(today + 'T00:00:00Z') - 30 * 86400000).toISOString().slice(0, 10);
    const days = [...new Set((l.out_days || []).filter((x) => x > from && x <= today))];
    if (days.length < 2 || (l.hint_off_until && l.hint_off_until > today)) return null;
    const up = (n) => Math.max(Math.ceil(n * 1.25), Math.floor(n) + 1);
    return { times: days.length, warn: up(Number(l.warn)), keep: Math.max(up(Number(l.keep)), up(Number(l.warn))) };
  }

  globalThis.RicottaOrderLevels = Object.freeze({ ALL, STALE_MIN, WAY_DAYS, fold, isUsage, clean, unitFor, formats, orderFormat, stockIn, bestZone, onTheWay, busyOn, need, board, raise });
})();

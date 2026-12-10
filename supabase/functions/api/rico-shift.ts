// Read-only operations. Counts are observations supplied by staff; missing means unknown.
const numeric = {type: "number", minimum: 0};
const label = {type: "string", minLength: 1, maxLength: 200};
const valid = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e12;
const named = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 200;
const round = (n: number) => Math.round(n * 1e6) / 1e6;

export const shiftTools = [
  {name:"shift_workspace",description:"Open the interactive restaurant workspace for evidence on stock, multi-dish prep planning, physical counts, barcode mapping, supplier cutoffs or unresolved deliveries. Returns a button to the requested workflow. For follow-ups and cutoffs also reads the current shared records.",input_schema:{type:"object",required:["workflow"],properties:{workflow:{type:"string",enum:["stock","prep","count","scan","cutoff","follow"]}}}},
  {name:"delivery_check",description:"Compare one saved order line with staff's physical count and supplier's billed quantity. Omit order_id to list recent orders. First list the selected order's lines by omitting line. Pass counts only when explicitly supplied in the displayed order unit. Never infer a physical count from an invoice. Read only.",
   input_schema:{type:"object",properties:{order_id:label,line:{type:"integer",minimum:1}, counted:numeric,billed:numeric,unit_id:label}}},
  {name:"compare_supplier_quotes",description:"Compare the landed unit costs of two or more supplier offers at their stated purchase quantities. Use equivalent products, a single currency and the same base unit. Ask about missing pack sizes, currency conversions, conditional free packs or delivery fees before comparing. Provide the actual paid pack count for each offer.",
   input_schema:{type:"object",required:["item","currency","unit","offers"],properties:{item:label,currency:{type:"string",enum:["IQD","USD"]},unit:label,offers:{type:"array",minItems:2,maxItems:12,items:{type:"object",required:["supplier","paid_packs","free_packs","units_per_pack","pack_price","delivery"],properties:{supplier:label,paid_packs:numeric,free_packs:numeric,units_per_pack:numeric,pack_price:numeric,delivery:numeric}}}}}}
];

export function deliveryCheck(w: any, a: any) {
  if (!w.can?.history || !w.can?.receipts) return {error:"no_access"};
  if (a.order_id === undefined) return {orders:w.history.slice(-20).reverse().map((o: any)=>({order_id:o.id,date:o.date,time:o.time,suppliers:[...new Set(o.lines.map((l: any)=>l.supplierName))]}))};
  const order = w.history.find((o: any) => o.id === a.order_id);
  if (!order) return {error:"order_not_found"};
  const lines = order.lines.map((l: any, i: number) => ({line:i+1,item:l.name,supplier:l.supplierName,ordered:l.qty,unit_id:l.unitId,unit:w.units.find((u: any)=>u.id===l.unitId)?.en ?? l.unitId}));
  if (a.line === undefined) return {order_id:order.id,lines};
  const row = lines[a.line-1];
  if (!Number.isInteger(a.line) || !row) return {error:"unknown_line"};
  if (!row.unit_id || a.unit_id !== row.unit_id) return {error:"confirm_order_unit",row};
  if (!valid(row.ordered) || [a.counted,a.billed].some(v=>v!==undefined && !valid(v))) return {error:"invalid_quantity"};
  return {order_id:order.id,...row,counted:a.counted ?? null,billed:a.billed ?? null,
    outstanding:valid(a.counted)?round(row.ordered-a.counted):null,
    billed_minus_counted:valid(a.counted)&&valid(a.billed)?round(a.billed-a.counted):null};
}

export function compareQuotes(a: any) {
  if (!named(a.item) || !named(a.unit) || !["IQD","USD"].includes(a.currency) || !Array.isArray(a.offers) || a.offers.length<2 || a.offers.length>12) return {error:"incomplete_quotes"};
  const offers = [];
  for (const o of a.offers) {
    if (!o || !named(o.supplier) || ![o.paid_packs,o.free_packs,o.units_per_pack,o.pack_price,o.delivery].every(valid) ||
      !Number.isInteger(o.paid_packs) || !Number.isInteger(o.free_packs) || !o.paid_packs || !o.units_per_pack) return {error:"invalid_offer"};
    const quantity = (o.paid_packs+o.free_packs)*o.units_per_pack;
    const total = o.paid_packs*o.pack_price+o.delivery;
    if (!Number.isSafeInteger(Math.ceil(total)) || !Number.isSafeInteger(Math.ceil(quantity)) || !Number.isFinite(total/quantity)) return {error:"invalid_offer"};
    offers.push({...o,quantity,total,landed_unit_cost:total/quantity});
  }
  return {item:a.item,unit:a.unit,currency:a.currency,offers:offers.sort((a,b)=>a.landed_unit_cost-b.landed_unit_cost)};
}

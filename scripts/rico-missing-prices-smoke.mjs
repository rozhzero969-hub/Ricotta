import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: () => '' } };
const { handleChat } = await import('../supabase/functions/api/assistant.ts');
const { runRrTool, RICO_RR_TOOLS } = await import('../supabase/functions/api/rico-tools.ts');
const { asksStockWithoutPrice } = await import('../supabase/functions/api/rico-stock-prices.ts');
const now = new Date();
const at = now.toISOString();
const today = at.slice(0, 10);
const item = (name, n) => ({ name, base:'g', count:{name:'kg',factor:1000}, stock:{'Main Storage':n} });
const line = (item, unit, unit_cost) => ({item, unit, unit_cost});
const rows = {
  app_rr_catalog: [{id:true,updated_at:at,data:{zones:['Main Storage'], titems:[
    item('Out with a Known Price',0), item('In Stock Without a Price',100), item('Out Without a Price',0),
    item('Purchase Unit Not Mapped',2), item('Paid in USD',1), item('Purchased on a Saved Receipt',77),
  ]}}],
  app_rr_invoices: [{entry_date:today, read_at:at, supplier_name:'Example Supplier', currency:'IQD', lines:[
    line('Out with a Known Price','kg',3500), line('Purchase Unit Not Mapped','mystery bag',30000),
  ]},{entry_date:today,read_at:at,supplier_name:'Example Importer',currency:'USD',rate:1500,lines:[line('Paid in USD','kg',3)]}],
  app_rr_receipts:[{status:'saved',saved_at:at,currency:'IQD',lines:[
    {item:'Purchased on a Saved Receipt',unit:'kg',qty:1,cost:2500},
  ]}],
};
let calls = [], oldFetch = globalThis.fetch, fail = false;
globalThis.fetch = () => { throw Error('A deterministic Stock answer must not contact an AI provider.'); };
const db = {
  rpc() { throw Error('The Stock answer blocks all RPCs, including AI quota.'); },
  from(table) {
    calls.push(table);
    let f = [], limit = Infinity;
    const result = () => fail && table === 'app_rr_invoices' ? { data:null,error:{message:'offline'} } :
      { data: (rows[table] || []).filter(r => f.every(fn => fn(r))).slice(0,limit), error: null };
    const q = {
      select() { return q; }, order() { return q; }, limit(n) { limit = n; return q; },
      eq(k,v) { f.push(r=>r[k]===v); return q; }, gte(k,v) { f.push(r=>r[k]>=v); return q; },
      maybeSingle() { const r=result();return Promise.resolve({...r,data:r.data?.[0] || null}); },
      then(res,rej) { return Promise.resolve(result()).then(res,rej); },
    };
    return q;
  },
};
const prompt = 'Which items have no price yet?';
const session = (account, roles=[]) => ({id:'fixture',account,roles,deviceId:null});
const chat = async (s, content=prompt, lang='en') => {
  const res = await handleChat(db,s,{messages:[{role:'user',content}],lang},{},new AbortController().signal);
  assert.equal(res.status,200);
  return (await res.text()).trim().split('\n').map(s=>JSON.parse(s));
};
try {
  assert.equal(asksStockWithoutPrice(prompt), true);
  assert.equal(asksStockWithoutPrice("Which stock items don't have a last purchase price?"), true);
  assert.equal(asksStockWithoutPrice('List stock items without a price'), true);
  assert.equal(asksStockWithoutPrice('ما هي المواد التي ليس لها سعر بعد؟'), true);
  assert.equal(asksStockWithoutPrice('کام کاڵا هێشتا نرخیان نییە؟'), true);
  assert.equal(asksStockWithoutPrice('Set a price for items that have no price yet'), false);
  assert.ok(RICO_RR_TOOLS.some(t => t.name === 'stock_without_price'));

  const events = await chat(session('rozha'));
  assert.deepEqual(events.map(e=>e.type),['proposal','text','done']);
  assert.match(events[1].text,/3 items without a usable last purchase price\. 2 currently have stock/);
  assert.deepEqual(events[0].proposal.rows, [
    {item:'In Stock Without a Price',empty:false,reason:'missing'},
    {item:'Purchase Unit Not Mapped',empty:false,reason:'unit'},
    {item:'Out Without a Price',empty:true,reason:'missing'},
  ], 'Known prices, including zero-quantity items and USD invoices, must not appear as missing');

  assert.deepEqual((await chat(session('yunis',['transfers']))).map(e=>e.type), ['proposal','text','done']);
  assert.deepEqual((await chat(session('yunis',['receipts']))).map(e=>e.type), ['proposal','text','done']);
  calls = [];
  const denied = await chat(session('ahmad',['recipes']));
  assert.deepEqual(denied.map(e=>e.type),['text','done']);
  assert.match(denied[0].text,/Stock isn't available/);
  assert.deepEqual(calls,[], 'No Stock reads happen for a person without that access');
  const filtered = await runRrTool(db,{ can:{ receipts:true } },'stock_without_price',{in_stock_only:true},()=>{});
  assert.equal(filtered.found,2);
  assert.equal(filtered.with_stock_in_main,2);

  fail = true;
  const unavailable = await chat(session('rozha'));
  assert.deepEqual(unavailable.map(e=>e.type),['text','done']);
  assert.match(unavailable[0].text,/couldn't load stock or purchase prices/);
  fail = false;
  rows.app_rr_catalog[0].data.titems = [item('Out with a Known Price',0)];
  const allPriced = await chat(session('rozha'));
  assert.deepEqual(allPriced.map(e=>e.type),['text','done']);
  assert.match(allPriced[0].text,/Every item/);
  delete rows.app_rr_catalog[0].updated_at;
  rows.app_rr_catalog[0].data.titems = [];
  const empty = await chat(session('rozha'));
  assert.deepEqual(empty.map(e=>e.type),['text','done']);
  assert.match(empty[0].text,/hasn't read Stock/);
} finally { globalThis.fetch = oldFetch; }
console.log('Ricotta Assistant missing purchase price: deterministic chat routing, Stock parity, no reads without access, and explicit data failure passed.');


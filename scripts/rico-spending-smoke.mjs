// Synthetic invoices and receipts only. Never contacts Ricotta Restaurant.
import assert from 'node:assert/strict';
import { spendingSummary } from '../supabase/functions/api/rico-tools.ts';
import { spendingSource, spendingWindow } from '../supabase/functions/api/rico-spending.ts';

const today = '2026-12-03';
const read = async () => ({ receipts: 0 });
function fixture(tables = {}, breakTable = '') {
  const accessed = [];
  return { accessed, from(table) {
    accessed.push(table);
    const filters = [];
    let limit;
    const q = {
      select: () => q, order: () => q, limit(n) {limit=n;return q;},
      gte(k,v) {filters.push(r=>r[k]>=v);return q;}, lte(k,v) {filters.push(r=>r[k]<=v);return q;},
      eq(k,v) {filters.push(r=>r[k]===v);return q;},
      then(ok, err) {
        return Promise.resolve(table === breakTable ? {data:null,error:new Error('fixture read failed')}
          : { data:(tables[table] || []).filter(r=>filters.every(f=>f(r))).slice(0,limit), error:null }).then(ok,err);
      },
    };
    return q;
  }};
}
const w = (latestReceiptRequest = '') => ({account:'rozha', can:{receipts:true}, latestReceiptRequest});
const inv = (id,date,supplier,total,paid=true) => ({id,entry_date:date,supplier_name:supplier,invoice_number:'fixture-'+id,currency:'IQD',total,
  delivery_fee:0,paid,line_count:1,lines:[{item:'Sample flour',unit:'kg',qty:1,line_total:total,unit_cost:total}]});
const handmade = (id,day,iqd) => ({id,status:'saved',saved_at:day+'T14:00:00Z',supplier:'Fixture Supplies',invoice:'fixture-'+id,
  currency:'IQD',delivery:0,mode:'real',lines:[{item:'Sample flour',unit:'kg',qty:1,cost:iqd}],total:iqd});
const invoices = [
  inv('a','2026-11-02','Fixture Supplies',410,true),
  inv('b','2026-11-17','Fixture Supplies',90,false),
  inv('c','2026-11-17','Other Fixture',150,true),
  inv('d','2026-12-02','Fixture Supplies',720,true),
];
const receipts = [handmade('a','2026-11-02',410)]; // Same purchase in both systems: never add them.
const send = (db, latest, params, onEvent, overrides={})=>spendingSummary(db,w(latest),params,onEvent,{today,read,...overrides});

assert.equal(spendingSource('how much did we spend?', 'orders'),'restaurant');
assert.equal(spendingSource('how much in Ricotta Orders?', 'restaurant'),'orders');
assert.equal(spendingSource('how much in the POS?', 'orders'),'restaurant');
assert.equal(spendingSource('check Ricotta Restaurant, not the Orders app', 'orders'),'restaurant');
assert.equal(spendingSource('compare POS invoices and Orders app receipts',undefined),null);
assert.deepEqual(spendingWindow({period:'month'},'how much did we spend last month?',today),{from:'2026-11-01',to:'2026-11-30',months:['2026-11']});

const db = fixture({app_rr_invoices:invoices,app_rr_receipts:receipts});
const cards = [];
const pos = await send(db,'How much did we spend last month?',{period:'month',source:'orders'},e=>cards.push(e));
assert.equal(pos.source,'restaurant'); assert.equal(pos.total_IQD,650);
assert.equal(pos.period,'2026-11-01 to 2026-11-30');
assert.equal(pos.unpaid,1); assert.match(pos.note,/not a payments ledger/);
assert.ok(db.accessed.every(x=>x==='app_rr_invoices'||x==='app_rr_invoice_months'),'never reads the Orders ledger to calculate POS spending');
assert.equal(cards[0].proposal.source,'restaurant');
assert.match(cards[0].proposal.period,/Ricotta Restaurant invoices/);
const exact = await send(db,'What did we spend in the POS on 17 November 2026?',{period:'month',supplier:'Fixture Supplies',by:'item'},()=>{});
assert.equal(exact.total_IQD,90);
assert.equal(exact.by_item[0].item,'Sample flour');

const ordersDb = fixture({app_rr_invoices:invoices,app_rr_receipts:receipts});
const orders = await send(ordersDb,'How much in the Orders app last month?',{period:'month',source:'restaurant'},e=>cards.push(e));
assert.equal(orders.source,'orders'); assert.equal(orders.total_IQD,410);
assert.deepEqual(ordersDb.accessed,['app_rr_receipts']);
assert.match(cards[1].proposal.period,/Ricotta Orders saved receipts/);

const emptyOrders = await send(fixture({app_rr_invoices:invoices}),'only manual receipts last month',{period:'month'},()=>assert.fail('nothing to render'));
assert.equal(emptyOrders.receipts,0);assert.equal(emptyOrders.total_IQD,undefined);
assert.match(emptyOrders.note,/never say total restaurant spending was zero/);
const emptyPos = await send(fixture(), 'How much did we spend last month?', {period:'month'},()=>assert.fail('nothing to render'));
assert.equal(emptyPos.receipts,0); assert.equal(emptyPos.total_IQD,undefined);
assert.match(emptyPos.note,/not proof no purchases/);

const posFailed = await send(fixture({app_rr_receipts:receipts},'app_rr_invoices'),'How much did we spend last month?',{period:'month'},()=>{});
assert.equal(posFailed.error,'source_unavailable'); assert.equal(posFailed.total_IQD,undefined);
const partial = await send(fixture({app_rr_invoices:invoices}), 'POS invoice spending from 2026-10-25 through 2026-11-05',
  {period:'custom',from:'2026-11-01'},()=>{}, {read:async()=>({error:'timeout'})});
assert.deepEqual(partial.months_unavailable,['2026-10']); assert.equal(partial.receipts,undefined);
const unmatched = await send(db,'POS spending last month',{period:'month',supplier:'Missing Fixture'},()=>{});
assert.equal(unmatched.error,'supplier_not_verified'); assert.equal(unmatched.total_IQD,undefined);
const noAccess = fixture();
assert.equal((await spendingSummary(noAccess,{can:{receipts:false}},{source:'restaurant'})).error,'no_access');
assert.equal(noAccess.accessed.length,0);

console.log('Ricotta Assistant spending source PASS: POS default, explicit Orders, exact periods, no overlap, no false empty or partial totals, supplier and access scope.');

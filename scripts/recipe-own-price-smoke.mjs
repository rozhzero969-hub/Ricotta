// Own-price recipe items (2026-12-08): what we pay and how it comes, worked out per gram, ml or piece.
import assert from 'node:assert/strict';
import '../supabase/functions/_shared/search.js';
import '../supabase/functions/_shared/transfers.js';
import '../supabase/functions/_shared/recipe-cost.js';
const C = globalThis.RicottaRecipeCost;
const m = {b:'carton', bp:30000, n:24, c:'piece', s:20, k:'g'};
assert.equal(C.manualUnitPrice(m, 'carton'), 30000);
assert.equal(C.manualUnitPrice(m, 'piece'), 1250);
assert.equal(C.manualUnitPrice(m, 'g'), 62.5);
assert.equal(C.manualUnitPrice(m, 'kg'), 62500);
assert.equal(C.manualUnitPrice(m, 'ml'), null);
assert.equal(C.manualUnitPrice(m, 'ml', 1.03), 62.5 * 1.03);
// Bought by the kilo: grams work without anything else.
assert.equal(C.manualUnitPrice({b:'kg', bp:8000}, 'g'), 8);
// A litre carton of milk counted in litres.
assert.equal(C.manualUnitPrice({b:'carton', bp:12000, n:12, c:'l'}, 'ml'), 1);
// Saved and read back from the item's category text.
const text = C.extrasText({manual:m, allergy:'d'});
assert.ok(text.length <= 300 && text.startsWith('x:'));
const back = C.extras({category:text});
assert.deepEqual(back.manual, m);
assert.equal(back.allergy, 'd');
assert.equal(C.extras({category:C.extrasText({manual:{b:'', bp:5}})}).manual, undefined);
// A recipe line uses it.
const ctx = C.context({ingredients:[{id:'i1', name:'Oat milk', stock_item:null, unit:'u-g', category:text}], titems:[], units:[{id:'u-g', en:'g'}, {id:'u-p', en:'piece'}, {id:'u-ml', en:'ml'}], invoices:[]});
const ok = C.lineCost({ingredient:'i1', qty:40, unit:'u-g'}, ctx);
assert.equal(ok.status, 'ok'); assert.equal(ok.cost, 2500); assert.ok(ok.manual && ok.byHand);
assert.equal(C.lineCost({ingredient:'i1', qty:2, unit:'u-p'}, ctx).cost, 2500);
assert.equal(C.lineCost({ingredient:'i1', qty:2, unit:'u-ml'}, ctx).status, 'unit');
assert.equal(C.lineCost({ingredient:'i1', qty:0, unit:'u-g'}, ctx).status, 'amount');
// A free item is still free.
const free = C.context({ingredients:[{id:'w', name:'Water', stock_item:null, unit:'u-ml', category:''}], titems:[], units:[{id:'u-ml', en:'ml'}], invoices:[]});
assert.equal(C.lineCost({ingredient:'w', qty:200, unit:'u-ml'}, free).free, true);
console.log('Own price PASS: carton, piece, gram and kilo prices from what we pay, ml only with a weight per ml, saved and read back, used in recipe lines, free items unchanged');

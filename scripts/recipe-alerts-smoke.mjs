// Recipe alerts (supabase/functions/api/recipe-alerts.ts): an ingredient never linked to a stock item has
// no link to lose, so it never makes a "stock item gone" alert; a linked one whose stock item left
// Ricotta Restaurant does.
import assert from 'node:assert/strict';
import '../supabase/functions/_shared/recipe-cost.js';
import { alertInputs } from '../supabase/functions/api/recipe-alerts.ts';

const titems = [{ name: 'Milk', base: 'مل', stock: { 'Main Storage': 5000 } }];
const book = {
  recipes: [], titems, lowNames: new Set(),
  ingredients: [{ id: 'ice', stock_item: null }, { id: 'water', stock_item: '' }, { id: 'milk', stock_item: 'Milk' }, { id: 'old', stock_item: 'Old Syrup' }],
  ctx: { price: () => null, titem: (n) => titems.find((t) => t.name === n) ?? null },
};
const links = alertInputs(book).filter((x) => x.k.startsWith('link:'));
assert.deepEqual(links, [{ k: 'link:milk', v: 'ok' }, { k: 'link:old', v: 'gone' }], 'unlinked ingredients are left out');
assert.deepEqual(alertInputs({ ...book, titems: [] }).filter((x) => x.k.startsWith('link:')), [], 'no lists read yet: no link checks');
console.log('Recipe alerts PASS: only linked ingredients can lose their stock item');

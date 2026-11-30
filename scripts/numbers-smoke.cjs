/* The shared number box formatter (numbers.js): thousands commas while typing, the cursor kept after the
   same digit, Arabic and Kurdish digits, decimals only where allowed, pasted text, and numbers read
   back without their commas. Run: node scripts/numbers-smoke.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const listeners={};
const ctx={document:{activeElement:null,addEventListener:(type,f)=>{listeners[type]=f;}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('numbers.js','utf8')+';globalThis.N={numType,numGroup,numShow,numRead,numLatin,NUM_MODES};',ctx);
const {numType,numGroup,numShow,numRead}=ctx.N;
// A box with a cursor. type() puts text at the cursor as a keyboard or a paste would, and runs the
// app's own beforeinput / input listeners (so the box is tidied as in the browser).
function box(value='',mode='int',places){
  const el={value,selectionStart:value.length,dataset:{num:mode,...(places?{numPlaces:String(places)}:{})},matches:s=>s==='input[data-num]',
    setSelectionRange(a){this.selectionStart=a;}};
  ctx.document.activeElement=el;return el;
}
function type(el,text,at=el.selectionStart,del=0){
  listeners.beforeinput({target:el});
  el.value=el.value.slice(0,at)+text+el.value.slice(at+del);el.selectionStart=at+text.length;
  listeners.input({target:el,isComposing:false});
  return el;
}
const keys=(el,text)=>{for(const ch of text) type(el,ch);return el;};

// IQD: commas from 1,000 up as each digit is typed.
{ const el=keys(box(),'10000'); assert.equal(el.value,'10,000'); assert.equal(numRead(el.value),10000); assert.equal(el.selectionStart,6); }
{ const el=keys(box(),'1000000'); assert.equal(el.value,'1,000,000'); }
{ const el=keys(box(),'999'); assert.equal(el.value,'999','no comma below 1,000'); }
// A whole-number box takes no point and no letters.
{ const el=keys(box(),'12.5x'); assert.equal(el.value,'125'); }
// Dollars: commas only from 1,000, decimals kept as typed.
{ const el=keys(box('','money'),'2500.75'); assert.equal(el.value,'2,500.75'); assert.equal(numRead(el.value),2500.75); }
{ const el=keys(box('','money'),'12.50'); assert.equal(el.value,'12.50','the 0 typed after the point stays'); }
{ const el=keys(box('','money'),'12.'); assert.equal(el.value,'12.'); }
{ const el=keys(box('','money',2),'1.2345'); assert.equal(el.value,'1.23','no more places than the box allows'); }
{ const el=keys(box('','money'),'1.2.3'); assert.equal(el.value,'1.23','one point only'); }
// The cursor stays after the same digit when a comma appears or goes before it.
{ const el=box('1,000');type(el,'5',1);assert.equal(el.value,'15,000');assert.equal(el.selectionStart,2,'after the 5'); }
{ const el=box('100');type(el,'9',0);assert.equal(el.value,'9,100');assert.equal(el.selectionStart,1,'after the 9, before the comma'); }
{ const el=box('10,000');type(el,'',1,1);assert.equal(el.value,'1,000');assert.equal(el.selectionStart,1,'deleting the 0 after the 1'); }
{ const el=box('1,000');type(el,'',2,1);assert.equal(el.value,'100');assert.equal(el.selectionStart,1); }
// Arabic and Kurdish digits and the Arabic decimal sign.
{ const el=keys(box(),'١٢٣٤٥'); assert.equal(el.value,'12,345'); }
{ const el=keys(box(),'۱۲۳۴۵'); assert.equal(el.value,'12,345'); }
{ const el=keys(box('','money'),'٢٥٠٠٫٧٥'); assert.equal(el.value,'2,500.75'); }
// Paste: a whole number at once, with or without its commas.
{ const el=type(box(),'1500000'); assert.equal(el.value,'1,500,000'); assert.equal(el.selectionStart,9); }
{ const el=type(box(),'1,500,000'); assert.equal(el.value,'1,500,000'); }
{ const el=type(box(),'٤٬٥٠٠'); assert.equal(el.value,'4,500'); }
{ const el=type(box('','money'),' 2,500.75 USD'); assert.equal(el.value,'2,500.75'); }
// Amounts (recipes, stock levels): a typed comma is the decimal point.
{ const el=keys(box('','amount'),'0,125'); assert.equal(el.value,'0.125'); assert.equal(numRead(el.value),0.125); }
{ const el=type(box('','amount'),'2,5'); assert.equal(el.value,'2.5'); }
{ const el=keys(box('','amount'),'1500'); assert.equal(el.value,'1,500','big amounts still group'); }
{ const el=box('1,500','amount');type(el,'',4,1);assert.equal(el.value,'150','the box\'s own comma is not a point'); }
// Receipt quantities: 2,5 is two and a half, a pasted 1,480 stays one thousand four hundred and eighty.
{ const el=type(box('','qty'),'2,5'); assert.equal(el.value,'2.5'); }
{ const el=type(box('','qty'),'1,480'); assert.equal(el.value,'1,480'); assert.equal(numRead(el.value),1480); }
{ const el=keys(box('','qty'),'12,'); assert.equal(el.value,'12.'); }
// Numbers shown in a box, and read back.
assert.equal(numShow(1000000),'1,000,000');assert.equal(numShow(1500),'1,500');assert.equal(numShow(38578.5),'38,578.5');
assert.equal(numShow(null),'');assert.equal(numShow(''),'');assert.equal(numShow(Number.NaN),'');assert.equal(numShow(0.125),'0.125');
assert.equal(numGroup('1234567.891'),'1,234,567.891');
assert.equal(numRead(''),null);assert.ok(Number.isNaN(numRead('.')));assert.ok(Number.isNaN(numRead('abc')));assert.equal(numRead('١٬٢٣٤'),1234);
// Wired into every money and amount box, and kept away from IDs, PINs and percents.
const src=f=>fs.readFileSync(f,'utf8');
for(const [file,needles] of [['kitchen.js',['id="fxUsd" inputmode="decimal" autocomplete="off" data-num="money"','id="fxIqd" inputmode="numeric" autocomplete="off" data-num="int"']],
  ['recipes.js',['data-num="amount" data-rc-qty','id="rcPrice" type="text" inputmode="numeric" autocomplete="off" dir="ltr" data-num="int"']],
  ['app.js',['data-num="amount" data-low-level']],['receipts.js',["field('rrLimJump', t('rrLimJump'), L.priceJump, false)"]]])
  for(const n of needles) assert.ok(src(file).includes(n),file+': '+n);
assert.ok(!/id="rrInvoice"[^>]*data-num/.test(src('receipts.js')),'invoice numbers are not grouped');
for(const f of ['app.js','admin.js']) assert.ok(!/type="password"[^>]*data-num/.test(src(f)),f+': PINs are not grouped');
const html=src('index.html');assert.ok(html.indexOf('numbers.js')>html.indexOf('i18n.js')&&html.indexOf('numbers.js')<html.indexOf('receipts.js'),'numbers.js loads before the screens');
console.log('number formatter ok');

/* Number boxes: one way to type money and amounts everywhere in the app.
   - Thousands get commas while typing (10,000 IQD; $2,500.75), with the cursor kept after the same digit.
   - Arabic (٠-٩) and Kurdish (۰-۹) digits and the Arabic decimal sign ٫ become 0-9 and a point.
   - Decimals only where the box allows them, with no more than its places.
   - The commas are only shown: numRead and the number each box hands back never contain them.
   A box opts in with data-num (formatted before its own input handler runs):
     data-num="int"     whole numbers: IQD, limits, rates            (a typed comma is a thousands comma)
     data-num="money"   with decimals: dollars, the dollar rate      (a typed comma is a thousands comma)
     data-num="amount"  amounts in a recipe or a stock level         (a typed comma is the decimal point: 0,125)
     data-num="qty"     amounts on a receipt                         (2,5 is two and a half; 1,480 stays 1480)
   data-num-places sets the decimal places (3 unless given). PINs, invoice numbers and percents never opt in. */
const NUM_MODES = {int:{dec:false, comma:'group'}, money:{dec:true, comma:'group'}, amount:{dec:true, comma:'dot'}, qty:{dec:true, comma:'qty'}};
function numLatin(s){
  return String(s ?? '').replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6f0)
    .replace(/٫/g, '.').replace(/[‎‏؜]/g, '');
}
/* 1234567.5 -> "1,234,567.5"; the part after the point is left as it is. */
function numGroup(v){
  const s = String(v), i = s.indexOf('.'), whole = i < 0 ? s : s.slice(0, i);
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (i < 0 ? '' : s.slice(i));
}
/* A kept number as a box shows it: '' for nothing, commas for thousands, never "1e+21" or NaN. */
function numShow(v){
  if(v == null || v === '') return '';
  const n = Number(String(v).replace(/,/g, ''));
  if(!Number.isFinite(n)) return '';
  const s = typeof v === 'string' ? String(v).replace(/,/g, '') : /e/i.test(String(n)) ? n.toFixed(3).replace(/\.?0+$/, '') : String(n);
  return numGroup(s);
}
/* What a box holds, as a number: null when empty, NaN when it can't be read. Commas are thousands. */
function numRead(text){
  const s = numLatin(text).replace(/[,٬،\s]/g, '');
  if(s === '') return null;
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}
const numBefore = new WeakMap();   // each box's text just before the latest change (from beforeinput)
/* Tidies the box as it is typed in and returns its number (null when empty, NaN for a lone point).
   opts: {dec, places, comma: 'group' | 'dot' | 'qty', commas (false: no thousands commas shown)}. */
function numType(el, opts = {}){
  const dec = !!opts.dec, places = opts.places ?? 3, comma = opts.comma || 'group', commas = opts.commas !== false;
  let raw = String(el.value);
  const at = el.selectionStart ?? raw.length;
  // A comma just typed or pasted into an amount is its decimal point (0,125 kg; 2,5 kilos). Only the new
  // text counts: the commas the box put in itself stay thousands commas.
  if(dec && comma !== 'group'){
    const prev = numBefore.get(el) ?? '';
    let p = 0; while(p < prev.length && p < raw.length && prev[p] === raw[p]) p++;
    let s = 0; while(s < prev.length - p && s < raw.length - p && prev[prev.length - 1 - s] === raw[raw.length - 1 - s]) s++;
    const end = raw.length - s, added = numLatin(raw.slice(p, end));
    const thousands = comma === 'qty' ? /^\d{1,3}([,٬،]\d{3})+(\.\d*)?$/.test(added) : false;
    if(!thousands && /[,،]|٬(?!\d{3})/.test(added) && !numLatin(raw.slice(0, p) + added + raw.slice(end)).includes('.')){
      // Only the first comma becomes the point; any others in the pasted text go.
      let done = false;
      const fixed = raw.slice(p, end).replace(comma === 'qty' ? /[,،٬]/g : /[,،]|٬(?!\d{3})/g, c=>done ? c : (done = true, '.'));
      raw = raw.slice(0, p) + fixed + raw.slice(end);
    }
  }
  const clean = x=> numLatin(x).replace(dec ? /[^\d.]/g : /\D/g, '');
  const tidy = x=>{ const i = x.indexOf('.'); return i < 0 ? x : x.slice(0, i + 1) + x.slice(i + 1).replace(/\./g, '').slice(0, places); };
  const v = tidy(clean(raw)), shown = commas ? numGroup(v) : v;
  if(shown !== el.value){
    // The cursor stays after the same digit (or point) as before.
    const keep = tidy(clean(raw.slice(0, at))).length;
    el.value = shown;
    let pos = 0, n = 0;
    while(pos < shown.length && n < keep){ if(/[\d.]/.test(shown[pos])) n++; pos++; }
    try{ if(typeof document !== 'undefined' && document.activeElement === el) el.setSelectionRange(pos, pos); }catch(_){}
  }
  numBefore.set(el, el.value);
  return v === '' ? null : Number(v);
}
const numOpts = el=>({...(NUM_MODES[el.dataset.num] || NUM_MODES.int), ...(el.dataset.numPlaces ? {places:Number(el.dataset.numPlaces)} : {})});
/* data-plain-num: a number that is sent as it was typed. Kurdish and Arabic digits and a comma become 2.5. */
function numPlain(el){ const v = numLatin(el.value).replace(/[٫,]/g, '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'); if(v !== el.value) el.value = v; }
if(typeof document !== 'undefined'){
  document.addEventListener('beforeinput', e=>{ if(e.target?.matches?.('input[data-num]')) numBefore.set(e.target, e.target.value); }, true);
  // Capture: the box is tidied before its own input handler reads it.
  document.addEventListener('input', e=>{ const el = e.target; if(e.isComposing) return; if(el?.matches?.('input[data-num]')) numType(el, numOpts(el)); else if(el?.matches?.('input[data-plain-num]')) numPlain(el); }, true);
  // A finished composition (some Arabic keyboards) is tidied too.
  document.addEventListener('compositionend', e=>{ const el = e.target; if(el?.matches?.('input[data-num]')) numType(el, numOpts(el)); }, true);
}

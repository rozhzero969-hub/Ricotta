/* Recipes: the minibar's recipe book (Ahmad's tabs).
   Two bottom tabs: Recipes, and Items (the app's views 'recipes' and 'recipeItems'). Ahmad adds each item
   once, linked to a stock item in Ricotta Restaurant; Items shows its last price paid in plain sizes
   (2,250 IQD / kg), A to Z. A recipe is its name, a category from a prepared list (Cakes, Smoothies...:
   made or renamed by asking Rico, never typed here), its menu price, its items with amounts,
   steps and notes. Recipes are listed by category, A to Z, each with its first photo.
   They look like the rest of the app: grouped white cards, hairline rows, the app's own buttons.
   Its cost works itself out from the last price paid for each stock item (_shared/recipe-cost.js, the
   same rules the API uses for the alerts), rounded to the nearest 250 IQD. A recipe with an item that has
   no price yet shows no cost at all, and says which one.
   Hold a recipe or an item (right-click on a computer) for its menu: edit or delete. Photos: tap or hold
   one to view it. Photo options open on hold or right-click (the first photo is the cover).
   Saves carry a version, so one phone can't overwrite another one's edits. Nothing here changes stock. */

/* Recipe photos stay on this device. The server hands out photo links that expire after 15 minutes, so
   the browser could never keep them and every visit downloaded every photo again. Each photo's file name
   never changes (a new upload is a new name), so it is downloaded once, kept in this device's storage
   (IndexedDB, works in the Mac app and offline too) and shown from there from then on. */
const recipePhotoCache = {mem:new Map(), pending:new Set(), db:null, ready:null};
function rpKey(url){
  try{ const p = new URL(url).pathname; const at = p.indexOf('/storage/v1/object/sign/recipe-photos/'); return at < 0 ? null : p.slice(at + 38); }catch(_){ return null; }
}
function rpDb(){
  return recipePhotoCache.db ||= new Promise(done=>{
    try{ const q = indexedDB.open('ricotta-photos', 1); q.onupgradeneeded = ()=>q.result.createObjectStore('p'); q.onsuccess = ()=>done(q.result); q.onerror = q.onblocked = ()=>done(null); }
    catch(_){ done(null); }
  });
}
/* Everything kept, read once before the first draw so photos never start from the network. */
function rpLoadAll(){
  return recipePhotoCache.ready ||= (async()=>{
    const db = await rpDb();
    if(!db) return;
    await new Promise(done=>{
      try{
        const req = db.transaction('p').objectStore('p').openCursor();
        req.onsuccess = ()=>{ const c = req.result; if(!c) return done(); if(c.value instanceof Blob && !recipePhotoCache.mem.has(c.key)) recipePhotoCache.mem.set(c.key, URL.createObjectURL(c.value)); c.continue(); };
        req.onerror = ()=>done();
      }catch(_){ done(); }
    });
  })();
}
async function rpFetch(url, key){
  if(recipePhotoCache.pending.has(key)) return;
  recipePhotoCache.pending.add(key);
  try{
    const r = await fetch(url);
    if(!r.ok) return;
    const blob = await r.blob();
    if(!/^image\//.test(blob.type)) return;
    if(!recipePhotoCache.mem.has(key)) recipePhotoCache.mem.set(key, URL.createObjectURL(blob));
    const db = await rpDb();
    if(db) try{ db.transaction('p', 'readwrite').objectStore('p').put(blob, key); }catch(_){}
  }catch(_){}
  finally{ recipePhotoCache.pending.delete(key); }
}
/* The kept copy when there is one; otherwise the link, and the photo is saved for next time. */
function photoSrc(url){
  const key = url && rpKey(url);
  if(!key) return url || '';
  const kept = recipePhotoCache.mem.get(key);
  if(kept) return kept;
  rpFetch(url, key);
  return url;
}
/* Every recipe's cover is saved as soon as the list arrives, not only the ones scrolled to. */
function rpWarm(urls){ for(const u of urls){ const key = u && rpKey(u); if(key && !recipePhotoCache.mem.has(key)) rpFetch(u, key); } }
// The banner's photo colours were kept on the device before photos filled the banner (until 2026-11-26).
try{ localStorage.removeItem('ricottaOrders:rcTones'); }catch{ /* storage blocked */ }
const recipeBook = {account:null, data:null, raw:null, loadedAt:0, ctx:null, stockBy:null, loading:false, error:false, page:'list', id:null,
  editing:null, dirty:false, saving:false, saveJob:null, prices:null, pricesBusy:false, pricesPoll:null, timer:null, query:'', ingQuery:'',
  group:'', photos:null, fresh:new Set(), gen:0};
const rt = k=>t('recipe_' + k);
const RC = ()=>globalThis.RicottaRecipeCost;

/* A new session (sign out, another account, or the same one signing in again) starts clean: gen goes up,
   so any answer still on its way from the session before is ignored (recipeStale). */
function recipeReset(){
  clearTimeout(recipeBook.timer);
  clearTimeout(recipeBook.pricesPoll);
  Object.assign(recipeBook, {account:state.account, data:null, raw:null, loadedAt:0, ctx:null, stockBy:null, loading:false, error:false, page:'list', id:null,
    editing:null, dirty:false, saving:false, saveJob:null, prices:null, pricesBusy:false, pricesPoll:null, timer:null, query:'', ingQuery:'', group:'', photos:null,
    fresh:new Set(), gen:recipeBook.gen + 1});
}
const recipeSession = ()=>({gen:recipeBook.gen, account:state.account});
const recipeStale = s=>s.gen !== recipeBook.gen || s.account !== state.account;
const recipeOnScreen = ()=>state.view === 'recipes' || state.view === 'recipeItems';
async function recipeLoad(){
  if(recipeBook.account !== state.account) recipeReset();
  if(recipeBook.loading) return;
  recipeBook.loading = true;
  // With no connection, the copy this phone kept (offline.js), with its changes not sent yet laid over it.
  const session = recipeSession(), [r] = await Promise.all([apiCached('recipes'), rpLoadAll()]);
  if(recipeStale(session)) return;
  recipeBook.loading = false;
  recipeBook.error = !r.ok && !recipeBook.data;
  recipeBook.loadedAt = Date.now();
  if(r.ok) offlineRead('recipes', r.cachedAt || Date.now(), !!r.cachedAt);
  // A quiet reload that brings nothing new leaves the page alone (a hold or a scroll is not interrupted).
  // Photo links get a new token on every read: that alone is not a change.
  const raw = r.ok ? JSON.stringify(r.data).replace(/\?token=[^"]*/g, '') + '|' + recipeQueuedMark() : null, same = r.ok && !!recipeBook.data && raw === recipeBook.raw;
  if(r.ok && !same){ recipeBook.raw = raw; recipeBook.data = {...r.data, categories:Array.isArray(r.data.categories) ? r.data.categories : []}; recipeLogPrices(r.data.prices); recipeDailyPrices(recipeBook.data); recipeOverlay(recipeBook.data); recipeBook.ctx = null; recipeBook.stockBy = null; rpWarm(Object.values(recipeBook.data.covers || {})); }
  if(same) return;
  if(r.ok && !recipeBook.prices) recipePricesLoad();
  // While a recipe is being written the page is not drawn again (that would take the cursor away):
  // the new costs show as soon as it is saved or left.
  if(recipeOnScreen() && !recipeBook.editing) render();
  else if(r.ok && recipeOnScreen()) recipeRefreshCategories();
}

/* Prices change once a day (Rozh, 2026-12-07): the prices this phone took are kept for 24 hours, so a
   cost doesn't move while Ahmad is showing a recipe. Check prices now takes them again at once. A stock
   item that wasn't in the kept prices (an item linked today) takes its price straight away. */
const RECIPE_PRICE_DAY = 86_400_000;
function recipeDailyPrices(data){
  const kept = lget('rcPriceDay'), now = Date.now(), fresh = data.prices || {};
  if(recipeBook.pricesForce || !kept?.prices || kept.account !== state.account || !(now - kept.at < RECIPE_PRICE_DAY) || kept.at > now){
    recipeBook.pricesForce = false;
    lset('rcPriceDay', {account:state.account, at:now, prices:fresh});
    data.pricesDay = now;
    return;
  }
  const added = Object.keys(fresh).filter(k=>!(k in kept.prices));
  data.prices = {...fresh, ...kept.prices};
  if(added.length){ for(const k of added) kept.prices[k] = fresh[k]; lset('rcPriceDay', kept); }
  data.pricesDay = kept.at;
}
/* Prices from today, 6:02 AM (or yesterday). */
function recipePricesWhen(at){
  if(!at) return '';
  const day = d=>formatIraqDateTime(d, {year:'numeric', month:'2-digit', day:'2-digit'});
  const time = formatIraqDateTime(at, {hour:'numeric', minute:'2-digit'});
  const today = day(new Date()) === day(new Date(at));
  return rt(today ? 'pricesToday' : 'pricesYesterday')(recipeLtr(time));
}

/* ---------- Costs, from the same rules as the API ---------- */
function recipeCtx(){
  const d = recipeBook.data;
  return recipeBook.ctx ||= RC().context({ingredients:d.ingredients, titems:d.stock, units:d.units, prices:d.prices, catalog:d.stock.length > 0});
}
/* A saved recipe's cost is worked out once per load (the list and its search reuse it); the recipe
   being written changes as it is typed, so it is always worked out again. */
let recipeCostCache = {ctx:null, map:new WeakMap()};
function recipeCostOf(r){
  const ctx = recipeCtx(), min = recipeBook.data.marginMin ?? RC().MARGIN_MIN;
  if(recipeCostCache.ctx !== ctx) recipeCostCache = {ctx, map:new WeakMap()};
  if(r === recipeBook.editing) return RC().recipeCost(r, ctx, min);
  let c = recipeCostCache.map.get(r);
  if(!c){ c = RC().recipeCost(r, ctx, min); recipeCostCache.map.set(r, c); }
  return c;
}
const recipeIngredient = id=>recipeBook.data?.ingredients.find(x=>x.id === id);
const recipeCurrent = ()=>recipeBook.data?.recipes.find(x=>x.id === recipeBook.id);
function recipeStock(name){
  if(!recipeBook.stockBy) recipeBook.stockBy = new Map((recipeBook.data?.stock || []).map(s=>[s.name, s]));
  return recipeBook.stockBy.get(name) || null;
}
const recipeQty = n=>Number(Number(n).toFixed(3)).toLocaleString('en-US', {maximumFractionDigits:3});
const recipeUnit = id=>recipeCtx().unit(id) || '';
// Kept left to right inside Kurdish and Arabic text, so it reads 6,000 IQD and never IQD 6,000.
const recipeLtr = s=>'⁦' + s + '⁩';
/* A rounded amount (costs, prices, profit): 6,000 IQD. */
function recipeMoney(n){
  if(n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  return recipeLtr(Math.round(Number(n)).toLocaleString('en-US') + ' IQD');
}
/* An exact amount for the breakdown: small prices keep their decimals (0.45 IQD a gram). */
function recipeExact(n){
  if(n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  const v = Number(n), a = Math.abs(v);
  return recipeLtr(v.toLocaleString('en-US', {maximumFractionDigits:a < 10 ? 2 : a < 100 ? 1 : 0}) + ' IQD');
}
// 14 Nov (the year only when it is not this year).
const recipeDay = day=>day ? formatIraqDateTime(day + 'T12:00:00Z', {day:'numeric', month:'short', ...(day.slice(0, 4) === new Date().toISOString().slice(0, 4) ? {} : {year:'numeric'})}) : '';
/* An item's last price in plain sizes: [{text}] like "1 kg = 4,000 IQD", "1 g = 4 IQD". */
function recipeSizes(p){
  return RC().unitPrices(p).map(u=>rt('eq')(u.unit === 'other' ? u.name : rt('size')(u.unit), u.unit === 'kg' || u.unit === 'l' ? recipeMoney(u.amount) : recipeExact(u.amount)));
}
/* The short price for a row: "2,250 / kg". */
function recipePriceShort(p){
  const u = RC().unitPrices(p)[0];
  if(!u) return '';
  const size = u.unit === 'other' ? u.name : rt('size')(u.unit), n = Number(u.amount), a = Math.abs(n);
  return recipeLtr(n.toLocaleString('en-US', {maximumFractionDigits:a < 10 ? 2 : a < 100 ? 1 : 0})) + ' / ' + size;
}
/* A stock item's name the way Ricotta Restaurant writes it ("Almarai Milk - شیری ئەلمەراعی"): only the
   part in the app's language, so the same name never shows twice. */
function recipeStockName(name){
  const parts = String(name || '').split(' - ').map(x=>x.trim()).filter(Boolean);
  if(parts.length < 2) return String(name || '');
  const rtlPart = parts.find(x=>/[؀-ۿ]/.test(x)), latin = parts.find(x=>!/[؀-ۿ]/.test(x));
  return (state.lang === 'en' ? latin : rtlPart) || parts[0];
}
/* Why a line has no cost, in a few words. */
function recipeWhy(l){
  if(l.status === 'amount') return rt('whyAmount');
  if(l.status === 'link') return rt('whyLink');
  if(l.status === 'gone') return rt('whyGone');
  if(l.status === 'unit') return rt('whyUnit')(l.unit, l.base);
  if(l.status === 'buyUnit') return rt('whyBuyUnit')(l.boughtIn, l.base);
  return rt('whyPrice');
}
const recipeNoPrice = p=>!['amount', 'unit'].includes(p.status);
/* The plain note for a recipe without a cost: which item has no price yet, or needs its amount. */
function recipeMissingNote(c){
  if(!c.lines.length) return rt('noLinesNote');
  const names = list=>list.map(p=>recipeLtr(p.name || rt('missing')));
  const join = list=>list.length === 1 ? list[0] : rt('and')(list.slice(0, -1).join(rt('comma')), list.at(-1));
  const price = c.problems.filter(recipeNoPrice), amount = c.problems.filter(p=>p.status === 'amount'), unit = c.problems.filter(p=>p.status === 'unit');
  const out = [];
  if(price.length) out.push(rt('noPriceNote')(join(names(price.slice(0, 3))), price.length));
  if(amount.length) out.push(rt('noAmountNote')(join(names(amount.slice(0, 3)))));
  if(unit.length) out.push(rt('unitNote')(join(names(unit.slice(0, 3)))));
  return out.join(' ');
}
/* One short line on how a recipe stands: gray when all is well, amber or red when it needs a look. */
function recipeState(c){
  if(!c.lines.length) return {tone:'', text:rt('stEmpty')};
  if(!c.complete){
    const p = c.problems.find(recipeNoPrice) || c.problems[0];
    return {tone:'amber', text:recipeNoPrice(p) ? rt('stNoPrice')(recipeLtr(p.name || rt('missing')), c.problems.length - 1) : rt('stAmount')(recipeLtr(p.name || rt('missing')))};
  }
  if(c.state === 'loss') return {tone:'red', text:rt('stLoss')};
  if(c.state === 'low') return {tone:'amber', text:rt('stLow')(recipeLtr(c.margin + '%'))};
  if(c.state === 'ok') return {tone:'', text:rt('stProfit')(recipeLtr(c.margin + '%'))};
  return {tone:'', text:rt('stNoMenuPrice')};
}
function recipeLetter(name){ return ([...String(name || '').trim()][0] || '?').toLocaleUpperCase(); }
/* ---------- Categories: a prepared list (Rico adds and renames them; nobody types one here) ---------- */
const recipeCats = ()=>[...(recipeBook.data?.categories || [])].sort((a, b)=>a.name.localeCompare(b.name, state.lang));
const recipeCat = id=>id ? (recipeBook.data?.categories || []).find(c=>c.id === id) || null : null;
function recipePic(r, cls){
  const url = recipeBook.data.covers?.[r.id], letter = recipeLetter(r.name);
  return `<span class="rc-pic ${cls}${url ? ' has-image' : ''}" aria-hidden="true">${url ? `<img src="${esc(photoSrc(url))}" alt="" loading="lazy" decoding="async" draggable="false" data-letter="${esc(letter)}">` : `<b>${esc(letter)}</b>`}</span>`;
}
/* Out or low in Main Storage, as the app's small status label (the same as on Receipts and Admin). */
/* Numbers as people type them, with Arabic (٠-٩) and Kurdish (۰-۹) digits too. null when it is not a
   number above 0. Two kinds:
   - money (recipeNumber): a comma or ٬ groups thousands (4,500 and ٤٬٥٠٠ are 4500); ٫ or a point is
     the decimal point; a single comma not followed by three digits is a decimal point (2,5).
   - amounts (recipeAmount): a comma, a point or ٫ is always the decimal point (0,125 is an eighth of a
     kilo, never 125); only ٬ groups thousands. */
function recipeDigits(v){
  return String(v ?? '').trim().replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6f0)
    .replace(/[٫]/g, '.').replace(/[\s\u200e\u200f\u061c]/g, '');
}
function recipePositive(s){
  if(!/^\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function recipeNumber(v){
  let s = recipeDigits(v).replace(/[٬]/g, ',');
  if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ''); else s = s.replace(',', '.');
  return recipePositive(s);
}
function recipeAmount(v){
  let s = recipeDigits(v);
  if(/^\d{1,3}(٬\d{3})+([.,]\d+)?$/.test(s)) s = s.replace(/٬/g, '');
  return recipePositive(s.replace(',', '.'));
}

/* ---------- Saving ---------- */
function recipeNew(group = ''){
  recipeBook.editing = {id:crypto.randomUUID(), name:'', version:0, data:{category:group, price:null, currency:'IQD', lines:[], steps:[''], notes:''}};
  recipeBook.dirty = false;
  recipeShow();
}
function recipeEdit(r){
  const copy = structuredClone(r);
  const d = copy.data || {};
  copy.data = {category:d.category || '', price:d.price ?? null, currency:'IQD', lines:Array.isArray(d.lines) ? d.lines : [], steps:Array.isArray(d.steps) && d.steps.length ? d.steps : [''], notes:d.notes || ''};
  recipeBook.editing = copy;
  recipeBook.dirty = false;
  recipeShow();
}
/* Recipes and their pages are on the Recipes tab: a recipe opened from Items goes there. */
function recipeShow(){
  if(state.view !== 'recipes' && canOpen('recipes')){ goView('recipes'); return; }
  render();
  recipeTop();
}
// render() puts the old scroll back one frame later, so the move to the top runs again after it.
function recipeTop(){ const go = ()=>{ const box = typeof scrollBox === 'function' ? scrollBox() : null; box?.scrollTo?.({top:0}); document.getElementById('mainContent')?.scrollTo?.({top:0}); window.scrollTo({top:0}); }; go(); requestAnimationFrame(()=>requestAnimationFrame(go)); }
async function recipeSave(loud = false){
  if(recipeBook.saveJob){
    const session = recipeSession(), ok = await recipeBook.saveJob;
    if(!ok || recipeStale(session)) return false;
    return recipeBook.dirty ? recipeSave(loud) : true;
  }
  const job = recipePerformSave(loud);
  recipeBook.saveJob = job;
  try{ return await job; } finally { if(recipeBook.saveJob === job) recipeBook.saveJob = null; }
}
/* Save (and leaving): saves again until the latest edit is on the server, so a change typed while a save
   was on its way is never left behind when the editor closes. False when a save fails (a conflict, no
   name, offline): the editor stays open with the edits. */
async function recipeSaveAll(loud = false){
  const r = recipeBook.editing, session = recipeSession();
  for(let tries = 0; tries < 20; tries++){
    clearTimeout(recipeBook.timer);
    if(!(await recipeSave(loud))) return false;
    if(recipeStale(session) || recipeBook.editing !== r) return false;
    if(!recipeBook.dirty && !recipeBook.saveJob) return true;
  }
  return false;
}
const recipeEditable = r=>JSON.stringify({name:r.name, data:r.data});
/* Saving while typing stays quiet; loud (Save, leaving) says what is wrong. */
async function recipePerformSave(loud = false){
  const r = recipeBook.editing;
  if(!r || !recipeBook.dirty) return true;
  if(recipeBook.saving) return false;
  if(!r.name.trim()){ if(loud) toast(rt('required'), 'error'); recipeSaveLabel(rt('unsaved')); return false; }
  // Offline (or while an edit of it waits to be sent) it waits on this phone, behind that one.
  if(appOffline() || queuedChange('recipe', r.id)) return recipeKeepForLater(r);
  recipeBook.saving = true;
  recipeSaveLabel(rt('saving'), 'busy');
  const session = recipeSession(), sent = recipeEditable(r), answer = await api('recipes/' + r.id, {method:'PUT', body:{name:r.name, data:r.data, version:r.version}});
  if(recipeStale(session)) return false;
  recipeBook.saving = false;
  if(!answer.ok && answer.status === 0 && !answer.stale) return recipeKeepForLater(r);   // the connection went on the way
  if(!answer.ok){
    const e = answer.data?.error;
    toast(e === 'recipe_conflict' ? rt('conflict') : e === 'invalid_ingredients' ? rt('badLines') : e === 'unknown_category' ? rt('catGone') : t('saveFailed'), 'error');
    recipeSaveLabel(rt('unsaved'));
    return false;
  }
  const saved = answer.data, list = recipeBook.data.recipes, i = list.findIndex(x=>x.id === saved.id);
  if(i < 0) list.unshift(saved); else list[i] = saved;
  if(recipeBook.editing?.id === saved.id){
    recipeBook.editing.version = saved.version;
    // Typing while the request was on its way starts the next save.
    recipeBook.dirty = recipeEditable(recipeBook.editing) !== sent;
  }
  recipeBook.id = saved.id;
  recipeSaveLabel(recipeBook.dirty ? rt('unsaved') : rt('saved'), recipeBook.dirty ? '' : 'done');
  if(recipeBook.dirty) recipeSchedule();
  return true;
}
function recipeSaveLabel(s, tone = ''){ const el = document.getElementById('rcSaveState'); if(el){ el.textContent = s; el.dataset.tone = tone; } }
function recipeSchedule(){ clearTimeout(recipeBook.timer); recipeSaveLabel(rt('unsaved')); recipeBook.timer = setTimeout(recipeSave, 1100); }
function recipeChange(){ recipeBook.dirty = true; recipeSchedule(); }

let recipeFieldCounter = 0;
function recipeField(label, html, hint = ''){
  const existing = html.match(/\bid="([^"]+)"/), id = existing ? existing[1] : 'rcField' + (++recipeFieldCounter);
  if(!existing) html = html.replace(/^<(input|textarea|select)\b/, '<$1 id="' + id + '"');
  return `<div class="field rc-field"><label for="${id}">${esc(label)}</label>${html}${hint ? `<p class="field-hint">${hint}</p>` : ''}</div>`;
}
/* Recipes by category (A to Z), A to Z inside each, the ones without a category last. */
function recipeGroups(rows){
  const by = new Map(recipeCats().map(c=>[c.id, {cat:c, rows:[]}])), none = {cat:null, rows:[]};
  for(const row of rows) (by.get(row.r.data.category) || none).rows.push(row);
  const groups = [...by.values(), none].filter(g=>g.rows.length);
  groups.forEach(g=>g.rows.sort((a, b)=>String(a.r.name).localeCompare(String(b.r.name), state.lang)));
  return groups;
}
/* Rico with a question already written (the person sends it): the chat's own draft, so it waits there. */
function recipeAskRicoFor(text){
  const session = recipeSession();
  if(typeof ricoDraftKey === 'function') lset(ricoDraftKey(), text);
  goView('assistant');
  setTimeout(()=>{
    if(recipeStale(session) || state.view !== 'assistant') return;
    const i = document.getElementById('ricoInput');
    if(i){ i.value = text; i.dispatchEvent(new Event('input')); i.focus(); }
  }, 120);
}

/* ---------- Pages ---------- */
function renderRecipes(){
  if(recipeBook.account !== state.account) recipeReset();
  if(!recipeBook.data){
    if(!recipeBook.loading && !recipeBook.error) recipeLoad();
    return recipeBook.error ? `<div class="rc-page">${recipeEmpty(t('loadFailed'), '', 'rcRetry', t('retry'))}</div>` : `<div class="rc-page">${loadingLines(5)}</div>`;
  }
  // Categories change by asking Rico: coming back after a while reads the book again, quietly.
  if(!recipeBook.loading && Date.now() - recipeBook.loadedAt > 15000) setTimeout(recipeLoad, 0);
  if(state.view === 'recipeItems') return `<div class="rc-page rc-items-page">${recipeIngredientsPage()}</div>`;
  if(recipeBook.editing) return recipeEditorPage();
  const r = recipeBook.page === 'detail' && recipeCurrent();
  if(r) return recipeDetailPage(r);
  if(recipeBook.page === 'margins') return `<div class="rc-page rc-board-page">${recipeMarginsPage()}</div>`;
  recipeBook.page = 'list';
  return `<div class="rc-page">${recipeListPage()}</div>`;
}
function recipeSearchBox(id, value, label){
  return `<div class="search-wrap rc-search">${ICON_SEARCH}<input id="${id}" class="search-input" type="search" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(value)}" autocomplete="off" enterkeyhint="search" dir="auto"></div>`;
}
const recipeAddBtn = (id, label)=>`<button type="button" class="btn btn-primary rc-add" id="${id}">${ICON_PLUS}<span>${esc(label)}</span></button>`;
/* An empty page: a title, one line and the one button that fills it. */
function recipeEmpty(title, text, id, label, second = ''){
  return `<section class="rc-empty"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
    ${id ? `<button type="button" class="btn btn-primary" id="${id}">${/Retry$/.test(id) ? '' : ICON_PLUS}<span>${esc(label)}</span></button>` : ''}${second}</section>`;
}
function recipeAlerts(alerts = recipeBook.data.alerts || []){
  const list = alerts.filter(a=>!a.read);
  if(!list.length) return '';
  return `<section class="rc-alerts" aria-label="${esc(rt('alerts'))}"><div class="rc-alerts-head"><b>${esc(rt('alerts'))}</b><button type="button" class="rc-link" id="rcAlertsRead">${esc(rt('markRead'))}</button></div>
    ${list.slice(0, 6).map(a=>`<div class="rc-alert"><p>${esc(a[state.lang] || a.en || '')}</p><small>${esc(timeAgo(a.at))}</small></div>`).join('')}</section>`;
}
function recipeRowsFor(){
  const q = foldText(recipeBook.query.trim()), g = recipeBook.group;
  return recipeBook.data.recipes.filter(r=>(!g || r.data.category === g)
    && (!q || foldText(r.name + ' ' + (recipeCat(r.data.category)?.name || '')).includes(q))).map(r=>({r, c:recipeCostOf(r)}));
}
/* One recipe in the list, as a photo card (Drivn's look): the picture on top (or green placeholder art with
   the letter), how much it keeps as a capsule on the picture, then the name and the menu price, and how it
   stands in one line. */
function recipeCard({r, c}){
  const st = recipeState(c);
  const tone = c.complete ? (c.state === 'loss' ? 'red' : c.state === 'low' ? 'amber' : c.state === 'ok' ? 'green' : '') : '';
  // The profit sits once, on the picture; the line under the name only shows what still needs doing.
  const badge = c.complete && c.margin !== null ? `<span class="rc-card-badge ${tone}">${esc(st.text)}</span>` : '';
  // The name and the menu price sit on the photo (2026-12-08, Rozh); only what still needs doing goes under it.
  const under = `${badge ? '' : `<small class="rc-tile-state ${st.tone}">${esc(st.text)}</small>`}${recipePendingTag(r)}`;
  // Cost, price and what we keep on a glass panel over the photo (Rozh's pick C, 2026-12-15): on a
  // computer it slides up when the cursor is on the card, or always shows (Settings); a phone always shows it.
  const glass = c.complete && c.price && c.cost !== null && c.cost !== undefined ? `<span class="rc-card-glass" aria-hidden="true"><span class="rc-glass-name" dir="auto">${esc(r.name)}</span><span class="rc-glass-rows">${[[rt('costs'), c.cost], [rt('sellsFor'), c.price], [rt('weKeep'), c.profit]].map(([k, v], i)=>`<span class="rc-glass-row${i === 2 ? ' keep' : ''}"><i>${esc(k)}</i><b dir="ltr">${esc(recipeMoney(v))}</b></span>`).join('')}</span></span>` : '';
  return `<button type="button" class="rc-li rc-rrow rc-card${glass ? ' has-glass glass-' + recipeInfoMode() : ''}" data-rc-open="${esc(r.id)}" aria-haspopup="menu"><span class="rc-card-art">${recipePic(r, 'rc-thumb')}${badge}${glass}
    <span class="rc-card-top rc-card-over"><span class="rc-rrow-name" dir="auto">${esc(r.name)}</span>${r.data.price && !glass ? `<span class="rc-card-price"><b>${esc(recipeMoney(r.data.price))}</b><small>${esc(rt('sellsFor'))}</small></span>` : ''}</span></span>
    ${under ? `<span class="rc-li-main">${under}</span>` : ''}</button>`;
}
/* The small list (Settings, Small recipe list): the look from before the photo cards, a small picture,
   the name, how it stands and the menu price in one row, so most recipes fit on one screen. */
function recipeRow({r, c}){
  const st = recipeState(c);
  return `<button type="button" class="rc-li rc-rrow" data-rc-open="${esc(r.id)}" aria-haspopup="menu">${recipePic(r, 'rc-thumb')}
    <span class="rc-li-main"><span class="rc-rrow-name" dir="auto">${esc(r.name)}</span><small class="rc-tile-state ${st.tone}">${esc(st.text)}</small>${recipePendingTag(r)}</span>
    ${r.data.price ? `<span class="rc-rrow-price">${esc(recipeMoney(r.data.price))}</span>` : ''}<i class="sheet-chevron" aria-hidden="true"></i></button>`;
}
function recipeListHtml(){
  const rows = recipeRowsFor(), look = recipeLook();
  if(!rows.length) return recipeEmpty(rt('noMatch'), rt('noMatchHint'));
  const small = look === 'rows', cls = small ? '' : look === 'two' ? ' rc-cards rc-two' : ' rc-cards';
  return recipeGroups(rows).map(g=>`<section class="rc-group" data-rc-cat="${esc(g.cat?.id || '')}"><h2 class="section-title" dir="auto">${esc(g.cat?.name || rt('noGroup'))}</h2>
    <div class="rc-list${cls}">${g.rows.map(small ? recipeRow : recipeCard).join('')}</div></section>`).join('');
}
/* The categories that have recipes, as the app's pills (All first), when there are two or more. */
function recipeCatPills(){
  const recipes = recipeBook.data.recipes, used = recipeCats().filter(c=>recipes.some(r=>r.data.category === c.id));
  if(recipeBook.group && !used.some(c=>c.id === recipeBook.group)) recipeBook.group = '';
  if(used.length < 2) return '';
  const pill = (id, label, n)=>`<button type="button" class="tab-pill${recipeBook.group === id ? ' active' : ''}" data-rc-group="${esc(id)}" aria-pressed="${recipeBook.group === id}"><span dir="auto">${esc(label)}</span><span class="tab-count">${n}</span></button>`;
  return `<div class="rc-pills" role="group" aria-label="${esc(rt('categories'))}">${pill('', rt('all'), recipes.length)}${used.map(c=>pill(c.id, c.name, recipes.filter(r=>r.data.category === c.id).length)).join('')}</div>`;
}
/* Rico, for recipes: a few questions to tap (only when Rico is on for this account). */
function recipeAskRico(list){
  if(!canOpen('assistant') || typeof ricoAsk !== 'function') return '';
  return `<section class="rc-ask"><h2 class="rc-ask-title">${esc(rt('askRico'))}</h2>
    <div class="rc-ask-list">${list.map(q=>`<button type="button" class="rc-ask-q" data-rc-ask="${esc(q)}" dir="auto">${esc(q)}</button>`).join('')}</div></section>`;
}
function recipeListPage(){
  const d = recipeBook.data;
  if(!d.recipes.length){
    const items = d.ingredients.length;
    return recipeAlerts() + recipeEmpty(rt('emptyRecipesT'), items ? rt('emptyRecipes') : rt('emptyRecipesNoItems'), 'rcNew', rt('addFirstRecipe'),
      items ? '' : `<button type="button" class="btn btn-ghost" id="rcGoItems">${esc(rt('goItems'))}</button>`);
  }
  return `${recipeAlerts()}
    <div class="rc-tools">${recipeSearchBox('rcSearch', recipeBook.query, rt('search'))}${recipeAddBtn('rcNew', rt('new'))}</div>
    ${recipeCatPills()}
    ${!d.pricesReady ? `<p class="rc-note">${esc(rt('pricesOff'))}</p>` : ''}
    <div id="rcList">${recipeListHtml()}</div>
    ${recipeAskRico(t('recipe_ricoChips'))}
    <p class="rc-hint">${esc(rt('holdHint')(recipeTouch()))}</p>`;
}
const recipeTouch = ()=>!matchMedia('(hover: hover) and (pointer: fine)').matches;

/* The money card: what it costs, sells for and keeps, one plain row each, then the margin with a slim
   bar (it fits at any width and in any language), the notes, and See how it adds up. */
function recipeCostCard(c, live){
  const attrs = live ? ' id="rcLive" aria-live="polite"' : '';
  const why = !c.lines.length ? '' : `<button type="button" class="rc-why-row" data-rc-why><span>${esc(rt('whyNumbers'))}</span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
  const row = (k, v, cls = '')=>`<div class="rc-mrow${cls ? ' ' + cls : ''}"><span>${esc(k)}</span><b dir="auto">${v}</b></div>`;
  const none = `<em>${esc(rt('noPriceShort'))}</em>`;
  if(!c.complete) return `<section class="rc-money"${attrs}><p class="rc-missing">${esc(recipeMissingNote(c))}</p>${c.price ? row(rt('sellsFor'), esc(recipeMoney(c.price))) : ''}${why}</section>`;
  const tone = c.state === 'loss' ? 'red' : c.state === 'low' ? 'amber' : c.state === 'ok' ? 'green' : '';
  const pct = c.margin !== null ? Math.max(0, Math.min(100, c.margin)) : 0;
  const notes = [];
  if(!c.price) notes.push(rt('addPriceNote'));
  if(c.losing) notes.push(rt('lossNote'));
  if(c.low) notes.push(rt('lowNote')(recipeLtr((recipeBook.data.marginMin ?? RC().MARGIN_MIN) + '%')));
  // One suggestion, only when it helps (2026-12-07): no menu price yet, a price for it; a price that keeps
  // too little, the lowest one that keeps enough. Menu prices end in 500 or 000, so it is rounded up to 500.
  const min = recipeBook.data.marginMin ?? RC().MARGIN_MIN, menu = n=>Math.ceil(n / 500) * 500;
  if(!c.price && c.total > 0) notes.push(rt('suggested')(recipeMoney(menu(c.total * RC().SUGGEST_TIMES)), RC().SUGGEST_TIMES));
  else if((c.losing || c.low) && c.cost > 0 && min < 100) notes.push(rt('toKeep')(recipeLtr(min + '%'), recipeMoney(menu(c.cost / (1 - min / 100)))));
  return `<section class="rc-money"${attrs}>
    ${row(rt('costs'), esc(recipeMoney(c.cost)))}${row(rt('sellsFor'), c.price ? esc(recipeMoney(c.price)) : none)}
    ${row(rt('weKeep'), c.profit !== null ? esc(recipeMoney(c.profit)) : none, 'strong ' + tone)}
    ${c.margin !== null ? `<div class="rc-mrow rc-margin ${tone}"><span>${esc(rt('margin'))}</span><span class="rc-meter" role="img" aria-label="${esc(rt('marginIs')(c.margin + '%'))}"><i style="width:${pct}%"></i></span><b>${esc(recipeLtr(c.margin + '%'))}</b></div>` : ''}
    ${notes.length ? `<div class="rc-mnotes">${notes.map(n=>`<p>${esc(n)}</p>`).join('')}</div>` : ''}${why}</section>`;
}
const recipeFreeTag = ()=>`<span class="st rc-free">${esc(rt('free'))}</span>`;
const recipeLineCost = l=>l.status === 'ok' ? (l.free ? recipeFreeTag() : `<b>${esc(recipeExact(l.cost))}</b>`) : `<em class="rc-why">${esc(recipeWhy(l))}</em>`;
function recipeLineHtml(l){
  const qty = Number(l.qty) > 0 ? esc(recipeLtr(`${recipeQty(l.qty)} ${l.unit}`)) : '';
  return `<div class="rc-li"><span class="rc-li-main"><span dir="auto">${esc(l.name || rt('missing'))}</span>${qty ? `<small class="rc-li-sub"><span>${qty}</span></small>` : ''}${recipeAllergyChips(recipeAllergyOf(recipeIngredient(l.ingredient)))}</span>
    <span class="rc-li-end">${recipeLineCost(l)}</span></div>`;
}
function recipePhotosHtml(r, photos){
  if(!photos?.list) return `<p class="rc-quiet">${esc(photos?.failed ? t('loadFailed') : t('loading'))}</p>`;
  if(!photos.list.length) return `<button type="button" class="rc-photo-add-big" data-rc-photo-add>${ICON_CAMERA}<span>${esc(rt('addPhotoBig'))}</span></button>`;
  return `<div class="rc-photos" id="rcPhotos">${photos.list.map((p, i)=>`<button type="button" class="rc-photo" data-rc-photo="${esc(p.id)}" aria-haspopup="menu" aria-label="${esc(rt('photoN')(i + 1))}"><img src="${esc(photoSrc(p.url))}" loading="lazy" alt="" draggable="false">${i === 0 ? `<span class="rc-cover">${esc(rt('cover'))}</span>` : ''}</button>`).join('')}
    ${photos.list.length < 8 ? `<button type="button" class="rc-photo rc-photo-plus" data-rc-photo-add aria-label="${esc(rt('addPhoto'))}">${ICON_PLUS}</button>` : ''}</div>`;
}
function recipeDetailPage(r){
  const d = r.data, c = recipeCostOf(r), cat = recipeCat(d.category);
  const photos = recipeBook.photos?.id === r.id ? recipeBook.photos : null;
  const steps = (d.steps || []).filter(s=>s.trim());
  return `<div class="rc-page rc-detail">
    <header class="rc-head">${recipeBanner(r)}<div class="rc-head-text">
      ${cat ? `<span class="rc-cat" dir="auto">${esc(cat.name)}</span>` : ''}<h2 dir="auto">${esc(r.name)}</h2>
      ${d.price ? `<p>${esc(rt('onMenuFor')(recipeMoney(d.price)))}</p>` : ''}${recipeAllergyRow(r)}</div></header>
    ${recipeCostCard(c)}
    ${recipeTrendHtml(c)}
    ${recipeShareButton(r)}
    <h3 class="section-title">${esc(rt('ingredients'))}</h3>
    <section class="rc-list">${c.lines.map(recipeLineHtml).join('') || `<p class="rc-quiet">${esc(rt('noLines'))}</p>`}</section>
    <h3 class="section-title">${esc(rt('steps'))}</h3>
    <section class="rc-list">${steps.map((s, i)=>`<div class="rc-li rc-step"><span class="rc-step-n">${i + 1}</span><p dir="auto">${esc(s)}</p></div>`).join('') || `<p class="rc-quiet">${esc(rt('noSteps'))}</p>`}</section>
    ${d.notes ? `<h3 class="section-title">${esc(rt('notes'))}</h3><section class="rc-list"><p class="rc-notes-text" dir="auto">${esc(d.notes)}</p></section>` : ''}
    <h3 class="section-title">${esc(rt('photos'))}</h3>
    <section class="rc-photo-box"><input type="file" id="rcPhoto" accept="image/*" hidden>${recipePhotosHtml(r, photos)}</section>
    ${recipeAskRico([rt('askCheaper')(r.name), rt('askPrice')(r.name)])}
    <p class="rc-hint">${esc(rt('edited')(accountLabel(r.updated_by) || '', formatIraqDateTime(r.updated_at, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'})))}</p></div>`;
}

/* ---------- The top of a recipe's page ----------
   Back and Edit, then the recipe's first photo across the page (tap it to view the photos). */
function recipeBanner(r){
  const url = recipeBook.data.covers?.[r.id];
  return `<div class="rc-banner${url ? ' has-photo' : ''}">
    <div class="rc-banner-actions"><button type="button" class="rc-pill-btn" id="rcBack" aria-label="${esc(rt('backToRecipes'))}">${ICON_BACK}</button>
    <button type="button" class="rc-pill-btn" id="rcEdit">${ICON_EDIT}<span>${esc(rt('edit'))}</span></button></div>
    ${url ? `<button type="button" id="rcHeroPhoto" class="rc-hero-photo has-img" aria-label="${esc(rt('viewPhoto'))}"><img class="rc-hero-back" src="${esc(photoSrc(url))}" alt="" aria-hidden="true" draggable="false" decoding="async"><img class="rc-hero-img" src="${esc(photoSrc(url))}" alt="" draggable="false" decoding="async"></button>` : `<div class="rc-hero-photo rc-hero-art" aria-hidden="true"><b>${esc(recipeLetter(r.name))}</b></div>`}</div>`;
}

/* ---------- How it adds up (Where do these numbers come from?) ----------
   One small card per item: what was used, the price per gram, millilitre or piece, and what it costs,
   with the last price paid under it. Then the sum, step by step, down to what we keep. */
/* How the cost is worked out, in plain lines (2026-12-07, for the boss's demo): each item is "how much
   × its price = what it costs", with where the price came from in small gray (the last receipt, its
   supplier, the dollar rate when it was paid in USD) or orange when Ahmad wrote it by hand. Under them
   three numbers only: what it costs to make, what it sells for and what we keep. */
function recipeEach(l){
  const u = RC().unitPrices({perBase:l.perBase, base:l.base}).at(-1);
  return u ? recipeExact(u.amount) + ' / ' + (u.unit === 'other' ? u.name : rt('size')(u.unit)) : '';
}
function recipeWhySheet(r){
  const c = recipeCostOf(r), ctx = recipeCtx();
  const lines = c.lines.map(l=>{
    const ok = l.status === 'ok' && !l.free, p = ok && !l.byHand ? ctx.price(l.stockItem) : null;
    const used = Number(l.qty) > 0 ? recipeQty(l.qty) + ' ' + l.unit : '';
    const approx = ok && l.density ? ` (≈ ${recipeQty(l.baseQty)} ${l.base})` : '';
    const math = used ? `<p class="rc-why-math"><bdi dir="ltr">${esc(used + approx)}</bdi>${ok ? ` <span class="rc-x-sign">×</span> <bdi dir="ltr">${esc(recipeEach(l))}</bdi>` : ''}</p>` : '';
    const from = l.byHand ? `<p class="rc-why-paid rc-hand-tag">${esc(rt(l.manual ? 'manualShort' : 'handTitle'))}</p>`
      : p ? `<p class="rc-why-paid">${esc(rt('lastBought')(recipeDay(p.day), recipeStockName(p.supplier || ''), recipeSizes(p)[0] || ''))}${p.paid === 'USD' && p.rate ? ' ' + esc(rt(p.rateEstimated ? 'paidUsdEst' : 'paidUsdAt')(recipeLtr(Number(p.rate).toLocaleString('en-US')))) : ''}</p>` : '';
    return `<div class="rc-why-card">
      <div class="rc-why-top"><b dir="auto">${esc(l.name || rt('missing'))}</b>${l.status === 'ok' ? (l.free ? recipeFreeTag() : `<span class="rc-why-cost">${esc(recipeExact(l.cost))}</span>`) : `<em class="rc-why">${esc(recipeWhy(l))}</em>`}</div>
      ${math}${from}</div>`;
  }).join('') || `<p class="rc-quiet">${esc(rt('noLines'))}</p>`;
  const row = (k, v, cls = '')=>`<div class="rc-sum-row ${cls}"><span>${esc(k)}</span><b dir="auto">${v}</b></div>`;
  const sum = c.complete ? `<div class="rc-sum">${row(rt('costToMake'), esc(recipeMoney(c.cost)), 'strong')}
      ${c.price ? row(rt('sellsFor'), esc(recipeMoney(c.price))) + row(rt('weKeep'), `${esc(recipeMoney(c.profit))} <small class="rc-sum-pct">${esc(recipeLtr(c.margin + '%'))}</small>`, 'strong keep') : ''}</div>
      <p class="rc-hint">${esc(rt('roundShort'))}</p>`
    : `<p class="rc-missing rc-missing-box">${esc(recipeMissingNote(c))}</p>`;
  openKitchenSheet('rc-why-sheet', `<div class="rc-work"><div class="sel-title">${esc(rt('whyNumbers'))}</div><p class="rc-why-intro">${esc(rt('whyIntro'))}</p><div class="rc-why-list">${lines}</div>${sum}</div>`, rt('whyNumbers'));
}

/* ---------- Writing a recipe ---------- */
/* The units a line or an item can use: only those its stock item can be measured in (its own piece,
   carton, ml...), so a wrong one can't be picked. Without a stock item (or when Manage has none of
   them) every unit is offered. */
function recipeUnitsFor(stockItem, density){
  const d = recipeBook.data, units = d.units, titem = stockItem ? d.stock.find(x=>x.name === stockItem) || recipeCtx().titem(stockItem) : null;
  if(!titem) return units;
  const fit = units.filter(u=>RC().factorFor(titem, u.en, density) > 0);
  return fit.length ? fit : units;
}
const recipeDensity = ing=>RC().extras(ing).density;
function recipeUnitOptions(selected, stockItem, density){
  const units = recipeUnitsFor(stockItem, density), has = units.some(u=>u.id === selected);
  return (has || !selected ? '' : `<option value="${esc(selected)}" selected>${esc(recipeUnit(selected))}</option>`)
    + (selected ? '' : `<option value="" selected disabled>${esc(rt('chooseUnit'))}</option>`)
    + units.map(u=>`<option value="${esc(u.id)}" ${u.id === selected ? 'selected' : ''}>${esc(u.en)}</option>`).join('');
}
/* The item form's units: once a stock item is linked, only the units it comes in (a tomato used in
   grams and bought in kilos: g and kg), plus ml and l when Ahmad has said how heavy it is. Before that,
   or for a free item, every unit from Manage, Units. */
const recipeItemUnitOptions = (selected, stockItem, density)=>recipeUnitOptions(selected, stockItem || '', density);
/* The unit a new line starts with: the item's usual one when it fits, else the first that does. */
function recipeStartUnit(ing){
  const fit = recipeUnitsFor(ing.stock_item, recipeDensity(ing));
  return fit.some(u=>u.id === ing.unit) ? ing.unit : fit[0]?.id || ing.unit;
}
/* One line: the item's name, how much (a plain box wide enough to read, no up and down arrows), its
   unit, what it costs and remove. On a computer all in one row; on a phone the name has its own row. */
function recipeEditLine(l, i, cost){
  const ing = recipeIngredient(l.ingredient), name = ing?.name || rt('missing');
  return `<div class="rc-eline${recipeBook.fresh.has(i) ? ' rc-in' : ''}" data-rc-line="${i}">
    <span class="rc-eline-name" dir="auto">${esc(name)}</span>
    <input class="rc-qty" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" dir="ltr" data-num="amount" data-rc-qty="${i}" aria-label="${esc(rt('amountOf')(name))}" placeholder="${esc(rt('amount'))}" value="${esc(numShow(l.qty))}">
    <span class="rc-unit"><select data-rc-unit="${i}" data-inline aria-label="${esc(rt('unit'))}">${recipeUnitOptions(l.unit, ing?.stock_item, recipeDensity(ing))}</select></span>
    <span class="rc-eline-cost" data-rc-linecost="${i}">${cost}</span>
    <button type="button" class="rc-x" data-rc-remove="${i}" aria-label="${esc(rt('removeLine'))}">${ICON_CLOSE_SM}</button></div>`;
}
/* The category: one of the prepared ones, from a list. A new one is made by asking Rico. */
function recipeCategoryField(value){
  const cats = recipeCats(), rico = canOpen('assistant') && typeof ricoAsk === 'function';
  const ask = rico ? `<button type="button" class="rc-link" data-rc-ask-cat>${esc(rt('askRicoCat'))}</button>` : '';
  if(!cats.length) return `<div class="field rc-field" id="rcCatField"><span class="rc-label">${esc(rt('category'))}</span>
    <div class="rc-cat-empty"><p>${esc(rico ? rt('noCatsRico') : rt('noCatsRozh'))}</p>${rico ? `<button type="button" class="btn btn-ghost" data-rc-ask-cat>${esc(rt('askRicoCat'))}</button>` : ''}</div></div>`;
  const known = !value || cats.some(c=>c.id === value);
  return `<div id="rcCatField">${recipeField(rt('category'), `<select id="rcCategory"><option value="">${esc(rt('noCategory'))}</option>${cats.map(c=>`<option value="${esc(c.id)}" ${c.id === value ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}${known ? '' : `<option value="${esc(value)}" selected>${esc(rt('noCategory'))}</option>`}</select>`,
    `${esc(rico ? rt('catHintRico') : rt('catHintRozh'))} ${ask}`)}</div>`;
}
function recipeEditorPage(){
  const r = recipeBook.editing, d = r.data, c = recipeCostOf(r);
  const html = `<div class="rc-page rc-editor">
    <div class="rc-bar"><button type="button" class="queue-back" id="rcEditBack" aria-label="${esc(rt('back'))}">${ICON_BACK}</button>
      <h2 dir="auto">${esc(r.version ? rt('editRecipe') : rt('new'))}</h2><span class="rc-save-state" id="rcSaveState" role="status" data-tone="${recipeBook.dirty ? '' : r.version ? 'done' : ''}">${esc(recipeBook.dirty ? rt('unsaved') : r.version ? rt('saved') : '')}</span></div>
    <section class="form-card rc-form">
      ${recipeField(rt('menuName'), `<input id="rcName" class="rc-name" maxlength="120" value="${esc(r.name)}" dir="auto" autocomplete="off" enterkeyhint="next" placeholder="${esc(rt('menuNameHint'))}">`)}
      ${recipeCategoryField(d.category)}
      ${recipeField(rt('menuPriceIqd'), `<input id="rcPrice" type="text" inputmode="numeric" autocomplete="off" dir="ltr" data-num="int" value="${esc(numShow(d.price))}" placeholder="${esc(rt('pricePlaceholder'))}">`)}
    </section>
    <h3 class="section-title">${esc(rt('ingredients'))}</h3>
    <section class="rc-list rc-elines">${c.lines.map((l, i)=>recipeEditLine(d.lines[i], i, recipeLineCost(l))).join('') || `<p class="rc-quiet">${esc(recipeBook.data.ingredients.length ? rt('pickFirst') : rt('noIngredientsYet'))}</p>`}
      <button type="button" class="rc-add-row" id="rcAddLine">${ICON_PLUS}<span>${esc(rt('addIngredient'))}</span></button></section>
    <h3 class="section-title">${esc(rt('cost'))}</h3>
    ${recipeCostCard(c, true)}
    <h3 class="section-title">${esc(rt('steps'))}</h3>
    <section class="rc-list">${d.steps.map((s, i)=>`<div class="rc-estep"><span class="rc-step-n" aria-hidden="true">${i + 1}</span><textarea class="rc-grow" id="rcStep${i}" data-rc-step="${i}" maxlength="3000" rows="1" dir="auto" aria-label="${esc(rt('stepN')(i + 1))}" placeholder="${esc(rt('stepHint'))}">${esc(s)}</textarea>
        <button type="button" class="rc-x" data-rc-delstep="${i}" aria-label="${esc(rt('removeStep'))}">${ICON_CLOSE_SM}</button></div>`).join('')}
      <button type="button" class="rc-add-row" id="rcAddStep">${ICON_PLUS}<span>${esc(rt('addStep'))}</span></button></section>
    <h3 class="section-title">${esc(rt('notes'))}</h3>
    <section class="rc-list rc-notes-card"><textarea class="rc-notes-box rc-grow" data-rc-field="notes" maxlength="8000" rows="2" dir="auto" aria-label="${esc(rt('notes'))}" placeholder="${esc(rt('notesHint'))}">${esc(d.notes)}</textarea></section>
    <div class="rc-actions"><button type="button" class="btn btn-primary rc-act" id="rcDone">${esc(t('save'))}</button>
      ${r.version ? `<button type="button" class="btn rc-act rc-act-delete" id="rcDeleteRecipe">${esc(rt('deleteRecipe'))}</button>` : ''}</div></div>`;
  recipeBook.fresh.clear();
  return html;
}
/* Steps and notes grow with what is written, so the whole text always shows (no scrolling inside the
   box, no dragging its corner). */
function recipeGrow(el){
  if(!el?.isConnected) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}
/* While typing: the line costs and the cost card change in place (the page isn't drawn again). */
function recipeRefreshLive(){
  const r = recipeBook.editing;
  if(!r) return;
  const c = recipeCostOf(r);
  c.lines.forEach((l, i)=>{ const el = document.querySelector(`.rc-elines [data-rc-linecost="${i}"]`); if(el) el.innerHTML = recipeLineCost(l); });
  const card = document.getElementById('rcLive');
  if(card){ card.outerHTML = recipeCostCard(c, true); recipeBindWhy(); }
}
/* The category list again after the book was read (a category added by asking Rico shows at once). */
function recipeRefreshCategories(){
  const box = document.getElementById('rcCatField'), r = recipeBook.editing;
  if(!box || !r || document.activeElement?.closest?.('#rcCatField')) return;
  box.outerHTML = recipeCategoryField(r.data.category);
  if(typeof enhanceSelects === 'function') enhanceSelects(document.getElementById('rcCatField') || document);
  recipeBindCategory();
}
/* Adding an item to a recipe: a sheet with every item A to Z and a search box (the ones the recipe
   already uses are left out), and New item at the bottom. */
function recipePickItem(onPick){
  const used = new Set(recipeBook.editing?.data.lines.map(l=>l.ingredient) || []);
  const all = [...recipeBook.data.ingredients].filter(i=>!used.has(i.id)).sort((a, b)=>a.name.localeCompare(b.name, state.lang));
  const S = globalThis.RicottaSearch;
  const rows = q=>{ const list = q.trim() && S ? S.rank(all, q, i=>[i.name, i.stock_item]) : all;
    return list.map(i=>{ const p = recipeIngredientPrice(i);
      return `<button type="button" class="rc-li rc-pick-row" data-rc-pick="${esc(i.id)}"><span class="rc-li-main"><span dir="auto">${esc(i.name)}</span>${i.stock_item && foldText(recipeStockName(i.stock_item)) !== foldText(i.name) ? `<small dir="auto">${esc(recipeStockName(i.stock_item))}</small>` : ''}</span>${recipePriceEnd(p)}</button>`; }).join('')
      || `<p class="rc-quiet">${esc(all.length ? rt('noMatch') : rt('allUsed'))}</p>`; };
  const {el, close} = openKitchenSheet('rc-pick-sheet', `<div class="rc-pick"><div class="sel-title">${esc(rt('addIngredient'))}</div>
    ${recipeSearchBox('rcPickSearch', '', rt('searchIngredients'))}<div class="rc-list rc-pick-list" id="rcPickList">${rows('')}</div>
    <button type="button" class="rc-add-row" id="rcPickNew">${ICON_PLUS}<span>${esc(rt('newIngredient'))}</span></button></div>`, rt('addIngredient'));
  const bind = ()=>el.querySelectorAll('[data-rc-pick]').forEach(b=>b.onclick = ()=>{ close(); onPick(recipeIngredient(b.dataset.rcPick)); });
  const search = el.querySelector('#rcPickSearch');
  search.oninput = ()=>{ el.querySelector('#rcPickList').innerHTML = rows(search.value); bind(); };
  el.querySelector('#rcPickNew').onclick = ()=>{ close(); recipeIngredientForm(null, ing=>onPick(ing)); };
  bind();
  if(!recipeTouch()) setTimeout(()=>search.focus({preventScroll:true}), 60);
}

/* ---------- Items (the Items tab) ---------- */
const recipeUsers = id=>recipeBook.data.recipes.filter(r=>(r.data.lines || []).some(l=>l.ingredient === id));
const recipeUses = id=>recipeUsers(id).length;
const recipeNameList = names=>{ const list = names.slice(0, 4).map(n=>recipeLtr(n)); const more = names.length - list.length;
  return (list.length === 1 ? list[0] : rt('and')(list.slice(0, -1).join(rt('comma')), list.at(-1))) + (more > 0 ? rt('andMore')(more) : ''); };
function recipeIngredientPrice(i){
  if(!i.stock_item){
    const m = RC().extras(i).manual;
    if(m){ const c = m.c && m.n ? m.c : m.b, each = c === m.b ? m.bp : m.bp / m.n;
      return {ok:true, byHand:true, manual:true, text:recipeExact(Math.round(each * 100) / 100) + ' / ' + c}; }
    return {ok:true, free:true, text:rt('free')};
  }
  const d = recipeBook.data, s = recipeStock(i.stock_item), p = recipeCtx().price(i.stock_item);
  if(!s && d.stock.length) return {ok:false, text:rt('whyGone')};
  if(p && !p.error && p.currency === 'IQD' && p.perBase > 0) return {ok:true, p, usd:p.paid === 'USD', text:recipePriceShort(p)};
  // No price in Ricotta Restaurant: the one Ahmad wrote by hand, marked as his.
  const x = RC().extras(i), ti = s || recipeCtx().titem(i.stock_item);
  if(x.price && ti) return {ok:true, byHand:true, p:{perBase:x.price, base:ti.base}, text:recipePriceShort({perBase:x.price, base:ti.base})};
  return {ok:false, text:p?.error ? rt('whyBuyUnit')(p.unit, p.base) : rt('noPriceYet')};
}
/* The price on the right in plain gray (with a small "Paid in USD" under it when it was), or the app's
   small gray label when there is none yet. */
function recipePriceEnd(price){
  if(price.free) return `<span class="rc-price">${recipeFreeTag()}</span>`;
  if(price.byHand) return `<span class="rc-price rc-by-hand" dir="auto"><span>${esc(price.text)}</span><small>${esc(rt('byHand'))}</small></span>`;
  if(price.ok){
    const when = price.p?.day ? rt('lastShort')(recipeDay(price.p.day)) : '';
    return `<span class="rc-price" dir="auto"><span>${esc(price.text)}</span>${when ? `<small>${esc(when)}</small>` : ''}${price.usd ? `<small>${esc(rt('paidUsd'))}</small>` : ''}</span>`;
  }
  return `<span class="rc-price"><span class="st st-off rc-st">${esc(rt('noPriceYet'))}</span></span>`;
}
/* One item: its name and which recipes use it (no Out or Low here: that is Main Storage, and the minibar keeps its own); the
   price on the right. Why there is no price (no longer in Ricotta Restaurant, a unit that can't be
   turned) is said in gray under the name. */
function recipeIngredientRow(i){
  const price = recipeIngredientPrice(i);
  const why = !price.ok && price.text !== rt('noPriceYet') ? price.text : '';
  return `<button type="button" class="rc-li rc-irow" data-rc-ingredient="${esc(i.id)}" aria-haspopup="menu">
    <span class="rc-li-main"><span class="rc-irow-name" dir="auto">${esc(i.name)}</span><small class="rc-li-sub"><span>${esc(why || rt('usedIn')(recipeUses(i.id)))}</span></small>${recipeAllergyChips(recipeAllergyOf(i))}${recipePendingTag(i)}</span>
    ${recipePriceEnd(price)}<i class="sheet-chevron" aria-hidden="true"></i></button>`;
}
function recipeIngRows(){
  const q = recipeBook.ingQuery.trim(), S = globalThis.RicottaSearch, all = [...recipeBook.data.ingredients].sort((a, b)=>a.name.localeCompare(b.name, state.lang));
  return q && S ? S.rank(all, q, i=>[i.name, i.stock_item]) : all;
}
function recipeIngListHtml(){
  const rows = recipeIngRows();
  return rows.length ? `<div class="rc-list">${rows.map(recipeIngredientRow).join('')}</div>` : recipeEmpty(rt('noMatch'), rt('noMatchHint'));
}
function recipeIngredientsPage(){
  const d = recipeBook.data;
  const foot = `${!d.pricesReady ? `<p class="rc-note">${esc(rt('pricesOff'))}</p>` : ''}${!d.stockAt ? `<p class="rc-note">${esc(t('rrNoCatalog'))}</p>` : ''}`;
  if(!d.ingredients.length) return recipeEmpty(rt('emptyItemsT'), rt('emptyItems'), 'rcIngredientNew', rt('addFirstIngredient')) + foot;
  return `<div class="rc-tools">${recipeSearchBox('rcIngSearch', recipeBook.ingQuery, rt('searchIngredients'))}${recipeAddBtn('rcIngredientNew', rt('newIngredient'))}</div>
    ${recipePricesBar()}
    <div id="rcIngList">${recipeIngListHtml()}</div>
    ${recipeAskRico(t('recipe_ricoItemChips'))}
    <p class="rc-hint">${esc(rt('ingredientsNote'))} ${esc(rt('holdHintIng')(recipeTouch()))}</p>${foot}`;
}
/* Add or change an item: its name, the stock item it is, and the unit new lines start with (any unit,
   any time; the stock item's own units first). The stock item is picked from a list that opens as soon
   as its search box is tapped: the best matches for the item's name first, then every stock item A to Z;
   typing searches them by their name in any language and by the names the ordering items linked to them
   go by. One tap links it; a name that doesn't look like the stock item gets a warning only (Ahmad
   decides). Its last price shows straight away. */
/* How heavy 1 ml is, for the "Used by volume" list (grams per millilitre). */
const RECIPE_DENSITIES = [{id:'water', d:1}, {id:'milk', d:1.03}, {id:'fruit', d:1.05}, {id:'syrup', d:1.35}, {id:'oil', d:0.92}];
/* The server sends the prices of the stock items the items use. Any other stock item's price is read
   when an item is saved with it. */
const recipePriceKnown = name=>recipeBook.data.ingredients.some(i=>i.stock_item === name);
/* What a stock item comes in, for the pick list: "kg, g". */
function recipeStockUnitsText(s){
  const fit = recipeUnitsFor(s.name);
  return fit.length < recipeBook.data.units.length ? fit.map(u=>u.en).join(', ') : (s.base || '');
}
function recipeIngredientForm(id, onSaved){
  const d = recipeBook.data, old = recipeIngredient(id), stock = [...d.stock].sort((a, b)=>a.name.localeCompare(b.name));
  const users = old ? recipeUsers(old.id).map(r=>r.name) : [];
  let chosen = old?.stock_item || '', picking = !old, query = '', free = !!old && !old.stock_item;
  // Own price (2026-12-08): no stock item, the price and how it comes written by us.
  let manual = free ? {...(RC().extras(old).manual || {})} : null;
  if(manual && !manual.b) manual = null;
  // What Ahmad adds himself: how heavy it is (for ml when it is kept in grams) and a price by hand.
  const x0 = RC().extras(old);
  let density = x0.density || 0, densOther = false, hand = x0.price ? {perBase:x0.price} : null, readExtra = ()=>({}), readManual = ()=>({});
  // Allergy labels: found from the names until Ahmad changes them (then his own are kept).
  let allergy = typeof x0.allergy === 'string' ? x0.allergy : null;
  showFormModal({title:esc(old ? rt('editIngredient') : rt('newIngredient')),
    bodyHtml:recipeField(rt('ingredientName'), `<input id="rcIngName" maxlength="120" value="${esc(old?.name || '')}" dir="auto" autocomplete="off" placeholder="${esc(rt('ingredientNameHint'))}">`)
      + `<div class="field rc-field rc-stock-field" id="rcIngStockBox"></div>`
      + recipeField(rt('usualUnit'), `<select id="rcIngUnit">${recipeItemUnitOptions(old?.unit || '', old?.stock_item, x0.density)}</select>`, esc(rt('unitsHint')))
      + `<div class="rc-extra" id="rcIngManual"></div><div class="rc-extra" id="rcIngExtra"></div>`
      + `<div class="field rc-field rc-allergy-field" id="rcIngAllergy"></div>`
      + (users.length ? `<p class="field-hint rc-used-note">${esc(rt('usedBy')(recipeNameList(users)))}</p>` : ''),
    okLabel:t('save'),
    againLabel:old && !users.length ? t('delete') : '',
    onSubmit:async again=>{
      if(again){
        if(!(await showConfirm(esc(rt('deleteIngredientAsk')(old.name)), {okLabel:t('delete')}))) return {keepOpen:true};
        const r = await recipeDeleteIngredient(old);
        return r ? undefined : {keepOpen:true};
      }
      const name = document.getElementById('rcIngName').value.trim(); let unit = document.getElementById('rcIngUnit').value;
      if(!name) return {error:rt('needName')};
      if(!free && !chosen) return {error:rt('needStock')};
      if(!unit && !manual) return {error:rt('needUnit')};
      const extra = manual ? readManual() : free ? {} : readExtra();
      // An own-price item without a usual unit takes the one it is counted in (or bought in).
      if(manual && !unit && !extra.error){
        const S2 = globalThis.RicottaSearch, us = recipeBook.data.units, pick = n=>n && (us.find(u=>u.en === n) || (S2 && us.find(u=>u.en === S2.unit(us.map(x=>x.en), n))));
        const u = pick(manual.c) || pick(manual.b); if(u) unit = u.id;
      }
      if(extra.error) return {error:extra.error};
      if(!unit) return {error:rt('needUnit')};
      if(allergy !== null) extra.allergy = allergy;
      const ingId = old?.id || crypto.randomUUID(), body = {name, stock_item:free ? null : chosen, unit, category:RC().extrasText(extra), version:old?.version || 0};
      const later = ()=>{
        const row = recipeIngredientKeep(ingId, body);
        if(!row) return {error:t('saveFailed')};
        toast(t('offlineWillSend'));
        if(onSaved) onSaved(row); else render();
      };
      if(appOffline() || queuedChange('ingredient', ingId)) return later();
      const r = await api('recipe-ingredients/' + ingId, {method:'PUT', body});
      if(r.status === 0 && !r.stale) return later();
      if(!r.ok){ const e = r.data?.error; return {error:e === 'recipe_conflict' ? rt('conflict') : e === 'unknown_unit' ? rt('unknownUnit') : e === 'invalid_stock_link' ? rt('whyGone') : t('saveFailed')}; }
      const i = d.ingredients.findIndex(x=>x.id === r.data.id);
      if(i < 0) d.ingredients.push(r.data); else d.ingredients[i] = r.data;
      d.ingredients.sort((a, b)=>a.name.localeCompare(b.name));
      recipeBook.ctx = null;
      toast(old ? rt('ingredientSaved') : rt('ingredientAdded'));
      // A new stock item has no price in the list yet: the next load brings it.
      if(!free && !d.prices[chosen]) setTimeout(recipeLoad, 0);
      if(onSaved) onSaved(r.data); else render();
    }});
  setTimeout(()=>{
    const nameEl = document.getElementById('rcIngName'), box = document.getElementById('rcIngStockBox'), unitEl = document.getElementById('rcIngUnit');
    if(!nameEl || !box) return;
    const L = globalThis.RicottaStockLink, S = globalThis.RicottaSearch;
    let unitTouched = !!old, auto = false;
    // The stock item's own units come first. A unit the person chose stays; otherwise it starts as the
    // stock item's base unit when Manage has it (or the only unit it comes in).
    const fillUnits = ()=>{
      if(!unitEl) return;
      const link = free ? '' : chosen, keep = unitEl.value, fit = recipeUnitsFor(link, density);
      unitEl.innerHTML = recipeItemUnitOptions(keep && (unitTouched || fit.some(u=>u.id === keep)) ? keep : '', link, density);
      const s = link && stock.find(x=>x.name === link);
      if(!unitTouched && s && S){ const m = S.unit(fit.map(u=>u.en), s.base); const u = m && fit.find(x=>x.en === m); if(u){ auto = true; unitEl.value = u.id; auto = false; } }
      if(!unitEl.value && fit.length === 1) unitEl.value = fit[0].id;
      auto = true; unitEl.dispatchEvent(new Event('change', {bubbles:true})); auto = false;
    };
    const extraEl = document.getElementById('rcIngExtra');
    const allergyEl = document.getElementById('rcIngAllergy');
    const paintAllergy = ()=>{
      if(!allergyEl) return;
      const codes = allergy ?? RC().allergyGuess(nameEl.value, free ? '' : chosen);
      allergyEl.innerHTML = `<label id="rcAllergyLabel">${esc(rt('allergies'))}</label><div class="rc-allergy-pick" role="group" aria-labelledby="rcAllergyLabel">${RC().ALLERGENS.map(a=>`<button type="button" class="rc-allergy-opt" data-al="${a.id}" aria-pressed="${codes.includes(a.id)}">${esc(rt('al_' + a.id))}</button>`).join('')}</div>
        <p class="field-hint">${allergy === null ? esc(rt('allergyHint')) : `<button type="button" class="rc-link" id="rcAllergyAuto">${esc(rt('allergyReset'))}</button>`}</p>`;
      allergyEl.querySelectorAll('[data-al]').forEach(b=>b.onclick = ()=>{
        const set = new Set(allergy ?? codes), c = b.dataset.al;
        if(set.has(c)) set.delete(c); else set.add(c);
        allergy = RC().ALLERGENS.map(a=>a.id).filter(x=>set.has(x)).join('');
        haptic('light'); paintAllergy();
      });
      allergyEl.querySelector('#rcAllergyAuto')?.addEventListener('click', ()=>{ allergy = null; paintAllergy(); });
    };
    const titemNow = ()=>!free && chosen ? recipeStock(chosen) || recipeCtx().titem(chosen) : null;
    const kindOf = ti=>RC().measure(ti?.base)?.kind || '';
    // Hand price units: the ones the stock item really comes in (g and kg for a tomato).
    const handUnits = ti=>recipeBook.data.units.filter(u=>RC().factor(ti, u.en) > 0);
    const handPick = ti=>{ const us = handUnits(ti), want = unitEl?.value; return us.find(u=>u.id === want) || us.find(u=>/^(kg|l|piece)$/i.test(u.en)) || us[0] || null; };
    // Paints the two extras under the unit: "Used by volume" for an item kept in grams (or by weight
    // for one kept in millilitres), and a price written by hand when Ricotta Restaurant has none.
    const paintExtra = ()=>{
      if(!extraEl) return;
      const ti = titemNow(), kind = kindOf(ti);
      if(!ti){ extraEl.innerHTML = ''; return; }
      const preset = densOther ? null : RECIPE_DENSITIES.find(p=>Math.abs(p.d - density) < 0.0005);
      const dens = kind === 'g' || kind === 'ml' ? `<div class="rc-extra-card" id="rcIngDensityBox">
          <label class="rc-extra-row" for="rcIngDensity"><span><b>${esc(rt(kind === 'g' ? 'byVolume' : 'byWeight'))}</b><small>${esc(rt(kind === 'g' ? 'byVolumeHint' : 'byWeightHint'))}</small></span>
          <select id="rcIngDensity" data-inline>${[`<option value="0"${density ? '' : ' selected'}>${esc(rt('densityOff'))}</option>`, ...RECIPE_DENSITIES.map(p=>`<option value="${p.d}"${preset === p ? ' selected' : ''}>${esc(rt('density_' + p.id))}</option>`), `<option value="other"${density && !preset ? ' selected' : ''}>${esc(rt('densityOther'))}</option>`].join('')}</select></label>
          ${density ? `<div class="rc-extra-sum"><span>${esc(rt('densityWeighs'))}</span><input id="rcIngDensityG" type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-num="amount" value="${esc(numShow(Math.round(density * 1000) / 10))}" aria-label="${esc(rt('densityWeighs'))}"><b>g</b></div>` : ''}</div>` : '';
      const p = recipeIngredientPrice({stock_item:chosen}), rrHas = p.ok && !p.byHand;
      let price = '';
      if(!rrHas){
        if(!hand) price = `<button type="button" class="rc-link rc-hand-open" id="rcIngHandOpen">${esc(rt('handAdd'))}</button>`;
        else {
          const us = handUnits(ti), u = us.find(x=>x.id === hand.unit) || handPick(ti), f = u ? RC().factor(ti, u.en) : 0;
          if(u && hand.amount === undefined) hand.amount = hand.perBase ? Math.round(hand.perBase * f * 100) / 100 : null;
          if(u) hand.unit = u.id;
          price = `<div class="rc-extra-card rc-hand-card"><div class="rc-extra-row"><span><b>${esc(rt('handTitle'))}</b><small>${esc(rt('handHint'))}</small></span><button type="button" class="rc-link" id="rcIngHandRemove">${esc(rt('handRemove'))}</button></div>
            <div class="rc-extra-sum"><input id="rcIngHand" type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-num="amount" placeholder="0" value="${esc(numShow(hand.amount))}" aria-label="${esc(rt('handTitle'))}"><b>IQD</b><span>${esc(rt('handPer'))}</span>
            <select id="rcIngHandUnit" data-inline aria-label="${esc(rt('unit'))}">${us.map(x=>`<option value="${esc(x.id)}"${x.id === hand.unit ? ' selected' : ''}>${esc(x.en)}</option>`).join('')}</select></div></div>`;
        }
      }
      extraEl.innerHTML = dens + price;
      paintAllergy();
      const sel = extraEl.querySelector('#rcIngDensity');
      if(sel) sel.onchange = ()=>{ densOther = sel.value === 'other'; density = sel.value === 'other' ? (density || 1) : Number(sel.value) || 0; paintExtra(); fillUnits(); if(sel.value === 'other') extraEl.querySelector('#rcIngDensityG')?.focus(); };
      const g = extraEl.querySelector('#rcIngDensityG');
      if(g) g.oninput = ()=>{ const v = numRead(g.value); if(v >= 20 && v <= 500){ density = v / 100; fillUnits(); } };
      extraEl.querySelector('#rcIngHandOpen')?.addEventListener('click', ()=>{ hand = {perBase:0}; paintExtra(); extraEl.querySelector('#rcIngHand')?.focus(); });
      extraEl.querySelector('#rcIngHandRemove')?.addEventListener('click', ()=>{ hand = null; paintExtra(); });
      const hi = extraEl.querySelector('#rcIngHand'), hu = extraEl.querySelector('#rcIngHandUnit');
      if(hi) hi.oninput = ()=>{ hand.amount = numRead(hi.value) || null; };
      if(hu) hu.onchange = ()=>{ hand.unit = hu.value; };
    };
    // Own price: "30,000 IQD for one carton. One carton has 24 pieces. One piece is 20 g." Units come
    // from Manage, Units. Under it, what that works out to for each unit, as it is typed.
    const manualEl = document.getElementById('rcIngManual');
    const unitsAll = recipeBook.data.units, sizeUnits = unitsAll.filter(u=>{ const k = RC().measure(u.en)?.kind; return k === 'g' || k === 'ml'; });
    const uSel = (id, val, list, blank)=>`<select id="${id}" data-inline>${blank ? `<option value="">${esc(blank)}</option>` : ''}${list.map(u=>`<option value="${esc(u.en)}"${u.en === val ? ' selected' : ''}>${esc(u.en)}</option>`).join('')}</select>`;
    const manualSum = ()=>{
      if(!manual?.b || !(manual.bp > 0)) return '';
      const m = {b:manual.b, bp:manual.bp, ...(manual.n > 0 && manual.c ? {n:manual.n, c:manual.c} : {}), ...(manual.s > 0 && manual.k ? {s:manual.s, k:manual.k} : {})};
      const want = [m.b, m.c].filter(Boolean), kinds = new Set(want.map(u=>RC().measure(u)?.kind).filter(Boolean));
      for(const u of ['g', 'ml']) if(!kinds.has(u)) want.push(u);
      const out = want.map(u=>{ const p = RC().manualUnitPrice(m, u, density); return p > 0 ? `<span class="rc-man-chip"><bdi dir="ltr">${esc(recipeExact(Math.round(p * 100) / 100))}</bdi> <span dir="auto">/ ${esc(u)}</span></span>` : ''; }).filter(Boolean);
      return out.length ? `<div class="rc-manual-sum"><span>${esc(rt('manualEach'))}</span><div class="rc-man-chips">${out.join('')}</div></div>` : '';
    };
    const paintManual = ()=>{
      if(!manualEl) return;
      if(!manual){ manualEl.innerHTML = ''; return; }
      const b = manual.b || '', c = manual.c || '';
      manualEl.innerHTML = `<div class="rc-extra-card rc-manual-card">
        <label class="rc-man-label" for="rcManPay">${esc(rt('manualPay'))}</label>
        <div class="rc-extra-sum"><input id="rcManPay" type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-num="amount" placeholder="0" value="${esc(numShow(manual.bp || null))}"><b>IQD</b><span>${esc(rt('manualFor'))}</span>${uSel('rcManBuy', b, unitsAll, '…')}</div>
        ${b ? `<label class="rc-man-label" for="rcManN">${esc(rt('manualHas')(b))} <small>${esc(rt('manualOptional'))}</small></label>
        <div class="rc-extra-sum"><input id="rcManN" type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-num="amount" placeholder="24" value="${esc(numShow(manual.n || null))}">${uSel('rcManC', c, unitsAll.filter(u=>u.en !== b), '…')}</div>` : ''}
        ${b && c && manual.n > 0 && RC().measure(c)?.kind !== 'g' && RC().measure(c)?.kind !== 'ml' ? `<label class="rc-man-label" for="rcManS">${esc(rt('manualIs')(c))} <small>${esc(rt('manualOptional'))}</small></label>
        <div class="rc-extra-sum"><input id="rcManS" type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-num="amount" placeholder="20" value="${esc(numShow(manual.s || null))}">${uSel('rcManK', manual.k || 'g', sizeUnits)}</div>` : ''}
        <div id="rcManSum">${manualSum()}</div></div>`;
      const upd = ()=>{ const el = manualEl.querySelector('#rcManSum'); if(el) el.innerHTML = manualSum(); };
      const num = (sel, key)=>{ const el = manualEl.querySelector(sel); if(el) el.oninput = ()=>{ manual[key] = numRead(el.value) || 0; if(key === 'n' && !!manual.n !== !!el.dataset.had){ el.dataset.had = manual.n ? '1' : ''; } upd(); }; };
      num('#rcManPay', 'bp'); num('#rcManN', 'n'); num('#rcManS', 's');
      const nEl = manualEl.querySelector('#rcManN'); if(nEl) nEl.addEventListener('change', ()=>setTimeout(paintManual, 0));
      const sel = (id, key)=>{ const el = manualEl.querySelector(id); if(el) el.onchange = ()=>{ manual[key] = el.value; if(key === 'k' && !manual.k) manual.k = 'g'; setTimeout(paintManual, 0); }; };
      sel('#rcManBuy', 'b'); sel('#rcManC', 'c'); sel('#rcManK', 'k');
      if(manualEl.querySelector('#rcManK') && !manual.k) manual.k = manualEl.querySelector('#rcManK').value;
    };
    readManual = ()=>{
      if(!manual?.b || !(manual.bp > 0)) return {error:rt('manualBad')};
      const out = {manual:{b:manual.b, bp:manual.bp, n:manual.n, c:manual.c, s:manual.s, k:manual.k}};
      if(density) out.density = density;
      return out;
    };
    paintAllergy();
    nameEl.addEventListener('input', paintAllergy);
    readExtra = ()=>{
      const ti = titemNow(), out = {};
      if(!ti) return out;
      const kind = kindOf(ti);
      if(density && (kind === 'g' || kind === 'ml')){
        const g = extraEl?.querySelector('#rcIngDensityG'), v = g ? numRead(g.value) : density * 100;
        if(!(v >= 20 && v <= 500)) return {error:rt('densityBad')};
        out.density = v / 100;
      }
      if(hand && !(recipeIngredientPrice({stock_item:chosen}).ok && !recipeIngredientPrice({stock_item:chosen}).byHand)){
        const u = recipeBook.data.units.find(x=>x.id === hand.unit), f = u ? RC().factor(ti, u.en) : 0;
        if(!(hand.amount > 0) || !(f > 0)) return {error:rt('handBad')};
        out.price = hand.amount / f;
      }
      return out;
    };
    // Names in different alphabets (Kurdish or Arabic against English) cannot be compared letter by letter,
    // so they are never called a mismatch (Rozh, 2026-12-17: ئاوی پلاستیک is Plastic Water).
    const scripts = v=>({arabic:/[\u0600-\u06FF]/.test(v), latin:/[A-Za-z]/.test(v)});
    const sameScript = (a, b)=>{ const x = scripts(a), y = scripts(b); return (x.arabic && y.arabic) || (x.latin && y.latin); };
    const warnText = ()=>{ const name = nameEl.value.trim(); return !free && name && chosen && L && sameScript(name, chosen) && !L.matches({name}, chosen) ? rt('nameWarn') : ''; };
    // Its price when the app has it; a stock item no item uses yet has its price read when it is saved,
    // so the list says what it comes in instead of a "No price" that isn't true.
    const opt = s=>{ const p = recipeIngredientPrice({stock_item:s.name}), sub = p.ok || recipePriceKnown(s.name) ? p.text : recipeStockUnitsText(s);
      return `<button type="button" class="stock-opt${s.name === chosen ? ' on' : ''}" role="option" aria-selected="${s.name === chosen}" data-rc-stock="${esc(s.name)}"><span dir="auto">${esc(s.name)}</span><small dir="auto">${esc(sub)}</small></button>`; };
    // The list: with nothing typed, the best matches for the item's name, then all of them A to Z.
    const paintList = ()=>{
      const list = box.querySelector('#rcIngStockList'); if(!list || list.hidden) return;
      const q = query.trim(), name = nameEl.value.trim();
      if(!stock.length){ list.innerHTML = `<div class="field-hint">${esc(t('rrNoCatalog'))}</div>`; return; }
      const head = k=>`<div class="rc-pick-head">${esc(rt(k))}</div>`;
      if(q){ const rows = S ? S.rank(stock, q, s=>[s.name, ...(s.aka || [])]).slice(0, 60) : stock.filter(s=>foldText(s.name).includes(foldText(q)));
        list.innerHTML = rows.map(opt).join('') || `<div class="field-hint">${esc(t('rrNoMatch'))}</div>`; return; }
      const best = name && L ? L.suggest({name}, stock, 6) : [], seen = new Set(best.map(s=>s.name));
      list.innerHTML = (best.length ? head('suggestedStock') + best.map(opt).join('') : '') + head('allStock') + stock.filter(s=>!seen.has(s.name)).map(opt).join('');
    };
    const openList = open=>{
      const list = box.querySelector('#rcIngStockList'); if(!list || list.hidden === !open) return;
      list.hidden = !open; box.querySelector('#rcIngStockSearch')?.setAttribute('aria-expanded', String(open));
      if(open){ paintList(); list.scrollTop = 0; }
    };
    const paint = ()=>{
      const p = chosen ? recipeIngredientPrice({stock_item:chosen}) : null, warn = warnText();
      // Linked to a stock item (its cost comes from the last price paid) or free (no cost, like water).
      const kind = `<div class="pill-seg rc-kind-seg" role="radiogroup" aria-label="${esc(rt('itemKind'))}">
          <button type="button" class="pill-seg-btn" role="radio" aria-checked="${!free}" data-rc-kind="linked">${esc(rt('kindLinked'))}</button>
          <button type="button" class="pill-seg-btn" role="radio" aria-checked="${!!manual}" data-rc-kind="manual">${esc(rt('kindManual'))}</button>
          <button type="button" class="pill-seg-btn" role="radio" aria-checked="${free && !manual}" data-rc-kind="free">${esc(rt('kindFree'))}</button></div>`;
      paintExtra(); paintManual();
      if(free){ box.innerHTML = `<span class="rc-label">${esc(rt('itemKind'))}</span>${kind}<p class="field-hint">${esc(rt(manual ? 'manualHint' : 'freeHint'))}</p>`; return; }
      box.innerHTML = `<span class="rc-label">${esc(rt('itemKind'))}</span>${kind}<label for="${picking ? 'rcIngStockSearch' : 'rcIngStockChange'}">${esc(rt('stockItem'))}</label>
        ${chosen ? `<div class="stock-link-now"><span class="stock-link-name" dir="auto">${esc(chosen)}</span><small>${p.ok && !p.byHand ? `${esc(rt('lastPrice'))}: <b>${esc(p.text)}</b>${p.usd ? ` <span class="rc-usd">${esc(rt('paidUsd'))}</span>` : ''}` : recipePriceKnown(chosen) ? esc(rt('noRrPrice')) : esc(rt('priceOnSave'))}</small></div>` : ''}
        <p class="field-hint warn" id="rcIngWarn">${esc(warn)}</p>
        ${picking ? `<div class="stock-pick"><div class="search-wrap rc-stock-search">${ICON_SEARCH}<input id="rcIngStockSearch" class="search-input" type="search" autocorrect="off" autocapitalize="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="rcIngStockList" autocomplete="off" dir="auto" placeholder="${esc(rt('searchStock'))}" value="${esc(query)}"></div><div class="stock-pick-list rc-stock-drop" role="listbox" id="rcIngStockList" aria-label="${esc(rt('stockItem'))}" hidden></div></div>`
          : `<div class="stock-link-actions"><button type="button" class="btn btn-ghost" id="rcIngStockChange">${esc(rt('changeStock'))}</button></div>`}`;
      if(picking){
        const input = box.querySelector('#rcIngStockSearch'), list = box.querySelector('#rcIngStockList');
        input.onfocus = ()=>openList(true);
        input.onclick = ()=>openList(true);
        input.oninput = ()=>{ query = input.value; openList(true); paintList(); };
        input.onkeydown = e=>{ if(e.key === 'Enter') e.preventDefault(); if(e.key === 'Escape' && !list.hidden){ e.preventDefault(); e.stopPropagation(); openList(false); } };
        listHighlight(list, '.stock-opt', input);
        // A tap in the list keeps the box focused (the list stays open while it scrolls).
        list.addEventListener('pointerdown', e=>{ if(e.target.closest('[data-rc-stock]') || e.target === list) e.preventDefault(); });
        box.querySelector('.stock-pick').addEventListener('focusout', e=>{ if(!e.currentTarget.contains(e.relatedTarget)) setTimeout(()=>{ if(!box.contains(document.activeElement)) openList(false); }, 120); });
      }
    };
    box.addEventListener('click', e=>{
      const k = e.target.closest('[data-rc-kind]');
      if(k){ const kd = k.dataset.rcKind, wantFree = kd !== 'linked', wantManual = kd === 'manual';
        if(wantFree !== free || wantManual !== !!manual){ free = wantFree; manual = wantManual ? (manual || {b:'', bp:0}) : null; if(!free && !chosen) picking = true; paint(); fillUnits(); if(wantManual) manualEl?.querySelector('#rcManPay')?.focus(); } return; }
      const b = e.target.closest('[data-rc-stock]');
      if(b){ chosen = b.dataset.rcStock; picking = false; query = ''; fillUnits(); paint(); haptic('light'); return; }
      if(e.target.closest('#rcIngStockChange')){ picking = true; paint(); box.querySelector('#rcIngStockSearch')?.focus(); }
    });
    nameEl.addEventListener('input', ()=>{ if(picking && !query.trim()) paintList(); const w = box.querySelector('#rcIngWarn'); if(w) w.textContent = warnText(); });
    unitEl?.addEventListener('change', ()=>{ if(!auto) unitTouched = true; });
    if(chosen) fillUnits();
    paint();
    if(!old) nameEl.focus({preventScroll:true});
  }, 0);
}
/* An item a recipe uses can't be deleted: the message says which recipes, so Ahmad knows where to take
   it out first. The server checks too (it answers with their names). */
async function recipeDeleteIngredient(ing){
  if(offlineBlocked()) return false;
  const local = recipeUsers(ing.id).map(r=>r.name);
  if(local.length){ await showAlert(esc(rt('inUseNamed')(recipeNameList(local))), {title:rt('cantDelete')}); return false; }
  const d = recipeBook.data, r = await api('recipe-ingredients/' + ing.id, {method:'DELETE'});
  if(!r.ok){
    if(r.data?.error === 'ingredient_in_use'){ const names = Array.isArray(r.data.recipes) ? r.data.recipes : []; await showAlert(esc(names.length ? rt('inUseNamed')(recipeNameList(names)) : rt('inUse')), {title:rt('cantDelete')}); recipeLoad(); }
    else toast(t('saveFailed'), 'error');
    return false;
  }
  d.ingredients = d.ingredients.filter(x=>x.id !== ing.id);
  recipeBook.ctx = null;
  toast(rt('ingredientDeleted'));
  render();
  return true;
}
async function recipeDelete(r){
  if(offlineBlocked()) return false;
  if(!(await showConfirm(esc(rt('deleteAsk')(r.name)), {title:rt('deleteRecipe'), okLabel:t('delete')}))) return false;
  const answer = await api('recipes/' + r.id, {method:'DELETE'});
  if(!answer.ok){ toast(t('saveFailed'), 'error'); return false; }
  const d = recipeBook.data;
  d.recipes = d.recipes.filter(x=>x.id !== r.id);
  if(d.covers) delete d.covers[r.id];
  if(recipeBook.editing?.id === r.id){ clearTimeout(recipeBook.timer); recipeBook.editing = null; recipeBook.dirty = false; }
  if(recipeBook.id === r.id){ recipeBook.id = null; recipeBook.page = 'list'; }
  toast(rt('deleted'));
  render();
  return true;
}

/* ---------- Hold or right-click: a small menu (the same look as the Order screen's) ---------- */
function recipeMenu(row, actions){
  if(typeof closeContextMenu === 'function') closeContextMenu();
  // A photo card shows only its photo above the menu (2026-12-08, Rozh): copying the whole card brought the
  // list's layout with it and looked broken.
  const src = row.querySelector('.rc-card-art') || row;
  const rect = src.getBoundingClientRect(), layer = document.createElement('div');
  layer.id = 'ctxLayer'; layer.className = 'ctx-layer';
  const menuH = actions.length * 44 + 16, below = rect.bottom + 12 + menuH < window.innerHeight - 40;
  // Kept inside the window, even a narrow one beside another window (2026-12-08, Rozh).
  const menuW = Math.min(250, window.innerWidth - 24), want = isRtl() ? rect.left : rect.right - menuW;
  const side = `left:${Math.round(Math.max(12, Math.min(window.innerWidth - menuW - 12, want)))}px;width:${menuW}px`;
  layer.innerHTML = `<div class="ctx-scrim"></div>
    <div class="ctx-preview rc-ctx-preview" style="top:${rect.top}px;left:${rect.left}px;width:${rect.width}px;height:${rect.height}px"></div>
    <div class="ctx-menu ${below ? '' : 'up'}" role="menu" style="${below ? `top:${rect.bottom + 12}px` : `top:${Math.max(12, rect.top - 12 - menuH)}px`};${side}">
      ${actions.map(([a, label, icon, danger])=>`<button type="button" role="menuitem" class="${danger ? 'danger' : ''}" data-ctx="${a}"><span>${esc(label)}</span>${icon}</button>`).join('')}</div>`;
  const clone = src.cloneNode(true);
  clone.removeAttribute('id'); clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  clone.classList.remove('rc-in', 'pressing');
  clone.tabIndex = -1; clone.setAttribute('aria-hidden', 'true');
  layer.querySelector('.ctx-preview').appendChild(clone);
  document.body.appendChild(layer);
  haptic('medium');
  const close = ()=>{ if(typeof closeContextMenu === 'function') closeContextMenu(); else layer.remove(); };
  layer.querySelector('.ctx-scrim').onclick = close;
  layer.addEventListener('keydown', e=>{ if(e.key === 'Escape') close(); });
  layer.querySelector('[data-ctx]')?.focus({preventScroll:true});
  layer.querySelectorAll('[data-ctx]').forEach(b=>b.onclick = ()=>{ close(); actions.find(x=>x[0] === b.dataset.ctx)?.[4](); });
}
/* Holding a row on a phone (or right-clicking it on a computer) opens its menu; the tap that ends a
   hold does not also open the row. */
function recipeHold(row, open){
  let timer = 0, x = 0, y = 0, held = false;
  const stop = ()=>{ clearTimeout(timer); row.classList.remove('pressing'); document.removeEventListener('pointermove', move); };
  const move = e=>{ if(Math.abs(e.clientX - x) > 8 || Math.abs(e.clientY - y) > 8) stop(); };
  row.addEventListener('pointerdown', e=>{
    if(e.button > 0) return;
    held = false; x = e.clientX; y = e.clientY;
    if(e.pointerType !== 'mouse') row.classList.add('pressing');
    timer = setTimeout(()=>{ held = true; stop(); open(row); }, 480);
    document.addEventListener('pointermove', move, {passive:true});
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type=>row.addEventListener(type, stop));
  row.addEventListener('contextmenu', e=>{ e.preventDefault(); if(!held && !document.getElementById('ctxLayer')) open(row); });
  row.addEventListener('click', e=>{ if(held){ e.preventDefault(); e.stopImmediatePropagation(); held = false; } }, true);
}
function recipeRowMenu(row){
  const r = recipeBook.data.recipes.find(x=>x.id === row.dataset.rcOpen);
  if(!r || row.classList.contains('rc-dragging')) return;
  recipeMenu(row, [['edit', rt('edit'), ICON_EDIT, false, ()=>{ recipeBook.id = r.id; recipeEdit(r); }],
    ...(recipeCats().length ? [['move', rt('moveTo'), ICON_RC_MOVE, false, ()=>recipeMoveSheet(r)]] : []),
    ['delete', t('delete'), ICON_DELETE, true, ()=>recipeDelete(r)]]);
}

/* ---------- Moving a recipe to another category (2026-12-08, Rozh) ----------
   Drag it onto a category (its heading, its recipes or its pill at the top), pick one from "Move to" in
   its menu, or ask Rico. On a computer: press and drag. On a phone: hold until the menu
   opens, then drag without lifting the finger. */
const ICON_RC_MOVE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z"/><path d="M10 13.5h6M13.5 11l2.5 2.5-2.5 2.5"/></svg>`;
async function recipeMoveTo(r, cat, {quiet = false} = {}){
  const from = r.data.category || '';
  cat = cat || '';
  if(from === cat) return;
  const session = recipeSession(), name = recipeCats().find(c=>c.id === cat)?.name;
  r.data.category = cat;
  render();
  haptic('light');
  const res = await api('recipes/move', {method:'PUT', body:{ids:[r.id], category:cat}});
  if(recipeStale(session)) return;
  if(!res.ok){
    r.data.category = from; render();
    toast(t('saveFailed'), 'error');
    return;
  }
  for(const x of res.data?.recipes || []){
    const i = recipeBook.data.recipes.findIndex(y=>y.id === x.id);
    if(i >= 0) recipeBook.data.recipes[i] = {...recipeBook.data.recipes[i], ...x, data:{...recipeBook.data.recipes[i].data, ...x.data}};
  }
  if(!quiet) toast(cat ? rt('moved')(r.name, name || '') : rt('movedNone')(r.name), 'ok', {undo:()=>recipeMoveTo(r, from, {quiet:true})});
}
function recipeMoveSheet(r){
  const cur = r.data.category || '';
  const opt = (id, label)=>`<button type="button" class="sel-opt rc-move-opt${id === cur ? ' on' : ''}" data-rc-move="${esc(id)}" ${id === cur ? 'aria-current="true"' : ''}><span dir="auto">${esc(label)}</span>${id === cur ? `<small>${esc(rt('moveSame'))}</small>` : ''}</button>`;
  const sheet = openKitchenSheet('rc-move-sheet', `<div class="sel-title" dir="auto">${esc(rt('moveTitle')(r.name))}</div>
    <div class="sel-list rc-move-list">${recipeCats().map(c=>opt(c.id, c.name)).join('')}${opt('', rt('noCategory'))}</div>`, rt('moveTo'));
  sheet.el.querySelectorAll('[data-rc-move]').forEach(b=>b.onclick = ()=>{ sheet.close(); recipeMoveTo(r, b.dataset.rcMove); });
}
/* The category under a point: a category's section in the list, or its pill (not "All"). */
function recipeDropAt(x, y){
  const under = document.elementsFromPoint(x, y).find(e=>!e.classList.contains('rc-drag-cover') && !e.classList.contains('rc-drag-ghost'));
  const el = under?.closest?.('#rcList .rc-group[data-rc-cat], .rc-pills [data-rc-group], .rc-drop-dock [data-rc-group]');
  if(!el || (el.dataset.rcGroup === '' && !el.closest('.rc-drop-dock'))) return null;
  return {el, cat:el.dataset.rcCat ?? el.dataset.rcGroup ?? ''};
}
function recipeDragStart(row){
  const r = recipeBook.data.recipes.find(v=>v.id === row.dataset.rcOpen);
  if(!r) return null;
  const ghost = document.createElement('div');
  ghost.className = 'rc-drag-ghost'; ghost.setAttribute('aria-hidden', 'true');
  const from = r.data.category || '', fromName = recipeCats().find(c=>c.id === from)?.name || rt('noCategory');
  ghost.className += ' rc-drag-ghost-in';
  ghost.innerHTML = `${recipePic(r, 'rc-thumb')}<span dir="auto">${esc(r.name)}</span><em dir="auto">${esc(fromName)}</em>`;
  const hint = ghost.querySelector('em');
  // One clear layer above the page shows the grab cursor; nothing else on the page changes.
  const cover = document.createElement('div');
  cover.className = 'rc-drag-cover'; cover.setAttribute('aria-hidden', 'true');
  // Every other category waits in a bar at the bottom, so a far one needs no scrolling.
  const dock = document.createElement('div');
  dock.className = 'rc-drop-dock'; dock.setAttribute('aria-hidden', 'true');
  dock.innerHTML = `<b>${esc(rt('moveTo'))}</b>` + [...recipeCats().map(c=>[c.id, c.name]), ['', rt('noCategory')]]
    .filter(([id])=>id !== from).map(([id, name])=>`<i data-rc-group="${esc(id)}" data-rc-cat="${esc(id)}" dir="auto">${esc(name)}</i>`).join('');
  document.body.append(cover, ghost, dock);
  row.classList.add('rc-dragging');
  document.documentElement.classList.add('rc-drag-on');
  haptic('medium');
  let over = null, px = 0, py = 0, raf = 0, lastX = null, tilt = 2.5, settle = 0;
  const box = document.getElementById('mainContent');
  const scroller = ()=>box && box.scrollHeight > box.clientHeight + 4 ? box : null;
  // Near the top or bottom edge the list scrolls, so a far category can be reached.
  const edge = ()=>{
    const h = dock.getBoundingClientRect().top - 8, zone = 64, f = py < zone ? -(zone - py) / zone : py > h - zone && py < h ? (py - (h - zone)) / zone : 0;
    const s = Math.sign(f) * Math.round(Math.min(1, Math.abs(f)) ** 2 * 9);
    if(s){ const el = scroller(); if(el) el.scrollTop += s; else window.scrollBy(0, s); mark(); }
    raf = requestAnimationFrame(edge);
  };
  const mark = ()=>{
    const hit = recipeDropAt(px, py), el = hit && hit.cat !== (r.data.category || '') ? hit.el : null;
    if(el === over) return;
    over?.classList.remove('rc-drop');
    over = el;
    if(el){ el.classList.add('rc-drop'); haptic('light'); }
    const name = el ? (recipeCats().find(c=>c.id === (el.dataset.rcCat ?? el.dataset.rcGroup))?.name || rt('noCategory')) : '';
    ghost.classList.toggle('to', !!el);
    hint.textContent = el ? rt('moveTo') + ': ' + name : fromName;
  };
  raf = requestAnimationFrame(edge);
  return {
    // The card tilts the way it is moving and lifts (Rozh's board video, 2026-12-21), settling back upright when still.
    move(x, y){
      const vx = lastX == null ? 0 : x - lastX; lastX = x; px = x; py = y;
      tilt += (Math.max(-9, Math.min(9, 2.5 + vx * .45)) - tilt) * .35;
      ghost.style.transform = `translate3d(${x}px,${y}px,0) rotate(${reducedMotion() ? 0 : tilt.toFixed(2)}deg) scale(1.03)`; mark();
      clearTimeout(settle); settle = setTimeout(()=>{ tilt = 2.5; ghost.style.transform = `translate3d(${px}px,${py}px,0) rotate(${reducedMotion() ? 0 : 2.5}deg) scale(1.03)`; }, 120);
    },
    end(drop){
      cancelAnimationFrame(raf);
      const cat = drop && over ? (over.dataset.rcCat ?? over.dataset.rcGroup ?? '') : null;
      over?.classList.remove('rc-drop');
      clearTimeout(settle);
      ghost.remove(); cover.remove(); dock.remove(); row.classList.remove('rc-dragging');
      document.documentElement.classList.remove('rc-drag-on');
      if(cat !== null) recipeMoveTo(r, cat);
    },
  };
}
/* Drag only in the grouped list (the card stack swipes; its menu has "Move to"). */
function recipeBindDrag(row){
  if(!row.closest('.rc-group') || !recipeCats().length) return;
  row.addEventListener('dragstart', e=>e.preventDefault());
  // Computer: press and move a little.
  row.addEventListener('pointerdown', e=>{
    if(e.pointerType !== 'mouse' || e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let drag = null;
    const move = ev=>{
      if(!drag && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      if(!drag){ drag = recipeDragStart(row); if(!drag) return up(); }
      ev.preventDefault();
      drag.move(ev.clientX, ev.clientY);
    };
    const up = ev=>{
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('keydown', key, true);
      if(!drag) return;
      drag.end(ev?.type === 'pointerup'); drag = null;
      // The click at the end of a drag does not open the recipe.
      const eat = c=>{ c.preventDefault(); c.stopImmediatePropagation(); };
      window.addEventListener('click', eat, {capture:true, once:true});
      setTimeout(()=>window.removeEventListener('click', eat, true), 300);
    };
    const key = ev=>{ if(ev.key === 'Escape' && drag){ ev.preventDefault(); drag.end(false); drag = null; up(); } };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('keydown', key, true);
  });
  // Phone: hold until the menu opens, then drag without lifting the finger.
  let t0 = 0, sx = 0, sy = 0, tdrag = null;
  row.addEventListener('touchstart', e=>{ if(e.touches.length !== 1) return; t0 = Date.now(); sx = e.touches[0].clientX; sy = e.touches[0].clientY; tdrag = null; }, {passive:true});
  row.addEventListener('touchmove', e=>{
    const p = e.touches[0];
    if(!p) return;
    if(!tdrag){
      const held = Date.now() - t0 >= 470 && document.getElementById('ctxLayer');
      if(!held) return;
      // Once the hold has opened the menu, the page must not start scrolling under the finger
      // (Rozh, 2026-12-15: the list followed the finger and the recipe was hard to move).
      e.preventDefault();
      if(Math.hypot(p.clientX - sx, p.clientY - sy) < 10) return;
      if(typeof closeContextMenu === 'function') closeContextMenu(); else document.getElementById('ctxLayer')?.remove();
      tdrag = recipeDragStart(row);
      if(!tdrag) return;
    }
    e.preventDefault();
    tdrag.move(p.clientX, p.clientY);
  }, {passive:false});
  const tend = (e, drop)=>{ if(!tdrag) return; if(e.cancelable) e.preventDefault(); tdrag.end(drop); tdrag = null; };
  row.addEventListener('touchend', e=>tend(e, true));
  row.addEventListener('touchcancel', e=>tend(e, false));
}
function recipeIngredientMenu(row){
  const ing = recipeIngredient(row.dataset.rcIngredient);
  if(!ing) return;
  recipeMenu(row, [['edit', rt('edit'), ICON_EDIT, false, ()=>recipeIngredientForm(ing.id)],
    ['delete', t('delete'), ICON_DELETE, true, async ()=>{
      // In a recipe: say which ones, nothing to confirm. Not in one: ask, then delete.
      if(recipeUses(ing.id)){ recipeDeleteIngredient(ing); return; }
      if(await showConfirm(esc(rt('deleteIngredientAsk')(ing.name)), {okLabel:t('delete')})) recipeDeleteIngredient(ing);
    }]]);
}
function recipeBindRows(root){
  root.querySelectorAll('[data-rc-open]').forEach(b=>{ b.onclick = ()=>recipeOpen(b.dataset.rcOpen); recipeHold(b, recipeRowMenu); recipeBindDrag(b); });
  root.querySelectorAll('[data-rc-ingredient]').forEach(b=>{ b.onclick = ()=>recipeIngredientForm(b.dataset.rcIngredient); recipeHold(b, recipeIngredientMenu); });
  root.querySelectorAll('[data-rc-ask]').forEach(b=>b.onclick = ()=>{ goView('assistant'); setTimeout(()=>ricoAsk(b.dataset.rcAsk), 60); });
  recipeBindThumbs(root);
  recipeBindStack(root);
}
function recipeBindWhy(){
  document.querySelectorAll('[data-rc-why]').forEach(b=>b.onclick = ()=>{ const r = recipeBook.editing || recipeCurrent(); if(r) recipeWhySheet(r); });
}

/* ---------- Photos (on a recipe's page: the camera or a file, made smaller before it is sent) ----------
   Tap or hold a photo: View or Delete. Hold it and drag: it moves, and the others make room; the first
   one is the cover in the list. */
async function recipePhotos(){
  const session = recipeSession(), id = recipeBook.id;
  recipeBook.photos = {id, list:null, failed:false, loading:true};
  const r = await api('recipes/' + id + '/photos');
  if(recipeStale(session) || recipeBook.id !== id) return;
  recipeBook.photos = {id, list:r.ok ? r.data : null, failed:!r.ok, loading:false};
  if(r.ok && Array.isArray(r.data)) rpWarm(r.data.map(p=>p.url));
  if(state.view === 'recipes' && recipeBook.page === 'detail' && !recipeBook.editing) recipePhotosRedraw();
}
function recipePhotosRedraw(){
  const r = recipeCurrent(), box = document.querySelector('#rcPhoto')?.parentElement;
  if(!r || !box){ render(); return; }
  box.querySelectorAll('.rc-photos, .rc-photo-add-big, .rc-quiet, .rc-hint').forEach(el=>el.remove());
  box.insertAdjacentHTML('beforeend', recipePhotosHtml(r, recipeBook.photos));
  recipeBindPhotos();
}
async function recipeUpload(file, id = recipeBook.id){
  if(!file || offlineBlocked()) return false;
  if(file.size > 20_000_000){ toast(rt('photoTooBig'), 'error'); return false; }
  const session = recipeSession();
  try{
    // Every photo is made square (the recipe cards are square): the middle of the picture, up to 1200 px.
    const bmp = await window.createImageBitmap(file), side = Math.min(bmp.width, bmp.height), out = Math.min(1200, side), canvas = document.createElement('canvas');
    canvas.width = canvas.height = out;
    canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
    bmp.close();
    const image = canvas.toDataURL('image/jpeg', .82);
    if(recipeStale(session)) return false;
    const r = await api('recipes/' + id + '/photos', {method:'POST', body:{image}});
    if(recipeStale(session)) return false;
    if(!r.ok){ toast(r.data?.error === 'too_many_photos' ? rt('tooManyPhotos') : rt('photoFailed'), 'error'); return false; }
    toast(rt('photoAdded'));
    // The list's tile and the photos both come again (the first photo becomes the tile).
    recipeBook.photos = null; recipeBook.raw = null;
    await recipeLoad();
    return true;
  }catch{ toast(rt('photoFailed'), 'error'); return false; }
}
/* A photo grows out of the one that was tapped and shrinks back into it when tapped again, like the
   receipt photos (Rozh, 2026-12-18). */
function recipePhotoView(start, from){
  const opener = document.activeElement;
  const cover = recipeBook.data?.covers?.[recipeBook.id];
  const list = recipeBook.photos?.list?.length ? recipeBook.photos.list : cover ? [{id:"cover",url:cover}] : [];
  if(!list.length) return;
  let i = Math.max(0, list.findIndex(p=>p.id === start));
  const layer = document.createElement('div');
  layer.className = 'rc-viewer';
  layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', rt('photos'));
  const paint = ()=>{ layer.innerHTML = `<button type="button" class="rc-viewer-close" aria-label="${esc(t('rrClosePhoto'))}">${ICON_CLOSE_SM}</button>
    <img src="${esc(photoSrc(list[i].url))}" alt="">${list.length > 1 ? `<button type="button" class="rc-viewer-nav prev" aria-label="${esc(rt('prevPhoto'))}">${ICON_BACK}</button><button type="button" class="rc-viewer-nav next" aria-label="${esc(rt('nextPhoto'))}">${ICON_BACK}</button><span class="rc-viewer-count">${i + 1} / ${list.length}</span>` : ''}`;
    layer.querySelector('.rc-viewer-close').onclick = close;
    layer.querySelector('.prev')?.addEventListener('click', e=>{ e.stopPropagation(); go(-1); });
    layer.querySelector('.next')?.addEventListener('click', e=>{ e.stopPropagation(); go(1); });
  };
  const go = d=>{ i = (i + d + list.length) % list.length; paint(); };
  const key = e=>{ if(e.key === 'Escape') close(); else if(e.key === 'ArrowRight') go(isRtl() ? -1 : 1); else if(e.key === 'ArrowLeft') go(isRtl() ? 1 : -1); };
  const still = reducedMotion();
  // The move between the tapped photo and the big one: where the small one sits, as seen from the big one.
  const flip = (img, small)=>{
    const a = small?.isConnected && small.getBoundingClientRect(), b = img.getBoundingClientRect();
    if(!a || !a.width || !b.width) return null;
    const sc = Math.max(a.width / b.width, a.height / b.height);
    return `translate(${Math.round(a.left + a.width / 2 - (b.left + b.width / 2))}px,${Math.round(a.top + a.height / 2 - (b.top + b.height / 2))}px) scale(${sc.toFixed(4)})`;
  };
  let closing = false;
  function close(){
    if(closing) return; closing = true;
    document.removeEventListener('keydown', key, true);
    const img = layer.querySelector('img'), to = i === Math.max(0, list.findIndex(p=>p.id === start)) && !still ? flip(img, from) : null;
    layer.classList.add('out');
    if(to && img.animate){
      img.animate([{transform:'none', borderRadius:'14px'}, {transform:to, borderRadius:'24px'}], {duration:300, easing:'cubic-bezier(.32,.72,0,1)', fill:'forwards'});
      setTimeout(()=>layer.remove(), 300);
    }else setTimeout(()=>layer.remove(), 220);
    if(opener?.isConnected) opener.focus({preventScroll:true});
  }
  let sx = 0, moved = false;
  layer.addEventListener('pointerdown', e=>{ sx = e.clientX; moved = false; });
  layer.addEventListener('pointerup', e=>{ const dx = e.clientX - sx; moved = Math.abs(dx) > 10; if(Math.abs(dx) > 50 && list.length > 1) go((dx < 0 ? 1 : -1) * (isRtl() ? -1 : 1)); });
  // A tap outside the photo or on the photo itself puts it back.
  layer.addEventListener('click', e=>{ if(moved) return; if(e.target === layer || e.target.tagName === 'IMG') close(); });
  document.addEventListener('keydown', key, true);
  paint();
  document.body.appendChild(layer);
  const big = layer.querySelector('img');
  if(from && !still && big.animate){
    big.style.opacity = '0';
    const grow = ()=>{ const at = flip(big, from); big.style.opacity = ''; if(at) big.animate([{transform:at, borderRadius:'24px'}, {transform:'none', borderRadius:'14px'}], {duration:380, easing:'cubic-bezier(.32,.72,0,1)'}); };
    (big.decode ? big.decode() : Promise.resolve()).then(grow, grow);
  }
  layer.querySelector('.rc-viewer-close')?.focus({preventScroll:true});
}
async function recipePhotoDelete(id){
  if(offlineBlocked()) return;
  if(!(await showConfirm(esc(rt('deletePhoto')), {okLabel:t('delete')}))) return;
  const r = await api('recipes/' + recipeBook.id + '/photos/' + id, {method:'DELETE'});
  if(!r.ok){ toast(t('saveFailed'), 'error'); return; }
  toast(rt('photoDeleted'));
  recipeBook.photos = null; recipeBook.raw = null;
  recipeLoad();
}
/* Copy image (2026-12-08, Rozh): the photo goes to the clipboard as a PNG, to paste in WhatsApp or a
   document. The clipboard is asked at once, in the tap, with the picture still loading (Safari needs that). */
function recipeCopyImage(url, name = ''){
  if(!url){ toast(rt('copyImageFailed'), 'error'); return; }
  const png = (async()=>{
    const res = await fetch(photoSrc(url), {mode:'cors'});
    if(!res.ok) throw new Error('photo ' + res.status);
    const bmp = await window.createImageBitmap(await res.blob());
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return await new Promise((ok, no)=>c.toBlob(b=>b ? ok(b) : no(new Error('png')), 'image/png'));
  })();
  const done = ()=>{ haptic('success'); toast(rt('imageCopied')); };
  const failed = e=>{ console.warn('Copy image failed', e); toast(rt('copyImageFailed'), 'error'); };
  // In the Mac app the page can't put pictures on the clipboard: the app does it (2026-12-08).
  const mac = window.webkit?.messageHandlers?.ricotta;
  if(mac && document.documentElement.classList.contains('mac-shell')){
    png.then(b=>new Promise((ok, no)=>{ const r = new FileReader(); r.onload = ()=>ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); }))
      .then(b64=>{ mac.postMessage({kind:'copy-image', png:b64}); done(); }).catch(failed);
    return;
  }
  // A phone that can't copy pictures gets the share sheet with the photo (it has Copy and Save Image).
  const share = e=>png.then(b=>{
    const file = new File([b], (name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'recipe') + '.png', {type:'image/png'});
    if(!navigator.canShare?.({files:[file]})) throw e;
    return navigator.share({files:[file]});
  }).catch(err=>{ if(err?.name !== 'AbortError') failed(err); });
  if(!navigator.clipboard?.write || typeof window.ClipboardItem === 'undefined'){ share(new Error('no clipboard')); return; }
  navigator.clipboard.write([new window.ClipboardItem({'image/png':png})]).then(done).catch(share);
}
/* The same copy without its own messages (used before WhatsApp opens); true when the photo was copied. */
async function recipeCopyImageQuiet(url){
  try{
    const res = await fetch(photoSrc(url), {mode:'cors'});
    if(!res.ok) return false;
    const bmp = await window.createImageBitmap(await res.blob());
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    const b = await new Promise(ok=>c.toBlob(ok, 'image/png'));
    if(!b) return false;
    const mac = window.webkit?.messageHandlers?.ricotta;
    if(mac && document.documentElement.classList.contains('mac-shell')){
      const b64 = await new Promise((ok, no)=>{ const r = new FileReader(); r.onload = ()=>ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
      mac.postMessage({kind:'copy-image', png:b64}); return true;
    }
    if(!navigator.clipboard?.write || typeof window.ClipboardItem === 'undefined') return false;
    await navigator.clipboard.write([new window.ClipboardItem({'image/png':b})]);
    return true;
  }catch(_){ return false; }
}
const recipePhotoUrl = id=>id ? recipeBook.photos?.list?.find(p=>p.id === id)?.url : (recipeBook.photos?.list?.[0]?.url || recipeBook.data?.covers?.[recipeBook.id]);
function recipePhotoMenu(el){
  const id = el.dataset.rcPhoto;
  recipeMenu(el, [['view', rt('viewPhoto'), ICON_SEARCH, false, ()=>recipePhotoView(id)], ['copy', rt('copyImage'), ICON_COPY, false, ()=>recipeCopyImage(recipePhotoUrl(id), recipeCurrent()?.name || '')], ['delete', t('delete'), ICON_DELETE, true, ()=>recipePhotoDelete(id)]]);
}
/* Photos stay in their saved positions. Tap to view; right-click or hold for options. */
function recipeBindPhotos(){
  document.querySelectorAll('[data-rc-photo-add]').forEach(b=>b.onclick = ()=>document.getElementById('rcPhoto')?.click());
  document.querySelectorAll('#rcPhotos [data-rc-photo]').forEach(el=>{
    el.onclick = ()=>recipePhotoView(el.dataset.rcPhoto, el.querySelector('img') || el);
    recipeHold(el, recipePhotoMenu);
  });
  const hero = document.getElementById('rcHeroPhoto');
  if(hero){
    const view = ()=>recipePhotoView(undefined, hero.querySelector('.rc-hero-img') || hero);
    hero.onclick = view;
    recipeHold(hero, el=>recipeMenu(el,[['view',rt('viewPhoto'),ICON_SEARCH,false,view], ['copy', rt('copyImage'), ICON_COPY, false, ()=>recipeCopyImage(recipePhotoUrl())]]));
  }

}

window.addEventListener('beforeunload', e=>{ if(recipeBook.dirty){ e.preventDefault(); e.returnValue = ''; } });

/* Leaving a recipe being written: it is saved first; when it can't be (no name, offline), Ahmad
   chooses to stay or to leave the changes. True when it may be left. */
async function recipeLeave(){
  const r = recipeBook.editing;
  if(r && (recipeBook.dirty || recipeBook.saveJob) && !(r.name.trim() && await recipeSaveAll())){
    if(!(await showConfirm(rt('discard')))) return false;
  }
  clearTimeout(recipeBook.timer);
  recipeBook.editing = null; recipeBook.dirty = false;
  return true;
}
// Back from a recipe goes to the same place in the list (2026-12-08, Rozh); a recipe itself opens at its photo.
const recipeScrollNow = ()=>{ const m = document.getElementById('mainContent'); return {m:m?.scrollTop || 0, w:window.scrollY || 0}; };
function recipeScrollBack(at){
  if(!at) return recipeTop();
  const go = ()=>{ const m = document.getElementById('mainContent'); if(m) m.scrollTop = at.m; window.scrollTo({top:at.w}); };
  go(); requestAnimationFrame(()=>requestAnimationFrame(go));
}
function recipeOpen(id){
  recipeBook.listAt = {...(recipeBook.listAt || {}), [recipeBook.page === 'margins' ? 'margins' : 'list']:recipeScrollNow()};
  recipeBook.back = recipeBook.page === 'margins' ? 'margins' : 'list';
  recipeBook.id = id; recipeBook.page = 'detail';
  render();
  recipeTop();
}
/* A tile whose photo link ran out (after 15 minutes) shows its letter instead. */
function recipeBindThumbs(root){
  root.querySelectorAll('.rc-pic img').forEach(img=>{ img.onerror = ()=>{ const b = document.createElement('b'); b.textContent = img.dataset.letter || '?'; img.replaceWith(b); }; });
}
/* ---------- Check all last prices (on Items) ----------
   The last price paid for every item comes from Ricotta Restaurant's invoices: Rico reads them every 15
   minutes. The button reads them now; while Rico reads, the page asks every few seconds how it is going,
   then shows the new prices. */
async function recipePricesLoad(){
  const session = recipeSession(), r = await api('rico-prices');
  if(recipeStale(session) || !r.ok) return;
  recipeBook.prices = r.data;
  recipePricesFollow();
  recipePricesDraw();
}
function recipePricesDraw(){
  const bar = document.getElementById('rcPricesBar');
  if(bar) bar.outerHTML = recipePricesBar();
  const b = document.getElementById('rcPrices');
  if(b) b.onclick = recipePricesCheck;
}
/* When the prices were taken, with a clock, in the page's ink (easy to see without being bigger), and
   a round Check now button with the refresh arrows. */
function recipePricesBar(){
  const p = recipeBook.prices, busy = recipeBook.pricesBusy || !!p?.state;
  const when = recipePricesWhen(recipeBook.data?.pricesDay) || (p ? rt('pricesNever') : '');
  return `<div class="rc-prices" id="rcPricesBar"><span class="rc-prices-when">${ICON_CLOCK_SM}<span>${esc(busy ? rt('pricesReading') : when)}</span></span>
    <button type="button" class="rc-prices-btn" id="rcPrices" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? '<i class="rr-spin" aria-hidden="true"></i>' : ICON_REFRESH}<span>${esc(rt('pricesCheck'))}</span></button></div>`;
}
const ICON_CLOCK_SM = '<svg class="rc-clock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><circle cx="12" cy="12" r="11" fill="url(#rcClockShine)"/><defs><linearGradient id="rcClockShine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="M12 6.5V12l3.6 2.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
async function recipePricesCheck(){
  if(offlineBlocked()) return;
  if(recipeBook.pricesBusy || recipeBook.prices?.state) return;
  recipeBook.pricesBusy = true; recipePricesDraw();
  const session = recipeSession(), r = await api('rico-prices', {method:'POST', body:{}});
  if(recipeStale(session)) return;   // signed out meanwhile: the next session starts with its own state
  recipeBook.pricesBusy = false;
  if(!r.ok){ toast(t('loadFailed'), 'error'); recipePricesDraw(); return; }
  // The prices the server has now are taken today, whatever Rico answers.
  recipeBook.pricesForce = true;
  if(r.data.prices) recipeBook.prices = r.data.prices;
  const err = r.data.error;
  if(err === 'rico_off') toast(rt('pricesRicoOff'), 'error');
  else if(err === 'rico_old') toast(rt('pricesRicoOld'), 'error');
  else if(err === 'cloud_failed') toast(rt('pricesFailed'), 'error');
  else if(!recipeBook.prices?.state) toast(rt('pricesDone'));
  if(!recipeBook.prices?.state) recipeLoad();
  recipePricesFollow();
  recipePricesDraw();
}
/* While Rico reads (asked or running), asks again every 3 seconds; when he is done, the prices load again. */
function recipePricesFollow(){
  clearTimeout(recipeBook.pricesPoll);
  if(!recipeBook.prices?.state) return;
  const askedAt = recipeBook.prices.askedAt, session = recipeSession();
  recipeBook.pricesPoll = setTimeout(async ()=>{
    if(recipeStale(session)) return;
    const r = await api('rico-prices');
    if(recipeStale(session)) return;
    if(r.ok) recipeBook.prices = r.data;
    if(r.ok && !r.data.state){
      const res = r.data.result;
      if(r.data.timedOut) toast(rt('pricesRicoOff'), 'error');
      else if(res && res.ok === false) toast(rt('pricesFailed'), 'error');
      else if(r.data.doneAt && (!askedAt || r.data.doneAt >= askedAt)){ toast(rt('pricesDone')); recipeBook.pricesForce = true; recipeLoad(); }
    }
    recipePricesFollow();
    recipePricesDraw();
  }, 3000);
}

/* The category list in the form: picking one saves; Ask Rico opens Rico with the question written. */
function recipeBindCategory(){
  const r = recipeBook.editing;
  const sel = document.getElementById('rcCategory');
  if(sel && r) sel.onchange = ()=>{ r.data.category = sel.value; recipeChange(); haptic('light'); };
  document.querySelectorAll('[data-rc-ask-cat]').forEach(b=>b.onclick = ()=>recipeAskRicoFor(rt('askCatQ')));
}
function attachRecipeEvents(){
  const on = (id, fn)=>{ const el = document.getElementById(id); if(el) el.onclick = fn; };
  const all = (sel, fn)=>document.querySelectorAll(sel).forEach(fn);
  recipeBindRows(document);
  recipeBindWhy();
  on('rcRetry', ()=>{ recipeBook.error = false; recipeLoad(); render(); });
  on('rcNew', ()=>recipeNew(recipeBook.group));
  on('rcGoItems', ()=>goView('recipeItems'));
  on('rcPrices', recipePricesCheck);
  on('rcBack', ()=>{ const from = recipeBook.page; recipeBook.page = from === 'detail' && recipeBook.back === 'margins' ? 'margins' : 'list'; recipeBook.back = 'list'; render(); recipeScrollBack(from === 'detail' ? recipeBook.listAt?.[recipeBook.page] : null); });
  on('rcMargins', ()=>{ recipeBook.page = 'margins'; render(); recipeTop(); });
  all('[data-rc-sort]', b=>b.onclick = ()=>{ recipeBook.boardSort = b.dataset.rcSort; haptic('light'); render(); });
  all('[data-rc-group]', b=>b.onclick = ()=>{
    recipeBook.group = recipeBook.group === b.dataset.rcGroup ? '' : b.dataset.rcGroup;
    all('[data-rc-group]', x=>{ const v = recipeBook.group === x.dataset.rcGroup; x.classList.toggle('active', v); x.setAttribute('aria-pressed', String(v)); });
    const list = document.getElementById('rcList');
    if(list){ list.innerHTML = recipeListHtml(); recipeBindRows(list); }
  });
  on('rcAlertsRead', async ()=>{
    const r = await api('recipes/alerts/read', {method:'POST', body:{}});
    if(!r.ok){ toast(t('saveFailed'), 'error'); return; }
    (recipeBook.data.alerts || []).forEach(a=>{ a.read = true; });
    render();
  });
  const search = document.getElementById('rcSearch');
  if(search) search.oninput = ()=>{
    recipeBook.query = search.value;
    const list = document.getElementById('rcList');
    if(list){ list.innerHTML = recipeListHtml(); recipeBindRows(list); }
  };
  const ingSearch = document.getElementById('rcIngSearch');
  if(ingSearch) ingSearch.oninput = ()=>{
    recipeBook.ingQuery = ingSearch.value;
    const list = document.getElementById('rcIngList');
    if(list){ list.innerHTML = recipeIngListHtml(); recipeBindRows(list); }
  };
  on('rcIngredientNew', ()=>recipeIngredientForm());
  if(state.view === 'recipeItems') return;

  // A recipe's page
  const current = recipeBook.page === 'detail' && !recipeBook.editing ? recipeCurrent() : null;
  if(current && recipeBook.photos?.id !== current.id) recipePhotos();
  if(current) recipeBindShare(current);
  on('rcEdit', ()=>{ const r = recipeCurrent(); if(r) recipeEdit(r); });
  const photo = document.getElementById('rcPhoto');
  if(photo) photo.onchange = ()=>{ recipeUpload(photo.files[0]); photo.value = ''; };
  recipeBindPhotos();

  // Writing a recipe
  if(!recipeBook.editing) return;
  const r = recipeBook.editing, d = r.data;
  const redraw = ()=>{ recipeChange(); render(); };
  on('rcDone', async ()=>{
    if(!r.name.trim()){ toast(rt('required'), 'error'); const n = document.getElementById('rcName'); n?.focus(); n?.scrollIntoView({block:'center', behavior:'smooth'}); return; }
    if(!recipeBook.dirty && !r.version){ recipeBook.dirty = true; }
    if(await recipeSaveAll(true) && recipeBook.editing === r){ recipeBook.editing = null; recipeBook.id = r.id; recipeBook.page = 'detail'; recipeBook.photos = null; haptic('success'); toast(rt('savedToast')); render(); recipeTop(); }
  });
  on('rcEditBack', async ()=>{
    if(!(await recipeLeave())) return;
    recipeBook.page = r.version && recipeBook.data.recipes.some(x=>x.id === r.id) ? 'detail' : 'list';
    render();
  });
  on('rcDeleteRecipe', ()=>recipeDelete(r));
  const name = document.getElementById('rcName');
  if(name){ name.oninput = ()=>{ r.name = name.value; recipeChange(); }; if(!r.version && !r.name) setTimeout(()=>name.focus({preventScroll:true}), 0); }
  recipeBindCategory();
  const notes = document.querySelector('[data-rc-field="notes"]');
  if(notes) notes.oninput = ()=>{ d.notes = notes.value; recipeGrow(notes); recipeChange(); };
  const price = document.getElementById('rcPrice');
  if(price) price.oninput = ()=>{ const v = numRead(price.value); d.price = v ? Math.round(v) : null; recipeChange(); recipeRefreshLive(); };
  all('[data-rc-qty]', el=>el.oninput = ()=>{
    const v = numRead(el.value);   // tidied by numbers.js: Latin digits, the point, thousands commas
    d.lines[Number(el.dataset.rcQty)].qty = v ? Math.min(999999, Math.round(v * 1000) / 1000) : null;
    recipeChange(); recipeRefreshLive();
  });
  all('[data-rc-unit]', el=>el.onchange = ()=>{ d.lines[Number(el.dataset.rcUnit)].unit = el.value; recipeChange(); recipeRefreshLive(); });
  all('[data-rc-step]', el=>el.oninput = ()=>{ d.steps[Number(el.dataset.rcStep)] = el.value; recipeGrow(el); recipeChange(); });
  all('textarea.rc-grow', recipeGrow);
  // Each button removes its own line, once: the line is found again by itself (not by its place, which
  // moves when another line goes first), and a second tap while it fades does nothing.
  const removing = new Set();
  all('[data-rc-remove]', b=>{
    const target = d.lines[Number(b.dataset.rcRemove)];
    b.onclick = ()=>{
      if(!target || removing.has(target)) return;
      removing.add(target); b.disabled = true;
      const line = b.closest('.rc-eline'), go = ()=>{
        const k = d.lines.indexOf(target);
        if(k < 0 || recipeBook.editing !== r) return;
        d.lines.splice(k, 1); recipeBook.fresh.clear(); redraw();
      };
      if(line?.animate && !reducedMotion()) line.animate([{opacity:1}, {opacity:0}], {duration:140, easing:'ease-in', fill:'forwards'}).finished.then(go, go); else go();
    };
  });
  all('[data-rc-delstep]', b=>b.onclick = ()=>{ d.steps.splice(Number(b.dataset.rcDelstep), 1); if(!d.steps.length) d.steps.push(''); redraw(); });
  on('rcAddStep', ()=>{ if(d.steps.length < 60){ d.steps.push(''); redraw(); setTimeout(()=>document.getElementById('rcStep' + (d.steps.length - 1))?.focus(), 0); } });
  const addLine = ing=>{
    if(!ing || d.lines.length >= 100 || d.lines.some(l=>l.ingredient === ing.id)) return;
    d.lines.push({ingredient:ing.id, qty:null, unit:recipeStartUnit(ing)});
    recipeBook.fresh.add(d.lines.length - 1);
    redraw();
    setTimeout(()=>{ const q = document.querySelector(`[data-rc-qty="${d.lines.length - 1}"]`); q?.focus(); q?.scrollIntoView({block:'center', behavior:'smooth'}); }, 0);
  };
  on('rcAddLine', ()=>recipePickItem(addLine));
}

/* ---------- Rozh's picks (2026-12-08) ----------
   Three looks for the recipe list (Settings, on this phone: Big squares by default, Two a row, Small
   rows), the card stack (off by default), Items easier to read, the margin board, cost over time, a
   recipe card for a new barista on WhatsApp, and allergy labels found from the item names. */
const RECIPE_LOOKS = ['big', 'two', 'rows'];
function recipeLook(){
  const v = lget(deviceSettingKey('recipeLook'));
  return RECIPE_LOOKS.includes(v) ? v : featureOn('recipeCompact') ? 'rows' : 'big';
}
function recipeSetLook(v){
  if(!RECIPE_LOOKS.includes(v)) return;
  lset(deviceSettingKey('recipeLook'), v);
  lset(deviceSettingKey('recipeCompact'), null);   // the older Small recipe list switch, now one of the looks
}
/* Price details on the recipe photos: 'hover' (when the cursor is on a card) or 'always'. A phone has no
   cursor, so it always shows them. */
function recipeInfoMode(){
  if(!matchMedia('(hover:hover) and (pointer:fine)').matches) return 'always';
  return lget(deviceSettingKey('recipeInfo')) === 'always' ? 'always' : 'hover';
}
function renderRecipeInfoRow(){
  if(!matchMedia('(hover:hover) and (pointer:fine)').matches) return '';
  const cur = recipeInfoMode();
  return `<div class="dark-row" id="setRecipeInfo"><div class="set-head">${setIcon('recipeInfo')}<span>${esc(t('feat_recipeInfo'))}<small>${esc(t('feat_recipeInfo_hint'))}</small></span></div>
    <div class="pill-seg dark-seg" role="radiogroup" aria-label="${esc(t('feat_recipeInfo'))}">${['hover', 'always'].map(v=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${cur === v}" data-rc-info="${v}">${esc(t('recipeInfo_' + v))}</button>`).join('')}</div></div>`;
}
function renderRecipeLookRow(){
  const look = recipeLook();
  return `<div class="dark-row" id="setRecipeLook"><div class="set-head">${setIcon('recipeCompact')}<span>${esc(t('feat_recipeLook'))}<small>${esc(t('feat_recipeLook_hint'))}</small></span></div>
    <div class="pill-seg dark-seg" role="radiogroup" aria-label="${esc(t('feat_recipeLook'))}">${RECIPE_LOOKS.map(v=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${look === v}" data-rc-look="${v}">${esc(rt('look_' + v))}</button>`).join('')}</div></div>`;
}
function attachRecipeLookRow(){
  document.querySelectorAll('[data-rc-info]').forEach(b=>b.onclick = ()=>{
    lset(deviceSettingKey('recipeInfo'), b.dataset.rcInfo); haptic('light');
    document.querySelectorAll('[data-rc-info]').forEach(x=>x.setAttribute('aria-checked', String(x === b)));
  });
  document.querySelectorAll('[data-rc-look]').forEach(b=>b.onclick = ()=>{
    recipeSetLook(b.dataset.rcLook); haptic('light');
    document.querySelectorAll('[data-rc-look]').forEach(x=>x.setAttribute('aria-checked', String(x === b)));
  });
}

/* Allergy labels: n nuts, d dairy, g gluten, e eggs, s soy, f fish (recipe-cost.js finds them). */
const recipeAllergyOf = ing=>ing ? RC().allergiesOf(ing) : '';
function recipeAllergyChips(codes, big){
  return codes ? `<span class="rc-allergies">${[...codes].map(c=>`<span class="rc-allergy${big ? ' big' : ''}">${esc(rt('al_' + c))}</span>`).join('')}</span>` : '';
}
function recipeAllergiesFor(r){
  const set = new Set();
  for(const l of r.data.lines || []) for(const c of recipeAllergyOf(recipeIngredient(l.ingredient))) set.add(c);
  return RC().ALLERGENS.map(a=>a.id).filter(c=>set.has(c)).join('');
}
function recipeAllergyRow(r){
  const codes = recipeAllergiesFor(r);
  return codes ? `<div class="rc-allergy-row">${recipeAllergyChips(codes, true)}<small>${esc(rt('allergyFound'))}</small></div>` : '';
}

/* ---------- The card stack (Settings, off by default) ----------
   One big card at a time; swipe it away (left or right) and the next one comes up; after the last, the
   first again. Tap opens the recipe, hold gives its menu. Up and down still scrolls the page. */
function recipeStackHtml(rows){
  const key = recipeBook.group + '|' + recipeBook.query;
  if(recipeBook.stack?.key !== key) recipeBook.stack = {key, top:0};
  recipeBook.stack.top = Math.min(recipeBook.stack.top, rows.length - 1);
  const card = ({r, c}, i)=>{
    const st = recipeState(c);
    return `<button type="button" class="rc-stack-card" data-rc-open="${esc(r.id)}" data-i="${i}" aria-haspopup="menu">${recipePic(r, 'rc-thumb')}
      <span class="rc-onphoto"><b dir="auto">${esc(r.name)}</b><span>${r.data.price ? `<b>${esc(recipeMoney(r.data.price))}</b>` : ''}<small>${esc(st.text)}</small></span></span></button>`;
  };
  // Frosted coverflow (2026-12-08, Rozh's pick C): the chosen recipe in the middle, the ones beside it
  // turned away behind frosted glass, glass dots under it that stretch like a drop of water.
  const dots = rows.length > 1 && rows.length <= 12 ? `<div class="rc-flow-dots" aria-hidden="true">${rows.map(()=>'<i></i>').join('')}<span class="rc-flow-blob"></span></div>` : '';
  return `<div class="rc-flow"><div class="rc-stack" id="rcStack" style="--n:${rows.length}">${rows.map(card).join('')}</div>${dots}</div>
    <p class="rc-stack-count" id="rcStackCount" aria-live="polite"></p><p class="rc-hint">${esc(rt('stackHint'))}</p>`;
}
function recipeBindStack(root){
  const stack = (root.id === 'rcStack' ? root : root.querySelector('#rcStack'));
  if(!stack) return;
  const cards = [...stack.querySelectorAll('.rc-stack-card')], n = cards.length, count = document.getElementById('rcStackCount');
  const blob = stack.parentElement?.querySelector('.rc-flow-blob');
  const rtl = document.documentElement.classList.contains('rtl') ? -1 : 1;
  let p = recipeBook.stack.top, v = 0, target = p, raf = 0, drag = null, moved = false;
  const paint = ()=>{
    cards.forEach((c, i)=>{
      const d = i - p, a = Math.abs(d), turn = Math.max(-1, Math.min(1, d));
      c.style.transform = `translateX(${d * 62 * rtl}%) rotateY(${-turn * 38 * rtl}deg) scale(${1 - Math.min(a, 1.5) * .14})`;
      c.style.zIndex = String(50 - Math.round(a * 2));
      c.style.filter = a > .01 ? `blur(${(Math.min(a, 1) * 2).toFixed(2)}px) saturate(${(1 - Math.min(a, 1) * .3).toFixed(2)})` : '';
      c.style.visibility = a > 2.4 ? 'hidden' : '';
      c.style.setProperty('--fog', Math.min(a, 1).toFixed(3));
    });
    if(blob){
      const q = Math.max(0, Math.min(n - 1, p)), lo = Math.min(n - 2, Math.floor(q)), fr = q - lo, step = 14, x0 = lo * step;
      const start = x0 + Math.max(0, fr - .5) * 2 * step, end = x0 + 6 + Math.min(1, fr * 2) * step;
      blob.style.insetInlineStart = (9 + start) + 'px'; blob.style.width = (end - start) + 'px';
    }
  };
  const settle = ()=>{
    const top = Math.round(target);
    cards.forEach((c, i)=>{ c.tabIndex = i === top ? 0 : -1; c.setAttribute('aria-hidden', String(i !== top)); });
    if(top !== recipeBook.stack.top) haptic('light');
    recipeBook.stack.top = top;
    if(count) count.textContent = n > 1 ? rt('stackCount')(top + 1, n) : '';
  };
  const tick = ()=>{
    // A soft spring toward the chosen recipe.
    v = (v + (target - p) * .085) * .74; p += v;
    if(Math.abs(target - p) < .001 && Math.abs(v) < .001){ p = target; v = 0; raf = 0; paint(); return; }
    paint(); raf = requestAnimationFrame(tick);
  };
  const go = t=>{
    target = Math.max(0, Math.min(n - 1, t)); settle();
    if(reducedMotion()){ p = target; paint(); return; }
    if(!raf) raf = requestAnimationFrame(tick);
  };
  paint(); settle();
  if(n < 2) return;
  // A tap on a recipe beside the middle one brings it to the middle instead of opening it.
  stack.addEventListener('click', e=>{
    const c = e.target.closest('.rc-stack-card');
    if(moved || (c && +c.dataset.i !== Math.round(target))){ e.stopPropagation(); e.preventDefault(); if(!moved && c) go(+c.dataset.i); }
    moved = false;
  }, true);
  stack.addEventListener('pointerdown', e=>{
    if(e.pointerType === 'mouse' && e.button !== 0) return;
    drag = {x:e.clientX, y:e.clientY, id:e.pointerId, p0:p, on:false, vx:0, last:e.clientX}; moved = false;
  });
  stack.addEventListener('pointermove', e=>{
    if(!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if(!drag.on){
      if(Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)){ drag = null; return; }
      if(Math.abs(dx) < 8) return;
      drag.on = true; moved = true; stack.setPointerCapture?.(e.pointerId); cancelAnimationFrame(raf); raf = 0; v = 0;
    }
    const w = (stack.clientWidth || 300) * .62;
    let np = drag.p0 - dx * rtl / w;
    if(np < 0) np *= .3; else if(np > n - 1) np = n - 1 + (np - n + 1) * .3;   // a little give at the ends
    drag.vx = e.clientX - drag.last; drag.last = e.clientX;
    p = np; paint();
  });
  const end = e=>{
    if(!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if(!d.on) return;
    const fling = d.vx * rtl < -4 ? 1 : d.vx * rtl > 4 ? -1 : 0;
    go(fling ? Math.round(d.p0) + fling : Math.round(p));
    setTimeout(()=>{ moved = false; }, 0);
  };
  stack.addEventListener('pointerup', end);
  stack.addEventListener('pointercancel', end);
  stack.addEventListener('keydown', e=>{
    const k = e.key === 'ArrowRight' ? rtl : e.key === 'ArrowLeft' ? -rtl : 0;
    if(k){ e.preventDefault(); go(Math.round(target) + k); cards[Math.round(target)]?.focus({preventScroll:true}); }
  });
}

/* ---------- Margin board ----------
   Every recipe in one list with a coloured bar, lowest margin first (or highest, or by category); the
   ones under the minimum say the menu price that would keep it. Recipes without a cost yet come last. */
function recipeBoardStats(){
  const min = recipeBook.data.marginMin ?? RC().MARGIN_MIN;
  const all = recipeBook.data.recipes.map(r=>({r, c:recipeCostOf(r)}));
  const known = all.filter(x=>x.c.complete && x.c.margin !== null);
  return {min, all, known, none:all.filter(x=>!known.includes(x)), under:known.filter(x=>x.c.margin < min).length,
    avg:known.length ? Math.round(known.reduce((s, x)=>s + x.c.margin, 0) / known.length) : null};
}
/* Profit by recipe (2026-12-08, Rozh): a round button beside the big title's Search, not a card in the list.
   Only on the recipe list, once two recipes have a cost. */
function recipeHeadingButton(){
  if(!recipeBook.data || recipeBook.editing || recipeBook.page !== 'list') return '';
  return recipeBoardLink();
}
const ICON_PROFIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h16"/><path d="M7 15v-3"/><path d="M12 15V8"/><path d="M17 15V5"/></svg>';
function recipeBoardLink(){
  const s = recipeBoardStats();
  if(s.known.length < 2) return '';
  return `<button type="button" class="heading-search rc-profit-btn" id="rcMargins" aria-label="${esc(rt('marginsTitle'))}" title="${esc(rt('marginsTitle'))}">${ICON_PROFIT}${s.under ? `<i class="rc-profit-dot" aria-hidden="true"></i>` : ''}</button>`;
}
/* Profit by recipe (Rozh's pick P1, 2026-12-08): a big average with one strip of how many recipes are
   under the goal, near it and well over it; then one row per recipe with a bar (grey is the cost, green
   or orange is what is kept), its cost and menu price, and the price that would reach the goal. */
function recipeMarginsPage(){
  const s = recipeBoardStats(), sort = recipeBook.boardSort || 'low', menu = n=>Math.ceil(n / 500) * 500;
  const tone = c=>c.margin < 0 ? 'red' : c.margin < s.min ? 'amber' : 'green';
  const sorted = [...s.known].sort((a, b)=>sort === 'high' ? b.c.margin - a.c.margin : a.c.margin - b.c.margin);
  const pct = n=>recipeLtr(n + '%');
  const row = ({r, c})=>{
    const keep = c.margin < s.min && c.cost > 0 && s.min < 100 ? rt('boardPriceFor')(pct(s.min), recipeMoney(menu(c.cost / (1 - s.min / 100)))) : '';
    const kept = Math.max(0, Math.min(100, c.margin));
    return `<button type="button" class="rc-li rc-prow" data-rc-open="${esc(r.id)}" aria-haspopup="menu">${recipePic(r, 'rc-thumb rc-xs')}
      <span class="rc-prow-main"><span class="rc-prow-top"><span class="rc-rrow-name" dir="auto">${esc(r.name)}</span><b class="rc-ppct ${tone(c)}">${esc(pct(c.margin))}</b></span>
      <span class="rc-pbar" aria-hidden="true"><i class="rc-pbar-cost" style="width:${100 - kept}%"></i><i class="rc-pbar-keep ${tone(c)}" style="width:${kept}%"></i></span>
      ${c.cost > 0 && r.data.price ? `<span class="rc-prow-meta"><span>${esc(rt('costOnly')(recipeMoney(Math.round(c.cost))))}</span><span>${esc(rt('sellsOnly')(recipeMoney(r.data.price)))}</span></span>` : ''}
      ${keep ? `<small class="rc-prow-keep">${esc(keep)}</small>` : ''}</span></button>`;
  };
  const list = rows=>`<div class="rc-list rc-plist">${rows.map(row).join('')}</div>`;
  const body = sort === 'cat' ? recipeGroups(sorted).map(g=>`<h3 class="section-title" dir="auto">${esc(g.cat?.name || rt('noGroup'))}</h3>${list(g.rows)}`).join('') : list(sorted);
  const none = s.none.length ? `<h3 class="section-title">${esc(rt('boardNoCost'))}</h3><div class="rc-list">${s.none.map(({r, c})=>`<button type="button" class="rc-li rc-prow rc-prow-none" data-rc-open="${esc(r.id)}">${recipePic(r, 'rc-thumb rc-xs')}<span class="rc-li-main"><span class="rc-rrow-name" dir="auto">${esc(r.name)}</span><small class="rc-tile-state ${recipeState(c).tone}">${esc(recipeState(c).text)}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>`).join('')}</div>` : '';
  const hi = s.min + 10, low = s.known.filter(x=>x.c.margin < s.min).length, high = s.known.filter(x=>x.c.margin >= hi).length, mid = s.known.length - low - high;
  const bands = [['low', low, rt('bandLow')(low, pct(s.min))], ['mid', mid, rt('bandMid')(mid, pct(s.min), pct(hi))], ['high', high, rt('bandHigh')(high, pct(hi))]];
  return `<div class="rc-subhead"><button type="button" class="rc-pill-btn" id="rcBack" aria-label="${esc(rt('backToRecipes'))}">${ICON_BACK}</button><h2>${esc(rt('marginsTitle'))}</h2></div>
    <section class="rc-psum2"><div class="rc-psum-big"><b>${s.avg === null ? '–' : esc(pct(s.avg))}</b><span>${esc(rt('avgKept')(s.known.length))}</span></div>
      <div class="rc-pstrip" aria-hidden="true">${bands.filter(b=>b[1]).map(([k, n])=>`<i class="${k}" style="flex:${n}"></i>`).join('')}</div>
      <div class="rc-plegend">${bands.filter(b=>b[1]).map(([k, , label])=>`<span><i class="${k}"></i>${esc(label)}</span>`).join('')}</div></section>
    <div class="pill-seg rc-board-sort" role="radiogroup" aria-label="${esc(rt('marginsTitle'))}">${['low', 'high', 'cat'].map(v=>`<button type="button" role="radio" class="pill-seg-btn" aria-checked="${sort === v}" data-rc-sort="${v}">${esc(rt('sort_' + v))}</button>`).join('')}</div>
    ${body}${none}`;
}

/* ---------- Cost over time ----------
   How a recipe's cost moved over the receipts kept (60 days): every price paid for its items (the
   server's history), or, before the server sends it, the prices this phone has seen day by day. Each
   line keeps today's amount; only the prices move. Under the chart, the price changes that moved it most. */
const RECIPE_LOG_DAYS = 60;
function recipeLogPrices(prices){
  const old = lget('rcPriceLog'), log = old?.account === state.account && old.items ? old : {account:state.account, items:{}};
  const today = new Date().toISOString().slice(0, 10), cut = new Date(Date.now() - RECIPE_LOG_DAYS * 86400000).toISOString().slice(0, 10);
  let changed = false;
  for(const [name, p] of Object.entries(prices || {})){
    if(!(p?.perBase > 0)) continue;
    const v = Math.round(p.perBase * 1000) / 1000, day = String(p.day || today).slice(0, 10), list = log.items[name] || (log.items[name] = []);
    if(list.length && (list.at(-1)[1] === v || list.at(-1)[0] > day)) continue;
    if(list.length && list.at(-1)[0] === day) list.at(-1)[1] = v; else list.push([day, v]);
    changed = true;
  }
  for(const k of Object.keys(log.items)){ const keep = log.items[k].filter(x=>x[0] >= cut); if(keep.length !== log.items[k].length){ log.items[k] = keep.length ? keep : log.items[k].slice(-1); changed = true; } }
  if(changed) lset('rcPriceLog', log);
}
function recipeHistory(){
  const h = recipeBook.data?.history;
  if(h && Object.keys(h).length) return h;
  const log = lget('rcPriceLog');
  return log?.account === state.account ? log.items || {} : {};
}
function recipeTrend(c){
  if(!c.complete) return null;
  const H = recipeHistory();
  const moving = c.lines.filter(l=>l.status === 'ok' && !l.free && !l.byHand && l.baseQty > 0 && H[l.stockItem]?.length);
  if(!moving.length) return null;
  const at = (l, day)=>{ const list = H[l.stockItem]; let v = list[0][1]; for(const [d, p] of list){ if(d <= day) v = p; else break; } return v; };
  const fixed = c.lines.filter(l=>l.status === 'ok' && !moving.includes(l)).reduce((s, l)=>s + (Number(l.cost) || 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const days = [...new Set(moving.flatMap(l=>H[l.stockItem].map(p=>p[0])))].filter(d=>d <= today).sort();
  const points = days.map(day=>[day, fixed + moving.reduce((s, l)=>s + l.baseQty * at(l, day), 0)]);
  if(!points.length || points.at(-1)[0] !== today) points.push([today, c.total]);
  else points.at(-1)[1] = c.total;
  const events = [];
  for(const l of moving){
    const list = H[l.stockItem];
    for(let k = 1; k < list.length; k++) if(list[k][1] !== list[k - 1][1]) events.push({day:list[k][0], name:l.name, base:l.base, from:list[k - 1][1], to:list[k][1], effect:l.baseQty * (list[k][1] - list[k - 1][1])});
  }
  const top = events.filter(e=>Math.abs(e.effect) >= 10).sort((a, b)=>Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 3).sort((a, b)=>b.day.localeCompare(a.day));
  return {points, events:top};
}
/* Then and now, 2026-12-11 (Rozh: "i dont like charts"): no chart. The cost on the first day we know of
   and today's cost side by side, with an arrow between them in the colour of the change; the list of
   price changes under it says why. */
function recipeThenNow(first, now, change){
  const dir = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  return `<div class="rc-thennow ${dir}"><div class="rc-tn-box"><small>${esc(recipeDay(first[0]))}</small><b>${esc(recipeMoney(Math.round(first[1] / 50) * 50))}</b></div>
    <span class="rc-tn-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
    <div class="rc-tn-box now"><small>${esc(rt('today'))}</small><b>${esc(recipeMoney(now))}</b></div></div>`;
}
function recipeTrendHtml(c){
  const tr = recipeTrend(c);
  if(!tr) return '';
  const first = tr.points[0], change = Math.round((c.total - first[1]) / 50) * 50;
  const since = tr.points.length < 2 ? '' : change > 0 ? `<span class="rc-trend-chg up">${esc(rt('since')('+' + recipeMoney(change), recipeDay(first[0])))}</span>`
    : change < 0 ? `<span class="rc-trend-chg down">${esc(rt('since')('−' + recipeMoney(-change), recipeDay(first[0])))}</span>`
    : `<span class="rc-trend-chg">${esc(rt('noChange')(recipeDay(first[0])))}</span>`;
  const ev = e=>{
    const a = recipePriceShort({perBase:e.from, base:e.base}), b = recipePriceShort({perBase:e.to, base:e.base});
    const eff = (e.effect > 0 ? '+' : '−') + recipeMoney(Math.abs(Math.round(e.effect)));
    const up = e.to > e.from;
    return `<div class="rc-tr-row"><span class="rc-tr-day">${esc(recipeDay(e.day))}</span><span class="rc-tr-main"><b dir="auto">${esc(rt(up ? 'trUp' : 'trDown')(recipeLtr(e.name)))}</b><small>${esc(rt('trFromTo')(a, b))}</small></span><span class="rc-tr-eff ${up ? 'up' : 'down'}">${esc(rt('trEffect')(eff))}</span></div>`;
  };
  return `<section class="rc-trend"><div class="rc-trend-head"><b>${esc(rt('costOverTime'))}</b></div>
    <div class="rc-trend-num"><b>${esc(recipeMoney(c.cost))}</b>${since}</div>
    ${tr.points.length > 1 ? recipeThenNow(first, c.cost, change) : `<p class="rc-quiet">${esc(rt('historyFew'))}</p>`}
    ${tr.events.length ? `<div class="rc-trend-why">${tr.events.map(ev).join('')}</div>` : ''}</section>`;
}

/* ---------- Send a recipe on WhatsApp ----------
   For a new barista: the name, what you need with amounts, the steps, the notes and the allergies. No
   costs or prices. With a photo (on a phone that can share files) the share sheet sends the photo with
   the text under it; otherwise the link opens WhatsApp with the text, ready to pick who gets it. */
function recipeShareText(r){
  // Easy to read on a phone (2026-12-08, Rozh): the name in bold, the category under it, then short
  // headed parts with a blank line between them. No brackets, no symbols, no costs or prices.
  const d = r.data, c = recipeCostOf(r), al = recipeAllergiesFor(r), cat = recipeCat(d.category);
  const need = c.lines.map(l=>`• ${l.name || rt('missing')}${Number(l.qty) > 0 ? ' - ' + recipeQty(l.qty) + ' ' + l.unit : ''}`);
  const steps = (d.steps || []).map(x=>x.trim()).filter(Boolean).map((x, i)=>`${i + 1}. ${x}`);
  return [`*${r.name.trim()}*`, ...(cat ? [cat.name] : []),
    ...(need.length ? ['', `*${rt('shareNeed')}*`, ...need] : []),
    ...(steps.length ? ['', `*${rt('shareSteps')}*`, ...steps] : []),
    ...(d.notes?.trim() ? ['', `*${rt('shareNotes')}*`, d.notes.trim()] : []),
    ...(al ? ['', `*${rt('shareAllergy')([...al].map(x=>rt('al_' + x)).join(', '))}*`] : [])].join('\n');
}
function recipeShareLink(text){ return (typeof waOpensApp === 'function' && waOpensApp() ? 'whatsapp://send?text=' : 'https://wa.me/?text=') + encodeURIComponent(text); }
function recipeShareButton(r){
  const opens = typeof waOpensApp === 'function' && waOpensApp();
  return `<a class="rc-wa" id="rcShare" href="${esc(recipeShareLink(recipeShareText(r)))}"${opens ? '' : ' target="_blank" rel="noopener noreferrer"'}>${ICON_WHATSAPP}<span>${esc(rt('share'))}</span></a>`;
}
/* The recipe's photo as a file, made ready when the page opens (sharing should start straight from the tap).
   2026-12-11 (Rozh: the photo did not go with the text): the cover, or the first photo when there is no
   cover; always a JPEG, which WhatsApp takes as a photo; and a tap before it is ready waits for it. */
const recipeShareUrl = r=>recipeBook.data?.covers?.[r.id] || (recipeBook.photos?.id === r.id ? recipeBook.photos.list?.[0]?.url : '') || '';
async function recipeJpeg(blob){
  if(/jpe?g/i.test(blob.type) || typeof globalThis.createImageBitmap !== 'function') return blob;
  try{
    const bmp = await globalThis.createImageBitmap(blob), c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    return await new Promise(res=>c.toBlob(b=>res(b || blob), 'image/jpeg', .9));
  }catch(_){ return blob; }
}
function recipeShareFilePrepare(r){
  const url = recipeShareUrl(r);
  if(!url || !navigator.canShare) return Promise.resolve(null);
  const have = recipeBook.shareFile;
  if(have?.id === r.id && have.url === url) return have.ready;
  const ready = (async()=>{
    try{
      const blob = await recipeJpeg(await (await fetch(photoSrc(url))).blob());
      const file = new File([blob], (r.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'recipe') + '.jpg', {type:'image/jpeg'});
      return navigator.canShare({files:[file]}) ? file : null;
    }catch(_){ return null; }
  })();
  recipeBook.shareFile = {id:r.id, url, ready, file:null};
  ready.then(f=>{ if(recipeBook.shareFile?.ready === ready) Object.assign(recipeBook.shareFile, {file:f, done:true}); });
  return ready;
}
function recipeBindShare(r){
  const a = document.getElementById('rcShare');
  if(!a) return;
  recipeShareFilePrepare(r);
  a.addEventListener('click', e=>{
    const text = recipeShareText(r), url = recipeShareUrl(r);
    /* 2026-12-11 (Rozh, iPhone Home Screen app: still no photo): iPhone drops the photo when text goes
       with it (WebKit bug 251500; WhatsApp sends only the text). So on iPhone the photo is shared alone
       and the recipe text is copied first, to paste under the photo. Android keeps photo + text. */
    const ios = typeof isIOS === 'function' && isIOS();
    const shareData = f=>ios ? {files:[f]} : {files:[f], text};
    const shareWith = f=>{
      if(ios) navigator.clipboard?.writeText?.(text).catch(()=>{});
      return navigator.share(shareData(f))
        .then(()=>{ if(ios) toast(rt('shareTextCopied')); })
        .catch(err=>{ if(err?.name !== 'AbortError') location.href = recipeShareLink(text); });
    };
    const kept = recipeBook.shareFile?.id === r.id && recipeBook.shareFile.url === url ? recipeBook.shareFile : null;
    if(kept?.file && navigator.canShare?.(shareData(kept.file))){ e.preventDefault(); shareWith(kept.file); return; }
    if(url && navigator.canShare && navigator.share && !(kept && kept.file === null && kept.done)){
      // A phone with the photo not ready yet: wait for it (it is read from the device), then share both.
      e.preventDefault();
      if(ios) navigator.clipboard?.writeText?.(text).catch(()=>{}); // copied while the tap still counts
      recipeShareFilePrepare(r).then(f=>{ if(f && navigator.canShare(shareData(f))) shareWith(f); else location.href = recipeShareLink(text); });
      return;
    }
    // A computer: the photo goes to the clipboard first, so it can be pasted into the WhatsApp chat.
    if(url) recipeCopyImageQuiet(url).then(ok=>{ if(ok) toast(rt('sharePhotoCopied')); });
    // the link opens WhatsApp with the text
  });
}

/* ---------- How Recipes work: a short one-time tour for Ahmad ----------
   Shown once after this update on whichever device he opens first: Done, Skip or closing it saves
   "seen" on his account (settings.tourRecipes2). Settings, Help shows it again. */
const RC_TOUR = ['items', 'recipes', 'cost', 'stock'];
function recipeTourPic(step){
  if(step === 'items') return `<div class="xt-pic rc-tp" aria-hidden="true"><div class="rc-tp-rows"><span><b>${esc(rt('tourMilk'))}</b><em>${esc(recipeLtr('2,000') + ' / ' + rt('size')('l'))}</em></span><span><b>${esc(rt('tourBanana'))}</b><em>${esc(recipeLtr('4,000') + ' / ' + rt('size')('kg'))}</em></span></div></div>`;
  if(step === 'recipes') return `<div class="xt-pic rc-tp" aria-hidden="true"><div class="rc-tp-rows"><span class="head"><b>${esc(rt('tourGroup'))}</b></span><span><b>${esc(rt('tourShake'))}</b><em>${esc(recipeMoney(3000))}</em></span></div></div>`;
  if(step === 'cost') return `<div class="xt-pic rc-tp" aria-hidden="true"><div class="rc-tp-rows"><span><b>${esc(rt('costs'))}</b><em>${esc(recipeMoney(1000))}</em></span><span><b>${esc(rt('sellsFor'))}</b><em>${esc(recipeMoney(3000))}</em></span><span class="sum"><b>${esc(rt('weKeep'))}</b><em>${esc(recipeMoney(2000))}</em></span></div></div>`;
  return `<div class="xt-pic rc-tp" aria-hidden="true"><div class="rc-tp-rows"><span><b>${esc(rt('tourMilk'))}</b><em>${esc(recipeLtr('12 ' + rt('size')('piece')))}</em></span><span><b>${esc(rt('tourBanana'))}</b><em>${esc(t('mb_none'))}</em></span></div></div>`;
}
function openRecipesTour(){
  let i = 0;
  const steps = RC_TOUR.filter(s=>s !== 'stock' || canOpen('minibar'));
  const {el, close} = openKitchenSheet('xt-sheet', '<div id="rcTourStep"></div>', rt('tourTitle'));
  const seen = ()=>{ if(state.settings?.tourRecipes2 !== true) setSetting('tourRecipes2', true); lset('rcSeen2:' + state.account, true); };
  const paint = ()=>{
    const s = steps[i], last = i === steps.length - 1;
    el.querySelector('#rcTourStep').innerHTML = `<div class="xt-step">${recipeTourPic(s)}
      <div class="xt-dots" aria-hidden="true">${steps.map((_, n)=>`<i class="${n === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="sel-title">${esc(rt('tour_' + s + 'T'))}</div>
      <p class="xt-text">${esc(rt('tour_' + s))}</p>
      <div class="xt-btns">${last ? '' : `<button type="button" class="btn btn-ghost" data-rc-tour-skip>${esc(t('xtSkip'))}</button>`}<button type="button" class="btn btn-primary" data-rc-tour-next>${esc(t(last ? 'xtDone' : 'xtNext'))}</button></div>
      <span class="sr-only" aria-live="polite">${esc(t('xtStepOf')(i + 1, steps.length))}</span></div>`;
    el.querySelector('[data-rc-tour-next]').onclick = ()=>{ if(last){ seen(); close(); } else { i++; paint(); } };
    el.querySelector('[data-rc-tour-skip]')?.addEventListener('click', ()=>{ seen(); close(); });
  };
  paint();
  // Closing it any other way also counts as seen: it never nags.
  const gone = new MutationObserver(()=>{ if(!el.isConnected){ gone.disconnect(); seen(); } });
  gone.observe(document.body, {childList:true});
}
function maybeShowRecipesTour(tries = 0){
  if(state.account !== 'ahmad' || !canOpen('recipes')) return;
  if(state.settings?.tourRecipes2 === true || lget('rcSeen2:' + state.account)) return;
  if(document.querySelector('.sel-sheet, .modal-overlay') || state.view === 'login'){ if(tries < 20) setTimeout(()=>maybeShowRecipesTour(tries + 1), 1500); return; }
  openRecipesTour();
}

/* Ahmad's Settings: only what is his (notifications, recipe alerts, the look, help and privacy), then
   what he can use, with a plain value on the right (Rozh opens more in Admin). Settings for ordering,
   stock, receipts and transfers are not shown to him at all. */
/* The Recipes group for anyone else who can open Recipes (Rozh): the look, price details on photos
   (computer only) and one card at a time. Before 2026-12-16 only Ahmad's Settings had it. */
function renderRecipeLookSection(){
  if(!canOpen('recipes')) return '';
  return `<div class="section-title">${esc(t('recipesTitle'))}</div><div class="form-card">${renderRecipeLookRow()}${renderRecipeInfoRow()}</div>`;
}
function renderRecipeSettings(){
  const access = [['order', t('order'), rt('accessOrder')], ['assistant', t('ricoName'), rt('accessRico')], ['receipts', t('rrTitle'), rt('accessReceipts')], ['transfers', t('tfTitle'), rt('accessTransfers')]];
  const row = ([role, label, hint])=>{ const on = canOpen(role); return `<div class="settings-row rc-access-row"><span class="rc-access-text"><span>${esc(label)}</span><small>${esc(hint)}</small></span><span class="rc-access-value${on ? ' on' : ''}">${esc(on ? rt('available') : rt('locked'))}</span></div>`; };
  const check = id=>`<label class="check-row preference-row has-ico"><input type="checkbox" data-feature="${id}" ${featureOn(id) ? 'checked' : ''}>${setIcon(id)}<span>${esc(t('feat_' + id))}<small>${esc(t('feat_' + id + '_hint'))}</small></span></label>`;
  const alerts = `<div class="section-title">${esc(t('recipesTitle'))}</div><div class="form-card">${check('recipeAlerts')}${renderRecipeLookRow()}${renderRecipeInfoRow()}</div>`;
  return `<div class="settings-page">${canOpen('order') ? renderPendingSync() : ''}${renderNotifSettings()}${alerts}${renderFeatureSettings()}
    <div class="section-title">${esc(rt('access'))}</div><div class="form-card settings-rows">${access.map(row).join('')}</div><p class="rc-settings-foot">${esc(rt('lockedHint'))}</p>
    ${renderHelpSettings()}${renderPrivacySettings()}<div class="app-version">${esc(t('appVersionLine')(ltrPiece(APP_VERSION)))}</div></div>`;
}

/* ---------- Offline (see offline.js) ----------
   A recipe or an item changed with no connection waits in the outbox with the version it was changed
   from, and goes by itself once online. The server's version check still decides: a recipe another
   phone changed meanwhile comes back as the usual conflict, and the change stays on this phone (its card
   at the top: send mine anyway, or discard mine). */
const recipeQueuedMark = ()=>queuedChanges(['recipe', 'ingredient']).map(j=>j.rev + (j.lastError || '')).join(',');
function recipePendingTag(x){
  if(!x?.pending) return '';
  return `<small class="rc-tile-state ${x.pendingFailed ? 'red' : 'amber'} rc-pending">${esc(x.pendingFailed ? t('chgFailedTitle') : t('offlineWillSend'))}</small>`;
}
/* The waiting changes laid over the server's (or the kept) recipe book. */
function recipeOverlay(d){
  if(!d || !Array.isArray(d.recipes) || !Array.isArray(d.ingredients)) return;
  for(const j of queuedChanges('ingredient')){
    const b = j.body || {}, i = d.ingredients.findIndex(x=>x.id === j.key);
    const row = {...(i >= 0 ? d.ingredients[i] : {id:j.key}), name:b.name, stock_item:b.stock_item, unit:b.unit, category:b.category || '', version:b.version, pending:true, pendingFailed:!!j.lastError};
    if(i < 0) d.ingredients.push(row); else d.ingredients[i] = row;
  }
  d.ingredients.sort((a, b)=>String(a.name).localeCompare(String(b.name)));
  for(const j of queuedChanges('recipe')){
    const b = j.body || {}, i = d.recipes.findIndex(x=>x.id === j.key);
    const row = {...(i >= 0 ? d.recipes[i] : {id:j.key}), name:b.name, data:b.data, version:b.version, pending:true, pendingFailed:!!j.lastError};
    if(i < 0) d.recipes.unshift(row); else d.recipes[i] = row;
  }
}
/* The version a waiting edit goes from: the newest this phone knows (a save that went through meanwhile
   moved the waiting one forward). */
const recipeBaseVersion = (kind, id, v)=>Math.max(Number(v) || 0, Number(queuedChange(kind, id)?.body?.version) || 0);
function recipeKeepForLater(r){
  const body = {name:r.name, data:r.data, version:recipeBaseVersion('recipe', r.id, r.version)};
  if(!queueChange('recipe', r.id, 'recipes/' + r.id, 'PUT', body, {label:r.name, offline:true})){
    toast(t('saveFailed'), 'error'); recipeSaveLabel(rt('unsaved')); return false;
  }
  r.version = body.version;
  const list = recipeBook.data.recipes, i = list.findIndex(x=>x.id === r.id);
  const row = {...(i >= 0 ? list[i] : {}), id:r.id, name:r.name, data:structuredClone(r.data), version:body.version, pending:true, pendingFailed:false};
  if(i < 0) list.unshift(row); else list[i] = row;
  recipeBook.id = r.id; recipeBook.dirty = false; recipeBook.ctx = null;
  recipeSaveLabel(t('offlineWillSend'), 'done');
  paintOfflineNote();
  if(!appOffline()) flushOutbox();
  return true;
}
function recipeIngredientKeep(id, body){
  body = {...body, version:recipeBaseVersion('ingredient', id, body.version)};
  if(!queueChange('ingredient', id, 'recipe-ingredients/' + id, 'PUT', body, {label:body.name, offline:true})) return null;
  const d = recipeBook.data, i = d.ingredients.findIndex(x=>x.id === id);
  const row = {...(i >= 0 ? d.ingredients[i] : {id}), ...body, pending:true, pendingFailed:false};
  if(i < 0) d.ingredients.push(row); else d.ingredients[i] = row;
  d.ingredients.sort((a, b)=>a.name.localeCompare(b.name));
  recipeBook.ctx = null;
  paintOfflineNote();
  if(!appOffline()) flushOutbox();
  return row;
}
/* What the server has now (for a refusal: is it already ours?). */
async function recipeServerBook(){ const g = await api('recipes'); return g.ok && Array.isArray(g.data?.recipes) ? g.data : null; }
const recipeLinesKey = lines=>JSON.stringify((lines || []).map(l=>[l.ingredient, l.qty ?? null, l.unit || '']));
function recipeSameAs(s, b){
  const x = s.data || {}, y = b.data || {};
  return s.name === b.name && String(x.category || '') === String(y.category || '') && (x.price ?? null) === (y.price ?? null)
    && String(x.notes || '') === String(y.notes || '') && JSON.stringify(x.steps || []) === JSON.stringify(y.steps || []) && recipeLinesKey(x.lines) === recipeLinesKey(y.lines);
}
const recipeFollowVersion = (body, data)=>data && Number.isInteger(data.version) ? {...body, version:data.version} : body;
function recipeSettled(done){
  for(const {job, data} of done){
    if(job.kind === 'recipe' && recipeBook.editing?.id === job.key && Number.isInteger(data?.version) && recipeBook.editing.version <= job.body.version) recipeBook.editing.version = data.version;
  }
  if(recipeBook.account !== state.account || !recipeBook.data) return;
  recipeBook.raw = null;
  recipeLoad();
}
OUTBOX_KINDS.recipe = {
  why(e){ return e === 'invalid_ingredients' ? rt('badLines') : e === 'unknown_category' ? rt('catGone') : ''; },
  // A conflict right after a lost answer: the server already has exactly this edit, one version on.
  async resolve(job, r){
    if(r.status !== 409) return null;
    const s = (await recipeServerBook())?.recipes.find(x=>x.id === job.key);
    return s && s.version === job.body.version + 1 && recipeSameAs(s, job.body) ? s : null;
  },
  rebase:recipeFollowVersion,
  // Send mine anyway: over the version the server has now (or as a new recipe if it was deleted).
  async again(job){
    if(job.lastError !== 'recipe_conflict') return null;
    const book = await recipeServerBook();
    if(!book) return null;
    const s = book.recipes.find(x=>x.id === job.key);
    return {body:{...job.body, version:s ? s.version : 0}};
  },
  settled(done){ recipeSettled(done); },
  discarded(){ if(recipeBook.data){ recipeBook.raw = null; if(recipeBook.editing && !recipeBook.dirty) recipeBook.editing = null; recipeLoad(); } },
};
OUTBOX_KINDS.ingredient = {
  why(e){ return e === 'unknown_unit' ? rt('unknownUnit') : e === 'invalid_stock_link' ? rt('whyGone') : ''; },
  async resolve(job, r){
    if(r.status !== 409) return null;
    const s = (await recipeServerBook())?.ingredients.find(x=>x.id === job.key), b = job.body;
    return s && s.version === b.version + 1 && s.name === b.name && s.stock_item === b.stock_item && s.unit === b.unit ? s : null;
  },
  rebase:recipeFollowVersion,
  async again(job){
    if(job.lastError !== 'recipe_conflict') return null;
    const book = await recipeServerBook();
    if(!book) return null;
    const s = book.ingredients.find(x=>x.id === job.key);
    return {body:{...job.body, version:s ? s.version : 0}};
  },
  settled(done){ recipeSettled(done); },
  discarded(){ if(recipeBook.data){ recipeBook.raw = null; recipeLoad(); } },
};

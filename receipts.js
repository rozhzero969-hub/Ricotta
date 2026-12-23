/* ============ Receipts ============
   Receipts for Ricotta Restaurant, which Rico enters there from Rozh's Mac (helper/ and the API's
   receipts.ts). Three pages in one tab: the list, a receipt being written (laid out like Ricotta
   Restaurant's own New receipt page: Receipt details, then Items received, then the total) and one
   that was sent (Rico's photo to approve, or the saved receipt with its finance number). Names are the
   exact ones Rico read from Ricotta Restaurant; the rules are shared with the API (RicottaReceipts). */
const rr = {data:null, base:null, loading:false, page:'list', id:null, formId:null, saveTimer:0, photos:{}, sending:false, filter:{src:'all'}, gen:0, fresh:false};
/* Signing out keeps nothing of that account on the screen: its drafts stay on this device under its own
   name (rrKeepDrafts) and come back when it signs in again, never into the next person's list. */
function rrReset(){
  rrCloseWatch?.(); rrWatchPosition = null;
  clearTimeout(rr.saveTimer);
  Object.assign(rr, {data:null, base:null, loading:false, loadAgain:false, stale:false, page:'edit', id:null, formId:null, saveTimer:0, gen:rr.gen + 1, photos:{}, sending:false, filter:{src:'all'}, fresh:false,
    copyAt:null, failed:false, netDown:false, asking:false, typingLine:null, tg:null, tgLoading:false, paperUrl:{}});
}
const rrNum = (n, d = 0)=> Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:d});
const rrMoney = (n, cur)=> cur === 'USD' ? '$' + rrNum(n, 3) : 'IQD ' + rrNum(n, 3);
/* A unit as Ricotta Restaurant shows it: the size written "(×1000)" (the value stays "(1000×)"). */
const rrUnitShow = label=> String(label || '').replace(/\(\s*([\d.,]+)\s*×\s*\)/, '(×$1)');
/* An amount with its unit, each part kept apart so Kurdish and numbers never run together
   (Rozh, 2026-12-16: "2(8×) کارتۆن"): the number, then the unit name, then its size as "×8". */
function rrAmountHtml(qty, label){
  const shown = rrUnitShow(label), m = shown.match(/^(.*?)\s*\(×\s*([\d.,]+)\)\s*$/);
  const name = m ? m[1] : shown, size = m ? m[2] : '';
  return `<span class="rr-amt"><span class="rr-amt-n" dir="ltr">${esc(rrNum(qty, 3))}</span>${name ? `<bdi class="rr-amt-u" dir="auto">${esc(name)}</bdi>` : ''}${size ? `<span class="rr-amt-x" dir="ltr">×${esc(size)}</span>` : ''}</span>`;
}
/* "Calculate unit cost" is on: the receipt says so wherever it shows (Rozh, 2026-12-16). */
const RR_CALC = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 7.5h7M9 12h.01M12 12h.01M15 12h.01M9 15.5h.01M12 15.5h.01M15 15.5h.01"/></svg>`;
const rrMathTag = r=> r && r.math ? `<span class="rr-math-tag">${RR_CALC}<span>${esc(t('rrMathOn'))}</span></span>` : '';
const rrRico = ()=> `<span class="rr-rico" aria-hidden="true">${ICON_ORB}</span>`;
function rrFind(id){ return rr.data?.receipts.find(r=>r.id === id) || null; }
function rrLimits(){ return rr.data?.helper?.limits || {}; }

/* Saving data: the app says which copy it already has (the tags of its last answer) and the server
   leaves out what has not changed since (api/rr-versions.ts). rrFill puts the copy back in. The copy is
   base: the server's last answer exactly as it came (rr.data is a separate copy that this device changes:
   drafts being typed, drafts kept on this device, a copy kept for no connection). */
function rrAsk(path, base){
  const g = base?.tags;
  return g?.list && g?.cat ? `${path}?list=${encodeURIComponent(g.list)}&cat=${encodeURIComponent(g.cat)}` : path;
}
function rrFill(base, d, listKey, keepKeys){
  if(!d || typeof d !== 'object') return null;
  const out = {...d};
  if(!Array.isArray(d[listKey])){
    if(!Array.isArray(base?.[listKey])) return null;   // nothing to fill in from: not a usable answer
    out[listKey] = base[listKey];
  }
  for(const k of keepKeys) if(!(k in d) && base && k in base) out[k] = base[k];
  if(!d.catalog){
    if(!base?.catalog) return null;
    out.catalog = {...base.catalog, at: d.catalogAt ?? base.catalog.at ?? null};
  }
  delete out.catalogAt;
  return out;
}
const rrClone = v=> typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
/* A change came in while the page that shows it is closed: it is read again when that page opens
   (rrFreshen), not at once. Reading whole lists for a page nobody is looking at was most of the
   project's data traffic. */
const rrShown = ()=> state.view === 'receipts' || !!document.querySelector('.rico-helper-settings:not(:empty)') || (state.view === 'history' && ['receipts', 'days'].includes(state.histMode));
function rrFreshen(){ if(rr.stale && rr.data && !rr.loading){ rr.stale = false; rrLoad(true); } }
async function rrLoad(quiet = false){
  // Asked again while one is on its way (a save or a send just happened): read once more after it,
  // so an answer from before the change never stays on the screen.
  if(rr.loading){ rr.loadAgain = true; return; }
  rr.loading = true; rr.stale = false;
  const asked = Date.now(), gen = rr.gen, base = rr.base, r = await api(rrAsk('receipts', base), {quiet});
  if(gen !== rr.gen) return;
  rr.loading = false;
  if(rr.loadAgain){
    rr.loadAgain = false;
    setTimeout(()=>{ if(gen === rr.gen) rrLoad(true); }, 0);
  }
  if(r.stale) return;
  const full = r.ok ? rrFill(base, r.data, 'receipts', ['last']) : null;
  if(r.ok && !full && base){ rr.base = null; rrLoad(true); return; }   // could not be filled in: ask for everything
  if(full && Array.isArray(full.receipts)){
    rr.base = full.tags ? full : null;
    // A draft being typed keeps what is on the screen until it is saved.
    const editing = rrFind(rr.formId)?.status === 'draft' ? rrFind(rr.formId) : null;
    const mine = rr.data?.receipts || [];
    const asked = rr.data?.stable;   // prices fetched for a supplier off the list stay until reload
    rr.data = rrClone(full);
    rrStableList();
    if(asked) rr.data.stable = {...asked, ...rr.data.stable};
    rr.data.receipts = rrNewest(mine, rr.data.receipts);
    instantOverlay('receipts', asked);
    const previousPhotos = new Map(mine.map(x=>[x.id, x.paperAt]));
    for(const receipt of rr.data.receipts){
      if(receipt.paperAt !== previousPhotos.get(receipt.id)) delete rr.paperUrl[receipt.id];
    }
    const incoming=editing && rrFind(editing.id);
    const photoChanged=incoming?.status==='draft' && rrSyncPaper(editing,incoming);
    if(editing && !rrFind(editing.id)) rr.data.receipts.unshift(editing);
    // Sent, cancelled or taken by Rico elsewhere: the server's copy shows (saving over it would only fail).
    else if(editing) rr.data.receipts = rr.data.receipts.map(x=>x.id === editing.id && x.status === 'draft' ? editing : x);
    rr.copyAt = null; rr.failed = false;
    rrKeepCopy('rr', rr.data);
    rrMergeDrafts('rr', rr.data.receipts).forEach(d=>rrSaveDraft(d));
    for(const draft of rr.data.receipts){
      if(draft.status !== 'draft' || !draft.lines?.some(l=>l.stableCost != null)) continue;
      if(rrRefreshStable(draft)){
        delete draft.pendingSend;
        if(draft === editing) rrSaveSoon(draft);
        else { draft.dirty = true; rrKeep(); rrSaveDraft(draft); }
        if(draft === editing && state.view === 'receipts') rrRepaintKeepFocus();
      }
    }
    if(photoChanged && state.view==='receipts' && rr.page==='edit' && rr.id===editing.id && document.getElementById('rpCard')){
      rrKeep(); rrPaperRepaint();
      return;
    }
  }
  else if(!rr.data){
    // No connection: the copy kept on this device, with this device's drafts.
    const c = rrCopyOf('rr');
    if(c){ rr.data = c.data; rr.copyAt = c.at; rrMergeDrafts('rr', rr.data.receipts); } else rr.failed = true;
  }
  refreshRicoHelperSettings(true);
  if((state.view === 'receipts' && !document.activeElement?.closest?.('.rr-edit'))
    || (state.view === 'history' && ['receipts', 'days'].includes(state.histMode) && !document.activeElement?.closest?.('.search-wrap'))
    || (state.view === 'suppliers' && !document.activeElement?.closest?.('.search-wrap, .modal'))) render();
}
/* Runs fn once no finger or mouse button is down (right away otherwise): a redraw in the middle of a
   press moves the page under it and the press is lost. */
let rrPressing = false;
addEventListener('pointerdown', ()=>{ rrPressing = true; }, true);
for(const ev of ['pointerup', 'pointercancel']) addEventListener(ev, ()=>setTimeout(()=>{ rrPressing = false; }, 0), true);
function rrAfterPress(fn){
  if(!rrPressing) return void setTimeout(fn, 0);
  const go = ()=>{ removeEventListener('pointerup', go, true); removeEventListener('pointercancel', go, true); setTimeout(fn, 0); };
  addEventListener('pointerup', go, true); addEventListener('pointercancel', go, true);
}
/* Redraws even while a box is being typed in, keeping that box, its cursor and the scroll place. */
function rrRepaintKeepFocus(){
  const a = document.activeElement, id = a?.id, s = a?.selectionStart, e = a?.selectionEnd, top = scrollBox().scrollTop;
  render(); scrollBox().scrollTop = top;
  const b = id && document.getElementById(id);
  if(b){ b.focus({preventScroll:true}); try{ if(s != null) b.setSelectionRange(s, e); }catch(_){} }
}
// Back online: what waits to send gets its Send buttons at once (and drafts are saved on the server).
addEventListener('online', async ()=>{ if(!rr.data) return; await rrLoad(true); if(state.view === 'receipts' && rr.page === 'edit') rrRepaintKeepFocus(); });
addEventListener('offline', ()=>{ if(state.view === 'receipts' && rr.page === 'edit') rrRepaintKeepFocus(); });
const rrKeep = ()=> rr.data && rrKeepDrafts('rr', rr.data.receipts, rrIsEmpty);
/* An answer read before a save or a send landed is older than what this device already has: the newer
   copy stays (a receipt just sent never comes back as a draft). */
function rrNewest(mine, list){
  const had = new Map(mine.map(x=>[x.id, x]));
  return list.map(x=>{ const m = had.get(x.id); return m && (m.version || 0) > (x.version || 0) ? m : x; });
}
/* One save at a time for each receipt or transfer. Two at once (the 600 ms timer, a refresh after another
   save, Send) made one of them fail ("Save failed" on Send), and an older one landing last could win. */
const rrSaving = new Map();
function rrOneAtATime(id, fn){
  const run = (rrSaving.get(id) || Promise.resolve()).catch(()=>{}).then(fn);
  rrSaving.set(id, run);
  run.finally(()=>{ if(rrSaving.get(id) === run) rrSaving.delete(id); }).catch(()=>{});
  return run;
}

/* ---------- Working offline (Receipts and Transfers) ----------
   The last lists, stock, receipts and transfers are kept on this device, and so is every draft, even
   one written with no connection. One sent with no connection waits here ("Waiting to send") and goes
   with Send once there is a connection. Nothing reaches Rico until it is sent, and Rico never acts
   before a person approves. */
const rrOffline = ()=> !navigator.onLine || state.apiOnline === false;
function rrKeepCopy(kind, data){
  const key = kind + 'Copy:' + state.account, listKey = kind === 'rr' ? 'receipts' : 'transfers';
  const slim = {...data, [listKey]:(data[listKey] || []).filter(x=>x.status !== 'draft').slice(0, 200).map(x=>({...x, log:[]}))};
  if(!lset(key, {at:Date.now(), data:slim})) lset(key, {at:Date.now(), data:{...slim, [listKey]:[]}});
}
function rrCopyOf(kind){ const c = lget(kind + 'Copy:' + state.account); return c && c.data && Date.now() - c.at < 14 * 86400000 ? c : null; }
/* Every draft of this account on this device (changed ones are saved on the server when it can be reached). */
function rrKeepDrafts(kind, list, isEmpty){
  lset(kind + 'Drafts:' + state.account, (list || []).filter(x=>x.status === 'draft' && x.by === state.account && (x.pendingSend || x.dirty || !isEmpty(x))).map(x=>({...x, log:[]})));
}
/* The device's drafts merged into the server's list: one changed here (or waiting to send) wins and is
   saved there; one the server no longer has and that wasn't changed here was removed elsewhere. */
function rrMergeDrafts(kind, list){
  const openId = kind === 'rr' ? (typeof rr === 'object' ? rr.formId : null) : (typeof tf === 'object' ? tf.formId : null);
  const push = [], drafts = lget(kind + 'Drafts:' + state.account) || [];
  if(!drafts.length) return push;
  const byId = new Map(list.map(d=>[d.id, d]));
  for(const d of drafts){
    const s = byId.get(d.id);
    if(!s){
      if(d.dirty || d.pendingSend || !d.version){
        list.unshift(d);
        byId.set(d.id, d);
        if(d.dirty || !d.version) push.push(d);
      }
    }
    // The form open on the screen already holds everything typed: it is saved as it is, never replaced by the
    // device copy (that dropped a just-added empty row, and typing into it was lost).
    else if(s.status === 'draft' && s.id === openId){ if(d.dirty) push.push(s); if(d.pendingSend) s.pendingSend = true; }
    else if(s.status === 'draft'){
      if(d.dirty && (d.version || 0) >= (s.version || 0)){ Object.assign(s, d); push.push(s); }
      else {
        if(d.pendingSend) s.pendingSend = true;
        // Restore local entry controls only when they belong to this exact server revision.
        if(s.version === d.version && kind === 'rr'){
          s.stableOn = d.stableOn; s.math = d.math; s.deliveryOn = d.deliveryOn;
          s.lines.forEach((line, i)=>{
            const old = d.lines?.[i];
            if(old && line.item === old.item && line.unit === old.unit && line.qty === old.qty && line.cost === old.cost){
              line.stableCost = old.stableCost; line.manualCost = old.manualCost;
              line.mathCost = old.mathCost; line.mathText = old.mathText;
            }
          });
        } else if(s.version === d.version && kind === 'tf'){
          s.dayPickedOn = d.dayPickedOn; s.smartText = d.smartText; s.modeDateDefault = d.modeDateDefault;
        }
      }
    }
  }
  return push;
}
function rrOfflineNote(copyAt){
  if(!rrOffline() && !copyAt) return '';
  return `<p class="rr-offline">${esc(t('rrOfflineNote'))}${copyAt ? ' ' + esc(t('rrCopyFrom')(formatIraqDateTime(new Date(copyAt), {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}))) : ''}</p>`;
}
/* "Waiting to send": rows with Send, and Send all when there are several. */
function rrWaitingHtml(list, row, kind){
  if(!list.length) return '';
  return `<div class="section-title rr-today-title"><span>${esc(t('rrWaitingToSend'))}</span>${list.length > 1 && !rrOffline() ? `<button type="button" class="rr-send-all" data-${kind}-sendall>${esc(t('rrSendAll'))}</button>` : ''}</div>
    <div class="rr-list rr-waiting">${list.map(r=>`<div class="rr-row-wrap">${row(r)}${rrOffline() ? '' : `<button type="button" class="rr-row-send" data-${kind}-send="${esc(r.id)}">${esc(t('rrSendNow'))}</button>`}</div>`).join('')}</div>`;
}

/* ---------- The tab: a new receipt straight away (like Ricotta Restaurant's New receipt page), with
   Rico's switch above it and what needs you, drafts and today's receipts below it. ---------- */
function renderReceipts(){
  rrFreshen();
  if(rr.page === 'view') return renderReceiptView();
  if(!rr.data){ if(!rr.loading && !rr.failed) rrLoad(); return rr.failed ? emptyState(t('loadFailed')) : loadingLines(4); }
  if(!rr.data.catalog?.items?.length) return `<div class="rr-page">${rrRicoBar(rr.data.helper)}${emptyState(t('rrNoCatalog'))}${rrBelow()}</div>`;
  if(qdPhone()){ rr.page = 'list'; rr.id = null; return qdReceiptsPage(); }
  // The tab opens on its list (Rozh's pick A, 2026-12-16); the form opens from New receipt or a draft.
  if(rr.page === 'edit'){
    const cur = rrFind(rr.id || rr.formId);
    if(cur && cur.status === 'draft'){ rr.id = rr.formId = cur.id; return renderReceiptEdit(); }
    rr.page = 'list'; rr.id = null;
  }
  return rrListPage();
}
/* Which part of the switch a receipt is in: needs you (to approve, stopped, or a draft not sent yet),
   on its way (Rico has it), or done (today's, saved or cancelled). */
function rrSegOf(r){
  if(r.status === 'draft') return 'needs';
  if(r.status === 'review' || r.status === 'problem') return 'needs';
  if(['saved','cancelled'].includes(r.status)) return 'done';
  return 'way';
}
/* The Receipts tab: Rico's bar, the Needs you / On the way / Done switch with counts, one short list,
   and one round New receipt button. */
function rrListPage(){
  const list = rr.data.receipts.filter(r=>!rrIsPractice(r)), shown = rrFiltered(list);
  const today = erbilDate(new Date()), isToday = r=> erbilDate(new Date(r.sentAt || r.createdAt)) === today;
  const waiting = list.filter(r=>r.status === 'draft' && r.pendingSend);
  const needs = shown.filter(r=>r.status === 'review' || r.status === 'problem');
  const allDrafts = shown.filter(r=>r.status === 'draft' && !r.pendingSend && !rrIsEmpty(r));
  // Drafts made on the phone stand on their own, never mixed with the ones made here.
  const drafts = allDrafts.filter(r=>r.source !== 'phone'), phone = qdFromPhone(allDrafts.filter(r=>r.source === 'phone'), rrRow, 'rr');
  const way = shown.filter(r=>rrSegOf(r) === 'way');
  const done = shown.filter(r=>rrSegOf(r) === 'done' && isToday(r));
  const counts = {needs:needs.length + allDrafts.length + waiting.length, way:way.length, done:done.length};
  // Nothing picked yet: the first part that has something in it.
  const seg = rr.seg || (counts.needs ? 'needs' : counts.way ? 'way' : 'done');
  const saved = done.filter(r=>r.status === 'saved');
  const sum = saved.reduce((s, r)=> s + (r.currency === 'USD' ? Math.round(r.total * (r.rate || 0)) : r.total), 0);
  const segBtn = k=>`<button type="button" class="pill-seg-btn" aria-pressed="${seg === k}" data-rr-seg="${k}">${esc(t({needs:'rrSegNeeds', way:'rrSegWay', done:'rrSegDone'}[k]))}${counts[k] ? `<span class="rr-seg-n">${counts[k]}</span>` : ''}</button>`;
  let body = '';
  if(seg === 'needs'){
    body = rrWaitingHtml(waiting, rrRow, 'rr')
      + (needs.length ? `<div class="rr-list rr-needs">${needs.map(rrRow).join('')}</div>` : '')
      + phone
      + (drafts.length ? `<div class="section-title">${esc(t('rrDrafts'))}</div><div class="rr-list">${drafts.map(rrRow).join('')}</div>` : '');
    if(!counts.needs) body = `<p class="rr-none">${esc(t('rrNoNeeds'))}</p>`;
  } else if(seg === 'way'){
    body = way.length ? `<div class="rr-list">${way.map(rrRow).join('')}</div>` : `<p class="rr-none">${esc(t('rrNoWay'))}</p>`;
  } else {
    body = (saved.length ? `<div class="section-title rr-today-title"><span>${esc(t('rrToday'))}</span><small>${esc(t('rrSavedToday')(saved.length))} · IQD ${esc(rrNum(sum))}</small></div>` : '')
      + (done.length ? `<div class="rr-list">${done.map(rrRow).join('')}</div>` : `<p class="rr-none">${esc(t('rrNoneToday'))}</p>`);
  }
  // Wide computers: all three parts side by side as a board (Rozh's video, 2026-12-21), no switch.
  if(rrBoardWide()){
    const col = (k, inner, n, extra = '')=>`<section class="rb-col" data-rb="${k}" aria-label="${esc(t({needs:'rrSegNeeds', way:'rrSegWay', done:'rrSegDone'}[k]))}">
        <header class="rb-head"><i class="rb-dot" aria-hidden="true"></i><b>${esc(t({needs:'rrSegNeeds', way:'rrSegWay', done:'rrSegDone'}[k]))}</b><span class="rb-n">${n}</span>${extra}</header>
        <div class="rb-cards">${inner}</div></section>`;
    const cards = rows=>rows.map((r, i)=>`<div class="rb-card" style="--i:${i}">${rrRow(r)}</div>`).join('');
    const needsHtml = rrWaitingHtml(waiting, rrRow, 'rr') + cards(needs) + phone + (drafts.length ? `<div class="rb-sub">${esc(t('rrDrafts'))}</div>${cards(drafts)}` : '');
    return `<div class="rr-page rr-listpage rr-boardpage">${rrRicoBar(rr.data.helper, rr.copyAt)}
    <div class="rr-list-head rb-top">
      ${splitBtnHtml({id:'rrNewSplit', mainId:'rrNew', label:t('rrNewReceipt'), icon:ICON_PLUS, attrs:`title="${esc(t('rrNewHint'))}"`})}
    </div>
    ${rrFilterBar(list)}
    <div class="rr-board">
      ${col('needs', counts.needs ? needsHtml : `<p class="rb-none">${esc(t('rrNoNeeds'))}</p>`, counts.needs)}
      ${col('way', way.length ? cards(way) : `<p class="rb-none">${esc(t('rrNoWay'))}</p>`, way.length)}
      ${col('done', done.length ? cards(done) : `<p class="rb-none">${esc(t('rrNoneToday'))}</p>`, done.length, saved.length ? `<small class="rb-sum">IQD ${esc(rrNum(sum))}</small>` : '')}
    </div>
    <button type="button" class="rr-to-history" data-to-history="receipts">${esc(t('rrSeeHistory'))}</button>
    ${rrStockNote(rr.data.catalog?.at, rr.data.catalog?.history?.at)}
  </div>`;
  }
  return `<div class="rr-page rr-listpage">${rrRicoBar(rr.data.helper, rr.copyAt)}
    <div class="rr-list-head">
      <div class="pill-seg rr-seg" role="group" aria-label="${esc(t('rrSegLabel'))}">${segBtn('needs')}${segBtn('way')}${segBtn('done')}</div>
      ${splitBtnHtml({id:'rrNewSplit', mainId:'rrNew', label:t('rrNewReceipt'), icon:ICON_PLUS, attrs:`title="${esc(t('rrNewHint'))}"`})}
    </div>
    ${rrFilterBar(list)}
    <div class="rr-seg-body" data-seg="${seg}">${body}</div>
    <button type="button" class="rr-to-history" data-to-history="receipts">${esc(t('rrSeeHistory'))}</button>
    ${rrStockNote(rr.data.catalog?.at, rr.data.catalog?.history?.at)}
  </div>`;
}
function rrBoardWide(){ return !isPhoneLayout() && innerWidth >= 1180; }
// Crossing the board width while the list shows swaps list and board.
let rrBoardWas = null;
addEventListener('resize', ()=>{
  if(typeof state === 'undefined' || state.view !== 'receipts' || rr.page !== 'list') return;
  const now = rrBoardWide();
  if(rrBoardWas !== null && now !== rrBoardWas) rrRepaintKeep();
  rrBoardWas = now;
});
/* Back to the list, on the part where the receipt just went (sent: On the way; kept: Needs you). */
function rrToList(seg){
  rrDropBlankForm();
  rr.page = 'list'; rr.id = null; rr.formId = null; rr.stepFor = null; if(seg) rr.seg = seg;
  render(); scrollBox().scrollTo({top:0});
  // The next receipt is one Enter away.
  if(!matchMedia('(pointer: coarse)').matches) requestAnimationFrame(()=>document.getElementById('rrNew')?.focus({preventScroll:true}));
}
function attachReceiptList(){
  qdAttachMac();
  document.querySelectorAll('[data-rr-seg]').forEach(b=>b.onclick = ()=>{ rr.seg = b.dataset.rrSeg; rrRepaintKeep(); });
  const nb = document.getElementById('rrNew'); if(nb) nb.onclick = ()=>rrNewDraft(rr.lastZone ? {zone:rr.lastZone} : null);
  const draft = rr.data?.receipts?.filter(r=>r.status === 'draft' && !rrIsEmpty(r))
    .sort((a, b)=>String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))[0];
  // The arrow in New receipt: the last draft, the camera, a copy of the last finished receipt, and History.
  const last = rr.data?.receipts?.filter(r=>!rrIsPractice(r) && ['saved','problem','cancelled'].includes(r.status) && r.lines?.some(l=>l.item))
    .sort((a, b)=>String(b.sentAt || b.createdAt).localeCompare(String(a.sentAt || a.createdAt)))[0];
  attachSplitBtn('rrNewSplit', [
    draft && {label:t('sbLastDraft'), icon:ICON_NOTE, run:()=>rrOpen(draft.id)},
    {label:t('sbScan'), icon:ICON_SCAN, run:btn=>rcOpen(btn)},
    last && {label:t('sbCopyLast'), icon:ICON_COPY, run:()=>rrNewDraft(last)},
    {label:t('sbHistory'), icon:NAV_ICONS.history, run:()=>{ state.histMode = 'receipts'; goView('history'); }},
  ]);
  // N starts a new receipt (spotlight.js: rrFocusFree).
}
/* The status of a receipt or transfer as one small label, the same everywhere: waiting (orange), on its
   way (blue), done (green), check this (orange), stopped (red), cancelled (grey, the row faded). */
function stKind(r){
  if(r.status === 'cancelled' || r.status === 'draft') return 'off';
  if(r.status === 'saved') return r.finance?.checked === false ? 'check' : 'ok';
  if(r.status === 'moved') return r.result?.checked === false ? 'check' : 'ok';
  if(r.status === 'problem') return r.mode === 'practice' || /^Practice run/.test(r.problem || '') ? 'off' : 'bad';
  if(r.status === 'review') return 'wait';
  return 'busy';
}
const stChip = (r, label)=>`<span class="st st-${stKind(r)}">${esc(stKind(r) === 'check' ? t('stCheckThis') : label)}</span>`;
const rrRow = r=>`<button type="button" class="rr-row${r.status === 'cancelled' ? ' is-off' : ''}" data-rr-open="${esc(r.id)}">
    <span class="rr-row-main"><b dir="auto">${esc(r.supplier || t('rrNoSupplier'))}${rrMathTag(r)}</b><small class="action-meta">${rrStatusLine(r)}</small></span>
    ${r.status === 'draft' && !r.pendingSend ? '' : stChip(r, r.pendingSend && r.status === 'draft' ? t('rrWaitingToSend') : rrIsPractice(r) ? t('rrPracticeRun') : t('rrStatus_' + r.status))}
    <span class="rr-row-amt">${esc(r.total == null ? '' : rrMoney(r.total, r.currency))}</span></button>`;
/* Under the form: what needs you (to approve, or that Rico couldn't do), other drafts, and today's. */
function rrBelow(){
  const list = rr.data.receipts.filter(r=>!rrIsPractice(r)), shown = rrFiltered(list);
  const today = erbilDate(new Date()), isToday = r=> erbilDate(new Date(r.sentAt || r.createdAt)) === today;
  const needs = shown.filter(r=>r.status === 'review' || r.status === 'problem');
  const waiting = list.filter(r=>r.status === 'draft' && r.pendingSend && r.id !== rr.id);
  const drafts = shown.filter(r=>r.status === 'draft' && !r.pendingSend && r.id !== rr.id && !rrIsEmpty(r));
  const done = shown.filter(r=>!needs.includes(r) && r.status !== 'draft' && isToday(r));
  const saved = done.filter(r=>r.status === 'saved');
  const sum = saved.reduce((s, r)=> s + (r.currency === 'USD' ? Math.round(r.total * (r.rate || 0)) : r.total), 0);
  return `<div class="rr-below">${rrWaitingHtml(waiting, rrRow, 'rr')}${rrFilterBar(list)}
    ${needs.length ? `<div class="section-title">${esc(t('rrNeedsYou'))}</div><div class="rr-list rr-needs">${needs.map(rrRow).join('')}</div>` : ''}
    ${drafts.length ? `<div class="section-title">${esc(t('rrDrafts'))}</div><div class="rr-list">${drafts.map(rrRow).join('')}</div>` : ''}
    <div class="section-title rr-today-title"><span>${esc(t('rrToday'))}</span>${saved.length ? `<small>${esc(t('rrSavedToday')(saved.length))} · IQD ${esc(rrNum(sum))}</small>` : ''}</div>
    ${done.length ? `<div class="rr-list">${done.map(rrRow).join('')}</div>` : `<p class="rr-none">${esc(t('rrNoneToday'))}</p>`}
    <button type="button" class="rr-to-history" data-to-history="receipts">${esc(t('rrSeeHistory'))}</button>
    ${rrStockNote(rr.data.catalog?.at, rr.data.catalog?.history?.at)}
  </div>`;
}
/* The line under the lists: when Ricotta Restaurant's lists and stock were last read, said plainly, and
   in orange when that is long ago (Rico off) or when Rico hasn't learnt the usual amounts for a day. */
function rrStockNote(at, learntAt){
  if(!at) return `<p class="rr-foot warn">${esc(t('rrNoCatalog'))}</p>`;
  const old = Date.now() - Date.parse(at) > 3 * 3600000, unlearnt = learntAt && Date.now() - Date.parse(learntAt) > 36 * 3600000;
  const when = formatIraqDateTime(new Date(at), {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'});
  return `<p class="rr-foot${old || unlearnt ? ' warn' : ''}">${esc(old ? t('rrStockOld')(when) : t('tfStockAt')(when))}${unlearnt ? ' ' + esc(t('rrNotLearnt')) : ''}</p>`;
}
/* Rico's line with Start / Practice / Stop, at the top of both the Receipts and the Transfers tab. */
/* Rico Live's place on Receipts (it attaches here when started on this tab). */
const rrDockSlot = ()=>state.view === 'receipts' ? '<div class="rr-rico-dock" data-rr-rico-dock hidden></div>' : '';
/* "Rico is off (Mac closed)" reads as a title and a quieter line under it. */
function rrStatusWords(line, notes = ''){
  const m = String(line).match(/^(.*?)\s*\(([^)]+)\)\s*$/) || String(line).match(/^(.*?)\s+·\s+(.+)$/);
  // The notes sit under the status in the same column, so the words are one block centred on Rico's tile.
  return `<span class="rr-rico-words"><b>${esc(m ? m[1] : line)}</b>${m ? `<small>${esc(m[2])}</small>` : ''}${notes.replace(/<p class="rr-ctl-note/g, '<small class="rr-ctl-note').replace(/<\/p>/g, '</small>')}</span>`;
}
let rrBarWasOn = null;
/* The glass buttons catch the light where the cursor is. */
document.addEventListener('pointermove', e=>{
  const b = e.target.closest?.('.rr-ricobar .rr-ctl'); if(!b) return;
  const r = b.getBoundingClientRect();
  b.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
  b.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
}, {passive:true});
function rrRicoBar(h, copyAt){
  if(!h) return '';
  if(h.stopped && rrCloseWatch) queueMicrotask(()=>rrCloseWatch?.());
  const on = h.online && !h.stopped && !rrOffline();
  // Turning on (or off) plays once, when the bar is drawn with the new state; any later redraw is still.
  const flip = rrBarWasOn === null || rrBarWasOn === on ? '' : on ? ' waking' : ' sleeping';
  rrBarWasOn = on;
  return `<section class="rr-card rr-ricobar${flip}${on ? ' is-on' : ''}${h.busyWith ? ' is-busy' : ''}${h.mode === 'practice' ? ' is-practice' : ''}"><i class="rr-aura" aria-hidden="true"></i><div class="rr-ov-rico"><span class="rr-rico-tile${on ? ' on' : ''}${h.busyWith ? ' busy' : ''}" aria-hidden="true"><span class="rr-eyes"><i></i><i></i></span><span class="rr-z">z</span></span>${rrStatusWords(rrOffline() ? t('rrOfflineShort') : rrHelperLine(h), (isRozha() && !rrOffline() ? rrRicoNote(h) : '') + (!rrOffline() ? rrCheckNote(h) : ''))}${on && isRozha() && state.settings?.ricoInlineWindow !== false ? `<button type="button" class="rr-ctl" data-rr-activity aria-haspopup="dialog" aria-expanded="false">${esc(t('rrActivityTitle'))}</button>` : ''}${!rrOffline() ? rrCheckBtn(h) : ''}${isRozha() && !rrOffline() ? rrRicoControls(h) : ''}</div>${h.online && h.signedIn === false ? `<p class="rr-offline">${esc(t('rrNotSignedIn'))}</p>` : ''}${rrOfflineNote(copyAt)}<p class="rr-ctl-note warn" data-rr-slow hidden role="status">${esc(t('rrSlowConnection'))}</p></section>${rrDockSlot()}`;
}
/* Check now: Rico reads Ricotta Restaurant's suppliers, zones, items and units straight away (he also
   does it by himself every 10 minutes). Only while he is on; one check at a time. */
const rrChecking = h=> h?.sync?.state === 'asked' || h?.sync?.state === 'running';
function rrCheckBtn(h){
  if(!h.online || !h.canSync) return '';
  const busy = rrChecking(h), s = h.sync || {};
  // For a minute after a check that went well the button says so (it can still be pressed again).
  const just = !busy && s.doneAt && s.result?.ok && Date.now() - Date.parse(s.doneAt) < 60000;
  return `<button type="button" class="rr-ctl rr-check${just ? ' done' : ''}" data-rr-check ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? `<i class="rr-spin" aria-hidden="true"></i>` : ''}${esc(busy ? t('rrChecking') : just ? t('rrCheckedNow') : t('rrCheckNow'))}</button>`;
}
/* What the last Check now found, said in one line (shown for 15 minutes), or where it stands. */
function rrCheckNote(h){
  const s = h.sync || {};
  if(h.online && !h.canSync) return `<p class="rr-ctl-note">${esc(t('rrCheckOld'))}</p>`;
  if(s.state === 'asked') return `<p class="rr-ctl-note">${esc(h.busyWith ? t('rrCheckAfterJob') : t('rrCheckAsked'))}</p>`;
  if(s.state === 'running') return `<p class="rr-ctl-note"><span class="rico-shimmer">${esc(t('rrCheckRunning'))}</span></p>`;
  if(s.timedOut && s.askedAt && Date.now() - Date.parse(s.askedAt) < 30 * 60000) return `<p class="rr-ctl-note warn">${esc(t('rrCheckNoAnswer'))}</p>`;
  if(!s.doneAt || !s.result || Date.now() - Date.parse(s.doneAt) > 15 * 60000) return '';
  const when = formatIraqDateTime(new Date(s.doneAt), {hour:'numeric', minute:'2-digit'});
  if(!s.result.ok) return `<p class="rr-ctl-note warn">${esc(t('rrCheckFailed')(when, s.result.error || ''))}</p>`;
  return `<p class="rr-ctl-note ok">${esc(rrCheckSummary(s.result.changes, when))}</p>`;
}
function rrCheckSummary(c, when){
  if(!c || c.first) return t('rrCheckDone')(when);
  const it = c.items || {}, su = c.suppliers || {}, zo = c.zones || {};
  const parts = [
    it.added && t('rrCheckItemsNew')(it.added), it.changed && t('rrCheckItemsChanged')(it.changed), it.removed && t('rrCheckItemsGone')(it.removed),
    su.added && t('rrCheckSupNew')(su.added), su.removed && t('rrCheckSupGone')(su.removed),
    zo.added && t('rrCheckZoneNew')(zo.added), zo.removed && t('rrCheckZoneGone')(zo.removed),
  ].filter(Boolean);
  if(!parts.length) return t('rrCheckNothing')(when);
  const sep = t('rrListSep');
  const names = (label, list)=> list?.length ? ` ${label}: ${list.slice(0, 5).join(sep)}${list.length > 5 ? '…' : ''}.` : '';
  return t('rrCheckFound')(when, parts.join(sep)) + names(t('rrCheckNewLabel'), it.addedNames) + names(t('rrCheckChangedLabel'), it.changedNames);
}
/* ---------- Watch Rico ----------
   A small read-only picture of Rico's browser on the Mac, like a picture-in-picture video: it opens in
   the bottom corner, can be dragged anywhere, made bigger or smaller, and stays open while you move
   between screens. It only ever shows frames from the helper on this Mac (127.0.0.1), with a ticket
   that lets it read the screen and nothing else; it can't press or type anything in Ricotta Restaurant. */
const RR_WATCH_URL = 'http://127.0.0.1:17692';
const RR_WATCH_GROW = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>`;
const RR_WATCH_SHRINK = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/></svg>`;
/* Rico's pointer, drawn like the Mac's own: the black arrow with a white edge, and the text beam while
   he types. It is only a picture of where Rico is working; it does nothing. */
const RR_WATCH_CURSOR = `<span class="rr-watch-cursor" data-mode="point" hidden aria-hidden="true">
  <svg class="rr-cur-arrow" viewBox="0 0 18 26"><path d="M1.6 1.4v19.3l4.6-4.4 3.3 7.6 3.4-1.5-3.2-7.3h6.4z" fill="#000" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>
  <svg class="rr-cur-beam" viewBox="0 0 10 20"><path d="M1.8 1.6h1.6c.9 0 1.6.6 1.6 1.4 0-.8.7-1.4 1.6-1.4h1.6M5 3v14M1.8 18.4h1.6c.9 0 1.6-.6 1.6-1.4 0 .8.7 1.4 1.6 1.4h1.6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M1.8 1.6h1.6c.9 0 1.6.6 1.6 1.4 0-.8.7-1.4 1.6-1.4h1.6M5 3v14M1.8 18.4h1.6c.9 0 1.6-.6 1.6-1.4 0 .8.7 1.4 1.6 1.4h1.6" fill="none" stroke="#000" stroke-width="1.2" stroke-linecap="round"/></svg>
</span>`;
/* The warning sign on the control pill: a yellow triangle with a black edge and mark. */
const RR_WATCH_WARN = `<svg class="rr-warn-ico" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 1.6 20.6c-.5.9.1 2 1.2 2h18.4c1.1 0 1.7-1.1 1.2-2L12 2.8Z" fill="#1b1b1b"/><path d="M12 5.6 4 19.8h16L12 5.6Z" fill="#ffc21a"/><rect x="11" y="9.6" width="2" height="5.8" rx="1" fill="#1b1b1b"/><circle cx="12" cy="17.6" r="1.15" fill="#1b1b1b"/></svg>`;
const RR_WATCH_MENU = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
let rrCloseWatch = null, rrLiveWatch = null;
/* Where Rico Live attaches: in Smart Transfer on Transfers, at the top of the page on Receipts. On any other
   tab it can't be attached. */
const rrWatchDock = ()=>state.view === 'transfers' ? document.querySelector('#mainContent [data-tf-rico-dock]')
  : state.view === 'receipts' ? document.querySelector('#mainContent [data-rr-rico-dock]') : null;
const rrCanDockHere = ()=>['receipts', 'transfers'].includes(state.view) && canOpen(state.view);
function rrSyncWatchPlacement(){ rrLiveWatch?.sync(); }
let rrWatchPosition = null;   // where it was dragged to (kept while the app is open)

function rrWatchPlayer(label){
  const el = document.createElement('div');
  el.className = 'rr-watch';
  el.id = 'rrWatchFloating';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', label);
  // Option C (2026-12-02): an amber pill on the window's top edge while Rico is driving Ricotta Restaurant.
  el.innerHTML = `<span class="rr-watch-control" role="note">${RR_WATCH_WARN}<span>${esc(t('rrWatchControl'))}</span></span><header class="rr-watch-head" data-watch-grip>
      <span class="rr-watch-name"><i class="rr-watch-dot" aria-hidden="true"></i><strong>${esc(label)}</strong></span>
      <button type="button" class="rr-watch-btn" data-watch-size aria-expanded="false" aria-label="${esc(t('rrWatchExpand'))}">${RR_WATCH_GROW}</button>
      <button type="button" class="rr-watch-btn" data-watch-menu aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('rrWatchMenu'))}">${RR_WATCH_MENU}</button>
      <button type="button" class="rr-watch-btn" data-close-activity aria-label="${esc(t('rrClosePhoto'))}">${ICON_CLOSE_SM}</button></header>
    <button type="button" class="rr-watch-screen" data-watch-size title="${esc(t('rrWatchReadOnly'))}"><img alt="${esc(t('rrWatchAlt'))}" hidden>${RR_WATCH_CURSOR}
      <span class="rr-watch-status" data-watch-status role="status">${esc(t('rrWatchConnecting'))}</span></button>`;
  document.body.appendChild(el);

  const session = apiSession(), events = new AbortController(), signal = events.signal;
  const grip = el.querySelector('[data-watch-grip]'), sizeBtn = el.querySelector('.rr-watch-btn[data-watch-size]');
  const menuBtn = el.querySelector('[data-watch-menu]'), preview = el.querySelector('.rr-watch-screen');
  const full = document.createElement('dialog');
  full.className = 'rr-watch-full';
  full.setAttribute('aria-label', label);
  // Started on Transfers or Receipts, it opens attached there (Transfers turns to Smart Transfer for it).
  if(state.view === 'transfers' && canOpen('transfers') && !rrWatchDock() && typeof tf !== 'undefined'){ tf.smartMode = true; render(); }
  let docked = !!rrWatchDock(), expanded = false, dock = null, dockView = docked ? state.view : null;
  let drag = null, frame = 0, menuLayer = null;
  const gutter = 12;
  const clamp = (n, max)=>Math.max(gutter, Math.min(n, max));
  const dismiss = (focus = false)=>{
    events.abort();
    cancelAnimationFrame(frame);
    document.documentElement.classList.remove('rr-floating-open');
    document.querySelectorAll('[data-rr-activity]').forEach(b=>b.setAttribute('aria-expanded', 'false'));
    if(dock) dock.hidden = true;
    menuLayer?.remove();
    full.remove();
    el.remove();
    if(rrCloseWatch === close){ rrCloseWatch = null; rrLiveWatch = null; }
    if(focus) document.querySelector('#mainContent [data-rr-activity]')?.focus({preventScroll:true});
  };
  const close = ()=>dismiss();
  const active = ()=>{
    if(!signal.aborted && apiSessionMatches(session)) return true;
    if(!signal.aborted) close();
    return false;
  };
  const shown = ()=>!el.hidden;
  const position = ()=>{
    const right = innerWidth - el.offsetWidth - gutter, bottom = innerHeight - el.offsetHeight - gutter;
    const nav = document.querySelector('.bottom-stack')?.getBoundingClientRect().height || 0;
    const at = drag?.position || rrWatchPosition || {x:isRtl() ? gutter : right, y:bottom - nav};
    return {x:clamp(at.x, right), y:clamp(at.y, bottom), nav};
  };
  const place = ()=>{
    if(!active() || docked || !shown()) return;
    const {x,y} = position();
    // One compositor position update per paint while moving the detached viewer.
    el.style.translate = x + 'px ' + y + 'px';
    document.documentElement.classList.add('rr-floating-open');
  };
  const schedule = ()=>{ if(!frame) frame = requestAnimationFrame(()=>{ frame = 0; place(); }); };
  const sync = ()=>{
    if(!active()) return;
    const nextDock = docked ? rrWatchDock() : null;
    if(dock && dock !== nextDock) dock.hidden = true;
    dock = nextDock;
    if(docked && !dock) expanded = false;
    if(docked){
      document.documentElement.classList.remove('rr-floating-open');
      el.style.removeProperty('translate');
    }
    el.hidden = docked && !dock;
    if(el.hidden){ menuLayer?.remove(); menuBtn.setAttribute('aria-expanded', 'false'); }
    // The page-turn transition strips IDs from its outgoing page.
    el.id = 'rrWatchFloating';
    el.classList.toggle('docked', docked);
    el.classList.toggle('floating', !docked);
    el.classList.toggle('expanded', expanded);
    if(dock){
      if(expanded && el.parentNode === dock) dock.style.minHeight = dock.offsetHeight + 'px';
      else if(!expanded) dock.style.removeProperty('min-height');
      dock.hidden = false;
    }
    if(dock && expanded){
      if(!full.isConnected) document.body.appendChild(full);
      if(el.parentNode !== full) full.appendChild(el);
      if(!full.open) full.showModal();
    }else{
      const host = dock || document.body;
      if(el.parentNode !== host) host.appendChild(el);
      if(full.open) full.close();
      full.remove();
    }
    const label = t(expanded ? 'rrWatchShrink' : 'rrWatchExpand');
    sizeBtn.setAttribute('aria-expanded', String(expanded));
    sizeBtn.setAttribute('aria-label', label);
    preview.setAttribute('aria-label', label);
    sizeBtn.innerHTML = expanded ? RR_WATCH_SHRINK : RR_WATCH_GROW;
    document.querySelectorAll('#mainContent [data-rr-activity]').forEach(b=>b.setAttribute('aria-expanded', String(shown())));
    place();
  };
  /* Moves glide: the window starts where it was and settles into its new place (attach, detach, bigger,
     smaller), a soft ease, never a jump. Off with Reduce Motion. */
  const flip = change=>{
    const from = el.isConnected && !el.hidden ? el.getBoundingClientRect() : null;
    change();
    if(!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = el.getBoundingClientRect();
    if(!to.width || !from.width || (Math.abs(from.left - to.left) < 2 && Math.abs(from.top - to.top) < 2 && Math.abs(from.width - to.width) < 2)) return;
    el.animate([{transformOrigin:'0 0', transform:`translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, opacity:.85},
      {transformOrigin:'0 0', transform:'none', opacity:1}], {duration:440, easing:'cubic-bezier(.22,.9,.24,1)'});
  };
  const toggleSize = ()=>{
    flip(()=>{ expanded = !expanded; sync(); });
    if(docked) sizeBtn.focus({preventScroll:true});
  };
  full.addEventListener('cancel', event=>{ event.preventDefault(); toggleSize(); }, {signal});
  const resize = new ResizeObserver(schedule);
  resize.observe(el);
  signal.addEventListener('abort', ()=>resize.disconnect(), {once:true});
  addEventListener('resize', schedule, {signal});
  addEventListener('keydown', event=>{
    if(event.key !== 'Escape' || !el.contains(document.activeElement)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if(docked && expanded) toggleSize(); else dismiss(true);
  }, {capture:true, signal});
  el.querySelectorAll('[data-watch-size]').forEach(b=>b.onclick = ()=>toggleSize());
  // Only the detached player moves. Capture keeps the grab continuous even over the app.
  grip.onpointerdown = event=>{
    if(docked || !event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    const rect = el.getBoundingClientRect();
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, left:rect.left, top:rect.top};
  };
  addEventListener('pointermove', event=>{
    if(!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if(!drag.position && Math.hypot(dx, dy) < 5) return;
    if(!drag.position){ grip.setPointerCapture(event.pointerId); el.classList.add('dragging'); }
    drag.position = {x:drag.left + dx, y:drag.top + dy};
    schedule();
  }, {signal});
  const finishDrag = event=>{
    if(drag?.id !== event.pointerId) return;
    if(drag.position){
      if(event.type === 'pointerup') drag.position = {x:drag.left + event.clientX - drag.x, y:drag.top + event.clientY - drag.y};
      const {x,y} = position();
      rrWatchPosition = {x,y};
    }
    drag = null;
    el.classList.remove('dragging');
    schedule();
  };
  addEventListener('pointerup', finishDrag, {signal});
  addEventListener('pointercancel', finishDrag, {signal});
  grip.addEventListener('lostpointercapture', finishDrag, {signal});
  el.querySelector('[data-close-activity]').onclick = ()=>dismiss(true);
  const changeDock = ()=>{
    if(!docked && !rrCanDockHere()) return;
    flip(()=>{
      expanded = false;
      docked = !docked;
      dockView = docked ? state.view : null;
      if(docked && !rrWatchDock()){
        if(state.view === 'transfers') tf.smartMode = true;
        render();
      }
      sync();
    });
    menuBtn.focus({preventScroll:true});
  };
  const openMenu = e=>{
    e.preventDefault();
    document.getElementById('ctxLayer')?.remove();
    const check = document.querySelector('#mainContent [data-rr-check]:not([disabled])'), stop = document.querySelector('#mainContent [data-rico="stop"]:not([disabled])');
    const items = [['size', t(expanded ? 'rrWatchShrink' : 'rrWatchExpand'), expanded ? RR_WATCH_SHRINK : RR_WATCH_GROW],
      // Attach only on Receipts or Transfers, named for that page; Detach names where it is attached.
      ...(docked ? [['dock', t(dockView === 'receipts' ? 'rrWatchDetachRr' : 'rrWatchDetach'), ICON_LINK]]
        : rrCanDockHere() ? [['dock', t(state.view === 'receipts' ? 'rrWatchAttachRr' : 'rrWatchAttach'), ICON_LINK]] : []),
      ...(check ? [['check', t('rrCheckNow'), ICON_REFRESH]] : []), ...(stop ? [['stop', t('rrStopRicoNow'), ICON_STOP, 'danger']] : []),
      ['close', t('rrWatchHide'), ICON_CLOSE_SM]];
    const W = Math.min(230, innerWidth - 24), H = items.length * 44 + 12;
    const at = e.clientX || e.clientY ? e : menuBtn.getBoundingClientRect();
    const left = Math.max(12, Math.min(at.clientX ?? at.left, innerWidth - W - 12)), top = Math.max(12, Math.min(at.clientY ?? at.bottom, innerHeight - H - 12));
    const layer = document.createElement('div');
    layer.id = 'ctxLayer'; layer.className = 'ctx-layer';
    layer.innerHTML = `<div class="ctx-scrim"></div><div class="ctx-menu small" role="menu" style="top:${top}px;left:${left}px;width:${W}px">${items.map(([k, label, icon, cls])=>`<button type="button" role="menuitem"${cls ? ` class="${cls}"` : ''} data-ctx="${k}"><span>${esc(label)}</span>${icon}</button>`).join('')}</div>`;
    (full.open ? full : document.body).appendChild(layer);
    menuLayer = layer;
    menuBtn.setAttribute('aria-expanded', 'true');
    const hideMenu = ()=>{
      closeContextMenu();
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.focus({preventScroll:true});
    };
    layer.querySelector('.ctx-scrim').onclick = hideMenu;
    layer.querySelector('.ctx-scrim').oncontextmenu = ev=>{ ev.preventDefault(); hideMenu(); };
    const entries = [...layer.querySelectorAll('[data-ctx]')];
    layer.addEventListener('keydown', ev=>{
      if(ev.key === 'Escape'){ ev.preventDefault(); hideMenu(); }
      if(!['ArrowUp','ArrowDown','Home','End'].includes(ev.key)) return;
      ev.preventDefault();
      const at = entries.indexOf(document.activeElement);
      const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? entries.length - 1 : (at + entries.length + (ev.key === 'ArrowUp' ? -1 : 1)) % entries.length;
      entries[next]?.focus({preventScroll:true});
    });
    entries[0]?.focus({preventScroll:true});
    layer.querySelectorAll('[data-ctx]').forEach(b=>b.onclick = ()=>{
      hideMenu();
      const k = b.dataset.ctx;
      if(k === 'size') toggleSize();
      else if(k === 'dock') changeDock();
      else if(k === 'check') check?.click();
      else if(k === 'stop') stop?.click();
      else dismiss(true);
    });
  };
  el.addEventListener('contextmenu', openMenu, {signal});
  menuBtn.addEventListener('click', openMenu, {signal});
  rrCloseWatch = close;
  rrLiveWatch = {sync, shown};
  sync();
  requestAnimationFrame(()=>el.classList.add('shown'));
  return {el, active, signal, shown};
}

/* Draws Rico's pointer moving the way a hand moves a mouse: a quick start and a gentle stop (minimum-jerk
   timing), a slight curve, and the time a move takes grows with the distance (about 0.15 s for a short hop,
   up to 0.4 s across the screen), counted on Rico's real screen (1440 px wide), not the small window. A
   press shows when the pointer arrives on the button. Positions are shares of the picture (0 to 1), so it
   stays right at any window size. Only drawing: Rico himself never waits for it. */
function rrWatchCursor(node, signal){
  let at = null, from = null, goal = null, t0 = 0, dur = 0, bend = 0, frame = 0, pressTimer = 0, pressAt = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const paint = ()=>{ node.style.setProperty('--x', at.x); node.style.setProperty('--y', at.y); };
  const press = ()=>{ node.classList.add('pressing'); clearTimeout(pressTimer); pressTimer = setTimeout(()=>node.classList.remove('pressing'), 150); };
  const step = now=>{
    frame = 0;
    if(!goal || signal.aborted) return;
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    const e = t * t * t * (10 - 15 * t + 6 * t * t);                      // minimum-jerk: how a hand moves
    const dx = goal.x - from.x, dy = goal.y - from.y, arc = Math.sin(Math.PI * t) * bend;
    at = {x:from.x + dx * e - dy * arc, y:from.y + dy * e + dx * arc * 1.5};
    paint();
    if(t < 1) frame = requestAnimationFrame(step);
    else { at = {...goal}; paint(); if(pressAt){ pressAt = false; press(); } }
  };
  signal.addEventListener('abort', ()=>{ cancelAnimationFrame(frame); clearTimeout(pressTimer); }, {once:true});
  return {
    to(x, y, mode){
      node.dataset.mode = mode === 'type' ? 'type' : 'point';
      node.dataset.x = x; node.dataset.y = y;   // where it is headed (the drawn spot moves there)
      const same = goal && Math.abs(goal.x - x) < 0.0005 && Math.abs(goal.y - y) < 0.0005;
      if(same){ if(mode === 'press' && !frame) press(); else if(mode === 'press') pressAt = true; node.hidden = false; return; }
      goal = {x, y};
      if(!at || node.hidden || still.matches){ at = {...goal}; paint(); node.hidden = false; if(mode === 'press') press(); return; }
      from = {...at};
      // Distance on Rico's real screen (1440 x 960): a hand takes longer for a longer move.
      const px = Math.hypot((x - from.x) * 1440, (y - from.y) * 960);
      dur = px < 2 ? 0 : Math.min(400, 130 + px * 0.2);
      bend = px < 40 ? 0 : (x > from.x ? 1 : -1) * Math.min(0.06, 18 / Math.max(px, 1));
      pressAt = mode === 'press';
      t0 = performance.now();
      node.hidden = false;
      if(!frame) frame = requestAnimationFrame(step);
    },
    hide(){ node.hidden = true; cancelAnimationFrame(frame); frame = 0; },
  };
}
function rrOpenActivity(trigger, {starting = false} = {}){
  if(!isRozha() || !['receipts','transfers'].includes(state.view)) return;
  if(rrCloseWatch){
    const wasVisible = rrLiveWatch?.shown();
    rrCloseWatch();
    if(!starting && wasVisible) return;
  }
  const {el, active, signal, shown} = rrWatchPlayer(t('rrActivityTitle'));
  if(trigger === document.activeElement) el.querySelector('.rr-watch-btn')?.focus({preventScroll:true});
  rrWatchStream(el, {active, signal, starting, shown});
}
/* Read-only Rico Live stream, shared by the floating window and Rico chat.
   A dropped frame or temporary network failure does not mean the helper stopped. */
function rrWatchStream(el, {active, signal, starting = false, waitMs = 20000, shown = ()=>true}){
  const image = el.querySelector('.rr-watch-screen img'), cursor = rrWatchCursor(el.querySelector('.rr-watch-cursor'), signal);
  const status = el.querySelector('[data-watch-status]');
  let picture = '', lastFrameAt = -Infinity, ticket = null, expires = 0, seen = false;
  let mode = null, preferRemote = false, remoteSeq = -1, failures = 0, localDenied = false;
  const deadline = performance.now() + (starting ? waitMs : 0);
  const notVisible = ()=>document.hidden || !shown();
  const isActive = ()=>!signal.aborted && active();
  const say = key=>{
    const text = t(key);
    if(status.textContent !== text) status.textContent = text;
    status.hidden = false;
  };
  const clear = ()=>{
    if(picture) URL.revokeObjectURL(picture);
    picture = '';
    image.removeAttribute('src');
    image.hidden = true;
    cursor.hide();
    el.classList.remove('live');
  };
  const waiting = (key = 'rrWatchWaiting')=>{
    if(!picture || performance.now() - lastFrameAt > 2500){
      clear();
      say(key);
    }else if(key === 'rrWatchWaiting'){
      // A no-frame reply can be shown without flashing away the recent image.
      cursor.hide();
      el.classList.remove('live');
      say(key);
    }
  };
  const delay = ms=>new Promise(resolve=>setTimeout(resolve, ms));
  const visible = ()=>{
    if(notVisible()) clear();
    else if(seen && !picture) say('rrWatchConnecting');
  };
  signal.addEventListener('abort', clear, {once:true});
  document.addEventListener('visibilitychange', visible, {signal});
  // Clear an old picture even if the next request or JPEG decode is still waiting.
  const watchdog = setInterval(()=>{ if(isActive() && !notVisible() && picture) waiting('rrWatchConnecting'); }, 500);
  const denied = status=>status === 401 || status === 403;
  const unavailable = ()=>{
    clear();
    say('rrWatchUnavailable');
  };
  const remote = async path=>{
    const r = await api('rico/watch/remote', {method:'POST', body:{since:path === '/ready' ? null : remoteSeq}, quiet:true, timeout:5000, signal});
    if(!r.ok) return new Response(null, {status:denied(r.status) ? r.status : r.status === 429 ? 429 : 503});
    if(path === '/ready') return new Response(null, {status:r.data?.online ? 204 : 503});
    if(!r.data?.online) return new Response(null, {status:204});
    if(Number.isFinite(r.data.seq)) remoteSeq = r.data.seq;  // permits recovery if the server sequence resets
    // "still": the picture shown is still Rico's screen (nothing changed), so keep it up.
    if(!r.data.image) return new Response(null, {status:304, headers:r.data.still ? {'X-Rico-Still':'1'} : {}});
    return new Response(Uint8Array.from(atob(r.data.image), byte=>byte.charCodeAt(0)), {status:200, headers:{'Content-Type':'image/jpeg', 'X-Rico-Pointer':r.data.pointer || ''}});
  };
  const direct = async (path, frameTicket = '')=>{
    const bridge = window.webkit?.messageHandlers?.ricoWatch;
    if(bridge){
      const frame = await bridge.postMessage({path, ticket:frameTicket});
      const headers = frame.image ? {'Content-Type':'image/jpeg', 'X-Rico-Pointer':frame.pointer || ''} : {};
      const body = frame.image ? Uint8Array.from(atob(frame.image), byte=>byte.charCodeAt(0)) : null;
      return new Response(body, {status:frame.status, headers});
    }
    return fetch(RR_WATCH_URL + path, {
      headers:frameTicket ? {Authorization:'Bearer ' + frameTicket} : undefined,
      cache:'no-store', credentials:'omit', redirect:'error', targetAddressSpace:'loopback',
      signal:AbortSignal.any([signal, AbortSignal.timeout(path === '/ready' ? 900 : 3000)]),
    });
  };
  const probe = async ()=>{
    let lastStatus = 503;
    for(const candidate of preferRemote ? ['remote', 'direct'] : ['direct', 'remote']){
      if(!isActive() || notVisible()) break;
      try{
        const res = await (candidate === 'direct' ? direct('/ready') : remote('/ready'));
        if(candidate === 'remote' && denied(res.status)) return res.status;
        if(res.ok){
          mode = candidate;
          failures = 0;
          if(mode === 'remote') remoteSeq = -1;
          return 204;
        }
        if(res.status === 429) lastStatus = 429;
      }catch{} // loopback may be unavailable on another device, or during a restart
    }
    return lastStatus;
  };
  const transportFailed = ()=>{
    if(++failures < 2) return;
    preferRemote = mode === 'direct';
    mode = null;
    failures = 0;
  };
  void (async ()=>{
    try{
      while(isActive()){
        if(notVisible()){ clear(); await delay(600); continue; }
        let frameDelay = mode === 'remote' ? 350 : 145;
        const requestedAt = performance.now();
        try{
          if(!mode){
            const ready = await probe();
            if(!isActive() || notVisible()) continue;
            if(denied(ready)){ unavailable(); break; }
            if(!mode){
              waiting(seen || performance.now() < deadline ? 'rrWatchConnecting' : 'rrWatchUnavailable');
              await delay(ready === 429 ? 5000 : 1800);
              continue;
            }
            frameDelay = mode === 'remote' ? 350 : 145;
          }
          // Only the loopback path needs a local ticket. Remote frames use the app session.
          if(mode === 'direct' && (!ticket || Date.now() > expires - 5000)){
            const res = await api('rico/watch', {method:'POST', body:{}, quiet:true, timeout:5000, signal});
            if(!isActive() || notVisible()) continue;
            if(denied(res.status)){ unavailable(); break; }
            if(!res.ok || typeof res.data?.ticket !== 'string' || !Number.isFinite(res.data.expires)){
              transportFailed();
              waiting('rrWatchConnecting');
              await delay(res.status === 429 ? 5000 : 900);
              continue;
            }
            ({ticket, expires} = res.data);
          }
          const res = await (mode === 'direct' ? direct('/frame', ticket) : remote('/frame'));
          if(!isActive() || notVisible()) continue;
          if(denied(res.status)){
            // A locally rejected ticket can have expired while the app slept. Refresh once.
            if(mode === 'remote'){ unavailable(); break; }
            ticket = null;
            if(localDenied){ preferRemote = true; mode = null; localDenied = false; }
            else localDenied = true;
            waiting('rrWatchConnecting');
            frameDelay = 900;
          }else if(res.status === 304 && picture && res.headers.get('X-Rico-Still') === '1'){
            failures = 0;
            lastFrameAt = performance.now();
          }else if(res.status === 204 || res.status === 304 || res.status === 429){
            failures = 0;
            localDenied = false;
            waiting(mode === 'remote' && res.status !== 204 ? 'rrWatchConnecting' : 'rrWatchWaiting');
            if(res.status === 429) frameDelay = mode === 'remote' ? 5000 : 255;
            else if(res.status === 204) frameDelay = 600;
          }else if(res.ok && res.headers.get('Content-Type') === 'image/jpeg'){
            const blob = await res.blob();
            if(!isActive() || notVisible()) continue;
            const next = URL.createObjectURL(blob), decoded = new Image();
            decoded.src = next;
            if(!await decoded.decode().then(()=>true, ()=>false) || !isActive() || notVisible()){
              URL.revokeObjectURL(next);
              if(isActive() && !notVisible()) waiting();
            }else{
              const old = picture;
              picture = next;
              image.src = picture;
              image.hidden = false;
              if(old) URL.revokeObjectURL(old);
              lastFrameAt = performance.now();
              seen = true;
              failures = 0;
              localDenied = false;
              el.classList.add('live');
              status.hidden = true;
              const [x, y, mode] = (res.headers.get('X-Rico-Pointer') || '').split(',');
              if(x && y && [x, y].every(n=>Number(n) >= 0 && Number(n) <= 1)) cursor.to(Number(x), Number(y), mode);
              else cursor.hide();
            }
          }else{
            transportFailed();
            waiting('rrWatchConnecting');
            frameDelay = 900;
          }
        }catch{
          if(!isActive()) break;
          transportFailed();
          waiting('rrWatchConnecting');
          frameDelay = 900;
        }
        await delay(Math.max(16, frameDelay - (performance.now() - requestedAt)));
      }
    }finally{
      clearInterval(watchdog);
      document.removeEventListener('visibilitychange', visible);
      if(!isActive()) clear();
    }
  })();
}
// Check the connection from this device, separately from the helper's status on the Mac.
let rrNetworkAt = -Infinity, rrNetworkSlow = false;
function rrPaintNetwork(){
  const info = navigator.connection;
  const slow = !rrOffline() && (rrNetworkSlow || ['slow-2g','2g'].includes(info?.effectiveType) || info?.rtt >= 900);
  document.querySelectorAll('[data-rr-slow]').forEach(note=>{ note.hidden = !slow; });
}
function rrCheckNetwork(){
  rrPaintNetwork();
  if(rrOffline() || document.hidden || performance.now() - rrNetworkAt < 60_000) return;
  const start = rrNetworkAt = performance.now();
  void api('health', {quiet:true, timeout:5000}).then(r=>{
    if(r.stale) return;
    rrNetworkSlow = (r.ok || r.status === 0) && performance.now() - start >= 2500;
    rrPaintNetwork();
  });
}
navigator.connection?.addEventListener?.('change', rrPaintNetwork);
function attachRicoBar(){
  if(document.querySelector('[data-rr-slow]')) rrCheckNetwork();
  document.querySelectorAll('[data-rr-activity]').forEach(b=>b.onclick = ()=>rrOpenActivity(b));
  document.querySelectorAll('[data-rr-check]').forEach(b=>b.onclick = ()=>withBusy(b, async ()=>{
    const res = await api('rico/check-now', {method:'POST', body:{}});
    const h = res.data?.helper || (res.ok ? res.data : null);
    if(h){ if(rr.data) rr.data.helper = h; if(typeof tf !== 'undefined' && tf.data) tf.data.helper = h; }
    const err = res.data?.error;
    if(!res.ok && err !== 'already_checking') toast(err === 'rico_off' ? t('rrCheckRicoOff') : err === 'rico_old' ? t('rrCheckOld') : t('saveFailed'), 'error');
    rrRepaintKeep();
  }));
  document.querySelectorAll('[data-rico]').forEach(b=>b.onclick = async ()=>{
    b.disabled = true;
    const action = b.dataset.rico, view = state.view, session = apiSession();
    if(action === 'stop') rrCloseWatch?.();
    const res = await api('receipts-settings/rico', {method:'POST', body:{action}});
    if(!apiSessionMatches(session)) return;
    const h = res.data?.helper || (res.ok ? res.data : null);
    if(h){ if(rr.data) rr.data.helper = h; if(typeof tf !== 'undefined' && tf.data) tf.data.helper = h; }
    if(!res.ok) toast(res.data?.error === 'launcher_off' ? t('rrLauncherOff') : t('saveFailed'), 'error');
    rrRepaintKeep();
    if(res.ok && action !== 'stop' && state.view === view && state.settings?.ricoInlineWindow !== false){
      rrOpenActivity(document.querySelector('#mainContent [data-rr-activity], #mainContent [data-rico="' + action + '"]'), {starting:true});
    }
  });
  document.querySelectorAll('[data-to-history]').forEach(b=>b.onclick = ()=>{ state.histMode = b.dataset.toHistory; goView('history'); });
  // Waiting to send: one, or all of them one after another (each still asks what it needs to).
  document.querySelectorAll('[data-rr-send]').forEach(b=>b.onclick = ()=>{ const r = rrFind(b.dataset.rrSend); if(r) withBusy(b, ()=>rrSend(r, true)); });
  document.querySelectorAll('[data-tf-send]').forEach(b=>b.onclick = ()=>{ const r = tfFind(b.dataset.tfSend); if(r) withBusy(b, ()=>tfSend(r, true)); });
  document.querySelector('[data-rr-sendall]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ for(const r of rr.data.receipts.filter(x=>x.status === 'draft' && x.pendingSend && x.id !== rr.id)){ if(await rrSend(r, true) !== true) break; } }));
  document.querySelector('[data-tf-sendall]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{ for(const r of tf.data.transfers.filter(x=>x.status === 'draft' && x.pendingSend && x.id !== tf.id)){ if(await tfSend(r, true) !== true) break; } }));
}
/* Redraws without losing the place on the page (a form being typed keeps its scroll). */
function rrRepaintKeep(){ const top = scrollBox().scrollTop; render(); scrollBox().scrollTop = top; }
/* The filter (made in the app or on Telegram), shared by the Receipts tab and History > Receipts. */
function rrFiltered(list){
  const f = rr.filter;
  return list.filter(r=>f.src === 'all' || (r.source === 'telegram' ? 'telegram' : 'app') === f.src);
}
function rrFilterBar(list){
  if(!list.length) return '';
  const f = rr.filter;
  // Chips, not a drop-down (Rozh, 2026-12-16): every choice is in sight and one tap picks it.
  return rrSrcChips('rr', f.src);
}
function rrSrcChips(kind, on){
  return `<div class="rr-filters"><div class="pill-seg rr-filter-chips" role="radiogroup" aria-label="${esc(t('rrFilter_src'))}">${[['all', t('rrAllPlaces')], ['app', t('rrSource_app')], ['telegram', t('rrSource_telegram')]].map(([v, label])=>`<button type="button" class="pill-seg-btn" role="radio" aria-checked="${on === v}" data-${kind}-src="${v}">${esc(label)}</button>`).join('')}</div></div>`;
}
function attachRrFilters(){
  document.querySelectorAll('[data-rr-src]').forEach(b=>b.onclick = ()=>{ if(rr.filter.src === b.dataset.rrSrc) return; rr.filter.src = b.dataset.rrSrc; rrRepaintKeep(); });
}
/* Start Rico (real or practice) or stop him, through the launcher on the Mac. */
function rrRicoControls(h){
  const l = h.launcher || {};
  const busy = !!l.command;
  const btn = (action, label, cls = '')=>`<button type="button" class="rr-ctl ${cls}" data-rico="${action}" ${busy || !l.online ? 'disabled' : ''}>${esc(label)}</button>`;
  const buttons = h.online ? btn('stop', t('rrStopRicoNow'), 'stop') : `${btn('real', t('rrStartRico'), 'go')}${btn('practice', t('rrPractice'))}`;
  return `<div class="rr-ctls">${buttons}</div>`;
}
function rrRicoNote(h){
  const l = h.launcher || {};
  // While Rico is on, a launcher that hasn't checked in is not news ("the Mac is off" would contradict
  // "Rico is on"); it only matters for starting him.
  let line = !l.online ? (h.online ? '' : t('rrLauncherOff')) : l.command ? t('rrLauncherWorking') : l.result || '';
  // The launcher's last word "Rico is off." only repeats (or, once he is on, contradicts) the status above it.
  if(!l.command && /^Rico is (off|on)\.?$/i.test(line.trim())) line = '';
  return line ? `<p class="rr-ctl-note">${esc(line)}</p>` : '';
}
/* Practice runs end as "problem" on purpose: they are not something to fix. */
const rrIsPractice = r=> r.status === 'problem' && (r.mode === 'practice' || /^Practice run/.test(r.problem || ''));
/* Real or practice: set when Rico takes the receipt (older ones are read from his message). */
const rrModeOf = r=> r.mode || (/^Practice run/.test(r.problem || '') ? 'practice' : ['saving','saved'].includes(r.status) ? 'real' : null);
function rrHelperLine(h){
  if(h.stopped) return t('rrRicoStopped');
  if(!h.online) return t('rrRicoOff');
  const on = h.busyWith ? t('rrRicoBusy') : t('rrRicoOn');
  return h.mode === 'practice' ? on + ' · ' + t('rrPracticeShort') : on;
}
const rrWhen = d=> d ? formatIraqDateTime(new Date(d), {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}) : '';
const rrSourceName = r=> t('rrSource_' + (['telegram','rico','phone'].includes(r.source) ? r.source : 'app'));
/* These logs name the person who actually sent or retried the job; the draft author can differ. */
const rrSender = r=> r.sentAt && (r.log || []).find(e=>Date.parse(e.at) === Date.parse(r.sentAt) && accountLabel(e.who))?.who;
/* What Rico did, as a Mac Terminal window (Rozh's pick B, 2026-12-18): times in grey, people in blue, done
   steps with a green tick, a step waiting for a person with a yellow ring, a ~ prompt at the end. The three
   dots work: red closes the window (a small button brings it back), yellow folds it to its title bar, green
   opens it full screen (green again or Escape brings it back). */
const RR_WAITING = /waiting|چاوەڕێ|انتظار|ينتظر/i;
function rrTermLog(r, label){
  const names = [...new Set(r.log.map(e=>accountLabel(e.who)).filter(Boolean))].sort((a, b)=>b.length - a.length);
  const blue = text=>{ let h = esc(text); for(const n of names) h = h.split(esc(n)).join(`<span class="rr-term-who">${esc(n)}</span>`); return h; };
  const lines = r.log.slice(-20).map(e=>{
    const wait = RR_WAITING.test(e.text) && !/approved/i.test(e.text), person = !!accountLabel(e.who);
    return `<p><time>${esc(formatIraqDateTime(new Date(e.at), {hour:'numeric', minute:'2-digit'}))}</time><i class="${wait ? 'wait' : person ? 'who' : 'ok'}" aria-hidden="true">${wait ? '○' : '✓'}</i><span dir="auto">${blue(e.text)}</span></p>`;
  }).join('');
  const title = 'rico · ' + label;
  return `<div class="rr-term-wrap"><div class="rr-term" role="region" aria-label="${esc(t('rrWhatRicoDid'))}">
    <div class="rr-term-bar"><span class="rr-term-dots">
      <button type="button" class="red" data-term="close" aria-label="${esc(t('rrTermClose'))}" title="${esc(t('rrTermClose'))}"></button>
      <button type="button" class="yellow" data-term="fold" aria-label="${esc(t('rrTermFold'))}" title="${esc(t('rrTermFold'))}"></button>
      <button type="button" class="green" data-term="full" aria-label="${esc(t('rrTermFull'))}" title="${esc(t('rrTermFull'))}"></button></span>
      <span class="rr-term-title" dir="ltr">${esc(title)}</span></div>
    <div class="rr-term-body" dir="ltr">${lines}<p class="rr-term-end"><span>~</span><b class="rr-term-caret" aria-hidden="true"></b></p></div></div>
    <button type="button" class="btn rr-term-open" data-term="open" hidden>${esc(t('rrWhatRicoDid'))}</button></div>`;
}
function attachRrTerm(root = document){
  root.querySelectorAll('.rr-term-wrap').forEach(wrap=>{
    const win = wrap.querySelector('.rr-term'), open = wrap.querySelector('.rr-term-open');
    const exitFull = ()=>{ win.classList.remove('full'); wrap.style.minHeight = ''; window.removeEventListener('keydown', onKey, true); };
    const onKey = e=>{ if(e.key === 'Escape'){ e.preventDefault(); e.stopImmediatePropagation(); exitFull(); } };
    wrap.querySelectorAll('[data-term]').forEach(b=>b.onclick = ()=>{
      const k = b.dataset.term;
      if(k === 'close'){ exitFull(); win.hidden = true; open.hidden = false; open.focus({preventScroll:true}); }
      else if(k === 'open'){ win.hidden = false; open.hidden = true; win.classList.remove('folded'); }
      else if(k === 'fold'){ exitFull(); win.classList.toggle('folded'); }
      else if(win.classList.contains('full')) exitFull();
      else { wrap.style.minHeight = win.offsetHeight + 'px'; win.classList.remove('folded'); win.classList.add('full'); window.addEventListener('keydown', onKey, true); }
    });
    // A folded window opens again from its title bar too.
    wrap.querySelector('.rr-term-bar').addEventListener('click', e=>{ if(!e.target.closest('button') && win.classList.contains('folded')) win.classList.remove('folded'); });
  });
}
function rrStatusLine(r){
  // The status is the label beside it; this line says what else matters.
  const base = [r.invoice ? '#' + r.invoice : '', rrWhen(r.sentAt || r.createdAt), rrSourceName(r)];
  if(r.status === 'saved' && r.finance?.tab) base.push(t('rrInInvoices')(r.finance.tab));
  if(r.status === 'problem' && !rrIsPractice(r)) base.push(r.problem || '');
  return actionMeta(base, r.by);
}
function attachReceiptsEvents(){
  rcButtonSync();
  if(rr.page === 'view') return attachReceiptView();
  if(qdPhone()) return qdAttach();
  document.querySelectorAll('[data-rr-open]').forEach(b=>b.onclick = ()=>rrOpen(b.dataset.rrOpen));
  attachRrFilters();
  attachRicoBar();
  if(rr.page === 'edit' && rrFind(rr.id)) attachReceiptEdit();
  else if(document.querySelector('.rr-listpage')) attachReceiptList();
}
function rrOpen(id){
  const r = rrFind(id); if(!r) return;
  if(r.status === 'draft'){ rrDropBlankForm(r.id); rr.formId = id; }
  rr.id = id; rr.page = r.status === 'draft' ? 'edit' : 'view';
  render(); scrollBox().scrollTo({top:0});
}
/* Back from a sent receipt: to the form, with whatever was being typed in it. */
function rrBack(){ rr.page = 'list'; rr.id = null; render(); scrollBox().scrollTo({top:0}); }
/* A form nobody typed in is never kept. */
function rrDropBlankForm(keep){
  const f = rrFind(rr.formId);
  if(f && f.id !== keep && f.status === 'draft' && !f.version && rrIsEmpty(f)) rr.data.receipts = rr.data.receipts.filter(x=>x.id !== f.id);
}
function rrNewDraft(copyOf, draw = true){
  if(!rr.data?.catalog?.items?.length){ if(draw) toast(t('rrNoCatalog'), 'error'); return; }
  rrDropBlankForm();
  const src = copyOf || {};
  const r = {id:crypto.randomUUID(), by:state.account, source:'app', status:'draft', supplier:src.supplier || '', invoice:'',
    zone:src.zone || 'Main Storage', currency:src.currency || 'IQD', rate:src.rate ?? null, delivery:src.delivery ?? null,
    lines:(src.lines || []).map(l=>({...l})), total:null, warnings:[], log:[], photos:[], version:0, createdAt:new Date().toISOString()};
  if(!r.lines.length) r.lines.push({item:'', unit:'', qty:null, cost:null});
  rr.data.receipts.unshift(r);
  rr.id = rr.formId = r.id; rr.page = 'edit'; rr.fresh = true;
  if(draw){ render(); scrollBox().scrollTo({top:0}); }
}

/* ---------- Writing a receipt ---------- */
function rrItem(name){ return rr.data.catalog.items.find(i=>i.name === name) || null; }
function rrBackBar(title, extra = ''){
  return `<header class="rr-head"><button type="button" class="rr-back" id="rrBack" aria-label="${esc(t('rrBack'))}"><svg width="10" height="16" viewBox="0 0 12 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg></button><h1>${esc(title)}</h1>${extra}</header>`;
}
/* A search box with its own list: typing narrows it, Tab (Shift+Tab) and the arrows go through the
   matches, Enter picks one and moves on. The list opens by itself only while nothing is picked yet, so
   Tab still leaves a box that already has its answer. */
/* Keeps the whole line in sight while typing: a line's search box goes near the top (room for its list
   below it), any other box shows its whole line (item, amount, unit). */
function rrReveal(el){
  const show = ()=>{
    if(!el.isConnected) return;
    const line = el.closest('.rr-line');
    if(line && el.matches('[data-l-item]')){
      // A new line: the one just filled in stays in sight above it (Rozh, 2026-12-15), so she can see
      // what she added. Only if both don't fit (a short phone screen with the keyboard up) the new line wins.
      const prev = line.previousElementSibling?.classList.contains('rr-line') ? line.previousElementSibling : null;
      // Below the new line: the tab bar, or nothing much when the keyboard is up.
      const vh = globalThis.visualViewport?.height || innerHeight, pad = vh < innerHeight - 120 ? 12 : 110;
      if(!prev || prev.offsetHeight + line.offsetHeight + 12 <= vh - 96 - pad) (prev || line).scrollIntoView({block:'start'});
      else { line.style.scrollMarginBottom = pad + 'px'; line.scrollIntoView({block:'end'}); }
    }
    else (line || el).scrollIntoView({block:'nearest'});
  };
  // After the page has settled (a redraw puts the old scroll place back first).
  show(); requestAnimationFrame(()=>requestAnimationFrame(show));
}
/* Line shortcuts on the Receipts and Transfers forms. Each can be changed (press ? › Change); the
   standard ones: ⌥N new line, ⌥D the same item again, ⌥X remove the line, ⌥U its unit, ⌥↑ ⌥↓ the
   same box on the line above or below, ⌥Y Record for yesterday (Transfers). Keys are matched by
   position, so a Mac's ⌥ letters don't matter. */
// unit: on an amount, opens the unit menu and then moves through the units; next: from an amount to the next item.
const RR_KEYS = {sidebar:'Mod+Backslash', check:'Alt+KeyC', unit_menu:'Tab', next:'Enter', add:'Alt+KeyN', dup:'Alt+KeyD', del:'Alt+KeyX', unit:'Alt+KeyU', up:'Alt+ArrowUp', down:'Alt+ArrowDown'};
const rrKeyOf = act=> (state.settings?.keys && state.settings.keys[act]) || RR_KEYS[act];
/* An event as "Mod+Alt+Shift+KeyN" (Mod is ⌘ on a Mac, Ctrl elsewhere). */
const rrCombo_ = e=> [(e.metaKey || e.ctrlKey) ? 'Mod' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', e.code].filter(Boolean).join('+');
/* On an amount box (Receipts and Transfers): the unit-menu key (Tab unless changed under ?) opens that
   line's unit menu; the key again moves through the units and Enter picks one, then the amount has the
   focus again. Shift+Tab still goes back a box. True when the menu opened. */
function rrUnitMenuKey(e, sel, before){
  if(e.isComposing || rrCombo_(e) !== rrKeyOf('unit_menu') || !sel || sel.disabled || sel.options.length < 2) return false;
  e.preventDefault(); before?.(); openSelPop(sel); return true;
}
function rrLineKeys(e, a){
  if(document.querySelector('.modal-overlay:not(.closing)') || !(e.altKey || e.metaKey || e.ctrlKey)) return false;
  const combo = rrCombo_(e), act = Object.keys(RR_KEYS).find(k=>k !== 'unit_menu' && k !== 'next' && k !== 'sidebar' && k !== 'check' && rrKeyOf(k) === combo);
  if(!act) return false;
  const line = document.activeElement?.closest?.('.rr-line'), i = line ? +line.dataset.line : -1;
  const kind = el=> el?.matches?.('[data-l-item]') ? 'item' : el?.matches?.('[data-l-qty]') ? 'qty' : el?.matches?.('[data-l-cost]') ? 'cost' : el?.classList?.contains('sel-btn') ? 'unit' : 'item';
  const run = fn=>{ e.preventDefault(); e.stopPropagation(); fn(); return true; };
  if(act === 'add') return run(()=>a.add());
  if(i < 0) return false;
  if(act === 'dup') return run(()=>a.dup(i));
  if(act === 'del') return run(()=>line.querySelector('[data-l-del]')?.click());
  if(act === 'unit') return run(()=>line.querySelector('.sel-btn')?.click());
  const other = document.querySelector(`.rr-line[data-line="${i + (act === 'down' ? 1 : -1)}"]`); if(!other) return false;
  const want = kind(document.activeElement);
  const el = want === 'qty' ? other.querySelector('[data-l-qty]') : want === 'cost' ? other.querySelector('[data-l-cost]') : want === 'unit' ? other.querySelector('.sel-btn') : other.querySelector('[data-l-item]');
  return run(()=>{ el.focus({preventScroll:true}); rrReveal(el); });
}
/* N on the Receipts or Transfers form: the first empty line's search (or a new line). */
function rrFocusFree(){
  // On the Receipts list, N starts a new receipt.
  const nb = document.getElementById('rrNew'); if(nb){ nb.click(); return; }
  const free = [...document.querySelectorAll('.rr-edit [data-l-item]')].find(el=>!el.value);
  if(free){ free.focus({preventScroll:true}); rrReveal(free); }
  else document.querySelector('#rrAdd, #tfAdd')?.click();
}
function rrCombo(id, value, placeholder, attrs = ''){
  return `<div class="rr-combo"><input id="${id}" class="rr-input" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}List" autocomplete="off" spellcheck="false" dir="auto" value="${esc(value || '')}" placeholder="${esc(placeholder)}" ${attrs}><div class="rr-pop" id="${id}List" role="listbox" hidden></div></div>`;
}
function rrComboBind(input, names, onPick, extra, locked){
  const pop = input.nextElementSibling;
  let shown = [], hi = -1, picked = input.value;
  const blocked = n=>!!locked?.(n);
  const paint = ()=>{
    pop.innerHTML = shown.length ? shown.map((n, i)=>`<div class="rr-opt${i === hi ? ' hi' : ''}${n === picked ? ' on' : ''}${blocked(n) ? ' tf-option-locked' : ''}" role="option" aria-disabled="${blocked(n)}" id="${input.id}O${i}" aria-selected="${i === hi}" data-i="${i}">${extra ? `<span dir="auto">${esc(n)}</span><small>${esc(extra(n))}</small>` : `<span dir="auto">${esc(n)}</span>`}</div>`).join('')
      : `<div class="rr-opt none">${esc(t('rrNoMatch'))}</div>`;
    mark(true);
  };
  // One highlighted row: the arrow keys and the mouse move the same one, like a Mac menu.
  const mark = scroll=>{
    pop.querySelectorAll('[data-i]').forEach(o=>{ const on = +o.dataset.i === hi; o.classList.toggle('hi', on); o.setAttribute('aria-selected', String(on)); });
    if(hi >= 0) input.setAttribute('aria-activedescendant', `${input.id}O${hi}`); else input.removeAttribute('aria-activedescendant');
    if(scroll) pop.querySelector('.hi')?.scrollIntoView({block:'nearest'});
  };
  pop.addEventListener('pointermove', e=>{
    if(e.pointerType !== 'mouse') return;
    const o = e.target.closest('[data-i]');
    if(!o) return;
    const next = blocked(shown[+o.dataset.i]) ? -1 : +o.dataset.i;
    if(next !== hi){ hi = next; mark(false); }
  });
  const open = q=>{
    const choices = typeof names === 'function' ? names(q) : names;
    shown = (q ? globalThis.RicottaSearch.rank(choices, q, n=>n) : choices).slice(0, 80);
    hi = shown.length ? (q ? 0 : Math.max(0, shown.indexOf(picked))) : -1;
    if(hi >= 0 && blocked(shown[hi])) hi = -1;
    pop.hidden = false; input.setAttribute('aria-expanded', 'true'); paint();
  };
  const close = ()=>{ pop.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const pick = n=>{
    // Leaving a stocked neighbor selected when a locked row was clicked could let Enter pick it.
    if(blocked(n)){ hi = -1; mark(false); return; }
    picked = n; input.value = n; close(); onPick(n, false);
  };
  // A click (or Tab) on a box shows the whole list, the chosen one marked; nothing is selected. The first
  // letter typed starts a new search in place of the chosen name; Delete clears it.
  input.addEventListener('focus', ()=>{ open(''); });
  input.addEventListener('mousedown', ()=>{ if(document.activeElement === input && pop.hidden) open(''); });
  input.addEventListener('input', ()=>open(input.value.trim()));
  input.addEventListener('keydown', e=>{
    if(picked && input.value === picked && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey){ input.value = ''; }
    if((e.key === 'Backspace' || e.key === 'Delete') && picked && input.value === picked){ e.preventDefault(); input.value = ''; open(''); return; }
    if(pop.hidden){
      if(e.key === 'ArrowDown'){ e.preventDefault(); open(''); }
      else if(e.key === 'Enter' && !e.metaKey && !e.ctrlKey && picked && input.value === picked){ e.preventDefault(); if(!blocked(picked)) onPick(picked, true); }
      return;
    }
    if((e.key === 'Tab' || e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length){
      const back = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
      const step = back ? -1 : 1;
      let i = hi < 0 ? (back ? shown.length - 1 : 0) : hi + step;
      for(let tried = 0; tried < shown.length; tried++, i += step){
        const next = (i + shown.length) % shown.length;
        if(!blocked(shown[next])){ e.preventDefault(); hi = next; mark(true); break; }
      }
      return;
    }
    if(e.key === 'Enter' && !e.metaKey && !e.ctrlKey){ e.preventDefault(); if(hi >= 0) pick(shown[hi]); return; }
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); input.value = picked; close(); }
  });
  input.addEventListener('blur', ()=>{ close(); if(input.value !== picked) input.value = picked; });
  pop.addEventListener('mousedown', e=>e.preventDefault());
  pop.addEventListener('click', e=>{ const o = e.target.closest('[data-i]'); if(o) pick(shown[+o.dataset.i]); });
}
/* Number boxes take digits only (Arabic and Kurdish digits become 0-9), plus one dot where decimals are
   allowed. Money boxes (unit cost, delivery) show commas while typing, 38,578.5, and the cursor stays
   where it was. */
function rrOnlyNum(el, dec, commas = false){
  // The typing rules are numbers.js's (numType): every box shows thousands commas now. In a quantity
  // (commas false) a comma just typed is the decimal mark, 2,5 is two and a half, while 1,480 pasted
  // stays one thousand four hundred and eighty; in money boxes a comma is always a thousands mark.
  return numType(el, {dec, comma:dec && !commas ? 'qty' : 'group'});
}
const rrCommas = numGroup;
const rrShowNum = v=> v == null || v === '' ? '' : rrCommas(String(v));
/* What a number box shows. While a box is being typed in, the form keeps the text as it was typed
   (key + 'Text', never sent): any redraw of the form (a new line appearing, the line's question, Rico's
   status, coming back online) used to rebuild the box from the number alone, so "12." came back as "12"
   and the dot vanished, and "1.50" lost its 0. The text is used only while it still reads as the number
   kept, so a number changed some other way (a photo read by Rico, another device) always shows. */
const rrTextNum = s=> s === '' ? null : Number(String(s).replace(/,/g, ''));
function rrBoxText(o, key, commas = true){
  const v = o?.[key] ?? null, typed = o?.[key + 'Text'];
  if(typeof typed === 'string' && Object.is(rrTextNum(typed), v)) return typed;
  if(Number.isNaN(v)) return '';
  return commas ? rrShowNum(v) : v == null ? '' : String(v);
}
/* Typing keeps the text, and so does leaving the box (2.100 stays 2.100); only a dot left at the end goes ("12." shows as 12), unless it can't be read (that
   box stays as typed, in red). A box taken away by a redraw has not been left: its new copy keeps it. */
function rrKeepTyped(o, key, el){ o[key + 'Text'] = el.value; }
function rrTidyTyped(o, key, el){
  // A box taken off the page by a redraw also fires blur (while still attached), so wait a tick: only a box
  // still on the page and no longer focused has really been left.
  setTimeout(()=>{ if(!o || !el?.isConnected || document.activeElement === el || Number.isNaN(o[key])) return; const x = o[key + 'Text']; if(typeof x === 'string' && x.endsWith('.')) o[key + 'Text'] = x.slice(0, -1); }, 0);
}
/* Strict entry for amounts that will be acted on. Commas must be thousands separators. */
function rrStrictAmount(value, decimals){
  const text = String(value ?? '').trim().replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6f0).replaceAll('٬', ',').replace('٫', '.');
  const parts = text.split('.');
  if(parts.length > 2 || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(parts[0]) ||
    (parts.length === 2 && (!/^\d+$/.test(parts[1]) || parts[1].length > decimals))) return NaN;
  return Number(text.replaceAll(',', ''));
}
function rrCostFromTotal(text, qty, currency){
  const usd = currency === 'USD', scale = usd ? 1000 : 1;
  const amount = rrStrictAmount(text, usd ? 3 : 0);
  if(!(qty > 0 && qty <= 99999 && Number(qty.toFixed(3)) === qty && Number.isSafeInteger(Math.round(amount * scale)) && amount > 0)) return {error:'rrMathAmount'};
  const qtyMillis = BigInt(Math.round(qty * 1000)), totalUnits = BigInt(Math.round(amount * scale));
  const denominator = qtyMillis * BigInt(scale);
  const cost = Number((totalUnits * 1000000n + denominator / 2n) / denominator) / 1000;
  if(!(cost > 0 && cost < 1e10) || globalThis.RicottaReceipts.lineTotal({qty, cost}, currency) !== amount) return {error:'rrMathMismatch'};
  return {cost};
}
function rrMathReset(l){
  delete l.mathText;
  delete l.mathError;
  delete l.mathCost;
}
const RR_MOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
/* Phones, one question at a time: a line is finished with its item, unit, amount and price. */
const rrQaDone = l=> !!(l.item && l.unit && l.qty > 0 && l.cost > 0);
function rrQaSum(l, currency){
  const total = globalThis.RicottaReceipts.lineTotal(l, currency);
  return `<b dir="auto">${esc(l.item || '')}</b><span class="qa-sum-val">${esc(rrNum(l.qty, 3) + ' ' + rrUnitShow(l.unit))} · <span dir="ltr">${esc(rrMoney(total, currency))}</span></span>`;
}
const rrQaDetailsDone = (r, cat)=> !!(r.supplier && cat.zones.includes(r.zone) && (r.currency !== 'USD' || r.rate > 0));
const rrQaDetailsSum = r=> `<b dir="auto">${esc(r.supplier || '')}</b><span class="qa-sum-val">${esc([r.zone, r.invoice ? '#' + r.invoice : '', r.currency].filter(Boolean).join(' · '))}</span>`;
/* Stable prices (Rozh, 2026-12-20): suppliers whose prices stay the same, like the bakeries, are
   chosen once in Manage > Suppliers, for everyone. Their receipts start with the switch on, others off;
   the switch on a receipt changes only that receipt. */
// Kept when a shorter helper status (Rico's signals) replaces the full one.
const rrStableList = ()=>{
  const l = rr.data?.helper?.stableSuppliers;
  if(Array.isArray(l)) rr.stableList = l;
  return rr.stableList || [];
};
function rrStableOn(r){
  if(typeof r.stableOn === 'boolean') return r.stableOn;
  return !!r.supplier && rrStableList().includes(r.supplier);
}
function rrStableField(r){
  const on = rrStableOn(r);
  return `<div class="rr-field rr-stable"><span class="rr-label">${esc(t('rrStable'))}</span>
    <div class="rr-cur rr-switch" role="group" aria-label="${esc(t('rrStable'))}">
      <button type="button" class="rr-choice" data-stable="off" aria-pressed="${!on}">${esc(t('rrSwitchOff'))}</button>
      <button type="button" class="rr-choice" data-stable="on" aria-pressed="${on}">${esc(t('rrSwitchOn'))}</button>
    </div></div>`;
}
/* A supplier off the stable list: its last prices are asked for only when a receipt turns the switch on. */
async function rrFetchStable(r){
  const name = r.supplier, res = await api('receipts-stable?supplier=' + encodeURIComponent(name), {quiet:true});
  if(!res.ok || !rr.data || r.supplier !== name) return;
  rr.data.stable = {...rr.data.stable, [name]:{prices:res.data?.prices || []}};
  if(rrRefreshStable(r) && rrFind(rr.id) === r){ rrSaveSoon(r); rrRepaintKeepFocus(); }
}
/* A filled stable price is locked (Rozh, 2026-12-22): the box can't be typed in and carries a small lock.
   To type another price, the receipt's Fill stable prices switch goes off. */
function rrStableMarkSync(box, l){
  if(box){ box.readOnly = l.stableCost != null; box.tabIndex = box.readOnly ? -1 : 0; }
  const wrap = box?.closest('.rr-cost-box'), mark = wrap?.querySelector('.rr-stable-mark');
  if(!wrap || (l.stableCost != null) === !!mark) return;
  if(mark){ mark.remove(); return; }
  wrap.insertAdjacentHTML('afterbegin', `<span class="rr-stable-mark" title="${esc(t('rrStableMark'))}" aria-label="${esc(t('rrStableMark'))}" role="img">${ICON_STABLE}</span>`);
  if(!reducedMotion()) wrap.firstElementChild.animate([{opacity:0, transform:'scale(.6)'}, {opacity:1, transform:'none'}], {duration:220, easing:'cubic-bezier(.23,1,.32,1)'});
}
/* Settings > Receipts > Stable prices (Rozh, 2026-12-22: set up in Settings only). One row that opens its own
   window: the chosen suppliers at the top, every other one below, with a search. Names are the restaurant
   app's own, as receipts use them. Only Rozh changes them. */
const rrStableCount = ()=>rr.data ? t('supplierCount')(rrStableList().length) : '';
function renderStableSettings(){
  if(!canOpen('receipts') || !isRozha()) return '';
  if(!rr.data && !rr.loading) rrLoad(true).then(()=>{ const el = document.querySelector('#stablePricesBtn small'); if(el) el.textContent = rrStableCount(); });
  return `<div class="section-title">${esc(t('rrTitle'))}</div><div class="form-card settings-rows"><button type="button" class="settings-row" id="stablePricesBtn">${setIcon('stable')}<span>${esc(t('rrStableTitle'))}<small>${esc(rrStableCount())}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button></div>`;
}
async function openStablePrices(){
  const {el, close} = openKitchenSheet('stable-sheet', `<div class="st-head"><h2>${esc(t('rrStableTitle'))}</h2><button type="button" class="dm-x" data-st-close aria-label="${esc(t('shortClose'))}">${TP_ICONS.x}</button></div>
    <p class="st-hint">${esc(t('rrStableHint'))}</p>
    <div class="search-wrap st-search">${ICON_SEARCH}<input type="search" class="search-input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="${esc(t('rrStableFind'))}" placeholder="${esc(t('rrStableFind'))}"></div>
    <div class="st-list">${loadingLines(5)}</div>`, t('rrStableTitle'), {returnFocus:document.getElementById('stablePricesBtn')});
  el.querySelector('[data-st-close]').onclick = ()=>close();
  const list = el.querySelector('.st-list'), box = el.querySelector('.st-search input'), account = state.account;
  if(!rr.data) await rrLoad(true);
  for(let n = 0; !rr.data && rr.loading && n < 50; n++) await new Promise(ok=>setTimeout(ok, 200));
  if(!el.isConnected || state.account !== account) return;
  const names = rr.data?.catalog?.suppliers;
  if(!names?.length){ list.innerHTML = `<p class="st-none">${esc(t('loadFailed'))}</p>`; return; }
  const row = (n, on)=>`<label class="st-row check-row"><span dir="auto">${esc(n)}</span><input type="checkbox" role="switch" data-stable-sup="${esc(n)}" ${on ? 'checked' : ''}></label>`;
  const paint = ()=>{
    const on = new Set(rrStableList()), want = foldText(box.value.trim());
    const all = [...new Set([...on, ...names])].filter(n=>foldText(n).includes(want)).sort((a, b)=>a.localeCompare(b));
    const group = (title, part, is)=>part.length ? `<h3>${esc(title)}</h3><div class="st-group">${part.map(n=>row(n, is)).join('')}</div>` : '';
    list.innerHTML = group(t('rrStableOnes'), all.filter(n=>on.has(n)), true) + group(t('rrStableOthers'), all.filter(n=>!on.has(n)), false) || `<p class="st-none">${esc(t('catalogNoResults'))}</p>`;
  };
  paint();
  box.oninput = paint;
  let saving = Promise.resolve();
  list.addEventListener('change', e=>{
    const sw = e.target.closest('[data-stable-sup]'); if(!sw) return;
    const name = sw.dataset.stableSup, before = [...rrStableList()], next = sw.checked ? [...before, name] : before.filter(n=>n !== name);
    // Shown at once: the row goes to its group, the rest glide.
    const spots = new Map([...list.querySelectorAll('.st-row')].map(r=>[r.querySelector('input').dataset.stableSup, r.getBoundingClientRect().top]));
    rr.data.helper = {...rr.data.helper, stableSuppliers:next};
    setTimeout(()=>{
      paint();
      if(!reducedMotion()) list.querySelectorAll('.st-row').forEach(r=>{ const was = spots.get(r.querySelector('input').dataset.stableSup), d = was - r.getBoundingClientRect().top; if(d && Math.abs(d) < 900) r.animate([{translate:`0 ${d}px`}, {translate:'0 0'}], {duration:280, easing:'cubic-bezier(.22,.9,.25,1)'}); });
      const count = document.querySelector('#stablePricesBtn small'); if(count) count.textContent = rrStableCount();
    }, 180);
    saving = saving.then(async()=>{
      const r = await api('receipts-settings', {method:'PUT', body:{stableSuppliers:rrStableList()}});
      if(state.account !== account) return;
      if(r.ok && r.data){ const now = rrStableList(); rr.data.helper = {...r.data, stableSuppliers:now}; rrKeepCopy('rr', rr.data); return; }
      const now = new Set(rrStableList()); if(before.includes(name)) now.add(name); else now.delete(name);
      rr.data.helper = {...rr.data.helper, stableSuppliers:[...now]};
      if(el.isConnected) paint();
      toast(t('saveFailed'), 'error');
    });
  });
}
const ICON_STABLE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/></svg>';
// Never replace a typed price, even when the person deliberately cleared it.
// A changed unit, currency or supplier invalidates an automatic value immediately.
function rrApplyStable(r,l){
  const before = l.cost;
  if(l.stableCost != null && l.cost === l.stableCost){
    l.cost = null; delete l.costText;
  }
  delete l.stableCost;
  if(rrStableOn(r) && !rrOffline() && !rr.copyAt && l.qty > 0 && Number.isFinite(l.qty)
    && l.item && l.unit && !l.manualCost && l.cost == null && !l.costText && l.mathText == null && !l.mathCost){
    const v = globalThis.RicottaReceipts.stablePrice(rrItem(l.item), l.unit, r.currency, rr.data?.stable?.[r.supplier]?.prices);
    if(v != null) l.cost = l.stableCost = v;
  }
  return before !== l.cost;
}
function rrRefreshStable(r){
  let changed = false;
  for(const l of r.lines) if(rrApplyStable(r,l)) changed = true;
  return changed;
}
function renderReceiptEdit(){
  const r = rrFind(rr.id); if(!r){ rr.page = 'list'; rr.id = null; rr.formId = null; return renderReceipts(); }
  const cat = rr.data.catalog;
  const opt = (v, label, on)=>`<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  const c = globalThis.RicottaReceipts.check(r, cat, rrLimits(), rr.data.last);
  const usd = r.currency === 'USD', deliveryOn = !usd && (r.deliveryOn ?? r.delivery != null);
  const typingAt = rrQaTyping();
  const lines = r.lines.map((l, i)=>{
    const item = rrItem(l.item), units = item ? globalThis.RicottaReceipts.unitOptions(item) : [];
    // A unit the item no longer has (changed in Ricotta Restaurant) is cleared, so it is picked again: put in
    // quietly, the quantity typed would count a different unit.
    if(item && l.unit && !units.some(u=>u.label === l.unit)){ l.unit = ''; rrApplyStable(r,l); rrSaveSoon(r); }
    const lineTotal = globalThis.RicottaReceipts.lineTotal(l, r.currency);
    const typingTotal = r.math && (l.mathText != null || l.cost == null);
    // The line being typed in isn't judged until its box is left (8 on the way to 800 is not "price down").
    const warn = rr.typingLine === i ? '' : c.warnings.filter(w=>w.line === i + 1).map(w=>rrWarnText(w)).join(' ');
    // Phones: one question at a time (qaBind). A line with a question about it stays open.
    const qa = rrQa() ? ` qa-box${typingAt !== i && rrQaDone(l) && !warn && !l.mathError ? ' done' : ''}${l.item ? '' : ' no-item'}` : '';
    return `<div class="rr-line${warn ? ' warn' : ''}${qa}" data-line="${i}">
      ${qa ? qaSum(rrQaSum(l, r.currency), t('rrItem') + ' ' + (i + 1)) : ''}
      <div class="rr-field rr-f-item"><label for="rrItem${i}">${esc(t('rrItem'))} ${i + 1}</label>${rrCombo('rrItem' + i, l.item, t('rrSearchItem'), `data-l-item="${i}"`)}</div>
      <div class="rr-field rr-f-unit"><label for="rrUnit${i}">${esc(t('rrUnit'))}</label><select id="rrUnit${i}" data-l-unit="${i}" data-inline ${item ? '' : 'disabled'}>${!l.unit ? `<option value="" selected hidden>${esc(t(item ? 'rrErrUnit' : 'rrBaseUnit'))}</option>` : ''}${units.map(u=>opt(u.label, rrUnitShow(u.label), u.label === l.unit)).join('')}${!item && l.unit ? opt(l.unit, rrUnitShow(l.unit), true) : ''}</select></div>
      <div class="rr-field"><label for="rrQty${i}">${esc(t('rrQty'))}</label><input id="rrQty${i}" class="rr-input rr-n" inputmode="decimal" autocomplete="off" data-l-qty="${i}" value="${esc(rrBoxText(l, 'qty'))}" placeholder="0"></div>
      <div class="rr-field"><label for="rrCost${i}">${esc(t(typingTotal ? 'rrMathLineTotal' : 'rrUnitCost'))}${usd ? ' ($)' : ''}</label>
        <div class="rr-cost-box"><input id="rrCost${i}" class="rr-input rr-n${l.stableCost != null ? ' rr-filled' : ''}" inputmode="decimal" autocomplete="off" data-l-cost="${i}" ${typingTotal ? 'data-rr-total-entry' : ''} ${l.stableCost != null && !typingTotal ? 'readonly tabindex="-1"' : ''} value="${esc(typingTotal ? l.mathText || '' : rrBoxText(l, 'cost', true))}" placeholder="0">
        ${l.stableCost != null && !typingTotal ? `<span class="rr-stable-mark" title="${esc(t('rrStableMark'))}" aria-label="${esc(t('rrStableMark'))}" role="img">${ICON_STABLE}</span>` : ''}
        ${r.math && !typingTotal && l.stableCost == null ? `<button type="button" class="rr-total-edit" data-rr-recalc="${i}" aria-label="${esc(t('rrMathLineTotal'))}" title="${esc(t('rrMathLineTotal'))}">${ICON_EDIT_ITEM}</button>` : ''}</div></div>
      <div class="rr-field rr-total"><span>${esc(t('rrTotal'))}</span><b>${lineTotal ? esc(rrMoney(lineTotal, r.currency)) : ''}</b></div>
      <button type="button" class="rr-del" data-l-del="${i}" tabindex="-1" aria-label="${esc(t('rrRemoveItem')(i + 1))}">${ICON_DELETE}</button>
      ${l.mathError ? `<p class="rr-line-warn rr-math-error" role="alert">${esc(t(l.mathError))}</p>` : ''}
      ${warn ? `<p class="rr-line-warn">${esc(warn)}</p>` : ''}</div>`;
  }).join('');
  const P = {
    supplier:`<div class="rr-field"><label for="rrSupplier">${esc(t('rrSupplier'))}</label>${rrCombo('rrSupplier', r.supplier, t('rrSearchSupplier'))}</div>`,
    zone:`<div class="rr-field"><label for="rrZone">${esc(t('rrZone'))}</label><select id="rrZone">${cat.zones.includes(r.zone) ? '' : `<option value="" selected hidden>${esc(t('rrErrZone'))}</option>`}${cat.zones.map(z=>opt(z, z, z === r.zone)).join('')}</select></div>`,
    invoice:`<div class="rr-field"><label for="rrInvoice">${esc(t('rrInvoice'))}</label><input id="rrInvoice" class="rr-input rr-n" inputmode="numeric" autocomplete="off" maxlength="30" value="${esc(r.invoice || '')}" placeholder="${esc(t('rrInvoiceHint'))}"></div>`,
    currency:`<div class="rr-field"><span class="rr-label">${esc(t('rrCurrency'))}</span><div class="rr-cur" role="group" aria-label="${esc(t('rrCurrency'))}">
            <button type="button" class="rr-choice" aria-pressed="${!usd}" data-cur="IQD">IQD</button><button type="button" class="rr-choice" aria-pressed="${usd}" data-cur="USD">USD $</button></div></div>`,
    delivery:`<div class="rr-field"><span class="rr-label">${esc(t('rrDelivery'))}</span><div class="rr-cur rr-switch" role="group" aria-label="${esc(t('rrDelivery'))}">
            <button type="button" class="rr-choice" data-delivery="off" aria-pressed="${!deliveryOn}" ${usd ? 'disabled' : ''}>${esc(t('rrSwitchOff'))}</button>
            <button type="button" class="rr-choice" data-delivery="on" aria-pressed="${deliveryOn}" ${usd ? 'disabled' : ''}>${esc(t('rrSwitchOn'))}</button></div></div>`,
    math:`<div class="rr-field"><span class="rr-label">${esc(t('rrMath'))}</span><div class="rr-cur rr-switch" role="group" aria-label="${esc(t('rrMath'))}">
            <button type="button" class="rr-choice" data-rr-math="off" aria-pressed="${!r.math}">${esc(t('rrSwitchOff'))}</button>
            <button type="button" class="rr-choice" data-rr-math="on" aria-pressed="${!!r.math}">${esc(t('rrSwitchOn'))}</button></div></div>`,
    money:usd ? `<div class="rr-field"><label for="rrRate">${esc(t('rrRate'))}</label><input id="rrRate" class="rr-input rr-n" inputmode="decimal" autocomplete="off" value="${esc(rrBoxText(r, 'rate'))}" placeholder="${esc(typeof fxData !== 'undefined' && fxData?.perDollar ? String(Math.round(fxData.perDollar * 1000) / 1000) : '1500')}">${typeof fxData !== 'undefined' && fxData?.perDollar ? `<small class="field-hint">${esc(t('fxUseRate')('$1 = ' + fxNum(fxData.perDollar)))}</small>` : ''}</div>`
      : deliveryOn ? `<div class="rr-field"><label for="rrDelivery">${esc(t('rrDeliveryAmount'))}</label><input id="rrDelivery" class="rr-input rr-n" inputmode="numeric" autocomplete="off" value="${esc(rrBoxText(r, 'delivery', true))}" placeholder="${esc(t('rrNoDelivery'))}"></div>` : '',
    lines:`${r.math ? `<div class="rr-math-on">${rrMathTag(r)}<p class="rr-math-hint">${esc(t('rrMathHint'))}</p></div>` : ''}
      <div class="rr-lines-head" aria-hidden="true"><span>${esc(t('rrItem'))}</span><span>${esc(t('rrUnit'))}</span><span>${esc(t('rrQty'))}</span><span>${esc(t('rrUnitCost'))}${usd ? ' ($)' : ''}</span><span>${esc(t('rrTotal'))}</span><span></span></div>
      <div class="rr-lines">${lines}</div>
      <button type="button" class="rr-add" id="rrAdd">${ICON_PLUS}<span>${esc(t('rrAddItem'))}</span></button>`,
    // The Total opens the Check window (Rozh, 2026-12-16): no separate Check button.
    total:`<button type="button" class="rr-sum-total" id="rrCheck" title="${esc(t('rrCkTitle'))}" ${r.lines.some(l=>l.item) ? '' : 'disabled'}><span>${esc(t('rrTotal'))}:</span> <b>${esc(rrMoney(c.total, r.currency))}</b><small>${esc(usd ? (c.iqd ? '= IQD ' + rrNum(c.iqd) : '') : (c.delivery ? t('rrPlusDelivery')(rrNum(c.items), rrNum(c.delivery)) : ''))}</small><i class="rr-sum-go" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></i></button>`,
    // Send, with Check, Keep as draft and Discard under its arrow (Rozh, 2026-12-22).
    send:splitBtnHtml({id:'rrSendSplit', mainId:'rrSend', label:t('rrSend'), icon:ICON_CHECK}),
    c
  };
  // Phones: one question per screen (Rozh's pick, version 1).
  if(rrStepsOn()) return rrStepsPage(r, P);
  // Computers: the questions in a short column on the left, the items as a table beside them, and the total
  // and Send right under the items (Rozh, 2026-12-17).
  return `<div class="rr-page rr-edit rr-form2">${rrBackBar(r.supplier || t('rrFormNew'), rrFormSeg())}${rrRicoBar(rr.data.helper, rr.copyAt)}
    <div class="rr-form-grid">
      <div class="rr-col-q">
        <section class="rr-card"><h2 class="rr-card-title"><span>${esc(t('rrDetails'))}</span></h2>
          <div class="rr-grid">${P.supplier}${P.invoice}${P.zone}
            <div class="rr-options">${P.currency}${P.delivery}${P.math}${rrStableField(r)}${P.money}</div>
          </div></section>
        ${rrPaperCard(r)}
      </div>
      <div class="rr-col-r">
      <section class="rr-card rr-col-items"><h2 class="rr-card-title"><span>${esc(t('rrItems'))}</span><span class="rr-count">${esc(t('rrItemCount')(r.lines.filter(l=>l.item).length))}</span></h2>
        ${P.lines}
        <p class="rr-keys">${esc(t('rrKeysHint')(RR_MOD))}</p></section>
    <div class="rr-sum">
      ${P.total}
      <div class="rr-sum-acts">${P.send}</div>
    </div></div>
    </div>
  </div>`;
}
/* "Item 3 · Lettuce: ..."": a question names the item it is about. */
function rrWarnLine(w, r){
  const l = r && r.lines && w.line ? r.lines[w.line - 1] : null, name = l && l.item ? String(l.item).split(' - ')[0].trim() : '';
  return (w.line ? t('rrLineN')(w.line) + (name ? ' · ' + name : '') + ': ' : '') + rrWarnText(w);
}
function rrSummary(r, ws){
  const tt = globalThis.RicottaReceipts.totals(r);
  return `<div class="cf-sum"><div class="cf-route"><b dir="auto">${esc(r.supplier || '')}</b></div>
    <div class="cf-meta">${esc([r.invoice ? '#' + r.invoice : '', t('rrItemCount')(r.lines.filter(l=>l.item).length), r.zone, rrMoney(tt.total, r.currency)].filter(Boolean).join(' · '))}</div></div>
    ${ws.length ? `<ul class="cf-list">${ws.map(w=>`<li dir="auto">${esc(w)}</li>`).join('')}</ul>` : ''}`;
}
function rrWarnText(w){
  if(w.code === 'pressed') return t('rrWarnPressed');
  if(w.code === 'priceJump') return t('rrWarnPrice')(w.pct, rrNum(w.before));
  if(w.code === 'duplicate') return t('rrWarnDuplicate')(w.first);
  if(w.code === 'tinyUnit') return t('rrWarnTinyUnit');
  if(w.code === 'qtyHigh') return t('rrWarnQtyHigh')(rrNum(w.times, 1), '\u2066' + rrNum(w.usual, 3) + ' ' + w.unit + '\u2069');
  if(w.code === 'qtyLow') return t('rrWarnQtyLow')('\u2066' + rrNum(w.usual, 3) + ' ' + w.unit + '\u2069');
  if(w.code === 'rateOdd') return t('rrWarnRate')(w.min, w.max);
  if(w.code === 'bigTotal') return t('rrWarnBig')(rrNum(w.iqd));
  if(w.code === 'unitNameOdd') return t('rrWarnUnitName')(w.unit, rrNum(w.factor), w.base);
  if(w.code === 'gramPrice') return t('rrWarnGramPrice')(rrMoney(w.cost, w.currency), w.unit);
  if(w.code === 'unitPriceOdd') return t('rrWarnUnitPrice')(rrNum(w.times, 1), w.more, w.base);
  return '';
}
const RR_ERR_KEYS = {qtyTooBig:'rrErrQtyBig', supplier:'rrErrSupplier', supplierUnknown:'rrErrSupplier', invoice:'rrErrInvoice', zone:'rrErrZone', currency:'rrErrRate', rate:'rrErrRate', deliveryUsd:'rrErrDelivery', delivery:'rrErrDelivery', noLines:'rrErrNoLines', tooManyLines:'rrErrNoLines', itemUnknown:'rrErrItem', unitUnknown:'rrErrUnit', qty:'rrErrQty', cost:'rrErrCost'};
function rrErrText(e, lines){
  const s = t(RR_ERR_KEYS[e.code] || 'rrErrItem');
  const name = e.line && lines?.[e.line - 1]?.item;
  return e.line ? t('rrLineN')(e.line) + (name ? ' · ' + name : '') + ': ' + s : s;
}
/* "Fix these first" shows on the form too: every box it names is outlined in red, and the first one is
   opened for typing, so nobody has to hunt for it. The red goes as soon as the box is typed in. */
const RR_ERR_BOX = {supplier:'rrSupplier', supplierUnknown:'rrSupplier', invoice:'rrInvoice', zone:'rrZone', currency:'rrRate', rate:'rrRate', deliveryUsd:'rrDelivery', delivery:'rrDelivery',
  noLines:'rrItem0', itemUnknown:'rrItem', unitUnknown:'rrUnit', qty:'rrQty', qtyTooBig:'rrQty', cost:'rrCost',
  from:'tfFrom', fromUnknown:'tfFrom', to:'tfTo', toUnknown:'tfTo', sameZone:'tfTo', unitUnclear:'tfUnit', notEnough:'tfQty'};
function rrMarkErrors(errors, tfForm = false){
  const boxes = errors.map(e=>{
    let id = RR_ERR_BOX[e.code];
    if(!id) return null;
    if(tfForm) id = id.replace(/^rr(Item|Unit|Qty)$/, 'tf$1').replace('rrItem0', 'tfItem0');
    return document.getElementById(/^(rr|tf)(Item|Unit|Qty|Cost)$/.test(id) ? id + ((e.line || 1) - 1) : id);
  }).filter(Boolean).map(b=>b.tagName === 'SELECT' ? (b.parentElement.querySelector('.sel-btn') || b) : b);
  boxes.forEach(b=>{ b.classList.add('bad'); b.addEventListener('input', ()=>b.classList.remove('bad'), {once:true}); b.addEventListener('change', ()=>b.classList.remove('bad'), {once:true}); if(b.classList.contains('sel-btn')) b.addEventListener('click', ()=>b.classList.remove('bad'), {once:true}); });
  const first = boxes[0];
  if(first){ first.scrollIntoView({block:'center', behavior:reducedMotion() ? 'auto' : 'smooth'}); first.focus({preventScroll:true}); }
}
/* A number typed with Arabic or Kurdish digits, or a comma, still reads right. */
function rrParse(v, decimals){
  const s = String(v).replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6f0).replace(/[,\s]/g, '').replace('٫', '.');
  if(s === '') return null;
  if(!(decimals ? /^\d+(\.\d{1,3})?$/ : /^\d+$/).test(s)) return NaN;
  return Number(s);
}
const rrIsEmpty = r=> !r.paper && !r.supplier && !r.invoice && r.delivery == null && r.rate == null && !r.lines.some(l=>l.item || l.qty || l.cost);
function rrSaveSoon(r){
  r.dirty = true; r.edits = (r.edits || 0) + 1; rrKeep();
  clearTimeout(rr.saveTimer);
  rr.saveTimer = setTimeout(()=>rrSaveDraft(r), 600);
}
function rrSaveDraft(r){
  clearTimeout(rr.saveTimer);
  const gen = rr.gen;
  return rrOneAtATime(r.id, async()=>{
    if(gen !== rr.gen || rrFind(r.id) !== r || r.status !== 'draft') return false;
    // Typing that goes on while this save is on its way keeps the draft unsaved on this device.
    const edits = r.edits || 0;
    const body = {supplier:r.supplier || null, invoice:r.invoice || null, zone:r.zone, currency:r.currency, rate:Number.isFinite(r.rate) ? r.rate : null,
      delivery:Number.isFinite(r.delivery) ? r.delivery : null, lines:r.lines.filter(l=>l.item).map(l=>({item:l.item, unit:l.unit, qty:Number.isFinite(l.qty) ? l.qty : null, cost:Number.isFinite(l.cost) ? l.cost : null, stableCost:l.stableCost ?? undefined, at:l.at})), ...(r.source === 'phone' ? {phone:true} : {})};
    const res = await api('receipts/' + r.id, {method:'PUT', body, quiet:true});
    if(gen !== rr.gen || res.stale) return false;
    if(res.ok && res.data?.id){
      const photoChanged=rrSyncPaper(r,res.data);
      r.version = Math.max(r.version||0,res.data.version);
      if((r.edits || 0) === edits) r.dirty = false;
      rrKeep();
      if(photoChanged && rr.id===r.id) rrPaperRepaint();
    }
    rr.netDown = res.status === 0;
    return res.ok;
  });
}
function attachReceiptEdit(){
  const r = rrFind(rr.id); if(!r) return;
  rrPaperBind(r);
  const cat = rr.data.catalog;
  const repaint = ()=>{ const top = scrollBox().scrollTop; render(); scrollBox().scrollTop = top; };
  const changed = (redraw = false)=>{ rrSaveSoon(r); if(redraw) repaint(); else rrPaintTotals(r); };
  const go = id=>{ const el = document.getElementById(id); if(!el) return; el.closest('.qa-box.done')?.classList.add('open'); el.focus({preventScroll:true}); if(!el.matches('[role=combobox]')) el.select?.(); rrReveal(el); };
  const enter = (el, fn)=>{ if(el) el.addEventListener('keydown', e=>{ if(e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.isComposing){ e.preventDefault(); fn(); } }); };
  const firstItem = ()=>{ const i = r.lines.findIndex(l=>!l.item); return 'rrItem' + (i < 0 ? 0 : i); };
  const moneyBox = ()=> r.currency === 'USD' ? 'rrRate' : document.getElementById('rrDelivery') ? 'rrDelivery' : firstItem();
  // Supplier: pick, then the invoice number.
  const supBox = document.getElementById('rrSupplier');
  if(supBox) rrComboBind(supBox, cat.suppliers, (v, again)=>{
    if(!again && v !== r.supplier){ r.supplier = v; delete r.stableOn; rrRefreshStable(r); changed(true); }
    go('rrInvoice');
  });
  const zone = document.getElementById('rrZone'); if(zone) zone.onchange = ()=>{ r.zone = zone.value; changed(); };
  const inv = document.getElementById('rrInvoice');
  if(inv) inv.oninput = ()=>{ const v = String(inv.value).replace(/[٠-٩]/g, d=>d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d=>d.charCodeAt(0) - 0x6f0).replace(/\D/g, ''); if(v !== inv.value) inv.value = v; r.invoice = v; changed(); };
  enter(inv, ()=>go(moneyBox()));
  const toggleStable = ()=>{
    const on = rrStableOn(r);
    document.querySelectorAll('[data-stable]').forEach(b=>b.setAttribute('aria-pressed',String(on === (b.dataset.stable === 'on'))));
    if(on && r.supplier && !rr.data?.stable?.[r.supplier]) rrFetchStable(r);
    if(rrRefreshStable(r)){ changed(true); return; }
    rrKeep();
  };
  document.querySelectorAll('[data-stable]').forEach(b=>b.onclick=()=>{
    if(b.getAttribute('aria-pressed') === 'true') return;
    const mode = b.dataset.stable;
    r.stableOn = mode === 'on';
    toggleStable();
    const active = document.querySelector(`[data-stable="${mode}"]`);
    if(!reducedMotion()) active?.animate([{scale:'.96 1'},{scale:'1.035 .985',offset:.45},{scale:'1'}],{duration:240,easing:'ease-out'});
  });
  const switchDeliveryOff = async ()=>{
    if(r.delivery && !await showConfirm(esc(t('rrDeliveryRemove')), {okLabel:t('rrDiscard'), okClass:'btn-primary'})) return false;
    r.delivery = null; delete r.deliveryText; r.deliveryOn = false;
    return true;
  };
  document.querySelectorAll('[data-delivery]').forEach(b=>b.onclick = async ()=>{
    const on = b.dataset.delivery === 'on';
    if(r.currency === 'USD' || on === (r.deliveryOn ?? r.delivery != null)) return;
    if(!on && !await switchDeliveryOff()) return;
    r.deliveryOn = on;
    changed(true);
    if(on) go('rrDelivery'); else document.querySelector('[data-delivery="off"]')?.focus({preventScroll:true});
  });
  document.querySelectorAll('[data-rr-math]').forEach(b=>b.onclick = ()=>{
    const on = b.dataset.rrMath === 'on';
    if(on === !!r.math) return;
    if(!on && r.lines.some(l=>l.mathText?.trim())){ toast(t('rrMathPending'), 'warn'); return; }
    r.math = on;
    rrKeep(); repaint();
    document.querySelector(`[data-rr-math="${on ? 'on' : 'off'}"]`)?.focus({preventScroll:true});
  });
  document.querySelectorAll('[data-cur]').forEach(b=>b.onclick = async ()=>{
    if(r.currency === b.dataset.cur) return;
    if(r.lines.some(l=>l.mathText?.trim())){ toast(t('rrMathPending'), 'warn'); return; }
    if(b.dataset.cur === 'USD' && !await switchDeliveryOff()) return;
    r.currency = b.dataset.cur; rrRefreshStable(r);
    for(const l of r.lines) if(l.mathCost){ l.cost = null; delete l.costText; rrMathReset(l); r.math = true; }
    if(r.currency !== 'USD'){ r.rate = null; delete r.rateText; }
    changed(true);
  });
  const num = (id, key, dec)=>{ const el = document.getElementById(id); if(!el) return; el.oninput = ()=>{ r[key] = rrOnlyNum(el, dec, true); rrKeepTyped(r, key, el); el.classList.toggle('bad', Number.isNaN(r[key])); changed(); }; el.addEventListener('blur', ()=>rrTidyTyped(r, key, el)); enter(el, ()=>go(firstItem())); };
  num('rrRate', 'rate', true); num('rrDelivery', 'delivery', false);
  const names = cat.items.map(i=>i.name);
  document.querySelectorAll('[data-l-item]').forEach(inp=>{
    const i = +inp.dataset.lItem;
    rrComboBind(inp, names, (v, again)=>{
      const l = r.lines[i]; if(!l) return;   // the line went away while the list was open
      if(!again && v !== l.item){
        if(l.mathCost){ l.cost = null; delete l.costText; rrMathReset(l); }
        l.item = v;
        // The unit bought last time, else the biggest one whose name agrees with its size (never a
        // "gram" that counts 1000 grams); a click changes it.
        const lastLabels = Object.keys(rr.data.last || {}).filter(k=>k.startsWith(v + '|') && k.endsWith('|' + r.currency)).map(k=>k.slice(v.length + 1, k.lastIndexOf('|')));
        l.unit = rrItem(v) ? globalThis.RicottaReceipts.defaultUnit(rrItem(v), lastLabels) : '';
        rrApplyStable(r,l); changed(true);
      }
      go('rrQty' + i);
    });
  });
  document.querySelectorAll('[data-l-unit]').forEach(s=>s.onchange = ()=>{ const i = +s.dataset.lUnit; if(!r.lines[i]) return; const l = r.lines[i]; if(l.mathCost && l.unit !== s.value){ l.cost = null; delete l.costText; rrMathReset(l); } l.unit = s.value; rrApplyStable(r,l); changed(true); go('rrQty' + i); });
  // Typing an amount or a price: that line's question waits; leaving the box shows it at once (or clears it).
  const judgeOnLeave = (el, i)=>{
    el.addEventListener('focus', ()=>{ rr.typingLine = i; });
    // A box taken off the page by a redraw also fires blur: only a box still there and no longer focused
    // has really been left (otherwise the form redrew itself over and over and clicks were lost).
    // Left by pressing a button (Add item, Send, another line): the warning shows only once the press
    // is over, so the button doesn't move away under the finger and the tap is never lost.
    el.addEventListener('blur', ()=>rrAfterPress(()=>{
      if(!el.isConnected || document.activeElement === el || rr.typingLine !== i) return;
      rr.typingLine = null;
      // A supplier or item search owns its uncommitted text and highlighted
      // option. Rebuilding it here would discard the next keystroke or pick.
      if(document.activeElement?.matches('.rr-edit [role="combobox"]')) return;
      if(state.view === 'receipts' && rr.page === 'edit' && rrFind(rr.id) === r) rrRepaintKeepFocus();
    }));
  };
  document.querySelectorAll('[data-l-qty]').forEach(el=>{
    const i = +el.dataset.lQty;
    judgeOnLeave(el, i);
    el.oninput = ()=>{ if(!r.lines[i] || rrFind(rr.id) !== r) return; const v = rrOnlyNum(el, true), l = r.lines[i];
      const recalc = l.mathCost && v !== l.qty;
      if(recalc){ l.mathText = l.mathCost.text; delete l.mathCost; delete l.costText; l.cost = null; }
      l.qty = v;
      const filled = rrApplyStable(r,l);
      if(filled && !r.math){
        const box = document.getElementById('rrCost'+i);
        if(box){
          box.value = rrBoxText(l,'cost',true);
          box.classList.toggle('rr-filled',l.stableCost != null);
          rrStableMarkSync(box, l);
          if(l.stableCost != null && !reducedMotion()) box.animate([{backgroundColor:'color-mix(in srgb,var(--accent) 18%,transparent)'},{}],{duration:340,easing:'ease-out'});
        }
      }
      rrKeepTyped(r.lines[i], 'qty', el); el.classList.toggle('bad', Number.isNaN(v)); changed();
      if(recalc){ r.math = true; rrRepaintKeepFocus(); } else if(filled && r.math) rrRepaintKeepFocus(); else autoLine(el);
    };
    el.addEventListener('blur', ()=>rrTidyTyped(r.lines[i], 'qty', el));
    // A locked stable price is skipped: Enter goes on to the next item.
    enter(el, ()=>r.lines[i]?.stableCost != null ? nextLine(i) : go('rrCost' + i));
    // Tab opens the line's unit menu, as on Transfers; Enter still goes on to the unit cost.
    el.addEventListener('keydown', e=>rrUnitMenuKey(e, document.getElementById('rrUnit' + i)));
  });
  // Enter in the unit cost opens the next item (a new one after the last), already on its search box.
  const addLine = ()=>{ r.lines.push({item:'', unit:'', qty:null, cost:null}); repaint(); go('rrItem' + (r.lines.length - 1)); };
  const nextLine = i=>{ if(i < r.lines.length - 1) go('rrItem' + (i + 1)); else addLine(); };
  // Item, Qty and price all filled on the last line: the next empty line appears by itself, and the box
  // being typed in keeps its place.
  const autoLine = el=>{
    const last = r.lines[r.lines.length - 1];
    if(!(last && last.item && last.qty > 0 && last.cost > 0)) return;
    const id = el.id, at = el.selectionStart;
    r.lines.push({item:'', unit:'', qty:null, cost:null}); repaint();
    const again = document.getElementById(id); if(again){ again.focus({preventScroll:true}); try{ again.setSelectionRange(at, at); }catch(_){} }
  };
  document.querySelectorAll('[data-l-cost]').forEach(el=>{
    const i = +el.dataset.lCost;
    const totalEntry = el.hasAttribute('data-rr-total-entry');
    judgeOnLeave(el, i);
    el.addEventListener('click', ()=>{ if(el.readOnly) toast(t('rrStableLocked')); });
    el.oninput = ()=>{
      const l = r.lines[i];
      if(!l || el.readOnly || rrFind(rr.id) !== r) return;
      delete l.stableCost; l.manualCost = true; el.classList.remove('rr-filled'); rrStableMarkSync(el, l);
      rrMathReset(l);
      if(totalEntry){ numType(el, {dec:true}); l.mathText = el.value; l.cost = null; delete l.costText; }
      else { l.cost = rrOnlyNum(el, true, true); rrKeepTyped(l, 'cost', el); }
      el.classList.toggle('bad', Number.isNaN(l.cost));
      changed();
      if(!totalEntry) autoLine(el);
    };
    if(!totalEntry) el.addEventListener('blur', ()=>rrTidyTyped(r.lines[i], 'cost', el));
    enter(el, ()=>{
      if(totalEntry){
        const l = r.lines[i], result = rrCostFromTotal(el.value, l.qty, r.currency);
        if(result.error){
          l.mathError = result.error;
          repaint(); go('rrCost' + i);
          return;
        }
        l.mathCost = {text:el.value};
        l.cost = result.cost;
        delete l.costText; delete l.mathText; delete l.mathError;
        changed(true);
      } else if(!el.readOnly) rrSaveSoon(r);
      nextLine(i);
    });
  });
  document.querySelectorAll('[data-rr-recalc]').forEach(b=>b.onclick = ()=>{
    const i = +b.dataset.rrRecalc, l = r.lines[i];
    if(!l) return;
    l.mathText = '';
    repaint(); go('rrCost' + i);
  });
  document.querySelectorAll('[data-l-del]').forEach(b=>b.onclick = ()=>{ r.lines.splice(+b.dataset.lDel, 1); if(!r.lines.length) r.lines.push({item:'', unit:'', qty:null, cost:null}); changed(true); });
  const on = (id, fn)=>{ const el = document.getElementById(id); if(el) el.onclick = fn; };
  on('rrAdd', addLine);
  const discard = async ()=>{
    if(!rrIsEmpty(r) && !await showConfirm(esc(t('rrDiscardAsk')), {okLabel:t('rrDiscard'), anchor:document.querySelector('#rrSendSplit .sb-more')})) return;
    clearTimeout(rr.saveTimer);
    const row = instantRemove(()=>rr.data?.receipts, r.id);
    // After a save that is still on its way, so that save never brings it back.
    instantly('receipts', {change:()=>{ row.out(); rrKeep(); }, back:()=>{ row.back(); rrKeep(); }, draw:()=>{ if(state.view === 'receipts' && rr.page !== 'edit') render(); },
      send:()=>rrOneAtATime(r.id, async()=>r.version ? api('receipts/' + r.id, {method:'DELETE'}) : {ok:true})});
    rrToList();
  };
  on('rrSend', async()=>{ const back = splitMorph(document.getElementById('rrSend'), t('sbSending')); try{ await rrSend(r); } finally { back(); } });
  // Back to the list: what was typed is kept as a draft (a form nobody typed in is dropped).
  const leave = seg=>{
    if(!rrIsEmpty(r)){ clearTimeout(rr.saveTimer); r.dirty = true; rrKeep(); rrSaveDraft(r); }
    rrToList(seg || (rrIsEmpty(r) ? null : 'needs'));
  };
  on('rrBack', ()=>leave());
  // The computer form's switch: the receipt is kept and that part of the list opens.
  document.querySelectorAll('[data-rr-goseg]').forEach(b=>b.onclick = ()=>leave(b.dataset.rrGoseg));
  if(rrQa()) qaBind(document.querySelector('.rr-edit'), box=>box.classList.contains('rr-qa-details') ? rrQaDetailsDone(r, rr.data.catalog) : (()=>{ const l = r.lines[+box.dataset.line]; return !!l && rrQaDone(l) && !l.mathError && !box.classList.contains('warn'); })(),
    box=>box.classList.contains('rr-qa-details') ? rrQaDetailsSum(r) : rrQaSum(r.lines[+box.dataset.line] || {}, r.currency));
  document.getElementById('rrCheck')?.addEventListener('click', ()=>rrCheckOpen(r));
  // Keep as draft: this one stays in Drafts (on the server, or on this device with no connection) and the form is free.
  const keepDraft = ()=>{ r.dirty = true; rrKeep(); rrSaveDraft(r); toast(t('rrDraftKept')); rr.lastZone = r.zone; rrToList('needs'); };
  attachSplitBtn('rrSendSplit', ()=>[
    {label:t('sbCheck'), icon:ICON_SHEET, hidden:!r.lines.some(l=>l.item), run:()=>rrCheckOpen(r)},
    {label:t('rrKeepDraft'), icon:ICON_NOTE, off:rrIsEmpty(r), run:keepDraft},
    {label:t('rrDiscard'), icon:ICON_DELETE, danger:true, run:discard},
  ]);
  if(document.querySelector('.rr-steps')) attachReceiptSteps();
  // Cmd/Ctrl + Enter sends from anywhere on the page.
  document.onkeydown = e=>{
    if(state.view !== 'receipts' || rr.page !== 'edit'){ document.onkeydown = null; return; }
    if(e.key === 'Enter' && (e.metaKey || e.ctrlKey)){ e.preventDefault(); document.activeElement?.blur?.(); rrSend(r); return; }
    rrLineKeys(e, {add:()=>addLine(), dup:i=>{ const l = r.lines[i]; if(!l) return; r.lines.splice(i + 1, 0, {item:l.item, unit:l.unit, qty:null, cost:l.mathCost || l.stableCost != null ? null : l.cost}); changed(true); go('rrQty' + (i + 1)); }});
  };
  // A new receipt starts on the supplier box (on a computer; a phone waits for a tap).
  if(rr.fresh){
    rr.fresh = false;
    const opener = document.activeElement;
    if(!r.supplier && supBox && !matchMedia('(pointer: coarse)').matches) requestAnimationFrame(()=>{
      if(state.view === 'receipts' && rrFind(rr.id) === r && document.activeElement === opener) go('rrSupplier');
    });
  }
}
/* Only the totals change while typing a number: the boxes keep their focus and the keyboard stays up. */
function rrPaintTotals(r){
  const c = globalThis.RicottaReceipts.totals(r);
  r.lines.forEach((l, i)=>{ const b = document.querySelector(`[data-line="${i}"] .rr-total b`); if(b){ const v = globalThis.RicottaReceipts.lineTotal(l, r.currency); b.textContent = v ? rrMoney(v, r.currency) : ''; } });
  const sum = document.querySelector('.rr-sum-total b'); if(sum) sum.textContent = rrMoney(c.total, r.currency);
  const ck = document.getElementById('rrCheck'); if(ck) ck.disabled = !r.lines.some(l=>l.item);
  rrStepsPaintNext(r);
  const small = document.querySelector('.rr-sum-total small'); if(small) small.textContent = r.currency === 'USD' ? (c.iqd ? '= IQD ' + rrNum(c.iqd) : '') : (c.delivery ? t('rrPlusDelivery')(rrNum(c.items), rrNum(c.delivery)) : '');
}
/* One Send at a time, from the first press: a second press (or Cmd+Enter held down) while the first one
   is still asking used to start a second send and show "Save failed" after the first went through. */
async function rrSend(r, keepForm = false){
  if(rr.sending || rr.asking) return false;
  rr.asking = true;
  const gen = rr.gen;
  try{ return await rrSendNow(r, keepForm, gen); } finally { if(gen === rr.gen) rr.asking = false; }
}
async function rrSendNow(r, keepForm, gen){
  if(r.lines.some(l=>l.mathText?.trim())){ toast(t('rrMathPending'), 'warn'); return false; }
  const before = r.lines.length;
  r.lines = r.lines.filter(l=>l.item || l.qty || l.cost);
  // Empty rows taken out: the screen is redrawn now, so each row on it is the line it edits and line numbers match.
  if(r.lines.length !== before && r.lines.length) render();
  const c = globalThis.RicottaReceipts.check(r, rr.data.catalog, rrLimits(), rr.data.last);
  if(c.errors.length){
    if(!r.lines.length) r.lines.push({item:'', unit:'', qty:null, cost:null});
    // Sent from the list (Waiting to send): it opens on the form, so the boxes marked are its own.
    if(rr.id !== r.id || rr.page !== 'edit') rrOpen(r.id); else render();
    await showAlert(`<ul class="rr-errs">${c.errors.slice(0, 8).map(e=>`<li dir="auto">${esc(rrErrText(e, r.lines))}</li>`).join('')}</ul>`, {title:t('rrFixFirst')});
    if(gen === rr.gen){
      // One question per screen: the screen that asks the first thing to fix opens, then it is marked.
      if(document.querySelector('.rr-steps')){
        const id = RR_ERR_BOX[c.errors[0]?.code] || '';
        const at = RS_STEP_OF[id] ?? RS_STEP_OF[id.replace(/\d+$/, '')];
        if(at != null && at !== rrStepNow(r)) rrStepGo(at);
      }
      rrMarkErrors(c.errors);
    }
    return false;
  }
  // Every warning is read and confirmed before Rico gets the receipt.
  if(c.warnings.length && !await showConfirm(rrSummary(r, c.warnings.map(w=>rrWarnLine(w, r))), {title:t('rrCheckThese'), okLabel:t('rrSendAnyway'), okClass:'btn-primary', enter:true, wide:true})) return;
  if(gen !== rr.gen) return false;
  if(c.warnings.some(w=>w.code === 'bigTotal') && !await showConfirm(esc(t('rrBigAgain')(rrNum(c.iqd))), {title:t('rrSureTitle'), okLabel:t('rrSend'), okClass:'btn-primary'})) return;
  if(gen !== rr.gen) return false;
  // No connection: kept here, waiting to send; the form is free for the next one.
  const parkIt = ()=>{ r.pendingSend = true; r.dirty = true; rrKeep(); toast(t('rrSavedOffline'), 'warn'); rr.lastZone = r.zone; if(!keepForm) rrToList('needs'); else render(); };
  if(rrOffline()) return parkIt();
  rr.sending = true;
  try{
    if(!await rrSaveDraft(r)){ if(gen !== rr.gen) return false; if(rr.netDown) return parkIt(); toast(t('saveFailed'), 'error'); return; }
    const res = await rrPost(r, c.warnings.map(w=>w.code));
    if(!res) return;
    if(!res.ok){
      if(res.data?.error === 'price_changed') rrLoad(true);
      const msg = res.data?.error === 'invoice_already_sent' ? t('rrErrAlreadySent') : res.data?.errors ? res.data.errors.map(e=>rrErrText(e, r.lines)).join(' · ') : t('saveFailed');
      toast(msg, 'error'); return;
    }
    Object.assign(r, res.data); delete r.pendingSend; delete r.dirty; rrKeep();
    // Sent at once, with Undo while Rico has not started on it (Rozh, 2026-12-16).
    toast(t('rrSent'), 'ok', {undo:()=>rrUndoSend(r), ms:8000}); rr.lastZone = r.zone;
    if(keepForm) render(); else rrToList('way');
    return true;
  } finally { if(gen === rr.gen) rr.sending = false; }
}

/* Undo just after Receive: the receipt is cancelled before Rico starts on it, and the same receipt opens
   again as a draft to change. If Rico has already started, it says so and nothing changes. */
async function rrUndoSend(r){
  const res = await api(`receipts/${r.id}/cancel`, {method:'POST', body:{}});
  if(!res.ok){ toast(res.data?.error === 'too_late' ? t('rrTooLate') : t('saveFailed'), 'error'); rrLoad(true); return; }
  Object.assign(r, res.data);
  if(state.view !== 'receipts') goView('receipts');
  rrNewDraft(r, false);
  const d = rrFind(rr.id);
  if(d){ d.invoice = r.invoice || ''; d.math = r.math; }
  rr.stepFor = null;
  render(); scrollBox().scrollTo({top:0});
  toast(t('rrUndoneSend'));
}
/* Sends to Rico. The server may ask about more than the app knows (Rico already pressed Save for this
   receipt or one with the same invoice): that is shown and confirmed before it goes. */
async function rrPost(r, codes, retryVersion){
  const gen = rr.gen, intent = retryVersion === undefined ? {} : {retry:true, version:retryVersion};
  codes = [...new Set(codes)];
  let res = await api(`receipts/${r.id}/send`, {method:'POST', body:{...intent, confirm:codes}});
  if(gen !== rr.gen || res.stale) return null;
  if(!res.ok && res.data?.error === 'needs_confirmation'){
    const more = (res.data.warnings || []).filter(w=>!codes.includes(w.code));
    if(!more.length) return res;
    if(!await showConfirm(rrSummary(r, more.map(w=>rrWarnLine(w, r))), {title:t('rrSureTitle'), okLabel:t('rrSendAnyway'), okClass:'btn-danger', wide:true})) return null;
    if(gen !== rr.gen) return null;
    res = await api(`receipts/${r.id}/send`, {method:'POST', body:{...intent, confirm:[...codes, ...more.map(w=>w.code)]}});
  }
  return gen === rr.gen && !res.stale ? res : null;
}

/* ---------- A sent receipt ---------- */
function renderReceiptView(){
  const r = rrFind(rr.id); if(!r){ rr.page = 'list'; rr.id = null; return renderReceipts(); }
  const photos = rrReceiptPhotos(r);
  const head = r.status === 'saved'
    ? `<div class="rr-done"><span class="rr-done-tag">${ICON_CHECK}${esc(t('rrStatus_saved'))}</span><b>${esc(r.finance?.tab ? t('rrInInvoices')(r.finance.tab) : t('rrStatus_saved'))}</b><small>${esc(t('rrFindIt')(r.invoice, rrWhen(r.savedAt)))}</small></div>`
    : `<div class="rr-state ${rrIsPractice(r) ? 'practice' : r.status}">${rrRico()}<div><b>${esc(rrIsPractice(r) ? t('rrPracticeRun') : t('rrStatus_' + r.status))}</b><small>${esc(r.status === 'problem' ? r.problem || '' : t('rrStatusHint_' + r.status))}</small></div></div>`;
  const lines = r.lines.map((l, i)=>`<li><span class="rr-num">${i + 1}</span><span><b dir="auto">${esc(l.item)}</b><small>${esc(rrNum(l.qty, 3))} × <bdi>${esc(rrUnitShow(l.unit))}</bdi> · <bdi>${esc(rrMoney(l.cost, r.currency))}</bdi></small></span><b>${esc(rrMoney(globalThis.RicottaReceipts.lineTotal(l, r.currency), r.currency))}</b></li>`).join('');
  // A long page comes in several photos, top to bottom: each says which part it is ("2 of 3").
  const list = photos?.list || [], of = k=>list.filter(p=>p.kind === k).length, seen = {};
  const pics = list.map(p=>{ seen[p.kind] = (seen[p.kind] || 0) + 1; const label = t('rrPhoto_' + p.kind) + (of(p.kind) > 1 ? ' ' + t('rrPartOf')(seen[p.kind], of(p.kind)) : '');
    return `<button type="button" class="rr-photo" data-lb="${esc(r.id)}" data-lb-i="${list.indexOf(p)}"><img src="${esc(p.url)}" alt="${esc(label)}" loading="lazy"><span>${esc(label)}</span></button>`; }).join('');
  const t2 = globalThis.RicottaReceipts.totals(r);
  // What needs you (approve, cancel, retry) sits right under the status, never at the end of the page.
  const actions = `<div class="rr-view-actions">
      ${r.status === 'review' ? `<button type="button" class="btn btn-ghost" id="rrCancel">${esc(t('rrCancelReceipt'))}</button><button type="button" class="btn btn-primary" id="rrApprove">${esc(t('rrApprove'))}</button>` : ''}
      ${['queued','problem'].includes(r.status) ? `<button type="button" class="btn btn-ghost" id="rrCancel">${esc(t('rrCancelReceipt'))}</button>` : ''}
      ${['problem','cancelled','saved'].includes(r.status) ? `<button type="button" class="btn btn-ghost" id="rrCopy">${esc(t('rrCopy'))}</button>` : ''}
      ${['review','problem'].includes(r.status) && !rrIsPractice(r) ? `<button type="button" class="btn ${r.status === 'review' ? 'btn-ghost' : 'btn-primary'}" id="rrRetry">${esc(t('rrRetry'))}</button>` : ''}
    </div>`, actFirst = ['review', 'problem', 'queued'].includes(r.status);
  // Once a receipt has gone to Rico, a New receipt button starts the next one (Rozh, 2026-12-15).
  const next = r.status !== 'draft' && rr.data?.catalog?.items?.length ? `<button type="button" class="btn btn-primary rr-next" id="rrNext">${ICON_PLUS}<span>${esc(t('rrNewReceipt'))}</span></button>` : '';
  return `<div class="rr-page">${rrBackBar(r.supplier || '', next)}
    ${head}${actFirst ? actions : ''}
    ${r.paper ? `<div class="section-title">${esc(t('rpTitle'))}</div><div class="rr-photos rp-view" data-rp-view="${esc(r.id)}">${rr.paperUrl?.[r.id] ? `<button type="button" class="rr-photo" data-rp-open="${esc(r.id)}"><img src="${esc(rr.paperUrl[r.id])}" alt="${esc(t('rpTitle'))}" loading="lazy"><span>${esc(t('rpTitle'))}</span></button>` : loadingLines(1)}</div>` : ''}
    ${r.photos.length && (pics || !photos?.done) ? `<div class="section-title">${esc(t('rrPhotos'))}</div><div class="rr-photos">${pics || hxPhotoWait(r.photos.length, 'rr-photo')}</div>` : ''}
    ${(r.warnings || []).length && r.status === 'review' ? `<div class="rr-card rr-warns">${r.warnings.map(w=>`<p>${esc(rrWarnLine(w, r))}</p>`).join('')}</div>` : ''}
    ${rrViewBody(r, t2)}
    ${r.log?.length ? `<div class="section-title">${esc(t('rrWhatRicoDid'))}</div>${rrTermLog(r, t('rrTermReceipt')(r.invoice || ''))}` : ''}
    ${actFirst ? '' : actions}
  </div>`;
}
/* The receipt page, easy to read (Rozh, 2026-12-16): the total and the facts you look for first, the items as
   a table with lined-up columns and whole-number prices, then who did what, in order. */
function rrViewBody(r, t2){
  const cur = r.currency, RR = globalThis.RicottaReceipts;
  const money = v=>{ const n = hxRound(v, cur); return n == null ? '' : rrMoney(n, cur); };
  const facts = [
    [t('rrInvoice'), r.invoice ? '#' + r.invoice : '–'],
    [t('rrZone'), r.zone || '–'],
    [t('rrMadeIn'), rrSourceName(r)],
    cur === 'USD' ? [t('rrRate'), rrNum(r.rate, 3)] : r.delivery ? [t('rrDelivery'), rrNum(r.delivery)] : null,
  ].filter(Boolean);
  const rows = r.lines.map((l, i)=>`<div class="hx-row rv-row"><span class="hx-num">${i + 1}</span><span class="hx-item"><bdi dir="auto">${esc(l.item)}</bdi><small class="hx-sub">${rrAmountHtml(l.qty, l.unit)}<span class="hx-sub-x" dir="ltr">· ${esc(money(l.cost))}</span></small></span>
      <span class="hx-n">${rrAmountHtml(l.qty, l.unit)}</span><span class="hx-n hx-soft" title="${esc(rrMoney(l.cost, cur))}">${esc(money(l.cost))}</span><span class="hx-n hx-strong">${esc(money(RR.lineTotal(l, cur)))}</span></div>`).join('');
  const step = (label, when, who)=>when ? `<li><i aria-hidden="true"></i><span class="rv-step">${esc(label)}</span><span class="rv-when">${esc(rrWhen(when))}</span>${who && accountLabel(who) ? whoBadge(who) : ''}</li>` : '';
  const mode = rrModeOf(r);
  return `<section class="rr-card rv-sum">
      <div class="rv-total"><small>${esc(t('rrTotal'))}</small><b>${esc(rrMoney(t2.total, cur))}</b>${cur === 'USD' ? `<small>= IQD ${esc(rrNum(t2.iqd))}</small>` : ''}${r.math ? rrMathTag(r) : ''}</div>
      <dl class="rv-facts">${facts.map(([k, v])=>`<div><dt>${esc(k)}</dt><dd dir="auto">${esc(v)}</dd></div>`).join('')}</dl>
    </section>
    <div class="section-title">${esc(t('rrItemCount')(r.lines.length))}</div>
    <section class="rr-card rv-items"><div class="hx-table rv-table xl">
      <div class="hx-row hx-th rv-row"><span>#</span><span>${esc(t('rvItem'))}</span><span>${esc(t('rvQty'))}</span><span>${esc(t('rvPrice'))}</span><span>${esc(t('rrLineTotal'))}</span></div>
      ${rows}
      <div class="hx-row rv-row rv-foot"><span></span><span>${esc(t('rrTotal'))}</span><span></span><span></span><span class="hx-n">${esc(rrMoney(t2.total, cur))}</span></div>
    </div></section>
    <div class="section-title">${esc(t('rvHistory'))}</div>
    <section class="rr-card rv-time"><ol>
      ${step(t('rrMadeAt'), r.createdAt, r.by)}${step(t('rrSentAt'), r.sentAt, rrSender(r))}${step(t('rrApprovedAt'), r.approvedAt, r.approvedBy)}${step(t('rrSavedAt'), r.savedAt)}
    </ol>${mode ? `<p class="rv-mode">${esc(t('rrRicoMode'))}: ${esc(t(mode === 'practice' ? 'rrModePracticeLong' : 'rrModeReal'))}</p>` : ''}</section>`;
}
/* Photo links are kept on this device and used again while they work (the server gives the app links
   that last a day), so a photo seen again comes from the browser's own copy. Before, every visit asked
   for new links and every photo was downloaded again: most of the project's photo data. Kept per account
   (removed on sign-out), by photo, until an hour before the link stops working. */
const photoLinkKey = ()=>'photoLinks:' + (state.account || '');
function photoLinkUntil(url){
  try{
    const tok = new URL(url).searchParams.get('token') || '';
    const exp = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp;
    return Number.isFinite(exp) ? exp * 1000 : 0;
  }catch(_){ return 0; }
}
function keepPhotoLinks(list){
  if(!Array.isArray(list) || !state.account) return list;
  const kept = lget(photoLinkKey()) || {}, now = Date.now(), soon = now + 3600_000;
  let changed = false;
  const out = list.map(p=>{
    let key; try{ key = new URL(p.url).pathname; }catch(_){ return p; }
    const k = kept[key];
    if(k && k.until > soon) return {...p, url:k.url};
    const until = photoLinkUntil(p.url);
    if(until > soon){ kept[key] = {url:p.url, until}; changed = true; }
    return p;
  });
  for(const [k, v] of Object.entries(kept)) if(!(v?.until > now)){ delete kept[k]; changed = true; }
  const keys = Object.keys(kept);
  if(keys.length > 1500){ for(const k of keys.slice(0, keys.length - 1500)) delete kept[k]; changed = true; }
  if(changed) lset(photoLinkKey(), kept);
  return out;
}
function rrReceiptPhotos(r){
  const cached = rr.photos[r.id];
  if(!r.photos.length) return null;
  if(cached && cached.sentAt === r.sentAt && cached.count === r.photos.length) return cached;
  const photos = {sentAt:r.sentAt, count:r.photos.length, list:[], done:false};
  rr.photos[r.id] = photos;
  // A failed answer is asked once more; after that (or an answer with no photos) the photo spot goes away
  // instead of a grey placeholder that never fills (Rozh, 2026-12-16).
  const ask = async (again)=>{
    const res = await api(`receipts/${r.id}/photos`, {quiet:true});
    if(rr.photos[r.id] !== photos || res.stale) return;
    if(!res.ok || !Array.isArray(res.data?.photos)){ if(again){ setTimeout(()=>{ if(rr.photos[r.id] === photos) ask(false); }, 2500); return; } }
    else photos.list = keepPhotoLinks(res.data.photos.filter(p=>!r.sentAt || !p.at || Date.parse(p.at) >= Date.parse(r.sentAt)));
    photos.done = true;
    rrPaintPhotos(r);
  };
  void ask(true);
  return photos;
}
function attachReceiptView(){
  const r = rrFind(rr.id); if(!r) return;
  attachRrTerm();
  rrPaperViewBind(r);
  document.getElementById('rrBack').onclick = rrBack;
  const next = document.getElementById('rrNext');
  if(next) next.onclick = ()=>rrNewDraft();
  const act = async (action)=>{
    // Approving shows the receipt once more (and anything to check), and Enter approves; cancelling asks plainly.
    const ws = (r.warnings || []).map(w=>rrWarnLine(w, r)).filter(Boolean);
    // The limit is in dinars: a dollar receipt is compared at its rate.
    const iqd = r.currency === 'USD' ? (Number(r.total) || 0) * (Number(r.rate) || 0) : Number(r.total) || 0;
    const big = iqd >= (rrLimits().bigTotal || Infinity);
    const version = r.version;
    const ok = action === 'approve'
      ? await showConfirm(rrSummary(r, ws) + (big ? `<p class="cf-alert">${esc(t('rrBigAgain')(rrNum(Math.round(iqd))))}</p>` : ''), {title:t('rrApproveTitle'), okLabel:t('rrApprove'), okClass:'btn-primary', enter:true, wide:true})
      : await showConfirm(esc(t('rrCancelAsk')), {okLabel:t('rrCancelReceipt'), okClass:'btn-danger', anchor:document.getElementById('rrCancel')});
    if(!ok) return;
    const res = await api(`receipts/${r.id}/${action}`, {method:'POST', body:action === 'approve' ? {version} : {}});
    if(!res.ok){ toast(res.data?.error === 'too_late' ? t('rrTooLate') : t('saveFailed'), 'error'); rrLoad(true); return; }
    Object.assign(r, res.data); render();
  };
  const ap = document.getElementById('rrApprove'); if(ap) ap.onclick = ()=>act('approve');
  // Enter on the page approves too (when nothing is being typed and no box is open).
  document.onkeydown = e=>{
    if(state.view !== 'receipts' || rr.page !== 'view'){ document.onkeydown = null; return; }
    if(document.querySelector('.modal-overlay:not(.closing)') || e.target.closest?.('input,textarea,select')) return;
    if(e.key === 'Enter' && ap && !e.target.closest?.('button')){ e.preventDefault(); ap.click(); }
    else if(e.key === 'Escape'){ e.preventDefault(); rrBack(); }
  };
  const cn = document.getElementById('rrCancel'); if(cn) cn.onclick = ()=>act('cancel');
  const cp = document.getElementById('rrCopy'); if(cp) cp.onclick = ()=>rrNewDraft(r);
  const rt = document.getElementById('rrRetry'); if(rt) rt.onclick = ()=>withBusy(rt, ()=>rrRetry(r));
  attachLightbox();
}

/* Retry: the same receipt to Rico again, after it is checked against the lists as they are now. If it
   had been approved, Rico may already have pressed Save, so Ricotta Restaurant is to be checked first. */
async function rrRetry(r){
  const version = r.version;
  const c = globalThis.RicottaReceipts.check(r, rr.data.catalog, rrLimits(), rr.data.last);
  if(c.errors.length){ await showAlert(`<ul class="rr-errs">${c.errors.slice(0, 8).map(e=>`<li>${esc(rrErrText(e))}</li>`).join('')}</ul><p>${esc(t('rrRetryCopy'))}</p>`, {title:t('rrFixFirst')}); return; }
  const ws = c.warnings.map(w=>rrWarnLine(w, r)).filter(Boolean);
  const msg = (r.pressedAt || r.approvedAt ? `<p class="cf-alert">${esc(t('rrRetryCheckFirst'))}</p>` : '') +
    `<p>${esc(t('rrRetryFreshPhoto'))}</p>` + rrSummary(r, ws);
  if(!await showConfirm(msg, {title:t('rrRetry'), okLabel:t('rrRetry'), okClass:'btn-primary', wide:true, enter:!(r.pressedAt || r.approvedAt)})) return;
  const res = await rrPost(r, c.warnings.map(w=>w.code), version);
  if(!res) return;
  if(!res.ok){ toast(res.data?.error === 'invoice_already_sent' ? t('rrErrAlreadySent') : res.data?.errors ? res.data.errors.map(e=>rrErrText(e, r.lines)).join(' · ') : t('saveFailed'), 'error'); rrLoad(true); return; }
  Object.assign(r, res.data); toast(t('rrSent')); render();
}

/* Setting "Start Rico when the app opens" (Rozh, off unless she turns it on): each time the app opens
   or comes back to the front, Rico is started if he is off, the Mac's launcher is on and he isn't
   stopped in Settings. At most every 2 minutes. */
let rrAutoAt = 0;
async function ricoAutoStart(){
  if(!isRozha() || !featureOn('ricoAutoStart') || !canOpen('receipts') || Date.now() - rrAutoAt < 120_000) return;
  rrAutoAt = Date.now();
  await rrLoad(true);
  const h = rr.data?.helper, l = h?.launcher || {};
  if(!h || h.online || h.stopped || !l.online || l.command) return;
  const res = await api('receipts-settings/rico', {method:'POST', body:{action:'real'}, quiet:true});
  if(!res.ok) return;
  rr.data.helper = res.data?.helper || res.data;
  if(typeof tf !== 'undefined' && tf.data) tf.data.helper = rr.data.helper;
  toast(t('rrAutoStarting'));
  if(['receipts', 'transfers'].includes(state.view) && !document.activeElement?.closest?.('.rr-edit')) rrRepaintKeep();
}

/* ---------- Settings: Rico ---------- */
/* Settings > Rico, as a plain settings list: his status, the approval rules, the receipt limits as
   values (Edit opens a small box to change them), Stop, and Telegram. */
function rrHelperStatusRow(h){
  return `<div class="rs-row has-ico rs-status">${setIcon('ricoMac')}<span>${esc(t('rrRicoMac'))}</span><b><i class="rr-dot ${h.online && !h.stopped ? 'ok' : ''}" aria-hidden="true"></i>${esc(rrHelperLine(h))}</b></div>`;
}
function renderRicoReceiptSettings(){
  if(!isRozha() || !canOpen('receipts')) return '';
  const h = rr.data?.helper;
  // While it loads, the section keeps its place (nothing below it jumps when it arrives).
  rrFreshen();
  if(!h){ if(!rr.loading) rrLoad(true); return `<div class="section-title">${esc(t('rrSettingsTitle'))}</div><div class="form-card rs-card rs-loading">${loadingLines(4)}</div>`; }
  if(!rr.tg && !rr.tgLoading){ rr.tgLoading = true; api('receipts-settings/telegram', {quiet:true}).then(r=>{ rr.tgLoading = false; if(r.ok){ rr.tg = r.data; refreshRicoHelperSettings(true); } }); }
  const L = h.limits;
  const row = (icon, label, value)=>`<div class="rs-row has-ico">${setIcon(icon)}<span>${esc(label)}</span><b dir="ltr">${esc(value)}</b></div>`;
  return `<div class="section-title">${esc(t('rrSettingsTitle'))}</div>
    <div class="form-card rs-card">
      ${rrHelperStatusRow(h)}
      <label class="check-row preference-row rs-switch has-ico"><input type="checkbox" data-feature="ricoAutoStart" ${featureOn('ricoAutoStart') ? 'checked' : ''}>${setIcon('ricoAutoStart')}<span>${esc(t('feat_ricoAutoStart'))}<small>${esc(t('feat_ricoAutoStart_hint'))}</small></span></label>
      <label class="check-row preference-row rs-switch has-ico"><input type="checkbox" id="ricoInlineWindow" ${state.settings?.ricoInlineWindow !== false ? 'checked' : ''}>${setIcon('ricoWatch')}<span>${esc(t('rrWatchSetting'))}<small>${esc(t('rrWatchSettingHint'))}</small></span></label>
      <div class="rs-row has-ico">${setIcon('ricoReceipts')}<span>${esc(t('rrTitle'))}</span><b>${esc(t('rsAlwaysYou'))}</b></div>
      <label class="check-row preference-row rs-switch has-ico"><input type="checkbox" id="tfAutoSet" ${featureOn('tfAuto') ? 'checked' : ''}>${setIcon('tfAuto')}<span>${esc(t('tfTitle'))}: ${esc(t('rsTfAuto'))}<small>${esc(t('rsTfAutoShort'))}</small></span></label>
      <label class="check-row preference-row rs-switch has-ico"><input type="checkbox" id="rrStop" ${h.stopped ? 'checked' : ''}>${setIcon('ricoStop')}<span>${esc(t('rrStop'))}<small>${esc(t('rrStopHint'))}</small></span></label>
    </div>
    <div class="section-title rs-sub"><span>${esc(t('rsLimits'))}</span><button type="button" class="rs-edit" id="rrLimEdit">${esc(t('rsEdit'))}</button></div>
    <div class="form-card rs-card">
      ${row('limBig', t('rrLimBig'), 'IQD ' + rrNum(L.bigTotal))}${row('limJump', t('rrLimJump'), L.priceJump + '%')}${row('limRate', t('rsRate'), rrNum(L.rateMin) + ' – ' + rrNum(L.rateMax))}
    </div>
    <div class="form-card rs-card">
      <div class="rs-row has-ico">${setIcon('telegram')}<span>${esc(t('rrTelegram'))}<small>${esc(!rr.tg ? '' : !rr.tg.ready ? t('rrTgNotSetUp') : rr.tg.connected ? t('rrTgConnected') : t('rrTgNotConnected'))}</small></span>
        ${rr.tg?.ready ? `<button type="button" class="rs-edit" id="rrTgConnect">${esc(rr.tg.connected ? t('rrTgReconnect') : t('rrTgConnect'))}</button>` : ''}</div>
    </div>`;
}
function refreshRicoHelperSettings(loaded = false){
  const root = document.querySelector('.rico-set-sheet:not(.out) .rico-helper-settings');
  if(!root || !isRozha() || !canOpen('receipts')) return;
  if(loaded && !rr.data?.helper){ root.innerHTML = emptyState(t('loadFailed')); return; }
  root.innerHTML = renderRicoReceiptSettings();
  attachFeatureSwitches(root);
  attachRicoReceiptSettings(root);
}
function attachRicoReceiptSettings(root){
  // redraw: only when the numbers on the page change (the limits). A switch keeps the page as it is.
  const put = async (body, redraw = true)=>{
    const res = await api('receipts-settings', {method:'PUT', body});
    if(res.ok && rr.data){ rr.data.helper = res.data; toast(t('rrSettingsSaved')); } else toast(t('saveFailed'), 'error');
    if(redraw) refreshRicoHelperSettings();
    return res.ok;
  };
  const inline = root.querySelector('#ricoInlineWindow');
  if(inline) inline.onchange = async ()=>{
    const value = inline.checked;
    inline.disabled = true;
    const res = await api('settings', {method:'PUT', body:{key:'ricoInlineWindow', value}});
    if(res.stale) return;
    if(res.ok){ state.settings.ricoInlineWindow = value; toast(t('rrSettingsSaved')); }
    else { inline.checked = !value; toast(t('saveFailed'), 'error'); }
    inline.disabled = false;
  };
  const s = root.querySelector('#rrStop'); if(s) s.onchange = async ()=>{
    if(!(await put({stopped:s.checked}, false))){ s.checked = !s.checked; return; }
    // The status line follows at once (the page itself is not drawn again).
    const h = rr.data?.helper, b = root.querySelector('.rs-status b');
    if(h && b) b.innerHTML = `<i class="rr-dot ${h.online && !h.stopped ? 'ok' : ''}" aria-hidden="true"></i>${esc(rrHelperLine(h))}`;
  };
  // Transfers without a second approval: asked once more when it is turned on.
  const au = root.querySelector('#tfAutoSet'); if(au) au.onchange = async ()=>{
    if(au.checked && !await showConfirm(esc(t('rsTfAutoAsk')), {title:t('rsTfAuto'), okLabel:t('rsTurnOn'), okClass:'btn-primary'})){ au.checked = false; return; }
    if(!(await setFeature('tfAuto', au.checked))) au.checked = !au.checked;
  };
  // Edit: a small box with the limits; Standard puts the usual ones in it, Save keeps them.
  const ed = root.querySelector('#rrLimEdit'); if(ed) ed.onclick = ()=>rrEditLimits(put);
  const tgb = root.querySelector('#rrTgConnect'); if(tgb) tgb.onclick = async ()=>{
    const win = window.open('', '_blank');
    const r = await api('receipts-settings/telegram', {method:'POST', body:{}});
    if(!r.ok || !r.data?.link){ win?.close(); toast(t('saveFailed'), 'error'); return; }
    if(win) win.location.href = r.data.link; else location.href = r.data.link;
    rr.tg = null;   // read again when Settings is drawn next
  };
}
async function rrEditLimits(put){
  const L = rr.data.helper.limits, STD = {bigTotal:1000000, priceJump:30, rateMin:1500, rateMax:1800};
  // Amounts show thousands commas (1,000,000); the percent box does not.
  const field = (id, label, v, money = true)=>`<label class="rs-field"><span>${esc(label)}</span><input class="rr-input" id="${id}" inputmode="numeric" autocomplete="off"${money ? ' data-num="int"' : ''} value="${esc(money ? numShow(v) : String(v ?? ''))}"></label>`;
  const html = `<div class="rs-form">${field('rrLimBig', t('rrLimBig'), L.bigTotal)}${field('rrLimJump', t('rrLimJump'), L.priceJump, false)}${field('rrLimMin', t('rrLimRateMin'), L.rateMin)}${field('rrLimMax', t('rrLimRateMax'), L.rateMax)}
    <button type="button" class="rs-std" id="rrLimStd">${esc(t('rsStandard'))}</button></div>`;
  const shown = showConfirm(html, {title:t('rsLimits'), okLabel:t('rrLimSave'), okClass:'btn-primary', cancelLabel:t('cancel'), wide:true});
  // The boxes are kept, so their values can be read after Save closes the box.
  let els = {};
  requestAnimationFrame(()=>{
    els = Object.fromEntries(['rrLimBig', 'rrLimJump', 'rrLimMin', 'rrLimMax'].map(id=>[id, document.getElementById(id)]));
    document.getElementById('rrLimStd')?.addEventListener('click', ()=>{ els.rrLimBig.value = numShow(STD.bigTotal); els.rrLimJump.value = STD.priceJump; els.rrLimMin.value = numShow(STD.rateMin); els.rrLimMax.value = numShow(STD.rateMax); });
    els.rrLimBig?.focus();
  });
  if(!await shown) return;
  const num = id=>rrParse(els[id]?.value ?? '', false);
  const v = {bigTotal:num('rrLimBig'), priceJump:num('rrLimJump'), rateMin:num('rrLimMin'), rateMax:num('rrLimMax')};
  if(!(v.bigTotal > 0) || !(v.priceJump >= 1 && v.priceJump <= 500) || !(v.rateMin > 0) || !(v.rateMax >= v.rateMin)){ toast(t('rrLimBad'), 'error'); return; }
  put({limits:v});
}

/* ---------- Rico's activity (Record tab, "Rico") ----------
   Every step of every receipt, each Start / Practice / Stop pressed, and how each start went. */
const rrAct = {list:null, loading:false};
async function rrLoadActivity(){
  if(rrAct.loading) return;
  rrAct.loading = true;
  const r = await apiCached('receipts-activity', {quiet:true});
  rrAct.loading = false;
  if(r.ok && Array.isArray(r.data?.events)) rrAct.list = r.data.events;
  else if(!rrAct.list) rrAct.list = [];
  if(state.view === 'record' && state.recordFilter === 'rico') render();
}
function renderRicoActivity(){
  if(!rrAct.list){ rrLoadActivity(); return loadingLines(4); }
  if(!rrAct.list.length) return emptyState(t('rrNoActivity'));
  const who = by => by === 'auto' ? t('rrByHimself') : by === 'telegram' ? 'Telegram' : by === 'rico' ? 'Rico' : accountLabel(by) || by || '';
  return rrAct.list.map(e=>{
    const when = formatIraqDateTime(new Date(e.at), {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
    const practice = e.mode === 'practice' || /^Practice run/.test(e.text || '');
    let badge, tone, name, line = '';
    if(e.kind === 'command'){ badge = t('rrEvPressed'); tone = 'edit'; name = t(e.status === 'stop' ? 'rrStopRicoNow' : e.status === 'practice' ? 'rrPractice' : 'rrStartRico'); }
    else if(e.kind === 'launch'){ badge = 'Rico'; tone = 'add'; name = e.text || ''; }
    else {
      const tfr = e.what === 'transfer';
      badge = practice && e.status === 'problem' ? t(tfr ? 'tfPracticeRun' : 'rrPracticeRun') : t((tfr ? 'tfStatus_' : 'rrStatus_') + e.status);
      tone = e.status === 'saved' || e.status === 'moved' ? 'add' : e.status === 'problem' && !practice ? 'delete' : 'edit';
      name = (e.supplier || '') + (e.invoice ? ' #' + e.invoice : '');
      if(e.status === 'problem' && !practice && e.text) line = e.text;
    }
    const meta = actionMeta([when, e.kind === 'status' && e.mode ? t(practice ? 'rrModePractice' : 'rrModeReal') : '', accountLabel(e.by) ? '' : who(e.by), e.source === 'telegram' && e.by !== 'telegram' ? 'Telegram' : ''], e.by);
    const isT = e.what === 'transfer';
    const open = e.receipt && (isT ? tf.data?.transfers?.some(r=>r.id === e.receipt) : rr.data?.receipts?.some(r=>r.id === e.receipt));
    return `<div class="rec-card rr-ev"${open ? ` role="button" tabindex="0" ${isT ? 'data-tf-open-from-record' : 'data-rr-open-from-record'}="${esc(e.receipt)}"` : ''}>
      <div class="rec-top"><span class="rec-badge rec-${tone}">${esc(badge)}</span><span class="rec-type">${esc(e.kind === 'status' ? t(isT ? 'rrEvTransfer' : 'rrEvReceipt') : 'Rico')}</span></div>
      <div class="rec-name" dir="auto">${esc(name)}</div>${line ? `<div class="rec-line">${esc(line)}</div>` : ''}
      <div class="rec-meta action-meta">${meta}</div></div>`;
  }).join('');
}


/* ---------- History > Receipts ----------
   Every receipt (not drafts), newest first by day, each with its details and its photos shown large
   in the middle of the card; a tap on a photo opens it full size. Orders stay in History > Orders. */
const rrPhotoLabel = k=> t('rrPhoto_' + k);
/* While photo links are on their way: quiet tiles the size of the photos (at most 3), not a loading line. */
const hxPhotoWait = (n, cls = 'rr-hist-photo')=> Array.from({length:Math.min(3, Math.max(1, n || 1))}, ()=>`<span class="${cls} hx-ph" aria-hidden="true"></span>`).join('');
function rrHistPhotos(r){
  if(!r.photos.length) return '';
  const list = rrReceiptPhotos(r)?.list || [];
  if(!list.length) return rr.photos[r.id]?.done ? `<div class="rr-hist-photos" data-rr-photos="${esc(r.id)}" hidden></div>` : `<div class="rr-hist-photos hx-wait" data-rr-photos="${esc(r.id)}" aria-busy="true">${hxPhotoWait(r.photos.length)}</div>`;
  return `<div class="rr-hist-photos" data-rr-photos="${esc(r.id)}">${list.map((p, i)=>`<figure><button type="button" class="rr-hist-photo" data-lb="${esc(r.id)}" data-lb-i="${i}" aria-label="${esc(rrPhotoLabel(p.kind))}"><img src="${esc(p.url)}" alt="${esc(rrPhotoLabel(p.kind))}" loading="lazy"></button><figcaption>${esc(rrPhotoLabel(p.kind))}</figcaption></figure>`).join('')}</div>`;
}
/* New photo links: History redraws just that receipt's photos; the receipt page redraws itself. */
function rrPaintPhotos(r){
  const box = document.querySelector(`[data-rr-photos="${CSS.escape(r.id)}"]`);
  if(box && state.view === 'history'){ const w = document.createElement('div'); w.innerHTML = rrHistPhotos(r); if(w.firstElementChild) box.replaceWith(w.firstElementChild); attachLightbox(); return; }
  if(state.view === 'receipts' && rr.page === 'view' && rr.id === r.id) render();
}
/* History cards (Receipts and Transfers), 2026-12-16: the supplier or route as the title with the time
   and details under it, the total and status on the end, the items as a neat table (the first 6, then
   Show all), small photo tiles and a small Open button at the foot. */
const HX_SHOW = 6;
const hxRound = (v, cur)=> v == null || Number.isNaN(+v) ? null : cur === 'USD' ? Math.round(v * 100) / 100 : Math.round(v);
function hxCard({id, cls = '', off, search, title, tag = '', meta, total, chip, head, rows, photos = '', open}){
  const more = rows.length > HX_SHOW;
  return `<article class="hist-card hx${cls}${off ? ' is-off' : ''}" data-search-row data-search-text="${esc(search)}">
    <header class="hx-head">
      <div class="hx-title"><b dir="auto">${esc(title)}${tag}</b><small class="action-meta">${meta}</small></div>
      <div class="hx-sum">${total ? `<span class="rr-hist-total">${esc(total)}</span>` : ''}${chip}</div>
    </header>
    <div class="hx-table xl${more ? ' hx-cut' : ''}" role="table">
      <div class="hx-row hx-th" role="row">${head.map(h=>`<span role="columnheader">${esc(h)}</span>`).join('')}</div>
      ${rows.join('')}
    </div>
    ${more ? `<button type="button" class="hx-more" data-hx-more aria-expanded="false" data-more="${esc(t('hxShowAll')(rows.length))}" data-less="${esc(t('hxShowLess'))}">${esc(t('hxShowAll')(rows.length))}</button>` : ''}
    ${photos ? `<div class="hx-pics">${photos}</div>` : ''}
    <footer class="hx-foot">${open}</footer>
  </article>`;
}
function hxBind(){
  document.querySelectorAll('[data-hx-more]').forEach(b=>b.onclick = ()=>{
    // hx-all, not hx-open: hx-open is the Open button's own look, which turned the whole table into a
    // grey half-width pill after Show all (Rozh, 2026-12-16).
    const table = b.previousElementSibling, on = table.classList.toggle('hx-all');
    b.setAttribute('aria-expanded', String(on)); b.textContent = on ? b.dataset.less : b.dataset.more;
  });
}
const HX_CHEV = `<svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>`;
function rrHistCard(r){
  const when = formatIraqDateTime(new Date(r.sentAt || r.createdAt), {hour:'numeric', minute:'2-digit'});
  const meta = actionMeta([when, r.invoice ? '#' + r.invoice : '', rrSourceName(r), r.finance?.tab ? t('rrInInvoices')(r.finance.tab) : ''], r.by);
  const cur = r.currency, money = v=>{ const n = hxRound(v, cur); return n == null ? '' : rrMoney(n, cur); };
  const rows = r.lines.map((l, i)=>`<div class="hx-row" role="row"><span class="hx-num">${i + 1}</span><span class="hx-item"><bdi dir="auto">${esc(l.item)}</bdi><small class="hx-sub">${rrAmountHtml(l.qty, l.unit)}<span class="hx-sub-x" dir="ltr">· ${esc(money(l.cost))}</span></small></span><span class="hx-n">${rrAmountHtml(l.qty, l.unit)}</span><span class="hx-n hx-soft">${esc(money(l.cost))}</span><span class="hx-n hx-strong">${esc(money(globalThis.RicottaReceipts.lineTotal(l, cur)))}</span></div>`);
  return hxCard({id:r.id, cls:' rr-hist hx-4', off:r.status === 'cancelled', search:[r.supplier, r.invoice, ...r.lines.map(l=>l.item)].join(' '),
    title:r.supplier || t('rrNoSupplier'), tag:rrMathTag(r), meta, total:r.total == null ? '' : money(r.total),
    chip:stChip(r, rrIsPractice(r) ? t('rrPracticeRun') : t('rrStatus_' + r.status)),
    head:['#', t('fileItem'), t('fileQty'), t('rrUnitCost'), t('rrTotal')], rows, photos:rrHistPhotos(r),
    open:`<button type="button" class="hx-open" data-rr-hist-open="${esc(r.id)}">${esc(t('rrOpenReceipt'))}${HX_CHEV}</button>`});
}
function renderReceiptHistory(){
  rrFreshen();
  if(!rr.data){ if(!rr.loading && !rr.failed) rrLoad(); return rr.failed ? emptyState(t('loadFailed')) : loadingLines(3); }
  // Practice runs are not part of the record.
  const all = rr.data.receipts.filter(r=>r.status !== 'draft' && !rrIsPractice(r));
  if(!all.length) return emptyState(t('rrHistEmpty'));
  const list = rrFiltered(all).map(r=>({r, at:r.sentAt || r.createdAt})).sort((a, b)=>Date.parse(b.at) - Date.parse(a.at));
  let lastDay = '';
  const cards = list.map(({r, at})=>{ const day = dayLabel(at); const head = day !== lastDay ? `<div class="hist-day">${esc(day)}</div>` : ''; lastDay = day; return head + rrHistCard(r); }).join('');
  return rrFilterBar(all) + renderCatalogSearch() + (cards || emptyState(t('rrNoMatchFilter')));
}
function attachReceiptHistory(){
  attachRrFilters(); attachLightbox(); hxBind();
  document.querySelectorAll('[data-rr-hist-open]').forEach(b=>b.onclick = ()=>{ const id = b.dataset.rrHistOpen; goView('receipts'); rrOpen(id); });
}

/* A photo full size: dark backdrop, the photo in the middle at its full readable width (a long receipt
   scrolls), the receipt's other photos with the arrows; Escape, the close button or a tap outside closes it. */
function attachLightbox(){
  document.querySelectorAll('[data-lb]').forEach(b=>b.onclick = ()=>openLightbox(b.dataset.lb, Number(b.dataset.lbI) || 0, b));
}
function openLightbox(id, at, from){
  const list = rr.photos[id]?.list || []; if(!list.length) return;
  rpBigViewer(list.map(p=>({url:p.url, label:rrPhotoLabel(p.kind) || t('rpTitle')})), at, from);
}
/* One photo viewer for every receipt photo (Rozh, 2026-12-16): it grows smoothly out of the photo that was
   tapped, opens big enough to read, and a long invoice scrolls inside it with no scrollbar. Arrows (and the
   arrow keys) go through the other photos; a tap on the photo, Escape or outside closes it. */
function rpBigViewer(list, at = 0, from){
  if(!list.length) return;
  const arrow = d=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const many = list.length > 1;
  const {el, close} = openKitchenSheet('rp-sheet rp-big', `<div class="rp-big-bar"><span class="rp-big-name" dir="auto"></span>${many ? `<span class="rp-big-acts"><button type="button" data-rpb-go="-1" aria-label="${esc(t('rrPrevPhoto'))}">${arrow('m15 18-6-6 6-6')}</button><button type="button" data-rpb-go="1" aria-label="${esc(t('rrNextPhoto'))}">${arrow('m9 18 6-6-6-6')}</button></span>` : ''}</div>
    <div class="rp-big-scroll"><button type="button" class="rp-viewer" aria-label="${esc(t('done'))}"><img alt=""></button></div>`, list[at].label, {returnFocus:from});
  const panel = el.querySelector('.sel-panel'), img = el.querySelector('.rp-viewer img'), scroller = el.querySelector('.rp-big-scroll'), name = el.querySelector('.rp-big-name');
  const paint = ()=>{ const p = list[at]; img.src = p.url; img.alt = p.label; name.textContent = p.label + (many ? ' · ' + (at + 1) + ' / ' + list.length : ''); scroller.scrollTop = 0; };
  const go = d=>{ at = (at + d + list.length) % list.length; paint(); };
  el.querySelector('.rp-viewer').onclick = ()=>close();
  el.querySelectorAll('[data-rpb-go]').forEach(b=>b.onclick = e=>{ e.stopPropagation(); go(Number(b.dataset.rpbGo)); });
  const key = e=>{ if(!el.isConnected){ document.removeEventListener('keydown', key, true); return; } if(e.key === 'ArrowRight') go(1); else if(e.key === 'ArrowLeft') go(-1); };
  if(many) document.addEventListener('keydown', key, true);
  paint();
  if(from && typeof popFromButton === 'function') popFromButton(el, from);
  // Big and centred: as wide as the screen allows (up to 900), almost the full height.
  const edge = innerWidth < 700 ? 8 : 24, w = Math.min(900, innerWidth - edge * 2), left = (innerWidth - w) / 2, top = edge;
  const r = from?.getBoundingClientRect?.();
  Object.assign(panel.style, {left:left + 'px', top:top + 'px', width:w + 'px', maxHeight:`calc(100dvh - ${top * 2}px)`, height:`calc(100dvh - ${top * 2}px)`});
  if(r && r.width) panel.style.transformOrigin = Math.round(r.left + r.width / 2 - left) + 'px ' + Math.round(r.top + r.height / 2 - top) + 'px';
  el.querySelector('.rp-viewer').focus({preventScroll:true});
}

/* ---------- The receipt's own photo, for the accountant (Rozh, 2026-12-15) ----------
   Each draft owns one photo, whether taken here or on a second device. */
rr.paperUrl = rr.paperUrl || {};
function rrPaperRepaint(){
  if(document.querySelector('.rr-steps[data-step="photo"]')){ render(); return; }
  const card = document.getElementById('rpCard'), r = rrFind(rr.id);
  if(!card || !r) return;
  const tmp = document.createElement('div'); tmp.innerHTML = rrPaperCard(r);
  card.replaceWith(tmp.firstElementChild);
  rrPaperBind(r);
}
function rrPaperCard(r){
  if(r.paper && !rr.paperUrl[r.id]) rrPaperUrl(r.id);
  const url = rr.paperUrl[r.id];
  const on = r.paper ? `<div class="rp-on">
      <button type="button" class="rp-thumb big" data-rp-open="${esc(r.id)}" aria-label="${esc(t('rpOpen'))}">${url ? `<img src="${esc(url)}" alt="">` : '<span class="rp-wait"></span>'}</button>
      <div class="rp-on-text"><b>${esc(t('rpOnReceipt'))}</b><small>${esc(t('rpRicoAdds'))}</small>
        <div class="rp-on-acts"><button type="button" class="rp-link" data-rp-add>${esc(t('rpChange'))}</button><button type="button" class="rp-link danger" data-rp-remove>${esc(t('rpRemove'))}</button></div></div></div>` : '';
  // The drop box (Rozh's video, 2026-12-21): drag the photo in, or click to choose one. It is the only way in:
  // no Add or refresh button (Rozh, 2026-12-22), a photo added on another device appears by itself.
  const empty = r.paper ? '' : `<button type="button" class="dz" data-dz aria-describedby="dzHint">
      <span class="dz-dots" aria-hidden="true"></span><span class="dz-glow" aria-hidden="true"></span>
      <span class="dz-ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 14.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5"/></svg></span>
      <b class="dz-t">${esc(t('dzDrop'))}</b><small class="dz-s" id="dzHint">${esc(t('dzOr'))}</small></button>`;
  return `<section class="rr-card rp-card" id="rpCard"><h2 class="rr-card-title"><span>${esc(t('rpTitle'))}</span></h2>
    ${on}${empty}</section>`;
}
// Only merge photo metadata. The open draft owns its fields and its pending edits.
function rrSyncPaper(r,data){
  if(typeof data.paper!=='boolean' || !Number.isFinite(data.version) || data.version<(r.version||0)) return false;
  const changed=!!r.paper!==data.paper || (r.paperAt||null)!==(data.paperAt||null);
  if(changed) delete rr.paperUrl[r.id];
  r.paper=data.paper; r.paperAt=data.paperAt; r.version=data.version;
  if(data.url) rr.paperUrl[r.id]=data.url;
  return changed;
}
async function rrPaperUrl(id,force=false){
  const gen=rr.gen, token={};
  const busy=rrPaperUrl.busy ||= {};
  if(!force && busy[id]?.gen===gen && busy[id].at===rrFind(id)?.paperAt) return;
  busy[id]={gen,token,at:rrFind(id)?.paperAt};
  const res=await api('receipts/'+id+'/paper',{quiet:true});
  if(busy[id]?.token!==token) return;
  delete busy[id];
  const r=rrFind(id);
  if(gen!==rr.gen || !r || !res.ok || !res.data || (res.data.paper && !res.data.url)) return false;
  if(res.data.version < (r.version||0)) return false;
  if(typeof res.data.paper==='boolean') rrSyncPaper(r,res.data);
  else if(res.data.url) rr.paperUrl[id]=res.data.url;
  if(rr.id!==id) return true;
  if(rr.page==='view'){
    const v=document.querySelector('[data-rp-view="'+CSS.escape(id)+'"]');
    if(v && res.data.url){
      v.innerHTML=`<button type="button" class="rr-photo" data-rp-open="${esc(id)}"><img src="${esc(res.data.url)}" alt="${esc(t('rpTitle'))}"><span>${esc(t('rpTitle'))}</span></button>`;
      rrPaperViewBind(r);
    }
  }else rrPaperRepaint();
  return true;
}
async function rrPaperBase64(file){
  try{
    const {blob} = await paperCut(file);
    return await new Promise(done=>{ const fr = new FileReader(); fr.onload = ()=>done(String(fr.result).split(',')[1] || null); fr.onerror = ()=>done(null); fr.readAsDataURL(blob); });
  }catch(_){ toast(t('rpFailed'), 'error'); return null; }
}
async function rrPaperFile(camera=false){
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  if(camera) input.setAttribute('capture','environment');
  const file = await new Promise(done=>{
    input.onchange=()=>done(input.files?.[0] || null);
    input.oncancel=()=>done(null);
    input.click();
  });
  if(!file) return null;
  try{
    const {blob} = await paperCut(file);
    return await new Promise(done=>{ const fr = new FileReader(); fr.onload = ()=>done(String(fr.result).split(',')[1] || null); fr.onerror = ()=>done(null); fr.readAsDataURL(blob); });
  }catch(_){ toast(t('rpFailed'), 'error'); return null; }
}
/* A photo belongs to a saved draft, even if it is the first thing entered. */
async function rrPaperPut(r, body){
  const gen=rr.gen;
  if((!r.version || r.dirty) && !await rrSaveDraft(r)){ toast(t('saveFailed'),'error'); return false; }
  if(gen!==rr.gen || rrFind(r.id)!==r)return false;
  const res = await api('receipts/' + r.id + '/paper', {method:'POST', body});
  if(gen!==rr.gen)return false;
  if(!res.ok){ toast(t('rpFailed'), 'error'); return false; }
  rrSyncPaper(r,res.data);
  rrKeep(); haptic('success'); rrPaperRepaint();
  return true;
}
function rrPaperBind(r){
  const card = document.getElementById('rpCard'); if(!card) return;
  const pick = card.querySelector('[data-rp-add],[data-dz]');
  if(pick) pick.onclick = ()=>withBusy(pick, async()=>{
    const expectedPaperAt=r.paperAt??null;
    const photo=await rrPaperFile();
    if(!photo || rrFind(r.id)!==r)return;
    if(await rrPaperPut(r,{photo,expectedPaperAt})) toast(t('rpAdded'),'ok');
  });
  const dz = card.querySelector('[data-dz]');
  if(dz){
    let depth = 0;
    const at = e=>{ const b = dz.getBoundingClientRect(); dz.style.setProperty('--x', (e.clientX - b.left) + 'px'); dz.style.setProperty('--y', (e.clientY - b.top) + 'px'); };
    const isFile = e=>[...(e.dataTransfer?.types || [])].includes('Files');
    card.addEventListener('dragenter', e=>{ if(!isFile(e)) return; e.preventDefault(); depth++; dz.classList.add('over'); at(e); });
    card.addEventListener('dragover', e=>{ if(!isFile(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; at(e); });
    card.addEventListener('dragleave', ()=>{ if(--depth <= 0){ depth = 0; dz.classList.remove('over'); } });
    card.addEventListener('drop', async e=>{
      if(!isFile(e)) return;
      e.preventDefault(); depth = 0; at(e);
      const file = [...(e.dataTransfer.files || [])].find(f=>/^image\//.test(f.type));
      dz.classList.remove('over');
      if(!file){ dz.classList.remove('no'); void dz.offsetWidth; dz.classList.add('no'); toast(t('dzOnlyPhoto'), 'error'); return; }
      const ring = document.createElement('i'); ring.className = 'dz-ripple'; ring.setAttribute('aria-hidden', 'true'); dz.appendChild(ring);
      setTimeout(()=>ring.remove(), 900);
      haptic('light');
      dz.classList.add('busy'); dz.querySelector('.dz-t').textContent = t('dzAdding'); dz.querySelector('.dz-s').textContent = file.name;
      const expectedPaperAt = r.paperAt ?? null;
      const photo = await rrPaperBase64(file);
      if(!photo || rrFind(r.id) !== r){ dz.classList.remove('busy'); return; }
      if(await rrPaperPut(r, {photo, expectedPaperAt})) toast(t('rpAdded'), 'ok');
      else if(dz.isConnected){ dz.classList.remove('busy'); dz.querySelector('.dz-t').textContent = t('dzDrop'); dz.querySelector('.dz-s').textContent = t('dzOr'); }
    });
  }
  card.querySelector('[data-rp-remove]')?.addEventListener('click', e=>withBusy(e.currentTarget, async ()=>{
    const at = r.paperAt, url = rr.paperUrl[r.id];
    r.paper = false; r.paperAt = null; delete rr.paperUrl[r.id]; rrKeep(); rrPaperRepaint();
    const res = await rrOneAtATime(r.id, ()=>api('receipts/' + r.id + '/paper', {method:'DELETE'}));
    if(res.ok){ r.version = res.data.version; rrKeep(); return; }
    if(res.stale || r.paper) return;
    r.paper = true; r.paperAt = at; if(url) rr.paperUrl[r.id] = url; rrKeep(); rrPaperRepaint(); toast(t('saveFailed'), 'error');
  }));
  card.querySelectorAll('[data-rp-open]').forEach(b=>b.onclick = ()=>rr.paperUrl[r.id] ? rpViewer(rr.paperUrl[r.id], b) : rrPaperUrl(r.id, true));
}
function rrPaperViewBind(r){
  if(!r) return;
  if(r.paper && !rr.paperUrl[r.id]) rrPaperUrl(r.id);
  document.querySelectorAll('[data-rp-open]').forEach(b=>b.onclick = ()=>rpViewer(rr.paperUrl[r.id], b));
}
/* Keep the thumbnail-origin animation. Fit the entire image in the available viewport. */
function rpViewer(url, from){
  if(!url) return;
  rpBigViewer([{url, label:t('rpTitle')}], 0, from);
}

/* The Check window (Rozh, 2026-12-16): tap the Total on a receipt, or the item count on a transfer, and a
   big window drops out of it the way the account menu drops from the photo, while the page behind dims and
   blurs. Every line shows in full: the item, the amount and unit, the price and the line total. Tap any one
   of them and a small box opens right on it; only that changes, and the form under the window changes too.
   o: {anchor, label, title, meta, money (receipts), rows() -> [{i, item, qty, unit, cost, total}],
       foot() -> html, items(i) -> names, units(i) -> [{value, label}], set(i, key, value), done} */
/* The Check window (Rozh, 2026-12-17): every cell is a box to type in, nothing is saved on each change.
   Changed cells are marked. Save applies every change and closes; Draft keeps the changes on this device
   (they come back when the window opens again) and closes; Cancel throws the changes away and closes; the X
   only puts the window away, keeping the changes for when it opens again. Clicking around it never closes it.
   Item and Unit open a list as soon as they are clicked: typing narrows it, Tab and the arrows go through
   it and Enter picks. */
const CK_MEM = {};
const rrDigits = s=>String(s || '').trim().replace(/[٠-٩]/g, d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function ckOpen(o){
  const anchor = o.anchor;
  if(!anchor) return;
  const id = o.id || o.title, money = !!o.money;
  const rec = o.record || {};
  // One item at a time: kept with the account, so it stays as it was left (Rozh, 2026-12-22).
  let single = featureOn('ckOne');
  const photo = !!o.photo;
  let pending = {...(CK_MEM[id] || rec.ckPending || {})};
  const {el, close} = openKitchenSheet('ck2 ' + (money ? 'ck-money' : 'ck-plain') + (photo ? ' ck-has-photo' : '') + (single ? ' ck-single' : ''), `<header class="ck-head"><div class="ck-head-t"><h2>${esc(o.title)}</h2>${o.meta ? `<small dir="auto">${esc(o.meta)}</small>` : ''}</div>
      <label class="ck-mode check-row"><span>${esc(t('ckOne'))}</span><input type="checkbox" role="switch" data-ck-one ${single ? 'checked' : ''}></label>
      <button type="button" class="ck-x" data-ck-min aria-label="${esc(t('ckMinimize'))}" title="${esc(t('ckMinimize'))}">${TP_ICONS.x}</button></header>
    <div class="ck-body">${photo ? `<div class="ck-photo" data-ck-photo><span class="ck-photo-wait">${loadingLines(3)}</span></div>` : ''}<div class="ck-side">
    <div class="ck-prog"><div class="ck-bar" role="progressbar" aria-valuemin="0" aria-label="${esc(t('ckProgress'))}"><i></i></div><b dir="ltr"></b></div>
    <div class="ck-grid" role="table" aria-label="${esc(o.title)}"><div class="ck-cols" role="row" aria-hidden="true"><span></span><span class="ck-c-item">${esc(t('rrCkItem'))}</span><span>${esc(t('rrCkQty'))}</span><span>${esc(t('rrUnit'))}</span>${money ? `<span>${esc(t('rrCkPrice'))}</span><span>${esc(t('rrCkTotal'))}</span>` : ''}</div><div class="ck-list"></div></div>
    <div class="ck-step"><button type="button" class="btn ck-b" data-ck-back>${esc(t('ckBack'))}</button><button type="button" class="btn btn-primary ck-b" data-ck-next></button></div>
    ${money ? `<div class="ck-match"><label for="ckPaper">${esc(t('ckPaper'))}</label><input id="ckPaper" data-num="money" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0" value="${esc(numShow(rec.ckPaper))}"><p role="status" aria-live="polite"></p></div>` : ''}
    <footer class="ck-foot"><div class="ck-sum"></div><div class="ck-acts">
      <button type="button" class="btn ck-b ck-cancel" data-ck-cancel>${esc(t('cancel'))}</button>
      <button type="button" class="btn ck-b ck-draft" data-ck-draft>${esc(t('ckDraft'))}</button>
      <button type="button" class="btn btn-primary ck-b ck-save" data-ck-save>${esc(t('rrCkSave'))}</button></div></footer></div></div>`, o.label || o.title, {returnFocus:anchor});
  const scrim = el.querySelector('.sel-scrim'); if(scrim) scrim.onclick = null;
  // It grows out of the button it belongs to and goes back into it (sheetLeave), from a tap or from the key.
  const panel = el.querySelector('.sel-panel'), a = anchor.getBoundingClientRect(), b = {w:panel.offsetWidth, h:panel.offsetHeight};
  if(!reducedMotion() && panel.animate && a.width && b.w){
    el._from = {translate:`${Math.round(a.left + a.width / 2 - innerWidth / 2)}px ${Math.round(a.top + a.height / 2 - innerHeight / 2)}px`, scale:Math.max(.08, a.width / b.w).toFixed(3)};
    panel.style.animation = 'none';
    panel.animate([{...el._from, opacity:0}, {opacity:1, offset:.3}, {translate:'0 0', scale:'1', opacity:1}], {duration:360, easing:'cubic-bezier(.2,.95,.3,1)'});
  }
  const list = el.querySelector('.ck-list'), sum = el.querySelector('.ck-sum');
  const rows = o.rows();
  const orig = {};
  rows.forEach(r=>{ orig[r.i + ':item'] = r.item || ''; orig[r.i + ':unit'] = r.unitValue || ''; orig[r.i + ':qty'] = r.qtyRaw ?? null; if(money) orig[r.i + ':cost'] = r.costRaw ?? null; });
  const val = (i, k)=> (i + ':' + k) in pending ? pending[i + ':' + k] : orig[i + ':' + k];
  const changed = (i, k)=> (i + ':' + k) in pending && String(pending[i + ':' + k] ?? '') !== String(orig[i + ':' + k] ?? '');
  const shown = (i, k)=>{ const r = rows.find(x=>x.i === i); if(!changed(i, k)) return k === 'unit' ? (r.unit || '') : k === 'qty' ? r.qty : k === 'cost' ? (r.cost || '') : (r.item || '');
    const v = pending[i + ':' + k]; return v == null || Number.isNaN(v) ? '' : k === 'unit' ? (o.unitLabel ? o.unitLabel(v) : v) : String(v); };
  const unitsFor = i=> o.unitsOf ? o.unitsOf(val(i, 'item')) : o.units(i);
  const total = i=>{ if(!changed(i, 'qty') && !changed(i, 'cost') && !changed(i, 'unit') && !changed(i, 'item')) return rows.find(x=>x.i === i)?.total || '';
    const q = +val(i, 'qty'), c = +val(i, 'cost'); return q > 0 && c > 0 && o.fmt ? o.fmt(q * c) : ''; };
  const LB = {item:'rrCkItem', qty:'rrCkQty', unit:'rrUnit', cost:'rrCkPrice'};
  const field = (i, k, cls, extra = '')=>`<label class="ck-f ck-f-${k}"><small aria-hidden="true">${esc(t(LB[k]))}</small><input class="ck-in ck-${k}${changed(i, k) ? ' ck-changed' : ''}" data-ck="${i}:${k}" value="${esc(shown(i, k))}" autocomplete="off" spellcheck="false" ${extra}></label>`;
  /* Ticks (B), the green line (F) and one item at a time (C), all Rozh's picks of 2026-12-22. A tick belongs to
     the line as it was checked: change the line and it has to be looked at again. */
  const sig = i=>['item', 'qty', 'unit'].concat(money ? 'cost' : []).map(k=>String(val(i, k) ?? '')).join('|');
  const ticks = rec.ckDone && typeof rec.ckDone === 'object' ? rec.ckDone : {};
  const ticked = i=>Object.values(ticks).includes(sig(i)) && ticks[i] === sig(i);
  let at = Math.max(0, rows.findIndex(r=>!ticked(r.i))), over = rows.length > 0 && rows.every(r=>ticked(r.i));
  const keepTicks = ()=>{ rec.ckDone = Object.keys(ticks).length ? ticks : undefined; o.keep?.(); };
  const paintTicks = scroll=>{
    const n = rows.filter(r=>ticked(r.i)).length, bar = el.querySelector('.ck-bar');
    bar.firstElementChild.style.width = (rows.length ? n / rows.length * 100 : 0) + '%';
    bar.setAttribute('aria-valuemax', rows.length); bar.setAttribute('aria-valuenow', n);
    el.querySelector('.ck-prog b').textContent = `${n} / ${rows.length}`;
    el.classList.toggle('ck-all', rows.length > 0 && n === rows.length);
    if(n < rows.length && single && over) over = false;
    el.classList.toggle('ck-over', single && over);
    list.querySelectorAll('.ck-row').forEach((row, k)=>{
      const on = ticked(rows[k].i), b = row.querySelector('.ck-tick');
      row.classList.toggle('done', on); row.classList.toggle('at', k === at && !over); b.setAttribute('aria-pressed', String(on));
    });
    el.querySelector('[data-ck-next]').textContent = over ? t('done') : t('ckRight');
    el.querySelector('[data-ck-back]').disabled = at === 0 && !over;
    if(scroll && !single) list.querySelectorAll('.ck-row')[at]?.scrollIntoView({block:'nearest', behavior:reducedMotion() ? 'auto' : 'smooth'});
  };
  const goTo = (k, dir = 1)=>{
    at = Math.max(0, Math.min(rows.length - 1, k)); paintTicks(true);
    const row = list.querySelectorAll('.ck-row')[at];
    if(single && row && !over && !reducedMotion()) row.animate([{opacity:0, translate:`${dir * (document.documentElement.dir === 'rtl' ? -1 : 1) * 26}px 0`}, {opacity:1, translate:'0 0'}], {duration:240, easing:'cubic-bezier(.2,.8,.2,1)'});
    if(!isPhoneLayout()) (single ? el.querySelector('[data-ck-next]') : row?.querySelector('.ck-tick'))?.focus({preventScroll:true});
  };
  const right = k=>{
    ticks[rows[k].i] = sig(rows[k].i); keepTicks(); haptic('light');
    const next = [...rows.keys()].map(x=>(x + k + 1) % rows.length).find(x=>!ticked(rows[x].i));
    if(next === undefined){ over = true; at = k; paintTicks(); return; }
    goTo(next);
  };
  const paint = ()=>{
    list.innerHTML = rows.length ? rows.map((r, n)=>`<div class="ck-row" role="row" style="--i:${Math.min(n, 12)}">
        <button type="button" class="ck-tick" data-ck-tick="${n}" aria-pressed="false" aria-label="${esc(t('ckTick'))}: ${esc(r.item || '')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>
        ${field(r.i, 'item', '', 'dir="auto" role="combobox" aria-label="' + esc(t('rrCkItem')) + '"')}
        ${field(r.i, 'qty', '', 'inputmode="decimal" dir="ltr" aria-label="' + esc(t('rrCkQty')) + '"')}
        ${field(r.i, 'unit', '', 'dir="auto" role="combobox" aria-label="' + esc(t('rrUnit')) + '"')}
        ${money ? field(r.i, 'cost', '', 'inputmode="decimal" dir="ltr" aria-label="' + esc(t('rrCkPrice')) + '"' + (o.locked?.(r.i) ? ' readonly tabindex="-1" title="' + esc(t('rrStableLocked')) + '"' : '')) + `<span class="ck-total" data-ck-total="${r.i}">${esc(total(r.i)) || '<i class="ck-blank">-</i>'}</span>` : ''}
      </div>`).join('') : `<p class="ck-empty">${esc(t('rrCkNoItem'))}</p>`;
    sum.innerHTML = o.foot(money ? undefined : 0) + (Object.keys(pending).some(k=>{ const [i, f] = k.split(':'); return changed(+i, f); }) ? `<em class="ck-count">${esc(t('ckChanged')(Object.keys(pending).filter(k=>{ const [i, f] = k.split(':'); return changed(+i, f); }).length))}</em>` : '');
  };
  paint(); paintTicks();
  // What the window says the receipt adds up to, with the changes not saved yet.
  const sumNow = ()=>o.sum() + rows.reduce((a, r)=>{
    if(!['item', 'qty', 'unit', 'cost'].some(k=>changed(r.i, k))) return a;
    const q = +val(r.i, 'qty'), c = +val(r.i, 'cost'); return a + (q > 0 && c > 0 ? q * c : 0) - (r.totalRaw || 0); }, 0);
  const paper = el.querySelector('#ckPaper');
  const paintMatch = ()=>{
    if(!paper) return;
    const v = numRead(paper.value), box = paper.parentElement, say = box.querySelector('p');
    box.classList.remove('good', 'off');
    if(!(v > 0)){ say.textContent = ''; return; }
    const d = Math.round((sumNow() - v) * 1000) / 1000;
    if(Math.abs(d) < (o.near || .5)){ box.classList.add('good'); say.textContent = t('ckMatch'); return; }
    box.classList.add('off');
    // A line that explains the difference by itself: typed twice, or a zero too many or too few.
    const lines = rows.map(r=>{ const q = +val(r.i, 'qty'), c = +val(r.i, 'cost'); return {name:String(val(r.i, 'item') || ''), n:changed(r.i, 'qty') || changed(r.i, 'cost') ? q * c : r.totalRaw || 0}; }).filter(x=>x.n > 0 && x.name);
    const near = (a, b)=>Math.abs(a - b) < (o.near || .5), only = f=>{ const hit = lines.filter(f); return hit.length === 1 ? hit[0].name : ''; };
    const extra = d > 0 && only(x=>near(x.n * .9, d)), short = d < 0 && only(x=>near(x.n * 9, -d)), whole = d > 0 && only(x=>near(x.n, d));
    say.textContent = t(d > 0 ? 'ckOver' : 'ckShort')(o.fmt(Math.abs(d))) + ' ' + (extra ? t('ckZeroExtra')(extra) : short ? t('ckZeroShort')(short) : whole ? t('ckWhole')(whole) : t('ckLook'));
  };
  if(paper) paper.oninput = ()=>{ rec.ckPaper = numRead(paper.value) || undefined; o.keep?.(); paintMatch(); };
  const mark = inp=>{ const [i, k] = inp.dataset.ck.split(':'); inp.classList.toggle('ck-changed', changed(+i, k)); paintSum(); const tt = list.querySelector(`[data-ck-total="${i}"]`); if(tt) tt.innerHTML = esc(total(+i)) || '<i class="ck-blank">-</i>'; };
  const paintSum = ()=>{ const n = Object.keys(pending).filter(k=>{ const [i, f] = k.split(':'); return changed(+i, f); }).length;
    sum.innerHTML = o.foot(money ? sumNow() : 0) + (n ? `<em class="ck-count">${esc(t('ckChanged')(n))}</em>` : ''); paintTicks(); paintMatch(); };
  paintSum();
  list.addEventListener('click', e=>{
    const b = e.target.closest('[data-ck-tick]'); if(!b) return;
    const k = +b.dataset.ckTick, i = rows[k].i;
    if(ticked(i)){ delete ticks[i]; keepTicks(); at = k; over = false; paintTicks(); } else right(k);
  });
  el.querySelector('[data-ck-next]').onclick = ()=>{ if(over){ el.querySelector('[data-ck-min]').click(); return; } if(rows.length) right(at); };
  el.querySelector('[data-ck-back]').onclick = ()=>{ if(over){ over = false; goTo(rows.length - 1, -1); } else goTo(at - 1, -1); };
  el.querySelector('[data-ck-one]').onchange = e=>{
    single = e.target.checked; el.classList.toggle('ck-single', single); dropClose();
    over = rows.length > 0 && rows.every(r=>ticked(r.i)); goTo(at); e.target.focus({preventScroll:true});
    setFeature('ckOne', single);
  };
  // The photo: a tap goes in close where you tapped, dragging moves it, another tap goes back.
  const pane = el.querySelector('[data-ck-photo]');
  if(pane) o.photo().then(url=>{
    if(!pane.isConnected) return;
    if(!url){ el.classList.remove('ck-has-photo'); pane.remove(); return; }
    const img = new Image(); img.alt = t('rpTitle'); img.draggable = false; img.src = url;
    pane.replaceChildren(img);
    let down = null;
    pane.onpointerdown = e=>{ down = {x:e.clientX, y:e.clientY, l:pane.scrollLeft, t:pane.scrollTop, moved:false}; if(e.pointerType === 'mouse') pane.setPointerCapture(e.pointerId); };
    pane.onpointermove = e=>{ if(!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if(Math.hypot(dx, dy) > 5) down.moved = true;
      if(e.pointerType === 'mouse' && down.moved){ pane.scrollLeft = down.l - dx; pane.scrollTop = down.t - dy; } };
    pane.onpointercancel = ()=>{ down = null; };
    pane.onpointerup = e=>{
      const tap = down && !down.moved; down = null; if(!tap) return;
      const r = img.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, p = pane.getBoundingClientRect();
      if(!pane.classList.toggle('near')) return;
      pane.scrollLeft = fx * img.offsetWidth - (e.clientX - p.left); pane.scrollTop = fy * img.offsetHeight - (e.clientY - p.top);
    };
  });
  // The list under an Item or Unit box.
  let drop = null;
  const dropClose = ()=>{ if(!drop) return; drop.el.remove(); drop.inp.setAttribute('aria-expanded', 'false'); drop = null; };
  const dropOpen = (inp, filter)=>{
    const [si, k] = inp.dataset.ck.split(':'), i = +si;
    const all = k === 'item' ? o.items(i).map(n=>({value:n, label:n})) : unitsFor(i);
    const q = filter ? inp.value.trim().toLowerCase() : '';
    const hit = (q ? all.filter(x=>x.label.toLowerCase().includes(q) || String(x.value).toLowerCase().includes(q)) : all).slice(0, 60);
    if(!drop || drop.inp !== inp){ dropClose(); const box = document.createElement('div'); box.className = 'ck-drop ck-drop-' + k; box.setAttribute('role', 'listbox'); el.appendChild(box); drop = {el:box, inp, hi:0, hit:[]}; }
    drop.hit = hit;
    const cur = String(val(i, k) ?? '');
    drop.hi = Math.max(0, filter ? 0 : hit.findIndex(x=>String(x.value) === cur));
    drop.el.innerHTML = hit.length ? hit.map((x, n)=>`<button type="button" tabindex="-1" class="ck-opt${n === drop.hi ? ' hi' : ''}${String(x.value) === cur ? ' on' : ''}" data-n="${n}" dir="auto"><span>${esc(x.label)}</span>${String(x.value) === cur ? ICON_CHECK : ''}</button>`).join('') : `<p class="ck-none">${esc(t('rrNoMatch'))}</p>`;
    inp.setAttribute('aria-expanded', 'true');
    const r = inp.getBoundingClientRect(), w = k === 'item' ? Math.max(r.width, 280) : r.width;
    drop.el.style.width = Math.min(w, innerWidth - 24) + 'px';
    const left = Math.max(12, Math.min(r.left, innerWidth - 12 - Math.min(w, innerWidth - 24))), h = drop.el.offsetHeight;
    const below = r.bottom + 6 + h <= innerHeight - 12;
    Object.assign(drop.el.style, {left:left + 'px', top:Math.max(12, below ? r.bottom + 6 : r.top - 6 - h) + 'px'});
    drop.el.querySelector('.hi')?.scrollIntoView({block:'nearest'});
  };
  const dropMove = step=>{ if(!drop?.hit.length) return; drop.hi = (drop.hi + step + drop.hit.length) % drop.hit.length;
    drop.el.querySelectorAll('.ck-opt').forEach((b, n)=>b.classList.toggle('hi', n === drop.hi)); drop.el.querySelector('.hi')?.scrollIntoView({block:'nearest'}); };
  const pick = n=>{
    if(!drop) return; const x = drop.hit[n]; if(!x) return;
    const inp = drop.inp, [si, k] = inp.dataset.ck.split(':'), i = +si;
    pending[i + ':' + k] = x.value;
    inp.value = x.label;
    if(k === 'item'){
      // Another item: its unit must be one of the new item's units.
      const units = unitsFor(i), u = val(i, 'unit');
      if(units.length && !units.some(v=>v.value === u)){ pending[i + ':unit'] = units[0].value; const ub = list.querySelector(`[data-ck="${i}:unit"]`); if(ub){ ub.value = units[0].label; mark(ub); } }
    }
    mark(inp); dropClose();
  };
  list.addEventListener('focusin', e=>{ const inp = e.target.closest('.ck-in'); if(!inp) return; if(inp.matches('.ck-item,.ck-unit')){ dropOpen(inp, false); requestAnimationFrame(()=>{ try{ inp.setSelectionRange(inp.value.length, inp.value.length); }catch(_){} }); } else dropClose(); });
  list.addEventListener('input', e=>{
    const inp = e.target.closest('.ck-in'); if(!inp) return;
    const [si, k] = inp.dataset.ck.split(':'), i = +si;
    if(k === 'item' || k === 'unit'){ dropOpen(inp, true); return; }
    const raw = rrDigits(inp.value);
    const v = raw === '' ? null : rrTextNum(raw);
    inp.classList.toggle('bad', raw !== '' && !(v > 0));
    if(raw === '' || v > 0) pending[i + ':' + k] = v;
    mark(inp);
  });
  list.addEventListener('keydown', e=>{
    const inp = e.target.closest('.ck-in'); if(!inp) return;
    if(drop && drop.inp === inp){
      if(e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)){ e.preventDefault(); dropMove(1); return; }
      if(e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)){ e.preventDefault(); dropMove(-1); return; }
      if(e.key === 'Enter'){ e.preventDefault(); pick(drop.hi); return; }
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); dropClose(); return; }
    } else if(e.key === 'Enter'){ e.preventDefault(); const all = [...list.querySelectorAll('.ck-in:not([readonly])')], n = all.indexOf(inp); if(all[n + 1]?.closest('.ck-row') === inp.closest('.ck-row')) all[n + 1].focus(); else right([...list.children].indexOf(inp.closest('.ck-row'))); }
  });
  list.addEventListener('focusout', e=>{
    const inp = e.target.closest('.ck-item,.ck-unit'); if(!inp) return;
    setTimeout(()=>{ if(drop?.inp === inp && drop.el.contains(document.activeElement)) return;
      if(drop?.inp === inp) dropClose();
      // Only a name from the list counts: anything else typed goes back to the chosen one.
      const [si, k] = inp.dataset.ck.split(':'); inp.value = shown(+si, k); }, 120);
  });
  el.addEventListener('pointerdown', e=>{ if(drop && !drop.el.contains(e.target) && e.target !== drop.inp) dropClose(); });
  el.addEventListener('click', e=>{ const b = e.target.closest('.ck-drop .ck-opt'); if(b){ const inp = drop?.inp; pick(+b.dataset.n); inp?.focus({preventScroll:true}); } });
  const keepChanges = ()=>{ CK_MEM[id] = {...pending}; };
  const clear = ()=>{ delete CK_MEM[id]; if(rec.ckPending){ delete rec.ckPending; o.keep?.(); } };
  let ending = false;
  el.querySelector('[data-ck-min]').onclick = ()=>{ keepChanges(); ending = true; close(); };
  el.querySelector('[data-ck-cancel]').onclick = ()=>{ pending = {}; clear(); ending = true; close(); };
  el.querySelector('[data-ck-draft]').onclick = ()=>{
    const real = Object.fromEntries(Object.entries(pending).filter(([k])=>{ const [i, f] = k.split(':'); return changed(+i, f); }));
    if(Object.keys(real).length){ rec.ckPending = real; CK_MEM[id] = real; } else clear();
    o.keep?.(); toast(t('ckDrafted')); ending = true; close();
  };
  el.querySelector('[data-ck-save]').onclick = ()=>{
    const bad = [...list.querySelectorAll('.ck-in.bad')];
    if(bad.length){ bad[0].focus(); toast(t('rrCkFix'), 'warn'); return; }
    const order = ['item', 'unit', 'qty', 'cost'];
    const keys = Object.keys(pending).filter(k=>{ const [i, f] = k.split(':'); return changed(+i, f); })
      .sort((a, b)=>order.indexOf(a.split(':')[1]) - order.indexOf(b.split(':')[1]));
    for(const k of keys){ const [i, f] = k.split(':'); o.set(+i, f, pending[k]); }
    pending = {}; clear(); ending = true; close();
    if(keys.length) toast(t('ckSaved')(keys.length), 'ok');
  };
  // Esc or a swipe down only puts the window away; the changes wait for it to open again.
  const gone = new MutationObserver(()=>{ if(!el.isConnected || el.classList.contains('out')){ gone.disconnect(); dropClose(); if(!ending) keepChanges(); o.closed?.(); } });
  gone.observe(el, {attributes:true, attributeFilter:['class']});
  gone.observe(document.body, {childList:true});
  addEventListener('resize', ()=>dropClose(), {once:true});
  requestAnimationFrame(()=>el.classList.add('ck-ready'));
  if(rows.length && !isPhoneLayout()) (single ? el.querySelector('[data-ck-next]') : list.querySelectorAll('.ck-tick')[at])?.focus({preventScroll:true});
  return {el, close, paint};
}
function rrCheckOpen(r){
  if(!r || r.status !== 'draft') return;
  const usd = r.currency === 'USD', cat = rr.data.catalog;
  const money = n=> n == null || Number.isNaN(n) ? '' : usd ? '$' + rrNum(n, 3) : rrNum(n, 3);
  const anchor = document.getElementById('rrCheck');
  ckOpen({anchor, money:true, near:usd ? .005 : .5, sum:()=>globalThis.RicottaReceipts.totals(r).total || 0,
    photo:r.paper ? async()=>{ if(!rr.paperUrl[r.id]) await rrPaperUrl(r.id, true); return rr.paperUrl[r.id] || ''; } : null, id:'rr:' + r.id, record:r, keep:rrKeep, fmt:money, unitLabel:rrUnitShow,
    unitsOf:name=>{ const item = rrItem(name); return item ? globalThis.RicottaReceipts.unitOptions(item).map(u=>({value:u.label, label:rrUnitShow(u.label)})) : []; },
    title:t('rrCkTitle'), meta:[r.supplier, r.invoice ? '#' + r.invoice : '', r.zone].filter(Boolean).join(' · '),
    rows:()=>r.lines.map((l, i)=>({l, i})).filter(({l})=>l.item || l.qty != null || l.cost != null).map(({l, i})=>{
      const total = globalThis.RicottaReceipts.lineTotal(l, r.currency);
      return {i, item:l.item, qty:l.qty != null && !Number.isNaN(l.qty) ? rrNum(l.qty, 3) : '', qtyRaw:l.qty, unit:l.unit ? rrUnitShow(l.unit) : '', unitValue:l.unit,
        cost:money(l.cost), costRaw:l.cost, total:total ? money(total) : '', totalRaw:total || 0};
    }),
    foot:now=>{ const c = globalThis.RicottaReceipts.totals(r);
      return `<span>${esc(t('rrTotal'))}</span><b>${esc(rrMoney(now ?? c.total, r.currency))}</b>${c.delivery ? `<small>${esc(t('rrPlusDelivery')(rrNum(c.items), rrNum(c.delivery)))}</small>` : usd && c.iqd ? `<small>= IQD ${esc(rrNum(c.iqd))}</small>` : ''}`; },
    items:()=>cat.items.map(x=>x.name),
    units:i=>{ const item = rrItem(r.lines[i]?.item); return item ? globalThis.RicottaReceipts.unitOptions(item).map(u=>({value:u.label, label:rrUnitShow(u.label)})) : []; },
    locked:i=>r.lines[i]?.stableCost != null,
    set:(i, key, v)=>{
      const l = r.lines[i]; if(!l || r.status !== 'draft' || (key === 'cost' && l.stableCost != null)) return;
      if(key === 'item'){
        if(v === l.item) return;
        l.item = v;
        const item = rrItem(v), lastLabels = Object.keys(rr.data.last || {}).filter(k=>k.startsWith(v + '|') && k.endsWith('|' + r.currency)).map(k=>k.slice(v.length + 1, k.lastIndexOf('|')));
        const opts = item ? globalThis.RicottaReceipts.unitOptions(item) : [];
        if(!opts.some(u=>u.label === l.unit)) l.unit = item ? globalThis.RicottaReceipts.defaultUnit(item, lastLabels) : '';
      } else if(key === 'unit') l.unit = v;
      else { l[key] = v; delete l[key + 'Text']; rrMathReset(l); }
      if(key === 'cost'){ delete l.stableCost; l.manualCost = true; }
      rrApplyStable(r,l); rrSaveSoon(r); rrRepaintKeep();
    }});
}

/* ---------- Phones: one question at a time (Rozh, 2026-12-15) ----------
   Receipts and Transfers on a phone ask one thing at a time: a line asks for its item first, and its
   amount (unit, price) only once the item is there. A finished line folds into one row (tap it to
   change it), and so do the storages or the receipt's details once they are answered. Enter still goes
   straight on to the next item, so many items go in quickly. Everything stays the same form underneath:
   the same boxes, the same saving; only what is shown changes. */
const rrQa = ()=>matchMedia('(max-width:699px)').matches;
/* The line (its number) that has the cursor right now, or -1. */
const rrQaTyping = ()=>{ const l = document.activeElement?.closest?.('.rr-line.qa-box'); return l ? +l.dataset.line : -1; };
const ICON_QA_EDIT = `<svg class="qa-edit" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>`;
/* The folded row: what it says, and a pencil at the end. */
function qaSum(inner, label){
  return `<button type="button" class="qa-sum" data-qa-open aria-label="${esc(label)}"><span class="qa-sum-in">${inner}</span>${ICON_QA_EDIT}</button>`;
}
/* Opens a folded box on tap and folds it again when you leave it, if it is finished.
   isDone(box) says whether it is; sum(box) gives the row's words again (they may have changed). */
function qaBind(root, isDone, sum){
  if(!root) return;
  root.querySelectorAll('.qa-box').forEach(box=>{
    box.querySelector(':scope > [data-qa-open]')?.addEventListener('click', ()=>{
      box.classList.add('open');
      const first = box.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), button.sel-btn');
      first?.focus({preventScroll:true});
      box.scrollIntoView({block:'nearest'});
    });
    // Its own row taking focus on a tap must not open it yet (the row would vanish under the finger).
    box.addEventListener('focusin', e=>{ if(box.classList.contains('done') && !e.target.closest('.qa-sum')) box.classList.add('open'); });
    box.addEventListener('focusout', e=>{
      if(e.relatedTarget && box.contains(e.relatedTarget)) return;
      setTimeout(()=>{
        // A list or menu of this box (they sit on the page, outside the box) keeps it open.
        if(!box.isConnected || box.contains(document.activeElement) || document.querySelector('.sel-pop, .sel-sheet:not(.out)')) return;
        const done = isDone(box);
        if(done){ const s = box.querySelector(':scope > [data-qa-open] .qa-sum-in'); if(s) s.innerHTML = sum(box); }
        box.classList.toggle('done', done);
        box.classList.remove('open');
      }, 0);
    });
  });
}

/* ---------- The receipt camera (Rozh's pick: round 4, option A, 2026-12-16) ----------
   The scan-corners button in the top bar opens the camera at once, dark like the iPhone camera. Where
   the iPhone lists PHOTO, VIDEO, PORTRAIT, it lists the receipt drafts: swipe (or tap) to the supplier,
   and the yellow label at the top says where the photo goes. When the paper is in sight it gets a
   yellow outline. The white shutter takes the photo; it flies to the thumbnail bottom left and a small
   pill says which draft got it. A draft that already has its photo carries a small tick, and taking
   another one asks first. With no drafts the shutter is off and says why. Where the live camera
   can't open (no permission, an old browser) the shutter opens the phone's own camera instead. */
const ICON_SCAN = `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/></svg>`;
const RC_X = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const RC_BOLT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>`;
const RC_PHOTOS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 15.5-4.8-4.8L6 19.5"/></svg>`;
const RC_TICK = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
/* The top-bar button: scan corners; a green line sweeps through it while a draft still needs its photo. */
/* The sweep follows the drafts once they are loaded (the top bar is drawn before them). */
function rcButtonSync(){
  const b = document.getElementById('rpCamera'); if(!b || !rr.data) return;
  b.classList.toggle('waiting', rr.data.receipts.some(r=>r.status === 'draft' && r.supplier && !r.paper));
}
function rcButtonHtml(){
  const waiting = !!rr.data?.receipts?.some(r=>r.status === 'draft' && r.supplier && !r.paper);
  return `<button type="button" id="rpCamera" class="${waiting ? 'waiting' : ''}" aria-label="${esc(t('rcTitle'))}" aria-haspopup="dialog">${ICON_SCAN}<span class="rc-sweep" aria-hidden="true"></span></button>`;
}
async function rrCameraMenu(event){ rcOpen(event?.currentTarget); }
let rcLiveRefresh = null;
async function rcOpen(btn){
  if(document.querySelector('.rc-cam')) return;
  const gen = rr.gen;
  const layer = document.createElement('div');
  layer.className = 'rc-cam';
  layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', t('rcTitle'));
  layer.innerHTML = `<div class="rc-top"><button type="button" class="rc-ic" data-rc-close aria-label="${esc(t('rcClose'))}">${RC_X}</button>
      <span class="rc-tag" aria-live="polite"></span>
      <button type="button" class="rc-ic" data-rc-torch aria-label="${esc(t('rcTorch'))}" aria-pressed="false" hidden>${RC_BOLT}</button><span class="rc-ic-space" aria-hidden="true"></span></div>
    <div class="rc-view"><video playsinline muted autoplay aria-hidden="true"></video>
      <svg class="rc-quad" aria-hidden="true"><polygon points=""></polygon></svg>
      <button type="button" class="cam-zoom" aria-label="${esc(t('camZoom'))}">1×</button>
      <div class="rc-msg" hidden></div><div class="rc-blink" aria-hidden="true"></div></div>
    <div class="rc-bottom"><div class="rc-modes" role="listbox" aria-label="${esc(t('rcModes'))}"><span class="rc-mode-wait">${esc(t('rcLoading'))}</span></div>
      <div class="rc-row"><button type="button" class="rc-thumb" data-rc-thumb aria-label="${esc(t('rpOpen'))}" disabled></button>
        <button type="button" class="rc-shutter" data-rc-shoot aria-label="${esc(t('rcShutter'))}" disabled><i></i></button>
        <button type="button" class="rc-lib" data-rc-lib disabled>${RC_PHOTOS}<span>${esc(t('rcUpload'))}</span></button></div></div>
    <div class="rc-pill" role="status" hidden></div>`;
  document.body.appendChild(layer);
  document.documentElement.classList.add('rc-open');
  requestAnimationFrame(()=>layer.classList.add('in'));
  const $ = s=>layer.querySelector(s);
  const video = $('video'), tag = $('.rc-tag'), modes = $('.rc-modes'), shoot = $('[data-rc-shoot]'), lib = $('[data-rc-lib]'), thumb = $('[data-rc-thumb]'), msg = $('.rc-msg'), pill = $('.rc-pill'), torch = $('[data-rc-torch]'), quad = $('.rc-quad');
  let stream = null, zoom = null, seen = null, seenAt = 0, whole = null, lastDraft = null, drafts = [], at = 0, busy = false, closed = false, scanTimer = 0, pillTimer = 0, lastUrl = '', asking = null;
  const opener = btn || document.getElementById('rpCamera');
  function close(){
    if(closed) return; closed = true;
    rcLiveRefresh = null;
    clearTimeout(scanTimer); clearTimeout(pillTimer);
    zoom?.stop(); zoom = null; if(stream) camClose(); stream = null;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVis);
    layer.classList.remove('in'); layer.classList.add('out');
    document.documentElement.classList.remove('rc-open');
    setTimeout(()=>{ layer.remove(); if(lastUrl) URL.revokeObjectURL(lastUrl); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
    if(opener?.isConnected) opener.focus({preventScroll:true});
  }
  function onKey(e){
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); const peek = layer.querySelector('.rc-peek'); if(peek) peek.click(); else if(asking) asking(false); else close(); return; }
    if(e.target.closest?.('.rc-modes') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')){
      e.preventDefault(); const rtl = document.documentElement.dir === 'rtl';
      pick(at + ((e.key === 'ArrowRight') !== rtl ? 1 : -1), true);
    }
    if(e.key === 'Tab'){ // focus stays inside the camera
      const f = [...layer.querySelectorAll('button:not([disabled]):not([hidden])')]; if(!f.length) return;
      const i = f.indexOf(document.activeElement);
      if(e.shiftKey && i <= 0){ e.preventDefault(); f[f.length - 1].focus(); }
      else if(!e.shiftKey && i === f.length - 1){ e.preventDefault(); f[0].focus(); }
    }
  }
  document.addEventListener('keydown', onKey, true);
  $('[data-rc-close]').onclick = close;
  // The label: where the photo goes.
  // The name is in the strip above the shutter; the top only adds the invoice number (Rozh, 2026-12-16: shown twice).
  const label = d=> d && d.invoice ? '#' + d.invoice : '';
  function paint(){
    const d = drafts[at];
    tag.textContent = label(d); tag.hidden = !label(d);
    shoot.disabled = !drafts.length || busy; lib.disabled = !drafts.length || busy;
    modes.querySelectorAll('[data-rc-mode]').forEach((m, i)=>{ m.classList.toggle('on', i === at); m.setAttribute('aria-selected', String(i === at)); });
  }
  function pick(i, scroll){
    if(!drafts.length) return;
    at = Math.max(0, Math.min(drafts.length - 1, i));
    paint();
    const m = modes.querySelectorAll('[data-rc-mode]')[at];
    if(scroll && m){ m.scrollIntoView({inline:'center', block:'nearest', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); m.focus({preventScroll:true}); }
  }
  function drawModes(){
    if(!drafts.length){
      modes.innerHTML = `<span class="rc-mode-wait">${esc(t('rcNoDraftsMode'))}</span>`;
      msg.innerHTML = `<b>${esc(t('rcNoDrafts'))}</b><span>${esc(t('rcNoDraftsHint'))}</span>`; msg.hidden = false;
      paint(); return;
    }
    modes.innerHTML = drafts.map((d, i)=>`<button type="button" role="option" class="rc-mode" data-rc-mode="${i}" aria-selected="false" dir="auto">${d.paperAt ? `<span class="rc-mode-tick" aria-hidden="true">${RC_TICK}</span>` : ''}${esc(d.supplier)}</button>`).join('');
    modes.querySelectorAll('[data-rc-mode]').forEach(m=>m.onclick = ()=>pick(+m.dataset.rcMode, true));
    // Swiping: the name nearest the middle is the one picked.
    let t0 = 0;
    modes.onscroll = ()=>{ clearTimeout(t0); t0 = setTimeout(()=>{
      const mid = modes.getBoundingClientRect().left + modes.clientWidth / 2;
      let best = at, dist = Infinity;
      modes.querySelectorAll('[data-rc-mode]').forEach((m, i)=>{ const r = m.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if(d < dist){ dist = d; best = i; } });
      if(best !== at){ at = best; paint(); haptic?.('light'); }
    }, 90); };
    paint();
    requestAnimationFrame(()=>modes.querySelectorAll('[data-rc-mode]')[at]?.scrollIntoView({inline:'center', block:'nearest'}));
  }
  async function loadDrafts(refresh = false){
    const res = await api('receipt-papers/drafts', {quiet:true});
    if(closed || gen !== rr.gen) return;
    if(!res.ok || !Array.isArray(res.data?.drafts)){ modes.innerHTML = `<span class="rc-mode-wait">${esc(t('loadFailed'))}</span>`; return; }
    const was = refresh ? drafts[at]?.id : null, before = drafts.map(d=>d.id + (d.paperAt ? '+' : '')).join();
    drafts = res.data.drafts.filter(d=>d && d.id && d.supplier);
    // A refresh keeps the supplier you are on; nothing is redrawn when nothing changed.
    if(refresh && before === drafts.map(d=>d.id + (d.paperAt ? '+' : '')).join()) return;
    const kept = was ? drafts.findIndex(d=>d.id === was) : -1;
    // The draft open on this device first, else the first one still without its photo.
    const open = drafts.findIndex(d=>d.id === rr.id);
    at = kept >= 0 ? kept : open >= 0 ? open : Math.max(0, drafts.findIndex(d=>!d.paperAt));
    drawModes();
  }
  // New suppliers show up while the camera is open: on every receipts change, and when the app comes back.
  let refreshTimer = 0;
  rcLiveRefresh = ()=>{ if(closed){ rcLiveRefresh = null; return; } clearTimeout(refreshTimer); refreshTimer = setTimeout(()=>{ if(!closed && !busy) loadDrafts(true); }, 300); };
  // The live camera, or (where it can't open) the phone's own camera through the shutter.
  async function startCamera(){
    try{
      if(!navigator.mediaDevices?.getUserMedia) throw new Error('none');
      layer.classList.add('starting');
      const opened = await camOpen();
      if(closed){ camClose(); return; }
      stream = opened;
      zoom ||= camZoom(layer, layer.querySelector('.rc-view'), video, layer.querySelector('.cam-zoom'));
      video.addEventListener('playing', ()=>layer.classList.remove('starting'), {once:true});
      await camShow(video, stream);
      setTimeout(()=>{ if(!closed && stream && !video.videoWidth){ video.srcObject = null; camShow(video, stream); } }, 1500);
      const track = stream.getVideoTracks()[0];
      if(track?.getCapabilities?.().torch){ torch.hidden = false; layer.querySelector('.rc-ic-space').hidden = true; }
      clearTimeout(scanTimer); findPaper();
      if(drafts.length) msg.hidden = true;
    }catch(_){
      stream = null; layer.classList.remove('starting'); layer.classList.add('no-live');
      if(!drafts.length) return;
      msg.innerHTML = `<span>${esc(t('rcNoCamera'))}</span>`; msg.hidden = false;
    }
  }
  torch.onclick = async ()=>{
    const track = stream?.getVideoTracks()[0]; if(!track) return;
    const on = torch.getAttribute('aria-pressed') !== 'true';
    try{ await track.applyConstraints({advanced:[{torch:on}]}); torch.setAttribute('aria-pressed', String(on)); }catch(_){}
  };
  function onVis(){ if(document.hidden) clearTimeout(scanTimer); else if(!closed){ loadDrafts(true); if(layer.classList.contains('no-live')) return; if(stream && camLive(stream)){ video.play().catch(()=>{}); findPaper(); } else { stream = null; camEnd(); startCamera(); } } }
  document.addEventListener('visibilitychange', onVis);
  // Finding the paper (camera.js): its outline follows the receipt while you aim, and the photo is cut to it.
  const shape = quad.querySelector('polygon');
  function findPaper(){
    clearTimeout(scanTimer);
    if(closed || document.hidden || !stream) return;
    const t0 = performance.now();
    if(video.videoWidth && zoom && !busy){
      const area = zoom.area(), c = findPaper.cv ||= document.createElement('canvas'), k = 420 / Math.max(area.w, area.h);
      c.width = Math.round(area.w * k); c.height = Math.round(area.h * k);
      c.getContext('2d', {willReadFrequently:true}).drawImage(video, area.x, area.y, area.w, area.h, 0, 0, c.width, c.height);
      const got = paperCorners(c, c.width, c.height, 210);
      if(got){
        const now = got.map(([x, y])=>[x / c.width, y / c.height]);
        // Small shakes are smoothed out; a real move is followed at once.
        const near = seen && now.every((p, i)=>Math.hypot(p[0] - seen[i][0], p[1] - seen[i][1]) < .05);
        seen = near ? now.map((p, i)=>[seen[i][0] * .45 + p[0] * .55, seen[i][1] * .45 + p[1] * .55]) : now; seenAt = Date.now();
        const vr = {w:video.offsetWidth, h:video.offsetHeight}, s = Math.max(vr.w / video.videoWidth, vr.h / video.videoHeight), W = video.videoWidth * s, H = video.videoHeight * s;
        shape.setAttribute('points', seen.map(([x, y])=>`${((vr.w - W) / 2 + x * W).toFixed(1)},${((vr.h - H) / 2 + y * H).toFixed(1)}`).join(' '));
      }else if(Date.now() - seenAt > 700) seen = null;
      if(quad.classList.contains('on') !== !!seen){ quad.classList.toggle('on', !!seen); if(seen) haptic?.('light'); }
    }
    scanTimer = setTimeout(findPaper, Math.max(140, (performance.now() - t0) * 3));
  }
  // The photo: what the camera shows (zoomed in too), as big as it gives.
  async function frameJpeg(){
    const c = document.createElement('canvas'), a = zoom ? zoom.area() : {x:0, y:0, w:video.videoWidth, h:video.videoHeight};
    c.width = Math.round(a.w); c.height = Math.round(a.h);
    c.getContext('2d').drawImage(video, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
    return new Promise(done=>c.toBlob(done, 'image/jpeg', .94));
  }
  // Only the receipt goes up; the table around it is cut away. The photo as taken stays here for "Use the whole photo".
  async function onlyReceipt(photo, hint = null){
    try{ const r = await paperCut(photo, {hint}); whole = r.cut ? photo : null; return r.blob; }
    catch(e){ console.warn('receipt cut failed', e); whole = null; return tpJpeg(photo, 2000, .84).catch(()=>null); }
  }
  const toB64 = blob=>new Promise(done=>{ const fr = new FileReader(); fr.onload = ()=>done(String(fr.result).split(',')[1] || null); fr.onerror = ()=>done(null); fr.readAsDataURL(blob); });
  function say(html, warn){
    clearTimeout(pillTimer);
    pill.innerHTML = html; pill.classList.toggle('warn', !!warn); pill.hidden = false;
    requestAnimationFrame(()=>pill.classList.add('in'));
    if(!warn) pillTimer = setTimeout(()=>{ pill.classList.remove('in'); setTimeout(()=>{ if(!pill.classList.contains('in')) pill.hidden = true; }, 260); }, 2200);
  }
  // A draft that already has its photo: the yellow pill asks before the new one replaces it.
  function askReplace(d){
    return new Promise(done=>{
      say(`<b dir="auto">${esc(t('rcReplace')(d.supplier))}</b><span class="rc-pill-acts"><button type="button" data-rc-no>${esc(t('cancel'))}</button><button type="button" data-rc-yes>${esc(t('rcReplaceBtn'))}</button></span>`, true);
      asking = ok=>{ asking = null; pill.classList.remove('in'); setTimeout(()=>{ pill.hidden = true; }, 220); done(ok); };
      pill.querySelector('[data-rc-yes]').onclick = ()=>asking?.(true);
      pill.querySelector('[data-rc-no]').onclick = ()=>asking?.(false);
      pill.querySelector('[data-rc-yes]').focus({preventScroll:true});
    });
  }
  async function send(d, blob, sure = false){
    if(!sure && d.paperAt && !await askReplace(d)) return;
    if(closed || gen !== rr.gen) return;
    const photo = await toB64(blob); if(!photo){ toast(t('rpFailed'), 'error'); return; }
    const post = ()=>api('receipts/' + d.id + '/paper', {method:'POST', body:{photo, target:{supplier:d.supplier, invoice:d.invoice, paperAt:d.paperAt}}});
    let res = await post();
    if(gen !== rr.gen) return;
    if(res.data?.error === 'changed_elsewhere') res = await post();
    if(gen !== rr.gen) return;
    if(!res.ok){ toast(t([404,409].includes(res.status) ? 'rpChanged' : 'rpFailed'), 'error'); return; }
    lastDraft = d;
    d.paperAt = res.data?.paperAt || new Date().toISOString();
    const r = rrFind(d.id);
    if(r?.status === 'draft' && rrSyncPaper(r, res.data)){ rrKeep(); if(rr.id === d.id && !closed) rrPaperRepaint(); }
    haptic('success');
    if(closed){ toast(t('rcAddedTo')(d.supplier), 'ok'); return; }
    // The tick on its name, and the pill.
    const m = modes.querySelector(`[data-rc-mode="${drafts.indexOf(d)}"]`);
    if(m && !m.querySelector('.rc-mode-tick')) m.insertAdjacentHTML('afterbegin', `<span class="rc-mode-tick" aria-hidden="true">${RC_TICK}</span>`);
    say(`<span class="rc-pill-tick" aria-hidden="true">${RC_TICK}</span><span dir="auto">${esc(t('rcAddedTo')(d.supplier))}</span>`);
  }
  // The photo shrinks into the thumbnail, like on the iPhone.
  function fly(url){
    if(lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = url;
    thumb.innerHTML = `<img src="${url}" alt="">`; thumb.disabled = false;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = layer.querySelector('.rc-view').getBoundingClientRect(), to = thumb.getBoundingClientRect();
    const f = document.createElement('img'); f.className = 'rc-fly'; f.src = url; f.alt = '';
    Object.assign(f.style, {left:from.left + 'px', top:from.top + 'px', width:from.width + 'px', height:from.height + 'px'});
    layer.appendChild(f);
    f.animate([{transform:'none', borderRadius:'0px'}, {transform:`translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`, borderRadius:'60px'}],
      {duration:420, easing:'cubic-bezier(.32,.72,0,1)', fill:'forwards'}).finished.then(()=>f.remove(), ()=>f.remove());
  }
  shoot.onclick = async ()=>{
    const d = drafts[at]; if(!d || busy) return;
    if(!stream || !video.videoWidth){ return fromFile(d, true); }
    busy = true; paint();
    try{
      const blink = layer.querySelector('.rc-blink'); blink.classList.remove('go'); void blink.offsetWidth; blink.classList.add('go');
      haptic('medium');
      const hint = seen && Date.now() - seenAt < 500 ? seen : null, photo = await frameJpeg();
      const blob = photo && await onlyReceipt(photo, hint); if(!blob || closed){ if(!blob) toast(t('rpFailed'), 'error'); return; }
      fly(URL.createObjectURL(blob));
      await send(d, blob);
    } finally { busy = false; if(!closed) paint(); }
  };
  // From Photos (or the phone's own camera when the live one can't open).
  async function fromFile(d, camera){
    if(busy) return;
    busy = true; paint();
    try{
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
      if(camera) input.setAttribute('capture', 'environment');
      const file = await new Promise(done=>{ input.onchange = ()=>done(input.files?.[0] || null); input.oncancel = ()=>done(null); input.click(); });
      if(!file || closed) return;
      const blob = await onlyReceipt(file);
      if(!blob){ toast(t('rpFailed'), 'error'); return; }
      fly(URL.createObjectURL(blob));
      await send(d, blob);
    } finally { busy = false; if(!closed) paint(); }
  }
  lib.onclick = ()=>{ const d = drafts[at]; if(d) fromFile(d, false); };
  // The last photo, big, on top of the camera; a tap (or Esc) puts it away.
  thumb.onclick = ()=>{
    if(!lastUrl || layer.querySelector('.rc-peek')) return;
    const v = document.createElement('div'); v.className = 'rc-peek';
    v.innerHTML = `<button type="button" class="rc-peek-img" aria-label="${esc(t('done'))}"><img src="${lastUrl}" alt="${esc(t('rpTitle'))}"></button>${whole && lastDraft ? `<button type="button" class="rc-peek-whole">${esc(t('rcWhole'))}</button>` : ''}`;
    const away = ()=>{ v.remove(); thumb.focus({preventScroll:true}); };
    v.onclick = away;
    const back = v.querySelector('.rc-peek-whole');
    if(back) back.onclick = async e=>{
      e.stopPropagation(); if(busy) return;
      const photo = whole, d = lastDraft; busy = true; paint(); away();
      try{ const blob = await tpJpeg(photo, 2000, .84); whole = null; fly(URL.createObjectURL(blob)); await send(d, blob, true); }
      catch{ toast(t('rpFailed'), 'error'); } finally{ busy = false; if(!closed) paint(); }
    };
    layer.appendChild(v); v.querySelector('button').focus({preventScroll:true});
  };
  $('[data-rc-close]').focus({preventScroll:true});
  await Promise.all([loadDrafts(), startCamera()]);
  if(!closed && !drafts.length) msg.hidden = false;
}

/* ---------- Phones: a new receipt one question per screen (Rozh's pick, version 1, 2026-12-16) ----------
   Photo, supplier, invoice number, items, extras, then a check that looks like the receipt and Send.
   Each answer becomes a small chip above the question (tap it to go back to just that), picking a
   supplier brings their zone and currency from last time, and the items keep today's item cards. The
   boxes are the form's own (same ids), so saving, checks and keys work exactly as on the full form. */
// The receipt's settings (zone, IQD or USD, delivery fee, Calculate unit cost) come before the items,
// so prices are typed in the right currency and way (Rozh, 2026-12-16).
const RS_STEPS = ['photo', 'supplier', 'invoice', 'extras', 'items', 'review'];
const RS_I = name=> RS_STEPS.indexOf(name);
const rrStepsOn = ()=> rrQa();
const RS_CAM = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/></svg>`;
const RS_GAL = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/></svg>`;
const RS_BACK = `<svg width="11" height="18" viewBox="0 0 12 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg>`;
const RS_X = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
/* Where a receipt opens: a new one at the photo, a started one at the first thing it still needs. */
function rrStepStart(r){
  if(!r.supplier && !r.paper && !r.lines.some(l=>l.item)) return 0;
  if(!r.supplier) return RS_I('supplier');
  if(!r.lines.some(l=>l.item)) return RS_I('extras');
  if(r.lines.some(l=>l.item && !rrQaDone(l))) return RS_I('items');
  return RS_I('review');
}
function rrStepNow(r){
  if(rr.stepFor !== r.id){ rr.stepFor = r.id; rr.step = rrStepStart(r); rr.stepDir = 0; }
  return Math.max(0, Math.min(RS_STEPS.length - 1, rr.step || 0));
}
function rrStepGo(n){
  const r = rrFind(rr.id); if(!r) return;
  const from = rrStepNow(r);
  rr.step = Math.max(0, Math.min(RS_STEPS.length - 1, n)); rr.stepDir = rr.step > from ? 1 : rr.step < from ? -1 : 0;
  rrSaveSoon(r);
  render(); scrollBox().scrollTo({top:0});
}
/* Suppliers: the ones used most on this device's receipts first, then the rest by name. */
function rrSupOrder(cat){
  const n = {}; for(const x of rr.data.receipts) if(x.supplier) n[x.supplier] = (n[x.supplier] || 0) + 1;
  return [...cat.suppliers].sort((a, b)=>(n[b] || 0) - (n[a] || 0) || a.localeCompare(b));
}
/* What we know about a supplier from their last receipt: zone, currency, when. */
const rrSupLast = (name, notId)=> rr.data.receipts.filter(x=>x.supplier === name && x.id !== notId && x.status !== 'draft').sort((a, b)=>Date.parse(b.sentAt || b.createdAt) - Date.parse(a.sentAt || a.createdAt))[0] || null;
function rrStepsPage(r, P){
  const step = rrStepNow(r), name = RS_STEPS[step], cat = rr.data.catalog, usd = r.currency === 'USD';
  const lineDone = r.lines.some(l=>rrQaDone(l));
  // The answers so far, as chips.
  const chips = RS_STEPS.slice(0, step).map((n, i)=>{
    const v = n === 'photo' ? t(r.paper ? 'rsPhotoAdded' : 'rsPhotoSkipped') : n === 'supplier' ? r.supplier : n === 'invoice' ? (r.invoice ? '#' + r.invoice : t('rsNoInvoice')) : n === 'items' ? t('rrItemCount')(r.lines.filter(l=>l.item).length) : n === 'extras' ? [r.zone, r.currency, r.math ? t('rrMathOn') : ''].filter(Boolean).join(' · ') : '';
    return v ? `<button type="button" class="rs-chip" data-rs-to="${i}" dir="auto">${esc(v)}</button>` : '';
  }).join('');
  const next = (label, on = true, extra = '')=>`<button type="button" class="btn btn-primary rs-next" data-rs-next ${on ? '' : 'disabled'} ${extra}>${esc(label)}</button>`;
  let q = '';
  if(name === 'photo'){
    const url = r.paper ? rr.paperUrl[r.id] : null;
    if(r.paper && !url) rrPaperUrl(r.id);
    q = `<h2 class="rs-h">${esc(t('rsPhotoQ'))}</h2><p class="rs-s">${esc(t('rsPhotoS'))}</p>
      ${r.paper ? `<button type="button" class="rs-photo has" data-rp-open="${esc(r.id)}" aria-label="${esc(t('rpOpen'))}">${url ? `<img src="${esc(url)}" alt="">` : '<span class="rp-wait"></span>'}</button>`
        : `<button type="button" class="rs-photo" data-rs-shoot><i class="rs-vf" aria-hidden="true"></i><span class="rs-ring">${RS_CAM}</span><b>${esc(t('rsTake'))}</b><small>${esc(t('rsTakeS'))}</small></button>`}
      <button type="button" class="rs-pickbtn" data-rs-pick>${RS_GAL}<span>${esc(t(r.paper ? 'rsRetake' : 'rsPick'))}</span></button>
      <div class="rs-go">${r.paper ? next(t('rsContinue')) : `<button type="button" class="btn rs-skip" data-rs-next>${esc(t('rsSkip'))}</button>`}</div>`;
  } else if(name === 'supplier'){
    q = `<h2 class="rs-h">${esc(t('rsSupQ'))}</h2><p class="rs-s">${esc(t('rsSupS'))}</p>
      <input id="rrSupQ" class="rr-input rs-search" type="search" autocomplete="off" spellcheck="false" dir="auto" placeholder="${esc(t('rrSearchSupplier'))}" aria-label="${esc(t('rrSearchSupplier'))}">
      <div class="rs-sups" data-rs-sups></div>`;
  } else if(name === 'invoice'){
    q = `<h2 class="rs-h">${esc(t('rsInvQ'))}</h2><p class="rs-s">${esc(t('rsInvS')(r.supplier || ''))}</p>
      <label class="rs-inv-box"><span aria-hidden="true">#</span><input id="rrInvoice" class="rr-input rr-n rs-big" inputmode="numeric" autocomplete="off" maxlength="30" value="${esc(r.invoice || '')}" placeholder="0000" aria-label="${esc(t('rrInvoice'))}"></label>
      <div class="rs-go"><button type="button" class="btn rs-skip" data-rs-noinv>${esc(t('rsNoNumber'))}</button>${next(t('rsNext'), !!r.invoice, 'data-rs-inv-next')}</div>`;
  } else if(name === 'items'){
    q = `<h2 class="rs-h">${esc(t('rsItemsQ'))}</h2><p class="rs-s">${esc(t('rsItemsS'))}</p>
      <div class="rs-items">${P.lines}</div>
      <div class="rs-go rs-stick">${next(lineDone ? t('rsItemsDone')(rrMoney(P.c.total, r.currency)) : t('rsItemsNeed'), lineDone, 'data-rs-items-next')}</div>`;
  } else if(name === 'extras'){
    q = `<h2 class="rs-h">${esc(t('rsExtrasQ'))}</h2><p class="rs-s">${esc(t('rsExtrasS'))}</p>
      <div class="rs-extras">${P.zone}${P.currency}${P.delivery}${P.money}${P.math}${rrStableField(r)}</div>
      <div class="rs-go">${next(t('rsExtrasNext'), true, 'data-rs-extras-next')}</div>`;
  } else {
    const c = P.c;
    const rows = r.lines.map((l, i)=>{ if(!l.item) return ''; const v = globalThis.RicottaReceipts.lineTotal(l, r.currency);
      return `<div class="rs-line"><button type="button" class="rs-cell rs-cell-n" data-rs-edit="${i}:Item" dir="auto">${esc(l.item)}</button><button type="button" class="rs-cell rs-cell-q" data-rs-edit="${i}:Qty">${rrAmountHtml(l.qty, l.unit)}</button><button type="button" class="rs-cell rs-cell-v" data-rs-edit="${i}:Cost"><b>${v ? esc(rrNum(v, r.currency === 'USD' ? 2 : 0)) : ''}</b><small>× ${esc(rrNum(l.cost, 3))}</small></button></div>`; }).join('');
    q = `<h2 class="rs-h">${esc(t('rsReviewQ'))}</h2><p class="rs-s">${esc(t('rsReviewS'))}</p>
      <div class="rs-slip">
        <button type="button" class="rs-slip-row rs-slip-top" data-rs-to="${RS_I('supplier')}"><b dir="auto">${esc(r.supplier || t('rrNoSupplier'))}</b><span>${esc(r.invoice ? '#' + r.invoice : t('rsNoInvoice'))}</span></button>
        <button type="button" class="rs-slip-row" data-rs-to="${RS_I('extras')}"><span>${esc(t('rrZone'))}</span><b dir="auto">${esc(r.zone || '')}</b></button>
        ${r.math ? `<button type="button" class="rs-slip-row" data-rs-to="${RS_I('extras')}"><span>${esc(t('rrMath'))}</span>${rrMathTag(r)}</button>` : ''}
        <hr>${rows || `<p class="rs-s">${esc(t('rsItemsNeed'))}</p>`}
        ${c.delivery ? `<div class="rs-slip-row"><span>${esc(t('rrDelivery'))}</span><b>${esc(rrMoney(c.delivery, r.currency))}</b></div>` : ''}
        <hr><div class="rs-slip-row rs-slip-total">${P.total}</div>
      </div>
      <div class="rs-go">${P.send}</div>
      ${rrRicoBar(rr.data.helper, rr.copyAt)}`;
  }
  const dir = rr.stepDir > 0 ? ' rs-in' : rr.stepDir < 0 ? ' rs-in back' : '';
  rr.stepDir = 0;
  return `<div class="rr-page rr-edit rr-steps" data-step="${name}">
    <div class="rs-bar">
      ${step ? `<button type="button" class="rs-ib" data-rs-back aria-label="${esc(t('rsBack'))}">${RS_BACK}</button>` : `<button type="button" class="rs-ib" id="rrBack" aria-label="${esc(t('rrBack'))}">${RS_X}</button>`}
      <div class="rs-prog" role="progressbar" aria-label="${esc(t('rsStepOf')(step + 1, RS_STEPS.length))}" aria-valuemin="1" aria-valuemax="${RS_STEPS.length}" aria-valuenow="${step + 1}"><i style="width:${(step + 1) / RS_STEPS.length * 100}%"></i></div>
      ${step ? `<button type="button" class="rs-ib" id="rrBack" aria-label="${esc(t('rrBack'))}">${RS_X}</button>` : '<span class="rs-ib-space" aria-hidden="true"></span>'}
    </div>
    ${chips ? `<div class="rs-chips">${chips}</div>` : ''}
    <div class="rs-q${dir}">${q}</div>
  </div>`;
}
function attachReceiptSteps(){
  const r = rrFind(rr.id), page = document.querySelector('.rr-steps'); if(!r || !page) return;
  const step = rrStepNow(r), name = RS_STEPS[step], cat = rr.data.catalog;
  page.querySelectorAll('[data-rs-to]').forEach(b=>b.onclick = ()=>rrStepGo(+b.dataset.rsTo));
  page.querySelector('[data-rs-back]')?.addEventListener('click', ()=>rrStepGo(step - 1));
  page.querySelectorAll('[data-rs-next]').forEach(b=>b.onclick = ()=>rrStepGo(step + 1));
  const focus = el=>{ if(el && !matchMedia('(pointer: coarse)').matches || el && rr.stepFocus){ el.focus({preventScroll:true}); } rr.stepFocus = false; };
  if(name === 'photo'){
    const take = async camera=>{
      const expectedPaperAt = r.paperAt ?? null;
      const photo = await rrPaperFile(camera);
      if(!photo || rrFind(r.id) !== r) return;
      if(await rrPaperPut(r, {photo, expectedPaperAt})){ toast(t('rpAdded'), 'ok'); if(rr.id === r.id && RS_STEPS[rrStepNow(r)] === 'photo') rrStepGo(RS_I('supplier')); }
    };
    page.querySelector('[data-rs-shoot]')?.addEventListener('click', e=>withBusy(e.currentTarget, ()=>take(true)));
    page.querySelector('[data-rs-pick]')?.addEventListener('click', e=>withBusy(e.currentTarget, ()=>take(false)));
    page.querySelectorAll('[data-rp-open]').forEach(b=>b.onclick = ()=>rpViewer(rr.paperUrl[r.id], b));
  }
  if(name === 'supplier'){
    const box = page.querySelector('[data-rs-sups]'), input = page.querySelector('#rrSupQ'), all = rrSupOrder(cat);
    // Every supplier is here (Rozh, 2026-12-16): the usual ones first, then all of them A to Z.
    // What we know from each supplier's last receipt is worked out once, so typing stays quick.
    const lastOf = new Map(); for(const x of rr.data.receipts) if(x.supplier && x.id !== r.id && x.status !== 'draft'){ const p = lastOf.get(x.supplier); if(!p || Date.parse(x.sentAt || x.createdAt) > Date.parse(p.sentAt || p.createdAt)) lastOf.set(x.supplier, x); }
    const usual = all.filter(n=>lastOf.has(n)).slice(0, 6), az = [...cat.suppliers].sort((a, b)=>a.localeCompare(b));
    const row = n=>{
      const last = lastOf.get(n);
      const meta = last ? [last.zone, last.currency, rrWhen(last.sentAt || last.createdAt)].filter(Boolean).join(' · ') : '';
      return `<button type="button" class="rs-sup${n === r.supplier ? ' on' : ''}" data-rs-sup="${esc(n)}" role="listitem"><span class="rs-av" aria-hidden="true">${esc(n.trim().split(/\s+/).map(w=>[...w][0] || '').join('').slice(0, 2).toUpperCase())}</span><span class="rs-sup-t"><b dir="auto">${esc(n)}</b>${meta ? `<small dir="auto">${esc(meta)}</small>` : ''}</span>${n === r.supplier ? ICON_CHECK : ''}</button>`;
    };
    const group = (title, names)=> names.length ? `<div class="rs-group">${title ? `<h3 class="rs-gh">${esc(title)}</h3>` : ''}<div class="rs-list" role="list">${names.map(row).join('')}</div></div>` : '';
    const paint = ()=>{
      const qv = foldText(input.value.trim());
      const hits = qv ? az.filter(n=>foldText(n).includes(qv)) : null;
      box.innerHTML = hits ? (hits.length ? group('', hits) : `<p class="rs-s">${esc(t('rsNoSup'))}</p>`)
        : group(t('rsSupUsual'), usual) + group(t('rsSupAll')(az.length), az);
      box.querySelectorAll('[data-rs-sup]').forEach(b=>b.onclick = ()=>pick(b.dataset.rsSup));
    };
    const pick = v=>{
      if(v !== r.supplier){
        r.supplier = v; delete r.stableOn;
        // Their zone and currency from last time (both can still be changed under Extras).
        const last = rrSupLast(v, r.id);
        if(last){
          if(cat.zones.includes(last.zone)) r.zone = last.zone;
          if(last.currency && last.currency !== r.currency && !r.lines.some(l=>l.cost != null || l.mathText) && !r.delivery){ r.currency = last.currency; if(r.currency !== 'USD'){ r.rate = null; delete r.rateText; } }
        }
      }
      rrRefreshStable(r);
      rr.stepFocus = true; rrStepGo(step + 1);
    };
    input.oninput = paint;
    input.addEventListener('keydown', e=>{ if(e.key === 'Enter' && !e.isComposing){ e.preventDefault(); const f = box.querySelector('[data-rs-sup]'); if(f) pick(f.dataset.rsSup); } });
    paint(); focus(input);
  }
  if(name === 'invoice'){
    const inv = page.querySelector('#rrInvoice'), nb = page.querySelector('[data-rs-inv-next]');
    inv.addEventListener('input', ()=>{ nb.disabled = !inv.value; });
    inv.addEventListener('keydown', e=>{ if(e.key === 'Enter' && !e.isComposing && inv.value){ e.preventDefault(); e.stopImmediatePropagation(); rr.stepFocus = true; rrStepGo(step + 1); } }, true);
    page.querySelector('[data-rs-noinv]').onclick = ()=>{ r.invoice = ''; rrStepGo(step + 1); };
    rr.stepFocus = true; focus(inv); inv.select?.();
  }
  page.querySelector('[data-rs-extras-next]')?.addEventListener('click', ()=>{ rr.stepFocus = true; }, true);
  // Review: a tap on a name, amount or price opens that very box on the items screen.
  page.querySelectorAll('[data-rs-edit]').forEach(b=>b.onclick = ()=>{ const [i, f] = b.dataset.rsEdit.split(':'); rr.stepEdit = {i:+i, f}; rrStepGo(RS_I('items')); });
  if(name === 'items' && rr.stepEdit){
    const {i} = rr.stepEdit, f = rr.stepEdit.f === 'Cost' && r.lines[i]?.stableCost != null ? 'Qty' : rr.stepEdit.f; rr.stepEdit = null; rr.stepFocus = false;
    const el = document.getElementById('rr' + f + i) || document.getElementById('rrItem' + i);
    if(el){ el.closest('.qa-box')?.classList.add('open'); requestAnimationFrame(()=>{ el.scrollIntoView({block:'center', behavior:reducedMotion() ? 'auto' : 'smooth'}); el.focus({preventScroll:true}); el.select?.(); }); }
  }
  if(name === 'items' && rr.stepFocus){
    rr.stepFocus = false;
    const free = [...page.querySelectorAll('[data-l-item]')].find(el=>!el.value);
    free?.focus({preventScroll:true});
  }
}
/* The items step's button follows the lines as they are typed. */
function rrStepsPaintNext(r){
  const nb = document.querySelector('[data-rs-items-next]'); if(!nb) return;
  const ok = r.lines.some(l=>rrQaDone(l));
  nb.disabled = !ok;
  nb.textContent = ok ? t('rsItemsDone')(rrMoney(globalThis.RicottaReceipts.totals(r).total, r.currency)) : t('rsItemsNeed');
}
/* A question in Send's list opens the screen that asks it. */
const RS_STEP_OF = {rrSupplier:RS_I('supplier'), rrInvoice:RS_I('invoice'), rrZone:RS_I('extras'), rrRate:RS_I('extras'), rrDelivery:RS_I('extras'), rrItem:RS_I('items'), rrUnit:RS_I('items'), rrQty:RS_I('items'), rrCost:RS_I('items'), rrItem0:RS_I('items')};
/* On the computer form, the same switch as the list: a tap goes to that part of the list. */
function rrFormSeg(){
  const list = rr.data.receipts.filter(x=>!rrIsPractice(x) && x.id !== rr.id);
  const today = erbilDate(new Date());
  const n = {needs:list.filter(x=>x.status === 'review' || x.status === 'problem' || (x.status === 'draft' && (x.pendingSend || !rrIsEmpty(x)))).length,
    way:list.filter(x=>rrSegOf(x) === 'way').length, done:list.filter(x=>rrSegOf(x) === 'done' && erbilDate(new Date(x.sentAt || x.createdAt)) === today).length};
  return `<div class="pill-seg rr-seg rr-form-seg" role="group" aria-label="${esc(t('rrSegLabel'))}">${['needs','way','done'].map(k=>`<button type="button" class="pill-seg-btn" aria-pressed="false" data-rr-goseg="${k}">${esc(t({needs:'rrSegNeeds', way:'rrSegWay', done:'rrSegDone'}[k]))}${n[k] ? `<span class="rr-seg-n">${n[k]}</span>` : ''}</button>`).join('')}</div>`;
}

/* The invoice number is typed, never highlighted (Rozh, 2026-12-17): any selection collapses to the end, so
   no blue highlight or Cut/Copy menu appears. */
document.addEventListener('select', e=>{
  const el = e.target;
  if(el?.id !== 'rrInvoice' || el.selectionStart === el.selectionEnd) return;
  const end = el.value.length;
  try{ el.setSelectionRange(end, end); }catch(_){}
}, true);

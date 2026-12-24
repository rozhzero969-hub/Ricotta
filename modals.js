/* Custom, non-blocking dialogs. Messages, banners and form bodies are trusted
   HTML supplied by the app; dynamic values in that HTML must be escaped by
   the caller. Button labels and input attributes are escaped here. */

const modalDialogs = [];
let modalSequence = 0;
let modalAppState = null;
let modalObserver = null;

function ensureModalRoot() {
  let root = document.getElementById('modalRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'modalRoot';
    document.body.appendChild(root);
  }
  return root;
}

/* Update notifications sit above a form without discarding its draft. */
function ensureForceRoot() {
  let root = document.getElementById('forceRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'forceRoot';
    document.body.appendChild(root);
  }
  return root;
}

function topModalDialog() {
  const connected = modalDialogs.filter(d => d.overlay.isConnected);
  return connected.filter(d => d.root.id === 'forceRoot').pop() || connected.pop();
}

function modalFocusable(box) {
  return Array.from(box.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'))
    .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length);
}

/* The app's searchable select sheet lives outside the form's overlay. Its
   own keyboard handler takes over until it closes; forced updates stay above it. */
function modalSelectSheetOpen(dialog) {
  return dialog.root.id !== 'forceRoot' && !dialog.overSheet && !!document.querySelector('.sel-sheet:not(.out)');
}

/* The highest full-screen page open right now, so a question always opens above it. */
function pageLayerTop() {
  let top = 0;
  for (const el of document.body.children) {
    if (['app', 'modalRoot', 'forceRoot', 'splash', 'toast'].includes(el.id) || el.classList.contains('out') || el.classList.contains('page-sky')) continue;
    const s = getComputedStyle(el), z = Number(s.zIndex);
    if (s.position !== 'fixed' || !z || z > 100000 || s.visibility === 'hidden' || s.pointerEvents === 'none') continue;
    if (el.offsetWidth >= innerWidth * .9 && el.offsetHeight >= innerHeight * .8) top = Math.max(top, z);
  }
  return top;
}

/* A question asked from inside a bottom sheet (Link anyway, Link the sure matches) sits above that
   sheet and keeps the keyboard; the sheet's own keys wait until it is answered. */
function modalAboveSheet() {
  return !!document.querySelector('#modalRoot .modal-overlay.over-sheet:not(.closing)');
}

function handleModalKey(event) {
  const dialog = topModalDialog();
  if (!dialog || modalSelectSheetOpen(dialog) || event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (dialog.onCancel) dialog.onCancel();
  } else if (event.key === 'Tab') {
    const fields = modalFocusable(dialog.box);
    const first = fields[0], last = fields[fields.length - 1];
    const active = document.activeElement;
    if (!fields.length) {
      event.preventDefault();
      dialog.box.focus({preventScroll: true});
    } else if (!fields.includes(active) || (event.shiftKey ? active === first : active === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus({preventScroll: true});
    }
  }
}

function handleModalFocus(event) {
  const dialog = topModalDialog();
  if (!dialog || modalSelectSheetOpen(dialog) || dialog.box.contains(event.target)) return;
  (modalFocusable(dialog.box)[0] || dialog.box).focus({preventScroll: true});
}

function syncModalLayers() {
  const top = topModalDialog();
  modalDialogs.forEach(dialog => {
    dialog.overlay.inert = dialog !== top;
    dialog.overlay.setAttribute('aria-hidden', String(dialog !== top));
    dialog.box.setAttribute('aria-modal', String(dialog === top));
  });
  if (top && !modalAppState) {
    const app = document.getElementById('app');
    modalAppState = {app, inert: app ? app.inert : false};
    if (app) app.inert = true;
    document.body.classList.add('modal-open');
    document.addEventListener('keydown', handleModalKey, true);
    document.addEventListener('focusin', handleModalFocus);
    /* Also release pending dialogs when sign-out removes their DOM. */
    modalObserver = new MutationObserver(() => {
      modalDialogs.slice().filter(d => !d.overlay.isConnected).forEach(d => releaseModalDialog(d, false));
    });
    modalObserver.observe(document.body, {childList: true, subtree: true});
  } else if (!top && modalAppState) {
    if (modalAppState.app) modalAppState.app.inert = modalAppState.inert;
    modalAppState = null;
    document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', handleModalKey, true);
    document.removeEventListener('focusin', handleModalFocus);
    modalObserver.disconnect();
    modalObserver = null;
  }
}

function releaseModalDialog(dialog, restore = true) {
  const index = modalDialogs.indexOf(dialog);
  if (index < 0) return;
  /* A lower dialog finishing must not take focus from the one above it. */
  const higher = topModalDialog();
  modalDialogs.splice(index, 1);
  syncModalLayers();
  if (restore && (!higher || higher === dialog)) {
    const original = dialog.previousFocus;
    const previous = original && original.isConnected ? original : original && original.id ? document.getElementById(original.id) : null;
    if (previous && previous !== document.body && previous !== document.documentElement && previous.isConnected && !previous.disabled && !previous.closest('[inert]')) previous.focus({preventScroll: true});
    else {
      const top = topModalDialog();
      if (top) top.box.focus({preventScroll: true});
    }
  }
  dialog.onRemoved();
}

/* Close the specific overlay, never a newer dialog sharing the same root.
   Awaiting callers continue after focus has returned and the exit has finished. */
function closeModal(target, early = false) {
  const overlay = target && (target.matches('.modal-overlay') ? target : target.querySelector('.modal-overlay:last-child'));
  if (!overlay) return Promise.resolve();
  if (overlay._closePromise) return overlay._closePromise;
  /* early: the popup lets go of the app at once and only its picture fades out, so what was confirmed
     happens on the tap and not after the fade. */
  if (early && !reducedMotion()) {
    const dialog = modalDialogs.find(d => d.overlay === overlay);
    if (dialog) releaseModalDialog(dialog);
    overlay.inert = true; overlay.style.pointerEvents = 'none';
  }
  overlay._closePromise = new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      overlay.removeEventListener('animationend', onEnd);
      const dialog = modalDialogs.find(d => d.overlay === overlay);
      /* Release before removal so the active-dialog check can restore focus. */
      if (dialog) releaseModalDialog(dialog);
      overlay.remove();
      resolve();
    };
    const onEnd = event => { if (event.target.matches('.modal-box') && event.animationName === 'sheetOut') finish(); };
    let timer;
    if (reducedMotion()) finish();
    else {
      overlay.classList.add('closing');
      overlay.addEventListener('animationend', onEnd);
      timer = setTimeout(finish, 260);
    }
  });
  return overlay._closePromise;
}

/* Called on sign-out, including when a session expires during a save. */
function dismissAllModals() {
  modalDialogs.slice().reverse().forEach(dialog => {
    dialog.overlay.remove();
    releaseModalDialog(dialog, false);
  });
  document.querySelectorAll('.modal-overlay.closing').forEach(overlay => overlay.remove());
}

function createModal(root, html, {role = 'dialog', cancelValue, onCancel} = {}) {
  if (root.id === 'forceRoot' && typeof closeSelSheet === 'function') closeSelSheet();
  const previousFocus = document.activeElement;
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const overlay = holder.firstElementChild;
  const box = overlay.querySelector('.modal-box');
  box.setAttribute('role', role);
  box.tabIndex = -1;
  const title = box.querySelector('.modal-title, .force-title');
  const message = box.querySelector('.modal-msg');
  const label = title || message;
  const prefix = 'dialog' + (++modalSequence);
  if (label && label.textContent.trim()) {
    label.id = prefix + 'Label';
    box.setAttribute('aria-labelledby', label.id);
  } else box.setAttribute('aria-label', t('ok'));
  if (title && message) {
    message.id = prefix + 'Description';
    box.setAttribute('aria-describedby', message.id);
  }

  let settled = false;
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  const dialog = {root, overlay, box, previousFocus, onCancel, onRemoved: () => {
    if (!settled) { settled = true; resolve(cancelValue); }
  }};
  dialog.finish = async (value, keepVisible = false) => {
    if (settled) return;
    settled = true;
    if (!keepVisible) closeModal(overlay, true);
    resolve(value);
  };
  if(root.id === 'modalRoot' && document.querySelector('.sel-sheet:not(.out)')){
    dialog.overSheet = true;
    overlay.classList.add('over-sheet');
  }
  // Above whatever fills the screen under it: a phone draft, the camera, a report (2026-12-24: the question
  // opened under the draft page, so its button seemed dead).
  const under = pageLayerTop();
  if(under >= 100) overlay.style.zIndex = under + 1 + (root.id === 'forceRoot' ? 1 : 0);
  dialog.promise = promise;
  // A popup that is still fading makes way for the new one.
  root.querySelectorAll('.modal-overlay.closing[inert]').forEach(old => old.remove());
  root.appendChild(overlay);
  modalDialogs.push(dialog);
  syncModalLayers();
  /* Only the top popup can receive focus (a forced refresh may already be up). */
  dialog.focus = target => { if (topModalDialog() === dialog) (target || box).focus({preventScroll: true}); };
  dialog.focus();
  return dialog;
}

/* The big popups (an update, a refresh, signing out, a notification) lead with a symbol on a tinted
   tile and stack their buttons full width, like the iPhone's own important alerts. */
function modalSymbol(icon, tone = '') {
  return icon ? `<div class="modal-symbol ${tone}" aria-hidden="true">${icon}</div>` : '';
}
function showConfirm(message, opts = {}) {
  opts = opts || {};
  // The same question is never asked twice at once, however often its button is tapped.
  const asked = topModalDialog();
  if (asked?.question === message && !asked.overlay.classList.contains('closing')) return asked.promise;
  const okLabel = opts.okLabel || t('delete');
  const cancelLabel = opts.cancelLabel || t('cancel');
  const okClass = ['btn-danger', 'btn-primary', 'btn-ghost'].includes(opts.okClass) ? opts.okClass : 'btn-danger';
  const title = opts.title ? `<div class="modal-alert-title">${esc(opts.title)}</div>` : '';
  const hero = !!opts.icon;
  // enter: Enter presses the main button (approving, sending); otherwise Enter stays on Cancel.
  const okHtml = `<button type="button" class="btn ${okClass}" id="modalOkBtn">${esc(okLabel)}${opts.enter ? '<span class="kbd" aria-hidden="true">↵</span>' : ''}</button>`;
  const cancelHtml = `<button type="button" class="btn btn-ghost" id="modalCancelBtn">${esc(cancelLabel)}</button>`;
  const overSheet = !!document.querySelector('.sel-sheet:not(.out)');
  const dialog = createModal(ensureModalRoot(), `
    <div class="modal-overlay${overSheet ? ' over-sheet' : ''}"><div class="modal-box modal-alert${hero ? ' modal-hero' : ''}${opts.wide ? ' modal-wide' : ''}">
      ${modalSymbol(opts.icon, opts.tone)}${title}<div class="modal-msg">${message}</div>
      <div class="modal-actions${hero ? ' stacked' : ''}">${hero ? okHtml + cancelHtml : cancelHtml + okHtml}</div>
    </div></div>`, {role: 'alertdialog', cancelValue: false});
  dialog.overSheet = overSheet; dialog.question = message;
  dialog.onCancel = () => dialog.finish(false);
  dialog.box.querySelector('#modalOkBtn').onclick = () => dialog.finish(true);
  const cancel = dialog.box.querySelector('#modalCancelBtn');
  cancel.onclick = dialog.onCancel;
  dialog.focus(opts.enter ? dialog.box.querySelector('#modalOkBtn') : cancel);
  if(opts.anchor?.getBoundingClientRect) anchorModal(dialog.box, opts.anchor);
  return dialog.promise;
}
/* A confirm that pops out of the button that asked (Rozh, 2026-12-16): a small glass card just above it,
   growing from it, instead of a box in the middle of the screen. Falls back to the middle on small phones. */
function anchorModal(box, anchor){
  // Phones too (Rozh, 2026-12-16): the glass card sits just above the button there as well, as wide as the
  // screen allows.
  const a = anchor.getBoundingClientRect(); if(!a.width) return;
  const overlay = box.closest('.modal-overlay');
  overlay?.classList.add('anchored'); box.classList.add('modal-pop');
  const w = Math.min(360, innerWidth - 24), edge = 12, rtl = document.documentElement.dir === 'rtl';
  box.style.width = w + 'px';
  const h = box.getBoundingClientRect().height;
  let left = rtl ? a.right - w : a.left;
  left = Math.max(edge, Math.min(innerWidth - edge - w, left));
  const above = a.top - 10 - h >= edge;
  const top = above ? a.top - 10 - h : Math.min(innerHeight - edge - h, a.bottom + 10);
  Object.assign(box.style, {position:'fixed', left:left + 'px', top:top + 'px', margin:'0',
    transformOrigin:`${Math.round(a.left + a.width / 2 - left)}px ${above ? Math.round(h + 10) : -10}px`});
}

function showAlert(message, opts = {}) {
  opts = opts || {};
  const dialog = createModal(ensureModalRoot(), `
    <div class="modal-overlay"><div class="modal-box modal-alert${opts.icon ? ' modal-hero' : ''}">
      ${modalSymbol(opts.icon, opts.tone)}${opts.title ? `<div class="modal-alert-title">${esc(opts.title)}</div>` : ''}<div class="modal-msg">${message}</div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" id="modalAlertOkBtn">${esc(t('ok'))}</button></div>
    </div></div>`);
  const ok = dialog.box.querySelector('#modalAlertOkBtn');
  ok.onclick = dialog.onCancel = () => dialog.finish();
  dialog.focus(ok);
  return dialog.promise;
}

/* {secret:true}: masked text (Gemini's provider key). */
function showPrompt(message, opts = {}) {
  opts = opts || {};
  const attrs = opts.secret ? 'type="password" autocomplete="off"' : 'type="text"';
  const length = Number(opts.maxLength);
  const max = Number.isSafeInteger(length) && length > 0 ? `maxlength="${length}"` : '';
  const dialog = createModal(ensureModalRoot(), `
    <div class="modal-overlay"><div class="modal-box modal-alert">
      <div class="modal-msg">${message}</div>
      <div class="field"><input id="modalPromptInput" ${attrs} ${max} placeholder="${esc(opts.placeholder || '')}" value="${esc(opts.value || '')}"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="modalPromptCancelBtn">${esc(opts.cancelLabel || t('cancel'))}</button>
        <button type="button" class="btn btn-primary" id="modalPromptOkBtn">${esc(opts.okLabel || t('save'))}</button>
      </div>
    </div></div>`, {cancelValue: null});
  const input = dialog.box.querySelector('#modalPromptInput');
  input.setAttribute('aria-labelledby', dialog.box.querySelector('.modal-msg').id);
  dialog.onCancel = () => dialog.finish(null);
  dialog.box.querySelector('#modalPromptOkBtn').onclick = () => dialog.finish(input.value.trim());
  dialog.box.querySelector('#modalPromptCancelBtn').onclick = dialog.onCancel;
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !event.repeat) {
      event.preventDefault();
      dialog.finish(input.value.trim());
    }
  });
  dialog.focus(input);
  return dialog.promise;
}

/* No cancel or outside dismissal: it remains until the caller reloads. */
function showForcedRefresh(title, message, okLabel) {
  const dialog = createModal(ensureForceRoot(), `
    <div class="modal-overlay"><div class="modal-box modal-alert modal-hero">
      ${modalSymbol(GLYPH_REFRESH)}<div class="force-title">${esc(title)}</div><div class="modal-msg">${message}</div>
      <div class="modal-actions stacked"><button type="button" class="btn btn-primary" id="forceRefreshBtn">${ICON_REFRESH}<span>${esc(okLabel)}</span></button></div>
    </div></div>`, {role: 'alertdialog'});
  const button = dialog.box.querySelector('#forceRefreshBtn');
  button.onclick = () => {
    button.disabled = true;
    button.classList.add('refreshing');
    button.setAttribute('aria-busy', 'true');
    dialog.box.querySelector('.modal-symbol').classList.add('refreshing');
    dialog.finish(true, true);
  };
  dialog.focus(button);
  return dialog.promise;
}

/* Cloudflare's check before signing in (Rozh's pick, 2026-12-24: a ring closes around the shield). It has no Cancel:
   it goes on by itself the moment the check passes; when it fails, Try Again starts it over (bot-check.js).
   Returns the dialog; its promise ends when the popup is gone. */
const SEC_CHECK = `<svg class="sec-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.6l4.6 4.6L19.2 7.2" pathLength="1"/></svg>`;
function showChallenge(title, hint) {
  const dialog = createModal(ensureModalRoot(), `
    <div class="modal-overlay"><div class="modal-box modal-alert modal-challenge">
      <div class="sec-seal" aria-hidden="true"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="35"/><circle cx="38" cy="38" r="35" pathLength="100"/></svg>${ICON_SHIELD}${SEC_CHECK}</div>
      <div class="modal-alert-title">${esc(title)}</div><div class="modal-msg">${esc(hint)}</div>
      <div class="challenge-host" id="authChallenge"></div>
      <div class="modal-status" role="status" aria-live="polite"></div>
      <div class="modal-actions stacked" hidden><button type="button" class="btn btn-primary" id="challengeRetry">${esc(t('retry'))}</button></div>
    </div></div>`, {role: 'alertdialog', cancelValue: null});
  // No Cancel button: it checks and continues by itself. A keyboard's Escape still leaves.
  dialog.onCancel = () => dialog.finish(null);
  return dialog;
}

/* Popup form. onSubmit(again) returns {error}, {keepOpen:true, message},
   or a success value. Only explicit Save or Cancel dismisses a draft.
   okClass 'btn-danger' makes the main button red (a delete). */
/* The Action Button (Rozh, 2026-12-21): the main button of a popup says what it is doing. "Save" becomes
   "Saving" with a spinner, then "Saved" with a check that draws itself; the old text fades out fast, the new
   one rises in, and the button's width follows on a spring so nothing jumps. */
const AM_CHECK = `<svg class="am-check" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l5 5L20 6" pathLength="1"/></svg>`;
const AM_ARROW = `<svg class="am-arrow" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
function amSwap(btn, label, icon = '') {
  const still = typeof reducedMotion === 'function' && reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = btn.getBoundingClientRect().width;
  // A button stretched by its row (two buttons side by side) keeps its width; only a button sized by its
  // own text follows the new text.
  const saved = btn.style.width;
  btn.style.width = 'max-content';
  const own = btn.getBoundingClientRect().width;
  btn.style.width = saved;
  const stretched = !btn.classList.contains('am-on') && from > own + 2 || btn.dataset.amStretched === '1';
  btn.dataset.amStretched = stretched ? '1' : '';
  btn.classList.add('am-on');
  const gone = document.createElement('span');
  gone.className = 'am-gone'; gone.setAttribute('aria-hidden', 'true'); gone.innerHTML = btn.innerHTML;
  btn.innerHTML = `<span class="am-t">${esc(label)}</span>${icon ? `<span class="am-i">${icon}</span>` : ''}`;
  if (still || !from) return;
  btn.appendChild(gone); setTimeout(() => gone.remove(), 200);
  if (stretched) return;
  btn.style.width = '';
  const to = btn.getBoundingClientRect().width;
  btn.style.width = from + 'px';
  void btn.offsetWidth;
  btn.style.width = to + 'px';
  clearTimeout(btn._amT);
  btn._amT = setTimeout(() => { btn.style.width = ''; }, 520);
}
function showFormModal(opts) {
  const dialog = createModal(ensureModalRoot(), `
    <div class="modal-overlay modal-overlay-top"><div class="modal-box modal-form">
      <div class="modal-title">${opts.title}</div>
      ${opts.banner ? `<div class="modal-banner">${opts.banner}</div>` : ''}
      <div class="modal-body">${opts.bodyHtml}</div>
      <div class="modal-status" id="modalFormStatus" role="status" aria-live="polite" aria-atomic="true" tabindex="-1"></div>
      <div class="modal-actions modal-actions-wrap">
        <button type="button" class="btn btn-ghost" id="modalFormCancel">${esc(opts.cancelLabel || t('cancel'))}</button>
        ${opts.againLabel ? `<button type="button" class="btn btn-ghost" id="modalFormAgain">${esc(opts.againLabel)}</button>` : ''}
        <button type="button" class="btn ${opts.okClass === 'btn-danger' ? 'btn-danger' : 'btn-primary bx'}" id="modalFormOk">${opts.okClass === 'btn-danger' ? esc(opts.okLabel || t('save')) : `<span class="am-t">${esc(opts.okLabel || t('save'))}</span><span class="am-i">${AM_ARROW}</span>`}</button>
      </div>
    </div></div>`);
  const box = dialog.box;
  // A glass card hanging from the button that opened it (Rozh, 2026-12-16: History's Delete order).
  if (opts.anchor?.getBoundingClientRect) anchorModal(box, opts.anchor);
  const status = box.querySelector('#modalFormStatus');
  const ok = box.querySelector('#modalFormOk');
  const againButton = box.querySelector('#modalFormAgain');
  let busy = false;
  const setStatus = (message, kind = '') => {
    status.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
    status.textContent = message || '';
    status.className = 'modal-status' + (message ? ' ' + kind : '');
  };
  const close = () => { if (!busy) dialog.finish(); };
  dialog.onCancel = close;

  const submit = async again => {
    if (busy || !dialog.overlay.isConnected || dialog.overlay.classList.contains('closing')) return;
    const action = again && againButton ? againButton : ok;
    if (action.disabled) return;
    busy = true;
    const controls = Array.from(box.querySelectorAll('button, input, select, textarea'));
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    const before = action.innerHTML, saveLike = action === ok && opts.okClass !== 'btn-danger';
    if (saveLike) amSwap(action, (opts.okLabel || t('save')) === t('save') ? t('amSaving') : (opts.okLabel || t('save')), '<span class="am-spin" aria-hidden="true"></span>');
    else action.classList.add('is-busy');
    action.setAttribute('aria-busy', 'true');
    box.querySelector('.modal-body').setAttribute('aria-busy', 'true');
    if (!saveLike) setStatus(t('loading'), 'pending');
    let result;
    try { result = await opts.onSubmit(!!again); }
    catch (error) {
      console.error('form submit failed', error);
      result = {error: t('saveFailed')};
    }
    /* Session expiry can remove the form while its request is in flight. */
    if (!dialog.overlay.isConnected) return;
    busy = false;
    controls.forEach((control, index) => { control.disabled = disabled[index]; });
    action.classList.remove('is-busy');
    action.removeAttribute('aria-busy');
    const ended = result => { if (saveLike && (!result || result.error || result.keepOpen)) { action.innerHTML = before; action.classList.remove('am-on'); action.style.width = ''; delete action.dataset.amStretched; } };
    box.querySelector('.modal-body').removeAttribute('aria-busy');
    result = result || {};
    ended(result);
    if (result.error) {
      setStatus(result.error, 'error');
      dialog.focus(status);
      return;
    }
    if (result.keepOpen) {
      box.querySelectorAll('[data-clear]').forEach(control => { control.value = ''; });
      setStatus(result.message || result.msg, 'ok');
      dialog.focus(box.querySelector('[data-clear]') || ok);
      return;
    }
    // Saved: the button turns into a check for a moment, then the popup closes.
    if (!reducedMotion()) {
      busy = true;
      if (saveLike) {
        amSwap(action, (opts.okLabel || t('save')) === t('save') ? t('amSaved') : t('done'), AM_CHECK);
        await new Promise(done => setTimeout(done, 320));
      } else {
        action.classList.add('is-done');
        action.innerHTML = `${ICON_CHECK}<span class="sr-only">${esc(t('done'))}</span>`;
        await new Promise(done => setTimeout(done, 160));
      }
      busy = false;
    }
    close();
  };

  ok.onclick = () => submit(false);
  if (againButton) againButton.onclick = () => submit(true);
  box.querySelector('#modalFormCancel').onclick = close;
  box.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && !event.isComposing && !event.repeat) {
      event.preventDefault();
      submit(false);
    }
  });
  /* Many existing fields use a separate label without a for attribute. */
  box.querySelectorAll('.field > label:not([for])').forEach(label => {
    const control = label.parentElement.querySelector('input, select, textarea');
    if (control && !label.contains(control)) {
      if (!control.id) control.id = 'dialogField' + (++modalSequence);
      label.htmlFor = control.id;
    }
  });
  if (opts.onOpen) opts.onOpen(box, {submit: () => submit(false)});
  /* Phones wait for a tap, avoiding an unexpected keyboard on opening. */
  if (matchMedia('(pointer: fine)').matches && document.activeElement === box) {
    dialog.focus(modalFocusable(box).find(control => control.matches('input, select, textarea, .sel-btn')));
  }
  return dialog.promise;
}

/* ---------- Sheets that rise from the bottom (pickers, the month report, Rico's chats) ----------
   They leave the way they came: down, at the speed they were let go, while the dimming fades. On a
   wide screen, where the sheet sits in the middle, it fades and shrinks a touch. The sheet is removed
   only once it has gone. */
const SHEET_EASE = 'cubic-bezier(.32,.72,0,1)';
function sheetLeave(wrap, velocity = 0){
  const panel = wrap.querySelector('.sel-panel'), scrim = wrap.querySelector('.sel-scrim');
  wrap.classList.add('out'); wrap.inert = true;
  if(!panel || !panel.animate){ wrap.remove(); return Promise.resolve(); }
  const from = getComputedStyle(panel).transform, fromOpacity = getComputedStyle(scrim).opacity;
  panel.getAnimations().forEach(a=>a.cancel()); scrim.getAnimations().forEach(a=>a.cancel());
  if(wrap.classList.contains('pop-grow')){
    // Back into the button it came from.
    scrim.animate([{opacity:fromOpacity}, {opacity:0}], {duration:240, easing:'ease', fill:'forwards'});
    return panel.animate([{transform:'none', opacity:1, offset:0}, {opacity:1, offset:.4}, {transform:'scale(.18)', opacity:0}], {duration:260, easing:'cubic-bezier(.4,0,.7,.2)', fill:'forwards'})
      .finished.catch(()=>{}).then(()=>wrap.remove());
  }
  if(wrap.classList.contains('ck2')){
    // The Check window goes back into the button it grew out of.
    scrim.animate([{opacity:fromOpacity}, {opacity:0}], {duration:220, easing:'ease', fill:'forwards'});
    return panel.animate([{translate:'0 0', scale:'1', opacity:1}, {opacity:1, offset:.45}, {...(wrap._from || {translate:'0 0', scale:'.9'}), opacity:0}], {duration:230, easing:'cubic-bezier(.4,0,.7,.2)', fill:'forwards'})
      .finished.catch(()=>{}).then(()=>wrap.remove());
  }
  if(wrap.classList.contains('acct-pop')){
    // The account menu goes back up into the photo.
    scrim.animate([{opacity:fromOpacity}, {opacity:0}], {duration:200, easing:'ease', fill:'forwards'});
    return panel.animate([{transform:'none', opacity:1}, {transform:wrap.classList.contains('ck-up') ? 'translateY(10px) scale(.96)' : 'translateY(-10px) scale(.96)', opacity:0}], {duration:200, easing:'cubic-bezier(.4,0,.7,.2)', fill:'forwards'})
      .finished.catch(()=>{}).then(()=>wrap.remove());
  }
  const wide = matchMedia('(min-width:700px)').matches;
  const start = from === 'none' ? 'translateY(0)' : from;
  const moved = from === 'none' ? 0 : Number(from.match(/matrix\([^)]*,\s*([-\d.]+)\)$/)?.[1]) || 0;
  const rest = Math.max(0, panel.offsetHeight + 24 - moved);
  const ms = velocity > .3 ? Math.max(130, Math.min(240, rest / velocity)) : wide ? 165 : 230;
  scrim.animate([{opacity:fromOpacity}, {opacity:0}], {duration:ms, easing:'ease', fill:'forwards'});
  const out = wide ? panel.animate([{transform:start, opacity:1}, {transform:'scale(.96)', opacity:0}], {duration:ms, easing:'ease', fill:'forwards'})
    : panel.animate([{transform:start}, {transform:'translateY(calc(100% + 24px))'}], {duration:ms, easing:velocity > .3 ? 'cubic-bezier(.2,.6,.3,1)' : SHEET_EASE, fill:'forwards'});
  return out.finished.catch(()=>{}).then(()=>wrap.remove());
}
/* Pull a sheet down by its handle or its title to close it. Past a third of its height, or with a flick,
   it goes; otherwise it springs back. Lists inside keep scrolling as usual. */
function attachSheetDrag(wrap, close){
  const panel = wrap.querySelector('.sel-panel'), scrim = wrap.querySelector('.sel-scrim');
  if(!panel || matchMedia('(min-width:700px)').matches) return;
  let drag = null;
  panel.addEventListener('pointerdown', e=>{
    const handle = e.target.closest('.sel-grab,.sel-title,.rico-hist-top,.report-head,.streak-hero,.sheet-handle-zone');
    if(!handle || e.target.closest('button,input,select,textarea,a') || e.button > 0) return;
    drag = {id:e.pointerId, y:e.clientY, dy:0, t:performance.now(), v:0};
    panel.setPointerCapture?.(e.pointerId);
    panel.getAnimations().forEach(a=>{ a.commitStyles?.(); a.cancel(); });
  });
  panel.addEventListener('pointermove', e=>{
    if(!drag || e.pointerId !== drag.id) return;
    const raw = e.clientY - drag.y, now = performance.now();
    // Upwards it barely moves, as if held by a spring.
    const dy = raw >= 0 ? raw : -Math.sqrt(-raw) * 2;
    drag.v = (dy - drag.dy) / Math.max(8, now - drag.t); drag.dy = dy; drag.t = now;
    panel.style.transform = `translateY(${dy}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / panel.offsetHeight));
  });
  const end = e=>{
    if(!drag || e.pointerId !== drag.id) return;
    const {dy, v} = drag; drag = null;
    if(dy > panel.offsetHeight / 3 || (v > .5 && dy > 12)){ close(v); return; }
    const from = panel.style.transform || 'translateY(0)';
    panel.style.transform = ''; scrim.style.opacity = '';
    panel.animate([{transform:from}, {transform:'translateY(0)'}], {duration:300, easing:SHEET_EASE});
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
}

/* ---------- Split button (Rozh's Notion idea "Split Button", 2026-12-21) ----------
   Exactly her video (2026-12-22): one white button with dark words, a thin line, and an arrow part that
   opens a short menu right under it. The part under the cursor turns grey. A red row (discard, delete)
   always comes last. */
const SB_CHEVRON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
function splitBtnHtml({id, mainId, label, icon = '', disabled = false, attrs = '', moreLabel}){
  return `<div class="sb" id="${id}"><button type="button" class="sb-main" id="${mainId}" ${disabled ? 'disabled' : ''} ${attrs}><span class="sb-ico" aria-hidden="true">${icon}</span><span class="sb-label">${esc(label)}</span></button><button type="button" class="sb-more" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(moreLabel || t('sbMore'))}">${SB_CHEVRON}</button></div>`;
}
/* items: [{label, icon, run, danger, hidden, off}] (off: shown but not ready yet), or a function that gives them when the menu opens. */
function attachSplitBtn(id, items){
  const box = document.getElementById(id), more = box?.querySelector('.sb-more');
  if(!more) return;
  more.onclick = e=>{ e.stopPropagation(); sbOpen(box, more, (typeof items === 'function' ? items() : items).filter(x=>x && !x.hidden)); };
  more.onkeydown = e=>{ if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); more.click(); } };
}
function sbOpen(box, more, items){
  const open = document.querySelector('.sb-menu');
  if(open){ open._close?.(); if(open._for === more) return; }
  if(!items.length) return;
  const rows = [...items.filter(x=>!x.danger), ...items.filter(x=>x.danger)];
  const menu = document.createElement('div');
  menu.className = 'sb-menu'; menu.setAttribute('role', 'menu'); menu._for = more;
  menu.innerHTML = rows.map((x, i)=>`${x.danger && i && !rows[i - 1].danger ? '<hr aria-hidden="true">' : ''}<button type="button" role="menuitem" class="sb-row${x.danger ? ' danger' : ''}" style="--i:${i}" data-i="${i}"${x.off ? ' disabled' : ''}>${x.icon || ''}<span>${esc(x.label)}</span></button>`).join('');
  document.body.appendChild(menu);
  const r = box.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
  const rtl = document.documentElement.dir === 'rtl';
  let left = rtl ? r.left : r.right - mw;
  left = Math.max(8, Math.min(left, innerWidth - mw - 8));
  const below = r.bottom + 5 + mh < innerHeight - 8;
  menu.style.left = left + 'px';
  menu.style.top = (below ? r.bottom + 5 : r.top - 5 - mh) + 'px';
  menu.style.transformOrigin = `${rtl ? 'left' : 'right'} ${below ? 'top' : 'bottom'}`;
  more.setAttribute('aria-expanded', 'true'); box.classList.add('open');
  const close = (focus = true)=>{
    if(!menu.isConnected) return;
    more.setAttribute('aria-expanded', 'false'); box.classList.remove('open');
    document.removeEventListener('pointerdown', outside, true); removeEventListener('resize', closeNow); scrollBox?.()?.removeEventListener?.('scroll', closeNow);
    menu.classList.add('out');
    setTimeout(()=>menu.remove(), 160);
    if(focus) more.focus({preventScroll:true});
  };
  const closeNow = ()=>close(false);
  const outside = e=>{ if(!menu.contains(e.target) && !more.contains(e.target)) close(false); };
  menu._close = close;
  document.addEventListener('pointerdown', outside, true); addEventListener('resize', closeNow); scrollBox?.()?.addEventListener?.('scroll', closeNow, {passive:true});
  const btns = [...menu.querySelectorAll('.sb-row:not(:disabled)')];
  btns.forEach(b=>b.onclick = ()=>{ const x = rows[Number(b.dataset.i)]; close(false); x.run?.(more); });
  menu.onkeydown = e=>{
    const k = btns.indexOf(document.activeElement);
    if(e.key === 'Escape'){ e.preventDefault(); close(); }
    else if(e.key === 'ArrowDown'){ e.preventDefault(); btns[(k + 1) % btns.length].focus(); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); btns[(k - 1 + btns.length) % btns.length].focus(); }
    else if(e.key === 'Home'){ e.preventDefault(); btns[0].focus(); }
    else if(e.key === 'End'){ e.preventDefault(); btns.at(-1).focus(); }
    else if(e.key === 'Tab') close(false);
  };
  btns[0].focus({preventScroll:true});
}
/* "Send" becomes "Sending": the letters both words share stay, the new ones come out of a soft blur, the icon
   changes the same way, and the button's width follows. Returns a function that puts the old words back. */
function splitMorph(btn, text, icon = '<span class="am-spin"></span>'){
  const label = btn?.querySelector('.sb-label'), ico = btn?.querySelector('.sb-ico');
  if(!label || label.textContent === text) return ()=>{};
  const from = btn.getBoundingClientRect().width, was = label.textContent, wasIcon = ico?.innerHTML || '', old = [...was], next = [...text];
  // Kurdish and Arabic letters join up, so there the whole word changes together.
  const joined = /[\u0600-\u06FF]/.test(text);
  let same = 0; while(!joined && same < old.length && same < next.length && old[same] === next[same]) same++;
  label.innerHTML = `${esc(next.slice(0, same).join(''))}<span class="sb-new">${esc(next.slice(same).join(''))}</span>`;
  if(ico){ ico.innerHTML = icon; ico.classList.remove('sb-swap'); void ico.offsetWidth; ico.classList.add('sb-swap'); }
  const back = ()=>{ if(btn.isConnected && label.textContent === text) splitMorph(btn, was, wasIcon); };
  if(reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches) return back;
  const free = btn.style.width; btn.style.width = '';
  const to = btn.getBoundingClientRect().width;
  btn.animate([{width:from + 'px'}, {width:to + 'px'}], {duration:380, easing:'cubic-bezier(.22,1,.36,1)'});
  btn.style.width = free;
  return back;
}

/* Numbers that change (Rozh's videos, 2026-12-21 and 2026-12-23): each digit that changed turns like a small
   drum, a little blurred, and settles with a bounce, the left-most first; up when the number grew and down
   when it fell. The new number is the real text from the first moment (the old digit is only drawn), so the
   number can be read, copied or changed again at any time. Money also flashes green or red once.
   A number seen for the first time counts in from zeros. Plain text again once it settles. */
const TK_DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const tkZero = c=>c >= '\u06F0' ? '\u06F0' : c >= '\u0660' ? '\u0660' : '0';
const tkValue = s=>parseFloat(String(s).replace(/[\u0660-\u0669]/g, c=>c.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, c=>c.charCodeAt(0) - 0x6F0).replace(/[^\d.-]/g, '')) || 0;
function tickNumber(el, from, to, dir, flash = true){
  if(!el) return;
  to = String(to);
  if(from == null || !TK_DIGIT.test(String(from))) from = to.replace(/./g, c=>TK_DIGIT.test(c) ? tkZero(c) : c);
  from = String(from);
  const now = performance.now(), quick = now - (el._tkAt || -1e9) < 190;   // a held + button: the counter keeps rolling
  el._tkAt = now;
  clearTimeout(el._tk);
  const still = typeof reducedMotion === 'function' && reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if((quick || el._drum) && !still && DRUM_NUMBER.test(from) && DRUM_NUMBER.test(to)){ rollDrum(el, Number(from), Number(to)); return; }
  drumOff(el);
  if(from === to || still || quick || !el.animate || !TK_DIGIT.test(to)){ el.classList.remove('tk-on'); el.textContent = to; return; }
  const up = dir ? dir !== 'down' : tkValue(to) >= tkValue(from);
  const f = from.length >= to.length ? from.slice(-to.length) : from.padStart(to.length, ' ');
  el.textContent = '';
  el.classList.add('tk-on');
  const cols = [];
  [...to].forEach((c, i)=>{
    const s = document.createElement('span'), fresh = document.createElement('span');
    if(f[i] === c || !TK_DIGIT.test(c)){ s.textContent = c; el.appendChild(s); return; }
    s.className = 'tk-c'; fresh.className = 'tk-new'; fresh.textContent = c; s.appendChild(fresh);
    let old = null;
    if(TK_DIGIT.test(f[i] || '')){ old = document.createElement('i'); old.className = 'tk-old'; old.dataset.d = f[i]; old.setAttribute('aria-hidden', 'true'); s.appendChild(old); }
    el.appendChild(s); cols.push([fresh, old]);
  });
  const n = cols.length, gap = Math.min(48, 260 / n), k = up ? 1 : -1, dur = 560;
  cols.forEach(([fresh, old], i)=>{
    const delay = i * gap;
    fresh.animate([
      {transform:`translateY(${62 * k}%) rotateX(${-80 * k}deg) scale(.86)`, opacity:0, filter:'blur(4px)', easing:'cubic-bezier(.2,.75,.3,1)'},
      {transform:`translateY(${-9 * k}%) rotateX(${12 * k}deg) scale(1.03)`, opacity:1, filter:'blur(0)', offset:.52, easing:'cubic-bezier(.4,0,.4,1)'},
      {transform:`translateY(${2.5 * k}%) rotateX(${-3 * k}deg)`, opacity:1, filter:'blur(0)', offset:.77, easing:'cubic-bezier(.4,0,.4,1)'},
      {transform:'none', opacity:1, filter:'blur(0)'}], {duration:dur, delay, fill:'both'});
    old?.animate([{transform:'none', opacity:1, filter:'blur(0)'}, {transform:`translateY(${-62 * k}%) rotateX(${80 * k}deg) scale(.86)`, opacity:0, filter:'blur(4px)'}],
      {duration:240, delay, easing:'cubic-bezier(.4,0,.8,.5)', fill:'both'});
  });
  const end = (n - 1) * gap + dur;
  // On the green cards the number is white, and a green or red flash could not be read there.
  if(flash && !el.closest('.hero-card')) el.animate([{color:up ? '#1FA35C' : '#E5484D'}, {color:up ? '#1FA35C' : '#E5484D', offset:.55}, {}], {duration:end + 500, easing:'ease-out'});
  el._tk = setTimeout(()=>{ el.textContent = to; el.classList.remove('tk-on'); }, end + 60);
}
/* While + or − is held (Rozh, 2026-12-24): one counter that keeps rolling. It follows the amount wherever it
   goes, each digit turning into the next (the tens as the ones pass 9), and slows to a soft stop on release.
   The amount itself is the real text; the turning digits are only drawn over it. */
const DRUM_NUMBER = /^\d{1,6}$/;
function drumOff(el){ if(el?._drum){ cancelAnimationFrame(el._drum.raf); el._drum = null; el.classList.remove('tk-on'); } }
function rollDrum(el, from, to, done){
  const d = el._drum || (el._drum = {at:from, raf:0, last:0});
  d.to = to; d.done = done || d.done;
  const text = String(to);
  el.classList.add('tk-on'); el.textContent = '';
  d.cols = [...text].map((c, i)=>{
    const s = document.createElement('span'); s.className = 'tk-c tk-drum'; s.innerHTML = `<b>${c}</b><i></i><i></i>`; el.appendChild(s);
    return {p:10 ** (text.length - 1 - i), a:s.children[1], b:s.children[2]};
  });
  const put = (n, digit, y)=>{ n.dataset.d = digit; n.style.transform = `translateY(${(y * 78).toFixed(1)}%)`; n.style.opacity = Math.max(0, 1 - Math.abs(y) * 1.15).toFixed(3); };
  const draw = ()=>d.cols.forEach(({p, a, b})=>{
    const base = Math.floor(d.at / p), turn = Math.max(0, d.at % p - (p - 1));
    put(a, base || p === 1 ? base % 10 : '', -turn); put(b, (base + 1) % 10, 1 - turn);
  });
  const step = now=>{
    if(el._drum !== d) return;
    const dt = Math.min(50, now - (d.last || now - 16)); d.last = now;
    d.at += (d.to - d.at) * (1 - Math.exp(-dt / 70));
    if(Math.abs(d.to - d.at) < .006 || !el.isConnected){ el._drum = null; el.textContent = String(d.to); el.classList.remove('tk-on'); d.done?.(); return; }
    draw(); d.raf = requestAnimationFrame(step);
  };
  draw();
  if(!d.raf) d.raf = requestAnimationFrame(step);
}
/* The amount in a box (− amount +): a box can't hold moving digits, so they are drawn exactly over it
   while its own text waits, unseen. Typing, or the next press, takes them away at once. */
function tickInput(input, from, to){
  const held = typeof stepHold !== 'undefined' && !!stepHold?.run && DRUM_NUMBER.test(from) && DRUM_NUMBER.test(to);
  if(held && input._tkOver?._held){ rollDrum(input._tkOver.firstChild, Number(from), Number(to)); return; }
  input._tkOver?.remove(); input._tkOver = null; input.classList.remove('tk-wait');
  const box = input.parentElement;
  if(!box || reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches || !input.animate || !input.offsetWidth) return;
  const over = document.createElement('span'), cs = getComputedStyle(input);
  over.className = 'tk-over'; over.setAttribute('aria-hidden', 'true');
  over.style.cssText = `left:${input.offsetLeft}px;top:${input.offsetTop}px;width:${input.offsetWidth}px;height:${input.offsetHeight}px;font:${cs.font};color:${cs.color}`;
  over.innerHTML = '<span dir="ltr"></span>';
  box.appendChild(over); input._tkOver = over; input.classList.add('tk-wait');
  const gone = ()=>{ if(input._tkOver === over){ input._tkOver = null; input.classList.remove('tk-wait'); } over.remove(); input.removeEventListener('input', gone); };
  input.addEventListener('input', gone);
  if(held){ over._held = true; rollDrum(over.firstChild, Number(from), Number(to), gone); return; }
  tickNumber(over.firstChild, String(from), String(to), Number(to) >= Number(from) ? 'up' : 'down', false);
  setTimeout(gone, 900);
}
/* A red badge (Rozh's video, 2026-12-23): it slides in on the diagonal and pops when its number grows. */
const badgeSeen = {};
function badgePop(el, key, n){
  const was = badgeSeen[key] || 0;
  badgeSeen[key] = n;
  if(!el || !el.animate || n <= was || reducedMotion() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const x = isRtl() ? 9 : -9;
  el.animate([{translate:`${x}px 9px`, scale:'.2', opacity:0, easing:'cubic-bezier(.2,.8,.3,1)'}, {translate:'1.5px -1.5px', scale:'1.22', opacity:1, offset:.5, easing:'cubic-bezier(.4,0,.4,1)'},
    {translate:'0 0', scale:'.94', opacity:1, offset:.76, easing:'cubic-bezier(.4,0,.4,1)'}, {translate:'0 0', scale:'1', opacity:1}], {duration:520, fill:'backwards'});
}
/* Admin and other lists mark a changed number with data-roll-from; this rolls every one on the page. */
function rollPending(){
  requestAnimationFrame(()=>document.querySelectorAll('[data-roll-from]').forEach(el=>{
    const from = el.dataset.rollFrom; el.removeAttribute('data-roll-from');
    tickNumber(el, from === '' ? null : from, el.textContent.trim());
  }));
}

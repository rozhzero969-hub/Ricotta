/* Inline SVG icon strings used across the UI. */
const ICON_EDIT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`;
const ICON_DELETE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;
const ICON_GLOBE = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`;
const ICON_LOGOUT = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>`;
const ICON_SEARCH = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>`;
const ICON_REPEAT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
const ICON_PLUS = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`;
const ICON_REFRESH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M3 21v-5h5"/></svg>`;
/* Symbols for the big popups (modals.js modalSymbol): a new version and a refresh. */
const GLYPH_UPDATE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M12 7.5v8"/><path d="m8.5 12 3.5 3.5 3.5-3.5"/></svg>`;
const GLYPH_REFRESH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/></svg>`;
const ICON_MORE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>`;
/* Rico's sparkle: a four-pointed star with a small one beside it (his pill in the top bar, his screen,
   and "Read the list" on Transfers), in the current text colour. Shayda Beauty draws it in shining gold,
   Shayda Cosmetic as yin and yang: the big star half black, half white around an S, with a dot of each. */
function ricoSparkSvg(color){
  const large = 'M10.5 3.5c.8 5.2 2.8 7.2 8 8-5.2.8-7.2 2.8-8 8-.8-5.2-2.8-7.2-8-8 5.2-.8 7.2-2.8 8-8Z';
  const small = 'M19 1.8c.35 2.1 1.1 2.85 3.2 3.2-2.1.35-2.85 1.1-3.2 3.2-.35-2.1-1.1-2.85-3.2-3.2 2.1-.35 2.85-1.1 3.2-3.2Z';
  return `<svg class="rico-spark" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="${color}">
    <path class="rico-basic rico-main" d="${large}"/><path class="rico-basic rico-small" d="${small}"/>
    <path class="rico-shine" d="M6.8 11c1.6-.6 2.6-1.6 3.1-3.1"/><path class="rico-gold" fill="url(#rico-gold)" stroke="#8a5f12" stroke-width=".55" d="${large}"/><path class="rico-gold" fill="url(#rico-gold)" stroke="#8a5f12" stroke-width=".4" d="${small}"/>
    <path class="rico-gold rico-glint" d="M10.5 6.2c.3 1.9 1 2.7 2.4 3.1"/>
    <path class="rico-yy rico-yy-light" d="${large}"/><path class="rico-yy rico-yy-dark" clip-path="url(#rico-yy)" d="${large}"/>
    <circle class="rico-yy rico-yy-dot-light" cx="10.5" cy="14" r=".72"/><circle class="rico-yy rico-yy-dot-dark" cx="10.5" cy="9" r=".72"/>
    <path class="rico-yy rico-yy-small" d="${small}"/><path class="rico-yy rico-yy-edge" d="${large}"/></svg>`;

}
const ICON_SPARKLE = ricoSparkSvg('currentColor');
/* Rico's glass orb (the same look as his screen), small, for every place that stands for him. */
const ORB_GLASS = `<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse class="orb-shine" cx="15.5" cy="12" rx="9" ry="5.2" transform="rotate(-28 15.5 12)"/><circle class="orb-ring" cx="20" cy="20" r="19.2"/><path class="orb-rim" d="M8.6 33.1A17.6 17.6 0 0 0 36.6 25.3"/><circle class="orb-glint" cx="27.5" cy="10.5" r="1.4"/></svg>`;
/* The top bar's Ask button (Rozh's pick T1): the same sparkle in red, yellow, green and blue. */
let gsparkN = 0;
/* Each copy gets its own ids: a copy in a hidden button kept the others from drawing (a square on phones). */
/* Rico's mark (2026-12-10): Ricotta green, a soft four-point spark with a light top edge. */
function gspark(){ const k = 'gs' + (++gsparkN); return `<svg class="gspark" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${k}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5FD38A"/><stop offset=".55" stop-color="#1FA35C"/><stop offset="1" stop-color="#0B7A47"/></linearGradient><linearGradient id="${k}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="M12 1.5c.75 5.4 4.6 9.25 10.5 10.5-5.9 1.25-9.75 5.1-10.5 10.5-.75-5.4-4.6-9.25-10.5-10.5C7.4 10.75 11.25 6.9 12 1.5z" fill="url(#${k}f)"/><path d="M12 1.5c.75 5.4 4.6 9.25 10.5 10.5-5.9 1.25-9.75 5.1-10.5 10.5-.75-5.4-4.6-9.25-10.5-10.5C7.4 10.75 11.25 6.9 12 1.5z" fill="url(#${k}h)"/></svg>`; }
/* Rico's mark everywhere else (2026-12-11, Rozh: the old dark star in a pale green circle was still in a few
   places): the same green spark as gspark(), painted from the gradients in index.html's rico-paints. */
const RICO_MARK_D = 'M12 1.5c.75 5.4 4.6 9.25 10.5 10.5-5.9 1.25-9.75 5.1-10.5 10.5-.75-5.4-4.6-9.25-10.5-10.5C7.4 10.75 11.25 6.9 12 1.5z';
const RICO_MARK = `<svg class="gspark rico-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${RICO_MARK_D}" fill="url(#rico-g-fill)"/><path d="${RICO_MARK_D}" fill="url(#rico-g-hi)"/></svg>`;
const ICON_ORB = `<span class="rico-bot rico-plain rico-orb rico-spark rico-g rico-ic-orb" aria-hidden="true">${RICO_MARK}</span>`;
/* Back to the top (the round button beside the tab bar) and a check mark (success, chosen options). */
const ICON_TO_TOP = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5.5 11.5 12 5l6.5 6.5"/></svg>`;
const ICON_LINK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>`;
const ICON_COPY = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/></svg>`;
const ICON_CHECK = `<svg class="ic-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
/* Open-crate icon used above the "nothing here yet" message in empty
   lists (Suppliers, Items, History, Record, Devices, Units, search). */
const ICON_EMPTY = `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l2.2-4.4A2 2 0 0 1 7 3.5h10a2 2 0 0 1 1.8 1.1L21 9"/><path d="M3 9v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9"/><path d="M3 9h18"/><path d="M9 13a3 3 0 0 0 6 0"/></svg>`;
const ICON_COMPUTER = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>`;
/* A phone (a signed-in device that isn't a computer) and a key (Admin -> PINs). */
const ICON_MOBILE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>`;
/* A shield (the privacy policy). */
const ICON_SHIELD = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6Z"/><path d="m9 12 2 2 4-4"/></svg>`;
const NAV_ICONS = {recipeItems:`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16l-1.5 12a2 2 0 0 1-2 1.8h-9a2 2 0 0 1-2-1.8z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`,
  minibar:`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-5 9 5v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 20v-6h8v6"/></svg>`,
  recipes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h12a3 3 0 0 1 3 3v14H6a3 3 0 0 1-3-3V5a1 1 0 0 1 1-1Zm0 12h15M7 8h8M7 11h6"/></svg>',
  stock: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="10.5" width="16" height="5" rx="1.5"/><path d="M4 18.5h16"/></svg>`,
  transfers: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/></svg>`,
  receipts: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`,
  order: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h14l-1.4 9.3a2 2 0 0 1-2 1.7H8.4a2 2 0 0 1-2-1.7L5 9Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/></svg>`,
  history: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>`,
  suppliers: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 17c0-1.7 1.3-3 3-3s3 1.3 3 3"/><path d="M14 10h4"/><path d="M14 14h4"/></svg>`,
  itemsAdmin: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6"/><path d="M9 12h6"/></svg>`,
  units: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7 2 13a3 3 0 0 0 6 0Z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0Z"/></svg>`,
  record: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/><path d="M9 7h6"/><path d="M9 11h6"/><path d="M9 15h4"/></svg>`,
  manage: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/></svg>`,
  admin: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-2.9 8.4-7 10-4.1-1.6-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>`,
  settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>`
};
/* Solid tab icons for the iPhone tab bar, like the iPhone's own (Drivn, 2026-12-07). The details inside an
   icon are cut out with a mask, so the glass of the bar shows through them. The computer sidebar keeps the
   outline icons above. */
const navFill = (id, body, cut = '')=>`<svg class="ic-fill" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${cut ? `<mask id="nvf-${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><g fill="none" stroke="#000" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${cut}</g></mask>` : ''}<g fill="currentColor"${cut ? ` mask="url(#nvf-${id})"` : ''}>${body}</g></svg>`;
const NAV_FILL = {
  order: navFill('order', '<path d="M4.6 8.2h14.8l-1.3 10.9A2.4 2.4 0 0 1 15.7 21H8.3a2.4 2.4 0 0 1-2.4-1.9Z"/><path d="M8.6 9.4V7.2a3.4 3.4 0 0 1 6.8 0v2.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>'),
  history: navFill('history', '<circle cx="12" cy="12" r="10"/>', '<path d="M12 6.6V12l3.4 2.6"/>'),
  receipts: navFill('receipts', '<path d="M6.2 2.5h11.6a1.2 1.2 0 0 1 1.2 1.2v17.6l-3.4-2.1-3.6 2.1-3.6-2.1L5 21.3V3.7a1.2 1.2 0 0 1 1.2-1.2Z"/>', '<path d="M9 8h6M9 11.8h6M9 15.6h3.4"/>'),
  transfers: navFill('transfers', '<path d="M3.8 8h14.4M14.6 4.2 18.4 8l-3.8 3.8M20.2 16H5.8M9.4 12.2 5.6 16l3.8 3.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  more: navFill('more', '<rect x="3.2" y="3.2" width="7.8" height="7.8" rx="2.3"/><rect x="13" y="3.2" width="7.8" height="7.8" rx="2.3"/><rect x="3.2" y="13" width="7.8" height="7.8" rx="2.3"/><rect x="13" y="13" width="7.8" height="7.8" rx="2.3"/>'),
  recipes: navFill('recipes', '<path d="M5 2.6h11.2A3.2 3.2 0 0 1 19.4 5.8V21.4H7a3.4 3.4 0 0 1-3.4-3.4V4a1.4 1.4 0 0 1 1.4-1.4Z"/>', '<path d="M5.4 17.6h12.4M8 7.6h7M8 11h5"/>'),
  recipeItems: navFill('items', '<path d="M3.2 8.2h17.6l-1.9 11.2A2 2 0 0 1 16.9 21H7.1a2 2 0 0 1-2-1.6Z"/><path d="M8.8 9.2V7.4a3.2 3.2 0 0 1 6.4 0v1.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>'),
  stock: navFill('stock', '<rect x="3.4" y="3.4" width="17.2" height="6" rx="1.8"/><rect x="3.4" y="10.6" width="17.2" height="6" rx="1.8"/><rect x="3.4" y="17.8" width="17.2" height="2.8" rx="1.4"/>'),
  record: navFill('record', '<rect x="5" y="2" width="14" height="20" rx="2.6"/>', '<path d="M8.8 7h6.4M8.8 11h6.4M8.8 15h4"/>'),
  manage: navFill('manage', '<path d="M12 2.4 21.2 7.5v9L12 21.6 2.8 16.5v-9Z"/>', '<path d="m3.4 7.8 8.6 4.8 8.6-4.8M12 12.6v8.6"/>'),
  admin: navFill('admin', '<path d="M12 2.4 19.6 5.6v5.4c0 4.9-3.1 8.9-7.6 10.6-4.5-1.7-7.6-5.7-7.6-10.6V5.6Z"/>', '<path d="m8.8 12 2.2 2.2 4.2-4.4"/>'),
  settings: navFill('settings', '<path d="M10.3 2.2h3.4l.6 2.7a7.6 7.6 0 0 1 1.9 1.1l2.6-.9 1.7 2.9-2 1.8a7.6 7.6 0 0 1 0 2.2l2 1.8-1.7 2.9-2.6-.9a7.6 7.6 0 0 1-1.9 1.1l-.6 2.7h-3.4l-.6-2.7a7.6 7.6 0 0 1-1.9-1.1l-2.6.9-1.7-2.9 2-1.8a7.6 7.6 0 0 1 0-2.2l-2-1.8 1.7-2.9 2.6.9a7.6 7.6 0 0 1 1.9-1.1Z"/>', '<circle cx="12" cy="12" r="2.6" fill="#000" stroke="none"/>'),
  minibar: navFill('minibar', '<path d="M12 2.8 21 8.4v10.8a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 19.2V8.4Z"/>', '<path d="M9.4 21v-5.4h5.2V21"/>')
};

/* A note on an item, saving a file, pinning an item, a calendar. */
const ICON_NOTE = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`;
const ICON_EDIT_ITEM = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8 8 16l1.2-4z"/></svg>`;
const ICON_DOWNLOAD = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>`;
const ICON_PIN = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 3l5 5-3 1-4 4 .5 5.5-2 2-4.5-4.5L3 21l-.5-.5 5-5L3 11l2-2 5.5.5 4-4z"/></svg>`;
const ICON_CALENDAR = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`;
/* A spreadsheet (the Transfers Excel file), a camera (a photo of a list) and a clock (a supplier's order cut-off). */
const ICON_SHEET = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 9v12"/></svg>`;
const ICON_CAMERA = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/></svg>`;
const ICON_PHONE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>`;
/* A speech bubble with an exclamation mark (Report a Problem) and a keyboard (Keyboard Shortcuts). */
const ICON_REPORT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M12 8v3.5"/><path d="M12 14.5h.01"/></svg>`;
const ICON_KEYBOARD = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8"/></svg>`;
/* Sort (arrows up and down) and Columns (three columns), for the tables in Manage. */
const ICON_SORT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16"/><path d="m3.5 7.5 3.5-3.5 3.5 3.5"/><path d="M17 20V4"/><path d="m13.5 16.5 3.5 3.5 3.5-3.5"/></svg>`;
const ICON_COLUMNS = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.2 4v16M14.8 4v16"/></svg>`;

/* An eye: look at the details (Stock). */
/* Food and Expenses on the Order screen: a bowl and a box. */
const ICON_FOOD = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18a9 9 0 0 1-18 0Z"/><path d="M8 8c0-1.5 1-2 1-3.5M12 8c0-1.5 1-2 1-3.5M16 8c0-1.5 1-2 1-3.5"/></svg>`;
const ICON_EXPENSE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>`;
const ICON_CLOSE_SM = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

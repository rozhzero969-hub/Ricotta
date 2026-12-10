// Gemini's photos of Ricotta Restaurant's forms (used by rico-helper.mjs; tested by
// scripts/rico-photo-smoke.mjs against a local fake form).
import { chromium } from "playwright";

/* One photo of the whole page. Ricotta Restaurant scrolls inside its own box, so one picture shows only
   what is on screen: Gemini scrolls that box from the top to the bottom, photographs it at each place,
   and joins the pieces into one tall picture (in a hidden browser of his own), so the whole receipt,
   from Receipt details to the Total, is in a single photo. If joining fails, the pieces are sent. */
let joiner = null;
export async function joinPhotos(pieces, height, geo) {
  joiner ??= await chromium.launch({ headless: true });
  const p = await joiner.newPage();
  try {
    return await p.evaluate(async ({ pieces, height, geo }) => {
      const imgs = await Promise.all(pieces.map((x) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = "data:image/png;base64," + x.b64; })));
      // Photo pixels per page point, taken from the photo itself and the box's real size on screen (its
      // border and scrollbar included), made at most 1400 wide so the photo stays small enough to send.
      const ratio = imgs[0].height / geo.rectH, fit = Math.min(1, 1400 / imgs[0].width), c = document.createElement("canvas");
      c.width = Math.round(imgs[0].width * fit); c.height = Math.round(height * ratio * fit);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      // Only the box's visible content is used. Each piece after the first loses its top 12 points (the
      // shadow of the page's header), and is lined up by its content: its top strip is slid up and down
      // until it matches the end of the piece before, pixel for pixel, so nothing shows twice or is cut.
      const tmp = document.createElement("canvas"), t = tmp.getContext("2d");
      let bottom = 0;
      imgs.forEach((img, k) => {
        const skip = k ? 12 : 0, sy = (geo.top + skip) * ratio, sh = (geo.view - skip) * ratio;
        let dy = Math.round((pieces[k].y + skip) * ratio * fit);
        if (k) {
          const strip = Math.round(36 * ratio * fit);
          tmp.width = c.width; tmp.height = strip;
          t.drawImage(img, 0, sy, img.width, strip / fit, 0, 0, c.width, strip);
          const a = t.getImageData(0, 0, c.width, strip).data;
          let best = dy, bestDiff = Infinity;
          for (let off = -Math.round(90 * ratio * fit); off <= Math.round(90 * ratio * fit); off++) {
            const y0 = dy + off;
            if (y0 < 0 || y0 + strip > bottom) continue;
            const b = g.getImageData(0, y0, c.width, strip).data;
            let d = 0;
            for (let i = 0; i < a.length; i += 28) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
            if (d < bestDiff) { bestDiff = d; best = y0; }
          }
          dy = best;
        }
        const dh = Math.round(sh * fit);
        g.drawImage(img, 0, sy, img.width, sh, 0, dy, c.width, dh);
        bottom = Math.max(bottom, dy + dh);
      });
      // The page's real end: whatever is below the last piece is cut off.
      if (bottom < c.height) { const out = document.createElement("canvas"); out.width = c.width; out.height = bottom; out.getContext("2d").drawImage(c, 0, 0); return out.toDataURL("image/jpeg", 0.82).split(",")[1]; }
      return c.toDataURL("image/jpeg", 0.82).split(",")[1];
    }, { pieces, height, geo });
  } finally { await p.close(); }
}
/* The photo a person approves must show the whole form, from Receipt details to the Total. Gemini
   scrolls the form's box to its real bottom (however long), checks it got there, and sends the picture
   in ordered pages of at most PAGE_PIECES screens each, so a very long form never needs one huge picture
   in memory. Each page carries its set, its place and its own id: the server shows (and lets a person
   approve) a set only once every page is there, and a page sent again after a lost answer is not added
   twice. Joining the pictures and sending them are separate steps: a lost answer never makes him join
   and send everything a second time. Returns true only when every page arrived. */
export const PAGE_PIECES = 8, MAX_PIECES = 120;
export async function capturePieces(page, { maxPieces = MAX_PIECES, endText } = {}) {
  const box = await page.evaluateHandle(() => {
    const all = [...document.querySelectorAll("main, div, section")].filter((el) => {
      const st = getComputedStyle(el);
      return /(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 40 && el.clientHeight > 200;
    });
    return all.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0] || null;
  });
  if (!(await box.evaluate((el) => !!el))) return { whole: (await page.screenshot({ type: "jpeg", quality: 80, fullPage: true })).toString("base64") };
  const geo = await box.evaluate((el) => ({ rectH: el.getBoundingClientRect().height, top: el.clientTop, view: el.clientHeight }));
  const view = geo.view, step = Math.max(200, view - 60), pieces = [];
  let height = await box.evaluate((el) => el.scrollHeight), reached = false;
  try {
    for (let y = 0; pieces.length < maxPieces; y += step) {
      // The form can grow while it is photographed (a late row): its height is read again each time.
      height = await box.evaluate((el) => el.scrollHeight);
      const want = Math.min(y, Math.max(0, height - view));
      // Scrolled at once (the page scrolls smoothly otherwise), and placed by where it really is, so
      // the pieces line up exactly when they are joined.
      const at = await box.evaluate(async (el, v) => {
        el.scrollTo({ top: v, behavior: "instant" });
        await new Promise(resolve => {
          const timeout = setTimeout(resolve, 180);
          requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timeout); resolve(); }));
        });
        return el.scrollTop;
      }, want);
      pieces.push({ y: at, b64: (await box.asElement().screenshot({ type: "png" })).toString("base64") });
      if (at >= height - view - 1) { reached = true; break; }
      if (want >= height - view && at < want - 1) break;   // the box would not scroll further: not the end
    }
    // The Total line (when asked for) must sit inside what was photographed.
    let endSeen = true;
    // (A Total outside the scrolling box, in a fixed footer, is not part of the box's photo either way.)
    if (endText) endSeen = await box.evaluate((el, src) => {
      const re = new RegExp(src), box = el.getBoundingClientRect();
      const hits = [...document.querySelectorAll("body *")].filter((n) => re.test(n.textContent || "") && ![...n.children].some((c) => re.test(c.textContent || "")));
      const hit = hits.pop();
      if (!hit) return false;
      if (!el.contains(hit)) return true;
      const r = hit.getBoundingClientRect();
      return r.bottom <= box.bottom + 1 && r.top >= box.top - 1;
    }, endText.source);
    return { pieces, height, geo, reached, endSeen };
  } finally { await box.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" })).catch(() => {}); }
}
/* The pieces, in pages of at most PAGE_PIECES screens, each joined into one picture. A page that can't
   be joined is sent as its pieces, each its own page, in the same order. */
export async function photoPages(cap, join = joinPhotos) {
  if (cap.whole) return [cap.whole];
  const out = [];
  for (let k = 0; k < cap.pieces.length; k += PAGE_PIECES) {
    const part = cap.pieces.slice(k, k + PAGE_PIECES), top = part[0].y;
    const h = (k + PAGE_PIECES >= cap.pieces.length ? cap.height : part.at(-1).y + cap.geo.view) - top;
    try { out.push(await join(part.map((x) => ({ ...x, y: x.y - top })), h, cap.geo)); }
    catch (e) { console.log(new Date().toLocaleTimeString(), "joining a page of the photo failed, sending its pieces:", e.message); out.push(...part.map((x) => x.b64)); }
    part.forEach((x) => { x.b64 = null; });   // let go of each screen once it is in a page
  }
  return out;
}

export async function closeJoiner() { await joiner?.close(); joiner = null; }

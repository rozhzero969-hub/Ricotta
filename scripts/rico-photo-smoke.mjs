// Gemini's approval photo (helper/photo.mjs) against a local fake receipt form with fake data:
// a short form, one needing far more than 12 screens, a form that will not scroll to its end, and the
// Total line. The joined pictures are read back (each row has its own colour band) to check the first
// item, the last item and the Total are in the output, in order, nothing missing.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { capturePieces, closeJoiner, joinPhotos, PAGE_PIECES, photoPages } from "../helper/photo.mjs";

const browser = await chromium.launch();
// Each row is 40px of one colour, its number written in it; the Total row is pure blue, after the last row.
const form = (rows, { stuck = false } = {}) => `<!doctype html><html><body style="margin:0">
<div id="box" style="height:600px;width:700px;overflow-y:auto;${stuck ? "" : ""}">
  <div style="height:40px;background:rgb(0,0,0);color:#fff">Receipt details</div>
  ${Array.from({ length: rows }, (_, i) => `<div class="row" style="height:40px;background:rgb(${(i * 37) % 200 + 40},${(i * 91) % 200 + 40},0);font:16px sans-serif">Item ${i + 1}</div>`).join("")}
  <div style="height:40px;background:rgb(0,0,255);color:#fff">Total: 123,000</div>
</div>
${stuck ? `<script>const b=document.getElementById('box');b.addEventListener('scroll',()=>{if(b.scrollTop>1200)b.scrollTop=1200;});</script>` : ""}
</body></html>`;

// Reads the colour in the middle of each 40px band of a joined picture (scaled to its own width).
async function bands(page, b64s) {
  return page.evaluate(async (list) => {
    const out = [];
    for (const b64 of list) {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = "data:image/jpeg;base64," + b64; });
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const x = 4, seen = [];
      for (let y = 2; y < img.height; y += 2) {
        const [r, gg, b] = g.getImageData(x, y, 1, 1).data;
        const key = `${Math.round(r / 16)},${Math.round(gg / 16)},${Math.round(b / 16)}`;
        if (seen.at(-1) !== key) seen.push(key);
      }
      out.push(seen);
    }
    return out;
  }, b64s);
}
const q = (r, g, b) => `${Math.round(r / 16)},${Math.round(g / 16)},${Math.round(b / 16)}`;
const rowKey = (i) => q((i * 37) % 200 + 40, (i * 91) % 200 + 40, 0);

try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const probe = await browser.newPage();

  // A form that fits on the screen (no scrolling box): one picture of the page.
  await page.setContent(form(8));
  assert.ok((await capturePieces(page)).whole, "a form that fits is one picture of the page");
  // Short form: a few screens, one page, everything in it.
  await page.setContent(form(20));
  let cap = await capturePieces(page, { endText: /^\s*Total:/ });
  assert.equal(cap.reached, true, "short form: reached the end");
  assert.equal(cap.endSeen, true, "short form: the Total is in the photo");
  let pages = await photoPages(cap);
  assert.equal(pages.length, 1);
  let seen = (await bands(probe, pages)).flat();
  assert.ok(seen.includes(q(0, 0, 0)) && seen.includes(rowKey(0)) && seen.includes(rowKey(19)) && seen.includes(q(0, 0, 255)), "short form: first item, last item and Total");

  // Long form: 400 rows (16,000px), about 30 screens: far more than the old limit of 12.
  await page.setContent(form(400));
  cap = await capturePieces(page, { endText: /^\s*Total:/ });
  assert.ok(cap.pieces.length > 12, `long form: ${cap.pieces.length} screens`);
  assert.equal(cap.reached, true, "long form: reached the very end");
  assert.equal(cap.endSeen, true, "long form: the Total is in the photo");
  const nPieces = cap.pieces.length;
  pages = await photoPages(cap);
  assert.equal(pages.length, Math.ceil(nPieces / PAGE_PIECES), "long form: ordered pages of at most " + PAGE_PIECES + " screens");
  assert.ok(cap.pieces.every((x) => x.b64 === null), "each screen is let go once it is in a page (bounded memory)");
  seen = (await bands(probe, pages)).flat();
  const order = [q(0, 0, 0), ...Array.from({ length: 400 }, (_, i) => rowKey(i)), q(0, 0, 255)];
  // Every row's colour appears, in order across the pages (a page may repeat the edge of the one before).
  let at = 0;
  for (const k of seen) if (k === order[at]) at++; else if (k === order[at + 1]) at += 2;
  assert.equal(at, order.length, `long form: all ${order.length} bands in order (got to ${at})`);

  // A form that will not scroll to its end: not reached, so photo() returns false (no photo to approve).
  await page.setContent(form(200, { stuck: true }));
  cap = await capturePieces(page, { endText: /^\s*Total:/ });
  assert.equal(cap.reached, false, "a form stuck half way is not taken as complete");

  // The old limit: 12 screens and it stopped, short of the end. With the same limit it now says so.
  await page.setContent(form(400));
  cap = await capturePieces(page, { maxPieces: 12, endText: /^\s*Total:/ });
  assert.equal(cap.reached, false, "stopping after 12 screens is reported as not complete");
  assert.equal(cap.endSeen, false, "and the Total is not in it");

  // Joining one page fails: its screens are sent each as its own page, in order, not dropped.
  await page.setContent(form(400));
  cap = await capturePieces(page, { endText: /^\s*Total:/ });
  let calls = 0;
  pages = await photoPages(cap, async (...a) => { if (++calls === 2) throw new Error("joiner crashed"); return joinPhotos(...a); });
  assert.equal(pages.length, Math.ceil(cap.pieces.length / PAGE_PIECES) - 1 + Math.min(PAGE_PIECES, cap.pieces.length - PAGE_PIECES), "a page that could not be joined is sent as its screens");

  console.log(`Approval photo PASS: short form, long form (${nPieces} screens in ${Math.ceil(nPieces / PAGE_PIECES)} pages, all ${order.length} rows and the Total in order), a stuck form and the old 12-screen stop reported as not complete, a failed join sent as its screens`);
} finally {
  await closeJoiner();
  await browser.close();
}

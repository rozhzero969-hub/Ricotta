// Read a zone's handwritten page for Smart Transfer (Rozh, 2026-12-15).
// The kitchen writes what a zone needs on paper, in Arabic or Sorani, often in a hurry. The app sends a
// photo of the page and the stock items that can be moved; the AI reads each line and matches it to one of
// those items. Nothing is added or moved here: the rows are suggestions the person checks and adds herself.
import { config } from "./assistant.ts";

const SONNET = "claude-sonnet-5-5", HAIKU = "claude-haiku-5-5", GEMINI = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 60_000;
export type PageRow = { written: string; item: string | null; qty: number | null; unit: string | null };

function prompt(zone: string, items: string[]) {
  return `This is a photo of a handwritten list from a restaurant kitchen. The zone "${zone}" wrote what it needs to be moved to it from the main storage today. The writing is Arabic or Kurdish Sorani (Arabic script), sometimes with English words, and it can be messy. Arabic-Indic digits (٠-٩) and Persian digits (۰-۹) are numbers. The page is often a table with columns such as the date, the item name (اسم المادة) and the quantity (الكمية).

Read every line that names an item, top to bottom, and match it to ONE item from the list below if you are reasonably sure. Use the exact name from the list. If you are not sure, set "item" to null. Never invent items that are not on the list.
For each line give:
- "written": what is written, copied as well as you can (short),
- "item": the exact list name or null,
- "qty": the amount as a number (convert Arabic digits; "نص" or "نصف" is 0.5), or null if there is none,
- "unit": the unit as written, translated to a short word such as kg, piece, box, carton, bag, bottle, or null.
Skip headings, dates, signatures and crossed-out lines.

Answer with JSON only, no other words: {"rows":[{"written":"...","item":"...","qty":1,"unit":"kg"}]}

Items that can be moved:
${items.join("\n")}`;
}
function parse(raw: string | null, allowed: Set<string>): PageRow[] | null {
  if (!raw) return null;
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: any;
  try { j = JSON.parse(m[0]); } catch { return null; }
  if (!Array.isArray(j?.rows)) return null;
  const clean = (v: unknown, n: number) => typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "";
  return j.rows.slice(0, 80).map((r: any) => {
    const item = typeof r?.item === "string" && allowed.has(r.item) ? r.item : null;
    const q = Number(r?.qty);
    return { written: clean(r?.written, 80), item, qty: Number.isFinite(q) && q > 0 && q < 1e6 ? Math.round(q * 1000) / 1000 : null, unit: clean(r?.unit, 20) || null };
  }).filter((r: PageRow) => r.written || r.item);
}
async function anthropic(key: string, model: string, photo: string, text: string) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo } }, { type: "text", text }] }] }),
  });
  if (!r.ok) { console.error("read page: anthropic", model, r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.content ?? []).map((c: any) => c.text ?? "").join("");
}
async function gemini(key: string, photo: string, text: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: photo } }, { text }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4000, responseMimeType: "application/json" } }),
  });
  if (!r.ok) { console.error("read page: gemini", r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
}

export async function readTransferPage(db: any, body: any): Promise<{ rows: PageRow[] } | { error: string; status: number }> {
  const photo = typeof body?.photo === "string" ? body.photo.replace(/^data:image\/jpeg;base64,/, "") : "";
  if (photo.length < 200 || photo.length > 6_000_000 || !photo.startsWith("/9j/") || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) return { error: "invalid_photo", status: 400 };
  const zone = typeof body?.zone === "string" ? body.zone.trim().slice(0, 80) : "";
  const items = Array.isArray(body?.items) ? [...new Set(body.items.filter((n: unknown) => typeof n === "string" && n.trim() && n.length <= 160).map((n: string) => n.trim()))].slice(0, 800) as string[] : [];
  if (!zone || !items.length) return { error: "invalid_input", status: 400 };
  const k = await config(db, true);
  if (!(k.anthropicKey || k.geminiKey)) return { error: "ai_off", status: 503 };
  const text = prompt(zone, items), allowed = new Set(items);
  const tries: (() => Promise<string | null>)[] = [];
  if (k.anthropicKey) tries.push(() => anthropic(k.anthropicKey, SONNET, photo, text), () => anthropic(k.anthropicKey, HAIKU, photo, text));
  if (k.geminiKey) tries.push(() => gemini(k.geminiKey, photo, text));
  for (const one of tries) {
    const rows = parse(await one().catch((e) => { console.error("read page failed", String((e as Error)?.name ?? "error")); return null; }), allowed);
    if (rows) return { rows };
  }
  return { error: "ai_unavailable", status: 503 };
}

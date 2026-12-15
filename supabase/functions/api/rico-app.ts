// Rico uses the app for the person (Rozh, 2026-12-15): "turn that setting off", "add this item", anything
// the person could do themselves. The app sends what is on the screen now (the buttons, fields and switches
// with their labels) and the steps done so far; the AI answers with ONE next step. The app does that step
// on the person's own screen, with the person's own access, so Rico can never do more than they can.
// Pressing anything that sends, deletes or signs out is always shown to the person first (rico-drive.js).
import { config } from "./assistant.ts";

const HAIKU = "claude-haiku-5-5", SONNET = "claude-sonnet-5-5", GEMINI = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 30_000;
export type AppStep = { do: "click" | "type" | "choose" | "go" | "scroll" | "done" | "stop"; id?: string; text?: string; option?: string; view?: string; dir?: string; say: string };

const clean = (v: unknown, n: number) => typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "";

function prompt(task: string, screen: any, steps: string[], lang: string) {
  const els = (Array.isArray(screen?.els) ? screen.els : []).slice(0, 220).map((e: any) =>
    `${clean(e?.id, 8)} | ${clean(e?.role, 16)} | ${clean(e?.label, 120)}${e?.state ? " | " + clean(e.state, 60) : ""}${e?.where ? " | in " + clean(e.where, 40) : ""}`).join("\n");
  const views = (Array.isArray(screen?.views) ? screen.views : []).map((v: unknown) => clean(v, 20)).filter(Boolean).join(", ");
  return `You are Rico, working the Ricotta Orders app (a restaurant ordering and stock app) for the signed-in person, like a person using their own screen. You do ONE step at a time and then see the screen again.

The person asked: "${clean(task, 600)}"

Screen now: ${clean(screen?.view, 30)}${screen?.title ? ` (${clean(screen.title, 80)})` : ""}${screen?.sheet ? `, an open panel: ${clean(screen.sheet, 80)}` : ""}
Screens this person can open: ${views}${views.includes("shift") ? " (\"shift\" opens the Shift workspace panel: Where stock went, Plan prep, Count stock, Barcodes, Order times, Missing deliveries; pick a part with its button at the top)" : ""}
Things on the screen (id | kind | label | state):
${els || "(nothing found)"}

Steps already done:
${steps.length ? steps.map((s, i) => `${i + 1}. ${clean(s, 200)}`).join("\n") : "(none yet)"}

Answer with JSON only, one of:
{"do":"click","id":"e12","say":"..."}            press a button, tab, switch, row or link
{"do":"type","id":"e4","text":"...","say":"..."} write in a field (replaces what is there)
{"do":"choose","id":"e7","option":"...","say":"..."} pick an option of a dropdown (its label)
{"do":"go","view":"settings","say":"..."}        open one of the screens listed above
{"do":"scroll","dir":"down","say":"..."}         see more of the screen (down or up)
{"do":"done","say":"..."}                        the task is finished
{"do":"stop","say":"..."}                        it can't be done (no access, not found, unclear)
"say" is a very short line for the person about this step, in ${lang === "ku" ? "Kurdish Sorani" : lang === "ar" ? "Arabic" : "English"}, plain words, no emojis. For done, say what you did; for stop, say why.
Rules: only use ids from the list. Check the screen before saying done (a switch shows on or off in its state). Never type a PIN or a password, never sign out. Keep to what was asked; don't change other things. If a step didn't change anything, try another way; after a few tries, stop.`;
}
function parse(raw: string | null, ids: Set<string>, views: Set<string>): AppStep | null {
  const m = raw?.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: any;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const d = String(j?.do ?? ""), say = clean(j?.say, 200);
  if (d === "done" || d === "stop") return { do: d, say: say || "" };
  if (d === "scroll") return { do: d, dir: j?.dir === "up" ? "up" : "down", say };
  if (d === "go") return views.has(String(j?.view)) ? { do: d, view: String(j.view), say } : null;
  if (!["click", "type", "choose"].includes(d) || !ids.has(String(j?.id))) return null;
  if (d === "type") return { do: d, id: String(j.id), text: typeof j?.text === "string" ? j.text.slice(0, 2000) : "", say };
  if (d === "choose") return { do: d, id: String(j.id), option: clean(j?.option, 160), say };
  return { do: "click", id: String(j.id), say };
}
async function anthropic(key: string, model: string, text: string) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: "user", content: text }] }),
  });
  if (!r.ok) { console.error("app step: anthropic", model, r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.content ?? []).map((c: any) => c.text ?? "").join("");
}
async function gemini(key: string, text: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 400, responseMimeType: "application/json" } }),
  });
  if (!r.ok) { console.error("app step: gemini", r.status); await r.body?.cancel(); return null; }
  return ((await r.json())?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
}

export async function appStep(db: any, body: any): Promise<{ step: AppStep } | { error: string; status: number }> {
  const task = clean(body?.task, 600), screen = body?.screen;
  if (!task || !screen || typeof screen !== "object") return { error: "invalid_input", status: 400 };
  const steps = Array.isArray(body?.steps) ? body.steps.slice(-30).map((s: unknown) => clean(s, 200)) : [];
  if (steps.length >= 30) return { step: { do: "stop", say: "" } };
  const k = await config(db, true);
  if (!(k.anthropicKey || k.geminiKey)) return { error: "ai_off", status: 503 };
  const lang = ["en", "ku", "ar"].includes(body?.lang) ? body.lang : "en";
  const text = prompt(task, screen, steps, lang);
  const ids = new Set<string>((Array.isArray(screen.els) ? screen.els : []).map((e: any) => String(e?.id ?? "")));
  const views = new Set<string>((Array.isArray(screen.views) ? screen.views : []).map((v: unknown) => String(v)));
  const tries: (() => Promise<string | null>)[] = [];
  // Fast first (a step should feel quick); the stronger model when the fast one gives nothing usable.
  if (k.anthropicKey) tries.push(() => anthropic(k.anthropicKey, HAIKU, text), () => anthropic(k.anthropicKey, SONNET, text));
  if (k.geminiKey) tries.push(() => gemini(k.geminiKey, text));
  for (const one of tries) {
    const step = parse(await one().catch((e) => { console.error("app step failed", String((e as Error)?.name ?? "error")); return null; }), ids, views);
    if (step) return { step };
  }
  return { error: "ai_unavailable", status: 503 };
}

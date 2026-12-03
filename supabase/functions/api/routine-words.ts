// Ricotta Assistant's reminder messages: when a reminder is saved, Ricotta Assistant writes the note it will send, in English,
// Kurdish and Arabic, so it reads like a message from him and not the words that were typed. Written once
// (Claude Haiku first, then Gemini), checked, and stored with the routine; null keeps the plain words.
import { config } from "./assistant.ts";

const TIMEOUT_MS = 9_000;
type Words = { en: string; ku: string; ar: string };

const PROMPT = (text: string, kind: string) => `You write the push notification Ricotta Assistant (a friendly restaurant assistant in Erbil, Iraq) sends when a ${kind === "ask" ? "scheduled question" : "reminder"} comes due.
What the person asked to be reminded about: """${text}"""
Write one short, warm, natural message to them, like a helpful colleague, in second person. Say what to do, clearly. Keep names, numbers and supplier or item names exactly as given.
Return JSON only: {"en": "...", "ku": "...", "ar": "..."} where en is English, ku is Kurdish Sorani in Arabic script, ar is Arabic.
Rules: at most 140 characters each; one or two sentences; no emojis; no dashes used as punctuation; no quotes around the task; do not mention that it is a reminder app or AI.`;

export function cleanWords(reply: unknown): Words | null {
  const r = reply as any;
  const out: any = {};
  for (const k of ["en", "ku", "ar"]) {
    const v = typeof r?.[k] === "string" ? r[k].replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim() : "";
    if (!v || v.length > 180 || /[<>]/.test(v)) return null;
    out[k] = v;
  }
  if (!/[؀-ۿ]/.test(out.ku) || !/[؀-ۿ]/.test(out.ar) || !/[A-Za-z]/.test(out.en)) return null;
  return out;
}

export async function reminderWords(db: any, text: string, kind: string, deps: { keys?: any; fetcher?: typeof fetch } = {}): Promise<Words | null> {
  try {
    const k = deps.keys ?? await config(db, true), f = deps.fetcher ?? fetch;
    const prompt = PROMPT(text.slice(0, 200), kind);
    const parse = (s: string) => { try { return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)); } catch { return null; } };
    if (k.anthropicKey) {
      const r = await f("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "content-type": "application/json", "x-api-key": k.anthropicKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 400, messages: [{ role: "user", content: prompt }] }),
      }).catch(() => null);
      const w = r?.ok ? cleanWords(parse(((await r.json())?.content ?? []).map((c: any) => c.text ?? "").join(""))) : null;
      if (w) return w;
    }
    if (k.geminiKey) {
      const r = await f("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
        method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "content-type": "application/json", "x-goog-api-key": k.geminiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }),
      }).catch(() => null);
      const w = r?.ok ? cleanWords(parse(((await r.json())?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join(""))) : null;
      if (w) return w;
    }
  } catch { /* the plain words are used */ }
  return null;
}

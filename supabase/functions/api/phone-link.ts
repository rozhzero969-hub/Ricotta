// A person's own phone number, linked to Ricotta Orders with a 6-digit code (2026-12-10), used by index.ts:
//   GET    phone                    {linked, pending, channels}
//   POST   phone/code               {phone, channel}   sends a code by WhatsApp or SMS
//   POST   phone/verify             {code}             links the number when the code is right
//   DELETE phone                                       unlinks it
// Only a hash of the code is kept. A code works once, for 10 minutes; 5 wrong tries lock it for 15 minutes;
// at most one code a minute and 6 a day per person. WhatsApp uses the business number the app already has
// (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID; WHATSAPP_OTP_TEMPLATE when an approved code template exists). SMS
// uses Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM). Every key stays on the server.

const CODE_MS = 10 * 60_000, LOCK_MS = 15 * 60_000, RESEND_MS = 60_000, MAX_TRIES = 5, MAX_A_DAY = 6;
const env = (k: string) => Deno.env.get(k) ?? "";
export const channelsReady = () => ({
  whatsapp: !!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID")),
  sms: !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && env("TWILIO_FROM")),
});

/* +964 750 123 4567, 0750 123 4567, 00964..., 750...: one form, +digits. Iraq is assumed for a local number. */
export function normalPhone(raw: unknown): string | null {
  let s = String(raw ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  s = s.replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^07\d{9}$/.test(s)) s = "+964" + s.slice(1);
  else if (/^7\d{9}$/.test(s)) s = "+964" + s;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
const baghdadDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
async function codeHash(account: string, phone: string, code: string) {
  const pepper = env("CRON_SECRET") || env("SUPABASE_SERVICE_ROLE_KEY");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${pepper}|${account}|${phone}|${code}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
// Every 6-digit code equally likely: draws above the last whole million are thrown away (rejection sampling).
const CODE_LIMIT = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
function newCode() {
  const buf = new Uint32Array(1);
  for (;;) { crypto.getRandomValues(buf); if (buf[0] < CODE_LIMIT) return String(buf[0] % 1_000_000).padStart(6, "0"); }
}
const WORDS: Record<string, (c: string) => string> = {
  en: (c) => `Your Ricotta Orders code is ${c}. It works for 10 minutes. Don't share it.`,
  ku: (c) => `کۆدی ریکۆتا ئۆردەرز: ${c}. بۆ ١٠ خولەک کار دەکات. بە کەسی مەدە.`,
  ar: (c) => `رمز Ricotta Orders هو ${c}. صالح لمدة 10 دقائق. لا تشاركه.`,
};

/* The result is a short reason the app can explain, never the provider's own message. */
async function sendWhatsApp(to: string, code: string, lang: string): Promise<string | null> {
  const token = env("WHATSAPP_TOKEN"), phoneId = env("WHATSAPP_PHONE_ID"), template = env("WHATSAPP_OTP_TEMPLATE");
  const body = template
    ? { messaging_product: "whatsapp", to: to.slice(1), type: "template", template: { name: template, language: { code: env("WHATSAPP_OTP_LANG") || "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: code }] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }] } }
    : { messaging_product: "whatsapp", to: to.slice(1), type: "text", text: { body: (WORDS[lang] ?? WORDS.en)(code) } };
  try {
    const res = await fetch(`https://graph.facebook.com/v26.0/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (res.ok) { await res.body?.cancel(); return null; }
    const e = await res.json().catch(() => ({}));
    const c = Number(e?.error?.code);
    // 131047: outside the 24-hour window (no template); 131030: not an allowed test number; 132001: no template.
    return c === 131047 || c === 132001 ? "whatsapp_window" : c === 131030 ? "whatsapp_not_allowed" : res.status === 401 ? "whatsapp_key" : "send_failed";
  } catch { return "send_failed"; }
}
async function sendSms(to: string, code: string, lang: string): Promise<string | null> {
  const sid = env("TWILIO_ACCOUNT_SID"), auth = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_FROM");
  const form = new URLSearchParams({ To: to, Body: (WORDS[lang] ?? WORDS.en)(code) });
  if (from.startsWith("MG")) form.set("MessagingServiceSid", from); else form.set("From", from);
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: "Basic " + btoa(`${sid}:${auth}`), "Content-Type": "application/x-www-form-urlencoded" }, body: form,
    });
    await res.body?.cancel();
    return res.ok ? null : res.status === 401 ? "sms_key" : "send_failed";
  } catch { return "send_failed"; }
}

type Ctx = { db: any; json: (b: unknown, status?: number) => Response; fail: (code: string, status?: number) => Response; account: string };
const masked = (p: string) => p.slice(0, 4) + " ••• " + p.slice(-4);

export async function phoneRoute(c: Ctx, M: string, path: string, b: any, send = { whatsapp: sendWhatsApp, sms: sendSms }): Promise<Response | null> {
  const { db, json, fail, account } = c;
  const links = () => db.from("app_phone_links"), codes = () => db.from("app_phone_codes");
  if (M === "GET" && path === "phone") {
    const [l, p] = await Promise.all([links().select("phone,channel,verified_at").eq("account", account).maybeSingle(), codes().select("phone,channel,expires_at,locked_until,sent_at").eq("account", account).maybeSingle()]);
    if (l.error || p.error) return fail("load_failed", 503);
    const pending = p.data && Date.parse(p.data.expires_at) > Date.now() ? { phone: p.data.phone, channel: p.data.channel, expiresAt: p.data.expires_at, sentAt: p.data.sent_at } : null;
    return json({ linked: l.data ? { phone: l.data.phone, masked: masked(l.data.phone), channel: l.data.channel, verifiedAt: l.data.verified_at } : null, pending, channels: channelsReady() });
  }
  if (M === "DELETE" && path === "phone") {
    const { error } = await links().delete().eq("account", account);
    return error ? fail("save_failed", 503) : json({ ok: true });
  }
  if (M === "POST" && path === "phone/code") {
    const phone = normalPhone(b?.phone), channel = b?.channel === "sms" ? "sms" : b?.channel === "whatsapp" ? "whatsapp" : null;
    if (!phone || !channel) return fail("invalid_phone");
    if (!channelsReady()[channel]) return fail("channel_unavailable", 503);
    const old = await codes().select("sent_at,locked_until,sends_today,sends_day").eq("account", account).maybeSingle();
    if (old.error) return fail("load_failed", 503);
    const now = Date.now(), day = baghdadDay();
    if (old.data?.locked_until && Date.parse(old.data.locked_until) > now) return json({ error: "locked", until: old.data.locked_until }, 423);
    if (old.data && now - Date.parse(old.data.sent_at) < RESEND_MS) return json({ error: "wait", retryAt: new Date(Date.parse(old.data.sent_at) + RESEND_MS).toISOString() }, 429);
    const today = old.data && old.data.sends_day === day ? Number(old.data.sends_today) || 0 : 0;
    if (today >= MAX_A_DAY) return fail("too_many_codes", 429);
    const code = newCode(), lang = ["ku", "ar"].includes(b?.lang) ? b.lang : "en";
    const problem = await send[channel](phone, code, lang);
    if (problem) return fail(problem, 502);
    const { error } = await codes().upsert({ account, phone, channel, code_hash: await codeHash(account, phone, code), expires_at: new Date(now + CODE_MS).toISOString(),
      attempts: 0, sent_at: new Date(now).toISOString(), sends_today: today + 1, sends_day: day, locked_until: null }, { onConflict: "account" });
    if (error) return fail("save_failed", 503);
    return json({ sent: true, phone, channel, expiresAt: new Date(now + CODE_MS).toISOString(), retryAt: new Date(now + RESEND_MS).toISOString() });
  }
  if (M === "POST" && path === "phone/verify") {
    const code = String(b?.code ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return fail("wrong_code");
    const row = await codes().select("*").eq("account", account).maybeSingle();
    if (row.error) return fail("load_failed", 503);
    const r = row.data, now = Date.now();
    if (!r) return fail("no_code", 400);
    if (r.locked_until && Date.parse(r.locked_until) > now) return json({ error: "locked", until: r.locked_until }, 423);
    if (Date.parse(r.expires_at) <= now) return fail("code_expired", 410);
    if (!sameText(await codeHash(account, r.phone, code), r.code_hash)) {
      const tries = (Number(r.attempts) || 0) + 1, lock = tries >= MAX_TRIES;
      // Only counts when the row is still the one read (two wrong tries at once both count).
      await codes().update({ attempts: tries, ...(lock ? { locked_until: new Date(now + LOCK_MS).toISOString(), expires_at: new Date(now).toISOString() } : {}) }).eq("account", account).eq("attempts", r.attempts);
      return lock ? json({ error: "locked", until: new Date(now + LOCK_MS).toISOString() }, 423) : json({ error: "wrong_code", left: MAX_TRIES - tries }, 400);
    }
    // Used once: the row goes first, so a second try with the same code finds nothing.
    const used = await codes().delete().eq("account", account).eq("code_hash", r.code_hash).select("account");
    if (used.error) return fail("save_failed", 503);
    if (!used.data?.length) return fail("no_code", 400);
    const { error } = await links().upsert({ account, phone: r.phone, channel: r.channel, verified_at: new Date(now).toISOString() }, { onConflict: "account" });
    if (error) return fail("save_failed", 503);
    return json({ linked: { phone: r.phone, masked: masked(r.phone), channel: r.channel, verifiedAt: new Date(now).toISOString() } });
  }
  return null;
}

// Connections (2026-12-10): other apps and websites Rico may use, set up by Rozh in Admin > Connections.
//   GET    connections                       (rozha) the list, Google's state, and whether Google can be set up
//   POST   connections                       (rozha) {name, url}         a website that receives updates (https only)
//   PUT    connections/:id                   (rozha) {enabled}
//   DELETE connections/:id                   (rozha)
//   POST   connections/:id/send              (rozha) {message, data?}    sends one update to that website
//   POST   connections/:id/test              (rozha)
//   POST   google/start                      (rozha) -> {url}            Google's sign-in page
//   GET    google/callback                   (Google, no session)        checks the one-time state, keeps the tokens
//   POST   connections/google/calendar       (rozha) {title, start, end?, note?}
//   POST   connections/google/sheet-append   (rozha) {spreadsheet, range, rows}
// Google's tokens and the app's Google secret stay on the server (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
// the app only ever sees names, states and results. Rico reads (Calendar, Sheets, Gmail, Drive) straight
// away; anything that writes or sends shows a card first.

const env = (k: string) => Deno.env.get(k) ?? "";
export const googleReady = () => !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
const redirectUri = () => `${env("SUPABASE_URL")}/functions/v1/api/google/callback`;
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/drive.metadata.readonly"];
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
const randomHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

/* A website address that is public and https: no local, private or link-local hosts, no user:password. */
export function safeUrl(raw: unknown): string | null {
  let u: URL;
  try { u = new URL(String(raw ?? "").trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.href.length > 500) return null;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") || h === "localhost" || /\.(local|internal|localhost|lan|home|corp)$/.test(h)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return null;
  }
  if (h.includes(":")) return null;   // IPv6 literals: none needed
  return u.href;
}

type Ctx = { db: any; json: (b: unknown, status?: number) => Response; fail: (code: string, status?: number) => Response; account: string; rozha: boolean };
const conns = (db: any) => db.from("app_connections");
const view = (r: any) => ({ id: r.id, kind: r.kind, name: r.name, host: r.url ? new URL(r.url).hostname : null, enabled: r.enabled,
  email: r.kind === "google" ? r.tokens?.email ?? null : undefined, scopes: r.kind === "google" ? r.scopes : undefined,
  lastUsedAt: r.last_used_at, lastStatus: r.last_status, createdAt: r.created_at });

async function postToWebsite(db: any, row: any, payload: unknown): Promise<string | null> {
  const url = safeUrl(row.url);
  if (!url) return "bad_url";
  let status = "failed";
  try {
    const res = await fetch(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", "User-Agent": "RicottaOrders/1" }, body: JSON.stringify(payload) });
    await res.body?.cancel();
    status = res.ok ? "ok" : `http_${res.status}`;
  } catch { status = "unreachable"; }
  await conns(db).update({ last_used_at: new Date().toISOString(), last_status: status }).eq("id", row.id);
  return status === "ok" ? null : status;
}

/* ---------- Google ---------- */
async function googleRow(db: any) {
  const { data, error } = await conns(db).select("*").eq("id", "google").maybeSingle();
  if (error) throw new Error("load_failed");
  return data && data.enabled && data.tokens?.refresh_token ? data : null;
}
async function googleToken(db: any): Promise<string | null> {
  const row = await googleRow(db);
  if (!row || !googleReady()) return null;
  const t = row.tokens;
  if (t.access_token && Number(t.expires_at) > Date.now() + 60_000) return t.access_token;
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: t.refresh_token, grant_type: "refresh_token" }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) {
    await conns(db).update({ last_status: j.error === "invalid_grant" ? "reconnect" : "token_failed", updated_at: new Date().toISOString() }).eq("id", "google");
    return null;
  }
  await conns(db).update({ tokens: { ...t, access_token: j.access_token, expires_at: Date.now() + Number(j.expires_in || 3600) * 1000 }, updated_at: new Date().toISOString() }).eq("id", "google");
  return j.access_token;
}
async function gfetch(db: any, url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: any }> {
  const token = await googleToken(db);
  if (!token) return { ok: false, status: 401, body: { error: "not_connected" } };
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const body = await res.json().catch(() => ({}));
  await conns(db).update({ last_used_at: new Date().toISOString(), last_status: res.ok ? "ok" : `http_${res.status}` }).eq("id", "google");
  return { ok: res.ok, status: res.status, body };
}
const sheetId = (s: unknown) => { const x = String(s ?? "").trim(); return /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(x)?.[1] ?? (/^[A-Za-z0-9_-]{20,}$/.test(x) ? x : null); };
const okRange = (r: unknown) => { const x = clean(r, 120); return x && !/[\u0000-\u001f]/.test(x) ? x : null; };
/* "2026-12-12T10:00" or with seconds/offset: a time in Erbil when no offset is given. */
function erbilTime(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?(Z|[+-]\d{2}:\d{2})?$/.exec(s);
  if (!m) return null;
  const iso = `${m[1]}T${m[2] ?? "09"}:${m[3] ?? "00"}:00${m[4] ?? "+03:00"}`;
  return isNaN(Date.parse(iso)) ? null : new Date(iso).toISOString();
}

export async function googleCalendarAdd(db: any, b: any) {
  const title = clean(b?.title, 200), start = erbilTime(b?.start);
  if (!title || !start) return { error: "invalid_event" };
  const end = erbilTime(b?.end) ?? new Date(Date.parse(start) + 60 * 60_000).toISOString();
  if (Date.parse(end) <= Date.parse(start)) return { error: "invalid_event" };
  const r = await gfetch(db, "https://www.googleapis.com/calendar/v3/calendars/primary/events", { method: "POST",
    body: JSON.stringify({ summary: title, description: clean(b?.note, 1000) || undefined, start: { dateTime: start, timeZone: "Asia/Baghdad" }, end: { dateTime: end, timeZone: "Asia/Baghdad" } }) });
  return r.ok ? { added: true, link: typeof r.body?.htmlLink === "string" && r.body.htmlLink.startsWith("https://") ? r.body.htmlLink : null } : { error: r.status === 401 ? "not_connected" : "google_failed" };
}
export async function googleSheetAppend(db: any, b: any) {
  const id = sheetId(b?.spreadsheet), range = okRange(b?.range) || "A1";
  const rows = Array.isArray(b?.rows) ? b.rows.slice(0, 50).map((r: unknown) => (Array.isArray(r) ? r : [r]).slice(0, 26).map((c) => typeof c === "number" && Number.isFinite(c) ? c : clean(c, 500))) : [];
  if (!id || !rows.length) return { error: "invalid_sheet" };
  const r = await gfetch(db, `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values: rows }) });
  return r.ok ? { added: rows.length } : { error: r.status === 401 ? "not_connected" : r.status === 404 ? "sheet_not_found" : "google_failed" };
}

const CALLBACK_PAGE = (ok: boolean) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ricotta Orders</title>
<style>body{margin:0;font:17px/1.5 -apple-system,system-ui,sans-serif;background:#F2F2F7;color:#000;display:grid;place-items:center;min-height:100vh}main{background:#fff;border-radius:22px;padding:28px;max-width:360px;text-align:center}b{display:block;font-size:22px;margin-bottom:6px}</style></head>
<body><main><b>${ok ? "Google is connected" : "Google was not connected"}</b>${ok ? "Rico can use your Calendar, Sheets, Drive and Gmail now. You can close this page." : "Please go back to Ricotta Orders and try again."}</main></body></html>`;

export async function googleCallback(db: any, req: Request): Promise<Response> {
  const page = (ok: boolean, status = 200) => new Response(CALLBACK_PAGE(ok), { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" } });
  const q = new URL(req.url).searchParams, state = q.get("state") ?? "", code = q.get("code") ?? "";
  if (!/^[0-9a-f]{40}$/.test(state) || !code || code.length > 1000 || !googleReady()) return page(false, 400);
  // The state works once, for 15 minutes, and only for the sign-in Rozh started.
  const used = await db.from("app_oauth_states").delete().eq("state", state).gte("created_at", new Date(Date.now() - 15 * 60_000).toISOString()).select("account");
  if (used.error || !used.data?.length || used.data[0].account !== "rozha") return page(false, 400);
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri(), grant_type: "authorization_code" }) });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) return page(false, 502);
  const old = await conns(db).select("tokens").eq("id", "google").maybeSingle();
  const refresh = t.refresh_token || old.data?.tokens?.refresh_token;
  if (!refresh) return page(false, 502);
  let email: string | null = null;
  try {
    const u = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(8_000) });
    const j = await u.json().catch(() => ({}));
    email = typeof j.email === "string" ? j.email.slice(0, 200) : null;
  } catch { /* the address is only shown in Admin */ }
  const scopes = String(t.scope ?? "").split(/\s+/).filter((s) => SCOPES.includes(s));
  const { error } = await conns(db).upsert({ id: "google", kind: "google", name: "Google", url: null, enabled: true, added_by: "rozha", scopes,
    tokens: { refresh_token: refresh, access_token: t.access_token, expires_at: Date.now() + Number(t.expires_in || 3600) * 1000, email },
    updated_at: new Date().toISOString(), last_status: "ok" }, { onConflict: "id" });
  return error ? page(false, 503) : page(true);
}

export async function connectionsRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, rozha } = c;
  if (!(path === "connections" || path.startsWith("connections/") || path === "google/start")) return null;
  if (!rozha) return fail("forbidden", 403);
  if (M === "GET" && path === "connections") {
    const { data, error } = await conns(db).select("*").order("created_at");
    if (error) return fail("load_failed", 503);
    const rows = data ?? [];
    const g = rows.find((r: any) => r.id === "google");
    return json({ websites: rows.filter((r: any) => r.kind === "webhook").map(view),
      google: { ready: googleReady(), connected: !!(g && g.tokens?.refresh_token), enabled: g ? g.enabled : false, email: g?.tokens?.email ?? null, scopes: g?.scopes ?? [], lastStatus: g?.last_status ?? null, lastUsedAt: g?.last_used_at ?? null } });
  }
  if (M === "POST" && path === "google/start") {
    if (!googleReady()) return fail("google_not_set_up", 503);
    const state = randomHex(20);
    await db.from("app_oauth_states").delete().lt("created_at", new Date(Date.now() - 60 * 60_000).toISOString());
    const { error } = await db.from("app_oauth_states").insert({ state, account: "rozha" });
    if (error) return fail("save_failed", 503);
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search = new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), redirect_uri: redirectUri(), response_type: "code", scope: SCOPES.join(" "),
      access_type: "offline", prompt: "consent", include_granted_scopes: "true", state }).toString();
    return json({ url: u.href });
  }
  if (M === "POST" && path === "connections/google/calendar") { const r = await googleCalendarAdd(db, b); return r.error ? fail(r.error, r.error === "not_connected" ? 409 : 400) : json(r); }
  if (M === "POST" && path === "connections/google/sheet-append") { const r = await googleSheetAppend(db, b); return r.error ? fail(r.error, r.error === "not_connected" ? 409 : 400) : json(r); }
  if (M === "POST" && path === "connections") {
    const name = clean(b?.name, 60), url = safeUrl(b?.url);
    if (!name || !url) return fail("invalid_input");
    const count = await conns(db).select("id", { count: "exact", head: true }).eq("kind", "webhook");
    if (count.error) return fail("load_failed", 503);
    if ((count.count ?? 0) >= 20) return fail("too_many", 409);
    const { data, error } = await conns(db).insert({ id: "w" + randomHex(6), kind: "webhook", name, url, added_by: c.account }).select("*").single();
    return error ? fail("save_failed", 503) : json(view(data));
  }
  const m = /^connections\/(w[0-9a-f]{12}|google)(\/send|\/test)?$/.exec(path);
  if (!m) return fail("not_found", 404);
  const id = m[1];
  if (M === "PUT" && !m[2]) {
    if (typeof b?.enabled !== "boolean") return fail("invalid_input");
    const { data, error } = await conns(db).update({ enabled: b.enabled, updated_at: new Date().toISOString() }).eq("id", id).select("*").maybeSingle();
    return error ? fail("save_failed", 503) : data ? json(view(data)) : fail("not_found", 404);
  }
  if (M === "DELETE" && !m[2]) {
    const { error } = await conns(db).delete().eq("id", id);
    return error ? fail("save_failed", 503) : json({ ok: true });
  }
  if (M === "POST" && m[2] && id !== "google") {
    const { data: row, error } = await conns(db).select("*").eq("id", id).maybeSingle();
    if (error) return fail("load_failed", 503);
    if (!row) return fail("not_found", 404);
    if (!row.enabled) return fail("connection_off", 409);
    const payload = m[2] === "/test"
      ? { type: "test", from: "Ricotta Orders", at: new Date().toISOString() }
      : { type: "message", from: "Ricotta Orders", by: c.account, message: clean(b?.message, 2000), data: b?.data && typeof b.data === "object" && JSON.stringify(b.data).length <= 8000 ? b.data : undefined, at: new Date().toISOString() };
    if (m[2] === "/send" && !(payload as any).message) return fail("invalid_input");
    const problem = await postToWebsite(db, row, payload);
    return problem ? json({ error: "send_failed", status: problem }, 502) : json({ sent: true });
  }
  return fail("not_found", 404);
}

/* ---------- Rico's tools (Rozh only: her Google account and her websites) ---------- */
export const CONNECTION_TOOLS = [
  { name: "connections", description: "Rozh's connected apps and websites (Admin > Connections): whether Google is connected and which websites can receive updates.", input_schema: { type: "object", properties: {} } },
  { name: "google_calendar", description: "Rozh's Google Calendar: upcoming events for the next N days (default 7, at most 31).", input_schema: { type: "object", properties: { days: { type: "integer" } } } },
  { name: "google_calendar_add", description: "Show a card to add an event to Rozh's Google Calendar (deliveries, supplier visits, reminders). Times are Erbil time, like 2026-12-12T10:00. Added only when she taps Add.",
    input_schema: { type: "object", properties: { title: { type: "string" }, start: { type: "string" }, end: { type: "string" }, note: { type: "string" } }, required: ["title", "start"] } },
  { name: "google_sheets", description: "Read cells from one of Rozh's Google Sheets (its link or id, and a range like Sheet1!A1:F40).", input_schema: { type: "object", properties: { spreadsheet: { type: "string" }, range: { type: "string" } }, required: ["spreadsheet"] } },
  { name: "google_sheets_append", description: "Show a card to add rows at the end of a Google Sheet. Added only when she taps Add.",
    input_schema: { type: "object", properties: { spreadsheet: { type: "string" }, range: { type: "string" }, rows: { type: "array", items: { type: "array", items: {} }, maxItems: 50 } }, required: ["spreadsheet", "rows"] } },
  { name: "gmail_search", description: "Search Rozh's Gmail (read only), with Gmail's own search words like 'from:supplier invoice newer_than:7d'. Returns sender, subject, date and a short snippet.", input_schema: { type: "object", properties: { query: { type: "string" }, max: { type: "integer" } } } },
  { name: "drive_search", description: "Find files in Rozh's Google Drive by name (read only). Returns names, types, dates and links.", input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "send_to_website", description: "Show a card to send one update to a website Rozh connected in Admin > Connections (for example her own sheet script or another app). Sent only when she taps Send.",
    input_schema: { type: "object", properties: { connection: { type: "string", description: "The website's name" }, message: { type: "string" } }, required: ["connection", "message"] } },
];
export const CONNECTION_TOOL_NAMES = new Set(CONNECTION_TOOLS.map((t) => t.name));
export const CONNECTION_READ_TOOLS = ["connections", "google_calendar", "google_sheets", "gmail_search", "drive_search"];
export const CONNECTION_MANUAL = `- Connections (Rozh only): her Google Calendar, Sheets, Drive and Gmail, and websites she added in Admin > Connections. Reading is straight away (google_calendar, google_sheets, gmail_search, drive_search); adding an event, adding sheet rows or sending to a website shows a card first. If Google isn't connected, say she can connect it in Admin > Connections. Never read or quote more of an email than needed.`;

type Emit = (e: any) => void;
const cardId = () => "c" + crypto.randomUUID().slice(0, 8);
const short = (s: unknown, n: number) => clean(s, n);

export async function runConnectionTool(db: any, w: any, name: string, a: any, emit: Emit): Promise<unknown> {
  if (w.account !== "rozha") return { error: "no_access", note: "Connections are Rozh's own (her Google account and websites). Say so briefly." };
  try {
    if (name === "connections") {
      const { data, error } = await conns(db).select("*");
      if (error) return { error: "load_failed" };
      const g = (data ?? []).find((r: any) => r.id === "google");
      return { google: g?.tokens?.refresh_token ? (g.enabled ? `connected (${g.tokens.email ?? "Google"})` : "switched off") : googleReady() ? "not connected: Admin > Connections" : "not set up yet",
        websites: (data ?? []).filter((r: any) => r.kind === "webhook").map((r: any) => ({ name: r.name, on: r.enabled, last: r.last_status })) };
    }
    if (name === "send_to_website") {
      const want = String(a?.connection ?? "").toLowerCase().trim(), message = short(a?.message, 2000);
      const { data, error } = await conns(db).select("id,name,enabled,kind").eq("kind", "webhook");
      if (error) return { error: "load_failed" };
      const row = (data ?? []).find((r: any) => r.name.toLowerCase() === want) ?? (data ?? []).find((r: any) => r.name.toLowerCase().includes(want));
      if (!row) return { error: "unknown_connection", websites: (data ?? []).map((r: any) => r.name) };
      if (!row.enabled) return { error: "connection_off", note: "That website is switched off in Admin > Connections." };
      if (!message) return { error: "Write the message." };
      emit({ type: "proposal", proposal: { id: cardId(), kind: "webhook_send", connectionId: row.id, connection: row.name, message } });
      return { shown: true, note: "A card is on screen; it is sent when she taps Send." };
    }
    if (name === "google_calendar_add") {
      const title = short(a?.title, 200), start = erbilTime(a?.start), end = a?.end ? erbilTime(a.end) : null;
      if (!title || !start || (a?.end && !end) || (end && Date.parse(end) <= Date.parse(start))) return { error: "Give a title and a start like 2026-12-12T10:00 (Erbil time); the end must be after the start." };
      if (!(await googleRow(db))) return { error: "not_connected", note: "Google isn't connected. She can connect it in Admin > Connections." };
      emit({ type: "proposal", proposal: { id: cardId(), kind: "calendar_add", title, start, end, note: short(a?.note, 1000) } });
      return { shown: true, note: "A card is on screen; the event is added when she taps Add." };
    }
    if (name === "google_sheets_append") {
      const id = sheetId(a?.spreadsheet), rows = Array.isArray(a?.rows) ? a.rows.slice(0, 50) : [];
      if (!id || !rows.length) return { error: "Give the sheet's link and at least one row." };
      if (!(await googleRow(db))) return { error: "not_connected", note: "Google isn't connected. She can connect it in Admin > Connections." };
      emit({ type: "proposal", proposal: { id: cardId(), kind: "sheet_append", spreadsheet: id, range: okRange(a?.range) || "A1", rows: rows.map((r: unknown) => (Array.isArray(r) ? r : [r]).slice(0, 26).map((c) => typeof c === "number" ? c : short(c, 500))) } });
      return { shown: true, note: "A card is on screen; the rows are added when she taps Add." };
    }
    if (!(await googleRow(db))) return { error: "not_connected", note: googleReady() ? "Google isn't connected. She can connect it in Admin > Connections." : "Google isn't set up for the app yet. Say so in one line." };
    if (name === "google_calendar") {
      const days = Math.min(31, Math.max(1, Number(a?.days) || 7));
      const q = new URLSearchParams({ timeMin: new Date().toISOString(), timeMax: new Date(Date.now() + days * 86400_000).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "30" });
      const r = await gfetch(db, `https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`);
      if (!r.ok) return { error: "google_failed" };
      return { events: (r.body.items ?? []).map((e: any) => ({ title: short(e.summary, 200), start: e.start?.dateTime ?? e.start?.date, end: e.end?.dateTime ?? e.end?.date, where: short(e.location, 200) || undefined })) };
    }
    if (name === "google_sheets") {
      const id = sheetId(a?.spreadsheet), range = okRange(a?.range) || "A1:Z50";
      if (!id) return { error: "Give the sheet's link or id." };
      const r = await gfetch(db, `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}`);
      if (!r.ok) return { error: r.status === 404 ? "sheet_not_found" : "google_failed" };
      const values = (r.body.values ?? []).slice(0, 200).map((row: unknown[]) => row.slice(0, 26).map((c) => short(c, 200)));
      return { range: r.body.range, rows: values };
    }
    if (name === "gmail_search") {
      const max = Math.min(10, Math.max(1, Number(a?.max) || 8));
      const list = await gfetch(db, `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({ q: short(a?.query, 200), maxResults: String(max) })}`);
      if (!list.ok) return { error: "google_failed" };
      const out = [];
      for (const m of (list.body.messages ?? []).slice(0, max)) {
        if (!/^[0-9a-f]{6,40}$/i.test(String(m.id))) continue;
        const one = await gfetch(db, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
        if (!one.ok) continue;
        const h = (n: string) => short((one.body.payload?.headers ?? []).find((x: any) => String(x.name).toLowerCase() === n)?.value, 200);
        out.push({ from: h("from"), subject: h("subject"), date: h("date"), snippet: short(one.body.snippet, 240) });
      }
      return { emails: out, note: "Read only. Quote only what is needed." };
    }
    if (name === "drive_search") {
      const words = short(a?.query, 100).replace(/['\\]/g, "");
      if (!words) return { error: "Give a file name to look for." };
      const q = new URLSearchParams({ q: `name contains '${words}' and trashed = false`, pageSize: "10", fields: "files(name,mimeType,modifiedTime,webViewLink)", orderBy: "modifiedTime desc" });
      const r = await gfetch(db, `https://www.googleapis.com/drive/v3/files?${q}`);
      if (!r.ok) return { error: "google_failed" };
      return { files: (r.body.files ?? []).map((f: any) => ({ name: short(f.name, 200), type: short(f.mimeType, 80).replace("application/vnd.google-apps.", ""), modified: f.modifiedTime, link: typeof f.webViewLink === "string" && f.webViewLink.startsWith("https://") ? f.webViewLink : null })) };
    }
  } catch { return { error: "load_failed" }; }
  return undefined;
}

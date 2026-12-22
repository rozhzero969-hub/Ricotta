// Direct messages between people (2026-12-15). Open someone's profile in Team and write to them.
// Only the two people in a conversation can read it, never anyone else (the owner included); new messages
// ping the other person's phone. Messages are kept for good: there is no delete here, no clean-up job touches
// app_messages, and the server role cannot delete them (grant select, insert, update only).
import { pushToPeople } from "./people-push.ts";

const PEOPLE = ["rozha", "yunis", "ahmad"];
const NAME: Record<string, string> = { rozha: "Rozh", yunis: "Yunis", ahmad: "Ahmad" };
const clean = (v: unknown) => typeof v === "string" ? v.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim() : "";
const row = (m: any) => ({ id: m.id, from: m.from_account, to: m.to_account, text: m.body, at: m.created_at, read: !!m.read_at, readAt: m.read_at ?? null });

type Ctx = { q?: URLSearchParams; db: any; json: (v: unknown, s?: number) => Response; fail: (code: string, s?: number) => Response; account: string; limit: (keys: string[], max: number[]) => Promise<Response | null> };

export async function messagesRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail, account } = c;
  // Unread counts per sender, for the badges on Team and the account button.
  if (M === "GET" && path === "messages") {
    const { data, error } = await db.from("app_messages").select("from_account").eq("to_account", account).is("read_at", null).limit(500);
    if (error) return fail("load_failed", 503);
    const unread: Record<string, number> = {};
    for (const m of data) unread[m.from_account] = (unread[m.from_account] ?? 0) + 1;
    return json({ unread });
  }
  const one = /^messages\/(rozha|yunis|ahmad)(\/read)?$/.exec(path);
  if (!one) return null;
  const other = one[1];
  if (other === account) return fail("invalid_input");
  if (M === "GET" && !one[2]) {
    // The newest 200, or the 200 before an earlier one ("Show earlier messages"), so nothing is ever out of reach.
    const before = c.q?.get("before") ?? "";
    let query = db.from("app_messages").select("*")
      .or(`and(from_account.eq.${account},to_account.eq.${other}),and(from_account.eq.${other},to_account.eq.${account})`);
    if (before) {
      if (!Number.isFinite(Date.parse(before))) return fail("invalid_input");
      query = query.lt("created_at", new Date(before).toISOString());
    }
    const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
    if (error) return fail("load_failed", 503);
    return json({ messages: data.reverse().map(row), more: data.length === 200 });
  }
  if (M === "PUT" && one[2]) {
    const { error } = await db.from("app_messages").update({ read_at: new Date().toISOString() })
      .eq("to_account", account).eq("from_account", other).is("read_at", null);
    if (error) return fail("save_failed", 503);
    return json({ ok: true });
  }
  if (M === "POST" && !one[2]) {
    const limited = await c.limit([`account:${account}:messages`], [30]); if (limited) return limited;
    const text = clean(b?.text);
    if (!text || [...text].length > 1000) return fail("invalid_input");
    const { data, error } = await db.from("app_messages").insert({ from_account: account, to_account: other, body: text }).select("*").single();
    if (error) return fail("save_failed", 503);
    const preview = text.length > 120 ? text.slice(0, 117) + "..." : text;
    await pushToPeople([other], { title: { en: NAME[account], ku: NAME[account], ar: NAME[account] },
      body: { en: preview, ku: preview, ar: preview }, view: "messages", tag: `ricotta-dm-${account}` });
    return json({ message: row(data) });
  }
  return null;
}
export const MESSAGE_PEOPLE = PEOPLE;

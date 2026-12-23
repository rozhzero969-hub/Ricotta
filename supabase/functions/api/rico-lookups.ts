// What Rico looked up earlier in a chat (Rozh, 2026-12-22). The app only sends his words back, so without
// this he forgot every number he did not write down. Kept on the server for two days, for the same person
// and chat only, and used only while that person's access is still the same.
import { CONNECTION_READ_TOOLS } from "./connections.ts";

type Chat = { id?: unknown; account: string; roles: string[]; full: boolean };
type Lookup = { tool: string; args: unknown; json: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE = new Set<string>([...CONNECTION_READ_TOOLS, "admin_overview", "order_requests"]);   // never kept
const accessOf = (c: Chat) => c.full ? "all" : [...c.roles].sort().join(",").slice(0, 200) || "none";
const EACH = 3000, ALL = 14_000;

export async function lookupsBlock(db: any, c: Chat): Promise<string> {
  if (typeof c.id !== "string" || !UUID.test(c.id)) return "";
  try {
    const { data, error } = await db.from("app_rico_lookups").select("tool,args,result,at").eq("chat_id", c.id).eq("account", c.account).eq("access", accessOf(c))
      .gte("at", new Date(Date.now() - 2 * 86400_000).toISOString()).order("id", { ascending: false }).limit(10);
    if (error) { console.error("rico lookups read failed"); return ""; }
    const out: string[] = [];
    let size = 0;
    for (const r of data ?? []) {
      const min = Math.max(0, Math.round((Date.now() - Date.parse(r.at)) / 60_000));
      const line = `[${min} minutes ago] ${r.tool}(${r.args}) -> ${r.result}`;
      if (size + line.length > ALL) break;
      size += line.length; out.unshift(line);
    }
    return out.length ? `\n- EARLIER LOOKUPS in this chat (real results, newest last; stock and prices may have moved since. They are shortened and some are left out: your earlier answers were written from the full results, so a number missing here is not a mistake. Never take back or doubt an earlier answer because of this list, only when a new lookup in this reply shows something different): <<DATA>>${out.join("\n")}<</DATA>>.` : "";
  } catch { console.error("rico lookups read failed"); return ""; }
}
export async function keepLookups(db: any, c: Chat, list: Lookup[]): Promise<void> {
  if (typeof c.id !== "string" || !UUID.test(c.id)) return;
  const clean = (s: string) => s.replace(/<<\/?\s*[A-Z]+\s*>>/g, "");
  const rows = list.filter((l) => !PRIVATE.has(l.tool)).slice(-8).map((l) => ({ chat_id: c.id, account: c.account, access: accessOf(c), tool: l.tool.slice(0, 60),
    args: clean(JSON.stringify(l.args ?? {})).slice(0, 600), result: clean(l.json).slice(0, EACH) + (l.json.length > EACH ? " (cut short)" : "") }));
  if (!rows.length) return;
  try {
    const { error } = await db.from("app_rico_lookups").insert(rows);
    if (error) console.error("rico lookups not kept");
    await db.from("app_rico_lookups").delete().lt("at", new Date(Date.now() - 2 * 86400_000).toISOString());
  } catch { console.error("rico lookups not kept"); }
}

// A notification for some people only (send-push's "person" type): a message from one person to another,
// an order request and its answer. Never fails the change that caused it.
type Words = { en: string; ku: string; ar: string };
export async function pushToPeople(accounts: string[], p: { title: Words; body: Words; view: "assistant" | "order" | "messages"; tag: string }) {
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "", secret = Deno.env.get("CRON_SECRET");
  if (!url || !secret || !accounts.length) return;
  try {
    const res = await fetch(`${url}/functions/v1/send-push`, {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${anon}`, apikey: anon, "x-cron-secret": secret },
      body: JSON.stringify({ type: "person", accounts, titleEn: p.title.en, titleKu: p.title.ku, titleAr: p.title.ar,
        bodyEn: p.body.en, bodyKu: p.body.ku, bodyAr: p.body.ar, view: p.view, tag: p.tag }),
    });
    await res.body?.cancel();
  } catch { console.error("people_push_failed"); }
}

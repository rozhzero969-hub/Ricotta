// Gemini's requests to Ricotta Orders (used by rico-helper.mjs; tested by scripts/rico-helper-api-smoke.mjs).
//
// How long each kind of request may take. An ordinary read or report answers in seconds; a long wait
// (claim, approval wait: {wait} seconds in the body) is held by the server up to that long; a photo
// page can take longer to arrive. Retries: reads and waits are safe to ask again; reports carry an id
// (op) that stays the same when sent again, so the server writes them once; photo pages carry their own
// id too. With these limits a report that keeps failing gives up in about 1.5 minutes instead of almost 5.
export const READ = { timeout: 15_000, retries: 3 };
export const WAIT = (s) => ({ timeout: (s + 15) * 1000, retries: 3 });
export const WRITE = { timeout: 20_000, retries: 3 };
export const UPLOAD = { timeout: 60_000, retries: 2 };
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export function makeApi({ base, token, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  return async function api(path, { method = "GET", body, timeout, retries } = {}) {
    const kind = method === "GET" ? READ : body && Number.isFinite(body.wait) ? WAIT(body.wait) : WRITE;
    timeout ??= kind.timeout; retries ??= kind.retries;
    for (let tries = 0; ; tries++) {
      try {
        const res = await fetchFn(`${base}/${path}`, { method, headers: { "content-type": "application/json", "x-helper-token": token }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(timeout) });
        const data = await res.json().catch(() => null);
        if (res.ok) return data;
        if (res.status === 401) throw new Error("Ricotta Orders did not accept Gemini's token. Run node helper/setup.mjs --new-token");
        if (res.status < 500 || tries >= retries) throw new Error(`Ricotta Orders answered ${res.status} ${data?.error ?? ""}`);
      } catch (e) {
        if (String(e.message).startsWith("Ricotta Orders") || tries >= retries) throw e;
      }
      await sleep(2000 * (tries + 1));
    }
  };
}

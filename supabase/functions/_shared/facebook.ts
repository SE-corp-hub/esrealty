// Talking to Facebook, for fb-leads (what people write to us) and fb-page (what staff send). The token goes in a header,
// never in the address, so it cannot land in a log. Nothing here writes a name or a message to the log.
export type GraphError = { code: number; sub: number; text: string };
export type GraphAnswer = { ok: boolean; data: any; error: GraphError | null };
export type Graph = (method: "GET" | "POST", path: string, body?: Record<string, unknown> | FormData | null, wait?: number) => Promise<GraphAnswer>;

export function makeGraph(o: { fetch: typeof fetch; token: string; version?: string }): Graph {
  // v19.0 expired on 21 May 2026; v25.0 is supported until July 2028.
  const version = String(o.version || "v25.0").replace(/[^v0-9.]/g, "") || "v25.0";
  return async (method, path, body, wait = 8000) => {
    if (!o.token) return { ok: false, data: null, error: { code: 0, sub: 0, text: "The Page is not linked yet." } };
    try {
      const form = typeof FormData !== "undefined" && body instanceof FormData;
      const res = await o.fetch(`https://graph.facebook.com/${version}/${path}`, {
        method, signal: AbortSignal.timeout(wait),
        headers: { Authorization: "Bearer " + o.token, ...(body && !form ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: form ? body as FormData : JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && !data?.error) return { ok: true, data, error: null };
      const e = data?.error || {};
      return { ok: false, data, error: { code: Number(e.code) || res.status, sub: Number(e.error_subcode) || 0, text: String(e.error_user_msg || e.message || "Facebook answered " + res.status).slice(0, 200) } };
    } catch {
      return { ok: false, data: null, error: { code: -1, sub: 0, text: "Facebook did not answer." } };
    }
  };
}

// What went wrong, in words staff can act on.
export function explain(e: GraphError | null): string {
  if (!e) return "";
  if (e.code === 0 || e.code === -1) return e.text + (e.code === -1 ? " Try again in a minute." : "");
  if (e.code === 190) return "The link with Facebook has ended. The office has to make a new key for the Page.";
  if (e.code === 368) return "Facebook has stopped the Page for a while. Open Meta Business Suite to see why.";
  if (e.code === 506) return "Facebook says this was posted a moment ago already.";
  if (e.code === 4 || e.code === 32 || e.code === 613) return "Too many at once for Facebook. Try again in an hour.";
  if (e.code === 10 || (e.code >= 200 && e.code < 300)) return "Facebook does not allow this yet: " + e.text;
  return "Facebook says: " + e.text;
}

// The two ends of the booking calendars (database rules: supabase/migrations/0030_bookings.sql):
//   GET  .../ics/<secret>.ics   our calendar for one app. The address is the key; it shows nights, never names.
//   POST .../sync               reads the apps' calendars. Called every 15 minutes by the database's timer (its own key),
//                               and by a signed-in manager who presses "Check now" (own apps only).
//   POST .../client             the page of a private link (connect.html, 0031_client_links.sql): a client without an
//                               account allows it and connects their own app. The link's code is in the body.
// Nothing here writes an address or a guest to the log.
import { mayRead, readCalendar, writeCalendar } from "./ics.ts";

type Deps = { createClient: (url: string, key: string, options: unknown) => any; env: (name: string) => string | undefined; fetch: typeof fetch; now?: () => number };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bookings-key",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const MAX_BYTES = 1_000_000, ONE_READ_MS = 10_000, BUDGET_MS = 45_000, AT_ONCE = 6;

// Follows redirects by hand, so that an app's page can never send the reader to an address outside the list.
export async function fetchCalendar(get: typeof fetch, url: string): Promise<{ text: string } | { error: string }> {
  const stop = AbortSignal.timeout(ONE_READ_MS);
  let at = url;
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!mayRead(at)) return { error: "The link leads to an address we do not read" };
      const res = await get(at, { redirect: "manual", signal: stop, headers: { "User-Agent": "Mozilla/5.0 (compatible; CalendarReader/1.0)", Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" } });
      if (res.status >= 300 && res.status < 400) {
        const to = res.headers.get("location");
        await res.body?.cancel();
        if (!to) return { error: "The app did not answer properly" };
        at = new URL(to, at).href;
        continue;
      }
      if (res.status === 404 || res.status === 410 || res.status === 403 || res.status === 401) { await res.body?.cancel(); return { error: "The app says this link is not valid any more" }; }
      if (res.status !== 200) { await res.body?.cancel(); return { error: "The app did not answer properly (" + res.status + ")" }; }
      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = res.body?.getReader();
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BYTES) { await reader.cancel(); return { error: "The calendar is too large" }; }
        chunks.push(value);
      }
      const all = new Uint8Array(size);
      let p = 0;
      for (const c of chunks) { all.set(c, p); p += c.length; }
      return { text: new TextDecoder().decode(all) };
    }
    return { error: "The link keeps sending us elsewhere" };
  } catch (_e) {
    return { error: "The app did not answer" };
  }
}

export function makeHandler(deps: Deps) {
  const now = deps.now ?? Date.now;
  const client = (key: string, headers: Record<string, string> = {}) =>
    deps.createClient(deps.env("SUPABASE_URL") ?? "", key, { auth: { autoRefreshToken: false, persistSession: false }, global: { headers } });

  async function readOne(admin: any, link: { id: string; source: string; url: string }) {
    const got = await fetchCalendar(deps.fetch, link.url);
    const cal = "error" in got ? { ok: false as const, error: got.error } : readCalendar(got.text, link.source);
    const r = await admin.rpc("bookings_take", { p_link: link.id, p_ok: cal.ok, p_events: cal.ok ? cal.events : null, p_error: cal.ok ? null : cal.error });
    if (r.error) { console.error("bookings-sync: a reading was not saved", r.error.code || r.error.message); return { id: link.id, ok: false, error: "The reading could not be saved" }; }
    return cal.ok ? { id: link.id, ok: true, ...(r.data || {}) } : { id: link.id, ok: false, error: cal.error };
  }

  // Reads what is due, a few at a time, until nothing is left or the time is up. The rest waits for the next round.
  async function readDue(admin: any, ids: string[] | null) {
    const began = now(), out: any[] = [];
    while (now() - began < BUDGET_MS) {
      const claim = await admin.rpc("booking_links_claim", { p_ids: ids, p_limit: AT_ONCE });
      if (claim.error) { console.error("bookings-sync: could not list the calendars", claim.error.code || claim.error.message); return { error: true, out }; }
      const links = Array.isArray(claim.data) ? claim.data : [];
      if (!links.length) break;
      out.push(...await Promise.all(links.map((l: any) => readOne(admin, l))));
    }
    return { error: false, out };
  }

  // One press on the client's page. The database decides what the private link opens; here the pasted calendar is read
  // at once, and only one that works is saved.
  async function clientPage(req: Request, service: string): Promise<Response> {
    let b: any = null;
    try { const raw = await req.text(); b = raw.length <= 6000 ? JSON.parse(raw) : null; } catch { b = null; }
    const step = b && typeof b === "object" ? b.do : "", token = typeof b?.token === "string" && /^[0-9a-f]{64}$/.test(b.token) ? b.token : "";
    if (!["open", "allow", "link", "given", "stop"].includes(step)) return json({ error: "Unknown step" }, 400);
    if (!token) return json({ state: "none" }, 404);
    const admin = client(service), word = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    const ask = async (act: string, p: Record<string, string> = {}): Promise<{ data: any } | { stop: Response }> => {
      const r = await admin.rpc("booking_client", { p_token: token, p_do: act, p });
      if (r.error) {
        if (r.error.code === "22023") return { stop: json({ error: r.error.message }, 400) };
        console.error("bookings-sync: a client's page was not answered", r.error.code || r.error.message);
        return { stop: json({ error: "Something is not working here. Try again in a few minutes." }, 503) };
      }
      const v = r.data || { state: "none" };
      return v.state === "none" ? { stop: json({ state: "none" }, 404) } : v.no ? { stop: json({ error: v.no }, 400) } : { data: v };
    };
    if (step !== "link") {
      const r = await ask(step, step === "allow" ? { name: word(b.name, 200) } : step === "given" ? { source: word(b.source, 20) } : {});
      return "stop" in r ? r.stop : json(r.data);
    }
    const p = { source: word(b.source, 20), url: word(b.url, 2100).trim() }, may = await ask("check", p);
    if ("stop" in may) return may.stop;
    if (may.data.state !== "open") return json(may.data);
    const got = await fetchCalendar(deps.fetch, p.url), cal = "error" in got ? { ok: false as const, error: got.error } : readCalendar(got.text, p.source);
    if (!cal.ok) return json({ error: cal.error }, 400);
    const saved = await ask("save", p);
    if ("stop" in saved) return saved.stop;
    const { link, ...view } = saved.data;
    if (!link) return json(view);
    const took = await admin.rpc("bookings_take", { p_link: link, p_ok: true, p_events: cal.events, p_error: null });
    if (took.error) console.error("bookings-sync: a reading was not saved", took.error.code || took.error.message);   // the timer reads it again
    const today = new Date(now() + 8 * 3_600_000).toISOString().slice(0, 10);
    return json({ ...view, found: cal.events.filter((e) => e.d2 > today).length });
  }

  return async function handler(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const path = new URL(req.url).pathname.replace(/\/+$/, ""), service = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!service || !deps.env("SUPABASE_URL")) return json({ ok: false, error: "Not set up" }, 503);

    const ics = /\/ics\/([0-9a-f]{64})(?:\.ics)?$/.exec(path);
    if (ics && (req.method === "GET" || req.method === "HEAD")) {
      const r = await client(service).rpc("bookings_ics", { p_token: ics[1] });
      // Never an empty calendar for a fault of ours: the app would open every night. It tries again later.
      if (r.error) return json({ ok: false, error: "Try again later" }, 503);
      if (!Array.isArray(r.data)) return json({ ok: false, error: "No such calendar" }, 404);
      const text = writeCalendar(r.data, new Date(now()));
      return new Response(req.method === "HEAD" ? null : text, { status: 200, headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="calendar.ics"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
    }
    if (/\/ics(\/|$)/.test(path)) return json({ ok: false, error: "No such calendar" }, 404);

    if (/\/client$/.test(path)) return req.method === "POST" ? await clientPage(req, service) : json({ error: "Method not allowed" }, 405);

    if (/\/sync$/.test(path)) {
      if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
      const key = req.headers.get("x-bookings-key") ?? "";
      if (key) {
        const admin = client(service), ok = await admin.rpc("booking_timer_ok", { p_key: key });
        if (ok.error || ok.data !== true) return json({ ok: false, error: "Not allowed" }, 401);
        const r = await readDue(admin, null);
        return json({ ok: !r.error, read: r.out.length, failed: r.out.filter((x) => !x.ok).length }, r.error ? 500 : 200);
      }
      const auth = req.headers.get("authorization") ?? "", anon = deps.env("SUPABASE_ANON_KEY") ?? "";
      if (!/^Bearer \S+$/.test(auth) || !anon) return json({ ok: false, error: "Sign in first" }, 401);
      let body: any = {};
      try { body = await req.json(); } catch { body = {}; }
      const link = typeof body?.link === "string" && /^[0-9a-f-]{36}$/i.test(body.link) ? body.link : null;
      // Asked with the person's own sign-in: the database answers with their own apps, or refuses.
      const mine = await client(anon, { Authorization: auth }).rpc("booking_links_ask", { p_link: link });
      if (mine.error) return json({ ok: false, error: "Sign in first" }, 401);
      const ids = (Array.isArray(mine.data) ? mine.data : []).map((x: any) => (typeof x === "string" ? x : x?.booking_links_ask)).filter(Boolean);
      if (!ids.length) return json({ ok: true, results: [] });
      const r = await readDue(client(service), ids);
      return json({ ok: !r.error, results: r.out }, r.error ? 500 : 200);
    }
    return json({ ok: false, error: "Not found" }, 404);
  };
}

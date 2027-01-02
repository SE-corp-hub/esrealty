// What staff do with the company's Facebook Page from the back office (rules in the database: migration 0034).
//   POST .../status   is the Page linked, and what is missing (office only)
//   POST .../link     asks Facebook to tell us about chats, comments and lead forms of the Page (office only)
//   POST .../send     {lead, text}: an answer in a customer's chat, by whoever has that customer
//   POST .../post     {id, at, picture}: a saved post with its picture on the Page, now or at an hour; then the link as
//                     its first comment
// The key of the Page never leaves this function. Nothing here writes a name or a message to the log.
import { explain, type Graph } from "../_shared/facebook.ts";

type Row = Record<string, any>;
type Deps = { createClient: (url: string, key: string, options: any) => any; env: (name: string) => string | undefined; graph: Graph; now?: () => number };

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
class Stop extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

export const FIELDS = ["messages", "messaging_postbacks", "message_echoes", "messaging_referrals", "feed", "leadgen"];
const MAX_BODY = 12_000_000, MAX_PICTURE = 8_000_000, INBOX = "Answer in Meta Business Suite instead.";

export function makeHandler(deps: Deps) {
  const now = deps.now || Date.now, has = (name: string) => !!(deps.env(name) || "").trim();

  async function whoAsks(req: Request, admin: any): Promise<{ id: string; role: string }> {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) throw new Stop(401, "Please sign in again.");
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user?.id) throw new Stop(401, "Please sign in again.");
    const p = await admin.from("profiles").select("id,role,registration_status").eq("id", data.user.id).maybeSingle();
    if (p.error) throw new Error("profiles: " + p.error.code);
    if (!p.data || p.data.registration_status !== "approved" || !["super-admin", "broker", "agent"].includes(p.data.role)) throw new Stop(403, "Only the people of SEA ESTATES can do this.");
    return { id: p.data.id, role: p.data.role };
  }
  async function rpc(admin: any, name: string, args: Row) {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.code || ""} ${error.message || ""}`);
    return data;
  }
  // The Page the key belongs to. A key of a person instead of a Page has no messages of its own.
  async function thePage() {
    const r = await deps.graph("GET", "me?fields=id,name,username,link");
    if (!r.ok) throw new Stop(409, explain(r.error));
    return r.data as Row;
  }

  async function status() {
    const keys = { page: has("META_PAGE_TOKEN"), secret: has("META_APP_SECRET"), verify: has("META_VERIFY_TOKEN") }, out: Row = { keys, page: null, told: [], missing: FIELDS, problem: "" };
    if (!keys.page) return out;
    const me = await deps.graph("GET", "me?fields=id,name,username,link");
    if (!me.ok) return { ...out, problem: explain(me.error) };
    out.page = { id: me.data.id, name: me.data.name || "", username: me.data.username || "", link: me.data.link || "" };
    const subs = await deps.graph("GET", `${encodeURIComponent(me.data.id)}/subscribed_apps`);
    if (!subs.ok) return { ...out, problem: explain(subs.error) };
    out.told = [...new Set((subs.data?.data || []).flatMap((a: Row) => a.subscribed_fields || []))].filter((f) => FIELDS.includes(String(f)));
    out.missing = FIELDS.filter((f) => !out.told.includes(f));
    return out;
  }
  async function link() {
    const page = await thePage(), r = await deps.graph("POST", `${encodeURIComponent(page.id)}/subscribed_apps`, { subscribed_fields: FIELDS.join(",") });
    if (!r.ok) throw new Stop(409, explain(r.error));
    return await status();
  }

  async function send(admin: any, who: { id: string }, body: Row) {
    const text = String(body.text || "").trim();
    if (!text) throw new Stop(400, "Write the answer first.");
    if (text.length > 1900) throw new Stop(400, "That is too long for Messenger. Send it in two parts.");
    const to = await rpc(admin, "chat_rights", { p_user: who.id, p_lead: String(body.lead || "") });
    if (!to) throw new Stop(403, "This customer is not yours to answer.");
    const hours = to.hours == null ? 9999 : Number(to.hours);
    if (hours > 168) throw new Stop(409, "Facebook lets us answer for 7 days after they write. Call them instead.");
    // Inside 24 hours an ordinary answer; after that a person may still answer, once Facebook has approved our app for it.
    const late = hours > 23.9, r = await deps.graph("POST", `${encodeURIComponent(to.page)}/messages`, { recipient: { id: to.psid }, ...(late ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : { messaging_type: "RESPONSE" }), message: { text, metadata: "se:staff" } });
    if (!r.ok) throw new Stop(409, (late ? "It is more than 24 hours since they wrote, and Facebook did not take it. " : explain(r.error) + " ") + INBOX);
    const at = new Date(now()).toISOString();
    try { await rpc(admin, "fb_out", { p: { page: to.page, psid: to.psid, mid: String(r.data?.message_id || `s:${to.chat}:${now()}`), way: "person", by: who.id, body: text } }); }
    catch (e) { console.error("fb-page: sent, not written down", String((e as Error).message).slice(0, 160)); } // it is with the customer: never ask to send it twice
    return { ok: true, at };
  }

  async function post(admin: any, who: { id: string }, body: Row) {
    let at: Date | null = null;
    if (body.at) {
      at = new Date(String(body.at));
      if (isNaN(at.getTime())) throw new Stop(400, "Choose the day and the hour.");
      if (at.getTime() < now() + 11 * 60000) throw new Stop(400, "Facebook needs at least 10 minutes. Choose a later hour, or post it now.");
      if (at.getTime() > now() + 29 * 86400000) throw new Stop(400, "Facebook takes posts up to 29 days ahead.");
    }
    let picture: Uint8Array;
    try { picture = Uint8Array.from(atob(String(body.picture || "")), (c) => c.charCodeAt(0)); } catch { throw new Stop(400, "The picture did not arrive. Try again."); }
    const jpeg = picture[0] === 0xff && picture[1] === 0xd8, png = picture[0] === 0x89 && picture[1] === 0x50;
    if (picture.length < 100 || picture.length > MAX_PICTURE || (!jpeg && !png)) throw new Stop(400, "The picture did not arrive. Try again.");
    const page = await thePage(), taken = await rpc(admin, "post_page_take", { p_user: who.id, p_id: String(body.id || ""), p_at: at ? at.toISOString() : null });
    if (taken?.error) throw new Stop(409, taken.error);
    // From here on the post is ours to finish: whatever happens, its state is written down.
    const form = new FormData();
    form.append("caption", String(taken.words || ""));
    if (at) { form.append("published", "false"); form.append("scheduled_publish_time", String(Math.floor(at.getTime() / 1000))); form.append("unpublished_content_type", "SCHEDULED"); }
    form.append("source", new Blob([picture as BlobPart], { type: jpeg ? "image/jpeg" : "image/png" }), jpeg ? "post.jpg" : "post.png");
    const r = await deps.graph("POST", `${encodeURIComponent(page.id)}/photos`, form, 40000), id = String(r.data?.post_id || r.data?.id || "");
    if (!r.ok || !id) {
      await rpc(admin, "post_page_done", { p_id: taken.id, p_state: "failed", p_error: explain(r.error) || "Facebook gave no answer" });
      throw new Stop(409, explain(r.error) || "Facebook gave no answer.");
    }
    await rpc(admin, "post_page_done", { p_id: taken.id, p_state: at ? "scheduled" : "posted", p_page_post: id });
    // The link goes in the first comment. A post that waits for its hour gets it when it is out (fb-leads/chat.ts).
    let note = "";
    if (!at && taken.comment) {
      const c = await deps.graph("POST", `${encodeURIComponent(id)}/comments`, { message: taken.comment });
      if (!c.ok) note = "The post is there, but its first comment with the link is not. Copy it from the post and add it by hand.";
    }
    return { ok: true, id, note };
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      if (req.method !== "POST") throw new Stop(405, "Method not allowed");
      const what = new URL(req.url).pathname.replace(/\/+$/, "").split("/").pop() || "";
      if (!["status", "link", "send", "post"].includes(what)) throw new Stop(404, "Not found");
      if (Number(req.headers.get("content-length") || 0) > MAX_BODY) throw new Stop(413, "The picture is too large.");
      const admin = deps.createClient(deps.env("SUPABASE_URL") ?? "", deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { autoRefreshToken: false, persistSession: false } });
      const who = await whoAsks(req, admin);
      if ((what === "status" || what === "link") && who.role !== "super-admin") throw new Stop(403, "Only the office can do this.");
      const raw = await req.text();
      if (raw.length > MAX_BODY) throw new Stop(413, "The picture is too large.");
      let body: Row = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { throw new Stop(400, "The request was not understood."); }
      if (what === "status") return json(await status());
      if (what === "link") return json(await link());
      if (!(await rpc(admin, "fb_settings", {}))?.on) throw new Stop(409, "The Facebook connection is switched off. The office switches it on under Market, Our Page.");
      return json(what === "send" ? await send(admin, who, body) : await post(admin, who, body));
    } catch (e) {
      if (e instanceof Stop) return json({ error: e.message }, e.status);
      console.error("fb-page:", String((e as Error)?.message || e).slice(0, 200));
      return json({ error: "It did not work. Try again in a minute." }, 500);
    }
  };
}

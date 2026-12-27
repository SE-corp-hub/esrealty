import {
  cleanFacts, cleanNoted, cleanPlace, cleanShops, contactMatches, DEFAULT_PRICE_CENTAVOS, inPhilippines, isLinkCode, isOrderNo, linkCode,
  looksLikeEmail, looksLikePhone, manilaLabel, mergeShops, noticeText, numberGuard, ORDER_EXPIRES_MS, orderNoFrom,
  PRIVACY_NOTICE_VERSION, PRODUCT, readPaidEvent, readySlot, sameOrder, sameText, sha256Hex, SHOPS_MOST, str, validateOrder,
  validateReport, verifyPaymongoSignature,
} from "./logic.ts";

// Paid Location Business Report: orders, PayMongo checkout, the private report link and the
// back-office queue. One function, several calls (see README.md in this folder).
//
// This file holds everything except the two things only Deno has (the Supabase client import and
// Deno.env), which index.ts passes in. That lets tests/report_order_node.js run the real handler
// against a pretend database and a pretend PayMongo.
//
// Rules that must not be weakened:
//  - The price comes from the server's settings. The browser never sends an amount.
//  - An order turns to "paid" only from PayMongo's signed webhook message.
//  - A customer call needs the order number and the private link code (header x-report-code).
//  - Staff calls check the sign-in and the role here (the gateway does not: verify_jwt = false).

type Deps = { createClient: (url: string, key: string, options: unknown) => any; env: (name: string) => string | undefined };
let createClient: Deps["createClient"];
let env: Deps["env"] = () => undefined;
let SITE_URL = "";
let PAYMONGO_SECRET_KEY = "";
let PAYMONGO_WEBHOOK_SECRET = "";
let PAYMONGO_CHECKOUT_URLS: string[] = [];
let PAYMONGO_REFUND_URL = "";
let PAYMONGO_METHODS: string[] = [];
let RESEND_API_KEY = "";
let MAIL_FROM = "";
let SEMAPHORE_API_KEY = "";
let SEMAPHORE_SENDER = "";
let GITHUB_DISPATCH_TOKEN = "";
let QUICK_JOB_REPO = "";

function configure(deps: Deps) {
  createClient = deps.createClient;
  env = deps.env;
  const list = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
  SITE_URL = (env("SITE_URL") ?? "https://esrealty.extraricestore.workers.dev").replace(/\/$/, "");
  PAYMONGO_SECRET_KEY = env("PAYMONGO_SECRET_KEY") ?? "";
  PAYMONGO_WEBHOOK_SECRET = env("PAYMONGO_WEBHOOK_SECRET") ?? "";
  // PayMongo's quick start (read 2026-12-26) creates sessions on /v2; older accounts use /v1.
  PAYMONGO_CHECKOUT_URLS = list(env("PAYMONGO_CHECKOUT_URL") ?? "https://api.paymongo.com/v2/checkout_sessions,https://api.paymongo.com/v1/checkout_sessions");
  PAYMONGO_REFUND_URL = env("PAYMONGO_REFUND_URL") ?? "https://api.paymongo.com/v1/refunds";
  PAYMONGO_METHODS = list(env("PAYMONGO_METHODS") ?? "qrph,gcash,paymaya,card");
  RESEND_API_KEY = env("RESEND_API_KEY") ?? "";
  MAIL_FROM = env("MAIL_FROM") ?? "SEA ESTATES <onboarding@resend.dev>";
  SEMAPHORE_API_KEY = env("SEMAPHORE_API_KEY") ?? "";
  SEMAPHORE_SENDER = env("SEMAPHORE_SENDER") ?? "ESRealty";
  // Optional: lets a payment start the quick report job at once instead of at its next five-minute run.
  GITHUB_DISPATCH_TOKEN = (env("GITHUB_DISPATCH_TOKEN") ?? "").trim();
  QUICK_JOB_REPO = env("QUICK_JOB_REPO") ?? "SE-corp-hub/esrealty";
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, idempotency-key, x-report-code",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function readText(req: Request, maxBytes: number): Promise<string> {
  const declared = Number(req.headers.get("content-length") || -1);
  if (declared > maxBytes) throw new HttpError(413, "Request body is too large");
  if (!req.body) throw new HttpError(400, "Request body is required");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new HttpError(413, "Request body is too large"); }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(req: Request, maxBytes = 20_000): Promise<Record<string, unknown>> {
  const text = await readText(req, maxBytes);
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch { throw new HttpError(400, "Invalid JSON body"); }
}

type Ctx = { admin: any; pepper: string; ip: string };

function makeCtx(req: Request): Ctx {
  const supabaseUrl = env("SUPABASE_URL");
  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) throw new HttpError(500, "Server configuration is incomplete");
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const pepper = env("REPORT_LINK_SECRET") || env("INQUIRY_RATE_LIMIT_SALT") || serviceRoleKey.slice(-32);
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  return { admin, pepper, ip };
}

async function allow(ctx: Ctx, bucket: string, perWindow: number, windowSeconds = 3600): Promise<boolean> {
  const { data, error } = await ctx.admin.rpc("consume_listing_inquiry_rate_limit", {
    p_request_key_hash: await sha256Hex(ctx.pepper + ":report-order:" + bucket + ":" + ctx.ip),
    p_limit: perWindow,
    p_window_seconds: windowSeconds,
  });
  if (error) { console.error("report-order rate limit", error.message); throw new HttpError(500, "Could not process the request. Please try again"); }
  return data === true;
}

async function settings(ctx: Ctx) {
  let v: Record<string, unknown> = {};
  try {
    const { data } = await ctx.admin.from("site_settings").select("value").eq("key", "locationReport").maybeSingle();
    if (data && data.value && typeof data.value === "object") v = data.value;
  } catch (_e) { /* table not there yet: defaults, switched off */ }
  const price = Number(v.priceCentavos);
  const cap = Number(v.dailyCap);
  const cutoff = Number(v.cutoffHour);
  return {
    enabled: v.enabled === true,
    priceCentavos: Number.isInteger(price) && price >= 2000 && price <= 10_000_000 ? price : DEFAULT_PRICE_CENTAVOS,
    dailyCap: Number.isInteger(cap) && cap >= 0 && cap <= 200 ? cap : 5,
    cutoffHour: Number.isInteger(cutoff) && cutoff >= 6 && cutoff <= 20 ? cutoff : 14,
    sellerName: str(v.sellerName, 160),
    sellerAddress: str(v.sellerAddress, 240),
    sellerTin: str(v.sellerTin, 40),
    // The quick report a few minutes after payment. On unless the owner switched it off.
    quick: v.quick !== false,
  };
}

// The promised time for an order paid now, moved on when a day already holds dailyCap orders.
async function promise(ctx: Ctx, s: { dailyCap: number; cutoffHour: number }, nowMs: number): Promise<number | null> {
  if (s.dailyCap === 0) return null;
  for (let extra = 0; extra < 14; extra++) {
    const slot = readySlot(nowMs, s.cutoffHour, extra);
    const { count, error } = await ctx.admin.from("report_orders").select("id", { count: "exact", head: true })
      .in("status", ["paid", "preparing", "ready"])
      .gte("ready_by", new Date(slot.dayStartMs).toISOString()).lt("ready_by", new Date(slot.dayEndMs).toISOString());
    if (error) throw new HttpError(500, "Could not work out the delivery time");
    if ((count || 0) < s.dailyCap) return slot.dueMs;
  }
  return null;
}

async function staff(ctx: Ctx, req: Request): Promise<{ id: string; role: string } | null> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.split(".").length !== 3) return null;
  const { data, error } = await ctx.admin.auth.getUser(token);
  if (error || !data || !data.user) return null;
  const { data: p } = await ctx.admin.from("profiles").select("role, registration_status").eq("id", data.user.id).maybeSingle();
  if (!p || p.registration_status !== "approved" || (p.role !== "super-admin" && p.role !== "broker")) return null;
  return { id: data.user.id, role: p.role };
}

async function event(ctx: Ctx, orderId: string, kind: string, detail: Record<string, unknown> = {}, key: string | null = null, actor: string | null = null): Promise<boolean> {
  const { error } = await ctx.admin.from("report_events").insert({ order_id: orderId, kind, detail, event_key: key, actor });
  if (error && error.code !== "23505") console.error("report-order event", kind, error.message);
  return !error;
}

async function count(ctx: Ctx, step: string) {
  const { error } = await ctx.admin.rpc("report_funnel_hit", { p_step: step });
  if (error) console.error("report-order counter", step, error.message);
}

async function tellStaff(ctx: Ctx, title: string, body: string) {
  const { error } = await ctx.admin.rpc("report_notify_staff", { p_title: title, p_body: body });
  if (error) console.error("report-order staff alert", error.message);
}

function reportUrl(orderNo: string, code: string) { return SITE_URL + "/#/report/" + orderNo + "." + code; }

// Email and SMS are best-effort: the link always shows on the customer's screen as well.
async function notify(order: any, kind: "paid" | "ready" | "refunded" | "link", code: string, quick = false): Promise<{ email: boolean; sms: boolean }> {
  const msg = noticeText(kind, order.lang, { orderNo: order.order_no, link: reportUrl(order.order_no, code), readyBy: order.ready_by && kind === "paid" ? manilaLabel(Date.parse(order.ready_by)) : undefined, quick });
  const sent = { email: false, sms: false };
  if (RESEND_API_KEY && order.contact_email) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ from: MAIL_FROM, to: [order.contact_email], subject: msg.subject, text: msg.text }),
      });
      sent.email = r.ok;
      if (!r.ok) console.error("report-order email", r.status);
    } catch (e) { console.error("report-order email", e instanceof Error ? e.message : e); }
  }
  if (SEMAPHORE_API_KEY && order.contact_phone) {
    try {
      const r = await fetch("https://api.semaphore.co/api/v4/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apikey: SEMAPHORE_API_KEY, number: order.contact_phone.replace(/[^\d+]/g, ""), message: msg.sms.slice(0, 300), sendername: SEMAPHORE_SENDER }),
      });
      sent.sms = r.ok;
      if (!r.ok) console.error("report-order sms", r.status);
    } catch (e) { console.error("report-order sms", e instanceof Error ? e.message : e); }
  }
  return sent;
}

// Starts the quick report job now (.github/workflows/location-quick-report.yml). Best-effort:
// without the token, or when GitHub says no, the job's own five-minute schedule picks the order up.
async function startQuickJob(): Promise<boolean> {
  if (!GITHUB_DISPATCH_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(QUICK_JOB_REPO)) return false;
  try {
    const r = await fetch("https://api.github.com/repos/" + QUICK_JOB_REPO + "/actions/workflows/location-quick-report.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + GITHUB_DISPATCH_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "report-order", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main" }),
    });
    if (!r.ok) console.error("report-order quick job", r.status);
    return r.ok;
  } catch (e) { console.error("report-order quick job", e instanceof Error ? e.message : e); return false; }
}

function paymongoAuth() { return "Basic " + btoa(PAYMONGO_SECRET_KEY + ":"); }

async function createCheckout(order: any, code: string): Promise<{ id: string; url: string }> {
  if (!PAYMONGO_SECRET_KEY) throw new HttpError(503, "Online payment is not set up yet");
  const attempt = async (url: string, methods: string[]) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: paymongoAuth(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data: { attributes: {
        line_items: [{ name: "Location Business Report " + order.order_no, amount: order.price_centavos, currency: "PHP", quantity: 1 }],
        payment_method_types: methods,
        success_url: SITE_URL + "/?lr=" + order.order_no + "." + code,
        cancel_url: SITE_URL + "/?lr_back=" + order.order_no + "." + code,
        reference_number: order.order_no,
        description: "SEA ESTATES Location Business Report " + order.order_no,
        send_email_receipt: !!order.contact_email,
        ...(order.contact_email ? { billing: { email: order.contact_email, ...(order.contact_name ? { name: order.contact_name } : {}) } } : {}),
        metadata: { order_no: order.order_no },
      } } }),
    });
    const text = await r.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch (_e) { /* not JSON */ }
    return { status: r.status, body, text };
  };
  let last = { status: 0, text: "" };
  for (const url of PAYMONGO_CHECKOUT_URLS) {
    let res = await attempt(url, PAYMONGO_METHODS);
    // An account that has not been given every method yet: fall back to QR Ph, which every account has.
    if (res.status >= 400 && res.status < 500 && /payment_method/i.test(res.text) && PAYMONGO_METHODS.length > 1) res = await attempt(url, ["qrph"]);
    const id = res.body && res.body.data && res.body.data.id;
    const checkoutUrl = res.body && res.body.data && res.body.data.attributes && res.body.data.attributes.checkout_url;
    if (res.status < 300 && id && typeof checkoutUrl === "string" && /^https:\/\/[a-z0-9.-]*paymongo\.com\//.test(checkoutUrl)) return { id: String(id), url: checkoutUrl };
    last = { status: res.status, text: res.text.slice(0, 300) };
    if (res.status !== 404) break;
  }
  console.error("report-order checkout", last.status, last.text);
  throw new HttpError(502, "The payment page could not be opened. Please try again in a minute");
}

async function expireCheckout(sessionId: string) {
  if (!PAYMONGO_SECRET_KEY || !sessionId) return;
  for (const url of PAYMONGO_CHECKOUT_URLS) {
    try {
      const r = await fetch(url + "/" + encodeURIComponent(sessionId) + "/expire", { method: "POST", headers: { Authorization: paymongoAuth(), Accept: "application/json" } });
      if (r.status !== 404) return;
    } catch (_e) { return; }
  }
}

const PUBLIC_COLUMNS = "id, order_no, link_hash, status, product, price_centavos, lat, lon, place, goal, lot, facts, shops, lang, ready_by, paid_at, created_at, checkout_at, paymongo_session_id, report, report_version, quick_report, quick_at, quick_note, quick_again, delivered_at, first_opened_at, rating, pin_changes, question, refunded_at, contact_email, contact_phone, contact_name";

// Finds the order for a customer call. The same answer for "no such order" and "wrong code".
async function customerOrder(ctx: Ctx, req: Request, orderNo: string): Promise<any> {
  const code = str(req.headers.get("x-report-code") || "", 80);
  if (!isOrderNo(orderNo) || !isLinkCode(code)) throw new HttpError(404, "Order not found");
  const { data, error } = await ctx.admin.from("report_orders").select(PUBLIC_COLUMNS).eq("order_no", orderNo).maybeSingle();
  if (error) throw new HttpError(500, "Could not read the order");
  if (!data || !sameText(await sha256Hex(code), data.link_hash)) throw new HttpError(404, "Order not found");
  data._code = code;
  // An unpaid order lapses an hour after its checkout was opened. A late payment still reopens it.
  if (data.status === "awaiting_payment" && Date.now() - Date.parse(data.checkout_at || data.created_at) > ORDER_EXPIRES_MS) {
    const { data: moved } = await ctx.admin.from("report_orders").update({ status: "expired" }).eq("id", data.id).eq("status", "awaiting_payment").select("id");
    if (moved && moved.length) { data.status = "expired"; await expireCheckout(data.paymongo_session_id); await event(ctx, data.id, "expired"); }
  }
  return data;
}

// How long the order page says "your quick report is being made" before it stops promising one.
const QUICK_WAIT_MS = 20 * 60 * 1000;

function publicView(o: any, s: { priceCentavos: number; quick: boolean }) {
  const waiting = o.status === "paid" || o.status === "preparing";
  return {
    order_no: o.order_no, status: o.status, product: o.product, price_centavos: o.price_centavos,
    lat: o.lat, lon: o.lon, place: o.place, goal: o.goal, lot: o.lot, facts: o.facts, shops: o.shops || [], lang: o.lang,
    ready_by: o.ready_by, paid_at: o.paid_at, created_at: o.created_at, refunded_at: o.refunded_at,
    can_change_pin: (o.status === "awaiting_payment" || o.status === "paid") && o.pin_changes < 1,
    can_add_facts: o.status === "awaiting_payment" || o.status === "paid",
    question_asked: !!o.question, rating: o.rating,
    report: o.status === "ready" ? o.report : null,
    report_version: o.status === "ready" ? o.report_version : 0,
    // The quick report shows only until the checked one is published.
    quick: waiting && o.quick_report ? o.quick_report : null,
    quick_coming: waiting && !o.quick_report && !o.quick_note && s.quick && !!o.paid_at && Date.now() - Date.parse(o.paid_at) < QUICK_WAIT_MS,
    // The shops were corrected, so the quick report is being counted again. The old one stays until then.
    quick_again: waiting && !!o.quick_report && o.quick_again === true,
    quick_at: waiting && o.quick_report ? o.quick_at : null,
    delivered_at: o.delivered_at,
    current_price_centavos: s.priceCentavos,
  };
}

async function lead(ctx: Ctx, fields: { name: string; email: string; phone: string; channel: string; service: string; notes: string; key: string | null; agentSlug?: string | null }) {
  const { data: adminAccount } = await ctx.admin.from("profiles").select("id").eq("role", "super-admin").order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!adminAccount) throw new HttpError(500, "No super-admin account is configured");
  if (fields.key) {
    const { data: existing } = await ctx.admin.from("crm_leads").select("id,ref").eq("payload->>idempotencyKey", fields.key).maybeSingle();
    if (existing && existing.id) return existing;
  }
  let agentId: string | null = null, agentName = "";
  if (fields.agentSlug) {
    const { data: found } = await ctx.admin.rpc("agent_page_lookup", { p_slug: fields.agentSlug });
    if (typeof found === "string" && found) {
      const { data: prof } = await ctx.admin.from("profiles").select("full_name").eq("id", found).maybeSingle();
      agentId = found; agentName = String(prof?.full_name || "").trim() || "Agent";
    }
  }
  const now = new Date().toISOString();
  const id = "lead-" + crypto.randomUUID();
  const ref = "LOC-" + id.slice(-8).toUpperCase();
  const name = fields.name || fields.email || fields.phone || "Website lead";
  const { error } = await ctx.admin.from("crm_leads").insert({
    id, ref, name, assigned_to: agentName, assigned_to_id: agentId, created_by: adminAccount.id, updated_at: now,
    payload: {
      id, ref, name, phone: fields.phone, email: fields.email, type: "buyer", source: "website", status: "new",
      consent: true, consentRecord: { at: now, notice: PRIVACY_NOTICE_VERSION, channel: "location-report" },
      origin: "storefront", channel: fields.channel, serviceRequested: fields.service, serviceTransacted: null,
      propertyInterest: fields.service, notes: fields.notes, assignedTo: agentName, assignedToId: agentId,
      createdBy: adminAccount.id, createdAt: now, updatedAt: now,
      activity: [{ date: now, text: fields.service + " requested from the website." }],
      idempotencyKey: fields.key,
    },
  });
  if (error) {
    if (error.code === "23505" && fields.key) {
      const { data: saved } = await ctx.admin.from("crm_leads").select("id,ref").eq("payload->>idempotencyKey", fields.key).maybeSingle();
      if (saved) return saved;
    }
    console.error("report-order lead", error.message);
    throw new HttpError(500, "Could not save your request. Please try again");
  }
  return { id, ref };
}

// ---- Customer calls ----------------------------------------------------------------------------

async function getConfig(ctx: Ctx) {
  const s = await settings(ctx);
  const due = s.enabled ? await promise(ctx, s, Date.now()) : null;
  return json({
    enabled: s.enabled && !!PAYMONGO_SECRET_KEY && due !== null,
    paused: s.enabled && due === null,
    price_centavos: s.priceCentavos,
    ready_by: due ? new Date(due).toISOString() : null,
    seller: { name: s.sellerName, address: s.sellerAddress, tin: s.sellerTin },
    notice_version: PRIVACY_NOTICE_VERSION,
    methods: PAYMONGO_METHODS,
    quick: s.quick,
  });
}

async function createOrder(ctx: Ctx, req: Request) {
  const body = await readJson(req);
  const s = await settings(ctx);
  // Staff can place an order while the page is switched off, to test it end to end.
  if (!s.enabled && !(await staff(ctx, req))) return json({ error: "Location reports are not open for orders yet" }, 403);
  const v = validateOrder(body);
  if (!v.ok) return json({ error: v.error }, 400);
  if (!(await allow(ctx, "order", 5))) return json({ error: "Too many orders from this connection. Please try again in an hour" }, 429);
  const due = await promise(ctx, s, Date.now());
  if (due === null) return json({ error: "Orders are paused for now. Please try again tomorrow" }, 503);
  if (!PAYMONGO_SECRET_KEY) return json({ error: "Online payment is not set up yet" }, 503);

  const key = str(req.headers.get("idempotency-key") || "", 200) || null;
  let order: any = null;
  if (key) {
    const { data } = await ctx.admin.from("report_orders").select("*").eq("idempotency_key", key).maybeSingle();
    if (data) order = data;
    // The payment page did not open the first time and the customer changed an answer before trying again.
    if (order && order.status === "awaiting_payment") {
      const { data: fresh, error } = await ctx.admin.from("report_orders").update({ ...v.order }).eq("id", order.id).eq("status", "awaiting_payment").select("*").maybeSingle();
      if (error) { console.error("report-order retry", error.message); throw new HttpError(500, "Could not save the order. Please try again"); }
      if (fresh) order = fresh;
    }
  }
  // The same customer, spot and question, already paid: asked once, so nobody pays twice by accident.
  if (!order && body.again !== true) {
    const since = new Date(Date.now() - 30 * 86400000).toISOString(), box = 0.001;
    const { data: near } = await ctx.admin.from("report_orders").select("lat, lon, goal, contact_email, contact_phone").in("status", ["paid", "preparing", "ready"])
      .gte("created_at", since).gte("lat", v.order.lat - box).lte("lat", v.order.lat + box).gte("lon", v.order.lon - box).lte("lon", v.order.lon + box).limit(50);
    if ((near || []).some((o: any) => sameOrder(o, v.order) && [v.order.contact_email, v.order.contact_phone].some((c) => c && contactMatches(o, c)))) {
      return json({ error: "You already paid for this report. Your link was sent when you paid", twice: true }, 409);
    }
  }
  if (!order) {
    const now = new Date().toISOString();
    for (let tries = 0; tries < 4 && !order; tries++) {
      const id = crypto.randomUUID();
      const orderNo = orderNoFrom(crypto.getRandomValues(new Uint8Array(8)));
      const code = await linkCode(ctx.pepper, id, orderNo);
      const { data, error } = await ctx.admin.from("report_orders").insert({
        id, order_no: orderNo, link_hash: await sha256Hex(code), status: "awaiting_payment", product: PRODUCT,
        price_centavos: s.priceCentavos, ...v.order, consent_at: now, notice_version: PRIVACY_NOTICE_VERSION,
        idempotency_key: key, checkout_at: now,
      }).select("*").maybeSingle();
      if (data) order = data;
      else if (error && error.code === "23505" && key) {
        const { data: saved } = await ctx.admin.from("report_orders").select("*").eq("idempotency_key", key).maybeSingle();
        if (saved) order = saved;
      } else if (error && error.code !== "23505") { console.error("report-order insert", error.message); throw new HttpError(500, "Could not save the order. Please try again"); }
    }
    if (!order) throw new HttpError(500, "Could not save the order. Please try again");
    await event(ctx, order.id, "created", { lang: order.lang, mode: order.goal && order.goal.mode, noted: cleanNoted(body.noted) });
    await count(ctx, "order_started");
  }
  if (order.status !== "awaiting_payment") return json({ ok: true, order_no: order.order_no, status: order.status, duplicated: true });
  const code = await linkCode(ctx.pepper, order.id, order.order_no);
  const checkout = await createCheckout(order, code);
  await ctx.admin.from("report_orders").update({ paymongo_session_id: checkout.id, checkout_at: new Date().toISOString() }).eq("id", order.id);
  return json({ ok: true, order_no: order.order_no, code, checkout_url: checkout.url, ready_by: new Date(due).toISOString(), price_centavos: order.price_centavos }, 201);
}

async function payAgain(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (o.status !== "awaiting_payment" && o.status !== "expired") return json({ error: "This order is already paid" }, 409);
  if (!(await allow(ctx, "pay", 10))) return json({ error: "Too many tries. Please try again in an hour" }, 429);
  const checkout = await createCheckout(o, o._code);
  await ctx.admin.from("report_orders").update({ status: "awaiting_payment", paymongo_session_id: checkout.id, checkout_at: new Date().toISOString() }).eq("id", o.id).in("status", ["awaiting_payment", "expired"]);
  if (o.paymongo_session_id && o.paymongo_session_id !== checkout.id) await expireCheckout(o.paymongo_session_id);
  return json({ ok: true, checkout_url: checkout.url });
}

async function getOrder(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (o.status === "ready" && !o.first_opened_at) {
    await ctx.admin.from("report_orders").update({ first_opened_at: new Date().toISOString() }).eq("id", o.id).is("first_opened_at", null);
  }
  return json(publicView(o, await settings(ctx)));
}

async function saveFacts(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (o.status !== "awaiting_payment" && o.status !== "paid") return json({ error: "Work on this report has started, so it can no longer be changed here" }, 409);
  const body = await readJson(req);
  const patch: Record<string, unknown> = {};
  if (body.facts != null) patch.facts = { ...(o.facts || {}), ...cleanFacts(body.facts) };
  if (body.pin != null) {
    const pin = body.pin as Record<string, unknown>;
    const lat = Number(pin.lat), lon = Number(pin.lon);
    if (!inPhilippines(lat, lon)) return json({ error: "The pin must be on land in the Philippines" }, 400);
    if (o.pin_changes >= 1) return json({ error: "The pin was already changed once" }, 409);
    patch.lat = Math.round(lat * 1e6) / 1e6; patch.lon = Math.round(lon * 1e6) / 1e6;
    patch.place = cleanPlace(pin.place); patch.pin_changes = 1; patch.snapshot = null;
    // What was said of the shops belongs to the old spot when the pin moved farther than a short walk.
    if (Math.hypot((lat - o.lat) * 111000, (lon - o.lon) * 108000) > 300) patch.shops = [];
  }
  if (!Object.keys(patch).length) return json({ error: "Nothing to save" }, 400);
  const { error } = await ctx.admin.from("report_orders").update(patch).eq("id", o.id).in("status", ["awaiting_payment", "paid"]);
  if (error) throw new HttpError(500, "Could not save. Please try again");
  await event(ctx, o.id, patch.pin_changes ? "pin_changed" : "facts_added");
  // The quick report was counted for the old pin.
  return json({ ok: true, again: patch.pin_changes ? await countAgain(ctx, o) : false });
}

// What the customer knows about the shops nearby, sent from the order page: some have closed, one is missing.
async function saveShops(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (!["awaiting_payment", "paid", "preparing", "ready"].includes(o.status)) return json({ error: "This order can no longer be changed" }, 409);
  const said = cleanShops((await readJson(req)).shops);
  if (!said.length) return json({ error: "Tap a shop or add one first" }, 400);
  if (!(await allow(ctx, "shops", 10))) return json({ error: "Too many messages. Please try again in an hour" }, 429);
  const shops = mergeShops(o.shops, said);
  const { error } = await ctx.admin.from("report_orders").update({ shops }).eq("id", o.id);
  if (error) throw new HttpError(500, "Could not save. Please try again");
  const n = (state: string) => said.filter((x) => x.state === state).length;
  await event(ctx, o.id, "shops_told", { closed: n("closed"), open: n("open"), missing: n("new") });
  const again = o.quick_report || !o.quick_note ? await countAgain(ctx, o) : false;
  if (o.status === "ready") await tellStaff(ctx, "Shops corrected: " + o.order_no, "The customer says " + n("closed") + " closed, " + n("open") + " open and " + n("new") + " missing. Check them, then publish a corrected report.");
  return json({ ok: true, shops, again });
}
async function countAgain(ctx: Ctx, o: any): Promise<boolean> {
  if (!["paid", "preparing"].includes(o.status)) return false;
  const { data, error } = await ctx.admin.rpc("report_quick_again", { p_id: o.id });
  if (error) { console.error("report-order count again", error.message); return false; }
  if (data === true) await startQuickJob();
  return data === true;
}

async function afterDelivery(ctx: Ctx, req: Request, orderNo: string, action: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (o.status !== "ready") return json({ error: "The report is not ready yet" }, 409);
  const body = await readJson(req);
  if (action === "rating") {
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "Rating must be 1 to 5" }, 400);
    await ctx.admin.from("report_orders").update({ rating }).eq("id", o.id);
    await event(ctx, o.id, "rated", { rating });
    return json({ ok: true });
  }
  if (action === "wrong") {
    const text = str(body.text, 600);
    if (text.length < 5) return json({ error: "Tell us which detail is wrong" }, 400);
    if (!(await allow(ctx, "wrong", 5))) return json({ error: "Too many messages. Please try again in an hour" }, 429);
    await event(ctx, o.id, "wrong_detail", { text });
    await tellStaff(ctx, "Wrong detail reported: " + o.order_no, text.slice(0, 300));
    return json({ ok: true });
  }
  if (action === "question") {
    const text = str(body.text, 600);
    if (text.length < 5) return json({ error: "Type your question" }, 400);
    if (o.question) return json({ error: "One follow-up question is included, and it was already asked" }, 409);
    await ctx.admin.from("report_orders").update({ question: text }).eq("id", o.id).is("question", null);
    await event(ctx, o.id, "question", { text });
    await tellStaff(ctx, "Follow-up question: " + o.order_no, text.slice(0, 300));
    return json({ ok: true });
  }
  if (action === "broker") {
    if (!o.contact_email && !o.contact_phone) return json({ error: "No contact details are saved on this order" }, 409);
    const place = o.place || {};
    const saved = await lead(ctx, {
      name: o.contact_name || "", email: o.contact_email || "", phone: o.contact_phone || "",
      channel: "location-report-order", service: "Broker follow-up on a location report",
      notes: ["Location Business Report " + o.order_no, place.town ? "Town: " + place.town + (place.barangay ? ", " + place.barangay : "") : "", "Pin: " + o.lat + ", " + o.lon, body.note ? "Note: " + str(body.note, 400) : ""].filter(Boolean).join(" | "),
      key: "report-broker:" + o.id,
    });
    if (await event(ctx, o.id, "broker_lead", { lead: saved.id }, "broker:" + o.id)) await count(ctx, "broker_lead");
    return json({ ok: true, ref: saved.ref });
  }
  return json({ error: "Not found" }, 404);
}

async function resend(ctx: Ctx, req: Request) {
  const body = await readJson(req);
  const same = json({ ok: true, message: "If the order number and contact match, the link was sent again." });
  if (!(await allow(ctx, "resend", 3))) return json({ error: "Too many tries. Please try again in an hour" }, 429);
  const orderNo = str(body.order_no, 20).toUpperCase();
  if (!isOrderNo(orderNo)) return same;
  const { data: o } = await ctx.admin.from("report_orders").select("id, order_no, link_hash, lang, contact_email, contact_phone, ready_by").eq("order_no", orderNo).maybeSingle();
  if (!o || !contactMatches(o, str(body.contact, 254))) return same;
  const code = await linkCode(ctx.pepper, o.id, o.order_no);
  // The server secret changed since the order was made: the old link stops and this one takes over.
  if (!sameText(await sha256Hex(code), o.link_hash)) await ctx.admin.from("report_orders").update({ link_hash: await sha256Hex(code) }).eq("id", o.id);
  await notify(o, "link", code);
  await event(ctx, o.id, "link_resent");
  return same;
}

async function studyQuote(ctx: Ctx, req: Request) {
  const body = await readJson(req);
  const email = str(body.email, 254).toLowerCase(), phone = str(body.phone, 50), name = str(body.name, 160);
  if (!name) return json({ error: "Your name is required" }, 400);
  if (email && !looksLikeEmail(email)) return json({ error: "The email address looks wrong" }, 400);
  if (!looksLikePhone(phone)) return json({ error: "A mobile number is required so the office can call you" }, 400);
  if (body.consent !== true) return json({ error: "Please agree to the privacy notice to continue" }, 400);
  if (!(await allow(ctx, "quote", 5))) return json({ error: "Too many requests. Please try again later" }, 429);
  const place = cleanPlace(body.place);
  const lat = Number(body.lat), lon = Number(body.lon);
  const saved = await lead(ctx, {
    name, email, phone, channel: "land-use-study-quote", service: "Reviewed Land Use Study quote",
    notes: ["Reviewed Land Use Study quote request", place.town ? "Town: " + place.town + (place.barangay ? ", " + place.barangay : "") : "", inPhilippines(lat, lon) ? "Pin: " + lat.toFixed(5) + ", " + lon.toFixed(5) : "", body.area ? "Lot size: " + str(body.area, 60) : "", body.notes ? "Notes: " + str(body.notes, 800) : ""].filter(Boolean).join(" | "),
    key: str(req.headers.get("idempotency-key") || "", 200) || null,
    agentSlug: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(str(body.agent_slug, 70)) ? str(body.agent_slug, 70) : null,
  });
  return json({ ok: true, ref: saved.ref }, 201);
}

async function hit(ctx: Ctx, req: Request) {
  const body = await readJson(req, 2000);
  const step = str(body.step, 20);
  if (step !== "snapshot") return json({ error: "Unknown step" }, 400);
  // Once per visitor per day, from a scrambled key. No visitor detail is kept.
  if (await allow(ctx, "hit:" + step, 1, 86400)) await count(ctx, step);
  return json({ ok: true });
}

// ---- PayMongo webhook --------------------------------------------------------------------------

async function webhook(ctx: Ctx, req: Request) {
  const raw = await readText(req, 200_000);
  const check = await verifyPaymongoSignature(req.headers.get("paymongo-signature") || "", raw, PAYMONGO_WEBHOOK_SECRET, Math.floor(Date.now() / 1000));
  if (!check.ok) { console.error("report-order webhook refused:", check.reason); return json({ error: "Signature check failed" }, 401); }
  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const ev = readPaidEvent(body);
  if (!ev || ev.type !== "checkout_session.payment.paid") return json({ ok: true, ignored: true });
  if (!isOrderNo(ev.reference) || !ev.paymentId) return json({ ok: true, ignored: true });
  const { data: o } = await ctx.admin.from("report_orders").select("*").eq("order_no", ev.reference).maybeSingle();
  if (!o) return json({ ok: true, ignored: true });
  if (o.paymongo_payment_id === ev.paymentId) return json({ ok: true, repeated: true });
  if (ev.amount < o.price_centavos) {
    await event(ctx, o.id, "payment_short", { paid: ev.amount, price: o.price_centavos, payment: ev.paymentId }, "short:" + ev.paymentId);
    await tellStaff(ctx, "Payment below the price: " + o.order_no, "PayMongo reported a payment smaller than the order's price. The order was not marked paid.");
    return json({ ok: true, ignored: true });
  }
  if (o.status !== "awaiting_payment" && o.status !== "expired") {
    // A second payment for an order that is already paid: keep the record and let staff refund it.
    if (await event(ctx, o.id, "extra_payment", { payment: ev.paymentId, amount: ev.amount }, "extra:" + ev.paymentId)) {
      await tellStaff(ctx, "Second payment on " + o.order_no, "This order was paid twice. Refund payment " + ev.paymentId + " in PayMongo.");
    }
    return json({ ok: true, repeated: true });
  }
  const s = await settings(ctx);
  const due = (await promise(ctx, { dailyCap: Math.max(1, s.dailyCap), cutoffHour: s.cutoffHour }, Date.now())) ?? readySlot(Date.now(), s.cutoffHour, 1).dueMs;
  const now = new Date().toISOString();
  const { data: moved, error } = await ctx.admin.from("report_orders")
    .update({ status: "paid", paymongo_payment_id: ev.paymentId, paymongo_session_id: ev.sessionId || o.paymongo_session_id, payment_method: ev.method || null, paid_at: now, ready_by: new Date(due).toISOString() })
    .eq("id", o.id).in("status", ["awaiting_payment", "expired"]).select("*");
  if (error) { console.error("report-order mark paid", error.message); return json({ error: "Could not record the payment" }, 500); }
  if (!moved || !moved.length) return json({ ok: true, repeated: true });
  await event(ctx, o.id, "paid", { method: ev.method, live: check.live, amount: ev.amount }, "paid:" + ev.paymentId);
  await count(ctx, "paid");
  await tellStaff(ctx, "New paid location report: " + o.order_no, "Ready by " + manilaLabel(due) + ". Open Report orders to prepare it.");
  await notify(moved[0], "paid", await linkCode(ctx.pepper, o.id, o.order_no), s.quick);
  if (s.quick) await startQuickJob();
  return json({ ok: true });
}

// ---- Staff calls -------------------------------------------------------------------------------

const ADMIN_LIST = "id, order_no, status, product, price_centavos, lat, lon, place, goal, lang, contact_name, contact_email, contact_phone, broker_followup, listing_id, payment_method, paid_at, ready_by, delivered_at, first_opened_at, refunded_at, refund_reason, rating, invoice_no, report_version, question, created_at";

async function adminCall(ctx: Ctx, req: Request, parts: string[]) {
  const who = await staff(ctx, req);
  if (!who) return json({ error: "Staff sign-in required" }, 401);
  if (req.method === "GET" && parts[1] === "orders" && !parts[2]) {
    const { data, error } = await ctx.admin.from("report_orders").select(ADMIN_LIST).order("created_at", { ascending: false }).limit(300);
    if (error) throw new HttpError(500, "Could not read the orders");
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const { data: funnel } = await ctx.admin.from("report_funnel_daily").select("day, step, n").gte("day", since);
    const s = await settings(ctx);
    return json({ orders: data || [], funnel: funnel || [], settings: s, payments_ready: !!PAYMONGO_SECRET_KEY, webhook_ready: !!PAYMONGO_WEBHOOK_SECRET, email_ready: !!RESEND_API_KEY, sms_ready: !!SEMAPHORE_API_KEY });
  }
  const id = str(parts[2], 40);
  if (parts[1] !== "orders" || !/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Not found" }, 404);
  const { data: o, error } = await ctx.admin.from("report_orders").select("*").eq("id", id).maybeSingle();
  if (error) throw new HttpError(500, "Could not read the order");
  if (!o) return json({ error: "Order not found" }, 404);
  const action = parts[3] || "";
  if (req.method === "GET" && !action) {
    const { data: events } = await ctx.admin.from("report_events").select("kind, detail, created_at").eq("order_id", id).order("created_at", { ascending: true }).limit(200);
    const { link_hash: _h, idempotency_key: _k, ...rest } = o;
    const { data: checks } = await ctx.admin.rpc("report_shops_near", { p_lat: o.lat, p_lon: o.lon });
    return json({ order: rest, events: events || [], checks: checks || [] });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (action === "start") {
    const { data: moved } = await ctx.admin.from("report_orders").update({ status: "preparing" }).eq("id", id).eq("status", "paid").select("id");
    if (!moved || !moved.length) return json({ error: "Only a paid order can be started" }, 409);
    await event(ctx, id, "started", {}, null, who.id);
    return json({ ok: true });
  }
  // Shops a person called, looked up or visited. Kept for every later order nearby, and this order is counted again.
  if (action === "shops") {
    const body = await readJson(req), k = Math.cos(o.lat * Math.PI / 180);
    const rows = (Array.isArray(body.checks) ? body.checks : []).slice(0, SHOPS_MOST).map((c: any) => {
      const word = cleanShops([c])[0], at = /^(-?\d{1,4}),(-?\d{1,4})$/.exec(String((c || {}).at || ""));
      if (!word || !word.id || !at) return null;
      return { id: word.id, name: word.name, state: word.state, how: ["call", "page", "map", "visit"].includes(c.how) ? c.how : "visit", checked_on: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10), checked_by: who.id,
        lat: Math.round((o.lat - Number(at[2]) / 110900) * 1e6) / 1e6, lon: Math.round((o.lon + Number(at[1]) / (111320 * k)) * 1e6) / 1e6 };
    }).filter(Boolean);
    if (!rows.length) return json({ error: "Mark at least one shop as open or closed" }, 400);
    const { error: upErr } = await ctx.admin.from("report_shop_checks").upsert(rows, { onConflict: "id" });
    if (upErr) { console.error("report-order shop checks", upErr.message); throw new HttpError(500, "Could not save the checks"); }
    await event(ctx, id, "shops_checked", { n: rows.length, closed: rows.filter((r: any) => r.state === "closed").length }, null, who.id);
    return json({ ok: true, saved: rows.length, again: await countAgain(ctx, o) });
  }
  if (action === "check" || action === "publish") {
    const body = await readJson(req, 700_000);
    const problems = [...validateReport(body.report, o.order_no), ...(body.report && typeof body.report === "object" ? numberGuard(body.report, [o.price_centavos / 100]) : [])];
    if (action === "check") return json({ ok: problems.length === 0, problems });
    if (problems.length) return json({ error: "The report was not published", problems }, 422);
    if (!["paid", "preparing", "ready"].includes(o.status)) return json({ error: "Only a paid order can receive a report" }, 409);
    const first = o.status !== "ready";
    const now = new Date().toISOString();
    // A report started from the quick one loses its "not yet checked" mark here: a person is publishing it.
    const report = { ...(body.report as Record<string, unknown>), about: { ...((body.report as any).about || {}), version: o.report_version + 1, quick: undefined, quick_notes: undefined } };
    const { data: moved, error: upErr } = await ctx.admin.from("report_orders")
      .update({ report, report_version: o.report_version + 1, status: "ready", checked_by: who.id, delivered_at: o.delivered_at || now })
      .eq("id", id).in("status", ["paid", "preparing", "ready"]).select("*");
    if (upErr || !moved || !moved.length) { console.error("report-order publish", upErr && upErr.message); return json({ error: "Could not save the report" }, 500); }
    await event(ctx, id, first ? "published" : "corrected", { version: o.report_version + 1 }, null, who.id);
    if (first) await count(ctx, "delivered");
    const sent = await notify(moved[0], "ready", await linkCode(ctx.pepper, o.id, o.order_no));
    return json({ ok: true, version: o.report_version + 1, notified: sent });
  }
  if (action === "refund") {
    const body = await readJson(req);
    const reason = str(body.reason, 400);
    if (reason.length < 3) return json({ error: "Give the reason for the refund" }, 400);
    if (!["paid", "preparing", "ready"].includes(o.status) || !o.paymongo_payment_id) return json({ error: "Only a paid order can be refunded" }, 409);
    if (!PAYMONGO_SECRET_KEY) return json({ error: "Online payment is not set up" }, 503);
    const r = await fetch(PAYMONGO_REFUND_URL, {
      method: "POST",
      headers: { Authorization: paymongoAuth(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data: { attributes: { amount: o.price_centavos, payment_id: o.paymongo_payment_id, reason: "others", notes: reason.slice(0, 250) } } }),
    });
    const text = await r.text();
    let refundId = "";
    try { refundId = String(JSON.parse(text).data.id || ""); } catch (_e) { /* not JSON */ }
    if (!r.ok || !refundId) { console.error("report-order refund", r.status, text.slice(0, 300)); return json({ error: "PayMongo did not accept the refund (" + r.status + "). Refund it in the PayMongo dashboard, then try again" }, 502); }
    const now = new Date().toISOString();
    const { data: moved } = await ctx.admin.from("report_orders").update({ status: "refunded", refund_id: refundId, refund_reason: reason, refunded_at: now }).eq("id", id).select("*");
    await event(ctx, id, "refunded", { reason, refund: refundId }, "refund:" + refundId, who.id);
    await count(ctx, "refunded");
    const sent = moved && moved.length ? await notify(moved[0], "refunded", await linkCode(ctx.pepper, o.id, o.order_no)) : { email: false, sms: false };
    return json({ ok: true, notified: sent });
  }
  if (action === "invoice") {
    const body = await readJson(req);
    const invoice = str(body.invoice_no, 60);
    await ctx.admin.from("report_orders").update({ invoice_no: invoice || null }).eq("id", id);
    await event(ctx, id, "invoice", { invoice_no: invoice }, null, who.id);
    return json({ ok: true });
  }
  if (action === "link") {
    // The private link, for staff to send by hand when no email or SMS service is set up.
    const code = await linkCode(ctx.pepper, o.id, o.order_no);
    if (!sameText(await sha256Hex(code), o.link_hash)) await ctx.admin.from("report_orders").update({ link_hash: await sha256Hex(code) }).eq("id", id);
    await event(ctx, id, "link_shown", {}, null, who.id);
    return json({ ok: true, link: reportUrl(o.order_no, code) });
  }
  return json({ error: "Not found" }, 404);
}

// ---- Router ------------------------------------------------------------------------------------

export function makeHandler(deps: Deps) {
  configure(deps);
  return async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const path = new URL(req.url).pathname.replace(/^.*\/report-order/, "").replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const ctx = makeCtx(req);
    const [a, b, c] = parts;
    if (a === "config" && req.method === "GET") return await getConfig(ctx);
    if (a === "webhook" && b === "paymongo" && req.method === "POST") return await webhook(ctx, req);
    if (a === "admin") return await adminCall(ctx, req, parts);
    if (a === "orders" && !b && req.method === "POST") return await createOrder(ctx, req);
    if (a === "orders" && b && !c && req.method === "GET") return await getOrder(ctx, req, b);
    if (a === "orders" && b && req.method === "POST") {
      if (c === "facts") return await saveFacts(ctx, req, b);
      if (c === "shops") return await saveShops(ctx, req, b);
      if (c === "pay") return await payAgain(ctx, req, b);
      if (c === "rating" || c === "wrong" || c === "question" || c === "broker") return await afterDelivery(ctx, req, b, c);
    }
    if (a === "resend" && req.method === "POST") return await resend(ctx, req);
    if (a === "study-quote" && req.method === "POST") return await studyQuote(ctx, req);
    if (a === "hit" && req.method === "POST") return await hit(ctx, req);
    // A bare POST with no path: a clear 400, which the health check looks for.
    if (!parts.length) return json({ error: "Name a call, for example /config" }, 400);
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("report-order", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong. Please try again" }, 500);
  }
};
}

import {
  cleanFacts, cleanMobile, cleanNoted, cleanPlace, cleanShops, contactMatches, atHome, DEFAULT_HOME_LIGHT_PRICE_CENTAVOS, DEFAULT_HOME_PRICE_CENTAVOS, DEFAULT_LIGHT_PRICE_CENTAVOS, DEFAULT_LOOK_CAP, DEFAULT_PRICE_CENTAVOS, lookView, sameAnswers, priceFor, type Prices, reportFor, inPhilippines, isLinkCode, isOrderNo, isPhMobile, linkCode,
  looksLikeEmail, looksLikePhone, manilaLabel, maskContact, mergeShops, noticeText, numberGuard, ORDER_EXPIRES_MS, orderNoFrom,
  NOT_COVERED, PRIVACY_NOTICE_VERSION, PRODUCT, readPaidEvent, readRefundEvent, readSession, readySlot, slotEnds, refundRefusal, sameOrder, sameText, sha256Hex, SHOPS_MOST, str, sureAt, validateOrder,
  validateReport, verifyPaymongoSignature, wrongSpot, type SessionPay,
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
//  - An order turns to "paid" only on PayMongo's own word: its signed webhook message, or its answer when this
//    server asks about the checkout with the secret key. Never because a browser came back from the payment page.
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
let PAYMONGO_QRPH_REFUND_URL = "";
let PAYMONGO_METHODS: string[] = [];
let RESEND_API_KEY = "";
let MAIL_FROM = "";
let SEMAPHORE_API_KEY = "";
let SEMAPHORE_SENDER = "";
let GITHUB_DISPATCH_TOKEN = "";
let QUICK_JOB_REPO = "";
let GOOGLE_MAPS_BROWSER_KEY = "";

function configure(deps: Deps) {
  createClient = deps.createClient;
  env = deps.env;
  areas = null;
  const list = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
  SITE_URL = (env("SITE_URL") ?? "https://esrealty.extraricestore.workers.dev").replace(/\/$/, "");
  PAYMONGO_SECRET_KEY = env("PAYMONGO_SECRET_KEY") ?? "";
  PAYMONGO_WEBHOOK_SECRET = env("PAYMONGO_WEBHOOK_SECRET") ?? "";
  // PayMongo's quick start (read 2026-12-26) creates sessions on /v2; older accounts use /v1.
  PAYMONGO_CHECKOUT_URLS = list(env("PAYMONGO_CHECKOUT_URL") ?? "https://api.paymongo.com/v2/checkout_sessions,https://api.paymongo.com/v1/checkout_sessions");
  PAYMONGO_REFUND_URL = env("PAYMONGO_REFUND_URL") ?? "https://api.paymongo.com/v1/refunds";
  // A payment by QR Ph has its own refund address and gives a link the customer must open (docs.paymongo.com, "QRPH Refunds", read 2026-12-27).
  PAYMONGO_QRPH_REFUND_URL = env("PAYMONGO_QRPH_REFUND_URL") ?? "https://refunds-api.paymongo.com/v1/refunds";
  PAYMONGO_METHODS = list(env("PAYMONGO_METHODS") ?? "qrph,gcash,paymaya,card");
  RESEND_API_KEY = env("RESEND_API_KEY") ?? "";
  MAIL_FROM = env("MAIL_FROM") ?? "SEA ESTATES <onboarding@resend.dev>";
  SEMAPHORE_API_KEY = env("SEMAPHORE_API_KEY") ?? "";
  SEMAPHORE_SENDER = env("SEMAPHORE_SENDER") ?? "ESRealty";
  // Optional: lets a payment start the quick report job at once instead of at its next five-minute run.
  GITHUB_DISPATCH_TOKEN = (env("GITHUB_DISPATCH_TOKEN") ?? "").trim();
  QUICK_JOB_REPO = env("QUICK_JOB_REPO") ?? "SE-corp-hub/esrealty";
  // Optional: the live Google Maps list in a paid report. This key goes to the customer's browser, so anything that
  // does not look like a Google browser key (a secret pasted in the wrong box) is left out and never sent.
  const mapsKey = (env("GOOGLE_MAPS_BROWSER_KEY") ?? "").trim();
  GOOGLE_MAPS_BROWSER_KEY = /^AIza[\w-]{30,60}$/.test(mapsKey) ? mapsKey : "";
  if (mapsKey && !GOOGLE_MAPS_BROWSER_KEY) console.warn("report-order: GOOGLE_MAPS_BROWSER_KEY does not look like a Google browser key, so the Google list stays off");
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

async function allow(ctx: Ctx, bucket: string, perWindow: number, windowSeconds = 3600, who = ctx.ip): Promise<boolean> {
  const { data, error } = await ctx.admin.rpc("consume_listing_inquiry_rate_limit", {
    p_request_key_hash: await sha256Hex(ctx.pepper + ":report-order:" + bucket + ":" + who),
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
  const price = Number(v.priceCentavos), light = Number(v.lightPriceCentavos), home = Number(v.homePriceCentavos), homeLight = Number(v.homeLightPriceCentavos);
  const cap = Number(v.dailyCap);
  const cutoff = Number(v.cutoffHour);
  return {
    enabled: v.enabled === true,
    priceCentavos: Number.isInteger(price) && price >= 2000 && price <= 10_000_000 ? price : DEFAULT_PRICE_CENTAVOS,
    // The lighter report for the areas outside the sure list, and its price. Off unless the owner switched it on.
    lighter: v.lighter === true,
    lightPriceCentavos: Number.isInteger(light) && light >= 2000 && light <= 10_000_000 ? light : DEFAULT_LIGHT_PRICE_CENTAVOS,
    // Batangas has its own two prices.
    homePriceCentavos: Number.isInteger(home) && home >= 2000 && home <= 10_000_000 ? home : DEFAULT_HOME_PRICE_CENTAVOS,
    homeLightPriceCentavos: Number.isInteger(homeLight) && homeLight >= 2000 && homeLight <= 10_000_000 ? homeLight : DEFAULT_HOME_LIGHT_PRICE_CENTAVOS,
    dailyCap: Number.isInteger(cap) && cap >= 0 && cap <= 200 ? cap : 5,
    cutoffHour: Number.isInteger(cutoff) && cutoff >= 6 && cutoff <= 20 ? cutoff : 14,
    sellerName: str(v.sellerName, 160),
    sellerAddress: str(v.sellerAddress, 240),
    sellerTin: str(v.sellerTin, 40),
    // The quick report a few minutes after payment. On unless the owner switched it off.
    quick: v.quick !== false,
    // A free first result before payment ("see first"). Off unless the owner switched it on; it needs the quick report.
    seeFirst: v.seeFirst === true && v.quick !== false,
    // The most free first results in one day, so they cannot hold up the reports of paying customers.
    lookCap: Number.isInteger(Number(v.lookCap)) && Number(v.lookCap) >= 0 && Number(v.lookCap) <= 500 ? Number(v.lookCap) : DEFAULT_LOOK_CAP,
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

// What this server can send by itself. A text reaches Philippine mobile numbers only.
function canSend() { return { email: !!RESEND_API_KEY, sms: !!SEMAPHORE_API_KEY }; }
// PayMongo waits ten seconds for an answer to its message, so nothing here may take longer than a few.
const QUICKLY = () => AbortSignal.timeout(4000);

// Email and SMS are best-effort: the link always shows on the customer's screen as well.
async function notify(order: any, kind: "paid" | "ready" | "refunded" | "link" | "look", code: string, quick = false): Promise<{ email: boolean; sms: boolean }> {
  const msg = noticeText(kind, order.lang, { orderNo: order.order_no, link: reportUrl(order.order_no, code), readyBy: order.ready_by && kind === "paid" ? manilaLabel(Date.parse(order.ready_by)) : undefined, quick, paid: Number(order.price_centavos) || 0, claim: order.refund_state === "claim" ? order.refund_link : undefined });
  const post = async (what: string, url: string, headers: Record<string, string>, body: unknown) => {
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: QUICKLY() });
      if (!r.ok) console.error("report-order " + what, r.status);
      return r.ok;
    } catch (e) { console.error("report-order " + what, e instanceof Error ? e.message : e); return false; }
  };
  const [email, sms] = await Promise.all([
    RESEND_API_KEY && order.contact_email ? post("email", "https://api.resend.com/emails", { Authorization: "Bearer " + RESEND_API_KEY }, { from: MAIL_FROM, to: [order.contact_email], subject: msg.subject, text: msg.text }) : false,
    // A text costs money and a free first result does not: it gets one only when there is no email to send to.
    SEMAPHORE_API_KEY && order.contact_phone && isPhMobile(order.contact_phone) && !(kind === "look" && RESEND_API_KEY && order.contact_email) ? post("sms", "https://api.semaphore.co/api/v4/messages", {}, { apikey: SEMAPHORE_API_KEY, number: cleanMobile(order.contact_phone), message: msg.sms, sendername: SEMAPHORE_SENDER }) : false,
  ]);
  return { email, sms };
}

// Starts the quick report job now (.github/workflows/location-quick-report.yml). Best-effort:
// without the token, or when GitHub says no, the job's own five-minute schedule picks the order up.
async function startQuickJob(): Promise<boolean> {
  if (!GITHUB_DISPATCH_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(QUICK_JOB_REPO)) return false;
  try {
    const r = await fetch("https://api.github.com/repos/" + QUICK_JOB_REPO + "/actions/workflows/location-quick-report.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + GITHUB_DISPATCH_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "report-order", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main" }), signal: QUICKLY(),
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
      const r = await fetch(url + "/" + encodeURIComponent(sessionId) + "/expire", { method: "POST", headers: { Authorization: paymongoAuth(), Accept: "application/json" }, signal: QUICKLY() });
      if (r.status !== 404) return;
    } catch (_e) { return; }
  }
}

// Asks PayMongo about a checkout: its payment, "gone" when it knows no such checkout, or null when it did not answer. Its message can be late or lost,
// and nobody may be told "nothing was charged", or be charged again, on our own guess.
async function askPaymongo(sessionId: string): Promise<SessionPay | "gone" | null> {
  if (!PAYMONGO_SECRET_KEY || !sessionId) return null;
  for (const url of PAYMONGO_CHECKOUT_URLS) {
    try {
      const r = await fetch(url + "/" + encodeURIComponent(sessionId), { headers: { Authorization: paymongoAuth(), Accept: "application/json" }, signal: QUICKLY() });
      if (r.status === 404) continue;
      const body: any = r.ok ? await r.json() : null;
      return body && body.data ? readSession(body.data) : null;
    } catch (e) { console.error("report-order ask", e instanceof Error ? e.message : e); return null; }
  }
  return "gone";
}
// Takes the payment when PayMongo says the order's checkout was paid. True: it is paid now. False: PayMongo says it
// is not. "gone" and null as above.
async function paidAlready(ctx: Ctx, o: any): Promise<boolean | "gone" | null> {
  const p = await askPaymongo(o.paymongo_session_id);
  if (!p || p === "gone") return p;
  if (!p.paid || p.reference !== o.order_no || !p.paymentId) return false;
  const done = await takePayment(ctx, o, p, false);
  return done.taken;
}

const PUBLIC_COLUMNS = "id, order_no, link_hash, status, product, price_centavos, lat, lon, place, goal, lot, facts, shops, lang, ready_by, paid_at, created_at, checkout_at, paymongo_session_id, report, report_version, quick_report, quick_at, quick_note, quick_again, quick_asked_at, look_asked_at, look_teaser, delivered_at, first_opened_at, rating, pin_changes, question, asks, refunded_at, refund_state, refund_link, contact_email, contact_phone, contact_name";

// Finds the order for a customer call. The same answer for "no such order" and "wrong code".
async function customerOrder(ctx: Ctx, req: Request, orderNo: string): Promise<any> {
  const code = str(req.headers.get("x-report-code") || "", 80);
  if (!isOrderNo(orderNo) || !isLinkCode(code)) throw new HttpError(404, "Order not found");
  const { data, error } = await ctx.admin.from("report_orders").select(PUBLIC_COLUMNS).eq("order_no", orderNo).maybeSingle();
  if (error) throw new HttpError(500, "Could not read the order");
  if (!data || !sameText(await sha256Hex(code), data.link_hash)) throw new HttpError(404, "Order not found");
  data._code = code;
  // PayMongo's message may be on its way or lost, so an unpaid order is asked about before anything is said of it.
  if (data.status === "awaiting_payment" || data.status === "expired") {
    const paid = await paidAlready(ctx, data);
    data._asked = paid;
    if (paid === true) {
      const { data: now } = await ctx.admin.from("report_orders").select(PUBLIC_COLUMNS).eq("id", data.id).maybeSingle();
      if (now) { now._code = code; return now; }
    }
  }
  // An unpaid order lapses an hour after its checkout was opened. A late payment still reopens it.
  // One that asked to see first has no payment page yet: it waits for the customer until the clean-up of unpaid orders.
  if (data.status === "awaiting_payment" && !(data.look_asked_at && !data.paymongo_session_id) && Date.now() - Date.parse(data.checkout_at || data.created_at) > ORDER_EXPIRES_MS) {
    const { data: moved } = await ctx.admin.from("report_orders").update({ status: "expired" }).eq("id", data.id).eq("status", "awaiting_payment").select("id");
    if (moved && moved.length) { data.status = "expired"; await expireCheckout(data.paymongo_session_id); await event(ctx, data.id, "expired"); }
  }
  return data;
}

// How long the order page says "your quick report is being made" before it stops promising one.
const QUICK_WAIT_MS = 20 * 60 * 1000;

function publicView(o: any, s: { quick: boolean }) {
  const waiting = o.status === "paid" || o.status === "preparing", asks: string[] = o.asks || [];
  // Asked to see first and not paid yet: only the teaser of the count leaves the server, never the report itself.
  const look = lookView(o, s.quick, Date.now(), QUICK_WAIT_MS);
  // The job was asked at the payment, and again after a change.
  const asked = Math.max(Date.parse(o.paid_at || "") || 0, Date.parse(o.quick_asked_at || "") || 0), soon = asked > 0 && Date.now() - asked < QUICK_WAIT_MS;
  return {
    order_no: o.order_no, status: o.status, product: o.product, price_centavos: o.price_centavos,
    lat: o.lat, lon: o.lon, place: o.place, goal: o.goal, lot: o.lot, facts: o.facts, shops: o.shops || [], lang: o.lang,
    ready_by: o.ready_by, paid_at: o.paid_at, created_at: o.created_at, refunded_at: o.refunded_at,
    can_change_pin: !look && (o.status === "awaiting_payment" || o.status === "paid") && o.pin_changes < 1,
    can_add_facts: !look && (o.status === "awaiting_payment" || o.status === "paid"),
    look,
    question_asked: !!o.question, rating: o.rating,
    report: o.status === "ready" ? o.report : null,
    report_version: o.status === "ready" ? o.report_version : 0,
    // The quick report shows only until the checked one is published.
    quick: waiting && o.quick_report ? o.quick_report : null,
    quick_coming: waiting && !o.quick_report && !o.quick_note && s.quick && soon,
    // Promised at the payment and not made: the map holds too little here, or the job did not answer in time.
    quick_missed: waiting && s.quick && !o.quick_report && (!!o.quick_note || !soon),
    // The shops were corrected, so the quick report is being counted again. The old one stays until then.
    quick_again: waiting && !!o.quick_report && o.quick_again === true && soon,
    quick_at: waiting && o.quick_report ? o.quick_at : null,
    delivered_at: o.delivered_at,
    // Whether PayMongo answered about an unpaid order. Without its answer the page does not say "nothing was charged".
    pay_asked: o._asked === false,
    // Past the promised time: the full refund promised on the pay page can be asked for here.
    late: waiting && !!o.ready_by && Date.parse(o.ready_by) < Date.now(),
    refund_asked: asks.includes("refund"),
    refund_state: o.status === "refunded" ? o.refund_state || "sent" : null,
    refund_link: o.status === "refunded" && o.refund_state === "claim" ? o.refund_link : null,
    sent_to: maskContact(o.contact_email, o.contact_phone),
    // Only with a report to show it in.
    google_key: GOOGLE_MAPS_BROWSER_KEY && (o.status === "ready" || (waiting && o.quick_report)) ? GOOGLE_MAPS_BROWSER_KEY : null,
  };
}

async function lead(ctx: Ctx, fields: { name: string; email: string; phone: string; channel: string; service: string; notes: string; key: string | null; agentSlug?: string | null; town?: string }) {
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
      // The town decides which broker gets them (crm_leads_route, migration 0033).
      town: str(fields.town, 80),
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
    lighter: s.lighter,
    light_price_centavos: s.lightPriceCentavos,
    home_price_centavos: s.homePriceCentavos,
    home_light_price_centavos: s.homeLightPriceCentavos,
    ready_by: due ? new Date(due).toISOString() : null,
    // Until when that time holds. The page asks again after it, and says it when it is near.
    pay_by: due ? new Date(slotEnds(Date.now(), s.cutoffHour)).toISOString() : null,
    seller: { name: s.sellerName, address: s.sellerAddress, tin: s.sellerTin },
    notice_version: PRIVACY_NOTICE_VERSION,
    methods: PAYMONGO_METHODS,
    quick: s.quick,
    // The form may offer "See my free result" beside the pay button.
    see_first: s.seeFirst,
    sends: canSend(),
  });
}

// The areas a report can be ordered for. The file comes from the site itself and changes every month, so it is read
// again after an hour. When the site does not answer, the page's own check has to do: a sale is not refused for that.
let areas: any = null, areasAt = 0;
async function coveredPlace(lat: number, lon: number, chosen: any, s: Prices, seen?: { price?: number; report?: unknown }) {
  if (!areas || Date.now() - areasAt > 3600_000) {
    try {
      const r = await fetch(SITE_URL + "/data/location-snapshot/sure.json", { signal: QUICKLY() }), d = r.ok ? await r.json() : null;
      if (!d || !Array.isArray(d.towns) || !d.towns.length) throw new Error("status " + r.status);
      areas = d; areasAt = Date.now();
    } catch (err) {
      console.error("report-order areas", (err as Error).message);
      // Without the list, the page's own word says which report it offered. A page from before it sent that word is known
      // by the price it showed, where the two reports have two prices.
      if (!areas) {
        const place = cleanPlace(chosen), full = priceFor("full", place, lat, lon, s), light = priceFor("lighter", place, lat, lon, s);
        const lite = seen?.report === "lighter" || (seen?.report == null && seen?.price === light && light !== full);
        return s.lighter && lite ? reportFor(null, chosen, s, lat, lon) : { place, tier: "full" as const, price: full };
      }
    }
  }
  return reportFor(sureAt(areas, lat, lon, chosen), chosen, s, lat, lon);
}

async function createOrder(ctx: Ctx, req: Request) {
  const body = await readJson(req);
  const s = await settings(ctx);
  // Staff can place an order while the page is switched off, to test it end to end.
  if (!s.enabled && !(await staff(ctx, req))) return json({ error: "Location reports are not open for orders yet" }, 403);
  const v = validateOrder(body);
  if (!v.ok) return json({ error: v.error }, 400);
  const seen = Number(body.price_seen);
  const covered = await coveredPlace(v.order.lat, v.order.lon, v.order.place, s, { price: seen, report: body.report_seen });
  if (!covered) return json({ error: NOT_COVERED }, 400);
  v.order.place = covered.place;
  const price = covered.price;
  // Twenty, not five: a mobile network puts many customers behind one address.
  if (!(await allow(ctx, "order", 20))) return json({ error: "Too many orders from this connection. Please try again in an hour" }, 429);
  // "See first": the order is saved unpaid and counted, and the customer pays after seeing the first result.
  const look = body.look === true;
  if (look && !s.seeFirst) return json({ error: "The free first result is not offered right now. You can still order the report", look_off: true }, 409);
  const due = await promise(ctx, s, Date.now());
  if (due === null) return json({ error: "Orders are paused for now. Please try again tomorrow" }, 503);
  if (!PAYMONGO_SECRET_KEY) return json({ error: "Online payment is not set up yet" }, 503);
  // The page may have been open since before the price changed. Nobody pays a price they did not see, or gets another
  // report than the one they saw (two reports can be set to one price, so the price alone would not tell).
  if ((body.price_seen != null && seen !== price) || (body.report_seen != null && body.report_seen !== covered.tier)) return json({ error: "The price has changed. Look at the new price, then press Pay again", price_centavos: price, report: covered.tier }, 409);

  const key = str(req.headers.get("idempotency-key") || "", 200) || null;
  let order: any = null, lookedSame = false;
  if (key) {
    const { data } = await ctx.admin.from("report_orders").select("*").eq("idempotency_key", key).maybeSingle();
    if (data) order = data;
    // A second tap on "See my free result" with nothing changed: the count that was asked for stands.
    lookedSame = !!(order && order.look_asked_at && sameAnswers(order, v.order));
    // The payment page did not open the first time, or the customer came back from it and changed an answer. The
    // order stays one order: it takes the new answers and today's price, and its old payment page is closed.
    if (order && (order.status === "awaiting_payment" || order.status === "expired")) {
      if ((await paidAlready(ctx, order)) === true) order.status = "paid";
      else {
        await expireCheckout(order.paymongo_session_id);
        const { data: fresh, error } = await ctx.admin.from("report_orders").update({ ...v.order, status: "awaiting_payment", price_centavos: price }).eq("id", order.id).in("status", ["awaiting_payment", "expired"]).select("*").maybeSingle();
        if (error) { console.error("report-order retry", error.message); throw new HttpError(500, "Could not save the order. Please try again"); }
        if (fresh) order = fresh;
      }
    }
    // The key belongs to an order that is paid, and this is another question or another spot: the page takes a new key.
    if (order && order.status !== "awaiting_payment" && !sameOrder(order, v.order)) return json({ error: "Please press Pay again", used: true }, 409);
  }
  // The same customer, spot and question, already paid: asked once, so nobody pays twice by accident.
  if (!order && body.again !== true) {
    if (await paidTwin(ctx, v.order)) return json({ error: "You already paid for this report. Your link was sent when you paid", twice: true }, 409);
  }
  // Free first results are limited three ways, so they cannot be used to keep the job busy or to send mail to strangers:
  // by connection, by the email or number that asks, and by a number a day for everybody together.
  if (look && !lookedSame && (!order || order.status === "awaiting_payment")) {
    const who = (v.order.contact_email || v.order.contact_phone || "").toLowerCase();
    if (!(await allow(ctx, "look", 6)) || (who && !(await allow(ctx, "look-contact", 3, 86400, who)))) return json({ error: "Too many free first results asked for. You can still order the report, or try again tomorrow", look_full: true }, 429);
    const { data: today, error: countError } = await ctx.admin.rpc("report_looks_today");
    if (countError) { console.error("report-order look count", countError.message); throw new HttpError(500, "Could not process the request. Please try again"); }
    if (Number(today) >= s.lookCap) return json({ error: "The free first results for today are all taken. You can still order the report, or try again tomorrow", look_full: true }, 429);
  }
  if (!order) {
    const now = new Date().toISOString();
    for (let tries = 0; tries < 4 && !order; tries++) {
      const id = crypto.randomUUID();
      const orderNo = orderNoFrom(crypto.getRandomValues(new Uint8Array(8)));
      const code = await linkCode(ctx.pepper, id, orderNo);
      const { data, error } = await ctx.admin.from("report_orders").insert({
        id, order_no: orderNo, link_hash: await sha256Hex(code), status: "awaiting_payment", product: PRODUCT,
        price_centavos: price, ...v.order, consent_at: now, notice_version: PRIVACY_NOTICE_VERSION,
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
  const code = await linkCode(ctx.pepper, order.id, order.order_no);
  if (order.status !== "awaiting_payment") return json({ ok: true, order_no: order.order_no, code, status: order.status, duplicated: true });
  if (look) {
    if (!lookedSame) {
      // A first ask, or the answers changed since the last one: the old count was about other answers.
      const first = !order.look_asked_at;
      const { data: asked, error } = await ctx.admin.from("report_orders").update({ look_asked_at: new Date().toISOString(), look_teaser: null, quick_report: null, quick_at: null, quick_note: null, quick_again: false, quick_tries: 0, quick_claimed_at: null, paymongo_session_id: null })
        .eq("id", order.id).eq("status", "awaiting_payment").select("*").maybeSingle();
      if (error || !asked) { if (error) console.error("report-order look", error.message); throw new HttpError(500, "Could not save the order. Please try again"); }
      order = asked;
      await event(ctx, order.id, "look_asked", { again: !first });
      await count(ctx, "look");
      await Promise.all([first ? notify(order, "look", code) : false, startQuickJob()]);
    }
    return json({ ok: true, order_no: order.order_no, code, look: true, price_centavos: order.price_centavos }, lookedSame ? 200 : 201);
  }
  const checkout = await createCheckout(order, code);
  await ctx.admin.from("report_orders").update({ paymongo_session_id: checkout.id, checkout_at: new Date().toISOString() }).eq("id", order.id);
  return json({ ok: true, order_no: order.order_no, code, checkout_url: checkout.url, ready_by: new Date(due).toISOString(), price_centavos: order.price_centavos }, 201);
}

async function payAgain(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (o.status !== "awaiting_payment" && o.status !== "expired") return json({ error: "This order is already paid", paid: true }, 409);
  // PayMongo could not be asked. Opening a second payment page now could charge the customer twice.
  if (o._asked === null && o.paymongo_session_id) return json({ error: "PayMongo does not answer right now. Please try again in a minute" }, 503);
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
    const was = (o.place || {}).report === "lighter" ? "lighter" : "full";
    // A paid lighter order keeps its one pin change when the lighter report has been switched off since.
    const now = await settings(ctx), s = was === "lighter" ? { ...now, lighter: true } : now;
    const covered = await coveredPlace(lat, lon, pin.place, s, { report: was });
    if (!covered) return json({ error: NOT_COVERED }, 400);
    // The two reports are two products, so a pin cannot move from the area of one into the area of the other.
    if (covered.tier !== was) return json({ error: was === "lighter" ? "The new spot is in an area that gets the full report, and your order is for the lighter one. Choose a spot nearer the first one, or ask us" : "The new spot is outside the area of the full report you paid for. Choose a spot nearer the first one, or ask us" }, 400);
    // Nor between Batangas and the rest of the country, while those have two prices.
    if (atHome(o.place, o.lat, o.lon) !== atHome(covered.place, lat, lon) && (was === "lighter" ? s.homeLightPriceCentavos !== s.lightPriceCentavos : s.homePriceCentavos !== s.priceCentavos)) return json({ error: "The new spot has another price. Choose a spot in the same province as the first one." }, 400);
    patch.lat = Math.round(lat * 1e6) / 1e6; patch.lon = Math.round(lon * 1e6) / 1e6;
    patch.place = covered.place; patch.pin_changes = 1; patch.snapshot = null;
    // What was said of the shops belongs to the old spot when the pin moved farther than a short walk.
    if (Math.hypot((lat - o.lat) * 111000, (lon - o.lon) * 108000) > 300) patch.shops = [];
  }
  if (!Object.keys(patch).length) return json({ error: "Nothing to save" }, 400);
  const { error } = await ctx.admin.from("report_orders").update(patch).eq("id", o.id).in("status", ["awaiting_payment", "paid"]);
  if (error) throw new HttpError(500, "Could not save. Please try again");
  await event(ctx, o.id, patch.pin_changes ? "pin_changed" : "facts_added");
  // The quick report was counted for the old pin.
  return json({ ok: true, again: patch.pin_changes ? await countAgain(ctx, o, true) : false });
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
  if (o.status === "ready") await asked(ctx, o, "shops");
  if (o.status === "ready") await tellStaff(ctx, "Shops corrected: " + o.order_no, "The customer says " + n("closed") + " closed, " + n("open") + " open and " + n("new") + " missing. Check them, then publish a corrected report.");
  return json({ ok: true, shops, again });
}
async function countAgain(ctx: Ctx, o: any, moved = false): Promise<boolean> {
  if (!["paid", "preparing"].includes(o.status)) return false;
  const { data, error } = await ctx.admin.rpc("report_quick_again", { p_id: o.id, p_moved: moved });
  if (error) { console.error("report-order count again", error.message); return false; }
  if (data === true) await startQuickJob();
  return data === true;
}

// Something the customer waits an answer for. It stays on the order until staff answer it, so it is not lost
// when the note in the bell has been read.
async function asked(ctx: Ctx, o: any, what: string) {
  const { error } = await ctx.admin.from("report_orders").update({ asks: [...new Set([...(o.asks || []), what])] }).eq("id", o.id);
  if (error) console.error("report-order asks", error.message);
}

// "Full refund if the report is late", as the pay page promises. A person of the office sends the money back.
async function askRefund(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo);
  if (!["paid", "preparing"].includes(o.status) || !o.ready_by || Date.parse(o.ready_by) > Date.now()) return json({ error: "A refund can be asked for here when the report is late" }, 409);
  if ((o.asks || []).includes("refund")) return json({ ok: true, repeated: true });
  await asked(ctx, o, "refund");
  await event(ctx, o.id, "refund_asked");
  await tellStaff(ctx, "Refund asked: " + o.order_no, "The report is late and the customer asks for the money back. Open Report orders and refund it.");
  return json({ ok: true });
}

// A slip in the email or number: the customer still has the page, but would never hear that the report is ready.
async function saveContact(ctx: Ctx, req: Request, orderNo: string) {
  const o = await customerOrder(ctx, req, orderNo), body = await readJson(req);
  if (o.status === "refunded") return json({ error: "This order can no longer be changed" }, 409);
  const v = validateOrder({ lat: o.lat, lon: o.lon, contact: { email: body.email, phone: body.phone }, consent: true });
  if (!v.ok) return json({ error: v.error }, 400);
  if (!(await allow(ctx, "contact", 5))) return json({ error: "Too many tries. Please try again in an hour" }, 429);
  const { data, error } = await ctx.admin.from("report_orders").update({ contact_email: v.order.contact_email, contact_phone: v.order.contact_phone }).eq("id", o.id).select("*").maybeSingle();
  if (error || !data) throw new HttpError(500, "Could not save. Please try again");
  await event(ctx, o.id, "contact_changed");
  const sent = await notify(data, "link", o._code);
  return json({ ok: true, sent_to: maskContact(data.contact_email, data.contact_phone), sent: sent.email || sent.sms });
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
    await event(ctx, o.id, "wrong_detail", { text }); await asked(ctx, o, "wrong");
    await tellStaff(ctx, "Wrong detail reported: " + o.order_no, text.slice(0, 300));
    return json({ ok: true });
  }
  if (action === "question") {
    const text = str(body.text, 600);
    if (text.length < 5) return json({ error: "Type your question" }, 400);
    if (o.question) return json({ error: "One follow-up question is included, and it was already asked" }, 409);
    await ctx.admin.from("report_orders").update({ question: text }).eq("id", o.id).is("question", null);
    await event(ctx, o.id, "question", { text }); await asked(ctx, o, "question");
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
      key: "report-broker:" + o.id, town: place.town || "",
    });
    if (await event(ctx, o.id, "broker_lead", { lead: saved.id }, "broker:" + o.id)) await count(ctx, "broker_lead");
    return json({ ok: true, ref: saved.ref });
  }
  return json({ error: "Not found" }, 404);
}

async function resend(ctx: Ctx, req: Request) {
  const body = await readJson(req);
  // The same answer whether an order was found or not, so nobody can test whose orders are here.
  const same = json({ ok: true, message: "If we find an order for this contact, the link is on its way." });
  if (!(await allow(ctx, "resend", 3))) return json({ error: "Too many tries. Please try again in an hour" }, 429);
  const orderNo = str(body.order_no, 20).toUpperCase(), typed = str(body.contact, 254).toLowerCase(), mobile = cleanMobile(typed);
  const pick = () => ctx.admin.from("report_orders").select("id, order_no, link_hash, lang, contact_email, contact_phone, ready_by, status");
  let found: any[] = [];
  if (isOrderNo(orderNo)) {
    const { data: o } = await pick().eq("order_no", orderNo).maybeSingle();
    if (o && contactMatches(o, typed)) found = [o];
  } else if (!orderNo && (looksLikeEmail(typed) || mobile.length >= 9)) {
    // No order number: the links of the last paid orders go to the contact itself, five times a day at most.
    if (!(await allow(ctx, "resend-to", 5, 86400, typed))) return same;
    const { data } = await pick().in("status", ["paid", "preparing", "ready"]).eq(looksLikeEmail(typed) ? "contact_email" : "contact_phone", looksLikeEmail(typed) ? typed : mobile).order("created_at", { ascending: false }).limit(3);
    found = data || [];
  }
  for (const o of found) {
    const code = await linkCode(ctx.pepper, o.id, o.order_no);
    // The server secret changed since the order was made: the old link stops and this one takes over.
    if (!sameText(await sha256Hex(code), o.link_hash)) await ctx.admin.from("report_orders").update({ link_hash: await sha256Hex(code) }).eq("id", o.id);
    const sent = await notify(o, "link", code);
    await event(ctx, o.id, "link_resent", { email: sent.email, sms: sent.sms });
    if (!sent.email && !sent.sms) await tellStaff(ctx, "Send a link by hand: " + o.order_no, "The customer lost the link and it could not be sent by itself. Open the order, press Get the customer's link and send it to the contact on the order.");
  }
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
    key: str(req.headers.get("idempotency-key") || "", 200) || null, town: place.town || "",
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
  const back = readRefundEvent(body);
  if (back) return await refundEnded(ctx, back);
  const ev = readPaidEvent(body);
  if (!ev || ev.type !== "checkout_session.payment.paid") return json({ ok: true, ignored: true });
  if (!isOrderNo(ev.reference) || !ev.paymentId) return json({ ok: true, ignored: true });
  const { data: o, error } = await ctx.admin.from("report_orders").select("*").eq("order_no", ev.reference).maybeSingle();
  // PayMongo sends the message again when this call fails, so a database that is down loses nothing.
  if (error) { console.error("report-order webhook read", error.message); return json({ error: "Could not read the order" }, 500); }
  if (!o) {
    // An unpaid order is cleared away after seven days, and a payment page can be paid after that.
    await tellStaff(ctx, "Money without an order: " + ev.reference, "PayMongo took payment " + ev.paymentId + " for an order that is no longer here. Refund it in the PayMongo dashboard.");
    return json({ ok: true, ignored: true });
  }
  const done = await takePayment(ctx, o, ev, check.live);
  return done.failed ? json({ error: "Could not record the payment" }, 500) : json({ ok: true, ...(done.repeated ? { repeated: true } : {}), ...(done.short ? { ignored: true } : {}) });
}

// Marks an order paid, once, however many times and by whichever way the news of the payment comes.
async function takePayment(ctx: Ctx, o: any, ev: SessionPay, live: boolean): Promise<{ taken: boolean; repeated?: boolean; short?: boolean; failed?: boolean }> {
  if (o.paymongo_payment_id === ev.paymentId) return { taken: true, repeated: true };
  if (ev.amount < o.price_centavos) {
    if (await event(ctx, o.id, "payment_short", { paid: ev.amount, price: o.price_centavos, payment: ev.paymentId }, "short:" + ev.paymentId)) {
      await tellStaff(ctx, "Payment below the price: " + o.order_no, "PayMongo reported a payment smaller than the order's price. The order was not marked paid.");
    }
    return { taken: false, short: true };
  }
  if (o.status !== "awaiting_payment" && o.status !== "expired") {
    // A second payment for an order that is already paid: keep the record and let staff refund it.
    if (await event(ctx, o.id, "extra_payment", { payment: ev.paymentId, amount: ev.amount }, "extra:" + ev.paymentId)) {
      await tellStaff(ctx, "Second payment on " + o.order_no, "This order was paid twice. Refund payment " + ev.paymentId + " in PayMongo.");
    }
    return { taken: true, repeated: true };
  }
  const s = await settings(ctx);
  const due = (await promise(ctx, { dailyCap: Math.max(1, s.dailyCap), cutoffHour: s.cutoffHour }, Date.now())) ?? readySlot(Date.now(), s.cutoffHour, 1).dueMs;
  const now = new Date().toISOString();
  const { data: moved, error } = await ctx.admin.from("report_orders")
    .update({
      status: "paid", paymongo_payment_id: ev.paymentId, paymongo_session_id: ev.sessionId || o.paymongo_session_id, payment_method: ev.method || null, paid_at: now, ready_by: new Date(due).toISOString(),
      // Paid after a free first result: that count opens at once, and the job counts it once more as it does for every
      // paid order (with the Claude check). One that could not be counted is tried again, and then staff hear.
      ...(o.look_asked_at ? { quick_again: !!o.quick_report, quick_note: null, quick_tries: 0, quick_claimed_at: null, quick_asked_at: now } : {}),
    })
    .eq("id", o.id).in("status", ["awaiting_payment", "expired"]).select("*");
  if (error) { console.error("report-order mark paid", error.message); return { taken: false, failed: true }; }
  if (!moved || !moved.length) return { taken: true, repeated: true };
  await event(ctx, o.id, "paid", { method: ev.method, live, amount: ev.amount }, "paid:" + ev.paymentId);
  await count(ctx, "paid");
  await tellStaff(ctx, "New paid location report: " + o.order_no, "Ready by " + manilaLabel(due) + ". Open Report orders to prepare it.");
  // The question before payment stops a second order only when the first was paid by then. Two open tabs get past it.
  const twin = await paidTwin(ctx, moved[0]);
  if (twin) await tellStaff(ctx, "Maybe paid twice: " + o.order_no, "The same customer also paid " + twin + " for the same spot and question. Ask them, then refund one.");
  await Promise.all([notify(moved[0], "paid", await linkCode(ctx.pepper, o.id, o.order_no), s.quick), s.quick ? startQuickJob() : false]);
  return { taken: true };
}

// Another paid order of the last 30 days for the same person, spot and question.
async function paidTwin(ctx: Ctx, o: any): Promise<string> {
  const since = new Date(Date.now() - 30 * 86400000).toISOString(), box = 0.001;
  const { data: near } = await ctx.admin.from("report_orders").select("order_no, lat, lon, goal, contact_email, contact_phone").in("status", ["paid", "preparing", "ready"])
    .gte("created_at", since).gte("lat", o.lat - box).lte("lat", o.lat + box).gte("lon", o.lon - box).lte("lon", o.lon + box).limit(50);
  const hit = (near || []).find((x: any) => x.order_no !== o.order_no && sameOrder(x, o) && [o.contact_email, o.contact_phone].some((c) => c && contactMatches(x, c)));
  return hit ? hit.order_no : "";
}

// PayMongo says how a refund ended. One to QR Ph fails when the customer did not open the link in three days.
async function refundEnded(ctx: Ctx, r: { refundId: string; paymentId: string; status: string }) {
  if (!r.refundId || (r.status !== "succeeded" && r.status !== "failed")) return json({ ok: true, ignored: true });
  const state = r.status === "succeeded" ? "done" : "failed";
  const { data: moved, error } = await ctx.admin.from("report_orders").update({ refund_state: state }).eq("refund_id", r.refundId).eq("status", "refunded").in("refund_state", ["sent", "claim"]).select("id, order_no");
  if (error) { console.error("report-order refund message", error.message); return json({ error: "Could not record the refund" }, 500); }
  if (!moved || !moved.length) return json({ ok: true, ignored: true });
  await event(ctx, moved[0].id, state === "done" ? "refund_done" : "refund_failed", { refund: r.refundId }, "refund-end:" + r.refundId);
  if (state === "failed") await tellStaff(ctx, "Refund did not arrive: " + moved[0].order_no, "The customer did not collect it in time, or the bank refused it. Open the order and refund it again.");
  return json({ ok: true });
}

// ---- Staff calls -------------------------------------------------------------------------------

const ADMIN_LIST = "id, order_no, status, product, price_centavos, lat, lon, place, goal, lang, contact_name, contact_email, contact_phone, broker_followup, listing_id, payment_method, paid_at, ready_by, look_asked_at, delivered_at, first_opened_at, refunded_at, refund_reason, refund_state, rating, invoice_no, report_version, question, asks, quick_at, quick_note, created_at";

async function adminCall(ctx: Ctx, req: Request, parts: string[]) {
  const who = await staff(ctx, req);
  if (!who) return json({ error: "Staff sign-in required" }, 401);
  if (req.method === "GET" && parts[1] === "orders" && !parts[2]) {
    const read = () => ctx.admin.from("report_orders").select(ADMIN_LIST + ", paymongo_session_id, checkout_at").order("created_at", { ascending: false }).limit(300);
    let { data, error } = await read();
    if (error) throw new HttpError(500, "Could not read the orders");
    // Somebody may have paid and closed the page while PayMongo's message was lost. Nobody else would ever ask.
    const open = (data || []).filter((o: any) => (o.status === "awaiting_payment" || o.status === "expired") && o.paymongo_session_id && Date.now() - Date.parse(o.checkout_at || o.created_at) < 3 * 86400000).slice(0, 10);
    if ((await Promise.all(open.map((o: any) => paidAlready(ctx, o)))).includes(true)) ({ data, error } = await read());
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const { data: funnel } = await ctx.admin.from("report_funnel_daily").select("day, step, n").gte("day", since);
    const s = await settings(ctx);
    return json({ orders: (data || []).map(({ paymongo_session_id: _s, checkout_at: _c, ...o }: any) => o), funnel: funnel || [], settings: s, payments_ready: !!PAYMONGO_SECRET_KEY, webhook_ready: !!PAYMONGO_WEBHOOK_SECRET, email_ready: !!RESEND_API_KEY, sms_ready: !!SEMAPHORE_API_KEY, google_ready: !!GOOGLE_MAPS_BROWSER_KEY, google_key: GOOGLE_MAPS_BROWSER_KEY || null });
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
    const problems = [...validateReport(body.report, o.order_no), ...wrongSpot(body.report, o), ...(body.report && typeof body.report === "object" ? numberGuard(body.report, [o.price_centavos / 100]) : [])];
    if (action === "check") return json({ ok: problems.length === 0, problems });
    if (problems.length) return json({ error: "The report was not published", problems }, 422);
    if (!["paid", "preparing", "ready"].includes(o.status)) return json({ error: "Only a paid order can receive a report" }, 409);
    const first = o.status !== "ready";
    const now = new Date().toISOString();
    // A report started from the quick one loses its "not yet checked" mark here: a person is publishing it.
    const report = { ...(body.report as Record<string, unknown>), about: { ...((body.report as any).about || {}), version: o.report_version + 1, quick: undefined, quick_notes: undefined } };
    // Publishing a corrected report answers what the customer said was wrong. A question still needs its own answer.
    const asks = (o.asks || []).filter((x: string) => x !== "wrong" && x !== "shops" && x !== "refund");
    const { data: moved, error: upErr } = await ctx.admin.from("report_orders")
      .update({ asks, report, report_version: o.report_version + 1, status: "ready", checked_by: who.id, delivered_at: o.delivered_at || now })
      .eq("id", id).in("status", ["paid", "preparing", "ready"]).select("*");
    if (upErr || !moved || !moved.length) { console.error("report-order publish", upErr && upErr.message); return json({ error: "Could not save the report" }, 500); }
    await event(ctx, id, first ? "published" : "corrected", { version: o.report_version + 1 }, null, who.id);
    if (first) await count(ctx, "delivered");
    const sent = await notify(moved[0], "ready", await linkCode(ctx.pepper, o.id, o.order_no));
    return json({ ok: true, version: o.report_version + 1, notified: sent });
  }
  if (action === "answered") {
    if (!(o.asks || []).length) return json({ ok: true });
    const { error: ansErr } = await ctx.admin.from("report_orders").update({ asks: [] }).eq("id", id);
    if (ansErr) throw new HttpError(500, "Could not save");
    await event(ctx, id, "answered", { asks: o.asks }, null, who.id);
    return json({ ok: true });
  }
  if (action === "refund") {
    const body = await readJson(req);
    const reason = str(body.reason, 400), byHand = body.by_hand === true;
    if (reason.length < 3) return json({ error: "Give the reason for the refund" }, 400);
    // A refund that did not arrive can be sent again.
    const again = o.status === "refunded" && o.refund_state === "failed";
    if ((!["paid", "preparing", "ready"].includes(o.status) && !again) || !o.paymongo_payment_id) return json({ error: "Only a paid order can be refunded" }, 409);
    let refundId = "", claim = "";
    // `by_hand`: the money went back in the PayMongo dashboard or by a bank transfer, so only the record is made.
    if (!byHand) {
      if (!PAYMONGO_SECRET_KEY) return json({ error: "Online payment is not set up" }, 503);
      const qr = /qr/i.test(o.payment_method || "");
      let r: Response | null = null, text = "";
      for (const url of qr ? [PAYMONGO_QRPH_REFUND_URL, PAYMONGO_REFUND_URL] : [PAYMONGO_REFUND_URL]) {
        r = await fetch(url, {
          method: "POST",
          headers: { Authorization: paymongoAuth(), "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ data: { attributes: { amount: o.price_centavos, payment_id: o.paymongo_payment_id, reason: "others", notes: reason.slice(0, 250) } } }),
        });
        text = await r.text();
        if (r.status !== 404 || /resource_not_found|payment_not_found/.test(text)) break;
      }
      let link = "";
      try { const d = JSON.parse(text).data; refundId = String(d.id || ""); link = String((d.attributes || {}).transfer_link || ""); } catch (_e) { /* not JSON */ }
      if (!r || !r.ok || !refundId) {
        // Two people pressed at the same moment: the other one's refund stands.
        const { data: now } = await ctx.admin.from("report_orders").select("status, refund_state").eq("id", id).maybeSingle();
        if (now && now.status === "refunded" && now.refund_state !== "failed") return json({ ok: true, repeated: true });
        console.error("report-order refund", r && r.status, text.slice(0, 300));
        return json({ error: refundRefusal(r ? r.status : 0, text), by_hand: true }, 502);
      }
      if (/^https:\/\/[a-z0-9.-]*paymongo[a-z0-9.-]*\.com\//i.test(link)) claim = link.slice(0, 500);
    }
    const now = new Date().toISOString();
    const { data: moved, error: refErr } = await ctx.admin.from("report_orders").update({ status: "refunded", refund_id: refundId || null, refund_reason: reason, refunded_at: now, refund_state: claim ? "claim" : "sent", refund_link: claim || null, asks: [] }).eq("id", id).select("*");
    if (refErr || !moved || !moved.length) { console.error("report-order refund record", refErr && refErr.message); return json({ error: "The money was sent back, but the order could not be marked. Record it here again as sent back by hand", by_hand: true }, 500); }
    await event(ctx, id, "refunded", { reason, refund: refundId || "by hand" }, refundId ? "refund:" + refundId : null, who.id);
    if (!again) await count(ctx, "refunded");
    const sent = await notify(moved[0], "refunded", await linkCode(ctx.pepper, o.id, o.order_no));
    return json({ ok: true, refund_id: refundId, claim, notified: sent });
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
      if (c === "refund") return await askRefund(ctx, req, b);
      if (c === "contact") return await saveContact(ctx, req, b);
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

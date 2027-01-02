// Pure rules of the paid Location Business Report: no network, no database, no Deno calls, so
// tests/report_order_node.js and tests/report_guard_node.js can load this file as it is.
// index.ts (same folder) does the talking to Supabase and PayMongo.

export const PRIVACY_NOTICE_VERSION = "2026-12-31";
export const PRODUCT = "location-business-report";
export const DEFAULT_PRICE_CENTAVOS = 99900;
// The lighter report, for a spot outside the sure areas (tools/location/quick_report.js). Off until the owner turns it on.
export const DEFAULT_LIGHT_PRICE_CENTAVOS = 49900;
// Batangas has its own two prices (the owner, 2026-12-29).
export const HOME_PROVINCE = "Batangas";
export const DEFAULT_HOME_PRICE_CENTAVOS = 49900;
export const DEFAULT_HOME_LIGHT_PRICE_CENTAVOS = 29900;
export const ORDER_EXPIRES_MS = 60 * 60 * 1000;
// "See first": the most free first results in one day unless the owner sets another number.
export const DEFAULT_LOOK_CAP = 40;
export const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
export const STATUSES = ["awaiting_payment", "paid", "preparing", "ready", "refunded", "expired"];

export type Problem = { where: string; problem: string };

export function str(v: unknown, max: number): string {
  // The cut may fall inside an emoji. Half of one is not valid text, and the database refuses the whole order for it.
  return String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max)
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
}

export function looksLikePhone(text: string): boolean {
  const digits = text.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && !/^(\d)\1+$/.test(digits);
}

// An order needs a number that can receive the link by text: a Philippine mobile number, or a foreign number
// written with its + sign. js/location_screen.js (phoneOk) says the same on the page.
export function looksLikeMobile(text: string): boolean {
  const t = text.trim(), d = t.replace(/\D/g, "");
  if (/^(\d)\1+$/.test(d)) return false;
  return /^(63|0)?9\d{9}$/.test(d) || (t[0] === "+" && d.slice(0, 2) !== "63" && d.length >= 8 && d.length <= 15);
}

// The number as it is kept: 09171234567 for a Philippine mobile however it was typed, so the same person is found
// again; +971501234567 for one abroad.
export function cleanMobile(text: string): string {
  const d = text.replace(/\D/g, "");
  return isPhMobile(text) ? "0" + d.slice(-10) : d ? "+" + d : "";
}
// The text service reaches Philippine mobile numbers only.
export function isPhMobile(text: string): boolean { return /^(63|0)?9\d{9}$/.test(text.replace(/\D/g, "")); }

// "an***@gmail.com", "0917 *** 4567": enough to see a slip, too little to be of use to somebody else.
export function maskContact(email?: string | null, phone?: string | null): string {
  const e = String(email || ""), at = e.indexOf("@"), d = String(phone || "").replace(/\D/g, "");
  return [at > 0 ? e.slice(0, Math.min(2, at)) + "***" + e.slice(at) : "", d.length >= 7 ? (String(phone)[0] === "+" ? "+" : "") + d.slice(0, 4) + " *** " + d.slice(-4) : ""].filter(Boolean).join(", ");
}

export function looksLikeEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text) && text.length <= 254;
}

export function hex(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < u.length; i++) out += u[i].toString(16).padStart(2, "0");
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function hmac(secret: string, text: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

// Compares two strings without stopping at the first different character.
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---- Order number and private link -------------------------------------------------------------

const ORDER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

export function orderNoFrom(bytes: Uint8Array): string {
  let out = "LR-";
  for (let i = 0; i < 8; i++) out += ORDER_ALPHABET[bytes[i] % ORDER_ALPHABET.length];
  return out;
}

export function isOrderNo(text: string): boolean {
  return /^LR-[A-Z0-9]{8}$/.test(text);
}

// The private link code is worked out from the order and a server secret, so it can be sent again
// later without ever being stored. The database keeps only its SHA-256.
export async function linkCode(secret: string, orderId: string, orderNo: string): Promise<string> {
  const mac = await hmac(secret, "report-link:" + orderId + ":" + orderNo);
  let bin = "";
  for (let i = 0; i < mac.length; i++) bin += String.fromCharCode(mac[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isLinkCode(text: string): boolean {
  return /^[A-Za-z0-9_-]{40,64}$/.test(text);
}

// ---- PayMongo webhook signature ----------------------------------------------------------------
// Header: "t=<unix seconds>,te=<test signature>,li=<live signature>". The signed text is the time,
// a dot and the raw body, HMAC-SHA256 with the webhook's secret, as hex.

export function parseSignatureHeader(header: string): { t: string; te: string; li: string } {
  const out = { t: "", te: "", li: "" };
  for (const part of String(header || "").split(",")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === "t" || k === "te" || k === "li") out[k] = v;
  }
  return out;
}

export async function verifyPaymongoSignature(header: string, rawBody: string, secret: string, nowSec: number, oldestSec = 7 * 86400): Promise<{ ok: boolean; reason: string; live: boolean }> {
  if (!secret) return { ok: false, reason: "no webhook secret is set", live: false };
  const sig = parseSignatureHeader(header);
  if (!/^\d{9,11}$/.test(sig.t)) return { ok: false, reason: "no time in the signature", live: false };
  // PayMongo sends a message that failed again, up to twelve times and more and more slowly. Refusing an old one would
  // lose a payment made while this server was down. A copied message changes nothing: each payment counts once.
  if (Number(sig.t) - nowSec > 300 || nowSec - Number(sig.t) > oldestSec) return { ok: false, reason: "the message is too old", live: false };
  const expected = hex(await hmac(secret, sig.t + "." + rawBody));
  if (sig.li && sameText(expected, sig.li.toLowerCase())) return { ok: true, reason: "", live: true };
  if (sig.te && sameText(expected, sig.te.toLowerCase())) return { ok: true, reason: "", live: false };
  return { ok: false, reason: "the signature does not match", live: false };
}

// What a "checkout_session.payment.paid" message says, whichever way PayMongo nests it.
export function readPaidEvent(body: any): (SessionPay & { type: string; live: boolean }) | null {
  const event = body && body.data && body.data.attributes && body.data.attributes.type ? body.data : body;
  const attrs = event && event.attributes;
  if (!attrs || typeof attrs.type !== "string") return null;
  return { type: attrs.type, ...readSession(attrs.data), live: attrs.livemode === true };
}

// The payment on a checkout session, the same way for a message and for PayMongo's answer to a question. `paid` is
// true only when PayMongo itself says so.
export type SessionPay = { sessionId: string; reference: string; paymentId: string; amount: number; method: string; paid: boolean };
export function readSession(session: any): SessionPay {
  const sa = (session && session.attributes) || {};
  const payments = Array.isArray(sa.payments) ? sa.payments : [];
  const done = payments.find((p: any) => p && p.attributes && p.attributes.status === "paid");
  const paid = done || payments[0] || {};
  const pa = paid.attributes || {};
  return {
    sessionId: str(session && session.id, 120),
    reference: str(sa.reference_number, 40),
    paymentId: str(paid.id, 120),
    amount: Number(pa.amount) || 0,
    method: str((pa.source && pa.source.type) || sa.payment_method_used || "", 40),
    paid: !!done,
  };
}

// "payment.refund.updated": the refund's own number and how it ended.
export function readRefundEvent(body: any): { refundId: string; paymentId: string; status: string } | null {
  const event = body && body.data && body.data.attributes && body.data.attributes.type ? body.data : body;
  const attrs = event && event.attributes;
  if (!attrs || attrs.type !== "payment.refund.updated") return null;
  const r = attrs.data || {}, ra = r.attributes || {};
  return { refundId: str(r.id, 120), paymentId: str(ra.payment_id, 120), status: str(ra.status, 20) };
}

// PayMongo's refusal of a refund in plain words. Its list of codes: docs.paymongo.com, "Refund errors" (read 2026-12-27).
export function refundRefusal(status: number, text: string): string {
  const has = (re: RegExp) => re.test(text);
  if (has(/available_balance_insufficient|insufficient/i)) return "There is not enough money in the PayMongo balance for this refund. Add funds or wait for the next payments, then try again.";
  if (has(/allowed_date_exceeded/i)) return "PayMongo no longer refunds this payment: it is too old. Send the money back yourself, then record it here.";
  if (has(/resource_(processing|pending)_state/i)) return "PayMongo is already sending this refund. Look in the PayMongo dashboard before trying again.";
  if (has(/parameter_invalid|refund_not_allowed|payment_not_refundable|payment_method_not_allowed/i)) return "PayMongo cannot refund this way of paying. Send the money back yourself, then record it here.";
  if (has(/resource_disputed_state/i)) return "The customer disputed this payment with the bank, so PayMongo holds it. Answer the dispute in the PayMongo dashboard.";
  return "PayMongo did not accept the refund (" + status + "). Refund it in the PayMongo dashboard, then record it here.";
}

// ---- Delivery time -----------------------------------------------------------------------------
// Paid before the cut-off (2 PM Philippine time): ready by 6 PM the same day. Paid later: ready by
// 12 noon the next day. dayOffset moves the promise on when a day is already full.

export function manilaParts(ms: number): { y: number; m: number; d: number; hour: number } {
  const t = new Date(ms + MANILA_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), hour: t.getUTCHours() };
}

export function readySlot(nowMs: number, cutoffHour = 14, extraDays = 0): { dueMs: number; dayStartMs: number; dayEndMs: number } {
  const p = manilaParts(nowMs);
  const sameDay = p.hour < cutoffHour && extraDays === 0;
  const dayShift = (p.hour < cutoffHour ? 0 : 1) + extraDays;
  const dayStartMs = Date.UTC(p.y, p.m, p.d + dayShift) - MANILA_OFFSET_MS;
  const dueHour = sameDay ? 18 : (extraDays === 0 ? 12 : 18);
  return { dueMs: dayStartMs + dueHour * 3600000, dayStartMs, dayEndMs: dayStartMs + 24 * 3600000 };
}

// The moment the promise for an order paid now stops holding: the cut-off, and after it midnight.
export function slotEnds(nowMs: number, cutoffHour = 14): number {
  const p = manilaParts(nowMs);
  return Date.UTC(p.y, p.m, p.d, p.hour < cutoffHour ? cutoffHour : 24) - MANILA_OFFSET_MS;
}

// ---- The order form ----------------------------------------------------------------------------

export function inPhilippines(lat: number, lon: number): boolean {
  return isFinite(lat) && isFinite(lon) && lat >= 4.2 && lat <= 21.3 && lon >= 116.5 && lon <= 127.2;
}

function cleanMap(raw: unknown, keys: string[], max: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const k of keys) {
    const v = (raw as Record<string, unknown>)[k];
    if (v != null && v !== "") out[k] = str(v, max);
  }
  return out;
}

export const PLACE_KEYS = ["label", "barangay", "town", "province", "region"];
// What the customer says about the place: whose it is, what stands there, what must be built, its size, and the budget.
export const LOT_KEYS = ["area", "sqm", "frontage", "road", "position", "use_now", "ground", "utilities", "land_class", "tenure", "rent", "budget", "beside", "work", "floor_area", "floor", "level", "price", "lease", "old"];
export const FACT_KEYS = ["frontage", "beside", "rent", "costs", "staff", "hours", "other"];

export function cleanPlace(raw: unknown) { return cleanMap(raw, PLACE_KEYS, 120); }
export function cleanLot(raw: unknown) { return cleanMap(raw, LOT_KEYS, 200); }
export function cleanFacts(raw: unknown) { return cleanMap(raw, FACT_KEYS, 600); }

/* The areas a customer can choose (data/location-snapshot/sure.json, made by tools/location/sure.py): the place a pin
 * stands in, by PSA's names, or null where we are not sure enough to sell a report. js/location_sure.js does the same on
 * the page and explains the file; tests/location_sure_node.js compares the two. */
export const NOT_COVERED = "We do not cover this spot yet. Choose another area";
/* Which report a pin gets and what it costs. Inside the sure areas: the full report. Anywhere else, when the lighter
 * report is switched on and the customer chose the town and barangay from the lists: the lighter one, marked on the
 * order's place as `report: "lighter"` (the quick report job reads it there). Null: no report is sold for this pin. */
export type Prices = { lighter: boolean; priceCentavos: number; lightPriceCentavos: number; homePriceCentavos: number; homeLightPriceCentavos: number };
/* Whether a spot pays the Batangas prices. Outside the sure areas the province is the customer's own word, so the pin
 * must also stand in the frame around the province's barangays (data/location-snapshot/areas/batangas.json, and the 5 km
 * a pin may stand from its barangay). */
export function atHome(place: any, lat: number, lon: number): boolean {
  return !!place && place.province === HOME_PROVINCE && lat >= 13.48 && lat <= 14.27 && lon >= 120.55 && lon <= 121.50;
}
export function priceFor(tier: "full" | "lighter", place: any, lat: number, lon: number, s: Prices): number {
  const home = atHome(place, lat, lon);
  return tier === "lighter" ? (home ? s.homeLightPriceCentavos : s.lightPriceCentavos) : home ? s.homePriceCentavos : s.priceCentavos;
}
export function reportFor(sure: { barangay: string; town: string; province: string } | null, chosen: unknown, s: Prices, lat: number, lon: number): { place: Record<string, string>; tier: "full" | "lighter"; price: number } | null {
  if (sure) return { place: sure, tier: "full", price: priceFor("full", sure, lat, lon, s) };
  const place = cleanPlace(chosen);
  if (!s.lighter || !place.town || !place.barangay || !place.province) return null;
  return { place: { ...place, report: "lighter" }, tier: "lighter", price: priceFor("lighter", place, lat, lon, s) };
}
export function sureAt(areas: any, lat: number, lon: number, chosen?: any): { barangay: string; town: string; province: string } | null {
  const row = Math.floor((lat - areas.lat0) / areas.step + 1e-9), col = Math.floor((lon - areas.lon0) / areas.step + 1e-9);
  let hit: any = null, mine: any = null;
  for (const [province, town, all] of areas.towns) for (const [barangay, , , runs] of all) {
    const own = !!chosen && chosen.barangay === barangay && chosen.town === town && chosen.province === province;
    for (let i = 0; i < runs.length; i += 3) {
      const first = runs[i + 1], end = first + runs[i + 2];
      if (!hit && runs[i] === row && col >= first && col < end) hit = { barangay, town, province };
      if (own && Math.abs(runs[i] - row) <= 1 && col >= first - 1 && col <= end) mine = { barangay, town, province };
    }
  }
  return hit && (mine || hit);
}

/* What somebody says about the shops near the pin, as js/location_shops.js writes it: open or closed for a shop
 * of the map (known by the first eight characters of its id), or the name of one the map misses. */
export const SHOPS_MOST = 40;
export type ShopWord = { id?: string; name: string; state: "open" | "closed" | "new"; kind?: string };
export function cleanShops(raw: unknown): ShopWord[] {
  const out: ShopWord[] = [], seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw.slice(0, 200) : []) {
    if (!x || typeof x !== "object" || out.length >= SHOPS_MOST) continue;
    const name = str(String((x as any).name ?? "").replace(/[<>]/g, " ").replace(/\s+/g, " "), 60), id = /^[0-9a-f]{8}$/.test(String((x as any).id)) ? String((x as any).id) : "", state = String((x as any).state);
    const key = id || "+" + name.toLowerCase().replace(/[^a-z0-9\u00f1]/g, "");
    if (!name || seen.has(key)) continue;
    if (state === "new") { if (!/[a-z\u00f1]{2}/i.test(name)) continue; seen.add(key); out.push({ name, state, kind: str((x as any).kind, 40) }); }
    else if (id && (state === "open" || state === "closed")) { seen.add(key); out.push({ id, name, state }); }
  }
  return out;
}
// Later words win over earlier ones about the same shop.
export function mergeShops(had: unknown, now: unknown): ShopWord[] { return cleanShops([...cleanShops(now), ...cleanShops(had)]); }

export function cleanSnapshot(raw: unknown): Record<string, number | string> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, number | string> = {};
  for (const k of ["p05", "p1", "b1", "u1", "roofs", "trees", "crops", "built"]) {
    const n = Number((raw as Record<string, unknown>)[k]);
    if (isFinite(n) && n >= 0 && n < 1e8) out[k] = Math.round(n);
  }
  const strength = str((raw as Record<string, unknown>).strength, 10);
  if (["strong", "fair", "weak"].includes(strength)) out.strength = strength;
  const release = str((raw as Record<string, unknown>).release, 20);
  if (release) out.release = release;
  return Object.keys(out).length ? out : null;
}

// Texts reach Philippine numbers only, so a customer abroad needs an email for the link.
export const ABROAD = "Add your email too. We cannot send a text to a number outside the Philippines";

export function validateOrder(body: Record<string, unknown>): { ok: true; order: Record<string, any> } | { ok: false; error: string } {
  const lat = Number(body.lat), lon = Number(body.lon);
  if (!inPhilippines(lat, lon)) return { ok: false, error: "The pin must be on land in the Philippines" };
  const goalRaw = (body.goal && typeof body.goal === "object" ? body.goal : {}) as Record<string, unknown>;
  const mode = goalRaw.mode === "idea" ? "idea" : "best";
  const ideas = (Array.isArray(goalRaw.ideas) ? goalRaw.ideas : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 2);
  // Three letters in a row at least: "123" or "?" names no business. What the words mean is sorted by js/location_idea.js.
  if (mode === "idea" && !ideas.some((x) => /[A-Za-z\u00f1\u00d1]{3}/.test(x))) return { ok: false, error: "Tell us the business idea to check" };
  const contact = (body.contact && typeof body.contact === "object" ? body.contact : {}) as Record<string, unknown>;
  const email = str(contact.email, 254).toLowerCase();
  const phone = str(contact.phone, 50);
  if (email && !looksLikeEmail(email)) return { ok: false, error: "The email address looks wrong" };
  if (phone && !looksLikeMobile(phone)) return { ok: false, error: "The mobile number looks wrong. Write it like 0917 123 4567" };
  if (!email && !phone) return { ok: false, error: "Give an email or a mobile number so we can send the report link" };
  if (!email && !isPhMobile(phone)) return { ok: false, error: ABROAD };
  if (body.consent !== true) return { ok: false, error: "Please agree to the privacy notice to continue" };
  const agentSlug = str(body.agent_slug, 70).toLowerCase();
  return {
    ok: true,
    order: {
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      place: cleanPlace(body.place),
      snapshot: cleanSnapshot(body.snapshot),
      // The business details count only when the customer asked about their own idea.
      goal: mode === "idea" ? { mode, ideas, about: str(goalRaw.about, 200), experience: str(goalRaw.experience, 40) } : { mode, ideas: [] },
      lot: cleanLot(body.lot),
      shops: cleanShops(body.shops),
      contact_name: str(contact.name, 160) || null,
      contact_email: email || null,
      contact_phone: cleanMobile(phone) || null,
      broker_followup: body.broker_followup === true,
      listing_id: str(body.listing_id, 120) || null,
      agent_slug: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(agentSlug) ? agentSlug : null,
      lang: body.lang === "fil" ? "fil" : "en",
    },
  };
}

/* The notes the customer read and ticked before paying (js/location_screen.js), by their short names. Kept with the
 * order's history, so a later question about a thin map or a missing road can be answered. */
export function cleanNoted(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : []).map((x) => String(x)).filter((x) => /^[a-z0-9]{2,8}$/.test(x)).slice(0, 14);
}

/* A report made for another spot, for example started before the customer moved the pin. */
export function wrongSpot(report: any, order: { lat: number; lon: number }): Problem[] {
  const p = (report && report.place) || {}, m = Math.hypot((Number(p.lat) - Number(order.lat)) * 111000, (Number(p.lon) - Number(order.lon)) * 108000);
  return m <= 150 ? [] : [{ where: "place", problem: "The report is for another spot" + (isFinite(m) ? ", " + (m < 1000 ? Math.round(m) + " m" : Math.round(m / 100) / 10 + " km") + " from the pin of this order" : "") + ". The order's pin is " + order.lat + ", " + order.lon }];
}

/* The same person paying twice for the same spot and question, for example from two open tabs. The caller asks
 * the customer once, then lets it through. */
export function sameOrder(a: any, b: any): boolean {
  const d = Math.hypot((Number(a.lat) - Number(b.lat)) * 111000, (Number(a.lon) - Number(b.lon)) * 108000);
  const ask = (o: any) => { const g = o.goal || {}; return (g.mode === "idea" ? (g.ideas || []).map((x: unknown) => String(x).trim().toLowerCase()).sort().join("|") : "best"); };
  return d <= 60 && ask(a) === ask(b);
}

// The answers the count rests on, compared whatever order their keys come in (the database sorts them its own way).
// A free first result is counted again only when one of them changed.
export function sameAnswers(a: any, b: any): boolean {
  const flat = (v: unknown): string => Array.isArray(v) ? "[" + v.map(flat).join(",") + "]"
    : v && typeof v === "object" ? "{" + Object.keys(v as Record<string, unknown>).sort().filter((k) => (v as Record<string, unknown>)[k] != null).map((k) => JSON.stringify(k) + ":" + flat((v as Record<string, unknown>)[k])).join(",") + "}"
    : JSON.stringify(v ?? null);
  const of = (o: any) => flat([Number(o.lat).toFixed(5), Number(o.lon).toFixed(5), o.goal || {}, o.lot || {}]);
  return of(a) === of(b);
}

// What the order page may show of a count before payment: the teaser the job saved, and where the count stands.
//   ready   the teaser is there            coming  asked less than `waitMs` ago, the job is counting
//   late    not there yet, it may still come          none    it cannot be made for this spot
export function lookView(o: any, quickOn: boolean, nowMs: number, waitMs: number): { state: "ready" | "coming" | "late" | "none"; teaser: unknown; asked_at: string } | null {
  if (!o || !o.look_asked_at || (o.status !== "awaiting_payment" && o.status !== "expired")) return null;
  const asked = Date.parse(o.look_asked_at) || 0;
  const state = o.look_teaser ? "ready" : o.quick_note || !quickOn ? "none" : nowMs - asked < waitMs ? "coming" : nowMs - asked < 24 * 3600 * 1000 ? "late" : "none";
  return { state, teaser: o.look_teaser || null, asked_at: o.look_asked_at };
}

export function contactMatches(order: { contact_email?: string | null; contact_phone?: string | null }, typed: string): boolean {
  const t = str(typed, 254).toLowerCase();
  if (!t) return false;
  if (order.contact_email && sameText(order.contact_email.toLowerCase(), t)) return true;
  const a = t.replace(/\D/g, ""), b = String(order.contact_phone || "").replace(/\D/g, "");
  // The last ten digits, so 0917..., 917... and +63917... are the same number.
  return a.length >= 7 && b.length >= 7 && sameText(a.slice(-10), b.slice(-10));
}

// ---- The report (version 1) --------------------------------------------------------------------

const CALLS = ["go", "test", "not_backed"];
const CONFIDENCE = ["high", "medium", "low"];
// With the satellite photo and the maps a full report is 150 to 300 KB.
export const REPORT_MAX_BYTES = 450000;

function isObj(v: unknown): v is Record<string, any> { return !!v && typeof v === "object" && !Array.isArray(v); }
function isNum(v: unknown): v is number { return typeof v === "number" && isFinite(v); }
function isText(v: unknown, max: number): v is string { return typeof v === "string" && v.trim().length > 0 && v.length <= max; }

/* The pictures of the report. They are drawn on the page as they are, so only the exact shapes the
 * calculator writes are let through: a JPEG as text, and drawing paths of plain numbers. */
const SPOT = /^-?\d{1,5},-?\d{1,5}$/, SPOTS = /^$|^-?\d{1,5},-?\d{1,5}( -?\d{1,5},-?\d{1,5})*$/;
const PATH_TEXT = /^[Mlz0-9 .-]*$/, PHOTO_TEXT = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
type Say = (where: string, problem: string) => void;
function sceneProblems(scene: unknown, bad: Say): void {
  if (scene == null) return;
  if (!isObj(scene)) return bad("scene", "Must be a record");
  const photo = scene.photo;
  if (photo != null && (!isObj(photo) || typeof photo.data !== "string" || photo.data.length > 160000 || !PHOTO_TEXT.test(photo.data) || !isNum(photo.half_m) || !isText(photo.credit, 160))) bad("scene.photo", "Needs a JPEG under 120 KB, its size in metres and its credit line");
  const maps = scene.maps;
  if (maps != null && !isObj(maps)) bad("scene.maps", "Must be a record");
  else for (const k of Object.keys(maps || {})) {
    const m = maps[k], w = "scene.maps." + k;
    if (!["near", "wide", "close", "access"].includes(k) || !isObj(m) || !isNum(m.half_m)) { bad(w, "Must be near, wide, close or access, with its size in metres"); continue; }
    for (const part of ["gap", "town"]) if (m[part] != null && !SPOT.test(String(m[part]))) bad(w + "." + part, "Must be a place such as 120,-45");
    for (const part of ["main", "mid", "small", "track", "way", "walk", "water", "stream", "roofs"]) if (m[part] != null && !(typeof m[part] === "string" && m[part].length <= 90000 && PATH_TEXT.test(m[part]))) bad(w + "." + part, "Must be a drawing path of plain numbers");
    for (const part of ["labels", "roads"]) if (m[part] != null && !(Array.isArray(m[part]) && m[part].length <= 10 && m[part].every((l: any) => isObj(l) && isText(l.t, 60) && SPOT.test(String(l.at))))) bad(w + "." + part, "Needs up to 10 names with their places");
  }
  const people = scene.people;
  if (people != null && !(isObj(people) && isNum(people.n) && people.n <= 41 && /^\d{2,4},\d{2,4}$/.test(String(people.cell)) && typeof people.rows === "string" && people.rows.split(" ").length === people.n && people.rows.split(" ").every((r: string) => /^\d+$/.test(r) && r.length === people.n))) bad("scene.people", "Needs one digit for each square");
}
function trafficProblems(t: unknown, bad: Say): void {
  if (t == null) return;
  if (!isObj(t)) return bad("traffic", "Must be a record");
  if (!Array.isArray(t.roads) || t.roads.length > 4) bad("traffic.roads", "Needs up to 4 roads");
  else t.roads.forEach((r: any, i: number) => {
    // Where a figure comes from is always said: a count of that road, a range from counts, a road class, or none.
    if (!isObj(r) || !isText(r.label, 60) || !isNum(r.m)) bad("traffic.roads[" + i + "]", "Needs the kind of road and its distance");
    else if (!["counted", "counts", "class", "none"].includes(r.basis)) bad("traffic.roads[" + i + "].basis", "Must say counted, counts, class or none");
    else if (r.basis !== "none" && (!isNum(r.low) || !isNum(r.high) || r.low < 0 || r.low > r.high)) bad("traffic.roads[" + i + "]", "Needs a low and high count in order");
  });
  if (t.draws != null && !(Array.isArray(t.draws) && t.draws.length <= 12 && t.draws.every((d: any) => isObj(d) && isText(d.name, 120) && isText(d.kind, 40) && isNum(d.m)))) bad("traffic.draws", "Needs up to 12 places with their kind and distance");
}

function searchProblems(s: unknown, bad: Say): void {
  if (s == null) return;
  if (!isObj(s) || !isText(s.area, 80) || !/^\d{4}-\d{2}$/.test(String(s.as_of))) return bad("search", "Needs the place and the last month of the figures, such as 2026-11");
  if (!Array.isArray(s.rows) || !s.rows.length || s.rows.length > 150) return bad("search.rows", "Needs 1 to 150 words");
  s.rows.forEach((x: any, i: number) => {
    if (!isObj(x) || !isText(x.name, 80) || !isText(x.word, 80) || !isNum(x.n) || x.n < 0 || (x.more != null && !Array.isArray(x.more))) bad("search.rows[" + i + "]", "Needs a name, its word and the searches a month");
  });
}

/* The market drivers (malls, factories, ports and the rest) and the economy facts: only the shapes the
 * page draws, each figure a number and each place on the map. */
/* The way in (tools/location/access.py): what the page says about it comes from these facts alone. */
const ACCESS_LEVELS = ["road", "setback", "track", "path", "off", "none"];
const NEAR_KINDS = ["mall", "market", "school", "college", "terminal", "hospital", "church", "hall", "grocery", "food", "bank", "gas", "health"];
function accessProblems(a: unknown, bad: Say): void {
  if (a == null) return;
  if (!isObj(a) || !ACCESS_LEVELS.includes(a.level)) return bad("access.level", "Must be " + ACCESS_LEVELS.join(", "));
  const metres = (v: unknown) => isNum(v) && v >= 0 && v < 200000;
  if (a.road != null && (!isObj(a.road) || !metres(a.road.m) || !isText(a.road.label, 60) || (a.road.at != null && !SPOT.test(String(a.road.at))))) bad("access.road", "Needs the kind of road, its distance and its place");
  if (a.level !== "none" && !isObj(a.road)) bad("access.road", "Needs the nearest road");
  if (a.main != null && (!isObj(a.main) || !metres(a.main.m) || !isNum(a.main.min) || !Array.isArray(a.main.steps) || a.main.steps.length > 6 || !a.main.steps.every((s: any) => isObj(s) && isText(s.name, 120) && metres(s.m)))) bad("access.main", "Needs the metres, the minutes and up to 6 steps");
  if (a.town != null && (!isObj(a.town) || !isText(a.town.name, 80))) bad("access.town", "Needs the name of the town centre");
  if (a.near != null && (!Array.isArray(a.near) || a.near.length > 10 || !a.near.every((x: any) => isObj(x) && isText(x.name, 80) && NEAR_KINDS.includes(x.kind) && metres(x.m) && isNum(x.min) && SPOT.test(String(x.at))))) bad("access.near", "Needs up to 10 places with a known kind, the metres, the minutes and the place");
  for (const k of ["walkers", "homes", "shops_walk"]) if (a[k] != null && (!isObj(a[k]) || !Object.values(a[k]).every((v) => isNum(v) && v >= 0))) bad("access." + k, "Needs a count for each walk");
}
const DRIVER_KINDS = ["mall", "factory", "market", "port", "terminal", "hospital", "college", "government", "visitors"];
function driverProblems(d: unknown, bad: Say): void {
  if (d == null) return;
  if (!isObj(d) || !Array.isArray(d.places) || d.places.length > 20) return bad("drivers", "Needs up to 20 places");
  d.places.forEach((x: any, i: number) => {
    if (!isObj(x) || !isText(x.name, 80) || !DRIVER_KINDS.includes(x.kind) || !isNum(x.km) || x.km < 0 || x.km > 5 || (x.at != null && !SPOT.test(String(x.at)))) bad("drivers.places[" + i + "]", "Needs a name, a known kind and its distance up to 5 km");
  });
  const ha = d.industrial_ha;
  if (ha != null && (!isObj(ha) || !Object.values(ha).every((v) => isNum(v) && v >= 0))) bad("drivers.industrial_ha", "Needs hectares for each distance");
}
function economyProblems(e: unknown, bad: Say): void {
  if (e == null) return;
  if (!isObj(e)) return bad("economy", "Must be a record");
  if (e.town != null && (!isObj(e.town) || !isText(e.town.name, 80) || !isNum(e.town.people_2024) || (e.town.growth != null && (!isNum(e.town.growth) || Math.abs(e.town.growth) > 5)))) bad("economy.town", "Needs the town, its 2024 count and a growth of 5% a year at most");
  if (e.region != null && (!isObj(e.region) || !isText(e.region.name, 60) || !isNum(e.region.growth) || !isNum(e.region.country) || !isNum(e.region.year))) bad("economy.region", "Needs the region, its growth, the country's and the year");
  if (e.prices != null && (!isObj(e.prices) || !isNum(e.prices.pct) || !isText(e.prices.where, 60) || !/^\d{4}-\d{2}$/.test(String(e.prices.month)))) bad("economy.prices", "Needs the rise in prices, the place and the month");
  for (const k of ["loans", "country", "jobs"]) if (e[k] != null && (!isObj(e[k]) || !isNum(e[k].pct))) bad("economy." + k, "Needs its figure");
}

const AI_WHY = ["wrong_kind", "other_town", "listed_twice", "not_a_shop"], AI_DOUBT = ["rules", "market", "space", "buyers"];
export function validateReport(report: unknown, orderNo: string): Problem[] {
  const p: Problem[] = [];
  const bad = (where: string, problem: string) => { if (p.length < 60) p.push({ where, problem }); };
  if (!isObj(report)) return [{ where: "report", problem: "The report must be one data record" }];
  if (JSON.stringify(report).length > REPORT_MAX_BYTES) bad("report", "The report is larger than 450 KB");
  if (report.v !== 1) bad("v", "The version must be 1");

  const about = report.about;
  if (!isObj(about)) bad("about", "Missing");
  else {
    if (about.order_no !== orderNo) bad("about.order_no", "The report is for another order (" + str(about.order_no, 20) + ")");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(about.made_on || ""))) bad("about.made_on", "Needs a date such as 2026-12-26");
    if (!isText(about.map_release, 40)) bad("about.map_release", "Needs the map release date");
    if (!Array.isArray(about.sources) || !about.sources.length || about.sources.length > 20) bad("about.sources", "Needs 1 to 20 sources");
    else about.sources.forEach((s: any, i: number) => { if (!isObj(s) || !isText(s.name, 160)) bad("about.sources[" + i + "]", "Needs a name"); });
    // The lighter report (tools/location/quick_report.js): for a spot outside the sure areas. It carries no score.
    if (about.tier != null && about.tier !== "lighter") bad("about.tier", "Is lighter or left out");
    // What the AI check read, left out and doubted (tools/location/claude_check.js): names from the map and fixed words only.
    const ai = about.ai, marks = (x: any, most: number, words: string[]) => Array.isArray(x) && x.length <= most && x.every((r: any) => isObj(r) && isText(r.name, 80) && words.includes(r.why));
    if (ai != null && !(isObj(ai) && ai.by === "claude" && Number.isInteger(ai.read) && ai.read >= 0 && marks(ai.left_out, 200, AI_WHY) && marks(ai.doubts, 6, AI_DOUBT))) bad("about.ai", "Needs what was read, left out and doubted");
  }

  const place = report.place;
  if (!isObj(place) || !isNum(place.lat) || !isNum(place.lon)) bad("place", "Needs the pin");
  else if (!isText(place.town, 120)) bad("place.town", "Needs the town");

  const v = report.verdict, lighter = isObj(about) && about.tier === "lighter";
  if (!isObj(v)) bad("verdict", "Missing");
  else {
    if (!isText(v.sentence, 400)) bad("verdict.sentence", "Needs one sentence (400 characters at most)");
    if (!Array.isArray(v.reasons) || v.reasons.length !== 3) bad("verdict.reasons", "Needs exactly three reasons");
    else v.reasons.forEach((r: any, i: number) => { if (!isObj(r) || !isText(r.text, 300)) bad("verdict.reasons[" + i + "]", "Needs text"); });
    if (!CONFIDENCE.includes(v.confidence)) bad("verdict.confidence", "Must be high, medium or low");
    if (!isText(v.confidence_why, 400)) bad("verdict.confidence_why", "Say why");
    const names = (x: any) => Array.isArray(x) && x.length <= 60 && x.every((t: any) => isText(t, 80));
    if (lighter) {
      // Three of the four parts of a score rest on the shop map, which is too thin here: the groups stand in its place.
      if (v.score != null || v.score_parts != null) bad("verdict.score", "A lighter report carries no score");
      if (v.confidence !== "low") bad("verdict.confidence", "A lighter report is low");
      if (!isObj(v.groups) || !["enough", "low", "few"].every((k) => names(v.groups[k]))) bad("verdict.groups", "Needs the businesses with enough people, on the low side and with too few");
    } else if (v.groups != null) bad("verdict.groups", "Only a lighter report sorts by people alone");
    else if (!isNum(v.score) || v.score < 0 || v.score > 100) bad("verdict.score", "Must be 0 to 100");
    if (lighter) { /* no score to check */ }
    else if (!Array.isArray(v.score_parts) || v.score_parts.length !== 4) bad("verdict.score_parts", "Needs four parts");
    else {
      let sum = 0;
      v.score_parts.forEach((s: any, i: number) => {
        if (!isObj(s) || !isText(s.name, 60) || !isNum(s.points) || !isNum(s.max) || s.points < 0 || s.points > s.max) bad("verdict.score_parts[" + i + "]", "Needs a name, points and max");
        else sum += s.points;
      });
      if (isNum(v.score) && Math.abs(sum - v.score) > 0.5) bad("verdict.score", "The four parts add up to " + sum + ", not " + v.score);
    }
    if (v.ideas != null) {
      if (!Array.isArray(v.ideas) || v.ideas.length > 2) bad("verdict.ideas", "At most two ideas");
      else v.ideas.forEach((d: any, i: number) => {
        if (!isObj(d) || !isText(d.name, 80) || !CALLS.includes(d.call) || !isText(d.why, 400) || !isText(d.would_change, 400)) bad("verdict.ideas[" + i + "]", "Needs name, call (go, test or not_backed), why and would_change");
      });
    }
  }

  const b = report.businesses;
  if (!Array.isArray(b) || b.length < 1 || b.length > 12) bad("businesses", "Needs 1 to 12 ranked businesses");
  else b.forEach((x: any, i: number) => {
    const w = "businesses[" + i + "]";
    if (!isObj(x) || !isText(x.name, 80)) return bad(w, "Needs a name");
    for (const k of ["radius_km", "here", "usual", "spending_month"]) if (!isNum(x[k]) || x[k] < 0) bad(w + "." + k, "Needs a number");
    // Customers are counted within a walk: no business of the report reaches farther than 1 km.
    if (isNum(x.radius_km) && x.radius_km > 1) bad(w + ".radius_km", "Must be 1 km or less");
    if (x.rivals != null && (!Array.isArray(x.rivals) || x.rivals.length > 25)) bad(w + ".rivals", "At most 25 rivals");
    if (x.cost_notes != null && (!Array.isArray(x.cost_notes) || x.cost_notes.length > 12)) bad(w + ".cost_notes", "At most 12 cost lines");
    if (x.dots != null && !(typeof x.dots === "string" && x.dots.length <= 1200 && SPOTS.test(x.dots))) bad(w + ".dots", "Must be spots such as 120,-45 300,80");
    if (Array.isArray(x.rivals) && x.rivals.some((r: any) => isObj(r) && r.at != null && !SPOT.test(String(r.at)))) bad(w + ".rivals", "A rival's place must be written as 120,-45");
    // Shops left out as closed, added by name, or confirmed open, and how many of the rest may have closed.
    for (const k of ["gone", "extra"]) if (x[k] != null && !(Array.isArray(x[k]) && x[k].length <= 12 && x[k].every((r: any) => isObj(r) && isText(r.name, 80) && (r.by === "you" || r.by === "us")))) bad(w + "." + k, "Needs up to 12 names, each with who said it");
    if (x.unsure != null && (x.unsure !== true || x.here > 0)) bad(w + ".unsure", "Only where none is on the map");
    // Counted from a government licence list as well; or a kind of shop that maps miss.
    if (x.official != null && !isText(x.official, 120)) bad(w + ".official", "Needs the name of the list");
    if (x.missed != null && x.missed !== true) bad(w + ".missed", "Is true or left out");
    // In a lighter report: its shops are shown as the map has them and compared with nothing.
    if (x.loose != null && (x.loose !== true || !lighter)) bad(w + ".loose", "Only in a lighter report, and true");
    for (const k of ["on_map", "sure", "may_close"]) if (x[k] != null && !(Number.isInteger(x[k]) && x[k] >= 0)) bad(w + "." + k, "Needs a count");
    if (x.on_map != null && isNum(x.here) && x.here > x.on_map + ((x.extra || []) as unknown[]).length) bad(w + ".here", "Is more than the map and the added shops together");
    if (x.start != null) {
      if (!Array.isArray(x.start) || x.start.length > 4) bad(w + ".start", "At most 4 startup costs");
      else x.start.forEach((o: any, j: number) => { if (!isObj(o) || !isText(o.label, 80) || !isNum(o.low) || o.low <= 0 || (o.high != null && (!isNum(o.high) || o.high < o.low)) || !isText(o.source, 120)) bad(w + ".start[" + j + "]", "Needs what it buys, the lowest and highest cost, and the source"); });
    }
  });
  // The count sheet of a lighter report: each business with enough people or nearly, and what is known of its shops.
  const sheet = report.count_sheet;
  if (sheet != null && (!lighter || !Array.isArray(sheet) || sheet.length > 60 || !sheet.every((x: any) => isObj(x) && isText(x.name, 80) && isNum(x.radius_km) && x.radius_km > 0 && x.radius_km <= 1 && (x.level === 1 || x.level === 2) && isNum(x.people_here) && x.people_here >= 0 && isNum(x.people_typical) && x.people_typical > 0 && isNum(x.here) && x.here >= 0 && ["list", "likely", "map", "none"].includes(x.from)))) bad("count_sheet", "Only in a lighter report: up to 60 businesses, each with its distance, people and shops");
  if (report.bigger != null && (!Array.isArray(report.bigger) || report.bigger.length > 20 || !report.bigger.every((x: any) => isObj(x) && isText(x.name, 80) && ["here", "usual_low", "usual_high"].every((k) => isNum(x[k]) && x[k] >= 0)))) bad("bigger", "Needs up to 20 bigger businesses, each with the number here and the usual range");
  sceneProblems(report.scene, bad);
  trafficProblems(report.traffic, bad);
  searchProblems(report.search, bad);
  accessProblems(report.access, bad);
  if (report.neighbours != null && (!isObj(report.neighbours) || !["here", "usual_low", "usual_high"].every((k) => isNum(report.neighbours[k])))) bad("neighbours", "Needs the shops here and the usual range");
  if (report.coverage != null && (!isObj(report.coverage) || !isNum(report.coverage.places_1km) || report.coverage.places_1km < 0)) bad("coverage", "Needs the number of places on the map within 1 km");
  driverProblems(report.drivers, bad);
  economyProblems(report.economy, bad);
  if (report.what_if != null) {
    if (!Array.isArray(report.what_if) || report.what_if.length > 6) bad("what_if", "At most 6 lines");
    else report.what_if.forEach((x: any, i: number) => { if (!isObj(x) || !isText(x.name, 80) || !isText(x.text, 400) || !["up", "down", "watch"].includes(x.tone)) bad("what_if[" + i + "]", "Needs name, text and tone (up, down or watch)"); });
  }

  const people = report.people;
  if (!isObj(people) || !Array.isArray(people.rings) || people.rings.length < 2 || people.rings.length > 6) bad("people.rings", "Needs the people within each distance");
  else people.rings.forEach((r: any, i: number) => {
    if (isObj(r) && isNum(r.km) && r.km > 1) bad("people.rings[" + i + "].km", "Must be 1 km or less");
    if (!isObj(r) || !isNum(r.km) || !isNum(r.low) || !isNum(r.mid) || !isNum(r.high) || r.low > r.mid || r.mid > r.high) bad("people.rings[" + i + "]", "Needs km and a low, middle and high count in order");
  });

  if (!isObj(report.location)) bad("location", "Missing");
  const c = report.checks;
  if (!isObj(c)) bad("checks", "Missing");
  else {
    for (const k of ["avoid", "land_facts", "visit_checklist", "limits"]) {
      if (!Array.isArray(c[k]) || c[k].length > 20 || c[k].some((s: unknown) => !isText(s, 400))) bad("checks." + k, "Needs a list of short lines (20 at most)");
    }
    if (Array.isArray(c.limits) && !c.limits.length) bad("checks.limits", "The limits cannot be empty");
    if (!isText(c.next_step, 400)) bad("checks.next_step", "Needs one next step");
  }
  if (!Array.isArray(report.numbers) || report.numbers.length < 5 || report.numbers.length > 5000 || report.numbers.some((n: unknown) => !isNum(n))) bad("numbers", "Needs the calculator's list of figures");

  // Words that belong to licensed work stay out of the data report.
  const banned = /feasibility study|highest and best use|appraisal|appraised value/i;
  for (const [where, text] of proseOf(report)) if (banned.test(text) && !/not an? (appraisal|feasibility study)/i.test(text)) bad(where, "Uses a term reserved for licensed work");
  // A draft made by tools/location/draft_report.js marks every sentence still to be written.
  for (const [where, text] of proseOf(report)) if (/^\s*WRITE\b/.test(text)) bad(where, "Still holds a WRITE note from the draft");
  return p;
}

// Every sentence a person wrote in the report, with where it sits.
export function proseOf(report: any): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const add = (where: string, v: unknown) => { if (typeof v === "string" && v) out.push([where, v]); };
  const v = (report && report.verdict) || {};
  add("verdict.sentence", v.sentence);
  (Array.isArray(v.reasons) ? v.reasons : []).forEach((r: any, i: number) => add("verdict.reasons[" + i + "]", r && r.text));
  add("verdict.confidence_why", v.confidence_why);
  (Array.isArray(v.ideas) ? v.ideas : []).forEach((d: any, i: number) => { add("verdict.ideas[" + i + "].why", d && d.why); add("verdict.ideas[" + i + "].would_change", d && d.would_change); });
  (Array.isArray(report && report.businesses) ? report.businesses : []).forEach((x: any, i: number) => add("businesses[" + i + "].note", x && x.note));
  add("people.roof_check.note", report && report.people && report.people.roof_check && report.people.roof_check.note);
  const loc = (report && report.location) || {};
  (Array.isArray(loc.notes) ? loc.notes : []).forEach((s: unknown, i: number) => add("location.notes[" + i + "]", s));
  (Array.isArray(report && report.what_if) ? report.what_if : []).forEach((x: any, i: number) => add("what_if[" + i + "].text", x && x.text));
  const c = (report && report.checks) || {};
  for (const k of ["avoid", "land_facts", "visit_checklist"]) (Array.isArray(c[k]) ? c[k] : []).forEach((s: unknown, i: number) => add("checks." + k + "[" + i + "]", s));
  add("checks.next_step", c.next_step);
  return out;
}

// Every number held in the report's own tables (not its sentences).
function tableNumbers(node: unknown, out: number[], depth = 0): void {
  if (depth > 8 || out.length > 20000) return;
  if (typeof node === "number" && isFinite(node)) out.push(node);
  else if (Array.isArray(node)) for (const x of node) tableNumbers(x, out, depth + 1);
  else if (node && typeof node === "object") for (const k of Object.keys(node)) tableNumbers((node as any)[k], out, depth + 1);
}

// Figures found in a sentence: value, decimals written, and a multiplier for "billion"/"million"/"thousand".
export function figuresIn(text: string): Array<{ raw: string; value: number; decimals: number; scale: number; plainYear: boolean }> {
  const out: Array<{ raw: string; value: number; decimals: number; scale: number; plainYear: boolean }> = [];
  const re = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?(?:billion|million|thousand|M\b|k\b))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const whole = m[1].replace(/,/g, "");
    const decimals = m[2] ? m[2].length - 1 : 0;
    const unit = (m[3] || "").trim().toLowerCase();
    const scale = unit === "billion" ? 1e9 : unit === "million" || unit === "m" ? 1e6 : unit === "thousand" || unit === "k" ? 1e3 : 1;
    out.push({ raw: m[0].trim(), value: Number(whole + (m[2] || "")), decimals, scale, plainYear: !m[2] && !unit && /^(19|20)\d\d$/.test(m[1]) });
  }
  return out;
}

function matches(fig: { value: number; decimals: number; scale: number }, allowed: number[]): boolean {
  const step = Math.pow(10, -fig.decimals);
  // "29,000" may stand for 29,276: a round figure of 1,000 or more matches within half its last
  // non-zero place, and never by more than 2.5% of itself.
  let slack = step / 2;
  if (fig.scale === 1 && fig.decimals === 0 && fig.value >= 1000) {
    const zeros = /0+$/.exec(String(fig.value));
    if (zeros) slack = Math.min(Math.pow(10, zeros[0].length) / 2, fig.value * 0.025);
  }
  for (const a of allowed) {
    if (Math.abs(a / fig.scale - fig.value) <= slack + 1e-9) return true;
    // A share kept as 0.53 and written as 53%.
    if (fig.scale === 1 && Math.abs(a) <= 1 && Math.abs(a * 100 - fig.value) <= slack + 1e-9) return true;
  }
  return false;
}

// The number guard: a sentence that states a finding may only use figures the calculator produced
// (report.numbers) or that the report's own tables hold. Small counts (0 to 12) and years pass.
// The site-visit checklist and the next step are instructions ("count the shops within 500 m"),
// not findings, so they are not checked.
export function numberGuard(report: any, extraAllowed: number[] = []): Problem[] {
  const allowed: number[] = extraAllowed.slice();
  if (Array.isArray(report && report.numbers)) for (const n of report.numbers) if (typeof n === "number" && isFinite(n)) allowed.push(n);
  const copy: Record<string, unknown> = {};
  for (const k of Object.keys(report || {})) if (k !== "numbers" && k !== "scene") copy[k] = report[k];
  tableNumbers(copy, allowed);
  const problems: Problem[] = [];
  for (const [where, text] of proseOf(report)) {
    if (where.indexOf("checks.visit_checklist") === 0 || where === "checks.next_step") continue;
    for (const fig of figuresIn(text)) {
      if (fig.plainYear) continue;
      if (fig.scale === 1 && fig.decimals === 0 && fig.value <= 12) continue;
      if (!matches(fig, allowed)) {
        problems.push({ where, problem: "The figure " + fig.raw + " is not in the calculator's list or the report's tables" });
        if (problems.length >= 40) return problems;
      }
    }
  }
  return problems;
}

// ---- Notices -----------------------------------------------------------------------------------

export function noticeText(kind: "paid" | "ready" | "refunded" | "link" | "look", lang: string, v: { orderNo: string; link: string; readyBy?: string; quick?: boolean; claim?: string; paid?: number }): { subject: string; text: string; sms: string } {
  const fil = lang === "fil";
  // With the quick report on, the page behind the link shows a first, unchecked report within minutes. Where the map
  // holds too little it does not come, so it is not promised.
  const due = (v.quick ? (fil ? " Karaniwang lalabas sa link ang mabilis na report sa loob ng ilang minuto." : " A quick report usually appears at the link within a few minutes.") : "")
    + (v.readyBy ? (fil ? (v.quick ? " Ang report na sinuri ng tao ay handa bago mag-" : " Handa ito bago mag-") + v.readyBy + "." : (v.quick ? " The report checked by a person will be ready by " : " It will be ready by ") + v.readyBy + ".") : "");
  if (kind === "paid") {
    // What was paid, as on the pay page. A text with the peso sign in it is sent, and charged, as more messages.
    const sum = v.paid ? String(Math.round(v.paid / 100)).replace(/\B(?=(\d{3})+$)/g, ",") : "";
    const of = sum ? (fil ? " na \u20b1" : " of \u20b1") + sum : "", smsOf = sum ? " (P" + sum + ")" : "";
    return fil
      ? { subject: "Natanggap ang bayad: " + v.orderNo, text: "Salamat. Natanggap namin ang bayad" + of + " para sa Location Business Report " + v.orderNo + "." + due + "\n\nTingnan ang status dito (pribadong link, huwag ibahagi sa hindi dapat makakita):\n" + v.link + "\n\nSEA ESTATES", sms: "SEA ESTATES: Bayad na ang report " + v.orderNo + smsOf + "." + due + " Status: " + v.link }
      : { subject: "Payment received: " + v.orderNo, text: "Thank you. We received your payment" + of + " for Location Business Report " + v.orderNo + "." + due + "\n\nFollow it here (a private link, share it only with people who should see the report):\n" + v.link + "\n\nSEA ESTATES", sms: "SEA ESTATES: Report " + v.orderNo + " is paid" + smsOf + "." + due + " Status: " + v.link };
  }
  // A free first result, asked for before paying. It says what it is, and that nothing was charged.
  if (kind === "look") {
    return fil
      ? { subject: "Ang libreng unang resulta mo: " + v.orderNo, text: "Ito ang pribadong link ng libreng unang resulta ng lugar mo (order " + v.orderNo + "). Karaniwang lalabas ito sa loob ng ilang minuto:\n" + v.link + "\n\nUnang bilang ito ng computer mula sa mapa, hindi pa nasusuri ng tao. Wala kang binayaran. Bubukas ang buong report kapag nagbayad ka.\n\nKung hindi ikaw ang humiling nito, huwag pansinin ang mensaheng ito.\n\nSEA ESTATES", sms: "SEA ESTATES: Libreng unang resulta ng lugar mo, " + v.orderNo + ": " + v.link }
      : { subject: "Your free first result: " + v.orderNo, text: "Here is the private link to the free first result for your spot (order " + v.orderNo + "). It usually appears within a few minutes:\n" + v.link + "\n\nIt is a first count by computer from the map, not yet checked by a person. You paid nothing. The full report opens when you pay.\n\nIf you did not ask for this, ignore this message.\n\nSEA ESTATES", sms: "SEA ESTATES: Free first result for your spot, " + v.orderNo + ": " + v.link };
  }
  if (kind === "ready") {
    return fil
      ? { subject: "Handa na ang report mo: " + v.orderNo, text: "Handa na ang Location Business Report " + v.orderNo + ". Basahin at i-download ang PDF dito:\n" + v.link + "\n\nSEA ESTATES", sms: "SEA ESTATES: Handa na ang report " + v.orderNo + ". Basahin: " + v.link }
      : { subject: "Your report is ready: " + v.orderNo, text: "Location Business Report " + v.orderNo + " is ready. Read it and download the PDF here:\n" + v.link + "\n\nSEA ESTATES", sms: "SEA ESTATES: Report " + v.orderNo + " is ready. Read it: " + v.link };
  }
  // A refund to QR Ph waits until the customer says where the money goes, for three days.
  if (kind === "refunded" && v.claim) {
    return fil
      ? { subject: "Kunin ang refund mo: " + v.orderNo, text: "Ibinabalik namin ang buong bayad para sa order " + v.orderNo + ". Buksan ang link sa loob ng 3 araw at piliin ang bangko o e-wallet na tatanggap ng pera:\n" + v.claim + "\n\nSEA ESTATES", sms: "SEA ESTATES: Refund ng order " + v.orderNo + ". Piliin sa loob ng 3 araw kung saan ipapadala: " + v.claim }
      : { subject: "Collect your refund: " + v.orderNo, text: "We are returning the full payment for order " + v.orderNo + ". Open this link within 3 days and choose the bank or e-wallet that receives the money:\n" + v.claim + "\n\nSEA ESTATES", sms: "SEA ESTATES: Refund for order " + v.orderNo + ". Choose where it goes within 3 days: " + v.claim };
  }
  if (kind === "refunded") {
    return fil
      ? { subject: "Na-refund ang order " + v.orderNo, text: "Ibinalik namin ang buong bayad para sa order " + v.orderNo + ". Darating ito sa paraan ng pagbayad na ginamit mo; maaaring abutin ng ilang araw.\n\nSEA ESTATES", sms: "SEA ESTATES: Na-refund ang order " + v.orderNo + ". Maaaring abutin ng ilang araw bago pumasok." }
      : { subject: "Order " + v.orderNo + " was refunded", text: "We refunded the full payment for order " + v.orderNo + ". It returns to the payment method you used and can take a few days to arrive.\n\nSEA ESTATES", sms: "SEA ESTATES: Order " + v.orderNo + " was refunded. It can take a few days to arrive." };
  }
  return fil
    ? { subject: "Ang link ng report mo: " + v.orderNo, text: "Ito ang pribadong link ng order " + v.orderNo + ":\n" + v.link + "\n\nKung hindi ikaw ang humiling nito, huwag pansinin ang mensaheng ito.\n\nSEA ESTATES", sms: "SEA ESTATES: Link ng order " + v.orderNo + ": " + v.link }
    : { subject: "Your report link: " + v.orderNo, text: "Here is the private link for order " + v.orderNo + ":\n" + v.link + "\n\nIf you did not ask for this, ignore this message.\n\nSEA ESTATES", sms: "SEA ESTATES: Link for order " + v.orderNo + ": " + v.link };
}

export function manilaLabel(ms: number): string {
  const t = new Date(ms + MANILA_OFFSET_MS);
  const h = t.getUTCHours();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hour = h === 0 ? "12 midnight" : h === 12 ? "12 noon" : h < 12 ? h + " AM" : (h - 12) + " PM";
  return hour + ", " + months[t.getUTCMonth()] + " " + t.getUTCDate();
}

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import { agentRoutes } from "./agents.ts";
import { makeLimits } from "./limits.ts";
import { marketRoutes } from "./market.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const PUBLIC_LISTING_COLUMNS = [
  "id", "ref", "title", "description", "property_type", "offer_type", "status",
  "price", "rent", "display_price", "address", "barangay", "city", "province",
  "region", "postal_code", "latitude", "longitude", "bedrooms", "bathrooms",
  "floor_area_sqm", "floor_area_sqft", "lot_size_sqm", "lot_size_sqft", "year_built",
  "featured", "agent_id", "agent_name", "views", "inquiries", "published_at",
  "updated_at", "images", "office_checked", "previous_price", "named_id", "broker_name", "code",
].join(",");
// office_checked and previous_price come from migration 0022, named_id (whom "Listed by" names) and broker_name
// (who handles it) from 0033, code (SE-101) from 0034: apply them before deploying this function.

const MANAGED_LISTING_COLUMNS = [
  "id", "ref", "title", "description", "property_type", "offer_type", "status",
  "price", "rent", "address", "barangay", "city", "province", "region",
  "postal_code", "latitude", "longitude", "bedrooms", "bathrooms",
  "floor_area_sqm", "lot_size_sqm", "year_built", "featured", "is_published",
  "published_at", "owner_id", "payload", "views", "inquiries", "created_at", "updated_at",
  "broker_id", "publish_asked_at", "code_no",
].join(",");

const DEFAULT_SITE_CONTACT = {
  eyebrow: "PROPERTY GUIDANCE",
  title: "What are you planning next?",
  description: "Tell SEA ESTATES whether you are buying, selling, renting, or reviewing a property. Include the location and any questions you would like us to help with.",
  phone: "0905 307 9119",
  email: "seaestate@gmail.com",
  address: "Batangas, Philippines",
  hours: "Monday–Saturday, 9:00 AM–6:00 PM",
};

// The live calculator's own factors (data/zonal-config.json, calculation 2026.12.1). They are the
// fallbacks when no super-admin has approved an override, so they must equal what the public site
// computes with; tests/value_guide_phase0_node.js pins them to the config.
const VALUE_GUIDE_LIVE_FACTORS = {
  version: "2026.12.1", approvedBy: "", approvedAt: "",
  proxyFactors: { residential: 1, commercial: 1, agricultural: 1, industrial: 1 },
  marketBandMid: { residential: 2.5, commercial: 2.5, agricultural: 1.5, industrial: 2 },
  construction: { wood_prefab: 11000, mixed_chb: 16000, rca_steel: 22000 },
};

const propertyTypes = new Set([
  "house-and-lot", "condominium", "lot-only", "townhouse", "shophouse", "commercial",
  "industrial", "agricultural", "foreclosed",
]);
const listingStatuses = new Set([
  "available", "reserved", "pending", "sold", "rented", "rfo", "pre-selling", "withdrawn",
]);
const offerTypes = new Set(["sale", "rent"]);
const publisherRoles = new Set(["super-admin", "broker", "agent"]);
// Who may mark a listing "Checked by SEA ESTATES" (title seen, seller confirmed).
const officeRoles = new Set(["super-admin", "broker"]);

type JsonRecord = Record<string, unknown>;
type AuthContext = { id: string; email: string; role: string };

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Public lists and settings may be kept by the browser for a minute. A single listing is not
// (its view count and price must stay current).
const PUBLIC_CACHE = { "Cache-Control": "public, max-age=60" };

// Public photos can go out through the site's Worker (/photos/<path>), which keeps a copy in
// Cloudflare R2, so a photo leaves Supabase Storage once instead of on every view. Off until the
// PHOTO_BASE secret is set (for example https://esrealty.extraricestore.workers.dev/photos/). Stored
// links are unchanged; only what this function answers is rewritten.
const PHOTO_FROM = `${String(Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "")}/storage/v1/object/public/listing-photos/`;
const PHOTO_BASE = String(Deno.env.get("PHOTO_BASE") || "").trim();
const photoLinks = (text: string) => (PHOTO_BASE && text.includes(PHOTO_FROM) ? text.split(PHOTO_FROM).join(PHOTO_BASE) : text);

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(photoLinks(JSON.stringify(body)), {
    status,
    headers: { ...corsHeaders, ...headers, "Content-Type": "application/json; charset=utf-8" },
  });

const stringValue = (value: unknown, max: number, field: string, required = false) => {
  const result = String(value ?? "").trim();
  if (required && !result) throw new HttpError(400, `${field} is required`);
  if (result.length > max) throw new HttpError(400, `${field} is too long`);
  return result;
};

// A text filter that matches the whole word, not a pattern: % and _ are escaped for ILIKE,
// and * (which the API treats as %) is dropped. Place names contain none of these.
// The privacy notice the visitor agreed to (js/storefront.js, "Last updated"). Stored with each
// consent so it is known later which wording a person accepted (B1). Change both together.
const PRIVACY_NOTICE_VERSION = "2026-12-31";
const likeLiteral = (value: string) => value.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "");

// Free-text search (H2): up to 4 words, each must appear in the title, description, address,
// barangay, city, reference or code (SE-101). Only letters, digits, spaces, hyphens and apostrophes are kept, so a
// word can never carry PostgREST filter syntax (commas, dots, brackets) or LIKE wildcards.
const SEARCH_COLUMNS = ["title", "description", "address", "barangay", "city", "ref", "code"];
const searchWords = (raw: string | null): string[] => {
  if (raw == null) return [];
  const text = String(raw).normalize("NFC").slice(0, 120).replace(/[^\p{L}\p{N}\s'-]/gu, " ");
  return text.split(/\s+/).map((w) => w.replace(/^[-']+|[-']+$/g, "")).filter((w) => w.length >= 2).slice(0, 4);
};
const searchFilter = (word: string) => SEARCH_COLUMNS.map((c) => `${c}.ilike.*${word}*`).join(",");

// A phone number as people type it, kept as typed. At least seven digits and not one digit
// repeated ("0000000"), so an empty or made-up value is refused. Landlines and two numbers are fine.
const looksLikePhone = (text: string) => {
  const digits = text.replace(/\D/g, "");
  return digits.length >= 7 && !/^(\d)\1+$/.test(digits);
};
const phoneValue = (value: unknown, required: boolean) => {
  const text = stringValue(value, 50, "phone", required);
  if (text && !looksLikePhone(text)) throw new HttpError(400, "phone is invalid");
  return text;
};

const numberValue = (value: unknown, field: string, min: number, max: number, fallback: number | null) => {
  if (value === undefined || value === null || value === "") return fallback;
  const result = Number(value);
  if (!Number.isFinite(result) || result < min || result > max) {
    throw new HttpError(400, `${field} is invalid`);
  }
  return result;
};

const nullableNumberValue = (body: JsonRecord, key: string, field: string, min: number, max: number, fallback: number | null) => {
  if (!Object.prototype.hasOwnProperty.call(body, key)) return fallback;
  if (body[key] === null || body[key] === "") return null;
  return numberValue(body[key], field, min, max, fallback);
};

const booleanValue = (value: unknown, fallback: boolean) => {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") throw new HttpError(400, "Boolean field is invalid");
  return value;
};

const enumValue = (value: unknown, allowed: Set<string>, fallback: string, field: string) => {
  const result = String(value ?? fallback).trim().toLowerCase();
  if (!allowed.has(result)) throw new HttpError(400, `${field} is invalid`);
  return result;
};

const imageUrls = (value: unknown, fallback: string[] = []) => {
  if (value === undefined) value = fallback;
  if (!Array.isArray(value) || value.length > 20) throw new HttpError(400, "images must contain at most 20 URLs");
  const urls = value.map((item) => {
    const candidate = typeof item === "string" ? item : String((item as JsonRecord)?.url || "");
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new HttpError(400, "Every image must have a valid HTTPS URL");
    }
    if (parsed.protocol !== "https:") throw new HttpError(400, "Every image must use HTTPS");
    return parsed.toString();
  });
  return [...new Set(urls)];
};

// Listings carry photo links and details (up to 1 MB). The public forms are a few lines of text.
const MAX_LISTING_BODY = 1_000_000;
const MAX_FORM_BODY = 32_000;

const parseBody = async (req: Request, maxBytes = MAX_LISTING_BODY) => {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > maxBytes) throw new HttpError(413, "Request body is too large");
  if (!req.body) throw new HttpError(400, "Request body is required");
  try {
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "Request body is too large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as JsonRecord;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Invalid JSON request body");
  }
};

const bearerToken = (req: Request) => {
  const header = req.headers.get("Authorization") || "";
  return header.replace(/^Bearer\s+/i, "").trim();
};

const authenticate = async (req: Request, admin: SupabaseClient, required = true): Promise<AuthContext | null> => {
  const token = bearerToken(req);
  if (!token) {
    if (required) throw new HttpError(401, "Authentication required");
    return null;
  }

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) {
    if (required) throw new HttpError(401, "Invalid session");
    return null;
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role,registration_status")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError || !profile || profile.registration_status !== "approved") {
    if (required) throw new HttpError(403, "Approved account required");
    return null;
  }

  return {
    id: authData.user.id,
    email: authData.user.email || "",
    role: String(profile.role || ""),
  };
};

// canCheck: the caller may mark the listing "Checked by SEA ESTATES" (a Super Admin or broker).
const listingInput = (body: JsonRecord, existing: JsonRecord | null, ownerId: string, canCheck = false) => {
  const oldPayload = existing?.payload && typeof existing.payload === "object"
    ? existing.payload as JsonRecord
    : {};
  const id = String(existing?.id || `lst-${crypto.randomUUID()}`);
  const now = new Date().toISOString();
  const title = stringValue(body.title ?? existing?.title, 180, "title", true);
  const description = stringValue(body.description ?? existing?.description, 10_000, "description");
  const propertyType = enumValue(body.property_type ?? existing?.property_type, propertyTypes, "house-and-lot", "property_type");
  const offerType = enumValue(body.offer_type ?? existing?.offer_type, offerTypes, "sale", "offer_type");
  const status = enumValue(body.status ?? existing?.status, listingStatuses, "available", "status");
  const price = numberValue(body.price, "price", 0, 9_999_999_999_999.99, Number(existing?.price || 0)) || 0;
  const rent = numberValue(body.rent, "rent", 0, 9_999_999_999_999.99, Number(existing?.rent || 0)) || 0;
  const address = stringValue(body.address ?? existing?.address, 500, "address");
  const barangay = stringValue(body.barangay ?? existing?.barangay, 120, "barangay");
  const city = stringValue(body.city ?? existing?.city, 120, "city");
  const province = stringValue(body.province ?? existing?.province, 120, "province");
  const region = stringValue(body.region ?? existing?.region, 120, "region");
  const postalCode = stringValue(body.postal_code ?? existing?.postal_code, 20, "postal_code");
  const latitude = nullableNumberValue(body, "latitude", "latitude", -90, 90, existing?.latitude == null ? null : Number(existing.latitude));
  const longitude = nullableNumberValue(body, "longitude", "longitude", -180, 180, existing?.longitude == null ? null : Number(existing.longitude));
  const bedrooms = numberValue(body.bedrooms, "bedrooms", 0, 100, Number(existing?.bedrooms || 0)) || 0;
  const bathrooms = numberValue(body.bathrooms, "bathrooms", 0, 99.9, Number(existing?.bathrooms || 0)) || 0;
  const floorArea = nullableNumberValue(body, "floor_area_sqm", "floor_area_sqm", 0, 9_999_999_999.99, existing?.floor_area_sqm == null ? null : Number(existing.floor_area_sqm));
  const lotSize = nullableNumberValue(body, "lot_size_sqm", "lot_size_sqm", 0, 9_999_999_999.99, existing?.lot_size_sqm == null ? null : Number(existing.lot_size_sqm));
  const yearBuilt = nullableNumberValue(body, "year_built", "year_built", 1600, 2200, existing?.year_built == null ? null : Number(existing.year_built));
  const featured = booleanValue(body.featured, Boolean(existing?.featured));
  const isPublished = booleanValue(body.is_published, Boolean(existing?.is_published));
  const oldImages = Array.isArray(oldPayload.photos) ? oldPayload.photos.map(String) : [];
  const photos = imageUrls(body.images, oldImages);
  const ref = stringValue(body.ref || existing?.ref || `LST-${id.slice(-8).toUpperCase()}`, 40, "ref", true);
  const details = body.details && typeof body.details === "object" && !Array.isArray(body.details) ? body.details as JsonRecord : {};
  const financingAllowed = new Set(["cash", "bank", "inhouse", "pagibig", "developer"]);
  const financingInput = (details.financing === undefined ? oldPayload.financing : details.financing) || [];
  if (!Array.isArray(financingInput) || financingInput.length > 5 || financingInput.some((item) => !financingAllowed.has(String(item)))) {
    throw new HttpError(400, "details.financing is invalid");
  }
  // Pre-selling: a published listing shows its DHSUD licence to sell and the date it is valid until,
  // and the public catalog drops it after that date (migration 0017).
  const licenseToSell = stringValue(details.license_to_sell ?? oldPayload.licenseToSell, 180, "details.license_to_sell");
  const licenseToSellUntil = stringValue(details.license_to_sell_until ?? oldPayload.licenseToSellUntil, 10, "details.license_to_sell_until");
  if (licenseToSellUntil && (!/^\d{4}-\d{2}-\d{2}$/.test(licenseToSellUntil)
      || Number.isNaN(Date.parse(licenseToSellUntil + "T00:00:00Z")) || new Date(licenseToSellUntil + "T00:00:00Z").toISOString().slice(0, 10) !== licenseToSellUntil)) {
    throw new HttpError(400, "details.license_to_sell_until must be a real date (YYYY-MM-DD)");
  }
  if (status === "pre-selling" && isPublished) {
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10); // Manila
    if (!licenseToSell) throw new HttpError(400, "A published pre-selling listing needs its DHSUD licence to sell number");
    if (!licenseToSellUntil) throw new HttpError(400, "A published pre-selling listing needs the date its DHSUD licence to sell is valid until");
    if (licenseToSellUntil < today) throw new HttpError(400, "The DHSUD licence to sell has expired. Renew it, or save the listing as not published");
  }
  const videoUrl = stringValue(details.video_url ?? oldPayload.videoUrl, 1000, "details.video_url");
  if (videoUrl) {
    try { if (new URL(videoUrl).protocol !== "https:") throw new Error(); }
    catch { throw new HttpError(400, "details.video_url must be a valid HTTPS URL"); }
  }
  // A 360 or 3D tour link (Matterport, Kuula, a 360 photo page...), shown as a button on the listing.
  const tourUrl = stringValue(details.tour_url ?? oldPayload.tourUrl, 1000, "details.tour_url");
  if (tourUrl) {
    try { if (new URL(tourUrl).protocol !== "https:") throw new Error(); }
    catch { throw new HttpError(400, "details.tour_url must be a valid HTTPS URL"); }
  }
  // "Checked by SEA ESTATES": only the office changes it; anyone else's save keeps what is there.
  const officeChecked = canCheck && details.office_checked !== undefined ? details.office_checked === true : oldPayload.officeChecked === true;
  const officeCheckedOn = officeChecked
    ? (oldPayload.officeChecked === true && typeof oldPayload.officeCheckedOn === "string" ? oldPayload.officeCheckedOn : new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10))
    : "";

  const payload = {
    ...oldPayload,
    id,
    ref,
    title,
    description,
    propertyType,
    dealType: offerType,
    status,
    price,
    rent,
    address,
    barangay,
    city,
    province,
    region,
    postalCode,
    lat: latitude == null ? "" : String(latitude),
    lng: longitude == null ? "" : String(longitude),
    bedrooms,
    bathrooms,
    floorArea,
    lotArea: lotSize,
    yearBuilt,
    featured,
    photos,
    parking: numberValue(details.parking, "details.parking", 0, 100, Number(oldPayload.parking || 0)),
    floors: numberValue(details.floors, "details.floors", 0, 200, Number(oldPayload.floors || 0)),
    financing: financingInput.map(String),
    titleType: stringValue(details.title_type ?? oldPayload.titleType, 40, "details.title_type"),
    titleNo: stringValue(details.title_no ?? oldPayload.titleNo, 160, "details.title_no"),
    taxDecNo: stringValue(details.tax_dec_no ?? oldPayload.taxDecNo, 160, "details.tax_dec_no"),
    zoning: stringValue(details.zoning ?? oldPayload.zoning, 120, "details.zoning"),
    turnoverDate: stringValue(details.turnover_date ?? oldPayload.turnoverDate, 120, "details.turnover_date"),
    developer: stringValue(details.developer ?? oldPayload.developer, 180, "details.developer"),
    licenseToSell,
    licenseToSellUntil,
    // The approval of the housing department an ad of pre-selling carries (listing_ad_gaps, migration 0034).
    adApprovalNo: stringValue(details.ad_approval_no ?? oldPayload.adApprovalNo, 120, "details.ad_approval_no"),
    // The Property Management unit a rental listing was made from ("List for rent", roadmap I9).
    pmsUnitId: stringValue(details.pms_unit_id ?? oldPayload.pmsUnitId, 80, "details.pms_unit_id"),
    // Trust badges on the listing page (H9): exclusive authority, documents seen by the agent.
    exclusive: details.exclusive === undefined ? oldPayload.exclusive === true : details.exclusive === true,
    docsChecked: details.docs_checked === undefined ? oldPayload.docsChecked === true : details.docs_checked === true,
    hoaDues: numberValue(details.hoa_dues, "details.hoa_dues", 0, 99_999_999.99, Number(oldPayload.hoaDues || 0)),
    condoDues: numberValue(details.condo_dues, "details.condo_dues", 0, 99_999_999.99, Number(oldPayload.condoDues || 0)),
    videoUrl,
    tourUrl,
    officeChecked,
    officeCheckedOn,
    createdBy: ownerId,
    createdAt: String(oldPayload.createdAt || existing?.created_at || now),
    updatedAt: now,
  };

  return {
    id,
    ref,
    title,
    description,
    property_type: propertyType,
    offer_type: offerType,
    status,
    price,
    rent,
    address,
    barangay,
    city,
    province,
    region,
    postal_code: postalCode,
    latitude,
    longitude,
    bedrooms: Math.trunc(bedrooms),
    bathrooms,
    floor_area_sqm: floorArea,
    lot_size_sqm: lotSize,
    year_built: yearBuilt == null ? null : Math.trunc(yearBuilt),
    featured,
    is_published: isPublished,
    owner_id: ownerId,
    payload,
    updated_at: now,
  };
};

const requirePublisher = (auth: AuthContext) => {
  if (!publisherRoles.has(auth.role)) throw new HttpError(403, "Agent or administrator access required");
};

const listListings = async (url: URL, admin: SupabaseClient) => {
  const page = Number(url.searchParams.get("page") || 1);
  const perPage = Number(url.searchParams.get("per_page") || 12);
  if (!Number.isInteger(page) || page < 1) throw new HttpError(400, "page must be a positive integer");
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 50) throw new HttpError(400, "per_page must be between 1 and 50");
  const from = (page - 1) * perPage;
  let query = admin.from("public_listing_catalog").select(PUBLIC_LISTING_COLUMNS, { count: "exact" });

  const city = stringValue(url.searchParams.get("city"), 120, "city");
  const region = stringValue(url.searchParams.get("region"), 120, "region");
  const state = stringValue(url.searchParams.get("state"), 120, "state");
  const propertyType = stringValue(url.searchParams.get("property_type"), 60, "property_type");
  const offerType = stringValue(url.searchParams.get("offer_type"), 20, "offer_type");
  const status = stringValue(url.searchParams.get("status"), 30, "status");
  const minPrice = numberValue(url.searchParams.get("min_price"), "min_price", 0, 9_999_999_999_999.99, null);
  const maxPrice = numberValue(url.searchParams.get("max_price"), "max_price", 0, 9_999_999_999_999.99, null);
  const beds = numberValue(url.searchParams.get("beds"), "beds", 0, 100, null);
  const baths = numberValue(url.searchParams.get("baths"), "baths", 0, 99.9, null);

  // "Lipa" finds "Lipa City" too: the place name may appear anywhere in the city field.
  if (city) query = query.ilike("city", `%${likeLiteral(city)}%`);
  if (region) query = query.ilike("region", likeLiteral(region));
  if (state) query = query.ilike("province", likeLiteral(state));
  if (propertyType) query = query.eq("property_type", enumValue(propertyType, propertyTypes, "", "property_type"));
  if (offerType) query = query.eq("offer_type", enumValue(offerType, offerTypes, "", "offer_type"));
  if (status) query = query.eq("status", enumValue(status, listingStatuses, "", "status"));
  if (minPrice != null) query = query.gte("display_price", minPrice);
  if (maxPrice != null) query = query.lte("display_price", maxPrice);
  if (beds != null) query = query.gte("bedrooms", beds);
  if (baths != null) query = query.gte("bathrooms", baths);
  if (url.searchParams.get("featured") === "true") query = query.eq("featured", true);
  if (url.searchParams.get("checked") === "true") query = query.eq("office_checked", true);
  if (url.searchParams.get("reduced") === "true") query = query.not("previous_price", "is", null);
  for (const word of searchWords(url.searchParams.get("q"))) query = query.or(searchFilter(word));

  const sort = url.searchParams.get("sort") || "date_desc";
  if (sort === "price_asc") query = query.order("display_price", { ascending: true });
  else if (sort === "price_desc") query = query.order("display_price", { ascending: false });
  else if (sort === "date_asc") query = query.order("published_at", { ascending: true });
  else if (sort === "date_desc") query = query.order("published_at", { ascending: false });
  else throw new HttpError(400, "sort is invalid");

  const { data, error, count } = await query.range(from, from + perPage - 1);
  if (error) throw new Error(error.message);
  const total = Number(count || 0);
  return json({ data: data || [], page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) }, 200, PUBLIC_CACHE);
};

const getListing = async (req: Request, id: string, admin: SupabaseClient, pepper: string) => {
  // /listing/SE-101 opens the property too: the code is what people type from a signboard or a post.
  const byCode = /^se-\d{1,9}$/i.test(id);
  const { data, error } = await admin
    .from("public_listing_catalog")
    .select(PUBLIC_LISTING_COLUMNS)
    .eq(byCode ? "code" : "id", byCode ? id.toUpperCase() : id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new HttpError(404, "Listing not found");
  id = String((data as JsonRecord).id);
  // The site's Worker reads a listing to put its title and photo in the page for Facebook and
  // Google (?count=0). That read is not a visitor, so it does not count a view. It uses none of the
  // details and gives up after a moment, so it gets the catalog row alone: with the details, read
  // one after another, it took over 1.5 s and every shared listing showed the home page instead.
  const asked = new URL(req.url).searchParams;
  if (asked.get("count") === "0") return json({ data });
  const countView = async () => {
    // One view per visitor per listing per day: the limiter remembers who already counted.
    if (await firstToday(admin, pepper, `view:${id}:${callerAddress(req)}`)) {
      const { error: viewError } = await admin.rpc("increment_public_listing_view", { p_listing_id: id });
      if (viewError) console.error(viewError);
    }
  };
  const [details, contact] = await Promise.all([publicDetails(admin, id, (data as JsonRecord).named_id as string | null), contactOf(admin, id, String(asked.get("s") || "")), countView()]);
  return json({ data: { ...(data as JsonRecord), details: contact ? { ...details, contact } : details } });
};

// Trust details for a listing page (roadmap H9): the DHSUD licence to sell, whether the listing is
// exclusive and its documents were checked, and the agent's PRC licence number, which the Real
// Estate Service Act asks to show in advertising. Read from the listing's saved record; a failure
// leaves them out rather than failing the page.
const publicDetails = async (admin: SupabaseClient, id: string, agentId: string | null) => {
  const out: JsonRecord = {};
  try {
    const { data: row } = await admin.from("shared_listings").select("payload").eq("id", id).maybeSingle();
    const p = (row?.payload && typeof row.payload === "object" ? row.payload : {}) as JsonRecord;
    if (typeof p.licenseToSell === "string" && p.licenseToSell.trim()) out.license_to_sell = p.licenseToSell.trim().slice(0, 180);
    if (typeof p.licenseToSellUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.licenseToSellUntil)) out.license_to_sell_until = p.licenseToSellUntil;
    // What an ad of pre-selling must say (2014 guidelines of the housing board).
    for (const [key, out_key] of [["adApprovalNo", "ad_approval"], ["developer", "developer"], ["turnoverDate", "turnover_date"]] as const) {
      const v = typeof p[key] === "string" ? String(p[key]).trim() : "";
      if (v) out[out_key] = v.slice(0, 180);
    }
    if (p.exclusive === true) out.exclusive = true;
    if (p.docsChecked === true) out.docs_checked = true;
    if (p.officeChecked === true) {
      out.office_checked = true;
      if (typeof p.officeCheckedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.officeCheckedOn)) out.office_checked_on = p.officeCheckedOn;
    }
    // Video and 360 tour links (HTTPS only, checked when saved), and the financing the seller accepts.
    for (const [key, out_key] of [["videoUrl", "video_url"], ["tourUrl", "tour_url"]] as const) {
      const v = typeof p[key] === "string" ? String(p[key]).trim() : "";
      if (/^https:\/\//i.test(v) && v.length <= 1000) out[out_key] = v;
    }
    if (Array.isArray(p.financing)) {
      const fin = p.financing.map(String).filter((f) => ["cash", "bank", "inhouse", "pagibig", "developer"].includes(f));
      if (fin.length) out.financing = fin;
    }
    // Price history (migration 0022): the last 10 changes, newest first. A failure leaves it out.
    try {
      const { data: changes } = await admin.from("listing_price_changes")
        .select("old_price,new_price,changed_at").eq("listing_id", id)
        .order("changed_at", { ascending: false }).limit(10);
      if (Array.isArray(changes) && changes.length) {
        out.price_history = changes.map((c) => ({ from: Number(c.old_price), to: Number(c.new_price), on: String(c.changed_at).slice(0, 10) }));
      }
    } catch (_e) { /* before migration 0022 */ }
    if (agentId) {
      // Both at once: the agent's PRC number, and their page address while the page is public, so
      // "Listed by" links to it (agent websites, Phase 2).
      const [{ data: prof }, { data: slug }] = await Promise.all([
        admin.from("profiles").select("prc").eq("id", agentId).maybeSingle(),
        // A failed page lookup only leaves the name unlinked; it never drops the PRC number.
        Promise.resolve().then(() => admin.rpc("agent_public_slug", { p_agent: agentId })).catch(() => ({ data: null })),
      ]);
      const prc = String(prof?.prc || "").trim();
      if (prc) out.agent_prc = prc.slice(0, 40);
      if (typeof slug === "string" && slug) out.agent_slug = slug;
    }
  } catch (e) {
    console.error("listing details", id, (e as Error).message);
  }
  return out;
};

// Change log for edits made through this API. Listings are saved with the server key, so the
// database cannot tell who made the change; this function knows. A failed log never fails the edit.
const logListingChange = async (admin: SupabaseClient, actorId: string, event: string, listingId: string, detail: JsonRecord) => {
  try {
    const { error } = await admin.from("audit_events").insert({
      owner_id: actorId, event_type: event, entity_type: "listing", entity_id: listingId, detail,
    });
    if (error) console.error("audit_events insert failed", event, error.message);
  } catch (error) {
    console.error("audit_events insert failed", event, error);
  }
};

// What this person may do with this listing (migration 0033): the broker who handles it, the agent who wrote it while
// they are on that team, and the office change it. An agent's listing goes on the website when the broker says so.
type ListingRights = { broker: string | null; broker_name: string | null; edit: boolean; publish: boolean; remove: boolean };
const listingRights = async (admin: SupabaseClient, userId: string, listingId: string | null): Promise<ListingRights> => {
  const { data, error } = await admin.rpc("listing_rights", { p_user: userId, p_listing: listingId });
  if (error || !data) throw new Error(error?.message || "listing_rights gave no answer");
  return data as ListingRights;
};
const tell = async (admin: SupabaseClient, userId: string | null, title: string, text: string) => {
  if (!userId) return;
  const { error } = await admin.rpc("notify_user", { target_user: userId, n_type: "system", n_title: title, n_body: text, n_link: "listings" });
  if (error) console.error("notice not sent", error.message);
  await pushNow(admin, userId);
};
const personName = async (admin: SupabaseClient, userId: string) => {
  const { data } = await admin.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return String(data?.full_name || "").trim() || "An agent";
};
const askToPublish = async (admin: SupabaseClient, auth: AuthContext, rights: ListingRights, listing: JsonRecord) => {
  await tell(admin, rights.broker, `${await personName(admin, auth.id)} asks you to publish a listing`, `${listing.title}. Check the price and the photos, then put it on the website.`);
};
const NO_BROKER = "You need a broker to put a listing on the website. Ask our office to choose one for you.";

const createListing = async (req: Request, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  requirePublisher(auth);
  const body = await parseBody(req);
  const record = listingInput(body, null, auth.id, officeRoles.has(auth.role)) as JsonRecord;
  const rights = await listingRights(admin, auth.id, null);
  const asks = record.is_published === true && !rights.publish;
  if (asks) Object.assign(record, { is_published: false, publish_asked_at: rights.broker ? new Date().toISOString() : null });
  const { data, error } = await admin.from("shared_listings").insert(record).select(MANAGED_LISTING_COLUMNS).single();
  if (error) {
    console.error(error);
    throw new HttpError(error.code === "23505" ? 409 : 400, error.code === "23505" ? "Listing already exists" : "Could not create listing");
  }
  await logListingChange(admin, auth.id, "listing_created", String(data.id), {
    price: Number(data.price), published: Boolean(data.is_published), status: data.status,
  });
  if (asks && rights.broker) await askToPublish(admin, auth, rights, data as unknown as JsonRecord);
  return json({ data: { ...data, payload: undefined }, ...(asks ? { waits_for: rights.broker_name, note: rights.broker ? undefined : NO_BROKER } : {}) }, 201);
};

const updateListing = async (req: Request, id: string, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  requirePublisher(auth);
  const { data: existing, error: findError } = await admin
    .from("shared_listings")
    .select(MANAGED_LISTING_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (findError) throw new Error(findError.message);
  if (!existing) throw new HttpError(404, "Listing not found");
  const rights = await listingRights(admin, auth.id, id);
  if (!rights.edit) throw new HttpError(403, "Only the broker who handles this listing, the agent who wrote it or our office can change it");
  const body = await parseBody(req);
  const record = listingInput(body, existing, String(existing.owner_id), officeRoles.has(auth.role)) as JsonRecord;
  // On the website already: an agent's correction shows at once and the broker hears about it. Not yet: the broker is asked.
  const asks = record.is_published === true && !existing.is_published && !rights.publish;
  if (asks) Object.assign(record, { is_published: false, publish_asked_at: rights.broker ? existing.publish_asked_at || new Date().toISOString() : null });
  const { data, error } = await admin
    .from("shared_listings")
    .update(record)
    .eq("id", id)
    .select(MANAGED_LISTING_COLUMNS)
    .single();
  if (error) {
    console.error(error);
    throw new HttpError(400, "Could not update listing");
  }
  const owner = existing.owner_id;
  if (Number(existing.price) !== Number(data.price)) {
    await logListingChange(admin, auth.id, "listing_price", id, { from: Number(existing.price), to: Number(data.price), owner_id: owner });
  }
  if (Boolean(existing.is_published) !== Boolean(data.is_published)) {
    await logListingChange(admin, auth.id, "listing_published", id, { from: Boolean(existing.is_published), to: Boolean(data.is_published), owner_id: owner });
  }
  if (String(existing.status) !== String(data.status)) {
    await logListingChange(admin, auth.id, "listing_status", id, { from: existing.status, to: data.status, owner_id: owner });
  }
  if (asks && rights.broker && !existing.publish_asked_at) await askToPublish(admin, auth, rights, data as unknown as JsonRecord);
  if (existing.is_published && auth.role === "agent" && rights.broker) {
    const said = [
      Number(existing.price) !== Number(data.price) ? `Price from ${Number(existing.price).toLocaleString("en-PH")} to ${Number(data.price).toLocaleString("en-PH")}` : "",
      Number(existing.rent) !== Number(data.rent) ? `Rent from ${Number(existing.rent).toLocaleString("en-PH")} to ${Number(data.rent).toLocaleString("en-PH")}` : "",
      existing.status !== data.status ? `Now ${String(data.status).replace(/-/g, " ")}` : "",
      !data.is_published ? "Taken off the website" : "",
      existing.title !== data.title ? "New title" : "",
    ].filter(Boolean);
    if (said.length) await tell(admin, rights.broker, `${await personName(admin, auth.id)} changed ${data.title}`, `${said.join(". ")}.`);
  }
  if (!existing.is_published && data.is_published && existing.publish_asked_at && owner !== auth.id) {
    await tell(admin, String(owner), `${data.title} is on the website`, "Your broker published it.");
  }
  return json({ data: { ...data, payload: undefined }, ...(asks ? { waits_for: rights.broker_name, note: rights.broker ? undefined : NO_BROKER } : {}) });
};

const deleteListing = async (req: Request, id: string, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  requirePublisher(auth);
  const { data: existing, error: findError } = await admin
    .from("shared_listings")
    .select("id,owner_id,status,price,is_published")
    .eq("id", id)
    .maybeSingle();
  if (findError) throw new Error(findError.message);
  if (!existing) throw new HttpError(404, "Listing not found");
  const rights = await listingRights(admin, auth.id, id);
  if (!rights.remove) {
    throw new HttpError(403, rights.edit ? "This listing is on the website. Ask your broker to take it down" : "Only the broker who handles this listing or our office can delete it");
  }
  const { error } = await admin.from("shared_listings").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await logListingChange(admin, auth.id, "listing_deleted", id, {
    owner_id: existing.owner_id, status: existing.status, price: Number(existing.price), published: Boolean(existing.is_published),
  });
  return json({ ok: true });
};

const toggleFavorite = async (req: Request, id: string, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  const { data: saved, error } = await admin.rpc("toggle_saved_listing_for_user", {
    p_user_id: auth.id,
    p_listing_id: id,
  });
  if (error) {
    if (/listing not found/i.test(error.message || "")) throw new HttpError(404, "Listing not found");
    throw new Error(error.message);
  }
  return json({ saved: Boolean(saved) });
};

const getManagedListings = async (req: Request, url: URL, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  requirePublisher(auth);
  const page = Number(url.searchParams.get("page") || 1);
  const perPage = Number(url.searchParams.get("per_page") || 20);
  if (!Number.isInteger(page) || page < 1) throw new HttpError(400, "page must be a positive integer");
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 50) throw new HttpError(400, "per_page must be between 1 and 50");
  const from = (page - 1) * perPage;
  let query = admin.from("shared_listings").select(MANAGED_LISTING_COLUMNS, { count: "exact" });
  // A broker: what they handle. An agent: what they wrote and their team still has.
  if (auth.role === "broker") query = query.or(`broker_id.eq.${auth.id},and(owner_id.eq.${auth.id},broker_id.is.null)`);
  else if (auth.role !== "super-admin") {
    const { broker } = await listingRights(admin, auth.id, null);
    query = query.eq("owner_id", auth.id).or(broker ? `broker_id.is.null,broker_id.eq.${broker}` : "broker_id.is.null");
  }
  const { data, error, count } = await query.order("updated_at", { ascending: false }).range(from, from + perPage - 1);
  if (error) throw new Error(error.message);
  const total = Number(count || 0);
  return json({ data: data || [], page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) });
};

const getFavorites = async (req: Request, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  const { data: saved, error: savedError } = await admin
    .from("saved_listings")
    .select("listing_id,created_at")
    .eq("user_id", auth.id)
    .order("created_at", { ascending: false });
  if (savedError) throw new Error(savedError.message);
  if (!saved?.length) return json({ data: [] });

  const ids = saved.map((item) => item.listing_id);
  const { data, error } = await admin.from("public_listing_catalog").select(PUBLIC_LISTING_COLUMNS).in("id", ids);
  if (error) throw new Error(error.message);
  const byId = new Map((data || []).map((listing) => [listing.id, listing]));
  return json({ data: ids.map((id) => byId.get(id)).filter(Boolean) });
};

// Saved searches (migration 0022). A signed-in person saves the website's search filters; the daily
// job (tools/saved_search_alerts.js) tells them about new listings that match. Up to 10 each.
const SAVED_SEARCH_KEYS = ["q", "city", "state", "property_type", "offer_type", "max_price", "min_price", "beds", "checked"];
const MAX_SAVED_SEARCHES = 10;
const savedSearchFilters = (raw: unknown) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HttpError(400, "filters must be an object");
  const input = raw as JsonRecord;
  const out: Record<string, string> = {};
  for (const key of SAVED_SEARCH_KEYS) {
    const v = stringValue(input[key], 120, `filters.${key}`);
    if (!v) continue;
    if (key === "property_type") out[key] = enumValue(v, propertyTypes, "", "filters.property_type");
    else if (key === "offer_type") out[key] = enumValue(v, offerTypes, "", "filters.offer_type");
    else if (key === "max_price" || key === "min_price" || key === "beds") out[key] = String(numberValue(v, `filters.${key}`, 0, 9_999_999_999_999, null));
    else if (key === "checked") { if (v === "true") out[key] = "true"; }
    else out[key] = v;
  }
  if (!Object.keys(out).length) throw new HttpError(400, "Choose at least one filter before saving a search");
  return out;
};

const listSavedSearches = async (req: Request, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  const { data, error } = await admin.from("saved_searches").select("id,label,filters,created_at,last_alert_at")
    .eq("user_id", auth.id).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return json({ data: data || [] });
};

const saveSearch = async (req: Request, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  const body = await parseBody(req, MAX_FORM_BODY);
  const filters = savedSearchFilters(body.filters);
  const label = stringValue(body.label, 200, "label") || Object.values(filters).join(", ").slice(0, 200);
  const { data: existing, error: listError } = await admin.from("saved_searches").select("id,filters").eq("user_id", auth.id);
  if (listError) throw new Error(listError.message);
  const same = (existing || []).find((row) => JSON.stringify(row.filters) === JSON.stringify(filters));
  if (same) return json({ data: { id: same.id, label, filters }, already: true });
  if ((existing || []).length >= MAX_SAVED_SEARCHES) throw new HttpError(409, "You can keep up to 10 saved searches. Remove one first.");
  const { data, error } = await admin.from("saved_searches").insert({ user_id: auth.id, label, filters })
    .select("id,label,filters,created_at").single();
  if (error) throw new Error(error.message);
  return json({ data }, 201);
};

const deleteSavedSearch = async (req: Request, id: string, admin: SupabaseClient) => {
  const auth = await authenticate(req, admin) as AuthContext;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Saved search not found");
  const { error } = await admin.from("saved_searches").delete().eq("id", id).eq("user_id", auth.id);
  if (error) throw new Error(error.message);
  return json({ ok: true });
};

// Website settings saved in the site_settings table (migration 0005). Returns {} when the table is
// not there yet or has no public rows, and the caller falls back to the super-admin's saved data.
const readSettingsTable = async (admin: SupabaseClient): Promise<Record<string, JsonRecord>> => {
  try {
    const { data, error } = await admin.from("site_settings").select("key,value").eq("is_public", true).in("key", ["siteContact", "valueGuide"]);
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, JsonRecord> = {};
    for (const row of data) {
      if (row && typeof row.value === "object" && row.value && !Array.isArray(row.value)) out[String(row.key)] = row.value as JsonRecord;
    }
    return out;
  } catch (_error) {
    return {};
  }
};

const getSiteSettings = async (admin: SupabaseClient) => {
  const table = await readSettingsTable(admin);
  const { data: adminProfile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("role", "super-admin")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!adminProfile) return json({ data: { ...DEFAULT_SITE_CONTACT, valueGuide: VALUE_GUIDE_LIVE_FACTORS } });

  const { data: appState, error: stateError } = await admin
    .from("app_state")
    .select("payload")
    .eq("owner_id", adminProfile.id)
    .maybeSingle();
  if (stateError) throw new Error(stateError.message);
  const saved = table.siteContact ?? (appState?.payload && typeof appState.payload === "object" && !Array.isArray(appState.payload)
    ? (appState.payload as JsonRecord).siteContact
    : null);
  const savedGuide = table.valueGuide ?? (appState?.payload && typeof appState.payload === "object" && !Array.isArray(appState.payload)
    ? (appState.payload as JsonRecord).valueGuide
    : null);
  const contact = saved && typeof saved === "object" && !Array.isArray(saved) ? saved as JsonRecord : {};
  const guide = savedGuide && typeof savedGuide === "object" && !Array.isArray(savedGuide) ? savedGuide as JsonRecord : {};
  const proxy = guide.proxyFactors && typeof guide.proxyFactors === "object" ? guide.proxyFactors as JsonRecord : {};
  const mid = guide.marketBandMid && typeof guide.marketBandMid === "object" ? guide.marketBandMid as JsonRecord : {};
  const construction = guide.construction && typeof guide.construction === "object" ? guide.construction as JsonRecord : {};
  const safeNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  const L = VALUE_GUIDE_LIVE_FACTORS;
  const valueGuide = {
    version: stringValue(guide.version || L.version, 40, "valueGuide.version"),
    approvedBy: stringValue(guide.approvedBy || "", 160, "valueGuide.approvedBy"),
    approvedAt: stringValue(guide.approvedAt || "", 40, "valueGuide.approvedAt"),
    proxyFactors: {
      residential: safeNumber(proxy.residential, L.proxyFactors.residential, 0.1, 10), commercial: safeNumber(proxy.commercial, L.proxyFactors.commercial, 0.1, 10),
      agricultural: safeNumber(proxy.agricultural, L.proxyFactors.agricultural, 0.1, 10), industrial: safeNumber(proxy.industrial, L.proxyFactors.industrial, 0.1, 10),
    },
    marketBandMid: {
      residential: safeNumber(mid.residential, L.marketBandMid.residential, 0.1, 10), commercial: safeNumber(mid.commercial, L.marketBandMid.commercial, 0.1, 10),
      agricultural: safeNumber(mid.agricultural, L.marketBandMid.agricultural, 0.1, 10), industrial: safeNumber(mid.industrial, L.marketBandMid.industrial, 0.1, 10),
    },
    construction: {
      wood_prefab: safeNumber(construction.wood_prefab, L.construction.wood_prefab, 1000, 200000), mixed_chb: safeNumber(construction.mixed_chb, L.construction.mixed_chb, 1000, 200000), rca_steel: safeNumber(construction.rca_steel, L.construction.rca_steel, 1000, 200000),
    },
  };
  return json({ data: { ...DEFAULT_SITE_CONTACT, ...contact, valueGuide } }, 200, PUBLIC_CACHE);
};

const sha256 = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

// The caller's address as Cloudflare / Supabase report it (for rate limits only).
const callerAddress = (req: Request) => req.headers.get("cf-connecting-ip")
  || req.headers.get("x-real-ip")
  || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim()
  || "unknown";

const { limit, firstToday } = makeLimits(sha256, HttpError);

// Rental application details sent with an inquiry on a listing for rent (roadmap I10). All optional;
// anything unexpected is dropped, and wrong values are refused with the field's name.
const INCOME_BANDS = ["Below 20,000", "20,000 to 39,999", "40,000 to 79,999", "80,000 to 149,999", "150,000 or more"];
const rentalApplication = (raw: unknown) => {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new HttpError(400, "application is invalid");
  const a = raw as JsonRecord;
  const out: JsonRecord = {};
  const moveIn = stringValue(a.move_in, 10, "application.move_in");
  if (moveIn) { if (!/^\d{4}-\d{2}-\d{2}$/.test(moveIn)) throw new HttpError(400, "application.move_in must be a date"); out.move_in = moveIn; }
  if (a.occupants != null && a.occupants !== "") {
    const n = Number(a.occupants);
    if (!Number.isInteger(n) || n < 1 || n > 20) throw new HttpError(400, "application.occupants must be 1 to 20");
    out.occupants = n;
  }
  const employment = stringValue(a.employment, 120, "application.employment");
  if (employment) out.employment = employment;
  const income = stringValue(a.income, 40, "application.income");
  if (income) { if (!INCOME_BANDS.includes(income)) throw new HttpError(400, "application.income is not one of the choices"); out.income = income; }
  const months = stringValue(a.lease_months, 3, "application.lease_months");
  if (months) { if (!["6", "12", "24"].includes(months)) throw new HttpError(400, "application.lease_months is not one of the choices"); out.lease_months = Number(months); }
  const pets = stringValue(a.pets, 10, "application.pets");
  if (pets) { if (!["cat", "dog", "other"].includes(pets)) throw new HttpError(400, "application.pets is not one of the choices"); out.pets = pets; }
  return Object.keys(out).length ? out : null;
};
const applicationSummary = (a: JsonRecord) => "Rental application: " + [
  a.move_in ? `move in ${a.move_in}` : "",
  a.occupants ? `${a.occupants} ${a.occupants === 1 ? "person" : "people"}` : "",
  a.employment ? `work: ${a.employment}` : "",
  a.income ? `income ${a.income}` : "",
  a.lease_months ? `${a.lease_months} months` : "",
  a.pets ? `pets: ${a.pets}` : "",
].filter(Boolean).join(", ") + ".";

const submitInquiry = async (req: Request, id: string, admin: SupabaseClient, pepper: string) => {
  const body = await parseBody(req, MAX_FORM_BODY);
  const fullName = stringValue(body.full_name, 160, "full_name", true);
  const phone = phoneValue(body.phone, true);
  const email = stringValue(body.email, 254, "email").toLowerCase();
  const contactType = stringValue(body.contact_type || "buyer", 40, "contact_type");
  const message = stringValue(body.message, 5000, "message");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "email is invalid");
  if (body.consent !== true) throw new HttpError(400, "Privacy consent is required");
  const application = rentalApplication(body.application);
  // The day and hour they would like to see it. Whoever answers confirms it first.
  const viewing = viewingValue(body.viewing);

  const { data: listing, error: listingError } = await admin
    .from("public_listing_catalog")
    .select("id,title,barangay,city")
    .eq("id", id)
    .maybeSingle();
  if (listingError) throw new Error(listingError.message);
  if (!listing) throw new HttpError(404, "Listing not found");

  const optionalUser = await authenticate(req, admin, false);
  // Each form has its own allowance, so a contact form doesn't use up listing inquiries.
  await limit(admin, pepper, `inquiry:${callerAddress(req)}:${optionalUser?.id || "public"}`, 5, "Too many inquiries. Please try again later");

  const inquiry = {
    listing_id: id,
    user_id: optionalUser?.id || null,
    full_name: fullName,
    email,
    phone,
    contact_type: contactType,
    message,
    consent_at: new Date().toISOString(),
    source: "website-api",
    metadata: { userAgent: stringValue(req.headers.get("user-agent"), 500, "user-agent"), ...(application ? { application } : {}) },
  };
  const { data: created, error: inquiryError } = await admin
    .from("listing_inquiries")
    .insert(inquiry)
    .select("id,created_at")
    .single();
  if (inquiryError) throw new Error(inquiryError.message);

  // The customer record. Who gets them is decided by the database alone (crm_leads_route, migration 0033): the broker
  // who handles the listing. listing_inquiries keeps the customer's own words.
  const { data: office } = await admin.from("profiles").select("id").eq("role", "super-admin").order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!office) throw new HttpError(500, "No super-admin account is configured");
  const leadId = `lead-${crypto.randomUUID()}`;
  const came = await cameFrom(admin, body.came);
  const leadPayload = {
    id: leadId,
    ref: `WEB-${leadId.slice(-8).toUpperCase()}`,
    name: fullName,
    phone,
    email,
    type: contactType,
    source: "listing",
    status: "new",
    consent: true,
    consentRecord: { at: new Date().toISOString(), notice: PRIVACY_NOTICE_VERSION, channel: "listing-inquiry" },
    propertyInterest: listing.title,
    listingId: listing.id,
    listingTitle: listing.title,
    notes: [message || "Inquiry from listing API.", application ? applicationSummary(application) : ""].filter(Boolean).join("\n\n"),
    ...(application ? { application, serviceRequested: "Rental application" } : {}),
    ...came.payload,
    ...(viewing ? { calendarEvents: [viewingEvent(leadId, viewing, listing as unknown as JsonRecord, "The client asked for this time on the listing's page.", created.created_at)] } : {}),
    createdBy: office.id,
    createdAt: created.created_at,
    updatedAt: created.created_at,
    activity: [{ date: created.created_at, text: `Inquiry submitted from listing: ${listing.title}${viewing ? `. Asked for ${viewingWords(viewing)}` : ""}` },
      ...(came.line ? [{ date: created.created_at, text: came.line }] : [])],
  };
  const { error: leadError } = await admin.from("crm_leads").insert({
    id: leadId,
    ref: leadPayload.ref,
    name: fullName,
    payload: leadPayload,
    created_by: office.id,
  });
  if (leadError) {
    // The inquiry itself is saved; only the customer record is missing. The office is told, so nobody waits unseen.
    console.error("listing inquiry saved but CRM lead failed", created.id, leadError.message);
    await tell(admin, String(office.id), `New inquiry: ${listing.title}`, `${fullName}, ${phone}. It could not be saved under Leads. Open Inquiries.`);
  } else {
    const { error: linkError } = await admin.from("listing_inquiries").update({ crm_lead_id: leadId }).eq("id", created.id);
    if (linkError) console.error("listing inquiry not linked to its lead", created.id, linkError.message);
  }
  return json({ id: created.id, message: "Inquiry submitted", ...(await afterLead(admin, leadId)) }, 201);
};

const submitContact = async (req: Request, admin: SupabaseClient, pepper: string) => {
  const body = await parseBody(req, MAX_FORM_BODY);
  const inquiryType = String(body.inquiry_type || "consult").trim().toLowerCase();
  // What each public form records on the CRM lead.
  // The service form: what the person picked names the lead, and says which side of a sale they are
  // on. Every request used to be named "Shophouse consultation". Same keys as the form's list in
  // js/storefront.js (tests/contact_types_node.js keeps them together).
  const CONSULT_SERVICES: Record<string, { interest: string; type: string }> = {
    "value": { interest: "Property value question", type: "seller" },
    "sell": { interest: "Selling a property", type: "seller" },
    "pre-selling": { interest: "Pre-selling support", type: "seller" },
    "appraisal": { interest: "Property appraisal", type: "seller" },
    "buy": { interest: "Buying a property", type: "buyer" },
    "rent": { interest: "Renting out a property", type: "seller" },
    "broker": { interest: "Talk to a licensed broker", type: "buyer" },
    "manage": { interest: "Property management", type: "seller" },
    "title": { interest: "Title and documents", type: "buyer" },
    "finance": { interest: "Financing help", type: "buyer" },
  };
  const CONTACT_TYPES: Record<string, { interest: string; activity: string; phone: boolean; email: boolean }> = {
    "consult": { interest: "Consultation request", activity: "Consultation request submitted from the website.", phone: true, email: false },
    "guide": { interest: "Shophouse investment guide", activity: "Investment guide request submitted from the website.", phone: false, email: true },
    "project-bt": { interest: "Project B.T inquiry", activity: "Project B.T inquiry submitted from the website.", phone: false, email: true },
    "location-analysis": { interest: "Location analysis full report", activity: "Value Guide report requested from the website.", phone: false, email: true },
    "professional-appraisal-request": { interest: "Professional appraisal (Value Guide)", activity: "Appraisal consultation requested from the Value Guide.", phone: true, email: true },
    "broker-consultation": { interest: "Broker consultation (Value Guide)", activity: "Broker consultation requested from the Value Guide.", phone: true, email: true },
  };
  const kind = Object.prototype.hasOwnProperty.call(CONTACT_TYPES, inquiryType) ? CONTACT_TYPES[inquiryType] : null;
  if (!kind) throw new HttpError(400, "inquiry_type is invalid");
  const isGuide = inquiryType === "guide";
  const isProjectBt = inquiryType === "project-bt";
  const fullName = isGuide ? "" : stringValue(body.full_name, 160, "full_name", true);
  const phone = isGuide ? "" : phoneValue(body.phone, kind.phone);
  const email = stringValue(body.email, 254, "email");
  const message = stringValue(body.message, 5000, "message");
  if (kind.email && !email) throw new HttpError(400, "email is required");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "email is invalid");
  const interest = isProjectBt ? stringValue(body.interest, 200, "interest") : "";
  const serviceKey = inquiryType === "consult" ? String(body.service || "") : "";
  const service = Object.prototype.hasOwnProperty.call(CONSULT_SERVICES, serviceKey) ? CONSULT_SERVICES[serviceKey] : null;

  const optionalUser = await authenticate(req, admin, false);
  await limit(admin, pepper, `contact:${inquiryType}:${callerAddress(req)}:${optionalUser?.id || "public"}`, 10, "Too many requests. Please try again later");

  const now = new Date().toISOString();
  const userAgent = stringValue(req.headers.get("user-agent"), 500, "user-agent");

  // Frontend submissions land in the CRM owned by the super-admin account so
  // brokers/agents never see them — only super admins do.
  const { data: adminAccount, error: adminError } = await admin
    .from("profiles")
    .select("id")
    .eq("role", "super-admin")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (adminError || !adminAccount) throw new HttpError(500, "No super-admin account is configured");

  const came = await cameFrom(admin, body.came);
  const leadId = `lead-${crypto.randomUUID()}`;
  const ref = `CT-${leadId.slice(-8).toUpperCase()}`;
  const lead = {
    id: leadId,
    ref,
    name: fullName || email || "Website lead",
    assigned_to: "",
    assigned_to_id: null,
    created_by: adminAccount.id,
    updated_at: now,
    payload: {
      id: leadId,
      ref,
      name: fullName || email || "Website lead",
      phone,
      email,
      type: isGuide ? "investor" : service ? service.type : "buyer",
      source: "website",
      status: "new",
      consent: true,
      consentRecord: { at: now, notice: PRIVACY_NOTICE_VERSION, channel: inquiryType },
      origin: "storefront",
      channel: inquiryType,
      propertyInterest: isProjectBt ? (interest || kind.interest) : service ? service.interest : kind.interest,
      ...(service ? { serviceRequested: service.interest } : {}),
      notes: isGuide ? "Download the Shophouse Investment Guide" : message,
      assignedTo: "",
      assignedToId: null,
      createdBy: adminAccount.id,
      createdAt: now,
      updatedAt: now,
      ...came.payload,
      activity: [{ date: now, text: kind.activity }, ...(came.line ? [{ date: now, text: came.line }] : [])],
    },
  };
  const { error: leadError } = await admin.from("crm_leads").insert(lead);
  if (leadError) throw new Error(leadError.message);

  // Audit copy in the storefront archive (super-admin read only). The lead is
  // already saved, so a failed copy is logged rather than failing the request.
  try {
    const { error: auditError } = await admin.from("storefront_inquiries").insert({
      inquiry_type: inquiryType,
      user_id: optionalUser?.id || null,
      full_name: fullName,
      email,
      phone,
      message,
      consent_at: now,
      source: "website",
      metadata: { userAgent, crmLeadId: leadId },
    });
    if (auditError) console.error("storefront_inquiries audit insert failed", auditError.message);
  } catch (error) {
    console.error(error);
  }

  return json({ id: leadId, message: "Inquiry submitted", ...(await afterLead(admin, leadId)) }, 201);
};

const routeParts = (url: URL) => {
  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new HttpError(400, "Invalid request path");
  }
  const functionIndex = parts.lastIndexOf("listing-api");
  const route = functionIndex >= 0 ? parts.slice(functionIndex + 1) : parts;
  if (route[0] === "api") route.shift();
  return route;
};

// Phone alerts right away. GitHub runs the scheduled alert job only every few hours, so a new lead
// from a website form is pushed from here to the agent's phones as soon as it is saved. Needs the
// function secret VAPID_PRIVATE_KEY (the same value as the repository secret of that name);
// without it, or if anything fails, the scheduled job still sends it later. Never fails the request.
const SITE_URL = "https://esrealty.extraricestore.workers.dev";
const loadWebPush = async () => (await import("npm:web-push@3.6.7")).default;
const pushNow = async (admin: SupabaseClient, userId: string | null) => {
  const priv = (Deno.env.get("VAPID_PRIVATE_KEY") || "").replace(/\s+/g, "");
  if (!priv || !userId) return 0;
  let sent = 0;
  try {
    const { data: cfg } = await admin.from("push_config").select("public_key").eq("id", 1).maybeSingle();
    if (!cfg || !cfg.public_key) return 0;
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: notes } = await admin.from("notifications").select("id,title,body,link_view")
      .eq("user_id", userId).is("pushed_at", null).is("read_at", null).gte("created_at", since).limit(5);
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", userId);
    if (!notes || !notes.length || !subs || !subs.length) return 0;
    const webpush = await loadWebPush();
    webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || SITE_URL, cfg.public_key, priv);
    for (const n of notes) {
      const view = /^[a-z-]{2,30}$/.test(String(n.link_view || "")) ? n.link_view : "";
      const payload = JSON.stringify({ title: String(n.title || "SEA ESTATES").slice(0, 120), body: String(n.body || "").slice(0, 300), tag: String(n.id), url: "./index.html" + (view ? "?open=" + view : "") });
      let reached = false;
      for (const sub of subs) {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 3600 });
          reached = true;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        }
      }
      if (reached) { sent++; await admin.from("notifications").update({ pushed_at: new Date().toISOString() }).eq("id", n.id); }
    }
  } catch (e) {
    console.error("phone alert not sent now; the scheduled job will retry", (e as Error).message);
  }
  return sent;
};

// After a customer is saved: ring the phones of the people the database told, and say who will answer. A name shows only
// when a broker or agent has them.
const afterLead = async (admin: SupabaseClient, leadId: string): Promise<{ handled_by?: string }> => {
  try {
    const { data: lead } = await admin.from("crm_leads").select("assigned_to_id,broker_id").eq("id", leadId).maybeSingle();
    if (!lead) return {};
    if (!lead.assigned_to_id) {
      const { data: office } = await admin.from("profiles").select("id").eq("role", "super-admin").eq("registration_status", "approved").limit(5);
      for (const p of office || []) await pushNow(admin, String(p.id));
      return {};
    }
    await pushNow(admin, String(lead.assigned_to_id));
    if (lead.broker_id && lead.broker_id !== lead.assigned_to_id) await pushNow(admin, String(lead.broker_id));
    const { data: who } = await admin.from("profiles").select("full_name,role").eq("id", lead.assigned_to_id).maybeSingle();
    const name = String(who?.full_name || "").trim();
    return name && who?.role !== "super-admin" ? { handled_by: name.slice(0, 120) } : {};
  } catch (e) {
    console.error("after a lead", (e as Error).message);
    return {};
  }
};

// Shared links, counts and where a visitor came from: see market.ts.
const { openLink, recordTap, cameFrom, similar, contactOf } = marketRoutes({ HttpError, json, parseBody, callerAddress, limit, firstToday, PUBLIC_LISTING_COLUMNS });

// Agent pages, directory, check-an-agent and reviews: see agents.ts.
const { viewingValue, viewingWords, viewingEvent, getAgent, recordAgentTap, submitAgentInquiry, listAgents, checkAgent, getReview, submitReview } = agentRoutes({
  HttpError, json, stringValue, phoneValue, enumValue, parseBody, callerAddress, sha256, pushNow, afterLead, cameFrom, limit, firstToday,
  MAX_FORM_BODY, PRIVACY_NOTICE_VERSION, PUBLIC_CACHE,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Server configuration is incomplete" }, 500);
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const pepper = Deno.env.get("INQUIRY_RATE_LIMIT_SALT") || serviceRoleKey.slice(-32);

  try {
    const parts = routeParts(new URL(req.url));
    if (parts.length === 1 && parts[0] === "listings" && req.method === "GET") {
      return await listListings(new URL(req.url), admin);
    }
    if (parts.length === 1 && parts[0] === "listings" && req.method === "POST") {
      return await createListing(req, admin);
    }
    if (parts.length === 2 && parts[0] === "listings" && req.method === "GET") {
      return await getListing(req, parts[1], admin, pepper);
    }
    if (parts.length === 2 && parts[0] === "listings" && req.method === "PUT") {
      return await updateListing(req, parts[1], admin);
    }
    if (parts.length === 2 && parts[0] === "listings" && req.method === "DELETE") {
      return await deleteListing(req, parts[1], admin);
    }
    if (parts.length === 3 && parts[0] === "listings" && parts[2] === "favorite" && req.method === "POST") {
      return await toggleFavorite(req, parts[1], admin);
    }
    if (parts.length === 3 && parts[0] === "listings" && parts[2] === "inquiries" && req.method === "POST") {
      return await submitInquiry(req, parts[1], admin, pepper);
    }
    if (parts.join("/") === "users/me/favorites" && req.method === "GET") {
      return await getFavorites(req, admin);
    }
    if (parts.join("/") === "users/me/searches" && req.method === "GET") {
      return await listSavedSearches(req, admin);
    }
    if (parts.join("/") === "users/me/searches" && req.method === "POST") {
      return await saveSearch(req, admin);
    }
    if (parts.length === 4 && parts.slice(0, 3).join("/") === "users/me/searches" && req.method === "DELETE") {
      return await deleteSavedSearch(req, parts[3], admin);
    }
    if (parts.join("/") === "users/me/listings" && req.method === "GET") {
      return await getManagedListings(req, new URL(req.url), admin);
    }
    if (parts.length === 1 && parts[0] === "site-settings" && req.method === "GET") {
      return await getSiteSettings(admin);
    }
    if (parts.length === 1 && parts[0] === "contacts" && req.method === "POST") {
      return await submitContact(req, admin, pepper);
    }
    if (parts.length === 1 && parts[0] === "taps" && req.method === "POST") {
      return await recordTap(req, admin, pepper);
    }
    if (parts.length === 2 && parts[0] === "links" && req.method === "GET") {
      return await openLink(parts[1], admin);
    }
    if (parts.length === 3 && parts[0] === "listings" && parts[2] === "similar" && req.method === "GET") {
      return await similar(parts[1], admin);
    }
    if (parts.length === 1 && parts[0] === "agents" && req.method === "GET") {
      return await listAgents(new URL(req.url), admin);
    }
    if (parts.length === 1 && parts[0] === "agent-check" && req.method === "GET") {
      return await checkAgent(req, new URL(req.url), admin, pepper);
    }
    if (parts.length === 2 && parts[0] === "reviews" && parts[1] === "lookup" && req.method === "POST") {
      return await getReview(req, admin);
    }
    if (parts.length === 1 && parts[0] === "reviews" && req.method === "POST") {
      return await submitReview(req, admin, pepper);
    }
    if (parts.length === 2 && parts[0] === "agents" && req.method === "GET") {
      return await getAgent(req, parts[1], admin, pepper);
    }
    if (parts.length === 3 && parts[0] === "agents" && parts[2] === "inquiries" && req.method === "POST") {
      return await submitAgentInquiry(req, parts[1], admin, pepper);
    }
    if (parts.length === 3 && parts[0] === "agents" && parts[2] === "taps" && req.method === "POST") {
      return await recordAgentTap(req, parts[1], admin, pepper);
    }
    throw new HttpError(404, "Endpoint not found");
  } catch (error) {
    if (error instanceof HttpError) {
      const headers = error.status === 429 ? { "Retry-After": "3600" } : {};
      return json({ error: error.message }, error.status, headers);
    }
    console.error(error);
    return json({ error: "Internal server error" }, 500);
  }
});

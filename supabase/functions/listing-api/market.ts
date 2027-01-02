// Shared links, counts and what a visitor came from (marketing plan and Facebook-to-chat plan, migration 0034). The
// listing function's shared helpers come in through marketRoutes(), so the Node tests load this file as it is
// (tests/market_api_node.js).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import type { Limits } from "./limits.ts";

type JsonRecord = Record<string, unknown>;
export type MarketDeps = Limits & {
  HttpError: new (status: number, message: string) => Error;
  json: (body: unknown, status?: number, headers?: Record<string, string>) => Response;
  parseBody: (req: Request, maxBytes?: number) => Promise<JsonRecord>;
  callerAddress: (req: Request) => string;
  PUBLIC_LISTING_COLUMNS: string;
};

// Where a visitor came from, in the words staff read.
export const CAME: Record<string, string> = {
  facebook: "Facebook", "facebook-group": "a Facebook group", marketplace: "Facebook Marketplace", page: "our Facebook Page", messenger: "Messenger",
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", google: "Google",
  email: "an email", sms: "a text message", link: "a shared link", flyer: "a flyer", card: "a window card", signboard: "a signboard", lamudi: "Lamudi", dotproperty: "Dot Property", site: "another website", other: "the website",
};
const PIECES: Record<string, string> = { square: "square picture", story: "story picture", wide: "wide picture", words: "words only", flyer: "flyer", card: "window card", signboard: "signboard", video: "short video" };
export const TAPS = new Set(["open", "messenger", "viber", "whatsapp", "call", "viewing", "form", "share", "save"]);
const LINK = /^[2-9a-hjkmnp-z]{6}$/;
const PLACE = /^(home|(listing|service|tool|town|agent):[A-Za-z0-9][A-Za-z0-9._-]{0,99})$/;

export const marketRoutes = (deps: MarketDeps) => {
  const { HttpError, json, parseBody, callerAddress, limit, firstToday, PUBLIC_LISTING_COLUMNS } = deps;

  const linkCode = (value: unknown) => { const code = String(value || "").trim().toLowerCase(); return LINK.test(code) ? code : ""; };
  const readLink = async (admin: SupabaseClient, code: string): Promise<JsonRecord | null> => {
    if (!code) return null;
    try {
      const { data, error } = await admin.rpc("share_link_open", { p_code: code, p_count: false });
      return error || !data ? null : data as JsonRecord;
    } catch { return null; }
  };

  // GET /links/<code>: where a short address goes. For the site's Worker; opening it here counts nothing, the visit is
  // counted when the page itself opens in a browser (POST /taps), so the readers of Facebook and Google never count.
  const openLink = async (code: string, admin: SupabaseClient) => {
    const link = await readLink(admin, linkCode(code));
    if (!link) throw new HttpError(404, "Link not found");
    return json({ data: { code: link.code, kind: link.kind, key: link.key } });
  };

  // POST /taps {place, kind, came, link}: one per visitor, place and kind a day. No name, address or number is kept.
  const recordTap = async (req: Request, admin: SupabaseClient, pepper: string) => {
    const body = await parseBody(req, 2_000);
    const place = String(body.place || ""), kind = String(body.kind || "");
    if (!TAPS.has(kind) || !PLACE.test(place)) throw new HttpError(400, "tap is invalid");
    const who = callerAddress(req);
    await limit(admin, pepper, `taps:${who}`, 240, "Too many requests");
    if (!await firstToday(admin, pepper, `tap:${kind}:${place}:${who}`)) return json({ ok: true }, 202);
    const code = linkCode(body.link);
    let link = "";
    if (code) {
      // The first opening of a shared link is its visit.
      const { data } = await admin.rpc("share_link_open", { p_code: code, p_count: kind === "open" });
      if (data) link = code;
    }
    const came = Object.prototype.hasOwnProperty.call(CAME, String(body.came || "")) ? String(body.came) : "other";
    const { error } = await admin.rpc("page_tap", { p_place: place, p_kind: kind, p_came: came, p_link: link });
    if (error) console.error("tap", error.message);
    return json({ ok: true }, 202);
  };

  // What goes on a customer who came through a shared link or from Facebook: for the results of a post, and one plain
  // line in their history. Never fails the form.
  const cameFrom = async (admin: SupabaseClient, raw: unknown): Promise<{ payload: JsonRecord; line: string }> => {
    const none = { payload: {}, line: "" };
    if (!raw || typeof raw !== "object") return none;
    const r = raw as JsonRecord;
    const link = await readLink(admin, linkCode(r.link));
    const channel = String(link?.channel || "");
    const from = Object.prototype.hasOwnProperty.call(CAME, channel) ? channel : Object.prototype.hasOwnProperty.call(CAME, String(r.from || "")) ? String(r.from) : "";
    if (!link && (!from || from === "other")) return none;
    const by = String(link?.by_name || "").trim(), piece = PIECES[String(link?.piece || "")] || "";
    const campaign = String(r.campaign || "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80);
    return {
      payload: {
        cameFrom: { from: from || "link", ...(link ? { link: link.code, ...(link.piece ? { piece: link.piece } : {}), ...(link.by ? { by: link.by } : {}), ...(by ? { byName: by } : {}) } : {}), ...(campaign ? { campaign } : {}) },
        ...(link?.post ? { adId: link.post } : {}),
      },
      line: `Came from ${CAME[from] || "a shared link"}${by ? `, shared by ${by}` : ""}${piece ? `, ${piece}` : ""}.`,
    };
  };

  // GET /listings/<id or SE-code>/similar: an old post of a property that is sold or taken down still has an answer.
  const similar = async (id: string, admin: SupabaseClient) => {
    const { data, error } = await admin.rpc("listing_gone", { p_listing: String(id).slice(0, 120) });
    if (error) throw new Error(error.message);
    if (!data) throw new HttpError(404, "Listing not found");
    const gone = data as JsonRecord;
    const ids = Array.isArray(gone.similar) ? gone.similar.map(String) : [];
    let rows: JsonRecord[] = [];
    if (ids.length) {
      const { data: found, error: readError } = await admin.from("public_listing_catalog").select(PUBLIC_LISTING_COLUMNS).in("id", ids);
      if (readError) throw new Error(readError.message);
      rows = ((found || []) as unknown as JsonRecord[]).sort((a, b) => ids.indexOf(String(a.id)) - ids.indexOf(String(b.id)));
    }
    return json({ data: { ...gone, similar: rows } });
  };

  // Whom the buttons of a listing reach. Without an answer the page shows the office.
  const contactOf = async (admin: SupabaseClient, id: string, code: string) => {
    try {
      const { data, error } = await admin.rpc("listing_contact", { p_listing: id, p_code: linkCode(code) });
      return error || !data ? null : data as JsonRecord;
    } catch { return null; }
  };

  return { openLink, recordTap, cameFrom, similar, contactOf };
};

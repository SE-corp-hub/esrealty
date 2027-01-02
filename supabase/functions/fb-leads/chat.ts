// What people write to the company's Facebook Page (Facebook-to-chat plan, step 4; rules in the database: migration 0034).
//
// A chat or a question under a post becomes a customer, goes to the broker who handles the property, and gets a first
// answer in seconds. That answer says it is automatic, uses only what the listing says, never asks for money, and stops
// as soon as a person of ours writes. Off until the office switches the Page on (Market, Our Page).
//
// Facebook's rules it follows (read 2026-12-31): 24 hours to answer after somebody writes, one private message for a
// comment and only within 7 days, and an automatic answer says so.
import type { Graph } from "../_shared/facebook.ts";

type Row = Record<string, any>;
export type ChatDeps = {
  rpc: (name: string, args: Row) => Promise<any>; // throws when the database says no
  listing: (find: { id?: string; code?: number }) => Promise<Row | null>;
  graph: Graph;
  words: any; // js/market_words.js, the same words staff copy by hand
  site: string;
  now?: () => number;
  log?: (what: string, why: string) => void;
};

export const BUTTONS: Array<[string, string, string]> = [["price", "Price and size", "Presyo at laki"], ["place", "Where is it?", "Nasaan ito?"], ["papers", "The papers", "Mga papeles"], ["payment", "How can I pay?", "Paano magbayad?"], ["viewing", "Can I see it?", "Puwedeng makita?"], ["person", "Talk to a person", "Makausap ang tao"]];

// "Is this available?" and "HM po?" are questions. "Congrats!" and a friend's name are not.
const ASKS = /\?|\b(hm|how ?much|price|magkano|mag ?kano|presyo|loc|location|saan|where|available|avail|interested|interesado|details?|info|pm|dm|sent pm|pa ?message|lot area|floor area|sqm|pag-?ibig|loan|financing|installment|hulugan|hulog|down ?payment|dp|monthly|title|titulo|viewing|visit|tripping|bisita|rent|upa|for sale pa|meron pa|pa ba)\b|\bSE[\s-]?\d{3,6}\b/i;
export const isQuestion = (text: string) => ASKS.test(String(text || ""));
const PERSON = /\b(real person|a person|human|talk to (?:an? )?(?:agent|broker|person|someone|somebody)|(?:maka|ka)usap|tao po|call me|tawagan|tumawag|agent po|broker po)\b/i;
const KINDS: Array<[string, RegExp]> = [
  ["price", /\b(hm|how ?much|price|magkano|mag ?kano|presyo|sqm|lot area|floor area|size|laki|gaano kalaki)\b/i],
  ["payment", /\b(pag-?ibig|loan|bank|financing|installment|hulugan|hulog|down ?payment|dp|monthly|bayad|magbayad|cash|terms)\b/i],
  ["papers", /\b(title|titulo|tct|clean title|papers?|papel(?:es)?|deed|tax dec)\b/i],
  ["viewing", /\b(view(?:ing)?|visit|tripping|bisita|makita|puntahan|see it|schedule)\b/i],
  ["place", /\b(loc|location|saan|where|nasaan|address|map|mapa|landmark)\b/i],
];
export const kindOf = (text: string) => (KINDS.find((k) => k[1].test(text)) || [""])[0] as string;
const FILIPINO = /\b(po|opo|magkano|saan|nasaan|pwede|puwede|ba|yung|ang|ng|mga|sa|meron|wala|kuya|ate|salamat|magandang|kayo|niyo|ninyo|hm|gusto|bibili|bahay|lupa|lote|upa)\b/i;
export const langOf = (text: string) => FILIPINO.test(String(text || "")) ? "tag" : "en";

// Which property: a code (SE-101), the address of a listing, or one of our short links.
export function readAbout(text: string, ref = ""): { code: number; id: string; link: string } {
  const all = `${ref.replace(/_/g, " ")} ${text}`, code = all.match(/\bSE[\s-]?(\d{3,6})\b/i), id = text.match(/\/listing\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})/), link = text.match(/\/s\/([2-9a-hjkmnp-z]{6})\b/i) || ref.match(/(?:^|_)([2-9a-hjkmnp-z]{6})$/);
  return { code: code ? Number(code[1]) : 0, id: id ? id[1] : "", link: link ? link[1].toLowerCase() : "" };
}

// A row of shared_listings as js/market_words.js wants it.
const PAYS: Record<string, string> = { cash: "Cash", bank: "Bank Financing", inhouse: "In-House / Developer Financing", pagibig: "Pag-IBIG", developer: "Developer Terms" };
export function itemOf(row: Row): Row {
  const p = row.payload && typeof row.payload === "object" ? row.payload : {}, num = (v: unknown) => Number(v) > 0 ? Number(v) : 0, rent = row.offer_type === "rent", amount = num(rent ? row.rent : row.price);
  return {
    kind: "listing", key: row.id, title: String(row.title || "This property"), town: row.city || "", barangay: row.barangay || "", type: row.property_type, offer: rent ? "rent" : "sale", status: row.status, rfo: p.rfo,
    beds: num(row.bedrooms), baths: num(row.bathrooms), lot: num(row.lot_size_sqm), floor: num(row.floor_area_sqm), price: amount ? "₱" + Math.round(amount).toLocaleString("en-US") : "", code: row.code_no ? "SE-" + row.code_no : "",
    titleType: p.titleType, checked: p.officeChecked === true, pays: (Array.isArray(p.financing) ? p.financing : []).map((x: string) => PAYS[x] || "").filter(Boolean), turnover: p.turnoverDate || "", live: row.is_published === true,
    // For the rule about pre-selling, which reads the record as the office keeps it.
    raw: { status: row.status, rfo: p.rfo, developer: p.developer, city: row.city, address: row.address, barangay: row.barangay, licenseToSell: p.licenseToSell, licenseToSellUntil: p.licenseToSellUntil, adApprovalNo: p.adApprovalNo, turnoverDate: p.turnoverDate },
  };
}

export function chatHandler(deps: ChatDeps) {
  const W = deps.words, now = deps.now || Date.now, log = deps.log || (() => {});
  const say = (lang: string, en: string, tag: string) => lang === "en" ? en : tag;
  const names = new Map<string, string>();

  async function nameOf(psid: string): Promise<string> {
    if (names.has(psid)) return names.get(psid) || "";
    const r = await deps.graph("GET", `${encodeURIComponent(psid)}?fields=first_name,last_name`, null, 2500);
    const name = r.ok ? [r.data?.first_name, r.data?.last_name].filter(Boolean).join(" ").slice(0, 120) : ""; // needs a permission of its own; without it the chat has no name yet
    if (names.size > 500) names.clear();
    names.set(psid, name);
    return name;
  }
  async function find(text: string, ref: string): Promise<{ listing: Row | null; link: string }> {
    const a = readAbout(text, ref);
    let row = a.code ? await deps.listing({ code: a.code }) : null;
    if (!row && a.id) row = await deps.listing({ id: a.id });
    if (!row && a.link) { const l = await deps.rpc("share_link_open", { p_code: a.link, p_count: false }); if (l && l.kind === "listing") row = await deps.listing({ id: l.key }); }
    return { listing: row, link: a.link };
  }
  const linkOf = (row: Row) => `${deps.site}/listing/${encodeURIComponent(row.id)}`;
  // Pre-selling that may not be advertised yet: a person answers, the machine names no price.
  const mayTell = (row: Row) => row.is_published === true && !W.gaps(itemOf(row).raw, W.today(now())).length;
  const buttons = (lang: string) => BUTTONS.map(([id, en, tag]) => ({ content_type: "text", title: say(lang, en, tag), payload: "SE_" + id.toUpperCase() }));

  /* ---- The words ---- */
  function firstAnswer(row: Row | null, lang: string, kind: string, name: string): string {
    const hi = say(lang, `Hi${name ? " " + name.split(" ")[0] : ""}! This is an automatic answer from SEA ESTATES.`, `Hi${name ? " " + name.split(" ")[0] : ""}! Automatic na sagot po ito ng SEA ESTATES.`);
    const end = say(lang, "A person of our team reads this chat and answers you here. Want a call? Send your mobile number.", "Binabasa rin po ito ng team namin at sasagutin kayo dito. Gusto niyo ng tawag? I-send lang ang mobile number.");
    if (!row) return [hi, say(lang, `Which property is it about? Send its code, such as SE-101, or its link. All our homes: ${deps.site}/listings`, `Alin po sa mga property? I-send ang code nito, halimbawa SE-101, o ang link. Lahat ng listings: ${deps.site}/listings`), end].join("\n\n");
    if (!row.is_published) return [hi, say(lang, `${row.title} is not on our website any more. Tell us the town and your budget and we look for one like it.`, `Wala na po sa website namin ang ${row.title}. Sabihin lang ang bayan at budget at maghahanap kami ng katulad.`), end].join("\n\n");
    if (!mayTell(row)) return [hi, say(lang, `You asked about ${row.title}. Our broker answers this one in person.`, `Tungkol po ito sa ${row.title}. Ang broker namin mismo ang sasagot dito.`), end].join("\n\n");
    const a = answer(row, lang, "price"), more = kind && kind !== "price" ? answer(row, lang, kind) : "";
    return [hi, a, more, end].filter(Boolean).join("\n\n");
  }
  function answer(row: Row, lang: string, kind: string): string {
    const list = W.answers(itemOf(row), lang, kind === "price" ? linkOf(row) : "");
    return (list.find((x: Row) => x.id === kind) || {}).text || "";
  }

  /* ---- Sending ---- */
  async function send(page: string, to: Row, text: string, quick?: Row[]) {
    const body = text.slice(0, 1900);
    const r = await deps.graph("POST", `${encodeURIComponent(page)}/messages`, { recipient: to, messaging_type: "RESPONSE", message: { text: body, metadata: "se:auto", ...(quick ? { quick_replies: quick } : {}) } });
    if (!r.ok) log("answer not sent", `${r.error?.code}/${r.error?.sub}`);
    return { ...r, body };
  }
  async function auto(page: string, psid: string, text: string, lang: string, withButtons = true) {
    const r = await send(page, { id: psid }, text, withButtons ? buttons(lang) : undefined);
    if (r.ok) await deps.rpc("fb_out", { p: { page, psid, mid: String(r.data?.message_id || `a:${psid}:${now()}`), way: "auto", body: r.body } });
  }

  /* ---- One thing that happened ---- */
  // Gives back the work that may follow after Facebook has its answer: the message is saved by then.
  async function message(ev: Row, page: string, cfg: Row): Promise<(() => Promise<void>) | null> {
    const m = ev.message || {}, ref = String(ev.referral?.ref || m.referral?.ref || ev.postback?.referral?.ref || "").slice(0, 200);
    if (m.is_echo) {
      // Our own messages are written down when they are sent; the rest came from Facebook's inbox.
      if (String(m.metadata || "").startsWith("se:")) return null;
      await deps.rpc("fb_out", { p: { page, psid: String(ev.recipient?.id || ""), mid: String(m.mid || ""), at: ev.timestamp, way: "person", copy: "true", body: String(m.text || (m.attachments ? "[A picture or a file]" : "")) } });
      return null;
    }
    const psid = String(ev.sender?.id || "");
    if (!psid || psid === page) return null;
    if (!ev.message && !ev.postback) { // the chat was opened again through a link, and nothing is written yet
      const { listing } = ref ? await find("", ref) : { listing: null };
      if (listing) await deps.rpc("fb_about", { p_page: page, p_psid: psid, p_listing: listing.id });
      return null;
    }
    const payload = String(m.quick_reply?.payload || ev.postback?.payload || ""), text = String(m.text || ev.postback?.title || "").slice(0, 4000);
    if (!text && !m.attachments && !payload) return null; // a reaction or something new: nothing to answer
    const mid = String(m.mid || ev.postback?.mid || `${psid}:${ev.timestamp}`), [{ listing, link }, name] = await Promise.all([find(text, ref), nameOf(psid)]);
    const person = payload === "SE_PERSON" || PERSON.test(text), read = W.readChat(text);
    const saved = await deps.rpc("fb_in", { p: { page, psid, name, mid, at: ev.timestamp, kind: payload ? "button" : text ? "text" : "file", body: text || "[A picture or a file]", listing: listing?.id || "", phone: read.phone, person: String(person), link } });
    if (saved?.again || cfg.answers === false || !saved?.was) return null;
    return async () => {
      const lang = langOf(text), about = listing || (saved.listing ? await deps.listing({ id: saved.listing }) : null);
      if (person) return auto(page, psid, say(lang, "Thank you. A person of our team answers you here. If you want a call, send your mobile number.", "Salamat po. Tao mula sa team namin ang sasagot sa inyo dito. Kung gusto niyo ng tawag, i-send lang ang mobile number."), lang, false);
      const first = saved.lastAuto == null || Number(saved.lastAuto) > 86400, asked = payload.startsWith("SE_") ? payload.slice(3).toLowerCase() : kindOf(text);
      if (first) return auto(page, psid, firstAnswer(about, lang, asked, name), lang, !!about && mayTell(about));
      if (read.phone) return auto(page, psid, say(lang, `Thank you. We have your number, ${read.phone}. Which time of the day may we call?`, `Salamat po. Nakuha namin ang number niyo, ${read.phone}. Anong oras po kayo puwedeng tawagan?`), lang, false);
      if (about && mayTell(about) && asked) { const words = answer(about, lang, asked); if (words) return auto(page, psid, words, lang); }
      // Anything else waits for a person. A wrong answer is worse than a later one.
    };
  }

  async function comment(v: Row, page: string, cfg: Row): Promise<(() => Promise<void>) | null> {
    if (v.verb !== "add") return null;
    if (String(v.from?.id || "") === page) {
      // Our own post went out by itself at its hour: now its first comment, the link, can follow.
      if (v.item === "comment") return null;
      const live = v.post_id ? await deps.rpc("post_page_live", { p_post: String(v.post_id), p_photo: String(v.photo_id || "") }) : null;
      if (!live?.comment) return null;
      return async () => { const r = await deps.graph("POST", `${encodeURIComponent(String(v.post_id))}/comments`, { message: live.comment }); if (!r.ok) log("first comment not placed", String(r.error?.code)); };
    }
    if (v.item !== "comment" || !v.comment_id) return null;
    const text = String(v.message || ""), at = Number(v.created_time) || 0, who = String(v.from?.id || ""), name = String(v.from?.name || ""), { listing } = await find(text, "");
    const c = await deps.rpc("fb_comment", { p: { id: String(v.comment_id), post: String(v.post_id || ""), psid: who, name, body: text, at: at || undefined, listing: listing?.id || "" } });
    if (!c?.answer || !isQuestion(text) || (at && now() - at * 1000 > 6 * 86400000)) return null;
    return async () => {
      const row = listing || (c.listing ? await deps.listing({ id: c.listing }) : null), lang = langOf(text);
      const r = cfg.comments === false || cfg.answers === false ? null : await send(page, { comment_id: String(v.comment_id) }, firstAnswer(row, lang, kindOf(text), name));
      const psid = String(r?.data?.recipient_id || who);
      if (!psid) { await deps.rpc("fb_comment_done", { p_id: String(v.comment_id), p_chat: null, p_error: r?.error?.text || "Facebook did not say who asked" }); return; }
      // They asked in public: a customer either way, also when the private message was refused.
      const saved = await deps.rpc("fb_in", { p: { page, psid, name, mid: "c:" + v.comment_id, at: at ? at * 1000 : now(), kind: "comment", body: text, listing: row?.id || "", phone: W.readChat(text).phone, ad: c.ad || "" } });
      if (r?.ok) await deps.rpc("fb_out", { p: { page, psid, mid: String(r.data?.message_id || "a:" + v.comment_id), way: "auto", body: r.body } });
      await deps.rpc("fb_comment_done", { p_id: String(v.comment_id), p_chat: saved?.chat ?? null, p_error: r && !r.ok ? r.error?.text || "Not sent" : "" });
    };
  }

  // One entry of Facebook's call. Throws when something could not be saved, so Facebook sends it again.
  return async function entry(e: Row): Promise<Array<() => Promise<void>>> {
    const talk = [...(e.messaging || []), ...(e.standby || [])], feed = (e.changes || []).filter((c: Row) => c.field === "feed");
    if (!talk.length && !feed.length) return [];
    const cfg = await deps.rpc("fb_settings", {});
    if (!cfg?.on) return [];
    const page = String(e.id || ""), later: Array<() => Promise<void>> = [];
    for (const ev of talk) { const next = await message(ev, page, cfg); if (next) later.push(next); }
    for (const c of feed) { const next = await comment(c.value || {}, page, cfg); if (next) later.push(next); }
    return later;
  };
}

/* Shared links, counts and where a customer came from (supabase/functions/listing-api/market.ts), run in Node with a
 * pretend database. The rules in the database are tested in tests/db/test_market_and_chat.sql.
 *   node tests/market_api_node.js
 */
const fs = require("fs"), path = require("path");
const { stripTypeScriptTypes } = require("module");
const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const load = (p) => import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(read(p))).toString("base64"));
let bad = 0, n = 0;
const c = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !more ? "" : " — " + more)); };
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

(async () => {
  const { marketRoutes, CAME, TAPS } = await load("supabase/functions/listing-api/market.ts");
  const calls = []; let first = true;
  const LINKS = { abc234: { code: "abc234", kind: "listing", key: "L1", channel: "facebook-group", piece: "square", post: "ad-1", by: "u1", by_name: "Ana Cruz" } };
  const admin = {
    rpc: async (name, a) => {
      calls.push([name, a]);
      if (name === "share_link_open") return { data: LINKS[a.p_code] || null };
      if (name === "listing_gone") return { data: a.p_listing === "none" ? null : { id: a.p_listing, state: "sold", title: "Old house", code: "SE-101", similar: ["B", "A"] } };
      if (name === "listing_contact") { if (a.p_listing === "down") throw new Error("offline"); return { data: { name: "Broker Alpha" } }; }
      return { data: null };
    },
    from: () => ({ select: () => ({ in: async () => ({ data: [{ id: "A" }, { id: "B" }] }) }) }),
  };
  const f = marketRoutes({ HttpError, json: (body, status = 200) => ({ body, status }), parseBody: async (r) => r.b, callerAddress: () => "1.1.1.1", limit: async () => {}, firstToday: async () => first, PUBLIC_LISTING_COLUMNS: "id" });
  const run = async (p) => { try { return await p(); } catch (e) { return { status: e.status || 500, body: e.message }; } };
  const tap = (b) => run(() => f.recordTap({ b }, admin, "p"));

  let r = await run(() => f.openLink("ABC234", admin));
  c("a link opens in capitals too, and shows no name of the sharer", r.status === 200 && r.body.data.key === "L1" && !JSON.stringify(r.body).includes("Ana"), JSON.stringify(r.body));
  c("the preview of a link is not a visit", calls.filter((x) => x[0] === "share_link_open").every((x) => x[1].p_count === false));
  c("an unknown link is not found", (await run(() => f.openLink("zzzzzz", admin))).status === 404 && (await run(() => f.openLink("../x", admin))).status === 404);

  calls.length = 0;
  r = await tap({ place: "listing:L1", kind: "open", came: "facebook", link: "abc234" });
  c("opening a page counts a visit of the link and one tap", r.status === 202 && calls[0][1].p_count === true && calls[1][0] === "page_tap" && calls[1][1].p_link === "abc234" && calls[1][1].p_came === "facebook", JSON.stringify(calls));
  calls.length = 0;
  await tap({ place: "listing:L1", kind: "call", came: "<b>", link: "nolink" });
  c("a call is no visit; an odd source is \"other\", an odd link is left out", calls[0][0] === "page_tap" && calls[0][1].p_came === "other" && calls[0][1].p_link === "", JSON.stringify(calls));
  first = false; calls.length = 0; await tap({ place: "home", kind: "open" });
  c("the second time in a day counts nothing", calls.length === 0); first = true;
  c("odd places and kinds are refused", (await tap({ place: "x'; drop", kind: "open" })).status === 400 && (await tap({ place: "home", kind: "steal" })).status === 400);

  let came = await f.cameFrom(admin, { from: "facebook", link: "abc234" });
  c("a customer remembers the post, who shared it and which picture", came.line === "Came from a Facebook group, shared by Ana Cruz, square picture." && came.payload.adId === "ad-1" && came.payload.cameFrom.by === "u1", JSON.stringify(came));
  came = await f.cameFrom(admin, { from: "facebook" });
  c("from Facebook without a link", came.line === "Came from Facebook." && !came.payload.adId, JSON.stringify(came));
  c("nothing known leaves nothing", !(await f.cameFrom(admin, { from: "other" })).line && !(await f.cameFrom(admin, null)).line && !(await f.cameFrom(admin, { from: "constructor", link: "zz" })).line);
  came = await f.cameFrom(admin, { from: "google", campaign: "lots <script>" });
  c("a campaign name is plain text", came.payload.cameFrom.campaign === "lots script", JSON.stringify(came));

  r = await run(() => f.similar("L1", admin));
  c("similar homes keep the order of the database", r.body.data.state === "sold" && r.body.data.similar.map((x) => x.id).join() === "B,A", JSON.stringify(r.body));
  c("a listing nobody knew is not found", (await run(() => f.similar("none", admin))).status === 404);
  c("no answer about the broker leaves the office on the buttons", (await f.contactOf(admin, "down", "")) === null && (await f.contactOf(admin, "L1", "")).name === "Broker Alpha");

  // The page, the back office and the function use the same words for the same things.
  const page = read("js/came.js");
  const sent = [...page.matchAll(/\["([a-z-]+)", \//g)].map((m) => m[1]);
  c("every source the website sends is known here", sent.length > 5 && sent.every((k) => CAME[k]), sent.filter((k) => !CAME[k]).join());
  const { CHANNELS } = require("../js/market_words.js");
  c("so is every place of the Market page", CHANNELS.length > 6 && CHANNELS.every((x) => CAME[x.id]), CHANNELS.filter((x) => !CAME[x.id]).map((x) => x.id).join());
  const sql = read("supabase/migrations/0034_market_and_chat.sql");
  c("the database counts the same taps", [...TAPS].every((k) => sql.includes("'" + k + "'")));
  const idx = read("supabase/functions/listing-api/index.ts") + read("supabase/functions/listing-api/agents.ts");
  c("all three forms keep where the customer came from", (idx.match(/await cameFrom\(admin, body\.came\)/g) || []).length === 3 && (idx.match(/\.\.\.came\.payload/g) || []).length === 3);
  console.log(bad ? bad + "/" + n + " FAILED" : "ALL GREEN (" + n + " checks)");
  process.exit(bad ? 1 : 0);
})();

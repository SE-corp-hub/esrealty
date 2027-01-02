/* The company's Facebook Page: chats and comments (supabase/functions/fb-leads/chat.ts) and what staff send
 * (supabase/functions/fb-page/handler.ts), run in Node with a pretend database and a pretend Facebook. The rules in the
 * database are tested in tests/db/test_market_and_chat.sql. Node 22.18+ loads the .ts files directly.
 *   node tests/fb_chat_node.js
 */
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
const F = (p) => pathToFileURL(path.join(__dirname, "../supabase/functions", p)).href, W = require("../js/market_words.js");
let bad = 0, n = 0;
const c = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || more === undefined ? "" : " — " + JSON.stringify(more))); };
const PAGE = "900", NOW = Date.parse("2026-12-31T04:00:00Z");
const HOME = { id: "L1", title: "House in Marawoy", offer_type: "sale", property_type: "house-and-lot", status: "available", price: 3500000, city: "Lipa City", barangay: "Marawoy", bedrooms: 3, bathrooms: 2, floor_area_sqm: 120, lot_size_sqm: 150, is_published: true, code_no: 101, payload: { titleType: "tct", financing: ["cash", "pagibig"], ownerPhone: "0999 888 7777" } };
const PRE = { ...HOME, id: "L2", title: "Tower One", status: "pre-selling", code_no: 102, payload: {} }, OFF = { ...HOME, id: "L3", title: "Old house", is_published: false, code_no: 103 };

(async () => {
  const { chatHandler, isQuestion, readAbout, langOf, kindOf, BUTTONS } = await import(F("fb-leads/chat.ts")), { makeHandler, FIELDS } = await import(F("fb-page/handler.ts")), { makeGraph, explain } = await import(F("_shared/facebook.ts"));

  // 1. Reading what people write.
  c("questions under a post are told from cheers", ["HM po", "How much?", "Available pa ba", "pm sent", "SE-101", "location?", "Pag-IBIG ok?"].every(isQuestion) && !["Congrats!", "Ana Cruz", "nice", "❤️", "@Maria"].some(isQuestion));
  c("a property is found from its code, its address, a short link and Facebook's ref", readAbout("about se 101 po").code === 101 && readAbout("https://x.test/listing/L-7?x=1").id === "L-7" && readAbout("https://x.test/s/abc234").link === "abc234" && readAbout("", "SE-101_abc234").code === 101 && readAbout("", "SE-101_abc234").link === "abc234" && !readAbout("I have 101 questions").code);
  c("Filipino gets Taglish, English gets English", langOf("Magkano po?") === "tag" && langOf("How much is it?") === "en" && langOf("hm") === "tag");
  c("what they ask about is recognised", ["how much", "Pag-IBIG accepted?", "clean title?", "can I visit on Saturday", "where is it"].map(kindOf).join() === "price,payment,papers,viewing,place" && kindOf("good morning") === "");

  // 2. The pretend world.
  const world = (o = {}) => {
    const w = { rpc: [], sent: [], chat: { was: true, auto: true, lastAuto: null, listing: "" } };
    const graph = async (method, p, body) => { if (method === "POST") w.sent.push([p, body]); if (o.graph) { const g = o.graph(method, p, body); if (g) return g; } return /fields=first_name/.test(p) ? { ok: true, data: { first_name: "Dina", last_name: "Reyes" } } : { ok: true, data: { message_id: "out" + w.sent.length, recipient_id: body && body.recipient && body.recipient.comment_id ? "u9" : undefined } }; };
    const rpc = async (name, a) => {
      w.rpc.push([name, a.p || a]);
      if (o.fail === name) throw new Error(name + " is down");
      if (name === "fb_settings") return { on: true, answers: true, comments: true, ...(o.cfg || {}) };
      if (name === "fb_in") return { chat: 1, lead: "ld", ...w.chat, listing: a.p.listing || w.chat.listing };
      if (name === "fb_comment") return { new: true, answer: true, listing: "L1", ad: "p1", ...(o.comment || {}) };
      if (name === "share_link_open") return a.p_code === "abc234" ? { kind: "listing", key: "L1" } : null;
      if (name === "post_page_live") return a.p_post === "900_5" ? { id: "p1", comment: "Photos: https://x.test/s/abc234" } : null;
      return {};
    };
    const entry = chatHandler({ rpc, graph, words: W, site: "https://x.test", now: () => NOW, listing: async (f) => [HOME, PRE, OFF].find((l) => l.id === f.id || l.code_no === f.code) || null });
    w.run = async (e) => { const jobs = await entry({ id: PAGE, ...e }); for (const j of jobs) await j(); return jobs.length; };
    w.say = (text, more = {}) => w.run({ messaging: [{ sender: { id: "u1" }, recipient: { id: PAGE }, timestamp: NOW, message: { mid: "m1", text, ...more } }] });
    w.words = (i = 0) => (w.sent[i] || [0, { message: {} }])[1].message.text || "";
    w.args = (name) => (w.rpc.find((x) => x[0] === name) || [])[1];
    return w;
  };

  // 3. A chat.
  let w = world(); await w.say("Hi, I am asking about SE-101. https://x.test/listing/L1");
  c("a chat is saved with the property and the name", w.args("fb_in").listing === "L1" && w.args("fb_in").name === "Dina Reyes" && w.args("fb_in").page === PAGE);
  c("the first answer says it is automatic, in their language, with the price, the link and a person coming", /automatic answer/i.test(w.words()) && /₱3,500,000/.test(w.words()) && /https:\/\/x\.test\/listing\/L1/.test(w.words()) && /A person of our team/.test(w.words()) && /^Hi Dina!/.test(w.words()), w.words());
  c("nothing the owner told us in private is in it", !/0999|ownerPhone/.test(JSON.stringify(w.sent)));
  c("it asks for no money", !/send (?:the )?(?:money|payment)|gcash|deposit now/i.test(w.words()));
  c("buttons fit Messenger: at most 13, each at most 20 letters, one for a person", w.sent[0][1].message.quick_replies.length <= 13 && BUTTONS.every((b) => b[1].length <= 20 && b[2].length <= 20) && w.sent[0][1].message.quick_replies.some((q) => q.payload === "SE_PERSON"));
  c("our answer is written down as the machine's", w.args("fb_out").way === "auto" && w.sent[0][1].message.metadata === "se:auto" && w.sent[0][1].messaging_type === "RESPONSE");
  w = world(); await w.say("Magkano po ito SE-101?"); c("Taglish for a Filipino question", /Automatic na sagot/.test(w.words()) && /Ang price po ay/.test(w.words()), w.words());
  w = world(); await w.say("Hello"); c("no property named: it asks which one, without inventing one", /Which property/.test(w.words()) && !/₱/.test(w.words()) && !w.sent[0][1].message.quick_replies);
  w = world(); await w.say("SE-102 how much?"); c("pre-selling that may not be advertised: no price from the machine", /broker answers this one/.test(w.words()) && !/₱/.test(w.words()), w.words());
  w = world(); await w.say("SE-103 how much?"); c("a home that is off the website: no price, something like it", /not on our website any more/.test(w.words()) && !/₱/.test(w.words()));
  w = world(); await w.say("SE-101 is the title clean?"); c("the first answer also answers what they asked", /Transfer Certificate of Title/.test(w.words()) && /₱3,500,000/.test(w.words()));

  // 4. The chat goes on.
  const later = async (text, more, chat) => { const x = world(); Object.assign(x.chat, { lastAuto: 60, listing: "L1" }, chat); await x.say(text, more); return x; };
  w = await later("", { text: "The papers", quick_reply: { payload: "SE_PAPERS" } }); c("a button gives its answer and nothing more", /Transfer Certificate/.test(w.words()) && !/automatic answer/i.test(w.words()) && w.sent.length === 1);
  w = await later("Is the roof new?"); c("a question the listing cannot answer waits for a person", w.sent.length === 0);
  w = await later("my number is 0917 222 3333"); c("a mobile number is saved and confirmed", w.args("fb_in").phone === "0917 222 3333" && /0917 222 3333/.test(w.words()));
  w = await later("Can I talk to an agent"); c("asking for a person stops the machine", w.args("fb_in").person === "true" && /A person of our team answers you/.test(w.words()));
  w = await later("How much?", {}, { was: false, auto: false }); c("after a person answered, the machine is silent", w.sent.length === 0 && !!w.args("fb_in"));
  w = await later("How much?", {}, { again: true }); c("Facebook sent it twice: one answer", w.sent.length === 0);
  w = await later("How much?", {}, { lastAuto: 90000 }); c("a day later it says again that it is automatic", /automatic answer/i.test(w.words()));
  w = world({ cfg: { answers: false } }); await w.say("SE-101?"); c("answers switched off: saved, not answered", !!w.args("fb_in") && w.sent.length === 0);
  w = world({ cfg: { on: false } }); await w.say("SE-101?"); c("the Page switched off: nothing is kept", w.rpc.length === 1 && w.sent.length === 0);
  w = world(); await w.run({ messaging: [{ sender: { id: PAGE }, recipient: { id: "u1" }, timestamp: NOW, message: { mid: "e1", is_echo: true, text: "Good day" } }, { sender: { id: PAGE }, recipient: { id: "u1" }, timestamp: NOW, message: { mid: "e2", is_echo: true, metadata: "se:auto", text: "x" } }] });
  c("an answer from Facebook's inbox is written down, our own is not twice", w.rpc.filter((x) => x[0] === "fb_out").length === 1 && w.args("fb_out").way === "person" && w.args("fb_out").psid === "u1" && w.args("fb_out").copy === "true");
  w = world(); await w.run({ messaging: [{ sender: { id: "u1" }, recipient: { id: PAGE }, timestamp: NOW, referral: { ref: "SE-101", source: "SHORTLINK", type: "OPEN_THREAD" } }] });
  c("coming back through a link only notes the property", w.args("fb_about").p_listing === "L1" && !w.args("fb_in") && w.sent.length === 0);
  w = world(); await w.run({ messaging: [{ sender: { id: "u1" }, recipient: { id: PAGE }, timestamp: NOW, message: { mid: "p", attachments: [{ type: "image" }] } }, { sender: { id: "u1" }, recipient: { id: PAGE }, timestamp: NOW, reaction: { emoji: "x" } }] });
  c("a photo is a message, a reaction is not a new one", w.rpc.filter((x) => x[0] === "fb_in").length === 1 && /picture/.test(w.args("fb_in").body));
  w = world({ fail: "fb_in" }); c("when saving fails Facebook has to send it again", await w.say("SE-101").then(() => false, () => w.sent.length === 0));

  // 5. A question under a post.
  const under = (o, v) => { const x = world(o); return x.run({ changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "900_5_7", post_id: "900_5", from: { id: "u9", name: "Fe Santos" }, message: "HM po?", created_time: NOW / 1000 - 60, ...v } }] }).then(() => x); };
  w = await under(); c("a question under a post gets one private message about the post's property", w.sent.length === 1 && w.sent[0][1].recipient.comment_id === "900_5_7" && /₱3,500,000/.test(w.words()));
  c("they become a customer, tied to the post that brought them", w.args("fb_in").kind === "comment" && w.args("fb_in").ad === "p1" && w.args("fb_in").psid === "u9" && w.args("fb_comment_done").p_error === "");
  w = await under({}, { message: "Congrats!" }); c("cheers get no message and make no customer", w.sent.length === 0 && !w.args("fb_in") && !!w.args("fb_comment"));
  w = await under({ comment: { answer: false } }); c("only one a person a post", w.sent.length === 0);
  w = await under({}, { created_time: NOW / 1000 - 8 * 86400 }); c("an old comment is left alone", w.sent.length === 0);
  w = await under({}, { from: { id: PAGE } }); c("our own comment is not a customer", w.rpc.length === 1 && w.sent.length === 0);
  w = await under({}, { verb: "remove" }); c("a deleted comment does nothing", w.rpc.length === 1);
  w = await under({ graph: (m, p) => m === "POST" ? { ok: false, data: null, error: { code: 10, sub: 0, text: "not allowed" } } : null }); c("Facebook refused the private message: still a customer, with the reason", !!w.args("fb_in") && !w.args("fb_out") && w.args("fb_comment_done").p_error === "not allowed");
  w = await under({ cfg: { comments: false } }); c("private messages switched off: the customer is still saved", w.sent.length === 0 && !!w.args("fb_in"));
  w = await under({}, { item: "photo", photo_id: "77", comment_id: undefined, from: { id: PAGE } }); c("a post that went out by itself gets its first comment", w.sent.length === 1 && w.sent[0][0] === "900_5/comments" && /s\/abc234/.test(w.sent[0][1].message));

  // 6. What staff send.
  const staff = (o = {}) => {
    const s = { rpc: [], graph: [] };
    const roles = { office: "super-admin", ana: "agent", buyer: "buyer" };
    const admin = {
      auth: { getUser: async (t) => roles[t] ? { data: { user: { id: t } } } : { error: { message: "bad" }, data: {} } },
      from: () => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: { id, role: roles[id], registration_status: "approved" } }) }) }) }),
      rpc: async (name, a) => { s.rpc.push([name, a.p || a]); return { data: name === "fb_settings" ? { on: o.on !== false } : name === "chat_rights" ? (o.rights === undefined ? { page: PAGE, psid: "u1", chat: 1, hours: 2 } : o.rights) : name === "post_page_take" ? (o.take || { id: "p1", words: "For sale", comment: "Photos: link" }) : null, error: null }; },
    };
    const graph = async (method, p, body) => { s.graph.push([method, p, body]); const g = o.graph && o.graph(method, p, body); return g || { ok: true, data: /^me/.test(p) ? { id: PAGE, name: "SEA ESTATES" } : /photos$/.test(p) ? { id: "77", post_id: "900_77" } : /subscribed_apps/.test(p) ? { data: [{ subscribed_fields: ["messages", "feed"] }] } : { message_id: "m9" } }; };
    const env = (k) => ({ META_PAGE_TOKEN: o.token === false ? "" : "secret-key-1", META_APP_SECRET: "secret-key-2", SUPABASE_URL: "http://x", SUPABASE_SERVICE_ROLE_KEY: "k" })[k];
    const h = makeHandler({ createClient: () => admin, env, graph, now: () => NOW });
    s.ask = async (what, body, who = "office") => { const r = await h(new Request("https://f.test/fb-page/" + what, { method: "POST", headers: who ? { authorization: "Bearer " + who } : {}, body: JSON.stringify(body || {}) })); return { status: r.status, ...(await r.json()) }; };
    s.args = (name) => (s.rpc.find((x) => x[0] === name) || [])[1];
    return s;
  };
  let s = staff(); c("a visitor and a buyer are refused", (await s.ask("send", { lead: "x", text: "hi" }, "")).status === 401 && (await s.ask("send", { lead: "x", text: "hi" }, "buyer")).status === 403 && !s.graph.length);
  c("only the office sees how the Page is linked", (await s.ask("status", {}, "ana")).status === 403 && (await s.ask("link", {}, "ana")).status === 403);
  let r = await s.ask("status"); c("the state names what is missing and never shows a key", r.page.name === "SEA ESTATES" && r.keys.verify === false && r.missing.includes("messaging_postbacks") && !r.missing.includes("messages") && !/secret-key/.test(JSON.stringify(r)), r);
  c("without a key it says so and does not call Facebook", await (async () => { const x = staff({ token: false }), a = await x.ask("status"); return a.page === null && a.keys.page === false && !x.graph.length; })());
  s = staff(); await s.ask("link"); c("linking asks for exactly what we use", s.graph.some((g) => g[0] === "POST" && g[1] === PAGE + "/subscribed_apps" && g[2].subscribed_fields === FIELDS.join(",")));
  s = staff(); r = await s.ask("send", { lead: "ld", text: "Hi Dina" }, "ana");
  c("an answer goes out and is written down with its author", r.ok && s.graph[0][2].messaging_type === "RESPONSE" && s.args("fb_out").way === "person" && s.args("fb_out").by === "ana" && s.args("fb_out").mid === "m9");
  s = staff({ rights: null }); c("somebody else's customer cannot be answered", (await s.ask("send", { lead: "ld", text: "Hi" }, "ana")).status === 403 && !s.graph.length);
  s = staff({ rights: { page: PAGE, psid: "u1", chat: 1, hours: 30 } }); await s.ask("send", { lead: "ld", text: "Hi" }, "ana"); c("after 24 hours it goes as a person's answer", s.graph[0][2].tag === "HUMAN_AGENT" && s.graph[0][2].messaging_type === "MESSAGE_TAG");
  s = staff({ rights: { page: PAGE, psid: "u1", chat: 1, hours: 30 }, graph: (m, p) => /messages$/.test(p) ? { ok: false, error: { code: 10, sub: 0, text: "x" } } : null }); r = await s.ask("send", { lead: "ld", text: "Hi" }, "ana"); c("refused by Facebook: it says why and where to answer, and writes nothing down", r.status === 409 && /24 hours/.test(r.error) && /Meta Business Suite/.test(r.error) && !s.args("fb_out"));
  s = staff({ rights: { page: PAGE, psid: "u1", chat: 1, hours: 200 } }); r = await s.ask("send", { lead: "ld", text: "Hi" }, "ana"); c("after 7 days: call them", /Call them/.test(r.error) && !s.graph.length);
  s = staff({ on: false }); c("switched off: nothing is sent or posted", (await s.ask("send", { lead: "l", text: "x" })).status === 409 && (await s.ask("post", { id: "p1" })).status === 409 && !s.graph.length);

  const picture = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 1)]).toString("base64");
  s = staff(); r = await s.ask("post", { id: "p1", picture }); let form = s.graph.find((g) => /photos$/.test(g[1]))[2];
  c("a post goes up as a photo with its words, then the link as first comment", r.ok && form.get("caption") === "For sale" && form.get("source").size === 404 && !form.get("published") && s.graph.some((g) => g[1] === "900_77/comments" && g[2].message === "Photos: link") && s.args("post_page_done").p_state === "posted" && s.args("post_page_done").p_page_post === "900_77");
  s = staff(); r = await s.ask("post", { id: "p1", picture, at: new Date(NOW + 86400000).toISOString() }); form = s.graph.find((g) => /photos$/.test(g[1]))[2];
  c("a post for tomorrow waits at Facebook, without its comment yet", r.ok && form.get("published") === "false" && form.get("scheduled_publish_time") === String(NOW / 1000 + 86400) && !s.graph.some((g) => /comments$/.test(g[1])) && s.args("post_page_done").p_state === "scheduled");
  s = staff(); c("an hour that is too soon, or a broken picture, is refused before anything is taken", (await s.ask("post", { id: "p1", picture, at: new Date(NOW + 60000).toISOString() })).status === 400 && (await s.ask("post", { id: "p1", picture: "AAAA" })).status === 400 && !s.args("post_page_take"));
  s = staff({ take: { error: "Say yes to the words first." } }); c("the database's no is passed on", (await s.ask("post", { id: "p1", picture })).error === "Say yes to the words first." && !s.graph.some((g) => /photos/.test(g[1])));
  s = staff({ graph: (m, p) => /photos$/.test(p) ? { ok: false, error: { code: 190, sub: 0, text: "expired" } } : null }); r = await s.ask("post", { id: "p1", picture }); c("Facebook's no is written on the post, in words staff can act on", r.status === 409 && s.args("post_page_done").p_state === "failed" && /new key/.test(s.args("post_page_done").p_error));

  // 7. The key.
  let seen; const g = makeGraph({ fetch: async (url, o) => { seen = [url, o]; return new Response(JSON.stringify({ error: { code: 190, message: "x" } }), { status: 400 }); }, token: "secret-key-1" });
  const e = await g("GET", "me?fields=id"); c("the key travels in a header, never in the address", !/secret-key/.test(seen[0]) && seen[1].headers.Authorization === "Bearer secret-key-1" && !e.ok && /key/.test(explain(e.error)));
  c("without a key nothing is called", (await makeGraph({ fetch: async () => { throw new Error("called"); }, token: "" })("GET", "me")).error.text === "The Page is not linked yet.");
  const index = fs.readFileSync(path.join(__dirname, "../supabase/functions/fb-leads/index.ts"), "utf8");
  c("Facebook's signature is checked before anything is read, and lead forms still work", index.indexOf("verifySignature(raw, signature)") < index.indexOf("chatHandler({") && index.indexOf("chatHandler({") < index.indexOf('change.field !== "leadgen"'));

  console.log(bad ? bad + " FAILED of " + n : "ALL GREEN (" + n + " checks)");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });

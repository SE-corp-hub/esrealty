/* bookings-sync: reading the booking apps' calendars and giving ours back
 * (supabase/functions/bookings-sync). The real files run against made-up calendars, a pretend database and a
 * pretend internet. What the database does with a reading is proved in tests/db/test_bookings.sql.
 * Node 22.18+ loads the .ts files directly (type stripping). */
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
const ROOT = path.join(__dirname, ".."), F = p => path.join(ROOT, "supabase/functions/bookings-sync", p), L = p => fs.readFileSync(path.join(ROOT, p), "utf8");
let bad = 0, n = 0;
const c = (name, ok, detail) => { n++; if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + name + (ok || detail === undefined ? "" : " :: " + JSON.stringify(detail))); };
const cal = (...e) => ["BEGIN:VCALENDAR", "PRODID:x", "VERSION:2.0", ...e.flatMap(x => ["BEGIN:VEVENT", ...x, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n") + "\r\n";
const short = r => r.ok ? r.events.map(e => [e.kind, e.d1, e.d2, e.ref, e.note].filter(Boolean).join(" ")) : r.error;

(async () => {
  const I = await import(pathToFileURL(F("ics.ts")).href), H = await import(pathToFileURL(F("handler.ts")).href);

  // Reading ------------------------------------------------------------------------------------
  const airbnb = cal(
    ["DTEND;VALUE=DATE:20270108", "DTSTART;VALUE=DATE:20270105", "UID:1418fb94e984-aa@airbnb.com", "DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/det", " ails/HMABCD1234\\nPhone Number (Last 4 Digits): 5678", "SUMMARY:Reserved"],
    ["DTEND;VALUE=DATE:20270201", "DTSTART;VALUE=DATE:20270120", "UID:7f662ec65913-bb@airbnb.com", "SUMMARY:Airbnb (Not available)"]);
  c("Airbnb: a booking with its number, and closed days apart", JSON.stringify(short(I.readCalendar(airbnb, "airbnb"))) === JSON.stringify(["guest 2027-01-05 2027-01-08 HMABCD1234 Phone ends in 5678", "block 2027-01-20 2027-02-01"]), short(I.readCalendar(airbnb, "airbnb")));
  const same = cal(["DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270108", "UID:abc@booking.com", "SUMMARY:CLOSED - Not available"]);
  c("Booking.com: the words do not say which it is", short(I.readCalendar(same, "booking"))[0] === "busy 2027-01-05 2027-01-08");
  c("Vrbo: the guest's name comes along", short(I.readCalendar(cal(["DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106", "UID:v1", "SUMMARY:Reserved - Ana Reyes"], ["DTSTART;VALUE=DATE:20270110", "DTEND;VALUE=DATE:20270111", "UID:v2", "SUMMARY:Blocked"]), "vrbo")).join() === "guest 2027-01-05 2027-01-06 Ana Reyes,block 2027-01-10 2027-01-11");
  c("a time in UTC becomes the Philippine day", short(I.readCalendar(cal(["DTSTART:20270104T160000Z", "DTEND:20270106T030000Z", "UID:g1", "SUMMARY:x"]), "other"))[0] === "busy 2027-01-05 2027-01-06");
  c("a time at the place keeps its day", short(I.readCalendar(cal(["DTSTART;TZID=Asia/Manila:20270105T140000", "DTEND;TZID=\"Asia/Manila\":20270107T110000", "UID:g2", "SUMMARY:x"]), "other"))[0] === "busy 2027-01-05 2027-01-07");
  c("one night when the end is missing or the same day", short(I.readCalendar(cal(["DTSTART;VALUE=DATE:20270105", "UID:a"], ["DTSTART;VALUE=DATE:20270109", "DTEND;VALUE=DATE:20270109", "UID:b"], ["DTSTART;VALUE=DATE:20270112", "DURATION:P3D", "UID:c"]), "agoda")).join() === "busy 2027-01-05 2027-01-06,busy 2027-01-09 2027-01-10,busy 2027-01-12 2027-01-15");
  c("a cancelled event is left out, an alarm inside one changes nothing", short(I.readCalendar(cal(["DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106", "UID:a", "STATUS:CANCELLED"], ["DTSTART;VALUE=DATE:20270107", "BEGIN:VALARM", "DURATION:P9D", "END:VALARM", "DTEND;VALUE=DATE:20270108", "UID:b"]), "agoda")).join() === "busy 2027-01-07 2027-01-08");
  c("an impossible day is left out", I.readCalendar(cal(["DTSTART;VALUE=DATE:20270231", "DTEND;VALUE=DATE:20270302", "UID:a"]), "agoda").events.length === 0);
  c("no number: the dates stand in for it", I.readCalendar(cal(["DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106"]), "agoda").events[0].uid === "2027-01-05/2027-01-06");
  c("a sign-in page is not an empty calendar", I.readCalendar("<!doctype html><title>Sign in</title>", "airbnb").ok === false);
  c("half a calendar is not a calendar", I.readCalendar(airbnb.slice(0, 300), "airbnb").ok === false);
  c("an empty calendar is a calendar", I.readCalendar(cal(), "airbnb").ok === true);
  const t0 = Date.now(); I.readCalendar(cal(["DTSTART" + ";x=\"y\"".repeat(20000) + "z", "UID:a"]), "agoda");
  c("a hostile line does not hold it up", Date.now() - t0 < 500, Date.now() - t0);

  // Writing ------------------------------------------------------------------------------------
  const ours = I.writeCalendar([{ uid: "s-1", d1: "2027-01-05", d2: "2027-01-08" }], new Date("2027-01-01T00:00:00Z"));
  c("our calendar reads back as the same nights", short(I.readCalendar(ours, "airbnb"))[0] === "block 2027-01-05 2027-01-08", ours);
  c("our calendar names nobody", /SUMMARY:Not available/.test(ours) && !/SEA ESTATES|guest/i.test(ours) && /\r\n/.test(ours));
  c("with nothing taken it still holds one old night, as the format asks", (I.writeCalendar([], new Date()).match(/BEGIN:VEVENT/g) || []).length === 1 && /20200101/.test(I.writeCalendar([], new Date())));

  // Addresses ----------------------------------------------------------------------------------
  const yes = ["https://www.airbnb.com/calendar/ical/1.ics?s=a", "https://www.airbnb.com.ph/calendar/ical/1.ics", "https://ical.booking.com/v1/export?t=a", "https://calendar.google.com/calendar/ical/x/basic.ics"];
  const no = ["http://www.airbnb.com/1", "https://airbnb.com.evil.example/1", "https://evilairbnb.com/1", "https://a@www.airbnb.com/1", "https://www.airbnb.com:8443/1", "https://127.0.0.1/1", "https://metadata.google.internal/", "https://www.google.com/x", "file:///etc/passwd", "nonsense"];
  c("only the booking apps are read", yes.every(I.mayRead) && !no.some(I.mayRead), [yes.filter(u => !I.mayRead(u)), no.filter(I.mayRead)]);
  const sql = L("supabase/migrations/0030_bookings.sql"), inSql = {};
  for (const m of sql.matchAll(/'([a-z]+)', '(\[[^\]]*\])'::jsonb/g)) inSql[m[1]] = JSON.parse(m[2]);
  c("the database and the reader keep the same list", JSON.stringify(inSql) === JSON.stringify(I.HOSTS), inSql);

  const net = map => { const asked = []; const f = async u => { asked.push(u); const r = map[u]; if (!r) throw new Error("no answer"); return new Response(r.body === undefined ? null : r.body, { status: r.status || 200, headers: r.to ? { location: r.to } : {} }); }; f.asked = asked; return f; };
  const A = "https://www.airbnb.com/1.ics", B = "https://www.airbnb.com.ph/1.ics";
  c("a move to another address of the app is followed", (await H.fetchCalendar(net({ [A]: { status: 302, to: B }, [B]: { body: "ok" } }), A)).text === "ok");
  const away = net({ [A]: { status: 302, to: "https://10.0.0.1/secret" }, "https://10.0.0.1/secret": { body: "x" } });
  c("a move elsewhere is not", /do not read/.test((await H.fetchCalendar(away, A)).error) && away.asked.length === 1, away.asked);
  c("going round in circles ends", /elsewhere/.test((await H.fetchCalendar(net({ [A]: { status: 302, to: A } }), A)).error));
  c("a dead link says so", /not valid any more/.test((await H.fetchCalendar(net({ [A]: { status: 404, body: "" } }), A)).error));
  c("no answer says so", /did not answer/.test((await H.fetchCalendar(net({}), A)).error));
  c("a huge answer is cut off", /too large/.test((await H.fetchCalendar(net({ [A]: { body: "x".repeat(1100000) } }), A)).error));

  // The two ends -------------------------------------------------------------------------------
  const token = "a".repeat(64);
  const world = (o = {}) => {
    const calls = [], log = [];
    let left = (o.links || []).slice();
    const rpc = who => async (fn, a) => {
      calls.push([who, fn, a]);
      if (fn === "bookings_ics") return o.icsError ? { error: { message: "down" } } : { data: a.p_token === token ? [{ uid: "s", d1: "2027-01-05", d2: "2027-01-06" }] : null };
      if (fn === "booking_timer_ok") return { data: a.p_key === "right" };
      if (fn === "booking_links_ask") return who.indexOf("Bearer good") > 0 ? { data: (o.mine || []).slice() } : { error: { code: "42501" } };
      if (fn === "booking_links_claim") { const got = left.filter(l => !a.p_ids || a.p_ids.indexOf(l.id) >= 0).slice(0, a.p_limit); left = left.filter(l => got.indexOf(l) < 0); return { data: got }; }
      if (fn === "booking_client") return o.client ? o.client(a.p_do, a.p, a.p_token) : { error: { message: "down" } };
      if (fn === "bookings_take") return o.takeError ? { error: { message: "no" } } : { data: { new: (a.p_events || []).length } };
      return { error: { message: "unknown " + fn } };
    };
    const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon" };
    const old = console.error; console.error = (...x) => log.push(x.join(" "));
    const h = H.makeHandler({ createClient: (u, key, opt) => ({ rpc: rpc(key + " " + ((opt.global.headers || {}).Authorization || "")) }), env: k => o.bare ? undefined : env[k], fetch: o.net || net({}) });
    return { calls, log, go: async (m, p, headers, body) => { const r = await h(new Request("https://x.supabase.co/bookings-sync" + p, { method: m, headers, body })); console.error = old; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { s: r.status, t, j, type: r.headers.get("content-type") }; } };
  };
  let w = world(), r = await w.go("GET", "/ics/" + token + ".ics");
  c("our calendar is given to whoever has the address", r.s === 200 && /^text\/calendar/.test(r.type) && /20270105/.test(r.t), r);
  r = await world().go("HEAD", "/ics/" + token + ".ics"); c("an app that only knocks gets an answer", r.s === 200 && r.t === "");
  r = await world().go("GET", "/ics/" + "b".repeat(64) + ".ics"); c("a wrong address gives nothing", r.s === 404);
  w = world(); r = await w.go("GET", "/ics/x' or 1=1.ics"); c("a strange address never reaches the database", r.s === 404 && w.calls.length === 0);
  r = await world({ icsError: true }).go("GET", "/ics/" + token + ".ics"); c("a fault of ours is never an empty calendar", r.s === 503 && !/VCALENDAR/.test(r.t));
  const links = [{ id: "l1", source: "airbnb", url: A }, { id: "l2", source: "booking", url: "https://ical.booking.com/1" }];
  w = world({ links, net: net({ [A]: { body: airbnb } }) }); r = await w.go("POST", "/sync", { "x-bookings-key": "right" });
  const takes = w.calls.filter(x => x[1] === "bookings_take").map(x => x[2]);
  c("the timer reads all that is due; one dead link does not stop the other", r.s === 200 && r.j.read === 2 && r.j.failed === 1 && takes.find(t => t.p_link === "l1").p_ok === true && takes.find(t => t.p_link === "l2").p_ok === false, r);
  c("a failed reading sends no events", takes.find(t => t.p_link === "l2").p_events === null);
  c("no address reaches the answer or the log", !/airbnb\.com|booking\.com/.test(r.t + w.log.join()));
  r = await world({ links }).go("POST", "/sync", { "x-bookings-key": "wrong" }); c("a wrong key is refused", r.s === 401);
  w = world({ links }); r = await w.go("POST", "/sync"); c("without a sign-in it is refused", r.s === 401 && w.calls.length === 0);
  w = world({ links }); r = await w.go("POST", "/sync", { authorization: "Bearer bad" }, "{}"); c("so is somebody without rentals", r.s === 401 && !w.calls.some(x => x[1] === "booking_links_claim"));
  w = world({ links, mine: ["l1"], net: net({ [A]: { body: airbnb } }) }); r = await w.go("POST", "/sync", { authorization: "Bearer good" }, "{}");
  c("Check now reads the person's own apps only", r.s === 200 && r.j.results.length === 1 && r.j.results[0].id === "l1" && r.j.results[0].ok && w.calls.filter(x => x[1] === "bookings_take").length === 1, r);
  c("asked with their own sign-in, read with the service's", w.calls[0][0] === "anon Bearer good" && w.calls[1][0].trim() === "service");
  w = world({ mine: [] }); r = await w.go("POST", "/sync", { authorization: "Bearer good" }, "not json"); c("nothing due is not a fault", r.s === 200 && r.j.results.length === 0);
  r = await world({ links, mine: ["l1"], takeError: true, net: net({ [A]: { body: airbnb } }) }).go("POST", "/sync", { authorization: "Bearer good" }, "{}"); c("a reading that was not saved is not called good", r.j.results[0].ok === false);
  r = await world().go("GET", "/sync"); c("sync is only for POST", r.s === 405);
  // The page of a private link ------------------------------------------------------------------
  const ask = (w, b) => w.go("POST", "/client", {}, typeof b === "string" ? b : JSON.stringify(Object.assign({ token }, b)));
  const open = { state: "open", unit: "Beach, Unit Loft", apps: [{ source: "airbnb", state: "todo" }] }, did = w => w.calls.filter(x => x[1] === "booking_client").map(x => x[2].p_do).join();
  w = world(); r = await ask(w, { token: "x' or 1=1", do: "open" }); c("a broken private link never reaches the database", r.s === 404 && r.j.state === "none" && w.calls.length === 0, r);
  w = world(); r = await ask(w, "not json"); c("nor does a broken question", r.s === 400 && w.calls.length === 0, r);
  w = world(); r = await ask(w, { do: "delete" }); c("nor a step we do not know", r.s === 400 && w.calls.length === 0, r);
  w = world(); r = await ask(w, { do: "open", filler: "x".repeat(7000) }); c("nor a very long one", r.s === 400 && w.calls.length === 0, r);
  r = await ask(world({ client: () => ({ data: { state: "none" } }) }), { do: "open" }); c("an unknown private link says none", r.s === 404 && r.j.state === "none", r);
  w = world({ client: () => ({ data: open }) }); r = await ask(w, { do: "allow", name: "Ana", url: "https://x" }); c("the permission carries the name and nothing else", r.s === 200 && JSON.stringify(w.calls[0][2]) === JSON.stringify({ p_token: token, p_do: "allow", p: { name: "Ana" } }), w.calls);
  c("asked with the service's key, for the database lets nobody else in", w.calls[0][0].trim() === "service");
  w = world({ client: () => ({ error: { code: "22023", message: "Write your name" } }) }); r = await ask(w, { do: "allow" }); c("a refusal comes in plain words", r.s === 400 && r.j.error === "Write your name", r);
  w = world({ client: () => ({ error: { code: "XX000", message: "relation secret_table" } }) }); r = await ask(w, { do: "open" }); c("a fault of ours tells nothing about the inside", r.s === 503 && !/secret/.test(r.t + w.log.join()), r);
  const kept = { client: (act) => ({ data: act === "save" ? Object.assign({ link: "l9" }, open) : open }) }, paste = { do: "link", source: "airbnb", url: A };
  w = world(Object.assign({ net: net({ [A]: { body: airbnb } }) }, kept)); r = await ask(w, paste);
  const took = w.calls.find(x => x[1] === "bookings_take");
  c("a pasted link is checked, read, saved and taken in at once", r.s === 200 && did(w) === "check,save" && took && took[2].p_link === "l9" && took[2].p_ok === true && took[2].p_events.length === 2 && r.j.found === 2, r);
  c("the answer holds how many dates, no guest, no number and no address", !/HMABCD|5678|airbnb\.com|l9/.test(r.t), r.t);
  w = world(Object.assign({ net: net({ [A]: { status: 404, body: "" } }) }, kept)); r = await ask(w, paste); c("a dead link is not saved, and the client hears why", r.s === 400 && /not valid any more/.test(r.j.error) && did(w) === "check", r);
  w = world(Object.assign({ net: net({ [A]: { body: "<html>Sign in" } }) }, kept)); r = await ask(w, paste); c("nor is a page that is no calendar", r.s === 400 && /did not give a calendar/.test(r.j.error) && did(w) === "check", r);
  const quiet = net({ [A]: { body: airbnb } });
  w = world({ net: quiet, client: () => ({ data: { no: "This link is from www.agoda.com, not from Airbnb." } }) }); r = await ask(w, paste); c("a link the database refuses is never opened", r.s === 400 && /not from Airbnb/.test(r.j.error) && quiet.asked.length === 0, r);
  w = world({ net: quiet, client: () => ({ data: { state: "ask" } }) }); r = await ask(w, paste); c("nor is one before the permission", r.s === 200 && r.j.state === "ask" && quiet.asked.length === 0 && did(w) === "check", r);
  w = world(Object.assign({ takeError: true, net: net({ [A]: { body: airbnb } }) }, kept)); r = await ask(w, paste); c("saved but not taken in: the timer reads it later, the client is done", r.s === 200 && r.j.state === "open", r);
  r = await world().go("GET", "/client"); c("the page's end is only for POST", r.s === 405);
  r = await world({ bare: true }).go("GET", "/ics/" + token + ".ics"); c("without its settings it says so", r.s === 503);
  c("the gateway lets apps in without a login", /\[functions\.bookings-sync\]\s*\nverify_jwt = false/.test(L("supabase/config.toml")));
  c("the timer calls this function", /functions\/v1\/bookings-sync\/sync/.test(sql) && /x-bookings-key/.test(sql));
  console.log(n - bad + "/" + n + " passed");
  if (bad) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });

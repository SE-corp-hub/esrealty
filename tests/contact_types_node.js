/* Every request type the public pages send must be one the listing function accepts.
 *
 * The parked Project B.T form sent "project-bt-notify" while the listing function only knows
 * "project-bt", so every sign-up failed with "inquiry_type is invalid". This reads the
 * function's list and every inquiry_type literal in the public scripts, and compares them.
 *
 *   node tests/contact_types_node.js
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log("[PASS] " + name); }
  else { fail++; console.log("[FAIL] " + name + (detail ? " — " + detail : "")); }
};

const fn = read("supabase/functions/listing-api/index.ts");
const block = (fn.match(/const CONTACT_TYPES[^=]*=\s*\{([\s\S]*?)\n\s*\};/) || [])[1] || "";
const accepted = new Set([...block.matchAll(/^\s*"([a-z0-9-]+)"\s*:/gm)].map((m) => m[1]));
check("the listing function's request types were found", accepted.size >= 5, [...accepted].join(", "));

for (const file of ["js/storefront.js", "js/estimator.js"]) {
  const src = read(file);
  const sent = new Set();
  // inquiry_type: "a"  or  inquiry_type: cond ? "a" : cond ? "b" : "c",   (up to the next property)
  for (const m of src.matchAll(/inquiry_type:\s*([\s\S]*?)(?:,\s*\n\s*[a-z_]+:|\n\s*\})/g)) {
    const results = m[1].replace(/[!=]==?\s*"[^"]*"/g, "");  // leave out the conditions' own strings
    for (const q of results.matchAll(/"([a-z0-9-]+)"/g)) sent.add(q[1]);
  }
  check(file + " sends at least one request type", sent.size > 0);
  for (const type of sent) {
    check(file + ' sends "' + type + '", which the listing function accepts', accepted.has(type),
      "accepted: " + [...accepted].join(", "));
  }
}

// The service form: each choice has a name for the lead, and each service page opens on its own choice.
// (Every request used to become a lead called "Shophouse consultation".)
const sf = read("js/storefront.js");
const services = [...((fn.match(/const CONSULT_SERVICES[^=]*=\s*\{([\s\S]*?)\n\s*\};/) || [])[1] || "").matchAll(/^\s*"([a-z-]+)": \{ interest: "([^"]+)"/gm)];
const names = Object.fromEntries(services.map((m) => [m[1], m[2]]));
const choices = [...((sf.match(/var planning = \[([\s\S]*?)\n\s*\];/) || [])[1] || "").matchAll(/\["([a-z-]*)", "([^"]+)"\]/g)];
const nameless = choices.filter((m) => !names[m[1] || "value"]).map((m) => m[2]);
check("every choice in the service form names its lead", choices.length >= 9 && !nameless.length, nameless.join(", "));
const linked = new Set([...sf.matchAll(/#\/property-value\?service=([a-z-]+)/g)].map((m) => m[1]));
const homeless = [...linked].filter((k) => !choices.some((m) => m[1] === k));
check("every service page opens the form on its own service", linked.size >= 6 && !homeless.length, homeless.join(", "));
check("the form sends the service", /service: consultPick \? consultPick\.getAttribute\("data-service"\)/.test(sf));

// Leads saved before: the picked words in the notes give them the same names.
const AT = require("../js/attribution.js");
const wrong = choices.filter((m) => m[1] !== "appraisal" && AT.nameService({ propertyInterest: "Shophouse consultation", notes: m[2] }).propertyInterest !== names[m[1] || "value"]).map((m) => m[2]);
check("an older request gets the name of the service it was for", !wrong.length, wrong.join(", "));
const other = AT.nameService({ propertyInterest: "Shophouse consultation", notes: "Called twice" });
check("an older request with other notes is a plain consultation", other.propertyInterest === "Consultation request" && !other.serviceRequested);
check("any other lead is left alone", AT.nameService({ propertyInterest: "House in Lipa", notes: "I want to sell soon" }).propertyInterest === "House in Lipa");

// The function itself, with a pretend database: what the lead is called and which side it is on.
const submitSrc = require("./ts_module").stripTs(fn.slice(fn.indexOf("const submitContact"), fn.indexOf("const routeParts")));
const send = async (body) => {
  const saved = {};
  const admin = { from: (table) => ({
    select: () => ({ eq: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: "boss" }, error: null }) }) }) }) }),
    insert: async (row) => { saved[table] = row; return { error: null }; },
  }) };
  const deps = { parseBody: async () => body, MAX_FORM_BODY: 1, HttpError: Error, stringValue: (v) => String(v || ""), phoneValue: (v) => String(v || ""),
    authenticate: async () => null, limit: async () => {}, callerAddress: () => "1.2.3.4", PRIVACY_NOTICE_VERSION: "1", json: (x) => x, afterLead: async () => ({}), cameFrom: async () => ({ payload: {}, line: "" }) };
  await new Function(...Object.keys(deps), submitSrc + "\nreturn submitContact;")(...Object.values(deps))({ headers: new Headers() }, admin, "pepper");
  return saved.crm_leads.payload;
};
(async () => {
  try {
    const manage = await send({ inquiry_type: "consult", service: "manage", full_name: "A", phone: "1", message: "Property management" });
    check("a property management request is a property management lead", manage.propertyInterest === "Property management" && manage.serviceRequested === "Property management" && manage.type === "seller" && manage.notes === "Property management", JSON.stringify(manage));
    const odd = await send({ inquiry_type: "consult", service: "constructor", full_name: "A", phone: "1" });
    check("an unknown service is a plain consultation", odd.propertyInterest === "Consultation request" && !odd.serviceRequested && odd.type === "buyer", JSON.stringify(odd));
    const vg = await send({ inquiry_type: "broker-consultation", service: "manage", full_name: "A", phone: "1", email: "a@b.co" });
    check("the other forms keep their own names", vg.propertyInterest === "Broker consultation (Value Guide)" && !vg.serviceRequested, JSON.stringify(vg));
  } catch (e) {
    check("the contact function runs in Node", false, e && e.message);
  }
  console.log(fail ? fail + "/" + (pass + fail) + " FAILED" : "ALL GREEN (" + pass + " checks)");
  process.exit(fail ? 1 : 0);
})();

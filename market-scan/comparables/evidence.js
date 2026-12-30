/* Price evidence for the Value Guide's checks and proposals.
 *
 * batangas-latest.json holds what is for sale TODAY, and it is replaced every
 * run. Pag-IBIG puts up a new auction list every few weeks (30 Dec 2026: 215
 * properties, 24 of them from the list of 1 Dec), so a check that looks only at
 * today's list forgets most of the prices it knew a month ago, and a barangay's
 * correction would swing or vanish with each list. A bank's asking price does
 * not stop being true the day the property leaves the list.
 *
 * evidence.json therefore keeps every price seen in the last EVIDENCE_DAYS:
 * today's list (listed: true) plus the properties no longer listed (listed:
 * false, with the date they were last seen). accuracy.js, calibrate.js and
 * fit-model.js read it through readEvidence(). The website never loads it. */

const fs = require("fs"), path = require("path");

const EVIDENCE_DAYS = 183;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/* The same property keeps its address between lists even when its code or
   price changes, so the address (per source) is what identifies it. */
const propertyKey = r => r.source + "|" + String(r.address || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/* today's records + the earlier ones that are still young enough. A property
   listed again today counts once, at today's price. `rematch` (optional)
   re-reads an older record's address with today's matching rules. */
function mergeEvidence(prevRecords, kept, today, rematch) {
  const listed = new Set(kept.map(propertyKey)), ids = new Set(kept.map(r => r.id)), seen = new Set();
  const older = (prevRecords || []).filter(r => {
    const k = propertyKey(r);
    if (listed.has(k) || ids.has(r.id) || seen.has(k)) return false;
    if (!/^\d{4}-\d\d-\d\d$/.test(r.observedOn || "")) return false;
    const age = daysBetween(r.observedOn, today);
    if (age < 0 || age > EVIDENCE_DAYS) return false;
    seen.add(k);
    return true;
  }).map(r => {
    const x = Object.assign({}, rematch ? rematch(r) : r, { listed: false });
    delete x.carriedOver;
    return x;
  });
  return kept.map(r => Object.assign({}, r, { listed: true })).concat(older);
}

/* The snapshot the checks should read: today's list with the kept prices in
   place of its records. An evidence file from another run (a different month
   or date) is ignored, so a stale file can never stand in for today's list. */
function readEvidence(dir) {
  const latest = JSON.parse(fs.readFileSync(path.join(dir, "batangas-latest.json"), "utf8"));
  const file = path.join(dir, "evidence.json");
  if (!fs.existsSync(file)) return latest;
  let ev;
  try { ev = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return latest; }
  if (!ev || !Array.isArray(ev.records) || ev.month !== latest.month || ev.generatedOn !== latest.generatedOn) return latest;
  return Object.assign({}, latest, { records: ev.records, evidence: ev.summary });
}

module.exports = { EVIDENCE_DAYS, propertyKey, mergeEvidence, readEvidence };

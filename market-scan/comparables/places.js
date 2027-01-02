"use strict";
/* Check against prices nearby: one land factor per barangay, and per listed
 * street or subdivision, from bank and Pag-IBIG prices. Used by fit-model.js
 * (to write data/calibration.json places) and by accuracy.js (to test it on
 * prices it has not seen).
 *
 * For each price, matched to a BIR street or barangay:
 *
 *   residual = ln( (price x 1.10 - guide building) / guide land ), kept to 0.25-8x
 *              (the guide land BEFORE any town or place factor)
 *   barangay = sum of the development medians / (developments + 1)
 *   street   = barangay + (median on the street - barangay) x n / (n + 2)
 *   factor   = exp(residual), kept to 0.4-2.5
 *
 * A listed street with no price of its own gets no factor: tested with each
 * development held back, the neighbours' factor made such houses worse (typical
 * miss 17% with it, 11% without).
 * So one price moves the figure only part of the way and many prices nearly all
 * of it. Houses and empty lots are kept apart. A barangay needs MIN_RECORDS. */

const RULES = { BANK_GAP: 0.10, PLACE_PRIOR: 1, STREET_PRIOR: 2, CAP: [0.4, 2.5], CLIP: [0.25, 8], MIN_RECORDS: 2 };
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r3 = x => Math.round(x * 1000) / 1000;
const isStreet = k => !!k && !/^all streets?$/i.test(k);
const placeKey = r => r.municipality + "|" + r.barangay;

/* what the land would have to be multiplied by, as a logarithm */
function residual(price, land, building) {
  return Math.log(Math.min(RULES.CLIP[1], Math.max(RULES.CLIP[0], (price * (1 + RULES.BANK_GAP) - building) / land)));
}

/* rows: { kind, place, street, project, res, n } - n > 1 for a group known only by its median */
function factorFrom(rows, street) {
  const count = rows.reduce((s, x) => s + (x.n || 1), 0);
  if (count < RULES.MIN_RECORDS) return null;
  const by = {};
  rows.forEach(x => { (by[x.project] = by[x.project] || []).push(x.res); });
  const meds = Object.values(by).map(median);
  const cap = v => r3(Math.min(RULES.CAP[1], Math.max(RULES.CAP[0], Math.exp(v))));
  const whole = meds.reduce((a, b) => a + b, 0) / (meds.length + RULES.PLACE_PRIOR);
  const out = { level: "barangay", factor: cap(whole), records: count, projects: meds.length };
  const here = isStreet(street) ? rows.filter(x => x.street === street) : [];
  if (here.length) {
    const n = here.reduce((s, x) => s + (x.n || 1), 0);
    return { level: "street", factor: cap(whole + (median(here.map(x => x.res)) - whole) * n / (n + RULES.STREET_PRIOR)), records: n, projects: 1, barangay: out };
  }
  /* a listed street with no prices of its own takes no factor from its neighbours */
  return isStreet(street) ? null : out;
}

/* { house_lot: { "TOWN|BARANGAY": { factor, records, projects, streets } }, vacant_lot: ... } */
function placesFrom(rows) {
  const out = { house_lot: {}, vacant_lot: {} }, groups = {};
  rows.forEach(x => { const k = x.kind + "~" + x.place; (groups[k] = groups[k] || []).push(x); });
  Object.keys(groups).sort().forEach(k => {
    const [kind, place] = k.split("~"), list = groups[k], whole = factorFrom(list, "");
    if (!whole) return;
    const row = { factor: whole.factor, records: whole.records, projects: whole.projects };
    [...new Set(list.map(x => x.street).filter(isStreet))].sort().forEach(st => {
      const f = factorFrom(list, st);
      (row.streets = row.streets || {})[st.toUpperCase().replace(/\s+/g, " ").trim()] = { factor: f.factor, records: f.records };
    });
    out[kind][place] = row;
  });
  return out;
}

/* Dated lists that are not part of the monthly snapshot (land-references.json):
   one row per development. Left out once older than the file's own limit. */
function referenceRecords(ref, today) {
  return ((ref && ref.developments) || []).filter(d => (Date.parse(today) - Date.parse(d.asOf)) / 864e5 <= (ref.maxAgeDays || 730)).map(d => ({
    id: "ref:" + d.source + ":" + d.project + ":" + (d.streetKey || d.barangay), source: d.source, kind: "vacant_lot", reference: true, n: d.records,
    municipality: d.municipality, barangay: d.barangay, streetKey: d.streetKey || null, matchLevel: d.streetKey ? "street" : "barangay",
    project: d.project, address: d.project, price: Math.round(d.medianPricePerSqm * d.medianLot), lotArea: d.medianLot, floorArea: 0
  }));
}

module.exports = { RULES, residual, factorFrom, placesFrom, placeKey, referenceRecords };

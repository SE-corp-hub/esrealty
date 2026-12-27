/* Paid Location Business Report: the economy around the spot, for `report.economy`, and the nearest
 * active volcano. The facts sit in economy.json (update it every quarter) and volcanoes.csv (PHIVOLCS list
 * of 24 active volcanoes). Past the date in good_until the prices, loans and jobs are left out, because
 * old economy figures mislead more than none; the census figures of the town stay. */
"use strict";
const fs = require("fs");
const path = require("path");
const FACTS = require("./economy.json");
const VOLCANOES = fs.readFileSync(path.join(__dirname, "volcanoes.csv"), "utf8").trim().split("\n").slice(1).map((l) => { const [name, lat, lon] = l.split(","); return { name, lat: Number(lat), lon: Number(lon) }; });

function economyFor(d, today) {
  const region = (d.place || {}).region || "", out = {};
  if (d.town && d.town.people_2024) out.town = { name: d.town.name, people_2020: d.town.people_2020, people_2024: d.town.people_2024 };
  if (out.town && d.town.growth != null) out.town.growth = d.town.growth;
  if (d.town && d.town.province_growth != null) out.province_growth = d.town.province_growth;
  if (String(today) <= FACTS.good_until) {
    const g = FACTS.regions.growth[region], p = FACTS.prices.regions[region];
    if (g != null) out.region = { name: region, growth: g, country: FACTS.regions.philippines, year: FACTS.regions.year };
    out.prices = { pct: p != null ? p : FACTS.prices.pct, where: p != null ? region : "the Philippines", month: FACTS.prices.month, target: FACTS.prices.target };
    out.loans = { pct: FACTS.loans.pct, was: FACTS.loans.was, since: FACTS.loans.since };
    out.country = { pct: FACTS.country.pct, span: FACTS.country.span, spending: FACTS.country.spending };
    out.jobs = { pct: FACTS.jobs.pct, month: FACTS.jobs.month, before: FACTS.jobs.before };
  }
  if (!Object.keys(out).length) return null;
  const sources = [];
  if (out.town) sources.push({ name: "PSA census of population, towns and cities (PSGC list)", date: "2020 and 2024" });
  if (out.region) sources.push({ name: "PSA regional accounts, growth at constant prices", date: String(FACTS.regions.year) });
  if (out.prices) sources.push({ name: FACTS.prices.source.replace(/, .*/, ""), date: FACTS.prices.month }, { name: "Bangko Sentral ng Pilipinas policy rate", date: FACTS.loans.since }, { name: "PSA national accounts and Labor Force Survey", date: FACTS.jobs.month });
  return { economy: out, sources };
}
function volcanoFor(d) {
  const km = (v) => Math.hypot((v.lat - d.lat) * 111, (v.lon - d.lon) * 111 * Math.cos((d.lat * Math.PI) / 180));
  const best = VOLCANOES.map((v) => ({ name: v.name, km: km(v) })).sort((a, b) => a.km - b.km)[0];
  return best && best.km <= 60 ? { name: best.name, km: Math.round(best.km * 10) / 10 } : null;
}
module.exports = { economyFor, volcanoFor, FACTS };

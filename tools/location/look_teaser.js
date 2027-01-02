// "See first": what a customer may see of the count BEFORE paying.
//
// The quick report job makes the whole report for an order that asked to see first (quick_job.js), and
// this file cuts the teaser from it. Only the teaser leaves the order service for an unpaid order
// (report-order/logic.ts, lookView), so everything worth paying for stays out of it:
//
//   in    the score (or, for the lighter report, the people within 1 km), how the eleven answers came
//         out as counts, two answers in full (the way in, and the people close by), the titles of the rest
//   out   the other nine answers, every shop and competitor, the ranking and its names, the reasons,
//         the money figures, the pictures, the PDF and the spreadsheet
//
// The answers are the page's own (js/location_brief.js), so the paid report says the same.
"use strict";
const SCENE = require("../../js/location_scene.js");
const BRIEF = require("../../js/location_brief.js");
const IDEA = require("../../js/location_idea.js");
const WAY = require("../../js/location_way.js");

// The two answers shown in full. Both are about the place itself, and neither names a business.
const OPEN = ["access", "people"];
const cut = (t, n) => { const s = String(t == null ? "" : t); return s.length > n ? s.slice(0, n - 1).trimEnd() + "\u2026" : s; };

function teaser(report, order) {
  const r = report || {}, a = r.about || {}, v = r.verdict || {}, o = order || {}, goal = o.goal || {}, lot = o.lot || {};
  const lighter = a.tier === "lighter", list = r.businesses || [];
  let q = [];
  try {
    const b = SCENE.bizOf(r, o.order_no || a.order_no || "");
    if (b) q = BRIEF.questions(r, b, SCENE.inputsOf(r, o.order_no || a.order_no || "", lot, b), lot, goal);
  } catch (_e) { q = []; }  // a report the answers cannot be read from still gets its score
  const counts = BRIEF.count(q), within = WAY.within(r, 1);
  const ring = (((r.people || {}).rings || []).filter((x) => x.km === 1)[0] || {}).mid;
  const people = within != null ? WAY.two(within) : Number(ring) || null;
  const groups = v.groups || {}, size = (x) => (Array.isArray(x) ? x.length : 0);
  const asked = goal.mode === "idea" ? list.filter((b) => b.asked)[0] : null;
  const score = Number(v.score);
  return {
    v: 1,
    tier: lighter ? "lighter" : "full",
    mode: goal.mode === "idea" ? "idea" : "best",
    // The customer's own idea, in the page's words. In "which business is best" no name leaves before payment.
    idea: asked ? cut(IDEA.title(asked.name), 80) : "",
    score: !lighter && isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null,
    people_1km: people ? Math.round(people) : null,
    // Lighter report: how many kinds of business have enough people, people on the low side, or too few.
    groups: lighter ? { enough: size(groups.enough), low: size(groups.low), few: size(groups.few) } : null,
    lead: q.length ? BRIEF.lead(q) : "",
    counts: q.length ? counts : null,
    open: q.filter((x) => OPEN.indexOf(x.id) !== -1).map((x) => ({ id: x.id, q: cut(x.q, 80), level: x.level, a: cut(x.a, 320) })),
    locked: q.filter((x) => OPEN.indexOf(x.id) === -1).map((x) => ({ id: x.id, q: cut(x.q, 80) })),
    ranked: list.length,
    made_on: String(a.made_on || "").slice(0, 10),
  };
}

module.exports = { teaser, OPEN };

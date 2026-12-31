// Calendar files (iCalendar, RFC 5545) of the booking apps: which addresses may be read, reading them, and writing ours.
// Plain functions without network or database, tested by tests/bookings_sync_node.js.

export type Taken = { uid: string; d1: string; d2: string; kind: "guest" | "block" | "busy"; ref?: string; note?: string };

// The same list as public.booking_url_problem() in supabase/migrations/0030_bookings.sql. The database refuses
// a wrong link when it is pasted; here every address is checked again, also after a redirect.
export const HOSTS: Record<string, string[]> = {
  airbnb: ["airbnb.com", "airbnb.com.ph", "airbnb.com.sg", "airbnb.com.au", "airbnb.com.hk", "airbnb.com.my", "airbnb.co.uk", "airbnb.co.kr", "airbnb.co.in", "airbnb.ca", "airbnb.jp", "airbnb.de", "airbnb.fr", "airbnb.es", "airbnb.it", "airbnb.nl"],
  booking: ["booking.com"],
  agoda: ["agoda.com"],
  trip: ["trip.com", "ctrip.com"],
  klook: ["klook.com"],
  traveloka: ["traveloka.com"],
  vrbo: ["vrbo.com", "homeaway.com"],
  expedia: ["expedia.com", "expediapartnercentral.com"],
  other: ["calendar.google.com", "outlook.live.com", "outlook.office365.com"],
};

export function mayRead(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return Object.values(HOSTS).some((list) => list.some((h) => host === h || host.endsWith("." + h)));
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
function real(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? dayOf(t) : "";
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(new Date(Date.UTC(y, m - 1, d + n)));
}

// The Philippine calendar day of a date or a time in the file. A time in UTC moves to Manila (+8, all year);
// a time in any other zone is taken as written, because it is the check-in or check-out hour at the place itself.
export function phDay(value: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = real(y, mo, d);
  if (!day || !m[7]) return day;
  return dayOf(new Date(Date.UTC(y, mo - 1, d, Number(m[4]) + 8, Number(m[5]))));
}

function lengthOf(value: string): number {   // DURATION, in whole nights
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(value.trim());
  if (!m) return 0;
  return Number(m[1] || 0) * 7 + Number(m[2] || 0) + (m[3] || m[4] ? 1 : 0);
}

const words = (v: string) => v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();

// What the app says about the nights. Airbnb and Vrbo name a booking and a closed day differently. The others write the
// same words for both ("CLOSED - Not available"), so the database has to work out which of the two it is.
export function kindOf(source: string, summary: string): Taken["kind"] {
  if (source === "airbnb" || source === "vrbo") return /not available|unavailable|blocked/i.test(summary) ? "block" : "guest";
  return "busy";
}

export function readCalendar(text: string, source: string): { ok: true; events: Taken[] } | { ok: false; error: string } {
  const body = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^BEGIN:VCALENDAR/i.test(body)) return { ok: false, error: "The link did not give a calendar" };
  if (!/END:VCALENDAR\s*$/i.test(body)) return { ok: false, error: "The calendar came in only partly" };
  const lines = body.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: Taken[] = [], seen = new Set<string>();
  let at: Record<string, string> | null = null, inner = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { at = {}; inner = 0; continue; }
    if (!at) continue;
    if (/^BEGIN:/i.test(line)) { inner++; continue; }          // an alarm inside the event
    if (/^END:VEVENT$/i.test(line)) {
      const e = at; at = null;
      if (/^cancelled$/i.test(e.STATUS || "")) continue;
      const d1 = phDay(e.DTSTART || "");
      if (!d1) continue;
      let d2 = e.DTEND ? phDay(e.DTEND) : e.DURATION ? addDays(d1, Math.max(1, lengthOf(e.DURATION))) : addDays(d1, 1);
      if (!d2) continue;
      if (d2 <= d1) d2 = addDays(d1, 1);                       // some apps write one night as the same day twice
      const summary = words(e.SUMMARY || ""), about = words(e.DESCRIPTION || ""), uid = words(e.UID || "") || d1 + "/" + d2;
      if (seen.has(uid + "|" + d1)) continue;
      seen.add(uid + "|" + d1);
      const out: Taken = { uid: uid.slice(0, 300), d1, d2, kind: kindOf(source, summary) };
      if (out.kind === "guest") {
        const ref = /\/details\/([A-Z0-9]{6,20})/.exec(about) || /\b(HM[A-Z0-9]{8})\b/.exec(summary + " " + about);
        const phone = /last 4 digits\)?\s*:?\s*(\d{4})/i.exec(about), who = source === "vrbo" ? /^reserved\s*-\s*(.+)$/i.exec(summary) : null;
        if (ref) out.ref = ref[1];
        if (phone) out.note = "Phone ends in " + phone[1]; else if (who) out.note = who[1].slice(0, 120);
      }
      events.push(out);
      if (events.length >= 2000) break;
      continue;
    }
    if (/^END:/i.test(line)) { inner = Math.max(0, inner - 1); continue; }
    if (inner) continue;
    const m = /^([A-Z-]+)(?:;[^:"]*(?:"[^"]*"[^:"]*)*)?:(.*)$/i.exec(line);
    if (m && !(m[1].toUpperCase() in at)) at[m[1].toUpperCase()] = m[2];
  }
  return { ok: true, events };
}

// Our calendar for one app: taken nights and nothing about who takes them. An empty calendar is not allowed by the
// format (and some apps refuse it), so then it holds one night long gone.
export function writeCalendar(taken: { uid: string; d1: string; d2: string }[], now: Date): string {
  const flat = (d: string) => d.replace(/-/g, ""), stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const list = taken.length ? taken : [{ uid: "none", d1: "2020-01-01", d2: "2020-01-02" }];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Rentals//Bookings//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"]
    .concat(...list.map((e) => ["BEGIN:VEVENT", "UID:" + e.uid + "@bookings", "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + flat(e.d1), "DTEND;VALUE=DATE:" + flat(e.d2), "SUMMARY:Not available", "TRANSP:OPAQUE", "END:VEVENT"]))
    .concat("END:VCALENDAR", "").join("\r\n");
}

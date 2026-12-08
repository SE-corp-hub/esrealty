"use strict";

// Per-address limit for the public scan endpoints. Anyone can call them (the public Value Guide
// does, without signing in), and each uncached call makes this server read other sites, so one
// caller looping on it would use up the free plan and get this server's address blocked.
//
// Counts live in Vercel KV when it is set up (shared by every instance), otherwise in this
// instance's memory. Fail-open: if KV errors, the call is allowed.

const crypto = require("crypto");

const WINDOW_SECONDS = 3600;

let kv = null;
if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
  try { kv = require("@vercel/kv").kv; } catch (e) { kv = null; }
}
const local = new Map(); // key -> { n, until }

// Vercel sets x-forwarded-for itself (the client's address first); x-real-ip is the same address.
function callerAddress(req) {
  const h = (req && req.headers) || {};
  const fwd = String(h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || String(h["x-real-ip"] || "").trim() || (req && req.socket && req.socket.remoteAddress) || "unknown";
}

async function allow(req, bucket, perHour) {
  const id = crypto.createHash("sha256").update(bucket + ":" + callerAddress(req)).digest("hex").slice(0, 32);
  const key = "rl:" + bucket + ":" + id;
  if (kv) {
    try {
      const n = await kv.incr(key);
      if (n === 1) await kv.expire(key, WINDOW_SECONDS);
      return n <= perHour;
    } catch (e) { /* fall through to memory */ }
  }
  const now = Date.now();
  let e = local.get(key);
  if (!e || e.until <= now) { e = { n: 0, until: now + WINDOW_SECONDS * 1000 }; local.set(key, e); }
  e.n += 1;
  if (local.size > 5000) { for (const [k, v] of local) if (v.until <= now) local.delete(k); }
  return e.n <= perHour;
}

// Sends the 429 and returns false when the caller is over the limit.
async function checkLimit(req, res, bucket, perHour) {
  if (await allow(req, bucket, perHour)) return true;
  res.setHeader("Retry-After", String(WINDOW_SECONDS));
  res.setHeader("Cache-Control", "no-store");
  res.status(429).json({ ok: false, error: "Too many scans from this connection. Please try again in an hour." });
  return false;
}

module.exports = { checkLimit, allow, callerAddress, WINDOW_SECONDS };

// Usage limits for the Gemini-backed /api/generate route.
//
// Free signed-in users get FREE_DAILY_GENERATIONS AI calls per UTC day. Both
// full study sets ("generate") and "more quiz" top-ups count, because both
// cost a Gemini call. Guests (no account) get GUEST_MAX calls per hour per IP.

import { FREE_DAILY_GENERATIONS } from "./plan.js";

// study_events kinds that count toward the free daily cap.
export const CAPPED_KINDS = ["generate", "more-quiz"];

export const GUEST_WINDOW_SECONDS = 60 * 60;
export const GUEST_MAX = 8;

export function startOfUtcDay(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

export function overDailyCap(count) {
  return typeof count === "number" && count >= FREE_DAILY_GENERATIONS;
}

export function clientIp(req) {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
}

// --- Guest rate limiting ---------------------------------------------------
// With UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN set, the counter is
// shared across every serverless instance, so it can't be dodged by hitting a
// cold instance. Without them it falls back to a per-instance memory counter.

const memoryHits = new Map();

export function memoryLimited(key, now = Date.now(), max = GUEST_MAX, windowMs = GUEST_WINDOW_SECONDS * 1000) {
  const hits = (memoryHits.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    memoryHits.set(key, hits);
    return true;
  }
  hits.push(now);
  memoryHits.set(key, hits);
  return false;
}

export function resetMemoryLimiter() {
  memoryHits.clear();
}

async function upstashLimited(key, url, token, fetchImpl) {
  // One round trip: INCR the counter, and set its expiry only when it's new.
  const res = await fetchImpl(url.replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["INCR", key],
      ["EXPIRE", key, String(GUEST_WINDOW_SECONDS), "NX"],
    ]),
  });
  if (!res.ok) throw new Error("upstash " + res.status);
  const out = await res.json();
  return Number(out[0] && out[0].result) > GUEST_MAX;
}

export async function guestLimited(req, env = process.env, fetchImpl = fetch) {
  const key = "nousmax:guest:" + clientIp(req);
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      return await upstashLimited(key, url, token, fetchImpl);
    } catch (e) {
      console.error("rate limiter unavailable, using memory fallback:", e.message);
    }
  }
  return memoryLimited(key);
}

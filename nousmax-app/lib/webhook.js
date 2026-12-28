// Lemon Squeezy webhook helpers, kept separate from the route so they can be
// unit-tested without a server or database.
import crypto from "crypto";

// Statuses that should keep the user on Pro. "cancelled" stays Pro until the
// period ends, at which point Lemon Squeezy sends subscription_expired.
export const ACTIVE_STATUSES = ["active", "on_trial", "past_due", "cancelled", "paused"];

// Constant-time HMAC-SHA256 check of the raw request body.
export function verifySignature(raw, signature, secret) {
  if (!signature || !secret) return false;
  const digest = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Turns a webhook payload into the profile update to apply, or null when the
// event isn't a subscription lifecycle event we act on.
export function profileUpdateFromEvent(payload) {
  const meta = (payload && payload.meta) || {};
  const event = meta.event_name;
  if (!event || event.indexOf("subscription_") !== 0) return null;

  const attrs = (payload.data && payload.data.attributes) || {};
  const subId = payload.data && payload.data.id;
  const status = attrs.status || "";
  const isActive = ACTIVE_STATUSES.indexOf(status) !== -1 && event !== "subscription_expired";

  return {
    event,
    userId: (meta.custom_data && (meta.custom_data.user_id || meta.custom_data.userId)) || null,
    email: attrs.user_email || null,
    update: {
      plan: isActive ? "pro" : "free",
      subscription_status: status || (event === "subscription_expired" ? "expired" : null),
      lmsq_subscription_id: subId ? String(subId) : null,
      lmsq_customer_id: attrs.customer_id ? String(attrs.customer_id) : null,
      renews_at: attrs.renews_at || attrs.ends_at || null,
    },
  };
}

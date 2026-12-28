import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verifySignature, profileUpdateFromEvent } from "./webhook.js";

const secret = "test-secret";
const sign = (body) => crypto.createHmac("sha256", secret).update(body).digest("hex");

describe("verifySignature", () => {
  const body = JSON.stringify({ meta: { event_name: "subscription_created" } });

  it("accepts a correctly signed body", () => {
    expect(verifySignature(body, sign(body), secret)).toBe(true);
  });

  it("rejects a tampered body", () => {
    expect(verifySignature(body + " ", sign(body), secret)).toBe(false);
  });

  it("rejects a missing signature or missing secret", () => {
    expect(verifySignature(body, "", secret)).toBe(false);
    expect(verifySignature(body, sign(body), undefined)).toBe(false);
  });

  it("rejects a signature of the wrong length without throwing", () => {
    expect(verifySignature(body, "abc", secret)).toBe(false);
  });
});

describe("profileUpdateFromEvent", () => {
  const event = (name, status, extra = {}) => ({
    meta: { event_name: name, custom_data: { user_id: "user-1" } },
    data: { id: 42, attributes: { status, customer_id: 7, renews_at: "2027-01-28", ...extra } },
  });

  it("upgrades to Pro on an active subscription", () => {
    const r = profileUpdateFromEvent(event("subscription_created", "active"));
    expect(r.userId).toBe("user-1");
    expect(r.update).toMatchObject({ plan: "pro", subscription_status: "active", lmsq_subscription_id: "42" });
  });

  it("keeps Pro after cancelling until the period ends", () => {
    expect(profileUpdateFromEvent(event("subscription_cancelled", "cancelled")).update.plan).toBe("pro");
  });

  it("downgrades to free when the subscription expires", () => {
    const r = profileUpdateFromEvent(event("subscription_expired", "expired"));
    expect(r.update.plan).toBe("free");
  });

  it("ignores events that aren't about subscriptions", () => {
    expect(profileUpdateFromEvent({ meta: { event_name: "order_created" } })).toBeNull();
    expect(profileUpdateFromEvent({})).toBeNull();
  });
});

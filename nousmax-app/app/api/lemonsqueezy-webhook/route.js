import { createClient } from "@supabase/supabase-js";
import { verifySignature, profileUpdateFromEvent } from "../../../lib/webhook";

// Lemon Squeezy subscription webhook.
// Verifies the HMAC signature, then flips the user's plan in Supabase.
//
// Required env vars:
//   LEMONSQUEEZY_WEBHOOK_SECRET  - signing secret from the LMSQ webhook setup
//   SUPABASE_SERVICE_ROLE_KEY    - service role key (bypasses RLS to update any profile)
//   NEXT_PUBLIC_SUPABASE_URL     - your Supabase project URL (already set)

export async function POST(req) {
  try {
    const raw = await req.text();
    const signature = req.headers.get("x-signature") || "";
    if (!verifySignature(raw, signature, process.env.LEMONSQUEEZY_WEBHOOK_SECRET)) {
      return Response.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(raw);
    const result = profileUpdateFromEvent(payload);
    // We only care about subscription lifecycle events.
    if (!result) {
      return Response.json({ ignored: (payload.meta && payload.meta.event_name) || "unknown" });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return Response.json({ error: "Server is missing Supabase service credentials." }, { status: 500 });
    }
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

    // Prefer the Supabase user id we passed as custom data at checkout; fall
    // back to matching on the billing email.
    let query = admin.from("profiles").update(result.update);
    if (result.userId) query = query.eq("id", result.userId);
    else if (result.email) query = query.eq("email", result.email);
    else return Response.json({ error: "No user identifier on event." }, { status: 400 });

    const { error } = await query;
    if (error) {
      console.error("webhook db error:", error);
      return Response.json({ error: "Update failed" }, { status: 500 });
    }

    return Response.json({ ok: true, event: result.event, plan: result.update.plan });
  } catch (e) {
    console.error("webhook error:", e);
    return Response.json({ error: "Webhook failed." }, { status: 500 });
  }
}

export const runtime = "nodejs";

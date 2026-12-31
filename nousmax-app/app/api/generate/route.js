import { generateStudySet, generateMoreQuiz, generateMoreFlashcards, generateSummaryOnly, generateQuizOnly, generateFlashcardsOnly } from "../../../lib/generate";
import { createClient } from "@supabase/supabase-js";
import { FREE_DAILY_GENERATIONS } from "../../../lib/plan";
import { CAPPED_KINDS, guestLimited, overDailyCap, startOfUtcDay } from "../../../lib/limits";
import { UnsafeOutputError } from "../../../lib/promptSafety";

// POST { text }                                    -> { title, summary[], flashcards[], quiz[] }
// POST { text, mode:"more-quiz", existing[] }       -> { quiz[] }       (may be empty when exhausted)
// POST { text, mode:"more-flashcards", existing[] } -> { flashcards[] } (Pro only)
//
// Signed-in requests send an "Authorization: Bearer <access_token>" header so
// the route can look up the user's plan and enforce free-tier limits.

function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.toLowerCase().indexOf("bearer ") === 0 ? h.slice(7).trim() : "";
}

export async function POST(req) {
  try {
    const body = await req.json();
    const text = body.text;
    if (!text || text.trim().length < 20) {
      return Response.json(
        { error: "Please add at least a sentence or two of notes to study." },
        { status: 400 }
      );
    }
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      return Response.json(
        { error: "Server is missing GEMINI_API_KEY. Add it in your environment." },
        { status: 500 }
      );
    }

    // Identify the signed-in user (if any) for plan gating.
    const token = bearer(req);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    let user = null;
    let plan = "free";
    let sb = null;
    if (token && url && anon) {
      sb = createClient(url, anon, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      try {
        const { data } = await sb.auth.getUser(token);
        user = data && data.user;
        if (user) {
          const { data: prof } = await sb.from("profiles").select("plan").eq("id", user.id).maybeSingle();
          if (prof && prof.plan) plan = prof.plan;
        }
      } catch (e) {
        user = null;
      }
    }
    const pro = plan === "pro";

    if (!user && (await guestLimited(req))) {
      return Response.json(
        { error: "You have hit the guest limit for now. Please sign in to keep generating.", limit: true },
        { status: 429 }
      );
    }

    // Free signed-in users: full study sets and "more quiz" top-ups both cost
    // a Gemini call, so both count toward the same daily cap.
    const capped = body.mode === "more-quiz" || !body.mode;
    if (capped && user && !pro && sb) {
      const { count } = await sb
        .from("study_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .in("kind", CAPPED_KINDS)
        .gte("created_at", startOfUtcDay());
      if (overDailyCap(count)) {
        return Response.json(
          {
            error: "You've reached today's free limit of " + FREE_DAILY_GENERATIONS + " generations. Upgrade to Pro for unlimited generations.",
            limit: true,
          },
          { status: 429 }
        );
      }
    }

    if (body.mode === "more-quiz") {
      const quiz = await generateMoreQuiz(text.slice(0, 12000), body.existing || [], key);
      if (user && sb) {
        try { await sb.from("study_events").insert({ user_id: user.id, kind: "more-quiz" }); } catch (e) {}
      }
      return Response.json({ quiz });
    }

    if (body.mode === "more-flashcards") {
      if (!pro) {
        return Response.json(
          { error: "Infinite flashcards are a Pro feature. Upgrade to keep generating more cards.", upgrade: true },
          { status: 402 }
        );
      }
      const flashcards = await generateMoreFlashcards(text.slice(0, 12000), body.existing || [], key);
      return Response.json({ flashcards });
    }

    const only = body.only;
    let set;
    if (only === "summary") set = await generateSummaryOnly(text.slice(0, 12000), key);
    else if (only === "quiz") set = await generateQuizOnly(text.slice(0, 12000), key);
    else if (only === "flashcards") set = await generateFlashcardsOnly(text.slice(0, 12000), key);
    else set = await generateStudySet(text.slice(0, 12000), key);

    // Authoritative activity log for signed-in users. This both powers the
    // daily cap above and feeds streaks/stats on the profile page, so the
    // browser no longer logs "generate" itself.
    if (user && sb) {
      try { await sb.from("study_events").insert({ user_id: user.id, kind: "generate" }); } catch (e) {}
    }

    return Response.json(set);
  } catch (e) {
    if (e instanceof UnsafeOutputError) {
      // Likely a prompt-injection attempt in the notes. Log what tripped the
      // guard server-side; tell the user only that it failed a safety check.
      console.warn("generate blocked by output guard:", e.problems);
      return Response.json({ error: "The generated study set failed a safety check. Please try again." }, { status: 422 });
    }
    console.error("generate error:", e);
    return Response.json({ error: "Generation failed. Please try again." }, { status: 500 });
  }
}

export const runtime = "nodejs";

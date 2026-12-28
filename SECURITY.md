# Security

NousMax handles user accounts, uploaded study material and paid subscriptions, so security is built into each layer of the app. This document describes the threats NousMax defends against and how.

## Threat model

| Threat | Defense |
|---|---|
| A signed-in user reading or changing another user's data | Row-level security (RLS) on every Supabase Postgres table, with policies of the form `auth.uid() = user_id`. Isolation is enforced by the database, not by application code. |
| Leaking private data through the global leaderboard | The leaderboard is served by a security-definer function that returns only aggregate, public fields. |
| Stolen or replayed login codes | Google sign-in uses the OAuth 2.0 PKCE flow instead of the implicit flow, so authorization codes are single-use and short-lived and sessions can't leak through shared URLs. |
| Forged payment events upgrading an account to Pro | Lemon Squeezy webhooks are accepted only after their HMAC signature is verified with a constant-time comparison (covered by unit tests). Only then does a server-side service-role client update the account. |
| Clickjacking, MIME sniffing and downgrade attacks | Hardened HTTP headers: Strict-Transport-Security, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and a restrictive Permissions-Policy. |
| A user unlocking Pro without paying | A database trigger resets the billing columns (`plan`, `subscription_status`, ...) on any write made with a user's token, so only the signed webhook (service role) can change them. |
| A user resetting their free limit or faking streaks | `study_events` is append-only for users: they can read and add their own events but not edit or delete them. |
| Abuse of the AI generation endpoint | A daily cap for free accounts that counts every Gemini call (full sets and "more quiz"), plus a per-IP hourly limit for guests, shared across serverless instances through Upstash Redis. |
| Leaking internal details through errors | Sanitized error responses that never expose stack traces or internal messages to clients. |
| Leaked credentials | All secrets live in environment variables. The Supabase service-role key is used only on the server and never reaches the browser. |

## Reporting a vulnerability

If you find a security issue, please email gyampohmaxwelljr@gmail.com instead of opening a public issue. Include the steps to reproduce it and I'll respond as soon as I can.

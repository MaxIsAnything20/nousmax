# Security

NousMax handles user accounts, uploaded study material and paid subscriptions, so security is built into each layer of the app. This document describes the threats NousMax defends against and how.

## Threat model

| Threat | Defense |
|---|---|
| A signed-in user reading or changing another user's data | Row-level security (RLS) on every Supabase Postgres table, with policies of the form `auth.uid() = user_id`. Isolation is enforced by the database, not by application code. |
| Leaking private data through the global leaderboard | The leaderboard is served by a security-definer function that returns only aggregate, public fields. |
| Stolen or replayed login codes | Google sign-in uses the OAuth 2.0 PKCE flow instead of the implicit flow, so authorization codes are single-use and short-lived and sessions can't leak through shared URLs. |
| Forged payment events upgrading an account to Pro | Lemon Squeezy webhooks are accepted only after their HMAC signature is verified with a constant-time comparison. Only then does a server-side service-role client update the account. |
| Clickjacking, MIME sniffing and downgrade attacks | Hardened HTTP headers: Strict-Transport-Security, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and a restrictive Permissions-Policy. |
| Abuse of the AI generation endpoint | Server-side rate limiting on anonymous generation requests. |
| Leaking internal details through errors | Sanitized error responses that never expose stack traces or internal messages to clients. |
| Leaked credentials | All secrets live in environment variables. The Supabase service-role key is used only on the server and never reaches the browser. |

## Reporting a vulnerability

If you find a security issue, please email gyampohmaxwelljr@gmail.com instead of opening a public issue. Include the steps to reproduce it and I'll respond as soon as I can.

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

## Automated security checks

Every push and pull request to `main` runs a security workflow (`.github/workflows/security.yml`), and it re-runs every Monday so newly published CVEs are caught even when no code changes.

| Check | Tool | What it catches | Fails the build when |
|---|---|---|---|
| Secret scanning | gitleaks | API keys, tokens and credentials anywhere in the git history | any secret is found |
| Static analysis | Semgrep (JavaScript, TypeScript, React, Next.js, secrets and OWASP Top 10 rule packs) | injection, XSS, unsafe React patterns, insecure crypto | any finding |
| NousMax-specific rules | Semgrep (`.semgrep/nousmax.yml`) | the service-role key reaching client code or a `NEXT_PUBLIC_` variable, webhook signatures compared with `===` instead of `timingSafeEqual`, error messages or stack traces returned to the browser | any finding |
| Rule regression test | Semgrep on `semgrep-fixtures/` | a rule edit that silently stops a custom rule from firing | fewer than 4 of the 4 known-bad examples are flagged |
| Dependency scanning | OSV-Scanner and `npm audit` | known vulnerabilities in direct and transitive npm packages | OSV finds any; npm audit finds high or critical in production deps |
| Dependency review | GitHub dependency-review-action | a pull request that adds a vulnerable package | a high or critical vulnerability is introduced |
| Automatic updates | Dependabot | outdated npm packages and GitHub Actions | (opens weekly pull requests) |

The custom rules encode the defenses in the threat model above, so a future change that undoes one of them fails CI instead of shipping.

### First run (Dec 31, 2026)

- gitleaks: 176 commits scanned, no secrets found.
- Semgrep: 0 findings across 6 rule packs and the 4 custom rules.
- OSV-Scanner: 20 known vulnerabilities in the lockfile, including critical ones in the test toolchain (vitest, vite, tinypool) and four in the `postcss` copy bundled with Next.js, which ships to production. Fixed by upgrading vitest from 2.1.9 to 5.1.2 and pinning `postcss` to 8.5.35 with an npm override. After the fix: 0 vulnerabilities, and lint, all 24 tests and the production build still pass.

## Reporting a vulnerability

If you find a security issue, please email gyampohmaxwelljr@gmail.com instead of opening a public issue. Include the steps to reproduce it and I'll respond as soon as I can.

# Security

## Scope
Mandate is an early sandbox prototype for a spending-policy layer around AI shopping. It is not approved for real payments, production credentials, real card data, or real personal data.

## Threat model and controls

| Threat | Phase 1 control or planned phase |
|---|---|
| Client access to another user's records | Every route except the landing page and explicit health/demo-login endpoints requires a signed session in the Next.js proxy. Owned-record query checks are added with data services in later phases. |
| Forged session | HMAC-SHA256 signature, constant-time comparison, fixed demo subject and 8-hour expiry. |
| CSRF | Mutating API requests require a same-origin `Origin` header; session cookie is HttpOnly and SameSite=Lax. |
| Secret leakage | `.env*` ignored except `.env.example`; CI runs Gitleaks; configuration errors report variable names only. |
| Insecure transport/configuration | PayPal environment is a Zod literal `sandbox`; the proxy sets a per-request nonce CSP, and common security headers are configured centrally. |
| Price/amount tampering | No browser-facing payment routes exist yet. The sandbox service builds orders only from a validated proposal; a future payment route must load the stored proposal and rerun policy server-side. |
| Prompt injection or malformed mandate rules/products | Mandate and task text are passed as untrusted user data. Product text is treated as untrusted tool output; tool calls have a strict allowlist and Zod validation. Parser output is validated by strict Zod rules, the stated budget/currency are checked deterministically, and no rules activate until explicit confirmation. |
| Policy bypass and overspend | Pure deterministic `evaluatePolicy()` fails closed on invalid inputs and checks mandate, currency, per-purchase limit, budget, category, merchant, rating, delivery and velocity. Budget reservation is a transactional SQL batch with a row lock and unique proposal key; amount and currency are read from the stored proposal. |
| Audit log tampering | Audit entries use canonical JSON and a SHA-256 chain; `verifyChain()` checks sequence, links and entry hashes. Database append-only role grants are still pending. |
| Forged/replayed PayPal webhooks | The public webhook route verifies the original request body with PayPal before recording an event; a unique event ID and claim state prevent duplicate processing. DB-backed transition behavior still needs integration verification. |
| Approval replay | Not implemented yet; required before any payment flow is enabled. Product instruction-like text causes policy escalation as defense-in-depth. The shopping agent cannot create orders or invoke payment tools. |

## Known limitations
- Demo authentication is shared and is not a production identity system.
- The sandbox PayPal client and webhook receiver are implemented. Phase 5 adds agent/product-search routes, but no browser-facing checkout/payment route or proposal approval flow exists.
- PayPal client behavior is verified with recorded mocks only; no sandbox credentials or webhook registration were supplied, and no PayPal API call was made.
- The mandate parser uses Anthropic when configured. Mandate text is sent to Anthropic for parsing; configure only after reviewing the provider's data handling terms. No provider key was configured or used during implementation checks.
- The agent can send the user task and product catalog fields returned from Channel3 to Anthropic when configured. Review provider data handling terms before using non-demo data. Neither Anthropic nor Channel3 credentials were supplied or used during implementation checks.
- Database runtime connectivity and migration execution require PostgreSQL and are not exercised here.
- Budget reservation SQL and the audit database writer are implemented, but live concurrency/database verification is pending because no PostgreSQL service is configured. Reservation release/commit transitions must be wired into the payment phase.
- Audit table restrictions, rate limiting, webhook verification, and per-record authorization checks are pending their feature phases.
- `npm audit --omit=dev` currently reports no production dependency findings. Full `npm audit` reports 9 findings in development tooling (4 moderate, 5 high), including the `braces@3.0.3` advisory with no patched version listed by the registry as of 2026-10-18. CI reports these findings without blocking while the production dependency audit remains blocking; recheck before deployment.

## Secret handling
Store credentials only in environment variables. Never commit `.env` files or print secret values. Use sandbox credentials only. Rotate sandbox credentials in the provider dashboard and update the deployment environment; do not put replacement values in Git.

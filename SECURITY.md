# Security

## Scope
Mandate is an early sandbox prototype for a spending-policy layer around AI shopping. It is not approved for real payments, production credentials, real card data, or real personal data.

## Threat model and controls

| Threat | Phase 1 control or planned phase |
|---|---|
| Client access to another user's records | Every API route except explicit public health/demo-login routes requires a signed session in the Next.js proxy. Owned-record query checks are added with data services in later phases. |
| Forged session | HMAC-SHA256 signature, constant-time comparison, fixed demo subject and 8-hour expiry. |
| CSRF | Mutating API requests require a same-origin `Origin` header; session cookie is HttpOnly and SameSite=Lax. |
| Secret leakage | `.env*` ignored except `.env.example`; CI runs Gitleaks; configuration errors report variable names only. |
| Insecure transport/configuration | PayPal environment is a Zod literal `sandbox`; the proxy sets a per-request nonce CSP, and common security headers are configured centrally. |
| Price/amount tampering | No payment routes exist yet. Future payment code must load stored proposals and construct orders server-side. |
| Prompt injection, replay, forged webhooks, audit tampering | Not implemented in Phase 1; required before the corresponding flows are enabled. |

## Known limitations
- Demo authentication is shared and is not a production identity system.
- No API business operations, PayPal client, agent, policy engine, approval flow, or audit writer is enabled yet.
- Database runtime connectivity and migration execution require PostgreSQL and are not exercised here.
- Audit table restrictions, rate limiting, webhook verification, transactional budget reservation and per-record authorization checks are pending their feature phases.
- `npm audit --omit=dev` currently reports no production dependency findings. Full `npm audit` reports 9 findings in development tooling (4 moderate, 5 high), including the `braces@3.0.3` advisory with no patched version listed by the registry as of 2026-10-18. CI reports these findings without blocking while the production dependency audit remains blocking; recheck before deployment.

## Secret handling
Store credentials only in environment variables. Never commit `.env` files or print secret values. Use sandbox credentials only. Rotate sandbox credentials in the provider dashboard and update the deployment environment; do not put replacement values in Git.

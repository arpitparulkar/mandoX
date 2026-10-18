# HANDOFF (read first; update last)

Last updated: 2026-10-18 | Updated by: Codex

## Current phase
Phase 3: PayPal sandbox service. Status: implementation done with recorded mocks; live sandbox and database checks pending.

## Done (verified)
- Workspace inspected; it was empty apart from `outputs/` and `work/`.
- Strict TypeScript Next.js App Router setup, Zod environment validation, Drizzle PostgreSQL schema and generated SQL migration, signed demo session cookies, same-origin checks, API session gate, security headers, CI, Gitleaks config, license, and project guidance files are present.
- `npm run db:generate`, `npm run typecheck`, `npm run lint`, `npm test` (13 tests), and `npm run build` pass.
- Phase 2 adds strict mandate/proposal schemas, deterministic policy decisions with machine-readable reasons, canonical hash-chained audit append/verification, an atomic budget reservation batch transaction, and an explicit public demo landing/sign-in path.
- Phase 3 adds a sandbox-only PayPal REST client for OAuth, AUTHORIZE orders, approved-order authorization, capture, partial/full refund, amount reconciliation, idempotency, and webhook signature verification. A public webhook receiver verifies before dedupe and event processing; verified events update payment states, budget reservations, and audit records.
- Phase 3 service tests use recorded fetch mocks and cover order creation, OAuth token reuse, authorization gate, capture mismatch, webhook verification and raw-body preservation, refund, and integer currency conversion.
- `npm audit --omit=dev` reports 0 vulnerabilities; full `npm audit` reports development-tool advisories.

## Next 3 actions (in order)
1. Configure a disposable PostgreSQL database and verify migrations plus concurrent budget reservation (including duplicate proposal retry); the webhook’s payment/budget/audit transitions also need a DB-backed integration check.
2. Configure PayPal sandbox credentials and webhook ID locally, then run a sandbox smoke test for create, buyer approval, authorization, capture, refund, and webhook delivery.
3. Implement Phase 4 mandate parsing and confirmation. Keep user-facing checkout/payment routes disabled until a later phase loads stored proposal values and reruns policy at payment time.

## Known issues / UNVERIFIED items
- Full `npm audit` reports 9 development-tool findings (4 moderate, 5 high), including the current `braces@3.0.3` advisory with no patched release listed. Production-only audit is clean; CI logs the full development audit without blocking.
- No DB service is configured; migration generation works, but applying migrations requires PostgreSQL.
- The budget reservation batch relies on PostgreSQL row locking and uniqueness; no live DB concurrency test has run yet.
- No PayPal sandbox credentials or registered webhook were supplied; only recorded-mock service tests have run, and no external PayPal request was made. The webhook database transitions have not run against PostgreSQL.
- The PayPal client and webhook receiver are service groundwork only. There is no checkout/order creation endpoint exposed to the browser; payment routes remain disabled until stored-proposal loading and policy re-evaluation are implemented.
- Auth flow is demo-only and must not be represented as production-ready.
- A live HTTP smoke check could not connect to the local `next start` listener from this execution sandbox; the production build and session-token unit tests passed.
- The root page was previously intercepted by the proxy auth gate and returned `{"error":"Unauthorized"}`. The landing page and demo login are now explicitly public; application routes remain session-protected.

## Decisions made this session (also in DECISIONS.md)
- Use Next.js App Router, strict TypeScript, Drizzle, PostgreSQL-compatible schema, and a fixed demo identity with signed short-lived cookies.
- Keep PayPal REST calls fixed to sandbox hosts, build orders from validated proposal data, gate authorization on a server-side APPROVED order status, and verify the original raw webhook body before idempotent event processing.

## How to run / verify right now
- `npm run dev` (copy `.env.example` to `.env`; dummy placeholders only enable the local shell, not PayPal calls).
- `npm run typecheck`, `npm run lint`, `npm test` (21 tests), `npm run db:generate`, and `npm run build` pass for the current Phase 3 working tree.
- `npm run db:migrate` requires a reachable PostgreSQL database.

## Env/setup notes
- `.env.example` lists names and placeholders only. PayPal is locked to sandbox. No secrets were supplied or used.

## Context the next model should not re-derive
- The workspace began empty. User approved following `mandate-build-prompt.md` and starting Phase 1.

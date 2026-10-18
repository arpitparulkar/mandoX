# HANDOFF (read first; update last)

Last updated: 2026-10-18 | Updated by: Codex

## Current phase
Phase 5: Product search and shopping agent. Status: implementation done; runtime provider/database/model checks pending.

## Done (verified)
- Workspace inspected; it was empty apart from `outputs/` and `work/`.
- Strict TypeScript Next.js App Router setup, Zod environment validation, Drizzle PostgreSQL schema and generated SQL migration, signed demo session cookies, same-origin checks, API session gate, security headers, CI, Gitleaks config, license, and project guidance files are present.
- `npm run db:generate`, `npm run typecheck`, `npm run lint`, `npm test` (13 tests), and `npm run build` pass.
- Phase 2 adds strict mandate/proposal schemas, deterministic policy decisions with machine-readable reasons, canonical hash-chained audit append/verification, an atomic budget reservation batch transaction, and an explicit public demo landing/sign-in path.
- Phase 3 adds a sandbox-only PayPal REST client for OAuth, AUTHORIZE orders, approved-order authorization, capture, partial/full refund, amount reconciliation, idempotency, and webhook signature verification. A public webhook receiver verifies before dedupe and event processing; verified events update payment states, budget reservations, and audit records.
- Phase 3 service tests use recorded fetch mocks and cover order creation, OAuth token reuse, authorization gate, capture mismatch, webhook verification and raw-body preservation, refund, and integer currency conversion.
- Phase 4 adds a swappable mandate-rules generator with an Anthropic Messages adapter using structured JSON output, a strict local Zod validation and one schema-repair retry. The parser asks for explicit budget and currency before calling the model and rejects model output that changes either amount.
- Phase 4 adds a protected mandate studio with a diff-style review/edit step, explicit confirm action, immutable active versions, prior-version revocation, atomic version/ledger activation SQL, and audit entry.
- Phase 4 parser tests cover missing/ambiguous inputs, amount matching, schema retry, and structured provider request shape. No Anthropic credentials were configured or used.
- Phase 5 adds a Channel3 product search adapter with strict normalization and a 25-item local USD fixture catalog. Failed/unconfigured Channel3 requests fall back to fixtures; outbound offer URLs must be HTTPS and match the documented merchant host.
- Phase 5 adds a bounded provider-neutral tool-use loop with Anthropic and Groq adapters and a strict allowlist (`search_products`, `get_product_details`, `propose_purchase`, `get_budget_status`), strict Zod input checks, an eight-tool-call ceiling, a 6,000-token cumulative ceiling, per-call timeouts, and a five-runs-per-hour demo cap.
- Phase 5 proposal data is assembled from server-side product/offer fields and evaluated by the deterministic policy engine. Agent justification is display-only. No checkout, order, authorization, capture, or payment tool is exposed.
- Phase 5 adds `/agent` with a run summary, tool trace, source label, product list, and text verdict. It explicitly tells the user that a proposal is not a purchase.
- Phase 5 tests cover fixture and Channel3 mapping/fallback behavior, unsafe URL rejection, tool-loop allowlisting/schema validation/limits/token accounting, and server-derived proposal pricing.
- Groq can be selected for both mandate parsing and agent runs via `AGENT_MODEL_PROVIDER=groq`, `GROQ_API_KEY`, and `GROQ_MODEL`. The adapter uses Chat Completions local function calling and JSON object mode; mandate output still passes the existing strict parser validation/repair flow.
- Groq adapter tests cover tool call/message-history translation and mandate JSON mode. No live Groq request was made.
- Troubleshooting check: local `.env` has Groq selected, a configured key (value not displayed), a model, and the kill switch disabled. No PostgreSQL listener is reachable at `127.0.0.1:5432`; the agent endpoint cannot run its database queries until PostgreSQL is started and migrations are applied.
- `npm audit --omit=dev` reports 0 vulnerabilities; full `npm audit` reports development-tool advisories.

## Next 3 actions (in order)
1. Configure either `AGENT_MODEL_PROVIDER=groq` with `GROQ_API_KEY`/`GROQ_MODEL`, or `AGENT_MODEL_PROVIDER=anthropic` with `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`; set `AGENT_RUNS_DISABLED=false`, then use a disposable PostgreSQL database and optionally `CHANNEL3_API_KEY` to exercise mandate setup and agent search. Without Channel3 credentials the fixture catalog is used.
2. Configure PayPal sandbox credentials/webhook ID for a sandbox smoke test and finish pending PostgreSQL checks for migrations, mandate activation, budget reservation concurrency, and webhook transitions.
3. Proceed to Phase 6 (explicit proposal approval and payment-time policy re-evaluation). Keep checkout disabled until the approval and stored-proposal controls are implemented and verified.

## Known issues / UNVERIFIED items
- Full `npm audit` reports 9 development-tool findings (4 moderate, 5 high), including the current `braces@3.0.3` advisory with no patched release listed. Production-only audit is clean; CI logs the full development audit without blocking.
- No DB service is configured; migration generation works, but applying migrations requires PostgreSQL. The configured local port `127.0.0.1:5432` did not accept a connection during troubleshooting.
- The budget reservation batch relies on PostgreSQL row locking and uniqueness; no live DB concurrency test has run yet.
- No PayPal sandbox credentials or registered webhook were supplied; only recorded-mock service tests have run, and no external PayPal request was made. The webhook database transitions have not run against PostgreSQL.
- Groq is configured locally, but no live Groq request was made. The mandate parser now reports the failed rule field after its retry; Groq provider errors remain mock-tested only.
- No Channel3 credentials were configured, so live product-search requests were not made. Channel3 docs were reviewed; live response compatibility and offer host behavior remain unverified at runtime.
- The Phase 5 `/agent` and API require an active database-backed mandate and configured selected model provider. Agent runs remain disabled by the default kill switch (`AGENT_RUNS_DISABLED=true`).
- The per-hour agent run cap is a demo guard, not a distributed rate limiter; production deployment needs a concurrency-safe rate-limit service.
- The PayPal client and webhook receiver are service groundwork only. There is no checkout/order creation endpoint exposed to the browser; payment routes remain disabled until stored-proposal loading and policy re-evaluation are implemented.
- Auth flow is demo-only and must not be represented as production-ready.
- A live HTTP smoke check could not connect to the local `next start` listener from this execution sandbox; the production build and session-token unit tests passed.
- The root page was previously intercepted by the proxy auth gate and returned `{"error":"Unauthorized"}`. The landing page and demo login are now explicitly public; application routes remain session-protected.

## Decisions made this session (also in DECISIONS.md)
- Use Next.js App Router, strict TypeScript, Drizzle, PostgreSQL-compatible schema, and a fixed demo identity with signed short-lived cookies.
- Keep PayPal REST calls fixed to sandbox hosts, build orders from validated proposal data, gate authorization on a server-side APPROVED order status, and verify the original raw webhook body before idempotent event processing.
- Use a swappable `MandateRulesGenerator` interface with Anthropic and Groq adapters. Keep raw mandate text in a user message as delimited data, never interpolate it into system instructions, validate model output locally, and activate rules only on an explicit confirm request.
- Use Channel3's documented product search API through a `ProductSearchProvider`; retain fixtures as the no-key and failure fallback. Treat product text as untrusted, validate and constrain offer URLs, and let server-loaded price/merchant data feed the deterministic policy engine. Provider tool calls are limited to read/search and single-proposal tools; no checkout capability is available.

## How to run / verify right now
- `npm run dev` (copy `.env.example` to `.env`; dummy placeholders only enable the local shell, not PayPal calls).
- `npm run typecheck`, `npm run lint`, `npm test` (37 tests), `npm run db:generate`, and `npm run build` pass for the current Phase 5 working tree.
- `npm run db:migrate` requires a reachable PostgreSQL database.

## Env/setup notes
- `.env.example` lists names and placeholders only. PayPal is locked to sandbox. No secrets were supplied or used.
- Set `AGENT_MODEL_PROVIDER=groq` and `GROQ_API_KEY`/`GROQ_MODEL`, or use Anthropic with `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`. The provider setting applies to mandate parsing and agent runs.
- Agent execution also needs `AGENT_RUNS_DISABLED=false`; optional `CHANNEL3_API_KEY` selects live Channel3 search, otherwise local fixtures are used.

## Context the next model should not re-derive
- The workspace began empty. User approved following `mandate-build-prompt.md` and starting Phase 1.

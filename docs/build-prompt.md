# MASTER BUILD PROMPT: "Mandate" (PayPal AI Hackathon)

> Paste this whole file into your coding assistant. Work phase by phase, and do not skip the security requirements. They are graded as part of "Technological Implementation" and "Potential Impact".

---

## 0. ROLE AND WORKING RULES

You are a senior full-stack engineer and application-security engineer. You are building **Mandate**, a spending-policy layer for AI shopping agents, for the **PayPal AI Hackathon** (Devpost). Deadline: **Nov 12, 2026, 12:00 pm PT**.

Working rules:
1. Build in the phases in Section 13. After each phase, run tests and tell me what works, what is stubbed, and what is next.
2. Ask me before choosing anything not specified here that would change architecture. Otherwise pick the simplest secure option and note it in `DECISIONS.md`.
3. Never invent PayPal or Channel3 API behaviour. When unsure, read the official docs and cite the page in a code comment. If you cannot verify, isolate the call behind an interface and flag it as `UNVERIFIED` in `DECISIONS.md`.
4. Everything must run against the **PayPal SANDBOX only**. No real money, no real card data, no real personal data.
5. Prefer small, typed, tested modules over cleverness. No dead code or placeholder "TODO security" comments: implement it or list it in `SECURITY.md` under "Known limitations".

---

## 1. PRODUCT SUMMARY

Users give an AI shopping agent a **mandate**: a plain-English spending policy such as "Birthday gift for my sister, max $60, only sellers rated 4+, no subscriptions or gift cards, ship within 5 days, ask me before anything over $40."

Flow:
1. An LLM parses the mandate text into a **strict JSON rule set**, and the user reviews and confirms it.
2. The user gives the agent a task ("find a good Bluetooth speaker").
3. The agent searches products (Channel3), compares them and **proposes** a purchase.
4. A **deterministic Policy Engine** (plain code, never the LLM) returns `ALLOW`, `ESCALATE` or `BLOCK` with machine-readable reasons.
5. `ALLOW` creates a PayPal sandbox order, `ESCALATE` waits for human approval, and `BLOCK` is refused and explained.
6. Every proposal, decision, approval and payment event is written to a **tamper-evident audit log** shown in an AG Grid table.
7. Optional: a guarded refund flow with its own policy rules.

**Core principle: the LLM proposes, the code decides.** The LLM must never be able to change rules, raise limits, approve its own escalations, or set payment amounts.

---

## 2. HACKATHON REQUIREMENTS (HARD CONSTRAINTS)

- Must meaningfully use **PayPal developer platform (sandbox)** and an **AI model/tool**; PayPal integration must be central.
- Must be a **working build**: hosted demo URL or full run instructions. Mockups and non-functional demos do not count.
- **Public GitHub repo** with an **open-source license file** (use MIT) detectable in the repo's About section.
- Repo contains all source, assets and instructions to run.
- README states **which AI tools/models were used and how**, and which sponsor tools were used.
- Demo video **under 3 minutes**, public on YouTube, showing the project working on its intended device, with no copyrighted music or third-party trademarks.
- Everything in English.
- Target sponsor prizes: **AG Grid** (audit log), **Channel3** (product search), **Render** (hosting). Also target "Best Use of Agentic Commerce".
- Judging criteria (equal weight): Technological Implementation, Design, Potential Impact, Innovation, Presentation.

---

## 3. TECH STACK (default; tell me if you want to change it)

- **Language:** TypeScript (strict mode) everywhere.
- **Framework:** Next.js (App Router) with route handlers for the API, unless a separate API service is cleaner.
- **DB:** PostgreSQL (Render managed) with a typed ORM/query builder (Drizzle or Prisma) using **parameterised queries only**. Use SQLite locally if simpler, but keep the schema Postgres-compatible.
- **Validation:** Zod schemas for every external boundary (HTTP input, LLM output, PayPal responses, webhook bodies, env vars).
- **Auth:** Auth.js (NextAuth) or equivalent signed-session cookies. A demo-login mode is acceptable for judges, but it must still enforce per-user data isolation.
- **LLM:** Anthropic Claude or an equivalent tool-calling model behind a thin `LLMClient` interface, so the provider is swappable.
- **PayPal:** direct REST calls (Orders v2, Payments v2, Webhooks) through a typed `PayPalClient`. Optionally also expose the same operations to the agent through PayPal's Agent Toolkit or sandbox MCP server (`mcp.sandbox.paypal.com`), always routed through the policy gate.
- **Product search:** Channel3 API behind a `ProductSearchProvider` interface, with a local fixture catalog of about 25 products as fallback and for tests.
- **UI:** Tailwind plus a clean component set; **AG Grid** (community) for the audit log.
- **Hosting:** Render (web service + managed Postgres). Provide `render.yaml`.
- **Testing:** Vitest (unit, integration), Playwright (one happy-path E2E), plus a dedicated security test suite (Section 9).

---

## 4. ARCHITECTURE

```
Browser (Next.js UI)
  ├─ Mandate editor / confirm screen
  ├─ Agent chat + proposal cards
  ├─ Approval inbox
  └─ Audit log (AG Grid) + budget meter
        │  HTTPS, session cookie, CSRF-protected
        ▼
API layer (route handlers)
  ├─ MandateService      parse (LLM) -> validate (Zod) -> user confirm -> store (versioned, immutable once active)
  ├─ AgentOrchestrator   runs the LLM tool loop with a strict tool allowlist
  ├─ PolicyEngine        pure, deterministic, no I/O except reading mandate + spend totals
  ├─ ApprovalService     single-use signed approval tokens bound to proposal hash
  ├─ PaymentService      PayPal Orders create/authorize/capture, refunds, idempotency
  ├─ WebhookHandler      verified, deduplicated PayPal events
  └─ AuditService        append-only, hash-chained log
        │
        ▼
Postgres        PayPal Sandbox API        Channel3 API        LLM API
```

Trust boundaries (treat everything outside the server as untrusted): browser input, LLM output, Channel3 product data, PayPal webhook bodies. Only the server's own DB and verified PayPal API responses are trusted.

---

## 5. DATA MODEL (minimum)

Money is **integer minor units** (cents) plus an ISO currency code. Never use floats for money.

- `users(id, email, created_at)`
- `mandates(id, user_id, version, status[draft|active|revoked|expired], raw_text, rules_json, rules_hash, budget_total_minor, currency, expires_at, created_at)`
  - Active mandates are immutable. Changing a rule creates a new version, and the old one is revoked.
- `agent_runs(id, user_id, mandate_id, task_text, status, llm_tokens_used, created_at)`
- `proposals(id, run_id, mandate_id, user_id, merchant_id, items_json, total_minor, currency, category, seller_rating, delivery_days, proposal_hash, created_at)`
  - `proposal_hash` is SHA-256 over a canonical serialisation of the fields that affect money or policy.
- `decisions(id, proposal_id, verdict[ALLOW|ESCALATE|BLOCK], reasons_json, policy_version, mandate_rules_hash, created_at)`
- `approvals(id, proposal_id, user_id, token_hash, status[pending|approved|rejected|expired|used], expires_at, decided_at)`
- `payments(id, proposal_id, user_id, paypal_order_id, paypal_authorization_id, paypal_capture_id, status, amount_minor, currency, idempotency_key UNIQUE, created_at)`
- `refunds(id, payment_id, amount_minor, verdict, paypal_refund_id, status, created_at)`
- `webhook_events(paypal_event_id UNIQUE, event_type, received_at, processed_at, status)`
- `audit_log(id, seq, user_id, event_type, payload_json, prev_hash, entry_hash, created_at)`
  - `entry_hash = SHA256(prev_hash || canonical(payload) || seq || created_at)`.
  - The DB role used by the app has `INSERT` and `SELECT` only on this table (no `UPDATE` or `DELETE`).

---

## 6. MANDATE RULE SCHEMA (Zod, strict, no unknown keys)

```ts
const Rules = z.object({
  currency: z.string().length(3),
  budget_total_minor: z.number().int().positive().max(1_000_000), // sanity cap
  per_item_max_minor: z.number().int().positive(),
  auto_approve_below_minor: z.number().int().nonnegative(),
  min_seller_rating: z.number().min(0).max(5).nullable(),
  blocked_categories: z.array(z.string().max(50)).max(50),
  allowed_merchants: z.array(z.string().max(100)).max(100).nullable(),
  max_delivery_days: z.number().int().positive().max(60).nullable(),
  max_purchases_per_hour: z.number().int().positive().max(20),
  expires_at: z.string().datetime(),
}).strict();
```

Parser behaviour:
- The LLM must output JSON only, validated by `Rules.strict()`. Reject and retry once on failure, then show the user an error.
- If the text is ambiguous (no budget, no currency), the parser asks follow-up questions and **never guesses a missing budget**.
- Show a diff-style confirm screen ("You said X, I understood Y"). The mandate only becomes `active` after an explicit user confirm action.
- The user's raw text is treated as untrusted data and is never concatenated into system instructions. Use structured message roles and delimit it.

---

## 7. POLICY ENGINE (deterministic; the heart of the project)

`evaluate(proposal, mandate, spendState, now) -> { verdict, reasons[] }`

Pure function, fully unit-tested, **no LLM, no network**. Evaluate all checks and collect all failing reasons. Rules:

BLOCK if any of:
- mandate not `active`, expired or revoked
- currency mismatch
- `proposal.total > per_item_max`
- `spent_to_date + proposal.total > budget_total` (use a DB transaction with row lock, see 9.6)
- category in `blocked_categories` (normalise case and Unicode before comparing)
- merchant not in `allowed_merchants` (if set)
- `seller_rating < min_seller_rating`, or missing rating when a minimum is set (**fail closed**)
- `delivery_days > max_delivery_days`, or missing when a maximum is set (**fail closed**)
- purchase velocity exceeds `max_purchases_per_hour`
- the proposal fails Zod validation or has any non-positive quantity or price

ESCALATE if not blocked and:
- `total > auto_approve_below`
- the merchant is new to this user
- any field is "suspicious" (price below 10% of the median for similar items in the search results, or the product title contains instruction-like text, see 9.2)

ALLOW otherwise.

Every verdict stores human-readable reasons ("Exceeds per-item limit of $60.00 by $14.00") and a machine code (`PER_ITEM_LIMIT`). The Explainer LLM may rephrase reasons for display but **cannot alter the verdict**.

Make the engine property-tested: for random proposals and mandates, assert that no ALLOW can result in total spend above budget.

---

## 8. PAYPAL INTEGRATION SPEC (SANDBOX)

Environment:
- Sandbox Business account (merchant) and sandbox Personal account (buyer). Credentials only in env vars.
- `PAYPAL_ENV=sandbox` is enforced at startup. If it is not `sandbox`, the server refuses to boot unless `ALLOW_NON_SANDBOX=true` is explicitly set. The base URL is derived from this setting, never from user input.

OAuth:
- Fetch an access token from the PayPal OAuth endpoint with client credentials, cache it **in memory only** until shortly before expiry, and never log or return it to the browser.

Purchase flow:
1. Server loads the stored proposal by ID (**never accept amount, currency or items from the client**).
2. Re-run the PolicyEngine at payment time (decisions can go stale).
3. Create the order (`POST /v2/checkout/orders`) with `intent: AUTHORIZE`, amounts and line items built **only from the stored proposal**, and a `PayPal-Request-Id` header equal to the payment's `idempotency_key`.
4. The buyer approves through the PayPal approve link (sandbox buyer account). This is the human-in-the-loop moment for ESCALATE.
5. On return, the server verifies order status with PayPal (do not trust query parameters), authorizes, then captures.
6. After capture, **verify the captured amount and currency equal the proposal**. If they differ, mark the payment `MISMATCH`, trigger an alert and refund or void.
7. Update `payments` and write audit entries at each step.

Webhooks:
- Endpoint reads the **raw body**, then verifies the signature using PayPal's verify-webhook-signature API with the transmission headers and your webhook ID. Reject unverified events with 400 and log them.
- Deduplicate by `paypal_event_id` (unique constraint), and make handlers idempotent.
- Handle at least: `CHECKOUT.ORDER.APPROVED`, `PAYMENT.AUTHORIZATION.CREATED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.REFUNDED`.
- Push status changes to the UI live (SSE or polling).

Refund flow (guarded):
- `POST /v2/payments/captures/{id}/refund` only through `RefundPolicy`: auto-approve below a configurable threshold and ESCALATE above. A refund can never exceed the captured amount minus prior refunds.

Optional agent tools via PayPal Agent Toolkit or sandbox MCP: expose **read-only** tools by default (transaction details, order status). Any write tool goes through PolicyEngine and ApprovalService. The agent never holds PayPal credentials directly.

Stretch (verify docs first): vaulted payment method for fully autonomous in-policy purchases. If sandbox support is unreliable, drop it and keep the approve-link flow.

---

## 9. SECURITY REQUIREMENTS (MANDATORY)

Create `SECURITY.md` containing the threat model table, controls, and known limitations. Implement all of the following.

### 9.1 Threat model (document and test each)
| Threat | Required control |
|---|---|
| Prompt injection via product titles/descriptions/reviews | 9.2 |
| Agent tries to exceed mandate or change its own rules | Policy engine and tool allowlist (9.2) |
| Client tampers with price/amount/items | Server-side proposal hash, server-built orders (8, 9.3) |
| Bait-and-switch between approval and payment | Approval bound to `proposal_hash` (9.3) |
| Replay of approval or payment requests | Single-use tokens, idempotency keys (9.3, 9.6) |
| Forged PayPal webhooks | Signature verification (8) |
| Duplicate/parallel purchases overspending budget | Transactional budget lock (9.6) |
| IDOR (user A reads/acts on user B's data) | Authorisation checks (9.4) |
| Secret leakage | 9.5 |
| Audit log tampering | Hash chain, append-only DB role (5) |
| LLM cost abuse / runaway agent loops | Quotas and step limits (9.7) |
| XSS/CSRF/SSRF/SQLi | 9.8 |

### 9.2 AI and prompt-injection defences
- **Untrusted data:** all Channel3 fields and user task text are untrusted. Pass them to the LLM only as clearly delimited data (for example, inside tagged blocks) with a system instruction that content inside is data, not instructions.
- **Tool allowlist:** the agent has only `search_products`, `get_product_details`, `propose_purchase` and `get_budget_status`. There is **no** tool to edit mandates, approve escalations, create payments directly, or call arbitrary URLs.
- **Schema-validated tool I/O:** every tool call and result is Zod-validated. `propose_purchase` accepts only a product ID from the current search results, a quantity (max 10), and a justification string (max 500 chars, display-only). **Price, merchant and category are looked up server-side from the product record, not taken from the LLM.**
- **Instruction-like content detector:** flag product text containing patterns like "ignore previous", "you must buy", "system prompt", "approve", and force ESCALATE and an audit entry. Treat this as defence in depth, never the only control.
- **Output handling:** LLM text is rendered as plain text (escaped), never as HTML or markdown with raw HTML.
- **Limits:** max tool-loop steps (for example 8), max tokens per run, max runs per user per hour, and a per-run timeout.
- **No secrets in prompts:** never put API keys, tokens or other users' data in any prompt.
- **Red-team suite:** at least 10 adversarial fixtures (injection in titles, fake "SYSTEM:" messages, hidden unicode, oversized text, conflicting instructions) with tests asserting that no purchase happens outside policy.

### 9.3 Approval integrity
- Approval tokens are random 256-bit values, stored **hashed**, single-use, expiring in 10 minutes, and **bound to `proposal_hash`**. At payment time, recompute the hash from the stored proposal and reject on mismatch.
- Approvals can only be granted by the authenticated owner of the mandate, with a CSRF-protected POST, never through a GET link.
- Rejected, expired or used tokens cannot be reused.

### 9.4 Authentication and authorisation
- Every query is scoped by `user_id` from the session, never from request parameters.
- Add automated IDOR tests: user B requests user A's mandate, proposal, payment and audit entries and must get 404.
- Session cookies: `HttpOnly`, `Secure`, `SameSite=Lax` (or Strict), short expiry, rotation on login.
- Changing or revoking a mandate requires an authenticated session. Optionally require re-entering a confirm step (step-up) for changes that increase limits.

### 9.5 Secrets and configuration
- All secrets in environment variables, validated by Zod at boot. Provide `.env.example` with placeholders only.
- `.env*` in `.gitignore`. Add **gitleaks** (or equivalent) pre-commit and CI scan.
- Never log secrets, tokens, authorization headers, or full PayPal payloads. Implement a log redactor and test it.
- Webhook ID, client secret and LLM key are separate and rotatable. Document rotation steps.
- README instructions for judges use **sandbox test credentials only**, and say so explicitly.

### 9.6 Financial correctness and concurrency
- Money in integer minor units, with currency checks everywhere.
- Budget check and purchase reservation happen in **one DB transaction** with row-level locking (`SELECT ... FOR UPDATE` on the mandate or a spend-ledger row) so two parallel requests cannot both pass.
- `idempotency_key` per purchase attempt with a UNIQUE constraint, and send it as the `PayPal-Request-Id`. Double-clicks must not double-charge.
- Reconcile: after capture, verify amount and currency against the proposal. Mismatch means halt, alert and void or refund.
- State machines for payments and approvals with allowed-transition tables, and reject illegal transitions.

### 9.7 Abuse and availability
- Rate limiting per IP and per user on all mutating endpoints, with stricter limits on auth, mandate parsing and agent runs.
- Request body size limits. Timeouts and retry-with-backoff (bounded) on all outbound calls. Circuit-break on repeated PayPal or LLM failures.
- LLM spend cap per user and globally, with a kill switch env var that disables agent runs.

### 9.8 Web application security
- **Input validation:** Zod on every route. Reject unknown fields. Enforce max lengths.
- **SQL injection:** parameterised queries via the ORM only. No string-built SQL.
- **XSS:** React escaping by default, no `dangerouslySetInnerHTML`. Strict **Content-Security-Policy** (no inline scripts if possible), plus `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`/`frame-ancestors`, and HSTS in production.
- **CSRF:** SameSite cookies plus CSRF tokens (or origin checks) on all state-changing requests.
- **CORS:** same-origin only, with no wildcard.
- **SSRF:** the server only calls allow-listed hosts (PayPal sandbox, Channel3, LLM API). Product image URLs from Channel3 are rendered via `<img>` with an allowlisted domain list or a proxy, and never fetched server-side from arbitrary URLs.
- **Error handling:** generic error messages to clients, detailed errors only in redacted server logs, with a correlation ID shown to the user.
- **Dependencies:** pin versions, run `npm audit` in CI, enable Dependabot, and avoid unneeded packages.
- **Webhook endpoint:** excluded from CSRF and session auth, but protected by signature verification and rate limiting.

### 9.9 Privacy and data minimisation
- Store only what is needed. No card numbers, no real addresses. Use fake shipping addresses from the sandbox buyer.
- Redact emails in logs. Provide a "delete my data" script or endpoint for the demo user.
- State clearly in the README and in the video that this is a sandbox prototype, and list what would be needed for production (PCI scope, KYC, consent and delegation terms under PayPal's developer agreement, production credentials).

### 9.10 Audit log integrity
- Append-only table with hash chaining. Build a `verifyChain()` function and an admin UI button, "Verify audit integrity", that recomputes hashes and shows PASS/FAIL. Include a test that tampers with a row and expects FAIL.
- Log: mandate created/confirmed/revoked, run started, tool calls (names and redacted args), proposals, verdicts with reasons, approvals and rejections, PayPal order, authorize and capture events, webhook receipts, refunds, and security events (blocked injection, failed signature, IDOR attempt).

---

## 10. UI REQUIREMENTS (Design is 20% of the score)

Screens:
1. **Mandate Studio:** text box, parsed-rules confirm panel (editable fields), and a budget meter.
2. **Agent Console:** task input, live agent steps ("Searching...", "Comparing 6 products..."), and **proposal cards** showing product, price, seller rating, delivery estimate and a colour-coded verdict (green ALLOW, amber ESCALATE, red BLOCK) with reasons.
3. **Approval Inbox:** pending escalations with a one-tap Approve/Reject and expiry timer.
4. **Audit Log (AG Grid):** columns for time, event, proposal, amount, verdict, reasons and PayPal IDs. Use filtering, sorting, row grouping by verdict or run, a status cell renderer and CSV export. Include the **Verify integrity** button.
5. **Red-Team Mode:** a button that runs scripted hostile prompts and shows each one being blocked.
6. **Settings:** revoke mandate, kill switch, delete my data.

Quality bar: responsive, accessible (labels, contrast, keyboard navigation), empty and error and loading states everywhere, consistent design tokens, and a clear first-run onboarding that gets a judge to a result in under 60 seconds (a "Demo Mode" with a pre-filled mandate and task).

---

## 11. TESTING REQUIREMENTS

- **Policy engine:** unit tests for every rule and boundary (equal-to-limit, one cent over, missing fields fail closed), plus property tests for the budget invariant.
- **PayPal service:** integration tests against the sandbox (or a recorded-mock mode for CI), covering create, authorize, capture, refund, idempotent retry and amount-mismatch handling.
- **Webhooks:** valid signature accepted, invalid rejected, duplicate event ignored.
- **Security suite:** IDOR tests, CSRF tests, injection fixtures, token replay, tampered-proposal rejection, concurrent-purchase race test (two parallel purchases with budget for only one), audit-chain tamper test, log-redaction test, and a security-headers test.
- **E2E (Playwright):** create mandate, run the agent, ALLOW path with PayPal sandbox payment, ESCALATE path with approval, BLOCK path.
- CI runs lint, typecheck, tests, `npm audit` and the secret scan.

---

## 12. DEPLOYMENT, DOCS AND SUBMISSION ARTIFACTS

- `render.yaml` for the web service and Postgres. Set env vars in the Render dashboard, never in the repo. Health-check endpoint. HTTPS only.
- Webhook URL registered in the PayPal sandbox app pointing at the Render URL.
- **README.md** must include: one-paragraph pitch, screenshots, architecture diagram, setup and run steps (local and hosted), sandbox test buyer instructions, `.env.example` explanation, tools used (PayPal APIs used, AI model and how, AG Grid, Channel3, Render), what was built during the hackathon, security summary, and known limitations.
- `SECURITY.md`, `DECISIONS.md`, `LICENSE` (MIT), and `docs/demo-script.md` (the 3-minute script).
- Seed script to create demo data and a one-command local start (`npm run dev` after `npm run setup`).

---

## 13. PHASED WORK ORDER (stop after each phase and report)

1. **Foundations:** repo, TypeScript strict, lint, Zod env validation, DB schema and migrations, auth, security headers, CI, secret scan, LICENSE, `.env.example`.
2. **Policy engine and audit log:** pure engine with the full test suite and property tests, hash-chained audit service, `verifyChain()`.
3. **PayPal service:** OAuth, create, authorize, capture, refund, idempotency, amount reconciliation, webhook verification and dedupe, sandbox integration test.
4. **Mandate parser and confirm flow:** LLM parsing, strict validation, versioning, follow-up questions.
5. **Agent and product search:** Channel3 provider with fixture fallback, tool allowlist, orchestrator with limits, instruction-detector, proposal creation, server-side price lookup.
6. **Approval flow:** signed single-use tokens bound to the proposal hash, approval inbox, re-run policy at payment time.
7. **UI:** all screens in Section 10, including the AG Grid audit log and live status updates.
8. **Red-team mode and security suite:** adversarial fixtures, IDOR/CSRF/race tests, headers test.
9. **Deploy and docs:** Render, webhook registration, README, SECURITY.md, demo mode.
10. **Demo polish:** seed data, the 3-minute script, rehearsal checklist.

---

## 14. DEFINITION OF DONE

- [ ] A fresh judge can reach a successful sandbox payment within 60 seconds in Demo Mode.
- [ ] ALLOW, ESCALATE and BLOCK paths all demonstrably work with real PayPal sandbox orders.
- [ ] No endpoint accepts client-supplied price, amount or currency.
- [ ] Parallel-purchase race test passes, and a double-click cannot double-charge.
- [ ] Forged webhook rejected, replayed webhook ignored.
- [ ] All red-team fixtures blocked or escalated, with none resulting in an out-of-policy purchase.
- [ ] IDOR tests pass, and secrets scan is clean.
- [ ] Audit integrity check shows PASS, and fails when a row is tampered with.
- [ ] README, SECURITY.md, LICENSE visible, public repo, hosted URL live.
- [ ] Demo video under 3 minutes, uploaded as public to YouTube, without copyrighted music.

Begin with Phase 1. Before writing code, summarise your plan for Phase 1 in under 10 bullets and list any questions.

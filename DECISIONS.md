# Decisions

## 2026-10-18: Start with the supplied default stack

- Next.js App Router and strict TypeScript are used as specified in the build prompt.
- Drizzle ORM is selected because the prompt names it as an acceptable typed PostgreSQL option and schema-first migrations fit this small prototype.
- Demo authentication uses a short-lived HMAC-signed server cookie and a fixed demo identity. It is isolated to `judge@mandate.local`; there is no public signup or production identity provider in Phase 1.
- The application only accepts `PAYPAL_ENV=sandbox`. Live PayPal credentials and non-sandbox hosts are not supported.

## 2026-10-18: Database driver

- Neon serverless PostgreSQL is the initial driver choice for serverless-compatible deployment. Database calls and runtime connectivity will be exercised before persistence features are built.

## 2026-10-18: Phase 2 budget reservation

- Budget reservation uses a parameterized Neon HTTP batch transaction. The first upsert locks the mandate budget ledger row; a conditional update checks spent plus reserved plus proposal minor units against the mandate cap. The amount and currency come from the stored proposal, and a unique proposal ID makes retries idempotent. Live concurrent requests still need verification against a configured PostgreSQL instance.

## 2026-10-18: Phase 2 audit append

- Audit hashes cover canonical JSON payload, previous hash, sequence and ISO timestamp. Concurrent appends rely on the existing unique sequence constraint and retry on PostgreSQL unique-violation errors. Database grants denying update/delete remain a deployment task.

## 2026-10-18: Phase 3 PayPal service boundaries

- PayPal REST traffic is pinned to sandbox API hosts; the environment schema accepts only `PAYPAL_ENV=sandbox`. Orders use `AUTHORIZE`, and authorization requires a server-side order lookup with status `APPROVED`.
- Order contents come from a validated proposal object. The future browser-facing payment flow must load that object from the database and rerun policy before calling the service; no such route is enabled yet.
- Webhooks are signature-verified using PayPal's verification API before the database event claim. The original webhook JSON bytes are preserved in the verification postback, and event IDs are deduplicated in `webhook_events`.
- PayPal interactions have recorded-mock tests. Live sandbox behavior and database-backed webhook/reservation transitions remain unverified until credentials and a disposable PostgreSQL service are configured.

## 2026-10-18: Phase 4 mandate parsing

- Use a swappable `MandateRulesGenerator` with an Anthropic Messages adapter as the first provider. Provider credentials and model are optional environment settings so local builds and the app can boot without a provider account.
- Ask for explicit budget and currency before any model request. Extract the explicitly stated amount into integer minor units and reject/retry any model result that changes the stated currency or budget.
- Model output remains a draft until strict local Zod validation and a separate explicit confirmation request. Confirmation creates the next immutable active version, revokes the prior active version, initializes its budget ledger in one SQL statement, and appends an audit event.
- Mandate text is sent to Anthropic only when the adapter is configured; it is included as untrusted user-message data, never inserted into system instructions. No provider credentials or live requests were used in this phase.

## 2026-10-18: Phase 5 product search and agent

- Use Channel3's documented `/v1/search` REST API through a `ProductSearchProvider`; use a local 25-item fixture provider if no key is configured or the external provider fails. External products are normalized and validated at the boundary; only HTTPS offer URLs matching the merchant domain or Channel3's documented product host are exposed.
- Keep the shopping agent's tool set fixed and narrow: search products, get details for products returned during the run, create one proposal from server-held product data, and read budget status. No order or payment tool is present.
- Run the proposal through the existing deterministic policy engine. The model's justification is display-only and product text is untrusted. Add eight tool calls and 6,000 cumulative model tokens as per-run bounds, a 15-second model request timeout, and a five-runs-per-hour demo guard.
- No live Channel3, Anthropic, or Groq credentials are available, so live provider compatibility remains UNVERIFIED. Agent runs also remain behind the default-off kill switch and active mandate requirement.
- Support Groq as an alternative shared provider for mandate parsing and shopping-agent runs using its OpenAI-compatible Chat Completions API. Groq tool calls are translated into the shared local tool loop, and mandate drafts use JSON object mode followed by the same strict local schema validation and repair retry. Choose the provider through `AGENT_MODEL_PROVIDER`; no live Groq request was made.

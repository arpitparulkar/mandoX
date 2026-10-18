# Mandate: agent instructions

Project: spending-policy layer for AI shopping agents (PayPal AI Hackathon, deadline Nov 12 2026 12:00 PT).
Full spec: `docs/build-prompt.md`. UI rules: `DESIGN.md`. Current state: `HANDOFF.md`. Read `HANDOFF.md` FIRST every session.

## Non-negotiables
- PayPal SANDBOX only. Never real credentials, money or personal data.
- The LLM proposes; deterministic code (`PolicyEngine`) decides. No LLM in the decision path.
- Money = integer minor units + currency code. Never floats.
- Never trust client-supplied price/amount/currency. Build PayPal orders from stored proposals only.
- Every external boundary is validated with Zod. Fail closed on missing data.
- Secrets only in env vars. Never print, log or commit them.
- If unsure about PayPal or Channel3 API behavior, check official docs; otherwise mark UNVERIFIED in `DECISIONS.md`.

## Workflow
1. Read `HANDOFF.md` and `graphify-out/GRAPH_REPORT.md` before opening many files. Query the graph first, then verify against source.
2. Work one phase at a time (build-prompt Section 13). Small commits, conventional messages.
3. Run typecheck + tests before declaring anything done.
4. Before ending a session or when told credits are low: update `HANDOFF.md` and commit.
5. Do not run parallel sub-agents unless asked (quota is limited).
6. Ask before changing architecture. Record decisions in `DECISIONS.md`.

## Commands
`npm run dev` | `npm test` | `npm run typecheck` | `npm run lint` | `npm run db:migrate`

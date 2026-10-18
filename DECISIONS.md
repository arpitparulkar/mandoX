# Decisions

## 2026-10-18: Start with the supplied default stack

- Next.js App Router and strict TypeScript are used as specified in the build prompt.
- Drizzle ORM is selected because the prompt names it as an acceptable typed PostgreSQL option and schema-first migrations fit this small prototype.
- Demo authentication uses a short-lived HMAC-signed server cookie and a fixed demo identity. It is isolated to `judge@mandate.local`; there is no public signup or production identity provider in Phase 1.
- The application only accepts `PAYPAL_ENV=sandbox`. Live PayPal credentials and non-sandbox hosts are not supported.

## 2026-10-18: Database driver

- Neon serverless PostgreSQL is the initial driver choice for serverless-compatible deployment. Database calls and runtime connectivity will be exercised before persistence features are built.

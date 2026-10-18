import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { users } from "@/db/schema";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit-db";
import { requireSessionUser } from "@/lib/authz";
import { extractExplicitBudget, MandateTextSchema } from "@/lib/mandate-parser";
import { MandateRulesSchema } from "@/lib/policy";
import { canonicalJson } from "@/lib/audit";
import { DEMO_USER_ID } from "@/lib/session";

export const runtime = "nodejs";

const ConfirmSchema = z.object({
  confirm: z.literal(true),
  rawText: MandateTextSchema,
  rules: MandateRulesSchema,
}).strict();

export async function POST(request: Request) {
  try {
    const userId = await requireSessionUser();
    if (userId !== DEMO_USER_ID) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const input = ConfirmSchema.parse(await readJson(request, 20_000));
    const explicitBudget = extractExplicitBudget(input.rawText);
    if (!explicitBudget || input.rules.currency !== explicitBudget.currency || input.rules.budget_total_minor !== explicitBudget.amountMinor) {
      return NextResponse.json({ error: "The confirmed currency and budget must match the amount stated in the mandate text." }, { status: 400 });
    }
    const expiresAt = new Date(input.rules.expires_at);
    const now = Date.now();
    if (expiresAt.getTime() <= now || expiresAt.getTime() > now + 30 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: "Mandate expiry must be within the next 30 days." }, { status: 400 });
    }

    await db.insert(users).values({ id: userId, email: "judge@mandate.local" }).onConflictDoNothing();
    const rulesHash = createHash("sha256").update(canonicalJson(input.rules)).digest("hex");
    // Keep versioning, previous-version revocation, activation, and budget-ledger
    // creation in one PostgreSQL statement because the Neon HTTP driver has no
    // interactive transactions.
    const result = await db.execute(sql`
      WITH revoked AS (
        UPDATE mandates SET status = 'revoked'
        WHERE user_id = ${userId}::uuid AND status = 'active'
        RETURNING id
      ),
      next_version AS (
        SELECT COALESCE(MAX(version), 0) + 1 AS version
        FROM mandates WHERE user_id = ${userId}::uuid
      ),
      inserted AS (
        INSERT INTO mandates (user_id, version, status, raw_text, rules_json, rules_hash, budget_total_minor, currency, expires_at)
        SELECT ${userId}::uuid, next_version.version, 'active'::mandate_status, ${input.rawText}, ${JSON.stringify(input.rules)}::jsonb,
          ${rulesHash}, ${input.rules.budget_total_minor}, ${input.rules.currency}, ${expiresAt}
        FROM next_version
        RETURNING id, version
      ),
      ledger AS (
        INSERT INTO mandate_budget_ledger (mandate_id)
        SELECT id FROM inserted
        RETURNING mandate_id
      )
      SELECT inserted.id, inserted.version FROM inserted JOIN ledger ON ledger.mandate_id = inserted.id
    `);
    const active = result.rows[0] as { id: string; version: number } | undefined;
    if (!active) throw new Error("Could not activate the confirmed mandate");
    await writeAuditEvent({ userId, eventType: "MANDATE_CONFIRMED", payload: { mandateId: active.id, version: active.version, rulesHash } });
    return NextResponse.json({ status: "active", mandateId: active.id, version: active.version }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Mandate confirmation data is invalid." }, { status: 400 });
    if (error instanceof RangeError) return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    if (error instanceof TypeError) return NextResponse.json({ error: "Mandate confirmation body must be valid JSON." }, { status: 400 });
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: "Could not confirm mandate." }, { status: 500 });
  }
}

async function readJson(request: Request, limit: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError("Request body is required");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RangeError("Request body is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new TypeError("Request body must be valid JSON");
  }
}

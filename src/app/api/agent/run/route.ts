import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { agentRuns, mandateBudgetLedger, mandates } from "@/db/schema";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { writeAuditEvent } from "@/lib/audit-db";
import { canonicalJson } from "@/lib/audit";
import { requireSessionUser } from "@/lib/authz";
import { env } from "@/lib/env";
import { runAgentToolLoop } from "@/lib/agent-orchestrator";
import { AnthropicAgentModel } from "@/lib/anthropic-agent-client";
import { GroqAgentModel } from "@/lib/groq-agent-client";
import { MandateSchema } from "@/lib/policy";
import { Channel3ProductSearchProvider, FixtureProductSearchProvider } from "@/lib/product-search";
import { createShoppingTools, type StoredProposalDecision } from "@/lib/shopping-tools";
import { DEMO_USER_ID } from "@/lib/session";

export const runtime = "nodejs";

const RunRequestSchema = z.object({ task: z.string().trim().min(5).max(2_000) }).strict();

export async function POST(request: Request) {
  let runId: string | null = null;
  let failureStage: "request" | "database" | "model" = "request";
  let userId: string;
  try {
    userId = await requireSessionUser();
    if (userId !== DEMO_USER_ID) return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (env.AGENT_RUNS_DISABLED === "true") return NextResponse.json({ error: "Agent runs are disabled. Set AGENT_RUNS_DISABLED=false to enable this demo feature." }, { status: 503 });
  const model = configuredAgentModel();
  if (!model) return NextResponse.json({ error: "Configure the selected agent provider: ANTHROPIC_API_KEY and ANTHROPIC_MODEL, or GROQ_API_KEY and GROQ_MODEL." }, { status: 503 });

  try {
    const input = RunRequestSchema.parse(await readJson(request, 3_000));
    failureStage = "database";
    const [mandateRow] = await db.select().from(mandates)
      .where(and(eq(mandates.userId, userId), eq(mandates.status, "active"), gt(mandates.expiresAt, new Date())))
      .limit(1);
    if (!mandateRow) return NextResponse.json({ error: "Create and confirm an active mandate before starting an agent run." }, { status: 409 });
    const mandateResult = MandateSchema.safeParse({ status: mandateRow.status, rules: mandateRow.rulesJson });
    if (!mandateResult.success) return NextResponse.json({ error: "The active mandate data is invalid." }, { status: 409 });
    const [ledger] = await db.select().from(mandateBudgetLedger).where(eq(mandateBudgetLedger.mandateId, mandateRow.id)).limit(1);
    const velocityResult = await db.execute(sql`
      SELECT COUNT(*)::int AS count FROM payments
      WHERE user_id = ${userId}::uuid AND status = 'CAPTURED' AND created_at >= now() - interval '1 hour'
    `);
    const knownRows = await db.execute(sql`
      SELECT DISTINCT proposal.merchant_id FROM proposals AS proposal
      INNER JOIN payments AS payment ON payment.proposal_id = proposal.id
      WHERE proposal.user_id = ${userId}::uuid AND payment.status = 'CAPTURED'
      LIMIT 100
    `);
    const spend = {
      spentToDateMinor: ledger?.spentTotalMinor ?? 0,
      reservedMinor: ledger?.reservedTotalMinor ?? 0,
      purchasesLastHour: Number((velocityResult.rows[0] as { count?: number } | undefined)?.count ?? 0),
      knownMerchantIds: knownRows.rows.map((row) => String((row as { merchant_id: string }).merchant_id)),
      medianSimilarItemPriceMinor: null,
    };

    const recentRuns = await db.execute(sql`
      SELECT COUNT(*)::int AS count FROM agent_runs
      WHERE user_id = ${userId}::uuid AND created_at >= now() - interval '1 hour'
    `);
    if (Number((recentRuns.rows[0] as { count?: number } | undefined)?.count ?? 0) >= 5) {
      return NextResponse.json({ error: "This demo has reached its limit of five agent runs per hour. Try again later." }, { status: 429 });
    }

    const [run] = await db.insert(agentRuns).values({ userId, mandateId: mandateRow.id, taskText: input.task, status: "RUNNING" }).returning({ id: agentRuns.id });
    if (!run) throw new Error("Could not create agent run");
    runId = run.id;
    const activeRunId = run.id;
    await writeAuditEvent({ userId, eventType: "AGENT_RUN_STARTED", payload: { runId, mandateId: mandateRow.id } });

    const proposalState: { value: (StoredProposalDecision & { proposalId: string }) | null } = { value: null };
    const provider = new Channel3ProductSearchProvider(env.CHANNEL3_API_KEY ?? "", new FixtureProductSearchProvider());
    const toolState = createShoppingTools({
      provider,
      mandate: mandateResult.data,
      spend,
      async onProposal(value) {
        failureStage = "database";
        try {
        const proposalHash = createHash("sha256").update(canonicalJson(value.proposal)).digest("hex");
        const safeRating = value.proposal.sellerRating !== null && Number.isInteger(value.proposal.sellerRating) ? value.proposal.sellerRating : null;
        const rows = await db.execute(sql`
          WITH inserted AS (
            INSERT INTO proposals (run_id, mandate_id, user_id, merchant_id, items_json, total_minor, currency, category, seller_rating, delivery_days, proposal_hash)
            VALUES (
              ${activeRunId}::uuid, ${mandateRow.id}::uuid, ${userId}::uuid, ${value.proposal.merchantId}, ${JSON.stringify(value.proposal.items)}::jsonb,
              ${value.proposal.totalMinor}, ${value.proposal.currency}, ${value.proposal.category}, ${safeRating}, ${value.proposal.deliveryDays}, ${proposalHash}
            ) RETURNING id
          ), decision AS (
            INSERT INTO decisions (proposal_id, verdict, reasons_json, policy_version, mandate_rules_hash)
            SELECT id, ${value.verdict}::verdict, ${JSON.stringify(value.reasons)}::jsonb, 'v1', ${mandateRow.rulesHash}
            FROM inserted RETURNING proposal_id
          )
          SELECT proposal_id FROM decision
        `);
        const proposalId = String((rows.rows[0] as { proposal_id?: string } | undefined)?.proposal_id ?? "");
        if (!proposalId) throw new Error("Could not store proposal decision");
        proposalState.value = { ...value, proposalId };
        await writeAuditEvent({ userId, eventType: "PROPOSAL_CREATED", payload: { runId: activeRunId, proposalId, verdict: value.verdict, totalMinor: value.proposal.totalMinor, currency: value.proposal.currency, reasons: value.reasons } });
        return { proposalId };
        } finally {
          failureStage = "model";
        }
      },
    });
    failureStage = "model";
    const result = await runAgentToolLoop({ task: input.task, model, tools: toolState.tools, maxToolCalls: 8, maxTokens: 6_000 });
    failureStage = "database";
    await db.update(agentRuns).set({ status: "COMPLETED", llmTokensUsed: Math.min(result.tokensUsed, 2_147_483_647) }).where(eq(agentRuns.id, run.id));
    await writeAuditEvent({ userId, eventType: "AGENT_RUN_COMPLETED", payload: { runId, toolSteps: result.steps.length, proposalId: proposalState.value?.proposalId ?? null } });
    return NextResponse.json({
      runId,
      summary: result.summary,
      steps: result.steps,
      productSource: sourceLabel(toolState.getSources()),
      products: toolState.getProducts(),
      proposal: proposalState.value,
    });
  } catch (error) {
    if (runId) {
      await db.update(agentRuns).set({ status: "FAILED" }).where(eq(agentRuns.id, runId)).catch(() => undefined);
    }
    if (failureStage === "request" && (error instanceof z.ZodError || error instanceof TypeError)) return NextResponse.json({ error: "Agent task is invalid." }, { status: 400 });
    if (error instanceof RangeError) return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    if (failureStage === "database") return NextResponse.json({ error: "The database operation failed. Check that PostgreSQL is running, DATABASE_URL is correct, and npm run db:migrate has completed." }, { status: 503 });
    const provider = env.AGENT_MODEL_PROVIDER === "groq" ? "Groq" : "Anthropic";
    return NextResponse.json({ error: `${provider} could not complete the request. Check the selected model, API key, network connection, and provider usage limits.` }, { status: 502 });
  }
}

function configuredAgentModel() {
  if (env.AGENT_MODEL_PROVIDER === "groq") {
    if (!env.GROQ_API_KEY || !env.GROQ_MODEL) return null;
    return new GroqAgentModel(env.GROQ_API_KEY, env.GROQ_MODEL);
  }
  if (!env.ANTHROPIC_API_KEY || !env.ANTHROPIC_MODEL) return null;
  return new AnthropicAgentModel(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL);
}

function sourceLabel(sources: Array<"channel3" | "fixtures">): "channel3" | "fixtures" | "mixed" | "not_used" {
  if (sources.length === 0) return "not_used";
  if (sources.length > 1) return "mixed";
  return sources[0]!;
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
    if (size > limit) { await reader.cancel(); throw new RangeError("Request body is too large"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown; }
  catch { throw new TypeError("Request body must be valid JSON"); }
}

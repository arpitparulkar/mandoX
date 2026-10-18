import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

const reservationInputSchema = z.object({ userId: z.string().uuid(), proposalId: z.string().uuid() }).strict();
export type BudgetReservationResult = { status: "reserved" | "rejected" | "released" | "committed" };

/**
 * Reserves budget for a stored proposal. Amount, currency and mandate are read
 * from server-side rows, never accepted as caller-supplied financial values.
 * Neon HTTP batch runs these statements in one database transaction. The first
 * upsert locks the mandate ledger row until commit; the conditional update then
 * checks the budget while holding that lock. Proposal uniqueness makes retries
 * idempotent.
 */
export async function reserveProposalBudget(input: unknown): Promise<BudgetReservationResult> {
  const parsed = reservationInputSchema.safeParse(input);
  if (!parsed.success) throw new TypeError("Invalid budget reservation input");
  const { userId, proposalId } = parsed.data;

  const [, , , , finalRows] = await db.batch([
    db.execute(sql`
      INSERT INTO mandate_budget_ledger (mandate_id, spent_total_minor, reserved_total_minor)
      SELECT mandate.id, 0, 0
      FROM proposals AS proposal
      INNER JOIN mandates AS mandate ON mandate.id = proposal.mandate_id
      WHERE proposal.id = ${proposalId}::uuid
        AND proposal.user_id = ${userId}::uuid
        AND mandate.user_id = ${userId}::uuid
        AND mandate.status = 'active'
        AND mandate.expires_at > now()
        AND proposal.currency = mandate.currency
      ON CONFLICT (mandate_id) DO UPDATE SET updated_at = now()
    `),
    db.execute(sql`
      INSERT INTO budget_reservations (proposal_id, mandate_id, amount_minor, currency, status)
      SELECT proposal.id, mandate.id, proposal.total_minor, proposal.currency, 'pending'
      FROM proposals AS proposal
      INNER JOIN mandates AS mandate ON mandate.id = proposal.mandate_id
      WHERE proposal.id = ${proposalId}::uuid
        AND proposal.user_id = ${userId}::uuid
        AND mandate.user_id = ${userId}::uuid
        AND mandate.status = 'active'
        AND mandate.expires_at > now()
        AND proposal.currency = mandate.currency
      ON CONFLICT (proposal_id) DO NOTHING
    `),
    db.execute(sql`
      WITH reserved AS (
        UPDATE mandate_budget_ledger AS ledger
        SET reserved_total_minor = ledger.reserved_total_minor + reservation.amount_minor,
            updated_at = now()
        FROM budget_reservations AS reservation
        INNER JOIN proposals AS proposal ON proposal.id = reservation.proposal_id
        INNER JOIN mandates AS mandate ON mandate.id = reservation.mandate_id
        WHERE reservation.proposal_id = ${proposalId}::uuid
          AND reservation.status = 'pending'
          AND proposal.user_id = ${userId}::uuid
          AND mandate.user_id = ${userId}::uuid
          AND mandate.status = 'active'
          AND mandate.expires_at > now()
          AND proposal.currency = mandate.currency
          AND ledger.mandate_id = mandate.id
          AND ledger.spent_total_minor + ledger.reserved_total_minor + reservation.amount_minor <= mandate.budget_total_minor
        RETURNING reservation.proposal_id
      )
      UPDATE budget_reservations AS reservation
      SET status = 'reserved'
      FROM reserved
      WHERE reservation.proposal_id = reserved.proposal_id
    `),
    db.execute(sql`
      UPDATE budget_reservations
      SET status = 'rejected'
      WHERE proposal_id = ${proposalId}::uuid AND status = 'pending'
    `),
    db.execute(sql`
      SELECT reservation.status
      FROM budget_reservations AS reservation
      INNER JOIN mandates AS mandate ON mandate.id = reservation.mandate_id
      WHERE reservation.proposal_id = ${proposalId}::uuid
        AND mandate.user_id = ${userId}::uuid
      LIMIT 1
    `),
  ]);

  const row = finalRows.rows[0] as { status?: BudgetReservationResult["status"] } | undefined;
  if (row?.status === "reserved" || row?.status === "rejected" || row?.status === "released" || row?.status === "committed") {
    return { status: row.status };
  }
  return { status: "rejected" };
}

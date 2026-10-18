import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { payments, webhookEvents } from "@/db/schema";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit-db";
import { parseMinorUnits, type PayPalWebhookEvent } from "@/lib/paypal";

type WebhookProcessResult = { status: "processed" | "duplicate" | "in_progress"; eventId: string };

const resourceId = (event: PayPalWebhookEvent) => nonEmpty(event.resource.id);
const relatedOrderId = (event: PayPalWebhookEvent) => {
  const supplementary = event.resource.supplementary_data;
  if (!supplementary || typeof supplementary !== "object") return null;
  const related = (supplementary as Record<string, unknown>).related_ids;
  return related && typeof related === "object" ? nonEmpty((related as Record<string, unknown>).order_id) : null;
};

export async function processPayPalWebhookEvent(event: PayPalWebhookEvent): Promise<WebhookProcessResult> {
  await db.insert(webhookEvents).values({ paypalEventId: event.id, eventType: event.event_type, status: "RECEIVED" }).onConflictDoNothing();
  const [claim] = await db.update(webhookEvents)
    .set({ status: "PROCESSING" })
    .where(and(eq(webhookEvents.paypalEventId, event.id), inArray(webhookEvents.status, ["RECEIVED", "FAILED"])))
    .returning({ paypalEventId: webhookEvents.paypalEventId });
  if (!claim) {
    const [existing] = await db.select({ status: webhookEvents.status }).from(webhookEvents).where(eq(webhookEvents.paypalEventId, event.id)).limit(1);
    return { status: existing?.status === "PROCESSING" ? "in_progress" : "duplicate", eventId: event.id };
  }

  try {
    await handleEvent(event);
    await db.update(webhookEvents).set({ status: "PROCESSED", processedAt: new Date() }).where(eq(webhookEvents.paypalEventId, event.id));
    return { status: "processed", eventId: event.id };
  } catch (error) {
    await db.update(webhookEvents).set({ status: "FAILED" }).where(eq(webhookEvents.paypalEventId, event.id));
    throw error;
  }
}

async function handleEvent(event: PayPalWebhookEvent): Promise<void> {
  switch (event.event_type) {
    case "CHECKOUT.ORDER.APPROVED": {
      const orderId = resourceId(event);
      if (!orderId) throw new TypeError("Approved order event has no order ID");
      const [payment] = await db.update(payments).set({ status: "APPROVED" }).where(eq(payments.paypalOrderId, orderId)).returning({ id: payments.id, userId: payments.userId });
      if (payment) await auditPaymentEvent(payment, event, { orderId });
      return;
    }
    case "PAYMENT.AUTHORIZATION.CREATED": {
      const orderId = relatedOrderId(event);
      const authorizationId = resourceId(event);
      const amount = readMoney(event.resource.amount);
      if (!orderId || !authorizationId || !amount) throw new TypeError("Authorization event is missing required fields");
      const [payment] = await db.select().from(payments).where(eq(payments.paypalOrderId, orderId)).limit(1);
      if (!payment) return;
      const amountMinor = parseMinorUnits(amount.value, amount.currency_code);
      const matches = amountMinor === payment.amountMinor && amount.currency_code === payment.currency;
      await db.update(payments).set({ paypalAuthorizationId: authorizationId, status: matches ? "AUTHORIZED" : "MISMATCH" }).where(eq(payments.id, payment.id));
      await auditPaymentEvent(payment, event, { authorizationId, amountMinor, currency: amount.currency_code, matched: matches });
      return;
    }
    case "PAYMENT.CAPTURE.COMPLETED": {
      const orderId = relatedOrderId(event);
      const captureId = resourceId(event);
      const amount = readMoney(event.resource.amount);
      if (!orderId || !captureId || !amount) throw new TypeError("Capture event is missing required fields");
      const [payment] = await db.select().from(payments).where(eq(payments.paypalOrderId, orderId)).limit(1);
      if (!payment) return;
      const amountMinor = parseMinorUnits(amount.value, amount.currency_code);
      const matches = amountMinor === payment.amountMinor && amount.currency_code === payment.currency;
      await db.update(payments).set({ paypalCaptureId: captureId, status: matches ? "CAPTURED" : "MISMATCH" }).where(eq(payments.id, payment.id));
      if (matches) await commitBudgetReservation(payment.id);
      await auditPaymentEvent(payment, event, { captureId, amountMinor, currency: amount.currency_code, matched: matches });
      return;
    }
    case "PAYMENT.CAPTURE.DENIED": {
      const orderId = relatedOrderId(event);
      const captureId = resourceId(event);
      if (!orderId) throw new TypeError("Denied capture event has no order ID");
      const [payment] = await db.update(payments).set({ ...(captureId ? { paypalCaptureId: captureId } : {}), status: "DENIED" }).where(eq(payments.paypalOrderId, orderId)).returning({ id: payments.id, userId: payments.userId });
      if (payment) {
        await releaseBudgetReservation(payment.id);
        await auditPaymentEvent(payment, event, { captureId });
      }
      return;
    }
    case "PAYMENT.CAPTURE.REFUNDED": {
      const captureId = resourceId(event);
      if (!captureId) throw new TypeError("Refund event has no capture ID");
      const eventStatus = nonEmpty(event.resource.status);
      const paymentStatus = eventStatus === "PARTIALLY_REFUNDED" ? "PARTIALLY_REFUNDED" : "REFUNDED";
      const [payment] = await db.update(payments).set({ status: paymentStatus }).where(eq(payments.paypalCaptureId, captureId)).returning({ id: payments.id, userId: payments.userId });
      if (payment) await auditPaymentEvent(payment, event, { captureId, status: paymentStatus });
    }
  }
}

async function commitBudgetReservation(paymentId: string): Promise<void> {
  await db.execute(sql`
    WITH committed AS (
      UPDATE budget_reservations AS reservation
      SET status = 'committed'
      FROM payments AS payment
      WHERE payment.id = ${paymentId}::uuid
        AND reservation.proposal_id = payment.proposal_id
        AND reservation.status = 'reserved'
      RETURNING reservation.mandate_id, reservation.amount_minor
    )
    UPDATE mandate_budget_ledger AS ledger
    SET reserved_total_minor = GREATEST(0, ledger.reserved_total_minor - committed.amount_minor),
        spent_total_minor = ledger.spent_total_minor + committed.amount_minor,
        updated_at = now()
    FROM committed
    WHERE ledger.mandate_id = committed.mandate_id
  `);
}

async function releaseBudgetReservation(paymentId: string): Promise<void> {
  await db.execute(sql`
    WITH released AS (
      UPDATE budget_reservations AS reservation
      SET status = 'released'
      FROM payments AS payment
      WHERE payment.id = ${paymentId}::uuid
        AND reservation.proposal_id = payment.proposal_id
        AND reservation.status = 'reserved'
      RETURNING reservation.mandate_id, reservation.amount_minor
    )
    UPDATE mandate_budget_ledger AS ledger
    SET reserved_total_minor = GREATEST(0, ledger.reserved_total_minor - released.amount_minor),
        updated_at = now()
    FROM released
    WHERE ledger.mandate_id = released.mandate_id
  `);
}

async function auditPaymentEvent(payment: { id: string; userId: string }, event: PayPalWebhookEvent, details: Record<string, unknown>) {
  await writeAuditEvent({ userId: payment.userId, eventType: `PAYPAL_${event.event_type.replaceAll(".", "_")}`, payload: { paymentId: payment.id, eventId: event.id, ...details } });
}

function readMoney(value: unknown): { value: string; currency_code: string } | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.value !== "string" || typeof item.currency_code !== "string") return null;
  if (!/^[A-Z]{3}$/.test(item.currency_code) || item.value.length > 32) return null;
  return { value: item.value, currency_code: item.currency_code };
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= 200 ? value : null;
}

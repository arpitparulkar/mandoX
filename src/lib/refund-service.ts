import { evaluateRefundPolicy } from "@/lib/refund-policy";
import type { PayPalClient } from "@/lib/paypal";

/** Inputs must be loaded from the stored payment/refund rows before calling. */
export async function refundWithPolicy(input: {
  client: PayPalClient;
  captureId: string;
  requestId: string;
  capturedMinor: number;
  previouslyRefundedMinor: number;
  requestedMinor: number;
  currency: string;
  autoApproveBelowMinor: number;
}) {
  const decision = evaluateRefundPolicy(input);
  if (decision.verdict !== "ALLOW") return { decision, refund: null };
  const refund = await input.client.refundCapture(input.captureId, input.requestId, { amountMinor: input.requestedMinor, currency: input.currency });
  return { decision, refund };
}

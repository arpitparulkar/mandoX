export type RefundDecision = { verdict: "ALLOW" | "ESCALATE" | "BLOCK"; code: string; message: string };

export function evaluateRefundPolicy(input: {
  capturedMinor: number;
  previouslyRefundedMinor: number;
  requestedMinor: number;
  autoApproveBelowMinor: number;
}): RefundDecision {
  const values = [input.capturedMinor, input.previouslyRefundedMinor, input.requestedMinor, input.autoApproveBelowMinor];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0) || input.requestedMinor === 0) {
    return { verdict: "BLOCK", code: "INVALID_REFUND_AMOUNT", message: "Refund amounts must be positive safe minor-unit values." };
  }
  if (input.previouslyRefundedMinor > input.capturedMinor || input.requestedMinor > input.capturedMinor - input.previouslyRefundedMinor) {
    return { verdict: "BLOCK", code: "REFUND_EXCEEDS_CAPTURE", message: "Refund exceeds the captured amount remaining after prior refunds." };
  }
  if (input.requestedMinor > input.autoApproveBelowMinor) {
    return { verdict: "ESCALATE", code: "REFUND_REQUIRES_APPROVAL", message: "Refund exceeds the automatic approval threshold." };
  }
  return { verdict: "ALLOW", code: "REFUND_WITHIN_POLICY", message: "Refund is within the automatic approval threshold." };
}

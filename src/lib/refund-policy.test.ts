import { describe, expect, it } from "vitest";
import { evaluateRefundPolicy } from "@/lib/refund-policy";
import { refundWithPolicy } from "@/lib/refund-service";

describe("evaluateRefundPolicy", () => {
  it("allows within threshold, escalates over threshold and blocks over-refunds", () => {
    expect(evaluateRefundPolicy({ capturedMinor: 10_000, previouslyRefundedMinor: 0, requestedMinor: 2_000, autoApproveBelowMinor: 2_000 }).verdict).toBe("ALLOW");
    expect(evaluateRefundPolicy({ capturedMinor: 10_000, previouslyRefundedMinor: 0, requestedMinor: 2_001, autoApproveBelowMinor: 2_000 }).verdict).toBe("ESCALATE");
    expect(evaluateRefundPolicy({ capturedMinor: 10_000, previouslyRefundedMinor: 9_000, requestedMinor: 1_001, autoApproveBelowMinor: 2_000 }).verdict).toBe("BLOCK");
  });
  it("never calls PayPal when the refund is escalated or blocked", async () => {
    const refundCapture = async () => ({ refundId: "R-1", status: "COMPLETED" as const, amountMinor: 100, currency: "USD" });
    const input = { client: { refundCapture } as never, captureId: "C-1", requestId: "refund-key", capturedMinor: 10_000, previouslyRefundedMinor: 0, currency: "USD", autoApproveBelowMinor: 100 };
    const needsApproval = await refundWithPolicy({ ...input, requestedMinor: 101 });
    expect(needsApproval).toMatchObject({ decision: { verdict: "ESCALATE" }, refund: null });
    const blocked = await refundWithPolicy({ ...input, requestedMinor: 10_001 });
    expect(blocked).toMatchObject({ decision: { verdict: "BLOCK" }, refund: null });
  });
});

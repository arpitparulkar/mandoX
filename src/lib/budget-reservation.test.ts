import { describe, expect, it } from "vitest";
import { reserveProposalBudget } from "@/lib/budget-reservation";

describe("budget reservation boundary", () => {
  it("accepts only owner and proposal identifiers, never client financial fields", async () => {
    await expect(reserveProposalBudget({ userId: "not-a-uuid", proposalId: "not-a-uuid", amountMinor: 1, currency: "USD" })).rejects.toThrow("Invalid budget reservation input");
    await expect(reserveProposalBudget({ userId: "00000000-0000-4000-8000-000000000001", proposalId: "00000000-0000-4000-8000-000000000002", amountMinor: 1, currency: "USD" })).rejects.toThrow("Invalid budget reservation input");
  });
});

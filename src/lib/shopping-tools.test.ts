import { describe, expect, it, vi } from "vitest";
import { createShoppingTools } from "@/lib/shopping-tools";
import type { ProductSearchProvider } from "@/lib/product-search";
import type { Mandate, SpendState } from "@/lib/policy";

const mandate: Mandate = { status: "active", rules: {
  currency: "USD", budget_total_minor: 10_000, per_item_max_minor: 6_000, auto_approve_below_minor: 4_000,
  min_seller_rating: null, blocked_categories: [], allowed_merchants: null, max_delivery_days: null,
  max_purchases_per_hour: 3, expires_at: "2027-01-01T00:00:00.000Z",
} };
const spend: SpendState = { spentToDateMinor: 0, reservedMinor: 0, purchasesLastHour: 0, knownMerchantIds: ["shop.example"] };
const product = {
  id: "lamp-1", title: "Desk lamp", description: null, category: "Lighting", brand: null,
  imageUrl: null, sellerRating: null, deliveryDays: null,
  offers: [
    { offerId: "offer-1", merchantId: "shop.example", merchantName: "Shop", amountMinor: 2500, currency: "USD", availability: "InStock" as const, condition: null, url: "https://shop.example/lamp" },
    { offerId: "offer-2", merchantId: "other.example", merchantName: "Other", amountMinor: 2000, currency: "USD", availability: "OutOfStock" as const, condition: null, url: "https://other.example/lamp" },
  ],
};
const provider: ProductSearchProvider = {
  search: vi.fn(async () => ({ products: [product], source: "fixtures" as const })),
  getProduct: vi.fn(async () => product),
};

describe("shopping agent tools", () => {
  it("derives proposal price and merchant from the searched server product", async () => {
    const onProposal = vi.fn(async () => ({ proposalId: "proposal-1" }));
    const state = createShoppingTools({ provider, mandate, spend, onProposal });
    await state.tools[0]!.execute({ query: "desk lamp" });
    const response = await state.tools[2]!.execute({ productId: "lamp-1", quantity: 2, justification: "Needed for my desk" }) as { amountMinor: number; verdict: string };
    expect(response.amountMinor).toBe(5_000);
    expect(response.verdict).toBe("ESCALATE");
    expect(onProposal).toHaveBeenCalledWith(expect.objectContaining({ proposal: expect.objectContaining({ merchantId: "shop.example", totalMinor: 5_000, currency: "USD" }) }));
  });

  it("requires a searched product and permits only one proposal per run", async () => {
    const onProposal = vi.fn(async () => ({ proposalId: "proposal-1" }));
    const state = createShoppingTools({ provider, mandate, spend, onProposal });
    await expect(state.tools[2]!.execute({ productId: "lamp-1", quantity: 1, justification: "desk" })).rejects.toThrow("not returned");
    await state.tools[0]!.execute({ query: "desk lamp" });
    await state.tools[2]!.execute({ productId: "lamp-1", quantity: 1, justification: "desk" });
    await expect(state.tools[2]!.execute({ productId: "lamp-1", quantity: 1, justification: "again" })).rejects.toThrow("Only one proposal");
    expect(provider.getProduct).not.toHaveBeenCalled();
    expect(onProposal).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it, vi } from "vitest";
import { Channel3ProductSearchProvider, FixtureProductSearchProvider } from "@/lib/product-search";

describe("product search", () => {
  it("has a local fixture catalog with currency and price filtering", async () => {
    const provider = new FixtureProductSearchProvider();
    const result = await provider.search({ query: "desk lamp", currency: "USD", maxPriceMinor: 3_000, limit: 10 });
    expect(result.source).toBe("fixtures");
    expect(result.products.map((product) => product.id)).toContain("desk-lamp");
    expect(result.products.every((product) => product.offers.every((offer) => offer.amountMinor <= 3_000))).toBe(true);
  });

  it("maps valid Channel3 data using integer minor units and rejects unsafe offer URLs", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ products: [
      { id: "p-1", title: "Desk lamp", category: { title: "Lighting" }, offers: [
        { price: { amount: 12.34, currency: "USD" }, domain: "shop.example", url: "https://shop.example/lamp", availability: "InStock" },
        { price: { amount: 1.00, currency: "USD" }, domain: "shop.example", url: "http://shop.example/unsafe", availability: "InStock" },
      ] },
    ] }), { status: 200, headers: { "content-type": "application/json" } }));
    const provider = new Channel3ProductSearchProvider("test-key", new FixtureProductSearchProvider(), fetcher);
    const result = await provider.search({ query: "desk lamp", currency: "USD", limit: 5 });
    expect(fetcher).toHaveBeenCalledWith("https://api.trychannel3.com/v1/search", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ "x-api-key": "test-key" }) }));
    expect(result.source).toBe("channel3");
    expect(result.products[0]?.offers).toHaveLength(1);
    expect(result.products[0]?.offers[0]?.amountMinor).toBe(1234);
    expect(await provider.getProduct("p-1")).toEqual(result.products[0]);
  });

  it("falls back to fixtures when the provider is unavailable", async () => {
    const provider = new Channel3ProductSearchProvider("test-key", new FixtureProductSearchProvider(), vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")));
    const result = await provider.search({ query: "desk lamp", currency: "USD", limit: 5 });
    expect(result.source).toBe("fixtures");
    expect(result.products.length).toBeGreaterThan(0);
  });
});

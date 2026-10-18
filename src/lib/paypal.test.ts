import { describe, expect, it } from "vitest";
import { PayPalClient, createPayPalIdempotencyKey, formatMinorUnits, parseMinorUnits, type PayPalConfig } from "@/lib/paypal";
import type { Proposal } from "@/lib/policy";

const config: PayPalConfig = { environment: "sandbox", clientId: "sandbox-id", clientSecret: "sandbox-secret", webhookId: "webhook-id" };
const proposal: Proposal = {
  merchantId: "merchant-1",
  items: [{ productId: "product-1", title: "Speaker", quantity: 2, unitPriceMinor: 2_500, lineTotalMinor: 5_000 }],
  totalMinor: 5_000, currency: "USD", category: "Audio", sellerRating: 4.5, deliveryDays: 2,
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
function tokenResponse() { return response({ access_token: "access-token", expires_in: 3600, token_type: "Bearer" }); }

describe("PayPal sandbox client", () => {
  it("builds an AUTHORIZE order from validated proposal values and caches OAuth", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/v1/oauth2/token")) return tokenResponse();
      return response({ id: "ORDER-1", status: "CREATED", links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1" }] }, 201);
    };
    const client = new PayPalClient(config, fetcher);
    const result = await client.createAuthorizedOrder(proposal, "create-key-1");
    expect(result).toEqual({ orderId: "ORDER-1", approvalUrl: "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1" });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe("https://api-m.sandbox.paypal.com/v1/oauth2/token");
    expect(calls[1]?.url).toBe("https://api-m.sandbox.paypal.com/v2/checkout/orders");
    expect(calls[1]?.init?.headers).toMatchObject({ "PayPal-Request-Id": "create-key-1" });
    const payload = JSON.parse(String(calls[1]?.init?.body)) as { intent: string; purchase_units: Array<{ amount: { value: string }; items: Array<{ unit_amount: { value: string }; quantity: string }> }> };
    expect(payload.intent).toBe("AUTHORIZE");
    expect(payload.purchase_units[0]?.amount.value).toBe("50.00");
    expect(payload.purchase_units[0]?.items[0]).toMatchObject({ quantity: "2", unit_amount: { value: "25.00" } });
  });

  it("checks order approval before authorization and reconciles capture amount/currency", async () => {
    let callIndex = 0;
    const fetcher: typeof fetch = async () => {
      callIndex += 1;
      if (callIndex === 1) return tokenResponse();
      if (callIndex === 2) return response({ id: "ORDER-1", status: "APPROVED" });
      if (callIndex === 3) return response({ id: "ORDER-1", status: "COMPLETED", purchase_units: [{ payments: { authorizations: [{ id: "AUTH-1", status: "CREATED", amount: { currency_code: "USD", value: "50.00" } }] } }] });
      return response({ id: "CAPTURE-1", status: "COMPLETED", amount: { currency_code: "USD", value: "49.00" } });
    };
    const client = new PayPalClient(config, fetcher);
    const authorization = await client.authorizeApprovedOrder("ORDER-1", "authorize-1");
    expect(authorization).toMatchObject({ authorizationId: "AUTH-1", amountMinor: 5_000, currency: "USD" });
    const capture = await client.captureAndReconcile("AUTH-1", "capture-1", { amountMinor: 5_000, currency: "USD" });
    expect(capture).toMatchObject({ captureId: "CAPTURE-1", amountMinor: 4_900, matchesProposal: false, reconciliationStatus: "MISMATCH" });
  });

  it("rejects unapproved orders and production configuration", async () => {
    const fetcher: typeof fetch = async (input) => String(input).endsWith("/v1/oauth2/token") ? tokenResponse() : response({ id: "ORDER-1", status: "CREATED" });
    const client = new PayPalClient(config, fetcher);
    await expect(client.authorizeApprovedOrder("ORDER-1", "authorize-1")).rejects.toThrow("PayPal order is not approved");
    expect(() => new PayPalClient({ ...config, environment: "live" } as never)).toThrow("PayPal live environment is disabled");
  });

  it("posts raw webhook event bytes to PayPal verification and rejects invalid signatures", async () => {
    const bodies: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/v1/oauth2/token")) return tokenResponse();
      bodies.push(String(init?.body));
      return response({ verification_status: "FAILURE" });
    };
    const client = new PayPalClient(config, fetcher);
    const raw = '{ "id":"EVENT-1", "event_type":"PAYMENT.CAPTURE.COMPLETED", "resource":{} }';
    const headers = new Headers({
      "paypal-auth-algo": "SHA256withRSA",
      "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/cert-id",
      "paypal-transmission-id": "transmission-1",
      "paypal-transmission-sig": "signature",
      "paypal-transmission-time": "2026-10-18T00:00:00Z",
    });
    await expect(client.verifyWebhookSignature(raw, headers)).resolves.toMatchObject({ valid: false, event: { id: "EVENT-1" } });
    expect(bodies[0]).toContain(`"webhook_event":${raw}`);
  });

  it("accepts only PayPal SUCCESS verification and supports a partial capture refund", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/v1/oauth2/token")) return tokenResponse();
      if (url.endsWith("/verify-webhook-signature")) return response({ verification_status: "SUCCESS" });
      return response({ id: "REFUND-1", status: "COMPLETED", amount: { currency_code: "USD", value: "10.00" } });
    };
    const client = new PayPalClient(config, fetcher);
    const headers = new Headers({
      "paypal-auth-algo": "SHA256withRSA",
      "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/cert-id",
      "paypal-transmission-id": "transmission-1",
      "paypal-transmission-sig": "signature",
      "paypal-transmission-time": "2026-10-18T00:00:00Z",
    });
    await expect(client.verifyWebhookSignature('{"id":"EVENT-2","event_type":"PAYMENT.CAPTURE.COMPLETED","resource":{}}', headers)).resolves.toMatchObject({ valid: true });
    await expect(client.refundCapture("CAPTURE-1", "refund-key", { amountMinor: 1_000, currency: "USD" })).resolves.toEqual({ refundId: "REFUND-1", status: "COMPLETED", amountMinor: 1_000, currency: "USD" });
    expect(calls.at(-1)?.url).toBe("https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURE-1/refund");
    expect(calls.at(-1)?.init?.headers).toMatchObject({ "PayPal-Request-Id": "refund-key" });
  });

  it("converts minor units without floating-point arithmetic", () => {
    expect(formatMinorUnits(5_005, "USD")).toBe("50.05");
    expect(parseMinorUnits("50.05", "USD")).toBe(5_005);
    expect(formatMinorUnits(500, "JPY")).toBe("500");
    expect(parseMinorUnits("500", "JPY")).toBe(500);
    expect(formatMinorUnits(1_234, "BHD")).toBe("1.234");
    const key = createPayPalIdempotencyKey();
    expect(key).toMatch(/^[a-f0-9]{24}$/);
    expect(key.length).toBeLessThanOrEqual(25);
  });
});

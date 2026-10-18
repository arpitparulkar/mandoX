import { z } from "zod";
import { randomBytes } from "node:crypto";
import { env } from "@/lib/env";
import { ProposalSchema } from "@/lib/policy";

// PayPal official REST authentication and Orders/Payments references use the sandbox API host.
// https://developer.paypal.com/api/rest/authentication
// https://developer.paypal.com/api/rest/integration/orders-api
const API_BASE = "https://api-m.sandbox.paypal.com";
// PayPal's webhook guide documents postback verification on this sandbox host.
// https://developer.paypal.com/api/rest/webhooks/rest/
const WEBHOOK_API_BASE = "https://api.sandbox.paypal.com";
const REQUEST_ID = z.string().min(1).max(25).regex(/^[a-zA-Z0-9=,-]+$/);
const PayPalMoneySchema = z.object({ currency_code: z.string().regex(/^[A-Z]{3}$/), value: z.string().min(1).max(32) }).passthrough();
const LinkSchema = z.object({ href: z.string().url(), rel: z.string().min(1).max(50), method: z.string().optional() }).passthrough();
const OrderSchema = z.object({ id: z.string().min(1).max(200), status: z.string().min(1).max(50), links: z.array(LinkSchema).optional().default([]) }).passthrough();
const AuthorizationSchema = z.object({ id: z.string().min(1).max(200), status: z.string().min(1).max(50), amount: PayPalMoneySchema }).passthrough();
const CaptureSchema = z.object({ id: z.string().min(1).max(200), status: z.enum(["COMPLETED", "PENDING", "DECLINED", "PARTIALLY_REFUNDED", "REFUNDED", "FAILED"]), amount: PayPalMoneySchema }).passthrough();
const RefundSchema = z.object({ id: z.string().min(1).max(200), status: z.enum(["CANCELLED", "FAILED", "PENDING", "COMPLETED"]), amount: PayPalMoneySchema.optional() }).passthrough();
const TokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().int().positive().max(86_400), token_type: z.string().optional() }).passthrough();
const VerificationSchema = z.object({ verification_status: z.enum(["SUCCESS", "FAILURE"]) }).passthrough();

export const PayPalWebhookEventSchema = z.object({
  id: z.string().min(1).max(200),
  event_type: z.enum([
    "CHECKOUT.ORDER.APPROVED",
    "PAYMENT.AUTHORIZATION.CREATED",
    "PAYMENT.CAPTURE.COMPLETED",
    "PAYMENT.CAPTURE.DENIED",
    "PAYMENT.CAPTURE.REFUNDED",
  ]),
  resource: z.record(z.string(), z.unknown()),
}).passthrough();
export type PayPalWebhookEvent = z.infer<typeof PayPalWebhookEventSchema>;

export type PayPalConfig = { environment: "sandbox"; clientId: string; clientSecret: string; webhookId: string };
type TokenCache = { token: string; refreshAt: number };
type Fetcher = typeof fetch;

export class PayPalApiError extends Error {
  constructor(readonly status: number, message = "PayPal request failed") {
    super(message);
    this.name = "PayPalApiError";
  }
}

export class PayPalClient {
  private tokenCache: TokenCache | null = null;
  private tokenRequest: Promise<string> | null = null;

  constructor(
    private readonly config: PayPalConfig,
    private readonly fetcher: Fetcher = fetch,
    private readonly now: () => number = Date.now,
  ) {
    if (config.environment !== "sandbox") throw new Error("PayPal live environment is disabled");
  }

  static fromEnvironment(fetcher: Fetcher = fetch): PayPalClient {
    return new PayPalClient({
      environment: env.PAYPAL_ENV,
      clientId: env.PAYPAL_CLIENT_ID,
      clientSecret: env.PAYPAL_CLIENT_SECRET,
      webhookId: env.PAYPAL_WEBHOOK_ID,
    }, fetcher);
  }

  async createAuthorizedOrder(proposalInput: unknown, requestId: string): Promise<{ orderId: string; approvalUrl: string }> {
    const proposal = ProposalSchema.parse(proposalInput);
    const key = REQUEST_ID.parse(requestId);
    const amount = formatMinorUnits(proposal.totalMinor, proposal.currency);
    const items = proposal.items.map((item) => ({
      name: item.title.slice(0, 127),
      quantity: String(item.quantity),
      unit_amount: { currency_code: proposal.currency, value: formatMinorUnits(item.unitPriceMinor, proposal.currency) },
    }));
    const order = await this.apiRequest("POST", "/v2/checkout/orders", {
      intent: "AUTHORIZE",
      purchase_units: [{
        amount: { currency_code: proposal.currency, value: amount, breakdown: { item_total: { currency_code: proposal.currency, value: amount } } },
        items,
      }],
    }, OrderSchema, key);
    const approval = (order.links ?? []).find((link) => link.rel === "approve" || link.rel === "payer-action");
    if (!approval || !isSandboxApprovalUrl(approval.href)) throw new Error("PayPal did not return a valid sandbox approval URL");
    return { orderId: order.id, approvalUrl: approval.href };
  }

  async getOrder(orderId: string): Promise<{ id: string; status: string }> {
    return this.apiRequest("GET", `/v2/checkout/orders/${encodeURIComponent(validateResourceId(orderId))}`, undefined, OrderSchema);
  }

  async authorizeApprovedOrder(orderId: string, requestId: string): Promise<{ orderId: string; authorizationId: string; amountMinor: number; currency: string }> {
    const id = validateResourceId(orderId);
    const key = REQUEST_ID.parse(requestId);
    const order = await this.getOrder(id);
    if (order.status !== "APPROVED") throw new Error("PayPal order is not approved");
    const result = await this.apiRequest("POST", `/v2/checkout/orders/${encodeURIComponent(id)}/authorize`, {}, OrderAuthorizationResponseSchema, key);
    const firstAuthorization = result.purchase_units?.flatMap((unit) => unit.payments?.authorizations ?? [])[0];
    if (!firstAuthorization) throw new Error("PayPal authorization response did not contain an authorization");
    return {
      orderId: result.id,
      authorizationId: firstAuthorization.id,
      amountMinor: parseMinorUnits(firstAuthorization.amount.value, firstAuthorization.amount.currency_code),
      currency: firstAuthorization.amount.currency_code,
    };
  }

  async captureAuthorization(authorizationId: string, requestId: string): Promise<{ captureId: string; status: z.infer<typeof CaptureSchema>["status"]; amountMinor: number; currency: string }> {
    const result = await this.apiRequest("POST", `/v2/payments/authorizations/${encodeURIComponent(validateResourceId(authorizationId))}/capture`, {}, CaptureSchema, REQUEST_ID.parse(requestId));
    return { captureId: result.id, status: result.status, amountMinor: parseMinorUnits(result.amount.value, result.amount.currency_code), currency: result.amount.currency_code };
  }

  async captureAndReconcile(authorizationId: string, requestId: string, expected: { amountMinor: number; currency: string }) {
    const capture = await this.captureAuthorization(authorizationId, requestId);
    const matchesProposal = capture.amountMinor === expected.amountMinor && capture.currency === expected.currency;
    return { ...capture, matchesProposal, reconciliationStatus: capture.status === "COMPLETED" && !matchesProposal ? "MISMATCH" as const : capture.status };
  }

  async refundCapture(captureId: string, requestId: string, partialAmount?: { amountMinor: number; currency: string }): Promise<{ refundId: string; status: z.infer<typeof RefundSchema>["status"]; amountMinor: number | null; currency: string | null }> {
    const body = partialAmount ? {
      amount: { currency_code: partialAmount.currency, value: formatMinorUnits(partialAmount.amountMinor, partialAmount.currency) },
    } : {};
    if (partialAmount && (!Number.isSafeInteger(partialAmount.amountMinor) || partialAmount.amountMinor <= 0)) throw new TypeError("Refund amount must be positive minor units");
    const result = await this.apiRequest("POST", `/v2/payments/captures/${encodeURIComponent(validateResourceId(captureId))}/refund`, body, RefundSchema, REQUEST_ID.parse(requestId));
    return {
      refundId: result.id,
      status: result.status,
      amountMinor: result.amount ? parseMinorUnits(result.amount.value, result.amount.currency_code) : null,
      currency: result.amount?.currency_code ?? null,
    };
  }

  async verifyWebhookSignature(rawEventBody: string, headers: Headers): Promise<{ valid: boolean; event: PayPalWebhookEvent }> {
    if (rawEventBody.length > 1_000_000) throw new TypeError("Webhook payload is too large");
    let parsedEvent: PayPalWebhookEvent;
    try {
      parsedEvent = PayPalWebhookEventSchema.parse(JSON.parse(rawEventBody) as unknown);
    } catch {
      throw new TypeError("Invalid PayPal webhook event");
    }
    const headerValues = webhookHeadersSchema.safeParse({
      auth_algo: headers.get("paypal-auth-algo"),
      cert_url: headers.get("paypal-cert-url"),
      transmission_id: headers.get("paypal-transmission-id"),
      transmission_sig: headers.get("paypal-transmission-sig"),
      transmission_time: headers.get("paypal-transmission-time"),
    });
    if (!headerValues.success) return { valid: false, event: parsedEvent };
    const certUrl = new URL(headerValues.data.cert_url);
    if (certUrl.protocol !== "https:" || !["api.sandbox.paypal.com", "api-m.sandbox.paypal.com"].includes(certUrl.hostname)) return { valid: false, event: parsedEvent };

    const values = headerValues.data;
    // Preserve the original nested event bytes in the verification postback. PayPal warns
    // that parsing and re-serializing webhook_event can invalidate verification.
    const verificationBody = `{"auth_algo":${JSON.stringify(values.auth_algo)},"cert_url":${JSON.stringify(values.cert_url)},"transmission_id":${JSON.stringify(values.transmission_id)},"transmission_sig":${JSON.stringify(values.transmission_sig)},"transmission_time":${JSON.stringify(values.transmission_time)},"webhook_id":${JSON.stringify(this.config.webhookId)},"webhook_event":${rawEventBody}}`;
    const verification = await this.apiRequest("POST", "/v1/notifications/verify-webhook-signature", verificationBody, VerificationSchema, undefined, true, WEBHOOK_API_BASE);
    return { valid: verification.verification_status === "SUCCESS", event: parsedEvent };
  }

  private async accessToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.refreshAt > this.now()) return this.tokenCache.token;
    if (this.tokenRequest) return this.tokenRequest;
    this.tokenRequest = this.fetchToken();
    try {
      return await this.tokenRequest;
    } finally {
      this.tokenRequest = null;
    }
  }

  private async fetchToken(): Promise<string> {
    const authorization = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString("base64");
    const response = await this.fetchWithRetry(`${API_BASE}/v1/oauth2/token`, {
      method: "POST",
      headers: { authorization: `Basic ${authorization}`, "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: "grant_type=client_credentials",
    });
    if (!response.ok) throw new PayPalApiError(response.status);
    const token = TokenSchema.parse(await parseJsonResponse(response));
    this.tokenCache = { token: token.access_token, refreshAt: this.now() + Math.max(0, token.expires_in - 60) * 1000 };
    return token.access_token;
  }

  private async apiRequest<T>(method: "GET" | "POST", path: string, body: unknown, schema: z.ZodType<T>, requestId?: string, rawBody = false, baseUrl = API_BASE): Promise<T> {
    const token = await this.accessToken();
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: "application/json" };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      if (requestId) headers["PayPal-Request-Id"] = requestId;
    }
    const response = await this.fetchWithRetry(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: rawBody ? String(body) : JSON.stringify(body) }),
    });
    if (!response.ok) throw new PayPalApiError(response.status);
    return schema.parse(await parseJsonResponse(response));
  }

  private async fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await this.fetcher(url, { ...init, signal: AbortSignal.timeout(10_000) });
        if (response.status < 500 && response.status !== 429) return response;
        if (attempt === 2) return response;
        await response.body?.cancel();
      } catch (error) {
        lastError = error;
        if (attempt === 2) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
    }
    throw new PayPalApiError(503, lastError instanceof Error && lastError.name === "TimeoutError" ? "PayPal request timed out" : "PayPal service is temporarily unavailable");
  }
}

const OrderAuthorizationResponseSchema = z.object({
  id: z.string().min(1).max(200),
  status: z.string().min(1).max(50),
  purchase_units: z.array(z.object({
    payments: z.object({ authorizations: z.array(AuthorizationSchema).optional() }).passthrough().optional(),
  }).passthrough()).optional(),
}).passthrough();

const webhookHeadersSchema = z.object({
  auth_algo: z.string().min(1).max(100),
  cert_url: z.string().url().max(2000),
  transmission_id: z.string().min(1).max(200),
  transmission_sig: z.string().min(1).max(4000),
  transmission_time: z.string().datetime(),
});

export function formatMinorUnits(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new TypeError("Money must be a non-negative safe integer");
  const exponent = currencyExponent(currency);
  const digits = BigInt(minor).toString().padStart(exponent + 1, "0");
  if (exponent === 0) return digits;
  return `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/** Generate a fresh, opaque key that fits PayPal-Request-Id's 25-character limit. */
export function createPayPalIdempotencyKey(): string {
  return randomBytes(12).toString("hex");
}

export function parseMinorUnits(value: string, currency: string): number {
  const exponent = currencyExponent(currency);
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match || (match[2]?.length ?? 0) > exponent) throw new TypeError("PayPal returned an invalid money value");
  const fraction = (match[2] ?? "").padEnd(exponent, "0");
  const minor = BigInt(match[1]!) * BigInt(10) ** BigInt(exponent) + BigInt(fraction || "0");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("PayPal money amount is too large");
  return Number(minor);
}

function currencyExponent(currency: string): number {
  if (!/^[A-Z]{3}$/.test(currency)) throw new TypeError("Currency must be a three-letter uppercase code");
  let exponent: number;
  try {
    exponent = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    throw new TypeError("Unsupported currency code");
  }
  if (exponent > 3) throw new TypeError("Currency precision is not supported");
  return exponent;
}

function validateResourceId(value: string): string {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(value)) throw new TypeError("Invalid PayPal resource ID");
  return value;
}

function isSandboxApprovalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["www.sandbox.paypal.com", "sandbox.paypal.com"].includes(url.hostname) && url.pathname.startsWith("/checkoutnow");
  } catch {
    return false;
  }
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new PayPalApiError(response.status, "PayPal returned an invalid response");
  }
}

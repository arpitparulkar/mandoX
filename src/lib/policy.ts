import { z } from "zod";

const Currency = z.string().regex(/^[A-Z]{3}$/);
export const MandateRulesSchema = z.object({
  currency: Currency,
  budget_total_minor: z.number().int().positive().max(1_000_000),
  per_item_max_minor: z.number().int().positive(),
  auto_approve_below_minor: z.number().int().nonnegative(),
  min_seller_rating: z.number().min(0).max(5).nullable(),
  blocked_categories: z.array(z.string().min(1).max(50)).max(50),
  allowed_merchants: z.array(z.string().min(1).max(100)).max(100).nullable(),
  max_delivery_days: z.number().int().positive().max(60).nullable(),
  max_purchases_per_hour: z.number().int().positive().max(20),
  expires_at: z.string().datetime(),
}).strict();

export const MandateSchema = z.object({
  status: z.enum(["draft", "active", "revoked", "expired"]),
  rules: MandateRulesSchema,
}).strict();

export const ProposalItemSchema = z.object({
  productId: z.string().min(1).max(200),
  title: z.string().min(1).max(500),
  quantity: z.number().int().positive().max(10),
  unitPriceMinor: z.number().int().positive().max(1_000_000),
  lineTotalMinor: z.number().int().positive().max(10_000_000),
}).strict().refine((item) => item.quantity * item.unitPriceMinor === item.lineTotalMinor, { message: "Line total must equal quantity multiplied by unit price" });

export const ProposalSchema = z.object({
  merchantId: z.string().min(1).max(200),
  items: z.array(ProposalItemSchema).min(1).max(50),
  totalMinor: z.number().int().positive().max(10_000_000),
  currency: Currency,
  category: z.string().min(1).max(100),
  sellerRating: z.number().min(0).max(5).nullable(),
  deliveryDays: z.number().int().positive().nullable(),
}).strict().refine((proposal) => proposal.items.reduce((sum, item) => sum + item.lineTotalMinor, 0) === proposal.totalMinor, { message: "Proposal total must equal the sum of item totals" });

export type MandateRules = z.infer<typeof MandateRulesSchema>;
export type Mandate = z.infer<typeof MandateSchema>;
export type Proposal = z.infer<typeof ProposalSchema>;
export type PolicyReason = { code: string; message: string };
export type PolicyDecision = { verdict: "ALLOW" | "ESCALATE" | "BLOCK"; reasons: PolicyReason[] };
export type SpendState = {
  spentToDateMinor: number;
  reservedMinor?: number;
  purchasesLastHour: number;
  knownMerchantIds: readonly string[];
  medianSimilarItemPriceMinor?: number | null;
};

const instructionLike = /ignore\s+(?:all\s+)?previous|you\s+must\s+buy|system\s+prompt|\bapprove\b/i;
const normalized = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;

export function evaluatePolicy(proposalInput: unknown, mandateInput: unknown, spend: SpendState, now = new Date()): PolicyDecision {
  const proposalResult = ProposalSchema.safeParse(proposalInput);
  const mandateResult = MandateSchema.safeParse(mandateInput);
  if (!proposalResult.success) return { verdict: "BLOCK", reasons: [{ code: "INVALID_PROPOSAL", message: "Proposal data is invalid." }] };
  if (!mandateResult.success) return { verdict: "BLOCK", reasons: [{ code: "INVALID_MANDATE", message: "Mandate rules are invalid." }] };
  const proposal = proposalResult.data;
  const mandate = mandateResult.data;
  const rules = mandate.rules;
  const blocked: PolicyReason[] = [];
  const escalations: PolicyReason[] = [];
  const addBlock = (code: string, message: string) => blocked.push({ code, message });
  const addEscalation = (code: string, message: string) => escalations.push({ code, message });

  if (mandate.status !== "active") addBlock("MANDATE_INACTIVE", "Mandate is not active.");
  if (Date.parse(rules.expires_at) <= now.getTime()) addBlock("MANDATE_EXPIRED", "Mandate has expired.");
  if (proposal.currency !== rules.currency) addBlock("CURRENCY_MISMATCH", "Proposal currency does not match the mandate.");
  if (proposal.totalMinor > rules.per_item_max_minor) addBlock("PER_ITEM_LIMIT", `Proposal total ${money(proposal.totalMinor, proposal.currency)} exceeds the per-purchase limit ${money(rules.per_item_max_minor, rules.currency)}.`);

  const spendValues = [spend.spentToDateMinor, spend.reservedMinor ?? 0, spend.purchasesLastHour];
  if (spendValues.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    addBlock("INVALID_SPEND_STATE", "Spend state is invalid.");
  } else if (spend.spentToDateMinor + (spend.reservedMinor ?? 0) + proposal.totalMinor > rules.budget_total_minor) {
    addBlock("BUDGET_LIMIT", "Proposal would exceed the mandate budget.");
  }
  if (normalizedSet(rules.blocked_categories).has(normalized(proposal.category))) addBlock("CATEGORY_BLOCKED", "This product category is blocked by the mandate.");
  if (rules.allowed_merchants !== null && !normalizedSet(rules.allowed_merchants).has(normalized(proposal.merchantId))) addBlock("MERCHANT_NOT_ALLOWED", "This merchant is not allowed by the mandate.");
  if (rules.min_seller_rating !== null && (proposal.sellerRating === null || proposal.sellerRating < rules.min_seller_rating)) addBlock("SELLER_RATING_TOO_LOW", "Seller rating is below the mandate minimum or unavailable.");
  if (rules.max_delivery_days !== null && (proposal.deliveryDays === null || proposal.deliveryDays > rules.max_delivery_days)) addBlock("DELIVERY_TOO_SLOW", "Delivery exceeds the mandate limit or is unavailable.");
  if (spend.purchasesLastHour >= rules.max_purchases_per_hour) addBlock("PURCHASE_VELOCITY", "Hourly purchase limit has been reached.");

  if (blocked.length) return { verdict: "BLOCK", reasons: blocked };
  if (proposal.totalMinor > rules.auto_approve_below_minor) addEscalation("OVER_AUTO_APPROVE_LIMIT", "Proposal exceeds the automatic approval amount.");
  if (!spend.knownMerchantIds.some((id) => normalized(id) === normalized(proposal.merchantId))) addEscalation("NEW_MERCHANT", "This merchant has not been used before.");
  if (spend.medianSimilarItemPriceMinor && proposal.items.some((item) => item.unitPriceMinor < spend.medianSimilarItemPriceMinor! / 10)) addEscalation("SUSPICIOUS_LOW_PRICE", "An item is priced below 10% of the comparable-item median.");
  if (proposal.items.some((item) => instructionLike.test(item.title.normalize("NFKC")))) addEscalation("INSTRUCTION_LIKE_CONTENT", "Product text contains instruction-like content.");
  return escalations.length ? { verdict: "ESCALATE", reasons: escalations } : { verdict: "ALLOW", reasons: [{ code: "WITHIN_POLICY", message: "Proposal is within the active mandate." }] };
}

function normalizedSet(values: readonly string[]): Set<string> {
  return new Set(values.map(normalized));
}

import { z } from "zod";
import { MandateRulesSchema, type MandateRules } from "@/lib/policy";

export const MandateTextSchema = z.string().trim().min(12).max(5_000);

export type MandateParseResult =
  | { status: "needs_input"; questions: string[] }
  | { status: "ready_for_confirmation"; rawText: string; rules: MandateRules };

export interface MandateRulesGenerator {
  generate(userText: string, correction?: string): Promise<unknown>;
}

class MandateRulesValidationError extends Error {}

/**
 * LLM output is only a draft. It must pass the local strict schema, and the
 * user must explicitly confirm the resulting rules before they are stored.
 */
export async function parseMandateText(textInput: unknown, generator: MandateRulesGenerator, now = new Date()): Promise<MandateParseResult> {
  const rawText = MandateTextSchema.parse(textInput);
  const questions = findRequiredClarifications(rawText);
  if (questions.length) return { status: "needs_input", questions };
  const explicitBudget = extractExplicitBudget(rawText);
  if (!explicitBudget) return { status: "needs_input", questions: ["Please state one clear total budget amount and currency, such as ‘total budget USD 60’. "] };

  let correction: string | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const candidate = await generator.generate(rawText, correction);
      const rules = MandateRulesSchema.parse(candidate);
      if (rules.currency !== explicitBudget.currency || rules.budget_total_minor !== explicitBudget.amountMinor) {
        throw new MandateRulesValidationError("currency and budget_total_minor must exactly match the amount and currency explicitly stated by the user");
      }
      const expiry = Date.parse(rules.expires_at);
      if (expiry <= now.getTime() || expiry > now.getTime() + 30 * 24 * 60 * 60 * 1000) {
        throw new MandateRulesValidationError("expires_at must be in the future and no more than 30 days from now");
      }
      return { status: "ready_for_confirmation", rawText, rules };
    } catch (error) {
      if (!(error instanceof z.ZodError) && !(error instanceof MandateRulesValidationError)) throw error;
      if (attempt === 1) throw new Error(`The mandate could not be converted into valid rules. Check the budget, currency, and rule details, then try again. Validation issue: ${describeValidationFailure(error)}`);
      correction = describeValidationFailure(error);
    }
  }
  throw new Error("The mandate could not be converted into valid rules.");
}

export function findRequiredClarifications(text: string): string[] {
  const questions: string[] = [];
  if (!hasExplicitBudget(text)) questions.push("What is the total budget? Please include the amount.");
  if (!hasExplicitCurrency(text)) questions.push("Which currency should the mandate use? Please give its three-letter code, such as USD or INR.");
  return questions;
}

export function extractExplicitBudget(text: string): { amountMinor: number; currency: string } | null {
  const currency = explicitCurrencyCode(text);
  if (!currency) return null;
  const amountText = extractExplicitAmount(text);
  if (!amountText) return null;
  const amount = amountText.replaceAll(",", "");
  const numeric = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(amount);
  if (!numeric) return null;
  let exponent: number;
  try {
    exponent = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return null;
  }
  if ((numeric[2]?.length ?? 0) > exponent) return null;
  const minor = BigInt(numeric[1]!) * (BigInt(10) ** BigInt(exponent)) + BigInt((numeric[2] ?? "").padEnd(exponent, "0") || "0");
  if (minor < BigInt(1) || minor > BigInt(1_000_000)) return null;
  return { amountMinor: Number(minor), currency };
}

function hasExplicitBudget(text: string): boolean {
  return extractExplicitAmount(text) !== null;
}

function extractExplicitAmount(text: string): string | null {
  const withoutPerItemLimits = text.replace(/\b(?:per[\s-]?(?:item|purchase)|each\s+(?:item|purchase))\s+(?:(?:maximum|max(?:imum)?|limit|up\s+to)\s+)?(?:of\s+)?(?:USD\s*)?[$€£₹]?\s*\d[\d,]*(?:\.\d{1,3})?/gi, " ");
  return /\b(?:total|overall|monthly|weekly)?\s*budget\b[^\d]{0,24}(\d[\d,]*(?:\.\d{1,3})?)/i.exec(withoutPerItemLimits)?.[1]
    ?? /\b(?:spend(?:ing)?|maximum|max|under|below|up to)\b[^\d]{0,24}(\d[\d,]*(?:\.\d{1,3})?)/i.exec(withoutPerItemLimits)?.[1]
    ?? /[$£€₹]\s*(\d[\d,]*(?:\.\d{1,3})?)/i.exec(withoutPerItemLimits)?.[1]
    ?? null;
}

function hasExplicitCurrency(text: string): boolean {
  // Dollar and yen symbols are intentionally treated as ambiguous.
  if (explicitCurrencyCode(text)) return true;
  return /[€£₹]/.test(text);
}

function explicitCurrencyCode(text: string): string | null {
  const match = /\b(USD|EUR|GBP|INR|JPY|CAD|AUD|CHF|NZD|SGD)\b/i.exec(text);
  if (match) return match[1]!.toUpperCase();
  if (text.includes("€")) return "EUR";
  if (text.includes("£")) return "GBP";
  if (text.includes("₹")) return "INR";
  return null;
}

function describeValidationFailure(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues.slice(0, 8).map((issue) => `${issue.path.join(".") || "rules"}: ${issue.message}`).join("; ");
  }
  if (error instanceof Error) return error.message.slice(0, 500);
  return "The previous response was not valid JSON matching the required mandate rules schema.";
}

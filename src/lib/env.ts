import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  AUTH_SECRET: z.string().min(32),
  PAYPAL_ENV: z.literal("sandbox"),
  PAYPAL_CLIENT_ID: z.string().min(1),
  PAYPAL_CLIENT_SECRET: z.string().min(1),
  PAYPAL_WEBHOOK_ID: z.string().min(1),
  ANTHROPIC_API_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  ANTHROPIC_MODEL: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  CHANNEL3_API_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  AGENT_MODEL_PROVIDER: z.enum(["anthropic", "groq"]).default("anthropic"),
  GROQ_API_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  GROQ_MODEL: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  AGENT_RUNS_DISABLED: z.enum(["true", "false"]).default("true"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const keys = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Invalid environment configuration. Check: ${keys}`);
}

export const env = parsed.data;

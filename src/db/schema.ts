import { relations } from "drizzle-orm";
import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const mandateStatus = pgEnum("mandate_status", ["draft", "active", "revoked", "expired"]);
export const verdict = pgEnum("verdict", ["ALLOW", "ESCALATE", "BLOCK"]);
export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "rejected", "expired", "used"]);
export const budgetReservationStatus = pgEnum("budget_reservation_status", ["pending", "reserved", "rejected", "released", "committed"]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const mandates = pgTable("mandates", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  version: integer("version").notNull(),
  status: mandateStatus("status").default("draft").notNull(),
  rawText: text("raw_text").notNull(),
  rulesJson: jsonb("rules_json").notNull(),
  rulesHash: varchar("rules_hash", { length: 64 }).notNull(),
  budgetTotalMinor: integer("budget_total_minor").notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("mandates_user_version_unique").on(table.userId, table.version)]);

export const mandateBudgetLedger = pgTable("mandate_budget_ledger", {
  mandateId: uuid("mandate_id").primaryKey().references(() => mandates.id),
  spentTotalMinor: integer("spent_total_minor").default(0).notNull(),
  reservedTotalMinor: integer("reserved_total_minor").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  mandateId: uuid("mandate_id").notNull().references(() => mandates.id),
  taskText: text("task_text").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  llmTokensUsed: integer("llm_tokens_used").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const proposals = pgTable("proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => agentRuns.id),
  mandateId: uuid("mandate_id").notNull().references(() => mandates.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  merchantId: varchar("merchant_id", { length: 200 }).notNull(),
  itemsJson: jsonb("items_json").notNull(),
  totalMinor: integer("total_minor").notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  sellerRating: integer("seller_rating"),
  deliveryDays: integer("delivery_days"),
  proposalHash: varchar("proposal_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const budgetReservations = pgTable("budget_reservations", {
  id: uuid("id").defaultRandom().primaryKey(),
  proposalId: uuid("proposal_id").notNull().unique().references(() => proposals.id),
  mandateId: uuid("mandate_id").notNull().references(() => mandates.id),
  amountMinor: integer("amount_minor").notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  status: budgetReservationStatus("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const decisions = pgTable("decisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id),
  verdict: verdict("verdict").notNull(),
  reasonsJson: jsonb("reasons_json").notNull(),
  policyVersion: varchar("policy_version", { length: 32 }).notNull(),
  mandateRulesHash: varchar("mandate_rules_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const approvals = pgTable("approvals", {
  id: uuid("id").defaultRandom().primaryKey(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  status: approvalStatus("status").default("pending").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});

export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  paypalOrderId: varchar("paypal_order_id", { length: 200 }),
  paypalAuthorizationId: varchar("paypal_authorization_id", { length: 200 }),
  paypalCaptureId: varchar("paypal_capture_id", { length: 200 }),
  status: varchar("status", { length: 32 }).notNull(),
  amountMinor: integer("amount_minor").notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const refunds = pgTable("refunds", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentId: uuid("payment_id").notNull().references(() => payments.id),
  amountMinor: integer("amount_minor").notNull(),
  verdict: verdict("verdict").notNull(),
  paypalRefundId: varchar("paypal_refund_id", { length: 200 }),
  status: varchar("status", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const webhookEvents = pgTable("webhook_events", {
  paypalEventId: varchar("paypal_event_id", { length: 200 }).primaryKey(),
  eventType: varchar("event_type", { length: 200 }).notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  status: varchar("status", { length: 32 }).notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  seq: integer("seq").notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id),
  eventType: varchar("event_type", { length: 100 }).notNull(),
  payloadJson: jsonb("payload_json").notNull(),
  prevHash: varchar("prev_hash", { length: 64 }),
  entryHash: varchar("entry_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({ mandates: many(mandates), agentRuns: many(agentRuns) }));
export const mandatesRelations = relations(mandates, ({ one, many }) => ({
  user: one(users, { fields: [mandates.userId], references: [users.id] }),
  agentRuns: many(agentRuns),
}));

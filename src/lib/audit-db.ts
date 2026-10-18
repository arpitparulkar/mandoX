import { desc } from "drizzle-orm";
import { auditLog } from "@/db/schema";
import { db } from "@/lib/db";
import { appendAuditEvent, type AuditRecord, type AuditStore, type AuditEvent, verifyChain } from "@/lib/audit";

const store: AuditStore = {
  async latest() {
    const [row] = await db.select({ seq: auditLog.seq, entryHash: auditLog.entryHash }).from(auditLog).orderBy(desc(auditLog.seq)).limit(1);
    return row ?? null;
  },
  async insert(record) {
    await db.insert(auditLog).values(record);
  },
};

export function writeAuditEvent(event: AuditEvent, now = new Date()): Promise<AuditRecord> {
  return appendAuditEvent(store, event, now);
}

export async function verifyAuditLog(): Promise<ReturnType<typeof verifyChain>> {
  const rows = await db.select().from(auditLog).orderBy(auditLog.seq);
  return verifyChain(rows);
}

import { createHash } from "node:crypto";

export type AuditRecord = {
  seq: number;
  userId: string;
  eventType: string;
  payloadJson: unknown;
  prevHash: string | null;
  entryHash: string;
  createdAt: Date;
};

export type AuditEvent = { userId: string; eventType: string; payload: unknown };
export interface AuditStore {
  latest(): Promise<Pick<AuditRecord, "seq" | "entryHash"> | null>;
  insert(record: AuditRecord): Promise<void>;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Audit payload contains a non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
  }
  throw new TypeError("Audit payload must be JSON-serializable");
}

export function hashAuditRecord(record: Pick<AuditRecord, "seq" | "payloadJson" | "prevHash" | "createdAt">): string {
  const material = `${record.prevHash ?? ""}${canonicalJson(record.payloadJson)}${record.seq}${record.createdAt.toISOString()}`;
  return createHash("sha256").update(material, "utf8").digest("hex");
}

export async function appendAuditEvent(store: AuditStore, event: AuditEvent, now = new Date(), maxRetries = 64): Promise<AuditRecord> {
  if (!event.userId || !event.eventType) throw new TypeError("Audit event requires a user and event type");
  const payloadJson = { eventType: event.eventType, userId: event.userId, data: event.payload };
  canonicalJson(payloadJson);
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const head = await store.latest();
    const record: AuditRecord = {
      seq: (head?.seq ?? 0) + 1,
      userId: event.userId,
      eventType: event.eventType,
      payloadJson,
      prevHash: head?.entryHash ?? null,
      createdAt: new Date(now.getTime() + attempt),
      entryHash: "",
    };
    record.entryHash = hashAuditRecord(record);
    try {
      await store.insert(record);
      return record;
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === maxRetries - 1) throw error;
    }
  }
  throw new Error("Could not append audit event after retrying concurrent writes");
}

export function verifyChain(records: readonly AuditRecord[]): { valid: boolean; checked: number; error?: string } {
  let previousHash: string | null = null;
  let expectedSeq = 1;
  for (const record of records) {
    if (record.seq !== expectedSeq) return { valid: false, checked: expectedSeq - 1, error: `Expected sequence ${expectedSeq}, got ${record.seq}.` };
    if (record.prevHash !== previousHash) return { valid: false, checked: expectedSeq - 1, error: `Previous hash mismatch at sequence ${record.seq}.` };
    if (!record.payloadJson || typeof record.payloadJson !== "object" || Array.isArray(record.payloadJson)) return { valid: false, checked: expectedSeq - 1, error: `Audit payload is invalid at sequence ${record.seq}.` };
    const payload = record.payloadJson as Record<string, unknown>;
    if (payload.userId !== record.userId || payload.eventType !== record.eventType) return { valid: false, checked: expectedSeq - 1, error: `Audit metadata mismatch at sequence ${record.seq}.` };
    if (hashAuditRecord(record) !== record.entryHash) return { valid: false, checked: expectedSeq - 1, error: `Entry hash mismatch at sequence ${record.seq}.` };
    previousHash = record.entryHash;
    expectedSeq += 1;
  }
  return { valid: true, checked: records.length };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === "23505") return true;
  return candidate.cause !== error && isUniqueViolation(candidate.cause);
}

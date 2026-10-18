import { describe, expect, it } from "vitest";
import { appendAuditEvent, type AuditRecord, type AuditStore, verifyChain } from "@/lib/audit";

class MemoryAuditStore implements AuditStore {
  records: AuditRecord[] = [];
  async latest() {
    const row = this.records.at(-1);
    return row ? { seq: row.seq, entryHash: row.entryHash } : null;
  }
  async insert(record: AuditRecord) {
    if (this.records.some((item) => item.seq === record.seq)) throw Object.assign(new Error("duplicate sequence"), { code: "23505" });
    this.records.push(record);
    this.records.sort((a, b) => a.seq - b.seq);
  }
}

describe("audit hash chain", () => {
  it("appends verifiable events and detects payload tampering", async () => {
    const store = new MemoryAuditStore();
    await appendAuditEvent(store, { userId: "user-1", eventType: "PROPOSAL_CREATED", payload: { totalMinor: 500, currency: "USD" } });
    await appendAuditEvent(store, { userId: "user-1", eventType: "POLICY_DECIDED", payload: { verdict: "ALLOW" } });
    expect(verifyChain(store.records)).toEqual({ valid: true, checked: 2 });
    const tampered = store.records.map((record, index) => index === 0 ? { ...record, payloadJson: { eventType: record.eventType, userId: record.userId, data: { totalMinor: 1 } } } : record);
    expect(verifyChain(tampered).valid).toBe(false);
  });
  it("serializes concurrent appends by retrying a sequence collision", async () => {
    const store = new MemoryAuditStore();
    const results = await Promise.all(Array.from({ length: 12 }, (_, index) => appendAuditEvent(store, { userId: "user-1", eventType: "TEST", payload: { index } })));
    expect(results).toHaveLength(12);
    expect(verifyChain(store.records)).toEqual({ valid: true, checked: 12 });
  });
});

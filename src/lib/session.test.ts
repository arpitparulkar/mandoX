import { describe, expect, it } from "vitest";
import { createSessionToken, DEMO_USER_ID, verifySessionToken } from "@/lib/session";

describe("demo session tokens", () => {
  it("creates a valid token for the demo identity", () => {
    const now = Date.now();
    const token = createSessionToken(now);
    expect(verifySessionToken(token, now)?.sub).toBe(DEMO_USER_ID);
  });

  it("rejects expired and modified tokens", () => {
    const now = Date.now();
    const token = createSessionToken(now);
    expect(verifySessionToken(token, now + 9 * 60 * 60 * 1000)).toBeNull();
    expect(verifySessionToken(`${token}x`, now)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/lib/route-access";

describe("public route allowlist", () => {
  it("allows the landing page and explicit bootstrap endpoints", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/api/demo-login")).toBe(true);
    expect(isPublicPath("/api/health")).toBe(true);
  });
  it("keeps application APIs behind session authentication", () => {
    expect(isPublicPath("/api/mandates")).toBe(false);
    expect(isPublicPath("/dashboard")).toBe(false);
  });
});

import { NextRequest, NextResponse } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function enforceSameOrigin(request: NextRequest): NextResponse | null {
  if (request.nextUrl.pathname === "/api/paypal/webhook") return null;
  if (!MUTATING_METHODS.has(request.method)) return null;
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    if (new URL(origin).host !== host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

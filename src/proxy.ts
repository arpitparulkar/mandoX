import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { enforceSameOrigin } from "@/lib/request-security";
import { verifySessionToken } from "@/lib/session";

export function proxy(request: NextRequest) {
  const originResponse = enforceSameOrigin(request);
  if (originResponse) return originResponse;
  if (request.nextUrl.pathname !== "/api/demo-login" && request.nextUrl.pathname !== "/api/health") {
    const token = request.cookies.get("mandate_session")?.value;
    if (!token || !verifySessionToken(token)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const nonce = randomBytes(16).toString("base64");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}' 'unsafe-inline'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", csp);
  requestHeaders.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

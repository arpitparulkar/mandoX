import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, sessionCookie } from "@/lib/session";

const inputSchema = z.object({ email: z.string().email().max(320) }).strict();
const DEMO_EMAIL = "judge@mandate.local";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > 1024) {
      await reader.cancel();
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    chunks.push(value);
  }
  let input: unknown;
  try { input = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown; } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success || parsed.data.email.toLowerCase() !== DEMO_EMAIL) {
    return NextResponse.json({ error: "Demo login unavailable" }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookie.name, createSessionToken(), sessionCookie);
  return response;
}

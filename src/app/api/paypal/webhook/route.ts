import { NextResponse } from "next/server";
import { PayPalClient } from "@/lib/paypal";
import { processPayPalWebhookEvent } from "@/lib/paypal-webhook";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > 1_000_000) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  try {
    const rawBody = await readLimitedBody(request, 1_000_000);
    const verification = await PayPalClient.fromEnvironment().verifyWebhookSignature(rawBody, request.headers);
    if (!verification.valid) return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
    const result = await processPayPalWebhookEvent(verification.event);
    if (result.status === "in_progress") return NextResponse.json({ error: "Webhook is being processed" }, { status: 503 });
    return NextResponse.json({ status: result.status }, { status: 200 });
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

async function readLimitedBody(request: Request, limit: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RangeError("Webhook payload is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

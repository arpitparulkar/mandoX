import { NextResponse } from "next/server";
import { z } from "zod";
import { AnthropicMandateRulesGenerator } from "@/lib/anthropic-mandate-client";
import { GroqMandateRulesGenerator } from "@/lib/groq-agent-client";
import { env } from "@/lib/env";
import { parseMandateText } from "@/lib/mandate-parser";

export const runtime = "nodejs";

const RequestSchema = z.object({ text: z.string() }).strict();

export async function POST(request: Request) {
  try {
    const raw = await readJson(request, 6_000);
    const parsedRequest = RequestSchema.parse(raw);
    const generator = env.AGENT_MODEL_PROVIDER === "groq"
      ? env.GROQ_API_KEY && env.GROQ_MODEL ? new GroqMandateRulesGenerator(env.GROQ_API_KEY, env.GROQ_MODEL) : null
      : env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL ? new AnthropicMandateRulesGenerator(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL) : null;
    if (!generator) return NextResponse.json({ error: "Configure the selected provider: GROQ_API_KEY and GROQ_MODEL, or ANTHROPIC_API_KEY and ANTHROPIC_MODEL." }, { status: 503 });
    const result = await parseMandateText(parsedRequest.text, generator);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    if (error instanceof z.ZodError || error instanceof TypeError) return NextResponse.json({ error: "Enter a valid mandate between 12 and 5,000 characters." }, { status: 400 });
    const message = error instanceof Error ? error.message : "Mandate parsing failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

async function readJson(request: Request, limit: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError("Request body is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RangeError("Request body is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new TypeError("Request body must be valid JSON.");
  }
}

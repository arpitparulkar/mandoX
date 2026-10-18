import { z } from "zod";
import type { AgentMessage, AgentModel, AgentModelResult, AgentToolDefinition } from "@/lib/agent-orchestrator";

const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const ResponseSchema = z.object({
  content: z.array(z.record(z.string(), z.unknown()).refine((block) => typeof block.type === "string")),
  stop_reason: z.string().min(1),
  usage: z.object({ input_tokens: z.number().int().nonnegative().optional(), output_tokens: z.number().int().nonnegative().optional() }).passthrough().optional(),
}).passthrough();

// Anthropic Messages tool-use request shape follows the official guide:
// https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview
export class AnthropicAgentModel implements AgentModel {
  constructor(private readonly apiKey: string, private readonly model: string, private readonly fetcher: typeof fetch = fetch) {}

  async respond(messages: AgentMessage[], tools: AgentToolDefinition[], system: string): Promise<AgentModelResult> {
    const response = await this.fetcher(ANTHROPIC_MESSAGES_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1_200,
        system,
        messages,
        tools: tools.map((tool) => ({ ...tool, strict: true })),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("The shopping agent model is temporarily unavailable.");
    }
    let body: unknown;
    try { body = await response.json() as unknown; }
    catch { throw new Error("The shopping agent model returned an invalid response."); }
    const parsed = ResponseSchema.safeParse(body);
    if (!parsed.success) throw new Error("The shopping agent model returned an invalid response.");
    return { content: parsed.data.content, stop_reason: parsed.data.stop_reason, tokensUsed: (parsed.data.usage?.input_tokens ?? 0) + (parsed.data.usage?.output_tokens ?? 0) };
  }
}

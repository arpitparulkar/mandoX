import { describe, expect, it, vi } from "vitest";
import { GroqAgentModel, GroqMandateRulesGenerator } from "@/lib/groq-agent-client";
import type { AgentMessage, AgentToolDefinition } from "@/lib/agent-orchestrator";

const tool: AgentToolDefinition = { name: "search_products", description: "Search catalog", input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false } };

describe("Groq provider adapters", () => {
  it("maps Chat Completions function calls to the shared tool-loop format", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "I will search.", tool_calls: [{ id: "call-1", type: "function", function: { name: "search_products", arguments: "{\"query\":\"lamp\"}" } }] }, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 20, completion_tokens: 8 },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const model = new GroqAgentModel("test-key", "openai/gpt-oss-120b", fetcher);
    const result = await model.respond([{ role: "user", content: "Find a lamp" }], [tool], "System instructions");
    expect(fetcher).toHaveBeenCalledWith("https://api.groq.com/openai/v1/chat/completions", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ authorization: "Bearer test-key" }),
    }));
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { model: string; messages: Array<{ role: string; content: string }>; tools: Array<{ function: { name: string; parameters: unknown } }> };
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.messages[0]).toEqual({ role: "system", content: "System instructions" });
    expect(body.tools[0]?.function).toEqual({ name: "search_products", description: "Search catalog", parameters: tool.input_schema });
    expect(result.content).toEqual([{ type: "text", text: "I will search." }, { type: "tool_use", id: "call-1", name: "search_products", input: { query: "lamp" } }]);
    expect(result.tokensUsed).toBe(28);
  });

  it("converts prior tool calls and results to OpenAI-compatible message history", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "Done." }, finish_reason: "stop" }] }), { status: 200 }));
    const history: AgentMessage[] = [
      { role: "user", content: "Find a lamp" },
      { role: "assistant", content: [{ type: "tool_use", id: "call-1", name: "search_products", input: { query: "lamp" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-1", content: "{\"count\":1}" }] },
    ];
    await new GroqAgentModel("test-key", "test-model", fetcher).respond(history, [tool], "system");
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { messages: Array<Record<string, unknown>> };
    expect(body.messages.slice(1)).toEqual([
      { role: "user", content: "Find a lamp" },
      { role: "assistant", content: null, tool_calls: [{ id: "call-1", type: "function", function: { name: "search_products", arguments: "{\"query\":\"lamp\"}" } }] },
      { role: "tool", tool_call_id: "call-1", content: "{\"count\":1}" },
    ]);
  });

  it("uses JSON mode for mandate drafts and returns data for local validation", async () => {
    const rules = { currency: "USD", budget_total_minor: 5000 };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(rules) } }] }), { status: 200 }));
    const result = await new GroqMandateRulesGenerator("test-key", "openai/gpt-oss-120b", fetcher).generate("Total budget USD 50");
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { response_format: { type: string }; messages: Array<{ role: string; content: string }> };
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[1]?.content).toContain("<mandate_text>Total budget USD 50</mandate_text>");
    expect(result).toEqual(rules);
  });
});

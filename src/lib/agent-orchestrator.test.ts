import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgentToolLoop, type AgentModel, type AgentTool } from "@/lib/agent-orchestrator";
import { z } from "zod";

function reply(content: Array<Record<string, unknown>>, stop_reason = "end_turn") {
  return { content, stop_reason, tokensUsed: 12 };
}

const tool: AgentTool = {
  name: "lookup",
  description: "Lookup an item",
  input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
  schema: z.object({ id: z.string().min(1) }).strict(),
  execute: vi.fn(async ({ id }) => ({ id })),
};

describe("agent tool loop", () => {
  beforeEach(() => vi.clearAllMocks());

  it("validates calls and returns a bounded summary with token accounting", async () => {
    const model: AgentModel = { respond: vi.fn().mockResolvedValueOnce(reply([{ type: "tool_use", id: "t1", name: "lookup", input: { id: "desk-lamp" } }], "tool_use")).mockResolvedValueOnce(reply([{ type: "text", text: "Found it." }])) };
    const result = await runAgentToolLoop({ task: "Find a desk lamp", model, tools: [tool] });
    expect(result.summary).toBe("Found it.");
    expect(result.steps).toEqual([{ tool: "lookup", status: "complete", summary: "Completed lookup." }]);
    expect(result.tokensUsed).toBe(24);
    expect(tool.execute).toHaveBeenCalledWith({ id: "desk-lamp" });
  });

  it("rejects tools outside the allowlist and invalid arguments", async () => {
    const model: AgentModel = { respond: vi.fn().mockResolvedValueOnce(reply([
      { type: "tool_use", id: "t1", name: "checkout", input: {} },
      { type: "tool_use", id: "t2", name: "lookup", input: { id: "" } },
    ], "tool_use")).mockResolvedValueOnce(reply([{ type: "text", text: "No purchase was made." }])) };
    const result = await runAgentToolLoop({ task: "Find a desk lamp", model, tools: [tool] });
    expect(result.steps.map((step) => step.status)).toEqual(["invalid", "invalid"]);
    expect(tool.execute).not.toHaveBeenCalled();
  });

  it("stops tool execution at the configured limit", async () => {
    const model: AgentModel = { respond: vi.fn().mockResolvedValue(reply([{ type: "tool_use", id: "t1", name: "lookup", input: { id: "x" } }], "tool_use")) };
    const result = await runAgentToolLoop({ task: "Find a desk lamp", model, tools: [tool], maxToolCalls: 1 });
    expect(result.steps).toHaveLength(1);
    expect(model.respond).toHaveBeenCalledTimes(2);
  });

  it("stops after exceeding the cumulative token budget", async () => {
    const model: AgentModel = { respond: vi.fn().mockResolvedValue(reply([{ type: "text", text: "Too much." }])) };
    const result = await runAgentToolLoop({ task: "Find a desk lamp", model, tools: [tool], maxTokens: 10 });
    expect(result.summary).toContain("token limit");
    expect(result.tokensUsed).toBe(12);
    expect(model.respond).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it, vi } from "vitest";
import type { LLMProvider, ChatMessage, LLMResponse } from "@agent-platform/llm";
import { InMemoryToolAuditLogger } from "../src/audit/logger.js";
import { runAgentTurn } from "../src/runtime/runner.js";
import { ToolRegistry } from "../src/tools/registry.js";
import { createTestConnector, createTestTool, testCtx } from "./helpers.js";

function createMockLlm(responses: LLMResponse[]): LLMProvider {
  const chat = vi.fn();
  for (const response of responses) {
    chat.mockResolvedValueOnce(response);
  }
  return { chat };
}

describe("runAgentTurn (unit)", () => {
  const baseCtx = {
    ...testCtx,
    sessionId: "session_test",
    maxSteps: 5,
    timeoutMs: 30_000,
  };

  it("returns assistant text when the LLM does not request tools", async () => {
    const llm = createMockLlm([
      { text: "There are 3 rebate programs available." },
    ]);
    const registry = new ToolRegistry();
    const audit = new InMemoryToolAuditLogger();

    const result = await runAgentTurn(baseCtx, {
      llm,
      registry,
      audit,
      loadHistory: async () => [
        { role: "user", content: "What programs exist?" },
      ],
    });

    expect(result).toEqual({
      assistantMessage: "There are 3 rebate programs available.",
      stepsUsed: 1,
      toolCallsExecuted: 0,
    });
    expect(audit.entries).toHaveLength(0);
    expect(llm.chat).toHaveBeenCalledOnce();
  });

  it("executes tool calls, appends tool results, and asks the LLM again", async () => {
    const handler = vi.fn().mockResolvedValue({
      data: [{ id: "p1", name: "Turf Replacement" }],
    });
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "list_programs",
          handler,
        }),
      ]),
    ]);

    const llm = createMockLlm([
      {
        toolCalls: [
          {
            id: "call_1",
            name: "list_programs",
            args: { value: "first" },
          },
        ],
      },
      { text: "You have one program: Turf Replacement." },
    ]);

    const history: ChatMessage[] = [
      { role: "user", content: "What programs exist?" },
    ];

    const result = await runAgentTurn(baseCtx, {
      llm,
      registry,
      audit: new InMemoryToolAuditLogger(),
      loadHistory: async () => history,
    });

    expect(handler).toHaveBeenCalledOnce();
    expect(history).toEqual([
      { role: "user", content: "What programs exist?" },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          {
            id: "call_1",
            name: "list_programs",
            args: { value: "first" },
          },
        ],
      },
      {
        role: "tool",
        content: JSON.stringify({
          data: [{ id: "p1", name: "Turf Replacement" }],
        }),
        name: "list_programs",
        toolCallId: "call_1",
      },
    ]);
    expect(result).toEqual({
      assistantMessage: "You have one program: Turf Replacement.",
      stepsUsed: 2,
      toolCallsExecuted: 1,
    });
    expect(llm.chat).toHaveBeenCalledTimes(2);
  });

  it("records audit rows for each tool invocation", async () => {
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "list_programs",
          handler: vi.fn().mockResolvedValue({ ok: true }),
        }),
      ]),
    ]);

    const audit = new InMemoryToolAuditLogger();
    const llm = createMockLlm([
      {
        toolCalls: [
          {
            id: "call_1",
            name: "list_programs",
            args: { value: "test" },
          },
        ],
      },
      { text: "Done." },
    ]);

    await runAgentTurn(baseCtx, {
      llm,
      registry,
      audit,
      loadHistory: async () => [{ role: "user", content: "Go" }],
    });

    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({
      sessionId: "session_test",
      toolName: "list_programs",
      inputJson: { value: "test" },
      outputJson: { ok: true },
      status: "completed",
      readOnly: true,
    });
    expect(audit.entries[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("records failed tool output and lets the LLM continue", async () => {
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "list_programs",
          handler: vi.fn().mockRejectedValue(new Error("upstream failed")),
        }),
      ]),
    ]);

    const audit = new InMemoryToolAuditLogger();
    const llm = createMockLlm([
      {
        toolCalls: [
          {
            id: "call_1",
            name: "list_programs",
            args: { value: "test" },
          },
        ],
      },
      { text: "The upstream service failed, please try again later." },
    ]);

    const result = await runAgentTurn(baseCtx, {
      llm,
      registry,
      audit,
      loadHistory: async () => [{ role: "user", content: "Go" }],
    });

    expect(result.assistantMessage).toBe(
      "The upstream service failed, please try again later.",
    );
    expect(audit.entries[0]).toMatchObject({
      status: "failed",
      outputJson: {
        ok: false,
        message: "upstream failed",
        name: "Error",
      },
    });
    expect(llm.chat).toHaveBeenCalledTimes(2);
  });

  it("returns a helpful message when max steps is exceeded", async () => {
    const handler = vi.fn().mockResolvedValue({ ok: true });
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "list_programs",
          handler,
        }),
      ]),
    ]);

    const llm = createMockLlm([
      {
        toolCalls: [
          { id: "call_1", name: "list_programs", args: { value: "a" } },
        ],
      },
      {
        toolCalls: [
          { id: "call_2", name: "list_programs", args: { value: "b" } },
        ],
      },
    ]);

    const result = await runAgentTurn(
      { ...baseCtx, maxSteps: 2 },
      {
        llm,
        registry,
        audit: new InMemoryToolAuditLogger(),
        loadHistory: async () => [{ role: "user", content: "Loop forever" }],
      },
    );

    expect(result.assistantMessage).toContain("more steps than allowed");
    expect(result.stepsUsed).toBe(2);
    expect(result.toolCallsExecuted).toBe(2);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("returns a timeout message instead of throwing", async () => {
    let ticks = 0;
    const llm: LLMProvider = {
      chat: vi.fn(async () => ({ text: "late reply" })),
    };

    const result = await runAgentTurn(
      {
        ...baseCtx,
        timeoutMs: 30_000,
        now: () => {
          ticks++;
          return ticks === 1 ? 0 : 31_000;
        },
      },
      {
        llm,
        registry: new ToolRegistry(),
        audit: new InMemoryToolAuditLogger(),
        loadHistory: async () => [{ role: "user", content: "Slow request" }],
      },
    );

    expect(result).toEqual({
      assistantMessage: "Sorry, that request timed out. Please try again.",
      stepsUsed: 0,
      toolCallsExecuted: 0,
    });
    expect(llm.chat).not.toHaveBeenCalled();
  });
});

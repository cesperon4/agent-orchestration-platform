import type { LLMProvider, ChatMessage } from "@agent-platform/llm";
import type { ConnectorContext } from "@agent-platform/connector-sdk";
import type { ToolRegistry } from "../tools/registry.js";
import type { ToolAuditLogger } from "../audit/logger.js";

export class MaxStepsExceededError extends Error {
  constructor(public readonly maxSteps: number) {
    super(`Agent exceeded max steps (${maxSteps})`);
    this.name = "MaxStepsExceededError";
  }
}

export type RunContext = ConnectorContext & {
  sessionId: string;
  maxSteps?: number;
  timeoutMs?: number;
  now?: () => number;
};

export type TurnResult = {
  assistantMessage: string;
  stepsUsed: number;
  toolCallsExecuted: number;
};

export type AgentTurnLogger = {
  debug: (data: Record<string, unknown>, message: string) => void;
  info: (data: Record<string, unknown>, message: string) => void;
};

const noopLogger: AgentTurnLogger = {
  debug: () => {},
  info: () => {},
};

export type RunAgentTurnDeps = {
  llm: LLMProvider;
  registry: ToolRegistry;
  audit: ToolAuditLogger;
  loadHistory: (sessionId: string) => Promise<ChatMessage[]>;
  logger?: AgentTurnLogger;
};

function isReadOnlyTool(registry: ToolRegistry, toolName: string): boolean {
  return registry.getTool(toolName)?.readOnly ?? false;
}

function formatToolError(error: unknown) {
  if (error instanceof Error) {
    return {
      ok: false,
      message: error.message,
      name: error.name,
    };
  }

  return {
    ok: false,
    message: String(error),
  };
}

export async function runAgentTurn(
  ctx: RunContext,
  deps: RunAgentTurnDeps,
): Promise<TurnResult> {
  const maxSteps = ctx.maxSteps ?? 5;
  const timeoutMs = ctx.timeoutMs ?? 30_000;
  const now = ctx.now ?? Date.now;
  const deadline = now() + timeoutMs;
  const log = deps.logger ?? noopLogger;

  const history = await deps.loadHistory(ctx.sessionId);
  const tools = deps.registry.listToolSchemas();
  let steps = 0;
  let toolCallsExecuted = 0;

  log.info(
    {
      sessionId: ctx.sessionId,
      tenantSlug: ctx.tenantSlug,
      maxSteps,
      timeoutMs,
      historyLength: history.length,
      availableTools: tools.map((tool) => tool.name),
    },
    "agent turn started",
  );

  while (steps < maxSteps) {
    if (now() > deadline) {
      log.info(
        {
          sessionId: ctx.sessionId,
          stepsUsed: steps,
          toolCallsExecuted,
          timeoutMs,
        },
        "agent turn timed out",
      );
      return {
        assistantMessage: "Sorry, that request timed out. Please try again.",
        stepsUsed: steps,
        toolCallsExecuted,
      };
    }

    steps++;
    log.debug(
      { sessionId: ctx.sessionId, step: steps, messageCount: history.length },
      "calling llm",
    );
    const response = await deps.llm.chat({ messages: history, tools });

    if (!response.toolCalls?.length) {
      log.info(
        {
          sessionId: ctx.sessionId,
          stepsUsed: steps,
          toolCallsExecuted,
          contentLength: response.text?.length ?? 0,
        },
        "agent turn produced final answer",
      );
      return {
        assistantMessage: response.text ?? "I don't have a response right now.",
        stepsUsed: steps,
        toolCallsExecuted,
      };
    }

    log.info(
      {
        sessionId: ctx.sessionId,
        step: steps,
        toolCalls: response.toolCalls.map((call) => call.name),
      },
      "llm requested tool calls",
    );

    history.push({
      role: "assistant",
      content: response.text ?? "",
      toolCalls: response.toolCalls,
    });

    for (const call of response.toolCalls) {
      toolCallsExecuted++;
      const readOnly = isReadOnlyTool(deps.registry, call.name);
      log.debug(
        {
          sessionId: ctx.sessionId,
          step: steps,
          toolName: call.name,
          readOnly,
          args: call.args,
        },
        "tool call started",
      );

      const auditId = await deps.audit.start({
        sessionId: ctx.sessionId,
        toolName: call.name,
        inputJson: call.args,
        readOnly,
      });

      const started = now();
      try {
        const result = await deps.registry.execute(call.name, call.args, ctx);
        const durationMs = now() - started;
        await deps.audit.finish(auditId, {
          outputJson: result,
          durationMs,
          status: "completed",
        });

        log.info(
          {
            sessionId: ctx.sessionId,
            step: steps,
            toolName: call.name,
            durationMs,
            status: "completed",
          },
          "tool call completed",
        );

        history.push({
          role: "tool",
          content: JSON.stringify(result),
          name: call.name,
          toolCallId: call.id,
        });
      } catch (error) {
        const durationMs = now() - started;
        const toolError = formatToolError(error);
        await deps.audit.finish(auditId, {
          outputJson: toolError,
          durationMs,
          status: "failed",
        });

        log.info(
          {
            sessionId: ctx.sessionId,
            step: steps,
            toolName: call.name,
            durationMs,
            status: "failed",
            error: toolError.message,
          },
          "tool call failed",
        );

        history.push({
          role: "tool",
          content: JSON.stringify(toolError),
          name: call.name,
          toolCallId: call.id,
        });
      }
    }
  }

  log.info(
    { sessionId: ctx.sessionId, stepsUsed: steps, toolCallsExecuted, maxSteps },
    "agent turn exceeded max steps",
  );

  return {
    assistantMessage:
      "I needed more steps than allowed to finish. Try a simpler question or ask me to do one thing at a time.",
    stepsUsed: steps,
    toolCallsExecuted,
  };
}

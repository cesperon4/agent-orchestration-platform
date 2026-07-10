import type {
  Connector,
  ConnectorContext,
  ToolDefinition,
} from "@agent-platform/connector-sdk";
import type {
  JsonSchema,
  ToolParameters,
  ToolSchema,
} from "@agent-platform/llm";
import { normalizeJsonSchema } from "@agent-platform/llm";
import { zodToJsonSchema } from "zod-to-json-schema";
import { z } from "zod";

export class ToolNotFoundError extends Error {
  constructor(name: string) {
    super(`Tool not found: ${name}`);
    this.name = "ToolNotFoundError";
  }
}

function toToolParameters(schema: z.ZodType, toolName: string): ToolParameters {
  const json = normalizeJsonSchema(
    zodToJsonSchema(schema, {
      target: "openApi3",
      $refStrategy: "none",
    }) as JsonSchema,
  );

  if (json.type !== "object" || !json.properties) {
    throw new Error(
      `Tool "${toolName}" must declare an object input schema, received type: ${
        JSON.stringify(json.type) ?? "unknown"
      }`,
    );
  }

  return json as ToolParameters;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  registerFromConnectors(connectors: Connector[]) {
    for (const connector of connectors) {
      this.registerTools(connector.getTools());
    }
  }

  registerTools(tools: ToolDefinition[]) {
    for (const tool of tools) {
      if (this.tools.has(tool.name)) {
        throw new Error(`Duplicate tool name: ${tool.name}`);
      }
      this.tools.set(tool.name, tool);
    }
  }

  getTool(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  listToolSchemas(): ToolSchema[] {
    return [...this.tools.values()].map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: toToolParameters(tool.inputSchema, tool.name),
    }));
  }

  async execute(name: string, args: unknown, ctx: ConnectorContext) {
    const tool = this.tools.get(name);
    if (!tool) throw new ToolNotFoundError(name);

    const parsed = tool.inputSchema.parse(args); // never trust LLM args
    return tool.handler(parsed, ctx);
  }
}

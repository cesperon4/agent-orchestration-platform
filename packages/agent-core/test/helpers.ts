import { z } from "zod";
import type { Connector, ConnectorContext, ToolDefinition } from "@agent-platform/connector-sdk";

export const testCtx: ConnectorContext = {
  tenantId: "tenant_test",
  tenantSlug: "acwd-demo",
  requestId: "req_test",
};

export function createTestTool(
  overrides: Partial<ToolDefinition> & Pick<ToolDefinition, "name" | "handler">,
): ToolDefinition {
  return {
    description: `${overrides.name} description`,
    inputSchema: z.object({ value: z.string() }),
    readOnly: true,
    ...overrides,
  };
}

export function createTestConnector(
  tools: ToolDefinition[],
  name = "test-connector",
): Connector {
  return {
    name,
    displayName: "Test Connector",
    getTools: () => tools,
    healthCheck: async () => ({ ok: true }),
  };
}

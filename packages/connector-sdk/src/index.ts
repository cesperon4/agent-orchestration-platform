import type { z } from "zod";

export type ConnectorContext = {
  tenantId: string;
  tenantSlug: string;
  requestId?: string;
};

export type ToolDefinition<TInput extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  inputSchema: TInput;
  readOnly: boolean;
  handler: (input: z.infer<TInput>, ctx: ConnectorContext) => Promise<unknown>;
};

export interface Connector {
  readonly name: string;
  readonly displayName: string;
  getTools(): ToolDefinition[];
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
}

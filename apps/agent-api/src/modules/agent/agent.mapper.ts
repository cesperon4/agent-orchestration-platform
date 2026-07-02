import type { AgentMessage, AgentSession, Tenant } from "../../generated/prisma/client.js";
import type { z } from "zod";
import type { agentMessageSchema, agentSessionSchema } from "./agent.schema.js";

type AgentMessageResponse = z.infer<typeof agentMessageSchema>;
type AgentSessionResponse = z.infer<typeof agentSessionSchema>;

export function mapMessageToResponse(
  message: AgentMessage,
): AgentMessageResponse {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
  };
}

export function mapSessionToResponse(
  session: AgentSession & { tenant: Tenant; messages?: AgentMessage[] },
): AgentSessionResponse {
  return {
    id: session.id,
    tenantId: session.tenantId,
    tenantSlug: session.tenant.slug,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages?.map(mapMessageToResponse),
  };
}

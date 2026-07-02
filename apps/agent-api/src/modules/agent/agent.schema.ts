import { z } from "zod";

export const tenantSlugSchema = z.string().min(1).max(100).default("acwd-demo");

export const createSessionBodySchema = z.object({
  tenantSlug: tenantSlugSchema,
  title: z.string().max(255).optional(),
});

export const sessionIdParamsSchema = z.object({
  id: z.string().cuid(),
});

export const createMessageBodySchema = z.object({
  content: z.string().min(1).max(10000),
});

export const agentMessageSchema = z.object({
  id: z.string().cuid(),
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
  createdAt: z.coerce.date(),
});

export const agentSessionSchema = z.object({
  id: z.string().cuid(),
  tenantId: z.string().cuid(),
  tenantSlug: z.string(),
  title: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  messages: z.array(agentMessageSchema).optional(),
});

export const createSessionResponseSchema = agentSessionSchema;

export const sessionResponseSchema = agentSessionSchema;

export const createMessageResponseSchema = z.object({
  sessionId: z.string().cuid(),
  userMessage: agentMessageSchema,
  assistantMessage: agentMessageSchema,
  stepsUsed: z.number().int().nonnegative(),
  toolCallsExecuted: z.number().int().nonnegative(),
});

export type CreateSessionBody = z.infer<typeof createSessionBodySchema>;
export type CreateMessageBody = z.infer<typeof createMessageBodySchema>;

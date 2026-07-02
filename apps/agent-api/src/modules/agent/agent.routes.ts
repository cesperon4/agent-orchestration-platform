import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import {
  createMessageBodySchema,
  createMessageResponseSchema,
  createSessionBodySchema,
  createSessionResponseSchema,
  sessionIdParamsSchema,
  sessionResponseSchema,
} from "./agent.schema.js";
import {
  mapMessageToResponse,
  mapSessionToResponse,
} from "./agent.mapper.js";

const agentRoutes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.post(
    "/sessions",
    {
      schema: {
        tags: ["agent"],
        body: createSessionBodySchema,
        response: { 201: createSessionResponseSchema },
      },
    },
    async (request, reply) => {
      const session = await fastify.agentService.createSession(request.body);
      return reply.status(201).send(mapSessionToResponse(session));
    },
  );

  fastify.get(
    "/sessions/:id",
    {
      schema: {
        tags: ["agent"],
        params: sessionIdParamsSchema,
        response: { 200: sessionResponseSchema },
      },
    },
    async (request) => {
      const session = await fastify.agentService.getSession(request.params.id);
      return mapSessionToResponse(session);
    },
  );

  fastify.post(
    "/sessions/:id/messages",
    {
      schema: {
        tags: ["agent"],
        params: sessionIdParamsSchema,
        body: createMessageBodySchema,
        response: { 200: createMessageResponseSchema },
      },
    },
    async (request) => {
      const result = await fastify.agentService.addMessage(
        request.params.id,
        request.body,
      );

      return {
        sessionId: result.sessionId,
        userMessage: mapMessageToResponse(result.userMessage),
        assistantMessage: mapMessageToResponse(result.assistantMessage),
        stepsUsed: result.stepsUsed,
        toolCallsExecuted: result.toolCallsExecuted,
      };
    },
  );
};

export default agentRoutes;

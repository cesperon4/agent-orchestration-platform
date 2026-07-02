import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

const connectorRoutes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/status",
    {
      schema: {
        tags: ["connectors"],
        response: {
          200: z.object({
            connectors: z.array(
              z.object({
                name: z.string(),
                displayName: z.string(),
                ok: z.boolean(),
                message: z.string().optional(),
              }),
            ),
          }),
        },
      },
    },
    async () => {
      const acwdHealth = await fastify.acwdConnector.healthCheck();

      return {
        connectors: [
          {
            name: fastify.acwdConnector.name,
            displayName: fastify.acwdConnector.displayName,
            ok: acwdHealth.ok,
            message: acwdHealth.message,
          },
        ],
      };
    },
  );
};

export default connectorRoutes;

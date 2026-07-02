import type { FastifyPluginAsync } from "fastify";
import agentModule from "../modules/agent/index.js";
import healthRoutes from "./health.js";
import connectorRoutes from "./connectors.js";

const routes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(healthRoutes);
  await fastify.register(connectorRoutes, { prefix: "/connectors" });
  await fastify.register(agentModule);
};

export default routes;

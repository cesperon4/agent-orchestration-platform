import fp from "fastify-plugin";
import { AcwdConnector } from "@agent-platform/connector-acwd";
import type { FastifyPluginAsync } from "fastify";

declare module "fastify" {
  interface FastifyInstance {
    acwdConnector: AcwdConnector;
  }
}

const connectorsPlugin: FastifyPluginAsync = async (fastify) => {
  const acwdConnector = new AcwdConnector({
    baseUrl: fastify.config.ACWD_API_BASE_URL,
  });

  fastify.decorate("acwdConnector", acwdConnector);
};

export default fp(connectorsPlugin, {
  name: "connectors",
  dependencies: ["config"],
});

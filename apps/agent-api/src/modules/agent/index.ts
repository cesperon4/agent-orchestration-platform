import fp from "fastify-plugin";
import { ToolRegistry } from "@agent-platform/agent-core";
import { createLLMProvider } from "@agent-platform/llm";
import type { FastifyPluginAsync } from "fastify";
import { AgentRepository, AgentService } from "./agent.service.js";
import { PrismaToolAuditLogger } from "./prisma-tool-audit.js";
import { getDocumentTools } from "@agent-platform/document-renderer";
import agentRoutes from "./agent.routes.js";

declare module "fastify" {
  interface FastifyInstance {
    agentService: AgentService;
  }
}

const agentModule: FastifyPluginAsync = async (fastify) => {
  const llm = createLLMProvider(fastify.config);
  const registry = new ToolRegistry();

  registry.registerFromConnectors([fastify.acwdConnector]); //want to be able to register connectors and tools
  registry.registerTools(getDocumentTools());

  const audit = new PrismaToolAuditLogger(fastify.prisma);

  const repository = new AgentRepository(fastify.prisma);
  const service = new AgentService(repository, {
    llm,
    registry,
    audit,
    logger: fastify.log.child({ module: "agent-runner" }),
    maxSteps: 5,
    timeoutMs: 60_000,
  });

  fastify.decorate("agentService", service);
  await fastify.register(agentRoutes, { prefix: "/agent" });
};

export default fp(agentModule, {
  name: "agent-module",
  dependencies: ["prisma", "connectors"],
});

import type { PrismaClient } from "../../generated/prisma/client.js";
import {
  runAgentTurn,
  type AgentTurnLogger,
  type ToolAuditLogger,
  type ToolRegistry,
} from "@agent-platform/agent-core";
import type { LLMProvider } from "@agent-platform/llm";
import { NotFoundError } from "../../lib/errors.js";
import type { CreateMessageBody, CreateSessionBody } from "./agent.schema.js";

export class AgentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findTenantBySlug(slug: string) {
    return this.prisma.tenant.findUnique({ where: { slug } });
  }

  async createSession(input: CreateSessionBody, tenantId: string) {
    return this.prisma.agentSession.create({
      data: {
        tenantId,
        title: input.title,
      },
      include: {
        tenant: true,
      },
    });
  }

  async findSessionById(id: string) {
    return this.prisma.agentSession.findUnique({
      where: { id },
      include: {
        tenant: true,
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
  }

  async createUserMessage(sessionId: string, content: string) {
    return this.prisma.agentMessage.create({
      data: {
        sessionId,
        role: "user",
        content,
      },
    });
  }

  async createAssistantMessage(sessionId: string, content: string) {
    return this.prisma.agentMessage.create({
      data: {
        sessionId,
        role: "assistant",
        content,
      },
    });
  }

  async touchSession(sessionId: string) {
    return this.prisma.agentSession.update({
      where: { id: sessionId },
      data: { updatedAt: new Date() },
    });
  }
}

export type AgentServiceDeps = {
  llm: LLMProvider;
  registry: ToolRegistry;
  audit: ToolAuditLogger;
  logger?: AgentTurnLogger;
  maxSteps?: number;
  timeoutMs?: number;
};

export class AgentService {
  constructor(
    private readonly repository: AgentRepository,
    private readonly deps: AgentServiceDeps,
  ) {}

  async createSession(input: CreateSessionBody) {
    const tenant = await this.repository.findTenantBySlug(input.tenantSlug);

    if (!tenant) {
      throw new NotFoundError(`Tenant not found: ${input.tenantSlug}`);
    }

    return this.repository.createSession(input, tenant.id);
  }

  async getSession(id: string) {
    const session = await this.repository.findSessionById(id);

    if (!session) {
      throw new NotFoundError("Session not found");
    }

    return session;
  }

  async addMessage(sessionId: string, input: CreateMessageBody) {
    const session = await this.repository.findSessionById(sessionId);

    if (!session) {
      throw new NotFoundError("Session not found");
    }

    const userMessage = await this.repository.createUserMessage(
      sessionId,
      input.content,
    );

    const turn = await runAgentTurn(
      {
        sessionId,
        tenantId: session.tenantId,
        tenantSlug: session.tenant.slug,
        maxSteps: this.deps.maxSteps,
        timeoutMs: this.deps.timeoutMs,
      },
      {
        llm: this.deps.llm,
        registry: this.deps.registry,
        audit: this.deps.audit,
        logger: this.deps.logger,
        loadHistory: async (activeSessionId) => {
          const activeSession =
            await this.repository.findSessionById(activeSessionId);

          if (!activeSession) {
            throw new NotFoundError("Session not found");
          }

          return activeSession.messages.map((message) => ({
            role: message.role,
            content: message.content,
          }));
        },
      },
    );

    const assistantMessage = await this.repository.createAssistantMessage(
      sessionId,
      turn.assistantMessage,
    );

    await this.repository.touchSession(sessionId);

    return {
      sessionId,
      userMessage,
      assistantMessage,
      stepsUsed: turn.stepsUsed,
      toolCallsExecuted: turn.toolCallsExecuted,
    };
  }
}

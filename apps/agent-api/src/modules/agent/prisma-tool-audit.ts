import type { PrismaClient } from "../../generated/prisma/client.js";
import type {
  ToolAuditLogger,
  ToolAuditRecord,
  ToolAuditUpdate,
} from "@agent-platform/agent-core";
import { Prisma } from "../../generated/prisma/client.js";

export class PrismaToolAuditLogger implements ToolAuditLogger {
  constructor(private readonly prisma: PrismaClient) {}

  async start(record: ToolAuditRecord): Promise<string> {
    const row = await this.prisma.agentToolCall.create({
      data: {
        sessionId: record.sessionId,
        toolName: record.toolName,
        inputJson: record.inputJson as Prisma.InputJsonValue,
        status: "started",
        readOnly: record.readOnly,
      },
    });

    return row.id;
  }

  async finish(id: string, update: ToolAuditUpdate): Promise<void> {
    await this.prisma.agentToolCall.update({
      where: { id },
      data: {
        outputJson:
          update.outputJson === undefined
            ? Prisma.JsonNull
            : (update.outputJson as Prisma.InputJsonValue),
        durationMs: update.durationMs,
        status: update.status,
      },
    });
  }
}

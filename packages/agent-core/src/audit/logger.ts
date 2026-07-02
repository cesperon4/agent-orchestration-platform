export type ToolAuditRecord = {
  sessionId: string;
  toolName: string;
  inputJson: unknown;
  readOnly: boolean;
};

export type ToolAuditUpdate = {
  outputJson?: unknown;
  durationMs: number;
  status: "completed" | "failed";
};

export interface ToolAuditLogger {
  start(record: ToolAuditRecord): Promise<string>;
  finish(id: string, update: ToolAuditUpdate): Promise<void>;
}

export type InMemoryAuditEntry = ToolAuditRecord &
  ToolAuditUpdate & {
    id: string;
    startedAt: number;
  };

export class InMemoryToolAuditLogger implements ToolAuditLogger {
  readonly entries: InMemoryAuditEntry[] = [];
  private nextId = 1;

  async start(record: ToolAuditRecord): Promise<string> {
    const id = `audit_${this.nextId++}`;
    this.entries.push({
      id,
      ...record,
      durationMs: 0,
      status: "completed",
      startedAt: Date.now(),
    });
    return id;
  }

  async finish(id: string, update: ToolAuditUpdate): Promise<void> {
    const entry = this.entries.find((item) => item.id === id);
    if (!entry) {
      throw new Error(`Audit entry not found: ${id}`);
    }
    entry.outputJson = update.outputJson;
    entry.durationMs = update.durationMs;
    entry.status = update.status;
  }
}

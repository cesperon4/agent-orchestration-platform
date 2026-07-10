# Architecture

Production architecture for the Agent Platform — an enterprise orchestration layer that calls business systems over HTTP, executes semantic tools through a Langflow-inspired component/registry/executor model, and gates writes behind human approval.

Reference: [project-overview.md](./project-overview.md) · [progress-tracker.md](./progress-tracker.md)

---

## Stack

| Layer | Tool | Purpose |
| --- | --- | --- |
| Agent API | Fastify 5 + TypeScript | Orchestration REST API (port 3002) |
| Business API | Fastify + TypeScript | System of record — ACWD data (port 3000) |
| Validation | Zod + fastify-type-provider-zod | Request/response + tool arg schemas |
| Agent DB | PostgreSQL + Prisma | Sessions, audit, approvals, runs, documents |
| Queue | BullMQ + Redis | Async PDF generation, retries |
| LLM (dev) | Ollama | Local free iteration |
| LLM (hosted) | Gemini via adapter (`@google/genai`) | Hosted model; OpenAI/Anthropic pluggable via same `LLMProvider` |
| Connectors | Custom SDK + `fetch` / jsforce | ACWD HTTP, Salesforce REST |
| Documents | Typst (`.typ` templates) + Typst compiler | Deterministic PDF rendering; merge data injected at compile time |
| Object storage | Local filesystem (dev) / S3 (prod) | PDF binaries |
| Web UI | Next.js + TanStack Query | Chat, approval, run polling, downloads |
| Logging | Pino | Structured request + tool logs |
| Monorepo | pnpm workspaces | Shared packages across apps |
| Deploy | Docker + GitHub Actions | Standard production path |
| Deferred | LangGraph, Temporal, MCP core | Add only if v1 patterns become insufficient |

---

## Langflow-Inspired Production Model

Langflow separates **authoring**, **components**, **runtime**, and **API exposure**. We adopt the same layers code-first:

```text
Langflow                          Agent Platform
────────────────────────────────  ────────────────────────────────────
Component library                 connector-sdk + connector packages
Component registry                agent-core/tools/registry.ts
Flow graph (visual JSON)          agent-core/workflows/*.ts + tenant config
Graph executor                    agent-core/runtime/runner.ts
Playground                        POST /agent/sessions/:id/messages
Flow as API                       Agent REST routes under /api/v1/agent/*
Custom components (Python)        packages/connector-* (TypeScript)
```

```mermaid
flowchart TB
  subgraph authoring [Authoring Layer — Code + Tenant Config]
    TenantPkg[tenants/acwd-demo/config.json]
    Workflow[workflows/document-generation]
    Connectors[connector-acwd / connector-salesforce]
  end

  subgraph runtime [Runtime Layer — agent-platform]
    AgentAPI[apps/agent-api]
    Runner[agent-core/runtime/runner]
    Registry[agent-core/tools/registry]
    Policy[agent-core/policy]
    LLM[packages/llm]
    Worker[apps/worker]
  end

  subgraph components [Components — Semantic Tools]
    Tools[ToolDefinition + Zod schemas]
    DocRenderer[document-renderer]
  end

  subgraph external [External Systems]
    AcwdAPI[fast-acwd-api :3000]
    SfAPI[Salesforce REST]
    Storage[(PDF Storage)]
    AgentDB[(Agent Postgres)]
    Redis[(Redis)]
  end

  authoring --> runtime
  AgentAPI --> Runner
  Runner --> LLM
  Runner --> Registry
  Registry --> Policy
  Registry --> Tools
  Registry --> DocRenderer
  Tools --> AcwdAPI
  Tools --> SfAPI
  DocRenderer --> Storage
  AgentAPI --> AgentDB
  Worker --> Redis
  Worker --> DocRenderer
```

**What we do not adopt from Langflow:** visual React Flow canvas, LangChain as core, generic RAG-first design, MCP as primary integration layer.

---

## Folder Structure

```text
acwd/
├── fast-acwd-api/                          → Business API (system of record, port 3000)
│   ├── src/modules/programs/
│   ├── src/modules/properties/
│   ├── src/modules/acwd/
│   └── prisma/schema.prisma
│
└── agent-platform/                         → Agent orchestration (port 3002)
    ├── project-overview.md
    ├── architecture.md                     → This file
    ├── progress-tracker.md
    ├── pnpm-workspace.yaml
    │
    ├── apps/
    │   ├── agent-api/                      → Fastify REST runtime (Langflow "Flow API server")
    │   │   ├── src/
    │   │   │   ├── app.ts                  → App factory, plugins, error handler
    │   │   │   ├── server.ts               → Entry point
    │   │   │   ├── config/env.ts           → Validated env (LLM, ACWD URL, ports)
    │   │   │   ├── plugins/
    │   │   │   │   ├── config.ts
    │   │   │   │   ├── prisma.ts
    │   │   │   │   └── connectors.ts       → Register connector instances on Fastify
    │   │   │   ├── routes/
    │   │   │   │   ├── index.ts
    │   │   │   │   ├── health.ts
    │   │   │   │   └── connectors.ts       → GET /connectors/status
    │   │   │   ├── modules/agent/
    │   │   │   │   ├── agent.routes.ts     → Session + message + approve routes
    │   │   │   │   ├── agent.service.ts    → Thin orchestration; delegates to runner
    │   │   │   │   ├── agent.schema.ts     → Zod request/response schemas
    │   │   │   │   └── agent.mapper.ts
    │   │   │   └── modules/documents/      → Planned: document list/download routes
    │   │   └── prisma/
    │   │       ├── schema.prisma           → Agent platform DB only
    │   │       └── seed.ts
    │   │
    │   ├── worker/                         → Planned: BullMQ job processor
    │   │   └── src/
    │   │       ├── index.ts
    │   │       ├── queues/generate-document.ts
    │   │       └── processors/pdf.ts
    │   │
    │   └── web/                            → Planned: Next.js chat + admin UI
    │       ├── app/
    │       │   ├── page.tsx                → Chat entry
    │       │   ├── sessions/[id]/page.tsx  → Chat + tool sidebar
    │       │   ├── runs/[runId]/page.tsx   → Run polling
    │       │   └── documents/page.tsx
    │       └── lib/agent-api-client.ts     → Typed fetch wrapper for agent-api
    │
    ├── packages/
    │   ├── connector-sdk/                  → Langflow "component interface"
    │   │   └── src/index.ts                → Connector, ToolDefinition, ConnectorContext
    │   │
    │   ├── connector-acwd/                 → Langflow "custom component" — ACWD HTTP
    │   │   └── src/index.ts                → listPrograms, lookupAccount, getTools
    │   │
    │   ├── connector-salesforce/           → Planned: mock then jsforce OAuth
    │   │   └── src/index.ts
    │   │
    │   ├── llm/                            → Provider adapter (implemented)
    │   │   └── src/
    │   │       ├── provider.ts             → LLMProvider interface
    │   │       ├── types.ts                → ChatMessage, ToolSchema, JsonSchema, LLMResponse
    │   │       ├── schema.ts               → normalizeJsonSchema (provider-safe JSON Schema)
    │   │       ├── factory.ts              → createLLMProvider(env)
    │   │       ├── ollama.ts               → Ollama adapter (dev)
    │   │       └── gemini.ts               → Gemini adapter (@google/genai)
    │   │
    │   ├── agent-core/                     → Langflow "executor + registry + flow"
    │   │   └── src/
    │   │       ├── runtime/runner.ts       → Agent turn loop (max steps, timeout, logging)
    │   │       ├── tools/registry.ts       → Resolve + execute tools; Zod → JSON Schema
    │   │       ├── audit/logger.ts         → ToolAuditLogger interface + in-memory impl
    │   │       ├── policy/engine.ts        → Planned: read auto-run; write requires approval
    │   │       └── workflows/
    │   │           └── document-generation.ts  → Planned
    │   │
    │   └── document-renderer/              → Typst templates, merge/preview (live); compile stub (unwired until worker)
    │       └── src/
    │           ├── templates/              → *.typ files (versioned, not LLM-authored)
    │           ├── merge.ts                → Validate DocumentDraft against template schema
    │           ├── preview.ts              → Preview merge summary + optional lightweight PDF
    │           └── compile.ts              → Typst CLI compile → PDF bytes
    │
    └── tenants/                            → Planned: per-tenant authoring config
        ├── acwd-demo/config.json
        └── pge-demo/config.json
```

---

## System Boundaries

| Location | Owns | Must never |
| --- | --- | --- |
| `apps/agent-api/src/routes/` | HTTP routing, request validation, response mapping | Tool execution logic, LLM prompts, connector HTTP calls |
| `apps/agent-api/src/modules/` | Use-case orchestration (create session, run turn, approve) | Direct ACWD DB access, raw LLM provider SDK calls |
| `packages/agent-core/` | Agent runner, tool registry, policy, audit, workflows | Fastify routes, React components |
| `packages/llm/` | Model provider abstraction, chat + tool-call formatting | Business logic, connector calls |
| `packages/connector-*/` | External system HTTP/API calls, response normalization, tool definitions | Agent loop logic, session state, UI |
| `packages/document-renderer/` | Typst template merge, preview, PDF compile | LLM-authored Typst source or free-form document text |
| `packages/connector-sdk/` | Shared interfaces and types only | Implementations |
| `apps/worker/` | Async jobs (PDF generation), retries, run status updates | Synchronous chat responses |
| `apps/web/` | UI, polling, user approval clicks | Direct connector or LLM calls |
| `fast-acwd-api/` | Business data, ACWD lookup, programs, properties | Agent logic, LLM, tool registry |

**Critical boundary:** `agent-platform` never connects to the ACWD Postgres database. All business reads and writes go through `fast-acwd-api` HTTP (or Salesforce HTTP in PG&E tenant).

---

## Data Flow

### Chat Turn — Read-Only Agent (Sync)

Langflow equivalent: **Playground executes a flow turn via the runtime API.**

```text
User sends message in web UI (or curl)
        ↓
POST /api/v1/agent/sessions/:id/messages
        ↓
agent.service → agent-core/runtime/runner.runAgentTurn()
        ↓
Load session history + tenant tool allowlist from Postgres
        ↓
llm.chat(history, toolSchemas from registry)
        ↓
LLM returns tool_calls (e.g. lookup_acwd_account)
        ↓
registry.execute(tool, args)
        ↓
Zod validate args → policy.check(readOnly=true) → audit.log(start)
        ↓
connector-acwd.lookupAccount() → GET fast-acwd-api/properties/acwd/lookup
        ↓
audit.log(complete) → return normalized result to runner
        ↓
llm.chat(history + toolResult) → final assistant text
        ↓
Save user + assistant messages to agent_messages
        ↓
Return response to client
```

### Document Preview (Sync, Read-Only Tool)

Langflow equivalent: **Component with typed I/O — LLM supplies inputs, component owns output.**

```text
User: "Preview application summary for account 00123456"
        ↓
Runner executes read tools first (lookup_acwd_account, get_program)
        ↓
LLM calls preview_document({ templateId, accountName, address, ... })
        ↓
document-renderer validates DocumentDraft against Typst template schema
        ↓
Returns { previewSummary, previewPdfUrl?, missingFields[] }
        ↓
LLM summarizes preview + missing fields for user
        ↓
No stored final PDF yet. No business data mutated.
```

### Approval + Write (Sync plan, gated execution)

Langflow equivalent: **Human-in-the-loop node before a write component runs.**

```text
User: "Create the application and generate the PDF"
        ↓
Runner proposes write plan (create_property, create_application, create_document)
        ↓
policy blocks immediate execution of readOnly=false tools
        ↓
Insert agent_approval_plans row (status: pending)
        ↓
Return assistant message + pendingApproval payload to UI
        ↓
User reviews plan → clicks Approve
        ↓
POST /api/v1/agent/sessions/:id/approve
        ↓
Verify plan status → mark approved → enqueue async job OR execute sync writes per workflow
```

### Async PDF Generation (Async worker)

Langflow equivalent: **Long-running flow step moved off the request thread.**

```text
Approval granted for create_document
        ↓
Insert agent_runs row (status: queued)
        ↓
BullMQ enqueue generateDocument { runId, sessionId, mergeData, idempotencyKey }
        ↓
Chat returns immediately with runId
        ↓
apps/worker picks up job
        ↓
agent_runs → running
        ↓
document-renderer.compile(mergeData) → Typst CLI → PDF buffer
        ↓
Upload to storage → insert documents row
        ↓
Optional: connector create_application → POST fast-acwd-api/applications
        ↓
agent_runs → completed
        ↓
Client polls GET /api/v1/agent/runs/:runId
        ↓
GET /api/v1/documents/:id/download
```

### Connector Health Check

```text
GET /api/v1/connectors/status
        ↓
For each registered connector → connector.healthCheck()
        ↓
ACWD: GET fast-acwd-api/health
        ↓
Return [{ name, ok, message }]
```

### Web UI Data Fetch

```text
User opens /sessions/[id]
        ↓
TanStack Query → GET /api/v1/agent/sessions/:id
        ↓
Render messages + poll tool audit if exposed
        ↓
User sends message → POST messages → invalidate session query
        ↓
Run page polls GET /agent/runs/:runId every N seconds until terminal status
```

---

## Agent Platform Database Schema

Database: separate Postgres instance from `fast-acwd-api`. Agent platform owns orchestration state only.

### `tenants`

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| name | varchar(255) | Display name |
| slug | varchar(100) | Unique — e.g. `acwd-demo`, `pge-demo` |
| config | jsonb | Connectors, tool allowlist, LLM profile, templates |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### `agent_sessions`

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| tenant_id | cuid | FK → tenants |
| title | varchar(255) | Optional |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### `agent_messages`

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| session_id | cuid | FK → agent_sessions |
| role | enum | user / assistant / system |
| content | text | |
| created_at | timestamptz | |

### `agent_tool_calls` _(implemented — Week 2)_

Written by `PrismaToolAuditLogger` during `runAgentTurn`: `started` on tool start, updated to `completed`/`failed` with output + duration on finish.

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| session_id | cuid | FK → agent_sessions |
| tool_name | varchar(100) | e.g. `lookup_acwd_account` |
| input_json | jsonb | Validated args |
| output_json | jsonb | Normalized result or structured error |
| status | enum | started / completed / failed |
| duration_ms | integer | Defaults to 0 until finished |
| read_only | boolean | |
| created_at | timestamptz | Append-only audit |

### `agent_approval_plans` _(planned — Week 4)_

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| session_id | cuid | FK → agent_sessions |
| proposed_actions | jsonb | Array of { tool, args } |
| status | enum | pending / approved / rejected / expired |
| approved_at | timestamptz | Nullable |
| approved_by | varchar(255) | User id when auth added |
| created_at | timestamptz | |

### `agent_runs` _(planned — Week 5)_

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| session_id | cuid | FK → agent_sessions |
| approval_plan_id | cuid | Nullable FK |
| job_type | varchar(50) | e.g. `generate_document` |
| status | enum | queued / running / completed / failed |
| error | text | Nullable |
| idempotency_key | varchar(255) | Unique — prevent duplicate creates |
| started_at | timestamptz | |
| completed_at | timestamptz | |

### `documents` _(Week 3 scaffold — rows written in Weeks 4–5)_

| Column | Type | Notes |
| --- | --- | --- |
| id | cuid | PK |
| session_id | cuid | FK → agent_sessions |
| run_id | cuid | Nullable; FK → agent_runs added Week 5 |
| template_id | varchar(100) | e.g. `application-summary` |
| storage_key | varchar(500) | Path or S3 key; null if failed / no PDF yet |
| status | enum | preview / generated / failed |
| created_at | timestamptz | |

Prisma: `Document` + `DocumentStatus` in `apps/agent-api/prisma/schema.prisma`. Week 3 `preview_document` does not insert rows (ephemeral summary only).

---

## Business API (fast-acwd-api)

Agent platform reads/writes business data **only** through these HTTP endpoints. Schema lives in `fast-acwd-api/prisma` — not duplicated in agent-platform.

| Semantic tool | HTTP | Method |
| --- | --- | --- |
| `lookup_acwd_account` | `/api/v1/properties/acwd/lookup` | GET |
| `list_programs` | `/api/v1/programs` | GET |
| `get_program` | `/api/v1/programs/:id` | GET |
| `list_program_statuses` | `/api/v1/programs/:id/statuses` | GET |
| `get_property` | `/api/v1/properties/:id` | GET |
| `create_property` | `/api/v1/properties` | POST |
| `create_application` | `/api/v1/applications` | POST _(API live in fast-acwd-api; agent tool Week 4)_ |
| `list_applications` | `/api/v1/applications` | GET _(API live; no agent tool yet)_ |

---

## Object Storage

| Environment | Path | Contents |
| --- | --- | --- |
| dev | `./storage/documents/{tenantId}/{documentId}.pdf` | Generated PDFs |
| prod | `s3://{bucket}/documents/{tenantId}/{documentId}.pdf` | Generated PDFs |

Access: agent-api and worker only. Web UI downloads via signed URL or authenticated proxy route — never direct filesystem paths exposed to clients.

Preview PDF or merge-field summary is generated on demand via Typst. Final PDFs are stored in object storage. `.typ` template sources are versioned in the repo — never LLM-authored.

---

## Authentication

v1 learning build: **no auth** on agent routes (local dev only).

Production target (before any real deployment):

| Layer | Method |
| --- | --- |
| `apps/web` | Session or JWT via identity provider |
| `apps/agent-api` | Bearer token on every `/api/v1/agent/*` request |
| Tenant isolation | Every query filtered by `tenant_id` from auth context |
| Write approval | `approved_by` tied to authenticated user id |

Protected routes (production): all `/api/v1/agent/*`, `/api/v1/documents/*`

Public routes (production): `/health` only on agent-api

---

## Connector Pattern

Two responsibilities per connector — same split as Langflow **custom components**:

1. **Imperative methods** — typed HTTP calls (`listPrograms`, `lookupAccount`)
2. **Tool definitions** — `getTools()` returns `ToolDefinition[]` for the registry

```typescript
// packages/connector-sdk/src/index.ts — component contract
export type ToolDefinition<TInput extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  inputSchema: TInput;
  readOnly: boolean;
};

export interface Connector {
  readonly name: string;
  readonly displayName: string;
  getTools(): ToolDefinition[];
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
};
```

```typescript
// apps/agent-api/src/plugins/connectors.ts — register at startup
const acwdConnector = new AcwdConnector({
  baseUrl: fastify.config.ACWD_API_BASE_URL,
});
fastify.decorate("acwdConnector", acwdConnector);
```

```typescript
// packages/agent-core/tools/registry.ts — planned execution path
async execute(name: string, args: unknown, ctx: ConnectorContext) {
  const tool = this.tools.get(name);
  const parsed = tool.inputSchema.parse(args);
  if (!tool.readOnly) await this.policy.assertApproved(ctx.sessionId, name, parsed);
  return tool.handler(parsed, ctx);
}
```

**Never** pass raw REST paths or HTTP methods to the LLM. Tool names are the stable contract.

---

## LLM Adapter Pattern

Swap providers via env — no agent-core changes. `createLLMProvider(env)` selects the adapter:

```typescript
// packages/llm/src/provider.ts — implemented
export interface LLMProvider {
  chat(input: {
    messages: ChatMessage[];
    tools?: ToolSchema[];
  }): Promise<LLMResponse>;
}
```

Adapters: **Ollama** (dev) and **Gemini** (`@google/genai`). Each translates neutral `ChatMessage[]` / `ToolSchema[]` ↔ vendor wire format.

```env
# dev
LLM_PROVIDER=ollama
LLM_MODEL=llama3.1:latest
OLLAMA_BASE_URL=http://localhost:11434

# hosted
LLM_PROVIDER=gemini
LLM_MODEL=gemini-2.5-flash
GEMINI_API_KEY=...
GEMINI_SYSTEM_INSTRUCTION=...   # optional
```

**Provider-safe tool schemas.** Registry compiles connector Zod schemas via `zod-to-json-schema`, then `normalizeJsonSchema` rewrites Draft-4 `exclusiveMinimum`/`exclusiveMaximum` into plain bounds for strict validators (Gemini). Zod remains the execution source of truth.

---

## Agent Runner Pattern

Langflow **graph executor** — controls the loop; LLM only proposes steps. Dependencies (`llm`, `registry`, `audit`, `loadHistory`, optional `logger`) are injected.

```typescript
// packages/agent-core/runtime/runner.ts — implemented (simplified)
export async function runAgentTurn(ctx, deps): Promise<TurnResult> {
  const history = await deps.loadHistory(ctx.sessionId);
  let steps = 0, toolCallsExecuted = 0;

  while (steps < maxSteps) {
    if (timedOut) return gracefulTimeoutResult();
    steps++;
    const response = await deps.llm.chat({ messages: history, tools });

    if (!response.toolCalls?.length) {
      return { assistantMessage: response.text, stepsUsed: steps, toolCallsExecuted };
    }

    history.push({ role: "assistant", content: response.text ?? "", toolCalls: response.toolCalls });

    for (const call of response.toolCalls) {
      toolCallsExecuted++;
      const auditId = await deps.audit.start({ ... });
      try {
        const result = await deps.registry.execute(call.name, call.args, ctx);
        await deps.audit.finish(auditId, { status: "completed", outputJson: result, ... });
        history.push({ role: "tool", content: JSON.stringify(result), ... });
      } catch (error) {
        const toolError = formatToolError(error);
        await deps.audit.finish(auditId, { status: "failed", outputJson: toolError, ... });
        history.push({ role: "tool", content: JSON.stringify(toolError), ... });
      }
    }
  }
  return maxStepsResult(steps, toolCallsExecuted);
}
```

Key behaviors:

- **Guardrails:** `maxSteps` (default 5) and `timeoutMs` return a friendly message — no throw.
- **Tool errors** are audited as `failed` and fed back to the LLM as `tool` messages so it can recover.
- **In-turn transcript:** assistant `toolCalls` + `tool` results live in in-memory `history` for the same turn; only final assistant text is persisted to `agent_messages`.
- **Metrics:** `stepsUsed` and `toolCallsExecuted` on `TurnResult` and the message API response.
- **Logging:** injected `AgentTurnLogger` (Pino `module: "agent-runner"`).

---

## Document Merge Pattern (Typst)

LLM produces structured merge data. **Typst templates** own layout and PDF output — the LLM never writes `.typ` source.

```typescript
// packages/document-renderer — implemented (preview + compile stub)
export type DocumentDraft = {
  templateId: string;
  accountName?: string;
  programName?: string;
  address?: string;
  eligibilityStatus?: string;
};

export function preview(draft: DocumentDraft): PreviewResult {
  const template = loadTypstTemplate(draft.templateId); // e.g. templates/application-summary.typ
  const { valid, missingFields } = validateMerge(draft, template.requiredFields);
  if (!valid) return { previewSummary: null, missingFields };
  return {
    previewSummary: summarizeMerge(draft),
    missingFields: [],
    // optional: lightweight Typst compile for inline PDF preview
  };
}

export async function compileToPdf(draft: DocumentDraft): Promise<Buffer> {
  const template = loadTypstTemplate(draft.templateId);
  const { valid, missingFields } = validateMerge(draft, template.requiredFields);
  if (!valid) throw new MissingFieldsError(missingFields);
  // Inject merge data into Typst (JSON/data file or template variables), then:
  return runTypstCompile(template.path, draft); // Typst CLI → PDF bytes
}
```

**Typst compile flow:**

```text
DocumentDraft (Zod-validated merge object)
        ↓
Map fields → Typst inputs (e.g. --input merge.json or #let bindings)
        ↓
typst compile templates/{templateId}.typ output.pdf
        ↓
PDF buffer → object storage
```

Templates are **authored by developers** in `packages/document-renderer/templates/*.typ`. The agent supplies only the merge payload via `preview_document` / `create_document` tools.

---

## Tenant Config Pattern

Langflow **authoring layer** — change behavior without changing runtime code:

```json
// tenants/acwd-demo/config.json — planned
{
  "connectors": ["acwd"],
  "allowedTools": [
    "lookup_acwd_account",
    "list_programs",
    "preview_document",
    "create_document"
  ],
  "llm": { "provider": "ollama", "model": "llama3.1" },
  "workflows": ["document-generation"]
}
```

```json
// tenants/pge-demo/config.json — planned
{
  "connectors": ["salesforce-mock"],
  "allowedTools": [
    "lookup_account",
    "preview_document",
    "create_document"
  ],
  "llm": { "provider": "openai", "model": "gpt-4o" },
  "workflows": ["document-generation"]
}
```

Same semantic tool names. Different connector implementations behind the registry.

---

## Environment Variables

```env
# agent-api
NODE_ENV=development
HOST=0.0.0.0
AGENT_API_PORT=3002
LOG_LEVEL=info
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/agent_platform

ACWD_API_BASE_URL=http://localhost:3000/api/v1

LLM_PROVIDER=ollama                # ollama | gemini
LLM_MODEL=llama3.1:latest
OLLAMA_BASE_URL=http://localhost:11434

# hosted LLM (when LLM_PROVIDER=gemini)
GEMINI_API_KEY=
GEMINI_SYSTEM_INSTRUCTION=

# worker (planned)
REDIS_URL=redis://localhost:6379
DOCUMENT_STORAGE_PATH=./storage/documents
TYPST_BIN=typst

# prod additions
AWS_S3_BUCKET=
```

---

## Deployment Topology

```text
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   apps/web      │────▶│  apps/agent-api │────▶│  fast-acwd-api  │
│   (Next.js)     │     │   (Fastify)     │ HTTP│   (Fastify)     │
└─────────────────┘     └────────┬────────┘     └─────────────────┘
                                 │
                    ┌────────────┼────────────┐
                    ▼            ▼            ▼
              Agent Postgres   Redis      Ollama / OpenAI
                    ▲
                    │
              ┌─────┴─────┐
              │ apps/worker│──▶ Typst CLI (PDF compile)
              └───────────┘
                    │
                    ▼
              PDF Storage (local / S3)
```

Services deploy independently. Agent platform scales horizontally; worker scales on queue depth.

---

## Invariants

Rules that must never be violated in production:

- Agent platform **never** connects to `fast-acwd-api` Postgres. HTTP connectors only.
- Agent logic lives in `packages/agent-core` and `packages/llm` — not in route handlers or React components.
- Route handlers validate with Zod and delegate. No LLM calls or connector HTTP in `agent.routes.ts`.
- The LLM receives **semantic tool names** only — never raw REST paths, SQL, or HTTP methods.
- Every tool execution validates args with Zod **before** calling a connector.
- Every tool execution writes an `agent_tool_calls` audit row — success or failure.
- Write tools (`readOnly: false`) **never** execute without a matching `approved` row in `agent_approval_plans`.
- Document PDFs are always produced by `document-renderer` via **Typst compile** — never by LLM-generated Typst source or free-form text saved as PDF.
- Preview and create both re-validate the same `DocumentDraft` schema.
- Async PDF work runs in `apps/worker` — never block the chat request thread beyond enqueue.
- All create tools accept an `idempotencyKey` — duplicate approvals must not duplicate business records.
- All Postgres queries on agent tables are scoped by `tenant_id`.
- PII is redacted in Pino logs; full tool args live in audit tables for authorized replay only.
- `fast-acwd-api` owns business mutations. Agent write tools are thin HTTP clients — same as a human-operated admin client.
- Connector packages never import from `apps/agent-api` or `apps/web`.
- LangGraph, Temporal, and MCP are not introduced until v1 runner + approval + worker patterns are proven insufficient.

---

## Production Readiness Checklist

Before calling the system production-ready:

- [ ] Auth on every agent and document route
- [ ] Tenant isolation enforced in service layer, not just routes
- [ ] Rate limits on `POST /messages` and tool-heavy sessions
- [ ] Max tool steps and turn timeout configured per tenant
- [ ] Eval set for top 10 prompts before enabling write tools
- [ ] Separate dev/staging/prod LLM keys and model configs
- [ ] Redis and worker health checks in deployment
- [ ] Typst CLI available in worker container (`TYPST_BIN`); template changes deployed with `document-renderer`
- [ ] S3 lifecycle policy on generated documents
- [ ] Runbook for replaying failed jobs from `agent_runs` + audit logs

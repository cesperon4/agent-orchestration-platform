# Project Overview

## About the Project

Agent Platform is a production-minded AI orchestration system for enterprise document and integration workflows. A user opens a chat session, asks questions in natural language, and the agent plans actions using semantic tools — not raw API calls. The agent looks up account and program data from the ACWD business API, previews structured documents from validated merge fields, and requests human approval before any write operation. Approved work runs asynchronously in a background worker and produces a downloadable PDF.

The platform is built as a separate service from the business API. `agent-platform` orchestrates; `fast-acwd-api` remains the system of record. This mirrors PG&E-style architecture where an agent layer calls Salesforce and internal systems over HTTP without owning business data.

Architectural inspiration comes from Langflow-style component/flow/runtime separation, Flowise-style Node/TypeScript product layering, and enterprise patterns from approval-gated agent platforms: semantic tools, connector SDK, policy engine, audit logging, and async job execution.

**Stack:** Fastify, TypeScript, Zod, Prisma, PostgreSQL, BullMQ, Redis, Ollama (dev), Gemini (hosted; OpenAI/Anthropic pluggable via same `LLMProvider`), custom connector SDK, Typst templates + Typst compiler (PDF), Next.js + TanStack Query (UI).

---

## The Problem It Solves

Enterprise teams need AI assistants that can look up customer data, prepare documents, and trigger downstream actions — but production systems cannot let an LLM call internal APIs freely or generate final documents without validation.

Today that work is manual: staff switch between CRM screens, internal portals, and document templates, re-entering the same account and program data repeatedly. Errors happen when fields are missing, writes are not audited, and heavy PDF generation blocks the chat UI.

Agent Platform eliminates that glue work safely. The agent reasons over structured tools, the backend enforces Zod validation and policy rules, documents are rendered deterministically from templates, and every tool call is logged. Writes require explicit approval. Long-running document generation runs in a worker while the user continues in chat.

---

## Pages

```
/                          → Chat homepage (redirect to active session or new session)
/sessions                  → Session list
/sessions/[id]             → Chat thread + tool activity sidebar
/sessions/[id]/approve     → Approval review for pending write plan
/runs/[runId]              → Async job status (queued, running, completed, failed)
/documents                 → Generated document list
/documents/[id]            → Document metadata + preview + download
/connectors                → Connector health and configuration (admin)
```

**API-only surfaces (no UI in v1 Week 1–4):**

```
POST /api/v1/agent/sessions
GET  /api/v1/agent/sessions/:id
POST /api/v1/agent/sessions/:id/messages
POST /api/v1/agent/sessions/:id/approve
GET  /api/v1/agent/runs/:runId
GET  /api/v1/documents
GET  /api/v1/documents/:id
GET  /api/v1/documents/:id/download
GET  /api/v1/connectors/status
```

**Separate business API (`fast-acwd-api`, port 3000):**

```
GET  /api/v1/programs
GET  /api/v1/programs/:id
GET  /api/v1/programs/:id/statuses
GET  /api/v1/properties/acwd/lookup
GET  /api/v1/properties/:id
POST /api/v1/properties
POST /api/v1/applications          → planned; not wired yet
```

---

## Navigation

Top navbar. Clean and minimal. Four navigation items:

```
Chat    Documents    Runs    Connectors
```

Full width layout on chat and document pages. Session sidebar on `/sessions/[id]` showing message history and recent tool calls.

---

## Core User Flow

### Homepage / Chat Entry

- User lands on chat homepage
- If no active session → prompt to start new session for tenant `acwd-demo`
- If active session exists → redirect to `/sessions/[id]`
- New session created via `POST /api/v1/agent/sessions`

### Starting a Session

- User selects tenant (v1 default: `acwd-demo`)
- Optional session title (e.g. "Account 00123456 application help")
- Session persisted in `agent_sessions` with tenant isolation
- Chat UI loads empty thread with suggested prompts:
  - "Look up account 00123456 in zip 94536"
  - "List available rebate programs"
  - "Preview an application summary for this account"

### Chat Turn — Read-Only Agent _(implemented — Week 2)_

- User sends message via chat input
- Frontend calls `POST /api/v1/agent/sessions/:id/messages`
- Agent runner loads session history from `agent_messages`
- LLM adapter (Ollama or Gemini via env) receives message with semantic tool schemas
- LLM may return tool calls: `lookup_acwd_account`, `list_programs`, `get_program`, `list_program_statuses`
- Tool registry validates args with Zod, compiles schemas for the LLM (`zod-to-json-schema` + `normalizeJsonSchema`)
- Connector calls `fast-acwd-api` over HTTP — never direct DB access from agent
- Failed tools are audited as `failed` and their structured error is fed back to the LLM (turn continues)
- Tool results returned to LLM for final natural language answer
- User and final assistant messages stored in `agent_messages`; in-turn tool detail lives in `agent_tool_calls`
- Response includes `stepsUsed`, `toolCallsExecuted`, and the assistant message
- Every tool invocation stored in `agent_tool_calls` (input, output, status, duration)

### Account Lookup Flow

- User asks: "Can you look up account 00123456 in 94536?"
- Agent calls `lookup_acwd_account` with `{ accountNo, postalCode }`
- ACWD connector calls `GET /api/v1/properties/acwd/lookup`
- Response normalized to typed preview object (address, category, account class)
- Agent summarizes eligibility context and asks if user wants a document preview

### Program Discovery Flow

- User asks: "What programs are available?"
- Agent calls `list_programs` with optional filters
- ACWD connector calls `GET /api/v1/programs`
- Agent presents program names and offers to drill into a specific program via `get_program` or `list_program_statuses`

### Document Preview Flow (Week 3+)

- User asks: "Preview an application summary for account 00123456"
- Agent gathers account + program data via read tools first
- Agent calls `list_templates` to find available document types
- Agent calls `preview_document` with structured merge object:

```typescript
type DocumentDraft = {
  templateId: string;
  accountName?: string;
  programName?: string;
  address?: string;
  eligibilityStatus?: string;
};
```

- Document renderer validates merge fields against the Typst template schema
- Agent returns a structured preview (merge summary + optional preview PDF) and list of missing required fields
- No final stored PDF yet — preview only (lightweight Typst compile or validation-only path)
- LLM does not write Typst source or final document layout; renderer owns templates and output

### Approval Flow (Week 4+)

- After preview, user says: "Create the application and generate the PDF"
- Agent builds an `AgentApprovalPlan` with proposed write tools:
  - `create_property` (if needed)
  - `create_application` (when ACWD endpoint exists)
  - `create_document`
- Chat shows approval card with:
  - Summary of proposed actions
  - Field values that will be written
  - Approve / Reject buttons
- User clicks Approve → `POST /api/v1/agent/sessions/:id/approve`
- Policy engine verifies write tools were not auto-executed
- Approval plan stored and replayable from audit log
- Agent cannot execute write tools without explicit approval record

### Async Document Generation (Week 5+)

- After approval, agent API enqueues BullMQ job with `runId`
- Chat returns immediately: "Document generation started" + link to `/runs/[runId]`
- Worker picks up job from Redis queue
- Worker calls `create_document` with approved merge data
- `document-renderer` compiles the Typst template with validated merge fields to PDF (Typst CLI in worker)
- PDF saved to local storage or S3-compatible storage
- `agent_runs` status updated: `queued` → `running` → `completed` or `failed`
- Retries on transient failure; idempotency key prevents duplicate creates
- User polls `GET /api/v1/agent/runs/:runId` until complete
- Download via `GET /api/v1/documents/:id/download`

### Multi-Tenant Demo (Week 6)

- Tenant config switches connector set without changing agent core:
  - `acwd-demo` → ACWD HTTP connector
  - `pge-demo` → mock Salesforce connector (jsforce-ready)
- Same semantic tools (`lookup_account`, `preview_document`) map to different backends via tenant config
- Chat UI shows active tenant badge

### Connectors Admin

- `/connectors` page shows health for each registered connector
- Calls `GET /api/v1/connectors/status`
- Displays: connector name, ok/fail, last checked message
- ACWD connector health checks `GET /health` on business API

---

## Data Architecture

### Two-System Boundary

```text
agent-platform (port 3002)     fast-acwd-api (port 3000)
─────────────────────────     ─────────────────────────
Agent sessions                Programs, properties, users
Tool audit logs               ACWD lookup data
Approval plans                Applications (planned)
Document metadata + PDFs      Business source of truth
Tenant config                 No agent logic
```

Agent platform never reads ACWD Postgres directly. All business data flows through HTTP connectors.

### Session and Message Data

- Lives in `agent_sessions` and `agent_messages` tables
- Scoped by `tenant_id` on every query
- Messages store user, assistant, and system roles
- Session history is input context for agent runner — not modified by tool calls

### Tool Audit Data

- Lives in `agent_tool_calls` table
- One row per tool invocation: sessionId, toolName, inputJson, outputJson, status, durationMs, createdAt
- Never deleted in v1 — used for debugging and compliance replay
- PII fields redacted in application logs (Pino); full args retained in DB for authorized replay

### Approval Data

- Lives in `agent_approval_plans` table
- Captures proposed write actions before execution
- Linked to session and optional run
- Status: `pending`, `approved`, `rejected`, `expired`
- Approved plans are the only authorization source for write tools

### Document Data

- Metadata in `documents` table: templateId, sessionId, runId, status, storageKey
- PDF binary in object storage (local filesystem in dev, S3 in prod)
- Preview output generated on demand via Typst — final PDFs stored in object storage; `.typ` templates are versioned in repo, not LLM-authored
- Merge object validated at preview and again at create

### Agent Run Data

- Lives in `agent_runs` table
- Tracks async worker jobs: status, error, startedAt, completedAt
- Frontend polls run status — no WebSocket in v1

### Tenant Config Data

- Lives in `tenants.config` JSON column or filesystem tenant packages
- Defines: enabled connectors, tool allowlist, LLM model profile, document templates
- Switching tenant changes connector routing — not agent core code

### Business Data (ACWD API)

- Lives entirely in `fast-acwd-api` Postgres
- Only changes via ACWD REST endpoints
- Agent write tools call the same endpoints a human-operated client would
- Profile/account data used for document merge is fetched fresh at tool execution time

---

## Architectural Design Patterns

### Langflow-Inspired (Concepts Only)

| Langflow concept | Agent Platform implementation |
|---|---|
| Component | `ToolDefinition` in connector SDK |
| Component registry | Tool registry aggregating all connectors |
| Flow graph | Code-defined workflow in `packages/agent-core` |
| Playground | Session message API |
| Flow as API | Agent REST endpoints |
| Typed inputs/outputs | Zod schemas on every tool |

Visual drag-and-drop flow builder is out of scope for v1. Workflows are code-defined and tenant-configured.

### Enterprise Agent Patterns

- **Semantic tools** — `lookup_acwd_account`, not `GET /properties/acwd/lookup`
- **LLM reasons; backend enforces** — Zod validation, policy engine, approval gate
- **Deterministic documents** — Typst templates own layout; LLM supplies structured merge data only
- **Typst over HTML/Puppeteer** — versioned `.typ` templates in repo; worker invokes Typst CLI to compile PDFs; no headless browser in the pipeline
- **Sync chat, async heavy work** — BullMQ worker for PDF generation
- **Connector boundary** — reusable SDK across ACWD, Salesforce, future PG&E systems
- **Audit everything** — tool calls, approvals, runs logged in Postgres
- **Read-only first** — write tools disabled until approval flow exists

### Monorepo Layout

```text
acwd/
├── fast-acwd-api/              # business API (system of record)
└── agent-platform/
    ├── apps/
    │   ├── agent-api/          # Fastify REST API (port 3002)
    │   ├── worker/             # BullMQ background jobs
    │   └── web/                # Next.js chat + admin UI
    └── packages/
        ├── connector-sdk/      # Connector + ToolDefinition interfaces
        ├── connector-acwd/     # ACWD HTTP connector
        ├── connector-salesforce/
        ├── agent-core/         # runner, registry, policy
        ├── document-renderer/  # Typst templates + compile to PDF
        └── llm/                # Ollama + Gemini adapters, schema normalization
```

---

## Features In Scope

### Implemented (Phase 1–2)

- Agent API on port 3002 with Fastify + Zod + Prisma
- Session CRUD: create session, post message, fetch history
- Tenant model with config JSON (`acwd-demo` seed tenant)
- Connector SDK with typed tool definitions + `handler` on each tool
- ACWD HTTP connector with read-only semantic tools + health check
- Connector status endpoint
- LLM adapter: Ollama (dev) + Gemini (hosted); swap via `LLM_PROVIDER` env
- Agent runner: max steps, timeout, structured logging, tool-error feedback
- Tool registry aggregating tools from connectors
- `AgentToolCall` audit logging in Postgres
- Message API returns `stepsUsed` and `toolCallsExecuted`
- Structured logging with Pino

### Planned (Phase 3+)

- Document renderer with Typst templates (`.typ`), merge validation, Typst-to-PDF compile
- Tools: `list_templates`, `preview_document`, `create_document`
- Policy engine: read tools auto-run, write tools require approval
- Approval endpoint and approval plan persistence
- Approved write tools: `create_property`, `create_application`, `create_document`
- BullMQ worker for async PDF generation
- Agent run status polling
- Document list, metadata, and download endpoints
- Mock Salesforce connector + tenant config switch (Week 6)
- Next.js web UI: chat, approval button, run polling, document download
- Docker + GitHub Actions deployment path

### Business API (fast-acwd-api, separate repo)

- Applications API live: `POST/GET /api/v1/applications` — ready for agent `create_application` tool in Week 4

---

## Features Out of Scope

- Visual drag-and-drop flow builder (Langflow-style canvas)
- LangGraph as core orchestration (defer unless branching becomes painful)
- MCP as core platform (optional adapter in Week 6 only)
- Orkes Conductor / Temporal workflow engine
- Agent platform direct access to ACWD database
- Embedding agent logic inside `fast-acwd-api`
- Auto-executed write tools without human approval
- LLM-generated Typst source or free-form document layout (merge data only)
- Real-time WebSocket streaming in v1 (polling only)
- Multi-user auth and RBAC in v1 (add before production)
- Full Salesforce OAuth production setup in learning v1 (mock first)
- DOCX or HTML/Puppeteer pipeline in v1 (Typst first)
- Mobile app
- Email or push notifications
- Scheduled autonomous agent runs
- Payment or subscription system
- Browser extension
- RAG over arbitrary document uploads in v1
- Multi-agent supervisor routing
- Program budget changes or delete operations via agent
- User admin operations via agent

---

## Audit and Observability Events

```typescript
session_created;       // { tenantId, sessionId }
message_sent;          // { sessionId, role, contentLength }
tool_call_started;     // { sessionId, toolName, readOnly }
tool_call_completed;   // { sessionId, toolName, status, durationMs }
tool_call_failed;      // { sessionId, toolName, error }
approval_requested;    // { sessionId, planId, writeTools[] }
approval_granted;      // { sessionId, planId, approvedBy }
approval_rejected;     // { sessionId, planId }
run_enqueued;          // { sessionId, runId, jobType }
run_completed;         // { runId, documentId }
run_failed;            // { runId, error }
document_downloaded;   // { documentId, sessionId }
connector_health_check; // { connectorName, ok, message }
```

v1 observability: Postgres audit tables + Pino structured logs. PostHog or OpenTelemetry deferred until after core flows work.

---

## Target User

A developer or integration engineer preparing for enterprise agent work (e.g. PG&E Salesforce + document generation) who:

- Wants to learn production agent architecture, not demo chatbots
- Is comfortable with TypeScript, REST APIs, and PostgreSQL
- Needs to understand connector boundaries, approval flows, and audit trails
- Will demo the platform locally with ACWD API + Ollama before moving to hosted models
- Plans to reuse the same platform patterns across different tenant backends

Secondary user: internal admin or program staff using the chat UI to look up accounts, preview documents, and approve application creation.

---

## Success Criteria

### Met (Phase 1–2)

- User can start a session, send a message, and receive a non-echo LLM response locally
- Agent correctly calls `lookup_acwd_account` and `list_programs` for natural language prompts
- Every tool call appears in Postgres audit log with input, output, status, and timing
- LLM provider swappable from Ollama to Gemini via env config only
- Connector health endpoint reflects ACWD API availability

### Remaining (Phase 3+)

- Document preview returns structured merge summary, optional preview PDF, and missing-fields list
- Write tools are blocked without explicit approval; approval plan is stored and replayable
- PDF generation runs asynchronously; chat returns `runId` immediately
- Worker completes PDF job and document is downloadable via API
- Switching tenant config from ACWD to mock Salesforce does not require agent core code changes
- Junior developer can explain: agent API vs business API, semantic tools, approval gating, sync vs async execution, and how to add a new connector

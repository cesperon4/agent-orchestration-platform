# Progress Tracker

Update this file after every completed feature. Any AI agent reading this should immediately know what is done, what is in progress, and what is next.

Reference docs: [project-overview.md](./project-overview.md)

---

## Current Status

**Phase:** 4 — Approval + Write Tools (Week 4, next)

**Last completed:** Phase 3 — Document Preview. `getDocumentTools()` exposes `list_templates` (returns `{ templates: TemplateMetaData[] }`, no `path`) and `preview_document`; wired via `registry.registerTools(getDocumentTools())` in agent-api. `Document` / `DocumentStatus` Prisma model + init migration. Milestone verified with a real ACWD account (`40149632` / `94536`): lookup → list_templates → preview_document (missing `programName`) → user supplies program → full `previewSummary`; audit rows `read_only=true`, `status=completed`. Gemini `functionResponse` wrap for non-object tool results. Plan: [phase-3-document-preview.md](./phase-3-document-preview.md).

**Next:** Phase 4 — policy engine (`readOnly` gate), `AgentApprovalPlan`, approve endpoint, write tools (`create_property`, `create_document`), milestone that writes cannot run without approval.

---

## Progress

### Phase 1 — Platform Skeleton (Week 1)

**Build**

- [x] 01 Monorepo scaffold (`pnpm` workspaces, `agent-platform/`)
- [x] 02 Agent API — Fastify app factory, port 3002, env config
- [x] 03 Database schema — `Tenant`, `AgentSession`, `AgentMessage`
- [x] 04 Seed tenant — `acwd-demo`
- [x] 05 Session endpoints — `POST/GET /api/v1/agent/sessions`
- [x] 06 Message endpoint — `POST /api/v1/agent/sessions/:id/messages` (echo bot)
- [x] 07 Connector SDK — `Connector`, `ConnectorContext`, `ToolDefinition`
- [x] 08 ACWD connector — `listPrograms()`, `lookupAccount()`, `healthCheck()`
- [x] 09 Connector status route — `GET /api/v1/connectors/status`
- [x] 10 Wire `getTools()` on ACWD connector — returns read-only semantic tools
- [x] 11 Verify end-to-end against running `fast-acwd-api` on port 3000

**Concepts learned**

- [x] Agent API vs business API separation (`agent-platform` :3002, `fast-acwd-api` :3000)
- [x] Langflow **Component** pattern → `ToolDefinition` in connector SDK
- [x] Langflow **Custom component** pattern → connector packages (`connector-acwd`)
- [x] Langflow **Playground** pattern → session/message API as test harness
- [x] Langflow **Flow as API** pattern → agent REST routes
- [x] HTTP connector boundary (agent never touches ACWD Postgres)
- [x] Session persistence with Prisma + tenant scoping

**Concepts to learn (Phase 1 exit)**

- [x] How to test connector calls locally (ACWD API up, curl/Postman flow)
- [x] Why semantic tools beat exposing raw REST to an LLM

---

### Phase 2 — LLM + Tool Registry (Week 2)

**Build**

- [x] 12 `packages/llm` — provider interface, Ollama adapter, env-based model config
- [x] 13 `packages/agent-core/runtime` — agent runner loop (max steps, timeout)
- [x] 14 `packages/agent-core/tools/registry.ts` — flatten tools from all connectors
- [x] 15 Read-only tools — `lookup_acwd_account`, `list_programs`, `get_program`, `list_program_statuses`
- [x] 16 Replace echo bot in `AgentService.addMessage()` with LLM + runner
- [x] 17 `AgentToolCall` Prisma model + audit logging on every invocation
- [x] 18 Milestone prompt: "Find program X and check account 00123456 eligibility"

**Build (beyond original plan)**

- [x] 18a Gemini adapter (`@google/genai`) behind `LLMProvider`; `createLLMProvider` env switch
- [x] 18b `normalizeJsonSchema` — provider-safe JSON Schema (Draft-4 `exclusiveMinimum/Maximum` fix for Gemini)
- [x] 18c Structured runner logging via injected `AgentTurnLogger` (Pino `module: "agent-runner"`)
- [x] 18d Tool errors fed back to LLM as structured `tool` messages (audit `failed`, turn continues)
- [x] 18e `stepsUsed` + `toolCallsExecuted` returned from runner and on `POST .../messages` response

**Concepts learned**

- [x] Agent executor loop (LLM proposes → registry validates/runs → results fed back)
- [x] Provider adapter / anti-corruption layer (`ChatMessage`, `ToolSchema`, `LLMResponse`)
- [x] Zod → JSON Schema for tool advertisement; Zod stays source of truth at execution
- [x] Why strict providers (Gemini) need schema normalization
- [x] Guardrails: `maxSteps` + `timeoutMs` degrade gracefully instead of throwing
- [x] Tool-error handling: audit as `failed` + feed structured error back to the model
- [x] Episodic memory via `agent_messages`; tool detail in `agent_tool_calls` (lossy tool memory across turns)

**Concepts to learn**

- [x] Langflow **Component registry** → tool registry aggregating `getTools()`
- [x] Langflow **Graph executor** → agent runner (LLM → tool → LLM loop)
- [x] LLM provider abstraction (swap Ollama ↔ Gemini via env only)
- [x] Tool schema design for LLM function calling
- [x] Zod validation before tool execution
- [x] Max steps / timeout as production guardrails
- [x] Debugging agent failures using tool audit logs

---

### Phase 3 — Document Preview (Week 3)

**Build**

- [x] 19 `packages/document-renderer` — package scaffolded; `application-summary.typ` + `templates.ts` + `merge.ts` + `preview.ts` + `compile.ts` (`buildArgvArray`, `compileToPdf`, `MissingFieldsError`; not wired to preview or worker)
- [x] 20 `documents` Prisma table — `Document` / `DocumentStatus` + `AgentSession.documents`; init migration applied
- [x] 21 Tool — `list_templates` — LLM-safe `{ templates: TemplateMetaData[] }` (no `path`); `toTemplateMetadata()`
- [x] 22 Tool — `preview_document` — `documentDraftSchema` input; handler delegates to `preview()`; registered in agent-api
- [x] 23 Missing-field reporting in preview response — `preview()` returns `{ previewSummary, missingFields }`
- [x] 24 Milestone — lookup + list_templates + preview_document; missing-fields ask-back; full summary after program name (use a real ACWD account, e.g. `40149632` / `94536` — docs' `00123456` is a placeholder)
- [x] 25 _(optional)_ `POST /applications` in `fast-acwd-api` — **done in business API**; agent `create_application` tool still Week 4

**Also completed**

- [x] Template registry (`templates.ts`): `TEMPLATES`, `listTemplates()`, `getTemplate()`, `TemplateBase` / `TemplateMetaData`, `toTemplateMetadata()`
- [x] `application-summary.typ` — developer-authored Typst layout with `sys.inputs` merge slots
- [x] `documentDraftSchema` (Zod) + `DocumentDraft` type; `validateMerge(draft, template)` → `{ valid, missingFields }`
- [x] `preview(draft)` → `{ templateId, previewSummary, missingFields }`; `UnknownTemplateError` for unknown templates
- [x] `compile.ts` — stub only; not on preview path (Week 5 worker)
- [x] `ToolRegistry.registerTools(tools)` + agent-api `registry.registerTools(getDocumentTools())`
- [x] Unit tests: templates, merge, preview, compile, tools (`tools.test.ts`)
- [x] Gemini adapter: wrap non-object tool results so `functionResponse.response` is always a Struct (bare arrays from tools were rejected)

**Concepts learned**

- [x] Langflow **typed I/O** → Zod merge schemas on document tools (`DocumentDraft`)
- [x] LLM produces structured merge data; Typst templates own layout (LLM never authors `.typ`)
- [x] Merge-field validation and missing-field UX (`validateMerge` + `preview` missing-fields path)
- [x] Why documents must be deterministic — Typst templates in repo, not LLM-authored `.typ`
- [x] When an agent is warranted vs a plain deterministic function (LLM for fuzzy intent; code for validation/render)
- [x] Exposing non-connector tools through the registry without breaking the connector boundary — `registerTools()` + `getDocumentTools()`
- [x] Typst CLI compile flow (`--input` mapping, spawn → stdout → Buffer) — stub + argv mapping tested; real compile runs in Week 5 worker, not preview path
- [x] Gemini `functionResponse` must be a JSON object (Struct), not a bare array

---

### Phase 4 — Approval + Write Tools (Week 4)

**Build**

- [ ] 26 `packages/agent-core/policy` — tool allowlist, read vs write rules
- [ ] 27 `AgentApprovalPlan` Prisma model
- [ ] 28 Endpoint — `POST /api/v1/agent/sessions/:id/approve`
- [ ] 29 Approved write tools — `create_property`, `create_document`
- [ ] 30 Block write tools without explicit approval record
- [ ] 31 Milestone: agent cannot create property/document without approval

**Concepts learned**

- [ ] _(none yet)_

**Concepts to learn**

- [ ] Langflow **Flow** pattern → explicit workflow steps (LLM → preview → approval → write)
- [ ] Human-in-the-loop / approval gating
- [ ] Least privilege for agents (read auto-run, write gated)
- [ ] Replayable approval plans from audit log
- [ ] Idempotency keys on create tools

---

### Phase 5 — Async Worker (Week 5)

**Build**

- [ ] 32 Redis + BullMQ setup
- [ ] 33 `apps/worker` — background job processor
- [ ] 34 `AgentRun` Prisma model — `queued`, `running`, `completed`, `failed`
- [ ] 35 Endpoint — `GET /api/v1/agent/runs/:runId`
- [ ] 36 Move PDF generation to worker (Typst compiler)
- [ ] 37 Document endpoints — list, metadata, download
- [ ] 38 Retries + timeout handling on failed jobs
- [ ] 39 Milestone: chat returns `runId` immediately; PDF completes async

**Concepts learned**

- [ ] _(none yet)_

**Concepts to learn**

- [ ] Sync chat vs async heavy work (BullMQ)
- [ ] Langflow async node equivalent → worker job as a flow step
- [ ] Job idempotency and retry design
- [ ] Polling run status from frontend (no WebSocket in v1)

---

### Phase 6 — Multi-Tenant + Web UI (Week 6)

**Build**

- [ ] 40 Tenant config packages — `tenants/acwd-demo`, `tenants/pge-demo`
- [ ] 41 `packages/connector-salesforce` — mock connector first, jsforce stub
- [ ] 42 Workflow package — `workflows/document-generation/`
- [ ] 43 `apps/web` — Next.js chat UI
- [ ] 44 Approval button + pending plan review UI
- [ ] 45 Run polling + document download in UI
- [ ] 46 Connectors admin page
- [ ] 47 Milestone: switch tenant config ACWD → mock Salesforce without changing agent core

**Concepts learned**

- [ ] _(none yet)_

**Concepts to learn**

- [ ] Langflow **authoring vs runtime** → tenant config + code (authoring) vs agent-api (runtime)
- [ ] Tenant config over custom code
- [ ] Same semantic tools, different connectors behind them
- [ ] Platform thinking for PG&E (Salesforce + document generation)
- [ ] Optional: MCP adapter (deferred unless needed)

---

## Langflow Concept Map (Learning Reference)

Track when each Langflow-inspired concept clicks during the build:

| Langflow concept | Our implementation | Learned? |
|---|---|:---:|
| Component | `ToolDefinition` in connector SDK | [x] |
| Custom component | `packages/connector-*` | [x] |
| Component registry | `agent-core/tools/registry.ts` | [x] |
| Flow / graph | Workflow in `agent-core` | [ ] |
| Graph executor | Agent runner loop | [x] |
| Playground | Session message API | [x] |
| Flow as API | Agent REST endpoints | [x] |
| Typed I/O | Zod on every tool | [x] |
| Authoring vs runtime | Code + tenant config vs agent-api | [ ] |

---

## Design Principles Checklist

Senior-level ideas from the build plan — check off when you can explain each one in your own words:

- [x] Separate orchestration from business systems (connector boundary)
- [x] Tools are capabilities, not raw API endpoints (semantic tool design)
- [x] LLM reasons; backend enforces (Zod + policy + approval)
- [x] Documents are deterministic (Typst templates + compiler; LLM supplies merge data only) — templates + merge validation + preview + compile stub (`compileToPdf` unwired until Week 5 worker)
- [x] Everything auditable (tool call log, replayable runs)
- [ ] Sync chat, async heavy work (BullMQ worker)
- [ ] Tenant config over custom code (reusable platform)
- [ ] Evals before autonomy (read-only first, approved writes second) — read-only tools live; write tools not wired yet

---

## Decisions Made During Build

- **Two-system architecture** — `agent-platform` orchestrates; `fast-acwd-api` is system of record. Agent calls ACWD over HTTP only.
- **Langflow concepts, not Langflow code** — borrow component/registry/executor/playground/API patterns; skip visual canvas and LangChain.
- **Code-first workflows** — no drag-and-drop flow builder in v1; workflows defined in TypeScript + tenant config.
- **Stack** — Fastify, TypeScript, Zod, Prisma, PostgreSQL, BullMQ, Redis, Ollama (dev), Gemini (hosted; OpenAI/Anthropic pluggable via same `LLMProvider`).
- **Defer** — LangGraph, Temporal/Conductor, MCP as core platform (MCP optional Week 6).
- **Read-only first** — write tools gated behind approval flow (Week 4).
- **Documents** — Typst templates (`.typ`) + Typst compiler → PDF; LLM supplies merge data only. Templates live in `document-renderer`; the LLM never writes Typst source.
- **Template metadata is the single source of truth** — `templates.ts` `fields` drive the merge schema, `validateMerge`, and `list_templates` metadata (`toTemplateMetadata`), so the `.typ`, validator, and tool never drift.
- **Milestone account numbers** — Phase 3 docs used `00123456` as a placeholder; local ACWD data needs a real billable account (e.g. `40149632` + `94536`).
- **Gemini tool results** — `functionResponse.response` must be a protobuf Struct (JSON object). Wrap arrays/primitives (e.g. former bare `list_templates` array); prefer object-shaped tool returns like `{ templates: [...] }`.
- **Preview is read-only** — Week 3 `preview()` returns a merge summary + missing-fields list only; no stored PDF, no writes, no approval. Actual Typst compile is deferred to the Week 5 worker.
- **Agent vs plain function** — the deterministic fetch→fill→render path could be a script; the agent is warranted for turning fuzzy natural-language intent into the right validated tool calls. LLM handles ambiguity; code owns validation and rendering.
- **Observability v1** — Postgres audit tables + Pino; no PostHog in v1.

---

## Notes

- `connector-acwd.getTools()` returns read-only semantic tools: `lookup_acwd_account`, `list_programs`, `get_program`, `list_program_statuses`.
- `packages/document-renderer` public API (via `index.ts`): `TEMPLATES`, `listTemplates`, `getTemplate`, `documentDraftSchema`, `validateMerge`, `preview`, `compileToPdf`, `buildArgvArray`, `getDocumentTools`, `UnknownTemplateError`, `MissingFieldsError`, and types (`DocumentTemplate`, `TemplateField`, `DocumentDraft`, `MergeValidation`, `PreviewResult`). `summarizeMerge` stays private in `preview.ts`.
- `ToolRegistry.registerTools(tools)` registers non-connector tools alongside connector tools; duplicate names throw across both paths.
- Document field keys must match across three places: `templates.ts` `fields[].key`, `documentDraftSchema` keys, and `sys.inputs.at(...)` names in `application-summary.typ`.
- `document-renderer` is not an HTTP `Connector`; agent-api wires with `registry.registerFromConnectors([acwd])` then `registry.registerTools(getDocumentTools())`.
- `list_templates` returns `{ templates: TemplateMetaData[] }` (Gemini-safe object). `eligibilityStatus` is optional — omitted from `previewSummary` when unset.
- `documents` table is scaffolded for Weeks 4–5; Week 3 `preview_document` does **not** insert rows.
- `fast-acwd-api` applications module is live: `POST/GET /api/v1/applications` (create, list, get by id). Agent `create_application` tool is Week 4 (approval-gated).
- `POST /api/v1/agent/sessions/:id/messages` returns `stepsUsed`, `toolCallsExecuted`, and the assistant message.
- Runner appends assistant `toolCalls` and `tool` results to in-memory history within a turn; only final assistant text is persisted to `agent_messages` — full tool detail is in `agent_tool_calls`.
- `normalizeJsonSchema` runs on all tool schemas in the registry (required for Gemini; harmless for Ollama).
- Local env defaults: `ACWD_API_BASE_URL=http://localhost:3000/api/v1`, `AGENT_API_PORT=3002`, `LLM_PROVIDER=ollama`, `LLM_MODEL=llama3.1:latest`. Gemini: `LLM_PROVIDER=gemini` + `GEMINI_API_KEY`.
- Seed tenant before milestone test: `pnpm db:seed`
- Update **Concepts learned** checkboxes as you finish each phase, not just build tasks.

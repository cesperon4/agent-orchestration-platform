# Phase 3 — Document Preview (Week 3)

Implementation plan and learning checklist for the next phase of the Agent Platform.

Reference: [project-overview.md](./project-overview.md) · [architecture.md](./architecture.md) · [progress-tracker.md](./progress-tracker.md)

---

## Goal

Give the read-only agent the ability to **preview a document** before anything is written or generated.

The agent gathers account + program data with the Week 2 read tools, then calls two new tools:

- `list_templates` — discover which document types exist
- `preview_document` — validate a structured `DocumentDraft` merge object against a Typst template's required fields and return a preview summary + a list of missing fields

**No PDF is stored, no business data is mutated, no approval is needed.** Preview is read-only. This keeps us aligned with the "read-only first, approved writes second" principle. Actual Typst-to-PDF compilation is optional in Week 3 and moves to the async worker in Week 5.

**Milestone:** with a real ACWD account (e.g. _"Preview an application summary for account 40149632 in 94536"_ — `00123456` in older docs is a placeholder), the agent looks up the account, calls `list_templates` / `preview_document`, and reports the merge summary plus any missing required fields — all logged in `agent_tool_calls`.

---

## Learning Checklist

Check each box when you can explain the concept in your own words. These are the Phase 3 entries from the tracker plus the sub-skills you actually exercise.

### Core concepts (from progress-tracker Phase 3)

- [x] **Langflow typed I/O → Zod merge schemas on document tools.** A tool's input schema (`DocumentDraft`) is a typed contract. The LLM fills it; the renderer owns the output. Same component-with-typed-ports idea as Week 2 tools, now applied to documents.
- [x] **LLM produces structured merge data; Typst templates own layout and PDF.** The model never writes `.typ` source or free-form document text. It only supplies field values. Layout is developer-authored and versioned.
- [x] **Merge-field validation and missing-field UX.** Validate the draft against the template's `requiredFields`. When fields are missing, return them so the LLM can ask the user follow-up questions — don't throw.
- [x] **Why documents must be deterministic.** Given the same merge data + template, the output is identical every time. This is why Typst templates live in the repo, not in the LLM's response.

### Supporting skills you will practice

- [x] Scaffolding a new pnpm workspace package (`packages/document-renderer`) that mirrors the existing package conventions (ESM, `NodeNext`, `dist` build, `workspace:*` deps).
- [x] Registering non-connector tools into the `ToolRegistry` without violating the connector boundary — `registerTools()` + `getDocumentTools()` wired in agent-api.
- [x] Adding a Prisma model (`documents`), creating a migration, and regenerating the client.
- [x] Designing a tool that returns a rich structured result (`{ previewSummary, missingFields }`) rather than a boolean, so the agent can reason about the gaps.
- [x] Reading a Typst template's required fields from a single source of truth so the schema, the validator, and the template never drift.

### Concept-map update (mirror into progress-tracker when done)

- [x] `Typed I/O` row: confirm it clicks again with document tools.
- [x] `Documents are deterministic` design principle: flip to `[x]` in the Design Principles Checklist.

---

## Architecture Decisions To Make First

Two small design choices unblock everything else. Recommended answers below.

### 1. How do `list_templates` / `preview_document` reach the registry?

The registry only knows how to pull tools from `Connector.getTools()` (see `registerFromConnectors` in `packages/agent-core/src/tools/registry.ts`). The document renderer is **not** an external system, so making it an HTTP `Connector` would misuse the abstraction.

**Recommended:** add a small `registerTools(tools: ToolDefinition[])` method to `ToolRegistry` and have `document-renderer` export a `getDocumentTools(deps)` factory that returns `ToolDefinition[]`. This keeps the connector boundary honest (connectors = external systems) while still funneling every tool through one registry and one audit path.

Alternative (lower churn, slightly less clean): wrap the renderer in a local `DocumentToolsProvider` that implements the `Connector` interface with a no-op `healthCheck`. Pick this only if you want zero changes to `agent-core`.

### 2. Does Week 3 actually compile PDFs?

**Recommended:** no. `preview_document` is validation + summary only. Implement `compile.ts` as a thin, tested wrapper but do not call it from the preview path. Wiring the Typst CLI into a request thread is a Week 5 worker concern. This keeps the chat request fast and avoids a hard Typst binary dependency during Week 3.

---

## Implementation Steps

Ordered so each step compiles and is testable before the next. Tracker task numbers (19–24) in brackets.

### Step 1 — Scaffold `packages/document-renderer` [task 19a]

Mirror `packages/connector-acwd` structure.

- `packages/document-renderer/package.json` — name `@agent-platform/document-renderer`, `type: module`, `main`/`types` → `dist`, scripts `build`/`typecheck`/`test`, deps `zod` (+ `workspace:*` on `@agent-platform/connector-sdk` for `ToolDefinition`/`ConnectorContext` types), devDeps `typescript`, `vitest`, `@types/node`.
- `packages/document-renderer/tsconfig.json` — copy verbatim from `connector-acwd/tsconfig.json` (`ES2022`, `NodeNext`, `strict`, `declaration`, `outDir: dist`, `rootDir: src`).
- `src/` files: `index.ts`, `templates.ts`, `merge.ts`, `preview.ts`, `compile.ts`, `tools.ts`.
- Run `pnpm install` at the workspace root so the new package links.

### Step 2 — Template registry + required-field source of truth [tasks 19, 21]

Create `packages/document-renderer/templates/application-summary.typ` (developer-authored layout) and a `src/templates.ts` that is the **single source of truth** for template metadata:

```typescript
export type TemplateField = { key: string; label: string; required: boolean };

export type DocumentTemplate = {
  id: string;              // "application-summary"
  displayName: string;     // "Application Summary"
  description: string;
  path: string;            // absolute path to the .typ file
  fields: TemplateField[]; // drives both the merge schema and the validator
};

export const TEMPLATES: Record<string, DocumentTemplate> = { /* ... */ };

export function listTemplates(): DocumentTemplate[];
export function getTemplate(id: string): DocumentTemplate | undefined;
```

Deriving the merge schema and the validator from `fields` prevents drift between the `.typ` file, the Zod schema, and the missing-field check.

### Step 3 — `DocumentDraft` schema + `validateMerge` [tasks 22, 23]

In `src/merge.ts`:

```typescript
export const documentDraftSchema = z.object({
  templateId: z.string().min(1),
  accountName: z.string().optional(),
  programName: z.string().optional(),
  address: z.string().optional(),
  eligibilityStatus: z.string().optional(),
});
export type DocumentDraft = z.infer<typeof documentDraftSchema>;

export type MergeValidation = { valid: boolean; missingFields: string[] };

export function validateMerge(
  draft: DocumentDraft,
  template: DocumentTemplate,
): MergeValidation; // required field present? collect the ones that are not
```

Keep the schema shape identical to the `DocumentDraft` in `architecture.md` so preview (Week 3) and create (Week 4) re-validate the *same* object — that's an invariant.

### Step 4 — `preview()` [tasks 22, 23]

In `src/preview.ts`:

```typescript
export type PreviewResult = {
  templateId: string;
  previewSummary: string | null;   // human-readable merge summary when valid
  missingFields: string[];         // required keys still empty
};

export function preview(draft: DocumentDraft): PreviewResult;
```

- Look up the template via `getTemplate(draft.templateId)`; if unknown, throw a typed `UnknownTemplateError` (the runner audits it as `failed` and feeds it back to the LLM).
- Run `validateMerge`. If invalid, return `{ previewSummary: null, missingFields }`.
- If valid, return a summary string (e.g. "Application Summary for Jane Doe — Program: Lawn Rebate — 123 Main St — Eligible").
- **Do not** compile a PDF here in Week 3.

### Step 5 — `compile.ts` stub (not wired) [task 19b] ✓

Implemented `compileToPdf(draft): Promise<Buffer>` — validates via `validateMerge`, throws `MissingFieldsError` / `UnknownTemplateError`, builds argv with `buildArgvArray`, spawns `TYPST_BIN` (default `typst`), collects stdout into a `Buffer`. Unit tests cover argv mapping (7) and validation guards (2). Not referenced by preview path or agent-api. Integration test with real Typst CLI optional (behind `INTEGRATION=1`).

### Step 6 — Expose the tools [tasks 21, 22]

In `src/tools.ts`, export a factory returning `ToolDefinition[]`:

- `list_templates` — `readOnly: true`, empty/optional input schema, handler returns `listTemplates()` metadata (id, displayName, description, required field keys). Description: "List available document templates. Call this before preview_document to get a valid templateId and its required fields."
- `preview_document` — `readOnly: true`, `inputSchema: documentDraftSchema`, handler returns `preview(input)`. Description should tell the model to gather account/program data with the read tools first, and that missing fields should be asked back to the user.

Both are read-only, so they need **no** policy/approval work — that's Week 4.

### Step 7 — Register tools in the agent module [tasks 21, 22]

`ToolRegistry.registerTools()` is done in `agent-core`. Remaining:

In `apps/agent-api/src/modules/agent/index.ts`, after building the registry:

```typescript
registry.registerFromConnectors([fastify.acwdConnector]);
registry.registerTools(getDocumentTools()); // new
```

(Add `@agent-platform/document-renderer` to `apps/agent-api/package.json` and implement `getDocumentTools()` in Step 6 first.)

### Step 8 — `documents` Prisma model [task 20]

Add to `apps/agent-api/prisma/schema.prisma` (matches the table spec in `architecture.md`):

```prisma
enum DocumentStatus {
  preview
  generated
  failed

  @@map("document_status")
}

model Document {
  id         String         @id @default(cuid())
  sessionId  String         @map("session_id")
  session    AgentSession   @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  runId      String?        @map("run_id")        // FK to agent_runs added Week 5
  templateId String         @map("template_id") @db.VarChar(100)
  storageKey String?        @map("storage_key") @db.VarChar(500)
  status     DocumentStatus
  createdAt  DateTime       @default(now()) @map("created_at")

  @@index([sessionId, createdAt])
  @@map("documents")
}
```

Add the back-relation `documents Document[]` to `AgentSession`, then create the migration and regenerate the client (Prisma output is `apps/agent-api/src/generated/prisma`).

> Note: in Week 3, `preview_document` does **not** write a `documents` row (preview is ephemeral). The table lands now so the create/generate path in Weeks 4–5 has its schema ready. If you prefer to defer the model to Week 4, that's acceptable — but scaffolding it here is low-cost.

### Step 9 — Milestone verification [task 24]

With `fast-acwd-api` on :3000 and the agent API on :3002, seeded tenant (`pnpm db:seed`):

1. `POST /api/v1/agent/sessions` → get a session id.
2. `POST /api/v1/agent/sessions/:id/messages` with a real account, e.g. _"Preview an application summary for account 40149632 in 94536"_ (`00123456` is a doc placeholder and will 404).
3. Confirm the agent: calls `lookup_acwd_account`, then `list_templates` (or already knows the id), then `preview_document`; and that the assistant message reports the summary + any missing fields.
4. Confirm `agent_tool_calls` has rows for each tool with `read_only = true`, `status = completed`, and sensible `duration_ms`.

---

## Files Touched

New:

```
packages/document-renderer/
├── package.json
├── tsconfig.json
├── templates/application-summary.typ
└── src/
    ├── index.ts        → re-exports tools, types, preview
    ├── templates.ts    → TEMPLATES + list/get + required fields (source of truth)
    ├── merge.ts        → documentDraftSchema + validateMerge
    ├── preview.ts      → preview()
    ├── compile.ts      → compileToPdf() stub (not wired in Week 3)
    └── tools.ts        → getDocumentTools(): ToolDefinition[]
```

Modified:

```
packages/agent-core/src/tools/registry.ts   → registerTools(tools); registerFromConnectors delegates ✓
packages/agent-core/test/registry.test.ts   → registerTools + cross-path duplicate tests ✓
packages/document-renderer/src/compile.ts   → compileToPdf + buildArgvArray ✓
packages/document-renderer/src/merge.ts    → MissingFieldsError ✓
packages/document-renderer/src/index.ts     → export compile helpers ✓
packages/document-renderer/test/compile.test.ts ✓
apps/agent-api/package.json                  → dep on document-renderer ✓
apps/agent-api/src/modules/agent/index.ts    → registry.registerTools(getDocumentTools()) ✓
apps/agent-api/prisma/schema.prisma          → Document model + DocumentStatus enum + AgentSession relation ✓
apps/agent-api/prisma/migrations/            → init migration includes documents ✓
packages/document-renderer/src/tools.ts      → getDocumentTools(); list_templates returns { templates } ✓
packages/llm/src/gemini.ts                   → wrap non-object tool results for functionResponse ✓
apps/agent-api/.env(.example)                → TYPST_BIN optional (compile reads process.env.TYPST_BIN ?? "typst")
```

---

## Guardrails / Invariants To Respect

Pulled from `architecture.md` — do not violate these while building Phase 3:

- The LLM receives **semantic tool names** only (`preview_document`), never template internals or file paths.
- Every tool execution validates args with Zod **before** running — `documentDraftSchema.parse` in the registry, same as today.
- Every tool execution writes an `agent_tool_calls` audit row — free, since the runner already does this for all registry tools.
- Documents are produced by `document-renderer` from **developer-authored `.typ` templates** — the LLM never authors Typst source or free-form document text.
- Preview and create re-validate the **same** `DocumentDraft` schema (design now so Week 4 reuses it).
- `document-renderer` never imports from `apps/agent-api` or `apps/web`, and never touches the ACWD database.
- `preview_document` and `list_templates` are `readOnly: true` — no approval, no writes, no stored PDF in Week 3.

---

## Definition of Done

- [x] `packages/document-renderer` builds and its unit tests pass (`validateMerge`, `preview`, `compile` argv + validation guards, `tools`).
- [x] `ToolRegistry.registerTools()` implemented; duplicate-name guard shared with `registerFromConnectors`.
- [x] `list_templates` and `preview_document` appear in `registry.listToolSchemas()` and pass the Gemini-safe `normalizeJsonSchema` compile without error.
- [x] `Document` model migrated; Prisma client regenerated; app boots.
- [x] Milestone prompt returns a preview summary + missing-fields list, with matching read-only audit rows.
- [x] `progress-tracker.md` updated: Phase 3 complete; Next → Phase 4.

## Status (as of latest work)

**Done:** Steps 1–9 — package scaffold through milestone verification. Document tools wired in agent-api; `documents` table scaffolded (no preview writes); Gemini tool-result Struct wrap; `list_templates` returns `{ templates: [...] }`.

**Remaining for Phase 3:** none. Proceed to Phase 4 (approval + write tools).

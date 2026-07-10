import { describe, it, expect } from "vitest";
import { getDocumentTools } from "../src/tools.js";
import type { TemplateMetaData } from "../src/templates.js";
import { UnknownTemplateError, type PreviewResult } from "../src/preview.js";

describe("returns list_templates and preview_document", () => {
  const EXPECTED_TOOLS = {
    list_templates: { readOnly: true },
    preview_document: { readOnly: true },
    // create_document: { readOnly: false },  // later
  } as const;
  it("returns list_templates and preview_document", () => {
    const tools = getDocumentTools().map((tool) => tool.name);
    expect(tools.sort()).toEqual(Object.keys(EXPECTED_TOOLS).sort());
  });

  it("marks both tools as readOnly", () => {
    const tools = getDocumentTools();
    for (const tool of tools) {
      const expected = EXPECTED_TOOLS[tool.name as keyof typeof EXPECTED_TOOLS];
      expect(expected).toBeDefined();
      expect(tool.readOnly).toBe(expected.readOnly);
    }
  });
});

describe("list_templates handler", () => {
  it("returns metadata for application-summary", async () => {
    const mockCtx = { tenantId: "t1", tenantSlug: "test" };
    const listTemplatesTool = getDocumentTools().find(
      (t) => t.name === "list_templates",
    );
    expect(listTemplatesTool).toBeDefined();

    const result = (await listTemplatesTool!.handler(
      {},
      mockCtx,
    )) as { templates: TemplateMetaData[] };

    expect(result).toEqual(
      expect.objectContaining({ templates: expect.any(Array) }),
    );

    const applicationSummaryTemplate = result.templates.find(
      (template) => template.id === "application-summary",
    );
    expect(applicationSummaryTemplate).toBeDefined();
    expect(applicationSummaryTemplate!.displayName).toBe("Application Summary");
    expect(applicationSummaryTemplate!.requiredFields).toEqual(
      expect.arrayContaining(["accountName", "programName", "address"]),
    );
    expect(applicationSummaryTemplate!.optionalFields).toEqual(
      expect.arrayContaining(["eligibilityStatus"]),
    );
  });

  it("does not expose internal path", async () => {
    const mockCtx = { tenantId: "t1", tenantSlug: "test" };
    const tool = getDocumentTools().find((t) => t.name === "list_templates")!;
    const result = (await tool.handler({}, mockCtx)) as {
      templates: TemplateMetaData[];
    };
    expect(result.templates.every((t) => !("path" in t))).toBe(true);
  });

  it("returns a summary when the draft is complete", async () => {
    const mockCtx = { tenantId: "t1", tenantSlug: "test" };
    const tool = getDocumentTools().find((t) => t.name === "preview_document")!;

    const result = (await tool.handler(
      {
        templateId: "application-summary",
        accountName: "Jane Doe",
        programName: "Lawn Rebate",
        address: "123 Main St",
      },
      mockCtx,
    )) as PreviewResult;

    expect(result.missingFields).toEqual([]);
    expect(result.previewSummary).toContain("Jane Doe");
    expect(result.previewSummary).toContain("Application Summary");
  });

  it("returns missingFields when draft is incomplete", async () => {
    const mockCtx = { tenantId: "t1", tenantSlug: "test" };
    const tool = getDocumentTools().find((t) => t.name === "preview_document");

    const result = (await tool!.handler(
      { templateId: "application-summary" },
      mockCtx,
    )) as PreviewResult;

    expect(result.previewSummary).toBeNull();
    expect(result.missingFields).toEqual(
      expect.arrayContaining(["accountName", "programName", "address"]),
    );
  });

  it("throws UnknownTemplateError for an unknown templateId", async () => {
    const mockCtx = { tenantId: "t1", tenantSlug: "test" };
    const tool = getDocumentTools().find((t) => t.name === "preview_document");
    await expect(
      tool!.handler({ templateId: "does-not-exist" }, mockCtx),
    ).rejects.toThrow(UnknownTemplateError);
  });
});

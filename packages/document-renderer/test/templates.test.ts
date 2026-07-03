import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { listTemplates, getTemplate } from "../src/templates.js";
import { validateMerge, documentDraftSchema } from "../src/merge.js";

describe("template registry", () => {
  it("lists at least the application-summary template", () => {
    const ids = listTemplates().map((t) => t.id);
    expect(ids).toContain("application-summary");
  });

  it("returns undefined for unknown template", () => {
    expect(getTemplate("does-not-exist")).toBeUndefined();
  });

  it("points at a .typ file that exists on disk", () => {
    const template = getTemplate("application-summary")!;
    expect(template.path.endsWith(".typ")).toBe(true);
    expect(existsSync(template.path)).toBe(true);
  });

  it("declares required fields", () => {
    const template = getTemplate("application-summary")!;
    const required = template.fields
      .filter((f) => f.required)
      .map((f) => f.key);
    expect(required).toContain("accountName");
  });
});

describe("documentDraftSchema", () => {
  it("requires templateId", () => {
    expect(() => documentDraftSchema.parse({})).toThrow();
  });

  it("accepts partial merge data", () => {
    const result = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
    });
    expect(result.templateId).toBe("application-summary");
  });
});

describe("validateMerge", () => {
  const template = getTemplate("application-summary");

  it("returns valid when all required fields are present", () => {
    const draft = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "Lawn Rebate",
      address: "123 Main St",
    });

    const result = validateMerge(draft, template!);
    expect(result.valid).toBe(true);
    expect(result.missingFields).toEqual([]);
  });

  it("reports missing required fields", () => {
    const draft = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
    });

    const result = validateMerge(draft, template!);
    expect(result.valid).toBe(false);
    expect(result.missingFields).toContain("programName");
    expect(result.missingFields).toContain("address");
    expect(result.missingFields).not.toContain("eligibilityStatus");
  });

  it("treats empty strings as missing", () => {
    const draft = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "",
      address: "123 Main St",
    });

    const result = validateMerge(draft, template!);
    expect(result.valid).toBe(false);
    expect(result.missingFields).toContain("programName");
  });
});

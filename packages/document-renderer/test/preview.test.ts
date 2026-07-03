import { describe, it, expect } from "vitest";
import { preview, UnknownTemplateError } from "../src/preview.js";

describe("preview", () => {
  it("returns a summary when all required fields are present", () => {
    const result = preview({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "Test Program",
      address: "test address",
      eligibilityStatus: "Eligible",
    });

    expect(result.templateId).toBe("application-summary");
    expect(result.missingFields).toEqual([]);
    expect(result.previewSummary).toContain("Jane Doe");
    expect(result.previewSummary).toContain("Application Summary");
  });

  it("returns missing fields and null summary when incomplete", () => {
    const result = preview({
      templateId: "application-summary",
      accountName: "Jane Doe",
    });

    expect(result.missingFields).toContain("programName");
    expect(result.missingFields).toContain("address");
    expect(result.previewSummary).toBeNull();
  });

  it("omits optional fields from the summary when absent", () => {
    const result = preview({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "Test Program",
      address: "test address",
    });

    expect(result.previewSummary).not.toContain("Eligibility Status");
    expect(result.missingFields).toEqual([]);
  });

  it("throws UnknownTemplateError for an unknown template", () => {
    expect(() => preview({ templateId: "does-not-exist" })).toThrow(
      UnknownTemplateError,
    );
  });
});

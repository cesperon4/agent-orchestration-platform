import { describe, expect, it } from "vitest";
import { buildArgvArray, compileToPdf } from "../src/compile.js";
import { getTemplate } from "../src/templates.js";
import { documentDraftSchema, MissingFieldsError } from "../src/merge.js";
import { UnknownTemplateError } from "../src/preview.js";

describe("build argument array to compile", () => {
  const draft = documentDraftSchema.parse({
    templateId: "application-summary",
    accountName: "Jane Doe",
    programName: "Lawn Rebate",
    address: "123 Main St, Fremont CA 94536",
    eligibilityStatus: "Eligible",
  });
  const template = getTemplate(draft.templateId)!;

  it("returns compile as the first argument", () => {
    expect(buildArgvArray(draft, template)[0]).toBe("compile");
  });

  it("returns template path and - as the last two arguments", () => {
    const argv = buildArgvArray(draft, template);
    expect(argv[argv.length - 1]).toBe("-");
    expect(argv[argv.length - 2]).toBe(template.path);
  });

  it("maps each non-empty merge field to --input key=value pairs", () => {
    const argv = buildArgvArray(draft, template);
    expect(argv).toEqual([
      "compile",
      "--input",
      "accountName=Jane Doe",
      "--input",
      "programName=Lawn Rebate",
      "--input",
      "address=123 Main St, Fremont CA 94536",
      "--input",
      "eligibilityStatus=Eligible",
      template.path,
      "-",
    ]);
  });

  it("skips optional field when absent from draft", () => {
    const draft_ommit_optional = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "Lawn Rebate",
      address: "123 Main St, Fremont CA 94536",
    });
    const argv = buildArgvArray(draft_ommit_optional, template);
    expect(argv).toEqual([
      "compile",
      "--input",
      "accountName=Jane Doe",
      "--input",
      "programName=Lawn Rebate",
      "--input",
      "address=123 Main St, Fremont CA 94536",
      template.path,
      "-",
    ]);
  });

  it("skips optional field when empty string", () => {
    const draft_ommit_optional = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: "Jane Doe",
      programName: "Lawn Rebate",
      address: "123 Main St, Fremont CA 94536",
      eligibilityStatus: "",
    });

    const argv = buildArgvArray(draft_ommit_optional, template);
    expect(argv).toEqual([
      "compile",
      "--input",
      "accountName=Jane Doe",
      "--input",
      "programName=Lawn Rebate",
      "--input",
      "address=123 Main St, Fremont CA 94536",
      template.path,
      "-",
    ]);
  });

  it("does not include templateId as input", () => {
    const argv = buildArgvArray(draft, template);
    expect(argv).not.toContain("templateId=application-summary");
  });

  it("trims whitespace from field values", () => {
    const draft_with_whitespace = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: " Jane Doe ",
      programName: " Lawn Rebate ",
      address: "123 Main St, Fremont CA 94536",
      eligibilityStatus: "",
    });

    const argv = buildArgvArray(draft_with_whitespace, template);

    expect(argv).not.toContain("accountName= Jane Doe ");
    expect(argv).toContain("accountName=Jane Doe");
    expect(argv).not.toContain("programName= Lawn Rebate ");
    expect(argv).toContain("programName=Lawn Rebate");
  });
});

describe("compile template into a pdf", () => {
  it("throws an UnknownTemplateError for unknown template id", async () => {
    const draft = documentDraftSchema.parse({
      templateId: "lawn-rebate",
      accountName: " Jane Doe ",
      programName: " Lawn Rebate ",
      address: "123 Main St, Fremont CA 94536",
    });
    await expect(() => compileToPdf(draft)).rejects.toThrow(
      UnknownTemplateError,
    );
  });

  it("throws a MissingFieldsError when required fields are missing", async () => {
    const draft = documentDraftSchema.parse({
      templateId: "application-summary",
      accountName: " Jane Doe ",
    });
    await expect(compileToPdf(draft)).rejects.toThrow(MissingFieldsError);
  });
});

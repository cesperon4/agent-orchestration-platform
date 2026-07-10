import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const currentDir = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(currentDir, "..", "templates");

export type TemplateField = {
  key: string; // must match DocumentDraft keys AND sys.inputs keys in the .typ
  label: string; // human-readable, used for missing-field messages
  required: boolean;
};

export type TemplateBase = {
  id: string;
  displayName: string;
  description: string;
};

export type DocumentTemplate = TemplateBase & {
  path: string; // absolute path to the .typ file
  fields: TemplateField[];
};

export type TemplateMetaData = TemplateBase & {
  requiredFields: string[];
  optionalFields: string[];
};

export const TEMPLATES: Record<string, DocumentTemplate> = {
  "application-summary": {
    id: "application-summary",
    displayName: "Application Summary",
    description:
      "A one-page summary of a rebate application: account, program, address, and eligibility status.",
    path: join(templatesDir, "application-summary.typ"),
    fields: [
      { key: "accountName", label: "Account Name", required: true },
      { key: "programName", label: "Program Name", required: true },
      { key: "address", label: "Service Address", required: true },
      {
        key: "eligibilityStatus",
        label: "Eligibility Status",
        required: false,
      },
    ],
  },
};

export function listTemplates(): DocumentTemplate[] {
  return Object.values(TEMPLATES);
}

export function toTemplateMetadata(
  template: DocumentTemplate,
): TemplateMetaData {
  return {
    id: template.id,
    displayName: template.displayName,
    description: template.description,
    requiredFields: template.fields
      .filter((field) => field.required)
      .map((f) => f.key),
    optionalFields: template.fields
      .filter((field) => !field.required)
      .map((f) => f.key),
  };
}

export function getTemplate(id: string): DocumentTemplate | undefined {
  return TEMPLATES[id];
}

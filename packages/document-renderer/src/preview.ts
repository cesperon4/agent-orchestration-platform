import { getTemplate, type DocumentTemplate } from "./templates.js";
import { validateMerge, type DocumentDraft } from "./merge.js";

export class UnknownTemplateError extends Error {
  constructor(templateId: string) {
    super(`Unknown template: ${templateId}`);
    this.name = "UnknownTemplateError";
  }
}

export type PreviewResult = {
  templateId: string;
  previewSummary: string | null; // human-readable summary when valid, null when fields are missing
  missingFields: string[]; // required field keys still empty
};

export function preview(draft: DocumentDraft): PreviewResult {
  const template = getTemplate(draft.templateId);
  if (!template) {
    throw new UnknownTemplateError(draft.templateId);
  }

  const { valid, missingFields } = validateMerge(draft, template);

  if (!valid) {
    return {
      templateId: draft.templateId,
      previewSummary: null,
      missingFields,
    };
  }

  return {
    templateId: draft.templateId,
    previewSummary: summarizeMerge(draft, template),
    missingFields: [],
  };
}

function summarizeMerge(
  draft: DocumentDraft,
  template: DocumentTemplate,
): string {
  const lines = template.fields
    .map((field) => {
      const value = draft[field.key as keyof DocumentDraft];
      if (value === undefined || value === null || value === "") return null;
      return `${field.label}: ${String(value)}`;
    })
    .filter((line): line is string => line !== null);

  return `${template.displayName}\n${lines.join("\n")}`;
}

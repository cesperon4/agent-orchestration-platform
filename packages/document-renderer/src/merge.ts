import { z } from "zod";
import type { DocumentTemplate } from "./templates.js";

/*paramters required to create template*/
export const documentDraftSchema = z.object({
  templateId: z.string().min(1),
  accountName: z.string().optional(),
  programName: z.string().optional(),
  address: z.string().optional(),
  eligibilityStatus: z.string().optional(),
});

export type DocumentDraft = z.infer<typeof documentDraftSchema>;

export type MergeValidation = {
  valid: boolean;
  missingFields: string[];
};

export class MissingFieldsError extends Error {
  constructor(readonly missingFields: string[]) {
    super(`Missing required fields: ${missingFields.join(", ")}`);
    this.name = "MissingFieldsError";
  }
}

/*
For this template, does this draft have every required field filled?
*/
export function validateMerge(
  draft: DocumentDraft,
  template: DocumentTemplate,
): MergeValidation {
  const missingFields: string[] = [];

  for (const field of template.fields) {
    if (!field.required) continue;

    const value = draft[field.key as keyof DocumentDraft];
    const isEmpty =
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "");

    if (isEmpty) missingFields.push(field.key);
  }

  return { valid: missingFields.length === 0, missingFields };
}

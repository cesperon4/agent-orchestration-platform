export {
  TEMPLATES,
  listTemplates,
  getTemplate,
  type TemplateField,
  type DocumentTemplate,
} from "./templates.js";

export {
  documentDraftSchema,
  validateMerge,
  type DocumentDraft,
  type MergeValidation,
} from "./merge.js";

export {
  preview,
  UnknownTemplateError,
  type PreviewResult,
} from "./preview.js";

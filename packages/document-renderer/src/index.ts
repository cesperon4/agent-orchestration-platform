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
  MissingFieldsError,
  type DocumentDraft,
  type MergeValidation,
} from "./merge.js";

export {
  preview,
  UnknownTemplateError,
  type PreviewResult,
} from "./preview.js";

export { getDocumentTools } from "./tools.js";

export { compileToPdf, buildArgvArray } from "./compile.js";

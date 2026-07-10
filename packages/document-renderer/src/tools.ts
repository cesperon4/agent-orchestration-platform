import type {
  ToolDefinition,
  ConnectorContext,
} from "@agent-platform/connector-sdk";
import type { TemplateMetaData } from "./templates.js";
import { listTemplates } from "./templates.js";
import { preview } from "./preview.js";
import { documentDraftSchema, type DocumentDraft } from "./merge.js";
import { toTemplateMetadata } from "./templates.js";
import type { PreviewResult } from "./preview.js";
import { z } from "zod";

export const listTemplatesInputSchema = z.object({});
export type ListTemplatesInput = z.infer<typeof listTemplatesInputSchema>;

type ListTemplatesResponse = { templates: TemplateMetaData[] };

export function getDocumentTools(): ToolDefinition[] {
  return [
    {
      name: "list_templates",
      description:
        "List available PDF document templates with their required and optional fields. " +
        "Always call this first when the user wants to create, preview, or discuss a document " +
        "so you can pick the correct templateId and know which fields to collect. " +
        "Use the id from this response in preview_document — never invent or guess template ids.",
      inputSchema: listTemplatesInputSchema,
      readOnly: true,
      handler: async (
        _input?: ListTemplatesInput,
        _ctx?: ConnectorContext,
      ): Promise<ListTemplatesResponse> => {
        return { templates: listTemplates().map(toTemplateMetadata) };
      },
    },

    {
      name: "preview_document",
      description:
        "Validate a document draft against a template and return a human-readable preview summary. " +
        "Call list_templates first to resolve templateId, then gather field values from the user " +
        "or from other read tools (e.g. account or program lookups) before calling this. " +
        "If missingFields is non-empty, ask the user for those values and call again — do not " +
        "proceed until missingFields is empty. previewSummary is null while fields are missing; " +
        "when valid, share previewSummary with the user to confirm the document looks correct.",
      inputSchema: documentDraftSchema,
      readOnly: true,
      handler: async (
        input: DocumentDraft,
        _ctx?: ConnectorContext,
      ): Promise<PreviewResult> => {
        return preview(input);
      },
    },
  ];
}

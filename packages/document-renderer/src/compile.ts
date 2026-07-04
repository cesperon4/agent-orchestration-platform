import { getTemplate, type DocumentTemplate } from "./templates.js";
import {
  validateMerge,
  MissingFieldsError,
  type DocumentDraft,
} from "./merge.js";
import { UnknownTemplateError } from "./preview.js";

import { spawn } from "node:child_process";

export function buildArgvArray(
  draft: DocumentDraft,
  template: DocumentTemplate,
): string[] {
  const argv: string[] = ["compile"];

  for (const field of template.fields) {
    const value = draft[field.key as keyof DocumentDraft];
    if (typeof value === "string" && value.trim() !== "") {
      argv.push("--input", `${field.key}=${value.trim()}`);
    }
  }

  argv.push(template.path, "-");
  return argv;
}

/*
typst stdout stream:

[chunk1][chunk2][chunk3]
    ↓       ↓       ↓
chunks = [ chunk1, chunk2, chunk3 ]
    ↓
Buffer.concat(chunks)  →  single PDF Buffer
*/

export async function compileToPdf(draft: DocumentDraft): Promise<Buffer> {
  const template = getTemplate(draft.templateId);
  if (!template) throw new UnknownTemplateError(draft.templateId);
  const result = validateMerge(draft, template);
  if (!result.valid) {
    throw new MissingFieldsError(result.missingFields);
  }
  const argv = buildArgvArray(draft, template);
  const typstBin = process.env.TYPST_BIN ?? "typst";

  return new Promise((resolve, reject) => {
    const child = spawn(typstBin, argv);

    const chunks: Buffer[] = [];

    //Each time Typst sends more PDF bytes...
    child.stdout.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });

    //Typst finished successfully
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`typst exited with code ${code}`));
        return;
      }
      // Glue all chunks into one Buffer
      const pdf = Buffer.concat(chunks);
      resolve(pdf);
    });

    child.on("error", reject);
  });
}

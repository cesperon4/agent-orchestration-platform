import type { JsonSchema } from "./types.js";

/**
 * Normalizes JSON Schema emitted by `zod-to-json-schema` (OpenAPI 3) into a
 * shape accepted by Gemini's `parametersJsonSchema` and other strict validators.
 *
 * Draft-4 uses boolean exclusiveMinimum/Maximum with minimum/maximum; Gemini
 * expects numeric exclusive bounds or plain minimum/maximum.
 */
export function normalizeJsonSchema(schema: JsonSchema): JsonSchema {
  const normalized: JsonSchema = { ...schema };

  if (
    normalized.exclusiveMinimum === true &&
    typeof normalized.minimum === "number"
  ) {
    normalized.minimum = normalized.minimum + 1;
    delete normalized.exclusiveMinimum;
  } else if (typeof normalized.exclusiveMinimum === "number") {
    normalized.minimum = normalized.exclusiveMinimum;
    delete normalized.exclusiveMinimum;
  }

  if (
    normalized.exclusiveMaximum === true &&
    typeof normalized.maximum === "number"
  ) {
    normalized.maximum = normalized.maximum - 1;
    delete normalized.exclusiveMaximum;
  } else if (typeof normalized.exclusiveMaximum === "number") {
    normalized.maximum = normalized.exclusiveMaximum;
    delete normalized.exclusiveMaximum;
  }

  if (normalized.properties) {
    normalized.properties = Object.fromEntries(
      Object.entries(normalized.properties).map(([key, value]) => [
        key,
        normalizeJsonSchema(value),
      ]),
    );
  }

  if (normalized.items) {
    normalized.items = normalizeJsonSchema(normalized.items);
  }

  for (const combinator of ["anyOf", "oneOf", "allOf"] as const) {
    const variants = normalized[combinator];
    if (variants) {
      normalized[combinator] = variants.map(normalizeJsonSchema);
    }
  }

  if (
    typeof normalized.additionalProperties === "object" &&
    normalized.additionalProperties !== null
  ) {
    normalized.additionalProperties = normalizeJsonSchema(
      normalized.additionalProperties,
    );
  }

  return normalized;
}

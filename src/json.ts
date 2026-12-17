import { errorMessage, StructuredOutputError } from "./errors.js";

/**
 * Parses a model's JSON answer. Tolerates a surrounding ```json fence, which
 * servers that ignore `response_format` often add.
 */
export function parseJSON(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
    if (fenced) {
      try {
        return JSON.parse(fenced[1]!);
      } catch (inner) {
        error = inner;
      }
    }
    throw new StructuredOutputError(`The model's answer is not valid JSON (${errorMessage(error)}).`, text, {
      cause: error,
    });
  }
}

/**
 * Drops a top-level `$schema` (e.g. from `z.toJSONSchema()`): it tells the model
 * nothing, and strict providers may reject unknown keywords.
 */
export function normalizeSchema<T extends Record<string, unknown>>(schema: T): Omit<T, "$schema"> | T {
  if (!("$schema" in schema)) return schema;
  const { $schema: _dropped, ...rest } = schema;
  return rest;
}

/** `title` becomes the schema name OpenAI-style APIs require. */
export function schemaName(schema: Record<string, unknown>): string {
  const title = typeof schema.title === "string" ? schema.title : "";
  return (
    title
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "response"
  );
}

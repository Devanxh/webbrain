# Structured output

Pass a JSON Schema and get parsed JSON back, whichever tier answers.

```ts
const schema = {
  title: "Contact",
  type: "object",
  properties: { name: { type: "string" }, email: { type: "string" } },
  required: ["name"],
  additionalProperties: false,
};

const contact = await ai.json<{ name: string; email?: string }>(emailText, schema, {
  system: "Extract the sender's contact details.",
});
```

## Validating with Zod (or anything)

`validate` receives the parsed value and returns the typed result. The generic type comes from it:

```ts
import { z } from "zod"; // Zod 4

const Contact = z.object({ name: z.string(), email: z.string().optional() });

const contact = await ai.json(emailText, z.toJSONSchema(Contact), { validate: Contact.parse });
//    ^? { name: string; email?: string }
```

A top-level `$schema` key (which `z.toJSONSchema` adds) is stripped before the schema is sent. It carries no information for the model and strict providers can reject unknown keywords.

## How the schema reaches each tier

| Tier     | Mechanism                                              | Guarantee                    |
| -------- | ------------------------------------------------------ | ---------------------------- |
| `chrome` | Prompt API `responseConstraint`                        | Constrained decoding         |
| `webllm` | `response_format: { type: "json_object", schema }`     | Grammar-constrained decoding |
| `server` | OpenAI `response_format: { type: "json_schema", ... }` | Depends on the provider      |

Every tier also receives the schema in its prompt, which improves the _content_ even where decoding already guarantees the _shape_.

For servers, [`serverBackend({ structuredOutput })`](/api/backends#serverbackend) accepts:

- `"json_schema"` (default): OpenAI, OpenRouter, Ollama, vLLM and others.
- `"json_object"`: providers with only a plain JSON mode.
- `"off"`: rely on the prompt alone.

## Errors

`ai.json()` throws [`StructuredOutputError`](/api/errors#structuredoutputerror) when the answer isn't valid JSON or `validate` throws. The error carries the model's raw `.text` so you can log or repair it:

```ts
try {
  await ai.json(text, schema);
} catch (e) {
  if (e instanceof StructuredOutputError) console.warn("Model said:", e.text);
}
```

A stray ` ```json ` fence (common from servers that ignore `response_format`) is stripped before parsing.

::: warning Invalid JSON does not trigger a fallback
Fallback happens on _errors_. If a tier answers with text that fails to parse, `ai.json()` throws rather than retrying elsewhere. Retrying on the next tier is on the roadmap.
:::

## Raw text

`ai.prompt(input, { responseConstraint: schema })` returns the JSON as a string, and `.stream()` works with it too, for example to show output as it arrives.

::: info Older Chrome
A Chrome build that predates `responseConstraint` ignores it. Give your schema's fields descriptive names so the model still has a strong hint.
:::

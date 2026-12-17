# Errors

```ts
import { WebBrainError, NoBackendError, StructuredOutputError } from "webbrain";
```

## `WebBrainError`

Base class for errors webbrain throws on its own (misconfiguration, a conversation that doesn't end with a user message, a server that returns a non-2xx status). Extends `Error`.

## `NoBackendError`

Thrown when no configured tier could serve a request.

| Property   | Type        | Description                                                                                                               |
| ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| `task`     | `TaskName`  | The task that failed.                                                                                                     |
| `attempts` | `Attempt[]` | One entry per tier: `{ backend, status }` if it was skipped, or `{ backend, error }` if it threw before producing output. |
| `cause`    | `unknown`   | The first underlying error, if any.                                                                                       |

```ts
try {
  await ai.summarize(text);
} catch (e) {
  if (e instanceof NoBackendError) console.table(e.attempts);
}
```

The `message` is human-readable and includes a hint to call `ai.warmup()` when a local model just needs downloading.

## `StructuredOutputError`

Thrown by [`ai.json()`](/api/create-ai#ai-json-input-schema-options) when the model's answer isn't valid JSON, or when `validate` throws.

| Property | Type      | Description                      |
| -------- | --------- | -------------------------------- |
| `text`   | `string`  | The raw text the model produced. |
| `cause`  | `unknown` | The parse or validation error.   |

## Aborts

Cancelling with an `AbortSignal` rejects with a `DOMException` whose `name` is `"AbortError"`. It's never wrapped and never triggers a fallback.

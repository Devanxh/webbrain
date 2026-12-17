# Tasks & options

Every task accepts the options in [`CallOptions`](#calloptions) as well as its own.

## `CallOptions`

| Option       | Type                            | Description                                                  |
| ------------ | ------------------------------- | ------------------------------------------------------------ |
| `signal`     | `AbortSignal`                   | Cancels the call. Rejects with an `AbortError`.              |
| `onProgress` | `(p: DownloadProgress) => void` | Download progress. Runs in addition to the global handler.   |
| `onRoute`    | `(e: RouteEvent) => void`       | Which tier answered. Runs in addition to the global handler. |

## `PromptOptions`

```ts
ai.prompt(input: string | Message[], options?: PromptOptions): Promise<string>
```

| Option               | Type         | Description                                                                                                                                 |
| -------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `system`             | `string`     | System prompt; merged with `system` messages in the input.                                                                                  |
| `language`           | `string`     | BCP-47 code. Defaults to English.                                                                                                           |
| `temperature`        | `number`     | Best-effort; ignored by Chrome's built-in model.                                                                                            |
| `maxTokens`          | `number`     | Best-effort; ignored by Chrome's built-in model.                                                                                            |
| `responseConstraint` | `JSONSchema` | Constrain the answer to a JSON Schema. Returns JSON text; use [`ai.json()`](/api/create-ai#ai-json-input-schema-options) for parsed output. |

The last message of an array input must have `role: "user"`.

## `SummarizeOptions`

```ts
ai.summarize(input: string, options?: SummarizeOptions): Promise<string>
```

| Option     | Values                                                   | Default        |
| ---------- | -------------------------------------------------------- | -------------- |
| `type`     | `"key-points"` \| `"tldr"` \| `"teaser"` \| `"headline"` | `"key-points"` |
| `length`   | `"short"` \| `"medium"` \| `"long"`                      | `"short"`      |
| `format`   | `"markdown"` \| `"plain-text"`                           | `"markdown"`   |
| `context`  | `string`                                                 | none           |
| `language` | BCP-47 code                                              | English        |

## `RewriteOptions`

```ts
ai.rewrite(input: string, options?: RewriteOptions): Promise<string>
```

| Option     | Values                                          | Default   |
| ---------- | ----------------------------------------------- | --------- |
| `tone`     | `"more-formal"` \| `"as-is"` \| `"more-casual"` | `"as-is"` |
| `format`   | `"as-is"` \| `"markdown"` \| `"plain-text"`     | `"as-is"` |
| `length`   | `"shorter"` \| `"as-is"` \| `"longer"`          | `"as-is"` |
| `context`  | `string`                                        | none      |
| `language` | BCP-47 code                                     | English   |

## `TranslateOptions`

```ts
ai.translate(input: string, options: TranslateOptions): Promise<string>
```

| Option | Type     | Description                            |
| ------ | -------- | -------------------------------------- |
| `from` | `string` | **Required.** Source language, BCP-47. |
| `to`   | `string` | **Required.** Target language, BCP-47. |

## `.stream()`

Every task has `.stream(input, options)` returning `AsyncGenerator<string>` of text deltas. See [Streaming](/guide/streaming).

## Types

`Task<I, O>` and `RequiredOptionsTask<I, O>` describe the callable-with-`.stream` shape of each task. See [Types](/api/types).

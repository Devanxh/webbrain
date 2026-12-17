# Backends

```ts
import { chromeBackend, serverBackend } from "webbrain";
import { webllmBackend, DEFAULT_WEBLLM_MODEL } from "webbrain/webllm";
```

## `chromeBackend`

```ts
chromeBackend(options?: ChromeBackendOptions): Backend
```

Uses Chrome's built-in `LanguageModel`, `Summarizer`, `Translator` and `Rewriter` APIs.

| Option         | Type         | Default  | Description                                                                                                       |
| -------------- | ------------ | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `autoDownload` | `boolean`    | `true`   | Let the router trigger Chrome's model download. Chrome requires a user gesture; otherwise the call falls through. |
| `tasks`        | `TaskName[]` | all four | Restrict which tasks this tier serves.                                                                            |

## `serverBackend`

```ts
serverBackend(options: ServerBackendOptions): Backend
```

Needs `url` **or** `handler`, else it throws.

| Option             | Type                                                 | Default            | Description                                                             |
| ------------------ | ---------------------------------------------------- | ------------------ | ----------------------------------------------------------------------- |
| `url`              | `string`                                             | none               | An OpenAI chat-completions endpoint (streaming).                        |
| `apiKey`           | `string`                                             | none               | Sent as `Authorization: Bearer …`. Avoid in browsers; use a proxy.      |
| `model`            | `string`                                             | none               | `model` field in the request body.                                      |
| `headers`          | `Record<string, string>`                             | none               | Extra headers.                                                          |
| `body`             | `Record<string, unknown>`                            | none               | Extra fields merged into the request body.                              |
| `fetch`            | `typeof fetch`                                       | `globalThis.fetch` | Custom fetch.                                                           |
| `structuredOutput` | `"json_schema"` \| `"json_object"` \| `"off"`        | `"json_schema"`    | How `responseConstraint` is sent.                                       |
| `handler`          | `(call) => Promise<string> \| AsyncIterable<string>` | none               | Full control. Replaces `url`. Receives `{ request, messages, signal }`. |

Its `kind` is `"remote"`, so `localOnly` removes it. It reports `unavailable` while `navigator.onLine` is false.

## `webllmBackend`

```ts
webllmBackend(options?: WebLLMBackendOptions): Backend
```

From `webbrain/webllm`. Requires `@mlc-ai/web-llm` and WebGPU.

| Option         | Type                       | Default                | Description                                   |
| -------------- | -------------------------- | ---------------------- | --------------------------------------------- |
| `model`        | `string`                   | `DEFAULT_WEBLLM_MODEL` | A model id from WebLLM's `prebuiltAppConfig`. |
| `autoDownload` | `boolean`                  | `false`                | Let the router start the download.            |
| `worker`       | `Worker \| (() => Worker)` | none                   | Host the engine in a Web Worker.              |
| `appConfig`    | `unknown`                  | WebLLM's default       | Passed to WebLLM as `appConfig`.              |

### `DEFAULT_WEBLLM_MODEL`

`"Qwen2.5-1.5B-Instruct-q4f16_1-MLC"`

## The `Backend` interface

```ts
interface Backend {
  readonly id: string;
  readonly kind: "local" | "remote";
  readonly autoDownload: boolean;
  availability(request: TaskRequest): Promise<Availability>;
  run(request: TaskRequest, ctx: RunContext): AsyncIterable<string>;
  warmup?(request: TaskRequest, ctx: RunContext): Promise<void>;
}
```

See [Custom backends](/guide/custom-backends) for the contract.

### `RunContext`

```ts
interface RunContext {
  signal?: AbortSignal;
  onProgress: (progress: { loaded: number; text?: string }) => void;
}
```

### `TaskRequest`

A discriminated union on `task`:

```ts
type TaskRequest =
  | { task: "prompt"; input: string | Message[]; options: PromptOptions }
  | { task: "summarize"; input: string; options: SummarizeOptions }
  | { task: "translate"; input: string; options: TranslateOptions }
  | { task: "rewrite"; input: string; options: RewriteOptions };
```

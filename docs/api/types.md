# Types

All types are exported from `webbrain`.

## Core

```ts
type TaskName = "prompt" | "summarize" | "translate" | "rewrite";

type Availability = "available" | "downloadable" | "downloading" | "unavailable";

type BackendKind = "local" | "remote";

type JSONSchema = Record<string, unknown>;

interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}
```

## Events

```ts
interface DownloadProgress {
  backend: string; // "chrome", "webllm", ...
  task: TaskName;
  loaded: number; // 0..1
  text?: string;
}

interface RouteEvent {
  task: TaskName;
  backend: string; // the tier that answered
  kind: BackendKind; // "local" means the text never left the device
  skipped: Attempt[];
}

interface Attempt {
  backend: string;
  status?: Availability; // present if the tier was skipped
  error?: unknown; // present if the tier threw before producing output
}
```

## Function shapes

```ts
interface Task<I, O> {
  (input: I, options?: O): Promise<string>;
  stream(input: I, options?: O): AsyncGenerator<string>;
}

interface RequiredOptionsTask<I, O> {
  (input: I, options: O): Promise<string>;
  stream(input: I, options: O): AsyncGenerator<string>;
}
```

## Options

[`CallOptions`, `PromptOptions`, `SummarizeOptions`, `RewriteOptions`, `TranslateOptions`](/api/tasks), [`JsonOptions`](/api/create-ai#ai-json-input-schema-options), [`WarmupOptions`](/api/create-ai#ai-warmup-task-options).

## Config and status

`AIConfig` and `AI` are documented under [`createAI()`](/api/create-ai). `BackendStatus` is returned by `ai.status()`.

## Backends

[`Backend`, `RunContext`, `TaskRequest`](/api/backends#the-backend-interface), plus `ChromeBackendOptions` and `ServerBackendOptions` under [Backends](/api/backends). `WebLLMBackendOptions` is exported from `webbrain/webllm`.

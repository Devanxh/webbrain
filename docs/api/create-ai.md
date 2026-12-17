# createAI()

```ts
import { createAI } from "webbrain";

function createAI(config?: AIConfig): AI;
```

## `AIConfig`

| Option       | Type                                                  | Default             | Description                                                  |
| ------------ | ----------------------------------------------------- | ------------------- | ------------------------------------------------------------ |
| `backends`   | `Backend[]`                                           | `[chromeBackend()]` | Ordered tiers, tried first to last.                          |
| `server`     | [`ServerBackendOptions`](/api/backends#serverbackend) | none                | Shorthand that appends a `serverBackend()` as the last tier. |
| `localOnly`  | `boolean`                                             | `false`             | Removes every backend whose `kind` is `"remote"`.            |
| `onRoute`    | `(event: RouteEvent) => void`                         | none                | Called once per request when a tier is chosen.               |
| `onProgress` | `(progress: DownloadProgress) => void`                | none                | Called while any model downloads.                            |

## `AI`

The object `createAI()` returns.

### `ai.prompt(input, options?)`, `ai.summarize(...)`, `ai.rewrite(...)`, `ai.translate(...)`

See [Tasks & options](/api/tasks). Each returns `Promise<string>` and has a `.stream()` returning `AsyncGenerator<string>` of deltas. These are typed as `Task<I, O>` (options optional) or `RequiredOptionsTask<I, O>` (`translate`, where options are required).

### `ai.json(input, schema, options?)`

```ts
json<T = unknown>(input: string | Message[], schema: JSONSchema, options?: JsonOptions<T>): Promise<T>
```

Asks for JSON matching `schema` and returns it parsed. Throws [`StructuredOutputError`](/api/errors#structuredoutputerror) if the answer isn't valid JSON or `options.validate` throws.

`JsonOptions<T>` is [`PromptOptions`](/api/tasks#promptoptions) without `responseConstraint`, plus:

| Option     | Type                    | Description                                                                               |
| ---------- | ----------------------- | ----------------------------------------------------------------------------------------- |
| `validate` | `(value: unknown) => T` | Runs on the parsed value. Whatever it returns becomes the result. Plug in `Schema.parse`. |

A top-level `$schema` key in `schema` is stripped before it's sent.

### `ai.status()`

```ts
status(): Promise<BackendStatus[]>
```

What each tier can do right now:

```ts
interface BackendStatus {
  id: string;
  kind: "local" | "remote";
  tasks: Record<"prompt" | "summarize" | "translate" | "rewrite", Availability>;
}
```

`translate` is probed with `en → es`.

### `ai.warmup(task, options?)`

```ts
warmup(task: TaskName, options?: WarmupOptions): Promise<{ backend: string } | null>
```

Downloads/initializes the best local tier for `task`. Call it from a click handler. Resolves with the tier id, or `null` if no local tier can run here. Throws the last error if every candidate's warmup fails.

`WarmupOptions`:

| Option       | Type                            | Default                    | Description                   |
| ------------ | ------------------------------- | -------------------------- | ----------------------------- |
| `backends`   | `string[]`                      | every local tier, in order | Only consider these tier ids. |
| `from`       | `string`                        | `"en"`                     | For `"translate"`.            |
| `to`         | `string`                        | `"es"`                     | For `"translate"`.            |
| `language`   | `string`                        | none                       | For the other tasks.          |
| `signal`     | `AbortSignal`                   | none                       | Cancel the warmup.            |
| `onProgress` | `(p: DownloadProgress) => void` | none                       | Download progress.            |

### `ai.backends`

`readonly Backend[]`: the effective tiers, in order, after `localOnly` filtering.

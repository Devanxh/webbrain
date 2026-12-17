# React

```ts
import { AIProvider, useAI, useAIInstance, useAIStatus } from "webbrain/react";
```

Requires React 18+. See the [React guide](/guide/react) for walkthroughs.

## `AIProvider`

```tsx
<AIProvider ai={ai}>{children}</AIProvider>
```

Makes an `AI` instance available to the hooks below it.

## `useAI`

```ts
function useAI<T extends TaskName>(task: T, options?: UseAIOptions<T>): UseAIResult<T>;
```

### `UseAIOptions<T>`

The task's own options (all optional, used as defaults) plus:

| Option       | Type                            | Description                                               |
| ------------ | ------------------------------- | --------------------------------------------------------- |
| `ai`         | `AI`                            | Use this instance instead of the one from `<AIProvider>`. |
| `onRoute`    | `(e: RouteEvent) => void`       | Called when a tier is chosen.                             |
| `onProgress` | `(p: DownloadProgress) => void` | Called during model downloads.                            |

### `UseAIResult<T>`

| Field       | Type                                                  | Description                                                |
| ----------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| `run`       | `(input, overrides?) => Promise<string \| undefined>` | Starts a run, cancelling any run in flight. Never rejects. |
| `abort`     | `() => void`                                          | Cancel; keeps partial `text`; status returns to `"idle"`.  |
| `reset`     | `() => void`                                          | Cancel and clear.                                          |
| `text`      | `string`                                              | The answer so far.                                         |
| `status`    | `"idle" \| "running" \| "success" \| "error"`         | Run state.                                                 |
| `isRunning` | `boolean`                                             | `status === "running"`.                                    |
| `error`     | `Error \| undefined`                                  | The failure.                                               |
| `route`     | `RouteEvent \| undefined`                             | Which tier answered.                                       |
| `progress`  | `DownloadProgress \| undefined`                       | Download progress for this run.                            |

## `useAIInstance`

```ts
function useAIInstance(override?: AI): AI;
```

Returns the instance from the nearest `<AIProvider>` (or `override`). Throws if there is none.

## `useAIStatus`

```ts
function useAIStatus(options?: { ai?: AI; auto?: boolean }): UseAIStatusResult;
```

### `UseAIStatusResult`

| Field           | Type                                                       | Description                                          |
| --------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| `tiers`         | `BackendStatus[] \| undefined`                             | `undefined` until the first probe finishes.          |
| `refresh`       | `() => Promise<void>`                                      | Re-probe.                                            |
| `canRunLocally` | `(task: TaskName) => boolean`                              | A local tier can serve `task` now, with no download. |
| `warmup`        | `(task, options?) => Promise<{ backend: string } \| null>` | Download the best local model. Never rejects.        |
| `warming`       | `boolean`                                                  | A warmup is in progress.                             |
| `progress`      | `DownloadProgress \| undefined`                            | Download progress while `warming`.                   |
| `error`         | `Error \| undefined`                                       | The last failure.                                    |

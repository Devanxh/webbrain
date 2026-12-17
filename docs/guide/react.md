# React

```bash
npm i webbrain react   # React 18+. The hooks live in "webbrain/react".
```

## Setup

Create the instance **once** at module level and provide it:

```tsx
import { createAI, chromeBackend } from "webbrain";
import { webllmBackend } from "webbrain/webllm";
import { AIProvider } from "webbrain/react";

const ai = createAI({ backends: [chromeBackend(), webllmBackend()], server: { url: "/api/ai" } });

export default function Root() {
  return (
    <AIProvider ai={ai}>
      <App />
    </AIProvider>
  );
}
```

There is deliberately **no hidden default instance**. Without an `<AIProvider>` (or an `{ ai }` option), the hooks throw a clear error rather than quietly running Chrome-only.

## `useAI`

```tsx
import { useAI, useAIStatus } from "webbrain/react";

function Summarizer({ article }: { article: string }) {
  const summary = useAI("summarize", { type: "tldr" });

  return (
    <>
      <button disabled={summary.isRunning} onClick={() => summary.run(article)}>
        Summarize
      </button>
      {summary.isRunning && <button onClick={summary.abort}>Stop</button>}

      <p>{summary.text}</p>
      {summary.route && <small>{summary.route.kind === "local" ? "On-device" : "Cloud"}</small>}
      {summary.error && <p role="alert">{summary.error.message}</p>}
    </>
  );
}
```

`useAI(task, defaults?)` works for `"prompt"`, `"summarize"`, `"rewrite"` and `"translate"`. Options passed to the hook are **defaults**; `run(input, overrides)` overrides them per call.

| Field                    | Meaning                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run(input, overrides?)` | Starts a run and cancels any run in flight. Resolves with the full text, or `undefined` on failure/cancel. **Never rejects**, so it's safe in an `onClick`. |
| `text`                   | The answer so far; grows as it streams.                                                                                                                     |
| `status`                 | `"idle"` \| `"running"` \| `"success"` \| `"error"`                                                                                                         |
| `isRunning`              | Shortcut for `status === "running"`.                                                                                                                        |
| `error`                  | The failure, e.g. a `NoBackendError`.                                                                                                                       |
| `route`                  | Which tier answered (`backend`, `kind`).                                                                                                                    |
| `progress`               | Model download progress for this run.                                                                                                                       |
| `abort()`                | Cancels the run. Keeps the partial `text`; `status` returns to `"idle"`.                                                                                    |
| `reset()`                | Cancels and clears everything.                                                                                                                              |

Behaviors you can rely on:

- Starting a new run cancels the previous one, and output from a superseded run is ignored even if its tier keeps streaming.
- Unmounting cancels the run in flight.
- `run` keeps the same identity between renders but always reads your latest options, so it's safe in dependency arrays.
- `translate` needs `from` and `to` in the hook options or in `run()`. Otherwise `error` is set.

## `useAIStatus`

For an "Enable on-device AI" flow:

```tsx
function EnableButton() {
  const { canRunLocally, warmup, warming, progress } = useAIStatus();
  if (canRunLocally("summarize")) return <small>Running on-device</small>;

  return (
    <button disabled={warming} onClick={() => warmup("summarize")}>
      {warming ? `Downloading ${Math.round((progress?.loaded ?? 0) * 100)}%` : "Enable on-device AI"}
    </button>
  );
}
```

`warmup` never rejects: it resolves `null` and sets `error` on failure. After it finishes, tier status refreshes automatically. Pass `{ auto: false }` to skip the probe on mount and call `refresh()` yourself.

## Structured output in a component

Pass `responseConstraint` to `useAI("prompt", ...)` and parse `text` once `status === "success"`, or call [`ai.json()`](/guide/structured-output) directly from your handler.

## SSR and Next.js

Nothing touches browser APIs until an effect or `run()`, so server rendering is safe. The module carries a `"use client"` directive, which is what the Next.js App Router needs. Create the instance in a client module.

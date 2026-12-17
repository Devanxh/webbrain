# Custom backends

A tier is an object with four members. Add Transformers.js, a Tauri sidecar, Ollama over a local socket, anything:

```ts
import type { Backend } from "webbrain";

const mine: Backend = {
  id: "mine",
  kind: "local", // "local" backends survive localOnly
  autoDownload: false, // don't let the router start your download on its own

  async availability(request) {
    // Must be cheap and must NOT download anything.
    return request.task === "summarize" ? "available" : "unavailable";
  },

  async *run(request, { signal, onProgress }) {
    // Yield text DELTAS.
    yield "first chunk ";
    yield "second chunk";
  },

  // Optional: what `ai.warmup()` calls.
  async warmup(request, { onProgress }) {
    onProgress({ loaded: 1 });
  },
};

const ai = createAI({ backends: [chromeBackend(), mine] });
```

## The contract

- **`availability(request)`** reports whether this tier can serve _this exact request_ right now. It must not start a download. Return `"downloadable"` if one is needed. Throwing is treated as `"unavailable"`.
- **`run(request, ctx)`** returns an async iterable of text **deltas**. Honour `ctx.signal` and stop promptly on abort. Throw **before the first chunk** to let the router fall through to the next tier.
- **`kind`** must be honest. `localOnly` trusts it.
- **`warmup`** is optional but recommended if your tier needs a download.

## Helpers

`TaskRequest` is a discriminated union on `task` (`"prompt" | "summarize" | "translate" | "rewrite"`). If your tier only speaks chat, you can turn a request into chat messages yourself, or implement the tasks natively.

Test it by dropping it into `createAI({ backends: [mine] })` and calling each task; the [`NoBackendError`](/api/errors) output tells you exactly what the router saw.

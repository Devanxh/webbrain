# Streaming & cancellation

## Streaming

Every task has a `.stream()` that yields text **deltas** (the new text since the last chunk, never the whole answer so far):

```ts
let out = "";
for await (const delta of ai.prompt.stream("Write a haiku")) {
  out += delta;
  render(out);
}
```

webbrain normalizes the underlying APIs for you. Chrome's docs don't specify whether stream chunks are deltas or cumulative text, so the router detects which one it's getting and always emits deltas.

Breaking out of the loop early stops generation on the underlying tier.

## Cancellation

Every call accepts an `AbortSignal`:

```ts
const controller = new AbortController();
const promise = ai.summarize(longText, { signal: controller.signal });

stopButton.onclick = () => controller.abort();

await promise.catch((e) => {
  if (e.name !== "AbortError") throw e;
});
```

Aborting rejects with a `DOMException` named `AbortError`. An abort is **never** treated as a tier failure, so the router won't fall through to the next tier when you cancel.

## Callbacks

| Option                                         | Called                                                     |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `onProgress({ backend, task, loaded, text? })` | While a model downloads. `loaded` is 0 to 1.               |
| `onRoute({ task, backend, kind, skipped })`    | Once, when output begins (or the call finishes with none). |

Both exist per call and globally on `createAI()`; if you set both, both run. A callback that throws is caught and logged, so a bug in your UI code can never be mistaken for a tier failure and trigger a fallback.

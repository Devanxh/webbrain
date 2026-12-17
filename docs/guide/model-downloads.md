# Model downloads

On-device models have to be downloaded once. webbrain makes that **explicit** rather than surprising.

## The default policy

| Tier     | `autoDownload` default | Why                                                                                                                                                                                  |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chrome` | `true`                 | Browser-managed and shared infrastructure. Chrome itself requires a user gesture before it starts downloading, so a call made outside a click safely falls through to the next tier. |
| `webllm` | `false`                | The model is large (roughly a gigabyte or more). A silent download on someone's first request is the kind of surprise that gets libraries uninstalled.                               |
| `server` | n/a                    | Nothing to download.                                                                                                                                                                 |

With `autoDownload: false`, a tier whose model is `downloadable` or `downloading` is **skipped**, and the request goes to the next tier (your server, if you have one) instead of blocking for minutes.

## `warmup()`: the "Enable on-device AI" button

```ts
button.onclick = async () => {
  const ready = await ai.warmup("summarize", {
    onProgress: ({ backend, loaded }) => (bar.value = loaded),
  });
  // → { backend: "chrome" } | { backend: "webllm" } | null
};
```

`warmup(task)` picks the first **local** tier that isn't `unavailable`, downloads/initializes it, and resolves with its id. It resolves `null` if no local tier can run in this browser. If a tier's warmup fails (say, no user gesture), it tries the next local tier, and rethrows the last error if all fail.

**Call it from a click handler.** Chrome only lets a page start its model download after a user interaction.

Use the `backends` option to target a tier, e.g. `ai.warmup("prompt", { backends: ["webllm"] })`.

## `status()`: what can run right now

```ts
const tiers = await ai.status();
// [{ id: "chrome", kind: "local", tasks: { prompt: "downloadable", summarize: "available", rewrite: "unavailable", translate: "available" } }]
```

Use it to decide whether to show the enable button, or a badge like "Running on-device". Availability for `translate` is probed with `en → es` as a representative pair; use `warmup("translate", { from, to })` to target a specific pair.

## Showing progress

Pass `onProgress` to `createAI()` for a global handler, or to any call/`warmup()`. WebLLM reports `loaded` as 0 to 1 with a `text` label (`"Fetching param cache…"`). Chrome reports `loaded` as 0 to 1.

## Opting in to automatic downloads

```ts
chromeBackend({ autoDownload: false }); // never start Chrome's download on a call
webllmBackend({ autoDownload: true }); // start the WebLLM download on first use
```

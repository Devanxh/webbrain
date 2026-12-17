# How it works

```
ai.summarize(text)
   │
   ├─ 1. chrome   Prompt / Summarizer / Translator / Rewriter   on-device
   ├─ 2. webllm   a small model on WebGPU                        on-device, opt-in download
   └─ 3. server   any OpenAI-compatible endpoint                 remote
```

## Routing rules

For each request the router walks your tiers in order and, for each one:

1. Asks the tier whether it can serve **this exact request** right now. The answer is one of `available`, `downloadable`, `downloading` or `unavailable` (the same vocabulary Chrome's APIs use).
2. Skips it if `unavailable`.
3. Skips it if `downloadable` or `downloading` **and** the tier has `autoDownload: false` (see [Model downloads](/guide/model-downloads)).
4. Otherwise runs it. If it throws **before producing any output**, the router records the error and moves to the next tier.

If every tier is skipped or fails you get a [`NoBackendError`](/api/errors) listing each attempt.

## Fallback happens before output starts, never after

If a tier fails halfway through a stream, the error is thrown. Switching to another tier at that point would splice two different models' answers together, which is worse than failing visibly.

## Why availability is per request

Availability depends on the request, not just the browser:

- Chrome's on-device language model supports `en`, `es`, `ja`, `de` and `fr`. A request in another language is skipped and goes to the next tier.
- The Translator reports availability per language pair.
- `chrome` may serve `summarize` but not `rewrite` (the Rewriter API is still a trial), so one app can be answered by different tiers for different tasks.

## What each tier is

| Tier     | Where it runs                 | Needs                                                           | Cost                |
| -------- | ----------------------------- | --------------------------------------------------------------- | ------------------- |
| `chrome` | On-device, inside the browser | Supported hardware; a one-time model download managed by Chrome | Free                |
| `webllm` | On-device, on your user's GPU | WebGPU; a model download of roughly a gigabyte or more          | Free                |
| `server` | Your infrastructure           | A network connection                                            | Your inference bill |

## Knowing which tier answered

Pass `onRoute` globally or per call:

```ts
await ai.summarize(text, {
  onRoute: ({ backend, kind, skipped }) => {
    badge.textContent = kind === "local" ? "On-device" : "Cloud";
  },
});
```

`skipped` lists tiers that were tried first and why they didn't serve the request.

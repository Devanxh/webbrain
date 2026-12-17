# Troubleshooting

## Start here: read the `NoBackendError`

When nothing can serve a request, the error lists every tier and why it was skipped:

```
No AI backend could serve "summarize":
  - chrome: unavailable
  - webllm: downloadable
A local model needs to be downloaded: call ai.warmup("summarize") from a click handler, or add a server fallback.
```

`error.attempts` has the same information as data: `[{ backend, status }]` for skipped tiers and `[{ backend, error }]` for tiers that threw.

You can also inspect the whole picture any time:

```ts
console.table(await ai.status());
```

## `chrome: unavailable`

- **The browser has no built-in AI.** Check [Browser support](/guide/browser-support): desktop Chrome on supported hardware, with enough free disk space (22 GB) and a capable GPU or CPU.
- **That specific API isn't shipped.** The Rewriter, for example, is still a trial, so `rewrite` can be unavailable while `summarize` works.
- **The language isn't supported on-device.** Chrome's language model supports `en`, `es`, `ja`, `de`, `fr`. Pass `language` accordingly or let it fall through.
- **The model was removed.** Chrome deletes the model if it's unused for a long time or free disk space gets low, and doesn't re-download it automatically.

To inspect the model state yourself, open `chrome://on-device-internals` in Chrome, and in DevTools run `await LanguageModel.availability()`.

## `chrome: downloadable` and calls still fall through

Chrome only lets a page start the model download after a **user interaction**. A call made on page load can't. Trigger it from a click:

```ts
button.onclick = () => ai.warmup("summarize");
```

## `webllm: unavailable`

- No WebGPU (`navigator.gpu` missing) or no usable adapter. Try `chrome://gpu`, or check the MDN [WebGPU compatibility table](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API#browser_compatibility).
- The page isn't a secure context (use HTTPS or localhost).
- `@mlc-ai/web-llm` isn't installed.

## `webllm: downloadable`, even after I asked

By default the router doesn't start that download itself. Call `ai.warmup(task)` from a button, or set `webllmBackend({ autoDownload: true })`.

## My bundler can't resolve `@mlc-ai/web-llm`

Only `webbrain/webllm` imports it. Either install it (`npm i @mlc-ai/web-llm`) or don't import `webbrain/webllm`. The main `webbrain` entry never references it.

## The server tier fails

- **CORS:** a cross-origin `url` needs CORS headers. A same-origin proxy avoids this.
- **`Server responded 4xx`:** the message includes the beginning of the response body.
- **No streaming:** if your server ignores `stream: true` and returns plain JSON, webbrain handles that, but output arrives all at once.
- **Offline:** the tier reports `unavailable` while `navigator.onLine` is false.

## `ai.json()` throws `StructuredOutputError`

The model's answer isn't valid JSON or failed your validator. `error.text` has the raw answer. Common causes: a tier that doesn't enforce the schema (older Chrome, a server that ignores `response_format`), or a schema too complex for a small model. Simplify the schema, give fields descriptive names, or check `structuredOutput` on the server tier.

## Output stops halfway and an error is thrown

By design: once a tier has started streaming, the router won't switch tiers mid-answer. Catch the error and retry the call.

## React: "no AI instance found"

Wrap your tree in `<AIProvider ai={ai}>` or pass `{ ai }` to the hook.

## Next.js: it breaks on the server

Create the instance in a client module (the hooks already carry `"use client"`). webbrain uses browser-only APIs when a request runs, never on import.

## Still stuck?

[Open an issue](https://github.com/Devanxh/webbrain/issues/new/choose) and include the output of `console.table(await ai.status())`, your Chrome version, and the full `NoBackendError` message.

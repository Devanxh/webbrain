<div align="center">

# webbrain

**One API for in-browser AI.**
Chrome's built-in AI when it's there. WebLLM when it isn't. Your server as the safety net.

[![npm](https://img.shields.io/npm/v/webbrain)](https://www.npmjs.com/package/webbrain)
[![CI](https://github.com/Devanxh/webbrain/actions/workflows/ci.yml/badge.svg)](https://github.com/Devanxh/webbrain/actions/workflows/ci.yml)
[![bundle size](https://img.shields.io/bundlephobia/minzip/webbrain)](https://bundlephobia.com/package/webbrain)
[![types](https://img.shields.io/npm/types/webbrain)](https://www.npmjs.com/package/webbrain)
[![license](https://img.shields.io/npm/l/webbrain)](./LICENSE)

[Documentation](https://Devanxh.github.io/webbrain/) ·
[Live demo](https://Devanxh.github.io/webbrain/demo) ·
[API reference](https://Devanxh.github.io/webbrain/api/create-ai) ·
[Changelog](./CHANGELOG.md)

</div>

```ts
import { createAI } from "webbrain";

const ai = createAI({ server: { url: "/api/ai" } });

const summary = await ai.summarize(article, { type: "tldr" });
```

That one call runs on Chrome's on-device model if the browser has it, and otherwise falls through to the next tier. Your code doesn't change.

## Why

Browser AI is real now, but support is a patchwork: Chrome ships on-device APIs, only on some hardware, with models that need downloading; WebGPU is uneven; and your users' devices vary wildly. Writing three code paths is tedious. `webbrain` gives you one.

- **Three tiers, one call.** Chrome's Prompt, Summarizer, Translator and Rewriter APIs → [WebLLM](https://github.com/mlc-ai/web-llm) on WebGPU → any OpenAI-compatible server. The first usable tier wins.
- **~5 KB gzipped, zero dependencies.** WebLLM is an opt-in subpath: it's never bundled unless you import it.
- **Structured output.** `ai.json(text, schema)` returns parsed, typed JSON on every tier, with an optional validator (Zod, Valibot, anything).
- **Private by default.** `localOnly: true` removes every remote tier. Downloads never start behind your user's back.
- **React hooks.** `useAI("summarize")` gives you streaming text, status, errors and which tier answered. SSR-safe.
- **Honest failures.** If nothing can serve a request, the error lists every tier and why it was skipped.
- **Streaming, cancellation, TypeScript** throughout.

## Install

```bash
npm i webbrain
npm i @mlc-ai/web-llm   # optional: the WebLLM tier
npm i react             # optional: the React hooks (React 18+)
```

## Quick start

```ts
import { createAI, chromeBackend } from "webbrain";
import { webllmBackend } from "webbrain/webllm";

const ai = createAI({
  backends: [chromeBackend(), webllmBackend()], // tried in order
  server: { url: "/api/ai" }, // appended as the last tier
  onRoute: (e) => console.log(`answered by ${e.backend} (${e.kind})`),
});

await ai.prompt("Why is the sky blue?");
await ai.summarize(text, { type: "key-points" });
await ai.rewrite(text, { tone: "more-formal" });
await ai.translate(text, { from: "en", to: "es" });

// Stream text deltas
for await (const delta of ai.prompt.stream("Write a haiku")) output.textContent += delta;

// Typed JSON
const contact = await ai.json<{ name: string }>(email, {
  type: "object",
  properties: { name: { type: "string" } },
  required: ["name"],
});
```

## React

```tsx
import { AIProvider, useAI } from "webbrain/react";

function Summarizer({ article }: { article: string }) {
  const summary = useAI("summarize", { type: "tldr" });
  return (
    <>
      <button disabled={summary.isRunning} onClick={() => summary.run(article)}>
        Summarize
      </button>
      <p>{summary.text}</p>
    </>
  );
}

// <AIProvider ai={ai}><Summarizer article={...} /></AIProvider>
```

## How the tiers work

```
ai.summarize(text)
   │
   ├─ 1. chrome   Prompt / Summarizer / Translator / Rewriter   on-device
   ├─ 2. webllm   a small model on WebGPU                        on-device, opt-in download
   └─ 3. server   any OpenAI-compatible endpoint                 remote
```

Each tier reports whether it can serve _this request_ right now. The router uses the first usable tier and moves on if one throws before producing output. It never switches tiers mid-answer, and it never starts a large model download on its own: use `ai.warmup()` from a button.

## Browser support

webbrain runs in any modern browser; what varies is which tier can answer. Chrome's on-device AI needs desktop Chrome on supported hardware (see [Browser support](https://Devanxh.github.io/webbrain/guide/browser-support)), WebLLM needs WebGPU, and the server tier works anywhere. Check which tiers your user's browser can use with `await ai.status()`.

## Documentation

Everything lives in the [documentation site](https://Devanxh.github.io/webbrain/):

|                                                                                 |                             |
| ------------------------------------------------------------------------------- | --------------------------- |
| [Getting started](https://Devanxh.github.io/webbrain/guide/getting-started)     | Install and your first call |
| [How it works](https://Devanxh.github.io/webbrain/guide/how-it-works)           | Routing rules in detail     |
| [Structured output](https://Devanxh.github.io/webbrain/guide/structured-output) | `ai.json()` and validators  |
| [Model downloads](https://Devanxh.github.io/webbrain/guide/model-downloads)     | `warmup()` and `status()`   |
| [Privacy](https://Devanxh.github.io/webbrain/guide/privacy)                     | `localOnly`                 |
| [React](https://Devanxh.github.io/webbrain/guide/react)                         | Hooks guide                 |
| [Server tier](https://Devanxh.github.io/webbrain/guide/server-tier)             | A safe proxy route          |
| [Troubleshooting](https://Devanxh.github.io/webbrain/guide/troubleshooting)     | Reading `NoBackendError`    |
| [API reference](https://Devanxh.github.io/webbrain/api/create-ai)               | Every export                |

Run the docs locally with `npm run docs:dev`.

## Roadmap

Retry `ai.json()` on the next tier when the answer doesn't parse, partial-JSON streaming, language auto-detection for `translate`, a stateful `chat()` session, `proofread`/`write`, and a Transformers.js tier.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and the [Code of Conduct](./CODE_OF_CONDUCT.md) first. To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)

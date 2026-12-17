# Getting started

## Install

```bash
npm i webbrain
npm i @mlc-ai/web-llm   # optional: only if you want the WebLLM tier
npm i react             # optional: only for the React hooks (React 18+)
```

`webbrain` has no runtime dependencies. It ships ESM and CJS builds with TypeScript types, and works in any bundler.

## Your first call

```ts
import { createAI } from "webbrain";

const ai = createAI();

const summary = await ai.summarize(article, { type: "tldr" });
```

With no arguments, `createAI()` uses Chrome's built-in AI only. If the browser can't serve the request you get a [`NoBackendError`](/api/errors) explaining why, which is your cue to add fallbacks.

## Add fallbacks

```ts
import { createAI, chromeBackend } from "webbrain";
import { webllmBackend } from "webbrain/webllm";

const ai = createAI({
  backends: [chromeBackend(), webllmBackend()], // tried in this order
  server: { url: "/api/ai" }, // appended as the last tier
  onRoute: (e) => console.log(`answered by ${e.backend} (${e.kind})`),
});
```

Now every call walks the tiers: Chrome's on-device model, then WebLLM on the GPU, then your server. See [How it works](/guide/how-it-works) for the exact rules.

## The four tasks

```ts
await ai.prompt("Why is the sky blue?");
await ai.summarize(text, { type: "key-points", length: "short" });
await ai.rewrite(text, { tone: "more-formal" });
await ai.translate(text, { from: "en", to: "es" });
```

Each has a `.stream()` variant that yields text deltas. See [Tasks](/guide/tasks) and [Streaming & cancellation](/guide/streaming).

## Next steps

- Want typed JSON back? [Structured output](/guide/structured-output).
- Building a UI? [React hooks](/guide/react) and [Model downloads](/guide/model-downloads) for an "Enable on-device AI" button.
- Handling sensitive text? [Privacy & `localOnly`](/guide/privacy).
- Something not working? [Troubleshooting](/guide/troubleshooting).

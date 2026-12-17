# Tasks

webbrain exposes four tasks. They behave the same on every tier, and each has a [`.stream()`](/guide/streaming) variant.

## `prompt`

```ts
await ai.prompt("Why is the sky blue?");

await ai.prompt(
  [
    { role: "user", content: "Hi" },
    { role: "assistant", content: "Hello!" },
    { role: "user", content: "Who are you?" },
  ],
  { system: "Be brief." },
);
```

- The **last message must be from the user**. System messages in the array are merged with `options.system`.
- Every call is **stateless**: pass the history you want the model to see.
- `temperature` and `maxTokens` are best-effort: ignored by Chrome's built-in model.
- To constrain the output to JSON, see [Structured output](/guide/structured-output).

## `summarize`

```ts
await ai.summarize(text, {
  type: "key-points", // "key-points" | "tldr" | "teaser" | "headline"
  length: "short", // "short" | "medium" | "long"
  format: "markdown", // "markdown" | "plain-text"
  context: "A customer support email",
});
```

Lengths mirror Chrome's Summarizer so every tier answers at a similar size:

| `type`           | short      | medium      | long        |
| ---------------- | ---------- | ----------- | ----------- |
| `key-points`     | 3 bullets  | 5 bullets   | 7 bullets   |
| `tldr`, `teaser` | 1 sentence | 3 sentences | 5 sentences |
| `headline`       | ≤ 12 words | ≤ 17 words  | ≤ 22 words  |

## `rewrite`

```ts
await ai.rewrite(text, {
  tone: "more-formal", // "more-formal" | "as-is" | "more-casual"
  length: "shorter", // "shorter" | "as-is" | "longer"
  format: "plain-text",
});
```

Chrome's Rewriter API is still a trial, so this task is where a fallback tier matters most.

## `translate`

```ts
await ai.translate("Hello, world", { from: "en", to: "es" });
```

`from` and `to` are required BCP-47 codes. (Auto-detecting the source language is on the roadmap.)

## Languages

Chrome's on-device language model supports `en`, `es`, `ja`, `de` and `fr`. Pass `language` to `prompt`, `summarize` or `rewrite` for anything else and the request is routed to the next tier:

```ts
await ai.summarize(hindiText, { language: "hi" }); // skips chrome, goes to webllm/server
```

If you don't pass `language`, webbrain assumes English.

## Untrusted input

On the WebLLM and server tiers, the text you pass to `summarize`, `translate` and `rewrite` is fenced and the model is told to treat it as data, not instructions. That is a mitigation, not a guarantee: don't give summarized text authority over tools or actions.

# Recipes

## Summarize this page, privately

```ts
const ai = createAI({ backends: [chromeBackend()], localOnly: true });

const tldr = await ai.summarize(document.querySelector("article")!.innerText, {
  type: "tldr",
  context: "A web article",
});
```

## An email assistant that never leaves the device unless allowed

```ts
const ai = createAI({
  backends: [chromeBackend(), webllmBackend()],
  server: { url: "/api/ai" },
  localOnly: !settings.allowCloud,
});

const draft = await ai.rewrite(text, { tone: "more-formal", length: "shorter" });
```

## Extract structured data from a form submission

```ts
const ticket = await ai.json<{ category: "bug" | "billing" | "other"; urgent: boolean }>(
  message,
  {
    title: "Ticket",
    type: "object",
    properties: {
      category: { enum: ["bug", "billing", "other"] },
      urgent: { type: "boolean" },
    },
    required: ["category", "urgent"],
    additionalProperties: false,
  },
  { system: "Classify the support message." },
);
```

## A badge that tells users where their text went

```ts
const ai = createAI({
  backends: [chromeBackend()],
  server: { url: "/api/ai" },
  onRoute: ({ kind }) => {
    badge.textContent = kind === "local" ? "🔒 On-device" : "☁️ Cloud";
  },
});
```

## Progressive enhancement

Show the AI feature only where it's cheap and fast, and offer a download otherwise:

```ts
const tiers = await ai.status();
const local = tiers.some((t) => t.kind === "local" && t.tasks.summarize === "available");

if (local) showSummarizeButton();
else showEnableOnDeviceAiButton(() => ai.warmup("summarize"));
```

## Cancel on navigation

```ts
const controller = new AbortController();
addEventListener("pagehide", () => controller.abort());

await ai.prompt(question, { signal: controller.signal });
```

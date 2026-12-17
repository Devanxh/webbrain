---
layout: home
hero:
  name: webbrain
  text: One API for in-browser AI
  tagline: Chrome's built-in AI when it's there. WebLLM when it isn't. Your server as the safety net. Your code never changes.
  image:
    src: /logo.svg
    alt: webbrain
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Try it live
      link: /demo
    - theme: alt
      text: API reference
      link: /api/create-ai
features:
  - title: Three tiers, one call
    details: Chrome's Prompt, Summarizer, Translator and Rewriter APIs → WebLLM on WebGPU → any OpenAI-compatible server. The first usable tier wins.
  - title: Tiny and tree-shakeable
    details: About 5 KB gzipped with zero dependencies. WebLLM is an opt-in subpath, so it is never bundled unless you import it.
  - title: Structured output
    details: ai.json(text, schema) returns parsed, typed JSON on every tier, with an optional validator (Zod, Valibot, anything).
  - title: Private by default
    details: localOnly removes every remote tier. Downloads never start behind your user's back.
  - title: React hooks
    details: useAI("summarize") gives you streaming text, status, errors and which tier answered. SSR-safe.
  - title: Honest failures
    details: When nothing can serve a request you get a NoBackendError that lists every tier and why it was skipped.
---

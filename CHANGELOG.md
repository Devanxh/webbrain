# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major version is `0`, minor releases may include breaking changes, which are always called out.

## [Unreleased]

## [0.2.0]

### Added

- **Structured output.** `ai.json(input, schema, { validate })` returns parsed JSON on every tier. `responseConstraint` on `prompt()` maps to Chrome's `responseConstraint`, WebLLM's `json_object` with a schema, and an OpenAI-style `json_schema` `response_format` for servers. `serverBackend({ structuredOutput })` selects `"json_schema"`, `"json_object"` or `"off"`.
- `StructuredOutputError`, which carries the model's raw `text`.
- **React hooks** in `webbrain/react`: `AIProvider`, `useAI`, `useAIInstance` and `useAIStatus`. SSR-safe, with a `"use client"` directive.
- A top-level `$schema` key (as emitted by `z.toJSONSchema`) is stripped from schemas before they are sent.
- A documentation site (VitePress) with guides, an API reference and a live demo.
- Playground "extract (JSON)" task.

## [0.1.0]

### Added

- `createAI()` router with tiers tried in order: Chrome's built-in AI, WebLLM, then an OpenAI-compatible server.
- Four tasks: `prompt`, `summarize`, `translate` and `rewrite`, each with a `.stream()` variant yielding text deltas.
- `chromeBackend()`, `webllmBackend()` (via `webbrain/webllm`) and `serverBackend()`.
- `ai.status()` and `ai.warmup()` for explicit model downloads.
- `localOnly` to remove every remote tier.
- `NoBackendError` listing every tier and why it was skipped.
- Cancellation via `AbortSignal`, and `onRoute` / `onProgress` callbacks.
- Custom backends through the `Backend` interface.

[Unreleased]: https://github.com/Devanxh/webbrain/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Devanxh/webbrain/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Devanxh/webbrain/releases/tag/v0.1.0

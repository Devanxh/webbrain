# FAQ

## Why not call Chrome's APIs directly?

You can, and you should if you only target Chrome on supported hardware. webbrain exists for everyone else: most of your users won't have the model, won't have the API, or will be on a browser without it. It gives you one call that adapts, plus streaming normalization, cancellation, structured output, download control and a privacy switch on top.

## Why not just use WebLLM, or just a server?

WebLLM alone means every user downloads a large model. A server alone means every request costs money and leaves the device. A tiered approach uses the cheapest, most private option that's actually available and keeps the others as insurance.

## Does it send my users' data anywhere?

Only if you configure a `server` tier. Use [`localOnly: true`](/guide/privacy) to make that impossible. webbrain has no telemetry.

## How big is it?

About 5 KB gzipped for the core (before your bundler minifies it), with zero dependencies. The React hooks and WebLLM adapter are separate entry points. WebLLM itself is a peer dependency you install only if you use that tier.

## Does it work offline?

The on-device tiers do, once their models are downloaded. The server tier doesn't, and reports itself `unavailable` while offline.

## Is the answer the same on every tier?

No. Different models give different answers. webbrain makes the _interface_ identical (same options, same streaming deltas, same JSON shape), not the wording. Sized options like summary length are matched across tiers as closely as prompts allow.

## Can I keep a conversation?

Every `prompt()` is stateless. Pass the message history you want the model to see. A stateful `chat()` helper is on the roadmap.

## Can I use it with the Vercel AI SDK / LangChain / my framework?

webbrain is a small standalone router. Its `server` tier accepts any OpenAI-compatible endpoint or a custom `handler`, so you can point it at whatever you already run.

## Which models does the server tier use?

Whatever your endpoint serves. Send `model` from the client, or (better) let your proxy choose it.

## How do I contribute?

See [CONTRIBUTING](https://github.com/Devanxh/webbrain/blob/main/CONTRIBUTING.md).

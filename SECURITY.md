# Security policy

## Supported versions

Security fixes go to the latest minor release.

| Version      | Supported |
| ------------ | --------- |
| latest `0.x` | ✅        |
| older        | ❌        |

## Reporting a vulnerability

**Please don't open a public issue for security problems.**

Use GitHub's private reporting: **Security → Report a vulnerability** on the [repository](https://github.com/Devanxh/webbrain/security/advisories/new). Include:

- what you found and its impact,
- steps or a minimal proof of concept,
- affected versions and browsers.

You can expect an acknowledgement within a few days. We'll work with you on a fix and a coordinated disclosure, and credit you in the release notes if you'd like.

## Scope and things to know

webbrain is client-side code that routes text to on-device models or to an endpoint **you** configure.

In scope: bugs that make `localOnly` send data to a remote tier, leak request content to a place the developer didn't configure, bypass abort/cancellation, or allow unexpected network requests or code execution.

Out of scope (but documented, so you can design around them):

- **Prompt injection.** Text passed to `summarize`, `translate` and `rewrite` is fenced and the model is told to treat it as data on the WebLLM and server tiers. That is a mitigation, not a guarantee. Don't give model output authority over tools or actions.
- **API keys in browser code.** Anything shipped to the client is public. Use a server-side proxy route (see the [server tier guide](https://Devanxh.github.io/webbrain/guide/server-tier)) and rate-limit it.
- **Vulnerabilities in browsers, Chrome's built-in models, WebLLM or the models themselves.** Please report those upstream.

webbrain has no telemetry and makes no network requests other than the ones your `server` tier makes.

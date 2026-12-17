# Privacy & `localOnly`

## The switch

```ts
const ai = createAI({
  backends: [chromeBackend(), webllmBackend()],
  server: { url: "/api/ai" },
  localOnly: true,
});
```

`localOnly: true` **removes every remote backend** at construction time. If neither on-device tier can serve a request, the call throws a [`NoBackendError`](/api/errors#nobackenderror) instead of sending text to your server. It's a hard guarantee, not a preference.

This is useful when a setting like "Never send my text to the cloud" should be enforceable:

```ts
const ai = createAI({ ...config, localOnly: user.settings.privateMode });
```

## What "local" means

A backend declares `kind: "local"` or `kind: "remote"`. `localOnly` filters on that, which includes **your own custom backends**: mark yours honestly. See [Custom backends](/guide/custom-backends).

## Telling users

`onRoute` reports `kind` on every call, so you can show where each answer came from:

```ts
onRoute: ({ kind }) => (badge.textContent = kind === "local" ? "On-device" : "Cloud"),
```

## What webbrain does not do

- It doesn't encrypt anything or prove to your users where inference ran. A badge is only as trustworthy as your app.
- It doesn't collect telemetry. There are no network calls except the ones your `server` tier makes.
- Browser vendors manage their own model downloads and storage. See [Browser support](/guide/browser-support).

Never put provider API keys in browser code. See [Server tier](/guide/server-tier).

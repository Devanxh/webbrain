# Server tier

The last-resort tier. It speaks the **OpenAI chat-completions protocol with streaming**, which covers OpenAI, OpenRouter, Ollama, LM Studio, vLLM, the Vercel AI Gateway and your own proxy.

```ts
createAI({ server: { url: "/api/ai" } }); // same-origin proxy (recommended)
createAI({ server: { url: "http://localhost:11434/v1/chat/completions", model: "llama3.2" } }); // local Ollama
createAI({ server: { handler: ({ messages, signal }) => myCustomClient(messages, signal) } }); // full control
```

See [`serverBackend`](/api/backends#serverbackend) for every option.

## Never ship an API key to the browser

Anything in client code is public. Put a thin proxy route in front of your provider and point `url` at it. Here is a Next.js route handler that streams through and keeps the key, model and limits on the server:

```ts
// app/api/ai/route.ts
export async function POST(req: Request) {
  // TODO: authenticate the caller and rate-limit here.
  const { messages, response_format } = await req.json();

  const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "content-type": "application/json",
    },
    // Allow-list fields: never forward the client's body wholesale.
    body: JSON.stringify({
      model: process.env.AI_MODEL, // the server decides the model
      messages,
      stream: true,
      max_tokens: 1024, // and the cost ceiling
      ...(response_format && { response_format }),
    }),
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "text/event-stream" },
  });
}
```

Then `createAI({ server: { url: "/api/ai" } })`. Because the server picks the model, you don't need `model` on the client.

::: warning Protect the route
A public endpoint that proxies to a paid model will be abused. Add authentication, per-user rate limits and the token cap shown above.
:::

## Structured output

`serverBackend({ structuredOutput })` controls how [`responseConstraint`](/guide/structured-output) is sent: `"json_schema"` (default), `"json_object"` for providers with plain JSON mode only, or `"off"`.

## Custom headers, auth and fetch

```ts
server: {
  url: "/api/ai",
  headers: { "x-csrf-token": token },
  fetch: (input, init) => fetch(input, { ...init, credentials: "include" }),
}
```

## Offline

When `navigator.onLine === false` the server tier reports `unavailable`, so the router skips it instead of waiting for a request to fail.

# WebLLM tier

[WebLLM](https://github.com/mlc-ai/web-llm) runs open models on the user's GPU through WebGPU. In webbrain it's an **opt-in subpath**, so it's never bundled unless you import it.

```bash
npm i @mlc-ai/web-llm
```

```ts
import { webllmBackend } from "webbrain/webllm";

createAI({ backends: [chromeBackend(), webllmBackend()] });
```

## Choosing a model

```ts
webllmBackend({ model: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC" }); // the default
```

Any id from WebLLM's `prebuiltAppConfig` works, or supply your own `appConfig`. The default balances multilingual quality and size. Smaller options (for example a ~360M or ~1B model) download faster and run on weaker GPUs at the cost of quality; larger ones are better and heavier. Check `prebuiltAppConfig.model_list` in your installed version for current ids and their `vram_required_MB`.

## Downloads are opt-in

By default the router won't start this download for you. Use [`warmup()`](/guide/model-downloads) from a button, or set `autoDownload: true`.

## Running in a Web Worker

Keep the UI thread free by hosting the engine in a worker:

```ts
// llm.worker.ts
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
```

```ts
webllmBackend({
  worker: () => new Worker(new URL("./llm.worker.ts", import.meta.url), { type: "module" }),
});
```

## When is it `unavailable`?

- The browser has no `navigator.gpu`, or WebGPU has no usable adapter.
- `@mlc-ai/web-llm` isn't installed.

## Structured output

`responseConstraint` is sent as `response_format: { type: "json_object", schema }`, which WebLLM enforces with grammar-constrained decoding.

# Browser support

webbrain itself runs in any modern browser, because the tiers are independent. What varies is **which tier can answer**.

## Chrome's built-in AI

Status of each API as listed on [Chrome's built-in AI page](https://developer.chrome.com/docs/ai/built-in-apis) at the time of writing:

| webbrain task | Chrome API                   | Status                            |
| ------------- | ---------------------------- | --------------------------------- |
| `prompt`      | Prompt API (`LanguageModel`) | Stable on the web from Chrome 148 |
| `summarize`   | Summarizer                   | Stable from Chrome 138            |
| `translate`   | Translator                   | Stable from Chrome 138            |
| `rewrite`     | Rewriter                     | Developer / origin trial          |

Chrome's status changes quickly: check the [official page](https://developer.chrome.com/docs/ai/built-in-apis) for the current state. That volatility is exactly why a fallback chain exists.

### Hardware and OS

From [Chrome's getting-started guide](https://developer.chrome.com/docs/ai/get-started):

- **OS:** Windows 10/11, macOS 13+, Linux, or ChromeOS on Chromebook Plus. Android and iOS are not yet supported for the foundation-model APIs.
- **Storage:** at least 22 GB free on the volume containing the Chrome profile. If free space later drops below 10 GB, the model is removed.
- **GPU or CPU:** strictly more than 4 GB of VRAM, **or** 16 GB of RAM and 4+ CPU cores.
- **Network:** an unmetered connection for the initial download only.

Other browsers: Chrome's docs say they "may have different operating requirements". webbrain detects the global APIs (`LanguageModel`, `Summarizer`, `Translator`, `Rewriter`), so any browser that ships them is picked up automatically.

### The model lifecycle

- The model is downloaded once and managed by the browser. An interrupted download resumes.
- Chrome may delete the model at any time, for example when it's unused for a long period or disk space runs low, and does not automatically re-download it. webbrain's `status()` reflects this on the next call, so an `available` model that disappears becomes `downloadable` again.
- Creating a session while the model is `downloadable` or `downloading` needs a user gesture. See [Model downloads](/guide/model-downloads).

## WebLLM

The `webllm` tier needs [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) and a secure context (HTTPS or localhost). WebGPU's availability differs by browser and version and is changing: check the [MDN compatibility table](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API#browser_compatibility) rather than a table that would go stale here. webbrain asks the browser for a real GPU adapter, so a browser that exposes `navigator.gpu` but has no usable adapter is correctly reported as `unavailable`.

## Server

Works everywhere with a network connection.

## See what your user's browser can do

```ts
const tiers = await ai.status();
// [{ id: "chrome", kind: "local", tasks: { prompt: "downloadable", summarize: "available", ... } }, ...]
```

The [live demo](/demo) shows this table for the browser you're reading this in.

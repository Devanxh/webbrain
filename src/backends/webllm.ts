import { toChatMessages } from "../prompts.js";
import type { Availability, Backend, RunContext, TaskRequest } from "../types.js";

/** Default: ~1.6 GB of VRAM, good multilingual quality for its size. */
export const DEFAULT_WEBLLM_MODEL = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";

interface ChunkLike {
  choices: { delta?: { content?: string | null } }[];
}
interface EngineLike {
  chat: { completions: { create(request: object): Promise<AsyncIterable<ChunkLike>> } };
  interruptGenerate(): void | Promise<void>;
}
interface WebLLMModule {
  CreateMLCEngine(model: string, config?: object): Promise<EngineLike>;
  CreateWebWorkerMLCEngine(worker: unknown, model: string, config?: object): Promise<EngineLike>;
  hasModelInCache(model: string, appConfig?: unknown): Promise<boolean>;
}

export interface WebLLMBackendOptions {
  /** A model id from `webllm.prebuiltAppConfig` (or from your own `appConfig`). */
  model?: string;
  /**
   * Allow the router to start the (large) model download by itself.
   * Off by default: use `ai.warmup()` from a "Enable offline AI" button instead.
   * @default false
   */
  autoDownload?: boolean;
  /**
   * Run the engine in a Web Worker so the UI thread stays free. See the README
   * for the 3-line worker file.
   */
  worker?: Worker | (() => Worker);
  /** Passed to WebLLM as `engineConfig.appConfig`. */
  appConfig?: unknown;
}

export function webllmBackend(options: WebLLMBackendOptions = {}): Backend {
  const model = options.model ?? DEFAULT_WEBLLM_MODEL;
  let engine: Promise<EngineLike> | undefined;
  let ready = false;
  const listeners = new Set<RunContext["onProgress"]>();
  let gpu: Promise<boolean> | undefined;

  const load = () => import("@mlc-ai/web-llm") as unknown as Promise<WebLLMModule>;

  function hasWebGPU(): Promise<boolean> {
    gpu ??= (async () => {
      const nav = globalThis.navigator as (Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }) | undefined;
      if (!nav?.gpu) return false;
      try {
        return (await nav.gpu.requestAdapter()) != null;
      } catch {
        return false;
      }
    })();
    return gpu;
  }

  function getEngine(ctx: RunContext): Promise<EngineLike> {
    listeners.add(ctx.onProgress);
    if (!engine) {
      engine = (async () => {
        const wl = await load();
        const config = {
          appConfig: options.appConfig,
          initProgressCallback: (r: { progress: number; text: string }) => {
            for (const l of listeners) l({ loaded: r.progress, text: r.text });
          },
        };
        const worker = typeof options.worker === "function" ? options.worker() : options.worker;
        const created = worker
          ? await wl.CreateWebWorkerMLCEngine(worker, model, config)
          : await wl.CreateMLCEngine(model, config);
        ready = true;
        return created;
      })();
      engine.catch(() => {
        engine = undefined;
      });
    }
    return engine.finally(() => listeners.delete(ctx.onProgress));
  }

  return {
    id: "webllm",
    kind: "local",
    autoDownload: options.autoDownload ?? false,

    async availability(): Promise<Availability> {
      if (!(await hasWebGPU())) return "unavailable";
      if (ready) return "available";
      if (engine) return "downloading";
      try {
        const wl = await load();
        return (await wl.hasModelInCache(model, options.appConfig)) ? "available" : "downloadable";
      } catch {
        return "unavailable"; // @mlc-ai/web-llm is not installed
      }
    },

    async *run(request: TaskRequest, ctx: RunContext) {
      const eng = await getEngine(ctx);
      const onAbort = () => void Promise.resolve(eng.interruptGenerate()).catch(() => {});
      ctx.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        const opts = request.task === "prompt" ? request.options : {};
        const stream = await eng.chat.completions.create({
          messages: toChatMessages(request),
          stream: true,
          ...(opts.temperature !== undefined && { temperature: opts.temperature }),
          ...(opts.maxTokens !== undefined && { max_tokens: opts.maxTokens }),
          ...(opts.responseConstraint && {
            response_format: { type: "json_object", schema: JSON.stringify(opts.responseConstraint) },
          }),
        });
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) yield delta;
        }
      } finally {
        ctx.signal?.removeEventListener("abort", onAbort);
      }
    },

    async warmup(_request, ctx) {
      await getEngine(ctx);
    },
  };
}

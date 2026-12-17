import { splitConversation } from "../prompts.js";
import { readStream, toDeltas } from "../stream.js";
import type { Availability, Backend, RunContext, TaskName, TaskRequest } from "../types.js";

/** Languages Chrome's on-device language model accepts today. */
const MODEL_LANGUAGES = new Set(["en", "es", "ja", "de", "fr"]);

interface DownloadMonitor {
  addEventListener(type: "downloadprogress", listener: (event: { loaded: number }) => void): void;
}

/** The slice of Chrome's built-in AI surface this backend touches. */
interface BuiltInApi<TInstance> {
  availability(options?: object): Promise<string>;
  create(options?: object): Promise<TInstance>;
}
interface Destroyable {
  destroy?(): void;
}
interface LanguageModelSession extends Destroyable {
  promptStreaming(input: string, options?: object): ReadableStream<string>;
}
interface SummarizerInstance extends Destroyable {
  summarizeStreaming(text: string, options?: object): ReadableStream<string>;
}
interface RewriterInstance extends Destroyable {
  rewriteStreaming(text: string, options?: object): ReadableStream<string>;
}
interface TranslatorInstance extends Destroyable {
  translateStreaming(text: string, options?: object): ReadableStream<string>;
}
interface ChromeGlobals {
  LanguageModel?: BuiltInApi<LanguageModelSession>;
  Summarizer?: BuiltInApi<SummarizerInstance>;
  Rewriter?: BuiltInApi<RewriterInstance>;
  Translator?: BuiltInApi<TranslatorInstance>;
}

export interface ChromeBackendOptions {
  /**
   * Let the router start Chrome's model download itself (Chrome only allows
   * this after a user gesture; otherwise the call falls through to the next backend).
   * @default true
   */
  autoDownload?: boolean;
  /** Restrict the tasks this backend serves. @default all four */
  tasks?: TaskName[];
}

const globals = (): ChromeGlobals => globalThis as unknown as ChromeGlobals;

function api(task: TaskName): BuiltInApi<unknown> | undefined {
  const g = globals();
  const found = {
    prompt: g.LanguageModel,
    summarize: g.Summarizer,
    rewrite: g.Rewriter,
    translate: g.Translator,
  }[task];
  return found as BuiltInApi<unknown> | undefined;
}

/** Older Chrome builds returned "readily" / "after-download" / "no". */
function normalize(value: string): Availability {
  switch (value) {
    case "available":
    case "readily":
      return "available";
    case "downloadable":
    case "after-download":
      return "downloadable";
    case "downloading":
      return "downloading";
    default:
      return "unavailable";
  }
}

const primary = (language?: string) => (language ?? "en").toLowerCase().split("-")[0]!;

/** Create-time options per task, without `monitor`/`signal`. Also the instance cache key. */
function createOptions(request: TaskRequest): Record<string, unknown> {
  switch (request.task) {
    case "prompt": {
      const lang = primary(request.options.language);
      return {
        expectedInputs: [{ type: "text", languages: [lang] }],
        expectedOutputs: [{ type: "text", languages: [lang] }],
      };
    }
    case "summarize": {
      const { type, length, format, language } = request.options;
      const lang = primary(language);
      return clean({ type, length, format, expectedInputLanguages: [lang], outputLanguage: lang });
    }
    case "rewrite": {
      const { tone, length, format, language } = request.options;
      const lang = primary(language);
      return clean({ tone, length, format, expectedInputLanguages: [lang], outputLanguage: lang });
    }
    case "translate":
      return { sourceLanguage: request.options.from, targetLanguage: request.options.to };
  }
}

const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function languageSupported(request: TaskRequest): boolean {
  if (request.task === "translate") return true; // the Translator has its own language list
  return MODEL_LANGUAGES.has(primary(request.options.language));
}

export function chromeBackend(options: ChromeBackendOptions = {}): Backend {
  const enabled = new Set<TaskName>(options.tasks ?? ["prompt", "summarize", "translate", "rewrite"]);
  // Summarizer/Rewriter/Translator instances are fixed at creation, so reuse them per option set.
  const instances = new Map<string, Promise<unknown>>();

  function getInstance(request: TaskRequest, ctx: RunContext): Promise<unknown> {
    const opts = createOptions(request);
    const key = `${request.task}:${JSON.stringify(opts)}`;
    let instance = instances.get(key);
    if (!instance) {
      instance = api(request.task)!.create({
        ...opts,
        monitor(m: DownloadMonitor) {
          m.addEventListener("downloadprogress", (e) => ctx.onProgress({ loaded: e.loaded }));
        },
      });
      instances.set(key, instance);
      instance.catch(() => instances.delete(key));
    }
    return instance;
  }

  async function* run(request: TaskRequest, ctx: RunContext): AsyncGenerator<string> {
    const { signal } = ctx;
    switch (request.task) {
      case "prompt": {
        const { system, history, prompt } = splitConversation(request.input, request.options.system);
        const initialPrompts = [...(system ? [{ role: "system", content: system }] : []), ...history];
        const session = (await api("prompt")!.create({
          ...createOptions(request),
          ...(initialPrompts.length ? { initialPrompts } : {}),
          signal,
          monitor(m: DownloadMonitor) {
            m.addEventListener("downloadprogress", (e) => ctx.onProgress({ loaded: e.loaded }));
          },
        })) as LanguageModelSession;
        try {
          const { responseConstraint } = request.options;
          const call = { signal, ...(responseConstraint && { responseConstraint }) };
          yield* toDeltas(readStream(session.promptStreaming(prompt, call), signal));
        } finally {
          session.destroy?.();
        }
        return;
      }
      case "summarize": {
        const s = (await getInstance(request, ctx)) as SummarizerInstance;
        const opts = { context: request.options.context, signal };
        yield* toDeltas(readStream(s.summarizeStreaming(request.input, opts), signal));
        return;
      }
      case "rewrite": {
        const r = (await getInstance(request, ctx)) as RewriterInstance;
        const opts = { context: request.options.context, signal };
        yield* toDeltas(readStream(r.rewriteStreaming(request.input, opts), signal));
        return;
      }
      case "translate": {
        const t = (await getInstance(request, ctx)) as TranslatorInstance;
        yield* toDeltas(readStream(t.translateStreaming(request.input, { signal }), signal));
        return;
      }
    }
  }

  return {
    id: "chrome",
    kind: "local",
    autoDownload: options.autoDownload ?? true,

    async availability(request) {
      if (!enabled.has(request.task) || !languageSupported(request)) return "unavailable";
      const builtIn = api(request.task);
      if (!builtIn) return "unavailable";
      try {
        return normalize(await builtIn.availability(createOptions(request)));
      } catch {
        return "unavailable";
      }
    },

    run,

    async warmup(request, ctx) {
      if (request.task === "prompt") {
        const session = (await api("prompt")!.create({
          ...createOptions(request),
          signal: ctx.signal,
          monitor(m: DownloadMonitor) {
            m.addEventListener("downloadprogress", (e) => ctx.onProgress({ loaded: e.loaded }));
          },
        })) as LanguageModelSession;
        session.destroy?.();
        return;
      }
      await getInstance(request, ctx);
    },
  };
}

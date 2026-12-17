import { chromeBackend } from "./backends/chrome.js";
import { serverBackend, type ServerBackendOptions } from "./backends/server.js";
import { abortError, isAbortError, NoBackendError, StructuredOutputError } from "./errors.js";
import { normalizeSchema, parseJSON } from "./json.js";
import type {
  Attempt,
  Availability,
  Backend,
  CallOptions,
  DownloadProgress,
  JSONSchema,
  Message,
  PromptOptions,
  RewriteOptions,
  RouteEvent,
  RunContext,
  SummarizeOptions,
  TaskName,
  TaskRequest,
  TranslateOptions,
} from "./types.js";

export interface AIConfig {
  /**
   * Ordered tiers, tried first to last. Anything unavailable is skipped.
   * @default [chromeBackend()]
   */
  backends?: Backend[];
  /** Shorthand: appends a `serverBackend()` as the last tier. */
  server?: ServerBackendOptions;
  /**
   * Privacy switch. When true, every remote backend is removed, so text can
   * never leave the device no matter how the rest is configured.
   */
  localOnly?: boolean;
  /** Called on every request once a backend is chosen. */
  onRoute?: (event: RouteEvent) => void;
  /** Called while any model downloads. */
  onProgress?: (progress: DownloadProgress) => void;
}

export interface Task<I, O> {
  (input: I, options?: O): Promise<string>;
  /** Same call, but yields text deltas as they are generated. */
  stream(input: I, options?: O): AsyncGenerator<string>;
}
export interface RequiredOptionsTask<I, O> {
  (input: I, options: O): Promise<string>;
  stream(input: I, options: O): AsyncGenerator<string>;
}

export interface JsonOptions<T = unknown> extends Omit<PromptOptions, "responseConstraint"> {
  /**
   * Runtime check applied to the parsed value. Plug in any validator:
   * `validate: MyZodSchema.parse`. Whatever it returns becomes the result;
   * anything it throws becomes a `StructuredOutputError`.
   */
  validate?: (value: unknown) => T;
}

export interface BackendStatus {
  id: string;
  kind: Backend["kind"];
  tasks: Record<TaskName, Availability>;
}

export interface WarmupOptions extends Pick<CallOptions, "signal" | "onProgress"> {
  /** Only consider these backend ids. @default every local backend, in order */
  backends?: string[];
  /** For `"translate"`. @default "en" */
  from?: string;
  /** For `"translate"`. @default "es" */
  to?: string;
  language?: string;
}

export interface AI {
  prompt: Task<string | Message[], PromptOptions>;
  summarize: Task<string, SummarizeOptions>;
  rewrite: Task<string, RewriteOptions>;
  translate: RequiredOptionsTask<string, TranslateOptions>;
  /**
   * Structured output: asks the model for JSON matching `schema` and returns it parsed.
   * Throws `StructuredOutputError` (with the raw `text`) if the answer is not valid JSON
   * or fails `options.validate`.
   */
  json<T = unknown>(input: string | Message[], schema: JSONSchema, options?: JsonOptions<T>): Promise<T>;
  /** What each tier can do right now. Great for "Running on-device" badges. */
  status(): Promise<BackendStatus[]>;
  /**
   * Download / initialise the best local model for a task. Call it from a
   * click handler (Chrome requires a user gesture to start its model download).
   * Resolves with the backend that is now ready, or `null` if none can run here.
   */
  warmup(task: TaskName, options?: WarmupOptions): Promise<{ backend: string } | null>;
  /** The effective tiers, in order. */
  readonly backends: readonly Backend[];
}

const TASKS: TaskName[] = ["prompt", "summarize", "translate", "rewrite"];

function probe(task: TaskName, o: WarmupOptions = {}): TaskRequest {
  switch (task) {
    case "prompt":
      return { task, input: "", options: { language: o.language } };
    case "summarize":
      return { task, input: "", options: { language: o.language } };
    case "rewrite":
      return { task, input: "", options: { language: o.language } };
    case "translate":
      return { task, input: "", options: { from: o.from ?? "en", to: o.to ?? "es" } };
  }
}

/** Callbacks are user code: a throw there must not look like a backend failure. */
function safe<A extends unknown[]>(fn: ((...args: A) => void) | undefined, ...args: A): void {
  try {
    fn?.(...args);
  } catch (error) {
    console.error("[webbrain] callback threw:", error);
  }
}

export function createAI(config: AIConfig = {}): AI {
  const all = [...(config.backends ?? [chromeBackend()]), ...(config.server ? [serverBackend(config.server)] : [])];
  const backends = config.localOnly ? all.filter((b) => b.kind === "local") : all;

  const usable = (backend: Backend, status: Availability) =>
    status === "available" || (status !== "unavailable" && backend.autoDownload);

  const availabilityOf = (backend: Backend, request: TaskRequest): Promise<Availability> =>
    backend.availability(request).catch(() => "unavailable" as const);

  const contextFor = (
    backend: Backend,
    task: TaskName,
    options: Pick<CallOptions, "signal" | "onProgress">,
  ): RunContext => ({
    signal: options.signal,
    onProgress: (p) => {
      const progress: DownloadProgress = { backend: backend.id, task, ...p };
      safe(config.onProgress, progress);
      safe(options.onProgress, progress);
    },
  });

  const throwIfAborted = (signal?: AbortSignal) => {
    if (signal?.aborted) throw abortError();
  };

  async function* route(input: TaskRequest): AsyncGenerator<string> {
    const request: TaskRequest =
      input.task === "prompt" && input.options.responseConstraint
        ? {
            ...input,
            options: { ...input.options, responseConstraint: normalizeSchema(input.options.responseConstraint) },
          }
        : input;
    const { signal } = request.options;
    const skipped: Attempt[] = [];
    throwIfAborted(signal);

    for (const backend of backends) {
      const status = await availabilityOf(backend, request);
      if (!usable(backend, status)) {
        skipped.push({ backend: backend.id, status });
        continue;
      }

      let announced = false;
      const announce = () => {
        if (announced) return;
        announced = true;
        const event: RouteEvent = {
          task: request.task,
          backend: backend.id,
          kind: backend.kind,
          skipped,
        };
        safe(config.onRoute, event);
        safe(request.options.onRoute, event);
      };

      try {
        for await (const chunk of backend.run(request, contextFor(backend, request.task, request.options))) {
          announce();
          yield chunk;
        }
        throwIfAborted(signal);
        announce();
        return;
      } catch (error) {
        if (signal?.aborted) throw abortError();
        if (isAbortError(error)) throw error;
        // Output already reached the caller: switching backends would splice two answers.
        if (announced) throw error;
        skipped.push({ backend: backend.id, error });
      }
    }
    throw new NoBackendError(request.task, skipped);
  }

  async function collect(stream: AsyncGenerator<string>): Promise<string> {
    let text = "";
    for await (const chunk of stream) text += chunk;
    return text;
  }

  function task<I, O extends CallOptions>(name: TaskName, build: (input: I, options: O) => TaskRequest) {
    const stream = (input: I, options?: O) => route(build(input, options ?? ({} as O)));
    const call = (input: I, options?: O) => collect(stream(input, options));
    return Object.assign(call, { stream });
  }

  const ai: AI = {
    prompt: task<string | Message[], PromptOptions>("prompt", (input, options) => ({ task: "prompt", input, options })),
    summarize: task<string, SummarizeOptions>("summarize", (input, options) => ({ task: "summarize", input, options })),
    rewrite: task<string, RewriteOptions>("rewrite", (input, options) => ({ task: "rewrite", input, options })),
    translate: task<string, TranslateOptions>("translate", (input, options) => ({ task: "translate", input, options })),

    async json<T>(input: string | Message[], schema: JSONSchema, options: JsonOptions<T> = {}) {
      const { validate, ...promptOptions } = options;
      const text = await collect(
        route({ task: "prompt", input, options: { ...promptOptions, responseConstraint: schema } }),
      );
      const value = parseJSON(text);
      if (!validate) return value as T;
      try {
        return validate(value);
      } catch (error) {
        if (error instanceof StructuredOutputError) throw error;
        throw new StructuredOutputError("The model's JSON failed validation.", text, { cause: error });
      }
    },

    backends,

    async status() {
      return Promise.all(
        backends.map(async (backend) => {
          const entries = await Promise.all(
            TASKS.map(async (t) => [t, await availabilityOf(backend, probe(t))] as const),
          );
          return {
            id: backend.id,
            kind: backend.kind,
            tasks: Object.fromEntries(entries) as Record<TaskName, Availability>,
          };
        }),
      );
    },

    async warmup(taskName, options = {}) {
      const request = probe(taskName, options);
      const candidates = backends.filter(
        (b) => b.kind === "local" && b.warmup && (!options.backends || options.backends.includes(b.id)),
      );
      let lastError: unknown;
      for (const backend of candidates) {
        if ((await availabilityOf(backend, request)) === "unavailable") continue;
        try {
          await backend.warmup!(request, contextFor(backend, taskName, options));
          return { backend: backend.id };
        } catch (error) {
          if (isAbortError(error) || options.signal?.aborted) throw error;
          lastError = error;
        }
      }
      if (lastError) throw lastError;
      return null;
    },
  };
  return ai;
}

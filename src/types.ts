/** The four tasks the router understands. */
export type TaskName = "prompt" | "summarize" | "translate" | "rewrite";

/** Mirrors the availability values used by Chrome's built-in AI APIs. */
export type Availability = "available" | "downloadable" | "downloading" | "unavailable";

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

/** A JSON Schema object (draft 2020-12 / OpenAPI subset, whatever your model supports). */
export type JSONSchema = Record<string, unknown>;

export interface DownloadProgress {
  /** Backend id that is downloading (e.g. `"chrome"`, `"webllm"`). */
  backend: string;
  task: TaskName;
  /** 0..1 */
  loaded: number;
  /** Human readable status, when the backend provides one. */
  text?: string;
}

/** Emitted once per call, when the router has settled on a backend. */
export interface RouteEvent {
  task: TaskName;
  /** The backend that produced the answer. */
  backend: string;
  /** `"local"` means the text never left the device. */
  kind: BackendKind;
  /** Backends that were tried first and skipped / failed, in order. */
  skipped: Attempt[];
}

export interface Attempt {
  backend: string;
  /** Present when the backend was skipped because it was not usable. */
  status?: Availability;
  /** Present when the backend was tried and threw before producing output. */
  error?: unknown;
}

export type BackendKind = "local" | "remote";

/** Options accepted by every task. */
export interface CallOptions {
  signal?: AbortSignal;
  /** Called while a model is downloading. Runs in addition to the global handler. */
  onProgress?: (progress: DownloadProgress) => void;
  /** Called when the router has chosen a backend. Runs in addition to the global handler. */
  onRoute?: (event: RouteEvent) => void;
}

/**
 * BCP-47 language of the request/response. Chrome's on-device language model
 * only supports `en`, `es`, `ja`, `de`, `fr` today; other languages are routed
 * to the next backend automatically.
 */
export interface LanguageOption {
  language?: string;
}

export interface PromptOptions extends CallOptions, LanguageOption {
  /** System prompt. Merged with any `system` messages in the input. */
  system?: string;
  /** Best-effort: ignored by Chrome's built-in model on the web. */
  temperature?: number;
  /** Best-effort: ignored by Chrome's built-in model. */
  maxTokens?: number;
  /**
   * Constrain the answer to this JSON Schema. Mapped per tier: Chrome's
   * `responseConstraint`, WebLLM's grammar-constrained `json_object`, and an
   * OpenAI-style `json_schema` `response_format` for servers. The result is JSON
   * text; use `ai.json()` to get a parsed value.
   */
  responseConstraint?: JSONSchema;
}

export interface SummarizeOptions extends CallOptions, LanguageOption {
  type?: "key-points" | "tldr" | "teaser" | "headline";
  length?: "short" | "medium" | "long";
  format?: "markdown" | "plain-text";
  /** Extra context about the text, e.g. `"A customer support email"`. */
  context?: string;
}

export interface TranslateOptions extends CallOptions {
  /** Source language, BCP-47 (`"en"`, `"es"`, `"zh-Hant"`, ...). */
  from: string;
  /** Target language, BCP-47. */
  to: string;
}

export interface RewriteOptions extends CallOptions, LanguageOption {
  tone?: "more-formal" | "as-is" | "more-casual";
  format?: "as-is" | "markdown" | "plain-text";
  length?: "shorter" | "as-is" | "longer";
  context?: string;
}

/** Internal, normalized request passed to backends. */
export type TaskRequest =
  | { task: "prompt"; input: string | Message[]; options: PromptOptions }
  | { task: "summarize"; input: string; options: SummarizeOptions }
  | { task: "translate"; input: string; options: TranslateOptions }
  | { task: "rewrite"; input: string; options: RewriteOptions };

/** Per-call context handed to a backend. */
export interface RunContext {
  signal?: AbortSignal;
  onProgress: (progress: Omit<DownloadProgress, "backend" | "task">) => void;
}

/**
 * A place AI work can run. Implement this to add your own tier
 * (Transformers.js, a Tauri sidecar, Ollama, ...).
 */
export interface Backend {
  /** Unique id, used in `RouteEvent.backend` and progress events. */
  readonly id: string;
  /** `"local"` backends keep data on the device. They are excluded by `localOnly`. */
  readonly kind: BackendKind;
  /**
   * If false, the router will not start a model download on its own
   * (`"downloadable"` / `"downloading"` are treated as unavailable) until
   * `ai.warmup()` has finished the download.
   */
  readonly autoDownload: boolean;
  /** Whether this backend can currently serve the request. Must not download. */
  availability(request: TaskRequest): Promise<Availability>;
  /** Stream text *deltas* for the request. */
  run(request: TaskRequest, ctx: RunContext): AsyncIterable<string>;
  /** Download / initialise the model so the next call is fast. Optional. */
  warmup?(request: TaskRequest, ctx: RunContext): Promise<void>;
}

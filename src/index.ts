export { createAI } from "./router.js";
export type { AI, AIConfig, BackendStatus, JsonOptions, RequiredOptionsTask, Task, WarmupOptions } from "./router.js";

export { chromeBackend } from "./backends/chrome.js";
export type { ChromeBackendOptions } from "./backends/chrome.js";
export { serverBackend } from "./backends/server.js";
export type { ServerBackendOptions } from "./backends/server.js";

export { WebBrainError, NoBackendError, StructuredOutputError } from "./errors.js";

export type {
  Attempt,
  Availability,
  Backend,
  BackendKind,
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

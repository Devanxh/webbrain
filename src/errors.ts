import type { Attempt, TaskName } from "./types.js";

export class WebBrainError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WebBrainError";
  }
}

/** Thrown by `ai.json()` when the model's answer is not valid JSON or fails `validate`. */
export class StructuredOutputError extends WebBrainError {
  /** The raw text the model produced. */
  readonly text: string;

  constructor(message: string, text: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StructuredOutputError";
    this.text = text;
  }
}

/** Thrown when no configured backend could serve a request. */
export class NoBackendError extends WebBrainError {
  readonly task: TaskName;
  readonly attempts: Attempt[];

  constructor(task: TaskName, attempts: Attempt[]) {
    super(describe(task, attempts), {
      cause: attempts.find((a) => a.error !== undefined)?.error,
    });
    this.name = "NoBackendError";
    this.task = task;
    this.attempts = attempts;
  }
}

function describe(task: TaskName, attempts: Attempt[]): string {
  if (attempts.length === 0) {
    return `No AI backend is configured for "${task}".`;
  }
  const lines = attempts.map((a) => {
    if (a.error !== undefined) return `  - ${a.backend}: failed (${errorMessage(a.error)})`;
    return `  - ${a.backend}: ${a.status ?? "unavailable"}`;
  });
  const needsWarmup = attempts.some((a) => a.status === "downloadable" || a.status === "downloading");
  const hint = needsWarmup
    ? `\nA local model needs to be downloaded: call ai.warmup("${task}") from a click handler, or add a server fallback.`
    : "";
  return `No AI backend could serve "${task}":\n${lines.join("\n")}${hint}`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

export function abortError(): Error {
  return new DOMException("The operation was aborted.", "AbortError");
}

export function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: string }).name === "AbortError";
}

import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
// Types only: this entry has no runtime dependency on the core, so classes like
// NoBackendError are never duplicated between `webbrain` and `webbrain/react`.
import type {
  AI,
  BackendStatus,
  CallOptions,
  DownloadProgress,
  Message,
  PromptOptions,
  RewriteOptions,
  RouteEvent,
  SummarizeOptions,
  TaskName,
  TranslateOptions,
  WarmupOptions,
} from "webbrain";

const AIContext = createContext<AI | null>(null);

/** Makes an `ai` instance available to `useAI()` / `useAIStatus()` below it. */
export function AIProvider(props: { ai: AI; children?: ReactNode }) {
  return createElement(AIContext.Provider, { value: props.ai }, props.children);
}

/** The instance from the nearest `<AIProvider>`, or `override` when given. */
export function useAIInstance(override?: AI): AI {
  const fromContext = useContext(AIContext);
  const ai = override ?? fromContext;
  if (!ai) {
    throw new Error(
      "webbrain: no AI instance found. Wrap your app in <AIProvider ai={createAI(...)}> or pass { ai } to the hook.",
    );
  }
  return ai;
}

interface TaskTypes {
  prompt: { input: string | Message[]; options: PromptOptions };
  summarize: { input: string; options: SummarizeOptions };
  rewrite: { input: string; options: RewriteOptions };
  translate: { input: string; options: TranslateOptions };
}

type OptionsOf<T extends TaskName> = Partial<Omit<TaskTypes[T]["options"], keyof CallOptions>>;

export type UseAIOptions<T extends TaskName> = OptionsOf<T> &
  Pick<CallOptions, "onRoute" | "onProgress"> & {
    /** Use this instance instead of the one from `<AIProvider>`. */
    ai?: AI;
  };

export interface UseAIResult<T extends TaskName> {
  /**
   * Starts a run, cancelling any run still in flight. Resolves with the full
   * text, or `undefined` if it failed or was cancelled; it never rejects, so it is
   * safe in an `onClick`. Failures land in `error`.
   */
  run(input: TaskTypes[T]["input"], overrides?: OptionsOf<T>): Promise<string | undefined>;
  /** Cancels the current run. `text` keeps what was generated so far and `status` returns to `"idle"`. */
  abort(): void;
  /** Cancels and clears everything. */
  reset(): void;
  /** The answer so far; grows as deltas stream in. */
  text: string;
  status: "idle" | "running" | "success" | "error";
  isRunning: boolean;
  error: Error | undefined;
  /** Which tier answered. Set when output begins. */
  route: RouteEvent | undefined;
  /** Set while a model downloads for this run. */
  progress: DownloadProgress | undefined;
}

interface RunState {
  text: string;
  status: UseAIResult<TaskName>["status"];
  error: Error | undefined;
  route: RouteEvent | undefined;
  progress: DownloadProgress | undefined;
}

const IDLE: RunState = { text: "", status: "idle", error: undefined, route: undefined, progress: undefined };

const toError = (value: unknown): Error => (value instanceof Error ? value : new Error(String(value)));
const isAbort = (value: unknown) => (value as { name?: string } | null)?.name === "AbortError";

type StreamFn = (input: unknown, options: unknown) => AsyncGenerator<string>;

/**
 * Run one AI task from a component, with streaming state.
 *
 * ```tsx
 * const summary = useAI("summarize", { type: "tldr" });
 * <button onClick={() => summary.run(article)}>Summarize</button>
 * <p>{summary.text}</p>
 * ```
 */
export function useAI<T extends TaskName>(task: T, options: UseAIOptions<T> = {}): UseAIResult<T> {
  const ai = useAIInstance(options.ai);
  const [state, setState] = useState<RunState>(IDLE);

  // Always read the latest options without changing `run`'s identity.
  const latest = useRef(options);
  latest.current = options;

  const runId = useRef(0);
  const controller = useRef<AbortController | undefined>(undefined);

  const run = useCallback(
    async (input: TaskTypes[T]["input"], overrides?: OptionsOf<T>) => {
      controller.current?.abort();
      const id = ++runId.current;
      const ctl = new AbortController();
      controller.current = ctl;
      const isCurrent = () => runId.current === id;

      const { ai: _ai, onRoute, onProgress, ...defaults } = latest.current;
      const merged = { ...defaults, ...overrides } as Record<string, unknown>;

      setState({ ...IDLE, status: "running" });
      let text = "";
      try {
        if (task === "translate" && (!merged.from || !merged.to)) {
          throw new Error('useAI("translate") needs `from` and `to`, in the hook options or in run().');
        }
        const stream = (ai[task] as unknown as { stream: StreamFn }).stream(input, {
          ...merged,
          signal: ctl.signal,
          onProgress: (progress: DownloadProgress) => {
            if (isCurrent()) setState((s) => ({ ...s, progress }));
            onProgress?.(progress);
          },
          onRoute: (route: RouteEvent) => {
            if (isCurrent()) setState((s) => ({ ...s, route, progress: undefined }));
            onRoute?.(route);
          },
        });
        for await (const delta of stream) {
          if (!isCurrent()) return undefined; // superseded or unmounted; leaving the loop cancels the stream
          text += delta;
          const snapshot = text;
          setState((s) => ({ ...s, text: snapshot, progress: undefined }));
        }
        if (!isCurrent()) return undefined;
        setState((s) => ({ ...s, text, status: "success", progress: undefined }));
        return text;
      } catch (error) {
        if (!isCurrent()) return undefined;
        if (isAbort(error)) {
          setState((s) => ({ ...s, status: "idle", progress: undefined }));
        } else {
          setState((s) => ({ ...s, status: "error", error: toError(error), progress: undefined }));
        }
        return undefined;
      }
    },
    [ai, task],
  );

  const abort = useCallback(() => controller.current?.abort(), []);

  const reset = useCallback(() => {
    runId.current++;
    controller.current?.abort();
    setState(IDLE);
  }, []);

  // Unmounting cancels the run and silences its state updates.
  useEffect(
    () => () => {
      runId.current++;
      controller.current?.abort();
    },
    [],
  );

  return { ...state, isRunning: state.status === "running", run, abort, reset };
}

export interface UseAIStatusResult {
  /** `undefined` until the first probe finishes. */
  tiers: BackendStatus[] | undefined;
  refresh(): Promise<void>;
  /** True if a local tier can serve `task` right now with no download. */
  canRunLocally(task: TaskName): boolean;
  /**
   * Downloads the best local model. Call it from a click handler. Never rejects:
   * resolves `null` on failure (see `error`) or when no local tier can run here.
   */
  warmup(task: TaskName, options?: WarmupOptions): Promise<{ backend: string } | null>;
  warming: boolean;
  /** Download progress while `warming`. */
  progress: DownloadProgress | undefined;
  error: Error | undefined;
}

/**
 * Tier availability plus a download flow, for "Enable on-device AI" buttons.
 *
 * ```tsx
 * const { canRunLocally, warmup, warming, progress } = useAIStatus();
 * ```
 */
export function useAIStatus(options: { ai?: AI; auto?: boolean } = {}): UseAIStatusResult {
  const ai = useAIInstance(options.ai);
  const [tiers, setTiers] = useState<BackendStatus[]>();
  const [warming, setWarming] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress>();
  const [error, setError] = useState<Error>();

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await ai.status();
      if (alive.current) setTiers(next);
    } catch (e) {
      if (alive.current) setError(toError(e));
    }
  }, [ai]);

  const auto = options.auto ?? true;
  useEffect(() => {
    if (auto) void refresh();
  }, [auto, refresh]);

  const warmup = useCallback(
    async (task: TaskName, warmupOptions: WarmupOptions = {}) => {
      setWarming(true);
      setError(undefined);
      try {
        const result = await ai.warmup(task, {
          ...warmupOptions,
          onProgress: (p) => {
            if (alive.current) setProgress(p);
            warmupOptions.onProgress?.(p);
          },
        });
        await refresh();
        return result;
      } catch (e) {
        if (alive.current && !isAbort(e)) setError(toError(e));
        return null;
      } finally {
        if (alive.current) {
          setWarming(false);
          setProgress(undefined);
        }
      }
    },
    [ai, refresh],
  );

  const canRunLocally = useCallback(
    (task: TaskName) => !!tiers?.some((t) => t.kind === "local" && t.tasks[task] === "available"),
    [tiers],
  );

  return { tiers, refresh, canRunLocally, warmup, warming, progress, error };
}

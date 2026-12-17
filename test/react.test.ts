// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAI, NoBackendError, type Availability, type Backend, type TaskRequest } from "../src/index.js";
import { AIProvider, useAI, useAIStatus } from "../src/react.js";

type Item = { v: string } | { done: true } | { err: Error };

/** A stream you release by hand: lets tests observe each intermediate state. */
function channel(signal?: AbortSignal, ignoreAbort = false) {
  const items: Item[] = [];
  let wake: (() => void) | undefined;
  const send = (item: Item) => {
    items.push(item);
    wake?.();
    wake = undefined;
  };
  if (!ignoreAbort) signal?.addEventListener("abort", () => send({ done: true }), { once: true });
  async function* iterate() {
    while (true) {
      while (!items.length) await new Promise<void>((r) => (wake = r));
      const item = items.shift()!;
      if ("err" in item) throw item.err;
      if ("done" in item) return;
      yield item.v;
    }
  }
  return {
    push: (v: string) => send({ v }),
    end: () => send({ done: true }),
    fail: (err: Error) => send({ err }),
    iterate,
  };
}

function gatedBackend(
  options: { status?: Availability; kind?: Backend["kind"]; progress?: number; ignoreAbort?: boolean } = {},
) {
  const channels: ReturnType<typeof channel>[] = [];
  const requests: TaskRequest[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  let release!: () => void;
  const warmupGate = new Promise<void>((resolve) => (release = resolve));
  const state = {
    status: options.status ?? ("available" as Availability),
    warmupCalls: 0,
    releaseWarmup: () => release(),
  };
  const backend: Backend = {
    id: "fake",
    kind: options.kind ?? "local",
    autoDownload: true,
    availability: async () => state.status,
    run(request, ctx) {
      requests.push(request);
      signals.push(ctx.signal);
      if (options.progress !== undefined) ctx.onProgress({ loaded: options.progress });
      const ch = channel(ctx.signal, options.ignoreAbort);
      channels.push(ch);
      return ch.iterate();
    },
    async warmup(_request, ctx) {
      state.warmupCalls++;
      ctx.onProgress({ loaded: 0.5 });
      await warmupGate; // the test decides when the download "finishes"
      state.status = "available";
    },
  };
  return { backend, channels, requests, signals, state };
}

function setup(options?: Parameters<typeof gatedBackend>[0]) {
  const fake = gatedBackend(options);
  const ai = createAI({ backends: [fake.backend] });
  const wrapper = ({ children }: { children?: ReactNode }) => createElement(AIProvider, { ai }, children);
  return { ...fake, ai, wrapper };
}

afterEach(() => vi.restoreAllMocks());

describe("useAIInstance", () => {
  it("fails loudly without a provider or an ai option", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useAI("prompt"))).toThrow(/no AI instance found/);
  });

  it("accepts an explicit ai option instead of a provider", async () => {
    const { ai, channels } = setup();
    const { result } = renderHook(() => useAI("prompt", { ai }));
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    await act(async () => {
      channels[0]!.push("ok");
      channels[0]!.end();
    });
    await waitFor(() => expect(result.current.text).toBe("ok"));
  });
});

describe("useAI", () => {
  it("streams text, reports the route, and resolves with the full answer", async () => {
    const { wrapper, channels, requests } = setup();
    const { result } = renderHook(() => useAI("summarize", { type: "tldr" }), { wrapper });
    expect(result.current).toMatchObject({ status: "idle", text: "", isRunning: false });

    let promise!: Promise<string | undefined>;
    act(() => {
      promise = result.current.run("article");
    });
    await waitFor(() => expect(channels).toHaveLength(1));
    expect(result.current.status).toBe("running");
    expect(result.current.isRunning).toBe(true);
    expect(requests[0]).toMatchObject({ task: "summarize", input: "article", options: { type: "tldr" } });

    await act(async () => channels[0]!.push("Hel"));
    await waitFor(() => expect(result.current.text).toBe("Hel"));
    expect(result.current.route).toMatchObject({ backend: "fake", kind: "local" });

    await act(async () => {
      channels[0]!.push("lo");
      channels[0]!.end();
    });
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.text).toBe("Hello");
    await expect(promise).resolves.toBe("Hello");
  });

  it("lets per-call overrides win over hook defaults", async () => {
    const { wrapper, channels, requests } = setup();
    const { result } = renderHook(() => useAI("rewrite", { tone: "more-formal", length: "shorter" }), { wrapper });
    act(() => void result.current.run("x", { tone: "more-casual" }));
    await waitFor(() => expect(channels).toHaveLength(1));
    expect(requests[0]).toMatchObject({ options: { tone: "more-casual", length: "shorter" } });
    await act(async () => channels[0]!.end());
  });

  it("keeps run() stable but always uses the latest options", async () => {
    const { wrapper, channels, requests } = setup();
    const { result, rerender } = renderHook(({ type }) => useAI("summarize", { type }), {
      wrapper,
      initialProps: { type: "tldr" as "tldr" | "headline" },
    });
    const first = result.current.run;
    rerender({ type: "headline" });
    expect(result.current.run).toBe(first);

    act(() => void result.current.run("x"));
    await waitFor(() => expect(channels).toHaveLength(1));
    expect(requests[0]).toMatchObject({ options: { type: "headline" } });
    await act(async () => channels[0]!.end());
  });

  it("reports download progress, then clears it once output starts", async () => {
    const { wrapper, channels } = setup({ status: "downloadable", progress: 0.5 });
    const { result } = renderHook(() => useAI("prompt"), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() =>
      expect(result.current.progress).toMatchObject({ backend: "fake", task: "prompt", loaded: 0.5 }),
    );

    await act(async () => channels[0]!.push("x"));
    await waitFor(() => expect(result.current.progress).toBeUndefined());
    await act(async () => channels[0]!.end());
  });

  it("turns failures into error state without rejecting", async () => {
    const { wrapper } = setup({ status: "unavailable" });
    const { result } = renderHook(() => useAI("prompt"), { wrapper });
    let value: string | undefined = "unset";
    await act(async () => {
      value = await result.current.run("hi");
    });
    expect(value).toBeUndefined();
    expect(result.current.status).toBe("error");
    expect(result.current.error).toBeInstanceOf(NoBackendError);
  });

  it("surfaces an error thrown mid-stream and keeps the partial text", async () => {
    const { wrapper, channels } = setup();
    const { result } = renderHook(() => useAI("prompt"), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    await act(async () => {
      channels[0]!.push("par");
      channels[0]!.fail(new Error("connection lost"));
    });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.message).toBe("connection lost");
    expect(result.current.text).toBe("par");
  });

  it("abort() returns to idle and keeps what was generated", async () => {
    const { wrapper, channels, signals } = setup();
    const { result } = renderHook(() => useAI("prompt"), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    await act(async () => channels[0]!.push("par"));
    await waitFor(() => expect(result.current.text).toBe("par"));

    await act(async () => result.current.abort());
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(signals[0]!.aborted).toBe(true);
    expect(result.current.text).toBe("par");
    expect(result.current.error).toBeUndefined();
  });

  it("a new run cancels the previous one", async () => {
    const { wrapper, channels, signals } = setup();
    const { result } = renderHook(() => useAI("prompt"), { wrapper });

    act(() => void result.current.run("first"));
    await waitFor(() => expect(channels).toHaveLength(1));
    act(() => void result.current.run("second"));
    await waitFor(() => expect(channels).toHaveLength(2));
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);

    await act(async () => {
      channels[1]!.push("fresh");
      channels[1]!.end();
    });
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.text).toBe("fresh");
  });

  it("ignores late output from a superseded run, even if its backend keeps streaming after abort", async () => {
    const { wrapper, channels } = setup({ ignoreAbort: true });
    const { result } = renderHook(() => useAI("prompt"), { wrapper });

    act(() => void result.current.run("first"));
    await waitFor(() => expect(channels).toHaveLength(1));
    act(() => void result.current.run("second"));
    await waitFor(() => expect(channels).toHaveLength(2));

    await act(async () => {
      channels[1]!.push("fresh");
      channels[1]!.end();
    });
    await waitFor(() => expect(result.current.status).toBe("success"));

    // The first backend ignored the abort and now emits a chunk, then fails.
    await act(async () => {
      channels[0]!.push("STALE");
      channels[0]!.fail(new Error("stale failure"));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.text).toBe("fresh");
    expect(result.current.status).toBe("success");
    expect(result.current.error).toBeUndefined();
  });

  it("cancels the in-flight run on unmount", async () => {
    const { wrapper, channels, signals } = setup();
    const { result, unmount } = renderHook(() => useAI("prompt"), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    unmount();
    expect(signals[0]!.aborted).toBe(true);
  });

  it("reset() cancels and clears", async () => {
    const { wrapper, channels } = setup();
    const { result } = renderHook(() => useAI("prompt"), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    await act(async () => channels[0]!.push("x"));
    await waitFor(() => expect(result.current.text).toBe("x"));

    act(() => result.current.reset());
    expect(result.current).toMatchObject({ status: "idle", text: "", route: undefined, error: undefined });
  });

  it("translate requires from and to", async () => {
    const { wrapper, channels, requests } = setup();
    const { result } = renderHook(() => useAI("translate"), { wrapper });

    await act(async () => {
      await result.current.run("hello");
    });
    expect(result.current.status).toBe("error");
    expect(result.current.error?.message).toContain("`from` and `to`");
    expect(channels).toHaveLength(0);

    act(() => void result.current.run("hello", { from: "en", to: "es" }));
    await waitFor(() => expect(channels).toHaveLength(1));
    expect(requests[0]).toMatchObject({ task: "translate", options: { from: "en", to: "es" } });
    await act(async () => channels[0]!.end());
  });

  it("calls the user's onRoute / onProgress in addition to updating state", async () => {
    const { wrapper, channels } = setup();
    const onRoute = vi.fn();
    const { result } = renderHook(() => useAI("prompt", { onRoute }), { wrapper });
    act(() => void result.current.run("hi"));
    await waitFor(() => expect(channels).toHaveLength(1));
    await act(async () => {
      channels[0]!.push("x");
      channels[0]!.end();
    });
    await waitFor(() => expect(onRoute).toHaveBeenCalledWith(expect.objectContaining({ backend: "fake" })));
  });
});

describe("useAIStatus", () => {
  it("probes tiers on mount and reports local availability", async () => {
    const { wrapper } = setup({ status: "available" });
    const { result } = renderHook(() => useAIStatus(), { wrapper });
    expect(result.current.tiers).toBeUndefined();
    await waitFor(() => expect(result.current.tiers).toHaveLength(1));
    expect(result.current.canRunLocally("prompt")).toBe(true);
  });

  it("does not count remote tiers or downloadable models as local-ready", async () => {
    const remote = setup({ status: "available", kind: "remote" });
    const a = renderHook(() => useAIStatus(), { wrapper: remote.wrapper });
    await waitFor(() => expect(a.result.current.tiers).toBeDefined());
    expect(a.result.current.canRunLocally("prompt")).toBe(false);

    const downloadable = setup({ status: "downloadable" });
    const b = renderHook(() => useAIStatus(), { wrapper: downloadable.wrapper });
    await waitFor(() => expect(b.result.current.tiers).toBeDefined());
    expect(b.result.current.canRunLocally("prompt")).toBe(false);
  });

  it("auto: false waits for refresh()", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useAIStatus({ auto: false }), { wrapper });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.tiers).toBeUndefined();
    await act(async () => result.current.refresh());
    expect(result.current.tiers).toHaveLength(1);
  });

  it("warmup() tracks progress, then refreshes availability", async () => {
    const { wrapper, state } = setup({ status: "downloadable" });
    const { result } = renderHook(() => useAIStatus(), { wrapper });
    await waitFor(() => expect(result.current.tiers).toBeDefined());
    expect(result.current.canRunLocally("prompt")).toBe(false);

    let promise!: Promise<{ backend: string } | null>;
    act(() => {
      promise = result.current.warmup("prompt");
    });
    await waitFor(() => expect(result.current.warming).toBe(true));
    await waitFor(() => expect(result.current.progress).toMatchObject({ backend: "fake", loaded: 0.5 }));

    await act(async () => {
      state.releaseWarmup();
      await promise;
    });
    expect(await promise).toEqual({ backend: "fake" });
    expect(state.warmupCalls).toBe(1);
    expect(result.current.warming).toBe(false);
    expect(result.current.progress).toBeUndefined();
    expect(result.current.canRunLocally("prompt")).toBe(true);
  });

  it("warmup() never rejects: failures land in error", async () => {
    const fake = gatedBackend({ status: "downloadable" });
    fake.backend.warmup = async () => {
      throw new Error("NotAllowedError");
    };
    const ai = createAI({ backends: [fake.backend] });
    const wrapper = ({ children }: { children?: ReactNode }) => createElement(AIProvider, { ai }, children);
    const { result } = renderHook(() => useAIStatus(), { wrapper });
    await waitFor(() => expect(result.current.tiers).toBeDefined());

    let value: unknown = "unset";
    await act(async () => {
      value = await result.current.warmup("prompt");
    });
    expect(value).toBeNull();
    expect(result.current.error?.message).toBe("NotAllowedError");
    expect(result.current.warming).toBe(false);
  });
});

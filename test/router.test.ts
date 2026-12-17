import { describe, expect, it, vi } from "vitest";
import { createAI, NoBackendError, type Availability, type Backend, type RouteEvent } from "../src/index.js";

interface FakeOptions {
  kind?: Backend["kind"];
  status?: Availability;
  autoDownload?: boolean;
  chunks?: string[];
  failBefore?: Error;
  failAfter?: Error;
  warmup?: () => Promise<void>;
}

function fake(id: string, o: FakeOptions = {}): Backend & { run: ReturnType<typeof vi.fn> } {
  const { chunks = [`from-${id}`] } = o;
  return {
    id,
    kind: o.kind ?? "local",
    autoDownload: o.autoDownload ?? true,
    availability: async () => o.status ?? "available",
    run: vi.fn(async function* () {
      if (o.failBefore) throw o.failBefore;
      for (const c of chunks) yield c;
      if (o.failAfter) throw o.failAfter;
    }),
    ...(o.warmup && { warmup: o.warmup }),
  };
}

describe("routing", () => {
  it("uses the first available backend and reports the route", async () => {
    const onRoute = vi.fn<(e: RouteEvent) => void>();
    const a = fake("a");
    const b = fake("b");
    const ai = createAI({ backends: [a, b], onRoute });

    expect(await ai.prompt("hi")).toBe("from-a");
    expect(b.run).not.toHaveBeenCalled();
    expect(onRoute).toHaveBeenCalledWith({ task: "prompt", backend: "a", kind: "local", skipped: [] });
  });

  it("skips unavailable backends and records why", async () => {
    const onRoute = vi.fn<(e: RouteEvent) => void>();
    const ai = createAI({
      backends: [fake("chrome", { status: "unavailable" }), fake("webllm", { chunks: ["ok"] })],
      onRoute,
    });
    expect(await ai.summarize("text")).toBe("ok");
    expect(onRoute.mock.calls[0]![0].skipped).toEqual([{ backend: "chrome", status: "unavailable" }]);
  });

  it("falls back when a backend throws before producing output", async () => {
    const boom = new Error("quota");
    const onRoute = vi.fn<(e: RouteEvent) => void>();
    const ai = createAI({ backends: [fake("a", { failBefore: boom }), fake("b")], onRoute });
    expect(await ai.rewrite("x")).toBe("from-b");
    expect(onRoute.mock.calls[0]![0].skipped).toEqual([{ backend: "a", error: boom }]);
  });

  it("does not fall back once output has started streaming", async () => {
    const b = fake("b");
    const ai = createAI({ backends: [fake("a", { chunks: ["par"], failAfter: new Error("cut") }), b] });
    const seen: string[] = [];
    await expect(
      (async () => {
        for await (const d of ai.prompt.stream("hi")) seen.push(d);
      })(),
    ).rejects.toThrow("cut");
    expect(seen).toEqual(["par"]);
    expect(b.run).not.toHaveBeenCalled();
  });

  it("streams deltas through .stream()", async () => {
    const ai = createAI({ backends: [fake("a", { chunks: ["he", "llo"] })] });
    const seen: string[] = [];
    for await (const d of ai.prompt.stream("x")) seen.push(d);
    expect(seen).toEqual(["he", "llo"]);
  });

  it("closes the backend when the consumer stops early", async () => {
    let closed = false;
    const backend: Backend = {
      id: "a",
      kind: "local",
      autoDownload: true,
      availability: async () => "available",
      async *run() {
        try {
          yield "1";
          yield "2";
        } finally {
          closed = true;
        }
      },
    };
    const ai = createAI({ backends: [backend] });
    for await (const _ of ai.prompt.stream("x")) break;
    expect(closed).toBe(true);
  });

  it("keeps user callback errors from triggering a fallback", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const b = fake("b");
    const ai = createAI({
      backends: [fake("a"), b],
      onRoute: () => {
        throw new Error("user bug");
      },
    });
    expect(await ai.prompt("x")).toBe("from-a");
    expect(b.run).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("downloads", () => {
  it("does not start a download for backends with autoDownload: false", async () => {
    const heavy = fake("webllm", { status: "downloadable", autoDownload: false });
    const ai = createAI({ backends: [heavy, fake("srv", { kind: "remote" })] });
    expect(await ai.prompt("x")).toBe("from-srv");
    expect(heavy.run).not.toHaveBeenCalled();
  });

  it("uses a downloadable backend when autoDownload is true", async () => {
    const chrome = fake("chrome", { status: "downloadable", autoDownload: true });
    const ai = createAI({ backends: [chrome] });
    expect(await ai.prompt("x")).toBe("from-chrome");
  });

  it("forwards download progress with backend and task", async () => {
    const onProgress = vi.fn();
    const backend: Backend = {
      id: "chrome",
      kind: "local",
      autoDownload: true,
      availability: async () => "downloadable",
      async *run(_r, ctx) {
        ctx.onProgress({ loaded: 0.5 });
        yield "ok";
      },
    };
    const perCall = vi.fn();
    const ai = createAI({ backends: [backend], onProgress });
    await ai.summarize("x", { onProgress: perCall });
    const expected = { backend: "chrome", task: "summarize", loaded: 0.5 };
    expect(onProgress).toHaveBeenCalledWith(expected);
    expect(perCall).toHaveBeenCalledWith(expected);
  });
});

describe("privacy", () => {
  it("localOnly removes remote backends", async () => {
    const ai = createAI({
      backends: [fake("chrome", { status: "unavailable" })],
      server: { handler: async () => "leaked" },
      localOnly: true,
    });
    expect(ai.backends.map((b) => b.id)).toEqual(["chrome"]);
    await expect(ai.prompt("secret")).rejects.toBeInstanceOf(NoBackendError);
  });

  it("appends the server shorthand as the last tier", () => {
    const ai = createAI({ backends: [fake("a"), fake("b")], server: { handler: async () => "x" } });
    expect(ai.backends.map((b) => b.id)).toEqual(["a", "b", "server"]);
  });
});

describe("failure reporting", () => {
  it("throws NoBackendError with every attempt and a warmup hint", async () => {
    const ai = createAI({
      backends: [
        fake("chrome", { status: "unavailable" }),
        fake("webllm", { status: "downloadable", autoDownload: false }),
      ],
    });
    const error = await ai.prompt("x").catch((e) => e);
    expect(error).toBeInstanceOf(NoBackendError);
    expect(error.attempts).toEqual([
      { backend: "chrome", status: "unavailable" },
      { backend: "webllm", status: "downloadable" },
    ]);
    expect(error.message).toContain('ai.warmup("prompt")');
  });

  it("surfaces an empty config clearly", async () => {
    const ai = createAI({ backends: [] });
    await expect(ai.prompt("x")).rejects.toThrow("No AI backend is configured");
  });
});

describe("abort", () => {
  it("rejects immediately for an already-aborted signal", async () => {
    const a = fake("a");
    const ai = createAI({ backends: [a] });
    const controller = new AbortController();
    controller.abort();
    await expect(ai.prompt("x", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(a.run).not.toHaveBeenCalled();
  });

  it("does not fall through to the next backend when aborted mid-flight", async () => {
    const controller = new AbortController();
    const slow: Backend = {
      id: "a",
      kind: "local",
      autoDownload: true,
      availability: async () => "available",
      async *run() {
        controller.abort();
        throw new Error("something unrelated");
      },
    };
    const b = fake("b");
    const ai = createAI({ backends: [slow, b] });
    await expect(ai.prompt("x", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(b.run).not.toHaveBeenCalled();
  });
});

describe("status() and warmup()", () => {
  it("reports availability per backend and task", async () => {
    const ai = createAI({ backends: [fake("a", { status: "downloadable" })] });
    const [report] = await ai.status();
    expect(report).toMatchObject({ id: "a", kind: "local" });
    expect(report!.tasks).toEqual({
      prompt: "downloadable",
      summarize: "downloadable",
      translate: "downloadable",
      rewrite: "downloadable",
    });
  });

  it("warms the first usable local backend", async () => {
    const warmup = vi.fn(async () => {});
    const ai = createAI({
      backends: [fake("chrome", { status: "unavailable", warmup }), fake("webllm", { status: "downloadable", warmup })],
    });
    expect(await ai.warmup("prompt")).toEqual({ backend: "webllm" });
    expect(warmup).toHaveBeenCalledTimes(1);
  });

  it("tries the next local backend if warmup fails", async () => {
    const ai = createAI({
      backends: [
        fake("chrome", { warmup: async () => Promise.reject(new Error("NotAllowedError")) }),
        fake("webllm", { warmup: async () => {} }),
      ],
    });
    expect(await ai.warmup("prompt")).toEqual({ backend: "webllm" });
  });

  it("rethrows the last error when every warmup fails", async () => {
    const ai = createAI({ backends: [fake("chrome", { warmup: async () => Promise.reject(new Error("nope")) })] });
    await expect(ai.warmup("prompt")).rejects.toThrow("nope");
  });

  it("returns null when nothing local can run", async () => {
    const ai = createAI({ backends: [fake("chrome", { status: "unavailable", warmup: async () => {} })] });
    expect(await ai.warmup("prompt")).toBeNull();
  });

  it("honours the backends filter", async () => {
    const chromeWarm = vi.fn(async () => {});
    const llmWarm = vi.fn(async () => {});
    const ai = createAI({
      backends: [fake("chrome", { warmup: chromeWarm }), fake("webllm", { warmup: llmWarm })],
    });
    await ai.warmup("prompt", { backends: ["webllm"] });
    expect(chromeWarm).not.toHaveBeenCalled();
    expect(llmWarm).toHaveBeenCalled();
  });
});

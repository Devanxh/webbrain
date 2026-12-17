import { afterEach, describe, expect, it, vi } from "vitest";
import { chromeBackend, type RunContext, type TaskRequest } from "../src/index.js";

const ctx = (extra: Partial<RunContext> = {}): RunContext => ({ onProgress: () => {}, ...extra });

const stream = (chunks: string[]) =>
  new ReadableStream<string>({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      controller.close();
    },
  });

async function collect(source: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const c of source) out.push(c);
  return out;
}

const summarizeRequest = (options = {}): TaskRequest => ({ task: "summarize", input: "long text", options });

afterEach(() => vi.unstubAllGlobals());

describe("chromeBackend availability", () => {
  it("is unavailable when the browser has no built-in AI", async () => {
    const chrome = chromeBackend();
    for (const task of ["prompt", "summarize", "rewrite"] as const) {
      expect(await chrome.availability({ task, input: "x", options: {} } as TaskRequest)).toBe("unavailable");
    }
    expect(await chrome.availability({ task: "translate", input: "x", options: { from: "en", to: "es" } })).toBe(
      "unavailable",
    );
  });

  it("maps availability values, including legacy ones", async () => {
    const availability = vi.fn();
    vi.stubGlobal("Summarizer", { availability, create: vi.fn() });
    const chrome = chromeBackend();
    for (const [raw, expected] of [
      ["available", "available"],
      ["readily", "available"],
      ["downloadable", "downloadable"],
      ["after-download", "downloadable"],
      ["downloading", "downloading"],
      ["no", "unavailable"],
      ["unavailable", "unavailable"],
    ] as const) {
      availability.mockResolvedValueOnce(raw);
      expect(await chrome.availability(summarizeRequest())).toBe(expected);
    }
  });

  it("treats a throwing availability() as unavailable", async () => {
    vi.stubGlobal("Summarizer", { availability: () => Promise.reject(new Error("x")), create: vi.fn() });
    expect(await chromeBackend().availability(summarizeRequest())).toBe("unavailable");
  });

  it("routes languages the on-device model cannot handle elsewhere", async () => {
    const availability = vi.fn().mockResolvedValue("available");
    vi.stubGlobal("LanguageModel", { availability, create: vi.fn() });
    const status = await chromeBackend().availability({ task: "prompt", input: "x", options: { language: "hi" } });
    expect(status).toBe("unavailable");
    expect(availability).not.toHaveBeenCalled();
  });

  it("declares expected languages to the Prompt API", async () => {
    const availability = vi.fn().mockResolvedValue("available");
    vi.stubGlobal("LanguageModel", { availability, create: vi.fn() });
    await chromeBackend().availability({ task: "prompt", input: "x", options: { language: "es-MX" } });
    expect(availability).toHaveBeenCalledWith({
      expectedInputs: [{ type: "text", languages: ["es"] }],
      expectedOutputs: [{ type: "text", languages: ["es"] }],
    });
  });

  it("asks the Translator about the specific language pair", async () => {
    const availability = vi.fn().mockResolvedValue("downloadable");
    vi.stubGlobal("Translator", { availability, create: vi.fn() });
    const status = await chromeBackend().availability({
      task: "translate",
      input: "x",
      options: { from: "en", to: "hi" },
    });
    expect(status).toBe("downloadable");
    expect(availability).toHaveBeenCalledWith({ sourceLanguage: "en", targetLanguage: "hi" });
  });

  it("can be restricted to certain tasks", async () => {
    vi.stubGlobal("Summarizer", { availability: async () => "available", create: vi.fn() });
    const chrome = chromeBackend({ tasks: ["prompt"] });
    expect(await chrome.availability(summarizeRequest())).toBe("unavailable");
  });
});

describe("chromeBackend.run", () => {
  it("builds a Prompt API session from system + history and destroys it", async () => {
    const destroy = vi.fn();
    const promptStreaming = vi.fn(() => stream(["Hel", "lo"]));
    const create = vi.fn(async () => ({ promptStreaming, destroy }));
    vi.stubGlobal("LanguageModel", { availability: async () => "available", create });

    const out = await collect(
      chromeBackend().run(
        {
          task: "prompt",
          input: [
            { role: "system", content: "Be brief." },
            { role: "user", content: "Hi" },
            { role: "assistant", content: "Hello!" },
            { role: "user", content: "Who are you?" },
          ],
          options: { system: "You are Bob." },
        },
        ctx(),
      ),
    );

    expect(out).toEqual(["Hel", "lo"]);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        initialPrompts: [
          { role: "system", content: "You are Bob.\n\nBe brief." },
          { role: "user", content: "Hi" },
          { role: "assistant", content: "Hello!" },
        ],
      }),
    );
    expect(promptStreaming).toHaveBeenCalledWith("Who are you?", expect.anything());
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects a conversation that does not end with a user message", async () => {
    vi.stubGlobal("LanguageModel", { availability: async () => "available", create: vi.fn() });
    await expect(
      collect(
        chromeBackend().run({ task: "prompt", input: [{ role: "assistant", content: "hi" }], options: {} }, ctx()),
      ),
    ).rejects.toThrow('role "user"');
  });

  it("normalizes cumulative streams into deltas", async () => {
    const create = vi.fn(async () => ({ summarizeStreaming: () => stream(["The", "The cat", "The cat sat"]) }));
    vi.stubGlobal("Summarizer", { availability: async () => "available", create });
    expect(await collect(chromeBackend().run(summarizeRequest(), ctx()))).toEqual(["The", " cat", " sat"]);
  });

  it("reuses Summarizer instances per option set", async () => {
    const create = vi.fn(async () => ({ summarizeStreaming: () => stream(["ok"]) }));
    vi.stubGlobal("Summarizer", { availability: async () => "available", create });
    const chrome = chromeBackend();

    await collect(chrome.run(summarizeRequest({ type: "tldr" }), ctx()));
    await collect(chrome.run(summarizeRequest({ type: "tldr" }), ctx()));
    expect(create).toHaveBeenCalledTimes(1);

    await collect(chrome.run(summarizeRequest({ type: "headline" }), ctx()));
    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ type: "headline", outputLanguage: "en" }));
  });

  it("passes per-call context to summarize without forcing a new instance", async () => {
    const summarizeStreaming = vi.fn(() => stream(["ok"]));
    vi.stubGlobal("Summarizer", {
      availability: async () => "available",
      create: vi.fn(async () => ({ summarizeStreaming })),
    });
    await collect(chromeBackend().run(summarizeRequest({ context: "an email" }), ctx()));
    expect(summarizeStreaming).toHaveBeenCalledWith("long text", expect.objectContaining({ context: "an email" }));
  });

  it("forgets an instance whose creation failed so the next call can retry", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("NotAllowedError"))
      .mockResolvedValue({ summarizeStreaming: () => stream(["ok"]) });
    vi.stubGlobal("Summarizer", { availability: async () => "available", create });
    const chrome = chromeBackend();
    await expect(collect(chrome.run(summarizeRequest(), ctx()))).rejects.toThrow("NotAllowedError");
    await new Promise((r) => setTimeout(r)); // let the cache cleanup microtask run
    expect(await collect(chrome.run(summarizeRequest(), ctx()))).toEqual(["ok"]);
  });

  it("reports model download progress through the monitor", async () => {
    const create = vi.fn(async (options: { monitor: (m: unknown) => void }) => {
      options.monitor({ addEventListener: (_: string, cb: (e: { loaded: number }) => void) => cb({ loaded: 0.25 }) });
      return { translateStreaming: () => stream(["hola"]) };
    });
    vi.stubGlobal("Translator", { availability: async () => "downloadable", create });
    const onProgress = vi.fn();
    const out = await collect(
      chromeBackend().run(
        { task: "translate", input: "hello", options: { from: "en", to: "es" } },
        ctx({ onProgress }),
      ),
    );
    expect(out).toEqual(["hola"]);
    expect(onProgress).toHaveBeenCalledWith({ loaded: 0.25 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ sourceLanguage: "en", targetLanguage: "es" }));
  });

  it("stops reading when aborted", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const endless = new ReadableStream<string>({
      pull: async (c) => {
        await new Promise((r) => setTimeout(r, 5));
        c.enqueue("x");
      },
      cancel: () => {
        cancelled = true;
      },
    });
    vi.stubGlobal("Rewriter", {
      availability: async () => "available",
      create: async () => ({ rewriteStreaming: () => endless }),
    });
    const seen: string[] = [];
    for await (const d of chromeBackend().run(
      { task: "rewrite", input: "x", options: {} },
      ctx({ signal: controller.signal }),
    )) {
      seen.push(d);
      if (seen.length === 2) controller.abort();
    }
    expect(cancelled).toBe(true);
    expect(seen.length).toBeLessThan(10);
  });
});

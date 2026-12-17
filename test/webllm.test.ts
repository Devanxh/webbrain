import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskRequest } from "../src/index.js";

const mocks = vi.hoisted(() => ({
  hasModelInCache: vi.fn(),
  CreateMLCEngine: vi.fn(),
  CreateWebWorkerMLCEngine: vi.fn(),
}));
vi.mock("@mlc-ai/web-llm", () => mocks);

import { DEFAULT_WEBLLM_MODEL, webllmBackend } from "../src/backends/webllm.js";

const request: TaskRequest = { task: "prompt", input: "Hi", options: { system: "Be brief." } };
const ctx = (extra = {}) => ({ onProgress: vi.fn(), ...extra });

async function collect(source: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const c of source) out.push(c);
  return out;
}

function fakeEngine(deltas: string[] = ["Hel", "lo"]) {
  const create = vi.fn(async () =>
    (async function* () {
      for (const content of deltas) yield { choices: [{ delta: { content } }] };
      yield { choices: [{ delta: {} }] }; // final chunk without content
    })(),
  );
  return { chat: { completions: { create } }, interruptGenerate: vi.fn(), create };
}

const withGPU = () => vi.stubGlobal("navigator", { gpu: { requestAdapter: async () => ({}) } });

beforeEach(() => {
  mocks.hasModelInCache.mockReset();
  mocks.CreateMLCEngine.mockReset();
  mocks.CreateWebWorkerMLCEngine.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("webllmBackend availability", () => {
  it("does not download by default", () => {
    expect(webllmBackend().autoDownload).toBe(false);
    expect(webllmBackend({ autoDownload: true }).autoDownload).toBe(true);
  });

  it("is unavailable without WebGPU", async () => {
    vi.stubGlobal("navigator", {});
    expect(await webllmBackend().availability(request)).toBe("unavailable");
  });

  it("is unavailable when WebGPU has no adapter", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: async () => null } });
    expect(await webllmBackend().availability(request)).toBe("unavailable");
  });

  it("reports downloadable vs available from the model cache", async () => {
    withGPU();
    mocks.hasModelInCache.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const backend = webllmBackend();
    expect(await backend.availability(request)).toBe("downloadable");
    expect(await backend.availability(request)).toBe("available");
    expect(mocks.hasModelInCache).toHaveBeenCalledWith(DEFAULT_WEBLLM_MODEL, undefined);
  });

  it("is unavailable if the cache check throws (e.g. web-llm not installed)", async () => {
    withGPU();
    mocks.hasModelInCache.mockRejectedValue(new Error("boom"));
    expect(await webllmBackend().availability(request)).toBe("unavailable");
  });

  it("reports downloading while the engine loads, then available", async () => {
    withGPU();
    let finish!: (engine: ReturnType<typeof fakeEngine>) => void;
    mocks.CreateMLCEngine.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const backend = webllmBackend();

    const warming = backend.warmup!(request, ctx());
    await new Promise((r) => setTimeout(r));
    expect(await backend.availability(request)).toBe("downloading");

    finish(fakeEngine());
    await warming;
    expect(await backend.availability(request)).toBe("available");
  });
});

describe("webllmBackend.run", () => {
  it("streams content deltas and sends chat messages", async () => {
    const engine = fakeEngine();
    mocks.CreateMLCEngine.mockResolvedValue(engine);
    const out = await collect(webllmBackend({ model: "m1" }).run(request, ctx()));

    expect(out).toEqual(["Hel", "lo"]);
    expect(mocks.CreateMLCEngine).toHaveBeenCalledWith(
      "m1",
      expect.objectContaining({ initProgressCallback: expect.any(Function) }),
    );
    expect(engine.create).toHaveBeenCalledWith(
      expect.objectContaining({
        stream: true,
        messages: [
          { role: "system", content: "Be brief." },
          { role: "user", content: "Hi" },
        ],
      }),
    );
  });

  it("creates the engine once and reuses it", async () => {
    mocks.CreateMLCEngine.mockResolvedValue(fakeEngine());
    const backend = webllmBackend();
    await collect(backend.run(request, ctx()));
    await collect(backend.run(request, ctx()));
    expect(mocks.CreateMLCEngine).toHaveBeenCalledTimes(1);
  });

  it("retries engine creation after a failed load", async () => {
    mocks.CreateMLCEngine.mockRejectedValueOnce(new Error("OOM")).mockResolvedValue(fakeEngine());
    const backend = webllmBackend();
    await expect(collect(backend.run(request, ctx()))).rejects.toThrow("OOM");
    await new Promise((r) => setTimeout(r));
    expect(await collect(backend.run(request, ctx()))).toEqual(["Hel", "lo"]);
  });

  it("forwards load progress", async () => {
    mocks.CreateMLCEngine.mockImplementation(async (_model, config) => {
      config.initProgressCallback({ progress: 0.4, text: "Fetching params" });
      return fakeEngine();
    });
    const c = ctx();
    await collect(webllmBackend().run(request, c));
    expect(c.onProgress).toHaveBeenCalledWith({ loaded: 0.4, text: "Fetching params" });
  });

  it("maps temperature, maxTokens and responseConstraint", async () => {
    const engine = fakeEngine(["{}"]);
    mocks.CreateMLCEngine.mockResolvedValue(engine);
    const schema = { type: "object" };
    await collect(
      webllmBackend().run(
        { task: "prompt", input: "x", options: { temperature: 0.2, maxTokens: 64, responseConstraint: schema } },
        ctx(),
      ),
    );
    expect(engine.create).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0.2,
        max_tokens: 64,
        response_format: { type: "json_object", schema: JSON.stringify(schema) },
      }),
    );
  });

  it("turns summarize into a chat prompt", async () => {
    const engine = fakeEngine(["ok"]);
    mocks.CreateMLCEngine.mockResolvedValue(engine);
    await collect(webllmBackend().run({ task: "summarize", input: "long text", options: { type: "tldr" } }, ctx()));
    const sent = (engine.create.mock.calls[0] as unknown as [{ messages: { content: string }[] }])[0].messages;
    expect(sent[0]!.content).toContain("TL;DR");
    expect(sent[1]!.content).toContain("long text");
  });

  it("interrupts generation when aborted", async () => {
    const engine = fakeEngine();
    mocks.CreateMLCEngine.mockResolvedValue(engine);
    const controller = new AbortController();
    const iterator = webllmBackend()
      .run(request, ctx({ signal: controller.signal }))
      [Symbol.asyncIterator]();
    await iterator.next();
    controller.abort();
    expect(engine.interruptGenerate).toHaveBeenCalled();
    await iterator.return?.();
  });

  it("uses a Web Worker engine when a worker is provided", async () => {
    const engine = fakeEngine();
    mocks.CreateWebWorkerMLCEngine.mockResolvedValue(engine);
    const worker = {} as Worker;
    const backend = webllmBackend({ worker: () => worker });
    expect(await collect(backend.run(request, ctx()))).toEqual(["Hel", "lo"]);
    expect(mocks.CreateWebWorkerMLCEngine).toHaveBeenCalledWith(worker, DEFAULT_WEBLLM_MODEL, expect.anything());
    expect(mocks.CreateMLCEngine).not.toHaveBeenCalled();
  });
});

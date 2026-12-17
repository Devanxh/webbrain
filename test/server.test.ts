import { describe, expect, it, vi } from "vitest";
import { serverBackend, type TaskRequest } from "../src/index.js";

const request: TaskRequest = { task: "prompt", input: "Hi", options: { system: "Be nice." } };
const ctx = { onProgress: () => {} };

async function collect(source: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const c of source) out.push(c);
  return out;
}

const sse = (lines: string[], status = 200) =>
  new Response(lines.join("\n") + "\n", { status, headers: { "content-type": "text/event-stream" } });

const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n`;

describe("serverBackend (OpenAI-compatible)", () => {
  it("streams deltas, stops at [DONE], and sends auth + body", async () => {
    const fetch = vi.fn(async () => sse([delta("Hel"), delta("lo"), "data: [DONE]\n", delta("ignored")]));
    const backend = serverBackend({
      url: "/api/ai",
      model: "gpt-x",
      apiKey: "sk-test",
      headers: { "x-app": "demo" },
      body: { user: "u1" },
      fetch: fetch as unknown as typeof globalThis.fetch,
    });

    expect(await collect(backend.run(request, ctx))).toEqual(["Hel", "lo"]);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/ai");
    expect(init.headers).toMatchObject({ authorization: "Bearer sk-test", "x-app": "demo" });
    expect(JSON.parse(init.body as string)).toEqual({
      model: "gpt-x",
      messages: [
        { role: "system", content: "Be nice." },
        { role: "user", content: "Hi" },
      ],
      stream: true,
      user: "u1",
    });
  });

  it("wraps translate/summarize/rewrite into task prompts", async () => {
    const fetch = vi.fn(async () => sse([delta("hola"), "data: [DONE]"]));
    const backend = serverBackend({ url: "/ai", fetch: fetch as unknown as typeof globalThis.fetch });
    await collect(backend.run({ task: "translate", input: "hello", options: { from: "en", to: "es" } }, ctx));
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.messages[0].content).toContain("from English to Spanish");
    expect(body.messages[1].content).toContain("hello");
  });

  it("falls back to plain JSON when the server ignores streaming", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "whole answer" } }] }), {
          headers: { "content-type": "application/json" },
        }),
    );
    const backend = serverBackend({ url: "/ai", fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await collect(backend.run(request, ctx))).toEqual(["whole answer"]);
  });

  it("throws with status and detail for non-2xx responses", async () => {
    const fetch = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const backend = serverBackend({ url: "/ai", fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(collect(backend.run(request, ctx))).rejects.toThrow("Server responded 429: rate limited");
  });

  it("ignores keep-alive payloads that are not JSON", async () => {
    const fetch = vi.fn(async () => sse(["data: ping", delta("ok"), "data: [DONE]"]));
    const backend = serverBackend({ url: "/ai", fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await collect(backend.run(request, ctx))).toEqual(["ok"]);
  });
});

describe("serverBackend (handler)", () => {
  it("accepts a promise of the full answer", async () => {
    const backend = serverBackend({ handler: async ({ messages }) => `got ${messages.length} messages` });
    expect(await collect(backend.run(request, ctx))).toEqual(["got 2 messages"]);
  });

  it("accepts an async iterable of deltas", async () => {
    const backend = serverBackend({
      handler: async function* () {
        yield "a";
        yield "b";
      } as never,
    });
    expect(await collect(backend.run(request, ctx))).toEqual(["a", "b"]);
  });

  it("requires url or handler", () => {
    expect(() => serverBackend({})).toThrow("url");
  });
});

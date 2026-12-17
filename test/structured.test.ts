import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chromeBackend,
  createAI,
  serverBackend,
  StructuredOutputError,
  type Backend,
  type TaskRequest,
} from "../src/index.js";
import { parseJSON, schemaName } from "../src/json.js";
import { toChatMessages } from "../src/prompts.js";

const schema = {
  title: "Contact card",
  type: "object",
  properties: { name: { type: "string" }, age: { type: "number" } },
  required: ["name"],
};

const ctx = { onProgress: () => {} };
async function collect(source: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const c of source) out.push(c);
  return out;
}

function answering(...chunks: string[]): Backend & { run: ReturnType<typeof vi.fn> } {
  return {
    id: "fake",
    kind: "local",
    autoDownload: true,
    availability: async () => "available",
    run: vi.fn(async function* () {
      yield* chunks;
    }),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("parseJSON / schemaName", () => {
  it("parses plain JSON", () => {
    expect(parseJSON(' {"a":1}\n')).toEqual({ a: 1 });
  });

  it("unwraps a code fence that servers add when response_format is ignored", () => {
    expect(parseJSON('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJSON("```\n[1,2]\n```")).toEqual([1, 2]);
  });

  it("throws StructuredOutputError carrying the raw text", () => {
    const error = (() => {
      try {
        parseJSON('Sure! {"a":');
      } catch (e) {
        return e as StructuredOutputError;
      }
    })();
    expect(error).toBeInstanceOf(StructuredOutputError);
    expect(error!.text).toBe('Sure! {"a":');
  });

  it("derives an API-safe schema name from the title", () => {
    expect(schemaName(schema)).toBe("Contact_card");
    expect(schemaName({ type: "object" })).toBe("response");
    expect(schemaName({ title: "!!!" })).toBe("response");
    expect(schemaName({ title: "x".repeat(100) })).toHaveLength(64);
  });
});

describe("ai.json()", () => {
  it("sends the schema as responseConstraint and returns the parsed value", async () => {
    const backend = answering('{"name":', '"Ada","age":36}');
    const ai = createAI({ backends: [backend] });

    const value = await ai.json<{ name: string; age: number }>("Ada is 36", schema, { system: "Extract." });

    expect(value).toEqual({ name: "Ada", age: 36 });
    const request = backend.run.mock.calls[0]![0] as TaskRequest;
    expect(request).toMatchObject({
      task: "prompt",
      input: "Ada is 36",
      options: { system: "Extract.", responseConstraint: schema },
    });
  });

  it("runs the validator and returns what it returns", async () => {
    const ai = createAI({ backends: [answering('{"name":"Ada"}')] });
    const out = await ai.json("x", schema, { validate: (v) => (v as { name: string }).name.toUpperCase() });
    expect(out).toBe("ADA");
  });

  it("wraps validator failures in StructuredOutputError with the raw text", async () => {
    const ai = createAI({ backends: [answering('{"nope":1}')] });
    const error = await ai
      .json("x", schema, {
        validate: () => {
          throw new Error("name is required");
        },
      })
      .catch((e) => e);
    expect(error).toBeInstanceOf(StructuredOutputError);
    expect(error.text).toBe('{"nope":1}');
    expect(error.cause).toMatchObject({ message: "name is required" });
  });

  it("rejects non-JSON answers", async () => {
    const ai = createAI({ backends: [answering("I cannot do that")] });
    await expect(ai.json("x", schema)).rejects.toBeInstanceOf(StructuredOutputError);
  });

  it("falls back across tiers like any prompt", async () => {
    const unavailable: Backend = { ...answering(), id: "chrome", availability: async () => "unavailable" };
    const ai = createAI({ backends: [unavailable, answering('{"name":"Ada"}')] });
    expect(await ai.json("x", schema)).toEqual({ name: "Ada" });
  });

  it("strips a top-level $schema (as emitted by z.toJSONSchema) before it reaches any tier", async () => {
    const backend = answering('{"name":"Ada"}');
    const ai = createAI({ backends: [backend] });
    const withMeta = { $schema: "https://json-schema.org/draft/2020-12/schema", ...schema };

    await ai.json("x", withMeta);
    await ai.prompt("x", { responseConstraint: withMeta });

    for (const [request] of backend.run.mock.calls as [TaskRequest][]) {
      if (request.task !== "prompt") throw new Error("unexpected task");
      expect(request.options.responseConstraint).toEqual(schema);
    }
    expect(withMeta).toHaveProperty("$schema"); // the caller's object is not mutated
  });

  it("passes plain prompt() a responseConstraint too (raw JSON text)", async () => {
    const backend = answering('{"name":"Ada"}');
    const ai = createAI({ backends: [backend] });
    expect(await ai.prompt("x", { responseConstraint: schema })).toBe('{"name":"Ada"}');
  });
});

describe("per-tier mapping", () => {
  it("Chrome: forwards responseConstraint to promptStreaming", async () => {
    const promptStreaming = vi.fn(
      () => new ReadableStream<string>({ start: (c) => (c.enqueue('{"name":"Ada"}'), c.close()) }),
    );
    vi.stubGlobal("LanguageModel", {
      availability: async () => "available",
      create: async () => ({ promptStreaming, destroy: () => {} }),
    });
    await collect(chromeBackend().run({ task: "prompt", input: "x", options: { responseConstraint: schema } }, ctx));
    expect(promptStreaming).toHaveBeenCalledWith("x", expect.objectContaining({ responseConstraint: schema }));
  });

  it("Chrome: omits responseConstraint when not asked for", async () => {
    const promptStreaming = vi.fn(
      (_input: string, _options?: object) => new ReadableStream<string>({ start: (c) => (c.enqueue("hi"), c.close()) }),
    );
    vi.stubGlobal("LanguageModel", {
      availability: async () => "available",
      create: async () => ({ promptStreaming, destroy: () => {} }),
    });
    await collect(chromeBackend().run({ task: "prompt", input: "x", options: {} }, ctx));
    expect(promptStreaming.mock.calls[0]![1]).not.toHaveProperty("responseConstraint");
  });

  it("chat tiers get a schema hint appended to the system prompt", () => {
    const messages = toChatMessages({
      task: "prompt",
      input: "Ada is 36",
      options: { system: "Extract.", responseConstraint: schema },
    });
    expect(messages[0]!.role).toBe("system");
    expect(messages[0]!.content).toContain("Extract.");
    expect(messages[0]!.content).toContain("conforms to this JSON Schema");
    expect(messages[0]!.content).toContain(JSON.stringify(schema));
  });

  it("chat tiers add a system message even when only a schema is given", () => {
    const messages = toChatMessages({ task: "prompt", input: "x", options: { responseConstraint: schema } });
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
  });

  describe("server response_format", () => {
    const run = async (structuredOutput?: "json_schema" | "json_object" | "off") => {
      const fetch = vi.fn(
        async () =>
          new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: [DONE]\n', {
            headers: { "content-type": "text/event-stream" },
          }),
      );
      const backend = serverBackend({
        url: "/ai",
        structuredOutput,
        fetch: fetch as unknown as typeof globalThis.fetch,
      });
      await collect(backend.run({ task: "prompt", input: "x", options: { responseConstraint: schema } }, ctx));
      return JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    };

    it("defaults to OpenAI json_schema", async () => {
      expect((await run()).response_format).toEqual({
        type: "json_schema",
        json_schema: { name: "Contact_card", schema },
      });
    });

    it("supports plain json_object mode", async () => {
      expect((await run("json_object")).response_format).toEqual({ type: "json_object" });
    });

    it("can rely on the prompt alone", async () => {
      const body = await run("off");
      expect(body).not.toHaveProperty("response_format");
      expect(body.messages[0].content).toContain("JSON Schema");
    });

    it("sends no response_format for ordinary prompts", async () => {
      const fetch = vi.fn(
        async () => new Response("data: [DONE]\n", { headers: { "content-type": "text/event-stream" } }),
      );
      const backend = serverBackend({ url: "/ai", fetch: fetch as unknown as typeof globalThis.fetch });
      await collect(backend.run({ task: "prompt", input: "x", options: {} }, ctx));
      const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body).not.toHaveProperty("response_format");
    });
  });
});

import { WebBrainError } from "../errors.js";
import { schemaName } from "../json.js";
import { toChatMessages } from "../prompts.js";
import { sseData } from "../stream.js";
import type { Backend, Message, TaskRequest } from "../types.js";

export interface ServerBackendOptions {
  /**
   * Endpoint that speaks the OpenAI chat-completions protocol
   * (OpenAI, OpenRouter, Ollama, LM Studio, vLLM, Vercel AI Gateway, or your own proxy).
   * Prefer a same-origin proxy route so API keys never ship to the browser.
   */
  url?: string;
  /** Sent as `Authorization: Bearer ...`. Avoid in browser code; use a proxy instead. */
  apiKey?: string;
  /** Model name sent in the request body. */
  model?: string;
  headers?: Record<string, string>;
  /** Extra fields merged into the request body (`temperature`, `user`, ...). */
  body?: Record<string, unknown>;
  /**
   * How `responseConstraint` is sent. `"json_schema"` is the OpenAI format
   * (also OpenRouter, Ollama, vLLM, ...). Use `"json_object"` for providers that only
   * know plain JSON mode, or `"off"` to rely on the prompt alone.
   * @default "json_schema"
   */
  structuredOutput?: "json_schema" | "json_object" | "off";
  /** Inject a custom fetch (testing, auth wrappers). @default globalThis.fetch */
  fetch?: typeof fetch;
  /**
   * Full control: return the answer (or stream of text deltas) yourself.
   * Replaces `url`. Receives the normalized request and its chat-message form.
   */
  handler?: (call: {
    request: TaskRequest;
    messages: Message[];
    signal?: AbortSignal;
  }) => Promise<string> | AsyncIterable<string>;
}

export function serverBackend(options: ServerBackendOptions): Backend {
  if (!options.url && !options.handler) {
    throw new WebBrainError("serverBackend() needs either `url` or `handler`.");
  }

  return {
    id: "server",
    kind: "remote",
    autoDownload: true,

    async availability() {
      const online = (globalThis.navigator as Navigator | undefined)?.onLine;
      return online === false ? "unavailable" : "available";
    },

    async *run(request, ctx) {
      const messages = toChatMessages(request);

      if (options.handler) {
        const result = options.handler({ request, messages, signal: ctx.signal });
        if (typeof (result as Promise<string>).then === "function") {
          yield await (result as Promise<string>);
        } else {
          yield* result as AsyncIterable<string>;
        }
        return;
      }

      const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
      const temperature = request.task === "prompt" ? request.options.temperature : undefined;
      const maxTokens = request.task === "prompt" ? request.options.maxTokens : undefined;
      const schema = request.task === "prompt" ? request.options.responseConstraint : undefined;
      const mode = options.structuredOutput ?? "json_schema";
      const responseFormat =
        schema && mode !== "off"
          ? mode === "json_object"
            ? { type: "json_object" }
            : { type: "json_schema", json_schema: { name: schemaName(schema), schema } }
          : undefined;
      const response = await doFetch(options.url!, {
        method: "POST",
        signal: ctx.signal,
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          ...(options.apiKey && { authorization: `Bearer ${options.apiKey}` }),
          ...options.headers,
        },
        body: JSON.stringify({
          ...(options.model && { model: options.model }),
          messages,
          stream: true,
          ...(temperature !== undefined && { temperature }),
          ...(maxTokens !== undefined && { max_tokens: maxTokens }),
          ...(responseFormat && { response_format: responseFormat }),
          ...options.body,
        }),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new WebBrainError(`Server responded ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
      }
      if (!response.body) throw new WebBrainError("Server response had no body.");

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/event-stream")) {
        // Server ignored `stream: true` and sent a plain JSON completion.
        const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
        const text = json.choices?.[0]?.message?.content;
        if (text) yield text;
        return;
      }

      for await (const data of sseData(response.body, ctx.signal)) {
        if (data === "[DONE]") return;
        let chunk: { choices?: { delta?: { content?: string | null } }[] };
        try {
          chunk = JSON.parse(data);
        } catch {
          continue; // keep-alive / comment payloads
        }
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      }
    },
  };
}

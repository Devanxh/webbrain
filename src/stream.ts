/**
 * Chrome's docs don't say whether streaming chunks are deltas or the full text
 * so far. Detect it once, on the second chunk, and always emit deltas.
 */
export async function* toDeltas(source: AsyncIterable<string>): AsyncGenerator<string> {
  let first: string | undefined;
  let cumulative: boolean | undefined;
  let previous = "";
  for await (const chunk of source) {
    if (chunk === "") continue;
    if (first === undefined) {
      first = chunk;
      previous = chunk;
      yield chunk;
      continue;
    }
    cumulative ??= chunk.length > first.length && chunk.startsWith(first);
    if (cumulative) {
      yield chunk.slice(previous.length);
      previous = chunk;
    } else {
      yield chunk;
    }
  }
}

/** Adapts a `ReadableStream<string>` to an async generator that honours an abort signal. */
export async function* readStream(stream: ReadableStream<string>, signal?: AbortSignal): AsyncGenerator<string> {
  const reader = stream.getReader();
  const onAbort = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    // Stops generation if the consumer bailed out early. No-op if already done.
    await reader.cancel().catch(() => {});
  }
}

/** Parses a Server-Sent-Events body into its `data:` payloads. */
export async function* sseData(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<string> {
  const reader = body.getReader();
  const onAbort = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        if (line.startsWith("data:")) yield line.slice(5).trimStart();
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith("data:")) yield tail.slice(5).trimStart();
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await reader.cancel().catch(() => {});
  }
}

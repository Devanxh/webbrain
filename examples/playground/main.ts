import { createAI, chromeBackend, NoBackendError, StructuredOutputError, type AI, type Backend } from "webbrain";
import { webllmBackend } from "webbrain/webllm";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const EXTRACT_SCHEMA = {
  title: "Summary card",
  type: "object",
  properties: {
    title: { type: "string" },
    keyTerms: { type: "array", items: { type: "string" } },
    sentiment: { enum: ["positive", "neutral", "negative"] },
  },
  required: ["title", "keyTerms", "sentiment"],
  additionalProperties: false,
};

let ai: AI;
let controller: AbortController | undefined;

function build() {
  const backends: Backend[] = [chromeBackend()];
  if ($<HTMLInputElement>("webllm").checked) backends.push(webllmBackend());
  const url = $<HTMLInputElement>("server").value.trim();
  ai = createAI({
    backends,
    server: url ? { url, model: $<HTMLInputElement>("model").value.trim() || undefined } : undefined,
    localOnly: $<HTMLInputElement>("local").checked,
    onProgress: ({ backend, loaded, text }) => {
      $("progress").classList.remove("hide");
      ($("progress") as HTMLProgressElement).value = loaded;
      $("progress-text").textContent = `${backend}: ${Math.round(loaded * 100)}% ${text ?? ""}`;
    },
  });
}

async function refresh() {
  build();
  const rows = await ai.status();
  const tasks = ["prompt", "summarize", "rewrite", "translate"] as const;
  $("status").innerHTML =
    `<tr><th>tier</th>${tasks.map((t) => `<th>${t}</th>`).join("")}</tr>` +
    rows
      .map(
        (r) =>
          `<tr><td><b>${r.id}</b> <small>(${r.kind})</small></td>${tasks.map((t) => `<td class="${r.tasks[t]}">${r.tasks[t]}</td>`).join("")}</tr>`,
      )
      .join("");
}

$("refresh").onclick = refresh;
for (const id of ["webllm", "local", "server", "model"]) $(id).addEventListener("change", refresh);

$("warm").onclick = async () => {
  const button = $<HTMLButtonElement>("warm");
  button.disabled = true;
  try {
    const result = await ai.warmup($<HTMLSelectElement>("task").value as "prompt");
    $("progress-text").textContent = result ? `Ready: ${result.backend}` : "No local backend can run here.";
  } catch (e) {
    $("progress-text").textContent = String(e);
  } finally {
    button.disabled = false;
    $("progress").classList.add("hide");
    refresh();
  }
};

$("run").onclick = async () => {
  controller = new AbortController();
  const out = $("out");
  const badge = $("badge");
  out.textContent = "";
  badge.className = "hide";
  $<HTMLButtonElement>("stop").disabled = false;
  const task = $<HTMLSelectElement>("task").value;
  const text = $<HTMLTextAreaElement>("input").value;
  const common = {
    signal: controller.signal,
    onRoute: (e: { backend: string; kind: string }) => {
      badge.textContent = `${e.backend} · ${e.kind === "local" ? "on-device" : "server"}`;
      badge.className = e.kind;
    },
  };
  try {
    if (task === "extract") {
      const card = await ai.json(text, EXTRACT_SCHEMA, {
        ...common,
        system: "Extract the requested fields from the text.",
      });
      out.textContent = JSON.stringify(card, null, 2);
      return;
    }
    const stream =
      task === "prompt"
        ? ai.prompt.stream(text, common)
        : task === "summarize"
          ? ai.summarize.stream(text, { ...common, type: "tldr" })
          : task === "rewrite"
            ? ai.rewrite.stream(text, { ...common, tone: "more-casual" })
            : ai.translate.stream(text, { ...common, from: "en", to: $<HTMLInputElement>("to").value || "es" });
    for await (const delta of stream) out.textContent += delta;
  } catch (e) {
    const raw = e instanceof StructuredOutputError ? `\n\nRaw answer: ${e.text}` : "";
    out.textContent +=
      e instanceof NoBackendError ? `\n\n${e.message}` : `\n\n[${(e as Error).name}] ${(e as Error).message}${raw}`;
  } finally {
    $<HTMLButtonElement>("stop").disabled = true;
    refresh();
  }
};
$("stop").onclick = () => controller?.abort();

refresh();

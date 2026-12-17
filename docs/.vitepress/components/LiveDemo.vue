<script setup lang="ts">
import { onMounted, ref } from "vue";

const tiers = ref<{ id: string; kind: string; tasks: Record<string, string> }[]>([]);
const task = ref<"summarize" | "prompt" | "rewrite">("summarize");
const input = ref(
  "Isolated Web Apps are signed, bundled web apps with a strict CSP that run in their own origin. They can use powerful APIs like Direct Sockets while keeping the integrity guarantees of a packaged app.",
);
const output = ref("");
const route = ref("");
const error = ref("");
const busy = ref(false);
const warming = ref(false);
const progress = ref(0);
const loaded = ref(false);
let ai: import("webbrain").AI | undefined;
let controller: AbortController | undefined;

async function refresh() {
  tiers.value = (await ai?.status()) ?? [];
}

onMounted(async () => {
  const { createAI, chromeBackend } = await import("webbrain");
  // Chrome tier only, and localOnly: this demo never makes a network request.
  ai = createAI({
    backends: [chromeBackend()],
    localOnly: true,
    onProgress: (p) => (progress.value = p.loaded),
  });
  await refresh();
  loaded.value = true;
});

async function enable() {
  warming.value = true;
  error.value = "";
  try {
    await ai?.warmup(task.value);
  } catch (e) {
    error.value = String(e);
  } finally {
    warming.value = false;
    await refresh();
  }
}

async function run() {
  if (!ai) return;
  controller = new AbortController();
  busy.value = true;
  output.value = "";
  route.value = "";
  error.value = "";
  try {
    const options = { signal: controller.signal, onRoute: (e: { backend: string }) => (route.value = e.backend) };
    const stream =
      task.value === "prompt"
        ? ai.prompt.stream(input.value, options)
        : task.value === "rewrite"
          ? ai.rewrite.stream(input.value, { ...options, tone: "more-casual" })
          : ai.summarize.stream(input.value, { ...options, type: "tldr" });
    for await (const delta of stream) output.value += delta;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
    await refresh();
  }
}
</script>

<template>
  <ClientOnly>
    <div class="demo">
      <p v-if="!loaded">Probing this browser…</p>
      <template v-else>
        <table>
          <thead>
            <tr>
              <th>Tier</th>
              <th>prompt</th>
              <th>summarize</th>
              <th>rewrite</th>
              <th>translate</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in tiers" :key="t.id">
              <td>
                <b>{{ t.id }}</b> <small>({{ t.kind }})</small>
              </td>
              <td v-for="k in ['prompt', 'summarize', 'rewrite', 'translate']" :key="k" :class="t.tasks[k]">
                {{ t.tasks[k] }}
              </td>
            </tr>
          </tbody>
        </table>
        <p class="hint">
          Not <code>available</code>? This browser has no on-device model for the task. See
          <a href="./guide/browser-support">Browser support</a>.
        </p>

        <div class="row">
          <select v-model="task">
            <option value="summarize">summarize</option>
            <option value="prompt">prompt</option>
            <option value="rewrite">rewrite</option>
          </select>
          <button :disabled="warming" @click="enable">
            {{ warming ? `Downloading ${Math.round(progress * 100)}%` : "Enable on-device AI" }}
          </button>
        </div>
        <textarea v-model="input" rows="5" />
        <div class="row">
          <button class="primary" :disabled="busy" @click="run">Run</button>
          <button :disabled="!busy" @click="controller?.abort()">Stop</button>
          <span v-if="route" class="badge">answered by {{ route }} · on-device</span>
        </div>
        <pre v-if="output" class="out">{{ output }}</pre>
        <p v-if="error" class="err">{{ error }}</p>
      </template>
    </div>
  </ClientOnly>
</template>

<style scoped>
.demo {
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  padding: 1rem;
  margin: 1rem 0;
}
table {
  width: 100%;
  font-size: 0.85rem;
}
td.available {
  color: var(--vp-c-green-1);
}
td.unavailable {
  opacity: 0.5;
}
td.downloadable,
td.downloading {
  color: var(--vp-c-yellow-1);
}
.row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin: 0.5rem 0;
}
textarea,
select {
  width: 100%;
  padding: 0.5rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: inherit;
  font: inherit;
}
select {
  width: auto;
}
button {
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  cursor: pointer;
}
button.primary {
  background: var(--vp-c-brand-1);
  color: #fff;
  border-color: var(--vp-c-brand-1);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.out {
  white-space: pre-wrap;
  padding: 0.75rem;
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
}
.badge {
  font-size: 0.8rem;
  padding: 0.1rem 0.5rem;
  border: 1px solid var(--vp-c-green-1);
  border-radius: 999px;
  color: var(--vp-c-green-1);
}
.err {
  color: var(--vp-c-danger-1);
  white-space: pre-wrap;
}
.hint {
  font-size: 0.85rem;
  opacity: 0.8;
}
</style>

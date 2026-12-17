import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const src = (p: string) => fileURLToPath(new URL(`../../src/${p}`, import.meta.url));

// Use the library source directly so edits show up instantly.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^webbrain\/webllm$/, replacement: src("backends/webllm.ts") },
      { find: /^webbrain\/react$/, replacement: src("react.ts") },
      { find: /^webbrain$/, replacement: src("index.ts") },
    ],
  },
  server: { port: 5175 },
});

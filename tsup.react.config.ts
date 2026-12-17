import { defineConfig } from "tsup";

// Separate build so only the React entry carries the "use client" directive.
export default defineConfig({
  entry: { react: "src/react.ts" },
  format: ["esm", "cjs"],
  dts: true,
  clean: false, // the main config cleans dist/ first
  sourcemap: true,
  target: "es2022",
  banner: { js: '"use client";' },
  external: ["react", "webbrain"],
});

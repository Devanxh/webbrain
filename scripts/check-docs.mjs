// Every public export must be documented in docs/api. Keeps the reference from drifting.
import { readdirSync, readFileSync } from "node:fs";

const docs = readdirSync("docs/api")
  .filter((f) => f.endsWith(".md"))
  .map((f) => readFileSync(`docs/api/${f}`, "utf8"))
  .join("\n");

const missing = [];
for (const entry of ["index", "react", "webllm"]) {
  const mod = await import(new URL(`../dist/${entry}.js`, import.meta.url));
  for (const name of Object.keys(mod)) if (!new RegExp(`\\b${name}\\b`).test(docs)) missing.push(`${entry}: ${name}`);
}
// Type-only exports are invisible at runtime, so read them from the declaration files.
for (const entry of ["index", "react"]) {
  const dts = readFileSync(new URL(`../dist/${entry}.d.ts`, import.meta.url), "utf8");
  const block = /export \{([^}]*)\}/g;
  for (const m of dts.matchAll(block))
    for (const raw of m[1].split(",")) {
      const name = raw
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)
        .pop();
      if (name && !new RegExp(`\\b${name}\\b`).test(docs)) missing.push(`${entry} (type): ${name}`);
    }
}
if (missing.length) {
  console.error("Exports missing from docs/api:\n  " + [...new Set(missing)].join("\n  "));
  process.exit(1);
}
console.log("Every public export is documented.");

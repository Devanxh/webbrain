// Fails `npm publish` while template placeholders are still in the repo.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const TOKENS = ["YOUR_GITHUB_USER", "CONTACT_EMAIL_PLACEHOLDER"];
const SKIP = new Set([
  "node_modules",
  "dist",
  ".git",
  ".playground-dist",
  "cache",
  "package-lock.json",
  "check-release.mjs",
]);

const hits = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else {
      const text = readFileSync(path, "utf8");
      for (const token of TOKENS) if (text.includes(token)) hits.push(`${path}: ${token}`);
    }
  }
})(".");

if (hits.length) {
  console.error("Replace these placeholders before publishing:\n  " + hits.join("\n  "));
  process.exit(1);
}
console.log("No placeholders left.");

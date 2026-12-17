import { defineConfig } from "vitepress";
import { fileURLToPath } from "node:url";

const REPO = "https://github.com/Devanxh/webbrain";

const base = process.env.DOCS_BASE ?? "/webbrain/";

export default defineConfig({
  title: "webbrain",
  description: "One API for in-browser AI: Chrome's built-in AI, then WebLLM, then your server.",
  base,
  cleanUrls: true,
  // CONTRIBUTING.md is included as-is, so its repo-relative links and localhost URL aren't site pages.
  ignoreDeadLinks: [/^http:\/\/localhost/, /CODE_OF_CONDUCT/],
  head: [["link", { rel: "icon", type: "image/svg+xml", href: `${base}logo.svg` }]],

  vite: {
    resolve: {
      // The live demo imports the library source, so docs never drift from the code.
      alias: [{ find: /^webbrain$/, replacement: fileURLToPath(new URL("../../src/index.ts", import.meta.url)) }],
    },
  },

  themeConfig: {
    logo: "/logo.svg",
    search: { provider: "local" },
    editLink: { pattern: `${REPO}/edit/main/docs/:path`, text: "Edit this page on GitHub" },
    socialLinks: [
      { icon: "github", link: REPO },
      { icon: "npm", link: "https://www.npmjs.com/package/webbrain" },
    ],
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "API", link: "/api/create-ai" },
      { text: "Live demo", link: "/demo" },
      { text: "Changelog", link: "/changelog" },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "Introduction",
          items: [
            { text: "Getting started", link: "/guide/getting-started" },
            { text: "How it works", link: "/guide/how-it-works" },
            { text: "Browser support", link: "/guide/browser-support" },
          ],
        },
        {
          text: "Using it",
          items: [
            { text: "Tasks", link: "/guide/tasks" },
            { text: "Streaming & cancellation", link: "/guide/streaming" },
            { text: "Structured output", link: "/guide/structured-output" },
            { text: "Model downloads", link: "/guide/model-downloads" },
            { text: "Privacy & localOnly", link: "/guide/privacy" },
            { text: "React", link: "/guide/react" },
          ],
        },
        {
          text: "Tiers",
          items: [
            { text: "Server tier", link: "/guide/server-tier" },
            { text: "WebLLM tier", link: "/guide/webllm" },
            { text: "Custom backends", link: "/guide/custom-backends" },
          ],
        },
        {
          text: "More",
          items: [
            { text: "Recipes", link: "/guide/recipes" },
            { text: "Troubleshooting", link: "/guide/troubleshooting" },
            { text: "FAQ", link: "/guide/faq" },
          ],
        },
      ],
      "/api/": [
        {
          text: "API reference",
          items: [
            { text: "createAI()", link: "/api/create-ai" },
            { text: "Tasks & options", link: "/api/tasks" },
            { text: "Backends", link: "/api/backends" },
            { text: "Errors", link: "/api/errors" },
            { text: "Types", link: "/api/types" },
            { text: "React", link: "/api/react" },
          ],
        },
      ],
    },
    footer: { message: "Released under the MIT License.", copyright: "Copyright © 2026 webbrain contributors" },
  },
});

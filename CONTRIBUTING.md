# Contributing

Thanks for helping improve webbrain! This guide gets you from clone to pull request.

By participating you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Getting set up

```bash
git clone https://github.com/Devanxh/webbrain.git
cd webbrain
npm install
npm test
```

Node 22 or newer is required for development. The CI runs on Node 22 and 24.

## Useful commands

| Command                 | What it does                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| `npm test`              | Unit tests (Vitest). Chrome's APIs are faked, so no browser is needed.          |
| `npm run typecheck`     | Strict TypeScript over `src`, `test` and `examples`.                            |
| `npm run format`        | Format with Prettier (`format:check` to verify).                                |
| `npm run build`         | Build ESM, CJS and type declarations into `dist/`.                              |
| `npm run check:package` | Validate the `exports` map and type resolution (publint + Are The Types Wrong). |
| `npm run size`          | Check bundle-size budgets.                                                      |
| `npm run check:docs`    | Fail if a public export is missing from `docs/api`.                             |
| `npm run docs:dev`      | Run the documentation site locally.                                             |
| `npm run playground`    | Try the library in a browser at http://localhost:5175.                          |
| `npm run verify`        | Everything CI runs, in order.                                                   |

## Making a change

1. **Open an issue first** for anything bigger than a bug fix, so we can agree on the approach.
2. Branch from `main`.
3. **Add tests.** Bug fixes need a test that fails without the fix. New behavior needs tests for the happy path and the failure paths (fallback, abort, errors).
4. **Update the docs.** If you change or add a public export, update `docs/api` (`npm run check:docs` enforces it) and the relevant guide.
5. **Add a line to `CHANGELOG.md`** under `[Unreleased]`.
6. Run `npm run verify`.
7. Open a pull request using the template.

## Design principles

These are why some PRs get pushback, so please keep them in mind:

- **No surprise downloads or network calls.** Nothing that moves data or fetches a large model may happen unless the developer asked for it.
- **Fallback only before output starts.** Never splice two tiers' answers together.
- **`localOnly` is a hard guarantee.** Backends declare an honest `kind`.
- **The core stays tiny and dependency-free.** Heavy or optional integrations live in separate entry points.
- **User callbacks can't change behavior.** A callback that throws must never look like a tier failure.

## Testing against a real browser

The unit tests fake Chrome's APIs. For real-browser checks, run `npm run playground` in desktop Chrome, and mention what you tested (Chrome version, OS, which tiers were available) in your PR.

## Releasing (maintainers)

1. Move the `[Unreleased]` entries in `CHANGELOG.md` under a new version heading and update the compare links.
2. `npm version <patch|minor|major>` (creates a commit and a `vX.Y.Z` tag).
3. `git push --follow-tags`.

The `release` workflow then runs the full verification and publishes to npm with [provenance](https://docs.npmjs.com/generating-provenance-statements). It requires an `NPM_TOKEN` repository secret.

`npm publish` runs `scripts/check-release.mjs` first, which refuses to publish while template placeholders remain.

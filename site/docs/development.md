# Development

Work on emir itself: run the tests, type-check, build the package and edit this site.

## Setup

```bash
git clone https://github.com/berkormanli/emir.git
cd emir
bun install
```

## Scripts

| Command | What it does |
| --- | --- |
| `bun run test` | Vitest: unit, integration and performance tests |
| `bun run test:unit` | All unit and integration test suites (including `src/**/__tests__/`) |
| `bun run test:watch` | Vitest in watch mode |
| `bun run test:e2e` | Build and run end-to-end CLI and PTY-backed TUI tests |
| `bun run test:ci` | Unit and end-to-end tests together |
| `bun run bench` | Rendering performance tests in `tests/perf` |
| `bun run typecheck` | Strict TypeScript check across the library, examples and playground |
| `bun run lint` | Lint with Biome |
| `bun run build` | Build `dist/index.js`, `dist/experimental.js`, their shared chunk and the type declarations |
| `bun run api:surface` | Regenerate `api.json` from the entry points. Run it after changing any export. |
| `bun run api:check` | Fail if `api.json` is out of date. The test suite checks this too. |
| `bun run site:build` | Build the playground bundle and every page of this site |
| `bun run docs:build` | Generate TypeDoc API documentation |

## Repository layout

| Path | Contents |
| --- | --- |
| `src/index.ts`, `src/experimental.ts` | The two entry points, `emir` and `emir/experimental` |
| `src/cli.ts` | `CLI` and `Command` |
| `src/tui/` | The TUI, its components, input, rendering and runtime core |
| `src/tui/components/` | The experimental component library |
| `src/cli-tui/` | `HybridCLI` and ready-made TUI commands |
| `src/testing/` | Pseudo-terminal and benchmark helpers for tests |
| `tests/` | CLI, TUI, hybrid, end-to-end, performance and benchmark tests |
| `examples/` | Runnable demos |
| `site/` | This website |
| `api.json` | Generated list of every export and its stability. Don't edit it by hand. |
| `capabilities.json` | Hand-written capability summary. The tests check every export it names. |
| `AGENTS.md` | Instructions for AI coding agents |

## Changing the public API

1. Export the name from `src/index.ts` (public) or `src/experimental.ts` (experimental). Don't export the same name from both unless you are promoting it.
2. Run `bun run api:surface` and commit `api.json`.
3. If it adds a capability, name it in `capabilities.json`.
4. Document it in `site/_src/docs/` and run `bun run site:build`.

`tests/api-surface.test.ts` fails when `api.json` is stale, when a runtime export is missing from it, when an experimental name shadows a public one, or when `capabilities.json` names something that isn't exported at the level it claims.

## Testing TUIs

`tui.sendInput(data)` feeds raw input to a running TUI, so tests can press keys without a real terminal. The end-to-end suite uses the pseudo-terminal helper in `src/testing/pseudoterminal.ts` to run whole programs and inspect what they draw.

## Editing this site

The site is plain static HTML in `site/`, with no framework and no dependencies. Pages are built from fragments in `site/_src/`:

```bash
bun run site:build          # playground bundle, then every page
node site/build.mjs         # pages only, without Bun
bunx serve site             # or any static file server
```

- `site/_src/index.html` is the landing page.
- `site/_src/docs/*.html` are the docs pages. The first line of each holds its title and summary. The sidebar order is the `NAV` list in `site/build.mjs`.
- Write code samples as `<pre data-lang="ts">` (or `bash` or `text`), escaping `<` as `&lt;`. The build highlights them and adds copy buttons.
- Prefer pulling samples from real files: `<pre data-lang="ts" data-include="examples/custom-component.ts#render"></pre>` inserts the code between `// #region render` and `// #endregion render`, with imports of `../src/index` rewritten to `'emir'`.
- The build also writes a Markdown copy of each page (`docs/*.md`), `llms.txt` and `llms-full.txt`, and copies `api.json` and `capabilities.json` into the site.
- The playground (`site/_src/playground/`) bundles the real library for the browser into `assets/playground.js`.
- The generated `site/index.html` and `site/docs/` are committed, so the folder can be served as it is by GitHub Pages or any static host.

## Contributing

Bug reports and pull requests are welcome on [GitHub](https://github.com/berkormanli/emir). Run `bun run test` and `bun run typecheck` before you open a pull request, and add an example or test for new components.

---
Source: https://emir.pulsarsoftwares.com/docs/development.html

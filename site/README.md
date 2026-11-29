# emir website

Static landing page, playground and documentation for emir. Plain HTML, CSS and a little JavaScript: no framework, no dependencies.

```
site/
  index.html, playground.html, docs/*.html   generated pages (committed, serve these)
  docs/*.md, llms.txt, llms-full.txt         generated text versions for coding agents
  api.json, capabilities.json                copied from the repository root
  assets/                                    site.css, site.js, demo.js (hero terminal),
                                             playground.js (generated bundle), favicon
  _src/index.html                            landing page source
  _src/playground.html                       playground page source
  _src/playground/                           playground runtime and demos (TypeScript)
  _src/docs/*.html                           docs page sources
  build.mjs                                  builds _src into the files above
```

## Build and preview

```bash
bun run site:build        # playground bundle, then every page (needs Bun)
node site/build.mjs       # pages only, if the playground did not change
python3 -m http.server 4517 --directory site
```

`bun run api:surface` must have been run after any export change, because the build reads `api.json`.

## Editing

- Docs pages: edit `_src/docs/<slug>.html`. The first line is `<!-- title: … | lede: … -->`. Sidebar order and grouping live in `NAV` in `build.mjs`; add new pages there. Each page also gets a Markdown copy and an entry in `llms.txt` and `llms-full.txt`.
- Code samples: `<pre data-lang="ts|bash|text">…</pre>`, with `<` written as `&lt;`. The build dedents, highlights and adds a copy button.
- Samples from real files: `<pre data-lang="ts" data-include="examples/custom-component.ts#render"></pre>` inserts the code between `// #region render` and `// #endregion render`. Imports of `../src/index` become `'emir'`. Use this for anything longer than a few lines, so samples are type-checked and tested.
- Placeholders: `{{version}}` (package version), `<!-- api:index -->` (export index from `api.json`) and `<!-- caps:limitations -->` (limitations from `capabilities.json`).
- The hero terminal (`assets/demo.js`) simulates `examples/hybrid-cli-example.ts`. Keep its commands in step with that example.

## Playground

`_src/playground/playground.ts` runs the real library in the browser: keys become terminal byte sequences, go through emir's `parseInputSequence()`, and reach components in the same order the `TUI` class uses. Each frame is the component's `render()` output converted from ANSI to HTML.

To add a demo, write a function in `_src/playground/demos.ts` inside `// #region <id>` markers, register it in `DEMOS` in `playground.ts`, and add a button and a `data-source` block in `_src/playground.html`. `bun run typecheck` covers the playground sources.

Import experimental components from their module (`src/tui/components/...`) rather than `src/experimental`, so the browser bundle leaves out the Node-only audio module.

## Deploying

The folder is self-contained, so any static host works. For GitHub Pages, publish the `site/` directory (for example with `actions/upload-pages-artifact` pointing at `site`).

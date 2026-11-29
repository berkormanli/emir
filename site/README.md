# emir website

Static landing page and documentation for emir. Plain HTML, CSS and a little JavaScript: no framework, no dependencies.

```
site/
  index.html, docs/*.html   generated pages (committed, serve these)
  assets/                   site.css, site.js (copy buttons, docs nav), demo.js (hero terminal), favicon
  _src/index.html           landing page source
  _src/docs/*.html          docs page sources
  build.mjs                 builds _src into the pages above
```

## Build and preview

```bash
bun site/build.mjs        # or: node site/build.mjs
python3 -m http.server 4517 --directory site
```

## Editing

- Docs pages: edit `_src/docs/<slug>.html`. The first line is `<!-- title: … | lede: … -->`. Sidebar order and grouping live in `NAV` in `build.mjs`; add new pages there.
- Code samples: `<pre data-lang="ts|bash|text">…</pre>`, with `<` written as `&lt;`. The build dedents, highlights and adds a copy button.
- `{{version}}` is replaced with the version from the root `package.json`.
- The hero terminal (`assets/demo.js`) simulates `examples/hybrid-cli-example.ts`. Keep its commands in step with that example.

## Deploying

The folder is self-contained, so any static host works. For GitHub Pages, publish the `site/` directory (for example with `actions/upload-pages-artifact` pointing at `site`).

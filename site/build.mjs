#!/usr/bin/env node

// Builds the static site from site/_src/:
//   index.html, playground.html, docs/*.html  pages for people
//   docs/*.md, llms.txt, llms-full.txt          the same docs as text, for agents
//   api.json, capabilities.json                 copied from the repository root
//
// Runs with Bun or Node. The playground bundle (assets/playground.js) is built
// separately with `bun run site:playground`, because it bundles the library.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SITE, '..');
const SRC = join(SITE, '_src');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const api = JSON.parse(readFileSync(join(ROOT, 'api.json'), 'utf8'));
const caps = JSON.parse(readFileSync(join(ROOT, 'capabilities.json'), 'utf8'));
const REPO = 'https://github.com/berkormanli/emir';
const SITE_URL = 'https://emir.pulsarsoftwares.com';

if (api.version !== pkg.version) throw new Error('api.json is stale: run `bun run api:surface`');

const NAV = [
    { group: 'Start here', pages: [
        ['index', 'Introduction'],
        ['getting-started', 'Getting started'],
        ['status', 'Project status']
    ] },
    { group: 'Guides', pages: [
        ['cli', 'Commands and options'],
        ['tui', 'The TUI class'],
        ['components', 'Components'],
        ['custom-components', 'Custom components'],
        ['input', 'Keys, mouse and focus'],
        ['rendering', 'Rendering'],
        ['themes', 'Themes and terminals'],
        ['hybrid', 'Hybrid CLI/TUI apps']
    ] },
    { group: 'Going further', pages: [
        ['runtime', 'Runtime core'],
        ['extended', 'Experimental components'],
        ['examples', 'Examples'],
        ['troubleshooting', 'Troubleshooting'],
        ['api', 'API reference'],
        ['agents', 'For AI agents'],
        ['development', 'Development']
    ] }
];

const escapeHTML = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescapeHTML = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const span = (cls, text) => `<span class="tok-${cls}">${escapeHTML(text)}</span>`;

// ---------------------------------------------------------------------------
// Code samples
// ---------------------------------------------------------------------------

const TS_KEYWORDS = new Set(`import export from const let var new class extends implements return if else for while do
switch case break continue await async function type interface private public protected readonly static true false
null undefined this super of in typeof instanceof as default try catch finally throw void enum keyof`.split(/\s+/));

function highlightTS(code) {
    const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|([\s\S])/g;
    let out = '';
    let m;
    while ((m = re.exec(code))) {
        const [, comment, str, num, ident, other] = m;
        if (comment) out += span('c', comment);
        else if (str) out += span('s', str);
        else if (num) out += span('n', num);
        else if (ident) {
            if (TS_KEYWORDS.has(ident)) out += span('k', ident);
            else if (/^\s*\(/.test(code.slice(re.lastIndex))) out += span('f', ident);
            else if (/^[A-Z]/.test(ident)) out += span('t', ident);
            else out += escapeHTML(ident);
        } else out += escapeHTML(other);
    }
    return out;
}

function highlightBash(code) {
    return code.split('\n').map((line) => {
        const re = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(--?[A-Za-z][\w=.-]*)|(\S+)|(\s+)/g;
        let out = '';
        let first = true;
        let m;
        while ((m = re.exec(line))) {
            const [, comment, str, flag, word, space] = m;
            if (comment) out += span('c', comment);
            else if (str) { out += span('s', str); first = false; }
            else if (flag) out += span('p', flag);
            else if (word) { out += first ? span('f', word) : escapeHTML(word); first = false; }
            else out += space;
        }
        return out;
    }).join('\n');
}

function dedent(code) {
    const lines = code.replace(/^\n+/, '').replace(/\s+$/, '').split('\n');
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
    return lines.map((l) => l.slice(indent)).join('\n');
}

/**
 * `<pre data-lang="ts" data-include="examples/file.ts#region"></pre>` pulls the
 * code between `// #region region` and `// #endregion region` from a
 * repository file, so samples come from code that is type-checked and tested.
 * Imports of the repository source are rewritten to the package name.
 */
function resolveIncludes(html, where) {
    return html.replace(/<pre data-lang="(\w+)" data-include="([^"#]+)(?:#([\w-]+))?"><\/pre>/g, (_, lang, file, region) => {
        let code = readFileSync(join(ROOT, file), 'utf8');
        if (region) {
            const m = new RegExp(`//\\s*#region ${region}\\n([\\s\\S]*?)//\\s*#endregion ${region}`).exec(code);
            if (!m) throw new Error(`${where}: region "${region}" not found in ${file}`);
            code = m[1];
        }
        code = code.split('\n').filter((l) => !/^\s*\/\/\s*#(end)?region\b/.test(l)).join('\n')
            .replace(/from '(\.\.\/)+src\/(index|experimental)(\.js|\.ts)?'/g, (_, __, entry) => `from '${entry === 'index' ? 'emir' : 'emir/experimental'}'`);
        return `<pre data-lang="${lang}">${escapeHTML(code)}</pre>`;
    });
}

function renderCode(html) {
    return html.replace(/<pre data-lang="(\w+)">([\s\S]*?)<\/pre>/g, (_, lang, body) => {
        const code = dedent(unescapeHTML(body));
        const inner = lang === 'ts' ? highlightTS(code) : lang === 'bash' ? highlightBash(code) : escapeHTML(code);
        return `<div class="codeblock"><pre><code class="language-${lang}">${inner}</code></pre>` +
            `<button class="copy" type="button" data-copy>Copy</button></div>`;
    });
}

// ---------------------------------------------------------------------------
// Generated content
// ---------------------------------------------------------------------------

/** Export index for docs/api.html, grouped by source module. */
function apiIndex() {
    return api.entryPoints.map((entry) => {
        const byModule = new Map();
        for (const e of entry.exports) {
            if (!byModule.has(e.module)) byModule.set(e.module, { values: [], types: [] });
            byModule.get(e.module)[['interface', 'type'].includes(e.kind) ? 'types' : 'values'].push(e);
        }
        const name = (e) => `<code title="${e.kind}${e.alias ? `, alias of ${e.alias}` : ''}">${e.name}</code>`;
        const rows = [...byModule].sort(([a], [b]) => a.localeCompare(b)).map(([module, { values, types }]) =>
            `<tr><td><a href="${REPO}/blob/main/${module}"><code>${module.replace(/^src\//, '')}</code></a></td>` +
            `<td>${values.map(name).join(' ') || '&ndash;'}</td><td>${types.map(name).join(' ') || '&ndash;'}</td></tr>`).join('\n        ');
        const counts = entry.exports.length;
        return `<h3 id="index-${entry.specifier.replace(/\W+/g, '-')}"><code>${entry.specifier}</code> <span class="badge badge--${entry.stability}">${entry.stability}</span></h3>
<p>${counts} exports. ${entry.description}</p>
<div class="table-wrap"><table class="api-index">
    <thead><tr><th>Module</th><th>Classes, functions, enums and constants</th><th>Types</th></tr></thead>
    <tbody>
        ${rows}
    </tbody>
</table></div>`;
    }).join('\n') + `
<h3 id="index-internal">Internal modules <span class="badge badge--internal">internal</span></h3>
<p>${api.internal.description}</p>
<ul>${api.internal.modules.map((m) => `<li><code>${m}</code></li>`).join('')}</ul>`;
}

function expand(html) {
    return html
        .replaceAll('{{version}}', pkg.version)
        .replace('<!-- api:index -->', () => apiIndex())
        .replace('<!-- caps:limitations -->', () => `<ul>${caps.limitations.map((l) => `<li>${escapeHTML(l).replace(/`([^`]+)`/g, '<code>$1</code>')}</li>`).join('')}</ul>`);
}

// ---------------------------------------------------------------------------
// HTML to Markdown, for docs/*.md and llms-full.txt. Covers the markup the
// docs sources use; anything else is reduced to its text.
// ---------------------------------------------------------------------------

const ENTITIES = { '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&hellip;': '…', '&mdash;': '—', '&ndash;': '–', '&nbsp;': ' ', '&rarr;': '→', '&times;': '×' };
const decode = (s) => unescapeHTML(s.replace(/&[a-z]+;/g, (e) => ENTITIES[e] ?? e));

function absolute(href, base) {
    if (/^(https?:|mailto:|#)/.test(href)) return href;
    return new URL(href, `${SITE_URL}/${base}`).href;
}

function inlineMD(html, base) {
    return decode(html
        .replace(/<code[^>]*>([\s\S]*?)<\/code>/g, (_, c) => '`' + c.replace(/<[^>]+>/g, '') + '`')
        .replace(/<(strong|b)>([\s\S]*?)<\/\1>/g, '**$2**')
        .replace(/<(em|i|dfn)>([\s\S]*?)<\/\1>/g, '_$2_')
        .replace(/<kbd>([\s\S]*?)<\/kbd>/g, '$1')
        .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, text) => `[${text}](${absolute(href, base)})`)
        .replace(/<br\s*\/?>/g, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim());
}

function htmlToMarkdown(html, base) {
    const blocks = [];
    const keep = (md) => `\n\n@@BLOCK${blocks.push(md) - 1}@@\n\n`;

    let s = html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<pre data-lang="(\w+)">([\s\S]*?)<\/pre>/g, (_, lang, body) =>
            keep('```' + (lang === 'text' ? '' : lang) + '\n' + dedent(unescapeHTML(body)) + '\n```'))
        .replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (_, table) => {
            const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, tr]) =>
                [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, cell]) => inlineMD(cell, base).replace(/\|/g, '\\|') || ' '));
            if (!rows.length) return '';
            const [head, ...body] = rows;
            return keep([head, head.map(() => '---'), ...body].map((r) => `| ${r.join(' | ')} |`).join('\n'));
        })
        .replace(/<div class="callout( callout--warn)?">([\s\S]*?)<\/div>/g, (_, warn, body) =>
            keep(`> **${warn ? 'Warning' : 'Note'}:** ${inlineMD(body, base)}`))
        .replace(/<ul class="cardlinks">([\s\S]*?)<\/ul>/g, (_, list) =>
            keep([...list.matchAll(/<a href="([^"]+)"><strong>([\s\S]*?)<\/strong><span>([\s\S]*?)<\/span><\/a>/g)]
                .map(([, href, title, text]) => `- [${inlineMD(title, base)}](${absolute(href, base)}): ${inlineMD(text, base)}`).join('\n')))
        .replace(/<(ul|ol)[^>]*>([\s\S]*?)<\/\1>/g, (_, tag, list) =>
            keep([...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, li], i) => `${tag === 'ol' ? `${i + 1}.` : '-'} ${inlineMD(li, base)}`).join('\n')))
        .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/g, (_, t) => keep(`## ${inlineMD(t, base)}`))
        .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/g, (_, t) => keep(`### ${inlineMD(t, base)}`))
        .replace(/<p[^>]*>([\s\S]*?)<\/p>/g, (_, t) => keep(inlineMD(t, base)));

    s = s.replace(/<[^>]+>/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
        .map((p) => (/^@@BLOCK\d+@@$/.test(p) ? p : inlineMD(p, base))).join('\n\n');
    return s.replace(/@@BLOCK(\d+)@@/g, (_, i) => blocks[i]);
}

// ---------------------------------------------------------------------------
// Page chrome
// ---------------------------------------------------------------------------

function topbar(prefix, current, docs) {
    const link = (href, label, key, extra = false) => `<a href="${prefix}${href}"${extra ? ' class="topnav__extra"' : ''}${current === key ? ' aria-current="page"' : ''}>${label}</a>`;
    return `<header class="topbar${docs ? ' topbar--docs' : ''}">
    <div class="topbar__inner">
        <a class="brand" href="${prefix}index.html" aria-label="emir home"><span class="brand__prompt">$</span>emir<span class="brand__cursor" aria-hidden="true"></span></a>
        <a class="topbar__version" href="${prefix}docs/status.html" title="Early development: see Project status">v${pkg.version} <span>early</span></a>
        <nav class="topnav" aria-label="Site">
            ${link('docs/index.html', 'Docs', 'docs')}
            ${link('playground.html', 'Playground', 'playground')}
            ${link('docs/components.html', 'Components', 'components', true)}
            ${link('docs/examples.html', 'Examples', 'examples', true)}
            <a href="${REPO}">GitHub</a>
        </nav>${docs ? `
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="sidebar" data-menu-toggle>Contents</button>` : ''}
    </div>
</header>`;
}

function head(title, description, prefix, extra = '') {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${escapeHTML(description)}">
<link rel="icon" href="${prefix}assets/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="text/plain" href="${prefix}llms.txt" title="Documentation index for language models">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="${prefix}assets/site.css">${extra}
</head>`;
}

function footer(prefix) {
    return `<footer class="footer">
    <div class="wrap">
        <span>emir is MIT licensed. Built for Bun, runs on Node 18+.</span>
        <nav aria-label="Footer">
            <a href="${prefix}docs/index.html">Docs</a>
            <a href="${prefix}docs/status.html">Status</a>
            <a href="${prefix}docs/troubleshooting.html">Troubleshooting</a>
            <a href="${prefix}llms.txt">llms.txt</a>
            <a href="${REPO}">Source</a>
            <a href="${REPO}/issues">Issues</a>
            <a href="${REPO}/blob/main/LICENSE">License</a>
        </nav>
    </div>
</footer>`;
}

// ---------------------------------------------------------------------------
// Docs pages
// ---------------------------------------------------------------------------

function parseDoc(slug) {
    const source = readFileSync(join(SRC, 'docs', `${slug}.html`), 'utf8');
    const meta = /^<!--\s*title:\s*(.*?)\s*\|\s*lede:\s*([\s\S]*?)\s*-->/.exec(source);
    if (!meta) throw new Error(`docs/${slug}.html: missing <!-- title: … | lede: … --> header`);
    const [, title, lede] = meta;
    const body = expand(resolveIncludes(source.slice(meta[0].length), `docs/${slug}.html`));
    return { title, lede: expand(lede), body };
}

function buildDoc(slug, doc, flat) {
    const { body, toc } = addAnchors(renderCode(doc.body));

    const sidebar = NAV.map(({ group, pages }) => `<h2>${group}</h2>
        <ul>${pages.map(([s, t]) => `<li><a href="${s}.html"${s === slug ? ' aria-current="page"' : ''}>${t}</a></li>`).join('')}</ul>`).join('\n        ');

    const i = flat.findIndex(([s]) => s === slug);
    const prev = flat[i - 1];
    const next = flat[i + 1];
    const pager = `<nav class="pager" aria-label="Previous and next page">
            ${prev ? `<a href="${prev[0]}.html"><small>Previous</small>${prev[1]}</a>` : ''}
            ${next ? `<a class="pager__next" href="${next[0]}.html"><small>Next</small>${next[1]}</a>` : ''}
        </nav>`;

    const tocHTML = toc.length > 1 ? `<aside class="toc" aria-label="On this page">
        <h2>On this page</h2>
        <ul>${toc.map(([id, text]) => `<li><a href="#${id}">${text}</a></li>`).join('')}</ul>
    </aside>` : '<div></div>';

    const current = slug === 'components' ? 'components' : slug === 'examples' ? 'examples' : 'docs';
    return `${head(`${doc.title} · emir docs`, doc.lede.replace(/<[^>]+>/g, ''), '../', `
<link rel="alternate" type="text/markdown" href="${slug}.md" title="This page as Markdown">`)}
<body>
<a class="skip-link" href="#main">Skip to content</a>
${topbar('../', current, true)}
<div class="docs">
    <nav class="sidebar" id="sidebar" aria-label="Documentation">
        ${sidebar}
    </nav>
    <main class="article" id="main">
        <h1>${doc.title}</h1>
        <p class="lede">${doc.lede}</p>
${body.trim()}
        ${pager}
        <p class="edit"><a href="${REPO}/edit/main/site/_src/docs/${slug}.html">Edit this page on GitHub</a> · <a href="${slug}.md">View as Markdown</a></p>
    </main>
    ${tocHTML}
</div>
${footer('../')}
<script src="../assets/site.js" defer></script>
</body>
</html>
`;
}

const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function addAnchors(html) {
    const toc = [];
    const used = new Set();
    const body = html.replace(/<(h2|h3)(?: id="([^"]+)")?>([\s\S]*?)<\/\1>/g, (_, tag, id, text) => {
        let slug = id || slugify(text);
        while (used.has(slug)) slug += '-x';
        used.add(slug);
        if (tag === 'h2') toc.push([slug, text.replace(/<[^>]+>/g, '')]);
        return `<${tag} id="${slug}">${text}<a class="anchor" href="#${slug}" aria-label="Link to this section">#</a></${tag}>`;
    });
    return { body, toc };
}

function docMarkdown(slug, doc) {
    return `# ${doc.title}\n\n${inlineMD(doc.lede, 'docs/')}\n\n${htmlToMarkdown(doc.body, 'docs/')}\n\n---\nSource: ${SITE_URL}/docs/${slug}.html\n`;
}

// ---------------------------------------------------------------------------
// llms.txt
// ---------------------------------------------------------------------------

function llmsHeader() {
    const pub = api.entryPoints.find((e) => e.specifier === 'emir');
    const exp = api.entryPoints.find((e) => e.specifier === 'emir/experimental');
    return `# emir

> ${caps.description} TypeScript, ES modules only, no runtime dependencies. Runs on Bun ${caps.runtime.bun} and Node ${caps.runtime.node}. Version ${pkg.version}, early development.

Key facts:

- Install with \`bun add emir\` or \`npm install emir\`. ES modules only: \`require('emir')\` fails.
- Public API: \`import { ... } from 'emir'\` (${pub.exports.length} exports), or grouped subpaths for smaller chunks: \`emir/cli\`, \`emir/tui\`, \`emir/forms\`, \`emir/widgets\`, \`emir/charts\`, \`emir/hybrid\`. Pre-1.0, so minor releases may break them.
- Experimental API: \`import { ... } from 'emir/experimental'\` (${exp.exports.length} exports: EnhancedForm, SchemaValidator, RichTextEditor, TabbedWindow, DashboardGrid, ThemeManagerV2, AccessibilityManager, I18nSystem, RuntimeCore, RenderEngine, AdvancedContainer, EnhancedWindowManager; plus backward-compatible re-exports of components promoted in 0.1.0 and 0.2.0). May change in any release.
- Internal: everything else. Deep imports such as \`emir/dist/...\` are blocked by the package exports map. A class that exists in the GitHub source but is missing from api.json is internal; do not import it.
- Check whether a name is exported in api.json (${SITE_URL}/api.json, also \`node_modules/emir/api.json\`).
- The TUI needs a TTY on stdin and stdout. \`tui.start()\` rejects in CI, pipes and most sandboxes; \`HybridCLI\` falls back to CLI output there.
- \`new TUI(name, version, description, { exitProcess: false })\` is needed if code must run after \`await tui.run()\`; the default exits the process on Ctrl+C or Escape.
- Components extend \`BaseComponent\`: \`render()\` returns exactly \`size.height\` lines of \`size.width\` cells; \`handleInput(event)\` returns true only for events it used.
`;
}

function llmsIndex(docs) {
    const md = (slug) => `${SITE_URL}/docs/${slug}.md`;
    const sections = NAV.map(({ group, pages }) => `## ${group}\n\n${pages.map(([slug]) => {
        const d = docs.get(slug);
        return `- [${d.title}](${md(slug)}): ${inlineMD(d.lede, 'docs/')}`;
    }).join('\n')}`).join('\n\n');

    return `${llmsHeader()}
${sections}

## Machine-readable

- [api.json](${SITE_URL}/api.json): every export of \`emir\` and \`emir/experimental\` with its kind and source module, plus internal modules. Generated from the TypeScript sources and checked by the test suite.
- [capabilities.json](${SITE_URL}/capabilities.json): capabilities, the exports that provide each one, runtimes and known limitations.
- [AGENTS.md](${REPO}/blob/main/AGENTS.md): how to use emir correctly and how to work on its repository. Also ships at \`node_modules/emir/AGENTS.md\`.

## Examples

- [examples/hybrid-cli-example.ts](${REPO}/blob/main/examples/hybrid-cli-example.ts): a task manager that is a CLI and, with -i, a TUI, sharing state.
- [examples/custom-component.ts](${REPO}/blob/main/examples/custom-component.ts): a complete custom component with input, focus, resize, cleanup and layout. Tested.
- [examples/showcase.ts](${REPO}/blob/main/examples/showcase.ts): most built-in components in one app.
- [examples/tui-basic.ts](${REPO}/blob/main/examples/tui-basic.ts): a first TUI with live updates and resize handling.

## Optional

- [llms-full.txt](${SITE_URL}/llms-full.txt): every docs page above in one file.
- [Source code](${REPO}): TypeScript sources, tests and examples.
- [Playground](${SITE_URL}/playground.html): the real components running in the browser.
`;
}

function llmsFull(docs) {
    const pages = NAV.flatMap(({ pages }) => pages).map(([slug]) => docMarkdown(slug, docs.get(slug)).replace(/^# /, '## ').replace(/\n(#{2,5}) /g, '\n#$1 ')).join('\n\n');
    return `${llmsHeader()}
Limitations:

${caps.limitations.map((l) => `- ${l}`).join('\n')}

This file contains every page of the documentation at ${SITE_URL}/docs/, in reading order. An index with one link per page is at ${SITE_URL}/llms.txt.

${pages}`;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const flat = NAV.flatMap((g) => g.pages);
const sources = new Set(readdirSync(join(SRC, 'docs')).map((f) => f.replace(/\.html$/, '')));
for (const [slug] of flat) if (!sources.has(slug)) throw new Error(`Missing source: _src/docs/${slug}.html`);
for (const slug of sources) if (!flat.some(([s]) => s === slug)) console.warn(`warning: _src/docs/${slug}.html is not in NAV`);

const docs = new Map(flat.map(([slug]) => [slug, parseDoc(slug)]));

mkdirSync(join(SITE, 'docs'), { recursive: true });
for (const [slug] of flat) {
    const doc = docs.get(slug);
    writeFileSync(join(SITE, 'docs', `${slug}.html`), buildDoc(slug, doc, flat));
    writeFileSync(join(SITE, 'docs', `${slug}.md`), docMarkdown(slug, doc));
}

function buildPage(file, title, description, current) {
    const html = readFileSync(join(SRC, file), 'utf8')
        .replace('{{head}}', head(title, description, ''))
        .replace('{{topbar}}', topbar('', current, false))
        .replace('{{footer}}', footer(''));
    writeFileSync(join(SITE, file), renderCode(expand(resolveIncludes(html, file))));
}

buildPage('index.html', 'emir: CLIs and terminal apps for Bun and Node',
    'emir is a dependency-free TypeScript library for building command-line tools and full-screen terminal apps with Bun or Node. One program can be both.', '');
buildPage('playground.html', 'Playground · emir',
    'Try emir components in the browser: menus, forms, tables, dialogs, charts and layouts, running the real library code.', 'playground');

writeFileSync(join(SITE, 'llms.txt'), llmsIndex(docs));
writeFileSync(join(SITE, 'llms-full.txt'), llmsFull(docs));
copyFileSync(join(ROOT, 'api.json'), join(SITE, 'api.json'));
copyFileSync(join(ROOT, 'capabilities.json'), join(SITE, 'capabilities.json'));

if (!existsSync(join(SITE, 'assets', 'playground.js'))) {
    console.warn('warning: assets/playground.js is missing. Run `bun run site:playground` to build it.');
}

console.log(`Built index.html, playground.html, ${flat.length} docs pages (HTML and Markdown), llms.txt and llms-full.txt into ${SITE}`);

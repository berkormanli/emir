#!/usr/bin/env node
// Builds the static emir site. No dependencies: runs with `bun site/build.mjs` or `node site/build.mjs`.
//
//   site/_src/index.html        -> site/index.html          (code highlighting only)
//   site/_src/docs/<slug>.html  -> site/docs/<slug>.html    (docs layout, sidebar, table of contents, pager)
//
// Source fragments write code samples as <pre data-lang="ts|bash|text"> … </pre>, with `<` written as `&lt;`.
// The first line of a docs fragment is a comment: <!-- title: Page title | lede: One-sentence summary -->

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = dirname(fileURLToPath(import.meta.url));
const SRC = join(SITE, '_src');
const pkg = JSON.parse(readFileSync(join(SITE, '..', 'package.json'), 'utf8'));
const REPO = 'https://github.com/berkormanli/emir';

const NAV = [
    { group: 'Start here', pages: [
        ['index', 'Introduction'],
        ['getting-started', 'Getting started']
    ] },
    { group: 'Guides', pages: [
        ['cli', 'Commands and options'],
        ['tui', 'The TUI class'],
        ['components', 'Components'],
        ['input', 'Keys, mouse and focus'],
        ['rendering', 'Rendering'],
        ['themes', 'Themes and terminals'],
        ['hybrid', 'Hybrid CLI/TUI apps']
    ] },
    { group: 'Going further', pages: [
        ['runtime', 'Runtime core'],
        ['extended', 'Extended components'],
        ['examples', 'Examples'],
        ['api', 'API overview'],
        ['development', 'Development']
    ] }
];

// ------------------------------------------------------------------ highlighting

const escapeHTML = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescapeHTML = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const span = (cls, text) => `<span class="tok-${cls}">${escapeHTML(text)}</span>`;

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

function renderCode(html) {
    return html.replace(/<pre data-lang="(\w+)">([\s\S]*?)<\/pre>/g, (_, lang, body) => {
        const code = dedent(unescapeHTML(body));
        const inner = lang === 'ts' ? highlightTS(code) : lang === 'bash' ? highlightBash(code) : escapeHTML(code);
        return `<div class="codeblock"><pre><code class="language-${lang}">${inner}</code></pre>` +
            `<button class="copy" type="button" data-copy>Copy</button></div>`;
    });
}

// ------------------------------------------------------------------ docs layout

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

function topbar(prefix, current, docs) {
    return `<header class="topbar${docs ? ' topbar--docs' : ''}">
    <div class="topbar__inner">
        <a class="brand" href="${prefix}index.html" aria-label="emir home"><span class="brand__prompt">$</span>emir<span class="brand__cursor" aria-hidden="true"></span></a>
        <span class="topbar__version">v${pkg.version}</span>
        <nav class="topnav" aria-label="Site">
            <a href="${prefix}docs/index.html"${current === 'docs' ? ' aria-current="page"' : ''}>Docs</a>
            <a href="${prefix}docs/components.html"${current === 'components' ? ' aria-current="page"' : ''}>Components</a>
            <a href="${prefix}docs/examples.html"${current === 'examples' ? ' aria-current="page"' : ''}>Examples</a>
            <a href="${REPO}">GitHub</a>
        </nav>${docs ? `
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="sidebar" data-menu-toggle>Contents</button>` : ''}
    </div>
</header>`;
}

function head(title, description, prefix) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${escapeHTML(description)}">
<link rel="icon" href="${prefix}assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="${prefix}assets/site.css">
</head>`;
}

function footer(prefix) {
    return `<footer class="footer">
    <div class="wrap">
        <span>emir is MIT licensed. Built for Bun, runs on Node 18+.</span>
        <nav aria-label="Footer">
            <a href="${prefix}docs/index.html">Docs</a>
            <a href="${prefix}docs/getting-started.html">Getting started</a>
            <a href="${REPO}">Source</a>
            <a href="${REPO}/issues">Issues</a>
            <a href="${REPO}/blob/main/LICENSE">License</a>
        </nav>
    </div>
</footer>`;
}

function buildDoc(slug, title, source, flat) {
    const meta = /^<!--\s*title:\s*(.*?)\s*\|\s*lede:\s*([\s\S]*?)\s*-->/.exec(source);
    if (!meta) throw new Error(`docs/${slug}.html: missing <!-- title: … | lede: … --> header`);
    const [, pageTitle, lede] = meta;
    const { body, toc } = addAnchors(renderCode(source.slice(meta[0].length).replaceAll('{{version}}', pkg.version)));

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
    return `${head(`${pageTitle} · emir docs`, lede.replace(/<[^>]+>/g, ''), '../')}
<body>
<a class="skip-link" href="#main">Skip to content</a>
${topbar('../', current, true)}
<div class="docs">
    <nav class="sidebar" id="sidebar" aria-label="Documentation">
        ${sidebar}
    </nav>
    <main class="article" id="main">
        <h1>${pageTitle}</h1>
        <p class="lede">${lede}</p>
${body.trim()}
        ${pager}
        <p class="edit"><a href="${REPO}/edit/main/site/_src/docs/${slug}.html">Edit this page on GitHub</a></p>
    </main>
    ${tocHTML}
</div>
${footer('../')}
<script src="../assets/site.js" defer></script>
</body>
</html>
`;
}

// ------------------------------------------------------------------ main

const flat = NAV.flatMap((g) => g.pages);
const sources = new Set(readdirSync(join(SRC, 'docs')).map((f) => f.replace(/\.html$/, '')));
for (const [slug] of flat) if (!sources.has(slug)) throw new Error(`Missing source: _src/docs/${slug}.html`);
for (const slug of sources) if (!flat.some(([s]) => s === slug)) console.warn(`warning: _src/docs/${slug}.html is not in NAV`);

mkdirSync(join(SITE, 'docs'), { recursive: true });
for (const [slug, title] of flat) {
    const source = readFileSync(join(SRC, 'docs', `${slug}.html`), 'utf8');
    writeFileSync(join(SITE, 'docs', `${slug}.html`), buildDoc(slug, title, source, flat));
}

const landing = readFileSync(join(SRC, 'index.html'), 'utf8')
    .replace('{{head}}', head('emir: CLIs and terminal apps for Bun', 'emir is a dependency-free TypeScript library for building command-line tools and full-screen terminal apps with Bun or Node.', ''))
    .replace('{{topbar}}', topbar('', '', false))
    .replace('{{footer}}', footer(''))
    .replaceAll('{{version}}', pkg.version);
writeFileSync(join(SITE, 'index.html'), renderCode(landing));

console.log(`Built index.html and ${flat.length} docs pages into ${SITE}`);

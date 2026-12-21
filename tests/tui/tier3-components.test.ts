import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as root from '../../src/index';
import * as forms from '../../src/forms';
import * as widgets from '../../src/widgets';

const { AnsiUtils } = root;
const { Autocomplete } = forms;
const { MarkdownView, DiffView, computeLineDiff, JsonViewer, FilePicker } = widgets;

function expectFrame(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => {
        expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width);
    });
    return lines.map((line) => AnsiUtils.stripAnsi(line));
}

const key = (k: string, extra: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
    type: 'key' as const,
    key: k,
    ctrl: extra.ctrl ?? false,
    alt: extra.alt ?? false,
    shift: extra.shift ?? false
});

const paste = (text: string) => ({ type: 'paste' as const, text });

describe('Tier 3 exports identity', () => {
    it('exports identical references from subpaths and root emir', () => {
        expect(forms.Autocomplete).toBe(root.Autocomplete);
        expect(widgets.MarkdownView).toBe(root.MarkdownView);
        expect(widgets.DiffView).toBe(root.DiffView);
        expect(widgets.computeLineDiff).toBe(root.computeLineDiff);
        expect(widgets.JsonViewer).toBe(root.JsonViewer);
        expect(widgets.FilePicker).toBe(root.FilePicker);
    });
});

describe('Autocomplete', () => {
    it('ranks fuzzy matches, supports paste, allowCustom, disabled items, and Escape/Tab rules', () => {
        let picked: string | undefined;
        const ac = new Autocomplete('ac', {
            title: 'Branch',
            allowCustom: true,
            items: [
                { label: 'main', value: 'main', description: 'default' },
                { label: 'feature/auth-flow', value: 'auth', keywords: ['login'] },
                { label: 'release/locked', value: 'locked', disabled: true }
            ],
            onSelect: (v) => { picked = v; }
        }, { x: 0, y: 0 }, { width: 42, height: 8 });

        ac.focus();
        expectFrame(ac.render(), 42, 8);
        expect(ac.handleInput(key('tab'))).toBe(false);
        expect(ac.handleInput(key('escape'))).toBe(false);

        // Fuzzy query matches keyword/subsequence
        expect(ac.handleInput(paste('aufl\n'))).toBe(true);
        expect(ac.getQuery()).toBe('aufl');
        expect(ac.getMatches()[0]?.value).toBe('auth');

        expect(ac.handleInput(key('enter'))).toBe(true);
        expect(picked).toBe('auth');

        // Escape clears non-empty query
        expect(ac.handleInput(key('escape'))).toBe(true);
        expect(ac.getQuery()).toBe('');

        // Custom value when no match
        ac.setQuery('hotfix/urgent');
        expect(ac.getMatches()).toHaveLength(0);
        expect(ac.handleInput(key('enter'))).toBe(true);
        expect(picked).toBe('hotfix/urgent');

        // Non-fuzzy substring mode
        const plainAc = new Autocomplete('ac2', {
            fuzzy: false,
            items: ['alpha', 'beta', 'gamma']
        }, { x: 0, y: 0 }, { width: 24, height: 6 });
        plainAc.setQuery('ap');
        expect(plainAc.getMatches()).toHaveLength(0);
        plainAc.setQuery('et');
        expect(plainAc.getMatches().map((m) => m.value)).toEqual(['beta']);
        expectFrame(plainAc.render(), 24, 6);
    });
});

describe('MarkdownView', () => {
    it('renders headings, inline styles, code blocks, quotes, lists, tasks, tables, rules, and scrolls', () => {
        const md = [
            '# Title',
            '',
            'Some **bold**, *italic*, ~~strike~~, `code`, and [link](https://example.com).',
            '',
            '> Quoted line',
            '',
            '- Item one',
            '- [x] Done task',
            '- [ ] Open task',
            '1. First',
            '',
            '```ts',
            'const x = **not bold**;',
            '```',
            '',
            '---',
            '',
            '| Name | Role |',
            '| --- | --- |',
            '| Ada | Eng |',
            '',
            ...Array.from({ length: 10 }, (_, i) => `Extra paragraph ${i}`)
        ].join('\n');

        const view = new MarkdownView('md', { markdown: md, title: 'Docs', showBorder: true }, { x: 0, y: 0 }, { width: 48, height: 12 });
        const top = expectFrame(view.render(), 48, 12).join('\n');
        expect(top).toContain('Title');
        expect(top).toContain('═');
        expect(top).toContain('bold');
        expect(top).toContain('Quoted line');
        expect(top).toContain('Done task');

        expect(view.handleInput(key('tab'))).toBe(false);
        expect(view.handleInput(key('escape'))).toBe(false);

        expect(view.handleInput(key('j'))).toBe(true);
        expect(view.getScrollOffset()).toBe(1);
        expect(view.handleInput({ type: 'mouse', mouse: { x: 2, y: 2, button: 'wheel-down', action: 'scroll' } })).toBe(true);
        expect(view.getScrollOffset()).toBeGreaterThan(1);

        view.scrollToBottom();
        const bottom = expectFrame(view.render(), 48, 12).join('\n');
        expect(bottom).toContain('Extra paragraph 9');

        view.scrollToTop();
        expect(view.getScrollOffset()).toBe(0);
    });
});

describe('DiffView', () => {
    it('computes diffs, parses unified patches, toggles unified/split mode, and navigates hunks', () => {
        const hunks = computeLineDiff('a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm', 'a\nB\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\nM', 1);
        expect(hunks).toHaveLength(2);

        const dv = new DiffView('dv', { title: 'file.ts', hunks }, { x: 0, y: 0 }, { width: 60, height: 8 });
        expect(dv.getStats()).toEqual({ additions: 2, deletions: 2 });

        const unified = expectFrame(dv.render(), 60, 8).join('\n');
        expect(unified).toContain('file.ts · +2 -2');
        expect(unified).toContain('@@');
        expect(unified).toContain('-b');
        expect(unified).toContain('+B');

        expect(dv.handleInput(key('n'))).toBe(true);
        expect(dv.getScrollOffset()).toBeGreaterThan(0);
        expect(dv.handleInput(key('p'))).toBe(true);
        expect(dv.getScrollOffset()).toBe(0);

        // Toggle to side-by-side split view
        expect(dv.handleInput(key('m'))).toBe(true);
        expect(dv.getMode()).toBe('split');
        const split = expectFrame(dv.render(), 60, 8).join('\n');
        expect(split).toContain('│');

        expect(dv.handleInput(key('tab'))).toBe(false);
        expect(dv.handleInput(key('escape'))).toBe(false);

        // Parse unified patch
        dv.setUnifiedDiff('@@ -1,2 +1,2 @@\n-old\n+new\n same\n');
        expect(dv.getStats()).toEqual({ additions: 1, deletions: 1 });
        expect(expectFrame(dv.render(), 60, 8).join('\n')).toContain('+new');
    });
});

describe('JsonViewer', () => {
    it('renders nested objects/arrays, guards circular refs, handles invalid JSON, toggles & searches', () => {
        const circular: Record<string, unknown> = { name: 'emir', nested: { count: 3, tags: ['cli', 'tui'] } };
        circular.self = circular;

        let selected: [string, unknown] | null = null;
        const jv = new JsonViewer('jv', {
            title: 'payload.json',
            data: circular,
            defaultExpandDepth: 1,
            onSelect: (p, v) => { selected = [p, v]; }
        }, { x: 0, y: 0 }, { width: 44, height: 12 });

        jv.focus();
        const initial = expectFrame(jv.render(), 44, 12).join('\n');
        expect(initial).toContain('name');
        expect(initial).toContain('{2}');
        expect(initial).toContain('[Circular]');

        // Expand all & collapse all
        expect(jv.handleInput(key('e'))).toBe(true);
        expect(expectFrame(jv.render(), 44, 12).join('\n')).toContain('count');
        expect(jv.handleInput(key('c'))).toBe(true);
        expect(jv.getSelectedPath()).toBe('$');

        // Enter toggles and fires onSelect
        expect(jv.handleInput(key('enter'))).toBe(true);
        expect(selected?.[0]).toBe('$');

        // Search with bracketed paste
        expect(jv.handleInput(key('/'))).toBe(true);
        expect(jv.handleInput(paste('tags\n'))).toBe(true);
        expect(jv.getSearch()).toBe('tags');
        expect(expectFrame(jv.render(), 44, 12).join('\n')).toContain('tags');
        expect(jv.handleInput(key('escape'))).toBe(true);
        expect(jv.getSearch()).toBe('');

        expect(jv.handleInput(key('tab'))).toBe(false);
        expect(jv.handleInput(key('escape'))).toBe(false);

        // Invalid JSON shows inline error instead of throwing
        expect(jv.setJson('{bad')).toBe(false);
        expect(expectFrame(jv.render(), 44, 12).join('\n')).toContain('JSON Error:');
        expect(jv.setJson('{"ok":true}')).toBe(true);
        expect(expectFrame(jv.render(), 44, 12).join('\n')).toContain('true');
    });
});

describe('FilePicker', () => {
    const tempDirs: string[] = [];
    afterEach(() => {
        for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
        tempDirs.length = 0;
    });

    it('supports static entries, hidden toggle, extensions, search + paste, and Tab/Escape rules', () => {
        let picked = '';
        const fp = new FilePicker('fp', {
            directory: '/project/src',
            extensions: ['.ts'],
            entries: [
                { name: 'tui', path: '/project/src/tui', isDirectory: true },
                { name: 'index.ts', path: '/project/src/index.ts', isDirectory: false, size: 1200 },
                { name: 'notes.md', path: '/project/src/notes.md', isDirectory: false, size: 50 },
                { name: '.env', path: '/project/src/.env', isDirectory: false, size: 20 }
            ],
            onSelect: (e) => { picked = e.path; }
        }, { x: 0, y: 0 }, { width: 44, height: 10 });

        fp.focus();
        const names = fp.getEntries().map((e) => e.name);
        expect(names).toEqual(['..', 'tui', 'index.ts']);
        expectFrame(fp.render(), 44, 10);

        // Hidden toggle
        expect(fp.handleInput(key('.'))).toBe(true);
        expect(fp.isShowingHidden()).toBe(true);

        // Search filter with paste
        expect(fp.handleInput(key('/'))).toBe(true);
        expect(fp.handleInput(paste('index\n'))).toBe(true);
        expect(fp.getEntries().map((e) => e.name)).toEqual(['..', 'index.ts']);
        expect(fp.handleInput(key('enter'))).toBe(true); // exits search mode
        expect(fp.handleInput(key('down'))).toBe(true);
        expect(fp.handleInput(key('enter'))).toBe(true);
        expect(picked).toBe('/project/src/index.ts');

        expect(fp.handleInput(key('tab'))).toBe(false);
        expect(fp.handleInput(key('escape'))).toBe(false);
    });

    it('browses a real temp directory and supports directoriesOnly Space select', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'emir-fp-'));
        tempDirs.push(dir);
        mkdirSync(join(dir, 'sub'));
        writeFileSync(join(dir, 'hello.txt'), 'hello world');

        let pickedDir = '';
        const fp = new FilePicker('fp-fs', {
            directory: dir,
            autoLoad: false,
            directoriesOnly: true,
            onSelect: (e) => { pickedDir = e.path; }
        }, { x: 0, y: 0 }, { width: 44, height: 10 });

        await fp.refresh();
        expect(fp.getEntries().map((e) => e.name)).toEqual(['..', 'sub']);
        fp.focus();
        fp.handleInput(key('down'));
        expect(fp.handleInput(key('space'))).toBe(true);
        expect(pickedDir).toBe(join(dir, 'sub'));
        expectFrame(fp.render(), 44, 10);
    });
});

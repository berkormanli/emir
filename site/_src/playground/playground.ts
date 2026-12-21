// The playground runtime. It runs real emir components in the browser:
// keystrokes become the byte sequences a terminal would send, go through
// emir's own parseInputSequence(), and reach components in the same order
// the TUI class uses (Ctrl+C, shortcuts, focused component, then Tab/Escape).
// Each frame is the component's render() output, converted from ANSI to HTML.
//
// Built with `bun run site:playground` into site/assets/playground.js.

import { parseInputSequence, eventToKeyCombo, normalizeKeyCombo, type BaseComponent, type InputEvent } from '../../../src/index';
import * as demos from './demos';

type Stability = 'public' | 'experimental';
interface Demo {
    id: string;
    title: string;
    group: string;
    stability: Stability;
    blurb: string;
    docs: string;
    keys: Array<[string, string]>;
    factory: demos.DemoFactory;
}

const DEMOS: Demo[] = [
    { id: 'menu', title: 'Menu', group: 'Components', stability: 'public', factory: demos.menuDemo, docs: 'docs/components.html#menu',
        blurb: 'Nested submenus with a breadcrumb title, shortcut letters and descriptions.',
        keys: [['↑ ↓ Home End', 'Move'], ['Enter, Space, →', 'Select, or open a submenu'], ['←, Backspace, Esc', 'Back one level. Esc at the top cancels.'], ['N, S, Q', 'Shortcut letters']] },
    { id: 'form', title: 'Form', group: 'Components', stability: 'public', factory: demos.formDemo, docs: 'docs/components.html#form-and-fields',
        blurb: 'Text, password, number, select and checkbox fields, validated as you leave each one.',
        keys: [['Tab, Shift+Tab', 'Next or previous field'], ['Enter', 'Next field, or submit from the last'], ['↑ ↓', 'Change the select value'], ['Space', 'Open the select list, or toggle the checkbox'], ['Esc', 'Cancel']] },
    { id: 'table', title: 'Table', group: 'Components', stability: 'public', factory: demos.tableDemo, docs: 'docs/components.html#table',
        blurb: 'Sortable, selectable rows with per-column alignment and colors.',
        keys: [['↑ ↓', 'Move between rows'], ['Enter, Space', 'Select the row'], ['s', 'Sort by the next column (a shortcut in this demo)']] },
    { id: 'dialog', title: 'Dialog', group: 'Components', stability: 'public', factory: demos.dialogDemo, docs: 'docs/components.html#windows-modals-and-dialogs',
        blurb: 'A confirmation with a button preset, drawn over a shaded backdrop.',
        keys: [['← →, Tab', 'Move between buttons'], ['Enter, Space', 'Press the button'], ['Esc', 'Cancel']] },
    { id: 'prompt', title: 'Prompt', group: 'Components', stability: 'public', factory: demos.promptDemo, docs: 'docs/components.html#windows-modals-and-dialogs',
        blurb: 'A dialog with a text input and validation. Try a name with a space in it.',
        keys: [['Type', 'Edit the name'], ['Enter', 'OK'], ['Tab', 'Move to the buttons'], ['Esc', 'Cancel']] },
    { id: 'progress', title: 'ProgressBar', group: 'Components', stability: 'public', factory: demos.progressDemo, docs: 'docs/components.html#progressbar',
        blurb: 'Four determinate styles and a spinner, stacked in a Flex column.',
        keys: [['← →', 'Change the progress (shortcuts in this demo)']] },
    { id: 'charts', title: 'Charts', group: 'Components', stability: 'public', factory: demos.chartsDemo, docs: 'docs/components.html#charts',
        blurb: 'A BarChart, a LineChart and a live Sparkline in a Grid. The sparkline gets new data every 0.7 s.',
        keys: [] },
    { id: 'layout', title: 'Flex and Box', group: 'Layout', stability: 'public', factory: demos.layoutDemo, docs: 'docs/components.html#box-flex-and-grid',
        blurb: 'Three bordered boxes in a Flex row: two that grow and one with a fixed basis.',
        keys: [['d', 'Switch between row and column'], ['+ −', 'Change the gap']] },
    { id: 'custom', title: 'Custom component', group: 'Layout', stability: 'public', factory: demos.customDemo, docs: 'docs/custom-components.html',
        blurb: 'The Checklist from the custom components guide: written from scratch on top of BaseComponent.',
        keys: [['↑ ↓', 'Move'], ['Space', 'Toggle the item'], ['Tab', 'Switch lists (an app shortcut)']] },
    { id: 'palette', title: 'CommandPalette', group: 'Experimental', stability: 'experimental', factory: demos.paletteDemo, docs: 'docs/extended.html#productivity',
        blurb: 'Fuzzy search over commands, grouped by category. Start typing.',
        keys: [['Type', 'Search'], ['↑ ↓, PgUp PgDn', 'Choose a result'], ['Enter', 'Run it'], ['Esc', 'Close the palette (Reset brings it back)']] },
    { id: 'tree', title: 'Tree', group: 'Experimental', stability: 'experimental', factory: demos.treeDemo, docs: 'docs/extended.html#productivity',
        blurb: 'A file tree with expandable folders and guide lines.',
        keys: [['↑ ↓', 'Move'], ['→, Enter', 'Expand'], ['←', 'Collapse, or go to the parent'], ['Home End', 'First or last item']] },
    { id: 'dashboard', title: 'Live dashboard', group: 'Experimental', stability: 'experimental', factory: demos.dashboardDemo, docs: 'docs/extended.html#charts',
        blurb: 'A circular GaugeChart with colored zones, a StreamingChart and a Heatmap in a Grid. The gauge and the stream get new data every 0.7 s.',
        keys: [] },
    { id: 'logs', title: 'LogViewer', group: 'Experimental', stability: 'experimental', factory: demos.logsDemo, docs: 'docs/extended.html#productivity',
        blurb: 'Colored levels, a source column and live entries that follow the tail.',
        keys: [['↑ ↓, PgUp PgDn', 'Select an entry'], ['Home End', 'First or last entry'], ['Ctrl+F', 'Search; Esc ends it']] },
    { id: 'datepicker', title: 'DatePicker', group: 'Experimental', stability: 'experimental', factory: demos.datePickerDemo, docs: 'docs/extended.html#forms',
        blurb: 'Type a date, or open the calendar. Today is underlined and weekends are dimmed.',
        keys: [['Enter, ↓', 'Open the calendar'], ['← → ↑ ↓', 'Move by a day or a week'], ['PgUp PgDn', 'Previous or next month'], ['Enter, Space', 'Pick the day'], ['Esc', 'Close the calendar'], ['Ctrl+S', 'Log the date (a shortcut in this demo)']] },
    { id: 'colorpicker', title: 'ColorPicker', group: 'Experimental', stability: 'experimental', factory: demos.colorPickerDemo, docs: 'docs/extended.html#forms',
        blurb: 'A palette, RGB sliders and a text field, with a live preview in hex, rgb and hsl.',
        keys: [['← → ↑ ↓', 'Move in the palette'], ['Tab', 'Palette, then sliders, then text input'], ['↑ ↓ / ← →', 'In sliders: pick a channel / change it (Shift for 10)'], ['Ctrl+S', 'Log the color (a shortcut in this demo)']] },
    { id: 'accordion', title: 'Accordion', group: 'Experimental', stability: 'experimental', factory: demos.accordionDemo, docs: 'docs/extended.html#navigation',
        blurb: 'Collapsible sections whose content wraps to the width.',
        keys: [['↑ ↓', 'Move between sections'], ['Enter, Space', 'Open or close'], ['← →', 'Close or open']] }
];

const COLS = 76;
const ROWS = 20;

// ---------------------------------------------------------------------------
// ANSI to cells to HTML
// ---------------------------------------------------------------------------

interface Style { fg: string | null; bg: string | null; bold: boolean; dim: boolean; italic: boolean; underline: boolean; reverse: boolean }
interface Cell { ch: string; style: Style }

const PLAIN: Style = { fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, reverse: false };
const PALETTE = ['#1b2440', '#ff7a6b', '#8de6a7', '#ffd479', '#8fb0ff', '#d59bf6', '#5fd7e6', '#c9d4f2',
    '#6c7aa3', '#ff9a8c', '#a9f0bf', '#ffe29e', '#b3c9ff', '#e5bbff', '#8ae8f2', '#ffffff'];

function color256(n: number): string {
    if (n < 16) return PALETTE[n];
    if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
    const i = n - 16;
    const c = (x: number) => (x === 0 ? 0 : 55 + x * 40);
    return `rgb(${c(Math.floor(i / 36))},${c(Math.floor(i / 6) % 6)},${c(i % 6)})`;
}

function applySGR(style: Style, params: number[]): Style {
    const s = { ...style };
    if (params.length === 0) params = [0];
    for (let i = 0; i < params.length; i++) {
        const p = params[i];
        if (p === 0) Object.assign(s, PLAIN);
        else if (p === 1) s.bold = true;
        else if (p === 2) s.dim = true;
        else if (p === 3) s.italic = true;
        else if (p === 4) s.underline = true;
        else if (p === 7) s.reverse = true;
        else if (p === 22) { s.bold = false; s.dim = false; }
        else if (p === 23) s.italic = false;
        else if (p === 24) s.underline = false;
        else if (p === 27) s.reverse = false;
        else if (p >= 30 && p <= 37) s.fg = PALETTE[p - 30];
        else if (p >= 90 && p <= 97) s.fg = PALETTE[p - 90 + 8];
        else if (p >= 40 && p <= 47) s.bg = PALETTE[p - 40];
        else if (p >= 100 && p <= 107) s.bg = PALETTE[p - 100 + 8];
        else if (p === 39) s.fg = null;
        else if (p === 49) s.bg = null;
        else if ((p === 38 || p === 48) && params[i + 1] === 5) {
            s[p === 38 ? 'fg' : 'bg'] = color256(params[i + 2] ?? 0); i += 2;
        } else if ((p === 38 || p === 48) && params[i + 1] === 2) {
            s[p === 38 ? 'fg' : 'bg'] = `rgb(${params[i + 2] ?? 0},${params[i + 3] ?? 0},${params[i + 4] ?? 0})`; i += 4;
        }
    }
    return s;
}

function parseLine(line: string): Cell[] {
    const cells: Cell[] = [];
    let style = PLAIN;
    const re = /\x1b\[([0-9;]*)m|\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|([\s\S])/gu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
        if (m[1] !== undefined) style = applySGR(style, m[1].split(';').filter(Boolean).map(Number));
        else if (m[2] !== undefined) cells.push({ ch: m[2], style });
    }
    return cells;
}

function makeScreen(): Cell[][] {
    return Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ ch: ' ', style: PLAIN })));
}

function blit(screen: Cell[][], output: string, x: number, y: number) {
    output.split('\n').forEach((line, row) => {
        const target = screen[y + row];
        if (!target) return;
        parseLine(line).forEach((cell, col) => { if (target[x + col]) target[x + col] = cell; });
    });
}

const escapeHTML = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function styleAttr(s: Style): string {
    let fg = s.fg, bg = s.bg;
    if (s.reverse) { fg = s.bg ?? 'var(--pg-bg)'; bg = s.fg ?? 'var(--pg-fg)'; }
    const css: string[] = [];
    if (fg) css.push(`color:${fg}`);
    if (bg) css.push(`background:${bg}`);
    if (s.bold) css.push('font-weight:700');
    if (s.dim) css.push('opacity:.6');
    if (s.italic) css.push('font-style:italic');
    if (s.underline) css.push('text-decoration:underline');
    return css.join(';');
}

function screenToHTML(screen: Cell[][]): string {
    return screen.map((row) => {
        let html = '';
        let run = '';
        let attr = '';
        const flush = () => { if (run) html += attr ? `<span style="${attr}">${run}</span>` : run; run = ''; };
        for (const cell of row) {
            const a = styleAttr(cell.style);
            if (a !== attr) { flush(); attr = a; }
            // Box drawing and block glyphs often come from a fallback font with a
            // slightly different advance; pin every non-ASCII cell to one column
            run += cell.ch.charCodeAt(0) > 0x7e ? `<i>${escapeHTML(cell.ch)}</i>` : escapeHTML(cell.ch);
        }
        flush();
        return html;
    }).join('\n');
}

// ---------------------------------------------------------------------------
// Browser keys to terminal input
// ---------------------------------------------------------------------------

const NAMED: Record<string, string> = {
    ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F'
};
const TILDE: Record<string, number> = { Insert: 2, Delete: 3, PageUp: 5, PageDown: 6, F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24 };
const SS3: Record<string, string> = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' };

function keyToSequence(e: KeyboardEvent): string | null {
    if (e.metaKey) return null; // leave browser shortcuts alone
    const mod = 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0);
    if (NAMED[e.key]) return mod > 1 ? `\x1b[1;${mod}${NAMED[e.key]}` : `\x1b[${NAMED[e.key]}`;
    if (TILDE[e.key]) return mod > 1 ? `\x1b[${TILDE[e.key]};${mod}~` : `\x1b[${TILDE[e.key]}~`;
    if (SS3[e.key]) return `\x1bO${SS3[e.key]}`;
    switch (e.key) {
        case 'Enter': return '\r';
        case 'Escape': return '\x1b';
        case 'Backspace': return '\x7f';
        case 'Tab': return e.shiftKey ? '\x1b[Z' : '\t';
    }
    if (e.key.length === 1) {
        if (e.ctrlKey && /^[a-z]$/i.test(e.key)) return String.fromCharCode(e.key.toLowerCase().charCodeAt(0) - 96);
        return e.altKey ? `\x1b${e.key}` : e.key;
    }
    return null;
}

const describeKey = (event: InputEvent) => {
    if (event.type !== 'key' || !event.key) return event.type === 'paste' ? 'paste' : 'mouse';
    const names: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→', space: 'Space', enter: 'Enter', escape: 'Esc', tab: 'Tab', backspace: 'Backspace' };
    const parts = [event.ctrl && 'Ctrl', event.alt && 'Alt', event.shift && event.key.length > 1 && 'Shift', names[event.key] ?? event.key].filter(Boolean);
    return parts.join('+');
};

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

function isTreeDirty(c: any): boolean {
    if (c.isDirty?.()) return true;
    return (c.getChildren?.() ?? []).some(isTreeDirty);
}

function start() {
    const root = document.querySelector<HTMLElement>('[data-playground]');
    if (!root) return;
    const screenEl = root.querySelector<HTMLElement>('[data-pg-screen]')!;
    const titleEl = root.querySelector<HTMLElement>('[data-pg-title]')!;
    const blurbEl = root.querySelector<HTMLElement>('[data-pg-blurb]')!;
    const badgeEl = root.querySelector<HTMLElement>('[data-pg-badge]')!;
    const keysEl = root.querySelector<HTMLElement>('[data-pg-keys]')!;
    const logEl = root.querySelector<HTMLElement>('[data-pg-log]')!;
    const liveEl = root.querySelector<HTMLElement>('[data-pg-live]')!;
    const docsEl = root.querySelector<HTMLAnchorElement>('[data-pg-docs]')!;
    const keyLogToggle = root.querySelector<HTMLInputElement>('[data-pg-keylog]')!;
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-demo]')];

    let current: Demo = DEMOS[0];
    let component: BaseComponent | null = null;
    let shortcuts = new Map<string, () => void>();
    let timers: ReturnType<typeof setInterval>[] = [];
    let offset = { x: 0, y: 0 };

    const log = (message: string, kind: 'event' | 'key' = 'event') => {
        if (kind === 'key' && !keyLogToggle.checked) return;
        const li = document.createElement('li');
        li.className = `pg-log__${kind}`;
        li.textContent = message;
        logEl.prepend(li);
        while (logEl.children.length > 40) logEl.lastElementChild!.remove();
        if (kind === 'event') liveEl.textContent = message;
    };

    const draw = () => {
        if (!component) return;
        const screen = makeScreen();
        blit(screen, component.render(), offset.x, offset.y);
        screenEl.innerHTML = screenToHTML(screen);
    };

    const place = (c: BaseComponent) => {
        const fullScreen = typeof (c as any).updateScreenSize === 'function';
        offset = fullScreen ? { x: 0, y: 0 } : {
            x: Math.max(0, Math.floor((COLS - c.size.width) / 2)),
            y: Math.max(0, Math.floor((ROWS - c.size.height) / 2))
        };
        // Components use their position for mouse hit-testing, like in a TUI
        if (!fullScreen) c.setPosition({ ...offset });
    };

    const load = (demo: Demo, focusTerminal = false) => {
        timers.forEach(clearInterval);
        timers = [];
        // Destroy the old demo and its children, which stops animation timers
        const destroyTree = (c: any) => { (c.getChildren?.() ?? []).forEach(destroyTree); c.destroy?.(); };
        if (component) destroyTree(component);
        shortcuts = new Map();
        logEl.textContent = '';
        current = demo;

        component = demo.factory({
            log: (m) => log(m),
            onKey: (combo, fn) => shortcuts.set(normalizeKeyCombo(combo), fn),
            every: (ms, fn) => timers.push(setInterval(() => { fn(); }, ms)),
            size: { width: COLS, height: ROWS }
        });
        if (!component.isFocused()) component.focus();
        place(component);
        draw();

        titleEl.textContent = demo.title;
        blurbEl.textContent = demo.blurb;
        badgeEl.textContent = demo.stability;
        badgeEl.className = `badge badge--${demo.stability}`;
        docsEl.href = demo.docs;
        docsEl.textContent = `${demo.title} documentation`;
        keysEl.innerHTML = demo.keys.length
            ? demo.keys.map(([k, v]) => `<tr><th scope="row">${escapeHTML(k)}</th><td>${escapeHTML(v)}</td></tr>`).join('')
            : '<tr><td colspan="2">No keys. This one updates by itself.</td></tr>';
        screenEl.setAttribute('aria-label', `${demo.title} demo. ${demo.blurb}`);
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.demo === demo.id)));
        root.querySelectorAll<HTMLElement>('[data-source]').forEach((el) => { el.hidden = el.dataset.source !== demo.id; });
        if (location.hash.slice(1) !== demo.id) history.replaceState(null, '', `#${demo.id}`);
        if (focusTerminal) screenEl.focus();
    };

    // Same order as the TUI: Ctrl+C, shortcuts, the focused component, then Tab and Escape
    const dispatch = (event: InputEvent): 'handled' | 'tab' | 'unhandled' => {
        if (!component) return 'unhandled';
        if (event.type === 'key' && event.ctrl && event.key === 'c') {
            log('Ctrl+C: a TUI would stop and restore the terminal here', 'key');
            return 'handled';
        }
        const combo = event.type === 'key' ? eventToKeyCombo(event) : null;
        const shortcut = combo ? shortcuts.get(combo) : undefined;
        if (shortcut) {
            shortcut();
            log(`${describeKey(event)}: handled by an app shortcut`, 'key');
            return 'handled';
        }
        if (component.handleInput(event)) {
            if (event.type === 'key') log(`${describeKey(event)}: handled by ${current.title}`, 'key');
            return 'handled';
        }
        if (event.type !== 'key') return 'unhandled';
        if (event.key === 'tab') {
            log(`${describeKey(event)}: not handled, so the TUI moves focus (here: out of the demo)`, 'key');
            return 'tab';
        }
        if (event.key === 'escape') log('Esc: not handled, so a TUI would exit (exitOnEscape)', 'key');
        else log(`${describeKey(event)}: not handled`, 'key');
        return 'unhandled';
    };

    screenEl.addEventListener('keydown', (e) => {
        const sequence = keyToSequence(e);
        if (sequence === null) return;
        let leave = false;
        for (const event of parseInputSequence(sequence).events) {
            if (dispatch(event) === 'tab') leave = true;
        }
        if (!leave) e.preventDefault();
        draw();
    });

    const cellAt = (e: MouseEvent) => {
        const rect = screenEl.getBoundingClientRect();
        const style = getComputedStyle(screenEl);
        const probe = document.createElement('span');
        probe.textContent = 'M'.repeat(10);
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:inherit';
        screenEl.appendChild(probe);
        const cw = probe.getBoundingClientRect().width / 10;
        const ch = parseFloat(style.lineHeight) || probe.getBoundingClientRect().height;
        probe.remove();
        const x = Math.floor((e.clientX - rect.left - parseFloat(style.paddingLeft)) / cw);
        const y = Math.floor((e.clientY - rect.top - parseFloat(style.paddingTop)) / ch);
        return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x: x + 1, y: y + 1 } : null;
    };

    screenEl.addEventListener('mousedown', (e) => {
        const cell = cellAt(e);
        screenEl.focus();
        if (!cell) return;
        e.preventDefault();
        for (const seq of [`\x1b[<0;${cell.x};${cell.y}M`, `\x1b[<0;${cell.x};${cell.y}m`]) {
            parseInputSequence(seq).events.forEach((event) => dispatch(event));
        }
        draw();
    });

    screenEl.addEventListener('wheel', (e) => {
        if (document.activeElement !== screenEl) return;
        const cell = cellAt(e);
        if (!cell) return;
        const [event] = parseInputSequence(`\x1b[<${e.deltaY < 0 ? 64 : 65};${cell.x};${cell.y}M`).events;
        if (event && dispatch(event) === 'handled') { e.preventDefault(); draw(); }
    }, { passive: false });

    for (const button of buttons) {
        button.addEventListener('click', () => load(DEMOS.find((d) => d.id === button.dataset.demo)!, true));
    }
    root.querySelector('[data-pg-reset]')!.addEventListener('click', () => load(current, true));
    window.addEventListener('hashchange', () => {
        const demo = DEMOS.find((d) => d.id === location.hash.slice(1));
        if (demo && demo !== current) load(demo);
    });

    // Like the TUI's refreshInterval: redraw when timers marked something dirty
    setInterval(() => { if (component && !document.hidden && isTreeDirty(component)) draw(); }, 100);

    root.classList.add('is-ready');
    load(DEMOS.find((d) => d.id === location.hash.slice(1)) ?? DEMOS[0]);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();

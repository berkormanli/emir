// Playground demos. Each region below is shown on the playground page as the
// source of its demo, so keep them readable: they are what visitors copy.
//
// `log(message)` writes to the page's event panel, and `onKey(combo, fn)`
// works like `tui.onKey()`: it runs before the focused component.

import {
    Menu, Form, TextInput, PasswordInput, NumberInput, SelectField, CheckboxField,
    Table, Dialog, ProgressBar, BarChart, LineChart, Sparkline, Box, Flex, Grid,
    type BaseComponent
} from '../../../src/index';
// Users import these from 'emir/experimental'. The playground imports their module
// directly so the browser bundle leaves out the Node-only audio cues.
import { CommandPalette, Tree } from '../../../src/tui/components/productivity/index';
import { Checklist } from '../../../examples/custom-component';

export interface DemoContext {
    log: (message: string) => void;
    onKey: (combo: string, handler: () => void) => void;
    every: (ms: number, fn: () => void) => void;
    size: { width: number; height: number };
}

// #region menu
export function menuDemo({ log }: DemoContext) {
    const menu = new Menu('main', [
        { id: 'new', label: 'New file', shortcut: 'N' },
        { id: 'recent', label: 'Open recent', subItems: [
            { id: 'notes', label: 'notes.md' },
            { id: 'todo', label: 'todo.txt' },
            { id: 'older', label: 'Older', subItems: [{ id: 'log', label: 'build.log' }] }
        ] },
        { id: 'save', label: 'Save', shortcut: 'S', description: 'Write changes to disk' },
        { id: 'sep', label: '', separator: true },
        { id: 'quit', label: 'Quit', shortcut: 'Q' }
    ], { title: 'File', showDescriptions: true });

    menu.setSize({ width: 40, height: 10 });
    menu.setOnSelect((item) => log(`selected "${item.id}"`));
    menu.setOnNavigate((path) => log(`path: ${path.map((i) => i.label).join(' › ') || 'top level'}`));
    menu.setOnCancel(() => log('cancelled (Esc at the top level)'));
    return menu;
}
// #endregion menu

// #region form
export function formDemo({ log }: DemoContext) {
    const form = new Form('signup', [
        new TextInput('name', 'Name', '', { required: true, placeholder: 'Ada Lovelace' }),
        new PasswordInput('password', 'Password', '', { minLength: 8 }),
        new NumberInput('age', 'Age', 36, { min: 0, max: 150 }),
        new SelectField('editor', 'Editor', ['Vim', 'Emacs', 'Helix', 'VS Code'], 'Helix'),
        new CheckboxField('tos', 'Terms', false, { text: 'I accept the terms', required: true })
    ], { title: 'Sign up', submitText: 'Save' });

    form.setSize({ width: 46, height: 20 });
    form.setOnSubmit((data) => log(`submitted ${JSON.stringify({ ...data, password: '•'.repeat(String(data.password).length) })}`));
    form.setOnCancel(() => log('cancelled'));
    return form;
}
// #endregion form

// #region table
export function tableDemo({ log, onKey }: DemoContext) {
    const rows = [
        { name: 'ada', language: 'TypeScript', commits: 412, open: 3 },
        { name: 'grace', language: 'Rust', commits: 318, open: 0 },
        { name: 'linus', language: 'C', commits: 97, open: 12 },
        { name: 'margaret', language: 'Go', commits: 256, open: 1 },
        { name: 'alan', language: 'Python', commits: 183, open: 5 },
        { name: 'barbara', language: 'Zig', commits: 74, open: 2 }
    ];
    const table = new Table('people', [
        { key: 'name', header: 'Name', width: 12 },
        { key: 'language', header: 'Language', width: 12 },
        { key: 'commits', header: 'Commits', align: 'right', width: 9 },
        { key: 'open', header: 'Open', align: 'right', width: 6, color: (v) => (v > 4 ? 1 : 7) }
    ], rows, { selectable: true, sortable: true });

    table.setSize({ width: 46, height: 12 });
    table.setOnSelect((row) => log(`selected ${row.name} (${row.commits} commits)`));

    // Sorting from code, bound to a shortcut like tui.onKey()
    const keys = ['name', 'commits', 'open'];
    let sort = 0;
    onKey('s', () => {
        sort = (sort + 1) % keys.length;
        table.sortBy(keys[sort], keys[sort] === 'name' ? 'asc' : 'desc');
        log(`sorted by ${keys[sort]}`);
    });
    return table;
}
// #endregion table

// #region dialog
export function dialogDemo({ log, size }: DemoContext) {
    const dialog = new Dialog('confirm', {
        type: 'confirm',
        title: 'Delete branch',
        message: 'Delete feature/playground? This cannot be undone.',
        buttons: 'yes-no'
    });
    dialog.setOnResult((result) => {
        log(`result: ${result.buttonId}`);
        dialog.show(); // show it again so you can keep trying
    });
    dialog.updateScreenSize(size); // the TUI does this for you
    dialog.show();
    return dialog;
}
// #endregion dialog

// #region prompt
export function promptDemo({ log, size }: DemoContext) {
    const dialog = new Dialog('rename', {
        type: 'prompt',
        title: 'Rename file',
        message: 'New name for notes.md:',
        inputDefaultValue: 'notes.md',
        buttons: 'ok-cancel',
        inputValidation: (value) => (/^[\w.-]+$/.test(value) ? true : 'Letters, digits, dots and dashes only')
    });
    dialog.setOnResult((result) => {
        log(result.buttonId === 'ok' ? `renamed to "${result.inputValue}"` : 'cancelled');
        dialog.show();
    });
    dialog.updateScreenSize(size);
    dialog.show();
    return dialog;
}
// #endregion prompt

// #region progress
export function progressDemo({ onKey, every, log }: DemoContext) {
    const styles = ['bar', 'blocks', 'line', 'dots'] as const;
    const bars = styles.map((style) => new ProgressBar(style, { style, width: 44, showPercentage: true, label: style.padEnd(7) }));
    const spinner = new ProgressBar('spinner', { indeterminate: true, style: 'spinner', label: 'Waiting for the build' });

    let progress = 35;
    const update = () => bars.forEach((bar) => bar.setProgress(progress));
    update();
    onKey('right', () => { progress = Math.min(100, progress + 5); update(); });
    onKey('left', () => { progress = Math.max(0, progress - 5); update(); });
    every(400, () => { if (progress === 100) log('done'); });

    const column = new Flex('bars', { direction: 'column', gap: 1 });
    [...bars, spinner].forEach((component) => column.addFlexItem({ component }));
    column.setSize({ width: 60, height: 9 });
    return column;
}
// #endregion progress

// #region charts
export function chartsDemo({ every, size }: DemoContext) {
    const bars = new BarChart('sales', [
        { label: 'Q1', value: 12 }, { label: 'Q2', value: 18 }, { label: 'Q3', value: 9 }, { label: 'Q4', value: 15 }
    ], { title: 'Sales', showBarValues: true }, { width: 34, height: 13 });

    const line = new LineChart('latency', [
        { label: 'Mon', value: 120 }, { label: 'Tue', value: 95 }, { label: 'Wed', value: 140 },
        { label: 'Thu', value: 80 }, { label: 'Fri', value: 110 }
    ], { title: 'Latency (ms)', interpolation: 'linear', showGrid: false }, { width: 38, height: 13 });

    // A live sparkline: new data, markDirty(), next frame
    const cpu = [3, 5, 2, 8, 6, 4, 5, 7, 3, 2, 4, 6, 8, 5, 3];
    const spark = new Sparkline('cpu', cpu, { showMin: true, showMax: true, prefix: 'cpu ' }, 60);
    every(700, () => {
        cpu.push(Math.round(1 + Math.random() * 8));
        cpu.shift();
        spark.setData(cpu);
    });

    const grid = new Grid('dashboard', { columns: '1fr 1fr', rows: '13 2', gap: 1 });
    grid.addGridItem({ component: bars, column: 0, row: 0 });
    grid.addGridItem({ component: line, column: 1, row: 0 });
    grid.addGridItem({ component: spark, column: 0, row: 1, columnSpan: 2 });
    grid.setSize({ width: size.width, height: 16 });
    return grid;
}
// #endregion charts

// #region layout
export function layoutDemo({ onKey, log, size }: DemoContext) {
    const panel = (id: string, title: string, text: string) => {
        const box = new Box(id, { border: true, borderStyle: 'rounded', title, padding: [0, 1] });
        box.setContent(text);
        return box;
    };
    const layout = new Flex('layout', { direction: 'row', gap: 1 });
    layout.addFlexItem({ component: panel('nav', 'nav', 'flexGrow: 1'), flexGrow: 1 });
    layout.addFlexItem({ component: panel('main', 'content', 'flexGrow: 2'), flexGrow: 2 });
    layout.addFlexItem({ component: panel('side', 'aside', 'basis 14'), flexBasis: 14 });
    layout.setSize({ width: size.width, height: size.height });

    let column = false;
    onKey('d', () => {
        column = !column;
        layout.setFlexOptions({ direction: column ? 'column' : 'row' });
        log(`direction: ${column ? 'column' : 'row'}`);
    });
    let gap = 1;
    onKey('+', () => { gap = Math.min(6, gap + 1); layout.setFlexOptions({ gap }); log(`gap: ${gap}`); });
    onKey('-', () => { gap = Math.max(0, gap - 1); layout.setFlexOptions({ gap }); log(`gap: ${gap}`); });
    return layout;
}
// #endregion layout

// #region custom
export function customDemo({ onKey, log, size }: DemoContext) {
    // Checklist is the component from examples/custom-component.ts
    const today = new Checklist('today', 'Today', [
        { label: 'Write the release notes', done: false },
        { label: 'Review the open pull request', done: true },
        { label: 'Reply to issue reports', done: false }
    ]);
    const later = new Checklist('later', 'Later', [
        { label: 'Profile the diff renderer', done: false },
        { label: 'Add a Windows CI job', done: false }
    ]);
    for (const list of [today, later]) {
        list.setOnChange((items) => log(`${list.id}: ${items.filter((i) => i.done).length}/${items.length} done`));
    }

    const layout = new Flex('layout', { direction: 'row', gap: 2 });
    layout.addFlexItem({ component: today, flexGrow: 1 });
    layout.addFlexItem({ component: later, flexGrow: 1 });
    layout.setSize({ width: size.width, height: 8 });

    // Containers don't move focus between their children: the app does
    const lists = [today, later];
    let active = 0;
    today.focus();
    onKey('tab', () => {
        lists[active].blur();
        active = (active + 1) % lists.length;
        lists[active].focus();
    });
    return layout;
}
// #endregion custom

// #region palette
export function paletteDemo({ log }: DemoContext) {
    const palette = new CommandPalette('palette', { x: 0, y: 0 }, { width: 56, height: 14 }, {
        placeholder: 'Type a command…'
    });
    const command = (id: string, title: string, category: string, shortcut?: string[]) =>
        ({ id, title, category, shortcut, action: () => log(`ran "${title}"`) });
    palette.registerCommands([
        command('open', 'Open file', 'File', ['ctrl', 'o']),
        command('save', 'Save all', 'File', ['ctrl', 's']),
        command('theme', 'Toggle dark theme', 'View'),
        command('split', 'Split editor right', 'View', ['ctrl', '\\']),
        command('deploy', 'Deploy to staging', 'Tasks'),
        command('test', 'Run tests', 'Tasks', ['ctrl', 't']),
        command('logs', 'Show build logs', 'Tasks')
    ]);
    palette.show();
    return palette;
}
// #endregion palette

// #region tree
export function treeDemo(_: DemoContext) {
    const tree = new Tree('files', { x: 0, y: 0 }, { width: 40, height: 14 }, { showIcons: true, showLines: true });
    tree.setNodes([
        { id: 'src', label: 'src', expanded: true, children: [
            { id: 'cli', label: 'cli.ts' },
            { id: 'tui', label: 'tui', children: [
                { id: 'menu', label: 'menu.ts' },
                { id: 'form', label: 'form.ts' },
                { id: 'table', label: 'table.ts' }
            ] },
            { id: 'index', label: 'index.ts' }
        ] },
        { id: 'examples', label: 'examples', children: [{ id: 'hybrid', label: 'hybrid-cli-example.ts' }] },
        { id: 'readme', label: 'README.md' }
    ]);
    return tree;
}
// #endregion tree

export type DemoFactory = (context: DemoContext) => BaseComponent;

#!/usr/bin/env bun

/**
 * emir v0.3.1 — interactive test harness ("kitchen sink").
 *
 * Run interactively (full-screen TUI covering all 14 demo screens):
 *   bun run demo:all
 *
 * Run non-interactive smoke test (instantiates & renders all 14 screens):
 *   bun run demo:all -- smoke
 *
 * Test CLI option parsing:
 *   bun run demo:all -- cli-test -vf --tag alpha --tag beta -- --not-a-flag
 *
 * Test HybridCLI interactive command mode:
 *   bun run demo:all -- -i
 *   bun run demo:all -- -i greet
 */

import { Command } from '../src/cli';
import {
    AnsiUtils,
    BaseComponent,
    Box,
    Button,
    Flex,
    Grid,
    KeyHints,
    ProgressBar,
    ScrollView,
    Spinner,
    SplitPane,
    TaskList,
    TUI,
    Text,
    ThemeManager,
    type Component
} from '../src/tui';
import {
    Autocomplete,
    CheckboxField,
    ColorPicker,
    DatePicker,
    Form,
    MultiSelect,
    NumberInput,
    PasswordInput,
    SelectField,
    TextArea,
    TextInput
} from '../src/forms';
import {
    Accordion,
    Breadcrumb,
    CommandPalette,
    Dialog,
    DiffView,
    DraggableList,
    FilePicker,
    JsonViewer,
    LogLevel,
    LogViewer,
    MarkdownView,
    Menu,
    Sidebar,
    StatusBar,
    TabBar,
    Table,
    Toast,
    ToastManager,
    ToastType,
    Tree,
    VirtualizedTable
} from '../src/widgets';
import {
    BarChart,
    GaugeChart,
    Heatmap,
    LineChart,
    ScatterChart,
    Sparkline,
    StackedAreaChart,
    StreamingChart
} from '../src/charts';
import { ConfirmCommand, FormCommand, HybridCLI } from '../src/hybrid';

interface DemoHandle {
    component: Component;
    destroy?: () => void;
}

interface DemoContext {
    notify: (message: string, type?: ToastType, title?: string) => void;
    setStatus: (message: string) => void;
    focusMenu: () => void;
}

interface DemoSpec {
    id: string;
    label: string;
    create: (ctx: DemoContext) => DemoHandle;
}

const THEMES = ['Dark', 'Light', 'High Contrast', 'Minimal'] as const;

function makeDemos(): DemoSpec[] {
    return [
        {
            id: 'primitives',
            label: '01. Primitives & Feedback',
            create: ({ notify, setStatus }) => {
                let clicks = 0;
                const col = new Flex('d-primitives', { direction: 'column', gap: 1, padding: [0, 1] });
                const heading = new Text('p-head', {
                    text: 'Primitives & Feedback (emir/tui)',
                    bold: true,
                    color: 'primary'
                }, undefined, { width: 50, height: 1 });
                const prose = new Text('p-prose', {
                    text: 'Use Tab to move between buttons and controls. Press Enter or Space (or click) to increment the counter, cycle the spinner status, and advance the task list.'
                }, undefined, { width: 54, height: 3 });

                const spinner = new Spinner('p-spin', {
                    label: 'Bundling emir...',
                    style: 'dots',
                    showElapsed: true,
                    autoStart: true
                }, undefined, { width: 44, height: 1 });

                const bar = new ProgressBar('p-bar', {
                    width: 44,
                    label: 'Progress',
                    showPercentage: true
                }, undefined, { width: 44, height: 2 });
                bar.setProgress(35);

                const tasks = new TaskList('p-tasks', {
                    title: 'Release Checklist',
                    showBorder: true,
                    showElapsed: true,
                    autoAnimate: true,
                    tasks: [
                        { id: 'type', title: 'TypeScript strict check', status: 'success', startedAt: Date.now() - 1800, finishedAt: Date.now() - 400 },
                        { id: 'lint', title: 'Biome lint & format', status: 'success', startedAt: Date.now() - 900, finishedAt: Date.now() - 200 },
                        {
                            id: 'test',
                            title: 'Test suites',
                            status: 'running',
                            startedAt: Date.now(),
                            subtasks: [
                                { id: 'unit', title: 'Unit tests (52 files)', status: 'success' },
                                { id: 'e2e', title: 'PTY E2E tests', status: 'running', startedAt: Date.now() }
                            ]
                        },
                        { id: 'pub', title: 'Publish package', status: 'pending' }
                    ]
                }, undefined, { width: 52, height: 8 });

                const btnRow = new Flex('p-btns', { direction: 'row', gap: 2 }, undefined, { width: 52, height: 3 });
                const primaryBtn = new Button('p-btn-inc', {
                    label: 'Step Task',
                    variant: 'primary',
                    border: true,
                    onPress: () => {
                        clicks++;
                        const pct = Math.min(100, (clicks * 20) % 120);
                        bar.setProgress(pct);
                        if (clicks % 4 === 1) {
                            spinner.succeed(`Step ${clicks} ok`);
                            tasks.completeTask('e2e', '6/6');
                            tasks.completeTask('test', 'passed');
                            tasks.startTask('pub');
                        } else if (clicks % 4 === 2) {
                            spinner.warn(`Step ${clicks} warning`);
                            tasks.failTask('pub', 'dry-run');
                        } else if (clicks % 4 === 3) {
                            spinner.fail(`Step ${clicks} failed`);
                            tasks.skipTask('pub', 'skipped');
                        } else {
                            spinner.reset();
                            spinner.start('Bundling emir...');
                            tasks.startTask('test');
                            tasks.startTask('e2e');
                        }
                        notify(`Button pressed (${clicks}x) — progress ${pct}%`, ToastType.INFO, 'Button');
                        setStatus(`Clicks: ${clicks} · Progress: ${pct}%`);
                    }
                });
                const toastBtn = new Button('p-btn-toast', {
                    label: 'Fire Toast',
                    variant: 'success',
                    border: true,
                    onPress: () => notify('Hello from emir v0.3.1!', ToastType.SUCCESS, 'Toast')
                });
                const dangerBtn = new Button('p-btn-reset', {
                    label: 'Reset',
                    variant: 'danger',
                    border: true,
                    onPress: () => {
                        clicks = 0;
                        bar.setProgress(0);
                        spinner.reset('Reset');
                        spinner.start('Bundling emir...');
                        notify('Reset demo state', ToastType.WARNING);
                    }
                });
                btnRow.addFlexItem({ component: primaryBtn, flexGrow: 1 });
                btnRow.addFlexItem({ component: toastBtn, flexGrow: 1 });
                btnRow.addFlexItem({ component: dangerBtn, flexGrow: 1 });

                col.addFlexItem({ component: heading, flexBasis: 1, flexShrink: 0 });
                col.addFlexItem({ component: prose, flexBasis: 3, flexShrink: 0 });
                col.addFlexItem({ component: btnRow, flexBasis: 3, flexShrink: 0 });
                col.addFlexItem({ component: spinner, flexBasis: 1, flexShrink: 0 });
                col.addFlexItem({ component: bar, flexBasis: 2, flexShrink: 0 });
                col.addFlexItem({ component: tasks, flexGrow: 1 });

                return {
                    component: col,
                    destroy: () => {
                        spinner.destroy();
                        bar.destroy();
                        tasks.destroy();
                    }
                };
            }
        },
        {
            id: 'scroll-grid',
            label: '02. ScrollView & Grid',
            create: () => {
                const lines = Array.from({ length: 40 }, (_, i) =>
                    `Line ${String(i + 1).padStart(2, '0')}: Scroll with ↑/↓, j/k, PgUp/PgDn, g/G, or mouse wheel — wide: 日本語`
                );
                const sv = new ScrollView('sv-demo', {
                    title: 'ScrollView (stickyBottom)',
                    showBorder: true,
                    showScrollbar: true,
                    stickyBottom: true,
                    content: lines
                });

                const grid = new Grid('grid-demo', {
                    columns: '1fr 1fr',
                    rows: '1fr 1fr',
                    gap: 1,
                    border: true,
                    title: 'Grid (2x2)'
                });
                grid.focusable = false;
                const tiles = [
                    { id: 'g1', title: 'Single', style: 'single' as const, body: 'Top-left tile\n(1fr × 1fr)' },
                    { id: 'g2', title: 'Rounded', style: 'rounded' as const, body: 'Top-right tile\nBorder: rounded' },
                    { id: 'g3', title: 'Double', style: 'double' as const, body: 'Bottom-left tile\nBorder: double' },
                    { id: 'g4', title: 'Thick', style: 'thick' as const, body: 'Bottom-right tile\nBorder: thick' }
                ];
                tiles.forEach((t, idx) => {
                    const box = new Box(t.id, { border: true, borderStyle: t.style, title: t.title, padding: [0, 1] });
                    box.focusable = false;
                    box.setContent(t.body);
                    grid.addGridItem({ component: box, column: idx % 2, row: Math.floor(idx / 2) });
                });

                const split = new SplitPane('sv-split', {
                    orientation: 'vertical',
                    splitRatio: 0.52,
                    firstPane: sv,
                    secondPane: grid
                });
                return { component: split };
            }
        },
        {
            id: 'form',
            label: '03. Form & Validation',
            create: ({ notify, setStatus, focusMenu }) => {
                const form = new Form('demo-form', [
                    new TextInput('name', 'Name', 'Ada Lovelace', { required: true, placeholder: 'Full name (supports paste)' }),
                    new PasswordInput('password', 'Password', '', { minLength: 6, placeholder: 'Min 6 chars' }),
                    new NumberInput('port', 'Port', 3000, { min: 1, max: 65535 }),
                    new SelectField('runtime', 'Runtime', ['Bun', 'Node 22', 'Node 20', 'Node 18'], 'Bun', { required: true }),
                    new CheckboxField('confirm', 'Accept', true, { text: 'Enable strict mode', required: true })
                ], { title: 'Form (Tab fields · Enter submit · Esc menu)', showBorder: true, submitText: 'Save' });

                form.setOnSubmit((data) => {
                    const summary = `${String(data.name)} · ${String(data.runtime)}:${String(data.port)}`;
                    notify(summary, ToastType.SUCCESS, 'Form submitted');
                    setStatus(`Saved: ${summary}`);
                });
                form.setOnCancel(() => {
                    notify('Form cancelled', ToastType.INFO);
                    focusMenu();
                });

                return { component: form };
            }
        },
        {
            id: 'textarea-multi',
            label: '04. TextArea & MultiSelect',
            create: ({ notify, setStatus }) => {
                const area = new TextArea('demo-ta', {
                    title: 'TextArea (Ctrl+Enter submits, paste works)',
                    showBorder: true,
                    showLineNumbers: true,
                    value: 'Try editing multiple lines here.\nPaste a paragraph with bracketed paste!\nPress Ctrl+Enter to submit.',
                    onSubmit: (val) => {
                        const lineCount = val.split('\n').length;
                        notify(`Submitted ${lineCount} line(s), ${val.length} chars`, ToastType.SUCCESS, 'TextArea');
                        setStatus(`TextArea submitted: ${lineCount} lines`);
                    }
                });

                const multi = new MultiSelect('demo-ms', {
                    title: 'MultiSelect (Space, Ctrl+A, / filter)',
                    showBorder: true,
                    searchable: true,
                    minSelected: 1,
                    maxSelected: 3,
                    items: [
                        { label: 'emir/cli', value: 'cli', description: '12.5 KB' },
                        { label: 'emir/tui', value: 'tui', description: '173.9 KB' },
                        { label: 'emir/forms', value: 'forms', description: '151.3 KB' },
                        { label: 'emir/widgets', value: 'widgets', description: '371.3 KB' },
                        { label: 'emir/charts', value: 'charts', description: '149.9 KB' },
                        { label: 'emir/hybrid', value: 'hybrid', description: '248.9 KB' }
                    ],
                    selected: ['cli', 'tui'],
                    onSubmit: (values) => {
                        const msg = values.join(', ');
                        notify(`Selected: ${msg}`, ToastType.SUCCESS, 'MultiSelect');
                        setStatus(`MultiSelect: ${msg}`);
                    }
                });

                return {
                    component: new SplitPane('ta-ms-split', {
                        orientation: 'horizontal',
                        splitRatio: 0.5,
                        firstPane: area,
                        secondPane: multi
                    })
                };
            }
        },
        {
            id: 'pickers',
            label: '05. Autocomplete, Date & Color',
            create: ({ notify, setStatus }) => {
                const ac = new Autocomplete('demo-ac', {
                    title: 'Autocomplete (fuzzy + custom)',
                    allowCustom: true,
                    items: [
                        { label: 'main', value: 'main', description: 'default branch' },
                        { label: 'feature/subpath-modules', value: 'subpaths', keywords: ['chunks', 'split'] },
                        { label: 'feature/markdown-view', value: 'markdown', keywords: ['md', 'docs'] },
                        { label: 'feature/diff-viewer', value: 'diff', keywords: ['patch', 'git'] },
                        { label: 'release/v0.3.1', value: 'v0.3.1', description: 'latest tag' }
                    ],
                    onSelect: (val) => {
                        notify(`Picked: ${val}`, ToastType.SUCCESS, 'Autocomplete');
                        setStatus(`Autocomplete: ${val}`);
                    }
                });

                const dp = new DatePicker('demo-dp', { format: 'YYYY-MM-DD', showWeekNumbers: true, highlightToday: true });
                const cp = new ColorPicker('demo-cp', { format: 'hex', showPreview: true, showPalette: true });
                cp.setColor('#3aa0ff');

                const bottom = new SplitPane('pick-bottom', {
                    orientation: 'vertical',
                    splitRatio: 0.48,
                    firstPane: dp,
                    secondPane: cp
                });

                const col = new Flex('pick-col', { direction: 'column', gap: 1 });
                col.addFlexItem({ component: ac, flexBasis: 8, flexShrink: 0 });
                col.addFlexItem({ component: bottom, flexGrow: 1 });
                return { component: col };
            }
        },
        {
            id: 'menu-table',
            label: '06. Menu & Table',
            create: ({ notify, setStatus }) => {
                const menu = new Menu('demo-menu', [
                    {
                        id: 'project',
                        label: 'Project',
                        subItems: [
                            { id: 'build', label: 'Build', shortcut: 'B', description: 'Bundle all subpaths' },
                            { id: 'test', label: 'Test', shortcut: 'T', description: 'Run unit & E2E suites' },
                            {
                                id: 'release',
                                label: 'Release',
                                subItems: [
                                    { id: 'patch', label: 'Patch' },
                                    { id: 'minor', label: 'Minor' }
                                ]
                            }
                        ]
                    },
                    { id: 'sep', label: '', separator: true },
                    { id: 'docs', label: 'Open Docs', shortcut: 'D' }
                ], { title: 'Nested Menu', showBorder: true, showDescriptions: true });
                menu.setOnSelect((item) => {
                    notify(`Menu selected: ${item.label}`, ToastType.INFO);
                    setStatus(`Menu: ${item.label}`);
                });

                const table = new Table('demo-table', [
                    { key: 'pkg', header: 'Subpath' },
                    { key: 'exports', header: 'Exports', align: 'right' },
                    { key: 'size', header: 'Loaded KB', align: 'right' }
                ], [
                    { pkg: 'emir/cli', exports: 5, size: '12.5' },
                    { pkg: 'emir/charts', exports: 41, size: '149.9' },
                    { pkg: 'emir/forms', exports: 30, size: '151.3' },
                    { pkg: 'emir/tui', exports: 92, size: '173.9' },
                    { pkg: 'emir/hybrid', exports: 13, size: '248.9' },
                    { pkg: 'emir/widgets', exports: 89, size: '371.3' }
                ], { selectable: true, sortable: true, alternateRowColor: true });
                table.setOnSelect((row) => {
                    notify(`Row: ${String(row.pkg)} (${String(row.size)} KB)`, ToastType.INFO, 'Table');
                });

                return {
                    component: new SplitPane('mt-split', {
                        orientation: 'vertical',
                        splitRatio: 0.42,
                        firstPane: menu,
                        secondPane: table
                    })
                };
            }
        },
        {
            id: 'virtual-table',
            label: '07. VirtualizedTable (5k rows)',
            create: () => {
                const vt = new VirtualizedTable('demo-vt', [
                    { id: 'id', title: 'ID', width: 8, align: 'right' },
                    { id: 'service', title: 'Service', width: 16 },
                    { id: 'status', title: 'Status', width: 10 },
                    { id: 'latency', title: 'Latency', width: 12, align: 'right' }
                ]);
                const services = ['api', 'auth', 'billing', 'worker', 'search', 'cache'];
                const rows = Array.from({ length: 5000 }, (_, i) => ({
                    id: String(i + 1),
                    data: {
                        id: i + 1,
                        service: services[i % services.length],
                        status: i % 17 === 0 ? 'WARN' : 'OK',
                        latency: `${(i * 7) % 240 + 4} ms`
                    }
                }));
                vt.setItems(rows);
                return { component: vt };
            }
        },
        {
            id: 'nav-lists',
            label: '08. Navigation & Lists',
            create: ({ notify }) => {
                const tabs = new TabBar('demo-tabs', {
                    tabs: [
                        { id: 'overview', label: 'Overview' },
                        { id: 'sections', label: 'Sections', badge: 3 },
                        { id: 'settings', label: 'Settings', closable: false }
                    ]
                });
                const crumbs = new Breadcrumb('demo-crumbs', {
                    items: [
                        { id: 'root', label: 'emir' },
                        { id: 'src', label: 'src' },
                        { id: 'widgets', label: 'widgets', active: true }
                    ]
                });

                const accordion = new Accordion('demo-acc', {
                    items: [
                        { id: 'a1', title: 'Subpath Modules', content: 'Import from emir/cli, emir/tui, emir/forms, emir/widgets, emir/charts, or emir/hybrid.', expanded: true },
                        { id: 'a2', title: 'Zero Runtime Deps', content: 'Built strictly with standard APIs for Bun 1.0+ and Node.js 18+.' },
                        { id: 'a3', title: 'Bracketed Paste', content: 'Paste safely into forms, TextArea, MultiSelect, Autocomplete, Tree, LogViewer, and FilePicker.' }
                    ]
                });

                const sidebar = new Sidebar('demo-side', {
                    position: 'left',
                    width: 20,
                    items: [
                        { id: 's1', label: 'Dashboard', active: true, action: () => notify('Sidebar: Dashboard', ToastType.INFO) },
                        { id: 's2', label: 'Deployments', badge: 2, action: () => notify('Sidebar: Deployments', ToastType.INFO) },
                        { id: 's3', label: 'Alerts', badge: 1, action: () => notify('Sidebar: Alerts', ToastType.WARNING) }
                    ]
                });

                const list = new DraggableList('demo-drag', {
                    multiSelect: true,
                    items: [
                        { id: 'd1', text: '1. Parse CLI args (Ctrl+D reorder)' },
                        { id: 'd2', text: '2. Initialize TerminalController' },
                        { id: 'd3', text: '3. Render root Flex/SplitPane' },
                        { id: 'd4', text: '4. Restore terminal on exit' }
                    ]
                });

                const rightSplit = new SplitPane('nav-right', {
                    orientation: 'horizontal',
                    splitRatio: 0.55,
                    firstPane: accordion,
                    secondPane: list
                });
                const body = new SplitPane('nav-body', {
                    orientation: 'vertical',
                    splitRatio: 0.3,
                    firstPane: sidebar,
                    secondPane: rightSplit
                });

                const col = new Flex('nav-col', { direction: 'column', gap: 0 });
                col.addFlexItem({ component: tabs, flexBasis: 1, flexShrink: 0 });
                col.addFlexItem({ component: crumbs, flexBasis: 1, flexShrink: 0 });
                col.addFlexItem({ component: body, flexGrow: 1 });
                return { component: col };
            }
        },
        {
            id: 'tree-logs',
            label: '09. Tree & LogViewer',
            create: () => {
                const tree = new Tree('demo-tree', {
                    searchable: true,
                    showLines: true,
                    nodes: [
                        {
                            id: 'src',
                            label: 'src',
                            expanded: true,
                            children: [
                                { id: 'cli', label: 'cli.ts' },
                                { id: 'tui', label: 'tui.ts' },
                                { id: 'forms', label: 'forms.ts' },
                                { id: 'widgets', label: 'widgets.ts' },
                                { id: 'charts', label: 'charts.ts' },
                                { id: 'hybrid', label: 'hybrid.ts' }
                            ]
                        },
                        { id: 'pkg', label: 'package.json' },
                        { id: 'readme', label: 'README.md' }
                    ]
                });

                const logs = new LogViewer('demo-logs', { showSource: true, wrapLines: false, followTail: true });
                logs.addLogMessage(LogLevel.INFO, 'Server listening on :3000', 'http');
                logs.addLogMessage(LogLevel.DEBUG, 'Loaded 8 entry points', 'core');
                logs.addLogMessage(LogLevel.WARN, 'High memory usage: 78%', 'monitor');
                logs.addLogMessage(LogLevel.ERROR, 'Retry #1 for cache connection', 'redis');
                let tick = 0;
                const timer = setInterval(() => {
                    tick++;
                    logs.addLogMessage(
                        tick % 5 === 0 ? LogLevel.WARN : LogLevel.INFO,
                        `Heartbeat #${tick} — ok`,
                        'health'
                    );
                }, 2500);
                if (typeof timer.unref === 'function') timer.unref();

                return {
                    component: new SplitPane('tl-split', {
                        orientation: 'vertical',
                        splitRatio: 0.36,
                        firstPane: tree,
                        secondPane: logs
                    }),
                    destroy: () => clearInterval(timer)
                };
            }
        },
        {
            id: 'markdown',
            label: '10. MarkdownView',
            create: () => {
                const md = [
                    '# emir v0.3.1',
                    '',
                    'Zero-dependency terminal **Markdown** viewer with *inline* formatting, ~~strikethrough~~, `inline code`, and [links](https://emir.pulsarsoftwares.com).',
                    '',
                    '> Press j/k, ↑/↓, PgUp/PgDn, g/G, or use your mouse wheel to scroll.',
                    '',
                    '## Checklist',
                    '- [x] Grouped subpath modules (`emir/cli` is **12.5 KB**)',
                    '- [x] Tier 1 core primitives & form controls',
                    '- [x] Tier 3 developer viewers & FilePicker',
                    '- [ ] Build something awesome',
                    '',
                    '## Subpaths',
                    '| Entry | Role |',
                    '| --- | --- |',
                    '| `emir/cli` | CLI parser |',
                    '| `emir/tui` | Core, layouts, primitives |',
                    '| `emir/forms` | Forms, pickers, Autocomplete |',
                    '| `emir/widgets` | Menus, tables, viewers, FilePicker |',
                    '| `emir/charts` | All 9 chart components |',
                    '| `emir/hybrid` | HybridCLI |',
                    '',
                    '```ts',
                    "import { MarkdownView } from 'emir/widgets';",
                    "const view = new MarkdownView('docs', '# Hello');",
                    '```',
                    '',
                    '---',
                    '',
                    'End of document.'
                ].join('\n');
                return {
                    component: new MarkdownView('demo-md', {
                        markdown: md,
                        title: 'MarkdownView',
                        showBorder: true,
                        showScrollbar: true,
                        padding: 1
                    })
                };
            }
        },
        {
            id: 'diff',
            label: '11. DiffView',
            create: () => {
                const before = [
                    "import { CLI, TUI } from 'emir';",
                    '',
                    'export function start() {',
                    '  const cli = new CLI("app", "0.1.0", "Demo");',
                    '  console.log("starting...");',
                    '  return cli;',
                    '}',
                    '',
                    '// footer line 1',
                    '// footer line 2',
                    '// footer line 3',
                    '// footer line 4',
                    'export const version = "0.1.0";'
                ].join('\n');
                const after = [
                    "import { CLI } from 'emir/cli';",
                    "import { TUI } from 'emir/tui';",
                    '',
                    'export function start() {',
                    '  const cli = new CLI("app", "0.3.1", "Modular demo");',
                    '  return cli;',
                    '}',
                    '',
                    '// footer line 1',
                    '// footer line 2',
                    '// footer line 3',
                    '// footer line 4',
                    'export const version = "0.3.1";'
                ].join('\n');

                return {
                    component: new DiffView('demo-diff', {
                        title: 'DiffView (m: split/unified, n/p: hunks)',
                        before,
                        after,
                        contextLines: 2
                    })
                };
            }
        },
        {
            id: 'json',
            label: '12. JsonViewer',
            create: ({ notify, setStatus }) => {
                const payload: Record<string, unknown> = {
                    name: 'emir',
                    version: '0.3.1',
                    runtimeDependencies: 0,
                    subpaths: ['cli', 'tui', 'forms', 'widgets', 'charts', 'hybrid'],
                    meta: {
                        strictTypeScript: true,
                        biomeLint: true,
                        stats: { unitTests: 1268, e2eTests: 13 }
                    }
                };
                payload.self = payload;

                return {
                    component: new JsonViewer('demo-json', {
                        title: 'JsonViewer (e/c expand/collapse, / search, Enter select)',
                        data: payload,
                        defaultExpandDepth: 2,
                        onSelect: (path) => {
                            notify(`Selected path: ${path}`, ToastType.INFO, 'JsonViewer');
                            setStatus(`JSON path: ${path}`);
                        }
                    })
                };
            }
        },
        {
            id: 'file-picker',
            label: '13. FilePicker',
            create: ({ notify, setStatus }) => {
                const fp = new FilePicker('demo-fp', {
                    title: 'FilePicker (Enter open, . hidden, / filter)',
                    directory: process.cwd(),
                    showSize: true,
                    onSelect: (entry) => {
                        notify(`Selected: ${entry.name}`, ToastType.SUCCESS, 'FilePicker');
                        setStatus(`File: ${entry.path}`);
                    },
                    onNavigate: (dir) => setStatus(`Dir: ${dir}`)
                });
                return { component: fp };
            }
        },
        {
            id: 'charts',
            label: '14. Charts Gallery',
            create: () => {
                const bar = new BarChart('c-bar', [
                    { label: 'cli', value: 12.5 },
                    { label: 'charts', value: 149.9 },
                    { label: 'forms', value: 151.3 },
                    { label: 'tui', value: 173.9 },
                    { label: 'hybrid', value: 248.9 },
                    { label: 'widgets', value: 371.3 }
                ], { title: 'Loaded KB per subpath', orientation: 'horizontal', showBarValues: true });

                const line = new LineChart('c-line', [
                    { label: 't0', value: 12, series: 'p50' },
                    { label: 't1', value: 18, series: 'p50' },
                    { label: 't2', value: 15, series: 'p50' },
                    { label: 't3', value: 24, series: 'p50' },
                    { label: 't4', value: 21, series: 'p50' }
                ], { title: 'Latency (ms)' });

                const spark = new Sparkline('c-spark', [3, 6, 4, 8, 5, 9, 7, 11, 8, 12], {
                    prefix: 'throughput ',
                    showMin: true,
                    showMax: true,
                    showLast: true
                }, 50);

                const gauge = new GaugeChart('c-gauge', {
                    label: 'CPU Load',
                    unit: '%',
                    min: 0,
                    max: 100,
                    value: 68,
                    orientation: 'horizontal',
                    animate: false
                });

                const heatmap = new Heatmap('c-heat', { showScale: true, showValues: true });
                const heatPoints = [];
                for (let y = 0; y < 5; y++) {
                    for (let x = 0; x < 7; x++) {
                        heatPoints.push({ x, y, value: (x * 11 + y * 17) % 100 });
                    }
                }
                heatmap.setData(heatPoints);

                const scatter = new ScatterChart('c-scatter', { xLabel: 'size', yLabel: 'ms', showRegression: true });
                scatter.addSeries({
                    name: 'runs',
                    data: [{ x: 1, y: 2 }, { x: 3, y: 5 }, { x: 5, y: 6 }, { x: 7, y: 9 }, { x: 9, y: 11 }]
                });

                const area = new StackedAreaChart('c-area', { xLabel: 'day', yLabel: 'req' });
                area.addSeries({ name: 'web', data: [{ x: 'Mon', y: 12 }, { x: 'Tue', y: 19 }, { x: 'Wed', y: 15 }, { x: 'Thu', y: 24 }] });
                area.addSeries({ name: 'api', data: [{ x: 'Mon', y: 8 }, { x: 'Tue', y: 11 }, { x: 'Wed', y: 14 }, { x: 'Thu', y: 18 }] });

                const streaming = new StreamingChart('c-stream', { updateInterval: 500, showStats: true });
                for (let i = 0; i < 12; i++) streaming.addDataPoint(40 + Math.sin(i * 0.6) * 20);
                const streamTimer = setInterval(() => {
                    streaming.addDataPoint(50 + Math.sin(Date.now() / 600) * 25 + (Math.random() - 0.5) * 15);
                }, 400);
                if (typeof streamTimer.unref === 'function') streamTimer.unref();

                const entries: Array<{ id: string; label: string; view: BaseComponent }> = [
                    { id: 'bar', label: 'Bar', view: bar },
                    { id: 'line', label: 'Line', view: line },
                    { id: 'spark', label: 'Spark', view: spark },
                    { id: 'gauge', label: 'Gauge', view: gauge },
                    { id: 'heat', label: 'Heat', view: heatmap },
                    { id: 'scatter', label: 'Scatter', view: scatter },
                    { id: 'area', label: 'Area', view: area },
                    { id: 'stream', label: 'Stream', view: streaming }
                ];

                for (const e of entries) e.view.focusable = false;

                let activeIdx = 0;
                const container = new Flex('charts-col', { direction: 'column', gap: 1 });
                const tabBar = new TabBar('charts-tabs', {
                    showCloseButtons: false,
                    tabs: entries.map((e) => ({ id: e.id, label: e.label }))
                });
                const slot = new Box('charts-slot', { border: true, title: 'Use ←/→ on tabs above' });
                slot.focusable = false;
                slot.addChild(entries[0].view);

                // Keep active chart synced with TabBar selection on render
                const origRender = container.render.bind(container);
                container.render = () => {
                    const activeId = tabBar.getActiveTab()?.id;
                    const nextIdx = entries.findIndex((e) => e.id === activeId);
                    if (nextIdx !== -1 && nextIdx !== activeIdx) {
                        slot.removeChild(entries[activeIdx].view.id);
                        activeIdx = nextIdx;
                        slot.addChild(entries[activeIdx].view);
                    }
                    return origRender();
                };

                container.addFlexItem({ component: tabBar, flexBasis: 1, flexShrink: 0 });
                container.addFlexItem({ component: slot, flexGrow: 1 });

                return {
                    component: container,
                    destroy: () => {
                        clearInterval(streamTimer);
                        streaming.destroy();
                    }
                };
            }
        }
    ];
}

async function runKitchenSink(): Promise<void> {
    const tui = new TUI('emir-test-all', '0.3.1', 'Interactive test harness', {
        renderMode: 'diff',
        mouse: true,
        bracketedPaste: true,
        exitProcess: false,
        exitOnEscape: false,
        refreshInterval: 120
    });

    if (!tui.terminal.isTUISupported()) {
        console.error(`Interactive mode unavailable: ${tui.terminal.getUnsupportedReason()}`);
        console.error('Tip: run `bun run demo:all -- smoke` to verify all 14 screens off-screen.');
        process.exitCode = 1;
        return;
    }

    const theme = ThemeManager.getInstance();
    let themeIdx = 0;
    const toastManager = new ToastManager({ position: 'top-right', maxToasts: 3, defaultDuration: 3500 });
    const toastOverlay = new Toast('global-toasts', { manager: toastManager });
    toastOverlay.setVisible(false);
    const origToastUpdate = toastOverlay.update.bind(toastOverlay);
    toastOverlay.update = () => {
        origToastUpdate();
        toastOverlay.setVisible(toastManager.getToasts().length > 0);
    };

    const notify = (message: string, type: ToastType = ToastType.INFO, title?: string) => {
        toastManager.show({ type, title, message });
        toastOverlay.setVisible(toastManager.getToasts().length > 0);
        tui.requestRender();
    };

    const status = new StatusBar('top-status', {
        items: [
            { id: 'demo', text: 'emir v0.3.1 test-all', position: 'left', color: 'primary' },
            { id: 'info', text: 'theme: Dark', position: 'center', color: 'textSecondary' },
            { id: 'help', text: 'Ctrl+P Palette · Ctrl+T Theme', position: 'right', color: 'info' }
        ]
    });

    const setStatus = (msg: string) => {
        status.updateItem('info', { text: `${THEMES[themeIdx]} · ${msg}` });
        tui.requestRender();
    };

    const demos = makeDemos();
    let activeHandle: DemoHandle | null = null;
    const split = new SplitPane('main-split', { orientation: 'vertical', splitRatio: 0.28 });

    const selectDemo = (id: string, focusRight = true) => {
        const spec = demos.find((d) => d.id === id);
        if (!spec) return;
        if (activeHandle?.destroy) activeHandle.destroy();
        activeHandle = spec.create({ notify, setStatus, focusMenu: () => { split.focusFirstPane(); tui.requestRender(); } });
        split.setSecondPane(activeHandle.component);
        status.updateItem('demo', { text: spec.label });
        if (focusRight) {
            split.focusSecondPane();
        } else {
            split.focusFirstPane();
        }
        tui.requestRender();
    };

    const menu = new Menu('demo-nav', demos.map((d) => ({ id: d.id, label: d.label })), {
        title: 'Demos (14)',
        showBorder: true,
        showShortcuts: false,
        maxVisibleItems: 20
    });
    menu.setOnSelect((item) => selectDemo(item.id, true));

    split.setFirstPane(menu);
    selectDemo(demos[0].id, false);

    const hints = new KeyHints('bottom-hints', {
        keyStyle: 'pill',
        hints: [
            { key: '↑/↓', label: 'Nav', priority: 10 },
            { key: 'Enter', label: 'Open', priority: 9 },
            { key: 'Tab', label: 'Pane', priority: 10 },
            { key: 'Ctrl+P', label: 'Palette', priority: 9 },
            { key: 'Ctrl+T', label: 'Theme', priority: 7 },
            { key: 'Ctrl+D', label: 'Dialog', priority: 6 },
            { key: 'Ctrl+N', label: 'Toast', priority: 5 },
            { key: 'Ctrl+C', label: 'Quit', priority: 10 }
        ]
    });

    const root = new Flex('root', { direction: 'column' });
    root.addFlexItem({ component: status, flexBasis: 1, flexShrink: 0 });
    root.addFlexItem({ component: split, flexGrow: 1 });
    root.addFlexItem({ component: hints, flexBasis: 1, flexShrink: 0 });

    const palette = new CommandPalette('global-palette', {
        commands: [
            ...demos.map((d) => ({
                id: `demo:${d.id}`,
                title: `Open ${d.label}`,
                category: 'Demos',
                action: () => selectDemo(d.id, true)
            })),
            ...THEMES.map((t) => ({
                id: `theme:${t}`,
                title: `Theme: ${t}`,
                category: 'Theme',
                action: () => {
                    themeIdx = THEMES.indexOf(t);
                    theme.setTheme(t);
                    setStatus(`Switched to ${t}`);
                    notify(`Theme set to ${t}`, ToastType.INFO);
                }
            })),
            { id: 'toast', title: 'Show test toast', category: 'Actions', shortcut: ['ctrl', 'n'], action: () => notify('Triggered from CommandPalette', ToastType.SUCCESS) },
            { id: 'quit', title: 'Quit', category: 'Actions', shortcut: ['ctrl', 'c'], action: () => tui.stop() }
        ]
    });

    const dialog = new Dialog('prompt-dialog', {
        type: 'prompt',
        title: 'Test Dialog',
        message: 'Type (or paste) anything:',
        inputPlaceholder: 'hello world',
        buttons: 'ok-cancel'
    });
    dialog.setOnResult((res) => {
        dialog.hide();
        tui.focus('main-split');
        if (res.buttonId === 'ok') {
            notify(`Dialog OK: ${res.inputValue ?? ''}`, ToastType.SUCCESS, 'Dialog');
            setStatus(`Dialog: ${res.inputValue ?? ''}`);
        } else {
            notify('Dialog cancelled', ToastType.INFO);
        }
    });

    const positionOverlays = () => {
        const size = tui.terminal.getTerminalSize();
        toastOverlay.setPosition({ x: Math.max(0, size.width - 38), y: 1 });
        toastOverlay.setSize({ width: Math.min(36, size.width), height: Math.max(4, Math.min(12, size.height - 2)) });
        const pw = Math.min(60, Math.max(24, size.width - 4));
        const ph = Math.min(16, Math.max(6, size.height - 4));
        palette.setPosition({ x: Math.max(0, Math.floor((size.width - pw) / 2)), y: Math.max(1, Math.floor((size.height - ph) / 2)) });
        palette.setSize({ width: pw, height: ph });
        dialog.updateScreenSize(size);
    };

    const cycleTheme = () => {
        themeIdx = (themeIdx + 1) % THEMES.length;
        const name = THEMES[themeIdx];
        theme.setTheme(name);
        setStatus(`theme: ${name}`);
        notify(`Theme: ${name}`, ToastType.INFO);
    };

    tui.setRootComponent(root);
    tui.addComponent(toastOverlay);
    tui.addComponent(palette);
    tui.addComponent(dialog);
    positionOverlays();
    tui.onResize(positionOverlays);

    const origPaletteHide = palette.hide.bind(palette);
    palette.hide = () => {
        const wasFocused = tui.getFocusedComponent() === palette;
        origPaletteHide();
        if (wasFocused) {
            tui.focus('main-split');
        }
        tui.requestRender();
    };

    tui.onKey('ctrl+p', () => {
        if (!palette.isVisible()) {
            palette.show();
            tui.focus('global-palette');
        } else {
            palette.hide();
        }
        tui.requestRender();
    });
    tui.onKey('ctrl+t', cycleTheme);
    tui.onKey('ctrl+n', () => notify('Live notification toast!', ToastType.SUCCESS, 'Ctrl+N'));
    tui.onKey('ctrl+d', () => {
        dialog.show();
        tui.focus('prompt-dialog');
        tui.requestRender();
    });
    tui.onStop(() => {
        if (activeHandle?.destroy) activeHandle.destroy();
        toastOverlay.destroy();
        toastManager.clearAll();
    });

    await tui.run();
    console.log('Exited emir v0.3.1 test harness cleanly.');
}

async function runSmoke(): Promise<void> {
    const demos = makeDemos();
    const size = { width: 80, height: 22 };
    let passed = 0;

    for (const demo of demos) {
        const handle = demo.create({ notify: () => {}, setStatus: () => {}, focusMenu: () => {} });
        try {
            const c = handle.component as Component & { setSize?: (s: { width: number; height: number }) => void };
            if (typeof c.setSize === 'function') c.setSize(size);
            else c.size = size;
            const out = c.render();
            const lines = out.split('\n');
            if (lines.length !== size.height) {
                throw new Error(`expected ${size.height} lines, got ${lines.length}`);
            }
            for (let i = 0; i < lines.length; i++) {
                const w = AnsiUtils.visibleLength(lines[i]);
                if (w !== size.width) {
                    throw new Error(`line ${i}: expected width ${size.width}, got ${w}`);
                }
            }
            passed++;
            console.log(`PASS  ${demo.label}`);
        } finally {
            if (handle.destroy) handle.destroy();
        }
    }
    console.log(`\nSmoke check passed: ${passed}/${demos.length} demo screens rendered at ${size.width}x${size.height}.`);
}

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        await runKitchenSink();
        return;
    }

    const cli = new HybridCLI('emir-test-all', '0.3.1', 'Test every emir v0.3.1 feature (run with no args for full TUI)');
    cli.addGlobalOption({ short: 'V', long: 'verbose', description: 'Verbose output' });

    cli.addCommand(new Command('smoke', 'Render all 14 demo screens off-screen (no TTY needed)', async () => {
        await runSmoke();
    }));

    const cliTest = new Command('cli-test', 'Test CLI flags, negation, multiple values, and -- passthrough', (pos, opts) => {
        console.log('GLOBAL:', cli.getGlobalOptionValues());
        console.log('ARGS:', pos);
        console.log('OPTIONS:', opts);
    });
    cliTest.addOption({ short: 'f', long: 'force', description: 'Force flag (combine with -vf)' });
    cliTest.addOption({ long: 'color', description: 'Color output (supports --no-color)', defaultValue: true });
    cliTest.addOption({ long: 'tag', description: 'Repeatable tag option', hasValue: true, multiple: true });
    cli.addCommand(cliTest);

    const greetCli = new Command('greet', 'Greet from CLI or with -i greet', (pos, opts) => {
        console.log(`Hello, ${pos[0] ?? 'world'}!`, opts);
    });
    const greetForm = new FormCommand('greet', 'Greet interactively', [
        new TextInput('name', 'Name', 'Ada', { required: true }),
        new CheckboxField('excited', 'Excited', true, { text: 'Add exclamation' })
    ], (data) => {
        cli.setStateValue('lastGreeting', data.name);
        console.log(`Hello, ${String(data.name)}${data.excited ? '!' : '.'}`);
    });
    cli.addHybridCommand(greetCli, greetForm);

    const confirmCli = new Command('confirm-demo', 'Run ConfirmCommand demo with -i confirm-demo', () => {
        console.log('CLI confirm-demo (pass -i confirm-demo for TUI dialog)');
    });
    const confirmTui = new ConfirmCommand('confirm-demo', 'Confirm interactively', 'Do you like emir v0.3.1?', (ok) => {
        console.log('Confirmed:', ok);
    });
    cli.addHybridCommand(confirmCli, confirmTui);

    await cli.parseAsync(args);
}

await main();

#!/usr/bin/env bun

/**
 * Component showcase: one TUI application using most emir components.
 *
 *   bun examples/showcase.ts
 *
 * Keys: ↑/↓ move, → or Enter opens a group, ← goes back, Tab switches between
 * the menu and the panel, F2 opens a dialog, Ctrl+C quits. The mouse works too.
 */

import {
    TUI,
    BaseComponent,
    AnsiUtils,
    Menu,
    Form,
    TextInput,
    NumberInput,
    PasswordInput,
    SelectField,
    CheckboxField,
    Table,
    ProgressBar,
    BarChart,
    Sparkline,
    Dialog,
    type Component,
    type MenuItem
} from '../src/index';

/** Static text that never takes focus. */
class Label extends BaseComponent {
    focusable = false;
    private text: string;

    constructor(id: string, text: string, x: number, y: number) {
        super(id, { x, y }, { width: AnsiUtils.visibleLength(text), height: text.split('\n').length });
        this.text = text;
    }

    setText(text: string): void {
        this.text = text;
        this.setSize({ width: Math.max(...text.split('\n').map(l => AnsiUtils.visibleLength(l))), height: text.split('\n').length });
    }

    render(): string {
        this.markClean();
        return this.text;
    }
}

/** A panel that shows several components stacked vertically. */
class Stack extends BaseComponent {
    private items: BaseComponent[];

    constructor(id: string, items: BaseComponent[]) {
        super(id);
        this.items = items;
        this.layout();
    }

    private layout(): void {
        let y = this.position.y;
        let width = 0;
        for (const item of this.items) {
            item.setPosition({ x: this.position.x, y });
            y += item.getSize().height + 1;
            width = Math.max(width, item.getSize().width);
        }
        this.size = { width, height: Math.max(0, y - this.position.y - 1) };
    }

    setPosition(position: { x: number; y: number }): void {
        super.setPosition(position);
        this.layout();
    }

    isDirty(): boolean {
        return super.isDirty() || this.items.some(item => item.isDirty());
    }

    render(): string {
        // Compose children line by line at their relative offsets
        const lines: string[] = [];
        for (const item of this.items) {
            const offset = item.getPosition().y - this.position.y;
            const rendered = item.render().split('\n');
            rendered.forEach((line, i) => { lines[offset + i] = line; });
        }
        this.markClean();
        return Array.from(lines, line => line ?? '').join('\n');
    }

    handleInput(): boolean {
        return false;
    }
}

const people = [
    { name: 'Ada Lovelace', role: 'Engineer', city: 'London', commits: 412 },
    { name: 'Grace Hopper', role: 'Admiral', city: 'New York', commits: 389 },
    { name: 'Alan Turing', role: 'Researcher', city: 'Manchester', commits: 301 },
    { name: 'Edsger Dijkstra', role: 'Professor', city: 'Austin', commits: 276 },
    { name: 'Barbara Liskov', role: 'Professor', city: 'Boston', commits: 254 },
    { name: 'Ken Thompson', role: 'Engineer', city: 'Berkeley', commits: 233 },
    { name: 'Margaret Hamilton', role: 'Director', city: 'Cambridge', commits: 198 }
];

async function main() {
    const tui = new TUI('showcase', '1.0.0', 'emir component showcase', {
        renderMode: 'diff',
        mouse: true,
        exitProcess: false,
        exitOnEscape: false,
        refreshInterval: 100
    });

    if (!tui.terminal.isTUISupported()) {
        console.error(`This demo needs an interactive terminal: ${tui.terminal.getUnsupportedReason()}`);
        process.exit(1);
    }

    const header = new Label('header', AnsiUtils.bold() + ' emir showcase ' + AnsiUtils.reset() +
        AnsiUtils.dim() + '  Tab: switch focus · F2: dialog · Ctrl+C: quit' + AnsiUtils.reset(), 1, 0);
    // ---- Navigation menu (hierarchical) ------------------------------
    const items: MenuItem[] = [
        { id: 'inputs', label: 'Input', subItems: [
            { id: 'form', label: 'Form fields', value: 'form' }
        ] },
        { id: 'data', label: 'Data display', subItems: [
            { id: 'table', label: 'Table', value: 'table' },
            { id: 'charts', label: 'Charts', subItems: [
                { id: 'bars', label: 'Bar chart', value: 'bars' },
                { id: 'spark', label: 'Sparkline', value: 'spark' }
            ] }
        ] },
        { id: 'progress', label: 'Progress', value: 'progress' },
        { id: 'sep', label: '', separator: true },
        { id: 'quit', label: 'Quit', shortcut: 'Q' }
    ];
    const menu = new Menu('nav', items, { title: 'Components', showShortcuts: true }, { x: 1, y: 2 });
    const panelX = menu.size.width + 3;

    const status = new Label('status', '', panelX, 0);
    status.setPosition({ x: panelX, y: tui.getTerminalSize().height - 1 });

    // ---- Panels -------------------------------------------------------
    const progress = new ProgressBar('progress', { width: 40, showPercentage: true, showLabel: true, label: 'Downloading assets' });
    const spinner = new ProgressBar('spinner', { width: 40, indeterminate: true, style: 'spinner', showLabel: true, label: 'Waiting for server' });
    let progressValue = 0;
    const progressTimer = setInterval(() => {
        progressValue = (progressValue + 2) % 102;
        progress.setProgress(Math.min(100, progressValue));
        spinner.updateAnimation?.();
    }, 120);

    const spark = new Sparkline('spark', Array.from({ length: 40 }, (_, i) => Math.round(50 + 30 * Math.sin(i / 3))), { showMin: true, showMax: true, prefix: 'CPU ' }, 50);
    const sparkTimer = setInterval(() => {
        spark.addDataPoint?.(Math.round(50 + 40 * Math.random()));
    }, 500);

    const panels: Record<string, () => BaseComponent> = {
        form: () => {
            const form = new Form('demo-form', [
                new TextInput('name', 'Name', '', { required: true, placeholder: 'Your name' }),
                new PasswordInput('password', 'Password', '', { minLength: 4 }),
                new NumberInput('age', 'Age', 30, { min: 0, max: 150 }),
                new SelectField('editor', 'Editor', ['Vim', 'Emacs', 'VS Code', 'Helix', 'Zed'], 'Helix'),
                new CheckboxField('newsletter', 'Newsletter', true, { text: 'Send me the newsletter' })
            ], { title: 'Sign up', submitText: 'Save', cancelText: 'Reset' });
            form.setOnSubmit((data) => status.setText(AnsiUtils.colorText('Saved: ' + JSON.stringify({ ...data, password: '•••' }), 2)));
            form.setOnCancel(() => form.setData({ name: '', password: '', age: 30, editor: 'Helix', newsletter: true }));
            return form;
        },
        table: () => {
            const table = new Table('demo-table', [
                { key: 'name', header: 'Name', width: 18 },
                { key: 'role', header: 'Role', width: 11 },
                { key: 'city', header: 'City', width: 11 },
                { key: 'commits', header: 'Commits', width: 8, align: 'right' }
            ], people, { selectable: true, sortable: true, alternateRowColor: true }, { width: 56, height: 12 });
            table.setOnSelect((row) => status.setText(`Selected ${row.name}`));
            return table;
        },
        bars: () => new BarChart('demo-bars', people.map(p => ({ label: p.name.split(' ')[0], value: p.commits })), {
            title: 'Commits per person',
            showBarValues: true
        }, { width: 60, height: 16 }),
        spark: () => new Stack('demo-spark', [new Label('spark-title', 'Live data (updates every 500 ms)', 0, 0), spark]),
        progress: () => new Stack('demo-progress', [progress, spinner])
    };

    let currentPanel: Component | null = null;
    const showPanel = (key: string) => {
        if (currentPanel) tui.removeComponent(currentPanel.id);
        const panel = panels[key]?.();
        if (!panel) return;
        panel.setPosition({ x: panelX, y: 2 });
        tui.addComponent(panel);
        currentPanel = panel;
    };

    menu.setOnHighlight((item) => {
        if (item?.value) showPanel(item.value);
    });
    menu.setOnSelect((item) => {
        if (item.id === 'quit') {
            tui.stop();
        } else if (item.value) {
            showPanel(item.value);
            tui.focusNext(); // move focus to the panel
        }
    });

    tui.addComponent(header);
    tui.addComponent(menu);
    tui.addComponent(status);
    showPanel('progress');

    // ---- Dialog on demand --------------------------------------------
    tui.onKey('f2', () => {
        if (tui.getComponent('demo-dialog')) return true;
        const dialog = new Dialog('demo-dialog', {
            type: 'confirm',
            title: 'Dialog',
            message: 'Dialogs are modal: they take all input until closed.\nDo you like it?',
            buttons: 'yes-no'
        });
        dialog.updateScreenSize(tui.getTerminalSize());
        dialog.setOnResult((result) => {
            tui.removeComponent('demo-dialog');
            status.setText(result.buttonId === 'yes' ? AnsiUtils.colorText('Glad you like it!', 2) : 'Noted.');
            tui.focus('nav');
        });
        tui.addComponent(dialog);
        dialog.show();
        tui.focus('demo-dialog');
        return true;
    });

    tui.onResize((size) => status.setPosition({ x: panelX, y: size.height - 1 }));
    tui.onStop(() => {
        clearInterval(progressTimer);
        clearInterval(sparkTimer);
        progress.destroy();
        spinner.destroy();
    });

    await tui.run();
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});

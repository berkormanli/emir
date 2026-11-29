import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const harness = vi.hoisted(() => {
    const instances: any[] = [];
    const terminal = {
        supported: false,
    };

    class FakeTUI {
        name: string;
        options: any;
        root: any = null;
        running = false;
        started = false;
        private resolveRun?: () => void;
        keys = new Map<string, () => void>();

        constructor(name: string, _version: string, _description: string, options: any = {}) {
            this.name = name;
            this.options = options;
            instances.push(this);
        }

        setRootComponent(component: any): void {
            this.root?.blur?.();
            this.root = component;
            component.focus?.();
        }

        async start(): Promise<void> {
            this.running = true;
            this.started = true;
        }

        run(): Promise<void> {
            this.running = true;
            this.started = true;
            return new Promise(resolve => { this.resolveRun = resolve; });
        }

        stop(): void {
            if (!this.running) return;
            this.running = false;
            this.resolveRun?.();
        }

        isRunning(): boolean { return this.running; }
        onKey(combo: string, handler: () => void): void { this.keys.set(combo, handler); }
        requestRender(): void {}
        render(): void {}
        getTerminalSize() { return { width: 80, height: 24 }; }
    }

    return { instances, terminal, FakeTUI };
});

vi.mock('../../src/tui/tui', () => ({ TUI: harness.FakeTUI }));

vi.mock('../../src/tui/terminal-controller', () => ({
    TerminalController: vi.fn(() => ({
        restore: vi.fn(),
        isTUISupported: () => harness.terminal.supported,
        getUnsupportedReason: () => (harness.terminal.supported ? null : 'standard output is not a terminal')
    }))
}));

import { HybridCLI, TUICommand, type HybridContext } from '../../src/cli-tui/hybrid-cli';
import {
    MenuCommand,
    FormCommand,
    TableCommand,
    ProgressCommand,
    WizardCommand,
    ConfirmCommand,
    FileSelectorCommand
} from '../../src/cli-tui/tui-commands';
import { Command } from '../../src/cli';
import { TextInput } from '../../src/tui/form';
import type { TerminalController } from '../../src/tui/terminal-controller';
import type { InputEvent } from '../../src/tui/types';

const key = (k: string, shift = false): InputEvent => ({ type: 'key', key: k, ctrl: false, alt: false, shift });
const typeText = (component: any, text: string) => {
    for (const ch of text) component.handleInput(key(ch === ' ' ? 'space' : ch, ch !== ch.toLowerCase()));
};
const terminal = {} as TerminalController;
const lastTUI = () => harness.instances[harness.instances.length - 1];

class RecordingCommand extends TUICommand {
    calls: Array<{ args: string[]; context?: HybridContext }> = [];
    constructor(name = 'run') {
        super(name, 'Recording');
    }
    async execute(args: string[], _terminal: TerminalController, context?: HybridContext): Promise<void> {
        this.calls.push({ args, context });
    }
}

describe('HybridCLI integration', () => {
    let log: ReturnType<typeof vi.spyOn>;
    let error: ReturnType<typeof vi.spyOn>;
    let originalStdoutTTY: boolean | undefined;
    let originalStdinTTY: boolean | undefined;

    beforeEach(() => {
        harness.instances.length = 0;
        harness.terminal.supported = false;
        log = vi.spyOn(console, 'log').mockImplementation(() => {});
        error = vi.spyOn(console, 'error').mockImplementation(() => {});
        originalStdoutTTY = process.stdout.isTTY;
        originalStdinTTY = process.stdin.isTTY;
        (process.stdout as any).isTTY = false;
        (process.stdin as any).isTTY = false;
    });

    afterEach(() => {
        log.mockRestore();
        error.mockRestore();
        (process.stdout as any).isTTY = originalStdoutTTY;
        (process.stdin as any).isTTY = originalStdinTTY;
    });

    it('parseAsync waits for async CLI actions', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        let done = false;
        cli.addCommand(new Command('slow', 'Slow', async () => {
            await new Promise(resolve => setTimeout(resolve, 5));
            done = true;
        }));
        await cli.parseAsync(['slow']);
        expect(done).toBe(true);
    });

    it('parse() tracks async work in whenIdle and reports errors', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        cli.addCommand(new Command('fail', 'Fail', async () => { throw new Error('boom'); }));
        const previousExitCode = process.exitCode;
        cli.parse(['fail']);
        await cli.whenIdle();
        expect(error).toHaveBeenCalledWith('boom');
        expect(process.exitCode).toBe(1);
        process.exitCode = previousExitCode;
    });

    it('keeps shared state across calls', () => {
        const cli = new HybridCLI('t', '1', 'T');
        expect(cli.getStateValue('missing', 42)).toBe(42);
        cli.setStateValue('user', 'ada');
        expect(cli.getStateValue('user')).toBe('ada');
        expect(cli.getSharedState().get('user')).toBe('ada');
    });

    it('runs the TUI command with a context in tui mode', async () => {
        const cli = new HybridCLI('t', '1', 'T', { defaultMode: 'tui' });
        const action = vi.fn();
        const tuiCommand = new RecordingCommand();
        cli.addHybridCommand(new Command('run', 'Run', action), tuiCommand);
        cli.setStateValue('shared', true);

        await cli.parseAsync(['run', 'x']);

        expect(action).not.toHaveBeenCalled();
        expect(tuiCommand.calls).toHaveLength(1);
        const { args, context } = tuiCommand.calls[0];
        expect(args).toEqual(['x']);
        expect(context!.cli).toBe(cli);
        expect(context!.state).toBe(cli.getSharedState());
        expect(context!.state.get('shared')).toBe(true);
        expect(context!.mode).toBe('tui');
        const tui = context!.createTUI('child');
        expect(tui).toBeInstanceOf(harness.FakeTUI);
        expect((tui as any).options.exitProcess).toBe(false);
        expect(cli.isTUIActive()).toBe(false);
    });

    it('lets TUI commands share state with later CLI commands', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        class Setter extends TUICommand {
            constructor() { super('set', 'Set'); }
            execute(_a: string[], _t: TerminalController, context?: HybridContext) {
                context!.state.set('answer', 42);
            }
        }
        let seen: unknown;
        cli.addHybridCommand(new Command('set', 'Set', () => {}), new Setter());
        cli.addCommand(new Command('get', 'Get', () => { seen = cli.getStateValue('answer'); }));
        await cli.parseAsync(['-i', 'set']);
        await cli.parseAsync(['get']);
        expect(seen).toBe(42);
        expect(cli.getCurrentMode()).toBe('cli');
    });

    it('runs the CLI action in auto mode without a TTY', async () => {
        const cli = new HybridCLI('t', '1', 'T', { defaultMode: 'auto' });
        const action = vi.fn();
        const tuiCommand = new RecordingCommand();
        cli.addHybridCommand(new Command('run', 'Run', action), tuiCommand);
        await cli.parseAsync(['run', 'a']);
        expect(action).toHaveBeenCalledWith(['a'], {});
        expect(tuiCommand.calls).toHaveLength(0);
    });

    it('runs the TUI command in auto mode with a TTY', async () => {
        (process.stdout as any).isTTY = true;
        (process.stdin as any).isTTY = true;
        const cli = new HybridCLI('t', '1', 'T', { defaultMode: 'auto' });
        const tuiCommand = new RecordingCommand();
        cli.addHybridCommand(new Command('run', 'Run', vi.fn()), tuiCommand);
        await cli.parseAsync(['run']);
        expect(tuiCommand.calls).toHaveLength(1);
        expect(tuiCommand.calls[0].context!.mode).toBe('auto');
    });

    it('shows CLI help for -i cmd --help', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        const tuiCommand = new RecordingCommand();
        cli.addHybridCommand(new Command('run', 'Run things', vi.fn()), tuiCommand);
        await cli.parseAsync(['-i', 'run', '--help']);
        expect(tuiCommand.calls).toHaveLength(0);
        expect(log.mock.calls.map(c => c[0]).join('\n')).toContain('run: Run things');
    });

    it('falls back to help when interactive mode is unavailable', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        cli.addCommand(new Command('run', 'Run', vi.fn()));
        await cli.parseAsync(['-i']);
        expect(error).toHaveBeenCalledWith('Interactive mode is not available: standard output is not a terminal.');
        expect(log.mock.calls.map(c => c[0]).join('\n')).toContain('Commands:');
    });

    it('loops through the interactive menu until Exit', async () => {
        harness.terminal.supported = true;
        const cli = new HybridCLI('t', '1', 'T');
        const tuiCommand = new RecordingCommand('run');
        cli.addHybridCommand(new Command('run', 'Run', vi.fn()), tuiCommand);
        cli.addCommand(new Command('other', 'Other', vi.fn()));

        const done = cli.parseAsync(['-i']);

        await vi.waitFor(() => expect(harness.instances).toHaveLength(1));
        const firstMenu = harness.instances[0].root;
        expect(firstMenu.getItems().map((i: any) => i.id)).toEqual(['run', 'other', '__separator', 'exit']);
        expect(cli.isTUIActive()).toBe(true);
        firstMenu.handleInput(key('enter')); // run

        await vi.waitFor(() => expect(harness.instances).toHaveLength(2));
        expect(tuiCommand.calls).toHaveLength(1);
        const secondMenu = harness.instances[1].root;
        // The last command stays selected
        expect(secondMenu.getSelectedItem().id).toBe('run');
        secondMenu.handleInput(key('end'));
        secondMenu.handleInput(key('enter')); // exit

        await done;
        expect(harness.instances).toHaveLength(2);
        expect(cli.isTUIActive()).toBe(false);
    });

    it('closes the interactive menu on Escape', async () => {
        harness.terminal.supported = true;
        const cli = new HybridCLI('t', '1', 'T');
        cli.addCommand(new Command('run', 'Run', vi.fn()));
        const done = cli.parseAsync(['-i']);
        await vi.waitFor(() => expect(harness.instances).toHaveLength(1));
        harness.instances[0].root.handleInput(key('escape'));
        await done;
    });

    it('prompts in plain text without a terminal', async () => {
        const cli = new HybridCLI('t', '1', 'T');
        expect(await cli.confirm('Sure?', 'Confirm', false)).toBe(false);
        expect(await cli.prompt('Name?', 'Input')).toBeNull();
    });

    it('uses a TUI dialog for confirm in tui mode with a TTY', async () => {
        (process.stdout as any).isTTY = true;
        (process.stdin as any).isTTY = true;
        const cli = new HybridCLI('t', '1', 'T', { defaultMode: 'tui' });
        const answer = cli.confirm('Delete?', 'Careful');
        await vi.waitFor(() => expect(harness.instances).toHaveLength(1));
        const dialog = lastTUI().root;
        expect(dialog.isShown()).toBe(true);
        dialog.handleInput(key('enter'));
        expect(await answer).toBe(true);
    });

    it('uses a TUI dialog for prompt in tui mode with a TTY', async () => {
        (process.stdout as any).isTTY = true;
        (process.stdin as any).isTTY = true;
        const cli = new HybridCLI('t', '1', 'T', { defaultMode: 'tui' });
        const answer = cli.prompt('Name?', 'Input', 'ad');
        await vi.waitFor(() => expect(harness.instances).toHaveLength(1));
        const dialog = lastTUI().root;
        typeText(dialog, 'a');
        dialog.handleInput(key('enter'));
        expect(await answer).toBe('ada');
    });
});

describe('ready-made TUI commands', () => {
    beforeEach(() => {
        harness.instances.length = 0;
    });

    it('MenuCommand calls onSelect after the TUI stops', async () => {
        const order: string[] = [];
        const command = new MenuCommand('pick', 'Pick one', [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' }
        ], (item) => {
            order.push(`select:${item.id}:${lastTUI().running ? 'running' : 'stopped'}`);
        });
        const done = command.execute([], terminal);
        const tui = lastTUI();
        expect(tui.options.exitProcess).toBe(false);
        tui.root.handleInput(key('down'));
        tui.root.handleInput(key('enter'));
        await done;
        expect(order).toEqual(['select:b:stopped']);
    });

    it('MenuCommand does not call onSelect when cancelled', async () => {
        const onSelect = vi.fn();
        const command = new MenuCommand('pick', 'Pick', [{ id: 'a', label: 'A' }], onSelect);
        const done = command.execute([], terminal);
        lastTUI().root.handleInput(key('escape'));
        await done;
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('MenuCommand supports nested items', async () => {
        const onSelect = vi.fn();
        const command = new MenuCommand('pick', 'Pick', [
            { id: 'group', label: 'Group', subItems: [{ id: 'leaf', label: 'Leaf' }] }
        ], onSelect);
        const done = command.execute([], terminal);
        const menu = lastTUI().root;
        menu.handleInput(key('enter'));
        menu.handleInput(key('enter'));
        await done;
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'leaf' }), undefined);
    });

    it('FormCommand submits the form data', async () => {
        const onSubmit = vi.fn();
        const command = new FormCommand('config', 'Configure', [
            new TextInput('name', 'Name'),
            FormCommand.createNumberField('age', 'Age', false, 0, 150, 30),
            FormCommand.createSelectField('color', 'Color', ['red', 'blue'], 'red'),
            FormCommand.createCheckboxField('agree', 'Agree')
        ], onSubmit, 'Settings');
        const done = command.execute([], terminal);
        const form = lastTUI().root;
        typeText(form, 'Ada');
        form.handleInput(key('tab'));
        form.handleInput(key('tab'));
        form.handleInput(key('down')); // blue
        form.handleInput(key('tab'));
        form.handleInput(key('space')); // agree
        form.handleInput(key('enter')); // last field → submit
        await done;
        expect(onSubmit).toHaveBeenCalledWith({ name: 'Ada', age: 30, color: 'blue', agree: true }, undefined);
    });

    it('FormCommand does not submit when cancelled', async () => {
        const onSubmit = vi.fn();
        const command = new FormCommand('config', 'Configure', [new TextInput('name', 'Name')], onSubmit);
        const done = command.execute([], terminal);
        lastTUI().root.handleInput(key('escape'));
        await done;
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('TableCommand passes the chosen row to onSelect', async () => {
        const onSelect = vi.fn();
        const command = new TableCommand('list', 'List', [
            { key: 'name', header: 'Name' },
            { key: 'age', header: 'Age' }
        ], [{ name: 'Ada', age: 36 }, { name: 'Linus', age: 54 }], { onSelect });
        const done = command.execute([], terminal);
        const tui = lastTUI();
        const box = tui.root;
        box.handleInput(key('down'));
        box.handleInput(key('enter'));
        await done;
        expect(onSelect).toHaveBeenCalledWith({ name: 'Linus', age: 54 }, undefined);
    });

    it('TableCommand closes with q', async () => {
        const command = new TableCommand('list', 'List', [{ key: 'name', header: 'Name' }], [{ name: 'Ada' }]);
        const done = command.execute([], terminal);
        lastTUI().keys.get('q')!();
        await done;
    });

    it('ProgressCommand reports progress and stops when the task ends', async () => {
        vi.useFakeTimers();
        try {
            const seen: number[] = [];
            const command = new ProgressCommand('work', 'Working', async (progress) => {
                progress(10, 'starting');
                progress(60);
                seen.push(10, 60);
            });
            const done = command.execute([], terminal);
            await vi.runAllTimersAsync();
            await done;
            const tui = lastTUI();
            expect(tui.started).toBe(true);
            expect(tui.running).toBe(false);
            expect(seen).toEqual([10, 60]);
            const bar = tui.root.getChildren()[1];
            expect(bar.getProgress()).toBe(100);
            expect(bar.getLabel()).toBe('Complete!');
        } finally {
            vi.useRealTimers();
        }
    });

    it('ConfirmCommand calls onConfirm on yes', async () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        const command = new ConfirmCommand('rm', 'Remove', 'Delete everything?', onConfirm, { onCancel });
        const done = command.execute([], terminal);
        const dialog = lastTUI().root;
        expect(dialog.isShown()).toBe(true);
        dialog.handleInput(key('enter'));
        await done;
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('ConfirmCommand calls onCancel on no', async () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        const command = new ConfirmCommand('rm', 'Remove', 'Delete everything?', onConfirm, { onCancel });
        const done = command.execute([], terminal);
        const dialog = lastTUI().root;
        dialog.handleInput(key('right'));
        dialog.handleInput(key('enter'));
        await done;
        expect(onConfirm).not.toHaveBeenCalled();
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('ConfirmCommand treats Escape as no', async () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        const command = new ConfirmCommand('rm', 'Remove', 'Sure?', onConfirm, { onCancel });
        const done = command.execute([], terminal);
        lastTUI().root.handleInput(key('escape'));
        await done;
        expect(onCancel).toHaveBeenCalled();
    });

    it('WizardCommand collects data from each step', async () => {
        const onComplete = vi.fn();
        const command = new WizardCommand('setup', 'Setup', [
            { title: 'Name', type: 'form', fields: [new TextInput('name', 'Name')] },
            { title: 'Plan', type: 'menu', dataKey: 'plan', items: [
                { id: 'free', label: 'Free', value: 'free' },
                { id: 'pro', label: 'Pro', value: 'pro' }
            ] }
        ], { title: 'Wizard', onComplete });
        const done = command.execute([], terminal);
        const tui = lastTUI();

        const form = tui.root;
        typeText(form, 'Ada');
        form.handleInput(key('enter'));

        const menu = tui.root;
        expect(menu).not.toBe(form);
        expect(menu.getBreadcrumb()[0]).toContain('Step 2 of 2: Plan');
        menu.handleInput(key('down'));
        menu.handleInput(key('enter'));

        await done;
        expect(onComplete).toHaveBeenCalledWith({ name: 'Ada', plan: 'pro' }, undefined);
    });

    it('WizardCommand goes back a step and exits from the first step', async () => {
        const onComplete = vi.fn();
        const command = new WizardCommand('setup', 'Setup', [
            { title: 'One', type: 'form', fields: [new TextInput('a', 'A')] },
            { title: 'Two', type: 'menu', items: [{ id: 'x', label: 'X' }] }
        ], { onComplete });
        const done = command.execute([], terminal);
        const tui = lastTUI();
        const first = tui.root;
        first.handleInput(key('enter'));
        tui.root.handleInput(key('escape')); // back to step one
        expect(tui.root.id).toBe('step-0');
        tui.root.handleInput(key('escape')); // cancel on the first step
        await done;
        expect(onComplete).not.toHaveBeenCalled();
    });

    describe('FileSelectorCommand', () => {
        let dir: string;

        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emir-files-'));
            fs.mkdirSync(path.join(dir, 'sub'));
            fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
            fs.writeFileSync(path.join(dir, 'b.log'), 'b');
            fs.writeFileSync(path.join(dir, 'sub', 'c.txt'), 'c');
        });

        afterEach(() => {
            fs.rmSync(dir, { recursive: true, force: true });
        });

        it('lists directories and filtered files, and returns the chosen path', async () => {
            const onSelect = vi.fn();
            const command = new FileSelectorCommand('open', 'Open', dir, onSelect, /\.txt$/);
            const done = command.execute([], terminal);
            await vi.waitFor(() => expect(lastTUI()?.root).toBeTruthy());
            const menu = lastTUI().root;
            expect(menu.getItems().map((i: any) => i.label)).toEqual(['.. (Parent Directory)', 'sub/', 'a.txt']);
            menu.handleInput(key('end'));
            menu.handleInput(key('enter'));
            await done;
            expect(onSelect).toHaveBeenCalledWith(path.join(path.resolve(dir), 'a.txt'), undefined);
        });

        it('opens directories in place', async () => {
            const onSelect = vi.fn();
            const command = new FileSelectorCommand('open', 'Open', dir, onSelect);
            const done = command.execute([], terminal);
            await vi.waitFor(() => expect(lastTUI()?.root).toBeTruthy());
            const tui = lastTUI();
            const first = tui.root;
            first.handleInput(key('down')); // sub/
            first.handleInput(key('enter'));
            await vi.waitFor(() => expect(tui.root).not.toBe(first));
            const labels = tui.root.getItems().map((i: any) => i.label);
            expect(labels).toEqual(['.. (Parent Directory)', 'c.txt']);
            tui.root.handleInput(key('end'));
            tui.root.handleInput(key('enter'));
            await done;
            expect(onSelect).toHaveBeenCalledWith(path.join(path.resolve(dir), 'sub', 'c.txt'), undefined);
        });
    });
});

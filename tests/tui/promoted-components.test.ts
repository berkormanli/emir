import { describe, it, expect } from 'vitest';
import {
    AnsiUtils,
    BaseComponent,
    TUI,
    Box,
    Flex,
    Button,
    KeyHints,
    Menu,
    ProgressBar,
    Modal,
    FocusManager,
    isFocusable,
    parseInputSequence,
    Form,
    TextInput,
    TabBar,
    StatusBar,
    SplitPane,
    Tree,
    CommandPalette,
    LogViewer,
    LogLevel,
    Toast,
    ToastManager,
    ToastType,
    type InputEvent
} from '../../src/index';
import * as experimental from '../../src/experimental';

function expectFrame(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => {
        expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width);
    });
    return lines.map((line) => AnsiUtils.stripAnsi(line));
}

class RecordingPane extends BaseComponent {
    lastPaste = '';
    constructor(id: string) {
        super(id, { x: 0, y: 0 }, { width: 10, height: 4 });
    }
    render(): string {
        this.markClean();
        const ch = this.state.focused ? '*' : '.';
        return Array.from({ length: this.size.height }, () => ch.repeat(this.size.width)).join('\n');
    }
    handleInput(event: InputEvent): boolean {
        if (event.type === 'paste' && event.text) {
            this.lastPaste = event.text;
            return true;
        }
        return false;
    }
}

describe('promoted components re-exported identically from emir and emir/experimental', () => {
    it('exports the exact same runtime values from both entry points', () => {
        expect(experimental.TabBar).toBe(TabBar);
        expect(experimental.StatusBar).toBe(StatusBar);
        expect(experimental.SplitPane).toBe(SplitPane);
        expect(experimental.Tree).toBe(Tree);
        expect(experimental.CommandPalette).toBe(CommandPalette);
        expect(experimental.LogViewer).toBe(LogViewer);
        expect(experimental.LogLevel).toBe(LogLevel);
        expect(experimental.Toast).toBe(Toast);
        expect(experimental.ToastManager).toBe(ToastManager);
        expect(experimental.ToastType).toBe(ToastType);
    });
});

describe('unified public constructors and ergonomics', () => {
    it('TabBar accepts (id, options) with initial tabs and orientation-aware default sizes', () => {
        const horiz = new TabBar('tabs-h', {
            tabs: [
                { id: 'a', label: 'Alpha' },
                { id: 'b', label: 'Beta' }
            ]
        });
        expect(horiz.getSize()).toEqual({ width: 80, height: 1 });
        const hLines = expectFrame(horiz.render(), 80, 1);
        expect(hLines[0]).toContain('Alpha');
        expect(hLines[0]).toContain('Beta');

        const vert = new TabBar('tabs-v', {
            orientation: 'vertical',
            tabs: [{ id: 'a', label: 'One' }]
        });
        expect(vert.getSize()).toEqual({ width: 20, height: 10 });
        expectFrame(vert.render(), 20, 10);

        const legacy = new TabBar('tabs-legacy', { x: 2, y: 3 }, { width: 30, height: 2 }, { showCloseButtons: false });
        expect(legacy.getPosition()).toEqual({ x: 2, y: 3 });
        expect(legacy.getSize()).toEqual({ width: 30, height: 2 });
        expectFrame(legacy.render(), 30, 2);
    });

    it('StatusBar accepts (id, options) with items, defaults to 80x1, and is non-focusable', () => {
        const bar = new StatusBar('status', {
            items: [{ id: 'state', text: 'Ready', position: 'left' }]
        });
        expect(bar.getSize()).toEqual({ width: 80, height: 1 });
        expect(bar.focusable).toBe(false);
        const lines = expectFrame(bar.render(), 80, 1);
        expect(lines[0]).toContain('Ready');

        const legacy = new StatusBar('status-legacy', { x: 0, y: 23 }, { width: 40, height: 1 }, { clickable: false });
        expect(legacy.getPosition()).toEqual({ x: 0, y: 23 });
        expect(legacy.getSize()).toEqual({ width: 40, height: 1 });
        expectFrame(legacy.render(), 40, 1);
    });

    it('SplitPane accepts (id, options), handles Tab focus & paste, and fills terminal as TUI root', () => {
        const left = new RecordingPane('left');
        const right = new RecordingPane('right');
        const split = new SplitPane('split', {
            orientation: 'vertical',
            firstPane: left,
            secondPane: right
        });
        expect(split.getSize()).toEqual({ width: 80, height: 24 });
        expect(split.getFirstPane()).toBe(left);
        expect(split.getSecondPane()).toBe(right);
        expectFrame(split.render(), 80, 24);

        split.focus();
        expect(left.state.focused).toBe(true);
        expect(right.state.focused).toBe(false);

        expect(split.handleInput({ type: 'paste', text: 'hello' })).toBe(true);
        expect(left.lastPaste).toBe('hello');
        expect(right.lastPaste).toBe('');

        expect(split.handleInput({ type: 'key', key: 'tab', ctrl: false, alt: false, shift: false })).toBe(true);
        expect(left.state.focused).toBe(false);
        expect(right.state.focused).toBe(true);

        expect(split.handleInput({ type: 'paste', text: 'world' })).toBe(true);
        expect(right.lastPaste).toBe('world');

        split.blur();
        expect(right.state.focused).toBe(false);

        // Root component layout fills the terminal dimensions
        const tui = new TUI('test', '0.1.0', 'test', { exitProcess: false });
        const termSize = tui.terminal.getTerminalSize();
        tui.setRootComponent(split);
        expect(split.getPosition()).toEqual({ x: 0, y: 0 });
        expect(split.getSize()).toEqual({ width: termSize.width, height: termSize.height });

        // Legacy constructor still works
        const legacy = new SplitPane('split-legacy', { x: 1, y: 2 }, { width: 30, height: 8 }, { orientation: 'horizontal' });
        expect(legacy.getPosition()).toEqual({ x: 1, y: 2 });
        expect(legacy.getSize()).toEqual({ width: 30, height: 8 });
        expectFrame(legacy.render(), 30, 8);
    });

    it('Tree accepts (id, options) with initial nodes and supports paste in search mode', () => {
        const tree = new Tree('tree', {
            searchable: true,
            nodes: [
                { id: 'src', label: 'src', expanded: true, children: [{ id: 'cli', label: 'cli.ts' }] },
                { id: 'readme', label: 'README.md' }
            ]
        });
        expect(tree.getSize()).toEqual({ width: 40, height: 15 });
        const lines = expectFrame(tree.render(), 40, 15);
        expect(lines.join('\n')).toContain('cli.ts');

        tree.focus();
        expect(tree.handleInput({ type: 'key', key: '/', ctrl: false, alt: false, shift: false })).toBe(true);
        expect(tree.handleInput({ type: 'paste', text: 'README\n' })).toBe(true);
        const filtered = expectFrame(tree.render(), 40, 15).join('\n');
        expect(filtered).toContain('README.md');
        expect(filtered).not.toContain('cli.ts');

        const legacy = new Tree('tree-legacy', { x: 0, y: 0 }, { width: 20, height: 5 }, { showIcons: false });
        expect(legacy.getSize()).toEqual({ width: 20, height: 5 });
        expectFrame(legacy.render(), 20, 5);
    });

    it('CommandPalette accepts (id, options) with commands and supports paste while showing', () => {
        const palette = new CommandPalette('palette', {
            commands: [
                { id: 'deploy', title: 'Deploy app', action: () => {} },
                { id: 'logs', title: 'Show logs', action: () => {} }
            ]
        });
        expect(palette.getSize()).toEqual({ width: 60, height: 15 });
        palette.show();
        expect(palette.handleInput({ type: 'paste', text: 'dep\n' })).toBe(true);
        const lines = expectFrame(palette.render(), 60, 15).join('\n');
        expect(lines).toContain('Deploy app');
        expect(lines).not.toContain('Show logs');

        const legacy = new CommandPalette('palette-legacy', { x: 1, y: 1 }, { width: 40, height: 8 }, { showCategories: false });
        expect(legacy.getPosition()).toEqual({ x: 1, y: 1 });
        expect(legacy.getSize()).toEqual({ width: 40, height: 8 });
    });

    it('LogViewer accepts (id, options), defaults to 80x20, and supports paste in search mode', () => {
        const logs = new LogViewer('logs', { showTimestamp: false });
        expect(logs.getSize()).toEqual({ width: 80, height: 20 });
        logs.addLogMessage(LogLevel.INFO, 'Server ready');
        logs.addLogMessage(LogLevel.ERROR, 'Redis timeout');
        expectFrame(logs.render(), 80, 20);

        logs.focus();
        expect(logs.handleInput({ type: 'key', key: 'f', ctrl: true, alt: false, shift: false })).toBe(true);
        expect(logs.handleInput({ type: 'paste', text: 'Redis\r\n' })).toBe(true);
        const filtered = expectFrame(logs.render(), 80, 20).join('\n');
        expect(filtered).toContain('Redis timeout');
        expect(filtered).not.toContain('Server ready');

        const legacy = new LogViewer('logs-legacy', { x: 0, y: 0 }, { width: 50, height: 6 }, { showLevel: false });
        expect(legacy.getSize()).toEqual({ width: 50, height: 6 });
        expectFrame(legacy.render(), 50, 6);
    });

    it('Toast accepts (id, options) with isolated manager, configure(), and is non-focusable', () => {
        const manager = new ToastManager();
        const toast = new Toast('toasts', {
            manager,
            position: 'bottom-right',
            allowDismiss: false
        });
        expect(toast.getSize()).toEqual({ width: 40, height: 10 });
        expect(toast.focusable).toBe(false);
        expect(manager.getConfig().position).toBe('bottom-right');
        expect(manager.getConfig().allowDismiss).toBe(false);

        manager.configure({ allowDismiss: true });
        expect(manager.getConfig().allowDismiss).toBe(true);

        manager.show({ type: ToastType.SUCCESS, message: 'All good', persistent: true });
        const lines = expectFrame(toast.render(), 40, 10);
        expect(lines[lines.length - 1]).toMatch(/^╰─+╯$/);
        expect(lines.join('\n')).toContain('All good');
        toast.destroy();

        const legacy = new Toast('toasts-legacy', { x: 0, y: 0 }, { width: 20, height: 4 });
        expect(legacy.getSize()).toEqual({ width: 20, height: 4 });
        expectFrame(legacy.render(), 20, 4);
        legacy.destroy();
    });

    it('works with Form containing TextInput inside a SplitPane', () => {
        const form = new Form('details', [new TextInput('name', 'Name', '')]);
        const split = new SplitPane('s', {
            firstPane: form,
            secondPane: new RecordingPane('preview')
        });
        expect(split.getFirstPane()?.id).toBe('details');
        expectFrame(split.render(), 80, 24);
    });

    it('SplitPane propagates child isDirty() and cycles Tab across nested Flex leaves', () => {
        const left = new RecordingPane('left');
        const b1 = new Button('b1', 'One');
        const b2 = new Button('b2', 'Two');
        const right = new Flex('right', { direction: 'row', gap: 1 });
        right.addFlexItem({ component: b1 });
        right.addFlexItem({ component: b2 });

        const split = new SplitPane('sp', { firstPane: left, secondPane: right });
        split.render();
        expect(split.isDirty()).toBe(false);

        b2.markDirty();
        expect(split.isDirty()).toBe(true);
        split.render();
        expect(split.isDirty()).toBe(false);

        left.markDirty();
        expect(split.isDirty()).toBe(true);

        split.focus();
        expect(left.state.focused).toBe(true);
        expect(split.handleInput({ type: 'key', key: 'tab', ctrl: false, alt: false, shift: false })).toBe(true);
        expect(b1.state.focused).toBe(true);
        expect(split.handleInput({ type: 'key', key: 'tab', ctrl: false, alt: false, shift: false })).toBe(true);
        expect(b2.state.focused).toBe(true);
        expect(split.handleInput({ type: 'key', key: 'tab', ctrl: false, alt: false, shift: true })).toBe(true);
        expect(b1.state.focused).toBe(true);

        split.focusFirstPane();
        expect(left.state.focused).toBe(true);
        expect(b1.state.focused).toBe(false);
        split.focusSecondPane();
        expect(left.state.focused).toBe(false);
        expect(b1.state.focused).toBe(true);
    });

    it('Modal and CommandPalette start hidden and are skipped by FocusManager until shown', () => {
        const main = new RecordingPane('main');
        const modal = new Modal('m', { title: 'Hidden' });
        const palette = new CommandPalette('p', { commands: [] });
        expect(modal.isVisible()).toBe(false);
        expect(palette.isVisible()).toBe(false);

        const fm = new FocusManager();
        fm.setComponents([main, modal, palette]);
        expect(fm.getFocusableComponents()).toEqual([main]);

        modal.show();
        expect(modal.isVisible()).toBe(true);
        expect(fm.getFocusableComponents()).toEqual([main, modal]);
        modal.hide();
        expect(modal.isVisible()).toBe(false);

        palette.show();
        expect(palette.isVisible()).toBe(true);
        expect(fm.getFocusableComponents()).toEqual([main, palette]);
        palette.hide();
        expect(palette.isVisible()).toBe(false);
    });

    it('TUI.setRootComponent focuses first focusable descendant inside a Flex layout', () => {
        const status = new StatusBar('status', { items: [{ id: 'a', text: 'Top', position: 'left' }] });
        const hints = new KeyHints('hints', { hints: [{ key: 'Tab', label: 'Pane' }] });
        const menu = new Menu('menu', [
            { id: 'one', label: 'First' },
            { id: 'two', label: 'Second' }
        ]);
        const b1 = new Button('b1', 'Step');
        const b2 = new Button('b2', 'Reset');
        const pb = new ProgressBar('pb');
        expect(isFocusable(pb)).toBe(false);

        const right = new Flex('right', { direction: 'column' });
        right.addFlexItem({ component: b1 });
        right.addFlexItem({ component: pb });
        right.addFlexItem({ component: b2 });

        const split = new SplitPane('split', { firstPane: menu, secondPane: right });
        const root = new Flex('root', { direction: 'column' });
        root.addFlexItem({ component: status, flexBasis: 1, flexShrink: 0 });
        root.addFlexItem({ component: split, flexGrow: 1 });
        root.addFlexItem({ component: hints, flexBasis: 1, flexShrink: 0 });

        const tui = new TUI('test', '0.3.0', 'test', { exitProcess: false });
        tui.setRootComponent(root);

        expect(tui.getFocusedComponent()).toBe(split);
        expect(split.isFocused()).toBe(true);
        expect(menu.isFocused()).toBe(true);
        expect(status.isFocused()).toBe(false);

        const send = (seq: string) => {
            for (const event of parseInputSequence(seq).events) {
                tui.getFocusManager().handleInput(event);
            }
        };

        // Down arrow immediately routes to Menu inside SplitPane
        send('\x1b[B');
        expect(menu.getSelectedIndex()).toBe(1);

        // Tab cycles menu -> b1 -> b2 (skipping non-focusable ProgressBar) -> menu
        send('\t');
        expect(menu.isFocused()).toBe(false);
        expect(b1.isFocused()).toBe(true);
        send('\t');
        expect(b1.isFocused()).toBe(false);
        expect(b2.isFocused()).toBe(true);
        send('\t');
        expect(b2.isFocused()).toBe(false);
        expect(menu.isFocused()).toBe(true);

        // Shift+Tab cycles backward
        send('\x1b[Z');
        expect(b2.isFocused()).toBe(true);
    });

    it('Box.focus skips non-focusable and hidden children', () => {
        const status = new StatusBar('status', { items: [{ id: 'a', text: 'Top', position: 'left' }] });
        const hidden = new Button('hidden', 'Hidden');
        hidden.setVisible(false);
        const visibleBtn = new Button('visible', 'Visible');

        const box = new Box('box');
        box.addChild(status);
        box.addChild(hidden);
        box.addChild(visibleBtn);

        box.focus();
        expect(status.isFocused()).toBe(false);
        expect(hidden.isFocused()).toBe(false);
        expect(visibleBtn.isFocused()).toBe(true);
    });

    it('FocusManager Tab recovers focus from a container to the sole focusable component', () => {
        const status = new StatusBar('status', { items: [{ id: 'a', text: 'Top', position: 'left' }] });
        const leaf = new RecordingPane('leaf');
        const root = new Flex('root', { direction: 'column' });
        root.addFlexItem({ component: status, flexBasis: 1, flexShrink: 0 });
        root.addFlexItem({ component: leaf, flexGrow: 1 });

        const fm = new FocusManager();
        fm.setComponents([root]);
        fm.focus(root);
        leaf.blur(); // Simulate a container left focused while its child is not
        expect(fm.getFocused()).toBe(root);
        expect(fm.getFocusableComponents()).toEqual([leaf]);

        expect(fm.handleInput({ type: 'key', key: 'tab', ctrl: false, alt: false, shift: false })).toBe(true);
        expect(fm.getFocused()).toBe(leaf);
    });
});

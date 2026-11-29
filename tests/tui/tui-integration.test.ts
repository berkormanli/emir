import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';

const mockTerminal = {
    isTUISupported: vi.fn(() => true),
    getUnsupportedReason: vi.fn(() => null),
    enableRawMode: vi.fn(),
    disableRawMode: vi.fn(),
    enterAlternateScreen: vi.fn(),
    exitAlternateScreen: vi.fn(),
    hideCursor: vi.fn(),
    showCursor: vi.fn(),
    clearScreen: vi.fn(),
    enableMouse: vi.fn(),
    write: vi.fn(),
    writeAt: vi.fn(),
    getTerminalSize: vi.fn(() => ({ width: 80, height: 24 })),
    detectCapabilities: vi.fn(() => ({ colors: 256, unicode: true, mouse: true, alternateScreen: true })),
    restore: vi.fn()
};

vi.mock('../../src/tui/terminal-controller.js', () => ({
    TerminalController: vi.fn(() => mockTerminal)
}));

import { TUI } from '../../src/tui/tui';
import { Menu } from '../../src/tui/menu';
import { Box } from '../../src/tui/box';
import { BaseComponent } from '../../src/tui/base-component';
import type { InputEvent } from '../../src/tui/types';

const stdin = Object.assign(new EventEmitter(), { isTTY: true });
const stdout = Object.assign(new EventEmitter(), { isTTY: true, columns: 80, rows: 24, write: vi.fn() });
const fakeProcess = {
    stdin,
    stdout,
    platform: 'linux',
    env: {},
    pid: 1,
    exit: vi.fn(),
    on: vi.fn(),
    once: vi.fn()
};
vi.stubGlobal('process', fakeProcess);

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

class Label extends BaseComponent {
    text: string;
    renderSpy = vi.fn();

    constructor(id: string, text: string, x = 0, y = 0) {
        super(id, { x, y }, { width: text.length, height: 1 });
        this.text = text;
    }

    render(): string {
        this.renderSpy();
        this.markClean();
        return this.text;
    }

    setText(text: string): void {
        this.text = text;
        this.markDirty();
    }
}

const items = () => [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
    { id: 'q', label: 'Quit', shortcut: 'Q' }
];

describe('TUI integration', () => {
    let tui: TUI;

    beforeEach(() => {
        vi.clearAllMocks();
        mockTerminal.getTerminalSize.mockReturnValue({ width: 80, height: 24 });
        stdin.removeAllListeners();
        stdout.removeAllListeners();
        tui = new TUI('app', '1.0.0', 'Test');
    });

    afterEach(() => {
        tui.stop();
    });

    describe('lifecycle', () => {
        it('run() resolves after stop()', async () => {
            let done = false;
            const running = tui.run().then(() => { done = true; });
            await tick();
            expect(tui.isRunning()).toBe(true);
            expect(done).toBe(false);
            tui.stop();
            await running;
            expect(done).toBe(true);
        });

        it('waitUntilExit resolves when stopped and immediately when not running', async () => {
            await tui.waitUntilExit();
            await tui.start();
            const waiting = tui.waitUntilExit();
            tui.stop();
            await expect(waiting).resolves.toBeUndefined();
        });

        it('calls onStop callbacks once', async () => {
            const onStop = vi.fn();
            tui.onStop(onStop);
            await tui.start();
            tui.stop();
            tui.stop();
            expect(onStop).toHaveBeenCalledTimes(1);
        });

        it('includes the unsupported reason in the error', async () => {
            mockTerminal.isTUISupported.mockReturnValueOnce(false);
            mockTerminal.getUnsupportedReason.mockReturnValueOnce('standard output is not a terminal' as any);
            await expect(tui.start()).rejects.toThrow('TUI is not supported in this terminal environment: standard output is not a terminal');
        });

        it('enables the mouse only when requested', async () => {
            await tui.start();
            expect(mockTerminal.enableMouse).not.toHaveBeenCalled();
            tui.stop();
            const withMouse = new TUI('m', '1', 'm', { mouse: true });
            await withMouse.start();
            expect(mockTerminal.enableMouse).toHaveBeenCalled();
            withMouse.stop();
        });

        it('skips the alternate screen when disabled', async () => {
            const inline = new TUI('i', '1', 'i', { alternateScreen: false });
            await inline.start();
            expect(mockTerminal.enterAlternateScreen).not.toHaveBeenCalled();
            inline.stop();
        });
    });

    describe('root component', () => {
        it('fills the terminal with a Box', () => {
            const box = new Box('root');
            tui.setRootComponent(box);
            expect(box.getSize()).toEqual({ width: 80, height: 24 });
            expect(box.getPosition()).toEqual({ x: 0, y: 0 });
            expect(tui.getRootComponent()).toBe(box);
            expect(tui.components).toEqual([box]);
        });

        it('centers a Menu and focuses it', () => {
            const menu = new Menu('menu', items());
            tui.setRootComponent(menu);
            expect(menu.position.x).toBe(Math.floor((80 - menu.size.width) / 2));
            expect(menu.position.y).toBe(Math.floor((24 - menu.size.height) / 2));
            expect(menu.isFocused()).toBe(true);
            expect(tui.getFocusedComponent()).toBe(menu);
        });

        it('replaces previous components', () => {
            const first = new Menu('first', items());
            tui.setRootComponent(first);
            const second = new Menu('second', items());
            tui.setRootComponent(second);
            expect(tui.components).toEqual([second]);
            expect(first.isFocused()).toBe(false);
        });

        it('re-lays-out the root on resize', async () => {
            const box = new Box('root');
            tui.setRootComponent(box);
            const onResize = vi.fn();
            tui.onResize(onResize);
            await tui.start();
            mockTerminal.getTerminalSize.mockReturnValue({ width: 100, height: 30 });
            stdout.emit('resize');
            expect(box.getSize()).toEqual({ width: 100, height: 30 });
            expect(onResize).toHaveBeenCalledWith({ width: 100, height: 30 });
        });
    });

    describe('input routing', () => {
        it('moves focus between menus with Tab and sends keys only to the focused one', async () => {
            const left = new Menu('left', items(), {}, { x: 0, y: 0 });
            const right = new Menu('right', items(), {}, { x: 40, y: 0 });
            tui.addComponent(left);
            tui.addComponent(right);
            await tui.start();
            expect(tui.getFocusedComponent()).toBe(left);

            tui.sendInput('\t');
            expect(tui.getFocusedComponent()).toBe(right);
            expect(left.isFocused()).toBe(false);

            tui.sendInput('\x1b[B');
            expect(right.getSelectedIndex()).toBe(1);
            expect(left.getSelectedIndex()).toBe(0);

            tui.sendInput('\x1b[Z');
            expect(tui.getFocusedComponent()).toBe(left);
        });

        it('focuses a component by id', async () => {
            const left = new Menu('left', items());
            const right = new Menu('right', items(), {}, { x: 40, y: 0 });
            tui.addComponent(left);
            tui.addComponent(right);
            await tui.start();
            expect(tui.focus('right')).toBe(true);
            expect(right.isFocused()).toBe(true);
            tui.focusPrevious();
            expect(left.isFocused()).toBe(true);
            tui.focusNext();
            expect(right.isFocused()).toBe(true);
        });

        it('does not stop when a focused Menu consumes Escape', async () => {
            const menu = new Menu('menu', items());
            const onCancel = vi.fn();
            menu.setOnCancel(onCancel);
            tui.setRootComponent(menu);
            await tui.start();
            tui.sendInput('\x1b');
            expect(onCancel).toHaveBeenCalled();
            expect(tui.isRunning()).toBe(true);
        });

        it('stops on unhandled Escape and exits the process by default', async () => {
            tui.addComponent(new Label('l', 'hi'));
            await tui.start();
            tui.sendInput('\x1b');
            expect(tui.isRunning()).toBe(false);
            expect(fakeProcess.exit).toHaveBeenCalledWith(0);
        });

        it('stops without exiting the process when exitProcess is false', async () => {
            const embedded = new TUI('e', '1', 'e', { exitProcess: false });
            await embedded.start();
            embedded.sendInput('\x03');
            expect(embedded.isRunning()).toBe(false);
            expect(fakeProcess.exit).not.toHaveBeenCalled();
        });

        it('ignores Escape when exitOnEscape is false', async () => {
            const keep = new TUI('k', '1', 'k', { exitOnEscape: false });
            await keep.start();
            keep.sendInput('\x1b');
            expect(keep.isRunning()).toBe(true);
            keep.stop();
        });

        it('ignores Ctrl+C when exitOnCtrlC is false', async () => {
            const keep = new TUI('k', '1', 'k', { exitOnCtrlC: false });
            await keep.start();
            keep.sendInput('\x03');
            expect(keep.isRunning()).toBe(true);
            keep.stop();
        });

        it('runs onKey handlers before the component and offKey removes them', async () => {
            const menu = new Menu('menu', items());
            const onSelect = vi.fn();
            menu.setOnSelect(onSelect);
            tui.setRootComponent(menu);
            const handler = vi.fn();
            tui.onKey('q', handler);
            await tui.start();

            tui.sendInput('q');
            expect(handler).toHaveBeenCalledTimes(1);
            expect(onSelect).not.toHaveBeenCalled();

            tui.offKey('Q');
            tui.offKey('q');
            tui.sendInput('q');
            expect(handler).toHaveBeenCalledTimes(1);
            expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'q' }));
        });

        it('lets a key through when the onKey handler returns false', async () => {
            const menu = new Menu('menu', items());
            const onSelect = vi.fn();
            menu.setOnSelect(onSelect);
            tui.setRootComponent(menu);
            tui.onKey('q', () => false);
            await tui.start();
            tui.sendInput('q');
            expect(onSelect).toHaveBeenCalled();
        });

        it('supports key combinations with onKey', async () => {
            const save = vi.fn();
            tui.onKey('ctrl+s', save);
            await tui.start();
            tui.sendInput('\x13');
            expect(save).toHaveBeenCalled();
        });

        it('passes mouse events to onMouse listeners', async () => {
            const mouse = vi.fn();
            tui.onMouse(mouse);
            await tui.start();
            tui.sendInput('\x1b[<0;5;5M');
            expect(mouse).toHaveBeenCalledWith(expect.objectContaining({ type: 'mouse' }));
        });

        it('ignores sendInput when not running', () => {
            const menu = new Menu('menu', items());
            tui.setRootComponent(menu);
            tui.sendInput('\x1b[B');
            expect(menu.getSelectedIndex()).toBe(0);
        });

        it('reads input from stdin', async () => {
            const menu = new Menu('menu', items());
            tui.setRootComponent(menu);
            await tui.start();
            stdin.emit('data', Buffer.from('\x1b[B'));
            expect(menu.getSelectedIndex()).toBe(1);
        });
    });

    describe('rendering', () => {
        it('writes each line of a component at its position in full mode', async () => {
            const box = new Box('b', { border: true }, { x: 2, y: 3 }, { width: 4, height: 3 });
            tui.addComponent(box);
            await tui.start();
            const rows = mockTerminal.writeAt.mock.calls.map(c => [c[0], c[1]]);
            expect(rows).toEqual([[3, 4], [3, 5], [3, 6]]);
        });

        it('clips lines to the terminal size', async () => {
            mockTerminal.getTerminalSize.mockReturnValue({ width: 10, height: 2 });
            const box = new Box('b', {}, { x: 5, y: 0 }, { width: 20, height: 5 });
            box.setContent('x'.repeat(20));
            tui.addComponent(box);
            await tui.start();
            expect(mockTerminal.writeAt).toHaveBeenCalledTimes(2);
            expect(mockTerminal.writeAt.mock.calls[0][2]).toBe('xxxxx');
        });

        it('writes changes through terminal.write in diff mode and nothing when unchanged', async () => {
            const diff = new TUI('d', '1', 'd', { renderMode: 'diff' });
            const label = new Label('l', 'hello', 1, 1);
            diff.addComponent(label);
            await diff.start();
            expect(diff.getRenderMode()).toBe('diff');
            expect(mockTerminal.write).toHaveBeenCalledTimes(1);
            expect(mockTerminal.write.mock.calls[0][0]).toContain('hello');
            expect(mockTerminal.writeAt).not.toHaveBeenCalled();

            mockTerminal.write.mockClear();
            diff.render();
            expect(mockTerminal.write).not.toHaveBeenCalled();
            expect(diff.getLastFrameSize()).toBe(0);

            label.setText('jello');
            diff.render();
            expect(mockTerminal.write).toHaveBeenCalledTimes(1);
            expect(diff.getLastFrameSize()).toBeLessThan(40);
            diff.stop();
        });

        it('switches render mode at runtime', async () => {
            await tui.start();
            tui.addComponent(new Label('l', 'x'));
            tui.setRenderMode('diff');
            expect(mockTerminal.write).toHaveBeenCalled();
        });

        it('coalesces requestRender calls into one frame', async () => {
            const label = new Label('l', 'hi');
            tui.addComponent(label);
            await tui.start();
            await tick();
            label.renderSpy.mockClear();
            tui.requestRender();
            tui.requestRender();
            tui.requestRender();
            expect(label.renderSpy).not.toHaveBeenCalled();
            await tick();
            expect(label.renderSpy).toHaveBeenCalledTimes(1);
        });

        it('does not render off-screen components', async () => {
            const visible = new Label('v', 'on', 0, 0);
            const offRight = new Label('r', 'off', 100, 0);
            const offBottom = new Label('b', 'off', 0, 40);
            const hidden = new Label('h', 'hidden', 0, 1);
            hidden.setVisible(false);
            for (const c of [visible, offRight, offBottom, hidden]) tui.addComponent(c);
            await tui.start();
            expect(visible.renderSpy).toHaveBeenCalled();
            expect(offRight.renderSpy).not.toHaveBeenCalled();
            expect(offBottom.renderSpy).not.toHaveBeenCalled();
            expect(hidden.renderSpy).not.toHaveBeenCalled();
        });

        it('honors getRenderPosition()', async () => {
            const overlay = new Label('o', 'frame', 10, 10) as Label & { getRenderPosition(): { x: number; y: number } };
            overlay.getRenderPosition = () => ({ x: 2, y: 3 });
            tui.addComponent(overlay);
            await tui.start();
            expect(mockTerminal.writeAt).toHaveBeenCalledWith(3, 4, 'frame');
        });

        it('re-renders dirty components on the refresh interval', async () => {
            vi.useFakeTimers();
            try {
                const refreshing = new TUI('r', '1', 'r', { refreshInterval: 50 });
                const label = new Label('l', 'a');
                refreshing.addComponent(label);
                await refreshing.start();
                label.renderSpy.mockClear();
                vi.advanceTimersByTime(60);
                expect(label.renderSpy).not.toHaveBeenCalled();
                label.setText('b');
                vi.advanceTimersByTime(60);
                expect(label.renderSpy).toHaveBeenCalledTimes(1);
                refreshing.stop();
            } finally {
                vi.useRealTimers();
            }
        });

        it('re-renders after input', async () => {
            const label = new Label('l', 'x');
            tui.addComponent(label);
            await tui.start();
            await tick();
            label.renderSpy.mockClear();
            tui.sendInput('a');
            await tick();
            expect(label.renderSpy).toHaveBeenCalled();
        });
    });

    it('routes mouse clicks to the component under the pointer', async () => {
        const left = new Menu('left', items(), {}, { x: 0, y: 0 });
        const right = new Menu('right', items(), {}, { x: 40, y: 0 });
        const onSelect = vi.fn();
        right.setOnSelect(onSelect);
        tui.addComponent(left);
        tui.addComponent(right);
        await tui.start();
        // SGR coordinates are 1-based: column 42, row 3 → (41, 2) → second item of `right`
        tui.sendInput('\x1b[<0;42;3M');
        expect(tui.getFocusedComponent()).toBe(right);
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
    });

    it('updates a component by id', async () => {
        const label = new Label('l', 'x');
        const update = vi.spyOn(label, 'update');
        tui.addComponent(label);
        await tui.start();
        tui.updateComponent('l', { v: 1 });
        expect(update).toHaveBeenCalledWith({ v: 1 });
    });

    it('removes components and refocuses', async () => {
        const first = new Menu('first', items());
        const second = new Menu('second', items(), {}, { x: 40, y: 0 });
        tui.addComponent(first);
        tui.addComponent(second);
        await tui.start();
        expect(tui.removeComponent('first')).toBe(true);
        expect(tui.getFocusedComponent()).toBe(second);
        expect(tui.removeComponent('first')).toBe(false);
    });

    it('accepts parsed InputEvents shape in components', async () => {
        const received: InputEvent[] = [];
        const probe = new (class extends Label {
            handleInput(e: InputEvent): boolean { received.push(e); return true; }
        })('p', 'p');
        tui.addComponent(probe);
        await tui.start();
        tui.sendInput('x');
        expect(received).toEqual([{ type: 'key', key: 'x', ctrl: false, alt: false, shift: false }]);
    });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const mockTerminal = {
    isTUISupported: vi.fn(() => true),
    getUnsupportedReason: vi.fn(() => null),
    enableRawMode: vi.fn(),
    enterAlternateScreen: vi.fn(),
    hideCursor: vi.fn(),
    clearScreen: vi.fn(),
    enableMouse: vi.fn(),
    write: vi.fn(),
    writeAt: vi.fn(),
    getTerminalSize: vi.fn(() => ({ width: 200, height: 60 })),
    detectCapabilities: vi.fn(() => ({ colors: 256, unicode: true, mouse: true, alternateScreen: true })),
    restore: vi.fn()
};

vi.mock('../../src/tui/terminal-controller.js', () => ({
    TerminalController: vi.fn(() => mockTerminal)
}));

import { ScreenBuffer } from '../../src/tui/screen-buffer';
import { InputManager } from '../../src/tui/input-manager';
import { TUI } from '../../src/tui/tui';
import { BaseComponent } from '../../src/tui/base-component';

vi.stubGlobal('process', {
    stdin: Object.assign(new EventEmitter(), { isTTY: true }),
    stdout: Object.assign(new EventEmitter(), { isTTY: true, columns: 200, rows: 60, write: vi.fn() }),
    platform: 'linux',
    env: {},
    exit: vi.fn(),
    on: vi.fn(),
    once: vi.fn()
});

class Cell extends BaseComponent {
    renderCount = 0;
    constructor(id: string, x: number, y: number, private text: string) {
        super(id, { x, y }, { width: text.length, height: 1 });
    }
    render(): string {
        this.renderCount++;
        this.markClean();
        return `\x1b[3${this.renderCount % 8}m${this.text}\x1b[0m`;
    }
    setText(text: string): void {
        this.text = text;
        this.markDirty();
    }
}

function fillFrame(buffer: ScreenBuffer, seed: string): void {
    for (let y = 0; y < buffer.getHeight(); y++) {
        buffer.write(0, y, `\x1b[32m${seed.repeat(buffer.getWidth())}\x1b[0m`);
    }
}

describe('rendering performance', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('writes nothing for an unchanged 200x60 frame', () => {
        const buffer = new ScreenBuffer(200, 60);
        fillFrame(buffer, 'x');
        buffer.diff();
        buffer.clear();
        fillFrame(buffer, 'x');
        expect(buffer.diff()).toBe('');
    });

    it('writes far less for a one-cell change than for a full frame', () => {
        const buffer = new ScreenBuffer(200, 60);
        fillFrame(buffer, 'x');
        const full = buffer.diff();
        expect(full.length).toBeGreaterThan(200 * 60);

        buffer.write(100, 30, '\x1b[32my\x1b[0m');
        const change = buffer.diff();
        expect(change.length).toBeLessThan(64);
        expect(buffer.getLastDiffStats().changedCells).toBe(1);
    });

    it('diffs 100 full 200x60 frames quickly', () => {
        const buffer = new ScreenBuffer(200, 60);
        const start = performance.now();
        for (let i = 0; i < 100; i++) {
            buffer.clear();
            fillFrame(buffer, i % 2 ? 'a' : 'b');
            buffer.diff();
        }
        expect(performance.now() - start).toBeLessThan(3000);
    });

    it('parses 10,000 keystrokes in under 500ms', () => {
        const manager = new InputManager();
        let count = 0;
        manager.addGlobalListener(() => { count++; return true; });
        const chunk = 'abc\x1b[A\x1b[1;5C\x1b[<0;10;5M\r ';
        const perChunk = 8;
        const start = performance.now();
        for (let i = 0; i < 10000 / perChunk; i++) {
            manager.feed(chunk);
        }
        const elapsed = performance.now() - start;
        expect(count).toBe(10000);
        expect(elapsed).toBeLessThan(500);
    });

    it('renders 500 components in diff mode in under a second', async () => {
        const tui = new TUI('perf', '1', 'perf', { renderMode: 'diff' });
        const cells: Cell[] = [];
        for (let i = 0; i < 500; i++) {
            const cell = new Cell(`c${i}`, (i % 20) * 10, Math.floor(i / 20) * 2, `item${i}`);
            cells.push(cell);
            tui.addComponent(cell);
        }
        const start = performance.now();
        await tui.start();
        for (let frame = 0; frame < 10; frame++) {
            cells[frame].setText(`frame${frame}`);
            tui.render();
        }
        const elapsed = performance.now() - start;
        tui.stop();
        expect(elapsed).toBeLessThan(1000);
    });

    it('does not re-render clean components in diff mode', async () => {
        const tui = new TUI('cache', '1', 'cache', { renderMode: 'diff' });
        const stable = new Cell('stable', 0, 0, 'stable');
        const changing = new Cell('changing', 0, 2, 'v0');
        tui.addComponent(stable);
        tui.addComponent(changing);
        await tui.start();
        const renderSpy = vi.spyOn(stable, 'render');

        for (let i = 1; i <= 5; i++) {
            changing.setText(`v${i}`);
            tui.render();
        }
        tui.stop();

        expect(renderSpy).not.toHaveBeenCalled();
        expect(changing.renderCount).toBe(6);
        // The stable component still appears on screen (from the cache)
        const output = mockTerminal.write.mock.calls.map(c => c[0]).join('');
        expect(output).toContain('stable');
    });

    it('re-renders every component each frame in full mode', async () => {
        const tui = new TUI('full', '1', 'full');
        const stable = new Cell('stable', 0, 0, 'stable');
        tui.addComponent(stable);
        await tui.start();
        tui.render();
        tui.render();
        tui.stop();
        expect(stable.renderCount).toBe(3);
    });
});

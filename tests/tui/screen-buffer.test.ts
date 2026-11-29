import { describe, it, expect, beforeEach } from 'vitest';
import { ScreenBuffer } from '../../src/tui/screen-buffer';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const RED = '\x1b[31m';
const RESET = '\x1b[0m';

describe('ScreenBuffer', () => {
    let buffer: ScreenBuffer;

    beforeEach(() => {
        buffer = new ScreenBuffer(10, 3);
    });

    it('starts blank with the given size', () => {
        expect(buffer.getWidth()).toBe(10);
        expect(buffer.getHeight()).toBe(3);
        expect(buffer.getLines()).toEqual(['          ', '          ', '          ']);
    });

    it('writes text at a position', () => {
        buffer.write(2, 1, 'hey');
        expect(buffer.getLines()[1]).toBe('  hey     ');
    });

    it('tracks styles per cell and clears them on reset', () => {
        buffer.write(0, 0, `${RED}ab${RESET}c`);
        expect(buffer.getCell(0, 0)).toEqual({ char: 'a', style: RED });
        expect(buffer.getCell(1, 0)?.style).toBe(RED);
        expect(buffer.getCell(2, 0)).toEqual({ char: 'c', style: '' });
    });

    it('accumulates multiple SGR codes', () => {
        buffer.write(0, 0, `\x1b[1m${RED}x`);
        expect(buffer.getCell(0, 0)?.style).toBe('\x1b[1m' + RED);
    });

    it('ignores non-SGR escape sequences', () => {
        buffer.write(0, 0, 'a\x1b[2Kb');
        expect(buffer.getLines()[0].startsWith('ab')).toBe(true);
    });

    it('clips to the buffer bounds', () => {
        buffer.write(8, 2, 'abcdef\nmore');
        buffer.write(-2, 0, 'xyz');
        expect(buffer.getLines()).toEqual(['z         ', '          ', '        ab']);
    });

    it('clips to a clip rectangle', () => {
        buffer.write(0, 0, 'abcdef\nghijkl\nmnopqr', { x: 1, y: 1, width: 3, height: 1 });
        expect(buffer.getLines()).toEqual(['          ', ' hij      ', '          ']);
    });

    it('continues on the next row at the starting column after a newline', () => {
        buffer.write(3, 0, 'ab\ncd');
        expect(buffer.getLines()[0]).toBe('   ab     ');
        expect(buffer.getLines()[1]).toBe('   cd     ');
    });

    it('stores wide characters in two cells', () => {
        buffer.write(0, 0, '中a');
        expect(buffer.getCell(0, 0)?.char).toBe('中');
        expect(buffer.getCell(1, 0)?.char).toBe('');
        expect(buffer.getCell(2, 0)?.char).toBe('a');
    });

    it('does not split a wide character at the edge', () => {
        buffer.write(9, 0, '中');
        expect(buffer.getCell(9, 0)?.char).toBe(' ');
    });

    it('draws every cell on the first diff', () => {
        buffer.write(0, 0, 'hi');
        const out = buffer.diff();
        expect(AnsiUtils.stripAnsi(out)).toContain('hi');
        expect(out.startsWith('\x1b[1;1H')).toBe(true);
        expect(buffer.getLastDiffStats().changedCells).toBe(30);
    });

    it('produces no output for an unchanged frame', () => {
        buffer.write(0, 0, 'hi');
        buffer.diff();
        buffer.clear();
        buffer.write(0, 0, 'hi');
        expect(buffer.diff()).toBe('');
        expect(buffer.getLastDiffStats()).toEqual({ changedCells: 0, runs: 0, bytes: 0 });
    });

    it('writes one run with a 1-based cursor move for a single changed cell', () => {
        buffer.write(0, 0, 'hello');
        buffer.diff();
        buffer.clear();
        buffer.write(0, 0, 'hallo');
        const out = buffer.diff();
        const stats = buffer.getLastDiffStats();
        expect(stats.runs).toBe(1);
        expect(stats.changedCells).toBe(1);
        expect(out).toContain('\x1b[1;2H');
        expect(AnsiUtils.stripAnsi(out)).toBe('a');
    });

    it('redraws style-only changes', () => {
        buffer.write(0, 0, 'a');
        buffer.diff();
        buffer.clear();
        buffer.write(0, 0, `${RED}a`);
        const out = buffer.diff();
        expect(out).toContain(RED);
        expect(buffer.getLastDiffStats().changedCells).toBe(1);
    });

    it('keeps the previous frame content for partial redraws', () => {
        buffer.write(0, 0, 'abc');
        buffer.diff();
        // Without clear(), the next frame starts from the current content
        buffer.write(1, 0, 'X');
        expect(buffer.getLines()[0].startsWith('aXc')).toBe(true);
        expect(AnsiUtils.stripAnsi(buffer.diff())).toBe('X');
    });

    it('redraws everything after resize', () => {
        buffer.write(0, 0, 'a');
        buffer.diff();
        buffer.resize(4, 2);
        buffer.write(0, 0, 'a');
        buffer.diff();
        expect(buffer.getLastDiffStats().changedCells).toBe(8);
    });

    it('redraws everything after invalidate', () => {
        buffer.diff();
        buffer.invalidate();
        buffer.diff();
        expect(buffer.getLastDiffStats().changedCells).toBe(30);
    });

    it('returns styled lines that keep their styles', () => {
        buffer.write(0, 0, `${RED}ab${RESET}c`);
        const [first] = buffer.getStyledLines();
        expect(first.startsWith(RED + 'ab' + RESET + 'c')).toBe(true);
        expect(AnsiUtils.visibleLength(first)).toBe(10);
    });

    it('fills rectangles', () => {
        buffer.fill(1, 1, 3, 5, '#', RED);
        expect(buffer.getLines()).toEqual(['          ', ' ###      ', ' ###      ']);
        expect(buffer.getCell(2, 2)?.style).toBe(RED);
    });

    it('attaches combining marks to the previous cell', () => {
        buffer.write(0, 0, 'éx');
        expect(buffer.getCell(0, 0)?.char).toBe('é');
        expect(buffer.getCell(1, 0)?.char).toBe('x');
    });
});

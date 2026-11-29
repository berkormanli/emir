import { describe, it, expect } from 'vitest';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const RED = '\x1b[31m';
const RESET = '\x1b[0m';

describe('AnsiUtils string helpers', () => {
    describe('stripAnsi', () => {
        it('removes SGR, cursor and OSC sequences', () => {
            expect(AnsiUtils.stripAnsi(`${RED}red${RESET}`)).toBe('red');
            expect(AnsiUtils.stripAnsi('\x1b[2;3Hhi\x1b[?25l')).toBe('hi');
            expect(AnsiUtils.stripAnsi('\x1b]0;title\x07text')).toBe('text');
            expect(AnsiUtils.stripAnsi('\x1b[38;2;1;2;3mrgb')).toBe('rgb');
        });

        it('leaves plain text alone', () => {
            expect(AnsiUtils.stripAnsi('plain')).toBe('plain');
        });
    });

    describe('visibleLength', () => {
        it('ignores ANSI codes', () => {
            expect(AnsiUtils.visibleLength(`${RED}abc${RESET}`)).toBe(3);
        });

        it('counts CJK and emoji as two columns', () => {
            expect(AnsiUtils.visibleLength('中文')).toBe(4);
            expect(AnsiUtils.visibleLength('😀')).toBe(2);
            expect(AnsiUtils.visibleLength('a📁b')).toBe(4);
        });

        it('counts combining marks and zero-width characters as zero', () => {
            expect(AnsiUtils.visibleLength('é')).toBe(1);
            expect(AnsiUtils.visibleLength('a​b')).toBe(2);
        });

        it('counts box-drawing characters as one column', () => {
            expect(AnsiUtils.visibleLength('┌─┐')).toBe(3);
        });
    });

    describe('truncate', () => {
        it('returns short text unchanged', () => {
            expect(AnsiUtils.truncate('abc', 5)).toBe('abc');
            expect(AnsiUtils.truncate(`${RED}abc${RESET}`, 3)).toBe(`${RED}abc${RESET}`);
        });

        it('cuts plain text to the width', () => {
            expect(AnsiUtils.truncate('abcdef', 3)).toBe('abc');
        });

        it('keeps ANSI codes and appends a reset', () => {
            const out = AnsiUtils.truncate(`${RED}abcdef${RESET}`, 3);
            expect(out).toBe(`${RED}abc${RESET}`);
            expect(AnsiUtils.visibleLength(out)).toBe(3);
        });

        it('counts the ellipsis in the width', () => {
            const out = AnsiUtils.truncate('abcdef', 4, '…');
            expect(out).toBe('abc…');
            expect(AnsiUtils.visibleLength(out)).toBe(4);
        });

        it('does not split wide characters', () => {
            expect(AnsiUtils.truncate('中文字', 3)).toBe('中');
        });

        it('returns an empty string for zero width', () => {
            expect(AnsiUtils.truncate('abc', 0)).toBe('');
        });
    });

    describe('padding', () => {
        it('padEnd pads by visible width', () => {
            const out = AnsiUtils.padEnd(`${RED}ab${RESET}`, 5);
            expect(out).toBe(`${RED}ab${RESET}   `);
            expect(AnsiUtils.padEnd('abcdef', 3)).toBe('abcdef');
        });

        it('padStart pads on the left', () => {
            expect(AnsiUtils.padStart('ab', 4)).toBe('  ab');
            expect(AnsiUtils.padStart('中', 3)).toBe(' 中');
        });

        it('fit truncates or pads to an exact width', () => {
            expect(AnsiUtils.fit('abcdef', 4)).toBe('abcd');
            expect(AnsiUtils.fit('ab', 4)).toBe('ab  ');
            expect(AnsiUtils.visibleLength(AnsiUtils.fit(`${RED}abcdef`, 4))).toBe(4);
        });
    });

    describe('mouse and paste modes', () => {
        it('enables click and drag reporting with SGR encoding', () => {
            const seq = AnsiUtils.enableMouse();
            expect(seq).toContain('\x1b[?1000h');
            expect(seq).toContain('\x1b[?1002h');
            expect(seq).toContain('\x1b[?1006h');
            expect(seq).not.toContain('\x1b[?1003h');
        });

        it('enables motion tracking on request', () => {
            expect(AnsiUtils.enableMouse(true)).toContain('\x1b[?1003h');
        });

        it('disables every mouse mode', () => {
            const seq = AnsiUtils.disableMouse();
            for (const mode of ['1000', '1002', '1003', '1006']) {
                expect(seq).toContain(`\x1b[?${mode}l`);
            }
        });

        it('toggles bracketed paste', () => {
            expect(AnsiUtils.enableBracketedPaste()).toBe('\x1b[?2004h');
            expect(AnsiUtils.disableBracketedPaste()).toBe('\x1b[?2004l');
        });
    });
});

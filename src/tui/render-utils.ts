// Internal helpers for components' render() output. Not exported from the
// package: components use them to honor the size contract (exactly
// `size.height` lines, each exactly `size.width` cells wide).

import { AnsiUtils } from './ansi-utils';
import type { Position, Size } from './types';

function isPosition(value: unknown): value is Position {
    return typeof value === 'object' && value !== null &&
        typeof (value as Position).x === 'number' &&
        typeof (value as Position).y === 'number';
}

/**
 * Normalizes overloaded component constructor arguments so components can
 * accept both `(id, options?, position?, size?)` and the legacy
 * `(id, position, size, config?)` order.
 */
export function resolveComponentArgs<T extends object>(
    optionsOrPosition: T | Position | undefined,
    positionOrSize: Position | Size | undefined,
    sizeOrOptions: Size | T | undefined,
    defaultSize: Size | ((options: T) => Size)
): { position: Position; size: Size; options: T } {
    const resolveDefault = (opts: T) =>
        typeof defaultSize === 'function' ? defaultSize(opts) : { ...defaultSize };
    if (isPosition(optionsOrPosition)) {
        const options = ((sizeOrOptions as T | undefined) ?? {}) as T;
        return {
            position: optionsOrPosition,
            size: (positionOrSize as Size | undefined) ?? resolveDefault(options),
            options
        };
    }
    const options = ((optionsOrPosition as T | undefined) ?? {}) as T;
    return {
        position: (positionOrSize as Position | undefined) ?? { x: 0, y: 0 },
        size: (sizeOrOptions as Size | undefined) ?? resolveDefault(options),
        options
    };
}

/**
 * Make a frame exactly `width` x `height` cells: each line is truncated or
 * padded to `width` (ANSI-aware, wide characters counted as 2), and lines are
 * cut or padded with blank lines to `height`.
 */
export function fitFrame(lines: string[], width: number, height: number): string {
    const w = Math.max(0, width);
    const h = Math.max(0, height);
    const out: string[] = [];
    for (let i = 0; i < h; i++) {
        out.push(AnsiUtils.fit(lines[i] ?? '', w));
    }
    return out.join('\n');
}

/**
 * Word-wrap text to `width` columns. Lines that fit are kept unchanged;
 * longer lines are wrapped at spaces, and words longer than a line are
 * broken. Existing newlines are kept. Returns at least one line.
 */
export function wrapText(text: string, width: number): string[] {
    if (width <= 0) return [''];
    const result: string[] = [];
    for (const paragraph of text.split('\n')) {
        // Lines that already fit are kept as they are (indentation included)
        if (AnsiUtils.visibleLength(paragraph) <= width) {
            result.push(paragraph);
            continue;
        }
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            let rest = word;
            while (AnsiUtils.visibleLength(rest) > width) {
                if (line) { result.push(line); line = ''; }
                const head = AnsiUtils.truncate(rest, width);
                // truncate() may append a reset that is not part of `rest`
                const reset = AnsiUtils.reset();
                const consumed = rest.startsWith(head) ? head.length : head.length - reset.length;
                if (AnsiUtils.visibleLength(head) === 0 || consumed <= 0) {
                    // The next character is wider than the line (a 2-cell
                    // character at width 1): stop breaking this word and
                    // leave the cut to the caller's frame fitting.
                    break;
                }
                result.push(head);
                rest = rest.slice(consumed);
            }
            if (!line) line = rest;
            else if (AnsiUtils.visibleLength(line) + 1 + AnsiUtils.visibleLength(rest) <= width) line += ' ' + rest;
            else { result.push(line); line = rest; }
        }
        result.push(line);
    }
    return result.length ? result : [''];
}

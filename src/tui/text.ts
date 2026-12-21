import { BaseComponent } from './base-component';
import type { Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame, wrapText } from './render-utils';
import { ThemeManager, type ColorScheme } from './theme';

export type TextAlign = 'left' | 'center' | 'right';
export type TextColor = keyof ColorScheme | number;

export interface TextOptions {
    text?: string;
    align?: TextAlign;
    verticalAlign?: 'top' | 'middle' | 'bottom';
    wrap?: boolean;
    ellipsis?: string;
    color?: TextColor;
    backgroundColor?: TextColor;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    dim?: boolean;
    strikethrough?: boolean;
    padding?: number | [number, number];
}

const DEFAULT_MAX_WIDTH = 80;

function resolvePadding(padding: number | [number, number] | undefined): { v: number; h: number } {
    if (typeof padding === 'number') {
        const p = Math.max(0, Math.floor(padding));
        return { v: p, h: p };
    }
    if (Array.isArray(padding)) {
        return {
            v: Math.max(0, Math.floor(padding[0] ?? 0)),
            h: Math.max(0, Math.floor(padding[1] ?? 0))
        };
    }
    return { v: 0, h: 0 };
}

function measureDefaultSize(options: TextOptions): Size {
    const pad = resolvePadding(options.padding);
    const raw = options.text ?? '';
    const paragraphs = raw.split('\n');
    const maxLine = paragraphs.reduce((max, line) => Math.max(max, AnsiUtils.visibleLength(line)), 0);
    const contentWidth = Math.max(1, Math.min(DEFAULT_MAX_WIDTH, maxLine));
    const lines = options.wrap === false ? paragraphs : wrapText(raw, contentWidth);
    return {
        width: Math.max(1, contentWidth + pad.h * 2),
        height: Math.max(1, lines.length + pad.v * 2)
    };
}

/**
 * Styled, word-wrapped, ANSI-safe static text component for layouts.
 */
export class Text extends BaseComponent {
    private options: TextOptions;
    private theme: ThemeManager;

    constructor(
        id: string,
        textOrOptions: string | TextOptions = {},
        position: Position = { x: 0, y: 0 },
        size?: Size
    ) {
        const options: TextOptions = typeof textOrOptions === 'string'
            ? { text: textOrOptions }
            : { ...textOrOptions };
        super(id, position, size ?? measureDefaultSize(options));
        this.options = options;
        this.focusable = false;
        this.theme = ThemeManager.getInstance();
    }

    setText(text: string): void {
        if (this.options.text === text) return;
        this.options.text = text;
        this.markDirty();
    }

    getText(): string {
        return this.options.text ?? '';
    }

    setOptions(options: Partial<TextOptions>): void {
        this.options = { ...this.options, ...options };
        this.markDirty();
    }

    getOptions(): TextOptions {
        return { ...this.options };
    }

    private stylePrefix(): string {
        const caps = this.theme.getColorCapabilities();
        const colors = this.theme.getCurrentTheme().colors;
        const resolveColor = (c: TextColor): number => (typeof c === 'number' ? c : colors[c]);
        let prefix = '';
        if (this.options.bold) prefix += AnsiUtils.bold();
        if (this.options.italic) prefix += AnsiUtils.italic();
        if (this.options.underline) prefix += AnsiUtils.underline();
        if (this.options.dim) prefix += AnsiUtils.dim();
        if (this.options.strikethrough) prefix += AnsiUtils.strikethrough();
        if (caps > 0) {
            if (this.options.color !== undefined) {
                prefix += AnsiUtils.setForegroundColor(resolveColor(this.options.color));
            }
            if (this.options.backgroundColor !== undefined) {
                prefix += AnsiUtils.setBackgroundColor(resolveColor(this.options.backgroundColor));
            }
        }
        return prefix;
    }

    private alignLine(text: string, width: number, align: TextAlign): string {
        const len = AnsiUtils.visibleLength(text);
        if (len >= width) return AnsiUtils.truncate(text, width);
        const gap = width - len;
        if (align === 'right') return ' '.repeat(gap) + text;
        if (align === 'center') {
            const left = Math.floor(gap / 2);
            return ' '.repeat(left) + text + ' '.repeat(gap - left);
        }
        return text + ' '.repeat(gap);
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const pad = resolvePadding(this.options.padding);
        const innerWidth = Math.max(0, width - pad.h * 2);
        const innerHeight = Math.max(0, height - pad.v * 2);
        const raw = this.options.text ?? '';
        const align = this.options.align ?? 'left';
        const vAlign = this.options.verticalAlign ?? 'top';
        const wrap = this.options.wrap ?? true;
        const ellipsis = this.options.ellipsis ?? '…';

        let contentLines: string[];
        if (innerWidth === 0 || innerHeight === 0) {
            contentLines = [];
        } else if (wrap) {
            contentLines = wrapText(raw, innerWidth);
        } else {
            contentLines = raw.split('\n').map((line) => AnsiUtils.truncate(line, innerWidth, ellipsis));
        }

        if (contentLines.length > innerHeight) {
            contentLines = contentLines.slice(0, innerHeight);
        }

        const extraRows = Math.max(0, innerHeight - contentLines.length);
        let topGap = 0;
        if (vAlign === 'middle') topGap = Math.floor(extraRows / 2);
        else if (vAlign === 'bottom') topGap = extraRows;

        const prefix = this.stylePrefix();
        const reset = prefix ? AnsiUtils.reset() : '';
        const hPad = ' '.repeat(pad.h);
        const blankRow = prefix ? prefix + ' '.repeat(width) + reset : ' '.repeat(width);
        const out: string[] = [];

        for (let row = 0; row < height; row++) {
            const innerRow = row - pad.v - topGap;
            if (row < pad.v || row >= height - pad.v || innerRow < 0 || innerRow >= contentLines.length) {
                out.push(blankRow);
                continue;
            }
            const aligned = this.alignLine(contentLines[innerRow], innerWidth, align);
            const full = hPad + aligned + hPad;
            out.push(prefix ? prefix + full + reset : full);
        }

        this.markClean();
        return fitFrame(out, width, height);
    }
}

/**
 * Internal drawing helpers shared by the form components (DatePicker,
 * ColorPicker, RichTextEditor, EnhancedForm). Not exported from any entry point.
 */
import { AnsiUtils } from '../../ansi-utils';
import { ThemeManager, type ColorScheme } from '../../theme';

export interface RGB {
    r: number;
    g: number;
    b: number;
}

/** A color: a theme color key, a raw palette index (0-255) or an RGB triple. */
export type PaintColor = keyof ColorScheme | number | RGB;

export interface CellStyle {
    fg?: PaintColor;
    bg?: PaintColor;
    bold?: boolean;
    dim?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    reverse?: boolean;
}

const TRUECOLOR = 16777216;

/** Nearest xterm 256-color index for an RGB color. */
export function rgbTo256(r: number, g: number, b: number): number {
    const toCube = (v: number) => (v < 48 ? 0 : v < 115 ? 1 : Math.min(5, Math.floor((v - 35) / 40)));
    const levels = [0, 95, 135, 175, 215, 255];
    const cr = toCube(r), cg = toCube(g), cb = toCube(b);
    const cubeIndex = 16 + 36 * cr + 6 * cg + cb;
    const cubeDist = (levels[cr] - r) ** 2 + (levels[cg] - g) ** 2 + (levels[cb] - b) ** 2;
    const avg = Math.round((r + g + b) / 3);
    const grayStep = Math.max(0, Math.min(23, Math.round((avg - 8) / 10)));
    const grayValue = 8 + grayStep * 10;
    const grayDist = (grayValue - r) ** 2 + (grayValue - g) ** 2 + (grayValue - b) ** 2;
    return grayDist < cubeDist ? 232 + grayStep : cubeIndex;
}

function colorCode(color: PaintColor, background: boolean): string {
    const theme = ThemeManager.getInstance();
    const caps = theme.getColorCapabilities();
    if (caps === 0) return '';
    let value: number | RGB;
    if (typeof color === 'string') {
        value = theme.getCurrentTheme().colors[color];
        if (value === undefined) return '';
    } else {
        value = color;
    }
    if (typeof value === 'number') {
        if (value < 0 || value > 255) return '';
        if (value < 8) return `\x1b[${background ? 4 : 3}${value}m`;
        if (value < 16) return `\x1b[${background ? 10 : 9}${value - 8}m`;
        return `\x1b[${background ? 48 : 38};5;${value}m`;
    }
    const r = clampByte(value.r), g = clampByte(value.g), b = clampByte(value.b);
    if (caps >= TRUECOLOR) return `\x1b[${background ? 48 : 38};2;${r};${g};${b}m`;
    return `\x1b[${background ? 48 : 38};5;${rgbTo256(r, g, b)}m`;
}

function clampByte(v: number): number {
    return Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0)));
}

/** The SGR sequence that switches on `style` ('' for no style). */
export function sgr(style: CellStyle): string {
    let out = '';
    if (style.bold) out += '\x1b[1m';
    if (style.dim) out += '\x1b[2m';
    if (style.italic) out += '\x1b[3m';
    if (style.underline) out += '\x1b[4m';
    if (style.reverse) out += '\x1b[7m';
    if (style.strike) out += '\x1b[9m';
    if (style.fg !== undefined) out += colorCode(style.fg, false);
    if (style.bg !== undefined) out += colorCode(style.bg, true);
    return out;
}

/** Style `text` and reset afterwards. Plain text is returned unchanged. */
export function paint(text: string, style: CellStyle): string {
    if (!text) return '';
    const open = sgr(style);
    return open ? open + text + '\x1b[0m' : text;
}

/** One styled terminal cell (a character of width 1 or 2). */
export interface Cell {
    ch: string;
    style?: CellStyle;
}

/** Join cells into one string, emitting SGR codes only where the style changes. */
export function cellsToString(cells: Cell[]): string {
    let out = '';
    let current = '';
    for (const cell of cells) {
        const open = cell.style ? sgr(cell.style) : '';
        if (open !== current) {
            if (current) out += '\x1b[0m';
            out += open;
            current = open;
        }
        out += cell.ch;
    }
    if (current) out += '\x1b[0m';
    return out;
}

/** Split plain text into display characters with their widths. */
export function chars(text: string): Array<{ ch: string; w: number; index: number }> {
    const out: Array<{ ch: string; w: number; index: number }> = [];
    let index = 0;
    for (const ch of text) {
        out.push({ ch, w: AnsiUtils.charWidth(ch.codePointAt(0)!), index });
        index += ch.length;
    }
    return out;
}

/** The first candidate that fits `width`, else the last one truncated with an ellipsis. */
export function pickFitting(candidates: string[], width: number): string {
    for (const c of candidates) {
        if (AnsiUtils.visibleLength(c) <= width) return c;
    }
    const last = candidates[candidates.length - 1] ?? '';
    return AnsiUtils.truncate(last, width, width > 1 ? '…' : '');
}

/** Center plain or styled text in `width` columns (truncating with `…`). */
export function center(text: string, width: number): string {
    const len = AnsiUtils.visibleLength(text);
    if (len >= width) return AnsiUtils.truncate(text, width, width > 1 ? '…' : '');
    const left = Math.floor((width - len) / 2);
    return ' '.repeat(left) + text + ' '.repeat(width - len - left);
}

export interface BoxOptions {
    title?: string;
    focused?: boolean;
    /** Text drawn at the right end of the bottom border. */
    footer?: string;
}

/**
 * Wrap `content` (already fitted to `width - 2`) in the theme's border, making
 * exactly `height` lines of `width` cells. The border uses the focus color when
 * `focused` is set, the theme border color otherwise.
 */
export function drawBox(content: string[], width: number, height: number, options: BoxOptions = {}): string[] {
    const theme = ThemeManager.getInstance();
    const raw = theme.getBorderChars();
    const pick = (c: string | undefined, fallback: string) => (c && AnsiUtils.visibleLength(c) === 1 ? c : fallback);
    const bc = {
        tl: pick(raw.topLeft, ' '), tr: pick(raw.topRight, ' '),
        bl: pick(raw.bottomLeft, ' '), br: pick(raw.bottomRight, ' '),
        h: pick(raw.horizontal, ' '), v: pick(raw.vertical, ' ')
    };
    const borderStyle: CellStyle = options.focused
        ? { fg: 'focus' }
        : (theme.getCurrentTheme().borders.color !== undefined ? { fg: theme.getCurrentTheme().borders.color } : {});
    const b = (s: string) => paint(s, borderStyle);
    const inner = Math.max(0, width - 2);

    const edge = (left: string, right: string, label: string | undefined, bold: boolean, alignRight: boolean): string => {
        if (width < 2) return AnsiUtils.fit(b(bc.h.repeat(Math.max(0, width))), width);
        let mid = b(bc.h.repeat(inner));
        if (label && inner >= 5) {
            const text = AnsiUtils.truncate(label, inner - 4, '…');
            const len = AnsiUtils.visibleLength(text);
            const styled = paint(text, bold ? { bold: true, fg: options.focused ? 'focus' : undefined } : { fg: 'textSecondary' });
            const rest = inner - len - 3;
            mid = alignRight
                ? b(bc.h.repeat(rest)) + ' ' + styled + ' ' + b(bc.h)
                : b(bc.h) + ' ' + styled + ' ' + b(bc.h.repeat(rest));
        }
        return b(left) + mid + b(right);
    };

    const lines: string[] = [];
    if (height <= 0) return lines;
    lines.push(edge(bc.tl, bc.tr, options.title, true, false));
    for (let i = 0; i < height - 2; i++) {
        const row = AnsiUtils.fit(content[i] ?? '', inner);
        lines.push(width >= 2 ? b(bc.v) + row + b(bc.v) : AnsiUtils.fit(row, width));
    }
    if (height >= 2) lines.push(edge(bc.bl, bc.br, options.footer, false, true));
    return lines;
}

/** Parse `#rgb`, `#rrggbb`, `rgb(r, g, b)` or a theme color key into a paint color. */
export function parsePaintColor(value: string | undefined): PaintColor | undefined {
    if (!value) return undefined;
    const v = value.trim();
    const hex = v.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
        const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
        return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
    const rgb = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3] };
    const colors = ThemeManager.getInstance().getCurrentTheme().colors;
    if (Object.prototype.hasOwnProperty.call(colors, v)) return v as keyof ColorScheme;
    return undefined;
}

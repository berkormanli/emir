/**
 * Internal helpers shared by the experimental charts (gauge, heatmap,
 * scatter, stacked area, streaming). Not exported from any entry point.
 */
import { AnsiUtils } from '../../ansi-utils';
import { ThemeManager, type ColorScheme } from '../../theme';

export type RGB = [number, number, number];

/** A resolved color: an ANSI palette index (follows the terminal's palette) or an RGB triple. */
export interface ColorSpec {
    ansi?: number;
    rgb?: RGB;
}

/** Default series colors: distinct hues that read well on dark and light backgrounds. */
export const SERIES_PALETTE = ['#5b9cf6', '#f2a541', '#4fc79a', '#e46a9b', '#a98bf5', '#e5c454'];

/** Approximate RGB of the 16 ANSI colors, used for gradients and dimming. */
const ANSI_RGB: RGB[] = [
    [29, 31, 33], [224, 108, 117], [152, 195, 121], [229, 192, 123],
    [97, 175, 239], [198, 120, 221], [86, 182, 194], [200, 204, 212],
    [92, 99, 112], [255, 123, 134], [181, 232, 144], [255, 214, 138],
    [130, 196, 255], [222, 155, 245], [127, 216, 228], [255, 255, 255]
];

const NAMED_ANSI: Record<string, number> = {
    black: 0, red: 1, green: 2, yellow: 3, blue: 4, magenta: 5, cyan: 6, white: 7,
    gray: 8, grey: 8, brightblack: 8, brightred: 9, brightgreen: 10, brightyellow: 11,
    brightblue: 12, brightmagenta: 13, brightcyan: 14, brightwhite: 15
};

const NAMED_RGB: Record<string, string> = {
    orange: '#f2a541', purple: '#a98bf5', violet: '#a98bf5', pink: '#e46a9b', teal: '#3fb6a8'
};

function parseHex(hex: string): RGB | null {
    const h = hex.replace('#', '');
    if (/^[0-9a-f]{3}$/i.test(h)) {
        return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    if (/^[0-9a-f]{6}$/i.test(h)) {
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    return null;
}

/**
 * Resolve a color name: a theme color key ('primary', 'error', ...), an ANSI
 * color name ('red', 'brightBlue', ...), a hex value ('#ff8800') or
 * 'rgb(r, g, b)'. Returns null for unknown names.
 */
export function resolveColor(color: string | undefined, theme: ThemeManager = ThemeManager.getInstance()): ColorSpec | null {
    if (!color) return null;
    const colors = theme.getCurrentTheme().colors;
    if (Object.prototype.hasOwnProperty.call(colors, color)) {
        return { ansi: colors[color as keyof ColorScheme] };
    }
    const key = color.toLowerCase().replace(/[\s_-]/g, '');
    if (key in NAMED_ANSI) return { ansi: NAMED_ANSI[key] };
    if (key in NAMED_RGB) return { rgb: parseHex(NAMED_RGB[key])! };
    if (color.startsWith('#')) {
        const rgb = parseHex(color);
        return rgb ? { rgb } : null;
    }
    const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color);
    if (m) return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => Math.min(255, v)) as RGB };
    return null;
}

/** RGB of a color spec (approximate for ANSI palette colors). */
export function toRGB(spec: ColorSpec): RGB {
    if (spec.rgb) return spec.rgb;
    return ANSI_RGB[(spec.ansi ?? 7) & 15];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
    const k = Math.max(0, Math.min(1, t));
    return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as RGB;
}

/** Relative luminance (0 dark .. 1 light), for picking readable text on a colored cell. */
export function luminance(rgb: RGB): number {
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

const CUBE_LEVELS = [0, 95, 135, 175, 215, 255];

/** Nearest xterm-256 color: the 6x6x6 cube or the 24-step gray ramp, whichever is closer. */
function rgbTo256(rgb: RGB): number {
    const nearestLevel = (v: number) => {
        let best = 0;
        for (let i = 1; i < CUBE_LEVELS.length; i++) {
            if (Math.abs(CUBE_LEVELS[i] - v) < Math.abs(CUBE_LEVELS[best] - v)) best = i;
        }
        return best;
    };
    const [ri, gi, bi] = rgb.map(nearestLevel);
    const cube: RGB = [CUBE_LEVELS[ri], CUBE_LEVELS[gi], CUBE_LEVELS[bi]];
    const avg = (rgb[0] + rgb[1] + rgb[2]) / 3;
    const grayIndex = Math.max(0, Math.min(23, Math.round((avg - 8) / 10)));
    const grayLevel = 8 + grayIndex * 10;
    const dist = (c: RGB) => (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    return dist([grayLevel, grayLevel, grayLevel]) < dist(cube) ? 232 + grayIndex : 16 + 36 * ri + 6 * gi + bi;
}

function sequence(spec: ColorSpec | null | undefined, background: boolean): string {
    if (!spec) return '';
    const caps = ThemeManager.getInstance().getColorCapabilities();
    if (caps === 0) return '';
    if (spec.ansi !== undefined && !spec.rgb) {
        return background ? AnsiUtils.setBackgroundColor(spec.ansi) : AnsiUtils.setForegroundColor(spec.ansi);
    }
    const rgb = toRGB(spec);
    if (caps >= 16777216) {
        return background ? AnsiUtils.setBackgroundColorRGB(...rgb) : AnsiUtils.setForegroundColorRGB(...rgb);
    }
    const idx = rgbTo256(rgb);
    return background ? AnsiUtils.setBackgroundColor256(idx) : AnsiUtils.setForegroundColor256(idx);
}

export interface PaintStyle {
    fg?: ColorSpec | null;
    bg?: ColorSpec | null;
    bold?: boolean;
    dim?: boolean;
}

/** Wrap text in SGR codes for the given style, followed by a reset. */
export function paint(text: string, style: PaintStyle): string {
    if (!text) return '';
    let prefix = '';
    if (style.bold) prefix += AnsiUtils.bold();
    if (style.dim) prefix += AnsiUtils.dim();
    prefix += sequence(style.fg, false) + sequence(style.bg, true);
    return prefix ? prefix + text + AnsiUtils.reset() : text;
}

/** Color text with a theme color key, or any color resolveColor understands. */
export function colorize(text: string, color: string | undefined, extra: Omit<PaintStyle, 'fg'> = {}): string {
    return paint(text, { ...extra, fg: resolveColor(color) });
}

/** Text styled as chart chrome: axis lines and grid (dim border color). */
export function axisStyle(text: string): string {
    return paint(text, { fg: resolveColor('border') });
}

/** Text styled as chart labels: tick values, captions. */
export function labelStyle(text: string): string {
    return paint(text, { fg: resolveColor('textSecondary') });
}

/** Color at position `t` (0..1) along a list of stops. */
export function rampColor(stops: { at: number; rgb: RGB }[], t: number): RGB {
    if (stops.length === 0) return [128, 128, 128];
    if (t <= stops[0].at) return stops[0].rgb;
    for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i], b = stops[i + 1];
        if (t <= b.at) {
            const span = b.at - a.at;
            return span <= 0 ? b.rgb : mix(a.rgb, b.rgb, (t - a.at) / span);
        }
    }
    return stops[stops.length - 1].rgb;
}

export interface Ticks {
    min: number;
    max: number;
    step: number;
    values: number[];
}

function niceStep(range: number, count: number): number {
    const raw = range / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    return nice * mag;
}

function nextNiceStep(step: number): number {
    const mag = Math.pow(10, Math.floor(Math.log10(step) + 1e-9));
    const norm = step / mag;
    // 1 -> 2 -> 2.5 (only where it gives whole numbers, e.g. 25) -> 5 -> 10
    if (norm < 1.5) return 2 * mag;
    if (norm < 2.25) return (mag >= 10 ? 2.5 : 5) * mag;
    if (norm < 4) return 5 * mag;
    return 10 * mag;
}

/**
 * Round axis bounds and tick values covering [min, max] with at most
 * `maxTicks` ticks. With `extend` false the bounds stay as given and only
 * ticks inside them are returned.
 */
export function niceTicks(min: number, max: number, maxTicks: number, extend = true): Ticks {
    if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
    if (max < min) [min, max] = [max, min];
    if (max === min) {
        const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1;
        min -= pad; max += pad;
    }
    const budget = Math.max(2, maxTicks);
    // Smallest 1-2-5 step whose ticks fit the budget
    let step = niceStep(max - min, budget * 2);
    let lo = min, hi = max;
    for (let guard = 0; guard < 60; guard++) {
        lo = extend ? Math.floor(min / step + 1e-9) * step : min;
        hi = extend ? Math.ceil(max / step - 1e-9) * step : max;
        const count = Math.floor(hi / step + 1e-9) - Math.ceil(lo / step - 1e-9) + 1;
        if (count <= budget) break;
        step = nextNiceStep(step);
    }
    const values: number[] = [];
    const first = Math.ceil(lo / step - 1e-9) * step;
    for (let v = first; v <= hi + step * 1e-6; v += step) {
        values.push(Math.abs(v) < step * 1e-9 ? 0 : v);
        if (values.length > 50) break;
    }
    return { min: lo, max: hi, step, values };
}

/** Compact number for axis labels: 1200 -> 1.2k, 0.25 -> 0.25, decimals from the tick step. */
export function formatTick(value: number, step = 0): string {
    const abs = Math.abs(value);
    if (abs >= 1e9) return trim((value / 1e9).toFixed(1)) + 'G';
    if (abs >= 1e6) return trim((value / 1e6).toFixed(1)) + 'M';
    if (abs >= 1e4) return trim((value / 1e3).toFixed(1)) + 'k';
    const decimals = step > 0 && step < 1 ? Math.min(4, Math.ceil(-Math.log10(step) - 1e-9)) : (Number.isInteger(value) ? 0 : 1);
    return trim(value.toFixed(decimals));
}

function trim(text: string): string {
    return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** Format a value with an optional unit: 72 + '%' -> '72%', 3 + 'ms' -> '3 ms'. */
export function formatValue(value: number, unit = '', decimals?: number): string {
    const d = decimals ?? (Math.abs(value - Math.round(value)) < 0.05 ? 0 : 1);
    const num = value.toFixed(d);
    if (!unit) return num;
    return /^[%°]/.test(unit) ? num + unit : `${num} ${unit}`;
}

/**
 * Place labels on a line of `width` cells, each centered on its column.
 * Labels that would overlap a previous one (or the edges) are skipped.
 */
export function placeLabels(width: number, labels: { col: number; text: string; align?: 'center' | 'start' | 'end' }[]): string {
    const cells: string[] = new Array(width).fill(' ');
    let lastEnd = -1;
    for (const label of labels) {
        const len = AnsiUtils.visibleLength(label.text);
        if (len === 0 || len > width) continue;
        let start = label.align === 'start' ? label.col : label.align === 'end' ? label.col - len + 1 : label.col - Math.floor((len - 1) / 2);
        start = Math.max(0, Math.min(width - len, start));
        if (start <= lastEnd + 1 && lastEnd >= 0) continue;
        for (let i = 0; i < len; i++) cells[start + i] = i === 0 ? label.text : '';
        lastEnd = start + len - 1;
    }
    return cells.join('');
}

/**
 * A grid of braille dots (2 x 4 per terminal cell) with one color per cell.
 * Dots are square on screen, so circles and lines keep their shape.
 */
export class BrailleCanvas {
    readonly dotWidth: number;
    readonly dotHeight: number;
    private bits: Uint8Array;
    private colors: (string | null)[];

    constructor(readonly width: number, readonly height: number) {
        this.dotWidth = width * 2;
        this.dotHeight = height * 4;
        this.bits = new Uint8Array(Math.max(0, width * height));
        this.colors = new Array(Math.max(0, width * height)).fill(null);
    }

    private static readonly BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];

    set(x: number, y: number, color?: string): void {
        const xi = Math.round(x), yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= this.dotWidth || yi >= this.dotHeight) return;
        const idx = Math.floor(yi / 4) * this.width + Math.floor(xi / 2);
        this.bits[idx] |= BrailleCanvas.BITS[yi % 4][xi % 2];
        if (color !== undefined) this.colors[idx] = color;
    }

    line(x0: number, y0: number, x1: number, y1: number, color?: string, skip?: (i: number) => boolean): void {
        x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx + dy;
        for (let i = 0; i < 10000; i++) {
            if (!skip || !skip(x0)) this.set(x0, y0, color);
            if (x0 === x1 && y0 === y1) break;
            const e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    /** The braille character of a cell, or null when the cell has no dots. */
    cell(col: number, row: number): { char: string; color: string | null } | null {
        const idx = row * this.width + col;
        const b = this.bits[idx];
        if (!b) return null;
        return { char: String.fromCharCode(0x2800 + b), color: this.colors[idx] };
    }
}

/**
 * Merge runs of identically styled cells: `ESC[33m█ESC[0mESC[33m█ESC[0m`
 * becomes `ESC[33m██ESC[0m`. Output looks the same with far fewer bytes.
 */
export function compactAnsi(line: string): string {
    const token = /\x1b\[[0-9;]*m/y;
    let out = '';
    let current = '';      // SGR codes applied since the last reset
    let pending = false;   // a reset seen but not yet written
    let before = '';       // `current` at the time of that reset
    let next = '';         // codes seen after that reset
    let i = 0;
    while (i < line.length) {
        token.lastIndex = i;
        const m = token.exec(line);
        if (m) {
            const code = m[0];
            if (code === '\x1b[0m' || code === '\x1b[m') {
                if (pending) {
                    next = '';
                } else {
                    pending = true;
                    before = current;
                    next = '';
                }
                current = '';
            } else if (pending) {
                next += code;
            } else {
                out += code;
                current += code;
            }
            i += code.length;
            continue;
        }
        if (pending) {
            if (next !== before) out += '\x1b[0m' + next;
            current = next === before ? before : next;
            pending = false;
            next = '';
        }
        const cp = line.codePointAt(i)!;
        const ch = String.fromCodePoint(cp);
        out += ch;
        i += ch.length;
    }
    if (pending) out += '\x1b[0m' + next;
    return out;
}

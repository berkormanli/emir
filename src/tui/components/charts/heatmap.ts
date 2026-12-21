import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import {
    compactAnsi, type RGB, colorize, formatTick, labelStyle, luminance, paint, placeLabels, rampColor, resolveColor, toRGB
} from './chart-utils';

export interface HeatmapDataPoint {
    x: number;
    y: number;
    value: number;
    label?: string;
}

export interface ColorScale {
    min: number;
    max: number;
    colors: { value: number; color: string; label?: string }[];
}

export interface HeatmapConfig {
    showGrid?: boolean;
    showScale?: boolean;
    scalePosition?: 'right' | 'bottom' | 'left' | 'top';
    scaleLabels?: boolean;
    cellWidth?: number;
    cellHeight?: number;
    interpolation?: 'nearest' | 'linear' | 'cubic';
    showValues?: boolean;
    showCoordinates?: boolean;
    colorScale?: ColorScale;
}

export type HeatmapOptions = HeatmapConfig;

interface HeatmapLayout {
    xs: number[];
    ys: number[];
    yLabels: string[];
    leftW: number;
    cellW: number;
    gapX: number;
    cellH: number;
    halfGap: boolean;
    gridTop: number;
    gridW: number;
    gridH: number;
    legend: 'right' | 'left' | 'top' | 'bottom' | null;
    legendW: number;
    showXLabels: boolean;
}

/**
 * A grid of colored cells, one per (x, y), colored along a sequential color
 * ramp by value. Without a `colorScale` the ramp spans the data's min and max;
 * with one, its stops are placed at their values between `min` and `max` and
 * colors are interpolated between stops. Stop colors can be hex ('#21918c'),
 * 'rgb(r, g, b)', ANSI names or theme keys.
 */
export class Heatmap extends BaseComponent {
    private data: HeatmapDataPoint[] = [];
    private config: Required<HeatmapConfig>;
    private theme: ThemeManager;
    private minX = 0;
    private maxX = 10;
    private minY = 0;
    private maxY = 10;
    private minValue = 0;
    private maxValue = 100;
    private hoveredCell: { x: number; y: number; value: number } | null = null;
    private customScale: boolean;
    private autoCellWidth: boolean;
    private autoCellHeight: boolean;
    private lookup = new Map<string, HeatmapDataPoint>();

    constructor(id: string, options?: HeatmapOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: HeatmapConfig);
    constructor(
        id: string,
        optionsOrPosition?: HeatmapOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | HeatmapConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<HeatmapOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 50, height: 14 }
        );
        super(id, position, size);
        this.config = {
            showGrid: config.showGrid ?? true,
            showScale: config.showScale ?? true,
            scalePosition: config.scalePosition ?? 'right',
            scaleLabels: config.scaleLabels ?? true,
            cellWidth: config.cellWidth ?? 3,
            cellHeight: config.cellHeight ?? 1,
            interpolation: config.interpolation ?? 'nearest',
            showValues: config.showValues ?? false,
            showCoordinates: config.showCoordinates ?? true,
            colorScale: config.colorScale ?? this.createDefaultColorScale()
        };
        this.customScale = config.colorScale !== undefined;
        this.autoCellWidth = config.cellWidth === undefined;
        this.autoCellHeight = config.cellHeight === undefined;
        this.theme = ThemeManager.getInstance();
    }

    setData(data: HeatmapDataPoint[]): void {
        this.data = data.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.value));
        this.updateBounds();
        this.markDirty();
    }

    addDataPoint(point: HeatmapDataPoint): void {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.value)) return;
        this.data = this.data.filter((p) => p.x !== point.x || p.y !== point.y);
        this.data.push(point);
        this.updateBounds();
        this.markDirty();
    }

    clearData(): void {
        this.data = [];
        this.hoveredCell = null;
        this.updateBounds();
        this.markDirty();
    }

    setCustomColorScale(colorScale: ColorScale): void {
        this.config.colorScale = colorScale;
        this.customScale = true;
        this.markDirty();
    }

    private updateBounds(): void {
        this.lookup.clear();
        for (const p of this.data) this.lookup.set(`${p.x},${p.y}`, p);
        if (this.data.length === 0) {
            this.minX = 0; this.maxX = 0; this.minY = 0; this.maxY = 0;
            this.minValue = 0; this.maxValue = 0;
            return;
        }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minV = Infinity, maxV = -Infinity;
        for (const p of this.data) {
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
            minV = Math.min(minV, p.value); maxV = Math.max(maxV, p.value);
        }
        this.minX = minX; this.maxX = maxX; this.minY = minY; this.maxY = maxY;
        this.minValue = minV; this.maxValue = maxV;
    }

    private createDefaultColorScale(): ColorScale {
        // Viridis: perceptually uniform, readable for color-blind users
        return {
            min: 0,
            max: 100,
            colors: [
                { value: 0, color: '#440154', label: 'Low' },
                { value: 25, color: '#3b528b' },
                { value: 50, color: '#21918c', label: 'Medium' },
                { value: 75, color: '#5ec962' },
                { value: 100, color: '#fde725', label: 'High' }
            ]
        };
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }
        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        if (!input.mouse || this.data.length === 0) return false;

        const x = input.mouse.x - this.position.x;
        const y = input.mouse.y - this.position.y;
        const layout = this.computeLayout();
        const gx = x - layout.leftW;
        const gy = y - layout.gridTop;
        const pitch = layout.cellW + layout.gapX;
        const col = Math.floor(gx / pitch);
        const row = Math.floor(gy / layout.cellH);
        const inCell = gx >= 0 && gy >= 0 && gx % pitch < layout.cellW &&
            col < layout.xs.length && row < layout.ys.length && gy < layout.gridH;

        const previous = this.hoveredCell;
        if (inCell) {
            const cx = layout.xs[col], cy = layout.ys[row];
            this.hoveredCell = { x: cx, y: cy, value: this.getValueAt(cx, cy) };
        } else {
            this.hoveredCell = null;
        }
        if (previous?.x !== this.hoveredCell?.x || previous?.y !== this.hoveredCell?.y) this.markDirty();
        return inCell;
    }

    private getValueAt(x: number, y: number): number {
        const point = this.lookup.get(`${x},${y}`);
        if (point) return point.value;
        return this.config.interpolation === 'linear' || this.config.interpolation === 'cubic'
            ? this.interpolateLinear(x, y)
            : this.interpolateNearest(x, y);
    }

    private interpolateNearest(x: number, y: number): number {
        let minDistance = Infinity;
        let nearestValue = 0;
        for (const point of this.data) {
            const distance = Math.hypot(point.x - x, point.y - y);
            if (distance < minDistance) {
                minDistance = distance;
                nearestValue = point.value;
            }
        }
        return nearestValue;
    }

    private interpolateLinear(x: number, y: number): number {
        // Inverse-distance weighting over every point
        let totalWeight = 0;
        let weightedSum = 0;
        for (const point of this.data) {
            const distance = Math.hypot(point.x - x, point.y - y);
            if (distance === 0) return point.value;
            const weight = 1 / (distance * distance);
            weightedSum += point.value * weight;
            totalWeight += weight;
        }
        return totalWeight > 0 ? weightedSum / totalWeight : 0;
    }

    /** The value range the color ramp spans. */
    private valueRange(): [number, number] {
        if (this.customScale) return [this.config.colorScale.min, this.config.colorScale.max];
        return [this.minValue, this.maxValue];
    }

    private colorFor(value: number): RGB {
        const scale = this.config.colorScale;
        const stops = [...scale.colors]
            .sort((a, b) => a.value - b.value)
            .map((stop) => {
                const span = scale.max - scale.min;
                return {
                    at: span !== 0 ? (stop.value - scale.min) / span : 0,
                    rgb: toRGB(resolveColor(stop.color, this.theme) ?? { ansi: 7 })
                };
            });
        const [lo, hi] = this.valueRange();
        const t = hi > lo ? (value - lo) / (hi - lo) : 0.5;
        return rampColor(stops, Math.max(0, Math.min(1, t)));
    }

    /** Shade character for a value, used when colors are off. */
    private shadeFor(value: number): string {
        const [lo, hi] = this.valueRange();
        const t = hi > lo ? Math.max(0, Math.min(1, (value - lo) / (hi - lo))) : 0.5;
        return ['░', '▒', '▓', '█'][Math.min(3, Math.floor(t * 4))];
    }

    /** Values along an axis: every integer between min and max for integer data, otherwise the distinct values. */
    private axisValues(values: number[], min: number, max: number): number[] {
        if (values.length === 0) return [];
        const distinct = Array.from(new Set(values)).sort((a, b) => a - b);
        // Dense integer data: keep every integer so missing cells show (interpolated)
        if (values.every(Number.isInteger) && max - min + 1 <= distinct.length * 2 && max - min <= 500) {
            const out: number[] = [];
            for (let v = min; v <= max; v++) out.push(v);
            return out;
        }
        return distinct;
    }

    /** Legend label: whole numbers when the range is wide enough. */
    private legendText(value: number, lo: number, hi: number): string {
        return formatTick(hi - lo >= 10 ? Math.round(value) : value, (hi - lo) / 4);
    }

    private computeLayout(): HeatmapLayout {
        const width = this.size.width;
        const height = this.size.height;
        const xs = this.axisValues(this.data.map((p) => p.x), this.minX, this.maxX);
        const ys = this.axisValues(this.data.map((p) => p.y), this.minY, this.maxY);

        const showAxes = this.config.showCoordinates;
        const yLabels = ys.map((v) => formatTick(v));
        let leftW = showAxes ? yLabels.reduce((m, l) => Math.max(m, l.length), 0) + 1 : 0;

        // Legend
        let legend: HeatmapLayout['legend'] = this.config.showScale ? this.config.scalePosition : null;
        const [lo, hi] = this.valueRange();
        const legendLabelW = this.config.scaleLabels
            ? Math.max(...[lo, hi, (lo + hi) / 2].map((v) => this.legendText(v, lo, hi).length))
            : 0;
        let legendW = legend === 'left' || legend === 'right' ? 2 + 2 + (legendLabelW ? legendLabelW + 1 : 0) : 0;

        let showXLabels = showAxes && height >= 3;
        let availH = height - (showXLabels ? 1 : 0) - (legend === 'top' || legend === 'bottom' ? 1 : 0);
        if (availH < 1) {
            showXLabels = false;
            if (legend === 'top' || legend === 'bottom') legend = null;
            availH = height;
        }
        let availW = width - leftW - legendW;
        if (availW < xs.length && legendW) { legend = null; legendW = 0; availW = width - leftW; }
        if (availW < xs.length && leftW) { leftW = 0; availW = width; }

        let gapX = this.config.showGrid ? 1 : 0;
        let cellW: number;
        if (this.autoCellWidth) {
            cellW = Math.floor((availW + gapX) / Math.max(1, xs.length)) - gapX;
            if (cellW < 2 && gapX) { gapX = 0; cellW = Math.floor(availW / Math.max(1, xs.length)); }
            cellW = Math.max(1, Math.min(10, cellW));
        } else {
            cellW = Math.max(1, Math.floor(this.config.cellWidth));
        }

        let cellH: number;
        if (this.autoCellHeight) {
            cellH = Math.max(1, Math.min(3, Math.floor(availH / Math.max(1, ys.length))));
        } else {
            cellH = Math.max(1, Math.floor(this.config.cellHeight));
        }
        const halfGap = this.config.showGrid && cellH >= 2;

        const gridW = Math.max(0, xs.length * (cellW + gapX) - gapX);
        const gridH = Math.min(availH, ys.length * cellH);
        const gridTop = legend === 'top' ? 1 : 0;
        return { xs, ys, yLabels, leftW, cellW, gapX, cellH, halfGap, gridTop, gridW, gridH, legend, legendW, showXLabels };
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (this.data.length === 0) {
            const msg = 'No data';
            const lines = new Array(height).fill('');
            if (height > 0) lines[Math.floor((height - 1) / 2)] = ' '.repeat(Math.max(0, Math.floor((width - msg.length) / 2))) + colorize(msg, 'muted');
            this.markClean();
            return fitFrame(lines.map(compactAnsi), width, height);
        }

        const L = this.computeLayout();
        const lines: string[] = [];
        if (L.legend === 'top') lines.push(this.horizontalLegend(L, width));

        const mono = this.theme.getColorCapabilities() === 0;
        const legendRows = L.legend === 'left' || L.legend === 'right' ? this.verticalLegend(L) : [];
        const labelRow = L.cellH <= 2 ? 0 : Math.floor((L.cellH - 1) / 2);

        for (let line = 0; line < L.gridH; line++) {
            const row = Math.floor(line / L.cellH);
            const k = line % L.cellH;
            const y = L.ys[row];
            let left = '';
            if (L.leftW) {
                const text = k === labelRow ? L.yLabels[row] : '';
                left = labelStyle(AnsiUtils.padStart(text, L.leftW - 1)) + ' ';
            }
            let cells = '';
            for (let c = 0; c < L.xs.length; c++) {
                const x = L.xs[c];
                const value = this.getValueAt(x, y);
                const rgb = this.colorFor(value);
                const hovered = this.hoveredCell?.x === x && this.hoveredCell?.y === y;
                const isGapRow = L.halfGap && k === L.cellH - 1;
                let cell: string;
                if (mono) {
                    // No colors (NO_COLOR): shade characters by value
                    const shade = this.shadeFor(value);
                    if (isGapRow) cell = ' '.repeat(L.cellW);
                    else if ((this.config.showValues || hovered) && k === labelRow) {
                        const text = AnsiUtils.truncate(formatTick(Math.round(value * 10) / 10), L.cellW);
                        const pad = L.cellW - text.length;
                        cell = shade.repeat(Math.floor(pad / 2)) + paint(text, { bold: hovered }) + shade.repeat(Math.ceil(pad / 2));
                    } else cell = shade.repeat(L.cellW);
                } else if (isGapRow) {
                    cell = paint('▀'.repeat(L.cellW), { fg: { rgb } });
                } else if ((this.config.showValues || hovered) && k === labelRow) {
                    const text = AnsiUtils.truncate(formatTick(Math.round(value * 10) / 10), L.cellW);
                    const pad = L.cellW - text.length;
                    const padded = ' '.repeat(Math.floor(pad / 2)) + text + ' '.repeat(Math.ceil(pad / 2));
                    const ink: RGB = luminance(rgb) > 0.55 ? [20, 20, 20] : [245, 245, 245];
                    cell = paint(padded, { fg: { rgb: ink }, bg: { rgb }, bold: hovered });
                } else {
                    cell = paint(' '.repeat(L.cellW), { bg: { rgb } });
                }
                cells += cell + (c < L.xs.length - 1 ? ' '.repeat(L.gapX) : '');
            }
            let out = left + cells;
            if (L.legend === 'right') {
                out = AnsiUtils.padEnd(out, L.leftW + L.gridW) + '  ' + (legendRows[line] ?? '');
            } else if (L.legend === 'left') {
                out = AnsiUtils.padEnd(legendRows[line] ?? '', L.legendW - 2) + '  ' + out;
            }
            lines.push(out);
        }

        if (L.showXLabels) {
            const labels = L.xs.map((x, c) => ({
                col: c * (L.cellW + L.gapX) + Math.floor((L.cellW - 1) / 2),
                text: formatTick(x)
            }));
            const offset = L.legend === 'left' ? L.legendW : 0;
            lines.push(' '.repeat(offset + L.leftW) + labelStyle(placeLabels(L.gridW, labels)));
        }
        if (L.legend === 'bottom') lines.push(this.horizontalLegend(L, width));

        if (this.hoveredCell) {
            const point = this.lookup.get(`${this.hoveredCell.x},${this.hoveredCell.y}`);
            let tip = `(${formatTick(this.hoveredCell.x)}, ${formatTick(this.hoveredCell.y)}) ${formatTick(Math.round(this.hoveredCell.value * 100) / 100)}`;
            if (point?.label) tip += ` ${point.label}`;
            const at = Math.min(height - 1, lines.length);
            lines[at] = colorize(tip, 'textPrimary', { bold: true });
        }

        this.markClean();
        return fitFrame(lines.map(compactAnsi), width, height);
    }

    /** Rows of the vertical legend: a gradient bar (two colors per row) with min, mid and max labels. */
    private verticalLegend(L: HeatmapLayout): string[] {
        const rows = Math.max(1, L.gridH);
        const [lo, hi] = this.valueRange();
        const out: string[] = [];
        const at = (i: number) => {
            // i counts half-rows from the top
            const t = rows * 2 > 1 ? 1 - i / (rows * 2 - 1) : 1;
            return this.colorFor(lo + (hi - lo) * t);
        };
        const labels = new Map<number, string>();
        if (this.config.scaleLabels) {
            labels.set(0, this.legendText(hi, lo, hi));
            labels.set(rows - 1, this.legendText(lo, lo, hi));
            if (rows >= 5) labels.set(Math.floor((rows - 1) / 2), this.legendText((lo + hi) / 2, lo, hi));
        }
        for (let r = 0; r < rows; r++) {
            const bar = this.theme.getColorCapabilities() === 0
                ? this.shadeFor(lo + (hi - lo) * (rows > 1 ? 1 - r / (rows - 1) : 1)).repeat(2)
                : paint('▄▄', { fg: { rgb: at(r * 2 + 1) }, bg: { rgb: at(r * 2) } });
            const label = labels.get(r);
            out.push(bar + (label !== undefined ? ' ' + labelStyle(label) : ''));
        }
        return out;
    }

    private horizontalLegend(L: HeatmapLayout, width: number): string {
        const [lo, hi] = this.valueRange();
        const minText = this.config.scaleLabels ? this.legendText(lo, lo, hi) : '';
        const maxText = this.config.scaleLabels ? this.legendText(hi, lo, hi) : '';
        const room = width - L.leftW - (minText ? minText.length + 1 : 0) - (maxText ? maxText.length + 1 : 0);
        const barW = Math.max(1, Math.min(Math.max(8, L.gridW - minText.length - maxText.length - 2), room));
        let bar = '';
        for (let i = 0; i < barW; i++) {
            const t = barW > 1 ? i / (barW - 1) : 0.5;
            const v = lo + (hi - lo) * t;
            bar += this.theme.getColorCapabilities() === 0 ? this.shadeFor(v) : paint('█', { fg: { rgb: this.colorFor(v) } });
        }
        return ' '.repeat(L.leftW) + (minText ? labelStyle(minText) + ' ' : '') + bar + (maxText ? ' ' + labelStyle(maxText) : '');
    }
}

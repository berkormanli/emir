import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import {
    compactAnsi, BrailleCanvas, SERIES_PALETTE, axisStyle, colorize, formatTick, labelStyle, niceTicks, paint, placeLabels, resolveColor,
    type ColorSpec, type Ticks
} from './chart-utils';

export interface DataPoint {
    x: number | string;
    y: number;
}

export interface Series {
    name: string;
    data: DataPoint[];
    color?: string;
    fill?: boolean;
}

export interface StackedAreaChartConfig {
    stacked?: boolean;
    area?: boolean;
    showGrid?: boolean;
    showXAxis?: boolean;
    showYAxis?: boolean;
    showLegend?: boolean;
    xLabel?: string;
    yLabel?: string;
    maxDataPoints?: number;
    width?: number;
    height?: number;
    padding?: number;
}

export type StackedAreaChartOptions = StackedAreaChartConfig;

interface AreaLayout {
    top: number;
    plotX: number;
    plotW: number;
    plotH: number;
    yLabelW: number;
    yTicks: Ticks;
    showXAxis: boolean;
    showYAxis: boolean;
}

const EIGHTHS_LOWER = [' ', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

/**
 * Areas of one or more series over a shared x axis. With `stacked` (the
 * default) each series sits on top of the previous ones; otherwise the areas
 * overlap, smaller values in front. `area: false` draws lines instead.
 *
 * x values can be numbers or category strings (kept in first-seen order).
 * Series colors come from `series.color` (theme key, ANSI name, hex or
 * 'rgb(...)') or a default palette.
 */
export class StackedAreaChart extends BaseComponent {
    private series: Series[] = [];
    private config: Required<StackedAreaChartConfig>;
    private theme: ThemeManager;
    private minX = 0;
    private maxX = 1;
    private minY = 0;
    private maxY = 1;
    private categories: string[] = [];
    private hoveredPoint: { series: string; point: DataPoint } | null = null;
    private hoveredColumn: number | null = null;

    constructor(id: string, options?: StackedAreaChartOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: StackedAreaChartConfig);
    constructor(
        id: string,
        optionsOrPosition?: StackedAreaChartOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | StackedAreaChartConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<StackedAreaChartOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 56, height: 16 }
        );
        super(id, position, size);
        this.config = {
            stacked: config.stacked ?? true,
            area: config.area ?? true,
            showGrid: config.showGrid ?? true,
            showXAxis: config.showXAxis ?? true,
            showYAxis: config.showYAxis ?? true,
            showLegend: config.showLegend ?? true,
            xLabel: config.xLabel ?? '',
            yLabel: config.yLabel ?? '',
            maxDataPoints: config.maxDataPoints ?? 50,
            width: config.width ?? size.width,
            height: config.height ?? size.height,
            padding: config.padding ?? 2
        };
        this.theme = ThemeManager.getInstance();
    }

    addSeries(series: Series): void {
        this.series.push({ ...series, data: series.data.slice(-this.config.maxDataPoints) });
        this.updateBounds();
        this.markDirty();
    }

    removeSeries(seriesName: string): void {
        this.series = this.series.filter(s => s.name !== seriesName);
        this.updateBounds();
        this.markDirty();
    }

    updateSeries(seriesName: string, data: DataPoint[]): void {
        const series = this.series.find(s => s.name === seriesName);
        if (series) {
            series.data = data.slice(-this.config.maxDataPoints);
            this.updateBounds();
            this.markDirty();
        }
    }

    addDataPoint(seriesName: string, point: DataPoint): void {
        const series = this.series.find(s => s.name === seriesName);
        if (series) {
            series.data.push(point);
            if (series.data.length > this.config.maxDataPoints) {
                series.data.shift();
            }
            this.updateBounds();
            this.markDirty();
        }
    }

    clearAllSeries(): void {
        for (const series of this.series) {
            series.data = [];
        }
        this.hoveredPoint = null;
        this.hoveredColumn = null;
        this.updateBounds();
        this.markDirty();
    }

    // ---- data ----------------------------------------------------------

    /** Position of a point on the x axis: its number, or its category index. */
    private xPos(x: number | string): number {
        return typeof x === 'number' ? x : this.categories.indexOf(x);
    }

    private isCategorical(): boolean {
        return this.categories.length > 0;
    }

    private updateBounds(): void {
        const categories: string[] = [];
        for (const series of this.series) {
            for (const point of series.data) {
                if (typeof point.x === 'string' && !categories.includes(point.x)) categories.push(point.x);
            }
        }
        this.categories = categories;

        let minX = Infinity, maxX = -Infinity, maxY = 0;
        for (const series of this.series) {
            for (const point of series.data) {
                if (!Number.isFinite(point.y)) continue;
                const x = this.xPos(point.x);
                if (!Number.isFinite(x)) continue;
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, point.y);
            }
        }
        if (!Number.isFinite(minX)) { minX = 0; maxX = 1; }
        this.minX = minX;
        this.maxX = maxX;
        this.minY = 0;
        this.maxY = maxY;

        if (this.config.stacked) {
            this.calculateStackedBounds();
        }
    }

    private calculateStackedBounds(): void {
        const xs = new Set<number>();
        for (const series of this.series) {
            for (const point of series.data) xs.add(this.xPos(point.x));
        }
        let maxY = 0;
        for (const x of xs) {
            let total = 0;
            for (const series of this.series) total += Math.max(0, this.valueAt(series, x));
            maxY = Math.max(maxY, total);
        }
        this.maxY = maxY;
    }

    /** A series' value at x, linearly interpolated; 0 outside its data. */
    private valueAt(series: Series, x: number): number {
        const points = series.data
            .map((p) => ({ x: this.xPos(p.x), y: p.y }))
            .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
            .sort((a, b) => a.x - b.x);
        if (points.length === 0) return 0;
        if (points.length === 1) return Math.abs(points[0].x - x) < 1e-9 ? points[0].y : 0;
        if (x < points[0].x - 1e-9 || x > points[points.length - 1].x + 1e-9) return 0;
        for (let i = 0; i < points.length - 1; i++) {
            const a = points[i], b = points[i + 1];
            if (x >= a.x - 1e-9 && x <= b.x + 1e-9) {
                const span = b.x - a.x;
                return span === 0 ? b.y : a.y + (b.y - a.y) * ((x - a.x) / span);
            }
        }
        return points[points.length - 1].y;
    }

    /** Layers at x, bottom to top: each covers values up to `top`, drawn in series `index`'s color. */
    private layersAt(x: number): { top: number; index: number }[] {
        if (this.config.stacked) {
            let total = 0;
            return this.series.map((series, index) => {
                total += Math.max(0, this.valueAt(series, x));
                return { top: total, index };
            });
        }
        return this.series
            .map((series, index) => ({ top: Math.max(0, this.valueAt(series, x)), index }))
            .sort((a, b) => a.top - b.top);
    }

    // ---- input ---------------------------------------------------------

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }
        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        if (!input.mouse) return false;
        const L = this.computeLayout();
        const col = input.mouse.x - this.position.x - L.plotX;
        const row = input.mouse.y - this.position.y - L.top;
        const previous = this.hoveredColumn;

        if (col < 0 || col >= L.plotW || row < 0 || row >= L.plotH || this.series.length === 0) {
            this.hoveredPoint = null;
            this.hoveredColumn = null;
            if (previous !== null) this.markDirty();
            return false;
        }

        this.hoveredColumn = col;
        const x = this.xAtColumn(col, L);
        this.hoveredPoint = this.findNearestPoint(x);
        if (previous !== col) this.markDirty();
        return true;
    }

    private findNearestPoint(x: number): { series: string; point: DataPoint } | null {
        let nearest: { series: string; point: DataPoint; distance: number } | null = null;
        for (const series of this.series) {
            for (const point of series.data) {
                const distance = Math.abs(this.xPos(point.x) - x);
                if (!nearest || distance < nearest.distance) {
                    nearest = { series: series.name, point, distance };
                }
            }
        }
        return nearest ? { series: nearest.series, point: nearest.point } : null;
    }

    // ---- layout --------------------------------------------------------

    private computeLayout(): AreaLayout {
        const width = this.size.width;
        const height = this.size.height;
        const hasTop = (this.config.showLegend && this.series.length > 0) || !!this.config.yLabel || this.hoveredColumn !== null;
        const top = hasTop && height >= 6 ? 1 : 0;
        const showXAxis = this.config.showXAxis && height - top >= 5;
        const showYAxis = this.config.showYAxis && width >= 16;
        const plotH = Math.max(1, height - top - (showXAxis ? 2 : 0));
        // Axis to just above the highest stack (no rounding up to a whole tick: that wastes rows)
        const yTop = this.maxY > 0 ? this.maxY * 1.05 : 1;
        const yTicks = niceTicks(0, yTop, Math.max(2, Math.floor((plotH - 1) / 3) + 1), false);
        const yLabelW = showYAxis ? yTicks.values.reduce((m, v) => Math.max(m, formatTick(v, yTicks.step).length), 1) : 0;
        const plotX = showYAxis ? yLabelW + 2 : 0;
        // Leave room on the right so the last x label can center on its column
        const plotW = Math.max(1, width - plotX - (showYAxis ? 1 : 0));
        return { top, plotX, plotW, plotH, yLabelW, yTicks, showXAxis, showYAxis };
    }

    private xAtColumn(col: number, L: AreaLayout): number {
        return L.plotW > 1 ? this.minX + (col / (L.plotW - 1)) * (this.maxX - this.minX) : this.minX;
    }

    private columnOf(x: number, L: AreaLayout): number {
        const span = this.maxX - this.minX;
        return span > 0 ? Math.round(((x - this.minX) / span) * (L.plotW - 1)) : 0;
    }

    // ---- rendering -----------------------------------------------------

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }
        const L = this.computeLayout();
        const yMax = L.yTicks.max;
        const lines: string[] = [];
        if (L.top) lines.push(this.renderTopRow(width, L));

        const hasData = this.series.some((s) => s.data.length > 0);
        const cells: string[][] = Array.from({ length: L.plotH }, () => new Array(L.plotW).fill(' '));
        const gridRows = new Set<number>();
        if (this.config.showGrid) {
            for (const v of L.yTicks.values) {
                if (v <= 0) continue;
                gridRows.add(Math.round((1 - v / yMax) * L.plotH));
            }
        }

        if (!hasData) {
            const msg = 'No data';
            const row = Math.floor((L.plotH - 1) / 2);
            const start = Math.max(0, Math.floor((L.plotW - msg.length) / 2));
            if (msg.length <= L.plotW) cells[row].splice(start, msg.length, colorize(msg, 'muted'), ...new Array(msg.length - 1).fill(''));
        } else if (this.config.area) {
            for (let c = 0; c < L.plotW; c++) {
                const layers = this.layersAt(this.xAtColumn(c, L));
                for (let r = 0; r < L.plotH; r++) {
                    const lo = (yMax * (L.plotH - 1 - r)) / L.plotH;
                    const hi = (yMax * (L.plotH - r)) / L.plotH;
                    cells[r][c] = this.areaCell(layers, lo, hi);
                }
            }
        } else {
            const canvas = new BrailleCanvas(L.plotW, L.plotH);
            const dotsW = L.plotW * 2;
            const dotY = (v: number) => (1 - v / yMax) * (L.plotH * 4 - 1);
            this.series.forEach((_, index) => {
                let prev: { x: number; y: number } | null = null;
                for (let dx = 0; dx < dotsW; dx++) {
                    const x = dotsW > 1 ? this.minX + (dx / (dotsW - 1)) * (this.maxX - this.minX) : this.minX;
                    const layer = this.layersAt(x).find((l) => l.index === index)!;
                    const y = dotY(layer.top);
                    if (prev) canvas.line(prev.x, prev.y, dx, y, String(index));
                    else canvas.set(dx, y, String(index));
                    prev = { x: dx, y };
                }
            });
            for (let r = 0; r < L.plotH; r++) {
                for (let c = 0; c < L.plotW; c++) {
                    const cell = canvas.cell(c, r);
                    if (cell) cells[r][c] = paint(cell.char, { fg: this.seriesColor(Number(cell.color)) });
                }
            }
        }

        // Faint grid lines where nothing is drawn
        for (const r of gridRows) {
            if (r < 0 || r >= L.plotH) continue;
            for (let c = 1; c < L.plotW; c += 2) {
                if (cells[r][c] === ' ') cells[r][c] = axisStyle('·');
            }
        }
        if (this.hoveredColumn !== null && this.hoveredColumn < L.plotW) {
            for (let r = 0; r < L.plotH; r++) {
                if (cells[r][this.hoveredColumn] === ' ') cells[r][this.hoveredColumn] = axisStyle('│');
            }
        }

        // Y axis
        const tickRows = new Map<number, string>();
        for (const v of L.yTicks.values) {
            const row = Math.min(L.plotH - 1, Math.round((1 - v / yMax) * L.plotH));
            if (!tickRows.has(row)) tickRows.set(row, formatTick(v, L.yTicks.step));
        }
        for (let r = 0; r < L.plotH; r++) {
            let prefix = '';
            if (L.showYAxis) {
                const tick = tickRows.get(r);
                prefix = labelStyle(AnsiUtils.padStart(tick ?? '', L.yLabelW)) + ' ' + axisStyle(tick !== undefined ? '┤' : '│');
            }
            lines.push(prefix + cells[r].join(''));
        }

        // X axis
        if (L.showXAxis) {
            const labels = this.xLabels(L);
            const tickCols = new Set(labels.map((l) => l.col));
            let axis = '';
            for (let c = 0; c < L.plotW; c++) axis += tickCols.has(c) ? '┬' : '─';
            const corner = L.showYAxis ? ' '.repeat(L.yLabelW + 1) + axisStyle('└') : '';
            lines.push(corner + axisStyle(axis));

            const tickLine = placeLabels(L.plotW, labels).replace(/\s+$/, '');
            const caption = this.config.xLabel;
            let styled = labelStyle(tickLine);
            if (caption && AnsiUtils.visibleLength(tickLine) + 2 + caption.length <= L.plotW) {
                styled = labelStyle(AnsiUtils.padEnd(tickLine, L.plotW - caption.length)) +
                    colorize(caption, 'textSecondary', { bold: true });
            }
            lines.push(' '.repeat(L.plotX) + styled);
        }

        this.markClean();
        return fitFrame(lines.map(compactAnsi), width, height);
    }

    /**
     * One plot cell covering values lo..hi: the layer at its bottom fills it
     * up to the layer's top (in eighths), with the next layer above as the
     * background, so stacked boundaries are smooth.
     */
    private areaCell(layers: { top: number; index: number }[], lo: number, hi: number): string {
        const epsilon = (hi - lo) * 1e-6;
        const j = layers.findIndex((l) => l.top > lo + epsilon);
        if (j < 0) return ' ';
        const lower = layers[j];
        if (lower.top >= hi - epsilon) return paint('█', { fg: this.seriesColor(lower.index) });
        const eighths = Math.round(((lower.top - lo) / (hi - lo)) * 8);
        const upper = layers.slice(j + 1).find((l) => l.top > lower.top + epsilon);
        const upperColor = upper ? this.seriesColor(upper.index) : null;
        if (eighths <= 0) return upper ? paint('█', { fg: upperColor }) : ' ';
        return paint(EIGHTHS_LOWER[Math.min(8, eighths)], { fg: this.seriesColor(lower.index), bg: upperColor });
    }

    private xLabels(L: AreaLayout): { col: number; text: string }[] {
        if (this.isCategorical()) {
            return this.categories.map((name, i) => ({ col: this.columnOf(i, L), text: name }));
        }
        const sample = Math.max(formatTick(this.minX).length, formatTick(this.maxX).length, 2);
        const ticks = niceTicks(this.minX, this.maxX, Math.max(2, Math.floor(L.plotW / (sample + 4)) + 1), false);
        return ticks.values.map((v) => ({ col: this.columnOf(v, L), text: formatTick(v, ticks.step) }))
            .filter((l) => l.col >= 0 && l.col < L.plotW);
    }

    private seriesColor(index: number): ColorSpec | null {
        const series = this.series[index];
        return resolveColor(series?.color, this.theme) ?? resolveColor(SERIES_PALETTE[Math.max(0, index) % SERIES_PALETTE.length]);
    }

    /** First row: y-axis caption on the left and legend on the right; values under the mouse while hovering. */
    private renderTopRow(width: number, L: AreaLayout): string {
        if (this.hoveredColumn !== null) {
            return AnsiUtils.truncate(this.renderTooltip(L), width, '…');
        }
        const caption = this.config.yLabel ? colorize(this.config.yLabel, 'textSecondary', { bold: true }) : '';
        const legend = this.config.showLegend ? this.renderLegend() : '';
        const captionW = AnsiUtils.visibleLength(caption);
        const legendW = AnsiUtils.visibleLength(legend);
        if (!legend) return caption;
        if (captionW + 2 + legendW <= width) return caption + ' '.repeat(width - captionW - legendW) + legend;
        return AnsiUtils.truncate(legend, width, '…');
    }

    private renderLegend(): string {
        return this.series
            .map((series, i) => paint('█', { fg: this.seriesColor(i) }) + ' ' + series.name)
            .join('  ');
    }

    private renderTooltip(L: AreaLayout): string {
        if (this.hoveredColumn === null) return '';
        const x = this.xAtColumn(this.hoveredColumn, L);
        const xText = this.isCategorical()
            ? this.categories[Math.max(0, Math.min(this.categories.length - 1, Math.round(x)))] ?? ''
            : formatTick(Math.round(x * 100) / 100);
        const parts = this.series.map((series, i) =>
            paint('█', { fg: this.seriesColor(i) }) + ' ' + series.name + ' ' +
            formatTick(Math.round(this.valueAt(series, this.isCategorical() ? Math.round(x) : x) * 100) / 100));
        return colorize(xText, 'textPrimary', { bold: true }) + '  ' + parts.join('  ');
    }
}

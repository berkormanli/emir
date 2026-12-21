import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import {
    compactAnsi, BrailleCanvas, SERIES_PALETTE, axisStyle, colorize, formatTick, labelStyle, niceTicks, paint, placeLabels, resolveColor,
    type ColorSpec, type Ticks
} from './chart-utils';

export interface ScatterPoint {
    x: number;
    y: number;
    value?: number;
    label?: string;
}

export interface ScatterSeries {
    name: string;
    data: ScatterPoint[];
    color?: string;
    pointShape?: 'circle' | 'square' | 'triangle' | 'diamond';
}

export interface RegressionLine {
    slope: number;
    intercept: number;
    r2?: number;
    color?: string;
    dashed?: boolean;
}

export interface ScatterChartConfig {
    showGrid?: boolean;
    showXAxis?: boolean;
    showYAxis?: boolean;
    showLegend?: boolean;
    xLabel?: string;
    yLabel?: string;
    showRegression?: boolean;
    enableZoom?: boolean;
    enablePan?: boolean;
    padding?: number;
}

export type ScatterChartOptions = ScatterChartConfig;

interface ScatterLayout {
    top: number;          // rows above the plot (caption / legend)
    plotX: number;        // first plot column
    plotW: number;
    plotH: number;
    yLabelW: number;
    xTicks: Ticks;
    yTicks: Ticks;
    showXAxis: boolean;
    showYAxis: boolean;
}

/**
 * Points of one or more series on numeric x and y axes. Series colors come
 * from `series.color` (theme key, ANSI name, hex or 'rgb(...)') or a default
 * palette; each series can use its own point shape.
 *
 * Keys (when `enableZoom` / `enablePan`): `+`/`-` zoom, arrows pan, `r` resets.
 */
export class ScatterChart extends BaseComponent {
    private series: ScatterSeries[] = [];
    private regressionLines: Map<string, RegressionLine> = new Map();
    private config: Required<ScatterChartConfig>;
    private theme: ThemeManager;
    private minX = 0;
    private maxX = 1;
    private minY = 0;
    private maxY = 1;
    private hoveredPoint: { series: string; point: ScatterPoint } | null = null;
    private zoom = 1;
    private panX = 0;
    private panY = 0;

    constructor(id: string, options?: ScatterChartOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: ScatterChartConfig);
    constructor(
        id: string,
        optionsOrPosition?: ScatterChartOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | ScatterChartConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<ScatterChartOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 56, height: 16 }
        );
        super(id, position, size);
        this.config = {
            showGrid: config.showGrid ?? true,
            showXAxis: config.showXAxis ?? true,
            showYAxis: config.showYAxis ?? true,
            showLegend: config.showLegend ?? true,
            xLabel: config.xLabel ?? '',
            yLabel: config.yLabel ?? '',
            showRegression: config.showRegression ?? false,
            enableZoom: config.enableZoom ?? false,
            enablePan: config.enablePan ?? false,
            padding: config.padding ?? 3
        };
        this.theme = ThemeManager.getInstance();
    }

    addSeries(series: ScatterSeries): void {
        this.series.push({ ...series, data: [...series.data] });
        this.updateBounds();
        if (this.config.showRegression) {
            this.calculateRegression(this.series[this.series.length - 1]);
        }
        this.markDirty();
    }

    removeSeries(seriesName: string): void {
        this.series = this.series.filter(s => s.name !== seriesName);
        this.regressionLines.delete(seriesName);
        if (this.hoveredPoint?.series === seriesName) this.hoveredPoint = null;
        this.updateBounds();
        this.markDirty();
    }

    updateSeries(seriesName: string, data: ScatterPoint[]): void {
        const series = this.series.find(s => s.name === seriesName);
        if (series) {
            series.data = [...data];
            this.updateBounds();
            if (this.config.showRegression) {
                this.calculateRegression(series);
            }
            this.markDirty();
        }
    }

    addPoint(seriesName: string, point: ScatterPoint): void {
        const series = this.series.find(s => s.name === seriesName);
        if (series) {
            series.data.push(point);
            this.updateBounds();
            if (this.config.showRegression) {
                this.calculateRegression(series);
            }
            this.markDirty();
        }
    }

    clearAllSeries(): void {
        for (const series of this.series) {
            series.data = [];
        }
        this.regressionLines.clear();
        this.hoveredPoint = null;
        this.updateBounds();
        this.markDirty();
    }

    private validPoints(series: ScatterSeries): ScatterPoint[] {
        return series.data.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    }

    private updateBounds(): void {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const series of this.series) {
            for (const point of this.validPoints(series)) {
                minX = Math.min(minX, point.x);
                maxX = Math.max(maxX, point.x);
                minY = Math.min(minY, point.y);
                maxY = Math.max(maxY, point.y);
            }
        }
        if (!Number.isFinite(minX)) {
            minX = 0; maxX = 1; minY = 0; maxY = 1;
        }
        this.minX = minX;
        this.maxX = maxX;
        this.minY = minY;
        this.maxY = maxY;
    }

    private calculateRegression(series: ScatterSeries): void {
        const points = this.validPoints(series);
        if (points.length < 2) {
            this.regressionLines.delete(series.name);
            return;
        }

        const n = points.length;
        let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
        for (const point of points) {
            sumX += point.x;
            sumY += point.y;
            sumXY += point.x * point.y;
            sumX2 += point.x * point.x;
        }

        const denominator = n * sumX2 - sumX * sumX;
        if (denominator === 0) {
            this.regressionLines.delete(series.name);
            return;
        }
        const slope = (n * sumXY - sumX * sumY) / denominator;
        const intercept = (sumY - slope * sumX) / n;

        let ssTotal = 0;
        let ssResidual = 0;
        for (const point of points) {
            const predicted = slope * point.x + intercept;
            ssTotal += Math.pow(point.y - sumY / n, 2);
            ssResidual += Math.pow(point.y - predicted, 2);
        }
        const r2 = ssTotal > 0 ? 1 - (ssResidual / ssTotal) : 1;

        this.regressionLines.set(series.name, {
            slope,
            intercept,
            r2,
            color: series.color,
            dashed: false
        });
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'key') {
            return this.handleKeyInput(input);
        } else if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }
        return false;
    }

    private handleKeyInput(input: InputEvent): boolean {
        if (!this.config.enableZoom && !this.config.enablePan) return false;
        const spanX = (this.maxX - this.minX || 1) / this.zoom;
        const spanY = (this.maxY - this.minY || 1) / this.zoom;

        switch (input.key) {
            case '+':
            case '=':
                if (this.config.enableZoom) {
                    this.zoom = Math.min(this.zoom * 1.2, 10);
                    this.markDirty();
                    return true;
                }
                break;
            case '-':
            case '_':
                if (this.config.enableZoom) {
                    this.zoom = Math.max(this.zoom / 1.2, 0.1);
                    this.markDirty();
                    return true;
                }
                break;
            case 'r':
            case 'R':
                this.zoom = 1;
                this.panX = 0;
                this.panY = 0;
                this.markDirty();
                return true;
            case 'left':
            case 'right':
            case 'up':
            case 'down':
                if (this.config.enablePan) {
                    if (input.key === 'left') this.panX -= spanX * 0.1;
                    if (input.key === 'right') this.panX += spanX * 0.1;
                    if (input.key === 'up') this.panY += spanY * 0.1;
                    if (input.key === 'down') this.panY -= spanY * 0.1;
                    this.markDirty();
                    return true;
                }
                break;
        }
        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        if (!input.mouse) return false;
        const layout = this.computeLayout();
        const col = input.mouse.x - this.position.x - layout.plotX;
        const row = input.mouse.y - this.position.y - layout.top;
        const previous = this.hoveredPoint;

        if (col < 0 || col >= layout.plotW || row < 0 || row >= layout.plotH) {
            this.hoveredPoint = null;
            if (previous) this.markDirty();
            return false;
        }

        // Nearest point in screen cells (rows count double: cells are tall)
        let best: { series: string; point: ScatterPoint; d: number } | null = null;
        for (const series of this.series) {
            for (const point of this.validPoints(series)) {
                const pos = this.toCell(point, layout);
                if (!pos) continue;
                const d = Math.hypot(pos.col - col, (pos.row - row) * 2);
                if (d <= 2.5 && (!best || d < best.d)) best = { series: series.name, point, d };
            }
        }
        this.hoveredPoint = best ? { series: best.series, point: best.point } : null;
        if (this.hoveredPoint?.point !== previous?.point) this.markDirty();
        return true;
    }

    // ---- layout --------------------------------------------------------

    /** Visible data range after zoom and pan. */
    private viewRange(): { x0: number; x1: number; y0: number; y1: number; free: boolean } {
        const free = this.zoom === 1 && this.panX === 0 && this.panY === 0;
        const spanX = (this.maxX - this.minX) || Math.max(1, Math.abs(this.maxX) * 0.2);
        const spanY = (this.maxY - this.minY) || Math.max(1, Math.abs(this.maxY) * 0.2);
        const cx = (this.minX + this.maxX) / 2 + this.panX;
        const cy = (this.minY + this.maxY) / 2 + this.panY;
        return {
            x0: cx - spanX / 2 / this.zoom, x1: cx + spanX / 2 / this.zoom,
            y0: cy - spanY / 2 / this.zoom, y1: cy + spanY / 2 / this.zoom,
            free
        };
    }

    private computeLayout(): ScatterLayout {
        const width = this.size.width;
        const height = this.size.height;
        const hasTop = (this.config.showLegend && this.series.length > 0) || !!this.config.yLabel || !!this.hoveredPoint;
        let top = hasTop && height >= 6 ? 1 : 0;
        const showXAxis = this.config.showXAxis && height - top >= 5;
        const showYAxis = this.config.showYAxis && width >= 16;
        if (!showXAxis && top && height < 4) top = 0;

        const plotH = Math.max(1, height - top - (showXAxis ? 2 : 0));
        const view = this.viewRange();
        const yTicks = niceTicks(view.y0, view.y1, Math.max(2, Math.floor((plotH - 1) / 3) + 1), view.free);

        const yTexts = yTicks.values.map((v) => formatTick(v, yTicks.step));
        const yLabelW = showYAxis ? yTexts.reduce((m, t) => Math.max(m, t.length), 1) : 0;
        const plotX = showYAxis ? yLabelW + 2 : 0;
        const plotW = Math.max(1, width - plotX - (showYAxis ? 1 : 0));

        const sample = Math.max(formatTick(view.x0).length, formatTick(view.x1).length, 3);
        const xTicks = niceTicks(view.x0, view.x1, Math.max(2, Math.floor(plotW / (sample + 4)) + 1), view.free);
        return { top, plotX, plotW, plotH, yLabelW, xTicks, yTicks, showXAxis, showYAxis };
    }

    private colOf(x: number, L: ScatterLayout): number {
        const span = L.xTicks.max - L.xTicks.min || 1;
        return Math.round(((x - L.xTicks.min) / span) * (L.plotW - 1));
    }

    private rowOf(y: number, L: ScatterLayout): number {
        const span = L.yTicks.max - L.yTicks.min || 1;
        return Math.round(((L.yTicks.max - y) / span) * (L.plotH - 1));
    }

    private toCell(point: ScatterPoint, L: ScatterLayout): { col: number; row: number } | null {
        const col = this.colOf(point.x, L);
        const row = this.rowOf(point.y, L);
        if (col < 0 || col >= L.plotW || row < 0 || row >= L.plotH) return null;
        return { col, row };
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
        const lines: string[] = [];

        if (L.top) lines.push(this.renderTopRow(width));

        // Plot cells
        const cells: string[][] = Array.from({ length: L.plotH }, () => new Array(L.plotW).fill(' '));
        if (this.config.showGrid) {
            for (const v of L.yTicks.values) {
                const row = this.rowOf(v, L);
                if (row < 0 || row >= L.plotH) continue;
                for (let c = 2; c < L.plotW; c += 2) cells[row][c] = axisStyle('·');
            }
        }

        if (this.config.showRegression && this.regressionLines.size > 0) {
            const canvas = new BrailleCanvas(L.plotW, L.plotH);
            for (const [name, regression] of this.regressionLines) {
                const index = this.series.findIndex((s) => s.name === name);
                if (index < 0) continue;
                const toDotY = (x: number) => {
                    const y = regression.slope * x + regression.intercept;
                    return ((L.yTicks.max - y) / (L.yTicks.max - L.yTicks.min || 1)) * (L.plotH * 4 - 1);
                };
                const xAt = (dx: number) => L.xTicks.min + (dx / (L.plotW * 2 - 1)) * (L.xTicks.max - L.xTicks.min);
                const key = String(index);
                canvas.line(0, toDotY(xAt(0)), L.plotW * 2 - 1, toDotY(xAt(L.plotW * 2 - 1)), key,
                    regression.dashed ? (x) => x % 4 >= 2 : undefined);
            }
            for (let r = 0; r < L.plotH; r++) {
                for (let c = 0; c < L.plotW; c++) {
                    const cell = canvas.cell(c, r);
                    if (cell) cells[r][c] = paint(cell.char, { fg: this.seriesColor(Number(cell.color)), dim: true });
                }
            }
        }

        if (!this.series.some((series) => this.validPoints(series).length > 0)) {
            const msg = 'No data';
            const row = Math.floor((L.plotH - 1) / 2);
            const start = Math.max(0, Math.floor((L.plotW - msg.length) / 2));
            if (msg.length <= L.plotW) cells[row].splice(start, msg.length, colorize(msg, 'muted'), ...new Array(msg.length - 1).fill(''));
        }
        this.series.forEach((series, index) => {
            const glyph = paint(this.getPointChar(series.pointShape ?? 'circle'), { fg: this.seriesColor(index) });
            for (const point of this.validPoints(series)) {
                const pos = this.toCell(point, L);
                if (pos) cells[pos.row][pos.col] = glyph;
            }
        });
        if (this.hoveredPoint) {
            const index = this.series.findIndex((s) => s.name === this.hoveredPoint!.series);
            const pos = this.toCell(this.hoveredPoint.point, L);
            const series = this.series[index];
            if (pos && series) {
                // Reverse video marks the hovered point
                cells[pos.row][pos.col] = '\x1b[7m' + paint(this.getPointChar(series.pointShape ?? 'circle'),
                    { fg: this.seriesColor(index), bold: true });
            }
        }

        // Y axis and rows
        const tickRows = new Map<number, string>();
        for (const v of L.yTicks.values) {
            const row = this.rowOf(v, L);
            if (row >= 0 && row < L.plotH && !tickRows.has(row)) tickRows.set(row, formatTick(v, L.yTicks.step));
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
            const tickCols = L.xTicks.values.map((v) => this.colOf(v, L)).filter((c) => c >= 0 && c < L.plotW);
            let axis = '';
            for (let c = 0; c < L.plotW; c++) axis += tickCols.includes(c) ? '┬' : '─';
            const corner = L.showYAxis ? ' '.repeat(L.yLabelW + 1) + axisStyle('└') : '';
            lines.push(corner + axisStyle(axis));

            const labels = L.xTicks.values
                .map((v) => ({ col: this.colOf(v, L), text: formatTick(v, L.xTicks.step) }))
                .filter((l) => l.col >= 0 && l.col < L.plotW);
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

    /** First row: y-axis caption on the left, legend on the right; a tooltip while hovering. */
    private renderTopRow(width: number): string {
        if (this.hoveredPoint) return AnsiUtils.truncate(this.renderTooltip(), width, '…');
        const caption = this.config.yLabel ? colorize(this.config.yLabel, 'textSecondary', { bold: true }) : '';
        const legend = this.config.showLegend ? this.renderLegend() : '';
        const captionW = AnsiUtils.visibleLength(caption);
        const legendW = AnsiUtils.visibleLength(legend);
        if (!legend) return caption;
        if (captionW + 2 + legendW <= width) {
            return caption + ' '.repeat(width - captionW - legendW) + legend;
        }
        return AnsiUtils.truncate(legend, width, '…');
    }

    private getPointChar(shape: string): string {
        switch (shape) {
            case 'square': return '■';
            case 'triangle': return '▲';
            case 'diamond': return '◆';
            default: return '●';
        }
    }

    private seriesColor(index: number): ColorSpec | null {
        const series = this.series[index];
        return resolveColor(series?.color, this.theme) ?? resolveColor(SERIES_PALETTE[Math.max(0, index) % SERIES_PALETTE.length]);
    }

    private renderLegend(): string {
        const parts: string[] = [];
        this.series.forEach((series, i) => {
            let part = paint(this.getPointChar(series.pointShape ?? 'circle'), { fg: this.seriesColor(i) }) + ' ' + series.name;
            const regression = this.regressionLines.get(series.name);
            if (this.config.showRegression && regression?.r2 !== undefined) {
                part += labelStyle(` R²=${regression.r2.toFixed(2)}`);
            }
            parts.push(part);
        });
        return parts.join('  ');
    }

    private renderTooltip(): string {
        if (!this.hoveredPoint) return '';
        const index = this.series.findIndex(s => s.name === this.hoveredPoint!.series);
        const series = this.series[index];
        const { point } = this.hoveredPoint;

        let tooltip = paint(this.getPointChar(series?.pointShape ?? 'circle'), { fg: this.seriesColor(index) }) + ' ';
        tooltip += colorize(this.hoveredPoint.series, 'textPrimary', { bold: true });
        tooltip += ` x ${formatTick(point.x)}  y ${formatTick(point.y)}`;
        if (point.label) tooltip += `  ${point.label}`;
        if (point.value !== undefined) tooltip += `  value ${formatTick(point.value)}`;
        return tooltip;
    }
}

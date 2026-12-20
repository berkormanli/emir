import { BaseComponent } from './base-component';
import type { Size } from './types';
import { AnsiUtils } from './ansi-utils';

/**
 * Data point for charts
 */
export interface DataPoint {
    label: string;
    value: number;
    /** 16-color palette index overriding the series color. */
    color?: number;
    /** Series name; points without one belong to the `default` series. */
    series?: string;
}

/**
 * Chart axis configuration
 */
export interface AxisConfig {
    show: boolean;
    label?: string;
    min?: number;
    max?: number;
    ticks?: number;
    format?: (value: number) => string;
}

/**
 * Chart options
 */
export interface ChartOptions {
    title?: string;
    showLegend?: boolean;
    showValues?: boolean;
    xAxis?: Partial<AxisConfig>;
    yAxis?: Partial<AxisConfig>;
    padding?: number | [number, number] | [number, number, number, number];
    colors?: number[];
    symbols?: string[];
    border?: boolean | 'single' | 'double' | 'rounded';
}

/**
 * Chart options after defaults are applied.
 */
export interface ResolvedChartOptions {
    title: string;
    showLegend: boolean;
    showValues: boolean;
    xAxis: AxisConfig;
    yAxis: AxisConfig;
    padding: number | [number, number] | [number, number, number, number];
    colors: number[];
    symbols: string[];
    border: boolean | 'single' | 'double' | 'rounded';
}

/**
 * Rectangle inside the chart where data is plotted.
 */
export interface ChartArea {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Value ranges mapped onto the chart area.
 */
export interface ChartScale {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

/**
 * Base chart component.
 *
 * Charts render into a character buffer (`string[][]`, one string per cell,
 * which may include ANSI color codes) and join it into lines.
 */
export abstract class Chart extends BaseComponent {
    protected data: DataPoint[];
    protected options: ResolvedChartOptions;
    protected chartArea: ChartArea;
    protected scale: ChartScale;
    protected series: Map<string, DataPoint[]>;

    constructor(
        id: string,
        data: DataPoint[] = [],
        options: ChartOptions = {},
        size: Size = { width: 60, height: 20 }
    ) {
        super(id, undefined, { ...size });
        this.data = [...data];

        this.options = {
            title: options.title || '',
            showLegend: options.showLegend ?? false,
            showValues: options.showValues ?? false,
            xAxis: { show: true, ...options.xAxis },
            yAxis: { show: true, ...options.yAxis },
            padding: options.padding ?? 1,
            colors: options.colors || [1, 2, 3, 4, 5, 6, 7],
            symbols: options.symbols || ['●', '■', '▲', '◆', '★', '♦', '♠'],
            border: options.border ?? false
        };

        // Order matters: the chart area depends on the scale (axis label
        // width) and on the series (legend height).
        this.series = this.groupBySeries();
        this.scale = this.calculateScale();
        this.chartArea = this.calculateChartArea();
    }

    /**
     * Recompute series, scale and chart area after data, options or size change.
     */
    protected recalculate(): void {
        this.series = this.groupBySeries();
        this.scale = this.calculateScale();
        this.chartArea = this.calculateChartArea();
        this.markDirty();
    }

    /**
     * Replace the chart data.
     */
    setData(data: DataPoint[]): void {
        this.data = [...data];
        this.recalculate();
    }

    /**
     * Append a data point.
     */
    addDataPoint(point: DataPoint): void {
        this.data.push(point);
        this.recalculate();
    }

    /**
     * Remove all data.
     */
    clearData(): void {
        this.data = [];
        this.recalculate();
    }

    /**
     * Get a copy of the chart data.
     */
    getData(): DataPoint[] {
        return [...this.data];
    }

    /**
     * Merge new options into the current ones and re-layout.
     */
    updateOptions(options: Partial<ChartOptions>): void {
        const { xAxis, yAxis, ...rest } = options;
        this.options = {
            ...this.options,
            ...(rest as Partial<ResolvedChartOptions>),
            xAxis: { ...this.options.xAxis, ...xAxis },
            yAxis: { ...this.options.yAxis, ...yAxis }
        };
        this.recalculate();
    }

    /**
     * Resize the chart and re-layout.
     */
    setSize(size: Size): void {
        super.setSize({ ...size });
        this.recalculate();
    }

    /**
     * Get the plotting area.
     */
    getChartArea(): ChartArea {
        return { ...this.chartArea };
    }

    /**
     * Get the current value scale.
     */
    getScale(): ChartScale {
        return { ...this.scale };
    }

    /**
     * Calculate chart area based on padding, border, title, axes and legend.
     */
    protected calculateChartArea(): ChartArea {
        const padding = this.normalizePadding(this.options.padding);
        const borderInset = this.options.border ? 1 : 0;
        let x = padding[3] + borderInset;
        let y = padding[0] + borderInset;
        let width = this.size.width - padding[1] - padding[3] - borderInset * 2;

        if (this.options.title) {
            y += 2;
        }

        if (this.options.yAxis.show) {
            const maxLabel = this.getMaxYLabelWidth();
            x += maxLabel + 2;
            width -= maxLabel + 2;
        }

        return { x, y, width: Math.max(1, width), height: this.getPlotHeight() };
    }

    /**
     * Number of rows in the plotting area. It does not depend on the scale,
     * so `calculateScale()` can use it before the chart area exists.
     */
    protected getPlotHeight(): number {
        const padding = this.normalizePadding(this.options.padding);
        const borderInset = this.options.border ? 1 : 0;
        let height = this.size.height - padding[0] - padding[2] - borderInset * 2;

        if (this.options.title) height -= 2;
        if (this.options.xAxis.show) height -= 2;
        if (this.options.showLegend && this.series && this.series.size > 0) height -= 1;

        return Math.max(1, height);
    }

    /**
     * Y axis ticks, bottom to top. `offset` counts rows up from the bottom
     * row of the plotting area. Ticks sit on whole rows, evenly spaced, each
     * labelled with the exact value of its row.
     */
    protected getYTicks(): { value: number; offset: number }[] {
        const rows = this.getPlotHeight() - 1;
        const { minY, maxY } = this.scale;
        if (rows < 1) return [{ value: minY, offset: 0 }];

        const rowStep = this.getYTickRowStep();
        const ticks: { value: number; offset: number }[] = [];
        for (let offset = 0; offset <= rows; offset += rowStep) {
            ticks.push({ value: Chart.roundValue(minY + (offset / rows) * (maxY - minY)), offset });
        }
        return ticks;
    }

    /**
     * Rows between Y ticks. Chooses the spacing whose tick count is closest
     * to `yAxis.ticks`, preferring spacings that put a tick on the top row.
     */
    protected getYTickRowStep(): number {
        const rows = this.getPlotHeight() - 1;
        if (rows < 1) return 1;
        const wanted = Math.max(1, this.options.yAxis.ticks || 5);

        let best = 1;
        let bestScore = Infinity;
        for (let step = 1; step <= rows; step++) {
            const score = Math.abs(Math.floor(rows / step) - wanted) + (rows % step === 0 ? 0 : 1.5);
            if (score < bestScore) {
                best = step;
                bestScore = score;
            }
        }
        return best;
    }

    /**
     * A Y range with "nice" tick values (steps of 1, 1.5, 2, 2.5, 3, 4, 5, 6
     * or 8 times a power of ten) that covers `dataMin`..`dataMax`, so every
     * tick lands exactly on a row and every row stands for an exact value.
     * Respects `yAxis.min` / `yAxis.max`. Returns null when the plot has no
     * rows or both bounds are fixed.
     */
    protected niceYScale(dataMin: number, dataMax: number): { minY: number; maxY: number } | null {
        const rows = this.getPlotHeight() - 1;
        if (rows < 1 || !Number.isFinite(dataMin) || !Number.isFinite(dataMax)) return null;

        const userMin = this.options.yAxis.min;
        const userMax = this.options.yAxis.max;
        if (userMin !== undefined && userMax !== undefined) return null;

        const rowStep = this.getYTickRowStep();
        if (userMax !== undefined) {
            // Only the top is fixed: keep it and the default bottom.
            return { minY: dataMin, maxY: userMax > dataMin ? userMax : dataMin + 1 };
        }

        const low = userMin ?? dataMin;
        const range = Math.max(dataMax - low, 0) || Math.abs(low) || 1;
        let step = Chart.niceStep(range * rowStep / rows);

        for (let attempt = 0; attempt < 20; attempt++) {
            const minY = userMin ?? Math.floor(low / step) * step;
            const maxY = minY + (step / rowStep) * rows;
            if (maxY >= dataMax) {
                return { minY, maxY };
            }
            step = Chart.niceStep(step * 1.0001);
        }
        return null;
    }

    /**
     * Smallest "nice" number (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 times a power of
     * ten) that is at least `value`.
     */
    protected static niceStep(value: number): number {
        if (!(value > 0) || !Number.isFinite(value)) return 1;
        const exponent = Math.floor(Math.log10(value));
        const magnitude = Math.pow(10, exponent);
        const fraction = value / magnitude;
        for (const nice of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
            if (fraction <= nice + 1e-9) {
                return Chart.roundValue(nice * magnitude);
            }
        }
        return 10 * magnitude;
    }

    /**
     * Strip floating point noise (0.30000000000000004 -> 0.3).
     */
    protected static roundValue(value: number): number {
        return Number.parseFloat(value.toPrecision(12));
    }

    /**
     * Calculate the value scale from the data.
     */
    protected calculateScale(): ChartScale {
        const labelCount = this.getXLabels().length;
        if (this.data.length === 0) {
            return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
        }

        const values = this.data.map(d => d.value);
        let minY = this.options.yAxis.min ?? Math.min(...values, 0);
        let maxY = this.options.yAxis.max ?? Math.max(...values);

        // Add some headroom to the scale
        const range = maxY - minY;
        if (range === 0) {
            minY -= 1;
            maxY += 1;
        } else {
            const pad = range * 0.1;
            if (this.options.yAxis.min === undefined && minY < 0) minY -= pad;
            if (this.options.yAxis.max === undefined) maxY += pad;
        }

        return {
            minX: 0,
            maxX: Math.max(labelCount - 1, 1),
            minY,
            maxY
        };
    }

    /**
     * Labels along the X axis, in plotting order. Defaults to one label per
     * data point.
     */
    protected getXLabels(): string[] {
        return this.data.map(d => d.label);
    }

    /**
     * Group data by series, preserving first-seen order.
     */
    protected groupBySeries(): Map<string, DataPoint[]> {
        const series = new Map<string, DataPoint[]>();

        for (const point of this.data) {
            const seriesName = point.series || 'default';
            if (!series.has(seriesName)) {
                series.set(seriesName, []);
            }
            series.get(seriesName)!.push(point);
        }

        return series;
    }

    /**
     * Width of the widest Y axis tick label.
     */
    protected getMaxYLabelWidth(): number {
        if (!this.options.yAxis.show) return 0;

        let maxWidth = 0;
        for (const tick of this.getYTicks()) {
            maxWidth = Math.max(maxWidth, AnsiUtils.visibleLength(this.formatYValue(tick.value)));
        }

        return maxWidth;
    }

    /**
     * Format a value for the Y axis (or for value labels).
     */
    protected formatYValue(value: number): string {
        if (this.options.yAxis.format) {
            return this.options.yAxis.format(value);
        }

        if (Math.abs(value) >= 1000000) {
            return `${(value / 1000000).toFixed(1)}M`;
        } else if (Math.abs(value) >= 1000) {
            return `${(value / 1000).toFixed(1)}K`;
        } else if (value % 1 === 0) {
            return value.toString();
        } else {
            // Up to two decimals, so ticks from steps such as 0.25 stay exact
            return String(Number(value.toFixed(2)));
        }
    }

    /**
     * Normalize padding to [top, right, bottom, left].
     */
    protected normalizePadding(padding: number | [number, number] | [number, number, number, number]): [number, number, number, number] {
        if (typeof padding === 'number') {
            return [padding, padding, padding, padding];
        } else if (padding.length === 2) {
            return [padding[0], padding[1], padding[0], padding[1]];
        } else {
            return padding;
        }
    }

    /**
     * Map a data coordinate to a buffer cell.
     */
    protected mapToChart(x: number, y: number): { x: number; y: number } {
        const xRange = this.scale.maxX - this.scale.minX || 1;
        const yRange = this.scale.maxY - this.scale.minY || 1;

        const chartX = Math.round(
            this.chartArea.x +
            ((x - this.scale.minX) / xRange) * (this.chartArea.width - 1)
        );

        const chartY = Math.round(
            this.chartArea.y +
            this.chartArea.height - 1 -
            ((y - this.scale.minY) / yRange) * (this.chartArea.height - 1)
        );

        return { x: chartX, y: chartY };
    }

    /**
     * Color for a series index.
     */
    protected getSeriesColor(seriesIndex: number): number {
        return this.options.colors[seriesIndex % this.options.colors.length];
    }

    /**
     * Symbol for a series index.
     */
    protected getSeriesSymbol(seriesIndex: number): string {
        return this.options.symbols[seriesIndex % this.options.symbols.length];
    }

    /**
     * Write one cell, ignoring writes outside the buffer.
     */
    protected setCell(buffer: string[][], x: number, y: number, value: string): void {
        if (y >= 0 && y < buffer.length && x >= 0 && x < buffer[y].length) {
            buffer[y][x] = value;
        }
    }

    /**
     * Write a string one character per cell, clipped to `maxX` (exclusive).
     */
    protected writeText(buffer: string[][], x: number, y: number, text: string, maxX: number = this.size.width): void {
        let col = x;
        for (const char of text) {
            if (col >= maxX) break;
            this.setCell(buffer, col, y, char);
            col++;
        }
    }

    /**
     * Create the buffer and draw border, title, axes and legend.
     */
    protected renderBase(): string[][] {
        const buffer: string[][] = [];

        for (let y = 0; y < this.size.height; y++) {
            buffer[y] = new Array(Math.max(0, this.size.width)).fill(' ');
        }

        if (this.size.width <= 0 || this.size.height <= 0) {
            return buffer;
        }

        if (this.options.border) {
            this.renderBorder(buffer);
        }

        if (this.options.title) {
            this.renderTitle(buffer);
        }

        if (this.options.yAxis.show) {
            this.renderYAxis(buffer);
        }

        if (this.options.xAxis.show) {
            this.renderXAxis(buffer);
        }

        if (this.options.showLegend && this.series.size > 0) {
            this.renderLegend(buffer);
        }

        return buffer;
    }

    /**
     * Draw the border.
     */
    protected renderBorder(buffer: string[][]): void {
        const style = this.options.border === true ? 'single' : this.options.border;
        const chars = this.getBorderChars(style as string);
        const right = this.size.width - 1;
        const bottom = this.size.height - 1;

        for (let x = 1; x < right; x++) {
            this.setCell(buffer, x, 0, chars.horizontal);
            this.setCell(buffer, x, bottom, chars.horizontal);
        }
        for (let y = 1; y < bottom; y++) {
            this.setCell(buffer, 0, y, chars.vertical);
            this.setCell(buffer, right, y, chars.vertical);
        }
        this.setCell(buffer, 0, 0, chars.topLeft);
        this.setCell(buffer, right, 0, chars.topRight);
        this.setCell(buffer, 0, bottom, chars.bottomLeft);
        this.setCell(buffer, right, bottom, chars.bottomRight);
    }

    /**
     * Border characters for a style.
     */
    protected getBorderChars(style: string): {
        topLeft: string; topRight: string; bottomLeft: string; bottomRight: string;
        horizontal: string; vertical: string;
    } {
        switch (style) {
            case 'double':
                return {
                    topLeft: '╔', topRight: '╗',
                    bottomLeft: '╚', bottomRight: '╝',
                    horizontal: '═', vertical: '║'
                };
            case 'rounded':
                return {
                    topLeft: '╭', topRight: '╮',
                    bottomLeft: '╰', bottomRight: '╯',
                    horizontal: '─', vertical: '│'
                };
            default: // single
                return {
                    topLeft: '┌', topRight: '┐',
                    bottomLeft: '└', bottomRight: '┘',
                    horizontal: '─', vertical: '│'
                };
        }
    }

    /**
     * Draw the centered title.
     */
    protected renderTitle(buffer: string[][]): void {
        const inset = this.options.border ? 1 : 0;
        const available = this.size.width - inset * 2;
        const title = AnsiUtils.truncate(this.options.title, available);
        const x = inset + Math.max(0, Math.floor((available - title.length) / 2));
        const padding = this.normalizePadding(this.options.padding);
        const y = inset + padding[0];
        this.writeText(buffer, x, y, title, this.size.width - inset);
    }

    /**
     * Draw the Y axis line, tick marks and value labels.
     */
    protected renderYAxis(buffer: string[][]): void {
        const axisX = this.chartArea.x - 1;

        for (let y = this.chartArea.y; y < this.chartArea.y + this.chartArea.height; y++) {
            this.setCell(buffer, axisX, y, '│');
        }

        for (const tick of this.getYTicks()) {
            const label = this.formatYValue(tick.value);
            const y = this.chartArea.y + this.chartArea.height - 1 - tick.offset;

            this.setCell(buffer, axisX, y, '┤');
            const labelX = axisX - label.length - 1;
            this.writeText(buffer, Math.max(0, labelX), y, label, axisX);
        }
    }

    /**
     * Draw the X axis line and category labels.
     */
    protected renderXAxis(buffer: string[][]): void {
        const y = this.chartArea.y + this.chartArea.height;
        const rightEdge = this.chartArea.x + this.chartArea.width;

        for (let x = this.chartArea.x; x < rightEdge; x++) {
            this.setCell(buffer, x, y, '─');
        }
        if (this.options.yAxis.show) {
            this.setCell(buffer, this.chartArea.x - 1, y, '└');
        }

        const labels = this.getXLabels();
        if (labels.length === 0) return;

        const step = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(this.chartArea.width / 4))));
        for (let i = 0; i < labels.length; i += step) {
            const label = labels[i].substring(0, 3);
            // Keep labels near the right edge fully visible
            const chartX = Math.min(this.mapToChart(i, 0).x, rightEdge - label.length);
            this.writeText(buffer, Math.max(this.chartArea.x, chartX), y + 1, label, rightEdge);
        }
    }

    /**
     * Draw the legend on one line at the bottom of the chart.
     */
    protected renderLegend(buffer: string[][]): void {
        const inset = this.options.border ? 1 : 0;
        const y = this.size.height - 1 - inset;
        const maxX = this.size.width - inset;
        let x = Math.max(inset, this.chartArea.x);
        let seriesIndex = 0;

        this.series.forEach((_points, name) => {
            if (x >= maxX) return;
            const color = this.getSeriesColor(seriesIndex);
            const symbol = this.getSeriesSymbol(seriesIndex);

            this.setCell(buffer, x, y, AnsiUtils.setForegroundColor(color) + symbol + AnsiUtils.reset());
            this.writeText(buffer, x + 2, y, name, maxX);
            x += 2 + name.length + 2;
            seriesIndex++;
        });
    }

    /**
     * Join the buffer into a string.
     */
    protected bufferToString(buffer: string[][]): string {
        return buffer.map(row => row.join('')).join('\n');
    }

    /**
     * Render the chart.
     */
    abstract render(): string;
}

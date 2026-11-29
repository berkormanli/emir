import { Chart } from './chart';
import type { ChartOptions, DataPoint, ChartScale } from './chart';
import type { Size } from './types';
import { AnsiUtils } from './ansi-utils';

/**
 * Line interpolation method
 */
export type LineInterpolation = 'linear' | 'step' | 'smooth';

/**
 * Line style
 */
export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'double';

/**
 * Point marker style
 */
export type PointMarker = 'none' | 'dot' | 'circle' | 'square' | 'triangle' | 'diamond' | 'cross' | 'plus';

/**
 * Line chart options
 */
export interface LineChartOptions extends ChartOptions {
    /** How points are joined: straight lines, steps, or a smoothed curve. */
    interpolation?: LineInterpolation;
    lineStyle?: LineStyle;
    showPoints?: boolean;
    pointMarker?: PointMarker;
    fillArea?: boolean;
    fillOpacity?: number;
    connectNulls?: boolean;
    tension?: number; // For smooth interpolation
    /** Draw dotted horizontal grid lines at Y ticks (default `true`). */
    showGrid?: boolean;
}

/**
 * Line-specific options after defaults are applied.
 */
interface ResolvedLineOptions {
    interpolation: LineInterpolation;
    lineStyle: LineStyle;
    showPoints: boolean;
    pointMarker: PointMarker;
    fillArea: boolean;
    fillOpacity: number;
    connectNulls: boolean;
    tension: number;
    showGrid: boolean;
}

/**
 * Line chart component. Each series is drawn as its own line; points are
 * placed by their index within the series.
 */
export class LineChart extends Chart {
    protected lineOptions: ResolvedLineOptions;
    private lineBuffer: (string | null)[][] = [];

    constructor(
        id: string,
        data: DataPoint[] = [],
        options: LineChartOptions = {},
        size: Size = { width: 60, height: 20 }
    ) {
        super(id, data, options, size);
        
        this.lineOptions = {
            interpolation: options.interpolation || 'linear',
            lineStyle: options.lineStyle || 'solid',
            showPoints: options.showPoints ?? true,
            pointMarker: options.pointMarker || 'dot',
            fillArea: options.fillArea ?? false,
            fillOpacity: options.fillOpacity ?? 0.3,
            connectNulls: options.connectNulls ?? false,
            tension: options.tension ?? 0.4,
            showGrid: options.showGrid ?? true
        };
    }

    /**
     * Labels of the longest series, used for the X axis.
     */
    protected getXLabels(): string[] {
        if (!this.series || this.series.size <= 1) {
            return super.getXLabels();
        }
        let longest: DataPoint[] = [];
        this.series.forEach(points => {
            if (points.length > longest.length) longest = points;
        });
        return longest.map(p => p.label);
    }

    /**
     * X range covers the longest series rather than all points combined.
     */
    protected calculateScale(): ChartScale {
        const scale = { ...super.calculateScale(), maxX: Math.max(this.getXLabels().length - 1, 1) };
        if (this.data.length === 0) return scale;

        const rows = this.getPlotHeight() - 1;
        if (rows < 1) return scale;

        const values = this.data.map(d => d.value).filter(v => Number.isFinite(v));
        if (values.length === 0) return scale;

        const userMin = this.options.yAxis.min;
        const userMax = this.options.yAxis.max;
        if (userMin !== undefined && userMax !== undefined) return scale;

        // Pick a "nice" value per tick so every tick lands exactly on a row
        // and every row stands for an exact value.
        const rowStep = this.getYTickRowStep();
        const dataMin = Math.min(...values, 0);
        const dataMax = Math.max(...values);

        if (userMax !== undefined) {
            // Only the top is fixed: keep it and the default bottom.
            return { ...scale, minY: dataMin, maxY: userMax > dataMin ? userMax : dataMin + 1 };
        }

        const low = userMin ?? dataMin;
        const range = Math.max(dataMax - low, 0) || Math.abs(low) || 1;
        let step = LineChart.niceStep(range * rowStep / rows);

        for (let attempt = 0; attempt < 20; attempt++) {
            const minY = userMin ?? Math.floor(low / step) * step;
            const maxY = minY + (step / rowStep) * rows;
            if (maxY >= dataMax) {
                return { ...scale, minY, maxY };
            }
            step = LineChart.niceStep(step * 1.0001);
        }

        return scale;
    }

    /**
     * Smallest "nice" number (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 times a power of
     * ten) that is at least `value`.
     */
    private static niceStep(value: number): number {
        if (!(value > 0) || !Number.isFinite(value)) return 1;
        const exponent = Math.floor(Math.log10(value));
        const magnitude = Math.pow(10, exponent);
        const fraction = value / magnitude;
        for (const nice of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
            if (fraction <= nice + 1e-9) {
                return LineChart.roundValue(nice * magnitude);
            }
        }
        return 10 * magnitude;
    }

    /**
     * Like the base format, but keeps up to two decimals so tick labels
     * from steps such as 0.25 stay exact.
     */
    protected formatYValue(value: number): string {
        if (this.options.yAxis.format || Math.abs(value) >= 1000 || value % 1 === 0) {
            return super.formatYValue(value);
        }
        return String(Number(value.toFixed(2)));
    }

    /**
     * Strip floating point noise (0.30000000000000004 -> 0.3).
     */
    private static roundValue(value: number): number {
        return Number.parseFloat(value.toPrecision(12));
    }

    /**
     * Rows between Y ticks. Chooses the spacing whose tick count is closest
     * to `yAxis.ticks`, preferring spacings that put a tick on the top row.
     */
    private getYTickRowStep(): number {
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
     * Ticks sit on whole rows, evenly spaced, each labelled with the exact
     * value of its row.
     */
    protected getYTicks(): { value: number; offset: number }[] {
        const rows = this.getPlotHeight() - 1;
        const { minY, maxY } = this.scale;
        if (rows < 1) return [{ value: minY, offset: 0 }];

        const rowStep = this.getYTickRowStep();
        const ticks: { value: number; offset: number }[] = [];
        for (let offset = 0; offset <= rows; offset += rowStep) {
            ticks.push({ value: LineChart.roundValue(minY + (offset / rows) * (maxY - minY)), offset });
        }
        return ticks;
    }

    /**
     * Update line-specific options.
     */
    setLineOptions(options: Partial<ResolvedLineOptions>): void {
        this.lineOptions = { ...this.lineOptions, ...options };
        this.markDirty();
    }

    /**
     * Line characters for the current style. `corners` are the turns a line
     * makes when it changes row: `topLeft` joins down and right (╭),
     * `topRight` left and down (╮), `bottomLeft` up and right (╰) and
     * `bottomRight` left and up (╯).
     */
    protected getLineChars(): {
        horizontal: string;
        vertical: string;
        diagonal: string[];
        corners: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
    } {
        const rounded = { topLeft: '╭', topRight: '╮', bottomLeft: '╰', bottomRight: '╯' };
        switch (this.lineOptions.lineStyle) {
            case 'dashed':
                return { horizontal: '╌', vertical: '╎', diagonal: ['╱', '╲'], corners: rounded };
            case 'dotted':
                return {
                    horizontal: '·',
                    vertical: '·',
                    diagonal: ['·', '·'],
                    corners: { topLeft: '·', topRight: '·', bottomLeft: '·', bottomRight: '·' }
                };
            case 'double':
                return {
                    horizontal: '═',
                    vertical: '║',
                    diagonal: ['╱', '╲'],
                    corners: { topLeft: '╔', topRight: '╗', bottomLeft: '╚', bottomRight: '╝' }
                };
            default: // solid
                return { horizontal: '─', vertical: '│', diagonal: ['╱', '╲'], corners: rounded };
        }
    }

    /**
     * Get point marker character
     */
    protected getPointMarkerChar(marker: PointMarker): string {
        switch (marker) {
            case 'dot': return '•';
            case 'circle': return '○';
            case 'square': return '■';
            case 'triangle': return '▲';
            case 'diamond': return '◆';
            case 'cross': return '✕';
            case 'plus': return '+';
            default: return '';
        }
    }

    /**
     * Value of the series at every column between its first and last point,
     * following the current interpolation. `points` holds each point's
     * column and value, in order.
     */
    protected interpolateColumns(points: { x: number; value: number }[]): Map<number, number> {
        const columns = new Map<number, number>();
        if (points.length === 0) return columns;
        if (points.length === 1) {
            columns.set(points[0].x, points[0].value);
            return columns;
        }

        const tension = this.lineOptions.tension;
        const last = points.length - 1;
        const tangent = (i: number) =>
            tension * (points[Math.min(i + 1, last)].value - points[Math.max(i - 1, 0)].value);

        for (let i = 0; i < last; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const span = p2.x - p1.x;
            columns.set(p1.x, p1.value);
            if (span <= 0) continue;

            const m1 = tangent(i);
            const m2 = tangent(i + 1);
            for (let x = p1.x + 1; x <= p2.x; x++) {
                const t = (x - p1.x) / span;
                let value: number;
                switch (this.lineOptions.interpolation) {
                    case 'step':
                        value = x < p2.x ? p1.value : p2.value;
                        break;
                    case 'smooth': {
                        // Cubic Hermite (cardinal spline) through the points
                        const t2 = t * t;
                        const t3 = t2 * t;
                        value =
                            (2 * t3 - 3 * t2 + 1) * p1.value +
                            (t3 - 2 * t2 + t) * m1 +
                            (-2 * t3 + 3 * t2) * p2.value +
                            (t3 - t2) * m2;
                        break;
                    }
                    default: // linear
                        value = p1.value + (p2.value - p1.value) * t;
                }
                columns.set(x, value);
            }
        }

        return columns;
    }

    /**
     * Row for a value, clamped to the plotting area.
     */
    protected valueToRow(value: number): number {
        const row = this.mapToChart(0, value).y;
        return Math.max(this.chartArea.y, Math.min(this.chartArea.y + this.chartArea.height - 1, row));
    }

    /**
     * Draw one series as a connected line: one row per column, joined by
     * corners and vertical runs wherever the row changes.
     */
    protected drawSeriesLine(rows: Map<number, number>, color: number, seriesIndex: number): void {
        const chars = this.getLineChars();
        const put = (x: number, y: number, char: string) => {
            if (x < this.chartArea.x || x >= this.chartArea.x + this.chartArea.width) return;
            if (y < this.chartArea.y || y >= this.chartArea.y + this.chartArea.height) return;
            if (!this.lineBuffer[y][x] || seriesIndex > 0) {
                this.lineBuffer[y][x] = AnsiUtils.setForegroundColor(color) + char + AnsiUtils.reset();
            }
        };

        const columns = Array.from(rows.keys()).sort((a, b) => a - b);
        let prevRow: number | undefined;
        for (const x of columns) {
            const row = rows.get(x)!;
            if (prevRow === undefined || prevRow === row) {
                put(x, row, chars.horizontal);
            } else if (row < prevRow) {
                // Rising: come in from the left, turn up, then turn right
                put(x, prevRow, chars.corners.bottomRight);
                for (let y = row + 1; y < prevRow; y++) put(x, y, chars.vertical);
                put(x, row, chars.corners.topLeft);
            } else {
                // Falling: come in from the left, turn down, then turn right
                put(x, prevRow, chars.corners.topRight);
                for (let y = prevRow + 1; y < row; y++) put(x, y, chars.vertical);
                put(x, row, chars.corners.bottomLeft);
            }
            prevRow = row;
        }
    }

    /**
     * Fill the cells below the line in every column it covers.
     */
    protected fillAreaUnderLine(
        buffer: string[][],
        rows: Map<number, number>,
        color: number,
        opacity: number
    ): void {
        const fillChars = ['░', '▒', '▓'];
        const fillChar = fillChars[Math.max(0, Math.min(2, Math.floor(opacity * 3)))];
        const bottom = this.chartArea.y + this.chartArea.height;

        rows.forEach((lineY, x) => {
            if (x < this.chartArea.x || x >= this.chartArea.x + this.chartArea.width) return;
            for (let y = lineY + 1; y < bottom; y++) {
                if (!this.lineBuffer[y][x]) {
                    buffer[y][x] = AnsiUtils.setForegroundColor(color) + fillChar + AnsiUtils.reset();
                }
            }
        });
    }

    /**
     * Render lines for all series
     */
    protected renderLines(buffer: string[][]): void {
        this.lineBuffer = [];
        for (let y = 0; y < this.size.height; y++) {
            this.lineBuffer[y] = new Array(Math.max(0, this.size.width)).fill(null);
        }

        let seriesIndex = 0;
        this.series.forEach(seriesData => {
            const color = this.getSeriesColor(seriesIndex);

            const points = seriesData
                .map((point, index) => ({ x: this.mapToChart(index, 0).x, value: point.value }))
                .filter(point => Number.isFinite(point.value));

            const rows = new Map<number, number>();
            this.interpolateColumns(points).forEach((value, x) => rows.set(x, this.valueToRow(value)));

            if (points.length > 1) {
                this.drawSeriesLine(rows, color, seriesIndex);
                if (this.lineOptions.fillArea) {
                    this.fillAreaUnderLine(buffer, rows, color, this.lineOptions.fillOpacity);
                }
            }

            if (this.lineOptions.showPoints && this.lineOptions.pointMarker !== 'none') {
                const markerChar = this.getPointMarkerChar(this.lineOptions.pointMarker);
                points.forEach(point => {
                    const x = point.x;
                    const y = this.valueToRow(point.value);
                    if (x >= this.chartArea.x && x < this.chartArea.x + this.chartArea.width) {
                        this.lineBuffer[y][x] = AnsiUtils.setForegroundColor(color) + markerChar + AnsiUtils.reset();
                    }
                });
            }

            seriesIndex++;
        });

        for (let y = 0; y < this.size.height; y++) {
            for (let x = 0; x < this.size.width; x++) {
                const cell = this.lineBuffer[y][x];
                if (cell) {
                    buffer[y][x] = cell;
                }
            }
        }
    }

    /**
     * Render the line chart
     */
    render(): string {
        const buffer = this.renderBase();
        
        // Render lines
        this.renderLines(buffer);
        
        if (this.options.yAxis.show && this.lineOptions.showGrid) {
            this.renderGridLines(buffer);
        }
        
        this.markClean();
        return this.bufferToString(buffer);
    }

    /**
     * Dotted grid lines on the Y tick rows above the bottom one.
     */
    protected renderGridLines(buffer: string[][]): void {
        const gridChar = '·';
        const bottom = this.chartArea.y + this.chartArea.height - 1;

        for (const tick of this.getYTicks()) {
            if (tick.offset === 0) continue;
            const y = bottom - tick.offset;
            if (y < 0 || y >= buffer.length) continue;
            for (let x = this.chartArea.x; x < this.chartArea.x + this.chartArea.width; x++) {
                if (buffer[y][x] === ' ') {
                    buffer[y][x] = gridChar;
                }
            }
        }
    }
}

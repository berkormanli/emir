import { Chart } from './chart';
import type { ChartOptions, DataPoint, ChartArea, ChartScale } from './chart';
import type { Size } from './types';
import { AnsiUtils } from './ansi-utils';

/**
 * Bar chart orientation
 */
export type BarOrientation = 'vertical' | 'horizontal';

/**
 * Bar chart style:
 * - `block`: full block characters
 * - `ascii`: `#` (vertical) or `=` (horizontal), safe on any terminal
 * - `unicode`: full blocks with eighth-block partial ends for finer resolution
 */
export type BarStyle = 'block' | 'ascii' | 'unicode';

/**
 * Bar chart options
 */
export interface BarChartOptions extends ChartOptions {
    orientation?: BarOrientation;
    /** Thickness of each bar in cells. Chosen automatically when omitted. */
    barWidth?: number;
    /** Cells between bars (or bar groups). Default 1. */
    barGap?: number;
    barStyle?: BarStyle;
    /** Print each bar's value at its end. */
    showBarValues?: boolean;
    /** Draw one bar per series side by side for each label. */
    groupedBars?: boolean;
    /** Stack series values for each label into one bar. */
    stackedBars?: boolean;
    /** Value bars grow from. Default 0. */
    baseValue?: number;
}

interface ResolvedBarOptions {
    orientation: BarOrientation;
    barWidth?: number;
    barGap: number;
    barStyle: BarStyle;
    showBarValues: boolean;
    groupedBars: boolean;
    stackedBars: boolean;
    baseValue: number;
}

/** A bar segment to draw: value range [from, to] in data units. */
interface BarSegment {
    from: number;
    to: number;
    color: number;
}

/** A slot along the category axis holding one or more bars. */
interface BarSlot {
    label: string;
    bars: { segments: BarSegment[]; valueLabel?: string }[];
}

const EIGHTHS_VERTICAL = ['', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
const EIGHTHS_HORIZONTAL = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉', '█'];

/**
 * Bar chart component supporting vertical and horizontal orientation,
 * grouped and stacked series, negative values and custom base values.
 */
export class BarChart extends Chart {
    protected barOptions!: ResolvedBarOptions;

    constructor(
        id: string,
        data: DataPoint[] = [],
        options: BarChartOptions = {},
        size: Size = { width: 60, height: 20 }
    ) {
        super(id, data, options, size);

        this.barOptions = {
            orientation: options.orientation || 'vertical',
            barWidth: options.barWidth,
            barGap: options.barGap ?? 1,
            barStyle: options.barStyle || 'block',
            showBarValues: options.showBarValues ?? options.showValues ?? false,
            groupedBars: options.groupedBars ?? false,
            stackedBars: options.stackedBars ?? false,
            baseValue: options.baseValue ?? 0
        };

        // The base constructor ran before bar options existed
        this.recalculate();
    }

    /**
     * Update bar-specific and general chart options.
     */
    updateBarOptions(options: Partial<BarChartOptions>): void {
        const { orientation, barWidth, barGap, barStyle, showBarValues, groupedBars, stackedBars, baseValue, ...rest } = options;
        this.barOptions = {
            ...this.barOptions,
            ...(orientation !== undefined && { orientation }),
            ...(barWidth !== undefined && { barWidth }),
            ...(barGap !== undefined && { barGap }),
            ...(barStyle !== undefined && { barStyle }),
            ...(showBarValues !== undefined && { showBarValues }),
            ...(groupedBars !== undefined && { groupedBars }),
            ...(stackedBars !== undefined && { stackedBars }),
            ...(baseValue !== undefined && { baseValue })
        };
        this.updateOptions(rest);
    }

    private get isHorizontal(): boolean {
        return this.barOptions?.orientation === 'horizontal';
    }

    /**
     * Unique labels in first-seen order.
     */
    protected getXLabels(): string[] {
        if (!this.barOptions || (!this.barOptions.groupedBars && !this.barOptions.stackedBars)) {
            return super.getXLabels();
        }
        return Array.from(new Set(this.data.map(d => d.label)));
    }

    /**
     * Scale that always includes the base value; stacked bars use stack totals.
     */
    protected calculateScale(): ChartScale {
        if (!this.barOptions) {
            return super.calculateScale();
        }

        const labels = this.getXLabels();
        const maxX = Math.max(labels.length - 1, 1);
        if (this.data.length === 0) {
            return { minX: 0, maxX, minY: 0, maxY: 1 };
        }

        const base = this.barOptions.baseValue;
        let values: number[];
        if (this.barOptions.stackedBars) {
            const totals = new Map<string, number>();
            for (const point of this.data) {
                totals.set(point.label, (totals.get(point.label) || 0) + Math.abs(point.value));
            }
            values = Array.from(totals.values()).map(total => base + total);
        } else {
            values = this.data.map(d => d.value);
        }

        let minY = this.options.yAxis.min ?? Math.min(...values, base);
        let maxY = this.options.yAxis.max ?? Math.max(...values, base);
        const range = maxY - minY || 1;
        // Leave headroom on the side(s) bars grow towards, so value labels fit
        // (horizontal charts reserve room for value labels in valueToCells instead)
        if (this.options.yAxis.max === undefined && maxY > base && !this.isHorizontal) maxY += range * 0.1;
        if (this.options.yAxis.min === undefined && minY < base) minY -= range * 0.1;
        if (maxY === minY) maxY = minY + 1;

        // Round the range out to tick values that read well (0, 5, 10, 15, 20
        // rather than 0, 4.0, 7.9, 11.9 ...)
        if (!this.isHorizontal) {
            const nice = this.niceYScale(minY, maxY);
            if (nice) return { minX: 0, maxX, ...nice };
        } else {
            // Round out to about four nice steps along the value axis
            const step = Chart.niceStep((maxY - minY) / 4);
            if (this.options.yAxis.min === undefined) minY = Math.floor(minY / step) * step;
            if (this.options.yAxis.max === undefined) maxY = Math.ceil(maxY / step - 1e-9) * step;
        }

        return { minX: 0, maxX, minY, maxY };
    }

    /**
     * Horizontal charts reserve room on the left for category labels instead
     * of value tick labels.
     */
    protected calculateChartArea(): ChartArea {
        if (!this.isHorizontal) {
            return super.calculateChartArea();
        }

        const padding = this.normalizePadding(this.options.padding);
        const inset = this.options.border ? 1 : 0;
        const labelWidth = Math.max(0, ...this.getXLabels().map(l => AnsiUtils.visibleLength(l)));
        let x = padding[3] + inset + labelWidth + 2;
        let y = padding[0] + inset;
        let width = this.size.width - padding[1] - padding[3] - inset * 2 - labelWidth - 2;
        let height = this.size.height - padding[0] - padding[2] - inset * 2;

        if (this.options.title) {
            y += 2;
            height -= 2;
        }
        if (this.options.xAxis.show) {
            height -= 2;
        }
        if (this.options.showLegend && this.series.size > 0) {
            height -= 1;
        }

        return { x, y, width: Math.max(1, width), height: Math.max(1, height) };
    }

    /**
     * Build the slots (one per category) with their bars and segments.
     */
    protected buildSlots(): BarSlot[] {
        const base = this.barOptions.baseValue;

        if (this.barOptions.stackedBars) {
            const stacks = new Map<string, DataPoint[]>();
            for (const point of this.data) {
                if (!stacks.has(point.label)) stacks.set(point.label, []);
                stacks.get(point.label)!.push(point);
            }
            const seriesNames = Array.from(this.series.keys());
            return Array.from(stacks.entries()).map(([label, points]) => {
                let current = base;
                const segments = points.map((point, i) => {
                    const seriesIndex = seriesNames.indexOf(point.series || 'default');
                    const from = current;
                    current += Math.abs(point.value);
                    return {
                        from,
                        to: current,
                        color: point.color ?? this.getSeriesColor(seriesIndex >= 0 && seriesNames.length > 1 ? seriesIndex : i)
                    };
                });
                return {
                    label,
                    bars: [{ segments, valueLabel: this.formatYValue(current - base) }]
                };
            });
        }

        if (this.barOptions.groupedBars && this.series.size > 1) {
            const seriesNames = Array.from(this.series.keys());
            return this.getXLabels().map(label => ({
                label,
                bars: seriesNames.map((name, seriesIndex) => {
                    const point = this.series.get(name)!.find(p => p.label === label);
                    if (!point) return { segments: [] };
                    return {
                        segments: [{
                            from: base,
                            to: point.value,
                            color: point.color ?? this.getSeriesColor(seriesIndex)
                        }],
                        valueLabel: this.formatYValue(point.value)
                    };
                })
            }));
        }

        return this.data.map(point => ({
            label: point.label,
            bars: [{
                segments: [{ from: base, to: point.value, color: point.color ?? this.getSeriesColor(0) }],
                valueLabel: this.formatYValue(point.value)
            }]
        }));
    }

    /**
     * Compute bar thickness, gap and slot size along the category axis.
     */
    protected getSlotLayout(slotCount: number, barsPerSlot: number): { barWidth: number; gap: number; slotSize: number } {
        const gap = Math.max(0, this.barOptions.barGap);
        const available = this.isHorizontal ? this.chartArea.height : this.chartArea.width;
        let barWidth = this.barOptions.barWidth;

        if (barWidth === undefined) {
            if (this.isHorizontal) {
                barWidth = 1;
            } else {
                const perSlot = Math.floor(available / Math.max(1, slotCount)) - gap;
                barWidth = Math.max(1, Math.min(7, Math.floor(perSlot / Math.max(1, barsPerSlot))));
            }
        }

        barWidth = Math.max(1, barWidth);
        // Horizontal bars: drop the gap between categories rather than lose bars
        const fitsWithGap = slotCount * (barWidth * barsPerSlot + gap) - gap <= available;
        const usedGap = this.isHorizontal && !fitsWithGap ? 0 : gap;
        return { barWidth, gap: usedGap, slotSize: barWidth * barsPerSlot + usedGap };
    }

    /**
     * Characters for the bar body and partial ends.
     */
    protected getBarChars(): { body: string; partials: string[] | null } {
        switch (this.barOptions.barStyle) {
            case 'ascii':
                return { body: this.isHorizontal ? '=' : '#', partials: null };
            case 'unicode':
                return { body: '█', partials: this.isHorizontal ? EIGHTHS_HORIZONTAL : EIGHTHS_VERTICAL };
            default:
                return { body: '█', partials: null };
        }
    }

    /**
     * Position (in cells, fractional) of a value along the value axis,
     * measured from the bottom (vertical) or left (horizontal) of the chart area.
     */
    protected valueToCells(value: number): number {
        let length = this.isHorizontal ? this.chartArea.width : this.chartArea.height;
        if (this.isHorizontal && this.barOptions.showBarValues) {
            // Room after the longest bar for its value label
            const longest = Math.max(0, ...this.data.map(d => this.formatYValue(d.value).length));
            length = Math.max(1, length - longest - 1);
        }
        const range = this.scale.maxY - this.scale.minY || 1;
        const ratio = (value - this.scale.minY) / range;
        return Math.max(0, Math.min(length, ratio * length));
    }

    /**
     * Render all bars into the buffer.
     */
    protected renderBars(buffer: string[][]): void {
        const slots = this.buildSlots();
        if (slots.length === 0) return;

        const barsPerSlot = Math.max(1, ...slots.map(s => s.bars.length));
        const { barWidth, slotSize } = this.getSlotLayout(slots.length, barsPerSlot);
        const chars = this.getBarChars();
        const valueLabels: { slot: number; bar: number; end: number; positive: boolean; text: string }[] = [];

        slots.forEach((slot, slotIndex) => {
            slot.bars.forEach((bar, barIndex) => {
                const offset = slotIndex * slotSize + barIndex * barWidth;
                let farthestEnd: number | null = null;
                let positive = true;

                for (const segment of bar.segments) {
                    const start = this.valueToCells(Math.min(segment.from, segment.to));
                    const end = this.valueToCells(Math.max(segment.from, segment.to));
                    const growsForward = segment.to >= segment.from;
                    const drawn = this.drawSegment(buffer, offset, barWidth, start, end, growsForward, segment.color, chars);

                    positive = growsForward;
                    // First free cell beyond the bar's tip
                    const tip = growsForward ? drawn.last : drawn.first - 1;
                    farthestEnd = farthestEnd === null ? tip : (growsForward ? Math.max(farthestEnd, tip) : Math.min(farthestEnd, tip));
                }

                if (this.barOptions.showBarValues && bar.valueLabel !== undefined && farthestEnd !== null) {
                    valueLabels.push({ slot: slotIndex, bar: offset, end: farthestEnd, positive, text: bar.valueLabel });
                }
            });
        });

        // Draw value labels after all bars so neighbouring bars never cover them
        for (const label of valueLabels) {
            this.drawValueLabel(buffer, label.bar, barWidth, label.end, label.positive, label.text);
        }

        this.drawCategoryLabels(buffer, slots, slotSize, barWidth * barsPerSlot);
    }

    /**
     * Fill one bar segment spanning [start, end) cells along the value axis.
     */
    protected drawSegment(
        buffer: string[][],
        offset: number,
        thickness: number,
        start: number,
        end: number,
        growsForward: boolean,
        color: number,
        chars: { body: string; partials: string[] | null }
    ): { first: number; last: number } {
        const colorize = (ch: string) => AnsiUtils.setForegroundColor(color) + ch + AnsiUtils.reset();

        let first = Math.round(start);
        let last = Math.round(end); // exclusive
        let partial = '';

        if (chars.partials && growsForward) {
            first = Math.round(start);
            last = Math.floor(end);
            const eighths = Math.round((end - last) * 8);
            if (eighths >= 8) {
                last += 1;
            } else if (eighths > 0) {
                partial = chars.partials[eighths];
            }
        }

        for (let t = 0; t < thickness; t++) {
            for (let cell = first; cell < last; cell++) {
                const [x, y] = this.cellToBuffer(offset + t, cell);
                if (this.inArea(x, y)) this.setCell(buffer, x, y, colorize(chars.body));
            }
            if (partial) {
                const [x, y] = this.cellToBuffer(offset + t, last);
                if (this.inArea(x, y)) this.setCell(buffer, x, y, colorize(partial));
            }
        }

        // Cells occupied: [first, last) plus the partial end cell
        return { first, last: partial ? last + 1 : last };
    }

    /**
     * Convert (category offset, value cell) to buffer (x, y).
     */
    protected cellToBuffer(categoryOffset: number, valueCell: number): [number, number] {
        if (this.isHorizontal) {
            return [this.chartArea.x + valueCell, this.chartArea.y + categoryOffset];
        }
        return [this.chartArea.x + categoryOffset, this.chartArea.y + this.chartArea.height - 1 - valueCell];
    }

    /**
     * Whether a buffer cell lies inside the plotting area.
     */
    protected inArea(x: number, y: number): boolean {
        return x >= this.chartArea.x && x < this.chartArea.x + this.chartArea.width &&
            y >= this.chartArea.y && y < this.chartArea.y + this.chartArea.height;
    }

    /**
     * Print a value in the first free cell beyond a bar's tip.
     * `cell` is that cell's index along the value axis.
     */
    protected drawValueLabel(buffer: string[][], offset: number, thickness: number, cell: number, positive: boolean, text: string): void {
        const area = this.chartArea;
        if (this.isHorizontal) {
            const y = area.y + offset;
            if (y < area.y || y >= area.y + area.height) return;
            const x = positive ? area.x + cell + 1 : area.x + cell - text.length;
            if (x >= area.x && x + text.length <= area.x + area.width) {
                this.writeText(buffer, x, y, text, area.x + area.width);
            }
            return;
        }

        const y = area.y + area.height - 1 - cell;
        if (y < area.y || y >= area.y + area.height) return;
        const x = area.x + offset + Math.max(0, Math.floor((thickness - text.length) / 2));
        this.writeText(buffer, x, y, text, area.x + area.width);
    }

    /**
     * Draw category labels under vertical bars or left of horizontal bars.
     */
    protected drawCategoryLabels(buffer: string[][], slots: BarSlot[], slotSize: number, slotBarsWidth: number): void {
        const area = this.chartArea;

        if (this.isHorizontal) {
            const labelRight = area.x - 2;
            slots.forEach((slot, index) => {
                const y = area.y + index * slotSize;
                if (y >= area.y + area.height) return;
                const label = slot.label;
                this.writeText(buffer, Math.max(0, labelRight - label.length + 1), y, label, labelRight + 1);
            });
            return;
        }

        if (!this.options.xAxis.show) return;
        const y = area.y + area.height + 1;
        // A label may use its bars' width plus the gap, minus one separating space
        const room = Math.max(1, slotSize > slotBarsWidth ? slotSize - 1 : slotSize);
        slots.forEach((slot, index) => {
            const x = area.x + index * slotSize;
            if (x >= area.x + area.width) return;
            const label = AnsiUtils.truncate(slot.label, room);
            const start = x + Math.max(0, Math.floor((slotBarsWidth - label.length) / 2));
            this.writeText(buffer, start, y, label, area.x + area.width);
        });
    }

    /**
     * Vertical: value ticks (base behaviour). Horizontal: plain axis line;
     * category labels are drawn with the bars.
     */
    protected renderYAxis(buffer: string[][]): void {
        if (!this.isHorizontal) {
            super.renderYAxis(buffer);
            return;
        }
        for (let y = this.chartArea.y; y < this.chartArea.y + this.chartArea.height; y++) {
            this.setCell(buffer, this.chartArea.x - 1, y, '│');
        }
    }

    /**
     * Vertical: axis line only (labels are drawn per bar slot).
     * Horizontal: axis line with min / middle / max value ticks.
     */
    protected renderXAxis(buffer: string[][]): void {
        const area = this.chartArea;
        const y = area.y + area.height;
        for (let x = area.x; x < area.x + area.width; x++) {
            this.setCell(buffer, x, y, '─');
        }
        if (this.options.yAxis.show || this.isHorizontal) {
            this.setCell(buffer, area.x - 1, y, '└');
        }
        if (!this.isHorizontal) return;

        // Ticks at nice steps; labels that would collide are skipped
        const step = Chart.niceStep((this.scale.maxY - this.scale.minY) / 4);
        let nextFree = area.x;
        for (let value = this.scale.minY; value <= this.scale.maxY + step * 1e-6; value += step) {
            const rounded = Chart.roundValue(value);
            const label = this.formatYValue(rounded);
            const pos = area.x + Math.min(area.width - 1, Math.round(this.valueToCells(rounded)));
            if (pos > area.x) this.setCell(buffer, pos, y, '┴');
            const x = Math.min(area.x + area.width - label.length, Math.max(area.x, pos - Math.floor(label.length / 2)));
            if (x < nextFree) continue;
            this.writeText(buffer, x, y + 1, label, area.x + area.width);
            nextFree = x + label.length + 1;
        }
    }

    /**
     * Render the bar chart.
     */
    render(): string {
        const buffer = this.renderBase();
        if (this.data.length > 0 && this.size.width > 0 && this.size.height > 0) {
            this.renderBars(buffer);
        }
        this.markClean();
        return this.bufferToString(buffer);
    }
}

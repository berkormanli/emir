import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import {
    compactAnsi, BrailleCanvas, colorize, formatTick, formatValue, labelStyle, niceTicks, paint, placeLabels, resolveColor
} from './chart-utils';

export interface GaugeZone {
    from: number;
    to: number;
    color: string;
    label?: string;
}

export interface GaugeChartConfig {
    min?: number;
    max?: number;
    value?: number;
    zones?: GaugeZone[];
    showValue?: boolean;
    showLabels?: boolean;
    showTicks?: boolean;
    tickCount?: number;
    label?: string;
    unit?: string;
    orientation?: 'horizontal' | 'vertical' | 'circular';
    size?: 'small' | 'medium' | 'large';
    animate?: boolean;
    threshold?: { value: number; color: string };
}

export type GaugeChartOptions = GaugeChartConfig;

const EIGHTHS_LEFT = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];
const EIGHTHS_LOWER = ['', '▁', '▂', '▃', '▄', '▅', '▆', '▇'];
const TRACK = '░';

/**
 * A gauge showing one value between `min` and `max`, as a horizontal bar, a
 * vertical bar or a 270° ring. The filled part takes the color of the zone the
 * value falls in; the unfilled track shows every zone, dimmed.
 *
 * Zone and threshold colors can be theme keys ('success'), ANSI names
 * ('green'), hex ('#33cc66') or 'rgb(r, g, b)'.
 */
export class GaugeChart extends BaseComponent {
    private config: Required<Omit<GaugeChartConfig, 'threshold'>> & { threshold?: { value: number; color: string } };
    private theme: ThemeManager;
    private currentValue = 0;
    private targetValue = 0;
    private startValue = 0;
    private animationProgress = 1;
    private lastUpdate = Date.now();
    private hasRendered = false;

    constructor(id: string, options?: GaugeChartOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: GaugeChartConfig);
    constructor(
        id: string,
        optionsOrPosition?: GaugeChartOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | GaugeChartConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<GaugeChartOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            (opts) => (!opts.orientation || opts.orientation === 'horizontal' ? { width: 32, height: 6 } : { width: 20, height: 10 })
        );
        super(id, position, size);
        const min = config.min ?? 0;
        const max = config.max ?? 100;
        this.config = {
            min: Math.min(min, max),
            max: Math.max(min, max),
            value: config.value ?? min,
            zones: config.zones ?? this.createDefaultZones(Math.min(min, max), Math.max(min, max)),
            showValue: config.showValue ?? true,
            showLabels: config.showLabels ?? true,
            showTicks: config.showTicks ?? true,
            tickCount: config.tickCount ?? 10,
            label: config.label ?? '',
            unit: config.unit ?? '',
            orientation: config.orientation ?? 'horizontal',
            size: config.size ?? 'medium',
            animate: config.animate ?? true,
            threshold: config.threshold
        };
        this.theme = ThemeManager.getInstance();
        this.currentValue = this.config.min;
        this.setValue(this.config.value);
    }

    setValue(value: number): void {
        const clamped = Math.max(this.config.min, Math.min(this.config.max, Number.isFinite(value) ? value : this.config.min));
        this.targetValue = clamped;
        // Animate only changes the user can see: before the first frame, jump straight to the value
        if (this.config.animate && this.hasRendered) {
            this.startValue = this.currentValue;
            this.animationProgress = 0;
            this.lastUpdate = Date.now();
        } else {
            this.currentValue = clamped;
            this.animationProgress = 1;
        }
        this.markDirty();
    }

    getValue(): number {
        return this.currentValue;
    }

    setZones(zones: GaugeZone[]): void {
        this.config.zones = zones;
        this.markDirty();
    }

    setThreshold(threshold: { value: number; color: string }): void {
        this.config.threshold = threshold;
        this.markDirty();
    }

    private createDefaultZones(min: number, max: number): GaugeZone[] {
        const at = (t: number) => min + (max - min) * t;
        return [
            { from: at(0), to: at(0.3), color: 'success', label: 'Good' },
            { from: at(0.3), to: at(0.7), color: 'warning', label: 'Warning' },
            { from: at(0.7), to: at(1), color: 'error', label: 'Critical' }
        ];
    }

    private updateAnimation(): void {
        if (!this.config.animate || this.animationProgress >= 1) return;

        const now = Date.now();
        const deltaTime = now - this.lastUpdate;
        this.lastUpdate = now;

        const animationDuration = 500;
        this.animationProgress = Math.min(1, this.animationProgress + deltaTime / animationDuration);

        const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
        this.currentValue = this.startValue + (this.targetValue - this.startValue) * easeOutCubic(this.animationProgress);
        if (this.animationProgress < 1) this.markDirty();
    }

    handleInput(_input: InputEvent): boolean {
        return false;
    }

    render(): string {
        this.updateAnimation();
        this.hasRendered = true;
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        let lines: string[];
        if (width === 0 || height === 0) {
            lines = [];
        } else {
            switch (this.config.orientation) {
                case 'circular':
                    lines = this.renderCircular(width, height);
                    break;
                case 'vertical':
                    lines = this.renderVertical(width, height);
                    break;
                default:
                    lines = this.renderHorizontal(width, height);
            }
        }
        if (!this.config.animate || this.animationProgress >= 1) this.markClean();
        return fitFrame(lines.map(compactAnsi), width, height);
    }

    // ---- shared pieces -------------------------------------------------

    private fraction(value = this.currentValue): number {
        const range = this.config.max - this.config.min;
        return range > 0 ? Math.max(0, Math.min(1, (value - this.config.min) / range)) : 0;
    }

    private valueAt(t: number): number {
        return this.config.min + (this.config.max - this.config.min) * t;
    }

    private zoneFor(value: number): GaugeZone {
        const zones = this.config.zones;
        if (!zones || zones.length === 0) {
            return { from: this.config.min, to: this.config.max, color: 'primary' };
        }
        for (const zone of zones) {
            if (value >= zone.from && value <= zone.to) return zone;
        }
        // Outside every zone: use the closest one
        let best = zones[0];
        let bestDistance = Infinity;
        for (const zone of zones) {
            const d = Math.min(Math.abs(value - zone.from), Math.abs(value - zone.to));
            if (d < bestDistance) { bestDistance = d; best = zone; }
        }
        return best;
    }

    /** Color of the filled part: the threshold color once the value reaches it, otherwise the value's zone. */
    private fillColor(): string {
        const threshold = this.config.threshold;
        if (threshold && this.currentValue >= threshold.value) return threshold.color;
        return this.zoneFor(this.currentValue).color;
    }

    private valueText(): string {
        return formatValue(this.currentValue, this.config.unit);
    }

    private styledValue(): string {
        return colorize(this.valueText(), this.fillColor(), { bold: true });
    }

    private styledLabel(): string {
        return this.theme.applyTypography(this.config.label, 'heading');
    }

    private track(color: string): string {
        return paint(TRACK, { fg: resolveColor(color), dim: true });
    }

    private tickValues(maxTicks: number): number[] {
        const { min, max } = this.config;
        if (max <= min || maxTicks < 2) return [min, max];
        const ticks = niceTicks(min, max, Math.min(maxTicks, this.config.tickCount + 1), false).values
            .filter((v) => v >= min - 1e-9 && v <= max + 1e-9);
        if (ticks.length === 0 || Math.abs(ticks[0] - min) > 1e-9) ticks.unshift(min);
        if (Math.abs(ticks[ticks.length - 1] - max) > 1e-9) ticks.push(max);
        return ticks;
    }

    private tickStep(ticks: number[]): number {
        return ticks.length > 2 ? Math.abs(ticks[2] - ticks[1]) : Math.abs(this.config.max - this.config.min);
    }

    // ---- horizontal ----------------------------------------------------

    private renderHorizontal(width: number, height: number): string[] {
        const { showValue, showTicks, showLabels } = this.config;
        const label = this.config.label;

        // Header: label on the left, value on the right
        let header: string | null = null;
        if (label || showValue) {
            const value = showValue ? this.styledValue() : '';
            const valueLen = showValue ? AnsiUtils.visibleLength(this.valueText()) : 0;
            const labelRoom = Math.max(0, width - valueLen - (valueLen ? 1 : 0));
            const labelText = label && labelRoom >= Math.min(3, label.length) ? AnsiUtils.truncate(label, labelRoom, '…') : '';
            const left = labelText ? this.theme.applyTypography(labelText, 'heading') : '';
            const gap = Math.max(valueLen ? 1 : 0, width - AnsiUtils.visibleLength(labelText) - valueLen);
            header = left + ' '.repeat(gap) + value;
        }

        const bar = this.horizontalBar(width);
        const ticks = showTicks ? this.horizontalTicks(width) : null;
        const zoneLabels = showLabels ? this.horizontalZoneLabels(width) : null;

        const lines: string[] = [];
        const extras = [ticks, zoneLabels].filter((l): l is string => l !== null);
        const needed = (header ? 1 : 0) + 1 + extras.length;
        if (header && height >= 2) lines.push(header);
        if (header && height > needed) lines.push('');
        lines.push(bar);
        for (const extra of extras) {
            if (lines.length < height) lines.push(extra);
        }
        if (height === 1) return [bar];
        return lines;
    }

    private horizontalBar(width: number): string {
        const filled = this.fraction() * width;
        const full = Math.floor(filled);
        let partial = Math.round((filled - full) * 8);
        let fullCells = full;
        if (partial === 8) { fullCells++; partial = 0; }
        const fill = resolveColor(this.fillColor());
        const thresholdCol = this.config.threshold
            ? Math.min(width - 1, Math.floor(this.fraction(this.config.threshold.value) * width))
            : -1;

        let out = '';
        for (let x = 0; x < width; x++) {
            if (x === thresholdCol && x >= fullCells) {
                out += colorize('│', this.config.threshold!.color, { bold: true });
            } else if (x < fullCells) {
                out += paint('█', { fg: fill });
            } else if (x === fullCells && partial > 0) {
                out += paint(EIGHTHS_LEFT[partial], { fg: fill });
            } else {
                out += this.track(this.zoneFor(this.valueAt((x + 0.5) / width)).color);
            }
        }
        return out;
    }

    private horizontalTicks(width: number): string | null {
        if (width < 4) return null;
        const sample = Math.max(formatTick(this.config.min).length, formatTick(this.config.max).length);
        const maxTicks = Math.max(2, Math.floor(width / (sample + 3)));
        const ticks = this.tickValues(maxTicks);
        const step = this.tickStep(ticks);
        const labels = ticks.map((v, i) => ({
            col: Math.min(width - 1, Math.floor(this.fraction(v) * width)),
            text: formatTick(v, step),
            align: (i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'center') as 'start' | 'end' | 'center'
        }));
        return labelStyle(placeLabels(width, labels));
    }

    private horizontalZoneLabels(width: number): string | null {
        const zones = this.config.zones.filter((z) => z.label);
        if (zones.length === 0) return null;
        return placeLabels(width, zones.map((z) => ({
            col: Math.round(((this.fraction(z.from) + this.fraction(z.to)) / 2) * (width - 1)),
            text: colorize(z.label!, z.color)
        })));
    }

    // ---- vertical ------------------------------------------------------

    private renderVertical(width: number, height: number): string[] {
        const { showValue, showTicks, showLabels } = this.config;
        const label = this.config.label;
        const reserve = (label ? 1 : 0) + (showValue ? 1 : 0);
        const withHeader = height - reserve >= 2;
        const barH = withHeader ? height - reserve : height;

        // Columns: tick labels, gap, bar, gap, zone labels
        // At most one tick every other row, and never two on neighbouring rows
        // A tick sits on the row whose value span contains it, matching how the fill is drawn
        const tickRowOf = (v: number) => Math.min(barH - 1, Math.floor((1 - this.fraction(v)) * barH));
        const ticks = (showTicks && barH >= 2 ? this.tickValues(Math.max(2, Math.floor((barH - 1) / 2) + 1)) : [])
            .filter((v, i, all) => i === 0 || i === all.length - 1 || Math.abs(tickRowOf(v) - tickRowOf(all[i - 1])) >= 2)
            .filter((v, i, all) => i !== all.length - 2 || Math.abs(tickRowOf(v) - tickRowOf(all[all.length - 1])) >= 2);
        const step = this.tickStep(ticks);
        const tickTexts = ticks.map((v) => formatTick(v, step));
        const tickW = tickTexts.reduce((m, t) => Math.max(m, t.length), 0);
        const zones = showLabels ? this.config.zones.filter((z) => z.label) : [];
        const zoneW = zones.reduce((m, z) => Math.max(m, AnsiUtils.visibleLength(z.label!)), 0);

        let barW = Math.max(2, Math.min(8, Math.round(width / 4)));
        let leftW = tickW ? tickW + 1 : 0;
        let rightW = zoneW ? zoneW + 1 : 0;
        if (leftW + barW + rightW > width) rightW = 0;
        if (leftW + barW > width) leftW = 0;
        barW = Math.max(1, Math.min(barW, width - leftW - rightW));
        const block = leftW + barW + rightW;
        // Center the bar itself; tick labels hang to its left
        const indent = Math.max(0, Math.min(width - block, Math.floor((width - barW) / 2) - leftW));

        const fill = resolveColor(this.fillColor());
        const filled = this.fraction() * barH;
        const full = Math.floor(filled);
        let partial = Math.round((filled - full) * 8);
        let fullRows = full;
        if (partial === 8) { fullRows++; partial = 0; }

        const tickRows = new Map<number, string>();
        ticks.forEach((v, i) => tickRows.set(tickRowOf(v), tickTexts[i]));
        const zoneRows = new Map<number, GaugeZone>();
        for (const z of zones) {
            const mid = (this.fraction(z.from) + this.fraction(z.to)) / 2;
            const row = Math.round((1 - mid) * (barH - 1));
            if (!zoneRows.has(row)) zoneRows.set(row, z);
        }
        const thresholdRow = this.config.threshold
            ? Math.round((1 - this.fraction(this.config.threshold.value)) * (barH - 1))
            : -1;

        // Label and value are centered over the bar, not over the whole block
        const barCenter = indent + leftW + barW / 2;
        const overBar = (text: string, styled: string) => {
            const len = Math.min(width, AnsiUtils.visibleLength(text));
            const start = Math.max(0, Math.min(width - len, Math.round(barCenter - len / 2)));
            return ' '.repeat(start) + (AnsiUtils.visibleLength(text) > width ? AnsiUtils.truncate(styled, width, '…') : styled);
        };

        const lines: string[] = [];
        if (withHeader && label) lines.push(overBar(label, this.styledLabel()));
        for (let row = 0; row < barH; row++) {
            const fromBottom = barH - 1 - row;
            let left = '';
            if (leftW) {
                const tick = tickRows.get(row);
                left = labelStyle(AnsiUtils.padStart(tick ?? '', tickW)) + ' ';
            }
            let cell: string;
            if (fromBottom < fullRows) {
                cell = paint('█'.repeat(barW), { fg: fill });
            } else if (fromBottom === fullRows && partial > 0) {
                cell = paint(EIGHTHS_LOWER[partial].repeat(barW), { fg: fill });
            } else if (row === thresholdRow) {
                cell = colorize('─'.repeat(barW), this.config.threshold!.color, { bold: true });
            } else {
                const zone = this.zoneFor(this.valueAt((fromBottom + 0.5) / barH));
                cell = paint(TRACK.repeat(barW), { fg: resolveColor(zone.color), dim: true });
            }
            let right = '';
            if (rightW) {
                const zone = zoneRows.get(row);
                right = zone ? ' ' + colorize(AnsiUtils.truncate(zone.label!, zoneW), zone.color) : '';
            }
            lines.push(' '.repeat(indent) + left + cell + right);
        }
        if (withHeader && showValue) lines.push(overBar(this.valueText(), this.styledValue()));
        return lines;
    }

    // ---- circular ------------------------------------------------------

    private renderCircular(width: number, height: number): string[] {
        if (width < 6 || height < 3) return this.renderHorizontal(width, height);

        const canvasH = height;
        const canvas = new BrailleCanvas(width, canvasH);
        const sweep = 270;
        const lowest = Math.cos(((360 - sweep) / 2) * Math.PI / 180); // how far the arc ends dip below center
        const radius = Math.max(2, Math.min(width - 0.5, (canvasH * 4 - 1) / (1 + lowest)));
        const cx = width; // dots
        const top = Math.max(0, (canvasH * 4 - radius * (1 + lowest)) / 2);
        const cy = top + radius;
        const thickness = Math.max(2, Math.round(radius * 0.22));
        const f = this.fraction();

        const fillName = this.fillColor();
        // Per cell: count filled and track dots, remember the track zone
        const filledBits = new Map<number, number[]>();
        const trackBits = new Map<number, { dots: number[]; t: number }>();
        for (let y = 0; y < canvas.dotHeight; y++) {
            for (let x = 0; x < canvas.dotWidth; x++) {
                const dx = x + 0.5 - cx;
                const dy = y + 0.5 - cy;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d > radius || d <= radius - thickness) continue;
                const angle = Math.atan2(dx, -dy) * 180 / Math.PI; // 0 at top, clockwise
                if (Math.abs(angle) > sweep / 2) continue;
                const t = (angle + sweep / 2) / sweep;
                const idx = Math.floor(y / 4) * width + Math.floor(x / 2);
                if (t <= f && f > 0) {
                    const list = filledBits.get(idx) ?? [];
                    list.push(x, y);
                    filledBits.set(idx, list);
                } else {
                    const entry = trackBits.get(idx) ?? { dots: [], t };
                    entry.dots.push(x, y);
                    trackBits.set(idx, entry);
                }
            }
        }

        const fillCanvas = new BrailleCanvas(width, canvasH);
        const trackCanvas = new BrailleCanvas(width, canvasH);
        for (const dots of filledBits.values()) {
            for (let i = 0; i < dots.length; i += 2) fillCanvas.set(dots[i], dots[i + 1]);
        }
        for (const [idx, entry] of trackBits) {
            // A cell has one color: where fill and track share a cell, draw all its dots as fill
            const target = filledBits.has(idx) ? fillCanvas : trackCanvas;
            for (let i = 0; i < entry.dots.length; i += 2) target.set(entry.dots[i], entry.dots[i + 1]);
        }

        const fill = resolveColor(fillName);
        const grid: string[][] = [];
        for (let row = 0; row < canvasH; row++) {
            const cells: string[] = [];
            for (let col = 0; col < width; col++) {
                const filled = fillCanvas.cell(col, row);
                if (filled) {
                    cells.push(paint(filled.char, { fg: fill }));
                    continue;
                }
                const tracked = trackCanvas.cell(col, row);
                if (tracked) {
                    const entry = trackBits.get(row * width + col)!;
                    const zone = this.zoneFor(this.valueAt(entry.t));
                    cells.push(paint(tracked.char, { fg: resolveColor(zone.color), dim: true }));
                    continue;
                }
                cells.push(' ');
            }
            grid.push(cells);
        }

        // Value in the middle, label in the gap at the bottom
        const centerRow = Math.min(canvasH - 1, Math.max(0, Math.floor(cy / 4)));
        const write = (row: number, text: string, styled: string) => {
            if (row < 0 || row >= canvasH) return;
            const len = AnsiUtils.visibleLength(text);
            const shownLen = Math.min(len, width);
            const shown = len > width ? AnsiUtils.truncate(styled, width, '…') : styled;
            const start = Math.max(0, Math.floor((width - shownLen) / 2));
            grid[row].splice(start, shownLen, shown, ...new Array(shownLen - 1).fill(''));
        };
        if (this.config.showValue) write(centerRow, this.valueText(), this.styledValue());
        if (this.config.label) {
            const arcEndRow = Math.min(canvasH - 1, Math.floor((cy + radius * lowest - 1) / 4));
            const labelRow = this.config.showValue && arcEndRow <= centerRow + 1 ? centerRow + 1 : arcEndRow;
            write(labelRow, this.config.label, this.styledLabel());
        }
        if (this.config.showTicks) {
            const bottom = canvasH - 1;
            const minText = formatTick(this.config.min);
            const maxText = formatTick(this.config.max);
            const endDx = Math.round((radius - thickness / 2) * Math.sin((sweep / 2) * Math.PI / 180) / 2);
            const leftCol = Math.floor(cx / 2) - endDx;
            const rightCol = Math.floor(cx / 2) + endDx;
            const rowCells = grid[bottom];
            const free = (start: number, len: number) => start >= 0 && start + len <= width &&
                rowCells.slice(start, start + len).every((c) => c === ' ');
            const lStart = leftCol - Math.floor(minText.length / 2);
            const rStart = rightCol - Math.floor((maxText.length - 1) / 2);
            if (lStart + minText.length < rStart && free(lStart, minText.length) && free(rStart, maxText.length)) {
                rowCells.splice(lStart, minText.length, labelStyle(minText), ...new Array(minText.length - 1).fill(''));
                rowCells.splice(rStart, maxText.length, labelStyle(maxText), ...new Array(maxText.length - 1).fill(''));
            }
        }
        return grid.map((cells) => cells.join(''));
    }
}

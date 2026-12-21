import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import {
    compactAnsi, BrailleCanvas, SERIES_PALETTE, axisStyle, colorize, formatTick, labelStyle, niceTicks, paint, resolveColor
} from './chart-utils';

export interface StreamDataPoint {
    timestamp: number;
    value: number;
    label?: string;
}

export interface StreamConfig {
    bufferSize?: number;
    updateInterval?: number;
    autoScroll?: boolean;
    showGrid?: boolean;
    showYAxis?: boolean;
    showTimeAxis?: boolean;
    timeWindow?: number;
    minValue?: number;
    maxValue?: number;
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    fillArea?: boolean;
    showStats?: boolean;
    smooth?: boolean;
    onData?: (point: StreamDataPoint) => void;
}

export type StreamOptions = StreamConfig;

export interface StreamStats {
    current: number;
    average: number;
    min: number;
    max: number;
    count: number;
}

/**
 * A live line chart of the most recent values. New values enter on the right.
 * Keys: Ctrl+F fill area, Ctrl+P smoothing, Ctrl+S pause/resume scrolling
 * (paused shows the whole buffer), Ctrl+C clear.
 */
export class StreamingChart extends BaseComponent {
    private buffer: StreamDataPoint[] = [];
    private config: Required<Omit<StreamConfig, 'minValue' | 'maxValue' | 'onData'>> & { minValue?: number; maxValue?: number };
    private theme: ThemeManager;
    private lastUpdate = 0;
    private updateTimer: ReturnType<typeof setInterval> | null = null;
    private stats: StreamStats = { current: 0, average: 0, min: 0, max: 0, count: 0 };
    private onDataCallback?: (point: StreamDataPoint) => void;

    constructor(id: string, options?: StreamOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: StreamConfig, onData?: (point: StreamDataPoint) => void);
    constructor(
        id: string,
        optionsOrPosition?: StreamOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | StreamConfig,
        onData?: (point: StreamDataPoint) => void
    ) {
        const { position, size, options: config } = resolveComponentArgs<StreamOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 56, height: 14 }
        );
        super(id, position, size);
        this.config = {
            bufferSize: config.bufferSize ?? 100,
            updateInterval: config.updateInterval ?? 1000,
            autoScroll: config.autoScroll ?? true,
            showGrid: config.showGrid ?? true,
            showYAxis: config.showYAxis ?? true,
            showTimeAxis: config.showTimeAxis ?? true,
            timeWindow: config.timeWindow ?? 60000,
            minValue: config.minValue,
            maxValue: config.maxValue,
            lineStyle: config.lineStyle ?? 'solid',
            fillArea: config.fillArea ?? false,
            showStats: config.showStats ?? true,
            smooth: config.smooth ?? false
        };
        this.theme = ThemeManager.getInstance();
        this.onDataCallback = onData ?? config.onData;
        this.startStreaming();
    }

    addDataPoint(value: number, label?: string): void {
        if (!Number.isFinite(value)) return;
        const point: StreamDataPoint = {
            timestamp: Date.now(),
            value,
            label
        };

        this.buffer.push(point);
        this.trimBuffer();
        this.updateStats();
        this.markDirty();

        if (this.onDataCallback) {
            this.onDataCallback(point);
        }
    }

    /** Drop points older than `timeWindow` and keep at most `bufferSize` points. */
    private trimBuffer(): void {
        if (this.config.timeWindow > 0) {
            const cutoff = Date.now() - this.config.timeWindow;
            if (this.buffer.length && this.buffer[0].timestamp <= cutoff) {
                this.buffer = this.buffer.filter(p => p.timestamp > cutoff);
            }
        }
        if (this.config.bufferSize > 0 && this.buffer.length > this.config.bufferSize) {
            this.buffer = this.buffer.slice(-this.config.bufferSize);
        }
    }

    setConfig(updates: Partial<StreamConfig>): void {
        const intervalChanged = updates.updateInterval !== undefined && updates.updateInterval !== this.config.updateInterval;
        Object.assign(this.config, updates);
        this.trimBuffer();
        this.updateStats();
        if (intervalChanged) this.startStreaming();
        this.markDirty();
    }

    clearBuffer(): void {
        this.buffer = [];
        this.stats = { current: 0, average: 0, min: 0, max: 0, count: 0 };
        this.markDirty();
    }

    getStats(): StreamStats {
        return { ...this.stats };
    }

    getLatestValue(): number | null {
        return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1].value : null;
    }

    private updateStats(): void {
        if (this.buffer.length === 0) {
            this.stats = { current: 0, average: 0, min: 0, max: 0, count: 0 };
            return;
        }

        let sum = 0;
        let min = Infinity;
        let max = -Infinity;
        for (const point of this.buffer) {
            sum += point.value;
            min = Math.min(min, point.value);
            max = Math.max(max, point.value);
        }
        this.stats = {
            current: this.buffer[this.buffer.length - 1].value,
            average: sum / this.buffer.length,
            min,
            max,
            count: this.buffer.length
        };
    }

    private startStreaming(): void {
        if (this.updateTimer) {
            clearInterval(this.updateTimer);
        }
        this.updateTimer = setInterval(() => {
            this.lastUpdate = Date.now();
            // Points age out of the time window even when no new data arrives
            const before = this.buffer.length;
            this.trimBuffer();
            if (this.buffer.length !== before) this.updateStats();
            this.markDirty();
        }, Math.min(2_147_483_647, Math.max(16, this.config.updateInterval)));
        // A redraw tick must not keep the process alive on its own
        (this.updateTimer as { unref?: () => void }).unref?.();
    }

    handleInput(input: InputEvent): boolean {
        if (input.type !== 'key' || !input.ctrl) return false;
        switch (input.key) {
            case 'c':
            case 'C':
                this.clearBuffer();
                return true;
            case 's':
            case 'S':
                this.config.autoScroll = !this.config.autoScroll;
                this.markDirty();
                return true;
            case 'f':
            case 'F':
                this.config.fillArea = !this.config.fillArea;
                this.markDirty();
                return true;
            case 'p':
            case 'P':
                this.config.smooth = !this.config.smooth;
                this.markDirty();
                return true;
        }
        return false;
    }

    // ---- rendering -----------------------------------------------------

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        this.markClean();
        if (width === 0 || height === 0) return fitFrame([], width, height);

        if (this.buffer.length === 0) {
            const msg = 'No data available';
            const lines = new Array(height).fill('');
            const text = AnsiUtils.truncate(msg, width, '…');
            lines[Math.floor((height - 1) / 2)] = ' '.repeat(Math.max(0, Math.floor((width - text.length) / 2))) + colorize(text, 'muted');
            return fitFrame(lines.map(compactAnsi), width, height);
        }

        const showStats = this.config.showStats && height >= 4;
        const showTime = this.config.showTimeAxis && height - (showStats ? 1 : 0) >= 5;
        const plotH = Math.max(1, height - (showStats ? 1 : 0) - (showTime ? 2 : 0));

        // Value range
        const lo = this.config.minValue ?? this.stats.min;
        const hi = this.config.maxValue ?? this.stats.max;
        // Fit the axis to the data (plus a little headroom) so the line uses the full height
        const fixed = this.config.minValue !== undefined && this.config.maxValue !== undefined;
        const pad = fixed ? 0 : (hi - lo || Math.abs(hi) || 1) * 0.05;
        const yTicks = niceTicks(lo - (this.config.minValue === undefined ? pad : 0),
            hi + (this.config.maxValue === undefined ? pad : 0), Math.max(2, Math.floor((plotH - 1) / 3) + 1), false);
        const showYAxis = this.config.showYAxis && width >= 14;
        const yLabelW = showYAxis ? yTicks.values.reduce((m, v) => Math.max(m, formatTick(v, yTicks.step).length), 1) : 0;
        const plotX = showYAxis ? yLabelW + 2 : 0;
        const plotW = Math.max(1, width - plotX);

        const lines: string[] = [];
        if (showStats) lines.push(this.renderStats(width));

        const { values, span } = this.visibleValues(plotW * 2);
        const cells = this.plotCells(values, plotW, plotH, yTicks.min, yTicks.max);

        const rowOf = (v: number) => Math.round(((yTicks.max - v) / (yTicks.max - yTicks.min || 1)) * (plotH - 1));
        const tickRows = new Map<number, string>();
        for (const v of yTicks.values) {
            const row = rowOf(v);
            if (row >= 0 && row < plotH && !tickRows.has(row)) tickRows.set(row, formatTick(v, yTicks.step));
        }
        if (this.config.showGrid) {
            for (const row of tickRows.keys()) {
                for (let c = 1; c < plotW; c += 2) if (cells[row][c] === ' ') cells[row][c] = axisStyle('·');
            }
        }

        for (let r = 0; r < plotH; r++) {
            let prefix = '';
            if (showYAxis) {
                const tick = tickRows.get(r);
                prefix = labelStyle(AnsiUtils.padStart(tick ?? '', yLabelW)) + ' ' + axisStyle(tick !== undefined ? '┤' : '│');
            }
            lines.push(prefix + cells[r].join(''));
        }

        if (showTime) {
            const corner = showYAxis ? ' '.repeat(yLabelW + 1) + axisStyle('└') : '';
            lines.push(corner + axisStyle('─'.repeat(plotW)));
            const left = span >= 1000 ? '-' + this.formatDuration(span) : values.length > 1 ? `${values.length} pts` : '';
            const right = 'now';
            const room = plotW - left.length - right.length;
            lines.push(' '.repeat(plotX) + labelStyle(room >= 1 ? left + ' '.repeat(room) + right : right.padStart(plotW)));
        }

        return fitFrame(lines.map(compactAnsi), width, height);
    }

    /** Values to draw (at most `maxCount`) and the time they span. */
    private visibleValues(maxCount: number): { values: number[]; span: number } {
        let points = this.buffer;
        let values: number[];
        if (points.length > maxCount && this.config.autoScroll) {
            points = points.slice(-maxCount);
            values = points.map((p) => p.value);
        } else if (points.length > maxCount) {
            // Paused: compress the whole buffer into the width (bucket averages)
            values = [];
            for (let i = 0; i < maxCount; i++) {
                const from = Math.floor((i * points.length) / maxCount);
                const to = Math.max(from + 1, Math.floor(((i + 1) * points.length) / maxCount));
                let sum = 0;
                for (let k = from; k < to; k++) sum += points[k].value;
                values.push(sum / (to - from));
            }
        } else {
            values = points.map((p) => p.value);
        }
        if (this.config.smooth && values.length > 2) {
            values = values.map((v, i) => {
                const a = values[Math.max(0, i - 1)], b = values[Math.min(values.length - 1, i + 1)];
                return (a + 2 * v + b) / 4;
            });
        }
        const span = points.length > 1 ? points[points.length - 1].timestamp - points[0].timestamp : 0;
        return { values, span };
    }

    private plotCells(values: number[], plotW: number, plotH: number, yMin: number, yMax: number): string[][] {
        const cells: string[][] = Array.from({ length: plotH }, () => new Array(plotW).fill(' '));
        const canvas = new BrailleCanvas(plotW, plotH);
        const dotsW = plotW * 2;
        const dotsH = plotH * 4;
        const range = yMax - yMin || 1;
        const dotY = (v: number) => Math.max(0, Math.min(dotsH - 1, ((yMax - v) / range) * (dotsH - 1)));
        // Newest value at the right edge; with fewer values than dots, spread them over the width
        const n = values.length;
        const dotX = (i: number) => (n <= 1 ? dotsW - 1 : (i / (n - 1)) * (dotsW - 1));

        const skip = this.config.lineStyle === 'dashed'
            ? (x: number) => Math.floor(x / 3) % 2 === 1
            : this.config.lineStyle === 'dotted'
                ? (x: number) => x % 2 === 1
                : undefined;

        if (this.config.fillArea && n > 1) {
            for (let x = 0; x < dotsW; x++) {
                const t = (x / (dotsW - 1)) * (n - 1);
                const i = Math.min(n - 2, Math.floor(t));
                const v = values[i] + (values[i + 1] - values[i]) * (t - i);
                for (let y = Math.ceil(dotY(v)) + 1; y < dotsH; y += 1) {
                    if ((x + y) % 2 === 0) canvas.set(x, y, 'fill');
                }
            }
        }
        for (let i = 0; i < n; i++) {
            const x = dotX(i), y = dotY(values[i]);
            if (i === 0) canvas.set(x, y, 'line');
            else canvas.line(dotX(i - 1), dotY(values[i - 1]), x, y, 'line', skip);
        }

        const lineColor = resolveColor(SERIES_PALETTE[0]);
        for (let r = 0; r < plotH; r++) {
            for (let c = 0; c < plotW; c++) {
                const cell = canvas.cell(c, r);
                if (!cell) continue;
                cells[r][c] = paint(cell.char, { fg: lineColor, dim: cell.color === 'fill' });
            }
        }
        return cells;
    }

    /** One line of stats; lower-priority items are dropped when they don't fit. */
    private renderStats(width: number): string {
        const fmt = (v: number) => formatTick(Math.round(v * 100) / 100, 0.01);
        const items: { text: string; styled: string }[] = [
            { text: `now ${fmt(this.stats.current)}`, styled: labelStyle('now ') + paint(fmt(this.stats.current), { fg: resolveColor(SERIES_PALETTE[0]), bold: true }) },
            { text: `avg ${fmt(this.stats.average)}`, styled: labelStyle('avg ') + fmt(this.stats.average) },
            { text: `min ${fmt(this.stats.min)}`, styled: labelStyle('min ') + fmt(this.stats.min) },
            { text: `max ${fmt(this.stats.max)}`, styled: labelStyle('max ') + fmt(this.stats.max) }
        ];
        const right: { text: string; styled: string }[] = [];
        if (!this.config.autoScroll) right.push({ text: 'paused', styled: colorize('paused', 'warning') });
        right.push({ text: `${this.buffer.length}/${this.config.bufferSize}`, styled: labelStyle(`${this.buffer.length}/${this.config.bufferSize}`) });

        let left = '';
        let leftW = 0;
        for (const item of items) {
            const add = (leftW ? 2 : 0) + item.text.length;
            if (leftW + add > width) break;
            left += (leftW ? '  ' : '') + item.styled;
            leftW += add;
        }
        let rightStyled = '';
        let rightW = 0;
        for (const item of right) {
            const add = (rightW ? 2 : 0) + item.text.length;
            if (leftW + 2 + rightW + add > width) break;
            rightStyled += (rightW ? '  ' : '') + item.styled;
            rightW += add;
        }
        return rightW ? left + ' '.repeat(width - leftW - rightW) + rightStyled : left;
    }

    private formatDuration(ms: number): string {
        const s = Math.round(ms / 1000);
        if (s < 60) return `${s}s`;
        const m = Math.floor(s / 60);
        return s % 60 ? `${m}m${s % 60}s` : `${m}m`;
    }

    protected onDestroy(): void {
        if (this.updateTimer) {
            clearInterval(this.updateTimer);
            this.updateTimer = null;
        }
    }
}

import { BaseComponent } from './base-component';
import type { Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { ThemeManager, type ColorScheme } from './theme';

export type SpinnerStyle = 'dots' | 'line' | 'arc' | 'bounce' | 'arrow' | 'box';
export type SpinnerStatus = 'idle' | 'spinning' | 'success' | 'error' | 'warning';

export interface SpinnerOptions {
    label?: string;
    style?: SpinnerStyle;
    frames?: string[];
    interval?: number;
    color?: keyof ColorScheme | number;
    showElapsed?: boolean;
    autoStart?: boolean;
    onTick?: () => void;
}

export const SPINNER_FRAMES: Record<SpinnerStyle, string[]> = {
    dots: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
    line: ['-', '\\', '|', '/'],
    arc: ['◜', '◠', '◝', '◞', '◡', '◟'],
    bounce: ['⠁', '⠂', '⠄', '⡀', '⢀', '⠠', '⠐', '⠈'],
    arrow: ['←', '↖', '↑', '↗', '→', '↘', '↓', '↙'],
    box: ['◰', '◳', '◲', '◱']
};

export function formatElapsed(ms: number): string {
    const safe = Math.max(0, ms);
    if (safe < 1000) return `${Math.round(safe)}ms`;
    if (safe < 60_000) return `${(safe / 1000).toFixed(1)}s`;
    const mins = Math.floor(safe / 60_000);
    const secs = Math.floor((safe % 60_000) / 1000);
    return `${mins}m${secs.toString().padStart(2, '0')}s`;
}

/**
 * Compact animated spinner with status states (`idle`, `spinning`, `success`, `error`, `warning`).
 */
export class Spinner extends BaseComponent {
    private label: string;
    private style: SpinnerStyle;
    private customFrames?: string[];
    private interval: number;
    private color: keyof ColorScheme | number;
    private showElapsed: boolean;
    private onTick?: () => void;
    private status: SpinnerStatus = 'idle';
    private frameIndex = 0;
    private timer: ReturnType<typeof setInterval> | null = null;
    private startedAt: number | null = null;
    private finishedAt: number | null = null;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: SpinnerOptions = {},
        position: Position = { x: 0, y: 0 },
        size?: Size
    ) {
        const label = options.label ?? '';
        super(id, position, size ?? { width: Math.max(20, AnsiUtils.visibleLength(label) + 4), height: 1 });
        this.label = label;
        this.style = options.style ?? 'dots';
        this.customFrames = options.frames;
        this.interval = Math.max(16, options.interval ?? 80);
        this.color = options.color ?? 'primary';
        this.showElapsed = options.showElapsed ?? false;
        this.onTick = options.onTick;
        this.focusable = false;
        this.theme = ThemeManager.getInstance();
        if (options.autoStart) {
            this.start();
        }
    }

    start(label?: string): void {
        if (label !== undefined) this.label = label;
        if (this.status !== 'spinning') {
            this.startedAt = Date.now();
            this.finishedAt = null;
        }
        this.status = 'spinning';
        if (!this.timer) {
            this.timer = setInterval(() => this.tick(), this.interval);
            if (typeof this.timer.unref === 'function') this.timer.unref();
        }
        this.markDirty();
    }

    stop(): void {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        if (this.status === 'spinning') {
            this.finishedAt = Date.now();
            this.status = 'idle';
        }
        this.markDirty();
    }

    tick(): void {
        const frames = this.getFrames();
        this.frameIndex = (this.frameIndex + 1) % frames.length;
        this.markDirty();
        this.onTick?.();
    }

    succeed(label?: string): void {
        this.finish('success', label);
    }

    fail(label?: string): void {
        this.finish('error', label);
    }

    warn(label?: string): void {
        this.finish('warning', label);
    }

    reset(label?: string): void {
        this.stop();
        this.status = 'idle';
        this.frameIndex = 0;
        this.startedAt = null;
        this.finishedAt = null;
        if (label !== undefined) this.label = label;
        this.markDirty();
    }

    private finish(status: SpinnerStatus, label?: string): void {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        if (label !== undefined) this.label = label;
        this.status = status;
        if (this.startedAt !== null) this.finishedAt = Date.now();
        this.markDirty();
    }

    setLabel(label: string): void {
        this.label = label;
        this.markDirty();
    }

    getLabel(): string {
        return this.label;
    }

    getStatus(): SpinnerStatus {
        return this.status;
    }

    isSpinning(): boolean {
        return this.status === 'spinning';
    }

    getElapsedMs(): number {
        if (this.startedAt === null) return 0;
        const end = this.finishedAt ?? Date.now();
        return Math.max(0, end - this.startedAt);
    }

    protected override onDestroy(): void {
        this.stop();
    }

    private getFrames(): string[] {
        if (this.customFrames && this.customFrames.length > 0) return this.customFrames;
        if (!this.theme.isUnicodeSupported()) return SPINNER_FRAMES.line;
        return SPINNER_FRAMES[this.style] ?? SPINNER_FRAMES.dots;
    }

    private getGlyph(): { text: string; colorKey: keyof ColorScheme | number } {
        const unicode = this.theme.isUnicodeSupported();
        switch (this.status) {
            case 'spinning': {
                const frames = this.getFrames();
                return { text: frames[this.frameIndex % frames.length], colorKey: this.color };
            }
            case 'success':
                return { text: unicode ? '✓' : '[ok]', colorKey: 'success' };
            case 'error':
                return { text: unicode ? '✗' : '[x]', colorKey: 'error' };
            case 'warning':
                return { text: unicode ? '⚠' : '[!]', colorKey: 'warning' };
            default:
                return { text: unicode ? '○' : 'o', colorKey: 'muted' };
        }
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const glyph = this.getGlyph();
        const caps = this.theme.getColorCapabilities();
        const colors = this.theme.getCurrentTheme().colors;
        const fg = typeof glyph.colorKey === 'number' ? glyph.colorKey : colors[glyph.colorKey];
        const styledGlyph = caps > 0
            ? AnsiUtils.setForegroundColor(fg) + glyph.text + AnsiUtils.reset()
            : glyph.text;

        const elapsed = this.showElapsed && this.startedAt !== null
            ? ` ${formatElapsed(this.getElapsedMs())}`
            : '';
        const styledElapsed = elapsed
            ? (caps > 0 ? AnsiUtils.dim() + elapsed + AnsiUtils.reset() : elapsed)
            : '';

        const glyphWidth = AnsiUtils.visibleLength(glyph.text);
        const elapsedWidth = AnsiUtils.visibleLength(elapsed);
        const maxLabelWidth = Math.max(0, width - glyphWidth - (this.label ? 1 : 0) - elapsedWidth);
        const label = this.label ? ' ' + AnsiUtils.truncate(this.label, maxLabelWidth, '…') : '';

        this.markClean();
        return fitFrame([styledGlyph + label + styledElapsed], width, height);
    }
}

import { BaseComponent } from './base-component';
import { type Size, type Position } from './types';

/**
 * Progress bar component options
 */
export interface ProgressOptions {
    title?: string;
    total?: number;
    value?: number;
    showPercentage?: boolean;
    showValue?: boolean;
    barChar?: string;
    emptyChar?: string;
    bracketChars?: [string, string];
    color?: number;
    height?: number;
}

/**
 * Progress bar component
 */
export class Progress extends BaseComponent {
    private options: Required<ProgressOptions>;
    private _value: number;
    private _total: number;
    private _failed = false;
    private _destroyed = false;
    private spinnerInterval?: ReturnType<typeof setInterval>;

    constructor(id: string, options: ProgressOptions = {}) {
        super(id);

        this.options = {
            title: options.title || '',
            total: options.total || 100,
            value: options.value || 0,
            showPercentage: options.showPercentage !== false,
            showValue: options.showValue !== false,
            barChar: options.barChar || '█',
            emptyChar: options.emptyChar || '░',
            bracketChars: options.bracketChars || ['[', ']'],
            color: options.color || 36, // Cyan
            height: options.height || 1
        };

        this._value = this.options.value;
        this._total = this.options.total;
        this.size = this.getDefaultSize();
    }

    /**
     * Width of the bar in cells (the component width).
     */
    get width(): number {
        return this.size.width;
    }

    /**
     * Whether the progress bar has been destroyed.
     */
    get isDestroyed(): boolean {
        return this._destroyed;
    }

    /**
     * Get current value
     */
    get value(): number {
        return this._value;
    }

    /**
     * Get total value
     */
    get total(): number {
        return this._total;
    }

    /**
     * Get percentage
     */
    get percentage(): number {
        return this._total > 0 ? (this._value / this._total) * 100 : 0;
    }

    /**
     * Set progress value
     */
    setValue(value: number): void {
        this._value = Math.max(0, Math.min(value, this._total));
        this.markDirty();
    }

    /**
     * Set total value
     */
    setTotal(total: number): void {
        this._total = Math.max(1, total);
        this._value = Math.min(this._value, this._total);
        this.markDirty();
    }

    /**
     * Increment progress
     */
    increment(amount: number = 1): void {
        this.setValue(this._value + amount);
    }

    /**
     * Decrement progress
     */
    decrement(amount: number = 1): void {
        this.setValue(this._value - amount);
    }

    /**
     * Set progress to complete
     */
    complete(): void {
        this.setValue(this._total);
    }

    /**
     * Reset progress
     */
    reset(): void {
        this._failed = false;
        this.setValue(0);
    }

    /**
     * Mark progress as failed
     */
    fail(): void {
        this._failed = true;
        this.markDirty();
    }

    /**
     * Check if progress has failed
     */
    isFailed(): boolean {
        return this._failed;
    }

    /**
     * Check if progress is complete
     */
    isComplete(): boolean {
        return this._value >= this._total;
    }

    /**
     * Check if progress is started
     */
    isStarted(): boolean {
        return this._value > 0;
    }

    render(): string {
        const { title, showPercentage, showValue, barChar, emptyChar, bracketChars, color } = this.options;
        const percentage = this.percentage;
        const filledLength = Math.round((percentage / 100) * this.width);

        // Build progress bar
        const filledBar = barChar.repeat(filledLength);
        const emptyBar = emptyChar.repeat(this.width - filledLength);
        const progressBar = `${bracketChars[0]}${filledBar}${emptyBar}${bracketChars[1]}`;

        // Apply color to progress bar
        const coloredBar = `\x1b[${color}m${progressBar}\x1b[0m`;

        let output = '';

        // Add title if provided
        if (title) {
            output += `${title}\n`;
        }

        // Add progress bar
        output += coloredBar;

        // Add additional info
        const info: string[] = [];

        if (showPercentage) {
            info.push(`${percentage.toFixed(1)}%`);
        }

        if (showValue) {
            info.push(`${this._value}/${this._total}`);
        }

        if (info.length > 0) {
            output += ` ${info.join(' ')}`;
        }

        // Add status
        if (this._failed) {
            output += ' ✗';
        } else if (this.isComplete()) {
            output += ' ✓';
        }

        return output;
    }

    protected getDefaultSize(): Size {
        return {
            width: 40,
            height: this.options.height + (this.options.title ? 1 : 0)
        };
    }

    /**
     * Animate progress to a target value
     */
    async animateTo(targetValue: number, duration: number = 1000): Promise<void> {
        const startValue = this._value;
        const difference = targetValue - startValue;
        const steps = 30;
        const stepDuration = duration / steps;

        for (let i = 1; i <= steps; i++) {
            const progress = i / steps;
            const easedProgress = this.easeInOutQuad(progress);
            const newValue = startValue + (difference * easedProgress);

            this.setValue(newValue);

            // Wait for next frame
            await new Promise(resolve => setTimeout(resolve, stepDuration));
        }

        this.setValue(targetValue);
    }

    /**
     * Easing function for smooth animation
     */
    private easeInOutQuad(t: number): number {
        return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }

    /**
     * Create an indeterminate progress bar
     */
    static indeterminate(id: string, options: Omit<ProgressOptions, 'value'> = {}): Progress {
        const progress = new Progress(id, { ...options, value: 0 });

        let offset = 0;
        const animate = () => {
            if (!progress.isDestroyed) {
                // Simulate indeterminate animation
                const displayValue = ((offset + progress.width * 2) % (progress.width * 3)) / progress.width * progress.total;
                progress.setValue(displayValue);
                offset++;
                setTimeout(animate, 100);
            }
        };

        animate();

        return progress;
    }

    /**
     * Create a spinner progress bar
     */
    static spinner(id: string, options: Omit<ProgressOptions, 'barChar' | 'emptyChar'> = {}): Progress {
        const spinnerChars = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
        let charIndex = 0;

        const progress = new Progress(id, {
            ...options,
            barChar: spinnerChars[0],
            value: 0
        });

        const interval = setInterval(() => {
            if (!progress.isDestroyed) {
                charIndex = (charIndex + 1) % spinnerChars.length;
                progress.options.barChar = spinnerChars[charIndex];
                progress.markDirty();
            } else {
                clearInterval(interval);
            }
        }, 100);

        // Store interval for cleanup
        progress.spinnerInterval = interval;

        return progress;
    }

    /**
     * Dispose of the progress bar
     */
    dispose(): void {
        this.destroy();
    }

    protected override onDestroy(): void {
        // Clear spinner interval if exists
        if (this.spinnerInterval) {
            clearInterval(this.spinnerInterval);
            this.spinnerInterval = undefined;
        }
        this._destroyed = true;
    }
}
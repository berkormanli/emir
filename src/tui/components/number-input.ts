import { BaseComponent } from '../base-component';
import { InputEvent, Position, Size, ValidationState } from '../types';
import { ThemeManager } from '../theme';
import { AnsiUtils } from '../ansi-utils';

/** Small ANSI styling helpers. */
const ansi = {
    dim: (text: string): string => AnsiUtils.dim() + text + AnsiUtils.reset(),
    italic: (text: string): string => AnsiUtils.italic() + text + AnsiUtils.reset(),
    color: (text: string, color: number): string => AnsiUtils.colorText(text, color)
};

export interface NumberInputOptions {
    min?: number;
    max?: number;
    step?: number;
    defaultValue?: number;
    precision?: number;
    format?: (value: number) => string;
    parse?: (text: string) => number;
    validator?: (value: number) => ValidationState;
    disabled?: boolean;
    readonly?: boolean;
}

export class NumberInput extends BaseComponent {
    private options: Required<NumberInputOptions>;
    private value: number;
    private text: string;
    private readonly ansi = ansi;

    constructor(id: string, options: NumberInputOptions = {}) {
        super(id);

        this.options = {
            min: options.min ?? Number.NEGATIVE_INFINITY,
            max: options.max ?? Number.POSITIVE_INFINITY,
            step: options.step ?? 1,
            defaultValue: options.defaultValue ?? 0,
            precision: options.precision ?? 0,
            format: options.format ?? ((v) => v.toFixed(this.options.precision)),
            parse: options.parse ?? ((t) => {
                const parsed = parseFloat(t);
                return isNaN(parsed) ? this.value : parsed;
            }),
            validator: options.validator ?? (() => ({ valid: true, errors: [], warnings: [] })),
            disabled: options.disabled ?? false,
            readonly: options.readonly ?? false
        };

        this.value = this.clampValue(this.options.defaultValue);
        this.text = this.options.format(this.value);
        this.size = this.getDefaultSize();
    }

    private get hasFocus(): boolean {
        return this.state.focused;
    }

    getValue(): number {
        return this.value;
    }

    setValue(value: number): void {
        if (this.options.readonly || this.options.disabled) return;

        this.value = this.clampValue(value);
        this.text = this.options.format(this.value);
        this.markDirty();
    }

    getText(): string {
        return this.text;
    }

    setText(text: string): void {
        if (this.options.readonly || this.options.disabled) return;

        this.text = text;
        const parsedValue = this.options.parse(text);
        if (!isNaN(parsedValue)) {
            this.value = this.clampValue(parsedValue);
        }
        this.markDirty();
    }

    increase(amount?: number): void {
        this.setValue(this.value + (amount ?? this.options.step));
    }

    decrease(amount?: number): void {
        this.setValue(this.value - (amount ?? this.options.step));
    }

    private clampValue(value: number): number {
        return Math.max(this.options.min, Math.min(this.options.max, value));
    }

    render(): string {
        const theme = ThemeManager.getInstance().getCurrentTheme();

        let content = this.text;

        // Apply validation styling
        const validation = this.options.validator(this.value);
        if (!validation.valid) {
            content = this.ansi.color(content, theme.colors.error);
            const message = validation.errors[0];
            if (message) {
                content += ` ${this.ansi.dim(`(${message})`)}`;
            }
        }

        // Show placeholder for empty text
        if (!content && this.value === 0) {
            content = this.ansi.dim(this.options.format(0));
        }

        // Apply disabled/readonly styling
        if (this.options.disabled) {
            content = this.ansi.dim(content);
        } else if (this.options.readonly) {
            content = this.ansi.italic(content);
        }

        // Add focus indicator
        if (this.hasFocus) {
            content = `[${content}]`;
        }

        return content;
    }

    protected getDefaultSize(): Size {
        const sampleText = this.options.format(Math.max(
            Math.abs(this.options.min),
            Math.abs(this.options.max),
            this.options.defaultValue
        ));
        return {
            width: Math.max(10, sampleText.length + 2),
            height: 1
        };
    }

    handleInput(event: InputEvent): boolean {
        if (this.options.readonly || this.options.disabled) {
            return false;
        }

        if (event.type !== 'key' || !event.key) {
            return false;
        }

        switch (event.key) {
            case 'up':
            case 'pageup':
                this.increase(event.shift ? this.options.step * 10 : this.options.step);
                return true;
            case 'down':
            case 'pagedown':
                this.decrease(event.shift ? this.options.step * 10 : this.options.step);
                return true;
            case 'home':
                this.setValue(this.options.min);
                return true;
            case 'end':
                this.setValue(this.options.max);
                return true;
            case 'backspace':
            case 'delete':
                this.setValue(0);
                this.text = '';
                return true;
        }

        // Typed characters: digits, decimal point and minus sign
        const char = event.key;
        if (!event.ctrl && !event.alt && /^[\d.\-]$/.test(char)) {
            const newText = this.text + char;
            if (/^-?\d*\.?\d*$/.test(newText)) {
                this.setText(newText);
                return true;
            }
        }

        return false;
    }
}
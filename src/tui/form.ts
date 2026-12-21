import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size, ValidationState } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { ThemeManager } from './theme';
import { getMouseEvent } from './input-manager';

/**
 * Form field types
 */
export type FieldType = 'text' | 'number' | 'password' | 'email' | 'select' | 'checkbox';

/**
 * Form field validation rule
 */
export interface ValidationRule {
    validate: (value: any) => boolean;
    message: string;
}

/**
 * Base form field interface
 */
export interface FormField {
    name: string;
    label: string;
    type: FieldType;
    value: any;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
    validation?: ValidationRule[];
    error?: string;
    focused?: boolean;
    
    // Methods
    setValue(value: any): void;
    getValue(): any;
    validate(): ValidationState;
    handleInput(input: InputEvent): boolean;
    render(width: number, focused: boolean): string;
    focus(): void;
    blur(): void;
    /**
     * Return true to receive keys the form would otherwise use itself
     * (Enter, Escape, Tab), e.g. while a dropdown list is open.
     */
    wantsKey?(input: InputEvent): boolean;
}

/**
 * Form configuration options
 */
export interface FormOptions {
    title?: string;
    showBorder?: boolean;
    showLabels?: boolean;
    labelPosition?: 'left' | 'top';
    submitText?: string;
    cancelText?: string;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick';
}

/**
 * Form data structure
 */
export type FormData = Record<string, any>;

/**
 * Border characters for different styles
 */
const BORDER_CHARS = {
    single: {
        topLeft: '┌',
        topRight: '┐',
        bottomLeft: '└',
        bottomRight: '┘',
        horizontal: '─',
        vertical: '│',
        leftT: '├',
        rightT: '┤'
    },
    double: {
        topLeft: '╔',
        topRight: '╗',
        bottomLeft: '╚',
        bottomRight: '╝',
        horizontal: '═',
        vertical: '║',
        leftT: '╠',
        rightT: '╣'
    },
    rounded: {
        topLeft: '╭',
        topRight: '╮',
        bottomLeft: '╰',
        bottomRight: '╯',
        horizontal: '─',
        vertical: '│',
        leftT: '├',
        rightT: '┤'
    },
    thick: {
        topLeft: '┏',
        topRight: '┓',
        bottomLeft: '┗',
        bottomRight: '┛',
        horizontal: '━',
        vertical: '┃',
        leftT: '┣',
        rightT: '┫'
    }
};

/**
 * Base implementation for form fields
 */
export abstract class BaseFormField implements FormField {
    name: string;
    label: string;
    type: FieldType;
    value: any;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
    validation?: ValidationRule[];
    error?: string;
    focused?: boolean;

    constructor(
        name: string,
        label: string,
        type: FieldType,
        defaultValue: any = '',
        options: Partial<FormField> = {}
    ) {
        this.name = name;
        this.label = label;
        this.type = type;
        this.value = defaultValue;
        this.placeholder = options.placeholder;
        this.required = options.required || false;
        this.disabled = options.disabled || false;
        this.validation = options.validation || [];
        this.focused = false;
    }

    setValue(value: any): void {
        if (!this.disabled) {
            this.value = value;
            this.error = undefined;
        }
    }

    getValue(): any {
        return this.value;
    }

    validate(): ValidationState {
        const errors: string[] = [];
        
        // Check required
        if (this.required && !this.value) {
            errors.push(`${this.label} is required`);
        }
        
        // Run custom validation rules
        if (this.validation && this.value) {
            for (const rule of this.validation) {
                if (!rule.validate(this.value)) {
                    errors.push(rule.message);
                }
            }
        }
        
        this.error = errors.length > 0 ? errors[0] : undefined;
        
        return {
            valid: errors.length === 0,
            errors: errors,
            warnings: []
        };
    }

    focus(): void {
        this.focused = true;
    }

    blur(): void {
        this.focused = false;
        this.validate();
    }

    abstract handleInput(input: InputEvent): boolean;
    abstract render(width: number, focused: boolean): string;

    /**
     * The label line: bold cyan while the field is active, red with an error,
     * plain otherwise.
     */
    protected renderLabel(active: boolean): string {
        const text = this.label + ':';
        if (this.disabled) return AnsiUtils.colorText(text, 8);
        if (active) return AnsiUtils.bold() + AnsiUtils.colorText(text, 6);
        if (this.error) return AnsiUtils.colorText(text, 1);
        return AnsiUtils.colorText(text, 7);
    }

    /**
     * Wrap a field body (already `width` cells) in brackets colored by state.
     */
    protected frameField(body: string, active: boolean): string {
        if (this.disabled) return AnsiUtils.colorText('[' + AnsiUtils.stripAnsi(body) + ']', 8);
        const color = active ? 6 : this.error ? 1 : undefined;
        const bracket = (ch: string) => (color === undefined ? ch : AnsiUtils.colorText(ch, color));
        return bracket('[') + (active ? AnsiUtils.bold() + body + AnsiUtils.reset() : body) + bracket(']');
    }

    /**
     * Text of a single-line input: the value scrolled so the cursor stays
     * visible, the cursor drawn inverted, and a dim placeholder when empty.
     */
    protected renderInputBody(value: string, cursor: number, width: number, active: boolean, placeholder?: string): string {
        const inverted = (ch: string) => AnsiUtils.reverse() + ch + AnsiUtils.reset();
        const chars = [...value];
        if (chars.length === 0) {
            const hint = placeholder
                ? AnsiUtils.colorText(AnsiUtils.truncate(placeholder, Math.max(0, width - (active ? 1 : 0)), '…'), 8)
                : '';
            return AnsiUtils.padEnd((active ? inverted(' ') : '') + hint, width);
        }
        if (!active) {
            return AnsiUtils.padEnd(AnsiUtils.truncate(value, width, '…'), width);
        }
        const pos = Math.max(0, Math.min(cursor, chars.length));
        // Leave room for the cursor cell after the text
        const offset = Math.max(0, pos - width + 1);
        const visible = chars.slice(offset, offset + width);
        const at = pos - offset;
        const before = visible.slice(0, at).join('');
        const under = visible[at] ?? ' ';
        const after = visible.slice(at + 1).join('');
        return AnsiUtils.fit(before + inverted(under) + after, width);
    }
}

/**
 * Text input field
 */
export class TextInput extends BaseFormField {
    maxLength?: number;
    minLength?: number;
    cursorPosition: number;
    selectionStart?: number;
    selectionEnd?: number;

    constructor(
        name: string,
        label: string,
        defaultValue: string = '',
        options: Partial<TextInput> = {}
    ) {
        super(name, label, 'text', defaultValue, options);
        this.maxLength = options.maxLength;
        this.minLength = options.minLength;
        this.cursorPosition = defaultValue.length;
    }

    handleInput(input: InputEvent): boolean {
        if (this.disabled) {
            return false;
        }
        if (input.type === 'paste') {
            const pasted = (input.text ?? '').replace(/[\r\n]+/g, ' ');
            if (!pasted) return true;
            const currentValue = String(this.value);
            const room = this.maxLength ? Math.max(0, this.maxLength - currentValue.length) : pasted.length;
            const insert = pasted.slice(0, room);
            this.value = currentValue.slice(0, this.cursorPosition) + insert + currentValue.slice(this.cursorPosition);
            this.cursorPosition += insert.length;
            return true;
        }
        if (input.type !== 'key') {
            return false;
        }

        const currentValue = String(this.value);

        switch (input.key) {
            case 'left':
                if (this.cursorPosition > 0) {
                    this.cursorPosition--;
                }
                return true;

            case 'right':
                if (this.cursorPosition < currentValue.length) {
                    this.cursorPosition++;
                }
                return true;

            case 'home':
                this.cursorPosition = 0;
                return true;

            case 'end':
                this.cursorPosition = currentValue.length;
                return true;

            case 'backspace':
                if (this.cursorPosition > 0) {
                    const newValue = 
                        currentValue.slice(0, this.cursorPosition - 1) +
                        currentValue.slice(this.cursorPosition);
                    this.value = newValue;
                    this.cursorPosition--;
                }
                return true;

            case 'delete':
                if (this.cursorPosition < currentValue.length) {
                    const newValue = 
                        currentValue.slice(0, this.cursorPosition) +
                        currentValue.slice(this.cursorPosition + 1);
                    this.value = newValue;
                }
                return true;

            default: {
                // Handle regular character input ('space' is reported by name)
                const char = input.key === 'space' ? ' ' : input.key;
                if (char && [...char].length === 1 && !input.ctrl && !input.alt) {
                    if (!this.maxLength || currentValue.length < this.maxLength) {
                        const newValue = 
                            currentValue.slice(0, this.cursorPosition) +
                            char +
                            currentValue.slice(this.cursorPosition);
                        this.value = newValue;
                        this.cursorPosition += char.length;
                    }
                    return true;
                }
                return false;
            }
        }
    }

    render(width: number, focused: boolean): string {
        const lines: string[] = [];
        
        const active = Boolean(focused && this.focused);
        // Render label
        if (this.label) {
            lines.push(this.renderLabel(active));
        }
        
        // Calculate field width
        const fieldWidth = width - 2; // Account for borders/padding
        
        // Field value (masked for password fields)
        let displayValue = String(this.value ?? '');
        if (this.type === 'password' && displayValue) {
            displayValue = '•'.repeat([...displayValue].length);
        }
        const body = this.renderInputBody(displayValue, this.cursorPosition, fieldWidth, active, this.placeholder);
        const fieldLine = this.frameField(body, active);
        
        lines.push(fieldLine);
        
        // Render error message
        if (this.error) {
            lines.push(AnsiUtils.colorText('  ' + this.error, 1));
        }
        
        return lines.join('\n');
    }

    validate(): ValidationState {
        const state = super.validate();
        
        // Additional text-specific validation
        if (this.minLength && this.value && this.value.length < this.minLength) {
            state.errors.push(`${this.label} must be at least ${this.minLength} characters`);
            state.valid = false;
        }
        
        if (this.maxLength && this.value && this.value.length > this.maxLength) {
            state.errors.push(`${this.label} must be no more than ${this.maxLength} characters`);
            state.valid = false;
        }
        
        this.error = state.errors.length > 0 ? state.errors[0] : undefined;
        
        return state;
    }
}

/**
 * Number input field
 */
export class NumberInput extends BaseFormField {
    min?: number;
    max?: number;
    step?: number;
    decimals?: number;
    cursorPosition: number;

    constructor(
        name: string,
        label: string,
        defaultValue: number = 0,
        options: Partial<NumberInput> = {}
    ) {
        super(name, label, 'number', defaultValue, options);
        this.min = options.min;
        this.max = options.max;
        this.step = options.step || 1;
        this.decimals = options.decimals || 0;
        this.cursorPosition = String(defaultValue).length;
    }

    handleInput(input: InputEvent): boolean {
        if (this.disabled) {
            return false;
        }
        if (input.type === 'paste') {
            const pasted = (input.text ?? '').trim();
            if (!pasted) return true;
            const currentValue = String(this.value);
            const candidate = currentValue.slice(0, this.cursorPosition) + pasted + currentValue.slice(this.cursorPosition);
            const parsed = Number(candidate);
            if (!Number.isNaN(parsed) && /^[-+]?\d*\.?\d*$/.test(candidate)) {
                this.value = this.decimals ? Number(parsed.toFixed(this.decimals)) : parsed;
                this.cursorPosition = String(this.value).length;
            }
            return true;
        }
        if (input.type !== 'key') {
            return false;
        }

        const currentValue = String(this.value);

        switch (input.key) {
            case 'up':
                const upValue = Number(this.value) + this.step!;
                if (this.max === undefined || upValue <= this.max) {
                    this.value = this.decimals ? 
                        Number(upValue.toFixed(this.decimals)) : 
                        Math.floor(upValue);
                    this.cursorPosition = String(this.value).length;
                }
                return true;

            case 'down':
                const downValue = Number(this.value) - this.step!;
                if (this.min === undefined || downValue >= this.min) {
                    this.value = this.decimals ? 
                        Number(downValue.toFixed(this.decimals)) : 
                        Math.floor(downValue);
                    this.cursorPosition = String(this.value).length;
                }
                return true;

            case 'left':
                if (this.cursorPosition > 0) {
                    this.cursorPosition--;
                }
                return true;

            case 'right':
                if (this.cursorPosition < currentValue.length) {
                    this.cursorPosition++;
                }
                return true;

            case 'home':
                this.cursorPosition = 0;
                return true;

            case 'end':
                this.cursorPosition = currentValue.length;
                return true;

            case 'backspace':
                if (this.cursorPosition > 0) {
                    const newValue = 
                        currentValue.slice(0, this.cursorPosition - 1) +
                        currentValue.slice(this.cursorPosition);
                    const numValue = Number(newValue);
                    if (!isNaN(numValue)) {
                        this.value = numValue;
                        this.cursorPosition--;
                    }
                }
                return true;

            case 'delete':
                if (this.cursorPosition < currentValue.length) {
                    const newValue = 
                        currentValue.slice(0, this.cursorPosition) +
                        currentValue.slice(this.cursorPosition + 1);
                    const numValue = Number(newValue);
                    if (!isNaN(numValue)) {
                        this.value = numValue;
                    }
                }
                return true;

            default:
                // Handle numeric input and decimal point
                const isNumeric = /[0-9]/.test(input.key || '');
                const isDecimalPoint = input.key === '.' && this.decimals && this.decimals > 0;
                const isMinus = input.key === '-' && this.cursorPosition === 0;
                
                if (input.key && input.key.length === 1 && !input.ctrl && !input.alt) {
                    if (isNumeric || isDecimalPoint || isMinus) {
                        const newValue = 
                            currentValue.slice(0, this.cursorPosition) +
                            input.key +
                            currentValue.slice(this.cursorPosition);
                        
                        // For decimal points, don't convert to number yet if it ends with '.'
                        if (isDecimalPoint && !currentValue.includes('.')) {
                            this.value = newValue; // Keep as string temporarily
                            this.cursorPosition++;
                            return true;
                        }
                        
                        const numValue = Number(newValue);
                        
                        if (!isNaN(numValue)) {
                            // Check constraints
                            if ((this.min === undefined || numValue >= this.min) && 
                                (this.max === undefined || numValue <= this.max)) {
                                this.value = numValue;
                                this.cursorPosition++;
                            }
                        }
                        return true;
                    }
                }
                return false;
        }
    }

    render(width: number, focused: boolean): string {
        const lines: string[] = [];
        
        const active = Boolean(focused && this.focused);
        // Render label
        if (this.label) {
            lines.push(this.renderLabel(active));
        }
        
        // Calculate field width
        const fieldWidth = width - 2;
        
        // Format value
        let displayValue = this.decimals ? 
            Number(this.value).toFixed(this.decimals) : 
            String(this.value);
        
        const fieldLine = this.frameField(this.renderInputBody(displayValue, this.cursorPosition, fieldWidth, active), active);
        
        lines.push(fieldLine);
        
        // Render error message
        if (this.error) {
            lines.push(AnsiUtils.colorText('  ' + this.error, 1));
        }
        
        return lines.join('\n');
    }

    validate(): ValidationState {
        const state = super.validate();
        
        // Number-specific validation
        if (this.min !== undefined && this.value < this.min) {
            state.errors.push(`${this.label} must be at least ${this.min}`);
            state.valid = false;
        }
        
        if (this.max !== undefined && this.value > this.max) {
            state.errors.push(`${this.label} must be no more than ${this.max}`);
            state.valid = false;
        }
        
        this.error = state.errors.length > 0 ? state.errors[0] : undefined;
        
        return state;
    }
}

/**
 * Text input that masks its value.
 */
export class PasswordInput extends TextInput {
    constructor(
        name: string,
        label: string,
        defaultValue: string = '',
        options: Partial<TextInput> = {}
    ) {
        super(name, label, defaultValue, options);
        this.type = 'password';
    }
}

/**
 * An option of a `SelectField`.
 */
export interface SelectOption {
    label: string;
    value: any;
    disabled?: boolean;
}

/**
 * Options for `SelectField`.
 */
export interface SelectFieldOptions extends Partial<FormField> {
    /** Rows shown while the list is open (default 5). */
    maxVisibleOptions?: number;
    /** Text shown when nothing is selected. */
    placeholder?: string;
}

/**
 * Dropdown-style selection field.
 *
 * Closed, it shows the chosen option; Up/Down change the choice directly.
 * Enter or Space opens the list, where Up/Down/Home/End/PageUp/PageDown move,
 * typing a letter jumps to the next option starting with it, Enter or Space
 * picks, and Escape closes without changing the value.
 */
export class SelectField extends BaseFormField {
    options: SelectOption[];
    maxVisibleOptions: number;
    private open: boolean;
    private highlightIndex: number;
    private scrollTop: number;

    constructor(
        name: string,
        label: string,
        options: Array<SelectOption | string>,
        defaultValue?: any,
        fieldOptions: SelectFieldOptions = {}
    ) {
        const normalized = options.map(option =>
            typeof option === 'string' ? { label: option, value: option } : option
        );
        super(name, label, 'select', defaultValue ?? null, fieldOptions);
        this.options = normalized;
        this.maxVisibleOptions = Math.max(1, fieldOptions.maxVisibleOptions ?? 5);
        this.open = false;
        this.highlightIndex = Math.max(0, this.getSelectedIndex());
        this.scrollTop = 0;
    }

    /**
     * Index of the option whose value equals the field value, or -1.
     */
    getSelectedIndex(): number {
        return this.options.findIndex(option => option.value === this.value);
    }

    /**
     * The selected option, if any.
     */
    getSelectedOption(): SelectOption | undefined {
        return this.options[this.getSelectedIndex()];
    }

    /**
     * Replace the available options. The value is kept if it still exists.
     */
    setOptions(options: Array<SelectOption | string>): void {
        this.options = options.map(option =>
            typeof option === 'string' ? { label: option, value: option } : option
        );
        if (this.getSelectedIndex() === -1) {
            this.value = null;
        }
        this.highlightIndex = Math.max(0, this.getSelectedIndex());
    }

    /**
     * Select the option at `index` (ignored for disabled options).
     */
    selectIndex(index: number): void {
        const option = this.options[index];
        if (option && !option.disabled && !this.disabled) {
            this.value = option.value;
            this.highlightIndex = index;
            this.error = undefined;
        }
    }

    /**
     * Whether the option list is open.
     */
    isOpen(): boolean {
        return this.open;
    }

    /**
     * Open the option list.
     */
    openList(): void {
        if (this.disabled || this.options.length === 0) return;
        this.open = true;
        this.highlightIndex = Math.max(0, this.getSelectedIndex());
        this.ensureHighlightVisible();
    }

    /**
     * Close the option list.
     */
    closeList(): void {
        this.open = false;
    }

    wantsKey(input: InputEvent): boolean {
        // Enter opens and closes the list; Tab moves on to the next field
        if (input.key === 'enter') return true;
        return this.open && (input.key === 'escape' || input.key === 'tab');
    }

    private step(from: number, direction: 1 | -1): number {
        let index = from;
        for (let i = 0; i < this.options.length; i++) {
            index += direction;
            if (index < 0 || index >= this.options.length) return from;
            if (!this.options[index].disabled) return index;
        }
        return from;
    }

    private ensureHighlightVisible(): void {
        if (this.highlightIndex < this.scrollTop) {
            this.scrollTop = this.highlightIndex;
        } else if (this.highlightIndex >= this.scrollTop + this.maxVisibleOptions) {
            this.scrollTop = this.highlightIndex - this.maxVisibleOptions + 1;
        }
    }

    handleInput(input: InputEvent): boolean {
        if (this.disabled) return false;

        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (mouse?.action === 'scroll') {
                const direction = mouse.button === 'wheel-up' ? -1 : 1;
                if (this.open) {
                    this.highlightIndex = this.step(this.highlightIndex, direction);
                    this.ensureHighlightVisible();
                } else {
                    this.selectIndex(this.step(Math.max(0, this.getSelectedIndex()), direction));
                }
                return true;
            }
            return false;
        }

        if (input.type !== 'key') return false;

        if (!this.open) {
            switch (input.key) {
                case 'enter':
                case 'space':
                    this.openList();
                    return true;
                case 'up':
                case 'left': {
                    const current = this.getSelectedIndex();
                    this.selectIndex(current === -1 ? this.step(-1, 1) : this.step(current, -1));
                    return true;
                }
                case 'down':
                case 'right': {
                    const current = this.getSelectedIndex();
                    this.selectIndex(this.step(current, 1));
                    return true;
                }
                default:
                    if (this.jumpToLetter(input)) {
                        this.selectIndex(this.highlightIndex);
                        return true;
                    }
                    return false;
            }
        }

        switch (input.key) {
            case 'up':
                this.highlightIndex = this.step(this.highlightIndex, -1);
                break;
            case 'down':
                this.highlightIndex = this.step(this.highlightIndex, 1);
                break;
            case 'home':
                this.highlightIndex = this.step(-1, 1);
                break;
            case 'end':
                this.highlightIndex = this.step(this.options.length, -1);
                break;
            case 'pageup':
                for (let i = 0; i < this.maxVisibleOptions; i++) this.highlightIndex = this.step(this.highlightIndex, -1);
                break;
            case 'pagedown':
                for (let i = 0; i < this.maxVisibleOptions; i++) this.highlightIndex = this.step(this.highlightIndex, 1);
                break;
            case 'enter':
            case 'space':
                this.selectIndex(this.highlightIndex);
                this.closeList();
                return true;
            case 'escape':
            case 'tab':
                this.closeList();
                return input.key === 'escape';
            default:
                if (!this.jumpToLetter(input)) return false;
        }
        this.ensureHighlightVisible();
        return true;
    }

    private jumpToLetter(input: InputEvent): boolean {
        if (!input.key || input.key.length !== 1 || input.ctrl || input.alt) return false;
        const letter = input.key.toLowerCase();
        const start = this.open ? this.highlightIndex : Math.max(0, this.getSelectedIndex());
        for (let i = 1; i <= this.options.length; i++) {
            const index = (start + i) % this.options.length;
            const option = this.options[index];
            if (!option.disabled && option.label.toLowerCase().startsWith(letter)) {
                this.highlightIndex = index;
                this.ensureHighlightVisible();
                return true;
            }
        }
        return false;
    }

    blur(): void {
        this.closeList();
        super.blur();
    }

    validate(): ValidationState {
        const errors: string[] = [];
        if (this.required && (this.value === null || this.value === undefined || this.getSelectedIndex() === -1)) {
            errors.push(`${this.label} is required`);
        }
        if (this.validation && this.value !== null && this.value !== undefined) {
            for (const rule of this.validation) {
                if (!rule.validate(this.value)) errors.push(rule.message);
            }
        }
        this.error = errors[0];
        return { valid: errors.length === 0, errors, warnings: [] };
    }

    render(width: number, focused: boolean): string {
        const lines: string[] = [];
        const unicode = ThemeManager.getInstance().isUnicodeSupported();
        const isActive = Boolean(focused && this.focused);

        if (this.label) {
            lines.push(this.renderLabel(isActive));
        }

        const fieldWidth = Math.max(4, width - 2);
        const selected = this.getSelectedOption();
        const arrow = this.open ? (unicode ? '▴' : '^') : (unicode ? '▾' : 'v');
        const text = selected ? selected.label : (this.placeholder ?? 'Select…');
        let display = AnsiUtils.fit(text, fieldWidth - 2) + ' ' + arrow;
        if (!selected) display = AnsiUtils.colorText(display, 8);

        lines.push(this.frameField(display, isActive));

        if (this.open) {
            const end = Math.min(this.options.length, this.scrollTop + this.maxVisibleOptions);
            for (let i = this.scrollTop; i < end; i++) {
                const option = this.options[i];
                const marker = option.value === this.value ? (unicode ? '●' : '*') : ' ';
                let row = AnsiUtils.fit(` ${marker} ${option.label}`, fieldWidth);
                if (option.disabled) {
                    row = AnsiUtils.colorText(row, 8);
                } else if (i === this.highlightIndex) {
                    row = AnsiUtils.reverse() + row + AnsiUtils.reset();
                }
                const more = (i === this.scrollTop && this.scrollTop > 0) ? (unicode ? '↑' : '^')
                    : (i === end - 1 && end < this.options.length) ? (unicode ? '↓' : 'v') : ' ';
                lines.push(' ' + row + more);
            }
        }

        if (this.error) {
            lines.push(AnsiUtils.colorText('  ' + this.error, 1));
        }

        return lines.join('\n');
    }
}

/**
 * Options for `CheckboxField`.
 */
export interface CheckboxFieldOptions extends Partial<FormField> {
    /** Text shown next to the box (defaults to the label). */
    text?: string;
}

/**
 * A boolean toggle. Space (or `x`) toggles it; Enter moves on like other
 * fields. With `required: true` the box must be checked to submit, which
 * suits "I accept the terms" style fields.
 */
export class CheckboxField extends BaseFormField {
    text: string;

    constructor(
        name: string,
        label: string,
        defaultValue: boolean = false,
        options: CheckboxFieldOptions = {}
    ) {
        super(name, label, 'checkbox', !!defaultValue, options);
        this.text = options.text ?? label;
    }

    /**
     * Whether the box is checked.
     */
    isChecked(): boolean {
        return this.value === true;
    }

    /**
     * Flip the checked state.
     */
    toggle(): void {
        if (!this.disabled) {
            this.value = !this.value;
            this.error = undefined;
        }
    }

    setValue(value: any): void {
        super.setValue(!!value);
    }

    handleInput(input: InputEvent): boolean {
        if (this.disabled) return false;
        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (mouse?.action === 'press' && mouse.button === 'left') {
                this.toggle();
                return true;
            }
            return false;
        }
        if (input.type !== 'key') return false;
        if (input.key === 'space' || (input.key === 'x' && !input.ctrl && !input.alt)) {
            this.toggle();
            return true;
        }
        return false;
    }

    validate(): ValidationState {
        const errors: string[] = [];
        if (this.required && this.value !== true) {
            errors.push(`${this.label} must be checked`);
        }
        if (this.validation) {
            for (const rule of this.validation) {
                if (!rule.validate(this.value)) errors.push(rule.message);
            }
        }
        this.error = errors[0];
        return { valid: errors.length === 0, errors, warnings: [] };
    }

    render(width: number, focused: boolean): string {
        const unicode = ThemeManager.getInstance().isUnicodeSupported();
        const checked = this.isChecked();
        const mark = checked ? (unicode ? '✔' : 'x') : ' ';
        const active = focused && this.focused;
        const text = AnsiUtils.truncate(this.text, Math.max(1, width - 4), '…');
        let line: string;
        if (this.disabled) {
            line = AnsiUtils.colorText(`[${mark}] ${text}`, 8);
        } else {
            const boxColor = active ? 6 : this.error ? 1 : undefined;
            const bracket = (ch: string) => (boxColor === undefined ? ch : AnsiUtils.colorText(ch, boxColor));
            const box = bracket('[') + (checked ? AnsiUtils.colorText(mark, 2) : mark) + bracket(']');
            const label = active ? AnsiUtils.bold() + AnsiUtils.colorText(text, 6)
                : this.error ? AnsiUtils.colorText(text, 1) : text;
            line = `${box} ${label}`;
        }

        const lines = [line];
        if (this.error) {
            lines.push(AnsiUtils.colorText('  ' + this.error, 1));
        }
        return lines.join('\n');
    }
}

/**
 * Interactive form component
 */
export class Form extends BaseComponent {
    private fields: FormField[];
    private currentFieldIndex: number;
    private options: FormOptions;
    private onSubmit?: (data: FormData) => void;
    private onCancel?: () => void;
    private explicitSize: boolean;
    private fieldRows: Array<{ start: number; end: number }> = [];

    constructor(
        id: string,
        fields: FormField[] = [],
        options: FormOptions = {},
        position?: Position,
        size?: Size
    ) {
        const calculatedSize = size || Form.calculateSize(fields, options);
        super(id, position, calculatedSize);
        this.explicitSize = !!size;
        
        this.fields = fields;
        this.currentFieldIndex = 0;
        this.options = {
            showBorder: true,
            showLabels: true,
            labelPosition: 'top',
            submitText: 'Submit',
            cancelText: 'Cancel',
            borderStyle: 'single',
            ...options
        };
        
        // Focus first field
        if (this.fields.length > 0) {
            this.fields[0].focus();
        }
    }

    /**
     * Calculate form size based on fields
     */
    private static calculateSize(fields: FormField[], options: FormOptions): Size {
        const hasTitle = !!options.title;
        const hasBorder = options.showBorder !== false;
        
        // Calculate width (minimum 40)
        let maxWidth = 40;
        if (hasTitle) {
            maxWidth = Math.max(maxWidth, options.title!.length + 4);
        }
        
        for (const field of fields) {
            maxWidth = Math.max(maxWidth, field.label.length + 10);
        }
        
        const width = maxWidth + (hasBorder ? 2 : 0);
        
        // Calculate height
        let height = 0;
        
        // Title
        if (hasTitle) height += 2;
        
        // Fields (label + input + potential error + spacing)
        height += fields.length * 4;
        
        // Submit/Cancel buttons
        height += 3;
        
        // Borders
        if (hasBorder) height += 2;
        
        return { width, height };
    }

    /**
     * Add a field to the form
     */
    addField(field: FormField): void {
        this.fields.push(field);
        if (this.fields.length === 1) {
            field.focus();
            this.currentFieldIndex = 0;
        }
        if (!this.explicitSize) {
            this.size = Form.calculateSize(this.fields, this.options);
        }
        this.markDirty();
    }

    /**
     * Remove a field from the form
     */
    removeField(name: string): boolean {
        const index = this.fields.findIndex(f => f.name === name);
        if (index !== -1) {
            this.fields.splice(index, 1);
            if (this.currentFieldIndex >= this.fields.length) {
                this.currentFieldIndex = Math.max(0, this.fields.length - 1);
            }
            if (this.fields.length > 0 && this.currentFieldIndex >= 0) {
                this.fields[this.currentFieldIndex].focus();
            }
            this.markDirty();
            return true;
        }
        return false;
    }

    /**
     * Get field by name
     */
    getField(name: string): FormField | undefined {
        return this.fields.find(f => f.name === name);
    }

    /**
     * Get all fields
     */
    getFields(): FormField[] {
        return this.fields;
    }

    /**
     * Get form data
     */
    getData(): FormData {
        const data: FormData = {};
        for (const field of this.fields) {
            data[field.name] = field.getValue();
        }
        return data;
    }

    /**
     * Set form data
     */
    setData(data: FormData): void {
        for (const field of this.fields) {
            if (data.hasOwnProperty(field.name)) {
                field.setValue(data[field.name]);
            }
        }
        this.markDirty();
    }

    /**
     * Validate all fields
     */
    validateForm(): ValidationState {
        const errors: string[] = [];
        let valid = true;
        
        for (const field of this.fields) {
            const fieldState = field.validate();
            if (!fieldState.valid) {
                valid = false;
                errors.push(...fieldState.errors);
            }
        }
        
        return {
            valid,
            errors,
            warnings: []
        };
    }

    /**
     * Submit the form
     */
    private submitForm(): void {
        const validationState = this.validateForm();
        if (validationState.valid && this.onSubmit) {
            this.onSubmit(this.getData());
        }
        this.markDirty();
    }

    /**
     * Cancel the form
     */
    private cancelForm(): void {
        if (this.onCancel) {
            this.onCancel();
        }
    }

    /**
     * Set submit callback
     */
    setOnSubmit(callback: (data: FormData) => void): void {
        this.onSubmit = callback;
    }

    /**
     * Set cancel callback
     */
    setOnCancel(callback: () => void): void {
        this.onCancel = callback;
    }

    /**
     * Move to next field
     */
    private nextField(): void {
        if (this.fields.length === 0) return;
        
        // Blur current field
        if (this.currentFieldIndex >= 0 && this.currentFieldIndex < this.fields.length) {
            this.fields[this.currentFieldIndex].blur();
        }
        
        // Find next non-disabled field
        let nextIndex = this.currentFieldIndex + 1;
        while (nextIndex < this.fields.length && this.fields[nextIndex].disabled) {
            nextIndex++;
        }
        
        if (nextIndex < this.fields.length) {
            this.currentFieldIndex = nextIndex;
            this.fields[this.currentFieldIndex].focus();
        } else {
            // Wrap to first field or stay at last
            this.currentFieldIndex = 0;
            while (this.currentFieldIndex < this.fields.length && 
                   this.fields[this.currentFieldIndex].disabled) {
                this.currentFieldIndex++;
            }
            if (this.currentFieldIndex < this.fields.length) {
                this.fields[this.currentFieldIndex].focus();
            }
        }
        
        this.markDirty();
    }

    /**
     * Move to previous field
     */
    private previousField(): void {
        if (this.fields.length === 0) return;
        
        // Blur current field
        if (this.currentFieldIndex >= 0 && this.currentFieldIndex < this.fields.length) {
            this.fields[this.currentFieldIndex].blur();
        }
        
        // Find previous non-disabled field
        let prevIndex = this.currentFieldIndex - 1;
        while (prevIndex >= 0 && this.fields[prevIndex].disabled) {
            prevIndex--;
        }
        
        if (prevIndex >= 0) {
            this.currentFieldIndex = prevIndex;
            this.fields[this.currentFieldIndex].focus();
        } else {
            // Wrap to last field
            this.currentFieldIndex = this.fields.length - 1;
            while (this.currentFieldIndex >= 0 && 
                   this.fields[this.currentFieldIndex].disabled) {
                this.currentFieldIndex--;
            }
            if (this.currentFieldIndex >= 0) {
                this.fields[this.currentFieldIndex].focus();
            }
        }
        
        this.markDirty();
    }

    /**
     * Handle input events
     */
    handleInput(input: InputEvent): boolean {
        if (!this.state.focused) {
            return false;
        }
        if (input.type === 'mouse') {
            return this.handleMouse(input);
        }
        if (input.type !== 'key') {
            return false;
        }

        const current = this.fields[this.currentFieldIndex];

        // Let a field that is in a modal state (e.g. an open dropdown) take
        // keys the form normally uses for navigation
        if (current && current.wantsKey?.(input)) {
            const handled = current.handleInput(input);
            this.markDirty();
            if (handled) return true;
        }

        // Check for form navigation
        switch (input.key) {
            case 'tab':
                if (input.shift) {
                    this.previousField();
                } else {
                    this.nextField();
                }
                return true;

            case 'enter':
                // If on last field or ctrl+enter, submit form
                if (input.ctrl || this.currentFieldIndex === this.fields.length - 1) {
                    this.submitForm();
                } else {
                    this.nextField();
                }
                return true;

            case 'escape':
                this.cancelForm();
                return true;

            default:
                // Pass input to current field
                if (current) {
                    const handled = current.handleInput(input);
                    if (handled) this.markDirty();
                    return handled;
                }
                return false;
        }
    }

    /**
     * Set the form size. A form given a size keeps it: when the fields don't
     * fit, they scroll to keep the focused field visible.
     */
    setSize(size: Size): void {
        this.explicitSize = true;
        super.setSize(size);
    }

    /**
     * Render the form
     */
    render(): string {
        const borderChars = BORDER_CHARS[this.options.borderStyle || 'single'];
        const hasBorder = !!this.options.showBorder;
        const hasTitle = !!this.options.title;
        const innerWidth = Math.max(0, this.size.width - (hasBorder ? 2 : 0));
        const row = (content: string) => {
            const fitted = AnsiUtils.fit(content, innerWidth);
            return hasBorder ? borderChars.vertical + fitted + borderChars.vertical : fitted;
        };

        // Header: top border, title, separator
        const header: string[] = [];
        if (hasBorder) {
            header.push(borderChars.topLeft + borderChars.horizontal.repeat(innerWidth) + borderChars.topRight);
        }
        if (hasTitle) {
            const title = AnsiUtils.truncate(this.options.title!, innerWidth, '…');
            header.push(row(AnsiUtils.bold() + this.centerText(title, innerWidth) + AnsiUtils.reset()));
            header.push(hasBorder
                ? (borderChars.leftT || borderChars.vertical) + borderChars.horizontal.repeat(innerWidth) + (borderChars.rightT || borderChars.vertical)
                : borderChars.horizontal.repeat(innerWidth));
        }

        // Body: fields separated by blank lines
        const leftLabels = this.options.labelPosition === 'left' && this.options.showLabels !== false;
        const labelWidth = leftLabels
            ? Math.min(Math.floor(innerWidth / 3), Math.max(0, ...this.fields.map(f => AnsiUtils.visibleLength(f.label) + 2)))
            : 0;
        const body: string[] = [];
        const rows: Array<{ start: number; end: number }> = [];
        for (let i = 0; i < this.fields.length; i++) {
            const field = this.fields[i];
            const isFocused = i === this.currentFieldIndex && this.state.focused;
            let fieldLines: string[];
            if (leftLabels) {
                // Render the field without its own label and put ours on the left
                const label = field.label;
                field.label = '';
                fieldLines = field.render(Math.max(4, innerWidth - 2 - labelWidth), isFocused).split('\n').filter((l, n) => n > 0 || l !== '');
                field.label = label;
                const active = isFocused && !field.disabled;
                const text = AnsiUtils.padEnd(AnsiUtils.truncate(label ? label + ':' : '', labelWidth - 1, '…'), labelWidth);
                const styled = field.disabled ? AnsiUtils.colorText(text, 8)
                    : active ? AnsiUtils.bold() + AnsiUtils.colorText(text, 6)
                    : field.error ? AnsiUtils.colorText(text, 1) : text;
                fieldLines = fieldLines.map((l, n) => (n === 0 ? styled : ' '.repeat(labelWidth)) + l);
            } else {
                fieldLines = field.render(Math.max(4, innerWidth - 2), isFocused).split('\n');
            }
            rows.push({ start: body.length, end: body.length + fieldLines.length });
            for (const fieldLine of fieldLines) body.push(row(' ' + fieldLine));
            if (i < this.fields.length - 1 && !leftLabels) body.push(row(''));
        }

        // Footer: blank line, buttons, bottom border
        const buttons = `[${this.options.submitText}]  [${this.options.cancelText}]`;
        const footer = [row(''), row(this.centerText(buttons, innerWidth))];
        if (hasBorder) {
            footer.push(borderChars.bottomLeft + borderChars.horizontal.repeat(innerWidth) + borderChars.bottomRight);
        }

        // Grow or shrink with content (e.g. while a dropdown is open), unless sized
        if (!this.explicitSize) {
            this.size = { width: this.size.width, height: header.length + body.length + footer.length };
        }

        // Scroll the body so the focused field fits, pad it so the buttons
        // stay at the bottom
        const room = Math.max(0, this.size.height - header.length - footer.length);
        let offset = 0;
        if (body.length > room) {
            const focused = rows[this.currentFieldIndex];
            if (focused) {
                if (focused.end > room) offset = focused.end - room;
                if (focused.start < offset) offset = focused.start;
            }
            offset = Math.max(0, Math.min(offset, body.length - room));
        }
        const visible = body.slice(offset, offset + room);
        while (visible.length < room) visible.push(row(''));
        if (hasBorder && room > 0) {
            // Scroll hints in the right border
            const hint = (i: number, ch: string) => {
                visible[i] = AnsiUtils.truncate(visible[i], this.size.width - 1) + AnsiUtils.colorText(ch, 8);
            };
            if (offset > 0) hint(0, '↑');
            if (offset + room < body.length) hint(room - 1, '↓');
        }

        this.fieldRows = rows.map(r => ({ start: header.length + r.start - offset, end: header.length + r.end - offset }));

        this.markClean();
        return fitFrame([...header, ...visible, ...footer], this.size.width, this.size.height);
    }

    /**
     * Click a field to focus it (and pass the click on to the field).
     */
    private handleMouse(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;
        if (mouse.action === 'scroll') {
            return this.fields[this.currentFieldIndex]?.handleInput(input) ?? false;
        }
        if (mouse.action !== 'press' || !this.containsPoint(mouse.x, mouse.y)) return false;

        const row = mouse.y - this.position.y;
        const index = this.fieldRows.findIndex(r => row >= r.start && row < r.end);
        if (index !== -1 && !this.fields[index].disabled) {
            if (index !== this.currentFieldIndex) {
                this.fields[this.currentFieldIndex]?.blur();
                this.currentFieldIndex = index;
                this.fields[index].focus();
            }
            this.fields[index].handleInput(input);
            this.markDirty();
        }
        return true;
    }

    /**
     * Index of the field that has focus within the form.
     */
    getCurrentFieldIndex(): number {
        return this.currentFieldIndex;
    }

    /**
     * Move focus to the named field.
     */
    focusField(name: string): boolean {
        const index = this.fields.findIndex(f => f.name === name);
        if (index === -1 || this.fields[index].disabled) return false;
        this.fields[this.currentFieldIndex]?.blur();
        this.currentFieldIndex = index;
        this.fields[index].focus();
        this.markDirty();
        return true;
    }

    /**
     * Center text within width
     */
    private centerText(text: string, width: number): string {
        if (text.length >= width) {
            return text.substring(0, width);
        }
        const padding = Math.floor((width - text.length) / 2);
        return ' '.repeat(padding) + text + ' '.repeat(width - text.length - padding);
    }

    /**
     * Focus the form
     */
    focus(): void {
        super.focus();
        if (this.fields.length > 0 && this.currentFieldIndex >= 0) {
            this.fields[this.currentFieldIndex].focus();
        }
    }

    /**
     * Blur the form
     */
    blur(): void {
        super.blur();
        if (this.fields.length > 0 && this.currentFieldIndex >= 0) {
            this.fields[this.currentFieldIndex].blur();
        }
    }
}

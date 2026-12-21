import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type ColorScheme } from './theme';

export type ButtonVariant = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'ghost';

export interface ButtonOptions {
    label?: string;
    variant?: ButtonVariant;
    disabled?: boolean;
    icon?: string;
    shortcut?: string;
    border?: boolean;
    align?: 'left' | 'center' | 'right';
    onPress?: () => void;
}

function formatDisplayLabel(options: ButtonOptions): string {
    const parts: string[] = [];
    if (options.icon) parts.push(options.icon);
    parts.push(options.label ?? '');
    if (options.shortcut) parts.push(`(${options.shortcut})`);
    return parts.filter(Boolean).join(' ');
}

function computeDefaultSize(options: ButtonOptions): Size {
    const textWidth = AnsiUtils.visibleLength(formatDisplayLabel(options));
    const border = options.border ?? false;
    return {
        width: Math.max(4, textWidth + (border ? 6 : 4)),
        height: border ? 3 : 1
    };
}

/**
 * Standalone focusable button component supporting keyboard and mouse activation.
 */
export class Button extends BaseComponent {
    private label: string;
    private variant: ButtonVariant;
    private disabled: boolean;
    private icon?: string;
    private shortcut?: string;
    private border: boolean;
    private align: 'left' | 'center' | 'right';
    private onPressHandler?: () => void;
    private pressed = false;
    private theme: ThemeManager;

    constructor(
        id: string,
        labelOrOptions: string | ButtonOptions = {},
        position: Position = { x: 0, y: 0 },
        size?: Size
    ) {
        const options: ButtonOptions = typeof labelOrOptions === 'string'
            ? { label: labelOrOptions }
            : labelOrOptions;
        super(id, position, size ?? computeDefaultSize(options));
        this.label = options.label ?? '';
        this.variant = options.variant ?? 'default';
        this.disabled = options.disabled ?? false;
        this.icon = options.icon;
        this.shortcut = options.shortcut;
        this.border = options.border ?? false;
        this.align = options.align ?? 'center';
        this.onPressHandler = options.onPress;
        this.focusable = !this.disabled;
        this.theme = ThemeManager.getInstance();
    }

    press(): void {
        if (this.disabled) return;
        this.onPressHandler?.();
        this.markDirty();
    }

    setLabel(label: string): void {
        this.label = label;
        this.markDirty();
    }

    getLabel(): string {
        return this.label;
    }

    setDisabled(disabled: boolean): void {
        this.disabled = disabled;
        this.focusable = !disabled;
        if (disabled) {
            this.pressed = false;
            this.blur();
        }
        this.markDirty();
    }

    isDisabled(): boolean {
        return this.disabled;
    }

    setVariant(variant: ButtonVariant): void {
        this.variant = variant;
        this.markDirty();
    }

    setOnPress(handler?: () => void): void {
        this.onPressHandler = handler;
    }

    private getVariantColor(): keyof ColorScheme {
        switch (this.variant) {
            case 'primary': return 'primary';
            case 'secondary': return 'secondary';
            case 'success': return 'success';
            case 'warning': return 'warning';
            case 'danger': return 'error';
            case 'ghost': return 'textSecondary';
            default: return 'textPrimary';
        }
    }

    private isInside(x: number, y: number): boolean {
        return x >= this.position.x &&
            x < this.position.x + this.size.width &&
            y >= this.position.y &&
            y < this.position.y + this.size.height;
    }

    override handleInput(input: InputEvent): boolean {
        if (this.disabled) return false;

        if (input.type === 'key') {
            if (!input.ctrl && !input.alt && (input.key === 'enter' || input.key === 'space' || input.key === ' ')) {
                this.press();
                return true;
            }
            return false;
        }

        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (!mouse || mouse.button !== 'left') return false;
            if (mouse.action === 'press' && this.isInside(mouse.x, mouse.y)) {
                this.pressed = true;
                this.markDirty();
                return true;
            }
            if (mouse.action === 'release' && this.pressed) {
                this.pressed = false;
                this.markDirty();
                if (this.isInside(mouse.x, mouse.y)) {
                    this.press();
                }
                return true;
            }
        }

        return false;
    }

    private alignContent(text: string, width: number): string {
        const len = AnsiUtils.visibleLength(text);
        if (len >= width) return AnsiUtils.truncate(text, width);
        const gap = width - len;
        if (this.align === 'left') return text + ' '.repeat(gap);
        if (this.align === 'right') return ' '.repeat(gap) + text;
        const left = Math.floor(gap / 2);
        return ' '.repeat(left) + text + ' '.repeat(gap - left);
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const display = formatDisplayLabel({
            label: this.label,
            icon: this.icon,
            shortcut: this.shortcut
        });
        const colors = this.theme.getCurrentTheme().colors;
        const caps = this.theme.getColorCapabilities();
        const accentKey = this.getVariantColor();
        const accent = colors[accentKey];

        const makeStyle = (focused: boolean, forBorder = false): string => {
            if (this.disabled) {
                return AnsiUtils.dim() + (caps > 0 ? AnsiUtils.setForegroundColor(colors.textDisabled) : '');
            }
            let s = '';
            if (focused && !forBorder) {
                s += AnsiUtils.bold() + AnsiUtils.reverse();
            } else if (this.pressed && !forBorder) {
                s += AnsiUtils.reverse();
            } else if (this.variant === 'primary' || this.variant === 'danger' || this.variant === 'success') {
                s += AnsiUtils.bold();
            }
            if (caps > 0) {
                const fg = focused && forBorder ? colors.focus : accent;
                s += AnsiUtils.setForegroundColor(fg);
            }
            return s;
        };

        const reset = AnsiUtils.reset();

        if (this.border && height >= 3 && width >= 4) {
            const chars = this.theme.isUnicodeSupported() ? BORDER_CHARS.rounded : this.theme.getBorderChars();
            const borderStyle = makeStyle(this.state.focused, true);
            const labelStyle = makeStyle(this.state.focused, false);
            const inner = width - 2;
            const out: string[] = [];
            out.push(borderStyle + chars.topLeft + chars.horizontal.repeat(inner) + chars.topRight + reset);
            const midRow = Math.floor((height - 2) / 2);
            for (let i = 0; i < height - 2; i++) {
                const body = i === midRow
                    ? this.alignContent(AnsiUtils.truncate(display, Math.max(0, inner - 2)), Math.max(0, inner - 2))
                    : ' '.repeat(Math.max(0, inner - 2));
                const padded = inner >= 2 ? ` ${body} ` : ' '.repeat(inner);
                out.push(
                    borderStyle + chars.vertical + reset +
                    labelStyle + padded + reset +
                    borderStyle + chars.vertical + reset
                );
            }
            out.push(borderStyle + chars.bottomLeft + chars.horizontal.repeat(inner) + chars.bottomRight + reset);
            this.markClean();
            return fitFrame(out, width, height);
        }

        const inner = this.variant === 'ghost' ? width : Math.max(0, width - 2);
        const aligned = this.alignContent(AnsiUtils.truncate(display, inner), inner);
        const content = this.variant === 'ghost' ? aligned : `[${aligned}]`;
        const style = makeStyle(this.state.focused, false);
        const out: string[] = [];
        const midRow = Math.floor(height / 2);
        for (let r = 0; r < height; r++) {
            out.push(r === midRow ? style + content + reset : ' '.repeat(width));
        }

        this.markClean();
        return fitFrame(out, width, height);
    }
}

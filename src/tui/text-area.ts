import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface TextAreaOptions {
    value?: string;
    placeholder?: string;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    showLineNumbers?: boolean;
    wrap?: boolean;
    readOnly?: boolean;
    maxLength?: number;
    submitOnCtrlEnter?: boolean;
    onChange?: (value: string) => void;
    onSubmit?: (value: string) => void;
}

/**
 * Lightweight multi-line text input with cursor navigation, line numbers, and bracketed paste.
 */
export class TextArea extends BaseComponent {
    private lines: string[] = [''];
    private cursorLine = 0;
    private cursorCol = 0;
    private scrollY = 0;
    private scrollX = 0;
    private placeholder: string;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private showLineNumbers: boolean;
    private wrap: boolean;
    private readOnly: boolean;
    private maxLength?: number;
    private submitOnCtrlEnter: boolean;
    private onChange?: (value: string) => void;
    private onSubmit?: (value: string) => void;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: TextAreaOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 50, height: 8 }
    ) {
        super(id, position, size);
        this.placeholder = options.placeholder ?? '';
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.showLineNumbers = options.showLineNumbers ?? false;
        this.wrap = options.wrap ?? false;
        this.readOnly = options.readOnly ?? false;
        this.maxLength = options.maxLength;
        this.submitOnCtrlEnter = options.submitOnCtrlEnter ?? true;
        this.onChange = options.onChange;
        this.onSubmit = options.onSubmit;
        this.theme = ThemeManager.getInstance();

        if (options.value !== undefined) {
            this.setValue(options.value, false);
        }
    }

    getValue(): string {
        return this.lines.join('\n');
    }

    setValue(value: string, emit = true): void {
        const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const limited = this.maxLength !== undefined ? normalized.slice(0, this.maxLength) : normalized;
        this.lines = limited.split('\n');
        if (this.lines.length === 0) this.lines = [''];
        this.cursorLine = this.lines.length - 1;
        this.cursorCol = this.lines[this.cursorLine].length;
        this.ensureCursorVisible();
        this.markDirty();
        if (emit) this.onChange?.(this.getValue());
    }

    insertText(raw: string): void {
        if (this.readOnly || !raw) return;
        const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const currentLen = this.getValue().length;
        const allowed = this.maxLength !== undefined
            ? Math.max(0, this.maxLength - currentLen)
            : normalized.length;
        if (allowed <= 0) return;
        const text = normalized.slice(0, allowed);

        const line = this.lines[this.cursorLine] ?? '';
        const before = line.slice(0, this.cursorCol);
        const after = line.slice(this.cursorCol);
        const parts = text.split('\n');

        if (parts.length === 1) {
            this.lines[this.cursorLine] = before + parts[0] + after;
            this.cursorCol += parts[0].length;
        } else {
            const first = before + parts[0];
            const middle = parts.slice(1, -1);
            const last = parts[parts.length - 1] + after;
            this.lines.splice(this.cursorLine, 1, first, ...middle, last);
            this.cursorLine += parts.length - 1;
            this.cursorCol = parts[parts.length - 1].length;
        }

        this.ensureCursorVisible();
        this.markDirty();
        this.onChange?.(this.getValue());
    }

    clear(): void {
        this.setValue('');
    }

    getCursor(): { line: number; col: number } {
        return { line: this.cursorLine, col: this.cursorCol };
    }

    setCursor(line: number, col: number): void {
        this.cursorLine = Math.max(0, Math.min(this.lines.length - 1, Math.floor(line)));
        const maxCol = this.lines[this.cursorLine].length;
        this.cursorCol = Math.max(0, Math.min(maxCol, Math.floor(col)));
        this.ensureCursorVisible();
        this.markDirty();
    }

    getLineCount(): number {
        return this.lines.length;
    }

    setOnChange(handler?: (value: string) => void): void {
        this.onChange = handler;
    }

    setOnSubmit(handler?: (value: string) => void): void {
        this.onSubmit = handler;
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 3;
    }

    private getGutterWidth(): number {
        if (!this.showLineNumbers) return 0;
        return String(Math.max(1, this.lines.length)).length + 1;
    }

    private getTextViewport(): { width: number; height: number } {
        const bordered = this.hasBorder();
        const innerW = Math.max(0, this.size.width - (bordered ? 2 : 0));
        const innerH = Math.max(0, this.size.height - (bordered ? 2 : 0));
        return {
            width: Math.max(1, innerW - this.getGutterWidth()),
            height: Math.max(1, innerH)
        };
    }

    private ensureCursorVisible(): void {
        const view = this.getTextViewport();
        if (this.cursorLine < this.scrollY) this.scrollY = this.cursorLine;
        else if (this.cursorLine >= this.scrollY + view.height) this.scrollY = this.cursorLine - view.height + 1;

        if (this.wrap) {
            this.scrollX = 0;
        } else {
            if (this.cursorCol < this.scrollX) this.scrollX = this.cursorCol;
            else if (this.cursorCol >= this.scrollX + view.width) this.scrollX = this.cursorCol - view.width + 1;
        }
    }

    private handleBackspace(): void {
        if (this.readOnly) return;
        if (this.cursorCol > 0) {
            const line = this.lines[this.cursorLine];
            this.lines[this.cursorLine] = line.slice(0, this.cursorCol - 1) + line.slice(this.cursorCol);
            this.cursorCol--;
        } else if (this.cursorLine > 0) {
            const current = this.lines[this.cursorLine];
            const prev = this.lines[this.cursorLine - 1];
            this.lines.splice(this.cursorLine, 1);
            this.cursorLine--;
            this.cursorCol = prev.length;
            this.lines[this.cursorLine] = prev + current;
        } else {
            return;
        }
        this.ensureCursorVisible();
        this.markDirty();
        this.onChange?.(this.getValue());
    }

    private handleDelete(): void {
        if (this.readOnly) return;
        const line = this.lines[this.cursorLine];
        if (this.cursorCol < line.length) {
            this.lines[this.cursorLine] = line.slice(0, this.cursorCol) + line.slice(this.cursorCol + 1);
        } else if (this.cursorLine < this.lines.length - 1) {
            const next = this.lines[this.cursorLine + 1];
            this.lines[this.cursorLine] = line + next;
            this.lines.splice(this.cursorLine + 1, 1);
        } else {
            return;
        }
        this.ensureCursorVisible();
        this.markDirty();
        this.onChange?.(this.getValue());
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'paste') {
            if (this.readOnly) return false;
            this.insertText(input.text ?? '');
            return true;
        }

        if (input.type !== 'key') return false;
        const key = input.key;
        if (!key) return false;

        if (key === 'tab' || key === 'escape') return false;

        const view = this.getTextViewport();
        switch (key) {
            case 'enter':
                if (input.ctrl && this.submitOnCtrlEnter) {
                    this.onSubmit?.(this.getValue());
                    return true;
                }
                if (this.readOnly) return false;
                this.insertText('\n');
                return true;
            case 'backspace':
                if (this.readOnly) return false;
                this.handleBackspace();
                return true;
            case 'delete':
                if (this.readOnly) return false;
                this.handleDelete();
                return true;
            case 'up':
                if (this.cursorLine > 0) {
                    this.cursorLine--;
                    this.cursorCol = Math.min(this.cursorCol, this.lines[this.cursorLine].length);
                    this.ensureCursorVisible();
                    this.markDirty();
                }
                return true;
            case 'down':
                if (this.cursorLine < this.lines.length - 1) {
                    this.cursorLine++;
                    this.cursorCol = Math.min(this.cursorCol, this.lines[this.cursorLine].length);
                    this.ensureCursorVisible();
                    this.markDirty();
                }
                return true;
            case 'left':
                if (this.cursorCol > 0) {
                    this.cursorCol--;
                } else if (this.cursorLine > 0) {
                    this.cursorLine--;
                    this.cursorCol = this.lines[this.cursorLine].length;
                }
                this.ensureCursorVisible();
                this.markDirty();
                return true;
            case 'right':
                if (this.cursorCol < this.lines[this.cursorLine].length) {
                    this.cursorCol++;
                } else if (this.cursorLine < this.lines.length - 1) {
                    this.cursorLine++;
                    this.cursorCol = 0;
                }
                this.ensureCursorVisible();
                this.markDirty();
                return true;
            case 'home':
                this.cursorCol = 0;
                this.ensureCursorVisible();
                this.markDirty();
                return true;
            case 'end':
                this.cursorCol = this.lines[this.cursorLine].length;
                this.ensureCursorVisible();
                this.markDirty();
                return true;
            case 'pageup':
                this.cursorLine = Math.max(0, this.cursorLine - Math.max(1, view.height - 1));
                this.cursorCol = Math.min(this.cursorCol, this.lines[this.cursorLine].length);
                this.ensureCursorVisible();
                this.markDirty();
                return true;
            case 'pagedown':
                this.cursorLine = Math.min(this.lines.length - 1, this.cursorLine + Math.max(1, view.height - 1));
                this.cursorCol = Math.min(this.cursorCol, this.lines[this.cursorLine].length);
                this.ensureCursorVisible();
                this.markDirty();
                return true;
        }

        if (!input.ctrl && !input.alt) {
            const ch = key === 'space' ? ' ' : key;
            if (ch.length === 1) {
                if (this.readOnly) return false;
                this.insertText(ch);
                return true;
            }
        }

        return false;
    }

    private getBorderChars(): BorderChars {
        if (!this.theme.isUnicodeSupported()) return this.theme.getBorderChars();
        const key = this.borderStyle === 'none' ? 'single' : this.borderStyle;
        return BORDER_CHARS[key];
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const bordered = this.hasBorder();
        const innerW = width - (bordered ? 2 : 0);
        const innerH = height - (bordered ? 2 : 0);
        const gutterW = this.getGutterWidth();
        const textW = Math.max(1, innerW - gutterW);
        const isEmpty = this.lines.length === 1 && this.lines[0].length === 0;

        this.ensureCursorVisible();

        const rows: string[] = [];
        for (let r = 0; r < innerH; r++) {
            const lineIdx = this.scrollY + r;
            const hasLine = lineIdx < this.lines.length;
            const gutter = this.showLineNumbers
                ? this.theme.applyColor(
                    hasLine ? `${String(lineIdx + 1).padStart(gutterW - 1)} ` : ' '.repeat(gutterW),
                    'muted'
                )
                : '';

            if (!hasLine) {
                rows.push(AnsiUtils.fit(gutter + ' '.repeat(textW), innerW));
                continue;
            }

            if (isEmpty && r === 0 && this.placeholder && !this.state.focused) {
                const ph = this.theme.applyColor(AnsiUtils.truncate(this.placeholder, textW, '…'), 'muted');
                rows.push(AnsiUtils.fit(gutter + ph, innerW));
                continue;
            }

            const line = this.lines[lineIdx];
            const slice = this.wrap
                ? AnsiUtils.truncate(line, textW)
                : line.slice(this.scrollX, this.scrollX + textW);

            let renderedLine = slice;
            if (this.state.focused && lineIdx === this.cursorLine) {
                const relCol = this.wrap ? this.cursorCol : this.cursorCol - this.scrollX;
                if (relCol >= 0 && relCol < textW) {
                    const before = slice.slice(0, relCol);
                    const ch = relCol < slice.length ? slice[relCol] : ' ';
                    const after = relCol < slice.length ? slice.slice(relCol + 1) : '';
                    renderedLine = before + AnsiUtils.reverse() + ch + AnsiUtils.reset() + after;
                }
            } else if (isEmpty && r === 0 && this.placeholder && this.state.focused) {
                const ph = this.theme.applyColor(AnsiUtils.truncate(this.placeholder.slice(1), Math.max(0, textW - 1), '…'), 'muted');
                renderedLine = AnsiUtils.reverse() + (this.placeholder[0] ?? ' ') + AnsiUtils.reset() + ph;
            }

            rows.push(AnsiUtils.fit(gutter + AnsiUtils.fit(renderedLine, textW), innerW));
        }

        if (!bordered) {
            this.markClean();
            return fitFrame(rows, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const title = this.title ? ` ${AnsiUtils.truncate(this.title, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(title));
        const out: string[] = [];
        out.push(paint(chars.topLeft + title + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < innerH; i++) {
            out.push(paint(chars.vertical) + AnsiUtils.fit(rows[i] ?? '', innerW) + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

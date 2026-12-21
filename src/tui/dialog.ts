import { Modal, type ModalOptions } from './modal';
import type { Size, InputEvent } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';

/**
 * Dialog button configuration
 */
export interface DialogButton {
    id: string;
    label: string;
    value?: any;
    isDefault?: boolean;
    isCancel?: boolean;
    style?: 'primary' | 'secondary' | 'danger' | 'success';
    /** Single key that activates the button (case-insensitive), e.g. `'Y'`. */
    shortcut?: string;
    callback?: () => void;
}

/**
 * Predefined dialog types
 */
export type DialogType = 'alert' | 'confirm' | 'prompt' | 'custom';

/**
 * Predefined button sets
 */
export type DialogButtons = 'ok' | 'ok-cancel' | 'yes-no' | 'yes-no-cancel' | 'retry-cancel' | 'custom';

/**
 * Dialog result
 */
export interface DialogResult {
    /** Id of the activated button, e.g. `'ok'`, `'yes'`, `'cancel'`. */
    buttonId: string;
    /** The button's `value`, if any. */
    value?: any;
    /** Text entered in a prompt dialog. */
    inputValue?: string;
    /** Whether a cancel button (or Escape) resolved the dialog. */
    cancelled?: boolean;
}

/**
 * Dialog options
 */
export interface DialogOptions extends Omit<ModalOptions, 'title'> {
    type?: DialogType;
    title?: string;
    message: string;
    buttons?: DialogButtons | DialogButton[];
    /** Id of the initially selected button. */
    defaultButton?: string;
    /** Id of the button Escape activates (defaults to the one marked `isCancel`). */
    cancelButton?: string;
    inputPlaceholder?: string;
    inputDefaultValue?: string;
    /** Return `true` when valid, or an error message. */
    inputValidation?: (value: string) => boolean | string;
    icon?: string;
    iconStyle?: 'info' | 'warning' | 'error' | 'success' | 'question';
    onResult?: (result: DialogResult) => void;
}

const ICONS: Record<NonNullable<DialogOptions['iconStyle']>, string> = {
    info: 'ℹ',
    warning: '⚠',
    error: '✗',
    success: '✓',
    question: '?'
};

/**
 * Word-wrap text to `width` columns, keeping explicit line breaks.
 */
function wrapText(text: string, width: number): string[] {
    if (width <= 0) return [];
    const result: string[] = [];
    for (const paragraph of text.split('\n')) {
        if (AnsiUtils.visibleLength(paragraph) <= width) {
            result.push(paragraph);
            continue;
        }
        let line = '';
        for (const word of paragraph.split(' ')) {
            const candidate = line ? `${line} ${word}` : word;
            if (AnsiUtils.visibleLength(candidate) <= width) {
                line = candidate;
                continue;
            }
            if (line) result.push(line);
            // Hard-break words longer than the line
            let rest = word;
            while (AnsiUtils.visibleLength(rest) > width) {
                result.push(rest.slice(0, width));
                rest = rest.slice(width);
            }
            line = rest;
        }
        result.push(line);
    }
    return result;
}

interface ContentLayout {
    lines: string[];
    /** Row of the button bar within the content area. */
    buttonRow: number;
    /** Column ranges `[start, end)` of each button within the content area. */
    buttonRanges: Array<[number, number]>;
}

/**
 * Dialog component - a modal with a message, optional text input and a row
 * of buttons. Resolve it with the keyboard (Tab/arrows, Enter, Escape,
 * shortcut keys) or the mouse.
 *
 * Results are delivered to `options.onResult`, `setOnResult()` and the
 * promise returned by `showAsync()`.
 */
export class Dialog extends Modal {
    protected dialogOptions: DialogOptions;
    private dialogButtons: DialogButton[];
    private selectedButtonIndex: number;
    private inputValue: string;
    private cursorPosition: number;
    private inputError?: string;
    /** Height computed from the content, when no size was given; grows to fit long errors. */
    private autoHeight?: number;
    private resultCallback?: (result: DialogResult) => void;
    private pendingResolvers: Array<(result: DialogResult) => void>;

    /**
     * @param id unique component id
     * @param options dialog options
     * @param size explicit size; by default the dialog sizes itself to its content
     */
    constructor(
        id: string,
        options: DialogOptions,
        size?: Size
    ) {
        const type = options.type ?? 'alert';
        const modalOptions: ModalOptions = {
            ...options,
            title: options.title ?? Dialog.getDefaultTitle(type),
            closable: false, // dialogs are resolved through their buttons
            escapeToClose: false // handled by the dialog itself
        };

        super(id, modalOptions, size ?? Dialog.calculateDialogSize({ ...options, type }));
        this.autoHeight = size ? undefined : this.size.height;

        this.dialogOptions = {
            buttons: 'ok',
            ...options,
            type
        };

        this.dialogButtons = this.createButtons();
        this.selectedButtonIndex = this.findDefaultButtonIndex();
        this.inputValue = options.inputDefaultValue ?? '';
        this.cursorPosition = this.inputValue.length;
        this.pendingResolvers = [];
    }

    /**
     * Default title for a dialog type.
     */
    private static getDefaultTitle(type: DialogType): string {
        switch (type) {
            case 'alert':
                return 'Alert';
            case 'confirm':
                return 'Confirm';
            case 'prompt':
                return 'Input';
            default:
                return 'Dialog';
        }
    }

    /**
     * Size that fits the message, input and buttons.
     */
    private static calculateDialogSize(options: DialogOptions): Size {
        // Prompts get extra room for the input field and validation messages
        const minWidth = options.type === 'prompt' ? 40 : 30;
        const maxWidth = 60;

        const messageLines = options.message.split('\n');
        const longest = Math.max(0, ...messageLines.map(line => AnsiUtils.visibleLength(line)));
        const iconWidth = options.icon || options.iconStyle ? 3 : 0;
        const buttons = Dialog.resolveButtons(options.buttons ?? 'ok');
        const buttonsWidth = buttons.reduce((sum, btn) => sum + btn.label.length + 4, 0) + 2 * (buttons.length - 1);
        const width = Math.max(
            Math.min(maxWidth, Math.max(minWidth, longest + iconWidth + 6)),
            buttonsWidth + 4
        );

        const wrapped = wrapText(options.message, width - 6 - iconWidth).length;
        // borders + blank + message + blank + [input + error] + buttons + blank
        const height = 2 + 1 + wrapped + 1 + (options.type === 'prompt' ? 2 : 0) + 1 + 1;

        return { width, height };
    }

    /**
     * Build buttons from the preset or custom list.
     */
    private createButtons(): DialogButton[] {
        return Dialog.resolveButtons(this.dialogOptions.buttons);
    }

    /**
     * Expand a button preset (or custom list) into buttons.
     */
    private static resolveButtons(buttons: DialogOptions['buttons']): DialogButton[] {
        if (Array.isArray(buttons)) {
            return buttons.length > 0 ? buttons : [{ id: 'ok', label: 'OK', isDefault: true }];
        }

        switch (buttons) {
            case 'ok-cancel':
                return [
                    { id: 'ok', label: 'OK', isDefault: true, style: 'primary' },
                    { id: 'cancel', label: 'Cancel', isCancel: true, style: 'secondary' }
                ];
            case 'yes-no':
                return [
                    { id: 'yes', label: 'Yes', isDefault: true, style: 'primary', shortcut: 'Y' },
                    { id: 'no', label: 'No', isCancel: true, style: 'secondary', shortcut: 'N' }
                ];
            case 'yes-no-cancel':
                return [
                    { id: 'yes', label: 'Yes', isDefault: true, style: 'primary', shortcut: 'Y' },
                    { id: 'no', label: 'No', style: 'secondary', shortcut: 'N' },
                    { id: 'cancel', label: 'Cancel', isCancel: true, style: 'secondary', shortcut: 'C' }
                ];
            case 'retry-cancel':
                return [
                    { id: 'retry', label: 'Retry', isDefault: true, style: 'primary', shortcut: 'R' },
                    { id: 'cancel', label: 'Cancel', isCancel: true, style: 'secondary', shortcut: 'C' }
                ];
            case 'ok':
            default:
                return [
                    { id: 'ok', label: 'OK', isDefault: true, style: 'primary' }
                ];
        }
    }

    private findDefaultButtonIndex(): number {
        const defaultButton = this.dialogOptions.defaultButton;
        if (defaultButton) {
            const index = this.dialogButtons.findIndex(btn => btn.id === defaultButton);
            if (index >= 0) return index;
        }
        const defaultIndex = this.dialogButtons.findIndex(btn => btn.isDefault);
        return defaultIndex >= 0 ? defaultIndex : 0;
    }

    private findCancelButtonIndex(): number {
        const { cancelButton } = this.dialogOptions;
        if (cancelButton) {
            const index = this.dialogButtons.findIndex(btn => btn.id === cancelButton);
            if (index >= 0) return index;
        }
        const index = this.dialogButtons.findIndex(btn => btn.isCancel);
        if (index >= 0) return index;
        // A single-button dialog (an alert) can always be dismissed with Escape
        return this.dialogButtons.length === 1 ? 0 : -1;
    }

    private isPrompt(): boolean {
        return this.dialogOptions.type === 'prompt';
    }

    /**
     * Register the callback that receives the dialog result. Replaces any
     * previously set callback; `options.onResult` is still called as well.
     */
    setOnResult(callback: (result: DialogResult) => void): void {
        this.resultCallback = callback;
    }

    /**
     * Get the dialog's buttons.
     */
    getButtons(): DialogButton[] {
        return [...this.dialogButtons];
    }

    /**
     * Get the currently selected button.
     */
    getSelectedButton(): DialogButton | undefined {
        return this.dialogButtons[this.selectedButtonIndex];
    }

    /**
     * Current text of a prompt dialog's input.
     */
    getInputValue(): string {
        return this.inputValue;
    }

    /**
     * Replace the text of a prompt dialog's input.
     */
    setInputValue(value: string): void {
        this.inputValue = value;
        this.cursorPosition = value.length;
        if (this.inputError !== undefined) {
            this.inputError = undefined;
            this.fitHeightToError();
        }
        this.markDirty();
    }

    // -- Input ---------------------------------------------------------------

    /**
     * Handle keyboard and mouse input while the dialog is shown.
     */
    handleInput(input: InputEvent): boolean {
        if (!this.isShown()) return false;

        const mouse = getMouseEvent(input);
        if (mouse) {
            if (mouse.action === 'press' && mouse.button === 'left') {
                const index = this.buttonAt(mouse.x, mouse.y);
                if (index >= 0) {
                    this.selectedButtonIndex = index;
                    this.activateButton(index);
                    return true;
                }
            }
            return super.handleInput(input);
        }

        if (input.type === 'paste') {
            if (this.isPrompt()) {
                const pasted = (input.text ?? '').replace(/[\r\n]+/g, ' ');
                if (pasted) {
                    this.inputValue =
                        this.inputValue.slice(0, this.cursorPosition) +
                        pasted +
                        this.inputValue.slice(this.cursorPosition);
                    this.cursorPosition += pasted.length;
                    if (this.inputError !== undefined) {
                        this.inputError = undefined;
                        this.fitHeightToError();
                    }
                    this.markDirty();
                }
            }
            return true;
        }

        if (input.type !== 'key' || !input.key) return true;

        const key = input.key;

        switch (key) {
            case 'tab':
                if (input.shift) this.selectPreviousButton();
                else this.selectNextButton();
                return true;
            case 'enter':
                this.activateButton(this.selectedButtonIndex);
                return true;
            case 'escape': {
                const cancelIndex = this.findCancelButtonIndex();
                if (cancelIndex >= 0) this.activateButton(cancelIndex);
                return true;
            }
        }

        if (this.isPrompt()) {
            this.handleTextInput(input);
            return true;
        }

        switch (key) {
            case 'left':
            case 'up':
                this.selectPreviousButton();
                return true;
            case 'right':
            case 'down':
                this.selectNextButton();
                return true;
            case 'space':
            case ' ':
                this.activateButton(this.selectedButtonIndex);
                return true;
        }

        if (key.length === 1 && !input.ctrl && !input.alt) {
            const index = this.findShortcutIndex(key);
            if (index >= 0) {
                this.selectedButtonIndex = index;
                this.activateButton(index);
            }
        }

        // Modal: swallow everything else
        return true;
    }

    /**
     * Button whose shortcut, or failing that whose label initial, matches `key`.
     */
    private findShortcutIndex(key: string): number {
        const upper = key.toUpperCase();
        const byShortcut = this.dialogButtons.findIndex(btn =>
            btn.shortcut !== undefined && btn.shortcut.length === 1 && btn.shortcut.toUpperCase() === upper
        );
        if (byShortcut >= 0) return byShortcut;
        return this.dialogButtons.findIndex(btn => !btn.shortcut && btn.label.charAt(0).toUpperCase() === upper);
    }

    /**
     * Edit the prompt text.
     */
    private handleTextInput(input: InputEvent): void {
        const value = this.inputValue;
        switch (input.key) {
            case 'backspace':
                if (this.cursorPosition > 0) {
                    this.inputValue = value.slice(0, this.cursorPosition - 1) + value.slice(this.cursorPosition);
                    this.cursorPosition--;
                }
                break;
            case 'delete':
                if (this.cursorPosition < value.length) {
                    this.inputValue = value.slice(0, this.cursorPosition) + value.slice(this.cursorPosition + 1);
                }
                break;
            case 'left':
                this.cursorPosition = Math.max(0, this.cursorPosition - 1);
                break;
            case 'right':
                this.cursorPosition = Math.min(value.length, this.cursorPosition + 1);
                break;
            case 'home':
                this.cursorPosition = 0;
                break;
            case 'end':
                this.cursorPosition = value.length;
                break;
            default: {
                if (input.ctrl || input.alt || !input.key) return;
                const char = input.key === 'space' ? ' ' : input.key;
                if ([...char].length !== 1) return;
                this.inputValue = value.slice(0, this.cursorPosition) + char + value.slice(this.cursorPosition);
                this.cursorPosition += char.length;
            }
        }
        if (this.inputError !== undefined) {
            this.inputError = undefined;
            this.fitHeightToError();
        }
        this.markDirty();
    }

    /**
     * Grow an auto-sized prompt so a multi-line validation message fits, and
     * shrink it back when the message goes away.
     */
    private fitHeightToError(): void {
        if (this.autoHeight === undefined) return;
        const wrapWidth = Math.max(1, this.size.width - 2 - 4);
        const extra = this.inputError ? Math.max(0, wrapText(this.inputError, wrapWidth).length - 1) : 0;
        const height = this.autoHeight + extra;
        if (height !== this.size.height) {
            this.setSize({ width: this.size.width, height });
            this.center();
        }
    }

    private selectNextButton(): void {
        this.selectedButtonIndex = (this.selectedButtonIndex + 1) % this.dialogButtons.length;
        this.markDirty();
    }

    private selectPreviousButton(): void {
        const count = this.dialogButtons.length;
        this.selectedButtonIndex = (this.selectedButtonIndex - 1 + count) % count;
        this.markDirty();
    }

    /**
     * Activate a button: validate prompt input (except for cancel), hide the
     * dialog and deliver the result.
     */
    private activateButton(index: number): void {
        if (index < 0 || index >= this.dialogButtons.length) return;

        const button = this.dialogButtons[index];
        const cancelled = index === this.findCancelButtonIndex() && (button.isCancel || button.id === this.dialogOptions.cancelButton);

        if (this.isPrompt() && !cancelled && this.dialogOptions.inputValidation) {
            const outcome = this.dialogOptions.inputValidation(this.inputValue);
            if (outcome !== true) {
                this.inputError = typeof outcome === 'string' ? outcome : 'Invalid input';
                this.fitHeightToError();
                this.markDirty();
                return;
            }
        }

        const result: DialogResult = {
            buttonId: button.id,
            value: button.value,
            inputValue: this.isPrompt() ? this.inputValue : undefined,
            cancelled: !!cancelled
        };

        this.hide();

        button.callback?.();
        this.dialogOptions.onResult?.(result);
        this.resultCallback?.(result);

        const resolvers = this.pendingResolvers;
        this.pendingResolvers = [];
        resolvers.forEach(resolve => resolve(result));
    }

    /**
     * Show the dialog and resolve with the result once a button is activated.
     */
    showAsync(): Promise<DialogResult> {
        return new Promise((resolve) => {
            this.pendingResolvers.push(resolve);
            this.show();
        });
    }

    // -- Rendering -----------------------------------------------------------

    private iconChar(): string | null {
        if (this.dialogOptions.icon) return this.dialogOptions.icon;
        if (this.dialogOptions.iconStyle) return ICONS[this.dialogOptions.iconStyle];
        return null;
    }

    private renderButton(button: DialogButton, selected: boolean): string {
        let label = `[ ${button.label} ]`;
        switch (button.style) {
            case 'primary':
                label = AnsiUtils.setForegroundColor(4) + label + AnsiUtils.reset();
                break;
            case 'danger':
                label = AnsiUtils.setForegroundColor(1) + label + AnsiUtils.reset();
                break;
            case 'success':
                label = AnsiUtils.setForegroundColor(2) + label + AnsiUtils.reset();
                break;
        }
        return selected ? AnsiUtils.reverse() + label + AnsiUtils.reset() : label;
    }

    /**
     * Lay out message, input and buttons in the content area.
     */
    private layoutContent(width: number, height: number): ContentLayout {
        const top: string[] = [''];

        // Message with optional icon
        const icon = this.iconChar();
        const indent = '  ';
        const iconPrefix = icon ? `${icon}  ` : '';
        const textWidth = Math.max(1, width - indent.length * 2 - AnsiUtils.visibleLength(iconPrefix));
        wrapText(this.dialogOptions.message, textWidth).forEach((line, i) => {
            const prefix = i === 0 ? iconPrefix : ' '.repeat(AnsiUtils.visibleLength(iconPrefix));
            top.push(indent + prefix + line);
        });
        top.push('');

        // Prompt input
        if (this.isPrompt()) {
            const fieldWidth = Math.max(3, width - indent.length * 2 - 2);
            let text = this.inputValue;
            let cursor = this.cursorPosition;
            // Scroll so the cursor stays visible
            if (cursor >= fieldWidth) {
                const offset = cursor - fieldWidth + 1;
                text = text.slice(offset);
                cursor -= offset;
            }
            let field: string;
            if (!text && this.dialogOptions.inputPlaceholder) {
                field = AnsiUtils.reverse() + ' ' + AnsiUtils.reset() +
                    AnsiUtils.dim() + AnsiUtils.truncate(this.dialogOptions.inputPlaceholder, fieldWidth - 1) + AnsiUtils.reset();
            } else {
                const before = text.slice(0, cursor);
                const at = text[cursor] ?? ' ';
                const after = text.slice(cursor + 1);
                field = before + AnsiUtils.reverse() + at + AnsiUtils.reset() + after;
            }
            top.push(indent + '[' + AnsiUtils.fit(field, fieldWidth) + ']');
            if (this.inputError) {
                for (const line of wrapText(this.inputError, Math.max(1, width - indent.length * 2))) {
                    top.push(indent + AnsiUtils.setForegroundColor(1) + line + AnsiUtils.reset());
                }
            } else {
                top.push('');
            }
        }

        // Button bar, centered
        const rendered = this.dialogButtons.map((btn, i) => this.renderButton(btn, i === this.selectedButtonIndex));
        const widths = this.dialogButtons.map(btn => btn.label.length + 4);
        const gap = 2;
        const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
        let col = Math.max(0, Math.floor((width - total) / 2));
        const buttonRanges: Array<[number, number]> = [];
        let buttonLine = ' '.repeat(col);
        rendered.forEach((text, i) => {
            if (i > 0) {
                buttonLine += ' '.repeat(gap);
                col += gap;
            }
            buttonRanges.push([col, col + widths[i]]);
            buttonLine += text;
            col += widths[i];
        });

        // Keep the buttons visible when space is short: trim the top part
        const bottomCount = 2; // buttons + trailing blank
        const room = Math.max(0, height - bottomCount);
        const visibleTop = top.slice(0, room);
        const lines = [...visibleTop, buttonLine, ''];
        while (lines.length < height) lines.splice(visibleTop.length, 0, '');

        return {
            lines: lines.slice(0, height),
            buttonRow: lines.indexOf(buttonLine),
            buttonRanges
        };
    }

    /**
     * Index of the button at an absolute screen position, or -1.
     */
    private buttonAt(x: number, y: number): number {
        const layout = this.layoutContent(this.size.width - 2, this.size.height - 2);
        const relX = x - this.position.x - 1;
        const relY = y - this.position.y - 1;
        if (relY !== layout.buttonRow) return -1;
        return layout.buttonRanges.findIndex(([start, end]) => relX >= start && relX < end);
    }

    /**
     * Render the dialog body.
     */
    protected renderContent(width: number, height: number): string[] {
        return this.layoutContent(width, height).lines;
    }
}

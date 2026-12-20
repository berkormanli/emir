import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame } from '../../render-utils';
import { SchemaValidator, FormSchema, FieldSchema, ValidationResult } from './schema-validator';
import { DatePicker } from './date-picker';
import { ColorPicker } from './color-picker';
import { RichTextEditor } from './rich-text-editor';
import { Cell, CellStyle, cellsToString, chars, drawBox, paint } from './paint';

export interface FormData {
    [key: string]: any;
}

type FocusKey = string;
const SUBMIT: FocusKey = '\u0000submit';
const RESET: FocusKey = '\u0000reset';

const TEXT_TYPES = new Set<FieldSchema['type']>(['text', 'email', 'password', 'number']);

interface Block {
    key: FocusKey;
    lines: string[];
}

/**
 * A form built from a schema, with validation and conditional fields.
 *
 * Keys: Tab / Shift+Tab (and Up/Down on simple fields) move between fields and
 * the buttons; Enter moves on (and submits from the last field); Space toggles
 * checkboxes; Left/Right change select and radio values. Date, color and rich
 * text fields use the keys of their own components.
 */
export class EnhancedForm extends BaseComponent {
    private validator: SchemaValidator;
    private data: FormData;
    /** Interactive child components for date, color and rich text fields. */
    private fieldComponents: Map<string, BaseComponent> = new Map();
    /** Editing text and cursor of text-like fields (text, email, password, number). */
    private textState: Map<string, { text: string; cursor: number }> = new Map();
    private validationResult: ValidationResult | null = null;
    private focusKey: FocusKey | null = null;
    private scrollTop = 0;
    private touched: Set<string> = new Set();
    private submitAttempted = false;
    private theme: ThemeManager;
    private conditionalVisibility: Map<string, boolean> = new Map();
    private conditionalEnabled: Map<string, boolean> = new Map();
    private conditionalRequired: Map<string, boolean> = new Map();

    constructor(
        id: string,
        position: Position,
        size: Size,
        schema: FormSchema
    ) {
        super(id, position, size);
        this.validator = new SchemaValidator(schema);
        this.data = this.validator.createEmptyData();
        this.theme = ThemeManager.getInstance();
        this.createFieldComponents();
        this.updateFieldComponents();
        this.updateConditionals();
        this.validate();
    }

    private createFieldComponents(): void {
        const schema = this.validator.getSchema();
        for (const field of schema.fields) {
            const id = `${this.id}-${field.name}`;
            switch (field.type) {
                case 'date':
                    this.fieldComponents.set(field.name, new DatePicker(id, { x: 0, y: 0 }, { width: Math.min(30, this.size.width), height: 1 }));
                    break;
                case 'color':
                    this.fieldComponents.set(field.name, new ColorPicker(id, { x: 0, y: 0 }, { width: Math.min(40, this.size.width), height: 1 }));
                    break;
                case 'textarea':
                case 'rich':
                    this.fieldComponents.set(field.name, new RichTextEditor(id, { x: 0, y: 0 }, { width: this.size.width, height: 3 }, {
                        placeholder: field.placeholder ?? ''
                    }));
                    break;
            }
        }
    }

    setData(data: FormData): void {
        this.data = { ...this.data, ...data };
        this.updateFieldComponents();
        this.updateConditionals();
        this.validate();
        this.markDirty();
    }

    getData(): FormData {
        const data: FormData = { ...this.data };
        for (const [fieldName, component] of this.fieldComponents) {
            data[fieldName] = this.componentValue(component);
        }
        return data;
    }

    private componentValue(component: BaseComponent): any {
        if (component instanceof DatePicker) {
            const date = component.getSelectedDate();
            return date ? date.toISOString() : null;
        } else if (component instanceof ColorPicker) {
            return component.getColorString();
        } else if (component instanceof RichTextEditor) {
            return component.getText();
        }
        return undefined;
    }

    validate(): ValidationResult {
        const data = this.getData();
        const result = this.validator.validate(data);
        const errors: Record<string, string[]> = {};
        for (const field of this.validator.getSchema().fields) {
            // Hidden or disabled fields don't block the form
            if (!this.isFieldVisible(field) || !this.isFieldEnabled(field)) continue;
            const fieldErrors = [...(result.errors[field.name] ?? [])];
            if (this.conditionalRequired.get(field.name) && isEmpty(data[field.name]) && fieldErrors.length === 0) {
                fieldErrors.push(`${field.label} is required`);
            }
            if (fieldErrors.length) errors[field.name] = fieldErrors;
        }
        this.validationResult = { valid: Object.keys(errors).length === 0, errors, warnings: result.warnings };
        this.markDirty();
        return this.validationResult;
    }

    isValid(): boolean {
        return this.validationResult?.valid ?? true;
    }

    getErrors(): Record<string, string[]> {
        return this.validationResult?.errors ?? {};
    }

    private updateFieldComponents(): void {
        for (const field of this.validator.getSchema().fields) {
            const value = this.data[field.name];
            const component = this.fieldComponents.get(field.name);
            if (component instanceof DatePicker) {
                const date = value ? new Date(value) : null;
                component.setSelectedDate(date && !isNaN(date.getTime()) ? date : null);
            } else if (component instanceof ColorPicker) {
                if (value) component.setColor(String(value));
            } else if (component instanceof RichTextEditor) {
                component.setText(value == null ? '' : String(value));
            } else if (TEXT_TYPES.has(field.type)) {
                const text = value == null ? '' : String(value);
                this.textState.set(field.name, { text, cursor: text.length });
            }
        }
    }

    private updateConditionals(): void {
        const results = this.validator.evaluateConditionals(this.getData());

        this.conditionalVisibility.clear();
        this.conditionalEnabled.clear();
        this.conditionalRequired.clear();

        for (const [fieldName, conditions] of results) {
            if (conditions.show !== undefined) this.conditionalVisibility.set(fieldName, conditions.show);
            if (conditions.enable !== undefined) this.conditionalEnabled.set(fieldName, conditions.enable);
            if (conditions.required !== undefined) this.conditionalRequired.set(fieldName, conditions.required);
        }

        this.markDirty();
    }

    private isFieldVisible(field: FieldSchema): boolean {
        return this.conditionalVisibility.get(field.name) ?? !field.hidden;
    }

    private isFieldEnabled(field: FieldSchema): boolean {
        return this.conditionalEnabled.get(field.name) ?? !field.disabled;
    }

    private isRequired(field: FieldSchema): boolean {
        return !!this.conditionalRequired.get(field.name) || !!field.validation?.some((r) => r.type === 'required');
    }

    private visibleFields(): FieldSchema[] {
        return this.validator.getSchema().fields.filter((f) => this.isFieldVisible(f));
    }

    private submitText(): string {
        return this.validator.getSchema().submitText || 'Submit';
    }

    private resetText(): string | null {
        const schema = this.validator.getSchema();
        return schema.showReset ? (schema.resetText || 'Reset') : null;
    }

    /** Focus stops in order: enabled visible fields, then the buttons. */
    private focusOrder(): FocusKey[] {
        const keys = this.visibleFields().filter((f) => this.isFieldEnabled(f)).map((f) => f.name);
        keys.push(SUBMIT);
        if (this.resetText()) keys.push(RESET);
        return keys;
    }

    private currentFocus(): FocusKey {
        const order = this.focusOrder();
        if (this.focusKey === null || !order.includes(this.focusKey)) {
            this.focusKey = order[0];
        }
        return this.focusKey;
    }

    private setFocus(key: FocusKey): void {
        this.focusKey = key;
        this.syncChildFocus();
        this.markDirty();
    }

    /** Give keyboard focus to the child component of the focused field, if any. */
    private syncChildFocus(): void {
        const active = this.state.focused ? this.currentFocus() : null;
        for (const [name, component] of this.fieldComponents) {
            if (name === active) component.focus();
            else component.blur();
        }
    }

    protected onFocus(): void {
        this.syncChildFocus();
    }

    protected onBlur(): void {
        this.syncChildFocus();
    }

    /** Move focus by `direction`; false when it would leave the form. */
    private navigateField(direction: number): boolean {
        const order = this.focusOrder();
        const index = order.indexOf(this.currentFocus()) + direction;
        if (index < 0 || index >= order.length) return false;
        this.setFocus(order[index]);
        return true;
    }

    handleInput(input: InputEvent): boolean {
        if (input.type !== 'key' || !input.key) return false;

        const key = this.currentFocus();
        const field = this.validator.getField(key);
        const component = field ? this.fieldComponents.get(field.name) : undefined;

        if (input.key === 'tab') {
            // The color picker cycles its modes with Tab and lets go after the last one
            if (component instanceof ColorPicker && component.handleInput(input)) {
                this.markDirty();
                return true;
            }
            return this.navigateField(input.shift ? -1 : 1);
        }

        if (field && component) {
            if (component.handleInput(input)) {
                this.fieldChanged(field);
                return true;
            }
        } else if (field && this.handleFieldKey(field, input)) {
            this.fieldChanged(field);
            return true;
        }

        if (key === SUBMIT || key === RESET) {
            if (input.key === 'enter' || input.key === 'space') {
                if (key === SUBMIT) this.submit();
                else this.reset();
                return true;
            }
            if (input.key === 'left') return this.navigateField(-1);
            if (input.key === 'right') return this.navigateField(1);
        }

        switch (input.key) {
            case 'enter':
            case 'Return': {
                const fields = this.focusOrder().filter((k) => k !== SUBMIT && k !== RESET);
                if (field && fields[fields.length - 1] === field.name) {
                    this.submit();
                    return true;
                }
                return this.navigateField(1);
            }
            case 'up':
                return this.navigateField(-1);
            case 'down':
                return this.navigateField(1);
        }

        return false;
    }

    private fieldChanged(field: FieldSchema): void {
        const component = this.fieldComponents.get(field.name);
        if (component) this.data[field.name] = this.componentValue(component);
        this.touched.add(field.name);
        this.updateConditionals();
        this.validate();
        this.markDirty();
    }

    /** Keys for fields drawn by the form itself. */
    private handleFieldKey(field: FieldSchema, input: InputEvent): boolean {
        const key = input.key!;
        switch (field.type) {
            case 'checkbox':
                if (key === 'space' || (key === 'x' && !input.ctrl && !input.alt)) {
                    this.data[field.name] = !this.data[field.name];
                    return true;
                }
                return false;

            case 'select':
            case 'radio': {
                const options = field.options ?? [];
                if (options.length === 0) return false;
                let index = options.findIndex((o) => o.value === this.data[field.name]);
                if (key === 'left') index = index <= 0 ? options.length - 1 : index - 1;
                else if (key === 'right' || key === 'space') index = (index + 1) % options.length;
                else return false;
                this.data[field.name] = options[index].value;
                return true;
            }
        }

        if (!TEXT_TYPES.has(field.type)) return false;
        const state = this.textState.get(field.name) ?? { text: '', cursor: 0 };
        this.textState.set(field.name, state);
        const { text, cursor } = state;

        switch (key) {
            case 'backspace':
                if (cursor === 0) return true;
                state.text = text.slice(0, cursor - 1) + text.slice(cursor);
                state.cursor--;
                break;
            case 'delete':
                if (cursor >= text.length) return true;
                state.text = text.slice(0, cursor) + text.slice(cursor + 1);
                break;
            case 'left':
                state.cursor = Math.max(0, cursor - 1);
                this.markDirty();
                return true;
            case 'right':
                state.cursor = Math.min(text.length, cursor + 1);
                this.markDirty();
                return true;
            case 'home':
                state.cursor = 0;
                this.markDirty();
                return true;
            case 'end':
                state.cursor = text.length;
                this.markDirty();
                return true;
            default: {
                const ch = key === 'space' ? ' ' : key;
                if ([...ch].length !== 1 || input.ctrl || input.alt) return false;
                if (field.type === 'number' && !/^[\d.\-]$/.test(ch)) return false;
                state.text = text.slice(0, cursor) + ch + text.slice(cursor);
                state.cursor += ch.length;
            }
        }

        if (field.type === 'number') {
            const trimmed = state.text.trim();
            const parsed = Number(trimmed);
            this.data[field.name] = trimmed === '' ? null : (Number.isFinite(parsed) ? parsed : trimmed);
        } else {
            this.data[field.name] = state.text;
        }
        return true;
    }

    submit(): boolean {
        this.submitAttempted = true;
        const result = this.validate();
        if (result.valid) {
            this.onSubmit(this.getData());
            return true;
        }
        this.firstErrorField();
        return false;
    }

    reset(): void {
        this.data = this.validator.createEmptyData();
        this.updateFieldComponents();
        this.touched.clear();
        this.submitAttempted = false;
        this.updateConditionals();
        this.validate();
        this.focusKey = null;
        this.scrollTop = 0;
        this.syncChildFocus();
        this.onReset();
        this.markDirty();
    }

    private firstErrorField(): void {
        const errors = this.getErrors();
        const first = this.focusOrder().find((k) => errors[k]);
        if (first) this.setFocus(first);
    }

    protected onSubmit(data: FormData): void {
    }

    protected onReset(): void {
    }

    // ---- rendering --------------------------------------------------------

    render(): string {
        const { width, height } = this.size;
        const focus = this.state.focused ? this.currentFocus() : null;

        // Button bar at the bottom, a rule above it when there is room
        const footer: string[] = [];
        if (height >= 2) footer.push(this.renderButtons(width, focus));
        if (height >= 6) footer.unshift(paint((this.theme.isUnicodeSupported() ? '─' : '-').repeat(width), { fg: 'border', dim: true }));
        const area = Math.max(0, height - footer.length);

        let blocks = this.buildBlocks(width, focus);
        let total = countLines(blocks);
        const scrollbar = total > area && width > 10;
        if (scrollbar) {
            blocks = this.buildBlocks(width - 1, focus);
            total = countLines(blocks);
        }

        // Keep the focused field in view
        let start = 0;
        const ranges = new Map<FocusKey, [number, number]>();
        for (const block of blocks) {
            ranges.set(block.key, [start, start + block.lines.length]);
            start += block.lines.length;
        }
        const range = focus ? ranges.get(focus) : undefined;
        if (range) {
            if (range[1] > this.scrollTop + area) this.scrollTop = range[1] - area;
            if (range[0] < this.scrollTop) this.scrollTop = range[0];
        }
        this.scrollTop = Math.max(0, Math.min(this.scrollTop, Math.max(0, total - area)));

        const all = blocks.flatMap((b) => b.lines);
        let lines = all.slice(this.scrollTop, this.scrollTop + area);
        while (lines.length < area) lines.push('');
        if (scrollbar) lines = this.addScrollbar(lines, width, total, area);

        this.positionChildren(blocks);
        this.markClean();
        return fitFrame([...lines, ...footer], width, height);
    }

    private addScrollbar(lines: string[], width: number, total: number, area: number): string[] {
        const unicode = this.theme.isUnicodeSupported();
        const thumbSize = Math.max(1, Math.round((area / total) * area));
        const thumbStart = Math.round((this.scrollTop / Math.max(1, total - area)) * (area - thumbSize));
        return lines.map((line, i) => {
            const thumb = i >= thumbStart && i < thumbStart + thumbSize;
            const ch = thumb ? paint(unicode ? '┃' : '#', { fg: 'textSecondary' }) : paint(unicode ? '│' : '|', { fg: 'border', dim: true });
            return AnsiUtils.fit(line, width - 1) + ch;
        });
    }

    /** Child positions follow the rows they are drawn on (for mouse hit testing). */
    private positionChildren(blocks: Block[]): void {
        let row = 0;
        for (const block of blocks) {
            const component = this.fieldComponents.get(block.key);
            if (component) {
                component.setPosition({ x: this.position.x + 2, y: this.position.y + row + 1 - this.scrollTop });
            }
            row += block.lines.length;
        }
    }

    private buildBlocks(width: number, focus: FocusKey | null): Block[] {
        const blocks: Block[] = [];
        const fields = this.visibleFields();
        fields.forEach((field, i) => {
            const lines = this.renderField(field, width, focus === field.name);
            if (i < fields.length - 1) lines.push('');
            blocks.push({ key: field.name, lines });
        });
        return blocks;
    }

    private renderField(field: FieldSchema, width: number, focused: boolean): string[] {
        const enabled = this.isFieldEnabled(field);
        const unicode = this.theme.isUnicodeSupported();
        const errors = this.getErrors()[field.name];
        const showError = !!errors?.length && enabled && (this.touched.has(field.name) || this.submitAttempted);
        const inner = Math.max(1, width - 2);
        const accent = focused ? paint(unicode ? '▌' : '>', { fg: 'focus' }) + ' ' : '  ';
        const body: string[] = [];

        const label = field.label + (this.isRequired(field) ? ' *' : '');
        const labelStyle: CellStyle = !enabled ? { fg: 'textDisabled', dim: true }
            : focused ? { fg: 'focus', bold: true }
            : showError ? { fg: 'error' } : { fg: 'textSecondary' };
        const labelLine = AnsiUtils.truncate(paint(label, labelStyle), inner, '…');

        if (field.type === 'checkbox') {
            const checked = !!this.data[field.name];
            const mark = checked ? (unicode ? '✔' : 'x') : ' ';
            const box = paint('[', { fg: focused ? 'focus' : 'border' }) + paint(mark, { fg: 'success', bold: true }) + paint(']', { fg: focused ? 'focus' : 'border' });
            body.push(box + ' ' + paint(label, labelStyle));
        } else {
            body.push(labelLine);
            body.push(...this.renderControl(field, inner, focused, enabled, showError));
        }

        if (showError) {
            body.push(paint(`${unicode ? '✖' : 'x'} ${errors![0]}`, { fg: 'error' }));
        } else if (field.description) {
            body.push(paint(field.description, { fg: 'textSecondary', dim: true }));
        }

        return body.map((line) => {
            const fitted = AnsiUtils.truncate(line, inner, '…');
            return accent + (enabled ? fitted : paint(AnsiUtils.stripAnsi(fitted), { fg: 'textDisabled', dim: true }));
        });
    }

    private renderControl(field: FieldSchema, width: number, focused: boolean, enabled: boolean, error: boolean): string[] {
        const component = this.fieldComponents.get(field.name);
        const bracket: CellStyle = { fg: focused ? 'focus' : error ? 'error' : 'border' };

        if (component instanceof DatePicker) {
            const open = component.isCalendarOpen();
            component.setSize({
                width: open ? Math.min(width, component.getCalendarWidth() + 6) : width,
                height: open ? component.getCalendarHeight() : 1
            });
            return component.render().split('\n');
        }
        if (component instanceof ColorPicker) {
            component.setSize({ width: Math.min(width, 44), height: focused ? 9 : 1 });
            return component.render().split('\n');
        }
        if (component instanceof RichTextEditor) {
            const rows = this.size.height >= 20 ? 4 : 3;
            component.setSize({ width: Math.max(1, width - 4), height: rows });
            const content = component.render().split('\n').map((line) => ' ' + line + ' ');
            return drawBox(content, width, rows + 2, { focused });
        }

        if (field.type === 'select') {
            const option = (field.options ?? []).find((o) => o.value === this.data[field.name]);
            const unicode = this.theme.isUnicodeSupported();
            const text = option ? paint(option.label, focused ? { bold: true } : {}) : paint(field.placeholder ?? 'Select…', { fg: 'textSecondary', dim: true });
            const arrows = focused ? paint(unicode ? '‹›' : '<>', { fg: 'focus' }) : paint(unicode ? '▾' : 'v', { fg: 'textSecondary' });
            const innerW = Math.max(1, width - 2);
            const arrowW = AnsiUtils.visibleLength(arrows);
            const content = AnsiUtils.fit(text, Math.max(0, innerW - arrowW - 1)) + ' ' + arrows;
            return [paint('[', bracket) + AnsiUtils.fit(content, innerW) + paint(']', bracket)];
        }

        if (field.type === 'radio') {
            const unicode = this.theme.isUnicodeSupported();
            const parts = (field.options ?? []).map((o) => {
                const on = o.value === this.data[field.name];
                const dot = on ? (unicode ? '◉' : '(*)') : (unicode ? '○' : '( )');
                return paint(dot, { fg: on ? 'focus' : 'textSecondary' }) + ' ' + paint(o.label, on ? { bold: true } : {});
            });
            return [parts.join('  ')];
        }

        // Text-like fields: [value with cursor   ]
        const state = this.textState.get(field.name) ?? { text: '', cursor: 0 };
        const innerW = Math.max(1, width - 2);
        const cells: Cell[] = [];
        const showCursor = focused && enabled && this.state.focused;
        if (state.text.length === 0) {
            for (const c of chars(field.placeholder ?? '')) cells.push({ ch: c.ch, style: { fg: 'textSecondary', dim: true, italic: true } });
            if (showCursor) {
                if (cells.length === 0) cells.push({ ch: ' ' });
                cells[0] = { ch: cells[0].ch, style: { reverse: true } };
            }
        } else {
            const textChars = chars(state.text);
            const cursorChar = textChars.findIndex((c) => c.index >= state.cursor);
            const display = field.type === 'password' ? '•'.repeat(textChars.length) : state.text;
            let cursorCell = -1;
            chars(display).forEach((c, k) => {
                if (showCursor && k === cursorChar) cursorCell = cells.length;
                cells.push({ ch: c.ch, style: focused ? { bold: true } : undefined });
                if (c.w === 2) cells.push({ ch: '' });
            });
            if (showCursor && cursorCell < 0) {
                cursorCell = cells.length;
                cells.push({ ch: ' ' });
            }
            if (cursorCell >= 0) cells[cursorCell] = { ch: cells[cursorCell].ch, style: { bold: true, reverse: true } };
            // Scroll so the cursor stays inside the box
            const startCell = cursorCell >= innerW ? cursorCell - innerW + 1 : 0;
            cells.splice(0, startCell);
            if (cells[0]?.ch === '') cells[0] = { ch: ' ' };
        }
        const content = cellsToString(cells.filter((c) => c.ch !== '').slice(0, innerW + 1));
        return [paint('[', bracket) + AnsiUtils.fit(content, innerW) + paint(']', bracket)];
    }

    private renderButtons(width: number, focus: FocusKey | null): string {
        const button = (key: FocusKey, text: string, primary: boolean) => {
            const active = focus === key;
            const label = ` ${text} `;
            const inner = active
                ? paint(label, { bg: 'focus', fg: 'selectionText', bold: true })
                : paint(label, primary ? { bold: true } : { fg: 'textSecondary' });
            const bracket: CellStyle = { fg: active ? 'focus' : 'border' };
            return paint('[', bracket) + inner + paint(']', bracket);
        };
        const resetText = this.resetText();
        const buttons = [button(SUBMIT, this.submitText(), true)];
        if (resetText) buttons.push(button(RESET, resetText, false));
        let line = '  ' + buttons.join('  ');
        if (AnsiUtils.visibleLength(line) > width) line = buttons.join(' ');
        if (AnsiUtils.visibleLength(line) > width) line = AnsiUtils.truncate(line, width, '…');

        // Error count after a failed submit, at the right
        const errorCount = Object.keys(this.getErrors()).length;
        if (this.submitAttempted && errorCount > 0) {
            const note = paint(`${errorCount} ${errorCount === 1 ? 'error' : 'errors'}`, { fg: 'error' });
            const room = width - AnsiUtils.visibleLength(line) - 1;
            if (room >= AnsiUtils.visibleLength(note) + 1) {
                line += ' '.repeat(room - AnsiUtils.visibleLength(note)) + note + ' ';
            }
        }
        return line;
    }
}

function countLines(blocks: Block[]): number {
    return blocks.reduce((n, b) => n + b.lines.length, 0);
}

function isEmpty(value: any): boolean {
    return value === undefined || value === null || value === '' || value === false;
}

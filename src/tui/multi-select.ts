import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface MultiSelectItem<T = string> {
    label: string;
    value: T;
    description?: string;
    disabled?: boolean;
    selected?: boolean;
}

export interface MultiSelectOptions<T = string> {
    items?: Array<string | MultiSelectItem<T>>;
    selected?: T[];
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    searchable?: boolean;
    searchPlaceholder?: string;
    showCount?: boolean;
    minSelected?: number;
    maxSelected?: number;
    onChange?: (values: T[], items: MultiSelectItem<T>[]) => void;
    onSubmit?: (values: T[], items: MultiSelectItem<T>[]) => void;
}

function normalizeItems<T>(items: Array<string | MultiSelectItem<T>>): MultiSelectItem<T>[] {
    return items.map((item) =>
        typeof item === 'string'
            ? { label: item, value: item as unknown as T }
            : { ...item }
    );
}

/**
 * Multi-selection list with Space toggling, Ctrl+A select-all, optional search filtering, and limits.
 */
export class MultiSelect<T = string> extends BaseComponent {
    private items: MultiSelectItem<T>[] = [];
    private selectedValues: Set<T> = new Set();
    private cursorIndex = 0;
    private scrollOffset = 0;
    private filterQuery = '';
    private isFiltering = false;
    private errorMessage = '';
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private searchable: boolean;
    private searchPlaceholder: string;
    private showCount: boolean;
    private minSelected?: number;
    private maxSelected?: number;
    private onChange?: (values: T[], items: MultiSelectItem<T>[]) => void;
    private onSubmit?: (values: T[], items: MultiSelectItem<T>[]) => void;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: MultiSelectOptions<T> = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 44, height: 12 }
    ) {
        super(id, position, size);
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.searchable = options.searchable ?? false;
        this.searchPlaceholder = options.searchPlaceholder ?? 'Filter...';
        this.showCount = options.showCount ?? true;
        this.minSelected = options.minSelected;
        this.maxSelected = options.maxSelected;
        this.onChange = options.onChange;
        this.onSubmit = options.onSubmit;
        this.theme = ThemeManager.getInstance();

        if (options.items) this.setItems(options.items);
        if (options.selected) this.setSelectedValues(options.selected, false);
    }

    setItems(items: Array<string | MultiSelectItem<T>>): void {
        this.items = normalizeItems(items);
        for (const item of this.items) {
            if (item.selected) this.selectedValues.add(item.value);
        }
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getItems(): readonly MultiSelectItem<T>[] {
        return this.items;
    }

    getSelectedValues(): T[] {
        return this.items.filter((i) => this.selectedValues.has(i.value)).map((i) => i.value);
    }

    getSelectedItems(): MultiSelectItem<T>[] {
        return this.items.filter((i) => this.selectedValues.has(i.value));
    }

    setSelectedValues(values: T[], emit = true): void {
        this.selectedValues = new Set(values);
        this.errorMessage = '';
        this.markDirty();
        if (emit) this.emitChange();
    }

    toggleValue(value: T): boolean {
        const item = this.items.find((i) => i.value === value);
        if (!item || item.disabled) return false;
        if (this.selectedValues.has(value)) {
            this.selectedValues.delete(value);
        } else {
            if (this.maxSelected !== undefined && this.selectedValues.size >= this.maxSelected) {
                this.errorMessage = `Select at most ${this.maxSelected}`;
                this.markDirty();
                return false;
            }
            this.selectedValues.add(value);
        }
        this.errorMessage = '';
        this.markDirty();
        this.emitChange();
        return true;
    }

    selectAll(): void {
        const visible = this.getFilteredItems().filter((i) => !i.disabled);
        for (const item of visible) {
            if (this.maxSelected !== undefined && this.selectedValues.size >= this.maxSelected) break;
            this.selectedValues.add(item.value);
        }
        this.errorMessage = '';
        this.markDirty();
        this.emitChange();
    }

    clearSelection(): void {
        this.selectedValues.clear();
        this.errorMessage = '';
        this.markDirty();
        this.emitChange();
    }

    setFilter(query: string): void {
        this.filterQuery = query;
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getFilter(): string {
        return this.filterQuery;
    }

    setOnChange(handler?: (values: T[], items: MultiSelectItem<T>[]) => void): void {
        this.onChange = handler;
    }

    setOnSubmit(handler?: (values: T[], items: MultiSelectItem<T>[]) => void): void {
        this.onSubmit = handler;
    }

    private emitChange(): void {
        this.onChange?.(this.getSelectedValues(), this.getSelectedItems());
    }

    private getFilteredItems(): MultiSelectItem<T>[] {
        if (!this.filterQuery) return this.items;
        const q = this.filterQuery.toLowerCase();
        return this.items.filter(
            (item) =>
                item.label.toLowerCase().includes(q) ||
                (item.description?.toLowerCase().includes(q) ?? false)
        );
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 3;
    }

    private getListHeight(): number {
        const bordered = this.hasBorder();
        const headerRows = !bordered && (this.title || this.showCount) ? 1 : 0;
        const searchRows = this.searchable && (this.isFiltering || this.filterQuery) ? 1 : 0;
        const errorRows = this.errorMessage ? 1 : 0;
        return Math.max(0, this.size.height - (bordered ? 2 : 0) - headerRows - searchRows - errorRows);
    }

    private ensureCursorVisible(count: number): void {
        if (count === 0) {
            this.cursorIndex = 0;
            this.scrollOffset = 0;
            return;
        }
        this.cursorIndex = Math.max(0, Math.min(count - 1, this.cursorIndex));
        const viewH = Math.max(1, this.getListHeight());
        if (this.cursorIndex < this.scrollOffset) this.scrollOffset = this.cursorIndex;
        else if (this.cursorIndex >= this.scrollOffset + viewH) {
            this.scrollOffset = this.cursorIndex - viewH + 1;
        }
    }

    private moveCursor(delta: number): void {
        const filtered = this.getFilteredItems();
        if (filtered.length === 0) return;
        this.cursorIndex = Math.max(0, Math.min(filtered.length - 1, this.cursorIndex + delta));
        this.ensureCursorVisible(filtered.length);
        this.markDirty();
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'paste') {
            if (!this.isFiltering) return false;
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) this.setFilter(this.filterQuery + clean);
            return true;
        }

        if (input.type !== 'key' || !input.key) return false;
        const key = input.key;

        if (this.isFiltering) {
            if (key === 'escape') {
                this.isFiltering = false;
                this.setFilter('');
                return true;
            }
            if (key === 'enter') {
                this.isFiltering = false;
                this.markDirty();
                return true;
            }
            if (key === 'up') {
                this.moveCursor(-1);
                return true;
            }
            if (key === 'down') {
                this.moveCursor(1);
                return true;
            }
            if (key === 'backspace') {
                this.setFilter(this.filterQuery.slice(0, -1));
                return true;
            }
            if (!input.ctrl && !input.alt && (key === 'space' || key.length === 1)) {
                this.setFilter(this.filterQuery + (key === 'space' ? ' ' : key));
                return true;
            }
            return false;
        }

        if (key === 'tab' || key === 'escape') return false;

        const filtered = this.getFilteredItems();
        const page = Math.max(1, this.getListHeight() - 1);

        if (input.ctrl && key === 'a') {
            const selectable = filtered.filter((i) => !i.disabled);
            const allSelected = selectable.length > 0 && selectable.every((i) => this.selectedValues.has(i.value));
            if (allSelected) {
                for (const item of selectable) this.selectedValues.delete(item.value);
                this.errorMessage = '';
                this.markDirty();
                this.emitChange();
            } else {
                this.selectAll();
            }
            return true;
        }

        switch (key) {
            case 'up':
            case 'k':
                this.moveCursor(-1);
                return true;
            case 'down':
            case 'j':
                this.moveCursor(1);
                return true;
            case 'pageup':
                this.moveCursor(-page);
                return true;
            case 'pagedown':
                this.moveCursor(page);
                return true;
            case 'home':
                this.cursorIndex = 0;
                this.ensureCursorVisible(filtered.length);
                this.markDirty();
                return true;
            case 'end':
                this.cursorIndex = Math.max(0, filtered.length - 1);
                this.ensureCursorVisible(filtered.length);
                this.markDirty();
                return true;
            case 'space':
            case ' ': {
                const current = filtered[this.cursorIndex];
                if (current) this.toggleValue(current.value);
                return true;
            }
            case 'enter': {
                const count = this.selectedValues.size;
                if (this.minSelected !== undefined && count < this.minSelected) {
                    this.errorMessage = `Select at least ${this.minSelected}`;
                    this.markDirty();
                    return true;
                }
                this.errorMessage = '';
                this.onSubmit?.(this.getSelectedValues(), this.getSelectedItems());
                this.markDirty();
                return true;
            }
            case '/':
                if (this.searchable) {
                    this.isFiltering = true;
                    this.markDirty();
                    return true;
                }
                return false;
            default:
                return false;
        }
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
        const filtered = this.getFilteredItems();
        const listH = this.getListHeight();
        this.ensureCursorVisible(filtered.length);

        const unicode = this.theme.isUnicodeSupported();
        const checkedGlyph = unicode ? '☑' : '[x]';
        const uncheckedGlyph = unicode ? '☐' : '[ ]';
        const countLabel = this.showCount ? `${this.selectedValues.size} selected` : '';
        const rows: string[] = [];

        if (!bordered && (this.title || countLabel)) {
            const left = this.title ? AnsiUtils.bold() + this.title + AnsiUtils.reset() : '';
            const right = countLabel ? this.theme.applyColor(countLabel, 'textSecondary') : '';
            const gap = Math.max(1, innerW - AnsiUtils.visibleLength(left) - AnsiUtils.visibleLength(right));
            rows.push(AnsiUtils.fit(left + (right ? ' '.repeat(gap) + right : ''), innerW));
        }

        if (this.searchable && (this.isFiltering || this.filterQuery)) {
            const text = this.filterQuery || this.searchPlaceholder;
            const styled = this.filterQuery ? text : this.theme.applyColor(text, 'muted');
            rows.push(AnsiUtils.fit(`/ ${styled}`, innerW));
        }

        const visible = filtered.slice(this.scrollOffset, this.scrollOffset + listH);
        if (filtered.length === 0 && listH > 0) {
            rows.push(AnsiUtils.fit(this.theme.applyColor('No matching items', 'muted'), innerW));
        } else {
            for (let i = 0; i < visible.length; i++) {
                const item = visible[i];
                const idx = this.scrollOffset + i;
                const isCursor = this.state.focused && idx === this.cursorIndex;
                const isSelected = this.selectedValues.has(item.value);
                const glyph = isSelected ? checkedGlyph : uncheckedGlyph;
                const prefix = `${isCursor ? '>' : ' '} ${glyph} `;
                const avail = Math.max(0, innerW - AnsiUtils.visibleLength(prefix));
                const desc = item.description ? ` — ${item.description}` : '';
                const body = AnsiUtils.truncate(item.label + desc, avail, '…');
                let line = AnsiUtils.fit(prefix + body, innerW);
                if (item.disabled) {
                    line = AnsiUtils.dim() + AnsiUtils.stripAnsi(line) + AnsiUtils.reset();
                } else if (isCursor) {
                    line = AnsiUtils.reverse() + line + AnsiUtils.reset();
                } else if (isSelected) {
                    line = this.theme.applyColor(prefix, 'success') + body;
                }
                rows.push(AnsiUtils.fit(line, innerW));
            }
        }

        while (rows.length < (bordered ? height - 2 : height) - (this.errorMessage ? 1 : 0)) {
            rows.push(' '.repeat(innerW));
        }

        if (this.errorMessage) {
            rows.push(AnsiUtils.fit(this.theme.applyColor(this.errorMessage, 'error'), innerW));
        }

        if (!bordered) {
            this.markClean();
            return fitFrame(rows, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const headingParts = [this.title, countLabel].filter(Boolean).join(' · ');
        const heading = headingParts ? ` ${AnsiUtils.truncate(headingParts, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(heading));
        const out: string[] = [];
        out.push(paint(chars.topLeft + heading + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < Math.max(0, height - 2); i++) {
            out.push(paint(chars.vertical) + AnsiUtils.fit(rows[i] ?? '', innerW) + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

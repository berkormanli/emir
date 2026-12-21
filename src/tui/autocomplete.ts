import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface AutocompleteItem<T = string> {
    label: string;
    value: T;
    description?: string;
    keywords?: string[];
    disabled?: boolean;
}

export interface AutocompleteOptions<T = string> {
    items?: Array<string | AutocompleteItem<T>>;
    value?: T;
    placeholder?: string;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    fuzzy?: boolean;
    allowCustom?: boolean;
    maxVisibleItems?: number;
    emptyText?: string;
    onChange?: (query: string) => void;
    onSelect?: (value: T, item?: AutocompleteItem<T>) => void;
}

function normalizeItems<T>(items: Array<string | AutocompleteItem<T>>): AutocompleteItem<T>[] {
    return items.map((item) =>
        typeof item === 'string'
            ? { label: item, value: item as unknown as T }
            : { ...item }
    );
}

/** Score a fuzzy subsequence match (higher is better; -1 means no match). */
function fuzzyScore(text: string, query: string): number {
    const t = text.toLowerCase();
    const q = query.toLowerCase();
    if (!q) return 0;
    if (t === q) return 10_000;
    if (t.startsWith(q)) return 5_000 - (t.length - q.length);

    const substrIdx = t.indexOf(q);
    if (substrIdx !== -1) {
        const atBoundary = substrIdx === 0 || /[\s\-_/.:]/.test(t[substrIdx - 1]);
        return (atBoundary ? 3_000 : 1_500) - substrIdx * 2 - (t.length - q.length);
    }

    let qi = 0;
    let score = 0;
    let prevMatch = -2;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
        if (t[ti] === q[qi]) {
            score += 10;
            if (ti === prevMatch + 1) score += 15;
            if (ti === 0 || /[\s\-_/.:]/.test(t[ti - 1])) score += 20;
            score -= Math.min(ti, 30) * 0.1;
            prevMatch = ti;
            qi++;
        }
    }
    return qi === q.length ? score : -1;
}

/**
 * Inline filterable combobox / fuzzy-select input for picking from large option sets.
 */
export class Autocomplete<T = string> extends BaseComponent {
    private items: AutocompleteItem<T>[] = [];
    private matches: AutocompleteItem<T>[] = [];
    private query = '';
    private selectedValue: T | undefined;
    private cursorIndex = 0;
    private scrollOffset = 0;
    private placeholder: string;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private fuzzy: boolean;
    private allowCustom: boolean;
    private maxVisibleItems: number;
    private emptyText: string;
    private onChange?: (query: string) => void;
    private onSelect?: (value: T, item?: AutocompleteItem<T>) => void;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: AutocompleteOptions<T> = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 44, height: 10 }
    ) {
        super(id, position, size);
        this.placeholder = options.placeholder ?? 'Type to filter...';
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.fuzzy = options.fuzzy ?? true;
        this.allowCustom = options.allowCustom ?? false;
        this.maxVisibleItems = Math.max(1, options.maxVisibleItems ?? 6);
        this.emptyText = options.emptyText ?? 'No matches';
        this.onChange = options.onChange;
        this.onSelect = options.onSelect;
        this.selectedValue = options.value;
        this.theme = ThemeManager.getInstance();

        if (options.items) this.setItems(options.items);
        if (options.value !== undefined) {
            const found = this.items.find((i) => i.value === options.value);
            if (found) this.query = found.label;
            this.updateMatches();
        }
    }

    setItems(items: Array<string | AutocompleteItem<T>>): void {
        this.items = normalizeItems(items);
        this.updateMatches();
        this.markDirty();
    }

    getItems(): readonly AutocompleteItem<T>[] {
        return this.items;
    }

    getQuery(): string {
        return this.query;
    }

    setQuery(query: string, emit = true): void {
        this.query = query;
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.updateMatches();
        this.markDirty();
        if (emit) this.onChange?.(this.query);
    }

    getSelectedValue(): T | undefined {
        return this.selectedValue;
    }

    getSelectedItem(): AutocompleteItem<T> | undefined {
        return this.matches[this.cursorIndex];
    }

    getMatches(): readonly AutocompleteItem<T>[] {
        return this.matches;
    }

    clear(): void {
        this.selectedValue = undefined;
        this.setQuery('');
    }

    setOnChange(handler?: (query: string) => void): void {
        this.onChange = handler;
    }

    setOnSelect(handler?: (value: T, item?: AutocompleteItem<T>) => void): void {
        this.onSelect = handler;
    }

    private updateMatches(): void {
        const q = this.query.trim();
        if (!q) {
            this.matches = [...this.items];
        } else if (this.fuzzy) {
            const scored: Array<{ item: AutocompleteItem<T>; score: number; index: number }> = [];
            for (let i = 0; i < this.items.length; i++) {
                const item = this.items[i];
                let best = fuzzyScore(item.label, q);
                if (item.description) {
                    const descScore = fuzzyScore(item.description, q) * 0.5;
                    if (descScore > best) best = descScore;
                }
                if (item.keywords) {
                    for (const kw of item.keywords) {
                        const kwScore = fuzzyScore(kw, q) * 0.8;
                        if (kwScore > best) best = kwScore;
                    }
                }
                if (best >= 0) scored.push({ item, score: best, index: i });
            }
            scored.sort((a, b) => b.score - a.score || a.index - b.index);
            this.matches = scored.map((s) => s.item);
        } else {
            const lower = q.toLowerCase();
            this.matches = this.items.filter(
                (item) =>
                    item.label.toLowerCase().includes(lower) ||
                    (item.description?.toLowerCase().includes(lower) ?? false) ||
                    (item.keywords?.some((kw) => kw.toLowerCase().includes(lower)) ?? false)
            );
        }

        if (this.matches.length === 0) {
            this.cursorIndex = 0;
            this.scrollOffset = 0;
        } else {
            this.cursorIndex = Math.max(0, Math.min(this.matches.length - 1, this.cursorIndex));
            this.ensureCursorVisible();
        }
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 4;
    }

    private getListHeight(): number {
        const bordered = this.hasBorder();
        const innerH = Math.max(0, this.size.height - (bordered ? 2 : 0));
        // 1 input row + 1 separator row
        return Math.max(0, Math.min(this.maxVisibleItems, innerH - 2));
    }

    private ensureCursorVisible(): void {
        const viewH = Math.max(1, this.getListHeight());
        if (this.cursorIndex < this.scrollOffset) this.scrollOffset = this.cursorIndex;
        else if (this.cursorIndex >= this.scrollOffset + viewH) {
            this.scrollOffset = this.cursorIndex - viewH + 1;
        }
    }

    private moveCursor(delta: number): void {
        if (this.matches.length === 0) return;
        this.cursorIndex = Math.max(0, Math.min(this.matches.length - 1, this.cursorIndex + delta));
        this.ensureCursorVisible();
        this.markDirty();
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'paste') {
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) this.setQuery(this.query + clean);
            return true;
        }

        if (input.type !== 'key' || !input.key) return false;
        const key = input.key;

        if (key === 'tab') return false;
        if (key === 'escape') {
            if (this.query.length > 0) {
                this.setQuery('');
                return true;
            }
            return false;
        }

        switch (key) {
            case 'up':
                this.moveCursor(-1);
                return true;
            case 'down':
                this.moveCursor(1);
                return true;
            case 'pageup':
                this.moveCursor(-Math.max(1, this.getListHeight() - 1));
                return true;
            case 'pagedown':
                this.moveCursor(Math.max(1, this.getListHeight() - 1));
                return true;
            case 'enter': {
                const match = this.matches[this.cursorIndex];
                if (match && !match.disabled) {
                    this.selectedValue = match.value;
                    this.query = match.label;
                    this.updateMatches();
                    this.onSelect?.(match.value, match);
                    this.markDirty();
                    return true;
                }
                if (this.allowCustom && this.query.trim()) {
                    const custom = this.query as unknown as T;
                    this.selectedValue = custom;
                    this.onSelect?.(custom);
                    this.markDirty();
                    return true;
                }
                return false;
            }
            case 'backspace':
                if (this.query.length > 0) {
                    this.setQuery(this.query.slice(0, -1));
                }
                return true;
        }

        if (!input.ctrl && !input.alt) {
            const ch = key === 'space' ? ' ' : key;
            if (ch.length === 1) {
                this.setQuery(this.query + ch);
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
        const unicode = this.theme.isUnicodeSupported();
        const rows: string[] = [];

        // Input row
        const prompt = this.theme.applyColor(unicode ? '❯ ' : '> ', 'primary');
        const promptW = 2;
        const inputW = Math.max(1, innerW - promptW);
        let inputBody: string;
        if (!this.query && !this.state.focused) {
            inputBody = this.theme.applyColor(AnsiUtils.truncate(this.placeholder, inputW, '…'), 'muted');
        } else {
            const shown = AnsiUtils.truncate(this.query, Math.max(0, inputW - 1));
            const cursor = this.state.focused ? AnsiUtils.reverse() + ' ' + AnsiUtils.reset() : '';
            inputBody = shown + cursor;
            if (!this.query && this.state.focused && inputW > 1) {
                inputBody = AnsiUtils.reverse() + (this.placeholder[0] ?? ' ') + AnsiUtils.reset() +
                    this.theme.applyColor(AnsiUtils.truncate(this.placeholder.slice(1), inputW - 1, '…'), 'muted');
            }
        }
        rows.push(AnsiUtils.fit(prompt + inputBody, innerW));

        // Separator row
        if (innerH >= 2) {
            const sepChar = unicode ? '─' : '-';
            rows.push(this.theme.applyColor(sepChar.repeat(innerW), 'muted'));
        }

        // Results
        const listH = Math.max(0, innerH - rows.length);
        if (this.matches.length === 0 && listH > 0) {
            const empty = this.allowCustom && this.query.trim()
                ? `Press Enter to use "${this.query.trim()}"`
                : this.emptyText;
            rows.push(AnsiUtils.fit(this.theme.applyColor(empty, 'muted'), innerW));
        } else {
            const visible = this.matches.slice(this.scrollOffset, this.scrollOffset + listH);
            for (let i = 0; i < visible.length; i++) {
                const item = visible[i];
                const idx = this.scrollOffset + i;
                const isCursor = this.state.focused && idx === this.cursorIndex;
                const prefix = isCursor ? (unicode ? '▸ ' : '> ') : '  ';
                const avail = Math.max(0, innerW - 2);
                const label = AnsiUtils.truncate(item.label, avail, '…');
                const descAvail = Math.max(0, avail - AnsiUtils.visibleLength(label) - 2);
                const desc = item.description && descAvail >= 3
                    ? '  ' + AnsiUtils.truncate(item.description, descAvail, '…')
                    : '';
                let line = AnsiUtils.fit(prefix + label + desc, innerW);
                if (item.disabled) {
                    line = AnsiUtils.dim() + AnsiUtils.stripAnsi(line) + AnsiUtils.reset();
                } else if (isCursor) {
                    line = AnsiUtils.reverse() + line + AnsiUtils.reset();
                } else if (desc) {
                    line = AnsiUtils.fit(
                        prefix + label + this.theme.applyColor(desc, 'textSecondary'),
                        innerW
                    );
                }
                rows.push(line);
            }
        }

        while (rows.length < innerH) rows.push(' '.repeat(innerW));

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

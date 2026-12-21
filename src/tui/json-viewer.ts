import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface JsonViewerOptions {
    data?: unknown;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    defaultExpandDepth?: number;
    searchable?: boolean;
    indentSize?: number;
    onSelect?: (path: string, value: unknown) => void;
}

interface JsonRow {
    path: string;
    parentPath: string | null;
    key: string | null;
    value: unknown;
    depth: number;
    isContainer: boolean;
    childCount: number;
    isArray: boolean;
    isCircular: boolean;
}

function isContainerValue(value: unknown): value is Record<string, unknown> | unknown[] {
    return typeof value === 'object' && value !== null;
}

function childPath(parent: string, key: string | number, isArray: boolean): string {
    if (isArray) return `${parent}[${key}]`;
    return parent === '$' ? `$.${key}` : `${parent}.${key}`;
}

/**
 * Collapsible interactive JSON tree viewer with circular-reference protection and search.
 */
export class JsonViewer extends BaseComponent {
    private data: unknown;
    private parseError: string | null = null;
    private expanded: Set<string> = new Set();
    private cursorIndex = 0;
    private scrollOffset = 0;
    private searchQuery = '';
    private isSearching = false;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private defaultExpandDepth: number;
    private searchable: boolean;
    private indentSize: number;
    private onSelect?: (path: string, value: unknown) => void;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: JsonViewerOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 60, height: 18 }
    ) {
        super(id, position, size);
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.defaultExpandDepth = Math.max(0, options.defaultExpandDepth ?? 2);
        this.searchable = options.searchable ?? true;
        this.indentSize = Math.max(1, options.indentSize ?? 2);
        this.onSelect = options.onSelect;
        this.theme = ThemeManager.getInstance();
        this.setData(options.data ?? {});
    }

    setData(data: unknown): void {
        this.data = data;
        this.parseError = null;
        this.expanded.clear();
        this.seedExpanded(data, '$', 0, new WeakSet());
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    setJson(json: string): boolean {
        try {
            const parsed: unknown = JSON.parse(json);
            this.setData(parsed);
            return true;
        } catch (err) {
            this.parseError = (err as Error).message || 'Invalid JSON';
            this.markDirty();
            return false;
        }
    }

    getData(): unknown {
        return this.data;
    }

    expandPath(path: string): void {
        this.expanded.add(path);
        this.markDirty();
    }

    collapsePath(path: string): void {
        this.expanded.delete(path);
        this.markDirty();
    }

    togglePath(path: string): void {
        if (this.expanded.has(path)) this.expanded.delete(path);
        else this.expanded.add(path);
        this.markDirty();
    }

    expandAll(): void {
        this.seedExpanded(this.data, '$', 0, new WeakSet(), Number.MAX_SAFE_INTEGER);
        this.markDirty();
    }

    collapseAll(): void {
        this.expanded.clear();
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getSelectedPath(): string | null {
        return this.getVisibleRows()[this.cursorIndex]?.path ?? null;
    }

    getSelectedValue(): unknown {
        return this.getVisibleRows()[this.cursorIndex]?.value;
    }

    setSearch(query: string): void {
        this.searchQuery = query;
        if (query) this.expandMatchingPaths(this.data, '$', null, new WeakSet(), query.toLowerCase());
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getSearch(): string {
        return this.searchQuery;
    }

    setOnSelect(handler?: (path: string, value: unknown) => void): void {
        this.onSelect = handler;
    }

    private seedExpanded(
        value: unknown,
        path: string,
        depth: number,
        ancestors: WeakSet<object>,
        maxDepth = this.defaultExpandDepth
    ): void {
        if (depth >= maxDepth || !isContainerValue(value) || ancestors.has(value)) return;
        this.expanded.add(path);
        ancestors.add(value);
        if (Array.isArray(value)) {
            for (let i = 0; i < value.length; i++) {
                this.seedExpanded(value[i], childPath(path, i, true), depth + 1, ancestors, maxDepth);
            }
        } else {
            for (const key of Object.keys(value)) {
                this.seedExpanded(value[key], childPath(path, key, false), depth + 1, ancestors, maxDepth);
            }
        }
        ancestors.delete(value);
    }

    private expandMatchingPaths(
        value: unknown,
        path: string,
        key: string | null,
        ancestors: WeakSet<object>,
        queryLower: string
    ): boolean {
        let matched = (key !== null && key.toLowerCase().includes(queryLower)) ||
            (!isContainerValue(value) && String(value).toLowerCase().includes(queryLower));
        if (isContainerValue(value) && !ancestors.has(value)) {
            ancestors.add(value);
            let childMatched = false;
            if (Array.isArray(value)) {
                for (let i = 0; i < value.length; i++) {
                    if (this.expandMatchingPaths(value[i], childPath(path, i, true), String(i), ancestors, queryLower)) {
                        childMatched = true;
                    }
                }
            } else {
                for (const k of Object.keys(value)) {
                    if (this.expandMatchingPaths(value[k], childPath(path, k, false), k, ancestors, queryLower)) {
                        childMatched = true;
                    }
                }
            }
            ancestors.delete(value);
            if (childMatched) {
                this.expanded.add(path);
                matched = true;
            }
        }
        return matched;
    }

    private getVisibleRows(): JsonRow[] {
        const rows: JsonRow[] = [];
        const q = this.searchQuery.toLowerCase();

        const matchesSubtree = (val: unknown, key: string | null, seen: WeakSet<object>): boolean => {
            if (!q) return true;
            if (key !== null && key.toLowerCase().includes(q)) return true;
            if (!isContainerValue(val)) return String(val).toLowerCase().includes(q);
            if (seen.has(val)) return false;
            seen.add(val);
            const entries = Array.isArray(val) ? val.map((v, i) => [String(i), v] as const) : Object.entries(val);
            const found = entries.some(([k, v]) => matchesSubtree(v, k, seen));
            seen.delete(val);
            return found;
        };

        const visit = (
            value: unknown,
            path: string,
            parentPath: string | null,
            key: string | null,
            depth: number,
            ancestors: WeakSet<object>
        ) => {
            if (q && !matchesSubtree(value, key, new WeakSet())) return;
            const isContainer = isContainerValue(value);
            const isCircular = isContainer && ancestors.has(value);
            const isArray = Array.isArray(value);
            const childCount = isContainer
                ? (isArray ? value.length : Object.keys(value).length)
                : 0;

            rows.push({ path, parentPath, key, value, depth, isContainer, childCount, isArray, isCircular });

            if (!isContainer || isCircular || !this.expanded.has(path)) return;
            ancestors.add(value);
            if (isArray) {
                for (let i = 0; i < value.length; i++) {
                    visit(value[i], childPath(path, i, true), path, String(i), depth + 1, ancestors);
                }
            } else {
                for (const k of Object.keys(value)) {
                    visit(value[k], childPath(path, k, false), path, k, depth + 1, ancestors);
                }
            }
            ancestors.delete(value);
        };

        visit(this.data, '$', null, null, 0, new WeakSet());
        return rows;
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 3;
    }

    private getListHeight(): number {
        const bordered = this.hasBorder();
        const searchRow = this.searchable && (this.isSearching || this.searchQuery) ? 1 : 0;
        return Math.max(0, this.size.height - (bordered ? 2 : 0) - searchRow);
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

    private moveCursor(delta: number, rows: JsonRow[]): void {
        if (rows.length === 0) return;
        this.cursorIndex = Math.max(0, Math.min(rows.length - 1, this.cursorIndex + delta));
        this.ensureCursorVisible(rows.length);
        this.markDirty();
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'paste') {
            if (!this.isSearching) return false;
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) this.setSearch(this.searchQuery + clean);
            return true;
        }

        if (input.type !== 'key' || !input.key) return false;
        const key = input.key;

        if (this.isSearching) {
            if (key === 'escape') {
                this.isSearching = false;
                this.setSearch('');
                return true;
            }
            if (key === 'enter') {
                this.isSearching = false;
                this.markDirty();
                return true;
            }
            if (key === 'backspace') {
                this.setSearch(this.searchQuery.slice(0, -1));
                return true;
            }
            if (!input.ctrl && !input.alt && (key === 'space' || key.length === 1)) {
                this.setSearch(this.searchQuery + (key === 'space' ? ' ' : key));
                return true;
            }
            return false;
        }

        if (key === 'tab' || key === 'escape' || input.ctrl || input.alt) return false;
        const rows = this.getVisibleRows();
        const current = rows[this.cursorIndex];
        const page = Math.max(1, this.getListHeight() - 1);

        switch (key) {
            case 'up':
            case 'k':
                this.moveCursor(-1, rows);
                return true;
            case 'down':
            case 'j':
                this.moveCursor(1, rows);
                return true;
            case 'pageup':
                this.moveCursor(-page, rows);
                return true;
            case 'pagedown':
                this.moveCursor(page, rows);
                return true;
            case 'home':
            case 'g':
                this.cursorIndex = 0;
                this.ensureCursorVisible(rows.length);
                this.markDirty();
                return true;
            case 'end':
            case 'G':
                this.cursorIndex = Math.max(0, rows.length - 1);
                this.ensureCursorVisible(rows.length);
                this.markDirty();
                return true;
            case 'right':
            case 'l':
                if (current && current.isContainer && !current.isCircular) {
                    if (!this.expanded.has(current.path)) {
                        this.expandPath(current.path);
                    } else if (this.cursorIndex + 1 < rows.length) {
                        this.moveCursor(1, rows);
                    }
                }
                return true;
            case 'left':
            case 'h':
                if (current) {
                    if (current.isContainer && this.expanded.has(current.path)) {
                        this.collapsePath(current.path);
                    } else if (current.parentPath) {
                        const parentIdx = rows.findIndex((r) => r.path === current.parentPath);
                        if (parentIdx !== -1) {
                            this.cursorIndex = parentIdx;
                            this.ensureCursorVisible(rows.length);
                            this.markDirty();
                        }
                    }
                }
                return true;
            case 'enter':
            case 'space':
            case ' ':
                if (current) {
                    if (current.isContainer && !current.isCircular) this.togglePath(current.path);
                    this.onSelect?.(current.path, current.value);
                }
                return true;
            case 'e':
                this.expandAll();
                return true;
            case 'c':
                this.collapseAll();
                return true;
            case '/':
                if (this.searchable) {
                    this.isSearching = true;
                    this.markDirty();
                    return true;
                }
                return false;
            default:
                return false;
        }
    }

    private formatPrimitive(value: unknown): string {
        if (typeof value === 'string') return this.theme.applyColor(JSON.stringify(value), 'success');
        if (typeof value === 'number') return this.theme.applyColor(String(value), 'warning');
        if (typeof value === 'boolean') return this.theme.applyColor(String(value), 'info');
        if (value === null) return this.theme.applyColor('null', 'muted');
        return this.theme.applyColor(String(value), 'muted');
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
        const rowsOut: string[] = [];

        if (this.parseError) {
            rowsOut.push(AnsiUtils.fit(this.theme.applyColor(`JSON Error: ${this.parseError}`, 'error'), innerW));
        } else {
            if (this.searchable && (this.isSearching || this.searchQuery)) {
                rowsOut.push(AnsiUtils.fit(`/ ${this.searchQuery || ''}`, innerW));
            }
            const listH = Math.max(0, innerH - rowsOut.length);
            const allRows = this.getVisibleRows();
            this.ensureCursorVisible(allRows.length);
            const visible = allRows.slice(this.scrollOffset, this.scrollOffset + listH);

            if (allRows.length === 0 && listH > 0) {
                rowsOut.push(AnsiUtils.fit(this.theme.applyColor('No matching keys', 'muted'), innerW));
            } else {
                for (let i = 0; i < visible.length; i++) {
                    const row = visible[i];
                    const idx = this.scrollOffset + i;
                    const isCursor = this.state.focused && idx === this.cursorIndex;
                    const indent = ' '.repeat(row.depth * this.indentSize);
                    const chevron = row.isContainer && !row.isCircular
                        ? (this.expanded.has(row.path) ? (unicode ? '▾ ' : 'v ') : (unicode ? '▸ ' : '> '))
                        : '  ';
                    const keyPart = row.key !== null
                        ? this.theme.applyColor(row.key, 'primary') + this.theme.applyColor(': ', 'muted')
                        : '';
                    let valuePart: string;
                    if (row.isCircular) {
                        valuePart = this.theme.applyColor('[Circular]', 'error');
                    } else if (row.isContainer) {
                        const isExp = this.expanded.has(row.path);
                        const summary = row.isArray
                            ? (isExp ? `[` : `[${row.childCount}]`)
                            : (isExp ? `{` : `{${row.childCount}}`);
                        valuePart = this.theme.applyColor(summary, 'muted');
                    } else {
                        valuePart = this.formatPrimitive(row.value);
                    }
                    let line = AnsiUtils.fit(indent + chevron + keyPart + valuePart, innerW);
                    if (isCursor) {
                        line = AnsiUtils.reverse() + AnsiUtils.stripAnsi(line) + AnsiUtils.reset();
                    }
                    rowsOut.push(line);
                }
            }
        }

        while (rowsOut.length < innerH) rowsOut.push(' '.repeat(innerW));

        if (!bordered) {
            this.markClean();
            return fitFrame(rowsOut, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const title = this.title ? ` ${AnsiUtils.truncate(this.title, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(title));
        const out: string[] = [];
        out.push(paint(chars.topLeft + title + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < innerH; i++) {
            out.push(paint(chars.vertical) + AnsiUtils.fit(rowsOut[i] ?? '', innerW) + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

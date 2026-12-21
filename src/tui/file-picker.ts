import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface FileEntry {
    name: string;
    path: string;
    isDirectory: boolean;
    size?: number;
    modifiedAt?: Date;
    hidden?: boolean;
}

export interface FilePickerOptions {
    directory?: string;
    entries?: FileEntry[];
    loader?: (directory: string) => Promise<FileEntry[]> | FileEntry[];
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    showHidden?: boolean;
    showSize?: boolean;
    showPath?: boolean;
    directoriesOnly?: boolean;
    extensions?: string[];
    filter?: RegExp | ((entry: FileEntry) => boolean);
    searchable?: boolean;
    autoLoad?: boolean;
    onSelect?: (entry: FileEntry) => void;
    onNavigate?: (directory: string) => void;
    onError?: (error: unknown) => void;
}

function parentDir(dir: string): string | null {
    const cleaned = dir.replace(/[/\\]+$/, '');
    if (!cleaned || cleaned === '/') return null;
    if (/^[A-Za-z]:$/.test(cleaned)) return null;
    const idx = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
    if (idx < 0) return null;
    if (idx === 0) return '/';
    return cleaned.slice(0, idx);
}

function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/**
 * Embeddable file and directory browser component.
 *
 * Uses lazy dynamic imports of `node:fs/promises` and `node:path` only when
 * no `entries` or custom `loader` is provided, keeping the package browser-safe.
 */
export class FilePicker extends BaseComponent {
    private currentDirectory: string;
    private rawEntries: FileEntry[] = [];
    private loader?: (directory: string) => Promise<FileEntry[]> | FileEntry[];
    private cursorIndex = 0;
    private scrollOffset = 0;
    private showHidden: boolean;
    private showSize: boolean;
    private showPath: boolean;
    private directoriesOnly: boolean;
    private extensions?: string[];
    private filter?: RegExp | ((entry: FileEntry) => boolean);
    private searchable: boolean;
    private filterQuery = '';
    private isSearching = false;
    private errorMessage: string | null = null;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private onSelect?: (entry: FileEntry) => void;
    private onNavigate?: (directory: string) => void;
    private onError?: (error: unknown) => void;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: FilePickerOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 52, height: 16 }
    ) {
        super(id, position, size);
        this.currentDirectory = options.directory ?? (typeof process !== 'undefined' && typeof process.cwd === 'function' ? process.cwd() : '/');
        this.loader = options.loader;
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.showHidden = options.showHidden ?? false;
        this.showSize = options.showSize ?? true;
        this.showPath = options.showPath ?? true;
        this.directoriesOnly = options.directoriesOnly ?? false;
        this.extensions = options.extensions?.map((ext) => ext.toLowerCase().startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`);
        this.filter = options.filter;
        this.searchable = options.searchable ?? true;
        this.onSelect = options.onSelect;
        this.onNavigate = options.onNavigate;
        this.onError = options.onError;
        this.theme = ThemeManager.getInstance();

        if (options.entries) {
            this.rawEntries = [...options.entries];
        } else if (options.autoLoad !== false) {
            void this.refresh();
        }
    }

    private async defaultLoad(directory: string): Promise<FileEntry[]> {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        const dirents = await fs.readdir(directory, { withFileTypes: true });
        const out: FileEntry[] = [];
        for (const d of dirents) {
            const fullPath = path.join(directory, d.name);
            let fileSize: number | undefined;
            if (!d.isDirectory()) {
                try {
                    const st = await fs.stat(fullPath);
                    fileSize = st.size;
                } catch {
                    // ignore stat failures (e.g. broken symlinks)
                }
            }
            out.push({
                name: d.name,
                path: fullPath,
                isDirectory: d.isDirectory(),
                size: fileSize,
                hidden: d.name.startsWith('.')
            });
        }
        return out;
    }

    async refresh(): Promise<void> {
        try {
            const fn = this.loader ?? ((dir: string) => this.defaultLoad(dir));
            const entries = await fn(this.currentDirectory);
            this.rawEntries = [...entries];
            this.errorMessage = null;
            this.cursorIndex = 0;
            this.scrollOffset = 0;
        } catch (err) {
            this.errorMessage = (err as Error).message || 'Cannot read directory';
            this.onError?.(err);
        }
        this.markDirty();
    }

    async navigateTo(directory: string): Promise<void> {
        this.currentDirectory = directory;
        this.filterQuery = '';
        this.isSearching = false;
        await this.refresh();
        this.onNavigate?.(this.currentDirectory);
    }

    async goUp(): Promise<void> {
        const parent = parentDir(this.currentDirectory);
        if (parent !== null && parent !== this.currentDirectory) {
            await this.navigateTo(parent);
        }
    }

    setEntries(entries: FileEntry[], directory?: string): void {
        if (directory !== undefined) this.currentDirectory = directory;
        this.rawEntries = [...entries];
        this.errorMessage = null;
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getCurrentDirectory(): string {
        return this.currentDirectory;
    }

    getEntries(): readonly FileEntry[] {
        return this.getDisplayedEntries();
    }

    getSelectedEntry(): FileEntry | null {
        return this.getDisplayedEntries()[this.cursorIndex] ?? null;
    }

    setShowHidden(show: boolean): void {
        this.showHidden = show;
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    isShowingHidden(): boolean {
        return this.showHidden;
    }

    setFilterQuery(query: string): void {
        this.filterQuery = query;
        this.cursorIndex = 0;
        this.scrollOffset = 0;
        this.markDirty();
    }

    getFilterQuery(): string {
        return this.filterQuery;
    }

    setOnSelect(handler?: (entry: FileEntry) => void): void {
        this.onSelect = handler;
    }

    setOnNavigate(handler?: (directory: string) => void): void {
        this.onNavigate = handler;
    }

    private getDisplayedEntries(): FileEntry[] {
        const q = this.filterQuery.toLowerCase();
        const filtered = this.rawEntries.filter((entry) => {
            const isHidden = entry.hidden ?? entry.name.startsWith('.');
            if (!this.showHidden && isHidden) return false;
            if (this.directoriesOnly && !entry.isDirectory) return false;
            if (!entry.isDirectory) {
                if (this.extensions && this.extensions.length > 0) {
                    const lower = entry.name.toLowerCase();
                    if (!this.extensions.some((ext) => lower.endsWith(ext))) return false;
                }
                if (this.filter) {
                    if (this.filter instanceof RegExp) {
                        if (!this.filter.test(entry.name)) return false;
                    } else if (!this.filter(entry)) {
                        return false;
                    }
                }
            }
            if (q && !entry.name.toLowerCase().includes(q)) return false;
            return true;
        });

        filtered.sort((a, b) => {
            if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
            return a.name.localeCompare(b.name);
        });

        const parent = parentDir(this.currentDirectory);
        if (parent !== null) {
            filtered.unshift({ name: '..', path: parent, isDirectory: true });
        }
        return filtered;
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 3;
    }

    private getListHeight(): number {
        const bordered = this.hasBorder();
        const pathRows = this.showPath ? 1 : 0;
        const searchRows = this.searchable && (this.isSearching || this.filterQuery) ? 1 : 0;
        return Math.max(0, this.size.height - (bordered ? 2 : 0) - pathRows - searchRows);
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

    private moveCursor(delta: number, count: number): void {
        if (count === 0) return;
        this.cursorIndex = Math.max(0, Math.min(count - 1, this.cursorIndex + delta));
        this.ensureCursorVisible(count);
        this.markDirty();
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'paste') {
            if (!this.isSearching) return false;
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) this.setFilterQuery(this.filterQuery + clean);
            return true;
        }

        if (input.type !== 'key' || !input.key) return false;
        const key = input.key;

        if (this.isSearching) {
            if (key === 'escape') {
                this.isSearching = false;
                this.setFilterQuery('');
                return true;
            }
            if (key === 'enter') {
                this.isSearching = false;
                this.markDirty();
                return true;
            }
            if (key === 'backspace') {
                this.setFilterQuery(this.filterQuery.slice(0, -1));
                return true;
            }
            if (!input.ctrl && !input.alt && (key === 'space' || key.length === 1)) {
                this.setFilterQuery(this.filterQuery + (key === 'space' ? ' ' : key));
                return true;
            }
            return false;
        }

        if (key === 'tab' || key === 'escape' || input.ctrl || input.alt) return false;
        const entries = this.getDisplayedEntries();
        const current = entries[this.cursorIndex];
        const page = Math.max(1, this.getListHeight() - 1);

        switch (key) {
            case 'up':
            case 'k':
                this.moveCursor(-1, entries.length);
                return true;
            case 'down':
            case 'j':
                this.moveCursor(1, entries.length);
                return true;
            case 'pageup':
                this.moveCursor(-page, entries.length);
                return true;
            case 'pagedown':
                this.moveCursor(page, entries.length);
                return true;
            case 'home':
            case 'g':
                this.cursorIndex = 0;
                this.ensureCursorVisible(entries.length);
                this.markDirty();
                return true;
            case 'end':
            case 'G':
                this.cursorIndex = Math.max(0, entries.length - 1);
                this.ensureCursorVisible(entries.length);
                this.markDirty();
                return true;
            case 'enter':
            case 'right':
            case 'l':
                if (current) {
                    if (current.name === '..') {
                        void this.goUp();
                    } else if (current.isDirectory) {
                        void this.navigateTo(current.path);
                    } else {
                        this.onSelect?.(current);
                    }
                }
                return true;
            case 'space':
            case ' ':
                if (this.directoriesOnly && current && current.isDirectory && current.name !== '..') {
                    this.onSelect?.(current);
                    return true;
                }
                return false;
            case 'backspace':
            case 'left':
            case 'h':
                void this.goUp();
                return true;
            case '.':
                this.setShowHidden(!this.showHidden);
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

        if (this.showPath) {
            const pathText = AnsiUtils.truncate(this.currentDirectory, innerW, '…');
            rowsOut.push(AnsiUtils.fit(this.theme.applyColor(pathText, 'info'), innerW));
        }
        if (this.searchable && (this.isSearching || this.filterQuery)) {
            rowsOut.push(AnsiUtils.fit(`/ ${this.filterQuery}`, innerW));
        }

        const listH = Math.max(0, innerH - rowsOut.length);
        if (this.errorMessage) {
            rowsOut.push(AnsiUtils.fit(this.theme.applyColor(this.errorMessage, 'error'), innerW));
        } else {
            const entries = this.getDisplayedEntries();
            this.ensureCursorVisible(entries.length);
            const visible = entries.slice(this.scrollOffset, this.scrollOffset + listH);
            if (entries.length === 0 && listH > 0) {
                rowsOut.push(AnsiUtils.fit(this.theme.applyColor('Empty directory', 'muted'), innerW));
            } else {
                for (let i = 0; i < visible.length; i++) {
                    const entry = visible[i];
                    const idx = this.scrollOffset + i;
                    const isCursor = this.state.focused && idx === this.cursorIndex;
                    const icon = entry.isDirectory
                        ? (entry.name === '..' ? (unicode ? '↩ ' : '^ ') : (unicode ? '▸ ' : 'D '))
                        : '  ';
                    const sizeStr = this.showSize && !entry.isDirectory && entry.size !== undefined
                        ? formatSize(entry.size)
                        : '';
                    const sizeW = sizeStr ? sizeStr.length + 1 : 0;
                    const labelRaw = entry.isDirectory && entry.name !== '..' ? `${entry.name}/` : entry.name;
                    const labelW = Math.max(0, innerW - 2 - sizeW);
                    const label = AnsiUtils.truncate(labelRaw, labelW, '…');
                    const gap = sizeStr ? Math.max(1, innerW - 2 - AnsiUtils.visibleLength(label) - sizeStr.length) : 0;
                    const rawLine = icon + label + (sizeStr ? ' '.repeat(gap) + sizeStr : '');
                    let line = AnsiUtils.fit(rawLine, innerW);
                    if (isCursor) {
                        line = AnsiUtils.reverse() + line + AnsiUtils.reset();
                    } else if (entry.isDirectory) {
                        line = AnsiUtils.fit(
                            this.theme.applyColor(icon + label, 'primary'),
                            innerW
                        );
                    } else if (sizeStr) {
                        line = AnsiUtils.fit(
                            icon + label + ' '.repeat(gap) + this.theme.applyColor(sizeStr, 'muted'),
                            innerW
                        );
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

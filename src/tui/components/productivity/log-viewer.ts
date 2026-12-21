import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager, type ColorScheme } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs, wrapText } from '../../render-utils';

export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3,
    FATAL = 4
}

export interface LogEntry {
    id: string;
    timestamp: Date;
    level: LogLevel;
    message: string;
    source?: string;
    data?: any;
    stackTrace?: string;
}

export interface LogViewerConfig {
    maxLines?: number;
    followTail?: boolean;
    showTimestamp?: boolean;
    showSource?: boolean;
    showLevel?: boolean;
    dateFormat?: string;
    filterLevel?: LogLevel;
    searchTerm?: string;
    caseSensitive?: boolean;
    wrapLines?: boolean;
    highlightMatches?: boolean;
    autoScroll?: boolean;
}

export type LogViewerOptions = LogViewerConfig;

export class LogViewer extends BaseComponent {
    private entries: LogEntry[] = [];
    private filteredEntries: LogEntry[] = [];
    private config: Required<LogViewerConfig>;
    private theme: ThemeManager;
    private scrollOffset = 0;
    private selectedIndex = -1;
    private searchTerm = '';
    private isSearching = false;

    constructor(id: string, options?: LogViewerOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: LogViewerConfig);
    constructor(
        id: string,
        optionsOrPosition?: LogViewerOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | LogViewerConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<LogViewerOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 80, height: 20 }
        );
        super(id, position, size);
        this.config = {
            maxLines: config.maxLines ?? 1000,
            followTail: config.followTail ?? true,
            showTimestamp: config.showTimestamp ?? true,
            showSource: config.showSource ?? false,
            showLevel: config.showLevel ?? true,
            dateFormat: config.dateFormat ?? 'HH:mm:ss',
            filterLevel: config.filterLevel ?? LogLevel.DEBUG,
            searchTerm: config.searchTerm ?? '',
            caseSensitive: config.caseSensitive ?? false,
            wrapLines: config.wrapLines ?? false,
            highlightMatches: config.highlightMatches ?? true,
            autoScroll: config.autoScroll ?? true
        };
        this.theme = ThemeManager.getInstance();
        if (this.config.searchTerm) {
            this.searchTerm = this.config.searchTerm;
            this.isSearching = true;
        }
    }

    addLog(entry: LogEntry): void {
        this.entries.push(entry);

        if (this.entries.length > this.config.maxLines) {
            this.entries.shift();
        }

        this.applyFilters();

        if (this.config.followTail || this.config.autoScroll) {
            this.scrollToBottom();
        }

        this.markDirty();
    }

    addLogMessage(level: LogLevel, message: string, source?: string, data?: any): void {
        const entry: LogEntry = {
            id: `${Date.now()}-${Math.random()}`,
            timestamp: new Date(),
            level,
            message,
            source,
            data
        };
        this.addLog(entry);
    }

    clear(): void {
        this.entries = [];
        this.filteredEntries = [];
        this.scrollOffset = 0;
        this.selectedIndex = -1;
        this.markDirty();
    }

    setFilterLevel(level: LogLevel): void {
        this.config.filterLevel = level;
        this.applyFilters();
        this.markDirty();
    }

    setSearchTerm(term: string): void {
        this.searchTerm = term;
        this.isSearching = term.length > 0;
        this.applyFilters();
        this.markDirty();
    }

    exportLogs(): string {
        return this.filteredEntries
            .map(entry => this.formatLogEntry(entry))
            .join('\n');
    }

    copySelected(): string {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.filteredEntries.length) {
            const entry = this.filteredEntries[this.selectedIndex];
            return this.formatLogEntry(entry);
        }
        return '';
    }

    private applyFilters(): void {
        this.filteredEntries = this.entries.filter(entry => {
            if (entry.level < this.config.filterLevel) {
                return false;
            }

            if (this.isSearching && this.searchTerm) {
                const searchText = this.config.caseSensitive ?
                    this.searchTerm : this.searchTerm.toLowerCase();
                const message = this.config.caseSensitive ?
                    entry.message : entry.message.toLowerCase();

                if (!message.includes(searchText)) {
                    return false;
                }
            }

            return true;
        });

        if (this.selectedIndex >= this.filteredEntries.length) {
            this.selectedIndex = this.filteredEntries.length - 1;
        }
        this.clampScroll();
    }

    /** Plain-text form of an entry, used by export and copy. */
    private formatLogEntry(entry: LogEntry): string {
        let formatted = '';
        if (this.config.showTimestamp) formatted += `[${this.formatTimestamp(entry.timestamp)}] `;
        if (this.config.showLevel) formatted += LogLevel[entry.level].padEnd(5) + ' ';
        if (this.config.showSource && entry.source) formatted += `(${entry.source}) `;
        formatted += entry.message;
        if (entry.data !== undefined) formatted += '\n' + JSON.stringify(entry.data, null, 2);
        if (entry.stackTrace) formatted += '\n' + entry.stackTrace;
        return formatted;
    }

    private formatTimestamp(timestamp: Date): string {
        switch (this.config.dateFormat) {
            case 'HH:mm:ss':
                return timestamp.toTimeString().substring(0, 8);
            case 'HH:mm:ss.SSS':
                return timestamp.toTimeString().substring(0, 8) + '.' +
                    String(timestamp.getMilliseconds()).padStart(3, '0');
            case 'YYYY-MM-DD HH:mm:ss':
                const year = timestamp.getFullYear();
                const month = String(timestamp.getMonth() + 1).padStart(2, '0');
                const day = String(timestamp.getDate()).padStart(2, '0');
                const time = timestamp.toTimeString().substring(0, 8);
                return `${year}-${month}-${day} ${time}`;
            default:
                return timestamp.toTimeString().substring(0, 8);
        }
    }

    /**
     * Copy text to the system clipboard when the runtime exposes the
     * Clipboard API (`navigator.clipboard`); a no-op otherwise.
     */
    private writeToClipboard(text: string): void {
        const nav = (globalThis as { navigator?: { clipboard?: { writeText(data: string): Promise<void> } } }).navigator;
        nav?.clipboard?.writeText(text).catch(() => {});
    }

    private getLevelColor(level: LogLevel): keyof ColorScheme {
        switch (level) {
            case LogLevel.DEBUG: return 'muted';
            case LogLevel.INFO: return 'info';
            case LogLevel.WARN: return 'warning';
            case LogLevel.ERROR: return 'error';
            case LogLevel.FATAL: return 'error';
            default: return 'textPrimary';
        }
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'paste' && this.isSearching) {
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) {
                this.searchTerm += clean;
                this.applyFilters();
                this.markDirty();
            }
            return true;
        }
        if (input.type !== 'key') return false;
        const key = input.key;

        // While the search line is open, printable keys go to the query
        if (this.isSearching && !input.ctrl && !input.alt) {
            if (key === 'space' || (key && key.length === 1)) {
                this.searchTerm += key === 'space' ? ' ' : key;
                this.applyFilters();
                this.markDirty();
                return true;
            }
            if (key === 'backspace') {
                this.searchTerm = this.searchTerm.slice(0, -1);
                this.applyFilters();
                this.markDirty();
                return true;
            }
        }

        switch (key) {
            case 'up':
            case 'ArrowUp':
            case 'k':
                if (input.ctrl || input.alt) return false;
                this.navigateUp();
                return true;

            case 'down':
            case 'ArrowDown':
            case 'j':
                if (input.ctrl || input.alt) return false;
                this.navigateDown();
                return true;

            case 'pageup':
            case 'PageUp':
                this.pageUp();
                return true;

            case 'pagedown':
            case 'PageDown':
                this.pageDown();
                return true;

            case 'home':
                this.scrollToTop();
                return true;

            case 'end':
                this.scrollToBottom();
                this.markDirty();
                return true;

            case 'c':
                if (!input.ctrl) return false;
                this.writeToClipboard(this.copySelected());
                return true;

            case 'e':
                if (!input.ctrl) return false;
                this.writeToClipboard(this.exportLogs());
                return true;

            case 'l':
                if (!input.ctrl) return false;
                this.clear();
                return true;

            case 'f':
                if (!input.ctrl) return false;
                this.isSearching = true;
                this.searchTerm = '';
                this.applyFilters();
                this.markDirty();
                return true;

            case 'escape':
                if (!this.isSearching) return false;
                this.isSearching = false;
                this.searchTerm = '';
                this.applyFilters();
                this.markDirty();
                return true;
        }

        return false;
    }

    private navigateUp(): void {
        if (this.selectedIndex > 0) {
            this.selectedIndex--;
        } else if (this.selectedIndex === -1 && this.filteredEntries.length > 0) {
            this.selectedIndex = this.filteredEntries.length - 1;
        }

        if (this.selectedIndex >= 0 && this.selectedIndex < this.filteredEntries.length) {
            this.ensureSelectedVisible();
            this.markDirty();
        }
    }

    private navigateDown(): void {
        if (this.selectedIndex < this.filteredEntries.length - 1) {
            this.selectedIndex++;
            this.ensureSelectedVisible();
        } else {
            this.selectedIndex = -1;
        }
        this.markDirty();
    }

    private pageUp(): void {
        this.scrollOffset = Math.max(0, this.scrollOffset - this.getViewportRows());
        this.markDirty();
    }

    private pageDown(): void {
        this.scrollOffset += this.getViewportRows();
        this.clampScroll();
        this.markDirty();
    }

    private scrollToTop(): void {
        this.scrollOffset = 0;
        this.markDirty();
    }

    private scrollToBottom(): void {
        this.scrollOffset = Math.max(0, this.getTotalHeight() - this.getViewportRows());
    }

    private clampScroll(): void {
        const maxOffset = Math.max(0, this.getTotalHeight() - this.getViewportRows());
        this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, maxOffset));
    }

    /** Rows available for entries (the search line takes one while open). */
    private getViewportRows(): number {
        return Math.max(0, this.size.height - (this.isSearching ? 1 : 0));
    }

    private ensureSelectedVisible(): void {
        const entryLineCount = this.getEntryLineCount(this.selectedIndex);
        const entryStart = this.getEntryLineStart(this.selectedIndex);
        const viewport = this.getViewportRows();

        if (entryStart < this.scrollOffset) {
            this.scrollOffset = entryStart;
        } else if (entryStart + entryLineCount > this.scrollOffset + viewport) {
            this.scrollOffset = Math.min(entryStart, entryStart + entryLineCount - viewport);
        }
    }

    private getTotalHeight(): number {
        const columns = this.getColumns();
        let height = 0;
        for (const entry of this.filteredEntries) height += this.countRows(entry, columns);
        return height;
    }

    private getEntryLineCount(entryIndex: number): number {
        if (entryIndex < 0 || entryIndex >= this.filteredEntries.length) return 0;
        return this.countRows(this.filteredEntries[entryIndex], this.getColumns());
    }

    private getEntryLineStart(entryIndex: number): number {
        const columns = this.getColumns();
        let lineCount = 0;
        for (let i = 0; i < entryIndex; i++) lineCount += this.countRows(this.filteredEntries[i], columns);
        return lineCount;
    }

    // ---- Layout -------------------------------------------------------------

    /**
     * Which columns fit in the width. The message keeps at least
     * `MIN_MESSAGE` cells: the source column goes first, then the timestamp,
     * then the level.
     */
    private getColumns(): Columns {
        const width = this.size.width;
        const sources = this.config.showSource
            ? this.filteredEntries.map(e => AnsiUtils.visibleLength(e.source ?? '')).filter(n => n > 0)
            : [];
        const columns: Columns = {
            timestamp: this.config.showTimestamp ? this.formatTimestamp(new Date(0)).length : 0,
            level: this.config.showLevel ? 5 : 0,
            source: sources.length > 0 ? Math.min(MAX_SOURCE_WIDTH, Math.max(...sources)) : 0,
            messageX: 0,
            messageWidth: width
        };
        const used = () => (columns.timestamp ? columns.timestamp + 1 : 0) +
            (columns.level ? columns.level + 1 : 0) + (columns.source ? columns.source + 1 : 0);

        if (width - used() < MIN_MESSAGE) columns.source = 0;
        if (width - used() < MIN_MESSAGE) columns.timestamp = 0;
        if (width - used() < MIN_MESSAGE) columns.level = 0;

        columns.messageX = used();
        columns.messageWidth = Math.max(1, width - columns.messageX);
        return columns;
    }

    private dataLines(entry: LogEntry): string[] {
        const lines: string[] = [];
        if (entry.data !== undefined) {
            let json: string | undefined;
            try { json = JSON.stringify(entry.data, null, 2); } catch { json = String(entry.data); }
            lines.push(...(json ?? String(entry.data)).split('\n'));
        }
        return lines;
    }

    private messageLines(entry: LogEntry, columns: Columns): string[] {
        const message = entry.message.replace(/\t/g, '    ').replace(/\r/g, '');
        if (this.config.wrapLines) return wrapText(message, Math.max(2, columns.messageWidth));
        return message.split('\n').slice(0, 1).map(line => AnsiUtils.truncate(line, columns.messageWidth, '…'));
    }

    private countRows(entry: LogEntry, columns: Columns): number {
        const message = this.config.wrapLines
            ? wrapText(entry.message.replace(/\t/g, '    ').replace(/\r/g, ''), Math.max(2, columns.messageWidth)).length
            : 1;
        const stack = entry.stackTrace ? entry.stackTrace.split('\n').length : 0;
        return message + this.dataLines(entry).length + stack;
    }

    /** The styled rows of one entry, each exactly `size.width` cells. */
    private entryRows(entry: LogEntry, columns: Columns, selected: boolean): string[] {
        const width = this.size.width;
        const rows: string[] = [];
        const indent = ' '.repeat(columns.messageX);

        let prefix = '';
        if (columns.timestamp) {
            prefix += this.theme.applyColor(this.formatTimestamp(entry.timestamp).padEnd(columns.timestamp), 'muted') + ' ';
        }
        if (columns.level) prefix += this.levelBadge(entry.level) + ' ';
        if (columns.source) {
            const source = AnsiUtils.fit(AnsiUtils.truncate(entry.source ?? '', columns.source, '…'), columns.source);
            prefix += this.theme.applyColor(source, 'textSecondary') + ' ';
        }

        const messageColor: keyof ColorScheme = entry.level === LogLevel.DEBUG ? 'textSecondary' : 'textPrimary';
        this.messageLines(entry, columns).forEach((line, i) => {
            rows.push((i === 0 ? prefix : indent) + this.styleMessage(line, messageColor));
        });

        for (const line of this.dataLines(entry)) {
            rows.push(indent + this.theme.applyColor(AnsiUtils.truncate(line, columns.messageWidth, '…'), 'muted'));
        }
        if (entry.stackTrace) {
            for (const line of entry.stackTrace.split('\n')) {
                rows.push(indent + this.theme.applyColor(AnsiUtils.truncate(line.replace(/\t/g, '    '), columns.messageWidth, '…'), 'error'));
            }
        }

        return rows.map(row => {
            const fitted = AnsiUtils.fit(row, width);
            return selected ? this.highlightRow(fitted) : fitted;
        });
    }

    private levelBadge(level: LogLevel): string {
        const name = (LogLevel[level] ?? '?').padEnd(5).slice(0, 5);
        if (level === LogLevel.FATAL) {
            const colors = this.theme.getCurrentTheme().colors;
            if (this.theme.getColorCapabilities() === 0) {
                return AnsiUtils.bold() + AnsiUtils.reverse() + name + AnsiUtils.reset();
            }
            return AnsiUtils.bold() + AnsiUtils.setBackgroundColor(colors.error) +
                AnsiUtils.setForegroundColor(colors.selectionText) + name + AnsiUtils.reset();
        }
        const styled = this.theme.applyColor(name, this.getLevelColor(level));
        return level === LogLevel.ERROR ? AnsiUtils.bold() + styled : styled;
    }

    /** Color a message line, with search matches highlighted. */
    private styleMessage(text: string, color: keyof ColorScheme): string {
        const term = this.searchTerm;
        if (!this.isSearching || !term || !this.config.highlightMatches) {
            return this.theme.applyColor(text, color);
        }
        const haystack = this.config.caseSensitive ? text : text.toLowerCase();
        const needle = this.config.caseSensitive ? term : term.toLowerCase();
        let result = '';
        let last = 0;
        let index = haystack.indexOf(needle);
        while (index !== -1 && needle.length > 0) {
            if (index > last) result += this.theme.applyColor(text.slice(last, index), color);
            result += AnsiUtils.bold() + this.theme.applyColor(text.slice(index, index + needle.length), 'highlight');
            last = index + needle.length;
            index = haystack.indexOf(needle, last);
        }
        if (last < text.length) result += this.theme.applyColor(text.slice(last), color);
        return result;
    }

    /** Paint a full-width row with the selection background. */
    private highlightRow(row: string): string {
        const colors = this.theme.getCurrentTheme().colors;
        const on = this.theme.getColorCapabilities() === 0
            ? AnsiUtils.reverse()
            : AnsiUtils.setBackgroundColor(colors.selection);
        const reset = AnsiUtils.reset();
        return on + row.split(reset).join(reset + on) + reset;
    }

    render(): string {
        const { width, height } = this.size;
        const lines: string[] = [];

        if (this.isSearching && height > 0) {
            const count = this.filteredEntries.length;
            const status = this.searchTerm ? `${count} match${count === 1 ? '' : 'es'}` : '';
            const cursor = this.theme.getColorCapabilities() === 0 ? '_' : AnsiUtils.reverse() + ' ' + AnsiUtils.reset();
            const left = this.theme.applyColor('Search: ', 'warning') +
                this.theme.applyColor(this.searchTerm, 'textPrimary') + cursor;
            const room = width - AnsiUtils.visibleLength(left);
            lines.push(room > status.length + 1 && status
                ? left + ' '.repeat(room - status.length) + this.theme.applyColor(status, 'muted')
                : left);
        }

        const viewport = this.getViewportRows();
        this.clampScroll();

        if (this.filteredEntries.length === 0) {
            const message = this.entries.length === 0 ? 'No log entries' : 'No matching entries';
            lines.push(this.theme.applyColor(AnsiUtils.truncate(message, width, '…'), 'muted'));
        } else {
            const columns = this.getColumns();
            let row = 0;
            for (let i = 0; i < this.filteredEntries.length && row < this.scrollOffset + viewport; i++) {
                const entry = this.filteredEntries[i];
                const count = this.countRows(entry, columns);
                if (row + count > this.scrollOffset) {
                    const rows = this.entryRows(entry, columns, i === this.selectedIndex);
                    rows.forEach((line, j) => {
                        const r = row + j;
                        if (r >= this.scrollOffset && r < this.scrollOffset + viewport) lines.push(line);
                    });
                }
                row += count;
            }
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }
}

interface Columns {
    /** Width of each optional column, 0 when hidden. */
    timestamp: number;
    level: number;
    source: number;
    /** Column where the message starts, and the cells it gets. */
    messageX: number;
    messageWidth: number;
}

const MIN_MESSAGE = 16;
const MAX_SOURCE_WIDTH = 12;

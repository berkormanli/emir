import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { BORDER_CHARS } from '../../theme';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface Command {
    id: string;
    title: string;
    description?: string;
    icon?: string;
    shortcut?: string[];
    category?: string;
    keywords?: string[];
    action?: () => void | Promise<void>;
    subcommands?: Command[];
}

export interface CommandPaletteConfig {
    placeholder?: string;
    maxResults?: number;
    showShortcuts?: boolean;
    showCategories?: boolean;
    fuzzySearch?: boolean;
    historySize?: number;
    caseSensitive?: boolean;
    showRecent?: boolean;
    /** Optional error handler for rejected async command actions (avoids writing to stderr during rendering). */
    onCommandError?: (command: Command, error: unknown) => void;
    commands?: Command[];
}

export type CommandPaletteOptions = CommandPaletteConfig;

interface CommandWithScore extends Command {
    score: number;
    matches?: { start: number; end: number }[];
    /** Heading the result is listed under ('' for none). */
    group?: string;
}

type ResultRow = { kind: 'header'; text: string } | { kind: 'item'; index: number };

const KEY_NAMES: Record<string, string> = {
    ctrl: 'Ctrl', control: 'Ctrl', cmd: 'Cmd', command: 'Cmd', meta: 'Meta', super: 'Super', win: 'Win',
    alt: 'Alt', option: 'Alt', opt: 'Alt', shift: 'Shift', enter: 'Enter', return: 'Enter',
    esc: 'Esc', escape: 'Esc', tab: 'Tab', space: 'Space', backspace: 'Backspace', delete: 'Del', del: 'Del',
    up: '↑', down: '↓', left: '←', right: '→', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home', end: 'End'
};

/**
 * Readable shortcut text: `['ctrl', 'o']` becomes `Ctrl+O`. When the entries
 * are whole combinations (`['ctrl+o', 'cmd+o']`) they are alternatives,
 * shown as `Ctrl+O / Cmd+O`.
 */
export function formatShortcut(keys: string[]): string {
    const formatKey = (key: string): string => {
        const trimmed = key.trim();
        const named = KEY_NAMES[trimmed.toLowerCase()];
        if (named) return named;
        if (/^f\d{1,2}$/i.test(trimmed)) return trimmed.toUpperCase();
        if (AnsiUtils.visibleLength(trimmed) === 1) return trimmed.toUpperCase();
        return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    };
    const combo = (text: string) => text.split('+').filter(Boolean).map(formatKey).join('+');
    const parts = keys.filter(k => k.trim().length > 0);
    if (parts.some(k => k.length > 1 && k.includes('+'))) {
        return parts.map(combo).join(' / ');
    }
    return parts.map(formatKey).join('+');
}

export class CommandPalette extends BaseComponent {
    private commands: Command[] = [];
    private recentCommands: Command[] = [];
    private searchResults: CommandWithScore[] = [];
    private selectedIndex = 0;
    private searchQuery = '';
    private isShowing = false;
    private config: Required<Omit<CommandPaletteConfig, 'commands'>>;
    private theme: ThemeManager;
    private history: string[] = [];
    private scrollOffset = 0;

    constructor(id: string, options?: CommandPaletteOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: CommandPaletteConfig);
    constructor(
        id: string,
        optionsOrPosition?: CommandPaletteOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | CommandPaletteConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<CommandPaletteOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 60, height: 15 }
        );
        super(id, position, size);
        this.visible = false;
        this.config = {
            placeholder: config.placeholder ?? 'Type a command or search...',
            maxResults: config.maxResults ?? 10,
            showShortcuts: config.showShortcuts ?? true,
            showCategories: config.showCategories ?? true,
            fuzzySearch: config.fuzzySearch ?? true,
            historySize: config.historySize ?? 20,
            caseSensitive: config.caseSensitive ?? false,
            showRecent: config.showRecent ?? true,
            onCommandError: config.onCommandError ?? (() => {})
        };
        this.theme = ThemeManager.getInstance();
        if (config.commands) this.registerCommands(config.commands);
    }

    registerCommand(command: Command): void {
        this.commands.push(command);
        this.refreshResults();
    }

    registerCommands(commands: Command[]): void {
        this.commands.push(...commands);
        this.refreshResults();
    }

    unregisterCommand(commandId: string): void {
        const index = this.commands.findIndex(cmd => cmd.id === commandId);
        if (index !== -1) {
            this.commands.splice(index, 1);
            this.recentCommands = this.recentCommands.filter(cmd => cmd.id !== commandId);
            this.refreshResults();
        }
    }

    show(): void {
        this.isShowing = true;
        this.visible = true;
        this.searchQuery = '';
        this.scrollOffset = 0;
        this.focus();
        this.performSearch();
        this.markDirty();
    }

    /**
     * Re-run the current search while the palette is open, keeping the
     * selection where possible.
     */
    private refreshResults(): void {
        if (!this.isShowing) return;
        const selected = this.selectedIndex;
        this.performSearch();
        this.selectedIndex = Math.max(0, Math.min(selected, this.searchResults.length - 1));
        this.markDirty();
    }

    hide(): void {
        this.isShowing = false;
        this.visible = false;
        this.blur();
        this.markDirty();
    }

    toggle(): void {
        if (this.isShowing) {
            this.hide();
        } else {
            this.show();
        }
    }

    executeCommand(commandId: string): void {
        const command = this.commands.find(cmd => cmd.id === commandId);
        if (command && command.action) {
            const result = command.action();
            if (result instanceof Promise) {
                result.catch((error) => this.config.onCommandError(command, error));
            }

            this.addToHistory(command);
            this.hide();
        }
    }

    private addToHistory(command: Command): void {
        const existingIndex = this.recentCommands.findIndex(cmd => cmd.id === command.id);
        if (existingIndex !== -1) {
            this.recentCommands.splice(existingIndex, 1);
        }

        this.recentCommands.unshift(command);
        if (this.recentCommands.length > this.config.historySize) {
            this.recentCommands = this.recentCommands.slice(0, this.config.historySize);
        }
    }

    handleInput(input: InputEvent): boolean {
        if (!this.isShowing) return false;
        if (input.type === 'paste') {
            const clean = (input.text ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) {
                this.searchQuery += clean;
                this.performSearch();
                this.markDirty();
            }
            return true;
        }
        if (input.type !== 'key') return false;

        switch (input.key) {
            case 'up':
            case 'ArrowUp':
                this.moveSelection(-1);
                return true;

            case 'down':
            case 'ArrowDown':
                this.moveSelection(1);
                return true;

            case 'pageup':
                this.moveSelection(-Math.max(1, this.getResultRows() - 1), false);
                return true;

            case 'pagedown':
                this.moveSelection(Math.max(1, this.getResultRows() - 1), false);
                return true;

            case 'enter':
            case 'Return':
                this.executeSelected();
                return true;

            case 'tab':
                if (!input.shift && this.searchResults.length === 1) {
                    this.executeSelected();
                } else {
                    this.moveSelection(input.shift ? -1 : 1);
                }
                return true;

            case 'escape':
                this.hide();
                return true;

            case 'backspace':
                if (this.searchQuery.length > 0) {
                    this.searchQuery = this.searchQuery.slice(0, -1);
                    this.performSearch();
                    this.markDirty();
                }
                return true;
        }

        if (input.ctrl || input.alt || !input.key) return false;
        const char = input.key === 'space' ? ' ' : input.key;
        if (char.length === 1) {
            this.searchQuery += char;
            this.performSearch();
            this.markDirty();
            return true;
        }

        return false;
    }

    /** Move the selection; single steps wrap around the ends. */
    private moveSelection(delta: number, wrap = true): void {
        const count = this.searchResults.length;
        if (count === 0) return;
        let next = this.selectedIndex + delta;
        if (wrap && Math.abs(delta) === 1) {
            next = (next + count) % count;
        } else {
            next = Math.max(0, Math.min(count - 1, next));
        }
        if (next !== this.selectedIndex) {
            this.selectedIndex = next;
            this.markDirty();
        }
    }

    private executeSelected(): void {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.searchResults.length) {
            const command = this.searchResults[this.selectedIndex];
            this.executeCommand(command.id);
        }
    }

    private performSearch(): void {
        if (this.searchQuery.length === 0) {
            // Recent commands first, then the rest in registration order
            const recent = this.config.showRecent ? this.recentCommands : [];
            const recentIds = new Set(recent.map(cmd => cmd.id));
            const results: CommandWithScore[] = [
                ...recent.map(cmd => ({ ...cmd, score: 1000, group: 'Recent' })),
                ...this.commands.filter(cmd => !recentIds.has(cmd.id)).map(cmd => ({ ...cmd, score: 500, group: cmd.category ?? '' }))
            ];
            this.searchResults = this.groupResults(results).slice(0, this.config.maxResults);
            this.selectedIndex = 0;
            this.scrollOffset = 0;
            return;
        }

        const results: CommandWithScore[] = [];

        for (const command of this.commands) {
            const score = this.calculateScore(command, this.searchQuery);
            if (score > 0) {
                results.push({
                    ...command,
                    score,
                    group: command.category ?? '',
                    matches: this.findMatches(command, this.searchQuery)
                });
            }
        }

        results.sort((a, b) => b.score - a.score);
        this.searchResults = this.groupResults(results.slice(0, this.config.maxResults));
        this.selectedIndex = 0;
        this.scrollOffset = 0;
    }

    /**
     * With categories shown, keep each category's results together, in the
     * order the categories first appear, so no heading is repeated.
     */
    private groupResults(results: CommandWithScore[]): CommandWithScore[] {
        if (!this.config.showCategories) return results;
        const groups = new Map<string, CommandWithScore[]>();
        for (const result of results) {
            const key = result.group ?? '';
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key)!.push(result);
        }
        return Array.from(groups.values()).flat();
    }

    private calculateScore(command: Command, query: string): number {
        const queryLower = this.config.caseSensitive ? query : query.toLowerCase();
        const title = this.config.caseSensitive ? command.title : command.title.toLowerCase();
        const description = command.description ?
            (this.config.caseSensitive ? command.description : command.description.toLowerCase()) : '';

        let score = 0;

        if (this.config.fuzzySearch) {
            score += this.fuzzyMatch(title, queryLower) * 10;
            score += this.fuzzyMatch(description, queryLower) * 5;

            if (command.keywords) {
                for (const keyword of command.keywords) {
                    const kw = this.config.caseSensitive ? keyword : keyword.toLowerCase();
                    score += this.fuzzyMatch(kw, queryLower) * 3;
                }
            }

            if (command.category) {
                const cat = this.config.caseSensitive ? command.category : command.category.toLowerCase();
                score += this.fuzzyMatch(cat, queryLower) * 2;
            }
        } else {
            if (title.includes(queryLower)) score += 100;
            if (description.includes(queryLower)) score += 50;
            if (title.startsWith(queryLower)) score += 50;

            if (command.keywords) {
                for (const keyword of command.keywords) {
                    const kw = this.config.caseSensitive ? keyword : keyword.toLowerCase();
                    if (kw.includes(queryLower)) score += 25;
                }
            }
        }

        // Typing a shortcut ("ctrl+o") finds its command; a fragment of a key
        // name ("c" in "ctrl") is not a match on its own
        if (command.shortcut && command.shortcut.length > 0) {
            const shortcut = formatShortcut(command.shortcut).toLowerCase();
            if (shortcut === queryLower.trim() || command.shortcut.join('+').toLowerCase() === queryLower.trim()) {
                score += 150;
            } else if (score > 0 && shortcut.includes(queryLower)) {
                score += 15;
            }
        }

        return score;
    }

    private fuzzyMatch(text: string, pattern: string): number {
        let score = 0;
        let patternIdx = 0;
        let consecutiveMatches = 0;

        for (let i = 0; i < text.length && patternIdx < pattern.length; i++) {
            if (text[i] === pattern[patternIdx]) {
                patternIdx++;
                consecutiveMatches++;
                score += 10;

                if (i === 0 || text[i - 1] === ' ') {
                    score += 20;
                }
            } else {
                consecutiveMatches = 0;
            }

            if (consecutiveMatches > 1) {
                score += consecutiveMatches * 2;
            }
        }

        return patternIdx === pattern.length ? score : 0;
    }

    private findMatches(command: Command, query: string): { start: number; end: number }[] {
        const matches: { start: number; end: number }[] = [];
        const queryLower = this.config.caseSensitive ? query : query.toLowerCase();
        const title = this.config.caseSensitive ? command.title : command.title.toLowerCase();

        if (queryLower.length === 0) return matches;

        let start = title.indexOf(queryLower);
        while (start !== -1) {
            matches.push({ start, end: start + queryLower.length });
            start = title.indexOf(queryLower, start + queryLower.length);
        }
        if (matches.length > 0 || !this.config.fuzzySearch) return matches;

        // Fuzzy: highlight the characters of the subsequence match
        let q = 0;
        for (let i = 0; i < title.length && q < queryLower.length; i++) {
            if (title[i] !== queryLower[q]) continue;
            const last = matches[matches.length - 1];
            if (last && last.end === i) last.end = i + 1;
            else matches.push({ start: i, end: i + 1 });
            q++;
        }
        return q === queryLower.length ? matches : [];
    }

    /** Whether the palette is drawn in a box (needs room for it). */
    private isBoxed(): boolean {
        return this.size.width >= 20 && this.size.height >= 6;
    }

    /** Rows available for results. */
    private getResultRows(): number {
        const { height } = this.size;
        return Math.max(0, this.isBoxed() ? height - 4 : height - 1);
    }

    private buildRows(): ResultRow[] {
        const rows: ResultRow[] = [];
        let lastGroup: string | undefined;
        this.searchResults.forEach((result, index) => {
            const group = result.group ?? '';
            if (this.config.showCategories && group !== lastGroup) {
                if (group) rows.push({ kind: 'header', text: group });
                lastGroup = group;
            }
            rows.push({ kind: 'item', index });
        });
        return rows;
    }

    /** Paint a row with the selection background. */
    private highlightRow(row: string): string {
        const colors = this.theme.getCurrentTheme().colors;
        if (this.theme.getColorCapabilities() === 0) {
            return AnsiUtils.reverse() + AnsiUtils.stripAnsi(row) + AnsiUtils.reset();
        }
        const on = AnsiUtils.setBackgroundColor(colors.selection);
        const reset = AnsiUtils.reset();
        return on + row.split(reset).join(reset + on) + reset;
    }

    private renderTitle(command: CommandWithScore, maxWidth: number, selected: boolean): string {
        const title = AnsiUtils.truncate(command.title, maxWidth, '…');
        const truncated = title !== command.title;
        const kept = truncated ? title.slice(0, -1) : title;
        const base: 'selectionText' | 'textPrimary' = selected ? 'selectionText' : 'textPrimary';
        const ranges = (command.matches ?? []).filter(m => m.start < kept.length);
        let out = '';
        let last = 0;
        for (const range of ranges) {
            const end = Math.min(range.end, kept.length);
            if (range.start > last) out += this.theme.applyColor(kept.slice(last, range.start), base);
            out += AnsiUtils.bold() + this.theme.applyColor(kept.slice(range.start, end), 'highlight');
            last = end;
        }
        if (last < kept.length) out += this.theme.applyColor(kept.slice(last), base);
        if (truncated) out += this.theme.applyColor('…', base);
        return out;
    }

    private renderItem(command: CommandWithScore, width: number, selected: boolean): string {
        const indent = this.config.showCategories && command.group ? 2 : 0;
        const shortcut = this.config.showShortcuts && command.shortcut && command.shortcut.length > 0
            ? formatShortcut(command.shortcut) : '';
        const icon = command.icon ? command.icon + ' ' : '';
        const iconWidth = AnsiUtils.visibleLength(icon);
        let shortcutWidth = AnsiUtils.visibleLength(shortcut);
        // Drop the shortcut before squeezing the title below 8 cells
        if (shortcutWidth && width - indent - iconWidth - shortcutWidth - 2 < Math.min(8, AnsiUtils.visibleLength(command.title))) {
            shortcutWidth = 0;
        }
        const titleRoom = Math.max(1, width - indent - iconWidth - (shortcutWidth ? shortcutWidth + 2 : 0));

        let line = ' '.repeat(indent) + icon + this.renderTitle(command, titleRoom, selected);
        if (command.description) {
            const room = titleRoom - AnsiUtils.visibleLength(command.title) - 2;
            if (room >= 10) {
                line += '  ' + this.theme.applyColor(AnsiUtils.truncate(command.description, room, '…'), selected ? 'selectionText' : 'muted');
            }
        }
        if (shortcutWidth) {
            const gap = Math.max(1, width - AnsiUtils.visibleLength(line) - shortcutWidth);
            line += ' '.repeat(gap) + this.theme.applyColor(shortcut, selected ? 'selectionText' : 'textSecondary');
        }
        return AnsiUtils.fit(line, width);
    }

    render(): string {
        if (!this.isShowing) return '';

        const { width, height } = this.size;
        const boxed = this.isBoxed();
        const theme = this.theme;
        const chars = theme.isUnicodeSupported() ? BORDER_CHARS.rounded : theme.getBorderChars();
        const border = (text: string) => theme.applyBorderColor(text);
        // Content width between the borders and their one-cell padding
        const inner = Math.max(0, boxed ? width - 4 : width - 1);
        const frameRow = (content: string, highlighted = false): string => {
            const padded = ' ' + AnsiUtils.fit(content, inner) + (boxed ? ' ' : '');
            const body = highlighted ? this.highlightRow(padded) : padded;
            return boxed ? border(chars.vertical) + body + border(chars.vertical) : body;
        };

        // Input line
        const prompt = theme.applyColor('❯ ', 'primary');
        let input: string;
        if (this.searchQuery.length > 0) {
            const cursor = theme.getColorCapabilities() === 0 ? '_' : AnsiUtils.reverse() + ' ' + AnsiUtils.reset();
            const room = Math.max(0, inner - 3);
            // Keep the end of a long query (where the cursor is) visible
            let query = this.searchQuery;
            while (AnsiUtils.visibleLength(query) > room && query.length > 0) query = query.slice(1);
            input = prompt + theme.applyColor(query, 'textPrimary') + cursor;
        } else {
            input = prompt + theme.applyColor(AnsiUtils.truncate(this.config.placeholder, Math.max(0, inner - 2), '…'), 'textDisabled');
        }

        const lines: string[] = [];
        if (boxed) lines.push(border(chars.topLeft + chars.horizontal.repeat(width - 2) + chars.topRight));
        lines.push(frameRow(input));
        if (boxed) lines.push(border((chars.leftT ?? chars.vertical) + chars.horizontal.repeat(width - 2) + (chars.rightT ?? chars.vertical)));

        // Results, scrolled so the selection stays visible
        const viewport = this.getResultRows();
        const rows = this.buildRows();
        const body: string[] = [];
        if (this.searchResults.length === 0) {
            const message = this.searchQuery.length > 0 ? 'No commands found' : 'No commands';
            body.push(frameRow(theme.applyColor(AnsiUtils.truncate(message, inner, '…'), 'textDisabled')));
        } else {
            const selectedRow = rows.findIndex(r => r.kind === 'item' && r.index === this.selectedIndex);
            if (selectedRow !== -1) {
                // Show the category heading above the first item of a group
                const wanted = selectedRow > 0 && rows[selectedRow - 1].kind === 'header' ? selectedRow - 1 : selectedRow;
                if (wanted < this.scrollOffset) this.scrollOffset = wanted;
                if (selectedRow >= this.scrollOffset + viewport) this.scrollOffset = selectedRow - viewport + 1;
            }
            this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, rows.length - viewport));

            for (const row of rows.slice(this.scrollOffset, this.scrollOffset + viewport)) {
                if (row.kind === 'header') {
                    body.push(frameRow(AnsiUtils.bold() + theme.applyColor(AnsiUtils.truncate(row.text, inner, '…'), 'muted')));
                } else {
                    const selected = row.index === this.selectedIndex;
                    body.push(frameRow(this.renderItem(this.searchResults[row.index], inner, selected), selected));
                }
            }
        }
        while (body.length < viewport) body.push(frameRow(''));
        lines.push(...body.slice(0, viewport));

        if (boxed) {
            const count = this.searchResults.length > 0 ? ` ${this.selectedIndex + 1}/${this.searchResults.length} ` : '';
            const hints = ' ↑↓ select · ⏎ run · esc close ';
            const room = width - 4;
            let label = '';
            if (AnsiUtils.visibleLength(hints) + count.length + 1 <= room) label = hints;
            const fill = Math.max(0, room - AnsiUtils.visibleLength(label) - count.length);
            lines.push(border(chars.bottomLeft + chars.horizontal) +
                (label ? theme.applyColor(label, 'muted') : '') +
                border(chars.horizontal.repeat(fill)) +
                (count && count.length <= room ? theme.applyColor(count, 'muted') : '') +
                border(chars.horizontal + chars.bottomRight));
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }
}

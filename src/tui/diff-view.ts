import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';
import { fitFrame } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export type DiffViewMode = 'unified' | 'split';

export interface DiffLine {
    type: 'context' | 'add' | 'remove';
    text: string;
    oldLine?: number;
    newLine?: number;
}

export interface DiffHunk {
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    header?: string;
    lines: DiffLine[];
}

export interface DiffViewOptions {
    before?: string;
    after?: string;
    diff?: string;
    hunks?: DiffHunk[];
    mode?: DiffViewMode;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    showLineNumbers?: boolean;
    showStats?: boolean;
    contextLines?: number;
}

/** Compute unified diff hunks between two strings using LCS with prefix/suffix trimming. */
export function computeLineDiff(before: string, after: string, contextLines = 3): DiffHunk[] {
    if (before === after) return [];
    const a = before.replace(/\r\n/g, '\n').split('\n');
    const b = after.replace(/\r\n/g, '\n').split('\n');

    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;

    let suffix = 0;
    while (
        suffix < a.length - prefix &&
        suffix < b.length - prefix &&
        a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
        suffix++;
    }

    const aMid = a.slice(prefix, a.length - suffix);
    const bMid = b.slice(prefix, b.length - suffix);

    const allLines: DiffLine[] = [];
    for (let i = 0; i < prefix; i++) {
        allLines.push({ type: 'context', text: a[i], oldLine: i + 1, newLine: i + 1 });
    }

    const m = aMid.length;
    const n = bMid.length;
    if (m * n <= 1_000_000) {
        const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
        for (let i = m - 1; i >= 0; i--) {
            for (let j = n - 1; j >= 0; j--) {
                dp[i][j] = aMid[i] === bMid[j]
                    ? dp[i + 1][j + 1] + 1
                    : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
        let i = 0;
        let j = 0;
        while (i < m && j < n) {
            if (aMid[i] === bMid[j]) {
                allLines.push({ type: 'context', text: aMid[i], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
                i++;
                j++;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                allLines.push({ type: 'remove', text: aMid[i], oldLine: prefix + i + 1 });
                i++;
            } else {
                allLines.push({ type: 'add', text: bMid[j], newLine: prefix + j + 1 });
                j++;
            }
        }
        while (i < m) {
            allLines.push({ type: 'remove', text: aMid[i], oldLine: prefix + i + 1 });
            i++;
        }
        while (j < n) {
            allLines.push({ type: 'add', text: bMid[j], newLine: prefix + j + 1 });
            j++;
        }
    } else {
        for (let i = 0; i < m; i++) {
            allLines.push({ type: 'remove', text: aMid[i], oldLine: prefix + i + 1 });
        }
        for (let j = 0; j < n; j++) {
            allLines.push({ type: 'add', text: bMid[j], newLine: prefix + j + 1 });
        }
    }

    for (let k = 0; k < suffix; k++) {
        const ai = a.length - suffix + k;
        const bi = b.length - suffix + k;
        allLines.push({ type: 'context', text: a[ai], oldLine: ai + 1, newLine: bi + 1 });
    }

    // Group changed lines + context into hunks.
    const ctx = Math.max(0, contextLines);
    const changedIndices: number[] = [];
    for (let idx = 0; idx < allLines.length; idx++) {
        if (allLines[idx].type !== 'context') changedIndices.push(idx);
    }
    if (changedIndices.length === 0) return [];

    const ranges: Array<[number, number]> = [];
    let start = Math.max(0, changedIndices[0] - ctx);
    let end = Math.min(allLines.length - 1, changedIndices[0] + ctx);
    for (let c = 1; c < changedIndices.length; c++) {
        const nextStart = Math.max(0, changedIndices[c] - ctx);
        const nextEnd = Math.min(allLines.length - 1, changedIndices[c] + ctx);
        if (nextStart <= end + 1) {
            end = nextEnd;
        } else {
            ranges.push([start, end]);
            start = nextStart;
            end = nextEnd;
        }
    }
    ranges.push([start, end]);

    return ranges.map(([s, e]) => {
        const slice = allLines.slice(s, e + 1);
        const oldLines = slice.filter((l) => l.type !== 'add').length;
        const newLines = slice.filter((l) => l.type !== 'remove').length;
        const firstOld = slice.find((l) => l.oldLine !== undefined)?.oldLine ?? 1;
        const firstNew = slice.find((l) => l.newLine !== undefined)?.newLine ?? 1;
        return {
            oldStart: firstOld,
            oldLines,
            newStart: firstNew,
            newLines,
            lines: slice
        };
    });
}

function parseUnifiedDiff(patch: string): DiffHunk[] {
    const rawLines = patch.replace(/\r\n/g, '\n').split('\n');
    const hunks: DiffHunk[] = [];
    let current: DiffHunk | null = null;
    let oldLine = 0;
    let newLine = 0;

    for (const line of rawLines) {
        const match = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)$/.exec(line);
        if (match) {
            current = {
                oldStart: Number(match[1]),
                oldLines: match[2] !== undefined ? Number(match[2]) : 1,
                newStart: Number(match[3]),
                newLines: match[4] !== undefined ? Number(match[4]) : 1,
                header: match[5]?.trim() || undefined,
                lines: []
            };
            oldLine = current.oldStart;
            newLine = current.newStart;
            hunks.push(current);
            continue;
        }
        if (!current) continue;
        if (line.startsWith('+')) {
            current.lines.push({ type: 'add', text: line.slice(1), newLine: newLine++ });
        } else if (line.startsWith('-')) {
            current.lines.push({ type: 'remove', text: line.slice(1), oldLine: oldLine++ });
        } else if (line.startsWith(' ')) {
            current.lines.push({ type: 'context', text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
        }
    }

    return hunks;
}

/**
 * Unified and side-by-side diff viewer with line numbers, stats, and hunk navigation (`n`/`p`).
 */
export class DiffView extends BaseComponent {
    private hunks: DiffHunk[] = [];
    private mode: DiffViewMode;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private showLineNumbers: boolean;
    private showStats: boolean;
    private contextLines: number;
    private scrollY = 0;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: DiffViewOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 80, height: 20 }
    ) {
        super(id, position, size);
        this.mode = options.mode ?? 'unified';
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? true;
        this.showLineNumbers = options.showLineNumbers ?? true;
        this.showStats = options.showStats ?? true;
        this.contextLines = Math.max(0, options.contextLines ?? 3);
        this.theme = ThemeManager.getInstance();

        if (options.hunks) this.hunks = options.hunks;
        else if (options.diff !== undefined) this.hunks = parseUnifiedDiff(options.diff);
        else if (options.before !== undefined || options.after !== undefined) {
            this.hunks = computeLineDiff(options.before ?? '', options.after ?? '', this.contextLines);
        }
    }

    setStrings(before: string, after: string): void {
        this.hunks = computeLineDiff(before, after, this.contextLines);
        this.scrollY = 0;
        this.markDirty();
    }

    setUnifiedDiff(patch: string): void {
        this.hunks = parseUnifiedDiff(patch);
        this.scrollY = 0;
        this.markDirty();
    }

    setHunks(hunks: DiffHunk[]): void {
        this.hunks = hunks;
        this.scrollY = 0;
        this.markDirty();
    }

    getHunks(): readonly DiffHunk[] {
        return this.hunks;
    }

    setMode(mode: DiffViewMode): void {
        if (this.mode === mode) return;
        this.mode = mode;
        this.scrollY = 0;
        this.markDirty();
    }

    getMode(): DiffViewMode {
        return this.mode;
    }

    getStats(): { additions: number; deletions: number } {
        let additions = 0;
        let deletions = 0;
        for (const hunk of this.hunks) {
            for (const line of hunk.lines) {
                if (line.type === 'add') additions++;
                else if (line.type === 'remove') deletions++;
            }
        }
        return { additions, deletions };
    }

    getScrollOffset(): number {
        return this.scrollY;
    }

    scrollTo(y: number): void {
        const { rows } = this.buildRows(this.getInnerWidth());
        const maxY = Math.max(0, rows.length - this.getViewportHeight());
        this.scrollY = Math.max(0, Math.min(maxY, Math.floor(y)));
        this.markDirty();
    }

    scrollBy(dy: number): void {
        this.scrollTo(this.scrollY + dy);
    }

    nextHunk(): void {
        const { hunkRows } = this.buildRows(this.getInnerWidth());
        const next = hunkRows.find((row) => row > this.scrollY);
        if (next !== undefined) this.scrollTo(next);
    }

    previousHunk(): void {
        const { hunkRows } = this.buildRows(this.getInnerWidth());
        for (let i = hunkRows.length - 1; i >= 0; i--) {
            if (hunkRows[i] < this.scrollY) {
                this.scrollTo(hunkRows[i]);
                return;
            }
        }
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 2;
    }

    private getInnerWidth(): number {
        return Math.max(1, this.size.width - (this.hasBorder() ? 2 : 0));
    }

    private getViewportHeight(): number {
        return Math.max(0, this.size.height - (this.hasBorder() ? 2 : 0));
    }

    private formatHunkHeader(hunk: DiffHunk): string {
        const suffix = hunk.header ? ` ${hunk.header}` : '';
        return `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@${suffix}`;
    }

    private lineNumWidth(): number {
        let max = 1;
        for (const h of this.hunks) {
            max = Math.max(max, h.oldStart + h.oldLines, h.newStart + h.newLines);
        }
        return String(max).length;
    }

    private buildRows(width: number): { rows: string[]; hunkRows: number[] } {
        if (this.hunks.length === 0) {
            return {
                rows: [AnsiUtils.fit(this.theme.applyColor('No differences', 'muted'), width)],
                hunkRows: []
            };
        }

        const rows: string[] = [];
        const hunkRows: number[] = [];
        const numW = this.showLineNumbers ? this.lineNumWidth() : 0;
        const unicode = this.theme.isUnicodeSupported();

        if (this.mode === 'unified') {
            for (const hunk of this.hunks) {
                hunkRows.push(rows.length);
                rows.push(AnsiUtils.fit(this.theme.applyColor(this.formatHunkHeader(hunk), 'info'), width));
                for (const line of hunk.lines) {
                    const oldCol = this.showLineNumbers ? (line.oldLine !== undefined ? String(line.oldLine).padStart(numW) : ' '.repeat(numW)) + ' ' : '';
                    const newCol = this.showLineNumbers ? (line.newLine !== undefined ? String(line.newLine).padStart(numW) : ' '.repeat(numW)) + ' ' : '';
                    const prefix = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
                    const gutter = this.theme.applyColor(oldCol + newCol, 'muted');
                    const textW = Math.max(0, width - oldCol.length - newCol.length - 1);
                    const body = AnsiUtils.truncate(prefix + line.text, textW + 1);
                    const styledBody = line.type === 'add'
                        ? this.theme.applyColor(body, 'success')
                        : line.type === 'remove'
                            ? this.theme.applyColor(body, 'error')
                            : body;
                    rows.push(AnsiUtils.fit(gutter + styledBody, width));
                }
            }
        } else {
            const sep = this.theme.applyColor(unicode ? '│' : '|', 'muted');
            const leftW = Math.max(1, Math.floor((width - 1) / 2));
            const rightW = Math.max(1, width - 1 - leftW);
            const formatSide = (line: DiffLine | undefined, side: 'old' | 'new', colW: number): string => {
                if (!line) return ' '.repeat(colW);
                const num = side === 'old' ? line.oldLine : line.newLine;
                const numStr = this.showLineNumbers
                    ? (num !== undefined ? String(num).padStart(numW) : ' '.repeat(numW)) + ' '
                    : '';
                const textW = Math.max(0, colW - numStr.length);
                const prefix = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
                const rawBody = AnsiUtils.fit(prefix + line.text, textW);
                const body = line.type === 'add'
                    ? this.theme.applyColor(rawBody, 'success')
                    : line.type === 'remove'
                        ? this.theme.applyColor(rawBody, 'error')
                        : rawBody;
                return this.theme.applyColor(numStr, 'muted') + body;
            };

            for (const hunk of this.hunks) {
                hunkRows.push(rows.length);
                rows.push(AnsiUtils.fit(this.theme.applyColor(this.formatHunkHeader(hunk), 'info'), width));
                let i = 0;
                while (i < hunk.lines.length) {
                    const cur = hunk.lines[i];
                    if (cur.type === 'context') {
                        rows.push(AnsiUtils.fit(
                            formatSide(cur, 'old', leftW) + sep + formatSide(cur, 'new', rightW),
                            width
                        ));
                        i++;
                        continue;
                    }
                    const removes: DiffLine[] = [];
                    const adds: DiffLine[] = [];
                    while (i < hunk.lines.length && hunk.lines[i].type === 'remove') {
                        removes.push(hunk.lines[i++]);
                    }
                    while (i < hunk.lines.length && hunk.lines[i].type === 'add') {
                        adds.push(hunk.lines[i++]);
                    }
                    const pairs = Math.max(removes.length, adds.length);
                    for (let p = 0; p < pairs; p++) {
                        rows.push(AnsiUtils.fit(
                            formatSide(removes[p], 'old', leftW) + sep + formatSide(adds[p], 'new', rightW),
                            width
                        ));
                    }
                }
            }
        }

        return { rows, hunkRows };
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (mouse && mouse.action === 'scroll') {
                if (mouse.button === 'wheel-up') {
                    this.scrollBy(-3);
                    return true;
                }
                if (mouse.button === 'wheel-down') {
                    this.scrollBy(3);
                    return true;
                }
            }
            return false;
        }

        if (input.type !== 'key' || input.ctrl || input.alt) return false;
        const page = Math.max(1, this.getViewportHeight() - 1);

        switch (input.key) {
            case 'up':
            case 'k':
                this.scrollBy(-1);
                return true;
            case 'down':
            case 'j':
                this.scrollBy(1);
                return true;
            case 'pageup':
                this.scrollBy(-page);
                return true;
            case 'pagedown':
                this.scrollBy(page);
                return true;
            case 'home':
            case 'g':
                this.scrollTo(0);
                return true;
            case 'end':
            case 'G':
                this.scrollTo(Number.MAX_SAFE_INTEGER);
                return true;
            case 'n':
                this.nextHunk();
                return true;
            case 'p':
                this.previousHunk();
                return true;
            case 'm':
                this.setMode(this.mode === 'unified' ? 'split' : 'unified');
                return true;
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
        const innerW = this.getInnerWidth();
        const innerH = this.getViewportHeight();
        const { rows } = this.buildRows(innerW);
        const maxY = Math.max(0, rows.length - innerH);
        if (this.scrollY > maxY) this.scrollY = maxY;
        const visible = rows.slice(this.scrollY, this.scrollY + innerH);

        if (!bordered) {
            this.markClean();
            return fitFrame(visible, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const stats = this.showStats ? this.getStats() : null;
        const statsText = stats ? `+${stats.additions} -${stats.deletions}` : '';
        const headingParts = [this.title, statsText].filter(Boolean).join(' · ');
        const heading = headingParts ? ` ${AnsiUtils.truncate(headingParts, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(heading));

        const out: string[] = [];
        out.push(paint(chars.topLeft + heading + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < innerH; i++) {
            out.push(paint(chars.vertical) + AnsiUtils.fit(visible[i] ?? '', innerW) + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

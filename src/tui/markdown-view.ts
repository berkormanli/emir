import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';
import { fitFrame, wrapText } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface MarkdownViewOptions {
    markdown?: string;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    showScrollbar?: boolean;
    padding?: number;
    scrollStep?: number;
}

function isTableSeparator(line: string): boolean {
    const trimmed = line.trim();
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Zero-dependency scrollable terminal Markdown viewer.
 */
export class MarkdownView extends BaseComponent {
    private markdown: string;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private showScrollbar: boolean;
    private padding: number;
    private scrollStep: number;
    private scrollY = 0;
    private cachedWidth = -1;
    private cachedUnicode = true;
    private cachedLines: string[] = [];
    private theme: ThemeManager;

    constructor(
        id: string,
        markdownOrOptions: string | MarkdownViewOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 70, height: 20 }
    ) {
        const options: MarkdownViewOptions = typeof markdownOrOptions === 'string'
            ? { markdown: markdownOrOptions }
            : markdownOrOptions;
        super(id, position, size);
        this.markdown = options.markdown ?? '';
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? false;
        this.showScrollbar = options.showScrollbar ?? true;
        this.padding = Math.max(0, Math.floor(options.padding ?? 0));
        this.scrollStep = Math.max(1, Math.floor(options.scrollStep ?? 1));
        this.theme = ThemeManager.getInstance();
    }

    setMarkdown(markdown: string): void {
        if (this.markdown === markdown) return;
        this.markdown = markdown;
        this.cachedWidth = -1;
        this.scrollY = Math.min(this.scrollY, this.getMaxScroll());
        this.markDirty();
    }

    getMarkdown(): string {
        return this.markdown;
    }

    scrollTo(y: number): void {
        this.scrollY = Math.max(0, Math.min(this.getMaxScroll(), Math.floor(y)));
        this.markDirty();
    }

    scrollBy(dy: number): void {
        this.scrollTo(this.scrollY + dy);
    }

    scrollToTop(): void {
        this.scrollTo(0);
    }

    scrollToBottom(): void {
        this.scrollTo(this.getMaxScroll());
    }

    getScrollOffset(): number {
        return this.scrollY;
    }

    getMaxScroll(): number {
        const vp = this.getViewport();
        const lines = this.getFormattedLines(vp.contentWidth);
        return Math.max(0, lines.length - vp.height);
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 2;
    }

    private getViewport(): { innerW: number; height: number; contentWidth: number; hasScrollbar: boolean } {
        const bordered = this.hasBorder();
        const innerW = Math.max(0, this.size.width - (bordered ? 2 : 0) - this.padding * 2);
        const innerH = Math.max(0, this.size.height - (bordered ? 2 : 0) - this.padding * 2);
        const lines = this.getFormattedLines(Math.max(1, innerW));
        const hasScrollbar = this.showScrollbar && innerW >= 2 && innerH >= 1 && lines.length > innerH;
        return {
            innerW,
            height: innerH,
            contentWidth: hasScrollbar ? innerW - 1 : innerW,
            hasScrollbar
        };
    }

    private renderInline(text: string): string {
        const caps = this.theme.getColorCapabilities();
        const colors = this.theme.getCurrentTheme().colors;
        const reset = AnsiUtils.reset();

        const codeTokens: string[] = [];
        let out = text.replace(/`([^`]+)`/g, (_, code: string) => {
            const styled = caps > 0
                ? AnsiUtils.setForegroundColor(colors.warning) + code + reset
                : code;
            codeTokens.push(styled);
            return `\u0000C${codeTokens.length - 1}\u0000`;
        });

        // Links: [text](url)
        out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) => {
            const styledLabel = caps > 0
                ? AnsiUtils.underline() + AnsiUtils.setForegroundColor(colors.link) + label + reset
                : label;
            const styledUrl = caps > 0
                ? ' ' + AnsiUtils.dim() + `(${url})` + reset
                : ` (${url})`;
            return styledLabel + styledUrl;
        });

        // Bold, strikethrough, italic
        out = out.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a?: string, b?: string) =>
            AnsiUtils.bold() + (a ?? b ?? '') + reset
        );
        out = out.replace(/~~([^~]+)~~/g, (_, s: string) => AnsiUtils.strikethrough() + s + reset);
        out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)|(?<!_)_([^_]+)_(?!_)/g, (_, a?: string, b?: string) =>
            AnsiUtils.italic() + (a ?? b ?? '') + reset
        );

        // Restore inline code tokens
        return out.replace(/\u0000C(\d+)\u0000/g, (_, idx: string) => codeTokens[Number(idx)] ?? '');
    }

    private formatTable(tableLines: string[], width: number, unicode: boolean): string[] {
        const rows = tableLines.filter((l) => !isTableSeparator(l)).map(splitTableRow);
        if (rows.length === 0) return [];
        const colCount = Math.max(...rows.map((r) => r.length));
        const colWidths = Array.from({ length: colCount }, (_, c) =>
            Math.max(1, ...rows.map((r) => AnsiUtils.visibleLength(AnsiUtils.stripAnsi(this.renderInline(r[c] ?? '')))))
        );
        const sepW = colCount * 3 - 1;
        const maxTotal = Math.max(colCount, width - sepW);
        const currentTotal = colWidths.reduce((s, w) => s + w, 0);
        if (currentTotal > maxTotal) {
            const scale = maxTotal / currentTotal;
            for (let i = 0; i < colWidths.length; i++) {
                colWidths[i] = Math.max(1, Math.floor(colWidths[i] * scale));
            }
        }
        const vBar = this.theme.applyColor(unicode ? '│' : '|', 'muted');
        const hBar = unicode ? '─' : '-';
        const cross = unicode ? '┼' : '+';
        const out: string[] = [];
        rows.forEach((row, rIdx) => {
            const cells = colWidths.map((w, c) => {
                const text = this.renderInline(row[c] ?? '');
                const fitted = AnsiUtils.fit(text, w);
                return rIdx === 0 ? AnsiUtils.bold() + fitted + AnsiUtils.reset() : fitted;
            });
            out.push(cells.join(` ${vBar} `));
            if (rIdx === 0 && rows.length > 1) {
                out.push(this.theme.applyColor(colWidths.map((w) => hBar.repeat(w)).join(`${hBar}${cross}${hBar}`), 'muted'));
            }
        });
        return out;
    }

    private getFormattedLines(width: number): string[] {
        const safeW = Math.max(1, width);
        const unicode = this.theme.isUnicodeSupported();
        if (this.cachedWidth === safeW && this.cachedUnicode === unicode) {
            return this.cachedLines;
        }

        const rawLines = this.markdown.replace(/\r\n/g, '\n').split('\n');
        const out: string[] = [];
        let inCode = false;
        const codeBar = this.theme.applyColor(unicode ? '│ ' : '| ', 'muted');
        const quoteBar = this.theme.applyColor(unicode ? '▎ ' : '| ', 'secondary');

        for (let i = 0; i < rawLines.length; i++) {
            const raw = rawLines[i];

            if (/^\s*```/.test(raw)) {
                if (!inCode) {
                    inCode = true;
                    const lang = raw.trim().slice(3).trim();
                    if (lang) {
                        out.push(this.theme.applyColor(unicode ? `┌ ${lang}` : `+ ${lang}`, 'muted'));
                    }
                } else {
                    inCode = false;
                }
                continue;
            }

            if (inCode) {
                out.push(codeBar + AnsiUtils.truncate(raw, Math.max(0, safeW - 2)));
                continue;
            }

            // Pipe table block
            if (raw.includes('|') && i + 1 < rawLines.length && isTableSeparator(rawLines[i + 1])) {
                const block: string[] = [raw, rawLines[i + 1]];
                i += 2;
                while (i < rawLines.length && rawLines[i].includes('|') && rawLines[i].trim() !== '') {
                    block.push(rawLines[i]);
                    i++;
                }
                i--;
                out.push(...this.formatTable(block, safeW, unicode));
                continue;
            }

            // Horizontal rule
            if (/^\s*([-*_])\s*\1\s*\1(\s*\1)*\s*$/.test(raw)) {
                out.push(this.theme.applyColor((unicode ? '─' : '-').repeat(safeW), 'muted'));
                continue;
            }

            // Heading
            const headingMatch = /^(#{1,6})\s+(.*)$/.exec(raw);
            if (headingMatch) {
                const level = headingMatch[1].length;
                const text = this.renderInline(headingMatch[2]);
                const wrapped = wrapText(text, safeW);
                const color = level <= 2 ? 'primary' : 'secondary';
                for (const line of wrapped) {
                    out.push(AnsiUtils.bold() + this.theme.applyColor(line, color) + AnsiUtils.reset());
                }
                if (level === 1) {
                    const ruleLen = Math.min(safeW, Math.max(1, AnsiUtils.visibleLength(wrapped[0] ?? '')));
                    out.push(this.theme.applyColor((unicode ? '═' : '=').repeat(ruleLen), 'primary'));
                }
                continue;
            }

            // Blockquote
            const quoteMatch = /^\s*>\s?(.*)$/.exec(raw);
            if (quoteMatch) {
                const innerW = Math.max(1, safeW - 2);
                const wrapped = wrapText(this.renderInline(quoteMatch[1]), innerW);
                for (const line of wrapped) {
                    out.push(quoteBar + AnsiUtils.dim() + line + AnsiUtils.reset());
                }
                continue;
            }

            // Task list item
            const taskMatch = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(raw);
            if (taskMatch) {
                const indent = taskMatch[1];
                const checked = taskMatch[2].toLowerCase() === 'x';
                const marker = checked
                    ? this.theme.applyColor(unicode ? '☑ ' : '[x] ', 'success')
                    : this.theme.applyColor(unicode ? '☐ ' : '[ ] ', 'muted');
                const markerW = AnsiUtils.visibleLength(marker);
                const wrapped = wrapText(this.renderInline(taskMatch[3]), Math.max(1, safeW - indent.length - markerW));
                wrapped.forEach((line, idx) => {
                    out.push(indent + (idx === 0 ? marker : ' '.repeat(markerW)) + line);
                });
                continue;
            }

            // Unordered list item
            const ulMatch = /^(\s*)[-*+]\s+(.*)$/.exec(raw);
            if (ulMatch) {
                const indent = ulMatch[1];
                const bullet = this.theme.applyColor(unicode ? '• ' : '- ', 'primary');
                const wrapped = wrapText(this.renderInline(ulMatch[2]), Math.max(1, safeW - indent.length - 2));
                wrapped.forEach((line, idx) => {
                    out.push(indent + (idx === 0 ? bullet : '  ') + line);
                });
                continue;
            }

            // Ordered list item
            const olMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(raw);
            if (olMatch) {
                const indent = olMatch[1];
                const num = `${olMatch[2]}. `;
                const wrapped = wrapText(this.renderInline(olMatch[3]), Math.max(1, safeW - indent.length - num.length));
                wrapped.forEach((line, idx) => {
                    const lead = idx === 0 ? this.theme.applyColor(num, 'primary') : ' '.repeat(num.length);
                    out.push(indent + lead + line);
                });
                continue;
            }

            // Blank line or paragraph
            if (!raw.trim()) {
                out.push('');
            } else {
                out.push(...wrapText(this.renderInline(raw), safeW));
            }
        }

        this.cachedWidth = safeW;
        this.cachedUnicode = unicode;
        this.cachedLines = out;
        return out;
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (mouse && mouse.action === 'scroll') {
                if (mouse.button === 'wheel-up') {
                    this.scrollBy(-this.scrollStep * 3);
                    return true;
                }
                if (mouse.button === 'wheel-down') {
                    this.scrollBy(this.scrollStep * 3);
                    return true;
                }
            }
            return false;
        }

        if (input.type !== 'key' || input.ctrl || input.alt) return false;
        const page = Math.max(1, this.getViewport().height - 1);

        switch (input.key) {
            case 'up':
            case 'k':
                this.scrollBy(-this.scrollStep);
                return true;
            case 'down':
            case 'j':
                this.scrollBy(this.scrollStep);
                return true;
            case 'pageup':
                this.scrollBy(-page);
                return true;
            case 'pagedown':
                this.scrollBy(page);
                return true;
            case 'home':
            case 'g':
                this.scrollToTop();
                return true;
            case 'end':
            case 'G':
                this.scrollToBottom();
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
        const vp = this.getViewport();
        const lines = this.getFormattedLines(vp.contentWidth);
        const maxY = Math.max(0, lines.length - vp.height);
        if (this.scrollY > maxY) this.scrollY = maxY;

        const unicode = this.theme.isUnicodeSupported();
        const thumbChar = unicode ? '█' : '#';
        const trackChar = unicode ? '░' : '|';
        let thumbStart = 0;
        let thumbSize = 0;
        if (vp.hasScrollbar && lines.length > 0) {
            thumbSize = Math.max(1, Math.round((vp.height / lines.length) * vp.height));
            const range = Math.max(0, vp.height - thumbSize);
            thumbStart = maxY > 0 ? Math.round((this.scrollY / maxY) * range) : 0;
        }

        const innerTotalW = width - (bordered ? 2 : 0);
        const hPad = ' '.repeat(this.padding);
        const bodyRows: string[] = [];
        for (let i = 0; i < this.padding; i++) bodyRows.push(' '.repeat(innerTotalW));
        for (let r = 0; r < vp.height; r++) {
            const line = AnsiUtils.fit(lines[this.scrollY + r] ?? '', vp.contentWidth);
            if (vp.hasScrollbar) {
                const isThumb = r >= thumbStart && r < thumbStart + thumbSize;
                const bar = this.theme.applyColor(isThumb ? thumbChar : trackChar, isThumb ? 'primary' : 'muted');
                bodyRows.push(AnsiUtils.fit(hPad + line + bar + hPad, innerTotalW));
            } else {
                bodyRows.push(AnsiUtils.fit(hPad + line + hPad, innerTotalW));
            }
        }
        for (let i = 0; i < this.padding; i++) bodyRows.push(' '.repeat(innerTotalW));

        if (!bordered) {
            this.markClean();
            return fitFrame(bodyRows, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const title = this.title ? ` ${AnsiUtils.truncate(this.title, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(title));
        const out: string[] = [];
        out.push(paint(chars.topLeft + title + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < Math.max(0, height - 2); i++) {
            out.push(paint(chars.vertical) + AnsiUtils.fit(bodyRows[i] ?? '', innerTotalW) + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

import { BaseComponent } from './base-component';
import type { Component, InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';
import { fitFrame, wrapText } from './render-utils';
import { BORDER_CHARS, ThemeManager, type BorderChars } from './theme';

export interface ScrollViewOptions {
    content?: string | string[];
    child?: Component;
    title?: string;
    showBorder?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    showScrollbar?: boolean;
    wrap?: boolean;
    padding?: number;
    stickyBottom?: boolean;
    scrollStep?: number;
}

const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

/** Slice a line by visible terminal columns, preserving ANSI sequences. */
function sliceVisible(text: string, startCol: number, width: number): string {
    if (width <= 0) return '';
    if (startCol <= 0) return AnsiUtils.truncate(text, width);

    const endCol = startCol + width;
    let col = 0;
    let activeSgr = '';
    let result = '';
    let started = false;
    let i = 0;

    while (i < text.length && col < endCol) {
        if (text.charCodeAt(i) === 0x1b) {
            ANSI_RE.lastIndex = i;
            const match = ANSI_RE.exec(text);
            if (match && match.index === i) {
                const seq = match[0];
                if (started) result += seq;
                else if (seq.endsWith('m')) activeSgr = seq === '\x1b[0m' || seq === '\x1b[m' ? '' : activeSgr + seq;
                i += seq.length;
                continue;
            }
        }
        const cp = text.codePointAt(i) ?? text.charCodeAt(i);
        const char = String.fromCodePoint(cp);
        const w = Math.max(0, AnsiUtils.visibleLength(char));
        if (col + w > startCol) {
            if (!started) {
                started = true;
                if (activeSgr) result += activeSgr;
            }
            if (col < startCol && w === 2) {
                // Skip the trailing half of a wide char split at startCol.
                result += ' ';
            } else if (col + w > endCol) {
                result += ' ';
            } else {
                result += char;
            }
        }
        col += w;
        i += char.length;
    }

    if (started && activeSgr) result += AnsiUtils.reset();
    return result;
}

/**
 * General-purpose scrollable container for arbitrary text or a child component.
 */
export class ScrollView extends BaseComponent {
    private contentLines: string[] = [];
    private child: Component | null = null;
    private title?: string;
    private showBorder: boolean;
    private borderStyle: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    private showScrollbar: boolean;
    private wrap: boolean;
    private padding: number;
    private stickyBottom: boolean;
    private scrollStep: number;
    private scrollX = 0;
    private scrollY = 0;
    private pinnedToBottom = false;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: ScrollViewOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 60, height: 16 }
    ) {
        super(id, position, size);
        this.title = options.title;
        this.borderStyle = options.borderStyle ?? 'rounded';
        this.showBorder = options.showBorder ?? false;
        this.showScrollbar = options.showScrollbar ?? true;
        this.wrap = options.wrap ?? false;
        this.padding = Math.max(0, Math.floor(options.padding ?? 0));
        this.stickyBottom = options.stickyBottom ?? false;
        this.scrollStep = Math.max(1, Math.floor(options.scrollStep ?? 1));
        this.pinnedToBottom = this.stickyBottom;
        this.theme = ThemeManager.getInstance();

        if (options.child) this.child = options.child;
        if (options.content !== undefined) this.setContent(options.content);
    }

    setContent(content: string | string[]): void {
        this.contentLines = Array.isArray(content)
            ? content.flatMap((line) => line.split('\n'))
            : content.split('\n');
        this.syncScrollBounds();
        if (this.stickyBottom && this.pinnedToBottom) {
            this.scrollToBottom();
        }
        this.markDirty();
    }

    appendContent(text: string): void {
        const added = text.split('\n');
        this.contentLines.push(...added);
        this.syncScrollBounds();
        if (this.stickyBottom && this.pinnedToBottom) {
            this.scrollToBottom();
        }
        this.markDirty();
    }

    setChild(child: Component | null): void {
        this.child = child;
        this.syncScrollBounds();
        this.markDirty();
    }

    getChild(): Component | null {
        return this.child;
    }

    /** Whether this scroll view or its wrapped child needs re-rendering. */
    override isDirty(): boolean {
        const child = this.child as (Component & { isDirty?: () => boolean }) | null;
        return super.isDirty() || (!!child && (typeof child.isDirty === 'function' ? child.isDirty() : true));
    }

    scrollTo(y: number, x?: number): void {
        const max = this.getMaxScroll();
        this.scrollY = Math.max(0, Math.min(max.y, Math.floor(y)));
        if (x !== undefined) {
            this.scrollX = Math.max(0, Math.min(max.x, Math.floor(x)));
        }
        this.pinnedToBottom = this.scrollY >= max.y;
        this.markDirty();
    }

    scrollBy(dy: number, dx = 0): void {
        this.scrollTo(this.scrollY + dy, this.scrollX + dx);
    }

    scrollToTop(): void {
        this.scrollTo(0, 0);
    }

    scrollToBottom(): void {
        const max = this.getMaxScroll();
        this.scrollY = max.y;
        this.pinnedToBottom = true;
        this.markDirty();
    }

    getScrollOffset(): { x: number; y: number } {
        return { x: this.scrollX, y: this.scrollY };
    }

    getMaxScroll(): { x: number; y: number } {
        const viewport = this.getViewportSize();
        const lines = this.getRenderedLines(viewport.contentWidth);
        const maxY = Math.max(0, lines.length - viewport.height);
        const widest = this.wrap
            ? viewport.contentWidth
            : lines.reduce((max, line) => Math.max(max, AnsiUtils.visibleLength(line)), 0);
        const maxX = Math.max(0, widest - viewport.contentWidth);
        return { x: maxX, y: maxY };
    }

    isAtBottom(): boolean {
        return this.scrollY >= this.getMaxScroll().y;
    }

    private syncScrollBounds(): void {
        const max = this.getMaxScroll();
        if (this.scrollY > max.y) this.scrollY = max.y;
        if (this.scrollX > max.x) this.scrollX = max.x;
    }

    private hasBorder(): boolean {
        return this.showBorder && this.borderStyle !== 'none' && this.size.width >= 4 && this.size.height >= 2;
    }

    private getViewportSize(): { width: number; height: number; contentWidth: number; hasScrollbar: boolean } {
        const bordered = this.hasBorder();
        const innerW = Math.max(0, this.size.width - (bordered ? 2 : 0) - this.padding * 2);
        const innerH = Math.max(0, this.size.height - (bordered ? 2 : 0) - this.padding * 2);
        const rawLines = this.child ? this.child.render().split('\n') : this.contentLines;
        const estimatedLines = this.wrap && innerW > 0
            ? rawLines.reduce((sum, line) => sum + wrapText(line, innerW).length, 0)
            : rawLines.length;
        const hasScrollbar = this.showScrollbar && innerW >= 2 && innerH >= 1 && estimatedLines > innerH;
        return {
            width: innerW,
            height: innerH,
            contentWidth: hasScrollbar ? innerW - 1 : innerW,
            hasScrollbar
        };
    }

    private getRenderedLines(contentWidth: number): string[] {
        const raw = this.child ? this.child.render().split('\n') : this.contentLines;
        if (!this.wrap || contentWidth <= 0) return raw;
        return raw.flatMap((line) => wrapText(line, contentWidth));
    }

    override handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (!mouse) return false;
            if (mouse.action === 'scroll') {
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
        const page = Math.max(1, this.getViewportSize().height - 1);

        switch (input.key) {
            case 'up':
            case 'k':
                this.scrollBy(-this.scrollStep);
                return true;
            case 'down':
            case 'j':
                this.scrollBy(this.scrollStep);
                return true;
            case 'left':
            case 'h':
                if (this.wrap) return false;
                this.scrollBy(0, -this.scrollStep * 2);
                return true;
            case 'right':
            case 'l':
                if (this.wrap) return false;
                this.scrollBy(0, this.scrollStep * 2);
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
        const viewport = this.getViewportSize();
        const lines = this.getRenderedLines(viewport.contentWidth);
        const maxY = Math.max(0, lines.length - viewport.height);
        if (this.scrollY > maxY) this.scrollY = maxY;
        const widest = this.wrap
            ? viewport.contentWidth
            : lines.reduce((max, line) => Math.max(max, AnsiUtils.visibleLength(line)), 0);
        const maxX = Math.max(0, widest - viewport.contentWidth);
        if (this.scrollX > maxX) this.scrollX = maxX;

        const unicode = this.theme.isUnicodeSupported();
        const thumbChar = unicode ? '█' : '#';
        const trackChar = unicode ? '░' : '|';
        let thumbStart = 0;
        let thumbSize = 0;
        if (viewport.hasScrollbar && lines.length > 0) {
            thumbSize = Math.max(1, Math.round((viewport.height / lines.length) * viewport.height));
            const trackRange = Math.max(0, viewport.height - thumbSize);
            thumbStart = maxY > 0 ? Math.round((this.scrollY / maxY) * trackRange) : 0;
        }

        const innerRows: string[] = [];
        for (let r = 0; r < viewport.height; r++) {
            const rawLine = lines[this.scrollY + r] ?? '';
            const visible = this.wrap
                ? AnsiUtils.fit(rawLine, viewport.contentWidth)
                : AnsiUtils.fit(sliceVisible(rawLine, this.scrollX, viewport.contentWidth), viewport.contentWidth);
            if (viewport.hasScrollbar) {
                const isThumb = r >= thumbStart && r < thumbStart + thumbSize;
                const bar = this.theme.applyColor(isThumb ? thumbChar : trackChar, isThumb ? 'primary' : 'muted');
                innerRows.push(visible + bar);
            } else {
                innerRows.push(visible);
            }
        }

        const hPad = ' '.repeat(this.padding);
        const innerTotalW = width - (bordered ? 2 : 0);
        const paddedRows: string[] = [];
        for (let i = 0; i < this.padding; i++) paddedRows.push(' '.repeat(innerTotalW));
        for (const row of innerRows) paddedRows.push(AnsiUtils.fit(hPad + row + hPad, innerTotalW));
        for (let i = 0; i < this.padding; i++) paddedRows.push(' '.repeat(innerTotalW));

        if (!bordered) {
            this.markClean();
            return fitFrame(paddedRows, width, height);
        }

        const chars = this.getBorderChars();
        const borderColor = this.state.focused ? 'focus' : 'border';
        const paint = (s: string) => this.theme.applyColor(s, borderColor);
        const title = this.title ? ` ${AnsiUtils.truncate(this.title, Math.max(0, width - 4), '…')} ` : '';
        const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(title));
        const out: string[] = [];
        out.push(paint(chars.topLeft + title + chars.horizontal.repeat(dashCount) + chars.topRight));
        for (let i = 0; i < Math.max(0, height - 2); i++) {
            const body = AnsiUtils.fit(paddedRows[i] ?? '', width - 2);
            out.push(paint(chars.vertical) + body + paint(chars.vertical));
        }
        out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));

        this.markClean();
        return fitFrame(out, width, height);
    }
}

import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ColorScheme, ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { getMouseEvent } from '../../input-manager';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface Tab {
    id: string;
    label: string;
    content?: string;
    /** Show a close button (when `showCloseButtons` is on) and allow Delete/Backspace to close it. */
    closable?: boolean;
    icon?: string;
    disabled?: boolean;
    badge?: string | number;
    tooltip?: string;
}

export interface TabBarConfig {
    orientation?: 'horizontal' | 'vertical';
    draggable?: boolean;
    showAddButton?: boolean;
    showCloseButtons?: boolean;
    maxTabWidth?: number;
    minTabWidth?: number;
    scrollable?: boolean;
    overflowBehavior?: 'scroll' | 'wrap' | 'dropdown';
    tabs?: Tab[];
}

export type TabBarOptions = TabBarConfig;

interface Style {
    fg?: keyof ColorScheme | number;
    bg?: keyof ColorScheme | number;
    bold?: boolean;
    dim?: boolean;
}

/** One item of the strip: a tab, or the add button (index === tabs.length). */
interface StripSpan {
    index: number;
    x0: number;
    x1: number;
    /** Columns [closeX0, closeX1) of the close button, if any. */
    closeX0: number;
    closeX1: number;
}

interface StripLayout {
    spans: StripSpan[];
    first: number;
    last: number;
    leftHint: boolean;
    rightHint: boolean;
}

const ADD_LABEL = '+';

export class TabBar extends BaseComponent {
    private tabs: Tab[] = [];
    private activeTabId: string | null = null;
    private selectedIndex = 0;
    private config: Required<Omit<TabBarConfig, 'tabs'>>;
    private theme: ThemeManager;
    private dragStartIndex = -1;
    private dragOverIndex = -1;
    /** Horizontal: index of the first visible strip item. Vertical: first visible row. */
    private scrollOffset = 0;
    private isDropdownOpen = false;
    private dropdownSelectedIndex = 0;
    private lastLayout: StripLayout | null = null;

    constructor(id: string, options?: TabBarOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: TabBarConfig);
    constructor(
        id: string,
        optionsOrPosition?: TabBarOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | TabBarConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<TabBarOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            (opts) => (opts.orientation === 'vertical' ? { width: 20, height: 10 } : { width: 80, height: 1 })
        );
        super(id, position, size);
        this.config = {
            orientation: config.orientation ?? 'horizontal',
            draggable: config.draggable ?? false,
            showAddButton: config.showAddButton ?? false,
            showCloseButtons: config.showCloseButtons ?? true,
            maxTabWidth: config.maxTabWidth ?? 30,
            minTabWidth: config.minTabWidth ?? 10,
            scrollable: config.scrollable ?? true,
            overflowBehavior: config.overflowBehavior ?? 'scroll'
        };
        this.theme = ThemeManager.getInstance();
        if (config.tabs) {
            for (const tab of config.tabs) this.addTab(tab);
        }
    }

    addTab(tab: Tab): void {
        if (!this.tabs.find(t => t.id === tab.id)) {
            this.tabs.push(tab);
            if (!this.activeTabId && !tab.disabled) {
                this.activeTabId = tab.id;
            }
            this.syncSelectedIndex();
            this.markDirty();
        }
    }

    removeTab(tabId: string): void {
        const index = this.tabs.findIndex(t => t.id === tabId);
        if (index === -1) return;

        this.tabs.splice(index, 1);

        if (this.activeTabId === tabId) {
            // Prefer the tab that slid into this slot, then the one before it
            const candidates = [...this.tabs.slice(index), ...this.tabs.slice(0, index).reverse()];
            const next = candidates.find(t => !t.disabled) ?? null;
            this.activeTabId = next ? next.id : null;
        }

        this.syncSelectedIndex();
        this.markDirty();
    }

    selectTab(tabId: string): void {
        const index = this.tabs.findIndex(t => t.id === tabId);
        if (index !== -1) {
            this.activeTabId = tabId;
            this.selectedIndex = index;
            this.markDirty();
        }
    }

    getActiveTab(): Tab | null {
        return this.tabs.find(t => t.id === this.activeTabId) ?? null;
    }

    getTabs(): readonly Tab[] {
        return this.tabs;
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }
        if (input.type !== 'key') return false;

        if (this.isDropdownOpen) {
            return this.handleDropdownInput(input);
        }

        const horizontal = this.config.orientation === 'horizontal';
        switch (input.key) {
            case 'left':
            case 'ArrowLeft':
                if (!horizontal) return false;
                this.move(-1);
                return true;
            case 'right':
            case 'ArrowRight':
                if (!horizontal) return false;
                this.move(1);
                return true;
            case 'up':
            case 'ArrowUp':
                if (horizontal) return false;
                this.move(-1);
                return true;
            case 'down':
            case 'ArrowDown':
                if (horizontal) return false;
                this.move(1);
                return true;
            case 'home':
                this.moveTo(this.tabs.findIndex(t => !t.disabled));
                return true;
            case 'end': {
                let i = this.tabs.length - 1;
                while (i >= 0 && this.tabs[i].disabled) i--;
                this.moveTo(i);
                return true;
            }
            case 'enter':
            case 'Return':
                this.activateTab();
                return true;
            case 'delete':
            case 'backspace':
            case 'Delete':
            case 'Backspace':
                return this.closeCurrentTab();
            case 'escape':
                this.blur();
                return true;
        }

        return false;
    }

    /** Move the active tab by `step`, skipping disabled tabs. */
    private move(step: number): void {
        let i = this.selectedIndex + step;
        while (i >= 0 && i < this.tabs.length && this.tabs[i].disabled) i += step;
        if (i >= 0 && i < this.tabs.length) this.moveTo(i);
    }

    private moveTo(index: number): void {
        if (index < 0 || index >= this.tabs.length || this.tabs[index].disabled) return;
        this.selectedIndex = index;
        this.activeTabId = this.tabs[index].id;
        this.markDirty();
    }

    private activateTab(): void {
        const tab = this.tabs[this.selectedIndex];
        if (tab && !tab.disabled) {
            this.activeTabId = tab.id;
            this.markDirty();
        }
    }

    private closeCurrentTab(): boolean {
        const tab = this.tabs[this.selectedIndex];
        if (tab && this.isClosable(tab)) {
            this.removeTab(tab.id);
            return true;
        }
        return false;
    }

    /** Whether a tab shows a close button and can be closed by key or click (tabs are closable unless `closable: false`, like TabbedWindow). */
    private isClosable(tab: Tab): boolean {
        return this.config.showCloseButtons && tab.closable !== false && !tab.disabled;
    }

    private syncSelectedIndex(): void {
        const index = this.tabs.findIndex(t => t.id === this.activeTabId);
        this.selectedIndex = index === -1 ? 0 : index;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse || mouse.button !== 'left' || mouse.action !== 'press') return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        if (x < 0 || y < 0 || x >= this.size.width || y >= this.size.height) return false;

        if (this.config.orientation === 'vertical') {
            const index = this.scrollOffset + y;
            if (index < this.tabs.length) {
                this.moveTo(index);
                return true;
            }
            if (index === this.tabs.length && this.config.showAddButton) {
                this.onAddTab();
                return true;
            }
            return false;
        }

        const layout = this.lastLayout ?? this.layoutStrip(this.size.width);
        if (y > this.tabRow()) return false;

        // The ‹ › hints select the nearest hidden tab on their side
        if (layout.leftHint && x === 0) {
            let i = Math.min(layout.first, this.tabs.length) - 1;
            while (i >= 0 && this.tabs[i].disabled) i--;
            this.moveTo(i);
            return true;
        }
        if (layout.rightHint && x === this.size.width - 1) {
            let i = layout.last + 1;
            while (i < this.tabs.length && this.tabs[i].disabled) i++;
            if (i < this.tabs.length) this.moveTo(i);
            else this.onAddTab();
            return true;
        }

        for (const span of layout.spans) {
            if (x < span.x0 || x >= span.x1) continue;
            if (span.index === this.tabs.length) {
                this.onAddTab();
                return true;
            }
            const tab = this.tabs[span.index];
            if (x >= span.closeX0 && x < span.closeX1 && this.isClosable(tab)) {
                this.removeTab(tab.id);
            } else {
                this.moveTo(span.index);
            }
            return true;
        }

        return false;
    }

    private handleDropdownInput(input: InputEvent): boolean {
        switch (input.key) {
            case 'up':
            case 'ArrowUp':
                this.dropdownSelectedIndex = Math.max(0, this.dropdownSelectedIndex - 1);
                this.markDirty();
                return true;
            case 'down':
            case 'ArrowDown':
                this.dropdownSelectedIndex = Math.min(this.tabs.length - 1, this.dropdownSelectedIndex + 1);
                this.markDirty();
                return true;
            case 'enter':
            case 'Return':
                this.moveTo(this.dropdownSelectedIndex);
                this.isDropdownOpen = false;
                this.markDirty();
                return true;
            case 'escape':
                this.isDropdownOpen = false;
                this.markDirty();
                return true;
        }
        return false;
    }

    private onAddTab(): void {
        const newTab: Tab = {
            id: `tab-${Date.now()}`,
            label: 'New Tab',
            closable: true
        };
        this.addTab(newTab);
        this.selectTab(newTab.id);
    }

    // ---------------------------------------------------------------- styling

    private paint(text: string, style: Style): string {
        if (!text) return '';
        const colors = this.theme.getCurrentTheme().colors;
        const caps = this.theme.getColorCapabilities();
        const resolve = (c: keyof ColorScheme | number) => (typeof c === 'number' ? c : colors[c]);
        let prefix = '';
        if (style.bold) prefix += AnsiUtils.bold();
        if (style.dim) prefix += AnsiUtils.dim();
        if (caps === 0) {
            if (style.bg !== undefined) prefix += AnsiUtils.reverse();
        } else {
            if (style.fg !== undefined) prefix += colorCode(resolve(style.fg), false);
            if (style.bg !== undefined) prefix += colorCode(resolve(style.bg), true);
        }
        return prefix ? prefix + text + AnsiUtils.reset() : text;
    }

    private borderColor(): number | undefined {
        return this.theme.getCurrentTheme().borders.color;
    }

    private border(text: string, active = false): string {
        if (active) return this.paint(text, { fg: 'primary' });
        const color = this.borderColor();
        return color === undefined ? text : this.paint(text, { fg: color });
    }

    // ----------------------------------------------------------------- layout

    private closeGlyph(): string {
        return this.theme.isUnicodeSupported() ? '×' : 'x';
    }

    /** Which row holds the tab labels. */
    private tabRow(): number {
        return this.size.height >= 3 ? 1 : 0;
    }

    private badgeText(tab: Tab): string {
        if (tab.badge === undefined || tab.badge === '') return '';
        const text = String(tab.badge);
        return this.theme.getColorCapabilities() === 0 ? `[${text}]` : ` ${text} `;
    }

    /** Width of everything in a tab except its label, including 1 cell of padding on each side. */
    private chromeWidth(tab: Tab): number {
        let width = 2;
        if (tab.icon) width += AnsiUtils.visibleLength(tab.icon) + 1;
        const badge = this.badgeText(tab);
        if (badge) width += AnsiUtils.visibleLength(badge) + 1;
        if (this.isClosable(tab)) width += 2;
        return width;
    }

    private tabWidth(tab: Tab, maxWidth: number): number {
        const natural = this.chromeWidth(tab) + AnsiUtils.visibleLength(tab.label);
        const max = Math.max(1, Math.min(this.config.maxTabWidth, maxWidth));
        const min = Math.min(this.config.minTabWidth, max);
        return Math.max(min, Math.min(max, natural));
    }

    private itemWidths(maxWidth: number): number[] {
        const widths = this.tabs.map(tab => this.tabWidth(tab, maxWidth));
        if (this.config.showAddButton) widths.push(ADD_LABEL.length);
        return widths;
    }

    /**
     * Horizontal layout: column 0 and the last column are margins (and hold the
     * ‹ › scroll hints). Every item is preceded by a 1-cell gap, and one gap
     * follows the last one; the gaps hold the active tab's border.
     */
    private layoutStrip(width: number): StripLayout {
        const widths = this.itemWidths(Math.max(1, width - 4));
        const count = widths.length;
        const empty: StripLayout = { spans: [], first: 0, last: -1, leftHint: false, rightHint: false };
        if (count === 0 || width < 5) return empty;

        // Columns used by items first..last, including their gaps and the trailing gap
        const span = (first: number, last: number) => {
            let used = 1;
            for (let i = first; i <= last; i++) used += 1 + widths[i];
            return used + 1;
        };
        const fits = (first: number, last: number) => span(first, last) <= width - 1;

        const anchor = Math.min(Math.max(0, this.selectedIndex), count - 1);
        let first = this.config.scrollable ? Math.min(Math.max(0, this.scrollOffset), count - 1) : 0;
        if (anchor < first) first = anchor;
        while (first < anchor && !fits(first, anchor)) first++;
        let last = Math.max(first, anchor);
        while (last + 1 < count && fits(first, last + 1)) last++;
        while (first > 0 && fits(first - 1, last)) first--;
        this.scrollOffset = first;

        const spans: StripSpan[] = [];
        let x = 1;
        for (let i = first; i <= last; i++) {
            const x0 = x + 1;
            const x1 = Math.min(width - 2, x0 + widths[i]);
            let closeX0 = -1;
            let closeX1 = -1;
            if (i < this.tabs.length && this.isClosable(this.tabs[i])) {
                closeX0 = x1 - 2;
                closeX1 = x1 - 1;
            }
            spans.push({ index: i, x0, x1, closeX0, closeX1 });
            x = x1;
        }

        return { spans, first, last, leftHint: first > 0, rightHint: last < count - 1 };
    }

    // ----------------------------------------------------------------- render

    render(): string {
        const { width, height } = this.size;
        let lines: string[];

        if (width <= 0 || height <= 0) {
            lines = [];
        } else if (this.config.orientation === 'vertical') {
            lines = this.renderVerticalTabs();
        } else {
            lines = this.renderHorizontalTabs();
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    /** Draw a tab's content, exactly `width` cells. */
    private renderTabCell(index: number, width: number, highlight: 'focus' | 'blur' | null): string {
        if (index === this.tabs.length) {
            return this.paint(AnsiUtils.fit(ADD_LABEL, width), { fg: 'info', bold: true });
        }

        const tab = this.tabs[index];
        const isActive = tab.id === this.activeTabId;
        const focused = this.state.focused;
        const bg = highlight === 'focus' ? 'selection' : highlight === 'blur' ? 'muted' : undefined;

        let textStyle: Style;
        if (bg) textStyle = { fg: 'selectionText', bg, bold: true };
        else if (tab.disabled) textStyle = { fg: 'textDisabled', dim: true };
        else if (isActive) textStyle = { fg: focused ? 'primary' : 'textPrimary', bold: true };
        else textStyle = { fg: 'textSecondary' };

        const badge = this.badgeText(tab);
        const closable = this.isClosable(tab);
        const labelMax = Math.max(0, width - this.chromeWidth(tab));
        const label = AnsiUtils.truncate(tab.label, labelMax, labelMax > 1 ? '…' : '');

        const contentWidth = this.chromeWidth(tab) - 2 + AnsiUtils.visibleLength(label);
        const free = Math.max(0, width - 2 - contentWidth);
        const leftPad = 1 + Math.floor(free / 2);
        const rightPad = 1 + free - Math.floor(free / 2);

        const pieces: string[] = [];
        pieces.push(this.paint(' '.repeat(leftPad), { bg }));
        if (tab.icon) pieces.push(this.paint(tab.icon + ' ', textStyle));
        pieces.push(this.paint(label, textStyle));
        if (badge) {
            pieces.push(this.paint(' ', { bg }));
            const numeric = Number(tab.badge);
            const badgeBg: keyof ColorScheme = !isNaN(numeric) && numeric > 0 ? 'warning' : 'muted';
            pieces.push(this.paint(badge, tab.disabled ? { fg: 'textDisabled' } : { fg: 0, bg: badgeBg, bold: true }));
        }
        if (closable) {
            pieces.push(this.paint(' ', { bg }));
            pieces.push(this.paint(this.closeGlyph(), bg ? { fg: 'selectionText', bg } : { fg: 'muted' }));
        }
        pieces.push(this.paint(' '.repeat(rightPad), { bg }));

        return AnsiUtils.fit(pieces.join(''), width);
    }

    private renderHorizontalTabs(): string[] {
        const { width, height } = this.size;
        const layout = this.layoutStrip(width);
        this.lastLayout = layout;

        const focused = this.state.focused;
        const unicode = this.theme.isUnicodeSupported();
        const bc = this.theme.getBorderChars();
        const style: 'line' | 'underline' | 'folder' = height >= 3 ? 'folder' : height === 2 ? 'underline' : 'line';
        const hint = (text: string) => this.paint(text, { fg: 'muted', bold: true });
        const activeSpan = layout.spans.find(s => s.index < this.tabs.length && this.tabs[s.index].id === this.activeTabId);

        // Tab row
        // Each span is preceded by a gap column; the column after a span is the
        // next span's gap (or the trailing gap). In folder style the gaps next
        // to the active tab hold its side borders.
        const sideBorder = () => this.border(bc.vertical, focused);
        let row = layout.leftHint ? hint(unicode ? '‹' : '<') : ' ';
        let prevActive = false;
        for (const span of layout.spans) {
            const isActive = span === activeSpan;
            row += style === 'folder' && (isActive || prevActive) ? sideBorder() : ' ';
            const highlight = style === 'line' && isActive ? (focused ? 'focus' : 'blur') : null;
            row += this.renderTabCell(span.index, span.x1 - span.x0, highlight);
            prevActive = isActive;
        }
        if (layout.spans.length > 0) row += style === 'folder' && prevActive ? sideBorder() : ' ';
        row = AnsiUtils.fit(row, width - 1) + (layout.rightHint ? hint(unicode ? '›' : '>') : ' ');

        const lines: string[] = [];
        if (style === 'folder') {
            let top = '';
            let bottom = '';
            if (activeSpan) {
                const w = activeSpan.x1 - activeSpan.x0;
                top = ' '.repeat(activeSpan.x0 - 1) +
                    this.border(bc.topLeft + bc.horizontal.repeat(w) + bc.topRight, focused);
                bottom = this.border(bc.horizontal.repeat(activeSpan.x0 - 1) + bc.bottomRight) + ' '.repeat(w) +
                    this.border(bc.bottomLeft + bc.horizontal.repeat(Math.max(0, width - activeSpan.x1 - 1)));
            } else {
                bottom = this.border(bc.horizontal.repeat(width));
            }
            lines.push(top, row, bottom);
        } else if (style === 'underline') {
            let under = this.border(bc.horizontal.repeat(width));
            if (activeSpan) {
                const w = activeSpan.x1 - activeSpan.x0 + 2;
                under = this.border(bc.horizontal.repeat(activeSpan.x0 - 1)) +
                    this.paint((unicode ? '━' : '=').repeat(w), { fg: focused ? 'primary' : 'textPrimary' }) +
                    this.border(bc.horizontal.repeat(Math.max(0, width - activeSpan.x1 - 1)));
            }
            lines.push(row, under);
        } else {
            lines.push(row);
        }

        return lines;
    }

    private renderVerticalTabs(): string[] {
        const { width, height } = this.size;
        const count = this.tabs.length + (this.config.showAddButton ? 1 : 0);

        // Keep the active tab in view
        if (this.selectedIndex < this.scrollOffset) this.scrollOffset = this.selectedIndex;
        if (this.selectedIndex >= this.scrollOffset + height) this.scrollOffset = this.selectedIndex - height + 1;
        this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, Math.max(0, count - height)));

        const lines: string[] = [];
        for (let row = 0; row < height; row++) {
            const index = this.scrollOffset + row;
            if (index >= count) break;
            if (index === this.tabs.length) {
                lines.push(this.paint(AnsiUtils.fit(' + New tab', width), { fg: 'info' }));
                continue;
            }
            const tab = this.tabs[index];
            const isActive = tab.id === this.activeTabId;
            const highlight = isActive ? (this.state.focused ? 'focus' : 'blur') : null;
            const cell = this.renderTabCellLeft(index, width, highlight);
            lines.push(cell);
        }
        return lines;
    }

    /** Vertical tabs: label on the left, badge and close button on the right. */
    private renderTabCellLeft(index: number, width: number, highlight: 'focus' | 'blur' | null): string {
        const tab = this.tabs[index];
        const isActive = tab.id === this.activeTabId;
        const bg = highlight === 'focus' ? 'selection' : highlight === 'blur' ? 'muted' : undefined;
        let textStyle: Style;
        if (bg) textStyle = { fg: 'selectionText', bg, bold: true };
        else if (tab.disabled) textStyle = { fg: 'textDisabled', dim: true };
        else if (isActive) textStyle = { fg: 'primary', bold: true };
        else textStyle = { fg: 'textSecondary' };

        const badge = this.badgeText(tab);
        const closable = this.isClosable(tab);
        const rightWidth = (badge ? AnsiUtils.visibleLength(badge) + 1 : 0) + (closable ? 2 : 0) + 1;
        const leftText = ' ' + (tab.icon ? tab.icon + ' ' : '');
        const labelMax = Math.max(0, width - rightWidth - AnsiUtils.visibleLength(leftText));
        const label = AnsiUtils.truncate(tab.label, labelMax, labelMax > 1 ? '…' : '');
        const used = AnsiUtils.visibleLength(leftText) + AnsiUtils.visibleLength(label) + rightWidth;

        let out = this.paint(leftText + label, textStyle) + this.paint(' '.repeat(Math.max(0, width - used)), { bg });
        if (badge) {
            out += this.paint(' ', { bg });
            out += this.paint(badge, tab.disabled ? { fg: 'textDisabled' } : { fg: 0, bg: 'warning', bold: true });
        }
        if (closable) out += this.paint(' ', { bg }) + this.paint(this.closeGlyph(), bg ? { fg: 'selectionText', bg } : { fg: 'muted' });
        out += this.paint(' ', { bg });
        return AnsiUtils.fit(out, width);
    }
}

function colorCode(color: number, background: boolean): string {
    if (color < 16) {
        return background ? AnsiUtils.setBackgroundColor(color) : AnsiUtils.setForegroundColor(color);
    }
    return background ? AnsiUtils.setBackgroundColor256(color) : AnsiUtils.setForegroundColor256(color);
}

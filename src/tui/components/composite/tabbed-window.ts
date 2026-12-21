import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size, Component } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame } from '../../render-utils';

/** Position a child component; uses BaseComponent's setter (which marks it dirty) when available. */
function setChildPosition(component: Component, position: Position): void {
    if (component instanceof BaseComponent) {
        const p = component.getPosition();
        if (p.x !== position.x || p.y !== position.y) component.setPosition(position);
    } else {
        component.position = position;
    }
}

/** Resize a child component; uses BaseComponent's setter (which marks it dirty) when available. */
function setChildSize(component: Component, size: Size): void {
    if (component instanceof BaseComponent) {
        const s = component.getSize();
        if (s.width !== size.width || s.height !== size.height) component.setSize(size);
    } else {
        component.size = size;
    }
}

export interface Tab {
    id: string;
    title: string;
    content: Component;
    icon?: string;
    /** Whether the tab can be closed (× button, Ctrl+W). Defaults to true. */
    closable?: boolean;
    /** Unsaved changes: shown as `●` in place of the close button. */
    dirty?: boolean;
    tooltip?: string;
}

export interface TabbedWindowConfig {
    showTabBar?: boolean;
    tabBarPosition?: 'top' | 'bottom';
    draggableTabs?: boolean;
    showIcons?: boolean;
    showCloseButtons?: boolean;
    maxTabWidth?: number;
    minTabWidth?: number;
    scrollableTabs?: boolean;
    shortcuts?: boolean;
}

/** Where one tab is drawn in the tab bar, in columns relative to the component. */
interface TabSlot {
    index: number;
    start: number;
    width: number;
    /** Column of the close button / dirty marker, or -1. */
    markerX: number;
}

/**
 * A window with a row of tabs and the active tab's content below (or above,
 * with `tabBarPosition: 'bottom'`). A thin rule separates the tab bar from
 * the content when there is room for it.
 *
 * Keys: Ctrl+PageDown / Ctrl+PageUp (or Ctrl+Tab where the terminal reports
 * it) switch tabs, F1-F12 jump to a tab, Ctrl+W closes the active tab. Other
 * keys go to the active tab's content.
 */
export class TabbedWindow extends BaseComponent {
    private tabs: Tab[] = [];
    private activeTabId: string | null = null;
    private selectedIndex = 0;
    private config: Required<TabbedWindowConfig>;
    private theme: ThemeManager;
    private draggedTab: string | null = null;
    private dragOverTab: string | null = null;
    /** Index of the first tab shown in the tab bar. */
    private scrollOffset = 0;

    constructor(
        id: string,
        position: Position,
        size: Size,
        config: TabbedWindowConfig = {}
    ) {
        super(id, position, size);
        this.config = {
            showTabBar: config.showTabBar ?? true,
            tabBarPosition: config.tabBarPosition ?? 'top',
            draggableTabs: config.draggableTabs ?? false,
            showIcons: config.showIcons ?? true,
            showCloseButtons: config.showCloseButtons ?? true,
            maxTabWidth: config.maxTabWidth ?? 25,
            minTabWidth: config.minTabWidth ?? 10,
            scrollableTabs: config.scrollableTabs ?? true,
            shortcuts: config.shortcuts ?? true
        };
        this.theme = ThemeManager.getInstance();
    }

    addTab(tab: Tab): void {
        if (!this.tabs.find(t => t.id === tab.id)) {
            this.tabs.push(tab);
            if (!this.activeTabId) {
                this.activeTabId = tab.id;
                this.selectedIndex = this.tabs.length - 1;
            }
            this.updateContentSize();
            this.markDirty();
        }
    }

    removeTab(tabId: string): void {
        const index = this.tabs.findIndex(t => t.id === tabId);
        if (index !== -1) {
            const tab = this.tabs[index];

            if (tab.content) {
                tab.content.destroy?.();
            }

            this.tabs.splice(index, 1);

            if (this.activeTabId === tabId) {
                if (this.tabs.length > 0) {
                    const next = Math.min(Math.max(0, index - 1), this.tabs.length - 1);
                    this.activeTabId = this.tabs[next].id;
                    this.selectedIndex = next;
                } else {
                    this.activeTabId = null;
                    this.selectedIndex = 0;
                }
            } else {
                this.selectedIndex = Math.max(0, this.tabs.findIndex(t => t.id === this.activeTabId));
            }

            this.scrollOffset = Math.min(this.scrollOffset, Math.max(0, this.tabs.length - 1));
            this.updateContentSize();
            this.markDirty();
        }
    }

    selectTab(tabId: string): void {
        const index = this.tabs.findIndex(t => t.id === tabId);
        if (index !== -1) {
            this.activeTabId = tabId;
            this.selectedIndex = index;
            this.updateContentSize();
            this.markDirty();
        }
    }

    getActiveTab(): Tab | null {
        return this.tabs.find(t => t.id === this.activeTabId) ?? null;
    }

    getTabs(): readonly Tab[] {
        return this.tabs;
    }

    nextTab(): void {
        if (this.tabs.length > 0) {
            this.selectedIndex = (this.selectedIndex + 1) % this.tabs.length;
            this.activeTabId = this.tabs[this.selectedIndex].id;
            this.updateContentSize();
            this.markDirty();
        }
    }

    previousTab(): void {
        if (this.tabs.length > 0) {
            this.selectedIndex = (this.selectedIndex - 1 + this.tabs.length) % this.tabs.length;
            this.activeTabId = this.tabs[this.selectedIndex].id;
            this.updateContentSize();
            this.markDirty();
        }
    }

    setSize(size: Size): void {
        super.setSize(size);
        this.updateContentSize();
    }

    setPosition(position: Position): void {
        super.setPosition(position);
        this.updateContentSize();
    }

    // ------------------------------------------------------------------
    // Layout
    // ------------------------------------------------------------------

    /** Rows taken by the tab bar: the tabs, plus a separator rule when there is room. */
    private tabBarRows(): { bar: number; rule: number } {
        if (!this.config.showTabBar || this.size.height <= 0) return { bar: 0, rule: 0 };
        return { bar: 1, rule: this.size.height >= 3 ? 1 : 0 };
    }

    private contentRect(): { y: number; height: number } {
        const { bar, rule } = this.tabBarRows();
        const height = Math.max(0, this.size.height - bar - rule);
        const y = this.config.tabBarPosition === 'top' ? bar + rule : 0;
        return { y, height };
    }

    /** Row (relative) of the tab labels. */
    private tabRowY(): number {
        return this.config.tabBarPosition === 'top' ? 0 : this.size.height - 1;
    }

    private updateContentSize(): void {
        const activeTab = this.getActiveTab();
        if (!activeTab || !activeTab.content) return;

        const rect = this.contentRect();
        setChildPosition(activeTab.content, {
            x: this.position.x,
            y: this.position.y + rect.y
        });
        setChildSize(activeTab.content, {
            width: Math.max(0, this.size.width),
            height: rect.height
        });
    }

    private isClosable(tab: Tab): boolean {
        return tab.closable !== false;
    }

    /** The marker shown after the title: `●` for unsaved changes, `×` for a close button. */
    private tabMarker(tab: Tab): string {
        if (tab.dirty) return this.theme.isUnicodeSupported() ? '●' : '*';
        if (this.config.showCloseButtons && this.isClosable(tab)) {
            return this.theme.isUnicodeSupported() ? '×' : 'x';
        }
        return '';
    }

    /** Plain label text (without padding) and its width, before truncation. */
    private tabLabel(tab: Tab): { title: string; marker: string } {
        let title = tab.title;
        if (this.config.showIcons && tab.icon) title = tab.icon + ' ' + title;
        return { title, marker: this.tabMarker(tab) };
    }

    /** Width of a tab: ` title marker `, clamped to min/max tab width. */
    private calculateTabWidth(tab: Tab): number {
        const { title, marker } = this.tabLabel(tab);
        const natural = 1 + AnsiUtils.visibleLength(title) + (marker ? 1 + AnsiUtils.visibleLength(marker) : 0) + 1;
        const min = Math.max(1, Math.min(this.config.minTabWidth, this.config.maxTabWidth));
        const max = Math.max(min, this.config.maxTabWidth);
        return Math.min(Math.min(max, Math.max(1, this.size.width)), Math.max(min, natural));
    }

    /**
     * Lay the tabs out in the bar, scrolling so the active tab is visible.
     * Returns the visible slots and whether tabs are hidden on either side.
     */
    private layoutTabs(): { slots: TabSlot[]; moreLeft: boolean; moreRight: boolean } {
        const width = Math.max(0, this.size.width);
        const widths = this.tabs.map((t) => this.calculateTabWidth(t));
        const active = Math.max(0, this.tabs.findIndex((t) => t.id === this.activeTabId));

        const fits = (from: number, to: number): boolean => {
            // Tabs [from..to] plus separators, plus room for scroll arrows.
            let used = 0;
            for (let i = from; i <= to; i++) used += widths[i] + (i > from ? 1 : 0);
            if (from > 0) used += 2;
            if (to < this.tabs.length - 1) used += 2;
            return used <= width;
        };

        if (!this.config.scrollableTabs) this.scrollOffset = 0;
        let offset = Math.min(this.scrollOffset, Math.max(0, this.tabs.length - 1));
        if (this.config.scrollableTabs && this.tabs.length > 0) {
            if (active < offset) offset = active;
            while (offset < active && !fits(offset, active)) offset++;
        }
        this.scrollOffset = offset;

        const slots: TabSlot[] = [];
        let x = offset > 0 ? 2 : 0;
        let i = offset;
        for (; i < this.tabs.length; i++) {
            const remaining = this.tabs.length - 1 - i;
            const reserve = remaining > 0 ? 2 : 0;
            const sep = slots.length > 0 ? 1 : 0;
            let w = widths[i];
            if (x + sep + w + reserve > width) {
                // The first visible tab always gets shown, truncated if needed.
                if (slots.length > 0) break;
                w = Math.max(1, width - x - reserve);
            }
            x += sep;
            const { marker } = this.tabLabel(this.tabs[i]);
            slots.push({ index: i, start: x, width: w, markerX: marker && w >= 4 ? x + w - 2 : -1 });
            x += w;
        }
        return { slots, moreLeft: offset > 0, moreRight: i < this.tabs.length };
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------

    handleInput(input: InputEvent): boolean {
        const activeTab = this.getActiveTab();

        if (input.type === 'key') {
            if (this.config.shortcuts && this.handleShortcut(input)) {
                return true;
            }
            return activeTab?.content?.handleInput(input) ?? false;
        }

        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleShortcut(input: InputEvent): boolean {
        const key = input.key ?? '';

        if (key === 'ctrl+tab' || (key === 'tab' && input.ctrl)) {
            if (this.tabs.length < 2) return false;
            if (input.shift) this.previousTab(); else this.nextTab();
            return true;
        }

        if (input.ctrl && (key === 'pagedown' || key === 'pageup')) {
            if (this.tabs.length < 2) return false;
            if (key === 'pageup') this.previousTab(); else this.nextTab();
            return true;
        }

        const fkey = /^[fF](\d{1,2})$/.exec(key);
        if (fkey && !input.ctrl && !input.alt) {
            const tabIndex = parseInt(fkey[1], 10) - 1;
            if (tabIndex >= 0 && tabIndex < this.tabs.length) {
                this.selectTab(this.tabs[tabIndex].id);
                return true;
            }
            return false;
        }

        if (key === 'w' && input.ctrl) {
            const currentTab = this.getActiveTab();
            if (currentTab && this.isClosable(currentTab)) {
                this.removeTab(currentTab.id);
                return true;
            }
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        if (!input.mouse) return false;

        const x = input.mouse.x - this.position.x;
        const y = input.mouse.y - this.position.y;
        const { bar, rule } = this.tabBarRows();

        if (bar > 0) {
            if (y === this.tabRowY()) {
                if (input.mouse.action !== 'press') return true;
                return this.handleTabBarClick(x, input.mouse.button);
            }
            const ruleY = this.config.tabBarPosition === 'top' ? 1 : this.size.height - 2;
            if (rule > 0 && y === ruleY) return false;
        }

        const activeTab = this.getActiveTab();
        return activeTab?.content?.handleInput(input) ?? false;
    }

    private handleTabBarClick(x: number, button: string): boolean {
        if (button !== 'left') return false;

        const { slots, moreLeft, moreRight } = this.layoutTabs();
        if (moreLeft && x < 2) {
            this.previousTab();
            return true;
        }
        if (moreRight && x >= this.size.width - 2) {
            this.nextTab();
            return true;
        }

        for (const slot of slots) {
            if (x >= slot.start && x < slot.start + slot.width) {
                const tab = this.tabs[slot.index];
                const onMarker = slot.markerX >= 0 && x === slot.markerX;
                if (onMarker && this.config.showCloseButtons && this.isClosable(tab)) {
                    this.removeTab(tab.id);
                } else {
                    this.selectTab(tab.id);
                }
                return true;
            }
        }

        return false;
    }

    // ------------------------------------------------------------------
    // Rendering
    // ------------------------------------------------------------------

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        this.updateContentSize();
        const { bar, rule } = this.tabBarRows();
        const content = this.renderContent(width, this.contentRect().height);

        let lines: string[];
        if (bar === 0) {
            lines = content;
        } else {
            const layout = this.layoutTabs();
            const tabRow = this.renderTabBar(layout, width);
            const ruleRow = rule ? [this.renderRule(layout, width)] : [];
            lines = this.config.tabBarPosition === 'top'
                ? [tabRow, ...ruleRow, ...content]
                : [...content, ...ruleRow, tabRow];
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    private renderContent(width: number, height: number): string[] {
        if (height <= 0) return [];
        const activeTab = this.getActiveTab();
        if (activeTab && activeTab.content) {
            return fitFrame(activeTab.content.render().split('\n'), width, height).split('\n');
        }

        const message = 'No tabs open';
        const lines: string[] = [];
        const middle = Math.floor((height - 1) / 2);
        for (let i = 0; i < height; i++) {
            if (i === middle) {
                const text = AnsiUtils.truncate(message, width, '…');
                const pad = Math.max(0, Math.floor((width - AnsiUtils.visibleLength(text)) / 2));
                lines.push(' '.repeat(pad) + this.theme.applyColor(text, 'muted'));
            } else {
                lines.push('');
            }
        }
        return lines;
    }

    private renderTabBar(layout: ReturnType<TabbedWindow['layoutTabs']>, width: number): string {
        const unicode = this.theme.isUnicodeSupported();
        const theme = this.theme.getCurrentTheme();
        const focused = this.state.focused;
        let line = '';
        let x = 0;

        if (layout.moreLeft) {
            line += this.theme.applyColor(unicode ? '‹ ' : '< ', 'muted');
            x = 2;
        }

        layout.slots.forEach((slot, n) => {
            if (n > 0) {
                line += this.theme.applyColor(unicode ? '│' : '|', 'border');
                x += 1;
            }
            const tab = this.tabs[slot.index];
            const isActive = tab.id === this.activeTabId;
            const { title, marker } = this.tabLabel(tab);

            // Fit the label: ` title marker ` with the title truncated first.
            let text: string;
            if (slot.markerX >= 0) {
                const titleRoom = Math.max(0, slot.width - 4);
                text = ' ' + AnsiUtils.fit(AnsiUtils.truncate(title, titleRoom, '…'), titleRoom) + ' ' + marker + ' ';
            } else {
                text = AnsiUtils.fit(' ' + AnsiUtils.truncate(title, Math.max(0, slot.width - 2), '…'), slot.width);
            }
            text = AnsiUtils.fit(text, slot.width);

            let styled: string;
            if (isActive) {
                const bold = AnsiUtils.bold();
                if (this.theme.getColorCapabilities() === 0) {
                    styled = AnsiUtils.reverse() + bold + text + AnsiUtils.reset();
                } else if (focused) {
                    styled = AnsiUtils.setBackgroundColor(theme.colors.selection) + bold +
                        this.theme.applyColor(text, 'selectionText');
                } else {
                    styled = bold + this.theme.applyColor(text, 'primary');
                }
            } else if (this.dragOverTab === tab.id) {
                styled = this.theme.applyColor(text, 'hover');
            } else if (this.draggedTab === tab.id) {
                styled = this.theme.applyColor(text, 'textDisabled');
            } else {
                styled = this.colorInactiveTab(tab, text, slot);
            }
            line += styled;
            x += slot.width;
        });

        if (layout.moreRight) {
            const gap = Math.max(0, width - x - 2);
            line += ' '.repeat(gap) + this.theme.applyColor(unicode ? ' ›' : ' >', 'muted');
        }

        return AnsiUtils.fit(line, width);
    }

    /** Inactive tab: secondary text, with the marker in its own color. */
    private colorInactiveTab(tab: Tab, text: string, slot: TabSlot): string {
        if (slot.markerX < 0) return this.theme.applyColor(text, 'textSecondary');
        const cut = slot.markerX - slot.start;
        const head = AnsiUtils.truncate(text, cut);
        const markerChar = this.tabMarker(tab);
        return this.theme.applyColor(head, 'textSecondary') +
            this.theme.applyColor(markerChar, tab.dirty ? 'warning' : 'muted') +
            ' ';
    }

    /** The rule between tabs and content, with the active tab's span emphasized. */
    private renderRule(layout: ReturnType<TabbedWindow['layoutTabs']>, width: number): string {
        const unicode = this.theme.isUnicodeSupported();
        const thin = unicode ? '─' : '-';
        const thick = unicode ? '━' : '=';
        const activeSlot = layout.slots.find((s) => this.tabs[s.index]?.id === this.activeTabId);
        if (!activeSlot) return this.theme.applyColor(thin.repeat(width), 'border');

        const start = Math.min(width, activeSlot.start);
        const end = Math.min(width, activeSlot.start + activeSlot.width);
        return this.theme.applyColor(thin.repeat(start), 'border') +
            this.theme.applyColor(thick.repeat(end - start), this.state.focused ? 'focus' : 'primary') +
            this.theme.applyColor(thin.repeat(width - end), 'border');
    }

    destroy(): void {
        for (const tab of this.tabs) {
            if (tab.content) {
                tab.content.destroy?.();
            }
        }
        super.destroy();
    }
}

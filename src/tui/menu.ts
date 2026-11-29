import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { ThemeManager, BORDER_CHARS, type Theme, type BorderChars } from './theme';
import { getMouseEvent } from './input-manager';

/**
 * Menu item structure
 */
export interface MenuItem {
    id: string;
    label: string;
    value?: any;
    /** Longer explanation; shown next to the label when `showDescriptions` is on. */
    description?: string;
    disabled?: boolean;
    separator?: boolean;
    shortcut?: string;
    icon?: string;
    /** Nested items. Selecting this item opens them as a submenu. */
    subItems?: MenuItem[];
}

/**
 * Menu configuration options
 */
export interface MenuOptions {
    title?: string;
    showBorder?: boolean;
    showShortcuts?: boolean;
    showIcons?: boolean;
    /** Show item descriptions after the label (default false). */
    showDescriptions?: boolean;
    cycleSelection?: boolean; // Wrap around when reaching top/bottom
    autoFocus?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick';
    /** Show the path to the current submenu in the title row (default true). */
    showBreadcrumb?: boolean;
    /** Separator between breadcrumb parts (default ' › ', or ' > ' without Unicode). */
    breadcrumbSeparator?: string;
    /** Limit the number of rows shown; longer lists scroll. */
    maxVisibleItems?: number;
}

/**
 * One level of the submenu navigation stack.
 */
interface MenuLevel {
    items: MenuItem[];
    selectedIndex: number;
    scrollTop: number;
    parent: MenuItem;
}

const isSelectable = (item: MenuItem) => !item.disabled && !item.separator;
const hasSubmenu = (item: MenuItem) => !!item.subItems && item.subItems.length > 0;

/**
 * Interactive menu component with keyboard navigation and nested submenus.
 *
 * Keys: Up/Down move, Home/End jump, Enter/Space select, Right opens a
 * submenu, Left/Backspace go back one level, Escape goes back (or cancels
 * at the top level). Shortcut letters select items directly. With mouse
 * support enabled, clicking an item selects it and the wheel scrolls.
 */
export class Menu extends BaseComponent {
    private items: MenuItem[];
    private rootItems: MenuItem[];
    private selectedIndex: number;
    private scrollTop: number;
    private stack: MenuLevel[];
    private options: MenuOptions;
    private onSelect?: (item: MenuItem) => void;
    private onCancel?: () => void;
    private onNavigate?: (path: MenuItem[]) => void;
    private onHighlight?: (item: MenuItem | null) => void;
    private maxItemWidth: number;
    private themeManager: ThemeManager;
    private explicitSize: boolean;

    constructor(
        id: string,
        items: MenuItem[] = [],
        options: MenuOptions = {},
        position?: Position,
        size?: Size
    ) {
        // Calculate size based on items if not provided
        const calculatedSize = size || Menu.calculateSize(items, options);
        super(id, position, calculatedSize);

        this.items = items;
        this.rootItems = items;
        this.stack = [];
        this.scrollTop = 0;
        this.explicitSize = !!size;
        this.selectedIndex = Menu.firstSelectable(items);
        this.options = {
            showBorder: true,
            showShortcuts: true,
            showIcons: false,
            showDescriptions: false,
            cycleSelection: true,
            autoFocus: true,
            borderStyle: 'single',
            showBreadcrumb: true,
            ...options
        };
        this.maxItemWidth = this.calculateMaxItemWidth();
        this.themeManager = ThemeManager.getInstance();
    }

    // ------------------------------------------------------------------
    // Size calculation
    // ------------------------------------------------------------------

    private static allLevels(items: MenuItem[]): MenuItem[][] {
        const levels: MenuItem[][] = [items];
        for (const item of items) {
            if (hasSubmenu(item)) {
                levels.push(...Menu.allLevels(item.subItems!));
            }
        }
        return levels;
    }

    private static itemWidth(item: MenuItem, options: MenuOptions): number {
        let width = AnsiUtils.visibleLength(item.label);
        if (item.shortcut && options.showShortcuts !== false) {
            width += item.shortcut.length + 3; // Space + [shortcut]
        }
        if (item.icon && options.showIcons) {
            width += AnsiUtils.visibleLength(item.icon) + 1;
        }
        if (item.description && options.showDescriptions) {
            width += AnsiUtils.visibleLength(item.description) + 3;
        }
        if (hasSubmenu(item)) {
            width += 2; // Submenu indicator
        }
        return width;
    }

    /**
     * Calculate menu size based on items (including all submenu levels, so
     * the menu keeps its size while navigating).
     */
    private static calculateSize(items: MenuItem[], options: MenuOptions): Size {
        const hasBorder = options.showBorder !== false;
        const levels = Menu.allLevels(items);
        const nested = levels.length > 1 && options.showBreadcrumb !== false;
        const hasTitle = !!options.title || nested;

        let maxWidth = 0;
        for (const level of levels) {
            for (const item of level) {
                maxWidth = Math.max(maxWidth, Menu.itemWidth(item, options));
            }
        }

        if (options.title) {
            maxWidth = Math.max(maxWidth, AnsiUtils.visibleLength(options.title));
        }
        if (nested) {
            // Room for a short breadcrumb
            const deepest = Menu.longestPath(items, options.title || 'Menu');
            maxWidth = Math.max(maxWidth, Math.min(deepest, 40));
        }

        // Selection indicator and padding, plus border
        const width = maxWidth + (hasBorder ? 6 : 4);

        let rows = Math.max(...levels.map(level => level.length));
        if (options.maxVisibleItems && options.maxVisibleItems > 0) {
            rows = Math.min(rows, options.maxVisibleItems);
        }
        let height = rows;
        if (hasTitle) height += 2; // Title + separator
        if (hasBorder) height += 2; // Top and bottom border

        return { width, height };
    }

    private static longestPath(items: MenuItem[], prefix: string): number {
        let longest = prefix.length;
        for (const item of items) {
            if (hasSubmenu(item)) {
                const path = prefix + ' › ' + item.label;
                longest = Math.max(longest, Menu.longestPath(item.subItems!, path));
            }
        }
        return longest;
    }

    /**
     * Calculate maximum item width for rendering
     */
    private calculateMaxItemWidth(): number {
        let maxWidth = 0;
        for (const item of this.items) {
            if (!item.separator) {
                let width = AnsiUtils.visibleLength(item.label);
                if (item.shortcut && this.options.showShortcuts) {
                    width += item.shortcut.length + 4; // [X] + space
                }
                if (item.icon && this.options.showIcons) {
                    width += AnsiUtils.visibleLength(item.icon) + 1;
                }
                maxWidth = Math.max(maxWidth, width);
            }
        }
        return maxWidth;
    }

    private static firstSelectable(items: MenuItem[]): number {
        return items.findIndex(isSelectable);
    }

    /**
     * Find the first selectable item index
     */
    private findFirstSelectableIndex(): number {
        return Menu.firstSelectable(this.items);
    }

    private recalculateSize(): void {
        if (!this.explicitSize) {
            this.size = Menu.calculateSize(this.rootItems, this.options);
        }
        this.maxItemWidth = this.calculateMaxItemWidth();
    }

    // ------------------------------------------------------------------
    // Items
    // ------------------------------------------------------------------

    /**
     * Replace all items and return to the top level.
     */
    setItems(items: MenuItem[]): void {
        this.rootItems = items;
        this.items = items;
        this.stack = [];
        this.scrollTop = 0;
        this.selectedIndex = this.findFirstSelectableIndex();
        this.recalculateSize();
        this.markDirty();
    }

    /**
     * Append an item to the top-level menu.
     */
    addItem(item: MenuItem): void {
        this.rootItems = [...this.rootItems, item];
        if (this.stack.length === 0) {
            this.items = this.rootItems;
            if (this.selectedIndex === -1) {
                this.selectedIndex = this.findFirstSelectableIndex();
            }
        } else {
            this.stack[0] = { ...this.stack[0], items: this.rootItems };
        }
        this.recalculateSize();
        this.markDirty();
    }

    /**
     * Remove a top-level item by id. Returns false if it was not found.
     */
    removeItem(id: string): boolean {
        const index = this.rootItems.findIndex(item => item.id === id);
        if (index === -1) return false;
        const remaining = this.rootItems.filter(item => item.id !== id);
        this.setItems(remaining);
        return true;
    }

    /**
     * Items of the menu level currently shown.
     */
    getItems(): MenuItem[] {
        return this.items;
    }

    /**
     * Items of the top-level menu.
     */
    getRootItems(): MenuItem[] {
        return this.rootItems;
    }

    /**
     * Get selected item
     */
    getSelectedItem(): MenuItem | null {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
            return this.items[this.selectedIndex];
        }
        return null;
    }

    /**
     * Get selected index
     */
    getSelectedIndex(): number {
        return this.selectedIndex;
    }

    /**
     * Set selected index
     */
    setSelectedIndex(index: number): void {
        if (index >= 0 && index < this.items.length) {
            const item = this.items[index];
            if (isSelectable(item)) {
                this.changeSelection(index);
            }
        }
    }

    private changeSelection(index: number): void {
        if (index === this.selectedIndex) return;
        this.selectedIndex = index;
        this.ensureSelectionVisible();
        this.markDirty();
        this.onHighlight?.(this.getSelectedItem());
    }

    // ------------------------------------------------------------------
    // Callbacks
    // ------------------------------------------------------------------

    /**
     * Called when a leaf item (one without sub-items) is chosen.
     */
    setOnSelect(callback: (item: MenuItem) => void): void {
        this.onSelect = callback;
    }

    /**
     * Called when Escape is pressed at the top level.
     */
    setOnCancel(callback: () => void): void {
        this.onCancel = callback;
    }

    /**
     * Called when entering or leaving a submenu, with the path of parent
     * items from the top level to the current submenu.
     */
    setOnNavigate(callback: (path: MenuItem[]) => void): void {
        this.onNavigate = callback;
    }

    /**
     * Called when the highlighted item changes.
     */
    setOnHighlight(callback: (item: MenuItem | null) => void): void {
        this.onHighlight = callback;
    }

    // ------------------------------------------------------------------
    // Hierarchical navigation
    // ------------------------------------------------------------------

    /**
     * How many submenus deep the menu currently is (0 at the top level).
     */
    getDepth(): number {
        return this.stack.length;
    }

    /**
     * Parent items from the top level down to the current submenu.
     */
    getCurrentPath(): MenuItem[] {
        return this.stack.map(level => level.parent);
    }

    /**
     * Labels from the menu title down to the current submenu.
     */
    getBreadcrumb(): string[] {
        return [this.options.title || 'Menu', ...this.stack.map(level => level.parent.label)];
    }

    /**
     * Open the submenu of the selected item (or of the item with `id`).
     * Returns false if the item has no sub-items or is disabled.
     */
    openSubmenu(id?: string): boolean {
        const index = id === undefined ? this.selectedIndex : this.items.findIndex(item => item.id === id);
        const item = this.items[index];
        if (!item || !hasSubmenu(item) || !isSelectable(item)) return false;

        this.stack.push({
            items: this.items,
            selectedIndex: index,
            scrollTop: this.scrollTop,
            parent: item
        });
        this.items = item.subItems!;
        this.selectedIndex = this.findFirstSelectableIndex();
        this.scrollTop = 0;
        this.maxItemWidth = this.calculateMaxItemWidth();
        this.markDirty();
        this.onNavigate?.(this.getCurrentPath());
        this.onHighlight?.(this.getSelectedItem());
        return true;
    }

    /**
     * Go back to the parent menu. Returns false at the top level.
     */
    navigateBack(): boolean {
        const level = this.stack.pop();
        if (!level) return false;
        this.items = level.items;
        this.selectedIndex = level.selectedIndex;
        this.scrollTop = level.scrollTop;
        this.maxItemWidth = this.calculateMaxItemWidth();
        this.markDirty();
        this.onNavigate?.(this.getCurrentPath());
        this.onHighlight?.(this.getSelectedItem());
        return true;
    }

    /**
     * Return to the top-level menu.
     */
    navigateToRoot(): void {
        if (this.stack.length === 0) return;
        const root = this.stack[0];
        this.stack = [];
        this.items = root.items;
        this.selectedIndex = root.selectedIndex;
        this.scrollTop = root.scrollTop;
        this.maxItemWidth = this.calculateMaxItemWidth();
        this.markDirty();
        this.onNavigate?.([]);
        this.onHighlight?.(this.getSelectedItem());
    }

    /**
     * Open a nested submenu by following item ids from the top level.
     * Returns false if any id along the path is not a submenu.
     */
    navigateTo(path: string[]): boolean {
        this.navigateToRoot();
        for (const id of path) {
            if (!this.openSubmenu(id)) return false;
        }
        return true;
    }

    // ------------------------------------------------------------------
    // Selection movement
    // ------------------------------------------------------------------

    /**
     * Move selection up
     */
    private selectPrevious(): void {
        if (this.items.length === 0) return;

        for (let i = this.selectedIndex - 1; i >= 0; i--) {
            if (isSelectable(this.items[i])) {
                this.changeSelection(i);
                return;
            }
        }

        if (this.options.cycleSelection) {
            for (let i = this.items.length - 1; i > this.selectedIndex; i--) {
                if (isSelectable(this.items[i])) {
                    this.changeSelection(i);
                    return;
                }
            }
        }
    }

    /**
     * Move selection down
     */
    private selectNext(): void {
        if (this.items.length === 0) return;

        for (let i = this.selectedIndex + 1; i < this.items.length; i++) {
            if (isSelectable(this.items[i])) {
                this.changeSelection(i);
                return;
            }
        }

        if (this.options.cycleSelection) {
            for (let i = 0; i < this.selectedIndex; i++) {
                if (isSelectable(this.items[i])) {
                    this.changeSelection(i);
                    return;
                }
            }
        }
    }

    private selectLast(): void {
        for (let i = this.items.length - 1; i >= 0; i--) {
            if (isSelectable(this.items[i])) {
                this.changeSelection(i);
                return;
            }
        }
    }

    private movePage(direction: 1 | -1): void {
        const rows = this.getVisibleRowCount();
        let target = Math.max(0, Math.min(this.items.length - 1, this.selectedIndex + direction * rows));
        while (target >= 0 && target < this.items.length && !isSelectable(this.items[target])) {
            target += direction;
        }
        if (target >= 0 && target < this.items.length) {
            this.changeSelection(target);
        } else if (direction > 0) {
            this.selectLast();
        } else {
            this.changeSelection(this.findFirstSelectableIndex());
        }
    }

    /**
     * Execute selection: open a submenu, or report a leaf item.
     */
    private executeSelection(): void {
        const selectedItem = this.getSelectedItem();
        if (!selectedItem || !isSelectable(selectedItem)) return;
        if (hasSubmenu(selectedItem)) {
            this.openSubmenu();
            return;
        }
        if (this.onSelect) {
            this.onSelect(selectedItem);
        }
    }

    /**
     * Cancel menu
     */
    private cancelMenu(): void {
        if (this.onCancel) {
            this.onCancel();
        }
    }

    // ------------------------------------------------------------------
    // Scrolling
    // ------------------------------------------------------------------

    private hasTitleRow(): boolean {
        const nested = this.stack.length > 0 || Menu.allLevels(this.rootItems).length > 1;
        return !!this.options.title || (nested && this.options.showBreadcrumb !== false);
    }

    /**
     * Rows available for items.
     */
    private getVisibleRowCount(): number {
        const border = this.options.showBorder !== false ? 2 : 0;
        const title = this.hasTitleRow() ? 2 : 0;
        return Math.max(1, this.size.height - border - title);
    }

    private ensureSelectionVisible(): void {
        const rows = this.getVisibleRowCount();
        if (this.selectedIndex < 0) return;
        if (this.selectedIndex < this.scrollTop) {
            this.scrollTop = this.selectedIndex;
        } else if (this.selectedIndex >= this.scrollTop + rows) {
            this.scrollTop = this.selectedIndex - rows + 1;
        }
        this.scrollTop = Math.max(0, Math.min(this.scrollTop, Math.max(0, this.items.length - rows)));
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------

    /**
     * Handle input events
     */
    handleInput(input: InputEvent): boolean {
        if (!this.state.focused) {
            return false;
        }

        if (input.type === 'mouse') {
            return this.handleMouse(input);
        }

        if (input.type !== 'key') {
            return false;
        }

        switch (input.key) {
            case 'up':
                this.selectPrevious();
                return true;

            case 'down':
                this.selectNext();
                return true;

            case 'pageup':
                this.movePage(-1);
                return true;

            case 'pagedown':
                this.movePage(1);
                return true;

            case 'enter':
            case 'space':
                this.executeSelection();
                return true;

            case 'right': {
                const item = this.getSelectedItem();
                if (item && hasSubmenu(item)) {
                    this.openSubmenu();
                    return true;
                }
                return false;
            }

            case 'left':
                return this.navigateBack();

            case 'backspace':
                return this.navigateBack();

            case 'escape':
                if (this.navigateBack()) {
                    return true;
                }
                this.cancelMenu();
                return true;

            case 'home':
                this.changeSelection(this.findFirstSelectableIndex());
                return true;

            case 'end':
                this.selectLast();
                return true;

            default:
                // Check for shortcut keys
                if (this.options.showShortcuts && input.key && input.key.length === 1 && !input.ctrl && !input.alt) {
                    const key = input.key.toLowerCase();
                    for (let i = 0; i < this.items.length; i++) {
                        const item = this.items[i];
                        if (item.shortcut &&
                            item.shortcut.toLowerCase().includes(key) &&
                            isSelectable(item)) {
                            this.changeSelection(i);
                            this.executeSelection();
                            return true;
                        }
                    }
                }
                return false;
        }
    }

    private handleMouse(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        if (mouse.action === 'scroll') {
            if (mouse.button === 'wheel-up') this.selectPrevious();
            else this.selectNext();
            return true;
        }

        if (mouse.action !== 'press' || mouse.button !== 'left' || !this.containsPoint(mouse.x, mouse.y)) {
            return false;
        }

        const top = this.position.y + (this.options.showBorder !== false ? 1 : 0) + (this.hasTitleRow() ? 2 : 0);
        const row = mouse.y - top;
        if (row < 0 || row >= this.getVisibleRowCount()) return true;
        const index = this.scrollTop + row;
        const item = this.items[index];
        if (item && isSelectable(item)) {
            this.changeSelection(index);
            this.executeSelection();
        }
        return true;
    }

    // ------------------------------------------------------------------
    // Rendering
    // ------------------------------------------------------------------

    private getBorderCharsForRender(): BorderChars {
        if (!this.themeManager.isUnicodeSupported()) {
            return BORDER_CHARS.ascii;
        }
        if (this.options.borderStyle && this.options.borderStyle !== 'single') {
            return BORDER_CHARS[this.options.borderStyle];
        }
        return this.themeManager.getBorderChars();
    }

    private getTitleText(): string {
        if (this.stack.length > 0 && this.options.showBreadcrumb !== false) {
            const separator = this.options.breadcrumbSeparator ??
                (this.themeManager.isUnicodeSupported() ? ' › ' : ' > ');
            return this.getBreadcrumb().join(separator);
        }
        return this.options.title || '';
    }

    /**
     * Render the menu
     */
    render(): string {
        const lines: string[] = [];
        const borderChars = this.getBorderCharsForRender();
        const hasBorder = this.options.showBorder !== false;
        const hasTitle = this.hasTitleRow();
        const innerWidth = Math.max(0, this.size.width - (hasBorder ? 2 : 0));
        const unicode = this.themeManager.isUnicodeSupported();
        const border = (text: string) => this.themeManager.applyBorderColor(text);
        const frame = (content: string) => hasBorder
            ? border(borderChars.vertical) + content + border(borderChars.vertical)
            : content;
        const separatorLine = () => hasBorder
            ? border(borderChars.leftT || borderChars.vertical) +
              border(borderChars.horizontal.repeat(innerWidth)) +
              border(borderChars.rightT || borderChars.vertical)
            : border(borderChars.horizontal.repeat(innerWidth));

        // Top border
        if (hasBorder) {
            lines.push(border(borderChars.topLeft) +
                border(borderChars.horizontal.repeat(innerWidth)) +
                border(borderChars.topRight));
        }

        // Title or breadcrumb
        if (hasTitle) {
            let title = this.getTitleText();
            if (AnsiUtils.visibleLength(title) > innerWidth) {
                // Keep the end of long breadcrumbs, which is the current level
                const plain = AnsiUtils.stripAnsi(title);
                title = '…' + plain.slice(plain.length - Math.max(0, innerWidth - 1));
            }
            const themedTitle = this.themeManager.applyTypography(AnsiUtils.fit(title, innerWidth), 'heading');
            lines.push(frame(themedTitle));
            lines.push(separatorLine());
        }

        // Menu items (visible window)
        const rows = this.getVisibleRowCount();
        this.ensureSelectionVisible();
        const end = Math.min(this.items.length, this.scrollTop + rows);
        const canScrollUp = this.scrollTop > 0;
        const canScrollDown = end < this.items.length;

        for (let i = this.scrollTop; i < this.scrollTop + rows; i++) {
            const item = this.items[i];

            if (!item) {
                // Pad short submenu levels so the menu keeps its size
                lines.push(frame(' '.repeat(innerWidth)));
                continue;
            }

            if (item.separator) {
                lines.push(separatorLine());
                continue;
            }

            const isSelected = i === this.selectedIndex;
            let itemText = isSelected && this.state.focused ? (unicode ? '▶ ' : '> ') : '  ';

            if (this.options.showIcons && item.icon) {
                itemText += item.icon + ' ';
            }

            itemText += item.label;

            if (this.options.showDescriptions && item.description) {
                itemText += ' - ' + item.description;
            }

            // Right-aligned extras: shortcut and submenu indicator
            let suffix = '';
            if (this.options.showShortcuts && item.shortcut) {
                suffix += '[' + item.shortcut + ']';
            }
            if (hasSubmenu(item)) {
                suffix += (suffix ? ' ' : '') + (unicode ? '▸' : '>');
            }
            // Scroll hints in the last column
            const isFirstRow = i === this.scrollTop;
            const isLastRow = i === this.scrollTop + rows - 1;
            const scrollHint = (isFirstRow && canScrollUp) ? (unicode ? '↑' : '^')
                : (isLastRow && canScrollDown) ? (unicode ? '↓' : 'v') : '';

            const available = innerWidth - (scrollHint ? 1 : 0);
            if (suffix) {
                // Keep one space of right padding; truncate the label if needed
                const suffixWidth = AnsiUtils.visibleLength(suffix);
                itemText = AnsiUtils.truncate(itemText, Math.max(0, available - suffixWidth - 2), '…');
                const gap = Math.max(1, available - AnsiUtils.visibleLength(itemText) - suffixWidth - 1);
                itemText += ' '.repeat(gap) + suffix;
            }

            let paddedItem = AnsiUtils.fit(itemText, available);
            if (scrollHint) paddedItem += scrollHint;

            let coloredItem: string;
            if (item.disabled) {
                coloredItem = this.themeManager.applyColor(paddedItem, 'textDisabled');
            } else if (isSelected && this.state.focused) {
                const theme = this.themeManager.getCurrentTheme();
                coloredItem = this.themeManager.getColorCapabilities() === 0
                    ? AnsiUtils.reverse() + paddedItem + AnsiUtils.reset()
                    : AnsiUtils.setBackgroundColor(theme.colors.selection) +
                      this.themeManager.applyColor(paddedItem, 'selectionText') +
                      AnsiUtils.reset();
            } else {
                coloredItem = this.themeManager.applyColor(paddedItem, 'textPrimary');
            }

            lines.push(frame(coloredItem));
        }

        // Bottom border
        if (hasBorder) {
            lines.push(border(borderChars.bottomLeft) +
                border(borderChars.horizontal.repeat(innerWidth)) +
                border(borderChars.bottomRight));
        }

        this.markClean();
        return lines.join('\n');
    }

    /**
     * Focus the menu
     */
    focus(): void {
        super.focus();
        if (this.options.autoFocus && this.selectedIndex === -1) {
            this.selectedIndex = this.findFirstSelectableIndex();
        }
    }

    /**
     * Set theme for the menu
     */
    setTheme(theme: Theme | string): void {
        this.themeManager.setTheme(theme);
        this.markDirty();
    }

    /**
     * Protected method exposure for testing
     */
    protected markClean(): void {
        super.markClean();
    }
}

import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ColorScheme, ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { getMouseEvent } from '../../input-manager';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface SidebarItem {
    id: string;
    label: string;
    icon?: string;
    badge?: string | number;
    disabled?: boolean;
    active?: boolean;
    children?: SidebarItem[];
    action?: () => void;
    tooltip?: string;
    separator?: boolean;
}

export interface SidebarConfig {
    position?: 'left' | 'right';
    /** Kept for compatibility. The drawn width is always `size.width` (see `setWidth`). */
    width?: number;
    resizable?: boolean;
    collapsible?: boolean;
    defaultCollapsed?: boolean;
    showIcons?: boolean;
    showBadges?: boolean;
    expanded?: boolean;
    minWidth?: number;
    maxWidth?: number;
    animationDuration?: number;
    items?: SidebarItem[];
}

export type SidebarOptions = SidebarConfig;

interface FlatItem {
    item: SidebarItem;
    depth: number;
    parentId: string | null;
}

/** A drawn row: an item, or a separator line. */
interface DisplayRow {
    flat: FlatItem | null;
}

interface Style {
    fg?: keyof ColorScheme | number;
    bg?: keyof ColorScheme | number;
    bold?: boolean;
    dim?: boolean;
}

export class Sidebar extends BaseComponent {
    private items: SidebarItem[] = [];
    private selectedId: string | null = null;
    private config: Required<Omit<SidebarConfig, 'items'>>;
    private theme: ThemeManager;
    private expandedIds: Set<string> = new Set();
    private isResizing = false;
    private isCollapsed = false;
    private currentWidth: number;
    private resizeStartX = 0;
    private resizeStartWidth = 0;
    private scrollTop = 0;
    /** False after a wheel scroll, so render() doesn't scroll back to the selection; any key turns it on again. */
    private followSelection = true;

    constructor(id: string, options?: SidebarOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: SidebarConfig);
    constructor(
        id: string,
        optionsOrPosition?: SidebarOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | SidebarConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<SidebarOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            (opts) => ({ width: opts.width ?? 28, height: 20 })
        );
        super(id, position, size);
        this.config = {
            position: config.position ?? 'left',
            width: config.width ?? size.width,
            resizable: config.resizable ?? true,
            collapsible: config.collapsible ?? true,
            defaultCollapsed: config.defaultCollapsed ?? false,
            showIcons: config.showIcons ?? true,
            showBadges: config.showBadges ?? true,
            expanded: config.expanded ?? true,
            minWidth: config.minWidth ?? 10,
            maxWidth: config.maxWidth ?? 50,
            animationDuration: config.animationDuration ?? 200
        };
        this.theme = ThemeManager.getInstance();
        this.currentWidth = size.width;
        this.isCollapsed = this.config.defaultCollapsed;
        if (config.items) {
            for (const item of config.items) this.addItem(item);
        }
    }

    addItem(item: SidebarItem, parentId?: string): void {
        if (parentId) {
            const parent = this.findItem(parentId);
            if (parent) {
                if (!parent.children) parent.children = [];
                parent.children.push(item);
            }
        } else {
            this.items.push(item);
        }
        this.markDirty();
    }

    removeItem(itemId: string): void {
        const removeRecursive = (items: SidebarItem[]): boolean => {
            for (let i = 0; i < items.length; i++) {
                if (items[i].id === itemId) {
                    items.splice(i, 1);
                    return true;
                }
                const children = items[i].children;
                if (children && removeRecursive(children)) {
                    return true;
                }
            }
            return false;
        };

        removeRecursive(this.items);
        if (this.selectedId === itemId) this.selectedId = null;
        this.markDirty();
    }

    toggleCollapse(): void {
        if (this.config.collapsible) {
            this.isCollapsed = !this.isCollapsed;
            this.markDirty();
        }
    }

    setWidth(width: number): void {
        this.currentWidth = Math.max(this.config.minWidth, Math.min(this.config.maxWidth, width));
        this.size = { ...this.size, width: this.currentWidth };
        this.markDirty();
    }

    setSize(size: Size): void {
        super.setSize(size);
        this.currentWidth = size.width;
    }

    getWidth(): number {
        return this.isCollapsed ? 1 : this.size.width;
    }

    expandItem(itemId: string): void {
        this.expandedIds.add(itemId);
        this.markDirty();
    }

    collapseItem(itemId: string): void {
        this.expandedIds.delete(itemId);
        this.markDirty();
    }

    toggleItem(itemId: string): void {
        if (this.expandedIds.has(itemId)) {
            this.collapseItem(itemId);
        } else {
            this.expandItem(itemId);
        }
    }

    selectItem(itemId: string): void {
        if (this.findItemIndex(itemId) !== -1) {
            this.selectedId = itemId;
            this.markDirty();
        }
    }

    getSelectedItem(): SidebarItem | null {
        const flat = this.getFlatItems();
        return flat[this.currentIndex(flat)]?.item ?? null;
    }

    private findItem(itemId: string, items: SidebarItem[] = this.items): SidebarItem | null {
        for (const item of items) {
            if (item.id === itemId) return item;
            if (item.children) {
                const found = this.findItem(itemId, item.children);
                if (found) return found;
            }
        }
        return null;
    }

    private findItemIndex(itemId: string): number {
        return this.getFlatItems().findIndex(f => f.item.id === itemId);
    }

    private hasChildren(item: SidebarItem): boolean {
        return !!item.children && item.children.length > 0;
    }

    /** Visible, selectable items (no separators), in display order. */
    private getFlatItems(): FlatItem[] {
        return this.getDisplayRows().filter(r => r.flat !== null).map(r => r.flat!);
    }

    private getDisplayRows(): DisplayRow[] {
        const rows: DisplayRow[] = [];
        const walk = (items: SidebarItem[], depth: number, parentId: string | null) => {
            for (const item of items) {
                if (item.separator) {
                    rows.push({ flat: null });
                    continue;
                }
                rows.push({ flat: { item, depth, parentId } });
                if (this.expandedIds.has(item.id) && item.children) {
                    walk(item.children, depth + 1, item.id);
                }
            }
        };
        walk(this.items, 0, null);
        return rows;
    }

    /** Index of the selected item in `flat`; falls back to the first enabled item. */
    private currentIndex(flat: FlatItem[]): number {
        const index = flat.findIndex(f => f.item.id === this.selectedId);
        if (index !== -1) return index;
        const fallback = flat.findIndex(f => !f.item.disabled);
        if (fallback !== -1) this.selectedId = flat[fallback].item.id;
        return fallback;
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'key') this.followSelection = true;
        if (this.isCollapsed) {
            if (input.type === 'mouse') {
                return this.handleCollapsedMouseInput(input);
            }
            return false;
        }

        if (input.type === 'key') {
            return this.handleKeyInput(input);
        } else if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleKeyInput(input: InputEvent): boolean {
        switch (input.key) {
            case 'up':
            case 'ArrowUp':
                this.moveSelection(-1);
                return true;
            case 'down':
            case 'ArrowDown':
                this.moveSelection(1);
                return true;
            case 'home':
                this.moveSelection(-Infinity);
                return true;
            case 'end':
                this.moveSelection(Infinity);
                return true;
            case 'left':
            case 'ArrowLeft':
                return this.navigateLeft();
            case 'right':
            case 'ArrowRight':
                return this.navigateRight();
            case 'enter':
            case 'Return':
            case 'space':
            case ' ':
                this.activateSelectedItem();
                return true;
            case 'escape':
                this.blur();
                return true;
        }
        return false;
    }

    /** Move by `step` items, skipping disabled ones. ±Infinity jumps to the ends. */
    private moveSelection(step: number): void {
        const flat = this.getFlatItems();
        const enabled = flat.map((f, i) => (f.item.disabled ? -1 : i)).filter(i => i >= 0);
        if (enabled.length === 0) return;

        let target: number;
        if (step === -Infinity) target = enabled[0];
        else if (step === Infinity) target = enabled[enabled.length - 1];
        else {
            const current = this.currentIndex(flat);
            target = current;
            for (let i = current + step; i >= 0 && i < flat.length; i += step) {
                if (!flat[i].item.disabled) { target = i; break; }
            }
        }
        if (flat[target] && flat[target].item.id !== this.selectedId) {
            this.selectedId = flat[target].item.id;
            this.markDirty();
        }
    }

    private navigateLeft(): boolean {
        const flat = this.getFlatItems();
        const current = flat[this.currentIndex(flat)];
        if (!current) return false;
        if (this.expandedIds.has(current.item.id) && this.hasChildren(current.item)) {
            this.collapseItem(current.item.id);
            return true;
        }
        if (current.parentId) {
            this.selectedId = current.parentId;
            this.markDirty();
            return true;
        }
        return false;
    }

    private navigateRight(): boolean {
        const flat = this.getFlatItems();
        const current = flat[this.currentIndex(flat)];
        if (!current || !this.hasChildren(current.item) || current.item.disabled) return false;
        if (!this.expandedIds.has(current.item.id)) {
            this.expandItem(current.item.id);
            return true;
        }
        const firstChild = current.item.children!.find(c => !c.separator && !c.disabled);
        if (firstChild) {
            this.selectedId = firstChild.id;
            this.markDirty();
            return true;
        }
        return false;
    }

    private activateSelectedItem(): void {
        const selectedItem = this.getSelectedItem();
        if (!selectedItem || selectedItem.disabled) return;
        if (this.hasChildren(selectedItem)) {
            this.toggleItem(selectedItem.id);
        } else if (selectedItem.action) {
            selectedItem.action();
        }
    }

    /** Column of the resize divider, or -1 when there is none. */
    private dividerColumn(): number {
        if (!this.config.resizable || this.size.width < 2) return -1;
        return this.config.position === 'left' ? this.size.width - 1 : 0;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;

        if (this.isResizing || (x === this.dividerColumn() && y >= 0 && y < this.size.height)) {
            return this.handleResize(input);
        }
        if (x < 0 || y < 0 || x >= this.size.width || y >= this.size.height) return false;

        if (mouse.action === 'scroll') {
            this.scrollTop += mouse.button === 'wheel-up' ? -1 : 1;
            this.followSelection = false;
            this.markDirty();
            return true;
        }
        if (mouse.button !== 'left' || mouse.action !== 'press') return false;

        const row = this.getDisplayRows()[this.scrollTop + y];
        if (!row || !row.flat || row.flat.item.disabled) return false;

        const item = row.flat.item;
        this.selectedId = item.id;
        if (this.hasChildren(item)) {
            this.toggleItem(item.id);
        } else if (item.action) {
            item.action();
        }
        this.markDirty();
        return true;
    }

    private handleCollapsedMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        if (mouse.action === 'press') {
            this.toggleCollapse();
            return true;
        }

        return false;
    }

    private handleResize(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        if (mouse.action === 'press') {
            this.isResizing = true;
            this.resizeStartX = mouse.x;
            this.resizeStartWidth = this.size.width;
            return true;
        } else if (mouse.action === 'release' && this.isResizing) {
            this.isResizing = false;
            return true;
        } else if ((mouse.action === 'move' || mouse.action === 'drag') && this.isResizing) {
            const deltaX = mouse.x - this.resizeStartX;
            const newWidth = this.config.position === 'left' ?
                this.resizeStartWidth + deltaX :
                this.resizeStartWidth - deltaX;
            this.setWidth(newWidth);
            return true;
        }

        return false;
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

    private border(text: string): string {
        const color = this.theme.getCurrentTheme().borders.color;
        return color === undefined ? text : this.paint(text, { fg: color });
    }

    // ----------------------------------------------------------------- render

    render(): string {
        const { width, height } = this.size;
        let lines: string[];

        if (width <= 0 || height <= 0) {
            lines = [];
        } else if (this.isCollapsed) {
            lines = this.renderCollapsed();
        } else {
            lines = this.renderExpanded();
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    private renderExpanded(): string[] {
        const { width, height } = this.size;
        const divider = this.dividerColumn();
        const inner = divider === -1 ? width : width - 1;
        const borders = this.theme.getBorderChars();
        const rows = this.getDisplayRows();
        const flat = rows.filter(r => r.flat).map(r => r.flat!);
        const selectedIndex = this.currentIndex(flat);
        const selectedId = selectedIndex === -1 ? null : flat[selectedIndex].item.id;
        const reserveIcon = this.config.showIcons && flat.some(f => !!f.item.icon);

        // Keep the selected row in view
        const selectedRow = rows.findIndex(r => r.flat?.item.id === selectedId);
        if (this.followSelection && selectedRow !== -1) {
            if (selectedRow < this.scrollTop) this.scrollTop = selectedRow;
            if (selectedRow >= this.scrollTop + height) this.scrollTop = selectedRow - height + 1;
        }
        this.scrollTop = Math.max(0, Math.min(this.scrollTop, Math.max(0, rows.length - height)));

        const lines: string[] = [];
        for (let r = this.scrollTop; r < Math.min(rows.length, this.scrollTop + height); r++) {
            const row = rows[r];
            let content: string;
            if (!row.flat) {
                content = this.border(borders.horizontal.repeat(inner));
            } else {
                content = this.renderItemRow(row.flat, inner, row.flat.item.id === selectedId, reserveIcon);
            }
            lines.push(content);
        }

        // Scroll hints in the last content column
        const hint = (index: number, glyph: string) => {
            if (inner >= 2 && lines[index] !== undefined) {
                lines[index] = AnsiUtils.fit(lines[index], inner - 1) + this.paint(glyph, { fg: 'muted' });
            }
        };
        const unicode = this.theme.isUnicodeSupported();
        if (this.scrollTop > 0) hint(0, unicode ? '↑' : '^');
        if (this.scrollTop + height < rows.length) hint(lines.length - 1, unicode ? '↓' : 'v');

        if (divider === -1) return lines;

        // Resize divider on the inner edge; separators join it
        const out: string[] = [];
        for (let i = 0; i < height; i++) {
            const row = rows[this.scrollTop + i];
            const isSeparator = !!row && !row.flat;
            const edge = isSeparator
                ? (this.config.position === 'left' ? borders.rightT : borders.leftT)
                : borders.vertical;
            const body = AnsiUtils.fit(lines[i] ?? '', inner);
            out.push(this.config.position === 'left' ? body + this.border(edge ?? '') : this.border(edge ?? '') + body);
        }
        return out;
    }

    private renderItemRow(entry: FlatItem, width: number, isSelected: boolean, reserveIcon: boolean): string {
        const { item, depth } = entry;
        const unicode = this.theme.isUnicodeSupported();
        const highlighted = isSelected && this.state.focused && !item.disabled;
        const bg = highlighted ? 'selection' : undefined;

        const expandedGlyph = unicode ? '▾' : 'v';
        const collapsedGlyph = unicode ? '▸' : '>';
        const disclosure = this.hasChildren(item)
            ? (this.expandedIds.has(item.id) ? expandedGlyph : collapsedGlyph)
            : '';
        // A parent whose icon is itself a triangle gets the disclosure chevron in the icon slot
        const chevronAsIcon = !!disclosure && !!item.icon && DISCLOSURE_GLYPHS.test(item.icon.trim());

        // Left part: padding, indent, icon
        let left = ' ' + ' '.repeat(depth * 2);
        if (chevronAsIcon) left += disclosure + ' ';
        else if (this.config.showIcons && item.icon) left += item.icon + ' ';
        else if (reserveIcon) left += '  ';

        // Right part: badge, disclosure chevron, padding
        const badge = this.config.showBadges && item.badge !== undefined && item.badge !== ''
            ? (this.theme.getColorCapabilities() === 0 ? `[${item.badge}]` : ` ${item.badge} `)
            : '';
        const chevron = chevronAsIcon ? '' : disclosure;
        const rightWidth = (badge ? AnsiUtils.visibleLength(badge) + 1 : 0) + (chevron ? 2 : 0) + 1;

        const labelMax = Math.max(0, width - AnsiUtils.visibleLength(left) - rightWidth);
        const label = AnsiUtils.truncate(item.label, labelMax, labelMax > 1 ? '…' : '');
        const fill = Math.max(0, width - AnsiUtils.visibleLength(left) - AnsiUtils.visibleLength(label) - rightWidth);

        let textStyle: Style;
        if (highlighted) textStyle = { fg: 'selectionText', bg, bold: true };
        else if (item.disabled) textStyle = { fg: 'textDisabled', dim: true };
        else if (isSelected || item.active) textStyle = { fg: 'primary', bold: true };
        else textStyle = { fg: depth > 0 ? 'textSecondary' : 'textPrimary' };

        let out = this.paint(left + label + ' '.repeat(fill), textStyle);
        if (badge) {
            out += this.paint(' ', { bg });
            const numeric = Number(item.badge);
            const badgeStyle: Style = highlighted
                ? { fg: 'selection', bg: 'selectionText', bold: true }
                : item.disabled
                    ? { fg: 'textDisabled' }
                    : { fg: 0, bg: !isNaN(numeric) && numeric > 0 ? 'primary' : 'muted', bold: true };
            out += this.paint(badge, badgeStyle);
        }
        if (chevron) {
            out += this.paint(' ', { bg });
            out += this.paint(chevron, highlighted ? { fg: 'selectionText', bg } : { fg: 'muted' });
        }
        out += this.paint(' ', { bg });
        return AnsiUtils.fit(out, width);
    }

    private renderCollapsed(): string[] {
        const icon = this.theme.isUnicodeSupported()
            ? (this.config.position === 'left' ? '▸' : '◂')
            : (this.config.position === 'left' ? '>' : '<');
        return [this.paint(icon, { fg: 'textSecondary', bold: true })];
    }
}

/** Icons that look like a disclosure chevron. */
const DISCLOSURE_GLYPHS = /^[▸▶►▹▷▾▼▽▿◂◀◃◁]$/;

function colorCode(color: number, background: boolean): string {
    if (color < 16) {
        return background ? AnsiUtils.setBackgroundColor(color) : AnsiUtils.setForegroundColor(color);
    }
    return background ? AnsiUtils.setBackgroundColor256(color) : AnsiUtils.setForegroundColor256(color);
}

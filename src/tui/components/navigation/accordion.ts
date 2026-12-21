import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ColorScheme, ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { getMouseEvent } from '../../input-manager';
import { fitFrame, resolveComponentArgs, wrapText } from '../../render-utils';

export interface AccordionItem {
    id: string;
    title: string;
    content?: string;
    icon?: string;
    disabled?: boolean;
    expanded?: boolean;
    children?: AccordionItem[];
}

export interface AccordionConfig {
    multiple?: boolean;
    animated?: boolean;
    showIcons?: boolean;
    indentSize?: number;
    maxDepth?: number;
    collapsible?: boolean;
    wrapContent?: boolean;
    showBorders?: boolean;
    items?: AccordionItem[];
}

export type AccordionOptions = AccordionConfig;

interface FlatItem {
    item: AccordionItem;
    depth: number;
    parentId: string | null;
}

interface DisplayLine {
    text: string;
    itemId: string;
    header: boolean;
}

interface Style {
    fg?: keyof ColorScheme | number;
    bg?: keyof ColorScheme | number;
    bold?: boolean;
    dim?: boolean;
}

export class Accordion extends BaseComponent {
    private items: AccordionItem[] = [];
    private expandedIds: Set<string> = new Set();
    private selectedId: string | null = null;
    private scrollTop = 0;
    /** False after a wheel scroll, so render() doesn't scroll back to the selection; any key turns it on again. */
    private followSelection = true;
    private config: Required<Omit<AccordionConfig, 'items'>>;
    private theme: ThemeManager;
    private lastLines: DisplayLine[] = [];

    constructor(id: string, options?: AccordionOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: AccordionConfig);
    constructor(
        id: string,
        optionsOrPosition?: AccordionOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | AccordionConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<AccordionOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 50, height: 14 }
        );
        super(id, position, size);
        this.config = {
            multiple: config.multiple ?? false,
            animated: config.animated ?? true,
            showIcons: config.showIcons ?? true,
            indentSize: config.indentSize ?? 2,
            maxDepth: config.maxDepth ?? 3,
            collapsible: config.collapsible ?? true,
            wrapContent: config.wrapContent ?? true,
            showBorders: config.showBorders ?? true
        };
        this.theme = ThemeManager.getInstance();
        if (config.items) {
            for (const item of config.items) this.addItem(item);
        }
    }

    addItem(item: AccordionItem, parentId?: string): void {
        if (parentId) {
            const parent = this.findItem(parentId);
            if (parent) {
                if (!parent.children) parent.children = [];
                parent.children.push(item);
            }
        } else {
            this.items.push(item);
        }

        const markExpanded = (node: AccordionItem) => {
            if (node.expanded) this.expandedIds.add(node.id);
            node.children?.forEach(markExpanded);
        };
        markExpanded(item);

        if (this.selectedId === null && !item.disabled && !parentId) {
            this.selectedId = item.id;
        }

        this.markDirty();
    }

    removeItem(itemId: string): void {
        const removeRecursive = (items: AccordionItem[]): boolean => {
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
        this.expandedIds.delete(itemId);
        if (this.selectedId === itemId) {
            this.selectedId = this.getFlatItems().find(f => !f.item.disabled)?.item.id ?? null;
        }
        this.markDirty();
    }

    expandItem(itemId: string): void {
        const item = this.findItem(itemId);
        if (item && !item.disabled) {
            if (!this.config.multiple) {
                // Only one open section per level: close the siblings, keep the ancestors open
                for (const sibling of this.siblingsOf(itemId)) {
                    if (sibling.id !== itemId) this.expandedIds.delete(sibling.id);
                }
            }
            this.expandedIds.add(itemId);
            this.markDirty();
        }
    }

    collapseItem(itemId: string): void {
        if (this.config.collapsible) {
            this.expandedIds.delete(itemId);
            this.markDirty();
        }
    }

    toggleItem(itemId: string): void {
        if (this.isExpanded(itemId)) {
            this.collapseItem(itemId);
        } else {
            this.expandItem(itemId);
        }
    }

    isExpanded(itemId: string): boolean {
        return this.expandedIds.has(itemId);
    }

    expandAll(): void {
        const allIds = this.getAllItemIds(this.items);
        this.expandedIds = new Set(allIds);
        this.markDirty();
    }

    collapseAll(): void {
        if (this.config.collapsible) {
            this.expandedIds.clear();
            this.markDirty();
        }
    }

    private getAllItemIds(items: AccordionItem[]): string[] {
        const ids: string[] = [];
        for (const item of items) {
            ids.push(item.id);
            if (item.children) {
                ids.push(...this.getAllItemIds(item.children));
            }
        }
        return ids;
    }

    private findItem(itemId: string, items: AccordionItem[] = this.items): AccordionItem | null {
        for (const item of items) {
            if (item.id === itemId) return item;
            if (item.children) {
                const found = this.findItem(itemId, item.children);
                if (found) return found;
            }
        }
        return null;
    }

    private siblingsOf(itemId: string, items: AccordionItem[] = this.items): AccordionItem[] {
        if (items.some(i => i.id === itemId)) return items;
        for (const item of items) {
            if (item.children) {
                const found = this.siblingsOf(itemId, item.children);
                if (found.length) return found;
            }
        }
        return [];
    }

    private hasBody(item: AccordionItem): boolean {
        return !!item.content || (!!item.children && item.children.length > 0);
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'key') this.followSelection = true;
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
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
                this.toggleSelectedItem();
                return true;
            case 'escape':
                this.blur();
                return true;
        }

        return false;
    }

    /** Move the selection by `step` headers, skipping disabled ones. ±Infinity jumps to the ends. */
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
            let i = current + step;
            while (i >= 0 && i < flat.length) {
                if (!flat[i].item.disabled) { target = i; break; }
                i += step;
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
        if (this.isExpanded(current.item.id) && this.config.collapsible) {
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
        if (!current || current.item.disabled || !this.hasBody(current.item)) return false;
        if (!this.isExpanded(current.item.id)) {
            this.expandItem(current.item.id);
            return true;
        }
        const firstChild = current.item.children?.find(c => !c.disabled);
        if (firstChild) {
            this.selectedId = firstChild.id;
            this.markDirty();
            return true;
        }
        return false;
    }

    private toggleSelectedItem(): void {
        const selectedItem = this.getSelectedItem();
        if (selectedItem && !selectedItem.disabled && this.hasBody(selectedItem)) {
            this.toggleItem(selectedItem.id);
        }
    }

    private currentIndex(flat: FlatItem[]): number {
        const index = flat.findIndex(f => f.item.id === this.selectedId);
        if (index !== -1) return index;
        // The selected item was hidden (its parent collapsed): fall back to its nearest visible ancestor
        const fallback = Math.max(0, flat.findIndex(f => !f.item.disabled));
        if (flat[fallback]) this.selectedId = flat[fallback].item.id;
        return fallback;
    }

    private getSelectedItem(): AccordionItem | null {
        const flat = this.getFlatItems();
        return flat[this.currentIndex(flat)]?.item ?? null;
    }

    private getFlatItems(): FlatItem[] {
        const flat: FlatItem[] = [];

        const flatten = (items: AccordionItem[], depth: number, parentId: string | null) => {
            for (const item of items) {
                flat.push({ item, depth, parentId });
                if (this.isExpanded(item.id) && item.children && depth + 1 < this.config.maxDepth) {
                    flatten(item.children, depth + 1, item.id);
                }
            }
        };

        flatten(this.items, 0, null);
        return flat;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;
        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        if (x < 0 || y < 0 || x >= this.size.width || y >= this.size.height) return false;

        if (mouse.action === 'scroll') {
            this.scrollTop += mouse.button === 'wheel-up' ? -1 : 1;
            this.followSelection = false;
            this.markDirty();
            return true;
        }
        if (mouse.button !== 'left' || mouse.action !== 'press') return false;

        const line = this.lastLines[this.scrollTop + y];
        if (!line) return false;
        const item = this.findItem(line.itemId);
        if (!item || item.disabled) return false;

        this.selectedId = item.id;
        if (line.header && this.hasBody(item)) this.toggleItem(item.id);
        this.markDirty();
        return true;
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
        const lines = this.buildLines(width);
        this.lastLines = lines;

        // Keep the selected header in view, and as much of its open body as fits
        const headerLine = lines.findIndex(l => l.header && l.itemId === this.selectedId);
        if (this.followSelection && headerLine !== -1 && height > 0) {
            let bodyEnd = headerLine;
            while (bodyEnd + 1 < lines.length && !lines[bodyEnd + 1].header && lines[bodyEnd + 1].itemId === this.selectedId) bodyEnd++;
            if (bodyEnd >= this.scrollTop + height) this.scrollTop = bodyEnd - height + 1;
            if (headerLine >= this.scrollTop + height) this.scrollTop = headerLine - height + 1;
            if (headerLine < this.scrollTop) this.scrollTop = headerLine;
        }
        this.scrollTop = Math.max(0, Math.min(this.scrollTop, Math.max(0, lines.length - height)));

        const visible = lines.slice(this.scrollTop, this.scrollTop + height).map(l => l.text);
        const moreAbove = this.scrollTop > 0;
        const moreBelow = this.scrollTop + height < lines.length;
        if (width >= 2 && visible.length > 0) {
            const hint = (row: number, glyph: string) => {
                visible[row] = AnsiUtils.fit(visible[row], width - 1) + this.paint(glyph, { fg: 'muted' });
            };
            const unicode = this.theme.isUnicodeSupported();
            if (moreAbove) hint(0, unicode ? '↑' : '^');
            if (moreBelow) hint(visible.length - 1, unicode ? '↓' : 'v');
        }

        this.markClean();
        return fitFrame(visible, width, height);
    }

    private buildLines(width: number): DisplayLine[] {
        const lines: DisplayLine[] = [];
        if (width <= 0) return lines;

        const flat = this.getFlatItems();
        const selectedIndex = this.currentIndex(flat);
        const unicode = this.theme.isUnicodeSupported();

        flat.forEach((entry, index) => {
            const { item, depth } = entry;
            const expanded = this.isExpanded(item.id);
            const isSelected = index === selectedIndex;
            const indent = ' '.repeat(1 + depth * this.config.indentSize);

            const chevron = this.hasBody(item)
                ? (expanded ? (unicode ? '▾' : 'v') : (unicode ? '▸' : '>'))
                : (unicode ? '·' : '-');
            const icon = this.config.showIcons && item.icon ? item.icon + ' ' : '';
            const headerPlain = AnsiUtils.fit(
                AnsiUtils.truncate(`${indent}${chevron} ${icon}${item.title}`, width - 1, '…'),
                width
            );

            let text: string;
            if (isSelected && this.state.focused && !item.disabled) {
                text = this.paint(headerPlain, { fg: 'selectionText', bg: 'selection', bold: true });
            } else if (item.disabled) {
                text = this.paint(headerPlain, { fg: 'textDisabled', dim: true });
            } else {
                const prefix = `${indent}${chevron} `;
                const rest = headerPlain.slice(prefix.length);
                text = this.paint(prefix, { fg: expanded ? 'primary' : 'muted' }) +
                    this.paint(rest, { fg: isSelected || expanded ? 'textPrimary' : 'textSecondary', bold: expanded || isSelected });
            }
            lines.push({ text, itemId: item.id, header: true });

            if (expanded && item.content) {
                const rail = this.config.showBorders ? this.theme.getBorderChars().vertical : ' ';
                const textWidth = Math.max(1, width - indent.length - 4);
                const body = this.config.wrapContent
                    ? wrapText(item.content, textWidth)
                    : item.content.split('\n').map(l => AnsiUtils.truncate(l, textWidth, '…'));
                for (const row of body) {
                    lines.push({
                        text: indent + this.border(rail) + ' ' + this.paint(row, { fg: 'textSecondary' }),
                        itemId: item.id,
                        header: false
                    });
                }
            }
        });

        return lines;
    }
}

function colorCode(color: number, background: boolean): string {
    if (color < 16) {
        return background ? AnsiUtils.setBackgroundColor(color) : AnsiUtils.setForegroundColor(color);
    }
    return background ? AnsiUtils.setBackgroundColor256(color) : AnsiUtils.setForegroundColor256(color);
}

import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface ListItem {
    id: string;
    text: string;
    icon?: string;
    disabled?: boolean;
    selected?: boolean;
    data?: any;
}

export interface DraggableListConfig {
    multiSelect?: boolean;
    showHandles?: boolean;
    showIcons?: boolean;
    sortable?: boolean;
    allowDropBetween?: boolean;
    showPlaceholders?: boolean;
    virtualScrolling?: boolean;
    itemHeight?: number;
    maxItems?: number;
    placeholderText?: string;
    items?: ListItem[];
}

export type DraggableListOptions = DraggableListConfig;

/**
 * A reorderable list.
 *
 * Keys: Up/Down/Home/End move the cursor (disabled items are skipped), Enter
 * activates, Delete removes the selected items. With `multiSelect`, Space
 * toggles the item under the cursor and Ctrl+A selects all. With `sortable`,
 * Ctrl+D picks up the item under the cursor: Up/Down then move it, Enter (or
 * Ctrl+D again) drops it and Escape puts it back. The handle can also be
 * dragged with the mouse.
 */
export class DraggableList extends BaseComponent {
    private items: ListItem[] = [];
    /** The cursor row. */
    private selectedIndex = 0;
    private selectedIds: Set<string> = new Set();
    private config: Required<Omit<DraggableListConfig, 'items'>>;
    private theme: ThemeManager;
    private draggedItem: ListItem | null = null;
    private dragStartIndex = -1;
    private dropIndex = -1;
    private scrollOffset = 0;

    constructor(id: string, options?: DraggableListOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: DraggableListConfig);
    constructor(
        id: string,
        optionsOrPosition?: DraggableListOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | DraggableListConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<DraggableListOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 44, height: 14 }
        );
        super(id, position, size);
        this.config = {
            multiSelect: config.multiSelect ?? false,
            showHandles: config.showHandles ?? true,
            showIcons: config.showIcons ?? true,
            sortable: config.sortable ?? true,
            allowDropBetween: config.allowDropBetween ?? true,
            showPlaceholders: config.showPlaceholders ?? true,
            virtualScrolling: config.virtualScrolling ?? false,
            itemHeight: config.itemHeight ?? 1,
            maxItems: config.maxItems ?? Infinity,
            placeholderText: config.placeholderText ?? 'Drag items here'
        };
        this.theme = ThemeManager.getInstance();
        if (config.items) {
            for (const item of config.items) this.addItem(item);
        }
    }

    addItem(item: ListItem, index?: number): void {
        if (this.items.length >= this.config.maxItems) return;

        if (index !== undefined && index >= 0 && index <= this.items.length) {
            this.items.splice(index, 0, item);
            if (this.items.length > 1 && index <= this.selectedIndex) this.selectedIndex++;
        } else {
            this.items.push(item);
        }
        if (item.selected && !item.disabled) this.selectedIds.add(item.id);
        // Keep the cursor off disabled items.
        if (this.items[this.selectedIndex]?.disabled) {
            const next = this.findEnabled(this.selectedIndex, 1);
            if (next !== -1) this.selectedIndex = next;
        }
        this.markDirty();
    }

    removeItem(itemId: string): boolean {
        const index = this.items.findIndex(item => item.id === itemId);
        if (index !== -1) {
            this.items.splice(index, 1);
            this.selectedIds.delete(itemId);
            if (this.draggedItem?.id === itemId) this.draggedItem = null;

            if (index < this.selectedIndex) this.selectedIndex--;
            if (this.selectedIndex >= this.items.length) {
                this.selectedIndex = Math.max(0, this.items.length - 1);
            }

            this.ensureVisible(this.selectedIndex);
            this.markDirty();
            return true;
        }
        return false;
    }

    moveItem(fromIndex: number, toIndex: number): boolean {
        if (fromIndex < 0 || fromIndex >= this.items.length ||
            toIndex < 0 || toIndex >= this.items.length ||
            fromIndex === toIndex) {
            return false;
        }

        const [movedItem] = this.items.splice(fromIndex, 1);
        this.items.splice(toIndex, 0, movedItem);

        if (this.selectedIndex === fromIndex) {
            this.selectedIndex = toIndex;
        } else if (fromIndex < this.selectedIndex && toIndex >= this.selectedIndex) {
            this.selectedIndex--;
        } else if (fromIndex > this.selectedIndex && toIndex <= this.selectedIndex) {
            this.selectedIndex++;
        }

        this.ensureVisible(this.selectedIndex);
        this.markDirty();
        return true;
    }

    selectItem(itemId: string, addToSelection: boolean = false): void {
        const index = this.items.findIndex(i => i.id === itemId);
        const item = this.items[index];
        if (!item || item.disabled) return;

        if (this.config.multiSelect && addToSelection) {
            if (this.selectedIds.has(itemId)) {
                this.selectedIds.delete(itemId);
                item.selected = false;
            } else {
                this.selectedIds.add(itemId);
                item.selected = true;
            }
        } else {
            this.selectedIds.clear();
            this.items.forEach(i => i.selected = false);
            this.selectedIds.add(itemId);
            item.selected = true;
        }
        this.selectedIndex = index;
        this.ensureVisible(index);

        this.markDirty();
    }

    clearSelection(): void {
        this.selectedIds.clear();
        this.items.forEach(item => item.selected = false);
        this.markDirty();
    }

    getSelectedItems(): ListItem[] {
        return this.items.filter(item => this.selectedIds.has(item.id));
    }

    getItems(): readonly ListItem[] {
        return this.items;
    }

    setSize(size: Size): void {
        super.setSize(size);
        this.ensureVisible(this.selectedIndex);
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'key') {
            return this.handleKeyInput(input);
        } else if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleKeyInput(input: InputEvent): boolean {
        const key = input.key ?? '';

        if (this.draggedItem) {
            return this.handleDragKey(key, input);
        }

        switch (key) {
            case 'up':
            case 'ArrowUp':
                this.navigate(-1);
                return true;

            case 'down':
            case 'ArrowDown':
                this.navigate(1);
                return true;

            case 'home':
                this.selectFirst();
                return true;

            case 'end':
                this.selectLast();
                return true;

            case 'pageup':
                this.navigate(-Math.max(1, this.size.height - 1));
                return true;

            case 'pagedown':
                this.navigate(Math.max(1, this.size.height - 1));
                return true;

            case 'enter':
            case 'Return':
                if (this.items.length === 0) return false;
                this.activateSelected();
                return true;

            case 'space':
            case ' ':
                if (this.config.multiSelect) {
                    this.toggleSelectedSelection();
                    return true;
                }
                return false;

            case 'a':
                if (input.ctrl && this.config.multiSelect) {
                    this.selectAll();
                    return true;
                }
                return false;

            case 'delete':
            case 'backspace':
            case 'Backspace':
                if (this.selectedIds.size === 0) return false;
                this.deleteSelected();
                return true;

            case 'd':
                if (input.ctrl && this.config.sortable && this.items[this.selectedIndex] && !this.items[this.selectedIndex].disabled) {
                    this.startDrag();
                    return true;
                }
                return false;
        }

        return false;
    }

    /** Keys while an item is picked up with Ctrl+D. */
    private handleDragKey(key: string, input: InputEvent): boolean {
        const from = this.items.findIndex(i => i.id === this.draggedItem!.id);
        switch (key) {
            case 'up':
            case 'down': {
                const to = from + (key === 'up' ? -1 : 1);
                if (from !== -1 && to >= 0 && to < this.items.length) {
                    this.moveItem(from, to);
                    this.selectedIndex = to;
                    this.ensureVisible(to);
                }
                return true;
            }
            case 'home':
            case 'end': {
                const to = key === 'home' ? 0 : this.items.length - 1;
                if (from !== -1) this.moveItem(from, to);
                this.selectedIndex = to;
                this.ensureVisible(to);
                return true;
            }
            case 'enter':
            case 'space':
                this.finishDrag(from);
                return true;
            case 'd':
                if (input.ctrl) {
                    this.finishDrag(from);
                    return true;
                }
                return false;
            case 'escape':
                // Put the item back where it was picked up.
                if (from !== -1 && this.dragStartIndex >= 0 && from !== this.dragStartIndex) {
                    this.moveItem(from, Math.min(this.dragStartIndex, this.items.length - 1));
                }
                this.selectedIndex = Math.max(0, Math.min(this.dragStartIndex, this.items.length - 1));
                this.draggedItem = null;
                this.dragStartIndex = -1;
                this.dropIndex = -1;
                this.markDirty();
                return true;
        }
        return false;
    }

    private finishDrag(currentIndex: number): void {
        const item = this.draggedItem;
        const start = this.dragStartIndex;
        this.draggedItem = null;
        this.dragStartIndex = -1;
        this.dropIndex = -1;
        if (item && currentIndex !== -1 && start !== -1 && currentIndex !== start) {
            this.onItemMove(item, start, currentIndex);
        }
        this.markDirty();
    }

    /** Width of the columns before the item text: multi-select marker and handle. */
    private handleColumn(): { start: number; width: number } {
        const start = this.config.multiSelect ? 2 : 0;
        const width = this.config.showHandles && this.config.sortable ? 3 : 0;
        return { start: start + 1, width };
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = input.mouse;
        if (!mouse) return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        const inside = x >= 0 && y >= 0 && x < this.size.width && y < this.size.height;
        const itemIndex = y + this.scrollOffset;
        const overItem = inside && itemIndex >= 0 && itemIndex < this.items.length;

        if (mouse.action === 'scroll') {
            if (!inside) return false;
            const delta = mouse.button === 'wheel-up' ? -1 : 1;
            const max = Math.max(0, this.items.length - this.size.height);
            this.scrollOffset = Math.max(0, Math.min(max, this.scrollOffset + delta));
            this.markDirty();
            return true;
        }

        if (this.draggedItem && (mouse.action === 'drag' || mouse.action === 'move')) {
            const target = Math.max(0, Math.min(this.items.length - 1, itemIndex));
            if (this.dropIndex !== target) {
                this.dropIndex = target;
                this.markDirty();
            }
            return true;
        }

        if (this.draggedItem && mouse.action === 'release') {
            if (this.config.allowDropBetween && (overItem || itemIndex >= this.items.length)) {
                this.dropItem(Math.max(0, Math.min(this.items.length - 1, itemIndex)));
            } else {
                this.draggedItem = null;
                this.dropIndex = -1;
                this.markDirty();
            }
            return true;
        }

        if (!overItem || mouse.action !== 'press' || mouse.button !== 'left') {
            return false;
        }

        const item = this.items[itemIndex];
        const handle = this.handleColumn();
        const onHandle = handle.width > 0 && x >= handle.start && x < handle.start + handle.width - 1;
        if (onHandle && this.config.sortable && !item.disabled) {
            this.startDragItem(item);
            return true;
        }
        this.selectItem(item.id, !!(input.ctrl || input.shift));
        return true;
    }

    /** Next enabled item from `from` (inclusive) in `step` direction, or -1. */
    private findEnabled(from: number, step: number): number {
        for (let i = from; i >= 0 && i < this.items.length; i += step) {
            if (!this.items[i].disabled) return i;
        }
        return -1;
    }

    private navigate(delta: number): void {
        if (this.items.length === 0) return;
        const step = delta < 0 ? -1 : 1;
        let target = Math.max(0, Math.min(this.items.length - 1, this.selectedIndex + delta));
        let found = this.findEnabled(target, step);
        if (found === -1) found = this.findEnabled(target, -step);
        if (found === -1 || found === this.selectedIndex) {
            this.ensureVisible(this.selectedIndex);
            return;
        }
        this.moveCursor(found);
    }

    /** Move the cursor; without multi-select, the selection follows it. */
    private moveCursor(index: number): void {
        if (this.config.multiSelect) {
            this.selectedIndex = index;
            this.ensureVisible(index);
            this.markDirty();
        } else {
            this.selectItem(this.items[index].id, false);
        }
    }

    private selectFirst(): void {
        const i = this.findEnabled(0, 1);
        if (i !== -1) this.moveCursor(i);
    }

    private selectLast(): void {
        const i = this.findEnabled(this.items.length - 1, -1);
        if (i !== -1) this.moveCursor(i);
    }

    private activateSelected(): void {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
            const item = this.items[this.selectedIndex];
            if (!item.disabled) this.onItemActivate(item);
        }
    }

    private toggleSelectedSelection(): void {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
            const item = this.items[this.selectedIndex];
            this.selectItem(item.id, true);
        }
    }

    private selectAll(): void {
        if (this.config.multiSelect) {
            this.items.forEach(item => {
                if (!item.disabled) {
                    this.selectedIds.add(item.id);
                    item.selected = true;
                }
            });
            this.markDirty();
        }
    }

    private deleteSelected(): void {
        const itemsToRemove = this.getSelectedItems();
        for (const item of itemsToRemove) {
            this.removeItem(item.id);
        }
    }

    private startDrag(): void {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
            this.startDragItem(this.items[this.selectedIndex]);
        }
    }

    private startDragItem(item: ListItem): void {
        this.draggedItem = item;
        this.dragStartIndex = this.items.findIndex(i => i.id === item.id);
        this.selectedIndex = this.dragStartIndex;
        this.dropIndex = -1;
        this.markDirty();
    }

    private dropItem(index: number): void {
        if (!this.draggedItem) return;

        const fromIndex = this.items.findIndex(item => item.id === this.draggedItem!.id);
        if (fromIndex !== -1 && fromIndex !== index) {
            this.moveItem(fromIndex, index);
            this.selectedIndex = index;
            this.onItemMove(this.draggedItem, fromIndex, index);
        }

        this.draggedItem = null;
        this.dragStartIndex = -1;
        this.dropIndex = -1;
        this.markDirty();
    }

    private ensureVisible(index: number): void {
        const viewportHeight = Math.max(1, this.size.height);
        const maxOffset = Math.max(0, this.items.length - viewportHeight);

        if (index < this.scrollOffset) {
            this.scrollOffset = index;
        } else if (index >= this.scrollOffset + viewportHeight) {
            this.scrollOffset = index - viewportHeight + 1;
        }

        this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, maxOffset));
    }

    protected onItemActivate(item: ListItem): void {
    }

    protected onItemMove(item: ListItem, fromIndex: number, toIndex: number): void {
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        const unicode = this.theme.isUnicodeSupported();
        const lines: string[] = [];

        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        if (this.items.length === 0) {
            if (this.config.showPlaceholders) {
                const text = AnsiUtils.truncate(this.config.placeholderText, width, '…');
                const pad = Math.max(0, Math.floor((width - AnsiUtils.visibleLength(text)) / 2));
                const middle = Math.floor((height - 1) / 2);
                for (let i = 0; i < middle; i++) lines.push('');
                lines.push(' '.repeat(pad) + this.theme.applyColor(text, 'muted'));
            }
            this.markClean();
            return fitFrame(lines, width, height);
        }

        this.ensureVisible(this.selectedIndex);
        const focused = this.state.focused;
        const theme = this.theme.getCurrentTheme();
        const noColor = this.theme.getColorCapabilities() === 0;
        const end = Math.min(this.items.length, this.scrollOffset + height);
        const canScrollUp = this.scrollOffset > 0;
        const canScrollDown = end < this.items.length;

        for (let i = this.scrollOffset; i < end; i++) {
            const item = this.items[i];
            const isSelected = this.selectedIds.has(item.id);
            const isCursor = i === this.selectedIndex;
            const isDragged = this.draggedItem?.id === item.id;
            const isDropTarget = !!this.draggedItem && this.config.allowDropBetween && i === this.dropIndex && !isDragged;

            // Scroll hint in the last column, like Menu.
            const row = i - this.scrollOffset;
            const hint = row === 0 && canScrollUp ? (unicode ? '↑' : '^')
                : row === height - 1 && canScrollDown ? (unicode ? '↓' : 'v') : '';
            const textWidth = Math.max(0, width - (hint ? 1 : 0));

            // Build the row as plain text, fit it, then color it.
            const lead = isDropTarget ? (unicode ? '▸' : '>') : ' ';
            const marker = this.config.multiSelect
                ? (isSelected ? (unicode ? '✓' : 'x') : (unicode ? '·' : '-')) + ' '
                : '';
            const handle = this.config.showHandles && this.config.sortable
                ? (isDragged ? (unicode ? '↕ ' : '<>') : (unicode ? '⋮⋮' : '::')) + ' '
                : '';
            const icon = this.config.showIcons && item.icon ? item.icon + ' ' : '';
            const prefixWidth = 1 + AnsiUtils.visibleLength(marker) + AnsiUtils.visibleLength(handle);
            const labelWidth = Math.max(0, textWidth - prefixWidth);
            const label = AnsiUtils.fit(AnsiUtils.truncate(icon + item.text, Math.max(0, labelWidth - 1), '…'), labelWidth);

            let line: string;
            if (((isCursor && focused) || isDragged) && !item.disabled) {
                // Cursor row (or the item being moved): highlighted across the whole width.
                const plain = AnsiUtils.fit(lead + marker + handle + label, textWidth);
                if (noColor) {
                    line = AnsiUtils.reverse() + plain + AnsiUtils.reset();
                } else {
                    const bg = isDragged ? theme.colors.primary : theme.colors.selection;
                    line = AnsiUtils.setBackgroundColor(bg) + (isDragged ? AnsiUtils.bold() : '') +
                        this.theme.applyColor(plain, 'selectionText');
                }
            } else if (item.disabled) {
                const plain = AnsiUtils.fit(lead + marker + handle + label, textWidth);
                line = noColor ? AnsiUtils.dim() + plain + AnsiUtils.reset() : this.theme.applyColor(plain, 'textDisabled');
            } else {
                const leadStyled = isDropTarget ? this.theme.applyColor(lead, 'primary') : lead;
                const markerStyled = marker ? this.theme.applyColor(marker, isSelected ? 'success' : 'muted') : '';
                const handleStyled = handle ? this.theme.applyColor(handle, 'muted') : '';
                const labelStyled = isSelected
                    ? AnsiUtils.bold() + this.theme.applyColor(label, 'primary') + (noColor ? AnsiUtils.reset() : '')
                    : this.theme.applyColor(label, 'textPrimary');
                line = leadStyled + markerStyled + handleStyled + labelStyled;
            }

            if (hint) line = AnsiUtils.fit(line, textWidth) + this.theme.applyColor(hint, 'muted');
            lines.push(line);
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }
}

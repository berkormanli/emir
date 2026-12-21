import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ColorScheme, ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { getMouseEvent } from '../../input-manager';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface BreadcrumbItem {
    id: string;
    label: string;
    icon?: string;
    href?: string;
    disabled?: boolean;
    active?: boolean;
    dropdown?: BreadcrumbItem[];
    tooltip?: string;
}

export interface BreadcrumbConfig {
    separator?: string;
    maxItems?: number;
    showIcons?: boolean;
    collapseFrom?: 'start' | 'end' | 'middle';
    showDropdownArrow?: boolean;
    wrapOnOverflow?: boolean;
    items?: BreadcrumbItem[];
}

export type BreadcrumbOptions = BreadcrumbConfig;

interface Style {
    fg?: keyof ColorScheme | number;
    bg?: keyof ColorScheme | number;
    bold?: boolean;
    dim?: boolean;
}

/** A visible entry of the trail: an item, or `…` standing for hidden items. */
interface TrailEntry {
    kind: 'item' | 'more';
    /** Item index for 'item'; the hidden item indices for 'more'. */
    indices: number[];
    text: string;
    x0: number;
    x1: number;
}

const COLLAPSED_ID = 'collapsed-placeholder';

export class Breadcrumb extends BaseComponent {
    private items: BreadcrumbItem[] = [];
    private selectedIndex = 0;
    private config: Required<Omit<BreadcrumbConfig, 'items'>>;
    private theme: ThemeManager;
    private isDropdownOpen = false;
    private dropdownSelectedIndex = 0;
    private dropdownParentId: string | null = null;
    private lastTrail: TrailEntry[] = [];

    constructor(id: string, options?: BreadcrumbOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: BreadcrumbConfig);
    constructor(
        id: string,
        optionsOrPosition?: BreadcrumbOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | BreadcrumbConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<BreadcrumbOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 60, height: 1 }
        );
        super(id, position, size);
        this.config = {
            separator: config.separator ?? '›',
            maxItems: config.maxItems ?? 5,
            showIcons: config.showIcons ?? true,
            collapseFrom: config.collapseFrom ?? 'middle',
            showDropdownArrow: config.showDropdownArrow ?? true,
            wrapOnOverflow: config.wrapOnOverflow ?? false
        };
        this.theme = ThemeManager.getInstance();
        if (config.items) this.setItems(config.items);
    }

    addItem(item: BreadcrumbItem, index?: number): void {
        if (index !== undefined && index >= 0 && index <= this.items.length) {
            this.items.splice(index, 0, item);
        } else {
            this.items.push(item);
        }
        this.selectedIndex = this.currentIndex();
        this.markDirty();
    }

    removeItem(itemId: string): void {
        const index = this.items.findIndex(item => item.id === itemId);
        if (index !== -1) {
            this.items.splice(index, 1);
            if (this.selectedIndex >= this.items.length) {
                this.selectedIndex = Math.max(0, this.items.length - 1);
            }
            this.markDirty();
        }
    }

    setItems(items: BreadcrumbItem[]): void {
        this.items = items;
        this.selectedIndex = this.currentIndex();
        this.closeDropdown();
        this.markDirty();
    }

    getItems(): readonly BreadcrumbItem[] {
        return this.items;
    }

    selectItem(itemId: string): void {
        const index = this.items.findIndex(item => item.id === itemId);
        if (index !== -1) {
            this.selectedIndex = index;
            this.markDirty();
        }
    }

    /** Index of the current page: the item marked `active`, else the last one. */
    private currentIndex(): number {
        const active = this.items.findIndex(item => item.active);
        return active !== -1 ? active : Math.max(0, this.items.length - 1);
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }
        if (input.type !== 'key') return false;

        if (this.isDropdownOpen) {
            return this.handleDropdownInput(input);
        }

        switch (input.key) {
            case 'left':
            case 'ArrowLeft':
                this.navigate(-1);
                return true;
            case 'right':
            case 'ArrowRight':
                this.navigate(1);
                return true;
            case 'home':
                this.navigate(-this.items.length);
                return true;
            case 'end':
                this.navigate(this.items.length);
                return true;
            case 'enter':
            case 'Return':
                this.activateSelectedItem();
                return true;
            case 'down':
            case 'ArrowDown':
                return this.openDropdown();
            case 'escape':
                this.blur();
                return true;
        }

        return false;
    }

    private navigate(step: number): void {
        const target = Math.max(0, Math.min(this.items.length - 1, this.selectedIndex + step));
        if (target !== this.selectedIndex) {
            this.selectedIndex = target;
            this.markDirty();
        }
    }

    private activateSelectedItem(): void {
        const item = this.items[this.selectedIndex];
        if (item && !item.disabled) {
            this.onItemClick(item);
        }
    }

    /** Open the selected item's dropdown. Needs a second row to draw it on. */
    private openDropdown(): boolean {
        const selectedItem = this.getSelectedItem();
        if (this.size.height >= 2 && selectedItem?.dropdown && selectedItem.dropdown.length > 0) {
            this.isDropdownOpen = true;
            this.dropdownParentId = selectedItem.id;
            this.dropdownSelectedIndex = 0;
            this.markDirty();
            return true;
        }
        return false;
    }

    private closeDropdown(): void {
        this.isDropdownOpen = false;
        this.dropdownParentId = null;
    }

    /** The options of the open dropdown: an item's `dropdown`, or the items folded into `…`. */
    private dropdownOptions(): BreadcrumbItem[] {
        if (this.dropdownParentId === COLLAPSED_ID) {
            const more = this.lastTrail.find(e => e.kind === 'more');
            return more ? more.indices.map(i => this.items[i]) : [];
        }
        const parent = this.items.find(item => item.id === this.dropdownParentId);
        return parent?.dropdown ?? [];
    }

    private handleDropdownInput(input: InputEvent): boolean {
        const options = this.dropdownOptions();
        switch (input.key) {
            case 'left':
            case 'ArrowLeft':
            case 'up':
            case 'ArrowUp':
                this.dropdownSelectedIndex = Math.max(0, this.dropdownSelectedIndex - 1);
                this.markDirty();
                return true;
            case 'right':
            case 'ArrowRight':
            case 'down':
            case 'ArrowDown':
                this.dropdownSelectedIndex = Math.min(Math.max(0, options.length - 1), this.dropdownSelectedIndex + 1);
                this.markDirty();
                return true;
            case 'enter':
            case 'Return':
                this.chooseDropdownOption(options[this.dropdownSelectedIndex]);
                return true;
            case 'escape':
                this.closeDropdown();
                this.markDirty();
                return true;
        }
        return false;
    }

    private chooseDropdownOption(option: BreadcrumbItem | undefined): void {
        if (option && !option.disabled) {
            if (this.dropdownParentId === COLLAPSED_ID) {
                this.selectedIndex = this.items.indexOf(option);
                this.onItemClick(option);
            } else {
                const parent = this.items.find(item => item.id === this.dropdownParentId);
                if (parent) this.onDropdownItemClick(parent, option);
            }
        }
        this.closeDropdown();
        this.markDirty();
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse || mouse.button !== 'left' || mouse.action !== 'press') return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        if (x < 0 || x >= this.size.width) return false;

        if (y === 0) {
            const entry = this.lastTrail.find(e => x >= e.x0 && x < e.x1);
            if (!entry) return false;
            if (entry.kind === 'more') {
                if (this.size.height < 2) return false;
                this.isDropdownOpen = true;
                this.dropdownParentId = COLLAPSED_ID;
                this.dropdownSelectedIndex = 0;
            } else {
                const item = this.items[entry.indices[0]];
                this.selectedIndex = entry.indices[0];
                if (!item.disabled) this.onItemClick(item);
            }
            this.markDirty();
            return true;
        }

        if (y === 1 && this.isDropdownOpen) {
            const options = this.dropdownOptions();
            const origin = this.dropdownOrigin();
            let cursor = origin;
            for (let i = 0; i < options.length; i++) {
                const w = AnsiUtils.visibleLength(options[i].label) + 2;
                if (x >= cursor && x < cursor + w) {
                    this.chooseDropdownOption(options[i]);
                    return true;
                }
                cursor += w + 1;
            }
        }

        return false;
    }

    private getSelectedItem(): BreadcrumbItem | null {
        return this.items[this.selectedIndex] ?? null;
    }

    protected onItemClick(item: BreadcrumbItem): void {
        // Override in subclasses for custom behavior
    }

    protected onDropdownItemClick(parent: BreadcrumbItem, item: BreadcrumbItem): void {
        // Override in subclasses for custom behavior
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

    // ----------------------------------------------------------------- layout

    private itemText(item: BreadcrumbItem): string {
        let text = '';
        if (this.config.showIcons && item.icon) text += item.icon + ' ';
        text += item.label;
        if (this.config.showDropdownArrow && item.dropdown && item.dropdown.length > 0) {
            text += this.theme.isUnicodeSupported() ? ' ▾' : ' v';
        }
        return text;
    }

    /** The separator; the default `›` falls back to `>` without Unicode. */
    private separatorGlyph(): string {
        const sep = this.config.separator;
        return sep === '›' && !this.theme.isUnicodeSupported() ? '>' : sep;
    }

    /** Order in which items are folded into `…`, per `collapseFrom`. */
    private collapseOrder(): number[] {
        const n = this.items.length;
        const order: number[] = [];
        switch (this.config.collapseFrom) {
            case 'start':
                for (let i = 0; i < n - 1; i++) order.push(i);
                break;
            case 'end':
                for (let i = n - 1; i > 0; i--) order.push(i);
                break;
            default: {
                const centre = (n - 1) / 2;
                for (let i = 1; i < n - 1; i++) order.push(i);
                // Closest to the centre first; on a tie fold the left one, keeping the trail near the current page
                order.sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre) || a - b);
            }
        }
        return order;
    }

    /**
     * Fit the trail into `available` cells: fold items into `…` (at most
     * `maxItems` entries), then shorten the longest labels with `…`.
     */
    private layoutTrail(available: number): TrailEntry[] {
        const n = this.items.length;
        if (n === 0 || available <= 0) return [];

        const sepWidth = AnsiUtils.visibleLength(this.separatorGlyph()) + 2;
        const texts = this.items.map(item => this.itemText(item));
        const hidden = new Set<number>();
        const keep = new Set<number>();
        if (this.state.focused) keep.add(this.selectedIndex);

        const build = (labels: string[]): Omit<TrailEntry, 'x0' | 'x1'>[] => {
            const entries: Omit<TrailEntry, 'x0' | 'x1'>[] = [];
            for (let i = 0; i < n; i++) {
                if (hidden.has(i)) {
                    const last = entries[entries.length - 1];
                    if (last && last.kind === 'more') last.indices.push(i);
                    else entries.push({ kind: 'more', indices: [i], text: '…' });
                } else {
                    entries.push({ kind: 'item', indices: [i], text: labels[i] });
                }
            }
            return entries;
        };
        const measure = (entries: { text: string }[]) =>
            entries.reduce((sum, e) => sum + AnsiUtils.visibleLength(e.text), 0) + Math.max(0, entries.length - 1) * sepWidth;

        let entries = build(texts);
        for (const index of this.collapseOrder()) {
            if (entries.length <= this.config.maxItems && measure(entries) <= available) break;
            if (keep.has(index)) continue;
            hidden.add(index);
            entries = build(texts);
        }

        // Still too wide: shorten the longest labels, one cell at a time
        let labels = [...texts];
        const shorten = () => {
            labels = [...texts];
            entries = build(labels);
            while (measure(entries) > available) {
                let widest = -1;
                let widestWidth = 2;
                for (const entry of entries) {
                    if (entry.kind !== 'item') continue;
                    const w = AnsiUtils.visibleLength(labels[entry.indices[0]]);
                    if (w > widestWidth) { widest = entry.indices[0]; widestWidth = w; }
                }
                if (widest === -1) break;
                labels[widest] = AnsiUtils.truncate(texts[widest], widestWidth - 1, '…');
                entries = build(labels);
            }
        };
        shorten();

        // Very narrow: keep only the current page (and the focused item) next to `…`
        if (measure(entries) > available) {
            const current = this.currentIndex();
            for (let i = 0; i < n; i++) {
                if (i !== current && !keep.has(i)) hidden.add(i);
            }
            shorten();
        }

        let x = 1;
        return entries.map(entry => {
            const w = AnsiUtils.visibleLength(entry.text);
            const placed = { ...entry, x0: x, x1: x + w };
            x += w + sepWidth;
            return placed;
        });
    }

    /** Column where the open dropdown starts: under its parent entry. */
    private dropdownOrigin(): number {
        const entry = this.dropdownParentId === COLLAPSED_ID
            ? this.lastTrail.find(e => e.kind === 'more')
            : this.lastTrail.find(e => e.kind === 'item' && this.items[e.indices[0]].id === this.dropdownParentId);
        return entry ? entry.x0 : 1;
    }

    // ----------------------------------------------------------------- render

    render(): string {
        const { width, height } = this.size;
        const lines: string[] = [];
        if (width > 0 && height > 0) {
            lines.push(this.renderBreadcrumb());
            if (this.isDropdownOpen && height >= 2) {
                lines.push(this.renderDropdown());
            }
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    private renderBreadcrumb(): string {
        const width = this.size.width;
        const trail = this.layoutTrail(width - 2);
        this.lastTrail = trail;

        const current = this.currentIndex();
        const separator = this.paint(` ${this.separatorGlyph()} `, { fg: 'muted' });
        const parts: string[] = [];

        for (const entry of trail) {
            if (entry.kind === 'more') {
                const open = this.isDropdownOpen && this.dropdownParentId === COLLAPSED_ID;
                parts.push(this.paint(entry.text, open ? { fg: 'primary', bold: true } : { fg: 'muted', bold: true }));
                continue;
            }
            const index = entry.indices[0];
            const item = this.items[index];
            const isFocused = this.state.focused && index === this.selectedIndex;

            let style: Style;
            if (isFocused) style = { fg: 'selectionText', bg: 'selection', bold: true };
            else if (item.disabled) style = { fg: 'textDisabled', dim: true };
            else if (index === current) style = { fg: 'textPrimary', bold: true };
            else style = { fg: 'link' };
            parts.push(this.paint(entry.text, style));
        }

        return ' ' + parts.join(separator);
    }

    private renderDropdown(): string {
        const options = this.dropdownOptions();
        const pieces = options.map((option, i) => {
            const text = ` ${option.label} `;
            if (i === this.dropdownSelectedIndex) return this.paint(text, { fg: 'selectionText', bg: 'selection', bold: true });
            if (option.disabled) return this.paint(text, { fg: 'textDisabled', dim: true });
            return this.paint(text, { fg: 'textSecondary' });
        });
        const origin = Math.min(this.dropdownOrigin(), Math.max(0, this.size.width - 1));
        const arrow = this.paint(this.theme.isUnicodeSupported() ? '└' : '`', { fg: 'muted' });
        const indent = origin > 0 ? ' '.repeat(origin - 1) + arrow : '';
        return indent + pieces.join(' ');
    }
}

function colorCode(color: number, background: boolean): string {
    if (color < 16) {
        return background ? AnsiUtils.setBackgroundColor(color) : AnsiUtils.setForegroundColor(color);
    }
    return background ? AnsiUtils.setBackgroundColor256(color) : AnsiUtils.setForegroundColor256(color);
}

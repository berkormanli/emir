import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ColorScheme, ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { getMouseEvent } from '../../input-manager';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

export interface StatusItem {
    id: string;
    text: string;
    icon?: string;
    position: 'left' | 'center' | 'right';
    color?: 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info' | 'textPrimary' | 'textSecondary';
    tooltip?: string;
    action?: () => void;
    /** Higher priority items are kept longer when the bar is too narrow. Default 0. */
    priority?: number;
}

export interface ProgressBarConfig {
    showPercentage?: boolean;
    showLabel?: boolean;
    label?: string;
    color?: 'primary' | 'success' | 'warning' | 'error';
}

export interface StatusBarConfig {
    sections?: StatusItem[][];
    showProgressBar?: boolean;
    progressBar?: ProgressBarConfig;
    clickable?: boolean;
    autoHide?: boolean;
    hideDelay?: number;
    items?: StatusItem[];
}

export type StatusBarOptions = StatusBarConfig;

interface Style {
    fg?: keyof ColorScheme | number;
    bg?: keyof ColorScheme | number;
    bold?: boolean;
    dim?: boolean;
}

/** Something drawn in the bar: a status item, or the inline progress bar. */
interface Entry {
    section: number;
    order: number;
    item: StatusItem | null;
    width: number;
    priority: number;
}

interface PlacedItem {
    item: StatusItem;
    x0: number;
    x1: number;
}

const SECTION_GAP = 2;
const INLINE_BAR_WIDTH = 10;
const INLINE_BAR_MIN = 5;

export class StatusBar extends BaseComponent {
    private sections: StatusItem[][] = [[], [], []];
    private config: Required<Omit<StatusBarConfig, 'items'>>;
    private theme: ThemeManager;
    private progress = 0;
    private isHovered = false;
    private hoveredItemId: string | null = null;
    private lastInteraction = Date.now();
    private lastPlaced: PlacedItem[] = [];

    constructor(id: string, options?: StatusBarOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: StatusBarConfig);
    constructor(
        id: string,
        optionsOrPosition?: StatusBarOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | StatusBarConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<StatusBarOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 80, height: 1 }
        );
        super(id, position, size);
        this.focusable = false;
        this.config = {
            sections: config.sections ?? [[], [], []],
            showProgressBar: config.showProgressBar ?? false,
            progressBar: {
                showPercentage: config.progressBar?.showPercentage ?? true,
                showLabel: config.progressBar?.showLabel ?? true,
                label: config.progressBar?.label ?? '',
                color: config.progressBar?.color ?? 'primary'
            },
            clickable: config.clickable ?? true,
            autoHide: config.autoHide ?? false,
            hideDelay: config.hideDelay ?? 3000
        };
        this.theme = ThemeManager.getInstance();
        if (config.sections) this.setSections(config.sections);
        if (config.items) {
            for (const item of config.items) this.addItem(item);
        }
    }

    /** Add (or replace, by id) an item. The section defaults to the item's `position`. */
    addItem(item: StatusItem, section?: 'left' | 'center' | 'right'): void {
        const where = section ?? item.position ?? 'left';
        const sectionIndex = where === 'left' ? 0 : where === 'center' ? 1 : 2;
        if (!this.sections[sectionIndex]) {
            this.sections[sectionIndex] = [];
        }

        const existingIndex = this.sections[sectionIndex].findIndex(i => i.id === item.id);
        if (existingIndex !== -1) {
            this.sections[sectionIndex][existingIndex] = item;
        } else {
            this.sections[sectionIndex].push(item);
        }

        this.lastInteraction = Date.now();
        this.markDirty();
    }

    removeItem(itemId: string): void {
        for (const section of this.sections) {
            const index = section.findIndex(item => item.id === itemId);
            if (index !== -1) {
                section.splice(index, 1);
                this.markDirty();
                return;
            }
        }
    }

    updateItem(itemId: string, updates: Partial<StatusItem>): void {
        for (const section of this.sections) {
            const item = section.find(i => i.id === itemId);
            if (item) {
                Object.assign(item, updates);
                this.lastInteraction = Date.now();
                this.markDirty();
                return;
            }
        }
    }

    setProgress(value: number): void {
        this.progress = Math.max(0, Math.min(100, value));
        this.lastInteraction = Date.now();
        this.markDirty();
    }

    getProgress(): number {
        return this.progress;
    }

    /** Replace all items: `[left, center, right]`. Items are drawn in the given order. */
    setSections(sections: StatusItem[][]): void {
        this.sections = [0, 1, 2].map(i => [...(sections[i] ?? [])]);
        this.lastInteraction = Date.now();
        this.markDirty();
    }

    getSections(): readonly StatusItem[][] {
        return this.sections;
    }

    handleInput(input: InputEvent): boolean {
        if (!this.config.clickable) return false;

        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        const placed = y === 0 ? this.lastPlaced.find(p => x >= p.x0 && x < p.x1) : undefined;

        if (!placed) {
            if (this.isHovered) {
                this.isHovered = false;
                this.hoveredItemId = null;
                this.markDirty();
            }
            return false;
        }

        if (mouse.action === 'press' && mouse.button === 'left') {
            this.isHovered = true;
            this.hoveredItemId = placed.item.id;
            this.markDirty();
            return true;
        }
        if (mouse.action === 'release' && this.isHovered) {
            const clicked = this.hoveredItemId === placed.item.id;
            this.isHovered = false;
            this.hoveredItemId = null;
            this.markDirty();
            if (clicked && placed.item.action) placed.item.action();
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

    private separator(): string {
        const color = this.theme.getCurrentTheme().borders.color;
        const glyph = this.theme.isUnicodeSupported() ? ' │ ' : ' | ';
        return color === undefined ? glyph : this.paint(glyph, { fg: color });
    }

    // ----------------------------------------------------------------- layout

    private itemPlain(item: StatusItem): string {
        return (item.icon ? item.icon + ' ' : '') + item.text;
    }

    private renderItem(item: StatusItem, maxWidth?: number): string {
        let text = this.itemPlain(item);
        if (maxWidth !== undefined) text = AnsiUtils.truncate(text, maxWidth, '…');
        if (this.hoveredItemId === item.id) return this.paint(text, { fg: 'selectionText', bg: 'hover' });
        if (item.color) return this.paint(text, { fg: item.color, bold: true });
        return this.paint(text, { fg: 'textSecondary' });
    }

    private progressText(): { label: string; percent: string } {
        const cfg = this.config.progressBar;
        return {
            label: cfg.showLabel && cfg.label ? cfg.label : '',
            percent: cfg.showPercentage ? `${Math.round(this.progress)}%` : ''
        };
    }

    /** Label, bar and percentage, joined by spaces, `barWidth` cells of bar. */
    private renderProgress(barWidth: number): string {
        const cfg = this.config.progressBar;
        const { label, percent } = this.progressText();
        const unicode = this.theme.isUnicodeSupported();
        const filled = Math.round((this.progress / 100) * barWidth);
        const bar = this.paint((unicode ? '█' : '#').repeat(filled), { fg: cfg.color ?? 'primary' }) +
            this.paint((unicode ? '░' : '-').repeat(barWidth - filled), { fg: 'muted' });
        const parts: string[] = [];
        if (label) parts.push(this.paint(label, { fg: 'textSecondary' }));
        parts.push(bar);
        if (percent) parts.push(this.paint(percent.padStart(4), { fg: 'textPrimary', bold: true }));
        return parts.join(' ');
    }

    private progressWidth(barWidth: number): number {
        const { label, percent } = this.progressText();
        return (label ? AnsiUtils.visibleLength(label) + 1 : 0) + barWidth + (percent ? 5 : 0);
    }

    private sectionWidth(entries: Entry[], section: number, centerLimit?: number): number {
        const list = entries.filter(e => e.section === section);
        if (list.length === 0) return 0;
        const sep = 3;
        const total = list.reduce((sum, e) => sum + e.width, 0) + (list.length - 1) * sep;
        return centerLimit !== undefined && section === 1 ? Math.min(total, centerLimit) : total;
    }

    // ----------------------------------------------------------------- render

    render(): string {
        const { width, height } = this.size;
        const lines: string[] = [];

        if (width > 0 && height > 0) {
            if (this.config.autoHide && Date.now() - this.lastInteraction > this.config.hideDelay) {
                this.lastPlaced = [];
                lines.push(this.paint(this.theme.getBorderChars().horizontal.repeat(width), { fg: 'muted' }));
            } else {
                const inlineProgress = this.config.showProgressBar && height === 1;
                lines.push(this.renderStatusLine(width, inlineProgress));
                if (this.config.showProgressBar && height >= 2) {
                    const barWidth = Math.max(1, width - 2 - this.progressWidth(0));
                    lines.push(' ' + this.renderProgress(barWidth));
                }
            }
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    private renderStatusLine(width: number, inlineProgress: boolean): string {
        const inner = Math.max(0, width - 2);
        let entries: Entry[] = [];
        let order = 0;
        let barWidth = INLINE_BAR_WIDTH;
        for (let s = 0; s < 3; s++) {
            if (s === 2 && inlineProgress) {
                entries.push({ section: 2, order: order++, item: null, width: this.progressWidth(INLINE_BAR_WIDTH), priority: 0 });
            }
            for (const item of this.sections[s] ?? []) {
                entries.push({ section: s, order: order++, item, width: AnsiUtils.visibleLength(this.itemPlain(item)), priority: item.priority ?? 0 });
            }
        }

        const gaps = (l: number, c: number, r: number) =>
            ([l, c, r].filter(w => w > 0).length - 1) * SECTION_GAP;
        let centerLimit: number | undefined;

        for (;;) {
            const l = this.sectionWidth(entries, 0);
            const c = this.sectionWidth(entries, 1);
            const r = this.sectionWidth(entries, 2);
            if (l + c + r + Math.max(0, gaps(l, c, r)) <= inner) break;

            // First shrink the inline progress bar, down to half its size
            const overflow = l + c + r + Math.max(0, gaps(l, c, r)) - inner;
            const progress = entries.find(e => e.item === null);
            if (progress && barWidth > INLINE_BAR_MIN) {
                const shrink = Math.min(overflow, barWidth - INLINE_BAR_MIN);
                barWidth -= shrink;
                progress.width -= shrink;
                continue;
            }

            // A long centre (e.g. a file path) is shortened before anything is dropped
            const centreRoom = inner - l - r - Math.max(0, gaps(l, 1, r));
            if (c > 0 && centreRoom >= Math.min(c, 8)) {
                centerLimit = centreRoom;
                break;
            }
            if (entries.length === 0) break;

            // Drop the lowest priority entry; on a tie, the one added last
            const victim = [...entries].sort((a, b) => a.priority - b.priority || b.order - a.order)[0];
            entries = entries.filter(e => e !== victim);
        }

        const l = this.sectionWidth(entries, 0);
        const c = this.sectionWidth(entries, 1, centerLimit);
        const r = this.sectionWidth(entries, 2);

        // Centre on the whole bar, nudged away from the sides when they are long
        const lo = l > 0 ? l + SECTION_GAP : 0;
        const hi = inner - r - (r > 0 ? SECTION_GAP : 0) - c;
        const centreStart = Math.max(lo, Math.min(hi, Math.floor((inner - c) / 2)));

        const placed: PlacedItem[] = [];
        const drawSection = (section: number, start: number, limit?: number): string => {
            const list = entries.filter(e => e.section === section);
            const parts: string[] = [];
            let x = start;
            let remaining = limit ?? Infinity;
            list.forEach((entry, i) => {
                if (remaining <= 0) return;
                if (i > 0) { parts.push(this.separator()); x += 3; remaining -= 3; }
                if (entry.item) {
                    const w = Math.min(entry.width, remaining);
                    parts.push(this.renderItem(entry.item, w));
                    placed.push({ item: entry.item, x0: 1 + x, x1: 1 + x + w });
                    x += w;
                    remaining -= w;
                } else {
                    parts.push(this.renderProgress(barWidth));
                    x += entry.width;
                    remaining -= entry.width;
                }
            });
            return parts.join('');
        };

        const left = drawSection(0, 0);
        const centre = drawSection(1, centreStart, c);
        const right = drawSection(2, inner - r);
        this.lastPlaced = placed;

        let line = ' ' + left;
        line = AnsiUtils.padEnd(line, 1 + centreStart) + centre;
        line = AnsiUtils.padEnd(line, 1 + inner - r) + right;
        return AnsiUtils.fit(line, width);
    }
}

function colorCode(color: number, background: boolean): string {
    if (color < 16) {
        return background ? AnsiUtils.setBackgroundColor(color) : AnsiUtils.setForegroundColor(color);
    }
    return background ? AnsiUtils.setBackgroundColor256(color) : AnsiUtils.setForegroundColor256(color);
}

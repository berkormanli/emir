import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size, Component } from '../../types';
import { ThemeManager, BORDER_CHARS } from '../../theme';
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

const ANSI_TOKEN = /\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/y;

/**
 * Cut visible columns [start, end) out of an ANSI-styled string. The style
 * active at `start` is carried over; a wide character split by a boundary
 * becomes a space.
 */
function sliceColumns(text: string, start: number, end: number): string {
    let out = '';
    let carried = '';
    let col = 0;
    let hasAnsi = false;
    let i = 0;
    while (i < text.length && col < end) {
        ANSI_TOKEN.lastIndex = i;
        const m = ANSI_TOKEN.exec(text);
        if (m) {
            hasAnsi = true;
            if (col < start) carried = m[0] === '\x1b[0m' ? '' : carried + m[0];
            else out += m[0];
            i += m[0].length;
            continue;
        }
        const cp = text.codePointAt(i)!;
        const ch = String.fromCodePoint(cp);
        const w = AnsiUtils.charWidth(cp);
        i += ch.length;
        if (col >= start && col + w <= end) out += ch;
        else if (col < start && col + w > start) out += ' '.repeat(Math.min(end, col + w) - start);
        else if (col >= start && col + w > end) out += ' '.repeat(end - col);
        col += w;
    }
    const result = AnsiUtils.padEnd(carried + out, end - start);
    return hasAnsi ? result + AnsiUtils.reset() : result;
}

interface Segment { x0: number; x1: number; text: string }

export interface DashboardWidget {
    id: string;
    component: Component;
    /** Grid column and row of the top-left cell. */
    x: number;
    y: number;
    /** Size in grid cells. */
    width: number;
    height: number;
    title?: string;
    /** Can be resized with Ctrl+= / Ctrl+- or by dragging a corner. Off unless set. */
    resizable?: boolean;
    /** Can be moved with Ctrl+arrows or by dragging. Off unless set. */
    movable?: boolean;
    collapsible?: boolean;
    minimized?: boolean;
}

export interface GridConfig {
    columns: number;
    rows: number;
    /** Fixed cell size in terminal cells. By default cells split the component size evenly. */
    cellWidth?: number;
    cellHeight?: number;
    /** While the grid has focus, mark grid intersections in empty space with faint dots. */
    showGrid?: boolean;
    snapToGrid?: boolean;
    allowOverlap?: boolean;
    /** Draw each widget in a box with its title in the top border. */
    showBorders?: boolean;
    backgroundColor?: string;
}

/**
 * A grid of widgets. Each widget covers a rectangle of grid cells; its
 * component is sized to the inside of that rectangle.
 *
 * Keys (when focused): arrows select the nearest widget in that direction,
 * Ctrl+arrows move the selected widget (if `movable`), Ctrl+= / Ctrl+- change
 * its width (if `resizable`),
 * Ctrl+M minimizes a collapsible widget, Delete removes it. Other keys go to
 * the selected widget's component.
 */
export class DashboardGrid extends BaseComponent {
    private widgets: Map<string, DashboardWidget> = new Map();
    private config: Required<GridConfig>;
    private fixedCellWidth: boolean;
    private fixedCellHeight: boolean;
    private theme: ThemeManager;
    private selectedWidget: string | null = null;
    private draggedWidget: string | null = null;
    private dragOffset = { x: 0, y: 0 };
    private resizingWidget: string | null = null;
    private resizeHandle = '';

    constructor(
        id: string,
        position: Position,
        size: Size,
        config: GridConfig
    ) {
        super(id, position, size);
        const columns = Math.max(1, Math.floor(config.columns) || 1);
        const rows = Math.max(1, Math.floor(config.rows) || 1);
        this.fixedCellWidth = config.cellWidth !== undefined && config.cellWidth > 0;
        this.fixedCellHeight = config.cellHeight !== undefined && config.cellHeight > 0;
        this.config = {
            columns,
            rows,
            cellWidth: this.fixedCellWidth ? config.cellWidth! : Math.floor(size.width / columns),
            cellHeight: this.fixedCellHeight ? config.cellHeight! : Math.floor(size.height / rows),
            showGrid: config.showGrid ?? true,
            snapToGrid: config.snapToGrid ?? true,
            allowOverlap: config.allowOverlap ?? false,
            showBorders: config.showBorders ?? true,
            backgroundColor: config.backgroundColor ?? 'background'
        };
        this.theme = ThemeManager.getInstance();
    }

    addWidget(widget: DashboardWidget): boolean {
        if (this.widgets.has(widget.id)) return false;

        if (!this.config.allowOverlap && this.hasOverlap(widget)) {
            return false;
        }

        this.widgets.set(widget.id, widget);
        this.layoutWidget(widget);
        this.markDirty();
        return true;
    }

    removeWidget(widgetId: string): boolean {
        const widget = this.widgets.get(widgetId);
        if (!widget) return false;

        widget.component.destroy?.();
        this.widgets.delete(widgetId);
        if (this.selectedWidget === widgetId) {
            this.selectedWidget = null;
        }
        this.markDirty();
        return true;
    }

    moveWidget(widgetId: string, x: number, y: number): boolean {
        const widget = this.widgets.get(widgetId);
        if (!widget || !widget.movable) return false;

        const oldX = widget.x;
        const oldY = widget.y;
        widget.x = Math.max(0, Math.min(this.config.columns - widget.width, x));
        widget.y = Math.max(0, Math.min(this.config.rows - widget.height, y));

        if (!this.config.allowOverlap && this.hasOverlap(widget)) {
            widget.x = oldX;
            widget.y = oldY;
            return false;
        }

        this.layoutWidget(widget);
        this.markDirty();
        return true;
    }

    resizeWidget(widgetId: string, width: number, height: number): boolean {
        const widget = this.widgets.get(widgetId);
        if (!widget || !widget.resizable) return false;

        const oldWidth = widget.width;
        const oldHeight = widget.height;
        widget.width = Math.max(1, Math.min(this.config.columns - widget.x, width));
        widget.height = Math.max(1, Math.min(this.config.rows - widget.y, height));

        if (!this.config.allowOverlap && this.hasOverlap(widget)) {
            widget.width = oldWidth;
            widget.height = oldHeight;
            return false;
        }

        this.layoutWidget(widget);
        this.markDirty();
        return true;
    }

    toggleWidgetCollapse(widgetId: string): boolean {
        const widget = this.widgets.get(widgetId);
        if (!widget || !widget.collapsible) return false;

        widget.minimized = !widget.minimized;
        this.layoutWidget(widget);
        this.markDirty();
        return true;
    }

    selectWidget(widgetId: string): void {
        if (!this.widgets.has(widgetId)) return;
        this.selectedWidget = widgetId;
        this.markDirty();
    }

    getWidget(widgetId: string): DashboardWidget | undefined {
        return this.widgets.get(widgetId);
    }

    getAllWidgets(): readonly DashboardWidget[] {
        return Array.from(this.widgets.values());
    }

    arrangeWidgets(): void {
        const widgetArray = Array.from(this.widgets.values());
        widgetArray.sort((a, b) => (a.y * this.config.columns + a.x) - (b.y * this.config.columns + b.x));

        let x = 0;
        let y = 0;
        let rowHeight = 0;

        for (const widget of widgetArray) {
            if (x + widget.width > this.config.columns) {
                x = 0;
                y += rowHeight;
                rowHeight = 0;
            }

            widget.x = x;
            widget.y = y;
            this.layoutWidget(widget);

            x += widget.width;
            rowHeight = Math.max(rowHeight, widget.height);
        }

        this.markDirty();
    }

    setSize(size: Size): void {
        super.setSize(size);
        if (!this.fixedCellWidth) this.config.cellWidth = Math.floor(size.width / this.config.columns);
        if (!this.fixedCellHeight) this.config.cellHeight = Math.floor(size.height / this.config.rows);
        for (const widget of this.widgets.values()) this.layoutWidget(widget);
    }

    setPosition(position: Position): void {
        super.setPosition(position);
        for (const widget of this.widgets.values()) this.layoutWidget(widget);
    }

    private hasOverlap(widget: DashboardWidget): boolean {
        for (const [id, other] of this.widgets) {
            if (id === widget.id) continue;

            if (widget.x < other.x + other.width &&
                widget.x + widget.width > other.x &&
                widget.y < other.y + other.height &&
                widget.y + widget.height > other.y) {
                return true;
            }
        }
        return false;
    }

    // ------------------------------------------------------------------
    // Geometry
    // ------------------------------------------------------------------

    /** Left edge (relative column) of grid column `i`; `i === columns` gives the right edge. */
    private colStart(i: number): number {
        const width = Math.max(0, this.size.width);
        const c = Math.max(0, Math.min(this.config.columns, i));
        const x = this.fixedCellWidth
            ? c * this.config.cellWidth
            : Math.floor((c * width) / this.config.columns);
        return Math.min(width, x);
    }

    /** Top edge (relative row) of grid row `j`; `j === rows` gives the bottom edge. */
    private rowStart(j: number): number {
        const height = Math.max(0, this.size.height);
        const r = Math.max(0, Math.min(this.config.rows, j));
        const y = this.fixedCellHeight
            ? r * this.config.cellHeight
            : Math.floor((r * height) / this.config.rows);
        return Math.min(height, y);
    }

    private colAt(x: number): number {
        for (let i = this.config.columns - 1; i >= 0; i--) if (x >= this.colStart(i)) return i;
        return 0;
    }

    private rowAt(y: number): number {
        for (let j = this.config.rows - 1; j >= 0; j--) if (y >= this.rowStart(j)) return j;
        return 0;
    }

    /** The widget's rectangle in cells, relative to the grid, clipped to the component. */
    private widgetRect(widget: DashboardWidget): { x: number; y: number; width: number; height: number } {
        const x0 = this.colStart(widget.x);
        const x1 = this.colStart(widget.x + widget.width);
        const y0 = this.rowStart(widget.y);
        const fullY1 = this.rowStart(widget.y + widget.height);
        const y1 = widget.minimized ? Math.min(fullY1, y0 + 1) : fullY1;
        return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
    }

    private hasBorder(rect: { width: number; height: number }): boolean {
        return this.config.showBorders && rect.width >= 3 && rect.height >= 3;
    }

    /** The rectangle given to the widget's component. */
    private contentRect(widget: DashboardWidget): { x: number; y: number; width: number; height: number } {
        const rect = this.widgetRect(widget);
        if (widget.minimized) return { x: rect.x, y: rect.y, width: rect.width, height: 0 };
        if (this.hasBorder(rect)) {
            return { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 };
        }
        // No border: the title, if any, takes the first row.
        const titleRows = widget.title && rect.height >= 2 ? 1 : 0;
        return { x: rect.x, y: rect.y + titleRows, width: rect.width, height: rect.height - titleRows };
    }

    private layoutWidget(widget: DashboardWidget): void {
        const rect = this.contentRect(widget);
        setChildPosition(widget.component, { x: this.position.x + rect.x, y: this.position.y + rect.y });
        setChildSize(widget.component, { width: Math.max(0, rect.width), height: Math.max(0, rect.height) });
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        if (input.type === 'key') {
            return this.handleKeyInput(input);
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = input.mouse;
        if (!mouse) return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        const inside = x >= 0 && y >= 0 && x < this.size.width && y < this.size.height;
        const cellX = this.colAt(Math.max(0, x));
        const cellY = this.rowAt(Math.max(0, y));

        if (mouse.action === 'press' && mouse.button === 'left') {
            if (!inside) return false;
            const clickedWidget = this.getWidgetAtPosition(x, y);
            const handle = this.getResizeHandle(clickedWidget, x, y);
            if (clickedWidget && handle) {
                this.resizingWidget = clickedWidget.id;
                this.resizeHandle = handle;
                this.selectWidget(clickedWidget.id);
                return true;
            }
            if (clickedWidget) {
                if (clickedWidget.movable) {
                    this.draggedWidget = clickedWidget.id;
                    this.dragOffset = { x: cellX - clickedWidget.x, y: cellY - clickedWidget.y };
                }
                this.selectWidget(clickedWidget.id);
                const content = this.contentRect(clickedWidget);
                if (x >= content.x && x < content.x + content.width && y >= content.y && y < content.y + content.height) {
                    clickedWidget.component.handleInput(input);
                }
                return true;
            }
            if (this.selectedWidget) {
                this.selectedWidget = null;
                this.markDirty();
            }
            return true;
        }

        if (mouse.action === 'release') {
            if (this.draggedWidget || this.resizingWidget) {
                this.draggedWidget = null;
                this.resizingWidget = null;
                this.resizeHandle = '';
                return true;
            }
            return false;
        }

        if (mouse.action === 'drag' || mouse.action === 'move') {
            if (this.draggedWidget) {
                this.moveWidget(this.draggedWidget, cellX - this.dragOffset.x, cellY - this.dragOffset.y);
                return true;
            }
            if (this.resizingWidget) {
                const widget = this.widgets.get(this.resizingWidget);
                if (widget) this.handleResize(widget, cellX, cellY);
                return true;
            }
        }

        if (inside) {
            const widget = this.getWidgetAtPosition(x, y);
            if (widget) return widget.component.handleInput(input);
        }
        return false;
    }

    private handleKeyInput(input: InputEvent): boolean {
        const key = input.key ?? '';
        const widget = this.selectedWidget ? this.widgets.get(this.selectedWidget) : undefined;
        const direction = this.arrowDirection(key);

        if (widget && input.ctrl) {
            if (direction && widget.movable) {
                this.moveWidget(widget.id, widget.x + direction.dx, widget.y + direction.dy);
                return true;
            }
            switch (key) {
                case '+':
                case '=':
                    if (!widget.resizable) break;
                    this.resizeWidget(widget.id, widget.width + 1, widget.height);
                    return true;
                case '-':
                    if (!widget.resizable) break;
                    this.resizeWidget(widget.id, widget.width - 1, widget.height);
                    return true;
                case 'm':
                    if (!widget.collapsible) return false;
                    this.toggleWidgetCollapse(widget.id);
                    return true;
            }
        }

        if (widget && key === 'delete' && !input.ctrl && !input.alt) {
            this.removeWidget(widget.id);
            return true;
        }

        if (widget && widget.component.handleInput(input)) {
            return true;
        }

        if (direction && !input.ctrl && !input.alt) {
            return this.moveSelection(direction.dx, direction.dy);
        }

        return false;
    }

    private arrowDirection(key: string): { dx: number; dy: number } | null {
        switch (key) {
            case 'left': case 'arrowleft': return { dx: -1, dy: 0 };
            case 'right': case 'arrowright': return { dx: 1, dy: 0 };
            case 'up': case 'arrowup': return { dx: 0, dy: -1 };
            case 'down': case 'arrowdown': return { dx: 0, dy: 1 };
        }
        return null;
    }

    /** Select the nearest widget in a direction; with nothing selected, select the first. */
    private moveSelection(dx: number, dy: number): boolean {
        const all = Array.from(this.widgets.values());
        if (all.length === 0) return false;
        const current = this.selectedWidget ? this.widgets.get(this.selectedWidget) : undefined;
        if (!current) {
            all.sort((a, b) => a.y - b.y || a.x - b.x);
            this.selectWidget(all[0].id);
            return true;
        }

        const cx = current.x + current.width / 2;
        const cy = current.y + current.height / 2;
        let best: DashboardWidget | undefined;
        let bestScore = Infinity;
        for (const w of all) {
            if (w.id === current.id) continue;
            const wx = w.x + w.width / 2;
            const wy = w.y + w.height / 2;
            const along = dx !== 0 ? (wx - cx) * dx : (wy - cy) * dy;
            if (along <= 0) continue;
            const across = dx !== 0 ? Math.abs(wy - cy) : Math.abs(wx - cx);
            const score = along + across * 2;
            if (score < bestScore) { bestScore = score; best = w; }
        }
        if (!best) return false;
        this.selectWidget(best.id);
        return true;
    }

    private getWidgetAtPosition(x: number, y: number): DashboardWidget | undefined {
        let found: DashboardWidget | undefined;
        for (const widget of this.widgets.values()) {
            const r = this.widgetRect(widget);
            if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) {
                found = widget; // later widgets are drawn on top
            }
        }
        return found;
    }

    /** Resize handles are the widget's bottom-right, bottom-left and top-right corners. */
    private getResizeHandle(widget: DashboardWidget | undefined, x: number, y: number): string {
        if (!widget || !widget.resizable || widget.minimized) return '';
        const r = this.widgetRect(widget);
        if (r.width < 2 || r.height < 2) return '';
        const right = r.x + r.width - 1;
        const bottom = r.y + r.height - 1;
        if (y === bottom && x === right) return 'se';
        if (y === bottom && x === r.x) return 'sw';
        if (y === r.y && x === right) return 'ne';
        return '';
    }

    private handleResize(widget: DashboardWidget, cellX: number, cellY: number): void {
        switch (this.resizeHandle) {
            case 'se':
                this.resizeWidget(widget.id, cellX - widget.x + 1, cellY - widget.y + 1);
                break;
            case 'sw': {
                const right = widget.x + widget.width;
                const newX = Math.min(cellX, right - 1);
                if (newX === widget.x) return;
                const oldX = widget.x;
                const oldWidth = widget.width;
                widget.x = newX;
                widget.width = right - newX;
                if (widget.x < 0 || (!this.config.allowOverlap && this.hasOverlap(widget))) {
                    widget.x = oldX;
                    widget.width = oldWidth;
                    return;
                }
                this.layoutWidget(widget);
                this.markDirty();
                break;
            }
            case 'ne': {
                const bottom = widget.y + widget.height;
                const newY = Math.min(cellY, bottom - 1);
                if (newY === widget.y) return;
                const oldY = widget.y;
                const oldHeight = widget.height;
                widget.y = newY;
                widget.height = bottom - newY;
                if (widget.y < 0 || (!this.config.allowOverlap && this.hasOverlap(widget))) {
                    widget.y = oldY;
                    widget.height = oldHeight;
                    return;
                }
                this.layoutWidget(widget);
                this.markDirty();
                break;
            }
        }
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

        const rows: Segment[][] = Array.from({ length: height }, () => []);

        for (const widget of this.widgets.values()) {
            this.layoutWidget(widget);
            const rect = this.widgetRect(widget);
            if (rect.width <= 0 || rect.height <= 0) continue;
            const block = this.renderWidget(widget, rect.width, rect.height);
            block.forEach((line, i) => {
                const y = rect.y + i;
                if (y >= 0 && y < height) this.paint(rows[y], rect.x, rect.x + rect.width, line);
            });
        }

        const lines = rows.map((segments, y) => this.composeRow(segments, y, width));
        this.markClean();
        return fitFrame(lines, width, height);
    }

    /** Paint `text` over columns [x0, x1) of a row, cutting whatever was there. */
    private paint(row: Segment[], x0: number, x1: number, text: string): void {
        const kept: Segment[] = [];
        for (const seg of row) {
            if (seg.x1 <= x0 || seg.x0 >= x1) { kept.push(seg); continue; }
            if (seg.x0 < x0) kept.push({ x0: seg.x0, x1: x0, text: sliceColumns(seg.text, 0, x0 - seg.x0) });
            if (seg.x1 > x1) kept.push({ x0: x1, x1: seg.x1, text: sliceColumns(seg.text, x1 - seg.x0, seg.x1 - seg.x0) });
        }
        kept.push({ x0, x1, text });
        row.length = 0;
        row.push(...kept.sort((a, b) => a.x0 - b.x0));
    }

    private composeRow(segments: Segment[], y: number, width: number): string {
        let line = '';
        let x = 0;
        for (const seg of segments) {
            if (seg.x0 > x) line += this.background(y, x, seg.x0);
            line += seg.text;
            x = seg.x1;
        }
        if (x < width) line += this.background(y, x, width);
        return line;
    }

    /**
     * Empty grid space: blank. With `showGrid`, faint dots mark the grid
     * intersections while the grid has focus (when widgets can be moved).
     */
    private background(y: number, from: number, to: number): string {
        if (!this.config.showGrid || !this.state.focused) return ' '.repeat(to - from);
        let isGridRow = false;
        for (let j = 0; j < this.config.rows; j++) if (this.rowStart(j) === y) { isGridRow = true; break; }
        if (!isGridRow) return ' '.repeat(to - from);

        const dot = this.theme.isUnicodeSupported() ? '·' : '.';
        const marks = new Set<number>();
        for (let i = 0; i < this.config.columns; i++) marks.add(this.colStart(i));
        let out = '';
        let run = '';
        for (let x = from; x < to; x++) {
            if (marks.has(x)) {
                out += run;
                run = '';
                out += this.theme.applyColor(dot, 'muted');
            } else {
                run += ' ';
            }
        }
        return out + run;
    }

    /** Render one widget into exactly `w` x `h` cells. */
    private renderWidget(widget: DashboardWidget, w: number, h: number): string[] {
        const selected = this.selectedWidget === widget.id;
        const unicode = this.theme.isUnicodeSupported();

        if (widget.minimized) {
            const arrow = unicode ? '▸' : '>';
            const label = ' ' + arrow + ' ' + (widget.title ?? widget.id) + ' ';
            const text = AnsiUtils.truncate(label, w, '…');
            const fill = (unicode ? '─' : '-').repeat(Math.max(0, w - AnsiUtils.visibleLength(text)));
            return [this.styleTitle(text, selected) + this.styleBorder(fill, selected)];
        }

        const rect = { width: w, height: h };
        const content = this.contentRect(widget);
        const body = content.width > 0 && content.height > 0
            ? fitFrame(widget.component.render().split('\n'), content.width, content.height).split('\n')
            : [];

        if (!this.hasBorder(rect)) {
            const lines: string[] = [];
            if (content.y > this.widgetRect(widget).y) {
                lines.push(AnsiUtils.fit(this.styleTitle(AnsiUtils.truncate(widget.title ?? '', w, '…'), selected), w));
            }
            lines.push(...body);
            return fitFrame(lines, w, h).split('\n');
        }

        // The selected widget gets a heavier frame, so it stands out without color too.
        const chars = selected && unicode ? BORDER_CHARS.thick : this.theme.getBorderChars();
        const inner = w - 2;
        let top: string;
        const title = widget.title ? AnsiUtils.truncate(widget.title, Math.max(0, inner - 3), '…') : '';
        if (title && inner >= 4) {
            const titleWidth = AnsiUtils.visibleLength(title);
            top = this.styleBorder(chars.topLeft + chars.horizontal, selected) +
                this.styleTitle(' ' + title + ' ', selected) +
                this.styleBorder(chars.horizontal.repeat(Math.max(0, inner - titleWidth - 3)) + chars.topRight, selected);
        } else {
            top = this.styleBorder(chars.topLeft + chars.horizontal.repeat(inner) + chars.topRight, selected);
        }

        const lines = [top];
        const side = this.styleBorder(chars.vertical, selected);
        for (let i = 0; i < h - 2; i++) {
            lines.push(side + AnsiUtils.fit(body[i] ?? '', inner) + side);
        }
        lines.push(this.styleBorder(chars.bottomLeft + chars.horizontal.repeat(inner) + chars.bottomRight, selected));
        return lines;
    }

    private styleBorder(text: string, selected: boolean): string {
        if (!text) return '';
        return selected ? this.theme.applyColor(text, 'focus') : this.theme.applyColor(text, 'border');
    }

    private styleTitle(text: string, selected: boolean): string {
        if (!text) return '';
        if (this.theme.getColorCapabilities() === 0) return AnsiUtils.bold() + text + AnsiUtils.reset();
        return AnsiUtils.bold() + this.theme.applyColor(text, selected ? 'focus' : 'textPrimary');
    }

    destroy(): void {
        for (const widget of this.widgets.values()) {
            widget.component.destroy?.();
        }
        super.destroy();
    }
}

import { Box, type BoxOptions } from './box';
import { BaseComponent } from './base-component';
import type { Position, Size, InputEvent, MouseEvent } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';
import { LayoutUtils } from './layout-utils';

/**
 * Window state
 */
export type WindowState = 'normal' | 'minimized' | 'maximized' | 'closed';

/**
 * Window options
 */
export interface WindowOptions extends BoxOptions {
    /** Title shown in the top border. Defaults to an empty string. */
    title?: string;
    closable?: boolean;
    minimizable?: boolean;
    maximizable?: boolean;
    resizable?: boolean;
    /** Whether the window can be dragged by its title bar. */
    draggable?: boolean;
    /** Alias for `draggable`. */
    movable?: boolean;
    modal?: boolean;
    alwaysOnTop?: boolean;
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    onClose?: () => void;
    onMinimize?: () => void;
    onMaximize?: () => void;
    onRestore?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
    onMove?: (position: Position) => void;
    onResize?: (size: Size) => void;
}

/**
 * Rectangle used when maximizing a window.
 */
export interface WindowBounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Default window size when none is given. */
const DEFAULT_WINDOW_SIZE: Size = { width: 40, height: 10 };

/** Area a maximized window fills when no bounds are supplied. */
const DEFAULT_MAXIMIZE_BOUNDS: WindowBounds = { x: 0, y: 0, width: 80, height: 24 };

// ---------------------------------------------------------------------------
// ANSI-aware line compositing
// ---------------------------------------------------------------------------

interface Cell {
    ch: string;
    style: string;
}

const RESET = '\x1b[0m';

/**
 * Split a line into terminal cells, remembering the active SGR style of each
 * cell. Wide characters occupy two cells (the second is an empty placeholder).
 */
function parseCells(line: string): Cell[] {
    const cells: Cell[] = [];
    const pattern = new RegExp(AnsiUtils.ANSI_PATTERN.source, 'y');
    let style = '';
    let i = 0;

    while (i < line.length) {
        pattern.lastIndex = i;
        const match = pattern.exec(line);
        if (match) {
            const seq = match[0];
            if (seq.endsWith('m') && seq.startsWith('\x1b[')) {
                style = seq === RESET || seq === '\x1b[m' ? '' : style + seq;
            }
            i += seq.length;
            continue;
        }

        const codePoint = line.codePointAt(i)!;
        const ch = String.fromCodePoint(codePoint);
        i += ch.length;
        const width = AnsiUtils.charWidth(codePoint);

        if (width === 0) {
            if (cells.length > 0) cells[cells.length - 1].ch += ch;
            continue;
        }
        cells.push({ ch, style });
        if (width === 2) cells.push({ ch: '', style });
    }

    return cells;
}

/**
 * Join cells back into a string, emitting style changes only where needed.
 */
function cellsToString(cells: Cell[]): string {
    let out = '';
    let current = '';
    for (const cell of cells) {
        if (cell.style !== current) {
            out += (current ? RESET : '') + cell.style;
            current = cell.style;
        }
        out += cell.ch;
    }
    if (current) out += RESET;
    return out;
}

/**
 * Draw `overlay` lines on top of `base` lines at column `x`, row `y`.
 * Both may contain ANSI styling; styles are preserved on both sides of the
 * overlay. Base lines are extended with spaces when the overlay reaches past
 * their end. Negative coordinates clip the overlay.
 *
 * @returns a new array of lines; `base` is not modified.
 */
export function overlayLines(base: string[], overlay: string[], x: number, y: number, maxWidth?: number): string[] {
    const result = [...base];

    overlay.forEach((overlayLine, row) => {
        const targetRow = y + row;
        if (targetRow < 0 || targetRow >= result.length) return;

        const baseCells = parseCells(result[targetRow]);
        const overCells = parseCells(overlayLine);

        for (let col = 0; col < overCells.length; col++) {
            const targetCol = x + col;
            if (targetCol < 0) continue;
            if (maxWidth !== undefined && targetCol >= maxWidth) break;
            while (baseCells.length <= targetCol) baseCells.push({ ch: ' ', style: '' });
            baseCells[targetCol] = overCells[col];
        }

        result[targetRow] = cellsToString(baseCells);
    });

    return result;
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

interface WindowControl {
    kind: 'minimize' | 'maximize' | 'close';
    glyph: string;
}

/**
 * Window component - a bordered, movable, resizable container with a title
 * bar and minimize / maximize / close controls.
 *
 * Layout of the top border (for a 40-column window with all controls):
 * `┌─ Title ───────────────────── _ □ × ┐`
 * Controls sit two cells apart, ending two cells before the right corner.
 */
export class Window extends Box {
    protected windowOptions: WindowOptions;
    protected windowState: WindowState;
    protected zIndex: number;
    protected isDragging: boolean;
    protected isResizing: boolean;
    protected dragStart: Position | null;
    protected originalPosition: Position;
    protected originalSize: Size;
    protected savedPosition: Position | null;
    protected savedSize: Size | null;
    private preferredSize: boolean;

    /**
     * @param id unique component id
     * @param options window options
     * @param size initial size (defaults to 40x10)
     * @param position initial position (defaults to 0,0)
     */
    constructor(
        id: string,
        options: WindowOptions = {},
        size?: Size,
        position?: Position
    ) {
        // The title lives in the top border, so the Box must not reserve a title row
        const boxOptions: BoxOptions = {
            ...options,
            title: undefined,
            border: true,
            borderStyle: options.borderStyle || 'single'
        };

        super(id, boxOptions, position ? { ...position } : { x: 0, y: 0 }, size ? { ...size } : { ...DEFAULT_WINDOW_SIZE });

        const draggable = options.draggable ?? options.movable ?? true;

        this.windowOptions = {
            title: '',
            closable: true,
            minimizable: true,
            maximizable: true,
            resizable: true,
            modal: false,
            alwaysOnTop: false,
            minWidth: 20,
            minHeight: 5,
            ...options,
            draggable,
            movable: draggable
        };

        this.preferredSize = size !== undefined;
        this.windowState = 'normal';
        this.zIndex = 0;
        this.isDragging = false;
        this.isResizing = false;
        this.dragStart = null;
        this.originalPosition = { ...this.position };
        this.originalSize = { ...this.size };
        this.savedPosition = null;
        this.savedSize = null;
    }

    /**
     * Get the window title.
     */
    getTitle(): string {
        return this.windowOptions.title ?? '';
    }

    /**
     * Change the window title.
     */
    setTitle(title: string): void {
        this.windowOptions.title = title;
        this.markDirty();
    }

    /**
     * Whether a size was passed to the constructor. Window managers use their
     * default size for windows without one.
     */
    hasPreferredSize(): boolean {
        return this.preferredSize;
    }

    /**
     * Get the window state.
     */
    getState(): WindowState {
        return this.windowState;
    }

    /**
     * Change the window state by minimizing, maximizing, restoring or closing.
     * The change is ignored when the window does not allow it.
     */
    setState(state: WindowState): void {
        switch (state) {
            case 'minimized':
                this.minimize();
                break;
            case 'maximized':
                this.maximize();
                break;
            case 'normal':
                this.restore();
                break;
            case 'closed':
                this.close();
                break;
        }
    }

    /**
     * Alias of `getState()`.
     */
    getWindowState(): WindowState {
        return this.getState();
    }

    /**
     * Alias of `setState()`.
     */
    setWindowState(state: WindowState): void {
        this.setState(state);
    }

    /**
     * Close the window (only if it is closable).
     */
    close(): void {
        if (!this.windowOptions.closable || this.windowState === 'closed') return;
        this.stopInteraction();
        this.windowState = 'closed';
        this.setVisible(false);
        this.blur();
        this.windowOptions.onClose?.();
    }

    /**
     * Minimize the window (only if it is minimizable). The current position and
     * size are restored by `restore()`.
     */
    minimize(): void {
        if (!this.windowOptions.minimizable || this.windowState === 'minimized' || this.windowState === 'closed') return;
        this.stopInteraction();
        if (this.windowState === 'normal') {
            this.savedPosition = { ...this.position };
            this.savedSize = { ...this.size };
        }
        this.windowState = 'minimized';
        this.setVisible(false);
        this.windowOptions.onMinimize?.();
    }

    /**
     * Maximize the window (only if it is maximizable) to fill `bounds`,
     * defaulting to an 80x24 screen.
     */
    maximize(bounds?: WindowBounds): void {
        if (!this.windowOptions.maximizable || this.windowState === 'maximized' || this.windowState === 'closed') return;
        this.stopInteraction();
        if (this.windowState === 'normal') {
            this.savedPosition = { ...this.position };
            this.savedSize = { ...this.size };
        }
        const area = bounds ?? DEFAULT_MAXIMIZE_BOUNDS;
        this.windowState = 'maximized';
        this.setVisible(true);
        this.setPosition({ x: area.x, y: area.y });
        this.setSize({ width: area.width, height: area.height });
        this.windowOptions.onMaximize?.();
    }

    /**
     * Restore a minimized or maximized window to its previous position and size.
     */
    restore(): void {
        if (this.windowState !== 'minimized' && this.windowState !== 'maximized') return;
        if (this.savedPosition) this.setPosition({ ...this.savedPosition });
        if (this.savedSize) this.setSize({ ...this.savedSize });
        this.savedPosition = null;
        this.savedSize = null;
        this.windowState = 'normal';
        this.setVisible(true);
        this.windowOptions.onRestore?.();
    }

    /**
     * Get z-index
     */
    getZIndex(): number {
        return this.zIndex;
    }

    /**
     * Set z-index
     */
    setZIndex(zIndex: number): void {
        this.zIndex = zIndex;
        this.markDirty();
    }

    /**
     * Focus or blur the window.
     */
    setFocused(focused: boolean): void {
        if (focused) {
            this.focus();
        } else {
            this.blur();
        }
    }

    /**
     * Position at which `render()` output should be drawn on screen.
     */
    getRenderPosition(): Position {
        return { ...this.position };
    }

    /**
     * Check if window is modal
     */
    isModal(): boolean {
        return this.windowOptions.modal || false;
    }

    /**
     * Check if window is always on top
     */
    isAlwaysOnTop(): boolean {
        return this.windowOptions.alwaysOnTop || false;
    }

    // -- Dragging and resizing ---------------------------------------------

    private stopInteraction(): void {
        this.isDragging = false;
        this.isResizing = false;
        this.dragStart = null;
    }

    protected startDragging(mousePos: Position): void {
        if (this.windowOptions.draggable && this.windowState === 'normal') {
            this.isDragging = true;
            this.dragStart = mousePos;
            this.originalPosition = { ...this.position };
        }
    }

    protected stopDragging(): void {
        if (this.isDragging) {
            this.isDragging = false;
            this.dragStart = null;
            this.windowOptions.onMove?.(this.getPosition());
        }
    }

    protected updateDragPosition(mousePos: Position): void {
        if (this.isDragging && this.dragStart) {
            this.setPosition({
                x: this.originalPosition.x + (mousePos.x - this.dragStart.x),
                y: this.originalPosition.y + (mousePos.y - this.dragStart.y)
            });
        }
    }

    protected startResizing(mousePos: Position): void {
        if (this.windowOptions.resizable && this.windowState === 'normal') {
            this.isResizing = true;
            this.dragStart = mousePos;
            this.originalSize = { ...this.size };
        }
    }

    protected stopResizing(): void {
        if (this.isResizing) {
            this.isResizing = false;
            this.dragStart = null;
            this.windowOptions.onResize?.(this.getSize());
        }
    }

    protected updateResize(mousePos: Position): void {
        if (!this.isResizing || !this.dragStart) return;

        let width = this.originalSize.width + (mousePos.x - this.dragStart.x);
        let height = this.originalSize.height + (mousePos.y - this.dragStart.y);

        const { minWidth, maxWidth, minHeight, maxHeight } = this.windowOptions;
        if (minWidth) width = Math.max(width, minWidth);
        if (maxWidth) width = Math.min(width, maxWidth);
        if (minHeight) height = Math.max(height, minHeight);
        if (maxHeight) height = Math.min(height, maxHeight);

        this.setSize({ width: Math.max(2, width), height: Math.max(2, height) });
    }

    // -- Hit testing ---------------------------------------------------------

    /**
     * Enabled title-bar controls, left to right.
     */
    protected getControls(): WindowControl[] {
        const controls: WindowControl[] = [];
        if (this.windowOptions.minimizable) controls.push({ kind: 'minimize', glyph: '_' });
        if (this.windowOptions.maximizable) {
            controls.push({ kind: 'maximize', glyph: this.windowState === 'maximized' ? '◫' : '□' });
        }
        if (this.windowOptions.closable) controls.push({ kind: 'close', glyph: '×' });
        return controls;
    }

    /**
     * Column (relative to the window) of the first control.
     */
    private controlsStart(count: number): number {
        return this.size.width - 1 - 2 * count;
    }

    /**
     * Which control, if any, is at the given absolute position.
     */
    protected controlAt(x: number, y: number): WindowControl['kind'] | null {
        const relX = x - this.position.x;
        const relY = y - this.position.y;
        if (relY !== 0) return null;

        const controls = this.getControls();
        const start = this.controlsStart(controls.length);
        if (start < 2) return null;

        for (let i = 0; i < controls.length; i++) {
            const col = start + 2 * i;
            if (relX === col || relX === col + 1) return controls[i].kind;
        }
        return null;
    }

    protected isInTitleBar(x: number, y: number): boolean {
        const relX = x - this.position.x;
        const relY = y - this.position.y;
        return relY === 0 && relX >= 0 && relX < this.size.width;
    }

    protected isInResizeHandle(x: number, y: number): boolean {
        const relX = x - this.position.x;
        const relY = y - this.position.y;
        return relY === this.size.height - 1 && relX >= this.size.width - 2 && relX < this.size.width;
    }

    protected isInCloseButton(x: number, y: number): boolean {
        return this.controlAt(x, y) === 'close';
    }

    protected isInMinimizeButton(x: number, y: number): boolean {
        return this.controlAt(x, y) === 'minimize';
    }

    protected isInMaximizeButton(x: number, y: number): boolean {
        return this.controlAt(x, y) === 'maximize';
    }

    // -- Input ---------------------------------------------------------------

    /**
     * Handle mouse events: window controls, title-bar dragging and
     * bottom-right resizing. Returns `true` for any event inside the window.
     */
    protected handleMouse(mouse: MouseEvent, input: InputEvent): boolean {
        const { x, y } = mouse;

        // An ongoing drag/resize receives all motion until the button goes up
        if (this.isDragging || this.isResizing) {
            if (mouse.action === 'move' || mouse.action === 'drag') {
                if (this.isDragging) this.updateDragPosition({ x, y });
                else this.updateResize({ x, y });
                return true;
            }
            if (mouse.action === 'press' || mouse.action === 'release') {
                if (this.isDragging) {
                    this.updateDragPosition({ x, y });
                    this.stopDragging();
                } else {
                    this.updateResize({ x, y });
                    this.stopResizing();
                }
                return true;
            }
        }

        if (!this.containsPoint(x, y)) return false;

        if (mouse.action === 'press' && mouse.button === 'left') {
            const control = this.controlAt(x, y);
            if (control === 'close') {
                this.close();
                return true;
            }
            if (control === 'minimize') {
                this.minimize();
                return true;
            }
            if (control === 'maximize') {
                if (this.windowState === 'maximized') this.restore();
                else this.maximize();
                return true;
            }
            if (this.windowOptions.resizable && this.windowState === 'normal' && this.isInResizeHandle(x, y)) {
                this.startResizing({ x, y });
                return true;
            }
            if (this.isInTitleBar(x, y)) {
                this.startDragging({ x, y });
                return true;
            }
        }

        // Inside the window: let children react, but consume the event either way
        super.handleInput(input);
        return true;
    }

    /**
     * Handle input events. Keyboard shortcuts: Alt+F4 closes, Alt+F9
     * minimizes, Alt+F10 toggles maximize. Other keys go to the focused child.
     */
    handleInput(input: InputEvent): boolean {
        if (this.windowState === 'closed' || this.windowState === 'minimized') {
            return false;
        }

        const mouse = getMouseEvent(input);
        if (mouse) {
            return this.handleMouse(mouse, input);
        }

        if (input.type === 'key' && input.alt) {
            switch (input.key) {
                case 'f4':
                    if (this.windowOptions.closable) {
                        this.close();
                        return true;
                    }
                    break;
                case 'f9':
                    if (this.windowOptions.minimizable) {
                        this.minimize();
                        return true;
                    }
                    break;
                case 'f10':
                    if (this.windowOptions.maximizable) {
                        if (this.windowState === 'maximized') this.restore();
                        else this.maximize();
                        return true;
                    }
                    break;
            }
        }

        return super.handleInput(input);
    }

    // -- Rendering -----------------------------------------------------------

    /**
     * Render the content area. Subclasses override this to draw their own
     * content; the default composites visible children at their positions.
     *
     * @param width inner width (window width minus borders)
     * @param height inner height (window height minus borders)
     */
    protected renderContent(width: number, height: number): string[] {
        let canvas: string[] = Array.from({ length: height }, () => ' '.repeat(width));

        // Text set with setContent()/options.content, inside the padding
        if (this.options.content) {
            const padding = LayoutUtils.parseSpacing(this.options.padding || 0);
            const textWidth = Math.max(0, width - padding.left! - padding.right!);
            const text = this.getContentLines().map((line) => AnsiUtils.truncate(line, textWidth));
            canvas = overlayLines(canvas, text, padding.left!, padding.top! - this.scrollOffset.y, width);
        }

        for (const child of this.children) {
            if (typeof child.isVisible === 'function' && !child.isVisible()) continue;
            const content = child.render();
            if (!content) continue;
            const pos = child.getPosition();
            // Child positions include the border offset; convert to content coordinates
            const cx = Math.max(0, pos.x - 1) - this.scrollOffset.x;
            const cy = Math.max(0, pos.y - 1) - this.scrollOffset.y;
            canvas = overlayLines(canvas, content.split('\n'), cx, cy, width);
        }

        return canvas;
    }

    /**
     * Render the window: bordered frame, title, controls and content.
     */
    render(): string {
        if (this.windowState === 'closed' || this.windowState === 'minimized' || !this.visible) {
            return '';
        }

        const width = this.size.width;
        const height = this.size.height;
        if (width < 2 || height < 2) return '';

        const b = this.themeManager.getBorderChars();
        const border = (s: string) => (s ? this.themeManager.applyBorderColor(s) : '');
        const lines: string[] = [];

        // Top border: corner, title, filler, controls, corner
        const controls = this.getControls();
        const start = controls.length > 0 ? this.controlsStart(controls.length) : width - 1;
        const showControls = controls.length > 0 && start >= 2;
        const titleArea = (showControls ? start - 1 : width - 1) - 1; // cells between left corner and controls
        let top = border(b.topLeft);
        let used = 0;

        const title = this.getTitle();
        if (title && titleArea >= 4) {
            const titleText = AnsiUtils.truncate(` ${title} `, titleArea - 1, '… ');
            top += border(b.horizontal);
            top += this.themeManager.applyTypography(titleText, 'heading');
            used = 1 + AnsiUtils.visibleLength(titleText);
        }
        top += border(b.horizontal.repeat(Math.max(0, titleArea - used)));

        if (showControls) {
            top += ' ';
            for (const control of controls) {
                const color = control.kind === 'close' ? 'error' : 'textPrimary';
                top += this.themeManager.applyColor(control.glyph, color) + ' ';
            }
        }
        top += border(b.topRight);
        lines.push(top);

        // Content rows
        const innerWidth = width - 2;
        const innerHeight = height - 2;
        const content = this.renderContent(innerWidth, innerHeight);
        const bg = this.options.backgroundColor;
        for (let row = 0; row < innerHeight; row++) {
            let line = AnsiUtils.fit(content[row] ?? '', innerWidth);
            if (bg !== undefined) {
                line = AnsiUtils.setBackgroundColor(bg) + line + AnsiUtils.reset();
            }
            lines.push(border(b.vertical) + line + border(b.vertical));
        }

        // Bottom border with optional resize handle
        const showHandle = this.windowOptions.resizable && this.windowState === 'normal' && innerWidth >= 1;
        let bottom = border(b.bottomLeft);
        bottom += border(b.horizontal.repeat(Math.max(0, innerWidth - (showHandle ? 1 : 0))));
        if (showHandle) bottom += this.themeManager.applyColor('◢', 'border');
        bottom += border(b.bottomRight);
        lines.push(bottom);

        this.markClean();
        return lines.join('\n');
    }

    // -- Focus ---------------------------------------------------------------

    /**
     * Focus the window and its first child.
     */
    focus(): void {
        const wasFocused = this.state.focused;
        BaseComponent.prototype.focus.call(this);
        const first: any = this.children[0];
        if (first && typeof first.focus === 'function' &&
            (typeof first.isFocused !== 'function' || !first.isFocused())) {
            first.focus();
        }
        if (!wasFocused) this.windowOptions.onFocus?.();
    }

    /**
     * Blur the window and its children.
     */
    blur(): void {
        const wasFocused = this.state.focused;
        BaseComponent.prototype.blur.call(this);
        for (const child of this.children as any[]) {
            if (typeof child.blur === 'function') child.blur();
        }
        if (wasFocused) this.windowOptions.onBlur?.();
    }
}

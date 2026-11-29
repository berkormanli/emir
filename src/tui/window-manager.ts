import { Window, overlayLines } from './window';
import { Modal } from './modal';
import { Box } from './box';
import { BaseComponent } from './base-component';
import type { Position, Size, InputEvent } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';

/**
 * Window info for tracking
 */
interface ManagedWindow {
    window: Window;
    zIndex: number;
    isModal: boolean;
    /** The window's own `close` method, restored when it is removed. */
    originalClose: () => void;
}

/**
 * Window manager options
 */
export interface WindowManagerOptions {
    /** Maximum number of managed windows. Default 50. */
    maxWindows?: number;
    /** Offset between cascaded windows. Default `{x: 2, y: 1}`. */
    cascadeOffset?: Position;
    /** Size for windows added without one. Default 40x15. */
    defaultWindowSize?: Size;
    /** Position of the first cascaded window. Default `{x: 10, y: 3}`. */
    defaultWindowPosition?: Position;
    /** Allow more than one modal at a time. Default `false`. */
    allowMultipleModals?: boolean;
    /** Rows reserved for the taskbar at the bottom; 0 disables it. Default 1. */
    taskbarHeight?: number;
    /** Snap window positions to a grid. Default `false`. */
    snapToGrid?: boolean;
    /** Grid cell size used by `snapToGrid`. Default 1. */
    gridSize?: number;
}

/**
 * Window manager - stacks windows, tracks focus and z-order, handles
 * minimize / maximize / arrange, and draws an optional taskbar.
 *
 * Shortcuts: Alt+Tab cycles windows, Alt+F4 closes the focused window.
 * Clicking a window focuses it and brings it to the front. While a modal is
 * open it receives all input.
 */
export class WindowManager extends Box {
    private windows: Map<string, ManagedWindow>;
    private windowStack: string[];
    private focusedWindowId: string | null;
    private managerOptions: Required<WindowManagerOptions>;
    private nextZIndex: number;
    private cascadeCount: number;
    private taskbar: WindowTaskbar | null;

    /**
     * @param id unique component id
     * @param options manager options
     * @param size screen area managed (defaults to 80x24)
     */
    constructor(
        id: string,
        options: WindowManagerOptions = {},
        size: Size = { width: 80, height: 24 }
    ) {
        super(id, { border: false, overflow: 'hidden' }, { x: 0, y: 0 }, { ...size });

        this.windows = new Map();
        this.windowStack = [];
        this.focusedWindowId = null;
        this.nextZIndex = 1000;
        this.cascadeCount = 0;

        this.managerOptions = {
            maxWindows: 50,
            cascadeOffset: { x: 2, y: 1 },
            defaultWindowSize: { width: 40, height: 15 },
            defaultWindowPosition: { x: 10, y: 3 },
            allowMultipleModals: false,
            taskbarHeight: 1,
            snapToGrid: false,
            gridSize: 1,
            ...options
        };

        this.taskbar = null;
        if (this.managerOptions.taskbarHeight > 0) {
            this.taskbar = new WindowTaskbar(`${id}-taskbar`, this);
            this.children.push(this.taskbar);
        }
        this.updateLayout();
    }

    /**
     * Keep the taskbar docked at the bottom. Windows position themselves, so
     * the Box alignment logic is not used.
     */
    protected updateLayout(): void {
        this.contentSize = { ...this.size };
        if (this.taskbar) {
            const height = this.managerOptions.taskbarHeight;
            this.taskbar.setSize({ width: this.size.width, height });
            this.taskbar.setPosition({ x: 0, y: Math.max(0, this.size.height - height) });
        }
    }

    /**
     * Area available to windows (the screen minus the taskbar).
     */
    getWorkArea(): Size {
        return {
            width: this.size.width,
            height: Math.max(0, this.size.height - (this.taskbar ? this.managerOptions.taskbarHeight : 0))
        };
    }

    /**
     * Add a window. Without a position it is cascaded (modals are centered);
     * without a size it uses the window's own size if one was given to its
     * constructor, otherwise `defaultWindowSize`.
     *
     * @throws if the window limit is reached or a second modal is added
     *   without `allowMultipleModals`
     */
    addWindow(window: Window, position?: Position, size?: Size): void {
        const windowId = window.getId();

        if (this.windows.has(windowId)) {
            this.focusWindow(windowId);
            return;
        }

        if (this.windows.size >= this.managerOptions.maxWindows) {
            throw new Error(`Maximum number of windows (${this.managerOptions.maxWindows}) reached`);
        }

        const isModal = window.isModal();
        if (isModal && !this.managerOptions.allowMultipleModals && this.hasModal()) {
            throw new Error('A modal window is already open');
        }

        const windowSize = size ?? (window.hasPreferredSize() ? window.getSize() : this.managerOptions.defaultWindowSize);
        window.setSize({ ...windowSize });

        if (isModal && window instanceof Modal) {
            window.setParent(this);
            if (!window.isShown()) window.show();
            if (position) window.setPosition(this.snapToGrid(position));
        } else {
            window.setPosition(this.snapToGrid(position ?? this.getNextWindowPosition()));
        }

        const originalClose = window.close;
        this.windows.set(windowId, {
            window,
            zIndex: this.nextZIndex++,
            isModal,
            originalClose
        });
        this.windowStack.push(windowId);
        this.children.push(window);

        // Remove the window from the manager when it closes itself
        window.close = () => {
            originalClose.call(window);
            if (window.getState() === 'closed') {
                this.removeWindow(windowId);
            }
        };

        this.taskbar?.refresh();
        this.focusWindow(windowId);
        this.updateAllWindowZIndices();
    }

    /**
     * Remove a window from the manager without closing it.
     */
    removeWindow(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed) return;

        this.windows.delete(windowId);
        this.windowStack = this.windowStack.filter(id => id !== windowId);
        this.children = this.children.filter(child => child !== managed.window);
        managed.window.close = managed.originalClose;

        if (this.focusedWindowId === windowId) {
            this.focusedWindowId = null;
            managed.window.setFocused(false);
            this.focusNextWindow();
        }

        this.taskbar?.refresh();
        this.markDirty();
    }

    /**
     * Focus a window and bring it to the front. A minimized window is
     * restored first. While a modal is open, other windows cannot be focused.
     */
    focusWindow(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed) return;

        const modal = this.getTopModal();
        if (modal && modal !== managed.window) return;

        if (managed.window.getState() === 'minimized') {
            managed.window.restore();
        }

        if (this.focusedWindowId && this.focusedWindowId !== windowId) {
            this.windows.get(this.focusedWindowId)?.window.setFocused(false);
        }

        managed.window.setFocused(true);
        this.focusedWindowId = windowId;
        this.bringToFront(windowId);
        this.taskbar?.refresh();
    }

    private bringToFront(windowId: string): void {
        this.windowStack = this.windowStack.filter(id => id !== windowId);
        this.windowStack.push(windowId);
        this.updateAllWindowZIndices();
    }

    /**
     * Send a window to the bottom of the stack. Modals stay on top.
     */
    sendToBack(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed || managed.isModal) return;

        this.windowStack = this.windowStack.filter(id => id !== windowId);
        this.windowStack.unshift(windowId);
        this.updateAllWindowZIndices();

        if (this.focusedWindowId === windowId) {
            const top = this.getTopVisibleWindowId();
            if (top && top !== windowId) this.focusWindow(top);
        }
    }

    /**
     * Minimize a window (modals cannot be minimized).
     */
    minimizeWindow(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed || managed.isModal) return;

        managed.window.minimize();
        if (managed.window.getState() !== 'minimized') return;

        if (this.focusedWindowId === windowId) {
            managed.window.setFocused(false);
            this.focusedWindowId = null;
            this.focusNextWindow();
        }
        this.taskbar?.refresh();
        this.markDirty();
    }

    /**
     * Restore a minimized or maximized window to its previous position and size.
     */
    restoreWindow(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed) return;

        const state = managed.window.getState();
        if (state !== 'minimized' && state !== 'maximized') return;

        managed.window.restore();
        if (state === 'minimized') {
            this.focusWindow(windowId);
        }
        this.markDirty();
    }

    /**
     * Maximize a window to fill the work area (modals cannot be maximized).
     */
    maximizeWindow(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed || managed.isModal) return;

        const area = this.getWorkArea();
        managed.window.maximize({ x: 0, y: 0, width: area.width, height: area.height });
        this.markDirty();
    }

    /**
     * Maximize a window, or restore it if it is already maximized.
     */
    toggleMaximize(windowId: string): void {
        const managed = this.windows.get(windowId);
        if (!managed) return;

        if (managed.window.getState() === 'maximized') {
            managed.window.restore();
            this.markDirty();
        } else {
            this.maximizeWindow(windowId);
        }
    }

    /**
     * Close a window. It is removed from the manager if it actually closed.
     */
    closeWindow(windowId: string): void {
        this.windows.get(windowId)?.window.close();
    }

    /**
     * Close every window and remove all of them from the manager, including
     * windows that are not closable.
     */
    closeAllWindows(): void {
        for (const id of Array.from(this.windows.keys())) {
            this.closeWindow(id);
            this.removeWindow(id);
        }
        this.cascadeCount = 0;
    }

    /**
     * Next cascade position; wraps back to the start when it would leave the
     * work area.
     */
    private getNextWindowPosition(): Position {
        const base = this.managerOptions.defaultWindowPosition;
        const offset = this.managerOptions.cascadeOffset;
        const area = this.getWorkArea();

        const position = {
            x: base.x + offset.x * this.cascadeCount,
            y: base.y + offset.y * this.cascadeCount
        };

        const maxX = area.width - this.managerOptions.defaultWindowSize.width;
        const maxY = area.height - this.managerOptions.defaultWindowSize.height;

        if (this.cascadeCount > 0 && (position.x > maxX || position.y > maxY)) {
            this.cascadeCount = 1;
            return { ...base };
        }

        this.cascadeCount++;
        return position;
    }

    private snapToGrid(position: Position): Position {
        if (!this.managerOptions.snapToGrid) return { ...position };
        const grid = Math.max(1, this.managerOptions.gridSize);
        return {
            x: Math.round(position.x / grid) * grid,
            y: Math.round(position.y / grid) * grid
        };
    }

    /**
     * Recompute z-indices from the stack order (modals always above other
     * windows) and reorder children to match.
     */
    private updateAllWindowZIndices(): void {
        const ordered = [
            ...this.windowStack.filter(id => !this.windows.get(id)?.isModal),
            ...this.windowStack.filter(id => this.windows.get(id)?.isModal)
        ];
        this.windowStack = ordered;

        ordered.forEach((id, index) => {
            const managed = this.windows.get(id);
            if (managed) {
                managed.zIndex = this.nextZIndex + index;
                managed.window.setZIndex(managed.zIndex);
            }
        });

        const windows = ordered.map(id => this.windows.get(id)!.window);
        const others = this.children.filter(child => !windows.includes(child as Window));
        this.children = [...windows, ...others];
        this.markDirty();
    }

    private isWindowVisible(window: Window): boolean {
        const state = window.getState();
        if (state === 'minimized' || state === 'closed') return false;
        if (window instanceof Modal && !window.isShown()) return false;
        return window.isVisible();
    }

    private hasModal(): boolean {
        return Array.from(this.windows.values()).some(w => w.isModal);
    }

    /**
     * Topmost shown modal, if any.
     */
    private getTopModal(): Window | null {
        for (let i = this.windowStack.length - 1; i >= 0; i--) {
            const managed = this.windows.get(this.windowStack[i]);
            if (managed?.isModal && this.isWindowVisible(managed.window)) return managed.window;
        }
        return null;
    }

    private getTopVisibleWindowId(): string | null {
        for (let i = this.windowStack.length - 1; i >= 0; i--) {
            const managed = this.windows.get(this.windowStack[i]);
            if (managed && this.isWindowVisible(managed.window)) return this.windowStack[i];
        }
        return null;
    }

    private focusNextWindow(): void {
        const next = this.getTopVisibleWindowId();
        if (next) {
            this.focusWindow(next);
        } else {
            this.focusedWindowId = null;
        }
    }

    /**
     * Handle input: manager shortcuts, click-to-focus, then the focused window.
     */
    handleInput(input: InputEvent): boolean {
        const modal = this.getTopModal();

        if (input.type === 'key') {
            if (input.alt && input.key === 'tab' && !modal) {
                this.cycleWindows(!!input.shift);
                return true;
            }

            const focused = this.getFocusedWindow();
            if (focused && focused.handleInput(input)) {
                return true;
            }

            if (input.alt && input.key === 'f4' && this.focusedWindowId) {
                this.closeWindow(this.focusedWindowId);
                return true;
            }
            return false;
        }

        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        if (modal) {
            return modal.handleInput(input);
        }

        if (mouse.action === 'press') {
            const target = this.getWindowAtPosition({ x: mouse.x, y: mouse.y });
            if (target) {
                if (target !== this.focusedWindowId) this.focusWindow(target);
                this.windows.get(target)!.window.handleInput(input);
                return true;
            }
            if (this.taskbar && this.taskbar.containsPoint(mouse.x, mouse.y)) {
                return this.taskbar.handleInput(input);
            }
        }

        // Drags, releases and clicks on empty space go to the focused window
        const focused = this.getFocusedWindow();
        return focused ? focused.handleInput(input) : false;
    }

    /**
     * Focus the next (or previous) visible window in stacking order.
     */
    private cycleWindows(reverse: boolean = false): void {
        const visible = this.windowStack.filter(id => {
            const managed = this.windows.get(id);
            return managed && this.isWindowVisible(managed.window);
        });
        if (visible.length === 0) return;

        if (reverse) {
            // Send the current window to the back and focus the new top
            if (this.focusedWindowId) this.sendToBack(this.focusedWindowId);
            const top = this.getTopVisibleWindowId();
            if (top) this.focusWindow(top);
            return;
        }

        const currentIndex = this.focusedWindowId ? visible.indexOf(this.focusedWindowId) : -1;
        this.focusWindow(visible[(currentIndex + 1) % visible.length]);
    }

    /**
     * Topmost visible window containing a point.
     */
    private getWindowAtPosition(position: Position): string | null {
        for (let i = this.windowStack.length - 1; i >= 0; i--) {
            const managed = this.windows.get(this.windowStack[i]);
            if (managed && this.isWindowVisible(managed.window) &&
                managed.window.containsPoint(position.x, position.y)) {
                return this.windowStack[i];
            }
        }
        return null;
    }

    /**
     * Arrange all visible windows.
     * - `cascade`: default size, offset diagonally
     * - `tile-horizontal`: side by side, full height
     * - `tile-vertical`: stacked, full width
     */
    arrangeWindows(arrangement: 'cascade' | 'tile-horizontal' | 'tile-vertical'): void {
        const visible = this.windowStack
            .map(id => this.windows.get(id)!)
            .filter(managed => !managed.isModal && this.isWindowVisible(managed.window));
        if (visible.length === 0) return;

        const area = this.getWorkArea();
        const count = visible.length;

        visible.forEach((managed, index) => {
            const window = managed.window;
            if (window.getState() === 'maximized') window.restore();

            switch (arrangement) {
                case 'cascade': {
                    const base = this.managerOptions.defaultWindowPosition;
                    const offset = this.managerOptions.cascadeOffset;
                    window.setPosition(this.snapToGrid({ x: base.x + offset.x * index, y: base.y + offset.y * index }));
                    window.setSize({ ...this.managerOptions.defaultWindowSize });
                    break;
                }
                case 'tile-horizontal': {
                    const width = Math.floor(area.width / count);
                    window.setPosition({ x: index * width, y: 0 });
                    window.setSize({ width, height: area.height });
                    break;
                }
                case 'tile-vertical': {
                    const height = Math.floor(area.height / count);
                    window.setPosition({ x: 0, y: index * height });
                    window.setSize({ width: area.width, height });
                    break;
                }
            }
        });

        this.markDirty();
    }

    /**
     * Windows in insertion order.
     */
    getWindows(): Window[] {
        return Array.from(this.windows.values()).map(w => w.window);
    }

    /**
     * Windows in stacking order, bottom first.
     */
    getWindowStack(): Window[] {
        return this.windowStack.map(id => this.windows.get(id)!.window);
    }

    /**
     * The focused window, or `null`.
     */
    getFocusedWindow(): Window | null {
        if (!this.focusedWindowId) return null;
        return this.windows.get(this.focusedWindowId)?.window ?? null;
    }

    /**
     * Render all visible windows in stacking order, with the taskbar on top.
     */
    render(): string {
        const { width, height } = this.size;
        let canvas = Array.from({ length: height }, () => ' '.repeat(width));

        for (const id of this.windowStack) {
            const window = this.windows.get(id)!.window;
            if (!this.isWindowVisible(window)) continue;
            const content = window.render();
            if (!content) continue;
            const pos = window.getRenderPosition();
            canvas = overlayLines(canvas, content.split('\n'), pos.x, pos.y, width);
        }

        if (this.taskbar) {
            const pos = this.taskbar.getPosition();
            canvas = overlayLines(canvas, this.taskbar.render().split('\n'), pos.x, pos.y, width);
        }

        this.markClean();
        return canvas.join('\n');
    }
}

/**
 * Taskbar listing managed windows; click an entry to focus (or restore) it.
 */
class WindowTaskbar extends BaseComponent {
    private manager: WindowManager;

    constructor(id: string, manager: WindowManager) {
        super(id);
        this.manager = manager;
    }

    /**
     * Mark the taskbar for re-render after windows change.
     */
    refresh(): void {
        this.markDirty();
    }

    /**
     * Entries with their column ranges.
     */
    private layout(): Array<{ window: Window; label: string; start: number; end: number }> {
        const entries: Array<{ window: Window; label: string; start: number; end: number }> = [];
        let col = 1;
        for (const window of this.manager.getWindows()) {
            const title = window.getTitle() || window.getId();
            const short = AnsiUtils.truncate(title, 13, '…');
            const label = window.getState() === 'minimized' ? `(${short})` : `[${short}]`;
            const width = AnsiUtils.visibleLength(label);
            if (col + width > this.size.width) break;
            entries.push({ window, label, start: col, end: col + width });
            col += width + 1;
        }
        return entries;
    }

    handleInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse || mouse.action !== 'press') return false;
        const relX = mouse.x - this.position.x;
        const entry = this.layout().find(e => relX >= e.start && relX < e.end);
        if (!entry) return false;
        this.manager.focusWindow(entry.window.getId());
        return true;
    }

    render(): string {
        const focused = this.manager.getFocusedWindow();
        let line = ' ';
        let col = 1;
        for (const entry of this.layout()) {
            if (entry.start > col) line += ' '.repeat(entry.start - col);
            line += entry.window === focused ? AnsiUtils.reverse() + entry.label + AnsiUtils.reset() : entry.label;
            col = entry.end;
        }
        const rows = [AnsiUtils.fit(line, this.size.width)];
        while (rows.length < this.size.height) rows.unshift(' '.repeat(this.size.width));
        this.markClean();
        return rows.join('\n');
    }
}

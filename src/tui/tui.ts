import { TerminalController } from './terminal-controller.js';
import { InputManager, normalizeKeyCombo, type InputListener } from './input-manager.js';
import { FocusManager } from './focus-manager.js';
import { ScreenBuffer } from './screen-buffer.js';
import { AnsiUtils } from './ansi-utils.js';
import { ThemeManager, type Theme } from './theme.js';
import type { Component, InputEvent, TerminalCapabilities, TerminalSize } from './types.js';

/**
 * How the screen is redrawn.
 * - `full`: clear the screen and redraw every component each frame (simple,
 *   works everywhere).
 * - `diff`: draw into an off-screen buffer and write only the cells that
 *   changed since the previous frame (no flicker, far less output).
 */
export type RenderMode = 'full' | 'diff';

/**
 * Options for a TUI application.
 */
export interface TUIOptions {
    /** Redraw strategy (default `'full'`). */
    renderMode?: RenderMode;
    /** Enable mouse reporting when the terminal supports it (default false). */
    mouse?: boolean;
    /** Enable bracketed paste mode (default true). */
    bracketedPaste?: boolean;
    /** Stop when Ctrl+C is pressed (default true). */
    exitOnCtrlC?: boolean;
    /** Stop when Escape is pressed and no component handled it (default true). */
    exitOnEscape?: boolean;
    /** Call `process.exit(0)` after stopping on Ctrl+C/Escape (default true). Set to false to keep the process alive, e.g. when the TUI runs inside a larger CLI. */
    exitProcess?: boolean;
    /** Use the alternate screen buffer so the previous terminal content is restored on exit (default true). */
    alternateScreen?: boolean;
    /** Focus the first focusable component when starting (default true). */
    autoFocus?: boolean;
    /** Suspend to the shell on Ctrl+Z, like a normal terminal program (default true; ignored on Windows). */
    suspendOnCtrlZ?: boolean;
    /** Re-render dirty components every N milliseconds; 0 disables (default 0). */
    refreshInterval?: number;
    /** Theme to apply when starting. */
    theme?: Theme | string;
}

/**
 * Options for `setRootComponent`.
 */
export interface RootComponentOptions {
    /** Resize the component to fill the terminal (default: true for layout containers such as Box, Flex and Grid). */
    fill?: boolean;
    /** Center the component on screen when not filling (default true). */
    center?: boolean;
}

type Resizable = Component & { setSize?(size: { width: number; height: number }): void; setPosition?(p: { x: number; y: number }): void };

/**
 * Where a component's rendered output starts. Overlaid modals render a
 * full-screen frame and report its origin with `getRenderPosition()`.
 */
function renderOrigin(component: Component): { x: number; y: number } {
    const c = component as Component & { getRenderPosition?: () => { x: number; y: number } };
    return typeof c.getRenderPosition === 'function' ? c.getRenderPosition() : component.position;
}

function isTreeDirty(component: Component): boolean {
    const c = component as Component & { isDirty?: () => boolean };
    return typeof c.isDirty === 'function' ? c.isDirty() : true;
}

/**
 * A full-screen terminal application that hosts components, routes input
 * to the focused one, and keeps the screen up to date.
 *
 * ```ts
 * const tui = new TUI('app', '1.0.0', 'My app');
 * const menu = new Menu('menu', items, { title: 'Main' });
 * menu.setOnSelect(item => { ...; tui.stop(); });
 * tui.setRootComponent(menu);
 * await tui.run();   // resolves when the TUI stops
 * ```
 */
export class TUI {
    name: string;
    version: string;
    description: string;
    components: Component[] = [];
    terminal: TerminalController;
    private running: boolean = false;
    private options: Required<Omit<TUIOptions, 'theme'>> & { theme?: Theme | string };
    private inputManager: InputManager;
    private focusManager: FocusManager;
    private screenBuffer: ScreenBuffer | null = null;
    private renderCache: WeakMap<Component, string> = new WeakMap();
    private renderScheduled = false;
    private refreshTimer?: ReturnType<typeof setInterval>;
    private exitPromise: Promise<void> | null = null;
    private resolveExit?: () => void;
    private rootComponent: Component | null = null;
    private rootOptions: RootComponentOptions = {};
    private stopCallbacks: Array<() => void> = [];
    private resizeCallbacks: Array<(size: TerminalSize) => void> = [];
    private lastFrameBytes = 0;
    private keyHandlers: Map<string, InputListener[]> = new Map();

    constructor(name: string, version: string, description: string, options: TUIOptions = {}) {
        this.name = name;
        this.version = version;
        this.description = description;
        this.terminal = new TerminalController();
        this.options = {
            renderMode: options.renderMode ?? 'full',
            mouse: options.mouse ?? false,
            bracketedPaste: options.bracketedPaste ?? true,
            exitOnCtrlC: options.exitOnCtrlC ?? true,
            exitOnEscape: options.exitOnEscape ?? true,
            exitProcess: options.exitProcess ?? true,
            alternateScreen: options.alternateScreen ?? true,
            autoFocus: options.autoFocus ?? true,
            suspendOnCtrlZ: options.suspendOnCtrlZ ?? true,
            refreshInterval: options.refreshInterval ?? 0,
            theme: options.theme
        };
        this.inputManager = new InputManager();
        this.focusManager = new FocusManager();
        this.focusManager.setComponents(this.components);
        this.inputManager.setTarget(this.focusManager);
        this.installDefaultKeyHandling();
    }

    // ------------------------------------------------------------------
    // Components and focus
    // ------------------------------------------------------------------

    /**
     * Add a component to the TUI. Components are drawn in the order added,
     * so later components appear on top.
     */
    addComponent(component: Component): void {
        this.components.push(component);
        this.focusManager.setComponents(this.components);
        if (this.running && this.options.autoFocus) {
            this.focusManager.focusFirst();
        }
        this.requestRender();
    }

    /**
     * Remove a component from the TUI
     */
    removeComponent(componentId: string): boolean {
        const index = this.components.findIndex(c => c.id === componentId);
        if (index !== -1) {
            const [removed] = this.components.splice(index, 1);
            if (removed === this.rootComponent) this.rootComponent = null;
            this.focusManager.setComponents(this.components);
            if (this.running && this.options.autoFocus) {
                this.focusManager.focusFirst();
            }
            this.requestRender();
            return true;
        }
        return false;
    }

    /**
     * Get a component by ID
     */
    getComponent(componentId: string): Component | undefined {
        return this.components.find(c => c.id === componentId);
    }

    /**
     * Replace all components with a single root component and focus it.
     * Layout containers fill the terminal; other components are centered.
     */
    setRootComponent(component: Component, options: RootComponentOptions = {}): void {
        for (const existing of this.components) {
            if (existing !== component) existing.blur();
        }
        this.components.length = 0;
        this.components.push(component);
        this.rootComponent = component;
        this.rootOptions = options;
        this.focusManager.setComponents(this.components);
        this.layoutRoot();
        const firstFocusable = this.focusManager.getFocusableComponents()[0];
        this.focusManager.focus(firstFocusable ?? component);
        this.requestRender();
    }

    /**
     * The component set with `setRootComponent`, if any.
     */
    getRootComponent(): Component | null {
        return this.rootComponent;
    }

    private layoutRoot(): void {
        const root = this.rootComponent as Resizable | null;
        if (!root) return;
        const size = this.terminal.getTerminalSize();

        // Modal-style components center themselves
        const centered = root as Resizable & { updateScreenSize?: (s: TerminalSize) => void };
        if (typeof centered.updateScreenSize === 'function') {
            centered.updateScreenSize(size);
            return;
        }

        const isContainer = (typeof (root as any).getChildren === 'function' ||
            typeof (root as any).getFirstPane === 'function') &&
            typeof (root as any).getWindowState !== 'function';
        const fill = this.rootOptions.fill ?? isContainer;

        if (fill && typeof root.setSize === 'function') {
            root.setSize({ width: size.width, height: size.height });
            if (typeof root.setPosition === 'function') root.setPosition({ x: 0, y: 0 });
            else root.position = { x: 0, y: 0 };
            return;
        }

        if (this.rootOptions.center ?? true) {
            const position = {
                x: Math.max(0, Math.floor((size.width - root.size.width) / 2)),
                y: Math.max(0, Math.floor((size.height - root.size.height) / 2))
            };
            if (typeof root.setPosition === 'function') root.setPosition(position);
            else root.position = position;
        }
    }

    /**
     * Focus a component by ID.
     */
    focus(componentId: string): boolean {
        const result = this.focusManager.focusById(componentId);
        this.requestRender();
        return result;
    }

    /**
     * Move focus to the next focusable component.
     */
    focusNext(): void {
        this.focusManager.focusNext();
        this.requestRender();
    }

    /**
     * Move focus to the previous focusable component.
     */
    focusPrevious(): void {
        this.focusManager.focusPrevious();
        this.requestRender();
    }

    /**
     * The focused component, if any.
     */
    getFocusedComponent(): Component | null {
        return this.focusManager.getFocused();
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------

    private installDefaultKeyHandling(): void {
        // Ctrl+C always wins, before any component sees it
        this.inputManager.addGlobalListener((event) => {
            if (!this.running) return true;
            if (event.type === 'key' && event.ctrl && event.key === 'c' && !event.alt && this.options.exitOnCtrlC) {
                this.exit();
                return true;
            }
            if (event.type === 'key' && event.ctrl && event.key === 'z' && !event.alt && this.options.suspendOnCtrlZ && process.platform !== 'win32') {
                this.suspend();
                return true;
            }
            return false;
        });
    }

    private handleInputEvent(event: InputEvent): void {
        const handled = this.inputManager.dispatch(event);
        if (!handled && this.running && event.type === 'key' && event.key === 'escape' &&
            !event.ctrl && !event.alt && this.options.exitOnEscape) {
            this.exit();
            return;
        }
        this.requestRender();
    }

    /**
     * Stop, and exit the process if `exitProcess` is enabled.
     */
    private exit(): void {
        this.stop();
        if (this.options.exitProcess) {
            process.exit(0);
        }
    }

    /**
     * Bind a handler to a key or key combination, e.g. `'q'`, `'f1'`,
     * `'ctrl+s'`, `'shift+tab'`. Shortcuts run before the focused component
     * sees the key. Return `false` from the handler to let the key through.
     */
    onKey(combo: string, handler: (event: InputEvent) => boolean | void): void {
        const key = normalizeKeyCombo(combo);
        const wrapped: InputListener = (event) => {
            const result = handler(event);
            this.requestRender();
            return result !== false;
        };
        if (!this.keyHandlers.has(key)) this.keyHandlers.set(key, []);
        this.keyHandlers.get(key)!.push(wrapped);
        this.inputManager.addShortcut(key, wrapped);
    }

    /**
     * Remove all handlers bound to a key combination with `onKey`.
     */
    offKey(combo: string): void {
        const key = normalizeKeyCombo(combo);
        for (const handler of this.keyHandlers.get(key) ?? []) {
            this.inputManager.removeShortcut(key, handler);
        }
        this.keyHandlers.delete(key);
    }

    /**
     * Listen to mouse events before they reach components.
     */
    onMouse(handler: (event: InputEvent) => boolean | void): void {
        this.inputManager.addMouseListener((event) => {
            const result = handler(event);
            this.requestRender();
            return result === true;
        });
    }

    /**
     * Feed raw input as if typed by the user (useful in tests and demos).
     */
    sendInput(data: string | Buffer): void {
        if (!this.running) return;
        this.inputManager.feed(data);
    }

    /**
     * Access the input manager for advanced listener registration.
     */
    getInputManager(): InputManager {
        return this.inputManager;
    }

    /**
     * Access the focus manager.
     */
    getFocusManager(): FocusManager {
        return this.focusManager;
    }

    // ------------------------------------------------------------------
    // Lifecycle
    // ------------------------------------------------------------------

    /**
     * Start the TUI application. Resolves once the terminal is set up and the
     * first frame is drawn; use `run()` or `waitUntilExit()` to wait until
     * the application stops.
     */
    async start(): Promise<void> {
        if (this.running) {
            throw new Error('TUI is already running');
        }

        if (!this.terminal.isTUISupported()) {
            const reason = typeof this.terminal.getUnsupportedReason === 'function'
                ? this.terminal.getUnsupportedReason()
                : null;
            throw new Error('TUI is not supported in this terminal environment' + (reason ? `: ${reason}` : ''));
        }

        this.running = true;
        this.exitPromise = new Promise<void>(resolve => { this.resolveExit = resolve; });

        try {
            this.terminal.enableRawMode();
            if (this.options.alternateScreen) {
                this.terminal.enterAlternateScreen();
            }
            this.terminal.hideCursor();
            this.terminal.clearScreen();

            const capabilities = this.terminal.detectCapabilities();
            const themeManager = ThemeManager.getInstance();
            if (capabilities) {
                themeManager.setCapabilities({ colors: capabilities.colors, unicode: capabilities.unicode });
            }
            if (this.options.theme) {
                themeManager.setTheme(this.options.theme);
            }

            if (this.options.mouse && typeof this.terminal.enableMouse === 'function') {
                this.terminal.enableMouse();
            }
            if (this.options.bracketedPaste && typeof this.terminal.enableBracketedPaste === 'function') {
                this.terminal.enableBracketedPaste();
            }

            this.setupInputHandling();

            this.layoutRoot();
            if (this.options.autoFocus) {
                this.focusManager.focusFirst();
            }

            if (this.options.refreshInterval > 0) {
                this.refreshTimer = setInterval(() => {
                    if (this.running && this.components.some(c => c.visible && isTreeDirty(c))) {
                        this.render();
                    }
                }, this.options.refreshInterval);
            }

            this.render();
        } catch (error) {
            this.running = false;
            this.cleanup();
            this.terminal.restore();
            this.resolveExit?.();
            throw error;
        }
    }

    /**
     * Start the application and wait until it stops.
     */
    async run(): Promise<void> {
        await this.start();
        await this.waitUntilExit();
    }

    /**
     * Resolves when the TUI stops (immediately if it is not running).
     */
    waitUntilExit(): Promise<void> {
        return this.exitPromise ?? Promise.resolve();
    }

    /**
     * Set up input handling for raw mode
     */
    private setupInputHandling(): void {
        // Escape handling and re-rendering happen after listeners and
        // components had a chance to react to each event
        this.inputManager.setEventHandler(event => {
            if (event.type === 'key' && event.key === 'resize') {
                this.handleResize();
                return;
            }
            this.handleInputEvent(event);
        });
        this.inputManager.startListening();
    }

    /**
     * Re-layout and redraw after the terminal was resized. The input
     * manager listens for the resize signal and forwards it here.
     */
    private handleResize(): void {
        if (!this.running) return;
        const size = this.terminal.getTerminalSize();
        this.layoutRoot();
        for (const callback of this.resizeCallbacks) callback(size);
        if (this.screenBuffer) {
            this.screenBuffer.resize(size.width, size.height);
            this.terminal.clearScreen();
        }
        this.render();
    }

    private cleanup(): void {
        this.inputManager.stopListening();
        this.inputManager.setEventHandler(undefined);
        if (this.refreshTimer) {
            clearInterval(this.refreshTimer);
            this.refreshTimer = undefined;
        }
        this.screenBuffer = null;
    }

    /**
     * Register a callback that runs when the TUI stops.
     */
    onStop(callback: () => void): void {
        this.stopCallbacks.push(callback);
    }

    /**
     * Register a callback that runs when the terminal is resized.
     */
    onResize(callback: (size: TerminalSize) => void): void {
        this.resizeCallbacks.push(callback);
    }

    /**
     * Stop the TUI application and restore the terminal.
     */
    stop(): void {
        if (!this.running) {
            return;
        }

        this.running = false;
        this.cleanup();
        this.terminal.restore();

        for (const callback of this.stopCallbacks) {
            try {
                callback();
            } catch {
                // A failing stop callback must not prevent shutdown
            }
        }

        const resolve = this.resolveExit;
        this.resolveExit = undefined;
        resolve?.();
    }

    /**
     * Suspend to the shell (Ctrl+Z). The terminal is restored, and the TUI
     * redraws when the process is resumed with `fg`.
     */
    suspend(): void {
        if (!this.running || typeof process.kill !== 'function') return;
        this.terminal.restore();
        process.once('SIGCONT', () => {
            if (!this.running) return;
            this.terminal.enableRawMode();
            if (this.options.alternateScreen) this.terminal.enterAlternateScreen();
            this.terminal.hideCursor();
            if (this.options.mouse) this.terminal.enableMouse?.();
            if (this.options.bracketedPaste) this.terminal.enableBracketedPaste?.();
            this.screenBuffer?.invalidate();
            this.terminal.clearScreen();
            this.render();
        });
        process.kill(process.pid, 'SIGTSTP');
    }

    // ------------------------------------------------------------------
    // Rendering
    // ------------------------------------------------------------------

    /**
     * Change the redraw strategy while running or before starting.
     */
    setRenderMode(mode: RenderMode): void {
        this.options.renderMode = mode;
        this.screenBuffer = null;
        if (this.running) {
            this.terminal.clearScreen();
            this.render();
        }
    }

    /**
     * Current redraw strategy.
     */
    getRenderMode(): RenderMode {
        return this.options.renderMode;
    }

    /**
     * Schedule a render on the next tick. Multiple requests in the same tick
     * are coalesced into one frame.
     */
    requestRender(): void {
        if (!this.running || this.renderScheduled) return;
        this.renderScheduled = true;
        const schedule = typeof setImmediate === 'function'
            ? (fn: () => void) => setImmediate(fn)
            : (fn: () => void) => setTimeout(fn, 0);
        schedule(() => {
            this.renderScheduled = false;
            if (this.running) this.render();
        });
    }

    /**
     * Render all components now.
     */
    render(): void {
        if (!this.running) {
            return;
        }

        if (this.options.renderMode === 'diff') {
            this.renderDiff();
        } else {
            this.renderFull();
        }
    }

    /**
     * Whether a component is at least partly on screen.
     */
    private isOnScreen(component: Component, size: TerminalSize): boolean {
        const { x, y } = component.position;
        const { width, height } = component.size;
        return x < size.width && y < size.height && x + Math.max(1, width) > 0 && y + Math.max(1, height) > 0;
    }

    private renderFull(): void {
        this.terminal.clearScreen();
        const size = this.terminal.getTerminalSize();

        for (const component of this.components) {
            if (!component.visible || !this.isOnScreen(component, size)) continue;

            const content = component.render();
            if (!content) continue;

            const lines = content.split('\n');
            const origin = renderOrigin(component);
            const x = Math.max(0, origin.x);
            for (let i = 0; i < lines.length; i++) {
                const y = origin.y + i;
                if (y < 0) continue;
                if (y >= size.height) break;
                const line = AnsiUtils.truncate(lines[i], size.width - x);
                this.terminal.writeAt(x + 1, y + 1, line);
            }
        }
    }

    private renderDiff(): void {
        const size = this.terminal.getTerminalSize();
        if (!this.screenBuffer) {
            this.screenBuffer = new ScreenBuffer(size.width, size.height);
            this.terminal.clearScreen();
        } else if (this.screenBuffer.getWidth() !== size.width || this.screenBuffer.getHeight() !== size.height) {
            this.screenBuffer.resize(size.width, size.height);
            this.terminal.clearScreen();
        }

        const buffer = this.screenBuffer;
        buffer.clear();

        for (const component of this.components) {
            if (!component.visible || !this.isOnScreen(component, size)) continue;

            // Re-render only components that changed
            let content = this.renderCache.get(component);
            if (content === undefined || isTreeDirty(component)) {
                content = component.render();
                this.renderCache.set(component, content);
            }
            if (content) {
                const origin = renderOrigin(component);
                buffer.write(origin.x, origin.y, content);
            }
        }

        const output = buffer.diff();
        this.lastFrameBytes = output.length;
        if (output) {
            if (typeof this.terminal.write === 'function') this.terminal.write(output);
            else process.stdout.write(output);
        }
    }

    /**
     * Bytes written for the last frame in `diff` mode.
     */
    getLastFrameSize(): number {
        return this.lastFrameBytes;
    }

    /**
     * Update a specific component and re-render if needed
     */
    updateComponent(componentId: string, data?: any): void {
        const component = this.getComponent(componentId);
        if (component) {
            component.update(data);
            if (this.running) {
                this.render();
            }
        }
    }

    /**
     * Check if TUI is currently running
     */
    isRunning(): boolean {
        return this.running;
    }

    /**
     * Get terminal size
     */
    getTerminalSize(): TerminalSize {
        return this.terminal.getTerminalSize();
    }

    /**
     * Get terminal capabilities
     */
    getCapabilities(): TerminalCapabilities {
        return this.terminal.detectCapabilities();
    }
}

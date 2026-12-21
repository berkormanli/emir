import { AnsiUtils } from './ansi-utils.js';
import type { TerminalState, TerminalSize, TerminalCapabilities } from './types.js';

/**
 * Identified terminal emulator or console host.
 */
export type TerminalKind =
    | 'windows-terminal'
    | 'conemu'
    | 'vscode'
    | 'conhost'
    | 'mintty'
    | 'iterm'
    | 'apple-terminal'
    | 'tmux'
    | 'screen'
    | 'xterm'
    | 'linux-console'
    | 'dumb'
    | 'unknown';

/**
 * Information about the platform and terminal the process runs in.
 */
export interface PlatformInfo {
    platform: string;
    isWindows: boolean;
    terminal: TerminalKind;
    isCI: boolean;
    isTTY: boolean;
}

/**
 * How much of the TUI feature set the terminal can handle.
 * - `full`: colors, Unicode, alternate screen
 * - `basic`: usable but limited (no Unicode or few colors); components use
 *   ASCII borders and basic colors
 * - `none`: not interactive (no TTY or a dumb terminal)
 */
export type SupportLevel = 'full' | 'basic' | 'none';

/**
 * Every controller that has changed terminal state; restored together on exit.
 */
const activeControllers = new Set<TerminalController>();
let cleanupHandlersInstalled = false;

function restoreAll(): void {
    for (const controller of activeControllers) {
        try {
            controller.restore();
        } catch {
            // Restoring is best-effort during shutdown
        }
    }
}

function installCleanupHandlers(): void {
    if (cleanupHandlersInstalled || typeof process?.on !== 'function') {
        return;
    }
    cleanupHandlersInstalled = true;

    process.on('exit', restoreAll);
    process.on('SIGINT', () => {
        if (activeControllers.size === 0) return;
        restoreAll();
        process.exit(130);
    });
    process.on('SIGTERM', () => {
        if (activeControllers.size === 0) return;
        restoreAll();
        process.exit(143);
    });
    process.on('uncaughtException', (error: unknown) => {
        if (activeControllers.size === 0) {
            throw error;
        }
        restoreAll();
        console.error('Uncaught Exception:', error);
        process.exit(1);
    });
    process.on('unhandledRejection', (reason: unknown) => {
        if (activeControllers.size === 0) return;
        restoreAll();
        console.error('Unhandled Rejection:', reason);
        process.exit(1);
    });
}

/**
 * Low-level terminal control: raw mode, cursor, alternate screen, mouse
 * reporting and capability detection. Every change is tracked so that
 * `restore()` (also run automatically on exit, SIGINT, SIGTERM and crashes)
 * puts the terminal back the way it was.
 */
export class TerminalController {
    private originalState: TerminalState;
    private currentState: TerminalState;
    public capabilities: TerminalCapabilities;
    private capabilitySignature: string;

    constructor() {
        this.originalState = {
            rawMode: false,
            cursorVisible: true,
            alternateScreen: false,
            mouseEnabled: false,
            bracketedPaste: false
        };
        this.currentState = { ...this.originalState };

        this.capabilitySignature = '';
        this.capabilities = this.detectCapabilities();
    }

    private track(): void {
        installCleanupHandlers();
        activeControllers.add(this);
    }

    /**
     * Write raw output to the terminal.
     */
    write(data: string): void {
        process.stdout.write(data);
    }

    /**
     * Enable raw mode for terminal input
     */
    enableRawMode(): void {
        if (process.stdin.isTTY && !this.currentState.rawMode) {
            process.stdin.setRawMode(true);
            this.currentState.rawMode = true;
            this.track();
            // Make sure stdin is flowing so 'data' events arrive
            (process.stdin as any).resume?.();
        }
    }

    /**
     * Disable raw mode and restore normal terminal input
     */
    disableRawMode(): void {
        if (process.stdin.isTTY && this.currentState.rawMode) {
            process.stdin.setRawMode(false);
            this.currentState.rawMode = false;
            // Let the process exit once the TUI is done with stdin
            (process.stdin as any).pause?.();
        }
    }

    /**
     * Clear the entire screen
     */
    clearScreen(): void {
        process.stdout.write(AnsiUtils.clearScreen());
        process.stdout.write(AnsiUtils.moveCursor(1, 1));
    }

    /**
     * Move cursor to specific position (1-based coordinates)
     */
    moveCursor(x: number, y: number): void {
        process.stdout.write(AnsiUtils.moveCursor(x, y));
    }

    /**
     * Hide the cursor
     */
    hideCursor(): void {
        if (this.currentState.cursorVisible) {
            process.stdout.write(AnsiUtils.hideCursor());
            this.currentState.cursorVisible = false;
            this.track();
        }
    }

    /**
     * Show the cursor
     */
    showCursor(): void {
        if (!this.currentState.cursorVisible) {
            process.stdout.write(AnsiUtils.showCursor());
            this.currentState.cursorVisible = true;
        }
    }

    /**
     * Get current terminal size
     */
    getTerminalSize(): TerminalSize {
        return {
            width: process.stdout.columns || 80,
            height: process.stdout.rows || 24
        };
    }

    /**
     * Write text at specific position (1-based coordinates)
     */
    writeAt(x: number, y: number, text: string): void {
        process.stdout.write(AnsiUtils.writeAt(x, y, text));
    }

    /**
     * Enter alternate screen buffer
     */
    enterAlternateScreen(): void {
        if (!this.currentState.alternateScreen) {
            process.stdout.write(AnsiUtils.enterAlternateScreen());
            this.currentState.alternateScreen = true;
            this.track();
        }
    }

    /**
     * Exit alternate screen buffer
     */
    exitAlternateScreen(): void {
        if (this.currentState.alternateScreen) {
            process.stdout.write(AnsiUtils.exitAlternateScreen());
            this.currentState.alternateScreen = false;
        }
    }

    /**
     * Turn on mouse reporting (clicks, drags, wheel; motion if requested).
     * Does nothing if the terminal does not support the mouse.
     */
    enableMouse(trackMotion: boolean = false): void {
        if (!this.currentState.mouseEnabled && this.capabilities.mouse) {
            process.stdout.write(AnsiUtils.enableMouse(trackMotion));
            this.currentState.mouseEnabled = true;
            this.track();
        }
    }

    /**
     * Turn off mouse reporting.
     */
    disableMouse(): void {
        if (this.currentState.mouseEnabled) {
            process.stdout.write(AnsiUtils.disableMouse());
            this.currentState.mouseEnabled = false;
        }
    }

    /**
     * Turn on bracketed paste mode so pasted text arrives wrapped in
     * ESC[200~ ... ESC[201~ instead of individual keystrokes.
     */
    enableBracketedPaste(): void {
        if (!this.currentState.bracketedPaste) {
            process.stdout.write(AnsiUtils.enableBracketedPaste());
            this.currentState.bracketedPaste = true;
            this.track();
        }
    }

    /**
     * Turn off bracketed paste mode.
     */
    disableBracketedPaste(): void {
        if (this.currentState.bracketedPaste) {
            process.stdout.write(AnsiUtils.disableBracketedPaste());
            this.currentState.bracketedPaste = false;
        }
    }

    /**
     * Set the terminal window title.
     */
    setTitle(title: string): void {
        process.stdout.write(`\x1b]0;${title.replace(/[\x00-\x1f]/g, '')}\x07`);
    }

    /**
     * Detect terminal capabilities.
     *
     * The result is cached and the same object is returned until the
     * environment that affects detection (TERM, COLORTERM, locale, ...)
     * changes, or `force` is true.
     */
    detectCapabilities(force: boolean = false): TerminalCapabilities {
        const signature = this.environmentSignature();
        if (!force && this.capabilities && signature === this.capabilitySignature) {
            return this.capabilities;
        }

        const capabilities: TerminalCapabilities = {
            colors: this.detectColorSupport(),
            unicode: this.detectUnicodeSupport(),
            mouse: this.detectMouseSupport(),
            alternateScreen: this.detectAlternateScreenSupport()
        };

        this.capabilities = capabilities;
        this.capabilitySignature = signature;
        return capabilities;
    }

    /**
     * Identify the platform and terminal emulator.
     */
    getPlatformInfo(): PlatformInfo {
        const env = this.env();
        const platform = String(process.platform ?? 'unknown');
        const isWindows = platform === 'win32';
        return {
            platform,
            isWindows,
            terminal: this.detectTerminalKind(),
            isCI: !!(env.CI || env.CONTINUOUS_INTEGRATION || env.BUILD_NUMBER || env.GITHUB_ACTIONS),
            isTTY: !!(process.stdout?.isTTY && process.stdin?.isTTY)
        };
    }

    /**
     * How well the terminal supports the TUI (see `SupportLevel`).
     */
    getSupportLevel(): SupportLevel {
        if (!this.isTUISupported()) {
            return 'none';
        }
        const caps = this.detectCapabilities();
        if (caps.unicode && caps.colors >= 256 && caps.alternateScreen) {
            return 'full';
        }
        return 'basic';
    }

    /**
     * Check if terminal supports TUI features
     */
    isTUISupported(): boolean {
        // Interactive UIs need a TTY on both ends
        if (!process.stdout.isTTY || !process.stdin.isTTY) {
            return false;
        }

        const term = this.env().TERM;

        // Windows consoles usually do not set TERM; Windows 10+ conhost,
        // Windows Terminal and ConEmu all understand VT sequences.
        if (!term) {
            return this.isWindows();
        }

        const unsupportedTerms = ['dumb', 'unknown'];
        if (unsupportedTerms.includes(term.toLowerCase())) {
            return false;
        }

        return true;
    }

    /**
     * A human-readable reason why the TUI cannot run, or `null` if it can.
     */
    getUnsupportedReason(): string | null {
        if (!process.stdout.isTTY) {
            return 'standard output is not a terminal (output is redirected or piped)';
        }
        if (!process.stdin.isTTY) {
            return 'standard input is not a terminal (input is redirected or piped)';
        }
        const term = this.env().TERM;
        if (!term && !this.isWindows()) {
            return 'the TERM environment variable is not set';
        }
        if (term && ['dumb', 'unknown'].includes(term.toLowerCase())) {
            return `the terminal type "${term}" does not support interactive mode`;
        }
        return null;
    }

    /**
     * Restore terminal to original state
     */
    restore(): void {
        if (this.currentState.bracketedPaste) {
            this.disableBracketedPaste();
        }

        if (this.currentState.mouseEnabled) {
            this.disableMouse();
        }

        if (this.currentState.alternateScreen) {
            this.exitAlternateScreen();
        }

        if (!this.currentState.cursorVisible) {
            this.showCursor();
        }

        if (this.currentState.rawMode) {
            this.disableRawMode();
        }

        // Reset any styling
        process.stdout.write(AnsiUtils.reset());
        activeControllers.delete(this);
    }

    /**
     * Get current terminal state
     */
    getState(): TerminalState {
        return { ...this.currentState };
    }

    /**
     * Get original terminal state
     */
    getOriginalState(): TerminalState {
        return { ...this.originalState };
    }

    private env(): Record<string, string | undefined> {
        return (process.env ?? {}) as Record<string, string | undefined>;
    }

    private isWindows(): boolean {
        return process.platform === 'win32';
    }

    private environmentSignature(): string {
        const env = this.env();
        return [
            env.TERM, env.COLORTERM, env.LANG, env.LC_ALL, env.LC_CTYPE,
            env.NO_COLOR, env.FORCE_COLOR, env.TERM_PROGRAM, env.WT_SESSION,
            env.ConEmuANSI, env.CI, process.platform
        ].map(v => v ?? '').join('|');
    }

    private detectTerminalKind(): TerminalKind {
        const env = this.env();
        const term = (env.TERM || '').toLowerCase();
        const program = (env.TERM_PROGRAM || '').toLowerCase();

        if (term === 'dumb') return 'dumb';
        if (env.WT_SESSION) return 'windows-terminal';
        if (env.ConEmuANSI === 'ON' || env.ConEmuPID) return 'conemu';
        if (program === 'vscode') return 'vscode';
        if (program === 'iterm.app') return 'iterm';
        if (program === 'apple_terminal') return 'apple-terminal';
        if (program === 'mintty' || env.MSYSTEM) return 'mintty';
        if (env.TMUX || term.startsWith('tmux')) return 'tmux';
        if (term.startsWith('screen')) return 'screen';
        if (term === 'linux') return 'linux-console';
        if (term.includes('xterm') || term.includes('rxvt') || term.includes('kitty') || term.includes('alacritty')) return 'xterm';
        if (this.isWindows()) return 'conhost';
        return 'unknown';
    }

    private detectColorSupport(): number {
        const env = this.env();

        // https://no-color.org
        if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') {
            return 0;
        }

        // FORCE_COLOR=0..3 (as used by chalk/supports-color)
        if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '') {
            const level = env.FORCE_COLOR === 'true' ? 1 : parseInt(env.FORCE_COLOR, 10);
            if (level === 0) return 0;
            if (level === 2) return 256;
            if (level >= 3) return 16777216;
            return 16;
        }

        const colorTerm = env.COLORTERM;
        const term = env.TERM || '';

        // Check for 24-bit color support
        if (colorTerm === 'truecolor' || colorTerm === '24bit') {
            return 16777216;
        }

        if (term === 'dumb') {
            return 0;
        }

        // Windows Terminal and VS Code support true color without COLORTERM
        const kind = this.detectTerminalKind();
        if (kind === 'windows-terminal' || kind === 'vscode' || kind === 'iterm') {
            return 16777216;
        }

        // Check for 256-color support
        if (term.includes('256')) {
            return 256;
        }

        // ConEmu and Windows 10+ conhost support 256 colors via VT
        if (kind === 'conemu' || (kind === 'conhost' && !term)) {
            return 256;
        }

        // Check for basic color support
        if (term.includes('color') || process.stdout.hasColors?.()) {
            return 16;
        }

        return 0; // No color support
    }

    private detectUnicodeSupport(): boolean {
        const env = this.env();
        if (this.isWindows()) {
            // Modern Windows terminals render Unicode; legacy conhost often does not
            const kind = this.detectTerminalKind();
            return kind === 'windows-terminal' || kind === 'vscode' || kind === 'conemu' || kind === 'mintty';
        }
        const lang = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
        if (lang) {
            return /utf-?8/i.test(lang);
        }
        // No locale set: assume UTF-8 on macOS terminals, ASCII elsewhere
        return this.detectTerminalKind() === 'iterm' || this.detectTerminalKind() === 'apple-terminal';
    }

    private detectMouseSupport(): boolean {
        const term = (this.env().TERM || '').toLowerCase();
        if (term.includes('xterm') || term.includes('screen') || term.includes('tmux') ||
            term.includes('rxvt') || term.includes('kitty') || term.includes('alacritty')) {
            return true;
        }
        const kind = this.detectTerminalKind();
        return kind === 'windows-terminal' || kind === 'vscode' || kind === 'iterm' || kind === 'conemu';
    }

    private detectAlternateScreenSupport(): boolean {
        const term = this.env().TERM || '';
        if (!term) {
            // Windows consoles support the alternate buffer since Windows 10
            return this.isWindows();
        }
        return !['dumb', 'unknown', 'linux'].includes(term.toLowerCase());
    }
}

import { CLI, Command } from '../cli';
import { TUI, type TUIOptions } from '../tui/tui';
import { Menu, type MenuItem } from '../tui/menu';
import { Dialog, type DialogOptions, type DialogResult } from '../tui/dialog';
import { TerminalController } from '../tui/terminal-controller';
import { ThemeManager, type Theme } from '../tui/theme';

/**
 * Mode of operation for the hybrid CLI.
 * - `cli`: plain command-line behaviour; TUI only with `-i`.
 * - `tui`: commands with a TUI version run interactively.
 * - `auto`: interactive when both stdin and stdout are terminals.
 */
export type CLIMode = 'cli' | 'tui' | 'auto';

/**
 * Options for hybrid CLI
 */
export interface HybridCLIOptions {
    defaultMode?: CLIMode;
    allowModeSwitch?: boolean;
    tuiEnabled?: boolean;
    /** Keep CLI output visible: do not switch to the alternate screen for TUIs. */
    preserveCliOutput?: boolean;
    /** Theme used by every TUI the CLI opens, for consistent branding. */
    theme?: Theme | string;
    /** Wait for Enter after a CLI command run from the interactive menu (default true). */
    pauseAfterCommand?: boolean;
}

/**
 * Context passed to TUI commands so they can share state with the rest of
 * the application and open TUIs with the CLI's settings.
 */
export interface HybridContext {
    cli: HybridCLI;
    /** Application state shared between CLI and TUI runs. */
    state: Map<string, any>;
    /** Mode the command was launched in. */
    mode: CLIMode;
    /** Create a TUI configured like the CLI (theme, screen handling). */
    createTUI(name?: string, options?: TUIOptions): TUI;
}

/**
 * State for managing CLI-TUI transitions
 */
interface CLIState {
    currentMode: CLIMode;
    tuiActive: boolean;
    currentTUI: TUI | null;
    terminalController: TerminalController | null;
    previousOutput: string[];
}

/**
 * Hybrid CLI class that supports both traditional CLI and TUI modes.
 *
 * ```ts
 * const cli = new HybridCLI('tool', '1.0.0', 'My tool');
 * cli.addHybridCommand(
 *     new Command('config', 'Edit config', (args, opts) => { ... }),
 *     new FormCommand('config', 'Edit config', fields, data => { ... })
 * );
 * await cli.parseAsync(process.argv.slice(2));
 * // `tool config --name x` runs the CLI action; `tool -i` opens a menu;
 * // `tool -i config` opens the form.
 * ```
 */
export class HybridCLI extends CLI {
    private options: Required<Omit<HybridCLIOptions, 'theme'>> & { theme?: Theme | string };
    private state: CLIState;
    private tuiCommands: Map<string, TUICommand>;
    private globalInteractiveFlag: boolean;
    private sharedState: Map<string, any>;
    private pending: Promise<void> = Promise.resolve();
    /** TUIs created through `createTUI`, to know whether one is on screen. */
    private createdTUIs = new Set<TUI>();

    constructor(
        name: string,
        version: string,
        description: string,
        options: HybridCLIOptions = {}
    ) {
        super(name, version, description);

        this.options = {
            defaultMode: options.defaultMode ?? 'cli',
            allowModeSwitch: options.allowModeSwitch ?? true,
            tuiEnabled: options.tuiEnabled ?? true,
            preserveCliOutput: options.preserveCliOutput ?? false,
            pauseAfterCommand: options.pauseAfterCommand ?? true,
            theme: options.theme
        };

        this.state = {
            currentMode: this.options.defaultMode,
            tuiActive: false,
            currentTUI: null,
            terminalController: null,
            previousOutput: []
        };

        this.tuiCommands = new Map();
        this.globalInteractiveFlag = false;
        this.sharedState = new Map();

        // Add global interactive flag
        this.addGlobalOption({
            short: 'i',
            long: 'interactive',
            description: 'Launch in interactive TUI mode'
        });
    }

    // ------------------------------------------------------------------
    // Mode and state
    // ------------------------------------------------------------------

    /**
     * Get current mode
     */
    getCurrentMode(): CLIMode {
        return this.state.currentMode;
    }

    /**
     * Set operating mode
     */
    setMode(mode: CLIMode): void {
        if (!this.options.allowModeSwitch) {
            console.warn('Mode switching is disabled');
            return;
        }

        if (mode === 'tui' && !this.options.tuiEnabled) {
            console.warn('TUI mode is disabled');
            return;
        }

        const previousMode = this.state.currentMode;
        this.state.currentMode = mode;

        // Handle transition
        if (previousMode === 'tui' && mode !== 'tui') {
            this.exitTUIMode();
        }
    }

    /**
     * Whether a TUI is currently on screen.
     */
    isTUIActive(): boolean {
        return this.state.tuiActive;
    }

    /**
     * Application state shared by CLI actions and TUI commands. It survives
     * switching between modes, so a value set in one TUI command can be read
     * by a later CLI command and vice versa.
     */
    getSharedState(): Map<string, any> {
        return this.sharedState;
    }

    /**
     * Read a shared state value.
     */
    getStateValue<T = any>(key: string, defaultValue?: T): T | undefined {
        return this.sharedState.has(key) ? this.sharedState.get(key) : defaultValue;
    }

    /**
     * Store a shared state value.
     */
    setStateValue(key: string, value: any): void {
        this.sharedState.set(key, value);
    }

    /**
     * Whether interactive UI should be used in the current mode and terminal.
     */
    private shouldUseTUI(): boolean {
        if (!this.options.tuiEnabled) return false;
        const isTTY = !!(process.stdout?.isTTY && process.stdin?.isTTY);
        if (this.state.currentMode === 'tui') return isTTY;
        if (this.state.currentMode === 'auto') return isTTY;
        return false;
    }

    /**
     * Create a TUI that uses the CLI's theme and screen settings and does
     * not exit the process on Ctrl+C or Escape.
     */
    createTUI(name: string = this.name, options: TUIOptions = {}): TUI {
        const tui = new TUI(name, this.version, this.description, {
            exitProcess: false,
            alternateScreen: !this.options.preserveCliOutput,
            theme: this.options.theme,
            ...options
        });
        this.createdTUIs.add(tui);
        tui.onStop?.(() => this.createdTUIs.delete(tui));
        return tui;
    }

    /**
     * Whether a TUI opened by this CLI is currently running. Dialogs are only
     * shown as their own TUI when none is, so they never stack.
     */
    isTUIRunning(): boolean {
        for (const tui of this.createdTUIs) {
            if (tui.isRunning?.()) return true;
        }
        return false;
    }

    private createContext(mode: CLIMode): HybridContext {
        return {
            cli: this,
            state: this.sharedState,
            mode,
            createTUI: (name?: string, options?: TUIOptions) => this.createTUI(name, options)
        };
    }

    // ------------------------------------------------------------------
    // Commands
    // ------------------------------------------------------------------

    /**
     * Add a command with optional TUI support
     */
    addHybridCommand(command: Command, tuiCommand?: TUICommand): void {
        this.addCommand(command);

        if (tuiCommand) {
            this.tuiCommands.set(command.name, tuiCommand);
        }
    }

    /**
     * The TUI version of a command, if registered.
     */
    getTUICommand(name: string): TUICommand | undefined {
        return this.tuiCommands.get(name);
    }

    /**
     * Parse arguments with hybrid mode support.
     *
     * Synchronous CLI commands run before this returns. Interactive work
     * (menus, TUI commands) continues asynchronously; use `parseAsync` to
     * wait for it.
     */
    parse(args: string[]): void {
        const result = this.dispatch(args);
        if (result && typeof (result as Promise<void>).then === 'function') {
            this.pending = (result as Promise<void>).catch(error => {
                this.exitTUIMode();
                console.error(error instanceof Error ? error.message : error);
                if (typeof process !== 'undefined') process.exitCode = 1;
            });
        }
    }

    /**
     * Parse arguments and wait until the command (CLI or TUI) has finished.
     */
    async parseAsync(args: string[]): Promise<void> {
        try {
            await this.dispatch(args);
        } finally {
            this.exitTUIMode();
        }
    }

    /**
     * Resolves when work started by the last `parse()` call has finished.
     */
    whenIdle(): Promise<void> {
        return this.pending;
    }

    private dispatch(args: string[]): void | Promise<void> {
        // Check for global interactive flag
        this.globalInteractiveFlag = args.includes('-i') || args.includes('--interactive');

        if (this.globalInteractiveFlag && this.options.tuiEnabled) {
            // Remove the interactive flag from args
            args = args.filter(arg => arg !== '-i' && arg !== '--interactive');

            // Switch to TUI mode for this execution
            const previousMode = this.state.currentMode;
            this.state.currentMode = 'tui';
            const restore = () => { this.state.currentMode = previousMode; };

            let result: void | Promise<void>;
            try {
                if (args.length === 0 || !this.getCommand(args[0])) {
                    // Launch interactive command menu
                    result = this.launchInteractiveMenu();
                } else {
                    // Execute specific command in TUI mode
                    result = this.executeHybridCommand(args);
                }
            } catch (error) {
                restore();
                throw error;
            }

            if (result && typeof (result as Promise<void>).then === 'function') {
                return (result as Promise<void>).finally(restore);
            }
            restore();
            return result;
        }

        if (this.state.currentMode !== 'cli' && args.length > 0 && this.getCommand(args[0])) {
            return this.executeHybridCommand(args);
        }

        // Normal CLI execution
        return super.parse(args);
    }

    /**
     * Execute a command in hybrid mode
     */
    private executeHybridCommand(args: string[]): void | Promise<void> {
        const [commandName, ...commandArgs] = args;
        const command = this.getCommand(commandName);

        if (!command) {
            console.log(`Unknown command: ${commandName}`);
            this.showHelp();
            return;
        }

        const tuiCommand = this.tuiCommands.get(commandName);
        const mode = this.state.currentMode;
        const interactive = mode === 'tui' || (mode === 'auto' && !!process.stdout?.isTTY && !!process.stdin?.isTTY);

        if (interactive && tuiCommand && !commandArgs.includes('-h') && !commandArgs.includes('--help')) {
            return this.runTUICommand(tuiCommand, commandArgs);
        }

        // Execute in CLI mode
        return command.parseArgs(commandArgs);
    }

    /**
     * Run a TUI command with this CLI's context.
     */
    async runTUICommand(tuiCommand: TUICommand, args: string[] = []): Promise<void> {
        this.enterTUIMode();
        try {
            await tuiCommand.execute(args, this.state.terminalController!, this.createContext(this.state.currentMode));
        } finally {
            this.exitTUIMode();
        }
    }

    /**
     * Show a menu of all commands and run the chosen one, returning to the
     * menu afterwards until the user picks Exit or presses Escape.
     */
    private async launchInteractiveMenu(): Promise<void> {
        if (!this.options.tuiEnabled) {
            console.error('TUI mode is not enabled');
            return;
        }

        const terminal = new TerminalController();
        if (!terminal.isTUISupported()) {
            // Non-interactive environment: show regular help instead
            const reason = terminal.getUnsupportedReason();
            console.error(`Interactive mode is not available${reason ? `: ${reason}` : ''}.`);
            this.showHelp();
            return;
        }

        let lastCommand: string | undefined;

        while (true) {
            const choice = await this.showCommandMenu(lastCommand);
            if (!choice) break;
            lastCommand = choice.name;

            const tuiCommand = this.tuiCommands.get(choice.name);
            if (tuiCommand) {
                await this.runTUICommand(tuiCommand, []);
            } else {
                await this.runCLICommandFromMenu(choice);
            }
        }
    }

    /**
     * Show the command menu once. Resolves with the chosen command, or null
     * for Exit / Escape / Ctrl+C.
     */
    private showCommandMenu(selectedName?: string): Promise<Command | null> {
        const tui = this.createTUI();
        this.state.currentTUI = tui;

        const menuItems: MenuItem[] = this.commands.map(cmd => ({
            id: cmd.name,
            label: cmd.name,
            description: cmd.description,
            value: cmd
        }));
        menuItems.push({ id: '__separator', label: '', separator: true });
        menuItems.push({
            id: 'exit',
            label: 'Exit',
            description: 'Exit the application',
            value: null
        });

        const menu = new Menu('main-menu', menuItems, {
            title: `${this.name} - Interactive Mode`,
            showBorder: true,
            showDescriptions: true,
            showShortcuts: false
        });
        if (selectedName) {
            const index = menuItems.findIndex(item => item.id === selectedName);
            if (index !== -1) menu.setSelectedIndex(index);
        }

        return new Promise<Command | null>((resolve, reject) => {
            let choice: Command | null = null;

            menu.setOnSelect((item) => {
                choice = item.id === 'exit' ? null : (item.value as Command);
                tui.stop();
            });
            menu.setOnCancel(() => {
                choice = null;
                tui.stop();
            });

            tui.setRootComponent(menu);
            this.state.tuiActive = true;
            tui.run().then(() => {
                this.state.tuiActive = false;
                this.state.currentTUI = null;
                resolve(choice);
            }, (error) => {
                this.state.tuiActive = false;
                this.state.currentTUI = null;
                reject(error);
            });
        });
    }

    /**
     * Run a plain CLI command from the interactive menu: leave the TUI, let
     * the command print normally, then wait for Enter before returning.
     */
    private async runCLICommandFromMenu(command: Command): Promise<void> {
        const confirmed = await this.showDialog({
            type: 'confirm',
            title: command.name,
            message: `Run "${command.name}"?\n\n${command.description}`,
            buttons: 'ok-cancel'
        });
        if (confirmed.buttonId !== 'ok') return;

        console.log(`\n$ ${this.name} ${command.name}\n`);
        try {
            await command.parseArgs([]);
        } catch (error) {
            console.error(error instanceof Error ? error.message : error);
        }

        if (this.options.pauseAfterCommand && process.stdin?.isTTY) {
            await this.readLine('\nPress Enter to return to the menu...');
        }
    }

    // ------------------------------------------------------------------
    // Terminal mode tracking
    // ------------------------------------------------------------------

    /**
     * Enter TUI mode. Terminal setup itself is done by each TUI; this tracks
     * the mode and provides a terminal controller to TUI commands.
     */
    private enterTUIMode(): void {
        if (this.state.tuiActive) return;

        if (this.options.preserveCliOutput) {
            this.state.previousOutput = [];
        }

        this.state.terminalController = new TerminalController();
        if (this.options.theme) {
            ThemeManager.getInstance().setTheme(this.options.theme);
        }
        this.state.tuiActive = true;
    }

    /**
     * Exit TUI mode
     */
    private exitTUIMode(): void {
        if (!this.state.tuiActive) return;

        // Clean up current TUI if exists
        if (this.state.currentTUI) {
            this.state.currentTUI.stop();
            this.state.currentTUI = null;
        }

        // Restore terminal state
        if (this.state.terminalController) {
            this.state.terminalController.restore();
            this.state.terminalController = null;
        }

        // Restore previous output if needed
        if (this.options.preserveCliOutput && this.state.previousOutput.length > 0) {
            this.state.previousOutput.forEach(line => console.log(line));
        }

        this.state.tuiActive = false;
    }

    // ------------------------------------------------------------------
    // Dialogs (TUI with a plain-text fallback)
    // ------------------------------------------------------------------

    /**
     * Show a dialog in its own TUI and resolve with the result.
     * Ctrl+C or Escape resolve as cancelled.
     */
    async showDialog(options: DialogOptions): Promise<DialogResult> {
        const tui = this.createTUI(options.title ?? 'dialog', { exitOnEscape: false });
        const dialog = new Dialog('hybrid-dialog', { overlay: false, ...options });

        return new Promise<DialogResult>((resolve, reject) => {
            let result: DialogResult = { buttonId: 'cancel', cancelled: true };
            dialog.setOnResult((r) => {
                result = r;
                tui.stop();
            });
            tui.setRootComponent(dialog);
            dialog.show();
            tui.run().then(() => resolve(result), reject);
        });
    }

    /**
     * Read one line from stdin (used for the plain-text fallbacks).
     */
    private async readLine(question: string): Promise<string | null> {
        if (!process.stdin?.isTTY) return null;
        const readline = await import('node:readline/promises');
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try {
            return await rl.question(question);
        } finally {
            rl.close();
        }
    }

    /**
     * Ask a yes/no question. Uses a TUI dialog in interactive mode, a text
     * prompt otherwise. Without a terminal to ask, resolves to `defaultValue`.
     */
    async confirm(message: string, title: string = 'Confirm', defaultValue: boolean = true): Promise<boolean> {
        if (this.shouldUseTUI() && !this.isTUIRunning()) {
            const result = await this.showDialog({ type: 'confirm', title, message, buttons: 'yes-no' });
            return result.buttonId === 'yes';
        }

        console.log(`${title}: ${message} (y/n)`);
        const answer = await this.readLine('> ');
        if (answer === null || answer.trim() === '') return defaultValue;
        return /^y(es)?$/i.test(answer.trim());
    }

    /**
     * Ask for a line of text. Resolves to null if cancelled; without a
     * terminal to ask, resolves to `defaultValue` (or null).
     */
    async prompt(message: string, title: string = 'Input', defaultValue?: string): Promise<string | null> {
        if (this.shouldUseTUI() && !this.isTUIRunning()) {
            const result = await this.showDialog({
                type: 'prompt',
                title,
                message,
                inputDefaultValue: defaultValue,
                buttons: 'ok-cancel'
            });
            return result.buttonId === 'ok' ? (result.inputValue ?? '') : null;
        }

        console.log(`${title}: ${message}`);
        const answer = await this.readLine(defaultValue ? `[${defaultValue}] > ` : '> ');
        if (answer === null) return defaultValue || null;
        return answer === '' ? (defaultValue ?? '') : answer;
    }

    /**
     * Show a message and wait for acknowledgement in interactive mode.
     */
    async alert(message: string, title: string = 'Alert'): Promise<void> {
        if (this.shouldUseTUI() && !this.isTUIRunning()) {
            await this.showDialog({ type: 'alert', title, message, buttons: 'ok' });
            return;
        }

        console.log(`${title}: ${message}`);
    }

    /**
     * Clean up on exit
     */
    dispose(): void {
        this.exitTUIMode();
    }
}

/**
 * Base class for TUI commands: the interactive version of a CLI command.
 */
export abstract class TUICommand {
    name: string;
    description: string;

    constructor(name: string, description: string) {
        this.name = name;
        this.description = description;
    }

    /**
     * Create the TUI this command runs in. Uses the hybrid CLI's settings
     * when run through one, and does not exit the process on Ctrl+C/Escape.
     */
    protected createTUI(context?: HybridContext, options: TUIOptions = {}): TUI {
        if (context) return context.createTUI(this.name, options);
        return new TUI(this.name, '1.0.0', this.description, { exitProcess: false, ...options });
    }

    /**
     * Execute the command in TUI mode. Resolve when the interaction is done.
     */
    abstract execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> | void;
}

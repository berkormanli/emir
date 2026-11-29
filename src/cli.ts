/**
 * A command-line option such as `-o, --output <value>`.
 */
export interface Option {
    /** Single-letter flag, used as `-x`. */
    short?: string;
    /** Long flag name, used as `--name`; also the key in the parsed options object. */
    long: string;
    description: string;
    /** Whether the option takes a value (`--name value`). Flags without a value parse as `true`. */
    hasValue?: boolean;
    /** Value used when the option is not given. */
    defaultValue?: any;
}

/**
 * Action run for a command, with the positional arguments and parsed options.
 * It may return a promise, which `parseArgs` passes back to the caller.
 */
export type CommandAction = (args: string[], options: Record<string, any>) => void | Promise<void>;

/**
 * A named sub-command of a CLI, e.g. `build` in `mytool build --watch`.
 */
export class Command {
    name: string;
    description: string;
    action: CommandAction;
    args: string[] = [];
    options: Option[] = [];

    constructor(name: string, description: string, action: CommandAction) {
        this.name = name;
        this.description = description;
        this.action = action;
    }

    /**
     * Register an option for this command.
     */
    addOption(option: Option): void {
        this.options.push(option);
    }

    /**
     * Parse the arguments that follow the command name and run the action.
     * `-h` / `--help` prints the command help instead. Returns whatever the
     * action returns, so async actions can be awaited.
     */
    parseArgs(args: string[]): void | Promise<void> {
        // Check for help flag first
        if (args.includes('-h') || args.includes('--help')) {
            this.showHelp();
            return;
        }

        const { parsedArgs, parsedOptions } = this.parseArgsAndOptions(args);
        this.args = parsedArgs;
        return this.action(this.args, parsedOptions);
    }

    /**
     * Print usage and options for this command.
     */
    showHelp(): void {
        console.log(`${this.name}: ${this.description}\n`);
        console.log(`Usage: ${this.name} [options] [arguments]`);

        if (this.options.length > 0) {
            console.log("\nOptions:");
            this.options.forEach(option => {
                const shortFlag = option.short ? `-${option.short}, ` : '';
                const longFlag = `--${option.long}`;
                const valueIndicator = option.hasValue ? ' <value>' : '';
                const defaultValue = option.defaultValue !== undefined ? ` (default: ${option.defaultValue})` : '';
                console.log(`  ${shortFlag}${longFlag}${valueIndicator}\t\t${option.description}${defaultValue}`);
            });
        }
    }

    private parseArgsAndOptions(args: string[]): { parsedArgs: string[], parsedOptions: Record<string, any> } {
        const parsedArgs: string[] = [];
        const parsedOptions: Record<string, any> = {};

        // Set default values
        this.options.forEach(option => {
            if (option.defaultValue !== undefined) {
                parsedOptions[option.long] = option.defaultValue;
            }
        });

        for (let i = 0; i < args.length; i++) {
            const arg = args[i];

            if (arg === '--') {
                // Everything after `--` is positional
                parsedArgs.push(...args.slice(i + 1));
                break;
            } else if (arg.startsWith('--')) {
                // Support both `--name value` and `--name=value`
                const [optionName, inlineValue] = arg.slice(2).split(/=(.*)/s, 2);
                const option = this.options.find(opt => opt.long === optionName);

                if (option) {
                    if (option.hasValue) {
                        parsedOptions[option.long] = inlineValue !== undefined ? inlineValue : (args[++i] || '');
                    } else {
                        parsedOptions[option.long] = true;
                    }
                }
            } else if (arg.startsWith('-') && arg.length === 2) {
                const shortName = arg.slice(1);
                const option = this.options.find(opt => opt.short === shortName);

                if (option) {
                    if (option.hasValue) {
                        parsedOptions[option.long] = args[++i] || '';
                    } else {
                        parsedOptions[option.long] = true;
                    }
                }
            } else {
                parsedArgs.push(arg);
            }
        }

        return { parsedArgs, parsedOptions };
    }
}

/**
 * A command-line application made of commands and global options.
 *
 * ```ts
 * const cli = new CLI('mytool', '1.0.0', 'Does things');
 * cli.addCommand(new Command('greet', 'Say hello', (args) => console.log('Hello', args[0])));
 * cli.parse(process.argv.slice(2));
 * ```
 */
export class CLI {
    commands: Command[] = [];
    name: string;
    version: string;
    description: string;
    globalOptions: Option[] = [];

    constructor(name: string, version: string, description: string) {
        this.name = name;
        this.version = version;
        this.description = description;

        // Add default global options
        this.addGlobalOption({
            short: 'v',
            long: 'version',
            description: 'Show version number'
        });

        this.addGlobalOption({
            short: 'h',
            long: 'help',
            description: 'Show help message'
        });
    }

    /**
     * Register a command.
     */
    addCommand(command: Command): void {
        this.commands.push(command);
    }

    /**
     * Register an option shown in the global help.
     */
    addGlobalOption(option: Option): void {
        this.globalOptions.push(option);
    }

    /**
     * Find a registered command by name.
     */
    getCommand(name: string): Command | undefined {
        return this.commands.find(cmd => cmd.name === name);
    }

    /**
     * Parse command-line arguments (usually `process.argv.slice(2)`) and run
     * the matching command. Returns the command's result so async actions
     * can be awaited.
     */
    parse(args: string[]): void | Promise<void> {
        const [commandName, ...commandArgs] = args;

        // If no command provided, check for global options
        if (!commandName) {
            this.showHelp();
            return;
        }

        // Check for global options when no command is provided or command doesn't exist
        if (!this.getCommand(commandName)) {
            if (args.includes('-v') || args.includes('--version')) {
                this.showVersion();
                return;
            }

            if (args.includes('-h') || args.includes('--help')) {
                this.showHelp();
                return;
            }

            console.log(`Unknown command: ${commandName}`);
            this.showHelp();
            return;
        }

        const command = this.getCommand(commandName);
        if (command) {
            return command.parseArgs(commandArgs);
        }
    }

    /**
     * Print the name and version.
     */
    showVersion(): void {
        console.log(`${this.name} v${this.version}`);
    }

    /**
     * Print usage, commands and global options.
     */
    showHelp(): void {
        console.log(`${this.name}: ${this.description}\n`);
        console.log("Usage: <command> [options]");

        if (this.commands.length > 0) {
            console.log("\nCommands:");
            this.commands.forEach(command => {
                console.log(`  ${command.name}\t\t${command.description}`);
            });
        }

        if (this.globalOptions.length > 0) {
            console.log("\nGlobal Options:");
            this.globalOptions.forEach(option => {
                const shortFlag = option.short ? `-${option.short}, ` : '';
                const longFlag = `--${option.long}`;
                const valueIndicator = option.hasValue ? ' <value>' : '';
                console.log(`  ${shortFlag}${longFlag}${valueIndicator}\t\t${option.description}`);
            });
        }
    }

    /**
     * Print the help of one command.
     */
    showCommandHelp(commandName: string): void {
        const command = this.getCommand(commandName);

        if (!command) {
            console.log(`Unknown command: ${commandName}`);
            return;
        }

        command.showHelp();
    }
}

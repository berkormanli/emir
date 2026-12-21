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
    /** Whether the option must be provided. */
    required?: boolean;
    /** Collect repeated occurrences into an array of values. */
    multiple?: boolean;
}

/**
 * Options controlling CLI and Command parsing behavior.
 */
export interface CLIOptions {
    /** Report an error instead of ignoring unknown flags. Default: false. */
    strictOptions?: boolean;
}

/**
 * Action run for a command, with the positional arguments and parsed options.
 * It may return a promise, which `parseArgs` passes back to the caller.
 */
export type CommandAction = (args: string[], options: Record<string, any>) => void | Promise<void>;

/**
 * Split argv at the first `--` terminator.
 */
function splitPassthrough(args: string[]): { flagsAndArgs: string[]; passthrough: string[] } {
    const index = args.indexOf('--');
    if (index === -1) {
        return { flagsAndArgs: args, passthrough: [] };
    }
    return {
        flagsAndArgs: args.slice(0, index),
        passthrough: args.slice(index + 1)
    };
}

function setOptionValue(target: Record<string, any>, option: Option, value: any, seenMultiple: Set<string>): void {
    if (option.multiple) {
        if (!seenMultiple.has(option.long)) {
            target[option.long] = [];
            seenMultiple.add(option.long);
        }
        target[option.long].push(value);
    } else {
        target[option.long] = value;
    }
}

/**
 * A named sub-command of a CLI, e.g. `build` in `mytool build --watch`.
 */
export class Command {
    name: string;
    description: string;
    action: CommandAction;
    args: string[] = [];
    options: Option[] = [];
    strictOptions: boolean;

    constructor(name: string, description: string, action: CommandAction, cliOptions: CLIOptions = {}) {
        this.name = name;
        this.description = description;
        this.action = action;
        this.strictOptions = cliOptions.strictOptions ?? false;
    }

    /**
     * Register an option for this command.
     */
    addOption(option: Option): void {
        this.options.push(option);
    }

    /**
     * Parse the arguments that follow the command name and run the action.
     * `-h` / `--help` (before `--`) prints the command help instead. Returns
     * whatever the action returns, so async actions can be awaited.
     */
    parseArgs(args: string[], globalOptions: Option[] = [], preParsedGlobalOptions: Record<string, any> = {}, cliOptions: CLIOptions = {}): void | Promise<void> {
        const { flagsAndArgs, passthrough } = splitPassthrough(args);

        // Check for help flag before `--` only
        if (flagsAndArgs.includes('-h') || flagsAndArgs.includes('--help')) {
            this.showHelp();
            return;
        }

        const strict = cliOptions.strictOptions ?? this.strictOptions;
        const { parsedArgs, parsedOptions, errors } = this.parseArgsAndOptions(
            flagsAndArgs,
            passthrough,
            globalOptions,
            preParsedGlobalOptions,
            strict
        );

        if (errors.length > 0) {
            for (const error of errors) {
                console.error(error);
            }
            if (typeof process !== 'undefined') process.exitCode = 1;
            return;
        }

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
                const required = option.required ? ' (required)' : '';
                console.log(`  ${shortFlag}${longFlag}${valueIndicator}\t\t${option.description}${defaultValue}${required}`);
            });
        }
    }

    private parseArgsAndOptions(
        args: string[],
        passthrough: string[],
        globalOptions: Option[],
        preParsedGlobalOptions: Record<string, any>,
        strict: boolean
    ): { parsedArgs: string[]; parsedOptions: Record<string, any>; errors: string[] } {
        const parsedArgs: string[] = [];
        const parsedOptions: Record<string, any> = {};
        const errors: string[] = [];
        const seenMultiple = new Set<string>();
        const providedKeys = new Set<string>(Object.keys(preParsedGlobalOptions));

        // Apply global defaults first, then command defaults, then pre-parsed global values
        const applyDefault = (option: Option) => {
            if (option.defaultValue !== undefined) {
                parsedOptions[option.long] = option.defaultValue;
            }
        };
        globalOptions.forEach(applyDefault);
        this.options.forEach(applyDefault);

        for (const [key, value] of Object.entries(preParsedGlobalOptions)) {
            parsedOptions[key] = value;
            if (Array.isArray(value)) {
                seenMultiple.add(key);
            }
        }

        const findOption = (predicate: (opt: Option) => boolean): Option | undefined => {
            // Command options take precedence over global options
            return this.options.find(predicate) ?? globalOptions.find(predicate);
        };

        for (let i = 0; i < args.length; i++) {
            const arg = args[i];

            if (arg.startsWith('--no-') && arg.length > 5) {
                const optionName = arg.slice(5);
                const option = findOption(opt => opt.long === optionName && !opt.hasValue);
                if (option) {
                    parsedOptions[option.long] = false;
                    providedKeys.add(option.long);
                    continue;
                }
                if (strict) {
                    errors.push(`Unknown option: ${arg}`);
                }
                continue;
            }

            if (arg.startsWith('--') && arg.length > 2) {
                // Support both `--name value` and `--name=value`
                const [optionName, inlineValue] = arg.slice(2).split(/=(.*)/s, 2);
                const option = findOption(opt => opt.long === optionName);

                if (option) {
                    providedKeys.add(option.long);
                    if (option.hasValue) {
                        const value = inlineValue !== undefined ? inlineValue : (args[++i] ?? '');
                        setOptionValue(parsedOptions, option, value, seenMultiple);
                    } else {
                        parsedOptions[option.long] = inlineValue === undefined ? true : inlineValue !== 'false';
                    }
                } else if (strict) {
                    errors.push(`Unknown option: --${optionName}`);
                }
            } else if (arg.startsWith('-') && arg.length > 1) {
                const flags = arg.slice(1);
                if (flags.length === 1) {
                    const option = findOption(opt => opt.short === flags);
                    if (option) {
                        providedKeys.add(option.long);
                        if (option.hasValue) {
                            const value = args[++i] ?? '';
                            setOptionValue(parsedOptions, option, value, seenMultiple);
                        } else {
                            parsedOptions[option.long] = true;
                        }
                    } else if (strict) {
                        errors.push(`Unknown option: -${flags}`);
                    }
                } else {
                    // Combined short flags, e.g. `-abc` or `-wo dist`
                    for (let j = 0; j < flags.length; j++) {
                        const shortName = flags[j];
                        const option = findOption(opt => opt.short === shortName);
                        if (!option) {
                            if (strict) {
                                errors.push(`Unknown option: -${shortName}`);
                            }
                            continue;
                        }
                        providedKeys.add(option.long);
                        if (option.hasValue) {
                            const remainder = flags.slice(j + 1);
                            const value = remainder.length > 0 ? remainder : (args[++i] ?? '');
                            setOptionValue(parsedOptions, option, value, seenMultiple);
                            break;
                        }
                        parsedOptions[option.long] = true;
                    }
                }
            } else {
                parsedArgs.push(arg);
            }
        }

        // Everything after `--` is always positional
        parsedArgs.push(...passthrough);

        // Validate required options (command options checked against parsedOptions)
        for (const option of this.options) {
            if (option.required && !providedKeys.has(option.long) && parsedOptions[option.long] === undefined) {
                errors.push(`Missing required option: --${option.long}`);
            }
        }

        return { parsedArgs, parsedOptions, errors };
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
    strictOptions: boolean;
    private parsedGlobalOptions: Record<string, any> = {};

    constructor(name: string, version: string, description: string, options: CLIOptions = {}) {
        this.name = name;
        this.version = version;
        this.description = description;
        this.strictOptions = options.strictOptions ?? false;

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
     * Register an option shown in the global help and parsed across commands.
     */
    addGlobalOption(option: Option): void {
        this.globalOptions.push(option);
    }

    /**
     * Return global option values parsed during the most recent `parse()` call.
     */
    getGlobalOptionValues(): Record<string, any> {
        return { ...this.parsedGlobalOptions };
    }

    /**
     * Find a registered command by name.
     */
    getCommand(name: string): Command | undefined {
        return this.commands.find(cmd => cmd.name === name);
    }

    /**
     * Extract global flags placed before the command name, returning the
     * remaining arguments starting at the command name (if any).
     */
    protected extractLeadingGlobalOptions(args: string[]): {
        globalValues: Record<string, any>;
        remaining: string[];
        errors: string[];
    } {
        const { flagsAndArgs, passthrough } = splitPassthrough(args);
        const globalValues: Record<string, any> = {};
        const remaining: string[] = [];
        const errors: string[] = [];
        const seenMultiple = new Set<string>();

        const findGlobal = (predicate: (opt: Option) => boolean): Option | undefined =>
            this.globalOptions.find(predicate);

        let i = 0;
        while (i < flagsAndArgs.length) {
            const arg = flagsAndArgs[i];

            if (arg.startsWith('--no-') && arg.length > 5) {
                const optionName = arg.slice(5);
                const option = findGlobal(opt => opt.long === optionName && !opt.hasValue);
                if (option) {
                    globalValues[option.long] = false;
                    i++;
                    continue;
                }
                if (this.strictOptions) {
                    errors.push(`Unknown option: ${arg}`);
                    i++;
                    continue;
                }
                break;
            }

            if (arg.startsWith('--') && arg.length > 2) {
                const [optionName, inlineValue] = arg.slice(2).split(/=(.*)/s, 2);
                const option = findGlobal(opt => opt.long === optionName);
                if (option) {
                    if (option.hasValue) {
                        const value = inlineValue !== undefined ? inlineValue : (flagsAndArgs[++i] ?? '');
                        setOptionValue(globalValues, option, value, seenMultiple);
                    } else {
                        globalValues[option.long] = inlineValue === undefined ? true : inlineValue !== 'false';
                    }
                    i++;
                    continue;
                }
                break;
            }

            if (arg.startsWith('-') && arg.length > 1) {
                const flags = arg.slice(1);
                if (flags.length === 1) {
                    const option = findGlobal(opt => opt.short === flags);
                    if (option) {
                        if (option.hasValue) {
                            const value = flagsAndArgs[++i] ?? '';
                            setOptionValue(globalValues, option, value, seenMultiple);
                        } else {
                            globalValues[option.long] = true;
                        }
                        i++;
                        continue;
                    }
                    break;
                }
                // Check whether all leading short flags match global options
                let allKnown = true;
                for (let j = 0; j < flags.length; j++) {
                    const opt = findGlobal(o => o.short === flags[j]);
                    if (!opt) {
                        allKnown = false;
                        break;
                    }
                    if (opt.hasValue) break;
                }
                if (!allKnown) break;

                for (let j = 0; j < flags.length; j++) {
                    const opt = findGlobal(o => o.short === flags[j])!;
                    if (opt.hasValue) {
                        const remainder = flags.slice(j + 1);
                        const value = remainder.length > 0 ? remainder : (flagsAndArgs[++i] ?? '');
                        setOptionValue(globalValues, opt, value, seenMultiple);
                        break;
                    }
                    globalValues[opt.long] = true;
                }
                i++;
                continue;
            }

            break;
        }

        remaining.push(...flagsAndArgs.slice(i));
        if (passthrough.length > 0) {
            remaining.push('--', ...passthrough);
        }

        return { globalValues, remaining, errors };
    }

    /**
     * Parse command-line arguments (usually `process.argv.slice(2)`) and run
     * the matching command. Returns the command's result so async actions
     * can be awaited.
     */
    parse(args: string[]): void | Promise<void> {
        const { globalValues, remaining, errors } = this.extractLeadingGlobalOptions(args);
        this.parsedGlobalOptions = globalValues;

        if (errors.length > 0) {
            for (const error of errors) {
                console.error(error);
            }
            if (typeof process !== 'undefined') process.exitCode = 1;
            return;
        }

        const [commandName, ...commandArgs] = remaining;

        if (globalValues.version && !commandName) {
            this.showVersion();
            return;
        }

        if (globalValues.help && !commandName) {
            this.showHelp();
            return;
        }

        // If no command provided, show help
        if (!commandName) {
            this.showHelp();
            return;
        }

        const command = this.getCommand(commandName);
        if (!command) {
            const { flagsAndArgs } = splitPassthrough(remaining);
            if (globalValues.version || flagsAndArgs.includes('-v') || flagsAndArgs.includes('--version')) {
                this.showVersion();
                return;
            }

            if (globalValues.help || flagsAndArgs.includes('-h') || flagsAndArgs.includes('--help')) {
                this.showHelp();
                return;
            }

            console.error(`Unknown command: ${commandName}`);
            if (typeof process !== 'undefined') process.exitCode = 1;
            this.showHelp();
            return;
        }

        return command.parseArgs(commandArgs, this.globalOptions, globalValues, {
            strictOptions: this.strictOptions
        });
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
                const defaultValue = option.defaultValue !== undefined ? ` (default: ${option.defaultValue})` : '';
                console.log(`  ${shortFlag}${longFlag}${valueIndicator}\t\t${option.description}${defaultValue}`);
            });
        }
    }

    /**
     * Print the help of one command.
     */
    showCommandHelp(commandName: string): void {
        const command = this.getCommand(commandName);

        if (!command) {
            console.error(`Unknown command: ${commandName}`);
            if (typeof process !== 'undefined') process.exitCode = 1;
            return;
        }

        command.showHelp();
    }
}

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CLI, Command } from '../../src/cli';
import * as entry from '../../src/index';

describe('Command', () => {
    let action: ReturnType<typeof vi.fn>;
    let command: Command;

    beforeEach(() => {
        action = vi.fn();
        command = new Command('build', 'Build things', action);
        command.addOption({ short: 'o', long: 'output', description: 'Output dir', hasValue: true, defaultValue: 'dist' });
        command.addOption({ short: 'w', long: 'watch', description: 'Watch' });
    });

    it('parses --name=value', () => {
        command.parseArgs(['--output=out', 'src']);
        expect(action).toHaveBeenCalledWith(['src'], { output: 'out' });
    });

    it('keeps "=" inside inline values', () => {
        command.parseArgs(['--output=a=b']);
        expect(action).toHaveBeenCalledWith([], { output: 'a=b' });
    });

    it('parses --name value', () => {
        command.parseArgs(['--output', 'out']);
        expect(action).toHaveBeenCalledWith([], { output: 'out' });
    });

    it('parses short flags with and without values', () => {
        command.parseArgs(['-w', '-o', 'build', 'file']);
        expect(action).toHaveBeenCalledWith(['file'], { output: 'build', watch: true });
    });

    it('applies defaults', () => {
        command.parseArgs([]);
        expect(action).toHaveBeenCalledWith([], { output: 'dist' });
    });

    it('treats everything after -- as positional', () => {
        command.parseArgs(['a', '--', '--watch', '-o']);
        expect(action).toHaveBeenCalledWith(['a', '--watch', '-o'], { output: 'dist' });
    });

    it('ignores unknown options', () => {
        command.parseArgs(['--nope', 'x']);
        expect(action).toHaveBeenCalledWith(['x'], { output: 'dist' });
    });

    it('stores the parsed positional arguments', () => {
        command.parseArgs(['one', 'two']);
        expect(command.args).toEqual(['one', 'two']);
    });

    it('shows help for -h instead of running', () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        command.parseArgs(['-h']);
        expect(action).not.toHaveBeenCalled();
        const output = log.mock.calls.map(c => c[0]).join('\n');
        expect(output).toContain('build: Build things');
        expect(output).toContain('-o, --output <value>');
        expect(output).toContain('(default: dist)');
        log.mockRestore();
    });

    it('returns the action promise', async () => {
        let finished = false;
        const asyncCommand = new Command('slow', 'Slow', async () => {
            await new Promise(resolve => setTimeout(resolve, 5));
            finished = true;
        });
        const result = asyncCommand.parseArgs([]);
        expect(result).toBeInstanceOf(Promise);
        expect(finished).toBe(false);
        await result;
        expect(finished).toBe(true);
    });
});

describe('CLI', () => {
    let cli: CLI;
    let log: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        cli = new CLI('tool', '2.1.0', 'A tool');
        log = vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        log.mockRestore();
    });

    const output = () => log.mock.calls.map(c => c[0]).join('\n');

    it('registers default global options', () => {
        expect(cli.globalOptions.map(o => o.long)).toEqual(['version', 'help']);
    });

    it('runs the matching command with its arguments', () => {
        const action = vi.fn();
        cli.addCommand(new Command('greet', 'Greet', action));
        cli.parse(['greet', 'world']);
        expect(action).toHaveBeenCalledWith(['world'], {});
    });

    it('finds commands by name', () => {
        const command = new Command('greet', 'Greet', () => {});
        cli.addCommand(command);
        expect(cli.getCommand('greet')).toBe(command);
        expect(cli.getCommand('nope')).toBeUndefined();
    });

    it('prints help when no command is given', () => {
        cli.addCommand(new Command('greet', 'Say hello', () => {}));
        cli.parse([]);
        expect(output()).toContain('tool: A tool');
        expect(output()).toContain('greet');
        expect(output()).toContain('-v, --version');
    });

    it('prints an error and help for unknown commands', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const prevCode = process.exitCode;
        process.exitCode = undefined;
        cli.parse(['nope']);
        expect(err.mock.calls.map(c => c[0]).join('\n')).toContain('Unknown command: nope');
        expect(output()).toContain('Usage: <command> [options]');
        expect(process.exitCode).toBe(1);
        process.exitCode = prevCode;
        err.mockRestore();
    });

    it('prints the version', () => {
        cli.parse(['--version']);
        expect(output()).toBe('tool v2.1.0');
        log.mockClear();
        cli.parse(['-v']);
        expect(output()).toBe('tool v2.1.0');
    });

    it('prints help for --help', () => {
        cli.parse(['--help']);
        expect(output()).toContain('Global Options:');
    });

    it('returns the promise of async commands', async () => {
        let done = false;
        cli.addCommand(new Command('slow', 'Slow', async () => {
            await new Promise(resolve => setTimeout(resolve, 5));
            done = true;
        }));
        await cli.parse(['slow']);
        expect(done).toBe(true);
    });

    it('prints command help', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const prevCode = process.exitCode;
        process.exitCode = undefined;
        cli.addCommand(new Command('greet', 'Say hello', () => {}));
        cli.showCommandHelp('greet');
        expect(output()).toContain('greet: Say hello');
        cli.showCommandHelp('nope');
        expect(err.mock.calls.map(c => c[0]).join('\n')).toBe('Unknown command: nope');
        expect(process.exitCode).toBe(1);
        process.exitCode = prevCode;
        err.mockRestore();
    });

    it('parses global options before and after the command name', () => {
        const action = vi.fn();
        cli.addGlobalOption({ short: 'c', long: 'config', description: 'Config path', hasValue: true, defaultValue: './config.json' });
        cli.addGlobalOption({ short: 'd', long: 'debug', description: 'Debug mode' });
        cli.addCommand(new Command('build', 'Build', action));

        cli.parse(['-c', 'custom.json', '-d', 'build', 'src']);
        expect(action).toHaveBeenCalledWith(['src'], { config: 'custom.json', debug: true });
        expect(cli.getGlobalOptionValues()).toEqual({ config: 'custom.json', debug: true });

        action.mockClear();
        cli.parse(['build', '--config=after.json', 'out']);
        expect(action).toHaveBeenCalledWith(['out'], { config: 'after.json' });

        action.mockClear();
        cli.parse(['build']);
        expect(action).toHaveBeenCalledWith([], { config: './config.json' });
    });

    it('passes -h and --help through when after --', () => {
        const action = vi.fn();
        cli.addCommand(new Command('run', 'Run a program', action));
        cli.parse(['run', '--', 'ls', '-h', '--help']);
        expect(action).toHaveBeenCalledWith(['ls', '-h', '--help'], {});
    });

    it('supports combined short flags, --no-flag, multiple, and required options', () => {
        const action = vi.fn();
        const cmd = new Command('deploy', 'Deploy', action);
        cmd.addOption({ short: 'a', long: 'all', description: 'All' });
        cmd.addOption({ short: 'f', long: 'force', description: 'Force', defaultValue: true });
        cmd.addOption({ short: 't', long: 'tag', description: 'Tag', hasValue: true, multiple: true });
        cmd.addOption({ short: 'e', long: 'env', description: 'Environment', hasValue: true, required: true });
        cli.addCommand(cmd);

        cli.parse(['deploy', '-af', '--no-force', '-t', 'v1', '-t', 'latest', '-e', 'prod']);
        expect(action).toHaveBeenCalledWith([], { all: true, force: false, tag: ['v1', 'latest'], env: 'prod' });

        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const prevCode = process.exitCode;
        process.exitCode = undefined;
        action.mockClear();
        cli.parse(['deploy', '-a']);
        expect(action).not.toHaveBeenCalled();
        expect(err.mock.calls.map(c => c[0]).join('\n')).toContain('Missing required option: --env');
        expect(process.exitCode).toBe(1);
        process.exitCode = prevCode;
        err.mockRestore();
    });

    it('rejects unknown options when strictOptions is enabled', () => {
        const strictCli = new CLI('strict', '1.0.0', 'Strict tool', { strictOptions: true });
        const action = vi.fn();
        strictCli.addCommand(new Command('run', 'Run', action));
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const prevCode = process.exitCode;
        process.exitCode = undefined;

        strictCli.parse(['run', '--typo']);
        expect(action).not.toHaveBeenCalled();
        expect(err.mock.calls.map(c => c[0]).join('\n')).toContain('Unknown option: --typo');
        expect(process.exitCode).toBe(1);

        process.exitCode = prevCode;
        err.mockRestore();
    });
});

describe('package entry point', () => {
    it('exports the CLI, TUI and hybrid APIs', () => {
        for (const name of ['CLI', 'Command', 'TUI', 'Menu', 'Form', 'SelectField', 'CheckboxField',
            'ThemeManager', 'ScreenBuffer', 'FocusManager', 'InputManager', 'HybridCLI', 'MenuCommand',
            'Dialog', 'Table', 'BarChart', 'AnsiUtils', 'TerminalController']) {
            expect(entry[name as keyof typeof entry], name).toBeDefined();
        }
    });
});

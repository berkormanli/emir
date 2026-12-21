# Commands and options

The CLI class dispatches to commands. Each command declares its options and receives the parsed arguments and option values.

## A complete example

```ts
import { CLI, Command } from 'emir';

const cli = new CLI('myapp', '1.0.0', 'A sample CLI application');

cli.addGlobalOption({
    short: 'c',
    long: 'config',
    description: 'Specify config file path',
    hasValue: true,
    defaultValue: './config.json'
});

const build = new Command('build', 'Build the project', (args, options) => {
    console.log('Building', args, options);
});
build.addOption({ short: 'w', long: 'watch', description: 'Enable watch mode' });
build.addOption({ short: 'o', long: 'output', description: 'Output directory', hasValue: true, defaultValue: './dist' });

cli.addCommand(build);
await cli.parse(process.argv.slice(2)); // returns the action's promise for async actions
```

```bash
myapp build src --watch -o out
# Building [ "src" ] { watch: true, output: "out", ... }
```

## Options

An option is a plain object:

```ts
interface Option {
    short?: string;        // single letter, used as -x
    long: string;          // used as --name, and as the key in `options`
    description: string;   // shown in help
    hasValue?: boolean;    // takes a value instead of being a flag
    defaultValue?: any;    // used when the option is omitted
    required?: boolean;    // fail with exitCode 1 when omitted
    multiple?: boolean;    // collect repeated occurrences into an array
}
```

Add options to one command with `command.addOption()`, or to every command with `cli.addGlobalOption()`.

## Parsing rules

| Input | Result |
| --- | --- |
| `--watch`, `-w` | Boolean flag, parsed as `true` |
| `--output dist` | Value in the next argument |
| `--output=dist` | Value after `=` |
| `-o dist` | Short option with a value |
| `-abc`, `-wo dist` | Combined short boolean flags (last may take a value) |
| `--no-watch` | Negate a boolean flag to `false` |
| Option omitted | `defaultValue`, if set (errors with exit code 1 if `required: true`) |
| `-- anything --here` | Everything after `--` is passed through as positional arguments (including `-h`/`--help`) |

Positional arguments arrive in the action's `args` array in order. Option values arrive in `options`, keyed by the long name.

## Actions

```ts
type CommandAction = (args: string[], options: Record<string, any>) => void | Promise<void>;
```

Actions can be async. `cli.parse()` returns the action's promise, so `await` it when the action does I/O and you want errors to surface where you called it.

## Help and version

These are generated from the names, descriptions and options you declared:

```bash
myapp --help          # program description, commands and global options
myapp build --help    # one command's options and defaults
myapp --version       # 1.0.0
```

You can also call `cli.showHelp()`, `cli.showCommandHelp(name)`, `cli.showVersion()` and `command.showHelp()` yourself, and look a command up with `cli.getCommand(name)`.

## Upgrading to a hybrid app

`HybridCLI` extends `CLI`, so swapping the class keeps every command working and adds `-i`. See [Hybrid CLI/TUI apps](https://emir.pulsarsoftwares.com/docs/hybrid.html).

---
Source: https://emir.pulsarsoftwares.com/docs/cli.html

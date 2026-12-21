# Getting started

Install emir, then build the same small tool three ways: as a command-line program, as a full-screen app and as a hybrid of both.

## Requirements

- [Bun](https://bun.sh), or Node.js 18 or later
- TypeScript 5 (a peer dependency, for the type declarations)
- A terminal for the TUI parts. Without one, the CLI still works and the TUI explains why it can't start.

## Install

```bash
bun add emir
```

With npm, run `npm install emir`. emir is an ES module, so with Node your project needs `"type": "module"` or `.mjs`/`.mts` files. You can also import directly from grouped subpaths (`emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, `emir/hybrid`) for smaller bundles and faster startup.

## Your first CLI

Create `greet.ts`:

```ts
import { CLI, Command } from 'emir';

const cli = new CLI('greet', '1.0.0', 'Say hello from the terminal');

const hello = new Command('hello', 'Greet someone', (args, options) => {
    const name = args[0] ?? 'world';
    const text = `Hello, ${name}!`;
    console.log(options.shout ? text.toUpperCase() : text);
});
hello.addOption({ short: 's', long: 'shout', description: 'Print in capitals' });

cli.addCommand(hello);
await cli.parse(process.argv.slice(2));
```

```bash
bun greet.ts hello Ada           # Hello, Ada!
bun greet.ts hello Ada --shout   # HELLO, ADA!
bun greet.ts --help              # lists commands and global options
bun greet.ts hello --help        # options for one command
```

The full parsing rules are in [Commands and options](https://emir.pulsarsoftwares.com/docs/cli.html).

## Your first TUI

A TUI owns the whole terminal until it stops. Give it a root component and call `run()`:

```ts
import { TUI, Menu } from 'emir';

const tui = new TUI('demo', '1.0.0', 'Demo app', { exitProcess: false });

const menu = new Menu('main', [
    { id: 'new', label: 'New file', shortcut: 'N' },
    { id: 'open', label: 'Open…', shortcut: 'O' },
    { id: 'quit', label: 'Quit', shortcut: 'Q' }
], { title: 'File' });

menu.setOnSelect((item) => {
    if (item.id === 'quit') tui.stop();
});

tui.setRootComponent(menu); // centered and focused
await tui.run();            // resolves when the TUI stops
console.log('Back in the shell');
```

Use the arrow keys to move and Enter to select, or press a shortcut letter. Ctrl+C or Escape also stops it. Because the TUI uses the alternate screen, your shell scrollback reappears untouched when it exits.

> **Note:** `exitProcess: false` makes `run()` return instead of ending the process when the user presses Ctrl+C or Escape, so code after it still runs.

## Your first hybrid app

`HybridCLI` is a `CLI` that also knows how to run commands interactively. Pair each command with an optional TUI version:

```ts
import { HybridCLI, Command, FormCommand, TextInput, CheckboxField } from 'emir';

const cli = new HybridCLI('greet', '1.0.0', 'Say hello');

const hello = new Command('hello', 'Greet someone', (args, options) => {
    console.log(`Hello, ${args[0] ?? 'world'}${options.shout ? '!!!' : '.'}`);
});
hello.addOption({ short: 's', long: 'shout', description: 'Add emphasis' });

const helloForm = new FormCommand('hello', 'Greet someone', [
    new TextInput('name', 'Name', '', { required: true }),
    new CheckboxField('shout', 'Shout', false, { text: 'Add emphasis' })
], (data) => {
    console.log(`Hello, ${data.name}${data.shout ? '!!!' : '.'}`);
});

cli.addHybridCommand(hello, helloForm);
await cli.parseAsync(process.argv.slice(2));
```

```bash
bun greet.ts hello Ada -s   # the CLI action
bun greet.ts -i             # a menu of every command
bun greet.ts -i hello       # straight to the form
```

## Next steps

- [The TUI class](https://emir.pulsarsoftwares.com/docs/tui.html) covers options, lifecycle and writing your own components.
- [Components](https://emir.pulsarsoftwares.com/docs/components.html) documents every built-in component.
- [Hybrid apps](https://emir.pulsarsoftwares.com/docs/hybrid.html) explains modes, shared state and dialogs that fall back to text prompts.

---
Source: https://emir.pulsarsoftwares.com/docs/getting-started.html

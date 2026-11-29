# Hybrid CLI/TUI apps

HybridCLI is a CLI that can also run commands interactively. Scripts get plain commands, people get menus and forms, and both share the same state.

## A hybrid command

```ts
import { Command, HybridCLI, FormCommand, TextInput, SelectField } from 'emir';

const cli = new HybridCLI('tasks', '1.0.0', 'Task manager', { theme: 'Dark' });

const add = new Command('add', 'Add a task', (args, opts) => {
    console.log('added', args[0], opts.priority);
});
add.addOption({ short: 'p', long: 'priority', description: 'Priority', hasValue: true });

const addForm = new FormCommand('add', 'Add a task', [
    new TextInput('title', 'Title', '', { required: true }),
    new SelectField('priority', 'Priority', ['low', 'medium', 'high'], 'medium')
], (data, context) => {
    context?.state.set('lastTask', data);
    console.log('added', data.title, data.priority);
});

cli.addHybridCommand(add, addForm);
await cli.parseAsync(process.argv.slice(2));
```

## How it runs

| Invocation | What happens |
| --- | --- |
| `tasks add "Write docs" -p high` | Runs the CLI action |
| `tasks -i` | Opens a menu of every command. It runs a command's TUI version where there is one, otherwise its CLI action (after a confirmation, with output shown normally), then returns to the menu. |
| `tasks -i add` | Opens that command's form directly |

The landing page's terminal is a simulation of this flow, based on `examples/hybrid-cli-example.ts`.

## Options

| Option | Meaning |
| --- | --- |
| `defaultMode` | `'cli'` (the default) runs the CLI action unless you pass `-i`. `'auto'` uses the TUI version whenever stdin and stdout are terminals, and `'tui'` always does. |
| `allowModeSwitch` | Whether the mode can be changed while the program runs (default `true`) |
| `tuiEnabled` | Set `false` to turn the interactive mode off entirely (default `true`) |
| `theme` | Theme used by every TUI the CLI opens, for consistent branding |
| `preserveCliOutput` | Keep CLI output visible by not switching to the alternate screen for TUIs |
| `pauseAfterCommand` | Wait for Enter after a CLI command run from the interactive menu (default `true`) |

## Shared state

A single `Map` lives for the life of the program. Read and write it from CLI actions with `cli.setStateValue(key, value)`, `cli.getStateValue(key)` and `cli.getSharedState()`. TUI commands receive the same map as `context.state`, so a task added in a form shows up in the next command's table, in either mode.

## Dialogs that fall back to text

```ts
if (await cli.confirm('Delete all done tasks?')) purge();
const name = await cli.prompt('Workspace name', 'Setup', 'default');
await cli.alert('Saved.');
```

In interactive mode these show a TUI dialog. Otherwise they ask on the command line, such as a `(y/n)` prompt. When there is no terminal to ask, they return the default.

## Ready-made TUI commands

Callbacks run after the TUI has closed, so they can print normally. Each callback also receives the `HybridContext`.

| Command | Constructor |
| --- | --- |
| `MenuCommand` | `(name, description, items, onSelect(item), menuTitle?)` |
| `FormCommand` | `(name, description, fields, onSubmit(data), formTitle?)` |
| `TableCommand` | `(name, description, columns, data, { title?, onSelect? })` |
| `ProgressCommand` | `(name, description, task(progress), progressTitle?)`. Call `progress(value, label?)` from your async task. |
| `WizardCommand` | `(name, description, steps, { title?, onComplete? })`, for multi-step forms and menus |
| `ConfirmCommand` | `(name, description, message, onConfirm, { title?, onCancel? })` |
| `FileSelectorCommand` | `(name, description, directory, onSelect(path), filter?)` |

### Wizard steps

```ts
new WizardCommand('setup', 'Initial setup wizard', [
    { title: 'Workspace', type: 'menu', dataKey: 'source', items: [
        { id: 'new', label: 'Create new workspace', value: 'new' },
        { id: 'demo', label: 'Use demo data', value: 'demo' }
    ] },
    { title: 'Details', type: 'form', dataKey: 'details', fields: [
        new TextInput('name', 'Name', '', { required: true })
    ] }
], { onComplete: (data) => console.log(data) });
```

Steps are `'form'`, `'menu'` or `'custom'`. A custom step's `onShow({ next, back, data })` decides when to move on.

## Writing your own TUI command

Extend `TUICommand` and implement `execute(args, terminal, context)`. Create the TUI with `this.createTUI(context)`, so it picks up the CLI's theme and screen settings.

```ts
import { TUICommand, Table, type HybridContext, type TerminalController } from 'emir';

class ListTasksTUI extends TUICommand {
    constructor() {
        super('list', 'List all tasks');
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext) {
        const tasks = context?.state.get('tasks') ?? [];
        const tui = this.createTUI(context);
        const table = new Table('tasks', [
            { key: 'id', header: 'ID', width: 4 },
            { key: 'title', header: 'Title', width: 30 }
        ], tasks, { selectable: true });
        table.setOnSelect(() => tui.stop());
        tui.setRootComponent(table);
        await tui.run();
    }
}

cli.addHybridCommand(listCommand, new ListTasksTUI());
```

---
Source: https://emir.pulsarsoftwares.com/docs/hybrid.html

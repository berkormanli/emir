# emir

A small, lightweight CLI and TUI building library written for Bun, with Bun (it also runs on Node 18+).

- **CLI**: commands, short/long options, defaults, built-in help and version.
- **TUI**: full-screen terminal apps with menus (including nested submenus), forms (text, number, password, select, checkbox), tables, progress bars, flex/grid layouts, windows, dialogs and charts.
- **Hybrid**: one program that works as a normal CLI and, with `-i`, as an interactive TUI, sharing state between the two.

No runtime dependencies. Website and docs: <https://emir.pulsarsoftwares.com>.

## Project status

| | |
|---|---|
| Development stage | Early development (`0.3.0`) |
| API stability | `emir` & subpaths (`cli`, `tui`, `forms`, `widgets`, `charts`, `hybrid`): public, pre-1.0 (minor releases may break them). `emir/experimental`: may change in any release. |
| Runtimes | Bun 1.0+ and Node.js 18+, ES modules only |
| CI | Builds on Linux, macOS and Windows |
| License | MIT |

## Contents

- [Install](#install)
- [CLI](#cli)
- [TUI quick start](#tui-quick-start)
- [Components](#components)
- [Input: keys, shortcuts, mouse and focus](#input-keys-shortcuts-mouse-and-focus)
- [Rendering](#rendering)
- [Themes and terminal support](#themes-and-terminal-support)
- [Hybrid CLI/TUI applications](#hybrid-clitui-applications)
- [Runtime core and extended components](#runtime-core-and-extended-components)
- [Examples](#examples)
- [API stability: public, experimental, internal](#api-stability-public-experimental-internal)
- [For AI coding agents](#for-ai-coding-agents)
- [Development](#development)

## Install

```bash
bun add emir
```

Import from the package root for convenience, or from a grouped subpath (`emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, `emir/hybrid`) for smaller chunks and faster startup:

```ts
import { CLI, Command } from 'emir/cli';
import { TUI, Text, Button, Spinner, ScrollView, SplitPane } from 'emir/tui';
import { Form, TextInput, TextArea, MultiSelect, DatePicker, ColorPicker } from 'emir/forms';
import { Menu, Table, Dialog, TabBar, Accordion, Tree, CommandPalette, LogViewer } from 'emir/widgets';
import { BarChart, LineChart, Sparkline, GaugeChart, Heatmap, StreamingChart } from 'emir/charts';
import { HybridCLI, FormCommand } from 'emir/hybrid';
import { EnhancedForm, RichTextEditor, RuntimeCore } from 'emir/experimental';
```

## CLI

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

Option syntax:

- Boolean flags: `--watch`, `-w` (parsed as `true`)
- Values: `--output dist`, `--output=dist`, `-o dist`
- `defaultValue` applies when the option is omitted
- Everything after `--` is passed through as positional arguments

Help and version: `myapp --help`, `myapp build --help`, `myapp --version`.

## TUI quick start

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

tui.setRootComponent(menu); // centered, focused
await tui.run();            // resolves when the TUI stops
```

`TUI` takes care of the terminal: raw mode, alternate screen, hidden cursor and, optionally, mouse reporting. All of it is restored on `stop()`, and also on exit, SIGINT, SIGTERM and uncaught errors. Ctrl+C stops the app; so does Escape when no component used it.

`TUIOptions`:

| Option | Default | Meaning |
| --- | --- | --- |
| `renderMode` | `'full'` | `'diff'` redraws only changed cells (see [Rendering](#rendering)) |
| `mouse` | `false` | Enable mouse clicks, drags and wheel |
| `exitOnCtrlC` | `true` | Stop on Ctrl+C |
| `exitOnEscape` | `true` | Stop on an Escape no component handled |
| `exitProcess` | `true` | Call `process.exit(0)` after stopping on Ctrl+C/Escape; set `false` to return from `run()` instead |
| `alternateScreen` | `true` | Restore the previous terminal content on exit |
| `autoFocus` | `true` | Focus the first focusable component on start |
| `suspendOnCtrlZ` | `true` | Ctrl+Z suspends to the shell; `fg` resumes and redraws (not on Windows) |
| `refreshInterval` | `0` | Re-render dirty components every N ms (for animations and background updates) |
| `theme` | — | Theme name or object applied on start |

Useful methods: `addComponent`, `removeComponent`, `setRootComponent`, `focus(id)`, `focusNext()`, `onKey(combo, handler)`, `onMouse`, `onResize`, `onStop`, `requestRender()`, `sendInput(data)` and `waitUntilExit()`.

### Writing a component

Extend `BaseComponent` and implement `render()`. Override `handleInput()` to react to input, and return `true` when you handled the event.

```ts
import { BaseComponent, type InputEvent } from 'emir';

class Counter extends BaseComponent {
    private count = 0;

    constructor(id: string) {
        super(id, { x: 2, y: 1 }, { width: 20, height: 1 });
    }

    handleInput(event: InputEvent): boolean {
        if (event.type === 'key' && event.key === 'space') {
            this.count++;
            this.markDirty();
            return true;
        }
        return false;
    }

    render(): string {
        this.markClean();
        return `Count: ${this.count} (space)`;
    }
}
```

Set `focusable = false` on components that should never take focus, such as labels.

## Components

### Menu, with nested submenus

```ts
const menu = new Menu('nav', [
    { id: 'file', label: 'File', subItems: [
        { id: 'new', label: 'New' },
        { id: 'recent', label: 'Recent', subItems: [{ id: 'a', label: 'a.txt' }] }
    ] },
    { id: 'sep', label: '', separator: true },
    { id: 'quit', label: 'Quit', shortcut: 'Q', description: 'Leave the app' }
], { title: 'Main', showDescriptions: true, maxVisibleItems: 10 });

menu.setOnSelect(item => { /* leaf item chosen */ });
menu.setOnNavigate(path => { /* entered or left a submenu */ });
menu.setOnHighlight(item => { /* selection moved */ });
menu.setOnCancel(() => { /* Escape at the top level */ });
```

| Keys | Action |
| --- | --- |
| ↑ ↓ Home End PgUp PgDn | Move |
| Enter / Space | Select, or open a submenu |
| → | Open a submenu |
| ← / Backspace / Esc | Back one level (Esc at the top level cancels) |
| Shortcut letter | Select that item |

The title row shows a breadcrumb (`Main › File › Recent`). The menu keeps the same size at every level, and long lists scroll. Programmatic navigation is available through `openSubmenu(id)`, `navigateBack()`, `navigateToRoot()`, `navigateTo(['file', 'recent'])`, `getBreadcrumb()`, `getDepth()` and `addItem()`/`removeItem()`.

### Form and fields

```ts
import { Form, TextInput, PasswordInput, NumberInput, SelectField, CheckboxField } from 'emir';

const form = new Form('signup', [
    new TextInput('name', 'Name', '', { required: true, placeholder: 'Your name' }),
    new PasswordInput('password', 'Password', '', { minLength: 8 }),
    new NumberInput('age', 'Age', 30, { min: 0, max: 150 }),
    new SelectField('editor', 'Editor', ['Vim', 'Emacs', 'Helix'], 'Helix', { required: true }),
    new CheckboxField('tos', 'Terms', false, { text: 'I accept the terms', required: true })
], { title: 'Sign up', submitText: 'Save' });

form.setOnSubmit(data => console.log(data)); // { name, password, age, editor, tos }
```

- Tab / Shift+Tab move between fields. Enter moves on, and submits from the last field. Esc cancels.
- Validation runs as you leave a field and on submit. Errors appear under the field, and submission is blocked until the form is valid. Custom rules go in `validation: [{ validate: v => ..., message: '...' }]`.
- **SelectField**: ↑/↓ change the value directly. Enter or Space opens the list, where ↑/↓/PgUp/PgDn move, typing a letter jumps to it, Enter picks and Esc closes. Options can be strings or `{ label, value, disabled }`.
- **CheckboxField**: Space or `x` toggles it. With `required: true` it must be checked.

### Table

```ts
const table = new Table('people', [
    { key: 'name', header: 'Name', width: 20 },
    { key: 'commits', header: 'Commits', align: 'right', color: v => v > 300 ? 2 : 7 }
], rows, { selectable: true, sortable: true, alternateRowColor: true });

table.setOnSelect(row => console.log(row)); // Enter on a row
```

### Progress bars

```ts
const bar = new ProgressBar('download', { width: 40, showPercentage: true, label: 'Downloading' });
bar.setProgress(42);

const spinner = new ProgressBar('wait', { indeterminate: true, style: 'spinner', label: 'Waiting' });
```

Styles: `bar`, `blocks`, `line`, `dots` and `spinner`. Call `destroy()` on indeterminate bars you no longer show, which stops their animation timer.

### Layout: Box, Flex, Grid

```ts
const box = new Box('panel', { border: true, borderStyle: 'rounded', title: 'Panel', padding: [1, 2] });
box.setContent('Plain text content');

const row = new Flex('row', { direction: 'row', gap: 2, justifyContent: 'space-between', alignItems: 'center' });
row.addFlexItem({ component: left, flexGrow: 1 });
row.addFlexItem({ component: right, flexGrow: 2 });

const grid = new Grid('grid', { columns: '1fr 2fr 20px', rows: 2, gap: 1 });
grid.addGridItem({ component: header, column: 0, row: 0, columnSpan: 3 });
```

Flex supports `direction` (including the `-reverse` variants), `flexWrap`, `gap`/`rowGap`/`columnGap`, `justifyContent`, `alignItems`/`alignSelf`, `flexGrow`/`flexShrink`/`flexBasis` and `minSize`/`maxSize`. Grid tracks accept numbers, `fr`, `%` and fixed sizes, and items can be auto-placed. A Box with `overflow: 'scroll'` scrolls with PgUp/PgDn, the arrow keys and the mouse wheel.

`setRootComponent()` stretches layout containers to fill the terminal and keeps them sized when it resizes.

### Windows and dialogs

```ts
const dialog = new Dialog('confirm', {
    type: 'confirm',
    title: 'Delete file',
    message: 'This cannot be undone.',
    buttons: 'yes-no'            // 'ok' | 'ok-cancel' | 'yes-no' | 'yes-no-cancel' | 'retry-cancel' | custom
});
dialog.setOnResult(result => console.log(result.buttonId)); // 'yes' | 'no'
tui.setRootComponent(dialog);
dialog.show();
```

`type: 'prompt'` adds a text input; read it from `result.inputValue`, and check it with `inputValidation`. `Window` provides movable, resizable, minimizable windows. `WindowManager` handles stacking, focus, Alt+Tab, modals and an optional taskbar. `Modal` draws a shaded overlay and takes all input while it is shown.

### Charts

```ts
new BarChart('sales', [{ label: 'Q1', value: 12 }, { label: 'Q2', value: 18 }], { title: 'Sales', showBarValues: true }, { width: 50, height: 15 });
new LineChart('temp', points, { title: 'Temperature' }, { width: 60, height: 15 });
new Sparkline('cpu', [3, 5, 2, 8, 6], { showMin: true, showMax: true }, 30);
```

Bar charts can be vertical or horizontal, grouped or stacked (series come from `DataPoint.series`), and support negative values.

## Input: keys, shortcuts, mouse and focus

Input is parsed into `InputEvent`s:

```ts
{ type: 'key', key: 'up', ctrl: false, alt: false, shift: false }
{ type: 'mouse', mouse: { x: 10, y: 4, button: 'left', action: 'press' } } // 0-based cells
```

- **Keys**: printable characters, `enter`, `escape`, `tab`, `backspace`, `delete`, `space`, arrows, `home`/`end`, `pageup`/`pagedown`, `insert` and `f1`–`f12`, with Ctrl/Alt/Shift modifiers (for example Ctrl+↑ and Shift+Tab). Bracketed pastes arrive as `{ type: 'paste', text }` events (enabled by default; disable with `bracketedPaste: false`), and escape sequences split across reads are reassembled.
- **Mouse** (with `mouse: true`): `press`, `release`, `drag`, `move` and `scroll` (`wheel-up`/`wheel-down`), using SGR encoding so wide terminals work. Read mouse data with `getMouseEvent(event)`, which also accepts the shorthand `{ type: 'mouse', position, button }` form.
- **Shortcuts**: `tui.onKey('ctrl+s', handler)`, `onKey('alt+x')`, `onKey('shift+tab')` or `onKey('f1')`. Shortcuts run before the focused component; return `false` from the handler to let the key through. Avoid binding plain letters if a text field might need them.
- **Focus**: key and paste events go only to the focused component, so components never compete for a key. Tab/Shift+Tab cycle focus across top-level components and focusable children inside layout containers (`Box`, `Flex`, `Grid`) when the focused component doesn't use Tab. A mouse press focuses the topmost component (or nested child) under the pointer, and drags and releases stay with the component that received the press.
- **Ctrl+C** stops the app and **Ctrl+Z** suspends it. Escape stops it only if nothing handled it.

`InputManager`, `FocusManager` and `parseInputSequence` are exported for custom setups.

## Rendering

- `renderMode: 'full'` (the default) clears the screen and redraws every frame. It is simple and works everywhere.
- `renderMode: 'diff'` draws into an off-screen `ScreenBuffer`, compares it with the previous frame and writes only the changed cells. An unchanged frame writes nothing, and a one-character change writes a few bytes. It also caches the output of components that are not dirty, skips components that are off-screen, and reuses its cell buffers between frames.

Components mark themselves dirty when they change (`markDirty()`), and `requestRender()` coalesces several updates into one frame.

## Themes and terminal support

```ts
import { ThemeManager } from 'emir';

ThemeManager.getInstance().setTheme('High Contrast'); // 'Light', 'Dark', 'High Contrast', 'Minimal'
ThemeManager.getInstance().createCustomTheme('Brand', 'Dark', { colors: { primary: 5 } });
```

`TerminalController` detects what the terminal can do and the TUI degrades to match:

- **Colors**: true color, 256 or 16 colors, or none. `NO_COLOR` turns colors off and `FORCE_COLOR=0..3` overrides detection. Without color support, no color codes are emitted and selection uses reverse video.
- **Unicode**: without it, borders and indicators fall back to ASCII (`+-|`, `>`, `^`/`v`).
- **Platforms**: Windows Terminal, ConEmu, VS Code and Windows 10+ consoles work even when `TERM` is unset. Legacy consoles get ASCII borders. iTerm, Apple Terminal, tmux, screen, xterm-compatible terminals and mintty are recognized too (`terminal.getPlatformInfo()`).
- **Not a terminal** (piped output, CI, `TERM=dumb`): `tui.start()` rejects with a message that explains why (`terminal.getUnsupportedReason()`), and `getSupportLevel()` returns `'none'`. `HybridCLI` falls back to plain CLI output.

## Hybrid CLI/TUI applications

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

- `tasks add "Write docs" -p high` runs the CLI action.
- `tasks -i` opens a menu of every command. It runs the TUI version where there is one, otherwise the CLI action (with a confirmation, and its output shown normally), then returns to the menu.
- `tasks -i add` opens the form directly.
- `defaultMode: 'auto'` uses the TUI version whenever stdin and stdout are terminals, and `'tui'` always does.
- **Shared state**: `cli.setStateValue()`, `cli.getStateValue()` and `cli.getSharedState()`. TUI commands receive the same map as `context.state`, so data carries across CLI and TUI runs.
- **Dialogs with a fallback**: `await cli.confirm(message)`, `cli.prompt(message, title, default)` and `cli.alert(message)` show a TUI dialog in interactive mode and a text prompt otherwise. When there is no terminal to ask, they return the default.

Ready-made TUI commands: `MenuCommand`, `FormCommand`, `TableCommand`, `ProgressCommand`, `WizardCommand` (multi-step forms and menus), `ConfirmCommand` and `FileSelectorCommand`. Callbacks run after the TUI has closed, so they can print normally. To write your own, extend `TUICommand` and implement `execute(args, terminal, context)`. Create its TUI with `this.createTUI(context)` to get the CLI's theme and settings.

## Runtime core and extended components

The root `emir` entry point re-exports every grouped subpath:

| Entry point | Contents |
|---|---|
| `emir/cli` | `CLI`, `Command`, `Option`, `CommandAction` (minimal cold-start chunk) |
| `emir/tui` | `TUI`, `TerminalController`, `AnsiUtils`, `ScreenBuffer`, `InputManager`, `FocusManager`, `ThemeManager`, `BaseComponent`, `Box`, `Flex`, `Grid`, `SplitPane`, `ScrollView`, `Text`, `Button`, `Spinner`, `TaskList`, `ProgressBar`, `KeyHints` |
| `emir/forms` | `Form`, `TextInput`, `PasswordInput`, `NumberInput`, `SelectField`, `CheckboxField`, `BaseFormField`, `TextArea`, `MultiSelect`, `Autocomplete`, `DatePicker`, `ColorPicker` |
| `emir/widgets` | `Menu`, `Table`, `VirtualizedList`/`Table`/`Log`, `Window`, `Modal`, `Dialog`, `WindowManager`, `TabBar`, `StatusBar`, `Accordion`, `Breadcrumb`, `Sidebar`, `DraggableList`, `Tree`, `FilePicker`, `CommandPalette`, `LogViewer`, `MarkdownView`, `DiffView`, `JsonViewer`, `Toast`/`ToastManager` |
| `emir/charts` | `Chart`, `BarChart`, `LineChart`, `Sparkline`, `GaugeChart`, `Heatmap`, `ScatterChart`, `StackedAreaChart`, `StreamingChart` |
| `emir/hybrid` | `HybridCLI`, `TUICommand`, `MenuCommand`, `FormCommand`, `TableCommand`, `ProgressCommand`, `WizardCommand`, `ConfirmCommand`, `FileSelectorCommand` |

Remaining experimental components and lower-level systems are exported from `emir/experimental`:

- `RuntimeCore`, with `Scheduler` (tasks and animations), `EventBus`, `StateStore`, `RuntimeDiagnostics`, `EnhancedInputManager` (keymaps, macros, input modes), and `RuntimeFocusManager` (container-based focus, separate from `FocusManager` used by `TUI`). See [site/docs/runtime.md](site/docs/runtime.md).
- `RenderEngine`, `RenderBuffer` (ANSI-aware dirty regions) and `FrameThrottler`; `AdvancedContainer`; and `EnhancedWindowManager` (snapping and tiling).
- `EnhancedForm`, `SchemaValidator`, `RichTextEditor`, `TabbedWindow`, and `DashboardGrid`, plus the v2 theme manager, accessibility, i18n, animation and audio-cue systems. See [site/docs/extended.md](site/docs/extended.md). (Components promoted in `0.1.0` and `0.2.0` remain re-exported from `emir/experimental` for backward compatibility.)

## API stability: public, experimental, internal

| Level | Import from | Promise |
|---|---|---|
| Public | `emir` | Supported and documented. Before 1.0, breaking changes can land in minor releases and are listed in the release notes. |
| Experimental | `emir/experimental` | Works, but names and options may change in any release, including patches. |
| Internal | nowhere | Everything else. The package `exports` map blocks deep imports such as `emir/dist/tui/tree.js`. |

Names that would be ambiguous next to CLI or core exports are aliased (`PaletteCommand`, not `Command`; `LogViewerEntry`, not `LogEntry`; `StatusBarProgressConfig`, not `ProgressBarConfig`).

[`api.json`](api.json) lists every export of each entry point with its kind and source module, and the modules that are internal. It is generated by `bun run api:surface`, checked by the test suite, and ships with the package (`import api from 'emir/api.json'`).

## For AI coding agents

- [`AGENTS.md`](AGENTS.md): how to use emir correctly, and how to work on this repository. It also ships in the package at `node_modules/emir/AGENTS.md`.
- [`llms.txt`](https://emir.pulsarsoftwares.com/llms.txt) and [`llms-full.txt`](https://emir.pulsarsoftwares.com/llms-full.txt): an index of the docs, and all of them as one text file.
- [`capabilities.json`](capabilities.json): what emir can do, the exports for each capability, runtimes and known limitations.
- [`api.json`](api.json): every export and its stability.

## Examples

```bash
bun example.ts                              # CLI parsing
bun examples/tui-basic.ts                   # custom component, capabilities, live updates
bun examples/showcase.ts                    # most components in one app (mouse enabled)
bun examples/hybrid-cli-example.ts --help   # hybrid task manager, CLI mode
bun examples/hybrid-cli-example.ts -i       # same app, interactive
bun examples/runtime-demo.ts                # runtime core
```

More demos for the extended modules: `examples/component-library-demo.ts`, `examples/rendering-layout-demo.ts` and `examples/theming-accessibility-demo.ts`.

## Development

```bash
bun install
bun run test        # vitest (unit, integration and performance tests)
bun run test:e2e    # end-to-end tests in a pseudo-terminal
bun run typecheck   # library and examples
bun run build       # dist/index.js, dist/experimental.js + type declarations
bun run api:surface # regenerate api.json after changing exports
bun run site:build  # rebuild the website in site/
```

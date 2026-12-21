# AGENTS.md

Guidance for AI coding agents. Part 1 is for projects that **use** emir. Part 2 is for working **on** this repository.

Machine-readable companions: [`api.json`](api.json) (every export and its stability), [`capabilities.json`](capabilities.json) (capabilities, runtimes, limitations). Both ship with the package, next to this file, in `node_modules/emir/`. The docs are also published as one text file at <https://emir.pulsarsoftwares.com/llms-full.txt>.

---

## Part 1: Using emir

### Install and import

```bash
bun add emir          # or: npm install emir
```

emir is **ESM only**. With Node, the project needs `"type": "module"` or `.mjs`/`.mts` files. `require('emir')` does not work.

| Import from | Stability | Use it for |
|---|---|---|
| `emir` | public | Convenience barrel re-exporting every public subpath below |
| `emir/cli` | public | `CLI`, `Command`, `Option`, `CommandAction` (minimal startup chunk) |
| `emir/tui` | public | `TUI`, `TerminalController`, `AnsiUtils`, `ScreenBuffer`, `InputManager`, `FocusManager`, `ThemeManager`, `BaseComponent`, `Box`, `Flex`, `Grid`, `SplitPane`, `ScrollView`, `Text`, `Button`, `Spinner`, `TaskList`, `ProgressBar`, `KeyHints` |
| `emir/forms` | public | `Form`, `TextInput`, `PasswordInput`, `NumberInput`, `SelectField`, `CheckboxField`, `BaseFormField`, `TextArea`, `MultiSelect`, `Autocomplete`, `DatePicker`, `ColorPicker` |
| `emir/widgets` | public | `Menu`, `Table`, `VirtualizedList`/`Table`/`Log`, `Window`, `Modal`, `Dialog`, `WindowManager`, `TabBar`, `StatusBar`, `Accordion`, `Breadcrumb`, `Sidebar`, `DraggableList`, `Tree`, `FilePicker`, `CommandPalette`, `LogViewer`, `MarkdownView`, `DiffView`, `JsonViewer`, `Toast`/`ToastManager` |
| `emir/charts` | public | `Chart`, `BarChart`, `LineChart`, `Sparkline`, `GaugeChart`, `Heatmap`, `ScatterChart`, `StackedAreaChart`, `StreamingChart` |
| `emir/hybrid` | public | `HybridCLI`, `TUICommand`, `MenuCommand`, `FormCommand`, `TableCommand`, `ProgressCommand`, `WizardCommand`, `ConfirmCommand`, `FileSelectorCommand` |
| `emir/experimental` | experimental | `RichTextEditor`, `EnhancedForm`, `SchemaValidator`, `TabbedWindow`, `DashboardGrid`, `ThemeManagerV2`, `AccessibilityManager`, `I18nSystem`, `AnimationSystem`, `AudioSystem`, `RuntimeCore`, `RenderEngine`, `EnhancedInputManager`, `RuntimeFocusManager`, `AdvancedContainer`, `EnhancedWindowManager`. May change in any release. Promoted components from `0.1.0`/`0.2.0` remain re-exported here for backward compatibility. |
| anything else | internal | Never. `emir/dist/...` and `emir/src/...` are blocked by the package `exports` map. |

**Before importing a name, check that it is exported.** Look it up in `node_modules/emir/api.json`: each entry point lists its exports with `name`, `kind` and `module`. If a class exists in the GitHub source but not in `api.json`, it is internal. Do not copy it into the project or reach for it with a deep import; use an exported alternative, or ask the user.

Some names are aliased so they don't collide with root exports: `PaletteCommand` (not `Command`), `LogViewerEntry` (not `LogEntry`), `StatusBarProgressConfig` (not `ProgressBarConfig`), `EnhancedFormData`, `SchemaValidationRule`, `StackedAreaDataPoint`, `TabbedWindowTab`, `DashboardGridConfig`, `DraggableListItem`.

### Pick the right shape of program

- Only arguments and printed output: `CLI` + `Command`. No terminal takeover.
- A full-screen interface: `TUI` + components.
- Both, from one entry point: `HybridCLI`. Commands run as a CLI. `-i` opens a menu of commands, and `-i <command>` opens one command's TUI. Without a TTY it falls back to CLI output. Prefer this when a user says "CLI with an interactive mode".

```ts
import { HybridCLI, Command, FormCommand, TextInput } from 'emir';

const cli = new HybridCLI('tasks', '1.0.0', 'Task manager');
const add = new Command('add', 'Add a task', (args) => save(args[0]));
const addForm = new FormCommand('add', 'Add a task', [
    new TextInput('title', 'Title', '', { required: true })
], (data) => save(data.title));
cli.addHybridCommand(add, addForm);
await cli.parseAsync(process.argv.slice(2));   // waits for TUI work too; parse() does not
```

Shared state between modes: `cli.setStateValue(key, value)`, `cli.getStateValue(key)`. TUI commands receive the same map as `context.state`.

### Terminal lifecycle

```ts
import { TUI, TerminalController } from 'emir';

const terminal = new TerminalController();
if (!terminal.isTUISupported()) {
    console.error(`Interactive mode unavailable: ${terminal.getUnsupportedReason()}`);
    process.exit(1);
}

const tui = new TUI('app', '1.0.0', 'My app', { exitProcess: false });
tui.setRootComponent(root);
await tui.run();     // resolves when the TUI stops
// code here runs only because exitProcess is false
```

- `exitProcess` defaults to **true**: Ctrl+C or an unhandled Escape calls `process.exit(0)`. Set it to `false` whenever code must run after `run()`, and in tests.
- `tui.start()` **rejects** when stdin or stdout is not a TTY, or `TERM` is `dumb`/`unknown`. CI, pipes and most agent sandboxes have no TTY. Check `isTUISupported()` first, or use `HybridCLI`, which falls back.
- The terminal (raw mode, alternate screen, cursor, mouse) is restored on `stop()`, normal exit, SIGINT, SIGTERM and uncaught errors. Don't write your own restore code.
- Don't `console.log` while a TUI is running: it corrupts the screen. Log to a file or `console.error` after stopping. `HybridCLI` command callbacks run after the TUI closes, so they can print.
- Call `destroy()` on components you discard, especially indeterminate `ProgressBar`s (they own a timer).

### Components

Every component extends `BaseComponent` and has `id`, `position` and `size` in terminal cells.

- `render(): string` returns exactly `size.height` lines, each `size.width` cells wide (ANSI codes allowed). Call `this.markClean()` in it.
- `handleInput(event): boolean` returns `true` when it used the event. Return `false` for keys you don't use, so Tab, Escape and shortcuts keep working.
- Call `this.markDirty()` whenever what you draw changes. Changes made outside input handling (timers, network) need `tui.requestRender()` or the `refreshInterval` option to show up.
- `setRootComponent()` stretches `Box`/`Flex`/`Grid` to the terminal and keeps them sized on resize; other components are centered.

Constructor shapes differ between components. Check the docs or the `.d.ts` file rather than guessing:

```ts
new Menu(id, items, options)
new Form(id, fields, options)
new Table(id, columns, rows, options)
new ProgressBar(id, options)
new Dialog(id, options)                       // then dialog.show()
new BarChart(id, data, options, size)
new Sparkline(id, values, options, width)
new Box(id, options) / new Flex(id, options) / new Grid(id, options)
new Text(id, textOrOptions) / new Button(id, labelOrOptions) / new KeyHints(id, options)
new Spinner(id, options) / new TaskList(id, options) / new ScrollView(id, options)
new TextArea(id, options) / new MultiSelect(id, options)
new TabBar(id, options) / new StatusBar(id, options) / new SplitPane(id, options)
new Tree(id, options) / new CommandPalette(id, options) / new LogViewer(id, options) / new Toast(id, options)
new Accordion(id, options) / new Breadcrumb(id, options) / new Sidebar(id, options) / new DraggableList(id, options)
new DatePicker(id, options) / new ColorPicker(id, options) / new GaugeChart(id, options)
new EnhancedForm(id, position, size, config)  // remaining emir/experimental components
```

### Keyboard input and focus

Events look like `{ type: 'key', key: 'up', ctrl: false, alt: false, shift: false }`, mouse events `{ type: 'mouse', mouse: { ... } }`, or bracketed paste events `{ type: 'paste', text: '...' }`. Key names: printable characters, `enter`, `escape`, `tab`, `backspace`, `delete`, `space`, `up`/`down`/`left`/`right`, `home`/`end`, `pageup`/`pagedown`, `insert`, `f1`–`f12`.

Order of dispatch: Ctrl+C (exit), then `tui.onKey()` shortcuts, then the focused component, then the TUI (Tab moves focus, an unhandled Escape exits).

- Only the **focused** component receives keys and pastes. Tab/Shift+Tab cycles across top-level components and focusable children inside layout containers (`Box`, `Flex`, `Grid`).
- Don't bind plain letters with `onKey` when a form is on screen: shortcuts run before the focused text field.
- Mouse input is off until `new TUI(..., { mouse: true })`.

### Writing a custom component

[`examples/custom-component.ts`](examples/custom-component.ts) is a complete, tested reference: rendering to size, input, focus styling, resize, a timer cleaned up in `onDestroy()`, and focus management inside a `Flex`. Copy its structure. The guide is at <https://emir.pulsarsoftwares.com/docs/custom-components.html>.

### Testing code that uses emir

A real TUI needs a TTY, so test **components** directly instead:

```ts
import { parseInputSequence, AnsiUtils } from 'emir';

const press = (component, raw: string) =>
    parseInputSequence(raw).events.forEach((e) => component.handleInput(e));

component.focus();
press(component, '\x1b[B');   // down arrow; '\r' Enter, '\t' Tab, ' ' Space, '\x1b' Escape
const screen = AnsiUtils.stripAnsi(component.render());
expect(screen).toContain('Selected item');
```

- Strip ANSI codes before comparing text. Measure widths with `AnsiUtils.visibleLength`.
- For CLIs, call `await cli.parse([...args])` and capture `console.log`.
- For an end-to-end TUI test, spawn the program in a pseudo-terminal with `TERM=xterm-256color` and `LANG=en_US.UTF-8`, write key sequences, and read the output.

### Common mistakes

| Symptom | Cause | Fix |
|---|---|---|
| `TUI is not supported in this terminal environment` | No TTY (CI, pipe, sandbox) | Check `isTUISupported()`; use `HybridCLI` for a CLI fallback |
| Code after `await tui.run()` never runs | `exitProcess` defaults to `true` | `{ exitProcess: false }` |
| `ERR_PACKAGE_PATH_NOT_EXPORTED` or `Cannot find module 'emir/dist/...'` | A deep import, or `require('emir')` (there is no CommonJS build) | `import` from `emir` or `emir/experimental`, in an ES module |
| `X is not exported` | Name is experimental, aliased or internal | Look it up in `api.json` |
| Component ignores keys | Not focused, or inside a container whose child isn't focused | `tui.focus(id)` or `child.focus()` |
| Tab, Escape or shortcuts stop working | `handleInput` returns `true` for every key | Return `false` for unused keys |
| Updates from a timer don't appear | Nothing triggers a frame | `markDirty()` plus `tui.requestRender()` or `refreshInterval` |
| Garbled layout | `render()` lines wider or taller than `size` | Pad and truncate with `AnsiUtils.padEnd`/`truncate` |
| Boxes drawn as `+-|` | No UTF-8 locale detected | Set `LANG=en_US.UTF-8`; this is the intended fallback |

More in the troubleshooting guide: <https://emir.pulsarsoftwares.com/docs/troubleshooting.html>.

---

## Part 2: Working on this repository

```
src/index.ts            public entry point (emir)
src/experimental.ts     experimental entry point (emir/experimental)
src/cli.ts              CLI and Command
src/tui/                TUI, terminal control, input, focus, themes, components
src/tui/components/     experimental components, exported via src/experimental.ts
src/cli-tui/            HybridCLI and the ready-made TUI commands
src/testing/            internal test helpers (pseudo-terminal, benchmarks), never exported
examples/               runnable demos; examples/custom-component.ts feeds the docs
tests/                  unit, e2e, perf and benchmark tests (also src/**/__tests__)
site/                   website; edit site/_src/, then run the build
api.json                generated export manifest; do not edit by hand
capabilities.json       hand-written capability summary, validated by tests
```

### Commands

```bash
bun install
bun run typecheck      # strict TypeScript check (library, examples, playground)
bun run lint           # biome check
bun run test:unit      # all unit and integration suites (vitest)
bun run test:e2e       # CLI + PTY-backed TUI E2E tests
bun run build          # dist/: index.js, experimental.js, a shared chunk, .d.ts files
bun run api:surface    # regenerate api.json after changing any export
bun run api:check      # fails if api.json is stale (also covered by the tests)
bun run site:build     # rebuild the playground bundle and every page in site/
```

### Rules

- **No runtime dependencies.** Don't add any to `dependencies`.
- **Changing exports:** edit `src/index.ts` or `src/experimental.ts`, run `bun run api:surface`, and commit `api.json`. `tests/api-surface.test.ts` fails when `api.json` is stale, when a runtime export is missing from it, or when an experimental name shadows a public one. Update `capabilities.json` if a capability changes.
- **Promoting an experimental export:** export it from `src/index.ts` and keep it in `src/experimental.ts` for at least one minor release.
- **Docs:** pages live in `site/_src/docs/*.html`. `site/docs/*.html`, `site/index.html`, `site/llms*.txt`, `site/api.json`, `site/capabilities.json` and `site/assets/playground.js` are generated. Run `bun run site:build` and commit the output. A new page must be added to `NAV` in `site/build.mjs`.
- **Code samples in docs** must match the real API. Prefer `<pre data-lang="ts" data-include="examples/file.ts#region">` over pasting code, so samples come from files that typecheck.
- **Components:** `render()` output must match `size` exactly. Use `AnsiUtils` for widths. Strings with wide characters need care.
- **Terminal state:** anything that changes terminal modes goes through `TerminalController`, so it gets restored.

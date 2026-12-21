# Examples

Run them from the repository root with Bun.

## `test-everything.ts` — full v0.3.0 interactive test harness

```bash
bun run demo:all                                                          # full-screen TUI (14 demo screens)
bun run demo:all -- smoke                                                 # off-screen render check of all 14 screens
bun run demo:all -- cli-test -Vf --tag alpha --tag beta -- --not-a-flag   # CLI flag & passthrough check
bun run demo:all -- -i                                                    # HybridCLI interactive command menu
```

Covers every public subpath (`emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, `emir/hybrid`), all 14 interactive screens (primitives, layouts, forms, pickers, tables, navigation, trees, logs, Markdown, Diff, JSON, FilePicker, and all 8 charts), plus global `CommandPalette` (`Ctrl+P`), theme switcher (`Ctrl+T`), prompt `Dialog` (`Ctrl+D`), and `Toast` notifications (`Ctrl+N`).

## `tui-basic.ts` — first TUI

```bash
bun examples/tui-basic.ts
```

- A custom `BaseComponent` inside a bordered `Box`
- Terminal capability and platform detection
- Live updates (a clock) with the `diff` renderer, so only changed cells are rewritten
- Resize handling
- Exit with `q` (an `onKey` shortcut), Escape or Ctrl+C; the terminal is restored and "Goodbye!" is printed

## `showcase.ts` — most components in one app

```bash
bun examples/showcase.ts
```

- A nested `Menu` with breadcrumb navigation on the left; highlighting an entry swaps the panel on the right
- `Form` with text, password, number, select and checkbox fields
- Sortable, selectable `Table`
- `BarChart` and a live `Sparkline`
- Determinate and indeterminate `ProgressBar`s
- A modal `Dialog` on F2
- Tab moves focus between the menu and the panel; the mouse works for clicks and the wheel

## `hybrid-cli-example.ts` — one program, two interfaces

```bash
bun examples/hybrid-cli-example.ts --help
bun examples/hybrid-cli-example.ts list --status pending
bun examples/hybrid-cli-example.ts add "Write docs" --priority high
bun examples/hybrid-cli-example.ts -i          # interactive menu of all commands
bun examples/hybrid-cli-example.ts -i update   # one command, interactively
```

A task manager built with `HybridCLI`:

- Every command has a CLI version (arguments and options) and a TUI version (table, form, nested menu, confirmation, progress bar, wizard)
- Tasks live in the CLI's shared state, so changes made in one command are visible in the next, in either mode
- `cli.confirm()` shows a dialog in interactive mode and a `(y/n)` prompt otherwise
- Without a terminal (piped output, CI), `-i` explains why and prints the regular help

## Runtime core and extended modules

```bash
bun examples/runtime-demo.ts                 # RuntimeCore: scheduler, event bus, state store, diagnostics
bun examples/rendering-layout-demo.ts        # RenderEngine, AdvancedContainer, virtualized views
bun examples/component-library-demo.ts       # components from src/tui/components
bun examples/theming-accessibility-demo.ts   # theming, accessibility and i18n
```

## Controls

- **Ctrl+C**: quit
- **Escape**: go back or close; quits when nothing else uses it
- **Tab / Shift+Tab**: move focus
- **Ctrl+Z**: suspend to the shell (`fg` to resume)

# Examples

Runnable demos in the repository. Clone it, run bun install, and start any of them from the repository root.

```bash
git clone https://github.com/berkormanli/emir.git
cd emir
bun install
```

## CLI parsing

```bash
bun example.ts --help
```

Commands, global options and generated help.

## First TUI

```bash
bun examples/tui-basic.ts
```

- A custom `BaseComponent` inside a bordered `Box`
- Terminal capability and platform detection
- Live updates (a clock) with the `diff` renderer, so only changed cells are rewritten
- Resize handling
- Exit with q (an `onKey` shortcut), Esc or Ctrl+C. The terminal is restored and “Goodbye!” is printed.

## Showcase

```bash
bun examples/showcase.ts
```

- A nested `Menu` with breadcrumb navigation on the left. Highlighting an entry swaps the panel on the right.
- A `Form` with text, password, number, select and checkbox fields
- A sortable, selectable `Table`
- A `BarChart` and a live `Sparkline`
- Determinate and indeterminate `ProgressBar`s
- A modal `Dialog` on F2
- Tab moves focus between the menu and the panel. The mouse works for clicks and the wheel.

## Hybrid task manager

```bash
bun examples/hybrid-cli-example.ts --help
bun examples/hybrid-cli-example.ts list --status pending
bun examples/hybrid-cli-example.ts add "Write docs" --priority high
bun examples/hybrid-cli-example.ts -i          # interactive menu of all commands
bun examples/hybrid-cli-example.ts -i update   # one command, interactively
```

- Every command has a CLI version (arguments and options) and a TUI version (a table, a form, a nested menu, a confirmation, a progress bar and a wizard).
- Tasks live in the CLI's shared state, so changes made in one command are visible in the next, in either mode.
- `cli.confirm()` shows a dialog in interactive mode and a `(y/n)` prompt otherwise.
- Without a terminal (piped output, CI), `-i` explains why and prints the regular help.

The terminal on the [home page](https://emir.pulsarsoftwares.com/index.html) is a browser simulation of this example.

## Custom component

```bash
bun examples/custom-component.ts
```

- A `Checklist` component written from scratch: rendering to size, keys, focus styling and a timer cleaned up on destroy
- Two of them in a `Flex`, with Tab moving focus between the children
- Explained step by step in [Custom components](https://emir.pulsarsoftwares.com/docs/custom-components.html), and covered by tests

## Runtime and experimental modules

```bash
bun examples/runtime-demo.ts                 # RuntimeCore: scheduler, event bus, state store, diagnostics
bun examples/rendering-layout-demo.ts        # RenderEngine, AdvancedContainer, virtualized views
bun examples/component-library-demo.ts       # the emir/experimental components
bun examples/theming-accessibility-demo.ts   # theming, accessibility and i18n (emir/experimental)
```

## Controls in every demo

- Ctrl+C quits.
- Esc goes back or closes, and quits when nothing else uses it.

---
Source: https://emir.pulsarsoftwares.com/docs/examples.html

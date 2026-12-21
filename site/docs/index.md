# Introduction

emir is a small TypeScript library for building command-line tools and full-screen terminal apps with Bun. It also runs on Node 18+ and has no runtime dependencies.

## What emir gives you

- **A CLI parser.** Commands, short and long options, values, defaults, `--` passthrough, and generated help and version output.
- **A TUI framework.** Full-screen terminal apps built from components: menus with nested submenus, forms with validation, tables, progress bars, flex and grid layouts, windows, dialogs and charts. emir handles raw mode, the alternate screen, the cursor, mouse reporting and cleanup.
- **Hybrid programs.** One program that works as a normal CLI and, with `-i`, as an interactive TUI, with state shared between the two.

Import from the package root for convenience, or from grouped subpaths for smaller chunks and faster startup:

```ts
import { CLI, Command } from 'emir/cli';
import { TUI, Text, Button, Spinner, ScrollView } from 'emir/tui';
import { Form, TextInput, TextArea, MultiSelect, DatePicker } from 'emir/forms';
import { Menu, Table, TabBar, Accordion, Tree, CommandPalette } from 'emir/widgets';
import { BarChart, GaugeChart, Heatmap, StreamingChart } from 'emir/charts';
import { HybridCLI } from 'emir/hybrid';
```

## Who it is for

emir suits internal tools, developer utilities and anything that starts life as a script and grows a UI. Build the commands your automation needs first. When people run the same tool by hand, give the commands an interactive version without starting a second project.

| Who | A tool they might build | CLI mode | Interactive mode |
| --- | --- | --- | --- |
| DevOps engineers | A deployment utility | `deploy run --env prod --yes` in a pipeline | Pick services from a menu, confirm, watch progress bars |
| Backend developers | A database admin tool | `db migrate`, `db seed` in scripts | Browse tables, edit a row in a form |
| Library and app authors | A project scaffolder | `create app --template api` | A wizard that asks for each option |
| System administrators | A server management console | `servers list --json` for other tools | A dashboard with live sparklines and a log view |
| AI agents and their users | Automation an agent runs and a person checks | The agent calls commands with flags and reads plain output | A person opens the same tool with `-i` to review and adjust. See [For AI agents](https://emir.pulsarsoftwares.com/docs/agents.html). |

## How the pieces fit

| Layer | Main exports | Use it for |
| --- | --- | --- |
| CLI | `CLI`, `Command` | Parsing arguments and dispatching commands |
| TUI | `TUI`, `BaseComponent`, components | Full-screen apps, one root component or many |
| Hybrid | `HybridCLI`, `TUICommand` and the ready-made commands | Commands with an optional interactive version |
| Runtime (experimental) | `RuntimeCore`, `Scheduler`, `EventBus`, `StateStore` | Larger apps that need scheduling, events, reactive state and diagnostics (`emir/experimental`) |

## Where to go next

- [Getting started](https://emir.pulsarsoftwares.com/docs/getting-started.html): Install emir and build a CLI, a TUI and a hybrid app.
- [Commands and options](https://emir.pulsarsoftwares.com/docs/cli.html): How the parser reads flags, values and defaults.
- [Components](https://emir.pulsarsoftwares.com/docs/components.html): Menu, Form, Table, ProgressBar, layouts, dialogs and charts.
- [Hybrid apps](https://emir.pulsarsoftwares.com/docs/hybrid.html): One program, two interfaces and shared state.
- [Themes and terminals](https://emir.pulsarsoftwares.com/docs/themes.html): Built-in themes and how emir handles limited terminals.
- [Examples](https://emir.pulsarsoftwares.com/docs/examples.html): Runnable demos in the repository.
- [Playground](https://emir.pulsarsoftwares.com/playground.html): Try the real components in your browser.
- [Custom components](https://emir.pulsarsoftwares.com/docs/custom-components.html): Write your own, from rendering to tests.
- [Troubleshooting](https://emir.pulsarsoftwares.com/docs/troubleshooting.html): CI, raw mode, Unicode, mouse, focus and imports.

## Status

emir is at version 0.3.0 and in early development. Exports from `emir` are public and documented, but before 1.0 a minor release can break them. Exports from `emir/experimental` can change in any release. [Project status](https://emir.pulsarsoftwares.com/docs/status.html) has the details, and [`api.json`](https://emir.pulsarsoftwares.com/api.json) lists every export with its stability.

Coding agents can start from [`llms.txt`](https://emir.pulsarsoftwares.com/llms.txt). See [For AI agents](https://emir.pulsarsoftwares.com/docs/agents.html).

---
Source: https://emir.pulsarsoftwares.com/docs/index.html

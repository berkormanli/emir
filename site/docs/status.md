# Project status

emir is in early development. This page says what that means before you depend on it: which APIs are stable, what may change, and where it runs.

## At a glance

|   |   |
| --- | --- |
| Version | `0.0.1` |
| Development stage | Early development. The API is still settling. |
| API stability | `emir` is public and documented. `emir/experimental` may change in any release. See [below](#three-levels-of-api). |
| Runtimes | Bun 1.0 or later, Node.js 18 or later |
| Module format | ES modules only. There is no CommonJS build. |
| Runtime dependencies | None |
| Browser | No. The TUI and terminal control need Node or Bun. |
| Continuous integration | Builds on Linux, macOS and Windows. Runs the test suite on Bun 1.0, 1.1 and the latest release. |
| License | MIT |

## Three levels of API

Every export has exactly one stability level. The import path tells you which.

| Level | Import from | What you can rely on |
| --- | --- | --- |
| public | `emir` | Documented and supported. Before 1.0, a minor release (0.1 to 0.2) can contain breaking changes, and they are listed in the release notes. Patch releases don't break it. |
| experimental | `emir/experimental` | Works and is tested, but names, options and behavior can change in any release, including a patch. Pin an exact version if you use it. |
| internal | nowhere | Implementation details. The package `exports` map blocks deep imports such as `emir/dist/tui/tree.js`, so internal code can't be imported by accident. |

```ts
import { TUI, Menu, Form } from 'emir';                     // public
import { TabBar, CommandPalette } from 'emir/experimental';   // experimental
```

When an experimental export becomes public, it moves to `emir` and stays available from `emir/experimental` for at least one more minor release, so you have time to change the import.

A few experimental names are aliased so they can't be confused with root exports. For example the command palette's command type is `PaletteCommand`, because `Command` in `emir` is the CLI command class.

## Checking an export

`api.json` lists every export of both entry points, with its kind (`class`, `function`, `interface` and so on) and the module it comes from, plus the modules that are internal. It is generated from the TypeScript sources, and the test suite fails when it is out of date. It ships in the package and is published at [`/api.json`](https://emir.pulsarsoftwares.com/api.json).

```ts
import api from 'emir/api.json' with { type: 'json' };

const where = (name: string) =>
    api.entryPoints.find((entry) => entry.exports.some((e) => e.name === name))?.specifier ?? 'not exported';

where('Menu');      // 'emir'
where('TabBar');    // 'emir/experimental'
where('TextUtils'); // 'not exported'
```

A shorter summary of what emir can do, which exports provide each capability, and its limitations is in [`capabilities.json`](https://emir.pulsarsoftwares.com/capabilities.json).

## Terminals

emir detects the terminal it runs in and adapts colors, Unicode and features. It recognizes Windows Terminal, ConEmu, VS Code, Windows 10+ consoles, iTerm, Apple Terminal, tmux, screen, mintty, the Linux console and xterm-compatible terminals such as kitty and Alacritty.

Detection is covered by unit tests that simulate each environment, and the end-to-end tests drive real programs in a pseudo-terminal. There is no automated run inside each terminal emulator yet. If something looks wrong in yours, please [open an issue](https://github.com/berkormanli/emir/issues) with the diagnostics from [Troubleshooting](https://emir.pulsarsoftwares.com/docs/troubleshooting.html#reporting-a-problem).

## Known limitations

- ES modules only. require('emir') does not work; use import, "type": "module", or .mjs/.mts files.
- The TUI needs a TTY on both stdin and stdout and a TERM other than dumb or unknown. tui.start() rejects otherwise; HybridCLI falls back to CLI output.
- Not a browser library. Component render() methods are pure string functions, but TUI and TerminalController need Node or Bun.
- Mouse input is off by default (new TUI(..., { mouse: true })) and needs a terminal that reports SGR mouse events.
- TUI focus moves between top-level components. Inside a Box, Flex or Grid, input goes to the child whose isFocused() is true; the container does not move focus between its children for you.
- Ctrl+Z suspend is not available on Windows.
- Deep imports such as 'emir/dist/tui/tree.js' are blocked by the package exports map.

---
Source: https://emir.pulsarsoftwares.com/docs/status.html

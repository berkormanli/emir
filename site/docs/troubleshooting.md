# Troubleshooting

Answers to the problems people and coding agents run into most, with what emir does, why, and how to fix it.

## The TUI fails to start in CI or a script

```
Error: TUI is not supported in this terminal environment: standard output is not a terminal (output is redirected or piped)
```

**Why:** a TUI needs a terminal on both standard input and standard output, and a `TERM` other than `dumb` or `unknown`. CI runners, pipes (`app | less`), redirects, cron, and most agent and editor sandboxes don't provide one, so `tui.start()` rejects with the reason. The possible reasons are:

- `standard output is not a terminal (output is redirected or piped)`
- `standard input is not a terminal (input is redirected or piped)`
- `the TERM environment variable is not set` (not on Windows)
- `the terminal type "dumb" does not support interactive mode`

**Fix:** check first, and do something useful instead of crashing:

```ts
import { TerminalController } from 'emir';

const terminal = new TerminalController();
if (!terminal.isTUISupported()) {
    console.error(`Interactive mode is unavailable: ${terminal.getUnsupportedReason()}`);
    process.exit(1);
}
```

- Build the tool with `HybridCLI`. Its commands work without a terminal, `-i` explains why it can't open and prints the help, and `cli.confirm()` and `cli.prompt()` return their defaults when there is nobody to ask.
- To exercise a TUI in CI, run it inside a pseudo-terminal: `script -q /dev/null bun app.ts` on macOS, `script -qec "bun app.ts" /dev/null` on Linux, or a pty library in your test runner. Set `TERM=xterm-256color`.
- Most component logic doesn't need a terminal at all. Test components directly, as shown in [Custom components](https://emir.pulsarsoftwares.com/docs/custom-components.html#8-test-it).

## The terminal stays in raw mode after the app exits

**Symptoms:** typed characters don't appear, Enter doesn't start a new line, or the cursor is gone.

**Why:** emir restores the terminal (raw mode, alternate screen, cursor, mouse reporting) on `tui.stop()`, on normal exit, and on `SIGINT`, `SIGTERM`, uncaught exceptions and unhandled rejections. It can't run anything when the process is killed with `SIGKILL` (`kill -9`, or the out-of-memory killer), and it doesn't handle `SIGHUP`.

**Fix:**

- Repair the current shell with `reset` (or `stty sane`, typed blind, then Enter).
- Stop apps with Ctrl+C, `tui.stop()` or `SIGTERM` rather than `kill -9`.
- Change terminal modes only through `TUI` and `TerminalController`. Raw mode set by other code, such as `process.stdin.setRawMode(true)`, is not tracked and not restored.
- If your app handles `SIGHUP` (for example when the terminal window closes), call `tui.stop()` in that handler.

## Boxes draw as `+-|`, or wide characters break alignment

**Why:** emir only draws Unicode box characters when the locale says UTF-8. It reads `LC_ALL`, then `LC_CTYPE`, then `LANG`. With no locale set it assumes UTF-8 only in iTerm and Apple Terminal. On Windows, Windows Terminal, VS Code, ConEmu and mintty get Unicode, and the legacy console gets ASCII. Minimal containers and SSH sessions often have no locale, so you see the ASCII fallback. That fallback is intended.

**Fix:** set a UTF-8 locale, for example `export LANG=en_US.UTF-8`. Check what was detected with `new TerminalController().detectCapabilities().unicode`.

**Misaligned text:** emir measures CJK characters, Hangul, full-width forms and the most common emoji as two columns. Some symbols and newer emoji (for example U+1F680 to U+1F6FF, transport and map symbols) are measured as one column while most terminals draw two, which pushes the rest of the line over. Keep such characters out of fixed-width columns and borders, and measure your own text with `AnsiUtils.visibleLength()`.

## Colors are missing or wrong

- `NO_COLOR` is set to a non-empty value, so emir emits no colors and uses reverse video for selection. Unset it.
- `TERM` doesn't advertise colors. Use `TERM=xterm-256color`, and `COLORTERM=truecolor` where the terminal supports 24-bit color.
- Force a level with `FORCE_COLOR=0` (none), `1` (16 colors), `2` (256) or `3` (true color).
- Inside tmux or screen, the outer terminal's support doesn't pass through automatically. Set tmux's `default-terminal` to `tmux-256color`.

## Mouse input does nothing

- The mouse is off by default. Enable it with `new TUI(name, version, description, { mouse: true })`.
- The terminal has to report mouse events. In tmux, run `set -g mouse on`. Some terminals need mouse reporting turned on in their settings.
- A press goes to the topmost visible component under the pointer, using each component's `position` and `size`. If those don't match where the component is drawn, clicks land on the wrong one.
- Mouse events arrive in `handleInput()` as `{ type: 'mouse' }`. Read them with `getMouseEvent(event)`, which also handles the shorthand form. Coordinates are 0-based cells.
- Global mouse handling belongs in `tui.onMouse()`.

## A component doesn't receive keyboard events

Keys go to one component: the focused one. Work through these in order:

1. **Is it focused?** Log `tui.getFocusedComponent()?.id`. Focus it with `tui.focus(id)`.
2. **Is it focusable?** `focusable = false` and `visible = false` both take a component out of focus order.
3. **Is it inside a container?** The TUI focuses top-level components only. A `Box`, `Flex` or `Grid` passes keys to the child whose `isFocused()` is true, so call `child.focus()` and `blur()` yourself. See [Use it in a layout](https://emir.pulsarsoftwares.com/docs/custom-components.html#7-use-it-in-a-layout).
4. **Does a shortcut take it first?** `tui.onKey()` handlers run before the focused component. A shortcut on a plain letter fires even while someone types in a form. Return `false` from the handler to pass the key on.
5. **Is it the right key name?** Arrows are `'up'`, `'down'`, `'left'` and `'right'`, and the space bar is `'space'`, not `' '`.

The reverse problem, where Tab, Esc or shortcuts stop working, usually means a component's `handleInput()` returns `true` for every key. Return `false` for keys it doesn't use.

## The screen flickers

- The default `renderMode: 'full'` clears and redraws the whole screen every frame, which can flicker on frequent updates. Use `renderMode: 'diff'`, which writes only the cells that changed.
- Don't call `console.log` or write to stdout while a TUI is running. It scrolls the screen and forces a full repaint. Print after `run()` resolves, or log to a file.
- A very short `refreshInterval` renders more often than needed. 100 to 250 ms is plenty for clocks and progress.

## Updates don't appear until a key is pressed

**Why:** the TUI draws a frame after each input event. A change made from a timer or a network reply has no event to follow.

**Fix:** after changing state, call `markDirty()` on the component, then `tui.requestRender()`. Or set `refreshInterval`, and the TUI redraws dirty components on that timer.

## Lines wrap and the layout falls apart

A component returned lines wider than its `size.width`, or more lines than its `size.height`. The terminal wraps long lines, which shifts everything below. Truncate and pad with `AnsiUtils.truncate()` and `AnsiUtils.padEnd()`, which ignore ANSI codes when they measure.

## An import fails

| Error | Cause | Fix |
| --- | --- | --- |
| `ERR_PACKAGE_PATH_NOT_EXPORTED` | A deep import such as `emir/dist/tui/tree.js`, or `require('emir')` | Import from `emir` or `emir/experimental` with `import` |
| `does not provide an export named 'X'` | `X` is experimental, aliased or internal | Look it up in [`api.json`](https://emir.pulsarsoftwares.com/api.json) or the [export index](https://emir.pulsarsoftwares.com/docs/api.html#export-index) |
| TypeScript: `Cannot find module 'emir/experimental'` | `moduleResolution` is `node` (node10), which ignores the `exports` map | Use `"moduleResolution": "bundler"`, `"node16"` or `"nodenext"` |
| `Cannot use import statement outside a module` | Node treats your file as CommonJS | Add `"type": "module"` to `package.json`, or use `.mjs`/`.mts` |
| A class from GitHub isn't exported | It's internal. Not everything in `src/` is API. | Use an exported alternative, or open an issue asking for it to be exported |

## The process exits when the TUI closes

With the default `exitProcess: true`, Ctrl+C and an unhandled Esc call `process.exit(0)`, so code after `await tui.run()` never runs. Pass `{ exitProcess: false }` and `run()` resolves instead.

## Output printed during the TUI disappears

The TUI draws on the alternate screen, which is thrown away on exit so your scrollback comes back intact. Anything printed while it runs goes with it. Collect results and print them after `run()` resolves. With `HybridCLI`, TUI command callbacks already run after the TUI closes. To keep the final frame on screen instead, pass `alternateScreen: false`.

## Ctrl+Z does nothing

Suspending to the shell is not available on Windows. Elsewhere, check that `suspendOnCtrlZ` is not `false` and that no `onKey('ctrl+z')` shortcut takes the key.

## Reporting a problem

When a terminal behaves unexpectedly, include what emir detected in the [issue](https://github.com/berkormanli/emir/issues):

```ts
import { TerminalController } from 'emir';

const terminal = new TerminalController();
console.log(JSON.stringify({
    platform: terminal.getPlatformInfo(),
    support: terminal.getSupportLevel(),
    reason: terminal.getUnsupportedReason(),
    capabilities: terminal.detectCapabilities(),
    env: { TERM: process.env.TERM, COLORTERM: process.env.COLORTERM, LANG: process.env.LANG, TERM_PROGRAM: process.env.TERM_PROGRAM }
}, null, 2));
```

Add the emir, Bun or Node version and the terminal you use.

---
Source: https://emir.pulsarsoftwares.com/docs/troubleshooting.html

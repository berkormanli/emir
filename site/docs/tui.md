# The TUI class

TUI owns the terminal while your app runs. It sets up raw mode and the alternate screen, routes input to components, renders frames and puts everything back when it stops.

## Lifecycle

```ts
import { TUI } from 'emir';

const tui = new TUI('demo', '1.0.0', 'Demo app', { exitProcess: false });
tui.setRootComponent(myComponent);
await tui.run();        // start() and wait until the TUI stops
```

- `start()` takes over the terminal and resolves once the first frame is drawn. It rejects with an explanation when there is no usable terminal.
- `run()` starts and then resolves when the TUI stops. `waitUntilExit()` waits for an already-started TUI.
- `stop()` restores the terminal. emir also restores it on process exit, SIGINT, SIGTERM and uncaught errors, so a crash never leaves the shell in raw mode.
- `suspend()` drops back to the shell. Ctrl+Z does this by default and `fg` resumes and redraws (not on Windows).

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `renderMode` | `'full'` | `'diff'` redraws only changed cells. See [Rendering](https://emir.pulsarsoftwares.com/docs/rendering.html). |
| `mouse` | `false` | Enable mouse clicks, drags and wheel |
| `exitOnCtrlC` | `true` | Stop on Ctrl+C |
| `exitOnEscape` | `true` | Stop on an Escape no component handled |
| `exitProcess` | `true` | Call `process.exit(0)` after stopping on Ctrl+C or Escape. Set `false` to return from `run()` instead. |
| `alternateScreen` | `true` | Restore the previous terminal content on exit |
| `autoFocus` | `true` | Focus the first focusable component on start |
| `suspendOnCtrlZ` | `true` | Ctrl+Z suspends to the shell |
| `refreshInterval` | `0` | Re-render dirty components every N ms, for animations and background updates |
| `theme` |   | Theme name or object applied on start |

## Adding components

Most apps have one root component, usually a layout container:

```ts
tui.setRootComponent(layout);                    // layouts fill the terminal
tui.setRootComponent(dialog, { center: true });  // others are centered
```

`setRootComponent()` stretches layout containers (`Box`, `Flex`, `Grid`) to fill the terminal and keeps them sized as it resizes. Other components are centered. Pass `{ fill, center }` to choose.

For several independently positioned components, use `addComponent()`, `removeComponent(id)` and `getComponent(id)`.

## Useful methods

| Method | What it does |
| --- | --- |
| `focus(id)`, `focusNext()`, `focusPrevious()` | Move keyboard focus |
| `onKey(combo, handler)`, `offKey(combo)` | Global shortcuts such as `'ctrl+s'` |
| `onMouse(handler)` | Receive every mouse event |
| `onResize(cb)`, `onStop(cb)` | React to terminal resizes and shutdown |
| `requestRender()` | Schedule a frame. Several calls coalesce into one. |
| `setRenderMode(mode)` | Switch between `'full'` and `'diff'` at runtime |
| `sendInput(data)` | Feed raw input, which is handy in tests |
| `getTerminalSize()`, `getCapabilities()` | Inspect the terminal |
| `isRunning()` | Whether the TUI currently owns the terminal |

## Writing a component

This is the short version. [Custom components](https://emir.pulsarsoftwares.com/docs/custom-components.html) walks through a complete, tested component with focus, resizing, cleanup and layouts.

Extend `BaseComponent` and implement `render()`, which returns the component's text. Override `handleInput()` to react to input, and return `true` when you handled the event so it doesn't propagate.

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
            this.markDirty();   // ask for a redraw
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

- The constructor takes an id, a position and a size, all in terminal cells.
- Call `markDirty()` whenever what you draw changes. The renderer skips clean components in diff mode.
- Set `focusable = false` on components that should never take focus, such as labels.

## Live updates

For a clock, a log tail or a progress bar fed by background work, change the component's state, call `markDirty()`, then either call `tui.requestRender()` or set `refreshInterval` so dirty components redraw on a timer. Pair this with `renderMode: 'diff'` so each update writes only the changed cells.

---
Source: https://emir.pulsarsoftwares.com/docs/tui.html

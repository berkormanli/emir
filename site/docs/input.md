# Keys, mouse and focus

Raw terminal input becomes structured InputEvents. Keys go to the focused component, shortcuts run first, and the mouse focuses whatever you click.

## Input events

```ts
{ type: 'key', key: 'up', ctrl: false, alt: false, shift: false }
{ type: 'mouse', mouse: { x: 10, y: 4, button: 'left', action: 'press' } } // 0-based cells
{ type: 'paste', text: 'hello world' }                                      // bracketed paste
```

## Keys

- Printable characters, plus `enter`, `escape`, `tab`, `backspace`, `delete`, `space`, the arrows, `home`/`end`, `pageup`/`pagedown`, `insert` and `f1`–`f12`.
- Ctrl, Alt and Shift modifiers, for example Ctrl+↑ and Shift+Tab.
- Several keys arriving in one read become separate key events; bracketed pastes arrive as a single `paste` event (enabled by default, disable with `bracketedPaste: false`).
- Escape sequences split across reads are reassembled.

## Shortcuts

```ts
tui.onKey('ctrl+s', () => save());
tui.onKey('f1', () => showHelp());
tui.onKey('alt+x', () => tui.stop());
tui.onKey('shift+tab', () => false); // return false to let the key through
```

Shortcuts run before the focused component. Return `false` from the handler to pass the key on. Remove a shortcut with `tui.offKey(combo)`.

> **Note:** Avoid binding plain letters if a text field might need them. A shortcut on `q` fires even while someone types in a form.

## Mouse

Enable it with `new TUI(..., { mouse: true })`. emir reports `press`, `release`, `drag`, `move` and `scroll` (`wheel-up`/`wheel-down`) using SGR encoding, so coordinates stay correct on wide terminals.

```ts
import { getMouseEvent } from 'emir';

tui.onMouse((event) => {
    const mouse = getMouseEvent(event);
    if (mouse?.action === 'press') console.error(mouse.x, mouse.y);
});
```

`getMouseEvent(event)` also accepts the shorthand `{ type: 'mouse', position, button }` form.

## Focus

- Key events go only to the focused component, so components never compete for a key.
- Tab/Shift+Tab cycle focus across top-level components and focusable children inside layout containers (`Box`, `Flex`, `Grid`) when the focused component doesn't use Tab itself.
- A mouse press focuses the topmost component under the pointer. Drags and releases stay with the component that received the press.
- Move focus from code with `tui.focus(id)`, `focusNext()` and `focusPrevious()`, and read it with `getFocusedComponent()`.

## Built-in keys

| Key | Default | Option |
| --- | --- | --- |
| Ctrl+C | Stops the app | `exitOnCtrlC` |
| Esc | Stops the app, but only if no component handled it | `exitOnEscape` |
| Ctrl+Z | Suspends to the shell (not on Windows) | `suspendOnCtrlZ` |

## Lower-level pieces

`InputManager`, `FocusManager`, `parseInputSequence`, `normalizeKeyCombo` and `eventToKeyCombo` are exported for custom setups. For keymaps, modes and macros, see `EnhancedInputManager` in [Runtime core](https://emir.pulsarsoftwares.com/docs/runtime.html).

---
Source: https://emir.pulsarsoftwares.com/docs/input.html

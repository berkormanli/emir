# Custom components

Build a component from scratch: draw it, handle keys, show focus, follow resizes, clean up, and place it in a layout. The code on this page is examples/custom-component.ts, which is type-checked and tested.

The example is a `Checklist`: a titled list where ↑/↓ move, Space toggles an item, and a status line briefly confirms each change. Two of them sit side by side in a `Flex`, and Tab switches between them. Run it from a clone of the repository:

```bash
bun examples/custom-component.ts
```

## The contract

Extend `BaseComponent`. It stores `id`, `position`, `size`, `visible` and a `state` object with `focused` and `dirty` flags. You implement one method and override the rest as needed.

| Member | You | What it is for |
| --- | --- | --- |
| `render(): string` | implement | Return exactly `size.height` lines of `size.width` cells. ANSI styling is allowed. |
| `handleInput(event): boolean` | override | React to keys and mouse events. Return `true` only for events you used. |
| `markDirty()` / `markClean()` | call | Ask for a redraw after a change, and clear the flag when you render. |
| `isFocused()` | call | Draw differently while you have the keyboard. |
| `onFocus()` / `onBlur()` | override | Run code when focus arrives or leaves. The redraw is already requested. |
| `setSize(size)` | call or override | Containers and the TUI call it on layout and resize. |
| `onDestroy()` | override | Release timers, listeners and other resources. Runs when someone calls `destroy()`. |
| `focusable` | set | `false` for components that never take focus, such as labels. |

## 1. State and constructor

Pass the id, a position and a size to `super()`. Position and size are in terminal cells. Inside a layout container the position is set for you, so `{ x: 0, y: 0 }` is fine.

```ts
import { TUI, BaseComponent, Flex, AnsiUtils, type InputEvent, type Size } from 'emir';

export interface ChecklistItem {
    label: string;
    done: boolean;
}

export class Checklist extends BaseComponent {
    private items: ChecklistItem[];
    private cursor = 0;
    private scroll = 0;
    private status: string | null = null;
    private statusTimer?: ReturnType<typeof setTimeout>;
    private onChange?: (items: ChecklistItem[]) => void;

    constructor(id: string, private title: string, items: ChecklistItem[], size: Size = { width: 30, height: 8 }) {
        super(id, { x: 0, y: 0 }, size);
        this.items = items.map((item) => ({ ...item }));
    }

    setOnChange(callback: (items: ChecklistItem[]) => void): void {
        this.onChange = callback;
    }

    getItems(): ChecklistItem[] {
        return this.items.map((item) => ({ ...item }));
    }
```

## 2. Render to your exact size

```ts
    render(): string {
        const { width, height } = this.size;
        const focused = this.isFocused();
        const listHeight = Math.max(0, height - 2); // title row and status row

        // Keep the cursor in view when the list is taller than the component
        if (this.cursor < this.scroll) this.scroll = this.cursor;
        if (this.cursor >= this.scroll + listHeight) this.scroll = this.cursor - listHeight + 1;

        const fit = (text: string) => AnsiUtils.padEnd(AnsiUtils.truncate(text, width, '…'), width);
        const title = AnsiUtils.bold() + fit(`${focused ? '▸' : ' '} ${this.title}`) + AnsiUtils.reset();

        const rows: string[] = [];
        for (let i = this.scroll; i < this.scroll + listHeight; i++) {
            const item = this.items[i];
            if (!item) { rows.push(' '.repeat(width)); continue; }
            const line = fit(` ${item.done ? '[x]' : '[ ]'} ${item.label}`);
            // Only show the cursor while focused, so the user can tell which list has the keys
            rows.push(i === this.cursor && focused ? AnsiUtils.reverse() + line + AnsiUtils.reset() : line);
        }

        const done = this.items.filter((item) => item.done).length;
        const status = AnsiUtils.dim() + fit(` ${this.status ?? `${done}/${this.items.length} done`}`) + AnsiUtils.reset();

        this.markClean();
        return [title, ...rows, status].slice(0, height).join('\n');
    }
}
```

- **Fill the whole rectangle.** Pad short lines and add blank rows, so every cell you own is drawn on every frame and layouts line up.
- **Never draw wider than `size.width`.** A long line wraps in the terminal and pushes everything below it down. `AnsiUtils.truncate()` and `AnsiUtils.padEnd()` measure visible width and skip ANSI codes, so styled text keeps its alignment.
- **Read `this.size` on every render.** Then resizing needs no extra code.
- **Call `markClean()`** so the renderer knows this frame is current.

## 3. Handle keys

```ts
handleInput(event: InputEvent): boolean {
    if (event.type !== 'key' || event.ctrl || event.alt) return false;
    switch (event.key) {
        case 'up':    return this.moveTo(this.cursor - 1);
        case 'down':  return this.moveTo(this.cursor + 1);
        case 'home':  return this.moveTo(0);
        case 'end':   return this.moveTo(this.items.length - 1);
        case 'space': return this.toggle();
        default:      return false; // Tab, Escape and shortcuts keep working
    }
}

private moveTo(index: number): boolean {
    const next = Math.max(0, Math.min(this.items.length - 1, index));
    if (next !== this.cursor) {
        this.cursor = next;
        this.markDirty();
    }
    return true; // handled, even at the edges, so the key does not propagate
}

private toggle(): boolean {
    const item = this.items[this.cursor];
    if (!item) return false;
    item.done = !item.done;
    this.onChange?.(this.getItems());
    this.flashStatus(item.done ? 'Done!' : 'Reopened');
    this.markDirty();
    return true;
}
```

Keys arrive as `{ type: 'key', key, ctrl, alt, shift }`, with names like `'up'`, `'enter'`, `'space'`, `'tab'` and single characters. The full list is in [Keys, mouse and focus](https://emir.pulsarsoftwares.com/docs/input.html).

- Return `true` for keys you use, even when nothing changes (pressing ↑ on the first row). Otherwise the key moves on to the TUI.
- Return `false` for everything else. The TUI uses Tab to move focus and an unhandled Esc to quit, and an app may bind shortcuts. A component that swallows every key breaks all of them.
- Leave Ctrl and Alt combinations alone unless the component owns them.

## 4. Show focus

Only the focused component receives keys, so make it obvious which one that is. The checklist draws a marker in its title and only highlights the cursor row while `isFocused()` is true. `focus()` and `blur()` already mark the component dirty, so nothing else is needed. Override `onFocus()` or `onBlur()` when focus should trigger work, such as starting a cursor blink.

## 5. Follow resizes

You rarely handle resizing yourself:

- `tui.setRootComponent(layout)` stretches a `Box`, `Flex` or `Grid` to the terminal and resizes it when the terminal changes.
- Containers call `setSize()` on each child when they lay out.
- Because `render()` reads `this.size`, the next frame fits.

If a size change needs work up front, such as re-wrapping text, override `setSize()` and call `super.setSize(size)` first. For a component placed with `addComponent()`, listen with `tui.onResize((size) => ...)` and reposition it.

## 6. Clean up

```ts
// A timer clears the status message. The component marks itself dirty
// when it fires; the TUI redraws dirty components on its refreshInterval.
private flashStatus(text: string): void {
    this.status = text;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
        this.status = null;
        this.markDirty();
    }, 1500);
}

protected onDestroy(): void {
    clearTimeout(this.statusTimer);
    this.onChange = undefined;
}
```

- Changes that happen outside input handling (timers, network replies, file watchers) need a frame. Mark the component dirty, then call `tui.requestRender()` or set the TUI's `refreshInterval` option so dirty components redraw on a timer. The example uses `refreshInterval`, so it needs no reference to the TUI.
- `tui.stop()` restores the terminal but does not destroy your components. Call `destroy()` yourself, for example from `tui.onStop()`, or pending timers keep the process alive.

## 7. Use it in a layout

```ts
async function main() {
    const tui = new TUI('checklists', '1.0.0', 'Custom component demo', {
        renderMode: 'diff',
        refreshInterval: 100, // picks up the status timer's markDirty()
        exitProcess: false
    });

    const today = new Checklist('today', 'Today', [
        { label: 'Write the release notes', done: false },
        { label: 'Review the open pull request', done: true },
        { label: 'Reply to issue reports', done: false }
    ]);
    const later = new Checklist('later', 'Later', [
        { label: 'Profile the diff renderer', done: false },
        { label: 'Add a Windows CI job', done: false }
    ]);

    // Flex sets each child's size and position, and calls setSize() again
    // when the terminal is resized; render() reads this.size every frame.
    const layout = new Flex('layout', { direction: 'row', gap: 2 });
    layout.addFlexItem({ component: today, flexGrow: 1 });
    layout.addFlexItem({ component: later, flexGrow: 1 });

    // A container passes keys to the child whose isFocused() is true. Moving
    // focus between children is up to the app.
    const lists = [today, later];
    let active = 0;
    today.focus();
    const cycle = (step: number) => {
        lists[active].blur();
        active = (active + step + lists.length) % lists.length;
        lists[active].focus();
    };
    tui.onKey('tab', () => cycle(1));
    tui.onKey('shift+tab', () => cycle(-1));

    tui.setRootComponent(layout); // layouts fill the terminal and follow resizes
    tui.onStop(() => lists.forEach((list) => list.destroy()));
    await tui.run();

    console.log('Today:', today.getItems().filter((i) => i.done).map((i) => i.label).join(', ') || 'nothing done');
}
```

> **Note:** The TUI moves focus between _top-level_ components. A container passes keys to whichever child has `isFocused()` set, but it does not move focus between its children. That is why the example binds Tab itself. If your components don't share a container, add them with `tui.addComponent()` and the TUI's own Tab handling works.

## 8. Test it

A component is a plain object, so you can test it without a terminal. Feed it the same byte sequences a terminal sends with `parseInputSequence`, and compare the rendered text with the ANSI codes stripped:

```ts
import { parseInputSequence, AnsiUtils } from 'emir';
import { Checklist } from './checklist';

const press = (list: Checklist, raw: string) =>
    parseInputSequence(raw).events.map((event) => list.handleInput(event));

const list = new Checklist('c', 'Todo', [{ label: 'one', done: false }], { width: 20, height: 4 });
list.focus();

expect(press(list, ' ')).toEqual([true]);           // Space toggles
expect(press(list, '\t')).toEqual([false]);          // Tab is left for the TUI
const lines = AnsiUtils.stripAnsi(list.render()).split('\n');
expect(lines).toHaveLength(4);                       // exactly its height
expect(lines.every((l) => AnsiUtils.visibleLength(l) === 20)).toBe(true);
```

The repository's own tests for this example are in [`tests/examples/custom-component.test.ts`](https://github.com/berkormanli/emir/blob/main/tests/examples/custom-component.test.ts).

## Other starting points

- **A custom form field:** extend `BaseFormField` so `Form` handles labels, validation and Tab order.
- **A container:** extend `Box`, add children with `addChild()`, and override `updateLayout()` to place them.
- **A command's interactive version:** extend `TUICommand` and build its TUI with `this.createTUI(context)`. See [Hybrid apps](https://emir.pulsarsoftwares.com/docs/hybrid.html).

---
Source: https://emir.pulsarsoftwares.com/docs/custom-components.html

#!/usr/bin/env bun

/**
 * A custom component from start to finish: rendering, keyboard input, focus,
 * resizing, cleanup and use inside a layout. The website's "Custom
 * components" guide is built from the regions in this file.
 *
 *   bun examples/custom-component.ts
 *
 * ↑/↓ move, Space toggles, Tab switches lists, Ctrl+C or Escape quits.
 */

// #region component
import { TUI, BaseComponent, Flex, AnsiUtils, type InputEvent, type Size } from '../src/index';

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
    // #endregion component

    // #region input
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
    // #endregion input

    // #region cleanup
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
    // #endregion cleanup

    // #region render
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
// #endregion render

// #region app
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
// #endregion app

if (import.meta.main) {
    main().catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    });
}

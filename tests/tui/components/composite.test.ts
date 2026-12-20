import { describe, it, expect } from 'vitest';
import { SplitPane, TabbedWindow, DashboardGrid, DraggableList } from '../../../src/experimental';
import { AnsiUtils, BaseComponent, parseInputSequence } from '../../../src/index';
import type { InputEvent } from '../../../src/index';

/** A child that fills its size with a letter, so tests can see the rect it was given. */
class Fill extends BaseComponent {
    keys: string[] = [];
    constructor(id: string, private ch: string) { super(id); }
    render(): string {
        this.markClean();
        return Array.from({ length: this.size.height }, () => this.ch.repeat(this.size.width)).join('\n');
    }
    handleInput(e: InputEvent): boolean {
        if (e.type === 'key' && (e.key === 'x' || (e.key === 's' && e.ctrl))) { this.keys.push((e.ctrl ? 'ctrl+' : '') + e.key); return true; }
        return false;
    }
}

const P = { x: 0, y: 0 };
const press = (c: BaseComponent, raw: string) => parseInputSequence(raw).events.forEach((e) => c.handleInput(e));
const DOWN = '\x1b[B', UP = '\x1b[A', RIGHT = '\x1b[C';

function expectSize(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map((line) => AnsiUtils.stripAnsi(line));
}

describe('SplitPane', () => {
    it("'vertical' puts the panes side by side and sizes them around the divider", () => {
        const sp = new SplitPane('sp', P, { width: 21, height: 5 }, { orientation: 'vertical' });
        const a = new Fill('a', 'a'); const b = new Fill('b', 'b');
        sp.setFirstPane(a); sp.setSecondPane(b);
        const lines = expectSize(sp.render(), 21, 5);
        expect(a.size).toEqual({ width: 10, height: 5 });
        expect(b.size).toEqual({ width: 10, height: 5 });
        expect(b.position).toEqual({ x: 11, y: 0 });
        expect(lines[0]).toBe('a'.repeat(10) + '│' + 'b'.repeat(10));
        expect(lines[1]).toBe('a'.repeat(10) + '┃' + 'b'.repeat(10));
    });

    it("'horizontal' stacks the panes with a rule between them", () => {
        const sp = new SplitPane('sp', P, { width: 12, height: 9 }, { orientation: 'horizontal' });
        const a = new Fill('a', 'a'); const b = new Fill('b', 'b');
        sp.setFirstPane(a); sp.setSecondPane(b);
        const lines = expectSize(sp.render(), 12, 9);
        expect(a.size.height + b.size.height).toBe(8);
        expect(lines[a.size.height]).toMatch(/^─+━+─+$/);
        expect(lines[8]).toBe('b'.repeat(12));
    });

    it('keeps the size contract when tiny, empty or collapsed', () => {
        const tiny = new SplitPane('t', P, { width: 2, height: 1 });
        tiny.setFirstPane(new Fill('a', 'a')); tiny.setSecondPane(new Fill('b', 'b'));
        expectSize(tiny.render(), 2, 1);
        expectSize(new SplitPane('e', P, { width: 15, height: 3 }).render(), 15, 3);
        const sp = new SplitPane('sp', P, { width: 20, height: 3 });
        sp.setFirstPane(new Fill('a', 'a')); sp.setSecondPane(new Fill('b', 'b'));
        sp.toggleFirstPane();
        expect(expectSize(sp.render(), 20, 3)[0]).toBe('b'.repeat(20));
    });

    it('resizes with ctrl+arrows and by dragging the divider', () => {
        const sp = new SplitPane('sp', P, { width: 41, height: 5 }, { orientation: 'vertical' });
        sp.setFirstPane(new Fill('a', 'a')); sp.setSecondPane(new Fill('b', 'b'));
        press(sp, '\x1b[1;5C');
        expect(sp.getSplitRatio()).toBeCloseTo(0.55);
        const divider = AnsiUtils.stripAnsi(sp.render().split('\n')[0]).indexOf('│');
        sp.handleInput({ type: 'mouse', mouse: { x: divider, y: 1, button: 'left', action: 'press' } } as InputEvent);
        sp.handleInput({ type: 'mouse', mouse: { x: divider - 10, y: 1, button: 'left', action: 'drag' } } as InputEvent);
        sp.handleInput({ type: 'mouse', mouse: { x: divider - 10, y: 1, button: 'left', action: 'release' } } as InputEvent);
        expect(sp.getSplitRatio()).toBeCloseTo(0.3, 1);
        expectSize(sp.render(), 41, 5);
    });

    it('sends keys to one pane only, and returns false for unused keys', () => {
        const sp = new SplitPane('sp', P, { width: 20, height: 3 });
        const a = new Fill('a', 'a'); const b = new Fill('b', 'b');
        sp.setFirstPane(a); sp.setSecondPane(b);
        b.focus();
        press(sp, 'x');
        expect(a.keys).toHaveLength(0);
        expect(b.keys).toEqual(['x']);
        expect(sp.handleInput({ type: 'key', key: 'q' } as InputEvent)).toBe(false);
    });

    it('lets the focused pane use ctrl+s before the swap shortcut', () => {
        const sp = new SplitPane('sp', P, { width: 20, height: 3 });
        const a = new Fill('a', 'a'); const b = new Fill('b', 'b');
        sp.setFirstPane(a); sp.setSecondPane(b);
        a.focus();
        press(sp, '\x13'); // ctrl+s
        expect(a.keys).toEqual(['ctrl+s']);
        expect(AnsiUtils.stripAnsi(sp.render()).startsWith('a')).toBe(true);
        a.blur();
        const c = new SplitPane('c', P, { width: 20, height: 3 });
        c.setFirstPane(new Fill('p', 'p')); c.setSecondPane(new Fill('q', 'q'));
        // Keys the panes ignore reach the split pane's own shortcuts (ctrl+1 collapses the first pane).
        expect(c.handleInput({ type: 'key', key: '1', ctrl: true } as InputEvent)).toBe(true);
        expect(AnsiUtils.stripAnsi(c.render()).startsWith('q')).toBe(true);
    });
});

describe('TabbedWindow', () => {
    const make = (width = 40, height = 6) => {
        const tw = new TabbedWindow('tw', P, { width, height }, { showCloseButtons: true });
        tw.addTab({ id: 'a', title: 'index.ts', content: new Fill('ca', 'a'), closable: true });
        tw.addTab({ id: 'b', title: 'README.md', content: new Fill('cb', 'b'), dirty: true });
        return tw;
    };

    it('draws the tab bar, a rule and content sized to the rest', () => {
        const tw = make();
        const lines = expectSize(tw.render(), 40, 6);
        expect(lines[0]).toContain('index.ts ×');
        expect(lines[0]).toContain('README.md ●');
        expect(lines[0]).not.toContain('○');
        expect(lines[1]).toMatch(/^━+─+$/);
        expect(lines[2]).toBe('a'.repeat(40));
        expect(tw.getActiveTab()!.content.size).toEqual({ width: 40, height: 4 });
    });

    it('switches tabs with ctrl+pagedown and F-keys, closes with ctrl+w', () => {
        const tw = make();
        tw.focus();
        press(tw, '\x1b[6;5~');
        expect(tw.getActiveTab()!.id).toBe('b');
        press(tw, '\x1bOP'); // F1
        expect(tw.getActiveTab()!.id).toBe('a');
        press(tw, '\x17'); // ctrl+w
        expect(tw.getTabs().map((t) => t.id)).toEqual(['b']);
        expectSize(tw.render(), 40, 6);
    });

    it('keeps the active tab visible when tabs overflow', () => {
        const tw = new TabbedWindow('tw', P, { width: 30, height: 4 });
        for (let i = 0; i < 8; i++) tw.addTab({ id: String(i), title: `file-${i}.ts`, content: new Fill('c' + i, String(i)) });
        tw.selectTab('6');
        const lines = expectSize(tw.render(), 30, 4);
        expect(lines[0]).toContain('file-6.ts');
        expect(lines[0].startsWith('‹')).toBe(true);
        expect(lines[2]).toBe('6'.repeat(30));
    });

    it('clicking the close button closes the tab', () => {
        const tw = make(60, 4);
        const bar = AnsiUtils.stripAnsi(tw.render().split('\n')[0]);
        tw.handleInput({ type: 'mouse', mouse: { x: bar.indexOf('×'), y: 0, button: 'left', action: 'press' } } as InputEvent);
        expect(tw.getTabs().map((t) => t.id)).toEqual(['b']);
    });

    it('renders empty, bottom-bar and tiny windows to size', () => {
        expect(expectSize(new TabbedWindow('e', P, { width: 30, height: 5 }).render(), 30, 5).join('')).toContain('No tabs open');
        const bottom = new TabbedWindow('b', P, { width: 30, height: 5 }, { tabBarPosition: 'bottom' });
        bottom.addTab({ id: 'a', title: 'One', content: new Fill('ca', 'a') });
        const lines = expectSize(bottom.render(), 30, 5);
        expect(lines[4]).toContain('One');
        expect(lines[0]).toBe('a'.repeat(30));
        expectSize(make(6, 1).render(), 6, 1);
        expectSize(make(1, 3).render(), 1, 3);
    });
});

describe('DashboardGrid', () => {
    const make = () => {
        const d = new DashboardGrid('dg', P, { width: 60, height: 14 }, { columns: 4, rows: 3, showBorders: true });
        d.addWidget({ id: 'w1', component: new Fill('a', 'a'), x: 0, y: 0, width: 2, height: 1, title: 'CPU' });
        d.addWidget({ id: 'w2', component: new Fill('b', 'b'), x: 2, y: 0, width: 2, height: 2, title: 'Users', movable: true });
        return d;
    };

    it('draws each widget in a titled box with content sized to the inside', () => {
        const d = make();
        const lines = expectSize(d.render(), 60, 14);
        expect(lines[0]).toBe('┌─ CPU ' + '─'.repeat(22) + '┐┌─ Users ' + '─'.repeat(20) + '┐');
        expect(lines[1]).toBe('│' + 'a'.repeat(28) + '││' + 'b'.repeat(28) + '│');
        expect(d.getWidget('w1')!.component.size).toEqual({ width: 28, height: 2 });
        expect(d.getWidget('w2')!.component.size).toEqual({ width: 28, height: 7 });
        expect(lines[13]).toBe(' '.repeat(60));
    });

    it('selects with arrows, moves with ctrl+arrows and refuses overlaps', () => {
        const d = make();
        d.focus();
        press(d, DOWN);
        press(d, RIGHT);
        press(d, '\x1b[1;5B'); // ctrl+down
        expect(d.getWidget('w2')!.y).toBe(1);
        press(d, '\x1b[1;5D'); // ctrl+left: rows 1-2 are free under w1
        expect(d.getWidget('w2')!.x).toBe(1);
        press(d, '\x1b[1;5A'); // ctrl+up would overlap w1: refused
        expect(d.getWidget('w2')!.y).toBe(1);
        press(d, UP); // select w1, which is not movable
        expect(d.handleInput({ type: 'key', key: 'right', ctrl: true } as InputEvent)).toBe(false);
        expect(d.getWidget('w1')!.x).toBe(0);
        expectSize(d.render(), 60, 14);
    });

    it('highlights the selected widget border', () => {
        const d = make();
        d.selectWidget('w2');
        const top = d.render().split('\n')[0];
        const plainTop = AnsiUtils.stripAnsi(top);
        expect(plainTop).toContain('Users');
        expect(top).not.toBe(make().render().split('\n')[0]);
    });

    it('keeps the size contract for tiny, overlapping and resized grids', () => {
        const d = new DashboardGrid('d', P, { width: 7, height: 2 }, { columns: 3, rows: 3 });
        d.addWidget({ id: 'a', component: new Fill('a', 'a'), x: 0, y: 0, width: 3, height: 3, title: 'Title' });
        expectSize(d.render(), 7, 2);
        const o = new DashboardGrid('o', P, { width: 30, height: 6 }, { columns: 3, rows: 2, allowOverlap: true });
        o.addWidget({ id: 'a', component: new Fill('a', 'a'), x: 0, y: 0, width: 2, height: 2 });
        o.addWidget({ id: 'b', component: new Fill('b', '日'), x: 1, y: 0, width: 2, height: 1, title: '日本' });
        expectSize(o.render(), 30, 6);
        o.setSize({ width: 41, height: 9 });
        expectSize(o.render(), 41, 9);
    });
});

describe('DraggableList', () => {
    const make = (config = {}) => {
        const l = new DraggableList('dl', P, { width: 30, height: 6 }, { showHandles: true, ...config });
        l.addItem({ id: '1', text: 'Write tests' });
        l.addItem({ id: '2', text: 'Fix render bug' });
        l.addItem({ id: '3', text: 'Disabled item', disabled: true });
        l.addItem({ id: '4', text: 'Ship it' });
        return l;
    };

    it('highlights the cursor row across the full width when focused', () => {
        const l = make();
        l.focus();
        const raw = l.render().split('\n');
        const lines = expectSize(l.render(), 30, 6);
        expect(lines[0]).toContain('⋮⋮ Write tests');
        expect(raw[0]).toMatch(/\x1b\[(4\d|10\d)m/); // background color on the cursor row
        expect(raw[1]).not.toMatch(/\x1b\[(4\d|10\d)m/);
    });

    it('skips disabled items and reorders with ctrl+d', () => {
        const l = make();
        l.focus();
        press(l, DOWN); press(l, DOWN);
        expect(l.getSelectedItems().map((i) => i.id)).toEqual(['4']);
        press(l, '\x04'); press(l, UP); press(l, UP); press(l, '\r');
        expect(l.getItems().map((i) => i.id)).toEqual(['1', '4', '2', '3']);
        press(l, '\x04'); press(l, DOWN);
        expect(l.handleInput({ type: 'key', key: 'tab' } as InputEvent)).toBe(false);
        press(l, '\x1b');
        expect(l.getItems().map((i) => i.id)).toEqual(['1', '4', '2', '3']);
    });

    it('toggles multi-select markers with space and scrolls long lists', () => {
        const l = new DraggableList('dl', P, { width: 24, height: 4 }, { multiSelect: true });
        for (let i = 0; i < 20; i++) l.addItem({ id: String(i), text: `Item ${i}` });
        l.focus();
        press(l, ' ');
        for (let i = 0; i < 10; i++) press(l, DOWN);
        press(l, ' ');
        const lines = expectSize(l.render(), 24, 4);
        expect(l.getSelectedItems().map((i) => i.id)).toEqual(['0', '10']);
        expect(lines[3]).toContain('✓');
        expect(lines[3]).toContain('Item 10');
    });

    it('renders the placeholder and tiny sizes to size, and ignores unused keys', () => {
        const empty = new DraggableList('e', P, { width: 20, height: 3 });
        expect(expectSize(empty.render(), 20, 3)[1]).toContain('Drag items here');
        expectSize(make().render(), 30, 6);
        const tiny = new DraggableList('t', P, { width: 4, height: 1 });
        tiny.addItem({ id: '1', text: '日本語のテキスト' });
        expectSize(tiny.render(), 4, 1);
        expect(make().handleInput({ type: 'key', key: 'q' } as InputEvent)).toBe(false);
        expect(make().handleInput({ type: 'key', key: 'tab' } as InputEvent)).toBe(false);
    });
});

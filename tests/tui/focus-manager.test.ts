import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FocusManager, isFocusable } from '../../src/tui/focus-manager';
import { BaseComponent } from '../../src/tui/base-component';
import type { InputEvent } from '../../src/tui/types';

class Probe extends BaseComponent {
    received: InputEvent[] = [];
    handles: (e: InputEvent) => boolean;
    focusable?: boolean;

    constructor(id: string, x = 0, y = 0, w = 10, h = 3, handles: (e: InputEvent) => boolean = () => true) {
        super(id, { x, y }, { width: w, height: h });
        this.handles = handles;
    }

    render(): string {
        return this.id;
    }

    handleInput(input: InputEvent): boolean {
        this.received.push(input);
        return this.handles(input);
    }
}

const key = (k: string, shift = false): InputEvent => ({ type: 'key', key: k, ctrl: false, alt: false, shift });
const press = (x: number, y: number): InputEvent => ({ type: 'mouse', mouse: { x, y, button: 'left', action: 'press' } });

describe('FocusManager', () => {
    let fm: FocusManager;
    let a: Probe;
    let b: Probe;
    let c: Probe;

    beforeEach(() => {
        fm = new FocusManager();
        a = new Probe('a', 0, 0);
        b = new Probe('b', 20, 0);
        c = new Probe('c', 40, 0);
        fm.setComponents([a, b, c]);
    });

    it('treats BaseComponents as focusable unless focusable is false', () => {
        expect(isFocusable(a)).toBe(true);
        a.focusable = false;
        expect(isFocusable(a)).toBe(false);
        const plain = { id: 'p', position: { x: 0, y: 0 }, size: { width: 1, height: 1 }, visible: true,
            render: () => '', handleInput: () => false, focus() {}, blur() {}, update() {} };
        expect(isFocusable(plain)).toBe(false);
    });

    it('sends key events only to the focused component', () => {
        fm.focus(b);
        expect(fm.handleInput(key('x'))).toBe(true);
        expect(b.received).toHaveLength(1);
        expect(a.received).toHaveLength(0);
        expect(c.received).toHaveLength(0);
    });

    it('broadcasts to visible components when nothing is focused, stopping at the first handler', () => {
        a.handles = () => false;
        b.visible = false;
        fm.handleInput(key('x'));
        expect(a.received).toHaveLength(1);
        expect(b.received).toHaveLength(0);
        expect(c.received).toHaveLength(1);

        const d = new Probe('d');
        fm.setComponents([a, c, d]);
        fm.handleInput(key('y'));
        expect(d.received).toHaveLength(0);
    });

    it('cycles focus with tab and shift+tab when the focused component ignores tab', () => {
        for (const p of [a, b, c]) p.handles = () => false;
        fm.focus(a);
        expect(fm.handleInput(key('tab'))).toBe(true);
        expect(fm.getFocused()).toBe(b);
        expect(b.isFocused()).toBe(true);
        expect(a.isFocused()).toBe(false);
        fm.handleInput(key('tab'));
        fm.handleInput(key('tab'));
        expect(fm.getFocused()).toBe(a);
        fm.handleInput(key('tab', true));
        expect(fm.getFocused()).toBe(c);
    });

    it('does not move focus when the focused component consumes tab', () => {
        fm.focus(a);
        fm.handleInput(key('tab'));
        expect(fm.getFocused()).toBe(a);
    });

    it('skips invisible and non-focusable components', () => {
        a.visible = false;
        b.focusable = false;
        expect(fm.getFocusableComponents()).toEqual([c]);
        expect(fm.focusFirst()).toBe(c);
        expect(fm.focusNext()).toBe(c);
    });

    it('focusFirst keeps existing focus', () => {
        fm.focus(b);
        expect(fm.focusFirst()).toBe(b);
    });

    it('focuses by id', () => {
        expect(fm.focusById('c')).toBe(true);
        expect(fm.getFocused()).toBe(c);
        expect(fm.focusById('missing')).toBe(false);
        expect(fm.getFocused()).toBe(c);
    });

    it('notices focus changed directly on components', () => {
        fm.focus(a);
        a.blur();
        c.focus();
        expect(fm.getFocused()).toBe(c);
    });

    it('focuses the topmost component under a mouse press and passes the event', () => {
        const top = new Probe('top', 0, 0, 10, 3);
        fm.setComponents([a, b, top]);
        fm.focus(b);
        const event = press(2, 1);
        expect(fm.handleInput(event)).toBe(true);
        expect(fm.getFocused()).toBe(top);
        expect(top.received).toEqual([event]);
        expect(a.received).toHaveLength(0);
    });

    it('finds the component at a point', () => {
        expect(fm.componentAt(21, 1)).toBe(b);
        expect(fm.componentAt(15, 1)).toBeNull();
        b.visible = false;
        expect(fm.componentAt(21, 1)).toBeNull();
    });

    it('returns false for clicks on empty space', () => {
        expect(fm.handleInput(press(15, 10))).toBe(false);
    });

    it('sends drags and releases to the focused component even outside it', () => {
        fm.focus(a);
        const drag: InputEvent = { type: 'mouse', mouse: { x: 45, y: 1, button: 'left', action: 'drag' } };
        const release: InputEvent = { type: 'mouse', mouse: { x: 45, y: 1, button: 'left', action: 'release' } };
        fm.handleInput(drag);
        fm.handleInput(release);
        expect(a.received).toEqual([drag, release]);
        expect(c.received).toHaveLength(0);
        expect(fm.getFocused()).toBe(a);
    });

    it('accepts shorthand mouse events', () => {
        fm.handleInput({ type: 'mouse', button: 0, position: { x: 41, y: 0 } });
        expect(fm.getFocused()).toBe(c);
    });

    it('calls onFocusChange', () => {
        const spy = vi.fn();
        fm.setOnFocusChange(spy);
        fm.focus(a);
        fm.focus(a);
        fm.focus(b);
        fm.focus(null);
        expect(spy.mock.calls.map(call => call[0]?.id ?? null)).toEqual(['a', 'b', null]);
        expect(b.isFocused()).toBe(false);
    });

    it('drops focus on removed components', () => {
        fm.focus(b);
        fm.setComponents([a, c]);
        b.blur();
        expect(fm.getFocused()).toBeNull();
    });

    it('traverses focusable children inside layout containers', () => {
        const child1 = new Probe('child1', 0, 0, 10, 3, () => false);
        const child2 = new Probe('child2', 12, 0, 10, 3, () => false);
        const container = new Probe('container', 5, 5, 30, 5, () => false) as Probe & {
            getChildren: () => BaseComponent[];
        };
        container.getChildren = () => [child1, child2];

        fm.setComponents([container]);
        expect(fm.getFocusableComponents()).toEqual([child1, child2]);
        expect(fm.focusById('child2')).toBe(true);
        expect(fm.getFocused()).toBe(child2);

        fm.handleInput(key('tab'));
        expect(fm.getFocused()).toBe(child1);

        // Clicking inside child2 (container origin 5,5 + child2 origin 12,0) focuses child2
        fm.handleInput(press(18, 6));
        expect(fm.getFocused()).toBe(child2);
    });
});

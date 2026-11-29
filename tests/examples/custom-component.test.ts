import { describe, it, expect, vi } from 'vitest';
import { Checklist } from '../../examples/custom-component';
import { AnsiUtils, Flex, parseInputSequence } from '../../src/index';

// The Checklist example is what the "Custom components" guide teaches, so
// keep it working.
const keys = (list: Checklist, input: string) =>
    parseInputSequence(input).events.map((event) => list.handleInput(event));
const plain = (list: Checklist) => AnsiUtils.stripAnsi(list.render()).split('\n');

describe('examples/custom-component Checklist', () => {
    const items = () => [
        { label: 'one', done: false },
        { label: 'two', done: true },
        { label: 'three', done: false }
    ];

    it('renders exactly its size', () => {
        const list = new Checklist('c', 'Todo', items(), { width: 20, height: 5 });
        const lines = plain(list);
        expect(lines).toHaveLength(5);
        for (const line of lines) expect(AnsiUtils.visibleLength(line)).toBe(20);
        expect(lines[0]).toContain('Todo');
        expect(lines[4]).toContain('1/3 done');
    });

    it('moves, toggles and reports changes', () => {
        const list = new Checklist('c', 'Todo', items());
        const onChange = vi.fn();
        list.setOnChange(onChange);
        list.focus();

        expect(keys(list, '\x1b[B ')).toEqual([true, true]); // down, space
        expect(list.getItems()[1].done).toBe(false);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(plain(list).at(-1)).toContain('Reopened');
    });

    it('lets keys it does not use propagate', () => {
        const list = new Checklist('c', 'Todo', items());
        expect(keys(list, '\t\x1b')).toEqual([false, false]); // tab, escape
    });

    it('only highlights the cursor while focused', () => {
        const list = new Checklist('c', 'Todo', items());
        expect(list.render()).not.toContain(AnsiUtils.reverse());
        list.focus();
        expect(list.render()).toContain(AnsiUtils.reverse());
        list.blur();
        expect(list.render()).not.toContain(AnsiUtils.reverse());
    });

    it('scrolls to keep the cursor in view and follows resizes', () => {
        const list = new Checklist('c', 'Todo', items(), { width: 20, height: 3 }); // one list row
        list.focus();
        keys(list, '\x1b[F'); // end
        expect(plain(list)[1]).toContain('three');

        list.setSize({ width: 12, height: 6 });
        const lines = plain(list);
        expect(lines).toHaveLength(6);
        expect(AnsiUtils.visibleLength(lines[1])).toBe(12);
    });

    it('gets sized by a layout container', () => {
        const a = new Checklist('a', 'A', items());
        const b = new Checklist('b', 'B', items());
        const row = new Flex('row', { direction: 'row', gap: 2 });
        row.addFlexItem({ component: a, flexGrow: 1 });
        row.addFlexItem({ component: b, flexGrow: 1 });
        row.setSize({ width: 42, height: 6 });
        expect(a.size).toEqual({ width: 20, height: 6 });
        expect(b.size.height).toBe(6);
    });

    it('clears its timer on destroy', () => {
        vi.useFakeTimers();
        try {
            const list = new Checklist('c', 'Todo', items());
            list.focus();
            keys(list, ' ');
            expect(vi.getTimerCount()).toBe(1);
            list.destroy();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});

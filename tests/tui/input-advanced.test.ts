import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    InputManager,
    parseInputSequence,
    normalizeKeyCombo,
    eventToKeyCombo,
    getMouseEvent
} from '../../src/tui/input-manager';
import type { InputEvent } from '../../src/tui/types';

const key = (k: string, ctrl = false, alt = false, shift = false): InputEvent => ({ type: 'key', key: k, ctrl, alt, shift });

describe('parseInputSequence', () => {
    it('splits several characters in one chunk', () => {
        const { events, rest } = parseInputSequence('abc');
        expect(events.map(e => e.key)).toEqual(['a', 'b', 'c']);
        expect(rest).toBe('');
    });

    it('splits several escape sequences in one chunk', () => {
        const { events } = parseInputSequence('\x1b[A\x1b[B');
        expect(events.map(e => e.key)).toEqual(['up', 'down']);
    });

    it('returns incomplete CSI sequences as rest', () => {
        const { events, rest } = parseInputSequence('a\x1b[');
        expect(events.map(e => e.key)).toEqual(['a']);
        expect(rest).toBe('\x1b[');
    });

    it('returns incomplete X10 mouse sequences as rest', () => {
        const { events, rest } = parseInputSequence('\x1b[M ');
        expect(events).toEqual([]);
        expect(rest).toBe('\x1b[M ');
    });

    describe('SGR mouse', () => {
        it('parses a left press with 0-based coordinates', () => {
            const { events } = parseInputSequence('\x1b[<0;10;5M');
            expect(events).toEqual([{ type: 'mouse', mouse: { x: 9, y: 4, button: 'left', action: 'press' } }]);
        });

        it('parses a release (lowercase m)', () => {
            const { events } = parseInputSequence('\x1b[<0;10;5m');
            expect(events[0].mouse).toMatchObject({ x: 9, y: 4, button: 'left', action: 'release' });
        });

        it('parses a drag (motion bit with a button held)', () => {
            const { events } = parseInputSequence('\x1b[<32;11;5M');
            expect(events[0].mouse).toMatchObject({ x: 10, y: 4, button: 'left', action: 'drag' });
        });

        it('parses motion without buttons as move', () => {
            const { events } = parseInputSequence('\x1b[<35;3;3M');
            expect(events[0].mouse).toMatchObject({ button: 'none', action: 'move' });
        });

        it('parses wheel up and down', () => {
            const up = parseInputSequence('\x1b[<64;1;1M').events[0].mouse;
            const down = parseInputSequence('\x1b[<65;1;1M').events[0].mouse;
            expect(up).toMatchObject({ x: 0, y: 0, button: 'wheel-up', action: 'scroll' });
            expect(down).toMatchObject({ button: 'wheel-down', action: 'scroll' });
        });

        it('reports modifier bits', () => {
            const { events } = parseInputSequence('\x1b[<20;1;1M'); // 4 shift + 16 ctrl
            expect(events[0].mouse).toMatchObject({ button: 'left', shift: true, ctrl: true });
        });

        it('parses right and middle buttons', () => {
            expect(parseInputSequence('\x1b[<1;2;2M').events[0].mouse?.button).toBe('middle');
            expect(parseInputSequence('\x1b[<2;2;2M').events[0].mouse?.button).toBe('right');
        });
    });

    it('parses X10 mouse events', () => {
        const data = '\x1b[M' + String.fromCharCode(32 + 2) + String.fromCharCode(33 + 4) + String.fromCharCode(33 + 7);
        const { events } = parseInputSequence(data);
        expect(events[0]).toEqual({ type: 'mouse', mouse: { x: 4, y: 7, button: 'right', action: 'press' } });
    });

    describe('modifier keys', () => {
        it('ctrl+up', () => {
            expect(parseInputSequence('\x1b[1;5A').events[0]).toEqual(key('up', true));
        });

        it('shift+right', () => {
            expect(parseInputSequence('\x1b[1;2C').events[0]).toEqual(key('right', false, false, true));
        });

        it('alt+shift+down', () => {
            expect(parseInputSequence('\x1b[1;4B').events[0]).toEqual(key('down', false, true, true));
        });

        it('ctrl+delete', () => {
            expect(parseInputSequence('\x1b[3;5~').events[0]).toEqual(key('delete', true));
        });

        it('shift+tab', () => {
            expect(parseInputSequence('\x1b[Z').events[0]).toEqual(key('tab', false, false, true));
        });

        it('alt+enter', () => {
            expect(parseInputSequence('\x1b\r').events[0]).toEqual(key('enter', false, true));
        });

        it('alt+uppercase letter keeps shift', () => {
            expect(parseInputSequence('\x1bX').events[0]).toEqual(key('x', false, true, true));
        });

        it('ctrl+space', () => {
            expect(parseInputSequence('\x00').events[0]).toEqual(key('space', true));
        });

        it('ctrl+letter', () => {
            expect(parseInputSequence('\x13').events[0]).toEqual(key('s', true));
        });

        it('function keys via CSI tilde', () => {
            expect(parseInputSequence('\x1b[15~').events[0].key).toBe('f5');
            expect(parseInputSequence('\x1b[24~').events[0].key).toBe('f12');
        });
    });

    it('keeps emoji (surrogate pairs) as a single key', () => {
        const { events } = parseInputSequence('😀a');
        expect(events.map(e => e.key)).toEqual(['😀', 'a']);
    });

    it('emits paste events for bracketed paste sequences (including split chunks)', () => {
        const { events } = parseInputSequence('\x1b[200~hello\nworld\x1b[201~x');
        expect(events).toEqual([
            { type: 'paste', text: 'hello\nworld' },
            { type: 'key', key: 'x', ctrl: false, alt: false, shift: false }
        ]);

        const part1 = parseInputSequence('\x1b[200~split ');
        expect(part1.events).toEqual([]);
        expect(part1.rest).toBe('\x1b[200~split ');
        const part2 = parseInputSequence(part1.rest + 'paste\x1b[201~');
        expect(part2.events).toEqual([{ type: 'paste', text: 'split paste' }]);
        expect(part2.rest).toBe('');
    });

    it('treats a double escape as escape followed by the next key', () => {
        const { events } = parseInputSequence('\x1b\x1b');
        expect(events.map(e => e.key)).toEqual(['escape', 'escape']);
    });

    it('reports focus in and out', () => {
        expect(parseInputSequence('\x1b[I\x1b[O').events.map(e => e.key)).toEqual(['focusin', 'focusout']);
    });

    it('ignores unknown CSI sequences', () => {
        expect(parseInputSequence('\x1b[99xq').events.map(e => e.key)).toEqual(['q']);
    });
});

describe('normalizeKeyCombo', () => {
    it('lowercases and orders modifiers ctrl, alt, shift', () => {
        expect(normalizeKeyCombo('Ctrl+Shift+Up')).toBe('ctrl+shift+up');
        expect(normalizeKeyCombo('shift+alt+ctrl+x')).toBe('ctrl+alt+shift+x');
    });

    it('maps aliases', () => {
        expect(normalizeKeyCombo('Esc')).toBe('escape');
        expect(normalizeKeyCombo('ctrl+Return')).toBe('ctrl+enter');
        expect(normalizeKeyCombo('PgUp')).toBe('pageup');
        expect(normalizeKeyCombo('cmd+s')).toBe('ctrl+s');
        expect(normalizeKeyCombo('option+a')).toBe('alt+a');
    });

    it('keeps plain keys', () => {
        expect(normalizeKeyCombo('q')).toBe('q');
        expect(normalizeKeyCombo('F1')).toBe('f1');
    });
});

describe('eventToKeyCombo', () => {
    it('builds combos from key events', () => {
        expect(eventToKeyCombo(key('c', true))).toBe('ctrl+c');
        expect(eventToKeyCombo(key('tab', false, false, true))).toBe('shift+tab');
        expect(eventToKeyCombo(key('x', false, true))).toBe('alt+x');
    });

    it('does not add shift for plain uppercase characters', () => {
        expect(eventToKeyCombo(key('A', false, false, true))).toBe('A');
    });

    it('lowercases letters when other modifiers are present', () => {
        expect(eventToKeyCombo(key('X', true, false, true))).toBe('ctrl+shift+x');
    });

    it('returns null for mouse events', () => {
        expect(eventToKeyCombo({ type: 'mouse', mouse: { x: 0, y: 0, button: 'left', action: 'press' } })).toBeNull();
    });
});

describe('getMouseEvent', () => {
    it('returns the canonical mouse object', () => {
        const mouse = { x: 1, y: 2, button: 'left' as const, action: 'press' as const };
        expect(getMouseEvent({ type: 'mouse', mouse })).toBe(mouse);
    });

    it('normalizes shorthand with a numeric button and position', () => {
        expect(getMouseEvent({ type: 'mouse', button: 2, position: { x: 3, y: 4 } }))
            .toEqual({ x: 3, y: 4, button: 'right', action: 'press' });
        expect(getMouseEvent({ type: 'mouse', button: 1, position: { x: 0, y: 0 } })?.button).toBe('middle');
    });

    it('accepts x/y shorthand and defaults to move without a button', () => {
        expect(getMouseEvent({ type: 'mouse', x: 5, y: 6 })).toEqual({ x: 5, y: 6, button: 'none', action: 'move' });
    });

    it('defaults wheel buttons to scroll', () => {
        expect(getMouseEvent({ type: 'mouse', button: 'wheel-up', x: 0, y: 0 })?.action).toBe('scroll');
    });

    it('keeps explicit actions and modifiers', () => {
        expect(getMouseEvent({ type: 'mouse', button: 0, x: 1, y: 1, action: 'release', ctrl: true }))
            .toEqual({ x: 1, y: 1, button: 'left', action: 'release', ctrl: true });
    });

    it('returns null without coordinates or for key events', () => {
        expect(getMouseEvent({ type: 'mouse', button: 0 })).toBeNull();
        expect(getMouseEvent(key('a'))).toBeNull();
    });
});

describe('InputManager advanced', () => {
    let manager: InputManager;

    beforeEach(() => {
        manager = new InputManager();
    });

    it('joins sequences split across chunks', () => {
        const listener = vi.fn();
        manager.addGlobalListener(listener);
        manager.feed('\x1b[');
        expect(listener).not.toHaveBeenCalled();
        manager.feed('A');
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(key('up'));
    });

    it('dispatches shortcuts', () => {
        const save = vi.fn(() => true);
        const back = vi.fn(() => true);
        const alt = vi.fn(() => true);
        manager.addShortcut('ctrl+s', save);
        manager.addShortcut('Shift+Tab', back);
        manager.addShortcut('alt+x', alt);

        manager.feed('\x13');
        manager.feed('\x1b[Z');
        manager.feed('\x1bx');

        expect(save).toHaveBeenCalledTimes(1);
        expect(back).toHaveBeenCalledTimes(1);
        expect(alt).toHaveBeenCalledTimes(1);
    });

    it('runs shortcuts before key listeners', () => {
        const order: string[] = [];
        manager.addListener('s', () => { order.push('key'); });
        manager.addShortcut('ctrl+s', () => { order.push('shortcut'); return true; });
        manager.addListener('s', () => { order.push('never'); });
        manager.feed('\x13');
        expect(order).toEqual(['shortcut']);
    });

    it('removes shortcuts', () => {
        const handler = vi.fn(() => true);
        manager.addShortcut('ctrl+s', handler);
        expect(manager.getListenerCount()).toBe(1);
        manager.removeShortcut('CTRL+S', handler);
        expect(manager.getListenerCount()).toBe(0);
        manager.feed('\x13');
        expect(handler).not.toHaveBeenCalled();
    });

    it('sends mouse events to mouse listeners and not key listeners', () => {
        const mouse = vi.fn();
        const keyListener = vi.fn();
        manager.addMouseListener(mouse);
        manager.addListener('a', keyListener);
        manager.feed('\x1b[<0;1;1M');
        expect(mouse).toHaveBeenCalledWith(expect.objectContaining({ type: 'mouse' }));
        expect(keyListener).not.toHaveBeenCalled();
        manager.removeMouseListener(mouse);
        manager.feed('\x1b[<0;1;1M');
        expect(mouse).toHaveBeenCalledTimes(1);
    });

    it('passes unhandled events to the target', () => {
        const target = { handleInput: vi.fn(() => true) };
        manager.setTarget(target);
        expect(manager.dispatch(key('a'))).toBe(true);
        expect(target.handleInput).toHaveBeenCalledWith(key('a'));
    });

    it('does not pass handled events to the target', () => {
        const target = { handleInput: vi.fn(() => true) };
        manager.setTarget(target);
        manager.addListener('a', () => true);
        manager.dispatch(key('a'));
        expect(target.handleInput).not.toHaveBeenCalled();
    });

    it('does not pass resize events to the target', () => {
        const target = { handleInput: vi.fn(() => true) };
        manager.setTarget(target);
        expect(manager.dispatch(key('resize'))).toBe(false);
        expect(target.handleInput).not.toHaveBeenCalled();
    });

    it('lets an event handler intercept fed input', () => {
        const handler = vi.fn();
        const global = vi.fn();
        manager.addGlobalListener(global);
        manager.setEventHandler(handler);
        manager.feed('ab');
        expect(handler).toHaveBeenCalledTimes(2);
        expect(global).not.toHaveBeenCalled();
        manager.setEventHandler(undefined);
        manager.feed('c');
        expect(global).toHaveBeenCalledTimes(1);
    });

    it('dispatches in the order global → shortcut → key → target', () => {
        const order: string[] = [];
        manager.addGlobalListener(() => { order.push('global'); });
        manager.addShortcut('ctrl+k', () => { order.push('shortcut'); return false; });
        manager.addListener('k', () => { order.push('key'); });
        manager.setTarget({ handleInput: () => { order.push('target'); return false; } });
        const handled = manager.dispatch(key('k', true));
        expect(order).toEqual(['global', 'shortcut', 'key', 'target']);
        expect(handled).toBe(false);
    });

    it('clears shortcuts and mouse listeners with clearListeners', () => {
        manager.addShortcut('ctrl+a', () => true);
        manager.addMouseListener(() => true);
        manager.clearListeners();
        expect(manager.getListenerCount()).toBe(0);
    });
});

import { describe, it, expect, afterEach } from 'vitest';
import {
    AnsiUtils,
    BaseComponent,
    Text,
    Button,
    Spinner,
    TaskList,
    ScrollView,
    TextArea,
    MultiSelect,
    KeyHints
} from '../../src/index';

function expectFrame(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => {
        expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width);
    });
    return lines.map((line) => AnsiUtils.stripAnsi(line));
}

const key = (k: string, extra: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
    type: 'key' as const,
    key: k,
    ctrl: extra.ctrl ?? false,
    alt: extra.alt ?? false,
    shift: extra.shift ?? false
});

const paste = (text: string) => ({ type: 'paste' as const, text });

class DummyChild extends BaseComponent {
    constructor(id: string, private rowCount: number, private lineWidth: number) {
        super(id, { x: 0, y: 0 }, { width: lineWidth, height: rowCount });
    }
    render(): string {
        this.markClean();
        return Array.from({ length: this.rowCount }, (_, i) => `row-${i} `.padEnd(this.lineWidth, '.')).join('\n');
    }
}

describe('Text', () => {
    it('supports string and options constructors, wrap, truncation, alignment, and is non-focusable', () => {
        const simple = new Text('t1', 'Hello world');
        expect(simple.focusable).toBe(false);
        expect(expectFrame(simple.render(), 11, 1)[0]).toBe('Hello world');

        const wrapped = new Text('t2', { text: 'one two three four', align: 'center', verticalAlign: 'middle' }, { x: 0, y: 0 }, { width: 10, height: 4 });
        const wLines = expectFrame(wrapped.render(), 10, 4);
        expect(wLines[1].trim()).toBe('one two');
        expect(wLines[2].trim()).toBe('three four');

        const truncated = new Text('t3', { text: 'abcdefghijklmnop', wrap: false, align: 'right' }, { x: 0, y: 0 }, { width: 8, height: 1 });
        expect(expectFrame(truncated.render(), 8, 1)[0]).toBe('abcdefg…');

        // Wide characters honor exact visible width
        const wide = new Text('t4', { text: '日本語テスト', padding: [0, 1] }, { x: 0, y: 0 }, { width: 10, height: 2 });
        expectFrame(wide.render(), 10, 2);

        // Tiny / zero sizes
        expect(new Text('t5', 'x', { x: 0, y: 0 }, { width: 0, height: 0 }).render()).toBe('');
    });
});

describe('Button', () => {
    it('handles Enter, Space, mouse click, disabled state, and bordered mode', () => {
        let count = 0;
        const btn = new Button('save', { label: 'Save', variant: 'primary', onPress: () => { count++; } });
        expect(btn.focusable).toBe(true);
        btn.focus();
        const line = expectFrame(btn.render(), btn.getSize().width, 1)[0];
        expect(line).toContain('Save');

        expect(btn.handleInput(key('enter'))).toBe(true);
        expect(btn.handleInput(key('space'))).toBe(true);
        expect(btn.handleInput(key('tab'))).toBe(false);
        expect(count).toBe(2);

        // Mouse press + release inside bounds triggers press
        expect(btn.handleInput({ type: 'mouse', mouse: { x: 1, y: 0, button: 'left', action: 'press' } })).toBe(true);
        expect(btn.handleInput({ type: 'mouse', mouse: { x: 1, y: 0, button: 'left', action: 'release' } })).toBe(true);
        expect(count).toBe(3);

        // Disabled skips focus & input
        btn.setDisabled(true);
        expect(btn.focusable).toBe(false);
        expect(btn.handleInput(key('enter'))).toBe(false);
        expect(count).toBe(3);

        const bordered = new Button('del', { label: 'Delete', variant: 'danger', border: true });
        const bLines = expectFrame(bordered.render(), bordered.getSize().width, 3);
        expect(bLines[0]).toMatch(/^╭─+╮$/);
        expect(bLines[1]).toContain('Delete');
        expect(bLines[2]).toMatch(/^╰─+╯$/);
    });
});

describe('Spinner', () => {
    const active: Spinner[] = [];
    afterEach(() => {
        for (const s of active) s.destroy();
        active.length = 0;
    });

    it('advances frames deterministically, tracks statuses, and stops timer on destroy', () => {
        const s = new Spinner('sp', { label: 'Loading', style: 'line', showElapsed: true }, { x: 0, y: 0 }, { width: 24, height: 1 });
        active.push(s);
        expect(s.focusable).toBe(false);
        expect(s.getStatus()).toBe('idle');
        expect(expectFrame(s.render(), 24, 1)[0]).toContain('Loading');

        s.start('Working');
        expect(s.isSpinning()).toBe(true);
        const f1 = expectFrame(s.render(), 24, 1)[0];
        s.tick();
        const f2 = expectFrame(s.render(), 24, 1)[0];
        expect(f1).not.toBe(f2);
        expect(f2).toContain('Working');

        s.succeed('Done');
        expect(s.isSpinning()).toBe(false);
        expect(s.getStatus()).toBe('success');
        expect(expectFrame(s.render(), 24, 1)[0]).toContain('✓ Done');

        s.fail('Boom');
        expect(s.getStatus()).toBe('error');
        expect(expectFrame(s.render(), 24, 1)[0]).toContain('✗ Boom');

        s.warn('Careful');
        expect(s.getStatus()).toBe('warning');
        expect(expectFrame(s.render(), 24, 1)[0]).toContain('⚠ Careful');

        s.reset('Idle');
        expect(s.getStatus()).toBe('idle');
        expect(s.getElapsedMs()).toBe(0);

        s.start();
        s.destroy();
        expect(s.isSpinning()).toBe(false);
    });
});

describe('TaskList', () => {
    it('tracks tasks, subtasks, summary, spinner tick, and interactive scrolling', () => {
        const list = new TaskList('tasks', {
            title: 'Build',
            showBorder: true,
            interactive: true,
            tasks: [
                { id: 't1', title: 'Install', status: 'pending' },
                { id: 't2', title: 'Compile', status: 'pending', subtasks: [{ id: 't2a', title: 'Types', status: 'pending' }] },
                { id: 't3', title: 'Test', status: 'pending' },
                { id: 't4', title: 'Publish', status: 'pending' }
            ]
        }, { x: 0, y: 0 }, { width: 40, height: 5 });

        list.startTask('t1', 'fetching');
        list.completeTask('t1', 'ok');
        list.startTask('t2');
        list.completeTask('t2a');
        list.failTask('t3', '1 failed');
        list.skipTask('t4');
        list.tick();

        const lines = expectFrame(list.render(), 40, 5);
        expect(lines[0]).toContain('Build · 4/5 done');
        expect(lines.join('\n')).toContain('Install');
        expect(lines.join('\n')).toContain('Types');

        expect(list.handleInput(key('down'))).toBe(true);
        expect(list.handleInput(key('end'))).toBe(true);
        expect(list.handleInput(key('escape'))).toBe(false);
        const scrolled = expectFrame(list.render(), 40, 5);
        expect(scrolled.join('\n')).toContain('Publish');
        list.destroy();
    });
});

describe('ScrollView', () => {
    it('scrolls text and child components, renders scrollbar, and supports stickyBottom', () => {
        const content = Array.from({ length: 12 }, (_, i) => `Line ${i}: 0123456789abcdef`);
        const sv = new ScrollView('sv', {
            content,
            showBorder: true,
            title: 'Log',
            showScrollbar: true,
            stickyBottom: true
        }, { x: 0, y: 0 }, { width: 16, height: 6 });

        const initial = expectFrame(sv.render(), 16, 6);
        expect(initial[0]).toContain('Log');
        expect(sv.isAtBottom()).toBe(true);
        expect(initial.join('\n')).toContain('█');

        // Scroll up unpins stickyBottom
        expect(sv.handleInput(key('home'))).toBe(true);
        expect(sv.getScrollOffset().y).toBe(0);
        expect(sv.isAtBottom()).toBe(false);
        sv.appendContent('Line 12: extra');
        expect(sv.getScrollOffset().y).toBe(0);

        // Scroll down & back to bottom re-pins stickyBottom
        expect(sv.handleInput(key('j'))).toBe(true);
        expect(sv.getScrollOffset().y).toBe(1);
        expect(sv.handleInput(key('end'))).toBe(true);
        sv.appendContent('Line 13: tail');
        expect(sv.isAtBottom()).toBe(true);

        // Horizontal scroll & mouse wheel
        expect(sv.handleInput(key('right'))).toBe(true);
        expect(sv.getScrollOffset().x).toBe(2);
        expect(sv.handleInput({ type: 'mouse', mouse: { x: 2, y: 2, button: 'wheel-up', action: 'scroll' } })).toBe(true);
        expect(sv.isAtBottom()).toBe(false);

        // Unused keys return false
        expect(sv.handleInput(key('tab'))).toBe(false);
        expect(sv.handleInput(key('escape'))).toBe(false);

        // Child component scrolling
        sv.setChild(new DummyChild('c', 10, 30));
        sv.scrollToTop();
        const cLines = expectFrame(sv.render(), 16, 6);
        expect(cLines[1]).toContain('row-0');
    });
});

describe('TextArea', () => {
    it('supports typing, Enter, Backspace/Delete, arrows, paste, maxLength, readOnly, and Ctrl+Enter submit', () => {
        let submitted = '';
        const area = new TextArea('ta', {
            placeholder: 'Write notes...',
            showLineNumbers: true,
            title: 'Notes',
            maxLength: 40,
            onSubmit: (v) => { submitted = v; }
        }, { x: 0, y: 0 }, { width: 24, height: 6 });

        expect(expectFrame(area.render(), 24, 6).join('\n')).toContain('Write notes');
        area.focus();
        expect(area.handleInput(key('a'))).toBe(true);
        expect(area.handleInput(key('b'))).toBe(true);
        expect(area.handleInput(key('enter'))).toBe(true);
        expect(area.handleInput(key('c'))).toBe(true);
        expect(area.getValue()).toBe('ab\nc');
        expect(area.getLineCount()).toBe(2);

        expect(area.handleInput(key('home'))).toBe(true);
        expect(area.handleInput(key('backspace'))).toBe(true);
        expect(area.getValue()).toBe('abc');

        expect(area.handleInput(key('left'))).toBe(true);
        expect(area.handleInput(key('delete'))).toBe(true);
        expect(area.getValue()).toBe('ac');

        expect(area.handleInput(paste('12\r\n34'))).toBe(true);
        expect(area.getValue()).toBe('a12\n34c');

        expect(area.handleInput(key('enter', { ctrl: true }))).toBe(true);
        expect(submitted).toBe('a12\n34c');

        expect(area.handleInput(key('tab'))).toBe(false);
        expect(area.handleInput(key('escape'))).toBe(false);
        expectFrame(area.render(), 24, 6);

        // readOnly rejects edits
        const ro = new TextArea('ro', { value: 'locked', readOnly: true }, { x: 0, y: 0 }, { width: 20, height: 4 });
        expect(ro.handleInput(key('x'))).toBe(false);
        expect(ro.handleInput(paste('y'))).toBe(false);
        expect(ro.getValue()).toBe('locked');
    });
});

describe('MultiSelect', () => {
    it('supports toggle, Ctrl+A, min/max limits, disabled items, filter + paste, and submit', () => {
        let submitted: string[] = [];
        const ms = new MultiSelect('ms', {
            title: 'Features',
            searchable: true,
            minSelected: 1,
            maxSelected: 2,
            items: [
                { label: 'Auth', value: 'auth' },
                { label: 'Billing', value: 'billing', disabled: true },
                { label: 'Cache', value: 'cache' },
                { label: 'Deploy', value: 'deploy' }
            ],
            onSubmit: (vals) => { submitted = vals; }
        }, { x: 0, y: 0 }, { width: 32, height: 9 });

        ms.focus();
        expectFrame(ms.render(), 32, 9);

        // minSelected blocks submit initially
        expect(ms.handleInput(key('enter'))).toBe(true);
        expect(submitted).toEqual([]);
        expect(expectFrame(ms.render(), 32, 9).join('\n')).toContain('Select at least 1');

        // Toggle first item, skip disabled, toggle third, hit maxSelected on fourth
        expect(ms.handleInput(key('space'))).toBe(true);
        expect(ms.getSelectedValues()).toEqual(['auth']);
        expect(ms.handleInput(key('down'))).toBe(true);
        expect(ms.handleInput(key('space'))).toBe(true); // disabled
        expect(ms.getSelectedValues()).toEqual(['auth']);
        expect(ms.handleInput(key('down'))).toBe(true);
        expect(ms.handleInput(key('space'))).toBe(true);
        expect(ms.getSelectedValues()).toEqual(['auth', 'cache']);
        expect(ms.handleInput(key('down'))).toBe(true);
        expect(ms.handleInput(key('space'))).toBe(true); // hits maxSelected
        expect(ms.getSelectedValues()).toEqual(['auth', 'cache']);
        expect(expectFrame(ms.render(), 32, 9).join('\n')).toContain('Select at most 2');

        // Submit succeeds
        expect(ms.handleInput(key('enter'))).toBe(true);
        expect(submitted).toEqual(['auth', 'cache']);

        // Search filter with bracketed paste
        expect(ms.handleInput(key('/'))).toBe(true);
        expect(ms.handleInput(paste('dep\n'))).toBe(true);
        expect(ms.getFilter()).toBe('dep');
        expect(expectFrame(ms.render(), 32, 9).join('\n')).toContain('Deploy');
        expect(ms.handleInput(key('escape'))).toBe(true); // exits filter and clears
        expect(ms.getFilter()).toBe('');

        // Ctrl+A clears / selects respecting maxSelected
        expect(ms.handleInput(key('a', { ctrl: true }))).toBe(true);
        ms.clearSelection();
        expect(ms.getSelectedValues()).toEqual([]);

        // Unused keys return false
        expect(ms.handleInput(key('tab'))).toBe(false);
        expect(ms.handleInput(key('escape'))).toBe(false);
    });
});

describe('KeyHints', () => {
    it('supports styles, priority-based dropping, wrapping, and is non-focusable', () => {
        const hints = new KeyHints('kh', {
            keyStyle: 'pill',
            hints: [
                { key: '↑/↓', label: 'Move', priority: 10 },
                { key: 'Enter', label: 'Select', priority: 8 },
                { key: '/', label: 'Filter', priority: 2 },
                { key: 'q', label: 'Quit', priority: 10 },
                { key: 'x', label: 'Hidden', disabled: true }
            ]
        }, { x: 0, y: 0 }, { width: 32, height: 1 });

        expect(hints.focusable).toBe(false);
        const narrow = expectFrame(hints.render(), 32, 1)[0];
        expect(narrow).not.toContain('Hidden');
        expect(narrow).not.toContain('Filter');
        expect(narrow).toContain('[↑/↓] Move');
        expect(narrow).toContain('[q] Quit');

        const wrapped = new KeyHints('kh-wrap', {
            wrap: true,
            keyStyle: 'reverse',
            align: 'center',
            hints: [
                { key: 'j/k', label: 'Scroll' },
                { key: 'Enter', label: 'Open' },
                { key: 'Esc', label: 'Close' }
            ]
        }, { x: 0, y: 0 }, { width: 22, height: 3 });
        const wLines = expectFrame(wrapped.render(), 22, 3);
        expect(wLines.join('\n')).toContain('Scroll');
        expect(wLines.join('\n')).toContain('Close');
    });
});

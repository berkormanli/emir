import { describe, it, expect, afterEach } from 'vitest';
import { TabBar, Accordion, Breadcrumb, StatusBar, Sidebar } from '../../../src/experimental';
import { AnsiUtils, parseInputSequence } from '../../../src/index';
import { ThemeManager } from '../../../src/tui/theme';

const P = { x: 0, y: 0 };
const RIGHT = '\x1b[C', LEFT = '\x1b[D', DOWN = '\x1b[B';
const press = (c: { handleInput(e: any): boolean }, raw: string) =>
    parseInputSequence(raw).events.map((e) => c.handleInput(e));
const key = (name: string) => ({ type: 'key' as const, key: name, ctrl: false, alt: false, shift: false });

function expectSize(output: string, width: number, height: number) {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    for (const line of lines) expect(AnsiUtils.visibleLength(line)).toBe(width);
    expect(AnsiUtils.stripAnsi(output)).not.toMatch(/\[[0-9;]*m/);
}
const plain = (c: { render(): string }) => AnsiUtils.stripAnsi(c.render()).split('\n');

const originalColors = ThemeManager.getInstance().getColorCapabilities();
afterEach(() => {
    ThemeManager.getInstance().setCapabilities({ colors: originalColors, unicode: true });
});

describe('TabBar', () => {
    const make = (width = 60, height = 3, count = 4) => {
        const t = new TabBar('t', P, { width, height }, { showCloseButtons: true, showAddButton: true });
        const labels = ['index.ts', 'README.md', 'package.json', 'disabled', 'a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'last.ts'];
        for (let i = 0; i < count; i++) {
            t.addTab({ id: 't' + i, label: labels[i], closable: i === 0 ? true : false, badge: i === 1 ? 3 : undefined, disabled: i === 3 });
        }
        t.focus();
        return t;
    };

    it('fills its size at every height', () => {
        for (const [w, h] of [[60, 1], [60, 2], [60, 3], [60, 5], [12, 3], [1, 1], [5, 1]]) {
            expectSize(make(w, h).render(), w, h);
        }
        expectSize(new TabBar('e', P, { width: 30, height: 3 }).render(), 30, 3);
    });

    it('draws the active tab as an open folder tab at height 3', () => {
        const [top, row, bottom] = plain(make());
        expect(top.trim()).toMatch(/^┌─+┐$/);
        expect(row).toContain('│ index.ts × │');
        expect(bottom).toMatch(/^─┘ +└─+$/);
    });

    it('shows close buttons only on closable tabs', () => {
        const row = plain(make())[1];
        expect(row.match(/×/g)).toHaveLength(1);
    });

    it('skips disabled tabs and keeps the active tab visible when scrolling', () => {
        const t = make(40, 3, 10);
        for (let i = 0; i < 9; i++) press(t, RIGHT);
        expect(t.getActiveTab()!.id).toBe('t9');
        const row = plain(t)[1];
        expect(row).toContain('last.ts');
        expect(row.startsWith('‹')).toBe(true);
        expectSize(t.render(), 40, 3);

        const u = make(60, 3, 5);
        press(u, RIGHT); press(u, RIGHT); press(u, RIGHT);
        expect(u.getActiveTab()!.id).toBe('t4');
    });

    it('closes closable tabs with Delete/Backspace and ignores the key otherwise', () => {
        const t = make();
        expect(t.handleInput(key('delete'))).toBe(true);
        expect(t.getTabs().map((x) => x.id)).not.toContain('t0');
        expect(t.handleInput(key('backspace'))).toBe(false);
        expect(t.getTabs()).toHaveLength(3);
    });

    it('hit-tests clicks against the drawn layout', () => {
        const t = make();
        const row = plain(t)[1];
        const click = (x: number) => t.handleInput({ type: 'mouse', mouse: { x, y: 1, button: 'left', action: 'press' } });
        expect(click(row.indexOf('package.json'))).toBe(true);
        expect(t.getActiveTab()!.id).toBe('t2');
        click(plain(t)[1].indexOf('×'));
        expect(t.getTabs().map((x) => x.id)).not.toContain('t0');
    });

    it('returns false for keys it does not use', () => {
        expect(make().handleInput(key('x'))).toBe(false);
        expect(make().handleInput(key('up'))).toBe(false);
    });

    it('renders vertical tabs one per row', () => {
        const t = new TabBar('v', P, { width: 16, height: 4 }, { orientation: 'vertical', showCloseButtons: false });
        ['one', 'two', 'three'].forEach((id) => t.addTab({ id, label: id }));
        expectSize(t.render(), 16, 4);
        expect(plain(t).slice(0, 3).map((l) => l.trim())).toEqual(['one', 'two', 'three']);
    });
});

describe('Accordion', () => {
    const make = (width = 44, height = 12) => {
        const a = new Accordion('a', P, { width, height }, { showIcons: true });
        a.addItem({ id: 'g', title: 'Getting started', content: 'Install with bun add emir, then import from emir.', expanded: true });
        a.addItem({ id: 'c', title: 'Components', content: 'Menu, Form, Table and more.' });
        a.addItem({ id: 't', title: 'Theming', content: 'Pick a theme or write your own.' });
        a.focus();
        return a;
    };

    it('fills its size and shows chevrons, not tree glyphs or checkboxes', () => {
        const a = make();
        expectSize(a.render(), 44, 12);
        const lines = plain(a);
        expect(lines[0].trim()).toBe('▾ Getting started');
        expect(lines[3].trim()).toBe('▸ Components');
        expect(lines.join('\n')).not.toMatch(/\[ \]|├─|📄/);
    });

    it('wraps content inside the width', () => {
        const a = make(30, 8);
        const body = plain(a).filter((l) => l.includes('│'));
        expect(body.length).toBeGreaterThan(1);
        expectSize(a.render(), 30, 8);
    });

    it('opens one section at a time with space', () => {
        const a = make();
        press(a, DOWN);
        press(a, ' ');
        expect(a.isExpanded('c')).toBe(true);
        expect(a.isExpanded('g')).toBe(false);
    });

    it('scrolls to keep the selected header visible', () => {
        const a = make(30, 3);
        press(a, DOWN); press(a, DOWN);
        expect(plain(a).some((l) => l.includes('Theming'))).toBe(true);
        expectSize(a.render(), 30, 3);
    });

    it('keeps the parent open when a child opens', () => {
        const a = new Accordion('n', P, { width: 30, height: 8 });
        a.addItem({ id: 'p', title: 'Parent', children: [{ id: 'c', title: 'Child', content: 'x' }] });
        a.expandItem('p');
        a.expandItem('c');
        expect(a.isExpanded('p')).toBe(true);
    });
});

describe('Breadcrumb', () => {
    const make = (width: number, collapseFrom: 'start' | 'end' | 'middle' = 'middle') => {
        const b = new Breadcrumb('b', P, { width, height: 1 }, { collapseFrom });
        b.setItems([
            { id: 'home', label: 'Home', icon: '⌂' }, { id: 'docs', label: 'Docs' },
            { id: 'comp', label: 'Components' }, { id: 'menu', label: 'Menu', active: true }
        ]);
        return b;
    };

    it('pads to its width', () => {
        expectSize(make(60).render(), 60, 1);
        expect(plain(make(60))[0].trim()).toBe('⌂ Home › Docs › Components › Menu');
    });

    it('collapses with … from the configured side when too narrow', () => {
        expect(plain(make(30, 'middle'))[0].trim()).toBe('⌂ Home › … › Menu');
        expect(plain(make(30, 'start'))[0].trim()).toBe('… › Docs › Components › Menu');
        expect(plain(make(30, 'end'))[0].trim()).toBe('⌂ Home › Docs › …');
        for (const w of [30, 8, 1]) expectSize(make(w).render(), w, 1);
    });

    it('returns false for down when there is no dropdown', () => {
        const b = make(60);
        b.focus();
        expect(b.handleInput(key('down'))).toBe(false);
    });
});

describe('StatusBar', () => {
    const make = (width: number, height = 1) => {
        const s = new StatusBar('s', P, { width, height }, { showProgressBar: true, progressBar: { label: 'Build' } });
        s.addItem({ id: 'mode', text: 'NORMAL', position: 'left', color: 'primary' }, 'left');
        s.addItem({ id: 'file', text: 'src/index.ts', position: 'center' }, 'center');
        s.addItem({ id: 'pos', text: 'Ln 12, Col 4', position: 'right' }, 'right');
        s.addItem({ id: 'err', text: '2 errors', position: 'right', color: 'error', priority: 5 }, 'right');
        s.setProgress(60);
        return s;
    };

    it('draws the progress bar inline in a one-row bar', () => {
        const s = make(76);
        expectSize(s.render(), 76, 1);
        const line = plain(s)[0];
        expect(line.startsWith(' NORMAL')).toBe(true);
        expect(line).toContain('60%');
        expect(line.endsWith('2 errors ')).toBe(true);
    });

    it('drops low-priority items when narrow', () => {
        const line = plain(make(30))[0];
        expect(line).toContain('2 errors');
        expect(line).not.toContain('Ln 12');
        expectSize(make(30).render(), 30, 1);
        expectSize(make(1).render(), 1, 1);
    });

    it('uses a second row for the progress bar when it has one', () => {
        const s = make(60, 2);
        expectSize(s.render(), 60, 2);
        expect(plain(s)[1]).toContain('60%');
    });

    it('reads sections from the config', () => {
        const s = new StatusBar('c', P, { width: 30, height: 1 }, {
            sections: [[{ id: 'a', text: 'left', position: 'left' }], [], [{ id: 'b', text: 'right', position: 'right' }]]
        });
        expect(plain(s)[0]).toBe(' left' + ' '.repeat(19) + 'right ');
    });
});

describe('Sidebar', () => {
    const make = (width = 26, height = 12) => {
        const s = new Sidebar('s', P, { width, height }, { showIcons: true, showBadges: true });
        s.addItem({ id: 'inbox', label: 'Inbox', icon: '✉', badge: 12 });
        s.addItem({ id: 'drafts', label: 'Drafts', icon: '✎' });
        s.addItem({ id: 'proj', label: 'Projects', icon: '▸', children: [{ id: 'p1', label: 'emir' }, { id: 'p2', label: 'site' }] });
        s.addItem({ id: 'sep', label: '', separator: true });
        s.addItem({ id: 'settings', label: 'Settings', icon: '⚙' });
        s.expandItem('proj');
        s.selectItem('inbox');
        s.focus();
        return s;
    };

    it('fills its size with the divider in the last column', () => {
        const s = make();
        expectSize(s.render(), 26, 12);
        const lines = plain(s);
        expect(lines[0]).toMatch(/^ ✉ Inbox +12  │$/);
        expect(lines[5]).toMatch(/^─+┤$/);
        expect(lines.every((l) => /[│┤]$/.test(l))).toBe(true);
    });

    it('selects the clicked row and toggles parents', () => {
        const s = make();
        const click = (y: number) => s.handleInput({ type: 'mouse', mouse: { x: 3, y, button: 'left', action: 'press' } });
        expect(click(6)).toBe(true);
        expect(s.getSelectedItem()!.id).toBe('settings');
        expect(click(5)).toBe(false);
        click(2);
        expect(plain(s).some((l) => l.includes('emir'))).toBe(false);
    });

    it('shows one disclosure chevron per parent, matching its state', () => {
        const s = make();
        const row = () => plain(s).find((l) => l.includes('Projects'))!;
        expect(row().match(/[▸▾]/g)).toEqual(['▾']);
        s.collapseItem('proj');
        expect(row().match(/[▸▾]/g)).toEqual(['▸']);
    });

    it('skips the separator when moving down', () => {
        const s = make();
        for (let i = 0; i < 5; i++) press(s, DOWN);
        expect(s.getSelectedItem()!.id).toBe('settings');
    });

    it('collapses a parent with left and keeps the selection on it', () => {
        const s = make();
        press(s, DOWN); press(s, DOWN);
        press(s, LEFT);
        expect(s.getSelectedItem()!.id).toBe('proj');
        expect(plain(s).some((l) => l.includes('emir'))).toBe(false);
    });

    it('scrolls long lists and fills the collapsed state', () => {
        const s = new Sidebar('m', P, { width: 20, height: 5 }, { resizable: false });
        for (let i = 0; i < 20; i++) s.addItem({ id: 'i' + i, label: `Item ${i}` });
        s.focus();
        for (let i = 0; i < 12; i++) press(s, DOWN);
        expect(plain(s).some((l) => l.includes('Item 12'))).toBe(true);
        expectSize(s.render(), 20, 5);

        const c = make(26, 4);
        c.toggleCollapse();
        expectSize(c.render(), 26, 4);
    });

    it('keeps the size contract without colors', () => {
        ThemeManager.getInstance().setCapabilities({ colors: 0 });
        expectSize(make().render(), 26, 12);
    });
});

describe('ASCII fallback', () => {
    it('draws no box-drawing or arrow glyphs without Unicode', () => {
        ThemeManager.getInstance().setCapabilities({ unicode: false });
        const t = new TabBar('t', P, { width: 30, height: 3 }, { showCloseButtons: true });
        for (let i = 0; i < 6; i++) t.addTab({ id: 't' + i, label: 'tab ' + i, closable: true });
        t.selectTab('t3');
        const s = new Sidebar('s', P, { width: 16, height: 3 }, { showIcons: false });
        for (let i = 0; i < 6; i++) s.addItem({ id: 'i' + i, label: 'item ' + i, children: i === 0 ? [{ id: 'c', label: 'c' }] : undefined });
        s.addItem({ id: 'sep', label: '', separator: true }, undefined);
        const a = new Accordion('a', P, { width: 20, height: 2 });
        a.addItem({ id: 'x', title: 'X', content: 'one two three four five', expanded: true });
        a.focus();
        const sb = new StatusBar('b', P, { width: 40, height: 1 }, { showProgressBar: true });
        sb.addItem({ id: 'a', text: 'a', position: 'left' });
        sb.addItem({ id: 'b', text: 'b', position: 'left' });
        const b = new Breadcrumb('c', P, { width: 30, height: 1 });
        b.setItems([{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }]);
        for (const c of [t, s, a, sb, b]) {
            const out = AnsiUtils.stripAnsi(c.render());
            expect(out).not.toMatch(/[─│┌┐└┘├┤╭╮╰╯━‹›×↑↓▸▾█░]/);
        }
    });
});

describe('wheel scrolling', () => {
    const wheel = (c: { handleInput(e: any): boolean }, button: 'wheel-down' | 'wheel-up') =>
        c.handleInput({ type: 'mouse', mouse: { x: 2, y: 1, button, action: 'scroll' } });

    it('keeps a Sidebar scrolled by the wheel instead of snapping back to the selection', () => {
        const s = new Sidebar('s', P, { width: 20, height: 4 }, {});
        for (let i = 0; i < 10; i++) s.addItem({ id: `i${i}`, label: `Item ${i}` });
        s.selectItem('i0');
        s.focus();
        s.render();
        wheel(s, 'wheel-down');
        wheel(s, 'wheel-down');
        expect(plain(s)[0]).toContain('Item 2');
        // A key brings the selection back into view
        s.handleInput({ type: 'key', key: 'down', ctrl: false, alt: false, shift: false });
        expect(plain(s).join('\n')).toContain('Item 1');
    });

    it('keeps an Accordion scrolled by the wheel', () => {
        const a = new Accordion('a', P, { width: 30, height: 3 }, {});
        for (let i = 0; i < 8; i++) a.addItem({ id: `s${i}`, title: `Section ${i}`, content: 'Body' });
        a.focus();
        a.render();
        wheel(a, 'wheel-down');
        wheel(a, 'wheel-down');
        expect(plain(a)[0]).not.toContain('Section 0');
    });
});

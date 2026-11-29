import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Menu } from '../../src/tui/menu';
import type { MenuItem } from '../../src/tui/menu';
import type { InputEvent } from '../../src/tui/types';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const key = (k: string): InputEvent => ({ type: 'key', key: k, ctrl: false, alt: false, shift: false });

function buildItems(): MenuItem[] {
    return [
        {
            id: 'file', label: 'File', subItems: [
                { id: 'new', label: 'New' },
                { id: 'open', label: 'Open' },
                { id: 'recent', label: 'Recent', subItems: [
                    { id: 'a', label: 'a.txt' },
                    { id: 'b', label: 'b.txt' }
                ] }
            ]
        },
        { id: 'edit', label: 'Edit', subItems: [{ id: 'undo', label: 'Undo' }] },
        { id: 'locked', label: 'Locked', disabled: true, subItems: [{ id: 'x', label: 'X' }] },
        { id: 'quit', label: 'Quit', description: 'Leave the app' }
    ];
}

describe('Menu hierarchy', () => {
    let menu: Menu;
    let onSelect: ReturnType<typeof vi.fn>;
    let onCancel: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        menu = new Menu('menu', buildItems(), { title: 'Main', showShortcuts: false });
        onSelect = vi.fn();
        onCancel = vi.fn();
        menu.setOnSelect(onSelect);
        menu.setOnCancel(onCancel);
        menu.focus();
    });

    it('opens a submenu with enter instead of selecting', () => {
        menu.handleInput(key('enter'));
        expect(menu.getDepth()).toBe(1);
        expect(menu.getItems().map(i => i.id)).toEqual(['new', 'open', 'recent']);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('opens a submenu with right', () => {
        expect(menu.handleInput(key('right'))).toBe(true);
        expect(menu.getDepth()).toBe(1);
    });

    it('does not consume right on a leaf item', () => {
        menu.setSelectedIndex(3);
        expect(menu.handleInput(key('right'))).toBe(false);
    });

    it('selects leaf items inside submenus', () => {
        menu.handleInput(key('enter'));
        menu.handleInput(key('down'));
        menu.handleInput(key('enter'));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'open' }));
    });

    it('builds a breadcrumb and shows it in the title', () => {
        menu.handleInput(key('enter'));
        expect(menu.getBreadcrumb()).toEqual(['Main', 'File']);
        expect(AnsiUtils.stripAnsi(menu.render())).toContain('Main › File');
        menu.handleInput(key('end'));
        menu.handleInput(key('enter'));
        expect(menu.getBreadcrumb()).toEqual(['Main', 'File', 'Recent']);
        expect(menu.getCurrentPath().map(i => i.id)).toEqual(['file', 'recent']);
    });

    it('uses a custom breadcrumb separator', () => {
        const custom = new Menu('m', buildItems(), { title: 'Main', breadcrumbSeparator: ' / ' });
        custom.openSubmenu('file');
        expect(AnsiUtils.stripAnsi(custom.render())).toContain('Main / File');
    });

    it.each(['left', 'backspace', 'escape'])('goes back with %s and restores the parent selection', (k) => {
        menu.handleInput(key('down')); // Edit
        menu.handleInput(key('enter'));
        expect(menu.getDepth()).toBe(1);
        expect(menu.handleInput(key(k))).toBe(true);
        expect(menu.getDepth()).toBe(0);
        expect(menu.getSelectedItem()?.id).toBe('edit');
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('calls onCancel for escape at the top level', () => {
        menu.handleInput(key('escape'));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('does not consume left or backspace at the top level', () => {
        expect(menu.handleInput(key('left'))).toBe(false);
        expect(menu.handleInput(key('backspace'))).toBe(false);
    });

    it('reports navigation paths', () => {
        const onNavigate = vi.fn();
        menu.setOnNavigate(onNavigate);
        menu.openSubmenu('file');
        menu.openSubmenu('recent');
        menu.navigateBack();
        expect(onNavigate.mock.calls.map(c => c[0].map((i: MenuItem) => i.id))).toEqual([
            ['file'], ['file', 'recent'], ['file']
        ]);
    });

    it('reports highlight changes', () => {
        const onHighlight = vi.fn();
        menu.setOnHighlight(onHighlight);
        menu.handleInput(key('down'));
        expect(onHighlight).toHaveBeenCalledWith(expect.objectContaining({ id: 'edit' }));
    });

    it('navigates directly to a path and back to the root', () => {
        expect(menu.navigateTo(['file', 'recent'])).toBe(true);
        expect(menu.getDepth()).toBe(2);
        expect(menu.getItems().map(i => i.id)).toEqual(['a', 'b']);
        menu.navigateToRoot();
        expect(menu.getDepth()).toBe(0);
        expect(menu.getItems()).toBe(menu.getRootItems());
        expect(menu.navigateTo(['file', 'new'])).toBe(false);
    });

    it('refuses to open submenus of disabled items or leaves', () => {
        expect(menu.openSubmenu('locked')).toBe(false);
        expect(menu.openSubmenu('quit')).toBe(false);
        expect(menu.openSubmenu('missing')).toBe(false);
        expect(menu.getDepth()).toBe(0);
    });

    it('keeps the same size at every level and renders exactly that many lines', () => {
        const size = { ...menu.size };
        const check = () => {
            const lines = menu.render().split('\n');
            expect(lines.length).toBe(size.height);
            for (const line of lines) {
                expect(AnsiUtils.visibleLength(line)).toBe(size.width);
            }
            expect(menu.size).toEqual(size);
        };
        check();
        menu.openSubmenu('file');
        check();
        menu.openSubmenu('recent');
        check();
    });

    it('sizes for the deepest breadcrumb and largest level', () => {
        const plain = new Menu('m', [{ id: 'a', label: 'A', subItems: [
            { id: '1', label: '1' }, { id: '2', label: '2' }, { id: '3', label: '3' }, { id: '4', label: '4' }
        ] }]);
        // 4 rows + title + separator + 2 borders, even though the root has one item
        expect(plain.size.height).toBe(8);
    });

    it('shows a submenu indicator', () => {
        const rendered = AnsiUtils.stripAnsi(menu.render());
        const fileLine = rendered.split('\n').find(l => l.includes('File'))!;
        const quitLine = rendered.split('\n').find(l => l.includes('Quit'))!;
        expect(fileLine).toContain('▸');
        expect(quitLine).not.toContain('▸');
    });

    it('adds and removes items', () => {
        menu.addItem({ id: 'help', label: 'Help' });
        expect(menu.getRootItems().map(i => i.id)).toContain('help');
        expect(menu.size.height).toBeGreaterThanOrEqual(buildItems().length + 1);
        expect(menu.removeItem('help')).toBe(true);
        expect(menu.removeItem('help')).toBe(false);
        expect(menu.getRootItems().map(i => i.id)).not.toContain('help');
    });

    it('adds items while inside a submenu without leaving it', () => {
        menu.openSubmenu('file');
        menu.addItem({ id: 'help', label: 'Help' });
        expect(menu.getDepth()).toBe(1);
        menu.navigateBack();
        expect(menu.getItems().map(i => i.id)).toContain('help');
    });

    it('selects the first item after addItem on an empty menu', () => {
        const empty = new Menu('e', []);
        expect(empty.getSelectedIndex()).toBe(-1);
        empty.addItem({ id: 'one', label: 'One' });
        expect(empty.getSelectedIndex()).toBe(0);
    });

    describe('scrolling', () => {
        let long: Menu;

        beforeEach(() => {
            const items = Array.from({ length: 20 }, (_, i) => ({ id: `i${i}`, label: `Item ${i}` }));
            long = new Menu('long', items, { maxVisibleItems: 5 });
            long.focus();
        });

        it('limits the visible rows', () => {
            expect(long.size.height).toBe(5 + 2);
            expect(long.render().split('\n')).toHaveLength(7);
        });

        it('keeps the selection visible', () => {
            for (let i = 0; i < 12; i++) long.handleInput(key('down'));
            const text = AnsiUtils.stripAnsi(long.render());
            expect(text).toContain('Item 12');
            expect(text).not.toContain('Item 0 ');
            expect(text).toContain('↑');
            expect(text).toContain('↓');
        });

        it('pages and jumps to the end', () => {
            long.handleInput(key('pagedown'));
            expect(long.getSelectedIndex()).toBe(5);
            long.handleInput(key('end'));
            expect(long.getSelectedIndex()).toBe(19);
            expect(AnsiUtils.stripAnsi(long.render())).toContain('Item 19');
            long.handleInput(key('pageup'));
            expect(long.getSelectedIndex()).toBe(14);
        });
    });

    describe('mouse', () => {
        it('selects and executes the clicked item', () => {
            const m = new Menu('m', [
                { id: 'a', label: 'Alpha' },
                { id: 'b', label: 'Beta' }
            ], {}, { x: 5, y: 2 });
            const select = vi.fn();
            m.setOnSelect(select);
            m.focus();
            // y = 2 (top) + 1 (border) → first item at row 3, second at row 4
            expect(m.handleInput({ type: 'mouse', mouse: { x: 7, y: 4, button: 'left', action: 'press' } })).toBe(true);
            expect(m.getSelectedIndex()).toBe(1);
            expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
        });

        it('accounts for the title rows when clicking', () => {
            menu.handleInput({ type: 'mouse', button: 0, position: { x: 2, y: 4 } });
            // border(1) + title(2) → row 3 is File, row 4 is Edit (a submenu)
            expect(menu.getDepth()).toBe(1);
            expect(menu.getBreadcrumb()).toEqual(['Main', 'Edit']);
        });

        it('ignores clicks outside the menu', () => {
            expect(menu.handleInput({ type: 'mouse', mouse: { x: 200, y: 200, button: 'left', action: 'press' } })).toBe(false);
        });

        it('moves the selection with the wheel', () => {
            menu.handleInput({ type: 'mouse', mouse: { x: 0, y: 0, button: 'wheel-down', action: 'scroll' } });
            expect(menu.getSelectedItem()?.id).toBe('edit');
            menu.handleInput({ type: 'mouse', mouse: { x: 0, y: 0, button: 'wheel-up', action: 'scroll' } });
            expect(menu.getSelectedItem()?.id).toBe('file');
        });

        it('ignores mouse input when not focused', () => {
            menu.blur();
            expect(menu.handleInput({ type: 'mouse', mouse: { x: 0, y: 0, button: 'wheel-down', action: 'scroll' } })).toBe(false);
        });
    });

    it('shows descriptions when enabled', () => {
        const withDescriptions = new Menu('d', buildItems(), { showDescriptions: true });
        expect(AnsiUtils.stripAnsi(withDescriptions.render())).toContain('Quit - Leave the app');
        expect(AnsiUtils.stripAnsi(menu.render())).not.toContain('Leave the app');
    });

    it('resets navigation on setItems', () => {
        menu.openSubmenu('file');
        menu.setItems([{ id: 'z', label: 'Z' }]);
        expect(menu.getDepth()).toBe(0);
        expect(menu.getItems().map(i => i.id)).toEqual(['z']);
    });
});

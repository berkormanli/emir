import { describe, it, expect } from 'vitest';
import { CommandPalette, formatShortcut } from '../../../src/tui/components/productivity/command-palette';
import type { Command } from '../../../src/tui/components/productivity/command-palette';
import { AnsiUtils } from '../../../src/tui/ansi-utils';

const commands: Command[] = [
    { id: 'deploy', title: 'Deploy', description: 'Ship the current branch', category: 'Ops', action: () => {} },
    { id: 'logs', title: 'Show logs', category: 'Ops', action: () => {} },
    { id: 'theme', title: 'Toggle theme', category: 'View', action: () => {} }
];

const type = (palette: CommandPalette, text: string) => {
    for (const key of text) palette.handleInput({ type: 'key', key } as any);
};

function plainLines(palette: CommandPalette, width: number, height: number): string[] {
    const lines = palette.render().split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map(line => AnsiUtils.stripAnsi(line));
}

describe('CommandPalette rendering', () => {
    it('lists commands before anything is typed', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 10 });
        palette.registerCommands(commands);
        palette.show();
        const lines = plainLines(palette, 50, 10);
        expect(lines[0]).toMatch(/^╭─+╮$/);
        expect(lines[1]).toContain('Type a command or search...');
        const text = lines.join('\n');
        expect(text).toContain('Deploy');
        expect(text).toContain('Show logs');
        expect(text).toContain('Toggle theme');
    });

    it('lists commands registered after the palette opened', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 8 });
        palette.show();
        palette.registerCommands(commands);
        expect(plainLines(palette, 50, 8).join('\n')).toContain('Deploy');
    });

    it('shows the query without the placeholder once typing starts', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 8 });
        palette.registerCommands(commands);
        palette.show();
        type(palette, 'de');
        const lines = plainLines(palette, 50, 8);
        expect(lines[1]).not.toContain('Type a command');
        expect(lines[1]).toMatch(/│ ❯ de[ _]/);
        expect(lines.join('\n')).toContain('Deploy');
        expect(lines.join('\n')).not.toContain('Show logs');
    });

    it('brings the placeholder back when the query is cleared', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 10 });
        palette.registerCommands(commands);
        palette.show();
        type(palette, 'x');
        palette.handleInput({ type: 'key', key: 'backspace' } as any);
        const lines = plainLines(palette, 50, 10);
        expect(lines[1]).toContain('Type a command or search...');
        expect(lines.join('\n')).toContain('Toggle theme');
    });

    it('puts recent commands first when the query is empty', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 10 }, { showCategories: false });
        palette.registerCommands(commands);
        palette.executeCommand('theme');
        palette.show();
        const lines = plainLines(palette, 50, 10);
        const row = (text: string) => lines.findIndex(line => line.includes(text));
        expect(row('Toggle theme')).toBe(3);
        expect(row('Deploy')).toBeGreaterThan(row('Toggle theme'));
    });

    it('says when nothing matches', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 40, height: 5 });
        palette.registerCommands(commands);
        palette.show();
        type(palette, 'zzz');
        expect(plainLines(palette, 40, 5).join('\n')).toContain('No commands found');
    });

    it('renders nothing while hidden', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 40, height: 5 });
        expect(palette.render()).toBe('');
    });

    it('shows shortcuts as readable key combinations, right-aligned', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 40, height: 8 });
        palette.registerCommands([
            { id: 'open', title: 'Open file', shortcut: ['ctrl', 'o'], action: () => {} },
            { id: 'split', title: 'Split', shortcut: ['ctrl', '\\'], action: () => {} }
        ]);
        palette.show();
        const lines = plainLines(palette, 40, 8);
        const open = lines.find(line => line.includes('Open file'))!;
        expect(open).toMatch(/Ctrl\+O │$/);
        expect(lines.join('\n')).toContain('Ctrl+\\');
        expect(lines.slice(3).join('\n')).not.toContain(' or ');
    });

    it('lists each category heading once, with its results together', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 12 });
        palette.registerCommands([
            { id: 'a', title: 'Test alpha', category: 'One', action: () => {} },
            { id: 'b', title: 'Test beta', category: 'Two', action: () => {} },
            { id: 'c', title: 'Test gamma', category: 'One', action: () => {} }
        ]);
        palette.show();
        type(palette, 'test');
        const lines = plainLines(palette, 50, 12);
        expect(lines.filter(line => /│ One\s+│/.test(line))).toHaveLength(1);
        expect(lines.filter(line => /│ Two\s+│/.test(line))).toHaveLength(1);
    });

    it('keeps the selected result visible when it moves past the bottom', () => {
        const many = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, title: `Command ${i}`, action: () => {} }));
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 30, height: 7 }, { maxResults: 20 });
        palette.registerCommands(many);
        palette.show();
        for (let i = 0; i < 9; i++) palette.handleInput({ type: 'key', key: 'down' } as any);
        const lines = plainLines(palette, 30, 7);
        expect(lines.join('\n')).toContain('Command 9');
        expect(lines[6]).toContain('10/12');
    });

    it('types spaces, and ignores Ctrl and Alt combinations', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 40, height: 8 });
        palette.registerCommands(commands);
        palette.show();
        type(palette, 'show');
        palette.handleInput({ type: 'key', key: 'space', ctrl: false, alt: false, shift: false });
        expect(palette.handleInput({ type: 'key', key: 'o', ctrl: true, alt: false, shift: false })).toBe(false);
        type(palette, 'l');
        const lines = plainLines(palette, 40, 8);
        expect(lines[1]).toContain('show l');
        expect(lines.join('\n')).toContain('Show logs');
    });

    it('highlights the full selected row', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 40, height: 8 });
        palette.registerCommands(commands);
        palette.show();
        const selected = palette.render().split('\n').find(line => line.includes('Deploy'))!;
        // Background or reverse video starts right after the left border
        expect(selected).toMatch(/│(\x1b\[0m)?\x1b\[(4\d|10\d|7)m/);
    });
});

describe('formatShortcut', () => {
    it('joins the keys of one combination', () => {
        expect(formatShortcut(['ctrl', 'o'])).toBe('Ctrl+O');
        expect(formatShortcut(['ctrl', 'shift', 'p'])).toBe('Ctrl+Shift+P');
        expect(formatShortcut(['f5'])).toBe('F5');
    });

    it('separates alternative combinations', () => {
        expect(formatShortcut(['ctrl+s', 'cmd+s'])).toBe('Ctrl+S / Cmd+S');
    });
});

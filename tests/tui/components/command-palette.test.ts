import { describe, it, expect } from 'vitest';
import { CommandPalette } from '../../../src/tui/components/productivity/command-palette';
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
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 8 });
        palette.registerCommands(commands);
        palette.show();
        const lines = plainLines(palette, 50, 8);
        expect(lines[0]).toContain('Type a command or search...');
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
        expect(lines[0]).not.toContain('Type a command');
        expect(lines[0].trim()).toBe('> de_');
        expect(lines.join('\n')).toContain('Deploy');
        expect(lines.join('\n')).not.toContain('Show logs');
    });

    it('brings the placeholder back when the query is cleared', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 8 });
        palette.registerCommands(commands);
        palette.show();
        type(palette, 'x');
        palette.handleInput({ type: 'key', key: 'backspace' } as any);
        const lines = plainLines(palette, 50, 8);
        expect(lines[0]).toContain('Type a command or search...');
        expect(lines.join('\n')).toContain('Toggle theme');
    });

    it('puts recent commands first when the query is empty', () => {
        const palette = new CommandPalette('p', { x: 0, y: 0 }, { width: 50, height: 10 }, { showCategories: false });
        palette.registerCommands(commands);
        palette.executeCommand('theme');
        palette.show();
        const lines = plainLines(palette, 50, 10);
        expect(lines[1]).toContain('Toggle theme');
        expect(lines.join('\n')).toContain('Deploy');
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
});

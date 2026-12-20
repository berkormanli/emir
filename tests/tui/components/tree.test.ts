import { describe, it, expect } from 'vitest';
import { Tree } from '../../../src/tui/components/productivity/tree';
import { AnsiUtils } from '../../../src/tui/ansi-utils';

const nodes = [
    {
        id: 'src',
        label: 'src',
        children: [
            { id: 'index', label: 'index.ts' },
            { id: 'tui', label: 'tui', children: [{ id: 'table', label: 'table.ts' }] }
        ]
    },
    { id: 'readme', label: 'README.md' }
];

function expectSize(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map(line => AnsiUtils.stripAnsi(line));
}

describe('Tree rendering size', () => {
    it('pads to exactly size.width x size.height', () => {
        const tree = new Tree('tree', { x: 0, y: 0 }, { width: 40, height: 14 });
        tree.setNodes(nodes);
        tree.expandNode('src');
        const lines = expectSize(tree.render(), 40, 14);
        expect(lines[0]).toContain('src');
        expect(lines[1]).toContain('index.ts');
        expect(lines[3]).toContain('README.md');
        expect(lines[13].trim()).toBe('');
    });

    it('counts the search line against the height', () => {
        const tree = new Tree('tree', { x: 0, y: 0 }, { width: 30, height: 3 }, { searchable: true });
        tree.setNodes(nodes);
        tree.expandNode('src');
        const lines = expectSize(tree.render(), 30, 3);
        expect(lines[0]).toContain('Search');
        expect(lines[1]).toContain('src');
    });

    it('cuts long labels to the width', () => {
        const tree = new Tree('tree', { x: 0, y: 0 }, { width: 10, height: 2 });
        tree.setNodes([{ id: 'long', label: 'a-very-long-file-name.ts' }]);
        expectSize(tree.render(), 10, 2);
    });

    it('renders blank lines when empty', () => {
        const tree = new Tree('tree', { x: 0, y: 0 }, { width: 12, height: 4 });
        const lines = expectSize(tree.render(), 12, 4);
        expect(lines.every(line => line.trim() === '')).toBe(true);
    });
});

describe('Tree guides and interaction', () => {
    const fileTree = () => [
        { id: 'src', label: 'src', expanded: true, children: [
            { id: 'cli', label: 'cli.ts' },
            { id: 'tui', label: 'tui', expanded: true, children: [
                { id: 'menu', label: 'menu.ts' }, { id: 'form', label: 'form.ts' }
            ] },
            { id: 'index', label: 'index.ts' }
        ] },
        { id: 'readme', label: 'README.md' }
    ];
    const key = (key: string) => ({ type: 'key', key, ctrl: false, alt: false, shift: false } as const);

    it('draws connector lines when showLines is on', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 8 }, { showIcons: false, showLines: true });
        tree.setNodes(fileTree());
        const lines = expectSize(tree.render(), 30, 8).map(line => line.trimEnd());
        expect(lines.slice(0, 7)).toEqual([
            '▾ src (3)',
            '├── cli.ts',
            '├─▾ tui (2)',
            '│ ├── menu.ts',
            '│ └── form.ts',
            '└── index.ts',
            '  README.md'
        ]);
    });

    it('highlights the whole cursor row while focused', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 8 });
        tree.setNodes(fileTree());
        tree.focus();
        tree.handleInput(key('down'));
        const row = tree.render().split('\n')[1];
        expect(AnsiUtils.stripAnsi(row)).toContain('cli.ts');
        expect(row).toMatch(/^\x1b\[(4\d|10\d|7)m/);
        expect(AnsiUtils.visibleLength(row)).toBe(30);
    });

    it('toggles with Space and moves to the parent with Left', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 8 }, { showIcons: false });
        tree.setNodes(fileTree());
        tree.focus();
        tree.handleInput(key('down'));
        tree.handleInput(key('down'));       // on "tui"
        tree.handleInput(key('space'));      // collapse it
        let text = AnsiUtils.stripAnsi(tree.render());
        expect(text).not.toContain('menu.ts');
        tree.handleInput(key('left'));       // already closed: go to "src"
        tree.handleInput(key('left'));       // collapse "src"
        text = AnsiUtils.stripAnsi(tree.render());
        expect(text).not.toContain('cli.ts');
    });

    it('leaves Escape to the application when not searching', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 8 });
        tree.setNodes(fileTree());
        tree.focus();
        expect(tree.handleInput(key('escape'))).toBe(false);
    });

    it('types any letter into the search, including ones bound to shortcuts', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 6 }, { searchable: true });
        tree.setNodes(fileTree());
        tree.focus();
        for (const k of ['/', 'm', 'a', 'i']) tree.handleInput(key(k));
        const lines = expectSize(tree.render(), 30, 6);
        expect(lines[0]).toContain('Search: mai');
        expect(lines.join('\n')).not.toContain('menu.ts');
    });

    it('toggles a folder when its marker is clicked', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 8 }, { showIcons: false });
        tree.setNodes(fileTree());
        tree.handleInput({ type: 'mouse', mouse: { x: 2, y: 2, action: 'press', button: 'left' } } as any);
        expect(AnsiUtils.stripAnsi(tree.render())).not.toContain('menu.ts');
    });
});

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
        expect(lines[0]).toContain('Search:');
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

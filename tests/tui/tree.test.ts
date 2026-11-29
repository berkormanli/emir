import { describe, it, expect } from 'vitest';
import { Tree } from '../../src/experimental';
import { AnsiUtils } from '../../src/index';

describe('Tree', () => {
    const nodes = () => [
        { id: 'src', label: 'src', expanded: true, children: [
            { id: 'a', label: 'a.ts' },
            { id: 'lib', label: 'lib', children: [{ id: 'b', label: 'b.ts' }] }
        ] },
        { id: 'docs', label: 'docs', children: [{ id: 'c', label: 'c.md' }] }
    ];
    const lines = (tree: Tree) => AnsiUtils.stripAnsi(tree.render()).split('\n').map((l) => l.trim()).filter(Boolean);

    it('opens nodes passed in with expanded: true', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 10 });
        tree.setNodes(nodes());
        const text = lines(tree).join('\n');
        expect(text).toContain('a.ts');
        expect(text).not.toContain('b.ts'); // lib is not expanded
        expect(text).not.toContain('c.md'); // docs is not expanded
    });

    it('still lets nodes be collapsed afterwards', () => {
        const tree = new Tree('t', { x: 0, y: 0 }, { width: 30, height: 10 });
        tree.setNodes(nodes());
        tree.collapseNode('src');
        expect(lines(tree).join('\n')).not.toContain('a.ts');
    });
});

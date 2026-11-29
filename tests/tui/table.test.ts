import { describe, it, expect } from 'vitest';
import { Table } from '../../src/tui/table';
import type { TableColumn } from '../../src/tui/table';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const columns: TableColumn[] = [
    { key: 'name', header: 'Name' },
    { key: 'status', header: 'Status' },
    { key: 'cpu', header: 'CPU', align: 'right' }
];

const rows = [
    { name: 'api', status: 'up', cpu: '12%' },
    { name: 'worker', status: 'up', cpu: '40%' },
    { name: 'db', status: 'degraded', cpu: '71%' }
];

function expectSize(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map(line => AnsiUtils.stripAnsi(line));
}

describe('Table rendering size', () => {
    it('pads a small table to exactly size.width x size.height', () => {
        const table = new Table('t', columns, rows, {}, { width: 46, height: 12 });
        const lines = expectSize(table.render(), 46, 12);
        expect(lines[0].startsWith('┌')).toBe(true);
        expect(lines[1]).toContain('Name');
        expect(lines.some(line => line.includes('degraded'))).toBe(true);
        expect(lines.some(line => line.startsWith('└'))).toBe(true);
        expect(lines[11].trim()).toBe('');
    });

    it('pads with every border style and with row numbers', () => {
        for (const borderStyle of ['none', 'single', 'double', 'rounded', 'ascii', 'compact'] as const) {
            const table = new Table('t', columns, rows, { borderStyle, showRowNumbers: true }, { width: 50, height: 9 });
            expectSize(table.render(), 50, 9);
        }
    });

    it('shows only the rows that fit, keeping the bottom border and the focused row', () => {
        const many = Array.from({ length: 20 }, (_, i) => ({ name: `svc-${i}`, status: 'up', cpu: `${i}%` }));
        const table = new Table('t', columns, many, { selectable: true }, { width: 40, height: 8 });
        table.focus();
        let lines = expectSize(table.render(), 40, 8);
        expect(lines[7].startsWith('└')).toBe(true);
        expect(lines.some(line => line.includes('svc-0 '))).toBe(true);

        for (let i = 0; i < 10; i++) table.handleInput({ type: 'key', key: 'down' } as any);
        lines = expectSize(table.render(), 40, 8);
        expect(lines.some(line => line.includes('svc-10'))).toBe(true);
        expect(lines[7].startsWith('└')).toBe(true);
    });

    it('cuts lines wider than size.width', () => {
        const wide: TableColumn[] = [
            { key: 'name', header: 'Name', width: 30 },
            { key: 'status', header: 'Status', width: 30 }
        ];
        const table = new Table('t', wide, rows, {}, { width: 40, height: 7 });
        expectSize(table.render(), 40, 7);
    });

    it('re-lays out after setSize', () => {
        const table = new Table('t', columns, rows, {}, { width: 46, height: 12 });
        table.setSize({ width: 30, height: 6 });
        expectSize(table.render(), 30, 6);
    });
});

import { describe, it, expect } from 'vitest';
import {
    AnsiUtils, Box, Flex, Grid, Window, Dialog, Form, TextInput, NumberInput, CheckboxField,
    ProgressBar, Table, BarChart, Sparkline, VirtualizedTable, parseInputSequence,
    type BaseComponent
} from '../../src/index';
import { fitFrame, wrapText } from '../../src/tui/render-utils';

const plain = (s: string) => AnsiUtils.stripAnsi(s);
const lines = (c: BaseComponent) => c.render().split('\n');
const press = (c: BaseComponent, raw: string) => parseInputSequence(raw).events.forEach(e => c.handleInput(e));

/** render() returns exactly size.height lines of exactly size.width cells. */
function expectFits(c: BaseComponent, size = c.getSize()) {
    const out = lines(c);
    expect(out).toHaveLength(size.height);
    out.forEach(line => expect(AnsiUtils.visibleLength(line)).toBe(size.width));
}

describe('render-utils', () => {
    it('fitFrame pads and cuts to an exact frame', () => {
        const frame = fitFrame(['abc', 'a much longer line', '日本語'], 6, 4).split('\n');
        expect(frame).toHaveLength(4);
        frame.forEach(line => expect(AnsiUtils.visibleLength(line)).toBe(6));
    });

    it('wrapText keeps lines that fit and wraps the rest', () => {
        expect(wrapText('  indented', 20)).toEqual(['  indented']);
        expect(wrapText('one two three four', 9)).toEqual(['one two', 'three', 'four']);
        expect(wrapText('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    });

    it('wrapText terminates when a wide character does not fit the width', () => {
        const lines = wrapText('ab日本語', 1);
        expect(lines.slice(0, 2)).toEqual(['a', 'b']);
        expect(lines.length).toBeLessThan(5);
    });
});

describe('Box', () => {
    it('puts the title in the top border without an extra separator row', () => {
        const box = new Box('b', { border: true, title: 'Panel' }, undefined, { width: 20, height: 4 });
        box.setContent('first');
        const out = lines(box).map(plain);
        expect(out[0]).toContain(' Panel ');
        expect(out[1]).toContain('first');
        expect(out.join('\n')).not.toContain('├');
    });

    it('word-wraps content to the content width', () => {
        const box = new Box('b', { border: true, padding: [0, 1] }, undefined, { width: 16, height: 5 });
        box.setContent('a long line that has to wrap');
        const out = lines(box).map(plain);
        expect(out[1]).toBe('│ a long line  │');
        expect(out[2]).toBe('│ that has to  │');
        expectFits(box);
    });

    it('clips instead of wrapping with wrap: false', () => {
        const box = new Box('b', { wrap: false }, undefined, { width: 8, height: 2 });
        box.setContent('a long line');
        expect(plain(lines(box)[0])).toBe('a long l');
        expect(plain(lines(box)[1]).trim()).toBe('');
    });
});

describe('Window', () => {
    it('shows text set with setContent', () => {
        const win = new Window('w', { title: 'Editor', padding: [0, 1] }, { width: 30, height: 5 });
        win.setContent('Hello from a window.');
        expect(plain(lines(win)[1])).toContain(' Hello from a window.');
        expectFits(win);
    });
});

describe('Flex and Grid', () => {
    it('Flex gives the rounding remainder to growing items', () => {
        const flex = new Flex('f', { direction: 'row', gap: 1 });
        const a = new Box('a', { border: true });
        const b = new Box('b', { border: true });
        flex.addFlexItem({ component: a, flexGrow: 1 });
        flex.addFlexItem({ component: b, flexGrow: 2 });
        flex.setSize({ width: 30, height: 3 });
        expect(a.getSize().width + b.getSize().width + 1).toBe(30);
        expect(plain(lines(flex)[0]).endsWith('┐')).toBe(true);
    });

    it('Grid fr tracks fill the width exactly', () => {
        const grid = new Grid('g', { columns: '1fr 1fr 1fr', rows: '3', gap: 1 });
        const boxes = [0, 1, 2].map(i => new Box(`b${i}`, { border: true }));
        boxes.forEach((component, i) => grid.addGridItem({ component, column: i, row: 0 }));
        grid.setSize({ width: 30, height: 3 });
        expect(boxes.reduce((sum, b) => sum + b.getSize().width, 0) + 2).toBe(30);
    });
});

describe('ProgressBar', () => {
    it('draws the label inline when it has only one row', () => {
        const bar = new ProgressBar('p', { label: 'build', showPercentage: true }, undefined, { width: 30, height: 1 });
        bar.setProgress(50);
        const out = plain(bar.render());
        expect(out.startsWith('build [')).toBe(true);
        expect(out.endsWith(' 50%')).toBe(true);
        expectFits(bar);
    });

    it('keeps every style the same total width with the percentage aligned', () => {
        for (const style of ['bar', 'blocks', 'line', 'dots'] as const) {
            const bar = new ProgressBar(style, { style }, undefined, { width: 24, height: 1 });
            bar.setProgress(7);
            expect(plain(bar.render()).endsWith('   7%')).toBe(true);
            expectFits(bar);
        }
    });

    it('shows the spinner glyph next to its label', () => {
        const spinner = new ProgressBar('s', { indeterminate: true, style: 'spinner', label: 'Waiting' });
        try {
            expect(spinner.getSize().height).toBe(1);
            expect(plain(spinner.render())).toMatch(/^\S Waiting/);
        } finally {
            spinner.destroy();
        }
    });
});

describe('Form', () => {
    const fields = () => [
        new TextInput('a', 'First', '', { placeholder: 'type here' }),
        new TextInput('b', 'Second', ''),
        new NumberInput('c', 'Third', 3),
        new CheckboxField('d', 'Fourth', true, { text: 'Checked' })
    ];

    it('keeps an explicit size and scrolls to the focused field', () => {
        const form = new Form('f', fields(), { title: 'Small' });
        form.setSize({ width: 34, height: 10 });
        form.focus();
        expectFits(form);
        press(form, '\t');
        press(form, '\t');
        expectFits(form);
        expect(plain(form.render())).toContain('Third:');
        expect(plain(form.render())).toContain('[Submit]');
    });

    it('uses tee characters under the title', () => {
        const form = new Form('f', fields(), { title: 'T' });
        expect(plain(lines(form)[2])).toMatch(/^├─+┤$/);
    });

    it('shows the placeholder dimmed, not in the error color', () => {
        const input = new TextInput('a', 'Name', '', { placeholder: 'Ada' });
        input.error = 'Name is required';
        const field = input.render(20, false).split('\n')[1];
        expect(field).toContain('\x1b[90mAda');
        expect(plain(field)).toContain('[Ada');
    });

    it('puts labels on the left with labelPosition: left', () => {
        const form = new Form('f', [new TextInput('a', 'Name', 'Ada'), new NumberInput('b', 'Age', 36)], { labelPosition: 'left' });
        const text = plain(form.render());
        expect(text).toMatch(/Name: +\[Ada/);
        expect(text).toMatch(/Age: +\[36/);
    });
});

describe('Dialog', () => {
    it('grows to show a long validation message in full', () => {
        const dialog = new Dialog('d', {
            type: 'prompt', title: 'Rename', message: 'New name:', inputDefaultValue: 'a b', buttons: 'ok-cancel', overlay: false,
            inputValidation: () => 'Letters, digits, dots and dashes only, nothing else'
        });
        dialog.show();
        const before = dialog.getSize().height;
        press(dialog, '\r');
        expect(dialog.getSize().height).toBeGreaterThan(before);
        const text = plain(dialog.render());
        expect(text).toContain('nothing else');
        expectFits(dialog);
    });
});

describe('Table', () => {
    const rows = [{ name: 'ada', n: 1 }, { name: '日本語の名前', n: 2 }];

    it('pads cells and fills the width with auto-sized columns', () => {
        const table = new Table('t', [{ key: 'name', header: 'Name' }, { key: 'n', header: 'N', align: 'right' }], rows, {}, { width: 30, height: 6 });
        const out = lines(table).map(plain);
        expect(out[1].startsWith('│ Name')).toBe(true);
        expect(out[0].endsWith('┐')).toBe(true);
        expect(AnsiUtils.visibleLength(out[0])).toBe(30);
    });

    it('highlights the whole cursor row, separators included', () => {
        const table = new Table('t', [{ key: 'name', header: 'Name', width: 8 }, { key: 'n', header: 'N', width: 4 }], rows, { selectable: true }, { width: 20, height: 6 });
        table.focus();
        const row = lines(table)[3];
        expect(row).toMatch(/\x1b\[7m│/);
    });
});

describe('BarChart', () => {
    it('labels the value axis with round numbers', () => {
        const chart = new BarChart('b', [{ label: 'a', value: 12 }, { label: 'b', value: 18 }], {}, { width: 30, height: 12 });
        const ticks = plain(chart.render()).split('\n')
            .map(l => l.match(/^\s*(-?[\d.]+) ┤/)?.[1]).filter((t): t is string => !!t).map(Number);
        expect(ticks.length).toBeGreaterThan(2);
        ticks.forEach(t => expect(Number.isInteger(t)).toBe(true));
    });

    it('draws every horizontal bar with its value when rows are short', () => {
        const chart = new BarChart('b', [
            { label: 'TypeScript', value: 412 }, { label: 'Rust', value: 318 }, { label: 'C', value: 97 }, { label: 'Go', value: 256 }
        ], { orientation: 'horizontal', showBarValues: true, title: 'Commits' }, { width: 50, height: 10 });
        const text = plain(chart.render());
        for (const label of ['TypeScript│', 'Rust│', 'C│', 'Go│']) expect(text).toContain(label);
        for (const value of ['412', '318', '97', '256']) expect(text).toMatch(new RegExp(`█ ${value}`));
        expectFits(chart);
    });
});

describe('Sparkline', () => {
    it('shows min and max within its width', () => {
        const spark = new Sparkline('s', [3, 5, 2, 8], { showMin: true, showMax: true, prefix: 'cpu ' }, 30);
        const text = plain(spark.render());
        expect(text).toContain('min 2.0');
        expect(text).toContain('max 8.0');
        expectFits(spark);
    });
});

describe('VirtualizedTable', () => {
    it('fits its width, wide characters included', () => {
        const table = new VirtualizedTable('vt', [
            { id: 'name', title: 'Name', width: 10 }, { id: 'n', title: 'N', width: 4, align: 'right' }
        ], { x: 0, y: 0 }, { width: 24, height: 4 });
        table.setItems([{ id: '1', data: { name: '日本語の名前です', n: 7 } }]);
        expectFits(table);
        expect(plain(lines(table)[2])).toContain('7');
    });
});

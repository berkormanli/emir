import { describe, it, expect } from 'vitest';
import { LineChart } from '../../src/tui/line-chart';
import type { DataPoint } from '../../src/tui/chart';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const sampleData: DataPoint[] = [
    { label: 'Mon', value: 3 },
    { label: 'Tue', value: 7 },
    { label: 'Wed', value: 5 },
    { label: 'Thu', value: 9 },
    { label: 'Fri', value: 6 }
];

describe('LineChart', () => {
    describe('Construction', () => {
        it('should create a chart with default options', () => {
            const chart = new LineChart('line', sampleData);
            expect(chart.getId()).toBe('line');
            expect(chart.getSize()).toEqual({ width: 60, height: 20 });
        });

        it('should not mutate the input data array', () => {
            const data = [...sampleData];
            const chart = new LineChart('line', data);
            chart.addDataPoint({ label: 'Sat', value: 4 });
            expect(data).toHaveLength(5);
            expect(chart.getData()).toHaveLength(6);
        });
    });

    describe('Rendering', () => {
        it('should render exactly size.height lines of size.width columns', () => {
            const chart = new LineChart('line', sampleData, {}, { width: 40, height: 12 });
            const lines = chart.render().split('\n');
            expect(lines).toHaveLength(12);
            for (const line of lines) {
                expect(AnsiUtils.visibleLength(line)).toBe(40);
            }
        });

        it('should draw point markers and x-axis labels', () => {
            const chart = new LineChart('line', sampleData);
            const plain = AnsiUtils.stripAnsi(chart.render());
            expect(plain).toContain('•');
            expect(plain).toContain('Mon');
            expect(plain).toContain('Fri');
        });

        it('should render the title', () => {
            const chart = new LineChart('line', sampleData, { title: 'Weekly' });
            expect(chart.render()).toContain('Weekly');
        });

        it('should support each interpolation mode', () => {
            for (const interpolation of ['linear', 'step', 'smooth'] as const) {
                const chart = new LineChart('line', sampleData, { interpolation, showPoints: false });
                const plain = AnsiUtils.stripAnsi(chart.render());
                expect(plain).toMatch(/[─│╱╲]/);
            }
        });

        it('should fill the area under the line', () => {
            const chart = new LineChart('line', sampleData, { fillArea: true });
            expect(AnsiUtils.stripAnsi(chart.render())).toMatch(/[░▒▓]/);
        });

        it('should plot multiple series across the full width with a legend', () => {
            const data: DataPoint[] = [
                { label: 'Q1', value: 1, series: 'A' },
                { label: 'Q2', value: 3, series: 'A' },
                { label: 'Q1', value: 2, series: 'B' },
                { label: 'Q2', value: 4, series: 'B' }
            ];
            const chart = new LineChart('multi', data, { showLegend: true });
            const plain = AnsiUtils.stripAnsi(chart.render());
            expect(plain).toContain('A');
            expect(plain).toContain('B');
            expect(chart.getScale().maxX).toBe(1);
        });

        it('should handle resizing after construction', () => {
            const chart = new LineChart('line', sampleData, {}, { width: 30, height: 10 });
            chart.setSize({ width: 50, height: 15 });
            expect(chart.render().split('\n')).toHaveLength(15);
        });
    });

    describe('Empty data', () => {
        it('should render an empty chart without throwing', () => {
            const chart = new LineChart('empty', []);
            const rendered = chart.render();
            expect(rendered.split('\n')).toHaveLength(20);
            expect(AnsiUtils.stripAnsi(rendered)).not.toContain('•');
        });

        it('should render after data is cleared', () => {
            const chart = new LineChart('line', sampleData);
            chart.clearData();
            expect(() => chart.render()).not.toThrow();
        });
    });
    describe('Line shape and Y axis', () => {
        const weekly: DataPoint[] = [120, 95, 140, 80, 110].map((value, i) => ({
            label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i],
            value
        }));
        const LINE_GLYPHS = new Set(['─', '│', '╭', '╮', '╰', '╯', '•']);

        /** Plot rows: the text right of the Y axis, plus the axis cell and label. */
        function parse(chart: LineChart) {
            const lines = AnsiUtils.stripAnsi(chart.render()).split('\n');
            const area = chart.getChartArea();
            const axisX = area.x - 1;
            const rows: { y: number; axis: string; label: string; plot: string[] }[] = [];
            for (let y = area.y; y < area.y + area.height; y++) {
                const chars = Array.from(lines[y]);
                rows.push({
                    y,
                    axis: chars[axisX],
                    label: chars.slice(0, axisX).join('').trim(),
                    plot: chars.slice(area.x, area.x + area.width)
                });
            }
            return { lines, rows };
        }

        /** Value each plot row stands for, from two labelled rows. */
        function rowValues(rows: ReturnType<typeof parse>['rows']): number[] {
            const labelled = rows.filter(r => r.label !== '');
            const [a, b] = [labelled[0], labelled[labelled.length - 1]];
            const perRow = (Number(a.label) - Number(b.label)) / (b.y - a.y);
            return rows.map(r => Number(a.label) - (r.y - a.y) * perRow);
        }

        it.each(['linear', 'step', 'smooth'] as const)('connects every column of a %s line to the next', (interpolation) => {
            const chart = new LineChart('line', weekly, { interpolation }, { width: 38, height: 13 });
            const { rows } = parse(chart);
            const width = rows[0].plot.length;
            const occupied = (x: number) =>
                rows.map((r, i) => (LINE_GLYPHS.has(r.plot[x]) ? i : -1)).filter(i => i >= 0);

            const columns = Array.from({ length: width }, (_, x) => x).filter(x => occupied(x).length > 0);
            const first = columns[0];
            const last = columns[columns.length - 1];
            expect(last - first).toBeGreaterThan(width / 2);

            for (let x = first; x < last; x++) {
                const here = occupied(x);
                const next = occupied(x + 1);
                expect(next.length, `column ${x + 1} is empty`).toBeGreaterThan(0);
                expect(here.some(row => next.includes(row)), `gap between columns ${x} and ${x + 1}`).toBe(true);
            }

            const plain = rows.map(r => r.plot.join('')).join('\n');
            expect(plain).toMatch(/[╮╯]/);
            if (interpolation !== 'step') expect(plain).toMatch(/[╭╰]/);
        });

        it.each([
            ['without a title', {}],
            ['with a title', { title: 'Requests' }]
        ])('puts each value on its nearest row (%s)', (_name, options) => {
            const chart = new LineChart('line', weekly, options, { width: 38, height: 13 });
            const { rows } = parse(chart);
            const values = rowValues(rows);
            const perRow = Math.abs(values[0] - values[1]);

            const markers: { x: number; row: number }[] = [];
            rows.forEach((r, row) => r.plot.forEach((ch, x) => ch === '•' && markers.push({ x, row })));
            markers.sort((a, b) => a.x - b.x);
            expect(markers).toHaveLength(weekly.length);

            markers.forEach((marker, i) => {
                expect(Math.abs(values[marker.row] - weekly[i].value)).toBeLessThanOrEqual(perRow / 2 + 1e-9);
            });

            // Every labelled row really stands for the value on its label
            rows.forEach((r, i) => {
                if (r.label) expect(Number(r.label)).toBeCloseTo(values[i], 6);
            });
        });

        it('spaces Y ticks evenly and labels every tick row', () => {
            const chart = new LineChart('line', weekly, { title: 'Requests' }, { width: 38, height: 13 });
            const { rows } = parse(chart);
            const tickRows = rows.map((r, i) => (r.axis === '┤' ? i : -1)).filter(i => i >= 0);
            const gaps = new Set(tickRows.slice(1).map((row, i) => row - tickRows[i]));
            expect(gaps.size).toBe(1);
            expect(tickRows[0]).toBe(0);
            expect(tickRows[tickRows.length - 1]).toBe(rows.length - 1);
            for (const row of tickRows) {
                expect(rows[row].label).not.toBe('');
            }
            // Six rows apart from the bottom: every row gets a label here
            expect(rows.every(r => r.label !== '')).toBe(true);
        });

        it('draws grid lines only on tick rows', () => {
            const chart = new LineChart('line', weekly, {}, { width: 38, height: 13 });
            const { rows } = parse(chart);
            for (const r of rows) {
                if (r.plot.includes('·')) expect(r.axis).toBe('┤');
            }
        });

        it('keeps step and smooth lines inside the plot', () => {
            for (const interpolation of ['step', 'smooth'] as const) {
                const chart = new LineChart('line', weekly, { interpolation }, { width: 38, height: 13 });
                const lines = chart.render().split('\n');
                expect(lines).toHaveLength(13);
                lines.forEach(line => expect(AnsiUtils.visibleLength(line)).toBe(38));
            }
        });

        it('labels fractional ticks exactly', () => {
            const data = [0.2, 0.9, 0.35].map((value, i) => ({ label: `P${i}`, value }));
            const chart = new LineChart('line', data, {}, { width: 30, height: 12 });
            const { rows } = parse(chart);
            const values = rowValues(rows);
            rows.forEach((r, i) => {
                if (r.label) expect(Number(r.label)).toBeCloseTo(values[i], 6);
            });
        });

        it('respects explicit Y axis bounds', () => {
            const chart = new LineChart('line', weekly, { yAxis: { min: 50, max: 150 } }, { width: 38, height: 13 });
            expect(chart.getScale().minY).toBe(50);
            expect(chart.getScale().maxY).toBe(150);
        });

        it('handles negative values', () => {
            const data = [-5, 3, -2, 8].map((value, i) => ({ label: `P${i}`, value }));
            const chart = new LineChart('line', data, {}, { width: 40, height: 12 });
            const scale = chart.getScale();
            expect(scale.minY).toBeLessThanOrEqual(-5);
            expect(scale.maxY).toBeGreaterThanOrEqual(8);
            const lines = chart.render().split('\n');
            expect(lines).toHaveLength(12);
            lines.forEach(line => expect(AnsiUtils.visibleLength(line)).toBe(40));
        });
    });
});

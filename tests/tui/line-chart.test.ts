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
});

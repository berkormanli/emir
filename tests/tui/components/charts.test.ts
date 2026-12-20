import { describe, it, expect, afterEach } from 'vitest';
import { AnsiUtils } from '../../../src/tui/ansi-utils';
import { ThemeManager } from '../../../src/tui/theme';
import { GaugeChart } from '../../../src/tui/components/charts/gauge-chart';
import { Heatmap } from '../../../src/tui/components/charts/heatmap';
import { ScatterChart } from '../../../src/tui/components/charts/scatter-chart';
import { StackedAreaChart } from '../../../src/tui/components/charts/stacked-area-chart';
import { StreamingChart } from '../../../src/tui/components/charts/streaming-chart';
import { compactAnsi, niceTicks } from '../../../src/tui/components/charts/chart-utils';

const P = { x: 0, y: 0 };

function expectSize(output: string, width: number, height: number) {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => {
        expect(AnsiUtils.visibleLength(line), `row ${i}: ${JSON.stringify(AnsiUtils.stripAnsi(line))}`).toBe(width);
    });
}

const plain = (output: string) => AnsiUtils.stripAnsi(output);
const zones = [
    { from: 0, to: 60, color: 'green' },
    { from: 60, to: 85, color: 'yellow' },
    { from: 85, to: 100, color: 'red' }
];

function gauge(orientation: 'horizontal' | 'vertical' | 'circular', width: number, height: number, value = 72) {
    const g = new GaugeChart('g', P, { width, height },
        { min: 0, max: 100, label: 'CPU', unit: '%', orientation, animate: false, showTicks: true, zones });
    g.setValue(value);
    return g;
}

describe('experimental charts: size contract', () => {
    const sizes = [
        { width: 1, height: 1 }, { width: 5, height: 2 }, { width: 12, height: 4 },
        { width: 24, height: 12 }, { width: 56, height: 16 }, { width: 80, height: 30 }
    ];
    let streams: StreamingChart[] = [];
    afterEach(() => { streams.forEach((s) => s.destroy()); streams = []; });

    for (const size of sizes) {
        it(`renders every chart at ${size.width}x${size.height}`, () => {
            const charts = [
                gauge('horizontal', size.width, size.height),
                gauge('vertical', size.width, size.height),
                gauge('circular', size.width, size.height),
                (() => {
                    const h = new Heatmap('h', P, size, { showValues: true });
                    h.setData([{ x: 0, y: 0, value: 1 }, { x: 1, y: 0, value: 5 }, { x: 0, y: 1, value: 9 }]);
                    return h;
                })(),
                new Heatmap('h2', P, size),
                (() => {
                    const s = new ScatterChart('s', P, size, { xLabel: 'size', yLabel: 'ms', showRegression: true });
                    s.addSeries({ name: 'a', data: [{ x: 1, y: 2 }, { x: 5, y: 9 }, { x: 9, y: 4 }] });
                    return s;
                })(),
                new ScatterChart('s2', P, size),
                (() => {
                    const s = new StackedAreaChart('a', P, size, { xLabel: 'day', yLabel: 'req' });
                    s.addSeries({ name: 'x', data: [{ x: 'Mon', y: 3 }, { x: 'Tue', y: 5 }] });
                    s.addSeries({ name: 'y', data: [{ x: 'Mon', y: 1 }, { x: 'Tue', y: 2 }] });
                    return s;
                })(),
                new StackedAreaChart('a2', P, size),
                (() => {
                    const s = new StreamingChart('st', P, size, { updateInterval: 1e9 });
                    streams.push(s);
                    [3, 5, 4, 7, 6, 8].forEach((v) => s.addDataPoint(v));
                    return s;
                })()
            ];
            for (const chart of charts) {
                expectSize(chart.render(), size.width, size.height);
            }
        });
    }
});

describe('GaugeChart', () => {
    it('horizontal: label and value on top, bar filled to the value, tick labels', () => {
        const out = plain(gauge('horizontal', 40, 5).render()).split('\n');
        expect(out[0]).toMatch(/^CPU\s+72%$/);
        const bar = out.find((l) => l.includes('█'))!;
        // 72% of 40 cells = 28.8 cells: 28 full blocks and a partial one
        expect(bar.match(/█/g)).toHaveLength(28);
        expect(bar).toMatch(/░+$/);
        expect(out.some((l) => /^0\s+.*100$/.test(l))).toBe(true);
    });

    it('colors the fill with the zone the value falls in and shows every zone on the track', () => {
        const out = gauge('horizontal', 40, 5).render();
        const barLine = out.split('\n').find((l) => l.includes('█'))!;
        expect(barLine).toContain('\x1b[33m█'); // yellow zone (60-85)
        expect(barLine).toContain('\x1b[2m\x1b[31m░'); // dimmed red zone on the track
    });

    it('accepts hex zone colors', () => {
        const g = new GaugeChart('g', P, { width: 20, height: 3 }, {
            animate: false, zones: [{ from: 0, to: 100, color: '#ff8800' }]
        });
        g.setValue(50);
        const caps = ThemeManager.getInstance().getColorCapabilities();
        const out = g.render();
        if (caps >= 16777216) expect(out).toContain('\x1b[38;2;255;136;0m');
        else if (caps > 0) expect(out).toContain('\x1b[38;5;');
    });

    it('vertical: bar wider than one column, label and value centered', () => {
        const out = plain(gauge('vertical', 24, 12).render()).split('\n');
        expect(out[0].trim()).toBe('CPU');
        expect(out[11].trim()).toBe('72%');
        expect(out[10]).toMatch(/0 █{2,}/);
    });

    it('circular: value in the middle, ring drawn with braille', () => {
        const out = plain(gauge('circular', 24, 12).render());
        expect(out).toContain('72%');
        expect(out).toContain('CPU');
        expect(out).toMatch(/[\u2801-\u28ff]/);
    });

    it('shows the configured value on the first frame even with animate on (the default)', () => {
        const g = new GaugeChart('g', P, { width: 30, height: 3 }, { value: 45, label: 'CPU' });
        expect(plain(g.render())).toMatch(/CPU\s+45/);
    });

    it('draws the ring outline the same on both sides where fill meets track', () => {
        const rows = plain(gauge('circular', 24, 12).render()).split('\n');
        // Mirror symmetry of the drawn ring cells (value text and labels excluded)
        const isDot = (ch: string) => /[\u2801-\u28ff]/.test(ch);
        for (const row of rows) {
            const cells = [...row];
            for (let c = 0; c < 12; c++) expect(isDot(cells[c]), row).toBe(isDot(cells[23 - c]));
        }
    });

    it('uses the configured initial value without animation', () => {
        const g = new GaugeChart('g', P, { width: 20, height: 3 }, { value: 40, animate: false });
        expect(g.getValue()).toBe(40);
    });
});

describe('Heatmap', () => {
    function heatmap(config = {}) {
        const h = new Heatmap('h', P, { width: 50, height: 12 }, config);
        const pts = [];
        for (let x = 0; x < 7; x++) for (let y = 0; y < 5; y++) pts.push({ x, y, value: ((x * 7 + y * 13) % 20) * 5 });
        h.setData(pts);
        return h;
    }

    it('fills the width with cells, axis labels and a legend', () => {
        const out = heatmap().render();
        expectSize(out, 50, 12);
        const text = plain(out).split('\n');
        expect(text[0]).toMatch(/^0 /);
        expect(text.some((l) => /^\s+0\s+1\s+2\s+3\s+4\s+5\s+6\s*$/.test(l))).toBe(true);
        expect(text[0]).toMatch(/95\s*$/);
    });

    it('colors cells along a gradient: equal values share a color, different values differ', () => {
        const h = new Heatmap('h', P, { width: 30, height: 4 }, { showScale: false, showCoordinates: false });
        h.setData([{ x: 0, y: 0, value: 0 }, { x: 1, y: 0, value: 50 }, { x: 2, y: 0, value: 100 }, { x: 3, y: 0, value: 50 }]);
        const row = h.render().split('\n')[0];
        const bgs = [...row.matchAll(/\x1b\[48;[25];[0-9;]+m/g)].map((m) => m[0]);
        expect(bgs).toHaveLength(4);
        expect(bgs[1]).toBe(bgs[3]);
        expect(new Set(bgs).size).toBe(3);
    });

    it('shows values on cells when showValues is set', () => {
        expect(plain(heatmap({ showValues: true }).render())).toContain('95');
    });

    it('uses distinct values for sparse axes', () => {
        const h = new Heatmap('h', P, { width: 40, height: 6 }, { showScale: false });
        h.setData([0, 10, 20].map((x) => ({ x, y: 0, value: x })));
        const labels = plain(h.render()).split('\n').find((l) => l.includes('10'))!;
        expect(labels).toMatch(/0\s+10\s+20/);
    });
});

describe('ScatterChart', () => {
    function scatter() {
        const s = new ScatterChart('s', P, { width: 56, height: 16 }, { showLegend: true, xLabel: 'size', yLabel: 'ms' });
        s.addSeries({ name: 'api', data: [1, 2, 3, 4, 5, 6, 7, 8].map((x) => ({ x: x * 10, y: x * 8 + (x % 3) * 6 })) });
        s.addSeries({ name: 'db', data: [1, 2, 3, 4, 5, 6].map((x) => ({ x: x * 12, y: 70 - x * 7 })), pointShape: 'square' });
        return s;
    }

    it('draws every point of every series', () => {
        const out = plain(scatter().render());
        expect(out.match(/●/g)!.length).toBeGreaterThanOrEqual(8 + 1); // 8 points + legend
        expect(out.match(/■/g)!.length).toBeGreaterThanOrEqual(6 + 1);
    });

    it('shows the legend, axis captions and tick labels', () => {
        const lines = plain(scatter().render()).split('\n');
        expect(lines[0]).toMatch(/^ms\s+● api {2}■ db$/);
        expect(lines[15]).toMatch(/10\s+20.*80/);
        expect(lines.some((l) => l.includes('└'))).toBe(true);
    });

    it('zooms with + when enabled and ignores keys otherwise', () => {
        const s = scatter();
        expect(s.handleInput({ type: 'key', key: '+', ctrl: false, alt: false, shift: false } as any)).toBe(false);
        const z = new ScatterChart('z', P, { width: 40, height: 10 }, { enableZoom: true });
        expect(z.handleInput({ type: 'key', key: '+', ctrl: false, alt: false, shift: false } as any)).toBe(true);
    });
});

describe('StackedAreaChart', () => {
    it('stacks areas from the x axis up, one color per series', () => {
        const s = new StackedAreaChart('a', P, { width: 56, height: 14 }, { stacked: true });
        s.addSeries({ name: 'web', data: [5, 8, 6, 9, 12, 10, 14].map((y, x) => ({ x, y })) });
        s.addSeries({ name: 'api', data: [3, 4, 6, 5, 7, 9, 8].map((y, x) => ({ x, y })) });
        const out = s.render();
        expectSize(out, 56, 14);
        const lines = plain(out).split('\n');
        // Bottom plot row is fully filled, the top plot row mostly empty
        expect(lines[11]).toMatch(/┤█{40,}/);
        expect(lines[0]).toContain('web');
        expect(lines[13]).toMatch(/0\s+1\s+2\s+3\s+4\s+5\s+6/);
        // Upper series color appears as a background behind the boundary blocks
        expect(out).toMatch(/\x1b\[48;[25];/);
    });
});

describe('StreamingChart', () => {
    it('fits the stats on one line and draws a continuous line', () => {
        const s = new StreamingChart('st', P, { width: 56, height: 12 }, { showStats: true, updateInterval: 1e9 });
        [3, 5, 4, 7, 6, 8, 5, 9, 7, 6, 8, 10, 9, 7, 6, 5, 7, 8].forEach((v) => s.addDataPoint(v));
        const out = s.render();
        s.destroy();
        expectSize(out, 56, 12);
        const lines = plain(out).split('\n');
        expect(lines[0]).toMatch(/^now 8 {2}avg 6\.67 {2}min 3 {2}max 10\s+18\/100$/);
        // Every plot column has part of the line in it
        const plotRows = lines.slice(1, 10).map((l) => l.slice(l.search(/[┤│]/) + 1));
        for (let c = 0; c < plotRows[0].length; c++) {
            expect(plotRows.some((row) => /[\u2801-\u28ff]/.test(row[c])), `column ${c}`).toBe(true);
        }
    });

    it('keeps at most bufferSize points', () => {
        const s = new StreamingChart('st', P, { width: 30, height: 6 }, { bufferSize: 5, updateInterval: 1e9 });
        for (let i = 0; i < 20; i++) s.addDataPoint(i);
        expect(s.getStats().count).toBe(5);
        s.destroy();
    });

    it('returns false for keys it does not use', () => {
        const s = new StreamingChart('st', P, { width: 30, height: 6 }, { updateInterval: 1e9 });
        expect(s.handleInput({ type: 'key', key: 'x', ctrl: false, alt: false, shift: false } as any)).toBe(false);
        expect(s.handleInput({ type: 'key', key: 'f', ctrl: true, alt: false, shift: false } as any)).toBe(true);
        s.destroy();
    });
});

describe('chart utils', () => {
    it('picks round ticks within the budget', () => {
        expect(niceTicks(0, 100, 6, false).values).toEqual([0, 20, 40, 60, 80, 100]);
        expect(niceTicks(55, 306, 3, false).values).toEqual([100, 200, 300]);
        const t = niceTicks(3, 97, 5);
        expect(t.min).toBeLessThanOrEqual(3);
        expect(t.max).toBeGreaterThanOrEqual(97);
        expect(t.values.length).toBeLessThanOrEqual(5);
    });

    it('merges identically styled runs without changing what is shown', () => {
        const line = '\x1b[33m█\x1b[0m\x1b[33m█\x1b[0m\x1b[31m█\x1b[0m ';
        const compact = compactAnsi(line);
        expect(compact).toBe('\x1b[33m██\x1b[0m\x1b[31m█\x1b[0m ');
        expect(AnsiUtils.stripAnsi(compact)).toBe(AnsiUtils.stripAnsi(line));
    });
});

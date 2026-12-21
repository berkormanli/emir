import { describe, it, expect } from 'vitest';
import * as root from '../../src/index';
import * as cli from '../../src/cli';
import * as tui from '../../src/tui';
import * as forms from '../../src/forms';
import * as widgets from '../../src/widgets';
import * as charts from '../../src/charts';
import * as hybrid from '../../src/hybrid';
import * as experimental from '../../src/experimental';

const { AnsiUtils } = tui;
const { DatePicker, ColorPicker } = forms;
const { Accordion, Breadcrumb, Sidebar, DraggableList } = widgets;
const { GaugeChart, Heatmap, ScatterChart, StackedAreaChart, StreamingChart } = charts;

function expectFrame(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => {
        expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width);
    });
    return lines.map((line) => AnsiUtils.stripAnsi(line));
}

describe('grouped subpath exports', () => {
    it('exports identical runtime identities across subpaths, root emir, and experimental compat', () => {
        expect(cli.CLI).toBe(root.CLI);
        expect(tui.TUI).toBe(root.TUI);
        expect(tui.Text).toBe(root.Text);
        expect(tui.SplitPane).toBe(root.SplitPane);
        expect(forms.Form).toBe(root.Form);
        expect(forms.TextArea).toBe(root.TextArea);
        expect(forms.MultiSelect).toBe(root.MultiSelect);
        expect(forms.DatePicker).toBe(root.DatePicker);
        expect(forms.ColorPicker).toBe(root.ColorPicker);
        expect(widgets.Menu).toBe(root.Menu);
        expect(widgets.TabBar).toBe(root.TabBar);
        expect(widgets.Accordion).toBe(root.Accordion);
        expect(widgets.Breadcrumb).toBe(root.Breadcrumb);
        expect(widgets.Sidebar).toBe(root.Sidebar);
        expect(widgets.DraggableList).toBe(root.DraggableList);
        expect(charts.BarChart).toBe(root.BarChart);
        expect(charts.GaugeChart).toBe(root.GaugeChart);
        expect(charts.Heatmap).toBe(root.Heatmap);
        expect(charts.ScatterChart).toBe(root.ScatterChart);
        expect(charts.StackedAreaChart).toBe(root.StackedAreaChart);
        expect(charts.StreamingChart).toBe(root.StreamingChart);
        expect(hybrid.HybridCLI).toBe(root.HybridCLI);

        // Backward compatibility in emir/experimental
        expect(experimental.GaugeChart).toBe(GaugeChart);
        expect(experimental.Heatmap).toBe(Heatmap);
        expect(experimental.ScatterChart).toBe(ScatterChart);
        expect(experimental.StackedAreaChart).toBe(StackedAreaChart);
        expect(experimental.StreamingChart).toBe(StreamingChart);
        expect(experimental.Accordion).toBe(Accordion);
        expect(experimental.Breadcrumb).toBe(Breadcrumb);
        expect(experimental.Sidebar).toBe(Sidebar);
        expect(experimental.DraggableList).toBe(DraggableList);
        expect(experimental.DatePicker).toBe(DatePicker);
        expect(experimental.ColorPicker).toBe(ColorPicker);
    });
});

describe('unified constructors on 11 newly promoted subpath components', () => {
    it('charts accept both (id, options?) and legacy (id, position, size, config)', () => {
        const g = new GaugeChart('g', { label: 'CPU', value: 50, animate: false });
        expect(g.getSize()).toEqual({ width: 32, height: 6 });
        expectFrame(g.render(), 32, 6);
        const gv = new GaugeChart('gv', { orientation: 'vertical', value: 30, animate: false });
        expect(gv.getSize()).toEqual({ width: 20, height: 10 });
        expectFrame(gv.render(), 20, 10);
        const gLegacy = new GaugeChart('gl', { x: 1, y: 2 }, { width: 24, height: 5 }, { value: 10, animate: false });
        expect(gLegacy.getPosition()).toEqual({ x: 1, y: 2 });
        expectFrame(gLegacy.render(), 24, 5);

        const h = new Heatmap('h', { showScale: true });
        expect(h.getSize()).toEqual({ width: 50, height: 14 });
        expectFrame(h.render(), 50, 14);
        const hLegacy = new Heatmap('hl', { x: 0, y: 0 }, { width: 30, height: 8 }, { showGrid: false });
        expectFrame(hLegacy.render(), 30, 8);

        const s = new ScatterChart('s', { xLabel: 'x', yLabel: 'y' });
        expect(s.getSize()).toEqual({ width: 56, height: 16 });
        expectFrame(s.render(), 56, 16);
        const sLegacy = new ScatterChart('sl', { x: 0, y: 0 }, { width: 30, height: 10 }, { showLegend: false });
        expectFrame(sLegacy.render(), 30, 10);

        const a = new StackedAreaChart('a', { stacked: true });
        expect(a.getSize()).toEqual({ width: 56, height: 16 });
        expectFrame(a.render(), 56, 16);
        const aLegacy = new StackedAreaChart('al', { x: 0, y: 0 }, { width: 30, height: 10 }, { area: false });
        expectFrame(aLegacy.render(), 30, 10);

        let seen = 0;
        const st = new StreamingChart('st', { updateInterval: 1e9, onData: () => { seen++; } });
        try {
            st.addDataPoint(42);
            expect(seen).toBe(1);
            expect(st.getSize()).toEqual({ width: 56, height: 14 });
            expectFrame(st.render(), 56, 14);
        } finally {
            st.destroy();
        }
        const stLegacy = new StreamingChart('stl', { x: 0, y: 0 }, { width: 30, height: 8 }, { updateInterval: 1e9 }, () => { seen++; });
        try {
            stLegacy.addDataPoint(7);
            expect(seen).toBe(2);
            expectFrame(stLegacy.render(), 30, 8);
        } finally {
            stLegacy.destroy();
        }
    });

    it('widgets and forms accept both (id, options?) with initial items and legacy signatures', () => {
        const acc = new Accordion('acc', {
            items: [{ id: 'a', title: 'Section A', content: 'Hello', expanded: true }]
        });
        expect(acc.getSize()).toEqual({ width: 50, height: 14 });
        expect(expectFrame(acc.render(), 50, 14).join('\n')).toContain('Section A');
        expectFrame(new Accordion('accl', { x: 0, y: 0 }, { width: 30, height: 8 }, { multiple: true }).render(), 30, 8);

        const bc = new Breadcrumb('bc', {
            items: [{ id: 'home', label: 'Home' }, { id: 'docs', label: 'Docs', active: true }]
        });
        expect(bc.getSize()).toEqual({ width: 60, height: 1 });
        expect(expectFrame(bc.render(), 60, 1)[0]).toContain('Docs');
        expectFrame(new Breadcrumb('bcl', { x: 0, y: 0 }, { width: 40, height: 1 }, { separator: '/' }).render(), 40, 1);

        const sb = new Sidebar('sb', {
            position: 'left',
            width: 24,
            items: [{ id: 'nav', label: 'Overview' }]
        });
        expect(sb.getSize()).toEqual({ width: 24, height: 20 });
        expect(expectFrame(sb.render(), 24, 20).join('\n')).toContain('Overview');
        expectFrame(new Sidebar('sbl', { x: 0, y: 0 }, { width: 20, height: 10 }, { showIcons: false }).render(), 20, 10);

        const dl = new DraggableList('dl', {
            items: [{ id: '1', text: 'First' }, { id: '2', text: 'Second' }]
        });
        expect(dl.getSize()).toEqual({ width: 44, height: 14 });
        expect(expectFrame(dl.render(), 44, 14).join('\n')).toContain('First');
        expectFrame(new DraggableList('dll', { x: 0, y: 0 }, { width: 30, height: 6 }, { sortable: false }).render(), 30, 6);

        const dp = new DatePicker('dp', { format: 'YYYY-MM-DD' });
        expect(dp.getSize()).toEqual({ width: 32, height: 12 });
        expectFrame(dp.render(), 32, 12);
        expectFrame(new DatePicker('dpl', { x: 0, y: 0 }, { width: 28, height: 10 }, { showWeekNumbers: true }).render(), 28, 10);

        const cp = new ColorPicker('cp', { format: 'hex' });
        expect(cp.getSize()).toEqual({ width: 44, height: 14 });
        expectFrame(cp.render(), 44, 14);
        expectFrame(new ColorPicker('cpl', { x: 0, y: 0 }, { width: 36, height: 10 }, { showPalette: false }).render(), 36, 10);
    });
});

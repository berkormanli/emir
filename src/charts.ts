/**
 * `emir/charts` — bar, line, sparkline, gauge, heatmap, scatter, stacked area
 * and streaming terminal charts.
 *
 * @packageDocumentation
 */

export { Chart, type ChartOptions, type DataPoint, type AxisConfig } from './tui/chart.js';
export { BarChart, type BarChartOptions, type BarOrientation, type BarStyle } from './tui/bar-chart.js';
export { LineChart, type LineChartOptions, type LineInterpolation, type LineStyle, type PointMarker } from './tui/line-chart.js';
export { Sparkline, type SparklineOptions, type SparklineStyle } from './tui/sparkline.js';
export {
    GaugeChart,
    type GaugeZone,
    type GaugeChartOptions,
    type GaugeChartConfig
} from './tui/components/charts/gauge-chart.js';
export {
    Heatmap,
    type HeatmapDataPoint,
    type ColorScale,
    type HeatmapOptions,
    type HeatmapConfig
} from './tui/components/charts/heatmap.js';
export {
    ScatterChart,
    type ScatterPoint,
    type ScatterSeries,
    type RegressionLine,
    type ScatterChartOptions,
    type ScatterChartConfig
} from './tui/components/charts/scatter-chart.js';
export {
    StackedAreaChart,
    type DataPoint as StackedAreaDataPoint,
    type Series,
    type StackedAreaChartOptions,
    type StackedAreaChartConfig
} from './tui/components/charts/stacked-area-chart.js';
export {
    StreamingChart,
    type StreamDataPoint,
    type StreamOptions,
    type StreamConfig,
    type StreamStats
} from './tui/components/charts/streaming-chart.js';

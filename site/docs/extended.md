# Experimental components

A wider set of widgets, exported from emir/experimental. They work today, but their names and options may change in any release.

> **Warning:** experimental Pin an exact version of emir if you depend on these, and check the release notes when you upgrade. Everything on this page builds on the public API: each component extends `BaseComponent` and works with `TUI` and the layout containers. See [Project status](https://emir.pulsarsoftwares.com/docs/status.html#three-levels-of-api) for what the stability levels promise.

> **Note:** **Promoted in 0.1.0:** `TabBar`, `StatusBar`, `SplitPane`, `Tree`, `CommandPalette`, `LogViewer`, and `Toast`/`ToastManager` moved to the public `emir` entry point with unified `(id, options?, position?, size?)` constructors. See [Components](https://emir.pulsarsoftwares.com/docs/components.html#navigation-layout-and-productivity). They remain re-exported from `emir/experimental` for backward compatibility.

```ts
import { Accordion, DatePicker, GaugeChart } from 'emir/experimental';

const accordion = new Accordion('faq', { x: 0, y: 0 }, { width: 50, height: 12 });
const date = new DatePicker('due', { x: 0, y: 0 }, { width: 32, height: 10 });
const gauge = new GaugeChart('cpu', { x: 0, y: 0 }, { width: 24, height: 8 });
```

Remaining experimental components take `(id, position, size, options)`, unlike the core components. To see them all running, clone the repository and run `bun examples/component-library-demo.ts`.

Some type names are aliased so they don't clash with root exports: `PaletteCommand` (the command palette's `Command`), `LogViewerEntry`, `EnhancedFormData`, `SchemaValidationRule`, `StackedAreaDataPoint`, `TabbedWindowTab`, `DashboardGridConfig`, `DraggableListItem` and `StatusBarProgressConfig`.

## Navigation

| Component | Highlights |
| --- | --- |
| `Accordion` | Collapsible and nested sections, one or many open at once |
| `Breadcrumb` | Collapsing overflow, dropdowns and custom separators |
| `Sidebar` | Resizable and collapsible panels with nested items and badges |

## Forms

| Component | Highlights |
| --- | --- |
| `EnhancedForm`, `SchemaValidator` | Schema-driven forms with conditional fields and real-time validation |
| `DatePicker` | Calendar view, formats, week numbers and disabled dates |
| `ColorPicker` | Hex, RGB and HSL, with palettes and a preview |
| `RichTextEditor` | Word wrap or horizontal scrolling, line numbers, selection, copy and paste, undo and redo |

```ts
const form = new EnhancedForm('form', position, size, {
    fields: [
        { type: 'text', name: 'name', label: 'Name', validation: [{ type: 'required', message: 'Required' }] },
        { type: 'email', name: 'email', label: 'Email' }
    ]
});
```

## Productivity

`Tree`, `CommandPalette`, `LogViewer`, and `Toast`/`ToastManager` were promoted to `emir` in 0.1.0 (see [Components](https://emir.pulsarsoftwares.com/docs/components.html#navigation-layout-and-productivity)). They remain re-exported from `emir/experimental` for backward compatibility.

> **Note:** Experimental components return `false` for keys they don't use, Escape included, so it reaches the TUI. An Escape nothing handles stops the app (`exitOnEscape`), so set that option to `false`, or bind Escape with `tui.onKey()`, if it should do something else.

Try the [live dashboard](https://emir.pulsarsoftwares.com/playground.html#dashboard), [LogViewer](https://emir.pulsarsoftwares.com/playground.html#logs), [DatePicker](https://emir.pulsarsoftwares.com/playground.html#datepicker), [ColorPicker](https://emir.pulsarsoftwares.com/playground.html#colorpicker) and [Accordion](https://emir.pulsarsoftwares.com/playground.html#accordion) in the playground.

## Charts

| Component | Highlights |
| --- | --- |
| `GaugeChart` | Horizontal, vertical or a circular braille ring, with thresholds and colored zones |
| `Heatmap` | Background-colored cells on a sequential scale (viridis by default), a gradient legend, and shade characters without color |
| `ScatterChart` | Several series with a legend, regression lines with R², zoom and pan |
| `StackedAreaChart` | Stacked or overlaid areas with smooth boundaries, category x values, live updates |
| `StreamingChart` | A continuous braille line over buffered live data, with a one-row statistics header |

## Composite

| Component | Highlights |
| --- | --- |
| `TabbedWindow` | A window with tabs of content |
| `DashboardGrid` | A grid of widgets for dashboards |
| `DraggableList` | Reorder items with the keyboard or mouse |

## Theming, accessibility and i18n

| Export | Highlights |
| --- | --- |
| `ThemeManagerV2` | Design tokens per component, responsive typography and spacing, palette detection |
| `AccessibilityManager` | Focus outlines, a hint bar and audio cues |
| `I18nSystem` | Translations, plural rules and text direction |
| `AnimationSystem`, `AudioSystem` | Keyframe animations with easing, and terminal bell cues |
| `ThemingUtils` | Helpers that tie the three together |

`examples/theming-accessibility-demo.ts` shows them working together.

More detail is in [`COMPONENT_LIBRARY.md`](https://github.com/berkormanli/emir/blob/main/COMPONENT_LIBRARY.md), and every export is listed in the [export index](https://emir.pulsarsoftwares.com/docs/api.html#export-index).

---
Source: https://emir.pulsarsoftwares.com/docs/extended.html

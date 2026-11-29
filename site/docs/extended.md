# Experimental components

A wider set of widgets, exported from emir/experimental. They work today, but their names and options may change in any release.

> **Warning:** experimental Pin an exact version of emir if you depend on these, and check the release notes when you upgrade. Everything on this page builds on the public API: each component extends `BaseComponent` and works with `TUI` and the layout containers. See [Project status](https://emir.pulsarsoftwares.com/docs/status.html#three-levels-of-api) for what the stability levels promise.

```ts
import { TabBar, StatusBar } from 'emir/experimental';

const tabs = new TabBar('main-tabs', { x: 0, y: 0 }, { width: 80, height: 1 });
tabs.addTab({ id: 'home', label: 'Home' });
tabs.addTab({ id: 'logs', label: 'Logs' });

const status = new StatusBar('status', { x: 0, y: 23 }, { width: 80, height: 1 });
status.addItem({ id: 'state', text: 'Ready', position: 'left' });
```

Most of these components take `(id, position, size, options)`, unlike the core components. To see them all running, clone the repository and run `bun examples/component-library-demo.ts`.

Some type names are aliased so they don't clash with root exports: `PaletteCommand` (the command palette's `Command`), `LogViewerEntry`, `EnhancedFormData`, `SchemaValidationRule`, `StackedAreaDataPoint`, `TabbedWindowTab`, `DashboardGridConfig`, `DraggableListItem` and `StatusBarProgressConfig`.

## Navigation

| Component | Highlights |
| --- | --- |
| `TabBar` | Horizontal or vertical, drag to reorder, icons, badges, close buttons, scrolling |
| `Accordion` | Collapsible and nested sections, one or many open at once |
| `Breadcrumb` | Collapsing overflow, dropdowns and custom separators |
| `StatusBar` | Left, center and right sections, progress and clickable items |
| `Sidebar` | Dockable, resizable and collapsible panels |

## Forms

| Component | Highlights |
| --- | --- |
| `EnhancedForm`, `SchemaValidator` | Schema-driven forms with conditional fields and real-time validation |
| `DatePicker` | Calendar view, formats, week numbers and range selection |
| `ColorPicker` | Hex, RGB and HSL, with palettes and a preview |
| `RichTextEditor` | Word wrap, line numbers, undo and redo, search and replace |

```ts
const form = new EnhancedForm('form', position, size, {
    fields: [
        { type: 'text', name: 'name', label: 'Name', validation: [{ type: 'required', message: 'Required' }] },
        { type: 'email', name: 'email', label: 'Email' }
    ]
});
```

## Productivity

| Component | Highlights |
| --- | --- |
| `Tree` | Virtual scrolling, multi-select, lazy loading and drag and drop |
| `CommandPalette` | Fuzzy search, shortcuts, history and recent commands |
| `LogViewer` | Level filtering, search with highlighting, export and live updates |
| `Toast`, `ToastManager` | Queued notifications of several types that dismiss themselves |

## Charts

| Component | Highlights |
| --- | --- |
| `GaugeChart` | Circular or linear, with thresholds and zones |
| `Heatmap` | Custom color scales and interpolation |
| `ScatterChart` | Several series, regression lines and zoom |
| `StackedAreaChart` | Stacked or overlaid, live updates, zoom and pan |
| `StreamingChart` | Buffered live data with auto-scrolling and statistics |

## Composite

| Component | Highlights |
| --- | --- |
| `SplitPane` | Resizable horizontal or vertical split |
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

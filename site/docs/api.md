# API reference

Every export, grouped by what it is for, with its stability. The tables at the end are generated from the sources, so they are always complete.

## Stability levels

| Level | Import from | Promise |
| --- | --- | --- |
| public | `emir`, `emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, `emir/hybrid` | Supported and documented. Pre-1.0, so a minor release can break it, with a note in the release notes. |
| experimental | `emir/experimental` | Works, but can change in any release. |
| internal | nowhere | Not importable. Deep imports are blocked by the package `exports` map. |

The same information is available as data in [`api.json`](https://emir.pulsarsoftwares.com/api.json), which also ships in the package. For full signatures, read the type declarations in `dist/` or run `bun run docs:build` to generate TypeDoc output.

## Public API by purpose

Import any of these from `'emir'` or from its grouped subpath (`'emir/cli'`, `'emir/tui'`, `'emir/forms'`, `'emir/widgets'`, `'emir/charts'`, `'emir/hybrid'`). Types are exported alongside each class.

### CLI

| Export | Kind | Purpose |
| --- | --- | --- |
| `CLI` | class | Program with commands, global options, help and version |
| `Command` | class | A named command with options and an action |
| `Option`, `CommandAction` | types | Option definition and action signature |

### TUI core

| Export | Kind | Purpose |
| --- | --- | --- |
| `TUI` | class | Owns the terminal, routes input, renders frames |
| `TUIOptions`, `RenderMode`, `RootComponentOptions` | types | Configuration |
| `BaseComponent` | class | Base for every component |
| `TerminalController` | class | Capability, platform and support detection |
| `AnsiUtils` | class | ANSI escape helpers and visible-width measurement |
| `ScreenBuffer` | class | Off-screen cell buffer used by the diff renderer |
| `InputManager`, `parseInputSequence`, `getMouseEvent`, `normalizeKeyCombo`, `eventToKeyCombo` | class, functions | Input parsing |
| `FocusManager`, `isFocusable` | class, function | Focus used by `TUI` |
| `ThemeManager`, `LIGHT_THEME`, `DARK_THEME`, `HIGH_CONTRAST_THEME`, `MINIMAL_THEME`, `BORDER_CHARS` | class, constants | Themes |

### Components

| Export | Purpose |
| --- | --- |
| `Menu` | Menus with nested submenus |
| `Form`, `TextInput`, `NumberInput`, `PasswordInput`, `SelectField`, `CheckboxField`, `BaseFormField` | Forms and fields |
| `Table` | Sortable, selectable tables |
| `VirtualizedRenderer`, `VirtualizedList`, `VirtualizedTable`, `VirtualizedLog` | Views that render only the visible rows |
| `ProgressBar` | Progress bars and spinners |
| `Box`, `Flex`, `Grid`, `LayoutUtils` | Layout |
| `Window`, `Modal`, `Dialog`, `WindowManager`, `overlayLines` | Windows and dialogs |
| `Chart`, `BarChart`, `LineChart`, `Sparkline`, `GaugeChart`, `Heatmap`, `ScatterChart`, `StackedAreaChart`, `StreamingChart` | Charts (`emir/charts`) |
| `Text`, `Button`, `KeyHints` | Static styled text, buttons and shortcut bars (`emir/tui`) |
| `Spinner`, `TaskList` | Animated spinners and multi-step checklists (`emir/tui`) |
| `ScrollView`, `SplitPane` | Scrollable viewports and resizable split panes (`emir/tui`) |
| `TextArea`, `MultiSelect`, `Autocomplete`, `DatePicker`, `ColorPicker` | Multi-line editing, multi-select, fuzzy combobox, date and color pickers (`emir/forms`) |
| `TabBar`, `StatusBar`, `Accordion`, `Breadcrumb`, `Sidebar`, `DraggableList`, `Tree`, `FilePicker`, `CommandPalette`, `LogViewer`, `MarkdownView`, `DiffView`, `JsonViewer`, `Toast`, `ToastManager` | Navigation, lists, tree, file picker, palette, viewers and toasts (`emir/widgets`) |

### Hybrid

| Export | Purpose |
| --- | --- |
| `HybridCLI` | A `CLI` with an interactive mode and shared state |
| `TUICommand` | Base class for a command's TUI version |
| `MenuCommand`, `FormCommand`, `TableCommand`, `ProgressCommand`, `WizardCommand`, `ConfirmCommand`, `FileSelectorCommand` | Ready-made TUI commands |
| `CLIMode`, `HybridCLIOptions`, `HybridContext`, `WizardStep` | Types |

## Experimental API by purpose

Import these from `'emir/experimental'`. See [Experimental components](https://emir.pulsarsoftwares.com/docs/extended.html) and [Runtime core](https://emir.pulsarsoftwares.com/docs/runtime.html). Components promoted in 0.1.0 and 0.2.0 remain re-exported from `emir/experimental` for backward compatibility.

| Group | Exports |
| --- | --- |
| Forms | `EnhancedForm`, `SchemaValidator`, `RichTextEditor` |
| Composite | `TabbedWindow`, `DashboardGrid` |
| Runtime core | `RuntimeCore`, `Scheduler`, `TaskPriority`, `EasingFunction`, `EventBus`, `EventType`, `EventPriority`, `StateStore`, `MutationType`, `RuntimeDiagnostics`, `DiagnosticSeverity`, `DiagnosticCategory`, `EnhancedInputManager`, `RuntimeFocusManager`, `FocusDirection`, `FocusEventType`, `FocusPolicy` |
| Rendering & advanced layout | `RenderEngine`, `RenderBuffer`, `FrameThrottler`, `AdvancedContainer`, `EnhancedWindowManager` |
| Theming and accessibility | `ThemeManagerV2`, `AccessibilityManager`, `I18nSystem`, `AnimationSystem`, `AudioSystem`, `ThemingUtils` |

## Export index

Generated from `api.json`. Hover a name to see its kind.

### `emir` public

269 exports. Supported API barrel re-exporting all grouped public subpaths. Before 1.0, breaking changes are possible in minor releases and are listed in the release notes.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`cli-tui/hybrid-cli.ts`](https://github.com/berkormanli/emir/blob/main/src/cli-tui/hybrid-cli.ts) | `HybridCLI` `TUICommand` | `CLIMode` `HybridCLIOptions` `HybridContext` |
| [`cli-tui/tui-commands.ts`](https://github.com/berkormanli/emir/blob/main/src/cli-tui/tui-commands.ts) | `ConfirmCommand` `FileSelectorCommand` `FormCommand` `MenuCommand` `ProgressCommand` `TableCommand` `WizardCommand` | `WizardStep` |
| [`cli.ts`](https://github.com/berkormanli/emir/blob/main/src/cli.ts) | `CLI` `Command` | `CommandAction` `Option` |
| [`tui/ansi-utils.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/ansi-utils.ts) | `AnsiUtils` | – |
| [`tui/autocomplete.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/autocomplete.ts) | `Autocomplete` | `AutocompleteItem` `AutocompleteOptions` |
| [`tui/bar-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/bar-chart.ts) | `BarChart` | `BarChartOptions` `BarOrientation` `BarStyle` |
| [`tui/base-component.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/base-component.ts) | `BaseComponent` | – |
| [`tui/box.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/box.ts) | `Box` | `BoxOptions` |
| [`tui/button.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/button.ts) | `Button` | `ButtonOptions` `ButtonVariant` |
| [`tui/chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/chart.ts) | `Chart` | `AxisConfig` `ChartOptions` `DataPoint` |
| [`tui/components/charts/gauge-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/gauge-chart.ts) | `GaugeChart` | `GaugeChartConfig` `GaugeChartOptions` `GaugeZone` |
| [`tui/components/charts/heatmap.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/heatmap.ts) | `Heatmap` | `ColorScale` `HeatmapConfig` `HeatmapDataPoint` `HeatmapOptions` |
| [`tui/components/charts/scatter-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/scatter-chart.ts) | `ScatterChart` | `RegressionLine` `ScatterChartConfig` `ScatterChartOptions` `ScatterPoint` `ScatterSeries` |
| [`tui/components/charts/stacked-area-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/stacked-area-chart.ts) | `StackedAreaChart` | `Series` `StackedAreaChartConfig` `StackedAreaChartOptions` `StackedAreaDataPoint` |
| [`tui/components/charts/streaming-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/streaming-chart.ts) | `StreamingChart` | `StreamConfig` `StreamDataPoint` `StreamOptions` `StreamStats` |
| [`tui/components/composite/draggable-list.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/draggable-list.ts) | `DraggableList` | `DraggableListConfig` `DraggableListItem` `DraggableListOptions` |
| [`tui/components/composite/split-pane.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/split-pane.ts) | `SplitPane` | `SplitPaneConfig` `SplitPaneOptions` |
| [`tui/components/forms/color-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/color-picker.ts) | `ColorPicker` | `ColorPickerConfig` `ColorPickerOptions` `ColorValue` |
| [`tui/components/forms/date-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/date-picker.ts) | `DatePicker` | `DatePickerConfig` `DatePickerOptions` |
| [`tui/components/navigation/accordion.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/accordion.ts) | `Accordion` | `AccordionConfig` `AccordionItem` `AccordionOptions` |
| [`tui/components/navigation/breadcrumb.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/breadcrumb.ts) | `Breadcrumb` | `BreadcrumbConfig` `BreadcrumbItem` `BreadcrumbOptions` |
| [`tui/components/navigation/sidebar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/sidebar.ts) | `Sidebar` | `SidebarConfig` `SidebarItem` `SidebarOptions` |
| [`tui/components/navigation/status-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/status-bar.ts) | `StatusBar` | `StatusBarConfig` `StatusBarOptions` `StatusBarProgressConfig` `StatusItem` |
| [`tui/components/navigation/tab-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/tab-bar.ts) | `TabBar` | `Tab` `TabBarConfig` `TabBarOptions` |
| [`tui/components/productivity/command-palette.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/command-palette.ts) | `CommandPalette` | `CommandPaletteConfig` `CommandPaletteOptions` `PaletteCommand` |
| [`tui/components/productivity/log-viewer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/log-viewer.ts) | `LogLevel` `LogViewer` | `LogViewerConfig` `LogViewerEntry` `LogViewerOptions` |
| [`tui/components/productivity/toast.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/toast.ts) | `Toast` `ToastManager` `ToastType` | `ToastConfig` `ToastMessage` `ToastOptions` |
| [`tui/components/productivity/tree.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/tree.ts) | `Tree` | `TreeConfig` `TreeNode` `TreeOptions` |
| [`tui/dialog.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/dialog.ts) | `Dialog` | `DialogButton` `DialogButtons` `DialogOptions` `DialogResult` `DialogType` |
| [`tui/diff-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/diff-view.ts) | `computeLineDiff` `DiffView` | `DiffHunk` `DiffLine` `DiffViewMode` `DiffViewOptions` |
| [`tui/file-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/file-picker.ts) | `FilePicker` | `FileEntry` `FilePickerOptions` |
| [`tui/flex.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/flex.ts) | `Flex` | `FlexItem` `FlexOptions` |
| [`tui/focus-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/focus-manager.ts) | `FocusManager` `isFocusable` | – |
| [`tui/form.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/form.ts) | `BaseFormField` `CheckboxField` `Form` `NumberInput` `PasswordInput` `SelectField` `TextInput` | `CheckboxFieldOptions` `FieldType` `FormData` `FormField` `FormOptions` `SelectFieldOptions` `SelectOption` `ValidationRule` |
| [`tui/grid.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/grid.ts) | `Grid` | `GridCell` `GridItem` `GridOptions` `GridTemplate` |
| [`tui/input-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/input-manager.ts) | `eventToKeyCombo` `getMouseEvent` `InputManager` `normalizeKeyCombo` `parseInputSequence` | `InputListener` `InputTarget` `ParseResult` |
| [`tui/json-viewer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/json-viewer.ts) | `JsonViewer` | `JsonViewerOptions` |
| [`tui/key-hints.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/key-hints.ts) | `KeyHints` | `KeyHint` `KeyHintsOptions` |
| [`tui/layout-utils.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/layout-utils.ts) | `LayoutUtils` | `AlignItems` `Alignment` `FlexDirection` `FlexWrap` `JustifyContent` `LayoutConstraints` `Spacing` |
| [`tui/line-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/line-chart.ts) | `LineChart` | `LineChartOptions` `LineInterpolation` `LineStyle` `PointMarker` |
| [`tui/markdown-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/markdown-view.ts) | `MarkdownView` | `MarkdownViewOptions` |
| [`tui/menu.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/menu.ts) | `Menu` | `MenuItem` `MenuOptions` |
| [`tui/modal.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/modal.ts) | `Modal` | `ModalContainer` `ModalOptions` |
| [`tui/multi-select.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/multi-select.ts) | `MultiSelect` | `MultiSelectItem` `MultiSelectOptions` |
| [`tui/progress-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/progress-bar.ts) | `ProgressBar` | `ProgressBarOptions` `ProgressBarStyle` |
| [`tui/screen-buffer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/screen-buffer.ts) | `ScreenBuffer` | `Cell` `DiffStats` |
| [`tui/scroll-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/scroll-view.ts) | `ScrollView` | `ScrollViewOptions` |
| [`tui/sparkline.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/sparkline.ts) | `Sparkline` | `SparklineOptions` `SparklineStyle` |
| [`tui/spinner.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/spinner.ts) | `Spinner` | `SpinnerOptions` `SpinnerStatus` `SpinnerStyle` |
| [`tui/table.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/table.ts) | `Table` | `SortDirection` `TableBorderStyle` `TableColumn` `TableOptions` |
| [`tui/task-list.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/task-list.ts) | `TaskList` | `TaskItem` `TaskListOptions` `TaskStatus` |
| [`tui/terminal-controller.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/terminal-controller.ts) | `TerminalController` | `PlatformInfo` `SupportLevel` `TerminalKind` |
| [`tui/text-area.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/text-area.ts) | `TextArea` | `TextAreaOptions` |
| [`tui/text.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/text.ts) | `Text` | `TextAlign` `TextColor` `TextOptions` |
| [`tui/theme.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/theme.ts) | `BORDER_CHARS` `DARK_THEME` `HIGH_CONTRAST_THEME` `LIGHT_THEME` `MINIMAL_THEME` `ThemeManager` | `BorderChars` `BorderStyle` `ColorScheme` `Theme` `ThemeOverrides` `ThemeSpacing` `Typography` |
| [`tui/tui.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/tui.ts) | `TUI` | `RenderMode` `RootComponentOptions` `TUIOptions` |
| [`tui/types.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/types.ts) | – | `Component` `ComponentState` `InputEvent` `MouseAction` `MouseButton` `MouseEvent` `Position` `Size` `TerminalCapabilities` `TerminalSize` `TerminalState` `ValidationState` |
| [`tui/virtualized-renderer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/virtualized-renderer.ts) | `VirtualizedList` `VirtualizedLog` `VirtualizedRenderer` `VirtualizedTable` | `ColumnDefinition` `LogEntry` `VirtualItem` `VirtualRendererOptions` |
| [`tui/window-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/window-manager.ts) | `WindowManager` | `WindowManagerOptions` |
| [`tui/window.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/window.ts) | `overlayLines` `Window` | `WindowBounds` `WindowOptions` `WindowState` |

### `emir/cli` public

5 exports. CLI parser (`CLI`, `Command`, `Option`, `CommandAction`) with minimal startup overhead.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`cli.ts`](https://github.com/berkormanli/emir/blob/main/src/cli.ts) | `CLI` `Command` | `CLIOptions` `CommandAction` `Option` |

### `emir/tui` public

92 exports. Core TUI runtime, terminal controller, input/focus/themes, layout containers, and foundational primitives.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`tui/ansi-utils.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/ansi-utils.ts) | `AnsiUtils` | – |
| [`tui/base-component.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/base-component.ts) | `BaseComponent` | – |
| [`tui/box.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/box.ts) | `Box` | `BoxOptions` |
| [`tui/button.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/button.ts) | `Button` | `ButtonOptions` `ButtonVariant` |
| [`tui/components/composite/split-pane.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/split-pane.ts) | `SplitPane` | `SplitPaneConfig` `SplitPaneOptions` |
| [`tui/flex.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/flex.ts) | `Flex` | `FlexItem` `FlexOptions` |
| [`tui/focus-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/focus-manager.ts) | `FocusManager` `isFocusable` | – |
| [`tui/grid.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/grid.ts) | `Grid` | `GridCell` `GridItem` `GridOptions` `GridTemplate` |
| [`tui/input-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/input-manager.ts) | `eventToKeyCombo` `getMouseEvent` `InputManager` `normalizeKeyCombo` `parseInputSequence` | `InputListener` `InputTarget` `ParseResult` |
| [`tui/key-hints.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/key-hints.ts) | `KeyHints` | `KeyHint` `KeyHintsOptions` |
| [`tui/layout-utils.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/layout-utils.ts) | `LayoutUtils` | `AlignItems` `Alignment` `FlexDirection` `FlexWrap` `JustifyContent` `LayoutConstraints` `Spacing` |
| [`tui/progress-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/progress-bar.ts) | `ProgressBar` | `ProgressBarOptions` `ProgressBarStyle` |
| [`tui/screen-buffer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/screen-buffer.ts) | `ScreenBuffer` | `Cell` `DiffStats` |
| [`tui/scroll-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/scroll-view.ts) | `ScrollView` | `ScrollViewOptions` |
| [`tui/spinner.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/spinner.ts) | `Spinner` | `SpinnerOptions` `SpinnerStatus` `SpinnerStyle` |
| [`tui/task-list.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/task-list.ts) | `TaskList` | `TaskItem` `TaskListOptions` `TaskStatus` |
| [`tui/terminal-controller.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/terminal-controller.ts) | `TerminalController` | `PlatformInfo` `SupportLevel` `TerminalKind` |
| [`tui/text.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/text.ts) | `Text` | `TextAlign` `TextColor` `TextOptions` |
| [`tui/theme.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/theme.ts) | `BORDER_CHARS` `DARK_THEME` `HIGH_CONTRAST_THEME` `LIGHT_THEME` `MINIMAL_THEME` `ThemeManager` | `BorderChars` `BorderStyle` `ColorScheme` `Theme` `ThemeOverrides` `ThemeSpacing` `Typography` |
| [`tui/tui.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/tui.ts) | `TUI` | `RenderMode` `RootComponentOptions` `TUIOptions` |
| [`tui/types.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/types.ts) | – | `Component` `ComponentState` `InputEvent` `MouseAction` `MouseButton` `MouseEvent` `Position` `Size` `TerminalCapabilities` `TerminalSize` `TerminalState` `ValidationState` |

### `emir/forms` public

30 exports. Forms, input fields, `TextArea`, `MultiSelect`, `DatePicker` and `ColorPicker`.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`tui/autocomplete.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/autocomplete.ts) | `Autocomplete` | `AutocompleteItem` `AutocompleteOptions` |
| [`tui/components/forms/color-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/color-picker.ts) | `ColorPicker` | `ColorPickerConfig` `ColorPickerOptions` `ColorValue` |
| [`tui/components/forms/date-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/date-picker.ts) | `DatePicker` | `DatePickerConfig` `DatePickerOptions` |
| [`tui/form.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/form.ts) | `BaseFormField` `CheckboxField` `Form` `NumberInput` `PasswordInput` `SelectField` `TextInput` | `CheckboxFieldOptions` `FieldType` `FormData` `FormField` `FormOptions` `SelectFieldOptions` `SelectOption` `ValidationRule` |
| [`tui/multi-select.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/multi-select.ts) | `MultiSelect` | `MultiSelectItem` `MultiSelectOptions` |
| [`tui/text-area.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/text-area.ts) | `TextArea` | `TextAreaOptions` |

### `emir/widgets` public

89 exports. Menus, tables, virtualized views, windows, dialogs, navigation bars, trees, command palette, log viewer and toasts.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`tui/components/composite/draggable-list.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/draggable-list.ts) | `DraggableList` | `DraggableListConfig` `DraggableListItem` `DraggableListOptions` |
| [`tui/components/navigation/accordion.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/accordion.ts) | `Accordion` | `AccordionConfig` `AccordionItem` `AccordionOptions` |
| [`tui/components/navigation/breadcrumb.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/breadcrumb.ts) | `Breadcrumb` | `BreadcrumbConfig` `BreadcrumbItem` `BreadcrumbOptions` |
| [`tui/components/navigation/sidebar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/sidebar.ts) | `Sidebar` | `SidebarConfig` `SidebarItem` `SidebarOptions` |
| [`tui/components/navigation/status-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/status-bar.ts) | `StatusBar` | `StatusBarConfig` `StatusBarOptions` `StatusBarProgressConfig` `StatusItem` |
| [`tui/components/navigation/tab-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/tab-bar.ts) | `TabBar` | `Tab` `TabBarConfig` `TabBarOptions` |
| [`tui/components/productivity/command-palette.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/command-palette.ts) | `CommandPalette` | `CommandPaletteConfig` `CommandPaletteOptions` `PaletteCommand` |
| [`tui/components/productivity/log-viewer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/log-viewer.ts) | `LogLevel` `LogViewer` | `LogViewerConfig` `LogViewerEntry` `LogViewerOptions` |
| [`tui/components/productivity/toast.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/toast.ts) | `Toast` `ToastManager` `ToastType` | `ToastConfig` `ToastMessage` `ToastOptions` |
| [`tui/components/productivity/tree.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/tree.ts) | `Tree` | `TreeConfig` `TreeNode` `TreeOptions` |
| [`tui/dialog.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/dialog.ts) | `Dialog` | `DialogButton` `DialogButtons` `DialogOptions` `DialogResult` `DialogType` |
| [`tui/diff-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/diff-view.ts) | `computeLineDiff` `DiffView` | `DiffHunk` `DiffLine` `DiffViewMode` `DiffViewOptions` |
| [`tui/file-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/file-picker.ts) | `FilePicker` | `FileEntry` `FilePickerOptions` |
| [`tui/json-viewer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/json-viewer.ts) | `JsonViewer` | `JsonViewerOptions` |
| [`tui/markdown-view.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/markdown-view.ts) | `MarkdownView` | `MarkdownViewOptions` |
| [`tui/menu.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/menu.ts) | `Menu` | `MenuItem` `MenuOptions` |
| [`tui/modal.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/modal.ts) | `Modal` | `ModalContainer` `ModalOptions` |
| [`tui/table.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/table.ts) | `Table` | `SortDirection` `TableBorderStyle` `TableColumn` `TableOptions` |
| [`tui/virtualized-renderer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/virtualized-renderer.ts) | `VirtualizedList` `VirtualizedLog` `VirtualizedRenderer` `VirtualizedTable` | `ColumnDefinition` `LogEntry` `VirtualItem` `VirtualRendererOptions` |
| [`tui/window-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/window-manager.ts) | `WindowManager` | `WindowManagerOptions` |
| [`tui/window.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/window.ts) | `overlayLines` `Window` | `WindowBounds` `WindowOptions` `WindowState` |

### `emir/charts` public

41 exports. Bar, line, sparkline, gauge, heatmap, scatter, stacked area and streaming charts.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`tui/bar-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/bar-chart.ts) | `BarChart` | `BarChartOptions` `BarOrientation` `BarStyle` |
| [`tui/chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/chart.ts) | `Chart` | `AxisConfig` `ChartOptions` `DataPoint` |
| [`tui/components/charts/gauge-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/gauge-chart.ts) | `GaugeChart` | `GaugeChartConfig` `GaugeChartOptions` `GaugeZone` |
| [`tui/components/charts/heatmap.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/heatmap.ts) | `Heatmap` | `ColorScale` `HeatmapConfig` `HeatmapDataPoint` `HeatmapOptions` |
| [`tui/components/charts/scatter-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/scatter-chart.ts) | `ScatterChart` | `RegressionLine` `ScatterChartConfig` `ScatterChartOptions` `ScatterPoint` `ScatterSeries` |
| [`tui/components/charts/stacked-area-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/stacked-area-chart.ts) | `StackedAreaChart` | `Series` `StackedAreaChartConfig` `StackedAreaChartOptions` `StackedAreaDataPoint` |
| [`tui/components/charts/streaming-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/streaming-chart.ts) | `StreamingChart` | `StreamConfig` `StreamDataPoint` `StreamOptions` `StreamStats` |
| [`tui/line-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/line-chart.ts) | `LineChart` | `LineChartOptions` `LineInterpolation` `LineStyle` `PointMarker` |
| [`tui/sparkline.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/sparkline.ts) | `Sparkline` | `SparklineOptions` `SparklineStyle` |

### `emir/hybrid` public

13 exports. `HybridCLI` and ready-made interactive TUI commands sharing state with CLI commands.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`cli-tui/hybrid-cli.ts`](https://github.com/berkormanli/emir/blob/main/src/cli-tui/hybrid-cli.ts) | `HybridCLI` `TUICommand` | `CLIMode` `HybridCLIOptions` `HybridContext` |
| [`cli-tui/tui-commands.ts`](https://github.com/berkormanli/emir/blob/main/src/cli-tui/tui-commands.ts) | `ConfirmCommand` `FileSelectorCommand` `FormCommand` `MenuCommand` `ProgressCommand` `TableCommand` `WizardCommand` | `WizardStep` |

### `emir/experimental` experimental

164 exports. Works today, but the API may change in any release, including patch releases.

| Module | Classes, functions, enums and constants | Types |
| --- | --- | --- |
| [`tui/accessibility.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/accessibility.ts) | `AccessibilityManager` | `AccessibilityConfig` `AudioCue` `AudioCueType` `FocusOutlineStyle` `FocusState` `HintBarPosition` `HintContent` |
| [`tui/advanced-container.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/advanced-container.ts) | `AdvancedContainer` | `ChildLayoutProps` `ContainerAlignItems` `ContainerJustifyContent` `ContainerLayoutConstraints` `LayoutDirection` `WrapMode` |
| [`tui/animation-system.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/animation-system.ts) | `AnimationSystem` | `AnimationConfig` `AnimationEasing` `AnimationKeyframe` `AnimationState` `AnimationSystemConfig` `AnimationType` `TransformProperties` |
| [`tui/audio-system.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/audio-system.ts) | `AudioSystem` | `AudioChannel` `AudioSystemConfig` `SoundConfig` |
| [`tui/components/charts/gauge-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/gauge-chart.ts) | `GaugeChart` | `GaugeChartConfig` `GaugeZone` |
| [`tui/components/charts/heatmap.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/heatmap.ts) | `Heatmap` | `ColorScale` `HeatmapConfig` `HeatmapDataPoint` |
| [`tui/components/charts/scatter-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/scatter-chart.ts) | `ScatterChart` | `RegressionLine` `ScatterChartConfig` `ScatterPoint` `ScatterSeries` |
| [`tui/components/charts/stacked-area-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/stacked-area-chart.ts) | `StackedAreaChart` | `Series` `StackedAreaChartConfig` `StackedAreaDataPoint` |
| [`tui/components/charts/streaming-chart.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/charts/streaming-chart.ts) | `StreamingChart` | `StreamConfig` `StreamDataPoint` `StreamStats` |
| [`tui/components/composite/dashboard-grid.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/dashboard-grid.ts) | `DashboardGrid` | `DashboardGridConfig` `DashboardWidget` |
| [`tui/components/composite/draggable-list.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/draggable-list.ts) | `DraggableList` | `DraggableListConfig` `DraggableListItem` |
| [`tui/components/composite/split-pane.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/split-pane.ts) | `SplitPane` | `SplitPaneConfig` |
| [`tui/components/composite/tabbed-window.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/composite/tabbed-window.ts) | `TabbedWindow` | `TabbedWindowConfig` `TabbedWindowTab` |
| [`tui/components/forms/color-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/color-picker.ts) | `ColorPicker` | `ColorPickerConfig` `ColorValue` |
| [`tui/components/forms/date-picker.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/date-picker.ts) | `DatePicker` | `DatePickerConfig` |
| [`tui/components/forms/enhanced-form.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/enhanced-form.ts) | `EnhancedForm` | `EnhancedFormData` |
| [`tui/components/forms/rich-text-editor.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/rich-text-editor.ts) | `RichTextEditor` | `RichTextConfig` `TextFormat` |
| [`tui/components/forms/schema-validator.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/forms/schema-validator.ts) | `SchemaValidator` | `FieldSchema` `FormSchema` `SchemaValidationRule` `ValidationResult` |
| [`tui/components/navigation/accordion.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/accordion.ts) | `Accordion` | `AccordionConfig` `AccordionItem` |
| [`tui/components/navigation/breadcrumb.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/breadcrumb.ts) | `Breadcrumb` | `BreadcrumbConfig` `BreadcrumbItem` |
| [`tui/components/navigation/sidebar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/sidebar.ts) | `Sidebar` | `SidebarConfig` `SidebarItem` |
| [`tui/components/navigation/status-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/status-bar.ts) | `StatusBar` | `StatusBarConfig` `StatusBarProgressConfig` `StatusItem` |
| [`tui/components/navigation/tab-bar.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/navigation/tab-bar.ts) | `TabBar` | `Tab` `TabBarConfig` |
| [`tui/components/productivity/command-palette.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/command-palette.ts) | `CommandPalette` | `CommandPaletteConfig` `PaletteCommand` |
| [`tui/components/productivity/log-viewer.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/log-viewer.ts) | `LogLevel` `LogViewer` | `LogViewerConfig` `LogViewerEntry` |
| [`tui/components/productivity/toast.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/toast.ts) | `Toast` `ToastManager` `ToastType` | `ToastConfig` `ToastMessage` |
| [`tui/components/productivity/tree.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/components/productivity/tree.ts) | `Tree` | `TreeConfig` `TreeNode` |
| [`tui/diagnostics.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/diagnostics.ts) | `DiagnosticCategory` `DiagnosticSeverity` `RuntimeDiagnostics` | `Diagnostic` `MemorySnapshot` `PerformanceMetrics` |
| [`tui/enhanced-input-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/enhanced-input-manager.ts) | `EnhancedInputManager` | – |
| [`tui/enhanced-window-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/enhanced-window-manager.ts) | `EnhancedWindowManager` | `SnapRegion` `SnapZones` `TilingLayout` |
| [`tui/event-bus.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/event-bus.ts) | `EventBus` `EventPriority` `EventType` | `Event` `EventListener` |
| [`tui/i18n.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/i18n.ts) | `I18nSystem` | `Locale` `LocaleConfig` `PluralCategory` `TextDirection` `TranslationMap` |
| [`tui/input-types.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/input-types.ts) | – | `InputContext` `InputMode` `KeyBinding` `Keymap` `Macro` `NormalizedInputEvent` |
| [`tui/render-engine.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/render-engine.ts) | `FrameThrottler` `RenderBuffer` `RenderEngine` | `DirtyRegion` |
| [`tui/runtime-core.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/runtime-core.ts) | `RuntimeCore` | `RuntimeCoreConfig` |
| [`tui/runtime-focus-manager.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/runtime-focus-manager.ts) | `FocusDirection` `FocusEventType` `FocusPolicy` `RuntimeFocusManager` | `FocusContainer` `FocusEvent` |
| [`tui/scheduler.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/scheduler.ts) | `EasingFunction` `Scheduler` `TaskPriority` | `Animation` `Task` |
| [`tui/state-store.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/state-store.ts) | `MutationType` `StateStore` | `StateSubscription` |
| [`tui/theme-v2.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/theme-v2.ts) | `ThemeManagerV2` | `ComponentTokens` `EnhancedTheme` `PaletteDetection` `ResponsiveSpacing` `ResponsiveTypography` `ThemeAnimationConfig` `ThemeChangeEvent` `ThemeV2BorderChars` `ThemeV2BorderStyle` `ThemeV2ColorScheme` |
| [`tui/theming-accessibility.ts`](https://github.com/berkormanli/emir/blob/main/src/tui/theming-accessibility.ts) | `ThemingUtils` | – |

### Internal modules internal

Source modules that no entry point exports from. Their code may be used internally, but nothing in them is part of the API.

- `src/testing/benchmark.ts`
- `src/testing/pseudoterminal.ts`
- `src/tui/components/charts/chart-utils.ts`
- `src/tui/components/forms/paint.ts`
- `src/tui/render-utils.ts`
- `src/tui/text-utils.ts`

---
Source: https://emir.pulsarsoftwares.com/docs/api.html

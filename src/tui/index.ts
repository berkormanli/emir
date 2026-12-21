// TUI module exports

// Core application and terminal control
export { TUI, type TUIOptions, type RenderMode, type RootComponentOptions } from './tui';
export {
    TerminalController,
    type TerminalKind,
    type PlatformInfo,
    type SupportLevel
} from './terminal-controller';
export { AnsiUtils } from './ansi-utils';
export { ScreenBuffer, type Cell, type DiffStats } from './screen-buffer';

// Input and focus
export {
    InputManager,
    parseInputSequence,
    getMouseEvent,
    normalizeKeyCombo,
    eventToKeyCombo,
    type InputListener,
    type InputTarget,
    type ParseResult
} from './input-manager';
export { FocusManager, isFocusable } from './focus-manager';

// Theming
export {
    ThemeManager,
    BORDER_CHARS,
    LIGHT_THEME,
    DARK_THEME,
    HIGH_CONTRAST_THEME,
    MINIMAL_THEME,
    type Theme,
    type ColorScheme,
    type BorderStyle,
    type BorderChars,
    type Typography,
    type ThemeOverrides,
    type Spacing as ThemeSpacing
} from './theme';

// Components
export { BaseComponent } from './base-component';
export { Menu, type MenuItem, type MenuOptions } from './menu';
export {
    Form,
    TextInput,
    NumberInput,
    PasswordInput,
    SelectField,
    CheckboxField,
    BaseFormField,
    type FormField,
    type FormOptions,
    type FormData,
    type ValidationRule,
    type FieldType,
    type SelectOption,
    type SelectFieldOptions,
    type CheckboxFieldOptions
} from './form';
export { ProgressBar, type ProgressBarOptions, type ProgressBarStyle } from './progress-bar';
export { Table, type TableOptions, type TableColumn, type TableBorderStyle, type SortDirection } from './table';

// Layout
export {
    LayoutUtils,
    type LayoutConstraints,
    type Spacing,
    type Alignment,
    type FlexDirection,
    type FlexWrap,
    type JustifyContent,
    type AlignItems
} from './layout-utils';
export { Box, type BoxOptions } from './box';
export { Flex, type FlexOptions, type FlexItem } from './flex';
export { Grid, type GridOptions, type GridCell, type GridItem, type GridTemplate } from './grid';

// Windows and dialogs
export { Window, overlayLines, type WindowOptions, type WindowState, type WindowBounds } from './window';
export { Modal, type ModalOptions, type ModalContainer } from './modal';
export { Dialog, type DialogOptions, type DialogButton, type DialogResult, type DialogType, type DialogButtons } from './dialog';
export { WindowManager, type WindowManagerOptions } from './window-manager';

// Charts
export { Chart, type ChartOptions, type DataPoint, type AxisConfig } from './chart';
export { BarChart, type BarChartOptions, type BarOrientation, type BarStyle } from './bar-chart';
export { LineChart, type LineChartOptions, type LineInterpolation, type LineStyle, type PointMarker } from './line-chart';
export { Sparkline, type SparklineOptions, type SparklineStyle } from './sparkline';

// Virtualized views (public)
export {
    VirtualizedRenderer,
    VirtualizedList,
    VirtualizedTable,
    VirtualizedLog,
    type VirtualItem,
    type ColumnDefinition,
    type VirtualRendererOptions,
    type LogEntry
} from './virtualized-renderer';

// Navigation, layout & productivity components
export {
    TabBar,
    type Tab,
    type TabBarOptions,
    type TabBarConfig
} from './components/navigation/tab-bar';
export {
    StatusBar,
    type StatusItem,
    type ProgressBarConfig as StatusBarProgressConfig,
    type StatusBarOptions,
    type StatusBarConfig
} from './components/navigation/status-bar';
export {
    SplitPane,
    type SplitPaneOptions,
    type SplitPaneConfig
} from './components/composite/split-pane';
export {
    Tree,
    type TreeNode,
    type TreeOptions,
    type TreeConfig
} from './components/productivity/tree';
export {
    CommandPalette,
    type Command as PaletteCommand,
    type CommandPaletteOptions,
    type CommandPaletteConfig
} from './components/productivity/command-palette';
export {
    LogViewer,
    LogLevel,
    type LogEntry as LogViewerEntry,
    type LogViewerOptions,
    type LogViewerConfig
} from './components/productivity/log-viewer';
export {
    Toast,
    ToastManager,
    ToastType,
    type ToastMessage,
    type ToastOptions,
    type ToastConfig
} from './components/productivity/toast';

// Shared types
export * from './types';

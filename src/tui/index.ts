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

// Runtime core: scheduler, event bus, state store, diagnostics and the
// container-based focus manager it uses (exported as RuntimeFocusManager so
// it does not clash with the FocusManager the TUI class uses)
export { RuntimeCore } from './runtime-core';
export { EnhancedInputManager } from './enhanced-input-manager';
export {
    FocusManager as RuntimeFocusManager,
    FocusDirection,
    FocusEventType,
    FocusPolicy,
    type FocusContainer,
    type FocusEvent
} from './runtime-focus-manager';
export { Scheduler, TaskPriority, EasingFunction } from './scheduler';
export { EventBus, EventType, EventPriority } from './event-bus';
export { StateStore, MutationType } from './state-store';
export { RuntimeDiagnostics, DiagnosticSeverity, DiagnosticCategory } from './diagnostics';
export type {
    InputContext,
    Keymap,
    KeyBinding,
    Macro,
    InputMode,
    NormalizedInputEvent
} from './input-types';
export type { Task, Animation } from './scheduler';
export type { Event, EventListener } from './event-bus';
export type { StateSubscription } from './state-store';
export type { Diagnostic, PerformanceMetrics, MemorySnapshot } from './diagnostics';
export type { RuntimeCoreConfig } from './runtime-core';

// Rendering engine, advanced containers and virtualized views
export {
    RenderEngine,
    RenderBuffer,
    FrameThrottler,
    type DirtyRegion
} from './render-engine';
export {
    AdvancedContainer,
    type LayoutConstraints as ContainerLayoutConstraints,
    type ChildLayoutProps,
    type LayoutDirection,
    type AlignItems as ContainerAlignItems,
    type JustifyContent as ContainerJustifyContent,
    type WrapMode
} from './advanced-container';
export {
    EnhancedWindowManager,
    type SnapZones,
    type TilingLayout,
    type SnapRegion
} from './enhanced-window-manager';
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

// Shared types
export * from './types';

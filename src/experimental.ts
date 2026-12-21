/**
 * `emir/experimental`: components and systems that work today but whose API
 * may still change in any release, including patch releases.
 *
 * ```ts
 * import { TabBar, Tree, CommandPalette } from 'emir/experimental';
 * ```
 *
 * Everything here builds on the public API in `emir` (for example, every
 * component extends `BaseComponent` and can be passed to `TUI`). When an
 * export is stable enough it moves to the package root and the name stays
 * available here for at least one minor release.
 *
 * Names that would be ambiguous next to the package root are re-exported
 * under a more specific alias (for example `PaletteCommand` instead of
 * `Command`, which in `emir` is the CLI command class).
 *
 * The full list of exports and their stability is in `api.json`, which ships
 * with the package.
 *
 * @packageDocumentation
 * @experimental
 */

// ---------------------------------------------------------------------------
// Navigation
// (All components here were promoted to `emir/widgets` — TabBar/StatusBar in
// 0.1.0, Accordion/Breadcrumb/Sidebar in 0.2.0 — and are kept here for
// backward compatibility.)
// ---------------------------------------------------------------------------
export {
    TabBar,
    Accordion,
    Breadcrumb,
    StatusBar,
    Sidebar,
    type Tab,
    type TabBarConfig,
    type AccordionItem,
    type AccordionConfig,
    type BreadcrumbItem,
    type BreadcrumbConfig,
    type StatusItem,
    type ProgressBarConfig as StatusBarProgressConfig,
    type StatusBarConfig,
    type SidebarItem,
    type SidebarConfig
} from './tui/components/navigation/index.js';

// ---------------------------------------------------------------------------
// Forms
// (DatePicker and ColorPicker were promoted to `emir/forms` in 0.2.0; kept
// here for backward compatibility.)
// ---------------------------------------------------------------------------
export {
    EnhancedForm,
    SchemaValidator,
    DatePicker,
    ColorPicker,
    RichTextEditor,
    type FormData as EnhancedFormData,
    type ValidationRule as SchemaValidationRule,
    type FieldSchema,
    type FormSchema,
    type ValidationResult,
    type DatePickerConfig,
    type ColorPickerConfig,
    type ColorValue,
    type TextFormat,
    type RichTextConfig
} from './tui/components/forms/index.js';

// ---------------------------------------------------------------------------
// Productivity
// (Promoted to `emir/widgets` in 0.1.0; kept here for backward compatibility.)
// ---------------------------------------------------------------------------
export {
    Tree,
    CommandPalette,
    LogViewer,
    LogLevel,
    Toast,
    ToastManager,
    ToastType,
    type TreeNode,
    type TreeConfig,
    type Command as PaletteCommand,
    type CommandPaletteConfig,
    type LogEntry as LogViewerEntry,
    type LogViewerConfig,
    type ToastMessage,
    type ToastConfig
} from './tui/components/productivity/index.js';

// ---------------------------------------------------------------------------
// Charts
// (All charts here were promoted to `emir/charts` in 0.2.0; kept here for
// backward compatibility.)
// ---------------------------------------------------------------------------
export {
    GaugeChart,
    Heatmap,
    ScatterChart,
    StackedAreaChart,
    StreamingChart,
    type GaugeZone,
    type GaugeChartConfig,
    type HeatmapDataPoint,
    type ColorScale,
    type HeatmapConfig,
    type ScatterPoint,
    type ScatterSeries,
    type RegressionLine,
    type ScatterChartConfig,
    type DataPoint as StackedAreaDataPoint,
    type Series,
    type StackedAreaChartConfig,
    type StreamDataPoint,
    type StreamConfig,
    type StreamStats
} from './tui/components/charts/index.js';

// ---------------------------------------------------------------------------
// Composite layouts
// (SplitPane was promoted to `emir/tui` in 0.1.0 and DraggableList to
// `emir/widgets` in 0.2.0; kept here for backward compatibility.)
// ---------------------------------------------------------------------------
export {
    SplitPane,
    TabbedWindow,
    DashboardGrid,
    DraggableList,
    type SplitPaneConfig,
    type Tab as TabbedWindowTab,
    type TabbedWindowConfig,
    type DashboardWidget,
    type GridConfig as DashboardGridConfig,
    type ListItem as DraggableListItem,
    type DraggableListConfig
} from './tui/components/composite/index.js';

// ---------------------------------------------------------------------------
// Theming v2, accessibility, i18n, animation and audio cues
// ---------------------------------------------------------------------------
export {
    ThemeManagerV2,
    type EnhancedTheme,
    type ThemeChangeEvent,
    type PaletteDetection,
    type ComponentTokens,
    type ResponsiveTypography,
    type ResponsiveSpacing,
    type ColorScheme as ThemeV2ColorScheme,
    type BorderStyle as ThemeV2BorderStyle,
    type BorderChars as ThemeV2BorderChars,
    type AnimationConfig as ThemeAnimationConfig
} from './tui/theme-v2.js';

export {
    AccessibilityManager,
    type AccessibilityConfig,
    type AudioCue,
    type AudioCueType,
    type HintContent,
    type FocusState,
    type FocusOutlineStyle,
    type HintBarPosition
} from './tui/accessibility.js';

export {
    I18nSystem,
    type Locale,
    type TextDirection,
    type PluralCategory,
    type TranslationMap,
    type LocaleConfig
} from './tui/i18n.js';

export {
    AnimationSystem,
    type AnimationType,
    type EasingFunction as AnimationEasing,
    type AnimationConfig,
    type AnimationKeyframe,
    type TransformProperties,
    type AnimationState,
    type AnimationSystemConfig
} from './tui/animation-system.js';

export {
    AudioSystem,
    type SoundConfig,
    type AudioSystemConfig,
    type AudioChannel
} from './tui/audio-system.js';

export { ThemingUtils } from './tui/theming-accessibility.js';

// ---------------------------------------------------------------------------
// Runtime core, custom render pipeline, advanced containers and windowing
// (moved from `emir` so the root entry point stays focused on `TUI`)
// ---------------------------------------------------------------------------
export { RuntimeCore, type RuntimeCoreConfig } from './tui/runtime-core.js';
export { EnhancedInputManager } from './tui/enhanced-input-manager.js';
export {
    FocusManager as RuntimeFocusManager,
    FocusDirection,
    FocusEventType,
    FocusPolicy,
    type FocusContainer,
    type FocusEvent
} from './tui/runtime-focus-manager.js';
export {
    Scheduler,
    TaskPriority,
    EasingFunction,
    type Task,
    type Animation
} from './tui/scheduler.js';
export {
    EventBus,
    EventType,
    EventPriority,
    type Event,
    type EventListener
} from './tui/event-bus.js';
export {
    StateStore,
    MutationType,
    type StateSubscription
} from './tui/state-store.js';
export {
    RuntimeDiagnostics,
    DiagnosticSeverity,
    DiagnosticCategory,
    type Diagnostic,
    type PerformanceMetrics,
    type MemorySnapshot
} from './tui/diagnostics.js';
export type {
    InputContext,
    Keymap,
    KeyBinding,
    Macro,
    InputMode,
    NormalizedInputEvent
} from './tui/input-types.js';
export {
    RenderEngine,
    RenderBuffer,
    FrameThrottler,
    type DirtyRegion
} from './tui/render-engine.js';
export {
    AdvancedContainer,
    type LayoutConstraints as ContainerLayoutConstraints,
    type ChildLayoutProps,
    type LayoutDirection,
    type AlignItems as ContainerAlignItems,
    type JustifyContent as ContainerJustifyContent,
    type WrapMode
} from './tui/advanced-container.js';
export {
    EnhancedWindowManager,
    type SnapZones,
    type TilingLayout,
    type SnapRegion
} from './tui/enhanced-window-manager.js';

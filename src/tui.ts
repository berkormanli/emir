/**
 * `emir/tui` — core terminal control, input, focus, theming, layout containers,
 * and foundational UI primitives.
 *
 * @packageDocumentation
 */

// Core application and terminal control
export { TUI, type TUIOptions, type RenderMode, type RootComponentOptions } from './tui/tui.js';
export {
    TerminalController,
    type TerminalKind,
    type PlatformInfo,
    type SupportLevel
} from './tui/terminal-controller.js';
export { AnsiUtils } from './tui/ansi-utils.js';
export { ScreenBuffer, type Cell, type DiffStats } from './tui/screen-buffer.js';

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
} from './tui/input-manager.js';
export { FocusManager, isFocusable } from './tui/focus-manager.js';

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
} from './tui/theme.js';

// Base component and layout
export { BaseComponent } from './tui/base-component.js';
export {
    LayoutUtils,
    type LayoutConstraints,
    type Spacing,
    type Alignment,
    type FlexDirection,
    type FlexWrap,
    type JustifyContent,
    type AlignItems
} from './tui/layout-utils.js';
export { Box, type BoxOptions } from './tui/box.js';
export { Flex, type FlexOptions, type FlexItem } from './tui/flex.js';
export { Grid, type GridOptions, type GridCell, type GridItem, type GridTemplate } from './tui/grid.js';
export {
    SplitPane,
    type SplitPaneOptions,
    type SplitPaneConfig
} from './tui/components/composite/split-pane.js';
export { ScrollView, type ScrollViewOptions } from './tui/scroll-view.js';

// Foundational primitives and feedback
export { Text, type TextOptions, type TextAlign, type TextColor } from './tui/text.js';
export { Button, type ButtonOptions, type ButtonVariant } from './tui/button.js';
export { Spinner, type SpinnerOptions, type SpinnerStyle, type SpinnerStatus } from './tui/spinner.js';
export { TaskList, type TaskListOptions, type TaskItem, type TaskStatus } from './tui/task-list.js';
export { ProgressBar, type ProgressBarOptions, type ProgressBarStyle } from './tui/progress-bar.js';
export { KeyHints, type KeyHintsOptions, type KeyHint } from './tui/key-hints.js';

// Shared types
export * from './tui/types.js';

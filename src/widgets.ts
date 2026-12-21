/**
 * `emir/widgets` — menus, tables, virtualized views, windows, dialogs,
 * navigation bars, trees, command palette, log viewer and toasts.
 *
 * @packageDocumentation
 */

export { Menu, type MenuItem, type MenuOptions } from './tui/menu.js';
export { Table, type TableOptions, type TableColumn, type TableBorderStyle, type SortDirection } from './tui/table.js';
export {
    VirtualizedRenderer,
    VirtualizedList,
    VirtualizedTable,
    VirtualizedLog,
    type VirtualItem,
    type ColumnDefinition,
    type VirtualRendererOptions,
    type LogEntry
} from './tui/virtualized-renderer.js';

// Windows and dialogs
export { Window, overlayLines, type WindowOptions, type WindowState, type WindowBounds } from './tui/window.js';
export { Modal, type ModalOptions, type ModalContainer } from './tui/modal.js';
export { Dialog, type DialogOptions, type DialogButton, type DialogResult, type DialogType, type DialogButtons } from './tui/dialog.js';
export { WindowManager, type WindowManagerOptions } from './tui/window-manager.js';

// Navigation and lists
export {
    TabBar,
    type Tab,
    type TabBarOptions,
    type TabBarConfig
} from './tui/components/navigation/tab-bar.js';
export {
    StatusBar,
    type StatusItem,
    type ProgressBarConfig as StatusBarProgressConfig,
    type StatusBarOptions,
    type StatusBarConfig
} from './tui/components/navigation/status-bar.js';
export {
    Accordion,
    type AccordionItem,
    type AccordionOptions,
    type AccordionConfig
} from './tui/components/navigation/accordion.js';
export {
    Breadcrumb,
    type BreadcrumbItem,
    type BreadcrumbOptions,
    type BreadcrumbConfig
} from './tui/components/navigation/breadcrumb.js';
export {
    Sidebar,
    type SidebarItem,
    type SidebarOptions,
    type SidebarConfig
} from './tui/components/navigation/sidebar.js';
export {
    DraggableList,
    type ListItem as DraggableListItem,
    type DraggableListOptions,
    type DraggableListConfig
} from './tui/components/composite/draggable-list.js';

// Productivity and notifications
export {
    Tree,
    type TreeNode,
    type TreeOptions,
    type TreeConfig
} from './tui/components/productivity/tree.js';
export {
    CommandPalette,
    type Command as PaletteCommand,
    type CommandPaletteOptions,
    type CommandPaletteConfig
} from './tui/components/productivity/command-palette.js';
export {
    LogViewer,
    LogLevel,
    type LogEntry as LogViewerEntry,
    type LogViewerOptions,
    type LogViewerConfig
} from './tui/components/productivity/log-viewer.js';
export {
    Toast,
    ToastManager,
    ToastType,
    type ToastMessage,
    type ToastOptions,
    type ToastConfig
} from './tui/components/productivity/toast.js';

// Viewers and browsers
export { MarkdownView, type MarkdownViewOptions } from './tui/markdown-view.js';
export {
    DiffView,
    computeLineDiff,
    type DiffViewOptions,
    type DiffViewMode,
    type DiffLine,
    type DiffHunk
} from './tui/diff-view.js';
export { JsonViewer, type JsonViewerOptions } from './tui/json-viewer.js';
export { FilePicker, type FilePickerOptions, type FileEntry } from './tui/file-picker.js';

# Components

The built-in components exported from the package root. Each one handles its own keys, focus and redraws.

> **Note:** Most of these run in the [playground](https://emir.pulsarsoftwares.com/playground.html), using the library's own code, so you can try the keys before you write any.

## Menu

A list of items with optional nested submenus, separators, shortcuts and descriptions.

```ts
import { Menu } from 'emir';

const menu = new Menu('nav', [
    { id: 'file', label: 'File', subItems: [
        { id: 'new', label: 'New' },
        { id: 'recent', label: 'Recent', subItems: [{ id: 'a', label: 'a.txt' }] }
    ] },
    { id: 'sep', label: '', separator: true },
    { id: 'quit', label: 'Quit', shortcut: 'Q', description: 'Leave the app' }
], { title: 'Main', showDescriptions: true, maxVisibleItems: 10 });

menu.setOnSelect((item) => console.log(item.id));
```

| Keys | Action |
| --- | --- |
| ↑ ↓ Home End PgUp PgDn | Move |
| Enter / Space | Select, or open a submenu |
| → | Open a submenu |
| ← / Backspace / Esc | Back one level. Esc at the top level cancels. |
| Shortcut letter | Select that item |

The title row shows a breadcrumb (`Main › File › Recent`). The menu keeps the same size at every level, and long lists scroll.

**Items** take `id`, `label`, and optionally `value`, `description`, `disabled`, `separator`, `shortcut`, `icon` and `subItems`.

**Options:** `title`, `showBorder`, `borderStyle`, `showShortcuts`, `showIcons`, `showDescriptions`, `cycleSelection`, `autoFocus`, `showBreadcrumb`, `breadcrumbSeparator` and `maxVisibleItems`.

**Navigating from code:** `openSubmenu(id)`, `navigateBack()`, `navigateToRoot()`, `navigateTo(['file', 'recent'])`, `getBreadcrumb()`, `getDepth()`, `addItem()` and `removeItem()`.

## Form and fields

```ts
import { Form, TextInput, PasswordInput, NumberInput, SelectField, CheckboxField } from 'emir';

const form = new Form('signup', [
    new TextInput('name', 'Name', '', { required: true, placeholder: 'Your name' }),
    new PasswordInput('password', 'Password', '', { minLength: 8 }),
    new NumberInput('age', 'Age', 30, { min: 0, max: 150 }),
    new SelectField('editor', 'Editor', ['Vim', 'Emacs', 'Helix'], 'Helix', { required: true }),
    new CheckboxField('tos', 'Terms', false, { text: 'I accept the terms', required: true })
], { title: 'Sign up', submitText: 'Save' });

form.setOnSubmit((data) => console.log(data)); // { name, password, age, editor, tos }
```

- Tab and Shift+Tab move between fields. Enter moves on, and submits from the last field. Esc cancels.
- Validation runs as you leave a field and on submit. Errors appear under the field, and the form won't submit until it is valid.
- Custom rules go in `validation: [{ validate: (v) => ..., message: '...' }]`.

### Field types

| Field | Notes |
| --- | --- |
| `TextInput` | `required`, `placeholder`, length rules and custom validation |
| `PasswordInput` | Masked text input with the same rules, such as `minLength` |
| `NumberInput` | `min` and `max` |
| `SelectField` | ↑/↓ change the value directly. Enter or Space opens the list, where arrows and page keys move, typing a letter jumps to it, Enter picks and Esc closes. Options are strings or `{ label, value, disabled }`. |
| `CheckboxField` | Space or x toggles it. With `required: true` it must be checked. |

**Form options:** `title`, `showBorder`, `borderStyle`, `showLabels`, `labelPosition` (`'left'` or `'top'`), `submitText` and `cancelText`. To build your own field, extend `BaseFormField`.

## Table

```ts
import { Table } from 'emir';

const table = new Table('people', [
    { key: 'name', header: 'Name', width: 20 },
    { key: 'commits', header: 'Commits', align: 'right', color: (v) => v > 300 ? 2 : 7 }
], rows, { selectable: true, sortable: true, alternateRowColor: true });

table.setOnSelect((row) => console.log(row)); // Enter on a row
```

**Columns** take `key` and `header`, plus `width`, `align`, `format(value, row)`, `sortable`, `color` (a number or a function), `truncate` and `wrap`.

**Options** include `borderStyle`, `showHeader`, `showRowNumbers`, `highlightHeader`, `alternateRowColor`, `pageSize`, `selectable`, `multiSelect`, `sortable`, `defaultSort`, `padding`, `minColumnWidth`, `maxColumnWidth` and `ellipsis`. The sorted column shows ▲ or ▼.

## ProgressBar

```ts
import { ProgressBar } from 'emir';

const bar = new ProgressBar('download', { width: 40, showPercentage: true, label: 'Downloading' });
bar.setProgress(42);

const spinner = new ProgressBar('wait', { indeterminate: true, style: 'spinner', label: 'Waiting' });
```

Styles are `bar`, `blocks`, `line`, `dots` and `spinner`. Other options: `total`, `showValue`, `showLabel`, `fillChar`, `emptyChar`, `barStart`, `barEnd`, `color` and `animationSpeed`. A `spinner`, or any bar given a height of 1, draws its label on the same row.

> **Warning:** Call `destroy()` on indeterminate bars you no longer show. It stops their animation timer.

## Box, Flex and Grid

```ts
import { Box, Flex, Grid } from 'emir';

const box = new Box('panel', { border: true, borderStyle: 'rounded', title: 'Panel', padding: [1, 2] });
box.setContent('Plain text content');

const row = new Flex('row', { direction: 'row', gap: 2, justifyContent: 'space-between', alignItems: 'center' });
row.addFlexItem({ component: left, flexGrow: 1 });
row.addFlexItem({ component: right, flexGrow: 2 });

const grid = new Grid('grid', { columns: '1fr 2fr 20px', rows: 2, gap: 1 });
grid.addGridItem({ component: header, column: 0, row: 0, columnSpan: 3 });
```

### Box

`padding`, `margin`, `border`, `borderStyle` (`single`, `double`, `rounded`, `thick`, `none`), `title`, `titleAlign`, `horizontalAlign`, `verticalAlign`, `backgroundColor`, `content`, `wrap` (word-wrap content to the box, default `true`) and `overflow`. With `overflow: 'scroll'` a box scrolls with PgUp/PgDn, the arrow keys and the mouse wheel.

### Flex

Supports `direction` (including the `-reverse` variants), `flexWrap`, `gap`, `rowGap`, `columnGap`, `justifyContent` and `alignItems`. Items take `flexGrow`, `flexShrink`, `flexBasis`, `alignSelf`, `minSize` and `maxSize`.

### Grid

Tracks accept numbers, `fr`, `%` and fixed sizes. Items take `column`, `row`, `columnSpan`, `rowSpan`, `alignSelf` and `justifySelf`, and are auto-placed when you leave the position out.

## Windows, modals and dialogs

```ts
import { Dialog } from 'emir';

const dialog = new Dialog('confirm', {
    type: 'confirm',
    title: 'Delete file',
    message: 'This cannot be undone.',
    buttons: 'yes-no'  // 'ok' | 'ok-cancel' | 'yes-no' | 'yes-no-cancel' | 'retry-cancel' | custom
});
dialog.setOnResult((result) => console.log(result.buttonId)); // 'yes' | 'no'
tui.setRootComponent(dialog);
dialog.show();
```

- **Dialog** sizes itself to fit its message, input and buttons. `type: 'prompt'` adds a text input. Read it from `result.inputValue` and check it with `inputValidation`, which returns `true` or an error message. Other options: `defaultButton`, `cancelButton`, `inputPlaceholder`, `inputDefaultValue`, `icon` and `iconStyle`.
- **Window** is a bordered box that can be `movable`, `resizable`, `closable`, `minimizable` and `maximizable`, with `minWidth`/`maxWidth` limits and `onClose`, `onMove`, `onResize` and focus callbacks.
- **WindowManager** handles stacking, focus, Alt+Tab, modals and an optional taskbar, with `maxWindows`, `cascadeOffset`, `snapToGrid` and `gridSize`.
- **Modal** draws a shaded overlay and takes all input while it is shown. It supports `escapeToClose` and `clickOutsideToClose`.

## Charts

```ts
import { BarChart, LineChart, Sparkline } from 'emir';

new BarChart('sales', [{ label: 'Q1', value: 12 }, { label: 'Q2', value: 18 }],
    { title: 'Sales', showBarValues: true }, { width: 50, height: 15 });
new LineChart('temp', points, { title: 'Temperature' }, { width: 60, height: 15 });
new Sparkline('cpu', [3, 5, 2, 8, 6], { showMin: true, showMax: true }, 30);
```

- **BarChart** is vertical or horizontal (`orientation`), grouped or stacked (`groupedBars`, `stackedBars`, with series from `DataPoint.series`), and supports negative values around `baseValue`. Bars use eighth-block characters for smooth heights.
- **LineChart** draws one or more series with axes, interpolation and point markers.
- **Sparkline** fits a trend into one line, with `showMin`, `showMax`, `showFirst`, `showLast`, a `baseline`, a `prefix` and `suffix`, and `formatValue`.

## Core primitives and input controls

Added for day-to-day layout, feedback, scrolling, multi-line editing, multi-selection and shortcut bars.

```ts
import { Text, Button, Spinner, TaskList, ScrollView, TextArea, MultiSelect, KeyHints } from 'emir';

const heading = new Text('h1', { text: 'Deployment', bold: true, color: 'primary' });
const deploy = new Button('go', { label: 'Deploy', variant: 'primary', onPress: () => {} });
const spin = new Spinner('sp', { label: 'Bundling...', style: 'dots' });
const tasks = new TaskList('tasks', { title: 'Pipeline', tasks: [{ id: 'build', title: 'Build' }] });
const view = new ScrollView('log', { content: 'Line 1\nLine 2', showBorder: true, stickyBottom: true });
const notes = new TextArea('notes', { placeholder: 'Release notes...', showLineNumbers: true });
const picks = new MultiSelect('targets', { items: ['web', 'api', 'worker'], searchable: true });
const hints = new KeyHints('hints', { hints: [{ key: 'Enter', label: 'Submit' }, { key: 'Esc', label: 'Quit' }] });
```

- **Text**: styled, word-wrapped, ANSI-safe static text with alignment, padding and truncation (non-focusable).
- **Button**: standalone focusable button with variants, icon/shortcut labels, inline or bordered styles, keyboard and mouse activation.
- **Spinner**: compact animated indicator with six styles (ASCII fallback), status states (`succeed`, `fail`, `warn`, `reset`) and elapsed time (call `destroy()` to stop its timer).
- **TaskList**: multi-step checklist with nested subtasks, status glyphs, elapsed times, summary count and optional scrolling.
- **ScrollView**: scrollable viewport for text or a child component with scrollbar, keyboard/mouse wheel scrolling and `stickyBottom`.
- **TextArea**: lightweight multi-line text input with cursor navigation, line numbers, bracketed paste, `maxLength`, `readOnly` and Ctrl+Enter submit.
- **MultiSelect**: multi-selection list with Space toggle, Ctrl+A select/clear all, `minSelected`/`maxSelected` and `/` search with bracketed paste.
- **KeyHints**: responsive footer shortcut bar with `bold`, `pill` or `reverse` styles, priority-based dropping or wrapping (non-focusable).

## Navigation, layout and productivity

Promoted from `emir/experimental` in 0.1.0 with unified `(id, options?, position?, size?)` constructors (the legacy `(id, position, size, config)` order still works).

```ts
import { TabBar, StatusBar, SplitPane, Tree, CommandPalette, LogViewer, LogLevel, Toast, ToastManager } from 'emir';

const tabs = new TabBar('tabs', { tabs: [{ id: 'home', label: 'Home' }, { id: 'logs', label: 'Logs' }] });
const status = new StatusBar('status', { items: [{ id: 'state', text: 'Ready', position: 'left' }] });
const tree = new Tree('files', { searchable: true, nodes: [{ id: 'src', label: 'src', children: [{ id: 'index', label: 'index.ts' }] }] });
const logs = new LogViewer('logs', { showSource: true });
logs.addLogMessage(LogLevel.INFO, 'Server ready');
const split = new SplitPane('main', { orientation: 'vertical', firstPane: tree, secondPane: logs });
const palette = new CommandPalette('palette', { commands: [{ id: 'quit', title: 'Quit', action: () => {} }] });
const toast = new Toast('toasts', { manager: new ToastManager(), position: 'bottom-right' });
```

- **TabBar**: horizontal or vertical tabs, icons, badges, close buttons, scrolling and overflow modes (default size 80×1 horizontal, 20×10 vertical).
- **StatusBar**: left, center and right sections, inline progress and clickable items (non-focusable, default size 80×1).
- **SplitPane**: resizable, collapsible two-pane divider. Fills the terminal as a root component, switches focus between panes on Tab, and forwards paste events (default size 80×24).
- **Tree**: virtual scrolling, connector lines, multi-select, lazy loading and search with bracketed paste (default size 40×15).
- **CommandPalette**: fuzzy search, shortcuts, categories, history and bracketed paste (default size 60×15).
- **LogViewer**: level filtering, search with highlighting and bracketed paste, stack traces and live tailing (default size 80×20).
- **Toast** & **ToastManager**: queued notifications with progress and action buttons; supports custom managers via `manager` and `configure()` (non-focusable, default size 40×10).

## Developer viewers and pickers

Zero-dependency components for developer and AI CLIs: `Autocomplete` (`emir/forms`) plus `MarkdownView`, `DiffView`, `JsonViewer` and `FilePicker` (`emir/widgets`). All are also re-exported from root `emir`.

```ts
import { Autocomplete } from 'emir/forms';
import { MarkdownView, DiffView, JsonViewer, FilePicker } from 'emir/widgets';

const branch = new Autocomplete('branch', { items: ['main', 'dev', 'release/0.3'], fuzzy: true });
const docs = new MarkdownView('docs', { markdown: '# Release notes\n\n- Added **viewers**' });
const diff = new DiffView('diff', { before: 'const a = 1;\n', after: 'const a = 2;\n', mode: 'split' });
const json = new JsonViewer('json', { data: { ok: true, count: 3 } });
const files = new FilePicker('files', { directory: '.', extensions: ['.ts'] });
```

- **Autocomplete**: inline fuzzy or substring filterable combobox with descriptions, keywords, custom values and bracketed paste.
- **MarkdownView**: headings, bold/italic/strikethrough/inline code, links, fenced code blocks, blockquotes, lists, task lists, pipe tables and horizontal rules with scrolling.
- **DiffView**: `computeLineDiff()` and unified patch parsing, unified and side-by-side split modes (toggle with m), stats and n/p hunk navigation.
- **JsonViewer**: collapsible tree with circular-reference protection, inline JSON parse error reporting, e/c expand/collapse all and `/` search.
- **FilePicker**: embeddable file and directory browser with hidden toggle (.), extension/regex filters, `directoriesOnly` mode, custom loaders and browser-safe lazy filesystem loading.

## More components

In 0.2.0, `GaugeChart`, `Heatmap`, `ScatterChart`, `StackedAreaChart` and `StreamingChart` moved to `emir/charts`; `DatePicker` and `ColorPicker` moved to `emir/forms`; and `Accordion`, `Breadcrumb`, `Sidebar` and `DraggableList` moved to `emir/widgets` — all with unified `(id, options?, position?, size?)` constructors and root `emir` re-exports. Remaining experimental widgets (`EnhancedForm`, `RichTextEditor`, `TabbedWindow`, `DashboardGrid`) live in `emir/experimental`. See [Experimental components](https://emir.pulsarsoftwares.com/docs/extended.html). To write your own, see [Custom components](https://emir.pulsarsoftwares.com/docs/custom-components.html).

---
Source: https://emir.pulsarsoftwares.com/docs/components.html

import { BaseComponent } from './base-component';
import type { InputEvent, Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { SPINNER_FRAMES, formatElapsed, type SpinnerStyle } from './spinner';
import { BORDER_CHARS, ThemeManager, type ColorScheme } from './theme';

export type TaskStatus = 'pending' | 'running' | 'success' | 'error' | 'skipped';

export interface TaskItem {
    id: string;
    title: string;
    status?: TaskStatus;
    detail?: string;
    startedAt?: number;
    finishedAt?: number;
    subtasks?: TaskItem[];
}

export interface TaskListOptions {
    tasks?: TaskItem[];
    title?: string;
    showBorder?: boolean;
    showElapsed?: boolean;
    showSummary?: boolean;
    spinnerStyle?: SpinnerStyle;
    interval?: number;
    autoAnimate?: boolean;
    interactive?: boolean;
    onTick?: () => void;
}

interface FlatTask {
    task: TaskItem;
    depth: number;
}

function flattenTasks(tasks: TaskItem[], depth = 0): FlatTask[] {
    const out: FlatTask[] = [];
    for (const task of tasks) {
        out.push({ task, depth });
        if (task.subtasks && task.subtasks.length > 0) {
            out.push(...flattenTasks(task.subtasks, depth + 1));
        }
    }
    return out;
}

function findTaskRecursive(tasks: TaskItem[], id: string): TaskItem | undefined {
    for (const task of tasks) {
        if (task.id === id) return task;
        if (task.subtasks) {
            const found = findTaskRecursive(task.subtasks, id);
            if (found) return found;
        }
    }
    return undefined;
}

/**
 * Multi-step checklist displaying pending, running, succeeded, failed, and skipped tasks.
 */
export class TaskList extends BaseComponent {
    private tasks: TaskItem[] = [];
    private title?: string;
    private showBorder: boolean;
    private showElapsed: boolean;
    private showSummary: boolean;
    private spinnerStyle: SpinnerStyle;
    private interval: number;
    private interactive: boolean;
    private onTick?: () => void;
    private frameIndex = 0;
    private scrollOffset = 0;
    private timer: ReturnType<typeof setInterval> | null = null;
    private theme: ThemeManager;

    constructor(
        id: string,
        options: TaskListOptions = {},
        position: Position = { x: 0, y: 0 },
        size?: Size
    ) {
        const tasks = options.tasks ? options.tasks.map((t) => ({ ...t })) : [];
        const visibleCount = flattenTasks(tasks).length;
        const headerRows = options.title || options.showSummary ? 1 : 0;
        const borderRows = options.showBorder ? 2 : 0;
        const defaultSize: Size = {
            width: 60,
            height: Math.max(4, visibleCount + headerRows + borderRows)
        };
        super(id, position, size ?? defaultSize);
        this.tasks = tasks;
        this.title = options.title;
        this.showBorder = options.showBorder ?? false;
        this.showElapsed = options.showElapsed ?? true;
        this.showSummary = options.showSummary ?? true;
        this.spinnerStyle = options.spinnerStyle ?? 'dots';
        this.interval = Math.max(16, options.interval ?? 80);
        this.interactive = options.interactive ?? false;
        this.onTick = options.onTick;
        this.focusable = this.interactive;
        this.theme = ThemeManager.getInstance();
        if (options.autoAnimate) {
            this.start();
        }
    }

    addTask(task: TaskItem): void {
        this.tasks.push({ ...task, status: task.status ?? 'pending' });
        this.markDirty();
    }

    setTasks(tasks: TaskItem[]): void {
        this.tasks = tasks.map((t) => ({ ...t }));
        this.scrollOffset = 0;
        this.markDirty();
    }

    getTasks(): readonly TaskItem[] {
        return this.tasks;
    }

    getTask(id: string): TaskItem | undefined {
        return findTaskRecursive(this.tasks, id);
    }

    updateTask(id: string, patch: Partial<TaskItem>): boolean {
        const task = this.getTask(id);
        if (!task) return false;
        Object.assign(task, patch);
        this.markDirty();
        return true;
    }

    startTask(id: string, detail?: string): boolean {
        const patch: Partial<TaskItem> = {
            status: 'running',
            startedAt: Date.now(),
            finishedAt: undefined
        };
        if (detail !== undefined) patch.detail = detail;
        return this.updateTask(id, patch);
    }

    completeTask(id: string, detail?: string): boolean {
        const task = this.getTask(id);
        if (!task) return false;
        const patch: Partial<TaskItem> = {
            status: 'success',
            finishedAt: Date.now()
        };
        if (detail !== undefined) patch.detail = detail;
        Object.assign(task, patch);
        this.markDirty();
        return true;
    }

    failTask(id: string, detail?: string): boolean {
        const task = this.getTask(id);
        if (!task) return false;
        const patch: Partial<TaskItem> = {
            status: 'error',
            finishedAt: Date.now()
        };
        if (detail !== undefined) patch.detail = detail;
        Object.assign(task, patch);
        this.markDirty();
        return true;
    }

    skipTask(id: string, detail?: string): boolean {
        const patch: Partial<TaskItem> = {
            status: 'skipped',
            finishedAt: Date.now()
        };
        if (detail !== undefined) patch.detail = detail;
        return this.updateTask(id, patch);
    }

    tick(): void {
        const frames = this.getFrames();
        this.frameIndex = (this.frameIndex + 1) % frames.length;
        this.markDirty();
        this.onTick?.();
    }

    start(): void {
        if (!this.timer) {
            this.timer = setInterval(() => this.tick(), this.interval);
            if (typeof this.timer.unref === 'function') this.timer.unref();
        }
    }

    stop(): void {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    protected override onDestroy(): void {
        this.stop();
    }

    override handleInput(input: InputEvent): boolean {
        if (!this.interactive || input.type !== 'key' || input.ctrl || input.alt) return false;
        const flat = flattenTasks(this.tasks);
        const viewHeight = this.getViewportHeight();
        const maxScroll = Math.max(0, flat.length - viewHeight);

        switch (input.key) {
            case 'up':
            case 'k':
                if (this.scrollOffset > 0) this.scrollOffset--;
                this.markDirty();
                return true;
            case 'down':
            case 'j':
                if (this.scrollOffset < maxScroll) this.scrollOffset++;
                this.markDirty();
                return true;
            case 'pageup':
                this.scrollOffset = Math.max(0, this.scrollOffset - Math.max(1, viewHeight - 1));
                this.markDirty();
                return true;
            case 'pagedown':
                this.scrollOffset = Math.min(maxScroll, this.scrollOffset + Math.max(1, viewHeight - 1));
                this.markDirty();
                return true;
            case 'home':
                this.scrollOffset = 0;
                this.markDirty();
                return true;
            case 'end':
                this.scrollOffset = maxScroll;
                this.markDirty();
                return true;
            default:
                return false;
        }
    }

    private getViewportHeight(): number {
        const borderRows = this.showBorder ? 2 : 0;
        const headerRows = !this.showBorder && (this.title || this.showSummary) ? 1 : 0;
        return Math.max(0, this.size.height - borderRows - headerRows);
    }

    private getFrames(): string[] {
        if (!this.theme.isUnicodeSupported()) return SPINNER_FRAMES.line;
        return SPINNER_FRAMES[this.spinnerStyle] ?? SPINNER_FRAMES.dots;
    }

    private getStatusGlyph(status: TaskStatus): { glyph: string; colorKey: keyof ColorScheme } {
        const unicode = this.theme.isUnicodeSupported();
        switch (status) {
            case 'running': {
                const frames = this.getFrames();
                return { glyph: frames[this.frameIndex % frames.length], colorKey: 'primary' };
            }
            case 'success':
                return { glyph: unicode ? '✓' : '+', colorKey: 'success' };
            case 'error':
                return { glyph: unicode ? '✗' : 'x', colorKey: 'error' };
            case 'skipped':
                return { glyph: unicode ? '–' : '-', colorKey: 'muted' };
            default:
                return { glyph: unicode ? '○' : 'o', colorKey: 'muted' };
        }
    }

    private buildSummary(flat: FlatTask[]): string {
        const total = flat.length;
        const done = flat.filter((f) => {
            const s = f.task.status ?? 'pending';
            return s === 'success' || s === 'error' || s === 'skipped';
        }).length;
        return `${done}/${total} done`;
    }

    private renderTaskLine(entry: FlatTask, width: number): string {
        const { task, depth } = entry;
        const status = task.status ?? 'pending';
        const indent = '  '.repeat(depth);
        const { glyph, colorKey } = this.getStatusGlyph(status);
        const caps = this.theme.getColorCapabilities();
        const colors = this.theme.getCurrentTheme().colors;
        const styledGlyph = caps > 0
            ? AnsiUtils.setForegroundColor(colors[colorKey]) + glyph + AnsiUtils.reset()
            : glyph;

        let elapsed = '';
        if (this.showElapsed && task.startedAt !== undefined) {
            const end = task.finishedAt ?? Date.now();
            elapsed = formatElapsed(end - task.startedAt);
        }
        const elapsedWidth = elapsed ? AnsiUtils.visibleLength(elapsed) + 1 : 0;
        const leadWidth = indent.length + AnsiUtils.visibleLength(glyph) + 1;
        const available = Math.max(0, width - leadWidth - elapsedWidth);

        const titleText = AnsiUtils.truncate(task.title, available, '…');
        const remainingForDetail = Math.max(0, available - AnsiUtils.visibleLength(titleText) - 1);
        const detailText = task.detail && remainingForDetail >= 3
            ? ' ' + AnsiUtils.dim() + AnsiUtils.truncate(task.detail, remainingForDetail, '…') + AnsiUtils.reset()
            : '';

        const left = indent + styledGlyph + ' ' + titleText + detailText;
        if (!elapsed) return AnsiUtils.fit(left, width);
        const gap = Math.max(1, width - AnsiUtils.visibleLength(left) - AnsiUtils.visibleLength(elapsed));
        const styledElapsed = caps > 0 ? AnsiUtils.dim() + elapsed + AnsiUtils.reset() : elapsed;
        return AnsiUtils.fit(left + ' '.repeat(gap) + styledElapsed, width);
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const flat = flattenTasks(this.tasks);
        const summary = this.showSummary ? this.buildSummary(flat) : '';
        const viewHeight = this.getViewportHeight();
        const maxScroll = Math.max(0, flat.length - viewHeight);
        if (this.scrollOffset > maxScroll) this.scrollOffset = maxScroll;
        const visible = flat.slice(this.scrollOffset, this.scrollOffset + viewHeight);

        const borderRows = this.showBorder && width >= 4 && height >= 2;
        const innerWidth = borderRows ? width - 2 : width;
        const taskLines = visible.map((entry) => this.renderTaskLine(entry, innerWidth));

        const out: string[] = [];
        if (borderRows) {
            const chars = this.theme.isUnicodeSupported() ? BORDER_CHARS.rounded : this.theme.getBorderChars();
            const borderColor = this.state.focused ? 'focus' : 'border';
            const paint = (s: string) => this.theme.applyColor(s, borderColor);
            const headingParts = [this.title, summary].filter(Boolean).join(' · ');
            const heading = headingParts ? ` ${AnsiUtils.truncate(headingParts, Math.max(0, width - 4), '…')} ` : '';
            const dashCount = Math.max(0, width - 2 - AnsiUtils.visibleLength(heading));
            out.push(paint(chars.topLeft + heading + chars.horizontal.repeat(dashCount) + chars.topRight));
            for (let i = 0; i < Math.max(0, height - 2); i++) {
                const body = AnsiUtils.fit(taskLines[i] ?? '', innerWidth);
                out.push(paint(chars.vertical) + body + paint(chars.vertical));
            }
            out.push(paint(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));
        } else {
            if (this.title || this.showSummary) {
                const left = this.title ? AnsiUtils.bold() + this.title + AnsiUtils.reset() : '';
                if (summary) {
                    const gap = Math.max(1, width - AnsiUtils.visibleLength(left) - AnsiUtils.visibleLength(summary));
                    out.push(AnsiUtils.fit(left + ' '.repeat(gap) + AnsiUtils.dim() + summary + AnsiUtils.reset(), width));
                } else {
                    out.push(AnsiUtils.fit(left, width));
                }
            }
            out.push(...taskLines);
        }

        this.markClean();
        return fitFrame(out, width, height);
    }
}

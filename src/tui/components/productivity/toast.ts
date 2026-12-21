import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager, BORDER_CHARS, type ColorScheme } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs, wrapText } from '../../render-utils';

export enum ToastType {
    SUCCESS = 'success',
    ERROR = 'error',
    WARNING = 'warning',
    INFO = 'info',
    LOADING = 'loading'
}

export interface ToastMessage {
    id: string;
    type: ToastType;
    title?: string;
    message: string;
    duration?: number;
    persistent?: boolean;
    action?: {
        label: string;
        handler: () => void;
    };
    progress?: number;
    icon?: string;
}

export interface ToastConfig {
    maxToasts?: number;
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center';
    defaultDuration?: number;
    showIcons?: boolean;
    showProgress?: boolean;
    allowDismiss?: boolean;
    stackDirection?: 'vertical' | 'horizontal';
    animationDuration?: number;
}

export type ToastOptions = ToastConfig & { manager?: ToastManager };

export class ToastManager {
    private static instance: ToastManager;
    private toasts: ToastMessage[] = [];
    private config: Required<ToastConfig>;
    private toastComponents: Map<string, Toast> = new Map();
    private timers: Map<string, ReturnType<typeof setTimeout>> = new Map();

    public constructor(config: ToastConfig = {}) {
        this.config = {
            maxToasts: config.maxToasts ?? 5,
            position: config.position ?? 'top-right',
            defaultDuration: config.defaultDuration ?? 5000,
            showIcons: config.showIcons ?? true,
            showProgress: config.showProgress ?? true,
            allowDismiss: config.allowDismiss ?? true,
            stackDirection: config.stackDirection ?? 'vertical',
            animationDuration: config.animationDuration ?? 300
        };
    }

    static getInstance(): ToastManager {
        if (!ToastManager.instance) {
            ToastManager.instance = new ToastManager();
        }
        return ToastManager.instance;
    }

    show(message: Partial<ToastMessage>): string {
        const toast: ToastMessage = {
            id: message.id ?? `toast-${Date.now()}-${Math.random()}`,
            type: message.type ?? ToastType.INFO,
            title: message.title,
            message: message.message ?? '',
            duration: message.duration ?? this.config.defaultDuration,
            persistent: message.persistent ?? false,
            action: message.action,
            progress: message.progress,
            icon: message.icon
        };

        if (this.toasts.length >= this.config.maxToasts) {
            const removedToast = this.toasts.shift();
            if (removedToast) {
                this.removeToast(removedToast.id);
            }
        }

        this.toasts.push(toast);

        if (!toast.persistent && toast.duration && toast.duration > 0) {
            const timer = setTimeout(() => {
                this.removeToast(toast.id);
            }, toast.duration);
            this.timers.set(toast.id, timer);
        }

        this.notifyComponents();
        return toast.id;
    }

    success(message: string, title?: string): string {
        return this.show({
            type: ToastType.SUCCESS,
            title,
            message
        });
    }

    error(message: string, title?: string): string {
        return this.show({
            type: ToastType.ERROR,
            title,
            message
        });
    }

    warning(message: string, title?: string): string {
        return this.show({
            type: ToastType.WARNING,
            title,
            message
        });
    }

    info(message: string, title?: string): string {
        return this.show({
            type: ToastType.INFO,
            title,
            message
        });
    }

    loading(message: string, title?: string, progress?: number): string {
        return this.show({
            type: ToastType.LOADING,
            title,
            message,
            persistent: true,
            progress
        });
    }

    removeToast(toastId: string): void {
        const index = this.toasts.findIndex(toast => toast.id === toastId);
        if (index !== -1) {
            this.toasts.splice(index, 1);
        }

        const timer = this.timers.get(toastId);
        if (timer) {
            clearTimeout(timer);
            this.timers.delete(toastId);
        }

        this.notifyComponents();
    }

    updateProgress(toastId: string, progress: number): void {
        const toast = this.toasts.find(t => t.id === toastId);
        if (toast) {
            toast.progress = Math.max(0, Math.min(100, progress));
            this.notifyComponents();
        }
    }

    clearAll(): void {
        for (const timer of this.timers.values()) {
            clearTimeout(timer);
        }
        this.timers.clear();
        this.toasts = [];
        this.notifyComponents();
    }

    getToasts(): readonly ToastMessage[] {
        return [...this.toasts];
    }

    registerComponent(component: Toast): void {
        this.toastComponents.set(component.id, component);
    }

    unregisterComponent(component: Toast): void {
        this.toastComponents.delete(component.id);
    }

    private notifyComponents(): void {
        for (const component of this.toastComponents.values()) {
            component.update();
        }
    }

    configure(config: Partial<ToastConfig>): void {
        this.config = { ...this.config, ...config };
        this.notifyComponents();
    }

    getConfig(): Required<ToastConfig> {
        return { ...this.config };
    }
}

/** One laid-out toast: where it starts in the frame and the rows it draws. */
interface ToastBox {
    toast: ToastMessage;
    top: number;
    lines: string[];
    /** Row (relative to `top`) holding the action button, or -1. */
    actionRow: number;
    /** Whether the × dismiss button is drawn at column `width - 3` of row 1. */
    dismissible: boolean;
}

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const MAX_MESSAGE_LINES = 3;
/** Narrower than this, toasts are drawn as single lines without a box. */
const MIN_BOX_WIDTH = 12;

export class Toast extends BaseComponent {
    private manager: ToastManager;
    private currentToasts: readonly ToastMessage[] = [];
    private theme: ThemeManager;

    constructor(id: string, options?: ToastOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size);
    constructor(
        id: string,
        optionsOrPosition?: ToastOptions | Position,
        positionOrSize?: Position | Size,
        size?: Size
    ) {
        const resolved = resolveComponentArgs<ToastOptions>(
            optionsOrPosition,
            positionOrSize,
            size,
            { width: 40, height: 10 }
        );
        super(id, resolved.position, resolved.size);
        this.focusable = false;
        this.theme = ThemeManager.getInstance();
        const { manager: customManager, ...toastConfig } = resolved.options;
        this.manager = customManager ?? ToastManager.getInstance();
        if (Object.keys(toastConfig).length > 0) {
            this.manager.configure(toastConfig);
        }
        this.manager.registerComponent(this);
        this.update();
    }

    update(): void {
        this.currentToasts = this.manager.getToasts();
        this.markDirty();
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse' && input.mouse) {
            const x = input.mouse.x - this.position.x;
            const y = input.mouse.y - this.position.y;

            if (input.mouse.action === 'press') {
                const clickedToast = this.getToastAtPosition(x, y);
                if (clickedToast) {
                    this.handleToastClick(clickedToast, x, y);
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * The toast drawn at (x, y), in coordinates relative to this component.
     * Uses the same layout as `render()`.
     */
    private getToastAtPosition(x: number, y: number): ToastMessage | null {
        if (x < 0 || x >= this.size.width) return null;
        const box = this.layout().find(b => y >= b.top && y < b.top + b.lines.length);
        return box ? box.toast : null;
    }

    private handleToastClick(toast: ToastMessage, x: number, y: number): void {
        const box = this.layout().find(b => b.toast.id === toast.id);
        if (!box) return;
        const row = y - box.top;

        // The × sits on the first content row, two cells in from the right edge
        const dismissX = this.size.width - 3;
        if (box.dismissible && row >= 0 && row <= 1 && x >= dismissX && x < dismissX + 2) {
            this.manager.removeToast(toast.id);
            return;
        }

        if (toast.action && row === box.actionRow) {
            toast.action.handler();
            this.manager.removeToast(toast.id);
        }
    }

    render(): string {
        const { width, height } = this.size;
        const lines: string[] = Array.from({ length: Math.max(0, height) }, () => '');

        for (const box of this.layout()) {
            box.lines.forEach((line, i) => {
                const row = box.top + i;
                if (row >= 0 && row < lines.length) lines[row] = line;
            });
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    /**
     * Lay the toasts out in the frame. Toasts stack in the order they were
     * shown, one blank row apart; when they don't all fit, the oldest are
     * left out. `bottom-*` positions anchor the stack to the bottom edge.
     */
    private layout(): ToastBox[] {
        const { width, height } = this.size;
        if (width <= 0 || height <= 0) return [];

        const config = this.manager.getConfig();
        const boxes = this.currentToasts.map(toast => this.renderToast(toast, width));
        const gap = width >= MIN_BOX_WIDTH ? 1 : 0;
        const total = () => boxes.reduce((sum, b) => sum + b.lines.length, 0) + gap * Math.max(0, boxes.length - 1);

        while (boxes.length > 1 && total() > height) {
            boxes.shift();
        }
        // A single toast taller than the frame keeps its bottom border
        const only = boxes[0];
        if (boxes.length === 1 && only.lines.length > height && height >= 2) {
            only.lines = [...only.lines.slice(0, height - 1), only.lines[only.lines.length - 1]];
            if (only.actionRow >= height - 1) only.actionRow = -1;
        }

        let top = config.position.startsWith('bottom') ? Math.max(0, height - total()) : 0;
        for (const box of boxes) {
            box.top = top;
            top += box.lines.length + gap;
        }
        return boxes;
    }

    private renderToast(toast: ToastMessage, width: number): ToastBox {
        const config = this.manager.getConfig();
        const accent = this.getToastColor(toast.type);
        const icon = this.getIcon(toast);
        const styledIcon = icon ? this.theme.applyColor(icon, accent) : '';

        if (width < MIN_BOX_WIDTH) {
            const text = toast.title ? `${toast.title}: ${toast.message}` : toast.message;
            const line = (styledIcon ? styledIcon + ' ' : '') +
                this.theme.applyColor(AnsiUtils.truncate(text, Math.max(0, width - (icon ? AnsiUtils.visibleLength(icon) + 1 : 0)), '…'), 'textPrimary');
            return { toast, top: 0, lines: [line], actionRow: -1, dismissible: false };
        }

        const chars = this.theme.isUnicodeSupported() ? BORDER_CHARS.rounded : this.theme.getBorderChars();
        const border = (text: string) => this.theme.applyColor(text, accent);
        const inner = width - 4;                                  // between "│ " and " │"
        const iconCell = icon ? AnsiUtils.visibleLength(icon) + 1 : 0;
        const textWidth = Math.max(1, inner - iconCell);
        const dismissible = config.allowDismiss;
        const dismissCell = dismissible ? 2 : 0;
        const row = (content: string) => border(chars.vertical) + ' ' + AnsiUtils.fit(content, inner) + ' ' + border(chars.vertical);

        // Text rows: the title (bold) then the message, or the message alone
        const text: string[] = [];
        if (toast.title) {
            text.push(AnsiUtils.bold() + this.theme.applyColor(
                AnsiUtils.truncate(toast.title, Math.max(1, textWidth - dismissCell), '…'), 'textPrimary'));
        }
        if (toast.message) {
            const wrapWidth = Math.max(1, textWidth - (toast.title ? 0 : dismissCell));
            let wrapped = wrapText(toast.message, wrapWidth);
            if (wrapped.length > MAX_MESSAGE_LINES) {
                wrapped = wrapped.slice(0, MAX_MESSAGE_LINES);
                const last = wrapped[MAX_MESSAGE_LINES - 1];
                wrapped[MAX_MESSAGE_LINES - 1] = AnsiUtils.truncate(last + ' …', wrapWidth, '…');
            }
            const color: keyof ColorScheme = toast.title ? 'textSecondary' : 'textPrimary';
            text.push(...wrapped.map(line => this.theme.applyColor(line, color)));
        }
        if (text.length === 0) text.push('');

        const lines: string[] = [];
        lines.push(border(chars.topLeft + chars.horizontal.repeat(width - 2) + chars.topRight));

        text.forEach((line, i) => {
            const lead = i === 0 ? (styledIcon ? styledIcon + ' ' : '') : ' '.repeat(iconCell);
            if (i === 0 && dismissible) {
                const body = AnsiUtils.fit(line, textWidth - dismissCell);
                lines.push(row(lead + body + ' ' + this.theme.applyColor('×', 'textSecondary')));
            } else {
                lines.push(row(lead + line));
            }
        });

        if (config.showProgress && toast.progress !== undefined) {
            const progress = Math.max(0, Math.min(100, toast.progress));
            const label = `${Math.round(progress)}%`.padStart(4);
            const barWidth = Math.max(1, textWidth - label.length - 1);
            const filled = Math.round((progress / 100) * barWidth);
            lines.push(row(' '.repeat(iconCell) +
                this.theme.applyColor('█'.repeat(filled), accent) +
                this.theme.applyColor('░'.repeat(barWidth - filled), 'muted') + ' ' +
                this.theme.applyColor(label, 'textSecondary')));
        }

        let actionRow = -1;
        if (toast.action) {
            const label = AnsiUtils.truncate(`[ ${toast.action.label} ]`, inner, '…');
            actionRow = lines.length;
            lines.push(row(' '.repeat(Math.max(0, inner - AnsiUtils.visibleLength(label))) +
                AnsiUtils.bold() + this.theme.applyColor(label, 'primary')));
        }

        lines.push(border(chars.bottomLeft + chars.horizontal.repeat(width - 2) + chars.bottomRight));
        return { toast, top: 0, lines, actionRow, dismissible };
    }

    private getIcon(toast: ToastMessage): string {
        if (toast.icon) return toast.icon;
        if (!this.manager.getConfig().showIcons) return '';
        return this.getDefaultIcon(toast.type);
    }

    private getToastColor(type: ToastType): keyof ColorScheme {
        switch (type) {
            case ToastType.SUCCESS: return 'success';
            case ToastType.ERROR: return 'error';
            case ToastType.WARNING: return 'warning';
            case ToastType.INFO: return 'info';
            case ToastType.LOADING: return 'primary';
            default: return 'primary';
        }
    }

    private getDefaultIcon(type: ToastType): string {
        switch (type) {
            case ToastType.SUCCESS: return '✓';
            case ToastType.ERROR: return '✗';
            case ToastType.WARNING: return '⚠';
            case ToastType.INFO: return 'ℹ';
            // Braille spinner, one cell wide everywhere; the frame follows the clock,
            // so it animates when the TUI re-renders (e.g. with `refreshInterval`)
            case ToastType.LOADING: return SPINNER_FRAMES[Math.floor(Date.now() / 80) % SPINNER_FRAMES.length];
            default: return '•';
        }
    }

    destroy(): void {
        this.manager.unregisterComponent(this);
        super.destroy();
    }
}

import { Window, overlayLines, type WindowOptions } from './window';
import type { Position, Size, InputEvent } from './types';
import { AnsiUtils } from './ansi-utils';
import { getMouseEvent } from './input-manager';

/**
 * Modal options
 */
export interface ModalOptions extends Omit<WindowOptions, 'draggable' | 'movable' | 'resizable' | 'minimizable' | 'maximizable'> {
    /** Draw a shaded overlay over the rest of the screen. Default `true`. */
    overlay?: boolean;
    /** Overlay density from 0 (none) to 1 (dense). Default `0.5`. */
    overlayOpacity?: number;
    /** Close the modal when Escape is pressed. Default `true`. */
    escapeToClose?: boolean;
    /** Close the modal when the user clicks outside it. Default `false`. */
    clickOutsideToClose?: boolean;
    onShow?: () => void;
    onHide?: () => void;
}

/**
 * Anything a modal can be centered in: the screen, or a window manager.
 */
export interface ModalContainer {
    getSize(): Size;
    setSize(size: Size): void;
}

/**
 * Default container representing the terminal screen.
 */
class ScreenContainer implements ModalContainer {
    constructor(private size: Size, private onChange: () => void) {}

    getSize(): Size {
        return { ...this.size };
    }

    setSize(size: Size): void {
        this.size = { ...size };
        this.onChange();
    }
}

const DEFAULT_MODAL_SIZE: Size = { width: 40, height: 10 };
const DEFAULT_SCREEN_SIZE: Size = { width: 80, height: 24 };

/**
 * Modal component - a centered window that blocks interaction with the
 * content underneath. Hidden until `show()` is called.
 *
 * When the overlay is enabled, `render()` returns a full-screen frame (the
 * overlay with the window drawn on top); draw it at `getRenderPosition()`.
 */
export class Modal extends Window {
    protected modalOptions: ModalOptions;
    private shown: boolean;
    private parentContainer: ModalContainer;

    /**
     * @param id unique component id
     * @param options modal options
     * @param size modal size (defaults to 40x10)
     */
    constructor(
        id: string,
        options: ModalOptions = {},
        size?: Size
    ) {
        const windowOptions: WindowOptions = {
            ...options,
            modal: true,
            draggable: false,
            resizable: false,
            minimizable: false,
            maximizable: false,
            alwaysOnTop: true
        };

        const modalSize = size ? { ...size } : { ...DEFAULT_MODAL_SIZE };
        super(id, windowOptions, modalSize, Modal.centerIn(modalSize, DEFAULT_SCREEN_SIZE));

        this.modalOptions = {
            overlay: true,
            overlayOpacity: 0.5,
            escapeToClose: true,
            clickOutsideToClose: false,
            ...options
        };

        this.shown = false;
        this.visible = false;
        this.parentContainer = new ScreenContainer(DEFAULT_SCREEN_SIZE, () => this.center());
    }

    private static centerIn(size: Size, container: Size): Position {
        return {
            x: Math.max(0, Math.floor((container.width - size.width) / 2)),
            y: Math.max(0, Math.floor((container.height - size.height) / 2))
        };
    }

    /**
     * The container the modal is centered in (the screen by default).
     */
    getParent(): ModalContainer | null {
        return this.parentContainer;
    }

    /**
     * Center the modal in a different container, such as a window manager.
     */
    setParent(container: ModalContainer): void {
        this.parentContainer = container;
        this.center();
    }

    /**
     * Update the screen size used for centering and the overlay.
     */
    updateScreenSize(screenSize: Size): void {
        this.parentContainer.setSize(screenSize);
        this.center();
    }

    /**
     * Center the modal in its container.
     */
    center(): void {
        this.setPosition(Modal.centerIn(this.size, this.parentContainer.getSize()));
    }

    /**
     * Alias of `center()`.
     */
    centerModal(): void {
        this.center();
    }

    /**
     * Show the modal: center it, focus it and call `onShow`.
     */
    show(): void {
        if (this.shown) return;
        this.shown = true;
        if (this.windowState === 'closed') this.windowState = 'normal';
        this.setVisible(true);
        this.center();
        this.focus();
        this.modalOptions.onShow?.();
    }

    /**
     * Hide the modal and call `onHide`.
     */
    hide(): void {
        if (!this.shown) return;
        this.shown = false;
        this.setVisible(false);
        this.blur();
        this.modalOptions.onHide?.();
    }

    /**
     * Whether the modal is currently shown.
     */
    isShown(): boolean {
        return this.shown;
    }

    /**
     * Alias of `isShown()`.
     */
    isModalShown(): boolean {
        return this.shown;
    }

    /**
     * Close the modal (only if closable): hides it and sets the state to `closed`.
     */
    close(): void {
        if (!this.windowOptions.closable || this.windowState === 'closed') return;
        this.hide();
        this.windowState = 'closed';
        this.windowOptions.onClose?.();
    }

    /**
     * Where `render()` output should be drawn: the screen origin when the
     * overlay is drawn, otherwise the modal's own position.
     */
    getRenderPosition(): Position {
        return this.modalOptions.overlay ? { x: 0, y: 0 } : { ...this.position };
    }

    /**
     * Handle input. While shown, the modal consumes every event so nothing
     * underneath reacts.
     */
    handleInput(input: InputEvent): boolean {
        if (!this.shown) return false;

        if (input.type === 'key' && input.key === 'escape' && this.modalOptions.escapeToClose) {
            this.hide();
            return true;
        }

        const mouse = getMouseEvent(input);
        if (mouse && mouse.action === 'press' && !this.containsPoint(mouse.x, mouse.y)) {
            if (this.modalOptions.clickOutsideToClose) {
                this.hide();
            }
            return true;
        }

        super.handleInput(input);
        return true;
    }

    /**
     * Render the modal, on top of the overlay when enabled.
     */
    render(): string {
        if (!this.shown || !this.visible) {
            return '';
        }

        const windowRender = super.render();
        if (!this.modalOptions.overlay) {
            return windowRender;
        }

        const screen = this.parentContainer.getSize();
        const overlay = this.renderOverlay(screen);
        return overlayLines(overlay, windowRender.split('\n'), this.position.x, this.position.y, screen.width).join('\n');
    }

    /**
     * Overlay shading character for the configured opacity.
     */
    private overlayChar(): string {
        const opacity = this.modalOptions.overlayOpacity ?? 0.5;
        if (opacity <= 0) return ' ';
        if (opacity < 0.6) return '░';
        if (opacity < 0.75) return '▒';
        return '▓';
    }

    /**
     * Render the overlay background as lines.
     */
    private renderOverlay(screen: Size): string[] {
        const theme = this.themeManager.getCurrentTheme();
        const char = this.overlayChar();
        const line = AnsiUtils.dim() + AnsiUtils.setForegroundColor(theme.colors.shadow) +
            char.repeat(screen.width) + AnsiUtils.reset();
        return Array.from({ length: screen.height }, () => line);
    }

    /**
     * Draw the modal window (without overlay) onto existing screen lines.
     */
    renderAtPosition(baseCanvas: string[]): string[] {
        if (!this.shown || !this.visible) {
            return baseCanvas;
        }
        return overlayLines(baseCanvas, super.render().split('\n'), this.position.x, this.position.y);
    }

    /** Modals cannot be minimized. */
    minimize(): void {
        return;
    }

    /** Modals cannot be maximized. */
    maximize(): void {
        return;
    }

    /** Modals are always in the normal state. */
    restore(): void {
        return;
    }
}

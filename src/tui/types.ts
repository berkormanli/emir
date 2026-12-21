// Core TUI types and interfaces

/**
 * A point in terminal cell coordinates (0-based unless stated otherwise).
 */
export interface Position {
    x: number;
    y: number;
}

/**
 * A size in terminal cells.
 */
export interface Size {
    width: number;
    height: number;
}

/**
 * Current terminal dimensions in columns (`width`) and rows (`height`).
 */
export interface TerminalSize {
    width: number;
    height: number;
}

/**
 * Tracks which terminal modes the TUI has changed, so they can be restored.
 */
export interface TerminalState {
    rawMode: boolean;
    cursorVisible: boolean;
    alternateScreen: boolean;
    /** Whether mouse reporting has been enabled. Optional for backwards compatibility. */
    mouseEnabled?: boolean;
    /** Whether bracketed paste mode has been enabled. Optional for backwards compatibility. */
    bracketedPaste?: boolean;
}

/**
 * Features the current terminal supports.
 */
export interface TerminalCapabilities {
    /** Number of colors: 0, 16, 256, or 16777216 (24-bit). */
    colors: number;
    /** Whether Unicode box-drawing and block characters render correctly. */
    unicode: boolean;
    /** Whether the terminal reports mouse events. */
    mouse: boolean;
    /** Whether the alternate screen buffer is available. */
    alternateScreen: boolean;
}

/**
 * Result of validating a component or form field.
 */
export interface ValidationState {
    valid: boolean;
    errors: string[];
    warnings: string[];
}

/**
 * Mutable state shared by all components.
 */
export interface ComponentState {
    focused: boolean;
    dirty: boolean;
    data: any;
    validation: ValidationState;
}

/**
 * Mouse buttons reported by the terminal.
 * `wheel-up` / `wheel-down` are reported with the `scroll` action.
 */
export type MouseButton = 'left' | 'right' | 'middle' | 'none' | 'wheel-up' | 'wheel-down';

/**
 * Mouse actions. `drag` is a move while a button is held.
 */
export type MouseAction = 'press' | 'release' | 'move' | 'drag' | 'scroll';

/**
 * A normalized mouse event in 0-based terminal cell coordinates.
 */
export interface MouseEvent {
    x: number;
    y: number;
    button: MouseButton;
    action: MouseAction;
    ctrl?: boolean;
    alt?: boolean;
    shift?: boolean;
}

/**
 * A keyboard or mouse input event.
 *
 * Keyboard events set `key` (e.g. `'a'`, `'enter'`, `'up'`, `'f1'`) plus the
 * modifier flags. Mouse events set `mouse`.
 *
 * For convenience, components also accept the shorthand mouse fields
 * (`position`, `x`, `y`, `button`, `action`) when constructing events by hand.
 * Use `getMouseEvent()` from the input manager module to read either form.
 */
export interface InputEvent {
    type: 'key' | 'mouse' | 'paste';
    key?: string;
    /** Pasted text when `type === 'paste'`. */
    text?: string;
    ctrl?: boolean;
    alt?: boolean;
    shift?: boolean;
    mouse?: MouseEvent;

    /** Shorthand: mouse position. */
    position?: Position;
    /** Shorthand: mouse x coordinate. */
    x?: number;
    /** Shorthand: mouse y coordinate. */
    y?: number;
    /** Shorthand: mouse button, as a name or a number (0 = left, 1 = middle, 2 = right). */
    button?: MouseButton | number;
    /** Shorthand: mouse action. */
    action?: MouseAction;
}

/**
 * The contract every TUI component implements.
 */
export interface Component {
    id: string;
    position: Position;
    size: Size;
    visible: boolean;
    state?: ComponentState;

    /** Render the component to a string; lines are separated by `\n`. */
    render(): string;
    /** Handle an input event. Return `true` if the event was consumed. */
    handleInput(input: InputEvent): boolean;
    focus(): void;
    blur(): void;
    update(data?: any): void;
    destroy?(): void;
}

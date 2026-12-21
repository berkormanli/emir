import type { InputEvent, MouseEvent, MouseButton, MouseAction } from './types';

/**
 * Type for input event listeners.
 * Return `true` to mark the event as handled and stop propagation.
 */
export type InputListener = (event: InputEvent) => boolean | void;

/**
 * Exact key sequences for special keys.
 */
const KEY_SEQUENCES: Record<string, string> = {
    '\r': 'enter',
    '\n': 'enter',
    '\t': 'tab',
    '\x7f': 'backspace',
    '\x08': 'backspace',
    '\x1b': 'escape',
    ' ': 'space',

    // Arrow keys
    '\x1b[A': 'up',
    '\x1b[B': 'down',
    '\x1b[C': 'right',
    '\x1b[D': 'left',

    // Arrow keys (application cursor mode)
    '\x1bOA': 'up',
    '\x1bOB': 'down',
    '\x1bOC': 'right',
    '\x1bOD': 'left',

    // Function keys
    '\x1bOP': 'f1',
    '\x1bOQ': 'f2',
    '\x1bOR': 'f3',
    '\x1bOS': 'f4',
    '\x1b[11~': 'f1',
    '\x1b[12~': 'f2',
    '\x1b[13~': 'f3',
    '\x1b[14~': 'f4',
    '\x1b[15~': 'f5',
    '\x1b[17~': 'f6',
    '\x1b[18~': 'f7',
    '\x1b[19~': 'f8',
    '\x1b[20~': 'f9',
    '\x1b[21~': 'f10',
    '\x1b[23~': 'f11',
    '\x1b[24~': 'f12',

    // Home/End keys
    '\x1b[H': 'home',
    '\x1b[F': 'end',
    '\x1b[1~': 'home',
    '\x1b[4~': 'end',
    '\x1b[7~': 'home',
    '\x1b[8~': 'end',
    '\x1bOH': 'home',
    '\x1bOF': 'end',

    // Page Up/Down
    '\x1b[5~': 'pageup',
    '\x1b[6~': 'pagedown',

    // Insert/Delete
    '\x1b[2~': 'insert',
    '\x1b[3~': 'delete',
};

/**
 * Final byte of a CSI sequence → key name (used with modifier parameters,
 * e.g. `\x1b[1;5A` is Ctrl+Up).
 */
const CSI_LETTER_KEYS: Record<string, string> = {
    A: 'up', B: 'down', C: 'right', D: 'left',
    H: 'home', F: 'end',
    P: 'f1', Q: 'f2', R: 'f3', S: 'f4',
};

/**
 * Numeric CSI `~` sequences → key name (e.g. `\x1b[3;5~` is Ctrl+Delete).
 */
const CSI_TILDE_KEYS: Record<string, string> = {
    '1': 'home', '2': 'insert', '3': 'delete', '4': 'end',
    '5': 'pageup', '6': 'pagedown', '7': 'home', '8': 'end',
    '11': 'f1', '12': 'f2', '13': 'f3', '14': 'f4',
    '15': 'f5', '17': 'f6', '18': 'f7', '19': 'f8',
    '20': 'f9', '21': 'f10', '23': 'f11', '24': 'f12',
};

/**
 * Control characters → the letter pressed with Ctrl.
 * Tab (\x09), LF (\x0a), CR (\x0d) and backspace (\x08) are matched as
 * special keys first and never reach this table.
 */
const CTRL_KEY_MAP: Record<string, string> = {
    '\x01': 'a', '\x02': 'b', '\x03': 'c', '\x04': 'd', '\x05': 'e',
    '\x06': 'f', '\x07': 'g', '\x08': 'h', '\x09': 'i', '\x0a': 'j',
    '\x0b': 'k', '\x0c': 'l', '\x0d': 'm', '\x0e': 'n', '\x0f': 'o',
    '\x10': 'p', '\x11': 'q', '\x12': 'r', '\x13': 's', '\x14': 't',
    '\x15': 'u', '\x16': 'v', '\x17': 'w', '\x18': 'x', '\x19': 'y',
    '\x1a': 'z', '\x1c': '\\', '\x1d': ']', '\x1e': '^', '\x1f': '_',
};

/** Longest input kept while waiting for the rest of an escape sequence. */
const MAX_PENDING_LENGTH = 32;
/** Longest incomplete bracketed paste held while waiting for ESC[201~. */
const MAX_PASTE_BUFFER_LENGTH = 1024 * 1024;
const PASTE_START = '\x1b[200~';
const PASTE_END = '\x1b[201~';

function keyEvent(key: string, ctrl = false, alt = false, shift = false): InputEvent {
    return { type: 'key', key, ctrl, alt, shift };
}

/**
 * Decode the CSI modifier parameter (1 + bitmask of shift=1, alt=2, ctrl=4).
 */
function decodeModifier(param: number): { shift: boolean; alt: boolean; ctrl: boolean } {
    const mask = Math.max(0, param - 1);
    return {
        shift: (mask & 1) !== 0,
        alt: (mask & 2) !== 0 || (mask & 8) !== 0,
        ctrl: (mask & 4) !== 0,
    };
}

/**
 * Decode an xterm mouse button code into a normalized mouse event.
 */
function decodeMouse(code: number, x: number, y: number, released: boolean): MouseEvent {
    const shift = (code & 4) !== 0;
    const alt = (code & 8) !== 0;
    const ctrl = (code & 16) !== 0;
    const motion = (code & 32) !== 0;
    const wheel = (code & 64) !== 0;
    const low = code & 3;

    let button: MouseButton;
    let action: MouseAction;

    if (wheel) {
        button = low === 0 ? 'wheel-up' : 'wheel-down';
        action = 'scroll';
    } else {
        button = low === 0 ? 'left' : low === 1 ? 'middle' : low === 2 ? 'right' : 'none';
        if (motion) {
            action = button === 'none' ? 'move' : 'drag';
        } else if (released || low === 3) {
            action = 'release';
        } else {
            action = 'press';
        }
    }

    const event: MouseEvent = { x, y, button, action };
    if (shift) event.shift = true;
    if (alt) event.alt = true;
    if (ctrl) event.ctrl = true;
    return event;
}

/**
 * Result of tokenizing an input buffer.
 */
export interface ParseResult {
    events: InputEvent[];
    /** Trailing bytes that may be the start of an incomplete sequence. */
    rest: string;
}

/**
 * Split raw terminal input into input events. Several keys can arrive in one
 * chunk (fast typing, pastes), and escape sequences may be split across
 * chunks; incomplete trailing sequences are returned in `rest`.
 */
export function parseInputSequence(input: string): ParseResult {
    const events: InputEvent[] = [];
    let i = 0;

    while (i < input.length) {
        const ch = input[i];

        if (ch === '\x1b') {
            const remaining = input.slice(i);

            // Lone escape at the end of the chunk is the Escape key
            if (remaining.length === 1) {
                events.push(keyEvent('escape'));
                i += 1;
                continue;
            }

            const next = remaining[1];

            // CSI sequences: ESC [
            if (next === '[') {
                // X10 mouse: ESC [ M <button> <x> <y>
                if (remaining[2] === 'M') {
                    if (remaining.length < 6) {
                        return { events, rest: remaining };
                    }
                    const code = remaining.charCodeAt(3) - 32;
                    const x = remaining.charCodeAt(4) - 33;
                    const y = remaining.charCodeAt(5) - 33;
                    events.push({ type: 'mouse', mouse: decodeMouse(code, x, y, false) });
                    i += 6;
                    continue;
                }

                // Generic CSI: parameters (0x30-0x3f), intermediates (0x20-0x2f), final (0x40-0x7e)
                let j = 2;
                while (j < remaining.length && remaining.charCodeAt(j) >= 0x30 && remaining.charCodeAt(j) <= 0x3f) j++;
                while (j < remaining.length && remaining.charCodeAt(j) >= 0x20 && remaining.charCodeAt(j) <= 0x2f) j++;
                if (j >= remaining.length) {
                    return { events, rest: remaining };
                }
                const sequence = remaining.slice(0, j + 1);
                const params = remaining.slice(2, j);
                const final = remaining[j];
                i += sequence.length;

                // SGR mouse: ESC [ < b ; x ; y (M|m)
                if (params.startsWith('<') && (final === 'M' || final === 'm')) {
                    const [code, x, y] = params.slice(1).split(';').map(n => parseInt(n, 10));
                    if (!isNaN(code) && !isNaN(x) && !isNaN(y)) {
                        events.push({ type: 'mouse', mouse: decodeMouse(code, x - 1, y - 1, final === 'm') });
                    }
                    continue;
                }

                // Exact matches first
                if (KEY_SEQUENCES[sequence]) {
                    events.push(keyEvent(KEY_SEQUENCES[sequence]));
                    continue;
                }

                // Shift+Tab
                if (final === 'Z') {
                    events.push(keyEvent('tab', false, false, true));
                    continue;
                }

                // Bracketed paste: ESC [ 200 ~ <text> ESC [ 201 ~
                if (final === '~' && params === '200') {
                    const endIndex = input.indexOf(PASTE_END, i);
                    if (endIndex === -1) {
                        // Wait for the closing marker across chunks
                        return { events, rest: remaining };
                    }
                    const text = input.slice(i, endIndex);
                    events.push({ type: 'paste', text });
                    i = endIndex + PASTE_END.length;
                    continue;
                }
                // Ignore stray closing paste marker
                if (final === '~' && params === '201') {
                    continue;
                }

                // Modified keys: ESC [ 1 ; <mod> <letter>  or  ESC [ <n> ; <mod> ~
                const parts = params.split(';');
                const modParam = parts.length > 1 ? parseInt(parts[1], 10) : 1;
                const mods = decodeModifier(isNaN(modParam) ? 1 : modParam);
                if (final === '~' && CSI_TILDE_KEYS[parts[0]]) {
                    events.push(keyEvent(CSI_TILDE_KEYS[parts[0]], mods.ctrl, mods.alt, mods.shift));
                    continue;
                }
                if (CSI_LETTER_KEYS[final]) {
                    events.push(keyEvent(CSI_LETTER_KEYS[final], mods.ctrl, mods.alt, mods.shift));
                    continue;
                }

                // Focus in/out reports
                if (final === 'I' && params === '') {
                    events.push(keyEvent('focusin'));
                    continue;
                }
                if (final === 'O' && params === '') {
                    events.push(keyEvent('focusout'));
                    continue;
                }

                // Unknown CSI sequence: ignore it rather than emitting garbage keys
                continue;
            }

            // SS3 sequences: ESC O <char>
            if (next === 'O') {
                if (remaining.length < 3) {
                    return { events, rest: remaining };
                }
                const sequence = remaining.slice(0, 3);
                i += 3;
                if (KEY_SEQUENCES[sequence]) {
                    events.push(keyEvent(KEY_SEQUENCES[sequence]));
                }
                continue;
            }

            // Double escape: treat the first as Escape
            if (next === '\x1b') {
                events.push(keyEvent('escape'));
                i += 1;
                continue;
            }

            // Alt + key
            const altChar = next;
            if (KEY_SEQUENCES[altChar] && altChar !== ' ') {
                events.push(keyEvent(KEY_SEQUENCES[altChar], false, true, false));
            } else if (CTRL_KEY_MAP[altChar]) {
                events.push(keyEvent(CTRL_KEY_MAP[altChar], true, true, false));
            } else {
                const isUpper = altChar !== altChar.toLowerCase();
                events.push(keyEvent(altChar.toLowerCase(), false, true, isUpper));
            }
            i += 2;
            continue;
        }

        // Special single-character keys (enter, tab, backspace, space)
        if (KEY_SEQUENCES[ch]) {
            events.push(keyEvent(KEY_SEQUENCES[ch]));
            i += 1;
            continue;
        }

        // Ctrl+Space
        if (ch === '\x00') {
            events.push(keyEvent('space', true));
            i += 1;
            continue;
        }

        // Ctrl + letter
        if (CTRL_KEY_MAP[ch]) {
            events.push(keyEvent(CTRL_KEY_MAP[ch], true));
            i += 1;
            continue;
        }

        // Regular printable character (may be a surrogate pair)
        const codePoint = input.codePointAt(i)!;
        const char = String.fromCodePoint(codePoint);
        const isUpper = char !== char.toLowerCase() && char === char.toUpperCase();
        events.push(keyEvent(char, false, false, isUpper));
        i += char.length;
    }

    return { events, rest: '' };
}

/**
 * Read the mouse information from an input event, accepting both the
 * canonical `event.mouse` form and the shorthand fields
 * (`position` / `x` / `y`, `button`, `action`).
 *
 * Returns `null` for non-mouse events.
 */
export function getMouseEvent(event: InputEvent): MouseEvent | null {
    if (event.type !== 'mouse') return null;
    if (event.mouse) return event.mouse;

    const x = event.position?.x ?? event.x;
    const y = event.position?.y ?? event.y;
    if (x === undefined || y === undefined) return null;

    let button: MouseButton = 'none';
    if (typeof event.button === 'number') {
        button = event.button === 0 ? 'left' : event.button === 1 ? 'middle' : event.button === 2 ? 'right' : 'none';
    } else if (event.button) {
        button = event.button;
    }

    let action: MouseAction;
    if (event.action) {
        action = event.action;
    } else if (button === 'wheel-up' || button === 'wheel-down') {
        action = 'scroll';
    } else {
        action = button === 'none' ? 'move' : 'press';
    }

    const result: MouseEvent = { x, y, button, action };
    if (event.ctrl) result.ctrl = true;
    if (event.alt) result.alt = true;
    if (event.shift) result.shift = true;
    return result;
}

/**
 * Normalize a key combination such as `"Ctrl+Shift+Up"` to the canonical
 * form `"ctrl+shift+up"` (modifiers in the order ctrl, alt, shift).
 */
export function normalizeKeyCombo(combo: string): string {
    const parts = combo.toLowerCase().split('+').map(p => p.trim()).filter(Boolean);
    // A trailing '+' means the plus key itself
    if (combo.endsWith('++') || combo === '+') parts.push('+');

    const aliases: Record<string, string> = {
        control: 'ctrl', cmd: 'ctrl', meta: 'alt', option: 'alt', opt: 'alt',
        esc: 'escape', return: 'enter', del: 'delete', ins: 'insert',
        pgup: 'pageup', pgdn: 'pagedown', 'page-up': 'pageup', 'page-down': 'pagedown',
        arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
    };

    const mods = new Set<string>();
    let key = '';
    for (const raw of parts) {
        const part = aliases[raw] ?? raw;
        if (part === 'ctrl' || part === 'alt' || part === 'shift') {
            mods.add(part);
        } else {
            key = part;
        }
    }

    const ordered = ['ctrl', 'alt', 'shift'].filter(m => mods.has(m));
    return [...ordered, key].join('+');
}

/**
 * Canonical key-combo string for a key event, e.g. `"ctrl+c"` or `"shift+tab"`.
 * Uppercase letters are reported as the letter alone (`"A"` stays `"a"` with
 * shift only when another modifier is present) so that `"a"` and `"A"` can be
 * bound separately.
 */
export function eventToKeyCombo(event: InputEvent): string | null {
    if (event.type !== 'key' || !event.key) return null;
    const isLetter = event.key.length === 1 && event.key.toLowerCase() !== event.key.toUpperCase();
    const mods: string[] = [];
    if (event.ctrl) mods.push('ctrl');
    if (event.alt) mods.push('alt');
    // Shift on a plain printable character is already part of the character
    if (event.shift && !(event.key.length === 1 && !event.ctrl && !event.alt)) mods.push('shift');
    const key = isLetter && mods.length > 0 ? event.key.toLowerCase() : event.key;
    return [...mods, key].join('+');
}

/**
 * A target that receives input events which no listener handled — usually a
 * `FocusManager` routing them to the focused component.
 */
export interface InputTarget {
    handleInput(event: InputEvent): boolean;
}

/**
 * Captures terminal input, parses it into `InputEvent`s and routes them.
 *
 * Dispatch order for each event:
 * 1. global listeners
 * 2. shortcut handlers (`addShortcut('ctrl+s', ...)`)
 * 3. key-specific listeners (`addListener('enter', ...)`) or mouse listeners
 * 4. the input target (for example the focused component)
 *
 * Propagation stops as soon as a handler returns `true`.
 */
export class InputManager {
    private listeners: Map<string, InputListener[]>;
    private globalListeners: InputListener[];
    private mouseListeners: InputListener[];
    private shortcuts: Map<string, InputListener[]>;
    private target?: InputTarget;
    private eventHandler?: (event: InputEvent) => void;
    private listening: boolean;
    private inputBuffer: string;
    private inputHandler?: (data: Buffer | string) => void;
    private resizeHandler?: () => void;

    constructor() {
        this.listeners = new Map();
        this.globalListeners = [];
        this.mouseListeners = [];
        this.shortcuts = new Map();
        this.listening = false;
        this.inputBuffer = '';
    }

    /**
     * Start listening for stdin data and terminal resize events.
     */
    startListening(): void {
        if (this.listening) {
            return;
        }

        this.listening = true;
        this.inputBuffer = '';

        this.inputHandler = (data: Buffer | string) => {
            if (!this.listening) return;
            this.processInput(data);
        };

        this.resizeHandler = () => {
            if (!this.listening) return;
            this.processResize();
        };

        process.stdin.on('data', this.inputHandler);
        process.stdout.on('resize', this.resizeHandler);
    }

    /**
     * Stop listening and detach from stdin/stdout.
     */
    stopListening(): void {
        if (!this.listening) {
            return;
        }

        this.listening = false;

        if (this.inputHandler) {
            (process.stdin as any).removeListener?.('data', this.inputHandler);
        }
        if (this.resizeHandler) {
            (process.stdout as any).removeListener?.('resize', this.resizeHandler);
        }

        this.inputHandler = undefined;
        this.resizeHandler = undefined;
        this.inputBuffer = '';
    }

    /**
     * Add a listener for a specific key name (e.g. `'enter'`, `'a'`, `'f1'`).
     */
    addListener(key: string, listener: InputListener): void {
        if (!this.listeners.has(key)) {
            this.listeners.set(key, []);
        }
        this.listeners.get(key)!.push(listener);
    }

    /**
     * Add a listener that receives every input event first.
     */
    addGlobalListener(listener: InputListener): void {
        this.globalListeners.push(listener);
    }

    /**
     * Add a listener for mouse events.
     */
    addMouseListener(listener: InputListener): void {
        this.mouseListeners.push(listener);
    }

    /**
     * Bind a handler to a key combination such as `'ctrl+s'`, `'alt+x'`,
     * `'shift+tab'` or `'ctrl+shift+up'`.
     */
    addShortcut(combo: string, listener: InputListener): void {
        const key = normalizeKeyCombo(combo);
        if (!this.shortcuts.has(key)) {
            this.shortcuts.set(key, []);
        }
        this.shortcuts.get(key)!.push(listener);
    }

    /**
     * Remove a key listener.
     */
    removeListener(key: string, listener: InputListener): void {
        const keyListeners = this.listeners.get(key);
        if (keyListeners) {
            const index = keyListeners.indexOf(listener);
            if (index !== -1) {
                keyListeners.splice(index, 1);
            }
            if (keyListeners.length === 0) {
                this.listeners.delete(key);
            }
        }
    }

    /**
     * Remove a global listener.
     */
    removeGlobalListener(listener: InputListener): void {
        const index = this.globalListeners.indexOf(listener);
        if (index !== -1) {
            this.globalListeners.splice(index, 1);
        }
    }

    /**
     * Remove a mouse listener.
     */
    removeMouseListener(listener: InputListener): void {
        const index = this.mouseListeners.indexOf(listener);
        if (index !== -1) {
            this.mouseListeners.splice(index, 1);
        }
    }

    /**
     * Remove a shortcut handler.
     */
    removeShortcut(combo: string, listener: InputListener): void {
        const key = normalizeKeyCombo(combo);
        const handlers = this.shortcuts.get(key);
        if (handlers) {
            const index = handlers.indexOf(listener);
            if (index !== -1) {
                handlers.splice(index, 1);
            }
            if (handlers.length === 0) {
                this.shortcuts.delete(key);
            }
        }
    }

    /**
     * Take over handling of parsed events. When set, events read from stdin
     * (or passed to `feed`) go to this handler instead of `dispatch`; the
     * handler usually calls `dispatch` itself and then does extra work such
     * as re-rendering. Pass `undefined` to restore the default.
     */
    setEventHandler(handler: ((event: InputEvent) => void) | undefined): void {
        this.eventHandler = handler;
    }

    /**
     * Set the target that receives events no listener handled.
     */
    setTarget(target: InputTarget | undefined): void {
        this.target = target;
    }

    /**
     * Remove all listeners and shortcuts. The input target is kept.
     */
    clearListeners(): void {
        this.listeners.clear();
        this.globalListeners = [];
        this.mouseListeners = [];
        this.shortcuts.clear();
    }

    /**
     * Feed raw input as if it came from stdin. Useful for tests and for
     * replaying input.
     */
    feed(data: Buffer | string): void {
        this.processInput(data);
    }

    /**
     * Process raw input data.
     */
    private processInput(data: Buffer | string): void {
        this.inputBuffer += typeof data === 'string' ? data : data.toString();

        const { events, rest } = parseInputSequence(this.inputBuffer);
        // Allow large incomplete bracketed pastes while still bounding normal escape buffers
        const limit = rest.startsWith(PASTE_START) ? MAX_PASTE_BUFFER_LENGTH : MAX_PENDING_LENGTH;
        this.inputBuffer = rest.length > limit ? '' : rest;

        for (const event of events) {
            if (this.eventHandler) this.eventHandler(event);
            else this.dispatch(event);
        }
    }

    /**
     * Process a terminal resize.
     */
    private processResize(): void {
        const event = keyEvent('resize');
        if (this.eventHandler) this.eventHandler(event);
        else this.dispatch(event);
    }

    /**
     * Dispatch an event through listeners, shortcuts and the input target.
     * Returns `true` if any handler consumed it.
     */
    dispatch(event: InputEvent): boolean {
        for (const listener of [...this.globalListeners]) {
            if (listener(event) === true) return true;
        }

        if (event.type === 'key' && event.key) {
            const combo = eventToKeyCombo(event);
            const shortcutHandlers = combo ? this.shortcuts.get(combo) : undefined;
            if (shortcutHandlers) {
                for (const handler of [...shortcutHandlers]) {
                    if (handler(event) === true) return true;
                }
            }

            const keyListeners = this.listeners.get(event.key);
            if (keyListeners) {
                for (const listener of [...keyListeners]) {
                    if (listener(event) === true) return true;
                }
            }
        } else if (event.type === 'mouse') {
            for (const listener of [...this.mouseListeners]) {
                if (listener(event) === true) return true;
            }
        }

        if (this.target && event.key !== 'resize') {
            return this.target.handleInput(event);
        }
        return false;
    }

    /**
     * Check if currently listening for input.
     */
    isListening(): boolean {
        return this.listening;
    }

    /**
     * Total number of registered listeners and shortcut handlers.
     */
    getListenerCount(): number {
        let count = this.globalListeners.length + this.mouseListeners.length;
        for (const listeners of this.listeners.values()) {
            count += listeners.length;
        }
        for (const handlers of this.shortcuts.values()) {
            count += handlers.length;
        }
        return count;
    }
}

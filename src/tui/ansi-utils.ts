// ANSI escape sequence utilities for terminal control

export class AnsiUtils {
    // Cursor control
    static moveCursor(x: number, y: number): string {
        return `\x1b[${y};${x}H`;
    }

    static moveCursorUp(lines: number = 1): string {
        return `\x1b[${lines}A`;
    }

    static moveCursorDown(lines: number = 1): string {
        return `\x1b[${lines}B`;
    }

    static moveCursorRight(columns: number = 1): string {
        return `\x1b[${columns}C`;
    }

    static moveCursorLeft(columns: number = 1): string {
        return `\x1b[${columns}D`;
    }

    static saveCursorPosition(): string {
        return '\x1b[s';
    }

    static restoreCursorPosition(): string {
        return '\x1b[u';
    }

    static hideCursor(): string {
        return '\x1b[?25l';
    }

    static showCursor(): string {
        return '\x1b[?25h';
    }

    // Screen control
    static clearScreen(): string {
        return '\x1b[2J';
    }

    static clearLine(): string {
        return '\x1b[2K';
    }

    static clearLineFromCursor(): string {
        return '\x1b[0K';
    }

    static clearLineToCursor(): string {
        return '\x1b[1K';
    }

    static clearScreenFromCursor(): string {
        return '\x1b[0J';
    }

    static clearScreenToCursor(): string {
        return '\x1b[1J';
    }

    // Alternate screen
    static enterAlternateScreen(): string {
        return '\x1b[?1049h';
    }

    static exitAlternateScreen(): string {
        return '\x1b[?1049l';
    }

    // Colors (16-color support)
    static setForegroundColor(color: number): string {
        if (color >= 0 && color <= 7) {
            return `\x1b[3${color}m`;
        } else if (color >= 8 && color <= 15) {
            return `\x1b[9${color - 8}m`;
        }
        return '';
    }

    static setBackgroundColor(color: number): string {
        if (color >= 0 && color <= 7) {
            return `\x1b[4${color}m`;
        } else if (color >= 8 && color <= 15) {
            return `\x1b[10${color - 8}m`;
        }
        return '';
    }

    // 256-color support
    static setForegroundColor256(color: number): string {
        if (color >= 0 && color <= 255) {
            return `\x1b[38;5;${color}m`;
        }
        return '';
    }

    static setBackgroundColor256(color: number): string {
        if (color >= 0 && color <= 255) {
            return `\x1b[48;5;${color}m`;
        }
        return '';
    }

    // RGB color support (24-bit)
    static setForegroundColorRGB(r: number, g: number, b: number): string {
        return `\x1b[38;2;${r};${g};${b}m`;
    }

    static setBackgroundColorRGB(r: number, g: number, b: number): string {
        return `\x1b[48;2;${r};${g};${b}m`;
    }

    // Text styling
    static reset(): string {
        return '\x1b[0m';
    }

    static bold(): string {
        return '\x1b[1m';
    }

    static dim(): string {
        return '\x1b[2m';
    }

    static italic(): string {
        return '\x1b[3m';
    }

    static underline(): string {
        return '\x1b[4m';
    }

    static blink(): string {
        return '\x1b[5m';
    }

    static reverse(): string {
        return '\x1b[7m';
    }

    static strikethrough(): string {
        return '\x1b[9m';
    }

    // Reset specific styles
    static resetBold(): string {
        return '\x1b[22m';
    }

    static resetItalic(): string {
        return '\x1b[23m';
    }

    static resetUnderline(): string {
        return '\x1b[24m';
    }

    static resetBlink(): string {
        return '\x1b[25m';
    }

    static resetReverse(): string {
        return '\x1b[27m';
    }

    static resetStrikethrough(): string {
        return '\x1b[29m';
    }

    // Utility methods
    static writeAt(x: number, y: number, text: string): string {
        return this.moveCursor(x, y) + text;
    }

    static colorText(text: string, foreground?: number, background?: number): string {
        let result = '';
        if (foreground !== undefined) {
            result += this.setForegroundColor(foreground);
        }
        if (background !== undefined) {
            result += this.setBackgroundColor(background);
        }
        result += text + this.reset();
        return result;
    }

    // Mouse reporting

    /**
     * Enable mouse reporting: button presses, drags and motion, using the SGR
     * extended encoding so coordinates beyond column 223 work.
     */
    static enableMouse(trackMotion: boolean = false): string {
        return '\x1b[?1000h' + '\x1b[?1002h' + (trackMotion ? '\x1b[?1003h' : '') + '\x1b[?1006h';
    }

    /**
     * Disable every mouse reporting mode enabled by `enableMouse`.
     */
    static disableMouse(): string {
        return '\x1b[?1006l' + '\x1b[?1003l' + '\x1b[?1002l' + '\x1b[?1000l';
    }

    // Bracketed paste

    static enableBracketedPaste(): string {
        return '\x1b[?2004h';
    }

    static disableBracketedPaste(): string {
        return '\x1b[?2004l';
    }

    // ANSI-aware string helpers

    /**
     * Matches CSI sequences (colors, cursor movement), OSC sequences and
     * two-character escapes.
     */
    static readonly ANSI_PATTERN = /\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

    /**
     * Remove all ANSI escape sequences from a string.
     */
    static stripAnsi(text: string): string {
        return text.replace(AnsiUtils.ANSI_PATTERN, '');
    }

    /**
     * Number of terminal columns a single code point occupies (0, 1 or 2).
     */
    static charWidth(codePoint: number): number {
        // Control characters and combining marks take no space
        if (codePoint === 0 || codePoint < 32 || (codePoint >= 0x7f && codePoint < 0xa0)) return 0;
        if ((codePoint >= 0x0300 && codePoint <= 0x036f) ||
            (codePoint >= 0x200b && codePoint <= 0x200f) ||
            (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
            codePoint === 0x200d) {
            return 0;
        }
        // Wide characters: CJK, Hangul, full-width forms, emoji
        if ((codePoint >= 0x1100 && codePoint <= 0x115f) ||
            (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
            (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
            (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
            (codePoint >= 0xfe30 && codePoint <= 0xfe4f) ||
            (codePoint >= 0xff00 && codePoint <= 0xff60) ||
            (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
            (codePoint >= 0x1f300 && codePoint <= 0x1f64f) ||
            (codePoint >= 0x1f680 && codePoint <= 0x1f6ff) ||
            (codePoint >= 0x1f900 && codePoint <= 0x1f9ff) ||
            (codePoint >= 0x1fa70 && codePoint <= 0x1faff) ||
            (codePoint >= 0x20000 && codePoint <= 0x3fffd)) {
            return 2;
        }
        return 1;
    }

    /**
     * Visible width of a string in terminal columns, ignoring ANSI sequences.
     */
    static visibleLength(text: string): number {
        const plain = AnsiUtils.stripAnsi(text);
        let width = 0;
        for (const char of plain) {
            width += AnsiUtils.charWidth(char.codePointAt(0)!);
        }
        return width;
    }

    /**
     * Truncate a string to `maxWidth` visible columns, keeping ANSI sequences
     * intact. Appends `ellipsis` (counted in the width) when text is cut.
     */
    static truncate(text: string, maxWidth: number, ellipsis: string = ''): string {
        if (maxWidth <= 0) return '';
        if (AnsiUtils.visibleLength(text) <= maxWidth) return text;

        const ellipsisWidth = AnsiUtils.visibleLength(ellipsis);
        const target = Math.max(0, maxWidth - ellipsisWidth);
        let result = '';
        let width = 0;
        let hasAnsi = false;
        const pattern = new RegExp(AnsiUtils.ANSI_PATTERN.source, 'y');
        let i = 0;

        while (i < text.length) {
            pattern.lastIndex = i;
            const match = pattern.exec(text);
            if (match) {
                result += match[0];
                hasAnsi = true;
                i += match[0].length;
                continue;
            }
            const codePoint = text.codePointAt(i)!;
            const char = String.fromCodePoint(codePoint);
            const w = AnsiUtils.charWidth(codePoint);
            if (width + w > target) break;
            result += char;
            width += w;
            i += char.length;
        }

        result += ellipsis;
        return hasAnsi ? result + AnsiUtils.reset() : result;
    }

    /**
     * Pad a string with spaces on the right to `width` visible columns.
     */
    static padEnd(text: string, width: number): string {
        const len = AnsiUtils.visibleLength(text);
        return len >= width ? text : text + ' '.repeat(width - len);
    }

    /**
     * Pad a string with spaces on the left to `width` visible columns.
     */
    static padStart(text: string, width: number): string {
        const len = AnsiUtils.visibleLength(text);
        return len >= width ? text : ' '.repeat(width - len) + text;
    }

    /**
     * Truncate or pad a string so it is exactly `width` visible columns.
     */
    static fit(text: string, width: number): string {
        return AnsiUtils.padEnd(AnsiUtils.truncate(text, width), width);
    }
}
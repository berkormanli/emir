import { BaseComponent } from './base-component';
import type { Position, Size } from './types';
import { AnsiUtils } from './ansi-utils';
import { fitFrame } from './render-utils';
import { ThemeManager } from './theme';

export interface KeyHint {
    key: string;
    label: string;
    priority?: number;
    disabled?: boolean;
}

export interface KeyHintsOptions {
    hints?: KeyHint[];
    separator?: string;
    align?: 'left' | 'center' | 'right';
    wrap?: boolean;
    keyStyle?: 'bold' | 'pill' | 'reverse';
}

/**
 * Compact shortcut footer bar that adapts to terminal width by priority dropping or wrapping.
 */
export class KeyHints extends BaseComponent {
    private hints: KeyHint[] = [];
    private separator: string;
    private align: 'left' | 'center' | 'right';
    private wrap: boolean;
    private keyStyle: 'bold' | 'pill' | 'reverse';
    private theme: ThemeManager;

    constructor(
        id: string,
        options: KeyHintsOptions = {},
        position: Position = { x: 0, y: 0 },
        size: Size = { width: 80, height: 1 }
    ) {
        super(id, position, size);
        this.hints = options.hints ? options.hints.map((h) => ({ ...h })) : [];
        this.separator = options.separator ?? ' • ';
        this.align = options.align ?? 'left';
        this.wrap = options.wrap ?? false;
        this.keyStyle = options.keyStyle ?? 'bold';
        this.focusable = false;
        this.theme = ThemeManager.getInstance();
    }

    setHints(hints: KeyHint[]): void {
        this.hints = hints.map((h) => ({ ...h }));
        this.markDirty();
    }

    getHints(): readonly KeyHint[] {
        return this.hints;
    }

    addHint(hint: KeyHint): void {
        this.hints.push({ ...hint });
        this.markDirty();
    }

    removeHint(key: string): void {
        const next = this.hints.filter((h) => h.key !== key);
        if (next.length !== this.hints.length) {
            this.hints = next;
            this.markDirty();
        }
    }

    private formatHint(hint: KeyHint): { rendered: string; width: number } {
        const caps = this.theme.getColorCapabilities();
        const colors = this.theme.getCurrentTheme().colors;
        let keyText: string;
        if (this.keyStyle === 'pill') {
            const raw = `[${hint.key}]`;
            keyText = caps > 0
                ? AnsiUtils.bold() + AnsiUtils.setForegroundColor(colors.primary) + raw + AnsiUtils.reset()
                : raw;
        } else if (this.keyStyle === 'reverse') {
            keyText = AnsiUtils.reverse() + ` ${hint.key} ` + AnsiUtils.reset();
        } else {
            keyText = AnsiUtils.bold() + hint.key + AnsiUtils.reset();
        }
        const labelText = caps > 0
            ? AnsiUtils.setForegroundColor(colors.textSecondary) + hint.label + AnsiUtils.reset()
            : hint.label;
        const rendered = `${keyText} ${labelText}`;
        return { rendered, width: AnsiUtils.visibleLength(rendered) };
    }

    private alignLine(line: string, width: number): string {
        const len = AnsiUtils.visibleLength(line);
        if (len >= width) return AnsiUtils.truncate(line, width);
        const gap = width - len;
        if (this.align === 'right') return ' '.repeat(gap) + line;
        if (this.align === 'center') {
            const left = Math.floor(gap / 2);
            return ' '.repeat(left) + line + ' '.repeat(gap - left);
        }
        return line + ' '.repeat(gap);
    }

    private joinWidth(items: Array<{ width: number }>, sepWidth: number): number {
        if (items.length === 0) return 0;
        return items.reduce((sum, item) => sum + item.width, 0) + sepWidth * (items.length - 1);
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        const active = this.hints.filter((h) => !h.disabled);
        const formatted = active.map((hint, index) => ({
            index,
            priority: hint.priority ?? 0,
            ...this.formatHint(hint)
        }));

        const sep = this.theme.isUnicodeSupported() ? this.separator : this.separator.replace(/•/g, '|');
        const styledSep = this.theme.getColorCapabilities() > 0
            ? this.theme.applyColor(sep, 'muted')
            : sep;
        const sepWidth = AnsiUtils.visibleLength(sep);

        const lines: string[] = [];
        if (this.wrap) {
            let current: typeof formatted = [];
            for (const item of formatted) {
                const candidate = [...current, item];
                if (current.length > 0 && this.joinWidth(candidate, sepWidth) > width) {
                    lines.push(this.alignLine(current.map((c) => c.rendered).join(styledSep), width));
                    current = [item];
                } else {
                    current = candidate;
                }
            }
            if (current.length > 0) {
                lines.push(this.alignLine(current.map((c) => c.rendered).join(styledSep), width));
            }
        } else {
            const kept = [...formatted];
            while (kept.length > 0 && this.joinWidth(kept, sepWidth) > width) {
                // Drop lowest priority item; break ties from right to left.
                let dropIdx = kept.length - 1;
                for (let i = kept.length - 2; i >= 0; i--) {
                    if (kept[i].priority < kept[dropIdx].priority) {
                        dropIdx = i;
                    }
                }
                kept.splice(dropIdx, 1);
            }
            lines.push(this.alignLine(kept.map((c) => c.rendered).join(styledSep), width));
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }
}

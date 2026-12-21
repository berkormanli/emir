import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import { Cell, cellsToString, drawBox, paint, pickFitting, RGB } from './paint';

export interface ColorPickerConfig {
    format?: 'hex' | 'rgb' | 'hsl' | 'ansi';
    showPreview?: boolean;
    showPalette?: boolean;
    presetColors?: string[];
    allowCustomInput?: boolean;
    showAlpha?: boolean;
}

export type ColorPickerOptions = ColorPickerConfig;

export interface ColorValue {
    r: number;
    g: number;
    b: number;
    a?: number;
}

type Mode = 'palette' | 'sliders' | 'input';

/**
 * A color chooser with three modes, cycled with Tab:
 * - palette: arrow keys pick a preset swatch;
 * - sliders: Up/Down choose a channel, Left/Right adjust it (Shift: by 10);
 * - input: type a color (`#3aa0ff`, `rgb(58, 160, 255)`, `hsl(210, 100%, 61%)`), Enter applies.
 *
 * Tab from the last mode (and Shift+Tab from the first) is not handled, so
 * focus can move on to the next component.
 */
export class ColorPicker extends BaseComponent {
    private selectedColor: ColorValue = { r: 0, g: 0, b: 0, a: 1 };
    private config: Required<ColorPickerConfig>;
    private theme: ThemeManager;
    private mode: Mode = 'palette';
    /** Index of the preset matching the color, -1 for a custom color. */
    private selectedPresetIndex = -1;
    private currentSlider = 0;
    private inputText = '';
    private inputError = false;

    constructor(id: string, options?: ColorPickerOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: ColorPickerConfig);
    constructor(
        id: string,
        optionsOrPosition?: ColorPickerOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | ColorPickerConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<ColorPickerOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 44, height: 14 }
        );
        super(id, position, size);
        this.config = {
            format: config.format ?? 'hex',
            showPreview: config.showPreview ?? true,
            showPalette: config.showPalette ?? true,
            presetColors: config.presetColors ?? [
                '#FF0000', '#FF8000', '#FFFF00', '#80FF00',
                '#00FF00', '#00FF80', '#00FFFF', '#0080FF',
                '#0000FF', '#8000FF', '#FF00FF', '#FF0080',
                '#FFFFFF', '#C0C0C0', '#808080', '#404040',
                '#000000'
            ],
            allowCustomInput: config.allowCustomInput ?? true,
            showAlpha: config.showAlpha ?? false
        };
        this.theme = ThemeManager.getInstance();
        if (!this.config.showPalette) this.mode = 'sliders';
        this.syncPresetIndex();
        this.updateInputText();
    }

    setColor(color: string | ColorValue): void {
        if (typeof color === 'string') {
            this.selectedColor = this.tryParseColor(color) ?? { r: 0, g: 0, b: 0, a: 1 };
        } else {
            this.selectedColor = {
                r: clamp(Math.round(color.r), 0, 255),
                g: clamp(Math.round(color.g), 0, 255),
                b: clamp(Math.round(color.b), 0, 255),
                a: color.a === undefined ? 1 : clamp(color.a, 0, 1)
            };
        }
        this.syncPresetIndex();
        this.updateInputText();
        this.markDirty();
    }

    getColor(): ColorValue {
        return { ...this.selectedColor };
    }

    getColorString(): string {
        return this.formatColor(this.selectedColor);
    }

    /** The current mode: 'palette', 'sliders' or 'input'. */
    getMode(): Mode {
        return this.mode;
    }

    private parseColor(color: string): ColorValue {
        return this.tryParseColor(color) ?? { r: 0, g: 0, b: 0, a: 1 };
    }

    /** Parse hex, rgb()/rgba() or hsl()/hsla(); null when the text isn't a color. */
    private tryParseColor(color: string): ColorValue | null {
        const text = color.trim().toLowerCase();

        const hexMatch = text.match(/^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/);
        if (hexMatch) {
            let hex = hexMatch[1];
            if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
            return {
                r: parseInt(hex.substring(0, 2), 16),
                g: parseInt(hex.substring(2, 4), 16),
                b: parseInt(hex.substring(4, 6), 16),
                a: hex.length === 8 ? parseInt(hex.substring(6, 8), 16) / 255 : 1
            };
        }

        const rgbMatch = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
        if (rgbMatch) {
            const [r, g, b] = [rgbMatch[1], rgbMatch[2], rgbMatch[3]].map(Number);
            if (r > 255 || g > 255 || b > 255) return null;
            return { r, g, b, a: rgbMatch[4] !== undefined ? clamp(parseFloat(rgbMatch[4]), 0, 1) : 1 };
        }

        const hslMatch = text.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/);
        if (hslMatch) {
            const { r, g, b } = hslToRgb(parseFloat(hslMatch[1]), parseFloat(hslMatch[2]), parseFloat(hslMatch[3]));
            return { r, g, b, a: hslMatch[4] !== undefined ? clamp(parseFloat(hslMatch[4]), 0, 1) : 1 };
        }

        return null;
    }

    private formatColor(color: ColorValue, format: ColorPickerConfig['format'] = this.config.format): string {
        const alpha = this.config.showAlpha && color.a !== undefined;
        switch (format) {
            case 'rgb':
                return alpha
                    ? `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a!.toFixed(2)})`
                    : `rgb(${color.r}, ${color.g}, ${color.b})`;
            case 'hsl': {
                const hsl = this.rgbToHsl(color.r, color.g, color.b);
                return alpha
                    ? `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${color.a!.toFixed(2)})`
                    : `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
            }
            case 'ansi':
                return this.rgbToAnsi(color.r, color.g, color.b);
            case 'hex':
            default: {
                const hex = '#' + [color.r, color.g, color.b].map((v) => v.toString(16).padStart(2, '0')).join('');
                return alpha ? hex + Math.round(color.a! * 255).toString(16).padStart(2, '0') : hex;
            }
        }
    }

    private rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
        r /= 255;
        g /= 255;
        b /= 255;

        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0, s = 0;
        const l = (max + min) / 2;

        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
                case g: h = ((b - r) / d + 2) / 6; break;
                case b: h = ((r - g) / d + 4) / 6; break;
            }
        }

        return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
    }

    private rgbToAnsi(r: number, g: number, b: number): string {
        const ansiColors = [
            [0, 0, 0], [128, 0, 0], [0, 128, 0], [128, 128, 0],
            [0, 0, 128], [128, 0, 128], [0, 128, 128], [192, 192, 192],
            [128, 128, 128], [255, 0, 0], [0, 255, 0], [255, 255, 0],
            [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255]
        ];
        let minDistance = Infinity;
        let closestIndex = 0;
        for (let i = 0; i < ansiColors.length; i++) {
            const [ar, ag, ab] = ansiColors[i];
            const distance = (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2;
            if (distance < minDistance) {
                minDistance = distance;
                closestIndex = i;
            }
        }
        return `ansi-${closestIndex}`;
    }

    private updateInputText(): void {
        this.inputText = this.formatColor(this.selectedColor);
        this.inputError = false;
    }

    private syncPresetIndex(): void {
        const c = this.selectedColor;
        this.selectedPresetIndex = this.config.presetColors.findIndex((p) => {
            const v = this.tryParseColor(p);
            return !!v && v.r === c.r && v.g === c.g && v.b === c.b;
        });
    }

    // ---- input ------------------------------------------------------------

    private modes(): Mode[] {
        const modes: Mode[] = [];
        if (this.config.showPalette && this.config.presetColors.length > 0) modes.push('palette');
        modes.push('sliders');
        if (this.config.allowCustomInput) modes.push('input');
        return modes;
    }

    handleInput(input: InputEvent): boolean {
        if (input.type !== 'key' || !input.key) return false;

        if (input.key === 'tab') {
            const modes = this.modes();
            const index = modes.indexOf(this.mode) + (input.shift ? -1 : 1);
            if (this.mode === 'input') this.applyInputText(false);
            if (index < 0 || index >= modes.length) {
                // Leave the picker; start from the first mode next time
                this.mode = modes[input.shift ? modes.length - 1 : 0];
                this.markDirty();
                return false;
            }
            this.mode = modes[index];
            if (this.mode === 'input') this.updateInputText();
            this.markDirty();
            return true;
        }

        switch (this.mode) {
            case 'palette':
                return this.handlePaletteInput(input);
            case 'sliders':
                return this.handleSlidersInput(input);
            case 'input':
                return this.handleColorInput(input);
        }
        return false;
    }

    /** Preset closest to the current color (where the palette cursor starts for a custom color). */
    private nearestPresetIndex(): number {
        let best = -1;
        let bestDistance = Infinity;
        const c = this.selectedColor;
        this.config.presetColors.forEach((p, i) => {
            const v = this.tryParseColor(p);
            if (!v) return;
            const d = (v.r - c.r) ** 2 + (v.g - c.g) ** 2 + (v.b - c.b) ** 2;
            if (d < bestDistance) {
                bestDistance = d;
                best = i;
            }
        });
        return best;
    }

    private handlePaletteInput(input: InputEvent): boolean {
        const count = this.config.presetColors.length;
        const cols = this.paletteColumns();
        const current = this.selectedPresetIndex;
        const start = Math.max(0, this.nearestPresetIndex());
        let next = current;

        switch (input.key) {
            case 'left':
            case 'ArrowLeft':
                next = current < 0 ? start : Math.max(0, current - 1);
                break;
            case 'right':
            case 'ArrowRight':
                next = current < 0 ? start : Math.min(count - 1, current + 1);
                break;
            case 'up':
            case 'ArrowUp':
                next = current < 0 ? start : (current - cols >= 0 ? current - cols : current);
                break;
            case 'down':
            case 'ArrowDown':
                next = current < 0 ? start : (current + cols < count ? current + cols : current);
                break;
            case 'home':
                next = 0;
                break;
            case 'end':
                next = count - 1;
                break;
            case 'enter':
            case 'Return':
            case 'space':
            case ' ':
                next = current < 0 ? start : current;
                break;
            default:
                return false;
        }

        this.selectedPresetIndex = next;
        this.selectPresetColor();
        return true;
    }

    private handleSlidersInput(input: InputEvent): boolean {
        const channels = this.config.showAlpha ? 4 : 3;
        const big = input.shift || input.key === 'pageup' || input.key === 'pagedown';
        switch (input.key) {
            case 'up':
            case 'ArrowUp':
                this.currentSlider = (this.currentSlider + channels - 1) % channels;
                this.markDirty();
                return true;
            case 'down':
            case 'ArrowDown':
                this.currentSlider = (this.currentSlider + 1) % channels;
                this.markDirty();
                return true;
            case 'left':
            case 'ArrowLeft':
            case 'pagedown':
                this.adjustSlider(big ? -10 : -1);
                return true;
            case 'right':
            case 'ArrowRight':
            case 'pageup':
                this.adjustSlider(big ? 10 : 1);
                return true;
            case 'home':
                this.adjustSlider(-255);
                return true;
            case 'end':
                this.adjustSlider(255);
                return true;
        }
        return false;
    }

    private handleColorInput(input: InputEvent): boolean {
        switch (input.key) {
            case 'enter':
            case 'Return':
                this.applyInputText(true);
                return true;
            case 'escape':
                this.updateInputText();
                this.markDirty();
                return true;
            case 'backspace':
                this.inputText = this.inputText.slice(0, -1);
                this.inputError = false;
                this.markDirty();
                return true;
            case 'space':
                this.inputText += ' ';
                this.markDirty();
                return true;
        }
        const key = input.key!;
        if (key.length === 1 && !input.ctrl && !input.alt && this.inputText.length < 32) {
            this.inputText += key;
            this.inputError = false;
            this.markDirty();
            return true;
        }
        return false;
    }

    /** Apply the typed color. Invalid text keeps the current color and flags an error. */
    private applyInputText(showError: boolean): void {
        const parsed = this.tryParseColor(this.inputText);
        if (parsed) {
            this.selectedColor = parsed;
            this.syncPresetIndex();
            this.updateInputText();
        } else if (showError) {
            this.inputError = true;
        } else {
            this.updateInputText();
        }
        this.markDirty();
    }

    private selectPresetColor(): void {
        if (this.selectedPresetIndex >= 0 && this.selectedPresetIndex < this.config.presetColors.length) {
            const color = this.config.presetColors[this.selectedPresetIndex];
            this.selectedColor = this.parseColor(color);
            this.updateInputText();
            this.markDirty();
        }
    }

    private adjustSlider(amount: number): void {
        const c = this.selectedColor;
        switch (this.currentSlider) {
            case 0: c.r = clamp(c.r + amount, 0, 255); break;
            case 1: c.g = clamp(c.g + amount, 0, 255); break;
            case 2: c.b = clamp(c.b + amount, 0, 255); break;
            case 3: c.a = clamp(Math.round(((c.a ?? 1) + amount / 100) * 100) / 100, 0, 1); break;
        }
        this.syncPresetIndex();
        this.updateInputText();
        this.markDirty();
    }

    // ---- rendering --------------------------------------------------------

    private isCompact(): boolean {
        return this.size.height <= 2 || this.size.width < 20;
    }

    /** Swatches per palette row (each swatch is 4 cells). */
    private paletteColumns(): number {
        const width = this.isCompact() ? this.size.width : this.size.width - 4;
        return Math.max(1, Math.floor(width / 4));
    }

    private rgb(): RGB {
        return { r: this.selectedColor.r, g: this.selectedColor.g, b: this.selectedColor.b };
    }

    /** `width` cells of solid color (background), or a block glyph without color support. */
    private swatch(color: RGB, width: number): string {
        if (width <= 0) return '';
        if (this.theme.getColorCapabilities() === 0) return '█'.repeat(width);
        return paint(' '.repeat(width), { bg: color });
    }

    render(): string {
        const { width, height } = this.size;
        const focused = this.state.focused;
        let lines: string[];

        if (this.isCompact()) {
            lines = this.renderCompact(width, height);
        } else {
            const inner = width - 4;
            const content = this.renderContent(inner, height - 2).map((l) => ' ' + AnsiUtils.fit(l, inner) + ' ');
            lines = drawBox(content, width, height, { title: 'Color', focused });
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }

    /** One or two lines: swatch and value, then the active mode in brief. */
    private renderCompact(width: number, height: number): string[] {
        const text = this.getColorString();
        // Drop the swatch before cutting the value
        const swatchW = Math.min(4, width - text.length - 1);
        const editing = this.state.focused && this.mode === 'input';
        const value = editing
            ? this.renderInputLine(Math.max(1, swatchW > 0 ? width - swatchW - 1 : width))
            : paint(AnsiUtils.truncate(text, Math.max(1, width), '…'), { bold: true });
        const lines = [swatchW > 0 ? this.swatch(this.rgb(), swatchW) + ' ' + value : value];
        if (height >= 2) {
            if (this.mode === 'palette') lines.push(this.renderPalette(width, 1)[0] ?? '');
            else if (this.mode === 'sliders') lines.push(this.renderSlider(this.currentSlider, width));
            else lines.push(paint(this.inputError ? 'Not a color' : 'Enter applies', { fg: this.inputError ? 'error' : 'textSecondary' }));
        }
        return lines;
    }

    private renderContent(width: number, height: number): string[] {
        const body = this.renderBody(width);
        const hint = paint(this.hintText(width), { fg: 'textSecondary', dim: true });

        // Preview: up to 3 rows (hex, rgb, hsl) next to a swatch, shrinking when space is short
        let previewRows = 0;
        if (this.config.showPreview) {
            previewRows = Math.max(1, Math.min(3, height - body.length - 2));
        }
        const showHint = height >= previewRows + (previewRows ? 1 : 0) + body.length + 1;
        const lines: string[] = [];
        if (previewRows > 0) {
            lines.push(...this.renderPreview(width, previewRows));
            if (height - lines.length - (showHint ? 1 : 0) > body.length) lines.push('');
        }
        const bodyRoom = Math.max(0, height - lines.length - (showHint ? 1 : 0));
        if (this.mode === 'palette' && body.length > 1 && bodyRoom >= body.length * 2 - 1) {
            // Room to spare: separate the swatch rows
            lines.push(...body.flatMap((row, i) => (i === 0 ? [row] : ['', row])));
        } else {
            lines.push(...this.fitBody(body, bodyRoom));
        }
        while (lines.length < height - (showHint ? 1 : 0)) lines.push('');
        if (showHint) lines.push(hint);
        return lines;
    }

    /** Body rows for the current mode. */
    private renderBody(width: number): string[] {
        switch (this.mode) {
            case 'palette':
                return this.renderPalette(width, Infinity);
            case 'sliders': {
                const rows: string[] = [];
                for (let i = 0; i < (this.config.showAlpha ? 4 : 3); i++) rows.push(this.renderSlider(i, width));
                return rows;
            }
            case 'input': {
                const rows = [paint('Color ', { fg: 'textSecondary' }) + this.renderInputLine(Math.max(1, width - 6))];
                rows.push(this.inputError
                    ? paint(pickFitting(['Not a color: try #3aa0ff or rgb(…)', 'Not a color', ''], width), { fg: 'error' })
                    : paint(pickFitting(['hex, rgb(r, g, b) or hsl(h, s%, l%)', 'hex, rgb() or hsl()', ''], width), { fg: 'textSecondary', dim: true }));
                return rows;
            }
        }
    }

    /** Keep the row with the selected swatch visible when the palette is cut. */
    private fitBody(body: string[], room: number): string[] {
        if (body.length <= room) return body;
        if (this.mode !== 'palette') return body.slice(0, room);
        const index = this.selectedPresetIndex >= 0 ? this.selectedPresetIndex : Math.max(0, this.nearestPresetIndex());
        const row = Math.floor(index / this.paletteColumns());
        const start = Math.max(0, Math.min(row - room + 1, body.length - room));
        return body.slice(start, start + room);
    }

    private renderPreview(width: number, rows: number): string[] {
        const swatchW = Math.max(2, Math.min(10, Math.floor(width / 4)));
        const c = this.selectedColor;
        const hsl = this.rgbToHsl(c.r, c.g, c.b);
        const values: Array<{ format: ColorPickerConfig['format']; text: string }> = [
            { format: 'hex', text: this.formatColor(c, 'hex') },
            { format: 'rgb', text: this.formatColor(c, 'rgb') },
            { format: 'hsl', text: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` }
        ];
        // The configured format first
        values.sort((a, b) => (a.format === this.config.format ? -1 : b.format === this.config.format ? 1 : 0));
        const lines: string[] = [];
        for (let i = 0; i < rows; i++) {
            const v = values[i];
            const text = v ? (i === 0 ? paint(v.text, { bold: true }) : paint(v.text, { fg: 'textSecondary' })) : '';
            lines.push(this.swatch(this.rgb(), swatchW) + '  ' + AnsiUtils.truncate(text, Math.max(0, width - swatchW - 2), '…'));
        }
        return lines;
    }

    /** Swatches 4 cells wide: ` ██ `, with `[██]` around the selected one. */
    private renderPalette(width: number, maxRows: number): string[] {
        const presets = this.config.presetColors;
        const cols = this.paletteColumns();
        const rows: string[] = [];
        const active = this.state.focused && this.mode === 'palette';
        const marker = { fg: active ? 'focus' as const : 'textSecondary' as const, bold: true };
        // A custom color: show where the arrow keys will land, more faintly
        const ghost = active && this.selectedPresetIndex < 0 ? this.nearestPresetIndex() : -1;
        const ghostMarker = { fg: 'textSecondary' as const, dim: true };
        for (let i = 0; i < presets.length && rows.length < maxRows; i += cols) {
            let line = '';
            for (let j = i; j < Math.min(presets.length, i + cols); j++) {
                const color = this.tryParseColor(presets[j]) ?? { r: 0, g: 0, b: 0 };
                const selected = j === this.selectedPresetIndex;
                const style = selected ? marker : j === ghost ? ghostMarker : null;
                line += (style ? paint('[', style) : ' ') + this.swatch(color, 2) + (style ? paint(']', style) : ' ');
            }
            rows.push(line);
        }
        const focusIndex = this.selectedPresetIndex >= 0 ? this.selectedPresetIndex : ghost;
        if (maxRows === 1 && focusIndex >= cols) {
            // Compact mode: show the row with the selection
            const row = Math.floor(focusIndex / cols);
            return this.renderPalette(width, row + 1).slice(row, row + 1);
        }
        return rows;
    }

    /** `R ━━━━━━━━━●──────── 58` */
    private renderSlider(index: number, width: number): string {
        const c = this.selectedColor;
        const defs = [
            { label: 'R', value: c.r, max: 255, color: { r: 230, g: 70, b: 70 } },
            { label: 'G', value: c.g, max: 255, color: { r: 80, g: 200, b: 100 } },
            { label: 'B', value: c.b, max: 255, color: { r: 80, g: 140, b: 255 } },
            { label: 'A', value: Math.round((c.a ?? 1) * 100), max: 100, color: { r: 180, g: 180, b: 180 } }
        ];
        const d = defs[index];
        const active = index === this.currentSlider && this.mode === 'sliders';
        const focused = active && this.state.focused;
        const unicode = this.theme.isUnicodeSupported();
        const valueText = String(d.value).padStart(4);
        const barW = Math.max(1, width - 4 - valueText.length);
        const pos = Math.round((d.value / d.max) * (barW - 1));
        const cells: Cell[] = [];
        for (let i = 0; i < barW; i++) {
            if (i === pos) cells.push({ ch: unicode ? '●' : 'o', style: { fg: focused ? 'focus' : 'textPrimary', bold: true } });
            else if (i < pos) cells.push({ ch: unicode ? '━' : '=', style: { fg: d.color } });
            else cells.push({ ch: unicode ? '─' : '-', style: { fg: 'textSecondary', dim: true } });
        }
        const pointer = active ? paint(unicode ? '▸' : '>', { fg: focused ? 'focus' : 'textSecondary' }) : ' ';
        const label = paint(d.label, active ? { bold: true, fg: focused ? 'focus' : undefined } : { fg: 'textSecondary' });
        return `${pointer}${label} ${cellsToString(cells)} ${paint(valueText, active ? { bold: true } : { fg: 'textSecondary' })}`;
    }

    /** The editable color text with a cursor at the end. */
    private renderInputLine(width: number): string {
        const focused = this.state.focused && this.mode === 'input';
        const text = this.inputText;
        const room = Math.max(1, width - 2);
        const visible = text.length + 1 > room ? text.slice(text.length + 1 - room) : text;
        const style = this.inputError ? { fg: 'error' as const } : { bold: true };
        let field = paint(visible, style) + (focused ? paint(' ', { reverse: true }) : ' ');
        field = AnsiUtils.fit(field, room);
        const bracket = { fg: focused ? 'focus' as const : 'border' as const };
        return paint('[', bracket) + field + paint(']', bracket);
    }

    private hintText(width: number): string {
        const unicode = this.theme.isUnicodeSupported();
        const arrows = unicode ? '←↑↓→' : 'arrows';
        const sep = unicode ? ' · ' : ' | ';
        const next = this.modes()[this.modes().indexOf(this.mode) + 1];
        const tab = next ? `Tab ${next === 'input' ? 'type' : next}` : 'Tab done';
        switch (this.mode) {
            case 'palette':
                return pickFitting([`${arrows} choose${sep}${tab}`, `${arrows}${sep}${tab}`, ''], width);
            case 'sliders':
                return pickFitting([
                    `${unicode ? '↑↓' : 'up/down'} channel${sep}${unicode ? '←→' : 'left/right'} adjust${sep}${tab}`,
                    `${unicode ? '↑↓ ←→' : 'arrows'}${sep}${tab}`,
                    ''
                ], width);
            case 'input':
                return pickFitting([`Enter apply${sep}Esc revert${sep}${tab}`, `Enter apply${sep}${tab}`, ''], width);
        }
    }
}

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
}

function hslToRgb(h: number, s: number, l: number): RGB {
    const hue = (((h % 360) + 360) % 360) / 360;
    const sat = clamp(s, 0, 100) / 100;
    const light = clamp(l, 0, 100) / 100;
    if (sat === 0) {
        const v = Math.round(light * 255);
        return { r: v, g: v, b: v };
    }
    const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
    const p = 2 * light - q;
    const channel = (t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return {
        r: Math.round(channel(hue + 1 / 3) * 255),
        g: Math.round(channel(hue) * 255),
        b: Math.round(channel(hue - 1 / 3) * 255)
    };
}

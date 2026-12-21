import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import { Cell, CellStyle, cellsToString, center, drawBox, paint, pickFitting } from './paint';

export interface DatePickerConfig {
    format?: 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'DD-MM-YYYY';
    showWeekNumbers?: boolean;
    startOfWeek?: 'sunday' | 'monday';
    minDate?: Date;
    maxDate?: Date;
    disabledDates?: Date[];
    highlightToday?: boolean;
    highlightWeekends?: boolean;
    allowKeyboardNavigation?: boolean;
}

export type DatePickerOptions = DatePickerConfig;

const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * A date field with a calendar popup. In input mode it is a text field for the
 * date (Enter or Down opens the calendar); in calendar mode the arrow keys move
 * by day/week, PageUp/PageDown by month (Shift for a year), Home jumps to today,
 * Enter/Space picks the day and Escape closes the calendar.
 */
export class DatePicker extends BaseComponent {
    private selectedDate: Date | null = null;
    private viewDate: Date;
    private config: DatePickerConfig & Required<Pick<DatePickerConfig,
        'format' | 'showWeekNumbers' | 'startOfWeek' | 'disabledDates' | 'highlightToday' | 'highlightWeekends' | 'allowKeyboardNavigation'>>;
    private theme: ThemeManager;
    private mode: 'input' | 'calendar' = 'input';
    private inputText = '';
    private cursorPosition = 0;

    constructor(id: string, options?: DatePickerOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: DatePickerConfig);
    constructor(
        id: string,
        optionsOrPosition?: DatePickerOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | DatePickerConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<DatePickerOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 32, height: 12 }
        );
        super(id, position, size);
        this.config = {
            format: config.format ?? 'YYYY-MM-DD',
            showWeekNumbers: config.showWeekNumbers ?? false,
            startOfWeek: config.startOfWeek ?? 'sunday',
            minDate: config.minDate,
            maxDate: config.maxDate,
            disabledDates: config.disabledDates ?? [],
            highlightToday: config.highlightToday ?? true,
            highlightWeekends: config.highlightWeekends ?? true,
            allowKeyboardNavigation: config.allowKeyboardNavigation ?? true
        };
        this.theme = ThemeManager.getInstance();
        this.viewDate = startOfDay(new Date());
    }

    setSelectedDate(date: Date | null): void {
        this.selectedDate = date && !isNaN(date.getTime()) ? startOfDay(date) : null;
        this.inputText = this.selectedDate ? this.formatDate(this.selectedDate) : '';
        this.cursorPosition = this.inputText.length;
        if (this.selectedDate) this.viewDate = new Date(this.selectedDate);
        this.markDirty();
    }

    getSelectedDate(): Date | null {
        return this.selectedDate;
    }

    /** Whether the calendar popup is open. */
    isCalendarOpen(): boolean {
        return this.mode === 'calendar';
    }

    /** Lines the calendar needs to show everything (border, header, weekdays, 6 weeks, hint). */
    getCalendarHeight(): number {
        return 11;
    }

    /** Columns the calendar grid needs inside a border. */
    getCalendarWidth(): number {
        return this.gridWidth() + 4;
    }

    private formatDate(date: Date): string {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');

        switch (this.config.format) {
            case 'MM/DD/YYYY':
                return `${month}/${day}/${year}`;
            case 'DD/MM/YYYY':
                return `${day}/${month}/${year}`;
            case 'DD-MM-YYYY':
                return `${day}-${month}-${year}`;
            case 'YYYY-MM-DD':
            default:
                return `${year}-${month}-${day}`;
        }
    }

    private parseDate(text: string): Date | null {
        let year: number, month: number, day: number;
        let match: RegExpMatchArray | null;

        switch (this.config.format) {
            case 'YYYY-MM-DD':
                match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                if (!match) return null;
                [year, month, day] = [parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3])];
                break;
            case 'MM/DD/YYYY':
                match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                if (!match) return null;
                [month, day, year] = [parseInt(match[1]) - 1, parseInt(match[2]), parseInt(match[3])];
                break;
            case 'DD/MM/YYYY':
                match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                if (!match) return null;
                [day, month, year] = [parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3])];
                break;
            case 'DD-MM-YYYY':
                match = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
                if (!match) return null;
                [day, month, year] = [parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3])];
                break;
            default:
                return null;
        }

        const date = new Date(year, month, day);
        if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day) {
            return date;
        }
        return null;
    }

    handleInput(input: InputEvent): boolean {
        if (input.type !== 'key' || !input.key) return false;
        return this.mode === 'input' ? this.handleInputMode(input) : this.handleCalendarMode(input);
    }

    private handleInputMode(input: InputEvent): boolean {
        switch (input.key) {
            case 'enter':
            case 'Return':
            case 'down':
            case 'ArrowDown':
                if (!this.config.allowKeyboardNavigation) return false;
                this.openCalendar();
                return true;

            case 'backspace':
                if (this.cursorPosition > 0) {
                    this.inputText = this.inputText.slice(0, this.cursorPosition - 1) + this.inputText.slice(this.cursorPosition);
                    this.cursorPosition--;
                    this.onTextChanged();
                }
                return true;

            case 'delete':
            case 'Delete':
                if (this.cursorPosition < this.inputText.length) {
                    this.inputText = this.inputText.slice(0, this.cursorPosition) + this.inputText.slice(this.cursorPosition + 1);
                    this.onTextChanged();
                }
                return true;

            case 'left':
            case 'ArrowLeft':
                this.cursorPosition = Math.max(0, this.cursorPosition - 1);
                this.markDirty();
                return true;

            case 'right':
            case 'ArrowRight':
                this.cursorPosition = Math.min(this.inputText.length, this.cursorPosition + 1);
                this.markDirty();
                return true;

            case 'home':
                this.cursorPosition = 0;
                this.markDirty();
                return true;

            case 'end':
                this.cursorPosition = this.inputText.length;
                this.markDirty();
                return true;
        }

        const key = input.key!;
        if (key.length === 1 && !input.ctrl && !input.alt) {
            const newText = this.inputText.slice(0, this.cursorPosition) + key + this.inputText.slice(this.cursorPosition);
            if (newText.length <= this.config.format.length && (this.parseDate(newText) || this.isValidPartialDate(newText))) {
                this.inputText = newText;
                this.cursorPosition++;
                this.onTextChanged();
                return true;
            }
        }
        return false;
    }

    private onTextChanged(): void {
        const parsed = this.parseDate(this.inputText);
        this.selectedDate = parsed && !this.isDateDisabled(parsed) ? parsed : null;
        if (this.selectedDate) this.viewDate = new Date(this.selectedDate);
        this.markDirty();
    }

    private handleCalendarMode(input: InputEvent): boolean {
        switch (input.key) {
            case 'up':
            case 'ArrowUp':
                this.navigateCalendar(-7);
                return true;
            case 'down':
            case 'ArrowDown':
                this.navigateCalendar(7);
                return true;
            case 'left':
            case 'ArrowLeft':
                this.navigateCalendar(-1);
                return true;
            case 'right':
            case 'ArrowRight':
                this.navigateCalendar(1);
                return true;
            case 'enter':
            case 'Return':
            case 'space':
            case ' ':
                this.selectCurrentDay();
                return true;
            case 'escape':
                this.closeCalendar();
                return true;
            case 'pageup':
            case 'PageUp':
                this.viewDate = addMonths(this.viewDate, input.shift ? -12 : -1);
                this.markDirty();
                return true;
            case 'pagedown':
            case 'PageDown':
                this.viewDate = addMonths(this.viewDate, input.shift ? 12 : 1);
                this.markDirty();
                return true;
            case 'home':
                this.goToToday();
                return true;
        }
        return false;
    }

    private openCalendar(): void {
        this.viewDate = startOfDay(this.selectedDate ?? new Date());
        this.mode = 'calendar';
        this.markDirty();
    }

    private closeCalendar(): void {
        this.mode = 'input';
        this.markDirty();
    }

    private navigateCalendar(days: number): void {
        const next = new Date(this.viewDate);
        next.setDate(next.getDate() + days);
        this.viewDate = next;
        this.markDirty();
    }

    private selectCurrentDay(): void {
        if (this.isDateDisabled(this.viewDate)) return;
        this.selectedDate = new Date(this.viewDate);
        this.inputText = this.formatDate(this.selectedDate);
        this.cursorPosition = this.inputText.length;
        this.closeCalendar();
    }

    private goToToday(): void {
        this.viewDate = startOfDay(new Date());
        this.markDirty();
    }

    private isValidPartialDate(text: string): boolean {
        const patterns: Record<string, RegExp> = {
            'YYYY-MM-DD': /^\d{0,4}(-\d{0,2}(-\d{0,2})?)?$/,
            'MM/DD/YYYY': /^\d{0,2}(\/\d{0,2}(\/\d{0,4})?)?$/,
            'DD/MM/YYYY': /^\d{0,2}(\/\d{0,2}(\/\d{0,4})?)?$/,
            'DD-MM-YYYY': /^\d{0,2}(-\d{0,2}(-\d{0,4})?)?$/
        };
        return patterns[this.config.format].test(text);
    }

    private isDateDisabled(date: Date): boolean {
        const day = startOfDay(date);
        if (this.config.minDate && day < startOfDay(this.config.minDate)) return true;
        if (this.config.maxDate && day > startOfDay(this.config.maxDate)) return true;
        return this.config.disabledDates.some((d) => this.isSameDay(day, d));
    }

    private isSameDay(date1: Date, date2: Date): boolean {
        return date1.getFullYear() === date2.getFullYear() &&
               date1.getMonth() === date2.getMonth() &&
               date1.getDate() === date2.getDate();
    }

    private isWeekend(date: Date): boolean {
        const day = date.getDay();
        return day === 0 || day === 6;
    }

    render(): string {
        const { width, height } = this.size;
        const lines = this.mode === 'input' ? this.renderInput(width, height) : this.renderCalendar(width, height);
        this.markClean();
        return fitFrame(lines, width, height);
    }

    // ---- input mode -------------------------------------------------------

    /** The text field content (no brackets or border), exactly `width` cells. */
    private renderField(width: number): string {
        const focused = this.state.focused;
        const arrow = this.theme.isUnicodeSupported() ? '▾' : 'v';
        const textWidth = Math.max(0, width - 2);
        const cells: Cell[] = [];
        const invalid = this.inputText.length > 0 && !this.selectedDate;

        if (this.inputText.length === 0) {
            const placeholder = this.config.format.toLowerCase();
            for (const ch of placeholder) cells.push({ ch, style: { fg: 'textSecondary', dim: true } });
        } else {
            for (const ch of this.inputText) {
                cells.push({ ch, style: invalid ? { fg: 'warning' } : (focused ? { bold: true } : undefined) });
            }
        }
        if (focused) {
            const at = Math.min(this.cursorPosition, cells.length);
            if (at === cells.length) cells.push({ ch: ' ' });
            cells[at] = { ch: cells[at].ch, style: { ...(cells[at].style ?? {}), dim: false, reverse: true } };
        }
        // Keep the cursor visible when the text is wider than the field
        const start = Math.max(0, Math.min(this.cursorPosition + 1, cells.length) - textWidth);
        const visible = cells.slice(start, start + textWidth);
        while (visible.length < textWidth) visible.push({ ch: ' ' });
        const tail = width >= 2 ? ' ' + paint(arrow, { fg: focused ? 'focus' : 'textSecondary' }) : '';
        return AnsiUtils.fit(cellsToString(visible) + tail, width);
    }

    private renderInput(width: number, height: number): string[] {
        const focused = this.state.focused;
        if (height >= 3 && width >= 6) {
            const box = drawBox([' ' + this.renderField(width - 4) + ' '], width, 3, { focused });
            if (height >= 4 && focused) {
                box.push(paint(pickFitting([' ' + this.openHint(), ''], width), { fg: 'textSecondary', dim: true }));
            }
            return box;
        }
        const open = paint('[', { fg: focused ? 'focus' : 'border' });
        const close = paint(']', { fg: focused ? 'focus' : 'border' });
        const line = width >= 4 ? open + this.renderField(width - 2) + close : this.renderField(width);
        const lines = [line];
        if (height >= 2 && focused) {
            lines.push(paint(pickFitting([' ' + this.openHint(), ''], width), { fg: 'textSecondary', dim: true }));
        }
        return lines;
    }

    private openHint(): string {
        return this.theme.isUnicodeSupported() ? 'Enter or ↓ opens the calendar' : 'Enter opens the calendar';
    }

    // ---- calendar mode ----------------------------------------------------

    private gridWidth(): number {
        return 7 * 3 - 1 + (this.config.showWeekNumbers ? 3 : 0);
    }

    private renderCalendar(width: number, height: number): string[] {
        const gridW = this.gridWidth();
        const bordered = width >= gridW + 2 && height >= 9;
        const innerW = bordered ? width - 2 : width;
        const innerH = bordered ? height - 2 : height;

        const header = this.renderHeader(innerW);
        const weekdays = this.padGrid(this.renderWeekdays(), innerW);
        const weeks = this.renderWeeks().map((w) => this.padGrid(w, innerW));
        const unicode = this.theme.isUnicodeSupported();
        const hint = paint(pickFitting(unicode ? [
            '←↑↓→ day · PgUp/PgDn month',
            '←→ day · PgUp/Dn month',
            'PgUp/Dn month',
            ''
        ] : ['arrows: day | PgUp/PgDn: month', 'PgUp/PgDn: month', ''], innerW), { fg: 'textSecondary', dim: true });

        if (width < gridW) {
            // Too narrow for the grid: month and the day under the cursor
            const day = paint(this.formatDate(this.viewDate), { bold: true, reverse: this.state.focused });
            return [header, day];
        }

        const content: string[] = [header];
        if (innerH >= 3) content.push(weekdays);
        const showHint = innerH >= 2 + weeks.length + 1;
        const weekRows = Math.max(0, innerH - content.length - (showHint ? 1 : 0));
        // Show the weeks around the cursor when they don't all fit
        const cursorWeek = this.cursorWeekIndex();
        const firstWeek = Math.max(0, Math.min(cursorWeek - Math.floor(weekRows / 2), weeks.length - weekRows));
        content.push(...weeks.slice(firstWeek, firstWeek + weekRows));
        while (content.length < innerH - (showHint ? 1 : 0)) content.push('');
        if (showHint) content.push(center(hint, innerW));

        if (!bordered) return content;
        const title = this.selectedDate ? this.formatDate(this.selectedDate) : 'Pick a date';
        return drawBox(content, width, height, { title, focused: this.state.focused });
    }

    /** `‹   December 2026   ›` across the inner width. */
    private renderHeader(width: number): string {
        const unicode = this.theme.isUnicodeSupported();
        const prev = unicode ? '‹' : '<';
        const next = unicode ? '›' : '>';
        const title = `${MONTHS[this.viewDate.getMonth()]} ${this.viewDate.getFullYear()}`;
        if (width < 5) return AnsiUtils.fit(title, width);
        const gridW = Math.min(this.gridWidth(), width);
        const offset = Math.floor((width - gridW) / 2);
        const middle = center(paint(title, { bold: true }), Math.max(0, gridW - 2));
        const arrows = { fg: 'textSecondary' as const };
        return ' '.repeat(offset) + paint(prev, arrows) + middle + paint(next, arrows);
    }

    /** Center a grid row (`gridWidth()` cells) in `width`. */
    private padGrid(row: string, width: number): string {
        const gridW = this.gridWidth();
        if (gridW >= width) return row;
        return ' '.repeat(Math.floor((width - gridW) / 2)) + row;
    }

    private weekdayOrder(): number[] {
        return this.config.startOfWeek === 'monday' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    }

    private renderWeekdays(): string {
        const names = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
        const parts: string[] = [];
        if (this.config.showWeekNumbers) parts.push(paint('wk', { fg: 'textSecondary', dim: true }) + ' ');
        const cells = this.weekdayOrder().map((d) => {
            const weekend = (d === 0 || d === 6) && this.config.highlightWeekends;
            return paint(names[d], weekend ? { fg: 'textSecondary', dim: true } : { fg: 'textSecondary', bold: true });
        });
        return parts.join('') + cells.join(' ');
    }

    /** The calendar weeks of the view month: always 6 rows so the height never jumps. */
    private monthMatrix(): Array<Array<Date | null>> {
        const year = this.viewDate.getFullYear();
        const month = this.viewDate.getMonth();
        const first = new Date(year, month, 1);
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const offset = this.config.startOfWeek === 'monday' ? (first.getDay() + 6) % 7 : first.getDay();
        const weeks: Array<Array<Date | null>> = [];
        let day = 1 - offset;
        for (let w = 0; w < 6; w++) {
            const week: Array<Date | null> = [];
            for (let d = 0; d < 7; d++, day++) {
                week.push(day >= 1 && day <= daysInMonth ? new Date(year, month, day) : null);
            }
            weeks.push(week);
        }
        return weeks;
    }

    private cursorWeekIndex(): number {
        const weeks = this.monthMatrix();
        const i = weeks.findIndex((w) => w.some((d) => d && this.isSameDay(d, this.viewDate)));
        return Math.max(0, i);
    }

    private renderWeeks(): string[] {
        const today = new Date();
        const focused = this.state.focused;
        return this.monthMatrix().map((week) => {
            let line = '';
            if (this.config.showWeekNumbers) {
                const firstDay = week.find((d) => d) ?? null;
                line += firstDay
                    ? paint(String(this.getWeekNumber(firstDay)).padStart(2), { fg: 'textSecondary', dim: true }) + ' '
                    : '   ';
            }
            const cells = week.map((date) => {
                if (!date) return '  ';
                const text = String(date.getDate()).padStart(2);
                const style: CellStyle = {};
                const isSelected = !!this.selectedDate && this.isSameDay(date, this.selectedDate);
                const isCursor = this.isSameDay(date, this.viewDate);
                if (this.isDateDisabled(date)) {
                    style.fg = 'textDisabled';
                    style.dim = true;
                    style.strike = true;
                } else if (isSelected) {
                    style.fg = 'primary';
                    style.bold = true;
                } else if (this.config.highlightToday && this.isSameDay(date, today)) {
                    style.fg = 'info';
                    style.bold = true;
                } else if (this.config.highlightWeekends && this.isWeekend(date)) {
                    style.fg = 'textSecondary';
                    style.dim = true;
                }
                if (this.config.highlightToday && this.isSameDay(date, today)) style.underline = true;
                if (isCursor) {
                    // The cursor wins over every other style
                    style.bold = true;
                    style.dim = false;
                    if (focused) style.reverse = true;
                    else style.underline = true;
                }
                return paint(text, style);
            });
            return line + cells.join(' ');
        });
    }

    private getWeekNumber(date: Date): number {
        const d = new Date(date);
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + 4 - (d.getDay() || 7));
        const yearStart = new Date(d.getFullYear(), 0, 1);
        return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    }
}

function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Add months, keeping the day within the target month (Jan 31 + 1 month = Feb 28/29). */
function addMonths(date: Date, months: number): Date {
    const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
    const daysInTarget = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(date.getDate(), daysInTarget));
    return target;
}

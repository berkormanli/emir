import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame } from '../../render-utils';
import { getMouseEvent } from '../../input-manager';
import { Cell, CellStyle, cellsToString, chars, paint, parsePaintColor } from './paint';

export interface TextFormat {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    color?: string;
    backgroundColor?: string;
}

export interface RichTextConfig {
    wordWrap?: boolean;
    lineNumbers?: boolean;
    syntaxHighlighting?: boolean;
    showCursor?: boolean;
    readOnly?: boolean;
    maxLength?: number;
    placeholder?: string;
    autoIndent?: boolean;
    tabSize?: number;
}

interface TextSpan {
    text: string;
    format: TextFormat;
}

interface Line {
    spans: TextSpan[];
    text: string;
}

export class RichTextEditor extends BaseComponent {
    private lines: Line[] = [{ spans: [{ text: '', format: {} }], text: '' }];
    private cursorLine = 0;
    private cursorColumn = 0;
    private selectionStart: { line: number; column: number } | null = null;
    private selectionEnd: { line: number; column: number } | null = null;
    private config: Required<RichTextConfig>;
    private theme: ThemeManager;
    private currentFormat: TextFormat = {};
    private scrollX = 0;
    private scrollY = 0;
    private history: Line[][] = [];
    private historyIndex = -1;
    private clipboard = '';
    /** Visual rows of the last render, used to map mouse positions. */
    private lastRows: VisualRow[] = [];

    constructor(
        id: string,
        position: Position,
        size: Size,
        config: RichTextConfig = {}
    ) {
        super(id, position, size);
        this.config = {
            wordWrap: config.wordWrap ?? true,
            lineNumbers: config.lineNumbers ?? false,
            syntaxHighlighting: config.syntaxHighlighting ?? false,
            showCursor: config.showCursor ?? true,
            readOnly: config.readOnly ?? false,
            maxLength: config.maxLength ?? Infinity,
            placeholder: config.placeholder ?? '',
            autoIndent: config.autoIndent ?? false,
            tabSize: config.tabSize ?? 4
        };
        this.theme = ThemeManager.getInstance();
        this.saveState();
    }

    setText(text: string): void {
        this.lines = this.parseText(text);
        this.cursorLine = 0;
        this.cursorColumn = 0;
        this.scrollX = 0;
        this.scrollY = 0;
        this.clearSelection();
        this.saveState();
        this.markDirty();
    }

    getText(): string {
        return this.lines.map(line => line.spans.map(span => span.text).join('')).join('\n');
    }

    getSelectedText(): string {
        if (!this.hasSelection()) return '';

        const start = this.getSelectionStart();
        const end = this.getSelectionEnd();

        if (start.line === end.line) {
            const line = this.lines[start.line];
            return line.text.substring(start.column, end.column);
        }

        let text = this.lines[start.line].text.substring(start.column);
        for (let i = start.line + 1; i < end.line; i++) {
            text += '\n' + this.lines[i].text;
        }
        text += '\n' + this.lines[end.line].text.substring(0, end.column);

        return text;
    }

    insertText(text: string): void {
        if (this.config.readOnly || !text) return;

        this.deleteSelection();

        const room = this.config.maxLength - this.getText().length;
        if (room <= 0) return;
        if (text.length > room) text = text.slice(0, room);

        if (text.includes('\n')) {
            const parts = text.replace(/\r\n?/g, '\n').split('\n');
            parts.forEach((part, i) => {
                if (i > 0) this.insertNewLine();
                if (part) this.insertText(part);
            });
            return;
        }

        const line = this.lines[this.cursorLine];
        const before = line.text.substring(0, this.cursorColumn);
        const after = line.text.substring(this.cursorColumn);

        const newSpans: TextSpan[] = [];

        if (before) {
            const beforeSpans = this.splitSpanAt(line.spans, this.cursorColumn);
            newSpans.push(...beforeSpans.before);
        }

        newSpans.push({ text, format: { ...this.currentFormat } });

        if (after) {
            const afterSpans = this.splitSpanAt(line.spans, this.cursorColumn);
            newSpans.push(...afterSpans.after);
        }

        this.lines[this.cursorLine] = {
            spans: this.mergeAdjacentSpans(newSpans),
            text: before + text + after
        };

        this.cursorColumn += text.length;
        this.saveState();
        this.markDirty();
    }

    setFormat(format: Partial<TextFormat>): void {
        this.currentFormat = { ...this.currentFormat, ...format };

        if (this.hasSelection()) {
            this.applyFormatToSelection(format);
        }
    }

    undo(): boolean {
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.lines = this.history[this.historyIndex].map(line => ({
                ...line,
                spans: line.spans.map(span => ({ ...span, format: { ...span.format } }))
            }));
            this.clearSelection();
            this.clampCursor();
            this.markDirty();
            return true;
        }
        return false;
    }

    redo(): boolean {
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.lines = this.history[this.historyIndex].map(line => ({
                ...line,
                spans: line.spans.map(span => ({ ...span, format: { ...span.format } }))
            }));
            this.clearSelection();
            this.clampCursor();
            this.markDirty();
            return true;
        }
        return false;
    }

    private clampCursor(): void {
        this.cursorLine = Math.max(0, Math.min(this.cursorLine, this.lines.length - 1));
        this.cursorColumn = Math.max(0, Math.min(this.cursorColumn, this.lines[this.cursorLine].text.length));
    }

    handleInput(input: InputEvent): boolean {
        if (this.config.readOnly) return false;

        if (input.type === 'key') {
            return this.handleKeyInput(input);
        } else if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleKeyInput(input: InputEvent): boolean {
        const isCtrl = input.ctrl || false;
        const isShift = input.shift || false;

        if (isCtrl && !input.alt) {
            switch (input.key) {
                case 'a':
                    this.selectAll();
                    return true;
                case 'c':
                    this.copy();
                    return true;
                case 'x':
                    this.cut();
                    return true;
                case 'v':
                    this.paste();
                    return true;
                case 'z':
                case 'Z':
                    if (isShift) this.redo();
                    else this.undo();
                    return true;
                case 'y':
                    this.redo();
                    return true;
            }
        }

        switch (input.key) {
            case 'enter':
            case 'Return':
                this.insertNewLine();
                return true;

            case 'tab':
                if (isShift || isCtrl) return false;
                this.insertTab();
                return true;

            case 'space':
                if (isCtrl) return false;
                this.insertText(' ');
                return true;

            case 'backspace':
                if (isCtrl) {
                    this.deleteWord();
                } else {
                    this.deleteCharacter(-1);
                }
                return true;

            case 'delete':
                if (isCtrl) {
                    this.deleteWordForward();
                } else {
                    this.deleteCharacter(1);
                }
                return true;

            case 'left':
            case 'ArrowLeft':
                if (isCtrl) {
                    this.moveWord(-1);
                } else {
                    this.moveCursor(-1, isShift);
                }
                return true;

            case 'right':
            case 'ArrowRight':
                if (isCtrl) {
                    this.moveWord(1);
                } else {
                    this.moveCursor(1, isShift);
                }
                return true;

            case 'up':
            case 'ArrowUp':
                this.moveCursorVertical(-1, isShift);
                return true;

            case 'down':
            case 'ArrowDown':
                this.moveCursorVertical(1, isShift);
                return true;

            case 'home':
                this.moveToLineStart(isShift);
                return true;

            case 'end':
                this.moveToLineEnd(isShift);
                return true;

            case 'pageup':
                this.movePage(-1, isShift);
                return true;

            case 'pagedown':
                this.movePage(1, isShift);
                return true;

            default:
                if (input.key && [...input.key].length === 1 && !isCtrl && !input.alt) {
                    this.insertText(input.key);
                    return true;
                }
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = getMouseEvent(input);
        if (!mouse) return false;

        if (mouse.action === 'scroll') {
            this.moveCursorVertical(mouse.button === 'wheel-up' ? -3 : 3, false);
            return true;
        }

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        if (x < 0 || y < 0 || x >= this.size.width || y >= this.size.height) return false;

        const { gutter } = this.layout();
        const row = this.lastRows[this.scrollY + y] ?? this.lastRows[this.lastRows.length - 1];
        if (!row) return false;

        // Find the string index under the column
        const target = Math.max(0, x - gutter + (this.config.wordWrap ? 0 : this.scrollX));
        const text = this.lines[row.line].text;
        const segStart = Math.min(row.end, row.start + (row.skipLead ? 1 : 0));
        let column = row.end;
        let col = 0;
        for (const c of chars(text.slice(segStart, row.end))) {
            if (col + c.w > target) {
                column = segStart + c.index;
                break;
            }
            col += c.w;
        }

        if (mouse.action === 'press' && mouse.button === 'left') {
            this.cursorLine = row.line;
            this.cursorColumn = column;
            this.selectionStart = { line: row.line, column };
            this.selectionEnd = null;
            this.markDirty();
            return true;
        }
        if ((mouse.action === 'drag' || mouse.action === 'move') && this.selectionStart) {
            this.cursorLine = row.line;
            this.cursorColumn = column;
            this.selectionEnd = { line: row.line, column };
            this.markDirty();
            return true;
        }
        if (mouse.action === 'release' && this.selectionStart && !this.selectionEnd) {
            this.selectionStart = null;
            return true;
        }
        return false;
    }

    private insertNewLine(): void {
        if (this.config.readOnly) return;
        this.deleteSelection();
        if (this.getText().length >= this.config.maxLength) return;
        const line = this.lines[this.cursorLine];
        const before = line.text.substring(0, this.cursorColumn);
        const after = line.text.substring(this.cursorColumn);

        let indent = '';
        if (this.config.autoIndent) {
            const match = before.match(/^(\s*)/);
            if (match) {
                indent = match[1];
            }
        }

        const beforeSpans = this.splitSpanAt(line.spans, this.cursorColumn);
        const afterSpans = this.splitSpanAt(line.spans, this.cursorColumn);

        this.lines[this.cursorLine] = {
            spans: beforeSpans.before,
            text: before
        };

        const newLine: Line = {
            spans: indent ? [{ text: indent, format: {} }, ...afterSpans.after] : afterSpans.after,
            text: indent + after
        };

        this.lines.splice(this.cursorLine + 1, 0, newLine);
        this.cursorLine++;
        this.cursorColumn = indent.length;

        this.saveState();
        this.markDirty();
    }

    private insertTab(): void {
        const spaces = ' '.repeat(this.config.tabSize);
        this.insertText(spaces);
    }

    private deleteCharacter(direction: number): void {
        if (this.hasSelection()) {
            this.deleteSelection();
            return;
        }

        if (direction === -1) {
            if (this.cursorColumn === 0) {
                if (this.cursorLine === 0) return;

                const prevLine = this.lines[this.cursorLine - 1];
                const currentLine = this.lines[this.cursorLine];

                this.cursorColumn = prevLine.text.length;
                this.cursorLine--;

                this.lines[this.cursorLine] = {
                    spans: this.mergeAdjacentSpans([...prevLine.spans, ...currentLine.spans]),
                    text: prevLine.text + currentLine.text
                };

                this.lines.splice(this.cursorLine + 1, 1);
            } else {
                this.deleteAtPosition(this.cursorLine, this.cursorColumn - 1, 1);
                this.cursorColumn--;
            }
        } else {
            if (this.cursorColumn >= this.lines[this.cursorLine].text.length) {
                if (this.cursorLine >= this.lines.length - 1) return;

                const nextLine = this.lines[this.cursorLine + 1];
                const currentLine = this.lines[this.cursorLine];

                this.lines[this.cursorLine] = {
                    spans: this.mergeAdjacentSpans([...currentLine.spans, ...nextLine.spans]),
                    text: currentLine.text + nextLine.text
                };

                this.lines.splice(this.cursorLine + 1, 1);
            } else {
                this.deleteAtPosition(this.cursorLine, this.cursorColumn, 1);
            }
        }

        this.saveState();
        this.markDirty();
    }

    private deleteWord(): void {
        const line = this.lines[this.cursorLine];
        const text = line.text;
        let newColumn = this.cursorColumn;

        if (newColumn > 0 && /\s/.test(text[newColumn - 1])) {
            while (newColumn > 0 && /\s/.test(text[newColumn - 1])) {
                newColumn--;
            }
        }

        while (newColumn > 0 && !/\s/.test(text[newColumn - 1])) {
            newColumn--;
        }

        if (newColumn < this.cursorColumn) {
            this.deleteAtPosition(this.cursorLine, newColumn, this.cursorColumn - newColumn);
            this.cursorColumn = newColumn;
            this.saveState();
            this.markDirty();
        }
    }

    private deleteWordForward(): void {
        const line = this.lines[this.cursorLine];
        const text = line.text;
        let newColumn = this.cursorColumn;

        if (newColumn < text.length && /\s/.test(text[newColumn])) {
            while (newColumn < text.length && /\s/.test(text[newColumn])) {
                newColumn++;
            }
        }

        while (newColumn < text.length && !/\s/.test(text[newColumn])) {
            newColumn++;
        }

        if (newColumn > this.cursorColumn) {
            this.deleteAtPosition(this.cursorLine, this.cursorColumn, newColumn - this.cursorColumn);
            this.saveState();
            this.markDirty();
        }
    }

    private deleteSelection(): void {
        if (!this.hasSelection()) return;

        const start = this.getSelectionStart();
        const end = this.getSelectionEnd();

        if (start.line === end.line) {
            const line = this.lines[start.line];
            const newText = line.text.substring(0, start.column) + line.text.substring(end.column);
            const newSpans = this.deleteFromSpans(line.spans, start.column, end.column - start.column);
            this.lines[start.line] = { spans: newSpans, text: newText };
        } else {
            const firstLine = this.lines[start.line];
            const lastLine = this.lines[end.line];

            const newSpans = [
                ...this.deleteFromSpans(firstLine.spans, start.column, firstLine.text.length - start.column),
                ...this.deleteFromSpans(lastLine.spans, 0, end.column)
            ];

            const newText = firstLine.text.substring(0, start.column) + lastLine.text.substring(end.column);

            this.lines[start.line] = { spans: newSpans, text: newText };
            this.lines.splice(start.line + 1, end.line - start.line);
        }

        this.cursorLine = start.line;
        this.cursorColumn = start.column;
        this.clearSelection();
        this.saveState();
        this.markDirty();
    }

    /** Before a cursor move: anchor a selection (Shift) or drop it. */
    private beginMove(shift: boolean): void {
        if (shift) {
            if (!this.selectionStart) this.selectionStart = { line: this.cursorLine, column: this.cursorColumn };
        } else {
            this.clearSelection();
        }
    }

    /** After a cursor move: extend the selection to the cursor (Shift). */
    private endMove(shift: boolean): void {
        if (shift) this.selectionEnd = { line: this.cursorLine, column: this.cursorColumn };
        this.markDirty();
    }

    private moveCursor(direction: number, shift: boolean): void {
        this.beginMove(shift);
        if (direction < 0 && this.cursorColumn > 0) {
            this.cursorColumn--;
        } else if (direction > 0 && this.cursorColumn < this.lines[this.cursorLine].text.length) {
            this.cursorColumn++;
        } else if (direction < 0 && this.cursorLine > 0) {
            this.cursorLine--;
            this.cursorColumn = this.lines[this.cursorLine].text.length;
        } else if (direction > 0 && this.cursorLine < this.lines.length - 1) {
            this.cursorLine++;
            this.cursorColumn = 0;
        }

        this.endMove(shift);
    }

    private moveCursorVertical(direction: number, shift: boolean): void {
        this.beginMove(shift);
        const newLine = Math.max(0, Math.min(this.lines.length - 1, this.cursorLine + direction));
        const targetColumn = Math.min(this.cursorColumn, this.lines[newLine].text.length);

        this.cursorLine = newLine;
        this.cursorColumn = targetColumn;

        this.endMove(shift);
    }

    private moveWord(direction: number): void {
        const text = this.lines[this.cursorLine].text;
        let newColumn = this.cursorColumn;

        if (direction < 0) {
            if (newColumn > 0) {
                newColumn--;
                while (newColumn > 0 && /\s/.test(text[newColumn])) {
                    newColumn--;
                }
                while (newColumn > 0 && !/\s/.test(text[newColumn])) {
                    newColumn--;
                }
                if (newColumn < text.length && !/\s/.test(text[newColumn])) {
                    newColumn++;
                }
            }
        } else {
            if (newColumn < text.length) {
                while (newColumn < text.length && !/\s/.test(text[newColumn])) {
                    newColumn++;
                }
                while (newColumn < text.length && /\s/.test(text[newColumn])) {
                    newColumn++;
                }
            }
        }

        this.cursorColumn = newColumn;
        this.clearSelection();
        this.markDirty();
    }

    private moveToLineStart(shift: boolean): void {
        this.beginMove(shift);
        this.cursorColumn = 0;
        this.endMove(shift);
    }

    private moveToLineEnd(shift: boolean): void {
        this.beginMove(shift);
        this.cursorColumn = this.lines[this.cursorLine].text.length;
        this.endMove(shift);
    }

    private movePage(direction: number, shift: boolean): void {
        this.moveCursorVertical(direction * (this.size.height - 2), shift);
    }

    private selectAll(): void {
        this.selectionStart = { line: 0, column: 0 };
        this.selectionEnd = { line: this.lines.length - 1, column: this.lines[this.lines.length - 1].text.length };
        this.cursorLine = this.selectionEnd.line;
        this.cursorColumn = this.selectionEnd.column;
        this.markDirty();
    }

    /** Copy the selection to the editor's own clipboard (there is no system clipboard access). */
    private copy(): void {
        if (this.hasSelection()) {
            this.clipboard = this.getSelectedText();
        }
    }

    private cut(): void {
        if (this.hasSelection()) {
            this.copy();
            this.deleteSelection();
        }
    }

    private paste(): void {
        if (this.clipboard) this.insertText(this.clipboard);
    }

    private hasSelection(): boolean {
        return this.selectionStart !== null && this.selectionEnd !== null;
    }

    private getSelectionStart(): { line: number; column: number } {
        if (!this.selectionStart || !this.selectionEnd) {
            return { line: this.cursorLine, column: this.cursorColumn };
        }

        if (this.selectionStart.line < this.selectionEnd.line ||
            (this.selectionStart.line === this.selectionEnd.line && this.selectionStart.column <= this.selectionEnd.column)) {
            return this.selectionStart;
        } else {
            return this.selectionEnd;
        }
    }

    private getSelectionEnd(): { line: number; column: number } {
        if (!this.selectionStart || !this.selectionEnd) {
            return { line: this.cursorLine, column: this.cursorColumn };
        }

        if (this.selectionStart.line > this.selectionEnd.line ||
            (this.selectionStart.line === this.selectionEnd.line && this.selectionStart.column > this.selectionEnd.column)) {
            return this.selectionStart;
        } else {
            return this.selectionEnd;
        }
    }

    private clearSelection(): void {
        this.selectionStart = null;
        this.selectionEnd = null;
    }

    private parseText(text: string): Line[] {
        const lines = text.split('\n');
        return lines.map(line => ({
            text: line,
            spans: [{ text: line, format: {} }]
        }));
    }

    private splitSpanAt(spans: TextSpan[], position: number): { before: TextSpan[]; after: TextSpan[] } {
        const before: TextSpan[] = [];
        const after: TextSpan[] = [];
        let currentPos = 0;

        for (const span of spans) {
            if (currentPos + span.text.length <= position) {
                before.push(span);
            } else if (currentPos >= position) {
                after.push(span);
            } else {
                const beforeText = span.text.substring(0, position - currentPos);
                const afterText = span.text.substring(position - currentPos);
                before.push({ text: beforeText, format: { ...span.format } });
                after.push({ text: afterText, format: { ...span.format } });
            }
            currentPos += span.text.length;
        }

        return { before, after };
    }

    private mergeAdjacentSpans(spans: TextSpan[]): TextSpan[] {
        if (spans.length === 0) return [];

        const merged: TextSpan[] = [spans[0]];

        for (let i = 1; i < spans.length; i++) {
            const last = merged[merged.length - 1];
            const current = spans[i];

            if (JSON.stringify(last.format) === JSON.stringify(current.format)) {
                last.text += current.text;
            } else {
                merged.push(current);
            }
        }

        return merged;
    }

    private deleteFromSpans(spans: TextSpan[], position: number, length: number): TextSpan[] {
        const result: TextSpan[] = [];
        let currentPos = 0;

        for (const span of spans) {
            const spanEnd = currentPos + span.text.length;

            if (spanEnd <= position || currentPos >= position + length) {
                result.push(span);
            } else {
                const beforeLength = Math.max(0, position - currentPos);
                const afterStart = Math.min(span.text.length, position + length - currentPos);

                if (beforeLength > 0) {
                    result.push({
                        text: span.text.substring(0, beforeLength),
                        format: { ...span.format }
                    });
                }

                if (afterStart < span.text.length) {
                    result.push({
                        text: span.text.substring(afterStart),
                        format: { ...span.format }
                    });
                }
            }

            currentPos = spanEnd;
        }

        return this.mergeAdjacentSpans(result);
    }

    private deleteAtPosition(line: number, column: number, length: number): void {
        const currentLine = this.lines[line];
        const newSpans = this.deleteFromSpans(currentLine.spans, column, length);
        const newText = currentLine.text.substring(0, column) +
                       currentLine.text.substring(column + length);

        this.lines[line] = { spans: newSpans, text: newText };
    }

    private applyFormatToSelection(format: Partial<TextFormat>): void {
        if (!this.hasSelection()) return;

        const start = this.getSelectionStart();
        const end = this.getSelectionEnd();

        if (start.line === end.line) {
            const line = this.lines[start.line];
            const newSpans = this.applyFormatToSpans(line.spans, start.column, end.column - start.column, format);
            this.lines[start.line] = { ...line, spans: newSpans };
        } else {
            for (let i = start.line; i <= end.line; i++) {
                const line = this.lines[i];
                let startCol = i === start.line ? start.column : 0;
                let endCol = i === end.line ? end.column : line.text.length;
                const newSpans = this.applyFormatToSpans(line.spans, startCol, endCol - startCol, format);
                this.lines[i] = { ...line, spans: newSpans };
            }
        }

        this.saveState();
        this.markDirty();
    }

    private applyFormatToSpans(spans: TextSpan[], position: number, length: number, format: Partial<TextFormat>): TextSpan[] {
        const result: TextSpan[] = [];
        let currentPos = 0;

        for (const span of spans) {
            const spanEnd = currentPos + span.text.length;

            if (spanEnd <= position || currentPos >= position + length) {
                result.push(span);
            } else {
                const beforeLength = Math.max(0, position - currentPos);
                const afterStart = Math.min(span.text.length, position + length - currentPos);

                if (beforeLength > 0) {
                    result.push({
                        text: span.text.substring(0, beforeLength),
                        format: { ...span.format }
                    });
                }

                const formatLength = Math.min(span.text.length - beforeLength, length);
                if (formatLength > 0) {
                    result.push({
                        text: span.text.substring(beforeLength, beforeLength + formatLength),
                        format: { ...span.format, ...format }
                    });
                }

                if (afterStart < span.text.length) {
                    result.push({
                        text: span.text.substring(afterStart),
                        format: { ...span.format }
                    });
                }
            }

            currentPos = spanEnd;
        }

        return this.mergeAdjacentSpans(result);
    }

    private saveState(): void {
        this.history = this.history.slice(0, this.historyIndex + 1);
        this.history.push(this.lines.map(line => ({
            ...line,
            spans: line.spans.map(span => ({ text: span.text, format: { ...span.format } }))
        })));
        this.historyIndex++;

        if (this.history.length > 100) {
            this.history.shift();
            this.historyIndex--;
        }
    }


    // ---- layout and rendering ---------------------------------------------

    /** Gutter (line numbers + ` │ `) and text area widths. */
    private layout(): { digits: number; gutter: number; textWidth: number } {
        const digits = this.config.lineNumbers ? Math.max(2, String(this.lines.length).length) : 0;
        const gutter = this.config.lineNumbers && this.size.width > digits + 4 ? digits + 3 : 0;
        return { digits, gutter, textWidth: Math.max(1, this.size.width - gutter) };
    }

    /**
     * Split a line into rows of at most `width` cells, breaking after spaces
     * where possible. A space where a row breaks starts the next row but is
     * not drawn there (`skipLead`), unless the cursor is on it.
     */
    private wrapLine(text: string, width: number): Array<{ start: number; end: number; skipLead: boolean }> {
        const cs = chars(text);
        const segments: Array<{ start: number; end: number; skipLead: boolean }> = [];
        let s = 0;
        let skipLead = false;
        while (s < cs.length) {
            let used = 0;
            let e = skipLead ? s + 1 : s;
            let lastSpace = -1;
            while (e < cs.length && used + cs[e].w <= width) {
                if (cs[e].ch === ' ') lastSpace = e;
                used += cs[e].w;
                e++;
            }
            let nextSkip = false;
            if (e < cs.length) {
                if (cs[e].ch === ' ') nextSkip = true;
                else if (lastSpace > s && lastSpace + 1 < e) e = lastSpace + 1;
            }
            if (e === s) e = s + 1;
            segments.push({ start: cs[s].index, end: e < cs.length ? cs[e].index : text.length, skipLead });
            skipLead = nextSkip;
            s = e;
        }
        if (segments.length === 0) segments.push({ start: 0, end: 0, skipLead: false });
        return segments;
    }

    /** The visual rows of the document (one per logical line without word wrap). */
    private buildRows(textWidth: number): VisualRow[] {
        const rows: VisualRow[] = [];
        for (let i = 0; i < this.lines.length; i++) {
            const text = this.lines[i].text;
            if (!this.config.wordWrap) {
                rows.push({ line: i, start: 0, end: text.length, first: true, last: true, skipLead: false });
                continue;
            }
            const segments = this.wrapLine(text, textWidth);
            segments.forEach((seg, k) => rows.push({ ...seg, line: i, first: k === 0, last: k === segments.length - 1 }));
            // A cursor after a full last row goes on a row of its own
            const lastRow = rows[rows.length - 1];
            if (i === this.cursorLine && this.cursorColumn === text.length && text.length > 0 &&
                AnsiUtils.visibleLength(text.slice(lastRow.start, lastRow.end)) >= textWidth) {
                lastRow.last = false;
                rows.push({ line: i, start: text.length, end: text.length, first: false, last: true, skipLead: false });
            }
        }
        return rows;
    }

    private cursorRowIndex(rows: VisualRow[]): number {
        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            if (row.line !== this.cursorLine) continue;
            if (this.cursorColumn >= row.start && (this.cursorColumn < row.end || (row.last && this.cursorColumn <= row.end))) return r;
        }
        return Math.max(0, rows.findIndex((row) => row.line === this.cursorLine));
    }

    /** Scroll so the cursor is visible. */
    private ensureCursorVisible(rows: VisualRow[], textWidth: number): void {
        const height = Math.max(1, this.size.height);
        const cursorRow = this.cursorRowIndex(rows);
        if (cursorRow < this.scrollY) this.scrollY = cursorRow;
        if (cursorRow >= this.scrollY + height) this.scrollY = cursorRow - height + 1;
        this.scrollY = Math.max(0, Math.min(this.scrollY, Math.max(0, rows.length - height)));

        if (this.config.wordWrap) {
            this.scrollX = 0;
            return;
        }
        const text = this.lines[this.cursorLine]?.text ?? '';
        const cursorCol = AnsiUtils.visibleLength(text.slice(0, this.cursorColumn));
        if (cursorCol < this.scrollX) this.scrollX = Math.max(0, cursorCol - Math.floor(textWidth / 4));
        if (cursorCol >= this.scrollX + textWidth) this.scrollX = cursorCol - textWidth + 1;
    }

    /** The format of each character of a line, by string index. */
    private formatsOf(line: Line): TextFormat[] {
        const formats: TextFormat[] = [];
        for (const span of line.spans) {
            for (let k = 0; k < span.text.length; k++) formats.push(span.format);
        }
        return formats;
    }

    private styleFor(format: TextFormat | undefined): CellStyle | undefined {
        if (!format) return undefined;
        const style: CellStyle = {};
        if (format.bold) style.bold = true;
        if (format.italic) style.italic = true;
        if (format.underline) style.underline = true;
        if (format.strikethrough) style.strike = true;
        const fg = parsePaintColor(format.color);
        const bg = parsePaintColor(format.backgroundColor);
        if (fg !== undefined) style.fg = fg;
        if (bg !== undefined) style.bg = bg;
        return Object.keys(style).length ? style : undefined;
    }

    private isSelected(line: number, column: number): boolean {
        if (!this.hasSelection()) return false;
        const start = this.getSelectionStart();
        const end = this.getSelectionEnd();
        if (line < start.line || line > end.line) return false;
        if (line === start.line && column < start.column) return false;
        if (line === end.line && column >= end.column) return false;
        return true;
    }

    render(): string {
        const { width, height } = this.size;
        const { digits, gutter, textWidth } = this.layout();
        const rows = this.buildRows(textWidth);
        this.ensureCursorVisible(rows, textWidth);
        this.lastRows = rows;

        const focused = this.state.focused;
        const showCursor = this.config.showCursor && focused && !this.config.readOnly;
        const unicode = this.theme.isUnicodeSupported();
        const bar = unicode ? '│' : '|';
        const isEmpty = this.lines.length === 1 && this.lines[0].text.length === 0;
        const out: string[] = [];

        for (let r = 0; r < height; r++) {
            const row = rows[this.scrollY + r];
            let prefix = '';
            if (gutter > 0) {
                const isCurrent = row && row.line === this.cursorLine;
                const number = row && row.first ? String(row.line + 1).padStart(digits) : ' '.repeat(digits);
                prefix = paint(number, isCurrent && focused ? { fg: 'textPrimary', bold: true } : { fg: 'textSecondary', dim: true }) +
                    ' ' + paint(bar, { fg: 'border' }) + ' ';
            }
            if (!row) {
                out.push(prefix);
                continue;
            }

            const cells: Cell[] = [];
            if (isEmpty && this.config.placeholder) {
                for (const c of chars(this.config.placeholder)) cells.push({ ch: c.ch, style: { fg: 'textSecondary', dim: true, italic: true } });
                if (showCursor) cells[0] = { ch: cells[0].ch, style: { reverse: true } };
            } else {
                cells.push(...this.rowCells(row, textWidth, showCursor));
            }
            out.push(prefix + cellsToString(cells));
        }

        this.markClean();
        return fitFrame(out, width, height);
    }

    /** The cells of one visual row, clipped to the text area (horizontal scroll without wrap). */
    private rowCells(row: VisualRow, textWidth: number, showCursor: boolean): Cell[] {
        const line = this.lines[row.line];
        const formats = this.formatsOf(line);
        const segment = chars(line.text.slice(row.start, row.end));
        const cells: Cell[] = [];
        const selectionStyle: CellStyle = { bg: 'selection', fg: 'selectionText' };

        for (const c of segment) {
            const index = row.start + c.index;
            const cursorHere = showCursor && row.line === this.cursorLine && index === this.cursorColumn;
            if (row.skipLead && c.index === 0 && !cursorHere) continue;
            let style = this.styleFor(formats[index]);
            if (this.isSelected(row.line, index)) style = { ...(style ?? {}), ...selectionStyle };
            if (showCursor && row.line === this.cursorLine && index === this.cursorColumn) style = { ...(style ?? {}), reverse: true };
            cells.push({ ch: c.ch, style });
            if (c.w === 2) cells.push({ ch: '' });
        }
        // End of line: cursor cell, or a selected cell standing for the line break
        if (row.last) {
            const atEnd = showCursor && row.line === this.cursorLine && this.cursorColumn === line.text.length;
            const breakSelected = this.hasSelection() && this.isSelected(row.line, line.text.length) && row.line < this.getSelectionEnd().line;
            if (atEnd) cells.push({ ch: ' ', style: { reverse: true } });
            else if (breakSelected) cells.push({ ch: ' ', style: selectionStyle });
        }

        // Horizontal scroll (only without word wrap)
        let visible = cells;
        if (!this.config.wordWrap) {
            visible = cells.slice(this.scrollX, this.scrollX + textWidth);
            // Don't show half of a wide character at the edges
            if (visible[0]?.ch === '') visible[0] = { ch: ' ' };
            const lastIndex = this.scrollX + textWidth - 1;
            if (cells[lastIndex + 1]?.ch === '' && visible.length === textWidth) visible[visible.length - 1] = { ch: ' ' };
            const more = { fg: 'textSecondary' as const, dim: true };
            const unicode = this.theme.isUnicodeSupported();
            if (this.scrollX > 0 && visible.length > 0 && !visible[0].style?.reverse) visible[0] = { ch: unicode ? '‹' : '<', style: more };
            if (cells.length > this.scrollX + textWidth && visible.length === textWidth && !visible[textWidth - 1].style?.reverse) {
                visible[textWidth - 1] = { ch: unicode ? '›' : '>', style: more };
            }
        }
        return visible.filter((c) => c.ch !== '');
    }
}

interface VisualRow {
    line: number;
    /** String index range of the logical line shown on this row. */
    start: number;
    end: number;
    /** First row of the logical line (gets the line number). */
    first: boolean;
    /** Last row of the logical line. */
    last: boolean;
    /** The row starts with the space it was wrapped at, which is not drawn. */
    skipLead: boolean;
}

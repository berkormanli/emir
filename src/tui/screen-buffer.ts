import { AnsiUtils } from './ansi-utils';

/**
 * One terminal cell: the character shown and the SGR style prefix active
 * for it. A wide character occupies its cell plus a continuation cell whose
 * `char` is the empty string.
 */
export interface Cell {
    char: string;
    style: string;
}

/**
 * Statistics about the last diff, useful for benchmarks and tests.
 */
export interface DiffStats {
    /** Cells that changed since the previous frame. */
    changedCells: number;
    /** Runs of adjacent changed cells written (one cursor move each). */
    runs: number;
    /** Length of the generated escape-sequence output. */
    bytes: number;
}

const SGR_PATTERN = /^\x1b\[([0-9;]*)m/;
const OTHER_ESCAPE_PATTERN = new RegExp('^(?:' + AnsiUtils.ANSI_PATTERN.source + ')');

/**
 * Off-screen grid of styled cells.
 *
 * Components render to strings; `write()` places those strings into the
 * grid, tracking ANSI color/style codes per cell. `diff()` compares the grid
 * with the previous frame and produces the minimal output needed to update
 * the terminal, so only changed portions of the screen are redrawn.
 *
 * Cells are allocated once per size and reused between frames (the buffer
 * keeps a front and back grid and swaps them), so steady-state rendering does
 * not allocate per cell.
 */
export class ScreenBuffer {
    private width: number;
    private height: number;
    private front: Cell[][];
    private back: Cell[][];
    private hasPrevious: boolean;
    private lastStats: DiffStats;

    constructor(width: number, height: number) {
        this.width = Math.max(0, Math.floor(width));
        this.height = Math.max(0, Math.floor(height));
        this.front = ScreenBuffer.allocate(this.width, this.height);
        this.back = ScreenBuffer.allocate(this.width, this.height);
        this.hasPrevious = false;
        this.lastStats = { changedCells: 0, runs: 0, bytes: 0 };
    }

    private static allocate(width: number, height: number): Cell[][] {
        const grid: Cell[][] = new Array(height);
        for (let y = 0; y < height; y++) {
            const row: Cell[] = new Array(width);
            for (let x = 0; x < width; x++) {
                row[x] = { char: ' ', style: '' };
            }
            grid[y] = row;
        }
        return grid;
    }

    /**
     * Buffer width in columns.
     */
    getWidth(): number {
        return this.width;
    }

    /**
     * Buffer height in rows.
     */
    getHeight(): number {
        return this.height;
    }

    /**
     * Change the buffer size. The next `diff()` redraws everything.
     */
    resize(width: number, height: number): void {
        width = Math.max(0, Math.floor(width));
        height = Math.max(0, Math.floor(height));
        if (width === this.width && height === this.height) return;
        this.width = width;
        this.height = height;
        this.front = ScreenBuffer.allocate(width, height);
        this.back = ScreenBuffer.allocate(width, height);
        this.hasPrevious = false;
    }

    /**
     * Blank the frame being drawn (the previous frame is kept for diffing).
     */
    clear(): void {
        for (let y = 0; y < this.height; y++) {
            const row = this.back[y];
            for (let x = 0; x < this.width; x++) {
                const cell = row[x];
                cell.char = ' ';
                cell.style = '';
            }
        }
    }

    /**
     * Forget the previous frame so the next `diff()` redraws every cell.
     */
    invalidate(): void {
        this.hasPrevious = false;
    }

    /**
     * Draw text at a 0-based position. `\n` continues on the next row at the
     * same starting column. Output outside the buffer (or outside `clip`) is
     * discarded.
     */
    write(
        x: number,
        y: number,
        text: string,
        clip?: { x: number; y: number; width: number; height: number }
    ): void {
        const minX = Math.max(0, clip ? clip.x : 0);
        const minY = Math.max(0, clip ? clip.y : 0);
        const maxX = Math.min(this.width, clip ? clip.x + clip.width : this.width);
        const maxY = Math.min(this.height, clip ? clip.y + clip.height : this.height);

        let col = Math.floor(x);
        let row = Math.floor(y);
        let style = '';
        let i = 0;

        while (i < text.length) {
            const rest = text.slice(i, i + 64);
            if (text[i] === '\x1b') {
                const sgr = SGR_PATTERN.exec(rest);
                if (sgr) {
                    const params = sgr[1];
                    style = params === '' || params === '0' ? '' : style + sgr[0];
                    i += sgr[0].length;
                    continue;
                }
                const other = OTHER_ESCAPE_PATTERN.exec(rest);
                // Cursor movement and other control sequences are not
                // meaningful inside a cell grid; skip them.
                i += other ? other[0].length : 1;
                continue;
            }

            if (text[i] === '\n') {
                row++;
                col = Math.floor(x);
                i++;
                continue;
            }
            if (text[i] === '\r') {
                col = Math.floor(x);
                i++;
                continue;
            }

            const codePoint = text.codePointAt(i)!;
            const char = String.fromCodePoint(codePoint);
            i += char.length;
            const w = AnsiUtils.charWidth(codePoint);

            if (w === 0) {
                // Combining mark: attach to the previous cell
                if (row >= minY && row < maxY && col - 1 >= minX && col - 1 < maxX) {
                    this.back[row][col - 1].char += char;
                }
                continue;
            }

            if (row >= minY && row < maxY) {
                if (col >= minX && col + w - 1 < maxX) {
                    const cell = this.back[row][col];
                    cell.char = char;
                    cell.style = style;
                    if (w === 2) {
                        const cont = this.back[row][col + 1];
                        cont.char = '';
                        cont.style = style;
                    }
                }
            }
            col += w;
        }
    }

    /**
     * Read a cell of the frame being drawn.
     */
    getCell(x: number, y: number): Cell | undefined {
        return this.back[y]?.[x];
    }

    /**
     * The frame being drawn as plain text lines (styles removed).
     */
    getLines(): string[] {
        return this.back.map(row => row.map(cell => cell.char).join(''));
    }

    /**
     * The frame being drawn as lines that keep their ANSI styling, each
     * exactly `width` columns wide.
     */
    getStyledLines(): string[] {
        return this.back.map(row => {
            let out = '';
            let current = '';
            for (const cell of row) {
                if (cell.char === '') continue; // continuation of a wide character
                if (cell.style !== current) {
                    if (current) out += AnsiUtils.reset();
                    out += cell.style;
                    current = cell.style;
                }
                out += cell.char;
            }
            if (current) out += AnsiUtils.reset();
            return out;
        });
    }

    /**
     * Fill a rectangle of the frame being drawn with a character and style.
     */
    fill(x: number, y: number, width: number, height: number, char: string = ' ', style: string = ''): void {
        const x0 = Math.max(0, Math.floor(x));
        const y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(this.width, Math.floor(x + width));
        const y1 = Math.min(this.height, Math.floor(y + height));
        for (let row = y0; row < y1; row++) {
            for (let col = x0; col < x1; col++) {
                const cell = this.back[row][col];
                cell.char = char;
                cell.style = style;
            }
        }
    }

    /**
     * Compare the drawn frame with the previous one and return the output
     * that updates the terminal (cursor moves use 1-based coordinates).
     * The drawn frame then becomes the previous frame.
     */
    diff(): string {
        let out = '';
        let changedCells = 0;
        let runs = 0;

        for (let y = 0; y < this.height; y++) {
            const next = this.back[y];
            const prev = this.front[y];
            let x = 0;
            while (x < this.width) {
                if (this.hasPrevious && next[x].char === prev[x].char && next[x].style === prev[x].style) {
                    x++;
                    continue;
                }

                // Start a run of changed cells. A run includes the cell before
                // a wide-character continuation so the glyph is redrawn whole.
                let start = x;
                if (next[start].char === '' && start > 0) start--;
                out += AnsiUtils.moveCursor(start + 1, y + 1);
                runs++;

                let currentStyle: string | null = null;
                let end = start;
                while (end < this.width) {
                    const cell = next[end];
                    const unchanged = this.hasPrevious && cell.char === prev[end].char && cell.style === prev[end].style;
                    // Stop at the first unchanged cell, but never in the middle of a wide character
                    if (unchanged && end > x && cell.char !== '') break;
                    if (cell.style !== currentStyle) {
                        out += AnsiUtils.reset() + cell.style;
                        currentStyle = cell.style;
                    }
                    out += cell.char;
                    changedCells++;
                    end++;
                }
                x = end;
            }
        }

        if (out) {
            out += AnsiUtils.reset();
        }

        // Swap buffers: the drawn frame becomes the previous frame, and the
        // old previous frame is reused for the next draw.
        const tmp = this.front;
        this.front = this.back;
        this.back = tmp;
        // Start the next frame from the current content so partial redraws work
        for (let y = 0; y < this.height; y++) {
            const src = this.front[y];
            const dst = this.back[y];
            for (let x = 0; x < this.width; x++) {
                dst[x].char = src[x].char;
                dst[x].style = src[x].style;
            }
        }
        this.hasPrevious = true;

        this.lastStats = { changedCells, runs, bytes: out.length };
        return out;
    }

    /**
     * Statistics from the most recent `diff()`.
     */
    getLastDiffStats(): DiffStats {
        return { ...this.lastStats };
    }
}

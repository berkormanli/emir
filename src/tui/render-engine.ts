import { AnsiUtils } from './ansi-utils.js';
import { TerminalController } from './terminal-controller.js';
import type { Component } from './types.js';

/**
 * Dirty region for tracking areas that need re-rendering
 */
export interface DirtyRegion {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface StyledCell {
    char: string;
    style: string;
}

const SGR_REGEX = /^\x1b\[([0-9;]*)m/;
const OTHER_ANSI_REGEX = new RegExp(`^(?:${AnsiUtils.ANSI_PATTERN.source})`);

/**
 * Render buffer containing the current ANSI-aware screen state.
 */
export class RenderBuffer {
    private buffer: StyledCell[][];
    private width: number;
    private height: number;

    constructor(width: number, height: number) {
        this.width = Number.isFinite(width) ? Math.max(0, Math.floor(width)) : 0;
        this.height = Number.isFinite(height) ? Math.max(0, Math.floor(height)) : 0;
        this.buffer = RenderBuffer.allocate(this.width, this.height);
    }

    private static allocate(width: number, height: number): StyledCell[][] {
        const grid: StyledCell[][] = new Array(height);
        for (let y = 0; y < height; y++) {
            const row: StyledCell[] = new Array(width);
            for (let x = 0; x < width; x++) {
                row[x] = { char: ' ', style: '' };
            }
            grid[y] = row;
        }
        return grid;
    }

    /**
     * Write text (preserving ANSI SGR styles) to the buffer at a specific position.
     */
    write(x: number, y: number, text: string): void {
        let col = Math.floor(x);
        let row = Math.floor(y);
        if (row >= this.height || col >= this.width) return;

        let style = '';
        let i = 0;
        while (i < text.length) {
            const ch = text[i];
            if (ch === '\n') {
                row++;
                if (row >= this.height) break;
                col = Math.floor(x);
                i++;
                continue;
            }
            if (ch === '\r') {
                i++;
                continue;
            }
            if (ch === '\x1b') {
                const slice = text.slice(i, i + 64);
                const sgr = SGR_REGEX.exec(slice);
                if (sgr) {
                    const code = sgr[1];
                    style = code === '' || code === '0' ? '' : style + sgr[0];
                    i += sgr[0].length;
                    continue;
                }
                const other = OTHER_ANSI_REGEX.exec(slice);
                if (other) {
                    i += other[0].length;
                    continue;
                }
            }
            const cp = text.codePointAt(i)!;
            const char = String.fromCodePoint(cp);
            if (row >= 0 && row < this.height && col >= 0 && col < this.width) {
                const cell = this.buffer[row][col];
                cell.char = char;
                cell.style = style;
            }
            col++;
            i += char.length;
        }
    }

    /**
     * Fill a rectangle with a character
     */
    fillRect(x: number, y: number, width: number, height: number, char: string = ' '): void {
        for (let i = 0; i < height; i++) {
            const lineY = y + i;
            if (lineY < 0 || lineY >= this.height) continue;

            for (let j = 0; j < width; j++) {
                const lineX = x + j;
                if (lineX < 0 || lineX >= this.width) continue;

                const cell = this.buffer[lineY][lineX];
                cell.char = char;
                cell.style = '';
            }
        }
    }

    /**
     * Clear a rectangle (fill with spaces)
     */
    clearRect(x: number, y: number, width: number, height: number): void {
        this.fillRect(x, y, width, height, ' ');
    }

    /**
     * Read a styled cell directly without serializing the buffer.
     */
    getCellData(x: number, y: number): StyledCell | undefined {
        if (y < 0 || y >= this.height || x < 0 || x >= this.width) {
            return undefined;
        }
        return this.buffer[y][x];
    }

    /**
     * Copy a cell directly from another buffer in O(1).
     */
    copyCellFrom(other: RenderBuffer, x: number, y: number): void {
        const src = other.getCellData(x, y);
        const dst = this.getCellData(x, y);
        if (src && dst) {
            dst.char = src.char;
            dst.style = src.style;
        }
    }

    /**
     * Extract a horizontal slice of a row as an ANSI-styled string in O(width).
     */
    readSlice(x: number, y: number, width: number): string {
        if (y < 0 || y >= this.height || width <= 0) return '';
        const startX = Math.max(0, x);
        const endX = Math.min(this.width, x + width);
        const row = this.buffer[y];
        let out = '';
        let activeStyle = '';
        for (let col = startX; col < endX; col++) {
            const cell = row[col];
            if (cell.style !== activeStyle) {
                if (activeStyle) out += AnsiUtils.reset();
                if (cell.style) out += cell.style;
                activeStyle = cell.style;
            }
            out += cell.char;
        }
        if (activeStyle) out += AnsiUtils.reset();
        return out;
    }

    /**
     * Compare with another buffer and return dirty regions
     */
    diff(other: RenderBuffer): DirtyRegion[] {
        const regions: DirtyRegion[] = [];
        let currentRegion: DirtyRegion | null = null;
        const maxH = Math.max(this.height, other.height);
        const maxW = Math.max(this.width, other.width);

        for (let y = 0; y < maxH; y++) {
            let hasChanges = false;
            const lineHasChanges = new Array<boolean>(maxW).fill(false);

            for (let x = 0; x < maxW; x++) {
                const a = this.getCellData(x, y);
                const b = other.getCellData(x, y);
                const charA = a?.char ?? ' ';
                const styleA = a?.style ?? '';
                const charB = b?.char ?? ' ';
                const styleB = b?.style ?? '';

                if (charA !== charB || styleA !== styleB) {
                    lineHasChanges[x] = true;
                    hasChanges = true;
                }
            }

            if (hasChanges) {
                let startX = -1;
                let endX = -1;

                for (let x = 0; x < lineHasChanges.length; x++) {
                    if (lineHasChanges[x]) {
                        if (startX === -1) startX = x;
                        endX = x;
                    } else if (startX !== -1) {
                        const region: DirtyRegion = { x: startX, y, width: endX - startX + 1, height: 1 };
                        if (currentRegion && currentRegion.x === startX &&
                            currentRegion.width === region.width &&
                            currentRegion.y + currentRegion.height === y) {
                            currentRegion.height++;
                        } else {
                            if (currentRegion) regions.push(currentRegion);
                            currentRegion = region;
                        }
                        startX = -1;
                    }
                }

                if (startX !== -1) {
                    const region: DirtyRegion = { x: startX, y, width: endX - startX + 1, height: 1 };
                    if (currentRegion && currentRegion.x === startX &&
                        currentRegion.width === region.width &&
                        currentRegion.y + currentRegion.height === y) {
                        currentRegion.height++;
                    } else {
                        if (currentRegion) regions.push(currentRegion);
                        currentRegion = region;
                    }
                }
            } else if (currentRegion) {
                regions.push(currentRegion);
                currentRegion = null;
            }
        }

        if (currentRegion) regions.push(currentRegion);
        return regions;
    }

    /**
     * Resize the buffer
     */
    resize(width: number, height: number): void {
        const nextW = Number.isFinite(width) ? Math.max(0, Math.floor(width)) : 0;
        const nextH = Number.isFinite(height) ? Math.max(0, Math.floor(height)) : 0;
        const newBuffer = RenderBuffer.allocate(nextW, nextH);

        const copyHeight = Math.min(nextH, this.height);
        const copyWidth = Math.min(nextW, this.width);

        for (let y = 0; y < copyHeight; y++) {
            for (let x = 0; x < copyWidth; x++) {
                newBuffer[y][x] = this.buffer[y][x];
            }
        }

        this.buffer = newBuffer;
        this.width = nextW;
        this.height = nextH;
    }

    /**
     * Get the full buffer as a string (preserving ANSI styles).
     */
    toString(): string {
        const lines: string[] = new Array(this.height);
        for (let y = 0; y < this.height; y++) {
            lines[y] = this.readSlice(0, y, this.width);
        }
        return lines.join('\n');
    }

    /**
     * Get buffer dimensions
     */
    getDimensions(): { width: number; height: number } {
        return { width: this.width, height: this.height };
    }
}

/**
 * Frame throttler for controlling render rate
 */
export class FrameThrottler {
    private targetFPS: number;
    private frameInterval: number;
    private lastFrameTime: number = 0;
    private pendingFrame: boolean = false;

    constructor(targetFPS: number = 60) {
        this.targetFPS = targetFPS;
        this.frameInterval = 1000 / targetFPS;
    }

    /**
     * Check if a frame should be rendered
     */
    shouldRender(): boolean {
        const now = Date.now();
        const elapsed = now - this.lastFrameTime;

        if (elapsed >= this.frameInterval) {
            this.lastFrameTime = now;
            return true;
        }

        return false;
    }

    /**
     * Set target FPS
     */
    setTargetFPS(fps: number): void {
        this.targetFPS = fps;
        this.frameInterval = 1000 / fps;
    }

    /**
     * Get target FPS
     */
    getTargetFPS(): number {
        return this.targetFPS;
    }
}

/**
 * Advanced rendering engine with dirty-region optimization
 */
export class RenderEngine {
    private terminal: TerminalController;
    private frontBuffer: RenderBuffer;
    private backBuffer: RenderBuffer;
    private frameThrottler: FrameThrottler;
    private renderQueue: Set<Component> = new Set();
    private fullRenderPending: boolean = false;

    constructor(terminal: TerminalController, targetFPS: number = 60) {
        this.terminal = terminal;
        const size = terminal.getTerminalSize();
        this.frontBuffer = new RenderBuffer(size.width, size.height);
        this.backBuffer = new RenderBuffer(size.width, size.height);
        this.frameThrottler = new FrameThrottler(targetFPS);
    }

    /**
     * Queue a component for re-rendering
     */
    queueComponent(component: Component): void {
        this.renderQueue.add(component);
    }

    /**
     * Force a full screen re-render on next frame
     */
    forceFullRender(): void {
        this.fullRenderPending = true;
    }

    /**
     * Perform a render cycle
     */
    render(components: Component[]): void {
        if (!this.frameThrottler.shouldRender() && !this.fullRenderPending) {
            return;
        }

        const size = this.terminal.getTerminalSize();

        // Resize buffers if terminal size changed
        if (size.width !== this.backBuffer.getDimensions().width ||
            size.height !== this.backBuffer.getDimensions().height) {
            this.resizeBuffers(size.width, size.height);
            this.fullRenderPending = true;
        }

        // Clear back buffer
        this.backBuffer.resize(size.width, size.height);
        this.backBuffer.clearRect(0, 0, size.width, size.height);

        // Render components to back buffer
        const dirtyRegions = this.renderToBuffer(components);

        // Calculate dirty regions if not forcing full render
        const regionsToRender = this.fullRenderPending ?
            [{ x: 0, y: 0, width: size.width, height: size.height }] :
            dirtyRegions.length > 0 ? dirtyRegions :
            this.frontBuffer.diff(this.backBuffer);

        // Apply changes to terminal
        this.applyRenderRegions(regionsToRender);

        // Swap buffers
        const temp = this.frontBuffer;
        this.frontBuffer = this.backBuffer;
        this.backBuffer = temp;

        // Reset state
        this.renderQueue.clear();
        this.fullRenderPending = false;
    }

    /**
     * Render components to the back buffer and collect dirty regions
     */
    private renderToBuffer(components: Component[]): DirtyRegion[] {
        const dirtyRegions: DirtyRegion[] = [];

        for (const component of components) {
            if (!component.visible) continue;

            // Check if component needs rendering
            const needsRender = component.state?.dirty ||
                               this.renderQueue.has(component) ||
                               this.fullRenderPending;

            if (needsRender) {
                // Render component
                const content = component.render();
                if (content) {
                    this.backBuffer.write(
                        component.position.x,
                        component.position.y,
                        content
                    );
                }

                // Mark component as clean
                if (component.state) {
                    component.state.dirty = false;
                }

                // Add dirty region
                dirtyRegions.push({
                    x: component.position.x,
                    y: component.position.y,
                    width: component.size.width,
                    height: component.size.height
                });
            } else {
                // Copy from front buffer
                this.copyComponentFromFront(component);
            }
        }

        return dirtyRegions;
    }

    /**
     * Copy a component from the front buffer to the back buffer
     */
    private copyComponentFromFront(component: Component): void {
        const { x, y } = component.position;
        const { width, height } = component.size;
        const dims = this.frontBuffer.getDimensions();

        const startX = Math.max(0, x);
        const startY = Math.max(0, y);
        const endX = Math.min(dims.width, x + width);
        const endY = Math.min(dims.height, y + height);

        for (let sourceY = startY; sourceY < endY; sourceY++) {
            for (let sourceX = startX; sourceX < endX; sourceX++) {
                this.backBuffer.copyCellFrom(this.frontBuffer, sourceX, sourceY);
            }
        }
    }

    /**
     * Apply render regions to the terminal
     */
    private applyRenderRegions(regions: DirtyRegion[]): void {
        // Sort regions by position to minimize cursor movement
        regions.sort((a, b) => {
            if (a.y !== b.y) return a.y - b.y;
            return a.x - b.x;
        });

        const dims = this.backBuffer.getDimensions();

        // Apply each region directly from backBuffer cells
        for (const region of regions) {
            for (let y = region.y; y < region.y + region.height; y++) {
                if (y < 0 || y >= dims.height) continue;
                const content = this.backBuffer.readSlice(region.x, y, region.width);
                if (!content) continue;
                this.terminal.moveCursor(Math.max(0, region.x) + 1, y + 1);
                this.terminal.write(content);
            }
        }
    }

    /**
     * Resize render buffers
     */
    private resizeBuffers(width: number, height: number): void {
        this.frontBuffer.resize(width, height);
        this.backBuffer.resize(width, height);
    }

    /**
     * Set target FPS
     */
    setTargetFPS(fps: number): void {
        this.frameThrottler.setTargetFPS(fps);
    }

    /**
     * Get current FPS
     */
    getTargetFPS(): number {
        return this.frameThrottler.getTargetFPS();
    }
}
import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size, Component } from '../../types';
import { ThemeManager } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';
import { isFocusable } from '../../focus-manager';

/** Position a child component; uses BaseComponent's setter (which marks it dirty) when available. */
function setChildPosition(component: Component, position: Position): void {
    if (component instanceof BaseComponent) {
        const p = component.getPosition();
        if (p.x !== position.x || p.y !== position.y) component.setPosition(position);
    } else {
        component.position = position;
    }
}

/** Resize a child component; uses BaseComponent's setter (which marks it dirty) when available. */
function setChildSize(component: Component, size: Size): void {
    if (component instanceof BaseComponent) {
        const s = component.getSize();
        if (s.width !== size.width || s.height !== size.height) component.setSize(size);
    } else {
        component.size = size;
    }
}

function isComponentDirty(component: Component | null): boolean {
    if (!component) return false;
    const c = component as Component & { isDirty?: () => boolean };
    return typeof c.isDirty === 'function' ? c.isDirty() : true;
}

function collectFocusableLeaves(component: Component): Component[] {
    if (!component.visible) return [];
    if (component instanceof SplitPane) {
        return component.getVisiblePanes().flatMap((pane) => collectFocusableLeaves(pane));
    }
    if (typeof (component as any).getChildren === 'function' &&
        typeof (component as any).getWindowState !== 'function') {
        const children = (component as unknown as { getChildren(): Component[] }).getChildren();
        const nested = children.flatMap((child) => collectFocusableLeaves(child));
        if (nested.length > 0) return nested;
    }
    return isFocusable(component) ? [component] : [];
}

export interface SplitPaneConfig {
    /**
     * Direction of the divider line.
     * - `'vertical'` (default): a vertical divider, panes side by side (first pane on the left).
     * - `'horizontal'`: a horizontal divider, panes stacked (first pane on top).
     */
    orientation?: 'horizontal' | 'vertical';
    /** Share of the space given to the first pane, between `minSize` and `maxSize`. */
    splitRatio?: number;
    minSize?: number;
    maxSize?: number;
    resizable?: boolean;
    collapsible?: boolean;
    /** Draw a grip in the middle of the divider. The divider line itself is always drawn. */
    showHandles?: boolean;
    animationDuration?: number;
    firstPane?: Component;
    secondPane?: Component;
}

export type SplitPaneOptions = SplitPaneConfig;

interface PaneLayout {
    /** Cells along the split axis given to each pane, and the divider position (-1 when hidden). */
    first: number;
    second: number;
    divider: number;
}

/**
 * Two panes separated by a one-cell divider. With `orientation: 'vertical'`
 * the panes sit side by side; with `'horizontal'` they are stacked.
 *
 * Keys go to the focused pane first. Keys it does not use drive the split
 * pane: Ctrl+arrows resize (left/right for a vertical divider, up/down for a
 * horizontal one), Ctrl+1 / Ctrl+2 collapse a pane, Ctrl+S swaps the panes.
 * The divider can be dragged with the mouse.
 */
export class SplitPane extends BaseComponent {
    private firstPane: Component | null = null;
    private secondPane: Component | null = null;
    private config: Required<Omit<SplitPaneConfig, 'firstPane' | 'secondPane'>>;
    private theme: ThemeManager;
    private splitRatio = 0.5;
    private isResizing = false;
    private resizeStartPos = 0;
    private resizeStartRatio = 0.5;
    private firstPaneCollapsed = false;
    private secondPaneCollapsed = false;

    constructor(id: string, options?: SplitPaneOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: SplitPaneConfig);
    constructor(
        id: string,
        optionsOrPosition?: SplitPaneOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | SplitPaneConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<SplitPaneOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 80, height: 24 }
        );
        super(id, position, size);
        this.config = {
            orientation: config.orientation ?? 'vertical',
            splitRatio: config.splitRatio ?? 0.5,
            minSize: config.minSize ?? 0.1,
            maxSize: config.maxSize ?? 0.9,
            resizable: config.resizable ?? true,
            collapsible: config.collapsible ?? true,
            showHandles: config.showHandles ?? true,
            animationDuration: config.animationDuration ?? 200
        };
        this.theme = ThemeManager.getInstance();
        this.splitRatio = this.clampRatio(this.config.splitRatio);
        if (config.firstPane) this.setFirstPane(config.firstPane);
        if (config.secondPane) this.setSecondPane(config.secondPane);
    }

    getFirstPane(): Component | null {
        return this.firstPane;
    }

    getSecondPane(): Component | null {
        return this.secondPane;
    }

    /** Whether this split pane or either visible pane (recursively) needs re-rendering. */
    override isDirty(): boolean {
        return super.isDirty() ||
            (!this.firstPaneCollapsed && isComponentDirty(this.firstPane)) ||
            (!this.secondPaneCollapsed && isComponentDirty(this.secondPane));
    }

    /** Focus the first focusable control inside the first pane. */
    focusFirstPane(): void {
        this.blurAllPanes();
        if (this.firstPane && !this.firstPaneCollapsed) {
            const first = collectFocusableLeaves(this.firstPane)[0];
            if (first) first.focus();
        }
        this.markDirty();
    }

    /** Focus the first focusable control inside the second pane. */
    focusSecondPane(): void {
        this.blurAllPanes();
        if (this.secondPane && !this.secondPaneCollapsed) {
            const first = collectFocusableLeaves(this.secondPane)[0];
            if (first) first.focus();
        }
        this.markDirty();
    }

    private blurAllPanes(): void {
        for (const pane of [this.firstPane, this.secondPane]) {
            if (!pane) continue;
            for (const leaf of collectFocusableLeaves(pane)) {
                leaf.blur();
            }
            pane.blur();
        }
    }

    getVisiblePanes(): Component[] {
        return this.visiblePanes();
    }

    protected override onFocus(): void {
        const panes = this.visiblePanes();
        const leaves = panes.flatMap((p) => collectFocusableLeaves(p));
        if (!leaves.some((l) => l.state?.focused)) {
            const first = leaves[0];
            if (first) first.focus();
        }
    }

    protected override onBlur(): void {
        this.blurAllPanes();
    }

    setFirstPane(pane: Component): void {
        this.firstPane = pane;
        this.updatePaneSizes();
        this.markDirty();
    }

    setSecondPane(pane: Component): void {
        this.secondPane = pane;
        this.updatePaneSizes();
        this.markDirty();
    }

    setSplitRatio(ratio: number): void {
        this.splitRatio = this.clampRatio(ratio);
        this.updatePaneSizes();
        this.markDirty();
    }

    getSplitRatio(): number {
        return this.splitRatio;
    }

    toggleFirstPane(): void {
        if (!this.config.collapsible) return;

        this.firstPaneCollapsed = !this.firstPaneCollapsed;
        if (this.firstPaneCollapsed) {
            this.secondPaneCollapsed = false;
        }
        this.updatePaneSizes();
        this.markDirty();
    }

    toggleSecondPane(): void {
        if (!this.config.collapsible) return;

        this.secondPaneCollapsed = !this.secondPaneCollapsed;
        if (this.secondPaneCollapsed) {
            this.firstPaneCollapsed = false;
        }
        this.updatePaneSizes();
        this.markDirty();
    }

    swapPanes(): void {
        const temp = this.firstPane;
        this.firstPane = this.secondPane;
        this.secondPane = temp;
        const collapsed = this.firstPaneCollapsed;
        this.firstPaneCollapsed = this.secondPaneCollapsed;
        this.secondPaneCollapsed = collapsed;
        this.splitRatio = this.clampRatio(1 - this.splitRatio);
        this.updatePaneSizes();
        this.markDirty();
    }

    setSize(size: Size): void {
        super.setSize(size);
        this.updatePaneSizes();
    }

    setPosition(position: Position): void {
        super.setPosition(position);
        this.updatePaneSizes();
    }

    private clampRatio(ratio: number): number {
        const lo = Math.min(this.config.minSize, this.config.maxSize);
        const hi = Math.max(this.config.minSize, this.config.maxSize);
        return Math.max(lo, Math.min(hi, ratio));
    }

    private get isVertical(): boolean {
        return this.config.orientation !== 'horizontal';
    }

    /** Length of the split axis: width for a vertical divider, height for a horizontal one. */
    private get axisLength(): number {
        return Math.max(0, this.isVertical ? this.size.width : this.size.height);
    }

    private computeLayout(): PaneLayout {
        const total = this.axisLength;
        const hasFirst = !!this.firstPane && !this.firstPaneCollapsed;
        const hasSecond = !!this.secondPane && !this.secondPaneCollapsed;

        if (hasFirst && !hasSecond) return { first: total, second: 0, divider: -1 };
        if (!hasFirst && hasSecond) return { first: 0, second: total, divider: -1 };
        if (!hasFirst && !hasSecond) {
            // Nothing to show yet: still draw the divider where it will be.
            if (!this.firstPane && !this.secondPane && total >= 3) {
                const first = Math.floor((total - 1) * this.splitRatio);
                return { first, second: total - 1 - first, divider: first };
            }
            return { first: total, second: 0, divider: -1 };
        }

        if (total < 3) {
            return { first: total, second: 0, divider: -1 };
        }
        const available = total - 1;
        let first = Math.round(available * this.splitRatio);
        first = Math.max(1, Math.min(available - 1, first));
        return { first, second: available - first, divider: first };
    }

    private updatePaneSizes(): void {
        const layout = this.computeLayout();
        const { x, y } = this.position;
        const { width, height } = this.size;
        const secondStart = layout.divider >= 0 ? layout.divider + 1 : layout.first;

        if (this.firstPane) {
            setChildPosition(this.firstPane, { x, y });
            setChildSize(this.firstPane, this.isVertical
                ? { width: Math.max(0, layout.first), height }
                : { width, height: Math.max(0, layout.first) });
        }
        if (this.secondPane) {
            setChildPosition(this.secondPane, this.isVertical
                ? { x: x + secondStart, y }
                : { x, y: y + secondStart });
            setChildSize(this.secondPane, this.isVertical
                ? { width: Math.max(0, layout.second), height }
                : { width, height: Math.max(0, layout.second) });
        }
    }

    handleInput(input: InputEvent): boolean {
        if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        if (input.type === 'paste') {
            const panes = this.visiblePanes();
            const leaves = panes.flatMap((p) => collectFocusableLeaves(p));
            const target = leaves.find((l) => l.state?.focused) ?? panes.find((p) => p.state?.focused) ?? panes[0];
            return target ? target.handleInput(input) : false;
        }

        if (input.type === 'key') {
            // Keys go to the focused leaf (or pane) first; when nothing tracks
            // focus, offer the key to the visible panes in order. The split
            // pane's own shortcuts only see keys the panes did not use.
            const panes = this.visiblePanes();
            const leaves = panes.flatMap((p) => collectFocusableLeaves(p));
            const focusedLeaf = leaves.find((l) => l.state?.focused);
            const focusedPane = panes.find((p) => p.state?.focused);
            if (focusedLeaf) {
                if (focusedLeaf.handleInput(input)) return true;
            } else if (focusedPane) {
                if (focusedPane.handleInput(input)) return true;
            } else {
                for (const pane of panes) {
                    if (pane.handleInput(input)) return true;
                }
            }
            if (input.key === 'tab' && !input.ctrl && !input.alt && leaves.length >= 2) {
                const index = focusedLeaf ? leaves.indexOf(focusedLeaf) : -1;
                const step = input.shift ? -1 : 1;
                const nextIndex = index === -1
                    ? (step > 0 ? 0 : leaves.length - 1)
                    : (index + step + leaves.length) % leaves.length;
                if (focusedLeaf) focusedLeaf.blur();
                else if (focusedPane) focusedPane.blur();
                leaves[nextIndex].focus();
                this.markDirty();
                return true;
            }
            return this.handleSplitPaneKey(input);
        }

        return false;
    }

    private visiblePanes(): Component[] {
        const panes: Component[] = [];
        if (this.firstPane && !this.firstPaneCollapsed) panes.push(this.firstPane);
        if (this.secondPane && !this.secondPaneCollapsed) panes.push(this.secondPane);
        return panes;
    }

    private handleSplitPaneKey(input: InputEvent): boolean {
        if (!input.ctrl) return false;

        switch (input.key) {
            case '1':
                if (!this.config.collapsible) return false;
                this.toggleFirstPane();
                return true;

            case '2':
                if (!this.config.collapsible) return false;
                this.toggleSecondPane();
                return true;

            case 's':
                this.swapPanes();
                return true;

            case 'left':
            case 'right':
                if (this.isVertical && this.config.resizable) {
                    this.adjustSplitRatio(input.key === 'left' ? -0.05 : 0.05);
                    return true;
                }
                break;

            case 'up':
            case 'down':
                if (!this.isVertical && this.config.resizable) {
                    this.adjustSplitRatio(input.key === 'up' ? -0.05 : 0.05);
                    return true;
                }
                break;
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        const mouse = input.mouse;
        if (!mouse) return false;

        const x = mouse.x - this.position.x;
        const y = mouse.y - this.position.y;
        const along = this.isVertical ? x : y;

        if (this.isResizing) {
            if (mouse.action === 'release') {
                this.isResizing = false;
                this.markDirty();
                return true;
            }
            if (mouse.action === 'drag' || mouse.action === 'move') {
                const total = Math.max(1, this.axisLength - 1);
                this.setSplitRatio(this.resizeStartRatio + (along - this.resizeStartPos) / total);
                return true;
            }
            return true;
        }

        if (this.config.resizable && mouse.action === 'press' && mouse.button === 'left' && this.isMouseOnHandle(x, y)) {
            this.isResizing = true;
            this.resizeStartPos = along;
            this.resizeStartRatio = this.splitRatio;
            this.markDirty();
            return true;
        }

        // Forward other mouse events to the pane under the pointer.
        const panes = this.visiblePanes();
        for (const pane of panes) {
            const p = pane.position;
            const s = pane.size;
            if (mouse.x >= p.x && mouse.x < p.x + s.width && mouse.y >= p.y && mouse.y < p.y + s.height) {
                if (mouse.action === 'press') {
                    for (const other of panes) {
                        if (other === pane) continue;
                        for (const leaf of collectFocusableLeaves(other)) leaf.blur();
                        other.blur();
                    }
                    const paneLeaves = collectFocusableLeaves(pane);
                    const target = paneLeaves.find((l) => {
                        const lp = l.position;
                        const ls = l.size;
                        return mouse.x >= lp.x && mouse.x < lp.x + ls.width && mouse.y >= lp.y && mouse.y < lp.y + ls.height;
                    }) ?? paneLeaves[0] ?? (isFocusable(pane) ? pane : null);
                    if (target) {
                        for (const leaf of paneLeaves) {
                            if (leaf !== target) leaf.blur();
                        }
                        target.focus();
                        this.markDirty();
                    }
                }
                return pane.handleInput(input);
            }
        }

        return false;
    }

    private isMouseOnHandle(x: number, y: number): boolean {
        const { divider } = this.computeLayout();
        if (divider < 0) return false;
        if (x < 0 || y < 0 || x >= this.size.width || y >= this.size.height) return false;
        const along = this.isVertical ? x : y;
        return along === divider;
    }

    private adjustSplitRatio(delta: number): void {
        this.setSplitRatio(this.splitRatio + delta);
    }

    render(): string {
        const width = Math.max(0, this.size.width);
        const height = Math.max(0, this.size.height);
        if (width === 0 || height === 0) {
            this.markClean();
            return fitFrame([], width, height);
        }

        this.updatePaneSizes();
        const layout = this.computeLayout();
        const out = this.isVertical
            ? this.renderSideBySide(layout, width, height)
            : this.renderStacked(layout, width, height);

        this.markClean();
        return fitFrame(out, width, height);
    }

    /** Render a pane into exactly `w` x `h` cells. */
    private renderPane(pane: Component | null, collapsed: boolean, w: number, h: number): string[] {
        if (w <= 0 || h <= 0) return [];
        if (!pane || collapsed) return fitFrame([], w, h).split('\n');
        return fitFrame(pane.render().split('\n'), w, h).split('\n');
    }

    private dividerGlyphs(): { line: string; grip: string } {
        const unicode = this.theme.isUnicodeSupported();
        if (this.isVertical) {
            if (!unicode) return { line: '|', grip: this.isResizing ? '#' : '=' };
            return { line: this.isResizing ? '║' : '│', grip: this.isResizing ? '║' : '┃' };
        }
        if (!unicode) return { line: '-', grip: this.isResizing ? '#' : '=' };
        return { line: this.isResizing ? '═' : '─', grip: this.isResizing ? '═' : '━' };
    }

    private colorDivider(text: string, isGrip: boolean): string {
        if (this.isResizing) return this.theme.applyColor(text, 'focus');
        if (isGrip) return this.theme.applyColor(text, this.state.focused ? 'focus' : 'textSecondary');
        return this.theme.applyColor(text, 'border');
    }

    /** Positions along the divider that carry the grip (centered, up to 3 cells). */
    private gripRange(length: number): [number, number] {
        if (!this.config.showHandles || length <= 0) return [0, -1];
        const size = this.isVertical ? Math.min(3, length) : Math.min(5, length);
        const start = Math.floor((length - size) / 2);
        return [start, start + size - 1];
    }

    private renderSideBySide(layout: PaneLayout, width: number, height: number): string[] {
        const first = this.renderPane(this.firstPane, this.firstPaneCollapsed, layout.first, height);
        const second = this.renderPane(this.secondPane, this.secondPaneCollapsed, layout.second, height);
        const { line, grip } = this.dividerGlyphs();
        const [g0, g1] = this.gripRange(height);

        const lines: string[] = [];
        for (let y = 0; y < height; y++) {
            let row = first[y] ?? '';
            if (layout.divider >= 0) {
                const isGrip = y >= g0 && y <= g1;
                row += this.colorDivider(isGrip ? grip : line, isGrip);
            }
            row += second[y] ?? '';
            lines.push(row);
        }
        return lines;
    }

    private renderStacked(layout: PaneLayout, width: number, height: number): string[] {
        const lines: string[] = [];
        lines.push(...this.renderPane(this.firstPane, this.firstPaneCollapsed, width, layout.first));

        if (layout.divider >= 0) {
            const { line, grip } = this.dividerGlyphs();
            const [g0, g1] = this.gripRange(width);
            let row = '';
            if (g1 >= g0) {
                row += this.colorDivider(line.repeat(g0), false);
                row += this.colorDivider(grip.repeat(g1 - g0 + 1), true);
                row += this.colorDivider(line.repeat(width - g1 - 1), false);
            } else {
                row = this.colorDivider(line.repeat(width), false);
            }
            lines.push(AnsiUtils.fit(row, width));
        }

        lines.push(...this.renderPane(this.secondPane, this.secondPaneCollapsed, width, layout.second));
        return lines;
    }
}

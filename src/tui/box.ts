import { BaseComponent } from './base-component';
import type { Position, Size, InputEvent } from './types';
import { LayoutUtils, type Spacing, type LayoutConstraints, type Alignment } from './layout-utils';
import { ThemeManager, BORDER_CHARS, type Theme, type BorderChars } from './theme';
import { AnsiUtils } from './ansi-utils';
import { ScreenBuffer } from './screen-buffer';
import { getMouseEvent } from './input-manager';
import { wrapText } from './render-utils';
import { isFocusable } from './focus-manager';

/**
 * Box component options
 */
export interface BoxOptions {
    padding?: number | number[] | Spacing;
    margin?: number | number[] | Spacing;
    border?: boolean;
    borderStyle?: 'single' | 'double' | 'rounded' | 'thick' | 'none';
    title?: string;
    titleAlign?: 'start' | 'center' | 'end';
    constraints?: LayoutConstraints;
    horizontalAlign?: Alignment;
    verticalAlign?: Alignment;
    overflow?: 'visible' | 'hidden' | 'scroll';
    /** Background color (0-15) for the content area. */
    backgroundColor?: number;
    /** Plain text shown in the content area (see `setContent`). */
    content?: string;
    /** Word-wrap `content` to the content width (default `true`). When `false`, long lines are clipped. */
    wrap?: boolean;
}

/**
 * Box component - a container with margin, border, optional title, padding,
 * text content and child components.
 *
 * Child positions are relative to the box's frame (inside the margin), and
 * are set by the layout: a plain Box aligns its first child according to
 * `horizontalAlign` / `verticalAlign`; `Flex` and `Grid` lay out all children.
 */
export class Box extends BaseComponent {
    protected children: BaseComponent[];
    protected options: BoxOptions;
    protected themeManager: ThemeManager;
    protected contentSize: Size;
    protected scrollOffset: Position;

    constructor(
        id: string,
        options: BoxOptions = {},
        position?: Position,
        size?: Size
    ) {
        super(id, position, size);
        this.children = [];
        this.options = {
            padding: 0,
            margin: 0,
            border: false,
            borderStyle: 'single',
            overflow: 'hidden',
            ...options
        };
        this.themeManager = ThemeManager.getInstance();
        this.contentSize = { width: 0, height: 0 };
        this.scrollOffset = { x: 0, y: 0 };
        // Not updateLayout(): subclasses override it and are not initialized yet
        this.contentSize = this.computeContentArea();
    }

    /**
     * Add a child component
     */
    addChild(child: BaseComponent): void {
        this.children.push(child);
        this.updateLayout();
        this.markDirty();
    }

    /**
     * Remove a child component
     */
    removeChild(childId: string): boolean {
        const index = this.children.findIndex(c => c.getId() === childId);
        if (index !== -1) {
            this.children.splice(index, 1);
            this.updateLayout();
            this.markDirty();
            return true;
        }
        return false;
    }

    /**
     * Get all children
     */
    getChildren(): BaseComponent[] {
        return this.children;
    }

    /**
     * Clear all children
     */
    clearChildren(): void {
        this.children = [];
        this.updateLayout();
        this.markDirty();
    }

    /**
     * Set the text shown in the content area. Multi-line text is split on
     * `\n`; long lines are word-wrapped to the content width (or clipped
     * with `wrap: false`).
     */
    setContent(content: string): void {
        this.options.content = content;
        this.markDirty();
    }

    /**
     * Content text split into the lines that are drawn.
     */
    protected getContentLines(): string[] {
        const content = this.options.content ?? '';
        if (this.options.wrap === false) return content.split('\n');
        const padding = LayoutUtils.parseSpacing(this.options.padding || 0);
        const margin = LayoutUtils.parseSpacing(this.options.margin || 0);
        const hasBorder = !!this.options.border && this.options.borderStyle !== 'none';
        const width = this.size.width - margin.left! - margin.right! - (hasBorder ? 2 : 0) - padding.left! - padding.right!;
        if (width <= 0) return content.split('\n');
        return wrapText(content, width);
    }

    /**
     * Get the text content.
     */
    getContent(): string {
        return this.options.content ?? '';
    }

    /**
     * Size of the area available to children (inside margin, border and
     * padding).
     */
    getContentSize(): Size {
        return { ...this.contentSize };
    }

    /**
     * Whether the box or any descendant needs re-rendering.
     */
    isDirty(): boolean {
        return super.isDirty() || this.children.some(child => child.isDirty());
    }

    /**
     * Offset of the content area from the frame's top-left corner.
     */
    protected getContentOrigin(): Position {
        const padding = LayoutUtils.parseSpacing(this.options.padding || 0);
        const border = this.options.border ? 1 : 0;
        return {
            x: border + padding.left!,
            y: border + padding.top!
        };
    }

    /**
     * Content area: outer size minus margin, padding and border (the title
     * sits in the top border).
     */
    protected computeContentArea(): Size {
        const padding = LayoutUtils.parseSpacing(this.options.padding || 0);
        const margin = LayoutUtils.parseSpacing(this.options.margin || 0);
        const frame = {
            width: Math.max(0, this.size.width - margin.left! - margin.right!),
            height: Math.max(0, this.size.height - margin.top! - margin.bottom!)
        };
        const contentArea = LayoutUtils.getContentArea(frame, padding);

        if (this.options.border) {
            contentArea.width = Math.max(0, contentArea.width - 2);
            contentArea.height = Math.max(0, contentArea.height - 2);
        }

        return contentArea;
    }

    /**
     * Update layout calculations
     */
    protected updateLayout(): void {
        const contentArea = this.computeContentArea();
        this.contentSize = contentArea;

        // A plain box aligns its first child within the content area
        if (this.children.length > 0) {
            const child = this.children[0];

            if (this.options.constraints) {
                const childSize = LayoutUtils.applyConstraints(
                    child.getSize(),
                    this.options.constraints,
                    contentArea
                );
                child.setSize(childSize);
            }

            const alignedPos = LayoutUtils.alignInParent(
                child.getSize(),
                contentArea,
                this.options.horizontalAlign,
                this.options.verticalAlign
            );

            if (this.options.horizontalAlign === 'stretch' || this.options.verticalAlign === 'stretch') {
                const current = child.getSize();
                child.setSize({
                    width: this.options.horizontalAlign === 'stretch' ? contentArea.width : current.width,
                    height: this.options.verticalAlign === 'stretch' ? contentArea.height : current.height
                });
            }

            const origin = this.getContentOrigin();
            child.setPosition({
                x: alignedPos.x + origin.x,
                y: alignedPos.y + origin.y
            });
        }
    }

    /**
     * Height of the content (children and text), used to limit scrolling.
     */
    protected getScrollableHeight(): number {
        const origin = this.getContentOrigin();
        let height = this.options.content ? this.getContentLines().length : 0;
        for (const child of this.children) {
            if (!child.isVisible()) continue;
            const pos = child.getPosition();
            height = Math.max(height, pos.y - origin.y + child.getSize().height);
        }
        return height;
    }

    /**
     * Scroll the content to a vertical offset (only with `overflow: 'scroll'`).
     */
    scrollTo(offsetY: number): void {
        const maxOffset = Math.max(0, this.getScrollableHeight() - this.contentSize.height);
        const next = Math.max(0, Math.min(maxOffset, Math.floor(offsetY)));
        if (next !== this.scrollOffset.y) {
            this.scrollOffset.y = next;
            this.markDirty();
        }
    }

    /**
     * Scroll the content by a number of rows.
     */
    scrollBy(deltaY: number): void {
        this.scrollTo(this.scrollOffset.y + deltaY);
    }

    /**
     * Current scroll offset.
     */
    getScrollOffset(): Position {
        return { ...this.scrollOffset };
    }

    /**
     * Handle input events
     */
    handleInput(input: InputEvent): boolean {
        // Pass input to focused child
        for (const child of this.children) {
            if (child.isFocused() && child.handleInput(input)) {
                return true;
            }
        }

        if (this.options.overflow !== 'scroll') {
            return false;
        }

        if (input.type === 'mouse') {
            const mouse = getMouseEvent(input);
            if (mouse?.action === 'scroll') {
                this.scrollBy(mouse.button === 'wheel-up' ? -3 : 3);
                return true;
            }
            return false;
        }

        if (this.state.focused) {
            const page = Math.max(1, this.contentSize.height - 1);
            switch (input.key) {
                case 'pageup':
                case 'page-up':
                    this.scrollBy(-page);
                    return true;
                case 'pagedown':
                case 'page-down':
                    this.scrollBy(page);
                    return true;
                case 'up':
                    this.scrollBy(-1);
                    return true;
                case 'down':
                    this.scrollBy(1);
                    return true;
                case 'home':
                    this.scrollTo(0);
                    return true;
                case 'end':
                    this.scrollTo(Number.MAX_SAFE_INTEGER);
                    return true;
            }
        }

        return false;
    }

    /**
     * Border characters for the configured style, degrading to ASCII when
     * the terminal lacks Unicode support.
     */
    protected getBorderChars(): BorderChars {
        const style = this.options.borderStyle;
        if (!this.themeManager.isUnicodeSupported()) {
            return BORDER_CHARS.ascii;
        }
        if (style && style !== 'single' && style !== 'none' && BORDER_CHARS[style]) {
            return BORDER_CHARS[style];
        }
        return this.themeManager.getBorderChars();
    }

    /**
     * Render the box
     */
    render(): string {
        const lines: string[] = [];
        const margin = LayoutUtils.parseSpacing(this.options.margin || 0);

        const totalWidth = Math.max(0, this.size.width);
        const frameWidth = Math.max(0, totalWidth - margin.left! - margin.right!);
        const frameHeight = Math.max(0, this.size.height - margin.top! - margin.bottom!);

        const hasBorder = !!this.options.border && this.options.borderStyle !== 'none';
        const borderChars = hasBorder ? this.getBorderChars() : null;
        const innerWidth = Math.max(0, frameWidth - (hasBorder ? 2 : 0));
        const innerHeight = Math.max(0, frameHeight - (hasBorder ? 2 : 0));

        const marginLeft = ' '.repeat(margin.left!);
        const marginRight = ' '.repeat(margin.right!);
        const border = (text: string) => this.themeManager.applyBorderColor(text);

        // Top margin
        for (let i = 0; i < margin.top!; i++) {
            lines.push(' '.repeat(totalWidth));
        }

        // Top border, with optional title
        if (borderChars) {
            let topBorder = border(borderChars.topLeft) +
                border(borderChars.horizontal.repeat(innerWidth)) +
                border(borderChars.topRight);

            if (this.options.title && innerWidth > 2) {
                const title = AnsiUtils.truncate(this.options.title, innerWidth - 2, innerWidth > 5 ? '…' : '');
                const titleStr = ` ${title} `;
                const titleWidth = AnsiUtils.visibleLength(titleStr);
                let titlePos: number;

                switch (this.options.titleAlign || 'center') {
                    case 'center':
                        titlePos = Math.floor((innerWidth - titleWidth) / 2);
                        break;
                    case 'end':
                        titlePos = innerWidth - titleWidth - 1;
                        break;
                    case 'start':
                    default:
                        titlePos = 1;
                }
                titlePos = Math.max(0, Math.min(titlePos, innerWidth - titleWidth));

                topBorder = border(borderChars.topLeft) +
                    border(borderChars.horizontal.repeat(titlePos)) +
                    this.themeManager.applyTypography(titleStr, 'heading') +
                    border(borderChars.horizontal.repeat(Math.max(0, innerWidth - titlePos - titleWidth))) +
                    border(borderChars.topRight);
            }

            lines.push(marginLeft + topBorder + marginRight);
        }

        // Compose content (text and children) into a cell buffer so that
        // overlapping children and ANSI-styled output are placed correctly
        const buffer = new ScreenBuffer(innerWidth, innerHeight);
        const bgColor = this.options.backgroundColor;
        if (bgColor !== undefined && this.themeManager.getColorCapabilities() !== 0) {
            buffer.fill(0, 0, innerWidth, innerHeight, ' ', AnsiUtils.setBackgroundColor(bgColor));
        }

        const padding = LayoutUtils.parseSpacing(this.options.padding || 0);
        const scrollY = this.options.overflow === 'scroll' ? this.scrollOffset.y : 0;
        const contentClip = {
            x: padding.left!,
            y: padding.top!,
            width: Math.max(0, innerWidth - padding.left! - padding.right!),
            height: Math.max(0, innerHeight - padding.top! - padding.bottom!)
        };
        const clip = this.options.overflow === 'visible' ? undefined : contentClip;

        if (this.options.content) {
            buffer.write(padding.left!, padding.top! - scrollY, this.getContentLines().join('\n'), clip);
        }

        // Child positions are relative to the frame; convert to the inner area
        const innerOffsetX = hasBorder ? 1 : 0;
        const innerOffsetY = hasBorder ? 1 : 0;
        for (const child of this.children) {
            if (!child.isVisible()) continue;
            const childRender = child.render();
            if (!childRender) continue;
            const pos = child.getPosition();
            buffer.write(pos.x - innerOffsetX, pos.y - innerOffsetY - scrollY, childRender, clip);
        }

        for (const row of buffer.getStyledLines()) {
            const line = borderChars
                ? border(borderChars.vertical) + row + border(borderChars.vertical)
                : row;
            lines.push(marginLeft + line + marginRight);
        }

        // Bottom border
        if (borderChars) {
            const bottomBorder = border(borderChars.bottomLeft) +
                border(borderChars.horizontal.repeat(innerWidth)) +
                border(borderChars.bottomRight);
            lines.push(marginLeft + bottomBorder + marginRight);
        }

        // Bottom margin
        for (let i = 0; i < margin.bottom!; i++) {
            lines.push(' '.repeat(totalWidth));
        }

        this.markClean();
        return lines.join('\n');
    }

    /**
     * Set box options
     */
    setOptions(options: Partial<BoxOptions>): void {
        this.options = { ...this.options, ...options };
        this.updateLayout();
        this.markDirty();
    }

    /**
     * Get box options
     */
    getOptions(): BoxOptions {
        return this.options;
    }

    /**
     * Set theme
     */
    setTheme(theme: Theme | string): void {
        this.themeManager.setTheme(theme);
        this.markDirty();
    }

    /**
     * Focus the box or its first child
     */
    focus(): void {
        super.focus();
        if (this.children.length > 0 && !this.children.some(c => c.isFocused())) {
            const target = this.children.find(c => c.isVisible() && isFocusable(c));
            if (target) target.focus();
        }
    }

    /**
     * Blur the box and its children
     */
    blur(): void {
        super.blur();
        for (const child of this.children) {
            child.blur();
        }
    }

    /**
     * Set size and update layout
     */
    setSize(size: Size): void {
        super.setSize(size);
        this.updateLayout();
    }

    /**
     * Destroy the box and its children.
     */
    destroy(): void {
        for (const child of this.children) {
            child.destroy();
        }
        super.destroy();
    }
}

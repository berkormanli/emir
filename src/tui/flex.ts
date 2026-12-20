import { Box, type BoxOptions } from './box';
import { BaseComponent } from './base-component';
import type { Position, Size } from './types';
import type {
    FlexDirection,
    JustifyContent,
    AlignItems,
    FlexWrap
} from './layout-utils';

export type { FlexDirection, JustifyContent, AlignItems, FlexWrap };

/**
 * Flex item configuration
 */
export interface FlexItem {
    component: BaseComponent;
    flexGrow?: number;
    flexShrink?: number;
    flexBasis?: number | string;
    alignSelf?: AlignItems | 'auto';
    minSize?: number;
    maxSize?: number;
}

/**
 * Flex component options
 */
export interface FlexOptions extends BoxOptions {
    direction?: FlexDirection;
    justifyContent?: JustifyContent;
    alignItems?: AlignItems;
    flexWrap?: FlexWrap;
    gap?: number;
    rowGap?: number;
    columnGap?: number;
}

/**
 * Flex component - implements flexbox-like layout
 */
export class Flex extends Box {
    protected flexItems: FlexItem[];
    protected flexOptions: FlexOptions;
    /** Size each component had when added; the base for flex calculations. */
    private naturalSizes: Map<BaseComponent, Size> = new Map();

    constructor(
        id: string,
        options: FlexOptions = {},
        position?: Position,
        size?: Size
    ) {
        super(id, options, position, size);
        this.flexItems = [];
        this.flexOptions = {
            direction: 'row',
            justifyContent: 'start',
            alignItems: 'stretch',
            flexWrap: 'nowrap',
            gap: 0,
            ...options
        };
    }

    /**
     * Add a flex item
     */
    addFlexItem(item: FlexItem): void {
        this.flexItems.push(item);
        this.naturalSizes.set(item.component, { ...item.component.getSize() });
        this.children.push(item.component);
        this.updateLayout();
        this.markDirty();
    }

    /**
     * Remove a flex item
     */
    removeFlexItem(componentId: string): boolean {
        const index = this.flexItems.findIndex(item => item.component.getId() === componentId);
        if (index !== -1) {
            const [removed] = this.flexItems.splice(index, 1);
            this.naturalSizes.delete(removed.component);
            return this.removeChild(componentId);
        }
        return false;
    }

    /**
     * Get flex items
     */
    getFlexItems(): FlexItem[] {
        return this.flexItems;
    }

    /**
     * Base main-axis size of an item: `flexBasis` (number or percentage) if
     * given, otherwise the size the component had when it was added.
     */
    private getBaseSize(item: FlexItem, isRow: boolean, mainAxisSize: number): number {
        const basis = item.flexBasis;
        if (typeof basis === 'number') {
            return basis;
        }
        if (typeof basis === 'string' && basis.endsWith('%')) {
            return Math.floor(mainAxisSize * (parseFloat(basis) / 100));
        }
        const natural = this.naturalSizes.get(item.component) ?? item.component.getSize();
        return isRow ? natural.width : natural.height;
    }

    private clampSize(item: FlexItem, size: number): number {
        let result = Math.max(item.minSize ?? 0, size);
        if (item.maxSize !== undefined) result = Math.min(result, item.maxSize);
        return Math.max(0, Math.floor(result));
    }

    /**
     * Update layout calculations for flex
     */
    protected updateLayout(): void {
        // Let Box compute the content area (padding, margin, border)
        super.updateLayout();

        if (!this.flexItems || this.flexItems.length === 0) return;

        const direction = this.flexOptions.direction || 'row';
        const justifyContent = this.flexOptions.justifyContent || 'start';
        const alignItems = this.flexOptions.alignItems || 'stretch';
        const flexWrap = this.flexOptions.flexWrap || 'nowrap';
        const gap = this.flexOptions.gap || 0;
        const rowGap = this.flexOptions.rowGap ?? gap;
        const columnGap = this.flexOptions.columnGap ?? gap;

        const isRow = direction === 'row' || direction === 'row-reverse';
        const isReverse = direction === 'row-reverse' || direction === 'column-reverse';

        const mainAxisSize = isRow ? this.contentSize.width : this.contentSize.height;
        const crossAxisSize = isRow ? this.contentSize.height : this.contentSize.width;
        const mainGap = isRow ? columnGap : rowGap;
        const crossGap = isRow ? rowGap : columnGap;

        const visibleItems = this.flexItems.filter(item => item.component.isVisible());

        // 1. Break items into lines
        const lines: FlexItem[][] = [];
        let current: FlexItem[] = [];
        let used = 0;
        for (const item of visibleItems) {
            const base = this.clampSize(item, this.getBaseSize(item, isRow, mainAxisSize));
            const needed = current.length === 0 ? base : used + mainGap + base;
            if (flexWrap !== 'nowrap' && current.length > 0 && needed > mainAxisSize) {
                lines.push(current);
                current = [];
                used = 0;
            }
            used = current.length === 0 ? base : used + mainGap + base;
            current.push(item);
        }
        if (current.length > 0) lines.push(current);
        if (flexWrap === 'wrap-reverse') lines.reverse();

        // Cross size of each line: the whole axis for a single line,
        // otherwise the tallest item in the line
        const naturalCross = (item: FlexItem): number => {
            const natural = this.naturalSizes.get(item.component) ?? item.component.getSize();
            return isRow ? natural.height : natural.width;
        };
        const lineCrossSizes = lines.map(line =>
            lines.length === 1 ? crossAxisSize : Math.max(...line.map(naturalCross))
        );

        const origin = this.getContentOrigin();
        let crossOffset = 0;

        lines.forEach((line, lineIndex) => {
            const lineCross = lineCrossSizes[lineIndex];

            // 2. Resolve main sizes with flex-grow / flex-shrink
            const sizes = line.map(item => this.clampSize(item, this.getBaseSize(item, isRow, mainAxisSize)));
            const totalGaps = mainGap * Math.max(0, line.length - 1);
            let free = mainAxisSize - totalGaps - sizes.reduce((a, b) => a + b, 0);

            if (free > 0) {
                const totalGrow = line.reduce((sum, item) => sum + (item.flexGrow || 0), 0);
                if (totalGrow > 0) {
                    let distributed = 0;
                    line.forEach((item, i) => {
                        if (item.flexGrow) {
                            const extra = Math.floor(free * (item.flexGrow / totalGrow));
                            const next = this.clampSize(item, sizes[i] + extra);
                            distributed += next - sizes[i];
                            sizes[i] = next;
                        }
                    });
                    // Hand out the cells lost to rounding, one each, so the
                    // growing items fill the line exactly
                    let leftover = free - distributed;
                    for (let pass = 0; leftover > 0 && pass < 2; pass++) {
                        line.forEach((item, i) => {
                            if (leftover <= 0 || !item.flexGrow) return;
                            const next = this.clampSize(item, sizes[i] + 1);
                            if (next > sizes[i]) {
                                sizes[i] = next;
                                distributed++;
                                leftover--;
                            }
                        });
                    }
                    free -= distributed;
                }
            } else if (free < 0) {
                const weights = line.map((item, i) => (item.flexShrink ?? 1) * sizes[i]);
                const totalWeight = weights.reduce((a, b) => a + b, 0);
                if (totalWeight > 0) {
                    const overflow = -free;
                    line.forEach((item, i) => {
                        const cut = Math.ceil(overflow * (weights[i] / totalWeight));
                        sizes[i] = this.clampSize(item, sizes[i] - cut);
                    });
                }
                free = mainAxisSize - totalGaps - sizes.reduce((a, b) => a + b, 0);
            }

            // 3. Distribute remaining space according to justify-content
            const remaining = Math.max(0, free);
            let start = 0;
            let between = mainGap;
            switch (justifyContent) {
                case 'end':
                    start = remaining;
                    break;
                case 'center':
                    start = Math.floor(remaining / 2);
                    break;
                case 'space-between':
                    between = line.length > 1 ? mainGap + remaining / (line.length - 1) : mainGap;
                    break;
                case 'space-around': {
                    const around = remaining / line.length;
                    start = around / 2;
                    between = mainGap + around;
                    break;
                }
                case 'space-evenly': {
                    const even = remaining / (line.length + 1);
                    start = even;
                    between = mainGap + even;
                    break;
                }
            }

            // 4. Position each item on the main and cross axes
            let mainPos = start;
            line.forEach((item, i) => {
                const component = item.component;
                const mainSize = sizes[i];
                const align = !item.alignSelf || item.alignSelf === 'auto' ? alignItems : item.alignSelf;
                const itemCross = align === 'stretch'
                    ? lineCross
                    : Math.min(naturalCross(item), lineCross);

                let crossPos = 0;
                if (align === 'center') {
                    crossPos = Math.floor((lineCross - itemCross) / 2);
                } else if (align === 'end') {
                    crossPos = lineCross - itemCross;
                }
                crossPos = Math.max(0, crossPos) + crossOffset;

                let finalMain = Math.round(mainPos);
                if (isReverse) {
                    finalMain = mainAxisSize - finalMain - mainSize;
                }

                if (isRow) {
                    component.setSize({ width: mainSize, height: itemCross });
                    component.setPosition({ x: origin.x + finalMain, y: origin.y + crossPos });
                } else {
                    component.setSize({ width: itemCross, height: mainSize });
                    component.setPosition({ x: origin.x + crossPos, y: origin.y + finalMain });
                }

                mainPos += mainSize + between;
            });

            crossOffset += lineCross + crossGap;
        });
    }

    /**
     * Set flex options
     */
    setFlexOptions(options: Partial<FlexOptions>): void {
        this.flexOptions = { ...this.flexOptions, ...options };
        this.options = { ...this.options, ...options };
        this.updateLayout();
        this.markDirty();
    }

    /**
     * Get flex options
     */
    getFlexOptions(): FlexOptions {
        return this.flexOptions;
    }

    /**
     * Clear all flex items
     */
    clearFlexItems(): void {
        this.flexItems = [];
        this.naturalSizes.clear();
        this.clearChildren();
    }

    /**
     * Update a flex item's configuration
     */
    updateFlexItem(componentId: string, config: Partial<FlexItem>): boolean {
        const item = this.flexItems.find(i => i.component.getId() === componentId);
        if (item) {
            Object.assign(item, config);
            this.updateLayout();
            this.markDirty();
            return true;
        }
        return false;
    }

    /**
     * Get flex item by component ID
     */
    getFlexItem(componentId: string): FlexItem | undefined {
        return this.flexItems.find(item => item.component.getId() === componentId);
    }

    /**
     * Reorder flex items
     */
    reorderFlexItems(fromIndex: number, toIndex: number): void {
        if (fromIndex < 0 || fromIndex >= this.flexItems.length ||
            toIndex < 0 || toIndex >= this.flexItems.length) {
            return;
        }
        
        const [item] = this.flexItems.splice(fromIndex, 1);
        this.flexItems.splice(toIndex, 0, item);
        
        // Reorder children to match
        const [child] = this.children.splice(fromIndex, 1);
        this.children.splice(toIndex, 0, child);
        
        this.updateLayout();
        this.markDirty();
    }
}

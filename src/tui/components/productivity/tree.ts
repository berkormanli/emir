import { BaseComponent } from '../../base-component';
import { InputEvent, Position, Size } from '../../types';
import { ThemeManager, type ColorScheme } from '../../theme';
import { AnsiUtils } from '../../ansi-utils';
import { fitFrame, resolveComponentArgs } from '../../render-utils';

/** A node as laid out for display: its depth and the tree-guide flags. */
type VisibleNode = TreeNode & {
    _depth?: number;
    /** Whether this node is the last of its siblings. */
    _last?: boolean;
    /** For each ancestor below the root level, whether it has later siblings. */
    _guides?: boolean[];
};

export interface TreeNode {
    id: string;
    label: string;
    icon?: string;
    children?: TreeNode[];
    expanded?: boolean;
    selected?: boolean;
    disabled?: boolean;
    data?: any;
    tooltip?: string;
    loadChildren?: () => Promise<TreeNode[]>;
    hasChildren?: boolean;
}

export interface TreeConfig {
    multiSelect?: boolean;
    showIcons?: boolean;
    showLines?: boolean;
    indentSize?: number;
    virtualScrolling?: boolean;
    itemHeight?: number;
    searchPlaceholder?: string;
    searchable?: boolean;
    expandOnSelect?: boolean;
    lazyLoad?: boolean;
    showCounts?: boolean;
    keyboardNavigation?: boolean;
    /** Optional error handler for failed lazy loads (avoids writing to stderr during rendering). */
    onLoadError?: (node: TreeNode, error: unknown) => void;
    nodes?: TreeNode[];
}

export type TreeOptions = TreeConfig;

export class Tree extends BaseComponent {
    private nodes: TreeNode[] = [];
    private expandedIds: Set<string> = new Set();
    private selectedIds: Set<string> = new Set();
    private config: Required<Omit<TreeConfig, 'nodes'>>;
    private theme: ThemeManager;
    private selectedIndex = 0;
    private searchTerm = '';
    private isSearching = false;
    private searchResults: TreeNode[] = [];
    private loadingNodes: Set<string> = new Set();
    private virtualOffset = 0;
    private visibleNodes: VisibleNode[] = [];
    private nodePaths: Map<string, TreeNode[]> = new Map();

    constructor(id: string, options?: TreeOptions, position?: Position, size?: Size);
    constructor(id: string, position: Position, size: Size, config?: TreeConfig);
    constructor(
        id: string,
        optionsOrPosition?: TreeOptions | Position,
        positionOrSize?: Position | Size,
        sizeOrConfig?: Size | TreeConfig
    ) {
        const { position, size, options: config } = resolveComponentArgs<TreeOptions>(
            optionsOrPosition,
            positionOrSize,
            sizeOrConfig,
            { width: 40, height: 15 }
        );
        super(id, position, size);
        this.config = {
            multiSelect: config.multiSelect ?? false,
            showIcons: config.showIcons ?? true,
            showLines: config.showLines ?? true,
            indentSize: config.indentSize ?? 2,
            virtualScrolling: config.virtualScrolling ?? true,
            itemHeight: config.itemHeight ?? 1,
            searchPlaceholder: config.searchPlaceholder ?? 'Search...',
            searchable: config.searchable ?? false,
            expandOnSelect: config.expandOnSelect ?? false,
            lazyLoad: config.lazyLoad ?? false,
            showCounts: config.showCounts ?? true,
            keyboardNavigation: config.keyboardNavigation ?? true,
            onLoadError: config.onLoadError ?? (() => {})
        };
        this.theme = ThemeManager.getInstance();
        if (config.nodes) this.setNodes(config.nodes);
    }

    setNodes(nodes: TreeNode[]): void {
        this.nodes = nodes;
        // Honor `expanded: true` on the nodes passed in
        const seed = (list: TreeNode[]) => list.forEach((node) => {
            if (node.expanded) this.expandedIds.add(node.id);
            if (node.children) seed(node.children);
        });
        seed(nodes);
        this.updateNodePaths();
        this.updateVisibleNodes();
        this.markDirty();
    }

    getNodes(): readonly TreeNode[] {
        return this.nodes;
    }

    expandNode(nodeId: string): void {
        const node = this.findNode(nodeId);
        if (!node) return;
        const hasChildren = !!node.children && node.children.length > 0;
        const canLoad = !hasChildren && (node.hasChildren || this.config.lazyLoad) && !!node.loadChildren;
        if (hasChildren || canLoad) {
            this.expandedIds.add(nodeId);
            if (canLoad) {
                this.loadChildren(node);
            }
            this.updateVisibleNodes();
            this.markDirty();
        }
    }

    collapseNode(nodeId: string): void {
        this.expandedIds.delete(nodeId);
        this.updateVisibleNodes();
        this.markDirty();
    }

    toggleNode(nodeId: string): void {
        if (this.expandedIds.has(nodeId)) {
            this.collapseNode(nodeId);
        } else {
            this.expandNode(nodeId);
        }
    }

    selectNode(nodeId: string, addToSelection: boolean = false): void {
        const node = this.findNode(nodeId);
        if (!node || node.disabled) return;

        if (this.config.multiSelect && addToSelection) {
            if (this.selectedIds.has(nodeId)) {
                this.selectedIds.delete(nodeId);
            } else {
                this.selectedIds.add(nodeId);
            }
        } else {
            this.selectedIds.clear();
            this.selectedIds.add(nodeId);
        }

        if (this.config.expandOnSelect) {
            this.expandNode(nodeId);
        }

        this.markDirty();
    }

    clearSelection(): void {
        this.selectedIds.clear();
        this.markDirty();
    }

    getSelectedNodes(): TreeNode[] {
        return Array.from(this.selectedIds)
            .map(id => this.findNode(id))
            .filter(Boolean) as TreeNode[];
    }

    search(term: string): void {
        this.searchTerm = term;
        this.isSearching = this.searchTerm.length > 0;

        if (this.isSearching) {
            this.searchResults = this.performSearch(this.searchTerm.toLowerCase());
        } else {
            this.searchResults = [];
        }

        this.updateVisibleNodes();
        this.markDirty();
    }

    private performSearch(term: string): TreeNode[] {
        const results: TreeNode[] = [];

        const searchRecursive = (nodes: TreeNode[]): void => {
            for (const node of nodes) {
                if (node.label.toLowerCase().includes(term)) {
                    results.push(node);
                    this.expandPath(node.id);
                }

                if (node.children) {
                    searchRecursive(node.children);
                }
            }
        };

        searchRecursive(this.nodes);
        return results;
    }

    private expandPath(nodeId: string): void {
        const path = this.nodePaths.get(nodeId);
        if (path) {
            for (let i = 0; i < path.length - 1; i++) {
                this.expandedIds.add(path[i].id);
            }
        }
    }

    private async loadChildren(node: TreeNode): Promise<void> {
        if (!node.loadChildren || this.loadingNodes.has(node.id)) return;

        this.loadingNodes.add(node.id);
        this.markDirty();

        try {
            const children = await node.loadChildren();
            if (children && children.length > 0) {
                node.children = children;
                node.hasChildren = true;
                this.updateNodePaths();
                this.updateVisibleNodes();
            }
        } catch (error) {
            this.config.onLoadError(node, error);
        } finally {
            this.loadingNodes.delete(node.id);
            this.markDirty();
        }
    }

    private findNode(nodeId: string, nodes: TreeNode[] = this.nodes): TreeNode | null {
        for (const node of nodes) {
            if (node.id === nodeId) return node;
            if (node.children) {
                const found = this.findNode(nodeId, node.children);
                if (found) return found;
            }
        }
        return null;
    }

    private updateNodePaths(): void {
        this.nodePaths.clear();

        const buildPaths = (nodes: TreeNode[], path: TreeNode[] = []): void => {
            for (const node of nodes) {
                const nodePath = [...path, node];
                this.nodePaths.set(node.id, nodePath);
                if (node.children) {
                    buildPaths(node.children, nodePath);
                }
            }
        };

        buildPaths(this.nodes);
    }

    private updateVisibleNodes(): void {
        if (this.isSearching && this.searchTerm) {
            this.visibleNodes = this.searchResults;
        } else {
            this.visibleNodes = [];
            this.flattenNodes(this.nodes, 0);
        }

        this.selectedIndex = Math.max(0, Math.min(this.selectedIndex, this.visibleNodes.length - 1));

        if (this.config.virtualScrolling) {
            const viewportHeight = this.getViewportRows();
            const maxOffset = Math.max(0, this.visibleNodes.length - viewportHeight);
            this.virtualOffset = Math.min(this.virtualOffset, maxOffset);
            this.ensureSelectedVisible();
        }
    }

    private flattenNodes(nodes: TreeNode[], depth: number, guides: boolean[] = []): void {
        nodes.forEach((node, index) => {
            const last = index === nodes.length - 1;
            this.visibleNodes.push({ ...node, _depth: depth, _last: last, _guides: guides });

            if (this.expandedIds.has(node.id) && node.children) {
                // Root-level nodes draw no connector, so they add no guide
                this.flattenNodes(node.children, depth + 1, depth === 0 ? [] : [...guides, !last]);
            }
        });
    }

    handleInput(input: InputEvent): boolean {
        if (!this.config.keyboardNavigation) return false;

        if (input.type === 'paste' && this.isSearching && input.text) {
            const clean = input.text.replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/[\r\n]+/g, ' ');
            if (clean) this.search(this.searchTerm + clean);
            return true;
        }

        if (input.type === 'key') {
            // While the search line is open, printable keys go to the query
            if (this.isSearching && !input.ctrl && !input.alt && input.key) {
                if (input.key.length === 1 || input.key === 'space') {
                    this.search(this.searchTerm + (input.key === 'space' ? ' ' : input.key));
                    return true;
                }
                if (input.key === 'backspace') {
                    // Keep the search line open when the query becomes empty
                    this.search(this.searchTerm.slice(0, -1));
                    this.isSearching = true;
                    return true;
                }
            }

            switch (input.key) {
                case 'up':
                case 'ArrowUp':
                    this.navigateUp();
                    return true;

                case 'down':
                case 'ArrowDown':
                    this.navigateDown();
                    return true;

                case 'left':
                case 'ArrowLeft':
                    this.navigateLeft();
                    return true;

                case 'right':
                case 'ArrowRight':
                    this.navigateRight();
                    return true;

                case 'enter':
                case 'Return':
                case 'space':
                case ' ':
                    this.activateSelected();
                    return true;

                case 'home':
                    this.selectedIndex = 0;
                    this.ensureSelectedVisible();
                    this.markDirty();
                    return true;

                case 'end':
                    this.selectedIndex = Math.max(0, this.visibleNodes.length - 1);
                    this.ensureSelectedVisible();
                    this.markDirty();
                    return true;

                case 'a':
                    if (input.ctrl) {
                        this.selectAll();
                        return true;
                    }
                    break;

                case '/':
                    if (this.config.searchable && !this.isSearching) {
                        this.isSearching = true;
                        this.searchTerm = '';
                        this.markDirty();
                        return true;
                    }
                    break;

                case 'escape':
                    if (!this.isSearching) return false;
                    this.isSearching = false;
                    this.searchTerm = '';
                    this.searchResults = [];
                    this.updateVisibleNodes();
                    this.markDirty();
                    return true;
            }
        } else if (input.type === 'mouse') {
            return this.handleMouseInput(input);
        }

        return false;
    }

    private handleMouseInput(input: InputEvent): boolean {
        if (!input.mouse) return false;

        const x = input.mouse.x - this.position.x;
        const top = this.config.searchable ? 1 : 0;
        const y = input.mouse.y - this.position.y - top;

        if (y < 0) {
            return top > 0 && input.mouse.action === 'press';
        }

        const itemIndex = y + this.virtualOffset;
        if (itemIndex >= 0 && itemIndex < this.visibleNodes.length) {
            const node = this.visibleNodes[itemIndex];
            const markerX = AnsiUtils.visibleLength(this.guidePrefix(node));

            if (this.isExpandable(node) && x >= markerX && x < markerX + 2) {
                if (input.mouse.action === 'press') {
                    this.toggleNode(node.id);
                    return true;
                }
            } else {
                if (input.mouse.action === 'press') {
                    this.selectedIndex = itemIndex;
                    this.selectNode(node.id, input.ctrl);
                    return true;
                }
            }
        }

        return false;
    }

    private navigateUp(): void {
        if (this.selectedIndex > 0) {
            this.selectedIndex--;
            this.ensureSelectedVisible();
            this.markDirty();
        }
    }

    private navigateDown(): void {
        if (this.selectedIndex < this.visibleNodes.length - 1) {
            this.selectedIndex++;
            this.ensureSelectedVisible();
            this.markDirty();
        }
    }

    /** Collapse the node, or move to its parent when it is already closed. */
    private navigateLeft(): void {
        const selectedNode = this.getSelectedNode();
        if (!selectedNode) return;
        if (this.expandedIds.has(selectedNode.id) && this.isExpandable(selectedNode)) {
            this.collapseNode(selectedNode.id);
            return;
        }
        const path = this.nodePaths.get(selectedNode.id);
        const parent = path && path.length > 1 ? path[path.length - 2] : null;
        if (parent) {
            const index = this.visibleNodes.findIndex(n => n.id === parent.id);
            if (index !== -1) {
                this.selectedIndex = index;
                this.ensureSelectedVisible();
                this.markDirty();
            }
        }
    }

    /** Expand the node, or move to its first child when it is already open. */
    private navigateRight(): void {
        const selectedNode = this.getSelectedNode();
        if (!selectedNode || !this.isExpandable(selectedNode)) return;
        if (!this.expandedIds.has(selectedNode.id)) {
            this.expandNode(selectedNode.id);
        } else if (selectedNode.children && selectedNode.children.length > 0 && !this.isSearching) {
            this.navigateDown();
        }
    }

    private isExpandable(node: TreeNode): boolean {
        return (!!node.children && node.children.length > 0) || !!node.hasChildren;
    }

    private activateSelected(): void {
        const selectedNode = this.getSelectedNode();
        if (selectedNode) {
            this.selectNode(selectedNode.id, this.config.multiSelect);
            if (selectedNode.children && selectedNode.children.length > 0) {
                this.toggleNode(selectedNode.id);
            }
        }
    }

    private selectAll(): void {
        if (this.config.multiSelect) {
            this.selectedIds.clear();
            const allIds = this.getAllNodeIds(this.nodes);
            for (const id of allIds) {
                this.selectedIds.add(id);
            }
            this.markDirty();
        }
    }

    private getAllNodeIds(nodes: TreeNode[]): string[] {
        const ids: string[] = [];
        for (const node of nodes) {
            ids.push(node.id);
            if (node.children) {
                ids.push(...this.getAllNodeIds(node.children));
            }
        }
        return ids;
    }

    private getSelectedNode(): TreeNode | null {
        if (this.selectedIndex >= 0 && this.selectedIndex < this.visibleNodes.length) {
            return this.visibleNodes[this.selectedIndex];
        }
        return null;
    }

    private ensureSelectedVisible(): void {
        if (!this.config.virtualScrolling) return;

        const viewportHeight = this.getViewportRows();

        if (this.selectedIndex < this.virtualOffset) {
            this.virtualOffset = this.selectedIndex;
        } else if (this.selectedIndex >= this.virtualOffset + viewportHeight) {
            this.virtualOffset = this.selectedIndex - viewportHeight + 1;
        }
    }

    /**
     * Rows available for nodes (the search line takes one when searchable).
     */
    private getViewportRows(): number {
        const rows = Math.floor(this.size.height / Math.max(1, this.config.itemHeight));
        return Math.max(0, rows - (this.config.searchable ? 1 : 0));
    }

    /**
     * The guide lines drawn before a node's expand marker. With `showLines`,
     * nested nodes get `├─`/`└─` connectors and `│` continuation lines, one
     * unit (`indentSize`, at least 2) per level; without, plain indentation.
     * Search results are listed flat.
     */
    private guidePrefix(node: VisibleNode): string {
        const depth = node._depth ?? 0;
        if (depth === 0) return '';
        if (!this.config.showLines) return ' '.repeat(depth * Math.max(0, this.config.indentSize));
        const unit = Math.max(2, this.config.indentSize);
        const guides = node._guides ?? [];
        let prefix = '';
        for (const more of guides) {
            prefix += (more ? '│' : ' ') + ' '.repeat(unit - 1);
        }
        prefix += (node._last ? '└' : '├') + '─'.repeat(unit - 1);
        return prefix;
    }

    private nodeIcon(node: TreeNode, expanded: boolean): string {
        if (node.icon) return node.icon;
        if (this.isExpandable(node)) return expanded ? '📂' : '📁';
        return '📄';
    }

    /** Paint a full-width row with the selection background. */
    private highlightRow(row: string): string {
        const colors = this.theme.getCurrentTheme().colors;
        if (this.theme.getColorCapabilities() === 0) {
            return AnsiUtils.reverse() + AnsiUtils.stripAnsi(row) + AnsiUtils.reset();
        }
        const on = AnsiUtils.setBackgroundColor(colors.selection);
        const reset = AnsiUtils.reset();
        return on + row.split(reset).join(reset + on) + reset;
    }

    render(): string {
        const { width, height } = this.size;
        const lines: string[] = [];
        const theme = this.theme;

        if (this.config.searchable) {
            if (this.isSearching) {
                const cursor = theme.getColorCapabilities() === 0 ? '_' : AnsiUtils.reverse() + ' ' + AnsiUtils.reset();
                const count = this.searchTerm ? `${this.visibleNodes.length} found` : '';
                const left = theme.applyColor('Search: ', 'warning') + theme.applyColor(this.searchTerm, 'textPrimary') + cursor;
                const room = width - AnsiUtils.visibleLength(left);
                lines.push(count && room > count.length + 1
                    ? left + ' '.repeat(room - count.length) + theme.applyColor(count, 'muted')
                    : AnsiUtils.fit(left, width));
            } else {
                lines.push(AnsiUtils.fit(theme.applyColor('/ ', 'textSecondary') +
                    theme.applyColor(this.config.searchPlaceholder, 'textDisabled'), width));
            }
        }

        const startIdx = this.virtualOffset;
        const endIdx = Math.min(this.visibleNodes.length, this.virtualOffset + this.getViewportRows());

        if (this.isSearching && this.searchTerm && this.visibleNodes.length === 0) {
            lines.push(theme.applyColor(AnsiUtils.truncate('  No matches', width, '…'), 'textDisabled'));
        }

        for (let i = startIdx; i < endIdx; i++) {
            const node = this.visibleNodes[i];
            const isSelected = this.selectedIds.has(node.id);
            const isCursor = this.state.focused && i === this.selectedIndex;
            const isLoading = this.loadingNodes.has(node.id);
            const expandable = this.isExpandable(node);
            const expanded = expandable && this.expandedIds.has(node.id);

            const guide = this.guidePrefix(node);
            let marker: string;
            if (isLoading) {
                marker = '⠋';
            } else if (expandable) {
                marker = expanded ? '▾' : '▸';
            } else {
                marker = this.config.showLines && guide ? '─' : ' ';
            }

            let line = theme.applyColor(guide, 'border');
            line += theme.applyColor(marker, expandable || isLoading ? 'textSecondary' : 'border') + ' ';

            if (this.config.showIcons) {
                line += this.nodeIcon(node, expanded) + ' ';
            }

            let labelColor: keyof ColorScheme = 'textPrimary';
            if (node.disabled) labelColor = 'textDisabled';
            else if (isCursor) labelColor = 'selectionText';
            else if (isSelected) labelColor = 'primary';
            const used = AnsiUtils.visibleLength(line);
            const countText = this.config.showCounts && node.children && node.children.length > 0
                ? ` (${node.children.length})` : '';

            const label = AnsiUtils.truncate(node.label, Math.max(1, width - used - countText.length), '…');
            const styledLabel = theme.applyColor(label, labelColor);
            line += (isSelected || (expandable && !node.disabled) ? AnsiUtils.bold() : '') + styledLabel;
            if (countText && used + AnsiUtils.visibleLength(label) + countText.length <= width) {
                line += theme.applyColor(countText, isCursor ? 'selectionText' : 'muted');
            }

            if (this.isSearching && this.searchTerm) {
                const path = (this.nodePaths.get(node.id) ?? []).slice(0, -1).map(n => n.label).join('/');
                const room = width - AnsiUtils.visibleLength(line) - 2;
                if (path && room >= 4) {
                    line += '  ' + theme.applyColor(AnsiUtils.truncate(path, room, '…'), 'muted');
                }
            }

            line = AnsiUtils.fit(line, width);
            lines.push(isCursor ? this.highlightRow(line) : line);
        }

        this.markClean();
        return fitFrame(lines, width, height);
    }
}

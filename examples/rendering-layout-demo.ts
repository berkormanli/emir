#!/usr/bin/env bun
/**
 * Rendering & Layout Engine Demo
 * Demonstrates advanced rendering, layout, and virtualization features
 */

import { TUI } from '../src/tui/index.js';
import { AdvancedContainer } from '../src/tui/advanced-container.js';
import { EnhancedWindowManager } from '../src/tui/enhanced-window-manager.js';
import { VirtualizedList, VirtualizedTable, VirtualizedLog, type ColumnDefinition } from '../src/tui/virtualized-renderer.js';
import { Window, overlayLines } from '../src/tui/window.js';
import { Box } from '../src/tui/box.js';

/**
 * EnhancedWindowManager and AdvancedContainer composite their children with
 * plain string slicing, which breaks on ANSI-styled output. These subclasses
 * keep all of their layout, snapping and tiling behaviour and only replace the
 * final compositing step with the ANSI-aware `overlayLines` helper.
 */
class DemoWindowManager extends EnhancedWindowManager {
    private zOrder: string[] = [];

    focusWindow(windowId: string): void {
        super.focusWindow(windowId);
        this.zOrder = this.zOrder.filter(id => id !== windowId).concat(windowId);
    }

    render(): string {
        const { width, height } = this.getSize();
        let canvas = Array.from({ length: height }, () => ' '.repeat(width));
        const windows = this.getChildren().filter((c): c is Window => c instanceof Window);
        windows.sort((a, b) => this.zOrder.indexOf(a.getId()) - this.zOrder.indexOf(b.getId()));
        for (const window of windows) {
            const content = window.render();
            if (!content) continue;
            const pos = window.getPosition();
            canvas = overlayLines(canvas, content.split('\n'), pos.x, pos.y, width);
        }
        this.markClean();
        return canvas.join('\n');
    }
}

class DemoContainer extends AdvancedContainer {
    private boxes: Box[] = [];

    addBox(box: Box, props: Parameters<AdvancedContainer['addChild']>[1]): void {
        this.boxes.push(box);
        this.addChild(box, props);
    }

    render(): string {
        super.render(); // runs the flex layout and positions the children
        const { width, height } = this.getSize();
        const origin = this.getPosition();
        let canvas = Array.from({ length: height }, () => ' '.repeat(width));
        for (const box of this.boxes) {
            const pos = box.getPosition();
            canvas = overlayLines(canvas, box.render().split('\n'), pos.x - origin.x, pos.y - origin.y, width);
        }
        return canvas.join('\n');
    }
}

async function main() {
    // Create TUI instance with enhanced rendering (mouse for click/drag)
    const tui = new TUI(
        'Rendering & Layout Demo',
        '1.0.0',
        'Advanced rendering and layout engine demonstration',
        { mouse: true }
    );

    await tui.start();

    // Get terminal size (the last row is kept for the key help bar)
    const fullSize = tui.getTerminalSize();
    const terminalSize = { width: fullSize.width, height: fullSize.height - 1 };

    // Create enhanced window manager
    const windowManager = new DemoWindowManager('main-window-manager', {
        snapZones: {
            enabled: true,
            threshold: 10,
            snapToEdges: true,
            snapToCorners: true
        },
        enableTiling: true
    }, terminalSize);

    tui.addComponent(windowManager);

    // Demo 1: Advanced Container Layout
    const layoutDemo = new Window('layout-demo', {
        title: 'Advanced Layout Demo'
    }, { width: 60, height: 20 });

    const container = new DemoContainer('demo-container', { x: 1, y: 2 }, { width: 58, height: 16 });

    // Create child components with different constraints
    const box1 = new Box('box1', {
        title: 'Flex Item 1',
        border: true,
        borderStyle: 'single',
        padding: 1
    });
    box1.size = { width: 20, height: 5 };

    const box2 = new Box('box2', {
        title: 'Flex Item 2',
        border: true,
        borderStyle: 'double',
        padding: 1
    });
    box2.size = { width: 20, height: 5 };

    const box3 = new Box('box3', {
        title: 'Flex Item 3',
        border: true,
        borderStyle: 'rounded',
        padding: 1
    });
    box3.size = { width: 20, height: 5 };

    // Add children with layout constraints. Flex items take their cross
    // size from the constraints (minHeight), and the layout math needs all
    // four margin sides.
    container.addBox(box1, {
        constraints: {
            flex: true,
            flexGrow: 1,
            minWidth: 15,
            minHeight: 5
        },
        margin: { top: 0, right: 1, bottom: 1, left: 0 }
    });

    container.addBox(box2, {
        constraints: {
            flex: true,
            flexGrow: 2,
            maxWidth: 30,
            minHeight: 5
        },
        margin: { top: 0, right: 1, bottom: 1, left: 0 }
    });

    container.addBox(box3, {
        constraints: {
            flex: true,
            flexGrow: 1,
            aspectRatio: 3,
            minHeight: 5
        },
        margin: { top: 0, right: 0, bottom: 1, left: 0 }
    });

    // Configure layout
    container.setDirection('row');
    container.setJustifyContent('space-between');
    container.setAlignItems('center');
    container.setGap(2);

    layoutDemo.addChild(container);
    windowManager.addWindow(layoutDemo, { x: 2, y: 1 });

    // Demo 2: Virtualized List with large dataset
    const listDemo = new Window('list-demo', {
        title: 'Virtualized List (10,000 items)'
    }, { width: 50, height: 20 });

    const virtualList = new VirtualizedList('large-list', { x: 1, y: 2 }, { width: 48, height: 16 }, {
        itemHeight: 1,
        overscan: 10,
        enableSelection: true,
        enableMultiSelect: true,
        showNumbers: true
    });

    // Generate large dataset
    const largeDataset = [];
    for (let i = 1; i <= 10000; i++) {
        largeDataset.push({
            id: `item-${i}`,
            data: `Item ${i}: Sample data for virtualized rendering`
        });
    }

    virtualList.setItems(largeDataset);
    listDemo.addChild(virtualList);
    windowManager.addWindow(listDemo, { x: 55, y: 1 });

    // Demo 3: Virtualized Table
    const tableDemo = new Window('table-demo', {
        title: 'Virtualized Table'
    }, { width: 70, height: 20 });

    const columns: ColumnDefinition[] = [
        { id: 'id', title: 'ID', width: 8, sortable: true },
        { id: 'name', title: 'Name', width: 20, sortable: true },
        { id: 'value', title: 'Value', width: 15, align: 'right', sortable: true },
        { id: 'status', title: 'Status', width: 12, sortable: false }
    ];

    const virtualTable = new VirtualizedTable('data-table', columns, { x: 1, y: 3 }, { width: 68, height: 15 }, {
        stickyHeader: true,
        enableSelection: true,
        overscan: 5
    });

    // Generate table data
    const tableData = [];
    for (let i = 1; i <= 1000; i++) {
        tableData.push({
            id: `T${i.toString().padStart(4, '0')}`,
            name: `Sample Entry ${i}`,
            value: Math.random() * 1000,
            status: i % 3 === 0 ? 'Active' : i % 3 === 1 ? 'Pending' : 'Inactive'
        });
    }

    virtualTable.setItems(tableData.map(item => ({ id: item.id, data: item })));
    tableDemo.addChild(virtualTable);
    windowManager.addWindow(tableDemo, { x: 5, y: 22 });

    // Demo 4: Virtualized Log Viewer
    const logDemo = new Window('log-demo', {
        title: 'Virtualized Log Viewer'
    }, { width: 80, height: 15 });

    const virtualLog = new VirtualizedLog('log-viewer', { x: 1, y: 2 }, { width: 78, height: 11 }, {
        showTimestamp: true,
        showLevel: true,
        showSource: true,
        maxMessageLength: 80
    });

    // Generate log entries
    const logEntries = [];
    const levels: Array<'debug' | 'info' | 'warn' | 'error'> = ['debug', 'info', 'warn', 'error'];
    const sources = ['auth', 'database', 'api', 'cache', 'worker'];

    for (let i = 1; i <= 5000; i++) {
        const level = levels[Math.floor(Math.random() * levels.length)];
        const source = sources[Math.floor(Math.random() * sources.length)];

        logEntries.push({
            id: `log-${i}`,
            timestamp: new Date(Date.now() - Math.random() * 86400000), // Random time in last day
            level,
            message: `This is a ${level} message from ${source} module with some detailed information that might wrap to multiple lines`,
            source
        });
    }

    virtualLog.addLogEntries(logEntries);
    logDemo.addChild(virtualLog);
    windowManager.addWindow(logDemo, { x: 2, y: 43 });

    // Fit all four windows on screen (same as Alt+1) and focus the first
    windowManager.applyTilingLayout('grid-2x2');
    windowManager.focusWindow('layout-demo');

    // Key help bar on the last row
    const helpBar = new Box('help-bar', {
        content: 'Alt+←/→ snap  Alt+↑ maximize  Alt+↓ restore  Alt+1..5 tile  Alt+F4 close  Esc quit'
    }, { x: 0, y: fullSize.height - 1 }, { width: fullSize.width, height: 1 });
    tui.addComponent(helpBar);

    // Print the full key reference once the TUI has restored the terminal
    // (Escape and Ctrl+C stop the TUI and exit; that is the TUI default)
    tui.onStop(printControls);

    // Handle terminal resize
    tui.onResize((newSize) => {
        windowManager.updateTerminalSize({ width: newSize.width, height: newSize.height - 1 });
        helpBar.setPosition({ x: 0, y: newSize.height - 1 });
        helpBar.setSize({ width: newSize.width, height: 1 });
    });

    // Initial render
    tui.render();
}

// Demo window management features
function printControls(): void {
    console.log('\n=== Enhanced Window Manager Controls ===');
    console.log('Window Snapping:');
    console.log('  Alt + Arrow Keys: Snap focused window to edges');
    console.log('  Alt + Up: Maximize window');
    console.log('  Alt + Down: Restore window');
    console.log('\nTiling Layouts:');
    console.log('  Alt + 1: 2x2 Grid layout');
    console.log('  Alt + 2: 3x3 Grid layout');
    console.log('  Alt + 3: Master-Pane layout');
    console.log('  Alt + 4: Vertical split');
    console.log('  Alt + 5: Horizontal split');
    console.log('\nGeneral Controls:');
    console.log('  Alt + Tab: Cycle windows');
    console.log('  Alt + F4: Close focused window');
    console.log('  Mouse drag: Move windows (auto-snap to edges)');
    console.log('  Click: Focus window');
    console.log('\nVirtualized Controls:');
    console.log('  Arrow Keys: Navigate');
    console.log('  Page Up/Down: Scroll page');
    console.log('  Home/End: Jump to top/bottom');
    console.log('  Enter/Space: Select item (list/table)');
    console.log('  Click: Focus and select');
    console.log('\nPress ESC to exit...\n');
}

// Run the demo
main().catch(console.error);
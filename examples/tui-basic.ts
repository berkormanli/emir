#!/usr/bin/env bun

/**
 * Basic TUI example: a custom component, terminal capability detection,
 * live updates and resize handling.
 *
 *   bun examples/tui-basic.ts
 *
 * Press Ctrl+C, Escape or q to exit.
 */

import { TUI, BaseComponent, AnsiUtils, Box } from '../src/index';

/** A minimal custom component: renders a list of lines. */
class TextBlock extends BaseComponent {
    private lines: string[];

    constructor(id: string, lines: string[]) {
        super(id, { x: 0, y: 0 }, TextBlock.measure(lines));
        this.lines = lines;
    }

    private static measure(lines: string[]) {
        return { width: Math.max(0, ...lines.map(l => AnsiUtils.visibleLength(l))), height: lines.length };
    }

    setLines(lines: string[]): void {
        this.lines = lines;
        this.setSize(TextBlock.measure(lines));
    }

    render(): string {
        this.markClean();
        return this.lines.join('\n');
    }
}

async function main() {
    const tui = new TUI('Basic TUI Example', '1.0.0', 'A simple TUI demonstration', {
        renderMode: 'diff', // only redraw what changed
        exitProcess: false  // return from run() on Escape/Ctrl+C instead of exiting
    });

    if (!tui.terminal.isTUISupported()) {
        console.error(`TUI is not supported here: ${tui.terminal.getUnsupportedReason()}`);
        process.exit(1);
    }

    const info = new TextBlock('info', []);
    const frame = new Box('frame', {
        border: true,
        borderStyle: 'rounded',
        title: 'Welcome to emir',
        padding: [1, 2],
        horizontalAlign: 'start',
        verticalAlign: 'start'
    });
    frame.addChild(info);

    const describe = () => {
        const caps = tui.getCapabilities();
        const size = tui.getTerminalSize();
        const platform = tui.terminal.getPlatformInfo();
        const yesNo = (v: boolean) => v ? AnsiUtils.colorText('yes', 2) : AnsiUtils.colorText('no', 1);
        info.setLines([
            AnsiUtils.bold() + 'Terminal capabilities' + AnsiUtils.reset(),
            '',
            `Terminal:  ${platform.terminal} (${platform.platform})`,
            `Support:   ${tui.terminal.getSupportLevel()}`,
            `Colors:    ${caps.colors === 16777216 ? 'true color' : caps.colors}`,
            `Unicode:   ${yesNo(caps.unicode)}`,
            `Mouse:     ${yesNo(caps.mouse)}`,
            `Size:      ${size.width} x ${size.height}  (try resizing)`,
            `Time:      ${new Date().toLocaleTimeString()}`,
            '',
            AnsiUtils.dim() + 'Press q, Escape or Ctrl+C to exit' + AnsiUtils.reset()
        ]);
        // Re-run the box layout for the new content size
        frame.setOptions({});
    };

    describe();
    tui.setRootComponent(frame);
    tui.onKey('q', () => tui.stop());
    tui.onResize(() => describe());

    // Update the clock every second; diff rendering only rewrites changed cells
    const timer = setInterval(() => {
        describe();
        tui.requestRender();
    }, 1000);
    tui.onStop(() => clearInterval(timer));

    await tui.run();
    console.log('Goodbye!');
}

main().catch((error) => {
    console.error('Error:', error instanceof Error ? error.message : error);
    process.exit(1);
});

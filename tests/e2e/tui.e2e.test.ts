/**
 * End-to-end TUI and HybridCLI tests against the built package bundle (`dist/index.js`).
 */

import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { canAllocatePty, createScenario, PseudoTerminal, runCommand } from '../../src/testing/pseudoterminal';
import { AnsiUtils } from '../../src/index';

const FIXTURE = join(__dirname, '../fixtures/tui-fixture.mjs');
const HAS_PTY = canAllocatePty();

describe('TUI End-to-End Tests', () => {
    describe('non-TTY environment handling', () => {
        it('reports unsupported terminal when stdout/stdin are piped', async () => {
            const { output, exitCode } = await runCommand('node', [FIXTURE, '--check-support']);
            expect(exitCode).toBe(0);
            const info = JSON.parse(output.trim());
            expect(info.supported).toBe(false);
            expect(info.level).toBe('none');
            expect(typeof info.reason).toBe('string');
        });

        it('rejects direct TUI.start() cleanly without a TTY', async () => {
            const { output, exitCode } = await runCommand('node', [FIXTURE, '--direct-start']);
            expect(exitCode).toBe(1);
            expect(output).toContain('START_ERROR:');
            expect(output).toContain('not supported');
        });

        it('runs HybridCLI in plain CLI mode without a TTY', async () => {
            const { output, exitCode } = await runCommand('node', [FIXTURE, 'hello']);
            expect(exitCode).toBe(0);
            expect(output).toContain('HYBRID_HELLO');
        });

        it('falls back to CLI help when -i is passed without a TTY', async () => {
            const { output, exitCode } = await runCommand('node', [FIXTURE, '-i']);
            expect(exitCode).toBe(0);
            expect(output).toContain('Interactive mode is not available');
            expect(output).toContain('Usage:');
        });
    });

    describe.skipIf(!HAS_PTY)('interactive PTY flows', () => {
        it('renders a menu, navigates with arrows, and selects with Enter', async () => {
            const scenario = createScenario({ pty: true, cols: 80, rows: 24, timeout: 8000 })
                .spawn('node', [FIXTURE, '--raw-menu'])
                .waitFor('Fixture Menu', 5000)
                .sendKey('down')
                .sendKey('enter')
                .waitFor('SELECTED:beta', 5000);

            const { output, exitCode } = await scenario.execute();
            expect(exitCode).toBe(0);
            expect(output).toContain('Fixture Menu');
            expect(output).toContain('SELECTED:beta');
        }, 15000);

        it('exits cleanly on Escape without selecting', async () => {
            const scenario = createScenario({ pty: true, cols: 80, rows: 24, timeout: 8000 })
                .spawn('node', [FIXTURE, '--raw-menu'])
                .waitFor('Fixture Menu', 5000)
                .sendKey('escape')
                .waitFor('CANCELLED', 5000);

            const { output, exitCode } = await scenario.execute();
            expect(exitCode).toBe(0);
            expect(output).toContain('CANCELLED');
        }, 15000);

        it('supports Tab, Shift+Tab, navigation, overlays, theme cycling, and clean Ctrl+C exit in demo:all', async () => {
            const demoPath = join(__dirname, '../../examples/test-everything.ts');
            const pty = new PseudoTerminal({ pty: true, cols: 100, rows: 30, timeout: 15000 });
            const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
            const waitNew = async (fromLen: number, needle: string, timeoutMs = 4000) => {
                const start = Date.now();
                while (Date.now() - start < timeoutMs) {
                    const delta = AnsiUtils.stripAnsi(pty.getOutput().slice(fromLen));
                    if (delta.includes(needle)) return delta;
                    await sleep(40);
                }
                const tail = AnsiUtils.stripAnsi(pty.getOutput().slice(fromLen));
                throw new Error(`Timeout waiting for ${JSON.stringify(needle)}; got: ${JSON.stringify(tail.slice(-400))}`);
            };

            try {
                await pty.spawn('bun', [demoPath]);
                const initial = AnsiUtils.stripAnsi(await pty.waitFor(/Demos \(14\)/, 6000));
                expect(initial).toContain('Primitives & Feedback');
                await sleep(200);

                // First Tab press moves focus from left Menu to right Step Task button; Enter triggers it
                let mark = pty.getOutput().length;
                pty.sendKey('tab');
                await sleep(150);
                pty.sendKey('enter');
                await waitNew(mark, 'Clicks: 1');

                // Shift+Tab returns focus to left Menu; Down + Enter switches to Demo 02
                mark = pty.getOutput().length;
                pty.write('\x1b[Z');
                await sleep(150);
                pty.sendKey('down');
                await sleep(120);
                pty.sendKey('enter');
                await waitNew(mark, '02. ScrollView & Grid');

                // Tab in Demo 02 moves focus to ScrollView, then back to Menu (skipping non-focusable Grid/tiles)
                mark = pty.getOutput().length;
                pty.sendKey('tab');
                await sleep(120);
                pty.sendKey('down');
                await sleep(120);
                pty.sendKey('enter');
                await waitNew(mark, '03. Form & Validation');

                // Ctrl+P opens CommandPalette; Escape closes it and restores focus
                mark = pty.getOutput().length;
                pty.write('\x10');
                await waitNew(mark, 'Open 01. Primitives');
                pty.sendKey('escape');
                await sleep(180);

                // Ctrl+T cycles theme to Light
                mark = pty.getOutput().length;
                pty.write('\x14');
                await waitNew(mark, 'Theme: Light');

                // Ctrl+D opens prompt Dialog; Escape closes it
                mark = pty.getOutput().length;
                pty.write('\x04');
                await waitNew(mark, 'Test Dialog');
                pty.sendKey('escape');
                await sleep(180);

                // Ctrl+C exits cleanly
                pty.write('\x03');
                const exitCode = await pty.getExitCode();
                const allOutput = AnsiUtils.stripAnsi(pty.getOutput());
                expect(exitCode).toBe(0);
                expect(allOutput).toContain('Exited emir v0.3.1 test harness cleanly.');
            } finally {
                pty.dispose();
            }
        }, 20000);
    });
});

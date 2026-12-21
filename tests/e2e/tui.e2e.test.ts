/**
 * End-to-end TUI and HybridCLI tests against the built package bundle (`dist/index.js`).
 */

import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { canAllocatePty, createScenario, runCommand } from '../../src/testing/pseudoterminal';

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
    });
});

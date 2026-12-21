/**
 * End-to-end CLI tests against the built package bundle (`dist/index.js`).
 */

import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { runCommand } from '../../src/testing/pseudoterminal';

const FIXTURE = join(__dirname, '../fixtures/cli-fixture.mjs');

describe('CLI End-to-End Tests', () => {
    it('prints help when no arguments are passed', async () => {
        const { output, exitCode } = await runCommand('node', [FIXTURE]);
        expect(exitCode).toBe(0);
        expect(output).toContain('emir-fixture: CLI E2E test fixture');
        expect(output).toContain('Commands:');
        expect(output).toContain('Global Options:');
    });

    it('prints version for --version and -v', async () => {
        const long = await runCommand('node', [FIXTURE, '--version']);
        expect(long.exitCode).toBe(0);
        expect(long.output.trim()).toBe('emir-fixture v1.2.3');

        const short = await runCommand('node', [FIXTURE, '-v']);
        expect(short.exitCode).toBe(0);
        expect(short.output.trim()).toBe('emir-fixture v1.2.3');
    });

    it('parses global options before and after command names', async () => {
        const def = await runCommand('node', [FIXTURE, 'greet', 'Ada']);
        expect(def.exitCode).toBe(0);
        expect(def.output).toContain('Hello, Ada!');
        expect(def.output).toContain('CONFIG:./config.json');

        const before = await runCommand('node', [FIXTURE, '-c', 'custom.json', 'greet', '--upper', '--name', 'Grace']);
        expect(before.exitCode).toBe(0);
        expect(before.output).toContain('HELLO, GRACE!');
        expect(before.output).toContain('CONFIG:custom.json');

        const after = await runCommand('node', [FIXTURE, 'greet', '--config=after.json', 'Linus']);
        expect(after.exitCode).toBe(0);
        expect(after.output).toContain('Hello, Linus!');
        expect(after.output).toContain('CONFIG:after.json');
    });

    it('passes flags like -h and --help through after --', async () => {
        const { output, exitCode } = await runCommand('node', [FIXTURE, 'run', '--', 'ls', '-h', '--help']);
        expect(exitCode).toBe(0);
        expect(output).toContain('ARGS:["ls","-h","--help"]');
    });

    it('supports combined short flags, --no-flag, multiple values, and required checks', async () => {
        const ok = await runCommand('node', [FIXTURE, 'deploy', '-af', '--no-force', '-t', 'v1', '-t', 'latest', '-e', 'prod']);
        expect(ok.exitCode).toBe(0);
        expect(ok.output).toContain('DEPLOY:{"config":"./config.json","force":false,"all":true,"tag":["v1","latest"],"env":"prod"}');

        const missing = await runCommand('node', [FIXTURE, 'deploy', '-a']);
        expect(missing.exitCode).toBe(1);
        expect(missing.output).toContain('Missing required option: --env');
    });

    it('exits non-zero for unknown commands', async () => {
        const { output, exitCode } = await runCommand('node', [FIXTURE, 'unknown-cmd']);
        expect(exitCode).toBe(1);
        expect(output).toContain('Unknown command: unknown-cmd');
    });

    it('awaits async commands cleanly', async () => {
        const { output, exitCode } = await runCommand('node', [FIXTURE, 'slow']);
        expect(exitCode).toBe(0);
        expect(output).toContain('SLOW_DONE');
    });
});

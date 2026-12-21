#!/usr/bin/env bun

/**
 * End-to-end test runner: builds the package and runs the E2E Vitest suites.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

interface SuiteResult {
    name: string;
    file: string;
    passed: boolean;
    duration: number;
}

function runProcess(command: string, args: string[]): Promise<number> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            stdio: 'inherit',
            env: {
                ...process.env,
                CI: process.env.CI ?? 'true',
                NODE_ENV: 'test'
            }
        });
        child.on('close', (code) => resolve(code ?? 1));
        child.on('error', reject);
    });
}

async function main(): Promise<void> {
    const start = performance.now();
    console.log('Building package for E2E tests...');
    const buildCode = await runProcess('bun', ['run', 'build']);
    if (buildCode !== 0) {
        console.error('Build failed.');
        process.exit(buildCode);
    }

    const suites: Array<{ name: string; file: string }> = [
        { name: 'CLI E2E Tests', file: 'tests/e2e/cli.e2e.test.ts' },
        { name: 'TUI E2E Tests', file: 'tests/e2e/tui.e2e.test.ts' }
    ];

    const results: SuiteResult[] = [];
    for (const suite of suites) {
        console.log(`\nRunning ${suite.name}...`);
        const suiteStart = performance.now();
        const code = await runProcess('bunx', ['vitest', 'run', suite.file, '--reporter=verbose']);
        results.push({
            name: suite.name,
            file: suite.file,
            passed: code === 0,
            duration: performance.now() - suiteStart
        });
    }

    const outDir = './test-results';
    if (!existsSync(outDir)) {
        mkdirSync(outDir, { recursive: true });
    }
    const failed = results.filter((r) => !r.passed).length;
    writeFileSync(
        join(outDir, 'e2e-results.json'),
        JSON.stringify({
            timestamp: new Date().toISOString(),
            duration: performance.now() - start,
            failed,
            suites: results
        }, null, 2)
    );

    if (failed > 0) {
        console.error(`\n${failed} E2E suite(s) failed.`);
        process.exit(1);
    }
    console.log('\nAll E2E suites passed.');
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}

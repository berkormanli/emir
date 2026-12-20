import { describe, it, expect } from 'vitest';
import { LogViewer, LogLevel } from '../../../src/tui/components/productivity/log-viewer';
import { AnsiUtils } from '../../../src/tui/ansi-utils';

function expectSize(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map(line => AnsiUtils.stripAnsi(line));
}

const t0 = new Date(2026, 11, 20, 9, 30, 0);
function viewer(width: number, height: number, config = {}) {
    const logs = new LogViewer('logs', { x: 0, y: 0 }, { width, height }, { showSource: true, ...config });
    const add = (level: LogLevel, message: string, source: string, s: number, extra = {}) =>
        logs.addLog({ id: String(s), timestamp: new Date(t0.getTime() + s * 1000), level, message, source, ...extra });
    add(LogLevel.INFO, 'Server listening on :3000', 'http', 1);
    add(LogLevel.ERROR, 'Connection refused: redis://localhost:6379', 'cache', 2);
    add(LogLevel.INFO, 'Request GET /api/users 200 in 12 ms, a long message that runs past the edge', 'http', 3);
    return logs;
}

const key = (key: string, ctrl = false) => ({ type: 'key', key, ctrl, alt: false, shift: false } as const);

describe('LogViewer rendering', () => {
    it('fills the size and truncates long messages with an ellipsis', () => {
        const lines = expectSize(viewer(60, 6).render(), 60, 6);
        expect(lines[0]).toMatch(/^09:30:01 INFO  http  Server listening on :3000/);
        expect(lines[2].trimEnd()).toMatch(/…$/);
        expect(lines[5].trim()).toBe('');
    });

    it('wraps long messages under the message column when wrapLines is on', () => {
        const lines = expectSize(viewer(50, 8, { wrapLines: true }).render(), 50, 8);
        const start = lines.findIndex(line => line.includes('Request GET'));
        const column = lines[start].indexOf('Request');
        expect(lines[start + 1].slice(0, column).trim()).toBe('');
        expect(lines.join(' ')).toContain('edge');
        expect(lines.join('')).not.toContain('…');
    });

    it('colors the level badges', () => {
        const output = viewer(60, 4).render();
        const error = output.split('\n')[1];
        const theme = AnsiUtils.stripAnsi(error);
        expect(theme).toContain('ERROR');
        expect(error).toMatch(/\x1b\[(31|91)mERROR/);
    });

    it('drops the source and timestamp columns when narrow', () => {
        const lines = expectSize(viewer(24, 4).render(), 24, 4);
        expect(lines[0]).not.toContain('09:30');
        expect(lines[0]).toContain('Server');
    });

    it('keeps the search line inside the height and types letters bound to keys', () => {
        const logs = viewer(60, 4);
        logs.focus();
        logs.handleInput(key('f', true));
        for (const k of ['r', 'e', 'd', 'i', 's']) logs.handleInput(key(k));
        const lines = expectSize(logs.render(), 60, 4);
        expect(lines[0]).toContain('Search: redis');
        expect(lines[1]).toContain('Connection refused');
        expect(lines[2].trim()).toBe('');
    });

    it('shows stack traces and data below the message, counted in the height', () => {
        const logs = new LogViewer('logs', { x: 0, y: 0 }, { width: 40, height: 5 }, { showTimestamp: false, followTail: false, autoScroll: false });
        logs.addLog({ id: '1', timestamp: t0, level: LogLevel.ERROR, message: 'boom', stackTrace: 'at a\nat b', data: { x: 1 } });
        const lines = expectSize(logs.render(), 40, 5);
        expect(lines.map(line => line.trim())).toEqual(['ERROR boom', '{', '"x": 1', '}', 'at a']);
    });

    it('returns false for keys it does not use', () => {
        const logs = viewer(40, 4);
        expect(logs.handleInput(key('escape'))).toBe(false);
        expect(logs.handleInput(key('x'))).toBe(false);
    });

    it('says when there is nothing to show', () => {
        const logs = new LogViewer('logs', { x: 0, y: 0 }, { width: 30, height: 2 });
        expect(expectSize(logs.render(), 30, 2)[0]).toContain('No log entries');
    });

    it('formats milliseconds with HH:mm:ss.SSS', () => {
        const logs = new LogViewer('logs', { x: 0, y: 0 }, { width: 40, height: 1 }, { dateFormat: 'HH:mm:ss.SSS', showLevel: false });
        logs.addLog({ id: '1', timestamp: new Date(2026, 0, 1, 9, 30, 1, 7), level: LogLevel.INFO, message: 'hi' });
        expect(expectSize(logs.render(), 40, 1)[0]).toMatch(/^09:30:01\.007 hi/);
    });

    it('wraps wide characters even when very narrow', () => {
        const logs = new LogViewer('logs', { x: 0, y: 0 }, { width: 2, height: 3 }, { wrapLines: true, showTimestamp: false, showLevel: false });
        logs.addLog({ id: '1', timestamp: t0, level: LogLevel.INFO, message: '日本語' });
        expectSize(logs.render(), 2, 3);
    });
});

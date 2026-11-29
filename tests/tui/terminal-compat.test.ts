import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TerminalController } from '../../src/tui/terminal-controller';
import { ThemeManager } from '../../src/tui/theme';
import { Box } from '../../src/tui/box';

interface FakeProcess {
    platform: string;
    env: Record<string, string | undefined>;
    stdout: { write: ReturnType<typeof vi.fn>; isTTY: boolean; columns: number; rows: number; hasColors?: () => boolean; on: ReturnType<typeof vi.fn> };
    stdin: { isTTY: boolean; setRawMode: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> };
    on: ReturnType<typeof vi.fn>;
    exit: ReturnType<typeof vi.fn>;
}

function stubProcess(platform: string, env: Record<string, string | undefined>, tty = true): FakeProcess {
    const fake: FakeProcess = {
        platform,
        env,
        stdout: { write: vi.fn(), isTTY: tty, columns: 80, rows: 24, hasColors: () => false, on: vi.fn() },
        stdin: { isTTY: tty, setRawMode: vi.fn(), resume: vi.fn(), pause: vi.fn() },
        on: vi.fn(),
        exit: vi.fn()
    };
    vi.stubGlobal('process', fake);
    return fake;
}

describe('TerminalController compatibility', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('Windows', () => {
        it('supports the TUI on win32 without TERM', () => {
            stubProcess('win32', {});
            const terminal = new TerminalController();
            expect(terminal.isTUISupported()).toBe(true);
            expect(terminal.getUnsupportedReason()).toBeNull();
            expect(terminal.detectCapabilities().alternateScreen).toBe(true);
        });

        it('detects Windows Terminal as truecolor, Unicode and mouse capable', () => {
            stubProcess('win32', { WT_SESSION: 'abc' });
            const terminal = new TerminalController();
            const caps = terminal.detectCapabilities();
            expect(caps).toEqual({ colors: 16777216, unicode: true, mouse: true, alternateScreen: true });
            expect(terminal.getPlatformInfo()).toMatchObject({ isWindows: true, terminal: 'windows-terminal' });
            expect(terminal.getSupportLevel()).toBe('full');
        });

        it('treats legacy conhost as basic: no Unicode', () => {
            stubProcess('win32', {});
            const terminal = new TerminalController();
            const caps = terminal.detectCapabilities();
            expect(caps.unicode).toBe(false);
            expect(caps.colors).toBe(256);
            expect(terminal.getPlatformInfo().terminal).toBe('conhost');
            expect(terminal.getSupportLevel()).toBe('basic');
        });

        it('detects ConEmu', () => {
            stubProcess('win32', { ConEmuANSI: 'ON' });
            const terminal = new TerminalController();
            expect(terminal.getPlatformInfo().terminal).toBe('conemu');
            expect(terminal.detectCapabilities().unicode).toBe(true);
        });
    });

    describe('color environment variables', () => {
        it('NO_COLOR disables colors', () => {
            stubProcess('linux', { TERM: 'xterm-256color', COLORTERM: 'truecolor', NO_COLOR: '1' });
            expect(new TerminalController().detectCapabilities().colors).toBe(0);
        });

        it('FORCE_COLOR sets the level', () => {
            stubProcess('linux', { TERM: 'xterm', FORCE_COLOR: '3' });
            expect(new TerminalController().detectCapabilities().colors).toBe(16777216);
            stubProcess('linux', { TERM: 'xterm-256color', FORCE_COLOR: '0' });
            expect(new TerminalController().detectCapabilities().colors).toBe(0);
            stubProcess('linux', { TERM: 'xterm', FORCE_COLOR: '2' });
            expect(new TerminalController().detectCapabilities().colors).toBe(256);
        });

        it('TERM=dumb is unsupported and colorless', () => {
            stubProcess('linux', { TERM: 'dumb' });
            const terminal = new TerminalController();
            expect(terminal.isTUISupported()).toBe(false);
            expect(terminal.detectCapabilities().colors).toBe(0);
            expect(terminal.getSupportLevel()).toBe('none');
            expect(terminal.getUnsupportedReason()).toContain('dumb');
            expect(terminal.getPlatformInfo().terminal).toBe('dumb');
        });
    });

    describe('terminal kinds', () => {
        it('detects VS Code, iTerm and tmux', () => {
            stubProcess('darwin', { TERM: 'xterm-256color', TERM_PROGRAM: 'vscode' });
            expect(new TerminalController().getPlatformInfo().terminal).toBe('vscode');
            stubProcess('darwin', { TERM: 'xterm-256color', TERM_PROGRAM: 'iTerm.app' });
            expect(new TerminalController().getPlatformInfo().terminal).toBe('iterm');
            stubProcess('linux', { TERM: 'screen-256color', TMUX: '/tmp/tmux-1/default' });
            expect(new TerminalController().getPlatformInfo().terminal).toBe('tmux');
        });

        it('detects CI', () => {
            stubProcess('linux', { TERM: 'xterm', CI: 'true' });
            expect(new TerminalController().getPlatformInfo().isCI).toBe(true);
        });

        it('assumes Unicode on macOS terminals without a locale', () => {
            stubProcess('darwin', { TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' });
            expect(new TerminalController().detectCapabilities().unicode).toBe(true);
            stubProcess('linux', { TERM: 'xterm-256color' });
            expect(new TerminalController().detectCapabilities().unicode).toBe(false);
        });
    });

    describe('support level and reasons', () => {
        it('reports full support on a modern Unix terminal', () => {
            stubProcess('linux', { TERM: 'xterm-256color', LANG: 'en_US.UTF-8' });
            expect(new TerminalController().getSupportLevel()).toBe('full');
        });

        it('reports basic support with few colors', () => {
            stubProcess('linux', { TERM: 'xterm-color', LANG: 'en_US.UTF-8' });
            expect(new TerminalController().getSupportLevel()).toBe('basic');
        });

        it('explains a redirected stdout', () => {
            const fake = stubProcess('linux', { TERM: 'xterm' });
            fake.stdout.isTTY = false;
            const terminal = new TerminalController();
            expect(terminal.isTUISupported()).toBe(false);
            expect(terminal.getSupportLevel()).toBe('none');
            expect(terminal.getUnsupportedReason()).toMatch(/standard output is not a terminal/);
        });

        it('explains a redirected stdin', () => {
            const fake = stubProcess('linux', { TERM: 'xterm' });
            fake.stdin.isTTY = false;
            expect(new TerminalController().getUnsupportedReason()).toMatch(/standard input is not a terminal/);
        });

        it('explains a missing TERM outside Windows', () => {
            stubProcess('linux', {});
            expect(new TerminalController().getUnsupportedReason()).toMatch(/TERM/);
        });
    });

    describe('mouse mode', () => {
        it('enables and restores mouse reporting', () => {
            const fake = stubProcess('linux', { TERM: 'xterm-256color' });
            const terminal = new TerminalController();
            terminal.enableMouse();
            const written = fake.stdout.write.mock.calls.map(c => c[0]).join('');
            expect(written).toContain('\x1b[?1000h');
            expect(terminal.getState().mouseEnabled).toBe(true);

            fake.stdout.write.mockClear();
            terminal.restore();
            const restored = fake.stdout.write.mock.calls.map(c => c[0]).join('');
            expect(restored).toContain('\x1b[?1000l');
            expect(terminal.getState().mouseEnabled).toBe(false);
        });

        it('does not enable the mouse when unsupported', () => {
            const fake = stubProcess('linux', { TERM: 'linux' });
            const terminal = new TerminalController();
            terminal.enableMouse();
            expect(fake.stdout.write).not.toHaveBeenCalled();
        });
    });

    describe('capability caching', () => {
        it('returns the cached object until forced', () => {
            const fake = stubProcess('linux', { TERM: 'xterm-256color' });
            const terminal = new TerminalController();
            const first = terminal.detectCapabilities();
            expect(terminal.detectCapabilities()).toBe(first);

            // hasColors is not part of the environment signature
            fake.stdout.hasColors = () => true;
            fake.env.TERM = 'xterm';
            const changed = terminal.detectCapabilities();
            expect(changed).not.toBe(first);
            expect(terminal.detectCapabilities(true)).not.toBe(changed);
        });
    });

    it('writes a window title without control characters', () => {
        const fake = stubProcess('linux', { TERM: 'xterm' });
        new TerminalController().setTitle('my\x07app');
        expect(fake.stdout.write).toHaveBeenCalledWith('\x1b]0;myapp\x07');
    });
});

describe('ThemeManager degradation', () => {
    const themeManager = ThemeManager.getInstance();
    let originalColors: number;

    beforeEach(() => {
        originalColors = themeManager.getColorCapabilities();
    });

    afterEach(() => {
        themeManager.setCapabilities({ colors: originalColors, unicode: true });
    });

    it('uses ASCII borders without Unicode', () => {
        themeManager.setCapabilities({ unicode: false });
        const chars = themeManager.getBorderChars();
        expect(chars.topLeft).toBe('+');
        expect(chars.horizontal).toBe('-');
        expect(chars.vertical).toBe('|');
        expect(themeManager.isUnicodeSupported()).toBe(false);
    });

    it('emits plain text without colors', () => {
        themeManager.setCapabilities({ colors: 0 });
        expect(themeManager.applyColor('hello', 'primary')).toBe('hello');
        expect(themeManager.applyBorderColor('|')).toBe('|');
    });

    it('emits color codes when colors are available', () => {
        themeManager.setCapabilities({ colors: 256 });
        expect(themeManager.applyColor('hello', 'primary')).toContain('\x1b[');
    });

    it('renders Box borders in ASCII when Unicode is off', () => {
        themeManager.setCapabilities({ unicode: false, colors: 0 });
        const box = new Box('b', { border: true, borderStyle: 'double' }, { x: 0, y: 0 }, { width: 6, height: 3 });
        const lines = box.render().split('\n');
        expect(lines[0]).toBe('+----+');
        expect(lines[1]).toBe('|    |');
        expect(lines[2]).toBe('+----+');
    });
});

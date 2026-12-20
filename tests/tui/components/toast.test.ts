import { describe, it, expect, beforeEach } from 'vitest';
import { Toast, ToastManager, ToastType } from '../../../src/tui/components/productivity/toast';
import { AnsiUtils } from '../../../src/tui/ansi-utils';

function expectSize(output: string, width: number, height: number): string[] {
    const lines = output.split('\n');
    expect(lines).toHaveLength(height);
    lines.forEach((line, i) => expect(AnsiUtils.visibleLength(line), `line ${i}`).toBe(width));
    return lines.map(line => AnsiUtils.stripAnsi(line));
}

const click = (toast: Toast, x: number, y: number) =>
    toast.handleInput({ type: 'mouse', mouse: { x, y, action: 'press', button: 'left' } } as any);

describe('Toast', () => {
    const manager = ToastManager.getInstance();
    beforeEach(() => manager.clearAll());

    it('draws each toast as a complete box of the full width', () => {
        manager.show({ type: ToastType.SUCCESS, title: 'Saved', message: 'All files written.', persistent: true });
        manager.show({ type: ToastType.ERROR, message: 'Build failed: 2 errors', persistent: true });
        manager.show({ type: ToastType.LOADING, message: 'Deploying…', progress: 40, persistent: true });
        const toast = new Toast('t', { x: 0, y: 0 }, { width: 40, height: 14 });
        const lines = expectSize(toast.render(), 40, 14);
        expect(lines[0]).toBe('╭' + '─'.repeat(38) + '╮');
        expect(lines[1]).toMatch(/^│ ✓ Saved\s+× │$/);
        expect(lines[2]).toMatch(/^│ {3}All files written\.\s+│$/);
        expect(lines[3]).toBe('╰' + '─'.repeat(38) + '╯');
        expect(lines[6]).toMatch(/^│ ✗ Build failed: 2 errors\s+× │$/);
        expect(lines[11]).toMatch(/^│ {3}█+░+ {2}40% │$/);
        // Nothing but box drawing, text and the known glyphs
        expect(lines.join('')).not.toMatch(/\[|\d{2}m/);
        toast.destroy();
    });

    it('dismisses the toast whose × is clicked', () => {
        manager.show({ id: 'a', type: ToastType.INFO, message: 'First', persistent: true });
        manager.show({ id: 'b', type: ToastType.INFO, message: 'Second', persistent: true });
        const toast = new Toast('t', { x: 0, y: 0 }, { width: 30, height: 8 });
        const lines = expectSize(toast.render(), 30, 8);
        const row = lines.findIndex(line => line.includes('Second'));
        expect(lines[row][27]).toBe('×');
        expect(click(toast, 27, row)).toBe(true);
        expect(manager.getToasts().map(t => t.id)).toEqual(['a']);
        toast.destroy();
    });

    it('runs the action when its button is clicked', () => {
        let ran = false;
        manager.show({ type: ToastType.SUCCESS, message: 'Deleted', persistent: true, action: { label: 'Undo', handler: () => { ran = true; } } });
        const toast = new Toast('t', { x: 0, y: 0 }, { width: 30, height: 6 });
        const lines = expectSize(toast.render(), 30, 6);
        const row = lines.findIndex(line => line.includes('[ Undo ]'));
        click(toast, 20, row);
        expect(ran).toBe(true);
        expect(manager.getToasts()).toHaveLength(0);
        toast.destroy();
    });

    it('wraps long messages and leaves out the oldest toasts that do not fit', () => {
        manager.show({ type: ToastType.INFO, message: 'Old', persistent: true });
        manager.show({ type: ToastType.WARNING, title: 'Disk', message: 'Only 2 GB left. Clean up caches or old builds before the next deploy.', persistent: true });
        const toast = new Toast('t', { x: 0, y: 0 }, { width: 30, height: 6 });
        const lines = expectSize(toast.render(), 30, 6);
        expect(lines.join('\n')).not.toContain('Old');
        expect(lines[1]).toContain('Disk');
        expect(lines[5]).toBe('╰' + '─'.repeat(28) + '╯');
        toast.destroy();
    });

    it('renders blank lines when there are no toasts', () => {
        const toast = new Toast('t', { x: 0, y: 0 }, { width: 12, height: 3 });
        expect(expectSize(toast.render(), 12, 3).every(line => line.trim() === '')).toBe(true);
        toast.destroy();
    });
});

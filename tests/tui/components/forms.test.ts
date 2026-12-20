import { describe, it, expect, afterEach } from 'vitest';
import { AnsiUtils, ThemeManager, parseInputSequence, type BaseComponent } from '../../../src/index';
import { EnhancedForm, DatePicker, ColorPicker, RichTextEditor } from '../../../src/experimental';

const P = { x: 0, y: 0 };
const plain = (s: string) => AnsiUtils.stripAnsi(s);
const rows = (c: BaseComponent) => c.render().split('\n').map(plain);
const press = (c: BaseComponent, raw: string) => parseInputSequence(raw).events.forEach((e) => c.handleInput(e));
const type = (c: BaseComponent, text: string) => [...text].forEach((ch) => press(c, ch));
const key = (k: string, extra: Record<string, boolean> = {}) => ({ type: 'key' as const, key: k, ctrl: false, alt: false, shift: false, ...extra });
const DOWN = '\x1b[B', RIGHT = '\x1b[C', LEFT = '\x1b[D', TAB = '\t', ENTER = '\r', SPACE = ' ', BS = '\x7f', PGDN = '\x1b[6~';

/** Exactly size.height lines of size.width cells, with no stray escape fragments. */
function expectFits(c: BaseComponent) {
    const out = c.render().split('\n');
    expect(out).toHaveLength(c.size.height);
    out.forEach((line) => {
        expect(AnsiUtils.visibleLength(line)).toBe(c.size.width);
        expect(plain(line)).not.toContain('\x1b');
        expect(plain(line)).not.toMatch(/\[\d+(;\d+)*m/);
    });
}

const schema = () => ({
    fields: [
        { type: 'text', name: 'name', label: 'Name', placeholder: 'Ada', validation: [{ type: 'required', message: 'Name is required' }] },
        { type: 'number', name: 'age', label: 'Age', defaultValue: 36 },
        { type: 'password', name: 'pw', label: 'Password' },
        { type: 'checkbox', name: 'news', label: 'Newsletter', defaultValue: true },
        { type: 'select', name: 'plan', label: 'Plan', options: [{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }], defaultValue: 'pro' },
        { type: 'text', name: 'company', label: 'Company', conditional: [{ field: 'plan', operator: 'equals', value: 'free', action: 'hide' }] }
    ],
    submitText: 'Create',
    showReset: true
}) as any;

describe('EnhancedForm', () => {
    it('fits its size, also when scrolling and when tiny', () => {
        for (const size of [{ width: 50, height: 16 }, { width: 50, height: 8 }, { width: 20, height: 4 }, { width: 12, height: 1 }]) {
            const form = new EnhancedForm('f', P, size, schema());
            form.focus();
            expectFits(form);
        }
    });

    it('shows default values, placeholders, the checkbox, the select and the buttons', () => {
        const form = new EnhancedForm('f', P, { width: 50, height: 20 }, schema());
        const text = rows(form).join('\n');
        expect(text).toContain('[Ada');
        expect(text).toContain('[36');
        expect(text).toContain('[✔] Newsletter');
        expect(text).toContain('[Pro');
        expect(text).toContain('[ Create ]');
        expect(text).toContain('[ Reset ]');
        expect(form.getData()).toMatchObject({ age: 36, news: true, plan: 'pro' });
    });

    it('edits fields and keeps the data in sync', () => {
        const form = new EnhancedForm('f', P, { width: 50, height: 20 }, schema());
        form.focus();
        type(form, 'Grace');
        press(form, TAB);
        press(form, BS); press(form, BS); type(form, '42');
        press(form, TAB); type(form, 'secret');
        press(form, TAB); press(form, SPACE);
        press(form, TAB); press(form, LEFT);
        expect(form.getData()).toMatchObject({ name: 'Grace', age: 42, pw: 'secret', news: false, plan: 'free' });
        const text = rows(form).join('\n');
        expect(text).toContain('[Grace');
        expect(text).toContain('••••••');
        expect(text).not.toContain('secret');
        expect(text).toContain('[ ] Newsletter');
        // The conditional field is hidden once the plan is free
        expect(text).not.toContain('Company');
    });

    it('shows validation errors after a failed submit, not before', () => {
        const form = new EnhancedForm('f', P, { width: 50, height: 20 }, schema());
        form.focus();
        expect(rows(form).join('\n')).not.toContain('Name is required');
        expect(form.submit()).toBe(false);
        expect(rows(form).join('\n')).toContain('Name is required');
        expectFits(form);
    });

    it('moves focus to the buttons and lets go of Tab after the last one', () => {
        const form = new EnhancedForm('f', P, { width: 50, height: 20 }, schema());
        form.focus();
        for (let i = 0; i < 7; i++) expect(form.handleInput(key('tab'))).toBe(true);
        expect(form.handleInput(key('tab'))).toBe(false);
        expect(form.handleInput(key('tab', { shift: true }))).toBe(true);
    });

    it('reset restores the defaults', () => {
        const form = new EnhancedForm('f', P, { width: 50, height: 20 }, schema());
        form.focus();
        type(form, 'Grace');
        form.reset();
        expect(form.getData()).toMatchObject({ name: '', age: 36, news: true, plan: 'pro' });
        expect(rows(form).join('\n')).toContain('[Ada');
    });

    it('lays out date, color and rich text fields inside the form', () => {
        const form = new EnhancedForm('f', P, { width: 55, height: 23 }, {
            fields: [
                { type: 'date', name: 'when', label: 'When', defaultValue: new Date(2026, 4, 3).toISOString() },
                { type: 'color', name: 'color', label: 'Color', defaultValue: '#3aa0ff' },
                { type: 'rich', name: 'bio', label: 'Bio', placeholder: 'Tell us more' }
            ]
        });
        form.focus();
        expectFits(form);
        expect(rows(form).join('\n')).toContain('2026-05-03');
        press(form, ENTER); // open the calendar
        expectFits(form);
        expect(rows(form).join('\n')).toContain('May 2026');
        press(form, '\x1b'); press(form, TAB);
        expectFits(form);
        expect(rows(form).join('\n')).toContain('#3aa0ff');
        expect(form.getData().color).toBe('#3aa0ff');
    });
});

describe('DatePicker', () => {
    it('fits its size in input and calendar mode', () => {
        for (const size of [{ width: 30, height: 12 }, { width: 22, height: 6 }, { width: 12, height: 3 }, { width: 20, height: 1 }]) {
            const d = new DatePicker('d', P, size, { showWeekNumbers: size.width > 25 });
            d.setSelectedDate(new Date(2026, 11, 20));
            d.focus();
            expectFits(d);
            press(d, ENTER);
            expectFits(d);
        }
    });

    it('draws a centered month header and all weeks', () => {
        const d = new DatePicker('d', P, { width: 30, height: 12 });
        d.setSelectedDate(new Date(2026, 11, 20));
        d.focus();
        press(d, ENTER);
        const out = rows(d);
        expect(out[0]).toContain('2026-12-20');
        expect(out[1]).toContain('December 2026');
        expect(out.join('\n')).toContain('27 28 29 30 31');
    });

    it('keeps the day valid when changing month', () => {
        const d = new DatePicker('d', P, { width: 30, height: 12 });
        d.setSelectedDate(new Date(2027, 0, 31));
        d.focus();
        press(d, ENTER);
        press(d, PGDN);
        press(d, ENTER);
        expect(d.getSelectedDate()?.toDateString()).toBe(new Date(2027, 1, 28).toDateString());
    });

    it('does not select disabled dates', () => {
        const d = new DatePicker('d', P, { width: 30, height: 12 }, { disabledDates: [new Date(2026, 11, 21)] });
        d.setSelectedDate(new Date(2026, 11, 20));
        d.focus();
        press(d, ENTER);
        press(d, RIGHT);
        press(d, ENTER);
        expect(d.isCalendarOpen()).toBe(true);
        expect(d.getSelectedDate()?.getDate()).toBe(20);
    });

    it('leaves Escape and Tab to the parent in input mode', () => {
        const d = new DatePicker('d', P, { width: 30, height: 3 });
        d.focus();
        expect(d.handleInput(key('escape'))).toBe(false);
        expect(d.handleInput(key('tab'))).toBe(false);
    });
});

describe('ColorPicker', () => {
    const originalColors = ThemeManager.getInstance().getColorCapabilities();
    afterEach(() => ThemeManager.getInstance().setCapabilities({ colors: originalColors }));

    it('fits its size in every mode', () => {
        for (const size of [{ width: 40, height: 12 }, { width: 30, height: 6 }, { width: 16, height: 2 }, { width: 8, height: 1 }]) {
            const c = new ColorPicker('c', P, size, { showAlpha: true });
            c.setColor('#3aa0ff');
            c.focus();
            expectFits(c);
            press(c, TAB);
            expectFits(c);
            press(c, TAB);
            expectFits(c);
        }
    });

    it('paints the preview and the swatches in their own colors', () => {
        ThemeManager.getInstance().setCapabilities({ colors: 16777216 });
        const c = new ColorPicker('c', P, { width: 40, height: 12 }, { presetColors: ['#ff8000', '#00ff80'] });
        c.setColor('#3aa0ff');
        const out = c.render();
        expect(out).toContain('\x1b[48;2;58;160;255m');
        expect(out).toContain('\x1b[48;2;255;128;0m');
        expect(out).toContain('\x1b[48;2;0;255;128m');
        const text = plain(out);
        expect(text).toContain('#3aa0ff');
        expect(text).toContain('rgb(58, 160, 255)');
    });

    it('marks the matching preset and formats the chosen color', () => {
        const c = new ColorPicker('c', P, { width: 40, height: 12 }, { presetColors: ['#ff0000', '#00ff00'] });
        c.setColor('#00ff00');
        expect(plain(c.render())).toContain('[  ]');
        c.focus();
        press(c, LEFT);
        expect(c.getColorString()).toBe('#ff0000');
    });

    it('cycles modes with Tab and lets go after the last one', () => {
        const c = new ColorPicker('c', P, { width: 40, height: 12 });
        c.focus();
        expect(c.handleInput(key('tab'))).toBe(true);
        expect(c.getMode()).toBe('sliders');
        expect(c.handleInput(key('tab'))).toBe(true);
        expect(c.getMode()).toBe('input');
        expect(c.handleInput(key('tab'))).toBe(false);
    });

    it('keeps the color when the typed text is not a color, and parses hsl()', () => {
        const c = new ColorPicker('c', P, { width: 40, height: 12 });
        c.setColor('#3aa0ff');
        c.focus();
        press(c, TAB); press(c, TAB);
        for (let i = 0; i < 10; i++) press(c, BS);
        type(c, 'nope');
        press(c, ENTER);
        expect(c.getColorString()).toBe('#3aa0ff');
        expect(plain(c.render())).toContain('Not a color');
        for (let i = 0; i < 10; i++) press(c, BS);
        type(c, 'hsl(300, 50%, 40%)');
        press(c, ENTER);
        expect(c.getColorString()).toBe('#993399');
    });
});

describe('RichTextEditor', () => {
    it('fits its size with wrapping, without wrapping and with wide characters', () => {
        const text = '# Notes\n\nA very long line that is longer than the editor is wide.\n日本語のテキスト 🎉 mixed';
        for (const config of [{ lineNumbers: true }, { lineNumbers: true, wordWrap: false }, {}]) {
            for (const size of [{ width: 50, height: 8 }, { width: 24, height: 4 }, { width: 6, height: 2 }]) {
                const r = new RichTextEditor('r', P, size, config);
                r.setText(text);
                r.focus();
                expectFits(r);
                press(r, DOWN); press(r, DOWN); press(r, '\x1b[F');
                expectFits(r);
            }
        }
    });

    it('wraps long lines under a gutter with blank continuation rows', () => {
        const r = new RichTextEditor('r', P, { width: 50, height: 8 }, { lineNumbers: true });
        r.setText('# Release notes\n\nFixed it.\nA very long line that is longer than the editor is wide, to see wrapping.');
        const out = rows(r);
        expect(out[3]).toBe(' 4 │ A very long line that is longer than the     ');
        expect(out[4]).toBe('   │ editor is wide, to see wrapping.             ');
        expect(out[7]).toBe('   │                                              ');
    });

    it('scrolls horizontally to the cursor without word wrap', () => {
        const r = new RichTextEditor('r', P, { width: 30, height: 3 }, { lineNumbers: true, wordWrap: false });
        r.setText('A very long line that is longer than the editor is wide.');
        r.focus();
        press(r, '\x1b[F');
        expect(rows(r)[0]).toContain('wide.');
    });

    it('shows the cursor as an inverse cell', () => {
        const r = new RichTextEditor('r', P, { width: 20, height: 2 });
        r.setText('abc');
        r.focus();
        press(r, RIGHT);
        expect(r.render().split('\n')[0]).toContain('\x1b[7mb');
    });

    it('types spaces and the letters used by Ctrl shortcuts', () => {
        const r = new RichTextEditor('r', P, { width: 30, height: 2 });
        r.focus();
        type(r, 'a cat vaxyz');
        expect(r.getText()).toBe('a cat vaxyz');
        r.handleInput(key('b', { ctrl: true }));
        expect(r.getText()).toBe('a cat vaxyz');
    });

    it('selects from where the cursor was with Shift+arrows', () => {
        const r = new RichTextEditor('r', P, { width: 30, height: 2 });
        r.setText('bold text');
        r.focus();
        for (let i = 0; i < 4; i++) press(r, '\x1b[1;2C');
        r.setFormat({ bold: true });
        expect(r.render().split('\n')[0]).toMatch(/\x1b\[1m[^ ]*bold/);
        r.handleInput(key('c', { ctrl: true }));
        press(r, '\x1b[F');
        r.handleInput(key('v', { ctrl: true }));
        expect(r.getText()).toBe('bold textbold');
    });

    it('keeps the cursor valid after undo', () => {
        const r = new RichTextEditor('r', P, { width: 30, height: 4 });
        r.focus();
        type(r, 'x');
        press(r, ENTER);
        type(r, 'y');
        r.handleInput(key('z', { ctrl: true }));
        r.handleInput(key('z', { ctrl: true }));
        r.handleInput(key('z', { ctrl: true }));
        expectFits(r);
        type(r, 'q');
        expect(r.getText()).toContain('q');
    });
});

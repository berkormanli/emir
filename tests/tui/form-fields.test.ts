import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Form, TextInput, NumberInput, PasswordInput, SelectField, CheckboxField } from '../../src/tui/form';
import type { InputEvent } from '../../src/tui/types';
import { AnsiUtils } from '../../src/tui/ansi-utils';

const key = (k: string, shift = false): InputEvent => ({ type: 'key', key: k, ctrl: false, alt: false, shift });
const plain = (s: string) => AnsiUtils.stripAnsi(s);

describe('SelectField', () => {
    let select: SelectField;

    beforeEach(() => {
        select = new SelectField('lang', 'Language', ['TypeScript', 'Rust', 'Go', 'Zig'], 'Rust');
        select.focus();
    });

    it('accepts string options and a default value', () => {
        expect(select.options).toEqual([
            { label: 'TypeScript', value: 'TypeScript' },
            { label: 'Rust', value: 'Rust' },
            { label: 'Go', value: 'Go' },
            { label: 'Zig', value: 'Zig' }
        ]);
        expect(select.getValue()).toBe('Rust');
        expect(select.getSelectedIndex()).toBe(1);
    });

    it('accepts object options', () => {
        const s = new SelectField('size', 'Size', [{ label: 'Small', value: 's' }, { label: 'Large', value: 'l' }], 'l');
        expect(s.getSelectedOption()?.label).toBe('Large');
        expect(s.getValue()).toBe('l');
    });

    it('starts with no value when no default is given', () => {
        const s = new SelectField('x', 'X', ['a', 'b']);
        expect(s.getValue()).toBeNull();
        expect(plain(s.render(30, false))).toContain('Select…');
    });

    it('changes the value with up/down while closed', () => {
        select.handleInput(key('down'));
        expect(select.getValue()).toBe('Go');
        select.handleInput(key('up'));
        select.handleInput(key('up'));
        expect(select.getValue()).toBe('TypeScript');
        select.handleInput(key('up'));
        expect(select.getValue()).toBe('TypeScript');
        expect(select.isOpen()).toBe(false);
    });

    it.each(['enter', 'space'])('opens with %s', (k) => {
        expect(select.handleInput(key(k))).toBe(true);
        expect(select.isOpen()).toBe(true);
    });

    it('picks the highlighted option with enter', () => {
        select.handleInput(key('enter'));
        select.handleInput(key('down'));
        select.handleInput(key('down'));
        expect(select.getValue()).toBe('Rust');
        select.handleInput(key('enter'));
        expect(select.isOpen()).toBe(false);
        expect(select.getValue()).toBe('Zig');
    });

    it('closes without changing the value on escape', () => {
        select.handleInput(key('enter'));
        select.handleInput(key('down'));
        expect(select.handleInput(key('escape'))).toBe(true);
        expect(select.isOpen()).toBe(false);
        expect(select.getValue()).toBe('Rust');
    });

    it('jumps to the next option starting with a typed letter', () => {
        select.handleInput(key('z'));
        expect(select.getValue()).toBe('Zig');
        select.handleInput(key('enter'));
        select.handleInput(key('t'));
        select.handleInput(key('enter'));
        expect(select.getValue()).toBe('TypeScript');
    });

    it('skips disabled options', () => {
        const s = new SelectField('s', 'S', [
            { label: 'A', value: 'a' },
            { label: 'B', value: 'b', disabled: true },
            { label: 'C', value: 'c' }
        ], 'a');
        s.handleInput(key('down'));
        expect(s.getValue()).toBe('c');
        s.selectIndex(1);
        expect(s.getValue()).toBe('c');
    });

    it('validates required fields', () => {
        const s = new SelectField('s', 'Choice', ['a', 'b'], undefined, { required: true });
        expect(s.validate()).toEqual({ valid: false, errors: ['Choice is required'], warnings: [] });
        s.selectIndex(0);
        expect(s.validate().valid).toBe(true);
    });

    it('runs custom validation rules', () => {
        const s = new SelectField('s', 'S', ['a', 'b'], 'a', { validation: [{ validate: v => v !== 'a', message: 'not a' }] });
        expect(s.validate().errors).toEqual(['not a']);
    });

    it('renders the label, selected option and arrow', () => {
        const out = plain(select.render(30, true));
        expect(out).toContain('Language:');
        expect(out).toContain('Rust');
        expect(out).toContain('▾');
        expect(out.split('\n')).toHaveLength(2);
    });

    it('renders option rows while open', () => {
        select.handleInput(key('enter'));
        const out = plain(select.render(30, true));
        expect(out).toContain('▴');
        const lines = out.split('\n');
        expect(lines).toHaveLength(2 + 4);
        expect(lines.find(l => l.includes('Rust') && l.includes('●'))).toBeDefined();
        expect(lines.some(l => l.includes('Zig'))).toBe(true);
    });

    it('scrolls long option lists', () => {
        const s = new SelectField('n', 'N', Array.from({ length: 10 }, (_, i) => `opt${i}`), 'opt0', { maxVisibleOptions: 3 });
        s.focus();
        s.handleInput(key('enter'));
        expect(plain(s.render(30, true)).split('\n')).toHaveLength(2 + 3);
        for (let i = 0; i < 6; i++) s.handleInput(key('down'));
        const rows = plain(s.render(30, true)).split('\n').slice(2).join('\n');
        expect(rows).toContain('opt6');
        expect(rows).not.toContain('opt0');
        expect(rows).toContain('↑');
    });

    it('replaces options and drops a value that no longer exists', () => {
        select.setOptions(['Go', 'Zig']);
        expect(select.getValue()).toBeNull();
        select.setOptions(['Go']);
        select.selectIndex(0);
        select.setOptions(['Go', 'Rust']);
        expect(select.getValue()).toBe('Go');
    });

    it('closes the list on blur', () => {
        select.handleInput(key('enter'));
        select.blur();
        expect(select.isOpen()).toBe(false);
    });

    it('does nothing when disabled', () => {
        const s = new SelectField('s', 'S', ['a', 'b'], 'a', { disabled: true });
        expect(s.handleInput(key('down'))).toBe(false);
        expect(s.getValue()).toBe('a');
    });
});

describe('CheckboxField', () => {
    it('toggles with space and x', () => {
        const box = new CheckboxField('tos', 'Terms');
        expect(box.getValue()).toBe(false);
        expect(box.handleInput(key('space'))).toBe(true);
        expect(box.isChecked()).toBe(true);
        box.handleInput(key('x'));
        expect(box.isChecked()).toBe(false);
        expect(box.handleInput(key('enter'))).toBe(false);
    });

    it('toggles on click', () => {
        const box = new CheckboxField('c', 'C');
        box.handleInput({ type: 'mouse', mouse: { x: 0, y: 0, button: 'left', action: 'press' } });
        expect(box.isChecked()).toBe(true);
    });

    it('coerces setValue to a boolean', () => {
        const box = new CheckboxField('c', 'C');
        box.setValue('yes');
        expect(box.getValue()).toBe(true);
        box.setValue(0);
        expect(box.getValue()).toBe(false);
    });

    it('must be checked when required', () => {
        const box = new CheckboxField('tos', 'Terms', false, { required: true });
        expect(box.validate().errors).toEqual(['Terms must be checked']);
        box.toggle();
        expect(box.validate().valid).toBe(true);
    });

    it('renders checked and unchecked boxes', () => {
        const box = new CheckboxField('tos', 'Terms', false, { text: 'I agree' });
        expect(plain(box.render(30, false))).toBe('[ ] I agree');
        box.toggle();
        expect(plain(box.render(30, false))).toBe('[✔] I agree');
    });

    it('cannot be toggled when disabled', () => {
        const box = new CheckboxField('c', 'C', true, { disabled: true });
        box.toggle();
        expect(box.handleInput(key('space'))).toBe(false);
        expect(box.isChecked()).toBe(true);
    });
});

describe('Text fields', () => {
    it('PasswordInput masks its value', () => {
        const password = new PasswordInput('pw', 'Password', 'secret');
        expect(password.type).toBe('password');
        expect(password.getValue()).toBe('secret');
        const out = plain(password.render(30, false));
        expect(out).toContain('••••••');
        expect(out).not.toContain('secret');
    });

    it('TextInput inserts a space for the space key', () => {
        const input = new TextInput('name', 'Name');
        for (const k of ['a', 'space', 'b']) input.handleInput(key(k));
        expect(input.getValue()).toBe('a b');
    });

    it('NumberInput can increment up to a max of 0', () => {
        const n = new NumberInput('n', 'N', -1, { max: 0 });
        n.handleInput(key('up'));
        expect(n.getValue()).toBe(0);
        n.handleInput(key('up'));
        expect(n.getValue()).toBe(0);
    });
});

describe('Form with select and checkbox fields', () => {
    let form: Form;
    let onSubmit: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        form = new Form('f', [
            new TextInput('name', 'Name'),
            new SelectField('lang', 'Language', ['TypeScript', 'Rust', 'Go'], 'Rust'),
            new CheckboxField('tos', 'Terms', false, { required: true })
        ], { title: 'Setup' });
        onSubmit = vi.fn();
        form.setOnSubmit(onSubmit);
        form.focus();
    });

    it('opens a select with enter instead of moving on or submitting', () => {
        form.handleInput(key('tab'));
        expect(form.getCurrentFieldIndex()).toBe(1);
        form.handleInput(key('enter'));
        const select = form.getField('lang') as SelectField;
        expect(select.isOpen()).toBe(true);
        expect(form.getCurrentFieldIndex()).toBe(1);
        form.handleInput(key('down'));
        form.handleInput(key('enter'));
        expect(select.isOpen()).toBe(false);
        expect(form.getData().lang).toBe('Go');
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('closes an open select and moves on with tab', () => {
        form.focusField('lang');
        form.handleInput(key('enter'));
        form.handleInput(key('tab'));
        expect((form.getField('lang') as SelectField).isOpen()).toBe(false);
        expect(form.getCurrentFieldIndex()).toBe(2);
    });

    it('blocks submission until the required checkbox is checked', () => {
        form.focusField('tos');
        form.handleInput(key('enter'));
        expect(onSubmit).not.toHaveBeenCalled();
        expect(plain(form.render())).toContain('Terms must be checked');
        form.handleInput(key('space'));
        form.handleInput(key('enter'));
        expect(onSubmit).toHaveBeenCalledWith({ name: '', lang: 'Rust', tos: true });
    });

    it('renders lines of equal visible width, even with colored fields and an open dropdown', () => {
        const check = () => {
            const widths = new Set(form.render().split('\n').map(l => AnsiUtils.visibleLength(l)));
            expect(widths.size).toBe(1);
        };
        check();
        form.focusField('lang');
        form.handleInput(key('enter'));
        check();
        form.validateForm();
        check();
    });

    it('grows with an open dropdown', () => {
        form.render();
        const closedHeight = form.size.height;
        form.focusField('lang');
        form.handleInput(key('enter'));
        form.render();
        expect(form.size.height).toBe(closedHeight + 3);
    });

    it('focuses a field by name', () => {
        expect(form.focusField('tos')).toBe(true);
        expect(form.getCurrentFieldIndex()).toBe(2);
        expect(form.getField('tos')!.focused).toBe(true);
        expect(form.getField('name')!.focused).toBe(false);
        expect(form.focusField('missing')).toBe(false);
    });

    it('focuses a field with a mouse click', () => {
        const lines = plain(form.render()).split('\n');
        const row = lines.findIndex(l => l.includes('[ ] Terms'));
        expect(row).toBeGreaterThan(0);
        form.handleInput({ type: 'mouse', mouse: { x: 3, y: row, button: 'left', action: 'press' } });
        expect(form.getCurrentFieldIndex()).toBe(2);
        // The click is passed on to the checkbox, toggling it
        expect(form.getData().tos).toBe(true);
    });

    it('ignores clicks outside the form', () => {
        expect(form.handleInput({ type: 'mouse', mouse: { x: 500, y: 500, button: 'left', action: 'press' } })).toBe(false);
    });

    it('handles paste events in TextInput and NumberInput', () => {
        const text = new TextInput('t', 'Text', 'hi ');
        expect(text.handleInput({ type: 'paste', text: 'world\n!' })).toBe(true);
        expect(text.getValue()).toBe('hi world !');

        const limited = new TextInput('l', 'Limited', 'ab', { maxLength: 4 });
        expect(limited.handleInput({ type: 'paste', text: 'cdef' })).toBe(true);
        expect(limited.getValue()).toBe('abcd');

        const num = new NumberInput('n', 'Num', 0, { decimals: 2 });
        num.setValue('' as any);
        num.cursorPosition = 0;
        expect(num.handleInput({ type: 'paste', text: '12.34' })).toBe(true);
        expect(num.getValue()).toBe(12.34);
    });
});

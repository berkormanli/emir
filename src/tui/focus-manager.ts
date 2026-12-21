import type { Component, InputEvent } from './types';
import { getMouseEvent, type InputTarget } from './input-manager';

/**
 * Whether a component takes part in focus handling. Components that keep a
 * `state` object (every `BaseComponent`) are focusable unless they set
 * `focusable = false`.
 */
export function isFocusable(component: Component): boolean {
    const flag = (component as { focusable?: boolean }).focusable;
    if (flag !== undefined) return flag;
    return component.state !== undefined;
}

function isFocused(component: Component): boolean {
    return !!component.state?.focused;
}

function contains(component: Component, x: number, y: number): boolean {
    const { x: cx, y: cy } = component.position;
    const { width, height } = component.size;
    return x >= cx && x < cx + width && y >= cy && y < cy + height;
}

function isLayoutContainer(component: Component): component is Component & { getChildren(): Component[] } {
    return typeof (component as any).getChildren === 'function' &&
        typeof (component as any).getWindowState !== 'function';
}

function collectAllComponents(list: Component[]): Component[] {
    const out: Component[] = [];
    for (const component of list) {
        out.push(component);
        if (isLayoutContainer(component)) {
            out.push(...collectAllComponents(component.getChildren()));
        }
    }
    return out;
}

function collectFocusableComponents(list: Component[]): Component[] {
    const out: Component[] = [];
    for (const component of list) {
        if (!component.visible) continue;
        if (isLayoutContainer(component)) {
            const nested = collectFocusableComponents(component.getChildren());
            if (nested.length > 0) {
                out.push(...nested);
                continue;
            }
        }
        if (isFocusable(component)) {
            out.push(component);
        }
    }
    return out;
}

function containerMarginOffset(component: Component): { x: number; y: number } {
    const margin = (component as any).options?.margin;
    if (typeof margin === 'number') return { x: margin, y: margin };
    if (Array.isArray(margin)) {
        return { x: margin[3] ?? margin[1] ?? margin[0] ?? 0, y: margin[0] ?? 0 };
    }
    if (margin && typeof margin === 'object') {
        return { x: margin.left ?? 0, y: margin.top ?? 0 };
    }
    return { x: 0, y: 0 };
}

function findComponentAt(list: Component[], x: number, y: number, offsetX = 0, offsetY = 0): Component | null {
    for (let i = list.length - 1; i >= 0; i--) {
        const component = list[i];
        if (!component.visible) continue;
        const absX = offsetX + component.position.x;
        const absY = offsetY + component.position.y;
        const { width, height } = component.size;
        if (x >= absX && x < absX + width && y >= absY && y < absY + height) {
            if (isLayoutContainer(component)) {
                const margin = containerMarginOffset(component);
                const child = findComponentAt(
                    component.getChildren(),
                    x,
                    y,
                    absX + margin.x,
                    absY + margin.y
                );
                if (child) return child;
            }
            return component;
        }
    }
    return null;
}

/**
 * Tracks which component has keyboard focus and routes input events.
 *
 * - Key and paste events go to the focused component only, so components never
 *   compete for the same keystroke. If it does not handle Tab/Shift+Tab,
 *   focus moves to the next/previous focusable component (including inside
 *   layout containers such as `Box`, `Flex` and `Grid`).
 * - Mouse events go to the topmost visible component under the pointer; a
 *   press there also moves focus to it.
 * - When nothing is focused, key events are offered to each visible
 *   component in order until one handles them.
 */
export class FocusManager implements InputTarget {
    private components: Component[] = [];
    private focused: Component | null = null;
    private onFocusChange?: (component: Component | null) => void;

    /**
     * Replace the list of components managed (in render order; later
     * components are drawn on top).
     */
    setComponents(components: Component[]): void {
        this.components = components;
        if (this.focused && !collectAllComponents(components).includes(this.focused)) {
            this.focused = null;
        }
    }

    /**
     * Register a callback for focus changes.
     */
    setOnFocusChange(callback: (component: Component | null) => void): void {
        this.onFocusChange = callback;
    }

    /**
     * The component that currently has focus, if any.
     */
    getFocused(): Component | null {
        const all = collectAllComponents(this.components);
        // Pick up focus changes made directly on components
        if (this.focused && !isFocused(this.focused) && this.focused.state) {
            this.focused = all.find(c => isFocused(c)) ?? null;
        }
        if (!this.focused) {
            const actual = all.find(c => isFocused(c) && c.visible);
            if (actual) this.focused = actual;
        }
        return this.focused;
    }

    /**
     * Components that can currently receive focus, in order.
     */
    getFocusableComponents(): Component[] {
        return collectFocusableComponents(this.components);
    }

    /**
     * Move focus to a component (or clear focus with `null`).
     */
    focus(component: Component | null): void {
        const current = this.getFocused();
        if (current === component) {
            if (component && !isFocused(component)) component.focus();
            return;
        }
        if (current) current.blur();
        this.focused = component;
        if (component) component.focus();
        this.onFocusChange?.(component);
    }

    /**
     * Focus a component by id. Returns false if no such component exists.
     */
    focusById(id: string): boolean {
        const component = collectAllComponents(this.components).find(c => c.id === id);
        if (!component) return false;
        this.focus(component);
        return true;
    }

    /**
     * Focus the first focusable component if nothing has focus yet.
     */
    focusFirst(): Component | null {
        const current = this.getFocused();
        if (current) return current;
        const first = this.getFocusableComponents()[0] ?? null;
        if (first) this.focus(first);
        return first;
    }

    /**
     * Move focus to the next focusable component (wrapping around).
     */
    focusNext(): Component | null {
        return this.moveFocus(1);
    }

    /**
     * Move focus to the previous focusable component (wrapping around).
     */
    focusPrevious(): Component | null {
        return this.moveFocus(-1);
    }

    private moveFocus(step: number): Component | null {
        const focusable = this.getFocusableComponents();
        if (focusable.length === 0) return null;
        const current = this.getFocused();
        const index = current ? focusable.indexOf(current) : -1;
        const nextIndex = index === -1
            ? (step > 0 ? 0 : focusable.length - 1)
            : (index + step + focusable.length) % focusable.length;
        const next = focusable[nextIndex];
        this.focus(next);
        return next;
    }

    /**
     * The topmost visible component at a screen position.
     */
    componentAt(x: number, y: number): Component | null {
        return findComponentAt(this.components, x, y);
    }

    /**
     * Route an input event. Returns true if a component handled it.
     */
    handleInput(event: InputEvent): boolean {
        if (event.type === 'mouse') {
            return this.handleMouse(event);
        }

        const focused = this.getFocused();
        if (focused && focused.visible) {
            if (focused.handleInput(event)) return true;
        } else {
            for (const component of this.components) {
                if (component.visible && component.handleInput(event)) return true;
            }
        }

        if (event.type === 'key' && event.key === 'tab' && !event.ctrl && !event.alt) {
            const focusable = this.getFocusableComponents();
            if (focusable.length > 1 || (focusable.length === 1 && focusable[0] !== focused)) {
                if (event.shift) this.focusPrevious();
                else this.focusNext();
                return true;
            }
        }

        return false;
    }

    private handleMouse(event: InputEvent): boolean {
        const mouse = getMouseEvent(event);
        if (!mouse) return false;

        // Drags and releases belong to the focused component (e.g. a window
        // being moved), even when the pointer leaves it.
        const focused = this.getFocused();
        if ((mouse.action === 'drag' || mouse.action === 'release') && focused?.visible) {
            if (focused.handleInput(event)) return true;
        }

        const target = this.componentAt(mouse.x, mouse.y);
        if (!target) return false;

        if (mouse.action === 'press' && isFocusable(target) && target !== focused) {
            this.focus(target);
        }
        return target.handleInput(event);
    }
}

import { TUICommand, type HybridContext } from './hybrid-cli';
import type { TerminalController } from '../tui/terminal-controller';
import type { TUI } from '../tui/tui';
import { Menu, type MenuItem } from '../tui/menu';
import { Form, TextInput, NumberInput, SelectField, CheckboxField, type FormField, type FormData, type SelectOption } from '../tui/form';
import { Table, type TableColumn } from '../tui/table';
import { ProgressBar } from '../tui/progress-bar';
import { Dialog, type DialogResult } from '../tui/dialog';
import { Box } from '../tui/box';
import { Flex } from '../tui/flex';

/**
 * Run a TUI until it stops, making sure it is stopped if setup fails.
 */
async function runTUI(tui: TUI): Promise<void> {
    try {
        await tui.run();
    } finally {
        tui.stop();
    }
}

/**
 * Menu-based TUI command. Supports nested menus through `subItems`.
 */
export class MenuCommand extends TUICommand {
    private items: MenuItem[];
    private onSelect: (item: MenuItem, context?: HybridContext) => void | Promise<void>;
    private menuTitle?: string;

    constructor(
        name: string,
        description: string,
        items: MenuItem[],
        onSelect: (item: MenuItem, context?: HybridContext) => void | Promise<void>,
        menuTitle?: string
    ) {
        super(name, description);
        this.items = items;
        this.onSelect = onSelect;
        this.menuTitle = menuTitle;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context);
        let selected: MenuItem | null = null;

        const menu = new Menu('command-menu', this.items, {
            title: this.menuTitle || this.description,
            showBorder: true
        });

        menu.setOnSelect((item) => {
            selected = item;
            tui.stop();
        });
        menu.setOnCancel(() => tui.stop());

        tui.setRootComponent(menu);
        await runTUI(tui);

        // Run the callback after the TUI is gone so it can print normally
        if (selected) {
            await this.onSelect(selected, context);
        }
    }
}

/**
 * Form-based TUI command
 */
export class FormCommand extends TUICommand {
    private fields: FormField[];
    private onSubmit: (data: FormData, context?: HybridContext) => void | Promise<void>;
    private formTitle?: string;

    constructor(
        name: string,
        description: string,
        fields: FormField[],
        onSubmit: (data: FormData, context?: HybridContext) => void | Promise<void>,
        formTitle?: string
    ) {
        super(name, description);
        this.fields = fields;
        this.onSubmit = onSubmit;
        this.formTitle = formTitle;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context, { exitOnEscape: false });
        let submitted: FormData | null = null;

        const form = new Form('command-form', this.fields, {
            title: this.formTitle || this.description,
            showBorder: true,
            submitText: 'Submit',
            cancelText: 'Cancel'
        });

        form.setOnSubmit((data) => {
            submitted = data;
            tui.stop();
        });
        form.setOnCancel(() => tui.stop());

        tui.setRootComponent(form);
        await runTUI(tui);

        if (submitted) {
            await this.onSubmit(submitted, context);
        }
    }

    /**
     * Helper to create a text input field
     */
    static createTextField(
        name: string,
        label: string,
        required: boolean = false,
        placeholder?: string,
        defaultValue?: string
    ): TextInput {
        return new TextInput(name, label, defaultValue || '', {
            required,
            placeholder
        });
    }

    /**
     * Helper to create a number input field
     */
    static createNumberField(
        name: string,
        label: string,
        required: boolean = false,
        min?: number,
        max?: number,
        defaultValue?: number
    ): NumberInput {
        return new NumberInput(name, label, defaultValue || 0, {
            required,
            min,
            max
        });
    }

    /**
     * Helper to create a select field
     */
    static createSelectField(
        name: string,
        label: string,
        options: Array<SelectOption | string>,
        defaultValue?: any,
        required: boolean = false
    ): SelectField {
        return new SelectField(name, label, options, defaultValue, { required });
    }

    /**
     * Helper to create a checkbox field
     */
    static createCheckboxField(
        name: string,
        label: string,
        defaultValue: boolean = false,
        required: boolean = false
    ): CheckboxField {
        return new CheckboxField(name, label, defaultValue, { required });
    }
}

/**
 * Table-based TUI command for displaying data. Press Enter to pick a row
 * (when `onSelect` is given), `q` or Escape to close.
 */
export class TableCommand extends TUICommand {
    private columns: TableColumn[];
    private data: any[];
    private tableTitle?: string;
    private onSelect?: (row: any, context?: HybridContext) => void | Promise<void>;

    constructor(
        name: string,
        description: string,
        columns: TableColumn[],
        data: any[],
        options?: {
            title?: string;
            onSelect?: (row: any, context?: HybridContext) => void | Promise<void>;
        }
    ) {
        super(name, description);
        this.columns = columns;
        this.data = data;
        this.tableTitle = options?.title;
        this.onSelect = options?.onSelect;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context);
        let selectedRow: any = undefined;

        const container = new Box('table-container', {
            border: true,
            borderStyle: 'single',
            title: this.tableTitle || this.description,
            padding: [0, 1],
            horizontalAlign: 'stretch',
            verticalAlign: 'stretch'
        });

        const table = new Table('command-table', this.columns, this.data, {
            selectable: !!this.onSelect,
            sortable: true,
            alternateRowColor: true
        });

        if (this.onSelect) {
            table.setOnSelect((row) => {
                selectedRow = row;
                tui.stop();
            });
        }

        container.addChild(table);
        tui.setRootComponent(container);
        table.focus();

        // Keyboard shortcuts to exit
        tui.onKey('q', () => {
            tui.stop();
        });

        await runTUI(tui);

        if (selectedRow !== undefined && this.onSelect) {
            await this.onSelect(selectedRow, context);
        }
    }
}

/**
 * Progress command for long-running operations. The task receives a
 * `progress(value, label?)` callback with values from 0 to 100.
 */
export class ProgressCommand extends TUICommand {
    private task: (progress: (value: number, label?: string) => void, context?: HybridContext) => Promise<void>;
    private progressTitle?: string;

    constructor(
        name: string,
        description: string,
        task: (progress: (value: number, label?: string) => void, context?: HybridContext) => Promise<void>,
        progressTitle?: string
    ) {
        super(name, description);
        this.task = task;
        this.progressTitle = progressTitle;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context, { exitOnEscape: false, refreshInterval: 80 });

        const container = new Flex('progress-container', {
            direction: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 1
        });

        const titleText = this.progressTitle || this.description;
        const titleBox = new Box('title', { border: false }, undefined, { width: Math.min(60, titleText.length), height: 1 });
        titleBox.setContent(titleText);

        const progressBar = new ProgressBar('command-progress', {
            width: 60,
            showPercentage: true,
            showLabel: true
        });

        container.addFlexItem({ component: titleBox });
        container.addFlexItem({ component: progressBar });

        tui.setRootComponent(container);

        await tui.start();

        try {
            await this.task((value, label) => {
                progressBar.setProgress(value);
                if (label) {
                    progressBar.setLabel(label);
                }
                tui.requestRender();
            }, context);

            progressBar.setProgress(100);
            progressBar.setLabel('Complete!');
            tui.render();

            // Leave the result visible for a moment
            await new Promise(resolve => setTimeout(resolve, 600));
        } finally {
            tui.stop();
        }
    }
}

/**
 * Wizard command for multi-step processes. Each step is a form or a menu;
 * Cancel/Escape on a form goes back one step (or exits on the first step).
 */
export class WizardCommand extends TUICommand {
    private steps: WizardStep[];
    private wizardTitle?: string;
    private onComplete?: (data: any, context?: HybridContext) => void | Promise<void>;

    constructor(
        name: string,
        description: string,
        steps: WizardStep[],
        options?: {
            title?: string;
            onComplete?: (data: any, context?: HybridContext) => void | Promise<void>;
        }
    ) {
        super(name, description);
        this.steps = steps;
        this.wizardTitle = options?.title;
        this.onComplete = options?.onComplete;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context, { exitOnEscape: false });
        const wizardData: any = {};
        let completed = false;

        const showStep = (stepIndex: number): void => {
            const step = this.steps[stepIndex];
            const isLastStep = stepIndex === this.steps.length - 1;
            const heading = `${this.wizardTitle || this.description} — Step ${stepIndex + 1} of ${this.steps.length}: ${step.title}`;

            const next = () => {
                if (isLastStep) {
                    completed = true;
                    tui.stop();
                } else {
                    showStep(stepIndex + 1);
                }
            };
            const back = () => {
                if (stepIndex > 0) showStep(stepIndex - 1);
                else tui.stop();
            };

            if (step.type === 'form') {
                const form = new Form(`step-${stepIndex}`, step.fields ?? [], {
                    title: heading,
                    showBorder: true,
                    submitText: isLastStep ? 'Finish' : 'Next',
                    cancelText: stepIndex > 0 ? 'Back' : 'Cancel'
                });
                form.setData(wizardData);
                form.setOnSubmit((data) => {
                    Object.assign(wizardData, data);
                    next();
                });
                form.setOnCancel(back);
                tui.setRootComponent(form);
            } else if (step.type === 'menu') {
                const menu = new Menu(`step-${stepIndex}`, step.items ?? [], {
                    title: heading,
                    showBorder: true
                });
                menu.setOnSelect((item) => {
                    wizardData[step.dataKey || `step${stepIndex}`] = item.value ?? item.id;
                    next();
                });
                menu.setOnCancel(back);
                tui.setRootComponent(menu);
            } else if (step.component) {
                // Custom step: the component calls `step.onDone` via the
                // provided callbacks
                step.onShow?.({ next, back, data: wizardData });
                tui.setRootComponent(step.component);
            }
        };

        showStep(0);
        await runTUI(tui);

        if (completed && this.onComplete) {
            await this.onComplete(wizardData, context);
        }
    }
}

/**
 * Wizard step definition
 */
export interface WizardStep {
    title: string;
    type: 'form' | 'menu' | 'custom';
    fields?: FormField[];  // For form type
    items?: MenuItem[];    // For menu type
    component?: any;       // For custom type
    /** For custom steps: receives callbacks to continue or go back. */
    onShow?: (controls: { next: () => void; back: () => void; data: any }) => void;
    dataKey?: string;      // Key to store step data in wizard result
}

/**
 * Confirmation command
 */
export class ConfirmCommand extends TUICommand {
    private message: string;
    private onConfirm: (context?: HybridContext) => void | Promise<void>;
    private onCancel?: (context?: HybridContext) => void | Promise<void>;
    private title?: string;

    constructor(
        name: string,
        description: string,
        message: string,
        onConfirm: (context?: HybridContext) => void | Promise<void>,
        options?: {
            title?: string;
            onCancel?: (context?: HybridContext) => void | Promise<void>;
        }
    ) {
        super(name, description);
        this.message = message;
        this.onConfirm = onConfirm;
        this.title = options?.title;
        this.onCancel = options?.onCancel;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const tui = this.createTUI(context, { exitOnEscape: false });
        let result: DialogResult = { buttonId: 'no', cancelled: true };

        const dialog = new Dialog('confirm-dialog', {
            type: 'confirm',
            title: this.title || 'Confirm',
            message: this.message,
            buttons: 'yes-no',
            overlay: false
        });

        dialog.setOnResult((r: DialogResult) => {
            result = r;
            tui.stop();
        });

        tui.setRootComponent(dialog);
        dialog.show();
        await runTUI(tui);

        if (result.buttonId === 'yes') {
            await this.onConfirm(context);
        } else if (this.onCancel) {
            await this.onCancel(context);
        }
    }
}

/**
 * File selector command. Directories open in place; picking a file calls
 * `onSelect` with its full path.
 */
export class FileSelectorCommand extends TUICommand {
    private directory: string;
    private filter?: RegExp;
    private onSelect: (path: string, context?: HybridContext) => void | Promise<void>;

    constructor(
        name: string,
        description: string,
        directory: string,
        onSelect: (path: string, context?: HybridContext) => void | Promise<void>,
        filter?: RegExp
    ) {
        super(name, description);
        this.directory = directory;
        this.filter = filter;
        this.onSelect = onSelect;
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');

        const tui = this.createTUI(context);
        let selectedPath: string | null = null;
        const maxRows = Math.max(5, tui.getTerminalSize().height - 6);

        const listDirectory = async (directory: string): Promise<MenuItem[]> => {
            const entries = await fs.readdir(directory, { withFileTypes: true });
            const dirs = entries.filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
            const files = entries
                .filter(e => !e.isDirectory())
                .filter(e => !this.filter || this.filter.test(e.name))
                .sort((a, b) => a.name.localeCompare(b.name));

            const items: MenuItem[] = [{
                id: '..',
                label: '.. (Parent Directory)',
                value: { path: path.dirname(directory), dir: true }
            }];
            for (const dir of dirs) {
                items.push({ id: `d:${dir.name}`, label: dir.name + '/', value: { path: path.join(directory, dir.name), dir: true } });
            }
            for (const file of files) {
                items.push({ id: `f:${file.name}`, label: file.name, value: { path: path.join(directory, file.name), dir: false } });
            }
            return items;
        };

        const open = async (directory: string): Promise<void> => {
            let items: MenuItem[];
            try {
                items = await listDirectory(directory);
            } catch (error) {
                items = [{ id: '..', label: '.. (Parent Directory)', value: { path: path.dirname(directory), dir: true } },
                    { id: 'error', label: `Cannot read directory: ${(error as Error).message}`, disabled: true }];
            }

            const menu = new Menu('file-selector', items, {
                title: `Select File - ${directory}`,
                showBorder: true,
                showShortcuts: false,
                maxVisibleItems: maxRows
            });

            menu.setOnSelect((item) => {
                const target = item.value as { path: string; dir: boolean };
                if (target.dir) {
                    void open(target.path);
                } else {
                    selectedPath = target.path;
                    tui.stop();
                }
            });
            menu.setOnCancel(() => tui.stop());

            tui.setRootComponent(menu);
        };

        await open(path.resolve(this.directory));
        await runTUI(tui);

        if (selectedPath) {
            await this.onSelect(selectedPath, context);
        }
    }
}

#!/usr/bin/env bun

/**
 * Example: Hybrid CLI-TUI Application
 *
 * A small task manager that works as a regular CLI and as an interactive TUI.
 *
 * Usage:
 *   bun examples/hybrid-cli-example.ts list --status pending   # CLI mode
 *   bun examples/hybrid-cli-example.ts add "Write docs" --priority high
 *   bun examples/hybrid-cli-example.ts -i                      # interactive menu of all commands
 *   bun examples/hybrid-cli-example.ts -i add                  # one command, interactively
 */

import {
    Command,
    TextInput,
    SelectField,
    CheckboxField,
    HybridCLI,
    TUICommand,
    MenuCommand,
    FormCommand,
    TableCommand,
    ProgressCommand,
    WizardCommand,
    type HybridContext,
    type MenuItem,
    type TerminalController
} from '../src/index';

const cli = new HybridCLI('task-manager', '1.0.0', 'A task management CLI with TUI support', {
    defaultMode: 'cli',   // plain CLI unless -i is given
    tuiEnabled: true,
    theme: 'Dark'
});

// ============================================================================
// Task data (kept in the CLI's shared state so CLI and TUI runs see the same data)
// ============================================================================
type Status = 'pending' | 'in-progress' | 'completed';
type Priority = 'low' | 'medium' | 'high';

interface Task {
    id: number;
    title: string;
    description: string;
    status: Status;
    priority: Priority;
}

cli.setStateValue('tasks', [
    { id: 1, title: 'Setup project', description: 'Initialize the repository', status: 'completed', priority: 'high' },
    { id: 2, title: 'Write documentation', description: 'README and API docs', status: 'in-progress', priority: 'medium' },
    { id: 3, title: 'Add tests', description: 'Unit and integration tests', status: 'pending', priority: 'high' }
] satisfies Task[]);

const getTasks = (): Task[] => cli.getStateValue<Task[]>('tasks', [])!;
const nextId = () => Math.max(0, ...getTasks().map(t => t.id)) + 1;
const STATUSES: Status[] = ['pending', 'in-progress', 'completed'];
const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

function printTasks(tasks: Task[]): void {
    if (tasks.length === 0) {
        console.log('No tasks found.');
        return;
    }
    console.log('\nTasks:');
    console.log('─'.repeat(60));
    for (const task of tasks) {
        console.log(`[${task.id}] ${task.title} (${task.priority}) - ${task.status}`);
        if (task.description) console.log(`    ${task.description}`);
    }
    console.log('─'.repeat(60));
    console.log(`Total: ${tasks.length} task(s)`);
}

// ============================================================================
// list — CLI prints, TUI shows a sortable table
// ============================================================================
const listCommand = new Command('list', 'List all tasks', (args, options) => {
    let tasks = getTasks();
    if (options.status) tasks = tasks.filter(t => t.status === options.status);
    if (options.priority) tasks = tasks.filter(t => t.priority === options.priority);
    printTasks(tasks);
});
listCommand.addOption({ short: 's', long: 'status', description: 'Filter by status (pending, in-progress, completed)', hasValue: true });
listCommand.addOption({ short: 'p', long: 'priority', description: 'Filter by priority (low, medium, high)', hasValue: true });

/** Builds the table when run, so it always shows the current tasks. */
class ListTasksTUI extends TUICommand {
    constructor() {
        super('list', 'List all tasks');
    }

    execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const statusColor = (value: string) => value === 'completed' ? 2 : value === 'in-progress' ? 3 : 1;
        const priorityColor = (value: string) => value === 'high' ? 1 : value === 'medium' ? 3 : 2;
        const table = new TableCommand('list', 'List all tasks', [
            { key: 'id', header: 'ID', width: 4, align: 'right' },
            { key: 'title', header: 'Title', width: 28 },
            { key: 'status', header: 'Status', width: 12, color: statusColor },
            { key: 'priority', header: 'Priority', width: 8, color: priorityColor }
        ], getTasks(), {
            title: 'Tasks (Enter: details, q/Esc: close)',
            onSelect: (task: Task) => {
                console.log(`\n[${task.id}] ${task.title}\n    ${task.description || '(no description)'}\n    ${task.status}, ${task.priority} priority`);
            }
        });
        return table.execute(args, terminal, context);
    }
}

// ============================================================================
// add — CLI takes arguments, TUI shows a form with a select and a checkbox
// ============================================================================
const addCommand = new Command('add', 'Add a new task', (args, options) => {
    const title = args[0] || options.title;
    if (!title) {
        console.error('Error: Task title is required');
        console.log('Usage: add <title> [description] [--priority <low|medium|high>]');
        return;
    }
    const priority = PRIORITIES.includes(options.priority) ? options.priority as Priority : 'medium';
    const task: Task = { id: nextId(), title, description: args[1] || options.description || '', status: 'pending', priority };
    getTasks().push(task);
    console.log(`✓ Task added (ID: ${task.id})`);
});
addCommand.addOption({ short: 't', long: 'title', description: 'Task title', hasValue: true });
addCommand.addOption({ short: 'd', long: 'description', description: 'Task description', hasValue: true });
addCommand.addOption({ short: 'p', long: 'priority', description: 'Task priority (low, medium, high)', hasValue: true, defaultValue: 'medium' });

const addTUICommand = new FormCommand('add', 'Add a new task', [
    new TextInput('title', 'Title', '', { required: true, placeholder: 'What needs doing?' }),
    new TextInput('description', 'Description', '', { placeholder: 'Optional details' }),
    new SelectField('priority', 'Priority', [
        { label: 'Low', value: 'low' },
        { label: 'Medium', value: 'medium' },
        { label: 'High', value: 'high' }
    ], 'medium'),
    new CheckboxField('started', 'Started', false, { text: 'Already in progress' })
], (data) => {
    const task: Task = {
        id: nextId(),
        title: data.title,
        description: data.description || '',
        status: data.started ? 'in-progress' : 'pending',
        priority: data.priority
    };
    getTasks().push(task);
    console.log(`✓ Task added (ID: ${task.id})`);
}, 'Add New Task');

// ============================================================================
// update — CLI takes id + status, TUI uses a nested menu (task → status)
// ============================================================================
const updateCommand = new Command('update', 'Update task status', (args, options) => {
    const id = parseInt(args[0], 10);
    const status = (args[1] || options.status) as Status;
    if (!id || !STATUSES.includes(status)) {
        console.error('Usage: update <id> <pending|in-progress|completed>');
        return;
    }
    const task = getTasks().find(t => t.id === id);
    if (!task) {
        console.error(`Error: Task ${id} not found`);
        return;
    }
    task.status = status;
    console.log(`✓ Task ${id} is now "${status}"`);
});
updateCommand.addOption({ short: 's', long: 'status', description: 'New status', hasValue: true });

/** Nested menu: pick a task, then a status in its submenu. */
class UpdateTaskTUI extends TUICommand {
    constructor() {
        super('update', 'Update task status');
    }

    execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        const items: MenuItem[] = getTasks().map(task => ({
            id: `task-${task.id}`,
            label: `[${task.id}] ${task.title}`,
            subItems: STATUSES.map(status => ({
                id: `${task.id}:${status}`,
                label: status === task.status ? `${status} (current)` : status,
                disabled: status === task.status,
                value: { task, status }
            }))
        }));
        const menu = new MenuCommand('update', 'Update task status', items, (item) => {
            const { task, status } = item.value as { task: Task; status: Status };
            task.status = status;
            console.log(`✓ Task ${task.id} is now "${status}"`);
        }, 'Update Task (→ to open, ← to go back)');
        return menu.execute(args, terminal, context);
    }
}

// ============================================================================
// delete — CLI requires --force or asks; TUI picks a task and confirms
// ============================================================================
const deleteCommand = new Command('delete', 'Delete a task', async (args, options) => {
    const id = parseInt(args[0], 10);
    const index = getTasks().findIndex(t => t.id === id);
    if (index === -1) {
        console.error(id ? `Error: Task ${id} not found` : 'Usage: delete <id> [--force]');
        return;
    }
    const task = getTasks()[index];
    if (options.force || await cli.confirm(`Delete "${task.title}"?`, 'Delete', false)) {
        getTasks().splice(index, 1);
        console.log(`✓ Task ${id} deleted`);
    } else {
        console.log('Cancelled.');
    }
});
deleteCommand.addOption({ short: 'f', long: 'force', description: 'Delete without confirmation' });

class DeleteTaskTUI extends TUICommand {
    constructor() {
        super('delete', 'Delete a task');
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        let chosen: Task | null = null;
        const items = getTasks().map(task => ({ id: String(task.id), label: `[${task.id}] ${task.title}`, value: task }));
        await new MenuCommand('delete', 'Delete a task', items, (item) => { chosen = item.value; }, 'Delete which task?')
            .execute(args, terminal, context);
        if (!chosen) return;
        const task: Task = chosen;
        if (await cli.confirm(`Delete "${task.title}"? This cannot be undone.`, 'Confirm deletion')) {
            const tasks = getTasks();
            tasks.splice(tasks.indexOf(task), 1);
            console.log(`✓ Task ${task.id} deleted`);
        }
    }
}

// ============================================================================
// stats — CLI prints counts, TUI shows a progress bar while "calculating"
// ============================================================================
function printStats(): void {
    const tasks = getTasks();
    const count = (pred: (t: Task) => boolean) => tasks.filter(pred).length;
    console.log('\nTask Statistics');
    console.log('='.repeat(30));
    for (const status of STATUSES) console.log(`  ${status.padEnd(12)} ${count(t => t.status === status)}`);
    console.log('');
    for (const priority of PRIORITIES) console.log(`  ${(priority + ' priority').padEnd(16)} ${count(t => t.priority === priority)}`);
    console.log('='.repeat(30));
    console.log(`Total: ${tasks.length}`);
}

const statsCommand = new Command('stats', 'Show task statistics', printStats);

const statsTUICommand = new ProgressCommand('stats', 'Calculating statistics...', async (progress) => {
    const steps = ['Loading tasks', 'Counting by status', 'Counting by priority'];
    for (let i = 0; i < steps.length; i++) {
        progress(Math.round((i / steps.length) * 100), steps[i] + '...');
        await new Promise(resolve => setTimeout(resolve, 400));
    }
}, 'Task Statistics');

class StatsTUI extends TUICommand {
    constructor() {
        super('stats', 'Show task statistics');
    }

    async execute(args: string[], terminal: TerminalController, context?: HybridContext): Promise<void> {
        await statsTUICommand.execute(args, terminal, context);
        printStats();
    }
}

// ============================================================================
// setup — interactive-only wizard
// ============================================================================
const setupCommand = new Command('setup', 'Run setup wizard', () => {
    console.log('The setup wizard is interactive. Run: task-manager -i setup');
});

const setupTUICommand = new WizardCommand('setup', 'Initial setup wizard', [
    {
        title: 'Welcome',
        type: 'menu',
        items: [
            { id: 'new', label: 'Create new workspace', value: 'new' },
            { id: 'import', label: 'Import existing tasks', value: 'import' },
            { id: 'demo', label: 'Use demo data', value: 'demo' }
        ],
        dataKey: 'setupType'
    },
    {
        title: 'Workspace',
        type: 'form',
        fields: [
            new TextInput('name', 'Workspace Name', '', { required: true, placeholder: 'My Tasks' }),
            new TextInput('owner', 'Your Name', '', { placeholder: 'Jane Doe' }),
            new SelectField('theme', 'Theme', ['Dark', 'Light', 'High Contrast', 'Minimal'], 'Dark')
        ]
    }
], {
    title: 'Setup Wizard',
    onComplete: (data, context) => {
        context?.state.set('workspace', data);
        console.log('Setup complete:', data);
    }
});

// ============================================================================
// Register commands
// ============================================================================
cli.addHybridCommand(listCommand, new ListTasksTUI());
cli.addHybridCommand(addCommand, addTUICommand);
cli.addHybridCommand(updateCommand, new UpdateTaskTUI());
cli.addHybridCommand(deleteCommand, new DeleteTaskTUI());
cli.addHybridCommand(statsCommand, new StatsTUI());
cli.addHybridCommand(setupCommand, setupTUICommand);

if (import.meta.main) {
    cli.parseAsync(process.argv.slice(2)).catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}

export { cli };

/**
 * emir — a small CLI and TUI building library for Bun and Node.
 *
 * - `CLI` / `Command`: classic command-line parsing.
 * - `TUI` and components (`Menu`, `Form`, `Table`, `ProgressBar`, layouts,
 *   windows, dialogs, charts): interactive terminal interfaces.
 * - `HybridCLI` and the ready-made TUI commands: one program that works both
 *   as a regular CLI and, with `-i`, as an interactive TUI.
 *
 * @packageDocumentation
 */

export { CLI, Command, type Option, type CommandAction } from './cli.js';

// Text user interface: terminal control, input, layout and components
export * from './tui/index.js';

// CLI ↔ TUI integration
export * from './cli-tui/index.js';

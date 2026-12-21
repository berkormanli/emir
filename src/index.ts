/**
 * emir — a small CLI and TUI building library for Bun and Node.
 *
 * Import from the package root for convenience, or from a grouped subpath
 * (`emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`,
 * `emir/hybrid`) for smaller chunks and faster startup.
 *
 * @packageDocumentation
 */

export { CLI, Command, type Option, type CommandAction } from './cli.js';
export * from './tui.js';
export * from './forms.js';
export * from './widgets.js';
export * from './charts.js';
export * from './hybrid.js';

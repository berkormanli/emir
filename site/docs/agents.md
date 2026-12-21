# For AI agents

emir publishes its documentation and API in forms a coding agent can read without crawling the site, and it is a good fit for tools that both agents and people run.

## Start here

| File | What it contains |
| --- | --- |
| [`/llms.txt`](https://emir.pulsarsoftwares.com/llms.txt) | Key facts, public and experimental boundaries, and one link per docs page, in the [llms.txt](https://llmstxt.org) format |
| [`/llms-full.txt`](https://emir.pulsarsoftwares.com/llms-full.txt) | Every docs page in one Markdown file, in reading order |
| `/docs/<page>.md` | Each page on its own, as Markdown (for example [`getting-started.md`](https://emir.pulsarsoftwares.com/docs/getting-started.md)) |
| [`/api.json`](https://emir.pulsarsoftwares.com/api.json) | Every export of `emir` and `emir/experimental`: name, kind and source module, plus internal modules. Generated from the TypeScript sources and checked by the tests. |
| [`/capabilities.json`](https://emir.pulsarsoftwares.com/capabilities.json) | What emir can do, which exports provide each capability, supported runtimes and known limitations |
| [`AGENTS.md`](https://github.com/berkormanli/emir/blob/main/AGENTS.md) | How to use emir correctly and how to work on its repository |

`api.json`, `capabilities.json` and `AGENTS.md` also ship inside the package, so an agent working in a project that depends on emir finds them in `node_modules/emir/` at the installed version.

## Rules that prevent most mistakes

1. **Check an import before writing it.** If a name isn't in `api.json`, it isn't importable, even if you saw the class on GitHub. Don't deep-import from `emir/dist`: the package blocks it.
2. **Prefer `emir` over `emir/experimental`** when both could do the job, and say so to the user when you use an experimental export.
3. **Assume there is no TTY.** Agent sandboxes and CI rarely have one, so `tui.start()` rejects there. Check `TerminalController.isTUISupported()`, use `HybridCLI` so the tool still works as a CLI, and test components directly instead of launching the TUI.
4. **Pass `exitProcess: false`** when code must run after `await tui.run()`.
5. **Match the constructor of each component.** Public components take `(id, ..., options)` (for example `new Table(id, columns, rows, options)`, `new Sparkline(id, values, options, width)`, `new TabBar(id, options)`, `new Accordion(id, options)`); remaining experimental components take `(id, position, size, config)` (for example `new EnhancedForm(id, position, size, config)`). Prefer grouped subpaths (`emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, `emir/hybrid`) for smaller bundles. Read the [component docs](https://emir.pulsarsoftwares.com/docs/components.html) or the `.d.ts` files rather than guessing.
6. **In custom components**, render exactly your size and return `false` from `handleInput()` for keys you don't use. Copy the structure of [the tested example](https://emir.pulsarsoftwares.com/docs/custom-components.html).

## Checking an export from code

```ts
import api from 'emir/api.json' with { type: 'json' };

function importPathFor(name: string): string | null {
    for (const entry of api.entryPoints) {
        if (entry.exports.some((e) => e.name === name)) return entry.specifier;
    }
    return null; // not exported: internal or does not exist
}
```

```bash
# Or from a shell, against the installed version
jq -r '.entryPoints[] | select(.exports[].name == "TabBar") | .specifier' node_modules/emir/api.json
```

## Building tools that agents and people share

An agent drives a tool through arguments and printed output. A person often wants menus, forms and tables. A `HybridCLI` app gives both from one codebase:

- **Agents run the CLI.** `deploy run --env staging --yes` parses like any CLI, prints plain output and exits with a status code. Without a TTY, `cli.confirm()` and `cli.prompt()` return their default values instead of waiting for input. `confirm()` defaults to `true`, so pass `false` for anything destructive and let automation opt in with a flag.
- **People run `-i`.** The same commands open as forms, menus, tables and confirmations.
- **Both see the same state.** Commands read and write one shared state map, so a person can pick up where an automated run left off.

```ts
import { HybridCLI, Command } from 'emir';

const cli = new HybridCLI('deploy', '1.0.0', 'Deploy services');

const run = new Command('run', 'Deploy to an environment', async (args, options) => {
    // Without a terminal, confirm() returns its default: false here, so automation must pass --yes
    if (!options.yes && !(await cli.confirm(`Deploy to ${options.env}?`, 'Deploy', false))) return;
    await deploy(options.env);
    console.log(`Deployed to ${options.env}`);
});
run.addOption({ long: 'env', description: 'Target environment', hasValue: true, defaultValue: 'staging' });
run.addOption({ short: 'y', long: 'yes', description: 'Skip the confirmation' });

cli.addCommand(run);
await cli.parseAsync(process.argv.slice(2));
```

See [Hybrid CLI/TUI apps](https://emir.pulsarsoftwares.com/docs/hybrid.html) for modes, shared state and the ready-made interactive commands.

---
Source: https://emir.pulsarsoftwares.com/docs/agents.html

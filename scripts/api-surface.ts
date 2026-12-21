#!/usr/bin/env bun
/**
 * Generates api.json: every export of each package entry point, with its
 * kind, stability and source module, plus the source modules that are
 * internal (reachable from no entry point).
 *
 *   bun scripts/api-surface.ts           write api.json
 *   bun scripts/api-surface.ts --check   exit 1 if api.json is out of date
 *
 * api.json is the machine-readable answer to "can I import this?". It ships
 * with the package and is published on the website. Do not edit it by hand.
 */

import ts from 'typescript';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'api.json');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

type Stability = 'public' | 'experimental';
type Kind = 'class' | 'function' | 'const' | 'enum' | 'interface' | 'type';

export const ENTRY_POINTS: Array<{ specifier: string; source: string; stability: Stability; description: string }> = [
    {
        specifier: 'emir',
        source: 'src/index.ts',
        stability: 'public',
        description: 'Supported API barrel re-exporting all grouped public subpaths. Before 1.0, breaking changes are possible in minor releases and are listed in the release notes.'
    },
    {
        specifier: 'emir/cli',
        source: 'src/cli.ts',
        stability: 'public',
        description: 'CLI parser (`CLI`, `Command`, `Option`, `CommandAction`) with minimal startup overhead.'
    },
    {
        specifier: 'emir/tui',
        source: 'src/tui.ts',
        stability: 'public',
        description: 'Core TUI runtime, terminal controller, input/focus/themes, layout containers, and foundational primitives.'
    },
    {
        specifier: 'emir/forms',
        source: 'src/forms.ts',
        stability: 'public',
        description: 'Forms, input fields, `TextArea`, `MultiSelect`, `DatePicker` and `ColorPicker`.'
    },
    {
        specifier: 'emir/widgets',
        source: 'src/widgets.ts',
        stability: 'public',
        description: 'Menus, tables, virtualized views, windows, dialogs, navigation bars, trees, command palette, log viewer and toasts.'
    },
    {
        specifier: 'emir/charts',
        source: 'src/charts.ts',
        stability: 'public',
        description: 'Bar, line, sparkline, gauge, heatmap, scatter, stacked area and streaming charts.'
    },
    {
        specifier: 'emir/hybrid',
        source: 'src/hybrid.ts',
        stability: 'public',
        description: '`HybridCLI` and ready-made interactive TUI commands sharing state with CLI commands.'
    },
    {
        specifier: 'emir/experimental',
        source: 'src/experimental.ts',
        stability: 'experimental',
        description: 'Works today, but the API may change in any release, including patch releases.'
    }
];

export interface ApiExport {
    name: string;
    kind: Kind;
    /** Source module the export is declared in, relative to the repository root. */
    module: string;
    /** Original name when the entry point re-exports it under an alias. */
    alias?: string;
}

function kindOf(symbol: ts.Symbol, checker: ts.TypeChecker): Kind {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const f = target.flags;
    if (f & ts.SymbolFlags.Class) return 'class';
    if (f & ts.SymbolFlags.Enum) return 'enum';
    if (f & ts.SymbolFlags.Function) return 'function';
    if (f & ts.SymbolFlags.Variable) return 'const';
    if (f & ts.SymbolFlags.Interface) return 'interface';
    return 'type';
}

function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' ? [] : walk(path);
        return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
    });
}

export function buildApiSurface() {
    const configPath = join(ROOT, 'tsconfig.json');
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
    const program = ts.createProgram(
        ENTRY_POINTS.map((e) => join(ROOT, e.source)),
        { ...parsed.options, noEmit: true, composite: false, incremental: false }
    );
    const checker = program.getTypeChecker();

    const reached = new Set<string>();
    const entryPoints = ENTRY_POINTS.map((entry) => {
        const file = program.getSourceFile(join(ROOT, entry.source));
        if (!file) throw new Error(`Cannot load ${entry.source}`);
        const moduleSymbol = checker.getSymbolAtLocation(file);
        if (!moduleSymbol) throw new Error(`${entry.source} has no exports`);

        const exports: ApiExport[] = checker.getExportsOfModule(moduleSymbol).map((symbol) => {
            const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            const decl = target.declarations?.[0];
            const module = decl ? relative(ROOT, decl.getSourceFile().fileName) : entry.source;
            reached.add(module);
            const item: ApiExport = { name: symbol.name, kind: kindOf(symbol, checker), module };
            if (target.name !== symbol.name && target.name !== 'default') item.alias = target.name;
            return item;
        }).sort((a, b) => a.name.localeCompare(b.name));

        return {
            specifier: entry.specifier,
            stability: entry.stability,
            description: entry.description,
            exports
        };
    });

    const entrySources = new Set(ENTRY_POINTS.map((e) => e.source));
    const internalModules = walk(join(ROOT, 'src'))
        .map((p) => relative(ROOT, p))
        .filter((p) => !reached.has(p) && !entrySources.has(p) && !/\/index\.ts$/.test(p))
        .sort();

    return {
        $comment: 'Generated by scripts/api-surface.ts. Do not edit by hand: run `bun run api:surface`.',
        name: pkg.name,
        version: pkg.version,
        stabilityLevels: {
            public: 'Import from "emir" or a grouped subpath ("emir/cli", "emir/tui", "emir/forms", "emir/widgets", "emir/charts", "emir/hybrid"). Supported and documented.',
            experimental: 'Import from "emir/experimental". Works, but may change in any release.',
            internal: 'Not importable: the package exports map blocks deep imports such as "emir/dist/...". Do not depend on these modules.'
        },
        entryPoints,
        internal: {
            description: 'Source modules that no entry point exports from. Their code may be used internally, but nothing in them is part of the API.',
            modules: internalModules
        }
    };
}

export function serialize(surface: ReturnType<typeof buildApiSurface>): string {
    return JSON.stringify(surface, null, 2) + '\n';
}

if (import.meta.main) {
    const next = serialize(buildApiSurface());
    if (process.argv.includes('--check')) {
        let current = '';
        try { current = readFileSync(OUT, 'utf8'); } catch {}
        if (current !== next) {
            console.error('api.json is out of date. Run `bun run api:surface` and commit the result.');
            process.exit(1);
        }
        console.log('api.json is up to date.');
    } else {
        writeFileSync(OUT, next);
        const counts = JSON.parse(next).entryPoints.map((e: any) => `${e.specifier}: ${e.exports.length}`).join(', ');
        console.log(`Wrote api.json (${counts})`);
    }
}

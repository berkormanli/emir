import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApiSurface, serialize, ENTRY_POINTS } from '../scripts/api-surface';
import * as root from '../src/index';
import * as cli from '../src/cli';
import * as tui from '../src/tui';
import * as forms from '../src/forms';
import * as widgets from '../src/widgets';
import * as charts from '../src/charts';
import * as hybrid from '../src/hybrid';
import * as experimental from '../src/experimental';

const ROOT = join(__dirname, '..');
const readJSON = (file: string) => JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
const pkg = readJSON('package.json');
const api = readJSON('api.json');
const caps = readJSON('capabilities.json');

const runtimeModules: Record<string, Record<string, unknown>> = {
    'emir': root,
    'emir/cli': cli,
    'emir/tui': tui,
    'emir/forms': forms,
    'emir/widgets': widgets,
    'emir/charts': charts,
    'emir/hybrid': hybrid,
    'emir/experimental': experimental
};

describe('api.json', () => {
    it('is up to date with the entry points (run `bun run api:surface`)', () => {
        expect(readFileSync(join(ROOT, 'api.json'), 'utf8')).toBe(serialize(buildApiSurface()));
    }, 30000);

    it('lists exactly the runtime values each entry point exports', () => {
        for (const entry of api.entryPoints) {
            const listed = entry.exports
                .filter((e: { kind: string }) => !['interface', 'type'].includes(e.kind))
                .map((e: { name: string }) => e.name)
                .sort();
            const actual = Object.keys(runtimeModules[entry.specifier]).sort();
            expect(actual).toEqual(listed);
        }
    });

    it('has an entry point for every code export in package.json', () => {
        const codeExports = Object.entries(pkg.exports)
            .filter(([, target]) => typeof target === 'object')
            .map(([key]) => (key === '.' ? 'emir' : `emir/${key.slice(2)}`));
        expect(api.entryPoints.map((e: { specifier: string }) => e.specifier)).toEqual(codeExports);
        expect(ENTRY_POINTS.map((e) => e.specifier)).toEqual(codeExports);
    });

    it('keeps experimental names from shadowing public ones', () => {
        const publicEntry = api.entryPoints.find((e: { specifier: string }) => e.specifier === 'emir');
        const experimentalEntry = api.entryPoints.find((e: { specifier: string }) => e.specifier === 'emir/experimental');
        const publicByName = new Map<string, { name: string; kind: string; module: string }>(
            publicEntry.exports.map((e: { name: string; kind: string; module: string }) => [e.name, e])
        );
        const clashes = experimentalEntry.exports
            .filter((e: { name: string; kind: string; module: string }) => {
                const pub = publicByName.get(e.name);
                if (!pub) return false;
                if (pub.module !== e.module || pub.kind !== e.kind) return true;
                if (!['interface', 'type'].includes(e.kind)) {
                    return (root as Record<string, unknown>)[e.name] !== (experimental as Record<string, unknown>)[e.name];
                }
                return false;
            })
            .map((e: { name: string }) => e.name);
        expect(clashes).toEqual([]);
    });

    it('re-exports every public subpath runtime value identically from root emir', () => {
        const subpaths = ['emir/cli', 'emir/tui', 'emir/forms', 'emir/widgets', 'emir/charts', 'emir/hybrid'];
        for (const specifier of subpaths) {
            const mod = runtimeModules[specifier];
            for (const [name, value] of Object.entries(mod)) {
                expect(runtimeModules.emir[name], `${specifier}:${name}`).toBe(value);
            }
        }
    });
});

describe('capabilities.json', () => {
    it('matches package.json', () => {
        expect(caps.name).toBe(pkg.name);
        expect(caps.version).toBe(pkg.version);
        expect(caps.license).toBe(pkg.license);
        expect(caps.runtime.node).toBe(pkg.engines.node);
        for (const key of Object.keys(pkg.exports).filter((k) => k !== './package.json')) {
            const specifier = key === '.' ? 'emir' : `emir/${key.slice(2)}`;
            expect(caps.entryPoints).toHaveProperty([specifier]);
        }
    });

    it('names only exports that exist at the stability it claims', () => {
        const names = (specifier: string) => new Set(
            api.entryPoints.find((e: { specifier: string }) => e.specifier === specifier)
                .exports.map((e: { name: string }) => e.name)
        );
        const publicNames = names('emir');
        const experimentalNames = names('emir/experimental');
        for (const [capability, info] of Object.entries<any>(caps.capabilities)) {
            for (const name of info.public ?? []) {
                expect(publicNames.has(name), `${capability}: ${name} is not exported from emir`).toBe(true);
            }
            for (const name of info.experimental ?? []) {
                expect(experimentalNames.has(name), `${capability}: ${name} is not exported from emir/experimental`).toBe(true);
            }
        }
    });
});

# Changelog

All notable changes to `emir` will be documented in this file.
This project follows Semantic Versioning; while on `0.x`, breaking changes may occur in minor releases.

## [Unreleased]

## [0.4.1]

### Changed
- Bumped package version to `0.4.1` (ahead of `emir-go` `v0.4.0`), regenerated `api.json` and `site/`, and updated version strings in the interactive test harness and E2E test.

## [0.3.0]

### Added
- Added Tier 3 developer-tool components:
  - `emir/forms`: `Autocomplete` (inline fuzzy/substring combobox with custom value option and bracketed paste).
  - `emir/widgets`: `MarkdownView` (zero-dep terminal Markdown viewer), `DiffView` + `computeLineDiff` (unified and side-by-side diff viewer with hunk navigation), `JsonViewer` (collapsible JSON tree with circular-ref guard and search), and `FilePicker` (browser-safe standalone file/directory browser).

## [0.2.0]

### Added
- Grouped subpath module entry points for smaller chunks, faster startup, and cleaner imports: `emir/cli`, `emir/tui`, `emir/forms`, `emir/widgets`, `emir/charts`, and `emir/hybrid`. Root `emir` continues to re-export every public symbol with strict identity.
- Promoted 11 mature components into public subpaths (and root `emir`, kept re-exported in `emir/experimental` for backward compatibility) with unified `(id, options?, position?, size?)` constructors and legacy `(id, position, size, config)` overloads:
  - `emir/charts`: `GaugeChart`, `Heatmap`, `ScatterChart`, `StackedAreaChart`, `StreamingChart`
  - `emir/forms`: `DatePicker`, `ColorPicker`
  - `emir/widgets`: `Accordion`, `Breadcrumb`, `Sidebar`, `DraggableList`
- Added Tier 1 core TUI components: `Text`, `Button`, `Spinner`, `TaskList`, `ScrollView`, `TextArea`, `MultiSelect`, and `KeyHints`.

## [0.1.0]

### Breaking Changes
- Moved disconnected v2 runtime and rendering subsystems (`RuntimeCore`, `Scheduler`, `EventBus`, `StateStore`, `RuntimeDiagnostics`, `EnhancedInputManager`, `RuntimeFocusManager`, `RenderEngine`, `RenderBuffer`, `FrameThrottler`, `AdvancedContainer`, `EnhancedWindowManager`, and their types/enums) from `emir` to `emir/experimental`. This reduces `dist/index.js` from ~416 KB to ~229 KB.
- `CLI.parse()` and `CLI.showCommandHelp()` now write unknown command errors to `stderr` (`console.error`) and set `process.exitCode = 1`.
- `parseInputSequence()` now emits `{ type: 'paste', text }` events for bracketed paste sequences (`\x1b[200~` … `\x1b[201~`) instead of individual key events.

### Added
- Promoted `TabBar`, `StatusBar`, `SplitPane`, `Tree`, `CommandPalette`, `LogViewer`, and `Toast`/`ToastManager` from `emir/experimental` to `emir` (kept re-exported from `emir/experimental` for backward compatibility). Unified constructors to `(id, options?, position?, size?)` with sensible default sizes and initial-data options (`tabs`, `items`, `firstPane`/`secondPane`, `nodes`, `commands`, `manager`) while preserving legacy `(id, position, size, config)` overloads; added bracketed paste handling in `CommandPalette`, `Tree`, `LogViewer`, and `SplitPane`; added `SplitPane` root auto-fill and Tab focus switching; made `StatusBar` and `Toast` non-focusable; and added `ToastManager.configure()`.
- `CLI` global option parsing (`addGlobalOption()` values work both before and after command names), `getGlobalOptionValues()`, combined short flags (`-af`, `-wo dist`), `--no-<flag>` boolean negation, `multiple: true`, `required: true`, and opt-in `strictOptions: true`.
- End-to-end bracketed paste support across `TerminalController`, `TUI` (`bracketedPaste` option, enabled by default), `InputManager`, `TextInput`, `NumberInput`, and `Dialog` prompt inputs.
- Recursive focus traversal across nested layout containers (`Box`, `Flex`, `Grid`) in `FocusManager` (including Tab/Shift+Tab, `focusById()`, and click-to-focus).
- TypeScript `"strict": true` enabled across `src/`, `examples/`, and `site/_src/playground/`.
- Biome linting (`bun run lint`, `bun run format`) and `prepublishOnly` validation script.
- Real E2E fixtures (`tests/fixtures/cli-fixture.mjs`, `tests/fixtures/tui-fixture.mjs`) and Unix PTY support in `PseudoTerminal` (`canAllocatePty()`).
- Enforced CI checks covering typecheck, lint, `api:check`, all unit tests, E2E tests, site drift check, and Node.js 18/20/22 ESM compatibility.
- Release workflow (`.github/workflows/release.yml`).

### Fixed
- Fixed all 33 failing tests and unhandled rejections in `RuntimeCore`, `RuntimeFocusManager`, `EventBus`, `EnhancedInputManager`, `ThemeManagerV2`, `AnimationSystem`, `I18nSystem`, and `TextUtils`.
- Fixed `CLI` treating `-h`/`--help` after `--` as a help flag instead of a passthrough argument.
- Fixed `TerminalController` installing global signal/crash handlers during construction instead of lazily when terminal modes are modified.
- Replaced CommonJS `require()` calls in `AudioSystem` and `PseudoTerminal` with ESM imports, and replaced shell `exec()` calls in `AudioSystem` with `execFile()`.
- Removed stdout/stderr logging inside `src/tui/` subsystems that could corrupt active TUI screens.
- Fixed `RenderBuffer` to preserve ANSI styles and eliminated O(W·H) buffer serialization inside `RenderEngine.copyComponentFromFront()` and `applyRenderRegions()`.
- Fixed `AnsiUtils.charWidth()` for emoji ranges `U+1F680..U+1F6FF` and `U+1FA70..U+1FAFF`.
- Implemented `I18nSystem.loadTranslationsFromFile()` with `node:fs/promises` and `AccessibilityManager.renderVerticalHint()` with bounds guards.
- Excluded `src/testing/**` from emitted declarations (`tsconfig.types.json`).

### Removed
- Deleted unreachable/orphaned files: `src/cli-tui/scaffolding.ts`, `src/tui/progress.ts`, `src/tui/components/text-input.ts`, `src/tui/components/number-input.ts`, and `src/tui/components/index.ts`.
- Removed broken `docs:generate-examples` and `docs:serve` scripts from `package.json`.

### Documentation
- Replaced stale `harare`-branded `COMPONENT_LIBRARY.md` and outdated `docs/` files with concise pointers to `site/docs/*.md` and <https://emir.pulsarsoftwares.com>.
- Updated `README.md`, `AGENTS.md`, and `site/_src/` docs to match current API boundaries, features, and CI status.

## [0.0.1]

- Initial CLI, TUI, and `HybridCLI` release with public and experimental entry points, `api.json`, `capabilities.json`, `AGENTS.md`, and static docs site with interactive playground.

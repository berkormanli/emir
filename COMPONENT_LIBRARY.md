# Component Library

This file previously contained outdated notes under an earlier package name. The up-to-date documentation lives in [`site/`](site/) and is published at <https://emir.pulsarsoftwares.com>.

- **Public components (`emir`)**: [`site/docs/components.md`](site/docs/components.md) — `Menu`, `Form` (`TextInput`, `PasswordInput`, `NumberInput`, `SelectField`, `CheckboxField`), `Table`, `VirtualizedList`/`VirtualizedTable`/`VirtualizedLog`, `ProgressBar`, `Dialog`, `Modal`, `Window`, `WindowManager`, `Box`, `Flex`, `Grid`, `BarChart`, `LineChart`, `Sparkline`.
- **Experimental components and systems (`emir/experimental`)**: [`site/docs/extended.md`](site/docs/extended.md) and [`site/docs/runtime.md`](site/docs/runtime.md) — navigation, schema-driven forms, productivity widgets, extra charts, composite layouts, theming v2, accessibility, i18n, animation, audio cues, `RuntimeCore`, `RenderEngine`, `AdvancedContainer`, and `EnhancedWindowManager`.
- **Machine-readable export manifest**: [`api.json`](api.json) and [`capabilities.json`](capabilities.json).

Deep subpath imports (such as `emir/components/...` or `emir/tui/...`) are blocked by the package `exports` map. Import only from `'emir'` or `'emir/experimental'`.

# Themes and terminals

Four built-in themes, custom themes on top of them, and terminal detection that keeps apps readable from true-color terminals down to legacy consoles.

## Themes

```ts
import { ThemeManager } from 'emir';

ThemeManager.getInstance().setTheme('High Contrast'); // 'Light', 'Dark', 'High Contrast', 'Minimal'
ThemeManager.getInstance().createCustomTheme('Brand', 'Dark', { colors: { primary: 5 } });
```

The built-in themes are also exported as objects: `LIGHT_THEME`, `DARK_THEME`, `HIGH_CONTRAST_THEME` and `MINIMAL_THEME`. A theme defines a color scheme, a border style (`BORDER_CHARS` holds the character sets) and typography. `createCustomTheme(name, base, overrides)` starts from a base theme and changes only what you pass.

Pass `theme` to `new TUI()` or `new HybridCLI()` to apply one at start. With `HybridCLI`, every TUI the CLI opens uses it.

## Color support

`TerminalController` detects what the terminal can do, and the TUI degrades to match:

| Level | Behavior |
| --- | --- |
| True color | 24-bit color |
| 256 colors | The xterm palette |
| 16 colors | The basic ANSI set |
| None | No color codes are emitted. Selection uses reverse video. |

`NO_COLOR` turns colors off, and `FORCE_COLOR=0..3` overrides detection.

```bash
NO_COLOR=1 bun app.ts -i
FORCE_COLOR=1 bun app.ts -i   # force 16 colors
```

## Unicode fallback

Without Unicode support, borders and indicators fall back to ASCII: `+-|` for boxes, `>` for the selection marker and `^`/`v` for scroll arrows.

## Platforms

- Windows Terminal, ConEmu, VS Code and Windows 10+ consoles work even when `TERM` is unset. Legacy consoles get ASCII borders.
- iTerm, Apple Terminal, tmux, screen, xterm-compatible terminals and mintty are recognized too.
- `terminal.getPlatformInfo()` reports what was detected.

## When there is no terminal

With piped output, in CI or with `TERM=dumb`:

- `tui.start()` rejects with a message that explains why. You can read the same text from `terminal.getUnsupportedReason()`.
- `terminal.getSupportLevel()` returns `'none'` and `isTUISupported()` returns `false`.
- `HybridCLI` falls back to plain CLI output, so scripts that call your tool keep working.

```ts
import { TerminalController } from 'emir';

const terminal = new TerminalController();
if (!terminal.isTUISupported()) {
    console.error(terminal.getUnsupportedReason());
}
```

## Accessibility and i18n

A v2 theme manager with design tokens, an accessibility manager (focus outlines, hint bar, audio cues) and an internationalization system are exported from `emir/experimental` as `ThemeManagerV2`, `AccessibilityManager` and `I18nSystem`. See [Experimental components](https://emir.pulsarsoftwares.com/docs/extended.html#theming-accessibility-and-i18n).

---
Source: https://emir.pulsarsoftwares.com/docs/themes.html

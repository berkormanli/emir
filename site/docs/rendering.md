# Rendering

Components produce text, and the TUI turns it into terminal output. Choose between redrawing every frame and writing only what changed.

## Two render modes

| Mode | How it works | Best for |
| --- | --- | --- |
| `'full'` (default) | Clears the screen and redraws every frame | Simple apps and maximum compatibility |
| `'diff'` | Draws into an off-screen `ScreenBuffer`, compares it with the previous frame and writes only the changed cells | Dashboards, clocks, logs and anything that updates often |

```ts
const tui = new TUI('dash', '1.0.0', 'Dashboard', { renderMode: 'diff', refreshInterval: 250 });
tui.setRenderMode('full'); // can be switched at runtime
```

## What the diff renderer saves

- An unchanged frame writes nothing, and a one-character change writes a few bytes.
- It caches the output of components that are not dirty.
- It skips components that are off-screen.
- It reuses its cell buffers between frames instead of allocating new ones.

`tui.getLastFrameSize()` reports how many bytes the last frame wrote, which is useful when you tune an app.

## Dirty tracking

Components mark themselves dirty when they change (`markDirty()`) and clean when they render (`markClean()`). `tui.requestRender()` coalesces several updates into one frame, so updating ten components in a loop costs one redraw.

## Lower-level engine

The public root also exports virtualized views (`VirtualizedList`, `VirtualizedTable` and `VirtualizedLog`) that render only the visible rows of very large data sets. For custom pipelines, `emir/experimental` exports `RenderEngine`, `RenderBuffer` (with ANSI-aware dirty regions), `FrameThrottler`, `AdvancedContainer` and `EnhancedWindowManager` (snapping and tiling). `examples/rendering-layout-demo.ts` shows them working together.

---
Source: https://emir.pulsarsoftwares.com/docs/rendering.html

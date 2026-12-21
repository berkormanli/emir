# Runtime core

A lower-level runtime for larger apps: task scheduling and animation, an event bus, a reactive state store, advanced input handling and diagnostics.

> **Note:** The `TUI` class is enough for most apps. Reach for `RuntimeCore` (exported from `emir/experimental`) when you need scheduled work, cross-component events or centralized state. The runtime uses its own `RuntimeFocusManager`, separate from the `FocusManager` that `TUI` uses.

## Starting the runtime

```ts
import { RuntimeCore } from 'emir/experimental';

const runtime = new RuntimeCore({
    enableDiagnostics: true,
    enableMetrics: true,
    targetFPS: 60
});

await runtime.initialize();
await runtime.start();

runtime.registerComponent(myComponent);
await runtime.handleInput(inputEvent);
```

| Config | Meaning |
| --- | --- |
| `enableDiagnostics` | Turn on the diagnostics system |
| `enableMetrics` | Collect performance metrics |
| `enableLogging` | Verbose logging |
| `targetFPS` | Target frame rate (default 60) |
| `maxHistorySize` | Event history size |
| `maxQueueSize` | Maximum event queue size |

## Scheduler

Five priority levels, one-off and repeating tasks, property animations with easing, and throttling.

```ts
import { TaskPriority, EasingFunction } from 'emir/experimental';

runtime.scheduler.scheduleTask(() => refresh(), TaskPriority.High, 1000);        // once, after 1 s
runtime.scheduler.scheduleRepeatingTask(() => poll(), 5000, 10, TaskPriority.Normal); // every 5 s, 10 times

runtime.scheduler.animate(
    bar, 'progress', 0, 100, 2000, EasingFunction.EaseOut,
    (value) => bar.setProgress(value),
    () => console.error('done')
);

const throttled = runtime.scheduler.throttle(() => redraw(), 60);
```

Easing functions: `Linear`, `EaseIn`, `EaseOut`, `EaseInOut`, `EaseInQuad`, `EaseOutQuad`, `EaseInCubic`, `EaseOutCubic`, `Bounce` and `Elastic`.

## Event bus

Typed events with priorities, filters, middleware and a history for debugging.

```ts
import { EventType, EventPriority } from 'emir/experimental';

runtime.eventBus.subscribe(EventType.ComponentStateChanged, (event) => {
    console.error('changed', event.data);
}, { priority: EventPriority.High, filter: (event) => event.source === myComponent });

await runtime.eventBus.emit(EventType.UserAction, { action: 'save' }, myComponent);

runtime.eventBus.use((event, next) => {
    console.error('event', event.type);
    next();
});
```

## State store

Path-based reactive state with selective subscriptions, batching and snapshots you can restore.

```ts
runtime.stateStore.subscribe(['user', 'profile'], (state) => renderProfile(state));

await runtime.stateStore.set(['user', 'name'], 'Ada');
await runtime.stateStore.merge(['settings'], { theme: 'dark', fontSize: 14 });

await runtime.stateStore.batch(async () => {
    await runtime.stateStore.set(['loading'], true);
    await runtime.stateStore.delete(['errors']);
    await runtime.stateStore.push(['history'], action);
});

const snapshot = runtime.stateStore.createSnapshot('Before save');
await runtime.stateStore.restoreSnapshot(snapshot);
```

Mutation types (`MutationType`): set, update, delete, merge, push, pop, shift, unshift and splice.

## Enhanced input

`EnhancedInputManager` adds keymaps, input modes and macro recording on top of the basic parser.

```ts
const vim = {
    name: 'vim',
    bindings: new Map([
        ['h', { command: 'move-left' }],
        ['j', { command: 'move-down' }],
        ['k', { command: 'move-up' }],
        ['l', { command: 'move-right' }]
    ])
};
runtime.inputManager.registerKeymap('vim', vim);
runtime.inputManager.setActiveKeymap('vim');

runtime.inputManager.startRecordingMacro('demo');
// ... input happens ...
runtime.inputManager.stopRecordingMacro();
runtime.inputManager.playMacro('demo');
```

## Focus containers

```ts
import { FocusDirection } from 'emir/experimental';

runtime.focusManager.createContainer('main-form', true, true);
runtime.focusManager.addComponent(nameInput, 'main-form', 1);
runtime.focusManager.focusComponent(nameInput);
runtime.focusManager.moveFocus(FocusDirection.Up); // directional navigation in grids
```

## Diagnostics

```ts
import { DiagnosticCategory } from 'emir/experimental';

runtime.diagnostics.error(DiagnosticCategory.Network, 'Failed to fetch data', apiComponent, err);
runtime.diagnostics.warning(DiagnosticCategory.Performance, 'Slow render', 'renderer', { frameTime: 45 });

runtime.diagnostics.configureErrorOverlay({ enabled: true, maxErrors: 10, showStackTrace: true });
runtime.diagnostics.configurePerfCounter({ enabled: true, position: 'top-right', showFPS: true, showMemory: true });

console.error(runtime.diagnostics.generateReport());
```

Run `bun examples/runtime-demo.ts` to see all of this together. The original design notes are in [`docs/RUNTIME_CORE.md`](https://github.com/berkormanli/emir/blob/main/docs/RUNTIME_CORE.md).

---
Source: https://emir.pulsarsoftwares.com/docs/runtime.html

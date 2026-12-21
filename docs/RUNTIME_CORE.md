# Runtime Core

The runtime core and its subsystems (`RuntimeCore`, `Scheduler`, `EventBus`, `StateStore`, `RuntimeDiagnostics`, `EnhancedInputManager`, and `RuntimeFocusManager`) are exported from **`emir/experimental`**, not from the root `emir` entry point or blocked subpaths.

```ts
import { RuntimeCore } from 'emir/experimental';
```

See the maintained guide at [`site/docs/runtime.md`](../site/docs/runtime.md) (published at <https://emir.pulsarsoftwares.com/docs/runtime.html>) and [`examples/runtime-demo.ts`](../examples/runtime-demo.ts).

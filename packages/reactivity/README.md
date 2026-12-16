# @rivunex/reactivity

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/reactivity/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/reactivity/)

```sh
npm install @rivunex/reactivity@1.0.0
```

Platform-independent synchronous signal runtime. No DOM or third-party runtime dependencies.

```ts
import { signal, computed, effect, batch, createScope, watch } from "@rivunex/reactivity";
const scope = createScope();
scope.run(() => {
  const count = signal(0);
  const double = computed(() => count() * 2);
  effect(() => console.log(double()));
  watch(count, (value, previous) => console.log(value, previous));
  batch(() => { count.set(1); count.set(2); });
});
scope.dispose();
```

Signals use Object.is equality. Computed reads are lazy and cached until invalidated; computations must be pure and synchronous. Effects run synchronously after invalidation, with batching and automatic disposal of nested effects on rerun. Computed invalidation may trigger effects even when the derived value remains equal; watch supports equality filtering. Explicitly dispose unowned effects and computed values; scopes are synchronous ownership contexts, not async contexts. Dispose a scope when its UI or request ends. Do not read disposed computed values.

## Update and failure behavior

A batch defers effects until its outermost callback finishes. Writes take effect immediately and are not rolled back when a callback throws. An effect still waiting in the current round sees the latest values once. A write after its turn can schedule another round. Disposing an effect cancels pending work.

A failed computed read throws to its caller. Another read retries it, and a change to a tracked input wakes subscribers again. Keep computed functions pure so retries are safe.

If a batch callback and its pending effects both fail, the runtime throws an `AggregateError` with the callback error first. An effect releases its nested scope before running its returned cleanup. If teardown fails during an update, both cleanup paths are attempted and that effect stops. A watcher that stops inside its own callback immediately runs any returned cleanup.

Current limitations: no proxy-based collections, async resources, concurrent scheduling, or measured bundle-size guarantee.

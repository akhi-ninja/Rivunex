# @rivunex/reactivity

Experimental platform-independent synchronous signal runtime. No DOM or third-party runtime dependencies.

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

Current limitations: no proxy-based collections, async resources, concurrent scheduling, or measured bundle-size guarantee. The package is private and not published yet.

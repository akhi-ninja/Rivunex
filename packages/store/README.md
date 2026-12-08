# @rivunex/store

Experimental, framework-independent state management for browser, server and native JavaScript runtimes. Depends only on @rivunex/reactivity. No DOM or UI framework dependency.

```ts
import { defineStore } from "@rivunex/store";

const createCart = defineStore(
  () => ({ items: [] as { price: number }[] }),
  store => ({
    add(price: number) {
      store.setState(s => ({ items: [...s.items, { price }] }));
    }
  })
);
const cart = createCart();
const total = cart.select(s => s.items.reduce((sum, item) => sum + item.price, 0));
cart.actions.add(10);
console.log(total()); // 10
cart.destroy();
```

## Contracts

- getState returns a stable snapshot reference until a replacement is committed; treat snapshots and nested objects as immutable. Runtime deep freezing and cloning are not provided.
- setState replaces state or accepts a pure updater. Middleware can transform updates; do not mutate snapshots, perform reentrant updates or cause side effects in middleware.
- subscribe returns an unsubscribe function, and subscribeSelector filters updates using equality.
- select returns a lazy reactive computed value; dispose it or destroy the store when done.
- defineStore returns an instance factory with typed actions. Create one instance per SSR request, never share mutable user state across requests.
- persistStore accepts an explicit synchronous storage adapter and version-aware validation/decoding. It writes on later changes, not immediately on attachment. Persist only non-sensitive data; encryption, async storage and conflict resolution are not supplied.
- Listener notifications are synchronous and reentrant notifications are coalesced into further rounds. They are not transaction events and are not coalesced by reactivity batch.
- reset calls the initial-state factory and applies middleware; destroy releases subscriptions and invalidates the store.

Optional React, Vue, Angular and Svelte adapters are available in the workspace. See [advanced utilities](ADVANCED.md) for transactions, history, optimistic updates, registry snapshots and async persistence. Benchmarks remain future work. Package remains private until release readiness.

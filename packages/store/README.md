# @rivunex/store

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/store/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/state/)

```sh
npm install @rivunex/store@1.0.0
```

Framework-independent state management for browser, server and native JavaScript runtimes. Depends only on @rivunex/reactivity. No DOM or UI framework dependency.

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
- persistStore accepts an explicit synchronous storage adapter and version-aware validation/decoding. It writes on later changes, not immediately on attachment. Persist only non-sensitive data. See persistStoreAsync for asynchronous storage.
- Listener notifications are synchronous and reentrant notifications are coalesced into further rounds. They are not transaction events and are not coalesced by reactivity batch.
- reset calls the initial-state factory and applies middleware; destroy releases subscriptions and invalidates the store.

Optional React, Vue, Angular and Svelte adapters are available in the workspace. See [advanced utilities](ADVANCED.md) for transactions, history, optimistic updates, registry snapshots and async persistence.

## Inspecting state and saving preferences

Select a small, flat set of non-sensitive fields. Each inspector keeps its own in-memory history. It records the initial values and later changes to the selection. No state is written to a global registry or sent over the network by the inspector.

```ts
import { createStore, inspectStore, persistStore } from "@rivunex/store";

const prefs = createStore(() => ({ compact: false, draft: "" }));
const stop = persistStore(prefs, {
  storage: localStorage, key: "layout", version: 1, deduplicate: true,
  encode: state => state.compact,
  decode(value, version) {
    if (version !== 1 || typeof value !== "boolean") throw Error("Invalid layout");
    return { compact: value, draft: "" };
  },
  onError: () => console.warn("Layout storage unavailable")
});
const log = inspectStore(prefs, {
  select: state => ({ compact: state.compact }),
  limit: 20
});
prefs.setState(state => ({ ...state, compact: true }));
console.table(log.entries());
log.dispose();
stop();
prefs.destroy();
```

Run this example in a browser with local storage enabled. Keep inspection in development builds. Each entry has a sequence ID, timestamp in milliseconds, selected values and changed field names. Use strings, numbers, booleans or null. A selector must be pure. The optional `onError` reports failed captures without interrupting the application.

The default limit is 50 entries. Use `pause()` to suspend recording and `resume()` to sample the current state once. Use `clear()` to drop past entries and `dispose()` to clear and unsubscribe. The inspector observes store notifications, so reentrant changes may be grouped. Use `createHistory` for undo and redo.

For both persistence adapters, `deduplicate: true` skips writes when the serialized version and data match the last successfully loaded or saved bytes. An edit to the draft in this example leaves the saved preference unchanged. Encoding still runs. A failed write can be retried by the next matching update. Use this option only when one writer owns the key. Other tabs or external deletion can invalidate the cached comparison. The default writes on each notification. Return a JSON-compatible value from `encode`. A missing data payload now reports an error before writing.

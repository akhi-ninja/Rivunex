# Svelte adapter

`const count = toReadable(store, s => s.count)` exposes a Svelte readable store; use `$count` in a component. Subscribers receive the initial value synchronously and selected changes. Unsubscription does not destroy the source store.

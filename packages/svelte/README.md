# Svelte adapter

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/state/) for context.

`const count = toReadable(store, s => s.count)` exposes a Svelte readable store; use `$count` in a component. Subscribers receive the initial value synchronously and selected changes. Unsubscription does not destroy the source store.

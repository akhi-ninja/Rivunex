# React adapter

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/state/) for context.

Use `useRivunexStore(store)` for the full snapshot or `useRivunexSelector(store, selector)` for selected values. Uses React's external store subscription API. For SSR supply a stable server snapshot getter matching the initial hydration state. Selectors must be pure; memoize selectors when practical. React Native compatibility is intended but not tested on devices. The caller owns store lifetime.

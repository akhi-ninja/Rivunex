# Roadmap

## Released in web 1.0.0

[Ten packages](docs/releases/web-1.0.md) are available on npm. They cover signal reactivity, stores, component ownership, DOM rendering, server rendering, hydration, routing, TSX compilation and Vite integration. [Build your first app](https://rivunex.vercel.app/docs/getting-started/).

## Maintaining the web core

Keep documented entry points compatible, test changes with real browser and server consumers and verify upgrades and rollback. Continue accessibility testing, performance measurement and release checks. See the [web release procedure](docs/web-stability.md).

## Experimental work

- Project scaffolding, server actions, SEO, static generation and regeneration.
- React, Vue, Svelte and Angular adapters, shared UI components and accessibility tools.
- Native iOS and Android hosts, device APIs and offline synchronization.
- AI providers, agent tooling and MCP integrations.

These workspaces need separate compatibility, testing and publication decisions. The [package reference](https://rivunex.vercel.app/docs/packages/) distinguishes the two groups.

## Native 1.0 development preview

The [Android and iOS review guide](docs/releases/native-1.0.md) covers the HeyOven pilot, the native SDKs and the remaining device and distribution checks. Native releases have a separate compatibility and publication decision from Web 1.0.

# Architecture decisions

The [stable web surface](docs/releases/web-1.0.md) covers ten npm packages. This document also describes experimental work and longer-term design goals.

Rivunex targets web, server, edge, iOS and Android through separate renderers. The core must not import browser or native APIs. The TSX compiler emits instructions for DOM rendering, server rendering or hydration. Keyed lists may use localized reconciliation.

Dependency direction: reactivity -> no dependencies; store -> reactivity; component core -> reactivity; renderers -> component core; compiler -> rendering contracts. AI provider adapters are optional, isolated from browser bundles, and privileged calls execute on the server.

SSR stores must be request scoped. Hydration must preserve state safely and isolate server-only imports. Experimental native hosts render platform views.

Initial targets (not measurements): reactivity <2 KB gzip, browser core <10 KB gzip, store <5 KB gzip. Establish reproducible benchmarks before comparative claims.

## Reactivity foundation

Computed values are lazy and memoized. Dependency invalidation propagates synchronously before queued effects run; ownership scopes dispose nested effects and computed subscriptions. Watch supports equality filtering. The synchronous scheduler isolates queued effect errors and bounds repeated flush rounds.

## Remaining limitations

The scheduler runs synchronously. Use `createResource` for asynchronous data and dispose subscriptions when their owners end. See [the core reference](packages/core/README.md) and [benchmark methodology](https://rivunex-akhininjas-projects.vercel.app/docs/performance/).

## Component and renderer contracts

Core setup is synchronous and runs once per instance, with explicit component owners and inherited typed context. Renderer contracts use generic host handles and direct reactive bindings rather than a reconciled runtime tree. Component owners dispose subscriptions and mounted text nodes. Native implementations remain future work. The initial compiler targets DOM mounting and server HTML instructions; universal IR remains future work.

## Browser runtime

The DOM package mounts explicit instructions into real DOM nodes with owner-scoped cleanup, reactive property/text bindings, conditionals and keyed local node ranges. No general-purpose virtual DOM is used. The initial compiler emits these instructions. The initial implementation uses conservative property handling; it is not an arbitrary HTML sanitizer. jsdom tests precede real browser and hydration testing.

## Compiler foundation

The TypeScript AST transformer lowers a restricted JSX subset into explicit DOM mount instructions, preserving lazy reactive readers. It produces versioned syntactic metadata and initial accessibility diagnostics. No general-purpose virtual DOM is created. A portable rendering IR, native target, static template extraction and semantic analysis are follow-up work.

## Server runtime

Server compilation selects a DOM-free runtime with the same initial instruction vocabulary. HTML is evaluated synchronously in a fresh component owner and escaped at output boundaries. Asynchronous data loading occurs before rendering; the Web Stream adapter buffers the complete HTML. Hydration, incremental streaming, form parity and server/client module enforcement remain follow-up work.

## Hydration foundation

Opt-in renderHydratable emits versioned root and text boundaries. The hydration compiler target emits cursor-based instructions that attach to existing server DOM without a virtual tree. Strict mismatches abort attachment and release owned subscriptions. Static shape is supported initially; conditional/list boundaries, islands and parser normalization remain follow-up work. Root package now declares a private development version for npm SBOM package identifiers.

## Structural hydration

Conditional branches use explicit branch markers and keyed lists use comment-safe typed key encodings. Matching server ranges are reused, new ranges are created directly in the DOM, and existing ranges move without a general-purpose virtual DOM. Structural keys are restricted to strings and finite numbers. Selective hydration and islands remain separate follow-up work.

## Independent islands

Server renderIsland emits an independent root and browser registerIsland attaches an asynchronous hydration entry on demand. Scheduling and lifecycle are separate from rendering instructions. Non-overlapping islands avoid competing ownership. Static surrounding content needs no hydration. Automatic discovery, event replay, bundler manifests and cross-island coordination remain future work.

## Universal routing

Route matching and navigation state are independent of rendering and browser globals; browser history is supplied explicitly. Per-request memory history isolates server routing. Navigation uses guards, sequential loaders and AbortController to prevent stale commits. Rendering integration, file routing, SEO and native navigation are subsequent phases.

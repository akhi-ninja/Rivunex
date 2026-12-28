# Changelog

The [web release notes](docs/releases/web-1.0.md) describe the public API and upgrade policy.

## @rivunex/ux 0.1.0 — December 28, 2026

- Add validated prompt-to-UX generation and revision, responsive sandboxed preview and editable TSX/CSS/JSON export.
- Offer free offline examples and opt-in public bring-your-own-key generation with fixed cloud provider endpoints.
- Release the independent SDK to npm and verify public integrity, provenance and fresh consumer installation against published AI 1.2.0. See [release notes](docs/releases/ux-0.1.md).

## @rivunex/ai 1.2.0 — December 28, 2026

- Add server-side model selection with opt-in availability failover and metadata-only diagnostics.
- Add schema-validated generative UI and reactive agent run state.
- Expose authorized tools, agents, fixed DAG workflows and contextual agents through `@rivunex/ai/server`; preserve the private agent workspace facade.
- Add bounded reactive tracing and offline AI DevTools.
- Add lexical knowledge retrieval, citation-validated RAG and scoped memory storage contracts.
- Add guarded clients, tool policy, audit logs and deterministic regression gates.
- Test the exact AI archive against published web core 1.0.0, with no additional runtime dependencies. See the [release notes](docs/releases/ai-1.2.md).

## AI development history

- Added experimental streaming chat, cancellation, bounded conversation history and a Fetch server handler to the optional AI workspace.
- Added text streaming adapters for OpenAI, Anthropic, Gemini and local Chat Completions servers. The [sample chat](examples/ai-chat/README.md) runs without a key.
- Prepared [a standalone AI 1.1.0 candidate](docs/releases/ai-1.1.md) that uses the published web core 1.0.0. CI tests the packed archive in an isolated TypeScript app.

## 1.0.0 — December 16, 2026

- Released the stable web core to npm. Signals, components and stores are available in `@rivunex/reactivity`, `@rivunex/core` and `@rivunex/store`.
- Released `@rivunex/renderer`, `@rivunex/runtime-dom`, `@rivunex/runtime-server`, `@rivunex/hydration` and `@rivunex/router` for interactive browser and server-rendered applications.
- Released `@rivunex/compiler` and `@rivunex/vite` for TSX projects. [Start a web app](https://www.rivunex.org/docs/getting-started/).
- [Verified the npm release](https://github.com/akhi-ninja/Rivunex/actions/runs/49906904531) against the approved archives. The remaining workspaces stay experimental.

## Development history

This log includes early implementations and experimental work outside the 1.0.0 release.

- Initial project setup and open-source community documentation.
- Reactive signals, memoized computed values, effects, batching, scopes and watch.
- Experimental standalone store with immutable snapshots, typed actions, selectors, middleware, subscriptions, request-isolated factories and versioned persistence adapters.
- Optional React, Vue, Svelte and Angular store adapters with framework-specific subscription and disposal APIs.
- Optional advanced store utilities: staged transactions, bounded history, conservative optimistic rollback, request-local registries and asynchronous persistence.
- Platform-neutral component ownership, typed context and host renderer contracts with direct reactive text, property and event bindings.
- Experimental direct DOM runtime, conditional and keyed list mounting, SVG and reactive bindings, plus a browser counter example.
- Initial TSX compiler, fragment mounting, source maps, syntactic component metadata and accessibility diagnostics.
- Experimental server HTML runtime, server compiler target, escaped state serialization, asynchronous data loading and buffered Web Stream output.
- Experimental strict static-shape hydration, versioned server markers, reactive/event attachment and validated state decoding.
- Conditional and keyed list hydration with versioned range markers and local DOM reconciliation.
- Explicit independent hydration islands with asynchronous loaders and immediate, idle, visible, interaction and manual activation.
- Experimental Vite integration with three compiler targets, diagnostics, source maps, conservative reload and counter example.
- Experimental universal route matcher, nested routes, named URLs, reactive navigation, guards, loaders and browser/memory history adapters.
- Optional router DOM and server views, nested layout composition, lazy route modules, links, redirects, metadata and explicit module prefetch.
- Deterministic file route manifests with static, index, dynamic and catch-all pages; dependency-free SEO head, canonical, JSON-LD, sitemap and robots helpers.
- Experimental static site generation with explicit route expansion, bounded parallel rendering, complete HTML/SEO output, sitemap, robots and new-directory Node writer.
- Experimental incremental regeneration with bounded memory cache, freshness intervals, single-flight rendering, host-managed stale revalidation, namespace isolation, explicit path/tag invalidation and stale fallback.
- Experimental Fetch-compatible server framework with method routing, request-local middleware, bounded JSON parsing, cookie reading, SSR/ISR adapters and Node HTTP streaming bridge.
- Explicit typed server actions, shared validation contracts, same-origin POST and authorization policy checks, browser-safe action client and validated JSON API handlers.
- Optional server security middleware for identity resolution, role checks, authorization, strict origin policy, explicit CORS, secure cookie serialization, response headers and bounded fixed-window rate limiting.
- Opt-in Vite runtime boundary checks for server-only packages, Node builtins, client/server filename conventions and transitive resolved imports.
- Opt-in target-specific JSX type namespaces, curated HTML/SVG attributes, event and component prop checking, and semantic TypeScript regression fixtures.
- Experimental project CLI with four TypeScript starters, non-overwriting scaffolding, local script dispatch and environment/dependency diagnostics.
- Opt-in explicit root HMR with keyed signal value preservation, owned remount cleanup, Vite dependency acceptance and reload fallback.
- Optional provider-neutral AI SDK with text generation, custom streaming, structured JSON validation, cooperative cancellation, token usage metadata, reactive request state and a server-only buffered Chat Completions adapter.
- Optional server-side agent orchestration with typed tool registration, explicit authorization and default approval, sequential planning, execution limits, bounded JSON observations, cancellation, traces and AI SDK JSON planner.
- Experimental server-side MCP client foundation with explicit protocol initialization, bounded tool discovery, JSON-RPC response validation, tool invocation and authorized agent tool mapping over a caller-supplied transport.
- Versioned compiler analysis subpath with syntactic component/JSX inventories, reactive API references, source locations, diagnostics and explicit application module manifests for developer and AI tooling.
- Optional universal UI contracts with light/dark design tokens, direct DOM and SSR adapters, accessible basic controls, layout primitives and explicit stylesheet.
- Optional accessibility audit utilities for rendered DOM, limited TSX source checks, machine-readable findings, WCAG-related remediation, opaque RGB contrast calculation and configurable CI assertions.
- Experimental native renderer host contract with direct reactive property binding, component ownership, view/event cleanup and universal UI adapter tested against an in-memory host.
- Experimental iOS UIKit/JavaScriptCore host Swift package, versioned native view bridge, press/change events, explicit resource cleanup, simulator test fixtures and bundled reactive counter example.
- Experimental Android Kotlin/Rhino native host, versioned view bridge, native controls and event cleanup, Gradle library configuration, instrumentation fixtures and reactive counter bundle.
- Experimental native screen stack and owned active-screen rendering, explicit deep-link mapping, capability detection and policy-gated device permission/clipboard/haptic contracts over caller-supplied hosts.
- Experimental offline mutation queue with async storage contracts, memory and IndexedDB adapters, persisted FIFO delivery/attempts, explicit conflict recovery, cooperative cancellation and reactive synchronization status.
- Reproducible performance baseline harness with ten correctness-checked workloads, sample statistics, approximate heap deltas, production example compression sizes, report comparison and informational CI artifacts.
- Preliminary cross-platform threat model, release security evidence checklist, clarified SCA/SAST remediation policies and informational static release-readiness inventory with opt-in strict mode.
- Private npm developer-preview packaging preparation with dependency-ordered release plan, staged alpha manifests, export/bin checks, tarball inventory and integrity reports for the initial preview.
- Framework-powered static documentation portal with responsive homepage, guides and reference pages, generated package inventory, preview indexing controls and CI link/SEO/accessibility smoke checks.
- Release hardening: reject ambiguous normalized navigation and unsafe static/wildcard route definitions, sanitize invalid HTTP handler responses, and add isolated private-tarball consumer installation/runtime/type smoke checks.
- Lockfile bootstrap with real CI-generated candidate artifact, workspace/registry/integrity metadata validation and conditional locked installation in the original CI and security workflows.
- Commit the CI-generated npm v3 lockfile with verified byte identity and require locked installs in CI and Security workflows.
- Real-browser integration fixture and separate Chromium/Firefox/WebKit CI workflow covering direct rendering, keyed identity, controlled inputs, routing, SSR hydration, IndexedDB and preliminary accessibility.
- Native SDK integration workflows for iOS simulator and Android emulator, including freshly bundled framework counter tests exercising actual native controls, reactive updates and disposal.

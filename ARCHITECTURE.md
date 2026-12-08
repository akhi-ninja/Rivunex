# Architecture decisions

Rivunex targets web, server, edge, iOS and Android through separate renderers. The core must not import browser or native APIs. The compiler will emit platform-specific rendering instructions from a shared intermediate representation; no general-purpose virtual DOM reconciliation. Keyed lists may use localized reconciliation.

Dependency direction: reactivity -> no dependencies; store -> reactivity; component core -> reactivity; renderers -> component core; compiler -> rendering contracts. AI provider adapters are optional, isolated from browser bundles, and privileged calls execute on the server.

SSR stores must be request scoped. Hydration must preserve state safely and isolate server-only imports. Native rendering will use platform views rather than a WebView as its primary renderer.

Initial targets (not measurements): reactivity <2 KB gzip, browser core <10 KB gzip, store <5 KB gzip. Establish reproducible benchmarks before comparative claims.

## Foundation limitations
Computed reads are not memoized yet. Scheduler is synchronous; async effects, ownership scopes, error isolation, cycle diagnostics, and advanced scheduler guarantees require further work. Packages are private until release readiness and namespace verification.

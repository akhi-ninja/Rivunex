# @rivunex/router

Experimental universal route matching and reactive navigation, independent of the DOM renderer. Use a fresh router per server request.

```ts
import {createRouter, createMemoryHistory} from "@rivunex/router";
const router = createRouter({
  history: createMemoryHistory("/products/42"),
  routes: [{path:"/products/:id",name:"product",load:({to})=>({id:to.params.id})}]
});
await router.start();
console.log(router.state().match.params.id);
router.dispose();
```

Browser applications can supply createBrowserHistory(window). Match static, dynamic and terminal wildcard paths; nested paths are relative. Route names must be unique. Static segments outrank parameters, which outrank wildcards. Unknown paths return name null; malformed encodings also produce no match. Query and hash are available separately. Named href generation encodes parameter values. Navigation exposes reactive state and pending readers, runs global and matched route guards then sequential loaders, and aborts superseded navigation via AbortSignal. Loaders must cooperate with cancellation. Rejected history pop navigation restores the previous URL with replace (not exact history index restoration). start() explicitly runs initial loaders; match alone performs no loading. Guards are client navigation controls, not authorization; enforce server authorization independently.

Optional DOM and server view adapters now provide explicit outlets, links, lazy views, redirects, metadata and module prefetch. File routing, scroll restoration, full SEO integration and native navigation remain future work. History adapters and route matching are suitable foundations for those follow-ups. Only trusted route definitions are supported; paths are case-sensitive, trailing/repeated slashes are ignored for matching.

Import RouterView and Link from @rivunex/router/dom; provide an explicit name-to-view registry. Views receive a committed state snapshot and nested outlet. Layouts remount on navigation; lazy module results are cached per RouterView, and stale results cannot replace newer views. prefetchViews invokes loaders without navigation; use dynamic imports for module caching. Import resolveServerView from @rivunex/router/server for request-local nested rendering and 200/403/404 status suggestions. Redirects are local, bounded to 16 hops, and resolve before guards; HTTP redirect responses are not emitted automatically. Route metadata is shallowly merged parent to child. No hydration-specific route outlet yet.

## File route manifests

Call fileRoutes with trusted page paths relative to a pages directory, or createFileRouteRecords for matcher-ready records. Example: index.tsx -> /, products/[id].tsx -> /products/:id, docs/[...rest].tsx -> /docs/*rest. Private underscore/dot files are ignored; ambiguous patterns fail. This is a deterministic manifest helper, not automatic filesystem scanning or Vite virtual modules. Explicit layouts and module loading remain separate.

Local navigation rejects paths that normalize to a protocol-relative URL, encoded dot/separator/control characters in static route definitions, and empty interior wildcard segments in generated hrefs. An entirely empty wildcard is supported. Encoded slash in a named dynamic parameter remains supported by the router; the HTTP server intentionally rejects encoded path separators. Do not treat router guards or URL checks as server authorization.

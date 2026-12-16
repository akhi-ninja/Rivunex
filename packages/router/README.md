# @rivunex/router

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/router/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/routing/)

```sh
npm install @rivunex/router@1.0.0
```

Universal route matching and reactive navigation, independent of the DOM renderer. Use a fresh router per server request.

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

Optional DOM and server view adapters now provide explicit outlets, links, lazy views, redirects, metadata and module prefetch. File route manifests and opt-in URL-based scroll restoration are available. Only trusted route definitions are supported; paths are case-sensitive, trailing/repeated slashes are ignored for matching.

Import RouterView and Link from @rivunex/router/dom; provide an explicit name-to-view registry. Views receive a committed state snapshot and nested outlet. Snapshot views remount on navigation. Persistent layouts use a separate layout callback. Lazy views and prefetchViews share a cache keyed by router and loader function. Failed loads can be retried. Import resolveServerView from @rivunex/router/server for request-local nested rendering and 200/403/404 status suggestions. Redirects are local, bounded to 16 hops, and resolve before guards; HTTP redirect responses are not emitted automatically. Route metadata is shallowly merged parent to child. No hydration-specific route outlet yet.

## File route manifests

Call fileRoutes with trusted page paths relative to a pages directory, or createFileRouteRecords for matcher-ready records. Example: index.tsx -> /, products/[id].tsx -> /products/:id, docs/[...rest].tsx -> /docs/*rest. Private underscore/dot files are ignored; ambiguous patterns fail. This is a deterministic manifest helper, not automatic filesystem scanning or Vite virtual modules. Explicit layouts and module loading remain separate.

Local navigation rejects paths that normalize to a protocol-relative URL, encoded dot/separator/control characters in static route definitions, and empty interior wildcard segments in generated hrefs. An entirely empty wildcard is supported. Encoded slash in a named dynamic parameter remains supported by the router; the HTTP server intentionally rejects encoded path separators. Do not treat router guards or URL checks as server authorization.

## Persistent DOM layouts

```ts
import { RouterView, Link, type ViewEntry } from "@rivunex/router/dom";
import { element, text } from "@rivunex/runtime-dom";

const views: Record<string, ViewEntry> = {
  products: {
    layout: (read, outlet) => element("section", {}, [
      text(() => read().match.pathname), outlet
    ]),
    error: () => text("Unable to open this product.")
  },
  product: { load: async () => (await import("./product.js")).default }
};
const screen = RouterView(router, { views, restoreScroll: window });
const details = Link(router, {
  label: "Product details", to: "/products/42", prefetch: { views, data: true }
});
```

The matched layout chain wraps the snapshot view chain. Each layout must mount its outlet exactly once during synchronous setup. Matching layout names retain their DOM across parameter and child changes. Read the latest state inside reactive bindings. A view import or mount failure uses the nearest route error callback, then the outlet fallback.

Supply a window to one top-level outlet to enable scroll restoration. On history traversal it restores the last position for the URL after rendering. New navigations prefer a matching fragment ID and otherwise scroll to the top. It remembers up to 100 URLs. Repeated visits to the same URL share a position. Disposal restores the browser’s previous scroll policy.

## Guards and data warming

A route’s `beforeLeave` guard runs when its record leaves the matched chain, deepest first. Changes to parameters on the same record use the regular entry guard. A blocked exit leaves the committed route unchanged. A rejected data loader calls the closest `onLoadError` on its route or an ancestor and rejects navigation. Superseded requests do not report stale errors.

`prefetchViews` resolves local redirects and loads view code only. `router.prefetch(url)` runs entry guards and explicit route `prefetch` callbacks without changing history, pending state or committed data. Use read-only callbacks that populate your own request cache and respect the abort signal. Concurrent requests to the same resolved URL share work. Navigation and disposal abort outstanding prefetches. Normal navigation still runs guards and loaders. Link prefetch is opt-in on focus and pointer entry. Client guards cannot replace server authorization.

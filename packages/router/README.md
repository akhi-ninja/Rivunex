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

No built-in RouterView, Link, redirects, file routing, scroll restoration, route component lazy loading, prefetch, SEO integration or native navigation adapter yet. No automatic click interception. History adapters and route matching are suitable foundations for those follow-ups. Only trusted route definitions are supported; paths are case-sensitive, trailing/repeated slashes are ignored for matching.

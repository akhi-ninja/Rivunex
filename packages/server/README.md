# @rivunex/server

Experimental Fetch-compatible HTTP application framework with optional Node adapter. No external server framework required.

```ts
import {createServer,json,readJSON} from "@rivunex/server";
import {createNodeServer} from "@rivunex/server/node";
const app=createServer({routes:[
  {method:"GET",path:"/api/health",handler:()=>json({ok:true})},
  {method:"POST",path:"/api/echo",handler:async c=>json(await readJSON(c.request))}
]});
createNodeServer(app,{origin:"http://localhost:3000"}).listen(3000,"127.0.0.1");
```

Use app.fetch(request) in compatible Fetch hosts. Explicit routes support named parameters, wildcard matches, HEAD fallback, OPTIONS/Allow, 404/405 and middleware composition. Request state is a new Map for each request. HTTPError messages are deliberately public; unexpected errors return a generic 500. JSON reading enforces a byte limit and strict UTF-8; validate the parsed value with application schemas. Cookie reading returns raw values (first duplicate wins). Responses default to no-store, nosniff and strict-origin-when-cross-origin. pageHandler composes server rendering with SEO; publicPageHandler adapts request-independent ISR pages without enabling HTTP caching by default. Node adapter uses an explicitly configured trusted origin, not forwarded host headers, and pipes Fetch response streams, preserving multiple Set-Cookie headers. Deploy behind a trusted HTTPS reverse proxy with request/header/time limits. No automatic auth, CSRF protection, CORS policy, cookie signing, schema validation, file-based API discovery, server actions, multipart handling, WebSockets or provider-specific deployment adapters yet. Fetch compatibility does not certify individual edge hosts. Do not cache personalized HTML. SSR remains buffered. Invalid Node request targets currently produce generic 500. No production readiness claim.

# @rivunex/server

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/routing/) for context.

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

Use app.fetch(request) in compatible Fetch hosts. Explicit routes support named parameters, wildcard matches, HEAD fallback, OPTIONS/Allow, 404/405 and middleware composition. Request state is a new Map for each request. HTTPError messages are deliberately public; unexpected errors return a generic 500. JSON reading enforces a byte limit and strict UTF-8; validate the parsed value with application schemas. Cookie reading returns raw values (first duplicate wins). Responses default to no-store, nosniff and strict-origin-when-cross-origin. pageHandler composes server rendering with SEO; publicPageHandler adapts request-independent ISR pages without enabling HTTP caching by default. Node adapter uses an explicitly configured trusted origin, not forwarded host headers, and pipes Fetch response streams, preserving multiple Set-Cookie headers. Deploy behind a trusted HTTPS reverse proxy with request/header/time limits. No automatic authentication, general API CSRF middleware, CORS policy, cookie signing, file-based API discovery, multipart handling, WebSockets or provider-specific deployment adapters yet. Fetch compatibility does not certify individual edge hosts. Do not cache personalized HTML. SSR remains buffered. Malformed Node request targets return 400 before dispatch. Unexpected adapter failures before headers are sent return a generic 500. No production readiness claim.


## Host-managed Node HTTP handler

Use the Node handler when a host owns the listening socket. Export the handler once per process and pass each original Node request and response to it.

```ts
import {createNodeHandler} from "@rivunex/server/node";
import app from "./app.js";

const origin = process.env.SITE_ORIGIN;
if (!origin) throw Error("Missing SITE_ORIGIN");
export default createNodeHandler(app, {origin});
```

Set `SITE_ORIGIN` to a trusted HTTP or HTTPS origin such as `https://shop.example`. The handler uses this origin for the request URL. Raw request headers remain available to application code. Do not derive the public origin from client headers.

Use a Node host that provides an unconsumed `IncomingMessage` and a writable `ServerResponse`. Mount the handler before body parsers. The host controls routing to the function, timeouts and connection limits. The handler does not open a socket. It forwards disconnects through `request.signal` and cancels a response body that arrives after the connection closes.

For a Fetch host, pass the original Request to `app.fetch(request)` directly. For a standalone Node listener, keep using `createNodeServer`. Test the platform's request format, routing and stream support before deployment.

## Explicit server actions

Use a shared contract module containing only pure validation functions (not server imports or secrets). Input and output validators must return validated JSON-compatible values or throw. Server actions require an explicit authorize callback, POST, exact configured Origin and same-origin Fetch Metadata when present. Missing Origin is rejected by design. These protections mitigate cross-origin browser requests but are not authentication; never use Origin as proof of identity. The application must authenticate and authorize each operation and protect any other mutation endpoints separately.

```ts
// shared.ts
import {defineContract} from "@rivunex/server/contracts";
export const contract=defineContract({
  input(value){if(typeof value!=="number")throw Error("Expected number");return value;},
  output(value){if(typeof value!=="number")throw Error("Expected number");return value;}
});
// server-only.ts
import {defineAction,actionRoutes} from "@rivunex/server/actions";
const action=defineAction({name:"double",contract,authorize:()=>true,run:n=>n*2},"https://example.com");
const routes=actionRoutes([action]); // pass to createServer
// browser.ts
import {createActionClient} from "@rivunex/server/client";
const double=createActionClient("double",contract);
await double(21);
```

The public example is intentionally non-sensitive. Client uses relative POST, same-origin credentials and rejects redirects. Server validates independently of client. Unexpected failures and invalid output are generic 500s; input errors are generic 400s. Client errors expose status, not arbitrary server error bodies. Use validatedJSON for explicit JSON API routes; it does not enforce authorization or Origin itself. Browser entry imports only the shared contract module. No automatic RPC generation, compiler-enforced server-only imports, CSRF tokens, form actions, OpenAPI schema generation or file route discovery yet. Limit request sizes, authenticate, authorize and rate limit on the server. Validators are trusted application code; no schema library dependency.


## Security middleware

Import from @rivunex/server/security: authenticate, principal, requireRoles (all specified roles), authorize, sameOrigin, cors, serializeCookie, securityHeaders, rateLimit and createMemoryRateStore. The identity resolver must verify credentials; the package does not issue or verify sessions, JWTs, passwords or API keys. Middleware is application-wide; scope policies using explicit wrapper functions or separate apps. Put CORS before authentication when preflight must be anonymous. CORS is a browser response-sharing policy, not request authorization; denied origins may still execute normal routes unless blocked by authorization or origin middleware. sameOrigin rejects unsafe methods with missing/mismatched Origin or contradictory Fetch Metadata; apply only to browser mutation endpoints, not unrelated machine APIs. GET/HEAD/OPTIONS must remain side-effect-free. Cookie helper defaults to Secure, HttpOnly and SameSite=Lax, encodes values, and omits Domain; it does not sign or encrypt cookies. Only enable HSTS on HTTPS deployments. CSP is explicitly supplied. Middleware response headers apply when downstream returns normally; errors caught by the outer server do not receive these custom headers. Default server error headers remain in place. Rate limiter is fixed-window, process-local and bounded by entries; use a trusted key (verified identity or host-provided IP), never arbitrary forwarded headers. The pluggable RateStore must implement atomic consumption for distributed use. No token issuance, session persistence, CSRF token rotation, production authentication provider, audit sink or distributed adapter yet.
